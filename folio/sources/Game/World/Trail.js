import * as THREE from 'three/webgpu'
import { Game } from '../Game.js'
import { Player } from '../Player.js'
import { part } from './Props.js'
import { Hazards } from './Hazards.js'
import { SummitStation } from './SummitStation.js'
import data from '../../data/trail.json'
import { clamp, lerp } from '../utilities/maths.js'

const STORAGE_KEY = 'ride-trail'
const STEP = 3                          // Metres from one point of the trail to the next
const FUEL = 0.034                      // Of the tank, every second at full throttle
const MEDALS = [ [ 'Gold', 150 ], [ 'Silver', 185 ], [ 'Bronze', 250 ] ]

// "psi" is the best tyre pressure. "grip" of the wheels, "drag" slows the bike down
const GROUNDS = {
    mud: { title: 'Mud', psi: 9, grip: 0.62, drag: 0.55, loose: 1, deep: 1 },
    snow: { title: 'Snow', psi: 9, grip: 0.6, drag: 0.35, loose: 0.85, deep: 0.8 },
    ice: { title: 'Ice', psi: 12, grip: 0.34, drag: 0, loose: 1, deep: 0 },
    rock: { title: 'Rock', psi: 14, grip: 0.95, drag: 0, loose: 0.2, deep: 0 },
    water: { title: 'Creek', psi: 14, grip: 0.7, drag: 0.7, loose: 0.45, deep: 0.3 },
    gravel: { title: 'Gravel', psi: 19, grip: 0.82, drag: 0.05, loose: 0.7, deep: 0.1 },
    logs: { title: 'Logs', psi: 16, grip: 0.95, drag: 0, loose: 0.12, deep: 0 },
    dirt: { title: 'Dirt', psi: 21, grip: 0.95, drag: 0, loose: 0.6, deep: 0.1 },
    wood: { title: 'Wood', psi: 27, grip: 1, drag: 0, loose: 0.1, deep: 0 }
}
const KINDS = { Gravel: 'gravel', Creek: 'water', Logs: 'logs', Mud: 'mud', 'Rock garden': 'rock', 'Steep climb': 'gravel', 'Plank bridge': 'wood', Ruts: 'dirt', 'Side slope': 'dirt', Snow: 'snow', Ice: 'ice', Whoops: 'dirt', Jump: 'dirt' }
const LOW = 7, HIGH = 30                // Tyre pressure
const DIRECTIONS = [ 'E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE' ]

export const getTime = (seconds) => `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(1).padStart(4, '0')}`

/**
 * NEXX Peak: two kilometres of trail from the valley to the snow. Mud, logs, rocks, ice and bridges, with a low gear, tyre
 * pressure, fuel and a winch. Alone against three computer riders, or with everybody in the room. See Party.js
 */
export class Trail
{
    constructor()
    {
        this.game = Game.getInstance()
        this.points = data.points
        this.length = data.length
        this.metres = 0
        this.aside = Infinity           // Metres from the middle of the trail
        this.index = 0
        this.kind = 'dirt'
        this.part = ''
        this.run = null
        this.psi = 21
        this.isAutoPsi = true
        this.gear = 'auto'
        this.isLow = false
        this.fuel = 1
        this.winch = { target: new THREE.Vector3(), time: 0, rest: 0 }
        // Everything the station on top shows
        this.saved = { best: 0, climbs: 0, high: 0, dodges: 0, cheers: 0 }
        try
        {
            const saved = JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? {}
            for(const name in this.saved)
                this.saved[name] = Math.max(0, Number(saved[name]) || 0)
        }
        catch(error) {}

        this.setBoards()
        this.setRope()
        this.hazards = new Hazards(this)
        this.station = new SummitStation(this)
        this.setHud()
        this.setInputs()
        // Before the bike moves, then after it has moved
        this.game.ticker.events.on('tick', () => { this.updateBike() }, 1)
        this.game.ticker.events.on('tick', () => { this.update() }, 13)
    }

    /**
     * Setup
     */
    setBoards()
    {
        const action = () => { import('../Party/Party.js').then(({ Party }) => { Party.play('trail') }) }
        this.game.world.biomes.addItems([
            { type: 'sign', x: 147.5, z: - 38.6, rotation: 2.8, title: 'Climb NEXX Peak', action },
            { type: 'trailBoard', x: 155.5, z: - 38.2, rotation: Math.PI, title: 'NEXX Peak', image: '/world/ui/map/trail.webp', text: 'Two kilometres to the summit: a creek, mud, logs, two bridges, rock gardens, snow and ice. Camp 1 and Camp 2 are on the way. Low gear for the steep parts, soft tyres for the mud, and the winch when nothing else helps. A bike station and a mug wait on top.' }
        ])
    }

    save()
    {
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.saved)) } catch(error) {}
    }

    get medal()
    {
        return this.saved.best ? MEDALS.find(([ , most ]) => this.saved.best <= most)?.[0] : null
    }

    setRope()
    {
        const geometry = part(new THREE.BoxGeometry(1, 0.07, 0.07), '#ffb02e', [ 0.5, 0, 0 ])
        geometry.setAttribute('tint', new THREE.Float32BufferAttribute(new Float32Array(geometry.attributes.position.count * 3).fill(1.4), 3))
        this.rope = new THREE.Mesh(geometry, this.game.world.biomes.material)
        this.rope.receiveShadow = true
        this.rope.visible = false
        this.game.scene.add(this.rope)
    }

    setHud()
    {
        const element = this.element = this.game.domElement.querySelector('.js-trail')
        const hud = this.hud = { text: {} }
        for(const child of element.querySelectorAll('[data-hud]'))
            hud[child.dataset.hud] = child
        hud.marks.innerHTML = data.checks.map(metres => `<i style="left:${(metres / this.length * 100).toFixed(1)}%"></i>`).join('')
        hud.compass.innerHTML = [ ...DIRECTIONS, ...DIRECTIONS, ...DIRECTIONS ].map(name => `<b>${name}</b>`).join('')
        hud.riders = Array.from({ length: 7 }, () => { const dot = document.createElement('i'); dot.hidden = true; hud.dots.append(dot); return dot })

        hud.close.addEventListener('click', () => { hud.close.blur(); this.stop() })
        hud.gearButton.addEventListener('pointerdown', (event) => { event.preventDefault(); this.changeGear() })
        hud.winchButton.addEventListener('pointerdown', (event) => { event.preventDefault(); this.pull() })
        hud.auto.addEventListener('pointerdown', (event) => { event.preventDefault(); this.isAutoPsi = true })
        const slide = (event) =>
        {
            const { left, width } = hud.slider.getBoundingClientRect()
            this.setPsi(lerp(LOW, HIGH, clamp((event.clientX - left) / width, 0, 1)))
        }
        hud.slider.addEventListener('pointerdown', (event) => { event.preventDefault(); hud.slider.setPointerCapture(event.pointerId); slide(event) })
        hud.slider.addEventListener('pointermove', (event) => { if(hud.slider.hasPointerCapture(event.pointerId)) slide(event) })
        // Not for the camera nor the stick below
        for(const child of [ hud.panel, hud.gearButton, hud.winchButton, hud.close ])
            for(const type of [ 'pointerdown', 'touchstart', 'wheel' ])
                child.addEventListener(type, (event) => { event.stopPropagation() }, { passive: true })
    }

    setInputs()
    {
        const { inputs } = this.game
        inputs.addActions([
            { name: 'winch', categories: [ 'wandering', 'racing' ], keys: [ 'Keyboard.KeyZ' ] },
            { name: 'gear', categories: [ 'wandering', 'racing' ], keys: [ 'Keyboard.KeyU' ] },
            { name: 'softer', categories: [ 'wandering', 'racing' ], keys: [ 'Keyboard.Comma' ] },
            { name: 'harder', categories: [ 'wandering', 'racing' ], keys: [ 'Keyboard.Period' ] }
        ])
        inputs.events.on('winch', (action) => { if(action.active) this.pull() })
        inputs.events.on('gear', (action) => { if(action.active && this.run) this.changeGear() })
        inputs.events.on('softer', (action) => { if(action.active && this.run) this.setPsi(this.psi - 2) })
        inputs.events.on('harder', (action) => { if(action.active && this.run) this.setPsi(this.psi + 2) })
    }

    /**
     * The trail
     */
    // Metres to a place, "side" is to the right on the way up
    getPlace(metres, side = 0)
    {
        const t = clamp(metres / STEP, 0, this.points.length - 1.001)
        const i = Math.floor(t), a = this.points[i], b = this.points[i + 1], k = t - i
        const x = b[0] - a[0], z = b[1] - a[1], length = Math.hypot(x, z) || 1
        return { x: a[0] + x * k - z / length * side, z: a[1] + z * k + x / length * side, y: a[2] + (b[2] - a[2]) * k, angle: Math.atan2(- z, x) }
    }

    // Where the bike is on it. In a run only a bit further or back: falling to the turn below doesn't count
    find()
    {
        const { x, y, z } = this.game.player.position
        const { points, run } = this
        this.aside = Infinity
        if(z > - 30 || x < 100)
            return
        const from = run ? Math.max(0, this.index - 8) : 0, to = run ? Math.min(points.length - 1, this.index + 14) : points.length - 1
        let best = Infinity, index = this.index
        for(let i = from; i <= to; i++)
        {
            const away = Math.hypot(points[i][0] - x, points[i][1] - z, (points[i][2] - y) * 0.7)
            if(away < best)
            {
                best = away
                index = i
            }
        }
        const i = clamp(index, 0, points.length - 2), a = points[i], b = points[i + 1]
        const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz) || 1
        this.aside = index === points.length - 1 ? best : Math.abs((x - a[0]) * - dz + (z - a[1]) * dx) / length
        if(best > 14)
            this.aside = best
        if(!run || best < 9)
        {
            this.index = index
            this.metres = clamp(i * STEP + ((x - a[0]) * dx + (z - a[1]) * dz) / length, 0, this.length)
        }
        const here = this.aside < 4.6 ? data.parts.find(([ , start, end ]) => this.metres >= start && this.metres <= end) : null
        this.part = here?.[0] ?? ''
        this.kind = this.part ? KINDS[this.part] : this.aside < 4.6 && this.metres > this.length * 0.94 ? 'snow' : 'dirt'
    }

    /**
     * The bike
     */
    setPsi(value)
    {
        this.isAutoPsi = false
        this.psi = clamp(value, LOW, HIGH)
    }

    changeGear()
    {
        this.gear = { auto: 'low', low: 'high', high: 'auto' }[this.gear]
        this.game.audio.groups.get('click')?.play()
        this.game.haptics?.play('road', 1)
    }

    updateBike()
    {
        const { ground } = this.game.physicalVehicle
        const { run } = this
        const isOn = this.aside < 4.6 && !this.game.worlds?.current && !this.game.plane?.isActive
        const { party, world, worlds, inputs } = this.game
        const isRace = !run && (worlds?.current || world.arena?.mode || party?.race || inputs.filters.has('racing') || this.game.plane?.isActive)
        const { desert, peak } = this.game.terrain.getBiome(this.game.player.position.x, this.game.player.position.z)
        const target = isRace ? [ 0, 0 ] : isOn ? [ GROUNDS[this.kind].loose, GROUNDS[this.kind].deep ] : [ 0.28 + desert * 0.14 + peak * 0.22, 0 ]
        const ease = Math.min(1, this.game.ticker.deltaScaled * 3)
        this.loose = isRace ? 0 : (this.loose ?? 0) + (target[0] - (this.loose ?? 0)) * ease
        ground.loose = this.loose
        ground.deep += (target[1] - ground.deep) * ease
        if(!run)
        {
            // Riding around without a race: a hint of it
            ground.grip = isOn ? lerp(1, GROUNDS[this.kind].grip, 0.5) : 1
            ground.drag = isOn ? GROUNDS[this.kind].drag * 0.4 : 0
            ground.power = isOn ? 1.2 : 1
            ground.top = 1
            return
        }
        const delta = this.game.ticker.deltaScaled / 2
        const { player, physicalVehicle } = this.game
        const surface = GROUNDS[this.kind]

        // Pouring rain
        const { rain } = this.hazards

        // By itself it follows the ground, but only once the ground has changed
        if(this.isAutoPsi)
            this.psi += clamp(surface.psi - this.psi, - 3 * delta, 3 * delta)
        const steep = physicalVehicle.forward.y
        if(this.gear === 'auto')
            this.isLow = this.isLow ? steep > 0.06 || physicalVehicle.xzSpeed < 5 && surface.drag > 0.3 : steep > 0.13 || physicalVehicle.xzSpeed < 2.5 && surface.drag > 0.3
        else
            this.isLow = this.gear === 'low'

        const match = 1 - Math.min(1, Math.abs(this.psi - surface.psi) / 14)
        ground.grip = surface.grip * lerp(0.62, 1.15, match) * (1 - rain * 0.12)
        ground.drag = surface.drag * lerp(1.5, 0.75, match) + (this.psi < 12 && surface.drag < 0.2 ? 0.12 : 0) + rain * (surface.deep ? 0.12 : 0)
        ground.loose = Math.min(1, this.loose * lerp(1.25, 0.9, match))          // Wrong pressure slides more
        ground.power = (this.isLow ? 1.75 : 1) * (this.fuel > 0 ? 1 : 0.4)
        ground.top = (this.isLow ? 0.75 : 1.05) * (this.fuel > 0 ? 1 : 0.5)

        if(run.state === 'running')
            this.fuel = Math.max(0, this.fuel - FUEL * delta * Math.abs(player.accelerating) * (1 + player.boosting * 1.9))
    }

    // Pulls the bike along the trail, over anything
    pull()
    {
        const { winch, run } = this
        if(run?.state !== 'running' || winch.time > 0 || winch.rest > 0)
            return
        const place = this.getPlace(Math.min(this.length, this.metres + 15))
        winch.target.set(place.x, place.y + 0.9, place.z)
        winch.time = 5
        this.game.audio.groups.get('alarm')?.play(this.game.player.position.clone())
    }

    updateWinch(delta)
    {
        const { winch, rope } = this
        winch.rest = Math.max(0, winch.rest - delta)
        if(winch.time <= 0)
            return
        winch.time -= delta
        const { physicalVehicle: vehicle, player } = this.game
        const { body } = vehicle.chassis.physical
        const way = this.way ??= new THREE.Vector3()
        way.copy(winch.target).sub(player.position)
        const distance = way.length()
        if(distance < 3 || winch.time <= 0 || !this.run)
        {
            winch.time = 0
            winch.rest = 2
            rope.visible = false
            return
        }
        way.divideScalar(distance)
        const velocity = body.linvel(), k = 1 - Math.exp(- delta * 5)
        const speed = Math.max(4.2, velocity.x * way.x + velocity.z * way.z)
        body.setLinvel({ x: lerp(velocity.x, way.x * speed, k), y: Math.max(velocity.y, way.y * speed + 0.8), z: lerp(velocity.z, way.z * speed, k) }, true)
        // Nose up and towards the hook
        const spin = body.angvel(), { forward, upward } = vehicle
        const turn = forward.z * way.x - forward.x * way.z
        body.setAngvel({ x: spin.x * 0.9 - upward.z * delta * 9, y: lerp(spin.y, turn * 3, k), z: spin.z * 0.9 + upward.x * delta * 9 }, true)

        rope.visible = true
        rope.position.copy(player.position).addScaledVector(forward, 0.9)
        way.copy(winch.target).sub(rope.position)
        const length = way.length()
        rope.quaternion.setFromUnitVectors(this.axis ??= new THREE.Vector3(1, 0, 0), way.divideScalar(length))
        rope.scale.set(length, 1, 1)
    }

    /**
     * The race
     */
    // Where events can happen: racing, or riding up without a race
    get isLive()
    {
        const { run } = this
        if(run)
            return run.state === 'running'
        const { worlds, plane, world, party, story } = this.game
        return this.aside < 8 && !worlds?.current && !plane?.isActive && !world.arena?.mode && !party?.race && !story?.isActive
    }

    // Nothing falls on bridges, camps, jumps, logs and rocks
    isClear(from, to)
    {
        return !data.parts.some(([ name, start, end ]) => [ 'Plank bridge', 'Logs', 'Jump', 'Rock garden', 'Ice' ].includes(name) && start < to && end > from)
            && !data.camps.some(camp => camp > from - 12 && camp < to + 12)
    }

    warn(text, kind)
    {
        const { warn } = this.hud
        warn.textContent = text
        warn.dataset.kind = kind
        warn.classList.remove('is-visible')
        void warn.offsetWidth
        warn.classList.add('is-visible')
        if(!this.run)
            this.game.world.arena.hud.say(text, 1.4)
        else if(kind !== 'hit')
            this.game.audio.groups.get('click')?.play()
    }

    praise(text, combo)
    {
        if(this.run)
            this.warn(combo > 1 ? `${text}  x${combo}` : text, 'good')
    }

    // "wait" is in seconds, the same for everybody in the room
    start(lane = 0, isTogether = false, wait = 9, seed = undefined)
    {
        const { worlds, story, party, overlay, player, world } = this.game
        this.run && this.stop()
        if(!worlds.canMove)
            return false
        story?.isActive && story.stop()
        party?.stopRace()
        for(const rider of party?.riders.values() ?? [])
            rider.trailTime = null
        const run = this.run = { state: 'waiting', isTogether, left: isTogether ? Math.max(4.5, wait) : 4.5, lane, time: 0, gate: 0, lost: 0, place: 1, bots: [] }
        this.hazards.reset(seed)
        this.fuel = 1
        this.psi = 19
        this.isAutoPsi = true
        this.gear = 'auto'
        this.index = 3
        this.metres = 9
        overlay.show(() =>
        {
            if(this.run !== run)
                return overlay.hide()
            if(worlds.current)
                worlds.close()
            player.state = Player.STATE_LOCKED
            this.line()
            if(!isTogether)
                run.bots = world.arena.lands.desert.riders.map((rider, i) => ({ rider, metres: 8 - i * 2.4, lane: i % 2 ? - 1.3 : 1.3, speed: 0, skill: [ 13.8, 12.8, 11.8 ][i], lean: 0 }))
            this.element.classList.add('is-visible')
            document.documentElement.classList.add('is-on-trail')
            this.game.layout?.apply()
            // Blinks until it was pressed once
            this.game.stick.held.pedal.classList.add('is-new')
            overlay.hide()
        })
        return true
    }

    // At the start
    line()
    {
        const { run } = this
        const place = this.getPlace(11 - run.lane * 2.7, run.lane % 2 ? 1.4 : - 1.4)
        this.index = 3
        this.metres = 9
        this.put(place)
        this.game.view.chase.face(place.angle)
        run.state = 'countdown'
    }

    isLeftOutside(index)
    {
        const { points } = this
        const a = points[clamp(index, 0, points.length - 2)], b = points[clamp(index, 0, points.length - 2) + 1], [ topX, topZ ] = points[points.length - 1]
        return (a[0] - topX) * (b[1] - a[1]) - (a[1] - topZ) * (b[0] - a[0]) > 0
    }

    put(place)
    {
        const { physicalVehicle, view } = this.game
        physicalVehicle.moveTo(new THREE.Vector3(place.x, place.y + 1.4, place.z), place.angle)
        view.focusPoint.smoothedPosition.set(place.x, view.focusPoint.smoothedPosition.y, place.z)
    }

    // The last flag
    getRespawn()
    {
        const { run } = this
        run.lost = 0
        this.hazards.clear()
        const metres = run.gate ? data.checks[run.gate - 1] + 2 : 9
        this.index = Math.floor(metres / STEP)
        this.fuel = Math.max(this.fuel, 0.35)
        const place = this.getPlace(metres)
        return { position: new THREE.Vector3(place.x, place.y + 1.4, place.z), rotation: place.angle }
    }

    stop()
    {
        const { run } = this
        if(!run)
            return
        if(this.game.player.state === Player.STATE_LOCKED && run.state !== 'running')
            this.game.player.state = Player.STATE_DEFAULT
        for(const { rider } of run.bots)
            rider.mesh.visible = false
        this.save()
        this.run = null
        this.hazards.clear()
        this.winch.time = 0
        this.rope.visible = false
        this.element.classList.remove('is-visible')
        document.documentElement.classList.remove('is-on-trail')
        this.game.layout?.apply()
        this.game.missions.show()
    }

    // 0 to 250 for the others, 251 at the summit
    getProgress()
    {
        const { run } = this
        return run.state === 'done' ? 251 : run.state === 'running' ? Math.round(this.metres / this.length * 250) : 0
    }

    // Everybody else in the race: { share, colour, time }
    getOthers()
    {
        const { run } = this
        if(!run.isTogether)
            return run.bots.map(({ metres, rider, time }) => ({ share: metres / this.length, colour: rider.color, time }))
        return [ ...this.game.party?.riders.values() ?? [] ].filter(rider => rider.trailTime || rider.progress !== null && rider.position.x > 100 && rider.position.z < - 30).map(rider => ({ share: rider.trailTime ? 1 : rider.progress, colour: typeof rider.tint === 'string' ? rider.tint : '#ffd84a', time: rider.trailTime }))
    }

    finish()
    {
        const { run } = this
        const { world, audio, haptics, upgrades, party, player, worlds } = this.game
        run.state = 'done'
        const time = Math.round(run.time * 10) / 10
        run.place = 1 + this.getOthers().filter(other => other.time && other.time < run.time).length
        const { best } = this.saved
        const isBest = !best || time < best
        const isFirst = !best
        if(isBest)
        {
            this.saved.best = time
        }
        if(run.isTogether)
            party?.link.say({ e: 'trail-done', t: time })
        const medal = MEDALS.find(([ , most ]) => time <= most)?.[0]
        const { bonus, dodges } = this.hazards
        const coins = (run.place === 1 ? 120 : 60) + (isFirst ? 100 : 0) + bonus
        upgrades.earn(coins)
        this.arrive(time)
        world.arena.hud.say(run.place === 1 ? 'Summit! You won!' : 'Summit!', 3)
        audio.groups.get('fanfare')?.play()
        haptics?.play('win')
        world.confetti?.pop(player.position.clone())
        setTimeout(() =>
        {
            if(this.run !== run)
                return
            const { place, isTogether } = run
            this.stop()
            worlds.showCard({
                title: [ 'You won!', 'Second', 'Third' ][place - 1] ?? `Number ${place}`,
                text: `${medal ? `${medal} medal. ` : ''}${isBest && !isFirst ? 'Your best climb so far. ' : ''}${coins} coins for your bike.`,
                facts: [ [ getTime(time), 'Your time' ], [ getTime(this.saved.best), 'Your best' ], [ getTime(MEDALS[0][1]), 'Gold medal' ], [ `+${bonus}`, `${dodges} dodges` ] ],
                isGold: medal === 'Gold',
                buttons: [ { label: isTogether ? 'Race again' : 'Climb again', isMain: true, action: () => { import('../Party/Party.js').then(({ Party }) => { Party.play('trail') }) } }, { label: 'Peak station', action: () => { this.station.show() } } ]
            })
        }, 2600)
    }

    // In the summit book, whether it was a race or not
    arrive(time = null)
    {
        this.isUp = true
        this.saved.climbs++
        this.saved.high = this.length
        this.saved.dodges += this.run ? this.hazards.dodges : 0
        this.save()
        this.game.missions.report('summit')
        this.station.arrive(time)
    }

    updateRun(delta)
    {
        const { run } = this
        const { world, player, audio, plane, worlds, haptics } = this.game
        const { hud } = world.arena
        if(run.state === 'waiting' || run.state === 'countdown')
        {
            const before = Math.ceil(run.left)
            run.left -= delta
            const now = Math.ceil(run.left)
            if(run.state === 'waiting')
            {
                run.left = Math.max(run.left, 0.5)
                return
            }
            if(now !== before && now > 0 && now <= 3)
            {
                hud.say(String(now), 0.8)
                audio.groups.get('click')?.play()
            }
            if(run.left <= 0)
            {
                run.state = 'running'
                player.state = Player.STATE_DEFAULT
                hud.say('Go!', 1)
                audio.groups.get('whistle')?.play(player.position.clone())
            }
            return
        }
        if(run.state === 'running')
        {
            run.time += delta
            if(plane.isActive || worlds.current || run.time > 1800)
                return this.stop()

            // Flags: a place to come back to, and fuel
            if(run.gate < data.checks.length && this.metres >= data.checks[run.gate] && this.aside < 7)
            {
                run.gate++
                this.fuel = Math.min(1, this.fuel + 0.26)
                audio.groups.get(`note${run.gate % 8}`)?.play()
                haptics?.play('land', 0.6)
                hud.say(run.gate === 7 ? 'Camp 1' : run.gate === 13 ? 'Camp 2' : `Flag ${run.gate} of ${data.checks.length}`, 1.1)
            }
            if(this.part !== run.part)
            {
                run.part = this.part
                if(this.part)
                    this.hud.part.classList.remove('is-new'), void this.hud.part.offsetWidth, this.hud.part.classList.add('is-new')
            }

            // Fallen off: back to the flag
            const away = player.position.y - this.points[this.index][2]
            run.lost = this.aside > 9 || Math.abs(away) > 7 ? run.lost + delta : 0
            if(run.lost > 2.5 && player.state === Player.STATE_DEFAULT)
            {
                run.lost = - 4
                hud.say('Back to the last flag', 1.6)
                player.respawn()
            }
            const others = this.getOthers(), share = this.metres / this.length
            run.place = 1 + others.filter(other => other.share > share).length
            run.count = others.length + 1
            if(this.metres > this.length - 7 && run.gate === data.checks.length)
                this.finish()
        }
        this.updateBots(delta)
    }

    updateBots(delta)
    {
        const { run } = this
        for(const bot of run.bots)
        {
            const kind = data.parts.find(([ , start, end ]) => bot.metres >= start && bot.metres <= end)?.[0]
            const slow = kind ? { Mud: 0.62, 'Rock garden': 0.66, Logs: 0.7, Ice: 0.75, Snow: 0.8, Creek: 0.75, 'Steep climb': 0.8 }[kind] ?? 0.92 : 1
            const pull = run.state === 'done' ? 0 : clamp((this.metres - bot.metres) * 0.06, - 3.6, 3)
            const wanted = bot.metres >= this.length - 6 ? 0 : (bot.skill + pull) * slow
            bot.speed += (wanted - bot.speed) * Math.min(1, delta * 1.6)
            const before = bot.metres
            bot.metres = Math.min(this.length - 4, bot.metres + bot.speed * delta)
            if(before < this.length - 8 && bot.metres >= this.length - 8)
                bot.time = run.time
            const near = run.bots.find(other => other !== bot && Math.abs(other.metres - bot.metres) < 3.5 && other.metres > bot.metres)
            const lane = near ? - Math.sign(near.lane || 1) * 1.4 : Math.sin(bot.metres * 0.045 + bot.skill * 9) * 1.5
            bot.lane += clamp(lane - bot.lane, - 3 * delta, 3 * delta)

            const { mesh } = bot.rider
            const place = this.getPlace(bot.metres, bot.lane), ahead = this.getPlace(bot.metres + 2.4, bot.lane)
            mesh.visible = mesh.position.distanceTo(this.game.view.camera.position) < 80
            const bump = kind === 'Logs' || kind === 'Rock garden' ? Math.abs(Math.sin(bot.metres * 1.1)) * 0.22 : 0
            const turn = Math.atan2(Math.sin(ahead.angle - place.angle), Math.cos(ahead.angle - place.angle))
            bot.lean += (clamp(- turn * bot.speed * 0.3, - 0.5, 0.5) - bot.lean) * Math.min(1, delta * 4)
            mesh.position.set(place.x, place.y + bump, place.z)
            mesh.rotation.set(bot.lean, place.angle, Math.atan2(ahead.y - place.y, 2.4) + bump * 0.6, 'YZX')
        }
    }

    /**
     * Update
     */
    update()
    {
        const { reveal, ticker, player } = this.game
        if(reveal.step !== 2)
            return
        const delta = Math.min(0.1, ticker.deltaScaled / 2)
        if(this.game.worlds?.current && !this.run)
            this.aside = Infinity
        else
            this.find()

        // Another mountain for the next ride up
        if(!this.run)
        {
            this.away = this.aside > 30 ? (this.away ?? 0) + delta : 0
            if(this.away > 5 && this.hazards.next)
                this.hazards.reset()
            if(Math.abs(this.metres - (this.was ?? 0)) > 30)
                this.hazards.skipTo(this.metres)
            this.was = this.metres
        }
        this.hazards.update(delta)
        if(this.isLive && this.metres > this.saved.high)
            this.saved.high = this.metres

        // The summit, also without a race
        if(!this.run)
        {
            if(this.aside < 9 && this.metres > this.length - 10 && !this.isUp)
            {
                this.isUp = true
                this.arrive()
            }
            else if(this.isUp && this.metres < this.length - 60)
                this.isUp = false
            return
        }
        this.updateWinch(delta)
        this.updateRun(delta)
        if(this.run)
            this.updateHud()
    }

    set(name, value)
    {
        const { hud } = this
        if(hud.text[name] !== value)
            hud[name].textContent = hud.text[name] = value
    }

    updateHud()
    {
        const { hud, run } = this
        const { physicalVehicle: vehicle, dayCycles, ticker, view } = this.game
        const { forward, sideward, wheels } = vehicle
        const pitch = Math.asin(clamp(forward.y, - 1, 1)) * 57.3, roll = - Math.asin(clamp(sideward.y, - 1, 1)) * 57.3
        hud.pitchDial.style.transform = `rotate(${(- pitch).toFixed(1)}deg)`
        hud.rollDial.style.transform = `rotate(${roll.toFixed(1)}deg)`
        const angle = ((Math.atan2(forward.z, forward.x) / (Math.PI * 2)) % 1 + 1) % 1
        hud.compass.style.transform = `translateX(${(- (angle * 8 + 8.5) * 26).toFixed(1)}px)`

        // Words and bars change ten times a second
        this.tick = (this.tick ?? 0) - ticker.delta
        if(this.tick > 0)
            return
        this.tick = 0.1
        this.set('roll', `${Math.abs(Math.round(roll))}°`)
        this.set('pitch', `${Math.abs(Math.round(pitch))}°`)
        hud.rollDial.parentElement.classList.toggle('is-danger', Math.abs(roll) > 32)
        hud.pitchDial.parentElement.classList.toggle('is-danger', Math.abs(pitch) > 32)

        const hours = (12 + dayCycles.progress * 24) % 24
        this.set('clock', `${Math.floor(hours)}:${String(Math.floor(hours % 1 * 6) * 10).padStart(2, '0')}`)
        hud.sun.style.transform = `rotate(${((hours - 12) * 9).toFixed(0)}deg)`
        hud.sun.classList.toggle('is-night', hours > 19 || hours < 6)
        this.set('time', getTime(run.time))
        this.set('left', `${((this.length - this.metres) / 1000).toFixed(2)} km`)
        this.set('place', run.count > 1 ? `${run.place}/${run.count}` : 'Solo')
        const share = this.metres / this.length * 100
        hud.fill.style.width = `${share.toFixed(1)}%`
        const others = this.getOthers()
        hud.riders.forEach((dot, i) =>
        {
            const other = others[i]
            dot.hidden = !other
            if(other)
            {
                dot.style.left = `${(other.share * 100).toFixed(1)}%`
                dot.style.background = other.colour
            }
        })
        ;[ ...hud.marks.children ].forEach((mark, i) => { mark.classList.toggle('is-done', i < run.gate) })

        const surface = GROUNDS[this.kind]
        this.set('part', this.part && this.part !== surface.title ? this.part : surface.title)
        const down = [ wheels.items[0].inContact || wheels.items[1].inContact, wheels.items[2].inContact || wheels.items[3].inContact ]
        hud.front.classList.toggle('is-down', down[0])
        hud.back.classList.toggle('is-down', down[1])
        this.set('wheels', `${down[0] + down[1]}/2`)
        this.set('psi', `${Math.round(this.psi)} psi`)
        hud.knob.style.left = `${((this.psi - LOW) / (HIGH - LOW) * 100).toFixed(1)}%`
        hud.goal.style.left = `${((surface.psi - LOW) / (HIGH - LOW) * 100).toFixed(1)}%`
        hud.auto.classList.toggle('is-on', this.isAutoPsi)
        hud.fuel.style.width = `${(this.fuel * 100).toFixed(0)}%`
        hud.fuel.classList.toggle('is-low', this.fuel < 0.2)
        this.set('speed', String(Math.round(vehicle.xzSpeed * 3.6)))
        this.set('gear', this.isLow ? 'L' : 'H')
        this.set('gearMode', this.gear === 'auto' ? 'Auto' : 'Manual')
        hud.gearButton.classList.toggle('is-on', this.gear !== 'auto')
        hud.winchButton.classList.toggle('is-on', this.winch.time > 0)
        const isStuck = run.state === 'running' && run.time > 6 && vehicle.xzSpeed < 1.2 && this.winch.time <= 0
        this.stuck = isStuck ? (this.stuck ?? 0) + 0.1 : 0
        hud.winchButton.classList.toggle('is-needed', this.stuck > 1)
    }
}
