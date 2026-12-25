import { getCar, SIZE } from '../Cars.js'

/**
 * Where a rope can be hooked on: the ends of the frame in front and behind, and the sills to turn a car over.
 * Places on the body of the physics: x to the front, y up, z to the right
 */
export const HOOKS = [
    { name: 'front left', x: 1, z: - 0.62 }, { name: 'front', x: 1, z: 0 }, { name: 'front right', x: 1, z: 0.62 },
    { name: 'rear left', x: - 1, z: - 0.62 }, { name: 'rear', x: - 1, z: 0 }, { name: 'rear right', x: - 1, z: 0.62 },
    { name: 'left sill', x: 0, z: - 1, isSide: true }, { name: 'right sill', x: 0, z: 1, isSide: true }
]
export const FRONT = 1, REAR = 4
const HEIGHT = - 0.42, SILL = - 0.5      // The rails of the frame, below the doors
const known = {}

// From the model of the car, the same on every device
const getSize = (car) =>
{
    if(known[car])
        return known[car]
    const geometry = getCar(car, '-far')?.body
    if(!geometry)
        return { front: 2.25, rear: - 2.25, side: 1.1 }
    geometry.boundingBox ?? geometry.computeBoundingBox()
    const { min, max } = geometry.boundingBox
    return known[car] = { front: Math.min(2.7, max.x * SIZE - 0.05), rear: Math.max(- 2.7, min.x * SIZE + 0.05), side: Math.min(1.25, max.z * SIZE - 0.12) }
}

export const getHook = (car, index, out) =>
{
    const { x, z, isSide } = HOOKS[index], size = getSize(car)
    return out.set(x > 0 ? size.front : x < 0 ? size.rear : 0, isSide ? SILL : HEIGHT, z * size.side)
}
