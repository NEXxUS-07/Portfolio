import { getGround } from '../../data/ground.js'

// The slow part of a new map, beside the page: the ride goes on meanwhile
self.onmessage = ({ data: { id, work } }) =>
{
    const start = performance.now()
    try
    {
        const result = getGround(work), { trail, river, soils, normals, land } = result
        self.postMessage({ id, result, time: performance.now() - start }, [ trail.away, trail.which, river.away, river.which, soils, normals, land ].filter(Boolean).map(({ buffer }) => buffer))
    }
    catch(error)
    {
        self.postMessage({ id, error: String(error?.message ?? error) })
    }
}
