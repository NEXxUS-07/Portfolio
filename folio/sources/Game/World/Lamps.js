import * as THREE from 'three/webgpu'
import { attribute, cameraPosition, float, positionWorld, normalWorld, uniform, vec4 } from 'three/tsl'

const COLOURS = { fog: [ 2.1, 1.35, 0.4 ], head: [ 1.9, 1.75, 1.45 ], roof: [ 2, 1.9, 1.7 ], tail: [ 2, 0.22, 0.1 ] }
const materials = {}, shapes = new Map()

// Two round discs side by side that look along x, with their middle at 1 and the edge at 0
export const getGlow = (way, size, side) =>
{
    const key = [ way, size, side.toFixed(2) ].join()
    if(shapes.has(key))
        return shapes.get(key)
    const position = [], near = [], index = [], EDGES = 14
    for(const s of [ - 1, 1 ])
    {
        const first = near.length
        position.push(0, 0, s * side)
        near.push(1)
        for(let i = 0; i < EDGES; i++)
        {
            const angle = i / EDGES * Math.PI * 2
            position.push(0, Math.sin(angle) * size, s * side + Math.cos(angle) * size)
            near.push(0)
            const a = first + 1 + i, b = first + 1 + (i + 1) % EDGES
            way > 0 ? index.push(first, b, a) : index.push(first, a, b)
        }
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setIndex(index)
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
    geometry.setAttribute('near', new THREE.Float32BufferAttribute(near, 1))
    shapes.set(key, geometry)
    return geometry
}

const shine = (colour, power) =>
{
    const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })
    const near = attribute('near', 'float').max(0).pow(2.2).mul(power)
    material.outputNode = vec4(near.mul(colour[0]), near.mul(colour[1]), near.mul(colour[2]), 1)
    return material
}
export const getGlowMaterial = (kind) => materials[kind] ??= shine(COLOURS[kind], float(1))

/**
 * The beams of the own car in the air: seen in the dark, in mist, rain and dust. One mesh
 */
export class Beams
{
    constructor(body)
    {
        this.power = uniform(0)
        const position = [], near = [], normal = [], index = [], EDGES = 16, LONG = 7.5
        for(const [ s, low ] of [ [ - 1, 0 ], [ 1, 0 ], [ - 1, 1 ], [ 1, 1 ] ])
        {
            const first = near.length, long = low ? LONG * 0.62 : LONG
            for(let ring = 0; ring < 2; ring++)
                for(let i = 0; i <= EDGES; i++)
                {
                    const angle = i / EDGES * Math.PI * 2, wide = ring ? long * (low ? 0.34 : 0.2) : 0.13, high = ring ? long * (low ? 0.08 : 0.16) : 0.12
                    position.push(ring * long, Math.sin(angle) * high - ring * long * (low ? 0.11 : 0.05) - low * 0.26, s * (0.62 + ring * low * 0.4) + Math.cos(angle) * wide)
                    normal.push(0, Math.sin(angle), Math.cos(angle))
                    near.push(ring ? 0 : low ? 0.75 : 1)
                    if(ring && i < EDGES)
                    {
                        const b = first + i, a = b + EDGES + 1
                        index.push(b, a, b + 1, a, a + 1, b + 1)
                    }
                }
        }
        const geometry = new THREE.BufferGeometry()
        geometry.setIndex(index)
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
        geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
        geometry.setAttribute('near', new THREE.Float32BufferAttribute(near, 1))
        const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })
        // No hard edge: thin where it is seen from the side
        const facing = normalWorld.dot(cameraPosition.sub(positionWorld).normalize()).abs().pow(1.8)
        // Between the corners a chip can come out a hair below 0, and that has no power: one such pixel made the whole picture black
        const amount = attribute('near', 'float').max(0).pow(1.5).mul(facing).mul(this.power)
        material.outputNode = vec4(amount.mul(1.0), amount.mul(0.82), amount.mul(0.55), 1)
        this.mesh = new THREE.Mesh(geometry, material)
        this.mesh.visible = false
        this.mesh.frustumCulled = false
        body.add(this.mesh)
    }
}
