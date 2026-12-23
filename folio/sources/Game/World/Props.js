import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// Low poly objects for the desert, the snow land and the map editor.
// Every object stands on y = 0. Forward is +x. Colors are stored in the vertices.
const part = (geometry, color, position = [ 0, 0, 0 ], rotation = [ 0, 0, 0 ], scale = [ 1, 1, 1 ]) =>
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
const box = (w, h, d, ...rest) => part(new THREE.BoxGeometry(w, h, d), ...rest)
const tube = (top, bottom, h, sides, ...rest) => part(new THREE.CylinderGeometry(top, bottom, h, sides), ...rest)
const cone = (r, h, sides, ...rest) => part(new THREE.ConeGeometry(r, h, sides), ...rest)
const ball = (r, ...rest) => part(new THREE.IcosahedronGeometry(r, 2), ...rest)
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
export const props = {
    // Desert
    cactus: { build: () => cactus(2.8, [ [ 1, 1.2, 1.1 ], [ - 1, 1.7, 0.8 ] ]), colliders: [ post(0.4, 1.5) ] },
    cactusSmall: { build: () => [ ball(0.45, '#5aa650', [ 0, 0.36, 0 ], [ 0, 0, 0 ], [ 1, 0.95, 1 ]), ball(0.28, '#4f9a4a', [ 0.5, 0.2, 0.2 ]), ball(0.13, '#ffb03c', [ 0, 0.82, 0 ]) ], colliders: [ sphere(0.4, 0.35) ] },
    rock: { build: () => [ rock(1, '#c9824f', [ 0, 0.45, 0 ], [ 0.4, 0.3, 0 ], [ 1.2, 0.8, 1 ]), rock(0.5, '#b06a40', [ 1.1, 0.2, 0.4 ], [ 1, 0, 0.5 ]) ], colliders: [ sphere(0.95, 0.35) ] },
    mesa: { build: () => [ tube(2.7, 3.7, 2.6, 8, '#b5563a', [ 0, 1.3, 0 ]), tube(2.4, 2.75, 0.7, 8, '#e08a55', [ 0, 2.95, 0 ], [ 0, 0.3, 0 ]), tube(1.7, 2.3, 2.2, 7, '#c4643f', [ 0.2, 4.3, 0 ]), tube(1.4, 1.75, 0.5, 7, '#eda268', [ 0.2, 5.6, 0 ]) ], colliders: [ post(3.1, 2.8) ] },
    palm: { build: () => [ ...[ 0, 1, 2, 3 ].map(i => tube(0.17, 0.24, 1.15, 6, i % 2 ? '#a86f42' : '#93603a', [ i * i * 0.09, 0.55 + i * 1.02, 0 ], [ 0, 0, - i * 0.12 ])),
        ...[ 0, 1, 2, 3, 4, 5, 6 ].flatMap(i => { const a = i * 0.9; return [ box(1.5, 0.07, 0.5, i % 2 ? '#4c9a45' : '#5fb34f', [ 0.85 + Math.cos(a) * 0.75, 4.3, Math.sin(a) * 0.75 ], [ 0, - a, 0.15 ]), box(1.1, 0.07, 0.36, '#3f8a3f', [ 0.85 + Math.cos(a) * 1.85, 4.05, Math.sin(a) * 1.85 ], [ 0, - a, - 0.6 ]) ] }),
        ball(0.2, '#7a4a2a', [ 1.05, 4.05, 0.15 ]), ball(0.2, '#7a4a2a', [ 0.75, 4.02, - 0.18 ]) ], colliders: [ post(0.28, 2.2) ] },
    pyramid: { build: () => [ 0, 1, 2, 3, 4, 5, 6 ].map(i => box(16 - i * 2.2, 1.15, 16 - i * 2.2, i % 2 ? '#e2a556' : '#f0ba6c', [ 0, 0.57 + i * 1.15, 0 ])).concat(cone(1.2, 1.6, 4, '#ffd84a', [ 0, 8.8, 0 ], [ 0, Math.PI / 4, 0 ]), box(0.4, 2.2, 2, '#5a3320', [ 8, 1.1, 0 ])), colliders: [ 0, 1, 2, 3, 4, 5, 6 ].map(i => cuboid(8 - i * 1.1, 0.575, 8 - i * 1.1, [ 0, 0.57 + i * 1.15, 0 ])) },
    tent: { build: () => [ cone(2.5, 2.7, 4, '#d8432f', [ 0, 1.35, 0 ], [ 0, Math.PI / 4, 0 ]), box(0.1, 1.5, 1.1, '#3a1c22', [ 1.05, 0.7, 0 ], [ 0, 0, 0.58 ]), tube(0.05, 0.05, 1, 5, '#7a4a2a', [ 0, 2.9, 0 ]), box(0.6, 0.35, 0.04, '#ffd84a', [ 0.32, 3.2, 0 ]) ], colliders: [ cuboid(1.5, 0.8, 1.5) ] },
    skull: { build: () => [ box(0.7, 0.55, 0.6, '#f3e6cc', [ 0, 0.35, 0 ]), box(0.5, 0.35, 0.36, '#e8d8b8', [ 0.5, 0.22, 0 ]), box(0.1, 0.18, 0.14, '#4a2a22', [ 0.33, 0.42, 0.17 ]), box(0.1, 0.18, 0.14, '#4a2a22', [ 0.33, 0.42, - 0.17 ]), ...[ - 1, 1 ].flatMap(s => [ tube(0.09, 0.12, 0.6, 5, '#d9c39a', [ - 0.05, 0.55, s * 0.55 ], [ s * 1.3, 0, 0 ]), cone(0.09, 0.5, 5, '#c7ad80', [ - 0.05, 0.82, s * 0.85 ], [ s * 0.3, 0, 0 ]) ]) ], colliders: [ cuboid(0.4, 0.3, 0.35) ], mass: 0.1, sound: 'hitDefault' },
    bones: { build: () => [ 0, 1, 2, 3, 4 ].flatMap(i => [ - 1, 1 ].map(s => part(new THREE.TorusGeometry(1.5 - Math.abs(i - 2) * 0.18, 0.13, 5, 7, Math.PI * 0.46), '#f3e6cc', [ i * 1.3 - 2.6, 0, 0 ], [ 0, s * Math.PI / 2, 0 ]))).concat(tube(0.16, 0.16, 6.4, 6, '#e8d8b8', [ 0, 1.4, 0 ], [ 0, 0, Math.PI / 2 ])), colliders: [] },
    torch: { build: () => [ tube(0.1, 0.14, 2.2, 6, '#7a4a2a', [ 0, 1.1, 0 ]), tube(0.26, 0.14, 0.35, 6, '#4a2a22', [ 0, 2.3, 0 ]) ], glow: [ [ 0.2, 2.65, '#ff9a3c' ] ], colliders: [ post(0.15, 1.2) ] },
    arch: { build: () => [ - 1, 1 ].flatMap(s => [ rock(1.5, '#c4643f', [ 0, 0.8, s * 6 ], [ 0.3, s, 0 ]), tube(0.9, 1.3, 3, 7, '#d67a4a', [ 0, 2.6, s * 6 ]), rock(1.15, '#c4643f', [ 0, 4.4, s * 5.3 ], [ s, 0.4, 0 ]) ]).concat([ - 3, - 1.1, 1.1, 3 ].map((z, i) => rock(1.35, i % 2 ? '#d67a4a' : '#e08a55', [ 0, 5.1 + (i % 3 ? 0.3 : 0), z ], [ i, i * 2, 0 ]))), colliders: [ cuboid(1, 2.4, 1, [ 0, 2.4, 6 ]), cuboid(1, 2.4, 1, [ 0, 2.4, - 6 ]) ] },
    campfire: { build: () => [ 0, 1, 2, 3, 4, 5 ].map(i => rock(0.25, '#8a7a70', [ Math.cos(i * 1.05) * 0.8, 0.12, Math.sin(i * 1.05) * 0.8 ])).concat([ 0, 1, 2 ].map(i => tube(0.1, 0.1, 1.1, 5, '#7a4a2a', [ 0, 0.25, 0 ], [ 0.9, i * 2.1, 0 ]))), glow: [ [ 0.38, 0.55, '#ff7a2c' ], [ 0.22, 1, '#ffd04a' ] ], colliders: [ post(0.5, 0.25) ] },
    domino: { build: () => [ box(0.3, 2.2, 1.2, '#f0ba6c', [ 0, 1.1, 0 ]), ball(0.17, '#7a3a24', [ - 0.15, 1.65, 0 ]), ball(0.17, '#7a3a24', [ - 0.15, 0.6, 0.25 ]), ball(0.17, '#7a3a24', [ - 0.15, 0.6, - 0.25 ]) ], colliders: [ cuboid(0.15, 1.1, 0.6) ], mass: 0.12, sound: 'hitBrick' },
    barrel: { build: () => [ tube(0.5, 0.5, 1.3, 10, '#d8432f', [ 0, 0.65, 0 ]), tube(0.53, 0.53, 0.1, 10, '#ffffff', [ 0, 0.4, 0 ]), tube(0.53, 0.53, 0.1, 10, '#ffffff', [ 0, 0.9, 0 ]) ], colliders: [ post(0.5, 0.65) ], mass: 0.12, sound: 'hitMetal' },

    // Snow land
    pine: { build: () => [ tube(0.2, 0.28, 0.9, 6, '#7a4a32', [ 0, 0.45, 0 ]), ...[ [ 1.55, 1.7, 1.5 ], [ 1.2, 1.5, 2.5 ], [ 0.8, 1.3, 3.5 ] ].flatMap(([ r, h, y ], i) => [ cone(r, h, 8, i % 2 ? '#2f7a62' : '#276a57', [ 0, y, 0 ]), cone(r * 0.62, h * 0.62, 8, '#f4faff', [ 0, y + h * 0.2, 0 ]) ]) ], colliders: [ post(0.35, 1.6) ] },
    iceRock: { build: () => [ rock(1, '#8fa9c4', [ 0, 0.45, 0 ], [ 0.4, 0.3, 0 ], [ 1.2, 0.8, 1 ]), rock(0.82, '#f4faff', [ 0, 0.78, 0 ], [ 0.4, 0.3, 0 ], [ 1.1, 0.6, 0.95 ]) ], colliders: [ sphere(0.95, 0.35) ] },
    crystal: { build: () => [ [ 0, 2.4, 0, 0, 0.42 ], [ 0.5, 1.5, 0.2, - 0.35, 0.3 ], [ - 0.42, 1.3, 0.3, 0.4, 0.27 ], [ 0.05, 1.1, - 0.5, 0.1, 0.24 ] ].flatMap(([ x, h, z, tilt, r ], i) => [ tube(r, r * 0.8, h, 6, i % 2 ? '#8be4ff' : '#5cc8ff', [ x, h / 2 - 0.1, z ], [ 0, 0, tilt ]), cone(r, r * 1.6, 6, '#d5f6ff', [ x - Math.sin(tilt) * (h / 2 + r * 0.7), h / 2 - 0.1 + Math.cos(tilt) * (h / 2 + r * 0.75), z ], [ 0, 0, tilt ]) ]), colliders: [ post(0.55, 0.9) ], shine: 1.25 },
    igloo: { build: () => [ part(new THREE.SphereGeometry(2.5, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2), '#e6f2ff'), tube(1.05, 1.05, 1.5, 9, '#f8fcff', [ 2.5, 0.3, 0 ], [ 0, 0, Math.PI / 2 ]), tube(0.78, 0.78, 0.1, 9, '#35538a', [ 3.23, 0.3, 0 ], [ 0, 0, Math.PI / 2 ]) ], colliders: [ sphere(2.45, 0), cuboid(0.75, 0.65, 0.95, [ 2.5, 0.65, 0 ]) ] },
    snowman: { build: () => [ ball(0.8, '#ffffff', [ 0, 0.7, 0 ]), ball(0.56, '#ffffff', [ 0, 1.75, 0 ]), ball(0.4, '#ffffff', [ 0, 2.52, 0 ]), cone(0.09, 0.55, 6, '#ff8a2c', [ 0.6, 2.5, 0 ], [ 0, 0, - Math.PI / 2 ]), ball(0.06, '#2a2030', [ 0.36, 2.66, 0.14 ]), ball(0.06, '#2a2030', [ 0.36, 2.66, - 0.14 ]), tube(0.42, 0.42, 0.18, 9, '#d8432f', [ 0, 2.17, 0 ]), tube(0.5, 0.5, 0.06, 9, '#2a2030', [ 0, 2.85, 0 ]), tube(0.3, 0.32, 0.5, 9, '#2a2030', [ 0, 3.1, 0 ]), ...[ - 1, 1 ].map(s => tube(0.04, 0.06, 1, 5, '#7a4a32', [ 0, 1.95, s * 0.9 ], [ s * 1.1, 0, 0 ])) ], colliders: [ sphere(0.78, 0.72), sphere(0.5, 1.75), sphere(0.4, 2.55) ], mass: 0.25, sound: 'snowHit' },
    snowball: { build: () => [ ball(1.3, '#ffffff', [ 0, 1.3, 0 ]), rock(0.45, '#d9ecff', [ 0.75, 1.9, 0.5 ]), rock(0.4, '#d9ecff', [ - 0.8, 0.9, - 0.6 ]) ], colliders: [ sphere(1.3) ], mass: 0.35, sound: 'snowHit' },
    penguin: { build: () => [ ball(0.5, '#25304a', [ 0, 0.68, 0 ], [ 0, 0, 0 ], [ 0.9, 1.35, 0.95 ]), ball(0.42, '#ffffff', [ 0.13, 0.6, 0 ], [ 0, 0, 0 ], [ 0.85, 1.25, 0.85 ]), ball(0.33, '#25304a', [ 0, 1.45, 0 ]), cone(0.1, 0.32, 5, '#ff9a2c', [ 0.4, 1.42, 0 ], [ 0, 0, - Math.PI / 2 ]), ball(0.06, '#ffffff', [ 0.27, 1.55, 0.13 ]), ball(0.06, '#ffffff', [ 0.27, 1.55, - 0.13 ]), box(0.4, 0.1, 0.26, '#ff9a2c', [ 0.12, 0.05, 0.2 ]), box(0.4, 0.1, 0.26, '#ff9a2c', [ 0.12, 0.05, - 0.2 ]), ...[ - 1, 1 ].map(s => box(0.24, 0.75, 0.08, '#1c2438', [ 0, 0.8, s * 0.5 ], [ - s * 0.3, 0, 0 ])) ], colliders: [ post(0.42, 0.85) ], mass: 0.07, sound: 'squeak' },
    present: { build: () => [ box(1, 0.85, 1, '#d8432f', [ 0, 0.43, 0 ]), box(1.03, 0.87, 0.2, '#ffd84a', [ 0, 0.43, 0 ]), box(0.2, 0.87, 1.03, '#ffd84a', [ 0, 0.43, 0 ]), rock(0.17, '#ffd84a', [ 0.14, 0.96, 0.1 ]), rock(0.17, '#ffd84a', [ - 0.14, 0.96, - 0.1 ]) ], colliders: [ cuboid(0.5, 0.43, 0.5) ], mass: 0.1, sound: 'hitDefault' },
    lamp: { build: () => [ tube(0.07, 0.11, 2.7, 6, '#35405e', [ 0, 1.35, 0 ]), box(0.5, 0.08, 0.5, '#35405e', [ 0, 2.72, 0 ]), cone(0.45, 0.35, 4, '#f4faff', [ 0, 3.4, 0 ], [ 0, Math.PI / 4, 0 ]) ], glow: [ [ 0.23, 3, '#ffd27a' ] ], colliders: [ post(0.14, 1.5) ] },
    iceArch: { build: () => [ - 1, 1 ].flatMap(s => [ tube(0.9, 1.2, 4.4, 6, '#a8dcf8', [ 0, 2.2, s * 6 ]), rock(1.3, '#f4faff', [ 0, 0.5, s * 6 ]) ]).concat([ - 2, - 1, 0, 1, 2 ].map(i => box(1.5, 1.3, 2.6, i % 2 ? '#c8ecff' : '#8fd0f4', [ 0, 5.4 - i * i * 0.28, i * 2.55 ], [ i * 0.2, 0, 0 ]))), colliders: [ cuboid(0.9, 2.2, 0.9, [ 0, 2.2, 6 ]), cuboid(0.9, 2.2, 0.9, [ 0, 2.2, - 6 ]) ] },

    // Play
    ramp: { build: () => [ part(wedge(), '#e8542f'), ...[ - 1.2, 0, 1.2 ].map(z => box(3.6, 0.06, 0.35, '#fff1d8', [ 0.2, 0.98, z ], [ 0, 0, Math.atan2(1.7, 5) ])) ], colliders: [ { shape: 'hull', points: slope } ] },
    boost: { build: () => [ box(4, 0.1, 3.4, '#35235c', [ 0, 0.05, 0 ]), ...[ - 1.1, 0.1, 1.3 ].flatMap(x => [ - 1, 1 ].map(s => box(1.5, 0.06, 0.4, '#4affd4', [ x - 0.3, 0.12, s * 0.52 ], [ 0, s * 0.75, 0 ]))) ], trigger: 'boost', radius: 2.2, flat: true, shine: 1.3 },
    bounce: { build: () => [ tube(1.7, 1.9, 0.35, 14, '#5b3a8c', [ 0, 0.17, 0 ]), tube(1.45, 1.45, 0.2, 14, '#ff4f9a', [ 0, 0.42, 0 ]), tube(0.6, 0.6, 0.22, 14, '#ffe14a', [ 0, 0.43, 0 ]) ], trigger: 'bounce', radius: 1.8, shine: 1.15 },
    coin: { build: () => [ tube(0.55, 0.55, 0.14, 14, '#ffc62c', [ 0, 0, 0 ], [ Math.PI / 2, 0, 0 ]), tube(0.36, 0.36, 0.18, 14, '#fff0a0', [ 0, 0, 0 ], [ Math.PI / 2, 0, 0 ]) ], trigger: 'coin', radius: 1.7, lift: 1.1, step: 1.3, shine: 1.5 },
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

export const buildProp = (name) => mergeGeometries(props[name].build())
