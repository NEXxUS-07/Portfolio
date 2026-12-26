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
        this.room = 5
        this.spare = 9          // More room when the list is made anew, so that isn't needed for every image
        this.owners = new Map() // List of matrices to its mesh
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
        for(const { mesh, attribute } of meshes)
            this.owners.set(attribute.array, mesh)
        return item
    }

    update()
    {
        const { camera } = this.game.view
        camera.updateMatrixWorld()
        this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
        this.frustum.setFromProjectionMatrix(this.matrix, this.game.rendering.renderer.coordinateSystem)
        this.setEye(this.game.fog.far.value)
        this.small = Math.max(this.minSize, this.game.load.step.small)
        this.time = (this.time ?? 0) + this.game.ticker.delta

        const place = this.game.worlds?.current?.item.name ?? null
        for(const item of this.items)
        {
            // Of the island, or of a world the rider is not in
            if(item.zone !== undefined && item.zone !== place && !this.game.worlds?.getLand(item.zone)?.isShown)
            {
                if(!item.isAway)
                    for(const { mesh } of item.meshes)
                        mesh.visible = false
                item.isAway = true
                continue
            }
            item.isAway = false
            const { visible, count } = item
            if(item.isDirty || !item.places)
                this.setPlaces(item)
            let isChanged = item.isDirty, isLess = false, isAny = false
            for(let i = 0; i < count; i++)
            {
                if(this.isSeen(item, i, this.room))
                {
                    isAny = true
                    isChanged ||= visible[i] !== 1
                }
                else
                    isLess ||= visible[i] !== 0
            }
            // One more is needed at once. The ones left behind can wait a moment
            if(isChanged || isLess && this.time - item.time > 0.8)
            {
                item.time = this.time
                let isOther = item.isDirty
                for(let i = 0; i < count; i++)
                {
                    const isVisible = isAny && this.isSeen(item, i, this.room + this.spare) ? 1 : 0
                    if(isVisible !== visible[i])
                    {
                        visible[i] = isVisible
                        isOther = true
                    }
                }
                if(isOther)
                    this.pack(item)
            }
            for(const { mesh } of item.meshes)
                mesh.visible = isAny && !mesh.userData.isOff
        }
    }

    // Places and sizes side by side: thousands are looked at for each image, and most of them are too far away
    setPlaces(item)
    {
        const { matrices, radii, count } = item, places = item.places ??= new Float32Array(count * 4)
        for(let i = 0; i < count; i++)
        {
            const from = i * 16 + 12, to = i * 4
            places[to] = matrices[from]
            places[to + 1] = matrices[from + 1]
            places[to + 2] = matrices[from + 2]
            places[to + 3] = radii[i]
        }
    }

    // The camera of this image as plain numbers
    setEye(far)
    {
        const { camera, optimalArea, focusPoint } = this.game.view, eye = this.eye ??= { planes: new Float64Array(24) }
        eye.x = camera.position.x
        eye.y = camera.position.y
        eye.z = camera.position.z
        eye.fx = focusPoint.position.x
        eye.fz = focusPoint.position.z
        eye.area = optimalArea.radius ** 2
        eye.far = far
        for(let i = 0; i < 6; i++)
        {
            const { normal, constant } = this.frustum.planes[i]
            eye.planes[i * 4] = normal.x
            eye.planes[i * 4 + 1] = normal.y
            eye.planes[i * 4 + 2] = normal.z
            eye.planes[i * 4 + 3] = constant
        }
    }

    isSeen({ places }, i, room)
    {
        const { eye, small } = this, at = i * 4, x = places[at], y = places[at + 1], z = places[at + 2], radius = places[at + 3], reach = radius + room
        const dx = x - eye.x, dy = y - eye.y, dz = z - eye.z, away = dx * dx + dy * dy + dz * dz, most = eye.far + reach
        if(away >= most * most && (x - eye.fx) ** 2 + (z - eye.fz) ** 2 >= eye.area)
            return false
        if(small !== 0 && radius * radius <= small * small * away)
            return false
        const { planes } = eye
        for(let k = 0; k < 24; k += 4)
            if(planes[k] * x + planes[k + 1] * y + planes[k + 2] * z + planes[k + 3] < - reach)
                return false
        return true
    }

    // Only the ones in use
    send(attribute, count)
    {
        attribute.clearUpdateRanges()
        attribute.addUpdateRange(0, Math.max(1, count) * attribute.itemSize)
        attribute.needsUpdate = true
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
            this.send(attribute, index)
        }
        for(const { attribute } of item.attributes)
            this.send(attribute, index)
    }
}
