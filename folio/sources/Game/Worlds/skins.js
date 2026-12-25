import * as THREE from 'three/webgpu'

/**
 * Bodies and trunks without edges: a skin around a line of rings, with colours painted on every corner.
 * No picture is loaded for them
 */
const clamp = THREE.MathUtils.clamp, smooth = THREE.MathUtils.smoothstep
const hash = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s) }

// Soft noise, 0 to 1
export const cloud = (x, y, z) =>
{
    const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), ease = (t) => t * t * (3 - 2 * t)
    const u = ease(x - ix), v = ease(y - iy), w = ease(z - iz), mix = (a, b, t) => a + (b - a) * t
    const row = (j, k) => mix(hash(ix, iy + j, iz + k), hash(ix + 1, iy + j, iz + k), u)
    return mix(mix(row(0, 0), row(1, 0), v), mix(row(0, 1), row(1, 1), v), w)
}

// Dark above, light below, a bit uneven. "mark" gives 0 to 1 of the colour "spot"
export const coat = (back, belly, { spot = '#000000', mark = null, rough = 0.16, fine = 9 } = {}) =>
{
    const a = new THREE.Color(back), b = new THREE.Color(belly), c = new THREE.Color(spot)
    return (colour, p, n, along, corner) =>
    {
        colour.copy(a).lerp(b, smooth(- n.y, 0.05, 0.75)).multiplyScalar(1 - rough + cloud(p.x * fine, p.y * fine, p.z * fine) * rough * 2)
        mark && colour.lerp(c, clamp(mark(p, n, along, corner), 0, 1))
    }
}
export const plain = (colour, rough = 0.1) => coat(colour, colour, { rough })

// Cracks along the trunk, moss on one side
export const bark = (dark, light, moss = null, amount = 0.5) =>
{
    const a = new THREE.Color(dark), b = new THREE.Color(light), g = new THREE.Color(moss ?? light)
    return (colour, p, n) =>
    {
        const turn = Math.atan2(n.z, n.x)
        colour.copy(a).lerp(b, clamp(cloud(turn * 5 + 20, p.y * 0.9, 3) * 0.75 + cloud(turn * 2.2 + 9, p.y * 3.1, 7) * 0.45 - 0.08, 0, 1))
        moss && colour.lerp(g, smooth(cloud(p.x * 1.6 + 5, p.y * 0.8, p.z * 1.6) + n.x * 0.22 - p.y * 0.03, 0.5, 0.8) * amount)
        colour.multiplyScalar(0.72 + smooth(p.y, - 0.2, 2.2) * 0.28)
    }
}

const finish = (position, normal, index, paint, joint, alongs) =>
{
    const count = index.length, at = new Float32Array(count * 3), up = new Float32Array(count * 3), colours = new Float32Array(count * 3)
    const p = new THREE.Vector3(), n = new THREE.Vector3(), c = new THREE.Color()
    index.forEach((from, i) =>
    {
        p.fromArray(position, from * 3).toArray(at, i * 3)
        n.fromArray(normal, from * 3).toArray(up, i * 3)
        paint(c, p, n, alongs?.[from] ?? 0, from)
        c.toArray(colours, i * 3)
    })
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(at, 3))
    g.setAttribute('normal', new THREE.BufferAttribute(up, 3))
    g.setAttribute('color', new THREE.BufferAttribute(colours, 3))
    joint && g.setAttribute('joint', new THREE.BufferAttribute(new Float32Array(count * 4).map((_, i) => joint[i % 4]), 4))
    return g
}

// "rings" are [ x, y, z, half the height, half the width ], from one end to the other. Both ends are closed
export const loft = (rings, paint, { sides = 8, steps = 3, joint = null, flare = null } = {}) =>
{
    const line = new THREE.CatmullRomCurve3(rings.map(([ x, y, z ]) => new THREE.Vector3(x, y, z)), false, 'centripetal')
    const count = (rings.length - 1) * steps, position = [], normal = [], index = [], alongs = []
    const way = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3(), at = new THREE.Vector3(), n = new THREE.Vector3()
    const size = (t, k) =>
    {
        const f = Math.min(rings.length - 1.0001, t * (rings.length - 1)), i = Math.floor(f), w = f - i, e = w * w * (3 - 2 * w)
        const get = (ring) => ring[3 + k] ?? ring[3]
        return get(rings[i]) + (get(rings[i + 1]) - get(rings[i])) * e
    }
    for(let i = 0; i <= count; i++)
    {
        const t = i / count
        line.getPoint(t, at)
        line.getTangent(t, way)
        side.crossVectors(way, Math.abs(way.y) > 0.8 ? n.set(1, 0, 0) : n.set(0, 1, 0)).normalize()
        up.crossVectors(side, way).normalize()
        const h = size(t, 0), w = size(t, 1), slope = (size(Math.min(1, t + 0.02), 0) - size(Math.max(0, t - 0.02), 0)) / Math.max(0.001, line.getLength() * 0.04)
        for(let k = 0; k < sides; k++)
        {
            const a = k / sides * Math.PI * 2, wide = flare ? 1 + flare(a, t) : 1, c = Math.cos(a), s = Math.sin(a)
            position.push(at.x + (up.x * c * h + side.x * s * w) * wide, at.y + (up.y * c * h + side.y * s * w) * wide, at.z + (up.z * c * h + side.z * s * w) * wide)
            n.copy(up).multiplyScalar(c / Math.max(h, 0.001)).addScaledVector(side, s / Math.max(w, 0.001)).normalize().addScaledVector(way, - slope).normalize()
            normal.push(n.x, n.y, n.z)
            alongs.push(t)
        }
        if(i)
            for(let k = 0; k < sides; k++)
            {
                const a = (i - 1) * sides + k, b = (i - 1) * sides + (k + 1) % sides
                index.push(a, a + sides, b, b, a + sides, b + sides)
            }
    }
    for(const end of [ 0, 1 ])
    {
        const middle = position.length / 3, from = end * count * sides
        line.getPoint(end, at)
        line.getTangent(end, way).multiplyScalar(end ? 1 : - 1)
        position.push(at.x + way.x * size(end, 0) * 0.4, at.y + way.y * size(end, 0) * 0.4, at.z + way.z * size(end, 0) * 0.4)
        normal.push(way.x, way.y, way.z)
        alongs.push(end)
        for(let k = 0; k < sides; k++)
            end ? index.push(from + k, middle, from + (k + 1) % sides) : index.push(from + (k + 1) % sides, middle, from + k)
    }
    // The way around depends on the line: the outside has to look out
    const [ a, b, c ] = index.slice(0, 3).map(i => new THREE.Vector3().fromArray(position, i * 3))
    if(b.sub(a).cross(c.sub(a)).dot(n.fromArray(normal, index[0] * 3)) < 0)
        for(let i = 0; i < index.length; i += 3)
            [ index[i + 1], index[i + 2] ] = [ index[i + 2], index[i + 1] ]
    return finish(position, normal, index, paint, joint, alongs)
}

// Round, for heads, eyes and ears
export const orb = (radius, paint, [ x, y, z ], [ sx, sy, sz ] = [ 1, 1, 1 ], { detail = 1, joint = null } = {}) =>
{
    const g = new THREE.IcosahedronGeometry(1, detail), at = g.attributes.position, position = [], normal = [], n = new THREE.Vector3()
    for(let i = 0; i < at.count; i++)
    {
        n.fromBufferAttribute(at, i).normalize()
        position.push(n.x * radius * sx + x, n.y * radius * sy + y, n.z * radius * sz + z)
        n.set(n.x / sx, n.y / sy, n.z / sz).normalize()
        normal.push(n.x, n.y, n.z)
    }
    return finish(position, normal, Array.from({ length: at.count }, (_, i) => i), paint, joint)
}

// A flat wing or leaf on both faces. "joints" are one move for each corner
export const sheet = (points, faces, paint, joints) =>
{
    const both = [ ...faces, ...faces.map(([ a, b, c ]) => [ a, c, b ]) ].flat()
    const g = finish(points.flat(), points.flatMap(() => [ 0, 1, 0 ]), both, paint, [ 0, 0, 0, 0 ])
    both.forEach((from, i) => { g.attributes.joint.setXYZW(i, ...joints[from]) })
    return g
}
