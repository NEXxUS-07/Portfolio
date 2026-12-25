import * as THREE from 'three/webgpu'
import gsap from 'gsap'
import { Player } from '../Player.js'
import { clamp, lerp } from '../utilities/maths.js'
import { Course, KINDS, EDGE, getDay, getSpeed } from './course.js'
import { Board } from './Board.js'
import { Hud } from './Hud.js'

const STORAGE_KEY = 'ride-canyon'
const BIKE = { half: 0.8, wide: 0.32, foot: 1 }
const SIDE = 7                  // Speed to the side, in the units of the physics: half of what is seen
const JUMP = 7.2
const MOST = 10                 // Of the multiplier
const HOLD = 4.2                // Seconds before it goes down
const STEP = 0.15, LONGEST = 240 // Of the ghost, in seconds

/**
 * Endless Canyon. The bike goes ahead by itself, faster and faster. One crash ends the run, one tap starts the next.
 * Near misses, flips and smashed rocks raise the multiplier, which goes down again after a few seconds without any.
 */
export class Run
{
    constructor(world)
    {
        this.world = world
        this.game = world.game
        this.state = 'closed'       // closed, ready, ride, crash, over
        this.metres = 0
        this.saved = { best: 0, metres: 0, runs: 0, day: 0, dayBest: 0, ghost: null }
        try { Object.assign(this.saved, JSON.parse(localStorage.getItem(STORAGE_KEY))) } catch(error) {}
        this.place = new THREE.Vector3()
        this.turn = new THREE.Quaternion()
        this.euler = new THREE.Euler(0, 0, 0, 'YZX')
        this.board = new Board(this)
        this.hud = new Hud(this)

        this.ghost = this.game.world.ghosts.getRider('#7ff0ff')
        this.game.world.ghosts.setName(this.ghost, 'Your best')
        world.extras.push(...this.ghost.group.children, this.ghost.label)

        const { ticker, stunts, inputs, stick } = this.game
        // After the controls of the bike and before its physics
        ticker.events.on('tick', () => { this.beforePhysics() }, 1)
        ticker.events.on('tick', () => { this.steer() }, 2)
        stunts.events.on('land', (points, count) => { this.onFlip(count) })
        inputs.events.on('suspensions', (action) => { if(action.active) this.press() })
        inputs.events.on('interact', (action) => { if(action.active && this.state !== 'ride') this.press() })
        stick.events.on('tap', () => { this.press() })
        inputs.nipple.events.on('tap', () => { this.press() })
        this.game.canvasElement.addEventListener('click', () => { if(this.state === 'over') this.press() })
    }

    get isOn()
    {
        return this.state !== 'closed'
    }

    get multiplier()
    {
        return Math.min(MOST, 1 + this.chain)
    }

    prepare()
    {
        this.course = new Course(getDay())
        this.course.extend(210)
        this.world.layRoad(0, this.course, true)
        this.world.show(this.course)
        this.world.spin(this.course, 0, 0)
        this.chain = 0
    }

    open()
    {
        document.documentElement.classList.add('is-in-canyon')
        this.board.load()
        this.begin(true)
    }

    close()
    {
        this.state = 'closed'
        document.documentElement.classList.remove('is-in-canyon')
        this.ghost.group.visible = this.ghost.label.visible = false
        this.free()
        this.game.view.chase.push = 0
        this.hud.close()
    }

    // The bike belongs to the rider again
    free()
    {
        const { physicalVehicle, player, time } = this.game
        physicalVehicle.chassis.physical.body.setEnabled(true)
        this.world.floor.setEnabled(true)
        player.state = Player.STATE_DEFAULT
        time.bulletTime.active = false
        time.bulletTime.progress = 0
    }

    // Back at the start, at once
    begin(isFirst = false)
    {
        const { game, world } = this
        this.free()
        this.prepare()
        this.metres = this.score = this.coins = this.time = this.flips = this.misses = this.topChain = 0
        this.last = 0
        this.chainTime = 0
        this.nitro = 0.4
        this.burning = this.safe = 0
        this.side = 0
        this.isAir = false
        this.placeIndex = 0
        this.samples = []
        this.target = null
        this.setPlace(0, true)
        this.saved.runs++

        const at = world.at(0, 1.1, 0)
        game.physicalVehicle.moveTo(at, Math.PI)
        game.player.position.copy(at)
        const { focusPoint, chase } = game.view
        focusPoint.isTracking = true
        focusPoint.smoothedPosition.set(at.x, focusPoint.smoothedPosition.y, at.z)
        chase.face(Math.PI)
        game.stunts.active = game.stunts.flight = null

        this.readGhost()
        this.state = 'ready'
        this.wait = isFirst ? 1.5 : 0.45
        this.hud.begin(isFirst)
        if(!isFirst)
            game.worlds.flash()
    }

    // One tap for everything: jump, or another run
    press()
    {
        if(this.state === 'over' && this.wait <= 0 && !this.hud.isTyping)
            this.begin()
        else if(this.state === 'ride' && !this.isAir && this.jumpRest <= 0)
            this.jump(JUMP)
    }

    jump(speed)
    {
        const { body } = this.game.physicalVehicle.chassis.physical
        const { x, z } = body.linvel()
        body.setLinvel({ x, y: speed, z }, true)
        this.jumpRest = 0.25
        this.game.player.sounds.suspensions.play(4)
        this.game.world.effects.burst('dust', { x: this.game.player.position.x, y: this.game.player.position.y - 0.9, z: this.game.player.position.z }, 7, 4, 1.4, 0.8)
    }

    // The buttons mean something else here
    beforePhysics()
    {
        if(!this.isOn)
            return
        const { player } = this.game
        this.wantsNitro = player.boosting > 0
        player.accelerating = this.state === 'ride' ? 1 : 0
        player.braking = 0
        player.isBacking = false
        player.boosting = this.burning > 0 ? 1 : 0
        for(let i = 0; i < 4; i++)
            player.suspensions[i] = 'low'
        if(this.state !== 'ride')
            player.steering = 0
    }

    steer()
    {
        if(this.state !== 'ride' && this.state !== 'ready')
            return
        const { player, physicalVehicle: vehicle, ticker } = this.game
        const { body } = vehicle.chassis.physical
        const delta = Math.min(0.05, ticker.delta)
        const speed = this.state === 'ride' ? getSpeed(this.metres) * (1 + this.push * 0.38) / 2 : 0
        const z = this.world.origin.z - body.translation().z
        // Quick enough to change two lanes between two rows, and soft at both ends
        const wanted = - player.steering * SIDE * (0.86 + speed * 0.022) * (0.85 + this.game.controls.sensitivity * 0.15)
        this.side += (wanted - this.side) * (1 - Math.exp(- delta * 13))
        const limit = EDGE - 0.75
        if(Math.abs(z) > limit && Math.sign(this.side) === Math.sign(z))
            this.side = (limit - Math.abs(z)) * Math.sign(z) * 4
        const { y } = body.linvel()
        body.setLinvel({ x: - speed, y, z: - this.side }, true)

        const yaw = speed ? Math.atan2(this.side, speed) * 0.55 : 0
        const pitch = this.isAir ? clamp(y * 0.035, - 0.2, 0.26) : 0
        this.euler.set(0, Math.PI - yaw, pitch)
        this.turn.setFromEuler(this.euler)
        body.setRotation(this.turn, true)
        body.setAngvel({ x: 0, y: 0, z: 0 }, true)
    }

    /**
     * Points
     */
    add(points, title = null, isChain = true)
    {
        if(isChain)
        {
            this.chain = Math.min(MOST - 1, this.chain + 1)
            this.chainTime = HOLD - this.chain * 0.12
            this.topChain = Math.max(this.topChain, this.chain + 1)
        }
        const all = Math.round(points * this.multiplier)
        this.score += all
        if(title)
            this.hud.pop(title, `+${all.toLocaleString('en')}`)
    }

    fill(part)
    {
        this.nitro = clamp(this.nitro + part, 0, 1)
    }

    onFlip(count)
    {
        if(this.state !== 'ride')
            return
        this.flips += count
        for(let i = 1; i < count; i++)
            this.chain = Math.min(MOST - 1, this.chain + 1)
        this.add(250 * count, count > 1 ? `${count} flips` : 'Flip')
        this.fill(0.2 * count)
    }

    updateNitro(delta)
    {
        if(this.burning > 0)
        {
            this.nitro = Math.max(0, this.nitro - delta * 0.36)
            if(!this.nitro || !this.wantsNitro)
            {
                this.burning = 0
                this.safe = 0.5
            }
        }
        else if(this.wantsNitro && this.nitro > 0.24)
        {
            this.burning = 1
            this.game.world.effects.burst('spark', this.game.player.position, 14, 7, 7)
        }
        this.safe = Math.max(0, this.safe - delta)
        this.push += ((this.burning ? 1 : 0) - this.push) * (1 - Math.exp(- delta * 5))
    }

    /**
     * Each image
     */
    update(delta, local)
    {
        if(!this.isOn)
            return
        this.wait -= this.game.ticker.delta         // Not slowed down after a crash
        this.jumpRest = Math.max(0, (this.jumpRest ?? 0) - delta)
        const { world, hud } = this
        if(this.state === 'ready')
        {
            this.push = 0
            if(this.wait <= 0 && !this.game.worlds.isMoving)
            {
                this.state = 'ride'
                hud.go()
            }
        }
        else if(this.state === 'ride')
            this.ride(delta, local)
        else
            this.fall(delta, local)
        world.spin(this.course, world.time, this.metres)
        this.game.view.chase.push = this.push + clamp((getSpeed(this.metres) - 19) / 21, 0, 1) * 0.5
        hud.update(delta)
    }

    ride(delta, { x, y, z })
    {
        const { world, course, game } = this
        this.time += delta
        this.last = this.metres
        this.metres = Math.max(this.metres, x)
        this.local = { x, y, z }
        const foot = y - BIKE.foot
        const wasAir = this.isAir
        this.isAir = game.physicalVehicle.wheels.inContactCount === 0
        if(wasAir && !this.isAir)
            this.jumpRest = 0

        this.score += (this.metres - this.last) * this.multiplier
        this.chainTime -= delta
        if(this.chain && this.chainTime <= 0)
        {
            this.chain--
            this.chainTime = 1.3
        }
        this.updateNitro(delta)

        course.extend(this.metres + 210)
        if(course.at !== this.shownAt)
        {
            course.forget(this.metres - 14)
            this.shownAt = course.at
            world.show(course)
        }
        world.layRoad(this.metres, course)
        this.setPlace(this.metres)

        // Coins and cans, a bit out of reach is fine
        for(const coin of course.coins)
            if(!coin.isGone && Math.abs(coin.x - x) < 1.5 && Math.abs(coin.z - z) < 1.25 && Math.abs(coin.y - foot - 0.8) < 1.6)
            {
                coin.isGone = true
                this.coins++
                this.add(10, null, false)
                this.fill(0.02)
                game.audio.groups.get('coin')?.play()
                game.haptics?.play('coin')
            }
        for(const can of course.cans)
            if(!can.isGone && Math.abs(can.x - x) < 1.6 && Math.abs(can.z - z) < 1.6 && foot < 2)
            {
                can.isGone = true
                this.fill(0.6)
                this.add(20, 'Nitro')
            }

        // No ground
        if(foot < 0.3 && course.gaps.some(({ from, to }) => x > from + 0.9 && x < to - 0.5))
        {
            // Nitro carries over
            if(this.burning || this.safe > 0)
                this.jump(5.4)
            else
                return this.crash('gap')
        }

        for(const item of course.items)
        {
            const kind = KINDS[item.kind]
            // It starts to roll so that it meets the rider in its own row
            if(kind.speed)
                item.x = item.meet + Math.max(0, (item.meet - this.metres) * kind.speed / getSpeed(item.meet))
            if(item.isGone || item.isPassed)
                continue
            const isOver = item.x - kind.half < x + BIKE.half && item.x + kind.half > this.last - BIKE.half
            if(isOver)
            {
                const away = Math.abs(item.z - z) - kind.wide - BIKE.wide
                const above = foot - kind.high * 0.8
                if(away < 0 && above < 0)
                {
                    if(!this.burning && this.safe <= 0)
                        return this.crash(item.kind)
                    item.isGone = true
                    this.smash(item)
                    world.show(course)
                    continue
                }
                item.away = Math.min(item.away ?? 9, away)
                if(away < 0)
                    item.above = Math.min(item.above ?? 9, above)
            }
            if(item.x + kind.half < x - BIKE.half)
            {
                item.isPassed = true
                if(item.above < 0.75 && item.kind !== 'log')
                    this.near('Close one')
                else if(item.away > 0 && item.away < 0.8)
                    this.near('Near miss')
            }
        }

        this.record()
        this.showGhost(delta)
    }

    near(title)
    {
        this.misses++
        this.add(50, title)
        this.fill(0.09)
        this.game.haptics?.play('near')
        this.game.audio.groups.get('slide')?.play()
    }

    smash(item)
    {
        const at = this.world.at(item.x, 0.8, item.z)
        const { effects } = this.game.world
        effects.burst(item.kind === 'crate' ? 'spark' : 'smoke', at, 9, 8, 7, 1.2)
        effects.burst('earth', at, 12, 10, 9, 1.6)
        this.game.audio.groups.get('hitDefault')?.playRandomNext?.(8, at)
        this.game.view.roll.kick(0.7)
        this.game.haptics?.play('hit', 0.6)
        this.add(40, 'Smash')
    }

    crash(by)
    {
        const { game, world } = this
        this.state = 'crash'
        this.by = by
        this.wait = 0.75
        this.burning = this.push = 0
        this.isFalling = by === 'gap'
        const { body } = game.physicalVehicle.chassis.physical
        const { position } = game.player
        game.player.state = Player.STATE_LOCKED
        const speed = getSpeed(this.metres) / 2
        if(this.isFalling)
        {
            world.floor.setEnabled(false)
            body.setLinvel({ x: - speed * 0.7, y: - 2, z: 0 }, true)
            body.setAngvel({ x: 0, y: 0.6, z: - 2.4 }, true)
        }
        else
        {
            body.setLinvel({ x: speed * 0.22, y: 8, z: (Math.random() - 0.5) * 5 }, true)
            body.setAngvel({ x: (Math.random() - 0.5) * 7, y: (Math.random() - 0.5) * 6, z: 5 }, true)
            const { effects } = game.world
            effects.burst('smoke', position, 10, 6, 6, 1.6)
            effects.burst('spark', position, 20, 10, 9)
            effects.burst(by === 'crate' ? 'flame' : 'earth', position, 14, 9, 9, 1.4)
        }
        game.audio.groups.get('explosions')?.playRandomNext?.(position)
        game.haptics?.play('crash', 0.9)
        game.view.roll.kick(3)
        if(!game.world.effects.calm)
            game.time.bulletTime.activate(0.3)
        this.finish()
    }

    fall(delta, { y })
    {
        const { body } = this.game.physicalVehicle.chassis.physical
        // Out of sight, and it stays there
        if(y < - 2.4 && body.isEnabled())
            body.setEnabled(false)
        if(this.state === 'crash' && this.wait <= 0)
        {
            this.state = 'over'
            this.wait = 0.3
            this.hud.over(this.result)
        }
    }

    finish()
    {
        const { saved } = this
        const score = Math.round(this.score), metres = Math.floor(this.metres), day = getDay()
        const before = saved.best
        const isBest = score > before
        if(saved.day !== day)
            Object.assign(saved, { day, dayBest: 0, ghost: null })
        if(score > saved.dayBest)
        {
            saved.dayBest = score
            saved.ghost = this.samples
        }
        if(isBest)
            Object.assign(saved, { best: score, bestMetres: metres })
        saved.metres = Math.max(saved.metres, metres)
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(saved)) } catch(error) {}
        this.result = { score, metres, coins: this.coins, chain: this.topChain || 1, misses: this.misses, flips: this.flips, isBest, before, by: this.by }
        if(isBest && before)
        {
            this.game.audio.groups.get('fanfare')?.play()
            this.game.haptics?.play('win')
        }
        this.game.upgrades.earn(this.coins + metres / 40, true)
        this.board.finish(this.result)
    }

    /**
     * Surroundings
     */
    setPlace(metres, isForced = false)
    {
        const { places } = this
        let index = 0
        while(places[index + 1] && metres >= places[index + 1].from)
            index++
        if(index === this.placeIndex && !isForced)
            return
        this.placeIndex = index
        const { title, progress, lamp } = places[index]
        const { override } = this.game.dayCycles
        gsap.killTweensOf(override, 'progress')
        if(isForced)
            override.progress = progress
        else
        {
            gsap.to(override, { progress, duration: 9, ease: 'none' })
            this.hud.pop(title, `${places[index].from.toLocaleString('en')} m`, true)
        }
        gsap.to(this.world.settings, { lamp, duration: isForced ? 0.01 : 9 })
    }

    get places()
    {
        return this.world.constructor.PLACES
    }

    /**
     * Best run of the day: only then the same things are on the road
     */
    record()
    {
        const { x, y, z } = this.local
        if(this.samples.length / 3 * STEP <= this.time && this.time < LONGEST)
            this.samples.push(Math.round(x * 10), Math.round(Math.max(- 1, y - BIKE.foot) * 50), Math.round(z * 50))
    }

    readGhost()
    {
        const { saved } = this
        this.path = saved.day === getDay() && Array.isArray(saved.ghost) && saved.ghost.length > 60 && this.game.world.ghosts.choice !== 'off' ? saved.ghost : null
        this.ghost.group.visible = this.ghost.label.visible = false
    }

    showGhost()
    {
        const { path, ghost } = this
        const at = this.time / STEP, i = Math.floor(at) * 3
        const isShown = !!path && i + 5 < path.length
        ghost.group.visible = isShown
        ghost.label.visible = false
        if(!isShown)
            return
        const k = at % 1
        const x = lerp(path[i], path[i + 3], k) / 10, y = lerp(path[i + 1], path[i + 4], k) / 50, z = lerp(path[i + 2], path[i + 5], k) / 50
        ghost.group.position.copy(this.world.at(x, Math.max(0, y), z))
        ghost.group.rotation.set(0, Math.PI, 0)
        const away = Math.hypot(x - this.local.x, z - this.local.z)
        ghost.opacity.value = 0.1 + clamp((away - 1) / 4, 0, 1) * 0.4
        ghost.label.visible = away > 3 && x > this.local.x
        ghost.label.position.copy(ghost.group.position)
        ghost.label.position.y += 3
    }
}

