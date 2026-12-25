import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { World } from './World.js'
import { withTint } from './Worlds.js'
import { box, tube, ball, part } from '../World/Props.js'
import { EDGE } from '../Canyon/course.js'
import { Run } from '../Canyon/Run.js'

const LENGTH = 24000                // Of the ground. Nobody gets that far
const CHUNK = 26, CHUNKS = 9        // Pieces of the walls
const TILE = 8, TILES = 30
const DEEP = 9                      // Down to the fire
const MOST = { rock: 40, crate: 30, cactus: 26, pillar: 44, log: 9, boulder: 7 }

const rock = (r, ...rest) => part(new THREE.DodecahedronGeometry(r, 0), ...rest)

// Times of the day along the road
const PLACES = [
    { from: 0, title: 'Red canyon', progress: 0.07, lamp: 0 },
    { from: 900, title: 'Sunset', progress: 0.24, lamp: 0.15 },
    { from: 1900, title: 'Night', progress: 0.45, lamp: 0.42 },
    { from: 3000, title: 'First light', progress: 0.8, lamp: 0.1 },
    { from: 4200, title: 'New day', progress: 0.95, lamp: 0 }
]

/**
 * A road without an end. A few pieces that move ahead of the rider all the time: one draw call for each kind.
 * The rules are in Canyon/Run.js
 */
export default class Canyon extends World
{
    static PLACES = PLACES

    constructor(worlds, item)
    {
        super(worlds, item, [ 0, 0, 3300 ], { spawn: [ 0, 0, 0 ], fog: { near: 52, far: 178 }, progress: PLACES[0].progress, lamp: 0 })
        this.dummy = new THREE.Object3D()
        this.matrix = new THREE.Matrix4()
    }

    async build()
    {
        this.collide([ [ LENGTH / 2 - 60, - 2, 0, LENGTH, 2, 60 ] ], 'floor', 0.6)
        this.floor = [ ...this.game.objects.list.values() ].at(- 1).physical.colliders[0]

        this.setRoad()
        this.setWalls()
        this.setThings()
        this.run = new Run(this)
        this.run.prepare()
    }

    // Many of one shape
    addMany(pieces, count, { castShadow = true, material = this.material } = {})
    {
        const geometry = Array.isArray(pieces) ? withTint(mergeGeometries(pieces)) : pieces
        const mesh = new THREE.InstancedMesh(geometry, material, count)
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
        mesh.castShadow = castShadow
        mesh.receiveShadow = true
        mesh.frustumCulled = false
        mesh.count = 1
        this.dummy.scale.setScalar(0.0001)
        this.dummy.updateMatrix()
        for(let i = 0; i < count; i++)
            mesh.setMatrixAt(i, this.dummy.matrix)
        this.dummy.scale.setScalar(1)
        this.group.add(mesh)
        return mesh
    }

    setRoad()
    {
        // One metre long, made longer between two gaps
        const wide = EDGE * 2
        this.road = this.addMany([
            box(1, 0.5, wide + 1.2, '#f59d55', [ 0.5, - 0.25, 0 ]),
            box(1, 2.4, wide + 0.6, '#c9693c', [ 0.5, - 1.7, 0 ]),
            box(1, 3, wide - 0.2, '#a88ade', [ 0.5, - 4.4, 0 ]),
            box(1, 4, wide - 1.2, '#7a5cb8', [ 0.5, - 7.9, 0 ])
        ], 12, { castShadow: false })
        // Lines and stones on it, only where there is ground
        const trim = [ - 3, - 1, 1, 3 ].map(k => box(2.6, 0.02, 0.12, '#ffbf85', [ TILE / 2, 0.012, k * 1.05 ]))
        for(const side of [ - 1, 1 ])
        {
            trim.push(box(TILE, 0.12, 0.3, '#e18a47', [ TILE / 2, 0.05, side * (EDGE + 0.32) ]))
            for(let i = 0; i < 3; i++)
                trim.push(rock(0.2 + (i * 0.37 % 1) * 0.22, i % 2 ? '#c3aef2' : '#e08a55', [ 1.2 + i * 2.7, 0.08, side * (EDGE + 0.42 + i % 2 * 0.2) ], [ i, i * 2 + side, 0 ]))
        }
        this.trim = this.addMany(trim, TILES, { castShadow: false })
        // A bright line warns before the edge
        this.edges = this.addMany([ box(0.5, 0.06, wide + 1.2, '#fff0d8', [ - 0.25, 0.02, 0 ]), ...[ 0, 1, 2, 3, 4, 5, 6 ].map(i => box(0.52, 0.065, 0.85, '#e8431a', [ - 0.25, 0.022, (i - 3) * 1.7 ])) ], 16, { castShadow: false })
        this.fire = this.addLight([
            [ new THREE.BoxGeometry(420, 0.2, 60).translate(120, - DEEP, 0), [ 2.6, 0.55, 0.1 ] ],
            ...Array.from({ length: 40 }, (_, i) => [ new THREE.CylinderGeometry(1.2 + i % 4 * 0.6, 1.2 + i % 4 * 0.6, 0.1, 7).translate(- 60 + i * 9.7, - DEEP + 0.14, Math.sin(i * 7) * 6), i % 2 ? [ 3.4, 1.4, 0.25 ] : [ 1.5, 0.2, 0.06 ] ])
        ])
        this.fire.frustumCulled = false
    }

    setWalls()
    {
        const strata = [ '#c9693c', '#e08a55', '#a88ade', '#c3aef2' ]
        const build = (seed) =>
        {
            let value = seed
            const next = () => (value = (value * 9301 + 49297) % 233280) / 233280
            const pieces = []
            for(let x = 0; x < CHUNK; x += 4.4)
            {
                const width = 5 + next() * 1.4, away = EDGE + 2.6 + next() * 1.3
                let y = - DEEP - 1, deep = 5
                // Layers, each a bit farther back
                const layers = 4 + Math.floor(next() * 3)
                for(let i = 0; i < layers; i++)
                {
                    const high = i === 0 ? DEEP + 0.6 : 1.6 + next() * 2.2
                    pieces.push(box(width - i * 0.22, high, deep, strata[(i + Math.floor(seed)) % 4], [ x + 2.2, y + high / 2, away + deep / 2 + i * 0.42 + next() * 0.4 ], [ 0, (next() - 0.5) * 0.16, 0 ]))
                    y += high
                }
                if(next() < 0.5)
                    pieces.push(rock(0.8 + next() * 0.7, '#b795ee', [ x + next() * 3, 0.1, EDGE + 1.9 ], [ next() * 3, next() * 3, 0 ]))
                else if(next() < 0.7)
                    pieces.push(tube(0.22, 0.28, 2.2, 7, '#5f9a4c', [ x + 1, y + 1, away + 2.4 ]), ball(0.24, '#ff5a6a', [ x + 1, y + 2.2, away + 2.4 ]))
            }
            // The ground beside the road
            pieces.push(box(CHUNK, 0.5, 2.8, '#d97a45', [ CHUNK / 2, - 0.62, EDGE + 1.7 ]), box(CHUNK, DEEP, 2.2, '#8a63b8', [ CHUNK / 2, - 0.9 - DEEP / 2, EDGE + 2.2 ]))
            return pieces
        }
        this.walls = [ build(3), build(11) ].map(pieces => this.addMany(pieces, CHUNKS * 2, { castShadow: false }))
    }

    setThings()
    {
        const crates = [ [ - 0.35, 0.36, - 0.36, 0.1 ], [ 0.3, 0.36, 0.38, - 0.15 ], [ 0, 1, 0, 0.4 ] ].flatMap(([ x, y, z, turn ]) => [ box(0.7, 0.7, 0.7, '#e8431a', [ x, y, z ], [ 0, turn, 0 ]), box(0.74, 0.14, 0.74, '#ffd45e', [ x, y, z ], [ 0, turn, 0 ]) ])
        const pillar = [ tube(0.75, 1.05, 2.2, 7, '#a88ade', [ 0, 1.1, 0 ]), tube(0.62, 0.8, 2, 7, '#c3aef2', [ 0.05, 3.1, 0 ], [ 0, 0.4, 0 ]), tube(0.8, 0.66, 1.2, 7, '#a88ade', [ 0, 4.6, 0 ], [ 0, 0.8, 0 ]), rock(0.95, '#e08a55', [ 0, 5.6, 0 ], [ 0.3, 0.2, 0 ]), rock(0.4, '#7a5cb8', [ - 0.7, 0.2, 0.8 ]) ]
        const log = [ tube(0.36, 0.36, EDGE * 2 + 0.6, 9, '#a86f42', [ 0, 0.42, 0 ], [ Math.PI / 2, 0, 0 ]), ...[ - 4.2, - 1.4, 1.4, 4.2 ].map(z => tube(0.38, 0.38, 0.7, 9, '#fff0d8', [ 0, 0.42, z ], [ Math.PI / 2, 0, 0 ])), ...[ - 1, 1 ].map(side => box(0.9, 1.1, 0.5, '#7a4a2a', [ 0, 0.4, side * (EDGE + 0.1) ])) ]
        const cactus = [ tube(0.3, 0.36, 2.4, 8, '#5f9a4c', [ 0, 1.2, 0 ]), ball(0.3, '#5f9a4c', [ 0, 2.4, 0 ]), ball(0.17, '#ff5a6a', [ 0.05, 2.7, 0 ]), ...[ - 1, 1 ].flatMap(s => [ tube(0.15, 0.15, 0.55, 7, '#6fb058', [ 0, 1.15 + s * 0.2, s * 0.5 ], [ Math.PI / 2, 0, 0 ]), tube(0.17, 0.17, 0.75, 7, '#6fb058', [ 0, 1.5 + s * 0.2, s * 0.75 ]), ball(0.17, '#6fb058', [ 0, 1.88 + s * 0.2, s * 0.75 ]) ]) ]
        const boulder = [ part(new THREE.IcosahedronGeometry(1.1, 0), '#8a63b8'), ...[ [ 0.9, 0.4, 0.2 ], [ - 0.6, - 0.7, 0.4 ], [ 0, 0.5, - 0.9 ], [ - 0.4, 0.8, 0.5 ] ].map(p => rock(0.42, '#b795ee', p)) ]
        this.things = {
            rock: this.addMany([ rock(0.95, '#c3aef2', [ 0, 0.4, 0 ], [ 0.4, 0.3, 0 ], [ 1, 0.85, 1 ]), rock(0.45, '#9f86d8', [ 0.7, 0.2, 0.45 ], [ 1, 0, 0.5 ]) ], MOST.rock),
            crate: this.addMany(crates, MOST.crate),
            cactus: this.addMany(cactus, MOST.cactus),
            pillar: this.addMany(pillar, MOST.pillar),
            log: this.addMany(log, MOST.log),
            boulder: this.addMany(boulder, MOST.boulder)
        }
        this.coins = this.addMany([ tube(0.44, 0.44, 0.12, 12, '#ffb31c', [ 0, 0, 0 ], [ 0, 0, Math.PI / 2 ]), tube(0.28, 0.28, 0.16, 12, '#fff0a0', [ 0, 0, 0 ], [ 0, 0, Math.PI / 2 ]) ], 70, { castShadow: false })
        this.cans = this.addMany([ tube(0.34, 0.34, 0.95, 10, '#e8431a', [ 0, 0, 0 ]), tube(0.36, 0.36, 0.18, 10, '#fff0d8', [ 0, 0.05, 0 ]), tube(0.14, 0.3, 0.24, 8, '#8f1530', [ 0, 0.58, 0 ]), tube(0.1, 0.1, 0.2, 6, '#ffd45e', [ 0, 0.78, 0 ]) ], 4)
    }

    set(mesh, i, x, y, z, turn = 0, scale = 1, long = scale)
    {
        const { dummy } = this
        dummy.position.set(x, y, z)
        dummy.rotation.set(0, turn, 0)
        dummy.scale.set(long, scale, scale)
        dummy.updateMatrix()
        dummy.matrix.toArray(mesh.instanceMatrix.array, i * 16)
    }

    // Only what is used goes to the graphics card
    send(mesh, count)
    {
        mesh.count = Math.max(1, count)
        if(!count)
            this.set(mesh, 0, 0, - 60, 0, 0, 0.0001)
        const { instanceMatrix } = mesh
        instanceMatrix.clearUpdateRanges()
        instanceMatrix.addUpdateRange(0, mesh.count * 16)
        instanceMatrix.needsUpdate = true
    }

    // The walls and the road around a place. Only when a new piece is needed
    layRoad(metres, course, isForced)
    {
        const chunk = Math.floor((metres - 16) / CHUNK)
        if(chunk !== this.chunk || isForced)
        {
            this.chunk = chunk
            const counts = [ 0, 0 ]
            for(let i = 0; i < CHUNKS; i++)
                for(const side of [ 0, 1 ])
                {
                    const at = chunk + i, kind = Math.abs(at * 7 + side * 3 + (at >> 2)) % 2
                    this.set(this.walls[kind], counts[kind]++, side ? at * CHUNK : (at + 1) * CHUNK, 0, 0, side ? 0 : Math.PI)
                }
            this.walls.forEach((mesh, i) => { this.send(mesh, counts[i]) })
            this.fire.position.x = metres
        }

        const tile = Math.floor((metres - 14) / TILE)
        if(tile === this.tile && course.gaps.length === this.gapCount && !isForced)
            return
        this.tile = tile
        this.gapCount = course.gaps.length
        const from = metres - 24, to = metres + 215
        let at = from, spans = 0, edges = 0
        for(const gap of course.gaps)
        {
            if(gap.from > to || gap.to < from)
                continue
            if(gap.from > at)
                this.set(this.road, spans++, at, 0, 0, 0, 1, gap.from - at)
            if(edges < 15)
            {
                this.set(this.edges, edges++, gap.from, 0, 0)
                this.set(this.edges, edges++, gap.to + 0.5, 0, 0)
            }
            at = gap.to
        }
        this.set(this.road, spans++, at, 0, 0, 0, 1, Math.max(1, to - at))
        this.send(this.road, spans)
        this.send(this.edges, edges)

        let tiles = 0
        for(let i = 0; i < TILES; i++)
        {
            const x = (tile + i) * TILE
            if(!course.gaps.some(gap => gap.from < x + TILE && gap.to > x))
                this.set(this.trim, tiles++, x, 0, 0)
        }
        this.send(this.trim, tiles)
    }

    // What stands on the road. "isMoving" ones are placed for every image
    show(course)
    {
        const counts = {}
        for(const item of course.items)
        {
            if(item.isGone || item.kind === 'boulder')
                continue
            const i = counts[item.kind] ??= 0
            if(i >= MOST[item.kind])
                continue
            counts[item.kind]++
            this.set(this.things[item.kind], i, item.x, 0, item.z, item.kind === 'log' ? 0 : item.x * 1.7 % 6.28, item.kind === 'cactus' ? 0.9 : 1)
        }
        for(const kind in this.things)
            if(kind !== 'boulder')
                this.send(this.things[kind], counts[kind] ?? 0)
    }

    spin(course, time, metres)
    {
        let i = 0
        for(const coin of course.coins)
            if(!coin.isGone && coin.x < metres + 150 && i < 70)
                this.set(this.coins, i++, coin.x, coin.y, coin.z, time * 3.4 + coin.x * 0.2)
        this.send(this.coins, i)
        i = 0
        for(const can of course.cans)
            if(!can.isGone && i < 4)
                this.set(this.cans, i++, can.x, 1.15 + Math.sin(time * 3) * 0.14, can.z, time * 2.2, 1.15)
        this.send(this.cans, i)

        i = 0
        const { dummy, things: { boulder } } = this
        for(const item of course.items)
        {
            if(item.kind !== 'boulder' || item.isGone || i >= MOST.boulder)
                continue
            dummy.position.set(item.x, 1.05, item.z)
            dummy.rotation.set(0, 0, item.x / 1.1)
            dummy.scale.setScalar(1)
            dummy.updateMatrix()
            dummy.matrix.toArray(boulder.instanceMatrix.array, i++ * 16)
        }
        this.send(boulder, i)
    }

    getHeight()
    {
        return this.origin.y
    }

    reset()
    {
        this.run.open()
    }

    stop()
    {
        this.run.close()
    }

    update(delta, local)
    {
        this.time += delta
        this.run.update(delta, local)
    }
}
