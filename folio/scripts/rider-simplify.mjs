// Second step of rider.py: fewer triangles, same shape (needs meshoptimizer). node rider-simplify.mjs work name count ...
import { MeshoptSimplifier } from 'meshoptimizer'
import fs from 'node:fs'
const [ , , work, ...jobs ] = process.argv
await MeshoptSimplifier.ready
const read = (file) => { const b = fs.readFileSync(file); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }
for(let i = 0; i < jobs.length; i += 3)
{
    const [ input, output, count ] = jobs.slice(i, i + 3)
    const P = new Float32Array(read(`${work}/${input}.p`)), N = new Float32Array(read(`${work}/${input}.n`))
    const [ indices, error ] = MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(read(`${work}/${input}.i`)), P, 3, N, 3, [ 0.12, 0.12, 0.12 ], null, count * 3, 0.05, [])
    fs.writeFileSync(`${work}/${output}.s`, Buffer.from(indices.buffer, indices.byteOffset, indices.byteLength))
    console.log(output, indices.length / 3, error.toFixed(4))
}
