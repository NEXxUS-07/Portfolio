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
    }

    // "onProgress" gets 0 to 1
    run(onProgress = () => {})
    {
        const meshes = []
        const seen = new Set()
        this.game.scene.traverse((child) =>
        {
            if(!child.isMesh && !child.isSprite && !child.isPoints && !child.isLine)
                return

            // Drawn by a batch
            if(child.layers.mask === 0)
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

        const total = meshes.length
        return new Promise((resolve) =>
        {
            const tick = () =>
            {
                const start = performance.now()
                while(meshes.length && performance.now() - start < 60)
                    this.draw(meshes.splice(0, 20))
                onProgress(1 - meshes.length / total)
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

    draw(batch)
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
        for(const mesh of batch)
        {
            set(mesh, 'frustumCulled', false)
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
