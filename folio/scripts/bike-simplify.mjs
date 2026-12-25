// First step of bike.py: 1.5 million triangles down to 60 000, keeping normals and UVs.
// With 240000 as the third argument it is the bike of the garage: world/bike/bike-studio.glb, and NormalGL.png is its normal.webp
import { NodeIO } from '@gltf-transform/core'
import { weld, flatten } from '@gltf-transform/functions'
import { MeshoptSimplifier } from 'meshoptimizer'
import fs from 'node:fs'

const [ , , input, work, count_ ] = process.argv
await MeshoptSimplifier.ready
const document = await new NodeIO().read(input)
await document.transform(weld(), flatten())
const primitive = document.getRoot().listMeshes()[0].listPrimitives()[0]
const get = (name) => new Float32Array(primitive.getAttribute(name).getArray())
const P = get('POSITION'), N = get('NORMAL'), U = get('TEXCOORD_0')
const count = P.length / 3
const attributes = new Float32Array(count * 5)
for(let i = 0; i < count; i++)
    attributes.set([ N[i * 3], N[i * 3 + 1], N[i * 3 + 2], U[i * 2], U[i * 2 + 1] ], i * 5)
const [ indices ] = MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(primitive.getIndices().getArray()), P, 3, attributes, 5, [ 0.25, 0.25, 0.25, 1.5, 1.5 ], null, Number(count_ ?? 60000) * 3, 0.02, [])
fs.mkdirSync(work, { recursive: true })
for(const [ name, array ] of [ [ 'P', P ], [ 'N', N ], [ 'U', U ], [ 'I', indices ] ])
    fs.writeFileSync(`${work}/${name}.bin`, Buffer.from(array.buffer, array.byteOffset, array.byteLength))
for(const texture of document.getRoot().listTextures())
    fs.writeFileSync(`${work}/${texture.getName().split('_')[0]}.${texture.getMimeType().includes('png') ? 'png' : 'jpg'}`, texture.getImage())
