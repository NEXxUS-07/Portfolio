import { clamp } from '../utilities/maths.js'
import { Game } from '../Game.js'
import { CARS } from '../../data/offroad.js'
import { crunchSound } from '../World/Recovery/sounds.js'

const NEAR = 16, FAR = 22
const LONG = 2.3, WIDE = 1.12, HIGH = 0.4        // Half of a car as it is drawn
export const CAR_GROUP = 0x4000                 // Cars only touch cars with these
const GROUPS = CAR_GROUP << 16 | CAR_GROUP
const BACK = 3.2                                // How fast it comes back to its place after a push

/**
 * The cars of the others can be touched. Each is a body with the weight of its car that follows the place that comes over the network:
 * a push from behind moves both, as on the other device the same happens the other way round
 */
export class Bumpers
{
    constructor()
    {
        this.game = Game.getInstance()
        this.items = new Map()
        this.seen = new Set()
        this.quiet = 0
        this.game.ticker.events.on('tick', () => { this.update() }, 12)
    }

    remove(key)
    {
        this.game.physics.world.removeRigidBody(this.items.get(key).body)
        this.items.delete(key)
    }

    // The box of the own car for this. It weighs nothing, and is not there on the bike
    setOwn(isOn)
    {
        const { physics, RAPIER, physicalVehicle: vehicle } = this.game
        if(!this.own)
            this.own = physics.world.createCollider(RAPIER.ColliderDesc.cuboid(LONG, HIGH, WIDE).setDensity(0).setFriction(0.25).setRestitution(0.08), vehicle.chassis.physical.body)
        this.own.setCollisionGroups(isOn ? GROUPS : 0)
        this.isOwn = isOn
    }

    // In the space of the own car, whether the two boxes are in each other
    getGap(position, vehicle)
    {
        const { forward } = vehicle, x = position.x - vehicle.position.x, z = position.z - vehicle.position.z, size = Math.hypot(forward.x, forward.z) || 1
        return Math.max(Math.abs(x * forward.x + z * forward.z) / size - LONG * 2, Math.abs(z * forward.x - x * forward.z) / size - WIDE * 2, Math.abs(position.y - vehicle.position.y) - 1.3)
    }

    follow(key, position, quaternion, name, delta)
    {
        const { physics, RAPIER, physicalVehicle: vehicle } = this.game, away = position.distanceTo(vehicle.position)
        let item = this.items.get(key)
        if(away > (item ? FAR : NEAR))
            return
        if(!item)
        {
            // Not while they stand in each other: both would be thrown away
            if(this.getGap(position, vehicle) < 0.12)
                return
            const { x, y, z } = position, body = physics.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z).setGravityScale(0).setCanSleep(false))
            physics.world.createCollider(RAPIER.ColliderDesc.cuboid(LONG, HIGH, WIDE).setMass(CARS[name]?.mass ?? 2.5).setFriction(0.25).setRestitution(0.08).setCollisionGroups(GROUPS), body)
            this.items.set(key, item = { body, last: position.clone(), hit: 0 })
        }
        this.seen.add(key)
        const { body, last } = item, at = body.translation()
        const jump = last.distanceTo(position) > 6, step = Math.max(delta, 1 / 120)
        const speed = { x: (position.x - last.x) / step, y: (position.y - last.y) / step, z: (position.z - last.z) / step }
        last.copy(position)
        if(jump || Math.hypot(at.x - position.x, at.y - position.y, at.z - position.z) > 2.2)
            body.setTranslation({ x: position.x, y: position.y, z: position.z }, true)
        else
        {
            const pull = (goal, now) => clamp((goal - now) * 7, - BACK, BACK)
            body.setLinvel({ x: clamp(speed.x, - 30, 30) + pull(position.x, at.x), y: clamp(speed.y, - 30, 30) + pull(position.y, at.y), z: clamp(speed.z, - 30, 30) + pull(position.z, at.z) }, true)
        }
        body.setRotation({ x: quaternion.x, y: quaternion.y, z: quaternion.z, w: quaternion.w }, true)
        body.setAngvel({ x: 0, y: 0, z: 0 }, true)

        // Heard and felt once for each blow
        item.hit -= delta
        const own = vehicle.chassis.physical.body.linvel(), x = position.x - vehicle.position.x, z = position.z - vehicle.position.z, size = Math.hypot(x, z) || 1
        const force = ((own.x - speed.x) * x + (own.z - speed.z) * z) / size
        if(this.getGap(position, vehicle) < 0.16 && force > 0.7 && item.hit <= 0)
        {
            item.hit = 0.9
            const strength = clamp((force - 0.5) / 7, 0.08, 1)
            crunchSound(strength)
            this.game.haptics?.play(strength > 0.35 ? 'crash' : 'hit', strength)
            this.game.world.effects.burst('spark', { x: vehicle.position.x + x / 2, y: vehicle.position.y - 0.2, z: vehicle.position.z + z / 2 }, 4 + Math.round(strength * 8), 4, 2)
        }
    }

    update()
    {
        const { ticker, party, world, plane, physicalVehicle: vehicle, reveal } = this.game, { trail } = world ?? {}
        if(reveal?.step !== 2 || !vehicle?.isTruck && !this.items.size)
            return
        const delta = Math.min(0.1, ticker.deltaScaled)
        if(!!vehicle.isTruck !== !!this.isOwn)
            this.setOwn(!!vehicle.isTruck)
        this.seen.clear()
        if(vehicle.isTruck && !plane?.isActive && !party?.watch.isOn && !trail.isTowing)
        {
            if(party?.isOn)
                for(const rider of party.riders.values())
                    rider.isKnown && rider.car && rider.isTruck && !rider.isFlying && this.follow(rider.id, rider.car.position, rider.quaternion, rider.isTruck, delta)
            for(const { rider: { car, mesh } } of trail.run?.bots ?? [])
                car && mesh.visible && this.follow(mesh.id, car.position, mesh.quaternion, car.name, delta)
        }
        for(const key of [ ...this.items.keys() ])
            this.seen.has(key) || this.remove(key)
    }
}
