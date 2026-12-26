import test from 'node:test'
import assert from 'node:assert/strict'
import { Gearbox } from '../sources/Game/World/Gearbox.js'
import { Drivetrain, getConverter, HOT, IDLE, KMH, RADIUS } from '../sources/Game/World/Drivetrain.js'
import { getModel } from '../sources/data/engine.js'
import { CARS, VEHICLES } from '../sources/data/cars.js'

// A car in one direction: the real box, engine and shafts, four tyres as one, a hill. Physics units, see Drivetrain.js
export const ride = (name = 'ridge', gear = 'A', { slope = 0, grip = 0.9, resist = 0.025, speed = 0, rate = 60, hold = false } = {}) =>
{
    const { mass } = CARS[name], vehicle = { forwardSpeed: speed, handbrake: false, wheels: { inContactCount: 4 } }, player = { braking: 0 }
    const trail = { gear, assists: { hold }, feel: { wild: { gear() {} } }, game: { physicalVehicle: vehicle, player } }
    const box = new Gearbox(trail), settings = { ...VEHICLES.truck, ...CARS[name] }, { train } = box, sin = Math.sin(slope * Math.PI / 180), cos = Math.cos(slope * Math.PI / 180)
    const car = { v: speed, wheel: speed, shaft: speed, x: 0, box, trail, train, vehicle, slip: 0, isStuck: false }
    train.turbine = 0
    car.go = (seconds, { foot = 0, brake = 0 } = {}, each = null) =>
    {
        for(let i = 0; i < seconds * rate; i++)
        {
            player.braking = brake
            vehicle.forwardSpeed = car.v
            box.raw = foot
            const delta = 1 / rate, steps = Math.ceil(delta * 2 * 260), h = delta * 2 / steps
            box.update(delta, { gas: gear === 'N' ? 0 : trail.gear === 'R' ? - foot : foot, wheel: car.wheel, load: resist + sin, settings, slope: sin, support: 1, isFree: true, mass, share: 0 })
            for(let n = 0; n < steps; n++)
            {
                const inner = mass * 0.2, weight = mass * 9.81, { inertia } = train, force = train.step(h / 2, inertia ? car.shaft : 0)
                if(inertia)
                {
                    car.shaft += force * weight * h / inertia
                    const pass = (car.shaft - car.wheel) / (1 / inertia + 1 / inner) * (1 - Math.exp(- h * 320))
                    car.shaft -= pass / inertia
                    car.wheel += pass / inner
                }
                else
                    car.shaft = car.wheel
                car.v -= sin * 9.81 * h
                const stop = Math.min((brake + resist) * weight * h, Math.abs(car.wheel + car.v * mass / inner) * inner)
                car.wheel -= Math.sign(car.wheel + car.v * 5) * stop / inner
                const push = Math.max(- 1, Math.min(1, (car.wheel - car.v) / (1 / mass + 1 / inner) / (grip * cos * weight * h))) * grip * cos * weight * h
                car.v += push / mass
                car.wheel -= push / inner
                car.x += car.v * h
            }
            box.settle(delta, Math.abs(car.v) * 2)
            if(each?.(car) === false)
                return car
        }
        return car
    }
    Object.defineProperty(car, 'kmh', { get: () => car.v * KMH })
    Object.defineProperty(car, 'spin', { get: () => car.wheel * KMH })
    return car
}
if(process.env.SHOW)
    for(const name in CARS)
    {
        const row = (text, car, more = '') => console.log(name.padEnd(7), text.padEnd(22), 'km/h', car.kmh.toFixed(1), 'wheel', car.spin.toFixed(1), 'rpm', car.train.rpm.toFixed(0), 'gear', car.box.gear + 1, 'lock', car.train.isLocked, 'Nm', car.train.torque.toFixed(0), more)
        for(const gear of [ 'A', 'L+', 'L', 'L-' ])
        {
            const times = []
            const car = ride(name, gear)
            car.go(9, { foot: 1 }, (c) => { for(const v of [ 10, 20, 40, 60 ]) if(c.kmh > v && !times[v]) times[v] = 1; times.t = (times.t ?? 0) + 1 / 60; for(const v of [ 10, 20, 40, 60 ]) if(times[v] === 1) times[v] = times.t })
            row(`${gear} full`, car, [ 10, 20, 40, 60 ].map(v => `${v}:${times[v]?.toFixed(2)}`).join(' '))
            const from = car.x; let t = 0
            car.go(6, { brake: 1 }, c => { t += 1 / 60; return c.v > 0.05 })
            row(`${gear} brake`, car, `${t.toFixed(2)} s ${(car.x - from).toFixed(1)} m`)
            row(`${gear} creep`, ride(name, gear).go(8))
            row(`${gear} 35%`, ride(name, gear).go(12, { foot: 0.35 }))
            row(`${gear} 35% up 12`, ride(name, gear, { slope: 12 }).go(8, { foot: 0.35 }))
            for(const s of [ 16, 22, 28, 34 ]) row(`${gear} full up ${s}`, ride(name, gear, { slope: s }).go(6, { foot: 1 }))
            row(`${gear} down 16`, ride(name, gear, { slope: - 16 }).go(6))
        }
        row('mud L full', ride(name, 'L', { grip: 0.3, resist: 0.2, slope: 6 }).go(5, { foot: 1 }))
    }

const RATES = [ 30, 60, 120 ]
test('the old model can be asked for', () =>
{
    assert.equal(getModel(''), 'torque')
    assert.equal(getModel('#webgl-engine=classic'), 'classic')
})
test('the ratios: 700 turns are 5.43 km/h in the first high and 2.18 in the first low gear', () =>
{
    const box = ride('s79').box
    Object.assign(box, { settings: { topHigh: 0.9, topLow: 0.4 } })
    for(const [ isLow, kmh ] of [ [ false, 5.43 ], [ true, 2.18 ] ])
    {
        box.isLow = isLow
        assert.ok(Math.abs(box.getSpeed(box.getRatio(0), 700) / kmh - 1) < 0.01, `${box.getSpeed(box.getRatio(0), 700)}`)
    }
})
test('the converter: more torque at a standstill, none more at speed, the other way when the car pushes', () =>
{
    assert.deepEqual(getConverter(0), { load: 1, gain: 1.7 })
    assert.equal(getConverter(0.9).gain, 1)
    assert.ok(getConverter(1.3).load < 0 && getConverter(- 0.4).gain > 1.7)
    let last = Infinity
    for(let ratio = - 1; ratio < 1.5; ratio += 0.01)
    {
        const { load, gain } = getConverter(ratio)
        assert.ok(Number.isFinite(load * gain) && load * gain <= last + 1e-9)
        last = ratio < 0 ? Infinity : load * gain
    }
})
for(const name in CARS)
{
    test(`${name}: 35 % of gas goes further on level ground than uphill, and hardly in mud`, () =>
    {
        const level = ride(name, 'L').go(8, { foot: 0.35 }), rock = ride(name, 'L', { slope: 20 }).go(8, { foot: 0.6 }), mud = ride(name, 'L', { slope: 18, resist: 0.17, grip: 0.3 }).go(4, { foot: 0.8 })
        assert.ok(level.kmh > 7, `${level.kmh}`)
        assert.ok(rock.kmh < level.kmh + 8 && rock.train.torque > level.train.torque * 1.4)
        assert.ok(mud.spin > mud.kmh + 5, `mud ${mud.spin} ${mud.kmh}`)
    })
    test(`${name}: nose up 12 degrees`, () =>
    {
        assert.ok(ride(name, 'N', { slope: 12 }).go(2).kmh < - 15)
        const still = ride(name, 'N', { slope: 12 }).go(2, { foot: 1 })
        assert.ok(still.kmh < - 15 && still.train.rpm > 3500 && still.train.force === 0)
        // In D without gas it rolls back slower than in neutral. The gas stops it and goes on, without a jump
        const car = ride(name, 'A', { slope: 12 })
        car.go(1.2)
        assert.ok(car.kmh < - 1, `${car.kmh}`)
        let last = car.v, most = 0
        car.go(4, { foot: 1 }, ({ v }) => { most = Math.max(most, Math.abs(v - last)); last = v })
        assert.ok(car.kmh > 10 && most * KMH < 1.2, `${car.kmh} ${most * KMH}`)
    })
    test(`${name}: going down, low range holds best, neutral not at all`, () =>
    {
        const [ free, high, low ] = [ 'N', 'A', 'L-' ].map(gear => ride(name, gear, { slope: - 10, speed: 0.9 }).go(3).kmh)
        assert.ok(free > high + 4 && high > low + 4 && low > 1, `${free} ${high} ${low}`)
    })
    test(`${name}: the same way at 30, 60 and 120 images`, () =>
    {
        for(const way of [ { gear: 'A', slope: 0, foot: 1 }, { gear: 'A', slope: 12, foot: 0 }, { gear: 'L', slope: 24, foot: 1 } ])
        {
            const [ a, b, c ] = RATES.map(rate => ride(name, way.gear, { slope: way.slope, rate }).go(3, { foot: way.foot }).x)
            assert.ok(Math.abs(a / b - 1) < 0.02 && Math.abs(c / b - 1) < 0.02, `${JSON.stringify(way)} ${a} ${b} ${c}`)
        }
        const [ a, b, c ] = RATES.map(rate => { const car = ride(name, 'A', { speed: 6, rate }); return car.go(4, { brake: 1 }).x })
        assert.ok(Math.abs(a / b - 1) < 0.02 && Math.abs(c / b - 1) < 0.02, `${a} ${b} ${c}`)
    })
}
test('held on the spot: the pump turns, nothing comes out, and its oil gets hot, then weak, then well again', () =>
{
    const train = new Drivetrain(), ratio = 40
    train.set({ foot: 1, ratio, way: 1, isCoupled: true, isRunning: true, pull: 1, mass: 2.5 })
    for(let i = 0; i < 260; i++)
        train.step(1 / 260, 0)
    assert.ok(train.rpm > 1700 && train.rpm < 2300 && train.turbine === 0 && train.output > train.torque * 1.5 && train.loss > 10000)
    const before = train.fluid, hold = (seconds) => { for(let i = 0; i < seconds * 10; i++) { for(let n = 0; n < 26; n++) train.step(1 / 260, 0); train.warm(0.1, 0) } }
    train.warm(0.001)
    hold(20)
    assert.ok(train.fluid > before + 15, `${train.fluid}`)
    hold(120)
    assert.ok(train.fluid > HOT.fluid.weak && train.health < 1 && train.health >= 0.6)
    train.set({ foot: 0, ratio, way: 1, isCoupled: false, isRunning: true, pull: 1, mass: 2.5 })
    hold(200)
    assert.ok(train.health === 1 && train.fluid < HOT.fluid.warn, `${train.fluid} ${train.coolant}`)
})
test('normal driving does not overheat', () =>
{
    const car = ride('s70', 'A', { slope: 6 }).go(240, { foot: 1 })
    assert.ok(car.train.coolant < HOT.coolant.warn && car.train.fluid < HOT.fluid.warn, `${car.train.coolant} ${car.train.fluid}`)
    const hill = ride('s70', 'L', { slope: 25 }).go(120, { foot: 1 })
    assert.ok(hill.train.coolant < HOT.coolant.weak && hill.train.fluid < HOT.fluid.weak, `${hill.train.coolant} ${hill.train.fluid}`)
})
test('a turbo comes late, and only where there is one', () =>
{
    const early = ride('runner', 'A').go(0.25, { foot: 1 }).train.boost, late = ride('runner', 'A').go(2, { foot: 1 }).train.boost
    assert.ok(early < 0.4 && late > 0.6, `${early} ${late}`)
    assert.equal(ride('ridge', 'A').go(2, { foot: 1 }).train.boost, 0)
})
test('the brake pedal: an automatic goes on idling, and a dry tank stops the engine', () =>
{
    const car = ride('ridge', 'A').go(3, { brake: 1 })
    assert.ok(Math.abs(car.kmh) < 0.3 && car.train.rpm > IDLE - 80, `${car.kmh} ${car.train.rpm}`)
    const { train } = car
    train.set({ foot: 1, ratio: 18, way: 1, isCoupled: true, isRunning: false, pull: 0.4, mass: 2.4 })
    for(let i = 0; i < 600; i++)
        train.step(1 / 260, 0)
    assert.ok(train.rpm < 60 && train.force === 0)
    assert.ok(RADIUS > 0.38)
})
test('soil: rolling packs it, spinning churns it, rain fills it and it drains', async () =>
{
    const { Soil } = await import('../sources/data/soil.js')
    const soil = new Soil(), step = (state, seconds) => { for(let i = 0; i < seconds * 60; i++) { soil.time += 1 / 60; soil.roll(1, 1 / 60, { load: 1, slip: 0, speed: 2, deep: 1, rain: 0, ...state }) } }
    assert.equal(soil.feel(1, 1), null)
    step({}, 1)
    const firm = soil.feel(1, 0)
    assert.ok(firm.grip > 1.03 && firm.resist < 0.9)
    step({ slip: 1 }, 2)
    assert.ok(soil.feel(1, 0).grip < 0.97)
    const before = soil.feel(1, 0).resist
    soil.time += 60
    const wet = soil.feel(1, 1).resist
    assert.ok(wet > before + 0.05)
    soil.time += 200
    assert.ok(soil.feel(1, 0).resist < wet - 0.04)
    soil.clear()
    assert.equal(soil.feel(1, 0), null)
})
test('a heavier car has no stronger engine: the same torque, less push for its weight', () =>
{
    const make = (mass) => { const train = new Drivetrain(); train.set({ foot: 1, ratio: 18, way: 1, isCoupled: true, isRunning: true, pull: 0.4, mass, engine: 2.4 }); return train.gear }
    const [ light, heavy ] = [ make(2.4), make(3.2) ]
    assert.equal(light.most, heavy.most)
    assert.equal(light.drag, heavy.drag)
    assert.ok(Math.abs(light.most * light.lever / (heavy.most * heavy.lever) - 3.2 / 2.4) < 1e-9)
    for(const name in CARS)
        assert.equal(CARS[name].engine, CARS[name].mass, name)
})
test('soil: two friends end with the same ground, in whatever order they roll and hear', async () =>
{
    const fc = await import('fast-check'), { BYTES, Soil } = await import('../sources/data/soil.js')
    const cell = fc.integer({ min: 0, max: 3 }), step = fc.record({ who: fc.integer({ min: 0, max: 1 }), cell, slip: fc.double({ min: 0, max: 1, noNaN: true }), rain: fc.constantFrom(0, 0.5, 1), count: fc.integer({ min: 1, max: 40 }), isSent: fc.boolean() })
    fc.assert(fc.property(fc.array(step, { maxLength: 24 }), (steps) =>
    {
        const soils = [ new Soil(), new Soil() ], view = new DataView(new ArrayBuffer(BYTES))
        const send = (from, key, rain) => { soils[from].write(view, 0, key, rain); soils[1 - from].read(view, 0, key) }
        for(const { who, cell, slip, rain, count, isSent } of steps)
        {
            for(let i = 0; i < count; i++)
            {
                soils.forEach((soil) => { soil.time += 1 / 60 })
                soils[who].roll(cell, 1 / 60, { load: 1, slip, speed: 3, deep: 0.8, rain })
            }
            isSent && send(who, cell, rain)
        }
        for(let key = 0; key < 4; key++)
        {
            for(let i = 0; i < 2; i++)
                send(0, key, 0), send(1, key, 0)
            const [ a, b ] = soils.map(soil => soil.feel(key, 0))
            assert.equal(!a, !b)
            a && assert.ok(Math.abs(a.grip - b.grip) < 0.0015 && Math.abs(a.resist - b.resist) < 0.004, `${JSON.stringify([ a, b ])}`)
        }
    }), { numRuns: 500 })
})
test('any road: no gear goes up while the car rolls back, and N never drives', async () =>
{
    const fc = await import('fast-check')
    fc.assert(fc.property(fc.constantFrom(...Object.keys(CARS)), fc.constantFrom('N', 'L-', 'L', 'L+'), fc.integer({ min: - 30, max: 30 }), fc.double({ min: 0, max: 1, noNaN: true }), fc.constantFrom(30, 60, 120), fc.constantFrom(0.42, 0.9), (name, gear, slope, foot, rate, grip) =>
    {
        let last = 0
        const car = ride(name, gear, { slope, rate, grip }).go(2, { foot }, (car) => { assert.ok(!(car.kmh < - 0.1 && car.box.gear > last)); last = car.box.gear })
        assert.ok(Number.isFinite(car.kmh))
        gear === 'N' && assert.ok(Math.abs(car.kmh - ride(name, gear, { slope, rate, grip }).go(2, { foot: 0 }).kmh) < 0.05, `${name} ${slope} ${foot}`)
    }), { numRuns: 250 })
})
