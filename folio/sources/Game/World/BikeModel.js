import * as THREE from 'three/webgpu'
import { attribute, cameraPosition, color, Fn, max, mix, normalWorld, positionWorld, screenCoordinate, texture, uv, vec2, vec3, vec4 } from 'three/tsl'
import { uniform } from '../utilities/uniform.js'
import { Game } from '../Game.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'
import { Rider } from './Rider.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// The NEXXUS29 dirt bike (world/bike, made by scripts/bike.py) and its rider (world/bike, scripts/rider.py).
// Origin is the physical chassis center. Materials are picked by name in Materials.js.

// Horizontal positions in the palette texture
const LIGHT = 0.129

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

const mirror = (create) => [ create(1), create(-1) ]

const paletteMesh = (name, list) =>
{
    const mesh = new THREE.Mesh(mergeGeometries(list.map(([ g, u ]) => paint(g, u))), new THREE.MeshStandardMaterial({ name: 'palette' }))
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
    const { bikeColorTexture, bikeSurfaceTexture, bikeDecalsTexture, riderTexture } = game.resources
    const createPaint = () => ({ color: uniform(color('#ffffff')), mix: uniform(0), flames: uniform(0), stars: uniform(0) })
    const paints = { bike: createPaint(), rider: createPaint() }
    game.materials.bikePaints = paints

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

    // Lamp of the garage: turned on by Studio.js
    const lamp = uniform(0)
    game.materials.bikeLamp = lamp
    const light = (result, base) => mix(result, base.mul(cameraPosition.sub(positionWorld).normalize().dot(normalWorld).remapClamp(0, 1, 0.7, 2.1)), lamp)

    // Bike and rider: the green parts of the texture follow the chosen paints
    const createPainted = (paint, map, brightness, roughness, metal) =>
    {
        const body = map.g.sub(max(map.r, map.b)).smoothstep(0.03, 0.12)
        const painted = paint.color.mul(map.g.mul(2.6).clamp(0.4, 1.2))
        const material = new MeshDefaultMaterial({ colorNode: mix(map.mul(brightness), painted, body.mul(paint.mix)), hasWater: false })
        const output = material.outputNode
        material.outputNode = Fn(() =>
        {
            const result = output.toVar()
            result.rgb.assign(light(result.rgb, material._colorNode))
            result.rgb.addAssign(shine(roughness, metal))

            // Unlockable paints
            const flow = positionWorld.xy.add(vec2(positionWorld.z, game.ticker.elapsedScaledUniform.mul(- 0.35))).mul(0.45)
            const flame = texture(game.noises.voronoi, flow).r.smoothstep(0.42, 0.3)
            result.rgb.assign(mix(result.rgb, mix(color('#ff2a00'), color('#ff9c20'), flame).mul(3), flame.mul(body).mul(paint.flames)))
            const stars = texture(game.resources.behindTheSceneStarsTexture, screenCoordinate.div(256).fract()).rgb.pow(2).mul(10)
            const glow = cameraPosition.sub(positionWorld).normalize().dot(normalWorld).remapClamp(0.45, 0, 0, 1)
            result.rgb.assign(mix(result.rgb, mix(stars, color('#6053ff').mul(6), glow), body.mul(paint.stars)))
            return result
        })()
        return material
    }
    const surface = texture(bikeSurfaceTexture, uv())
    game.materials.save('bike', createPainted(paints.bike, texture(bikeColorTexture, uv()).rgb, 1.3, surface.g, surface.b))
    const gear = texture(riderTexture, uv())
    const gloss = gear.a.sub(0.25).div(0.75).clamp(0, 1)
    game.materials.save('rider', createPainted(paints.rider, gear.rgb, 1.15, gloss.oneMinus().max(0.12), gloss.mul(0.6)))

    const rect = attribute('_rect', 'vec4')
    game.materials.bikeDecalMask = uv().x.greaterThan(rect.x).and(uv().y.greaterThan(rect.y)).and(uv().x.lessThan(rect.z)).and(uv().y.lessThan(rect.w))
    const decal = texture(bikeDecalsTexture, uv())
    const decalMaterial = new MeshDefaultMaterial({ colorNode: decal.rgb, alphaNode: decal.a, transparent: true, depthWrite: false, hasWater: false, alphaTest: 0.02 })
    const decalOutput = decalMaterial.outputNode
    decalMaterial.outputNode = Fn(() =>
    {
        uv().x.lessThan(rect.x).or(uv().y.lessThan(rect.y)).or(uv().x.greaterThan(rect.z)).or(uv().y.greaterThan(rect.w)).discard()
        return vec4(light(decalOutput.rgb, decal.rgb).add(shine(vec3(0.45).x, vec3(0).x)), decalOutput.a)
    })()
    decalMaterial.polygonOffset = true
    decalMaterial.polygonOffsetFactor = - 2
    decalMaterial.polygonOffsetUnits = - 2
    game.materials.save('decal', decalMaterial)

    game.materials.createGradient('greenGradient', '#7fe04c', '#12683a')
    game.materials.bikePaint = (name, colour = null, part = 'bike') =>
    {
        const paint = paints[part]
        const isFactory = name === 'factory' || name === 'red' && part === 'bike'
        const choice = isFactory ? null : { orange: '#ff8a1c', white: '#ffffff', black: '#3a3a40', flames: '#c81408', abyssal: '#0b0a2a' }[name] ?? colour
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

    // Rider, standing on the pegs
    const rider = new Rider(game.resources.riderModel.scene.getObjectByName('rider').geometry, new THREE.MeshStandardMaterial({ name: 'rider' }), { position: new THREE.Vector3(FRONT_X, RIDE_Y, 0), angle: FORK_ANGLE })
    lean.add(rider.group)
    model.userData.rider = rider

    return model
}
