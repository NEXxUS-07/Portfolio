import * as THREE from 'three/webgpu'

const LINES = 12, PARTS = 14, ROUNDS = 5

/**
 * Every rope between two cars, on all devices of the room. A chain of points: it hangs, lies on the ground, swings and gets straight.
 * All in one mesh
 */
export class RopeView
{
    constructor(game, geometry)
    {
        this.game = game
        const mesh = this.mesh = new THREE.InstancedMesh(geometry, game.world.biomes.material, LINES * PARTS)
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
        mesh.frustumCulled = false
        mesh.receiveShadow = true
        mesh.visible = false
        mesh.count = 0
        game.scene.add(mesh)
        this.chains = new Map()
        this.axis = new THREE.Vector3(1, 0, 0)
        this.a = new THREE.Vector3()
        this.b = new THREE.Vector3()
        this.size = new THREE.Vector3()
        this.turn = new THREE.Quaternion()
        this.matrix = new THREE.Matrix4()
    }

    remove(key)
    {
        this.chains.delete(key)
    }

    // "items" are { key, from, to, length, tension, thick }, tension from 0 to 1
    update(items, delta)
    {
        const { mesh, chains, game: { terrain, ticker } } = this
        let count = 0
        for(const key of chains.keys())
            items.some(item => item.key === key) || chains.delete(key)
        for(const { key, from, to, length, tension, thick = 1 } of items.slice(0, LINES))
        {
            let chain = chains.get(key)
            if(!chain || chain[0].distanceToSquared(from) > 100)
            {
                chain = Array.from({ length: PARTS + 1 }, (_, i) => new THREE.Vector3().lerpVectors(from, to, i / PARTS))
                chain.before = chain.map(point => point.clone())
                chains.set(key, chain)
            }
            // Where each point is on its way, then as long as the rope is
            const step = Math.min(0.033, delta), drop = 9.81 * step * step * 2, rest = Math.max(length, from.distanceTo(to)) / PARTS
            for(let i = 1; i < PARTS; i++)
            {
                const point = chain[i], before = chain.before[i], { x, y, z } = point
                point.x += (x - before.x) * 0.965
                point.y += (y - before.y) * 0.965 - drop
                point.z += (z - before.z) * 0.965
                before.set(x, y, z)
            }
            for(let round = 0; round < ROUNDS; round++)
            {
                chain[0].copy(from)
                chain[PARTS].copy(to)
                for(let i = 0; i < PARTS; i++)
                {
                    const a = chain[i], b = chain[i + 1], way = this.a.subVectors(b, a), long = way.length() || 0.001
                    way.multiplyScalar((long - rest) / long * 0.5)
                    if(long < rest)
                        way.multiplyScalar(0.15)
                    a.add(way)
                    b.sub(way)
                }
            }
            // Tight it is straight, and hums
            const tight = Math.min(1, Math.max(0, tension * 4)), hum = tension * 0.018 * Math.sin(ticker.elapsed * 90)
            for(let i = 1; i < PARTS; i++)
            {
                const point = chain[i], k = i / PARTS
                if(tight > 0)
                    point.lerp(this.b.lerpVectors(from, to, k), tight * 0.7)
                point.y = Math.max(point.y + hum * Math.sin(k * Math.PI), tight < 1 ? terrain.getHeight(point.x, point.z) + 0.05 : - Infinity)
            }
            chain[0].copy(from)
            chain[PARTS].copy(to)
            // Thinner under load, thick at the hooks
            const wide = thick * (1 - tension * 0.25)
            for(let i = 0; i < PARTS; i++)
            {
                const way = this.a.subVectors(chain[i + 1], chain[i]), long = Math.max(0.01, way.length())
                this.turn.setFromUnitVectors(this.axis, way.divideScalar(long))
                const w = i === 0 || i === PARTS - 1 ? wide * 1.9 : wide
                mesh.setMatrixAt(count++, this.matrix.compose(chain[i], this.turn, this.size.set(long, w, w)))
            }
        }
        mesh.count = count
        mesh.visible = count > 0
        if(count)
            mesh.instanceMatrix.needsUpdate = true
    }
}
