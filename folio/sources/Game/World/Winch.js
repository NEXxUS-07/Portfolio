import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { clamp } from '../utilities/maths.js'
import { ball, box, part, tube } from './Props.js'
import { withTint } from '../Worlds/Worlds.js'
import { CARS } from '../../data/offroad.js'
import { creakSound, hookSound, snapSound } from './Recovery/sounds.js'

const STIFF = 170, DAMP = 20                    // Of the line, in the units of the physics
const MOST = 9.81 * 1.5                         // The most the motor of a usual winch pulls
const REEL = 22, SHORTEST = 1.1                 // Metres of line
const FAST = 5, SLOW = 1.45                     // Metres a second: what hangs loose, and under load
const STAKE = 6                                 // Seconds a stake holds against everything the motor has
const EDGE = 0.86                               // What is left of the pull behind a rock the line lies on
const HIGH = 1.7                                // Metres a rock may stand in the line. Higher ones are in the way
const PLACE = { x: 2.12, y: - 0.42 }            // Of the drum, from the middle of the physics

/**
 * A winch of the car, in front or behind. The hook is carried out first. Then the drum takes in what hangs loose, the line gets straight, and
 * only then it pulls: CarPhysics.js calls "step" in each of its small steps, so the tension grows with the stretch of the line and never
 * pushes. The motor turns slower the harder it pulls, and stands when it can't. A line over a rock lies on it and pulls towards it
 */
export class Winch
{
    constructor(trail)
    {
        this.trail = trail
        this.game = trail.game
        const vector = () => new THREE.Vector3()
        this.target = vector()          // Where the hook is
        this.over = vector()            // The rock the line lies on
        this.nose = vector()            // Of the car, where the line comes out
        this.arm = vector()
        this.way = vector()
        this.tip = vector()             // What is drawn while the hook is carried out
        this.charge = 1
        this.reset()
    }

    reset()
    {
        Object.assign(this, { isOn: false, isRear: false, isIn: false, isOver: false, isHot: false, length: 0, load: 0, tension: 0, reel: 0, speed: 0, distance: 0, strain: 0, out: 1, turned: this.turned ?? 0, vehicle: null, wait: 0, creak: 0 })
    }

    get strength()
    {
        const { trail } = this
        return (trail.run?.settings.rope ?? CARS[trail.truck.name].rope ?? 1) * this.hold
    }

    get state()
    {
        return this.out < 1 ? 'Hooking' : this.isHot ? 'Hot' : this.load < 0.03 ? this.speed > 0.05 ? 'Taking in' : 'Slack' : this.load > 0.94 ? 'At limit' : this.isIn ? this.isOver ? 'Over rock' : 'Pulling' : 'Holding'
    }

    place()
    {
        const { physicalVehicle: vehicle } = this.game
        this.nose.set(PLACE.x * (this.isRear ? - 1 : 1), PLACE.y, 0).applyQuaternion(vehicle.quaternion).add(vehicle.position)
        return this.nose
    }

    // False when a rock stands in between
    hook(anchor, isRear)
    {
        const { nose, target, game } = this
        this.reset()
        this.isRear = isRear
        target.set(anchor.x, anchor.y - (anchor.isGround ? 0 : 0.5), anchor.z)
        this.place()
        if(!anchor.vehicle && this.look() > HIGH)
            return false
        this.isGround = !!anchor.isGround
        // A stake in the ground holds less than a tree
        this.hold = anchor.isGround ? 0.85 : 1
        this.vehicle = anchor.vehicle ?? null
        this.distance = this.measure()
        this.length = this.distance + 0.7
        this.out = 0
        this.time = Math.min(1.15, 0.45 + this.distance * 0.035)
        this.tip.copy(nose)
        this.isOn = true
        game.physicalVehicle.car.pulls.push(this)
        game.audio.groups.get('click')?.play()
        return true
    }

    release()
    {
        const { pulls } = this.game.physicalVehicle.car, at = pulls.indexOf(this)
        at >= 0 && pulls.splice(at, 1)
        this.reset()
    }

    measure()
    {
        const { nose, target, over } = this
        return this.isOver ? nose.distanceTo(over) + over.distanceTo(target) : nose.distanceTo(target)
    }

    // What stands in the line: metres above it. The line is led over the highest place
    look()
    {
        const { nose, target, over, game: { terrain, physics, RAPIER } } = this, long = nose.distanceTo(target)
        this.isOver = false
        if(long < 2.4)
            return 0
        let most = 0.12
        const test = (x, y, z, line) =>
        {
            if(y - line > most)
            {
                most = y - line
                over.set(x, y + 0.07, z)
                this.isOver = true
            }
        }
        for(let t = 1; t < long - 0.9; t += 0.6)
        {
            const k = t / long, x = nose.x + (target.x - nose.x) * k, z = nose.z + (target.z - nose.z) * k
            test(x, terrain.getHeight(x, z), z, nose.y + (target.y - nose.y) * k)
        }
        // Rocks and logs: where the line meets one, how high it is there
        const flags = RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC | RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, way = this.way.copy(target).sub(nose).divideScalar(long)
        const hit = physics.world.castRay(new RAPIER.Ray({ x: nose.x + way.x * 0.6, y: nose.y + way.y * 0.6, z: nose.z + way.z * 0.6 }, way), long - 1.7, true, flags)
        if(hit)
        {
            const at = hit.timeOfImpact + 0.75, x = nose.x + way.x * at, z = nose.z + way.z * at, line = nose.y + way.y * at
            const top = physics.world.castRay(new RAPIER.Ray({ x, y: line + 5, z }, { x: 0, y: - 1, z: 0 }), 5, true, flags)
            top && test(x, line + 5 - top.timeOfImpact, z, line)
        }
        return this.isOver ? most : 0
    }

    /**
     * For CarPhysics.js
     */
    begin(car)
    {
        this.arm.copy(this.place()).sub(car.middle)
        this.at = (this.at ??= new THREE.Vector3()).copy(this.nose)
        this.sum = this.steps = 0
    }

    step(h, car)
    {
        if(this.out < 1)
            return
        const { arm, at, way, over, target } = this, { speed: v, turning: w } = car
        const x = v.x + w.y * arm.z - w.z * arm.y, y = v.y + w.z * arm.x - w.x * arm.z, z = v.z + w.x * arm.y - w.y * arm.x
        at.x += x * h
        at.y += y * h
        at.z += z * h
        way.copy(this.isOver ? over : target).sub(at)
        const near = way.length() || 0.001
        way.divideScalar(near)
        const stretch = near + (this.isOver ? over.distanceTo(target) : 0) - this.length, most = this.most
        let pull = 0
        if(stretch > 0)
            // Straight it pulls back at once, but not with a jump
            pull = clamp(STIFF * stretch - DAMP * (x * way.x + y * way.y + z * way.z) * Math.min(1, stretch * 8), 0, most) * (this.isOver ? EDGE : 1)
        this.sum += pull
        this.steps++
        if(pull > 0)
            car.addImpulse(way.x * pull * h, way.y * pull * h, way.z * pull * h, arm)
    }

    end()
    {
        const now = this.steps ? this.sum / this.steps : 0
        this.tension += (now - this.tension) * 0.45
    }

    /**
     * Once for each step of the game, "delta" in real seconds. Returns why it let go, if it did
     */
    update(delta)
    {
        const { trail, game } = this
        if(!this.isOn)
        {
            this.charge = Math.min(1, this.charge + delta * 0.05)
            return
        }
        const { player } = game, strength = this.strength, side = this.isRear ? - 1 : 1
        this.most = MOST * strength
        if(this.vehicle)
        {
            const bot = trail.run?.bots.find(({ rider }) => rider.mesh.position === this.vehicle.position)
            // A rival on the hook waits
            if(bot)
                bot.rest = Math.max(bot.rest, 0.5)
            this.target.copy(this.vehicle.position).y += 0.2
        }
        this.place()
        // Somebody carries the hook to its place
        if(this.out < 1)
        {
            this.out = Math.min(1, this.out + delta / this.time)
            if(this.out === 1)
            {
                hookSound()
                game.haptics?.play('land', 0.4)
                this.isGround && game.world.effects.burst('dust', this.target, 7, 1.6, 1.1, 0.6)
            }
            return
        }
        this.wait -= delta
        if(this.wait < 0 && !this.vehicle)
        {
            this.wait = 0.22
            this.look()
        }
        this.distance = this.measure()
        this.load = clamp(this.tension / this.most, 0, 1)
        const isLoose = this.distance < this.length - 0.04, drives = player.accelerating * side > 0.2
        this.isIn = (this.reel > 0 || this.reel === 0 && drives) && !this.isHot
        // Wound on by hand it is quick, with a load the motor sets the pace and gives up slowly
        const wanted = this.reel < 0 ? - 2.4 : this.isIn && this.length > SHORTEST ? isLoose ? FAST : SLOW * Math.sqrt(strength) * clamp(1.06 - this.load ** 2, 0, 1) : 0
        this.speed += (wanted - this.speed) * Math.min(1, delta * (Math.abs(wanted) < Math.abs(this.speed) ? 11 : 4.5))
        if(this.load > 0.985 && this.speed > 0)
            this.speed = 0
        const was = this.length
        this.length = clamp(this.length - this.speed * delta, SHORTEST, REEL + 3)
        // More than it holds: the brake of the drum slips
        if(this.load > 0.97)
            this.length = Math.min(REEL + 3, Math.max(this.length, this.distance - this.most / STIFF))
        this.turned += (was - this.length) * 9
        this.charge = clamp(this.charge - (this.isIn ? delta * (0.003 + (isLoose ? 0 : this.load * this.load * 0.03)) : - delta * 0.03), 0, 1)
        if(this.charge === 0 && !this.isHot)
        {
            this.isHot = true
            trail.warn('The winch is hot. It holds, let it cool down', 'gust')
        }
        else if(this.charge > 0.25)
            this.isHot = false
        this.creak -= delta
        if(this.load > 0.45 && this.creak < 0)
        {
            this.creak = 0.25 + Math.random() * 0.6 * (1.3 - this.load)
            creakSound(this.load)
            this.load > 0.7 && game.haptics?.play('road', this.load)
        }
        if(game.physicalVehicle.handbrake && this.isIn && this.load > 0.9)
            trail.warn('The handbrake holds the car', 'gust')
        // A stake works itself loose
        this.strain = this.isGround && this.load > 0.93 ? this.strain + delta : Math.max(0, this.strain - delta)
        if(this.strain > STAKE * 0.45 && !this.isTold)
        {
            this.isTold = true
            trail.warn('The stake gives way: help with the wheels', 'gust')
        }
        else if(this.strain === 0)
            this.isTold = false
        if(this.strain > STAKE)
        {
            snapSound()
            game.world.effects.burst('dust', this.target, 12, 2.6, 2.4, 0.8)
            return 'The stake came out'
        }
        if(this.distance > REEL + 4.5)
            return 'The line ran out'
        // Up at the tree
        if(this.distance < 1.55 && this.length < 1.7)
            return 'There'
    }
}

/**
 * What is seen of both: the lines, the hooks with their belts and stakes, a blanket on the line, the drums
 */
export class WinchView
{
    constructor(trail, RopeView)
    {
        this.trail = trail
        this.game = trail.game
        this.ropes = new RopeView(this.game, trail.ropeGeometry)
        const material = this.game.world.biomes.material
        const add = (parts) =>
        {
            const mesh = new THREE.Mesh(withTint(mergeGeometries(parts), 1.3), material)
            mesh.visible = false
            mesh.castShadow = true
            this.game.scene.add(mesh)
            return mesh
        }
        const { PI } = Math
        this.sets = [ 0, 1 ].map(() => ({
            // Looks along x, back to the car
            hook: add([ part(new THREE.TorusGeometry(0.13, 0.042, 6, 12, PI * 1.45), '#ff8a1e', [ - 0.05, 0, 0 ], [ 0, 0, PI * 0.8 ]), box(0.2, 0.07, 0.07, '#c9ccd0', [ 0.16, 0, 0 ]), part(new THREE.TorusGeometry(0.075, 0.026, 5, 10), '#c9ccd0', [ 0.29, 0, 0 ]) ]),
            belt: add([ part(new THREE.TorusGeometry(0.3, 0.05, 4, 16), '#f2b21c', [ 0, 0, 0 ], [ PI / 2, 0, 0 ], [ 1, 1, 2.6 ]), ball(0.075, '#c9ccd0', [ 0.31, 0, 0 ]) ]),
            stake: add([ tube(0.045, 0.03, 0.95, 7, '#aeb3b8', [ 0, - 0.12, 0 ], [ 0, 0, 0.32 ]), box(0.3, 0.05, 0.3, '#ff8a1e', [ 0.02, 0.0, 0 ]), tube(0.09, 0.09, 0.06, 8, '#7a7f85', [ - 0.15, 0.34, 0 ], [ 0, 0, 0.32 ]) ]),
            cloth: add([ box(0.5, 0.035, 0.34, '#ff7a14', [ 0, 0.05, 0 ]), box(0.5, 0.3, 0.03, '#ff7a14', [ 0, - 0.1, 0.17 ], [ 0.12, 0, 0 ]), box(0.5, 0.3, 0.03, '#ff7a14', [ 0, - 0.1, - 0.17 ], [ - 0.12, 0, 0 ]), box(0.1, 0.042, 0.36, '#ffe9c4', [ 0, 0.052, 0 ]) ]),
            drum: add([ tube(0.085, 0.085, 0.44, 9, '#d63322', [ 0, 0, 0 ], [ PI / 2, 0, 0 ]), ...[ - 1, 1 ].map(s => tube(0.13, 0.13, 0.03, 10, '#565b61', [ 0, 0, s * 0.235 ], [ PI / 2, 0, 0 ])), ...[ 0, 1, 2 ].map(i => box(0.2, 0.035, 0.44, i ? '#b82a1c' : '#ff6a4a', [ 0, 0, 0 ], [ 0, 0, i * PI / 3 ])) ])
        }))
        this.axis = new THREE.Vector3(1, 0, 0)
        this.way = new THREE.Vector3()
        this.turn = new THREE.Quaternion()
        this.items = []
    }

    update(delta)
    {
        const { trail, items, sets, way, axis, game: { physicalVehicle: vehicle } } = this
        items.length = 0
        ;[ trail.first, trail.second ].forEach((winch, i) =>
        {
            const set = sets[i], isOn = winch.isOn, isDone = isOn && winch.out === 1
            for(const name in set)
                set[name].visible = isOn
            if(!isOn)
                return
            const from = winch.place(), { target, over, tip: end, load } = winch
            // In a bow to where it is hooked on
            if(isDone)
                end.copy(target)
            else
            {
                const k = winch.out * winch.out * (3 - 2 * winch.out)
                end.lerpVectors(from, target, k)
                end.y += Math.sin(k * Math.PI) * (0.5 + from.distanceTo(target) * 0.05)
            }
            const isOver = isDone && winch.isOver, near = isOver ? over : end
            if(isOver)
            {
                const behind = over.distanceTo(end), loose = Math.max(0, winch.length - winch.distance)
                items.push({ key: `${i}a`, from, to: over, length: from.distanceTo(over) + loose, tension: load }, { key: `${i}b`, from: over, to: end, length: behind + 0.02, tension: load })
            }
            else
                items.push({ key: `${i}a`, from, to: end, length: isDone ? winch.length : from.distanceTo(end) * 1.04, tension: load })
            way.copy(isOver ? over : from).sub(end).normalize()
            set.hook.position.copy(end).addScaledVector(way, 0.1)
            set.hook.quaternion.setFromUnitVectors(axis, way)
            set.belt.visible = isDone && !winch.isGround && !winch.vehicle
            set.belt.position.copy(target)
            set.belt.rotation.y = Math.atan2(- way.z, way.x)
            set.stake.visible = isDone && winch.isGround
            set.stake.position.copy(target)
            // Bends to the car before it comes out
            set.stake.rotation.set(0, Math.atan2(- way.z, way.x), - winch.strain * 0.07 - load * 0.08)
            const chain = this.ropes.chains.get(`${i}a`), middle = chain?.[7]
            set.cloth.visible = isDone && !!middle && from.distanceTo(near) > 3
            if(set.cloth.visible)
            {
                set.cloth.position.copy(middle)
                set.cloth.rotation.set(0, Math.atan2(- way.z, way.x), Math.asin(clamp(way.y, - 0.9, 0.9)))
            }
            set.drum.position.copy(from).addScaledVector(vehicle.forward, winch.isRear ? 0.1 : - 0.1)
            set.drum.quaternion.copy(vehicle.quaternion).multiply(this.turn.setFromAxisAngle(this.up ??= new THREE.Vector3(0, 0, 1), winch.turned))
        })
        if(items.length || this.wasOn)
            this.ropes.update(items, delta)
        this.wasOn = items.length > 0
    }
}
