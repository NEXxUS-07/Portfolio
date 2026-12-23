import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// Dirt bike and rider, built from primitives. Forward is +x, up is +y, right is +z.
// Origin is the physical chassis center. Materials are picked by name in Materials.js.

// Horizontal positions in the palette texture
const DARK = 0.16
const METAL = 0.191
const LIGHT = 0.129
const WHITE = 0.535
const BLACK = 0.691
const GOLD = 0.254
const ORANGE = 0.473

export const WHEEL_RADIUS = 0.52
export const FORK_ANGLE = 0.4
const SWING_PIVOT = [ - 0.12, - 0.2, 0 ]

const vec = (p) => new THREE.Vector3(...p)

const paint = (geometry, u) =>
{
    const g = geometry.index ? geometry.toNonIndexed() : geometry
    const count = g.attributes.position.count
    const uv = new Float32Array(count * 2)
    for(let i = 0; i < count; i++)
    {
        uv[i * 2] = u
        uv[i * 2 + 1] = 0.5
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
    return g
}

const place = (geometry, position = [ 0, 0, 0 ], rotation = [ 0, 0, 0 ]) =>
{
    geometry.applyMatrix4(new THREE.Matrix4().compose(vec(position), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)), new THREE.Vector3(1, 1, 1)))
    return geometry
}

const box = (size, position, rotation) => place(new THREE.BoxGeometry(...size), position, rotation)

// Tapered tube from a to b
const tube = (a, b, r0, r1 = r0, segments = 8) =>
{
    const from = vec(a), to = vec(b)
    const direction = to.clone().sub(from)
    const g = new THREE.CylinderGeometry(r1, r0, direction.length(), segments)
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize()))
    g.translate(...from.add(to).multiplyScalar(0.5))
    return g
}

const ball = (position, scale, detail = 12) =>
{
    const g = new THREE.SphereGeometry(1, detail, Math.round(detail * 0.7))
    g.scale(...scale)
    g.translate(...position)
    return g
}

// Side profile (x, y) given some thickness along z
const plate = (points, thickness, z = 0, bevel = 0.02) =>
{
    const shape = new THREE.Shape(points.map(p => new THREE.Vector2(...p)))
    const g = new THREE.ExtrudeGeometry(shape, { depth: thickness - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, steps: 1 })
    g.translate(0, 0, z - thickness / 2 + bevel)
    return g
}

// Curved mudguard: arc of a tube flattened along its radius
const fender = (radius, width, start, length) =>
{
    const outer = new THREE.CylinderGeometry(radius, radius, width, 14, 1, true, start, length)
    const inner = new THREE.CylinderGeometry(radius - 0.035, radius - 0.035, width, 14, 1, true, start, length)
    const index = inner.index.array
    for(let i = 0; i < index.length; i += 3)
        [ index[i], index[i + 2] ] = [ index[i + 2], index[i] ]
    inner.computeVertexNormals()
    const g = mergeGeometries([ outer.toNonIndexed(), inner.toNonIndexed() ])
    g.rotateX(Math.PI / 2)
    return g
}

const mirror = (create) => [ create(1), create(-1) ]

const paletteMesh = (name, list) =>
{
    const mesh = new THREE.Mesh(mergeGeometries(list.map(([ g, u ]) => paint(g, u))), new THREE.MeshStandardMaterial({ name: 'palette' }))
    mesh.name = name
    return mesh
}

// Gradient paint: uv.y goes from 0 (top) to 1 (bottom)
const paintedMesh = (name, list, top = null, bottom = null) =>
{
    const g = mergeGeometries(list.flat().map(_g => paint(_g, 0)))
    g.computeBoundingBox()
    const yMax = top ?? g.boundingBox.max.y
    const yMin = bottom ?? g.boundingBox.min.y
    const { position, uv } = g.attributes
    for(let i = 0; i < position.count; i++)
        uv.setXY(i, position.getX(i) * 0.5 + position.getZ(i) * 0.3, 1 - (position.getY(i) - yMin) / (yMax - yMin))
    g.setAttribute('uv1', uv.clone())
    const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ name: 'redGradient' }))
    mesh.name = name
    return mesh
}

const emissiveMesh = (name, material, g) =>
{
    const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ name: material }))
    mesh.name = name
    return mesh
}

const createWheel = (width) =>
{
    const wheel = new THREE.Group()
    const parts = []

    // Tyre
    const tyre = new THREE.TorusGeometry(WHEEL_RADIUS - width, width, 8, 28)
    parts.push([ tyre, BLACK ])

    // Knobs
    for(let i = 0; i < 22; i++)
    {
        const angle = i / 22 * Math.PI * 2
        for(const side of i % 2 ? [ 0 ] : [ - 1, 1 ])
        {
            const knob = new THREE.BoxGeometry(0.06, 0.075, side === 0 ? width : width * 0.62)
            knob.translate(0, WHEEL_RADIUS - 0.015 - Math.abs(side) * 0.025, side * width * 0.62)
            knob.rotateZ(angle)
            parts.push([ knob, DARK ])
        }
    }

    // Spokes
    for(let i = 0; i < 12; i++)
    {
        const angle = i / 12 * Math.PI * 2
        const r = WHEEL_RADIUS - width * 1.7
        parts.push([ tube([ 0, 0, i % 2 ? 0.05 : - 0.05 ], [ Math.cos(angle) * r, Math.sin(angle) * r, 0 ], 0.011, 0.011, 4), LIGHT ])
    }

    // Hub and discs
    const hub = new THREE.CylinderGeometry(0.07, 0.07, 0.17, 10)
    hub.rotateX(Math.PI / 2)
    parts.push([ hub, METAL ])
    const disc = new THREE.CylinderGeometry(0.17, 0.17, 0.015, 16)
    disc.rotateX(Math.PI / 2)
    disc.translate(0, 0, - 0.09)
    parts.push([ disc, LIGHT ])

    // Rim
    const rim = new THREE.TorusGeometry(WHEEL_RADIUS - width * 1.85, 0.03, 6, 28)
    parts.push([ rim, GOLD ])

    wheel.add(paletteMesh('wheel', parts))
    return wheel
}

export function createBike()
{
    const model = new THREE.Group()
    model.userData.isBike = true

    const chassis = new THREE.Group()
    chassis.name = 'chassis'
    model.add(chassis)

    // Everything that leans, pivoting on the ground
    const lean = new THREE.Group()
    lean.name = 'lean'
    chassis.add(lean)

    /**
     * Frame, engine, seat
     */
    lean.add(paletteMesh('common', [
        // Frame
        [ tube([ 0.5, 0.42, 0 ], [ 0.36, - 0.12, 0 ], 0.045), LIGHT ],
        [ tube([ 0.5, 0.45, 0 ], [ - 0.12, 0.2, 0 ], 0.045), LIGHT ],
        ...mirror(s => [ tube([ 0.36, - 0.1, 0 ], [ 0.2, - 0.44, s * 0.13 ], 0.03), LIGHT ]),
        ...mirror(s => [ tube([ 0.2, - 0.44, s * 0.13 ], [ - 0.2, - 0.42, s * 0.13 ], 0.03), LIGHT ]),
        ...mirror(s => [ tube([ - 0.2, - 0.42, s * 0.13 ], [ - 0.12, 0.22, s * 0.11 ], 0.035), LIGHT ]),
        ...mirror(s => [ tube([ - 0.12, 0.2, s * 0.1 ], [ - 0.82, 0.33, s * 0.07 ], 0.025), LIGHT ]),
        ...mirror(s => [ tube([ - 0.16, - 0.1, s * 0.12 ], [ - 0.72, 0.28, s * 0.07 ], 0.022), LIGHT ]),

        // Engine
        [ box([ 0.46, 0.3, 0.27 ], [ 0.02, - 0.24, 0 ]), METAL ],
        ...mirror(s => [ place(new THREE.CylinderGeometry(0.14, 0.14, 0.06, 14), [ - 0.02, - 0.24, s * 0.16 ], [ Math.PI / 2, 0, 0 ]), DARK ]),
        ...mirror(s => [ place(new THREE.CylinderGeometry(0.09, 0.09, 0.05, 12), [ 0.15, - 0.2, s * 0.16 ], [ Math.PI / 2, 0, 0 ]), LIGHT ]),
        ...[ 0, 1, 2, 3 ].map(i => [ box([ 0.24, 0.025, 0.25 ], [ 0.14 + i * 0.018, - 0.06 + i * 0.05, 0 ], [ 0, 0, - 0.3 ]), i % 2 ? METAL : LIGHT ]),
        [ box([ 0.17, 0.26, 0.17 ], [ 0.165, 0.02, 0 ], [ 0, 0, - 0.3 ]), DARK ],
        [ box([ 0.44, 0.04, 0.3 ], [ 0.02, - 0.45, 0 ]), ORANGE ],

        // Exhaust
        [ tube([ 0.28, 0.02, 0.04 ], [ 0.4, - 0.16, 0.13 ], 0.035), LIGHT ],
        [ tube([ 0.4, - 0.16, 0.13 ], [ 0.16, - 0.34, 0.2 ], 0.035), LIGHT ],
        [ tube([ 0.16, - 0.34, 0.2 ], [ - 0.2, - 0.1, 0.2 ], 0.035), LIGHT ],
        [ tube([ - 0.2, - 0.1, 0.2 ], [ - 0.36, 0.05, 0.19 ], 0.035, 0.055), LIGHT ],

        // Shock
        [ tube([ - 0.2, - 0.16, 0 ], [ - 0.13, 0.18, 0 ], 0.03), LIGHT ],
        [ tube([ - 0.19, - 0.1, 0 ], [ - 0.14, 0.13, 0 ], 0.06), GOLD ],

        // Seat
        [ plate([ [ 0.2, 0.44 ], [ - 0.1, 0.4 ], [ - 0.45, 0.42 ], [ - 0.8, 0.5 ], [ - 0.8, 0.43 ], [ - 0.4, 0.28 ], [ 0.12, 0.3 ] ], 0.2, 0, 0.03), BLACK ],

        // Pegs
        [ box([ 0.08, 0.03, 0.62 ], [ - 0.1, - 0.36, 0 ]), METAL ],
        [ box([ 0.03, 0.16, 0.03 ], [ 0.2, - 0.3, - 0.22 ]), LIGHT ]
    ]))

    /**
     * Bodywork
     */
    lean.add(paintedMesh('bodyPainted', [
        // Tank
        plate([ [ 0.5, 0.5 ], [ 0.42, 0.62 ], [ 0.2, 0.6 ], [ 0.05, 0.46 ], [ 0.1, 0.3 ], [ 0.42, 0.32 ] ], 0.26, 0, 0.05),
        // Shrouds
        ...mirror(s => place(plate([ [ 0.62, 0.52 ], [ 0.3, 0.54 ], [ 0.02, 0.34 ], [ 0.2, 0.22 ], [ 0.34, - 0.02 ], [ 0.46, 0.08 ], [ 0.68, 0.36 ] ], 0.05, 0, 0.012), [ 0, 0, s * 0.18 ], [ 0, s * - 0.1, 0 ])),
        // Side plates
        ...mirror(s => plate([ [ - 0.18, 0.3 ], [ - 0.72, 0.4 ], [ - 0.66, 0.26 ], [ - 0.34, 0.06 ], [ - 0.2, 0.1 ] ], 0.04, s * 0.13, 0.01)),
        // Tail
        plate([ [ - 0.6, 0.44 ], [ - 0.84, 0.5 ], [ - 1.26, 0.6 ], [ - 1.24, 0.55 ], [ - 0.86, 0.38 ], [ - 0.6, 0.32 ] ], 0.2, 0, 0.015)
    ], 0.62, - 0.05))

    // Rear lights
    lean.add(emissiveMesh('stopLights', 'emissiveOrangeRadialGradient', box([ 0.03, 0.06, 0.15 ], [ - 1.25, 0.55, 0 ])))
    lean.add(emissiveMesh('backLights', 'emissiveOrangeRadialGradient', box([ 0.03, 0.04, 0.1 ], [ - 0.92, 0.36, 0 ])))
    lean.add(emissiveMesh('blinkerLeft', 'emissiveOrangeRadialGradient', ball([ - 1.0, 0.46, - 0.17 ], [ 0.05, 0.035, 0.035 ], 8)))
    lean.add(emissiveMesh('blinkerRight', 'emissiveOrangeRadialGradient', ball([ - 1.0, 0.46, 0.17 ], [ 0.05, 0.035, 0.035 ], 8)))

    // Muffler, glows while boosting
    const energy = paletteMesh('energy', [
        [ tube([ - 0.36, 0.05, 0.19 ], [ - 0.92, 0.27, 0.19 ], 0.07, 0.085, 10), LIGHT ],
        [ tube([ - 0.92, 0.27, 0.19 ], [ - 0.97, 0.29, 0.19 ], 0.05, 0.045, 10), DARK ]
    ])
    lean.add(energy)

    /**
     * Swingarm. Rotates around its pivot to follow the rear wheel
     */
    const swingarm = new THREE.Group()
    swingarm.name = 'swingarm'
    swingarm.position.set(...SWING_PIVOT)
    swingarm.add(paletteMesh('swingarmMesh', [
        ...mirror(s => [ tube([ 0, 0, s * 0.1 ], [ - 0.82, 0, s * 0.14 ], 0.045, 0.035, 6), LIGHT ]),
        [ box([ 0.09, 0.09, 0.22 ], [ - 0.12, 0, 0 ]), METAL ],
        [ box([ 0.8, 0.02, 0.03 ], [ - 0.42, 0.08, - 0.15 ]), DARK ],
        [ box([ 0.8, 0.02, 0.03 ], [ - 0.42, - 0.06, - 0.15 ]), DARK ]
    ]))
    lean.add(swingarm)

    /**
     * Fork. Tilted, then turned around its own axis
     */
    const fork = new THREE.Group()
    fork.name = 'fork'
    fork.rotation.z = FORK_ANGLE
    lean.add(fork)

    const steering = new THREE.Group()
    steering.name = 'steering'
    fork.add(steering)

    steering.add(paletteMesh('forkUpper', [
        ...mirror(s => [ tube([ 0, 0.55, s * 0.13 ], [ 0, 1.1, s * 0.13 ], 0.04), GOLD ]),
        [ box([ 0.13, 0.05, 0.34 ], [ 0, 1.08, 0 ]), METAL ],
        [ box([ 0.13, 0.05, 0.34 ], [ 0, 0.86, 0 ]), METAL ],
        // Handlebar
        ...mirror(s => [ tube([ - 0.04, 1.12, 0 ], [ - 0.02, 1.24, s * 0.18 ], 0.02), LIGHT ]),
        ...mirror(s => [ tube([ - 0.02, 1.24, s * 0.18 ], [ - 0.12, 1.28, s * 0.36 ], 0.02), LIGHT ]),
        ...mirror(s => [ tube([ - 0.12, 1.28, s * 0.36 ], [ - 0.15, 1.28, s * 0.5 ], 0.032), BLACK ]),
        ...mirror(s => [ box([ 0.03, 0.1, 0.17 ], [ - 0.02, 1.28, s * 0.44 ]), WHITE ]),
        [ tube([ - 0.02, 1.24, - 0.17 ], [ - 0.02, 1.24, 0.17 ], 0.035), ORANGE ]
    ]))

    // Number plate with the headlight
    const plateMesh = paintedMesh('wheelPainted', [
        place(new THREE.BoxGeometry(0.05, 0.3, 0.28), [ 0.12, 1.06, 0 ], [ 0, 0, - 0.12 ])
    ])
    steering.add(plateMesh)
    steering.add(emissiveMesh('headlights', 'emissiveOrangeRadialGradient', place(new THREE.BoxGeometry(0.03, 0.1, 0.18), [ 0.155, 1.03, 0 ], [ 0, 0, - 0.12 ])))

    // Sliders, fender and wheel move together along the fork
    const slider = new THREE.Group()
    slider.name = 'slider'
    steering.add(slider)
    slider.add(paletteMesh('forkLower', [
        ...mirror(s => [ tube([ 0, 0, s * 0.13 ], [ 0, 0.62, s * 0.13 ], 0.05, 0.05), METAL ]),
        ...mirror(s => [ box([ 0.1, 0.12, 0.05 ], [ 0, 0, s * 0.13 ]), METAL ]),
        [ box([ 0.1, 0.05, 0.24 ], [ 0, 0.62, 0 ]), DARK ]
    ]))
    const frontFender = paintedMesh('wheelPainted', [ place(plate([ [ - 0.3, 0.6 ], [ 0, 0.69 ], [ 0.3, 0.64 ], [ 0.62, 0.44 ], [ 0.58, 0.44 ], [ 0.28, 0.6 ], [ 0, 0.645 ], [ - 0.28, 0.56 ] ], 0.22, 0, 0.012)) ])
    slider.add(frontFender)

    const frontWheel = createWheel(0.095)
    frontWheel.name = 'frontWheel'
    slider.add(frontWheel)

    const rearWheel = createWheel(0.115)
    rearWheel.name = 'rearWheel'
    lean.add(rearWheel)

    /**
     * Rider, standing on the pegs
     */
    const rider = new THREE.Group()
    rider.name = 'rider'
    rider.position.set(- 0.1, - 0.34, 0)
    lean.add(rider)

    const riderParts = new THREE.Group()
    riderParts.position.set(0.1, 0.34, 0)
    rider.add(riderParts)

    const hip = [ - 0.42, 0.66, 0 ]
    const neck = [ - 0.02, 1.2, 0 ]
    riderParts.add(paletteMesh('riderBody', [
        // Boots
        ...mirror(s => [ box([ 0.3, 0.1, 0.12 ], [ - 0.04, - 0.3, s * 0.27 ]), BLACK ]),
        ...mirror(s => [ tube([ - 0.12, - 0.3, s * 0.27 ], [ - 0.06, 0.06, s * 0.27 ], 0.075, 0.09), BLACK ]),
        // Legs
        ...mirror(s => [ tube([ - 0.06, 0.02, s * 0.27 ], [ 0.02, 0.34, s * 0.27 ], 0.085, 0.09), WHITE ]),
        ...mirror(s => [ ball([ 0.03, 0.35, s * 0.27 ], [ 0.105, 0.1, 0.095 ], 8), ORANGE ]),
        ...mirror(s => [ tube([ 0.02, 0.35, s * 0.26 ], [ hip[0], hip[1], s * 0.12 ], 0.095, 0.12), WHITE ]),
        [ ball(hip, [ 0.17, 0.15, 0.2 ], 10), WHITE ],
        // Gloves
        ...mirror(s => [ ball([ 0.36, 0.86, s * 0.42 ], [ 0.07, 0.06, 0.08 ], 8), BLACK ]),
        // Helmet opening, goggles, chin and peak
        [ ball([ 0.1, 1.38, 0 ], [ 0.17, 0.09, 0.155 ], 10), BLACK ],
        [ plate([ [ 0.02, 1.52 ], [ 0.36, 1.6 ], [ 0.36, 1.575 ], [ 0.06, 1.46 ] ], 0.26, 0, 0.01), WHITE ],
        [ plate([ [ 0.02, 1.3 ], [ 0.27, 1.27 ], [ 0.27, 1.21 ], [ 0.02, 1.2 ] ], 0.17, 0, 0.02), WHITE ]
    ]))

    const riderPainted = paintedMesh('wheelPainted', [
        // Torso
        tube(hip, neck, 0.17, 0.2, 10),
        ball([ neck[0], neck[1] - 0.05, 0 ], [ 0.17, 0.13, 0.24 ], 10),
        // Arms
        ...mirror(s => tube([ - 0.02, 1.14, s * 0.22 ], [ 0.12, 0.92, s * 0.46 ], 0.085, 0.07)),
        ...mirror(s => ball([ 0.12, 0.92, s * 0.46 ], [ 0.075, 0.075, 0.075 ], 8)),
        ...mirror(s => tube([ 0.12, 0.92, s * 0.46 ], [ 0.33, 0.86, s * 0.42 ], 0.07, 0.055)),
        // Helmet
        ball([ 0.02, 1.4, 0 ], [ 0.2, 0.19, 0.175 ], 14)
    ], 1.6, 0.6)
    riderParts.add(riderPainted)

    return model
}
