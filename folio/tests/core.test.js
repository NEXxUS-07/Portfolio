import test from 'node:test'
import assert from 'node:assert/strict'
import { addHeat, getHeatStep } from '../sources/data/heat.js'
import { DETAILS, getGraphics, GRAPHICS, SHARPNESS } from '../sources/data/graphics.js'
import { Frames } from '../sources/data/frames.js'
import { getGround, makeGround, toHalf } from '../sources/data/ground.js'

test('a phone gives work up in small steps, and gets it back after a rest', () =>
{
    let heat = 0, step = 0
    const seen = []
    for(let second = 0; second < 900; second++)
    {
        heat = addHeat(heat, { ridden: 1 })
        const next = getHeatStep(heat, step)
        next.step === step || seen.push(second)
        step = next.step
    }
    assert.deepEqual(seen, [ 149, 329, 599 ])
    assert.ok(getHeatStep(heat, step).sharp >= 0.85)
    heat = addHeat(heat, { rested: 600 })
    assert.equal(getHeatStep(heat, step).step, 0)
})

test('the warmth does not go back and forth at the edge of a step', () =>
{
    assert.equal(getHeatStep(151, 0).step, 1)
    assert.equal(getHeatStep(140, 1).step, 1)
    assert.equal(getHeatStep(140, 0).step, 0)
    assert.equal(getHeatStep(80, 1).step, 0)
    assert.ok(addHeat(0, { ridden: 100, isCharging: true }) > addHeat(0, { ridden: 100 }))
})

test('every choice of graphics can be kept', () =>
{
    for(const name in GRAPHICS)
    {
        const { least, cap, most, tier } = getGraphics(name, { sharp: 0, detail: 3 })
        assert.ok(least >= 0 && least <= cap && cap <= 4, name)
        assert.ok(most === null || most >= 0.45 && most <= 1, name)
        assert.ok([ null, 0, 1 ].includes(tier), name)
    }
    assert.equal(getGraphics('custom', { sharp: 3, detail: 1 }).most, SHARPNESS[3])
    assert.equal(getGraphics('custom', { sharp: 3, detail: 1 }).least, DETAILS[1][1])
    assert.equal(getGraphics('from another version'), GRAPHICS.auto)
})

test('the numbers of the last images', () =>
{
    const frames = new Frames(200)
    for(let i = 0; i < 350; i++)
        frames.add(i % 100 === 99 ? 50 : 16, 4, 16.7)
    const { fps, average, low, worst, work } = frames.getNumbers()
    assert.equal(frames.filled, 200)
    assert.equal(worst, 50)
    assert.equal(low, 20)
    assert.equal(work, 4)
    assert.ok(average > 58 && average < 62 && fps > 58 && fps < 62)
    assert.equal(frames.dropped, 3 * 2)
    assert.equal(frames.last(5).length, 5)
})

const work = () =>
{
    const rows = 60, h = Float32Array.from({ length: rows * rows }, (_, i) => Math.sin(i % rows / 7) * 3 + Math.floor(i / rows) * 0.05)
    return { size: { rows, half: (rows - 1) * 0.75, step: 1.5 }, h, points: Array.from({ length: 20 }, (_, i) => [ i * 3 - 30, 0 ]), river: null, pools: [ [ 10, 20, 0, 5 ] ], parts: [ { from: 10, to: 20, soil: [ 0.9, 0 ] } ], dry: 0.12, isBare: false, base: null }
}

test('the ground of a map: all at once, or in steps', () =>
{
    const all = getGround(work()), steps = makeGround(work())
    let step = steps.next(), count = 0
    while(!step.done)
    {
        count++
        step = steps.next()
    }
    assert.ok(count >= 60)
    assert.deepEqual(step.value.soils, all.soils)
    assert.deepEqual(step.value.land, all.land)
    // On the trail, beside it, and in the water
    assert.ok(all.trail.away[30 * 60 + 30] < 1.2)
    assert.equal(all.trail.away[2 * 60 + 2], 9)
    assert.equal(Math.min(...all.river.away), 0)
    for(let i = 0; i < 3600; i += 97)
        assert.ok(Math.abs(Math.hypot(...all.normals.subarray(i * 3, i * 3 + 3)) - 32767) < 3)
})

test('half numbers', () =>
{
    const back = (half) => { const e = half >> 10 & 31, m = half & 1023; return (half & 0x8000 ? - 1 : 1) * (e ? 2 ** (e - 15) * (1 + m / 1024) : 2 ** - 14 * m / 1024) }
    for(const value of [ 0, 1, - 1, 0.5, 12.25, - 33.7, 1e-4, 0.00003, 65504, 1e9 ])
        assert.ok(Math.abs(back(toHalf(value)) - Math.max(- 65504, Math.min(65504, value))) <= Math.max(6e-8, Math.abs(value) / 1000), String(value))
})
