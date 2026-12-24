/**
 * Building a shader normally stops everything until it is done, up to half a second on a phone. The browser can also do it on
 * the side: the object is left out until its shader is ready, a few images later, and the page keeps answering.
 */
export class Shaders
{
    constructor(renderer)
    {
        this.pending = new Set()
        this.known = new WeakSet()      // Shown before: never left out again, it would flicker

        this.late = new Set()           // Left out at least once

        const building = new Map()
        const pipelines = renderer._pipelines
        const getRenderPipeline = pipelines._getRenderPipeline.bind(pipelines)
        pipelines._getRenderPipeline = (item, vertex, fragment, key, promises) =>
        {
            const { object } = item
            // The final picture is made of these: without them it would be empty
            const canWait = !promises && !object.isQuadMesh && object.name !== 'Background.mesh' && !this.known.has(object)
            const list = canWait ? [] : promises
            const pipeline = getRenderPipeline(item, vertex, fragment, key, list)
            if(building.has(pipeline))
                this.late.add(object)
            if(canWait)
                for(const promise of list)
                {
                    this.pending.add(promise)
                    building.set(pipeline, promise)
                    this.late.add(object)
                    promise.finally(() => { this.pending.delete(promise); building.delete(pipeline) })
                }
            return pipeline
        }

        const { backend } = renderer

        // Not needed anymore before it was ready: thrown away afterwards, or its end would never come
        const destroy = backend.destroyPipeline.bind(backend)
        backend.destroyPipeline = (pipeline) =>
        {
            const promise = building.get(pipeline)
            promise ? promise.then(() => destroy(pipeline)) : destroy(pipeline)
        }

        const draw = backend.draw.bind(backend)
        backend.draw = (item, info) =>
        {
            this.known.add(item.object)
            draw(item, info)
        }
    }

    // Everything asked for until now is ready. Never waits forever
    async settle(onProgress = () => {})
    {
        const total = this.pending.size
        const end = performance.now() + 15000
        while(this.pending.size && performance.now() < end)
        {
            await Promise.race([ ...this.pending, new Promise(resolve => setTimeout(resolve, 100)) ])
            onProgress(1 - this.pending.size / Math.max(1, total))
        }
    }
}
