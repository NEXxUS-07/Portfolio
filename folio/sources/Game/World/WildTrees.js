import * as THREE from 'three/webgpu'

/**
 * Trees and big plants of NEXX Peak, the Amazon and the Safari, made in Blender by scripts/trees.py: wood and leaves with their shade.
 * If they can not be loaded the shapes of Props.js, jungle.js and savanna.js stand there
 */
let trees = null
const more = {}
const waiting = []

export const loadTrees = async () =>
{
    if(trees)
        return
    try
    {
        const response = await fetch('terrain/trees.bin?cb=1')
        if(!response.ok)
            return
        const buffer = await response.arrayBuffer(), length = new DataView(buffer).getUint32(0, true)
        const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, length)))
        for(const tree of Object.values(head))
            for(const name in tree)
                tree[name] = { ...tree[name], buffer, base: 4 + length }
        trees = head
    }
    catch
    {
        return
    }
    waiting.splice(0).forEach(callback => callback())
}
// Those of one land only, among the others
export const addTrees = async (url) =>
{
    const response = await fetch(url)
    if(!response.ok)
        throw new Error('No plants')
    const buffer = await response.arrayBuffer(), length = new DataView(buffer).getUint32(0, true)
    for(const [ name, tree ] of Object.entries(JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, length)))))
        more[name] = Object.fromEntries(Object.entries(tree).map(([ part, item ]) => [ part, { ...item, buffer, base: 4 + length } ]))
}
export const whenTrees = (callback) => { trees ? callback() : waiting.push(callback) }

const unpack = ({ buffer, base, count, triangles, scale, ...at }) =>
{
    const geometry = new THREE.BufferGeometry()
    const add = (name, Kind, size, change) => geometry.setAttribute(name, new THREE.BufferAttribute(Float32Array.from(new Kind(buffer, base + at[name], count * size), change), size))
    add('position', Int16Array, 3, value => value / 32767 * scale)
    add('normal', Int8Array, 3, value => value / 127)
    add('color', Uint8Array, 3, value => (value / 255) ** 2)
    if('uv' in at)
    {
        add('uv', Uint16Array, 2, value => value / 65535)
        add('sway', Uint8Array, 1, value => value / 255)
    }
    else
    {
        // The place in the picture of bark, and which one. The same as addGrain() of Scans.js
        const grain = new Float32Array(count * 3), place = new Int16Array(buffer, base + at.grain, count * 2), kind = new Uint8Array(buffer, base + at.kind, count)
        for(let i = 0; i < count; i++)
            grain.set([ place[i * 2] / 1024, place[i * 2 + 1] / 1024, kind[i] ], i * 3)
        geometry.setAttribute('grain', new THREE.BufferAttribute(grain, 3))
    }
    geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(buffer, base + at.index, triangles * 3).slice(), 1))
    return geometry
}

// { wood, leaves } of a kind, null if there is none
export const buildTree = (type) =>
{
    const tree = trees?.[type] ?? more[type]
    return tree ? { wood: unpack(tree.wood), leaves: tree.leaves ? unpack(tree.leaves) : null } : null
}
