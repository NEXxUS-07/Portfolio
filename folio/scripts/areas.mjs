// Builds world/areas/areas-compressed.glb from the model of the first island:
// name letters, career timeline and social sculptures.
// Usage: node scripts/areas.mjs <original areas-compressed.glb> <output.glb>
import fs from 'node:fs'
import * as THREE from 'three'
import draco from 'draco3dgltf'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { Font } from 'three/examples/jsm/loaders/FontLoader.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { createBike } from '../sources/Game/World/BikeModel.js'

const [ , , input, output ] = process.argv
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'draco3d.decoder': await draco.createDecoderModule(),
    'draco3d.encoder': await draco.createEncoderModule()
})
const doc = await io.read(input)
const root = doc.getRoot()
const buffer = root.listBuffers()[0]
const node = (name) => root.listNodes().find(n => n.getName() === name) ?? (() => { throw new Error(`No node ${name}`) })()
const material = (name) => root.listMaterials().find(m => m.getName() === name) ?? doc.createMaterial(name)

const font = new Font(JSON.parse(fs.readFileSync(new URL('./letters.json', import.meta.url))))

const primitive = (geometry, materialName) =>
{
    const g = geometry.index ? geometry.toNonIndexed() : geometry
    const p = doc.createPrimitive().setMaterial(material(materialName))
    for(const [ semantic, name, type ] of [ [ 'POSITION', 'position', 'VEC3' ], [ 'NORMAL', 'normal', 'VEC3' ], [ 'TEXCOORD_0', 'uv', 'VEC2' ] ])
        p.setAttribute(semantic, doc.createAccessor().setType(type).setArray(new Float32Array(g.attributes[name].array)).setBuffer(buffer))
    const index = new Uint16Array(g.attributes.position.count).map((_, i) => i)
    p.setIndices(doc.createAccessor().setType('SCALAR').setArray(index).setBuffer(buffer))
    return p
}
const setMesh = (target, ...primitives) =>
{
    const mesh = doc.createMesh(target.getName())
    for(const p of primitives)
        mesh.addPrimitive(p)
    target.setMesh(mesh)
}
const flatUv = (geometry, u, v = 0.5) =>
{
    const { uv } = geometry.attributes
    for(let i = 0; i < uv.count; i++)
        uv.setXY(i, u, v)
    return geometry
}

// Extruded text centered on the origin, capped to a width
const text = (string, height, depth, maxWidth = Infinity) =>
{
    const g = new THREE.ExtrudeGeometry(font.generateShapes(string, 1), { depth: 1, bevelEnabled: false, curveSegments: 5 })
    g.computeBoundingBox()
    const { min, max } = g.boundingBox
    g.translate(- (min.x + max.x) / 2, - (min.y + max.y) / 2, - 0.5)
    const scale = Math.min(height / (max.y - min.y), maxWidth / (max.x - min.x))
    g.scale(scale, scale, depth)
    return g
}

/**
 * KAUSHIK DB. Nine letters where the original had ten.
 */
{
    const letters = [ ...'KAUSHIK DB' ]
    const nodes = Array.from({ length: 10 }, (_, i) => node(`refLettersPhysicalDynamic.0${19 - i}`))
    const first = nodes[0].getTranslation()
    const last = nodes[9].getTranslation()
    const direction = new THREE.Vector3(last[0] - first[0], 0, last[2] - first[2])
    const total = direction.length()
    direction.normalize()

    const gap = 0.14
    const space = 0.6
    const items = letters.map(letter => letter === ' ' ? null : text(letter, 1.44, 0.46))
    const widths = items.map(g => { if(!g) return space; g.computeBoundingBox(); return g.boundingBox.max.x - g.boundingBox.min.x })
    const length = widths.reduce((a, b) => a + b, 0) + gap * (letters.length - 1)
    let cursor = total / 2 - length / 2

    letters.forEach((letter, i) =>
    {
        const n = nodes[i]
        const g = items[i]
        if(!g)
        {
            n.dispose()
        }
        else
        {
            setMesh(n, primitive(flatUv(g, 0.74), 'palette'))
            const at = cursor + widths[i] / 2
            n.setTranslation([ first[0] + direction.x * at, first[1], first[2] + direction.z * at ])
            const collider = n.listChildren()[0]
            const s = collider.getScale()
            const horizontal = s[0]
            collider.setTranslation([ 0, 0, 0 ]).setScale([ s[0] / horizontal * widths[i] * (horizontal > 1 || s[1] > 1 ? 1 : 0.5), s[1], s[2] ])
            console.log(letter, 'collider before', s.map(v => +v.toFixed(2)), 'after', collider.getScale().map(v => +v.toFixed(2)), 'width', +widths[i].toFixed(2))
        }
        cursor += widths[i] + gap
    })
}

/**
 * Career: 10 years over the 17 units of road
 */
{
    const unit = 17 / 10
    const startZ = 7.44
    const education = - 0.79
    const work = 2.2
    const image = (key) => JSON.parse(fs.readFileSync(new URL('./career-sizes.json', import.meta.url)))[key]
    const lines = [
        { node: 'refLine', stone: 'stone', text: 'careerText', texture: 'careerSchool', x: education, from: 2017, to: 2018.62, color: 'blue', end: true },
        { node: 'refLine.001', stone: 'stone.001', text: 'careerText.001', texture: 'careerPreUniversity', x: education, from: 2019, to: 2020.62, color: 'green', end: true },
        { node: 'refLine.002', stone: 'stone.002', text: 'careerText.002', texture: 'careerDiploma', x: education, from: 2021, to: 2023.62, color: 'purple', end: true },
        { node: 'refLine.003', stone: 'stone.003', text: 'careerText.003', texture: 'careerDegree', x: education, from: 2024, to: 2027, color: 'purple', end: false },
        { node: 'refLine.004', stone: 'stone.004', text: 'careerText.004', texture: 'careerZephyr', x: work, from: 2024, to: 2024.8, color: 'orange', end: true },
        { node: 'refLine.005', stone: 'stone.005', text: 'careerText.005', texture: 'careerInternshala', x: work, from: 2025.35, to: 2026.15, color: 'orange', end: true }
    ]

    const flat = (w, d, x, z, y) => new THREE.BoxGeometry(w, 0.02, d).translate(x, y, z)
    const strips = { blue: [], green: [], purple: [], orange: [] }
    const bases = []

    for(const line of lines)
    {
        const size = (line.to - line.from) * unit
        const z = startZ - (line.from - 2017) * unit
        const n = node(line.node)
        n.setTranslation([ line.x, n.getTranslation()[1], z ])
        n.setExtras({ ...n.getExtras(), size, hasEnd: line.end, color: line.color, texture: line.texture })

        const emissive = `emissive${line.color[0].toUpperCase()}${line.color.slice(1)}RadialGradient`
        for(const p of node(line.stone).getMesh().listPrimitives())
            if(p.getMaterial().getName().startsWith('emissive'))
                p.setMaterial(material(emissive))

        // Label, anchored on the left
        const [ w, h ] = image(line.texture)
        const sx = w * 0.0021, sy = h * 0.0021
        const t = node(line.text)
        t.setScale([ sx, 1, sy ])
        t.setTranslation([ 0.73 * sx - 0.28, 0.42 + sy * 1.05, - 0.61 * sx + 0.03 ])

        // Strip, square at the start and at the end
        const list = strips[line.color]
        list.push(flat(0.1, size - 0.4, line.x, z - size / 2, 0.055))
        for(const at of line.end ? [ 0, size ] : [ 0 ])
        {
            for(const s of [ - 1, 1 ])
            {
                list.push(flat(0.5, 0.08, line.x, z - at + s * 0.21, 0.055))
                list.push(flat(0.08, 0.34, line.x + s * 0.21, z - at, 0.055))
            }
            bases.push(new THREE.BoxGeometry(0.66, 0.05, 0.66).translate(line.x, 0.02, z - at))
        }
        bases.push(new THREE.BoxGeometry(0.28, 0.05, size).translate(line.x, 0.02, z - size / 2))
    }

    // Original strips are drawn relative to these nodes
    const put = (name, geometries, materialName, u) =>
    {
        const n = node(name)
        const [ , y ] = n.getTranslation()
        n.setTranslation([ 0, y, 0 ])
        setMesh(n, primitive(flatUv(mergeGeometries(geometries), u, materialName === 'palette' ? 0.5 : 0.3), materialName))
    }
    put('Plane.018', strips.orange, 'emissiveOrangeRadialGradient', 0.3)
    put('Plane.022', strips.purple, 'emissivePurpleRadialGradient', 0.3)
    const blue = node('Plane.035')
    put('Plane.035', strips.blue, 'emissiveBlueRadialGradient', 0.3)
    blue.getMesh().addPrimitive(primitive(flatUv(mergeGeometries(strips.green), 0.3, 0.3), 'emissiveGreenRadialGradient'))

    // Year ruler
    bases.push(new THREE.BoxGeometry(0.34, 0.05, 17.6).translate(- 2.79, 0.02, 7.5 - 8.6))
    for(let i = 1; i < 10; i++)
        bases.push(new THREE.BoxGeometry(0.6, 0.05, 0.14).translate(- 2.79, 0.02, startZ - i * unit))
    put('Plane.049', bases, 'palette', 0.2)
    const ruler = node('Plane.048')
    const [ x, y, z ] = ruler.getTranslation()
    ruler.setTranslation([ x, y + 0.055, z ])
}

/**
 * Social sculptures. X, Bluesky, YouTube, Twitch and Discord become other shapes
 */
{
    const replace = (name, geometry, u) =>
    {
        // Keep the size and position of the original
        const n = node(name)
        const box = new THREE.Box3()
        for(const p of n.getMesh().listPrimitives())
        {
            const a = p.getAttribute('POSITION')
            box.expandByPoint(new THREE.Vector3(...a.getMin([])))
            box.expandByPoint(new THREE.Vector3(...a.getMax([])))
        }
        geometry.computeBoundingBox()
        const size = geometry.boundingBox.getSize(new THREE.Vector3())
        const target = box.getSize(new THREE.Vector3())
        // Some originals were modeled lying down, then stood up by their node
        if(target.y < target.x && target.y < target.z)
        {
            const rotation = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion(...n.getRotation()))
            const standing = box.clone().applyMatrix4(rotation)
            const center = standing.getCenter(new THREE.Vector3())
            geometry.rotateY(0.44)
            geometry.computeBoundingBox()
            geometry.translate(center.x, standing.min.y + 0.18 - geometry.boundingBox.min.y, center.z)
            geometry.applyMatrix4(rotation.invert())
            setMesh(n, primitive(flatUv(geometry, u), 'palette'))
            return
        }
        if(target.x < target.z)
            geometry.rotateY(Math.PI / 2)
        geometry.computeBoundingBox()
        const center = box.getCenter(new THREE.Vector3())
        const bottom = box.min.y - geometry.boundingBox.min.y
        geometry.translate(center.x, bottom, center.z)
        setMesh(n, primitive(flatUv(geometry, u), 'palette'))
        console.log(name, 'box', target.toArray().map(v => +v.toFixed(2)), 'new', size.toArray().map(v => +v.toFixed(2)))
    }

    replace('xPhysicalDynamic', text('CV', 1.3, 0.35, 1.7), 0.535)
    replace('blueskyPhysicalDynamic.001', text('</>', 1.2, 0.35, 2), 0.254)

    // Star
    const star = new THREE.Shape(Array.from({ length: 10 }, (_, i) => new THREE.Vector2(Math.sin(i * Math.PI / 5), Math.cos(i * Math.PI / 5)).multiplyScalar(i % 2 ? 0.36 : 0.8)))
    replace('youtubePhysicalDynamic', new THREE.ExtrudeGeometry(star, { depth: 0.3, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 1 }).translate(0, 0, - 0.15), 0.254)

    // Open page
    const lines = [ new THREE.BoxGeometry(1.15, 1.5, 0.16) ]
    const marks = [ 0.45, 0.2, - 0.05, - 0.3, - 0.55 ].map((y, i) => flatUv(new THREE.BoxGeometry(i ? 0.85 : 0.5, 0.1, 0.26).translate(i ? 0 : - 0.17, y, 0), 0.6))
    replace('twitchPhysicalDynamic', lines[0], 0.535)
    {
        const n = node('twitchPhysicalDynamic')
        const a = n.getMesh().listPrimitives()[0].getAttribute('POSITION')
        const min = a.getMin([]), max = a.getMax([])
        const g = mergeGeometries(marks)
        if(max[0] - min[0] < max[2] - min[2])
            g.rotateY(Math.PI / 2)
        g.translate((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2)
        n.getMesh().addPrimitive(primitive(g, 'palette'))
    }

    // Museum front
    const museum = mergeGeometries([
        new THREE.BoxGeometry(1.7, 0.14, 0.5).translate(0, 0.07, 0),
        ...[ - 0.6, - 0.2, 0.2, 0.6 ].map(x => new THREE.BoxGeometry(0.17, 0.7, 0.3).translate(x, 0.49, 0)),
        new THREE.BoxGeometry(1.6, 0.12, 0.45).translate(0, 0.9, 0),
        new THREE.ExtrudeGeometry(new THREE.Shape([ new THREE.Vector2(- 0.85, 0.96), new THREE.Vector2(0.85, 0.96), new THREE.Vector2(0, 1.4) ]), { depth: 0.45, bevelEnabled: false }).translate(0, 0, - 0.225)
    ].map(g => g.index ? g.toNonIndexed() : g))
    replace('discordPhysicalDynamic', museum, 0.629)

    // Statue: a dirt bike pulling a wheelie
    const statue = node('refStatuePhysicalDynamic')
    const bike = createBike()
    const get = (name) => bike.getObjectByName(name)
    get('fork').position.set(0.92, - 0.35, 0)
    get('rearWheel').position.set(- 0.92, - 0.38, 0)
    get('swingarm').rotation.z = 0.2
    bike.rotation.set(0, Math.PI * 0.25, 0)
    get('chassis').rotation.z = 0.5
    get('chassis').scale.setScalar(0.85)
    bike.updateMatrixWorld(true)
    const pieces = []
    bike.traverse(child =>
    {
        if(!child.isMesh || !child.geometry)
            return
        const g = (child.geometry.index ? child.geometry.toNonIndexed() : child.geometry.clone()).applyMatrix4(child.matrixWorld)
        for(const key of Object.keys(g.attributes))
            if(![ 'position', 'normal', 'uv' ].includes(key))
                g.deleteAttribute(key)
        pieces.push(g)
    })
    const g = mergeGeometries(pieces)
    g.computeBoundingBox()
    const original = statue.getMesh().listPrimitives()[0].getAttribute('POSITION')
    const bottom = original.getMin([])[1]
    const base = new THREE.CylinderGeometry(0.55, 0.75, 1.1, 8).toNonIndexed().translate(0, bottom + 0.55, 0)
    g.translate(- (g.boundingBox.min.x + g.boundingBox.max.x) / 2, bottom + 1.0 - g.boundingBox.min.y, - (g.boundingBox.min.z + g.boundingBox.max.z) / 2)
    setMesh(statue, primitive(flatUv(mergeGeometries([ g, base ]), 0.254), 'palette'))
}

// Awards label of the projects stand
node('refel.003').setMesh(null)

for(const mesh of root.listMeshes())
    if(!mesh.listParents().some(p => p.propertyType === 'Node'))
        mesh.dispose()
await io.write(output, doc)
console.log(output, fs.statSync(output).size)
