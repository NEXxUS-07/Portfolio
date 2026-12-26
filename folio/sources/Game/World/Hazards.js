import * as THREE from 'three/webgpu'
import { Game } from '../Game.js'
import { wildRock } from './Wild.js'
import { ball, part, tube } from './Props.js'
import { clamp, lerp } from '../utilities/maths.js'

const ROCKS = 7
const GAP = 58                  // Metres between two events
const SIGN = - 1         // Falls away from the wall
const WARNINGS = { snowball: 'Snowball! Move aside', rocks: 'Falling rocks!', fire: 'Burning tree!', rain: 'Cloudburst: the mud gets deeper', gust: 'Storm wind! Hold on', snake: 'Anaconda! Let it pass', nuts: 'Monkeys throw coconuts!', tree: 'Falling tree!', stampede: 'Buffalo herd! Wait or race them', charge: 'Angry rhino! Get out of its way', sand: 'Sandstorm! Follow the markers' }
const HURT = { snowball: 0.17, rocks: 0.1, fire: 0.13, tree: 0.13, snake: 0.15, nuts: 0.06, stampede: 0.15, charge: 0.2 }
const SEGMENTS = 17

const createRandom = (seed) => () =>
{
    seed = (seed + 0x6D2B79F5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

/**
 * The mountain is alive: snowballs, falling rocks, burning trees, cloudbursts and wind. In the jungle it's snakes, coconuts and
 * falling trees, in the Safari herds that cross, a rhino and sandstorms. Where they can happen is in data/offroad.js. Each climb has other events at other
 * places, but everybody in a race gets the same ones. Close dodges in a row are worth more and more coins.
 * Everything is built once and only moved, so nothing has to be prepared during a ride.
 */
export class Hazards
{
    constructor(trail)
    {
        this.game = Game.getInstance()
        this.trail = trail
        this.events = []
        this.active = null
        this.combo = 0
        this.bonus = 0
        this.dodges = 0
        this.rain = 0
        this.wind = 0
        this.sand = 0               // How much of it is in the air
        this.rest = 0               // Seconds until something can hit again
        this.object = new THREE.Vector3()

        this.ball = this.build([ ball(1, '#f4f7ff'), ...[ 0, 1, 2, 3, 4, 5 ].map(i => ball(0.42, i % 2 ? '#dfe6ff' : '#ffffff', [ Math.sin(i * 2.4) * 0.66, Math.cos(i * 1.7) * 0.66, Math.sin(i * 1.1 + 1) * 0.6 ])) ])
        this.rocks = Array.from({ length: ROCKS }, (_, i) => ({ mesh: this.build([ wildRock(1.08, [ 0, 0, 0 ], [ 1.1, 0.9, 1 ], { seed: 80 + i * 3, moss: 0, detail: 3, dark: [ '#4f4b46', '#5c554d', '#565450' ][i % 3], light: [ '#a09a90', '#b0a593', '#979796' ][i % 3] }) ]), velocity: new THREE.Vector3(), radius: 0.6 + i % 3 * 0.18, isOn: false }))
        this.tree = this.build([ tube(0.2, 0.36, 6, 7, '#4a2a22', [ 0, 3, 0 ]), ...[ 1.6, 2.7, 3.7, 4.7 ].flatMap((y, i) => [ tube(0.04, 0.1, 1.5, 5, '#3a2020', [ Math.cos(i * 2) * 0.55, y, Math.sin(i * 2) * 0.55 ], [ Math.sin(i * 2) * 1.1, 0, - Math.cos(i * 2) * 1.1 ]) ]), ...[ 1, 2.2, 3.4, 4.6 ].map(y => tube(0.24, 0.3, 0.24, 7, '#ff7a2c', [ 0, y, 0 ])) ])
        this.nuts = Array.from({ length: ROCKS }, (_, i) => ({ mesh: this.build([ ball(0.9, '#6b4028'), part(new THREE.IcosahedronGeometry(0.4, 0), '#8f5c3c', [ 0, 0.62, 0 ]) ]), velocity: new THREE.Vector3(), radius: 0.36, isOn: false }))
        this.trunk = this.build([ tube(0.3, 0.44, 6.4, 8, '#7a5638', [ 0, 3.2, 0 ]), ...[ 1.4, 2.8, 4.4 ].map((y, i) => tube(0.05, 0.12, 1.3, 5, '#6b4a30', [ Math.cos(i * 2) * 0.6, y, Math.sin(i * 2) * 0.6 ], [ Math.sin(i * 2) * 1.1, 0, - Math.cos(i * 2) * 1.1 ])), ...[ [ 0, 6.6, 0, 0.9 ], [ 0.6, 6, 0.5, 0.6 ], [ - 0.5, 6.1, - 0.5, 0.65 ] ].map(([ x, y, z, size ], i) => part(new THREE.DodecahedronGeometry(size, 0), i % 2 ? '#4f8f3a' : '#6fae3e', [ x, y, z ], [ i, i * 2, 0 ])), ...[ 0.9, 2.2, 3.6 ].map((y, i) => part(new THREE.DodecahedronGeometry(0.24, 0), '#7fb544', [ i % 2 ? 0.3 : - 0.3, y, 0.2 ])) ])
        // Body in pieces, thick in the middle, with the pattern of an anaconda
        this.snake = Array.from({ length: SEGMENTS }, (_, i) =>
        {
            const thick = i === 0 ? 0.36 : 0.44 * Math.sin(Math.PI * Math.min(0.94, 0.2 + i / SEGMENTS * 0.8)) + 0.04
            return this.build(i === 0 ? [
                part(new THREE.IcosahedronGeometry(0.4, 1), '#5f7f2c', [ 0, 0, 0 ], [ 0, 0, 0 ], [ 1.35, 0.72, 0.95 ]), part(new THREE.IcosahedronGeometry(0.3, 1), '#e0c25a', [ 0.1, - 0.12, 0 ], [ 0, 0, 0 ], [ 1.4, 0.5, 0.9 ]),
                ...[ - 1, 1 ].flatMap(side => [ ball(0.09, '#ffd84a', [ 0.22, 0.2, side * 0.22 ]), ball(0.045, '#1d1721', [ 0.29, 0.22, side * 0.25 ]) ]), part(new THREE.BoxGeometry(0.42, 0.02, 0.05), '#e23b2c', [ 0.66, - 0.05, 0 ])
            ] : [ part(new THREE.IcosahedronGeometry(thick, 1), i % 2 ? '#6b8a30' : '#5a7628', [ 0, 0, 0 ], [ 0, 0, 0 ], [ 1.25, 0.9, 1 ]), part(new THREE.IcosahedronGeometry(thick * 0.55, 0), i % 2 ? '#2e3a1a' : '#e0c25a', [ 0, thick * 0.5, 0 ], [ 0, 0, 0 ], [ 1.1, 0.8, 1.1 ]) ])
        })
        this.meshes = [ this.ball, this.tree, this.trunk, ...this.rocks.map(rock => rock.mesh), ...this.nuts.map(nut => nut.mesh), ...this.snake ]
        this.reset()
    }

    build(parts)
    {
        const count = parts.reduce((sum, geometry) => sum + geometry.attributes.position.count, 0)
        const geometry = new THREE.BufferGeometry()
        for(const name of [ 'position', 'normal', 'color' ])
        {
            const array = new Float32Array(count * 3)
            let at = 0
            for(const item of parts)
            {
                array.set(item.attributes[name].array, at)
                at += item.attributes[name].array.length
            }
            geometry.setAttribute(name, new THREE.Float32BufferAttribute(array, 3))
        }
        geometry.setAttribute('tint', new THREE.Float32BufferAttribute(new Float32Array(count * 3).fill(1), 3))
        const mesh = new THREE.Mesh(geometry, this.game.world.biomes.material)
        mesh.castShadow = mesh.receiveShadow = true
        mesh.visible = false
        this.game.scene.add(mesh)
        return mesh
    }

    // Another mountain each time. The same seed gives the same one
    reset(seed = Math.floor(Math.random() * 1e9))
    {
        this.clear()
        const random = this.random = createRandom(seed)
        this.combo = this.bonus = this.dodges = 0
        const { hazards, rain, name: map } = this.trail.map
        // Loose rocks are of the stone of the land
        if(this.stone !== map)
        {
            this.stone = map
            const colour = map === 'redrock' ? [ 1.5, 0.84, 0.62 ] : [ 1, 1, 1 ]
            for(const { mesh: { geometry: { attributes: { tint } } } } of this.rocks)
            {
                tint.array.forEach((_, i, list) => { list[i] = colour[i % 3] })
                tint.needsUpdate = true
            }
        }
        const muds = rain ?? this.trail.data.parts.filter(([ name ]) => name === 'Mud' || name === 'Swamp').map(([ , from ]) => from - 40)
        const events = muds.filter(() => random() < 0.6).map(at => ({ kind: 'rain', at }))
        if(!events.length)
            events.push({ kind: 'rain', at: muds[Math.floor(random() * muds.length)] })
        for(const kind in hazards)
        {
            const { from, to, count } = hazards[kind]
            for(let i = 0, tries = 0; i < count && tries < 40; tries++)
            {
                const at = from + random() * (to - from)
                if(events.some(event => Math.abs(event.at - at) < GAP) || !this.trail.isClear(at + 14, at + 52))
                    continue
                events.push({ kind, at })
                i++
            }
        }
        this.events = events.sort((a, b) => a.at - b.at)
        this.next = 0
    }

    clear()
    {
        this.active = null
        for(const mesh of this.meshes)
            mesh.visible = false
        for(const rock of [ ...this.rocks, ...this.nuts ])
            rock.isOn = false
        for(const runner of this.getRunners('buffalo').concat(this.getRunners('rhino')))
            runner.state = null
    }

    // Animals of the Safari that are kept for this
    getRunners(name)
    {
        return this.game.worlds?.getLand('safari')?.animals.runners[name] ?? []
    }

    // From here on. Used after a jump to another place
    skipTo(metres)
    {
        this.next = this.events.findIndex(event => event.at >= metres - 4)
        if(this.next < 0)
            this.next = this.events.length
    }

    start(event)
    {
        const { trail, random } = this
        const { at, kind } = event
        this.active = { kind, at, time: 0, closest: Infinity, isHit: false, inside: trail.map.isRound ? trail.isLeftOutside(Math.floor((at + 30) / 3)) ? 1 : - 1 : random() < 0.5 ? 1 : - 1 }
        const { active } = this
        trail.warn(WARNINGS[kind], kind)
        this.game.haptics?.play('tap')
        if(kind === 'snowball')
            Object.assign(active, { metres: at + 50, lane: (random() < 0.5 ? - 1 : 1) * lerp(1.1, 1.6, random()), side: 0, radius: 1.3, speed: 4 })
        else if(kind === 'rocks' || kind === 'nuts')
        {
            const { audio } = this.game
            if(kind === 'rocks')
                audio.groups.get('slide')?.play?.(this.toPoint(at + 34, active.inside * 6))
            active.list = this[kind]
            active.list.forEach((rock, i) => { Object.assign(rock, { isOn: false, isDone: false, closest: Infinity, delay: 0.15 + random() * 0.5, metres: at + 18 + i * 5 + random() * 3, speed: lerp(3.6, 6, random()) }) })
        }
        else if(kind === 'stampede')
            Object.assign(active, { metres: at + 34, way: active.inside, list: this.getRunners('buffalo').map((runner, i) => ({ runner, side: - 17 - i * 3.1 - random() * 2, ahead: (random() - 0.5) * 9, speed: lerp(5.2, 6.6, random()) })) })
        else if(kind === 'charge')
            Object.assign(active, { metres: at + 48, runner: this.getRunners('rhino')[0], lane: 0, speed: 3 })
        else if(kind === 'snake')
            Object.assign(active, { metres: at + 26, way: active.inside, head: - 6.4 })
        else if(kind === 'fire' || kind === 'tree')
        {
            const place = trail.getPlace(at + 38, active.inside * 4.3)
            Object.assign(active, { place, metres: at + 38, fall: 0, isFalling: false, spots: [ [ 24, 5.2 ], [ 30, - 5 ], [ 45, 5.4 ], [ 50, - 5.2 ] ].map(([ ahead, side ]) => trail.getPlace(at + ahead, side)) })
            active.tree = kind === 'fire' ? this.tree : this.trunk
            active.tree.position.set(place.x, this.game.terrain.getHeight(place.x, place.z) - 0.1, place.z)
            active.tree.visible = true
        }
    }

    toPoint(metres, side)
    {
        const { x, y, z } = this.trail.getPlace(metres, side)
        return new THREE.Vector3(x, y, z)
    }

    // Thrown off the line, but never out of the race
    hit(x, z, force, kind)
    {
        const { active } = this
        if(this.rest > 0)
            return
        this.rest = 1.6
        active.isHit = true
        this.combo = 0
        const { player, physicalVehicle, haptics, view, audio, world } = this.game
        const { body } = physicalVehicle.chassis.physical
        const away = Math.hypot(player.position.x - x, player.position.z - z) || 1
        const velocity = body.linvel(), push = force * (physicalVehicle.isTruck ? 0.32 : 0.5) / away
        body.setLinvel({ x: velocity.x * 0.25 + (player.position.x - x) * push, y: physicalVehicle.isTruck ? 1.3 : 2.4, z: velocity.z * 0.25 + (player.position.z - z) * push }, true)
        body.setAngvel({ x: 0, y: (Math.random() < 0.5 ? - 1 : 1) * 1.1, z: 0 }, true)
        haptics?.play('crash', 0.8)
        view.chase.land(1)
        audio.groups.get('hitDefault')?.playRandomNext?.(120, player.position)
        world.effects.burst(kind, player.position, 14, 6, 5, 1.2)
        this.trail.warn('Ouch!', 'hit')
        this.trail.hurt(HURT[active.kind] ?? 0.1)
    }

    // Passed without a touch. In a row it counts more
    dodge(distance, near)
    {
        this.dodges++
        this.combo++
        const isClose = distance < near
        const coins = (isClose ? 5 : 2) * Math.min(this.combo, 6)
        this.bonus += coins
        this.trail.praise(`${isClose ? 'Close one!' : 'Dodged'}  +${coins}`, this.combo)
        this.game.audio.groups.get(`note${Math.min(7, this.combo)}`)?.play?.()
        this.game.haptics?.play('land', 0.4)
    }

    update(delta)
    {
        const { active, trail, game } = this
        this.rest = Math.max(0, this.rest - delta)
        // The rider catches the bike after a hit
        if(this.rest > 0.5)
        {
            const { body } = game.physicalVehicle.chassis.physical
            const spin = body.angvel(), keep = Math.exp(- delta * 9)
            body.setAngvel({ x: spin.x * keep, y: spin.y, z: spin.z * keep }, true)
        }
        const isRaining = active?.kind === 'rain', isWindy = active?.kind === 'gust' && active.time < 7 || active?.kind === 'sand' && active.time < 13
        this.rain += clamp((isRaining ? 1 : 0) - this.rain, - delta * 0.35, delta * 0.7)
        this.wind += clamp((isWindy ? 1 : 0) - this.wind, - delta * 0.5, delta)
        this.sand += clamp((active?.kind === 'sand' && active.time < 13 ? 1 : 0) - this.sand, - delta * 0.4, delta * 0.45)
        Object.assign(game.climate.local ??= {}, { rain: this.rain, wind: this.wind })

        if(!trail.isLive)
        {
            if(active)
                this.clear()
            return
        }
        if(!active)
        {
            const event = this.events[this.next]
            if(event && trail.metres >= event.at)
            {
                this.next++
                if(trail.metres < event.at + 25)
                    this.start(event)
            }
            return
        }
        active.time += delta
        if(this[`run${active.kind[0].toUpperCase()}${active.kind.slice(1)}`](active, delta, game.player.position) || active.time > 60)
            this.clear()
    }

    /**
     * Events: true when they are over
     */
    getAway(position, x, y, z)
    {
        return Math.hypot(position.x - x, (position.y - y) * 0.8, position.z - z)
    }
}

Object.assign(Hazards.prototype, {
    // It grows on the way down and picks a side
    runSnowball(active, delta, position)
    {
        const { trail, game } = this
        const mesh = this.ball
        active.speed = Math.min(6.6, active.speed + delta * 0.9)
        active.radius = Math.min(1.95, active.radius + delta * 0.11)
        const before = active.metres
        active.metres -= active.speed * delta
        const ahead = active.metres - trail.metres
        // Changes the side once, long before it arrives
        if(ahead < 30 && !active.isSet)
        {
            active.isSet = true
            if(this.random() < 0.4)
                active.lane *= - 1
        }
        active.side += clamp(active.lane - active.side, - delta * 1.7, delta * 1.7)
        const { x, y, z, angle } = trail.getPlace(active.metres, active.side)
        mesh.visible = true
        mesh.position.set(x, y + active.radius * 0.92, z)
        mesh.scale.setScalar(active.radius)
        // Rolls towards the rider
        mesh.quaternion.premultiply((this.turn ??= new THREE.Quaternion()).setFromAxisAngle(this.object.set(- Math.sin(angle), 0, - Math.cos(angle)), - (before - active.metres) / active.radius))
        active.tick = (active.tick ?? 0) + delta
        if(active.tick > 0.05)
        {
            active.tick = 0
            game.world.effects.emit('snow', x + (Math.random() - 0.5) * 2.4, y + 0.3, z + (Math.random() - 0.5) * 2.4, (Math.random() - 0.5) * 4, 3 + Math.random() * 3, (Math.random() - 0.5) * 4, 1.6)
        }
        const away = this.getAway(position, x, y + 0.9, z) - active.radius
        active.closest = Math.min(active.closest, away)
        if(away < 0.55 && !active.isHit)
        {
            this.hit(x, z, 7, 'snow')
            game.world.effects.burst('snow', mesh.position, 34, 9, 8, 2.4)
            return true
        }
        if(ahead < - 7 && !active.isHit && !active.isDone)
        {
            active.isDone = true
            this.dodge(active.closest, 1.7)
        }
        if(ahead < - 26 || active.metres < 20)
        {
            game.world.effects.burst('snow', mesh.position, 14, 7, 6, 2)
            return true
        }
        return false
    },

    // From the wall inside, over the trail, down into the valley
    runRocks(active, delta, position)
    {
        const { trail, game } = this
        let isAny = false
        for(const rock of active.list)
        {
            if(rock.isDone)
                continue
            isAny = true
            const { mesh, velocity, radius } = rock
            if(!rock.isOn)
            {
                // Not before the rider is close
                if(trail.metres < rock.metres - 10 || (rock.delay -= delta) > 0)
                    continue
                const { x, y, z, angle } = trail.getPlace(rock.metres, active.inside * (active.kind === 'nuts' ? 5.2 : 6.4))
                rock.isOn = mesh.visible = true
                rock.age = 0
                mesh.scale.setScalar(radius)
                mesh.position.set(x, Math.max(y + 7, game.terrain.getHeight(x, z) + 2), z)
                velocity.set(- Math.sin(angle) * active.inside * rock.speed, 0, - Math.cos(angle) * active.inside * rock.speed)
            }
            rock.age += delta
            velocity.y -= 19 * delta
            mesh.position.addScaledVector(velocity, delta)
            mesh.rotation.x += delta * rock.speed
            mesh.rotation.z += delta * rock.speed * 0.8
            const ground = game.terrain.getHeight(mesh.position.x, mesh.position.z) + radius * 0.8
            if(mesh.position.y < ground)
            {
                mesh.position.y = ground
                if(velocity.y < - 3)
                    game.world.effects.burst('earth', { x: mesh.position.x, y: ground - 0.6, z: mesh.position.z }, 5, 3, 2.4)
                velocity.y = Math.max(2.4, - velocity.y * 0.42)
            }
            const away = this.getAway(position, mesh.position.x, mesh.position.y, mesh.position.z) - radius
            rock.closest = Math.min(rock.closest, away)
            active.closest = Math.min(active.closest, away)
            if(away < 0.6)
                this.hit(mesh.position.x, mesh.position.z, 5, 'earth')
            if(rock.age > 3)
            {
                rock.isDone = true
                rock.isOn = mesh.visible = false
            }
        }
        if(trail.metres > active.at + 62 || !isAny && active.time > 4)
        {
            if(!active.isHit && trail.metres > active.at + 24 && active.closest < 9)
                this.dodge(active.closest, 2.2)
            return !isAny || trail.metres > active.at + 62
        }
        return false
    },

    // The forest burns, and one tree falls over the trail. The way around it is on the side of the valley, or over it
    runFire(active, delta, position)
    {
        const { trail, game } = this
        const { tree } = active, isBurning = active.kind === 'fire'
        const { effects } = game.world
        const { place, metres, inside } = active
        const ahead = metres - trail.metres
        if(ahead < 12)
            active.isFalling = true
        if(active.isFalling && active.fall < 1)
        {
            active.speed = (active.speed ?? 0.25) + delta * 2.6
            active.fall = Math.min(1, active.fall + active.speed * delta)
            if(active.fall === 1)
            {
                isBurning && effects.burst('spark', this.toPoint(metres, inside * 1.5), 16, 7, 7)
                effects.burst('earth', this.toPoint(metres, inside * 1.5), 8, 5, 2)
                game.haptics?.play('land', 0.8)
                ahead < 30 && game.view.chase.land(0.3)
            }
        }
        // The top falls to the valley, nearly level
        const down = active.fall * active.fall * 1.5
        tree.quaternion.setFromAxisAngle(this.object.set(Math.cos(place.angle), 0, - Math.sin(place.angle)), down * inside * SIGN)
        const up = this.up ??= new THREE.Vector3()
        up.set(0, 1, 0).applyQuaternion(tree.quaternion)
        active.tick = (active.tick ?? 0) + delta
        while(isBurning && active.tick > 0.022)
        {
            active.tick -= 0.022
            const h = Math.random() * 5.6
            effects.emit(Math.random() < 0.18 ? 'smoke' : 'flame', tree.position.x + up.x * h, tree.position.y + up.y * h + 0.2, tree.position.z + up.z * h, (Math.random() - 0.5) * 1.4, 1.6 + Math.random() * 2, (Math.random() - 0.5) * 1.4, 1.5)
            if(Math.random() < 0.7)
            {
                const spot = active.spots[Math.floor(Math.random() * 4)]
                effects.emit('flame', spot.x + Math.random() - 0.5, game.terrain.getHeight(spot.x, spot.z) + 0.2, spot.z + Math.random() - 0.5, 0, 2 + Math.random() * 3, 0, 1.8)
            }
        }
        if(!active.isHit && !active.isDone && active.fall > 0.8)
        {
            // Along the trunk
            const x = position.x - tree.position.x, y = position.y - tree.position.y, z = position.z - tree.position.z
            const h = clamp(x * up.x + y * up.y + z * up.z, 0, 5.7)
            const away = Math.hypot(x - up.x * h, z - up.z * h)
            active.closest = Math.min(active.closest, away)
            if(away < 0.95 && y - up.y * h < 1.25)
            {
                this.hit(tree.position.x + up.x * h, tree.position.z + up.z * h, 4, isBurning ? 'spark' : 'earth')
                active.isBurnt = true
                effects.burst(isBurning ? 'smoke' : 'earth', this.toPoint(metres, 0), 12, 4, 4, 2)
                tree.visible = false
                return true
            }
        }
        if(ahead < - 4 && !active.isDone)
        {
            active.isDone = true
            this.dodge(active.closest, 1.8)
        }
        return ahead < - 24
    },

    runTree(...parameters)
    {
        return this.runFire(...parameters)
    },

    runNuts(...parameters)
    {
        return this.runRocks(...parameters)
    },

    // Comes out of the leaves when somebody is close, and crosses the trail without any hurry
    runSnake(active, delta, position)
    {
        const { trail, game, snake } = this
        const ahead = active.metres - trail.metres
        if(ahead < 17)
            active.head += delta * 1.25
        const { angle } = trail.getPlace(active.metres)
        let least = Infinity, atX = 0, atZ = 0
        snake.forEach((mesh, i) =>
        {
            const side = active.head - i * 0.62
            const wave = Math.sin(side * 1.05 + 1) * 0.75
            const place = trail.getPlace(active.metres + wave, side * active.way)
            const isLow = side < - 6.6 || side > 7.6
            const y = game.terrain.getHeight(place.x, place.z) + (isLow ? - 0.7 : 0.22)
            mesh.visible = side > - 7.4 && side < 8.4
            mesh.position.set(place.x, mesh.visible && mesh.userData.isUp ? lerp(mesh.position.y, y, Math.min(1, delta * 6)) : y, place.z)
            mesh.userData.isUp = mesh.visible
            // Along the wave
            mesh.rotation.y = angle - active.way * (Math.PI / 2 - Math.cos(side * 1.05 + 1) * 0.66)
            if(!mesh.visible)
                return
            const away = this.getAway(position, place.x, y, place.z)
            if(away < least)
            {
                least = away
                atX = place.x
                atZ = place.z
            }
        })
        active.closest = Math.min(active.closest, least)
        if(least < 1.35)
        {
            this.hit(atX, atZ, 6, 'earth')
            active.isHit = true
        }
        if(ahead < - 5 && !active.isDone)
        {
            active.isDone = true
            active.isHit || this.dodge(active.closest, 2.6)
        }
        return ahead < - 16 || active.head > 20 && ahead > - 5 && active.isDone
    },

    // The mud gets deeper while it pours
    runRain(active, delta, position)
    {
        const { trail, game } = this
        active.wait = (active.wait ?? 2.5) - delta
        if(active.wait < 0)
        {
            active.wait = 3 + Math.random() * 4
            const place = trail.getPlace(trail.metres + 22, - active.inside * 13)
            game.world.lightnings?.create?.(new THREE.Vector3(place.x, game.terrain.getHeight(place.x, place.z), place.z))
        }
        return trail.metres > active.at + 95 || active.time > 55
    },

    // Pushes towards the valley, in waves
    runGust(active, delta)
    {
        const { trail, game } = this
        const { angle } = trail.getPlace(trail.metres)
        const force = this.wind * (2.6 + Math.sin(active.time * 2.3) * 2.2)
        if(game.physicalVehicle.xzSpeed > 2 && active.time > 0.8 && active.time < 7)
        {
            const { body } = game.physicalVehicle.chassis.physical
            const velocity = body.linvel(), side = - active.inside * force * delta
            body.setLinvel({ x: velocity.x + Math.sin(angle) * side, y: velocity.y, z: velocity.z + Math.cos(angle) * side }, true)
        }
        if(trail.aside > 5)
            active.isHit = true
        if(active.time > 7.5)
        {
            if(!active.isHit)
                this.dodge(9, 1)
            return true
        }
        return false
    },

    // A herd runs over the trail, one behind the other
    runStampede(active, delta, position)
    {
        const { trail, game } = this, ahead = active.metres - trail.metres
        let isAny = false
        for(const item of active.list)
        {
            if(ahead < 30)
                item.side += item.speed * delta
            const isThere = item.side < 24
            isAny ||= isThere
            const place = trail.getPlace(active.metres + item.ahead, item.side * active.way), y = game.terrain.getHeight(place.x, place.z)
            const { runner } = item, phase = active.time * 15 + item.ahead * 3
            runner.state = { x: place.x, y: y + Math.abs(Math.sin(phase * 0.5)) * 0.14, z: place.z, yaw: place.angle - active.way * Math.PI / 2, beat: phase, pitch: Math.sin(phase * 0.5) * 0.07, size: isThere && ahead < 60 ? 1.05 : 0 }
            if(!isThere || ahead > 30)
                continue
            Math.random() < 0.25 && game.world.effects.emit('dust', place.x, y + 0.3, place.z, (Math.random() - 0.5) * 2, 1 + Math.random(), (Math.random() - 0.5) * 2, 1.6)
            const away = this.getAway(position, place.x, y + 0.9, place.z)
            active.closest = Math.min(active.closest, away)
            if(away < 1.9)
                this.hit(place.x, place.z, 6, 'dust')
        }
        if(ahead < 24 && !active.isHeard)
        {
            active.isHeard = true
            game.haptics?.play('land', 0.7)
        }
        if(ahead < - 7 && !active.isDone)
        {
            active.isDone = true
            active.isHit || active.closest < 14 && this.dodge(active.closest, 4)
        }
        return ahead < - 26 || !isAny && active.time > 3
    },

    // It has seen the car and comes straight down the trail. It cannot turn quickly
    runCharge(active, delta, position)
    {
        const { trail, game } = this, { runner } = active
        if(!runner)
            return true
        const ahead = active.metres - trail.metres
        active.speed = Math.min(9.5, active.speed + delta * (ahead < 40 ? 2.6 : 0))
        active.metres -= active.speed * delta * (ahead < 40 ? 1 : 0)
        // Where the car was a moment ago, until it is close
        if(ahead > 9)
        {
            const { x, z, angle } = trail.getPlace(trail.metres), side = (position.x - x) * Math.sin(angle) + (position.z - z) * Math.cos(angle)
            active.lane += clamp(side - active.lane, - delta * 2.2, delta * 2.2)
        }
        const place = trail.getPlace(active.metres, clamp(active.lane, - 4, 4)), y = game.terrain.getHeight(place.x, place.z), phase = active.time * 14
        runner.state = { x: place.x, y: y + Math.abs(Math.sin(phase * 0.5)) * 0.12, z: place.z, yaw: place.angle + Math.PI, beat: phase, pitch: Math.sin(phase * 0.5) * 0.06, size: 1.2 }
        Math.random() < 0.4 && game.world.effects.emit('dust', place.x, y + 0.3, place.z, (Math.random() - 0.5) * 3, 1 + Math.random(), (Math.random() - 0.5) * 3, 1.9)
        const away = this.getAway(position, place.x, y + 0.9, place.z)
        active.closest = Math.min(active.closest, away)
        if(away < 2.3 && !active.isHit)
            this.hit(place.x, place.z, 9, 'dust')
        if(ahead < - 6 && !active.isDone)
        {
            active.isDone = true
            active.isHit || this.dodge(active.closest, 3.4)
        }
        return ahead < - 34 || active.metres < 20
    },

    // Nothing to be seen but the next marker, and the wind pushes
    runSand(active, delta, position)
    {
        const { game } = this, { effects } = game.world
        this.runGust(active, delta * 0.7)
        active.tick = (active.tick ?? 0) + delta
        while(active.tick > 0.03)
        {
            active.tick -= 0.03
            const x = position.x + (Math.random() - 0.5) * 30, z = position.z + (Math.random() - 0.5) * 30
            effects.emit('dust', x, game.terrain.getHeight(x, z) + Math.random() * 3, z, 9 * active.inside, 0.6, 4, 1.3)
        }
        if(active.time > 13.5)
        {
            active.isHit || this.dodge(9, 1)
            return true
        }
        return false
    }
})
