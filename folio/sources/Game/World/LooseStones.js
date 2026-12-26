import * as THREE from 'three/webgpu'
import { Game } from '../Game.js'
import { lerp } from '../utilities/maths.js'
import { buildStone, getScanMaterial, whenScans } from './Scans.js'

const COUNT = [ 5, 9 ], AHEAD = 26, BEHIND = 9         // Metres of the trail
const EVERY = 4.5                                       // Metres from one that may lie there to the next
const DENSE = 1.1                                       // Tonnes of a cubic metre in the units of the physics: 2.5 is a car
const PLACES = { rock: 0.55, slope: 0.4, gravel: 0.45, dirt: 0.16, water: 0.2, sand: 0.08 }
const chance = (row, n) => { const v = Math.sin(row * 91.7 + n * 53.3) * 43758.5453; return v - Math.floor(v) }

/**
 * Stones that nothing holds: a tyre climbs on one, it turns away under the load, rolls or flies out behind. Only the few next to the car
 * are in the physics, and each lies at the same place for everybody
 */
export class LooseStones
{
    constructor(trail)
    {
        this.game = Game.getInstance()
        this.trail = trail
        this.items = []
        this.rows = new Set()
        this.object = new THREE.Object3D()
        this.map = null
    }

    build()
    {
        const { game: { quality, scene } } = this, most = COUNT[quality.isMobile ? 0 : 1]
        this.mesh?.removeFromParent()
        this.mesh?.geometry.dispose()
        const geometry = buildStone('pale', { peak: 'peak', amazon: 'jungle', safari: 'savanna', redrock: 'redrock' }[this.map])
        geometry.setAttribute('tint', new THREE.InstancedBufferAttribute(new Float32Array(most * 3).fill(0.95), 3))
        const mesh = this.mesh = new THREE.InstancedMesh(geometry, getScanMaterial(), most)
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
        mesh.frustumCulled = false
        mesh.castShadow = !quality.isMobile
        mesh.receiveShadow = true
        mesh.visible = false
        scene.add(mesh)
        while(this.items.length < most)
        {
            this.items.push({ body: null, row: null, r: 0.25 })
        }
    }

    free(item)
    {
        if(item.row === null)
            return
        this.rows.delete(item.row)
        item.row = null
        this.game.physics.world.removeRigidBody(item.body)
        item.body = null
    }

    clear()
    {
        for(const item of this.items)
            this.free(item)
        if(this.mesh)
            this.mesh.visible = false
        this.at = null
    }

    lay(item, row)
    {
        const { trail, game: { terrain, physics, RAPIER } } = this, metres = (row + 0.2 + chance(row, 1) * 0.6) * EVERY, side = (chance(row, 2) - 0.5) * 3.2, { x, z } = trail.getPlace(metres, side)
        const r = item.r = lerp(0.15, 0.27, chance(row, 3) ** 1.4), ground = trail.bed.getGround(x, z, terrain.getHeight(x, z))
        if(!ground)
            return
        this.rows.add(row)
        item.row = row
        item.metres = metres
        const { x: a, y: b, z: c, w } = new THREE.Quaternion().setFromEuler(new THREE.Euler(chance(row, 4) * 6, chance(row, 5) * 6, 0))
        item.body = physics.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, ground.y + r * 0.92, z).setRotation({ x: a, y: b, z: c, w }).setLinearDamping(0.5).setAngularDamping(1.6))
        physics.world.createCollider(RAPIER.ColliderDesc.ball(r).setDensity(DENSE).setFriction(0.95).setRestitution(0.05).setCollisionGroups(physics.categories.object), item.body)
        item.body.sleep()
    }

    update()
    {
        const { trail, items, object, rows } = this, { run, metres } = trail
        if(!run || !trail.isHere || trail.aside > 12 || this.game.player.isFlying)
            return void (this.at !== null && this.at !== undefined && this.clear())
        if(this.map !== trail.map.name)
        {
            this.clear()
            this.map = trail.map.name
            this.isReady = false
            whenScans(() => { this.build(); this.isReady = true })
        }
        if(!this.isReady || !trail.bed.isOn)
            return
        if(this.at === null || this.at === undefined || Math.abs(metres - this.at) > 1.5)
        {
            this.at = metres
            for(const item of items)
                if(item.row !== null && (item.metres < metres - BEHIND || item.metres > metres + AHEAD + 8))
                    this.free(item)
            const from = Math.max(6, Math.ceil((metres + 5) / EVERY)), to = Math.min(Math.floor((metres + AHEAD) / EVERY), Math.floor(trail.length / EVERY) - 3)
            for(let row = from; row <= to; row++)
            {
                if(rows.has(row) || chance(row, 6) > (PLACES[trail.bed.getKind((row + 0.5) * EVERY)] ?? 0))
                    continue
                const item = items.find(item => item.row === null)
                if(!item)
                    break
                this.lay(item, row)
            }
        }
        let count = 0
        for(const { body, row, r } of items)
        {
            if(row === null)
                continue
            object.position.copy(body.translation())
            object.quaternion.copy(body.rotation())
            // The model stands on the ground with its middle at the foot
            object.scale.set(r * 1.08, r * 1.15, r * 1.08)
            object.updateMatrix()
            object.matrix.multiply(this.low ??= new THREE.Matrix4().makeTranslation(0, - 0.35, 0))
            this.mesh.setMatrixAt(count++, object.matrix)
        }
        this.mesh.count = count
        this.mesh.visible = count > 0
        this.mesh.instanceMatrix.needsUpdate = count > 0
    }
}
