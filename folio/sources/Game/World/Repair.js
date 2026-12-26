import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Player } from '../Player.js'
import { clamp, lerp, smoothstep } from '../utilities/maths.js'
import { withTint } from '../Worlds/Worlds.js'
import { getCar, getCarMaterial, SIZE } from './Cars.js'
import { box, part, tube } from './Props.js'
import { Rider } from './Rider.js'
import { doorSound, pumpSound, puncture, ratchetSound } from './Recovery/sounds.js'

const HEIGHT = 1.12                             // The driver next to a car of 1.3 times its size
const WALK = 2.1                                // Metres a second
const ARM = [ 0.36, 0.34 ], LEG = [ 0.575, 0.56 ]
const WORK = 5.2                                // Seconds at the tyre
// The front left door, in the space of the car: from, to and the lower edge. Its upper corner follows the windscreen
const DOORS = { ridge: [ - 0.16, 0.78, 0.79 ], s70: [ - 0.19, 0.71, 0.77 ], runner: [ - 0.28, 0.72, 0.68 ], s79: [ - 0.15, 0.75, 0.74 ] }
const TOP = 1.78, WINDOW = 1.34, SLOPE = 0.86
const NAMES = [ 'front right', 'front left', 'rear right', 'rear left' ]
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1)

/**
 * A puncture, and the driver who mends it: opens the door, gets out, takes the kit around the car to the flat tyre, kneels down, plugs
 * and pumps it, walks back and sits in. The driver is the rider of the bike
 */
export class Repair
{
    constructor(trail)
    {
        this.trail = trail
        this.game = trail.game
        this.isOn = false
        this.time = 0
        this.turn = new THREE.Quaternion()
        this.place = new THREE.Vector3()
    }

    // Bang, then the air goes out
    burst(i)
    {
        const { trail, game } = this, { items } = game.physicalVehicle.car, wheel = items[i]
        if(wheel.isFlat || this.isOn)
            return
        wheel.isFlat = true
        puncture()
        game.haptics?.play('hit', 0.8)
        game.world.effects.burst('dust', { x: wheel.hub.x, y: wheel.hub.y - 0.3, z: wheel.hub.z }, 6, 2.6, 1.2, 0.7)
        trail.warn(`Puncture, ${NAMES[i]}. ${trail.run?.patches > 0 ? 'Stop and press Repair (K)' : 'No kit left: new tyre at the next checkpoint'}`, 'hit')
    }

    get flat()
    {
        return this.trail.truck.isOn ? this.game.physicalVehicle.car.items.findIndex(({ isFlat }) => isFlat) : - 1
    }

    get flats()
    {
        return this.trail.truck.isOn ? this.game.physicalVehicle.car.items.flatMap(({ isFlat }, i) => isFlat ? [ i ] : []) : []
    }

    setDriver()
    {
        const rider = this.game.world.visualVehicle?.model?.userData.rider
        if(!rider)
            return false
        this.driver = new Rider(rider.mesh.geometry, rider.mesh.material, { position: new THREE.Vector3(), angle: 0 })
        this.driver.mesh.castShadow = true
        this.driver.group.scale.setScalar(HEIGHT)
        this.driver.group.visible = false
        const material = this.game.world.biomes.material
        // A small orange case with a handle, and the pump next to the tyre
        this.case = new THREE.Mesh(withTint(mergeGeometries([ box(0.34, 0.22, 0.13, '#ff7a14'), box(0.35, 0.03, 0.14, '#2b2624', [ 0, 0.01, 0 ]), part(new THREE.TorusGeometry(0.06, 0.016, 5, 10, Math.PI), '#2b2624', [ 0, 0.11, 0 ]), box(0.05, 0.05, 0.02, '#d9dcdf', [ 0.08, 0.03, 0.07 ]), box(0.05, 0.05, 0.02, '#d9dcdf', [ - 0.08, 0.03, 0.07 ]) ]), 1.2), material)
        this.pump = new THREE.Mesh(withTint(mergeGeometries([ tube(0.045, 0.045, 0.42, 8, '#d63a22', [ 0, 0.23, 0 ]), box(0.26, 0.03, 0.12, '#2b2624', [ 0, 0.015, 0 ]) ]), 1.2), material)
        this.handle = new THREE.Mesh(withTint(mergeGeometries([ tube(0.014, 0.014, 0.4, 6, '#d9dcdf', [ 0, - 0.2, 0 ]), box(0.3, 0.035, 0.035, '#2b2624') ]), 1.2), material)
        for(const mesh of [ this.case, this.pump, this.handle ])
        {
            mesh.castShadow = true
            mesh.visible = false
            this.game.scene.add(mesh)
        }
        this.game.scene.add(this.driver.group)
        return true
    }

    // Cut out of the body along its edges, so that it can turn on its hinge. What is left of the body has the hole
    setDoor()
    {
        const { truck } = this.trail, car = getCar(truck.name)
        // With the dents it has now
        const body = truck.metal.geometry, state = `${truck.name} ${truck.metal.hits} ${truck.metal.level}`
        if(!car || !body || this.doorOf === state)
            return
        this.doorOf = state
        this.removeDoor()
        const [ from, to, low ] = DOORS[truck.name] ?? DOORS.ridge, { attributes, index } = body, names = Object.keys(attributes)
        // Inside where all of these are more than 0
        const planes = [ v => v[0] - from, v => to - v[0], v => v[1] - low, v => TOP - v[1], v => to - (v[1] - WINDOW) * SLOPE - v[0] ]
        const sizes = names.map(name => attributes[name].itemSize), first = names.indexOf('position')
        const lists = { door: names.map(() => []), rest: names.map(() => []) }, kept = []
        const read = (at) => names.map((name, i) => Array.from({ length: sizes[i] }, (_, k) => attributes[name].getComponent(at, k)))
        const mix = (a, b, t) => a.map((values, i) => values.map((value, k) => value + (b[i][k] - value) * t))
        const push = (list, polygon) =>
        {
            for(let i = 1; i < polygon.length - 1; i++)
                for(const vertex of [ polygon[0], polygon[i], polygon[i + 1] ])
                    vertex.forEach((values, n) => { list[n].push(...values) })
        }
        for(let i = 0; i < index.count; i += 3)
        {
            const list = [ index.getX(i), index.getX(i + 1), index.getX(i + 2) ]
            const isNear = list.every(at => attributes.position.getZ(at) < - 0.5) && list.some(at => attributes.position.getX(at) > from) && list.some(at => attributes.position.getX(at) < to) && list.some(at => attributes.position.getY(at) > low)
            if(!isNear)
            {
                kept.push(...list)
                continue
            }
            let polygon = list.map(read)
            for(const plane of planes)
            {
                const inside = [], outside = []
                polygon.forEach((a, n) =>
                {
                    const b = polygon[(n + 1) % polygon.length], da = plane(a[first]), db = plane(b[first])
                    ;(da >= 0 ? inside : outside).push(a)
                    if(da >= 0 !== db >= 0)
                    {
                        const cut = mix(a, b, da / (da - db))
                        inside.push(cut)
                        outside.push(cut)
                    }
                })
                outside.length > 2 && push(lists.rest, outside)
                polygon = inside
                if(polygon.length < 3)
                    break
            }
            polygon.length > 2 && push(lists.door, polygon)
        }
        const make = (list) =>
        {
            const geometry = new THREE.BufferGeometry()
            names.forEach((name, i) => { geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(list[i]), sizes[i])) })
            return geometry
        }
        const material = getCarMaterial(), { material: plain } = this.game.world.biomes, long = to - from, middle = (from + to) / 2
        this.closed = body
        this.open = new THREE.BufferGeometry()
        this.open.setIndex(kept)
        for(const name of names)
            this.open.setAttribute(name, attributes[name])
        this.frame = new THREE.Mesh(make(lists.rest), material)
        this.hinge = new THREE.Group()
        this.hinge.position.set(to, 0, - 0.8)
        const panel = new THREE.Mesh(make(lists.door), material), dark = '#14110f'
        panel.position.copy(this.hinge.position).negate()
        // What is behind it, and its inner side
        const lining = new THREE.Mesh(withTint(mergeGeometries([ box(long - 0.06, WINDOW - low - 0.06, 0.03, '#2a2420', [ - long / 2, (WINDOW + low) / 2, 0.09 ]), box(long * 0.5, 0.06, 0.07, '#4a4038', [ - long * 0.5, (WINDOW + low) / 2 + 0.05, 0.12 ]) ]), 1), plain)
        const inside = this.inside = new THREE.Mesh(withTint(mergeGeometries([ box(long, TOP - low, 0.04, dark, [ middle, (TOP + low) / 2, - 0.3 ]), box(0.04, TOP - low, 0.44, dark, [ from, (TOP + low) / 2, - 0.5 ]), box(0.04, WINDOW - low, 0.44, dark, [ to, (WINDOW + low) / 2, - 0.5 ]), box(long, 0.04, 0.44, dark, [ middle, low + 0.02, - 0.5 ]), box(0.44, 0.15, 0.36, '#4a3a2e', [ middle - 0.1, low + 0.16, - 0.5 ]), box(0.13, 0.6, 0.36, '#4a3a2e', [ middle - 0.33, low + 0.5, - 0.5 ], [ 0, 0, 0.14 ]), part(new THREE.TorusGeometry(0.13, 0.018, 5, 14), '#1f1b18', [ middle + 0.22, low + 0.5, - 0.52 ], [ 0, Math.PI / 2 - 0.3, 0 ]) ]), 1), plain)
        this.hinge.add(panel, lining)
        for(const mesh of [ panel, this.frame ])
            mesh.castShadow = mesh.receiveShadow = true
        this.hinge.visible = this.frame.visible = inside.visible = false
        truck.body.add(this.hinge, this.frame, inside)
    }

    removeDoor()
    {
        // "open" shares its points with the body: that one is not thrown away here
        this.frame?.geometry.dispose()
        this.hinge?.children[0]?.geometry.dispose()
        for(const item of [ this.hinge, this.inside, this.frame ])
            item?.removeFromParent()
        this.hinge = this.inside = this.frame = this.open = null
    }

    // 0 is shut, 1 wide open
    swing(amount)
    {
        const { hinge, inside, open, closed } = this, { body } = this.trail.truck
        if(!hinge)
            return
        const isOpen = amount > 0.001
        hinge.visible = inside.visible = this.frame.visible = isOpen
        body.geometry = isOpen ? open : closed
        hinge.rotation.y = - amount * 1.15
    }

    // From the button. True when there is something to do
    start()
    {
        const { trail, game } = this, { run, kit } = trail, { physicalVehicle: vehicle, player } = game, i = this.flat
        if(i < 0 || run?.state !== 'running' || this.isOn)
            return i >= 0
        const say = (text) => { trail.warn(text, 'gust'); return true }
        if(!(run.patches > 0))
            return say('No puncture kit left. New tyre at the next checkpoint')
        if(vehicle.xzSpeed > 0.6)
            return say('Stop first')
        if(vehicle.upward.y < 0.75)
            return say('Too steep to get out')
        if(vehicle.car.water && vehicle.car.depth > 0.6)
            return say('Too deep to get out')
        if(!this.driver && !this.setDriver())
        {
            // Without the model it is only a wait
            run.patches--
            vehicle.car.items[i].isFlat = false
            return say('Tyre mended')
        }
        this.setDoor()
        const { wheels } = trail.truck, holder = wheels[i].parent.position, side = Math.sign(holder.z), out = Math.abs(holder.z) * SIZE + 0.75, long = holder.x * SIZE, end = 3.15
        // Around the car, in its own space: x to the front, z to the right
        const way = this.way = [ [ 0.2, - 1.05 ], [ 0.05, - out - 0.25 ] ]
        if(side > 0)
        {
            const nose = long > 0 ? end : - end - 0.2
            way.push([ nose, - out ], [ nose, out ])
        }
        way.push([ long - 0.12, side * out ])
        this.steps = way.map((point, n) => n ? Math.hypot(point[0] - way[n - 1][0], point[1] - way[n - 1][1]) : 0)
        this.length = this.steps.reduce((sum, step) => sum + step, 0)
        this.walk = this.length / WALK
        Object.assign(this, { isOn: true, time: 0, wheel: i, side, beat: 0, phase: 0, stride: 0, isDone: false, isShut: false, was: null })
        const { forward } = vehicle
        this.angle = this.driver.group.rotation.y = Math.atan2(- forward.z, forward.x) + Math.PI / 2
        this.total = 1.5 + this.walk * 2 + WORK + 1.5
        player.state = Player.STATE_LOCKED
        kit.park(true)
        doorSound(true)
        game.view.chase.film = (eye, aim) => this.film(eye, aim)
        document.documentElement.classList.add('is-mending')
        return true
    }

    // Beside the driver, a little behind and never in the ground
    film(eye, aim)
    {
        const { physicalVehicle: vehicle, terrain } = this.game, { side, wheel } = this
        const front = wheel < 2 ? 1 : - 1, k = Math.min(1, Math.min(this.time, this.total - this.time) / 0.9)
        eye.set(front * 1.3 + Math.sin(this.time * 0.25) * 0.8, 1.05, side * 5.6).applyQuaternion(vehicle.quaternion).add(vehicle.position)
        eye.y = Math.max(eye.y, terrain.getHeight(eye.x, eye.z) + 1.1)
        // On the way around the car the camera keeps to the driver's side
        const t = smoothstep(this.time, 0.4, 1.5 + this.walk) * smoothstep(this.total - this.time, 0.4, 1.5 + this.walk)
        if(side > 0)
        {
            const start = (this.filmA ??= new THREE.Vector3()).set(1.8, 1.2, - 5.4).applyQuaternion(vehicle.quaternion).add(vehicle.position)
            const middle = (this.filmB ??= new THREE.Vector3()).set(front * 8, 2.4, 0).applyQuaternion(vehicle.quaternion).add(vehicle.position)
            const a = (1 - t) * (1 - t), b = 2 * t * (1 - t), c = t * t
            eye.set(start.x * a + middle.x * b + eye.x * c, start.y * a + middle.y * b + eye.y * c, start.z * a + middle.z * b + eye.z * c)
            eye.y = Math.max(eye.y, terrain.getHeight(eye.x, eye.z) + 1.1)
        }
        aim.copy(this.driver.group.position).y += 0.85
        aim.lerp(vehicle.position, 0.35)
        return this.isOn ? Math.max(0.0001, k * k * (3 - 2 * k)) : 0
    }

    // Ground below a place of the car's own space
    stand(x, z)
    {
        const { physicalVehicle: vehicle, terrain, physics, RAPIER } = this.game, place = this.place.set(x, 0, z).applyQuaternion(vehicle.quaternion).add(vehicle.position)
        const ray = this.ray ??= new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: - 1, z: 0 })
        Object.assign(ray.origin, { x: place.x, y: vehicle.position.y + 1.6, z: place.z })
        const ground = terrain.getHeight(place.x, place.z), hit = physics.world.castRay(ray, 5, true, RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC | RAPIER.QueryFilterFlags.EXCLUDE_SENSORS)
        place.y = hit ? Math.max(ground, ray.origin.y - hit.timeOfImpact) : ground
        return place
    }

    // "work" from 0, walking, to 1, on one knee at the tyre
    pose(work, delta)
    {
        const { driver, phase, stride, time } = this, { bones } = driver, [ pelvis, chest, head ] = bones, { turn } = this
        const step = Math.sin(phase), up = lerp(1.17 - Math.abs(step) * 0.035 * stride, 0.62, work), beat = Math.sin(time * 7.5), isPump = this.isPumping
        pelvis.position.set(0, up, 0)
        pelvis.quaternion.setFromAxisAngle(Z, 0.12 - work * 0.2)
        chest.position.copy(pelvis.position)
        chest.quaternion.setFromAxisAngle(Y, - step * 0.12 * stride).multiply(turn.setFromAxisAngle(Z, 0.52 - work * (isPump ? 0.42 + beat * 0.09 : 0.5)))
        head.position.set(0.37, 0.57, 0).applyQuaternion(chest.quaternion).add(chest.position)
        head.quaternion.setFromAxisAngle(Z, - 0.05 - work * 0.42)
        for(const sign of [ 1, - 1 ])
        {
            const at = sign > 0 ? 3 : 9, own = sign * step
            const vector = (x, y, z) => new THREE.Vector3(x, y, z * sign)
            const ankle = vector(own * 0.36 * stride, 0.1 + Math.max(0, Math.cos(phase) * sign) * 0.15 * stride, 0.12).lerp(sign > 0 ? vector(- 0.5, 0.13, 0.17) : vector(0.34, 0.1, 0.2), work)
            const foot = bones[at + 5]
            foot.position.copy(ankle)
            foot.quaternion.setFromAxisAngle(Z, (- own * 0.25 * stride) * (1 - work) - (sign > 0 ? work * 1.1 : 0))
            driver.bend(bones[at + 3], bones[at + 4], vector(0.02, - 0.05, 0.12).applyQuaternion(pelvis.quaternion).add(pelvis.position), ankle, LEG, sign > 0 && work > 0.5 ? vector(0.6, - 1, 0) : vector(1, 0.25, 0.1))
            const shoulder = vector(0.33, 0.49, 0.24).applyQuaternion(chest.quaternion).add(chest.position)
            // At the pump both hands go up and down together, with the plug one of them turns
            const busy = isPump ? vector(0.52, 0.62 + beat * 0.13, 0.13) : sign > 0 ? vector(0.6 + Math.cos(time * 9) * 0.05, 0.52 + Math.sin(time * 9) * 0.06, 0.08) : vector(0.62, 0.42, 0.22)
            const wrist = vector(- own * 0.3 * stride + 0.04, 0, 0.09)
            wrist.set(shoulder.x + wrist.x, shoulder.y - 0.62, shoulder.z + wrist.z).lerp(busy, work)
            const hand = bones[at + 2]
            hand.position.copy(wrist)
            hand.quaternion.setFromAxisAngle(Z, lerp(- 1.1, - 0.2, work))
            driver.bend(bones[at], bones[at + 1], shoulder, wrist, ARM, vector(- 1, - 0.3, 0.5))
        }
        // Follows the way it goes, softly
        driver.group.rotation.y += Math.atan2(Math.sin(this.angle - driver.group.rotation.y), Math.cos(this.angle - driver.group.rotation.y)) * Math.min(1, delta * 9)
    }

    update(delta)
    {
        if(!this.isOn)
            return
        const { trail, game, driver, walk, way, steps } = this, { run, kit } = trail, { physicalVehicle: vehicle, player } = game
        // Towed away, over, or left
        if(run?.state !== 'running' || trail.isTowing || !trail.truck.isOn || vehicle.xzSpeed > 2.5)
            return this.end(false)
        kit.isParked = true
        run.calm = Math.max(run.calm, 0.5)
        const time = this.time += delta, { total } = this, out = 1.5, back = total - out - walk
        const isWork = time > out + walk && time < back
        this.swing(Math.min(smoothstep(time, 0.05, 0.75), 1 - smoothstep(time, total - 0.75, total - 0.1)))
        if(!this.isShut && time > total - 0.35)
        {
            this.isShut = true
            doorSound(false)
        }
        // Metres of the way that are behind the driver
        const metres = time < out ? smoothstep(time, 0.6, out) * steps[1] : isWork ? this.length : time < back ? steps[1] + (time - out) / walk * (this.length - steps[1]) : time < back + walk ? this.length - (time - back) / walk * (this.length - steps[1]) : (1 - smoothstep(time, total - out, total - 0.8)) * steps[1]
        let left = metres, n = 1
        while(n < way.length - 1 && left > steps[n])
            left -= steps[n++]
        const k = clamp(left / (steps[n] || 1), 0, 1), a = way[n - 1], b = way[n], x = lerp(a[0], b[0], k), z = lerp(a[1], b[1], k)
        const { group } = driver, place = this.stand(x, z)
        // Steps down from the seat
        const seat = 1 - smoothstep(metres, 0, steps[1] * 0.8)
        place.y += seat * 0.42
        this.was ??= place.clone()
        const moved = Math.hypot(place.x - this.was.x, place.z - this.was.z)
        if(moved > 0.002)
            this.angle = Math.atan2(- (place.z - this.was.z), place.x - this.was.x)
        this.was.copy(place)
        this.stride += (clamp(moved / Math.max(0.001, delta) / WALK, 0, 1) - this.stride) * Math.min(1, delta * 9)
        this.phase += moved * 4.4
        group.position.copy(place)
        group.visible = time > 0.55 && time < total - 0.7
        if(isWork)
        {
            // Looks at the tyre
            const { forward } = vehicle, yaw = Math.atan2(- forward.z, forward.x)
            this.angle = yaw + (this.side > 0 ? Math.PI / 2 : - Math.PI / 2)
        }
        const work = Math.min(smoothstep(time, out + walk, out + walk + 0.7), 1 - smoothstep(time, back - 0.6, back)), done = clamp((time - out - walk) / WORK, 0, 1)
        this.isPumping = done > 0.45
        this.pose(work, delta)

        // The case hangs at the hand, and stands beside the tyre while it works
        const { case: kitCase, pump, handle } = this
        group.updateMatrixWorld(true)
        const reach = (px, py, pz, mesh) => { mesh.position.set(px, py, pz).applyMatrix4(group.matrixWorld); mesh.rotation.y = group.rotation.y }
        kitCase.visible = group.visible && time > 0.9
        const hand = driver.bones[11].position
        work > 0.5 ? reach(0.1, 0.13, - 0.62, kitCase) : reach(hand.x, hand.y - 0.2, hand.z, kitCase)
        pump.visible = handle.visible = isWork && this.isPumping && work > 0.6
        if(pump.visible)
        {
            reach(0.52, 0, 0, pump)
            reach(0.52, 0.6 + Math.sin(time * 7.5) * 0.13, 0, handle)
        }
        this.beat -= delta
        if(isWork && work > 0.6 && this.beat < 0)
        {
            this.beat = this.isPumping ? Math.PI * 2 / 7.5 : 0.34
            this.isPumping ? pumpSound(done) : ratchetSound()
            game.haptics?.play('tap')
        }
        // Rises while it is pumped, see Truck.js
        const tyre = vehicle.car.items[this.wheel]
        if(this.isPumping && !this.isDone)
        {
            this.isDone = true
            tyre.isFlat = false
            run.patches--
            trail.warn(`Plugged. ${run.patches ? 'One puncture kit left' : 'That was the last kit'}`, 'good')
        }
        if(time >= total)
            this.end(true)
        else if(player.state !== Player.STATE_LOCKED)
            this.end(false)
    }

    end(isWhole)
    {
        const { trail, game } = this
        this.isOn = this.isShut = false
        this.swing(0)
        for(const mesh of [ this.driver.group, this.case, this.pump, this.handle ])
            mesh.visible = false
        document.documentElement.classList.remove('is-mending')
        if(game.player.state === Player.STATE_LOCKED && trail.run?.state === 'running' && !trail.isTowing)
            game.player.state = Player.STATE_DEFAULT
        isWhole && trail.warn('Back in the car. Go!', 'good')
    }
}
