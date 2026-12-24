import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { box, part } from './Props.js'

// Shapes of the train. Forward is +x, 0 is on the ground under the middle, the rails end at 0.3
export const ROOF = 3.2, HALF = 2.2
const RAIL = 0.3
const IRON = '#3a3043', COAL = '#241c2b', RED = '#c22f28', BRASS = '#f2b03a', STEEL = '#8d849c', CREAM = '#fff1d8', LIGHT = '#ffdf9a', TIMBER = '#8a5238', GLASS = '#ffd58a'
const LIVERIES = [ [ '#d9602f', '#b8482a' ], [ '#2f8f86', '#1f6e70' ], [ '#c9912b', '#a87122' ], [ '#7350b0', '#573a90' ], [ '#c03a38', '#96282f' ], [ '#3a78bd', '#295b99' ], [ '#80973a', '#61762c' ] ]
const X = [ 0, 0, Math.PI / 2 ], Z = [ Math.PI / 2, 0, 0 ]

// Round things keep the soft light of their curve
const round = (geometry, color, position = [ 0, 0, 0 ], rotation = [ 0, 0, 0 ], scale = [ 1, 1, 1 ]) =>
{
    const soft = geometry.index ? geometry.toNonIndexed() : geometry
    soft.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...position), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)), new THREE.Vector3(...scale)))
    const normals = soft.attributes.normal.clone()
    const result = part(soft, color)
    result.setAttribute('normal', normals)
    return result
}
const pipe = (radius, length, sides, color, position, rotation = X, end = radius) => round(new THREE.CylinderGeometry(end, radius, length, sides), color, position, rotation)
const ball = (radius, color, position, scale) => round(new THREE.SphereGeometry(radius, 14, 9), color, position, [ 0, 0, 0 ], scale)
const ring = (radius, thick, color, position, rotation) => round(new THREE.TorusGeometry(radius, thick, 5, 24), color, position, rotation)
const both = (build) => [ - 1, 1 ].flatMap(side => build(side))
const shade = (color, amount) => `#${new THREE.Color(color).offsetHSL(0, 0, amount).getHexString()}`

// Turning wheels: [ x, radius, side ], in metres of their car
export const DRIVERS = [ - 1.35, 0.5, 2.35 ].flatMap(x => [ - 1, 1 ].map(side => [ x, 0.86, side ])).concat([ - 1, 1 ].map(side => [ 4.05, 0.46, side ]))
export const TRUCKS = [ - 3.55, - 2.35, 2.35, 3.55 ].flatMap(x => [ - 1, 1 ].map(side => [ x, 0.44, side ]))
export const CRANK = 0.4

// One wheel of radius 1, its axle along z
export const buildWheel = () => mergeGeometries([
    round(new THREE.TorusGeometry(0.9, 0.11, 4, 18), STEEL), pipe(0.24, 0.3, 10, BRASS, [ 0, 0, 0 ], Z),
    ...Array.from({ length: 5 }, (_, i) => box(1.7, 0.13, 0.12, RED, [ 0, 0, 0 ], [ 0, 0, i * Math.PI / 5 ])), box(0.62, 0.34, 0.15, RED, [ - 0.5, 0, 0 ])
])
// The rod over the three large wheels, and the one to the cylinder
export const buildRod = () => mergeGeometries([ box(4.1, 0.17, 0.1, STEEL), ...[ - 1.85, 0, 1.85 ].map(x => pipe(0.17, 0.16, 10, BRASS, [ x, 0, 0 ], Z)) ])

export const buildEngine = () =>
{
    const y = 2.62
    return mergeGeometries([
        // Boiler, with bands of brass and a darker smoke box in front
        pipe(1.12, 5.1, 28, '#4a3b57', [ 1, y, 0 ]), pipe(1.2, 1.15, 28, IRON, [ 4.05, y, 0 ]), ring(1.17, 0.06, BRASS, [ 4.62, y, 0 ], [ 0, Math.PI / 2, 0 ]),
        round(new THREE.SphereGeometry(1.02, 22, 8, 0, Math.PI * 2, 0, Math.PI / 2), IRON, [ 4.6, y, 0 ], [ 0, 0, - Math.PI / 2 ], [ 1, 0.26, 1 ]),
        ...[ - 1.1, 0.2, 1.5, 2.8 ].map(x => pipe(1.145, 0.1, 28, BRASS, [ x, y, 0 ])), pipe(0.2, 0.12, 12, BRASS, [ 4.9, y, 0 ]), box(0.08, 1.3, 0.1, STEEL, [ 4.83, y, 0 ]),
        ...Array.from({ length: 12 }, (_, i) => ball(0.055, BRASS, [ 4.65, y + Math.sin(i * 0.5236) * 1.08, Math.cos(i * 0.5236) * 1.08 ])),
        // Chimney, domes, bell and whistle
        pipe(0.36, 0.9, 18, IRON, [ 4.05, 4.15, 0 ], [ 0, 0, 0 ], 0.32), pipe(0.36, 0.42, 18, IRON, [ 4.05, 4.78, 0 ], [ 0, 0, 0 ], 0.62), ring(0.6, 0.07, BRASS, [ 4.05, 5, 0 ], Z), pipe(0.5, 0.16, 18, IRON, [ 4.05, 3.78, 0 ], [ 0, 0, 0 ]), pipe(0.5, 0.03, 18, COAL, [ 4.05, 4.99, 0 ], [ 0, 0, 0 ]),
        pipe(0.46, 0.55, 18, BRASS, [ 2.15, 3.9, 0 ], [ 0, 0, 0 ]), ball(0.46, BRASS, [ 2.15, 4.17, 0 ], [ 1, 0.7, 1 ]), pipe(0.4, 0.5, 18, RED, [ 0.4, 3.86, 0 ], [ 0, 0, 0 ]), ball(0.4, RED, [ 0.4, 4.1, 0 ], [ 1, 0.6, 1 ]),
        pipe(0.2, 0.26, 12, BRASS, [ 1.3, 4.1, 0 ], [ 0, 0, 0 ], 0.1), ...both(s => [ box(0.06, 0.6, 0.06, STEEL, [ 1.3, 3.98, s * 0.26 ]) ]), box(0.06, 0.06, 0.56, STEEL, [ 1.3, 4.28, 0 ]), pipe(0.06, 0.4, 8, BRASS, [ - 0.7, 3.95, 0.2 ], [ 0, 0, 0 ]),
        // Lamp
        pipe(0.3, 0.42, 16, IRON, [ 4.4, 4.05, 0 ]), pipe(0.24, 0.03, 16, LIGHT, [ 4.625, 4.05, 0 ]), ring(0.27, 0.04, BRASS, [ 4.62, 4.05, 0 ], [ 0, Math.PI / 2, 0 ]),
        // Boards beside the boiler, rails to hold, pipes
        box(8.6, 0.34, 1.6, IRON, [ - 0.1, 1.3, 0 ]),
        ...both(s => [
            box(6.6, 0.1, 0.72, TIMBER, [ 1.5, 2.06, s * 1.45 ]), box(6.6, 0.16, 0.06, RED, [ 1.5, 2.02, s * 1.8 ]),
            pipe(0.035, 5, 6, BRASS, [ 1.3, 3.42, s * 0.96 ]), ...[ - 0.9, 0.6, 2.1, 3.6 ].map(x => ball(0.07, BRASS, [ x, 3.42, s * 0.94 ])), pipe(0.06, 3.4, 8, STEEL, [ 0.6, 2.3, s * 1.17 ]),
            // Covers over the large wheels
            ...DRIVERS.filter(([ , r, side ]) => r > 0.5 && side === s).map(([ x ]) => round(new THREE.TorusGeometry(0.98, 0.05, 4, 12, Math.PI * 0.72), RED, [ x, RAIL + 0.86, s * 1.25 ], [ 0, 0, Math.PI * 0.14 ], [ 1, 1, 4 ])),
            // Cylinders
            pipe(0.4, 1.15, 18, IRON, [ 4.05, 1.42, s * 1.6 ]), ...[ 3.46, 4.64 ].map(x => pipe(0.44, 0.1, 18, BRASS, [ x, 1.42, s * 1.6 ])), pipe(0.24, 1, 12, IRON, [ 4.05, 1.86, s * 1.6 ]), box(1.5, 0.08, 0.1, STEEL, [ 2.8, 1.62, s * 1.62 ]),
            // Steps to the cab
            ...[ 0.75, 1.1 ].map(h => box(0.7, 0.06, 0.4, STEEL, [ - 3.1, h, s * 1.65 ])), ...[ - 3.45, - 2.75 ].map(x => box(0.05, 0.8, 0.05, STEEL, [ x, 1.1, s * 1.8 ]))
        ]),
        // Cab: open windows, a roof with a curve
        box(2.8, 0.14, 3.6, IRON, [ - 3.05, 1.5, 0 ]), box(0.12, 2.5, 3.5, RED, [ - 1.7, 2.75, 0 ]), ...both(s => [ box(0.05, 0.62, 0.8, GLASS, [ - 1.62, 3.5, s * 1.15 ]), box(0.04, 0.76, 0.94, BRASS, [ - 1.635, 3.5, s * 1.15 ]) ]),
        ...both(s => [ box(2.7, 1.35, 0.1, RED, [ - 3.05, 2.2, s * 1.75 ]), ...[ - 4.35, - 3.05, - 1.76 ].map(x => box(0.13, 1.25, 0.12, RED, [ x, 3.45, s * 1.75 ])), box(2.7, 0.07, 0.2, BRASS, [ - 3.05, 2.9, s * 1.76 ]), box(1.9, 0.75, 0.04, shade(RED, - 0.07), [ - 3.05, 2.2, s * 1.81 ]), pipe(0.035, 1.5, 6, BRASS, [ - 4.42, 2.5, s * 1.86 ], [ 0, 0, 0 ]) ]),
...Array.from({ length: 9 }, (_, i) => (i - 4) * 0.165).map(a => box(3.4, 0.12, 0.54, IRON, [ - 3.05, 1.2 + Math.cos(a) * 3.1, Math.sin(a) * 3.1 ], [ a, 0, 0 ])), box(1, 0.12, 1.1, STEEL, [ - 3.05, 4.4, 0 ]),
        box(0.4, 1.5, 1.8, COAL, [ - 1.95, 2.3, 0 ]), pipe(0.36, 0.08, 14, '#ff8a3a', [ - 2.17, 2.35, 0 ]),
        // Front beam, buffers and cow catcher
        box(0.24, 0.5, 3.5, RED, [ 4.8, 1.12, 0 ]), ...both(s => [ pipe(0.13, 0.35, 10, STEEL, [ 5.05, 1.14, s * 1.25 ]), pipe(0.24, 0.08, 14, IRON, [ 5.24, 1.14, s * 1.25 ]) ]),
        ...Array.from({ length: 9 }, (_, i) => box(0.95, 0.09, 0.09, i % 2 ? RED : BRASS, [ 5.12, 0.62, (i - 4) * 0.33 ], [ 0, 0, - 0.72 ])), box(0.14, 0.14, 2.9, IRON, [ 5.42, 0.36, 0 ])
    ])
}

const buildTruck = (x) => [
    ...both(s => [ box(2, 0.2, 0.12, IRON, [ x, 0.86, s * 1.5 ]), ...[ - 0.6, 0.6 ].map(k => box(0.26, 0.3, 0.16, STEEL, [ x + k, 0.74, s * 1.5 ])), ...[ - 0.14, 0.02, 0.18 ].map(k => pipe(0.11, 0.05, 8, STEEL, [ x, 0.66 + k, s * 1.52 ], [ 0, 0, 0 ])) ]), box(0.5, 0.24, 2.9, IRON, [ x, 0.95, 0 ])
]
const buildFrame = () => [
    box(9, 0.3, 3, IRON, [ 0, 1.18, 0 ]), ...both(s => [ box(9.1, 0.24, 0.12, IRON, [ 0, 1.2, s * 1.93 ]), pipe(0.035, 4.2, 6, STEEL, [ 0, 0.78, s * 1.7 ]), ...[ - 1, 1 ].map(k => pipe(0.035, 1.05, 6, STEEL, [ k * 2.45, 0.93, s * 1.7 ], [ 0, 0, Math.PI / 2 + k * 0.35 ])) ]),
    pipe(0.3, 1.5, 12, STEEL, [ 0, 0.78, 0.5 ]), ...buildTruck(- 2.95), ...buildTruck(2.95), box(0.9, 0.16, 0.24, STEEL, [ 4.95, 0.98, 0 ]), pipe(0.14, 0.34, 8, IRON, [ 5.1, 0.98, 0 ], [ 0, 0, 0 ])
]

export const buildTender = () => mergeGeometries([
    ...buildFrame(), box(8.6, 1.75, 3.6, '#4a3b57', [ 0, 2.2, 0 ]), ...[ 1.45, 2.95 ].map(y => box(8.7, 0.1, 3.7, BRASS, [ 0, y, 0 ])),
    ...both(s => [ box(5.2, 1.05, 0.04, RED, [ 0, 2.2, s * 1.82 ]), box(4.8, 0.72, 0.05, '#4a3b57', [ 0, 2.2, s * 1.83 ]), ...Array.from({ length: 16 }, (_, i) => ball(0.045, BRASS, [ - 4.1 + i * 0.547, 2.82, s * 1.8 ])) ]),
    // A hill of coal
    ...Array.from({ length: 46 }, (_, i) =>
    {
        const x = ((i * 7.31) % 7.4) - 3.7, z = ((i * 3.77) % 2.9) - 1.45, size = 0.42 + (i * 0.37 % 1) * 0.3
        return part(new THREE.DodecahedronGeometry(size, 0), i % 3 ? COAL : '#382c42', [ x, 3 + 0.75 * (1 - (x / 4.4) ** 2) * (1 - (z / 2) ** 2), z ], [ i, i * 2, 0 ])
    })
])

// Flat enough to ride on, with rounded edges
const buildRoof = () => [
    ...Array.from({ length: 16 }, (_, k) => box(0.56, 0.12, HALF * 2 - 0.5, shade('#ecd9bd', ((k * 7) % 5 - 2) * 0.012), [ - 4.35 + k * 0.58, ROOF - 0.06, 0 ])),
    ...both(s => [ box(9.4, 0.1, 0.42, '#d9bf9c', [ 0, ROOF - 0.1, s * (HALF - 0.12) ], [ s * 0.35, 0, 0 ]), box(9.4, 0.14, 0.08, BRASS, [ 0, ROOF - 0.2, s * (HALF + 0.06) ]),
        // Railing
        box(9.5, 0.08, 0.08, BRASS, [ 0, ROOF + 0.5, s * HALF ]), box(9.5, 0.05, 0.05, STEEL, [ 0, ROOF + 0.25, s * HALF ]), ...Array.from({ length: 6 }, (_, k) => box(0.08, 0.62, 0.08, IRON, [ - 4.6 + k * 1.84, ROOF + 0.22, s * HALF ])) ]),
    box(1.2, 0.09, 1.7, STEEL, [ 5, ROOF - 0.05, 0 ])
]
// Ladder and brake wheel at the ends
const buildEnds = (dark) => both(e => [
    ...[ - 0.25, 0.25 ].map(z => box(0.06, 1.9, 0.06, STEEL, [ e * 4.55, 2.15, 1.15 + z ])), ...[ 0, 1, 2, 3, 4 ].map(k => box(0.06, 0.05, 0.5, STEEL, [ e * 4.55, 1.4 + k * 0.38, 1.15 ])),
    ring(0.3, 0.04, BRASS, [ e * 4.62, 2.6, - 1 ], [ 0, Math.PI / 2, 0 ]), box(0.06, 0.6, 0.05, BRASS, [ e * 4.6, 2.6, - 1 ]), box(0.1, 1.6, 0.9, dark, [ e * 4.42, 2.1, 0 ])
])

// "index" counts from the safe, 0, to the last one. "side" is where the chimney stands
export const buildWagon = (index, side) =>
{
    const [ colour, dark ] = LIVERIES[index % LIVERIES.length]
    const parts = [ ...buildFrame(), ...buildRoof(), ...buildEnds(index ? dark : IRON) ]
    if(index === 0)
    {
        // Armoured, with the safe on top
        parts.push(box(8.7, 1.75, 3.7, '#5b4d69', [ 0, 2.2, 0 ]), ...both(s => [
            ...[ - 3.6, - 1.8, 0, 1.8, 3.6 ].map(x => box(0.26, 1.75, 0.1, IRON, [ x, 2.2, s * 1.88 ])), ...[ 1.5, 2.9 ].map(y => box(8.7, 0.18, 0.12, BRASS, [ 0, y, s * 1.88 ])),
            ...[ - 2.7, - 0.9, 0.9, 2.7 ].flatMap(x => [ box(0.8, 0.26, 0.06, COAL, [ x, 2.5, s * 1.87 ]), ...[ - 0.6, 0.6 ].map(k => ball(0.06, BRASS, [ x + k, 1.8, s * 1.87 ])) ])
        ]))
        const y = ROOF + 0.72
        parts.push(box(1.5, 1.35, 1.6, IRON, [ 3.4, y, 0 ]), box(1.62, 0.1, 1.72, BRASS, [ 3.4, y + 0.66, 0 ]), box(1.62, 0.1, 1.72, BRASS, [ 3.4, y - 0.66, 0 ]), box(0.08, 1.05, 1.3, '#5b4d69', [ 2.63, y, 0 ]), pipe(0.3, 0.1, 18, BRASS, [ 2.55, y, 0.15 ]), ...[ 0, 1, 2 ].map(i => box(0.05, 0.86, 0.07, STEEL, [ 2.49, y, 0.15 ], [ i * Math.PI / 3, 0, 0 ])), ...both(s => [ pipe(0.06, 0.22, 8, BRASS, [ 2.64, y + s * 0.38, - 0.6 ], [ 0, 0, 0 ]) ]))
    }
    else
    {
        if(index % 2)
        {
            // Goods: boards, ribs of iron and a sliding door
            parts.push(box(8.6, 1.7, 3.6, dark, [ 0, 2.2, 0 ]), ...both(s => [
                ...Array.from({ length: 17 }, (_, k) => box(0.47, 1.7, 0.08, shade(colour, ((k * 11) % 7 - 3) * 0.012), [ - 4.08 + k * 0.51, 2.2, s * 1.83 ])),
                ...[ - 4.2, - 2.6, 2.6, 4.2 ].map(x => box(0.14, 1.74, 0.1, IRON, [ x, 2.2, s * 1.89 ])), box(2.3, 1.62, 0.08, shade(colour, 0.07), [ 0, 2.18, s * 1.91 ]),
                ...[ 1.45, 2.9 ].map(y => box(2.3, 0.14, 0.1, CREAM, [ 0, y, s * 1.94 ])), ...[ - 1.08, 1.08 ].map(x => box(0.14, 1.6, 0.1, CREAM, [ x, 2.18, s * 1.94 ])), ...[ - 1, 1 ].map(k => box(2.45, 0.11, 0.07, CREAM, [ 0, 2.18, s * 1.94 ], [ 0, 0, k * 0.56 ])),
                box(5.6, 0.08, 0.14, STEEL, [ 0.9, 3, s * 1.94 ]), ...[ - 3.4, 3.4 ].map(x => box(0.95, 0.5, 0.05, CREAM, [ x, 2.35, s * 1.89 ]))
            ]))
        }
        else
        {
            // Passengers: lit windows in frames
            parts.push(box(8.6, 1.7, 3.6, colour, [ 0, 2.2, 0 ]), ...both(s => [
                box(8.62, 0.62, 0.06, dark, [ 0, 1.66, s * 1.81 ]), box(8.7, 0.07, 0.1, BRASS, [ 0, 2, s * 1.83 ]), box(8.7, 0.07, 0.1, BRASS, [ 0, 2.94, s * 1.83 ]),
                ...Array.from({ length: 6 }, (_, k) => k * 1.28 - 3.2).flatMap(x => [ box(0.92, 0.78, 0.05, CREAM, [ x, 2.48, s * 1.82 ]), box(0.76, 0.62, 0.06, GLASS, [ x, 2.48, s * 1.835 ]), box(0.76, 0.2, 0.07, RED, [ x, 2.69, s * 1.84 ]), box(0.05, 0.62, 0.08, CREAM, [ x, 2.48, s * 1.84 ]) ]),
                box(0.5, 1.5, 0.06, dark, [ - 4.05, 2.15, s * 1.82 ]), box(0.32, 0.5, 0.07, GLASS, [ - 4.05, 2.5, s * 1.83 ])
            ]))
        }
        // Chimney of the stove
        const z = side * 1.65
        parts.push(box(0.92, 0.12, 0.92, IRON, [ 1.7, ROOF + 0.06, z ]), pipe(0.34, 0.5, 14, dark, [ 1.7, ROOF + 0.32, z ], [ 0, 0, 0 ]), pipe(0.52, 0.12, 14, IRON, [ 1.7, ROOF + 0.62, z ], [ 0, 0, 0 ], 0.3), pipe(0.38, 0.06, 14, BRASS, [ 1.7, ROOF + 0.5, z ], [ 0, 0, 0 ]))
    }
    return mergeGeometries(parts)
}
