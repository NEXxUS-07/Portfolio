import * as THREE from 'three/webgpu'
import { Game } from './Game.js'

const EMPTY = []
const isDrawn = (object) => object.isMesh || object.isSprite || object.isLine || object.isPoints || object.isLight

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
        this.frustum = new THREE.Frustum()
        this.matrix = new THREE.Matrix4()
        this.drawn = []             // What is left to draw, in the order of the scene
        this.isListed = false
        // On phones, how small something may look before it is left out: about sixteen pixels
        this.sizes = this.game.quality.level === 1 ? [ 0.009, 0.016, 0.026 ] : [ 0 ]
        this.minSize = this.sizes[0]

        this.collect()
        this.sources.forEach(source => this.include(source))

        this.game.scene.add(this.group)
        this.game.lighting.light.shadow.camera.layers.enable(Batches.SHADOW_LAYER)

        // The objects have moved, nothing is drawn yet
        this.game.scene.matrixWorldAutoUpdate = false
        this.update()
        this.setList()
        this.game.ticker.events.on('tick', () => { this.update() }, 996)
    }

    // The scene is searched for things to draw twice per image, for the picture and for the shadows. The list is known already
    setList()
    {
        const { drawingPipeline } = this.game.rendering.renderer
        const project = drawingPipeline.project.bind(drawingPipeline)
        drawingPipeline.project = (object, ...others) =>
        {
            if(!this.isListed || object !== this.game.scene)
                return project(object, ...others)
            for(const item of this.drawn)
            {
                const { children } = item
                item.children = EMPTY
                project(item, ...others)
                item.children = children
            }
        }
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
            // On phones what glows leaves its shadow to the object around it
            if(this.minSize && object.castShadow && object.material?.isMeshBasicNodeMaterial)
                object.castShadow = false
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
                mesh.isBatched = true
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
        batch.reach = new THREE.Sphere(undefined, -1)
        this.setParts(batch)
        this.batches.push(batch)
        this.group.add(batch)
        return batch
    }

    // The list of the parts in sight was sent to the graphics chip twice per image, even when it was the same
    setParts(batch)
    {
        const { _indirectTexture: texture } = batch
        const { data } = texture.image
        const last = data.slice()
        const update = batch._updateDrawParameters
        const drawFormat = this.game.rendering.renderer.backend.isWebGPUBackend === true ? 'merged' : 'multiDraw'
        let isKnown = false, isReady = false
        const work = (camera, geometry, material) =>
        {
            const { version } = texture
            const sourceVersion = texture.source.version
            update.call(batch, camera, geometry, material, drawFormat)
            let isSame = isKnown
            for(let i = 0; i < batch._multiDrawCount; i++)
            {
                if(last[i] !== data[i])
                {
                    last[i] = data[i]
                    isSame = false
                }
            }
            if(isSame)
            {
                texture.version = version
                texture.source.version = sourceVersion
            }
            isKnown = true
        }
        // Known before three.js asks what changed, so there is nothing left to do when it draws
        batch.onBeforeRender = (renderer, scene, camera, geometry, material) =>
        {
            work(camera, geometry, material)
            isReady = true
        }
        batch._updateDrawParameters = (camera, geometry, material) =>
        {
            if(!isReady)
                work(camera, geometry, material)
            isReady = false
        }
    }

    // Something changed in a way a batch can't follow: drawn alone again
    release(source)
    {
        source.isOut = true
        source.mesh.layers.mask = 1
        source.mesh.isBatched = false
        source.mesh.castShadow = !!source.shadow
        source.batch?.setVisibleAt(source.id, false)
        source.shadow?.setVisibleAt(source.shadowId, false)
    }

    // Same as updateMatrixWorld, but hidden objects and those that rest cost nearly nothing: that is most of them
    follow(object, isForced)
    {
        if(!object.visible)
        {
            // Its parents may move meanwhile
            if(isForced)
                object.isLate = true
            return
        }
        object.seenAt = this.time
        const isPlain = object.updateMatrixWorld === THREE.Object3D.prototype.updateMatrixWorld
        if(isPlain && object.layers.mask !== 0 && isDrawn(object))
            this.drawn.push(object)
        if(!isPlain)
        {
            object.updateMatrixWorld(isForced || object.isLate)
            object.isLate = false
            object.traverseVisible(child =>
            {
                child.seenAt = this.time
                if(isDrawn(child))
                    this.drawn.push(child)
            })
            return
        }

        const { position: p, quaternion: q, scale: s, parent } = object
        const last = object.lastPlace ??= { values: new Float64Array(10).fill(NaN), parent: null }
        const { values: v } = last
        if(object.matrixAutoUpdate && (v[0] !== p.x || v[1] !== p.y || v[2] !== p.z || v[3] !== q.x || v[4] !== q.y || v[5] !== q.z || v[6] !== q.w || v[7] !== s.x || v[8] !== s.y || v[9] !== s.z || object.pivot))
        {
            v[0] = p.x; v[1] = p.y; v[2] = p.z
            v[3] = q.x; v[4] = q.y; v[5] = q.z; v[6] = q.w
            v[7] = s.x; v[8] = s.y; v[9] = s.z
            object.updateMatrix()
        }
        if(isForced || object.isLate || object.matrixWorldNeedsUpdate || last.parent !== parent)
        {
            if(object.matrixWorldAutoUpdate)
            {
                if(parent)
                    object.matrixWorld.multiplyMatrices(parent.matrixWorld, object.matrix)
                else
                    object.matrixWorld.copy(object.matrix)
            }
            object.matrixWorldNeedsUpdate = object.isLate = false
            last.parent = parent
            isForced = true
        }
        const { children } = object
        for(let i = 0; i < children.length; i++)
            this.follow(children[i], isForced)
    }

    update()
    {
        this.time = (this.time ?? 0) + 1
        this.drawn.length = 0
        for(const object of this.game.scene.children)
            this.follow(object, false)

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

            const isVisible = mesh.seenAt === this.time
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
                    this.include(source)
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
        const { camera } = this.game.view
        const { position } = camera
        const far = this.game.fog.far.value
        this.frustum.setFromProjectionMatrix(this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), this.game.rendering.renderer.coordinateSystem)
        for(const batch of this.batches)
        {
            const { reach } = batch
            batch.visible = reach.center.distanceTo(position) - reach.radius < far && (batch.castShadow || this.frustum.intersectsSphere(reach))
        }
        this.minSize = this.sizes[Math.max(this.game.quality.light, this.game.load.step.light)] ?? this.sizes[0]
        for(const item of this.lone)
        {
            const { mesh } = item
            if(mesh.seenAt !== this.time)
                continue
            if(!mesh.geometry.boundingSphere)
                mesh.geometry.computeBoundingSphere()
            this.sphere.copy(mesh.geometry.boundingSphere).applyMatrix4(mesh.matrixWorld)
            const distance = this.sphere.center.distanceTo(position)
            // A bit of room between leaving and coming back, or it would flicker at the border
            const isSeen = distance - this.sphere.radius - 3 < far && this.sphere.radius > this.minSize * distance * (item.isSeen ? 0.9 : 1)
            if(isSeen !== item.isSeen)
            {
                item.isSeen = isSeen
                mesh.layers.mask = isSeen ? 1 : 0
                if(isSeen)
                    this.drawn.push(mesh)
            }
        }
    }

    // Room taken by a batch: everything it holds, and everywhere it has been
    include(source)
    {
        const { geometry, matrixWorld } = source.mesh
        if(!geometry.boundingSphere)
            geometry.computeBoundingSphere()
        this.sphere.copy(geometry.boundingSphere).applyMatrix4(matrixWorld)
        for(const batch of [ source.batch, source.shadow ])
        {
            if(!batch || batch.reach.radius > 0 && batch.reach.center.distanceTo(this.sphere.center) + this.sphere.radius <= batch.reach.radius)
                continue
            batch.reach.union(this.sphere)
        }
    }
}
