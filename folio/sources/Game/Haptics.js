import { Game } from './Game.js'
import { Inputs } from './Inputs/Inputs.js'
import { clamp } from './utilities/maths.js'

const STORAGE_KEY = 'ride-haptics'
const LEVELS = [ 'Off', 'Light', 'Strong' ]

// What can be felt: [ importance, strength => milliseconds on, off, on... at "Strong" ].
// The motors of many phones don't even start for less than 30 milliseconds
const FEELS = {
    road: [ 0, (s) => [ 24 + s * 22 ] ],
    rumble: [ 1, (s) => [ 50 + s * 45 ] ],
    tap: [ 2, () => [ 32 ] ],
    bump: [ 2, (s) => [ 34 + s * 60 ] ],
    coin: [ 3, () => [ 30, 45, 42 ] ],
    near: [ 3, () => [ 34, 40, 34 ] ],
    land: [ 4, (s) => [ 45 + s * 130 ] ],
    boost: [ 4, () => [ 40, 30, 70, 25, 130 ] ],
    hit: [ 5, (s) => [ 70 + s * 90, 35, 45 ] ],
    crash: [ 6, (s) => [ 110 + s * 190, 45, 80 + s * 70, 50, 50 ] ],
    boom: [ 6, (s) => s > 0.6 ? [ 260 * s, 40, 130, 50, 70 ] : [ 60 + s * 200 ] ],
    win: [ 7, () => [ 60, 60, 60, 60, 60, 60, 260 ] ]
}

// The ground under the wheels: metres between two ticks, how strong, how irregular
const GROUNDS = {
    path: [ 2.6, 0.25, 0.5 ],
    sand: [ 1.7, 0.55, 0.9 ],
    street: [ 4.4, 0.12, 0 ],        // Joints of the slabs, evenly
    water: [ 1.2, 0.8, 0.3 ],
    train: [ 0, 0.7, 0 ]
}

// The same for the car, all the time: how much each ground trembles
const TREMBLE = { rock: 0.95, logs: 0.85, roots: 0.7, gravel: 0.6, slope: 0.45, dirt: 0.34, wood: 0.5, leaves: 0.26, mud: 0.3, swamp: 0.26, sand: 0.2, deepsand: 0.24, snow: 0.18, ice: 0.08, water: 0.36 }

/**
 * What happens on the ride, in the hand: the ground, bumps, landings, the engine at full power, explosions nearby.
 * Android phones, and controllers with motors. Browsers on the iPhone can't do it.
 */
export class Haptics
{
    constructor()
    {
        this.game = Game.getInstance()
        this.isPhone = typeof navigator.vibrate === 'function' && (this.game.quality.isMobile || matchMedia('(pointer: coarse)').matches)
        let saved = null
        try { saved = localStorage.getItem(STORAGE_KEY) } catch(error) {}
        // 1 was "on" in older versions
        this.level = saved === '0' ? 0 : saved === 'light' ? 1 : 2
        this.until = this.last = 0
        this.importance = - 1
        this.fall = this.way = this.speedY = this.pulse = 0
        this.next = 1
        this.wasInAir = this.wasBoosting = false
        this.hum = 0
        this.nextHum = 0

        this.game.ticker.events.on('tick', () => { this.update() }, 9)
        this.game.explosions?.events.on('explode', (position) => { this.boom(position) })
        this.game.inputs?.events.on('suspensions', (action) => { if(action.active) this.play('tap') })
    }

    get title()
    {
        return LEVELS[this.level]
    }

    get pad()
    {
        if(this.game.inputs?.mode !== Inputs.MODE_GAMEPAD)
            return null
        return [ ...navigator.getGamepads?.() ?? [] ].find(pad => pad?.vibrationActuator)?.vibrationActuator ?? null
    }

    get isSupported()
    {
        return this.isPhone || !!this.pad
    }

    toggle()
    {
        this.level = (this.level + 2) % 3        // Strong, light, off
        try { localStorage.setItem(STORAGE_KEY, [ 0, 'light', 1 ][this.level]) } catch(error) {}
        this.until = 0
        this.play('boost')
        if(this.level && this.isPhone)
            this.game.notifications?.show('<div class="top"><div class="title">Feel that?</div></div><div class="bottom"><div class="description">If not, turn on touch vibration in the settings of your phone, and battery saver off</div></div>', '', 5, null, 'haptics')
    }

    // strength is 0 to 1
    play(name, strength = 1)
    {
        const feel = FEELS[name]
        if(!feel || !this.level || document.hidden)
            return false
        const [ importance, getTimes ] = feel
        const now = performance.now()
        // The bigger one stays
        if(now < this.until && importance <= this.importance || now - this.last < 60 && importance < 4)
            return false
        const pad = this.pad
        if(!this.isPhone && !pad)
            return false

        const force = clamp(strength, 0, 1)
        const times = getTimes(force).map((time, index) => Math.round(index % 2 ? time : Math.max(this.level === 2 ? 18 : 14, time * (this.level === 2 ? 0.55 : 0.32))))
        const length = times.reduce((sum, time) => sum + time, 0)
        this.last = now
        this.until = now + length
        this.importance = importance
        try
        {
            if(pad)
                pad.playEffect('dual-rumble', { duration: length, strongMagnitude: clamp((importance > 3 ? 0.45 : 0.1) + force * 0.5, 0, 1) * this.level * 0.28, weakMagnitude: clamp(0.25 + force * 0.6, 0, 1) * this.level / 2 })?.catch?.(() => {})
            else
                navigator.vibrate(times)
        }
        catch(error) {}
        return true
    }

    /**
     * A soft, steady trembling below everything else. Phones only know on and off: very short pulses, close together, keep the motor
     * turning slowly, and the share of "on" is how strong it feels. "force" from 0 to 1
     */
    tremble(force)
    {
        const now = performance.now(), wanted = clamp(force, 0, 1), { pad } = this
        this.hum += (wanted - this.hum) * 0.25
        // Something bigger is felt just now
        if(now < this.until || now < this.nextHum || this.hum < 0.03 || document.hidden || !pad && navigator.userActivation?.hasBeenActive === false)
            return
        const share = this.hum * (this.level === 2 ? 0.5 : 0.28)
        try
        {
            if(pad)
            {
                this.nextHum = now + 180
                return void pad.playEffect('dual-rumble', { duration: 240, strongMagnitude: share * 0.16, weakMagnitude: 0.05 + share * 0.3 })?.catch?.(() => {})
            }
            const on = Math.round(6 + share * 14), off = Math.round(38 - share * 18), times = []
            let length = 0
            while(length < 460)
            {
                times.push(on, off)
                length += on + off
            }
            this.nextHum = now + length - 25
            navigator.vibrate(times)
        }
        catch(error) {}
    }

    // What an off-road car gives to the hand: the engine, the ground below the tyres, wheels that slip, a winch at work
    drive(vehicle)
    {
        const { trail } = this.game.world, { kit, run, winch } = trail, { engine } = this.game.player, speed = Math.min(1, vehicle.xzSpeed / 9)
        if(!run || run.state === 'waiting')
            return
        const rough = TREMBLE[trail.kind] ?? 0.25
        const motor = kit.isRunning ? 0.05 + clamp(engine.load ?? 0, 0, 1) * 0.12 : kit.starting > 0 ? 0.5 : 0
        this.tremble(vehicle.wheels.inContactCount ? motor + rough * Math.sqrt(speed) * 0.75 + clamp(vehicle.car.slip ?? 0, 0, 1) * 0.22 * Math.min(1, vehicle.spin + speed) + (winch.isOn ? winch.load * 0.3 : 0) : motor)
    }

    crash(force)
    {
        if(force > 45)
            this.play('crash', clamp((force - 45) / 160, 0.1, 1))
        // Pushing against a wall touches it all the time
        else if(force > 14)
        {
            const now = performance.now()
            if(now - (this.touched ?? - 1000) > 450)
                this.play('hit', (force - 14) / 31)
            this.touched = now
        }
    }

    // Explosions and lightning: the closer, the longer
    boom(position)
    {
        const { player } = this.game
        if(!player)
            return
        const near = 1 - player.position.distanceTo(position) / 34
        if(near > 0)
            this.play('boom', near)
    }

    getGround(position)
    {
        const { worlds, world, terrain } = this.game
        if(worlds?.current)
            return worlds.current.item?.name === 'canyon' ? GROUNDS.street : GROUNDS.path
        if(world.train?.on)
            return GROUNDS.train
        if(terrain.getHeight(position.x, position.z) < - 0.35)
            return GROUNDS.water
        const { trail } = world
        if(trail?.aside < 4.6)
            return { mud: GROUNDS.water, swamp: GROUNDS.water, water: GROUNDS.water, ice: GROUNDS.street, wood: GROUNDS.train }[trail.kind] ?? GROUNDS.path
        const { desert } = terrain.getBiome(position.x, position.z)
        return desert > 0.5 ? GROUNDS.sand : GROUNDS.path
    }

    update()
    {
        const { physicalVehicle: vehicle, player, ticker, reveal, plane, worlds, world, studio } = this.game
        if(!this.level || !vehicle || !player || reveal?.step !== 2 || studio?.mode || !this.isPhone && !this.pad)
            return
        const { delta } = ticker
        if(plane?.isActive)
        {
            // The propeller, very soft
            if((this.pulse -= delta) < 0)
            {
                this.pulse = 0.45
                if(this.level === 2)
                    this.play('road', 0.2)
            }
            return
        }

        const inAir = vehicle.wheels.inContactCount === 0
        const speedY = vehicle.velocity.y / Math.max(0.001, ticker.deltaScaled)
        const speed = vehicle.xzSpeed
        const run = worlds?.current?.run
        if(inAir)
            this.fall = Math.max(this.fall, - speedY)
        else if(this.wasInAir)
        {
            if(this.fall > 2)
                this.play('land', (this.fall - 2) / 11)
            this.fall = 0
        }
        // Stones, edges and ramps
        else if(speed > 2 && speedY - this.speedY > 0.45)
            this.play('bump', (speedY - this.speedY - 0.45) / 2.5)
        this.wasInAir = inAir
        this.speedY = speedY

        const isBoosting = !!player.boosting && player.accelerating > 0 || run?.burning > 0
        if(isBoosting && !this.wasBoosting)
            this.play('boost')
        this.wasBoosting = isBoosting

        if(vehicle.isTruck && world.trail?.run && !isBoosting)
            return this.drive(vehicle)
        this.pulse -= delta
        if(this.pulse > 0)
            return
        // As long as the nitro burns, and a stutter in hard braking
        if(isBoosting)
        {
            this.pulse = 0.17
            this.play('rumble', 0.6)
        }
        else if(!inAir && player.braking && speed > 6)
        {
            this.pulse = 0.12
            this.play('rumble', 0)
        }
        // The wheels of the train: two short ones, a rest
        else if(world.train?.on)
        {
            this.pulse = this.isSecond ? 0.62 : 0.16
            this.isSecond = !this.isSecond
            this.play('rumble', 0.1)
        }
        else if(this.level === 2 && !inAir && speed > 2.5)
        {
            this.way += speed * delta
            if(this.way < this.next)
                return
            const [ gap, strength, irregular ] = this.getGround(player.position)
            this.way = 0
            this.next = gap * (1 + (Math.random() - 0.5) * irregular)
            this.pulse = 0.14
            this.play('road', strength * (0.6 + Math.min(1, speed / 16) * 0.6))
        }
    }
}
