import * as THREE from 'three/webgpu'
import { attribute, color, Fn, mix, normalWorldGeometry, positionView, positionWorld, smoothstep, texture, varying, vec2, vec3 } from 'three/tsl'
import { Game } from '../Game.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'
import { pictures } from '../World/Wild.js'
import { ball, box, part, tube } from '../World/Props.js'
import { savanna } from './savanna.js'

/**
 * The rock of the fourth land. Beds of sandstone lie in it at the same height everywhere, so ground, cliffs, arches and loose blocks
 * belong together: all of them ask "sandstone" for their colour. The shapes are made in Blender by scripts/rocks.py
 */
const picture = new THREE.Texture()
Object.assign(picture, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter })
// Cracks, thin beds and grain of the stone itself, lit from where the sun is. Made by scripts/stone.py. A phone has one layer of it,
// a computer a second one for what is right in front of the car
const getStone = (side, p) =>
{
    const { lighting, quality: { isMobile } } = Game.getInstance(), sun = lighting.directionUniform, isFlat = side.y.greaterThan(0.62), isX = side.x.abs().greaterThan(side.z.abs())
    const at = isFlat.select(p, isX.select(positionWorld.zy, positionWorld.xy)).mul(0.125).toVar(), light = isFlat.select(sun.xz, isX.select(sun.zy, sun.xy)).toVar()
    const stone = texture(picture, at).rgb.toVar()
    if(!isMobile)
    {
        const close = positionView.z.negate().smoothstep(26, 5)
        stone.addAssign(texture(picture, at.yx.mul(4.7).add(0.31)).rgb.sub(vec3(0.5, 0.5, 0.62)).mul(close.mul(vec3(0.7, 0.7, 0.55))))
    }
    const lit = stone.y.sub(0.5).mul(light.y).sub(stone.x.sub(0.5).mul(light.x))
    return stone.z.mul(0.95).add(0.4).mul(lit.mul(1.15).add(1)).clamp(0.3, 1.7).toVar()
}

export const sandstone = ({ p, side, near, far }) =>
{
    const map = pictures.detail, { isMobile } = Game.getInstance().quality, y = positionWorld.y
    const wall = smoothstep(0.88, 0.5, side.y).toVar()
    // The beds rise and fall a little over the land. Thick ones, and thin ones in them
    const high = y.add(far.r.mul(3.2)).add(far.b.mul(1.3)).toVar()
    const thick = high.mul(0.83).add(high.mul(0.31).sin().mul(1.7)).sin().mul(0.5).add(0.5), thin = high.mul(2.9).add(high.mul(0.7).sin().mul(2)).sin().mul(0.5).add(0.5).toVar()
    const result = mix(color('#9a5f49'), color('#dcaa88'), thick.mul(0.42).add(thin.mul(0.24)).add(near.g.mul(0.62)).sub(0.22).clamp(0, 1)).toVar()
    // Pale beds, and the dark joint where one lies on the other
    const pale = high.mul(0.47).add(high.mul(0.13).sin().mul(3)).sin().mul(0.5).add(0.5)
    result.assign(mix(result, color('#ecd2b4'), smoothstep(0.7, 0.94, pale.add(near.r.sub(0.5).mul(0.1))).mul(0.62)))
    const joint = high.mul(5.3).add(near.b.mul(2.2)).sin().mul(0.5).add(0.5)
    result.mulAssign(smoothstep(0.84, 1, joint).mul(wall.mul(0.3).add(0.14)).oneMinus())
    // Rain has drawn dark lines down the walls
    if(!isMobile)
    {
        const along = side.x.abs().greaterThan(side.z.abs()).select(p.y, p.x), streak = texture(map, vec2(along.mul(0.083), y.mul(0.0065))).g
        result.assign(mix(result, color('#43251d'), smoothstep(0.5, 0.74, streak).mul(wall).mul(0.55)))
    }
    result.mulAssign(near.b.mul(0.42).add(near.r.mul(0.22)).add(0.68))
    return result.mul(getStone(side, p))
}

// "away" metres to the middle of the trail. "soil": green, bare rock, sand
export const redGround = ({ p, away, soil, side }) => Fn(() =>
{
    const map = pictures.detail, game = Game.getInstance(), { isMobile } = game.quality
    const far = texture(map, p.mul(0.031).add(0.37)).rgb.toVar(), at = p.mul(0.19)
    const near = texture(map, at).rgb.toVar()
    const relief = isMobile ? vec3(0) : near.sub(texture(map, at.add(game.lighting.directionUniform.xz.mul(0.006))).rgb).toVar()
    if(!isMobile)
        near.assign(near.add(texture(map, at.mul(5.3).add(0.21)).rgb.sub(0.5).mul(positionView.z.negate().smoothstep(34, 9).mul(0.34))).clamp(0, 1))
    const rock = sandstone({ p, side, near, far }).toVar()
    rock.mulAssign(relief.b.mul(1.2).add(1))

    // Red sand in the hollows, with the lines of the wind, and dry earth where something grows
    const sand = mix(color('#b06f4f'), color('#ddb090'), near.g.mul(0.55).add(far.g.mul(0.5))).toVar()
    sand.mulAssign(p.x.mul(5.2).add(p.y.mul(3.6)).add(far.r.mul(16)).add(near.r.mul(1.6)).sin().mul(0.07).mul(positionView.z.negate().smoothstep(70, 25)).add(relief.g).add(1))
    const wild = smoothstep(3.6, 5.6, away), green = soil.x.mul(3.3).mul(wild)
    sand.assign(mix(sand, mix(color('#6f6240'), color('#a89a6c'), near.r.add(far.g.mul(0.3))), green.mul(near.r.mul(0.7).add(0.35)).clamp(0, 0.8)))
    const result = mix(rock, sand, smoothstep(0.34, 0.66, soil.y.oneMinus().add(near.b.sub(0.5).mul(0.55)))).toVar()

    // Where the cars go: rubber on the rock, tracks in the sand
    const rut = away.add(near.g.sub(0.5).mul(0.3)).sub(0.86).div(0.3).pow(2).negate().exp().mul(smoothstep(0.2, 0.62, far.g.mul(0.5).add(near.r.mul(0.6)))).toVar()
    result.assign(mix(result, color('#33201b'), rut.mul(soil.y.mul(0.42).add(0.2))))
    // A river bed is darker
    const wet = soil.x.mul(wild.oneMinus()).clamp(0, 1)
    result.mulAssign(wet.mul(0.42).oneMinus())
    return result
})()

let pieces = null, loading = null, material = null
export const loadRocks = () => loading ??= (async () =>
{
    const [ response, image ] = await Promise.all([ fetch('redrock/rocks.bin?cb=1'), new THREE.ImageLoader().loadAsync('redrock/stone.webp?cb=1') ])
    picture.image = image
    picture.needsUpdate = true
    if(!response.ok)
        throw new Error('No rocks')
    const buffer = await response.arrayBuffer(), length = new DataView(buffer).getUint32(0, true)
    const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, length))), base = 4 + length
    for(const piece of Object.values(head))
    {
        const read = (Kind, at, count, change) => Float32Array.from(new Kind(buffer, base + at, count), change)
        piece.geometry = new THREE.BufferGeometry()
        piece.geometry.setAttribute('position', new THREE.BufferAttribute(read(Int16Array, piece.position, piece.count * 3, value => value / 32767 * piece.scale), 3))
        piece.geometry.setAttribute('normal', new THREE.BufferAttribute(read(Int8Array, piece.normal, piece.count * 3, value => value / 127), 3))
        piece.geometry.setAttribute('light', new THREE.BufferAttribute(read(Uint8Array, piece.light, piece.count, value => value / 255), 1))
        piece.geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(buffer, base + piece.index, piece.triangles * 3).slice(), 1))
        piece.colliders = piece.hulls.map(points => ({ shape: 'hull', points }))
    }
    pieces = head
})().catch((error) => { loading = null; throw error })

const getMaterial = () => material ??= new MeshDefaultMaterial({
    colorNode: Fn(() =>
    {
        const p = positionWorld.xz, side = varying(normalWorldGeometry).normalize().toVar()
        const wall = side.x.abs().greaterThan(side.z.abs()).select(positionWorld.zy, positionWorld.xy)
        const near = texture(pictures.detail, side.y.lessThan(0.7).select(wall, p).mul(0.19)).rgb.toVar(), far = texture(pictures.detail, p.mul(0.031).add(0.37)).rgb.toVar()
        return sandstone({ p, side, near, far }).mul(attribute('light', 'float').mul(0.85).add(0.22)).mul(attribute('tint', 'vec3'))
    })(),
    normalNode: varying(normalWorldGeometry).normalize(), hasWater: false, hasLightBounce: false
})

// What Land.js puts on the ground: null for all that is not of this rock
export const getRock = (type) =>
{
    const piece = pieces?.[type]
    return piece ? { geometry: piece.geometry.clone(), material: getMaterial(), prop: { colliders: piece.colliders } } : null
}

const trunk = (radius, half) => [ { shape: 'cylinder', size: [ half, radius ], position: [ 0, half, 0 ] } ]
const STEEL = '#8d9094', DARK = '#3b3a3c'
// A flag like a feather, on a bent pole
const flag = () =>
{
    const geometry = new THREE.PlaneGeometry(0.72, 2.5, 2, 8), { position } = geometry.attributes
    for(let i = 0; i < position.count; i++)
    {
        const v = position.getY(i) / 2.5 + 0.5, u = position.getX(i) / 0.72 + 0.5
        position.setXYZ(i, u * 0.72 * (1 - v ** 5 * 0.75) * (0.72 + v * 0.28) + v ** 3 * 0.18, 0.95 + v * 2.5, Math.sin(u * 3 + v * 4) * 0.05)
    }
    geometry.computeVertexNormals()
    return geometry
}
const back = (geometry) => { geometry.index.array.reverse(); geometry.computeVertexNormals(); return geometry }

export const props = {
    ...savanna, drygrass: { ...savanna.drygrass, tone: [ 0.42, 0.5, 0.95 ] },
    juniper: { leaves: true, colliders: trunk(0.28, 0.8) }, pinyon: { leaves: true, colliders: trunk(0.24, 0.9) },
    sage: { leaves: true, follows: true }, yucca: { leaves: true }, cactus: {},
    banner: { build: () => [ tube(0.024, 0.036, 3.5, 6, DARK, [ 0, 1.7, 0 ]), part(flag(), '#ff6a1c'), part(back(flag()), '#ff6a1c'), box(0.44, 0.09, 0.02, '#fff1d8', [ 0.36, 2.5, 0.05 ]), box(0.3, 0.09, 0.02, '#fff1d8', [ 0.32, 2.3, 0.05 ]), box(0.4, 0.05, 0.4, DARK, [ 0, 0.02, 0 ]) ] },
    // Steel ring on a plate with four bolts: the hook of the winch goes here
    ring: { follows: true, build: () => [ box(0.34, 0.05, 0.34, STEEL, [ 0, 0.05, 0 ]), ...[ - 1, 1 ].flatMap(x => [ - 1, 1 ].map(z => ball(0.03, DARK, [ x * 0.12, 0.085, z * 0.12 ]))), box(0.08, 0.14, 0.16, STEEL, [ 0, 0.12, 0 ]), part(new THREE.TorusGeometry(0.15, 0.032, 7, 16), '#c9ccd0', [ 0, 0.27, 0 ], [ 0, 0.5, 0 ]) ] }
}
