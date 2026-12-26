import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { attribute, float, Fn, mix, normalWorldGeometry, positionWorld, smoothstep, texture, varying, vec2, vec3, vertexColor } from 'three/tsl'
import { Game } from '../Game.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'
import { pictures } from './Wild.js'

/**
 * Real stones and dead wood: photo scans with a few hundred triangles each, all in one picture. Made by scripts/scans.mjs and scripts/scans.py.
 * Until they are loaded the shapes of Props.js stand there
 */
let pieces = null
const waiting = []

export const loadScans = async () =>
{
    if(pieces)
        return
    const response = await fetch('terrain/scans.bin')
    if(!response.ok)
        throw new Error('No scans')
    const buffer = await response.arrayBuffer(), length = new DataView(buffer).getUint32(0, true)
    const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, length))), base = 4 + length
    for(const piece of Object.values(head))
    {
        piece.position = new Int16Array(buffer, base + piece.position, piece.count * 3)
        piece.normal = new Int8Array(buffer, base + piece.normal, piece.count * 3)
        piece.uv = new Uint16Array(buffer, base + piece.uv, piece.count * 2)
        piece.index = new Uint16Array(buffer, base + piece.index, piece.triangles * 3)
    }
    pieces = head
    waiting.splice(0).forEach(callback => callback())
}
export const whenScans = (callback) => { pieces ? callback() : waiting.push(callback) }

// Of each land: how grey the stone is, its colour, and how much moss grows on it
const LANDS = {
    peak: { grey: 0.72, tone: [ 1.75, 1.74, 1.72 ], moss: 0.3 },
    jungle: { grey: 0.6, tone: [ 1.32, 1.36, 1.24 ], moss: 0.85 },
    savanna: { grey: 0.12, tone: [ 1.75, 1.42, 1.18 ], moss: 0.04 },
    redrock: { grey: 0.62, tone: [ 1.8, 1.16, 0.92 ], moss: 0 }
}
const WOOD = { grey: 0, tone: [ 1.5, 1.42, 1.34 ], moss: 0.2 }

// "size" is a factor for the scan as it was in nature. The scan stands on "at"
const piece = (name, at, size, turn = 0, look = {}, lean = 0) =>
{
    const { count, scale, position, normal, uv, index } = pieces[name], [ sx, sy, sz ] = Array.isArray(size) ? size : [ size, size, size ]
    const place = new Float32Array(count * 3), up = new Float32Array(count * 3), scan = new Float32Array(count * 4), colour = new Float32Array(count * 3)
    const rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(lean, turn, 0, 'YXZ')), v = new THREE.Vector3(), { grey = 0.5, tone = [ 1, 1, 1 ], moss = 0 } = look
    for(let i = 0; i < count; i++)
    {
        v.set(position[i * 3] * sx, position[i * 3 + 1] * sy, position[i * 3 + 2] * sz).multiplyScalar(scale / 32767).applyQuaternion(rotation).add({ x: at[0], y: at[1], z: at[2] }).toArray(place, i * 3)
        v.set(normal[i * 3] / sx, normal[i * 3 + 1] / sy, normal[i * 3 + 2] / sz).normalize().applyQuaternion(rotation).toArray(up, i * 3)
        scan.set([ uv[i * 2] / 65535, uv[i * 2 + 1] / 65535, moss, grey ], i * 4)
        colour.set(tone, i * 3)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(place, 3))
    g.setAttribute('normal', new THREE.BufferAttribute(up, 3))
    g.setAttribute('color', new THREE.BufferAttribute(colour, 3))
    g.setAttribute('scan', new THREE.BufferAttribute(scan, 4))
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(index), 1))
    return g
}

const chips = (count, wide, least, most) => (look) => Array.from({ length: count }, (_, i) =>
{
    const a = i * 2.39996, far = Math.sqrt((i + 0.2) / count) * wide, size = least + (i * 0.618 % 1) ** 2 * (most - least)
    return piece(i % 5 === 1 ? `stone${i % 6}` : `chip${i % 7}`, [ Math.cos(a) * far, - size * 0.18, Math.sin(a) * far ], size, i * 1.7, look)
})
const RECIPES = {
    stone: (look) => [ piece('pale', [ 0, - 0.07, 0 ], [ 1.42, 0.96, 2.45 ], 0, look), piece('chip3', [ 0.98, - 0.05, 0.55 ], 0.19, 1, look), piece('chip5', [ - 0.84, - 0.05, - 0.75 ], 0.16, 2, look) ],
    slab: (look) => [ piece('pale', [ 0, - 0.1, 0 ], [ 2, 0.97, 3.5 ], 2.4, look), piece('chip1', [ 1.35, - 0.06, 0.9 ], 0.3, 1, look), piece('chip4', [ - 1.3, - 0.06, - 0.8 ], 0.22, 2, look) ],
    crag: (look) => [ piece('crag', [ 0, - 0.35, 0 ], [ 2, 2.3, 1.75 ], 0.4, look), piece('stone0', [ 1.5, - 0.2, 0.9 ], 0.55, 1.2, look), piece('stone3', [ - 1.4, - 0.15, - 1.1 ], 0.5, 2.3, look), piece('chip2', [ 1.2, - 0.04, - 1.5 ], 0.32, 0, look), piece('chip6', [ - 1.6, - 0.04, 1 ], 0.26, 3, look) ],
    outcrop: (look) => [ piece('kopje', [ 0, - 0.5, - 0.4 ], [ 0.78, 0.82, 0.85 ], 0, look), piece('cube', [ 3, - 0.4, 0.5 ], 0.85, 0.7, look), piece('crag', [ - 3, - 0.3, 0.4 ], 1.4, 2, look), piece('stone4', [ 1.2, - 0.12, 2.3 ], 0.42, 0.4, look), piece('stone2', [ - 0.8, - 0.1, 2.4 ], 0.32, 1.4, look), piece('chip3', [ - 1.9, - 0.05, 2.1 ], 0.3, 2, look), piece('chip0', [ 2.9, - 0.05, 2 ], 0.34, 3, look) ],
    boulder: (look) => [ piece('dome', [ 0, - 0.4, 0 ], [ 0.98, 1.02, 0.95 ], 0.5, look), piece('round', [ 1.05, - 0.2, 0.5 ], [ 1.3, 1.1, 1 ], 0.8, look), piece('chip2', [ - 1, - 0.05, 0.9 ], 0.24, 0, look) ],
    kopje: (look) => [ piece('kopje', [ 0, - 0.6, 0 ], [ 0.82, 0.95, 0.95 ], 0, look), piece('cube', [ 2.7, - 0.4, 0.6 ], 1, 0.5, look), piece('dome', [ - 2.4, - 0.5, - 0.7 ], 1.1, 1.9, look), piece('crag', [ 0.6, - 0.4, - 2.4 ], 1.3, 0.9, look), piece('stone2', [ 1, - 0.1, 2.7 ], 0.5, 1, look) ],
    scree: chips(15, 1.8, 0.07, 0.42),
    pebbles: chips(7, 0.75, 0.05, 0.17),
    cairn: (look) => [ [ 'chip1', 0.66, 0 ], [ 'chip4', 0.45, 0.32 ], [ 'chip0', 0.55, 0.62 ], [ 'chip1', 0.26, 0.86 ], [ 'chip5', 0.16, 0.99 ] ].map(([ name, size, y ], i) => piece(name, [ i % 2 * 0.05, y - 0.05, 0 ], size, i * 1.7, look)),
    stump: () => [ piece('stump', [ 0, - 0.12, 0 ], [ 1.05, 1.25, 1 ], 0.4, WOOD) ],
    log: () => [ piece('branch', [ 0, - 0.1, 0 ], [ 1.9, 1.75, 2.1 ], Math.PI / 2, WOOD), piece('chip2', [ 0.5, - 0.05, 1.3 ], 0.14, 0, LANDS.peak) ],
    fallen: () => [ piece('log', [ 0, - 0.12, 0 ], [ 1.48, 0.92, 1.15 ], Math.PI / 2, WOOD) ],
    trunk: () => [ piece('log', [ 0, - 0.14, 0 ], [ 1.36, 1, 1.25 ], - Math.PI / 2, { ...WOOD, moss: 0.75, tone: [ 1.2, 1.16, 1.05 ] }) ],
    roots: () => [ piece('roots', [ 0, - 0.06, 0 ], [ 0.62, 0.14, 0.85 ], 0.3, { ...WOOD, tone: [ 1.05, 1.05, 1.05 ] }) ]
}
export const isScanned = (type) => type in RECIPES
export const buildScan = (type, land = 'peak') =>
{
    const geometry = mergeGeometries(RECIPES[type](LANDS[land])), { position, color } = geometry.attributes
    // Darker where it stands in the ground
    for(let i = 0; i < position.count; i++)
    {
        const k = 0.6 + 0.42 * THREE.MathUtils.smoothstep(position.getY(i), - 0.12, 0.6)
        color.setXYZ(i, color.getX(i) * k, color.getY(i) * k, color.getZ(i) * k)
    }
    return geometry
}

// One stone for the bed of a trail: a metre from its middle to the edge, and a metre high above the ground
export const buildStone = (name, land) =>
{
    const geometry = piece(name, [ 0, 0, 0 ], 1, 0, LANDS[land]), { position, normal, color } = geometry.attributes
    geometry.computeBoundingBox()
    const { min, max } = geometry.boundingBox, x = (min.x + max.x) / 2, z = (min.z + max.z) / 2, wide = (max.x - min.x + max.z - min.z) / 4, level = min.y + (max.y - min.y) * 0.4
    for(let i = 0; i < position.count; i++)
    {
        const y = (position.getY(i) - level) / (max.y - level), k = 0.62 + 0.4 * THREE.MathUtils.smoothstep(y, - 0.1, 0.8)
        position.setXYZ(i, (position.getX(i) - x) / wide, y, (position.getZ(i) - z) / wide)
        color.setXYZ(i, color.getX(i) * k, color.getY(i) * k, color.getZ(i) * k)
        normal.setXYZ(i, ...new THREE.Vector3(normal.getX(i), normal.getY(i) * 1.6, normal.getZ(i)).normalize().toArray())
    }
    return geometry
}

let scanMaterial = null
export const getScanMaterial = () =>
{
    if(scanMaterial)
        return scanMaterial
    scanMaterial = new MeshDefaultMaterial({
        colorNode: Fn(() =>
        {
            const scan = varying(attribute('scan', 'vec4')), p = positionWorld, n = varying(normalWorldGeometry).normalize().toVar()
            const photo = texture(pictures.scans, scan.xy).rgb.toVar(), light = photo.dot(vec3(0.3, 0.59, 0.11))
            // The grain close by, finer than the photo
            const near = texture(pictures.detail, p.xz.add(p.y.mul(0.83)).mul(0.46)).rgb.toVar()
            const result = mix(photo, vec3(light), scan.w).mul(vertexColor().rgb).mul(attribute('tint', 'vec3')).mul(near.b.mul(0.75).add(0.72)).toVar()
            const top = n.y.add(near.r.sub(0.5).mul(0.9)).add(light.sub(0.12))
            result.assign(mix(result, vec3(0.07, 0.115, 0.028).mul(near.r.mul(1.5).add(0.55)), smoothstep(0.42, 0.95, top).mul(scan.z)))
            // Snow lies on what looks up, high on NEXX Peak
            const high = smoothstep(25, 30, p.y).mul(smoothstep(112, 126, p.xz.sub(vec2(214, - 128)).length()).oneMinus())
            result.assign(mix(result, vec3(0.84, 0.89, 0.97).mul(near.g.mul(0.1).add(0.92)), smoothstep(0.5, 0.72, n.y.add(near.g.sub(0.5).mul(0.35))).mul(high)))
            return result
        })(),
        normalNode: varying(normalWorldGeometry).normalize(), hasWater: false, hasLightBounce: false
    })
    return scanMaterial
}

// Bark, boards: "grain" is the place in wood.webp and which of its pictures, for every brown piece of a prop. It runs along the piece
export const addGrain = (geometry, bark = 1) =>
{
    const { position, normal, color } = geometry.attributes, count = position.count, grain = new Float32Array(count * 3)
    geometry.setAttribute('grain', new THREE.BufferAttribute(grain, 3))
    let r = 0, g = 0, b = 0
    const middle = new THREE.Vector3(), p = new THREE.Vector3(), n = new THREE.Vector3(), f = new THREE.Vector3(), t = new THREE.Vector3()
    for(let i = 0; i < count; i++)
    {
        r += color.getX(i); g += color.getY(i); b += color.getZ(i)
        middle.add(p.fromBufferAttribute(position, i))
    }
    middle.divideScalar(count)
    // Brown or grey-brown, not painted
    if(!(r > g && g > b * 0.98 && r < g * 3.4 && r / count < 0.6))
        return geometry
    const isBoard = count === 36, low = new THREE.Vector3(Infinity, Infinity, Infinity), high = low.clone().negate()
    const spread = [ 0, 0, 0, 0, 0, 0 ]
    for(let i = 0; i < count; i++)
    {
        p.fromBufferAttribute(position, i)
        low.min(p); high.max(p)
        p.sub(middle)
        spread[0] += p.x * p.x; spread[1] += p.y * p.y; spread[2] += p.z * p.z; spread[3] += p.x * p.y; spread[4] += p.x * p.z; spread[5] += p.y * p.z
    }
    // The longest way through the piece
    const axis = new THREE.Vector3(...high.sub(low).toArray().map(v => v + 0.01))
    for(let i = 0; i < 12; i++)
        axis.set(spread[0] * axis.x + spread[3] * axis.y + spread[4] * axis.z, spread[3] * axis.x + spread[1] * axis.y + spread[5] * axis.z, spread[4] * axis.x + spread[5] * axis.y + spread[2] * axis.z).normalize()
    const side = new THREE.Vector3(Math.abs(axis.y) > 0.7 ? 1 : 0, Math.abs(axis.y) > 0.7 ? 0 : 1, 0).cross(axis).normalize(), across = side.clone().cross(axis)
    let round = 0
    for(let i = 0; i < count; i++)
        round += p.fromBufferAttribute(position, i).sub(middle).addScaledVector(axis, - p.dot(axis)).length() / count
    const wide = isBoard ? 1.3 : Math.max(0.28, round * 2), kind = isBoard ? 3 : bark, shift = (middle.x * 0.37 + middle.y * 0.61 + middle.z * 0.83) % 1
    for(let i = 0; i < count; i += 3)
    {
        n.set(0, 0, 0); f.set(0, 0, 0)
        for(let k = 0; k < 3; k++)
        {
            n.add(t.fromBufferAttribute(normal, i + k))
            f.add(t.fromBufferAttribute(position, i + k))
        }
        f.divideScalar(3)
        t.crossVectors(axis, n).normalize()
        const around = isBoard ? 0 : Math.atan2(n.dot(across), n.dot(side)) * round * (side.clone().cross(across).dot(axis) > 0 ? 1 : - 1)
        for(let k = 0; k < 3; k++)
        {
            p.fromBufferAttribute(position, i + k)
            grain.set([ (around + p.dot(t) - (isBoard ? 0 : f.dot(t))) / wide + shift, p.dot(axis) / wide / 1.6 + shift, kind ], (i + k) * 3)
        }
    }
    return geometry
}

let woodMaterial = null
// Like the one of all props, with the photo of bark or boards where "grain" says so
export const getWoodMaterial = () =>
{
    if(woodMaterial)
        return woodMaterial
    const grain = varying(attribute('grain', 'vec3')), photo = texture(pictures.wood, grain.xy).rgb
    const kind = grain.z, light = kind.greaterThan(2.5).select(photo.b, kind.greaterThan(1.5).select(photo.g, photo.r))
    woodMaterial = new MeshDefaultMaterial({ colorNode: vertexColor().rgb.mul(attribute('tint', 'vec3')).mul(mix(float(1), light.mul(light).mul(1.9).add(0.42), kind.clamp(0, 1))) })
    return woodMaterial
}
