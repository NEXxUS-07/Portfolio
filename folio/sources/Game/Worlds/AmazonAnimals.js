import * as THREE from 'three/webgpu'
import { shape } from '../World/Animals.js'
import { clamp } from '../utilities/maths.js'
import data from '../../data/amazon.json'

const FAR = 85
const box = (w, h, d, colour, position, options = {}) => shape(new THREE.BoxGeometry(w, h, d), colour, { position, ...options })
const lump = (r, colour, position, scale = [ 1, 1, 1 ], options = {}) => shape(new THREE.IcosahedronGeometry(r, 1), colour, { position, scale, ...options })
const cone = (r, h, sides, colour, position, rotation, options = {}) => shape(new THREE.ConeGeometry(r, h, sides), colour, { position, rotation, ...options })
const tube = (a, b, h, sides, colour, position, rotation, options = {}) => shape(new THREE.CylinderGeometry(a, b, h, sides), colour, { position, rotation, ...options })
const DARK = '#1d1721'
const eyes = (x, y, z, r = 0.04) => [ - 1, 1 ].map(s => lump(r, DARK, [ x, y, s * z ]))
// Two legs up while the others are down
const legs = (x, z, h, r, colour) => [ [ x, z, 1 ], [ x, - z, - 1 ], [ - x, z, - 1 ], [ - x, - z, 1 ] ].map(([ a, b, way ]) => tube(r, r * 0.85, h, 6, colour, [ a, h / 2, b ], [ 0, 0, 0 ], { joint: [ 0, 0, 0, way * 0.35 ] }))

// A flat wing on both faces: the root at the body, the tip moves
const wing = (points, colour, tip, open = [ 0, 0, 0 ]) =>
{
    const geometry = new THREE.BufferGeometry()
    const order = [ 0, 1, 2, 0, 2, 1 ]
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(order.flatMap(i => points[i])), 3))
    const made = shape(geometry, colour)
    order.forEach((i, at) =>
    {
        made.attributes.normal.setXYZ(at, 0, 1, 0)
        if(i === tip)
            made.attributes.joint.setXYZW(at, ...open, 1)
    })
    return made
}

// Forward is +x, the feet at 0
const MODELS = {
    macaw: () => [ lump(0.13, '#e8322c', [ 0, 0.05, 0 ], [ 1.8, 0.9, 0.9 ]), lump(0.09, '#e8322c', [ 0.24, 0.12, 0 ]), lump(0.05, '#fff1d8', [ 0.29, 0.13, 0 ], [ 0.9, 0.9, 1.7 ]), cone(0.045, 0.12, 5, DARK, [ 0.35, 0.09, 0 ], [ 0, 0, - 2 ]), box(0.6, 0.03, 0.08, '#e8322c', [ - 0.45, 0.04, 0 ]), box(0.42, 0.03, 0.12, '#2b6cff', [ - 0.4, 0.02, 0 ]),
        ...[ - 1, 1 ].flatMap(s => [ wing([ [ 0.13, 0.09, s * 0.08 ], [ - 0.02, 0.09, s * 0.08 ], [ 0, 0.09, s * 0.72 ] ], '#ffc52e', 2), wing([ [ - 0.02, 0.09, s * 0.08 ], [ - 0.2, 0.09, s * 0.08 ], [ - 0.1, 0.09, s * 0.7 ] ], '#2b6cff', 2) ]) ],
    butterfly: () => [ box(0.16, 0.03, 0.03, DARK, [ 0, 0, 0 ]), ...[ - 1, 1 ].flatMap(s => [ wing([ [ 0.05, 0, 0 ], [ - 0.02, 0, 0 ], [ 0.1, 0, s * 0.24 ] ], '#2fb4ff', 2), wing([ [ 0.03, 0, 0 ], [ - 0.07, 0, 0 ], [ - 0.1, 0, s * 0.2 ] ], '#5a6bff', 2) ]) ],
    toucan: () => [ lump(0.17, DARK, [ 0, 0.2, 0 ], [ 1, 1.25, 0.95 ]), lump(0.12, '#fff1d8', [ 0.1, 0.28, 0 ]), lump(0.11, DARK, [ 0.04, 0.42, 0 ]), cone(0.075, 0.36, 6, '#ff8a2c', [ 0.28, 0.39, 0 ], [ 0, 0, - 1.7 ]), lump(0.04, DARK, [ 0.44, 0.36, 0 ]), box(0.3, 0.04, 0.12, DARK, [ - 0.22, 0.06, 0 ], { rotation: [ 0, 0, 0.6 ] }), lump(0.035, '#2fb4ff', [ 0.09, 0.45, 0.08 ]), lump(0.035, '#2fb4ff', [ 0.09, 0.45, - 0.08 ]) ],
    jaguar: () => [ lump(0.34, '#f0a83c', [ 0, 0.72, 0 ], [ 1.9, 0.85, 0.8 ]), lump(0.27, '#f0a83c', [ 0.5, 0.78, 0 ], [ 1, 0.95, 0.9 ]), lump(0.24, '#f5b850', [ 0.84, 0.92, 0 ], [ 1, 0.9, 0.95 ]), lump(0.12, '#fff1d8', [ 1.02, 0.85, 0 ], [ 1, 0.8, 1.1 ]), lump(0.04, DARK, [ 1.13, 0.88, 0 ]), ...eyes(1.02, 0.98, 0.11), ...[ - 1, 1 ].map(s => lump(0.075, '#8a5a24', [ 0.76, 1.13, s * 0.16 ])),
        ...legs(0.42, 0.19, 0.6, 0.095, '#f0a83c'), tube(0.05, 0.05, 0.8, 6, '#f0a83c', [ - 0.92, 0.92, 0 ], [ 0, 0, 0.9 ]), lump(0.07, DARK, [ - 1.24, 1.17, 0 ]),
        ...Array.from({ length: 16 }, (_, i) => lump(0.062, '#5a3320', [ - 0.52 + i % 8 * 0.15, 0.82 + (i * 5 % 3) * 0.06, (i < 8 ? 1 : - 1) * (0.2 + (i % 2) * 0.03) ], [ 1.1, 0.8, 0.7 ])) ],
    capybara: () => [ lump(0.36, '#a5683e', [ 0, 0.56, 0 ], [ 1.55, 0.95, 0.95 ]), box(0.44, 0.32, 0.3, '#b87a4a', [ 0.62, 0.76, 0 ]), box(0.08, 0.22, 0.26, '#7a4a32', [ 0.87, 0.73, 0 ]), ...eyes(0.68, 0.87, 0.15), ...[ - 1, 1 ].map(s => lump(0.06, '#7a4a32', [ 0.46, 0.96, s * 0.12 ])), ...legs(0.32, 0.18, 0.34, 0.08, '#7a4a32') ],
    monkey: () => [ lump(0.2, '#8f5c3c', [ 0, - 0.75, 0 ], [ 0.9, 1.2, 0.9 ]), lump(0.16, '#8f5c3c', [ 0.03, - 0.42, 0 ]), lump(0.12, '#f0c79a', [ 0.1, - 0.43, 0 ], [ 0.7, 0.9, 0.95 ]), ...eyes(0.18, - 0.4, 0.05, 0.026), ...[ - 1, 1 ].map(s => lump(0.055, '#f0c79a', [ 0, - 0.4, s * 0.17 ])),
        tube(0.04, 0.045, 0.72, 5, '#7a4a32', [ 0, - 0.3, 0.13 ], [ 0.12, 0, 0 ]), tube(0.04, 0.045, 0.5, 5, '#7a4a32', [ 0.1, - 0.62, - 0.22 ], [ 0.7, 0, 0.4 ], { joint: [ 0, 0, 0, 0.5 ] }), ...[ - 1, 1 ].map(s => tube(0.045, 0.045, 0.36, 5, '#7a4a32', [ 0.12, - 1.02, s * 0.1 ], [ 0, 0, 0.7 ])), ...[ 0, 1, 2, 3 ].map(i => tube(0.03, 0.03, 0.2, 4, '#7a4a32', [ - 0.2 - Math.sin(i * 0.8) * 0.12, - 0.95 + i * 0.15, 0 ], [ 0, 0, 0.5 - i * 0.5 ])) ],
    sloth: () => [ lump(0.27, '#a89478', [ 0, 0, 0 ], [ 0.9, 1.25, 1 ]), lump(0.17, '#cbb898', [ - 0.05, 0.4, 0 ]), lump(0.12, '#f5e6c8', [ - 0.15, 0.4, 0 ], [ 0.7, 0.9, 1.1 ]), ...[ - 1, 1 ].map(s => box(0.04, 0.04, 0.09, '#5a4030', [ - 0.235, 0.42, s * 0.07 ])), lump(0.025, DARK, [ - 0.25, 0.37, 0 ]), ...[ - 1, 1 ].flatMap(s => [ tube(0.06, 0.06, 0.55, 6, '#8f7d62', [ 0.22, 0.25, s * 0.2 ], [ 0, 0, - 1.1 ]), tube(0.06, 0.06, 0.45, 6, '#8f7d62', [ 0.2, - 0.25, s * 0.2 ], [ 0, 0, - 1.4 ]) ]) ],
    caiman: () => [ lump(0.32, '#4f6b3a', [ 0, 0.08, 0 ], [ 2.3, 0.55, 0.9 ]), cone(0.22, 1.7, 5, '#4f6b3a', [ - 1.35, 0.08, 0 ], [ 0, 0, Math.PI / 2 ], { scale: [ 0.7, 1, 1 ] }), box(0.85, 0.09, 0.3, '#c9b878', [ 1.05, 0.02, 0 ]), box(0.88, 0.12, 0.32, '#5a7a42', [ 1.05, 0.14, 0 ], { joint: [ 0, 0.26, 0, 0 ] }), ...[ - 1, 1 ].flatMap(s => [ lump(0.08, '#ffd84a', [ 0.7, 0.27, s * 0.12 ]), lump(0.04, DARK, [ 0.75, 0.3, s * 0.14 ]), ...[ 0.8, 1, 1.2, 1.38 ].map(x => cone(0.03, 0.1, 4, '#fff1d8', [ x, 0.09, s * 0.13 ], [ 0, 0, 0 ])) ]), ...Array.from({ length: 8 }, (_, i) => cone(0.07, 0.16, 4, '#3a5230', [ 0.5 - i * 0.28, 0.28 - i * 0.018, 0 ], [ 0, 0, 0 ])) ],
    frog: () => [ lump(0.13, '#2fd06a', [ 0, 0.1, 0 ], [ 1.25, 0.8, 1 ]), ...[ - 1, 1 ].flatMap(s => [ lump(0.045, '#e8322c', [ 0.1, 0.2, s * 0.07 ]), lump(0.022, DARK, [ 0.135, 0.21, s * 0.08 ]), box(0.18, 0.04, 0.05, '#2b6cff', [ - 0.06, 0.04, s * 0.14 ]), box(0.05, 0.04, 0.05, '#ff8a2c', [ 0.1, 0.02, s * 0.13 ]) ]) ],
    // Coiled up, with the head above
    snake: () => [ ...Array.from({ length: 22 }, (_, i) => { const a = i * 0.62, r = 0.42 - i * 0.011; return lump(0.11, i % 3 ? '#2fa84a' : '#ffd84a', [ Math.cos(a) * r, 0.08 + i * 0.013, Math.sin(a) * r ], [ 1.25, 0.9, 1.25 ]) }), ...[ 0, 1, 2 ].map(i => lump(0.085, i % 2 ? '#ffd84a' : '#2fa84a', [ 0.1 + i * 0.07, 0.42 + i * 0.13, 0 ], [ 1, 1.2, 1 ], { joint: [ 0, 0, 0, 0.1 + i * 0.08 ] })), lump(0.12, '#2fa84a', [ 0.36, 0.78, 0 ], [ 1.4, 0.7, 1 ], { joint: [ 0, 0, 0, 0.3 ] }), ...[ - 1, 1 ].map(s => lump(0.028, '#e8322c', [ 0.44, 0.84, s * 0.08 ], [ 1, 1, 1 ], { joint: [ 0, 0, 0, 0.3 ] })), box(0.18, 0.012, 0.03, '#e8322c', [ 0.58, 0.76, 0 ], { joint: [ 0, 0, 0, 0.3 ] }) ],
    // Goes its way through the leaves
    viper: () => [ ...Array.from({ length: 15 }, (_, i) => lump(0.075 - i * 0.0036, i % 3 ? '#c9502c' : '#2b2233', [ - i * 0.12, 0.07, Math.sin(i * 0.75) * 0.14 ], [ 1.2, 0.85, 1 ])), lump(0.09, '#c9502c', [ 0.12, 0.1, 0 ], [ 1.4, 0.75, 1 ]), ...eyes(0.2, 0.14, 0.06, 0.02) ],
    dolphin: () => [ lump(0.32, '#ff9fb8', [ 0, 0, 0 ], [ 2, 0.85, 0.8 ]), cone(0.09, 0.5, 6, '#ffb8c9', [ 0.8, - 0.04, 0 ], [ 0, 0, - 1.6 ]), cone(0.14, 0.24, 4, '#f07f9f', [ - 0.12, 0.3, 0 ], [ 0, 0, 0.4 ], { scale: [ 1.2, 1, 0.4 ] }), box(0.3, 0.05, 0.62, '#f07f9f', [ - 0.76, 0, 0 ]), ...[ - 1, 1 ].map(s => box(0.18, 0.04, 0.3, '#f07f9f', [ 0.22, - 0.14, s * 0.32 ])), ...eyes(0.5, 0.06, 0.18, 0.03) ]
}
const MOST = { macaw: 15, butterfly: 7, toucan: 4, jaguar: 2, capybara: 10, monkey: 6, sloth: 3, caiman: 5, frog: 6, snake: 5, viper: 5, dolphin: 3 }

/**
 * Everything that lives in the Amazon. Each kind is one draw, only while one of them is near, and moves in the shader of the
 * birds of the island. The anaconda on the trail is one of World/Hazards.js
 */
export class AmazonAnimals
{
    constructor(world)
    {
        this.world = world
        this.game = world.game
        this.time = 0
        this.kinds = Object.fromEntries(Object.keys(MODELS).map(name => [ name, { ...this.game.world.animals.makeFlying(MODELS[name](), MOST[name]), spots: [], near: [] } ]))
        this.meshes = Object.values(this.kinds).map(kind => kind.mesh)
        for(const name of [ 'butterfly', 'frog' ])
            this.kinds[name].mesh.castShadow = false
        this.setSpots()
        this.hide()
    }

    // The same animals live at the same places. "side" is away from the trail
    setSpots()
    {
        const { points } = this.world
        let seed = 5
        const random = () => (seed = (seed * 9301 + 49297) % 233280) / 233280
        const add = (name, x, z, more = {}) => { const spot = { x, z, yaw: random() * 6.28, phase: random() * 20, size: 0.9 + random() * 0.25, fled: 0, ...more }; this.kinds[name].spots.push(spot); return spot }
        const beside = (metres, side) =>
        {
            const i = Math.min(points.length - 2, Math.floor(metres / 3)), a = points[i], b = points[i + 1], length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
            return [ a[0] - (b[1] - a[1]) / length * side, a[1] + (b[0] - a[0]) / length * side, Math.atan2(a[1] - b[1], b[0] - a[0]) ]
        }
        const order = [ 'monkey', 'viper', 'toucan', 'frog', 'snake', 'capybara', 'sloth', 'monkey', 'jaguar', 'viper', 'frog', 'toucan', 'snake' ]
        for(let metres = 34, n = 0; metres < data.length - 30; metres += 17, n++)
        {
            const name = order[n % order.length], way = random() < 0.5 ? 1 : - 1
            const side = way * ({ monkey: 5.4, viper: 5, frog: 4.6, snake: 5.2, jaguar: 9.5, capybara: 7.5, toucan: 5.6, sloth: 5.4 }[name] + random())
            const [ x, z, angle ] = beside(metres, side)
            // Hanging ones need a tree
            const [ , tx, tz ] = data.anchors.reduce((best, anchor) => Math.abs(anchor[0] - metres) < Math.abs(best[0] - metres) ? anchor : best)
            const tree = [ this.world.origin.x - tx, this.world.origin.z - tz ]
            if(name === 'sloth' || name === 'toucan')
                add(name, tree[0] + (name === 'sloth' ? 0.42 : 0.7), tree[1], { yaw: 0, lift: name === 'sloth' ? 2.6 : 4.5 })
            else if(name === 'monkey')
                for(let i = 0; i < 2; i++)
                    add(name, tree[0] + (i ? - 1 : 1), tree[1] + (i ? 0.6 : - 0.4), { lift: 4.4 + i * 0.4 })
            else if(name === 'capybara')
                for(let i = 0; i < 4; i++)
                    add(name, x + (random() - 0.5) * 4, z + (random() - 0.5) * 4, { size: i > 1 ? 0.55 : 1 })
            else
                add(name, x, z, { yaw: name === 'jaguar' || name === 'viper' ? angle : random() * 6.28, away: angle - way * Math.PI / 2 })
        }
        // In and at the river
        const { river } = data
        for(let i = 4; i < river.length - 4; i += 5)
        {
            const [ x, z, y ] = river[i]
            if(Math.hypot(x - data.fall[0], z - data.fall[1]) < 14)
                continue
            const place = [ this.world.origin.x - x, this.world.origin.z - z ], level = this.world.origin.y + y
            if(i % 3 === 0)
                add('dolphin', ...place, { level, yaw: Math.PI / 2, size: 1 })
            else
                add('caiman', place[0] + (random() - 0.5) * 4, place[1], { level })
            if(i % 2)
                for(let k = 0; k < 3; k++)
                    add('capybara', place[0] + (k % 2 ? 1 : - 1) * (7.4 + random()), place[1] + k * 1.3, { size: k ? 0.95 : 0.55 })
        }
        // They are where the rider is
        for(let i = 0; i < MOST.macaw; i++)
            add('macaw', 0, 0, { flock: Math.floor(i / 5), size: 1.5 })
        for(let i = 0; i < MOST.butterfly; i++)
            add('butterfly', 0, 0, { size: 1.2 })
        this.flocks = [ 0, 1, 2 ].map(i => ({ x: 0, z: 0, y: 0, turn: i % 2 ? 1 : - 1, radius: 9 + i * 4 }))
    }

    reset()
    {
        this.isMoved = true
        for(const flock of this.flocks)
            flock.x = Infinity
        for(const { spots } of Object.values(this.kinds))
            for(const spot of spots)
                spot.fled = 0
    }

    hide()
    {
        for(const mesh of this.meshes)
            mesh.visible = false
    }

    update(delta)
    {
        this.time += delta
        const { player, terrain } = this.game
        const { x: px, z: pz } = player.position
        this.look = (this.look ?? 0) - delta
        if(this.look < 0 || this.isMoved)
        {
            this.look = 0.5
            this.isMoved = false
            for(const name in this.kinds)
            {
                const kind = this.kinds[name]
                const isFree = name === 'macaw' || name === 'butterfly'
                kind.near = isFree ? kind.spots : kind.spots.map(spot => ({ spot, away: (spot.x - px) ** 2 + (spot.z - pz) ** 2 })).filter(({ away }) => away < FAR * FAR).sort((a, b) => a.away - b.away).slice(0, MOST[name]).map(({ spot }) => spot)
            }
        }
        for(const name in this.kinds)
        {
            const { mesh, place, pose, near } = this.kinds[name]
            mesh.visible = near.length > 0
            if(!near.length)
                continue
            mesh.geometry.instanceCount = near.length
            near.forEach((spot, i) =>
            {
                spot.near = Math.hypot(spot.x - px, spot.z - pz)
                const state = this[name](spot, this.time + spot.phase, delta, terrain, i)
                place.array.set([ state.x, state.y, state.z, state.size ?? spot.size ], i * 4)
                pose.array.set([ state.yaw ?? spot.yaw, state.pitch ?? 0, state.beat ?? 0, state.open ?? 1 ], i * 4)
            })
            place.needsUpdate = pose.needsUpdate = true
        }
    }

    // Walks a few steps and back, and runs into the forest when somebody comes too close
    walk(spot, time, delta, terrain, { pace, path, shy, run })
    {
        if(spot.near < shy)
            spot.isScared = true
        else if(spot.near > 60)
            spot.isScared = false
        spot.fled = clamp(spot.fled + (spot.isScared ? run : - run) * delta, 0, 26)
        const round = (time * pace / path) % 2, at = (round < 1 ? round : 2 - round) - 0.5
        const isRunning = spot.isScared && spot.fled < 26
        const away = spot.away ?? Math.atan2(this.game.player.position.z - spot.z, spot.x - this.game.player.position.x)
        if(spot.isScared && spot.way === undefined)
            spot.way = away
        if(!spot.isScared && spot.fled === 0)
            spot.way = undefined
        const way = spot.way ?? 0
        const x = spot.x + Math.cos(spot.yaw) * at * path + Math.cos(way) * spot.fled, z = spot.z - Math.sin(spot.yaw) * at * path - Math.sin(way) * spot.fled
        return { x, y: terrain.getHeight(x, z), z, yaw: isRunning ? way : spot.yaw + (round < 1 ? 0 : Math.PI), beat: time * (isRunning ? 17 : pace * 7), size: spot.fled >= 26 ? 0 : spot.size }
    }

    jaguar(spot, time, delta, terrain) { return this.walk(spot, time, delta, terrain, { pace: 1.3, path: 11, shy: 9, run: 9 }) }

    capybara(spot, time, delta, terrain) { return this.walk(spot, time, delta, terrain, { pace: 0.5, path: 2.4, shy: 5, run: 5 }) }

    viper(spot, time, delta, terrain)
    {
        const state = this.walk(spot, time, delta, terrain, { pace: 0.6, path: 7, shy: 0, run: 1 })
        state.yaw += Math.sin(time * 5) * 0.22
        return state
    }

    monkey(spot, time, delta, terrain) { return { x: spot.x, y: terrain.getHeight(spot.x, spot.z) + spot.lift, z: spot.z, pitch: Math.sin(time * 1.9) * 0.42, beat: time * 6, size: spot.size * 1.25, yaw: spot.yaw + Math.sin(time * 0.4) * 0.5 } }

    sloth(spot, time, delta, terrain) { return { x: spot.x, y: terrain.getHeight(spot.x, spot.z) + spot.lift + Math.sin(time * 0.16) * 0.7, z: spot.z, yaw: Math.PI, pitch: Math.sin(time * 0.7) * 0.05, size: 1.1 } }

    toucan(spot, time, delta, terrain) { return { x: spot.x, y: terrain.getHeight(spot.x, spot.z) + spot.lift + Math.max(0, Math.sin(time * 1.3) - 0.93) * 2, z: spot.z, yaw: Math.round(Math.sin(time * 0.6) * 2) * 0.6, pitch: Math.sin(time * 2.2) * 0.08, size: 1.5 } }

    frog(spot, time, delta, terrain)
    {
        const hop = time % 2.6, up = hop < 0.45 ? Math.sin(hop / 0.45 * Math.PI) : 0
        const turn = Math.floor(time / 2.6), k = Math.min(1, hop / 0.45)
        const a = (turn - 1 + k) * 1.1
        return { x: spot.x + Math.cos(a) * 0.8, y: terrain.getHeight(spot.x, spot.z) + up * 0.7, z: spot.z + Math.sin(a) * 0.8, yaw: - a - Math.PI / 2, pitch: up * 0.3, size: 1.4 }
    }

    snake(spot, time, delta, terrain)
    {
        // Looks at whoever comes
        const { position } = this.game.player
        const yaw = Math.atan2(spot.z - position.z, position.x - spot.x)
        return { x: spot.x, y: terrain.getHeight(spot.x, spot.z), z: spot.z, yaw: spot.near < 16 ? yaw : spot.yaw, beat: time * (spot.near < 8 ? 7 : 1.6), size: spot.size * 1.35 }
    }

    caiman(spot, time)
    {
        const isAngry = spot.near < 11
        return { x: spot.x + Math.sin(time * 0.13) * 1.4, y: spot.level - 0.1 + Math.sin(time * 1.1) * 0.03, z: spot.z + Math.sin(time * 0.17) * 3, yaw: spot.yaw + Math.sin(time * 0.17) * 0.5, open: isAngry ? Math.max(0, Math.sin(time * 7)) : Math.max(0, Math.sin(time * 0.5) - 0.7) * 3, size: 1.15 }
    }

    // Pink, and only here
    dolphin(spot, time, delta, terrain, index)
    {
        const round = time % 6.5, t = round / 1.5
        const isUp = round < 1.5
        const way = Math.floor(time / 6.5) % 2 ? 1 : - 1
        if(isUp !== spot.isUp && spot.near < 45)
            this.game.world.effects.burst('splash', { x: spot.x, y: spot.level + 0.2, z: spot.z + (isUp ? - 2.2 : 2.2) * way }, 9, 3, 4)
        spot.isUp = isUp
        return isUp ? { x: spot.x, y: spot.level - 0.5 + Math.sin(t * Math.PI) * 1.9, z: spot.z + (t - 0.5) * 4.6 * way, yaw: - way * Math.PI / 2, pitch: (0.5 - t) * 2.1 } : { x: spot.x, y: spot.level - 3, z: spot.z, size: 0 }
    }

    macaw(spot, time, delta, terrain, index)
    {
        const flock = this.flocks[spot.flock], { position } = this.game.player
        if(index % 5 === 0 && !(Math.hypot(flock.x - position.x, flock.z - position.z) < 62))
        {
            // Further ahead, on one side or the other
            const { forward } = this.game.physicalVehicle, side = (Math.random() - 0.5) * 44
            flock.x = position.x + forward.x * 40 - forward.z * side
            flock.z = position.z + forward.z * 40 + forward.x * side
            flock.y = terrain.getHeight(flock.x, flock.z) + 10 + spot.flock * 2.4
        }
        const a = this.time * (5.4 / flock.radius) * flock.turn - (index % 5) * 0.16 * flock.turn, r = flock.radius + (index % 2) * 1.5
        return { x: flock.x + Math.cos(a) * r, y: flock.y + Math.sin(time * 0.9) * 0.8, z: flock.z + Math.sin(a) * r, yaw: - a - Math.PI / 2 * flock.turn, beat: time * 10, pitch: Math.sin(time * 0.9) * 0.1 }
    }

    butterfly(spot, time, delta, terrain)
    {
        const { position } = this.game.player
        if(!spot.x || spot.near > 24)
        {
            const { forward } = this.game.physicalVehicle, side = (Math.random() < 0.5 ? - 1 : 1) * (3 + Math.random() * 6), ahead = 8 + Math.random() * 14
            spot.x = position.x + forward.x * ahead - forward.z * side
            spot.z = position.z + forward.z * ahead + forward.x * side
        }
        const x = spot.x + Math.sin(time * 0.8) * 1.6, z = spot.z + Math.cos(time * 0.63) * 1.6
        return { x, y: terrain.getHeight(x, z) + 1.3 + Math.sin(time * 1.7) * 0.5, z, yaw: time * 0.7, beat: time * 11, open: 1 }
    }
}
