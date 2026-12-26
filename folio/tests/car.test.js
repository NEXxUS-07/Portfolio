import test from 'node:test'
import assert from 'node:assert/strict'
import { Gearbox } from '../sources/Game/World/Gearbox.js'
import { Pedals } from '../sources/Game/World/Pedals.js'
import { Slope } from '../sources/Game/World/Slope.js'
import { CARS, VEHICLES } from '../sources/data/cars.js'

const RATES = [ 30, 60, 120 ]

// The box of a real car, on a stand: speed, wheels and pedals are given by hand
const make = (car = 'ridge', gear = 'A', hold = true) =>
{
    const vehicle = { forwardSpeed: 0, handbrake: false, wheels: { inContactCount: 4 } }, player = { braking: 0 }
    const trail = { gear, assists: { hold }, feel: { wild: { gear() {} } }, game: { physicalVehicle: vehicle, player } }
    const box = new Gearbox(trail), settings = { ...VEHICLES.truck, ...CARS[car] }
    const step = (delta, { gas = 0, brake = 0, slope = 0, support = 1, wheels = 4, wheel = 0, isRunning = true } = {}) =>
    {
        player.braking = brake
        vehicle.wheels.inContactCount = wheels
        box.update(delta, { gas, wheel, load: 0.02, settings, slope, support, isRunning })
    }
    return { box, trail, vehicle, player, step }
}

/** 1. The brake ends the push at once */
for(const rate of RATES)
    for(const gear of [ 'A', 'R', 'L-' ])
        test(`full gas to full brake in ${gear}, ${rate} Hz: no push in the first step`, () =>
        {
            const { box, step } = make('ridge', gear), pedals = new Pedals(), way = gear === 'R' ? - 1 : 1
            pedals.gas = way
            const gas = pedals.update(1 / rate, { gas: way, brake: 1 })
            step(1 / rate, { gas, brake: 1 })
            assert.equal(gas, 0)
            assert.equal(box.goal, 0)
            // Released without gas: nothing that was kept comes back
            assert.equal(pedals.update(1 / rate, { gas: 0, brake: 0 }), 0)
        })
test('a finger that hardly lies on the brake takes no gas away', () =>
{
    const pedals = new Pedals()
    for(let i = 0; i < 60; i++)
        pedals.update(1 / 60, { gas: 1, brake: 0.03 })
    assert.equal(pedals.gas, 1)
    assert.equal(pedals.brake, 0)
})
test('the gas comes and goes softly without the brake', () =>
{
    const pedals = new Pedals()
    assert.ok(pedals.update(1 / 60, { gas: 1, brake: 0 }) < 0.1)
    pedals.gas = 1
    const less = pedals.update(1 / 60, { gas: 0, brake: 0 })
    assert.ok(less > 0.8 && less < 0.95)
})
test('the engine still holds the car back while it brakes', () =>
{
    const { box, vehicle, step } = make('ridge', 'L-')
    vehicle.forwardSpeed = 1.5
    step(1 / 60, { brake: 1, wheel: 1.5 })
    assert.ok(box.isCoupled && box.back > 0.1)
})

/** 2. The slope of the last place is forgotten */
for(const rate of RATES)
{
    test(`another place: the first good sample counts, ${rate} Hz`, () =>
    {
        const slope = new Slope()
        for(let i = 0; i < rate; i++)
            slope.update(1 / rate, { pitch: 0, support: 1, wheels: 4, measured: 0 })
        slope.reset()
        slope.update(1 / rate, { pitch: 0.2588, support: 0, wheels: 0 })
        assert.equal(slope.update(1 / rate, { pitch: 0.2588, support: 1, wheels: 4, measured: 0.2588 }), 0.2588)
    })
    test(`level, then 15 degrees under all wheels: known within 0.05 s, ${rate} Hz`, () =>
    {
        const slope = new Slope()
        slope.update(1 / rate, { pitch: 0, support: 1, wheels: 4, measured: 0 })
        let time = 0
        while(slope.update(1 / rate, { pitch: 0.2588, support: 1, wheels: 4, measured: 0.2588 }) <= 0.165 && time < 1)
            time += 1 / rate
        assert.ok(time <= 0.05, `${time}`)
    })
}
test('level, then the body at 15 degrees and no wheel on the ground: the old slope is not used', () =>
{
    const slope = new Slope()
    slope.update(1 / 60, { pitch: 0, support: 1, wheels: 4, measured: 0 })
    assert.ok(slope.update(1 / 60, { pitch: 0.2588, support: 0, wheels: 0 }) > 0.165)
})
test('one stone under a wheel does not open and close the brake', () =>
{
    const { box, step } = make(), slope = new Slope()
    let changes = 0, was = null
    for(let i = 0; i < 360; i++)
    {
        const isUp = i % 40 < 20
        step(1 / 60, { slope: slope.update(1 / 60, { pitch: isUp ? 0.17 : 0.09, support: isUp ? 0.7 : 1, wheels: isUp ? 2 : 4, measured: isUp ? 0.17 : 0.09 }) })
        if(i > 120 && was !== null && box.isHeld !== was)
            changes++
        was = box.isHeld
    }
    assert.equal(changes, 0)
    assert.equal(box.isHeld, true)
})

/** 3. The automatic brake needs wheels on the ground */
test('after a reset it is open until the wheels carry the car', () =>
{
    const { box, step } = make()
    assert.equal(box.isHeld, false)
    step(1 / 60, { wheels: 0, support: 0 })
    assert.equal(box.isHeld, false)
    step(1 / 60, { wheels: 4, support: 0.1 })
    assert.equal(box.isHeld, false)
    step(1 / 60)
    assert.equal(box.isHeld, true)
})
test('in the air it opens, and the landing does not close it by itself', () =>
{
    const { box, vehicle, step } = make()
    step(1 / 60)
    step(1 / 60, { wheels: 0, support: 0 })
    assert.equal(box.isHeld, false)
    vehicle.forwardSpeed = 1.6
    step(1 / 60)
    assert.equal(box.isHeld, false)
})
test('neutral and a steep hill open it, a stalled engine does not', () =>
{
    const { box, trail, step } = make()
    step(1 / 60)
    step(1 / 60, { isRunning: false })
    assert.equal(box.isHeld, true)
    step(1 / 60, { slope: 0.2 })
    assert.equal(box.isHeld, false)
    const other = make()
    other.step(1 / 60)
    other.trail.gear = 'N'
    other.step(1 / 60)
    assert.equal(other.box.isHeld, false)
})
for(const [ degrees, holds ] of [ [ 0, true ], [ 5, true ], [ 8, true ], [ 10, false ], [ 15, false ] ])
    for(const way of [ 1, - 1 ])
        test(`${degrees} degrees ${way > 0 ? 'up' : 'down'}: ${holds ? 'holds' : 'rolls'}`, () =>
        {
            const { box, step } = make(), slope = new Slope(), value = Math.sin(degrees * Math.PI / 180) * way * (degrees === 8 ? 0.99 : 1)
            for(let i = 0; i < 120; i++)
                step(1 / 60, { slope: slope.update(1 / 60, { pitch: value, support: 1, wheels: 4, measured: value }) })
            assert.equal(box.isHeld, holds)
        })
