import * as THREE from 'three/webgpu'
import { attribute, positionLocal, uniform, vec3 } from 'three/tsl'
import { clamp } from '../utilities/maths.js'
import { RADIUS } from './Cars.js'

const AXLE = 0.55                       // An island whose middle is this near to an axle, and as low as one, may hang on it
const REACH = 0.62, DEEP = 0.26         // Metres of the model around a hit that give way, and how far at most

/**
 * The body of the car that is driven, as metal on springs. Its axles are islands of triangles in the same mesh: here every point learns how
 * much it hangs on the front or the rear one, and the shader moves it with them. So both axles tilt over a stone, and the leaves and
 * links between them and the frame bend along, without one more draw. A hit pushes the points around it in, once
 */
export const axles = uniform(new THREE.Vector4())        // Front: up and tilt, rear: up and tilt

export const getAxlePosition = () =>
{
    const limb = attribute('limb', 'float'), front = limb.max(0), rear = limb.negate().max(0), { z } = positionLocal
    return positionLocal.add(vec3(0, axles.x.add(axles.y.mul(z)).mul(front).add(axles.z.add(axles.w.mul(z)).mul(rear)), 0))
}

// Which points hang on an axle: 1 for the front, - 1 for the rear, less for what reaches from there to the frame
export const setLimbs = (geometry, x) =>
{
    const { index, attributes: { position } } = geometry, { count } = position, parent = new Int32Array(count), places = new Map()
    const find = (i) => { while(parent[i] !== i) i = parent[i] = parent[parent[i]]; return i }
    const join = (a, b) => { a = find(a); b = find(b); if(a !== b) parent[Math.max(a, b)] = Math.min(a, b) }
    for(let i = 0; i < count; i++)
    {
        parent[i] = i
        const key = `${Math.round(position.getX(i) * 1000)},${Math.round(position.getY(i) * 1000)},${Math.round(position.getZ(i) * 1000)}`, first = places.get(key)
        first === undefined ? places.set(key, i) : join(i, first)
    }
    for(let i = 0; i < index.count; i += 3)
    {
        join(index.getX(i), index.getX(i + 1))
        join(index.getX(i), index.getX(i + 2))
    }
    const boxes = new Map(), limb = new Float32Array(count)
    for(let i = 0; i < count; i++)
    {
        const id = find(i), box = boxes.get(id) ?? boxes.set(id, [ 9, 9, 9, - 9, - 9, - 9 ]).get(id)
        for(const [ k, v ] of [ position.getX(i), position.getY(i), position.getZ(i) ].entries())
        {
            box[k] = Math.min(box[k], v)
            box[k + 3] = Math.max(box[k + 3], v)
        }
    }
    let found = 0
    for(let i = 0; i < count; i++)
    {
        const [ x0, y0, , x1, y1 ] = boxes.get(find(i)), middle = (x0 + x1) / 2, way = middle > 0 ? 1 : - 1, off = Math.abs(middle * way - x)
        // Between the wheels and under the floor: a bumper or a sill is neither
        if(off > AXLE || y0 > 0.52 || y1 > 0.95 || x0 * way < 0 || x1 * way > x + 0.85)
            continue
        const px = position.getX(i) * way, py = position.getY(i), isBeam = x1 - x0 < 0.32 && y1 < 0.68
        // The tube is all of the axle. What stands upright is held at its top, a leaf or a link at its far ends
        const along = clamp(1 - Math.max(0, Math.abs(px - x) - 0.1) / Math.max(0.2, Math.max(x1 * way, x0 * way) - x, x - Math.min(x1 * way, x0 * way)), 0, 1)
        const up = clamp(1 - (py - 0.5) / Math.max(0.15, y1 - 0.5), 0, 1)
        limb[i] = way * (isBeam ? 1 : y1 > 0.8 ? up : along)
        found++
    }
    geometry.setAttribute('limb', new THREE.BufferAttribute(limb, 1))
    return found
}

export class CarBody
{
    constructor()
    {
        this.hits = 0
        this.from = new THREE.Vector3()
        this.way = new THREE.Vector3()
        this.level = 0
    }

    // A copy of what the file holds: the car in the garage stays whole
    set(source, x)
    {
        if(this.source === source)
            return this.geometry
        this.source = source
        this.geometry?.dispose()
        const geometry = this.geometry = source.clone()
        source.attributes.limb || setLimbs(geometry, x)
        this.whole = Object.fromEntries([ 'position', 'normal', 'look' ].map(name => [ name, geometry.attributes[name].array.slice() ]))
        this.hits = this.level = 0
        return geometry
    }

    /**
     * "way": where the car was going when it hit, seen from the car. "amount": 0 to 1. The metal gives way most in the middle of the hit
     * and folds around it. Each point moves by its place alone, so no seam opens
     */
    dent(way, amount)
    {
        const { geometry, from } = this
        if(!geometry || !(amount > 0.02) || way.lengthSq() < 0.01)
            return
        geometry.boundingBox ?? geometry.computeBoundingBox()
        const { min, max } = geometry.boundingBox, push = this.way.copy(way).normalize(), middle = { x: (min.x + max.x) / 2, y: 0.95, z: 0 }
        // Where that way leaves the car
        const out = [ 'x', 'y', 'z' ].reduce((least, axis) => Math.abs(push[axis]) < 0.001 ? least : Math.min(least, ((push[axis] > 0 ? max : min)[axis] - middle[axis]) / push[axis]), Infinity)
        from.set(middle.x + push.x * out, clamp(middle.y + push.y * out, 0.6, max.y), middle.z + push.z * out)
        // Not twice at the same spot
        from.z = clamp(from.z + Math.sin(++this.hits * 2.4) * 0.3 * Math.abs(push.x), min.z, max.z)
        const reach = REACH * (0.75 + amount * 0.5), deep = Math.min(DEEP, 0.05 + amount * 0.3)
        const { position, normal, look, limb } = geometry.attributes, p = position.array, n = normal.array, l = look.array, { whole } = this
        for(let i = 0; i < position.count; i++)
        {
            const at = i * 3, x = whole.position[at], y = whole.position[at + 1], z = whole.position[at + 2]
            const dx = x - from.x, dy = (y - from.y) * 1.25, dz = z - from.z, far = Math.sqrt(dx * dx + dy * dy + dz * dz) / reach
            if(far >= 1 || limb.array[i] !== 0)
                continue
            // Sheet metal: a soft bowl with folds in it
            const bowl = (1 - far * far) ** 2, fold = 1 + (Math.sin(x * 23 + z * 11) * Math.sin(y * 19 - z * 17 + this.hits)) * 0.45, by = deep * bowl * fold
            for(let k = 0; k < 3; k++)
            {
                const axis = k === 0 ? push.x : k === 1 ? push.y : push.z, gone = whole.position[at + k] - p[at + k], most = DEEP
                // Along the hit, and never further in than the engine
                p[at + k] = whole.position[at + k] - clamp(gone + axis * by, - most, most)
            }
            // The light breaks on the folds
            const tilt = deep * 4 * far * (1 - far * far) / reach, facing = push.x * n[at] + push.y * n[at + 1] + push.z * n[at + 2], rough = bowl * deep * 5
            const nx = n[at] + dx / reach * tilt * facing + Math.sin(y * 31 + z * 13) * rough * 0.35, ny = n[at + 1] + dy / reach * tilt * facing + Math.sin(x * 29 + z * 23) * rough * 0.35, nz = n[at + 2] + dz / reach * tilt * facing + Math.sin(x * 17 + y * 37) * rough * 0.35, size = Math.hypot(nx, ny, nz) || 1
            n[at] = nx / size
            n[at + 1] = ny / size
            n[at + 2] = nz / size
            // Paint scratched, and a lamp that was hit is out
            const four = i * 4
            l[four] *= 1 - bowl * 0.55
            if(bowl > 0.3 && amount > 0.25)
                l[four + 3] = 0
        }
        this.level = Math.min(1, this.level + amount)
        this.send()
    }

    // Beaten out again, 0 to 1 of what is there. All of it is a new car
    mend(part)
    {
        if(!this.level)
            return
        const { attributes } = this.geometry, { whole } = this, k = clamp(part, 0, 1)
        for(const name in whole)
        {
            const now = attributes[name].array, was = whole[name]
            if(k === 1)
                now.set(was)
            else
                for(let i = 0; i < now.length; i++)
                    now[i] += (was[i] - now[i]) * k
        }
        this.level = k === 1 ? 0 : this.level * (1 - k)
        this.send()
    }

    send()
    {
        for(const name in this.whole)
            this.geometry.attributes[name].needsUpdate = true
    }

    // The hubs over the ground of the car, "y" of the four wheels in its own space
    follow(heights, z)
    {
        const [ fl, fr, rl, rr ] = heights
        axles.value.set((fl + fr) / 2 - RADIUS, (fl - fr) / 2 / z, (rl + rr) / 2 - RADIUS, (rl - rr) / 2 / z)
    }
}
