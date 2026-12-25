import * as THREE from 'three/webgpu'
import { buildTruck, getCarMaterial } from '../Cars.js'
import { getHook } from './hooks.js'

const MASS = 2.5, HEIGHT = 0.87

/**
 * A car without a driver, for training: a body of its own in the physics, deep in the mud. Always says yes
 */
export class Dummy
{
    constructor(tow, isOver)
    {
        this.tow = tow
        const { game } = tow, { RAPIER, physics, physicalVehicle: vehicle, terrain } = game, { trail } = tow.kit
        // Ahead on the trail, or in front of the car
        const place = trail.isHere && trail.aside < 6 ? trail.getPlace(Math.min(trail.length - 5, trail.metres + 9)) : (() =>
        {
            const x = vehicle.position.x + vehicle.forward.x * 9, z = vehicle.position.z + vehicle.forward.z * 9
            return { x, y: terrain.getHeight(x, z), z, angle: vehicle.yRotation }
        })()
        // On its side it shows its wheels: pulled at the upper sill it comes back on them
        const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(isOver ? Math.PI * 0.58 : 0, (place.angle ?? 0) + (isOver ? Math.PI / 2 : 0), 0, 'YXZ'))
        const body = this.body = physics.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(place.x, place.y + (isOver ? 1.5 : 1.1), place.z).setRotation(turn).setAngularDamping(0.6).setLinearDamping(0.15))
        const box = physics.world.createCollider(RAPIER.ColliderDesc.cuboid(1.9, 0.42, 0.88).setFriction(0.55), body)
        box.setMassProperties(MASS, { x: 0, y: isOver ? - 0.3 : - 0.64, z: 0 }, { x: 1, y: 2.2, z: 2 }, { x: 0, y: 0, z: 0, w: 1 })
        for(const x of [ - 1.45, 1.45 ])
            for(const z of [ - 0.85, 0.85 ])
                physics.world.createCollider(RAPIER.ColliderDesc.ball(0.5).setTranslation(x, - 0.37, z).setDensity(0).setFriction(isOver ? 0.35 : 0.5), body)
        // The cabin, or it would roll back by itself
        physics.world.createCollider(RAPIER.ColliderDesc.cuboid(1.1, 0.4, 0.72).setTranslation(- 0.2, 0.8, 0).setDensity(0).setFriction(0.55), body)
        body.recomputeMassPropertiesFromColliders()
        this.isOver = isOver
        const mesh = this.mesh = new THREE.Mesh(buildTruck('#d8b13a', 's70'), getCarMaterial())
        mesh.castShadow = mesh.receiveShadow = true
        game.scene.add(mesh)
        this.start = new THREE.Vector3(place.x, place.y, place.z)
        this.local = new THREE.Vector3()
        this.before = [ 0, 0, 0 ]
        const position = new THREE.Vector3(), quaternion = new THREE.Quaternion()
        this.end = {
            id: 'training', name: 'Training car', car: 's70', mass: MASS, isLocal: true, yes: true, position, quaternion,
            begin: (pull) => { this.begin(pull) }, end: (pull) => { this.finish(pull) }
        }
        this.update()
    }

    getHook(pull)
    {
        const item = this.tow.lines.get(pull.key), { hook } = item.a.who === this.end.id ? item.a : item.b
        const { x, y, z, w } = this.body.rotation()
        return getHook(this.end.car, hook, this.local).applyQuaternion(this.end.quaternion.set(x, y, z, w)).add(this.body.translation())
    }

    begin(pull)
    {
        const { far, line } = pull
        far.position.copy(this.getHook(pull))
        far.velocity.copy(this.body.velocityAtPoint(far.position))
        far.age = 0
        far.isKnown = true
        far.ack = [ ...line.impulse ]
    }

    // The same impulse, the other way round
    finish({ far, line })
    {
        const [ x, y, z ] = line.impulse.map((value, i) => far.ack[i] - value)
        if(x || y || z)
            this.body.applyImpulseAtPoint({ x, y, z }, far.position, true)
        far.ack = [ ...line.impulse ]
    }

    update()
    {
        const { position, quaternion } = this.end, { x, y, z, w } = this.body.rotation()
        position.copy(this.body.translation())
        quaternion.set(x, y, z, w)
        this.mesh.position.copy(position)
        this.mesh.quaternion.copy(quaternion)
        this.mesh.translateY(- HEIGHT)
        const { game } = this.tow
        if(position.distanceTo(game.player.position) > 90 || position.y < - 20)
            return this.remove()
        if(this.isDone)
            return
        // Done: some metres further, or on its wheels
        const up = 1 - 2 * (x * x + z * z)
        if(this.isOver ? up > 0.8 : position.distanceTo(this.start) > 7)
        {
            this.isDone = true
            this.tow.tell(this.isOver ? 'Back on its wheels. Well done' : 'It is out. Well done', 'good')
            game.audio.groups.get('fanfare')?.play()
            game.convoy?.count('trained')
        }
    }

    remove()
    {
        const { tow } = this, { game } = tow
        for(const item of tow.own)
            item.other === this.end && tow.drop(item)
        game.physics.world.removeRigidBody(this.body)
        this.mesh.removeFromParent()
        this.mesh.geometry.dispose()
        tow.dummy = null
    }
}
