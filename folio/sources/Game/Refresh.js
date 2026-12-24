import { Game } from './Game.js'

// What three.js has to do before drawing an object
const NONE = 0, SHARED = 1, FULL = 2

// Most values are numbers and colours that rarely change: looked at directly, three.js only takes over for the ones that did.
// Bindings are copied for every object, so this reads from the one it is called on
function compare()
{
    const { uniforms, values } = this
    let hasChanged = false
    for(let i = 0; i < uniforms.length; i++)
    {
        const uniform = uniforms[i]
        const { offset } = uniform
        const { value } = uniform.nodeUniform.node
        if(typeof value === 'number')
        {
            if(values[offset] === value)
                continue
        }
        else if(value?.isColor)
        {
            if(values[offset] === value.r && values[offset + 1] === value.g && values[offset + 2] === value.b)
                continue
        }
        else if(value?.isVector2 && values[offset] === value.x && values[offset + 1] === value.y)
            continue
        if(this.updateByType(uniform))
            hasChanged = true
    }
    return hasChanged
}

/**
 * Materials with nodes are compared and sent again for every object of every image, even for a stone that never moves.
 * On phones that costs more than everything else. Here each object is looked at once: when all its values are known,
 * only what can change is compared, and objects that stayed the same are drawn right away.
 * Anything out of the ordinary is left to three.js.
 */
export class Refresh
{
    constructor(renderer)
    {
        this.game = Game.getInstance()
        this.nodes = renderer._nodes
        this.records = new WeakMap()
        this.shared = new WeakMap()     // Last drawing in which the shared values of a shader were sent
        this.epoch = 0

        const usual = this.nodes.needsRefresh.bind(this.nodes)
        this.nodes.needsRefresh = (item) => this.check(item, usual)
        this.setMemory(renderer)

        // Nothing about the object itself changed: only what follows the camera or the time is worked out
        const updateForRender = this.nodes.updateForRender.bind(this.nodes)
        this.nodes.updateForRender = (item) =>
        {
            const record = this.records.get(item)
            if(!record?.isSimple || record.last !== SHARED)
                return updateForRender(item)
            const frame = this.nodes.getNodeFrameForRender(item)
            for(const node of record.common)
                frame.updateNode(node)
        }
    }

    // Every object is found again through a chain of five tables, for every pass. It remembers its own entries instead
    setMemory(renderer)
    {
        const objects = renderer._objects
        const get = objects.get.bind(objects)
        const entries = new WeakMap()
        let turn = 0
        objects.get = (object, material, scene, camera, lights, context, clipping, pass) =>
        {
            const source = renderer._currentSourceMaterial
            let list = entries.get(object)
            if(!list)
                entries.set(object, list = [])
            let entry
            for(let i = 0; i < list.length; i++)
            {
                const other = list[i]
                if(other.material === material && other.source === source && other.context === context && other.lights === lights && other.pass === pass)
                {
                    entry = other
                    break
                }
            }
            // Now and then three.js looks at it completely, by turns
            if(entry && !clipping && ++ entry.age < 40 && entry.geometry === object.geometry && entry.version === material.version && (!source || entry.sourceVersion === source.version) && entry.receiveShadow === object.receiveShadow)
            {
                entry.item.camera = camera
                return entry.item
            }

            const item = get(object, material, scene, camera, lights, context, clipping, pass)
            if(!entry)
            {
                entry = { material, source, context, lights, pass }
                list.push(entry)
                turn = (turn + 7) % 40
            }
            if(entry.item !== item)
            {
                entry.item = item
                const { dispose } = item
                const owner = entry
                item.dispose = (...args) =>
                {
                    const index = list.indexOf(owner)
                    if(index !== -1 && owner.item === item)
                        list.splice(index, 1)
                    return dispose.apply(item, args)
                }
            }
            entry.age = entry.geometry ? 0 : turn
            entry.geometry = object.geometry
            entry.version = material.version
            entry.sourceVersion = source?.version
            entry.receiveShadow = object.receiveShadow
            return item
        }
    }

    // Everything is sent once more
    reset()
    {
        this.epoch++
    }

    check(item, usual)
    {
        const state = item.getNodeBuilderState()
        let record = this.records.get(item)
        if(!record || record.state !== state || record.geometry !== item.geometry)
        {
            record = this.inspect(item, state)
            this.records.set(item, record)
            for(const group of item.getBindings())
                for(const binding of group.bindings)
                    if(binding.isUniformsGroup)
                        binding.update = compare
            usual(item)
            return FULL
        }
        if(!record.isSimple)
            return usual(item)

        // Always asked, it also prepares the frame for this object
        const { renderId } = this.nodes.getNodeFrameForRender(item)
        const isSent = this.shared.get(state) === renderId
        this.shared.set(state, renderId)
        return record.last = this.hasChanged(item, record) ? FULL : isSent ? NONE : SHARED
    }

    hasChanged(item, record)
    {
        let hasChanged = false
        if(record.epoch !== this.epoch)
        {
            record.epoch = this.epoch
            hasChanged = true
        }
        const { elements } = item.object.matrixWorld
        const { matrix, sources, properties, values } = record
        for(let i = 0; i < 16; i++)
        {
            if(matrix[i] !== elements[i])
            {
                matrix[i] = elements[i]
                hasChanged = true
            }
        }
        // Attributes and textures: another one, or new content
        for(let i = 0; i < sources.length; i++)
        {
            const source = sources[i]
            const value = source.uniform ? source.uniform.value : source.value
            if(source.value !== value || source.version !== value.version)
            {
                source.value = value
                source.version = value.version
                hasChanged = true
            }
        }
        const { material } = item
        for(let i = 0; i < properties.length; i++)
        {
            const value = material[properties[i]]
            if(value?.isColor)
            {
                const last = values[i]
                if(last.r !== value.r || last.g !== value.g || last.b !== value.b)
                {
                    last.r = value.r
                    last.g = value.g
                    last.b = value.b
                    hasChanged = true
                }
            }
            else if(values[i] !== value)
            {
                values[i] = value
                hasChanged = true
            }
        }
        return hasChanged
    }

    inspect(item, state)
    {
        const { object, geometry, material } = item
        const record = { state, geometry, isSimple: false, epoch: this.epoch, matrix: new Float64Array(object.matrixWorld.elements), sources: [], properties: [], values: [] }
        if(!object.isMesh || object.isSkinnedMesh || object.isBatchedMesh || object.morphTargetInfluences || item.bundle)
            return record

        // Values that three.js works out for each object, and where they come from
        const known = new Set()
        for(const node of state.updateNodes)
        {
            const type = node.constructor.type
            if(type === 'UniformGroupNode')
                continue
            if(type === 'MaterialReferenceNode')
            {
                const value = material[node.property]
                if(typeof value !== 'number' && !value?.isColor || node.property.includes('.'))
                    return record
                record.properties.push(node.property)
                record.values.push(value.isColor ? { r: value.r, g: value.g, b: value.b } : value)
                known.add(node.node)
            }
            else if(type === 'ModelNode' && node.scope === 'worldMatrix')
                known.add(node.uniformNode)
            else if(type === 'UniformNode')
            {
                // Direction of the surface and position of textures. Whole matrices may follow the camera
                if(node.getUpdateType() === 'object' && node.value?.isMatrix4)
                    return record
                known.add(node)
            }
            else if(node.getUpdateType() === 'object' && !(type === 'ReferenceNode' && node.reference?.mapSize))
                return record
        }

        for(const group of item.getBindings())
        {
            for(const binding of group.bindings)
            {
                if(binding.isSampledTexture)
                {
                    const uniform = binding.textureNode ?? binding.nodeUniform?.node
                    if(!uniform?.value)
                        return record
                    record.sources.push({ uniform, value: uniform.value, version: uniform.value.version })
                }
                else if(binding.isUniformsGroup)
                {
                    if(!binding.groupNode.shared && binding.uniforms.some(({ nodeUniform }) => !known.has(nodeUniform.node)))
                        return record
                }
                else if(binding.isUniformBuffer)
                {
                    // Places of a few trees or fences: known by the culling, which says when they change
                    const attribute = this.findAttribute(binding.buffer)
                    if(!attribute)
                        return record
                    record.sources.push({ value: attribute, version: attribute.version })
                }
                else if(!binding.isSampler)
                    return record
            }
        }

        const attributes = [ ...item.getAttributes(), ...(geometry.index ? [ geometry.index ] : []) ]
        for(const attribute of attributes)
        {
            const value = attribute.isInterleavedBufferAttribute ? attribute.data : attribute
            record.sources.push({ value, version: value.version })
        }
        // What three.js runs for every object, and what is the same for all
        record.common = state.updateNodes.filter(node => node.constructor.type === 'UniformGroupNode' || node.getUpdateType() !== 'object' || node.constructor.type === 'ReferenceNode')
        record.isSimple = true
        return record
    }

    findAttribute(array)
    {
        for(const { meshes, attributes } of this.game.culling?.items ?? [])
        {
            const found = [ ...meshes, ...attributes ].find(({ attribute }) => attribute.array === array)
            if(found)
                return found.attribute
        }
        return null
    }
}
