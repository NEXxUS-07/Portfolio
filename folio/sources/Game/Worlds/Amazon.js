import * as THREE from 'three/webgpu'
import { attribute, cameraPosition, Fn, max, mix, positionWorld, sin, texture, time, vec2, vec3, vec4 } from 'three/tsl'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { World } from './World.js'
import { AmazonAnimals } from './AmazonAnimals.js'
import { jungle } from './jungle.js'
import { ball, box, buildProp, part, props, tube } from '../World/Props.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'
import { getExtras, withExtras } from '../World/Obstacles.js'
import { daylight, getLeafMaterial, loadPictures, wildGround } from '../World/Wild.js'
import { loadCars } from '../World/Cars.js'
import { JungleGrass } from './JungleGrass.js'
import { withTint } from './Worlds.js'
import { clamp, lerp } from '../utilities/maths.js'
import data from '../../data/amazon.json'

const R = 561, STEP = 1.5, HALF = 420, CHUNKS = 16, CELLS = 35
const ORIGIN = [ 120, - 3.3, 0 ], SEA = 3      // Around the island, its sea is 3 metres up from here
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
// How wet it is, and how much bare rock
const SOILS = { Mud: [ 0.85, 0 ], 'Mud hole': [ 1, 0 ], Swamp: [ 1, 0 ], 'Leaf track': [ 0.3, 0 ], 'Rock steps': [ 0.1, 1 ], 'Rock garden': [ 0.15, 0.9 ], River: [ 0.7, 0.2 ], Roots: [ 0.45, 0 ], 'Side slope': [ 0.2, 0.15 ] }

/**
 * The Amazon: a ring of jungle around the whole island, with 3.29 kilometres of trail from the river bank to the lost temple.
 * It belongs to the same map. Worlds.js loads it when the rider comes near and shows it from then on.
 * Made by scripts/amazon.py. The rules are those of World/Trail.js, which takes the trail from here.
 */
export default class Amazon extends World
{
    constructor(worlds, item)
    {
        const [ x, z ] = data.points[4], [ nextX, nextZ ] = data.points[8]
        super(worlds, item, ORIGIN, { spawn: [ x, z, Math.atan2(z - nextZ, nextX - x) ], height: data.points[4][2] + 0.4, depth: 14, isLand: true, fog: { a: '#d9e2c8', b: '#a9bfae', near: 20, far: 128 }, progress: 0.07, light: { strength: 1, ...daylight } })
    }

    async build()
    {
        const response = await fetch('amazon/heights.bin?cb=2')
        const packed = new Uint16Array(await response.arrayBuffer())
        await Promise.all([ loadPictures(), loadCars(this.game.world.trail?.records.choice.car ?? 'ridge') ])
        const { trailTexture } = await this.game.resourcesLoader.load([ [ 'trailTexture', 'amazon/trail.png?cb=2', 'texture', (resource) => { resource.flipY = false; resource.generateMipmaps = false; resource.minFilter = THREE.LinearFilter } ] ])
        this.trailTexture = trailTexture
        this.heights = Float32Array.from(packed, value => value / 500 - 10)
        // It is built during the ride: a few milliseconds of each picture
        let last = performance.now()
        const rest = async (budget = 4) =>
        {
            if(performance.now() - last < budget)
                return
            await new Promise(resolve => setTimeout(resolve, this.worlds.isMoving ? 0 : 8))
            last = performance.now()
        }
        await this.setNear(rest)
        await this.setGround(rest)
        this.grass = new JungleGrass(this, { land: this.land, trail: this.trailTexture, rows: R, half: HALF, step: STEP })
        this.extras.push(this.grass.mesh)
        await rest(0)
        await this.setFloor(rest)
        await rest(0)
        this.setRiver()
        await rest(0)
        await this.setPlants(rest)
        await rest(0)
        this.setTemple()
        await rest(0)

        // The trail in metres of the whole game
        const turn = ([ x, z, ...rest ]) => [ ORIGIN[0] - x, ORIGIN[2] - z, ...rest ]
        this.points = data.points.map(([ x, z, y ]) => [ ...turn([ x, z ]), y + ORIGIN[1] ])
        data.parts = withExtras('amazon', data.parts)
        this.game.world.trail.addMap('amazon', { data, points: this.points, checks: data.checks, anchors: data.anchors.map(([ metres, x, z ]) => [ metres, ...turn([ x, z ]) ]), isRound: false })
        this.animals = new AmazonAnimals(this)
        this.extras.push(...this.animals.meshes)
        for(const child of this.group.children)
        {
            child.updateMatrix()
            child.matrixAutoUpdate = false
        }
    }

    // 1 on the sand next to the island and at the sea outside
    getBeach(x, z, y)
    {
        const away = Math.hypot(x, z) + Math.sin(x * 0.21) * 2 + Math.sin(z * 0.17) * 2
        return Math.max(smooth(SEA + 1.9, SEA + 1, y), smooth(264, 250, away) * smooth(SEA + 6, SEA + 2.5, y))
    }

    // Local height
    sample(x, z)
    {
        const u = clamp((x + HALF) / STEP, 0, R - 1.001), v = clamp((z + HALF) / STEP, 0, R - 1.001)
        const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, at = j * R + i, h = this.heights
        return (h[at] * (1 - a) + h[at + 1] * a) * (1 - b) + (h[at + R] * (1 - a) + h[at + R + 1] * a) * b
    }

    getHeight(x, z)
    {
        return this.origin.y + this.sample(this.origin.x - x, this.origin.z - z)
    }

    // For each corner of the ground: metres to the trail and to the river, and which part of the trail is close
    async setNear(rest)
    {
        const stamp = async (points, reach) =>
        {
            const away = new Float32Array(R * R).fill(reach), which = new Uint16Array(R * R), cells = Math.ceil(reach / STEP)
            for(let n = 0; n < points.length - 1; n++)
            {
                await rest()
                for(let k = 0; k < 3; k++)
                {
                    const x = lerp(points[n][0], points[n + 1][0], k / 3), z = lerp(points[n][1], points[n + 1][1], k / 3)
                    const u = Math.round((x + HALF) / STEP), v = Math.round((z + HALF) / STEP)
                    for(let j = Math.max(0, v - cells); j <= Math.min(R - 1, v + cells); j++)
                        for(let i = Math.max(0, u - cells); i <= Math.min(R - 1, u + cells); i++)
                        {
                            const d = Math.hypot(i * STEP - HALF - x, j * STEP - HALF - z)
                            if(d < away[j * R + i])
                            {
                                away[j * R + i] = d
                                which[j * R + i] = n * 3 + k
                            }
                        }
                }
            }
            return { away, which }
        }
        this.trail = await stamp(data.points, 9)
        this.river = await stamp(data.river, 12)
    }

    // In squares, so that those behind the camera or in the mist cost nothing
    async setGround(rest)
    {
        const h = this.heights, { trail, river } = this
        const parts = data.parts.map(([ name, from, to ]) => ({ soil: SOILS[name] ?? [ 0.12, 0 ], from, to }))
        const soils = new Float32Array(R * R * 3), normals = new Float32Array(R * R * 3), land = new Uint16Array(R * R * 4), half = THREE.DataUtils.toHalfFloat
        for(let j = 0; j < R; j++)
        {
            await rest()
            for(let i = 0; i < R; i++)
            {
                const at = j * R + i
                const dx = (h[j * R + Math.max(0, i - 1)] - h[j * R + Math.min(R - 1, i + 1)]) / (2 * STEP), dz = (h[Math.max(0, j - 1) * R + i] - h[Math.min(R - 1, j + 1) * R + i]) / (2 * STEP)
                const length = Math.hypot(dx, 1, dz), steep = Math.hypot(dx, dz), away = river.away[at]
                normals.set([ dx / length, 1 / length, dz / length ], at * 3)
                land.set([ half(h[at]), half(away), half(steep), half(1) ], at * 4)
                const soil = [ 0.15, smooth(0.85, 1.5, steep), smooth(7.4, 5.2, away) * 0.85 ]
                if(trail.away[at] < 6)
                {
                    // Softly from one ground to the next
                    const metres = trail.which[at]
                    let wet = 0.12, stone = 0
                    for(const part of parts)
                    {
                        const k = smooth(part.from - 4, part.from + 2, metres) * (1 - smooth(part.to - 2, part.to + 4, metres))
                        wet = lerp(wet, part.soil[0], k)
                        stone = lerp(stone, part.soil[1], k)
                    }
                    const k = smooth(6, 4, trail.away[at])
                    soil[0] = lerp(soil[0], wet, k)
                    soil[1] = lerp(soil[1], stone, k)
                }
                soils.set(soil, at * 3)
            }
        }
        this.land = new THREE.DataTexture(land, R, R, THREE.RGBAFormat, THREE.HalfFloatType)
        this.land.minFilter = this.land.magFilter = THREE.LinearFilter
        this.land.needsUpdate = true

        const soil = attribute('soil', 'vec3'), p = positionWorld.xz
        const colour = wildGround({ p, away: texture(this.trailTexture, vec2(ORIGIN[0], ORIGIN[2]).sub(p).add(HALF).div(HALF * 2)).r.mul(8), wet: soil.x, stone: soil.y, sand: soil.z })
        // The sand of the island where they meet, and the colours of its sea below the water
        const { gradientTexture } = this.game.terrain, y = positionWorld.y
        const ground = Fn(() =>
        {
            const deep = y.remap(- 0.25, - 1.5, 0, 1).clamp(0, 1)
            const beach = texture(gradientTexture, vec2(0, deep.oneMinus())).rgb
            return mix(colour, beach, max(attribute('beach', 'float'), y.smoothstep(- 0.1, - 0.4)))
        })()
        const material = new MeshDefaultMaterial({ colorNode: ground, hasWater: false, hasLightBounce: false, shadowNode: this.game.wind.cloudNode(p) })

        const side = CELLS + 1, index = []
        for(let j = 0; j < CELLS; j++)
            for(let i = 0; i < CELLS; i++)
            {
                const a = j * side + i, b = a + 1, d = a + side, e = d + 1
                index.push(a, d, b, b, d, e)            // The same diagonal as in the physics
            }
        const indices = new THREE.BufferAttribute(new Uint16Array(index), 1)
        for(let v = 0; v < CHUNKS; v++)
            for(let u = 0; u < CHUNKS; u++)
            {
                await rest()
                // Nothing to see below the island, nor out at sea
                let most = 0
                for(let j = 0; j < side; j++)
                    for(let i = 0; i < side; i++)
                        most = Math.max(most, h[(v * CELLS + j) * R + u * CELLS + i])
                if(most < 2)
                    continue
                const position = new Float32Array(side * side * 3), normal = new Float32Array(side * side * 3), soil = new Float32Array(side * side * 3), beach = new Float32Array(side * side)
                for(let j = 0; j < side; j++)
                    for(let i = 0; i < side; i++)
                    {
                        const at = (v * CELLS + j) * R + u * CELLS + i, to = (j * side + i) * 3
                        position[to] = (u * CELLS + i) * STEP - HALF
                        position[to + 1] = h[at]
                        beach[to / 3] = this.getBeach(position[to], position[to + 2], h[at]) * (trail.away[at] < 8 ? 0 : 1)
                        position[to + 2] = (v * CELLS + j) * STEP - HALF
                        for(let k = 0; k < 3; k++)
                        {
                            normal[to + k] = normals[at * 3 + k]
                            soil[to + k] = soils[at * 3 + k]
                        }
                    }
                const geometry = new THREE.BufferGeometry()
                geometry.setIndex(indices)
                geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
                geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3))
                geometry.setAttribute('beach', new THREE.BufferAttribute(beach, 1))
                geometry.setAttribute('soil', new THREE.BufferAttribute(soil, 3))
                const mesh = new THREE.Mesh(geometry, material)
                mesh.receiveShadow = true
                this.group.add(mesh)
                ;(this.squares ??= []).push({ mesh, x: ORIGIN[0] - ((u + 0.5) * CELLS * STEP - HALF), z: ORIGIN[2] - ((v + 0.5) * CELLS * STEP - HALF) })
            }
    }

    async setFloor(rest)
    {
        // Rapier wants columns first
        const heights = new Float32Array(R * R)
        for(let i = 0; i < R; i++)
            for(let j = 0; j < R; j++)
                heights[j + i * R] = this.heights[j * R + i]
        await rest(0)
        this.game.objects.add(null, {
            type: 'fixed', friction: 0.2, restitution: 0.1, position: this.origin.clone(), rotation: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI),
            colliders: [ { shape: 'heightfield', parameters: [ R - 1, R - 1, heights, { x: HALF * 2, y: 1, z: HALF * 2 } ], category: 'floor' } ]
        })
    }

    // One ribbon from the mountains to the sea, white where it falls
    setRiver()
    {
        const { river } = data, position = [], flow = [], index = []
        const edge = [ - 1, - 0.45, 0.45, 1 ]
        let along = 0
        river.forEach(([ x, z, y ], i) =>
        {
            const [ ax, az, ay ] = river[Math.max(0, i - 1)], [ bx, bz, by ] = river[Math.min(river.length - 1, i + 1)]
            const length = Math.hypot(bx - ax, bz - az) || 1, falls = smooth(0.4, 1.4, Math.abs(by - ay) / length)
            along += i ? Math.hypot(x - ax, z - az) + Math.abs(y - ay) : 0
            for(const side of edge)
            {
                position.push(x - (bz - az) / length * side * 6.6, y, z + (bx - ax) / length * side * 6.6)
                flow.push(side, along, falls)
            }
            if(i < river.length - 1)
                for(let k = 0; k < 3; k++)
                {
                    const a = i * 4 + k
                    index.push(a, a + 4, a + 1, a + 1, a + 4, a + 5)
                }
        })
        const geometry = new THREE.BufferGeometry()
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
        geometry.setAttribute('flow', new THREE.Float32BufferAttribute(flow, 3))
        geometry.setIndex(index)
        const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide })
        const { fog, noises } = this.game
        material.outputNode = Fn(() =>
        {
            const flow = attribute('flow', 'vec3')
            const speed = flow.z.mul(5).add(1.2)
            const cloud = texture(noises.perlin, vec2(positionWorld.x.mul(0.05), flow.y.mul(0.035).sub(time.mul(speed).mul(0.035)))).r
            const wave = sin(flow.y.mul(1.3).sub(time.mul(speed)).add(cloud.mul(9))).mul(0.5).add(0.5)
            const colour = mix(vec3(0.05, 0.085, 0.05), vec3(0.13, 0.19, 0.12), cloud.smoothstep(0.35, 0.7)).toVar()
            colour.addAssign(wave.smoothstep(0.93, 1).mul(0.16))
            // The sky in it
            const flat = cameraPosition.sub(positionWorld).normalize().y.clamp(0, 1).oneMinus().pow(3)
            colour.assign(mix(colour, fog.color, flat.mul(0.6).add(0.08)))
            colour.assign(mix(colour, vec3(0.92, 1.05, 1.05), flow.z.mul(wave.mul(0.45).add(0.5)).clamp(0, 1)))
            return vec4(mix(colour, fog.color, fog.strength), 1)
        })()
        this.group.add(new THREE.Mesh(geometry, material))
    }

    // Instances of each kind, only those that can be seen are drawn. All that is solid is one body
    async setPlants(rest)
    {
        Object.assign(props, jungle)
        const up = new THREE.Vector3(0, 1, 0), object = new THREE.Object3D(), normal = new THREE.Vector3(), tilt = new THREE.Quaternion(), point = new THREE.Vector3()
        const colliders = []
        const { trail } = this
        for(const [ type, ...place ] of getExtras('amazon', data.points))
            (data.plants[type] ??= []).push(place)
        const waterAt = (x, z) => data.river.reduce((best, place) => { const away = (place[0] - x) ** 2 + (place[1] - z) ** 2; return away < best.away ? { away, y: place[2] } : best }, { away: Infinity }).y
        for(const type in data.plants)
        {
            if(type === 'puddle')
                continue            // The ground draws its own water
            const list = data.plants[type], prop = props[type], count = list.length
            const geometry = buildProp(type)
            const tint = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3)
            geometry.setAttribute('tint', tint)
            geometry.computeBoundingSphere()
            let reach = geometry.boundingSphere.center.length() + geometry.boundingSphere.radius
            const mesh = new THREE.InstancedMesh(geometry, this.material, count)
            mesh.castShadow = !prop.flat && ![ 'fern', 'bush', 'heliconia', 'mushroom', 'lily', 'roots', 'leaves' ].includes(type)
            mesh.receiveShadow = true
            mesh.frustumCulled = false
            const matrices = new Float32Array(count * 16)
            for(const [ i, [ x, z, turn, scale ] ] of list.entries())
            {
                await rest()
                const y = type === 'bridge' ? this.getLevel(x, z) : prop.isFloating ? waterAt(x, z) : this.sample(x, z)
                object.quaternion.setFromAxisAngle(up, turn + Math.PI)
                if(prop.flat || prop.follows)
                {
                    normal.set(this.sample(x - 1, z) - this.sample(x + 1, z), 2, this.sample(x, z - 1) - this.sample(x, z + 1)).normalize()
                    normal.x *= - 1
                    normal.z *= - 1
                    object.quaternion.premultiply(tilt.setFromUnitVectors(up, normal))
                }
                object.position.copy(this.at(x, y - (type === 'kapok' || type === 'jungle' ? 0.15 : 0), z))
                object.scale.setScalar(scale)
                object.updateMatrix()
                object.matrix.toArray(matrices, i * 16)
                // Not all the same green
                const light = 0.94 + (i * 0.618 % 1) * 0.2
                tint.array.set([ light * (0.94 + (i * 0.31 % 1) * 0.12), light, light * 0.95 ], i * 3)

                const u = Math.round((x + HALF) / STEP), v = Math.round((z + HALF) / STEP)
                if(!prop.colliders || type !== 'kapok' && trail.away[v * R + u] >= 9 && ![ 'hut', 'boulder', 'jungle', 'acai' ].includes(type))
                    continue
                for(const { shape, size, points, position = [ 0, 0, 0 ] } of prop.colliders)
                    colliders.push({
                        shape, category: 'object', parameters: points ? [ new Float32Array(points.map(value => value * scale)) ] : size.map(value => value * scale),
                        position: point.set(...position).applyMatrix4(object.matrix).sub(this.origin).clone(), quaternion: object.quaternion.clone()
                    })
            }
            // The leaves are of another material, on the same places
            const meshes = [ mesh ]
            if(prop.leaves)
            {
                const leaves = prop.leaves()
                leaves.setAttribute('tint', tint)
                leaves.computeBoundingSphere()
                reach = Math.max(reach, leaves.boundingSphere.center.length() + leaves.boundingSphere.radius)
                const crown = new THREE.InstancedMesh(leaves, getLeafMaterial(), count)
                crown.castShadow = ![ 'fern', 'bush', 'heliconia' ].includes(type)
                crown.receiveShadow = true
                crown.frustumCulled = false
                meshes.push(crown)
            }
            const item = this.game.culling.add(meshes.map(mesh => ({ mesh, attribute: mesh.instanceMatrix })), matrices, list.map(([ , , , scale ]) => reach * scale), [ tint ])
            item.zone = 'amazon'
            this.game.scene.add(...meshes)
            this.extras.push(...meshes)
            await rest()
        }
        while(colliders.length)
        {
            await rest()
            this.game.objects.add(null, { type: 'fixed', position: this.origin.clone(), friction: 0.6, restitution: 0.1, contactThreshold: 5, colliders: colliders.splice(0, 60), onCollision: (force, position) => { this.game.audio.groups.get('hitDefault').playRandomNext(force, position) } })
        }
        this.fires = (data.plants.campfire ?? []).map(([ x, z ]) => this.at(x, this.sample(x, z) + 0.3, z))
    }

    // Of the trail, also over a gorge
    getLevel(x, z)
    {
        let best = Infinity, level = 0
        for(const [ px, pz, y ] of data.points)
        {
            const away = (px - x) ** 2 + (pz - z) ** 2
            if(away < best)
            {
                best = away
                level = y
            }
        }
        // The points dip into the gorge no more than the trail itself
        return level + 0.1
    }

    // The end of the trail: a stepped pyramid with a door of gold, columns and torches
    setTemple()
    {
        const [ x, z, y, turn ] = data.end
        const matrix = new THREE.Matrix4().makeRotationY(turn).setPosition(x, y, z)
        const STONE = '#a09a8c', DARK = '#7b766a', MOSS = '#66793a', GOLD = '#ffc83a'
        const at = 17.5             // Behind the place where the trail ends
        const pieces = [
            ...[ 0, 1, 2, 3, 4 ].flatMap(i => { const w = 19 - i * 3.5, h = 2.1; return [ box(w, h, w, i % 2 ? DARK : STONE, [ at, h * (i + 0.5) - 0.4, 0 ]), box(w + 0.3, 0.3, w + 0.3, i % 2 ? STONE : MOSS, [ at, h * (i + 1) - 0.5, 0 ]) ] }),
            ...Array.from({ length: 16 }, (_, i) => box(0.9, 0.66, 4.4, i % 2 ? '#b3ad9e' : STONE, [ at - 11.6 + i * 0.6, i * 0.64, 0 ])), ...[ - 1, 1 ].map(s => box(11.6, 0.8, 0.7, DARK, [ at - 6.3, 5.2, s * 2.6 ], [ 0, 0, 0.82 ])),
            box(3.4, 3.2, 4, STONE, [ at, 11.6, 0 ]), box(4.2, 0.5, 4.8, MOSS, [ at, 13.4, 0 ]), box(3, 0.7, 3.4, DARK, [ at, 13.9, 0 ]), box(0.2, 2.2, 1.7, '#2e2a26', [ at - 1.7, 11.2, 0 ]),
            ...[ - 1, 1 ].flatMap(s => [ 0, 1, 2 ].flatMap(i => { const h = [ 5, 3.2, 4.4 ][i]; return [ tube(0.62, 0.72, h, 8, i % 2 ? DARK : STONE, [ - 7 + i * 6.4, h / 2 - 0.2, s * 9.6 ]), box(1.8, 0.4, 1.8, i % 2 ? STONE : DARK, [ - 7 + i * 6.4, h, s * 9.6 ]) ] })),
            ...[ - 1, 1 ].flatMap(s => [ box(1.7, 0.7, 1.7, DARK, [ 5.2, 0.2, s * 5.6 ]), box(1.2, 2.4, 1.3, STONE, [ 5.2, 1.7, s * 5.6 ]), box(1.4, 0.34, 1.5, GOLD, [ 5.2, 2.9, s * 5.6 ]), ...[ - 1, 1 ].map(k => box(0.08, 0.26, 0.3, '#2b2233', [ 4.58, 2.1, s * 5.6 + k * 0.32 ])), box(0.24, 0.6, 0.24, '#b3ad9e', [ 4.56, 1.7, s * 5.6 ]), box(0.08, 0.16, 0.7, '#2b2233', [ 4.58, 1.2, s * 5.6 ]) ]),
            part(new THREE.CylinderGeometry(3.6, 3.8, 0.18, 18), DARK, [ 0, 0.02, 0 ]), part(new THREE.CylinderGeometry(3, 3, 0.2, 18), '#b3ad9e', [ 0, 0.05, 0 ]), part(new THREE.CylinderGeometry(1.1, 1.1, 0.22, 8), GOLD, [ 0, 0.07, 0 ]),
            ...Array.from({ length: 26 }, (_, i) => part(new THREE.DodecahedronGeometry(0.5 + i % 3 * 0.22, 0), i % 2 ? '#6fae3e' : '#4f8f3a', [ at + Math.cos(i * 2.4) * (6.6 + i % 4), 1.5 + (i * 7 % 5) * 1.6, Math.sin(i * 2.4) * (6.6 + i % 4) ], [ i, i, 0 ], [ 1.2, 0.6, 1.2 ]))
        ].map(piece => piece.applyMatrix4(matrix))
        this.add(pieces)
        this.addLight([ [ box(0.12, 1.9, 1.3, undefined, [ at - 1.78, 11.2, 0 ]), [ 2.6, 1.7, 0.5 ] ], ...[ - 1, 1 ].map(s => [ ball(0.42, '#ffffff', [ 5.2, 3.4, s * 5.6 ]), [ 3, 1.2, 0.3 ] ]) ].map(([ geometry, colour ]) => [ geometry.applyMatrix4(matrix), colour ]))
        const local = (a, b, c) => new THREE.Vector3(a, b, c).applyMatrix4(matrix)
        const wall = (a, b, w, h, d) => { const p = local(a, 0, b); return [ p.x, p.y - 0.5, p.z, w, h, d, turn ] }
        this.collide([ wall(at, 0, 19, 11, 19), ...[ - 1, 1 ].flatMap(s => [ wall(5.2, s * 5.6, 1.5, 3.4, 1.5), ...[ 0, 1, 2 ].map(i => wall(- 7 + i * 6.4, s * 9.6, 1.3, 4, 1.3)) ]) ])
        this.torches = [ - 1, 1 ].map(s => { const p = local(5.2, 3.5, s * 5.6); return this.at(p.x, p.y, p.z) })

        // Over the start, high enough for the camera, and far enough ahead to be seen
        const [ sx, sz, sy ] = data.points[13], angle = Math.atan2(data.points[13][1] - data.points[15][1], data.points[15][0] - data.points[13][0])
        const place = new THREE.Vector3(sx, sy + 8.7, sz)
        this.add([ ...[ - 1, 1 ].flatMap(s => [ tube(0.3, 0.42, 9.6, 7, '#8f5c3c', [ 0, 4.6, s * 4.6 ]), part(new THREE.DodecahedronGeometry(0.9, 0), '#6fae3e', [ 0, 9.6, s * 4.7 ], [ s, 0, 0 ], [ 1.2, 0.7, 1.1 ]) ]), box(0.3, 1.9, 9.6, '#5a3320', [ 0, 8.7, 0 ]), box(0.36, 0.16, 9.9, GOLD, [ 0, 9.7, 0 ]) ].map(piece => piece.rotateY(angle).translate(sx, sy, sz)))
        this.addBoard(9, 1.7, 1024, (c, w, h) =>
        {
            c.fillStyle = '#2b2233'
            c.fillRect(0, 0, w, h)
            c.textAlign = 'center'
            c.textBaseline = 'middle'
            c.fillStyle = '#ffffff'
            c.font = '700 128px "Amatic SC", sans-serif'
            c.fillText('Amazon', w * 0.17, h / 2 + 4)
            c.fillStyle = '#ffc83a'
            c.font = '700 78px "Amatic SC", sans-serif'
            c.fillText('3.29 km to the lost temple', w * 0.65, h / 2 + 4)
        }, { position: [ place.x - Math.cos(angle) * 0.2, place.y, place.z + Math.sin(angle) * 0.2 ], rotation: [ 0, angle - Math.PI / 2, 0 ] })
    }

    reset()
    {
        this.animals.reset()
    }

    // From far away, from the plane, or in the middle of it
    show(isShown)
    {
        this.group.visible = this.isShown = isShown
        if(!isShown)
            this.animals.hide()
        this.grass.show(isShown)
    }

    // Closest place on the trail, for whoever wants back on the wheels
    getRespawn()
    {
        const { trail } = this.game.world
        trail.map.name !== 'amazon' && trail.setMap('amazon')
        const { x, y, z, angle } = trail.getPlace(clamp(trail.metres, 11, 3270))
        return { name: 'world', isWorld: true, position: new THREE.Vector3(x, y + 1.6, z), rotation: angle }
    }

    stop()
    {
        const { trail } = this.game.world
        if(trail.run?.map === 'amazon')
            trail.stop()
    }

    update(delta)
    {
        const { view, player, fog, world } = this.game, { place: eye } = view
        const far = fog.far.value + 40
        for(const { mesh, x, z } of this.squares)
            mesh.visible = Math.hypot(x - eye.x, z - eye.z) < far + 40
        this.animals.update(delta)
        if(this.game.plane.isActive)
            return
        // Torches, camp fires and the mist below the fall
        this.tick = (this.tick ?? 0) + delta
        if(this.tick < 0.05)
            return
        this.tick = 0
        for(const place of [ ...this.torches, ...this.fires ])
            if(place.distanceToSquared(player.position) < 2500)
                world.effects.emit('flame', place.x + (Math.random() - 0.5) * 0.4, place.y, place.z + (Math.random() - 0.5) * 0.4, 0, 1.8 + Math.random(), 0, 1.5)
        const fall = this.fall ??= this.at(data.fall[0], this.sample(...data.fall) + 1, data.fall[1] + 3)
        if(fall.distanceToSquared(player.position) < 6400)
            world.effects.emit('splash', fall.x + (Math.random() - 0.5) * 7, fall.y, fall.z + (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, 2 + Math.random() * 4, - Math.random() * 3, 2.6)
    }
}
