import { loft, orb, plain, sheet } from './skins.js'
import * as THREE from 'three/webgpu'
import { clamp } from '../utilities/maths.js'

const FAR = 85, NEAR = 24          // Metres: up to the first they are drawn, up to the second with all corners
export const DARK = '#17130f', NONE = [ 0, 0, 0, 0 ]
export const pair = (make) => [ - 1, 1 ].flatMap(make)
export const eye = (x, y, z, r, colour = DARK, joint = NONE) => pair(s => [ lump(r, plain(colour), [ x, y, s * z ], [ 1, 1, 0.7 ], { joint }), lump(r * 0.55, plain(DARK), [ x + r * 0.55, y + r * 0.1, s * (z + r * 0.35) ], [ 1, 1, 1 ], { detail: 0, joint }) ])
// Models are built twice from the same shapes: with all corners for close up, and with a third of them for far away
let isLight = false
export const lighter = (make) => { isLight = true; try { return make() } finally { isLight = false } }
export const skin = (rings, paint, { sides = 8, steps = 3, ...options } = {}) => loft(rings, paint, { joint: NONE, sides: isLight ? Math.max(4, Math.round(sides * 0.55)) : sides, steps: isLight ? Math.max(1, Math.round(steps * 0.4)) : steps, ...options })
export const lump = (r, paint, at, scale, { detail = 1, ...options } = {}) => orb(r, paint, at, scale, { joint: NONE, detail: isLight ? Math.max(0, detail - 2) : detail, ...options })

// Hip or shoulder, then every joint down to the hoof or paw: in front the elbow and a straight knee, behind the thigh and the
// hock that bends back. They swing in the shader: the weight is two and more, see World/Animals.js
const FRONT = [ [ - 0.02, 1.04, 0.5, 2, 1.1 ], [ 0.012, 0.74, 0.92, 1.42, 1.1 ], [ 0.02, 0.5, 1, 0.84, 0.84 ], [ 0.024, 0.44, 1, 0.86, 0.84 ], [ 0.006, 0.36, 1, 0.58, 0.6 ], [ 0.006, 0.15, 1, 0.55, 0.58 ], [ 0.012, 0.09, 1, 0.7, 0.68 ] ]
const BACK = [ [ 0, 1.06, 0.5, 2.5, 1.2 ], [ 0.07, 0.76, 0.93, 1.8, 1.22 ], [ - 0.02, 0.56, 1, 0.98, 0.9 ], [ - 0.12, 0.44, 1, 0.76, 0.74 ], [ - 0.095, 0.34, 1, 0.56, 0.58 ], [ - 0.05, 0.15, 1, 0.52, 0.56 ], [ - 0.035, 0.09, 1, 0.68, 0.66 ] ]
export const legs = (front, back, z, height, r, paint, foot, hoof = null) => [ [ front, z, 1 ], [ front, - z, - 1 ], [ back, z, - 1 ], [ back, - z, 1 ] ].map(([ x, side, way ], i) =>
{
    // Heavy animals stand on pillars
    const heavy = clamp((r / height - 0.105) / 0.06, 0, 1), shape = i < 2 ? FRONT : BACK, dark = hoof && new THREE.Color(hoof)
    const rings = shape.map(([ ahead, up, out, long, wide ]) => [ x + ahead * height * (1 - heavy * 0.65), up * height, side * out, r * (long + Math.max(0, 1.02 - long) * heavy * 0.95), r * (wide + Math.max(0, 1.02 - wide) * heavy * 0.95) ]), end = rings.at(- 1)
    rings.push([ end[0] + foot * 0.55, Math.min(0.045, height * 0.05), side, r * (hoof ? 0.8 : 0.72 + foot * 1.6) * (1 + heavy * 0.35), r * (0.86 + heavy * 0.2) ])
    const leg = skin(rings, hoof ? (colour, p, n, along, corner) => { paint(colour, p, n, along, corner); p.y < height * 0.075 && colour.copy(dark) } : paint, { sides: heavy > 0.5 ? 14 : 10, steps: 3 }), { position, joint } = leg.attributes
    for(let k = 0; k < position.count; k++)
        joint.setW(k, way * (2 + Math.max(0, height * 0.92 - position.getY(k)) * 0.5))
    return leg
})

export const bands = (count, share) => (p, n, along) => (along * count % 1) < share ? 1 : 0

// Arm of the wing, middle and tip: the tip moves the most
export const wing = (s, root, middle, tip, paint) => sheet([ [ root[0], root[1], s * 0.05 ], [ root[0] - root[2], root[1], s * 0.05 ], [ middle[0], root[1] + 0.02, s * middle[1] ], [ middle[0] - middle[2], root[1], s * middle[1] ], [ tip[0], root[1], s * tip[1] ] ], [ [ 0, 1, 2 ], [ 1, 3, 2 ], [ 2, 3, 4 ] ], paint, [ NONE, NONE, [ 0, 0, 0, 0.45 ], [ 0, 0, 0, 0.45 ], [ 0, 0, 0, 1.05 ] ])
// Colours across the wing: from the body to the tip
export const feathers = (...colours) =>
{
    const list = colours.map(colour => new THREE.Color(colour))
    return (colour, p) => { const k = clamp(Math.abs(p.z) / 0.72, 0, 0.999) * (list.length - 1), i = Math.floor(k); colour.copy(list[i]).lerp(list[i + 1], k - i) }
}

/**
 * Everything that lives in a land beyond the island. Each kind is one draw for those close by and one, much lighter, for the
 * others, only while there are any, and moves in the shader of the birds of the island. "models" give the shapes, "most" how
 * many there can be at once, "free" the names of those that are always around the rider
 */
export class LandAnimals
{
    constructor(world, models, most, { free = [], plain = [], patterns = {} } = {})
    {
        Object.assign(this, { world, game: world.game, most, free, time: 0 })
        const { animals } = this.game.world
        this.kinds = Object.fromEntries(Object.keys(models).map(name => [ name, { high: animals.makeFlying(models[name](), most[name], patterns[name] ?? 'fur'), low: plain.includes(name) ? null : animals.makeFlying(lighter(models[name]), most[name], patterns[name] ?? 'fur'), spots: [], near: [] } ]))
        for(const { low } of Object.values(this.kinds))
            low && (low.mesh.castShadow = this.game.quality.level === 0)
        this.meshes = Object.values(this.kinds).flatMap(({ high, low }) => low ? [ high.mesh, low.mesh ] : [ high.mesh ])
        for(const name of plain)
            this.kinds[name].high.mesh.castShadow = false
        // The same animals live at the same places
        let seed = 5
        this.random = () => (seed = (seed * 9301 + 49297) % 233280) / 233280
        this.setSpots()
        this.hide()
    }

    add(name, x, z, more = {})
    {
        const { random } = this, spot = { x, z, yaw: random() * 6.28, phase: random() * 20, size: 0.9 + random() * 0.25, fled: 0, ...more }
        this.kinds[name].spots.push(spot)
        return spot
    }

    // "side" is away from the trail
    beside(metres, side)
    {
        const { points } = this.world, i = Math.min(points.length - 2, Math.floor(metres / 3)), a = points[i], b = points[i + 1], length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
        return [ a[0] - (b[1] - a[1]) / length * side, a[1] + (b[0] - a[0]) / length * side, Math.atan2(a[1] - b[1], b[0] - a[0]) ]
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
        const { terrain, view } = this.game
        // Around whoever is looked at, also in the ghost view
        const { x: px, z: pz } = view.place
        this.look = (this.look ?? 0) - delta
        if(this.look < 0 || this.isMoved)
        {
            this.look = 0.5
            this.isMoved = false
            for(const name in this.kinds)
            {
                const kind = this.kinds[name]
                const isFree = this.free.includes(name)
                const runners = kind.spots.filter(spot => spot.isRunner)
                kind.near = isFree ? kind.spots : [ ...runners, ...kind.spots.filter(spot => !spot.isRunner).map(spot => ({ spot, away: (spot.x - px) ** 2 + (spot.z - pz) ** 2 })).filter(({ away }) => away < FAR * FAR).sort((a, b) => a.away - b.away).slice(0, this.most[name] - runners.length).map(({ spot }) => spot) ]
            }
        }
        for(const name in this.kinds)
        {
            const { near, high, low } = this.kinds[name]
            let close = 0, far = 0
            for(const [ i, spot ] of near.entries())
            {
                if(spot.isRunner && !spot.state)
                    continue
                spot.near = Math.hypot(spot.x - px, spot.z - pz)
                const state = spot.state ?? this[name](spot, this.time + spot.phase, delta, terrain, i)
                const isClose = !low || Math.hypot(state.x - px, state.z - pz) < NEAR, { place, pose } = isClose ? high : low
                const at = (isClose ? close++ : far++) * 4
                place.array.set([ state.x, state.y, state.z, state.size ?? spot.size ], at)
                // Turns around on its feet
                let yaw = state.yaw ?? spot.yaw
                if(!spot.isRunner && !this.free.includes(name))
                {
                    const turn = Math.atan2(Math.sin(yaw - (spot.turned ?? yaw)), Math.cos(yaw - (spot.turned ?? yaw)))
                    yaw = spot.turned = (spot.turned ?? yaw) + turn * Math.min(1, delta * 3.2)
                }
                pose.array.set([ yaw, state.pitch ?? 0, state.beat ?? 0, state.open ?? 1 ], at)
            }
            for(const [ item, count ] of [ [ high, close ], [ low, far ] ])
            {
                if(!item)
                    continue
                item.mesh.visible = count > 0
                item.mesh.geometry.instanceCount = count
                if(count)
                    item.place.needsUpdate = item.pose.needsUpdate = true
            }
        }
    }

    // Walks a few steps and back, and runs into the forest when somebody comes too close
    walk(spot, time, delta, terrain, { pace, path, shy, run, step = 7 })
    {
        if(spot.near < shy)
            spot.isScared = true
        else if(spot.near > 60)
            spot.isScared = false
        spot.fled = clamp(spot.fled + (spot.isScared ? run : - run) * delta, 0, 26)
        // They stand for a while at both ends
        const round = (time * pace / path + spot.phase) % 2, gone = clamp((round < 1 ? round : 2 - round) * 1.5 - 0.25, 0, 1), at = gone - 0.5
        const isRunning = spot.isScared && spot.fled < 26
        const away = spot.away ?? Math.atan2(this.game.view.place.z - spot.z, spot.x - this.game.view.place.x)
        if(spot.isScared && spot.way === undefined)
            spot.way = away
        if(!spot.isScared && spot.fled === 0)
            spot.way = undefined
        const way = spot.way ?? 0
        const x = spot.x + Math.cos(spot.yaw) * at * path + Math.cos(way) * spot.fled, z = spot.z - Math.sin(spot.yaw) * at * path - Math.sin(way) * spot.fled
        return { x, y: terrain.getHeight(x, z), z, yaw: isRunning ? way : spot.yaw + (round < 1 ? 0 : Math.PI), beat: isRunning ? time * 15 : gone * path * step, size: spot.fled >= 26 ? 0 : spot.size }
    }

    // Circles in a flock, ahead of the rider
    fly(spot, time, delta, terrain, index, { high = 10, beat = 10 } = {})
    {
        const flock = this.flocks[spot.flock], position = this.game.view.place
        if(index % 5 === 0 && !(Math.hypot(flock.x - position.x, flock.z - position.z) < 62))
        {
            // Further ahead, on one side or the other
            const { forward } = this.game.view.chase.vehicle, side = (Math.random() - 0.5) * 44
            flock.x = position.x + forward.x * 40 - forward.z * side
            flock.z = position.z + forward.z * 40 + forward.x * side
            flock.y = terrain.getHeight(flock.x, flock.z) + high + spot.flock * 2.4
        }
        const a = this.time * (5.4 / flock.radius) * flock.turn - (index % 5) * 0.16 * flock.turn, r = flock.radius + (index % 2) * 1.5
        return { x: flock.x + Math.cos(a) * r, y: flock.y + Math.sin(time * 0.9) * 0.8, z: flock.z + Math.sin(a) * r, yaw: - a - Math.PI / 2 * flock.turn, beat: time * beat, pitch: Math.sin(time * 0.9) * 0.1 }
    }
}
