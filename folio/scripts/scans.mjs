// Photo-scanned stones and dead wood (Poly Haven, CC0) for the off-road maps, cut down to a few hundred triangles each.
// node scripts/scans.mjs <folder with one folder per model> writes world/terrain/scans.bin; the picture is made by scripts/scans.py
import fs from 'node:fs'
import { MeshoptSimplifier as M } from 'three/examples/jsm/libs/meshopt_simplifier.module.js'
await M.ready
const FROM = process.argv[2], OUT = new URL('../../world/terrain/scans.bin', import.meta.url)
// name: [ model, triangles, which of its meshes ]. The cell in the picture is the place in CELLS
const CELLS = [ 'boulder_01', 'namaqualand_boulder_02', 'namaqualand_boulder_03', 'namaqualand_boulder_04', 'namaqualand_boulder_05', 'namaqualand_boulder_06', 'namaqualand_cliff_01', 'rock_face_01', 'rock_face_02', 'rock_moss_set_01', 'rock_moss_set_02', 'tree_stump_01', 'tree_stump_02', 'dead_tree_trunk_02', 'dead_tree_trunk', 'root_cluster_01' ]
const PIECES = {
    crag: [ 'boulder_01', 900 ], blocks: [ 'namaqualand_boulder_02', 700 ], cube: [ 'namaqualand_boulder_03', 620 ], dome: [ 'namaqualand_boulder_04', 620 ], pale: [ 'namaqualand_boulder_05', 420 ], round: [ 'namaqualand_boulder_06', 420 ],
    kopje: [ 'namaqualand_cliff_01', 1300 ], face: [ 'rock_face_01', 900 ], ledge: [ 'rock_face_02', 900 ],
    ...Object.fromEntries([ 0, 1, 2, 3, 4, 5 ].map(i => [ `stone${i}`, [ 'rock_moss_set_01', 170, i ] ])), ...Object.fromEntries([ 0, 1, 2, 3, 4, 5, 6 ].map(i => [ `chip${i}`, [ 'rock_moss_set_02', 60, i ] ])),
    stump: [ 'tree_stump_01', 800 ], mossStump: [ 'tree_stump_02', 800 ], log: [ 'dead_tree_trunk_02', 800 ], branch: [ 'dead_tree_trunk', 420 ], roots: [ 'root_cluster_01', 1000 ]
}
const SIZE = { 5120: [ Int8Array, 1 ], 5121: [ Uint8Array, 1 ], 5122: [ Int16Array, 2 ], 5123: [ Uint16Array, 2 ], 5125: [ Uint32Array, 4 ], 5126: [ Float32Array, 4 ] }, WIDE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }
const load = (model, only) =>
{
    const dir = `${FROM}/${model}/`, g = JSON.parse(fs.readFileSync(dir + fs.readdirSync(dir).find(f => f.endsWith('.gltf')))), bin = fs.readFileSync(dir + fs.readdirSync(dir).find(f => f.endsWith('.bin')))
    const read = (i) =>
    {
        const a = g.accessors[i], v = g.bufferViews[a.bufferView], [ T, bytes ] = SIZE[a.componentType], n = WIDE[a.type], from = (v.byteOffset ?? 0) + (a.byteOffset ?? 0), step = v.byteStride ?? n * bytes, out = new Float64Array(a.count * n), view = new DataView(bin.buffer, bin.byteOffset)
        const get = { 1: T === Int8Array ? 'getInt8' : 'getUint8', 2: T === Int16Array ? 'getInt16' : 'getUint16', 4: T === Float32Array ? 'getFloat32' : 'getUint32' }[bytes]
        for(let k = 0; k < a.count; k++) for(let j = 0; j < n; j++) out[k * n + j] = view[get](from + k * step + j * bytes, true)
        return out
    }
    const P = [], N = [], U = [], I = []
    for(const [ i, mesh ] of g.meshes.entries())
    {
        if(only !== undefined && i !== only) continue
        for(const { attributes: a, indices } of mesh.primitives) { const base = P.length / 3; for(const v of read(a.POSITION)) P.push(v); for(const v of read(a.NORMAL)) N.push(v); for(const v of read(a.TEXCOORD_0)) U.push(v); for(const v of read(indices)) I.push(v + base) }
    }
    return { P: Float32Array.from(P), N: Float32Array.from(N), U: Float32Array.from(U), I: Uint32Array.from(I) }
}
const head = {}, parts = []
let at = 0
const put = (array) => { const from = at, b = Buffer.from(array.buffer, array.byteOffset, array.byteLength); parts.push(b); at += b.length; const pad = (4 - at % 4) % 4; pad && parts.push(Buffer.alloc(pad)); at += pad; return from }
for(const [ name, [ model, triangles, only ] ] of Object.entries(PIECES))
{
    const { P, N, U, I } = load(model, only), extra = new Float32Array(P.length / 3 * 5)
    for(let i = 0; i < P.length / 3; i++) extra.set([ N[i * 3], N[i * 3 + 1], N[i * 3 + 2], U[i * 2], U[i * 2 + 1] ], i * 5)
    let [ index, error ] = M.simplifyWithAttributes(I, P, 3, extra, 5, [ 0.12, 0.12, 0.12, 0.6, 0.6 ], null, triangles * 3, 1, [ 'Prune' ])
    if(!index.length)
        [ index, error ] = M.simplifyWithAttributes(I, P, 3, extra, 5, [ 0.12, 0.12, 0.12, 0.6, 0.6 ], null, triangles * 3, 1, [])
    if(index.length > triangles * 3.9) [ index, error ] = M.simplify(I, P, 3, triangles * 3, 1, [ 'Permissive' ])
    const low = [ Infinity, Infinity, Infinity ], high = low.map(v => - v), used = [ ...new Set(index) ], to = new Map(used.map((v, i) => [ v, i ]))
    for(const v of used) for(let k = 0; k < 3; k++) { low[k] = Math.min(low[k], P[v * 3 + k]); high[k] = Math.max(high[k], P[v * 3 + k]) }
    const mid = [ (low[0] + high[0]) / 2, low[1], (low[2] + high[2]) / 2 ], half = Math.max(...high.map((h, k) => h - low[k]))
    const position = new Int16Array(used.length * 3), normal = new Int8Array(used.length * 3), uv = new Uint16Array(used.length * 2), cell = CELLS.indexOf(model)
    used.forEach((v, i) =>
    {
        for(let k = 0; k < 3; k++) { position[i * 3 + k] = Math.round((P[v * 3 + k] - mid[k]) / half * 32767); normal[i * 3 + k] = Math.round(N[v * 3 + k] * 127) }
        const inset = 3 / 512, [ a, b ] = [ U[v * 2], U[v * 2 + 1] ].map(t => inset + Math.min(1, Math.max(0, t)) * (1 - inset * 2))
        uv[i * 2] = Math.round((cell % 4 + a) / 4 * 65535); uv[i * 2 + 1] = Math.round((Math.floor(cell / 4) + b) / 4 * 65535)
    })
    head[name] = { count: used.length, size: high.map((h, k) => +(h - low[k]).toFixed(3)), scale: half, position: put(position), normal: put(normal), uv: put(uv), triangles: index.length / 3, index: put(Uint16Array.from(index, v => to.get(v))) }
    console.log(name.padEnd(10), index.length / 3, 'triangles', used.length, 'corners', head[name].size.join(' x '), 'error', error.toFixed(3))
}
const text = Buffer.from(JSON.stringify(head)), first = Buffer.alloc(4); first.writeUInt32LE(text.length + (4 - text.length % 4) % 4)
fs.writeFileSync(OUT, Buffer.concat([ first, text, Buffer.alloc((4 - text.length % 4) % 4, 32), ...parts ])); console.log(fs.statSync(OUT).size >> 10, 'KB')
