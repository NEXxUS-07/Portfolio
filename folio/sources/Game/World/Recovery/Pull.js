import * as THREE from 'three/webgpu'
import { clamp } from '../../utilities/maths.js'
import { BREAK, getLimit } from './Line.js'

const SPREAD = 0.07             // Seconds of the physics in which what the other device worked out is given to this car
const CALM = 6                   // Seconds, see soften()
const GAP = 0.25                // Seconds without news. What was missed for longer is not given to the car afterwards
const REACH = 0.01               // Metres a new rope may be too short: what the numbers on the way are rounded by
export const SILENT = 0.7       // Seconds without news: no more force
const LOST = 4                  // And no more rope
const SLOW = { spread: 0.45, gap: 3, lost: 14, most: 26 }      // Over the server the news come twice in a second
export const BYTES = 38

const wrap = (value) => (value << 16) >> 16

/**
 * The end of a rope at the own car, called by CarPhysics.js in each of its small steps.
 * One of the two devices owns the rope and works it out for both. It foretells the other hook: the last news, how old they are, and
 * what its own pull does there that the news don't tell yet. It sends the sum of its impulses. The other device gives its car just
 * these, turned around, and sends back how much of it is done. So both get the same, also when messages are lost
 */
export class Pull
{
    // "local" is the hook on the own car. "other" is { mass, isFixed }
    constructor({ key, line, local, isOwner, other })
    {
        Object.assign(this, { key, line, local, isOwner, other })
        const vector = () => new THREE.Vector3()
        this.arm = vector()
        this.position = vector()        // Of the own hook
        this.velocity = vector()
        this.far = { position: vector(), velocity: vector(), age: 0, isKnown: false, flags: 0, ack: [ 0, 0, 0 ] }
        this.a = { position: [ 0, 0, 0 ], velocity: [ 0, 0, 0 ] }
        this.b = { position: [ 0, 0, 0 ], velocity: [ 0, 0, 0 ] }
        this.todo = [ 0, 0, 0 ]
        this.done = [ 0, 0, 0 ]
        this.sums = [ 0, 0, 0 ]         // Of the owner, as heard
        this.sequence = 0
        this.last = - 1
        this.trip = 0.06                // Real seconds there and back
        this.silence = 0
        this.isSlow = !!other.isSlow
        // Over the server the owner sees the other car itself, late. The other device only does what it is told
        this.isLocal = !!other.isLocal && (isOwner || !this.isSlow)
        this.isFresh = true             // Nothing true is known yet, or no more
        // A new rope pulls nobody until its owner has seen both hooks. Too far apart: "refused" is by how many metres
        this.isReady = false
        this.refused = null
        this.isTimed = this.isLocal && !this.isSlow     // How old the news are is known
        this.told = null                // Over the server: where the other device itself says its hook is, since the yes
        this.isBlocked = false
    }

    // A rock came between the hooks, or is gone again. What was still to come is let go and counts as done, so nothing jumps later
    block(isBlocked)
    {
        this.isBlocked = isBlocked
        if(!isBlocked)
            return
        this.line.rest()
        this.todo.forEach((value, i) => { this.done[i] += value; this.todo[i] = 0 })
    }

    begin(car)
    {
        const { position } = car.vehicle
        this.arm.copy(this.local).applyQuaternion(car.vehicle.quaternion).add(position).sub(car.middle)
        this.position.copy(car.middle).add(this.arm)
        this.other.begin?.(this)
    }

    step(h, car)
    {
        const { arm, a, b, far, line, position, velocity } = this, { speed: v, turning: w } = car
        velocity.set(v.x + w.y * arm.z - w.z * arm.y, v.y + w.z * arm.x - w.x * arm.z, v.z + w.x * arm.y - w.y * arm.x)
        position.addScaledVector(velocity, h)
        if(this.isBlocked)
        {
            this.line.distance = position.distanceTo(far.position)
            return this.block(true)
        }
        if(!this.isOwner)
        {
            const k = Math.min(1, h / (this.isSlow ? SLOW.spread : SPREAD)), { todo, done } = this, give = todo.map(value => value * k)
            for(let i = 0; i < 3; i++)
            {
                todo[i] -= give[i]
                done[i] += give[i]
            }
            return car.addImpulse(give[0], give[1], give[2], arm)
        }
        if(!far.isKnown || this.silence > SILENT)
        {
            line.calm()
            this.isFresh = true
            return
        }
        far.age += h
        if(!this.isReady && !this.start())
            return
        if(this.isFresh)
        {
            this.isFresh = false
            line.resume()
        }
        const { impulse } = line, { mass, isFixed } = this.other
        for(let i = 0; i < 3; i++)
        {
            const axis = 'xyz'[i], own = isFixed ? 0 : (impulse[i] - far.ack[i]) / mass
            a.position[i] = position[axis]
            a.velocity[i] = velocity[axis]
            b.position[i] = far.position[axis] + (far.velocity[axis] - own * 0.5) * far.age
            b.velocity[i] = far.velocity[axis] - own
        }
        const share = 1 / (1 / car.mass + (isFixed ? 0 : 1 / mass)) * 0.8
        line.step(h, a, b, this.other.isSlow ? 0.3 : this.isLocal ? 0 : 0.05 + this.trip * 0.3, share)
        this.other.isSlow && this.soften(car)
        car.addImpulse(line.force[0] * h, line.force[1] * h, line.force[2] * h, arm)
    }

    tell(place)
    {
        if(!Array.isArray(place) || place.length !== 3 || !place.every(Number.isFinite))
            return
        this.told = new THREE.Vector3(...place)
        this.isTimed = true
    }

    // The one moment in which the length of a new rope is looked at. Later it may stretch as much as it can
    start()
    {
        const { far, line, position } = this
        if(this.refused !== null || !this.isTimed || this.silence > GAP)
            return false
        // Over the server the other car is still seen where it was: both what is seen and what was told count
        const away = Math.max(this.told?.distanceTo(position) ?? 0, Math.hypot(...[ 'x', 'y', 'z' ].map(axis => far.position[axis] + far.velocity[axis] * far.age - position[axis]))), over = away - getLimit(line.type)
        if(!Number.isFinite(away))
            return false
        if(over > REACH)
        {
            this.refused = over
            return false
        }
        line.begin(away)
        this.isFresh = false
        return this.isReady = true
    }

    // The other car is seen late and so always seems to hold back: who drives away from it feels only a part
    soften(car)
    {
        const { line } = this, { force } = line, { forward } = car.vehicle, { accelerating } = car.game.player
        const isDriving = Math.abs(accelerating) > 0.1, now = performance.now()
        if(isDriving && (force[0] * forward.x + force[1] * forward.y + force[2] * forward.z) * accelerating < 0)
            this.led = now
        // Also for a while after it stopped: the news that the other one has come closer is still on the way
        const size = Math.hypot(...force), most = car.mass * 9.81 * (now - (this.led ?? - Infinity) < CALM * 1000 ? 0.3 : 1), k = size > most ? most / size : 1
        line.tension = Math.min(line.tension, most)
        for(let i = 0; i < 3; i++)
            force[i] *= k
        line.strain = 0
        line.isBroken = false
    }

    end()
    {
        this.other.end?.(this)
    }

    // "delta" in real seconds. False when the other one is gone
    update(delta)
    {
        this.silence += this.isLocal ? 0 : delta
        return this.silence < (this.isSlow ? SLOW.lost : LOST)
    }

    /**
     * Messages, 30 per second
     */
    write(view, now, flags)
    {
        const { line, position, velocity, far } = this, sums = this.isOwner ? line.impulse : this.done
        view.setUint16(0, this.key)
        view.setUint16(2, this.sequence = this.sequence + 1 & 65535)
        view.setUint16(4, now & 65535)
        view.setUint16(6, far.stamp ?? 0)
        view.setUint8(8, far.stamp === undefined ? 255 : clamp(Math.round((now - far.heard) / 2), 0, 254))
        view.setUint8(9, flags)
        ;[ 'x', 'y', 'z' ].forEach((axis, i) =>
        {
            view.setFloat32(10 + i * 4, position[axis])
            view.setInt16(22 + i * 2, clamp(Math.round(velocity[axis] * 256), - 32767, 32767))
            view.setInt16(28 + i * 2, wrap(Math.round(sums[i] * 32)))
        })
        view.setUint8(34, clamp(Math.round(line.tension / line.most * 200), 0, 255))
        view.setUint8(35, this.isReady ? clamp(Math.round(line.length * 10), 1, 255) : 0)
        view.setUint8(36, Math.round(line.heat * 255))
        view.setUint8(37, Math.round(line.battery * 255))
        return view.buffer
    }

    read(view, now)
    {
        const { far, line } = this, sequence = view.getUint16(2), ahead = wrap(sequence - this.last)
        // Late or twice
        if(this.last >= 0 && ahead <= 0)
            return
        const place = [ 10, 14, 18 ].map(at => view.getFloat32(at))
        if(!place.every(Number.isFinite) || Math.hypot(place[0] - this.position.x, place[1] - this.position.y, place[2] - this.position.z) > 60)
            return
        const isLate = this.silence > (this.isSlow ? SLOW.gap : GAP)
        this.last = sequence
        this.silence = 0
        far.stamp = view.getUint16(4)
        far.heard = now
        const hold = view.getUint8(8)
        if(hold < 255 && !this.isSlow)
        {
            const trip = ((now - view.getUint16(6) & 65535) - hold * 2) / 1000
            if(trip >= 0 && trip < 3)
            {
                this.trip += (trip - this.trip) * (this.isTimed ? 0.1 : 1)
                this.isTimed = true
            }
            line.patience = BREAK + this.trip * 4
        }
        far.flags = view.getUint8(9)
        far.position.fromArray(place)
        far.velocity.set(...[ 22, 24, 26 ].map(at => view.getInt16(at) / 256))
        // A second here is two of the physics
        far.age = Math.min(0.8, this.trip)
        const sums = this.isOwner ? far.ack : this.sums, own = this.isOwner ? line.impulse : null
        for(let i = 0; i < 3; i++)
        {
            const heard = view.getInt16(28 + i * 2), base = this.isOwner ? own[i] : sums[i]
            const next = base + wrap(heard * (this.isOwner ? - 1 : 1) - Math.round(base * 32)) / 32
            if(!this.isOwner)
            {
                const all = this.todo[i] - (next - sums[i])
                this.todo[i] = isLate ? 0 : clamp(all, - (this.isSlow ? SLOW.most : 14), this.isSlow ? SLOW.most : 14)
                // Too much at once is let go, and counts as done
                this.done[i] += all - this.todo[i]
            }
            sums[i] = next
        }
        if(!this.isOwner)
        {
            line.tension += (view.getUint8(34) / 200 * line.most - line.tension) * 0.5
            // 0: the owner has not looked yet
            if(view.getUint8(35))
            {
                line.length = view.getUint8(35) / 10
                this.isReady = true
            }
            line.heat = view.getUint8(36) / 255
            line.battery = view.getUint8(37) / 255
        }
        far.isKnown = true
    }
}
