import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { attribute, cameraPosition, color, Fn, mix, normalWorld, positionLocal, positionWorld, reflect, smoothstep, texture, uniform, vec2, vec3 } from 'three/tsl'
import { Game } from '../Game.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'
import { pictures } from './Wild.js'
import { CARS } from '../../data/offroad.js'

/**
 * Cars of the off-road game, from scripts/models.py: with all details for the garage, light for the ride, lighter for the others.
 * They stand on y = 0, forward is +x. "ink" is the colour (sRGB, alpha: how much of it is paint), "look" is gloss, metal, shade, light
 */
export const RADIUS = 0.46
// The bike is drawn 1.2 times as big as a real one, for the camera. Next to it the cars need the same
export const SIZE = 1.3
export const getWheels = (name) => { const [ x, z ] = CARS[name].place; return [ [ x, z ], [ x, - z ], [ - x, z ], [ - x, - z ] ] }
export const PAINTS = [ '#c9301c', '#e39a1b', '#2766a8', '#4a6b35', '#dcd8cd', '#3a3e44', '#aab2ba' ]
export const LOOSE = [ 'bar', 'load', 'spare' ]         // Tear off in this order

const VERSION = 3
const loads = new Map()
const cars = {}

// "kind" is '' for the ride, '-far' for the others and '-studio' for the garage
const load = (names, kind) => Promise.all(names.map((name) =>
{
    const key = name + kind
    if(!loads.has(key))
        loads.set(key, Game.getInstance().resourcesLoader.load([ [ 'car', `vehicle/${key}.glb?cb=${VERSION}`, 'gltf' ] ]).then(({ car }) =>
        {
            const parts = cars[key] = {}
            for(const part of [ 'body', 'wheel', ...LOOSE ])
            {
                const { index, attributes } = car.scene.getObjectByName(part).geometry
                const geometry = parts[part] = new THREE.BufferGeometry()
                geometry.setIndex(index)
                geometry.setAttribute('position', attributes.position)
                geometry.setAttribute('normal', attributes.normal)
                geometry.setAttribute('ink', attributes.color)
                geometry.setAttribute('look', attributes.color_1)
            }
            parts.mirrored = parts.wheel.clone().rotateY(Math.PI)       // Its outer side looks to +z
        }).catch((error) => { loads.delete(key); throw error }))
    return loads.get(key)
}))
// The one that is driven, and the others from far
export const loadCars = (name) => Promise.all([ load([ name ], ''), load(Object.keys(CARS), '-far') ])
export const loadLightCar = (name) => load([ name ], '-far')
export const loadStudioCar = (name) => load([ name ], '-studio')

export const getCar = (name, kind = '') => cars[name + kind]

// Stands in until the files are there, with the same attributes
export const getEmpty = () =>
{
    const geometry = new THREE.BoxGeometry(0.01, 0.01, 0.01), { count } = geometry.attributes.position
    geometry.deleteAttribute('uv')
    for(const name of [ 'ink', 'look' ])
        geometry.setAttribute(name, new THREE.BufferAttribute(new Uint8Array(count * 4), 4, true))
    return geometry
}

const painted = (geometry, paint) =>
{
    const { ink } = geometry.attributes, c = new THREE.Color(paint).getHex()
    for(let i = 0; i < ink.count; i++)
        if(ink.array[i * 4 + 3] > 127)
            ink.array.set([ c >> 16 & 255, c >> 8 & 255, c & 255, 0 ], i * 4)
    return geometry
}

// For the others: the body and two kinds of wheels, see OtherCar.js
export const buildParts = (paint = PAINTS[0], name = 'ridge', isFine = false) =>
{
    const car = isFine && getCar(name) || getCar(name, '-far')
    if(!car)
        return { body: getEmpty(), wheel: getEmpty(), mirrored: getEmpty() }
    return { body: painted(mergeGeometries([ car.body, ...LOOSE.map(part => car[part]) ]), paint), wheel: painted(car.wheel.clone(), paint), mirrored: painted(car.mirrored.clone(), paint) }
}

// In one piece and with its own paint, standing. "height" is that of the ground
export const buildTruck = (paint = PAINTS[0], name = 'ridge', height = 0) =>
{
    const car = getCar(name, '-far')
    if(!car)
        return getEmpty()
    const geometry = mergeGeometries([ car.body, ...LOOSE.map(part => car[part]), ...getWheels(name).map(([ x, z ]) => (z > 0 ? car.wheel : car.mirrored).clone().translate(x, RADIUS, z)) ])
    return painted(geometry, paint).scale(SIZE, SIZE, SIZE).translate(0, height, 0)
}

/**
 * A tyre under load. Metal doesn't bend: only the rubber between the rim and the ground gives way, on the side where it stands, and
 * bulges there. "flat" is how far it is pressed in, "roll" how far the wheel has turned, "foot" the way to the ground
 */
const RIM = 0.6
const each = (read) => uniform(0).onObjectUpdate(({ object }) => read(object.userData) ?? 0)
export const getTyrePosition = () => Fn(() =>
{
    const flat = each(({ flat }) => flat), roll = each(({ roll }) => roll), foot = each(({ foot }) => foot)
    const p = positionLocal.toVar(), rim = RADIUS * RIM
    // Down, as the wheel itself sees it while it turns
    const angle = foot.sub(roll).sub(Math.PI / 2).toVar(), down = vec2(angle.cos(), angle.sin()).toVar(), side = vec2(down.y.negate(), down.x).toVar()
    const high = p.xy.dot(down).toVar(), wide = p.xy.dot(side).toVar()
    const edge = wide.mul(wide).oneMinus().add(RADIUS * RADIUS - 1).max(rim * rim).sqrt().toVar(), ground = flat.oneMinus().mul(RADIUS)
    const k = high.sub(rim).div(edge.sub(rim).max(0.001)).clamp(0, 1).toVar(), pressed = edge.sub(ground).max(0).toVar()
    const isRubber = p.xy.length().greaterThan(rim).and(high.greaterThan(rim))
    const give = isRubber.select(k.mul(pressed), 0)
    const bulge = isRubber.select(k.mul(k.oneMinus()).mul(4).mul(pressed).mul(1.1), 0)
    return vec3(p.xy.sub(down.mul(give)), p.z.add(p.z.sign().mul(bulge)))
})()

export const dirt = uniform(0.08)
export const paint = uniform(new THREE.Color(PAINTS[0]))
export const getInk = () => { const ink = attribute('ink', 'vec4'); return mix(ink.rgb.max(0).pow(2.2), paint, ink.a.step(0.5)) }

let material = null
// "positionNode" is for the car that is driven, whose axles move: a second material, with the same paint
export const getCarMaterial = (positionNode = null) =>
{
    if(material && !positionNode)
        return material
    const { fog, lighting } = Game.getInstance()
    const look = attribute('look', 'vec4'), gloss = look.x, metal = look.y, open = look.z
    const spots = texture(pictures.detail, positionLocal.xy.mul(0.23).add(positionLocal.z.mul(0.11))).rg
    const low = smoothstep(1.55, 0.5, positionLocal.y)
    const cover = smoothstep(0.32, 0.62, spots.g.mul(0.55).add(low.mul(0.35)).add(dirt.mul(0.75)).sub(0.28)).mul(smoothstep(0, 0.12, dirt)).mul(0.93)
    const n = normalWorld, view = cameraPosition.sub(positionWorld).normalize(), mirrored = reflect(view.negate(), n)
    const edge = n.dot(view).clamp(0, 1).oneMinus().pow(5)
    const sky = mix(vec3(0.13, 0.12, 0.09), fog.color.mul(1.15), mirrored.y.smoothstep(- 0.08, 0.22))
    const sun = mirrored.dot(lighting.directionUniform).max(0)
    const ink = getInk()
    const mirror = mix(vec3(edge.mul(0.75).add(0.05)), ink, metal.mul(0.8))
    const shine = sky.mul(mirror).mul(gloss.mul(gloss)).add(sun.pow(gloss.mul(110).add(8)).mul(gloss.pow(3)).mul(1.5)).mul(cover.oneMinus()).mul(open.mul(0.7).add(0.3))
    const base = mix(ink.mul(metal.mul(0.45).oneMinus()), mix(color('#4a3422'), color('#7a5b3c'), spots.g), cover).mul(open.mul(0.8).add(0.2))
    const made = new MeshDefaultMaterial({ colorNode: base.add(shine).add(ink.mul(look.w).mul(cover.oneMinus()).mul(1.2)), hasWater: false })
    if(positionNode)
        made.positionNode = positionNode
    else
        material = made
    return made
}
