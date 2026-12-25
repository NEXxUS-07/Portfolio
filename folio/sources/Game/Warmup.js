import * as THREE from 'three/webgpu'
import { Game } from './Game.js'

const NEAR = 28          // Metres around the start that are ready before the visitor can go
const BUDGET = 9         // Milliseconds of an image, while nobody rides

/**
 * The first time something is drawn, its shader has to be built and its geometry sent to the graphics card.
 * On a phone each one freezes the picture. This draws everything once, a few at a time: the place around the start behind the
 * loading screen, the rest afterwards, the nearest first. What isn't ready is left out, so it can't freeze the ride.
 */
export class Warmup
{
    constructor()
    {
        this.game = Game.getInstance()
        this.isLoading = false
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
        if(mesh.isInstancedMesh)
        {
            const matrix = this.matrix ??= new THREE.Matrix4()
            let closest = Infinity
            for(let i = 0; i < mesh.count; i++)
            {
                mesh.getMatrixAt(i, matrix)
                closest = Math.min(closest, (point.setFromMatrixPosition(matrix).applyMatrix4(matrixWorld), measure()))
            }
            return Number.isFinite(closest) ? closest : 0
        }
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
        for(const list of seen.values())
        {
            const isNear = list.some(mesh => away.some(object => object === mesh || object.getObjectById(mesh.id)) || this.getDistance(mesh, position) < NEAR)
            if(isNear)
                meshes.push(list[0])
            else
                this.addFar(list)
        }

        // First every shader is asked for, a few objects at a time so the page keeps answering. Then the ones left out are drawn once
        const { shaders } = this.game.rendering
        const all = [ ...meshes ]
        shaders.late.clear()
        return this.go(meshes, 8, 24, progress => onProgress(progress * 0.6))
            .then(() => shaders.settle(progress => onProgress(0.6 + progress * 0.2)))
            .then(() => this.go(all.filter(mesh => shaders.late.has(mesh)), 6, 16, progress => onProgress(0.8 + progress * 0.2)))
            .then(() => { for(const object of away) object.removeFromParent() })
    }

    addFar(list)
    {
        this.far.push(list)
        for(const mesh of list)
            this.waiting.add(mesh)
    }

    // The rest of the island, while the visitor reads the start or rides
    continue()
    {
        const { rendering, ticker } = this.game
        const { renderer, shaders } = rendering

        // Not ready: left out of the picture
        const direct = renderer._renderObjectDirect
        renderer._renderObjectDirect = (object, ...others) =>
        {
            if(!this.waiting.has(object) || this.isQuiet)
                direct.call(renderer, object, ...others)
        }

        let asked = [], wait = 0, sorted = - Infinity
        const tick = () =>
        {
            const { reveal, worlds, view, player, plane, physicalVehicle } = this.game
            const isIntro = reveal.step < 2
            const isRiding = !isIntro && (plane?.isActive || physicalVehicle.xzSpeed > 1)
            if(worlds.current || worlds.isMoving || view.chase.isRacing)
                return
            const now = ticker.elapsed
            if(now - sorted > 1)
            {
                sorted = now
                const center = plane?.isActive ? plane.position : isIntro ? this.game.respawns.getDefault().position : player.position
                for(const list of this.far)
                    list.distance = Math.min(...list.map(mesh => this.getDistance(mesh, center)))
                this.far.sort((a, b) => b.distance - a.distance)
            }

            // Their shaders were asked for and are there now: sent to the graphics card
            const isDone = !this.far.length && !shaders.pending.size
            const ready = asked.length && (!shaders.pending.size || asked.length > 24) ? asked.splice(0, isIntro ? 12 : 6) : null
            if(ready)
                return this.finish(ready)
            if(isDone)
            {
                ticker.events.off('tick', tick)
                renderer._renderObjectDirect = direct
                this.isReady = true
                return
            }
            if(!this.far.length)
                return

            if(-- wait > 0)
                return
            wait = !isRiding ? 2 : this.far.at(- 1).distance < 70 ? 4 : 14
            const start = performance.now()
            do
            {
                // Several at once cost hardly more than one
                const lists = this.far.splice(- (isIntro ? 8 : isRiding ? 1 : 4)).reverse()
                this.drawQuietly(lists.map(list => list[0]))
                asked.push(...lists)
            }
            while(!isRiding && this.far.length && performance.now() - start < BUDGET)
        }
        // Just before the real picture, which covers this one
        ticker.events.on('tick', tick, 997)
    }

    finish(lists)
    {
        this.drawQuietly(lists.map(list => list[0]))
        for(const mesh of lists.flat())
            this.waiting.delete(mesh)
    }

    // Built after the start, like Tokyo
    add(group)
    {
        if(!this.far || this.isReady)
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
            this.addFar(Object.assign(list, { distance: 1000 }))
    }

    drawQuietly(meshes)
    {
        this.isQuiet = true
        try { this.draw(meshes) }
        finally { this.isQuiet = false }
    }

    go(meshes, count, time, onProgress)
    {
        const total = meshes.length
        return new Promise((resolve) =>
        {
            const tick = () =>
            {
                const start = performance.now()
                do
                    this.draw(meshes.splice(0, count))
                while(meshes.length && performance.now() - start < time)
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
