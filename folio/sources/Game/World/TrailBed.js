import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Game } from '../Game.js'
import { clamp, lerp } from '../utilities/maths.js'
import { addGrain, buildStone, getScanMaterial, getWoodMaterial, whenScans } from './Scans.js'
import { KINDS } from '../../data/offroad.js'

const STEP = 3, CELL = 0.55, HALF = 2.7     // Metres: a point of the trail, a square of the bed, the bed to each side
const TREAD = 0.13          // A tyre is wide: it climbs what any part of the tread meets
const FAR = [ 17, 26 ], MOST = [ 420, 900 ], ROOTS = 90
const key = (i, k) => i * 65536 + k
// The same place is always the same, for everybody on the trail
const chance = (i, k, n) => { const v = Math.sin(i * 127.1 + k * 311.7 + n * 74.7) * 43758.5453; return v - Math.floor(v) }

// What lies in each ground. "stones": how many of the squares have one, "size" their radius, "high" how far they stand out in parts of it.
// "lumps" and "waves" are the relief of the ground itself in metres: lumps everywhere, and the ripples that cars make in a hard track
const BEDS = {
    dirt: { stones: 0.2, size: [ 0.08, 0.27 ], high: 0.46, lumps: 0.032, waves: 0.017 },
    gravel: { stones: 0.74, size: [ 0.06, 0.17 ], high: 0.52, lumps: 0.018, waves: 0.026 },
    rock: { stones: 0.6, size: [ 0.15, 0.46 ], high: 0.46, lumps: 0.03, waves: 0 },
    slope: { stones: 0.38, size: [ 0.1, 0.34 ], high: 0.46, lumps: 0.034, waves: 0.014 },
    water: { stones: 0.6, size: [ 0.12, 0.36 ], high: 0.46, lumps: 0.04, waves: 0 },
    mud: { stones: 0.08, size: [ 0.12, 0.28 ], high: 0.44, lumps: 0.055, waves: 0 },
    swamp: { stones: 0.03, size: [ 0.1, 0.2 ], high: 0.4, lumps: 0.05, waves: 0 },
    leaves: { stones: 0.14, size: [ 0.08, 0.24 ], high: 0.46, lumps: 0.032, waves: 0, roots: 0.3 },
    roots: { stones: 0.16, size: [ 0.08, 0.26 ], high: 0.46, lumps: 0.032, waves: 0, roots: 0.95 },
    sand: { stones: 0.04, size: [ 0.08, 0.2 ], high: 0.44, lumps: 0.04, waves: 0.024 },
    deepsand: { stones: 0, lumps: 0.062, waves: 0.012 },
    snow: { stones: 0.06, size: [ 0.12, 0.3 ], high: 0.44, lumps: 0.042, waves: 0 },
    logs: { stones: 0.12, size: [ 0.07, 0.17 ], high: 0.42, lumps: 0.018, waves: 0 },
    ice: { stones: 0, lumps: 0.004, waves: 0 },
    wood: { stones: 0, lumps: 0.003, waves: 0 }
}

/**
 * The road itself. Between the big obstacles lie stones and roots, half in the ground, and every tyre climbs over the very ones to be
 * seen: CarPhysics.js asks "getBump" below each of its rays. They are made around the car, so three draws are enough for kilometres
 */
export class TrailBed
{
    constructor(trail)
    {
        this.game = Game.getInstance()
        this.trail = trail
        this.cells = new Map()      // What lies in a square
        this.made = new Map()       // Squares that were looked at
        this.lines = new Map()      // Rows of roots
        this.queue = []
        this.at = { x: Infinity, z: 0 }
        this.map = null
        this.isOn = false
        this.object = new THREE.Object3D()
    }

    // The part of the trail under a place, near the car
    locate(x, z)
    {
        const { points, index } = this.trail
        let best = Infinity, metres = 0, side = 0
        for(let i = Math.max(0, index - 14); i < Math.min(points.length - 1, index + 14); i++)
        {
            const a = points[i], b = points[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], long = dx * dx + dz * dz || 1
            const k = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / long, 0, 1), away = Math.hypot(a[0] + dx * k - x, a[1] + dz * k - z)
            if(away < best)
            {
                best = away
                metres = (i + k) * STEP
                side = away * Math.sign((x - a[0]) * - dz + (z - a[1]) * dx)
            }
        }
        return { metres, side }
    }

    getKind(metres)
    {
        const { data, map, length } = this.trail, part = data.parts.find(([ , from, to ]) => metres >= from && metres <= to)
        return part ? KINDS[part[0]] : map.isRound && metres > length * 0.94 ? 'snow' : 'dirt'
    }

    // The bare ground, or nothing where a rock, a log or a bridge stands
    getGround(x, z, y)
    {
        const { physics, RAPIER, terrain } = this.game, ground = terrain.getHeight(x, z)
        const ray = this.ray ??= new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: - 1, z: 0 })
        Object.assign(ray.origin, { x, y: Math.max(y, ground) + 1.6, z })
        const hit = physics.world.castRayAndGetNormal(ray, 4, true, RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC | RAPIER.QueryFilterFlags.EXCLUDE_KINEMATIC | RAPIER.QueryFilterFlags.EXCLUDE_SENSORS)
        const top = hit ? ray.origin.y - hit.timeOfImpact : ground
        return top - ground > 0.05 ? null : { y: ground, normal: hit?.normal ?? { x: 0, y: 1, z: 0 } }
    }

    put(i, k, item)
    {
        const at = key(i, k), list = this.cells.get(at)
        list ? list.push(item) : this.cells.set(at, [ item ])
    }

    make(i, k)
    {
        this.made.set(key(i, k), [ i * CELL, k * CELL ])
        const x = (i + 0.2 + chance(i, k, 1) * 0.6) * CELL, z = (k + 0.2 + chance(i, k, 2) * 0.6) * CELL, { metres, side } = this.locate(x, z)
        const kind = this.getKind(metres), bed = BEDS[kind], level = this.trail.getLevel?.(metres) ?? 0
        if(Math.abs(side) > HALF || metres < 6)
            return
        const y = this.trail.getPlace(metres, side).y ?? 0
        // Cars push them out of their tracks, to the middle and to the edges
        const track = Math.exp(- (((Math.abs(side) - 0.72) / 0.42) ** 2))
        if(bed.stones && chance(i, k, 3) < bed.stones * (1 - track * 0.4) * (1 + level * 0.25))
        {
            const [ least, most ] = bed.size, r = lerp(least, most, chance(i, k, 4) ** 1.7) * (1 - track * 0.15), ground = this.getGround(x, z, y)
            ground && this.put(i, k, { x, z, y: ground.y, normal: ground.normal, r, h: r * bed.high * (0.75 + chance(i, k, 5) * 0.5), turn: chance(i, k, 6) * 6.28, shape: chance(i, k, 7) < 0.5 ? 0 : 1, shade: 0.8 + chance(i, k, 8) * 0.35 })
        }
        // Roots grow across the track
        const row = Math.floor(metres / 0.8)
        if(!bed.roots || this.lines.has(row))
            return
        this.lines.set(row, [ x, z ])
        if(chance(row, 5, 1) > bed.roots)
            return
        const out = (chance(row, 5, 2) - 0.5) * 2.2, middle = this.trail.getPlace((row + 0.5) * 0.8, out), next = this.trail.getPlace((row + 0.5) * 0.8 + 0.5, out)
        const angle = Math.atan2(next.z - middle.z, next.x - middle.x) + Math.PI / 2 + (chance(row, 5, 3) - 0.5) * 1.3, dx = Math.cos(angle), dz = Math.sin(angle), half = 0.8 + chance(row, 5, 4) * 1.1
        const a = this.getGround(middle.x - dx * half, middle.z - dz * half, middle.y), b = this.getGround(middle.x + dx * half, middle.z + dz * half, middle.y), c = this.getGround(middle.x, middle.z, middle.y)
        if(!a || !b || !c || Math.abs((a.y + b.y) / 2 - c.y) > 0.12)
            return
        const root = { x: middle.x, z: middle.z, y: c.y, low: a.y, top: b.y, dx, dz, half, r: 0.085 + chance(row, 5, 6) * 0.06, h: 0.07 + chance(row, 5, 7) * 0.07, isRoot: true }
        const seen = new Set()
        for(let s = - half; s <= half; s += CELL * 0.4)
        {
            const u = Math.floor((middle.x + dx * s) / CELL), w = Math.floor((middle.z + dz * s) / CELL)
            seen.has(key(u, w)) || this.put(u, w, root)
            seen.add(key(u, w))
        }
    }

    /**
     * Metres of the bed above the ground at a place. "rut" is how deep it is driven there: ruts have no lumps
     */
    getBump(x, z, kind, rut = 0)
    {
        if(!this.isOn)
            return 0
        const bed = BEDS[kind] ?? BEDS.dirt, i = Math.floor(x / CELL), k = Math.floor(z / CELL)
        let high = 0
        for(let u = i - 1; u <= i + 1; u++)
            for(let w = k - 1; w <= k + 1; w++)
            {
                const list = this.cells.get(key(u, w))
                if(!list)
                    continue
                for(const item of list)
                {
                    let dx = x - item.x, dz = z - item.z
                    if(item.isRoot)
                    {
                        const along = clamp(dx * item.dx + dz * item.dz, - item.half, item.half)
                        dx -= item.dx * along
                        dz -= item.dz * along
                    }
                    const near = 1 - (dx * dx + dz * dz) / ((item.r + TREAD) ** 2)
                    if(near > 0)
                        high = Math.max(high, item.h * Math.sqrt(near))
                }
            }
        const flat = Math.max(0, 1 - rut * 6)
        // Not even: ripples only here and there
        const lumps = Math.sin(x * 2.7 + Math.sin(z * 1.9) * 1.3) * Math.sin(z * 3.1 + Math.sin(x * 1.7) * 1.4)
        const waves = bed.waves ? Math.sin((x * this.way.x + z * this.way.z) * 8.2) * clamp(Math.sin(x * 0.31) + Math.sin(z * 0.27), 0, 1) : 0
        // Mud and snow close over what lies deep
        return Math.max(0, high - rut) + (lumps * bed.lumps + waves * bed.waves) * flat
    }

    // Stones of two shapes and a root
    build()
    {
        const { isMobile } = this.game.quality, most = MOST[isMobile ? 0 : 1], land = { peak: 'peak', amazon: 'jungle', safari: 'savanna' }[this.map]
        this.meshes?.forEach(mesh => { mesh.removeFromParent(); mesh.geometry.dispose() })
        const add = (geometry, material, count) =>
        {
            geometry.setAttribute('tint', new THREE.InstancedBufferAttribute(new Float32Array(count * 3).fill(1), 3))
            const mesh = new THREE.InstancedMesh(geometry, material, count)
            mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
            mesh.frustumCulled = false
            mesh.receiveShadow = true
            mesh.castShadow = false
            mesh.count = 0
            mesh.visible = false
            this.game.scene.add(mesh)
            return mesh
        }
        this.meshes = [ add(buildStone('chip3', land), getScanMaterial(), most), add(buildStone('stone5', land), getScanMaterial(), most), add(this.buildRoot(), getWoodMaterial(), ROOTS) ]
    }

    buildRoot()
    {
        const list = []
        for(const [ from, to, out, thick ] of [ [ - 1, 1, 0, 1 ], [ - 0.2, 0.75, 1.9, 0.6 ] ])
        {
            const line = new THREE.CatmullRomCurve3([ 0, 0.25, 0.5, 0.75, 1 ].map(k => new THREE.Vector3(lerp(from, to, k), - 0.25 - Math.abs(k - 0.5) * 0.8, Math.sin(k * 7) * 0.55 + out * k)))
            const tube = new THREE.TubeGeometry(line, 9, 1, 6).toNonIndexed(), { position, normal } = tube.attributes, colour = new Float32Array(position.count * 3)
            // A metre long and as thick as it will be: the grain needs real sizes
            const middle = new THREE.Vector3()
            for(let i = 0; i < position.count; i++)
            {
                line.getPoint(clamp((position.getX(i) - from) / (to - from), 0, 1), middle)
                const k = clamp((position.getX(i) - from) / (to - from), 0, 1), slim = thick * (0.45 + 0.55 * Math.sin(Math.PI * clamp(k * 0.8 + 0.1, 0, 1)))
                position.setXYZ(i, middle.x + normal.getX(i) * 0.1 * slim, (middle.y * 0.1 + normal.getY(i) * 0.1 * slim), (middle.z + normal.getZ(i) * slim) * 0.1)
                const shade = 0.75 + 0.25 * clamp(normal.getY(i) + 0.4, 0, 1)
                colour.set([ 0.3 * shade, 0.21 * shade, 0.14 * shade ], i * 3)
            }
            tube.deleteAttribute('uv')
            tube.setAttribute('color', new THREE.BufferAttribute(colour, 3))
            list.push(addGrain(tube, 1))
        }
        return mergeGeometries(list)
    }

    draw(px, pz, far)
    {
        const { meshes, object, cells } = this, counts = [ 0, 0, 0 ], seen = new Set(), up = this.up ??= new THREE.Vector3(), Y = this.straight ??= new THREE.Vector3(0, 1, 0), spin = this.spin ??= new THREE.Quaternion()
        for(const list of cells.values())
            for(const item of list)
            {
                const which = item.isRoot ? 2 : item.shape, mesh = meshes[which], n = counts[which]
                if(n >= mesh.instanceMatrix.count || Math.hypot(item.x - px, item.z - pz) > far || item.isRoot && seen.has(item))
                    continue
                if(item.isRoot)
                {
                    seen.add(item)
                    object.position.set(item.x, item.y + item.h - 0.075, item.z)
                    object.rotation.set(0, Math.atan2(- item.dz, item.dx), Math.atan2(item.top - item.low, item.half * 2), 'YZX')
                    object.scale.set(item.half, item.r * 10, item.r * 10)
                }
                else
                {
                    object.position.set(item.x, item.y, item.z)
                    object.quaternion.setFromUnitVectors(Y, up.copy(item.normal)).multiply(spin.setFromAxisAngle(Y, item.turn))
                    object.scale.set(item.r, item.h, item.r)
                    mesh.geometry.attributes.tint.array.set([ item.shade, item.shade, item.shade ], n * 3)
                }
                object.updateMatrix()
                object.matrix.toArray(mesh.instanceMatrix.array, n * 16)
                counts[which]++
            }
        meshes.forEach((mesh, i) =>
        {
            mesh.count = counts[i]
            mesh.visible = counts[i] > 0
            mesh.instanceMatrix.needsUpdate = mesh.geometry.attributes.tint.needsUpdate = true
        })
    }

    hide()
    {
        this.isOn = false
        this.meshes?.forEach(mesh => { mesh.visible = false })
        this.at.x = Infinity
    }

    update()
    {
        const { trail, game } = this, { run } = trail
        if(!run || !trail.isHere || trail.aside > 12 || run.map && run.map !== trail.map.name)
            return void (this.isOn && this.hide())
        const { x, z } = game.player.position, { isMobile, tier } = game.quality, far = FAR[isMobile || !tier ? 0 : 1]
        if(this.map !== trail.map.name)
        {
            this.map = trail.map.name
            this.cells.clear()
            this.made.clear()
            this.lines.clear()
            this.queue.length = 0
            this.meshes?.forEach(mesh => { mesh.visible = false })
            this.isReady = false
            whenScans(() => { this.build(); this.isReady = true; this.at.x = Infinity })
        }
        if(!this.isReady)
            return
        this.isOn = true
        const { points, index } = trail, a = points[Math.max(0, index - 1)], b = points[Math.min(points.length - 1, index + 1)], long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
        this.way = { x: (b[0] - a[0]) / long, z: (b[1] - a[1]) / long }
        // New ones along the trail, the nearest first
        if(Math.hypot(x - this.at.x, z - this.at.z) > 1.8)
        {
            this.at = { x, z }
            this.queue.length = 0
            const known = new Set()
            for(let away = 0; away < far; away += CELL * 0.6)
                for(const sign of away ? [ 1, - 1 ] : [ 1 ])
                {
                    const metres = trail.metres + away * sign
                    if(metres < 0 || metres > trail.length)
                        continue
                    const place = trail.getPlace(metres, 0), ahead = trail.getPlace(Math.min(trail.length, metres + 0.5), 0), l = Math.hypot(ahead.x - place.x, ahead.z - place.z)
                    if(!l)
                        continue
                    const sx = - (ahead.z - place.z) / l, sz = (ahead.x - place.x) / l
                    for(let out = - HALF; out <= HALF; out += CELL * 0.6)
                    {
                        const i = Math.floor((place.x + sx * out) / CELL), k = Math.floor((place.z + sz * out) / CELL), at = key(i, k)
                        known.has(at) || this.made.has(at) || this.queue.push([ i, k ])
                        known.add(at)
                    }
                }
            // Far behind they are forgotten
            for(const list of [ this.made, this.lines ])
                for(const [ at, place ] of list)
                    if(Math.hypot(place[0] - x, place[1] - z) > far + 12)
                    {
                        list.delete(at)
                        list === this.made && this.cells.delete(at)
                    }
            this.isStale = true
        }
        if(this.queue.length)
        {
            for(const [ i, k ] of this.queue.splice(0, isMobile ? 45 : 90))
                this.make(i, k)
            this.isStale = true
            this.wait = (this.wait ?? 0) + 1
            // Not a new list to the graphics card for each of them
            if(this.queue.length && this.wait % 4)
                return
        }
        if(this.isStale)
        {
            this.isStale = false
            this.draw(x, z, far)
        }
    }
}
