import * as THREE from 'three/webgpu'
import { Game } from './Game.js'

/**
 * Instances are drawn all at once, wherever they are. This keeps only the ones that can be seen:
 * in front of the camera, before the fog, with some room around for their shadows.
 */
export class Culling
{
    constructor()
    {
        this.game = Game.getInstance()
        this.items = new Set()
        this.frustum = new THREE.Frustum()
        this.matrix = new THREE.Matrix4()
        this.sphere = new THREE.Sphere()
        this.room = 5
        this.minSize = 0        // Size over distance. What is smaller is not drawn

        // After the camera and everything that moves, before the drawing
        this.game.ticker.events.on('tick', () => { this.update() }, 20)
    }

    /**
     * "meshes" are { mesh, attribute }, the attribute holds the matrices. They share the same instances, or have their own "matrices"
     * "attributes" are [ attribute, size ] following the instances, besides the matrices
     */
    add(meshes, matrices, radii, attributes = [])
    {
        const count = radii.length
        const item = {
            meshes, matrices, radii, count, isDirty: true,
            visible: new Uint8Array(count).fill(2),
            attributes: attributes.map(attribute => ({ attribute, source: attribute.array.slice() }))
        }
        this.items.add(item)
        return item
    }

    update()
    {
        const { camera, optimalArea, focusPoint } = this.game.view
        camera.updateMatrixWorld()
        this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
        this.frustum.setFromProjectionMatrix(this.matrix, this.game.rendering.renderer.coordinateSystem)
        const far = this.game.fog.far.value
        const { center } = this.sphere

        for(const item of this.items)
        {
            const { matrices, radii, visible, count } = item
            let isChanged = item.isDirty
            for(let i = 0; i < count; i++)
            {
                const at = i * 16 + 12
                center.set(matrices[at], matrices[at + 1], matrices[at + 2])
                this.sphere.radius = radii[i] + this.room
                const isNear = center.distanceTo(camera.position) < far + this.sphere.radius || Math.hypot(center.x - focusPoint.position.x, center.z - focusPoint.position.z) < optimalArea.radius
                const isVisible = isNear && (this.minSize === 0 || radii[i] > this.minSize * center.distanceTo(camera.position)) && this.frustum.intersectsSphere(this.sphere) ? 1 : 0
                if(isVisible !== visible[i])
                {
                    visible[i] = isVisible
                    isChanged = true
                }
            }
            if(isChanged)
                this.pack(item)
        }
    }

    pack(item)
    {
        item.isDirty = false
        let index = 0
        for(let i = 0; i < item.count; i++)
        {
            if(!item.visible[i])
                continue
            for(const { attribute, matrices = item.matrices } of item.meshes)
                attribute.array.set(matrices.subarray(i * 16, i * 16 + 16), index * 16)
            for(const { attribute, source } of item.attributes)
                attribute.array.set(source.subarray(i * attribute.itemSize, (i + 1) * attribute.itemSize), index * attribute.itemSize)
            index++
        }
        for(const { mesh, attribute } of item.meshes)
        {
            mesh.count = index
            mesh.visible = index > 0 && !mesh.userData.isOff
            attribute.needsUpdate = true
        }
        for(const { attribute } of item.attributes)
            attribute.needsUpdate = true
    }
}
