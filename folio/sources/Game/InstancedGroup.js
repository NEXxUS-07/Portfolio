import * as THREE from 'three/webgpu'
import { Game } from './Game.js'

export class InstancedGroup
{
    constructor(references = [], group = null, autoUpdate = true)
    {
        this.game = Game.getInstance()

        this.references = references
        this.group = group
        this.count = this.references.length
        this.needsUpdate = false

        this.setMeshes()

        if(autoUpdate)
        {
            this.game.ticker.events.on('tick', () =>
            {
                this.update()
            }, 13)
        }
        
        this.update()
        this.setCulling()
    }

    // Only draw the ones in view
    setCulling()
    {
        const matrices = new Float32Array(this.count * 16)
        this.culling = this.game.culling.add(this.meshes.map(mesh => ({ mesh: mesh.instance, attribute: mesh.instance.instanceMatrix, matrices: mesh.matrices })), matrices, new Float32Array(this.count))
        this.measure()
    }

    measure()
    {
        this.references.forEach((reference, i) =>
        {
            reference.matrixWorld.toArray(this.culling.matrices, i * 16)
            const scale = reference.matrixWorld.getMaxScaleOnAxis()
            this.culling.radii[i] = scale === 0 ? 0 : this.reach * scale
        })
        this.culling.isDirty = true
    }

    setMeshes()
    {
        this.meshes = []
        this.reach = 0      // From the origin to the farthest point

        this.group.traverse((_child) =>
        {
            if(_child.isMesh)
            {
                const mesh = {}

                _child.updateMatrix()
                _child.updateWorldMatrix()
                mesh.localMatrix = _child.matrix
                // mesh.localMatrix = _child.matrixWorld
                
                mesh.instance = new THREE.InstancedMesh(_child.geometry, _child.material, this.count)
                mesh.instance.name = _child.name
                mesh.instance.castShadow = _child.castShadow
                mesh.instance.receiveShadow = _child.receiveShadow
                mesh.instance.frustumCulled = false
                mesh.matrices = new Float32Array(this.count * 16)
                _child.geometry.computeBoundingSphere()
                const sphere = _child.geometry.boundingSphere.clone().applyMatrix4(_child.matrix)
                this.reach = Math.max(this.reach, sphere.center.length() + sphere.radius)
                this.game.scene.add(mesh.instance)

                this.meshes.push(mesh)
            }
        })
    }

    static getReferencesFromChildren(children)
    {
        const references = []
        
        for(const child of children)
        {
            const reference = new THREE.Object3D()
            reference.position.copy(child.position)
            reference.rotation.copy(child.rotation)
            reference.scale.copy(child.scale)
            reference.needsUpdate = true
            references.push(reference)
        }
        
        return references
    }

    static getBaseAndReferencesFromInstances(instances)
    {
        // Base
        const base = instances[0].clone()

        base.position.set(0, 0, 0)
        base.rotation.set(0, 0, 0)

        // References
        const references = InstancedGroup.getReferencesFromChildren(instances)
        
        return [ base, references ]
    }

    updateBoundings()
    {
        for(const mesh of this.meshes)
            mesh.instance.computeBoundingSphere()
    }

    update()
    {
        let updated = 0
        let i = 0
        for(const _reference of this.references)
        {
            if(this.needsUpdate || _reference.needsUpdate)
            {
                updated++
                _reference.needsUpdate = false
                _reference.updateMatrixWorld()

                for(const instancedMesh of this.meshes)
                {
                    const finalMatrix = instancedMesh.localMatrix.clone().premultiply(_reference.matrixWorld)
                    finalMatrix.toArray(instancedMesh.matrices, i * 16)
                }
            }

            i++
        }

        if(updated && this.culling)
            this.measure()

        this.needsUpdate = false
    }
}