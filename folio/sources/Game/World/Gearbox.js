import { clamp, lerp } from '../utilities/maths.js'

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
const BRAKING = 0.2                 // Of the engine at full revs in the first gear, in parts of the weight

/**
 * Engine, torque converter, automatic gearbox and transfer case of a car. The foot asks, the box gives what this gear can: a low
 * one pulls more and ends sooner. Without gas the engine holds the car back, in neutral nothing does.
 */
export class Gearbox
{
    constructor(trail)
    {
        this.trail = trail
        this.reset()
    }

    reset()
    {
        this.gear = 0
        this.rpm = IDLE
        this.kmh = 0            // For the dial
        this.effort = this.gain = this.last = this.pull = this.shifting = 0
        this.rest = 0
        this.pedal = 0
    }

    get place()
    {
        return this.trail.gear
    }

    // Turns of the engine for one of the wheel
    getRatio(gear, isBack = false)
    {
        const { settings, place } = this, isLow = place[0] === 'L'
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
     * "gas" is the foot, - 1 to 1. "load" is what slope and ground take, "strength" the pull of the first gear in high and low range:
     * all in parts of the weight. Gives the pull at the wheels
     */
    update(delta, { gas, load, settings, isFree = false, isRunning = true, spin = 0, weak = 1, isStuck = false })
    {
        const { physicalVehicle: vehicle, player } = this.trail.game
        this.settings = settings
        this.isFree = isFree
        const speed = vehicle.forwardSpeed, way = Math.sign(gas) || (Math.abs(speed) > 0.2 ? Math.sign(speed) : 1)
        const isBack = way < 0, foot = Math.abs(gas), kmh = Math.abs(speed) * KMH
        this.kmh += (kmh - this.kmh) * Math.min(1, delta * 14)

        // What it gains now. The jolts of stones are not in it
        if(delta > 0)
            this.gain += (clamp((speed - this.last) * way / (delta * 2) / 9.81, - 1, 1) - this.gain) * Math.min(1, delta * 10)
        this.last = speed

        const isLow = this.place[0] === 'L', count = isBack ? 1 : PLACES[this.place] || 1
        this.gear = Math.min(this.gear, count - 1)
        this.rest -= delta
        this.shifting = Math.max(0, this.shifting - delta)
        const at = (gear) => kmh * 1000 / 60 / TYRE * this.getRatio(gear, isBack)
        const isDown = vehicle.wheels.inContactCount > 1
        if(this.rest <= 0 && isDown && this.shifting === 0)
        {
            const { gear } = this
            // Later with the foot down. Not when the next gear would be too weak for this hill
            const first = isLow ? settings.low : settings.high
            const next = first * RATIOS[gear + 1] / RATIOS[0]
            if(gear < count - 1 && at(gear) > lerp(2000, 3700, foot) && (foot < 0.1 || next > load + 0.03))
                this.change(1)
            else if(gear > 0 && (at(gear) < lerp(950, 1500, foot) || foot > 0.7 && this.gain < - 0.01 && at(gear - 1) < 3500))
                this.change(- 1)
        }
        const ratio = this.getRatio(this.gear, isBack), locked = at(this.gear)
        const first = (isLow ? settings.low : settings.high) * weak
        const most = first * (isBack ? REVERSE : RATIOS[this.gear]) / RATIOS[0] * this.getTorque(locked)

        // It gains evenly: only as much as it needs, and quickly more when a stone holds it
        const gain = GAINS[this.gear] * (isLow ? 0.9 : isBack ? 0.75 : 1) * (isFree ? 1.25 : 1)
        const limit = Math.max(3, this.top * lerp(0.25, 1, foot))
        const wish = gain * foot * clamp((limit - kmh) / 5, 0, 1)
        if(foot > 0.02 && isRunning && this.place !== 'N')
        {
            this.effort = clamp(this.effort + (wish - this.gain) * delta * (isStuck ? 5 : 2.4), - 0.08, Math.min(most, 0.45))
            const push = clamp(load + wish + this.effort, 0, most * lerp(0.5, 1, foot)) * (this.shifting > 0 ? 0.5 : 1)
            this.pull += (push - this.pull) * Math.min(1, delta * 16)
        }
        else
            this.effort = this.pull = 0

        // The other way round: the wheels turn the engine
        const isGeared = this.place !== 'N' && isRunning
        const over = Math.max(0, locked - IDLE * 1.15) / (FULL - IDLE)
        this.braking = isGeared && isDown && (foot < 0.05 || locked > FULL) ? BRAKING * ratio / RATIOS[0] / AXLE * Math.min(1.35, Math.sqrt(over)) * (this.place === 'L-' ? 1.5 : 1) : 0
        // On a trail the car stops soon after the foot is off, as one drives there
        if(isGeared && isDown && !isFree && !isLow && foot < 0.05)
            this.braking += 0.2

        // The converter slips below its own speed, and in the air or in mud nothing holds the engine
        const pedal = this.pedal = isGeared ? foot : isRunning ? Math.abs(this.raw ?? 0) : 0
        const free = IDLE + pedal * 3300
        let turns = isRunning ? isGeared ? Math.max(IDLE, locked, IDLE + pedal * (player.braking ? 400 : 1300)) : free : 0
        if(isGeared && isRunning)
            turns = lerp(turns, Math.max(turns, free), isDown ? clamp(spin, 0, 1) * 0.8 : 1)
        this.rpm += (Math.min(turns, LIMIT) - this.rpm) * Math.min(1, delta * (this.shifting > 0 ? 14 : 8))
        return this.pull
    }

    change(way)
    {
        this.gear += way
        this.shifting = 0.2
        this.rest = 0.75
        this.effort = Math.max(0, this.effort * 0.5)
    }
}
