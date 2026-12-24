import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Game } from '../Game.js'
import layout from '../../data/cityLayout.json'

const RED = [ 3, 0.32, 0.12 ], PINK = [ 3, 0.35, 1.3 ], CYAN = [ 0.3, 1.7, 3 ], GOLD = [ 3, 1.5, 0.35 ], WARM = [ 2.2, 1.5, 0.75 ]
const LINE = [ 0.85, 0.82, 0.78 ]
const WALLS = [ '#6a6470', '#7c6a62', '#4e5468', '#8a7f78', '#5d4a56', '#73757e' ]
const VERMILION = '#e23a1e', INK = '#241c2c', TILE = '#2f3a4c', STEEL = '#8d8a96'
const STREETS_X = [ 140, 168, 196, 224, 252 ], STREETS_Z = [ - 136, - 92, - 48 ]
const FRONT = { [ - 147 ]: 1, [ - 127 ]: - 1, [ - 101 ]: 1, [ - 83 ]: - 1, [ - 57 ]: 1 }      // Side of the closest street
const GLOW = - 2, WET = - 1
const UP = new THREE.Vector3(0, 1, 0)

/**
 * Neon City, a Japanese night of signs and drifting cars, loaded by CityGate.js.
 * Everything that doesn't move is three meshes: walls, neon and signs. The signs are made by scripts/signs.py.
 */
export class City
{
    constructor(gate)
    {
        this.game = Game.getInstance()
        this.gate = gate
        this.group = new THREE.Group()
        this.group.name = 'city'
        this.pads = []
        this.solids = []
        this.dummy = new THREE.Object3D()
        this.count = 0
    }

    // In small steps, so the game keeps moving
    async build()
    {
        const steps = [
            () => { this.start() },
            ...layout.towers.map(item => () => { this.addTower(item) }),
            ...layout.roofs.map(item => () => { this.addRoof(item) }),
            ...layout.ramps.map(item => () => { this.addRamp(item) }),
            () => { this.addStreets() },
            () => { this.addPoles() },
            () => { this.addLanterns() },
            () => { this.addTorii(168, - 27, 0) },
            () => { this.addTorii(124, - 28, 0.55) },
            () => { this.addRadioTower(196, - 172) },
            () => { this.addShops() },
            () => { this.finish('walls') },
            () => { this.finish('neon') },
            () => { this.finish('signs') },
            () => { this.setRings() },
            () => { this.setCars() }
        ]
        const letters = new THREE.TextureLoader().loadAsync('city/signs.webp')
        let start = performance.now()
        for(const step of steps)
        {
            step()
            if(performance.now() - start > 4)
            {
                await new Promise(resolve => setTimeout(resolve, 8))
                start = performance.now()
            }
        }

        const map = await letters
        map.colorSpace = THREE.SRGBColorSpace
        map.anisotropy = 4
        this.gate.letters.value = map

        // To the graphics card one after the other
        this.game.scene.add(this.group)
        for(const mesh of [ ...this.group.children ])
        {
            mesh.visible = true
            await new Promise(resolve => setTimeout(resolve, 30))
        }
    }

    start()
    {
        this.parts = { walls: [], neon: [], signs: [] }
    }

    /**
     * Pieces
     */
    addWall(x, y, z, w, h, d, colour, lit = 0)
    {
        const geometry = new THREE.BoxGeometry(w, h, d)
        const { uv, normal, position } = geometry.attributes
        const c = new THREE.Color(colour)
        const count = position.count
        const colors = new Float32Array(count * 3), seeds = new Float32Array(count * 2)
        const seed = (this.count++ * 0.618) % 1
        for(let i = 0; i < count; i++)
        {
            const isTop = Math.abs(normal.getY(i)) > 0.5
            uv.setXY(i, uv.getX(i) * (Math.abs(normal.getX(i)) > 0.5 ? d : w), uv.getY(i) * h)
            colors.set([ c.r, c.g, c.b ], i * 3)
            seeds.set([ seed, isTop ? 0 : lit ], i * 2)
        }
        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
        geometry.setAttribute('seed', new THREE.BufferAttribute(seeds, 2))
        geometry.translate(x, y + h / 2, z)
        this.parts.walls.push(geometry)
    }

    // Any shape, painted. "kind" is explained in CityGate.js
    addPart(geometry, colour, kind = 0)
    {
        if(geometry.index)
            geometry = geometry.toNonIndexed()
        geometry.computeVertexNormals()
        const { count } = geometry.attributes.position
        const c = Array.isArray(colour) ? { r: colour[0], g: colour[1], b: colour[2] } : new THREE.Color(colour)
        const colors = new Float32Array(count * 3), seeds = new Float32Array(count * 2)
        for(let i = 0; i < count; i++)
        {
            colors.set([ c.r, c.g, c.b ], i * 3)
            seeds[i * 2 + 1] = kind
        }
        geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2))
        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
        geometry.setAttribute('seed', new THREE.BufferAttribute(seeds, 2))
        geometry.setIndex([ ...Array(count).keys() ])
        this.parts.walls.push(geometry)
    }

    addBox(x, y, z, w, h, d, colour, kind = 0, rotation = null)
    {
        const geometry = new THREE.BoxGeometry(w, h, d)
        if(rotation)
            geometry.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rotation)))
        geometry.translate(x, y, z)
        this.addPart(geometry, colour, kind)
    }

    // From one point to another
    addBeam(a, b, thickness, colour, kind = 0)
    {
        const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b)
        const line = to.clone().sub(from)
        const geometry = new THREE.BoxGeometry(thickness, line.length(), thickness)
        geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, line.normalize()))
        geometry.translate(...from.add(to).multiplyScalar(0.5).toArray())
        this.addPart(geometry, colour, kind)
    }

    addNeon(x, y, z, w, h, d, colour, beat = 0, rotation = null)
    {
        const geometry = new THREE.BoxGeometry(w, h, d)
        geometry.deleteAttribute('uv')
        geometry.deleteAttribute('normal')
        const { count } = geometry.attributes.position
        const colors = new Float32Array(count * 3)
        for(let i = 0; i < count; i++)
            colors.set(colour, i * 3)
        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
        geometry.setAttribute('beat', new THREE.BufferAttribute(new Float32Array(count).fill(beat), 1))
        if(rotation)
            geometry.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rotation)))
        geometry.translate(x, y, z)
        this.parts.neon.push(geometry)
    }

    // Neon around the top of a building
    addRim(x, y, z, w, d, colour, thickness = 0.16, beat = 0)
    {
        for(const side of [ - 1, 1 ])
        {
            this.addNeon(x, y, z + side * d / 2, w + thickness, thickness, thickness, colour, beat)
            this.addNeon(x + side * w / 2, y, z, thickness, thickness, d + thickness, colour, beat)
        }
    }

    // kind: 'tall' ( 16 of them ), 'wide' ( 8 ) or 'board' ( 2 )
    addSign(kind, index, x, y, z, height, rotation = 0, isDouble = false)
    {
        const ratio = { tall: 0.25, wide: 4, board: 1 }[kind]
        const [ u, v, du, dv ] = {
            tall: [ index % 8 / 16, 0.5 - Math.floor(index / 8) * 0.5, 1 / 16, 0.5 ],
            wide: [ 0.5 + index % 2 * 0.25, 0.875 - Math.floor(index / 2) * 0.125, 0.25, 0.125 ],
            board: [ 0.5 + index * 0.25, 0, 0.25, 0.5 ]
        }[kind]
        for(const side of isDouble ? [ 0, 1 ] : [ 0 ])
        {
            const geometry = new THREE.PlaneGeometry(height * ratio, height)
            const { uv } = geometry.attributes
            for(let i = 0; i < 4; i++)
                uv.setXY(i, u + uv.getX(i) * du, v + uv.getY(i) * dv)
            geometry.deleteAttribute('normal')
            geometry.translate(0, 0, 0.09)
            geometry.rotateY(rotation + side * Math.PI)
            geometry.translate(x, y, z)
            this.parts.signs.push(geometry)
        }
        this.addBox(x, y, z, height * ratio * 0.97, height * 0.98, 0.15, INK, 0, [ 0, rotation, 0 ])
    }

    addSolid(x, y, z, w, h, d, options = {})
    {
        this.game.objects.add(null, {
            type: 'fixed', position: new THREE.Vector3(x, y + h / 2, z), friction: 0.6, restitution: 0.05,
            colliders: [ { shape: 'cuboid', parameters: [ w / 2, h / 2, d / 2 ], category: 'object' } ], contactThreshold: 5,
            onCollision: (force, position) => { this.game.audio.groups.get('hitDefault').playRandomNext(force, position) },
            ...options
        })
    }

    addTower([ x, z, w, d, h ])
    {
        const i = this.count
        const colour = WALLS[i % 6]
        const isWest = x < 130
        const front = isWest ? 0 : FRONT[z]
        const face = z + front * d / 2
        this.towers = (this.towers ?? 0) + 1
        const n = this.towers
        this.addSolid(x, - 0.5, z, w, h + 0.5, d)
        if(h < 8)
        {
            // Little restaurants under a tiled roof, with lanterns at the door
            this.addWall(x, - 0.4, z, w, h + 0.4, d, n % 2 ? '#7a4a34' : '#d9c8a8', 1.2)
            this.addTiles(x, h, z, w + 1.6, d + 1.6)
            this.addSign('tall', [ 0, 1, 3, 5, 11, 13 ][n % 6], x - w / 2 + 0.8, 2.6, face + front * 1.05, 2.7, Math.PI / 2, true)
            for(let k = 0; k < 4; k++)
                this.addLantern(x - w * 0.2 + k * w * 0.18, h - 0.75, face + front * 0.62, 0.24)
            // Short curtain over the door
            this.addBox(x + 0.6, 2.35, face + front * 0.08, w * 0.6, 0.5, 0.05, n % 2 ? VERMILION : '#25427a')
            return
        }

        const low = h > 13 ? h * 0.7 : h
        this.addWall(x, - 0.4, z, w, low + 0.4, d, colour, 1.22 + (i * 0.13 % 0.3))
        this.addBox(x, low + 0.12, z, w + 0.25, 0.4, d + 0.25, INK)
        if(low < h)
            this.addWall(x, low, z, w * 0.74, h - low, d * 0.74, WALLS[(i + 2) % 6], 0.35)

        // Tanks and machines on the roof
        const top = low < h ? h : low
        const tank = new THREE.CylinderGeometry(0.75, 0.75, 1.5, 9)
        tank.translate(x + 1.4, top + 1.2, z - 0.8)
        this.addPart(tank, STEEL)
        this.addBox(x - 1.4, top + 0.5, z + 0.9, 1.6, 1, 1.2, STEEL)
        this.addBeam([ x, top, z ], [ x, top + 3.4, z ], 0.1, STEEL)
        this.addNeon(x, top + 3.4, z, 0.26, 0.26, 0.26, RED, 0.6)

        // Awning over the shops
        const awning = n % 3 ? VERMILION : '#2a6a5e'
        if(isWest)
            this.addBox(x + w / 2 + 0.5, 3.05, z, 1.1, 0.14, d * 0.9, awning, 0, [ 0, 0, - 0.22 ])
        else
            this.addBox(x, 3.05, face + front * 0.5, w * 0.92, 0.14, 1.1, awning, 0, [ front * 0.22, 0, 0 ])

        // Signs: along the wall over the shops, and out over the street one above the other
        const rotation = isWest ? Math.PI / 2 : front > 0 ? 0 : Math.PI
        const place = (side, out) => isWest ? [ x + w / 2 + out, z + side ] : [ x + side, face + front * out ]
        {
            const [ sx, sz ] = place(0, 0.12)
            this.addSign('wide', n % 8, sx, 4, sz, 1.5, rotation)
        }
        let y = 5.4
        for(let k = 0; y + 4.6 < low + 2 && k < 3; k++)
        {
            const size = 4.4 - k * 0.5
            const [ sx, sz ] = place((k % 2 ? 1 : - 1) * (n % 2 ? 1 : - 1) * (w / 2 - 0.7), 0.85)
            this.addSign('tall', (n * 5 + k * 3) % 16, sx, y + size / 2, sz, size, rotation + Math.PI / 2, true)
            y += size * 0.75
        }
        if(low > 11)
        {
            const [ sx, sz ] = place(0, 0.14)
            this.addSign('board', n % 2, sx, low - 3.6, sz, 5.4, rotation)
        }
        // The other street, around the corner
        const street = STREETS_X.reduce((a, b) => Math.abs(a - x) < Math.abs(b - x) ? a : b)
        if(!isWest && Math.abs(street - x) < 12)
        {
            const out = Math.sign(street - x)
            const wall = x + out * w / 2
            this.addSign('wide', (n + 3) % 8, wall + out * 0.12, 4, z, 1.5, out * Math.PI / 2)
            for(let k = 0; k < (low > 9 ? 2 : 1); k++)
                this.addSign('tall', (n * 3 + k * 5 + 2) % 16, wall + out * 0.85, 7.3 + k * 1.2, z + (k ? 2.6 : - 2.6), 3.8, 0, true)
        }
        // Strips of light on the corners of the tall ones
        if(h > 15 && n % 2)
            for(const side of [ - 1, 1 ])
                this.addNeon(x + side * w * 0.37, low + (h - low) / 2, z + (front || 1) * d * 0.37, 0.12, h - low, 0.12, n % 4 === 1 ? PINK : CYAN)
    }

    // Japanese roof: wide eaves, turned up at the corners
    addTiles(x, y, z, w, d)
    {
        const geometry = new THREE.CylinderGeometry(0.36, 0.7072, 1, 4, 3)
        geometry.rotateY(Math.PI / 4)
        const { position } = geometry.attributes
        for(let i = 0; i < position.count; i++)
        {
            const t = position.getY(i) + 0.5
            const px = position.getX(i), pz = position.getZ(i)
            const corner = Math.min(1, Math.abs(px * pz) * 4.2)
            const bend = 1 - t * (1 - t) * 0.55
            position.setXYZ(i, px * bend * w, (t * t * 0.6 + t * 0.4) * 1.5 + corner * (1 - t) * 0.42, pz * bend * d)
        }
        geometry.translate(x, y - 0.1, z)
        this.addPart(geometry, TILE)
        this.addBox(x, y + 1.5, z, w * 0.56, 0.24, 0.4, '#465469')
        this.addBox(x, y - 0.12, z, w * 0.86, 0.16, d * 0.86, '#8a3a24')
    }

    addLantern(x, y, z, radius = 0.32)
    {
        const geometry = new THREE.SphereGeometry(radius, 8, 6)
        geometry.scale(1, 1.25, 1)
        geometry.translate(x, y, z)
        this.addPart(geometry, [ 1.7, 0.13, 0.035 ], GLOW)
        for(const side of [ - 1, 1 ])
            this.addBox(x, y + side * radius * 1.18, z, radius * 1.05, radius * 0.24, radius * 1.05, INK)
    }

    // Low building made to land on: a boost in the middle, a small jump at the end
    addRoof([ x, z, w, d, h ])
    {
        const direction = z > - 92 ? 1 : - 1
        const index = this.roofs = (this.roofs ?? 0) + 1
        this.addWall(x, - 0.4, z, w, h + 0.4, d, WALLS[(index + 1) % 6], 1.3)
        this.addSolid(x, - 0.5, z, w, h + 0.5, d, { onCollision: null })
        this.addBox(x, h + 0.01, z, w - 0.3, 0.05, d - 0.3, '#4a4652', WET)
        for(const side of [ - 1, 1 ])
        {
            // White and red rails keep the bike on the roof
            const edge = z + side * (d / 2 - 0.1)
            this.addSolid(x, h, edge, w, 0.9, 0.15)
            for(let k = 0; k < 10; k++)
                this.addBox(x + (k - 4.5) * w / 10, h + 0.55, edge, w / 10, 0.28, 0.1, k % 2 ? '#f4eee6' : VERMILION)
            for(let k = - 2; k <= 2; k++)
                this.addBox(x + k * w / 4.2, h + 0.25, edge, 0.12, 0.5, 0.12, STEEL)
            this.addNeon(x, h - 0.1, z + side * d / 2, w, 0.1, 0.1, index % 2 ? RED : GOLD)
        }
        for(const side of [ - 1, 1 ])
            this.addNeon(x + side * w / 2, h - 0.1, z, 0.1, 0.1, d, index % 2 ? RED : GOLD)
        this.addPad(x - direction * 3, h, z, direction)
        this.addWedge(x + direction * (w / 2 - 2), h, z, 4, 0.75, d - 0.6, direction)
        for(const side of [ - 1, 1 ])
        {
            this.addSign('wide', (index * 3 + (side > 0 ? 1 : 4)) % 8, x + side * 4.6, 3.6, z + side * (d / 2 + 0.12), 1.5, side > 0 ? 0 : Math.PI)
            this.addSign('tall', (index * 3 + side + 8) % 16, x + side * (w / 2 + 0.62), 2.6, z + side * (d / 2 - 0.8), 3.2, 0, true)
        }
        this.solids.push([ x - w / 2, x + w / 2, z - d / 2, z + d / 2, h ])
    }

    addRamp([ x, z, w, d, h, direction ])
    {
        this.addWedge(x, 0, z, w, h, d - 3, direction)
        this.addPad(x - direction * (w / 2 + 6), 0, z, direction)
        this.solids.push([ x - w / 2, x + w / 2, z - d / 2 + 1.5, z + d / 2 - 1.5, h, direction ])
    }

    addWedge(x, y, z, w, h, d, direction)
    {
        const a = w / 2, b = d / 2, low = - 0.02
        const at = (px, py, pz) => [ px * direction, py, pz * direction ]
        const p = [ at(- a, low, - b), at(- a, low, b), at(a, low, - b), at(a, low, b), at(a, h, - b), at(a, h, b) ]
        const geometry = new THREE.BufferGeometry()
        const faces = [ 0, 1, 5, 0, 5, 4, 2, 4, 5, 2, 5, 3, 0, 4, 2, 1, 3, 5 ]
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(faces.flatMap(i => p[i]), 3))
        geometry.computeVertexNormals()
        const count = faces.length
        const c = new THREE.Color('#4a4652')
        geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2))
        geometry.setAttribute('color', new THREE.Float32BufferAttribute(new Array(count).fill([ c.r, c.g, c.b ]).flat(), 3))
        geometry.setAttribute('seed', new THREE.BufferAttribute(new Float32Array(count * 2), 2))
        geometry.translate(x, y, z)
        geometry.setIndex([ ...Array(count).keys() ])
        this.parts.walls.push(geometry)

        const angle = Math.atan2(h, w) * direction, length = Math.hypot(w, h)
        for(const side of [ - 1, 1 ])
            this.addNeon(x, y + h / 2 + 0.03, z + side * (b - 0.1), length, 0.1, 0.16, RED, 0, [ 0, 0, angle ])
        const lines = Math.max(1, Math.round(w / 2.6))
        for(let k = 0; k < lines; k++)
        {
            const t = (k + 0.7) / lines - 0.5
            this.addNeon(x + t * w * direction, y + (t + 0.5) * h + 0.03, z, 0.22, 0.05, d * 0.62, k % 2 ? LINE : [ 2, 0.25, 0.1 ], 0, [ 0, 0, angle ])
        }
        this.game.objects.add(null, {
            type: 'fixed', position: new THREE.Vector3(x, y, z), friction: 0.6, restitution: 0,
            colliders: [ { shape: 'hull', parameters: [ new Float32Array(p.flat()) ], category: 'object' } ]
        })
    }

    addPad(x, y, z, direction)
    {
        for(const dx of [ - 1.1, 0.1, 1.3 ])
            for(const side of [ - 1, 1 ])
                this.addNeon(x + (dx - 0.3) * direction, y + 0.05, z + side * 0.55, 1.6, 0.06, 0.36, CYAN, 0.8, [ 0, side * 0.75 * direction, 0 ])
        this.pads.push({ x, y, z, direction, wait: 0 })
    }

    addStreets()
    {
        // Asphalt
        for(const x of STREETS_X)
            this.addBox(x, 0.015, - 92, 9.4, 0.03, 97.4, '#38343e', WET)
        for(const z of STREETS_Z)
            this.addBox(196, 0.015, z, 121.4, 0.03, 9.4, '#38343e', WET)

        const isFree = (list, value, gap) => list.every(v => Math.abs(v - value) > gap)
        const line = (x, z, w, d, colour = LINE) => { this.addBox(x, 0.045, z, w, 0.02, d, colour, GLOW) }
        for(const z of STREETS_Z)
            for(let x = 146; x < 250; x += 4)
                if(isFree(STREETS_X, x, 8))
                    line(x, z, 1.9, 0.14)
        for(const x of STREETS_X)
            for(let z = - 130; z < - 50; z += 4)
                if(isFree(STREETS_Z, z, 8))
                    line(x, z, 0.14, 1.9)

        // Crossings, all four sides of each one
        for(const x of STREETS_X)
            for(const z of STREETS_Z)
                for(let k = - 3; k <= 3; k++)
                    for(const side of [ - 1, 1 ])
                    {
                        if(x + side * 6.4 > 140 && x + side * 6.4 < 252)
                            line(x + side * 6.4, z + k * 1.15, 2.4, 0.55)
                        if(z + side * 6.4 > - 136 && z + side * 6.4 < - 48)
                            line(x + k * 1.15, z + side * 6.4, 0.55, 2.4)
                    }

        // Kerbs, white and red in the corners like on a track
        for(let i = 0; i < 4; i++)
            for(let j = 0; j < 2; j++)
            {
                const x = STREETS_X[i] + 14, z = STREETS_Z[j] + 22
                for(const side of [ - 1, 1 ])
                {
                    this.addBox(x, 0.08, z + side * 17.2, 18.6, 0.16, 0.3, '#a8a2a4')
                    this.addBox(x + side * 9.3, 0.08, z, 0.3, 0.16, 34.4, '#a8a2a4')
                    for(const other of [ - 1, 1 ])
                        for(let k = 0; k < 5; k++)
                        {
                            this.addBox(x + side * (9.1 - k * 0.8), 0.1, z + other * 17.3, 0.8, 0.2, 0.5, k % 2 ? '#f4eee6' : VERMILION)
                            this.addBox(x + side * 9.4, 0.1, z + other * (17.1 - k * 0.8), 0.5, 0.2, 0.8, k % 2 ? '#f4eee6' : VERMILION)
                        }
                }
            }
    }

    // Poles with too many cables, a lamp on each
    addPoles()
    {
        for(const [ side, z ] of [ [ - 1, - 48 ], [ 1, - 92 ], [ - 1, - 136 ] ])
        {
            let last = null
            for(let x = 146.2; x < 250; x += 19.6)
            {
                const pz = z + side * - 5.35
                if(!STREETS_X.every(v => Math.abs(v - x) > 5.2))
                    continue
                const pole = new THREE.CylinderGeometry(0.11, 0.17, 7.6, 7)
                pole.translate(x, 3.7, pz)
                this.addPart(pole, '#9a938c')
                this.addSolid(x, 0, pz, 0.35, 7, 0.35)
                for(const y of [ 6.6, 7.1 ])
                    this.addBox(x, y, pz, 0.12, 0.12, 1.9, '#6d645e')
                const box = new THREE.CylinderGeometry(0.3, 0.3, 0.8, 8)
                box.translate(x + 0.4, 5.9, pz)
                this.addPart(box, STEEL)
                this.addBeam([ x, 5, pz ], [ x, 5.3, pz + side * 1.5 ], 0.07, '#6d645e')
                this.addBox(x, 5.24, pz + side * 1.6, 0.3, 0.12, 0.7, [ 2.4, 1.9, 1.2 ], GLOW)
                if(last !== null)
                    for(const [ y, off ] of [ [ 6.7, 0.85 ], [ 6.7, - 0.85 ], [ 7.2, 0.6 ], [ 7.2, - 0.6 ] ])
                    {
                        // Hanging a little
                        const points = [ 0, 0.33, 0.67, 1 ].map(t => [ last + (x - last) * t, y - Math.sin(t * Math.PI) * 0.55, pz + off ])
                        for(let k = 0; k < 3; k++)
                            this.addBeam(points[k], points[k + 1], 0.035, INK)
                    }
                last = x
            }
        }
    }

    // Lanterns across the streets, away from the two lines of jumps
    addLanterns()
    {
        const hang = (a, b, count) =>
        {
            let before = a
            for(let k = 1; k <= count + 1; k++)
            {
                const t = k / (count + 1)
                const point = a.map((value, i) => value + (b[i] - value) * t)
                point[1] -= Math.sin(t * Math.PI) * 0.7
                this.addBeam(before, point, 0.04, INK)
                if(k <= count)
                    this.addLantern(point[0], point[1] - 0.5, point[2])
                before = point
            }
        }
        for(const x of STREETS_X.slice(1, 4))
            for(const z of [ - 128, - 101, - 84, - 57 ])
                hang([ x - 5, 6.2, z ], [ x + 5, 6.2, z ], 5)
        for(const x of [ 149, 177, 205, 233 ])
            for(const z of STREETS_Z.slice(1))
                hang([ x, 6.6, z - 5 ], [ x + 6, 6.6, z + 5 ], 6)
    }

    // Red gate over a road
    addTorii(x, z, rotation)
    {
        const cos = Math.cos(rotation), sin = Math.sin(rotation)
        const at = (side, y, out = 0) => [ x + side * cos + out * sin, y, z - side * sin + out * cos ]
        for(const side of [ - 1, 1 ])
        {
            const post = new THREE.CylinderGeometry(0.42, 0.52, 9, 10)
            const [ px, , pz ] = at(side * 6.2, 0)
            post.translate(px, 4, pz)
            this.addPart(post, VERMILION)
            const foot = new THREE.CylinderGeometry(0.72, 0.78, 1.5, 10)
            foot.translate(px, 0.2, pz)
            this.addPart(foot, INK)
            this.addSolid(px, - 1, pz, 1.1, 9, 1.1)
            this.addLantern(...at(side * 4.6, 5.8), 0.5)
        }
        const beam = (y, half, h, d, colour, rise = 0) =>
        {
            for(let k = 0; k < 6; k++)
            {
                const a = - half + k * half / 3, b = a + half / 3
                const lift = (t) => Math.pow(Math.abs(t) / half, 3) * rise
                const [ cx, , cz ] = at((a + b) / 2, 0)
                this.addBox(cx, y + (lift(a) + lift(b)) / 2, cz, half / 3 + 0.12, h, d, colour, 0, [ 0, rotation, Math.atan2(lift(b) - lift(a), half / 3), 'YXZ' ])
            }
        }
        beam(6.9, 7.2, 0.6, 0.55, VERMILION)
        beam(8.5, 8.2, 0.6, 0.8, VERMILION, 0.5)
        beam(8.95, 8.7, 0.4, 1.15, INK, 0.6)
        const [ sx, , sz ] = at(0, 0, 0)
        this.addSign('wide', 6, sx, 7.75, sz, 1.35, rotation, true)
        for(const out of [ - 0.5, 0.5 ])
        {
            const [ lx, , lz ] = at(0, 0, out)
            this.addNeon(lx, 6.55, lz, 12, 0.07, 0.07, RED, 0, [ 0, rotation, 0 ])
        }
    }

    // Red and white tower over the roofs
    addRadioTower(x, z)
    {
        const ground = this.game.terrain.getHeight(x, z)
        const width = (y) => 0.5 + 5.2 * Math.pow(1 - y / 52, 2.6)
        const levels = [ 0, 5, 10, 14.5, 19, 23.5, 28, 33, 38, 44 ]
        const corner = (k, y) => [ x + (k === 0 || k === 3 ? - 1 : 1) * width(y), ground + y, z + (k < 2 ? - 1 : 1) * width(y) ]
        for(let i = 0; i < levels.length - 1; i++)
        {
            const colour = i % 2 ? [ 1.15, 0.95, 0.8 ] : [ 1.6, 0.24, 0.07 ]
            const y0 = levels[i], y1 = levels[i + 1]
            for(let k = 0; k < 4; k++)
            {
                this.addBeam(corner(k, y0), corner(k, y1), 0.5 - i * 0.03, colour, GLOW)
                this.addBeam(corner(k, y1), corner((k + 1) % 4, y1), 0.22, colour, GLOW)
                this.addBeam(corner(k, y0), corner((k + 1) % 4, y1), 0.16, colour, GLOW)
                this.addBeam(corner((k + 1) % 4, y0), corner(k, y1), 0.16, colour, GLOW)
            }
        }
        for(const [ y, w, h ] of [ [ 20, 5.4, 2.4 ], [ 34.4, 2.8, 1.5 ] ])
        {
            this.addBox(x, ground + y, z, w, h, w, '#d9d2cc')
            this.addBox(x, ground + y, z, w + 0.06, h * 0.45, w + 0.06, WARM, GLOW)
        }
        this.addBeam([ x, ground + 44, z ], [ x, ground + 54, z ], 0.2, [ 1.4, 1.2, 1 ], GLOW)
        this.addNeon(x, ground + 54, z, 0.6, 0.6, 0.6, RED, 0.6)
        this.addSolid(x, ground - 1, z, 11, 12, 11)
    }

    // Machines with drinks on the pavement, flags of the restaurants, cars at the side
    addShops()
    {
        for(const [ x, z, rotation ] of [ [ 163.9, - 87.6, 0 ], [ 172.4, - 96.6, Math.PI ], [ 200.6, - 87.6, 0 ], [ 220, - 96.6, Math.PI ], [ 228.6, - 52.4, 0 ], [ 163.6, - 131.4, Math.PI ], [ 191.8, - 52.4, 0 ] ])
        {
            const out = rotation ? - 1 : 1
            for(const [ k, colour ] of [ [ 0, VERMILION ], [ 1.25, '#b4b8c6' ], [ 2.5, '#1c6fe0' ] ])
            {
                this.addBox(x + k - 1.25, 0.95, z, 1.1, 1.9, 0.8, colour)
                this.addBox(x + k - 1.25, 1.35, z + out * 0.4, 0.92, 0.8, 0.04, [ 1.5, 1.6, 1.7 ], GLOW)
                for(let b = 0; b < 8; b++)
                    this.addBox(x + k - 1.62 + b % 4 * 0.24, 1.17 + Math.floor(b / 4) * 0.36, z + out * 0.43, 0.13, 0.24, 0.03, [ [ 1.6, 0.2, 0.1 ], [ 0.1, 0.5, 1.5 ], [ 1.5, 0.9, 0.1 ], [ 0.1, 0.9, 0.4 ] ][(b * 3 + k * 4) % 4 | 0], GLOW)
            }
            this.addSolid(x, 0, z, 3.7, 1.9, 0.8)
        }
        for(const [ x, z, index ] of [ [ 152, - 40.5, 6 ], [ 180, - 40.5, 7 ], [ 208, - 40.5, 12 ], [ 236, - 40.5, 6 ], [ 260, - 92, 15 ], [ 260, - 108, 6 ], [ 260, - 62, 7 ], [ 133, - 64, 6 ], [ 133, - 76, 12 ] ])
        {
            this.addBeam([ x, 0, z ], [ x, 4.7, z ], 0.09, '#d8d0c8')
            this.addSign('tall', index, x + 0.62, 2.9, z, 3.4, 0, true)
            this.addSolid(x, 0, z, 0.3, 4, 0.3)
        }
        for(const [ x, z, rotation, colour ] of [ [ 150.5, - 43.2, 0.05, '#b4b8c6' ], [ 157, - 43, 0, '#e8b81c' ], [ 215, - 43.1, Math.PI, '#e23a1e' ], [ 257, - 80, 1.6, '#3a57c8' ], [ 257.2, - 120, - 1.55, '#b4b8c6' ] ])
        {
            const geometry = this.getCar(colour)
            geometry.applyMatrix4(new THREE.Matrix4().makeRotationY(rotation).setPosition(x, 0, z))
            this.parts.walls.push(geometry)
            const isAlong = Math.abs(Math.sin(rotation)) < 0.5
            this.addSolid(x, 0, z, isAlong ? 4.4 : 1.9, 1.1, isAlong ? 1.9 : 4.4)
        }
    }

    // Low coupe of the eighties and nineties, with a wing. Forward is +x
    getCar(colour)
    {
        const keep = this.parts?.walls
        this.parts ??= {}
        this.parts.walls = []
        const body = (points, half, paint, kind = 0) =>
        {
            const shape = new THREE.Shape(points.map(([ x, y ]) => new THREE.Vector2(x, y)))
            const geometry = new THREE.ExtrudeGeometry(shape, { depth: half * 2, bevelEnabled: false })
            geometry.translate(0, 0, - half)
            this.addPart(geometry, paint, kind)
        }
        body([ [ - 2.15, 0.28 ], [ 2.15, 0.24 ], [ 2.2, 0.55 ], [ 1.9, 0.74 ], [ 0.75, 0.86 ], [ - 1.5, 0.92 ], [ - 2.15, 0.86 ] ], 0.88, colour)
        body([ [ 0.85, 0.84 ], [ 0.15, 1.28 ], [ - 0.95, 1.3 ], [ - 1.7, 0.9 ] ], 0.72, '#1a1622')
        body([ [ 0.12, 1.25 ], [ - 0.95, 1.27 ], [ - 0.95, 1.34 ], [ 0.08, 1.32 ] ], 0.74, colour)
        this.addBox(0, 0.24, 0, 4, 0.14, 1.86, INK)
        this.addBox(- 1.98, 1.2, 0, 0.4, 0.05, 1.7, colour)
        for(const side of [ - 1, 1 ])
        {
            this.addBox(- 1.95, 1.05, side * 0.6, 0.1, 0.32, 0.06, INK)
            this.addBox(2.16, 0.55, side * 0.58, 0.1, 0.16, 0.42, [ 3, 2.7, 2.1 ], GLOW)
            this.addBox(- 2.16, 0.68, side * 0.56, 0.06, 0.16, 0.5, [ 3, 0.15, 0.08 ], GLOW)
            for(const x of [ - 1.35, 1.35 ])
            {
                const wheel = new THREE.CylinderGeometry(0.34, 0.34, 0.26, 12)
                wheel.rotateX(Math.PI / 2)
                wheel.translate(x, 0.34, side * 0.8)
                this.addPart(wheel, INK)
                const rim = new THREE.CylinderGeometry(0.21, 0.21, 0.28, 6)
                rim.rotateX(Math.PI / 2)
                rim.translate(x, 0.34, side * 0.8)
                this.addPart(rim, '#e6e0d8')
            }
        }
        this.addBox(0.1, 0.15, 0, 3, 0.05, 1.5, [ 1.6, 0.2, 1.1 ], GLOW)
        const geometry = mergeGeometries(this.parts.walls)
        this.parts.walls = keep
        return geometry
    }

    finish(name)
    {
        const geometry = mergeGeometries(this.parts[name])
        for(const part of this.parts[name])
            part.dispose()
        this.parts[name] = null
        const mesh = new THREE.Mesh(geometry, this.gate.materials[name])
        mesh.castShadow = mesh.receiveShadow = name === 'walls'
        mesh.frustumCulled = false
        mesh.matrixAutoUpdate = false
        mesh.visible = false
        this.group.add(mesh)
    }

    /**
     * Rings over the streets, between the roofs
     */
    setRings()
    {
        const places = [ [ 168, - 70 ], [ 196, - 70 ], [ 224, - 70 ], [ 252, - 70 ], [ 224, - 114 ], [ 196, - 114 ], [ 168, - 114 ], [ 140, - 114 ] ]
        const geometry = new THREE.TorusGeometry(3, 0.16, 6, 28)
        geometry.rotateY(Math.PI / 2)
        geometry.deleteAttribute('uv')
        geometry.deleteAttribute('normal')
        const states = new THREE.InstancedBufferAttribute(new Float32Array(places.length * 3), 3)
        geometry.setAttribute('state', states)
        const mesh = new THREE.InstancedMesh(geometry, this.gate.materials.rings, places.length)
        mesh.frustumCulled = false
        mesh.visible = false
        this.rings = { mesh, states, items: places.map(([ x, z ]) => ({ x, y: 6.9, z, time: Infinity, isDone: false })), last: null }
        this.group.add(mesh)
        this.drawRings()
    }

    drawRings()
    {
        const { mesh, states, items } = this.rings
        items.forEach((item, index) =>
        {
            const k = Math.min(1, item.time * 1.6)
            this.dummy.position.set(item.x, item.y, item.z)
            this.dummy.scale.setScalar(1 + (item.isDone ? Math.sin(k * Math.PI) * 0.5 : 0))
            this.dummy.rotation.set(0, 0, 0)
            this.dummy.updateMatrix()
            mesh.setMatrixAt(index, this.dummy.matrix)
            const [ r, g, b ] = item.isDone ? [ 0.16, 0.45, 0.28 ] : index % 2 ? GOLD : RED
            const flash = item.isDone ? (1 - k) * 4 : 0
            states.setXYZ(index, r + flash, g + flash, b + flash)
        })
        mesh.instanceMatrix.needsUpdate = true
        states.needsUpdate = true
    }

    updateRings(delta)
    {
        const { items, last } = this.rings
        const { position } = this.game.player
        const before = last ?? position
        let isMoving = false
        for(const item of items)
        {
            if(item.time < 1)
            {
                item.time += delta
                isMoving = true
            }
            if(item.isDone || Math.sign(position.x - item.x) === Math.sign(before.x - item.x) || Math.abs(position.x - before.x) > 8)
                continue
            if(Math.hypot(position.y - item.y, position.z - item.z) > 3.6)
                continue
            item.isDone = true
            item.time = 0
            isMoving = true
            const count = items.filter(({ isDone }) => isDone).length
            this.game.audio.groups.get(`note${count - 1}`)?.play()
            this.game.world.effects.burst('spark', item, 14, 8, 8)
            this.game.stunts.say('Neon ring', `${count} / ${items.length}`, true)
            this.game.missions.report('rings', count)
            if(count === items.length)
            {
                this.game.audio.groups.get('fanfare')?.play()
                this.game.world.confetti?.pop(position.clone())
                this.game.stunts.say('Rooftop run', 'All the rings!', true)
                setTimeout(() =>
                {
                    for(const ring of items)
                        ring.isDone = false
                    this.drawRings()
                }, 6000)
            }
        }
        this.rings.last = (last ?? position.clone()).copy(position)
        if(isMoving)
            this.drawRings()
    }

    // Street racers around the blocks, sideways in every corner
    setCars()
    {
        this.cars = [ [ '#b4b8c6', 0, 15 ], [ '#e8b81c', 0.09, 15.4 ], [ '#3a57c8', 0.52, 14 ], [ '#e23a1e', 0.3, 13.5, true ], [ '#2c2a34', 0.75, 14.5, true ] ].map(([ colour, start, speed, isInner ]) =>
        {
            const mesh = new THREE.Mesh(this.getCar(colour), this.gate.materials.walls)
            mesh.castShadow = true
            mesh.visible = false
            mesh.rotation.reorder('YXZ')
            this.group.add(mesh)
            const [ x0, x1, z0, z1 ] = isInner ? [ 170.3, 221.7, - 133.7, - 50.3 ] : [ 137.8, 254.2, - 138.2, - 45.8 ]
            const w = x1 - x0 - 14, d = z1 - z0 - 14
            const length = 2 * (w + d) + 14 * Math.PI
            return { mesh, x0, x1, z0, z1, w, d, length, at: start * length, speed, now: speed, slide: 0, smoke: 0, direction: isInner ? - 1 : 1 }
        })
    }

    // Rounded rectangle: position and heading after some metres
    getLane(car, metres)
    {
        const R = 7
        const { x0, x1, z0, z1, w, d, length } = car
        let s = ((metres * car.direction) % length + length) % length
        const arc = R * Math.PI / 2
        const flip = car.direction < 0 ? Math.PI : 0
        const sides = [ [ w, x0 + R, z0, 1, 0 ], [ d, x1, z0 + R, 0, 1 ], [ w, x1 - R, z1, - 1, 0 ], [ d, x0, z1 - R, 0, - 1 ] ]
        const centres = [ [ x1 - R, z0 + R ], [ x1 - R, z1 - R ], [ x0 + R, z1 - R ], [ x0 + R, z0 + R ] ]
        for(let i = 0; i < 4; i++)
        {
            const [ size, x, z, dx, dz ] = sides[i]
            if(s < size)
                return { x: x + dx * s, z: z + dz * s, yaw: Math.atan2(- dz, dx) + flip, isCorner: false }
            s -= size
            if(s < arc)
            {
                const angle = - Math.PI / 2 + i * Math.PI / 2 + s / R
                return { x: centres[i][0] + Math.cos(angle) * R, z: centres[i][1] + Math.sin(angle) * R, yaw: - (angle + Math.PI / 2) + flip, isCorner: true }
            }
            s -= arc
        }
        return { x: x0 + R, z: z0, yaw: flip, isCorner: false }
    }

    updateCars(delta)
    {
        const { player, world } = this.game
        for(const car of this.cars)
        {
            // Careful with the visitor
            const ahead = this.getLane(car, car.at + 6)
            const isBlocked = [ car.mesh.position, ahead ].some(({ x, z }) => Math.hypot(player.position.x - x, player.position.z - z) < 4.2) && player.position.y < 3
            const inCorner = this.getLane(car, car.at + 5).isCorner || this.getLane(car, car.at).isCorner
            car.now += ((isBlocked ? 0 : inCorner ? car.speed * 0.72 : car.speed) - car.now) * Math.min(1, delta * (isBlocked ? 7 : 2))
            car.at += car.now * delta
            const { x, z, yaw } = this.getLane(car, car.at)
            car.slide += ((inCorner ? 0.62 : 0) - car.slide) * Math.min(1, delta * 4)
            car.mesh.position.set(x, 0.02, z)
            car.mesh.rotation.set(car.slide * 0.07 * car.direction, yaw - car.slide * car.direction, 0)
            car.smoke -= delta
            if(car.slide > 0.3 && car.now > 5 && car.smoke < 0 && Math.hypot(player.position.x - x, player.position.z - z) < 45)
            {
                car.smoke = 0.07
                world.effects.burst('smoke', { x: x - Math.cos(yaw - car.slide * car.direction) * 1.6, y: 0.3, z: z + Math.sin(yaw - car.slide * car.direction) * 1.6 }, 1, 1.2, 1, 0.8)
            }
        }
    }

    // Points for going sideways, on the ground
    updateDrift(delta)
    {
        const { player, physicalVehicle: vehicle, stunts, audio } = this.game
        const drift = this.drift ??= { time: 0, rest: 0, points: 0 }
        const isDrifting = vehicle.wheels.inContactCount > 1 && vehicle.xzSpeed > 9 && Math.abs(player.steering) > 0.55 && this.getStreet(player.position) < 9
        if(isDrifting)
        {
            drift.rest = 0.45
            drift.time += delta
            drift.points += delta * vehicle.xzSpeed * 14
            drift.smoke = (drift.smoke ?? 0) - delta
            if(drift.time > 0.35 && drift.smoke < 0)
            {
                drift.smoke = 0.08
                const { x, y, z } = player.position
                this.game.world.effects.burst('smoke', { x: x - vehicle.forward.x * 1.1, y: y - 0.75, z: z - vehicle.forward.z * 1.1 }, 1, 1.4, 1, 0.8)
            }
            if(drift.time > 0.7)
                stunts.say('Drift · ドリフト', `${Math.round(drift.points / 10) * 10}`)
        }
        else if(drift.time > 0 && (drift.rest -= delta) < 0)
        {
            if(drift.time > 0.7)
            {
                stunts.say(drift.points > 900 ? 'Drift king · ドリフト' : 'Drift · ドリフト', `+${Math.round(drift.points / 10) * 10}`, true)
                audio.groups.get('note4')?.play()
                this.game.missions.report('drift', Math.round(drift.points))
            }
            drift.time = drift.points = 0
        }
    }

    // Metres to the middle of a street
    getStreet({ x, z })
    {
        if(x < 130 || x > 262 || z < - 146 || z > - 38)
            return Infinity
        return Math.min(...STREETS_X.map(v => Math.abs(v - x)), ...STREETS_Z.map(v => Math.abs(v - z)))
    }

    getRoof(x, z)
    {
        for(const [ x0, x1, z0, z1, h, direction ] of this.solids)
            if(x > x0 && x < x1 && z > z0 && z < z1)
                return direction ? h * (direction > 0 ? x - x0 : x1 - x) / (x1 - x0) : h
        return - Infinity
    }

    updatePads(delta)
    {
        const { player, physicalVehicle: vehicle } = this.game
        for(const pad of this.pads)
        {
            pad.wait -= delta
            if(pad.wait > 0 || Math.hypot(player.position.x - pad.x, player.position.z - pad.z) > 2.6 || Math.abs(player.position.y - pad.y - 1) > 1.4)
                continue
            const { body } = vehicle.chassis.physical
            const velocity = body.linvel()

            // Only the right way
            if(velocity.x * pad.direction < - 1 || vehicle.forward.x * pad.direction < 0.2)
                continue
            pad.wait = 1
            const speed = Math.max(20, Math.hypot(velocity.x, velocity.z))
            body.setLinvel({ x: pad.direction * speed, y: velocity.y, z: velocity.z * 0.4 }, true)
            this.game.audio.groups.get('boostPad').play()
            this.game.haptics?.play('boost')
        }
    }

    update()
    {
        const { delta } = this.game.ticker
        this.updatePads(delta)
        this.updateRings(delta)
        this.updateCars(delta)
        this.updateDrift(delta)
    }
}
