import * as THREE from 'three/webgpu'
import { attribute, cameraPosition, Fn, mix, normalWorld, positionWorld, sin, time, vec3, vec4 } from 'three/tsl'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { ball, box, part, tube } from '../World/Props.js'
import { cloud } from './skins.js'
import { clamp } from '../utilities/maths.js'
import data from '../../data/safari.json'

const WIDE = 9.2, HIGH = 8.8, WOOD = '#8a5230', IRON = '#3a3634', YELLOW = '#e0a020'
const turn = (from, to) => Math.atan2(from[1] - to[1], to[0] - from[0])

// Where they are on the trail, and the light and the air inside
export const TUNNELS = {
    mine: { from: 6136, to: 6222, rock: [ '#4a3a34', '#8a6a55' ], fog: '#3a2417', near: 26, far: 115, light: { lightColor: new THREE.Color('#ffb46a'), lightIntensity: 0.75, shadowColor: new THREE.Color('#6a4630') } },
    crystals: { from: 6480, to: 6554, rock: [ '#3c2f4e', '#77618f' ], fog: '#341a5c', near: 24, far: 120, light: { lightColor: new THREE.Color('#c59aff'), lightIntensity: 0.7, shadowColor: new THREE.Color('#5c3aa0') } }
}
export const SAMPLES = [ 6491, 6516, 6541 ]       // Where the crystals are scanned

/**
 * An old mine with wooden frames, rails and lamps, and a cave full of crystals. Both are a roof over the trail: the ground
 * below stays that of the land, so the cars drive as everywhere
 */
export class Tunnels
{
    constructor(land)
    {
        this.land = land
        this.game = land.game
        this.cover = 0
        this.inside = 'mine'
        this.items = {}
        for(const name in TUNNELS)
        {
            const { from, to } = TUNNELS[name], step = data.length / (data.points.length - 1)
            const list = data.points.slice(Math.round(from / step), Math.round(to / step) + 1), middle = list[Math.floor(list.length / 2)]
            const group = new THREE.Group()
            land.group.add(group)
            this.items[name] = { ...TUNNELS[name], name, group, list, middle: land.at(middle[0], middle[2], middle[1]), points: list.map(([ x, z, y ]) => land.at(x, y, z)) }
        }
        for(const name in this.items)
            this.setRock(this.items[name])
        this.setMine(this.items.mine)
        this.setCrystals(this.items.crystals)
    }

    // Local place on the way through: "t" in slices
    place({ list }, t, side = 0)
    {
        const i = clamp(Math.floor(t), 0, list.length - 2), k = t - i, a = list[i], b = list[i + 1], angle = turn(list[Math.max(0, i - 1)], list[Math.min(list.length - 1, i + 2)])
        return { x: a[0] + (b[0] - a[0]) * k + Math.sin(angle) * side, z: a[1] + (b[1] - a[1]) * k + Math.cos(angle) * side, y: a[2] + (b[2] - a[2]) * k, angle }
    }

    // Two skins with corners like broken stone: one seen from the inside, one from the outside
    setRock(item)
    {
        const { list, rock, group } = item, sides = 13, dark = new THREE.Color(rock[0]), light = new THREE.Color(rock[1]), tone = new THREE.Color(), out = [ new THREE.Color('#6b4a3b'), new THREE.Color('#b08268') ]
        const make = (isOuter) =>
        {
            const rows = Array.from({ length: list.length + 2 }, (_, n) =>
            {
                // The first and the last row close the gap between both skins
                const isEnd = n === 0 || n === list.length + 1, i = clamp(n - 1, 0, list.length - 1), at = this.place(item, i === list.length - 1 ? i - 0.001 : i)
                return Array.from({ length: sides + 1 }, (_, k) =>
                {
                    const a = - 0.3 + k / sides * (Math.PI + 0.6), rough = cloud(i * 0.55 + (isOuter ? 40 : 0), k * 0.8, item.from), more = isEnd ? 0.75 : isOuter ? 1.9 : 0
                    const wide = (WIDE + more) * (0.9 + rough * 0.3), high = (HIGH + more) * (0.92 + rough * 0.3)
                    const side = - Math.cos(a) * wide, ahead = (cloud(k * 0.9, i, 7) - 0.5) * 1.8 * (isEnd ? 0 : 1) + (isEnd ? (n ? 0.5 : - 0.5) : 0)
                    return [ at.x + Math.sin(at.angle) * side + Math.cos(at.angle) * ahead, at.y + Math.sin(a) * high, at.z + Math.cos(at.angle) * side - Math.sin(at.angle) * ahead ]
                })
            })
            const position = []
            for(let i = 0; i < rows.length - 1; i++)
                for(let k = 0; k < sides; k++)
                {
                    const [ a, b, c, d ] = [ rows[i][k], rows[i + 1][k], rows[i][k + 1], rows[i + 1][k + 1] ], faces = (i + k) % 2 ? [ [ a, b, c ], [ c, b, d ] ] : [ [ a, b, d ], [ a, d, c ] ]
                    for(const face of faces)
                        position.push(...(isOuter ? [ face[0], face[2], face[1] ] : face).flat())
                }
            const geometry = new THREE.BufferGeometry()
            geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
            geometry.computeVertexNormals()
            const colours = new Float32Array(position.length), { normal } = geometry.attributes, [ low, up ] = isOuter ? out : [ dark, light ]
            for(let i = 0; i < position.length / 3; i += 3)
            {
                tone.copy(low).lerp(up, clamp(cloud(position[i * 3] * 0.35, position[i * 3 + 1] * 0.8, position[i * 3 + 2] * 0.35) * 0.9 + normal.getY(i) * 0.25, 0, 1))
                for(let k = 0; k < 3; k++)
                    tone.toArray(colours, (i + k) * 3)
            }
            geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3))
            return this.land.add([ geometry ], { parent: group, shadow: isOuter })
        }
        item.inner = make(false)
        item.outer = make(true)

        // Stones where the roof begins
        const stones = []
        for(const t of [ 0, list.length - 1.001 ])
            for(let k = 0; k < 9; k++)
            {
                const at = this.place(item, t), a = 0.05 + k / 8 * (Math.PI - 0.1), r = 1.5 + cloud(k, t, 3) * 0.9, side = - Math.cos(a) * (WIDE + 1.3), y = at.y + Math.sin(a) * (HIGH + 1)
                stones.push(part(new THREE.IcosahedronGeometry(r, 1), k % 2 ? '#a37a62' : '#8a6350', [ at.x + Math.sin(at.angle) * side, y, at.z + Math.cos(at.angle) * side ], [ k, k * 2, t ], [ 1.1, 0.85, 1.2 ]))
            }
        this.land.add(stones, { parent: group })
    }

    // Pieces that stand on the way: ahead, up, to the side
    stand(item, t, pieces, side = 0, more = 0)
    {
        const { x, y, z, angle } = this.place(item, t, side)
        const ground = side ? this.land.sample(x, z) : y
        return pieces.map(piece => piece.rotateY(angle + more).translate(x, ground, z))
    }

    setMine(item)
    {
        const { list, group } = item, pieces = [], lamps = [], blocks = []
        const last = list.length - 1
        for(let t = 1; t < last; t += 2)
        {
            const { x, y, z, angle } = this.place(item, t)
            for(const s of [ - 1, 1 ])
            {
                const at = this.place(item, t, s * 7)
                pieces.push(...this.stand(item, t, [
                    box(0.62, 8.2, 0.62, t % 4 === 1 ? WOOD : '#7a4627', [ 0, 3.2, 0 ]), ...[ 1.6, 5.6 ].map(h => box(0.7, 0.26, 0.7, IRON, [ 0, h, 0 ])), ...[ 1.6, 5.6 ].flatMap(h => [ - 0.18, 0.18 ].map(k => ball(0.06, '#8a857e', [ - 0.36, h, k ]))),
                    box(0.36, 2.9, 0.36, '#96603a', [ 0, 6, - s * 1.05 ], [ s * 0.8, 0, 0 ])
                ], s * 7))
                blocks.push([ at.x, this.land.sample(at.x, at.z) + 2, at.z, 0.7, 5, 0.7, angle ])
            }
            pieces.push(...[ box(0.6, 0.62, 15.6, '#82502e', [ 0, 7.25, 0 ]), box(0.7, 0.7, 0.3, IRON, [ 0, 7.25, 7 ]), box(0.7, 0.7, 0.3, IRON, [ 0, 7.25, - 7 ]) ].map(piece => piece.rotateY(angle).translate(x, y, z)))
            if(t + 2 < last)
                for(const s of [ - 4.2, 0, 4.2 ])
                {
                    const next = this.place(item, t + 2, s), from = this.place(item, t, s), long = Math.hypot(next.x - from.x, next.z - from.z, next.y - from.y)
                    pieces.push(box(long, 0.3, 0.34, '#6d4024', [ 0, 0, 0 ], [ 0, 0, Math.asin((next.y - from.y) / long) ]).rotateY(turn([ from.x, from.z ], [ next.x, next.z ])).translate((from.x + next.x) / 2, (from.y + next.y) / 2 + 7.7, (from.z + next.z) / 2))
                }
            // Lamps in a cage under every second beam
            if(t % 4 === 1)
            {
                const s = t % 8 === 1 ? 4.6 : - 4.6, lamp = this.place(item, t, s)
                pieces.push(...[ tube(0.02, 0.02, 0.7, 4, IRON, [ 0, 6.6, 0 ]), tube(0.2, 0.26, 0.12, 8, IRON, [ 0, 6.24, 0 ]), ...[ 0, 1, 2, 3 ].map(i => box(0.03, 0.5, 0.03, IRON, [ Math.cos(i * 1.57) * 0.2, 5.98, Math.sin(i * 1.57) * 0.2 ])) ].map(piece => piece.translate(lamp.x, y, lamp.z)))
                lamps.push([ new THREE.IcosahedronGeometry(0.17, 1).translate(lamp.x, y + 5.98, lamp.z), [ 6, 3.6, 1.5 ] ])
            }
        }
        // A railing on the left, rails with a cart on the right
        for(let t = 0.4; t < last - 0.6; t += 0.5)
        {
            const s = 5.3
            pieces.push(...this.stand(item, t, [ box(0.28, 0.12, 1.9, '#5a3a26', [ 0, 0.08, 0 ]) ], s))
            for(const k of [ - 0.6, 0.6 ])
            {
                const a = this.place(item, t, s + k), b = this.place(item, Math.min(last - 0.01, t + 0.5), s + k), ya = this.land.sample(a.x, a.z), yb = this.land.sample(b.x, b.z)
                pieces.push(box(Math.hypot(b.x - a.x, b.z - a.z) + 0.04, 0.13, 0.09, '#77706a', [ 0, 0, 0 ], [ 0, 0, Math.atan2(yb - ya, Math.hypot(b.x - a.x, b.z - a.z)) ]).rotateY(turn([ a.x, a.z ], [ b.x, b.z ])).translate((a.x + b.x) / 2, (ya + yb) / 2 + 0.2, (a.z + b.z) / 2))
            }
            if(Math.round(t * 2) % 2 === 0)
                pieces.push(...this.stand(item, t, [ box(0.1, 1.15, 0.1, YELLOW, [ 0, 0.5, 0 ]), box(3.1, 0.08, 0.08, YELLOW, [ 1.4, 1.05, 0 ]), box(3.1, 0.07, 0.07, YELLOW, [ 1.4, 0.6, 0 ]) ], - 6))
        }
        const cart = [ box(2.1, 0.95, 1.35, '#7a3f2a', [ 0, 1.05, 0 ]), box(2.25, 0.12, 1.5, '#5c2f20', [ 0, 1.54, 0 ]), box(2.2, 0.16, 0.9, IRON, [ 0, 0.5, 0 ]), ...[ - 0.65, 0.65 ].flatMap(x => [ - 0.62, 0.62 ].map(z => tube(0.27, 0.27, 0.12, 12, '#4a4440', [ x, 0.42, z ], [ Math.PI / 2, 0, 0 ]))), ...Array.from({ length: 11 }, (_, i) => part(new THREE.IcosahedronGeometry(0.3, 0), i % 2 ? '#6a625c' : '#8a8078', [ - 0.8 + i % 4 * 0.5, 1.6 + i % 3 * 0.12, (i % 3 - 1) * 0.4 ], [ i, i * 2, 0 ])) ]
        for(const t of [ 5.5, 19.4 ])
        {
            pieces.push(...this.stand(item, t, cart.map(piece => piece.clone()), 5.3))
            const at = this.place(item, t, 5.3)
            blocks.push([ at.x, this.land.sample(at.x, at.z) + 0.9, at.z, 2.2, 1.8, 1.5, at.angle ])
        }
        // Work lights on three legs
        for(const [ t, s ] of [ [ 3, - 5 ], [ 13, 7.9 ], [ 23, - 5 ] ])
        {
            pieces.push(...this.stand(item, t, [ tube(0.05, 0.05, 1.9, 6, YELLOW, [ 0, 1.2, 0 ]), ...[ 0, 1, 2 ].map(i => tube(0.035, 0.035, 0.9, 5, YELLOW, [ Math.cos(i * 2.1) * 0.28, 0.36, Math.sin(i * 2.1) * 0.28 ], [ Math.sin(i * 2.1) * - 0.75, 0, Math.cos(i * 2.1) * 0.75 ])), ...[ - 0.36, 0.36 ].map(z => box(0.16, 0.5, 0.62, '#2c2927', [ 0, 2.35, z ])) ], s, Math.PI))
            const [ glow ] = this.stand(item, t, [ mergeGeometries([ - 0.36, 0.36 ].map(z => new THREE.BoxGeometry(0.02, 0.38, 0.5).translate(0.1, 2.35, z).toNonIndexed())) ], s, Math.PI)
            lamps.push([ glow, [ 7, 5.4, 3 ] ])
        }
        this.land.add(pieces, { parent: group })
        this.land.addLight(lamps, group)
        this.land.collide(blocks)
    }

    // Six sides and a point, light at the foot and at the edges
    getCrystal()
    {
        const material = new THREE.MeshBasicNodeMaterial(), { fog } = this.game
        material.outputNode = Fn(() =>
        {
            const paint = attribute('color', 'vec3'), n = normalWorld
            const facet = n.dot(vec3(0.5, 0.7, 0.35).normalize()).mul(0.5).add(0.5)
            const rim = cameraPosition.sub(positionWorld).normalize().dot(n).abs().oneMinus().pow(2)
            const pulse = sin(time.mul(0.9).add(positionWorld.x.mul(0.6)).add(positionWorld.z)).mul(0.12).add(1)
            const colour = paint.mul(facet.mul(1.25).add(0.25)).mul(pulse).add(vec3(0.95, 0.62, 1.25).mul(rim.mul(0.55)))
            return vec4(mix(colour, fog.color, fog.strength.mul(0.55)), 1)
        })()
        return material
    }

    setCrystals(item)
    {
        const { list, group } = item, pieces = [], posts = [], glows = [], last = list.length - 1
        const low = new THREE.Color('#5a1fb8'), high = new THREE.Color('#e2b4ff'), tone = new THREE.Color(), up = new THREE.Vector3(0, 1, 0), way = new THREE.Vector3(), q = new THREE.Quaternion()
        let seed = 11
        const random = () => (seed = (seed * 9301 + 49297) % 233280) / 233280
        const grow = (x, y, z, dir, long, wide) =>
        {
            const prism = new THREE.CylinderGeometry(wide * 0.86, wide, long, 6, 1, true).translate(0, long / 2, 0).toNonIndexed(), tip = new THREE.ConeGeometry(wide * 0.86, long * 0.3, 6, 1, true).translate(0, long * 1.15, 0).toNonIndexed()
            const g = mergeGeometries([ prism, tip ]), { position } = g.attributes, colours = new Float32Array(position.count * 3)
            for(let i = 0; i < position.count; i += 3)
            {
                const face = random() * 0.3
                for(let k = 0; k < 3; k++)
                    tone.copy(low).lerp(high, clamp(0.12 + face + Math.pow(position.getY(i + k) / long / 1.3, 2) * 0.55, 0, 1)).toArray(colours, (i + k) * 3)
            }
            g.deleteAttribute('uv')
            g.setAttribute('color', new THREE.BufferAttribute(colours, 3))
            pieces.push(g.applyQuaternion(q.setFromUnitVectors(up, dir)).rotateY(0).translate(x, y, z))
        }
        // One tall in the middle, the others lean away from it
        const cluster = (at, lean, size, count = 6) =>
        {
            for(let i = 0; i < count; i++)
            {
                const a = i * 2.4 + random(), out = i ? 0.35 + random() * 0.35 : 0.06
                way.set(lean.x + Math.cos(a) * out, lean.y, lean.z + Math.sin(a) * out).normalize()
                const long = size * (i ? 0.42 + random() * 0.4 : 1.15)
                grow(at.x + Math.cos(a) * size * 0.24 * (i ? 1 : 0), at.y - size * 0.14, at.z + Math.sin(a) * size * 0.24 * (i ? 1 : 0), way.clone(), long, long * 0.15)
            }
        }
        const lean = (angle, side, high_) => new THREE.Vector3(- Math.sin(angle) * side * 0.4, high_, - Math.cos(angle) * side * 0.4)
        const step = data.length / (data.points.length - 1), samples = SAMPLES.map(metres => (metres - item.from) / step)
        for(let t = 0.8, n = 0; t < last; t += 1.45, n++)
        {
            const s = n % 2 ? 1 : - 1
            if(samples.some(at => Math.abs(at - t) < 1.6))
                continue
            const at = this.place(item, t, s * (6.6 + random() * 1.2))
            cluster({ ...at, y: this.land.sample(at.x, at.z) }, lean(at.angle, s, 1), 1.5 + random() * 1.7)
            // From the walls and the roof
            const wall = this.place(item, t + 0.6, - s * 7.9)
            cluster({ ...wall, y: wall.y + 3.2 + random() * 2 }, lean(wall.angle, - s * 2.2, 0.15), 1 + random() * 0.8, 5)
            if(n % 2)
            {
                const roof = this.place(item, t, (random() - 0.5) * 8)
                cluster({ ...roof, y: roof.y + 8.6 }, new THREE.Vector3(0, - 1, 0), 1.1 + random(), 5)
            }
        }
        // The three large ones that are scanned
        this.samples = samples.map((t, i) =>
        {
            const s = i % 2 ? 1 : - 1, at = this.place(item, t, s * 6.9), y = this.land.sample(at.x, at.z)
            cluster({ ...at, y }, lean(at.angle, s, 1), 4, 9)
            return this.land.at(at.x, y + 1.6, at.z)
        })
        // Posts with a light along the way
        for(let t = 0; t < last; t += 3)
            for(const s of [ - 4.7, 4.7 ])
            {
                posts.push(...this.stand(item, t, [ box(0.12, 1.3, 0.12, '#2c2630', [ 0, 0.5, 0 ]) ], s))
                glows.push([ this.stand(item, t, [ new THREE.BoxGeometry(0.15, 0.36, 0.15).translate(0, 1.22, 0) ], s)[0], [ 5, 1.7, 0.25 ] ])
            }
        this.land.add(posts, { parent: group })
        this.land.addLight(glows, group)
        const mesh = new THREE.Mesh(mergeGeometries(pieces), this.getCrystal())
        group.add(mesh)
    }

    update(delta)
    {
        const { view: { place: eye }, plane } = this.game
        const { x, z } = this.game.physicalVehicle.position
        let goal = 0, roof = 0
        for(const name in this.items)
        {
            const { group, middle, points, outer } = this.items[name], away = middle.distanceToSquared(eye)
            group.visible = away < 48400
            // The camera comes down before the car is below the roof, and stays down until it is out itself
            if(group.visible && points.some(point => (point.x - x) ** 2 + (point.z - z) ** 2 < 210))
                roof = 1
            if(away < 3600 && !plane.isShown && points.some((point, i) => i > 0 && i < points.length - 1 && (point.x - eye.x) ** 2 + (point.z - eye.z) ** 2 < 42))
            {
                goal = 1
                this.inside = name
            }
            outer.visible = !(this.inside === name && this.cover > 0.4)
        }
        this.cover += clamp(goal - this.cover, - delta * 0.9, delta * 0.9)
        const { trail } = this.game.world
        trail.cover = this.cover
        trail.roof = clamp((trail.roof ?? 0) + (roof ? delta : - delta) * 1.1, 0, 1)
    }

    get air()
    {
        return TUNNELS[this.inside]
    }
}
