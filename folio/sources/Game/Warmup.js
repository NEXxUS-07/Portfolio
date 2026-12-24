import { Game } from './Game.js'

/**
 * The first time something is drawn, its shader has to be built and its geometry sent to the graphics card.
 * On a phone each one freezes the picture. This draws everything once behind the loading screen, a few at a time.
 */
export class Warmup
{
    constructor()
    {
        this.game = Game.getInstance()
        this.isLoading = false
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

    // "onProgress" gets 0 to 1
    run(onProgress = () => {})
    {
        const meshes = []
        const seen = new Set()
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
            {
                seen.add(key)
                meshes.push(child)
            }
        })

        // First every shader is asked for, a few objects at a time so the page keeps answering. Then the ones left out are drawn once
        const { shaders } = this.game.rendering
        const all = [ ...meshes ]
        shaders.late.clear()
        return this.go(meshes, 8, 24, progress => onProgress(progress * 0.6))
            .then(() => shaders.settle(progress => onProgress(0.6 + progress * 0.2)))
            .then(() => this.go(all.filter(mesh => shaders.late.has(mesh)), 6, 16, progress => onProgress(0.8 + progress * 0.2)))
            .then(() => { for(const object of away) object.removeFromParent() })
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
