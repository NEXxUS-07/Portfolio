import * as THREE from 'three/webgpu'
import { Game } from './Game.js'
import { Events } from './Events.js'
import { Player } from './Player.js'
import { clamp } from './utilities/maths.js'

const STORAGE_KEY = 'ride-stunts'
const TRICKS = {
    backflip: { title: 'Backflip', points: 500, axis: 'z', turn: 1, achievement: 'backFlip' },
    frontflip: { title: 'Front flip', points: 600, axis: 'z', turn: - 1, achievement: 'frontFlip' },
    left: { title: '360 left', points: 400, axis: 'y', turn: 1 },
    right: { title: '360 right', points: 400, axis: 'y', turn: - 1 }
}
const HOP = 1.75        // Shortest flight for a first trick, in scaled seconds
const HOP_RAMP = 2.5   // From a ramp: room for two tricks
const NEXT = 1.05       // Flight left to start another one

/**
 * Tricks in the air. The turn is only drawn: the physical bike stays level, so a landing never throws the rider off.
 * On the ground, a trick starts with a big jump.
 */
export class Stunts
{
    constructor()
    {
        this.game = Game.getInstance()
        this.events = new Events()
        this.active = null
        this.flight = null
        this.queued = false
        this.quaternion = new THREE.Quaternion()
        this.axes = { y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) }
        this.angular = new THREE.Vector3()
        this.best = parseInt(localStorage.getItem(STORAGE_KEY)) || 0

        this.element = this.game.domElement.querySelector('.js-stunt')
        this.name = this.element.querySelector('.js-stunt-name')
        this.points = this.element.querySelector('.js-stunt-points')

        this.game.inputs.addActions([ { name: 'trick', categories: [ 'wandering', 'racing' ], keys: [ 'Keyboard.KeyQ', 'Gamepad.r3' ] } ])
        this.game.inputs.events.on('trick', (action) => { if(action.active) this.start() })
        this.game.ticker.events.on('tick', () => { this.update() }, 6)
    }

    get isUsable()
    {
        const { player, physicalVehicle: vehicle, reveal } = this.game
        return reveal.step === 2 && player.state === Player.STATE_DEFAULT && !vehicle.upsideDown.active && vehicle.chassis.physical.body.isEnabled()
    }

    // Scaled seconds before the wheels touch the ground
    getFlightLeft()
    {
        const { physicalVehicle: vehicle, terrain, water, physics, world } = this.game
        const { position } = vehicle
        const fall = Math.abs(physics.world.gravity.y)
        const height = Math.max(0, position.y - Math.max(terrain.getHeight(position.x, position.z), water?.surfaceElevation ?? 0, world.cityGate?.getRoof(position.x, position.z) ?? 0) - 1.05)
        const speed = vehicle.chassis.physical.body.linvel().y
        return { height, speed, fall, time: (speed + Math.sqrt(speed * speed + 2 * fall * height)) / fall }
    }

    isFromRamp()
    {
        const { position } = this.game.player
        this.ramps ??= this.game.world.biomes.groups.flatMap(group => group.items).filter(item => item.type === 'ramp')
        return this.ramps.some(({ x, z }) => Math.hypot(x - position.x, z - position.z) < 9)
    }

    // Jump pressed again in the air is a trick too
    startFromJump()
    {
        if(!this.flight || this.flight.time < 0.12)
            return false
        this.start()
        return true
    }

    start()
    {
        if(!this.isUsable)
            return
        if(this.active)
        {
            this.queued = this.active.k > 0.4
            return
        }

        const { player, physicalVehicle: vehicle } = this.game
        let { height, speed, fall, time } = this.getFlightLeft()
        const isFirst = !this.flight?.tricks.length
        const wanted = this.isFromRamp() ? HOP_RAMP : HOP
        if(isFirst && time < wanted)
        {
            const { body } = vehicle.chassis.physical
            const velocity = body.linvel()
            speed = fall * wanted / 2 - height / wanted
            body.setLinvel({ x: velocity.x, y: speed, z: velocity.z }, true)
            time = wanted
            player.sounds.suspensions.play(4)
        }
        else if(time < NEXT)
            return

        const key = Math.abs(player.steering) > 0.4 ? player.steering > 0 ? 'left' : 'right' : player.accelerating < 0 || player.braking ? 'frontflip' : 'backflip'
        this.flight ??= { time: 0, tricks: [] }
        this.active = { ...TRICKS[key], k: 0, duration: time > 2.2 ? 1.15 : clamp(time * 0.84, 0.85, 1.5) }
        this.say(this.active.title, '')
    }

    say(name, points, isDone = false)
    {
        this.name.textContent = name
        this.points.textContent = points
        this.element.classList.remove('is-done')
        void this.element.offsetWidth
        this.element.classList.add('is-visible')
        this.element.classList.toggle('is-done', isDone)
        this.hideIn = isDone ? 2 : 1.4
    }

    finish(trick)
    {
        const { tricks } = this.flight
        tricks.push(trick)
        this.active = null
        this.say(tricks.map(item => item.title).join(' + '), tricks.length > 1 ? `×${tricks.length}` : '')
        if(this.queued)
        {
            this.queued = false
            this.start()
        }
    }

    // The top of a very high jump is worth a longer look. Only while riding around alone: a race has one clock for all
    slowDown()
    {
        const { flight, game } = this
        const { physicalVehicle: vehicle, view, time } = game
        const speed = vehicle.chassis.physical.body.linvel().y
        if(flight.isSlow || flight.last === undefined || flight.last <= 0 || speed > 0)
        {
            flight.last = speed
            return
        }
        flight.isSlow = true
        this.isCalm ??= matchMedia('(prefers-reduced-motion: reduce)').matches
        if(this.isCalm || !this.isUsable || view.chase.isRacing || game.worlds.current || game.party?.isOn || game.plane.isActive || game.world.arena?.mode || game.daily?.run || this.getFlightLeft().height < 5.5)
            return
        time.bulletTime.activate(0.7)
        game.haptics?.play('land', 0.4)
    }

    land()
    {
        const { flight } = this
        if(this.active)
        {
            // Nearly around is good enough
            if(this.active.k > 0.72)
                this.finish(this.active)
            else
            {
                this.flight = this.active = null
                this.queued = false
                this.game.view.roll.kick(1.2)
                this.say('Too low!', 'Start the trick higher')
                return
            }
        }
        this.flight = this.active = null
        this.queued = false
        if(!flight.tricks.length)
            return

        const air = Math.round(flight.time * 10) * 20
        const points = (flight.tricks.reduce((sum, trick) => sum + trick.points, 0) + air) * flight.tricks.length
        const isBest = points > this.best
        if(isBest)
        {
            this.best = points
            try { localStorage.setItem(STORAGE_KEY, points) } catch(error) {}
        }
        this.say(flight.tricks.map(item => item.title).join(' + '), `+${points.toLocaleString('en')}${isBest ? ' · Best' : ''}`, true)

        const { effects } = this.game.world
        effects.burn = Math.max(effects.burn, 0.7 + flight.tricks.length * 0.4)
        effects.burst('spark', this.game.player.position, 10 * flight.tricks.length, 7, 8)
        this.game.audio.groups.get('coin')?.play()
        for(const { achievement } of flight.tricks)
            if(achievement)
                this.game.achievements.setProgress(achievement, 1)
        this.game.upgrades.earn(Math.min(25, points / 100), true)
        this.events.trigger('land', [ points, flight.tricks.length ])
    }

    update()
    {
        const { physicalVehicle: vehicle } = this.game
        const delta = this.game.ticker.deltaScaled
        if(this.hideIn > 0 && (this.hideIn -= this.game.ticker.delta) <= 0)
            this.element.classList.remove('is-visible')

        const inAir = vehicle.wheels.inContactCount === 0
        if(inAir)
        {
            this.flight ??= { time: 0, tricks: [] }
            this.flight.time += delta
            this.slowDown()
        }
        else if(this.flight && (!this.active || this.active.k > 0.2) && vehicle.wheels.inContactCount > 1)
            this.land()

        const { active } = this
        if(!active)
            return
        if(!this.isUsable)
        {
            this.active = this.flight = null
            return
        }

        // Keep the real bike level under the trick
        const { body } = vehicle.chassis.physical
        const angular = this.angular.copy(body.angvel()).multiplyScalar(1 - Math.min(1, delta * 5))
        angular.x += - vehicle.upward.z * delta * 14
        angular.z += vehicle.upward.x * delta * 14
        body.setAngvel(angular, true)

        active.k += delta / active.duration
        if(active.k >= 1)
            this.finish(active)
    }

    // Turns the drawn bike
    apply(object)
    {
        if(!this.active)
            return
        const { k, axis, turn } = this.active
        const eased = k * k * (3 - 2 * k) * 0.6 + k * 0.4
        object.quaternion.multiply(this.quaternion.setFromAxisAngle(this.axes[axis], eased * Math.PI * 2 * turn))
    }
}
