import { Fn, If, min, max, screenSize, screenUV, uniform, vec2, vec3, vec4 } from 'three/tsl'

// Brightness as the eye takes it, also for the sun and the lamps
const light = (colour) => { const l = colour.dot(vec3(0.3, 0.59, 0.11)); return l.div(l.add(0.6)) }

/**
 * Smooth edges for phones, after FXAA by Timothy Lottes, the short way: four neighbours find an edge, four more points along it give
 * the colour. It is part of the last pass over the picture and needs none of its own. "amount" 0 leaves it out
 */
export const smoothEdges = (map) =>
{
    const amount = uniform(1)
    const node = Fn(() =>
    {
        const at = screenUV.toVar(), step = vec2(1).div(screenSize).toVar()
        const read = (x, y) => map.sample(at.add(vec2(x, y).mul(step))).level(0).rgb
        const middle = map.sample(at).level(0).toVar(), result = middle.rgb.toVar()
        If(amount.greaterThan(0), () =>
        {
            const a = light(read(- 0.75, - 0.75)).toVar(), b = light(read(0.75, - 0.75)).toVar(), c = light(read(- 0.75, 0.75)).toVar(), d = light(read(0.75, 0.75)).toVar(), m = light(result).toVar()
            const least = min(m, min(min(a, b), min(c, d))).toVar(), most = max(m, max(max(a, b), max(c, d))).toVar()
            If(most.sub(least).greaterThan(max(0.025, most.mul(0.09))), () =>
            {
                const way = vec2(c.add(d).sub(a).sub(b), a.add(c).sub(b).sub(d)).toVar()
                const weak = max(a.add(b).add(c).add(d).mul(0.03), 0.008)
                way.assign(way.div(min(way.x.abs(), way.y.abs()).add(weak)).clamp(- 6, 6).mul(step))
                const along = (t) => map.sample(at.add(way.mul(t))).level(0).rgb
                const near = along(- 1 / 6).add(along(1 / 6)).mul(0.5).toVar()
                const wide = near.mul(0.5).add(along(- 0.5).add(along(0.5)).mul(0.25)).toVar(), l = light(wide)
                result.assign(l.lessThan(least).or(l.greaterThan(most)).select(near, wide))
            })
        })
        return vec4(result, middle.a)
    })()
    return { node, amount }
}
