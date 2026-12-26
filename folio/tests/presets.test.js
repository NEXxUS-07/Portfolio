import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { CARS } from '../sources/data/cars.js'
import { check, getDefault, LIMITS } from '../sources/data/limits.js'
import { getSheet } from '../scripts/cars.mjs'

const NAMES = Object.keys(CARS), sheet = getSheet(), built = structuredClone(CARS)
const { lockCars } = await import('../sources/data/presets.js')

test('admin/cars.json is made from the limits and the cars of the game', () =>
{
    assert.deepEqual(JSON.parse(readFileSync(new URL('../../admin/cars.json', import.meta.url), 'utf8')), JSON.parse(JSON.stringify(sheet)))
})

test('every car is inside of its own limits as it was built', () =>
{
    for(const name of NAMES)
    {
        const own = Object.fromEntries(Object.keys(LIMITS).map(key => [ key, getDefault(name, key) ]))
        assert.deepEqual(check(name, own), { values: own, wrong: [] }, name)
    }
})

test('nothing published: the cars are exactly as they were built', () =>
{
    assert.deepEqual(lockCars(null), [])
    assert.deepEqual(CARS, built)
})

test('a good value is used, only for that car', () =>
{
    assert.deepEqual(lockCars({ ridge: { grip: 1.1, thirst: 0.8 } }), [])
    assert.equal(CARS.ridge.grip, 1.1)
    assert.equal(CARS.ridge.thirst, 0.8)
    assert.deepEqual(CARS.s70, built.s70)
    lockCars(null)
    assert.deepEqual(CARS.ridge, built.ridge)
})

for(const bad of [ NaN, Infinity, - 1, 0, 99, '1', null, {}, [], true ])
    test(`a value like ${JSON.stringify(bad) ?? bad} never reaches a car`, () =>
    {
        for(const key of Object.keys(LIMITS))
            assert.deepEqual(lockCars({ s79: { [key]: bad } }), [ `s79.${key}` ])
        assert.deepEqual(CARS, built)
    })

test('gears that do not go together turn the whole car back', () =>
{
    assert.deepEqual(lockCars({ runner: { topHigh: 0.7, topLow: 0.55, grip: 1.1 } }), [ 'runner.gears' ])
    assert.deepEqual(CARS, built)
})

test('nonsense instead of cars changes nothing', () =>
{
    for(const given of [ undefined, 5, 'ridge', [], { ridge: 7 }, { ridge: null }, { other: { grip: 1 } }, JSON.parse('{"__proto__":{"grip":9},"ridge":{"__proto__":{"grip":9}}}') ])
        lockCars(given)
    assert.deepEqual(CARS, built)
    assert.equal({}.grip, undefined)
})

test('a locked car cannot be changed', () =>
{
    assert.throws(() => { 'use strict'; CARS.ridge.grip = 5 }, TypeError)
    assert.throws(() => { 'use strict'; CARS.ridge.place[0] = 5 }, TypeError)
})

// The server says no to the same things. Its storage is a small stand in
test('the server takes good cars and turns down bad ones', async () =>
{
    Object.assign(process.env, { PORTFOLIO_ADMIN_PASSWORD: 'x'.repeat(24), KV_REST_API_URL: 'https://redis.test', KV_REST_API_TOKEN: 'test' })
    const real = globalThis.fetch
    globalThis.fetch = async () => Response.json({ result: 1 })
    try
    {
        const studio = createRequire(import.meta.url)('../../api/studio.js'), content = { projects: [ { title: 'One', image: 'assets/a.webp' } ], skills: [], experience: [], awards: [], resume: 'assets/a.pdf' }
        const publish = async (cars) =>
        {
            let status = 0, answer = null
            const res = { setHeader() {}, status(n) { status = n; return this }, json(data) { answer = data }, send() {} }
            await studio({ method: 'POST', query: { op: 'publish' }, headers: { host: 'a.test', origin: 'https://a.test', 'x-studio': '1', 'content-type': 'application/json', cookie: '__Host-studio=00000000-0000-4000-8000-000000000000' }, body: { revision: '', content: { ...content, cars } } }, res)
            return [ status, answer?.error ?? '' ]
        }
        const [ status, error ] = await publish(undefined)
        assert.equal(status, 200, error)
        assert.equal((await publish({ ridge: { grip: 1.1 } }))[0], 200)
        for(const cars of [ [], null, { ridge: { grip: 9 } }, { ridge: { place: 1 } }, { other: {} }, { ridge: { grip: '1' } }, { runner: { topHigh: 0.7, topLow: 0.55 } } ])
            assert.match((await publish(cars))[1], /cars/, JSON.stringify(cars))
    }
    finally { globalThis.fetch = real }
})

test('four cars that differ where it is felt: balance, height, springs and bars', () =>
{
    for(const key of [ 'front', 'tall', 'damp', 'mass' ])
        assert.equal(new Set(NAMES.map(name => built[name][key])).size, 4, key)
    for(const name of NAMES)
    {
        const { front, sag, sway, spring = 1, tall } = built[name]
        assert.ok(front > 0.4 && front < 0.6, name)
        for(const end of [ 0, 1 ])
        {
            // Softer than this it lies on the rubber where it stands, harder and it hops
            assert.ok(sag[end] / spring > 0.18 && sag[end] / spring < 0.38, `${name}: sag`)
            assert.ok(sway[end] > 0.04 && sway[end] < 0.45, `${name}: sway`)
        }
        assert.ok(tall >= LIMITS.tall.least && tall <= LIMITS.tall.most, name)
    }
    const twist = (name) => built[name].sag[0] / (built[name].spring ?? 1) - built[name].sway[0] * 0.3
    assert.ok(twist('ridge') > twist('s79') && twist('s79') > twist('runner'), 'the crawler folds the furthest, the runner the least')
})
