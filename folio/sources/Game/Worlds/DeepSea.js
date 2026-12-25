import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Fn, abs, attribute, cameraPosition, cos, float, fract, mix, normalLocal, normalWorld, positionLocal, positionWorld, sin, smoothstep, texture, uv, varying, vec2, vec3, vec4 } from 'three/tsl'
import { World } from './World.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'
import { ball, box, buildProp, part, tube } from '../World/Props.js'
import { SeaSounds } from '../World/SeaSounds.js'
import { clamp } from '../utilities/maths.js'

const STORAGE_KEY = 'ride-sea'
const TOP = { x: - 156, y: 17 }, FOOT = - 74         // The tunnel goes down from "TOP" to the level of the city
const HALF = 4.4, PIPE = 7.4                         // Road and glass of the tunnel
const DOME = 58, ROOF = 34                           // City under glass
const TOWER = { inner: 6.6, outer: 11.2, height: 11.5, turns: 1.62, start: 2.3 }
const TEAL = [ 0.25, 2.2, 1.9 ], PINK = [ 3, 0.55, 1.5 ], WARM = [ 3, 1.9, 0.8 ], BLUE = [ 0.35, 1.3, 3 ], LIME = [ 1.6, 2.6, 0.4 ]
// Streams of bubbles that lift the bike
const JETS = [ [ - 20, 24 ], [ 22.5, 30 ], [ 33, - 18 ], [ - 14, - 33 ] ]
const HOUSES = [
    [ - 27, 17, 4.6, '#ff7f6a', 7 ], [ - 17, 31, 5.2, '#ffd36a', 5.4 ], [ 5, 27, 3.9, '#5fe0c8', 8 ], [ 16, 36, 4.8, '#ff8fbf', 6 ], [ 36.5, 12.5, 4.2, '#8fb4ff', 7.6 ],
    [ 41, 2, 5, '#ffd36a', 6 ], [ 24, - 27, 5.2, '#5fe0c8', 6.4 ], [ 40, - 23, 3.8, '#ff7f6a', 8.4 ], [ - 1, - 40, 4.6, '#8fb4ff', 7 ], [ - 27, - 38, 4.2, '#ff8fbf', 6 ]
]
// Seven black pearls, and the hint that is shown near none of them
const PEARLS = [
    { x: - 112, y: 0, z: 3.4, isTunnel: true }, { x: 0, y: TOWER.height, z: 0, onTower: true }, { x: - 33, y: 0, z: - 21.5 }, { x: 45, y: 0, z: 22 },
    { x: 16, y: 9.2, z: 36 }, { x: 13.5, y: 0, z: - 46 }, { x: 47, y: 0, z: - 12 }
]

/**
 * The world below the sea: a glass tunnel past whales, corals and through a wreck, and a city under a dome with seven
 * pearls to find. Everything that swims is moved by its shader, so the whole sea costs a handful of draw calls.
 */
export default class DeepSea extends World
{
    constructor(worlds, item)
    {
        super(worlds, item, [ - 60, 0, 1770 ], {
            spawn: [ TOP.x + 6, 0, 0 ], height: TOP.y, exit: [ - 38, - 30 ], fog: { near: 26, far: 135 }, progress: 0.07, lamp: 0.25,
            light: { strength: 1, lightColor: new THREE.Color('#b4f0ff'), lightIntensity: 1.35, shadowColor: new THREE.Color('#1c3fd0'), fogColorA: new THREE.Color('#17b4c4'), fogColorB: new THREE.Color('#1a3fa8') }
        })
        this.random = 7
        this.found = new Set()
        try { this.found = new Set((JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? []).filter(index => index < PEARLS.length)) } catch(error) {}
        this.sounds = SeaSounds.get()
    }

    next()
    {
        this.random = (this.random * 9301 + 49297) % 233280
        return this.random / 233280
    }

    async build()
    {
        this.time_ = this.game.ticker.elapsedScaledUniform.mul(0.5)
        this.setGround()
        this.setTunnel()
        this.setWreck()
        this.setDome()
        this.setTower()
        this.setCity()
        this.setReef()
        this.setSwimmers()
        this.setJellies()
        this.setKelp()
        this.setBubbles()
        this.setRays()
        this.setPearls()
        this.addExit(- 38, - 30, '#ffb02e')
        for(const child of this.group.children)
            if(child.isMesh && child !== this.pearls)
            {
                child.updateMatrix()
                child.matrixAutoUpdate = false
            }
    }

    /**
     * Ground
     */
    // Along the tunnel
    static getSlope(x)
    {
        const k = clamp((x - TOP.x - 14) / (FOOT - TOP.x - 14), 0, 1)
        return TOP.y * (1 - k * k * (3 - 2 * k))
    }

    getHeight(x, z)
    {
        const lx = this.origin.x - x, lz = this.origin.z - z
        if(lx < FOOT)
            return DeepSea.getSlope(lx)
        return 0
    }

    // Light that runs over the sand, as on the bottom of a pool
    setGround()
    {
        const { voronoi, perlin } = this.game.noises
        const colour = Fn(() =>
        {
            const place = positionWorld.xz
            const base = attribute('color', 'vec3')
            const drift = this.time_.mul(0.035)
            const bend = texture(perlin, place.mul(0.013).add(drift)).r.mul(0.12)
            const a = texture(voronoi, place.mul(0.055).add(drift).add(bend)).r
            const b = texture(voronoi, place.mul(0.071).sub(drift.mul(1.3)).add(0.4).add(bend)).r
            return base.add(vec3(0.4, 0.85, 0.75).mul(smoothstep(0.32, 0.95, a.mul(b).mul(1.9))).mul(0.3))
        })()
        this.sand = new MeshDefaultMaterial({ colorNode: colour, hasWater: false })
        const paint = (geometry, colour) => part(geometry, colour)
        const pieces = []
        const plane = new THREE.PlaneGeometry(460, 300, 92, 60).rotateX(- Math.PI / 2).translate(- 50, 0, 0)
        const { position } = plane.attributes
        for(let i = 0; i < position.count; i++)
        {
            const x = position.getX(i), z = position.getZ(i)
            const away = Math.max(0, Math.hypot(x, z) - DOME - 3)
            const swell = Math.sin(x * 0.075 + z * 0.03) * 1.3 + Math.sin(z * 0.09 - x * 0.04) * 1.5 + Math.abs(z) * 0.05
            // Below the tunnel, and flat under the dome
            const pipe = clamp((Math.abs(z) - 9) / 12, 0, 1)
            position.setY(i, Math.hypot(x, z) < DOME + 2 ? - 0.9 : Math.min(1, away / 14) * pipe * swell - 0.9)
        }
        pieces.push(paint(plane, '#e8a65e'))
        const mesh = new THREE.Mesh(mergeGeometries(pieces), this.sand)
        mesh.receiveShadow = true
        this.group.add(mesh)

        // Tiles of the city: rings around the tower, and eight streets
        const tiles = [ part(new THREE.CylinderGeometry(DOME, DOME, 0.5, 48), '#4a7ba8', [ 0, - 0.25, 0 ]) ]
        for(const [ a, b, colour ] of [ [ DOME - 5, DOME - 1.4, '#ffd9a0' ], [ 19, 22.5, '#ffd9a0' ], [ 12, 13, '#4f7fb0' ] ])
            tiles.push(part(new THREE.RingGeometry(a, b, 56).rotateX(- Math.PI / 2), colour, [ 0, 0.02, 0 ]))
        for(let i = 0; i < 8; i++)
            tiles.push(part(new THREE.PlaneGeometry(DOME - 25, 3.6).rotateX(- Math.PI / 2).translate((DOME - 25) / 2 + 21, 0.03, 0), '#ffd9a0', [ 0, 0, 0 ], [ 0, i / 8 * Math.PI * 2, 0 ]))
        const floor = new THREE.Mesh(mergeGeometries(tiles), this.sand)
        floor.receiveShadow = true
        this.group.add(floor)
        this.collide([ [ 0, - 2, 0, DOME * 2 + 6, 2, DOME * 2 + 6 ] ], 'floor', 0.4)

        // The wall of the dome, open to the tunnel
        const wall = []
        const count = 40
        for(let i = 0; i < count; i++)
        {
            const angle = i / count * Math.PI * 2
            if(Math.abs(angle - Math.PI) < 0.1)
                continue
            wall.push([ Math.cos(angle) * (DOME - 0.2), 0, Math.sin(angle) * (DOME - 0.2), 1, 14, DOME * Math.PI * 2 / count + 0.6, - angle ])
        }
        this.collide(wall)
    }

    // A floor from many triangles, for slopes
    addSlope(positions, indices, friction = 0.4)
    {
        this.game.objects.add(null, {
            type: 'fixed', friction, restitution: 0, position: this.origin.clone(), rotation: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI),
            colliders: [ { shape: 'trimesh', parameters: [ new Float32Array(positions), new Uint32Array(indices) ], category: 'floor' } ]
        })
    }

    addPost(x, z, radius, height, y = 0)
    {
        this.game.objects.add(null, { type: 'fixed', friction: 0.3, position: this.at(x, y + height / 2, z), colliders: [ { shape: 'cylinder', parameters: [ height / 2, radius ], category: 'object' } ] })
    }

    /**
     * Tunnel
     */
    setTunnel()
    {
        const steps = 44, from = TOP.x - 6, to = - DOME + 1.5
        const road = [], indices = [], colours = [], glass = [], glassIndices = []
        const at = (i) => { const x = from + (to - from) * i / steps; return [ x, DeepSea.getSlope(x) ] }
        for(let i = 0; i <= steps; i++)
        {
            const [ x, y ] = at(i)
            for(const z of [ - HALF, - HALF + 0.7, HALF - 0.7, HALF ])
                road.push(x, y + 0.02, z)
            for(let k = 0; k <= 12; k++)
            {
                const angle = - 0.55 + k / 12 * (Math.PI + 1.1)
                glass.push(x, y + 1.2 + Math.sin(angle) * PIPE, Math.cos(angle) * PIPE)
            }
            if(i === steps)
                continue
            for(let k = 0; k < 3; k++)
            {
                const a = i * 4 + k, b = a + 4
                indices.push(a, a + 1, b, b, a + 1, b + 1)
            }
            for(let k = 0; k < 12; k++)
            {
                const a = i * 13 + k, b = a + 13
                glassIndices.push(a, a + 1, b, b, a + 1, b + 1)
            }
        }
        this.addSlope(road, indices)
        const floor = new THREE.BufferGeometry()
        floor.setAttribute('position', new THREE.Float32BufferAttribute(road, 3))
        floor.setIndex(indices)
        const flat = floor.toNonIndexed()
        flat.computeVertexNormals()
        const light = new THREE.Color('#ffd9a0'), blue = new THREE.Color('#6fa7c4'), deep = new THREE.Color('#5f96b8')
        for(let i = 0; i < flat.attributes.position.count; i++)
            (Math.floor(i / 6) % 3 === 1 ? Math.floor(i / 18) % 2 ? blue : deep : light).toArray(colours, i * 3)
        flat.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3))
        const mesh = new THREE.Mesh(flat, this.sand)
        mesh.receiveShadow = true
        this.group.add(mesh)

        const pipe = new THREE.BufferGeometry()
        pipe.setAttribute('position', new THREE.Float32BufferAttribute(glass, 3))
        pipe.setIndex(glassIndices)
        pipe.computeVertexNormals()
        this.glassPieces = [ pipe ]

        // Rings of steel with light, and a rail on both sides
        const pieces = [], lights = [], walls = []
        for(let i = 0; i < steps; i++)
        {
            const [ x, y ] = at(i), [ x2, y2 ] = at(i + 1)
            const length = Math.hypot(x2 - x, y2 - y) + 0.06, tilt = Math.atan2(y2 - y, x2 - x)
            for(const side of [ - 1, 1 ])
            {
                pieces.push(box(length, 0.5, 0.4, i % 2 ? '#3f5f9a' : '#4a70ae', [ (x + x2) / 2, (y + y2) / 2 + 0.22, side * (HALF + 0.2) ], [ 0, 0, tilt ]))
                lights.push([ new THREE.BoxGeometry(length * 0.62, 0.1, 0.1).rotateZ(tilt).translate((x + x2) / 2, (y + y2) / 2 + 0.52, side * (HALF + 0.05)), i % 2 ? TEAL : BLUE ])
                walls.push([ (x + x2) / 2, 0, side * (HALF + 0.7), x2 - x + 0.1, 28, 1 ])
            }
            pieces.push(box(length, 0.7, HALF * 2 + 1.2, '#34508a', [ (x + x2) / 2, (y + y2) / 2 - 0.38, 0 ], [ 0, 0, tilt ]))
            if(i % 4 === 0)
                pieces.push(part(new THREE.TorusGeometry(PIPE + 0.1, 0.24, 5, 22, Math.PI + 1.1).rotateZ(- 0.55).rotateY(Math.PI / 2), '#e8eef4', [ x, y + 1.2, 0 ]))
            // Feet down to the sand
            if(i % 8 === 4 && y > 3)
                pieces.push(tube(0.7, 1, y + 1, 8, '#34508a', [ x, y / 2 - 0.9, 0 ]))
        }
        walls.push([ from - 0.5, 0, 0, 1, 28, 12 ])
        this.collide(walls)
        // The gate at the top
        pieces.push(box(1, 9, 13, '#34508a', [ from - 0.6, TOP.y + 4, 0 ]))
        this.addBoard(9, 2.2, 1024, (c, w, h) =>
        {
            c.fillStyle = '#14284e'
            c.fillRect(0, 0, w, h)
            c.fillStyle = '#7dffe6'
            c.textAlign = 'center'
            c.textBaseline = 'middle'
            c.font = '700 150px "Amatic SC", sans-serif'
            c.fillText('The Deep', w / 2, h / 2 + 6)
        }, { position: [ - DOME + 0.4, 10.4, 0 ], rotation: [ 0, - Math.PI / 2, 0 ], glow: 1.3 })
        this.add(pieces)
        this.addLight(lights)
    }

    /**
     * An old ship with a hole on both sides, where the tunnel goes through
     */
    setWreck()
    {
        const x = - 96, y = DeepSea.getSlope(x) - 6
        const wood = [ '#8a5a3c', '#7a4d34', '#96643f' ]
        const pieces = []
        // Along z: ribs and planks, open where the pipe is
        const width = (k) => 8.6 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(k), 2.6)), 0.6)
        for(let i = - 13; i <= 13; i++)
        {
            const z = i * 2, w = width(i / 14)
            const isOpen = Math.abs(z) < 9
            for(const side of [ - 1, 1 ])
            {
                if(!isOpen)
                    for(let p = 0; p < 7; p++)
                    {
                        if(this.next() < 0.12)
                            continue
                        const h = p / 6
                        pieces.push(box(0.4, 1.9, 2.05, wood[(p + i + 30) % 3], [ x + side * w * (0.42 + 0.58 * Math.sqrt(h)), y + 1 + p * 1.85, z ], [ 0, side * (width((i + 0.5) / 14) - width((i - 0.5) / 14)) * 0.42, - side * (1 - h) * 0.55 ]))
                    }
                pieces.push(box(0.55, isOpen ? 3 : 15, 0.5, '#5c3a2c', [ x + side * w * (isOpen ? 0.55 : 0.98), y + (isOpen ? 1 : 7), z + 1 ], [ 0, 0, - side * (isOpen ? 0.5 : 0.08) ]))
            }
            if(!isOpen && this.next() > 0.2)
                pieces.push(box(w * 1.9, 0.3, 1.8, wood[(i + 30) % 3], [ x, y + 11, z ]))
        }
        // Masts, one broken, with what is left of the sails
        for(const [ z, h, lean ] of [ [ - 17, 24, 0.12 ], [ 17, 15, - 0.2 ] ])
        {
            pieces.push(tube(0.34, 0.5, h, 8, '#6b4430', [ x, y + 10 + h / 2, z ], [ lean, 0, 0.06 ]))
            pieces.push(tube(0.2, 0.2, 13, 6, '#6b4430', [ x, y + 10 + h * 0.62, z + lean * h * 0.1 ], [ 0, 0, Math.PI / 2 + 0.08 ]))
            for(let k = 0; k < 4; k++)
                pieces.push(box(2.6, 4.6 - k % 2 * 1.7, 0.1, '#e6dcc6', [ x - 4.6 + k * 3, y + 7.4 + h * 0.62 + k % 2 * 0.8, z + 0.3 ], [ 0.1, 0, 0.08 ]))
        }
        pieces.push(tube(0.24, 0.4, 9, 6, '#6b4430', [ x, y + 13.4, - 29 ], [ 1.12, 0, 0 ]))
        this.add(pieces, { shadow: false })
        const lights = []
        for(const side of [ - 1, 1 ])
            for(const z of [ - 14, - 20, 14, 20 ])
                lights.push([ new THREE.SphereGeometry(0.42, 7, 5).translate(x + side * width(z / 28) * 0.99, y + 8, z), LIME ])
        this.addLight(lights)
        this.addBoard(9, 1.5, 1024, (c, w, h) =>
        {
            c.fillStyle = '#5c3a2c'
            c.fillRect(0, 0, w, h)
            c.fillStyle = '#ffe2a8'
            c.textAlign = 'center'
            c.textBaseline = 'middle'
            c.font = '700 120px "Amatic SC", sans-serif'
            c.fillText('S.S. Localhost', w / 2, h / 2 + 4)
        }, { position: [ x - 8.9, y + 13.4, - 13.5 ], rotation: [ 0, - Math.PI / 2, 0 ] })
    }

    /**
     * City
     */
    setDome()
    {
        const shell = new THREE.SphereGeometry(1, 40, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(DOME, ROOF, DOME).toNonIndexed()
        shell.deleteAttribute('uv')
        shell.computeVertexNormals()
        const pipe = this.glassPieces[0].toNonIndexed()
        pipe.computeVertexNormals()
        const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide })
        material.outputNode = Fn(() =>
        {
            const view = cameraPosition.sub(positionWorld).normalize()
            const rim = float(1).sub(abs(view.dot(normalWorld))).pow(2.2)
            const shine = sin(positionWorld.y.mul(0.5).add(positionWorld.x.mul(0.11)).add(this.time_.mul(0.4))).mul(0.5).add(0.5).pow(6).mul(0.08)
            return vec4(vec3(0.55, 0.95, 1), rim.mul(0.3).add(0.035).add(shine))
        })()
        const glass = new THREE.Mesh(mergeGeometries([ pipe, shell ]), material)
        glass.renderOrder = 3
        this.group.add(glass)

        const pieces = [], lights = []
        for(let i = 0; i < 10; i++)
        {
            const angle = (i + 0.5) / 10 * Math.PI * 2
            const curve = new THREE.CatmullRomCurve3(Array.from({ length: 9 }, (_, k) => { const a = k / 8 * Math.PI / 2; return new THREE.Vector3(Math.cos(angle) * Math.cos(a) * DOME, Math.sin(a) * ROOF, Math.sin(angle) * Math.cos(a) * DOME) }))
            pieces.push(part(new THREE.TubeGeometry(curve, 14, 0.42, 5), '#dfe9f2'))
        }
        for(const h of [ 0.34, 0.72 ])
            pieces.push(part(new THREE.TorusGeometry(DOME * Math.sqrt(1 - h * h), 0.34, 5, 44).rotateX(Math.PI / 2), '#dfe9f2', [ 0, ROOF * h, 0 ]))
        const base = new THREE.CylinderGeometry(DOME + 0.7, DOME + 1.3, 1.7, 44, 1, true, Math.PI * 1.5 + 0.13, Math.PI * 2 - 0.26)
        pieces.push(part(base, '#34508a', [ 0, 0.2, 0 ]), part(new THREE.CylinderGeometry(DOME - 0.5, DOME - 0.5, 1.5, 44, 1, true, Math.PI * 1.5 + 0.13, Math.PI * 2 - 0.26).scale(- 1, 1, 1), '#3f5f9a', [ 0, 0.3, 0 ]))
        lights.push([ new THREE.TorusGeometry(DOME - 0.3, 0.13, 4, 60, Math.PI * 2 - 0.3).rotateX(Math.PI / 2).rotateY(Math.PI - 0.15), TEAL ])
        for(const side of [ - 1, 1 ])
            pieces.push(box(2.4, 9.4, 1.8, '#dfe9f2', [ - DOME + 0.6, 4.6, side * 6.6 ]))
        pieces.push(box(2.2, 2.9, 14.8, '#34508a', [ - DOME + 1.8, 10.4, 0 ]))
        this.add(pieces, { shadow: false })
        this.addLight(lights)
    }

    // A ramp goes around it to the platform
    setTower()
    {
        const { inner, outer, height, turns, start } = TOWER
        const pieces = [], lights = [], positions = [], indices = []
        // The last steps are level: room to turn on to the platform
        const rising = 72, steps = 84
        for(let i = 0; i <= steps; i++)
        {
            const angle = start + i / rising * turns * Math.PI * 2, y = height * Math.min(1, i / rising)
            for(const r of [ inner - 0.3, outer ])
                positions.push(Math.cos(angle) * r, y, Math.sin(angle) * r)
            if(i === steps)
                continue
            const a = i * 2
            indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
            const middle = angle + turns * Math.PI / rising, r = (inner + outer) / 2
            const length = outer * turns * Math.PI * 2 / rising
            pieces.push(box(outer - inner + 0.5, 0.5, length + 0.12, i % 2 ? '#ffb46a' : '#ffc27f', [ Math.cos(middle) * r, y + (i < rising ? height / rising / 2 : 0) - 0.27, Math.sin(middle) * r ], [ 0, - middle, 0 ]))
            if(i > 5)
                pieces.push(box(0.3, 0.7, length + 0.1, '#dfe9f2', [ Math.cos(middle) * (outer + 0.1), y + 0.3, Math.sin(middle) * (outer + 0.1) ], [ 0, - middle, 0 ]))
            if(i % 3 === 0 && i > 5)
                lights.push([ new THREE.BoxGeometry(0.14, 0.14, length * 0.8).rotateY(- middle).translate(Math.cos(middle) * (outer + 0.28), y + 0.5, Math.sin(middle) * (outer + 0.28)), i % 2 ? PINK : WARM ])
            if(i % 9 === 0 && y > 2)
                pieces.push(tube(0.28, 0.4, y, 6, '#4a70ae', [ Math.cos(angle) * (outer - 0.6), y / 2 - 0.2, Math.sin(angle) * (outer - 0.6) ]))
        }
        // Platform on top, on the level of the last step
        const n = positions.length / 3
        positions.push(0, height, 0)
        for(let i = 0; i <= 28; i++)
            positions.push(Math.cos(i / 28 * Math.PI * 2) * (inner + 0.1), height, Math.sin(i / 28 * Math.PI * 2) * (inner + 0.1))
        for(let i = 0; i < 28; i++)
            indices.push(n, n + 2 + i, n + 1 + i)
        this.addSlope(positions, indices)
        this.addPost(0, 0, inner - 0.5, height - 0.4)

        pieces.push(tube(inner - 0.3, inner + 0.3, height, 20, '#4a86c4', [ 0, height / 2 - 0.3, 0 ]), part(new THREE.CylinderGeometry(inner + 0.2, inner - 0.2, 0.5, 28), '#ffd9a0', [ 0, height - 0.26, 0 ]))
        for(let row = 0; row < 3; row++)
            for(let i = 0; i < 10; i++)
            {
                const angle = i / 10 * Math.PI * 2 + row * 0.3
                const y = 2.4 + row * 3.2
                lights.push([ new THREE.SphereGeometry(0.62, 7, 5).scale(0.3, 1, 1).rotateY(- angle).translate(Math.cos(angle) * (inner + 0.02), y, Math.sin(angle) * (inner + 0.02)), (i + row) % 3 ? WARM : TEAL ])
            }
        // Four arms hold a shell of light above the platform
        for(let i = 0; i < 4; i++)
        {
            const angle = i * Math.PI / 2 + 0.6
            const curve = new THREE.CatmullRomCurve3([ [ 6.2, 0 ], [ 7.4, 4.4 ], [ 5, 8.4 ], [ 1.2, 10 ] ].map(([ r, y ]) => new THREE.Vector3(Math.cos(angle) * r, height + y, Math.sin(angle) * r)))
            pieces.push(part(new THREE.TubeGeometry(curve, 12, 0.26, 5), '#dfe9f2'))
        }
        pieces.push(part(new THREE.ConeGeometry(1.5, 2.2, 8), '#ff7f6a', [ 0, height + 12.6, 0 ]))
        lights.push([ new THREE.IcosahedronGeometry(1.7, 2).translate(0, height + 10.6, 0), [ 1.6, 3, 2.6 ] ])
        this.add(pieces)
        this.addLight(lights, this.group, 0)
    }

    // Houses like bubbles and shells
    setCity()
    {
        const pieces = [], lights = []
        HOUSES.forEach(([ x, z, r, colour, h ], i) =>
        {
            const turn = Math.atan2(- z, - x)
            const cos_ = Math.cos(turn), sin_ = Math.sin(turn)
            pieces.push(tube(r * 0.94, r, h * 0.6, 14, '#f4ead8', [ x, h * 0.3, z ]), part(new THREE.SphereGeometry(r * 1.06, 16, 7, 0, Math.PI * 2, 0, Math.PI / 2), colour, [ x, h * 0.6, z ], [ 0, 0, 0 ], [ 1, (h * 0.42) / r + 0.35, 1 ]))
            pieces.push(part(new THREE.TorusGeometry(r * 1.02, 0.2, 5, 20).rotateX(Math.PI / 2), '#4a70ae', [ x, h * 0.6, z ]), tube(r * 1.1, r * 1.16, 0.5, 14, '#4a70ae', [ x, 0.2, z ]))
            // Ribs of a shell on every second one
            if(i % 2)
                for(let k = 0; k < 7; k++)
                    pieces.push(part(new THREE.TorusGeometry(r * 1.08, 0.12, 4, 14, Math.PI).scale(1, (h * 0.42) / r + 0.35, 1), '#ffffff', [ x, h * 0.6, z ], [ 0, k / 7 * Math.PI, 0 ]))
            else
                pieces.push(tube(0.1, 0.14, 2.6, 5, '#dfe9f2', [ x, h + 2, z ]), ball(0.34, '#ffb02e', [ x, h + 3.4, z ]))
            // Door and windows look at the tower
            pieces.push(box(0.4, 2.7, 1.9, '#34508a', [ x + cos_ * r * 0.98, 1.35, z + sin_ * r * 0.98 ], [ 0, - turn, 0 ]))
            for(let k = 0; k < 6; k++)
            {
                const a = turn + (k < 3 ? - 1 : 1) * (0.62 + (k % 3) * 0.72)
                lights.push([ new THREE.SphereGeometry(0.6, 7, 5).scale(0.28, 1, 1).rotateY(- a).translate(x + Math.cos(a) * r * 0.97, h * 0.36, z + Math.sin(a) * r * 0.97), k % 3 === 1 ? TEAL : WARM ])
            }
            this.addPost(x, z, r, h * 0.6)
        })
        // The roof with a pearl is flat, with a rail
        const [ x, z, r, , h ] = HOUSES[3]
        pieces.push(tube(r * 0.86, r * 0.9, 0.5, 14, '#ffd9a0', [ x, 8, z ]))
        this.addPost(x, z, r * 0.88, 8.2 - h * 0.6, h * 0.6)

        // Lamps like sea flowers along the ring road
        for(let i = 0; i < 16; i++)
        {
            const angle = (i + 0.5) / 16 * Math.PI * 2
            const px = Math.cos(angle) * 24, pz = Math.sin(angle) * 24
            pieces.push(tube(0.09, 0.15, 3.4, 5, '#4a70ae', [ px, 1.7, pz ]), part(new THREE.ConeGeometry(0.75, 0.6, 7, 1, true).rotateX(Math.PI), '#ff8fbf', [ px, 3.6, pz ]))
            lights.push([ new THREE.IcosahedronGeometry(0.36, 1).translate(px, 3.8, pz), i % 2 ? WARM : PINK ])
        }
        // A small submarine on its stand, and the ring of the jets
        const sx = 47, sz = - 6
        pieces.push(part(new THREE.SphereGeometry(1, 14, 10), '#ffc52e', [ sx, 3, sz ], [ 0, 0.5, 0 ], [ 4.6, 1.9, 1.9 ]), tube(0.9, 1.1, 1.5, 10, '#ffb02e', [ sx, 5.2, sz ]), tube(0.12, 0.12, 1.6, 5, '#dfe9f2', [ sx + 0.3, 6.4, sz ]), box(0.7, 0.24, 0.24, '#dfe9f2', [ sx + 0.6, 7.2, sz ]))
        for(const k of [ - 1.6, 1.6 ])
            pieces.push(box(0.5, 1.6, 3.2, '#34508a', [ sx + k, 0.7, sz - k * 0.5 ], [ 0, 0.5, 0 ]))
        for(let k = 0; k < 4; k++)
            pieces.push(box(0.12, 2.3, 0.6, '#ff5a26', [ sx - 4.2, 3, sz + 2.3 ], [ k * Math.PI / 4, 0.5, 0 ]))
        for(const k of [ - 1.8, 0, 1.8 ])
            lights.push([ new THREE.SphereGeometry(0.55, 8, 5).translate(sx + k * 0.88 + 0.88, 3.3, sz - k * 0.48 + 1.55), TEAL ])
        this.addPost(sx, sz, 2.6, 5)
        for(const [ jx, jz ] of JETS)
        {
            pieces.push(tube(1.7, 2, 0.24, 16, '#34508a', [ jx, 0.12, jz ]))
            lights.push([ new THREE.TorusGeometry(1.55, 0.13, 5, 20).rotateX(Math.PI / 2).translate(jx, 0.27, jz), TEAL ], [ new THREE.CylinderGeometry(0.62, 0.62, 0.08, 12).translate(jx, 0.24, jz), BLUE ])
        }
        this.add(pieces)
        this.addLight(lights, this.group, 0)
    }

    /**
     * Corals
     */
    setReef()
    {
        const pieces = [], lights = []
        const colours = [ [ '#ff5f7e', PINK ], [ '#ffb02e', WARM ], [ '#9b5cff', [ 1.7, 0.7, 3.2 ] ], [ '#2fe0c0', TEAL ], [ '#ff8a4c', [ 3.2, 0.9, 0.3 ] ] ]
        const coral = (x, y, z, size, kind) =>
        {
            const [ colour, shine ] = colours[kind % 5]
            const turn = this.next() * 6.28
            if(kind % 3 === 0)          // Branches with lights at the ends
                for(let k = 0; k < 6; k++)
                {
                    const a = turn + k * 1.05, lean = 0.25 + this.next() * 0.55, l = size * (1.3 + this.next())
                    pieces.push(tube(0.09 * size, 0.2 * size, l, 5, colour, [ x + Math.cos(a) * Math.sin(lean) * l / 2, y + Math.cos(lean) * l / 2, z + Math.sin(a) * Math.sin(lean) * l / 2 ], [ Math.sin(a) * lean, 0, - Math.cos(a) * lean ]))
                    lights.push([ new THREE.OctahedronGeometry(0.17 * size).translate(x + Math.cos(a) * Math.sin(lean) * l, y + Math.cos(lean) * l, z + Math.sin(a) * Math.sin(lean) * l), shine ])
                }
            else if(kind % 3 === 1)     // Fans
                for(let k = 0; k < 3; k++)
                    pieces.push(part(new THREE.CylinderGeometry(size * (1.1 - k * 0.22), size * 0.2, 0.14, 9, 1, false, 0, Math.PI).rotateX(Math.PI / 2), colour, [ x + k * 0.35 * size, y + size * 0.2, z + k * 0.3 * size ], [ 0, turn + k * 0.7, 0 ], [ 1, 1.5, 1 ]))
            else                        // Tubes that glow inside
                for(let k = 0; k < 5; k++)
                {
                    const a = turn + k * 1.26, h = size * (0.7 + this.next() * 1.1), px = x + Math.cos(a) * size * 0.45, pz = z + Math.sin(a) * size * 0.45
                    pieces.push(tube(0.27 * size, 0.2 * size, h, 7, colour, [ px, y + h / 2, pz ]))
                    lights.push([ new THREE.CylinderGeometry(0.18 * size, 0.18 * size, 0.05, 7).translate(px, y + h + 0.02, pz), shine ])
                }
        }
        // Along the tunnel, on both sides
        for(let i = 0; i < 74; i++)
        {
            const x = - 152 + this.next() * 96, side = i % 2 ? 1 : - 1
            const z = side * (11.5 + this.next() * this.next() * 26)
            if(Math.abs(x + 96) < 11 || Math.hypot(x, z) < DOME + 4)
                continue
            coral(x, - 0.9 + Math.abs(z) * 0.02, z, 1.1 + this.next() * 1.9, i)
        }
        // Around the dome
        for(let i = 0; i < 40; i++)
        {
            const a = this.next() * 6.28, r = DOME + 5 + this.next() * 22
            if(Math.cos(a) * r > - 58 || Math.abs(Math.sin(a) * r) > 14)
                coral(Math.cos(a) * r, - 0.9, Math.sin(a) * r, 1.4 + this.next() * 2.2, i + 1)
        }
        // Gardens in the city, one with a way in to what is hidden there
        for(let i = 0; i < 13; i++)
        {
            const a = 0.3 + i / 13 * 5.7
            coral(- 33 + Math.cos(a) * 4.6, 0, - 21.5 + Math.sin(a) * 4.6, 1.1 + i % 3 * 0.3, i)
            this.addPost(- 33 + Math.cos(a) * 4.6, - 21.5 + Math.sin(a) * 4.6, 0.7, 2.4)
        }
        for(const [ x, z ] of [ [ 34, 33 ], [ 40, 29 ], [ 50, 19 ], [ 48, 26 ], [ - 40, 26 ], [ - 45, 18 ], [ - 36, 34 ], [ 10, - 27 ], [ 14, - 21 ], [ 33, - 37 ], [ 37, - 34 ], [ - 44, - 14 ], [ 0, 45 ], [ 6, 47 ] ])
        {
            coral(x, 0, z, 1.3 + this.next() * 0.6, Math.floor(this.next() * 9))
            this.addPost(x, z, 0.8, 2)
        }
        // Bones of a whale that nobody remembers: seven arches to ride through
        for(let i = 0; i < 8; i++)
        {
            const x = 4 + i * 2.6, s = 2.9 - Math.abs(i - 3) * 0.24
            pieces.push(part(new THREE.TorusGeometry(s, 0.2, 5, 12, Math.PI), '#fff3dc', [ x, 0, - 47.5 ], [ 0, Math.PI / 2, 0 ], [ 1, 1.25, 1 ]))
        }
        for(let i = 0; i < 60; i++)
        {
            const a = this.next() * 6.28, r = i < 40 ? DOME + 3 + this.next() * 40 : 0
            if(r)
                pieces.push(part(new THREE.DodecahedronGeometry(0.8 + this.next() * 2.4), i % 2 ? '#5a6fb0' : '#6d5ca8', [ Math.cos(a) * r - (i % 3 ? 0 : 60), - 0.7, Math.sin(a) * r + (Math.abs(Math.sin(a) * r) < 12 ? 22 : 0) ], [ i, i * 2, 0 ], [ 1.3, 0.8, 1 ]))
        }
        this.add(pieces, { shadow: false })
        this.addLight(lights, this.group, 0)
    }

    /**
     * Life. Each animal is eight numbers: middle and size of its round, speed, moment, scale
     */
    setSwimmers()
    {
        const flat = (list) => mergeGeometries(list)
        // Head at + x
        const body = (length, width, height, colour, belly, sides = 10, rows = 9) =>
        {
            const geometry = new THREE.SphereGeometry(1, sides, rows).rotateZ(- Math.PI / 2)
            const { position } = geometry.attributes
            for(let i = 0; i < position.count; i++)
            {
                const x = position.getX(i), thin = x < 0 ? Math.pow(1 + x, 0.75) * 0.9 + 0.1 : 1
                position.setXYZ(i, x * length, position.getY(i) * height * thin * (position.getY(i) < 0 ? 0.85 : 1), position.getZ(i) * width * thin)
            }
            const piece = part(geometry, colour)
            const under = new THREE.Color(belly), { position: p, color: c } = piece.attributes
            for(let i = 0; i < p.count; i += 3)
                if((p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3 < - height * 0.3)
                    for(let k = 0; k < 3; k++)
                        c.setXYZ(i + k, under.r, under.g, under.b)
            return piece
        }
        const whale = flat([
            body(7, 2.1, 1.9, '#3f6fc4', '#d9ecf5', 12, 10),
            ...[ - 1, 1 ].map(s => part(new THREE.ConeGeometry(0.9, 3.6, 4).scale(1, 1, 0.2).rotateZ(1.2), '#355fae', [ 1.4, - 0.9, s * 2.6 ], [ s * 1.15, s * - 0.5, 0 ])),
            ...[ - 1, 1 ].map(s => part(new THREE.ConeGeometry(1, 3.2, 4).scale(1, 1, 0.2).rotateX(s * Math.PI / 2), '#355fae', [ - 7.4, 0.1, s * 1.5 ], [ 0, s * 0.45, 0 ])),
            part(new THREE.ConeGeometry(0.6, 1.2, 4).scale(1, 1, 0.3), '#355fae', [ - 2.4, 1.75, 0 ], [ 0, 0, 0.6 ]),
            ...[ - 1, 1 ].flatMap(s => [ ball(0.2, '#fff6e6', [ 4.7, 0.1, s * 1.5 ]), ball(0.13, '#1d1721', [ 4.86, 0.1, s * 1.62 ]) ])
        ])
        const fish = flat([ body(0.55, 0.13, 0.27, '#ffffff', '#ffffff', 6, 5), part(new THREE.ConeGeometry(0.3, 0.36, 3).scale(1, 1, 0.16).rotateZ(- Math.PI / 2), '#ffffff', [ - 0.66, 0, 0 ]) ])
        const manta = flat([ body(1.6, 0.7, 0.36, '#5b4bb8', '#e8e2ff', 8, 6), ...[ - 1, 1 ].map(s => part(new THREE.ConeGeometry(1.1, 2.6, 3).scale(1, 1, 0.13).rotateX(s * Math.PI / 2), '#5b4bb8', [ 0.1, 0.02, s * 1.6 ])), tube(0.03, 0.08, 2.2, 4, '#5b4bb8', [ - 2.4, 0, 0 ], [ 0, 0, Math.PI / 2 ]) ])

        const material = new MeshDefaultMaterial({ colorNode: Fn(() =>
        {
            const hue = attribute('way', 'vec4').w
            const paint = attribute('color', 'vec3')
            // Fish have a colour of their own, by school
            const school = vec3(sin(hue.mul(6.28)).mul(0.4).add(0.6), sin(hue.mul(6.28).add(2.1)).mul(0.3).add(0.42), sin(hue.mul(6.28).add(4.2)).mul(0.4).add(0.5))
            return mix(paint, paint.mul(school), hue.greaterThan(0).select(float(1), float(0)))
        })(), hasWater: false, hasDropShadows: false, hasLightBounce: false, normalNode: varying(Fn(() =>
        {
            const round = attribute('round', 'vec4'), way = attribute('way', 'vec4')
            const angle = this.time_.mul(way.x).div(round.z).add(way.y)
            const heading = angle.add(way.x.sign().mul(Math.PI / 2))
            const n = normalLocal
            const x = n.x.mul(cos(heading)).sub(n.z.mul(sin(heading))), z = n.x.mul(sin(heading)).add(n.z.mul(cos(heading)))
            return vec3(x.negate(), n.y, z.negate())
        })()) })
        material.positionNode = Fn(() =>
        {
            const round = attribute('round', 'vec4'), way = attribute('way', 'vec4')
            const size = way.z
            const angle = this.time_.mul(way.x).div(round.z).add(way.y)
            const heading = angle.add(way.x.sign().mul(Math.PI / 2))
            const point = positionLocal.mul(size).toVar()
            // The tail swings: whales up and down, fish from side to side
            const isWhale = way.w.equal(0)
            const back = smoothstep(size.mul(2.5), size.mul(- 7), point.x)
            const swing = sin(this.time_.mul(isWhale.select(float(1.5), float(9))).add(way.y.mul(9)).add(point.x.div(size).mul(isWhale.select(float(0.28), float(3)))))
            point.y.addAssign(isWhale.select(swing.mul(back.mul(back)).mul(size).mul(2.4), float(0)))
            point.z.addAssign(isWhale.select(float(0), swing.mul(size).mul(0.12)))
            const x = point.x.mul(cos(heading)).sub(point.z.mul(sin(heading))), z = point.x.mul(sin(heading)).add(point.z.mul(cos(heading)))
            const bob = sin(this.time_.mul(0.5).add(way.y.mul(3))).mul(isWhale.select(float(1.6), float(0.4)))
            return vec3(x.add(round.x).add(cos(angle).mul(round.z)), point.y.add(round.w).add(bob), z.add(round.y).add(sin(angle).mul(round.z)))
        })()

        const addAll = (model, list) =>
        {
            const geometry = new THREE.InstancedBufferGeometry()
            for(const name of [ 'position', 'normal', 'color' ])
                geometry.setAttribute(name, model.attributes[name])
            geometry.setAttribute('round', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap(item => item.slice(0, 4))), 4))
            geometry.setAttribute('way', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap(item => item.slice(4))), 4))
            geometry.instanceCount = list.length
            const mesh = new THREE.Mesh(geometry, material)
            mesh.frustumCulled = false
            this.group.add(mesh)
        }
        // One round is over the tunnel, the others around the city
        addAll(whale, [ [ - 100, 12, 34, 29, 4.2, 1.2, 1.25, 0 ], [ - 128, - 41, 22, 12, - 3.4, 2.4, 1, 0 ], [ 0, 0, 82, 17, 5, 0.4, 1.7, 0 ], [ 0, 0, 80, 14, 5, 0.68, 0.75, 0 ], [ 0, 0, 76, 27, - 4.4, 3.4, 1.4, 0 ] ])
        const fishes = []
        const school = (x, z, radius, y, count, speed, hue, wide = 3) =>
        {
            const start = this.next() * 6.28
            for(let i = 0; i < count; i++)
                fishes.push([ x + (this.next() - 0.5) * wide, z + (this.next() - 0.5) * wide, radius + (this.next() - 0.5) * wide, y + (this.next() - 0.5) * wide * 0.8, speed, start + this.next() * wide * 2.6 / radius, 0.8 + this.next() * 0.7, hue ])
        }
        school(- 132, 23, 11, 15, 34, 4.4, 0.05)
        school(- 114, - 25, 13, 9, 34, - 4, 0.62)
        school(- 78, - 26, 13, 5, 36, 4.6, 0.95)
        school(- 96, 0, 19, 23, 26, - 3.6, 0.2)
        school(0, 0, 66, 14, 46, 5, 0.1, 6)
        school(0, 0, 64, 16, 40, - 5, 0.55, 6)
        school(40, 40, 22, 26, 26, 4, 0.85, 4)
        addAll(fish, fishes)
        addAll(manta, [ [ - 122, 0, 17, 22, 3.6, 0.5, 1.3, 0.001 ], [ - 122, 0, 17, 21, 3.6, 0.9, 0.9, 0.001 ], [ 10, 0, 50, 37, 4, 2, 1.8, 0.001 ], [ - 20, 0, 45, 39, - 4, 4, 1.5, 0.001 ] ])
    }

    setJellies()
    {
        const bell = new THREE.SphereGeometry(1, 9, 5, 0, Math.PI * 2, 0, Math.PI * 0.55)
        const pieces = [ bell ]
        for(let i = 0; i < 6; i++)
        {
            const a = i / 6 * Math.PI * 2
            pieces.push(new THREE.PlaneGeometry(0.16, 2.6, 1, 5).translate(0, - 1.4, 0).rotateY(a).translate(Math.cos(a) * 0.55, 0, Math.sin(a) * 0.55))
        }
        const model = mergeGeometries(pieces.map(piece => { const g = piece.index ? piece.toNonIndexed() : piece; g.deleteAttribute('uv'); return g }))
        const geometry = new THREE.InstancedBufferGeometry()
        geometry.setAttribute('position', model.attributes.position)
        geometry.setAttribute('normal', model.attributes.normal)
        const list = []
        for(let i = 0; i < 34; i++)
        {
            const isNear = i < 18
            const a = this.next() * 6.28, r = DOME + 6 + this.next() * 16
            list.push(...isNear ? [ - 150 + this.next() * 88, 4 + this.next() * 17, (i % 2 ? 1 : - 1) * (11 + this.next() * 14) ] : [ Math.cos(a) * r, 5 + this.next() * 20, Math.sin(a) * r ], this.next())
        }
        geometry.setAttribute('place', new THREE.InstancedBufferAttribute(new Float32Array(list), 4))
        geometry.instanceCount = list.length / 4
        const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })
        const place = attribute('place', 'vec4')
        const beat = sin(this.time_.mul(2).add(place.w.mul(40)))
        material.positionNode = Fn(() =>
        {
            const point = positionLocal.toVar()
            const isArm = smoothstep(0, - 0.4, point.y)
            point.xz.mulAssign(beat.mul(0.16).mul(float(1).sub(isArm.mul(0.6))).add(1))
            point.x.addAssign(sin(point.y.mul(2.4).add(this.time_.mul(2.2)).add(place.w.mul(20))).mul(0.24).mul(isArm))
            return point.mul(place.w.mul(0.8).add(0.8)).add(place.xyz).add(vec3(0, beat.mul(- 0.25).add(sin(this.time_.mul(0.25).add(place.w.mul(9))).mul(2)), 0))
        })()
        material.outputNode = Fn(() =>
        {
            const colour = mix(vec3(1.1, 0.35, 1), vec3(0.25, 1, 1.1), varying(fract(place.w.mul(7))))
            const rim = float(1).sub(abs(cameraPosition.sub(positionWorld).normalize().dot(normalWorld))).pow(1.5)
            return vec4(colour.mul(rim.mul(0.8).add(0.3)), float(0.75))
        })()
        const mesh = new THREE.Mesh(geometry, material)
        mesh.frustumCulled = false
        mesh.renderOrder = 4
        this.group.add(mesh)
    }

    setKelp()
    {
        const blade = new THREE.PlaneGeometry(0.9, 1, 1, 7).translate(0, 0.5, 0)
        const model = mergeGeometries([ blade, blade.clone().rotateY(Math.PI / 2) ]).toNonIndexed()
        const { position } = model.attributes
        for(let i = 0; i < position.count; i++)
        {
            const y = position.getY(i), wide = (1 - y * 0.75) * (Math.round(y * 7) % 2 ? 1 : 0.55)
            position.setX(i, position.getX(i) * wide)
            position.setZ(i, position.getZ(i) * wide)
        }
        const list = []
        for(let i = 0; i < 150; i++)
        {
            const isPath = i < 90, a = this.next() * 6.28, r = DOME + 4 + this.next() * 26
            const x = isPath ? - 156 + this.next() * 96 : Math.cos(a) * r, z = isPath ? (i % 2 ? 1 : - 1) * (10 + this.next() * 26) : Math.sin(a) * r
            if(Math.hypot(x, z) > DOME + 3 && (Math.abs(z) > 9.4 || x > 0) && Math.abs(x + 96) > 10)
                list.push(x, - 1, z, 5 + this.next() * 11)
        }
        const geometry = new THREE.InstancedBufferGeometry()
        geometry.setAttribute('position', position)
        geometry.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(position.count).fill([ 0, 1, 0 ]).flat(), 3))
        geometry.setAttribute('place', new THREE.InstancedBufferAttribute(new Float32Array(list), 4))
        geometry.instanceCount = list.length / 4
        const place = attribute('place', 'vec4')
        const material = new MeshDefaultMaterial({ colorNode: varying(mix(vec3(0.02, 0.13, 0.1), vec3(0.07, 0.24, 0.05), positionLocal.y)), side: THREE.DoubleSide, hasWater: false, hasDropShadows: false, hasLightBounce: false })
        material.positionNode = Fn(() =>
        {
            const h = positionLocal.y
            const sway = sin(this.time_.mul(0.9).add(place.x).add(h.mul(3))).mul(h.mul(h)).mul(1.7)
            return vec3(positionLocal.x.add(sway).add(place.x), h.mul(place.w).add(place.y), positionLocal.z.add(cos(this.time_.mul(0.7).add(place.z)).mul(h.mul(h)).mul(1.1)).add(place.z))
        })()
        const mesh = new THREE.Mesh(geometry, material)
        mesh.frustumCulled = false
        this.group.add(mesh)
    }

    // Rising from the jets and from the sand, always turned to the camera
    setBubbles()
    {
        const geometry = new THREE.InstancedBufferGeometry()
        const plane = new THREE.PlaneGeometry(1, 1)
        geometry.setIndex(plane.index)
        geometry.setAttribute('position', plane.attributes.position)
        geometry.setAttribute('uv', plane.attributes.uv)
        const list = []
        for(const [ x, z ] of JETS)
            for(let i = 0; i < 26; i++)
                list.push(x + (this.next() - 0.5) * 2.2, z + (this.next() - 0.5) * 2.2, this.next(), 11)
        for(let i = 0; i < 26; i++)
        {
            const x = - 150 + i * 3.6, side = i % 2 ? 1 : - 1, z = side * (10 + this.next() * 9)
            for(let k = 0; k < 7; k++)
                list.push(x + this.next(), z + this.next(), this.next(), 30)
        }
        geometry.setAttribute('place', new THREE.InstancedBufferAttribute(new Float32Array(list), 4))
        geometry.instanceCount = list.length / 4
        const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false })
        const place = attribute('place', 'vec4')
        material.positionNode = Fn(() =>
        {
            const rise = fract(place.z.add(this.time_.mul(3.2).div(place.w)))
            const size = fract(place.z.mul(17.3)).mul(0.3).add(0.12).mul(smoothstep(0, 0.1, rise)).mul(smoothstep(1, 0.92, rise))
            const middle = vec3(place.x.add(sin(rise.mul(20).add(place.z.mul(30))).mul(0.25)), rise.mul(place.w), place.y)
            // The group is turned by half a circle: right and up of the camera, seen from there
            const away = cameraPosition.sub(vec3(this.origin.x, 0, this.origin.z)).mul(vec3(- 1, 1, - 1)).sub(middle).normalize()
            const right = vec3(away.z, 0, away.x.negate()).normalize()
            const up = away.cross(right)
            return middle.add(right.mul(positionLocal.x.mul(size))).add(up.mul(positionLocal.y.mul(size)))
        })()
        material.outputNode = Fn(() =>
        {
            const point = uv().sub(0.5).mul(2)
            const r = point.length()
            r.greaterThan(1).discard()
            const shine = smoothstep(0.35, 0.1, point.sub(vec2(- 0.35, 0.4)).length())
            return vec4(vec3(0.75, 1, 1), smoothstep(0.55, 1, r).mul(0.55).add(shine.mul(0.9)).add(0.08))
        })()
        const mesh = new THREE.Mesh(geometry, material)
        mesh.frustumCulled = false
        mesh.renderOrder = 5
        this.group.add(mesh)
    }

    // Light from above
    setRays()
    {
        const pieces = []
        for(let i = 0; i < 15; i++)
        {
            const x = i < 9 ? - 152 + i * 12 : - 40 + (i - 9) * 17, z = (i * 37 % 60) - 30
            const ray = new THREE.PlaneGeometry(4 + i % 3 * 3, 62).rotateZ(0.32).rotateY(i * 0.35 - 0.6).translate(x, 24, z)
            pieces.push(ray)
        }
        const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })
        material.outputNode = Fn(() =>
        {
            const side = uv().x.mul(2).sub(1)
            const flicker = sin(this.time_.mul(0.5).add(positionWorld.x.mul(0.2))).mul(0.3).add(0.7)
            const near = smoothstep(6, 26, cameraPosition.sub(positionWorld).length())
            return vec4(vec3(0.5, 0.95, 1), float(1).sub(side.mul(side)).mul(uv().y.pow(1.4)).mul(flicker).mul(near).mul(0.2))
        })()
        const mesh = new THREE.Mesh(mergeGeometries(pieces), material)
        mesh.renderOrder = 2
        this.group.add(mesh)
    }

    /**
     * Pearls
     */
    setPearls()
    {
        // An open shell with the pearl on it
        const shell = (y, tilt, colour) => part(new THREE.SphereGeometry(0.75, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.42, 1), colour, [ 0, y, 0 ], [ 0, 0, tilt ])
        const model = mergeGeometries([ shell(0.05, Math.PI, '#ff8fbf'), shell(0.75, 1.1, '#ffb3d1').translate(- 0.55, 0, 0), ball(0.36, '#ffffff', [ 0.06, 0.62, 0 ]) ])
        model.setAttribute('tint', new THREE.Float32BufferAttribute(new Float32Array(model.attributes.position.count * 3).fill(1.6), 3))
        this.pearls = new THREE.InstancedMesh(model, this.material, PEARLS.length)
        this.pearls.frustumCulled = false
        this.group.add(this.pearls)
        this.dummy_ = new THREE.Object3D()
        this.places = PEARLS.map(({ x, y, z, isTunnel }) => ({ x, y: isTunnel ? DeepSea.getSlope(x) : y, z }))
    }

    reset()
    {
        this.jetRest = 0
        this.worlds.setGoal(this.found.size === PEARLS.length ? 'The city below the sea' : 'Find the hidden pearls', this.found.size, PEARLS.length)
    }

    stop()
    {
        this.sounds.stop()
    }

    take(index)
    {
        const { x, y, z } = this.places[index]
        this.found.add(index)
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify([ ...this.found ])) } catch(error) {}
        const { size } = this.found
        this.sound(`note${size}`)
        this.sound('coin')
        this.burst('volt', x, y + 0.6, z, 18, 6, 8)
        this.game.haptics?.play('coin')
        this.game.upgrades.earn(15)
        this.worlds.setGoal('Find the hidden pearls', size, PEARLS.length)
        if(size < PEARLS.length)
            return this.say(`Pearl ${size} of ${PEARLS.length}`, 1.3)
        this.say('All pearls!', 2)
        this.sound('fanfare')
        this.sounds.play('song')
        this.game.world.confetti?.pop(this.game.player.position.clone())
        this.worlds.showCard({
            title: 'The deep is yours', text: 'You found all seven pearls. The whales sing for you, and the light of the tower stays on.', isGold: true, facts: [],
            buttons: [ { label: 'Ride on', isMain: true }, { label: 'Leave', action: () => { this.worlds.leave() } } ]
        })
    }

    update(delta, local)
    {
        this.time += delta
        this.sounds.update()

        const { dummy_: dummy, pearls } = this
        this.places.forEach((place, index) =>
        {
            const isFound = this.found.has(index)
            if(!isFound && Math.hypot(place.x - local.x, place.z - local.z) < 1.9 && Math.abs(place.y + 0.6 - local.y) < 2)
                this.take(index)
            dummy.position.set(place.x, place.y + 0.12, place.z)
            dummy.rotation.y = this.time * 0.9 + index
            dummy.scale.setScalar(isFound ? 0.0001 : 1.15)
            dummy.updateMatrix()
            pearls.setMatrixAt(index, dummy.matrix)
        })
        pearls.instanceMatrix.needsUpdate = true

        // Up with the bubbles
        this.jetRest -= delta
        if(this.jetRest <= 0 && local.y < 2.4)
            for(const [ x, z ] of JETS)
                if(Math.hypot(x - local.x, z - local.z) < 1.9)
                {
                    this.jetRest = 0.8
                    this.game.world.arena.pushPlayer(0, 14.5, 0)
                    this.sound('bounce')
                    this.sounds.play('bubbles')
                    this.burst('splash', x, 0.4, z, 14, 5, 12)
                    this.game.haptics?.play('boost')
                }
    }
}
