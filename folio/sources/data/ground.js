/**
 * What the ground of a land is made of, from its heights: how far each corner is from the trail and the water, its slope, its soil and
 * the squares it is drawn with. Only numbers, no three.js and no page: it runs in a worker, or in small steps on the main thread when
 * there is none. "yield" is where the slower way may take a break
 */
const clamp = (value, min, max) => Math.max(min, Math.min(max, value))
const lerp = (a, b, t) => a + (b - a) * t
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }

// A number of 32 bits as one of 16, the same as THREE.DataUtils.toHalfFloat
const float = new Float32Array(1), bits = new Uint32Array(float.buffer)
export const toHalf = (value) =>
{
    float[0] = clamp(value, - 65504, 65504)
    const f = bits[0], sign = f >> 16 & 0x8000, e = (f >> 23 & 0xff) - 127, m = f & 0x7fffff
    if(e < - 27)
        return sign
    if(e < - 14)
        return sign | (0x0400 >> - e - 14) + (m >> - e - 1)
    return sign | (e + 15 << 10) + (m >> 13)
}

const stamp = function*(points, reach, { rows: R, half: HALF, step: STEP })
{
    const away = new Float32Array(R * R).fill(reach), which = new Uint16Array(R * R), cells = Math.ceil(reach / STEP)
    for(let n = 0; n < points.length - 1; n++)
    {
        yield
        for(let k = 0; k < 3; k++)
        {
            const x = lerp(points[n][0], points[n + 1][0], k / 3), z = lerp(points[n][1], points[n + 1][1], k / 3)
            const u = Math.round((x + HALF) / STEP), v = Math.round((z + HALF) / STEP)
            for(let j = Math.max(0, v - cells); j <= Math.min(R - 1, v + cells); j++)
                for(let i = Math.max(0, u - cells); i <= Math.min(R - 1, u + cells); i++)
                {
                    const dx = i * STEP - HALF - x, dz = j * STEP - HALF - z, d = Math.sqrt(dx * dx + dz * dz)
                    if(d < away[j * R + i])
                    {
                        away[j * R + i] = d
                        which[j * R + i] = n * 3 + k
                    }
                }
        }
    }
    return { away, which }
}

// Metres to the closest shore of a pool, up to "reach", and 0 in the water
const getPools = (pools, reach, { rows: R, half: HALF, step: STEP }) =>
{
    const away = new Float32Array(R * R).fill(reach)
    for(const [ x, z, , radius ] of pools)
    {
        const cells = Math.ceil((radius + reach) / STEP), u = Math.round((x + HALF) / STEP), v = Math.round((z + HALF) / STEP)
        for(let j = Math.max(0, v - cells); j <= Math.min(R - 1, v + cells); j++)
            for(let i = Math.max(0, u - cells); i <= Math.min(R - 1, u + cells); i++)
                away[j * R + i] = Math.min(away[j * R + i], Math.max(0, Math.hypot(i * STEP - HALF - x, j * STEP - HALF - z) - radius))
    }
    return away
}

/**
 * "size": { rows, half, step }. "h": heights. "points": of the trail, "river": points or null, "pools": when there is no river.
 * "parts": [ { soil: [ wet, stone ], from, to } ]. "base": colours of the soil as a picture of the same size, or null
 */
export const makeGround = function*({ size, h, points, river: stream, pools, parts, dry, isBare, base })
{
    const { rows: R, step: STEP } = size
    const trail = yield* stamp(points, 9, size), river = stream ? yield* stamp(stream, 12, size) : { away: getPools(pools, 12, size) }
    const soils = new Uint8Array(R * R * 3), normals = new Int16Array(R * R * 3), land = new Uint16Array(R * R * 4)
    for(let j = 0; j < R; j++)
    {
        yield
        for(let i = 0; i < R; i++)
        {
            const at = j * R + i, three = at * 3, four = at * 4
            const dx = (h[j * R + Math.max(0, i - 1)] - h[j * R + Math.min(R - 1, i + 1)]) / (2 * STEP), dz = (h[Math.max(0, j - 1) * R + i] - h[Math.min(R - 1, j + 1) * R + i]) / (2 * STEP)
            const steep = Math.sqrt(dx * dx + dz * dz), length = Math.sqrt(dx * dx + 1 + dz * dz), away = river.away[at]
            normals[three] = dx / length * 32767
            normals[three + 1] = 32767 / length
            normals[three + 2] = dz / length * 32767
            land[four] = toHalf(h[at])
            land[four + 1] = toHalf(away)
            land[four + 2] = toHalf(steep)
            land[four + 3] = toHalf(base ? 1 - Math.max(base[four], base[four + 1]) / 255 : 1)
            let wet = 0.15, stone, sand
            if(base)
            {
                sand = base[four + 1] / 255
                wet = base[four + 2] / 255 * 0.3
                stone = Math.max(base[four] / 255, smooth(0.8, 1.3, steep) * (1 - sand))
            }
            else
            {
                stone = smooth(0.85, 1.5, steep)
                sand = smooth(7.4, 5.2, away) * 0.85
            }
            if(trail.away[at] < 6)
            {
                // Softly from one ground to the next
                const metres = trail.which[at]
                let w = dry, s = base ? stone * (isBare ? 1 : 0.45) : 0
                for(const { from, to, soil } of parts)
                {
                    if(metres < from - 4 || metres > to + 4)
                        continue
                    const k = smooth(from - 4, from + 2, metres) * (1 - smooth(to - 2, to + 4, metres))
                    w = lerp(w, soil[0], k)
                    s = lerp(s, soil[1], k)
                }
                const k = smooth(6, 4, trail.away[at])
                wet = lerp(wet, w, k)
                stone = lerp(stone, s, k)
            }
            soils[three] = clamp(wet, 0, 1) * 255
            soils[three + 1] = clamp(stone, 0, 1) * 255
            soils[three + 2] = clamp(sand, 0, 1) * 255
        }
    }
    return { trail, river, soils, normals, land }
}

// All of it at once
export const getGround = (work) =>
{
    const steps = makeGround(work)
    let step = steps.next()
    while(!step.done)
        step = steps.next()
    return step.value
}
