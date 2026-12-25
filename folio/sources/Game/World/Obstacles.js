import { EXTRAS } from '../../data/offroad.js'

const STEP = 3          // Metres from one point of a trail to the next

// The obstacles of a trail as things to put on it: [ type, x, z, turn, scale ]. There is always an easier line beside the hard one
export const getExtras = (map, points) =>
{
    const list = []
    const put = (type, metres, side, scale = 1, turn = 0) =>
    {
        const t = metres / STEP, i = Math.min(points.length - 2, Math.floor(t)), a = points[i], b = points[i + 1], k = t - i
        const x = b[0] - a[0], z = b[1] - a[1], length = Math.hypot(x, z) || 1
        list.push([ type, a[0] + x * k - z / length * side, a[1] + z * k + x / length * side, Math.atan2(- z, x) + turn, scale ])
    }
    for(const [ name, from, to ] of EXTRAS[map])
        if(name === 'Cross axle')
            // Left and right in turn: two wheels stand high, two hang low
            for(let m = from + 2, i = 0; m < to; m += 2.7, i++)
                put(map === 'peak' && from > 1450 ? 'bankSnow' : 'bank', m, i % 2 ? 1.35 : - 1.35, 0.85 + i % 3 * 0.1)
        else if(name === 'Rock slabs')
            for(let m = from + 2, i = 0; m < to; m += 5.2, i++)
                for(const [ k, side ] of [ - 2.5, - 0.2, 2.2 ].entries())
                    put('slab', m + (k * 7 + i) % 3 * 0.5, side, k === (i * 2 + 1) % 3 ? 0.55 : 0.95 + (i + k) % 2 * 0.15, i + k)
        else
            for(let m = from + 3, i = 0; m < to; m += 7, i++)
                put('crest', m, i % 2 ? - 1.5 : 1.5)
    return list
}

export const withExtras = (map, parts) => parts.some(([ name ]) => name === EXTRAS[map][0][0]) ? parts : [ ...parts, ...EXTRAS[map] ].sort((a, b) => a[1] - b[1])
