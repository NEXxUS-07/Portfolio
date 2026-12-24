import * as THREE from 'three/webgpu'
import { Kit } from './Kit.js'
import { Tokyo, RED, PINK, CYAN, GOLD, LINE, WALLS, VERMILION, INK, STEEL, CREAM, GLOW, WET, PICTURES, BIG_SHOPS, SMALL_SHOPS } from './Tokyo.js'
import { InteractivePoints } from '../InteractivePoints.js'
import layout from '../../data/cityLayout.json'

const STREETS_X = [ 140, 168, 196, 224, 252 ], STREETS_Z = [ - 136, - 92, - 48 ]
const FRONT = { [ - 147 ]: 1, [ - 127 ]: - 1, [ - 101 ]: 1, [ - 83 ]: - 1, [ - 57 ]: 1 }      // Side of the closest street
const RAIL = { z: - 38.6, y: 6.7, x0: 122, x1: 271 }          // Middle and height of the elevated line, and its two tunnels

/**
 * Tokyo at night, loaded by CityGate.js: the crossing of Shibuya, the gate and the pagoda of Asakusa, Tokyo Tower,
 * the green trains, and cars that drift. Everything that doesn't move is three meshes: walls, neon and signs.
 */
export class City extends Tokyo(Kit)
{
    constructor(gate)
    {
        super(gate)
        this.group.name = 'city'
        this.pads = []
        this.solids = []
    }

    // In small steps when the game is already moving
    async build(isPlaying = true)
    {
        const steps = [
            () => { this.start() },
            ...layout.towers.map(item => () => { this.addTower(item) }),
            ...layout.roofs.map(item => () => { this.addRoof(item) }),
            ...layout.ramps.map(item => () => { this.addRamp(item) }),
            () => { this.addStreets() },
            () => { this.addPoles() },
            () => { this.addLanterns() },
            () => { this.addKaminarimon(168, - 20) },
            () => { this.addTorii(124, - 28, 0.55) },
            () => { this.addTokyoTower(196, - 172, this.game.terrain.getHeight(196, - 172), 1.3) },
            () => { this.addSolid(196, this.game.terrain.getHeight(196, - 172) - 1, - 172, 14, 14, 14) },
            () => { this.addPagoda(125.5, - 58) },
            () => { this.addRailway() },
            () => { this.addCrossing() },
            () => { this.addLuckyCat() },
            () => { this.addMotorway(263, - 92) },
            () => { this.addShops() },
            () => { this.finish('walls') },
            () => { this.finish('neon') },
            () => { this.finish('signs') },
            () => { this.setStill() },
            () => { this.setRings() },
            () => { this.setScreens() },
            () => { this.setTrain() },
            () => { this.setCars() }
        ]
        const letters = this.loadSigns()
        let start = performance.now()
        for(const step of steps)
        {
            step()
            if(performance.now() - start > (isPlaying ? 4 : 30))
            {
                await new Promise(resolve => setTimeout(resolve, 8))
                start = performance.now()
            }
        }

        await letters

        // To the graphics card one after the other
        this.game.scene.add(this.group)
        for(const mesh of [ ...this.group.children ])
        {
            mesh.visible = true
            if(isPlaying)
                await new Promise(resolve => setTimeout(resolve, 30))
        }
    }

    start()
    {
        this.parts = { walls: [], neon: [], signs: [] }
    }

    // Left out when they are behind the camera, and without shadow when that falls elsewhere
    setStill()
    {
        this.still = [ ...this.group.children ]
        for(const mesh of this.still)
        {
            mesh.geometry.computeBoundingSphere()
            mesh.frustumCulled = true
        }
    }

    // Nothing is left to see of them behind the fog
    hide()
    {
        const { position } = this.game.view.camera, far = this.game.fog.far.value
        for(const mesh of this.still ?? [])
        {
            const { center, radius } = mesh.geometry.boundingSphere
            mesh.visible = center.distanceTo(position) - radius < far
        }
    }

    /**
     * Pieces
     */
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
        const isWest = x < 130, isBehind = z < - 140
        // The back row is the skyline
        if(isBehind)
            h *= 1.55
        const colour = WALLS[i % 6]
        const front = isWest ? 0 : FRONT[z]
        const face = z + front * d / 2
        this.towers = (this.towers ?? 0) + 1
        const n = this.towers
        const isAt = (a, b) => Math.abs(x - a) < 1 && Math.abs(z - b) < 1
        const hasScreen = isAt(186.9, - 83) || isAt(205.1, - 83)
        const hasCat = isAt(186.9, - 101)
        const rotation = isWest ? Math.PI / 2 : front > 0 ? 0 : Math.PI
        this.addSolid(x, - 0.5, z, w, h + 0.5, d)
        const place = (side, out) => isWest ? [ x + w / 2 + out, z + side ] : [ x + side, face + front * out ]

        if(h < 8 && !hasCat)
        {
            // Little restaurants under a tiled roof, with lanterns at the door
            const wide = w - 0.2, shop = SMALL_SHOPS[n % 3]
            this.addWall(x, - 0.4, z, w, h + 0.4, d, n % 2 ? '#8a5038' : '#e6d3b0')
            this.addTiles(x, h, z, w + 1.6, d + 1.6, n % 4 === 1 ? '#3f5f58' : undefined)
            this.addPicture(shop, x, 0.12 + Math.min(1.5, h * 0.42), face + front * 0.06, wide, Math.min(3, h * 0.84), rotation)
            this.addSign('tall', [ 0, 1, 3, 5, 11, 13 ][n % 6], x - w / 2 + 0.8, 2.6, face + front * 1.05, 2.7, Math.PI / 2, true)
            for(let k = 0; k < 4; k++)
                this.addLantern(x - w * 0.2 + k * w * 0.18, h - 0.45, face + front * 0.72, 0.24)
            if(h > 5)
                this.addPattern(n % 4, x, h - 1.25, face + front * 0.05, wide, 1.1, rotation, 0, n % 2)
            return
        }

        const low = h > 13 && !hasScreen ? h * 0.7 : h
        this.addWall(x, - 0.4, z, w, low + 0.4, d, colour, 0.26 + (i * 0.13 % 0.34))
        this.addBox(x, low + 0.12, z, w + 0.25, 0.4, d + 0.25, INK)
        if(low < h)
            this.addWall(x, low, z, w * 0.74, h - low, d * 0.74, WALLS[(i + 2) % 6], 0.35)

        // Tanks and machines on the roof
        const top = low < h ? h : low
        if(!hasCat)
        {
            this.addTube(x + 1.4, top + 1.2, z - 0.8, 0.75, 0.75, 1.5, STEEL, 0, 9)
            this.addBox(x - 1.4, top + 0.5, z + 0.9, 1.6, 1, 1.2, STEEL)
            this.addBeam([ x, top, z ], [ x, top + 3.4, z ], 0.1, STEEL)
            this.addNeon(x, top + 3.4, z, 0.26, 0.26, 0.26, RED, 0.6)
        }

        // Shop below, with an awning in an old pattern
        const wide = (isWest ? d : w) - 0.3
        {
            const [ sx, sz ] = place(0, 0.06)
            this.addPicture(BIG_SHOPS[(n * 5 + 1) % 6], sx, 1.62, sz, wide, 3.2, rotation)
            const [ ax, az ] = place(0, 0.55)
            this.addPattern(n % 4, ax, 3.42, az, wide, 1.15, rotation, 1.05, (n >> 1) % 2)
        }

        // Signs: along the wall over the shops, and out over the street one above the other
        {
            const [ sx, sz ] = place(0, 0.12)
            this.addSign('wide', n % 8, sx, 4.75, sz, 1.4, rotation)
        }
        let y = 5.9
        for(let k = 0; y + 4.2 < low + 2 && k < 3; k++)
        {
            const size = 4.2 - k * 0.5
            const [ sx, sz ] = place((k % 2 ? 1 : - 1) * (n % 2 ? 1 : - 1) * (w / 2 - 0.7), 0.85)
            this.addSign('tall', (n * 5 + k * 3) % 16, sx, y + size / 2, sz, size, rotation + Math.PI / 2, true)
            y += size * 0.75
        }
        if(low > 11 && !hasScreen)
        {
            const [ sx, sz ] = place(0, 0.14)
            const size = isBehind ? 7.4 : 5.4
            this.addBox(sx, low - size * 0.68, sz - front * 0.06, size + 0.4, size + 0.4, 0.1, INK, 0, [ 0, rotation, 0 ])
            this.addPicture([ 'fuji', 'wave', 'drift', 'cat' ][n % 4], sx, low - size * 0.68, sz, size, size, rotation)
        }
        // The other street, around the corner
        const street = STREETS_X.reduce((a, b) => Math.abs(a - x) < Math.abs(b - x) ? a : b)
        if(!isWest && !isBehind && Math.abs(street - x) < 12)
        {
            const out = Math.sign(street - x)
            const wall = x + out * w / 2
            this.addPicture(n % 5 === 2 ? 'koban' : BIG_SHOPS[(n * 5 + 3) % 6], wall + out * 0.06, 1.62, z, d - 0.3, 3.2, out * Math.PI / 2)
            this.addPattern((n + 1) % 4, wall + out * 0.55, 3.42, z, d - 0.3, 1.15, out * Math.PI / 2, 1.05, n % 2)
            this.addSign('wide', (n + 3) % 8, wall + out * 0.12, 4.75, z, 1.4, out * Math.PI / 2)
            for(let k = 0; k < (low > 9 ? 2 : 0); k++)
                this.addSign('tall', (n * 3 + k * 5 + 2) % 16, wall + out * 0.85, 7.7 + k * 1.2, z + (k ? 2.6 : - 2.6), 3.8, 0, true)
        }
        // Strips of light on the corners of the tall ones
        if(h > 15 && n % 2 && !hasScreen)
            for(const side of [ - 1, 1 ])
                this.addNeon(x + side * w * 0.37, low + (h - low) / 2, z + (front || 1) * d * 0.37, 0.12, h - low, 0.12, n % 4 === 1 ? PINK : CYAN)
    }

    // Low building made to land on: a boost in the middle, a small jump at the end
    addRoof([ x, z, w, d, h ])
    {
        const direction = z > - 92 ? 1 : - 1
        const index = this.roofs = (this.roofs ?? 0) + 1
        this.addWall(x, - 0.4, z, w, h + 0.4, d, WALLS[(index + 1) % 6])
        for(const side of [ - 1, 1 ])
            for(const k of [ - 1, 1 ])
                this.addPicture(BIG_SHOPS[(index * 2 + side + k + 2) % 6], x + k * w / 4, 1.5, z + side * (d / 2 + 0.06), w / 2 - 0.4, 2.9, side > 0 ? 0 : Math.PI)
        for(const side of [ - 1, 1 ])
            this.addPicture(SMALL_SHOPS[(index + side + 1) % 3], x + side * (w / 2 + 0.06), 1.5, z, d - 1, 2.9, side * Math.PI / 2)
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
            this.addSign('wide', (index * 3 + (side > 0 ? 1 : 4)) % 8, x + side * 4.6, 3.7, z + side * (d / 2 + 0.12), 1.2, side > 0 ? 0 : Math.PI)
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

        // Shibuya: everybody crosses at once, also from corner to corner
        for(const turn of [ Math.PI / 4, - Math.PI / 4 ])
            for(let k = - 5; k <= 5; k++)
                if(k)
                    this.addBox(196 + Math.cos(turn) * k * 1.15, 0.045, - 92 - Math.sin(turn) * k * 1.15, 0.55, 0.02, 2.6, LINE, GLOW, [ 0, turn, 0 ])

        // Pavement, with the yellow line for blind people that every Japanese street has
        for(let i = 0; i < 4; i++)
            for(let j = 0; j < 2; j++)
            {
                const x = STREETS_X[i] + 14, z = STREETS_Z[j] + 22
                this.addBox(x, - 0.04, z, 18.4, 0.14, 34.2, '#a59ca6')
                for(let k = - 8; k <= 8; k++)
                    this.addBox(x, 0.032, z + k * 2, 18.4, 0.01, 0.06, '#7d7484')
                for(const side of [ - 1, 1 ])
                {
                    this.addBox(x, 0.036, z + side * 16.35, 17.4, 0.02, 0.34, '#ffc53d')
                    this.addBox(x + side * 8.75, 0.036, z, 0.34, 0.02, 32.4, '#ffc53d')
                }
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
        for(const [ x, z, index ] of [ [ 260, - 108, 6 ], [ 260, - 62, 7 ], [ 133, - 64, 6 ], [ 133, - 76, 12 ] ])
        {
            this.addBeam([ x, 0, z ], [ x, 4.7, z ], 0.09, '#d8d0c8')
            this.addSign('tall', index, x + 0.62, 2.9, z, 3.4, 0, true)
            this.addSolid(x, 0, z, 0.3, 4, 0.3)
        }
        for(const [ x, z, rotation, colour, isTaxi ] of [ [ 150.5, - 43.2, 0.05, '#b4b8c6' ], [ 157, - 43, 0, '#ffb31c', true ], [ 215, - 43.1, Math.PI, '#22407a', true ], [ 257, - 80, 1.6, '#3a57c8' ], [ 257.2, - 120, - 1.55, '#b4b8c6' ] ])
        {
            const geometry = this.getCar(colour, isTaxi)
            geometry.applyMatrix4(new THREE.Matrix4().makeRotationY(rotation).setPosition(x, 0, z))
            this.parts.walls.push(geometry)
            const isAlong = Math.abs(Math.sin(rotation)) < 0.5
            this.addSolid(x, 0, z, isAlong ? 4.4 : 1.9, 1.1, isAlong ? 1.9 : 4.4)
        }
        // Noodle stalls on wheels
        for(const [ x, z, turn ] of [ [ 179, - 29, 0 ], [ 157, - 28.5, 0 ], [ 262, - 74, 0 ] ])
        {
            this.addBox(x, 0.75, z, 3, 0.9, 1.5, '#8a4a26')
            this.addBox(x, 1.24, z, 3.4, 0.1, 1.9, '#c98a4a')
            for(const side of [ - 1, 1 ])
            {
                this.addBeam([ x + side * 1.45, 1.2, z - 0.6 ], [ x + side * 1.45, 2.7, z - 0.6 ], 0.09, INK)
                this.addBeam([ x + side * 1.45, 1.2, z + 0.6 ], [ x + side * 1.45, 2.7, z + 0.6 ], 0.09, INK)
                this.addTube(x + side * 0.5, 1.38, z, 0.2, 0.12, 0.2, CREAM, 0, 8)
                this.addBox(x + side * 1.1, 0.3, z + 0.78, 0.6, 0.6, 0.1, INK)
                this.addPattern(0, x, 2.45, z + side * 0.92, 3.2, 0.55, side > 0 ? 0 : Math.PI, 0, 1)
                this.addPattern(0, x, 2.45, z + side * 0.9, 3.2, 0.55, side > 0 ? Math.PI : 0, 0, 1)
            }
            this.addTiles(x, 2.8, z, 4.2, 2.7, VERMILION, 0.8)
            this.addLantern(x + 1.9, 2.2, z + 0.9, 0.3)
            this.addSolid(x, 0, z, 3, 2.6, 1.5)
        }
    }

    /**
     * Landmarks
     */
    // Gate of the thunder, in Asakusa, with its paper lantern of 700 kilos
    addKaminarimon(x, z)
    {
        for(const side of [ - 1, 1 ])
        {
            const bay = x + side * 7.2
            for(const [ dx, dz ] of [ [ - 1.6, - 1.4 ], [ 1.6, - 1.4 ], [ - 1.6, 1.4 ], [ 1.6, 1.4 ] ])
            {
                this.addTube(bay + dx, 2.9, z + dz, 0.3, 0.34, 6, VERMILION)
                this.addTube(bay + dx, 0.15, z + dz, 0.48, 0.52, 0.5, STEEL)
            }
            this.addBox(bay, 2.5, z, 3, 4.6, 2.4, CREAM)
            for(const out of [ - 1, 1 ])
            {
                // Lattice, where the gods of wind and thunder stand
                this.addBox(bay, 2.5, z + out * 1.24, 2.4, 3.4, 0.05, '#5a2c18')
                for(let k = - 4; k <= 4; k++)
                    this.addBox(bay + k * 0.28, 2.5, z + out * 1.29, 0.07, 3.4, 0.05, VERMILION)
                this.addLantern(bay - side * 2.2, 4.4, z + out * 1.5, 0.42)
            }
            this.addSolid(bay, - 0.5, z, 3.9, 6.5, 3.4)
        }
        for(const [ y, w, h, d, colour ] of [ [ 5.7, 19.4, 0.55, 3.4, VERMILION ], [ 6.2, 18.8, 0.5, 3, CREAM ], [ 6.65, 20, 0.45, 3.8, VERMILION ] ])
            this.addBox(x, y, z, w, h, d, colour)
        for(let k = - 8; k <= 8; k++)
            this.addBox(x + k * 1.12, 6.2, z, 0.22, 0.5, 3.1, VERMILION)
        this.addTiles(x, 7, z, 23, 7.4, undefined, 2.6)
        for(const side of [ - 1, 1 ])
        {
            this.addBox(x + side * 6.6, 9.75, z, 0.3, 0.9, 0.5, GOLD, GLOW)
            this.addNeon(x, 5.36, z + side * 1.7, 18.6, 0.08, 0.08, GOLD)
        }

        // Lantern: a barrel, black rims, golden rings
        const lantern = new THREE.CylinderGeometry(1, 1, 3.1, 24, 6, true)
        const { position } = lantern.attributes
        for(let i = 0; i < position.count; i++)
        {
            const k = 1.32 + Math.sqrt(Math.max(0, 1 - Math.pow(position.getY(i) / 1.75, 2))) * 0.42
            position.setXYZ(i, position.getX(i) * k, position.getY(i), position.getZ(i) * k)
        }
        // A sign on each side of the road
        lantern.rotateY(- Math.PI / 2)
        lantern.translate(x, 4.55, z)
        this.addPrint(lantern, PICTURES.lantern)
        this.addTube(x, 6, z, 1.1, 1.35, 0.3, INK)
        this.addTube(x, 3, z, 1.35, 1.1, 0.28, INK)
        this.addTube(x, 2.84, z, 0.8, 0.7, 0.1, GOLD, GLOW)
    }

    // Five roofs, one above the other
    addPagoda(x, z)
    {
        this.addBox(x, 0.35, z, 9.4, 0.9, 9.4, '#a59ca6')
        this.addBox(x, 0.82, z, 8.6, 0.1, 8.6, STEEL)
        let y = 0.8
        for(let i = 0; i < 5; i++)
        {
            const w = 6 - i * 0.62, h = 2.5 - i * 0.12
            this.addBox(x, y + h / 2, z, w, h, w, CREAM)
            for(const a of [ - 1, 1 ])
                for(let k = - 1; k <= 1; k++)
                {
                    this.addBox(x + k * w / 2, y + h / 2, z + a * w / 2, 0.34, h, 0.34, VERMILION)
                    this.addBox(x + a * w / 2, y + h / 2, z + k * w / 2, 0.34, h, 0.34, VERMILION)
                }
            for(const a of [ - 1, 1 ])
            {
                this.addBox(x, y + h * 0.48, z + a * (w / 2 + 0.03), w * 0.62, h * 0.5, 0.06, [ 1.7, 0.95, 0.4 ], GLOW)
                this.addBox(x + a * (w / 2 + 0.03), y + h * 0.48, z, 0.06, h * 0.5, w * 0.62, [ 1.7, 0.95, 0.4 ], GLOW)
                // Balcony
                this.addBox(x, y + 0.3, z + a * (w / 2 + 0.5), w + 1.1, 0.1, 0.1, VERMILION)
                this.addBox(x + a * (w / 2 + 0.5), y + 0.3, z, 0.1, 0.1, w + 1.1, VERMILION)
            }
            y += h
            this.addTiles(x, y, z, w + 3.6, w + 3.6, undefined, 1.25)
            for(const a of [ - 1, 1 ])
                for(const b of [ - 1, 1 ])
                    this.addBox(x + a * (w / 2 + 1.55), y + 0.02, z + b * (w / 2 + 1.55), 0.16, 0.3, 0.16, GOLD, GLOW)
            y += 0.95
        }
        this.addBeam([ x, y, z ], [ x, y + 5.4, z ], 0.16, GOLD, GLOW)
        for(let k = 0; k < 6; k++)
            this.addTube(x, y + 1.1 + k * 0.52, z, 0.52 - k * 0.05, 0.52 - k * 0.05, 0.12, '#c98a2a')
        this.addSolid(x, - 0.5, z, 8.8, 20, 8.8)
    }

    // The elevated line around Tokyo, with a station
    addRailway()
    {
        const { x0, x1, z, y } = RAIL
        const length = x1 - x0, middle = (x0 + x1) / 2
        this.addBox(middle, y - 0.45, z, length, 0.7, 4.6, '#b3aab0')
        this.addBox(middle, y - 0.95, z, length, 0.3, 3.2, '#7d7484')
        for(const side of [ - 1, 1 ])
        {
            this.addBox(middle, y + 0.2, z + side * 2.25, length, 0.75, 0.16, CREAM)
            this.addNeon(middle, y - 0.72, z + side * 2.34, length, 0.1, 0.06, [ 0.5, 2.2, 0.5 ])
            this.addBox(middle, y - 0.04, z + side * 0.62, length, 0.12, 0.1, STEEL)
        }
        for(let x = x0 + 5; x < x1; x += 14)
        {
            // The road goes through
            if(Math.abs(x - 168) < 7)
                continue
            for(const side of [ - 1, 1 ])
                this.addBox(x, (y - 1) / 2, z + side * 1.5, 1.1, y - 1, 0.9, '#a59ca6')
            this.addBox(x, y - 1.25, z, 1.3, 0.5, 4.4, '#a59ca6')
            this.addSolid(x, 0, z, 1.2, y - 1.4, 4)
            // Wires
            this.addBox(x, y + 1.9, z + 2.1, 0.14, 4.2, 0.14, STEEL)
            this.addBox(x, y + 3.8, z + 0.9, 0.1, 0.1, 2.5, STEEL)
        }
        this.addBox(middle, y + 3.6, z, length, 0.04, 0.04, INK)
        for(const x of [ x0 - 1, x1 + 1 ])
        {
            // The trains come out of a building at each end
            this.addWall(x, - 0.4, z, 11, y + 6.6, 7.4, WALLS[x < 200 ? 0 : 3], 0.4)
            const side = x < 200 ? 1 : - 1
            this.addBox(x + side * 5.52, y + 1.9, z, 0.06, 4, 3.9, INK)
            this.addNeon(x + side * 5.56, y + 4, z, 0.08, 0.14, 4.1, [ 0.5, 2.2, 0.5 ])
            this.addPicture('station', x + side * 5.6, y + 5, z, 5.6, 1.4, side * Math.PI / 2)
            this.addTiles(x, y + 6.2, z, 12.6, 9)
            this.addSolid(x, - 0.5, z, 11, y + 6, 7.4)
        }
        // Station
        this.addBox(222, y + 0.35, z - 3.6, 26, 0.5, 2.6, '#cfc6cc')
        this.addBox(222, y + 0.62, z - 2.6, 26, 0.03, 0.3, '#ffc53d')
        this.addBox(222, y + 4.4, z - 3.4, 27, 0.22, 3.6, CREAM)
        this.addPattern(2, 222, y + 4.4, z - 5.24, 27, 0.6, Math.PI, 0, 1)
        this.addPattern(2, 222, y + 4.4, z - 1.56, 27, 0.6, 0, 0, 1)
        for(let k = - 2; k <= 2; k++)
        {
            this.addBox(222 + k * 6, y + 2.4, z - 4.2, 0.2, 3.9, 0.2, STEEL)
            this.addBox(222 + k * 6, 3.1, z - 4.2, 0.7, 6.2, 0.7, '#a59ca6')
            this.addSolid(222 + k * 6, 0, z - 4.2, 0.8, 5, 0.8)
        }
        for(const x of [ 215, 229 ])
            for(const side of [ 0, 1 ])
                this.addPicture('station', x, y + 3.1, z - 3.4 + (side ? - 0.04 : 0.04), 4, 1, side * Math.PI)
        for(const x of [ 180, 252 ])
            for(const side of [ - 1, 1 ])
                this.addSign('wide', x < 200 ? 6 : 0, x, y - 0.3, z + side * 2.45, 1.1, side > 0 ? 0 : Math.PI)
    }

    // Round tower at the crossing, traffic lights that lie on their side
    addCrossing()
    {
        const x = 205.4, z = - 101.4
        this.addTube(x, 11, z, 4.2, 4.2, 23, '#e6e2ea', 0, 28)
        for(let k = 0; k < 8; k++)
            this.addTube(x, 5.6 + k * 2.1, z, 4.26, 4.26, 0.9, k % 3 ? [ 1.5, 1.1, 0.6 ] : [ 0.5, 0.95, 1.4 ], GLOW, 28)
        for(const [ y, colour ] of [ [ 4.3, PINK ], [ 22.6, CYAN ] ])
            for(let k = 0; k < 28; k++)
            {
                const angle = k / 28 * Math.PI * 2
                this.addNeon(x + Math.cos(angle) * 4.35, y, z + Math.sin(angle) * 4.35, 0.12, 0.2, 1.02, colour, 0, [ 0, - angle, 0 ])
            }
        for(let k = 0; k < 4; k++)
        {
            const angle = k * Math.PI / 2 - Math.PI / 4
            this.addPicture([ 'cafe', 'flowers', 'books', 'game' ][k], x + Math.sin(angle) * 4.1, 1.6, z + Math.cos(angle) * 4.1, 6, 3, angle)
        }
        this.addSolid(x, - 0.5, z, 7.6, 24, 7.6)
        const away = 4.7
        this.addBox(x - Math.SQRT1_2 * away, 13.4, z + Math.SQRT1_2 * away, 6.6, 6.6, 0.5, INK, 0, [ 0, - Math.PI / 4, 0 ])

        for(const [ a, b ] of [ [ - 1, - 1 ], [ 1, 1 ], [ - 1, 1 ], [ 1, - 1 ] ])
        {
            const px = 196 + a * 5.5, pz = - 92 + b * 5.5
            this.addTube(px, 2.8, pz, 0.09, 0.12, 5.6, '#d8d0c8', 0, 8)
            this.addBeam([ px, 5.4, pz ], [ px - a * 2.4, 5.6, pz ], 0.09, '#d8d0c8')
            this.addBox(px - a * 2.4, 5.6, pz, 1.7, 0.56, 0.3, INK)
            for(const side of [ - 1, 1 ])
                for(let k = 0; k < 3; k++)
                    this.addBox(px - a * 2.4 + (k - 1) * 0.5, 5.6, pz + side * 0.17, 0.34, 0.34, 0.04, k === 2 ? [ 3, 0.2, 0.1 ] : k ? [ 0.3, 0.22, 0.04 ] : [ 0.03, 0.25, 0.2 ], GLOW)
            this.addSolid(px, 0, pz, 0.3, 5, 0.3)
        }
    }

    // The cat that calls the guests, on a roof at the crossing. Its paw is moved by updateScreens()
    addLuckyCat()
    {
        const at = new THREE.Matrix4().makeRotationY(Math.PI / 4).setPosition(187.2, 6.5, - 100.7)
        const WHITE = '#fff6ea'
        const body = this.getPiece(() =>
        {
            this.addTube(0, 0.25, 0, 2.7, 2.9, 0.5, VERMILION, 0, 20)
            this.addBall(0, 2.3, 0, 2.2, WHITE, 0, [ 1, 1.05, 0.9 ])
            this.addBall(0, 5.2, 0.1, 1.95, WHITE, 0, [ 1.14, 0.92, 0.95 ])
            this.addTube(0, 3.75, 0.05, 1.55, 1.7, 0.42, '#c81e18', 0, 20)
            this.addBall(0, 3.55, 1.72, 0.42, GOLD, GLOW)
            this.addBall(0, 1.9, 1.75, 0.95, [ 2, 1.2, 0.25 ], GLOW, [ 0.8, 1.15, 0.3 ])
            this.addBall(0, 5.02, 1.98, 0.17, [ 1.6, 0.4, 0.6 ], GLOW, [ 1.2, 0.8, 0.8 ])
            for(const side of [ - 1, 1 ])
            {
                const ear = (size, z, colour) =>
                {
                    const geometry = new THREE.ConeGeometry(size, size * 1.5, 4)
                    geometry.rotateY(Math.PI / 4)
                    geometry.scale(1, 1, 0.55)
                    geometry.rotateZ(- side * 0.32)
                    geometry.translate(side * 1.32, 6.85, z)
                    this.addPart(geometry, colour)
                }
                ear(0.85, 0, WHITE)
                ear(0.5, 0.24, '#ff9db0')
                // Smiling eyes and mouth
                const line = (radius, x, y, z, turn, colour = INK) =>
                {
                    const geometry = new THREE.TorusGeometry(radius, 0.075, 5, 10, Math.PI)
                    geometry.rotateZ(turn)
                    geometry.rotateY(side * 0.3)
                    geometry.translate(x, y, z)
                    this.addPart(geometry, colour)
                }
                line(0.32, side * 0.86, 5.4, 1.78, 0)
                line(0.2, side * 0.2, 4.82, 1.95, Math.PI)
                this.addBall(side * 1.25, 0.75, 1.35, 0.75, WHITE, 0, [ 1, 0.7, 1.2 ])
                this.addBall(side * 1.42, 4.85, 1.45, 0.3, '#ff9d9d', 0, [ 1, 0.7, 0.4 ])
            }
            this.addBall(1.75, 2.6, 0.9, 0.62, WHITE, 0, [ 0.8, 1.5, 0.9 ])
        })
        body.applyMatrix4(at)
        this.parts.walls.push(body)
        this.catPlace = at
    }

    // Way to the drag race, at the end of the main street
    addMotorway(x, z)
    {
        for(const side of [ - 1, 1 ])
        {
            this.addTube(x, 4, z + side * 6, 0.32, 0.38, 8, STEEL)
            this.addSolid(x, 0, z + side * 6, 0.8, 8, 0.8)
            for(let k = 0; k < 5; k++)
                this.addNeon(x, 1.2 + k * 1.3, z + side * 5.62, 0.1, 0.9, 0.1, k % 2 ? CYAN : PINK, 0.8)
        }
        this.addBox(x, 7.6, z, 0.4, 0.4, 13, STEEL)
        this.addBox(x, 6.7, z, 0.2, 2.8, 11, INK)
        this.addPicture('motorway', x - 0.14, 6.7, z, 10.6, 2.65, - Math.PI / 2)
        this.addPicture('motorway', x + 0.14, 6.7, z, 10.6, 2.65, Math.PI / 2)
        for(let k = 0; k < 3; k++)
            for(const side of [ - 1, 1 ])
                this.addNeon(x - 3.6 + k * 1.3, 0.06, z + side * 0.75, 2.1, 0.06, 0.4, CYAN, 0.8, [ 0, side * 0.75, 0 ])
        const { interactivePoints, inputs } = this.game
        interactivePoints.create(
            new THREE.Vector3(x - 1, 2.2, z), 'Drag race', InteractivePoints.ALIGN_LEFT, InteractivePoints.STATE_CONCEALED,
            async () => { (await import('../Party/Party.js')).Party.play('drag') },
            () => { inputs.interactiveButtons.addItems([ 'interact' ]) },
            () => { inputs.interactiveButtons.removeItems([ 'interact' ]) },
            () => { inputs.interactiveButtons.removeItems([ 'interact' ]) }
        )
    }

    /**
     * Big screens, the paw of the cat and the train
     */
    setScreens()
    {
        this.screens = [ [ 186.9, 9.6, - 87.76, 7.4, 7.4, Math.PI, 0 ], [ 205.1, 7.9, - 87.76, 6, 6, Math.PI, 2 ], [ 205.4 - Math.SQRT1_2 * 5, 13.4, - 101.4 + Math.SQRT1_2 * 5, 6.2, 6.2, - Math.PI / 4, 1 ] ].map(([ x, y, z, w, h, rotation, first ]) =>
        {
            const geometry = new THREE.PlaneGeometry(w, h)
            const mesh = new THREE.Mesh(geometry, this.gate.materials.signs)
            mesh.position.set(x, y, z)
            mesh.rotation.y = rotation
            mesh.visible = false
            this.group.add(mesh)
            return { mesh, first, shown: null }
        })
        this.screenTime = 0

        const paw = this.getPiece(() =>
        {
            this.addBall(0, 1.05, 0, 0.66, '#fff6ea', 0, [ 0.85, 1.9, 0.85 ])
            this.addBall(0, 2.25, 0.12, 0.74, '#fff6ea')
            this.addBall(0, 2.2, 0.72, 0.26, '#ff9db0', 0, [ 1, 1, 0.5 ])
        })
        this.paw = new THREE.Mesh(paw, this.gate.materials.walls)
        this.paw.position.set(- 2.05, 3.1, 0.55).applyMatrix4(this.catPlace)
        this.paw.quaternion.setFromRotationMatrix(this.catPlace)
        this.paw.rotation.reorder('YXZ')
        this.paw.castShadow = true
        this.paw.visible = false
        this.group.add(this.paw)
    }

    updateScreens(delta)
    {
        this.screenTime += delta
        this.paw.rotation.x = Math.max(0, Math.sin(this.screenTime * 2.6)) * 0.62
        const names = [ 'wave', 'drift', 'cat', 'fuji' ]
        for(const screen of this.screens)
        {
            // The next picture slides up
            const at = this.screenTime / 6 + screen.first * 1.3
            const index = Math.floor(at)
            if(screen.shown === index)
                continue
            screen.shown = index
            const [ x, y, w, h ] = PICTURES[names[index % 4]]
            const { uv } = screen.mesh.geometry.attributes
            const u = (x + 1) / 2048, v = 1 - (y + h - 1) / 2048, du = (w - 2) / 2048, dv = (h - 2) / 2048
            uv.setXY(0, u, v + dv)
            uv.setXY(1, u + du, v + dv)
            uv.setXY(2, u, v)
            uv.setXY(3, u + du, v)
            uv.needsUpdate = true
        }
    }

    setTrain()
    {
        const GREEN = [ 0.5, 1.7, 0.35 ]
        const geometry = this.getPiece(() =>
        {
            this.addBox(0, 1.75, 0, 9.4, 2.7, 2.5, '#d8dde2')
            this.addBox(0, 3.2, 0, 9.2, 0.3, 2.1, '#a7aecb')
            this.addBox(0, 0.32, 0, 8.6, 0.4, 2, INK)
            for(const side of [ - 1, 1 ])
            {
                this.addBox(0, 1, side * 1.26, 9.42, 0.36, 0.03, GREEN, GLOW)
                this.addBox(0, 2.85, side * 1.26, 9.42, 0.14, 0.03, GREEN, GLOW)
                for(let k = - 3; k <= 3; k++)
                    this.addBox(k * 1.28, 2.05, side * 1.27, k % 2 ? 0.98 : 0.7, 1, 0.03, [ 1.9, 1.5, 0.95 ], GLOW)
                this.addBox(side * 4.72, 1.95, 0, 0.04, 1.4, 2.1, INK)
                this.addBox(side * 4.74, 0.95, 0.85, 0.05, 0.2, 0.36, side > 0 ? [ 3, 2.8, 2.2 ] : [ 3, 0.2, 0.1 ], GLOW)
                this.addBox(side * 4.74, 0.95, - 0.85, 0.05, 0.2, 0.36, side > 0 ? [ 3, 2.8, 2.2 ] : [ 3, 0.2, 0.1 ], GLOW)
            }
        })
        this.train = { at: 30, cars: [ 0, 1, 2, 3 ].map(() =>
        {
            const mesh = new THREE.Mesh(geometry, this.gate.materials.walls)
            mesh.position.set(222, RAIL.y, RAIL.z)
            mesh.castShadow = true
            mesh.visible = false
            this.group.add(mesh)
            return mesh
        }) }
    }

    updateTrain(delta)
    {
        const { train } = this
        // Slow through the station, then a rest in the tunnel
        const middle = RAIL.x0 + train.at - 15
        train.at += delta * (middle > 185 && middle < 250 ? Math.max(5, Math.abs(middle - 220) * 0.45) : 19)
        if(train.at > 260)
            train.at = - 20
        train.cars.forEach((mesh, i) =>
        {
            mesh.position.x = RAIL.x0 + train.at - i * 9.8
            mesh.visible = mesh.position.x > RAIL.x0 - 1 && mesh.position.x < RAIL.x1 + 1
        })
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
        this.cars = [ [ '#b4b8c6', 0, 15 ], [ '#ffb31c', 0.09, 15.4, false, true ], [ '#3a57c8', 0.52, 14 ], [ '#e23a1e', 0.3, 13.5, true ], [ '#22407a', 0.75, 14.5, true, true ] ].map(([ colour, start, speed, isInner, isTaxi ]) =>
        {
            const mesh = new THREE.Mesh(this.getCar(colour, isTaxi), this.gate.materials.walls)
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
        this.updateScreens(delta)
        this.updateTrain(delta)
        this.updateDrift(delta)
    }
}
