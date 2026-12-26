import { clamp } from '../Game/utilities/maths.js'

// Tyre pressure, for the slider, the keys and a seat that is taken again
export const PSI = { low: 7, high: 36, start: 21 }
// What water and oil can reach, for the engine and for a seat
export const HOTTEST = { coolant: 135, fluid: 170 }
const RANGES = [ 'A', 'L', 'L+', 'L-', 'N' ]
const MOST = { kits: 9, patches: 9, cans: 9 }        // A friend may have given some

const round = (value, by = 1000) => Math.round(value * by) / by
const read = (value, least, most, other) => Number.isFinite(value) ? clamp(value, least, most) : other

/**
 * What a drive is, for the seat that is kept while the connection is gone: exactly as it was, or a new connection would mend the car.
 * "trail" is World/Trail.js, "repair" the flat tyres
 */
export const pack = (trail) =>
{
    const { run, taken, corners, box: { train }, winch, other } = trail
    return {
        damage: round(trail.damage), taken: [ taken.steer, taken.axle, taken.engine ].map(value => round(value)), corners: corners.map(value => round(value)),
        psi: round(trail.psi, 100), goal: round(trail.goal, 100), flats: trail.repair.flats,
        kits: run.kits, patches: run.patches, cans: run.cans, repairs: run.repairs, tows: run.tows, towed: run.towed, winches: run.winches, hurt: round(run.hurt), used: round(run.used), saved: [ ...run.saved ],
        heat: train ? [ round(train.coolant, 100), round(train.fluid, 100) ] : null, charge: [ round(winch.charge), round(other.charge) ],
        gear: trail.gear, locks: trail.locks
    }
}

// Back into the drive that begins. It comes from the storage of the browser, so every number is looked at: what is missing or no number
// stays as a new start has it
export const unpack = (trail, was) =>
{
    const { run, box: { train } } = trail, parts = Array.isArray(was.taken) ? was.taken : [], corners = Array.isArray(was.corners) ? was.corners : []
    trail.damage = read(was.damage, 0, 0.95, 0)
    trail.taken = { steer: read(parts[0], 0, 9, 0), axle: read(parts[1], 0, 9, 0), engine: read(parts[2], 0, 9, 0) }
    trail.corners = trail.corners.map((_, i) => read(corners[i], 0, 9, 0))
    for(const name in MOST)
        run[name] = Math.floor(read(was[name], 0, MOST[name], run[name]))
    for(const name of [ 'repairs', 'towed', 'winches' ])
        run[name] = Math.floor(read(was[name], 0, 999, run[name]))
    run.tows = Math.floor(read(was.tows, 0, run.tows, run.tows))
    run.hurt = read(was.hurt, 0, 1, run.hurt)
    run.used = read(was.used, 0, 99, run.used)
    // Each checkpoint gives its fuel once
    if(Array.isArray(was.saved))
        run.saved = [ ...new Set(was.saved.filter(i => Number.isInteger(i) && i >= 0 && i < 99)) ]
    // Seats of earlier versions knew only where the pump was going to
    trail.psi = read(was.psi, PSI.low, PSI.high, PSI.start)
    trail.goal = read(was.goal, PSI.low, PSI.high, trail.psi)
    if(train && Array.isArray(was.heat))
    {
        train.coolant = read(was.heat[0], train.air, HOTTEST.coolant, train.coolant)
        train.fluid = read(was.heat[1], train.air, HOTTEST.fluid, train.fluid)
        train.isFan = train.coolant > 96
    }
    const charge = Array.isArray(was.charge) ? was.charge : []
    trail.winch.charge = read(charge[0], 0, 1, trail.winch.charge)
    trail.other.charge = read(charge[1], 0, 1, trail.other.charge)
    if(RANGES.includes(was.gear))
        trail.gear = was.gear
    trail.locks = Math.floor(read(was.locks, 0, 3, trail.locks))
    // The flat ones. Earlier versions kept only the first
    return [ ...new Set(Array.isArray(was.flats) ? was.flats : [ was.flat ]) ].filter(i => Number.isInteger(i) && i >= 0 && i < 4)
}
