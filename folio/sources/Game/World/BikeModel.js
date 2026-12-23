import * as THREE from 'three/webgpu'
import { attribute, cameraPosition, color, Fn, max, mix, normalWorld, positionWorld, screenCoordinate, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl'
import { Game } from '../Game.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// The NEXXUS29 dirt bike (world/bike, made by scripts/bike.py) and its rider, built from primitives.
// Origin is the physical chassis center. Materials are picked by name in Materials.js.

// Horizontal positions in the palette texture
const DARK = 0.16
const METAL = 0.191
const LIGHT = 0.129
const WHITE = 0.535
const BLACK = 0.691
const GOLD = 0.254
const ORANGE = 0.473

// In step with scripts/bike.py
const K = 2.75
export const WHEEL_RADIUS = 0.156 * K
export const FORK_ANGLE = 0.473
export const FRONT_X = 0.34 * K
export const RIDE_Y = - 0.168 * K
export const SWING_ARM = Math.hypot(0.252, 0.08) * K
export const SWING_REST = - 0.08 * K
const SWING_PIVOT = [ - 0.095 * K, - 0.093 * K, 0 ]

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

// Bodywork is the green part of the texture, so it can be repainted
const createMaterials = (game) =>
{
    if(game.materials.list.has('bike'))
        return
    const { bikeColorTexture, bikeSurfaceTexture, bikeDecalsTexture } = game.resources
    const paint = { color: uniform(color('#ffffff')), mix: uniform(0), flames: uniform(0), stars: uniform(0) }

    const map = texture(bikeColorTexture, uv()).rgb
    const surface = texture(bikeSurfaceTexture, uv())
    const body = map.g.sub(max(map.r, map.b)).smoothstep(0.03, 0.12)
    const painted = paint.color.mul(map.g.mul(2.6).clamp(0.4, 1.2))
    const material = new MeshDefaultMaterial({ colorNode: mix(map.mul(1.3), painted, body.mul(paint.mix)), hasWater: false })

    // Highlights from the sun, sharper on metal
    const shine = (roughness, metal) => Fn(() =>
    {
        const view = cameraPosition.sub(positionWorld).normalize()
        const half = game.lighting.directionUniform.add(view).normalize()
        const gloss = roughness.oneMinus().clamp(0.05, 1)
        const spot = normalWorld.dot(half).max(0).pow(gloss.mul(90).add(6)).mul(gloss).mul(metal.mul(0.7).add(0.35))
        const rim = view.dot(normalWorld).max(0).oneMinus().pow(4).mul(0.14)
        return game.lighting.colorUniform.mul(spot.add(rim))
    })()

    const output = material.outputNode
    material.outputNode = Fn(() =>
    {
        const result = output.toVar()
        result.rgb.addAssign(shine(surface.g, surface.b))

        // Unlockable paints
        const flow = positionWorld.xy.add(vec2(positionWorld.z, game.ticker.elapsedScaledUniform.mul(- 0.35))).mul(0.45)
        const flame = texture(game.noises.voronoi, flow).r.smoothstep(0.42, 0.3)
        result.rgb.assign(mix(result.rgb, mix(color('#ff2a00'), color('#ff9c20'), flame).mul(3), flame.mul(body).mul(paint.flames)))
        const stars = texture(game.resources.behindTheSceneStarsTexture, screenCoordinate.div(256).fract()).rgb.pow(2).mul(10)
        const glow = cameraPosition.sub(positionWorld).normalize().dot(normalWorld).remapClamp(0.45, 0, 0, 1)
        result.rgb.assign(mix(result.rgb, mix(stars, color('#6053ff').mul(6), glow), body.mul(paint.stars)))
        return result
    })()
    game.materials.save('bike', material)

    const rect = attribute('_rect', 'vec4')
    const decal = texture(bikeDecalsTexture, uv())
    const decalMaterial = new MeshDefaultMaterial({ colorNode: decal.rgb, alphaNode: decal.a, transparent: true, depthWrite: false, hasWater: false, alphaTest: 0.02 })
    const decalOutput = decalMaterial.outputNode
    decalMaterial.outputNode = Fn(() =>
    {
        uv().x.lessThan(rect.x).or(uv().y.lessThan(rect.y)).or(uv().x.greaterThan(rect.z)).or(uv().y.greaterThan(rect.w)).discard()
        return vec4(decalOutput.rgb.add(shine(vec3(0.45).x, vec3(0).x)), decalOutput.a)
    })()
    decalMaterial.polygonOffset = true
    decalMaterial.polygonOffsetFactor = - 2
    decalMaterial.polygonOffsetUnits = - 2
    game.materials.save('decal', decalMaterial)

    game.materials.createGradient('greenGradient', '#7fe04c', '#12683a')
    game.materials.bikePaint = (name) =>
    {
        const choice = { orange: '#ff8a1c', white: '#ffffff', black: '#3a3a40', flames: '#c81408', abyssal: '#0b0a2a' }[name]
        paint.mix.value = choice ? 1 : 0
        if(choice)
            paint.color.value.set(choice)
        paint.flames.value = name === 'flames' ? 1 : 0
        paint.stars.value = name === 'abyssal' ? 1 : 0
    }
}

export function createBike()
{
    const game = Game.getInstance()
    createMaterials(game)

    const model = new THREE.Group()
    model.userData.isBike = true

    const chassis = new THREE.Group()
    chassis.name = 'chassis'
    model.add(chassis)

    const group = (name, parent, ...position) =>
    {
        const object = new THREE.Group()
        object.name = name
        object.position.set(...(position.length ? position : [ 0, 0, 0 ]))
        parent.add(object)
        return object
    }
    const add = (name, parent, rename = `${name}Mesh`) =>
    {
        const source = game.resources.bikeModel.scene.getObjectByName(name)
        const mesh = new THREE.Mesh(source.geometry, new THREE.MeshStandardMaterial({ name: source.material.name }))
        mesh.name = rename
        if(name.startsWith('decal'))
            mesh.renderOrder = 2
        parent.add(mesh)
    }

    // Everything that leans, pivoting on the ground
    const lean = group('lean', chassis)
    add('body', lean, 'frameMesh')
    add('decalBody', lean)
    add('energy', lean, 'energy')
    lean.add(emissiveMesh('stopLights', 'emissiveOrangeRadialGradient', box([ 0.03, 0.05, 0.12 ], [ - 1.27, 0.43, 0 ])))

    // Follows the rear wheel
    add('swingarm', group('swingarm', lean, ...SWING_PIVOT))
    add('rear', group('rearWheel', lean))

    // Fork: tilted, then turned around its own axis. The lower part slides with the wheel.
    const steering = group('steering', group('fork', lean))
    add('steering', steering)
    add('decalPlate', steering)
    steering.add(paletteMesh('tubes', mirror(s => [ tube([ - 0.03, 0.1, s * 0.137 ], [ - 0.03, 0.7, s * 0.137 ], 0.034, 0.034, 12), LIGHT ])))
    const slider = group('slider', steering)
    add('slider', slider)
    add('front', group('frontWheel', group('axle', slider)))

    /**
     * Rider, standing on the pegs
     */
    const rider = new THREE.Group()
    rider.name = 'rider'
    rider.position.set(- 0.08, - 0.27, 0)
    lean.add(rider)

    const riderParts = new THREE.Group()
    riderParts.position.set(0.08, 0.27, 0)
    rider.add(riderParts)

    const hip = [ - 0.5, 0.68, 0 ]
    const neck = [ - 0.14, 1.24, 0 ]
    const dx = - 0.12, dy = 0.05

    riderParts.add(paletteMesh('riderBody', [
        // Boots
        ...mirror(s => [ box([ 0.32, 0.1, 0.12 ], [ - 0.04, - 0.22, s * 0.35 ]), BLACK ]),
        ...mirror(s => [ tube([ - 0.13, - 0.22, s * 0.35 ], [ - 0.08, 0.12, s * 0.345 ], 0.075, 0.092, 16), BLACK ]),
        ...mirror(s => [ box([ 0.03, 0.05, 0.15 ], [ - 0.02, - 0.05, s * 0.35 ]), WHITE ]),

        // Legs
        ...mirror(s => [ tube([ - 0.08, 0.08, s * 0.345 ], [ 0.0, 0.42, s * 0.34 ], 0.088, 0.093, 16), WHITE ]),
        ...mirror(s => [ ball([ 0.01, 0.43, s * 0.34 ], [ 0.108, 0.105, 0.098 ], 16), BLACK ]),
        ...mirror(s => [ tube([ 0.0, 0.43, s * 0.335 ], [ hip[0], hip[1], s * 0.13 ], 0.098, 0.125, 16), WHITE ]),
        [ ball(hip, [ 0.17, 0.15, 0.21 ], 18), WHITE ],

        // Gloves
        ...mirror(s => [ ball([ 0.17, 0.86, s * 0.47 ], [ 0.075, 0.065, 0.085 ], 14), BLACK ]),

        // Helmet opening, goggles, chin and peak
        [ ball([ 0.1 + dx, 1.38 + dy, 0 ], [ 0.17, 0.09, 0.155 ], 18), BLACK ],
        [ plate([ [ 0.02, 1.52 ], [ 0.36, 1.6 ], [ 0.36, 1.575 ], [ 0.06, 1.46 ] ].map(([ a, b ]) => [ a + dx, b + dy ]), 0.26, 0, 0.01), WHITE ],
        [ plate([ [ 0.02, 1.3 ], [ 0.27, 1.27 ], [ 0.27, 1.21 ], [ 0.02, 1.2 ] ].map(([ a, b ]) => [ a + dx, b + dy ]), 0.17, 0, 0.02), WHITE ]
    ]))

    const riderPainted = paintedMesh('wheelPainted', [
        // Torso
        tube(hip, neck, 0.17, 0.2, 20),
        ball([ neck[0], neck[1] - 0.05, 0 ], [ 0.17, 0.13, 0.24 ], 18),
        // Arms
        ...mirror(s => tube([ neck[0], 1.18, s * 0.22 ], [ - 0.08, 0.95, s * 0.5 ], 0.085, 0.07, 14)),
        ...mirror(s => ball([ - 0.08, 0.95, s * 0.5 ], [ 0.075, 0.075, 0.075 ], 14)),
        ...mirror(s => tube([ - 0.08, 0.95, s * 0.5 ], [ 0.14, 0.87, s * 0.47 ], 0.07, 0.055, 14)),
        // Helmet
        ball([ 0.02 + dx, 1.4 + dy, 0 ], [ 0.2, 0.19, 0.175 ], 26)
    ], 1.65, 0.6)
    riderParts.add(riderPainted)

    return model
}
