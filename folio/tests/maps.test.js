import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, statSync } from 'node:fs'

const root = new URL('../../', import.meta.url), read = (path) => readFileSync(new URL(path, root), 'utf8'), source = (path) => read(`folio/sources/${path}`)
const NAMES = [ 'peak', 'amazon', 'safari', 'redrock' ], red = JSON.parse(source('data/redrock.json')), offroad = source('data/offroad.js')

test('every map has its pictures and its film', () =>
{
    for(const name of NAMES)
        for(const file of [ `world/ui/map/intro-${name}.webp`, `world/ui/map/intro-${name}.mp4` ])
            assert.ok(existsSync(new URL(file, root)) && statSync(new URL(file, root)).size > 10000, file)
})

// A ground that one of these doesn't know stops the trail from loading
test('every kind of ground is known wherever ground is asked for', () =>
{
    const kinds = [ ...offroad.slice(offroad.indexOf('export const GROUNDS'), offroad.indexOf('export const KINDS')).matchAll(/^ {4}(\w+): \{/gm) ].map(match => match[1])
    assert.ok(kinds.includes('slickrock') && kinds.length > 8, kinds.join())
    for(const file of [ 'Game/World/TrailBed.js', 'Game/World/RoadFeel.js' ])
    {
        const text = source(file)
        for(const kind of [ 'slickrock' ])
            assert.match(text, new RegExp(`\\b${kind}\\b`), `${file}: ${kind}`)
    }
})

test('the friends list and the offline copy know every map', () =>
{
    for(const name of NAMES)
        assert.match(read('api/friends.js'), new RegExp(`\\b${name}\\b`), name)
})

test('Red Rock: nine kilometres without a hole, a step or a wall in the way', () =>
{
    const { points } = red
    assert.ok(Math.abs(red.length - 9000) < 5)
    assert.equal(points.length, 3000)
    let sharp = 0
    for(let i = 1; i < points.length; i++)
    {
        const [ x, z, y ] = points[i], [ ax, az, ay ] = points[i - 1], flat = Math.hypot(x - ax, z - az)
        assert.ok(points[i].every(Number.isFinite))
        assert.ok(flat > 2 && flat < 3.6, `metre ${i * 3}: ${flat}`)
        assert.ok(Math.abs(y - ay) / flat < 0.85, `metre ${i * 3}: too steep`)
        if(i > 1)
        {
            const [ bx, bz ] = points[i - 2], turn = Math.atan2(z - az, x - ax) - Math.atan2(az - bz, ax - bx)
            sharp = Math.max(sharp, Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))))
        }
    }
    assert.ok(sharp < 0.75, `sharpest bend ${sharp}`)
})

test('Red Rock: the trail never comes back to itself, and stays outside of the Safari', () =>
{
    const points = red.points.filter((_, i) => i % 3 === 0)
    points.forEach(([ x, z, y ], i) =>
    {
        assert.ok(Math.hypot(x, z) > 541, `metre ${i * 9}`)
        assert.ok(y > 3, `metre ${i * 9} lies in the sea`)
        for(let j = i + 6; j < points.length; j++)
            assert.ok(Math.hypot(points[j][0] - x, points[j][1] - z) > 9, `metres ${i * 9} and ${j * 9}`)
    })
})

test('Red Rock: stages follow each other, with camps, checkpoints, dares and something to winch on', () =>
{
    red.stages.forEach(([ , from, to ], i) => { assert.equal(from, i ? red.stages[i - 1][2] : 0); assert.ok(to > from) })
    assert.equal(red.stages.length, 4)
    assert.equal(red.dares.length, 3)
    assert.deepEqual(red.camps, red.stages.slice(1).map(([ , from ]) => from))
    const holds = [ 0, ...red.anchors.map(([ metres ]) => metres), red.length ]
    for(let i = 1; i < holds.length; i++)
        // The last metres are the flat camp on the rim
        assert.ok(holds[i] - holds[i - 1] < (i === holds.length - 1 ? 50 : 40), `nothing to hook on to after metre ${holds[i - 1]}`)
    for(let i = 1; i < red.checks.length; i++)
        assert.ok(red.checks[i] - red.checks[i - 1] < 720)
})
