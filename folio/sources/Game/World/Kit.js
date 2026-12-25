import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Game } from '../Game.js'

const UP = new THREE.Vector3(0, 1, 0)

/**
 * Pieces of the places that load on their own: the night city and the small worlds.
 * They share the materials of NeonKit.js, whose shaders are ready before the ride starts.
 */
export class Kit
{
    constructor(gate)
    {
        this.game = Game.getInstance()
        this.gate = gate
        this.group = new THREE.Group()
        this.dummy = new THREE.Object3D()
        this.count = 0
    }

    addWall(x, y, z, w, h, d, colour, lit = 0)
    {
        const geometry = new THREE.BoxGeometry(w, h, d)
        const { uv, normal, position } = geometry.attributes
        const c = new THREE.Color(colour)
        const count = position.count
        const colors = new Float32Array(count * 3), seeds = new Float32Array(count * 2)
        const seed = (this.count++ * 0.618) % 1
        for(let i = 0; i < count; i++)
        {
            const isTop = Math.abs(normal.getY(i)) > 0.5
            uv.setXY(i, uv.getX(i) * (Math.abs(normal.getX(i)) > 0.5 ? d : w), uv.getY(i) * h)
            colors.set([ c.r, c.g, c.b ], i * 3)
            seeds.set([ seed, isTop ? 0 : lit ], i * 2)
        }
        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
        geometry.setAttribute('seed', new THREE.BufferAttribute(seeds, 2))
        geometry.translate(x, y + h / 2, z)
        this.parts.walls.push(geometry)
    }

    // Any shape, painted. "kind" is explained in NeonKit.js
    addPart(geometry, colour, kind = 0)
    {
        if(geometry.index)
            geometry = geometry.toNonIndexed()
        geometry.computeVertexNormals()
        const { count } = geometry.attributes.position
        const c = Array.isArray(colour) ? { r: colour[0], g: colour[1], b: colour[2] } : new THREE.Color(colour)
        const colors = new Float32Array(count * 3), seeds = new Float32Array(count * 2)
        for(let i = 0; i < count; i++)
        {
            colors.set([ c.r, c.g, c.b ], i * 3)
            seeds[i * 2 + 1] = kind
        }
        geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2))
        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
        geometry.setAttribute('seed', new THREE.BufferAttribute(seeds, 2))
        geometry.setIndex([ ...Array(count).keys() ])
        this.parts.walls.push(geometry)
    }

    addBox(x, y, z, w, h, d, colour, kind = 0, rotation = null)
    {
        const geometry = new THREE.BoxGeometry(w, h, d)
        if(rotation)
            geometry.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rotation)))
        geometry.translate(x, y, z)
        this.addPart(geometry, colour, kind)
    }

    // From one point to another
    addBeam(a, b, thickness, colour, kind = 0)
    {
        const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b)
        const line = to.clone().sub(from)
        const geometry = new THREE.BoxGeometry(thickness, line.length(), thickness)
        geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, line.normalize()))
        geometry.translate(...from.add(to).multiplyScalar(0.5).toArray())
        this.addPart(geometry, colour, kind)
    }

    addNeon(x, y, z, w, h, d, colour, beat = 0, rotation = null)
    {
        const geometry = new THREE.BoxGeometry(w, h, d)
        geometry.deleteAttribute('uv')
        geometry.deleteAttribute('normal')
        const { count } = geometry.attributes.position
        const colors = new Float32Array(count * 3)
        for(let i = 0; i < count; i++)
            colors.set(colour, i * 3)
        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
        geometry.setAttribute('beat', new THREE.BufferAttribute(new Float32Array(count).fill(beat), 1))
        if(rotation)
            geometry.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rotation)))
        geometry.translate(x, y, z)
        this.parts.neon.push(geometry)
    }

    // Neon around the top of a building
    addRim(x, y, z, w, d, colour, thickness = 0.16, beat = 0)
    {
        for(const side of [ - 1, 1 ])
        {
            this.addNeon(x, y, z + side * d / 2, w + thickness, thickness, thickness, colour, beat)
            this.addNeon(x + side * w / 2, y, z, thickness, thickness, d + thickness, colour, beat)
        }
    }

    // Something that moves or is used again: the walls made by "draw", as one geometry of their own
    getPiece(draw)
    {
        const { parts } = this
        this.parts = { ...parts, walls: [] }
        draw()
        const geometry = mergeGeometries(this.parts.walls)
        this.parts = parts
        return geometry
    }

    finish(name)
    {
        const geometry = mergeGeometries(this.parts[name])
        for(const part of this.parts[name])
            part.dispose()
        this.parts[name] = null
        const mesh = new THREE.Mesh(geometry, this.gate.materials[name])
        mesh.castShadow = mesh.receiveShadow = name === 'walls'
        mesh.frustumCulled = false
        mesh.matrixAutoUpdate = false
        mesh.visible = false
        this.group.add(mesh)
    }
}
