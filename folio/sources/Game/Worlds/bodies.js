import * as THREE from 'three/webgpu'

/**
 * Bodies of the animals, made in Blender by scripts/animals.py: for each kind one with all corners and one for far away.
 * A file for each land, read before its animals are placed
 */
const loading = {}
export const bodies = {}

const make = (buffer, base, { count, triangles, low, span, position, normal, color, swing, open, mark, index }) =>
{
    const read = (Type, at, size) => new Type(buffer, base + at, count * size), g = new THREE.BufferGeometry()
    const add = (name, size, fill) => { const list = new Float32Array(count * size); fill(list); g.setAttribute(name, new THREE.BufferAttribute(list, size)) }
    const p = read(Uint16Array, position, 3), n = read(Int8Array, normal, 3), c = read(Uint8Array, color, 3), w = read(Int16Array, swing, 1), o = open === undefined ? null : read(Int16Array, open, 1)
    add('position', 3, list => { for(let i = 0; i < list.length; i++) list[i] = low[i % 3] + p[i] / 65535 * span })
    add('normal', 3, list => { for(let i = 0; i < list.length; i++) list[i] = n[i] / 127 })
    add('color', 3, list => { for(let i = 0; i < list.length; i++) list[i] = (c[i] / 255) ** 2 })
    // The upper jaw opens, legs, head, ears and tail swing
    add('joint', 4, list => { for(let i = 0; i < count; i++) { list[i * 4 + 1] = o ? o[i] / 8000 : 0; list[i * 4 + 3] = w[i] / 8000 } })
    if(mark !== undefined)
    {
        const m = read(Int16Array, mark, 1)
        add('mark', 1, list => { for(let i = 0; i < count; i++) list[i] = m[i] / 100 })
    }
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(buffer, base + index, triangles * 3), 1))
    return g
}

export const loadBodies = (land) => loading[land] ??= (async () =>
{
    const response = await fetch(`terrain/animals-${land}.bin?cb=1`)
    if(!response.ok)
        throw new Error('No animals')
    const buffer = await response.arrayBuffer(), length = new DataView(buffer).getUint32(0, true)
    const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, length)))
    for(const [ name, levels ] of Object.entries(head))
        bodies[name] = { high: make(buffer, 4 + length, levels.high), low: make(buffer, 4 + length, levels.low) }
})().catch((error) => { loading[land] = null; throw error })
