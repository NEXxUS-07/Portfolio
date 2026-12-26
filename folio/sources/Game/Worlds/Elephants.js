import { clamp } from '../utilities/maths.js'
import { crunchSound, stompSound } from '../World/Recovery/sounds.js'

const NEAR = 21, CALM = 33                      // Metres: closer it gets angry, further it lets go
const PATIENCE = 2.6                            // Seconds it warns before it runs
const FAST = 8.2, REACH = 3.1
const AWAY = 62                                 // Metres to the trees afterwards
const wrap = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle))

/**
 * An elephant that a car comes too close to. It turns to the car, lifts its head, trumpets and scrapes the ground; who drives on is left
 * alone. Who stays, or uses the horn, is rammed and rolled over, and then it goes away into the trees
 */
export class Elephants
{
    constructor(animals)
    {
        this.animals = animals
        this.game = animals.game
        this.spot = null
        this.rest = 6
        this.game.inputs.events.on('honk', (action) => { if(action.active) this.isHonked = true })
    }

    get trail()
    {
        return this.game.world.trail
    }

    call(loud)
    {
        this.trail.feel.wild.isOn !== false && this.trail.feel.wild.play('elephant', loud)
    }

    canStart(spot)
    {
        const { trail, game } = this, { run } = trail
        return !this.spot && this.rest <= 0 && !spot.hasGone && spot.size > 0.7 && spot.near < NEAR && run?.state === 'running' && trail.truck.isOn && !trail.isTowing && !trail.repair?.isOn && !(run.calm > 1) && !game.party?.watch.isOn
            // Not while the photo of the errand is taken
            && !(trail.map.name === 'safari' && this.isPosing?.())
    }

    /**
     * The state of this one for the picture, or nothing when it only grazes
     */
    move(spot, time, delta, terrain)
    {
        if(spot.hasGone)
            return spot.near > 90 ? this.comeBack(spot) : { x: 0, y: - 50, z: 0, size: 0 }
        if(this.canStart(spot))
        {
            this.spot = spot
            Object.assign(this, { mode: 'warn', time: 0, x: spot.lastX ?? spot.x, z: spot.lastZ ?? spot.z, yaw: spot.turned ?? spot.yaw, speed: 0, beat: 0, step: 0, isHonked: false })
            this.call(0.75)
            this.trail.warn('The elephant is angry: drive on!', 'hit')
            this.game.haptics?.play('near')
        }
        if(this.spot !== spot)
            return null
        return this.act(spot, delta, terrain)
    }

    comeBack(spot)
    {
        spot.hasGone = false
        return null
    }

    act(spot, delta, terrain)
    {
        const { game, trail } = this, { position } = game.player, dx = position.x - this.x, dz = position.z - this.z, away = Math.hypot(dx, dz) || 1, toCar = Math.atan2(- dz, dx)
        this.time += delta
        let goal = toCar, wanted = 0, pitch = 0
        const isOver = trail.run?.state !== 'running' || trail.isTowing
        if(this.mode === 'warn')
        {
            // Head up, then down again and again, with dust around the feet
            pitch = 0.1 + Math.sin(this.time * 4.2) * 0.09
            this.beat = Math.sin(this.time * 5) * 0.5
            this.paw = (this.paw ?? 0) - delta
            if(this.paw < 0)
            {
                this.paw = 0.55
                stompSound(clamp(1 - away / 45, 0.1, 0.7))
                game.world.effects.burst('dust', { x: this.x + dx / away * 1.6, y: terrain.getHeight(this.x, this.z) + 0.2, z: this.z + dz / away * 1.6 }, 5, 2, 1.4, 1.5)
            }
            if(away > CALM || isOver)
                this.leave(false)
            else if(this.time > PATIENCE || this.isHonked && this.time > 0.8)
            {
                this.mode = 'charge'
                this.time = 0
                this.call(1)
                trail.warn('It charges!', 'hit')
            }
        }
        else if(this.mode === 'charge')
        {
            wanted = FAST
            // Heavy: it cannot turn as quickly as a car
            if(away < REACH && this.speed > 2.5)
                this.ram(dx / away, dz / away)
            else if(away > CALM + 8 || this.time > 9 || isOver)
                this.leave(false)
        }
        else if(this.mode === 'stand')
        {
            pitch = 0.16 * Math.sin(Math.min(1, this.time / 0.5) * Math.PI / 2)
            if(this.time > 1.9)
            {
                this.mode = 'leave'
                this.time = 0
            }
        }
        else
        {
            goal = this.way
            wanted = this.isDone ? 3.6 : 2
            const gone = Math.hypot(this.x - this.from[0], this.z - this.from[1])
            if(gone > AWAY || this.time > 34)
            {
                this.spot = null
                this.rest = 38
                spot.hasGone = true
                return { x: 0, y: - 50, z: 0, size: 0 }
            }
        }
        this.speed += clamp(wanted - this.speed, - delta * 9, delta * (this.mode === 'charge' ? 5.5 : 2.5))
        const turn = wrap(goal - this.yaw)
        this.yaw += clamp(turn, - delta, delta) * (this.mode === 'charge' ? 1.7 : 1.3)
        this.x += Math.cos(this.yaw) * this.speed * delta
        this.z -= Math.sin(this.yaw) * this.speed * delta
        const y = terrain.getHeight(this.x, this.z)
        if(this.speed > 0.3)
        {
            this.beat = (this.beat + this.speed * delta * 1.9) % (Math.PI * 2)
            this.step += this.speed * delta
            if(this.step > 1.7)
            {
                this.step = 0
                const near = clamp(1 - away / 42, 0, 1) * Math.min(1, this.speed / 5)
                stompSound(near)
                near > 0.35 && game.haptics?.play('rumble', near)
                game.world.effects.burst('dust', { x: this.x, y: y + 0.2, z: this.z }, this.mode === 'charge' ? 5 : 2, 2.4, 1.5, 1.6)
            }
        }
        const run = clamp(this.speed / FAST, 0, 1)
        spot.turned = this.yaw          // No other easing on top
        return { x: this.x, y: y + Math.abs(Math.sin(this.beat)) * 0.12 * run, z: this.z, yaw: this.yaw, pitch: pitch - run * 0.07 + Math.sin(this.beat * 2) * 0.035 * run, beat: this.beat, size: spot.size }
    }

    // The head goes below the sill and lifts: the car turns over to the other side
    ram(x, z)
    {
        const { game, trail } = this, { physicalVehicle: vehicle, haptics, view, world, player } = game, { body } = vehicle.chassis.physical, speed = body.linvel(), { forward } = vehicle
        body.setLinvel({ x: speed.x * 0.3 + x * 4.2, y: 4.6, z: speed.z * 0.3 + z * 4.2 }, true)
        // Around its own length, whichever side was hit. From the front or behind it is thrown over the nose a little too
        const side = Math.sign(x * - forward.z + z * forward.x) || 1, roll = 5.4 * side
        body.setAngvel({ x: forward.x * roll, y: side * 0.7, z: forward.z * roll }, true)
        crunchSound(1)
        haptics?.play('crash', 1)
        view.chase.land(1)
        world.effects.burst('dust', player.position, 18, 6, 4, 1.5)
        trail.warn('Rolled by an elephant!', 'hit')
        trail.hurt(0.12)
        trail.run.calm = Math.max(trail.run.calm, 2.2)
        this.mode = 'stand'
        this.time = 0
        this.speed = 0
        this.isDone = true
        this.trumpet = setTimeout(() => { this.call(0.9) }, 700)
        this.setWay()
    }

    setWay()
    {
        // Straight away from the trail
        const { trail } = this, a = trail.points[Math.max(0, trail.index - 1)], b = trail.points[Math.min(trail.points.length - 1, trail.index + 1)], place = trail.getPlace(trail.metres)
        const x = b[0] - a[0], z = b[1] - a[1], side = Math.sign((this.x - place.x) * - z + (this.z - place.z) * x) || 1
        this.way = Math.atan2(- x * side, - z * side)
        this.from = [ this.x, this.z ]
    }

    leave(isDone)
    {
        this.mode = 'leave'
        this.isDone = isDone
        this.time = 0
        this.setWay()
    }

    update(delta)
    {
        this.rest = Math.max(0, this.rest - delta)
        // The map was left on the way
        if(this.spot && !this.trail.run)
        {
            this.spot = null
            this.rest = 10
        }
    }
}
