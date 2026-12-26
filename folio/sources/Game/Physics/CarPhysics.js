import { CAR_GROUP } from '../Party/Bumpers.js'
import { getForce, press, release, warm } from '../../data/brakes.js'
import { Soil } from '../../data/soil.js'
import * as THREE from 'three/webgpu'
import { clamp, lerp } from '../utilities/maths.js'

const GRAVITY = 9.81
const SUBSTEP = 1 / 260
const INERTIA = { x: 1.45, y: 2.4, z: 2.6 }          // Of a body that is longer than wide
const MIDDLE = { x: 0, y: - 0.64, z: 0 }
const WHEEL = 0.05                              // Weight of a turning wheel with its shafts, in parts of the car
const RAYS = [ - 0.84, - 0.62, - 0.4, - 0.2, 0, 0.2, 0.4, 0.62, 0.84 ]   // Along the tyre, in parts of its radius
const MIDDLE_RAY = 4
const ABOVE = 0.45                              // The rays begin this far over the hub
const SAG = 0.25                                // How far the springs give under the weight, if the car says nothing else
const TRAVEL = { up: 0.36, down: 0.3 }          // From where it stands
const CELL = 0.3, RUTS = 9000
const SOLID = 0xffff << 16 | 0xffff & ~ CAR_GROUP          // For the rays of the wheels: no tyre climbs on the car of a friend
const LANES = [ [ 2, 1 ], [ 6, - 1 ], [ 2, - 1 ], [ 6, 1 ], [ 4, 1, true ], [ 4, - 1, true ] ], TREAD = 0.15     // Rays at the edges of the tread, for what stands between the lanes
const STOP = 0.25, FREE = 0.145                 // Up from where it stands: here it is at the rubber. Less than "free" ends a strike
const FULL = 2.25                               // What a spring carries at the rubber, in parts of the weight on it: soft ones get harder on the way
const TIRED = - 0.05                            // Twice the load on a tyre holds less than twice as much: 3 % less
const STRIKE = 2.4                              // Metres per second at which the springs run out: slower ones cost nothing
const WATER = 2.5 / 2.2                         // Weight of a cubic metre, in parts of a car of 2.2 tonnes
const NOSE = 1.1, DOORS = 1.75                    // Metres of the car in the way of the water, for one of its four corners
const FLOOR = 0.42                              // The bottom of the car, below the middle of the physics
const SHEAR = 0.045, PATCH = 0.36               // Metres soft ground gives way before it holds, and how long the tyre stands on it

/**
 * A 4x4, wheel by wheel. Each tyre feels the ground with a fan of rays, so it meets a stone as a circle does: the edge pushes back and
 * up. Springs and dampers carry the body, the load on a tyre and the ground under it say what it holds, and torque it can't hold
 * spins the wheel. Open differentials send every wheel the same torque, so one in the air ends the pull until they are locked.
 * Nothing sets the speed of the car: it only moves by the forces at its four tyres
 */
export class CarPhysics
{
    constructor(vehicle)
    {
        this.vehicle = vehicle
        this.game = vehicle.game
        const vector = () => new THREE.Vector3()
        this.items = [ 0, 1, 2, 3 ].map((i) => ({
            isFront: i < 2, side: i % 2 ? - 1 : 1, spin: 0, turn: 0, load: 0, slip: 0, length: 0.9, inContact: false, rut: 0, ground: null, room: 0, rate: 0, sink: 0, last: 0.9, shear: 1, isStruck: false, body: null, move: vector(), given: vector(), wet: 0,
            hub: vector(), point: vector(), arm: vector(), normal: vector(), along: vector(), across: vector(), ahead: vector()
        }))
        this.speed = vector()
        this.turning = vector()
        this.impulse = vector()
        this.cross = vector()
        this.at = vector()
        this.local = vector()
        this.back = new THREE.Quaternion()
        this.middle = vector()
        this.ruts = new Map()
        this.soil = new Soil()
        this.lengths = RAYS.map(() => 0)
        this.drops = RAYS.map(() => 0)
        this.weights = RAYS.map(() => 0)
        this.samples = RAYS.map(() => ({ tilt: 0, rut: 0, on: null, body: null }))     // What each ray stands on
        this.steer = 0
        this.strikes = []           // Of the last step: { wheel, speed }
        this.water = null           // What the car stands in
        this.current = vector()
        this.pulls = []             // Ropes to other cars, see World/Recovery/Pull.js
        this.pressed = new Map()    // Ruts of the last moment, for the others
        this.inertia = INERTIA
        this.stand = 0.98           // Metres from the frame down to the hubs, see update()
        this.reset()
    }

    // Nothing of the last place stays: contact, springs, material and water are found again. "isClean" is a car from the garage, else
    // one that was towed: the mud in its tread and its wet tyres stay
    reset(isClean = true)
    {
        for(const wheel of this.items)
        {
            Object.assign(wheel, { spin: 0, slip: 0, load: 0, rate: 0, sink: 0, rut: 0, hold: 0, shear: 1, wet: 0, length: 0.9, last: 0.9, ease: 1, inContact: false, isStruck: true, bottom: false, body: null, on: null, base: null, ground: null })
            isClean && Object.assign(wheel, { clog: 0, damp: 0, hot: 0 })
        }
        this.strikes.length = 0
        this.water = null
        this.depth = 0
        this.steer = 0
        this.shaft = 0              // Speed of the shafts at the tyres, see World/Drivetrain.js
        this.reference = 0          // Speed the driver asks of the wheels
        this.pedal = 0              // Pressure of the foot brake
        this.force = 0              // At the wheels, in parts of the weight
        this.share = 0              // Of what the engine can give now
        this.slip = 0
        this.mean = 0
    }

    /**
     * A heavier body to turn than the bike's. Each car has its own springs, bars and balance: a soft crawler folds over a stone and keeps
     * its four wheels down, a tall wagon leans, and a light one with stiff bars lifts a wheel
     */
    set(isOn, mass = 2.5, { front = 0.5, sag = [ SAG, SAG ], sway = [ 0.3, 0.3 ], lean = 1, tall = 0.68, damp = 1, spring = 1 } = {})
    {
        const { x } = this.vehicle.wheels.settings.offset
        this.items.forEach((wheel) =>
        {
            const end = wheel.isFront ? 0 : 1, part = isOn ? (end ? 1 - front : front) / 2 : 0.25
            wheel.part = part                                   // Of the weight
            wheel.sag = isOn ? sag[end] / spring : SAG
            wheel.bar = isOn ? sway[end] * lean : 0.3
            wheel.shock = isOn ? damp : 1
            wheel.firm = Math.max(0, FULL - 1 - STOP / wheel.sag) / STOP ** 2
        })
        this.balance = { x: isOn ? (2 * front - 1) * x : 0, y: MIDDLE.y + (tall - 0.68) * 1.3, z: 0 }
        const { body } = this.vehicle.chassis.physical, k = mass / 2.5
        this.inertia = { x: INERTIA.x * k, y: INERTIA.y * k, z: INERTIA.z * k }
        body.collider(0).setMassProperties(isOn ? mass : 2.5, isOn ? this.balance : { x: 0, y: - 0.5, z: 0 }, isOn ? this.inertia : { x: 1, y: 1, z: 1 }, { x: 0, y: 0, z: 0, w: 1 })
        body.recomputeMassPropertiesFromColliders()
        isOn || body.setGravityScale(1, true)
        this.reset()
    }

    /**
     * Ruts: every tyre presses its own into soft ground, and they stay
     */
    getRut(x, z)
    {
        if(!this.ruts.size)
            return 0
        const u = x / CELL, w = z / CELL, i = Math.floor(u), k = Math.floor(w), a = u - i, b = w - k
        const at = (p, q) => this.ruts.get(p * 65536 + q) ?? 0
        return lerp(lerp(at(i, k), at(i + 1, k), a), lerp(at(i, k + 1), at(i + 1, k + 1), a), b)
    }

    press(x, z, amount, most)
    {
        const i = Math.round(x / CELL), k = Math.round(z / CELL)
        for(let p = - 1; p < 2; p++)
            for(let q = - 1; q < 2; q++)
            {
                const key = (i + p) * 65536 + k + q, was = this.ruts.get(key) ?? 0
                const now = Math.min(Math.max(was, most), was + amount * (p || q ? p && q ? 0.35 : 0.6 : 1))
                if(now > was)
                {
                    this.ruts.set(key, now)
                    this.pressed.set(key, now)
                }
            }
        this.wash()
    }

    getCell({ x, z })
    {
        return Math.round(x / CELL) * 65536 + Math.round(z / CELL)
    }

    // Another trail
    clearGround()
    {
        this.ruts.clear()
        this.soil.clear()
    }

    // The oldest are washed out
    wash()
    {
        if(this.ruts.size > RUTS)
            for(const key of this.ruts.keys())
            {
                this.ruts.delete(key)
                if(this.ruts.size < RUTS * 0.95)
                    break
            }
    }

    addImpulse(x, y, z, arm)
    {
        const { speed, turning, local, back, quaternion, mass, inertia } = this
        speed.x += x / mass
        speed.y += y / mass
        speed.z += z / mass
        local.set(arm.y * z - arm.z * y, arm.z * x - arm.x * z, arm.x * y - arm.y * x).applyQuaternion(back)
        local.set(local.x / inertia.x, local.y / inertia.y, local.z / inertia.z).applyQuaternion(quaternion)
        turning.add(local)
    }

    // How easily this point gives way along a direction
    getGive(arm, way)
    {
        const { local, back, mass, inertia } = this
        local.crossVectors(arm, way).applyQuaternion(back)
        return 1 / mass + local.x * local.x / inertia.x + local.y * local.y / inertia.y + local.z * local.z / inertia.z
    }

    // What a push along one direction does to the other
    getShare(arm, way, other)
    {
        const { local, cross, back, inertia } = this
        local.crossVectors(arm, way).applyQuaternion(back)
        cross.crossVectors(arm, other).applyQuaternion(back)
        return local.x * cross.x / inertia.x + local.y * cross.y / inertia.y + local.z * cross.z / inertia.z
    }

    getSpeed(arm, way)
    {
        const { speed: v, turning: w } = this
        return (v.x + w.y * arm.z - w.z * arm.y) * way.x + (v.y + w.z * arm.x - w.x * arm.z) * way.y + (v.z + w.x * arm.y - w.y * arm.x) * way.z
    }

    // The ground under the middle of the tyre. Over a gap the closest rays beside it say it, the lower side of the two: a wall is never the ground
    getMiddle()
    {
        const { drops } = this
        if(drops[MIDDLE_RAY] < Infinity)
            return drops[MIDDLE_RAY]
        for(let i = 1; i <= MIDDLE_RAY; i++)
        {
            const a = drops[MIDDLE_RAY - i], b = drops[MIDDLE_RAY + i]
            if(a < Infinity || b < Infinity)
                return a === Infinity ? b : b === Infinity ? a : Math.max(a, b)
        }
        return Infinity
    }

    // Where the tyre stands: its lowest circle over nine rays
    feel(wheel, radius, soft)
    {
        const { vehicle, game } = this, { upward: up, sideward } = vehicle, { ahead, hub } = wheel
        const { world } = game.physics, { body } = vehicle.chassis.physical
        const ray = this.ray ??= new game.RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: - 1, z: 0 })
        const { lengths, weights, drops, samples } = this, bed = game.world.trail?.bed
        ray.dir.x = - up.x
        ray.dir.y = - up.y
        ray.dir.z = - up.z
        const { rest } = wheel, reach = ABOVE + rest + radius + 0.1
        for(let i = 0; i < RAYS.length; i++)
        {
            const out = RAYS[i] * radius, high = Math.sqrt(radius * radius - out * out)
            const x = hub.x + ahead.x * out, y = hub.y + ahead.y * out, z = hub.z + ahead.z * out
            ray.origin.x = x + up.x * ABOVE
            ray.origin.y = y + up.y * ABOVE
            ray.origin.z = z + up.z * ABOVE
            const hit = world.castRayAndGetNormal(ray, reach, true, 8, SOLID, undefined, body)
            if(!hit)
            {
                lengths[i] = drops[i] = Infinity
                continue
            }
            const solid = hit.collider.parent(), isLoose = !!solid?.isDynamic()
            const rut = !isLoose && wheel.base.deep > 0.05 ? this.getRut(x, z) : 0
            // The stones and roots of the track itself, see World/TrailBed.js
            const bump = !isLoose && bed?.isOn && hit.normal.y > 0.6 ? bed.getBump(x, z, wheel.base.kind, rut) : 0
            drops[i] = hit.timeOfImpact - ABOVE + rut - bump
            lengths[i] = drops[i] - high
            const sample = samples[i]
            sample.tilt = hit.normal.x * sideward.x + hit.normal.y * sideward.y + hit.normal.z * sideward.z
            sample.rut = rut
            sample.on = bump > 0 ? bed.on : null
            sample.body = isLoose ? solid : null
        }
        // A narrow stone between the lanes: only what stands out of the ground beside it counts, not the slope. Where the middle of the
        // tread is over a gap its shoulders may still stand on a log or a ledge
        const isOpen = drops[MIDDLE_RAY] === Infinity
        for(const [ i, side, isGap ] of LANES)
        {
            if(isGap && !isOpen)
                continue
            const out = RAYS[i] * radius, wide = side * TREAD
            ray.origin.x = hub.x + ahead.x * out + sideward.x * wide + up.x * ABOVE
            ray.origin.y = hub.y + ahead.y * out + sideward.y * wide + up.y * ABOVE
            ray.origin.z = hub.z + ahead.z * out + sideward.z * wide + up.z * ABOVE
            const hit = world.castRay(ray, reach, true, 8, SOLID, undefined, body), drop = hit ? hit.timeOfImpact - ABOVE : Infinity
            if(!hit || drop > drops[i] - 0.11)
                continue
            drops[i] = drop
            lengths[i] = drop - Math.sqrt(radius * radius - out * out)
            const solid = hit.collider.parent(), sample = samples[i]
            sample.tilt = sample.rut = 0
            sample.on = null
            sample.body = solid?.isDynamic() ? solid : null
        }
        const was = wheel.inContact
        // Higher than the hub it is a wall: the bumper stands against it, the tyre stays on the ground below. Without ground under the
        // middle nothing over the hub carries it either
        const middle = this.getMiddle(), wall = drops[MIDDLE_RAY] < Infinity ? middle - radius * 1.2 : Math.max(0, middle - radius * 1.2)
        let best = Infinity, at = - 1
        for(let i = 0; i < RAYS.length; i++)
        {
            if(drops[i] < wall)
                lengths[i] = Infinity
            if(lengths[i] < best)
            {
                best = lengths[i]
                at = i
            }
        }
        wheel.inContact = best < rest
        // The material, the slope and the stone that gives way are those of the ray that carries, never of one that was thrown out
        const { tilt = 0, rut: pressed = 0, on = null, body: loose = null } = wheel.inContact ? samples[at] : {}
        wheel.rut = pressed
        wheel.on = on
        wheel.body = loose
        if(!wheel.inContact)
        {
            wheel.length += (rest - wheel.length) * 0.35
            return
        }
        // Soft tyres lie around an edge: the rays next to the lowest count too
        let sum = 0, out = 0
        for(let i = 0; i < RAYS.length; i++)
        {
            const weight = weights[i] = lengths[i] === Infinity ? 0 : Math.exp(- (lengths[i] - best) / soft)
            sum += weight
            out += weight * RAYS[i]
        }
        out = clamp(out / sum, - 0.8, 0.8)
        // The jump of one frame is not a jump of the spring
        const now = Math.max(best, this.stand - TRAVEL.up - 0.1)
        wheel.length = was ? Math.max(now, wheel.length - 0.16) : now
        const down = Math.sqrt(1 - out * out), lean = clamp(tilt, - 0.6, 0.6)
        wheel.normal.copy(up).multiplyScalar(down).addScaledVector(ahead, - out).addScaledVector(sideward, lean).normalize()
        const deep = Math.max(0, wheel.length) + radius * down
        wheel.point.copy(hub).addScaledVector(up, - deep).addScaledVector(ahead, out * radius)
        wheel.arm.copy(wheel.point).sub(this.middle)
        wheel.across.crossVectors(ahead, wheel.normal).normalize()
        wheel.along.crossVectors(wheel.normal, wheel.across).normalize()
        wheel.room = 1 / Math.max(0.35, wheel.normal.dot(up))
        // A stone that rolls takes the tyre with it
        wheel.move.set(0, 0, 0)
        if(wheel.body)
        {
            wheel.move.copy(wheel.body.velocityAtPoint(wheel.point))
            wheel.given.set(0, 0, 0)
        }
    }

    // Four corners of the car in the water: what each pushes away carries it, and the current takes hold of it
    soak(drive)
    {
        const { items, vehicle, middle } = this, { settings } = vehicle.wheels
        // The way says which water is near, each wheel whether it stands in it
        const near = drive.getWater?.() ?? null
        this.water = null
        this.depth = 0
        for(const wheel of items)
        {
            wheel.wet = 0
            const water = wheel.water = near && near(wheel.hub.x, wheel.hub.z, wheel.pool ??= { x: 0, y: 0, z: 0 })
            if(!water)
                continue
            // Tyres and springs below the floor, then the doors: they leak, so a part of it counts
            const bottom = wheel.hub.y - Math.min(wheel.length, wheel.rest) - settings.radius, deep = water.y - bottom
            const box = clamp(water.y - (wheel.hub.y - FLOOR), 0, 0.8)
            this.depth = Math.max(this.depth, deep)
            wheel.wet = clamp(deep, 0, 1.4)
            if(deep > 0)
                this.water = water
            wheel.floats = (clamp(deep, 0, 0.6) * 0.16 + box * 0.62) * settings.offset.x * 0.92
            const low = wheel.soaked ??= new THREE.Vector3()
            low.copy(wheel.hub).sub(middle)
            low.y -= 0.5
        }
    }

    // In each small step
    swim(h)
    {
        const { items, speed, mass, turning: w } = this
        if(!this.water)
            return
        for(const wheel of items)
        {
            if(!wheel.wet)
                continue
            const { soaked: arm, wet, water } = wheel, lift = wheel.floats * WATER * GRAVITY * h
            this.addImpulse(0, lift, 0, arm)
            const x = water.x - (speed.x + w.y * arm.z - w.z * arm.y), z = water.z - (speed.z + w.x * arm.y - w.y * arm.x), size = Math.hypot(x, z)
            // Along the car and across it: the doors are twice as long as the nose is wide, so a car that turns broadside is carried away
            const { forward } = this.vehicle, flat = Math.hypot(forward.x, forward.z) || 1, u = forward.x / flat, q = forward.z / flat
            const long = x * u + z * q, side = z * u - x * q, hold = 0.5 * WATER * 1.1 * wet * size * h
            // Never faster than the water itself
            const a = long * Math.min(hold * NOSE, mass * 0.08), b = side * Math.min(hold * DOORS, mass * 0.08)
            this.addImpulse(u * a - q * b, 0, q * a + u * b, arm)
        }
    }

    // The springs ran out: once for each blow, however long the wheel stays up there
    feelStrike(i, wheel, time)
    {
        const squeeze = wheel.inContact ? this.stand - wheel.length : 0, speed = (wheel.last - wheel.length) / time
        wheel.last = wheel.inContact ? wheel.length : wheel.rest
        wheel.bottom = squeeze > STOP
        if(squeeze < FREE)
            wheel.isStruck = false
        else if(wheel.bottom && !wheel.isStruck)
        {
            wheel.isStruck = true
            speed > STRIKE && this.strikes.push({ wheel: i, speed })
        }
    }

    /**
     * "drive": what Trail.js and Gearbox.js ask for. Forces in parts of the weight, speeds in metres per second of the physics
     */
    update(drive)
    {
        const { vehicle, items, game } = this, { ticker, player } = game
        const { body } = vehicle.chassis.physical, { settings } = vehicle.wheels
        const time = Math.min(0.12, ticker.deltaScaled), steps = clamp(Math.ceil(time / SUBSTEP), 4, 24), h = time / steps
        if(!time)
            return
        // On its roof it digs in: a rope rolls it over instead of dragging it along
        const isDug = this.pulls.length > 0 && vehicle.upward.y < 0.35
        if(isDug !== !!this.isDug)
        {
            this.isDug = isDug
            for(let i = 0; i < body.numColliders(); i++)
                body.collider(i).setFriction(isDug ? 2 : 0.4)
        }
        const mass = this.mass = body.mass(), weight = mass * GRAVITY, radius = settings.radius
        this.quaternion = vehicle.quaternion
        this.back.copy(vehicle.quaternion).invert()
        this.speed.copy(body.linvel())
        this.turning.copy(body.angvel())
        this.middle.copy(body.worldCom())
        // Where the wheels are while it stands: the same for soft and hard springs
        this.stand = 0.9 + vehicle.rise * 0.6
        for(const wheel of items)
            wheel.rest = this.stand + wheel.sag

        this.soil.time += time / 2
        // The rack takes its time, both ways
        const wish = clamp(player.steering + (drive.pull ?? 0), - 1, 1) * vehicle.steeringAmplitude * Math.min(1, 17 / Math.max(1, vehicle.xzSpeed * vehicle.xzSpeed)) * drive.turn
        this.steer += (wish - this.steer) * (1 - Math.exp(- time / (Math.abs(wish) < Math.abs(this.steer) ? 0.13 : 0.17)))
        vehicle.steer = this.steer
        const long = settings.offset.x * 2, bend = Math.tan(this.steer) / long
        const { forward, sideward, upward: up, position } = vehicle

        // Pressure in the tyre: soft ones lie flat
        const soft = lerp(0.045, 0.012, clamp((drive.psi - 8) / 22, 0, 1))
        let inContact = 0
        items.forEach((wheel, i) =>
        {
            const base = vehicle.wheels.items[i].basePosition
            wheel.hub.copy(position).addScaledVector(forward, base.x).addScaledVector(up, base.y).addScaledVector(sideward, base.z)
            // The inner wheel turns further than the outer one
            wheel.turn = wheel.isFront ? Math.atan(bend * long / (1 + bend * base.z)) : 0
            wheel.ahead.copy(forward).multiplyScalar(Math.cos(wheel.turn)).addScaledVector(sideward, - Math.sin(wheel.turn))
        })
        this.soak(drive)
        // First what lies there along the way, then what the tyre really touches, then what that holds
        items.forEach((wheel, i) =>
        {
            wheel.base = drive.getBase(wheel, vehicle.wheels.items[i].basePosition.x)
            this.feel(wheel, radius, soft)
            wheel.ground = drive.getGround(wheel)
            // What was driven here before
            const soil = wheel.inContact && wheel.ground.deep > 0.05 ? this.soil.feel(this.getCell(wheel.point), drive.rain ?? 0) : null
            if(soil)
            {
                wheel.ground.grip *= soil.grip
                wheel.ground.resist *= soil.resist
            }
            wheel.inContact && inContact++
        })

        for(const wheel of items)
        {
            const carries = weight * wheel.part
            wheel.stiff = carries / wheel.sag
            wheel.critical = 2 * Math.sqrt(wheel.stiff * mass * wheel.part) * wheel.shock
            wheel.harder = carries * wheel.firm
            wheel.stop = wheel.stiff * 5
            wheel.tie = weight / 4 / SAG * wheel.bar
            wheel.hot = warm(wheel.hot ?? 0, 0, time)
        }
        const inner = mass * WHEEL
        // By the speed of the car over the ground, not by wheels that may stand while it slides
        const isHeld = drive.isHeld && Math.abs(this.speed.dot(forward)) < 0.6
        const { most, goal, gain, band, engineBrake, train = null } = drive
        this.pedal = press(this.pedal, drive.brake, time)
        let slipping = 0, held = 0, given = 0

        for(const pull of this.pulls)
            pull.begin(this)

        for(let n = 0; n < steps; n++)
        {
            this.speed.y -= GRAVITY * h
            this.swim(h)
            for(const pull of this.pulls)
                pull.step(h, this)
            const mean = this.mean = (items[0].spin + items[1].spin + items[2].spin + items[3].spin) / 4

            // Of the model before: the foot asks for a speed, and the engine pushes as hard as it can and needs to
            this.reference += clamp(goal - this.reference, - drive.ease * h, gain * GRAVITY * h)
            this.reference = clamp(this.reference, mean - band, mean + band)
            // The brake ends the push at once, also what is left of it: only the engine still holds back
            if(drive.brake > 0)
                this.reference = clamp(this.reference, Math.min(0, mean), Math.max(0, mean))
            const over = (this.reference - mean) / band, isPushed = Math.abs(this.reference) > Math.abs(mean) || this.reference * mean < 0
            const wanted = train ? 0 : this.force = drive.isDriven ? over * (isPushed ? most : engineBrake) : 0
            given += Math.abs(wanted)
            // The engine turns the shafts, and they the wheels through the differential in the middle. What the wheels do comes back the same way
            if(train)
            {
                const { inertia } = train, wheels = inner * 4
                if(inertia > 0)
                {
                    this.force = train.step(h / 2, this.shaft)
                    this.shaft += this.force * weight * h / inertia
                    const pass = (this.shaft - mean) / (1 / inertia + 1 / wheels) * (1 - Math.exp(- h * 320))
                    this.shaft -= pass / inertia
                    for(const wheel of items)
                        wheel.spin += pass / wheels
                }
                else
                {
                    this.force = train.step(h / 2, 0)
                    this.shaft = mean
                }
            }

            // Springs, dampers and the bars between left and right
            for(let i = 0; i < 4; i++)
            {
                const wheel = items[i], other = items[i ^ 1]
                if(!wheel.inContact)
                {
                    wheel.load = 0
                    continue
                }
                const { move } = wheel, rate = wheel.rate = (this.getSpeed(wheel.arm, wheel.normal) - (wheel.body ? move.dot(wheel.normal) : 0)) * wheel.room
                wheel.length += rate * h
                const squeeze = wheel.rest - wheel.length
                if(squeeze <= 0)
                {
                    wheel.load = 0
                    continue
                }
                const more = Math.max(0, this.stand - wheel.length), stop = Math.max(0, more - STOP), { stiff } = wheel
                // A bent arm sags and hardly damps: that corner rocks on
                const worn = wheel.worn ?? 0
                let spring = stiff * (1 - worn * 0.2) * squeeze + wheel.harder * Math.min(more, STOP) ** 2 + wheel.stop * stop + wheel.tie * (other.length - wheel.length)
                spring -= rate * wheel.critical * (1 - worn * 0.62) * (rate < 0 ? 0.24 : 0.36)
                spring = clamp(spring, 0, weight * 1.6)
                // What the tyre pulls up at an edge, the spring doesn't carry
                const lift = (wheel.hold ?? 0) * wheel.along.dot(up)
                wheel.load = clamp((spring - lift) * wheel.room, spring * 0.12, weight * 1.8)
                const push = wheel.load * h, { normal } = wheel
                this.addImpulse(normal.x * push, normal.y * push, normal.z * push, wheel.arm)
                wheel.body && wheel.given.addScaledVector(normal, - push)
            }

            // Differentials. Open ones share the torque, locked ones the speed
            // 1: the one in the middle is locked, 2: the rear axle too, 3: all of them. A little friction is in every open one
            const [ fl, fr, rl, rr ] = items, { locks } = drive
            const rigid = 1 - Math.exp(- h * 260), slack = drive.lsd * weight * h / inner
            const even = (a, b, isLocked) =>
            {
                const by = (b.spin - a.spin) * 0.5, given = isLocked ? by * rigid : clamp(by, - slack, slack)
                a.spin += given
                b.spin -= given
            }
            even(fl, fr, locks > 2)
            even(rl, rr, locks > 1)
            const gap = (rl.spin + rr.spin - fl.spin - fr.spin) * 0.25, pass = locks > 0 ? gap * rigid : clamp(gap, - slack * 1.5, slack * 1.5)
            fl.spin += pass
            fr.spin += pass
            rl.spin -= pass
            rr.spin -= pass

            for(let i = 0; i < 4; i++)
            {
                const wheel = items[i], { arm, along, across, ground } = wheel
                let spin = wheel.spin + wanted * weight / 4 * h / inner
                const foot = this.pedal * (wheel.isFront ? 0.3 : 0.2) * wheel.ease * getForce(wheel.hot, wheel.damp)
                const brake = (foot + (drive.handbrake && (!wheel.isFront || Math.abs(mean) < 0.5) ? 0.5 : 0) + (isHeld ? 0.5 : 0)) * weight * h
                if(!wheel.inContact || wheel.load <= 0)
                {
                    wheel.hold = 0
                    const by = (brake + 0.004 * weight * h) / inner
                    wheel.spin = Math.abs(spin) < by ? 0 : spin - Math.sign(spin) * by
                    continue
                }
                let vLong = this.getSpeed(arm, along) - (wheel.body ? wheel.move.dot(along) : 0), vSide = this.getSpeed(arm, across) - (wheel.body ? wheel.move.dot(across) : 0)
                const sliding = Math.hypot(spin - vLong, vSide * 0.6)
                // Tread blocks take hold of an edge: more than smooth rubber on a flat stone
                const bite = 1 + ground.bite * clamp(Math.abs(wheel.normal.dot(wheel.ahead)) * 1.6, 0, 1) * clamp((0.84 - Math.abs(wheel.normal.dot(wheel.ahead))) * 5, 0, 1)
                const limit = ground.grip * bite * (1 - ground.deep * 0.3 * (1 - wheel.shear)) * (1 - ground.fade * clamp((sliding - 0.25) / 2.2, 0, 1)) * wheel.load * h * clamp(wheel.load / weight * 4, 0.35, 3) ** TIRED
                const giveLong = this.getGive(arm, along), giveSide = this.getGive(arm, across)
                // Rolling costs torque, but the bank of mud in front of the tyre pushes the car back: that takes grip
                const stop = brake + ground.resist * 0.3 * wheel.load * h
                const bank = ground.resist * 0.7 * wheel.load * h, dam = clamp(- vLong / giveLong * 0.25, - bank, bank)
                if(dam !== 0)
                {
                    this.addImpulse(along.x * dam, along.y * dam, along.z * dam, arm)
                    wheel.body && wheel.given.addScaledVector(along, - dam)
                    // The tread holds against what is left of the speed
                    const was = vLong
                    vLong = this.getSpeed(arm, along) - (wheel.body ? wheel.move.dot(along) : 0)
                    vSide += (vLong - was) * this.getShare(arm, along, across) / giveLong
                }
                // Held by the brake: the whole weight is on the tyre. Else the wheel gives way too
                let push = clamp(- vLong / giveLong * 0.45, - limit, limit), next = 0
                const need = inner * spin - push
                if(Math.abs(need) > stop)
                {
                    spin -= Math.sign(need) * stop / inner
                    push = clamp(- (vLong - spin) / (giveLong + 1 / inner), - limit, limit)
                    next = spin - push / inner
                }
                let side = - vSide / giveSide * 0.3
                const both = Math.hypot(push, side)
                if(both > limit)
                {
                    const k = limit / both
                    if(next !== 0)
                        next += push * (1 - k) / inner
                    push *= k
                    side *= k
                }
                if(foot > 0)
                    wheel.hot = warm(wheel.hot ?? 0, Math.min(foot * weight * h, Math.abs(need)) * Math.abs((spin + vLong) / 2) / mass, 0)
                wheel.ease = release(wheel.ease, { spin: next, speed: vLong, pedal: this.pedal, time: h })
                wheel.spin = next
                wheel.hold = push / h
                this.addImpulse(along.x * push + across.x * side, along.y * push + across.y * side, along.z * push + across.z * side, arm)
                wheel.body && wheel.given.addScaledVector(along, - push).addScaledVector(across, - side)
                const over = Math.abs(next - vLong)
                wheel.slip += (clamp((over - 0.2) / 1.6, 0, 1) - wheel.slip) * Math.min(1, h * 9)
            }
        }

        // Soft ground gives way under the load, and spinning wheels throw it out
        this.isMoving = Math.abs(this.mean) > 0.05 || Math.hypot(this.speed.x, this.speed.z) > 0.2
        for(const [ i, wheel ] of items.entries())
        {
            slipping += wheel.slip
            const { ground, point } = wheel
            this.feelStrike(i, wheel, time)
            // Soft ground has to give way a little before it holds: that takes some slip. A tyre in the air begins again
            if(wheel.inContact && ground.deep > 0.05)
            {
                const vLong = this.getSpeed(wheel.arm, wheel.along), ratio = Math.abs(wheel.spin - vLong) / Math.max(0.35, Math.abs(wheel.spin), Math.abs(vLong))
                wheel.shear += (1 - Math.exp(- (0.012 + ratio * PATCH) / SHEAR) - wheel.shear) * Math.min(1, time * 8)
            }
            else
                wheel.shear = wheel.inContact ? 1 : 0.3
            if(wheel.body)
            {
                const { given } = wheel, most = wheel.body.mass() * 5, size = given.length()
                size > most && given.multiplyScalar(most / size)
                wheel.body.applyImpulseAtPoint(given, point, true)
            }
            if(!wheel.inContact)
            {
                wheel.slip *= 0.9
                wheel.sink = 0
                continue
            }
            held++
            this.isMoving && ground.deep > 0.3 && !wheel.isFront && game.world.trail.marks?.add(i, point, this.quaternion, wheel.sink, ground)
            const load = wheel.load / weight * 4, pressed = ground.deep * lerp(0.05, 0.13, clamp((drive.psi - 8) / 20, 0, 1)) * Math.min(1.6, load)
            wheel.sink = wheel.rut
            if(ground.deep > 0.05)
                this.isMoving && this.soil.roll(this.getCell(point), time / 2, { load, slip: wheel.slip, speed: Math.abs(wheel.spin) * 2, deep: ground.deep, rain: drive.rain ?? 0 })
            if(ground.deep > 0.05)
                this.press(point.x, point.z, (Math.max(0, pressed - wheel.rut) * 3 + ground.deep * wheel.slip * Math.min(1.5, load) * 0.22) * time, ground.deep * 0.34)
        }
        this.slip = slipping / 4
        this.share = most > 0 ? Math.min(1, given / steps / most) : 0
        if(train)
            this.share = train.gear.isCoupled ? clamp(train.sum.force / steps / Math.max(0.001, train.gear.most * train.gear.lever), 0, 1) : 0

        // Mud in front of the tyres and water have to be moved away: harder the faster
        if(held)
        {
            const deep = items.reduce((sum, wheel) => sum + (wheel.inContact ? wheel.ground.drag : 0), 0) / 4
            const keep = Math.exp(- deep * (0.3 + Math.hypot(this.speed.x, this.speed.z) * 0.12) * time)
            this.speed.x *= keep
            this.speed.z *= keep
        }

        // A driver leans on the wheel before it goes over. Too far is too far, and in the air there is nothing to lean on
        const roll = this.turning.dot(forward), carried = drive.helpsRoll ? clamp(items.reduce((sum, wheel) => sum + (wheel.inContact ? wheel.load : 0), 0) / weight * 4, 0, 1) : 0
        if(carried > 0 && up.y > 0.25 && up.y < 0.84 && Math.abs(sideward.y) > 0.4)
            this.turning.addScaledVector(forward, (sideward.y * (0.84 - up.y) * 17 * time - (roll * sideward.y < 0 ? roll : 0) * Math.min(1, time * 4)) * carried)
        if(!held)
            this.turning.multiplyScalar(Math.exp(- time * 0.8))

        for(const pull of this.pulls)
            pull.end(this, time)

        // The gravity is in the speed already. The world doesn't add it a second time, and it must not be handed back to the world either:
        // that spreads it over its own steps and moved a car that stood on a hill up the hill, 4 cm a second at 12 degrees
        body.gravityScale() && body.setGravityScale(0, true)
        body.setLinvel(this.speed, true)
        body.setAngvel(this.turning, true)
    }
}
