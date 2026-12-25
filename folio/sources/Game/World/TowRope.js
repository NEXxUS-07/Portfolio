import * as THREE from 'three/webgpu'
import { clamp, lerp } from '../utilities/maths.js'

const LENGTH = 7.4          // Metres between the middles of two cars, with the rope just tight
const HOOK = 13, SNAP = 19
const ALONE = 14            // Seconds a rival helps

/**
 * One car pulls another. Each device only moves its own car: the rope pulls on both ends, so the one with grip drags the one
 * without. Without friends on the trail a rival ahead takes the rope for a moment.
 */
export class TowRope
{
    constructor(kit)
    {
        this.kit = kit
        this.game = kit.game
        this.partner = this.near = null
        this.speed = new THREE.Vector3()
        this.last = new THREE.Vector3()
        this.way = new THREE.Vector3()
        this.axis = new THREE.Vector3(1, 0, 0)
        this.a = new THREE.Vector3()
        this.b = new THREE.Vector3()
        this.time = this.look = 0
    }

    get party()
    {
        const { party } = this.game
        return party?.isOn ? party : null
    }

    getPosition(partner)
    {
        return partner.position ?? partner.mesh.position
    }

    // { rider } of the room, or { bot }
    find()
    {
        const { position } = this.game.player, { run } = this.kit.trail, { forward } = this.game.physicalVehicle
        let best = null, least = HOOK
        const test = (partner, place) =>
        {
            const away = place.distanceTo(position)
            if(away < least)
            {
                least = away
                best = partner
            }
        }
        for(const rider of this.party?.riders.values() ?? [])
            if(rider.isKnown && rider.isTruck && !rider.isFlying)
                test(rider, rider.position)
        if(!best && run?.state === 'running' && !run.isTogether && !this.rest)
            for(const { rider } of run.bots)
                if(rider.mesh.visible && this.way.copy(rider.mesh.position).sub(position).dot(forward) > 2)
                    test(rider, rider.mesh.position)
        return best
    }

    say(isOn)
    {
        if(this.partner?.id)
            this.party?.link.say({ e: 'tow', to: this.partner.id, on: isOn })
    }

    toggle()
    {
        const { trail } = this.kit, tell = (text) => { trail.run ? trail.warn(text, 'gust') : this.game.world.arena.hud.say(text, 1.6) }
        if(this.partner)
        {
            this.release()
            return tell('Rope off')
        }
        const near = this.find()
        if(!near)
            return tell('Drive close to another car')
        this.hook(near)
        this.say(true)
        tell(near.name ? `Rope on: ${near.name}` : 'A rival gives you a tow')
    }

    hook(partner)
    {
        this.partner = partner
        this.time = 0
        this.last.copy(this.getPosition(partner))
        this.speed.set(0, 0, 0)
        this.game.audio.groups.get('click')?.play()
        this.game.haptics?.play('land', 0.4)
    }

    // From the other side
    hear(rider, message)
    {
        if(message.to !== this.party?.link.me.id)
            return
        if(!message.on)
            return this.partner === rider && this.release(false)
        if(!this.kit.isOn || rider.position.distanceTo(this.game.player.position) > SNAP)
            return
        this.hook(rider)
        this.kit.park(false)
        this.game.world.arena.hud.say(`${rider.name} takes you on the rope`, 2)
    }

    release(isTold = true)
    {
        if(!this.partner)
            return
        isTold && this.say(false)
        if(!this.partner.id)
            this.rest = 20
        this.partner = null
        if(this.rope)
            this.rope.visible = false
    }

    update(delta)
    {
        this.rest = Math.max(0, (this.rest ?? 0) - delta)
        this.look -= delta
        if(this.look < 0)
        {
            this.look = 0.25
            this.near = this.partner ? null : this.find()
        }
        const { partner } = this
        if(!partner)
            return
        const { player, physicalVehicle: vehicle, ticker, scene } = this.game
        const place = this.getPosition(partner), isBot = !partner.id
        this.time += delta
        const isGone = isBot ? !partner.mesh.visible || this.time > ALONE || this.kit.trail.run?.state !== 'running' : !partner.isKnown || partner.isFlying || !partner.isTruck
        const way = this.way.copy(place).sub(player.position), distance = way.length()
        if(isGone || distance > SNAP || delta === 0)
            return delta === 0 || this.release()
        way.divideScalar(distance)
        // The velocity of the other end, without the jumps of the network
        this.speed.lerp(this.a.copy(place).sub(this.last).divideScalar(Math.max(delta, 0.001)).clampLength(0, 30), Math.min(1, delta * 6))
        this.last.copy(place)

        const stretch = distance - LENGTH
        if(stretch > 0)
        {
            const { body } = vehicle.chassis.physical, velocity = body.linvel(), step = ticker.deltaScaled
            const now = velocity.x * way.x + velocity.y * way.y + velocity.z * way.z
            const other = this.speed.dot(way) / 2       // A second of the physics is two
            const push = clamp(stretch * 5 + (other - now) * 2.2, 0, 13) * step
            body.setLinvel({ x: velocity.x + way.x * push, y: velocity.y + way.y * push + push * 0.1, z: velocity.z + way.z * push }, true)
            const { forward } = vehicle, isAhead = forward.dot(way) > 0
            if(isAhead)
            {
                const spin = body.angvel(), turn = forward.z * way.x - forward.x * way.z
                body.setAngvel({ x: spin.x, y: lerp(spin.y, turn * 1.8, 1 - Math.exp(- delta * 3 * Math.min(1, stretch))), z: spin.z }, true)
            }
        }

        if(!this.rope)
        {
            this.rope = new THREE.Mesh(this.kit.trail.ropeGeometry, this.game.world.biomes.material)
            scene.add(this.rope)
        }
        // From bumper to bumper
        const end = (from, forward, to, out) => out.copy(from).addScaledVector(forward, Math.sign(forward.dot(this.b.copy(to).sub(from))) * 2.3)
        const other = partner.mesh ?? partner.group
        this.kit.forward.copy(vehicle.forward)
        const start = end(player.position, this.kit.forward, place, this.a).clone()
        const stop = end(place, this.b.clone().set(1, 0, 0).applyQuaternion(partner.quaternion ?? other.quaternion), player.position, this.a)
        start.y -= 0.35
        stop.y += isBot ? 0.75 : - 0.35
        const line = stop.sub(start), length = Math.max(0.1, line.length())
        this.rope.visible = true
        this.rope.position.copy(start)
        this.rope.quaternion.setFromUnitVectors(this.axis, line.divideScalar(length))
        this.rope.scale.set(length, 1, 1)
    }
}
