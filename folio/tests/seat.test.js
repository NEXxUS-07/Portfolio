import test from 'node:test'
import assert from 'node:assert/strict'
import * as fc from 'fast-check'
import { HOTTEST, pack, PSI, unpack } from '../sources/data/seat.js'

// As World/Trail.js begins a drive
const start = () => ({
    damage: 0, taken: { steer: 0, axle: 0, engine: 0 }, corners: [ 0, 0, 0, 0 ], psi: PSI.start, goal: PSI.start, gear: 'A', locks: 0, repair: { flats: [] }, winch: { charge: 1 }, other: { charge: 1 },
    box: { train: { air: 26, coolant: 84, fluid: 78, isFan: false } }, run: { kits: 2, patches: 2, cans: 2, repairs: 0, tows: 99, towed: 0, winches: 0, hurt: 0, used: 0, saved: [] }
})
const again = (trail) =>
{
    const next = start()
    next.repair.flats = unpack(next, JSON.parse(JSON.stringify(pack(trail))))
    return next
}

test('a seat keeps the tyres as they were: 7 to 36 psi, both ways of the pump, however often one comes back', () =>
{
    for(const [ psi, goal ] of [ [ 7, 7 ], [ 14, 14 ], [ 14.5, 14.5 ], [ 30, 30 ], [ 36, 36 ], [ 14, 26 ], [ 30.25, 12 ] ])
    {
        let trail = Object.assign(start(), { psi, goal })
        for(let i = 0; i < 4; i++)
            trail = again(trail)
        assert.deepEqual([ trail.psi, trail.goal ], [ psi, goal ])
    }
})
test('a hot, damaged car with a flat and used things stays that', () =>
{
    const trail = start()
    Object.assign(trail, { damage: 0.314, taken: { steer: 0.2, axle: 0.4, engine: 0.35 }, corners: [ 0.1, 0, 0.7, 0 ], gear: 'L-', locks: 2 })
    Object.assign(trail.box.train, { coolant: 125, fluid: 160 })
    trail.repair.flats = [ 0, 2 ]
    trail.winch.charge = 0.18
    Object.assign(trail.run, { kits: 0, patches: 1, cans: 0, repairs: 2, tows: 1, towed: 3, winches: 4, hurt: 0.5, used: 0.8, saved: [ 0, 1, 2 ] })
    const next = again(again(trail))
    next.box.train.isFan = false
    trail.box.train.isFan = false
    assert.deepEqual(next, trail)
})
test('seats of earlier versions knew only one pressure', () =>
{
    const trail = start()
    assert.deepEqual(unpack(trail, { damage: 0.2, psi: 15, kits: 1, flat: 2 }), [ 2 ])
    assert.deepEqual([ trail.psi, trail.goal, trail.damage, trail.run.kits, trail.run.patches, trail.gear ], [ 15, 15, 0.2, 1, 2, 'A' ])
})

const odd = fc.oneof(fc.constantFrom(null, undefined, NaN, Infinity, - Infinity, '', '14', [], {}, true, - 0), fc.double(), fc.integer(), fc.string())
const NAMES = Object.keys(pack(start()))
test('whatever stands in the storage, every number afterwards is one that can be driven with', () =>
{
    fc.assert(fc.property(fc.record(Object.fromEntries(NAMES.map(name => [ name, fc.oneof(odd, fc.array(odd, { maxLength: 6 })) ])), { requiredKeys: [] }), (was) =>
    {
        const trail = start(), flats = unpack(trail, was), { run, box: { train } } = trail
        const isIn = (value, least, most) => Number.isFinite(value) && value >= least && value <= most
        assert.ok(isIn(trail.psi, PSI.low, PSI.high) && isIn(trail.goal, PSI.low, PSI.high))
        assert.ok(isIn(train.coolant, train.air, HOTTEST.coolant) && isIn(train.fluid, train.air, HOTTEST.fluid))
        assert.ok(isIn(trail.damage, 0, 0.95) && trail.corners.every(value => isIn(value, 0, 9)) && flats.length < 5 && flats.every(i => [ 0, 1, 2, 3 ].includes(i)) && isIn(trail.locks, 0, 3) && isIn(run.tows, 0, 99))
        assert.ok([ 'A', 'L', 'L+', 'L-', 'N' ].includes(trail.gear) && [ run.kits, run.patches, run.cans ].every(value => isIn(value, 0, 9) && Number.isInteger(value)))
    }), { numRuns: 1000 })
})
test('any pressure comes back to a hundredth, and so does where the pump was going to', () =>
{
    const psi = fc.double({ min: PSI.low, max: PSI.high, noNaN: true })
    fc.assert(fc.property(psi, psi, (psi, goal) =>
    {
        const next = again(Object.assign(start(), { psi, goal }))
        assert.ok(Math.abs(next.psi - psi) <= 0.0051 && Math.abs(next.goal - goal) <= 0.0051)
    }), { numRuns: 1000 })
})
