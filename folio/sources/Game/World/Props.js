import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// Low poly objects for the desert, the snow land and the map editor.
// Every object stands on y = 0. Forward is +x. Colors are stored in the vertices.
import { crown, fronds, wildRock } from './Wild.js'
import { addGrain } from './Scans.js'

export const part = (geometry, color, position = [ 0, 0, 0 ], rotation = [ 0, 0, 0 ], scale = [ 1, 1, 1 ]) =>
{
    const g = geometry.index ? geometry.toNonIndexed() : geometry
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...position), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)), new THREE.Vector3(...scale)))
    g.deleteAttribute('uv')
    g.computeVertexNormals()
    const c = new THREE.Color(color)
    const colors = new Float32Array(g.attributes.position.count * 3)
    for(let i = 0; i < colors.length; i += 3)
        colors.set([ c.r, c.g, c.b ], i)
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    return g
}
export const box = (w, h, d, ...rest) => part(new THREE.BoxGeometry(w, h, d), ...rest)
export const tube = (top, bottom, h, sides, ...rest) => part(new THREE.CylinderGeometry(top, bottom, h, sides), ...rest)
const cone = (r, h, sides, ...rest) => part(new THREE.ConeGeometry(r, h, sides), ...rest)
export const ball = (r, ...rest) => part(new THREE.IcosahedronGeometry(r, 2), ...rest)
const rock = (r, ...rest) => part(new THREE.DodecahedronGeometry(r, 0), ...rest)

const cuboid = (x, y, z, position = [ 0, y, 0 ]) => ({ shape: 'cuboid', size: [ x, y, z ], position })
const post = (radius, half) => ({ shape: 'cylinder', size: [ half, radius ], position: [ 0, half, 0 ] })
const sphere = (radius, y = radius) => ({ shape: 'ball', size: [ radius ], position: [ 0, y, 0 ] })

const slope = [ - 2.6, 0, - 1.9,  - 2.6, 0, 1.9,  2.4, 0, - 1.9,  2.4, 0, 1.9,  2.4, 1.7, - 1.9,  2.4, 1.7, 1.9 ]
const wedge = () =>
{
    const v = i => slope.slice(i * 3, i * 3 + 3)
    const faces = [ 0, 1, 5, 0, 5, 4, 2, 4, 5, 2, 5, 3, 0, 4, 2, 1, 3, 5, 0, 2, 3, 0, 3, 1 ]
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(faces.flatMap(v), 3))
    return g
}

const cactus = (h, arms) => [
    tube(0.3, 0.36, h, 7, '#4f9a4a', [ 0, h / 2, 0 ]), cone(0.3, 0.3, 7, '#4f9a4a', [ 0, h + 0.15, 0 ]), ball(0.16, '#ff5f8a', [ 0, h + 0.32, 0 ]),
    ...arms.flatMap(([ side, y, up ]) => [
        tube(0.2, 0.2, 0.8, 6, '#448a42', [ 0, y, side * 0.55 ], [ Math.PI / 2, 0, 0 ]),
        tube(0.17, 0.21, up, 6, '#4f9a4a', [ 0, y + up / 2 - 0.1, side * 0.92 ])
    ])
]
const block = (color, dark) => ({
    build: () => [ box(1.2, 1.2, 1.2, color, [ 0, 0.6, 0 ]), ...[ - 1, 1 ].flatMap(s => [ box(0.8, 0.8, 0.06, dark, [ 0, 0.6, s * 0.6 ]), box(0.06, 0.8, 0.8, dark, [ s * 0.6, 0.6, 0 ]) ]) ],
    colliders: [ cuboid(0.6, 0.6, 0.6) ], mass: 0.12, step: 1.21, sound: 'hitBrick'
})
const NOTES = [ '#ff4d5e', '#ff8a3c', '#ffc93c', '#8fdc4f', '#3cd6a3', '#3cb4ff', '#6a6bff', '#d45cff' ]

// colliders: solid. mass: can be pushed. trigger: something happens when the bike is on it.
const leaves = (points, colours) => points.map(([ x, y, z, r ], i) => rock(r, colours[i % colours.length], [ x, y, z ], [ i, i * 2, 0 ], [ 1.15, 0.85, 1.1 ]))
const hull = (...points) => ({ shape: 'hull', points: points.flat() })
const DOME = { bank: [ 1.9, 0.52, 1.25 ], crest: [ 1.5, 0.66, 2 ] }
const dome = ([ a, h, c ]) => hull(...[ 0, 0.3, 0.6, 0.85, 1 ].flatMap(t => Array.from({ length: 12 }, (_, i) => [ Math.cos(i / 6 * Math.PI) * Math.cos(t * Math.PI / 2) * a, Math.sin(t * Math.PI / 2) * h - 0.06, Math.sin(i / 6 * Math.PI) * Math.cos(t * Math.PI / 2) * c ])))
const ringOf = (r, y) => Array.from({ length: 7 }, (_, i) => [ Math.sin(i / 7 * Math.PI * 2 + 0.3) * r, y, Math.cos(i / 7 * Math.PI * 2 + 0.3) * r ])
const PENNANTS = [ '#ff5a26', '#ffd84a', '#5fd0c0', '#f4faff', '#b46bff' ]

// Tiers of branches around a trunk: [ height, length, how many ]
const branches = (tiers, colours) => fronds(tiers.flatMap(([ y, length, count ], k) => Array.from({ length: count }, (_, i) => ({ y: y + i % 2 * 0.16, angle: (i + k % 2 * 0.5 + i % 3 * 0.12) / count * Math.PI * 2, length: length * (0.9 + (i * 7 + k * 3) % 5 * 0.06), width: length * 0.95, rise: 0.12 + k * 0.05, hang: 0.75, colour: colours[(i + k) % colours.length] }))), 'pine', { steps: 2, sway: 0.12, fold: 0.22 })

export const props = {
    // NEXX Peak
    fir: { leaves: () => branches([ [ 0.85, 1.9, 9 ], [ 1.55, 1.75, 8 ], [ 2.3, 1.55, 8 ], [ 3.05, 1.3, 7 ], [ 3.75, 1.05, 6 ], [ 4.4, 0.78, 6 ], [ 5, 0.5, 5 ] ], [ '#3f5c33', '#4d6b3a', '#36523a' ]), build: () => [ tube(0.05, 0.26, 5.6, 6, '#5e4738', [ 0, 2.5, 0 ]) ], colliders: [ post(0.34, 1.6) ] },
    gum: { leaves: () => crown([ [ 1.2, 4, 0.1, 1 ], [ - 0.9, 4.1, - 0.6, 0.95 ], [ 0.1, 4.7, 0.2, 1.15 ], [ - 0.2, 4, 0.9, 0.75 ] ], { cards: 16, size: 0.7, colours: [ '#667f38', '#7e9440', '#56743a' ], seed: 61 }), build: () => [ tube(0.17, 0.3, 3.6, 6, '#7d6450', [ 0.05, 1.5, 0 ], [ 0, 0, - 0.05 ]), tube(0.09, 0.13, 1.6, 5, '#8c7159', [ 0.6, 3.1, 0.1 ], [ 0, 0, - 0.8 ]), tube(0.09, 0.13, 1.5, 5, '#6f5846', [ - 0.4, 3.2, - 0.3 ], [ - 0.5, 0, 0.6 ]) ], colliders: [ post(0.32, 1.7) ] },
    crag: { isStone: true, build: () => [ wildRock(1.75, [ 0, 0.7, 0 ], [ 1.1, 1.35, 1 ], { seed: 12, moss: 0.35, detail: 4, layers: 1 }), wildRock(1.05, [ 1.4, 0.3, 0.5 ], [ 1, 1, 1 ], { seed: 15, moss: 0.4, detail: 3, layers: 0.8 }), wildRock(0.8, [ - 1.1, 0.3, - 0.9 ], [ 1, 1, 1 ], { seed: 17, moss: 0.4 }), wildRock(0.34, [ 1.1, 0.08, - 1.3 ], [ 1.2, 0.8, 1 ], { seed: 18 }), wildRock(0.24, [ - 1.5, 0.06, 0.8 ], [ 1, 0.8, 1.2 ], { seed: 21 }) ], colliders: [ sphere(1.6, 0.8) ] },
    stone: { isStone: true, build: () => [ wildRock(0.9, [ 0, 0.02, 0 ], [ 1.05, 0.62, 0.95 ], { seed: 6, moss: 0.2, detail: 3 }), wildRock(0.2, [ 0.95, 0, 0.5 ], [ 1.2, 0.7, 1 ], { seed: 8, moss: 0, detail: 1 }), wildRock(0.15, [ - 0.8, 0, - 0.75 ], [ 1, 0.8, 1.2 ], { seed: 9, moss: 0, detail: 1 }) ], follows: true, colliders: [ hull([ - 0.95, - 0.3, - 0.5 ], [ - 0.95, - 0.3, 0.5 ], [ 0.95, - 0.3, - 0.5 ], [ 0.95, - 0.3, 0.5 ], [ - 0.4, - 0.3, 0.9 ], [ 0.4, - 0.3, - 0.9 ], [ - 0.32, 0.44, - 0.3 ], [ 0.32, 0.44, 0.3 ], [ 0.32, 0.44, - 0.3 ], [ - 0.32, 0.44, 0.3 ]) ] },
    // A wall of the mountain that stands out of the slope, with blocks that came down from it
    outcrop: { isStone: true, build: () => [ wildRock(2.5, [ 0, 0.9, 0 ], [ 1.25, 1.2, 0.85 ], { seed: 51, moss: 0.3, detail: 5, layers: 1.3 }), wildRock(1.6, [ 2.1, 0.5, 0.4 ], [ 1.1, 1.15, 1 ], { seed: 53, moss: 0.3, detail: 4, layers: 1.2 }), wildRock(1.3, [ - 2.2, 0.4, 0.3 ], [ 1.2, 0.9, 1 ], { seed: 55, moss: 0.4, detail: 3, layers: 1 }), ...[ [ 1.2, 2.1, 0.5 ], [ - 0.6, 2.2, 0.36 ], [ - 1.7, 1.7, 0.28 ], [ 2.9, 1.5, 0.3 ] ].map(([ x, z, r ], i) => wildRock(r, [ x, r * 0.25, z ], [ 1.15, 0.8, 1 ], { seed: 57 + i, moss: 0.15, turn: i })) ], colliders: [ sphere(2.1, 0.8) ] },
    // Loose stones of all sizes that slid down
    scree: { isStone: true, build: () => Array.from({ length: 17 }, (_, i) => { const a = i * 2.39996, far = Math.sqrt(i / 17) * 1.75, r = 0.07 + (i * 0.618 % 1) ** 2 * 0.27; return wildRock(r, [ Math.cos(a) * far, r * 0.2, Math.sin(a) * far ], [ 1.25, 0.7, 1 ], { seed: 70 + i, moss: 0.1, detail: r > 0.2 ? 2 : 1, turn: i }) }), follows: true },
    // Grey and dead since the last fire
    snag: { build: () => [ tube(0.06, 0.24, 4.6, 7, '#8b8177', [ 0, 2.2, 0 ], [ 0, 0, 0.04 ]), ...[ [ 1.4, 0.9, 0.9 ], [ 2.1, 1.1, 2.9 ], [ 2.7, 0.8, 4.6 ], [ 3.3, 0.6, 1.8 ], [ 3.7, 0.5, 5.6 ] ].map(([ y, l, a ]) => tube(0.012, 0.06, l, 5, '#968c80', [ Math.cos(a) * l * 0.42, y + l * 0.2, Math.sin(a) * l * 0.42 ], [ Math.sin(a) * 1.05, 0, - Math.cos(a) * 1.05 ])) ], colliders: [ post(0.2, 1.4) ] },
    // Tufts of the high meadow, and heather
    alpine: { leaves: () => fronds(Array.from({ length: 11 }, (_, i) => ({ x: Math.cos(i * 2.4) * 0.12 * (i % 4), z: Math.sin(i * 2.4) * 0.12 * (i % 4), y: 0, angle: i * 2.1, length: 0.42 + i % 4 * 0.09, width: 0.13, rise: 1.35 - i % 3 * 0.25, hang: 1, colour: [ '#8f8a4a', '#a59a58', '#6f7a3c' ][i % 3] })), 'fern', { steps: 2 }), build: () => [ [ 0.24, 0.3 ], [ - 0.2, 0.16 ], [ 0.04, - 0.28 ] ].map(([ x, z ], i) => rock(0.045, [ '#c9a8dc', '#e8d9a0', '#b98ac4' ][i], [ x, 0.34 + i * 0.05, z ])) },
    bank: { build: () => [ part(new THREE.SphereGeometry(1, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2), '#84664a', [ 0, - 0.06, 0 ], [ 0, 0, 0 ], DOME.bank) ], follows: true, colliders: [ dome(DOME.bank) ] },
    bankSnow: { build: () => [ part(new THREE.SphereGeometry(1, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2), '#e8eef6', [ 0, - 0.06, 0 ], [ 0, 0, 0 ], DOME.bank) ], follows: true, colliders: [ dome(DOME.bank) ] },
    crest: { build: () => [ part(new THREE.SphereGeometry(1, 16, 7, 0, Math.PI * 2, 0, Math.PI / 2), '#8a6b4d', [ 0, - 0.06, 0 ], [ 0, 0, 0 ], DOME.crest) ], follows: true, colliders: [ dome(DOME.crest) ] },
    slab: { isStone: true, build: () => [ wildRock(1.42, [ 0, 0.02, 0 ], [ 1.02, 0.42, 1 ], { seed: 24, moss: 0.1, detail: 3, layers: 1, dark: '#57544f', light: '#aaa59b' }), wildRock(0.3, [ 1.2, 0, 0.9 ], [ 1.1, 0.7, 1 ], { seed: 25, moss: 0, detail: 1 }) ], follows: true, colliders: [ hull(...ringOf(1.5, - 0.12), ...ringOf(1.12, 0.38), ...ringOf(1, 0.425)) ] },
    log: { build: () => [ tube(0.3, 0.33, 5.8, 8, '#8f5c3c', [ 0, 0.12, 0 ], [ Math.PI / 2, 0, 0 ]), ...[ - 1, 1 ].map(s => tube(0.25, 0.25, 0.04, 8, '#e0b27c', [ 0, 0.12, s * 2.91 ], [ Math.PI / 2, 0, 0 ])), tube(0.05, 0.08, 0.6, 5, '#7a4a32', [ 0.1, 0.45, 1.1 ], [ 0.5, 0, 0.3 ]) ], follows: true, colliders: [ hull(...[ - 2.9, 2.9 ].map(z => [ - 0.9, - 0.12, z, 0.9, - 0.12, z, - 0.2, 0.3, z, 0.2, 0.3, z ])) ] },
    fallen: { build: () => [ tube(0.26, 0.38, 6, 7, '#7d5038', [ 0, 0.36, 0 ], [ Math.PI / 2, 0, 0 ]), tube(0.07, 0.1, 1.3, 5, '#8f5c3c', [ 0.4, 0.9, - 1.5 ], [ 0.3, 0, - 0.7 ]), tube(0.06, 0.09, 1.1, 5, '#8f5c3c', [ - 0.3, 0.9, - 2.2 ], [ - 0.3, 0, 0.6 ]), ...leaves([ [ 0.1, 0.62, 1.4, 0.24 ], [ - 0.12, 0.64, 0.2, 0.2 ] ], [ '#8fb544' ]) ], follows: true, colliders: [ cuboid(0.36, 0.36, 3) ] },
    stump: { build: () => [ tube(0.42, 0.6, 0.6, 8, '#7d5038', [ 0, 0.24, 0 ]), tube(0.36, 0.36, 0.05, 8, '#e0b27c', [ 0, 0.55, 0 ]), rock(0.2, '#ff8a4a', [ 0.5, 0.2, 0.3 ]) ], colliders: [ post(0.5, 0.28) ] },
    fern: { leaves: () => fronds(Array.from({ length: 9 }, (_, i) => ({ y: 0.04, angle: i * 0.7 + i % 2 * 0.25, length: 1.05 + i % 3 * 0.18, width: 0.44, rise: 1.15 - i % 3 * 0.25, hang: 1.65, colour: i % 2 ? '#5b8236' : '#47702e' })), 'fern', { steps: 3 }), build: () => [ rock(0.09, '#5e4738', [ 0, 0.02, 0 ]) ] },
    marker: { build: () => [ 0, 1, 2, 3, 4 ].map(i => tube(0.09, 0.09, 0.36, 6, i % 2 ? '#ffd84a' : '#e23b2c', [ 0, - 0.1 + i * 0.36, 0 ])).concat(rock(0.13, '#fff1d8', [ 0, 1.6, 0 ])) },
    cairn: { isStone: true, build: () => [ [ 0.52, 0.1 ], [ 0.42, 0.42 ], [ 0.32, 0.72 ], [ 0.22, 0.97 ], [ 0.13, 1.15 ] ].map(([ r, y ], i) => wildRock(r, [ i % 2 * 0.06, y, 0 ], [ 1.15, 0.5, 1 ], { seed: 40 + i, moss: 0.1, turn: i * 1.7 })) },
    fuelCache: { build: () => [ box(1.5, 0.14, 2.2, '#b87a4a', [ 0, 0.1, 4.4 ]), ...[ [ - 0.35, 3.8 ], [ 0.3, 3.8 ], [ - 0.35, 4.5 ], [ 0.3, 4.5 ] ].flatMap(([ x, z ], i) => [ box(0.42, 0.62, 0.5, i % 2 ? '#e23b2c' : '#ff7a2c', [ x, 0.48, z ]), box(0.12, 0.1, 0.3, '#241c2c', [ x, 0.84, z ]) ]), tube(0.32, 0.32, 0.9, 9, '#ffd84a', [ 0, 0.6, 5.15 ]), box(0.1, 2.6, 0.1, '#8f5c3c', [ 0, 1.3, 5.6 ]), box(0.08, 0.8, 1.2, '#241c2c', [ 0, 2.5, 5.2 ]), box(0.12, 0.42, 0.34, '#ffd84a', [ 0, 2.5, 5.2 ]), ...Array.from({ length: 20 }, (_, i) => box(0.09, 0.05, 0.6, i % 2 ? '#ff7a2c' : '#ffd84a', [ Math.cos(i * 0.314) * 2.6, 0.07, Math.sin(i * 0.314) * 2.6 ], [ 0, - i * 0.314, 0 ])) ], follows: true, colliders: [ cuboid(0.7, 0.5, 1, [ 0, 0.6, 4.5 ]) ] },
    trailGate: { build: () => [ - 1, 1 ].flatMap(s => [ tube(0.16, 0.22, 6.6, 7, '#8f5c3c', [ 0, 1.7, s * 4.1 ]), box(0.05, 0.75, 1.1, s > 0 ? '#ffd84a' : '#5fd0c0', [ 0, 5.3, s * 4.1 + 0.6 ]) ]).concat(box(0.16, 0.8, 8.2, '#ff5a26', [ 0, 4.4, 0 ]), ...Array.from({ length: 12 }, (_, i) => box(0.18, 0.2, 0.68, i % 2 ? '#fff1d8' : '#241c2c', [ 0, 3.9, - 3.75 + i * 0.68 ]))), colliders: [ - 1, 1 ].map(s => ({ shape: 'cylinder', size: [ 1.8, 0.2 ], position: [ 0, 1.2, s * 4.1 ] })) },
    pebbles: { isStone: true, build: () => [ [ 0, 0, 0.17 ], [ 0.42, 0.2, 0.11 ], [ - 0.3, 0.38, 0.13 ], [ 0.2, - 0.45, 0.09 ], [ - 0.5, - 0.2, 0.08 ], [ 0.62, - 0.2, 0.07 ], [ - 0.1, 0.7, 0.06 ] ].map(([ x, z, r ], i) => wildRock(r, [ x, r * 0.3, z ], [ 1.2, 0.75, 1 ], { seed: 30 + i, moss: 0, detail: 1, turn: i })), follows: true },
    roots: { build: () => [ [ 0, - 0.12, 2.6 ], [ 0.55, 0.22, 1.7 ], [ - 0.6, - 0.3, 1.5 ] ].map(([ x, a, l ], i) => tube(0.05, 0.11, l, 5, i % 2 ? '#7a4a32' : '#8f5c3c', [ x, 0.02, i * 0.3 ], [ Math.PI / 2, 0, a ])), follows: true },
    tyre: { build: () => [ 0, 1 ].flatMap(i => [ tube(0.46, 0.46, 0.3, 9, i ? '#e8e0f0' : '#2b2233', [ 0, 0.1 + i * 0.32, 0 ]), tube(0.24, 0.24, 0.31, 7, '#15101a', [ 0, 0.11 + i * 0.32, 0 ]) ]), colliders: [ post(0.45, 0.35) ] },
    puddle: { build: () => [ tube(2.1, 2.2, 0.05, 16, '#4e2a1c', [ 0, 0.015, 0 ], [ 0, 0, 0 ], [ 1, 1, 0.9 ]), tube(1.3, 1.35, 0.05, 9, '#6b4236', [ 0.2, 0.03, 0.1 ], [ 0, 0.4, 0 ], [ 1.2, 1, 0.55 ]) ], flat: true },
    icePatch: { build: () => [ tube(2.4, 2.5, 0.05, 10, '#bfe6ff', [ 0, 0.015, 0 ]), tube(1.2, 1.3, 0.05, 7, '#e8f7ff', [ 0.4, 0.03, - 0.3 ], [ 0, 0.5, 0 ], [ 1.3, 1, 0.5 ]) ], flat: true },
    bridge: { lift: 4.4, build: () => [ ...Array.from({ length: 19 }, (_, i) => box(0.78, 0.14, 5.6, i % 3 ? '#b87a4a' : '#a5683e', [ - 7.92 + i * 0.88, 0.02, 0 ], [ 0, (i % 4 - 1.5) * 0.02, 0 ])), ...[ - 1, 1 ].flatMap(s => [ box(16.4, 0.22, 0.24, '#7a4a32', [ 0, - 0.14, s * 2 ]), box(16.4, 0.12, 0.12, '#e0b27c', [ 0, 1.05, s * 2.75 ]), ...[ - 8, - 4, 0, 4, 8 ].map(x => box(0.2, 1.3, 0.2, '#7a4a32', [ x, 0.55, s * 2.75 ])), ...[ - 4, 4 ].map(x => box(0.26, 4.6, 0.26, '#7a4a32', [ x, - 2.3, s * 1.8 ], [ 0, 0, Math.sign(x) * 0.12 ])) ]) ], colliders: [ cuboid(8.6, 0.25, 2.8, [ 0, - 0.17, 0 ]), ...[ - 1, 1 ].map(s => cuboid(8.2, 0.5, 0.1, [ 0, 0.6, s * 2.75 ])) ] },
    cabin: { build: () => [ box(3, 2.1, 3.8, '#a86a44', [ 0, 1, 0 ]), ...[ 0, 1, 2, 3 ].map(i => box(3.1, 0.08, 3.9, '#7d4a32', [ 0, 0.4 + i * 0.5, 0 ])), ...[ - 1, 1 ].map(s => box(2.5, 0.2, 4.6, '#d8432f', [ s * 1, 2.65, 0 ], [ 0, 0, - s * 0.62 ])), box(0.1, 1.4, 0.9, '#4a2a2a', [ 1.53, 0.75, 0.7 ]), box(0.1, 0.7, 0.8, '#ffd98a', [ 1.53, 1.2, - 0.9 ]), box(0.5, 1.3, 0.5, '#8a7a90', [ - 0.8, 3.1, - 1 ]) ], colliders: [ cuboid(1.5, 1.4, 1.9) ] },
    flags: { build: () => [ - 1, 1 ].map(s => tube(0.07, 0.1, 4, 6, '#8f5c3c', [ 0, 1.5, s * 2.4 ])).concat(Array.from({ length: 9 }, (_, i) => { const t = (i + 0.5) / 9 * 2 - 1; return box(0.04, 0.46, 0.4, PENNANTS[i % 5], [ 0, 2.95 + t * t * 0.35, t * 2.4 ], [ t * 0.25, 0, 0.12 ]) })) },
    telescope: { build: () => [ ...[ 0, 2.1, 4.2 ].map(a => tube(0.04, 0.05, 1.3, 5, '#3a3046', [ Math.cos(a) * 0.25, 0.5, Math.sin(a) * 0.25 ], [ - Math.sin(a) * 0.4, 0, Math.cos(a) * 0.4 ])), tube(0.13, 0.17, 1.1, 8, '#ffb02e', [ 0.1, 1.2, 0 ], [ 0, 0, - 1.2 ]) ] },
    summit: { build: () => [ ...[ [ 0, 0.15, 0, 1.15 ], [ 0.9, 0.05, 0.7, 0.55 ], [ - 0.8, 0.05, 0.6, 0.45 ] ].map(([ x, y, z, r ], i) => wildRock(r, [ x, y, z ], [ 1.35, 0.7, 1.3 ], { seed: 96 + i, moss: 0, detail: 3, light: '#c4c2be' })), tube(0.09, 0.12, 6.4, 6, '#f4faff', [ 0, 3.2, 0 ]), box(0.05, 1.3, 2.2, '#ff5a26', [ 0, 5.6, 1.15 ], [ 0.05, 0, 0 ]), box(0.07, 0.42, 1.4, '#fff1d8', [ 0, 5.6, 1.1 ], [ 0.05, 0, 0 ]), rock(0.16, '#ffd84a', [ 0, 6.5, 0 ]) ], colliders: [ post(0.9, 0.5) ] },
    trailBoard: { build: () => [ - 1, 1 ].map(s => box(0.24, 3.5, 0.24, '#7a4a2a', [ s * 2, 1.75, - 0.14 ])).concat(box(4.4, 2.5, 0.2, '#5a3320', [ 0, 2.05, 0 ]), box(5, 0.16, 1.1, '#2fa89c', [ 0, 3.72, 0.42 ], [ 0.45, 0, 0 ]), box(5, 0.16, 1.1, '#238a82', [ 0, 3.72, - 0.45 ], [ - 0.45, 0, 0 ])), colliders: [ cuboid(2.1, 1.7, 0.2) ], board: [ 4.1, 2.2, 2.05, 0.12 ] },

    // Desert
    cactus: { build: () => cactus(2.8, [ [ 1, 1.2, 1.1 ], [ - 1, 1.7, 0.8 ] ]), colliders: [ post(0.4, 1.5) ] },
    cactusSmall: { build: () => [ ball(0.45, '#5aa650', [ 0, 0.36, 0 ], [ 0, 0, 0 ], [ 1, 0.95, 1 ]), ball(0.28, '#4f9a4a', [ 0.5, 0.2, 0.2 ]), ball(0.13, '#ffb03c', [ 0, 0.82, 0 ]) ], colliders: [ sphere(0.4, 0.35) ] },
    rock: { build: () => [ rock(1, '#c3aef2', [ 0, 0.45, 0 ], [ 0.4, 0.3, 0 ], [ 1.2, 0.8, 1 ]), rock(0.5, '#9f86d8', [ 1.1, 0.2, 0.4 ], [ 1, 0, 0.5 ]) ], colliders: [ sphere(0.95, 0.35) ] },
    mesa: { build: () => [ tube(2.7, 3.7, 2.6, 8, '#9a7ad6', [ 0, 1.3, 0 ]), tube(2.4, 2.75, 0.7, 8, '#d2bdfb', [ 0, 2.95, 0 ], [ 0, 0.3, 0 ]), tube(1.7, 2.3, 2.2, 7, '#ab8fe2', [ 0.2, 4.3, 0 ]), tube(1.4, 1.75, 0.5, 7, '#decdff', [ 0.2, 5.6, 0 ]) ], colliders: [ post(3.1, 2.8) ] },
    palm: { build: () => [ ...[ 0, 1, 2, 3 ].map(i => tube(0.17, 0.24, 1.15, 6, i % 2 ? '#a86f42' : '#93603a', [ i * i * 0.09, 0.55 + i * 1.02, 0 ], [ 0, 0, - i * 0.12 ])),
        ...[ 0, 1, 2, 3, 4, 5, 6 ].flatMap(i => { const a = i * 0.9; return [ box(1.5, 0.07, 0.5, i % 2 ? '#4c9a45' : '#5fb34f', [ 0.85 + Math.cos(a) * 0.75, 4.3, Math.sin(a) * 0.75 ], [ 0, - a, 0.15 ]), box(1.1, 0.07, 0.36, '#3f8a3f', [ 0.85 + Math.cos(a) * 1.85, 4.05, Math.sin(a) * 1.85 ], [ 0, - a, - 0.6 ]) ] }),
        ball(0.2, '#7a4a2a', [ 1.05, 4.05, 0.15 ]), ball(0.2, '#7a4a2a', [ 0.75, 4.02, - 0.18 ]) ], colliders: [ post(0.28, 2.2) ] },
    pyramid: { build: () => [ 0, 1, 2, 3, 4, 5, 6 ].map(i => box(16 - i * 2.2, 1.15, 16 - i * 2.2, i % 2 ? '#e2a556' : '#f0ba6c', [ 0, 0.57 + i * 1.15, 0 ])).concat(cone(1.2, 1.6, 4, '#ffd84a', [ 0, 8.8, 0 ], [ 0, Math.PI / 4, 0 ]), box(0.4, 2.2, 2, '#5a3320', [ 8, 1.1, 0 ])), colliders: [ 0, 1, 2, 3, 4, 5, 6 ].map(i => cuboid(8 - i * 1.1, 0.575, 8 - i * 1.1, [ 0, 0.57 + i * 1.15, 0 ])) },
    tent: { build: () => [ cone(2.5, 2.7, 4, '#d8432f', [ 0, 1.35, 0 ], [ 0, Math.PI / 4, 0 ]), box(0.1, 1.5, 1.1, '#3a1c22', [ 1.05, 0.7, 0 ], [ 0, 0, 0.58 ]), tube(0.05, 0.05, 1, 5, '#7a4a2a', [ 0, 2.9, 0 ]), box(0.6, 0.35, 0.04, '#ffd84a', [ 0.32, 3.2, 0 ]) ], colliders: [ cuboid(1.5, 0.8, 1.5) ] },
    skull: { build: () => [ box(0.7, 0.55, 0.6, '#f3e6cc', [ 0, 0.35, 0 ]), box(0.5, 0.35, 0.36, '#e8d8b8', [ 0.5, 0.22, 0 ]), box(0.1, 0.18, 0.14, '#4a2a22', [ 0.33, 0.42, 0.17 ]), box(0.1, 0.18, 0.14, '#4a2a22', [ 0.33, 0.42, - 0.17 ]), ...[ - 1, 1 ].flatMap(s => [ tube(0.09, 0.12, 0.6, 5, '#d9c39a', [ - 0.05, 0.55, s * 0.55 ], [ s * 1.3, 0, 0 ]), cone(0.09, 0.5, 5, '#c7ad80', [ - 0.05, 0.82, s * 0.85 ], [ s * 0.3, 0, 0 ]) ]) ], colliders: [ cuboid(0.4, 0.3, 0.35) ], mass: 0.1, sound: 'hitDefault' },
    bones: { build: () => [ 0, 1, 2, 3, 4 ].flatMap(i => [ - 1, 1 ].map(s => part(new THREE.TorusGeometry(1.5 - Math.abs(i - 2) * 0.18, 0.13, 5, 7, Math.PI * 0.46), '#f3e6cc', [ i * 1.3 - 2.6, 0, 0 ], [ 0, s * Math.PI / 2, 0 ]))).concat(tube(0.16, 0.16, 6.4, 6, '#e8d8b8', [ 0, 1.4, 0 ], [ 0, 0, Math.PI / 2 ])), colliders: [] },
    torch: { build: () => [ tube(0.1, 0.14, 2.2, 6, '#7a4a2a', [ 0, 1.1, 0 ]), tube(0.26, 0.14, 0.35, 6, '#4a2a22', [ 0, 2.3, 0 ]) ], glow: [ [ 0.2, 2.65, '#ff9a3c' ] ], colliders: [ post(0.15, 1.2) ] },
    arch: { build: () => [ - 1, 1 ].flatMap(s => [ rock(1.5, '#a88ade', [ 0, 0.8, s * 6 ], [ 0.3, s, 0 ]), tube(0.9, 1.3, 3, 7, '#c3aef2', [ 0, 2.6, s * 6 ]), rock(1.15, '#a88ade', [ 0, 4.4, s * 5.3 ], [ s, 0.4, 0 ]) ]).concat([ - 3, - 1.1, 1.1, 3 ].map((z, i) => rock(1.35, i % 2 ? '#c3aef2' : '#e08a55', [ 0, 5.1 + (i % 3 ? 0.3 : 0), z ], [ i, i * 2, 0 ]))), colliders: [ cuboid(1, 2.4, 1, [ 0, 2.4, 6 ]), cuboid(1, 2.4, 1, [ 0, 2.4, - 6 ]) ] },
    campfire: { build: () => [ 0, 1, 2, 3, 4, 5, 6 ].map(i => wildRock(0.25, [ Math.cos(i * 0.9) * 0.8, 0.1, Math.sin(i * 0.9) * 0.8 ], [ 1.2, 0.85, 1 ], { seed: 90 + i, moss: 0, detail: 1, turn: i })).concat([ 0, 1, 2 ].map(i => tube(0.1, 0.1, 1.1, 5, '#7a4a2a', [ 0, 0.25, 0 ], [ 0.9, i * 2.1, 0 ]))), glow: [ [ 0.38, 0.55, '#ff7a2c' ], [ 0.22, 1, '#ffd04a' ] ], colliders: [ post(0.5, 0.25) ] },
    domino: { build: () => [ box(0.3, 2.2, 1.2, '#f0ba6c', [ 0, 1.1, 0 ]), ball(0.17, '#7a3a24', [ - 0.15, 1.65, 0 ]), ball(0.17, '#7a3a24', [ - 0.15, 0.6, 0.25 ]), ball(0.17, '#7a3a24', [ - 0.15, 0.6, - 0.25 ]) ], colliders: [ cuboid(0.15, 1.1, 0.6) ], mass: 0.12, sound: 'hitBrick' },
    barrel: { build: () => [ tube(0.5, 0.5, 1.3, 10, '#d8432f', [ 0, 0.65, 0 ]), tube(0.53, 0.53, 0.1, 10, '#ffffff', [ 0, 0.4, 0 ]), tube(0.53, 0.53, 0.1, 10, '#ffffff', [ 0, 0.9, 0 ]) ], colliders: [ post(0.5, 0.65) ], mass: 0.12, sound: 'hitMetal' },

    // Snow land
    pine: { leaves: () => branches([ [ 0.7, 1.5, 8 ], [ 1.4, 1.3, 7 ], [ 2.1, 1.1, 7 ], [ 2.8, 0.85, 6 ], [ 3.45, 0.55, 5 ] ], [ '#8fa6a0', '#6f8a80', '#b9c9c9' ]), build: () => [ tube(0.05, 0.22, 4.1, 6, '#5e4738', [ 0, 1.8, 0 ]) ], colliders: [ post(0.35, 1.6) ] },
    iceRock: { build: () => [ rock(1, '#8fa9c4', [ 0, 0.45, 0 ], [ 0.4, 0.3, 0 ], [ 1.2, 0.8, 1 ]), rock(0.82, '#f4faff', [ 0, 0.78, 0 ], [ 0.4, 0.3, 0 ], [ 1.1, 0.6, 0.95 ]) ], colliders: [ sphere(0.95, 0.35) ] },
    crystal: { build: () => [ [ 0, 2.4, 0, 0, 0.42 ], [ 0.5, 1.5, 0.2, - 0.35, 0.3 ], [ - 0.42, 1.3, 0.3, 0.4, 0.27 ], [ 0.05, 1.1, - 0.5, 0.1, 0.24 ] ].flatMap(([ x, h, z, tilt, r ], i) => [ tube(r, r * 0.8, h, 6, i % 2 ? '#8be4ff' : '#5cc8ff', [ x, h / 2 - 0.1, z ], [ 0, 0, tilt ]), cone(r, r * 1.6, 6, '#d5f6ff', [ x - Math.sin(tilt) * (h / 2 + r * 0.7), h / 2 - 0.1 + Math.cos(tilt) * (h / 2 + r * 0.75), z ], [ 0, 0, tilt ]) ]), colliders: [ post(0.55, 0.9) ], shine: 1.25 },
    igloo: { build: () => [ part(new THREE.SphereGeometry(2.5, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2), '#e6f2ff'), tube(1.05, 1.05, 1.5, 9, '#f8fcff', [ 2.5, 0.3, 0 ], [ 0, 0, Math.PI / 2 ]), tube(0.78, 0.78, 0.1, 9, '#35538a', [ 3.23, 0.3, 0 ], [ 0, 0, Math.PI / 2 ]) ], colliders: [ sphere(2.45, 0), cuboid(0.75, 0.65, 0.95, [ 2.5, 0.65, 0 ]) ] },
    snowman: { build: () => [ ball(0.8, '#ffffff', [ 0, 0.7, 0 ]), ball(0.56, '#ffffff', [ 0, 1.75, 0 ]), ball(0.4, '#ffffff', [ 0, 2.52, 0 ]), cone(0.09, 0.55, 6, '#ff8a2c', [ 0.6, 2.5, 0 ], [ 0, 0, - Math.PI / 2 ]), ball(0.06, '#2a2030', [ 0.36, 2.66, 0.14 ]), ball(0.06, '#2a2030', [ 0.36, 2.66, - 0.14 ]), tube(0.42, 0.42, 0.18, 9, '#d8432f', [ 0, 2.17, 0 ]), tube(0.5, 0.5, 0.06, 9, '#2a2030', [ 0, 2.85, 0 ]), tube(0.3, 0.32, 0.5, 9, '#2a2030', [ 0, 3.1, 0 ]), ...[ - 1, 1 ].map(s => tube(0.04, 0.06, 1, 5, '#7a4a32', [ 0, 1.95, s * 0.9 ], [ s * 1.1, 0, 0 ])) ], colliders: [ sphere(0.78, 0.72), sphere(0.5, 1.75), sphere(0.4, 2.55) ], mass: 0.25, sound: 'snowHit' },
    snowball: { build: () => [ ball(1.3, '#ffffff', [ 0, 1.3, 0 ]), rock(0.45, '#d9ecff', [ 0.75, 1.9, 0.5 ]), rock(0.4, '#d9ecff', [ - 0.8, 0.9, - 0.6 ]) ], colliders: [ sphere(1.3) ], mass: 0.35, sound: 'snowHit' },
    penguin: { build: () => [ ball(0.5, '#25304a', [ 0, 0.68, 0 ], [ 0, 0, 0 ], [ 0.9, 1.35, 0.95 ]), ball(0.42, '#ffffff', [ 0.13, 0.6, 0 ], [ 0, 0, 0 ], [ 0.85, 1.25, 0.85 ]), ball(0.33, '#25304a', [ 0, 1.45, 0 ]), cone(0.1, 0.32, 5, '#ff9a2c', [ 0.4, 1.42, 0 ], [ 0, 0, - Math.PI / 2 ]), ball(0.06, '#ffffff', [ 0.27, 1.55, 0.13 ]), ball(0.06, '#ffffff', [ 0.27, 1.55, - 0.13 ]), box(0.4, 0.1, 0.26, '#ff9a2c', [ 0.12, 0.05, 0.2 ]), box(0.4, 0.1, 0.26, '#ff9a2c', [ 0.12, 0.05, - 0.2 ]), ...[ - 1, 1 ].map(s => box(0.24, 0.75, 0.08, '#1c2438', [ 0, 0.8, s * 0.5 ], [ - s * 0.3, 0, 0 ])) ], colliders: [ post(0.42, 0.85) ], mass: 0.07, sound: 'squeak' },
    present: { build: () => [ box(1, 0.85, 1, '#d8432f', [ 0, 0.43, 0 ]), box(1.03, 0.87, 0.2, '#ffd84a', [ 0, 0.43, 0 ]), box(0.2, 0.87, 1.03, '#ffd84a', [ 0, 0.43, 0 ]), rock(0.17, '#ffd84a', [ 0.14, 0.96, 0.1 ]), rock(0.17, '#ffd84a', [ - 0.14, 0.96, - 0.1 ]) ], colliders: [ cuboid(0.5, 0.43, 0.5) ], mass: 0.1, sound: 'hitDefault' },
    lamp: { build: () => [ tube(0.07, 0.11, 2.7, 6, '#35405e', [ 0, 1.35, 0 ]), box(0.5, 0.08, 0.5, '#35405e', [ 0, 2.72, 0 ]), cone(0.45, 0.35, 4, '#f4faff', [ 0, 3.4, 0 ], [ 0, Math.PI / 4, 0 ]) ], glow: [ [ 0.23, 3, '#ffd27a' ] ], colliders: [ post(0.14, 1.5) ] },
    iceArch: { build: () => [ - 1, 1 ].flatMap(s => [ tube(0.9, 1.2, 4.4, 6, '#a8dcf8', [ 0, 2.2, s * 6 ]), rock(1.3, '#f4faff', [ 0, 0.5, s * 6 ]) ]).concat([ - 2, - 1, 0, 1, 2 ].map(i => box(1.5, 1.3, 2.6, i % 2 ? '#c8ecff' : '#8fd0f4', [ 0, 5.4 - i * i * 0.28, i * 2.55 ], [ i * 0.2, 0, 0 ]))), colliders: [ cuboid(0.9, 2.2, 0.9, [ 0, 2.2, 6 ]), cuboid(0.9, 2.2, 0.9, [ 0, 2.2, - 6 ]) ] },

    // Fire canyon
    volcano: { build: () => [ tube(3.4, 11.5, 9, 12, '#5b3f94', [ 0, 4.5, 0 ]), tube(3.7, 5.2, 2, 12, '#8a63c4', [ 0, 8.4, 0 ]), tube(3, 3, 0.3, 12, '#ff6a1c', [ 0, 9.3, 0 ]),
        ...[ 0.3, 1.7, 2.9, 4.1, 5.4 ].map((a, i) => box(6.5 - i % 2 * 2, 0.35, 0.8, i % 2 ? '#ffb02c' : '#ff6a1c', [ Math.cos(a) * (6.3 - i % 2), 6.1 + i % 2 * 0.8, Math.sin(a) * (6.3 - i % 2) ], [ 0, - a, - 0.84 ])),
        ...[ 0, 1, 2, 3, 4, 5, 6 ].map(i => rock(1.5 + i % 3 * 0.5, '#7a5cb8', [ Math.cos(i * 0.9) * 11.5, 0.5, Math.sin(i * 0.9) * 11.5 ], [ i, i * 2, 0 ])) ],
        glow: [ [ 1.9, 9, '#ff7a1c' ] ], colliders: [ { shape: 'cylinder', size: [ 1.5, 11 ], position: [ 0, 1.5, 0 ] }, { shape: 'cylinder', size: [ 1.5, 8 ], position: [ 0, 4.5, 0 ] }, { shape: 'cylinder', size: [ 2, 4.6 ], position: [ 0, 8, 0 ] } ] },
    peak: { build: () => [ cone(9, 15, 7, '#7f9cc8', [ 0, 7.4, 0 ]), cone(6, 10.2, 7, '#f6fbff', [ 0, 10.2, 0 ], [ 0, 0.25, 0 ]), cone(5.5, 8, 6, '#6c8bbb', [ 6, 3.9, 3 ]), cone(3.4, 5.1, 6, '#f6fbff', [ 6, 5.7, 3 ], [ 0, 0.3, 0 ]), cone(4.6, 6.6, 6, '#7f9cc8', [ - 5.5, 3.2, 4 ]), cone(2.7, 4, 6, '#f6fbff', [ - 5.5, 4.8, 4 ], [ 0, 0.3, 0 ]) ],
        colliders: [ { shape: 'cylinder', size: [ 2, 8 ], position: [ 0, 2, 0 ] }, { shape: 'cylinder', size: [ 2, 4 ], position: [ 6, 2, 3 ] }, { shape: 'cylinder', size: [ 2, 3.4 ], position: [ - 5.5, 2, 4 ] } ] },

    // Things that explode
    tnt: { build: () => [ box(1.1, 1.1, 1.1, '#ff2f2a', [ 0, 0.55, 0 ]), box(1.14, 0.34, 1.14, '#ffe14a', [ 0, 0.55, 0 ]), ...[ 0, 1 ].flatMap(k => [ - 1, 1 ].map(s => box(k ? 0.05 : 0.7, 0.14, k ? 0.7 : 0.05, '#2a1420', [ k ? s * 0.57 : 0, 0.55, k ? 0 : s * 0.57 ]))), tube(0.05, 0.05, 0.4, 5, '#2a1420', [ 0, 1.25, 0 ]) ], glow: [ [ 0.1, 1.48, '#ff8a2c' ] ], colliders: [ cuboid(0.55, 0.55, 0.55) ], mass: 0.06, step: 1.12, explosive: true },
    giftBomb: { build: () => [ ball(0.68, '#232a4a', [ 0, 0.68, 0 ]), box(1.42, 0.18, 0.18, '#ff3a5a', [ 0, 0.68, 0 ]), box(0.18, 0.18, 1.42, '#ff3a5a', [ 0, 0.68, 0 ]), part(new THREE.TorusGeometry(0.69, 0.08, 5, 14), '#ff3a5a', [ 0, 0.68, 0 ]), tube(0.16, 0.2, 0.2, 8, '#8fa9c4', [ 0, 1.4, 0 ]), tube(0.03, 0.03, 0.3, 5, '#f4faff', [ 0, 1.6, 0 ]) ], glow: [ [ 0.11, 1.8, '#ff5a7a' ] ], colliders: [ sphere(0.68) ], mass: 0.06, explosive: true },
    mine: { build: () => [ tube(0.75, 0.9, 0.22, 12, '#2a2433', [ 0, 0.11, 0 ]), tube(0.5, 0.55, 0.12, 12, '#4a4458', [ 0, 0.27, 0 ]), ...[ 0, 1, 2, 3, 4, 5 ].map(i => cone(0.09, 0.22, 5, '#8a86a0', [ Math.cos(i * 1.05) * 0.75, 0.3, Math.sin(i * 1.05) * 0.75 ])) ], glow: [ [ 0.17, 0.4, '#ff2a2a' ] ], arena: 'mine', radius: 1.7 },

    // Traps
    spikes: { build: () => [ - 1.5, - 0.5, 0.5, 1.5 ].flatMap(z => [ - 0.9, 0, 0.9 ].map(x => cone(0.24, 1.5, 6, '#d9d3cc', [ x, 0.75, z * 1.35 ]))), arena: 'spikes', radius: 1.7, halfWidth: 2.9 },
    iceSpikes: { build: () => [ - 1.5, - 0.5, 0.5, 1.5 ].flatMap(z => [ - 0.9, 0, 0.9 ].map((x, i) => cone(0.34, 1.7 + i % 2 * 0.5, 5, i % 2 ? '#5cc8ff' : '#d5f6ff', [ x, 0.85, z * 1.35 ]))), arena: 'spikes', radius: 1.7, halfWidth: 2.9, shine: 1.2 },
    roller: { build: () => [ - 1, 1 ].flatMap(s => [ box(1.6, 0.7, 3.2, '#9a7ad6', [ 0, 0.35, s * 12 ]), box(0.3, 2.2, 0.3, '#5a3320', [ 0, 1.1, s * 10.3 ]), cone(0.5, 0.7, 4, '#ffe14a', [ 0, 2.5, s * 10.3 ]) ]), arena: 'roller' },
    avalanche: { build: () => [ - 1, 1 ].flatMap(s => [ box(1.6, 0.7, 3.2, '#dcebfa', [ 0, 0.35, s * 12 ]), box(0.3, 2.2, 0.3, '#35405e', [ 0, 1.1, s * 10.3 ]), cone(0.5, 0.7, 4, '#ff5a7a', [ 0, 2.5, s * 10.3 ]) ]), arena: 'roller' },
    cannon: { build: () => [ box(1.8, 0.7, 1.6, '#7a4a2a', [ 0, 0.55, 0 ]), ...[ - 1, 1 ].map(s => tube(0.6, 0.6, 0.25, 10, '#4a2a22', [ - 0.1, 0.6, s * 0.95 ], [ Math.PI / 2, 0, 0 ])), tube(0.42, 0.62, 2.6, 10, '#2a2433', [ 0.6, 1.6, 0 ], [ 0, 0, - 0.9 ]), tube(0.52, 0.52, 0.3, 10, '#ff4d3a', [ 1.55, 2.35, 0 ], [ 0, 0, - 0.9 ]) ], colliders: [ cuboid(1, 0.9, 1) ], arena: 'cannon' },

    // Help for the rider
    bombBox: { build: () => [ box(1, 0.2, 1, '#35235c', [ 0, - 0.9, 0 ]), ball(0.42, '#232a4a', [ 0, 0, 0 ]), tube(0.12, 0.14, 0.16, 7, '#ffe14a', [ 0, 0.46, 0 ]) ], glow: [ [ 0.1, 0.62, '#ffb02c' ] ], arena: 'bombBox', radius: 1.7, lift: 1 },
    rocketPad: { build: () => [ tube(1.5, 1.7, 0.2, 6, '#35235c', [ 0, 0.1, 0 ]), tube(1.1, 1.1, 0.1, 6, '#3cb4ff', [ 0, 0.23, 0 ]), tube(0.22, 0.22, 1.3, 8, '#ffffff', [ 0, 1.1, 0 ]), cone(0.22, 0.5, 8, '#ff3a3a', [ 0, 2, 0 ]), box(0.8, 0.4, 0.06, '#ff3a3a', [ 0, 0.62, 0 ]), box(0.06, 0.4, 0.8, '#ff3a3a', [ 0, 0.62, 0 ]) ], arena: 'rocketPad', radius: 1.8, shine: 1.2 },

    // Play
    ramp: { build: () => [ part(wedge(), '#e8542f'), ...[ - 1.2, 0, 1.2 ].map(z => box(3.6, 0.06, 0.35, '#fff1d8', [ 0.2, 0.98, z ], [ 0, 0, Math.atan2(1.7, 5) ])) ], colliders: [ { shape: 'hull', points: slope } ] },
    skiJump: { build: () => [ part(wedge(), '#3a7bff'), ...[ - 1.2, 0, 1.2 ].map(z => box(3.6, 0.06, 0.35, '#f4faff', [ 0.2, 0.98, z ], [ 0, 0, Math.atan2(1.7, 5) ])) ], colliders: [ { shape: 'hull', points: slope } ] },
    boost: { build: () => [ box(4, 0.1, 3.4, '#35235c', [ 0, 0.05, 0 ]), ...[ - 1.1, 0.1, 1.3 ].flatMap(x => [ - 1, 1 ].map(s => box(1.5, 0.06, 0.4, '#4affd4', [ x - 0.3, 0.12, s * 0.52 ], [ 0, s * 0.75, 0 ]))) ], trigger: 'boost', radius: 2.2, flat: true, shine: 1.3 },
    bounce: { build: () => [ tube(1.7, 1.9, 0.35, 14, '#5b3a8c', [ 0, 0.17, 0 ]), tube(1.45, 1.45, 0.2, 14, '#ff4f9a', [ 0, 0.42, 0 ]), tube(0.6, 0.6, 0.22, 14, '#ffe14a', [ 0, 0.43, 0 ]) ], trigger: 'bounce', radius: 1.8, shine: 1.15 },
    coin: { build: () => [ tube(0.55, 0.55, 0.14, 14, '#ffc62c', [ 0, 0, 0 ], [ Math.PI / 2, 0, 0 ]), tube(0.36, 0.36, 0.18, 14, '#fff0a0', [ 0, 0, 0 ], [ Math.PI / 2, 0, 0 ]) ], trigger: 'coin', radius: 2.1, lift: 1.1, step: 1.3, shine: 1.5 },
    ball: { build: () => { const g = part(new THREE.IcosahedronGeometry(1.4, 3), '#ffffff', [ 0, 1.4, 0 ]); const p = g.attributes.position, c = g.attributes.color, palette = [ '#ff4d5e', '#ffffff', '#ffc93c', '#ffffff', '#3cb4ff', '#ffffff' ].map(v => new THREE.Color(v)); for(let i = 0; i < p.count; i += 3) { const a = Math.atan2(p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2), p.getX(i) + p.getX(i + 1) + p.getX(i + 2)); const v = palette[Math.floor((a / Math.PI / 2 + 0.5) * 5.999)]; for(let k = 0; k < 3; k++) c.setXYZ(i + k, v.r, v.g, v.b) } return [ g ] }, colliders: [ sphere(1.4) ], mass: 0.08, restitution: 0.8, sound: 'ballHit' },
    block0: block('#ff4d5e', '#c92f45'), block1: block('#ffc93c', '#e09a1f'), block2: block('#3cb4ff', '#2484d6'), block3: block('#8fdc4f', '#5fae33'),

    // Holders for text and pictures
    sign: { build: () => [ - 1, 1 ].map(s => box(0.18, 2.3, 0.18, '#7a4a2a', [ s * 1.2, 1.15, - 0.08 ])).concat(box(3.1, 1.4, 0.16, '#a86a3c', [ 0, 2.1, 0 ])), colliders: [ cuboid(1.5, 1.3, 0.15) ], board: [ 2.86, 1.18, 2.1, 0.09 ] },
    picture: { build: () => [ - 1, 1 ].map(s => box(0.24, 4, 0.24, '#7a4a2a', [ s * 2, 2, - 0.14 ])).concat(box(5.2, 3.1, 0.2, '#5a3320', [ 0, 3.1, 0 ])), colliders: [ cuboid(2.5, 2.2, 0.2) ], board: [ 4.9, 2.76, 3.1, 0.12 ] },
}
NOTES.forEach((color, i) =>
{
    props[`note${i}`] = { build: () => [ box(2, 0.12, 5, '#2a2030', [ 0, 0.06, 0 ]), box(1.8, 0.14, 4.8, color, [ 0, 0.1, 0 ]) ], trigger: 'note', note: i, radius: 1.15, halfWidth: 2.6, flat: true, shine: 1 }
})


export const machines = {
    // Rival on a dirt bike, forward is +x
    plane: () => [ tube(0.55, 0.28, 4.2, 9, '#e0342c', [ - 0.2, 0, 0 ], [ 0, 0, - Math.PI / 2 ]), tube(0.6, 0.56, 0.7, 9, '#ffe14a', [ 2.1, 0, 0 ], [ 0, 0, - Math.PI / 2 ]), ...[ - 0.35, 0.95 ].map(y => box(1.15, 0.09, 6.6, y > 0 ? '#ffe9c9' : '#e0342c', [ 0.7, y, 0 ])), ...[ - 2.2, - 1, 1, 2.2 ].map(z => box(0.08, 1.3, 0.08, '#5a3320', [ 0.7, 0.3, z ])), box(0.8, 0.08, 2.4, '#ffe9c9', [ - 2.1, 0.1, 0 ]), box(0.8, 0.95, 0.09, '#e0342c', [ - 2.15, 0.55, 0 ]), ball(0.3, '#5a3320', [ - 0.2, 0.62, 0 ]), ...[ - 1, 1 ].map(s => tube(0.26, 0.26, 0.14, 9, '#1c1822', [ 1, - 0.95, s * 0.7 ], [ Math.PI / 2, 0, 0 ])), ...[ - 2.4, 2.4 ].map(z => box(0.6, 0.02, 0.6, '#2a2433', [ 0.7, 1.01, z ])) ],
    planeRotor: () => [ box(0.08, 2.4, 0.2, '#5a3320'), box(0.08, 0.2, 2.4, '#5a3320'), ball(0.18, '#ffe14a') ],
    heli: () => [ ball(1.05, '#2b6cff', [ 0.4, 0, 0 ], [ 0, 0, 0 ], [ 1.35, 1, 0.95 ]), ball(0.8, '#bfeaff', [ 1.05, 0.1, 0 ], [ 0, 0, 0 ], [ 1.05, 0.85, 0.95 ]), tube(0.28, 0.14, 3.2, 7, '#2b6cff', [ - 2.2, 0.2, 0 ], [ 0, 0, Math.PI / 2 ]), box(0.6, 1.1, 0.1, '#ffffff', [ - 3.6, 0.55, 0 ]), box(0.4, 0.08, 1.3, '#ffffff', [ - 3.2, 0.25, 0 ]), tube(0.1, 0.1, 0.6, 6, '#35405e', [ 0.2, 1.2, 0 ]), ...[ - 1, 1 ].flatMap(s => [ box(2.8, 0.1, 0.14, '#ffffff', [ 0.3, - 1.35, s * 0.8 ]), box(0.08, 0.6, 0.08, '#35405e', [ 0.9, - 1.05, s * 0.7 ]), box(0.08, 0.6, 0.08, '#35405e', [ - 0.3, - 1.05, s * 0.7 ]) ]) ],
    heliRotor: () => [ box(6.4, 0.06, 0.28, '#1c2438'), box(0.28, 0.06, 6.4, '#1c2438') ],
    bomb: () => [ ball(0.42, '#1c1822'), tube(0.1, 0.13, 0.2, 7, '#8a86a0', [ 0, 0.45, 0 ]), ball(0.09, '#ff8a2c', [ 0, 0.62, 0 ]) ],
    lava: () => [ rock(0.6, '#ff5a1c'), rock(0.42, '#ffc02c', [ 0.2, 0.25, 0.1 ]) ],
    ice: () => [ rock(0.55, '#8be4ff'), rock(0.4, '#ffffff', [ 0.2, 0.25, 0.1 ]) ],
    rocket: () => [ tube(0.16, 0.16, 1.1, 8, '#ffffff', [ 0, 0, 0 ], [ 0, 0, - Math.PI / 2 ]), cone(0.16, 0.4, 8, '#ff3a3a', [ 0.75, 0, 0 ], [ 0, 0, - Math.PI / 2 ]), box(0.35, 0.7, 0.05, '#ff3a3a', [ - 0.4, 0, 0 ]), box(0.35, 0.05, 0.7, '#ff3a3a', [ - 0.4, 0, 0 ]), ball(0.2, '#ffc02c', [ - 0.65, 0, 0 ]) ],
    boulder: () => [ part(new THREE.IcosahedronGeometry(1.5, 1), '#9a7ad6'), rock(0.7, '#c3aef2', [ 0.9, 0.7, 0 ]), rock(0.6, '#8c3f2c', [ - 0.8, - 0.5, 0.8 ]) ],
    snowBoulder: () => [ part(new THREE.IcosahedronGeometry(1.7, 2), '#ffffff'), rock(0.7, '#cfe3fb', [ 1, 0.8, 0.2 ]), rock(0.6, '#b4d2f7', [ - 0.9, - 0.6, 0.9 ]) ]
}
export const buildMachine = (name, ...options) =>
{
    const geometry = mergeGeometries(machines[name](...options))
    geometry.setAttribute('tint', new THREE.Float32BufferAttribute(new Float32Array(geometry.attributes.position.count * 3).fill(name === 'lava' ? 2.5 : 1.1), 3))
    return geometry
}

// Bike and rider of the others (world/bike/rival.glb), in their colors
export const buildRival = (model, main, second) =>
{
    let geometry = null
    model.scene.traverse((child) => { if(child.isMesh) geometry = child.geometry.clone() })
    const { color, _mask: mask, position } = geometry.attributes
    const colors = new Float32Array(position.count * 3)
    const base = new THREE.Color(), primary = new THREE.Color(main), secondary = new THREE.Color(second)
    for(let i = 0; i < position.count; i++)
    {
        base.fromBufferAttribute(color, i)
        const amount = mask.getX(i)
        if(amount > 0.05)
            base.lerp(primary.clone().multiplyScalar(Math.min(1.1, amount)), Math.min(1, amount * 3))
        base.lerp(secondary, Math.min(1, mask.getY(i)))
        base.toArray(colors, i * 3)
    }
    geometry.deleteAttribute('_mask')
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    geometry.setAttribute('tint', new THREE.BufferAttribute(new Float32Array(position.count * 3).fill(1.1), 3))
    return geometry
}

// Of the mountain: no violet shade there
const WILD = new Set([ 'bridge', 'fir', 'gum', 'pine', 'snag', 'stump', 'fallen', 'log', 'roots', 'fern', 'alpine', 'cabin', 'campfire', 'summit' ])

// Of wood, in the off-road maps
export const hasWood = (name, prop = props[name]) => !prop.isStone && (!!prop.isWild || WILD.has(name))

// Lighter at the top, more purple at the bottom, like the models of the first island
export const buildProp = (name, prop = props[name]) =>
{
    const isWood = hasWood(name, prop), pieces = prop.build()
    const geometry = mergeGeometries(isWood ? pieces.map(piece => addGrain(piece, prop.bark)) : pieces)
    const { position, color } = geometry.attributes
    geometry.computeBoundingBox()
    const { min, max } = geometry.boundingBox
    // Darker where it stands in the ground
    if(prop.isStone || prop.isWild || WILD.has(name))
    {
        for(let i = 0; i < position.count; i++)
        {
            const k = 0.62 + 0.42 * THREE.MathUtils.smoothstep(position.getY(i), - 0.1, 0.75)
            color.setXYZ(i, color.getX(i) * k, color.getY(i) * k, color.getZ(i) * k)
        }
        return geometry
    }
    if(prop.flat || max.y - min.y < 0.7 || prop.trigger)
        return geometry
    for(let i = 0; i < position.count; i++)
    {
        const k = Math.sqrt((position.getY(i) - min.y) / (max.y - min.y))
        color.setXYZ(i, color.getX(i) * (0.7 + k * 0.36), color.getY(i) * (0.5 + k * 0.54), color.getZ(i) * (0.82 + k * 0.2) + (1 - k) * 0.05)
    }
    return geometry
}
