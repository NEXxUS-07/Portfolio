import test from 'node:test'
import assert from 'node:assert/strict'
import { getForce, press, release, warm } from '../sources/data/brakes.js'

for(const rate of [ 30, 60, 120 ])
    test(`the pressure builds up the same at ${rate} Hz and is gone at once`, () =>
    {
        let pedal = 0
        for(let i = 0; i < rate / 10; i++)
            pedal = press(pedal, 1, 1 / rate)
        assert.ok(Math.abs(pedal - 0.811) < 0.01, `${pedal}`)
        assert.equal(press(pedal, 0, 1 / rate), 0)
    })

test('a locked wheel is let go, a turning one and a standing car are not', () =>
{
    let ease = 1
    for(let i = 0; i < 12; i++)
        ease = release(ease, { spin: 0, speed: 6, pedal: 1, time: 1 / 60 })
    assert.equal(ease, 0.35)
    for(let i = 0; i < 12; i++)
        ease = release(ease, { spin: 5.5, speed: 6, pedal: 1, time: 1 / 60 })
    assert.equal(ease, 1)
    assert.equal(release(1, { spin: 0, speed: 0.4, pedal: 1, time: 1 / 60 }), 1)
})

test('one stop costs nothing, a long descent does, and rest brings it back', () =>
{
    assert.equal(getForce(warm(0, 7, 0.5)), 1)
    let hot = 0
    for(let i = 0; i < 40 * 60; i++)
        hot = warm(hot, 3.8 / 60, 1 / 60)
    assert.ok(getForce(hot) < 0.85 && getForce(hot) >= 0.62, `${hot}`)
    for(let i = 0; i < 40 * 60; i++)
        hot = warm(hot, 0, 1 / 60)
    assert.equal(getForce(hot), 1)
})

test('wet brakes bite less until they are warm', () =>
{
    assert.ok(Math.abs(getForce(0, 1) - 0.8) < 1e-9)
    assert.equal(getForce(1, 1), 1)
})
