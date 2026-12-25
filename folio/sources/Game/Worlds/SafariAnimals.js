import { cloud, coat, plain } from './skins.js'
import { bands, DARK, eye, feathers, LandAnimals, legs, lump, pair, skin, wing } from './LandAnimals.js'
import data from '../../data/safari.json'

// A line of hair on the neck, and a tail with a tuft
const mane = (from, to, count, high, paint) => Array.from({ length: count }, (_, i) => { const t = i / (count - 1), x = from[0] + (to[0] - from[0]) * t, y = from[1] + (to[1] - from[1]) * t; return skin([ [ x - 0.05, y - 0.05, 0, 0.05, 0.028 ], [ x - 0.07, y + high, 0, 0.03, 0.014 ] ], paint, { sides: 5, steps: 1 }) })
const tail = (x, y, long, paint, tuft, r = 0.03) => [ skin([ [ x, y, 0, r ], [ x - 0.09, y - long * 0.45, 0, r * 0.7 ], [ x - 0.07, y - long, 0, r * 0.45 ] ], paint, { sides: 5, steps: 2, joint: [ 0, 0, 0, 0.06 ] }), skin([ [ x - 0.07, y - long * 0.9, 0, r ], [ x - 0.07, y - long * 1.2, 0, r * 1.5 ], [ x - 0.06, y - long * 1.45, 0, 0.004 ] ], tuft, { sides: 5, steps: 1, joint: [ 0, 0, 0, 0.06 ] }) ]
const HOOF = '#2a211b'
const stripes = (many) => (p, n, along) => (along * many + Math.abs(n.y) * 0.35 + cloud(p.x * 4, p.y * 4, p.z * 4) * 0.5) % 1 < 0.46 ? 0.95 : 0

const nose = (x, y, z, r) => pair(s => lump(r, plain('#1c1512'), [ x, y, s * z ], [ 1, 0.7, 0.8 ], { detail: 0 }))

// Large cats: "size" of the parts, "fur" and the head with or without mane
const cat = (fur, limb, { thin = 1, tuft = '#4a2f1a', hair = null, spot = null } = {}) => [
    skin([ [ - 0.72, 0.84, 0, 0.12, 0.1 ], [ - 0.55, 0.84, 0, 0.22 * thin, 0.18 ], [ - 0.2, 0.8, 0, 0.21 * thin, 0.18 ], [ 0.14, 0.79, 0, 0.24 * thin, 0.2 ], [ 0.46, 0.85, 0, 0.25 * thin, 0.2 ], [ 0.68, 0.98, 0, 0.18 * thin, 0.15 ], [ 0.82, 1.06, 0, 0.14 ] ], fur, { sides: spot ? 34 : 20, steps: spot ? 18 : 7 }),
    lump(0.165, limb, [ 0.9, 1.09, 0 ], [ 1.05, 0.95, 0.94 ], { detail: 3 }), skin([ [ 0.96, 1.06, 0, 0.1, 0.088 ], [ 1.09, 1.03, 0, 0.074, 0.07 ], [ 1.14, 1.02, 0, 0.045 ] ], coat('#c39a5e', '#f3ead6'), { sides: 9 }), lump(0.028, plain('#3a221c'), [ 1.155, 1.05, 0 ], [ 0.8, 0.8, 1.3 ]), ...eye(1.02, 1.135, 0.074, 0.02, '#d9a83a'),
    ...pair(s => [ lump(0.052, limb, [ 0.84, 1.24, s * 0.105 ], [ 0.6, 1, 1 ]), lump(0.03, plain('#3a261a'), [ 0.862, 1.24, s * 0.105 ], [ 0.5, 0.9, 0.9 ]) ]), ...legs(0.46, - 0.54, 0.14, 0.78, 0.072 * thin, limb, 0.1),
    skin([ [ - 0.76, 0.88, 0, 0.05 ], [ - 1, 0.6, 0, 0.036 ], [ - 1.24, 0.42, 0, 0.03 ], [ - 1.44, 0.5, 0, 0.026 ] ], spot ? coat('#d3a15a', '#f0e2c6', { spot, mark: bands(8, 0.4) }) : limb, { sides: 7, steps: 4 }), lump(0.05, plain(tuft), [ - 1.48, 0.53, 0 ], [ 1.4, 0.9, 0.9 ]),
    ...hair ? [ skin([ [ 0.5, 1, 0, 0.3, 0.25 ], [ 0.68, 1.06, 0, 0.36, 0.31 ], [ 0.86, 1.1, 0, 0.27, 0.27 ] ], coat(hair[0], hair[1], { rough: 0.45, fine: 34 }), { sides: 18, steps: 4, flare: (a, t) => Math.cos(a * 11 + t * 7) * 0.09 }) ] : []
]
// With horns or antlers on thin legs
const HORN = plain('#3b2f26', 0.25)
const elephant = () => { const hide = coat('#7d7268', '#6a5d52', { spot: '#94694c', mark: (p) => Math.max(0, cloud(p.x * 2.2, p.y * 2.2 + 4, p.z * 2.2) - 0.45) * 0.9 + Math.max(0, 0.8 - p.y) * 0.4, rough: 0.2, fine: 13 }), limb = coat('#756a60', '#63574d', { spot: '#8a5b40', mark: (p) => Math.max(0, 0.9 - p.y) * 0.6, rough: 0.22, fine: 16 }), HEAD = [ 0, 0, 0, 0.1 ]; return [
    skin([ [ - 1.7, 1.75, 0, 0.35 ], [ - 1.45, 1.95, 0, 0.72, 0.6 ], [ - 0.8, 2, 0, 0.88, 0.78 ], [ 0, 1.98, 0, 0.92, 0.84 ], [ 0.75, 2.1, 0, 0.84, 0.72 ], [ 1.25, 2.3, 0, 0.6, 0.5 ] ], hide, { sides: 22, steps: 5 }),
    lump(0.62, hide, [ 1.55, 2.55, 0 ], [ 0.95, 1.08, 0.82 ], { detail: 3, joint: HEAD }), skin([ [ 1.75, 2.5, 0, 0.36, 0.33 ], [ 2.12, 2.2, 0, 0.26, 0.24 ], [ 2.3, 1.6, 0, 0.19 ], [ 2.3, 0.95, 0, 0.13 ], [ 2.42, 0.42, 0, 0.1 ], [ 2.68, 0.34, 0, 0.075 ] ], coat('#7d7268', '#6a5d52', { spot: '#54493f', mark: bands(24, 0.18), rough: 0.18 }), { sides: 12, steps: 7, joint: [ 0.08, 0, 0, 0.16 ] }),
    ...pair(s => [ skin([ [ 1.35, 2.95, s * 0.5, 0.05, 0.2 ], [ 1.12, 2.7, s * 0.86, 0.045, 0.46 ], [ 1, 2.3, s * 1.02, 0.04, 0.42 ], [ 1.12, 1.85, s * 0.84, 0.03, 0.12 ] ], coat('#7a6e64', '#9a7768', { rough: 0.18 }), { sides: 10, steps: 4, joint: [ 0, 0, s * 0.12, 0.18 ] }), skin([ [ 1.92, 2.12, s * 0.24, 0.075 ], [ 2.25, 1.75, s * 0.33, 0.065 ], [ 2.62, 1.68, s * 0.34, 0.045 ], [ 2.92, 1.86, s * 0.28, 0.012 ] ], plain('#ece2c8', 0.06), { sides: 8, steps: 4, joint: HEAD }) ]),
    ...eye(1.92, 2.68, 0.43, 0.04, DARK, HEAD), ...legs(0.85, - 1.05, 0.46, 1.6, 0.27, limb, 0.1), ...tail(- 1.78, 2.05, 0.95, limb, plain('#2a211b')) ] }

// Forward is +x, the feet at 0
const MODELS = {
    elephant,
    giraffe: () => { const hide = coat('#d9b06a', '#eddcb2', { rough: 0.08 }), limb = coat('#dcb878', '#efdfba'), HEAD = [ 0, 0, 0, 0.14 ]; return [
        skin([ [ - 0.95, 2.05, 0, 0.2 ], [ - 0.8, 2.15, 0, 0.38, 0.32 ], [ - 0.2, 2.3, 0, 0.44, 0.36 ], [ 0.4, 2.5, 0, 0.5, 0.36 ], [ 0.72, 2.85, 0, 0.38, 0.27 ], [ 0.98, 3.4, 0, 0.26, 0.2 ], [ 1.22, 4.1, 0, 0.19, 0.16 ], [ 1.42, 4.75, 0, 0.15, 0.13 ] ], hide, { sides: 18, steps: 7 }),
        skin([ [ 1.34, 4.78, 0, 0.17, 0.15 ], [ 1.55, 4.86, 0, 0.17, 0.14 ], [ 1.85, 4.68, 0, 0.1, 0.095 ], [ 2, 4.6, 0, 0.075, 0.085 ] ], coat('#cfa262', '#eddcb2'), { sides: 11, joint: HEAD }), ...eye(1.6, 4.92, 0.12, 0.034, DARK, HEAD), ...nose(2.03, 4.65, 0.045, 0.018), ...pair(s => [ skin([ [ 1.42, 4.95, s * 0.06, 0.03 ], [ 1.38, 5.16, s * 0.07, 0.022 ] ], limb, { sides: 5, steps: 1, joint: HEAD }), lump(0.04, plain('#3a261a'), [ 1.38, 5.18, s * 0.07 ], undefined, { joint: HEAD }), skin([ [ 1.36, 4.9, s * 0.13, 0.05, 0.02 ], [ 1.3, 4.95, s * 0.32, 0.012 ] ], limb, { sides: 5, steps: 2, joint: HEAD }) ]),
        ...mane([ 0.5, 3.1 ], [ 1.22, 4.75 ], 13, 0.04, plain('#7a4523', 0.3)), ...legs(0.5, - 0.68, 0.2, 2.1, 0.1, limb, 0.03, HOOF), ...tail(- 0.98, 2.2, 0.75, limb, plain('#2a1c13')) ] },
    zebra: () => { const hide = coat('#efe9dc', '#e6decb', { spot: '#1c1815', mark: stripes(13), rough: 0.05 }), limb = coat('#efe9dc', '#e6decb'); return [
        skin([ [ - 0.78, 1.05, 0, 0.16 ], [ - 0.62, 1.08, 0, 0.3, 0.26 ], [ - 0.15, 1.02, 0, 0.32, 0.28 ], [ 0.35, 1.05, 0, 0.31, 0.25 ], [ 0.62, 1.22, 0, 0.25, 0.18 ], [ 0.82, 1.48, 0, 0.18, 0.13 ], [ 0.95, 1.64, 0, 0.15, 0.11 ] ], hide, { sides: 20, steps: 16 }),
        skin([ [ 0.86, 1.68, 0, 0.14, 0.11 ], [ 1.04, 1.64, 0, 0.13, 0.1 ], [ 1.24, 1.48, 0, 0.088, 0.075 ], [ 1.36, 1.38, 0, 0.07, 0.07 ] ], coat('#efe9dc', '#e6decb', { spot: '#1c1815', mark: (p, n, along) => along > 0.82 ? 1 : (along * 11) % 1 < 0.42 ? 0.9 : 0 }), { sides: 12, steps: 7 }), ...eye(1.06, 1.7, 0.092, 0.024), ...nose(1.38, 1.42, 0.042, 0.016), ...pair(s => skin([ [ 0.9, 1.76, s * 0.07, 0.035, 0.03 ], [ 0.88, 1.92, s * 0.09, 0.01 ] ], limb, { sides: 5, steps: 2 })),
        ...mane([ 0.6, 1.48 ], [ 0.94, 1.8 ], 10, 0.07, plain('#1f1a17', 0.2)), ...legs(0.42, - 0.56, 0.15, 0.95, 0.075, limb, 0.02, HOOF), ...tail(- 0.8, 1.2, 0.5, limb, plain('#1c1815')) ] },
    buffalo: () => { const hide = coat('#3a2f29', '#4a3a31', { spot: '#7a4c33', mark: (p) => Math.max(0, 0.75 - p.y) * 0.8, rough: 0.25, fine: 16 }); return [
        skin([ [ - 1.05, 1.15, 0, 0.22 ], [ - 0.85, 1.18, 0, 0.42, 0.36 ], [ - 0.2, 1.14, 0, 0.47, 0.42 ], [ 0.4, 1.2, 0, 0.5, 0.4 ], [ 0.75, 1.25, 0, 0.38, 0.29 ], [ 1, 1.22, 0, 0.26, 0.21 ] ], hide, { sides: 18, steps: 5 }),
        skin([ [ 0.95, 1.24, 0, 0.24, 0.2 ], [ 1.2, 1.12, 0, 0.21, 0.17 ], [ 1.45, 0.92, 0, 0.14, 0.13 ], [ 1.54, 0.86, 0, 0.1, 0.11 ] ], hide, { sides: 12, steps: 4 }), lump(0.1, plain('#17120f'), [ 1.55, 0.88, 0 ], [ 0.5, 0.75, 1.05 ]), ...eye(1.26, 1.2, 0.16, 0.026), ...nose(1.6, 0.92, 0.06, 0.02),
        ...pair(s => [ skin([ [ 1.12, 1.4, 0, 0.1, 0.13 ], [ 1.08, 1.4, s * 0.24, 0.095, 0.1 ], [ 1.05, 1.18, s * 0.5, 0.06 ], [ 1.08, 1.32, s * 0.66, 0.035 ], [ 1.1, 1.52, s * 0.6, 0.008 ] ], HORN, { sides: 9, steps: 4 }), skin([ [ 1.02, 1.22, s * 0.2, 0.06, 0.025 ], [ 0.95, 1.08, s * 0.42, 0.012 ] ], hide, { sides: 6, steps: 2 }) ]), ...legs(0.6, - 0.75, 0.25, 0.95, 0.115, hide, 0.04, HOOF), ...tail(- 1.08, 1.28, 0.6, hide, plain('#1a1411')) ] },
    // Springbok: brown above, a dark line, white below
    antelope: () => { const hide = coat('#b9793f', '#f2e9d8', { spot: '#4a2a18', mark: (p, n) => n.y < - 0.1 && n.y > - 0.34 && p.x < 0.4 ? 0.8 : 0, rough: 0.08 }), limb = coat('#b9793f', '#e9dcc4'); return [
        skin([ [ - 0.56, 0.83, 0, 0.1 ], [ - 0.44, 0.84, 0, 0.18, 0.15 ], [ 0, 0.8, 0, 0.19, 0.16 ], [ 0.34, 0.84, 0, 0.17, 0.13 ], [ 0.5, 1, 0, 0.11, 0.085 ], [ 0.62, 1.2, 0, 0.08, 0.065 ] ], hide, { sides: 16, steps: 5 }), skin([ [ 0.56, 1.25, 0, 0.09, 0.075 ], [ 0.7, 1.22, 0, 0.075, 0.06 ], [ 0.86, 1.13, 0, 0.035 ] ], coat('#e8d6ba', '#f4ecdc', { spot: '#6a3c20', mark: (p, n) => Math.abs(n.y - 0.2) < 0.2 ? 0.7 : 0 }), { sides: 9 }), ...eye(0.7, 1.26, 0.055, 0.018), ...nose(0.875, 1.15, 0.02, 0.009),
        ...pair(s => [ skin([ [ 0.6, 1.32, s * 0.04, 0.022 ], [ 0.54, 1.48, s * 0.08, 0.018 ], [ 0.58, 1.62, s * 0.11, 0.012 ], [ 0.63, 1.7, s * 0.07, 0.004 ] ], HORN, { sides: 6, steps: 3 }), skin([ [ 0.54, 1.3, s * 0.07, 0.03, 0.014 ], [ 0.46, 1.38, s * 0.16, 0.006 ] ], limb, { sides: 5, steps: 2 }) ]), ...legs(0.32, - 0.4, 0.09, 0.78, 0.042, limb, 0.01, HOOF), ...tail(- 0.58, 0.9, 0.2, limb, plain('#3a2418'), 0.018) ] },
    // Grey, with a black and white face and two long straight horns
    oryx: () => { const hide = coat('#b7a690', '#f0ebe0', { spot: '#2a211c', mark: (p, n) => n.y < - 0.12 && n.y > - 0.4 && p.x < 0.6 ? 0.85 : 0, rough: 0.09 }), limb = coat('#efe9dd', '#efe9dd', { spot: '#2a211c', mark: (p) => p.y > 0.5 && p.y < 0.86 ? 0.8 : 0 }); return [
        skin([ [ - 0.76, 1.08, 0, 0.14 ], [ - 0.6, 1.1, 0, 0.27, 0.22 ], [ - 0.1, 1.04, 0, 0.29, 0.25 ], [ 0.4, 1.1, 0, 0.29, 0.21 ], [ 0.64, 1.3, 0, 0.21, 0.15 ], [ 0.82, 1.54, 0, 0.14, 0.11 ] ], hide, { sides: 20, steps: 6 }), skin([ [ 0.76, 1.62, 0, 0.13, 0.1 ], [ 0.94, 1.57, 0, 0.11, 0.085 ], [ 1.14, 1.4, 0, 0.06, 0.058 ], [ 1.2, 1.35, 0, 0.05 ] ], coat('#f4efe4', '#f4efe4', { spot: '#1d1714', mark: (p, n, along) => along > 0.3 && along < 0.72 && n.y > 0.1 || Math.abs(n.z) > 0.75 && along < 0.5 ? 0.95 : 0 }), { sides: 14, steps: 6 }), ...eye(0.93, 1.62, 0.075, 0.022), ...nose(1.18, 1.38, 0.035, 0.012),
        ...pair(s => [ skin([ [ 0.8, 1.7, s * 0.045, 0.026 ], [ 0.62, 2.12, s * 0.08, 0.02 ], [ 0.4, 2.56, s * 0.12, 0.006 ] ], coat('#2f2824', '#2f2824', { spot: '#5a5048', mark: bands(16, 0.35) }), { sides: 7, steps: 6 }), skin([ [ 0.74, 1.66, s * 0.08, 0.035, 0.016 ], [ 0.68, 1.74, s * 0.2, 0.008 ] ], hide, { sides: 6, steps: 2 }) ]), ...mane([ 0.3, 1.36 ], [ 0.76, 1.7 ], 9, 0.03, plain('#3a2f28', 0.3)), ...legs(0.42, - 0.54, 0.13, 0.98, 0.066, limb, 0.02, HOOF), ...tail(- 0.78, 1.18, 0.6, hide, plain('#1f1815')) ] },
    lion: () => cat(coat('#b98744', '#e3c890', { rough: 0.12, fine: 20 }), coat('#bd8c4a', '#dcbf88', { rough: 0.1 }), { hair: [ '#5a3219', '#8a5426' ] }),
    lioness: () => cat(coat('#c1904e', '#ead3a2', { rough: 0.1, fine: 20 }), coat('#c39556', '#dfc592', { rough: 0.1 }), { thin: 0.92 }),
    cheetah: () => cat(coat('#d6a559', '#f1e6cc', { rough: 0.06 }), coat('#d6a559', '#ead6ac'), { thin: 0.76, tuft: '#f0e6d0', spot: '#1f1712' }),
    hyena: () => { const fur = coat('#8f7550', '#a58f6c', { rough: 0.2, fine: 22 }), limb = coat('#7a6245', '#5e4a35'); return [
        skin([ [ - 0.6, 0.6, 0, 0.1 ], [ - 0.46, 0.62, 0, 0.18, 0.15 ], [ 0, 0.7, 0, 0.21, 0.18 ], [ 0.36, 0.82, 0, 0.22, 0.17 ], [ 0.58, 0.95, 0, 0.16, 0.13 ], [ 0.7, 1, 0, 0.13, 0.11 ] ], fur, { sides: 16, steps: 5 }), lump(0.145, fur, [ 0.76, 1, 0 ], [ 1.05, 0.95, 0.95 ], { detail: 2 }), skin([ [ 0.8, 0.97, 0, 0.1, 0.085 ], [ 0.98, 0.92, 0, 0.065, 0.06 ], [ 1.04, 0.92, 0, 0.04 ] ], plain('#3a2a20'), { sides: 8 }), ...eye(0.87, 1.04, 0.075, 0.018), ...pair(s => lump(0.065, limb, [ 0.68, 1.14, s * 0.1 ], [ 0.55, 1.1, 0.9 ])),
        ...mane([ 0.1, 0.92 ], [ 0.62, 1.12 ], 8, 0.05, plain('#4a3524', 0.3)), ...legs(0.36, - 0.42, 0.12, 0.72, 0.058, limb, 0.06), ...tail(- 0.6, 0.66, 0.24, limb, plain('#2e2118'), 0.03) ] },
    rhino: () => { const hide = coat('#84796c', '#746659', { spot: '#a06a48', mark: (p) => Math.max(0, cloud(p.x * 2, p.y * 2, p.z * 2) - 0.45) + Math.max(0, 0.7 - p.y) * 0.5, rough: 0.2, fine: 15 }); return [
        skin([ [ - 1.35, 1.15, 0, 0.26 ], [ - 1.12, 1.22, 0, 0.52, 0.44 ], [ - 0.35, 1.18, 0, 0.62, 0.56 ], [ 0.45, 1.24, 0, 0.6, 0.5 ], [ 0.9, 1.34, 0, 0.44, 0.35 ], [ 1.2, 1.2, 0, 0.32, 0.27 ] ], hide, { sides: 20, steps: 5 }), skin([ [ 1.12, 1.2, 0, 0.31, 0.26 ], [ 1.5, 0.98, 0, 0.25, 0.21 ], [ 1.85, 0.78, 0, 0.19, 0.19 ], [ 1.98, 0.72, 0, 0.15, 0.17 ] ], hide, { sides: 13, steps: 4 }),
        skin([ [ 1.88, 0.92, 0, 0.12, 0.1 ], [ 1.98, 1.2, 0, 0.075 ], [ 1.94, 1.55, 0, 0.012 ] ], plain('#5b4e42', 0.25), { sides: 9, steps: 4 }), skin([ [ 1.62, 1.1, 0, 0.1, 0.08 ], [ 1.66, 1.36, 0, 0.012 ] ], plain('#5b4e42', 0.25), { sides: 8, steps: 2 }), ...eye(1.56, 1.1, 0.19, 0.028), ...nose(1.96, 0.82, 0.1, 0.026), ...pair(s => skin([ [ 1.1, 1.46, s * 0.17, 0.05 ], [ 1.06, 1.68, s * 0.23, 0.07, 0.06 ], [ 1.06, 1.78, s * 0.24, 0.012 ] ], hide, { sides: 7, steps: 2 })), ...legs(0.72, - 0.85, 0.32, 0.95, 0.17, hide, 0.07), ...tail(- 1.4, 1.35, 0.5, hide, plain('#3a2f28')) ] },
    warthog: () => { const hide = coat('#7a5a44', '#8f7058', { rough: 0.28, fine: 24 }); return [ skin([ [ - 0.48, 0.48, 0, 0.1 ], [ - 0.36, 0.5, 0, 0.19, 0.16 ], [ 0.05, 0.5, 0, 0.21, 0.18 ], [ 0.36, 0.54, 0, 0.19, 0.16 ], [ 0.52, 0.52, 0, 0.16, 0.14 ] ], hide, { sides: 14, steps: 4 }), skin([ [ 0.48, 0.52, 0, 0.16, 0.14 ], [ 0.7, 0.42, 0, 0.12, 0.12 ], [ 0.9, 0.34, 0, 0.07, 0.08 ], [ 0.94, 0.33, 0, 0.06, 0.08 ] ], hide, { sides: 11 }), ...eye(0.64, 0.54, 0.1, 0.016), ...pair(s => [ skin([ [ 0.82, 0.34, s * 0.07, 0.025 ], [ 0.86, 0.36, s * 0.18, 0.022 ], [ 0.88, 0.5, s * 0.19, 0.006 ] ], plain('#ece2c8'), { sides: 6 }), skin([ [ 0.5, 0.64, s * 0.08, 0.035, 0.015 ], [ 0.47, 0.76, s * 0.12, 0.008 ] ], hide, { sides: 5, steps: 1 }) ]),
        ...mane([ - 0.3, 0.68 ], [ 0.56, 0.7 ], 12, 0.08, plain('#4a3020', 0.3)), ...legs(0.3, - 0.32, 0.1, 0.42, 0.045, hide, 0.02), skin([ [ - 0.48, 0.56, 0, 0.018 ], [ - 0.55, 0.78, 0, 0.012 ], [ - 0.54, 0.92, 0, 0.02 ] ], hide, { sides: 5, steps: 2 }) ] },
    ostrich: () => { const black = coat('#1f1a19', '#2c2523', { rough: 0.35, fine: 26 }), skinny = plain('#c99a86'); return [ skin([ [ - 0.6, 1.35, 0, 0.12 ], [ - 0.4, 1.38, 0, 0.34, 0.3 ], [ 0, 1.34, 0, 0.4, 0.34 ], [ 0.32, 1.4, 0, 0.25, 0.22 ], [ 0.42, 1.5, 0, 0.1 ] ], black, { sides: 15, steps: 5, flare: (a, t) => Math.cos(a * 9 + t * 12) * 0.05 }), skin([ [ 0.36, 1.45, 0, 0.09 ], [ 0.55, 1.75, 0, 0.055 ], [ 0.52, 2.15, 0, 0.045 ], [ 0.6, 2.42, 0, 0.05 ] ], skinny, { sides: 8, steps: 5, joint: [ 0, 0, 0, 0.1 ] }), lump(0.08, plain('#b58c7a', 0.2), [ 0.64, 2.46, 0 ], [ 1.15, 0.85, 0.9 ], { detail: 2, joint: [ 0, 0, 0, 0.1 ] }), skin([ [ 0.7, 2.46, 0, 0.03, 0.045 ], [ 0.84, 2.43, 0, 0.008 ] ], plain('#d9a27c'), { sides: 6, steps: 1, joint: [ 0, 0, 0, 0.1 ] }), ...eye(0.67, 2.49, 0.06, 0.022, DARK, [ 0, 0, 0, 0.1 ]),
        ...Array.from({ length: 7 }, (_, i) => skin([ [ - 0.5, 1.45, (i - 3) * 0.05, 0.07 ], [ - 0.72, 1.58 - Math.abs(i - 3) * 0.04, (i - 3) * 0.09, 0.09, 0.06 ], [ - 0.86, 1.46, (i - 3) * 0.1, 0.01 ] ], plain('#f0ebe0', 0.2), { sides: 6, steps: 2 })), ...pair(s => [ skin([ [ 0, 1.1, s * 0.16, 0.12 ], [ 0.06, 0.75, s * 0.14, 0.06 ], [ - 0.06, 0.4, s * 0.13, 0.036 ], [ 0, 0.05, s * 0.13, 0.035 ], [ 0.18, 0.03, s * 0.13, 0.02 ] ], skinny, { sides: 7, joint: [ 0, 0, 0, s * 0.5 ] }) ]) ] },
    // Only the back and the head are above the water
    hippo: () => { const hide = coat('#6b5450', '#a57a70', { rough: 0.14, fine: 10 }); return [ skin([ [ - 1.3, - 0.1, 0, 0.2 ], [ - 1, 0, 0, 0.5, 0.5 ], [ - 0.2, 0.04, 0, 0.56, 0.62 ], [ 0.55, 0.02, 0, 0.46, 0.48 ], [ 0.9, 0.06, 0, 0.34, 0.36 ] ], hide, { sides: 18, steps: 5 }), skin([ [ 0.85, 0.12, 0, 0.32, 0.34 ], [ 1.2, 0.18, 0, 0.27, 0.27 ], [ 1.55, 0.12, 0, 0.23, 0.32 ], [ 1.72, 0.08, 0, 0.16, 0.26 ] ], hide, { sides: 14, steps: 5, joint: [ 0, 0, 0, 0.3 ] }), ...pair(s => [ lump(0.075, hide, [ 1.12, 0.46, s * 0.17 ], undefined, { joint: [ 0, 0, 0, 0.3 ] }), lump(0.035, plain(DARK), [ 1.16, 0.48, s * 0.21 ], undefined, { joint: [ 0, 0, 0, 0.3 ] }), lump(0.06, plain('#8a5f58'), [ 0.95, 0.47, s * 0.19 ], [ 0.6, 1.1, 0.8 ], { joint: [ 0, 0, 0, 0.3 ] }), lump(0.045, plain('#3a2a28'), [ 1.62, 0.31, s * 0.13 ], [ 1.2, 0.6, 0.9 ], { joint: [ 0, 0, 0, 0.3 ] }) ]) ] },
    crocodile: () => { const hide = coat('#5a5438', '#c2b184', { spot: '#34301f', mark: (p) => Math.sin(p.x * 11) > 0.5 && p.y > 0.05 ? 0.6 : 0, rough: 0.3, fine: 20 }); return [ skin([ [ - 2.5, 0.12, 0, 0.02 ], [ - 1.9, 0.12, 0, 0.1, 0.06 ], [ - 1.2, 0.13, 0, 0.16, 0.15 ], [ - 0.6, 0.15, 0, 0.2, 0.29 ], [ 0, 0.16, 0, 0.21, 0.33 ], [ 0.5, 0.16, 0, 0.17, 0.24 ], [ 0.75, 0.17, 0, 0.14, 0.19 ] ], hide, { sides: 15, steps: 7 }), skin([ [ 0.66, 0.1, 0, 0.055, 0.18 ], [ 1.1, 0.08, 0, 0.04, 0.13 ], [ 1.62, 0.09, 0, 0.018, 0.06 ] ], coat('#7a7350', '#c9ba90'), { sides: 9 }), skin([ [ 0.62, 0.23, 0, 0.11, 0.19 ], [ 0.9, 0.24, 0, 0.085, 0.15 ], [ 1.3, 0.2, 0, 0.05, 0.1 ], [ 1.64, 0.18, 0, 0.022, 0.06 ] ], hide, { sides: 10, joint: [ 0, 0.12, 0, 0.1 ] }), ...eye(0.86, 0.36, 0.1, 0.026, '#c9a83a', [ 0, 0.1, 0, 0.1 ]),
        ...pair(s => [ ...[ 0.38, - 0.72 ].map(x => skin([ [ x, 0.14, s * 0.22, 0.08 ], [ x - 0.06, 0.12, s * 0.42, 0.055 ], [ x + 0.06, 0.02, s * 0.5, 0.035 ] ], hide, { sides: 6 })), ...Array.from({ length: 12 }, (_, i) => skin([ [ 0.45 - i * 0.2, 0.32 - Math.max(0, i - 5) * 0.022, s * Math.max(0.015, 0.09 - i * 0.007), 0.035, 0.015 ], [ 0.42 - i * 0.2, 0.4 - Math.max(0, i - 5) * 0.022, s * Math.max(0.015, 0.09 - i * 0.007), 0.004 ] ], plain('#46412b'), { sides: 4, steps: 1 })), ...[ 1, 1.15, 1.3, 1.45 ].map(x => skin([ [ x, 0.11, s * 0.1, 0.014 ], [ x, 0.17, s * 0.1, 0.003 ] ], plain('#e8dfc4'), { sides: 4, steps: 1 })) ]) ] },
    meerkat: () => { const fur = coat('#a8875c', '#d9c49c', { rough: 0.2, fine: 40 }); return [ skin([ [ - 0.02, 0.06, 0, 0.055 ], [ - 0.02, 0.16, 0, 0.075, 0.07 ], [ 0, 0.3, 0, 0.06, 0.06 ], [ 0.01, 0.42, 0, 0.045 ] ], fur, { sides: 10 }), lump(0.052, fur, [ 0.02, 0.47, 0 ], undefined, { detail: 2, joint: [ 0, 0, 0, 0.03 ] }), skin([ [ 0.05, 0.465, 0, 0.028 ], [ 0.11, 0.455, 0, 0.012 ] ], plain('#4a3524'), { sides: 6, steps: 1 }), ...eye(0.055, 0.485, 0.028, 0.013), ...pair(s => [ skin([ [ 0.02, 0.34, s * 0.05, 0.018 ], [ 0.06, 0.24, s * 0.04, 0.012 ] ], fur, { sides: 5, steps: 1 }), skin([ [ 0, 0.08, s * 0.045, 0.03 ], [ 0.07, 0.012, s * 0.05, 0.014 ] ], fur, { sides: 5, steps: 1 }) ]), skin([ [ - 0.06, 0.06, 0, 0.018 ], [ - 0.24, 0.02, 0, 0.008 ] ], fur, { sides: 5, steps: 1 }) ] },
    flamingo: () => { const pink = coat('#e88a86', '#f3b5ac', { rough: 0.12, fine: 24 }), leg = plain('#d9707a'); return [ skin([ [ - 0.34, 0.86, 0, 0.03 ], [ - 0.18, 0.92, 0, 0.13, 0.11 ], [ 0.05, 0.95, 0, 0.16, 0.14 ], [ 0.2, 1.02, 0, 0.08 ] ], pink, { sides: 12, steps: 4 }), skin([ [ 0.18, 1.02, 0, 0.055 ], [ 0.34, 1.12, 0, 0.034 ], [ 0.3, 1.34, 0, 0.03 ], [ 0.36, 1.55, 0, 0.03 ], [ 0.47, 1.52, 0, 0.036 ] ], pink, { sides: 7, steps: 6, joint: [ 0, 0, 0, 0.1 ] }), skin([ [ 0.48, 1.52, 0, 0.032, 0.026 ], [ 0.56, 1.47, 0, 0.024 ], [ 0.57, 1.4, 0, 0.008 ] ], coat('#f0d6c8', '#1f1715'), { sides: 6, joint: [ 0, 0, 0, 0.1 ] }), ...eye(0.46, 1.54, 0.03, 0.009, '#e8c04a', [ 0, 0, 0, 0.1 ]), skin([ [ 0, 0.86, 0.05, 0.03 ], [ 0.03, 0.45, 0.05, 0.014 ], [ 0, 0.02, 0.05, 0.014 ], [ 0.08, 0.01, 0.05, 0.012 ] ], leg, { sides: 5, steps: 2 }), skin([ [ 0, 0.86, - 0.05, 0.03 ], [ 0.12, 0.62, - 0.05, 0.014 ], [ - 0.02, 0.5, - 0.05, 0.012 ] ], leg, { sides: 5, steps: 2 }) ] },
    // White birds that fly over the water
    egret: () => [ skin([ [ - 0.24, 0, 0, 0.02 ], [ - 0.08, 0.02, 0, 0.08 ], [ 0.1, 0.03, 0, 0.075 ], [ 0.2, 0.08, 0, 0.04 ], [ 0.3, 0.07, 0, 0.035 ] ], plain('#f6f3ea', 0.05), { sides: 8 }), skin([ [ 0.3, 0.07, 0, 0.018 ], [ 0.46, 0.05, 0, 0.004 ] ], plain('#e8a83a'), { sides: 5, steps: 1 }), skin([ [ - 0.22, - 0.01, 0, 0.012 ], [ - 0.6, - 0.02, 0, 0.007 ] ], plain('#3a332c'), { sides: 4, steps: 1 }), ...pair(s => wing(s, [ 0.14, 0.04, 0.24 ], [ 0.14, 0.36, 0.24 ], [ - 0.06, 0.8 ], feathers('#fbf8f0', '#ffffff', '#efece2'))) ],
    // High above, in circles
    vulture: () => [ skin([ [ - 0.42, 0, 0, 0.03, 0.09 ], [ - 0.2, 0.02, 0, 0.09, 0.1 ], [ 0.1, 0.03, 0, 0.11 ], [ 0.26, 0.05, 0, 0.06 ] ], coat('#3a2a20', '#5e4836', { rough: 0.25 }), { sides: 8 }), lump(0.06, plain('#c9a08c'), [ 0.33, 0.05, 0 ], [ 1.2, 0.8, 0.8 ]), ...pair(s => wing(s, [ 0.18, 0.05, 0.36 ], [ 0.2, 0.52, 0.36 ], [ 0, 1.12 ], feathers('#6a5140', '#4a3628', '#241a14'))) ],
    // Raised cobra
    cobra: () => { const scales = coat('#8a6236', '#dcc48c', { spot: '#3a2614', mark: bands(20, 0.3), rough: 0.15, fine: 30 }); return [ skin(Array.from({ length: 17 }, (_, i) => { const a = i * 0.74, r = 0.36 - i * 0.012; return [ Math.cos(a) * r, 0.06 + i * 0.012, Math.sin(a) * r, i < 2 ? 0.02 + i * 0.02 : 0.055 ] }), scales, { sides: 8, steps: 4 }), skin([ [ 0.1, 0.24, 0, 0.055 ], [ 0.04, 0.45, 0, 0.05, 0.06 ], [ 0.08, 0.64, 0, 0.034, 0.13 ], [ 0.13, 0.78, 0, 0.036, 0.1 ], [ 0.2, 0.86, 0, 0.045, 0.05 ], [ 0.32, 0.86, 0, 0.022 ] ], scales, { sides: 9, steps: 5, joint: [ 0, 0, 0, 0.12 ] }), ...eye(0.25, 0.88, 0.042, 0.012, '#c9862a', [ 0, 0, 0, 0.12 ]) ] }
}
const MOST = { elephant: 6, giraffe: 5, zebra: 9, buffalo: 14, antelope: 12, oryx: 7, lion: 3, lioness: 5, cheetah: 2, hyena: 5, rhino: 3, warthog: 6, ostrich: 5, hippo: 5, crocodile: 5, meerkat: 8, flamingo: 12, egret: 10, vulture: 5, cobra: 3 }

/**
 * Everything that lives in the Safari. Herds that cross the trail and an angry rhino are "runners": World/Hazards.js moves them
 */
export class SafariAnimals extends LandAnimals
{
    constructor(world)
    {
        super(world, MODELS, MOST, { free: [ 'egret', 'vulture' ], patterns: { cheetah: 'spots', hyena: 'spots', giraffe: 'patches', zebra: 'stripes', elephant: 'hide', rhino: 'hide', hippo: 'hide', buffalo: 'hide', warthog: 'hide' } })
    }

    setSpots()
    {
        const { random } = this, add = this.add.bind(this), beside = this.beside.bind(this), { origin } = this.world
        // Groups on the grass, others in the sand and the rocks: [ kind, metres beside the trail, how many, room ]
        const grass = [ [ 'zebra', 15, 6, 7 ], [ 'giraffe', 21, 3, 10 ], [ 'antelope', 12, 7, 8 ], [ 'warthog', 9, 4, 4 ], [ 'elephant', 24, 4, 12 ], [ 'ostrich', 13, 3, 7 ], [ 'lioness', 14, 3, 5 ], [ 'buffalo', 20, 6, 9 ], [ 'meerkat', 7.5, 6, 2.4 ], [ 'antelope', 16, 6, 9 ], [ 'cheetah', 13, 1, 1 ], [ 'zebra', 18, 5, 8 ], [ 'hyena', 12, 3, 5 ], [ 'rhino', 19, 2, 8 ] ]
        const sand = [ [ 'oryx', 14, 5, 8 ], [ 'cobra', 6, 1, 1 ], [ 'ostrich', 14, 4, 8 ], [ 'meerkat', 7.5, 7, 2.4 ], [ 'hyena', 13, 3, 5 ], [ 'oryx', 12, 3, 6 ], [ 'cobra', 6, 1, 1 ], [ 'elephant', 25, 3, 11 ], [ 'cheetah', 13, 2, 4 ] ]
        for(let metres = 46, n = 0; metres < data.length - 60; metres += 38 + random() * 14, n++)
        {
            const list = metres > data.stages[2][1] ? sand : grass, [ name, far, count, room ] = list[n % list.length], way = random() < 0.5 ? 1 : - 1
            const [ x, z, angle ] = beside(metres, way * (far + random() * 5))
            for(let i = 0; i < count; i++)
            {
                const isYoung = i === 1 && [ 'elephant', 'giraffe', 'zebra' ].includes(name)
                add(name, x + (i ? (random() - 0.5) * room * 1.6 : 0), z + (i ? (random() - 0.5) * room * 1.6 : 0), { yaw: random() * 6.28, away: angle - way * Math.PI / 2, ...isYoung && { size: 0.45 } })
            }
        }
        // In front of the lookout, and what stands near the other places of the missions
        for(const { name, metres, side } of data.sites)
            for(const [ kind, count, far ] of { gate: [ [ 'zebra', 3, 22 ] ], tyre: [ [ 'elephant', 2, - 20 ], [ 'zebra', 2, - 26 ] ], photo: [ [ 'elephant', 5, 21 ] ], patrol: [ [ 'giraffe', 2, - 19 ] ] }[name])
                for(let i = 0; i < count; i++)
                {
                    const [ x, z, angle ] = beside(metres + (i - count / 2) * 5, side * (far + i % 2 * 5))
                    add(kind, x, z, { yaw: random() * 6.28, away: angle, isStill: true, ...i === 1 && { size: 0.45 } })
                }
        // Lions on the blocks of the hills
        data.plants.kopje.forEach(([ x, z, turn, scale ], i) => { i % 3 === 0 && add('lion', origin.x - x, origin.z - z, { lift: 3.1 * scale, yaw: turn, size: 1.15 }) })
        // At the water: they drink, swim and wait
        data.pools.forEach(([ x, z, y, radius ], i) =>
        {
            const px = origin.x - x, pz = origin.z - z, level = origin.y + y
            const ring = (count, far, make) => { const from = random() * 6.28; for(let k = 0; k < count; k++) { const a = from + k * 0.24; make(px + Math.cos(a) * far, pz + Math.sin(a) * far, a, k) } }
            if(i % 2 === 0)
                ring(3, radius * 0.42, (px, pz, a, k) => add('hippo', px + k * 1.4, pz, { level: level - 0.1, yaw: a + k }))
            ring(2, radius + 1.2, (px, pz, a, k) => add('crocodile', px, pz, { yaw: a + Math.PI / 2 + k }))
            ring(8, radius * 0.82, (px, pz, a, k) => add('flamingo', px, pz, { level: level - 0.35, yaw: a + k * 1.7, size: 1.1 }))
            const drinkers = [ 'elephant', 'zebra', 'antelope', 'buffalo', 'giraffe' ][i % 5]
            ring(4, radius + 3.4, (px, pz, a, k) => add(drinkers, px, pz, { yaw: Math.PI - a, isStill: true, ...k === 1 && drinkers === 'elephant' && { size: 0.45 } }))
        })
        for(let i = 0; i < MOST.egret; i++)
            add('egret', 0, 0, { flock: Math.floor(i / 5), size: 1.5 })
        for(let i = 0; i < MOST.vulture; i++)
            add('vulture', 0, 0, { flock: 2, size: 1.7 })
        this.flocks = [ 0, 1, 2 ].map(i => ({ x: 0, z: 0, y: 0, turn: i % 2 ? 1 : - 1, radius: 9 + i * 5 }))
        // Off the map until a hazard needs them
        const runner = (name) => ({ ...add(name, 0, 0, { isRunner: true, size: name === 'rhino' ? 1.2 : 1.05 }), state: null })
        this.runners = { buffalo: Array.from({ length: 7 }, () => runner('buffalo')), rhino: [ runner('rhino') ] }
        for(const name in this.runners)
            this.kinds[name].spots = [ ...this.runners[name], ...this.kinds[name].spots.filter(spot => !spot.isRunner) ]
    }

    // The large ones stand and look, the others keep away from the car
    graze(spot, time, delta, terrain, settings)
    {
        if(!spot.isStill)
            return this.walk(spot, time, delta, terrain, settings)
        return { x: spot.x, y: terrain.getHeight(spot.x, spot.z), z: spot.z, yaw: spot.yaw + Math.sin(time * 0.3) * 0.1, pitch: Math.sin(time * 0.8) * 0.02 - 0.03, beat: Math.sin(time * 0.6 + spot.phase) * 0.12 }
    }

    elephant(...p) { return this.graze(...p, { pace: 0.75, path: 9, shy: 9, run: 3, step: 2.6 }) }

    giraffe(...p) { return this.graze(...p, { pace: 0.8, path: 8, shy: 11, run: 6, step: 3 }) }

    zebra(...p) { return this.graze(...p, { pace: 0.7, path: 6, shy: 13, run: 10 }) }

    buffalo(...p) { return this.graze(...p, { pace: 0.5, path: 5, shy: 8, run: 7, step: 5 }) }

    oryx(...p) { return this.graze(...p, { pace: 0.7, path: 6, shy: 13, run: 11 }) }

    antelope(...p)
    {
        const state = this.graze(...p, { pace: 0.7, path: 5, shy: 16, run: 12 })
        // Springboks jump when they run
        if(p[0].fled > 0 && p[0].fled < 26)
            state.y += Math.abs(Math.sin(p[1] * 5)) * 0.8
        return state
    }

    lion(spot, time, delta, terrain) { return { x: spot.x, y: terrain.getHeight(spot.x, spot.z) + spot.lift, z: spot.z, yaw: spot.yaw + Math.sin(time * 0.25) * 0.5, pitch: Math.sin(time * 1.1) * 0.02, beat: Math.sin(time * 0.5) * 0.08 } }

    lioness(...p) { return this.walk(...p, { pace: 1, path: 10, shy: 6, run: 8 }) }

    cheetah(...p) { return this.walk(...p, { pace: 1.6, path: 14, shy: 14, run: 15 }) }

    hyena(...p) { return this.walk(...p, { pace: 1.2, path: 9, shy: 9, run: 8 }) }

    rhino(...p) { return this.walk(...p, { pace: 0.6, path: 6, shy: 6, run: 6, step: 4 }) }

    warthog(...p) { return this.walk(...p, { pace: 0.8, path: 4, shy: 10, run: 9, step: 11 }) }

    ostrich(...p) { return this.walk(...p, { pace: 1.1, path: 9, shy: 15, run: 13, step: 5 }) }

    hippo(spot, time) { return { x: spot.x + Math.sin(time * 0.1) * 1.2, y: spot.level - 0.1 + Math.sin(time * 0.35) * 0.16, z: spot.z + Math.cos(time * 0.13), yaw: spot.yaw + Math.sin(time * 0.12) * 0.6, beat: Math.sin(time * 0.9) } }

    crocodile(spot, time, delta, terrain) { return { x: spot.x, y: terrain.getHeight(spot.x, spot.z) + 0.02, z: spot.z, yaw: spot.yaw, open: Math.max(0, Math.sin(time * 0.35)) * 1.4, beat: 1.57 } }

    // Up on their feet, looking around. Gone into the ground when a car comes
    meerkat(spot, time, delta, terrain)
    {
        spot.fled = Math.min(1, Math.max(0, spot.fled + (spot.near < 7 ? 5 : - 0.8) * delta))
        return { x: spot.x, y: terrain.getHeight(spot.x, spot.z) - spot.fled * 0.9, z: spot.z, yaw: spot.yaw + Math.round(Math.sin(time * 0.9) * 2) * 0.7, beat: time * 3, size: spot.size * 1.5 }
    }

    flamingo(spot, time) { return { x: spot.x, y: spot.level, z: spot.z, yaw: spot.yaw + Math.sin(time * 0.3) * 0.4, pitch: Math.sin(time * 0.7) * 0.03, beat: Math.sin(time * 1.1) } }

    cobra(spot, time, delta, terrain) { return { x: spot.x, y: terrain.getHeight(spot.x, spot.z), z: spot.z, yaw: Math.atan2(spot.z - this.game.player.position.z, this.game.player.position.x - spot.x) + Math.sin(time * 1.4) * 0.15, beat: time * 2.2, size: 1.3 } }

    egret(...p) { return this.fly(...p, { high: 7, beat: 7 }) }

    vulture(...p)
    {
        const state = this.fly(...p, { high: 17, beat: 0.9 })
        return { ...state, open: 1, beat: Math.sin(p[1] * 0.7) * 0.5 + 0.4 }
    }
}
