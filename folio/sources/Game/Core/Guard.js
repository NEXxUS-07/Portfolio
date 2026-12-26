import { Rescue } from '../Rescue.js'
import { Resume } from '../Resume.js'

const isFine = (...list) => list.every(({ x, y, z, w = 0 }) => Number.isFinite(x + y + z + w))
const EVERY = 60                    // Looks between two kept places
const LIMIT = 4, WINDOW = 20000     // So often in so many milliseconds, then the stronger help

/**
 * What the ride needs to go on after something broke. A callback that fails doesn't stop the others, and one that keeps failing is
 * left out. A car whose place is no longer a number goes back to where it last was one
 */
export class Guard
{
    constructor(core)
    {
        this.core = core
        this.game = core.game
        this.numbers = { places: 0, callbacks: 0, physics: 0 }
        this.failures = new Map()
        this.kept = []
        this.count = 0
        this.times = []
    }

    // Returns true when the callback shouldn't be called again
    fail(callback, error)
    {
        const count = (this.failures.get(callback) ?? 0) + 1
        this.failures.set(callback, count)
        this.core.errors.add('update', error)
        if(count < 180)
            return false
        this.numbers.callbacks++
        this.core.errors.add('update', `Left out after failing ${count} times: ${error?.message}`)
        return true
    }

    // The physics itself broke: its memory can't be trusted any more. The page starts again where the rider is, see Rescue.js
    failPhysics(error)
    {
        this.numbers.physics++
        this.core.errors.add('physics', error)
        if(this.numbers.physics !== 3)
            return
        try { Resume.keep() } catch(problem) { this.core.errors.add('resume', problem) }
        Rescue.start(`Physics: ${error?.message}`)
    }

    // Before and after each step of the physics
    check()
    {
        const { game } = this, body = game.physicalVehicle?.chassis.physical?.body
        if(!body || !body.isEnabled())
            return
        const position = body.translation(), rotation = body.rotation(), speed = body.linvel(), turning = body.angvel()
        if(isFine(position, rotation, speed, turning))
        {
            this.checkWheels()
            // Only places where it stands on its wheels
            if(++ this.count % EVERY === 0 && game.physicalVehicle.wheels.inContactCount >= 2)
            {
                this.kept.push({ position, rotation })
                this.kept.length > 4 && this.kept.shift()
            }
            return
        }
        this.repair(body)
    }

    // A wheel whose turning is no number any more takes the car with it one step later
    checkWheels()
    {
        const { physicalVehicle: vehicle } = this.game
        if(!vehicle.isTruck || !vehicle.car.items || vehicle.car.items.every(({ spin }) => Number.isFinite(spin)))
            return
        this.numbers.places++
        this.core.errors.add('wheels', 'Their turning was not a number, stopped')
        for(const wheel of vehicle.car.items)
            wheel.spin = 0
    }

    repair(body)
    {
        const { game } = this, now = performance.now()
        this.numbers.places++
        this.core.errors.add('vehicle', 'Its place was not a number, put back to the last good one')
        this.times = [ ...this.times.filter(time => now - time < WINDOW), now ]
        // The newest one may be where it happens: then an older one, and at last the checkpoint or the last respawn
        const place = this.kept[Math.max(0, this.kept.length - this.times.length)], nothing = { x: 0, y: 0, z: 0 }
        const { position, rotation } = place ?? { position: { ...game.player.position, y: (game.terrain.getHeight(game.player.position.x, game.player.position.z) || 0) + 2 }, rotation: { x: 0, y: 0, z: 0, w: 1 } }
        const target = isFine(position) ? position : { x: 0, y: 6, z: 0 }
        body.resetForces(true)
        body.resetTorques(true)
        body.setTranslation({ x: target.x, y: target.y + 0.4, z: target.z }, true)
        body.setRotation(rotation, true)
        body.setLinvel(nothing, true)
        body.setAngvel(nothing, true)
        const vehicle = game.physicalVehicle
        vehicle.position.copy(target)
        vehicle.quaternion.copy(rotation)
        vehicle.velocity.set(0, 0, 0)
        vehicle.isTruck && vehicle.car.reset?.()
        if(this.times.length >= LIMIT)
        {
            this.times = []
            this.kept = []
            game.player.respawn()
        }
    }
}
