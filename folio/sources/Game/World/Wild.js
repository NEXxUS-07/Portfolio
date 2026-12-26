import * as THREE from 'three/webgpu'
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'
import { attribute, cameraPosition, color, float, Fn, max, mix, normalWorld, normalWorldGeometry, positionLocal, positionView, positionWorld, smoothstep, texture, uv, varying, vec2, vec3, vertexColor } from 'three/tsl'
import { Game } from '../Game.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'
import { loadTrees } from './WildTrees.js'
import { loadScans } from './Scans.js'

/**
 * What makes the off-road maps look like a real forest: ground with stones, ruts and wet mud, leaves instead of blocks, stones that are not round.
 * The pictures are made by scripts/detail.py and scripts/leaves.py
 */

// Empty at first, so the start of the page does not wait for them
const picture = (file, change) => Object.assign(new THREE.Texture(), { flipY: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, ...change, userData: { file } })
export const pictures = {
    detail: picture('terrain/detail.webp?cb=2', { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 4 }),
    leaves: picture('terrain/leaves.webp?cb=2', { anisotropy: 2 }),
    wood: picture('terrain/wood.webp', { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 4 }),
    scans: picture('terrain/scans.webp', { colorSpace: THREE.SRGBColorSpace, anisotropy: 4 }),
    peak: picture('terrain/peak.webp?cb=2', { generateMipmaps: false, minFilter: THREE.LinearFilter })
}
let loading = null
export const loadPictures = () => loading ??= Promise.all([ loadScans(), loadTrees(), ...Object.values(pictures).map(async (texture) =>
{
    const { file } = texture.userData
    texture.image = await new THREE.ImageLoader().loadAsync(texture === pictures.scans && Game.getInstance().quality.isMobile ? file.replace('scans', 'scans-small') : file)
    texture.needsUpdate = true
}) ]).catch((error) => { loading = null; throw error })

// Daylight below trees, instead of the violet shade of the island
export const daylight = { lightColor: new THREE.Color('#fff0d6'), lightIntensity: 1.32, shadowColor: new THREE.Color('#7c8a94') }

// The same on the mountain, with a clear sky
// A clear night with a moon: dark enough for the lamps of the car
export const moonLight = { lightColor: new THREE.Color('#8fa9e8'), lightIntensity: 0.34, shadowColor: new THREE.Color('#1a2340'), fogColorA: new THREE.Color('#0b1222'), fogColorB: new THREE.Color('#141d33') }
export const mountainLight = { ...daylight, lightIntensity: 1.35, shadowColor: new THREE.Color('#74839c'), fogColorA: new THREE.Color('#b9d2e6'), fogColorB: new THREE.Color('#dfe6e6') }

export const GRASS = [ '#46652a', '#7c8c3a', '#6d5a34' ]
const PALETTE = { grass: GRASS, earth: [ '#5b4029', '#a37d57' ], mud: [ '#2e2015', '#5e452e' ], rock: [ '#4c4a44', '#9b958a' ], sand: '#b89d72' }

/**
 * "p" on the ground, "away" metres to the middle of the trail (up to 8), "wet" 0 to 1, "stone" 0 to 1 bare rock.
 * Gives the colour of the ground
 */
export const wildGround = ({ p, away, wet = float(0), stone = float(0), sand = float(0), snow = float(0), colours = PALETTE, side = null }) => Fn(() =>
{
    const game = Game.getInstance()
    const map = pictures.detail
    const far = texture(map, p.mul(0.031).add(0.37)).rgb.toVar()
    // On a wall the picture lies along the wall, otherwise it is drawn out into lines
    const isWall = side ? side.y.add(far.b.sub(0.5).mul(0.12)).lessThan(0.7) : null, wall = side && side.x.abs().greaterThan(side.z.abs()).select(positionWorld.zy, positionWorld.xy)
    const at = (side ? isWall.select(wall, p) : p).mul(0.19).toVar()
    const near = texture(map, at).rgb.toVar()
    // Light from the side on the small things
    const relief = game.quality.isMobile ? vec3(0) : near.sub(texture(map, at.add(game.lighting.directionUniform.xz.mul(0.006))).rgb).mul(1.1).toVar()

    // Grains, blades and small stones under the wheels. Further away they are smaller than a pixel
    const fine = texture(map, at.mul(5.3).add(0.21)).rgb.sub(0.5).mul(positionView.z.negate().smoothstep(34, 9).mul(game.quality.isMobile ? 0.62 : 0.5)).toVar()
    near.assign(near.add(fine.mul(0.55)).clamp(0, 1))
    const patch = smoothstep(0.25, 0.7, far.r)
    const grass = mix(color(colours.grass[0]), color(colours.grass[1]), patch).mul(near.r.mul(0.95).add(0.42)).toVar()
    grass.assign(mix(grass, color(colours.grass[2]).mul(near.r.mul(0.8).add(0.45)), smoothstep(0.52, 0.72, far.g).mul(0.7)))
    grass.mulAssign(relief.r.add(1))

    const earth = mix(color(colours.earth[0]), color(colours.earth[1]), near.g.mul(0.75).add(far.g.mul(0.35))).toVar()
    const mud = mix(color(colours.mud[0]), color(colours.mud[1]), near.g.mul(0.55).add(far.g.mul(0.3))).toVar()
    const way = smoothstep(3.75, 2.75, away.add(near.g.sub(0.5).mul(1.3)).add(far.r.sub(0.4).mul(1.5))).toVar()
    // Where the hill was cut for the way its side is stone and earth, not the way itself
    isWall && way.mulAssign(isWall.select(0.3, 1))
    // Two ruts, and what still grows between them
    const rut = away.sub(0.84).div(0.34).pow(2).negate().exp().mul(way).toVar()
    earth.assign(mix(earth, grass, smoothstep(0.42, 0.12, away.add(near.r.mul(0.25))).mul(0.65).mul(wet.oneMinus())))
    const ground = mix(earth, mud, wet.clamp(0, 1)).mul(rut.mul(0.34).oneMinus()).toVar()
    ground.mulAssign(relief.g.mul(1.5).add(fine.g.mul(0.55)).add(1))

    const rock = mix(color(colours.rock[0]), color(colours.rock[1]), near.b.mul(0.7).add(far.b.mul(0.4)).sub(0.05)).mul(relief.b.mul(1.6).add(fine.b.mul(0.6)).add(1)).toVar()
    rock.assign(mix(rock, grass, smoothstep(0.5, 0.75, far.r.mul(0.6).add(near.r.mul(0.4))).mul(0.45)))
    const dune = color(colours.sand).mul(near.g.mul(0.5).add(0.7)).toVar()
    // The wind draws lines in the sand
    if(colours.ripples)
        dune.mulAssign(p.x.mul(5.2).add(p.y.mul(3.6)).add(far.r.mul(16)).add(near.r.mul(1.6)).sin().mul(0.075).mul(positionView.z.negate().smoothstep(70, 25)).add(1))
    const result = mix(grass, dune, sand.clamp(0, 1)).toVar()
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

// Stone with broken faces, layers, worn edges and moss on top. Same attributes as in Props.js. "layers" is how much the beds of the rock show
export const wildRock = (radius, position = [ 0, 0, 0 ], scale = [ 1, 1, 1 ], { seed = 3, moss = 0.6, detail = 2, dark = '#5f5b54', light = '#a39c90', green = '#5d6f33', layers = 0.5, turn = 0 } = {}) =>
{
    let g = new THREE.IcosahedronGeometry(1, detail)
    const at = g.attributes.position, r = random(seed * 7919 + 13), v = new THREE.Vector3()
    // Cut by some planes, like stone that broke
    const cuts = Array.from({ length: 15 }, () => [ new THREE.Vector3(r() - 0.5, (r() - 0.5) * 0.9, r() - 0.5).normalize(), 0.64 + r() * 0.28 ])
    const cos = Math.cos(turn), sin = Math.sin(turn), lean = (r() - 0.5) * 0.5
    for(let i = 0; i < at.count; i++)
    {
        v.fromBufferAttribute(at, i)
        for(const [ side, far ] of cuts)
        {
            const over = v.dot(side) - far
            if(over > 0)
                v.addScaledVector(side, - over * 0.94)
        }
        // Small and smaller unevenness, and beds that stand out one after the other
        const bump = Math.sin(v.x * 7.1 + seed) * Math.sin(v.y * 8.3 + seed * 2) * Math.sin(v.z * 6.7 + seed * 3) + 0.5 * Math.sin(v.x * 15.3 + seed * 1.7) * Math.sin(v.y * 17.1 + seed) * Math.sin(v.z * 14.2 + seed * 2.3)
        const bed = (v.y + v.x * lean) * 4.2 + seed, step = Math.abs((bed % 1 + 1) % 1 - 0.5) * 2
        const wide = 1 + bump * 0.06 - (step < 0.32 ? (0.32 - step) * 0.22 : 0) * layers
        v.set(v.x * wide, v.y * (1 + bump * 0.05), v.z * wide).multiplyScalar(radius)
        const x = v.x * scale[0], z = v.z * scale[2]
        at.setXYZ(i, x * cos + z * sin + position[0], v.y * scale[1] + position[1], z * cos - x * sin + position[2])
    }
    g.deleteAttribute('uv')
    g.deleteAttribute('normal')
    g = toCreasedNormals(g, 0.62)
    const { position: place, normal } = g.attributes
    const colours = new Float32Array(place.count * 3), a = new THREE.Color(dark), b = new THREE.Color(light), m = new THREE.Color(green), c = new THREE.Color()
    for(let i = 0; i < place.count; i++)
    {
        const up = normal.getY(i), x = place.getX(i), z = place.getZ(i), y = (place.getY(i) - position[1]) / radius / scale[1]
        const spot = Math.sin(x * 3.1 + seed) * Math.sin(z * 2.7 + seed * 2) * Math.sin(y * 4 + seed)
        c.copy(a).lerp(b, THREE.MathUtils.clamp(0.42 + up * 0.22 + y * 0.24 + spot * 0.3, 0, 1))
        c.lerp(m, THREE.MathUtils.smoothstep(up + spot * 0.4, 0.6, 1) * moss * 0.75)
        c.toArray(colours, i * 3)
    }
    g.setAttribute('color', new THREE.BufferAttribute(colours, 3))
    return g
}

let rockMaterial = null

// One material for all stones: cracks, grain, lichen and snow from the pictures, wherever a stone lies. "tint" is of each one
export const getRockMaterial = () =>
{
    if(rockMaterial)
        return rockMaterial
    const game = Game.getInstance(), map = pictures.detail, { isMobile } = game.quality
    rockMaterial = new MeshDefaultMaterial({
        colorNode: Fn(() =>
        {
            const p = positionWorld, n = varying(normalWorldGeometry).normalize().toVar()
            // Seen from the side it lies on
            const size = n.abs().toVar(), isTop = size.y.greaterThan(max(size.x, size.z)), isWide = size.x.greaterThan(size.z)
            const place = isTop.select(p.xz, isWide.select(p.zy, p.xy)).toVar()
            const near = texture(map, place.mul(0.42)).rgb.toVar(), far = texture(map, place.mul(0.11).add(0.3)).rgb.toVar()
            // Edges catch the light, cracks don't
            const relief = isMobile ? near.b.sub(0.55).mul(0.5) : near.b.sub(texture(map, place.mul(0.42).add(vec2(0.007, 0.009))).b).mul(1.7)
            const result = vertexColor().rgb.mul(attribute('tint', 'vec3')).mul(near.b.mul(0.8).add(far.b.mul(0.45)).add(0.32)).mul(relief.add(1)).toVar()
            result.mulAssign(smoothstep(0.03, 0.26, near.b).mul(0.45).add(0.55))
            // Lichen: pale and rusty spots
            const spot = far.g.mul(0.6).add(near.g.mul(0.4))
            result.assign(mix(result, vec3(0.42, 0.43, 0.33).mul(near.g.add(0.55)), smoothstep(0.62, 0.72, spot).mul(0.5)))
            result.assign(mix(result, vec3(0.44, 0.25, 0.1).mul(near.g.add(0.5)), smoothstep(0.66, 0.78, far.r.mul(0.7).add(near.g.mul(0.3))).mul(0.35)))
            // Snow lies on what looks up, high on NEXX Peak
            const high = smoothstep(25, 30, p.y).mul(smoothstep(112, 126, p.xz.sub(vec2(214, - 128)).length()).oneMinus())
            result.assign(mix(result, vec3(0.84, 0.89, 0.97).mul(near.g.mul(0.1).add(0.92)), smoothstep(0.5, 0.72, n.y.add(near.g.sub(0.5).mul(0.35))).mul(high)))
            return result
        })(),
        normalNode: varying(normalWorldGeometry).normalize(), hasWater: false, hasLightBounce: false
    })
    return rockMaterial
}
