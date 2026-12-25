import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { attribute, cameraPosition, color, float, Fn, mix, normalWorld, normalWorldGeometry, positionLocal, positionView, positionWorld, smoothstep, texture, uv, varying, vec2, vec3, vertexColor } from 'three/tsl'
import { Game } from '../Game.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'

/**
 * What makes the off-road maps look like a real forest: ground with stones, ruts and wet mud, leaves instead of blocks, stones that are not round.
 * The pictures are made by scripts/detail.py and scripts/leaves.py
 */

// Empty at first, so the start of the page does not wait for them
const picture = (file, change) => Object.assign(new THREE.Texture(), { flipY: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, ...change, userData: { file } })
export const pictures = {
    detail: picture('terrain/detail.webp?cb=1', { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 4 }),
    leaves: picture('terrain/leaves.webp?cb=1', { anisotropy: 2 }),
    peak: picture('terrain/peak.webp?cb=1', { generateMipmaps: false, minFilter: THREE.LinearFilter })
}
let loading = null
export const loadPictures = () => loading ??= Promise.all(Object.values(pictures).map(async (texture) =>
{
    texture.image = await new THREE.ImageLoader().loadAsync(texture.userData.file)
    texture.needsUpdate = true
})).catch((error) => { loading = null; throw error })

// Daylight below trees, instead of the violet shade of the island
export const daylight = { lightColor: new THREE.Color('#fff0d6'), lightIntensity: 1.32, shadowColor: new THREE.Color('#7c8a94') }

// The same on the mountain, with a clear sky
// A clear night with a moon: dark enough for the lamps of the car
export const moonLight = { lightColor: new THREE.Color('#8fa9e8'), lightIntensity: 0.34, shadowColor: new THREE.Color('#1a2340'), fogColorA: new THREE.Color('#0b1222'), fogColorB: new THREE.Color('#141d33') }
export const mountainLight = { ...daylight, lightIntensity: 1.35, shadowColor: new THREE.Color('#74839c'), fogColorA: new THREE.Color('#b9d2e6'), fogColorB: new THREE.Color('#dfe6e6') }

export const GRASS = [ '#46652a', '#7c8c3a', '#6d5a34' ]

/**
 * "p" on the ground, "away" metres to the middle of the trail (up to 8), "wet" 0 to 1, "stone" 0 to 1 bare rock.
 * Gives the colour of the ground
 */
export const wildGround = ({ p, away, wet = float(0), stone = float(0), sand = float(0), snow = float(0) }) => Fn(() =>
{
    const game = Game.getInstance()
    const map = pictures.detail
    const near = texture(map, p.mul(0.19)).rgb.toVar(), far = texture(map, p.mul(0.031).add(0.37)).rgb.toVar()
    // Light from the side on the small things
    const relief = game.quality.isMobile ? vec3(0) : near.sub(texture(map, p.mul(0.19).add(game.lighting.directionUniform.xz.mul(0.006))).rgb).mul(1.1).toVar()

    const patch = smoothstep(0.25, 0.7, far.r)
    const grass = mix(color(GRASS[0]), color(GRASS[1]), patch).mul(near.r.mul(0.95).add(0.42)).toVar()
    grass.assign(mix(grass, color(GRASS[2]).mul(near.r.mul(0.8).add(0.45)), smoothstep(0.52, 0.72, far.g).mul(0.7)))
    grass.mulAssign(relief.r.add(1))

    const earth = mix(color('#5b4029'), color('#a37d57'), near.g.mul(0.75).add(far.g.mul(0.35))).toVar()
    const mud = mix(color('#2e2015'), color('#5e452e'), near.g.mul(0.55).add(far.g.mul(0.3))).toVar()
    const way = smoothstep(3.75, 2.75, away.add(near.g.sub(0.5).mul(1.3)).add(far.r.sub(0.4).mul(1.5))).toVar()
    // Two ruts, and what still grows between them
    const rut = away.sub(0.84).div(0.34).pow(2).negate().exp().mul(way).toVar()
    earth.assign(mix(earth, grass, smoothstep(0.42, 0.12, away.add(near.r.mul(0.25))).mul(0.65).mul(wet.oneMinus())))
    const ground = mix(earth, mud, wet.clamp(0, 1)).mul(rut.mul(0.34).oneMinus()).toVar()
    ground.mulAssign(relief.g.mul(1.5).add(1))

    const rock = mix(color('#4c4a44'), color('#9b958a'), near.b.mul(0.7).add(far.b.mul(0.4)).sub(0.05)).mul(relief.b.mul(1.6).add(1)).toVar()
    rock.assign(mix(rock, grass, smoothstep(0.5, 0.75, far.r.mul(0.6).add(near.r.mul(0.4))).mul(0.45)))
    const result = mix(grass, color('#b89d72').mul(near.g.mul(0.5).add(0.7)), sand.clamp(0, 1)).toVar()
    result.assign(mix(result, rock, smoothstep(0.35, 0.65, stone.add(near.b.sub(0.55).mul(0.5)))))
    result.assign(mix(result, vec3(0.82, 0.87, 0.95).mul(near.g.mul(0.12).add(far.r.mul(0.1)).add(0.86)), snow))
    // On rock the way is worn rock, in snow pressed snow
    const worn = mix(ground, rock.mul(0.86), stone.mul(0.8).clamp(0, 1))
    result.assign(mix(result, mix(worn, mix(vec3(0.6, 0.67, 0.78), ground, rut.mul(0.55).add(0.12)), snow), way))

    // Water stands in the ruts and in the holes, with the sky in it
    const pool = smoothstep(0.46, 0.6, far.g.oneMinus().mul(0.62).add(rut.mul(0.3)).sub(near.g.mul(0.18))).mul(smoothstep(0.55, 1, wet)).mul(way).toVar()
    const flat = cameraPosition.sub(positionWorld).normalize().y.clamp(0, 1).oneMinus().pow(2)
    result.assign(mix(result, mix(color('#2a2117'), game.fog.color.mul(0.9), flat.mul(0.75).add(0.12)), pool.mul(0.9)))
    return result
})()

let leafMaterial = null

// One material for all leaves. "color" on the corners, "tint" for each plant, "sway" is how far the wind moves it
export const getLeafMaterial = () =>
{
    if(leafMaterial)
        return leafMaterial
    const game = Game.getInstance()
    const leaf = texture(pictures.leaves, uv())
    // The sun shines through the upper leaves
    const top = varying(normalWorldGeometry.y).smoothstep(- 0.3, 0.9)
    leafMaterial = new MeshDefaultMaterial({
        colorNode: vertexColor().rgb.mul(attribute('tint', 'vec3')).mul(leaf.g.mul(1.5).add(0.16)).mul(top.mul(0.45).add(0.72)),
        normalNode: varying(normalWorldGeometry).normalize(),
        // They open before the camera
        alphaNode: leaf.r.sub(0.4).mul(positionView.z.negate().smoothstep(1.6, 4.5).mul(1.2).sub(0.1)),
        side: THREE.DoubleSide, shadowSide: THREE.DoubleSide, hasWater: false, hasLightBounce: false, isTurned: false
    })
    const sway = game.wind.offsetNode(positionLocal.xz.mul(0.6)).mul(attribute('sway', 'float'))
    leafMaterial.positionNode = positionLocal.add(vec3(sway.x, sway.length().mul(- 0.25), sway.y))
    leafMaterial.maskShadowNode = texture(pictures.leaves, uv()).r.greaterThan(0.45)
    return leafMaterial
}

// Always the same numbers, so that every visit looks alike
const random = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
const CELL = { sprig: [ 0, 0 ], palm: [ 1, 0 ], fern: [ 0, 1 ], pine: [ 1, 1 ] }
const EDGE = 8 / 1024

const finish = (position, normal, place, colour, sway, index) =>
{
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(place, 2))
    g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3))
    g.setAttribute('sway', new THREE.Float32BufferAttribute(sway, 1))
    g.setIndex(index)
    return g
}

// Leaves around some centres [ x, y, z, radius ], darker inside and below
export const crown = (centres, { cards = 20, size = 0.8, colours = [ '#3f6a2a', '#5d8a34', '#4c7a3a' ], flat = 0.7, sway = 0.3, seed = 7 } = {}) =>
{
    const r = random(seed), position = [], normal = [], place = [], colour = [], move = [], index = []
    const quaternion = new THREE.Quaternion(), out = new THREE.Vector3(), corner = new THREE.Vector3(), forward = new THREE.Vector3(0, 0, 1), c = new THREE.Color()
    const [ cu, cv ] = CELL.sprig
    for(const [ x, y, z, radius ] of centres)
        for(let i = 0; i < cards; i++)
        {
            const a = i * 2.39996 + r() * 0.6, up = 1 - (i + 0.5) / cards * 1.75, flatness = Math.sqrt(Math.max(0, 1 - up * up)), far = 0.68 + r() * 0.34
            out.set(Math.cos(a) * flatness, up, Math.sin(a) * flatness)
            // Lies half on the outside of the crown, half anywhere
            quaternion.setFromUnitVectors(forward, corner.copy(out).add({ x: r() - 0.5, y: r() * 0.9, z: r() - 0.5 }).normalize()).multiply(new THREE.Quaternion().setFromAxisAngle(forward, r() * 6.28))
            const n = position.length / 3, s = size * radius * (0.8 + r() * 0.5)
            c.set(colours[Math.floor(r() * colours.length)]).multiplyScalar((0.62 + (up + 0.75) * 0.3) * (0.88 + r() * 0.26))
            for(const [ u, v ] of [ [ 0, 0 ], [ 1, 0 ], [ 1, 1 ], [ 0, 1 ] ])
            {
                corner.set((u - 0.5) * s * 2, (v - 0.5) * s * 2, 0).applyQuaternion(quaternion)
                position.push(x + out.x * radius * far + corner.x, y + out.y * radius * far * flat + corner.y, z + out.z * radius * far + corner.z)
                corner.multiplyScalar(0.35 / s).add(out).setY(corner.y + 0.25).normalize()
                normal.push(corner.x, corner.y, corner.z)
                place.push((cu + EDGE + u * (1 - EDGE * 2)) / 2, (cv + EDGE + v * (1 - EDGE * 2)) / 2)
                colour.push(c.r, c.g, c.b)
                move.push(sway)
            }
            index.push(n, n + 1, n + 2, n, n + 2, n + 3)
        }
    return finish(position, normal, place, colour, move, index)
}

// Long leaves that rise and hang down. "list" are { x, y, z, angle, length, width, rise, hang, colour }
export const fronds = (list, kind = 'palm', { steps = 4, sway = 0.25, fold = 0.18 } = {}) =>
{
    const position = [], normal = [], place = [], colour = [], move = [], index = [], c = new THREE.Color(), [ cu, cv ] = CELL[kind]
    for(const { x = 0, y = 0, z = 0, angle, length, width, rise = 0.7, hang = 1.6, colour: tone } of list)
    {
        const cos = Math.cos(angle), sin = Math.sin(angle), n = position.length / 3
        c.set(tone)
        let along = 0, high = 0
        for(let i = 0; i <= steps; i++)
        {
            const t = i / steps, tilt = rise - hang * t
            if(i)
            {
                along += Math.cos(tilt + hang / steps / 2) * length / steps
                high += Math.sin(tilt + hang / steps / 2) * length / steps
            }
            for(const side of [ - 1, 0, 1 ])
            {
                const w = side * width / 2, drop = side ? - width * fold : 0
                position.push(x + cos * along - sin * w, y + high + drop, z + sin * along + cos * w)
                const nx = - Math.sin(tilt) * 0.6
                corner.set(cos * nx - sin * side * 0.35, 1, sin * nx + cos * side * 0.35).normalize()
                normal.push(corner.x, corner.y, corner.z)
                place.push((cu + EDGE + t * (1 - EDGE * 2)) / 2, (cv + EDGE + (side / 2 + 0.5) * (1 - EDGE * 2)) / 2)
                const light = 0.72 + t * 0.4
                colour.push(c.r * light, c.g * light, c.b * light)
                move.push(sway * t)
            }
            if(i)
                for(const k of [ 0, 1 ])
                {
                    const a = n + (i - 1) * 3 + k
                    index.push(a, a + 3, a + 1, a + 1, a + 3, a + 4)
                }
        }
    }
    return finish(position, normal, place, colour, move, index)
}
const corner = new THREE.Vector3()

export const leafy = (...pieces) => mergeGeometries(pieces)

// Stone with flat faces, broken edges and moss on top. Same attributes as in Props.js
export const wildRock = (radius, position = [ 0, 0, 0 ], scale = [ 1, 1, 1 ], { seed = 3, moss = 0.6, detail = 2, dark = '#5f5b54', light = '#a39c90', green = '#5d6f33' } = {}) =>
{
    const g = new THREE.IcosahedronGeometry(1, detail), at = g.attributes.position, r = random(seed * 7919 + 13), v = new THREE.Vector3()
    // Cut by some planes, like stone that broke
    const cuts = Array.from({ length: 11 }, () => [ new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), 0.7 + r() * 0.24 ])
    for(let i = 0; i < at.count; i++)
    {
        v.fromBufferAttribute(at, i)
        for(const [ side, far ] of cuts)
        {
            const over = v.dot(side) - far
            if(over > 0)
                v.addScaledVector(side, - over)
        }
        const bump = Math.sin(v.x * 7.1 + seed) * Math.sin(v.y * 8.3 + seed * 2) * Math.sin(v.z * 6.7 + seed * 3)
        v.multiplyScalar(radius * (1 + bump * 0.05))
        at.setXYZ(i, v.x * scale[0] + position[0], v.y * scale[1] + position[1], v.z * scale[2] + position[2])
    }
    g.deleteAttribute('uv')
    g.computeVertexNormals()
    const colours = new Float32Array(at.count * 3), a = new THREE.Color(dark), b = new THREE.Color(light), m = new THREE.Color(green), c = new THREE.Color()
    for(let i = 0; i < at.count; i += 3)
    {
        const up = g.attributes.normal.getY(i), y = (at.getY(i) - position[1]) / radius / scale[1]
        c.copy(a).lerp(b, THREE.MathUtils.clamp(0.42 + up * 0.25 + y * 0.22 + (r() - 0.5) * 0.3, 0, 1))
        c.lerp(m, THREE.MathUtils.smoothstep(up + (r() - 0.5) * 0.3, 0.55, 0.95) * moss)
        for(let k = 0; k < 3; k++)
            c.toArray(colours, (i + k) * 3)
    }
    g.setAttribute('color', new THREE.BufferAttribute(colours, 3))
    return g
}
