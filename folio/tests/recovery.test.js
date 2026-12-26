import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three/webgpu'
import { EQUIPMENT, getDrumSpeed, getLimit, KN, Line, SLACK, TYPES } from '../sources/Game/World/Recovery/Line.js'
import { Pull, BYTES } from '../sources/Game/World/Recovery/Pull.js'
import { ride } from './drivetrain.test.js'
import { CARS, VEHICLES } from '../sources/data/cars.js'
import { KMH } from '../sources/Game/World/Drivetrain.js'

const hook = (x, v = 0) => ({ position: [ x, 0, 0 ], velocity: [ v, 0, 0 ] })
const size = (line) => Math.hypot(...line.impulse)

test('a new rope is slack at every length that is allowed, and pulls nothing for five seconds', () =>
{
    for(const type of TYPES)
        for(const away of [ 2.5, 4, 5.2, 6.2, 10, 18, 19.7 ])
        {
            if(away > getLimit(type) + 1e-9)
                continue
            const line = new Line(type, away)
            assert.ok(line.length >= away + SLACK - 1e-9, `${type} ${away} ${line.length}`)
            for(let i = 0; i < 5 * 540; i++)
            {
                i % 9 === 0 && line.wind(1 / 60)
                line.step(1 / 540, hook(0), hook(away), 0.068, 1)
            }
            assert.equal(size(line), 0, `${type} ${away}`)
            assert.equal(line.reel, 0)
        }
    assert.ok(Math.abs(getLimit('rope') - 5.2) < 1e-9 && Math.abs(getLimit('strap') - 6.2) < 1e-9 && Math.abs(getLimit('winch') - 19.7) < 1e-9)
})
test('the drum: slower the more it pulls, still when the button is let go, and it holds', () =>
{
    let last = Infinity
    for(let kn = 0; kn < 60; kn += 0.5)
    {
        const speed = getDrumSpeed(kn)
        assert.ok(speed <= last && speed >= 0)
        last = speed
    }
    const run = (seconds, reel, away, line = new Line('winch', away)) =>
    {
        line.reel = reel
        for(let i = 0; i < seconds * 540; i++)
        {
            i % 9 === 0 && line.wind(1 / 60)
            line.step(1 / 540, hook(0), hook(away), 0, 1)
        }
        return line
    }
    const line = run(3, 1, 10), { length } = line
    assert.ok(line.tension * KN > 5, `${line.tension * KN}`)
    run(2, 0, 10, line)
    assert.equal(line.length, length)
    assert.ok(line.tension > 0)
    // A car that drives away from a drum that holds still feels it
    assert.ok(line.step(1 / 540, hook(0), hook(10.1, 0.2), 0, 1) > 0)
})
test('two cars: what one gets the other one gives, and the winch does not decide who moves', () =>
{
    for(const [ gripA, gripB ] of [ [ 0.9, 0.2 ], [ 0.2, 0.9 ] ])
    {
        const line = new Line('winch', 10), a = { x: 0, v: 0, m: 2.4, grip: gripA }, b = { x: 10, v: 0, m: 2.7, grip: gripB }, h = 1 / 540
        line.reel = 1
        for(let i = 0; i < 20 * 540; i++)
        {
            i % 9 === 0 && line.wind(1 / 120)
            line.step(h, hook(a.x, a.v), hook(b.x, b.v), 0, 1)
            for(const [ car, way ] of [ [ a, 1 ], [ b, - 1 ] ])
            {
                car.v += way * line.force[0] / car.m * h
                const stop = car.grip * 9.81 * h
                car.v = Math.abs(car.v) < stop ? 0 : car.v - Math.sign(car.v) * stop
                car.x += car.v * h
            }
        }
        const [ mine, theirs ] = [ a.x, 10 - b.x ]
        assert.ok(gripA > gripB ? theirs > 1 && mine < 0.05 : mine > 1 && theirs < 0.05, `${mine} ${theirs}`)
    }
})

// Two devices with one rope, and a network between them
const pair = ({ away = 10, trip = 0, loss = 0, type = 'winch' } = {}) =>
{
    const cars = [ 0, 1 ].map(i => ({ mass: 2.5, middle: new THREE.Vector3(i * away, 0, 0), speed: new THREE.Vector3(), turning: new THREE.Vector3(), given: 0, vehicle: { quaternion: new THREE.Quaternion(), position: new THREE.Vector3(i * away, 0, 0), forward: new THREE.Vector3(1, 0, 0) }, game: { player: { accelerating: 0 } } }))
    const pulls = cars.map((car, i) =>
    {
        car.addImpulse = (x) => { car.given += x; car.most = Math.max(car.most ?? 0, Math.abs(x)) }
        return new Pull({ key: 7, line: new Line(type, away), local: new THREE.Vector3(), isOwner: i === 0, other: { mass: 2.5 } })
    })
    const mail = [], world = { cars, pulls, mail, time: 1000, isCut: false, cut: null, random: 1 }
    const chance = () => (world.random = world.random * 16807 % 2147483647) / 2147483647
    world.go = (seconds) =>
    {
        for(let i = 0; i < seconds * 60; i++)
        {
            world.time += 1000 / 60
            for(let k = 0; k < 2; k++)
            {
                cars[k].vehicle.position.copy(cars[k].middle)
                pulls[k].begin(cars[k])
                for(let n = 0; n < 9; n++)
                    pulls[k].step(1 / 270, cars[k])
                pulls[k].isOwner && pulls[k].line.wind(1 / 60)
                pulls[k].update(1 / 60)
                if(i % 2 === 0 && !world.isCut && world.cut !== k && chance() >= loss)
                    mail.push({ to: 1 - k, at: world.time + trip / 2, data: pulls[k].write(new DataView(new ArrayBuffer(BYTES)), Math.round(world.time), 0).slice(0) })
            }
            for(const item of mail.splice(0).filter(item => item.at <= world.time || !mail.push(item)))
                pulls[item.to].read(new DataView(item.data), world.time)
        }
        return world
    }
    return world
}
test('over the network: a connection alone moves nobody, a pull is the same for both, and nothing is given later at once', () =>
{
    for(const [ trip, loss ] of [ [ 0, 0 ], [ 100, 0.02 ], [ 250, 0.02 ] ])
    {
        const world = pair({ trip, loss }).go(5), { cars, pulls } = world
        assert.ok(cars.every(({ given }) => given === 0), `${trip} ${cars.map(car => car.given)}`)
        pulls[0].line.reel = 1
        world.go(3)
        pulls[0].line.reel = 0
        pulls[0].line.length = 30
        world.go(3)
        assert.ok(cars[0].given > 1 && Math.abs(cars[0].given + cars[1].given) < 0.2 + cars[0].given * 0.02, `${trip} ${cars.map(car => car.given)}`)
        // One of the two hears nothing for two seconds. What it missed is not given in one blow
        pulls[0].line.length = 9.9
        world.cut = 0
        world.go(2)
        cars[1].most = 0
        world.cut = null
        world.go(1)
        assert.ok(cars[1].most < 1.2, `${trip} blow ${cars[1].most}`)
    }
})

const RANGE = [ 'L-', 'L', 'L+' ]
for(const name in CARS)
{
    test(`${name}: the lever does not change the engine`, () =>
    {
        const torque = RANGE.map((gear) =>
        {
            const { box, train } = ride(name, gear)
            box.update(1 / 60, { gas: 1, wheel: 0, load: 0.025, settings: { ...VEHICLES.truck, ...CARS[name] }, slope: 0, support: 1, isFree: true, mass: CARS[name].mass, share: 0 })
            train.rpm = 1700
            train.step(1 / 540, 0)
            return train.torque
        })
        assert.ok(Math.max(...torque) / Math.min(...torque) < 1.01, `${torque}`)
    })
    test(`${name}: rolls back in the first gear, and never changes up on the way`, () =>
    {
        for(const gear of RANGE)
            for(const slope of [ 0, 6, 12 ])
                for(const rate of [ 30, 60, 120 ])
                    for(const hold of [ false, true ])
                    {
                        const car = ride(name, gear, { slope, rate, hold }).go(8, {}, (car) => { assert.ok(!(car.kmh < - 0.5 && car.box.gear > 0), `${gear} ${slope} ${rate} ${car.box.gear}`) })
                        assert.ok(car.kmh > - 26, `${gear} ${slope} ${rate} ${car.kmh}`)
                    }
    })
    test(`${name}: a light foot walks, a heavy one goes, without a jump`, () =>
    {
        for(const gear of RANGE)
        {
            const speeds = [ 0, 0.02, 0.05, 0.1, 0.15, 0.2, 0.35, 0.6, 1 ].map(foot => ride(name, gear).go(8, { foot }).kmh)
            assert.ok(speeds[0] > 1.2 && speeds[0] < 3.2, `${gear} ${speeds}`)
            assert.ok(speeds[3] > 2 && speeds[3] < 5.2, `${gear} ${speeds}`)
            speeds.forEach((speed, i) => { i && assert.ok(speed > speeds[i - 1] - 0.15, `${gear} ${speeds}`) })
        }
        // More gears, more speed
        const full = RANGE.map(gear => ride(name, gear).go(12, { foot: 1 }).kmh)
        assert.ok(full[0] < full[1] && full[1] < full[2], `${full}`)
    })
}
test('shafts that are no numbers any more come back to rest', () =>
{
    const { train } = ride('ridge', 'L').go(1, { foot: 0.5 })
    for(const name of [ 'rpm', 'fluid', 'coolant', 'boost' ])
    {
        train[name] = NaN
        assert.equal(train.check(), false)
        assert.ok([ train.rpm, train.fluid, train.coolant, train.boost, train.force ].every(Number.isFinite))
        assert.equal(train.check(), true)
    }
})
if(process.env.SHOW)
    for(const name in CARS)
        for(const gear of RANGE)
            console.log(name.padEnd(7), gear.padEnd(3), [ 0, 0.05, 0.1, 0.2, 0.35, 0.6, 1 ].map(foot => ride(name, gear).go(8, { foot }).kmh.toFixed(2)).join('  '), '| up 12:', ride(name, gear, { slope: 12 }).go(8).kmh.toFixed(1), '| full up 28, 34:', [ 28, 34 ].map(slope => ride(name, gear, { slope }).go(6, { foot: 1 }).kmh.toFixed(1)).join(' '))
void KMH
void EQUIPMENT
