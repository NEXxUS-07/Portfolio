import * as THREE from 'three/webgpu'
import { Game } from './Game.js'

/**
 * Every separate object costs the processor time to draw, whatever its size, and the camera behind the bike sees hundreds.
 * Objects sharing a material are drawn together here: one batch for what is seen, one for all their shadows.
 * The original objects stay in the scene for the code that moves and hides them, they are just not drawn anymore.
 */
export class Batches
{
    static SHADOW_LAYER = 1

    constructor()
    {
        this.game = Game.getInstance()
        this.sources = []
        this.batches = []
        this.lone = []
        this.group = new THREE.Group()
        this.group.name = 'batches'
        this.sphere = new THREE.Sphere()

        this.collect()

        this.game.scene.add(this.group)
        this.game.lighting.light.shadow.camera.layers.enable(Batches.SHADOW_LAYER)

        // The objects have moved, nothing is drawn yet
        this.game.scene.matrixWorldAutoUpdate = false
        this.update()
        this.game.ticker.events.on('tick', () => { this.update() }, 996)
    }

    isFit(mesh)
    {
        const { geometry, material } = mesh
        return mesh.isMesh && !mesh.isInstancedMesh && !mesh.isSkinnedMesh && !mesh.isBatchedMesh
            && material && !Array.isArray(material) && !material.positionNode && !material.vertexNode && !material.wireframe && !(material.transparent && material.side === THREE.DoubleSide)
            && mesh.layers.mask === 1
            && geometry.attributes.position && geometry.attributes.normal && !geometry.morphAttributes.position
            && geometry.drawRange.count === Infinity
            && !Object.values(geometry.attributes).some(attribute => attribute.isInstancedBufferAttribute)
            && mesh.matrixWorld.determinant() > 0     // Mirrored ones would show their inside
    }

    collect()
    {
        const { scene, materials, world } = this.game
        scene.updateMatrixWorld()
        const list = new Set(materials.list.values())
        const vehicle = world.visualVehicle?.parts?.chassis

        const groups = new Map()
        const shapes = []
        const known = new Map()
        const add = (key, mesh) =>
        {
            if(!groups.has(key))
                groups.set(key, [])
            groups.get(key).push(mesh)
        }
        const visit = (object) =>
        {
            // The bike is always there and always moving
            if(object === vehicle)
                return
            const isFit = this.isFit(object)
            if(isFit && object.castShadow)
                shapes.push(object)
            if(isFit && object.renderOrder === 0 && list.has(object.material))
                add(`${object.material.uuid} ${object.receiveShadow} ${object.geometry.attributes.color?.itemSize ?? 0}`, object)
            object.children.forEach(visit)

            // Alone, but not needed either behind the fog
            if(object.isMesh && !object.isInstancedMesh && !(object.count > 1) && object.layers.mask === 1 && object.frustumCulled && object.material?.hasFog && object.geometry.attributes.position)
                this.lone.push({ mesh: object, isSeen: true })
        }
        visit(scene)

        for(const meshes of groups.values())
        {
            if(meshes.length < 2)
                continue
            const batch = this.create(meshes, meshes[0].material, true)
            batch.receiveShadow = meshes[0].receiveShadow
            meshes.forEach((mesh, id) =>
            {
                known.set(mesh, this.add(mesh, batch, id))
                mesh.layers.mask = 0
            })
        }

        this.lone = this.lone.filter(({ mesh }) => !known.has(mesh))

        // Shadows only need shapes, whatever the material: one batch for each side that casts them
        const casters = shapes.map(mesh => known.get(mesh) ?? this.add(mesh, null, 0))
        for(const side of new Set(casters.map(source => source.material.shadowSide)))
        {
            const sources = casters.filter(source => source.material.shadowSide === side)
            const material = new THREE.MeshBasicNodeMaterial()
            material.shadowSide = side
            const batch = this.create(sources.map(source => source.mesh), material, false)
            batch.castShadow = true
            batch.layers.set(Batches.SHADOW_LAYER)
            sources.forEach((source, id) => { source.shadow = batch; source.shadowId = id; source.mesh.castShadow = false })
        }
    }

    add(mesh, batch, id)
    {
        const source = { mesh, batch, id, material: mesh.material, geometry: mesh.geometry, matrix: new Float64Array(16), isVisible: true, isOut: false, parents: [] }
        for(let object = mesh; object && object !== this.game.scene; object = object.parent)
            source.parents.push(object)
        this.sources.push(source)
        return source
    }

    // Same kind of numbers for every shape, or they can't share a buffer
    convert(geometry, isFull, hasColor)
    {
        const result = new THREE.BufferGeometry()
        const { count } = geometry.attributes.position
        const copy = (name, size) =>
        {
            const array = new Float32Array(count * size)
            const attribute = geometry.attributes[name]
            if(attribute)
                for(let i = 0; i < count; i++)
                    for(let c = 0; c < size; c++)
                        array[i * size + c] = attribute.getComponent(i, c)
            result.setAttribute(name, new THREE.BufferAttribute(array, size))
        }
        copy('position', 3)
        copy('normal', 3)
        if(isFull)
        {
            copy('uv', 2)
            if(hasColor)
                copy('color', geometry.attributes.color.itemSize)
        }
        result.setIndex(geometry.index ? Array.from(geometry.index.array) : Array.from({ length: count }, (_, i) => i))
        return result
    }

    create(meshes, material, isFull)
    {
        const geometries = new Map()
        let vertices = 0, indices = 0
        for(const { geometry } of meshes)
        {
            if(geometries.has(geometry))
                continue
            const converted = this.convert(geometry, isFull, !!meshes[0].geometry.attributes.color)
            vertices += converted.attributes.position.count
            indices += converted.index.count
            geometries.set(geometry, { converted })
        }

        const batch = new THREE.BatchedMesh(meshes.length, vertices, indices, material)
        batch.name = isFull ? 'batch' : 'batchShadow'
        batch.sortObjects = false
        batch.frustumCulled = false         // Its parts are tested one by one
        batch.matrixAutoUpdate = false
        for(const item of geometries.values())
            item.id = batch.addGeometry(item.converted)
        for(const mesh of meshes)
            batch.addInstance(geometries.get(mesh.geometry).id)
        this.batches.push(batch)
        this.group.add(batch)
        return batch
    }

    // Something changed in a way a batch can't follow: drawn alone again
    release(source)
    {
        source.isOut = true
        source.mesh.layers.mask = 1
        source.mesh.castShadow = !!source.shadow
        source.batch?.setVisibleAt(source.id, false)
        source.shadow?.setVisibleAt(source.shadowId, false)
    }

    update()
    {
        this.game.scene.updateMatrixWorld()

        for(const source of this.sources)
        {
            if(source.isOut)
                continue
            const { mesh, matrix, parents } = source
            if((source.batch && mesh.material !== source.material) || mesh.geometry !== source.geometry || !parents[parents.length - 1].parent)
            {
                this.release(source)
                continue
            }

            let isVisible = true
            for(let i = 0; i < parents.length; i++)
            {
                if(!parents[i].visible)
                {
                    isVisible = false
                    break
                }
            }

            const { elements } = mesh.matrixWorld
            if(isVisible)
            {
                let isMoved = false
                for(let i = 0; i < 16; i++)
                {
                    if(matrix[i] !== elements[i])
                    {
                        isMoved = true
                        matrix[i] = elements[i]
                    }
                }
                if(isMoved)
                {
                    source.batch?.setMatrixAt(source.id, mesh.matrixWorld)
                    source.shadow?.setMatrixAt(source.shadowId, mesh.matrixWorld)
                }
            }
            if(isVisible !== source.isVisible)
            {
                source.isVisible = isVisible
                source.batch?.setVisibleAt(source.id, isVisible)
                source.shadow?.setVisibleAt(source.shadowId, isVisible)
            }
        }

        // Nothing is left to see of them behind the fog
        const { position } = this.game.view.camera
        const far = this.game.fog.far.value
        for(const item of this.lone)
        {
            const { mesh } = item
            if(!mesh.geometry.boundingSphere)
                mesh.geometry.computeBoundingSphere()
            this.sphere.copy(mesh.geometry.boundingSphere).applyMatrix4(mesh.matrixWorld)
            const isSeen = this.sphere.center.distanceTo(position) - this.sphere.radius - 3 < far
            if(isSeen !== item.isSeen)
            {
                item.isSeen = isSeen
                mesh.layers.mask = isSeen ? 1 : 0
            }
        }
    }
}
