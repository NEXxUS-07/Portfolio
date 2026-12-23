// Lighter bike and rider for phones: node scripts/bike-lite.mjs <folder with meshoptimizer> <in.glb> <out.glb> <ratio>
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { draco } from '@gltf-transform/functions'
import draco3d from 'draco3dgltf'
import path from 'node:path'
const [ , , tools, input, output, ratio ] = process.argv
const { MeshoptSimplifier } = await import(path.resolve(tools, 'node_modules/meshoptimizer/index.js')).catch(() => import(path.resolve(tools, 'node_modules/meshoptimizer/index.module.js')))
await MeshoptSimplifier.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'draco3d.encoder': await draco3d.createEncoderModule(), 'draco3d.decoder': await draco3d.createDecoderModule() })
const document = await io.read(input)
for(const mesh of document.getRoot().listMeshes())
    for(const primitive of mesh.listPrimitives())
    {
        const get = (name) => Float32Array.from(primitive.getAttribute(name).getArray())
        const P = get('POSITION'), N = get('NORMAL'), U = get('TEXCOORD_0'), count = P.length / 3
        const indices = Uint32Array.from(primitive.getIndices().getArray())
        if(/^decal/.test(mesh.getName()))
            continue
        const extra = new Float32Array(count * 5)
        for(let i = 0; i < count; i++)
            extra.set([ N[i * 3], N[i * 3 + 1], N[i * 3 + 2], U[i * 2], U[i * 2 + 1] ], i * 5)
        const [ reduced, error ] = MeshoptSimplifier.simplifyWithAttributes(indices, P, 3, extra, 5, [ 0.1, 0.1, 0.1, 0.6, 0.6 ], null, Math.ceil(indices.length / 3 * ratio) * 3, 0.03, [ 'Permissive' ].slice(0, 0))
        console.log(mesh.getName(), indices.length / 3, '->', reduced.length / 3, error.toFixed(4))

        // Keep only the points still in use
        const used = [ ...new Set(reduced) ], place = new Map(used.map((old, index) => [ old, index ]))
        for(const name of primitive.listSemantics())
        {
            const accessor = primitive.getAttribute(name), size = accessor.getElementSize(), array = accessor.getArray()
            const next = new array.constructor(used.length * size)
            used.forEach((old, index) => { for(let k = 0; k < size; k++) next[index * size + k] = array[old * size + k] })
            primitive.setAttribute(name, accessor.clone().setArray(next))
        }
        primitive.setIndices(primitive.getIndices().clone().setArray(Uint32Array.from(reduced, old => place.get(old))))
    }
for(const accessor of document.getRoot().listAccessors())
    if(accessor.listParents().length <= 1)
        accessor.dispose()
await document.transform(draco({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 14, quantizeGeneric: 14 }))
await io.write(output, document)
