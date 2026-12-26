import test from 'node:test'
import assert from 'node:assert/strict'
import { KEEP, Places } from '../sources/data/places.js'

test('a heavy map starts with the sharpness it ended with, the island keeps its own', () =>
{
    const places = new Places()
    assert.equal(places.go('redrock', 0.66, 0), 0.66)
    places.learn(0.51, 10)
    assert.equal(places.go(null, 0.51, 20), 0.66)
    assert.equal(places.go('peak', 0.66, 30), 0.66)
    assert.equal(places.go('redrock', 0.66, 40), 0.51)
    assert.equal(places.go('redrock', 0.51, 41), 0.51)
    const next = new Places(JSON.parse(JSON.stringify(places.known)))
    assert.equal(next.go('redrock', 0.66, 50), 0.51)
    assert.equal(new Places(places.known).go('redrock', 0.66, 10 + KEEP), 0.66)
})

test('what was saved wrongly is left out, and nothing is learned on the island', () =>
{
    const places = new Places({ peak: { scale: 9, date: 1 }, safari: null, amazon: { scale: 'x' }, redrock: { scale: 0.5, date: 1 } })
    assert.deepEqual(Object.keys(places.known), [ 'redrock' ])
    places.learn(0.45, 5)
    assert.deepEqual(Object.keys(places.known), [ 'redrock' ])
    assert.deepEqual(new Places(null).known, {})
})
