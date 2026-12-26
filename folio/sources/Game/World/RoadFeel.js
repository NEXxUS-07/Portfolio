import * as THREE from 'three/webgpu'
import { Game } from '../Game.js'
import { clamp, lerp } from '../utilities/maths.js'
import { SIZE } from './Cars.js'
import { WildSounds } from './WildSounds.js'

const random = (min, max) => min + Math.random() * (max - min)
// What flies off a tyre, how much of it, and which recording belongs to the ground
const SPRAY = {
    mud: [ 'mud', 1, 'mud' ], swamp: [ 'mud', 1, 'mud' ], snow: [ 'snow', 0.8, 'slide' ], ice: [ 'snow', 0.25, 'slide' ], water: [ 'drop', 1.2, 'water' ],
    sand: [ 'sand', 0.9, 'slide' ], deepsand: [ 'sand', 1, 'slide' ], gravel: [ 'grit', 0.7, 'gravel' ], rock: [ 'grit', 0.25, 'gravel' ], slickrock: [ 'grit', 0.12, 'gravel' ], slope: [ 'earth', 0.6, 'gravel' ],
    dirt: [ 'earth', 0.55, 'gravel' ], leaves: [ 'leaf', 0.6, 'slide' ], roots: [ 'earth', 0.4, 'gravel' ], logs: [ 'earth', 0.3, 'gravel' ], wood: [ null, 0, null ]
}
const VOLUMES = { gravel: 0.42, mud: 0.6, water: 0.65, slide: 0.42 }

/**
 * What a driver hears, sees and feels of the road: each tyre has its own noise and throws its own ground, springs knock when they run out of
 * travel, and the diesel breathes. One puff of the exhaust for each stroke that is heard, black when the foot goes down, and a flame when it is let go
 */
export class RoadFeel
{
    constructor(trail)
    {
        this.game = Game.getInstance()
        this.trail = trail
        this.levels = { gravel: 0, mud: 0, water: 0, slide: 0 }
        this.wheels = [ 0, 1, 2, 3 ].map(() => ({ length: null, rest: 0, spray: 0, wasWet: false }))
        this.stroke = this.black = this.fire = this.twist = this.jolt = this.creak = this.phase = 0
        this.shake = { y: 0, roll: 0, pitch: 0 }
        this.pace = 0
        this.point = new THREE.Vector3()
        this.pipe = new THREE.Vector3()
        this.setSounds()
        this.wild = new WildSounds(trail)
        this.setPipe()
    }

    setSounds()
    {
        const { audio } = this.game, path = (name) => `sounds/road/${name}.mp3`
        this.loops = Object.keys(this.levels).map(name => audio.register({
            path: path(name), preload: false, loop: true, volume: 0,
            onPlaying: (item) =>
            {
                item.volume = this.levels[name] * VOLUMES[name]
                item.rate = clamp(0.78 + this.pace * 0.05, 0.7, 1.35)
            }
        }))
        this.loops.push(audio.register({ path: path('winch'), preload: false, loop: true, volume: 0, onPlaying: (item) =>
        {
            const { winch } = this.trail, isPulling = !!(winch?.isOn && Math.abs(winch.speed) > 0.04 && this.isOn)
            item.volume += ((isPulling ? 0.3 : 0) - item.volume) * 0.2
            item.rate = 0.72 + clamp(Math.abs(winch?.speed ?? 0) / 5, 0, 1) * 0.6 - clamp(winch?.load ?? 0, 0, 1) * 0.12
        } }))
        // Air out of four valves, or the compressor. Both change their voice with the pressure
        const { trail } = this, air = (name, way, loud) => audio.register({ path: path(name), preload: false, loop: true, volume: 0, onPlaying: (item) =>
        {
            const left = (trail.goal - trail.psi) * way, isMoving = this.isOn && left > 0.04, full = clamp((trail.psi - 6) / 26, 0, 1)
            item.volume += ((isMoving ? loud * (way < 0 ? 0.6 + full * 0.4 : 1) : 0) - item.volume) * (isMoving ? 0.25 : 0.4)
            item.rate = way < 0 ? 0.82 + full * 0.35 : 1.12 - full * 0.22
        } })
        this.loops.push(air('hiss', - 1, 0.34), air('pump', 1, 0.3))
        const once = (group, count, volume, antiSpam, name = group) => { for(let i = 0; i < count; i++) audio.register({ group: `road-${group}`, path: path(name + i), preload: false, volume, antiSpam, onPlay: (item, strength = 1) => { item.volume = volume * strength; item.rate = random(0.88, 1.12) } }) }
        once('thump', 3, 0.6, 0.09)
        once('valve', 1, 0.4, 0.1)
        once('rattle', 2, 0.22, 0.2)
        once('creak', 3, 0.3, 0.6)
        once('splash', 1, 0.6, 0.5)
        once('crack', 3, 0.5, 0.07)
    }

    play(name, strength = 1)
    {
        const group = this.game.audio.groups.get(`road-${name}`)
        group.items[Math.floor(Math.random() * group.items.length)].play(clamp(strength, 0, 1))
    }

    // The end of the exhaust: it glows after hard work
    setPipe()
    {
        const material = this.metal = new THREE.MeshBasicMaterial({ color: '#17171a' })
        this.tail = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.42, 10, 1, true).rotateZ(Math.PI / 2 - 0.12), material)
        material.side = THREE.DoubleSide
        this.trail.truck.body.add(this.tail)
        this.heat = 0
        this.cold = new THREE.Color('#17171a')
        this.hot = new THREE.Color('#7a1d08')
    }

    fit()
    {
        const { body, name } = this.trail.truck, { geometry } = body
        if(this.car === geometry || !geometry.attributes.position?.count)
            return
        this.car = geometry
        geometry.boundingBox ?? geometry.computeBoundingBox()
        const { min, max } = geometry.boundingBox
        this.tail.position.set(min.x + 0.3, 0.72, max.z * (name === 's70' || name === 's79' ? - 0.62 : 0.58))
    }

    setOn(isOn)
    {
        this.isOn = isOn
        this.wild.setOn(isOn)
        for(const item of this.loops)
        {
            if(isOn && !item.howl.playing())
                item.play()
            else if(!isOn)
                item.howl.stop()
        }
        for(const wheel of this.wheels)
            wheel.length = null
    }

    update(delta)
    {
        const { game, trail } = this, { physicalVehicle: vehicle, player } = game, isOn = !!trail.truck.isOn && !!vehicle.isTruck
        if(isOn !== !!this.isOn)
            this.setOn(isOn)
        if(!isOn || delta <= 0)
            return
        this.fit()
        this.pace = vehicle.xzSpeed * 2
        // The hose goes on and comes off, and the pointer ticks at every psi
        const isAiring = Math.abs(trail.goal - trail.psi) > 0.04, mark = Math.round(trail.psi)
        if(isAiring !== !!this.isAiring)
        {
            this.play('valve', isAiring ? 1 : 0.7)
            game.haptics?.play('road', 0.6)
        }
        else if(isAiring && mark !== this.mark)
            this.play('valve', 0.16)
        this.isAiring = isAiring
        this.mark = mark
        this.roll(delta, vehicle, game.world.effects)
        this.wild.update(delta)
        this.breathe(delta, vehicle, game.world.effects, player)
    }

    /**
     * Tyres and springs
     */
    roll(delta, vehicle, effects)
    {
        const { car, forward, sideward, upward } = vehicle, { radius } = vehicle.wheels.settings, { trail, game } = this
        const wanted = { gravel: 0, mud: 0, water: 0, slide: 0 }, isCalm = effects.calm
        let hardest = 0, side = 0
        car.items.forEach((tyre, i) =>
        {
            const wheel = this.wheels[i], kind = tyre.ground?.kind ?? 'dirt', [ dirt, amount, noise ] = SPRAY[kind] ?? SPRAY.dirt
            wheel.rest -= delta
            if(!tyre.inContact)
                return void (wheel.length = tyre.length)
            const speed = Math.abs(tyre.spin), slip = tyre.slip, side_ = Math.abs(car.getSpeed?.(tyre.arm, tyre.across) ?? 0)
            const loud = clamp(speed / 5, 0, 1) ** 0.7 * 0.22 + slip * 0.3
            if(noise)
                wanted[noise] += loud
            if(noise !== 'mud' && noise !== 'water')
                wanted.slide += clamp(slip * 0.22 + (side_ - 0.7) * 0.12, 0, 0.3)

            // The spring gives quickly: a knock in the frame, louder at the end of its travel
            if(wheel.length !== null)
            {
                const rate = (wheel.length - tyre.length) / delta, isEnd = car.stand - tyre.length > 0.19, blow = clamp((rate - (isEnd ? 1.1 : 2.1)) / 4.5, 0, 1)
                if(blow > 0.03 && wheel.rest <= 0)
                {
                    wheel.rest = 0.16
                    hardest = Math.max(hardest, isEnd ? Math.min(1, blow * 1.5) : blow * 0.75)
                    side += tyre.side * blow
                }
            }
            wheel.length = tyre.length

            // Into the water
            const isWet = kind === 'water'
            if(isWet && !wheel.wasWet && speed > 1 || isWet && wheel.wasWet && speed > 3.4 && Math.random() < delta * 2)
            {
                i < 2 && this.play('splash', clamp(speed / 6, 0.25, 1))
                effects.burst('drop', tyre.point, 10 + speed * 3, 2 + speed * 0.5, 2 + speed * 0.55, 1.1)
                effects.burst('foam', tyre.point, 2 + speed * 0.7, 1 + speed * 0.35, 1.2 + speed * 0.4)
            }
            wheel.wasWet = isWet

            if(!dirt)
                return
            // Clods from the tread: behind a tyre that spins, beside one that ploughs
            wheel.spray += delta * amount * effects.amount * (slip * 34 + clamp(speed - 1.6, 0, 6) * 2.6)
            for(; wheel.spray > 1; wheel.spray--)
            {
                const way = Math.sign(tyre.spin) || 1, isThrown = slip > 0.15 || Math.random() < 0.4, out = tyre.side * (isThrown ? random(- 0.5, 0.9) : random(0.8, 2.2) * (0.5 + speed * 0.16))
                const back = isThrown ? (0.35 + slip) * random(1.6, 6.4) * way : - speed * random(0.05, 0.3) * way, lift = isThrown ? random(1.6, 5.4) * (0.35 + slip * 0.75) : random(0.8, 2.4)
                const { point } = tyre, off = - radius * 0.7 * way
                effects.emit(dirt === 'drop' && Math.random() < 0.3 ? 'foam' : dirt, point.x + forward.x * off + sideward.x * random(- 0.12, 0.12), point.y + 0.08, point.z + forward.z * off + sideward.z * random(- 0.12, 0.12), - forward.x * back + sideward.x * out, lift, - forward.z * back + sideward.z * out, random(0.5, 1.05))
            }
            // Dry ground hangs in the air behind the car
            if(i > 1 && speed > 2.4 && (dirt === 'earth' || dirt === 'sand' || dirt === 'grit') && !(trail.hazards.rain > 0.3) && !(tyre.damp > 0.25) && Math.random() < delta * speed * 1.5 * effects.amount)
                effects.emit('haze', tyre.point.x - forward.x * 0.5, tyre.point.y + 0.15, tyre.point.z - forward.z * 0.5, random(- 0.5, 0.5), random(0.4, 1.1), random(- 0.5, 0.5), 0.7 + speed * 0.08)
        })
        for(const name in wanted)
            this.levels[name] += (clamp(wanted[name], 0, 1) - this.levels[name]) * Math.min(1, delta * (wanted[name] > this.levels[name] ? 14 : 5))

        if(hardest > 0.03)
        {
            this.play('thump', 0.2 + hardest * 0.8)
            hardest > 0.3 && this.play('rattle', hardest)
            game.haptics?.play('bump', hardest)
            this.jolt = Math.max(this.jolt, isCalm ? 0 : hardest)
            if(!isCalm && hardest > 0.25)
                game.view.roll.speed += Math.sign(side || 1) * hardest * 0.32
        }
        this.jolt *= Math.exp(- delta * 7)
        // A frame that is twisted, and old boards, complain
        this.creak -= delta
        const twist = Math.abs(car.items[0].length - car.items[1].length - car.items[2].length + car.items[3].length)
        const isWood = car.items[0].ground?.kind === 'wood'
        if(this.creak <= 0 && this.pace > 0.6 && (twist > 0.4 || isWood))
        {
            this.creak = random(0.9, 2.4)
            this.play('creak', isWood ? 0.8 : 0.35)
        }
        // On the camera over the bonnet and behind the car
        this.up = upward.y
    }

    /**
     * The engine
     */
    breathe(delta, vehicle, effects, player)
    {
        const { trail, shake, pipe, tail } = this, { box, kit } = trail, { engine } = player
        const isRunning = kit.isRunning && !engine.isOff && engine.turns > 350, rpm = engine.turns, load = engine.load, foot = box.pedal
        tail.updateWorldMatrix(true, false)
        pipe.set(- 0.24, 0, 0).applyMatrix4(tail.matrixWorld)
        const { forward, forwardSpeed } = vehicle, behind = (speed) => [ forward.x * (forwardSpeed * 0.5 - speed), forward.z * (forwardSpeed * 0.5 - speed) ]

        // Fuel before air: black as long as the turbo sleeps
        const rise = foot - (this.foot ?? 0)
        this.foot = foot
        if(rise > 0.02 && isRunning)
            this.black = Math.min(1, this.black + rise * 1.1)
        this.black *= Math.exp(- delta * (1.1 + engine.boost * 2.4))
        // Let go at high turns, or a gear goes in: what is left burns in the pipe
        if(isRunning && (this.wasHot && foot < 0.12 || box.shifting > 0.05 && !this.isShifting && rpm > 2300))
            this.fire = Math.random() < 0.8 ? 1 + Math.floor(Math.random() * 3) : 0
        this.wasHot = foot > 0.6 && rpm > 2500 || this.wasHot && foot >= 0.12
        this.isShifting = box.shifting > 0.05
        this.wait = (this.wait ?? 0) - delta
        if(this.fire > 0 && this.wait <= 0)
        {
            this.fire--
            this.wait = random(0.07, 0.17)
            this.play('crack', random(0.55, 1))
            this.heat = Math.min(1, this.heat + 0.4)
            for(let i = 0; i < 5; i++)
            {
                const [ x, z ] = behind(random(2, 5.5))
                effects.emit('flash', pipe.x, pipe.y, pipe.z, x + random(- 0.4, 0.4), random(- 0.1, 0.7), z + random(- 0.4, 0.4), random(0.6, 1.2))
            }
        }

        // Four cylinders fire twice in a turn. The eye gets one puff of some strokes, but always in the same rhythm
        if(isRunning)
        {
            const beat = clamp(rpm / 60 / 2.2, 4, 15)
            this.stroke += delta * beat * (0.8 + load * 0.6) * (0.6 + effects.amount * 0.4)
            if(this.stroke > 1)
            {
                this.stroke %= 1
                const [ x, z ] = behind(0.6 + load * 2.4 + rpm / 2600), isBlack = Math.random() < this.black * 1.4 || Math.random() < (load - 0.35) * 0.75
                effects.emit(isBlack ? 'soot' : 'fume', pipe.x, pipe.y, pipe.z, x + random(- 0.12, 0.12), random(0.05, 0.3) + load * 0.4, z + random(- 0.12, 0.12), (0.6 + load * 0.75 + this.black * 0.7) * random(0.8, 1.2))
            }
        }
        this.heat += (clamp(load * 1.2 - 0.55, 0, 0.5) * (isRunning ? 1 : 0) - this.heat) * Math.min(1, delta * (this.heat > 0.5 ? 2 : 0.6))
        this.metal.color.copy(this.cold).lerp(this.hot, this.heat)

        // The engine rocks in its mounts: slowly and wide at idle, quick and fine at work. A stab of the pedal tips the body against the shaft
        this.phase += delta * Math.PI * 2 * clamp(rpm / 60 * 0.75, 6, 17)
        const wide = isRunning ? lerp(0.0055, 0.0028, clamp((rpm - 700) / 2200, 0, 1)) + load * 0.004 : 0
        this.twist += (clamp(rise * 6, - 0.5, 1) * 0.02 + load * 0.006 - this.twist) * Math.min(1, delta * 7)
        shake.y = Math.sin(this.phase) * wide
        shake.roll = Math.sin(this.phase * 0.5) * wide * 0.8 - this.twist
        shake.pitch = Math.sin(this.phase * 0.73) * wide * 0.25
    }
}
