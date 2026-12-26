import { clamp, lerp } from '../utilities/maths.js'
import { getModel } from '../../data/engine.js'
import { Drivetrain } from './Drivetrain.js'

// Of a diesel off-roader. Speeds in km/h at full revs: 31, 57 and 94, divided by 2.49 in low range
const RATIOS = [ 4.53, 2.46, 1.49, 1 ]
const REVERSE = 4.31, AXLE = 4.1, LOW = 2.49
const TYRE = 2.4                    // Metres in one turn
const IDLE = 700, FULL = 4000, LIMIT = 4300     // Turns of the engine in a minute
// How many gears each place of the lever uses. In "L-" it stays in the first: the engine holds the car downhill
const PLACES = { A: 3, 'L+': 3, L: 2, 'L-': 1, R: 1, N: 0 }
// The most it gains, in parts of the weight, in each gear
const GAINS = [ 0.15, 0.1, 0.065, 0.045 ]
const KMH = 7.2                     // A second of the physics is two of them
const ENGINE = 0.15                 // What a turning engine without gas holds back in the first gear, in parts of the weight
// The transfer case has more than any tyre holds: too much foot spins the wheels
const SLOW = 5                      // The slowest of the walking speeds, km/h: from here up the box lets nobody into reverse or low range
const HOLD = 0.14, LEAVE = 0.165      // The automatic brake holds up to 8 degrees, and lets go over 9.5
const CARRIED = 0.5                 // Of its weight on the wheels, before the brake can hold it
const CREEP = 0.055                 // What an idling engine pushes through the converter, in parts of the weight
// One engine for all places of the lever: they differ in the gears they use, not in torque
const HIGH_PULL = 1.3, LOW_PULL = 1.25
const DRINK = 12                    // Of the fuel at full load in low range, for the tank

/**
 * Engine, torque converter, automatic gearbox and transfer case of a car. The foot asks, the box gives what this gear can: a low
 * one pulls more and ends sooner. Without gas the engine holds the car back, in neutral nothing does.
 */
export class Gearbox
{
    constructor(trail)
    {
        this.trail = trail
        this.train = getModel() === 'torque' ? new Drivetrain() : null
        this.reset()
    }

    reset()
    {
        this.gear = 0
        this.rpm = IDLE
        this.kmh = 0            // For the dial
        this.last = this.gained = this.shifting = 0
        this.most = this.goal = this.gain = this.back = this.flow = 0
        this.rest = 0
        this.pedal = this.raw = 0
        // What is really in, not where the lever is: see engage()
        this.place = this.trail.gear
        this.isLow = this.place[0] === 'L'
        this.waits = null
        this.isHeld = false         // The automatic brake of a car that stands: only when its wheels carry it
        this.isParked = true        // Just placed here: it closes with the first good stand, without waiting
        this.isCoupled = this.isTooSteep = false
        this.idle = 0
        this.train?.reset()
    }

    /**
     * The lever asks, the box decides. Reverse goes in when the car hardly rolls forward, and a forward gear when it hardly rolls back:
     * until then nothing is in. The transfer case changes its range only below a walking pace: until then the old one stays.
     * Reverse has the range that was in before
     */
    engage(speed)
    {
        const { gear } = this.trail, kmh = speed * KMH, isBack = gear === 'R'
        const isLow = gear === 'A' ? false : gear[0] === 'L' ? true : this.isLow
        this.waits = null
        let place = gear
        // One that is in already stays in: on a hill the engine goes on pushing against the car that rolls back
        const isIn = this.place !== 'N' && (this.place === 'R') === isBack
        if(gear !== 'N' && !isIn && (isBack ? kmh > SLOW : kmh < - SLOW))
        {
            place = 'N'
            this.waits = 'way'
        }
        else if(isLow !== this.isLow && Math.abs(kmh) > SLOW)
        {
            place = this.place === 'R' ? 'N' : this.place
            this.waits = 'range'
        }
        else if(isLow !== this.isLow)
        {
            this.isLow = isLow
            this.shifting = 0.45
            this.trail.feel.wild.gear(true)
        }
        if(place === this.place)
            return
        // The other way round everything turns: a moment without drive, and the clunk of the gears
        if(place === 'R' || this.place === 'R')
        {
            this.shifting = Math.max(this.shifting, 0.35)
            this.gear = 0
        }
        this.place = place
    }

    // Picked in the options
    get isWanted()
    {
        return this.trail.assists.hold
    }

    // Turns of the engine for one of the wheel
    getRatio(gear, isBack = false)
    {
        const { settings, isLow } = this
        const tall = isLow ? 0.4 / (settings.topLow ?? 0.4) : 0.9 / (settings.topHigh ?? 0.9)
        return (isBack ? REVERSE : RATIOS[gear]) * AXLE * (isLow ? LOW : 1) * tall
    }

    getSpeed(ratio, rpm = FULL)
    {
        return rpm / ratio * TYRE * 60 / 1000
    }

    // Where this place of the lever ends, km/h
    get top()
    {
        const { place, isFree } = this
        if(place === 'N' || !this.settings)
            return 0
        const top = this.getSpeed(this.getRatio(PLACES[place] - 1, place === 'R'))
        // Backwards nobody drives fast, and the crawler is for control: its foot ends at three quarters
        return place === 'A' ? Math.min(top, isFree ? 85 : 66) : place === 'R' ? Math.min(top, isFree ? 25 : 18) : place === 'L-' ? top * 0.75 : top
    }

    getTorque(rpm)
    {
        return rpm < 3000 ? 1 : rpm < FULL ? lerp(1, 0.8, (rpm - 3000) / (FULL - 3000)) : lerp(0.8, 0, clamp((rpm - FULL) / (LIMIT - FULL), 0, 1))
    }

    /**
     * "gas" is the foot, - 1 to 1, "wheel" the speed at the tyres: a wheel that spins turns the engine too. Leaves what CarPhysics.js
     * needs: the speed the foot asks for ("goal"), how fast it gets there ("gain"), and the most the engine pushes or holds back, both
     * in parts of the weight
     */
    update(delta, { gas, wheel, load, settings, isFree = false, isOpen = false, isRunning = true, weak = 1, share = 0, slope = 0, support = 1, mass = 2.5 })
    {
        const { physicalVehicle: vehicle, player } = this.trail.game
        this.settings = settings
        this.isFree = isFree
        const speed = vehicle.forwardSpeed
        this.engage(speed)
        // The gear says which way, never the foot
        const isBack = this.place === 'R', way = isBack ? - 1 : 1, foot = gas * way > 0 ? Math.abs(gas) : 0, kmh = Math.abs(speed) * KMH
        // The way the gear goes. A car that rolls back on a hill has made none: the next gear would only let it go faster
        const progress = Math.max(0, speed * way) * KMH
        this.kmh += (kmh - this.kmh) * Math.min(1, delta * 14)
        if(delta > 0)
            this.gained += (clamp((speed - this.last) * way / (delta * 2) / 9.81, - 1, 1) - this.gained) * Math.min(1, delta * 6)
        this.last = speed

        const { isLow } = this, count = isBack ? 1 : PLACES[this.place] || 1
        this.rest -= delta
        this.shifting = Math.max(0, this.shifting - delta)
        const turnsAt = (gear, at) => at * 1000 / 60 / TYRE * this.getRatio(gear, isBack)
        // A lower place of the lever takes the gears down one by one, and only where the engine can turn that fast
        if(this.gear > count - 1 && this.shifting === 0 && (turnsAt(this.gear - 1, kmh) < LIMIT || this.place === 'N'))
            this.change(- 1)
        const strength = isLow && !isBack ? settings.low * LOW_PULL : (isLow ? settings.low : settings.high) * HIGH_PULL
        if(this.rest <= 0 && vehicle.wheels.inContactCount > 1 && this.shifting === 0)
        {
            const { gear } = this
            // Later with the foot down. Not when the next gear would be too weak for this hill, and not because a wheel spins
            const next = strength * RATIOS[gear + 1] / RATIOS[0]
            if(gear < count - 1 && turnsAt(gear, progress) > lerp(this.train ? 1900 : 2000, 3600, foot) && (foot < 0.1 || next > load + 0.04))
                this.change(1)
            else if(gear > 0 && turnsAt(gear - 1, kmh) < LIMIT && (turnsAt(gear, progress) < lerp(950, 1500, foot) || foot > 0.7 && this.gained < - 0.01 && turnsAt(gear - 1, kmh) < 3400))
                this.change(- 1)
        }

        const ratio = this.getRatio(this.gear, isBack), locked = turnsAt(this.gear, Math.max(0, wheel * way) * KMH)        // Wheels that turn the wrong way: the converter slips, with all of its pull
        const isGeared = this.isCoupled = this.place !== 'N' && isRunning, cut = this.shifting > 0 ? 0.45 : 1
        this.most = isGeared ? strength * weak * (isBack ? REVERSE : RATIOS[this.gear]) / RATIOS[0] * this.getTorque(locked) * cut : 0
        const { top } = this
        this.goal = isGeared && foot > 0.02 ? way * Math.max(foot * 0.9, top * foot) / KMH : 0
        // Off the brake and without gas an automatic creeps, at the speed of the idling engine. Stopped with the brake it stays, as with
        // the foot left on it, and a driver who does nothing brakes after a while
        const isBraking = player.braking > 0.05 || vehicle.handbrake
        const isStanding = vehicle.wheels.inContactCount > 1 && support > CARRIED, isAir = vehicle.wheels.inContactCount === 0 || support < 0.05
        this.idle = foot > 0.02 || !isGeared || isAir ? 0 : this.idle + delta
        // The automatic brake takes over only from a car that stands on its wheels, and keeps it until there is gas, neutral or a hill that
        // is too steep. A stalled engine doesn't open it: it is a brake, not the engine
        const { isWanted } = this, steep = Math.abs(slope), wasTooSteep = this.isTooSteep
        this.isTooSteep = false
        // In the air there is nothing to hold, and the landing begins anew
        if(foot > 0.02 || this.place === 'N' || !isWanted || kmh > 4 || isAir)
            this.isHeld = false
        else if(kmh < 1.2 && (isBraking || !isGeared || this.isParked || this.idle > 1.5) && isStanding && steep < HOLD)
            this.isHeld = true
        else if(steep > LEAVE)
        {
            this.isTooSteep = isStanding && !isBraking && kmh > 0.4 && kmh < 4 && (this.isHeld || wasTooSteep || this.wasBraking)
            this.isHeld = false
        }
        this.wasBraking = isBraking && !isAir
        if(foot > 0.02 || kmh > 4 || isStanding && this.isParked && kmh < 1.2)
            this.isParked = false
        const isCreeping = isGeared && foot <= 0.02 && !isBraking && !this.isHeld && kmh < 8 && !(isWanted && this.idle > 4)
        if(isCreeping)
        {
            this.goal = way * this.getSpeed(ratio, IDLE) / KMH
            this.most = Math.min(this.most, CREEP * ratio / RATIOS[0] / AXLE)
        }
        this.gain = GAINS[this.gear] * (isLow ? 0.9 : isBack ? 0.75 : 1) * (isFree ? 1.25 : 1) * lerp(0.5, 1, foot) * lerp(2.2, 1, clamp(kmh / 14, 0, 1))
        // The other way round: the wheels turn the engine, and a low gear makes that heavy
        this.back = isGeared ? ENGINE * ratio / RATIOS[0] / AXLE * lerp(0.55, 1, clamp(locked / FULL, 0, 1)) + (isLow ? 0 : isFree ? 0.03 : 0.05) : 0

        if(this.train)
        {
            this.train.set({
                foot: isGeared ? foot : isRunning ? Math.max(0, this.raw ?? 0) : 0, ratio, way, isCoupled: isGeared && !isOpen, isRunning, mass, engine: settings.engine ?? mass, weak, isTurbo: !!settings.turbo, isBraking,
                pull: strength * (isBack ? REVERSE : RATIOS[this.gear]) / RATIOS[0], isShifting: this.shifting > 0, isStill: isWanted && this.idle > 4 && kmh < 8, isLow, end: isGeared ? top : Infinity, extra: isLow ? 0 : isFree ? 0.03 : 0.05
            })
            return
        }

        // The converter slips below its own speed. In the air or in mud the wheels run away, and the engine with them
        const pedal = this.pedal = isGeared ? foot : isRunning ? Math.max(0, this.raw ?? 0) : 0
        const turns = !isRunning ? 0 : isGeared ? Math.max(IDLE, locked, IDLE + pedal * (player.braking ? 400 : 700 + share * 900)) : IDLE + pedal * 3300
        this.rpm += (Math.min(turns, LIMIT) - this.rpm) * Math.min(1, delta * (this.shifting > 0 ? 14 : 8))

        // Diesel, in litres an hour: an idling engine sips, a working one drinks by its turns and by how hard it pushes
        this.flow = isRunning ? 0.9 + this.rpm / FULL * (1 + (isGeared ? foot > 0.02 ? share * (this.place === 'L+' ? 25 : 17) : 0 : pedal * 3)) : 0
    }

    // After the small steps of the physics: what the engine really did, for the dials, the sound and the tank
    settle(delta, wind)
    {
        const { train } = this
        if(!train)
            return
        train.warm(delta, wind)
        if(!train.check())
            this.trail.game.core?.errors.add('engine', 'Its numbers were none, started again')
        this.rpm = train.rpm
        this.pedal = train.gear.foot
        this.flow = train.gear.isRunning ? 0.9 + train.rpm / FULL * (1 + (this.isCoupled ? this.pedal > 0.02 ? train.fuel * (this.isLow ? DRINK : 11) : 0 : this.pedal * 3)) : 0
    }

    change(way)
    {
        this.gear += way
        this.shifting = 0.2
        this.rest = 0.75
    }
}
