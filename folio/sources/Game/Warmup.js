import * as THREE from 'three/webgpu'
import { Game } from './Game.js'

const NEAR = 28          // Metres around the start that are ready before the visitor can go

/**
 * The first time something is drawn, its shader has to be built and its geometry sent to the graphics card.
 * On a phone each one freezes the picture. This draws everything once, a few at a time: the place around the start behind the
 * loading screen, the rest while the visitor looks at it. All of it before the ride.
 */
export class Warmup
{
    constructor()
    {
        this.game = Game.getInstance()
        this.isLoading = false
        this.isReady = false
        this.whenReady = new Promise(resolve => { this.tellReady = resolve })
        this.isQuiet = false        // Drawing on the side, during the game
    }

    // From now on only what is there already is shown: the loading ring. The rest would be prepared all at once
    begin()
    {
        this.shown = []
        this.game.scene.traverse((child) =>
        {
            if(child.isMesh || child.isSprite || child.isPoints || child.isLine)
                this.shown.push(child)
        })
        this.isLoading = true
    }

    end()
    {
        this.isLoading = false
        this.shown = []
    }

    drawLoading()
    {
        this.draw(this.shown, false)
    }

    // Metres from "center" to the closest part of an object. Without a place it is needed everywhere
    getDistance(mesh, center)
    {
        const point = this.point ??= new THREE.Vector3()
        const { geometry, matrixWorld } = mesh
        const measure = (radius = 0) => Math.max(0, Math.hypot(point.x - center.x, point.z - center.z) - radius)
        if(mesh.isBatchedMesh || mesh.isSprite || mesh.isSkinnedMesh)
            return 0
        if(mesh.isInstancedMesh || mesh.userData.places)
        {
            const matrix = this.matrix ??= new THREE.Matrix4()
            let closest = Infinity
            // Leaves and flowers have their places in a list of their own
            const places = mesh.userData.places ?? mesh.instanceMatrix.array
            for(let i = 0; i < (mesh.userData.places ? places.length / 16 : mesh.count); i++)
            {
                matrix.fromArray(places, i * 16)
                closest = Math.min(closest, (point.setFromMatrixPosition(matrix).applyMatrix4(matrixWorld), measure()))
            }
            return Number.isFinite(closest) ? closest : 0
        }
        // Follows the visitor, like the grass
        if(!mesh.frustumCulled)
            return 0
        if(!geometry.boundingSphere)
            geometry.computeBoundingSphere()
        const { center: middle, radius } = geometry.boundingSphere
        point.copy(middle).applyMatrix4(matrixWorld)
        const distance = measure(radius * matrixWorld.getMaxScaleOnAxis())
        return Number.isFinite(distance) && !geometry.isInstancedBufferGeometry ? distance : 0
    }

    // "onProgress" gets 0 to 1
    run(onProgress = () => {})
    {
        const meshes = []
        const seen = new Map()
        const { position } = this.game.respawns.getDefault()
        this.far = []
        this.waiting = new Set()
        // Put away until they are needed, like the barriers of the circuit
        const away = []
        for(const [ , { visual } ] of this.game.objects.list)
            if(visual?.parent && !visual.object3D.parent)
            {
                visual.parent.add(visual.object3D)
                away.push(visual.object3D)
            }
        this.game.scene.updateMatrixWorld()
        this.game.scene.traverse((child) =>
        {
            if(!child.isMesh && !child.isSprite && !child.isPoints && !child.isLine)
                return

            // Drawn by a batch
            if(child.isBatched)
                return

            // Never shown on phones
            if(this.game.quality.level === 1 && child === this.game.world.snow.mesh)
                return

            // Same look and same shape: once is enough
            const materials = [ child.material ].flat().map(material => material.uuid).join()
            const key = child.isInstancedMesh || child.isSkinnedMesh ? child.uuid : `${materials} ${child.geometry.uuid} ${child.castShadow} ${child.receiveShadow}`
            if(!seen.has(key))
                seen.set(key, [])
            seen.get(key).push(child)
        })
        // The bike comes to the start later, and is the first thing to see
        const bike = new Set()
        const { chassis, wheels = [] } = this.game.world.visualVehicle.parts
        for(const part of [ chassis, ...wheels.map(wheel => wheel.container ?? wheel) ])
            part?.traverse?.(child => { bike.add(child) })
        for(const list of seen.values())
        {
            const isNear = list.some(mesh => bike.has(mesh) || away.some(object => object === mesh || object.getObjectById(mesh.id)) || this.getDistance(mesh, position) < NEAR)
            if(isNear)
                meshes.push(list[0])
            else
                this.addFar(list)
        }

        // First every shader is asked for, a few objects at a time so the page keeps answering. Then the ones left out are drawn once
        const { shaders } = this.game.rendering
        const prepare = (meshes, from, to) =>
        {
            const all = [ ...meshes ], part = (at) => onProgress(from + (to - from) * at)
            shaders.late.clear()
            return this.go(meshes, 8, 24, progress => part(progress * 0.6))
                .then(() => shaders.settle(progress => part(0.6 + progress * 0.2)))
                .then(() => this.go(all.filter(mesh => shaders.late.has(mesh)), 6, 16, progress => part(0.8 + progress * 0.2)))
        }
        return prepare(meshes, 0, 0.9)
            // Benches, lanterns and others got to their places in the meantime
            .then(() =>
            {
                this.game.scene.updateMatrixWorld()
                const lists = this.far.filter(list => list.some(mesh => this.getDistance(mesh, position) < NEAR))
                this.far = this.far.filter(list => !lists.includes(list))
                for(const mesh of lists.flat())
                    this.waiting.delete(mesh)
                return prepare(lists.map(list => list[0]), 0.9, 1)
            })
            .then(() => { for(const object of away) object.removeFromParent() })
    }

    addFar(list)
    {
        this.far.push(list)
        for(const mesh of list)
            this.waiting.add(mesh)
    }

    // The rest of the island, while the visitor looks at the start. The ride waits for it: anything prepared
    // during the ride costs images
    async continue()
    {
        const { rendering, world } = this.game
        const { renderer, shaders } = rendering

        // Not ready: left out of the picture
        const direct = renderer._renderObjectDirect
        renderer._renderObjectDirect = (object, ...others) =>
        {
            if(!this.waiting.has(object) || this.isQuiet)
                direct.call(renderer, object, ...others)
        }

        this.progress = 0
        const lists = this.far
        const meshes = lists.map(list => list[0])
        shaders.late.clear()
        await this.go([ ...meshes ], 8, 24, progress => { this.progress = progress * 0.7 }, true)
        await shaders.settle(progress => { this.progress = 0.7 + progress * 0.15 })
        await this.go(meshes.filter(mesh => shaders.late.has(mesh)), 6, 16, progress => { this.progress = 0.85 + progress * 0.15 }, true)

        this.waiting.clear()
        this.far = []
        renderer._renderObjectDirect = direct
        this.isReady = true
        this.tellReady()
    }

    // Built after the start
    add(group)
    {
        if(!this.far || this.isReady || this.progress > 0)
            return
        const seen = new Map()
        group.traverse((child) =>
        {
            if(!child.isMesh && !child.isSprite && !child.isPoints && !child.isLine || child.isBatched)
                return
            const key = `${[ child.material ].flat().map(material => material.uuid).join()} ${child.castShadow} ${child.isInstancedMesh} ${child.isInstancedMesh || child.isSkinnedMesh ? child.uuid : child.geometry.uuid}`
            seen.has(key) ? seen.get(key).push(child) : seen.set(key, [ child ])
        })
        for(const list of seen.values())
            this.addFar(list)
    }

    go(meshes, count, time, onProgress, isQuiet = false)
    {
        const total = meshes.length
        return new Promise((resolve) =>
        {
            const tick = () =>
            {
                // Somebody waits for it, or only the circle is shown: more at once
                const isFull = this.isHurry || this.isLoading
                const start = performance.now(), end = start + (isFull ? 90 : time)
                this.isQuiet = isQuiet
                do
                    this.draw(meshes.splice(0, isFull ? count * 3 : count))
                while(meshes.length && performance.now() < end)
                this.isQuiet = false
                onProgress(1 - meshes.length / Math.max(1, total))
                if(!meshes.length)
                {
                    this.game.ticker.events.off('tick', tick)
                    resolve()
                }
            }
            // Just before the real picture, which covers this one
            this.game.ticker.events.on('tick', tick, 997)
        })
    }

    draw(batch, isForced = true)
    {
        const { rendering, scene } = this.game
        const undo = []
        const set = (object, key, value) =>
        {
            const before = object[key]
            if(before !== value)
            {
                object[key] = value
                undo.push(() => { object[key] = before })
            }
        }

        // The camera of the garage sees only the garage
        const { camera } = this.game.view
        set(camera.layers, 'mask', camera.layers.mask | 1)
        const wanted = new Set(batch)
        scene.traverse((child) =>
        {
            if(!child.isMesh && !child.isSprite && !child.isPoints && !child.isLine)
                return
            if(!wanted.has(child))
                set(child.layers, 'mask', 0)
        })
        for(const mesh of isForced ? batch : [])
        {
            set(mesh, 'frustumCulled', false)
            if(mesh.layers.mask === 0)
                set(mesh.layers, 'mask', 1)       // Only too far away for now
            if(mesh.count === 0)
                set(mesh, 'count', 1)
            for(let object = mesh; object; object = object.parent)
                set(object, 'visible', true)
        }

        try
        {
            // A new frame, or the scene and its shadows are not drawn a second time
            rendering.renderer._nodes.nodeFrame.update()
            this.game.lighting.light.shadow.needsUpdate = true
            rendering.postProcessing.render()
            rendering.renderer._nodes.nodeFrame.update()
        }
        finally
        {
            for(const callback of undo.reverse())
                callback()
        }
    }
}
