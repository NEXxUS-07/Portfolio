import * as THREE from 'three/webgpu'
import { ball, box, part, props, tube } from '../World/Props.js'
import { crown, fronds, wildRock } from '../World/Wild.js'
import { bark, cloud, loft, orb } from './skins.js'

// What grows and stands in the Safari, in the style of jungle.js: on y = 0, forward is +x, colours in the vertices
const cone = (r, h, sides, ...rest) => part(new THREE.ConeGeometry(r, h, sides), ...rest)
const hull = (...points) => ({ shape: 'hull', points: points.flat() })
const post = (radius, half) => ({ shape: 'cylinder', size: [ half, radius ], position: [ 0, half, 0 ] })
const cuboid = (x, y, z, position) => ({ shape: 'cuboid', size: [ x, y, z ], position })
const around = (count, make) => Array.from({ length: count }, (_, i) => make(i / count * Math.PI * 2, i))
const RED = { dark: '#5e4438', light: '#b48b70', green: '#87804a' }
const stone = (radius, at, scale, options) => wildRock(radius, at, scale, { ...RED, moss: 0.06, ...options })
const UMBRELLA = [ '#6f7c2c', '#8c9236', '#5b6e2a', '#a39a3c' ], BUSH = [ '#64782c', '#7f8c38', '#526a28' ], STRAW = '#cfae6c', WOOD = '#7b4e33', CLOTH = '#66703f', DARK = '#3a3a2c'
const ACACIA = bark('#4a2b1e', '#8f5a3b'), BAOBAB = bark('#6d4a3a', '#b98a6a'), GREY = bark('#6a5c50', '#a99684'), PALM = bark('#5f4a38', '#a08464'), GREEN = bark('#4e6a34', '#7d9450')

// Stem, then arms that part once more and carry a flat roof of leaves
const ARMS = around(6, (a, i) => ({ a: a + i % 2 * 0.35, far: 2.5 + i % 3 * 0.55, y: 4.7 + i % 2 * 0.4 }))
const clay = (colour, p, n) => colour.set('#94593c').multiplyScalar(0.72 + cloud(p.x * 5, p.y * 4, p.z * 5) * 0.5 + n.y * 0.08)

export const savanna = {
    acacia: {
        leaves: () => crown([ [ 0, 5.75, 0, 1.75 ], ...ARMS.map(({ a, far, y }, i) => [ Math.cos(a) * far, y + 0.55, Math.sin(a) * far, 1.35 + i % 2 * 0.25 ]) ], { cards: 17, size: 0.72, colours: UMBRELLA, flat: 0.24, sway: 0.2, seed: 71 }),
        build: () => [
            loft([ [ 0, - 0.3, 0, 0.5 ], [ 0.03, 0.4, 0, 0.34 ], [ 0.18, 1.6, 0.06, 0.27 ], [ 0.08, 2.7, 0, 0.24 ] ], ACACIA, { sides: 8, steps: 2, flare: (a, t) => Math.max(0, Math.cos(a * 4)) * Math.max(0, 1 - t * 5) * 0.6 }),
            ...ARMS.map(({ a, far, y }, i) => loft([ [ 0.1, 2.1 + i % 3 * 0.2, 0, 0.17 ], [ Math.cos(a) * far * 0.32, 3.1, Math.sin(a) * far * 0.32, 0.12 ], [ Math.cos(a + 0.12) * far * 0.68, 3.95, Math.sin(a + 0.12) * far * 0.68, 0.075 ], [ Math.cos(a) * far, y + 0.3, Math.sin(a) * far, 0.03 ] ], ACACIA, { sides: 5, steps: 1 }))
        ], colliders: [ post(0.36, 1.6) ]
    },
    // A trunk like a tower, with a few arms on top
    baobab: {
        leaves: () => crown(around(9, (a, i) => [ Math.cos(a) * (2.9 + i % 2 * 1.3), 9.3 + i % 3 * 0.7, Math.sin(a) * (2.9 + i % 2 * 1.3), 1.05 + i % 2 * 0.2 ]), { cards: 13, size: 0.6, colours: UMBRELLA, flat: 0.5, seed: 77 }),
        build: () => [
            loft([ [ 0, - 0.4, 0, 2.3 ], [ 0, 0.8, 0, 1.85 ], [ 0.08, 3, 0, 1.75 ], [ 0, 5.2, 0.05, 1.45 ], [ 0, 6.7, 0, 1 ], [ 0, 7.5, 0, 0.5 ] ], BAOBAB, { sides: 18, steps: 2, flare: (a, t) => Math.cos(a * 7) * 0.05 + Math.max(0, Math.cos(a * 5 + 1)) * Math.max(0, 1 - t * 5) * 0.35 }),
            ...around(9, (a, i) => { const far = 2.9 + i % 2 * 1.3; return loft([ [ Math.cos(a) * 0.45, 6 + i % 2 * 0.5, Math.sin(a) * 0.45, 0.42 ], [ Math.cos(a) * far * 0.5, 7.5 + i % 3 * 0.3, Math.sin(a) * far * 0.5, 0.24 ], [ Math.cos(a + 0.1) * far, 9 + i % 3 * 0.6, Math.sin(a + 0.1) * far, 0.06 ] ], BAOBAB, { sides: 7, steps: 2 }) })
        ], colliders: [ post(1.85, 3.4) ]
    },
    // Fan palm that parts in two
    doum: {
        leaves: () => fronds([ [ 0.9, 5.3, 0.1 ], [ - 0.8, 4.7, - 0.2 ] ].flatMap(([ x, y, z ], k) => around(9, (a, i) => ({ x, y, z, angle: a + k, length: 1.55 + i % 3 * 0.2, width: 1.1, rise: 1.15 - i % 3 * 0.4, hang: 1.5, colour: i % 2 ? '#6f8238' : '#8a9444' }))), 'palm', { steps: 3 }),
        build: () => [ loft([ [ 0, - 0.2, 0, 0.3 ], [ 0, 0.9, 0, 0.2 ], [ 0.05, 2, 0, 0.19 ] ], PALM, { sides: 7, steps: 2 }), loft([ [ 0.02, 1.8, 0, 0.17 ], [ 0.45, 3.2, 0.05, 0.14 ], [ 0.9, 5.3, 0.1, 0.12 ] ], PALM, { sides: 6, steps: 2 }), loft([ [ 0, 1.8, 0, 0.17 ], [ - 0.42, 3, - 0.1, 0.14 ], [ - 0.8, 4.7, - 0.2, 0.12 ] ], PALM, { sides: 6, steps: 2 }), ...[ [ 1.05, 5.05, 0.3 ], [ 0.75, 5, - 0.1 ], [ - 0.95, 4.45, 0 ] ].map(at => ball(0.13, '#9a5a2c', at)) ],
        colliders: [ post(0.28, 1.6) ]
    },
    euphorbia: { build: () => [ loft([ [ 0, - 0.2, 0, 0.27 ], [ 0, 1.6, 0, 0.21 ] ], GREY, { sides: 7, steps: 2 }), ...around(11, (a, i) => { const far = 0.55 + i % 3 * 0.38, top = 3.9 - i % 3 * 0.35; return loft([ [ 0, 1.2 + i % 3 * 0.2, 0, 0.14 ], [ Math.cos(a) * far, 1.95, Math.sin(a) * far, 0.15 ], [ Math.cos(a) * far * 1.12, top, Math.sin(a) * far * 1.12, 0.08 ] ], GREEN, { sides: 5, steps: 2 }) }) ], colliders: [ post(0.3, 1.2) ] },
    deadtree: { build: () => [ loft([ [ 0, - 0.2, 0, 0.36 ], [ 0.1, 1, 0, 0.23 ], [ - 0.05, 2.5, 0.08, 0.15 ], [ 0.3, 4.2, 0, 0.03 ] ], GREY, { sides: 7, steps: 2 }), ...[ [ 1.6, 1.7, 0.4 ], [ 2.1, 1.5, 2.6 ], [ 2.6, 1.2, 4.6 ], [ 1.2, 1.1, 5.6 ] ].map(([ y, l, a ]) => loft([ [ 0, y, 0, 0.11 ], [ Math.cos(a) * l * 0.55, y + l * 0.5, Math.sin(a) * l * 0.55, 0.06 ], [ Math.cos(a + 0.3) * l, y + l * 0.75, Math.sin(a + 0.3) * l, 0.015 ] ], GREY, { sides: 5, steps: 1 })) ], colliders: [ post(0.26, 1.3) ] },
    // Termites
    mound: { build: () => [ loft([ [ 0, - 0.2, 0, 0.85 ], [ 0.05, 0.9, 0, 0.56 ], [ - 0.04, 2, 0.04, 0.32 ], [ 0.02, 2.9, 0, 0.07 ] ], clay, { sides: 9, steps: 3, flare: (a, t) => Math.cos(a * 4 + t * 6) * 0.14 }), loft([ [ 0.6, - 0.1, 0.2, 0.42 ], [ 0.52, 0.8, 0.15, 0.26 ], [ 0.46, 1.5, 0.12, 0.05 ] ], clay, { sides: 7, steps: 2 }), loft([ [ - 0.5, - 0.1, - 0.35, 0.36 ], [ - 0.45, 1.1, - 0.3, 0.05 ] ], clay, { sides: 7, steps: 2 }) ], colliders: [ post(0.6, 0.9) ] },
    thorn: { leaves: () => crown([ [ 0, 0.85, 0, 0.95 ], [ 0.85, 0.6, 0.35, 0.7 ], [ - 0.7, 0.6, - 0.5, 0.75 ] ], { cards: 13, size: 0.62, colours: BUSH, seed: 83, sway: 0.12 }), build: () => around(4, (a) => tube(0.02, 0.05, 1, 4, WOOD, [ Math.cos(a) * 0.25, 0.4, Math.sin(a) * 0.25 ], [ Math.sin(a) * 0.5, 0, - Math.cos(a) * 0.5 ])) },
    // High and golden
    drygrass: { leaves: () => fronds(Array.from({ length: 15 }, (_, i) => ({ x: Math.cos(i * 2.4) * 0.09 * (i % 5), z: Math.sin(i * 2.4) * 0.09 * (i % 5), y: 0, angle: i * 2.1, length: 0.95 + i % 4 * 0.16, width: 0.17, rise: 1.45 - i % 3 * 0.18, hang: 0.85, colour: [ '#d8a745', '#c08f38', '#e6bf62' ][i % 3] })), 'fern', { steps: 2, sway: 0.3 }), build: () => [ ball(0.06, '#a57a34', [ 0, 0, 0 ]) ] },
    reeds: { leaves: () => fronds(Array.from({ length: 13 }, (_, i) => ({ x: Math.cos(i * 2.4) * 0.13 * (i % 5), z: Math.sin(i * 2.4) * 0.13 * (i % 5), y: 0, angle: i * 1.9, length: 1.5 + i % 4 * 0.2, width: 0.2, rise: 1.5 - i % 3 * 0.12, hang: 0.6, colour: i % 2 ? '#7f9a3c' : '#5f8234' })), 'fern', { steps: 2 }), build: () => [ 0, 1, 2 ].map(i => tube(0.045, 0.045, 0.26, 5, '#6b3f22', [ i * 0.2 - 0.2, 1.65 - i * 0.1, i % 2 * 0.2 ])) },
    aloe: { leaves: () => fronds(around(12, (a, i) => ({ y: 0.06, angle: a + i % 2 * 0.2, length: 0.75 + i % 3 * 0.12, width: 0.2, rise: 1.1 - i % 3 * 0.25, hang: 0.5, colour: i % 2 ? '#6f8f5a' : '#8aa06a' })), 'fern', { steps: 2, sway: 0.03 }), build: () => [ tube(0.02, 0.03, 1.1, 4, '#7a5a3a', [ 0, 0.55, 0 ]), cone(0.1, 0.5, 6, '#e0522a', [ 0, 1.3, 0 ]) ] },
    // A hill of round blocks where lions lie
    kopje: { isStone: true, build: () => [ stone(2.3, [ 0, 0.9, 0 ], [ 1.25, 0.95, 1.05 ], { seed: 121, detail: 4, layers: 0.8 }), stone(1.5, [ 2.3, 0.5, 0.6 ], [ 1.1, 0.95, 1 ], { seed: 123, detail: 3 }), stone(1.35, [ - 2, 0.5, - 0.7 ], [ 1.2, 0.85, 1 ], { seed: 125, detail: 3 }), stone(1.25, [ 0.4, 2.75, 0.1 ], [ 1.25, 0.8, 1 ], { seed: 127, detail: 3 }), stone(0.7, [ 0.9, 0.2, - 2.2 ], [ 1.1, 0.9, 1 ], { seed: 129 }) ], colliders: [ { shape: 'ball', size: [ 2.1 ], position: [ 0, 0.8, 0 ] }, { shape: 'ball', size: [ 1.35 ], position: [ 2.3, 0.5, 0.6 ] }, { shape: 'ball', size: [ 1.2 ], position: [ - 2, 0.4, - 0.7 ] } ] },
    boulder: { isStone: true, build: () => [ stone(1.05, [ 0, 0.4, 0 ], [ 1.2, 0.95, 1 ], { seed: 4, detail: 3, layers: 0.8 }), stone(0.62, [ 0.95, 0.12, 0.45 ], [ 1.1, 0.8, 1 ], { seed: 9 }) ], colliders: [ { shape: 'ball', size: [ 1 ], position: [ 0, 0.4, 0 ] } ] },
    stone: { ...props.stone, build: () => [ stone(0.9, [ 0, 0.02, 0 ], [ 1.05, 0.62, 0.95 ], { seed: 6, detail: 3 }), stone(0.2, [ 0.95, 0, 0.5 ], [ 1.2, 0.7, 1 ], { seed: 8, detail: 1 }) ] },
    slab: { ...props.slab, build: () => [ stone(1.42, [ 0, 0.02, 0 ], [ 1.02, 0.42, 1 ], { seed: 24, detail: 3, layers: 1 }), stone(0.3, [ 1.2, 0, 0.9 ], [ 1.1, 0.7, 1 ], { seed: 25, detail: 1 }) ] },
    scree: { ...props.scree, build: () => Array.from({ length: 14 }, (_, i) => { const a = i * 2.39996, far = Math.sqrt(i / 14) * 1.7, r = 0.08 + (i * 0.618 % 1) ** 2 * 0.27; return stone(r, [ Math.cos(a) * far, r * 0.2, Math.sin(a) * far ], [ 1.25, 0.7, 1 ], { seed: 70 + i, detail: 1, turn: i }) }) },
    pebbles: { ...props.pebbles, build: () => [ [ 0, 0, 0.17 ], [ 0.42, 0.2, 0.11 ], [ - 0.3, 0.38, 0.13 ], [ 0.2, - 0.45, 0.09 ], [ - 0.5, - 0.2, 0.08 ] ].map(([ x, z, r ], i) => stone(r, [ x, r * 0.3, z ], [ 1.2, 0.75, 1 ], { seed: 30 + i, detail: 1, turn: i })) },
    bank: { ...props.bank, build: () => props.bank.build().map(piece => paint(piece, '#a0755a')) },
    crest: { ...props.crest, build: () => props.crest.build().map(piece => paint(piece, '#a87c5e')) },
    tumble: { build: () => around(9, (a, i) => part(new THREE.TorusGeometry(0.4, 0.014, 3, 9), i % 2 ? '#a5793f' : '#8a6233', [ 0, 0.4, 0 ], [ a, a * 1.7, i ])) },
    // Camps: tents of green cloth, a tower to look out, and huts of the people here
    tent: { build: () => [ ...[ - 1, 1 ].map(s => box(3.4, 0.07, 2.25, CLOTH, [ 0, 2.45, s * 1 ], [ s * 0.5, 0, 0 ])), ...[ - 1, 1 ].map(s => box(3, 1.75, 0.06, '#5a6338', [ 0, 0.95, s * 1.6 ])), box(0.06, 1.75, 3.2, '#525b33', [ - 1.5, 0.95, 0 ]), ...[ - 1, 1 ].map(s => box(0.06, 1.75, 1, '#5a6338', [ 1.5, 0.95, s * 1.1 ])), box(3, 0.1, 3.2, '#8a6242', [ 0, 0.1, 0 ]), box(1.6, 0.35, 0.8, '#d9c7a0', [ - 0.5, 0.35, - 0.9 ]), box(0.4, 0.14, 0.7, '#f3ead6', [ - 1.05, 0.56, - 0.9 ]), ...[ [ 1.7, 1.75 ], [ 1.7, - 1.75 ], [ - 1.6, 1.75 ], [ - 1.6, - 1.75 ] ].map(([ x, z ]) => tube(0.05, 0.06, 2.1, 5, WOOD, [ x, 1, z ])), box(0.24, 0.32, 0.24, '#ffc56b', [ 1.2, 1.9, 0 ]), cone(0.18, 0.12, 4, DARK, [ 1.2, 2.12, 0 ]) ], colliders: [ cuboid(1.6, 1.2, 1.7, [ 0, 1.2, 0 ]) ] },
    tower: { build: () => [ ...[ - 1, 1 ].flatMap(x => [ - 1, 1 ].map(z => tube(0.11, 0.16, 7.4, 6, WOOD, [ x * 1.25, 3.5, z * 1.25 ], [ - z * 0.05, 0, x * 0.05 ]))), ...[ 1.4, 3.2 ].flatMap(y => [ - 1, 1 ].flatMap(s => [ box(0.09, 0.09, 3.2, '#8f5f40', [ s * 1.32, y, 0 ], [ s * 0.55, 0, 0 ]), box(3.2, 0.09, 0.09, '#8f5f40', [ 0, y, s * 1.32 ], [ 0, 0, s * 0.55 ]) ])), box(3.3, 0.16, 3.3, '#93613f', [ 0, 4.7, 0 ]), ...[ - 1, 1 ].flatMap(s => [ 5.1, 5.55 ].flatMap(y => [ box(3.3, 0.08, 0.08, '#8f5f40', [ 0, y, s * 1.55 ]), box(0.08, 0.08, 3.3, '#8f5f40', [ s * 1.55, y, 0 ]) ])), cone(2.7, 1.3, 4, STRAW, [ 0, 7.6, 0 ], [ 0, Math.PI / 4, 0 ]), cone(2.2, 1.1, 4, '#b98a3c', [ 0, 8, 0 ], [ 0, Math.PI / 4, 0 ]), ...[ 0, 1, 2, 3, 4, 5, 6, 7, 8 ].map(i => box(0.08, 0.07, 0.8, '#a5714a', [ 1.75 - i * 0.03, 0.4 + i * 0.5, 0 ])), tube(0.04, 0.04, 2.2, 5, DARK, [ 1.3, 9, 1.3 ]), box(0.9, 0.55, 0.04, '#ff6a26', [ 0.85, 9.75, 1.3 ]) ], colliders: [ cuboid(1.5, 2.4, 1.5, [ 0, 2.4, 0 ]) ] },
    boma: { build: () => [ tube(1.7, 1.8, 1.7, 14, '#a9633c', [ 0, 0.8, 0 ]), ...around(14, (a) => tube(0.05, 0.06, 1.75, 4, WOOD, [ Math.cos(a) * 1.78, 0.82, Math.sin(a) * 1.78 ])), cone(2.7, 1.7, 14, STRAW, [ 0, 2.4, 0 ]), cone(1.9, 1.35, 12, '#c08f3c', [ 0, 2.85, 0 ]), cone(0.8, 0.8, 8, '#a5772e', [ 0, 3.4, 0 ]), box(0.14, 1.3, 0.85, '#2e1c14', [ 1.72, 0.65, 0 ]), ...[ - 1, 1 ].map(s => box(0.16, 0.24, 0.5, '#f0e2c4', [ 1.66, 0.95, s * 0.8 ], [ 0, - s * 0.45, 0 ])) ], colliders: [ post(1.8, 1.2) ] },
    // Chairs, a table with a lantern and a pot, and the cool box
    table: { build: () => [ box(0.75, 0.06, 1.5, '#a9744a', [ 0, 0.72, 0 ]), box(0.78, 0.02, 0.5, '#b8432e', [ 0, 0.76, 0.1 ]), ...[ - 1, 1 ].flatMap(s => [ box(0.05, 0.95, 0.05, WOOD, [ 0, 0.36, s * 0.6 ], [ 0, 0, 0.65 ]), box(0.05, 0.95, 0.05, WOOD, [ 0, 0.36, s * 0.6 ], [ 0, 0, - 0.65 ]) ]), tube(0.09, 0.1, 0.2, 8, '#ffcf72', [ 0, 0.9, 0.15 ]), tube(0.11, 0.11, 0.05, 8, DARK, [ 0, 1.02, 0.15 ]), tube(0.07, 0.1, 0.24, 8, '#aab0b4', [ 0.05, 0.9, - 0.3 ]), ...[ [ - 1, - 0.5, 0.2 ], [ - 1, 0.7, - 0.2 ], [ 1.05, 0.1, Math.PI ] ].flatMap(([ x, z, turn ]) => [ box(0.55, 0.05, 0.55, CLOTH, [ 0, 0.45, 0 ]), box(0.05, 0.62, 0.55, CLOTH, [ - 0.3, 0.8, 0 ], [ 0, 0, 0.18 ]), ...[ - 1, 1 ].flatMap(s => [ box(0.6, 0.05, 0.06, WOOD, [ 0, 0.68, s * 0.3 ]), box(0.05, 0.7, 0.05, WOOD, [ 0, 0.33, s * 0.28 ], [ 0, 0, 0.6 ]), box(0.05, 0.7, 0.05, WOOD, [ 0, 0.33, s * 0.28 ], [ 0, 0, - 0.6 ]) ]) ].map(piece => piece.rotateY(turn).translate(x, 0, z))), box(0.5, 0.42, 0.8, '#767a4c', [ 0.1, 0.2, 1.5 ]), box(0.52, 0.08, 0.82, '#8f9360', [ 0.1, 0.44, 1.5 ]) ], colliders: [ cuboid(0.5, 0.4, 0.8, [ 0, 0.4, 0 ]) ] },
    pots: { build: () => [ [ 0, 0, 0.34, '#a5532e' ], [ 0.6, 0.3, 0.25, '#8a4022' ], [ - 0.4, 0.55, 0.22, '#c07a48' ] ].flatMap(([ x, z, r, colour ]) => [ orb(r, (c, p) => c.set(Math.abs(p.y - r) < r * 0.16 ? '#2e1a12' : colour), [ x, r * 0.95, z ], [ 1, 1, 1 ], { detail: 2 }), tube(r * 0.5, r * 0.42, r * 0.4, 9, colour, [ x, r * 2, z ]) ]).concat(tube(0.03, 0.03, 2, 4, WOOD, [ - 0.8, 0.95, - 0.3 ], [ 0, 0, 0.12 ]), cone(0.07, 0.3, 4, '#aeb2b4', [ - 0.92, 2.05, - 0.3 ], [ 0, 0, 0.12 ])) }
}

// Another colour, the light of the shape stays
function paint(piece, value)
{
    const { color } = piece.attributes, to = new THREE.Color(value)
    for(let i = 0; i < color.count; i++)
        color.setXYZ(i, to.r, to.g, to.b)
    return piece
}
