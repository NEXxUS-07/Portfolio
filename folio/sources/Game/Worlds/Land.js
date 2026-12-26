import * as THREE from 'three/webgpu'
import { attribute, Fn, max, mix, normalWorldGeometry, positionWorld, texture, vec2, vec3 } from 'three/tsl'
import { World } from './World.js'
import { buildProp, props } from '../World/Props.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'
import { getExtras, withExtras } from '../World/Obstacles.js'
import { loadBodies } from './bodies.js'
import { buildTree } from '../World/WildTrees.js'
import { getLeafMaterial, getRockMaterial, loadPictures, pictures, wildGround } from '../World/Wild.js'
import { buildScan, getScanMaterial, getWoodMaterial, isScanned } from '../World/Scans.js'
import { loadCars } from '../World/Cars.js'
import { JungleGrass } from './JungleGrass.js'
import { clamp, lerp } from '../utilities/maths.js'

const STEP = 1.5, CELLS = 35
export const SEA = 3      // Its sea is 3 metres up from the origin
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }

/**
 * A piece of land on the same map as the island: ground, grass, plants and a trail. Worlds.js loads it when the rider comes near.
 * "spec" is { origin, rows, half, chunks, files, data, soils, props, small (no shadow), solid (hard away from the trail too), sunk, colours, grass, end }.
 * Amazon.js and Safari.js say what is special about theirs. The rules are those of World/Trail.js, which takes the trail from here.
 */
export class Land extends World
{
    constructor(worlds, item, spec, settings)
    {
        const { data } = spec, [ x, z ] = data.points[4], [ nextX, nextZ ] = data.points[8]
        super(worlds, item, spec.origin, { spawn: [ x, z, Math.atan2(z - nextZ, nextX - x) ], height: data.points[4][2] + 0.4, depth: 14, isLand: true, progress: 0.07, ...settings })
        this.spec = spec
        this.fires = []
    }

    async build()
    {
        const { rows: R, half: HALF, origin: ORIGIN, data, files } = this.spec, { name } = this.item
        const response = await fetch(files.heights)
        const packed = new Uint16Array(await response.arrayBuffer())
        await Promise.all([ this.loadMore(), loadPictures(), loadBodies(name), loadCars(this.game.world.trail?.records.choice.car ?? 'ridge') ])
        const { trailTexture } = await this.game.resourcesLoader.load([ [ 'trailTexture', files.trail, 'texture', (resource) => { resource.flipY = false; resource.generateMipmaps = false; resource.minFilter = THREE.LinearFilter } ] ])
        this.trailTexture = trailTexture
        this.heights = Float32Array.from(packed, value => value / 500 - 10)
        this.base = files.soils ? await this.readPicture(files.soils) : null
        // It is built during the ride: a few milliseconds of each picture
        let last = performance.now()
        const rest = async (budget = 4) =>
        {
            const { isMoving, isCovered } = this.worlds, isFree = isMoving || isCovered
            budget &&= isFree ? 14 : budget
            if(performance.now() - last < budget)
                return
            await new Promise(resolve => setTimeout(resolve, isFree ? 0 : 8))
            last = performance.now()
        }
        await this.setNear(rest)
        await this.setGround(rest)
        this.grass = new JungleGrass(this, { land: this.land, trail: this.trailTexture, rows: R, half: HALF, step: STEP, ...this.spec.grass })
        this.extras.push(this.grass.mesh)
        await rest(0)
        await this.setFloor(rest)
        await rest(0)
        this.setWater()
        await rest(0)
        await this.setPlants(rest)
        await rest(0)
        this.setEnd()
        await rest(0)

        // The trail in metres of the whole game
        const turn = ([ x, z, ...rest ]) => [ ORIGIN[0] - x, ORIGIN[2] - z, ...rest ]
        this.points = data.points.map(([ x, z, y ]) => [ ...turn([ x, z ]), y + ORIGIN[1] ])
        data.parts = withExtras(name, data.parts)
        this.game.world.trail.addMap(name, { data, points: this.points, checks: data.checks, anchors: data.anchors.map(([ metres, x, z ]) => [ metres, ...turn([ x, z ]) ]), isRound: false, zones: this.zones ?? null })
        this.setAnimals()
        this.extras.push(...this.animals.meshes)
        for(const child of this.group.children)
        {
            child.updateMatrix()
            child.matrixAutoUpdate = false
        }
    }

    // Models of its own, and one of them: { geometry, material, prop }
    async loadMore() {}

    getModel() { return null }

    // The colours of a small picture as numbers
    async readPicture(url)
    {
        const image = await new THREE.ImageLoader().loadAsync(url), canvas = document.createElement('canvas')
        canvas.width = image.width
        canvas.height = image.height
        const context = canvas.getContext('2d', { willReadFrequently: true })
        context.drawImage(image, 0, 0)
        return context.getImageData(0, 0, image.width, image.height).data
    }

    // Metres to the closest shore of a pool, up to "reach", and 0 in the water
    getPools(reach)
    {
        const { rows: R, half: HALF, data } = this.spec, away = new Float32Array(R * R).fill(reach)
        for(const [ x, z, , radius ] of data.pools)
        {
            const cells = Math.ceil((radius + reach) / STEP), u = Math.round((x + HALF) / STEP), v = Math.round((z + HALF) / STEP)
            for(let j = Math.max(0, v - cells); j <= Math.min(R - 1, v + cells); j++)
                for(let i = Math.max(0, u - cells); i <= Math.min(R - 1, u + cells); i++)
                    away[j * R + i] = Math.min(away[j * R + i], Math.max(0, Math.hypot(i * STEP - HALF - x, j * STEP - HALF - z) - radius))
        }
        return away
    }

    // Local height
    sample(x, z)
    {
        const { half: HALF, rows: R } = this.spec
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
        const { rows: R, half: HALF, data } = this.spec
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
        this.river = data.river ? await stamp(data.river, 12) : { away: this.getPools(12) }
    }

    // In squares, so that those behind the camera or in the mist cost nothing
    async setGround(rest)
    {
        const { rows: R, half: HALF, chunks: CHUNKS, origin: ORIGIN, data } = this.spec
        const { soils: SOILS, dry = 0.12, colours, isBare = false, paint = null } = this.spec
        const h = this.heights, { trail, river, base } = this
        const parts = data.parts.map(([ name, from, to ]) => ({ soil: SOILS[name] ?? (isBare ? null : [ dry, 0 ]), from, to })).filter(({ soil }) => soil)
        const soils = new Uint8Array(R * R * 3), normals = new Int16Array(R * R * 3), land = new Uint16Array(R * R * 4), half = THREE.DataUtils.toHalfFloat
        for(let j = 0; j < R; j++)
        {
            await rest()
            for(let i = 0; i < R; i++)
            {
                const at = j * R + i
                const dx = (h[j * R + Math.max(0, i - 1)] - h[j * R + Math.min(R - 1, i + 1)]) / (2 * STEP), dz = (h[Math.max(0, j - 1) * R + i] - h[Math.min(R - 1, j + 1) * R + i]) / (2 * STEP)
                const length = Math.hypot(dx, 1, dz), steep = Math.hypot(dx, dz), away = river.away[at]
                normals.set([ dx / length * 32767, 32767 / length, dz / length * 32767 ], at * 3)
                land.set([ half(h[at]), half(away), half(steep), half(base ? 1 - Math.max(base[at * 4], base[at * 4 + 1]) / 255 : 1) ], at * 4)
                const soil = base ? [ base[at * 4 + 2] / 255 * 0.3, Math.max(base[at * 4] / 255, smooth(0.8, 1.3, steep) * (1 - base[at * 4 + 1] / 255)), base[at * 4 + 1] / 255 ] : [ 0.15, smooth(0.85, 1.5, steep), smooth(7.4, 5.2, away) * 0.85 ]
                if(trail.away[at] < 6)
                {
                    // Softly from one ground to the next
                    const metres = trail.which[at]
                    let wet = dry, stone = base ? soil[1] * (isBare ? 1 : 0.45) : 0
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
                soils.set(soil.map(value => clamp(value, 0, 1) * 255), at * 3)
            }
        }
        this.land = new THREE.DataTexture(land, R, R, THREE.RGBAFormat, THREE.HalfFloatType)
        this.land.minFilter = this.land.magFilter = THREE.LinearFilter
        this.land.needsUpdate = true

        const soil = attribute('soil', 'vec4'), p = positionWorld.xz, away = texture(this.trailTexture, vec2(ORIGIN[0], ORIGIN[2]).sub(p).add(HALF).div(HALF * 2)).r.mul(8)
        const colour = paint ? paint({ p, away, soil, side: normalWorldGeometry }) : wildGround({ p, away, wet: soil.x, stone: soil.y, sand: soil.z, colours, side: normalWorldGeometry })
        // The sand of the island where they meet, and the colours of its sea below the water
        const { gradientTexture } = this.game.terrain, y = positionWorld.y
        const ground = Fn(() =>
        {
            const deep = y.remap(- 0.25, - 1.5, 0, 1).clamp(0, 1)
            const grain = texture(pictures.detail, p.mul(0.23)).rgb
            const beach = texture(gradientTexture, vec2(0, deep.oneMinus())).rgb.mul(mix(vec3(0.62, 0.68, 0.86).mul(grain.g.mul(0.7).add(grain.b.mul(0.35)).add(0.5)), vec3(1), deep)).toVar()
            return mix(colour, beach, max(soil.w, y.smoothstep(- 0.1, - 0.4)))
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
                const position = new Float32Array(side * side * 3), normal = new Int16Array(side * side * 4), soil = new Uint8Array(side * side * 4)
                for(let j = 0; j < side; j++)
                    for(let i = 0; i < side; i++)
                    {
                        const at = (v * CELLS + j) * R + u * CELLS + i, to = (j * side + i) * 3
                        position[to] = (u * CELLS + i) * STEP - HALF
                        position[to + 1] = h[at]
                        position[to + 2] = (v * CELLS + j) * STEP - HALF
                        const item = to / 3 * 4
                        soil[item + 3] = trail.away[at] < 8 ? 0 : this.getBeach(position[to], position[to + 2], h[at]) * 255
                        for(let k = 0; k < 3; k++)
                        {
                            normal[item + k] = normals[at * 3 + k]
                            soil[item + k] = soils[at * 3 + k]
                        }
                    }
                const geometry = new THREE.BufferGeometry()
                geometry.setIndex(indices)
                geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
                geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 4, true))
                geometry.setAttribute('soil', new THREE.BufferAttribute(soil, 4, true))
                const mesh = new THREE.Mesh(geometry, material)
                mesh.receiveShadow = true
                this.group.add(mesh)
                ;(this.squares ??= []).push({ mesh, x: ORIGIN[0] - ((u + 0.5) * CELLS * STEP - HALF), z: ORIGIN[2] - ((v + 0.5) * CELLS * STEP - HALF) })
            }
    }

    async setFloor(rest)
    {
        const { rows: R, half: HALF } = this.spec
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

    // Instances of each kind, only those that can be seen are drawn. All that is solid is one body
    async setPlants(rest)
    {
        const { rows: R, half: HALF, data } = this.spec
        const { props: own, small, solid, sunk = [] } = this.spec, kinds = { ...props, ...own }
        const up = new THREE.Vector3(0, 1, 0), object = new THREE.Object3D(), normal = new THREE.Vector3(), tilt = new THREE.Quaternion(), point = new THREE.Vector3()
        const colliders = []
        const { trail } = this
        for(const [ type, ...place ] of getExtras(this.item.name, data.points))
            (data.plants[type] ??= []).push(place)
        const waterAt = (x, z) => (data.river ?? data.pools).reduce((best, place) => { const away = (place[0] - x) ** 2 + (place[1] - z) ** 2; return away < best.away ? { away, y: place[2] } : best }, { away: Infinity }).y
        for(const type in data.plants)
        {
            if(type === 'puddle')
                continue            // The ground draws its own water
            const list = data.plants[type], model = this.getModel(type), prop = { ...kinds[type], ...model?.prop, isWild: true }, count = list.length, isScan = !model && isScanned(type), tree = buildTree(type)
            const geometry = model ? model.geometry : isScan ? buildScan(type, { safari: 'savanna', redrock: 'redrock' }[this.item.name] ?? 'jungle') : tree?.wood ?? buildProp(type, prop)
            const tint = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3)
            geometry.setAttribute('tint', tint)
            geometry.computeBoundingSphere()
            let reach = geometry.boundingSphere.center.length() + geometry.boundingSphere.radius
            const mesh = new THREE.InstancedMesh(geometry, model ? model.material : isScan ? getScanMaterial() : prop.isStone ? getRockMaterial() : getWoodMaterial(), count)
            mesh.castShadow = !prop.flat && !small.includes(type)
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
                object.position.copy(this.at(x, y - (sunk.includes(type) ? 0.15 : 0), z))
                object.scale.setScalar(scale)
                object.updateMatrix()
                object.matrix.toArray(matrices, i * 16)
                // Not all the same green
                const light = 0.94 + (i * 0.618 % 1) * 0.2
                const [ r, g, b ] = prop.tone ?? [ 1, 1, 1 ]
                tint.array.set([ light * (0.94 + (i * 0.31 % 1) * 0.12) * r, light * g, light * 0.95 * b ], i * 3)

                const u = Math.round((x + HALF) / STEP), v = Math.round((z + HALF) / STEP)
                if(!prop.colliders || trail.away[v * R + u] >= 9 && !solid.includes(type))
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
                const leaves = tree?.leaves ?? prop.leaves()
                leaves.setAttribute('tint', tint)
                leaves.computeBoundingSphere()
                reach = Math.max(reach, leaves.boundingSphere.center.length() + leaves.boundingSphere.radius)
                const crown = new THREE.InstancedMesh(leaves, getLeafMaterial(), count)
                crown.castShadow = !small.includes(type)
                crown.receiveShadow = true
                crown.frustumCulled = false
                meshes.push(crown)
            }
            const item = this.game.culling.add(meshes.map(mesh => ({ mesh, attribute: mesh.instanceMatrix })), matrices, list.map(([ , , , scale ]) => reach * scale), [ tint ])
            item.zone = this.item.name
            this.game.scene.add(...meshes)
            this.extras.push(...meshes)
            await rest()
        }
        while(colliders.length)
        {
            await rest()
            this.game.objects.add(null, { type: 'fixed', position: this.origin.clone(), friction: 0.6, restitution: 0.1, contactThreshold: 5, colliders: colliders.splice(0, 60), onCollision: (force, position) => { this.game.audio.groups.get('hitDefault').playRandomNext(force, position) } })
        }
        this.fires.push(...(data.plants.campfire ?? []).map(([ x, z ]) => this.at(x, this.sample(x, z) + 0.3, z)))
    }

    // Of the trail, also over a gorge
    getLevel(x, z)
    {
        const { data } = this.spec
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
        const { trail } = this.game.world, { name } = this.item
        trail.map.name !== name && trail.setMap(name)
        const { x, y, z, angle } = trail.getPlace(clamp(trail.metres, 11, this.spec.data.length - 19))
        return { name: 'world', isWorld: true, position: new THREE.Vector3(x, y + 1.6, z), rotation: angle }
    }

    stop()
    {
        const { trail } = this.game.world
        if(trail.run?.map === this.item.name)
            trail.stop()
    }

    update(delta)
    {
        const { view, fog } = this.game, { place: eye } = view
        const far = fog.far.value + 80
        for(const { mesh, x, z } of this.squares)
            mesh.visible = Math.hypot(x - eye.x, z - eye.z) < far
        this.animals.update(delta)
        this.tick = (this.tick ?? 0) + delta
        if(this.game.plane.isActive || this.tick < 0.05)
            return
        this.tick = 0
        this.updateFires(eye)
    }

    updateFires(eye)
    {
        for(const place of this.fires)
            if(place.distanceToSquared(eye) < 2500)
                this.game.world.effects.emit('flame', place.x + (Math.random() - 0.5) * 0.4, place.y, place.z + (Math.random() - 0.5) * 0.4, 0, 1.8 + Math.random(), 0, 1.5)
    }
}
