import * as THREE from 'three/webgpu'
import { attribute, cameraPosition, color, Fn, mix, positionWorld, sin, texture, time, uniform, uv, vec2, vec3, vec4 } from 'three/tsl'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Land, SEA, smooth } from './Land.js'
import { SafariAnimals } from './SafariAnimals.js'
import { Errands } from './Errands.js'
import { OldCaves } from './OldCaves.js'
import { Tunnels } from './Tunnels.js'
import { savanna } from './savanna.js'
import { withTint } from './Worlds.js'
import { box, part, tube } from '../World/Props.js'
import { clamp } from '../utilities/maths.js'
import data from '../../data/safari.json'

// How wet it is, and how much bare rock
const SOILS = { Mud: [ 0.8, 0 ], 'Mud hole': [ 1, 0 ], Swamp: [ 1, 0 ], 'Rock steps': [ 0, 1 ], 'Rock garden': [ 0.05, 0.9 ], River: [ 0.75, 0.15 ], 'Side slope': [ 0, 0.2 ] }
const COLOURS = { grass: [ '#a3894a', '#cdb271', '#7f7a3c' ], earth: [ '#76452f', '#b57c56' ], mud: [ '#3e261b', '#765039' ], rock: [ '#67483c', '#bb8f72' ], sand: '#dcb584', ripples: true }
const GLOW = '#f6dfbd', DUSK = '#dfae86'

/**
 * The Safari: the outer ring of the map, seven kilometres of Africa from the grass plains over the water holes and the sand sea
 * to the caves of the first people. Made by scripts/safari.py. The rules are those of World/Trail.js.
 */
export default class Safari extends Land
{
    constructor(worlds, item)
    {
        const small = [ 'drygrass', 'reeds', 'aloe', 'pebbles', 'stone', 'scree', 'bones', 'skull', 'tumble', 'pots', 'marker' ], solid = [ 'baobab', 'acacia', 'kopje', 'boulder', 'boma', 'tent', 'tower' ]
        super(worlds, item, {
            origin: [ 120, - 3.3, 0 ], rows: 736, half: 551.25, chunks: 21, files: { heights: 'safari/heights.bin?cb=1', trail: 'safari/trail.png?cb=1', soils: 'safari/soils.png?cb=1' },
            data, soils: SOILS, props: savanna, small, solid, sunk: [ 'baobab', 'acacia', 'kopje' ], colours: COLOURS, dry: 0.05,
            grass: { colours: [ '#a08a48', '#e0c98c' ], size: 1.15, dense: [ 0.12, 0.34 ], shore: [ 1.5, 4 ], tint: 1.15 }
        }, {
            fog: { a: GLOW, b: DUSK, near: 48, far: 185 },
            light: { strength: 1, lightColor: new THREE.Color('#ffe2bd'), lightIntensity: 1.35, shadowColor: new THREE.Color('#7d6a72') }
        })
    }

    setAnimals()
    {
        this.animals = new SafariAnimals(this)
        this.extras.push(this.sky, this.sun, this.balloon)
    }

    // 1 at the sea outside
    getBeach(x, z, y)
    {
        return smooth(SEA + 1.7, SEA + 0.8, y)
    }

    // Moves slowly in the holes and falls over the cliff. "flow" is across, along, how much it falls
    getWater()
    {
        const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }), { fog, noises } = this.game
        material.outputNode = Fn(() =>
        {
            const flow = attribute('flow', 'vec3'), falls = flow.z
            const speed = falls.mul(5).add(0.6)
            const cloud = texture(noises.perlin, vec2(positionWorld.x.mul(0.045), flow.y.mul(0.035).sub(time.mul(speed).mul(0.03)))).r
            const wave = sin(flow.y.mul(1.7).sub(time.mul(speed)).add(cloud.mul(11))).mul(0.5).add(0.5)
            const colour = mix(vec3(0.13, 0.1, 0.055), vec3(0.24, 0.2, 0.11), cloud.smoothstep(0.35, 0.7)).toVar()
            colour.addAssign(wave.smoothstep(0.93, 1).mul(0.06))
            const flat = cameraPosition.sub(positionWorld).normalize().y.clamp(0, 1).oneMinus().pow(2)
            colour.assign(mix(colour, fog.color.mul(1.05), flat.mul(0.75).add(0.1)))
            colour.assign(mix(colour, vec3(1.05, 0.98, 0.9), falls.mul(wave.mul(0.4).add(0.55)).clamp(0, 1)))
            return vec4(mix(colour, fog.color, fog.strength), 1)
        })()
        return material
    }

    setWater()
    {
        const position = [], flow = [], index = []
        const point = (x, y, z, f) => { position.push(x, y, z); flow.push(...f); return position.length / 3 - 1 }
        for(const [ x, z, y, radius ] of data.pools)
        {
            const rings = [ 0, 0.5, 1 ].map(k => k === 0 ? [ point(x, y, z, [ 0, 0, 0 ]) ] : Array.from({ length: 36 }, (_, i) => { const a = i / 18 * Math.PI, r = (radius + 2) * k; return point(x + Math.cos(a) * r, y, z + Math.sin(a) * r, [ k, Math.cos(a) * r + Math.sin(a) * r * 0.6, 0 ]) }))
            for(let i = 0; i < 36; i++)
            {
                const j = (i + 1) % 36
                index.push(rings[0][0], rings[1][j], rings[1][i], rings[1][i], rings[1][j], rings[2][i], rings[1][j], rings[2][j], rings[2][i])
            }
        }
        // Over the edge
        const [ fx, fz, fy, turn, high ] = data.fall, cos = Math.cos(turn), sin_ = Math.sin(turn)
        const line = [ [ - 11, high + 0.9, 0.1 ], [ - 5.5, high + 0.7, 0.35 ], [ - 3, high, 0.8 ], [ - 1, high * 0.8, 1 ], [ 0.6, high * 0.42, 1 ], [ 1.4, 0, 1 ], [ 5, 0.12, 0.8 ], [ 11, 0.1, 0 ] ]
        let along = 0
        const rows = line.map(([ a, h, f ], i) =>
        {
            along += i ? Math.hypot(a - line[i - 1][0], h - line[i - 1][1]) : 0
            return [ - 1, - 0.4, 0.4, 1 ].map((side, k) => { const b = 1 + side * (i > 5 ? 5.5 : 3.6), out = k % 3 ? 0.4 : 0; return point(fx + cos * (a + out) + sin_ * b, fy + h, fz - sin_ * (a + out) + cos * b, [ side, along, f ]) })
        })
        for(let i = 0; i < rows.length - 1; i++)
            for(let k = 0; k < 3; k++)
                index.push(rows[i][k], rows[i + 1][k], rows[i][k + 1], rows[i][k + 1], rows[i + 1][k], rows[i + 1][k + 1])
        const geometry = new THREE.BufferGeometry()
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
        geometry.setAttribute('flow', new THREE.Float32BufferAttribute(flow, 3))
        geometry.setIndex(index)
        const mesh = new THREE.Mesh(geometry, this.getWater())
        mesh.frustumCulled = false
        this.group.add(mesh)
        this.setSky()
    }

    // Far mountains, the sun low above them, and a balloon. They go with the eye, so nobody ever gets there
    setSky()
    {
        const { fog } = this.game, count = 96, position = [], fade = [], index = []
        for(let i = 0; i <= count; i++)
        {
            const a = i / count * Math.PI * 2, wave = (k, p) => Math.sin(a * k + p) * 0.5 + 0.5
            // One with a flat top, like the great mountain of the plains
            const table = Math.min(1, Math.max(0, 1.35 - Math.abs(a - 2.2) * 3.1)) * 30
            const high = Math.max(5 + wave(3, 1) * 9 + wave(7, 2) * 6 + wave(17, 4) * 3, table + wave(23, 1) * 1.6)
            for(const y of [ - 22, high ])
            {
                position.push(Math.cos(a) * 184, y, Math.sin(a) * 184)
                fade.push(y > 0 ? 1 : 0)
            }
            if(i < count)
                index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3)
        }
        const geometry = new THREE.BufferGeometry()
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
        geometry.setAttribute('fade', new THREE.Float32BufferAttribute(fade, 1))
        geometry.setIndex(index)
        this.shown = uniform(0)
        const far = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false })
        far.outputNode = Fn(() => vec4(mix(fog.color, color('#8a4a4e'), attribute('fade', 'float').mul(0.34)), this.shown))()
        this.sky = new THREE.Mesh(geometry, far)
        const light = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })
        light.outputNode = Fn(() =>
        {
            const away = uv().sub(0.5).length().mul(2)
            const disc = away.smoothstep(0.2, 0.17), halo = away.oneMinus().clamp(0, 1).pow(2.6).mul(0.5)
            return vec4(vec3(1, 0.78, 0.42).mul(disc.mul(0.9).add(halo)).mul(this.shown), 1)
        })()
        this.sun = new THREE.Mesh(new THREE.PlaneGeometry(76, 76), light)
        this.sky.renderOrder = 1
        this.sun.renderOrder = 2

        // Orange and white, with the basket below
        const canopy = new THREE.LatheGeometry([ [ 0.02, 9.4 ], [ 2.3, 9 ], [ 3.9, 7.4 ], [ 4.3, 5.6 ], [ 3.6, 3.6 ], [ 2.1, 1.8 ], [ 1.1, 0.8 ] ].map(([ x, y ]) => new THREE.Vector2(x, y)), 20)
        const cloth = part(canopy, '#ff7a2c'), { position: at, color: paint } = cloth.attributes, tone = new THREE.Color()
        for(let i = 0; i < at.count; i += 3)
        {
            const a = Math.atan2(at.getZ(i) + at.getZ(i + 1) + at.getZ(i + 2), at.getX(i) + at.getX(i + 1) + at.getX(i + 2))
            tone.set([ '#e8501f', '#ffc04a', '#fff1d8', '#ff8a2c' ][Math.floor((a + Math.PI) / Math.PI / 2 * 20 - 0.001) % 4])
            for(let k = 0; k < 3; k++)
                paint.setXYZ(i + k, tone.r, tone.g, tone.b)
        }
        this.balloon = new THREE.Mesh(withTint(mergeGeometries([ cloth, box(1.3, 0.9, 1.3, '#8a5a35', [ 0, - 1.6, 0 ]), box(1.45, 0.14, 1.45, '#5d3a22', [ 0, - 1.1, 0 ]), ...[ - 1, 1 ].flatMap(x => [ - 1, 1 ].map(z => tube(0.03, 0.03, 2.1, 4, '#3a2a1e', [ x * 0.75, - 0.1, z * 0.75 ], [ z * 0.13, 0, - x * 0.13 ]))) ])), this.material)
        this.game.scene.add(this.sky, this.sun, this.balloon)
        for(const mesh of [ this.sky, this.sun, this.balloon ])
        {
            mesh.visible = false
            mesh.frustumCulled = mesh === this.balloon
        }
    }

    setEnd()
    {
        this.cave = new OldCaves(this, data.cave)
        this.tunnels = new Tunnels(this)
        this.errands = new Errands(this)

        // Over the start
        const [ sx, sz, sy ] = data.points[21], angle = Math.atan2(data.points[21][1] - data.points[23][1], data.points[23][0] - data.points[21][0])
        const place = new THREE.Vector3(sx, sy + 8.7, sz)
        this.add([ ...[ - 1, 1 ].flatMap(s => [ tube(0.24, 0.36, 9.8, 7, '#7b4e33', [ 0, 4.6, s * 4.6 ], [ s * 0.03, 0, 0 ]), ...[ 2, 4.5, 7 ].map(y => tube(0.36, 0.36, 0.24, 7, '#d6a54e', [ 0, y, s * (4.75 - y * 0.03) ])), part(new THREE.ConeGeometry(0.2, 1.1, 6), '#efe3c8', [ 0, 9.9, s * 4.3 ], [ s * 0.6, 0, 0 ]) ]), box(0.3, 1.9, 9.6, '#4a2e1e', [ 0, 8.7, 0 ]), box(0.36, 0.16, 9.9, '#ff7a2c', [ 0, 9.72, 0 ]), box(0.36, 0.16, 9.9, '#ff7a2c', [ 0, 7.7, 0 ]) ].map(piece => piece.rotateY(angle).translate(place.x, sy, place.z)))
        this.addBoard(9, 1.7, 1024, (c, w, h) =>
        {
            c.fillStyle = '#241c2c'
            c.fillRect(0, 0, w, h)
            c.textAlign = 'center'
            c.textBaseline = 'middle'
            c.fillStyle = '#ffffff'
            c.font = '700 128px "Amatic SC", sans-serif'
            c.fillText('Safari', w * 0.17, h / 2 + 4)
            c.fillStyle = '#ff8a3c'
            c.font = '700 78px "Amatic SC", sans-serif'
            c.fillText('7 km to the old caves', w * 0.65, h / 2 + 4)
        }, { position: [ place.x - Math.cos(angle) * 0.2, place.y, place.z + Math.sin(angle) * 0.2 ], rotation: [ 0, angle - Math.PI / 2, 0 ] })
    }

    arrive()
    {
        this.cave.arrive()
    }

    show(isShown)
    {
        super.show(isShown)
        if(!isShown)
            this.sky.visible = this.sun.visible = this.balloon.visible = false
    }

    update(delta)
    {
        super.update(delta)
        this.cave.update(delta)
        this.tunnels.update(delta)
        this.errands.update(delta)
        const { view: { camera, place: eye }, plane, ticker, lighting, terrain } = this.game
        const isIn = this.mood > 0.05 && !plane.isShown
        this.sky.visible = this.sun.visible = isIn
        this.balloon.visible = !plane.isShown
        if(isIn)
        {
            const { x, y, z } = camera.position, way = lighting.directionUniform.value, flat = Math.hypot(way.x, way.z) || 1
            this.shown.value = this.mood * (1 - (this.game.world.trail?.dark ?? 0)) * (1 - this.tunnels.cover)
            this.sky.position.set(x, clamp(y, 0, 45) - 6, z)
            this.sun.position.set(x + way.x / flat * 180, this.sky.position.y + 34, z + way.z / flat * 180)
            this.sun.lookAt(camera.position)
        }
        // Always one somewhere ahead
        const { balloon } = this
        if(!(Math.hypot(balloon.position.x - eye.x, balloon.position.z - eye.z) < 175))
        {
            const { forward } = view_(this.game), side = Math.random() < 0.5 ? - 1 : 1
            balloon.position.set(eye.x + forward.x * 95 - forward.z * side * 45, 0, eye.z + forward.z * 95 + forward.x * side * 45)
            balloon.position.y = Math.max(terrain.getHeight(balloon.position.x, balloon.position.z), eye.y - 5) + 30
        }
        balloon.position.x += delta * 1.1
        balloon.position.z += delta * 0.5
        balloon.rotation.set(Math.sin(ticker.elapsed * 0.4) * 0.03, ticker.elapsed * 0.05, Math.sin(ticker.elapsed * 0.33) * 0.03)
    }

    updateFires(eye)
    {
        super.updateFires(eye)
        const { effects, trail } = this.game.world, spread = (size) => (Math.random() - 0.5) * size
        const fall = this.fall ??= this.at(data.fall[0] + Math.cos(data.fall[3]) * 2, data.fall[2] + 0.4, data.fall[1] - Math.sin(data.fall[3]) * 2)
        if(fall.distanceToSquared(eye) < 6400)
            effects.emit('splash', fall.x + spread(7), fall.y, fall.z + spread(7), spread(3), 2 + Math.random() * 4, spread(3), 2.6)
        // The wind takes sand over the dunes
        if(this.mood > 0.5 && trail.metres > data.stages[1][2] && trail.metres < data.stages[2][2] && Math.random() < 0.6)
        {
            const x = eye.x + spread(46), z = eye.z + spread(46)
            effects.emit('dust', x, this.game.terrain.getHeight(x, z) + 0.3, z, 4.5, 0.5, 1.6, 1.8)
        }
    }
}

const view_ = (game) => game.view.chase.vehicle ?? game.physicalVehicle
