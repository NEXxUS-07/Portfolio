import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { ball, box, part, tube } from '../World/Props.js'
import { wildRock } from '../World/Wild.js'
import { InteractivePoints } from '../InteractivePoints.js'
import { Player } from '../Player.js'
import { drawSignature, drawSticker } from '../../../../admin/wallArt.js'
import { person } from './people.js'
import { cloud, coat, loft, orb, plain } from './skins.js'
import { withTint, Worlds } from './Worlds.js'
import { clamp } from '../utilities/maths.js'

const OCHRE = '#8e2f17', RUST = '#b8521f', COAL = '#2a1a14', CHALK = '#f2e2c2'
const PIXELS = { width: 2048, height: 720 }
const SCENE = 10          // Seconds from the arrival to the end

const stone = (radius, at, scale, seed, detail = 3) => wildRock(radius, at, scale, { seed, detail, moss: 0.02, dark: '#5e2f20', light: '#bd754d', green: '#8a6a3a', layers: 1.1, turn: seed })

// Meat on the bone
const meat = (size = 1) => [
    loft([ [ - 0.2, 0, 0, 0.05 ], [ - 0.12, 0, 0, 0.13, 0.12 ], [ 0.06, 0.01, 0, 0.17, 0.15 ], [ 0.22, 0, 0, 0.1 ], [ 0.27, 0, 0, 0.04 ] ], coat('#7a2f17', '#a5502a', { spot: '#f0c08a', mark: (p) => cloud(p.x * 16, p.y * 9, p.z * 16) > 0.68 ? 0.6 : 0, rough: 0.3, fine: 18 }), { sides: 14, steps: 5 }),
    loft([ [ - 0.46, 0, 0, 0.034 ], [ 0, 0, 0, 0.03 ], [ 0.44, 0, 0, 0.034 ] ], plain('#f3e8cf', 0.06), { sides: 7 }), ...[ - 0.48, 0.46 ].flatMap(x => [ - 1, 1 ].map(s => orb(0.05, plain('#f8efda', 0.05), [ x, s * 0.03, 0 ], [ 1, 1, 0.9 ], { detail: 2 })))
].map(piece => piece.scale(size, size, size))

/**
 * Where the Safari ends: a shelter below the cliff with drawings of the first people, and those of the visitors of this site
 * between them. They live here, and whoever makes it to their fire gets a piece of meat.
 */
export class OldCaves
{
    constructor(land, [ x, z, y, turn ])
    {
        this.land = land
        this.game = land.game
        this.turn = turn
        this.isFilmed = false
        this.group = new THREE.Group()
        this.group.position.set(x, y, z)
        this.group.rotation.y = turn
        land.group.add(this.group)
        this.matrix = new THREE.Matrix4().makeRotationY(turn).setPosition(x, y, z)
        this.position = this.toWorld(4, 0, 0)

        this.setRocks()
        this.setWall()
        this.setPeople()
        const { interactivePoints } = this.game
        this.point = interactivePoints.create(this.toWorld(1.5, 1.6, - 4.4), 'Visit the old caves', InteractivePoints.ALIGN_RIGHT, InteractivePoints.STATE_CONCEALED, () => { this.game.world.trail.run || this.arrive(true) })
    }

    // Local metres: +x into the mountain
    toWorld(x, y, z)
    {
        const point = new THREE.Vector3(x, y, z).applyMatrix4(this.matrix)
        return this.land.at(point.x, point.y, point.z)
    }

    add(pieces, parent = this.group, shadow = true)
    {
        const mesh = new THREE.Mesh(withTint(pieces.length > 1 ? mergeGeometries(pieces) : pieces[0]), this.land.material)
        mesh.castShadow = shadow
        mesh.receiveShadow = true
        parent.add(mesh)
        return mesh
    }

    setRocks()
    {
        const wall = Array.from({ length: 9 }, (_, i) => { const a = (i - 4) / 4 * 1.45; return stone(3.2, [ 6.4 + Math.cos(a) * 11.4, 2 + i % 2 * 0.6, Math.sin(a) * 12 ], [ 0.8, 1.9, 1.15 ], 200 + i) })
        this.add([
            ...wall,
            // The roof hangs over, the lamp of the evening comes in below
            ...[ [ 9.5, 9.1, 0, 6.6 ], [ 8, 8.9, - 7, 4.9 ], [ 8, 8.8, 7, 4.9 ], [ 4.4, 9.4, 3.2, 3.6 ], [ 4.6, 9.2, - 3.4, 3.6 ] ].map(([ x, y, z, r ], i) => stone(r, [ x, y, z ], [ 1.05, 0.34, 1.05 ], 220 + i, 4)),
            // Pillars at the sides, blocks that fell
            ...[ - 1, 1 ].flatMap(s => [ stone(2.1, [ 1.4, 1.4, s * 10.2 ], [ 1, 1.5, 1 ], 230 + s), stone(1.8, [ 2.2, 5.4, s * 10 ], [ 1.1, 1.5, 1.1 ], 234 + s), stone(1, [ - 1.8, 0.2, s * 11.6 ], [ 1.2, 0.8, 1 ], 238 + s), stone(0.5, [ - 0.4, 0.1, s * 8 ], [ 1.2, 0.8, 1 ], 242 + s, 2) ]),
            // Seats around the fire
            ...[ 0.6, 2.2, 3.9, 5.3 ].map((a, i) => stone(0.42, [ 4.4 + Math.cos(a) * 2.2, 0.1, Math.sin(a) * 2.2 ], [ 1.1, 0.75, 1.1 ], 250 + i, 2)),
            ...Array.from({ length: 9 }, (_, i) => stone(0.2, [ 4.4 + Math.cos(i * 0.7) * 0.7, 0.07, Math.sin(i * 0.7) * 0.7 ], [ 1.1, 0.8, 1 ], 260 + i, 1))
        ])
        const hides = [ '#a8743f', '#7a4a2a', '#c79a63' ]
        this.add([
            ...[ 0, 1, 2 ].map(i => tube(0.08, 0.09, 1.1, 6, '#4a2c1c', [ 4.4, 0.22, 0 ], [ 0.95, i * 2.1, 0 ])),
            // A spit with a roast, spears, bowls with colours, a hide that dries, bones of a mammoth
            ...[ - 1, 1 ].flatMap(s => [ tube(0.035, 0.05, 1.4, 5, '#5d3a22', [ 4.4, 0.6, s * 0.95 ], [ 0, 0, 0.2 ]), tube(0.035, 0.05, 1.4, 5, '#5d3a22', [ 4.4, 0.6, s * 0.95 ], [ 0, 0, - 0.2 ]) ]), tube(0.03, 0.03, 2.2, 5, '#5d3a22', [ 4.4, 1.2, 0 ], [ Math.PI / 2, 0, 0 ]),
            ...meat(1.4).map(piece => piece.rotateY(Math.PI / 2).translate(4.4, 1.2, 0)),
            ...[ 0, 1, 2, 3 ].flatMap(i => [ tube(0.022, 0.026, 2.5, 5, '#7a5030', [ 3 + i * 0.14, 1.2, 8 - i * 0.2 ], [ 0.12, 0, 0.1 * i ]), part(new THREE.ConeGeometry(0.06, 0.26, 4), '#8f8c86', [ 2.88 - i * 0.02 + i * 0.12, 2.52, 8.15 - i * 0.2 ]) ]),
            ...[ OCHRE, RUST, COAL, CHALK ].flatMap((colour, i) => [ tube(0.17, 0.11, 0.12, 9, '#7a4a30', [ 11.6, 0.08, - 2.6 + i * 0.5 ]), tube(0.14, 0.14, 0.03, 9, colour, [ 11.6, 0.14, - 2.6 + i * 0.5 ]) ]),
            ...[ - 1, 1 ].map(s => tube(0.05, 0.06, 2.4, 5, '#5d3a22', [ 5.4 + s * 0.9, 1.2, - 7.8 ])), tube(0.04, 0.04, 2.2, 5, '#5d3a22', [ 5.4, 2.3, - 7.8 ], [ 0, 0, Math.PI / 2 ]), box(1.5, 1.6, 0.05, hides[0], [ 5.4, 1.4, - 7.8 ], [ 0.06, 0, 0 ]),
            ...[ 0, 1, 2 ].map(i => tube(0.7 - i * 0.05, 0.75, 0.07, 11, hides[i], [ 8.4 + i * 0.35, 0.05 + i * 0.05, 5.6 - i * 1.2 ], [ 0, i, 0 ], [ 1.4, 1, 0.9 ])),
            ...[ - 1, 1 ].map(s => part(new THREE.TorusGeometry(2, 0.11, 6, 14, 1.7), '#efe3c6', [ - 0.2, - 0.1, s * 9.1 ], [ 0, s * 0.5, 0.5 ]))
        ])
        this.land.fires.push(this.toWorld(4.4, 0.35, 0), this.toWorld(4.4, 0.35, 0))

        // What the car cannot pass. The way to the fire stays free
        const block = (x, z, w, h, d, turn = 0) => { const p = new THREE.Vector3(x, 0, z).applyMatrix4(this.matrix); return [ p.x, p.y - 0.5, p.z, w, h, d, this.turn + turn ] }
        this.land.collide([ block(15, 0, 2, 9, 13), block(12.4, 8.4, 2, 9, 7, 0.9), block(12.4, - 8.4, 2, 9, 7, - 0.9), ...[ - 1, 1 ].flatMap(s => [ block(6.4, s * 11.4, 10, 9, 2.4), block(1.4, s * 10.2, 3, 7, 3) ]), block(4.4, 0, 1.6, 1.6, 2.4) ])
    }

    // The painted wall, bent around the fire, and two small caves beside it
    setWall()
    {
        const { width, height } = PIXELS, canvas = this.canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        this.map = new THREE.CanvasTexture(canvas)
        this.map.colorSpace = THREE.SRGBColorSpace
        this.map.anisotropy = 8
        const material = Worlds.boardMaterial(this.map, 0.92)
        const bend = (geometry, make) =>
        {
            const { position } = geometry.attributes, v = new THREE.Vector3()
            for(let i = 0; i < position.count; i++)
                position.setXYZ(i, ...make(v.fromBufferAttribute(position, i)))
            return new THREE.Mesh(geometry, material)
        }
        // Not a wall of a house: it goes in and out
        const rough = (x, y) => (cloud(x * 0.7 + 9, y * 0.7, 2) - 0.5) * 0.9
        const main = bend(new THREE.PlaneGeometry(2, 1, 72, 18), ({ x, y }) => { const a = x * 1.25, r = 7.3 + rough(x * 9, y * 7); return [ 6 + Math.cos(a) * r, (y + 0.5) * 6.6 - 0.1, Math.sin(a) * r * 1.12 ] })
        this.group.add(main)
        this.draw([])

        // Small caves: go in and look
        for(const side of [ - 1, 1 ])
        {
            const at = [ - 6.5, side * 13.2 ], own = new THREE.Group()
            own.position.set(at[0], 0, at[1])
            own.rotation.y = - side * Math.PI / 2
            this.group.add(own)
            this.add([ ...[ - 1, 1 ].flatMap(s => [ stone(1.5, [ 0.6, 1, s * 3.1 ], [ 1.1, 1.3, 0.9 ], 300 + side * 7 + s), stone(1.3, [ 0.9, 3.1, s * 2.7 ], [ 1.1, 1, 0.9 ], 304 + side * 7 + s) ]), stone(2.3, [ 1, 4.7, 0 ], [ 0.95, 0.5, 1.45 ], 310 + side), stone(2.6, [ 3.6, 1.8, 0 ], [ 0.8, 1.2, 1.3 ], 312 + side) ], own)
            const picture = this.getPicture(side)
            const plate = bend(new THREE.PlaneGeometry(1, 1, 16, 10), ({ x, y }) => [ 1.7 + Math.cos(x * 2.2) * 0.7 + rough(x * 5 + side, y * 4) * 0.25, (y + 0.5) * 3 + 0.2, x * 4.6 ])
            plate.material = Worlds.boardMaterial(picture, 0.9)
            own.add(plate)
        }
    }

    // Bare rock with soot, the ground of every picture
    prepare(c, w, h, seed)
    {
        const light = c.createLinearGradient(0, 0, 0, h)
        light.addColorStop(0, '#6a3a26')
        light.addColorStop(0.45, '#c08a5e')
        light.addColorStop(1, '#9a5f3e')
        c.fillStyle = light
        c.fillRect(0, 0, w, h)
        let s = seed
        const random = () => (s = (s * 9301 + 49297) % 233280) / 233280
        for(let i = 0; i < 420; i++)
        {
            c.globalAlpha = 0.05 + random() * 0.07
            c.fillStyle = [ '#4a2718', '#e8b98a', '#7a452c' ][i % 3]
            c.beginPath()
            c.ellipse(random() * w, random() * h, 20 + random() * 110, 6 + random() * 34, random() * 0.6 - 0.3, 0, 7)
            c.fill()
        }
        c.globalAlpha = 0.4
        c.strokeStyle = '#4a2718'
        c.lineWidth = 2
        for(let i = 0; i < 26; i++)
        {
            let x = random() * w, y = random() * h
            c.beginPath()
            c.moveTo(x, y)
            for(let k = 0; k < 6; k++)
                c.lineTo(x += (random() - 0.4) * 60, y += (random() - 0.5) * 44)
            c.stroke()
        }
        c.globalAlpha = 1
        return random
    }

    draw(entries)
    {
        const { canvas } = this, c = canvas.getContext('2d'), { width: w, height: h } = canvas
        c.save()
        const random = this.prepare(c, w, h, 17)
        c.lineCap = c.lineJoin = 'round'
        // The hunt above, hands at the ends
        art.buffalo(c, 520, 150, 1.25, OCHRE)
        art.buffalo(c, 800, 190, 0.9, COAL)
        art.giraffe(c, 1080, 90, 1.1, RUST)
        art.elephant(c, 1420, 150, 1.25, OCHRE)
        art.antelope(c, 1680, 190, 0.9, RUST)
        art.antelope(c, 1240, 200, 0.75, COAL)
        for(let i = 0; i < 6; i++)
            art.hunter(c, 330 + i * 27 + (i > 2 ? 610 : 0), 215 + i % 2 * 12, 0.62, i % 2 ? COAL : OCHRE)
        for(const [ from, to ] of [ [ 40, 250 ], [ 1800, 2010 ] ])
            for(let i = 0; i < 9; i++)
                art.hand(c, from + random() * (to - from), 70 + random() * 560, 0.8 + random() * 0.35, [ OCHRE, CHALK, RUST ][i % 3], random() - 0.5)
        // What the visitors wrote on the wall of the island, in the colours of this place
        c.textAlign = 'center'
        c.textBaseline = 'middle'
        c.fillStyle = CHALK
        c.font = '700 54px "Amatic SC", sans-serif'
        c.fillText('Drawings of the visitors', w / 2, 328)
        const list = entries.filter(({ k }) => k === 'sign' || k === 'sticker').slice(0, 16)
        list.forEach((entry, i) =>
        {
            const x = 300 + i % 8 * 182, y = 368 + Math.floor(i / 8) * 164, tone = [ OCHRE, COAL, CHALK, RUST ][(i * 3 + Math.floor(i / 8)) % 4]
            entry.k === 'sign' ? drawSignature(c, entry.s, tone, x, y, 164, 110) : drawSticker(c, entry.s, x + 32, y + 4, 100)
            c.fillStyle = CHALK
            c.font = '700 32px "Amatic SC", sans-serif'
            c.fillText(entry.n, x + 82, y + 130, 160)
        })
        // Until somebody has written there: a car, the strangest animal they ever saw
        if(!list.length)
        {
            art.car(c, 700, 480, 1.5, COAL)
            for(let i = 0; i < 7; i++)
                art.hunter(c, 1050 + i * 78, 490 + i % 2 * 16, 1, i % 2 ? RUST : OCHRE)
        }
        c.restore()
        this.map.needsUpdate = true
    }

    getPicture(side)
    {
        const canvas = document.createElement('canvas')
        canvas.width = 640
        canvas.height = 420
        const c = canvas.getContext('2d')
        this.prepare(c, 640, 420, side > 0 ? 91 : 53)
        c.lineCap = c.lineJoin = 'round'
        if(side > 0)
        {
            art.elephant(c, 240, 150, 1.5, OCHRE)
            art.elephant(c, 440, 250, 0.75, RUST)
            art.sun(c, 540, 90, COAL)
            for(let i = 0; i < 5; i++)
                art.hunter(c, 90 + i * 60, 350, 0.8, COAL)
        }
        else
        {
            art.car(c, 330, 170, 1.7, OCHRE)
            art.sun(c, 90, 90, RUST)
            for(let i = 0; i < 7; i++)
                art.hunter(c, 90 + i * 76, 330 + i % 2 * 14, 0.95, i % 2 ? COAL : RUST)
        }
        for(let i = 0; i < 4; i++)
            art.hand(c, 60 + i * 172, side > 0 ? 60 + i % 2 * 26 : 392 - i % 2 * 20, 0.6, CHALK, i - 1)
        const map = new THREE.CanvasTexture(canvas)
        map.colorSpace = THREE.SRGBColorSpace
        return map
    }

    // Read once when somebody is close
    async look()
    {
        this.isAsked = true
        try
        {
            await document.fonts?.load?.('700 32px "Amatic SC"')
            const response = await fetch('/api/wall', { signal: AbortSignal.timeout(8000) })
            const state = response.ok ? await response.json() : null
            Array.isArray(state?.wall) && this.draw(state.wall)
        }
        catch(error) { this.draw([]) }
    }

    setPeople()
    {
        const list = [
            // At the fire, one at the wall, a hunter, a mother with a child, and one with a pot
            [ { down: 0.62, lean: 0.12, hands: [ [ 0.62, 0.62, 0.2 ], [ 0.62, 0.6, - 0.2 ] ], beard: '#2a1d17' }, 2.4, 1.5, - 0.7 ],
            [ { down: 0.62, lean: 0.1, isWoman: true, skin: '#7a4a2f', hands: [ [ 0.5, 0.4, 0.2 ], [ 0.5, 0.42, - 0.1 ] ] }, 6.1, 1.9, 2.3 ],
            [ { hands: [ [ 0.52, 1.5, 0.16 ], [ 0.2, 0.8, - 0.32 ] ], lean: 0.05, skin: '#5f3521' }, 12.1, 1.6, 0 ],
            [ { hands: [ [ 0.24, 1.05, 0.34 ], [ 0.12, 0.72, - 0.32 ] ], beard: '#1e1512', hide: '#7a4a2a' }, 1.6, - 6.9, Math.PI - 0.5 ],
            [ { size: 0.64, skin: '#7a4a2f', hands: [ [ 0.3, 1.2, 0.34 ], [ 0.3, 1.2, - 0.34 ] ], paint: false }, 0.9, 5.2, Math.PI + 0.35 ],
            [ { isWoman: true, hands: [ [ 0.32, 0.98, 0.16 ], [ 0.32, 0.98, - 0.16 ] ], skin: '#6b3d26', hide: '#c79a63' }, 2.2, 6.3, Math.PI + 0.3 ]
        ]
        this.people = list.map(([ look, x, z, turn ], i) =>
        {
            const pieces = person(look)
            i === 3 && pieces.push(tube(0.02, 0.024, 2.3, 5, '#7a5030', [ 0.27, 1.1, 0.34 ]), part(new THREE.ConeGeometry(0.055, 0.25, 4), '#8f8c86', [ 0.27, 2.36, 0.34 ]))
            i === 2 && pieces.push(tube(0.014, 0.018, 0.34, 5, '#5d3a22', [ 0.64, 1.52, 0.16 ], [ 0, 0, 1.2 ]))
            i === 5 && pieces.push(orb(0.19, plain('#9a5530', 0.2), [ 0.42, 1.02, 0 ], [ 1, 1, 1 ], { detail: 2 }), tube(0.1, 0.08, 0.1, 9, '#7a3f22', [ 0.42, 1.22, 0 ]))
            const mesh = this.add(pieces)
            mesh.position.set(x, 0, z)
            mesh.rotation.y = turn
            return { mesh, turn, phase: i * 1.7 }
        })
        // The elder, with a staff and white hair. The arm that gives is on its own
        this.elder = new THREE.Group()
        this.elder.position.set(1.7, 0, - 1.9)
        this.elder.rotation.y = Math.PI
        this.group.add(this.elder)
        this.add([ ...person({ skin: '#5f3521', hair: '#e9e2d6', beard: '#f2ece0', hide: '#c79a63', lean: 0.1, hands: [ [ 0.24, 0.95, 0.36 ], [ 0.06, 0.95, - 0.2 ] ] }), tube(0.024, 0.03, 1.9, 6, '#5d3a22', [ 0.3, 0.93, 0.36 ]), ball(0.06, CHALK, [ 0.3, 1.9, 0.36 ]) ], this.elder)
        this.arm = new THREE.Group()
        this.arm.position.set(0.08, 1.34, - 0.18)
        this.elder.add(this.arm)
        this.add([ loft([ [ 0, 0, 0, 0.056 ], [ 0.26, - 0.03, - 0.04, 0.045 ], [ 0.5, 0.02, 0, 0.036 ], [ 0.57, 0.03, 0, 0.038 ] ], coat('#5f3521', '#5f3521'), { sides: 8 }) ], this.arm)
        this.meat = this.add(meat(1.1))
        this.meat.visible = false
        this.arm.rotation.z = - 0.9
    }

    /**
     * The end of the way
     */
    arrive(isVisit = false)
    {
        const { player, world, audio, haptics, view } = this.game
        if(this.isFilmed)
            return
        this.isAsked || this.look()
        const spot = this.toWorld(- 2.2, 0, 0.6), turn = this.turn + Math.PI
        world.trail.put({ x: spot.x, y: spot.y, z: spot.z, angle: turn })
        view.chase?.face(turn)
        player.state = Player.STATE_LOCKED
        this.isFilmed = true
        this.isVisit = isVisit
        this.time = 0
        this.isGiven = false
        document.documentElement.classList.add('is-cheering', 'is-filming')
        world.arena.hud.say('The old caves', 3)
        audio.groups.get('fanfare')?.play()
        haptics?.play('win')
    }

    film(delta)
    {
        const { view, player, world, audio, haptics, ticker } = this.game, { cinematic, camera } = view
        const t = this.time += delta, isTall = camera.aspect < 1, ease = (a, b) => { const k = clamp((t - a) / (b - a), 0, 1); return k * k * (3 - 2 * k) }
        // Along the drawings, then to the elder
        const pan = ease(0.3, 4.6), near = ease(4.7, 6)
        const from = (this.from ??= new THREE.Vector3()).set(1.6 - near * 3.2, 2.5 - near * 0.5, - 4.2 + pan * 8.2 - near * 6.2), to = (this.to ??= new THREE.Vector3()).set(12.4 - near * 10.6, 2.7 - near * 1.2, - 6 + pan * 12 - near * 8.2)
        if(isTall)
            from.x -= 2.2
        cinematic.progress = 1
        cinematic.position.copy(this.toWorld(from.x, from.y, from.z))
        cinematic.target.copy(this.toWorld(to.x, to.y, to.z))
        this.point.group.visible = false

        // The arm goes up with the meat, and it flies to whoever has earned it
        const give = ease(5, 6.2)
        this.arm.rotation.z = - 0.9 + give * 0.95
        this.meat.visible = t > 4.7 && t < SCENE - 0.3
        const fly = ease(7, 7.9), hand = new THREE.Vector3(1.7 - 0.08 - 0.62 * Math.cos(this.arm.rotation.z), 1.4 + 0.62 * Math.sin(this.arm.rotation.z), - 1.72)
        this.meat.position.copy(hand).lerp(new THREE.Vector3(0.55, 1.62, - 2.15), fly)
        this.meat.rotation.set(0, ticker.elapsed * fly * 2.4 + 1.57, 0.3)
        this.meat.scale.setScalar(1 + fly * 0.12)
        if(t > 7 && !this.isGiven)
        {
            this.isGiven = true
            world.arena.hud.say('A piece of meat!', 3)
            audio.groups.get('fanfare')?.play()
            haptics?.play('win')
            world.confetti?.pop(this.toWorld(0, 2, - 2))
        }
        if(t < SCENE)
            return
        cinematic.progress = 0
        this.isFilmed = this.meat.visible = false
        this.arm.rotation.z = - 0.9
        document.documentElement.classList.remove('is-cheering', 'is-filming')
        this.point.group.visible = true
        if(player.state === Player.STATE_LOCKED)
            player.state = Player.STATE_DEFAULT
        this.isVisit && this.land.worlds.showCard({
            title: 'A piece of meat', text: 'Roasted over the oldest fire of the island. The elders share it with everybody who finds the way.',
            facts: [ [ '7 km', 'From the grass plains' ], [ '10 000', 'Years of drawings' ] ], isGold: true,
            buttons: [ { label: 'Look around', isMain: true }, { label: 'Sign the wall', action: () => { this.game.world.visitorWall?.open?.() } } ]
        })
    }

    update(delta)
    {
        const away = this.position.distanceToSquared(this.game.view.place)
        this.group.visible = away < 40000
        if(this.isFilmed)
            this.film(delta)
        if(away > 6400)
            return
        this.isAsked || this.look()
        const time = this.game.ticker.elapsed
        for(const { mesh, turn, phase } of this.people)
        {
            mesh.rotation.y = turn + Math.sin(time * 0.5 + phase) * 0.12
            mesh.scale.y = 1 + Math.sin(time * 1.6 + phase) * 0.008
        }
        // The child jumps, the painter paints
        const [ , , painter, , child ] = this.people
        child.mesh.position.y = Math.max(0, Math.sin(time * 5)) * 0.16
        painter.mesh.position.z = 1.6 + Math.sin(time * 0.7) * 0.4
    }
}

// Flat figures in one colour, as they are on the rocks of the Sahara and Drakensberg
const figure = (make) => (c, x, y, size, colour, turn = 0) =>
{
    c.save()
    c.translate(x, y)
    c.rotate(turn)
    c.scale(size, size)
    c.fillStyle = c.strokeStyle = colour
    c.globalAlpha = 0.86
    make(c)
    c.restore()
}
const legs_ = (c, xs, y, long, width) => { c.lineWidth = width; for(const x of xs) { c.beginPath(); c.moveTo(x, y); c.lineTo(x + 4, y + long * 0.55); c.lineTo(x, y + long); c.stroke() } }
const art = {
    buffalo: figure((c) => { c.beginPath(); c.moveTo(- 95, 5); c.bezierCurveTo(- 70, - 55, 0, - 50, 45, - 66); c.bezierCurveTo(85, - 60, 100, - 20, 112, 12); c.bezierCurveTo(95, 34, 70, 26, 52, 30); c.bezierCurveTo(0, 50, - 60, 38, - 95, 5); c.fill(); legs_(c, [ - 74, - 52, 24, 46 ], 18, 58, 11); c.lineWidth = 7; c.beginPath(); c.arc(100, - 34, 22, 0.3, 4.2, true); c.stroke(); c.lineWidth = 5; c.beginPath(); c.moveTo(- 93, 5); c.lineTo(- 112, 40); c.stroke() }),
    elephant: figure((c) => { c.beginPath(); c.ellipse(- 10, 0, 78, 48, 0, 0, 7); c.ellipse(74, - 18, 34, 34, 0, 0, 7); c.fill(); legs_(c, [ - 62, - 36, 22, 46 ], 26, 60, 21); c.lineWidth = 15; c.beginPath(); c.moveTo(98, - 8); c.bezierCurveTo(126, 14, 104, 46, 128, 68); c.stroke(); c.lineWidth = 6; c.beginPath(); c.moveTo(94, 8); c.quadraticCurveTo(116, 24, 134, 10); c.stroke() }),
    giraffe: figure((c) => { c.beginPath(); c.moveTo(- 44, 66); c.quadraticCurveTo(- 10, 48, 26, 56); c.lineTo(60, - 40); c.lineTo(96, - 34); c.lineTo(94, - 22); c.lineTo(72, - 20); c.lineTo(48, 92); c.quadraticCurveTo(0, 104, - 44, 90); c.fill(); legs_(c, [ - 38, - 24, 26, 40 ], 88, 74, 7) }),
    antelope: figure((c) => { c.beginPath(); c.ellipse(0, 0, 46, 19, - 0.08, 0, 7); c.fill(); legs_(c, [ - 36, - 26, 22, 34 ], 8, 48, 5); c.lineWidth = 13; c.beginPath(); c.moveTo(38, - 6); c.lineTo(60, - 40); c.lineTo(78, - 36); c.stroke(); c.lineWidth = 4; c.beginPath(); c.moveTo(58, - 46); c.quadraticCurveTo(40, - 70, 58, - 92); c.moveTo(64, - 46); c.quadraticCurveTo(52, - 70, 72, - 90); c.stroke() }),
    hunter: figure((c) => { c.beginPath(); c.arc(0, - 46, 9, 0, 7); c.fill(); c.lineWidth = 8; c.beginPath(); c.moveTo(0, - 36); c.lineTo(0, 0); c.stroke(); c.lineWidth = 6; c.beginPath(); c.moveTo(0, 0); c.lineTo(- 15, 34); c.moveTo(0, 0); c.lineTo(16, 32); c.moveTo(0, - 28); c.lineTo(22, - 36); c.moveTo(0, - 28); c.lineTo(- 16, - 14); c.stroke(); c.lineWidth = 3; c.beginPath(); c.moveTo(- 14, - 30); c.lineTo(52, - 46); c.stroke() }),
    hand: figure((c) => { c.beginPath(); c.ellipse(0, 0, 22, 26, 0, 0, 7); c.fill(); c.lineWidth = 11; for(const [ a, b, x, y ] of [ [ - 15, - 14, - 24, - 50 ], [ - 5, - 20, - 8, - 62 ], [ 6, - 20, 9, - 60 ], [ 15, - 14, 25, - 46 ], [ 18, 4, 44, - 10 ] ]) { c.beginPath(); c.moveTo(a, b); c.lineTo(x, y); c.stroke() } }),
    sun: figure((c) => { c.beginPath(); c.arc(0, 0, 24, 0, 7); c.fill(); c.lineWidth = 6; for(let i = 0; i < 12; i++) { const a = i / 6 * Math.PI; c.beginPath(); c.moveTo(Math.cos(a) * 34, Math.sin(a) * 34); c.lineTo(Math.cos(a) * 52, Math.sin(a) * 52); c.stroke() } }),
    car: figure((c) => { c.fillRect(- 88, - 24, 176, 42); c.fillRect(- 78, - 62, 104, 42); c.lineWidth = 6; c.strokeRect(- 88, - 74, 120, 12); for(const x of [ - 52, 54 ]) { c.beginPath(); c.arc(x, 24, 24, 0, 7); c.fill() } c.globalAlpha = 1; c.fillStyle = '#c08a5e'; for(const x of [ - 52, 54 ]) { c.beginPath(); c.arc(x, 24, 10, 0, 7); c.fill() } c.fillRect(- 68, - 54, 36, 24); c.fillRect(- 22, - 54, 38, 24) })
}
