import { clamp, lerp } from '../utilities/maths.js'
import { HOTTEST } from '../../data/seat.js'

/**
 * Engine, torque converter and shafts of a car, in real units: N·m, turns in a minute, seconds, kilograms. The foot gives fuel and not a
 * speed: what comes out at the wheels follows from the load. World/Gearbox.js picks the gear, Physics/CarPhysics.js calls "step" in each of
 * its small steps and hands the push to the differentials. Nothing here touches the car itself
 */
export const TYRE = 2.4                             // Metres in one turn
export const RADIUS = TYRE / (Math.PI * 2)
export const KMH = 7.2                              // Physics speed to km/h: a second of the ride is two of the physics
export const KILO = 880                             // Kilograms in one unit of the mass of a body
const TURN = Math.PI / 30                           // Turns in a minute to radians in a second
const TIME = 4                                      // The clock of the physics squared: what turns by the real one is so much heavier for it
export const IDLE = 700, LIMIT = 4300
const CRANK = 0.32, TURBINE = 0.1                   // kg·m² of what turns with the engine, and behind the converter
export const DRAG = 66                              // N·m an engine of 2.2 tonnes' car takes to be turned without fuel, at 4000 turns
const STALL = 2000                                  // Turns at which the engine is held by a car that stands
const MULTIPLY = 1.7, COUPLED = 0.86                // Of the torque at a standstill, and the speed ratio from where there is no more of it
export const LOCKED = 0.8                           // Without the converter, in parts of the pull of the car: with it 1.36 at a standstill
const CLUTCH = 1.5                                  // What the lock-up clutch holds, in parts of the best torque
// Full load, in parts of the best torque
const CURVE = [ [ 0, 0.3 ], [ 700, 0.62 ], [ 1200, 0.86 ], [ 1700, 1 ], [ 2800, 1 ], [ 3500, 0.88 ], [ 4000, 0.72 ], [ 4500, 0.5 ] ]
const FLAT = 0.8                                   // Of a turbo engine before its turbo turns

const LIGHT = 0.2                                   // Of the pedal

export const HOT = { coolant: { fan: 96, warn: 108, weak: 112, most: 124 }, fluid: { warn: 128, weak: 135, most: 155 } }

export const getCurve = (rpm) =>
{
    for(let i = 1; i < CURVE.length; i++)
        if(rpm <= CURVE[i][0])
            return lerp(CURVE[i - 1][1], CURVE[i][1], clamp((rpm - CURVE[i - 1][0]) / (CURVE[i][0] - CURVE[i - 1][0]), 0, 1))
    return CURVE.at(- 1)[1]
}

// The pump takes "load" at 2000 turns, the turbine gives "gain" times of it. "ratio" is turbine to pump, below 0 the car rolls the other way
export const getConverter = (ratio) =>
{
    if(ratio >= 1)
        return { load: - Math.min(1, (ratio - 1) * 2.5) * 0.5, gain: 1 }
    return { load: ratio <= 0 ? 1 : 1 - ratio ** 6, gain: ratio <= 0 ? MULTIPLY + Math.min(1, - ratio) * 0.2 : Math.max(1, lerp(MULTIPLY, 1, ratio / COUPLED)) }
}

export class Drivetrain
{
    constructor()
    {
        this.reset()
        this.cool()
    }

    reset()
    {
        this.rpm = IDLE
        this.turbine = 0
        this.boost = 0
        this.force = 0              // At the tyres, in parts of the weight
        this.torque = 0             // Of the engine, N·m
        this.output = 0             // Behind the converter
        this.fuel = 0               // 0 to 1
        this.loss = 0               // Watts that become heat in the converter
        this.isLocked = false
        this.inertia = 0            // Of the shafts, felt at the tyres, in units of the physics
        this.gear = { ratio: 0, way: 1, isCoupled: false }
        this.sum = { force: 0, work: 0, loss: 0, load: 0, count: 0 }
        this.load = this.share = 0  // Of the crank and of the wheels, 0 to 1
    }

    // A car from the garage. Warm already: nobody wants to wait for that
    cool(air = 26)
    {
        this.air = air
        this.coolant = 84
        this.fluid = 78
        this.isFan = false
    }

    // What heat leaves of the power. It comes back by itself
    get health()
    {
        const { coolant, fluid } = HOT
        return Math.min(lerp(1, 0.6, clamp((this.coolant - coolant.weak) / (coolant.most - coolant.weak), 0, 1)), lerp(1, 0.6, clamp((this.fluid - fluid.weak) / (fluid.most - fluid.weak), 0, 1)))
    }

    /**
     * Once for each step of the game. "ratio" is all of the gears together, "pull" the strength of the car in this gear in parts of its
     * weight, "mass" in units of the physics. "engine" is the mass it was built for: its torque belongs to the engine, not to the load
     */
    set({ foot, ratio, way, isCoupled, isRunning, pull, mass, weak = 1, isShifting = false, isTurbo = false, isStill = false, isBraking = false, isLow = false, end = Infinity, extra = 0, engine = mass })
    {
        const { gear } = this
        // Another ratio: the clutch opens, and the turbine is taken along by the wheels
        if(ratio !== gear.ratio || way !== gear.way || isCoupled !== gear.isCoupled)
            this.isLocked = false
        const weight = mass * KILO * 9.81
        Object.assign(gear, { foot, ratio, way, isCoupled: isCoupled && isRunning && ratio > 0, isRunning, weak, isShifting, isTurbo, isStill, isLow, end, extra, weight, lever: ratio / RADIUS / weight })
        // N·m at the crank that give the pull of the car at its tyres
        gear.most = ratio > 0 ? pull * LOCKED * engine * KILO * 9.81 * RADIUS / ratio : gear.most ?? 150
        gear.drag = DRAG * engine / 2.5
        // Held back by the brake the shafts are as heavy as they are. With the pull they follow the clock of the physics
        this.inertia = gear.isCoupled ? TURBINE * (isBraking ? 1 : TIME) * (ratio / RADIUS) ** 2 / KILO : 0
    }

    // For the page behind F3
    getNumbers(slip = 0)
    {
        const { gear, rpm, turbine } = this, round = (value, digits = 0) => + value.toFixed(digits)
        return {
            engine: round(rpm), turbine: round(turbine), torque: round(this.torque), delivered: round(this.output), slip: round(rpm > 1 && gear.isCoupled ? 1 - turbine / rpm : 0, 2), isLocked: this.isLocked,
            ratio: round(gear.isCoupled ? gear.ratio * gear.way : 0, 2), push: round(this.force, 3), wheelSlip: round(slip, 2), boost: gear.isTurbo ? round(this.boost, 2) : null,
            coolant: round(this.coolant), fluid: round(this.fluid), isFan: this.isFan, power: round(this.health, 2)
        }
    }

    // One number that is none spreads to all the others and to the car. False when there was one: then the shafts stand still again
    check()
    {
        if([ this.rpm, this.boost, this.coolant, this.fluid, this.force, this.output ].every(Number.isFinite))
            return true
        const { coolant, fluid, isFan, air } = this
        this.reset()
        this.cool(Number.isFinite(air) ? air : 26)
        // What is still known of the heat stays
        if(Number.isFinite(coolant))
            Object.assign(this, { coolant, isFan })
        if(Number.isFinite(fluid))
            this.fluid = fluid
        return false
    }

    getDrag(rpm)
    {
        return this.gear.drag * lerp(0.45, 1, clamp(rpm / 4000, 0, 1.1))
    }

    // "own": the part of the fuel that only keeps it turning. The foot is what comes on top
    getFuel(rpm, kmh, own)
    {
        const { foot, isRunning, isShifting, isLow, end } = this.gear
        if(!isRunning)
            return 0
        // The governor of a diesel: less fuel near the turns the foot stands for, none beyond them
        // In low range the first fifth of the pedal is for walking: it begins at the turns of the idling engine
        const wanted = isLow && foot < LIGHT ? lerp(IDLE, lerp(2200, 3950, LIGHT), (foot / LIGHT) ** 1.25) : lerp(2200, 3950, foot), asked = foot > 0.02 ? lerp(own, 1, Math.min(1, foot * 1.15)) * clamp((wanted + 350 - rpm) / 700, 0, 1) * clamp((end + 1.5 - kmh) / 3, 0, 1) * (isShifting ? 0.4 : 1) : 0
        return Math.max(asked, clamp((IDLE + 60 - rpm) / 100, 0, 1))
    }

    /**
     * "h" real seconds, "speed" of the shafts at the tyres in units of the physics. Returns the push at the tyres in parts of the weight,
     * forward is more than 0
     */
    step(h, speed)
    {
        const { gear, sum } = this, { ratio, way, isCoupled, isRunning, most, weak, isTurbo, isShifting, isStill, foot, extra } = gear
        const kmh = speed * way * KMH, turbine = this.turbine = isCoupled ? kmh / 0.06 / TYRE * ratio : 0, { rpm } = this
        const drag = this.getDrag(rpm), full = getCurve(rpm) * most * weak * this.health * (isTurbo ? lerp(FLAT, 1, this.boost) : 1)
        const fuel = this.fuel = this.getFuel(rpm, kmh, drag / (full + drag))
        // The turbo lives from what is burnt, and takes its time
        const spool = isTurbo ? fuel * clamp((rpm - 800) / 1000, 0, 1) : 0
        this.boost += (spool - this.boost) * (1 - Math.exp(- h * (spool > this.boost ? 2.6 : 5)))
        const torque = this.torque = isRunning || rpm > 40 ? fuel * (full + drag) - drag : 0

        let load = 0, output = 0
        if(isCoupled)
        {
            const slip = turbine / Math.max(rpm, 300)
            if(isShifting || turbine < (foot > 0.05 ? 1150 : 740))
                this.isLocked = false
            else if(foot > 0.05 ? turbine > 1300 && slip > 0.84 : turbine > 800)
                this.isLocked = true
            if(this.isLocked)
            {
                // It holds up to a limit, and brings both to one speed
                const hold = CLUTCH * most, need = (rpm - turbine) * TURN / h / (1 / CRANK + 1 / TURBINE)
                load = output = clamp(torque * TURBINE / (CRANK + TURBINE) + need, - hold, hold)
            }
            else
            {
                const { load: part, gain } = getConverter(slip)
                load = part * most * (Math.max(slip > 1 ? turbine : rpm, 0) / STALL) ** 2
                output = load * gain
            }
            // Nobody at the pedals for a while: the box takes the creep away, as many automatics do
            if(isStill && output > 0)
                load = output = 0
        }
        // The crank turns by what is left
        const was = this.rpm
        this.rpm = clamp(rpm + (torque - load) / CRANK / TURN * h, 0, 6500)
        this.loss = isCoupled ? Math.max(0, load * was * TURN - output * turbine * TURN) : 0
        this.output = output
        // The pumps of an automatic hold back a little in the high range
        const force = output * gear.lever - (isCoupled && foot < 0.02 ? extra * clamp(kmh / 4, - 1, 1) : 0)
        this.force = force * way
        sum.force += Math.abs(force)
        sum.work += Math.max(0, fuel * (full + drag)) * rpm * TURN * h
        sum.loss += this.loss * h
        // What the fuel does in the cylinders: this is what one hears
        sum.load += fuel * (full + drag) / (most + drag)
        sum.count++
        return this.force
    }

    // Once for each step of the game, after the small ones: what became heat, and what the wind and the fan take away
    warm(delta, wind = 0)
    {
        const { sum } = this
        if(!(delta > 0))
            return
        // A diesel gives about as much heat to its water as push to the crank
        const heat = sum.work * 0.9 / delta, { coolant } = HOT, open = clamp((this.coolant - 82) / 10, 0, 1)
        this.isFan = this.gear.isRunning && this.coolant > (this.isFan ? 89 : coolant.fan)
        this.coolant += (heat + (this.gear.isRunning ? 2500 : 0) - (this.coolant - this.air) * (28 + open * (140 + wind * 22 + (this.isFan ? 560 : 0)))) / 52000 * delta
        this.fluid += (sum.loss / delta + (this.gear.isRunning ? 700 : 0) - (this.fluid - this.air) * (9 + wind * 1.6 + clamp((this.fluid - 75) / 15, 0, 1) * (90 + (this.isFan ? 60 : 0)))) / 17000 * delta
        this.coolant = clamp(this.coolant, this.air, HOTTEST.coolant)
        this.fluid = clamp(this.fluid, this.air, HOTTEST.fluid)
        this.share = sum.count ? clamp(sum.force / sum.count / Math.max(0.001, this.gear.most * this.gear.lever), 0, 1) : 0
        this.load = sum.count ? clamp(sum.load / sum.count, 0, 1) : 0
        this.sum = { force: 0, work: 0, loss: 0, load: 0, count: 0 }
    }
}
