import * as THREE from 'three/webgpu'
import { attribute, cameraPosition, color, float, Fn, mix, positionWorld, sin, texture, time, uniform, uv, vec3, vec4 } from 'three/tsl'
import { Land, SEA, smooth } from './Land.js'
import { RedRockAnimals } from './RedRockAnimals.js'
import { getRock, loadRocks, props, redGround } from './redrocks.js'
import { Legend, PLACES } from './Legend.js'
import { Dares } from './Dares.js'
import { addTrees } from '../World/WildTrees.js'
import { box, tube } from '../World/Props.js'
import { clamp } from '../utilities/maths.js'
import data from '../../data/redrock.json'

// How wet it is, and how much bare rock. What is not here is as the land around it
const SOILS = { River: [ 0.9, 0.25 ], Creek: [ 0.8, 0.4 ], Sand: [ 0, 0 ], 'Deep sand': [ 0, 0 ], Fin: [ 0, 1 ], Slot: [ 0, 1 ], Ledges: [ 0, 1 ], Rim: [ 0, 1 ], 'Hot tub': [ 0, 1 ], Twist: [ 0, 1 ], 'Steep climb': [ 0, 1 ], 'Rock steps': [ 0, 1 ], 'Rock garden': [ 0, 0.9 ], 'Side slope': [ 0, 1 ] }
// Nothing grows or lies where people stand
for(const [ metres, side ] of Object.values(PLACES))
{
    const i = Math.round(metres / 3), [ x, z ] = data.points[i], [ nx, nz ] = data.points[i + 1], long = Math.hypot(nx - x, nz - z), px = x - (nz - z) / long * side * 7.5, pz = z + (nx - x) / long * side * 7.5
    for(const type in data.plants)
        if(![ 'ring', 'trailGate', 'marker' ].includes(type))
            data.plants[type] = data.plants[type].filter(([ x, z ]) => Math.hypot(x - px, z - pz) > ([ 'butte', 'dome', 'hoodoo' ].includes(type) ? 9 : 5))
}
const GLOW = '#f7d9bd', DUSK = '#d9a48c'

/**
 * Red Rock: the coast around everything, nine kilometres of sandstone from the fins over the ledges and the arches up to the rim.
 * Made by scripts/redrock.py, the rocks by rocks.py, the plants by trees.py. The rules are those of World/Trail.js
 */
export default class RedRock extends Land
{
    constructor(worlds, item)
    {
        const small = [ 'drygrass', 'sage', 'yucca', 'cactus', 'pebbles', 'stone', 'scree', 'marker', 'ring', 'banner' ], solid = [ 'butte', 'hoodoo', 'dome', 'boulder', 'arch', 'archWide', 'tent', 'juniper', 'pinyon' ]
        super(worlds, item, {
            origin: [ 120, - 3.3, 0 ], rows: 1191, half: 892.5, chunks: 34, files: { heights: 'redrock/heights.bin?cb=1', trail: 'redrock/trail.png?cb=1', soils: 'redrock/soils.png?cb=1' },
            data, soils: SOILS, props, small, solid, sunk: [ 'butte', 'hoodoo', 'dome', 'juniper', 'pinyon' ], isBare: true, paint: redGround,
            grass: { colours: [ '#8a7a3e', '#d9bf7c' ], size: 0.85, dense: [ 0.3, 0.52 ], shore: [ 1.5, 4 ], tint: 1.15 }
        }, {
            fog: { a: GLOW, b: DUSK, near: 62, far: 205 },
            light: { strength: 1, lightColor: new THREE.Color('#ffe9d2'), lightIntensity: 1.4, shadowColor: new THREE.Color('#7d6f86') }
        })
    }

    loadMore()
    {
        return Promise.all([ loadRocks(), addTrees('redrock/plants.bin?cb=1') ])
    }

    getModel(type)
    {
        return getRock(type)
    }

    setAnimals()
    {
        this.animals = new RedRockAnimals(this)
        this.extras.push(this.sky, this.sun, this.stars, this.sea)
    }

    getBeach(x, z, y)
    {
        return smooth(SEA + 1.5, SEA + 0.7, y)
    }

    // Clear water in the bowls of the rock and at the fords. The sea is the same, only deeper
    getWater(isSea)
    {
        this.dark ??= uniform(0)
        const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }), { fog, noises } = this.game
        material.outputNode = Fn(() =>
        {
            const p = positionWorld.xz, edge = isSea ? float(0) : attribute('edge', 'float')
            const cloud = texture(noises.perlin, p.mul(0.05).add(time.mul(0.012))).r, wave = sin(p.x.mul(2.1).add(p.y.mul(1.3)).add(cloud.mul(14)).add(time.mul(1.4))).mul(0.5).add(0.5)
            const colour = mix(color(isSea ? '#123f5c' : '#0f6d6c'), color(isSea ? '#3f8ea3' : '#58c9b4'), edge.mul(0.75).add(cloud.mul(0.25))).toVar()
            colour.addAssign(wave.smoothstep(0.9, 1).mul(this.dark.mul(- 0.13).add(0.16)))
            colour.mulAssign(this.dark.mul(- 0.62).add(1))
            const flat = cameraPosition.sub(positionWorld).normalize().y.clamp(0, 1).oneMinus().pow(3)
            colour.assign(mix(colour, fog.color.mul(1.05), flat.mul(0.7).add(0.06)))
            return vec4(mix(colour, fog.color, fog.strength), isSea ? float(0.93) : edge.smoothstep(1, 0.8).mul(0.86))
        })()
        return material
    }

    setWater()
    {
        const position = [], edge = [], index = []
        for(const [ x, z, y, radius ] of data.pools)
        {
            const from = position.length / 3
            position.push(x, y, z)
            edge.push(0)
            for(let i = 0; i < 40; i++)
            {
                const a = i / 20 * Math.PI, j = (i + 1) % 40
                position.push(x + Math.cos(a) * (radius + 1.5), y, z + Math.sin(a) * (radius + 1.5))
                edge.push(1)
                index.push(from, from + 1 + j, from + 1 + i)
            }
        }
        const geometry = new THREE.BufferGeometry()
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
        geometry.setAttribute('edge', new THREE.Float32BufferAttribute(edge, 1))
        geometry.setIndex(index)
        const mesh = new THREE.Mesh(geometry, this.getWater(false))
        mesh.frustumCulled = false
        this.group.add(mesh)
        // Goes with the eye
        this.sea = new THREE.Mesh(new THREE.PlaneGeometry(470, 470).rotateX(- Math.PI / 2), this.getWater(true))
        this.sea.position.y = this.game.water.surfaceElevation
        this.sea.visible = false
        this.game.scene.add(this.sea)
        this.setSky()
    }

    // Table mountains far away, two rows of them, and the low sun. They go with the eye, so nobody ever gets there
    setSky()
    {
        const { fog } = this.game, count = 220, position = [], fade = [], index = []
        const chance = (n) => { const v = Math.sin(n * 91.7) * 43758.5453; return v - Math.floor(v) }
        for(const [ row, far, base, tall ] of [ [ 0, 203, 5, 21 ], [ 1, 200, 2, 13 ] ])
        {
            // Flat tops with steep sides, some of them broken into towers
            const tables = Array.from({ length: 15 }, (_, i) => ({ at: (i + chance(i + row * 40) * 0.7) / 15 * Math.PI * 2, wide: 0.03 + chance(i * 3 + row * 9) ** 2 * 0.13, high: tall * (0.35 + chance(i * 7 + row) * 0.65) }))
            const from = position.length / 3
            for(let i = 0; i <= count; i++)
            {
                const a = i / count * Math.PI * 2
                let high = base + Math.sin(a * 5 + row) * 1.2
                for(const { at, wide, high: top } of tables)
                {
                    const off = Math.abs(Math.atan2(Math.sin(a - at), Math.cos(a - at)))
                    high = Math.max(high, base + top * (1 - smooth(wide, wide + 0.02, off)), base + top * 0.42 * (1 - smooth(wide, wide + 0.12, off)))
                }
                for(const y of [ - 26, high ])
                {
                    position.push(Math.cos(a) * far, y, Math.sin(a) * far)
                    fade.push((y > 0 ? 1 : 0) * (row ? 0.62 : 0.4))
                }
                if(i < count)
                    index.push(...[ 0, 1, 2, 2, 1, 3 ].map(k => from + i * 2 + k))
            }
        }
        const geometry = new THREE.BufferGeometry()
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
        geometry.setAttribute('fade', new THREE.Float32BufferAttribute(fade, 1))
        geometry.setIndex(index)
        this.shown = uniform(0)
        const far = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false })
        far.outputNode = Fn(() => vec4(mix(fog.color, color('#a3584a'), attribute('fade', 'float')), this.shown))()
        this.sky = new THREE.Mesh(geometry, far)
        const light = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })
        light.outputNode = Fn(() =>
        {
            const away = uv().sub(0.5).length().mul(2)
            return vec4(vec3(1, 0.66, 0.32).mul(away.smoothstep(0.17, 0.14).mul(0.95).add(away.oneMinus().clamp(0, 1).pow(2.4).mul(0.55))).mul(this.shown), 1)
        })()
        this.sun = new THREE.Mesh(new THREE.PlaneGeometry(92, 92), light)
        this.sun.renderOrder = 1
        this.sky.renderOrder = 2
        this.setStars()
        this.game.scene.add(this.sky, this.sun, this.stars)
        for(const mesh of [ this.sky, this.sun, this.stars ])
            mesh.visible = mesh.frustumCulled = false
    }

    // Far from every town: at night the sky is full of them, thickest along one band. One draw, in place of the sun
    setStars()
    {
        const position = [], look = [], index = [], v = new THREE.Vector3(), side = new THREE.Vector3(), top = new THREE.Vector3(), band = new THREE.Vector3(0.45, 0.62, 0.64).normalize()
        const chance = (n) => { const v = Math.sin(n * 78.23) * 43758.5453; return v - Math.floor(v) }
        for(let i = 0, n = 0; n < 620 && i < 6000; i++)
        {
            const a = chance(i) * Math.PI * 2, y = 0.06 + chance(i + 0.4) * 0.92, flat = Math.sqrt(1 - y * y)
            v.set(Math.cos(a) * flat, y, Math.sin(a) * flat)
            if(chance(i + 0.7) > 0.3 + 0.7 * Math.exp(- ((v.dot(band) / 0.17) ** 2)))
                continue
            const bright = chance(i + 0.2) ** 3, size = 0.28 + bright * 0.55
            side.set(- v.z, 0, v.x).normalize()
            top.crossVectors(v, side)
            for(const [ x, z ] of [ [ - 1, - 1 ], [ 1, - 1 ], [ - 1, 1 ], [ 1, 1 ] ])
            {
                position.push(...v.clone().multiplyScalar(190).addScaledVector(side, x * size).addScaledVector(top, z * size).toArray())
                look.push(x, z, 0.35 + bright * 0.65, chance(i + 0.9))
            }
            index.push(...[ 0, 1, 2, 2, 1, 3 ].map(k => n * 4 + k))
            n++
        }
        const geometry = new THREE.BufferGeometry(), material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
        geometry.setAttribute('look', new THREE.Float32BufferAttribute(look, 4))
        geometry.setIndex(index)
        material.outputNode = Fn(() =>
        {
            const look = attribute('look', 'vec4'), blink = sin(time.mul(1.7).add(look.w.mul(40))).mul(0.18).add(0.82)
            return vec4(mix(vec3(0.7, 0.82, 1), vec3(1, 0.86, 0.68), look.w).mul(look.xy.length().smoothstep(1, 0.1)).mul(look.z).mul(blink).mul(this.dark), 1)
        })()
        this.stars = new THREE.Mesh(geometry, material)
        this.stars.renderOrder = 1
    }

    setEnd()
    {
        this.errands = new Legend(this)
        this.dares = new Dares(this)
        // Over the start
        const [ sx, sz, sy ] = data.points[21], angle = Math.atan2(data.points[21][1] - data.points[23][1], data.points[23][0] - data.points[21][0])
        const place = new THREE.Vector3(sx, sy + 7.6, sz)
        this.add([ ...[ - 1, 1 ].flatMap(s => [ tube(0.13, 0.13, 8.8, 8, '#6a6d72', [ 0, 4.1, s * 4.7 ]), tube(0.13, 0.13, 8.8, 8, '#6a6d72', [ 0.9, 4.1, s * 4.7 ]), ...[ 1, 2.6, 4.2, 5.8, 7.4 ].map((y, i) => box(1.3, 0.08, 0.08, '#8b8f95', [ 0.45, y, s * 4.7 ], [ 0, 0, i % 2 ? 0.7 : - 0.7 ])) ]), box(0.16, 1.9, 9.6, '#241c2c', [ 0.1, 7.6, 0 ]), box(0.2, 0.12, 9.7, '#ff6a1c', [ 0.1, 6.6, 0 ]), box(0.2, 0.12, 9.7, '#ff6a1c', [ 0.1, 8.6, 0 ]) ])
            .position.set(sx, sy, sz)
        this.group.children.at(- 1).rotation.y = angle
        this.addBoard(9, 1.7, 1024, (c, w, h) =>
        {
            c.fillStyle = '#241c2c'
            c.fillRect(0, 0, w, h)
            c.textAlign = 'center'
            c.textBaseline = 'middle'
            c.fillStyle = '#ffffff'
            c.font = '700 124px "Amatic SC", sans-serif'
            c.fillText('NEXX Red Rock', w * 0.32, h / 2 + 4)
            c.fillStyle = '#ff8a3c'
            c.font = '700 78px "Amatic SC", sans-serif'
            c.fillText('9 km to the rim', w * 0.8, h / 2 + 4)
        }, { position: [ place.x - Math.cos(angle) * 0.12, place.y, place.z + Math.sin(angle) * 0.12 ], rotation: [ 0, angle - Math.PI / 2, 0 ] })
    }

    arrive()
    {
        this.errands.arrive()
    }

    show(isShown)
    {
        super.show(isShown)
        if(!isShown)
            this.sky.visible = this.sun.visible = this.stars.visible = this.sea.visible = false
    }

    update(delta)
    {
        super.update(delta)
        this.errands.update(delta)
        this.dares.update(delta)
        const { view: { camera, place: eye }, plane, lighting } = this.game
        this.sea.visible = !plane.isShown && Math.hypot(eye.x - 120, eye.z) > 600
        this.sea.position.x = eye.x
        this.sea.position.z = eye.z
        const dark = this.dark.value = this.game.world.trail?.dark ?? 0
        this.sky.visible = this.mood > 0.05 && !plane.isShown
        this.sun.visible = this.sky.visible && dark < 0.98
        this.stars.visible = this.sky.visible && dark > 0.02
        if(!this.sky.visible)
            return
        const { x, y, z } = camera.position, way = lighting.directionUniform.value, flat = Math.hypot(way.x, way.z) || 1
        this.shown.value = this.mood * (1 - dark)
        this.sky.position.set(x, clamp(y, 0, 90) - 5, z)
        this.stars.position.copy(camera.position)
        this.sun.position.set(x + way.x / flat * 196, this.sky.position.y + 25, z + way.z / flat * 196)
        this.sun.lookAt(camera.position)
    }
}
