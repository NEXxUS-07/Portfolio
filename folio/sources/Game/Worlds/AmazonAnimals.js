import * as THREE from 'three/webgpu'
import { cloud, coat, loft, orb, plain, sheet } from './skins.js'
import { clamp } from '../utilities/maths.js'
import data from '../../data/amazon.json'

const FAR = 85
const DARK = '#17130f', NONE = [ 0, 0, 0, 0 ]
const pair = (make) => [ - 1, 1 ].flatMap(make)
const eye = (x, y, z, r, colour = DARK, joint = NONE) => pair(s => [ orb(r, plain(colour), [ x, y, s * z ], [ 1, 1, 0.7 ], { joint }), orb(r * 0.55, plain(DARK), [ x + r * 0.55, y + r * 0.1, s * (z + r * 0.35) ], [ 1, 1, 1 ], { detail: 0, joint }) ])
const skin = (rings, paint, options) => loft(rings, paint, { joint: NONE, ...options })
const lump = (r, paint, at, scale, options) => orb(r, paint, at, scale, { joint: NONE, ...options })

// Hip or shoulder, knee and paw. Two are up while the others are down
const legs = (front, back, z, height, r, paint, foot) => [ [ front, z, 1, 0.05 ], [ front, - z, - 1, 0.05 ], [ back, z, - 1, - 0.1 ], [ back, - z, 1, - 0.1 ] ].map(([ x, side, way, knee ]) => skin([ [ x, height, side * 0.8, r * 1.7, r * 1.25 ], [ x + knee * 0.8, height * 0.55, side, r * 1.05 ], [ x + knee * 0.2, height * 0.22, side, r * 0.72 ], [ x + 0.02, 0.05, side, r * 0.8 ], [ x + foot, 0.04, side, r * 0.5, r * 0.9 ] ], paint, { sides: 7, steps: 2, joint: [ 0, 0, 0, way * 0.35 ] }))

// Dark spots in rows, each one a corner of the skin, bigger along the back
const SIDES = 26
const rosettes = (p, n, along, corner) =>
{
    const ring = Math.floor(corner / SIDES), k = corner % SIDES, row = Math.floor(ring / 2)
    return n.y < - 0.6 || ring % 2 || (k + row % 2 * 2) % 4 > (n.y > 0.75 ? 1 : 0) ? 0 : 0.96
}
const bands = (count, share) => (p, n, along) => (along * count % 1) < share ? 1 : 0
const RED = '#b3221c', BLUE = '#1f4fa8', GOLD = '#d79a24'

// Arm of the wing, middle and tip: the tip moves the most
const wing = (s, root, middle, tip, paint) => sheet([ [ root[0], root[1], s * 0.05 ], [ root[0] - root[2], root[1], s * 0.05 ], [ middle[0], root[1] + 0.02, s * middle[1] ], [ middle[0] - middle[2], root[1], s * middle[1] ], [ tip[0], root[1], s * tip[1] ] ], [ [ 0, 1, 2 ], [ 1, 3, 2 ], [ 2, 3, 4 ] ], paint, [ NONE, NONE, [ 0, 0, 0, 0.45 ], [ 0, 0, 0, 0.45 ], [ 0, 0, 0, 1.05 ] ])
// Colours across the wing: from the body to the tip
const feathers = (...colours) =>
{
    const list = colours.map(colour => new THREE.Color(colour))
    return (colour, p) => { const k = clamp(Math.abs(p.z) / 0.72, 0, 0.999) * (list.length - 1), i = Math.floor(k); colour.copy(list[i]).lerp(list[i + 1], k - i) }
}

// Forward is +x, the feet at 0
const MODELS = {
    macaw: () => [ skin([ [ - 0.24, 0.02, 0, 0.05 ], [ - 0.08, 0.04, 0, 0.1 ], [ 0.1, 0.07, 0, 0.105 ], [ 0.21, 0.12, 0, 0.075 ], [ 0.29, 0.13, 0, 0.06 ] ], coat(RED, '#c23a2a', { rough: 0.2 })), lump(0.05, plain('#e9ddc8'), [ 0.29, 0.125, 0 ], [ 0.7, 0.8, 1.15 ]), skin([ [ 0.32, 0.15, 0, 0.035 ], [ 0.38, 0.13, 0, 0.026 ], [ 0.39, 0.08, 0, 0.008 ] ], plain('#d9ceb4'), { sides: 5 }), ...eye(0.3, 0.15, 0.052, 0.012, '#e8d9a0'),
        skin([ [ - 0.2, 0.03, 0, 0.03, 0.055 ], [ - 0.5, 0, 0, 0.012, 0.045 ], [ - 0.82, - 0.03, 0, 0.004, 0.012 ] ], coat(RED, BLUE), { sides: 6, steps: 2 }), ...pair(s => wing(s, [ 0.14, 0.09, 0.24 ], [ 0.12, 0.34, 0.22 ], [ - 0.16, 0.72 ], feathers(RED, GOLD, BLUE, '#163a80'))) ],
    // Blue morpho: the light on the wing, a dark edge
    butterfly: () => [ skin([ [ - 0.09, 0, 0, 0.008 ], [ 0, 0, 0, 0.014 ], [ 0.07, 0, 0, 0.01 ] ], plain('#2a211b'), { sides: 5, steps: 1 }), ...pair(s => [ sheet([ [ 0.03, 0, 0 ], [ - 0.02, 0, 0 ], [ 0.13, 0, s * 0.2 ], [ 0.02, 0, s * 0.22 ] ], [ [ 0, 1, 2 ], [ 1, 3, 2 ] ], feathers('#2f8fd6', '#1f78c8', '#14171f'), [ NONE, NONE, [ 0, 0, 0, 0.9 ], [ 0, 0, 0, 0.9 ] ]), sheet([ [ 0.01, 0, 0 ], [ - 0.05, 0, 0 ], [ 0.01, 0, s * 0.2 ], [ - 0.11, 0, s * 0.14 ] ], [ [ 0, 1, 2 ], [ 1, 3, 2 ] ], feathers('#3aa0dd', '#2a6fc0', '#1a2434'), [ NONE, NONE, [ 0, 0, 0, 0.8 ], [ 0, 0, 0, 0.6 ] ]) ]) ],
    toucan: () => [ skin([ [ - 0.1, 0.02, 0, 0.07 ], [ - 0.03, 0.14, 0, 0.13 ], [ 0.02, 0.28, 0, 0.125 ], [ 0.05, 0.4, 0, 0.09 ], [ 0.09, 0.45, 0, 0.07 ] ], plain('#17161a', 0.25), { sides: 9 }), lump(0.095, coat('#efe6cf', '#e8c86a'), [ 0.095, 0.34, 0 ], [ 0.75, 1.15, 0.95 ]), lump(0.03, plain('#2f7fb8'), [ 0.105, 0.455, 0.05 ], [ 1, 1, 0.6 ]), lump(0.03, plain('#2f7fb8'), [ 0.105, 0.455, - 0.05 ], [ 1, 1, 0.6 ]), ...eye(0.112, 0.458, 0.062, 0.012),
        skin([ [ 0.12, 0.45, 0, 0.062, 0.04 ], [ 0.27, 0.455, 0, 0.058, 0.034 ], [ 0.4, 0.42, 0, 0.038, 0.024 ], [ 0.46, 0.37, 0, 0.012 ] ], coat('#e07a1c', '#d8551c', { spot: '#1a120e', mark: (p, n, along) => along > 0.86 || along < 0.05 ? 1 : 0 }), { sides: 8 }), skin([ [ - 0.09, 0.06, 0, 0.03, 0.05 ], [ - 0.2, - 0.1, 0, 0.012, 0.055 ], [ - 0.27, - 0.24, 0, 0.006, 0.045 ] ], plain('#121114'), { sides: 6 }), ...pair(s => [ skin([ [ 0.02, 0.33, s * 0.1, 0.06, 0.025 ], [ - 0.06, 0.18, s * 0.125, 0.07, 0.022 ], [ - 0.14, 0.02, s * 0.08, 0.02, 0.01 ] ], plain('#1c1b22', 0.3), { sides: 6 }), skin([ [ 0, 0.05, s * 0.05, 0.014 ], [ 0.03, 0, s * 0.05, 0.012 ], [ 0.09, 0, s * 0.055, 0.007 ] ], plain('#4a6a80'), { sides: 4, steps: 1 }) ]) ],
    jaguar: () => { const fur = coat('#b9803a', '#e9dcc0', { spot: '#21160f', mark: rosettes, fine: 14 }), limb = coat('#b9803a', '#d9bd8c', { spot: '#21160f', mark: (p) => cloud(p.x * 16, p.y * 16, p.z * 16) > 0.66 ? 0.9 : 0 }); return [
        skin([ [ - 0.66, 0.74, 0, 0.13, 0.11 ], [ - 0.5, 0.74, 0, 0.23, 0.19 ], [ - 0.2, 0.7, 0, 0.23, 0.2 ], [ 0.12, 0.69, 0, 0.245, 0.21 ], [ 0.42, 0.74, 0, 0.25, 0.2 ], [ 0.64, 0.84, 0, 0.18, 0.15 ], [ 0.8, 0.92, 0, 0.155, 0.145 ] ], fur, { sides: SIDES, steps: 8 }),
        lump(0.175, limb, [ 0.86, 0.94, 0 ], [ 1.05, 0.92, 0.95 ], { detail: 3 }), skin([ [ 0.93, 0.91, 0, 0.1, 0.09 ], [ 1.05, 0.88, 0, 0.075, 0.075 ], [ 1.1, 0.87, 0, 0.05, 0.05 ] ], coat('#c99a58', '#f1e8d4'), { sides: 9 }), lump(0.028, plain('#3a221c'), [ 1.125, 0.9, 0 ], [ 0.8, 0.8, 1.3 ]), ...eye(0.985, 0.985, 0.078, 0.022, '#c9b23a'),
        ...pair(s => [ lump(0.055, plain('#2a1c13'), [ 0.79, 1.085, s * 0.105 ], [ 0.6, 1, 1 ]), lump(0.036, plain('#c9a987'), [ 0.812, 1.085, s * 0.105 ], [ 0.6, 1, 1 ]) ]), ...legs(0.44, - 0.5, 0.15, 0.68, 0.078, limb, 0.1),
        skin([ [ - 0.7, 0.76, 0, 0.055 ], [ - 0.95, 0.56, 0, 0.042 ], [ - 1.2, 0.36, 0, 0.038 ], [ - 1.42, 0.42, 0, 0.036 ], [ - 1.52, 0.55, 0, 0.026 ] ], coat('#b9803a', '#d9bd8c', { spot: '#21160f', mark: bands(9, 0.42) }), { sides: 7, steps: 6 }) ] },
    capybara: () => { const fur = coat('#7a5230', '#a07a4e', { rough: 0.3, fine: 22 }); return [
        skin([ [ - 0.56, 0.5, 0, 0.12 ], [ - 0.44, 0.52, 0, 0.27, 0.24 ], [ - 0.1, 0.53, 0, 0.32, 0.29 ], [ 0.24, 0.55, 0, 0.29, 0.25 ], [ 0.46, 0.66, 0, 0.21, 0.18 ], [ 0.62, 0.75, 0, 0.175, 0.145 ], [ 0.8, 0.73, 0, 0.15, 0.125 ], [ 0.9, 0.71, 0, 0.125, 0.11 ] ], fur, { sides: 13, steps: 4 }),
        lump(0.09, plain('#4a3222'), [ 0.9, 0.74, 0 ], [ 0.45, 0.75, 1.05 ]), ...eye(0.63, 0.86, 0.125, 0.022), ...pair(s => [ lump(0.045, plain('#4f3826'), [ 0.47, 0.88, s * 0.12 ], [ 0.6, 1, 0.8 ]), lump(0.012, plain(DARK), [ 0.945, 0.79, s * 0.04 ], undefined, { detail: 0 }) ]), ...legs(0.32, - 0.34, 0.16, 0.42, 0.07, coat('#5f4228', '#6b4c30', { rough: 0.25 }), 0.08) ] },
    // Hangs from its hands, the tail curls
    monkey: () => { const fur = coat('#5a3f2a', '#8a6a48', { rough: 0.3, fine: 24 }), dark = plain('#3f2c1f', 0.25); return [
        skin([ [ 0, - 0.98, 0, 0.09 ], [ - 0.02, - 0.84, 0, 0.15, 0.14 ], [ 0, - 0.66, 0, 0.15, 0.15 ], [ 0.01, - 0.52, 0, 0.09 ] ], fur, { sides: 11, steps: 4 }), lump(0.145, fur, [ 0.02, - 0.41, 0 ], [ 0.95, 1, 0.95 ], { detail: 2 }), lump(0.1, plain('#c79c78', 0.06), [ 0.105, - 0.42, 0 ], [ 0.7, 0.9, 0.9 ], { detail: 2 }), lump(0.055, plain('#b98a68', 0.05), [ 0.145, - 0.47, 0 ], [ 0.8, 0.65, 1 ]), ...eye(0.148, - 0.405, 0.042, 0.018), ...pair(s => lump(0.045, plain('#c79c78'), [ 0, - 0.4, s * 0.14 ], [ 0.5, 1, 0.7 ])),
        skin([ [ 0, - 0.58, 0.13, 0.05 ], [ 0.02, - 0.36, 0.19, 0.036 ], [ 0.01, - 0.12, 0.15, 0.03 ], [ 0, 0.02, 0.12, 0.034 ] ], dark, { sides: 7 }), skin([ [ 0, - 0.6, - 0.13, 0.05 ], [ 0.1, - 0.74, - 0.24, 0.036 ], [ 0.24, - 0.72, - 0.26, 0.028 ], [ 0.3, - 0.68, - 0.26, 0.03 ] ], dark, { sides: 7, joint: [ 0, 0, 0, 0.5 ] }),
        ...pair(s => skin([ [ 0, - 0.94, s * 0.08, 0.06 ], [ 0.16, - 0.96, s * 0.14, 0.045 ], [ 0.12, - 1.14, s * 0.13, 0.032 ], [ 0.22, - 1.18, s * 0.13, 0.026 ] ], dark, { sides: 7 })), skin([ [ - 0.05, - 0.94, 0, 0.034 ], [ - 0.22, - 1.02, 0, 0.028 ], [ - 0.34, - 0.86, 0, 0.026 ], [ - 0.3, - 0.66, 0, 0.022 ], [ - 0.2, - 0.68, 0, 0.018 ], [ - 0.22, - 0.77, 0, 0.012 ] ], dark, { sides: 6 }) ] },
    sloth: () => { const fur = coat('#8a7a5e', '#a5977a', { spot: '#6d7a4a', mark: (p) => cloud(p.x * 5 + 3, p.y * 5, p.z * 5) * 0.7 - 0.2, rough: 0.35, fine: 26 }); return [
        skin([ [ 0.04, - 0.38, 0, 0.14 ], [ 0, - 0.2, 0, 0.24, 0.24 ], [ - 0.01, 0.08, 0, 0.22, 0.24 ], [ - 0.02, 0.26, 0, 0.14, 0.16 ] ], fur, { sides: 12, steps: 5 }), lump(0.155, fur, [ - 0.06, 0.4, 0 ], [ 1, 0.95, 1.02 ], { detail: 2 }), lump(0.115, plain('#d9c9a4', 0.08), [ - 0.152, 0.395, 0 ], [ 0.65, 0.9, 1.05 ], { detail: 2 }), lump(0.03, plain('#2b1f19'), [ - 0.228, 0.375, 0 ], [ 0.7, 0.75, 1.1 ]), ...pair(s => [ skin([ [ - 0.216, 0.425, s * 0.045, 0.018 ], [ - 0.178, 0.4, s * 0.105, 0.015 ] ], plain('#4b3828'), { sides: 5 }), lump(0.014, plain(DARK), [ - 0.234, 0.425, s * 0.048 ], undefined, { detail: 0 }) ]),
        ...pair(s => [ skin([ [ - 0.02, 0.18, s * 0.18, 0.075 ], [ 0.1, 0.3, s * 0.27, 0.058 ], [ 0.34, 0.42, s * 0.2, 0.05 ], [ 0.46, 0.45, s * 0.1, 0.03 ] ], fur, { sides: 8 }), skin([ [ 0.02, - 0.3, s * 0.15, 0.085 ], [ 0.14, - 0.36, s * 0.26, 0.062 ], [ 0.36, - 0.28, s * 0.19, 0.05 ], [ 0.46, - 0.25, s * 0.1, 0.03 ] ], fur, { sides: 8 }), ...[ 0.44, - 0.26 ].map(y => skin([ [ 0.44, y, s * 0.11, 0.014 ], [ 0.5, y + 0.02, s * 0.04, 0.01 ], [ 0.5, y, - s * 0.02, 0.003 ] ], plain('#d8cba8'), { sides: 4 })) ]) ] },
    caiman: () => { const hide = coat('#3d4229', '#b3a673', { spot: '#22251a', mark: (p) => (Math.sin(p.x * 13) > 0.55 && p.y > 0 ? 0.55 : 0) + (cloud(p.x * 18, p.y * 18, p.z * 18) > 0.68 ? 0.4 : 0), rough: 0.3, fine: 18 }); return [
        skin([ [ - 2.15, 0.1, 0, 0.02 ], [ - 1.7, 0.08, 0, 0.08, 0.05 ], [ - 1.1, 0.06, 0, 0.13, 0.12 ], [ - 0.65, 0.07, 0, 0.17, 0.24 ], [ - 0.1, 0.08, 0, 0.19, 0.3 ], [ 0.38, 0.09, 0, 0.16, 0.22 ], [ 0.66, 0.1, 0, 0.13, 0.18 ] ], hide, { sides: 14, steps: 6 }),
        skin([ [ 0.56, 0.02, 0, 0.055, 0.17 ], [ 0.9, 0, 0, 0.04, 0.14 ], [ 1.3, 0, 0, 0.03, 0.09 ], [ 1.46, 0.01, 0, 0.015, 0.05 ] ], coat('#5a5a3a', '#c2b684'), { sides: 9 }), skin([ [ 0.52, 0.15, 0, 0.11, 0.18 ], [ 0.78, 0.16, 0, 0.085, 0.15 ], [ 1.1, 0.12, 0, 0.05, 0.11 ], [ 1.38, 0.11, 0, 0.048, 0.09 ], [ 1.48, 0.1, 0, 0.02, 0.05 ] ], hide, { sides: 10, joint: [ 0, 0.2, 0, 0 ] }),
        ...pair(s => [ lump(0.05, hide, [ 0.7, 0.25, s * 0.1 ], [ 1.3, 0.9, 1 ], { joint: [ 0, 0.2, 0, 0 ] }), lump(0.026, plain('#b99a2c'), [ 0.725, 0.262, s * 0.128 ], [ 1, 1, 0.7 ], { joint: [ 0, 0.2, 0, 0 ] }), lump(0.013, plain(DARK), [ 0.735, 0.264, s * 0.145 ], [ 0.5, 1.4, 1 ], { detail: 0, joint: [ 0, 0.2, 0, 0 ] }), ...[ 0.85, 0.98, 1.11, 1.23, 1.34 ].map((x, i) => skin([ [ x, 0.02, s * (0.135 - i * 0.012), 0.014 ], [ x, 0.075, s * (0.135 - i * 0.012), 0.003 ] ], plain('#e4dcc0'), { sides: 4, steps: 1 })), ...[ 0.3, - 0.62 ].map(x => skin([ [ x, 0.04, s * 0.2, 0.075 ], [ x - 0.06, 0, s * 0.38, 0.05 ], [ x + 0.05, - 0.08, s * 0.46, 0.03 ] ], hide, { sides: 6 })), ...Array.from({ length: 13 }, (_, i) => skin([ [ 0.42 - i * 0.16, 0.22 - i * 0.004 - (i > 7 ? (i - 7) * 0.012 : 0), s * Math.max(0.015, 0.085 - i * 0.006), 0.03, 0.014 ], [ 0.39 - i * 0.16, 0.29 - i * 0.004 - (i > 7 ? (i - 7) * 0.012 : 0), s * Math.max(0.015, 0.085 - i * 0.006), 0.004 ] ], plain('#2c301f'), { sides: 4, steps: 1 })) ]) ] },
    // Red-eyed tree frog
    frog: () => { const wet = coat('#4f9a34', '#e6e2c4', { rough: 0.08 }); return [ skin([ [ - 0.16, 0.07, 0, 0.03 ], [ - 0.08, 0.1, 0, 0.075, 0.08 ], [ 0.05, 0.12, 0, 0.075, 0.09 ], [ 0.14, 0.13, 0, 0.045, 0.07 ], [ 0.17, 0.125, 0, 0.02, 0.04 ] ], wet, { sides: 10 }), ...eye(0.09, 0.185, 0.062, 0.03, '#b0281c'), ...pair(s => [ skin([ [ - 0.1, 0.08, s * 0.06, 0.036 ], [ 0.02, 0.09, s * 0.16, 0.028 ], [ - 0.12, 0.03, s * 0.15, 0.018 ], [ 0, 0.012, s * 0.19, 0.012 ] ], coat('#4f9a34', '#3f62a8'), { sides: 6 }), skin([ [ 0.08, 0.09, s * 0.07, 0.022 ], [ 0.1, 0.05, s * 0.13, 0.015 ], [ 0.14, 0.012, s * 0.13, 0.014 ] ], coat('#4f9a34', '#c9702c'), { sides: 6 }), ...[ [ 0.03, 0.2 ], [ 0.17, 0.14 ] ].map(([ x, z ]) => lump(0.018, plain('#c9702c'), [ x, 0.01, s * z ], [ 1.3, 0.5, 1.3 ], { detail: 0 })) ]) ] },
    // Emerald boa, coiled up with the head above
    snake: () => { const scales = coat('#2f6b34', '#c9b95a', { spot: '#d9dcae', mark: (p, n, along) => n.y > 0.35 && (along * 34 % 1) < 0.24 ? 0.8 : 0, rough: 0.2, fine: 30 }); return [ skin(Array.from({ length: 19 }, (_, i) => { const a = i * 0.72, r = 0.42 - i * 0.012; return [ Math.cos(a) * r, 0.08 + i * 0.018, Math.sin(a) * r, i < 2 ? 0.03 + i * 0.03 : 0.085 ] }), scales, { sides: 9, steps: 4 }),
        skin([ [ 0.1, 0.4, 0, 0.075 ], [ 0.16, 0.54, 0, 0.066 ], [ 0.2, 0.68, 0, 0.056 ], [ 0.28, 0.76, 0, 0.05 ] ], scales, { sides: 9, joint: [ 0, 0, 0, 0.15 ] }), skin([ [ 0.24, 0.74, 0, 0.05 ], [ 0.33, 0.775, 0, 0.062, 0.078 ], [ 0.45, 0.77, 0, 0.046, 0.058 ], [ 0.52, 0.755, 0, 0.02, 0.03 ] ], coat('#2f6b34', '#d3c878'), { sides: 9, joint: [ 0, 0, 0, 0.2 ] }), ...eye(0.42, 0.8, 0.05, 0.014, '#c9a93a', [ 0, 0, 0, 0.2 ]), ...pair(s => skin([ [ 0.52, 0.75, 0, 0.005 ], [ 0.6, 0.745, 0, 0.004 ], [ 0.64, 0.745, s * 0.02, 0.002 ] ], plain('#7a1f1c'), { sides: 4, steps: 1, joint: [ 0, 0, 0, 0.2 ] })) ] },
    // Goes its way through the leaves
    viper: () => { const scales = coat('#6b4a2c', '#b59a6a', { spot: '#241810', mark: (p, n, along) => n.y > - 0.2 && Math.abs((along * 15 % 1) - 0.5) < 0.12 + Math.max(0, n.y) * 0.16 ? 0.9 : 0, rough: 0.22, fine: 30 }); return [ skin(Array.from({ length: 13 }, (_, i) => [ - 1.75 + i * 0.15, 0.055, Math.sin(i * 0.95) * 0.14 * Math.min(1, (13 - i) / 3), i < 4 ? 0.012 + i * 0.013 : i > 10 ? 0.04 : 0.056 ]), scales, { sides: 8, steps: 5 }), skin([ [ 0.02, 0.06, 0.02, 0.036 ], [ 0.12, 0.075, 0, 0.045, 0.066 ], [ 0.22, 0.07, 0, 0.034, 0.042 ], [ 0.27, 0.06, 0, 0.014, 0.022 ] ], coat('#5a3d25', '#b59a6a'), { sides: 8 }), ...eye(0.18, 0.1, 0.038, 0.011, '#b98a2c') ] },
    dolphin: () => { const pink = coat('#b98290', '#dfb3b4', { rough: 0.08, fine: 3 }); return [ skin([ [ - 0.86, 0.02, 0, 0.045, 0.03 ], [ - 0.6, 0, 0, 0.12, 0.08 ], [ - 0.2, 0, 0, 0.24, 0.2 ], [ 0.2, 0, 0, 0.26, 0.23 ], [ 0.48, 0.03, 0, 0.2, 0.17 ], [ 0.62, 0, 0, 0.11, 0.09 ], [ 0.72, - 0.05, 0, 0.045, 0.04 ], [ 1.02, - 0.06, 0, 0.02, 0.022 ] ], pink, { sides: 14, steps: 5 }), skin([ [ - 0.02, 0.2, 0, 0.18, 0.03 ], [ - 0.16, 0.3, 0, 0.09, 0.02 ], [ - 0.26, 0.33, 0, 0.02, 0.008 ] ], pink, { sides: 6 }),
        ...pair(s => [ skin([ [ - 0.84, 0.02, 0, 0.012, 0.06 ], [ - 0.96, 0.02, s * 0.16, 0.012, 0.08 ], [ - 1.06, 0.02, s * 0.3, 0.005, 0.02 ] ], pink, { sides: 6 }), skin([ [ 0.3, - 0.13, s * 0.16, 0.025, 0.09 ], [ 0.2, - 0.24, s * 0.32, 0.016, 0.08 ], [ 0.08, - 0.3, s * 0.42, 0.006, 0.03 ] ], pink, { sides: 6 }) ]), ...eye(0.56, 0.02, 0.105, 0.014) ] }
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
        const away = spot.away ?? Math.atan2(this.game.view.place.z - spot.z, spot.x - this.game.view.place.x)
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
        const position = this.game.view.place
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
        const flock = this.flocks[spot.flock], position = this.game.view.place
        if(index % 5 === 0 && !(Math.hypot(flock.x - position.x, flock.z - position.z) < 62))
        {
            // Further ahead, on one side or the other
            const { forward } = this.game.view.chase.vehicle, side = (Math.random() - 0.5) * 44
            flock.x = position.x + forward.x * 40 - forward.z * side
            flock.z = position.z + forward.z * 40 + forward.x * side
            flock.y = terrain.getHeight(flock.x, flock.z) + 10 + spot.flock * 2.4
        }
        const a = this.time * (5.4 / flock.radius) * flock.turn - (index % 5) * 0.16 * flock.turn, r = flock.radius + (index % 2) * 1.5
        return { x: flock.x + Math.cos(a) * r, y: flock.y + Math.sin(time * 0.9) * 0.8, z: flock.z + Math.sin(a) * r, yaw: - a - Math.PI / 2 * flock.turn, beat: time * 10, pitch: Math.sin(time * 0.9) * 0.1 }
    }

    butterfly(spot, time, delta, terrain)
    {
        const position = this.game.view.place
        if(!spot.x || spot.near > 24)
        {
            const { forward } = this.game.view.chase.vehicle, side = (Math.random() < 0.5 ? - 1 : 1) * (3 + Math.random() * 6), ahead = 8 + Math.random() * 14
            spot.x = position.x + forward.x * ahead - forward.z * side
            spot.z = position.z + forward.z * ahead + forward.x * side
        }
        const x = spot.x + Math.sin(time * 0.8) * 1.6, z = spot.z + Math.cos(time * 0.63) * 1.6
        return { x, y: terrain.getHeight(x, z) + 1.3 + Math.sin(time * 1.7) * 0.5, z, yaw: time * 0.7, beat: time * 11, open: 1 }
    }
}
