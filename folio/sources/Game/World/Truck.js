import * as THREE from 'three/webgpu'
import { Game } from '../Game.js'
import { dirt, getCar, getCarMaterial, getEmpty, getTyrePosition, getWheels, LOOSE, paint as paintColor, PAINTS, RADIUS, SIZE } from './Cars.js'
import { CARS } from '../../data/offroad.js'
import { CarBody, getAxlePosition } from './CarBody.js'
import { clamp } from '../utilities/maths.js'

const GROUND = - 0.95                   // Of the wheels, from the middle of the physics
const BREAKS = [ 0.35, 0.6, 0.82 ]      // Damage at which the bull bar, the luggage and the spare wheel are gone

/**
 * The car of the off-road game. It takes the place of the bike: same body in the physics, wider apart and heavier to turn
 */
export class Truck
{
    constructor()
    {
        this.game = Game.getInstance()
        const material = getCarMaterial()
        const add = (parent) =>
        {
            const mesh = new THREE.Mesh(this.empty ??= getEmpty(), material)
            mesh.castShadow = mesh.receiveShadow = true
            parent.add(mesh)
            return mesh
        }
        this.group = new THREE.Group()
        this.body = add(this.group)
        this.metal = new CarBody()
        this.body.geometry = getEmpty()
        this.body.geometry.setAttribute('limb', new THREE.BufferAttribute(new Float32Array(this.body.geometry.attributes.position.count), 1))
        this.body.material = this.steel = getCarMaterial(getAxlePosition())
        this.heights = [ 0, 0, 0, 0 ]
        // Hang on the body until they tear off
        this.loose = BREAKS.map(() => ({ mesh: add(this.body), isOff: false, time: 0, speed: new THREE.Vector3(), spin: new THREE.Vector3(), middle: new THREE.Vector3() }))
        this.name = 'ridge'
        this.wheels = getWheels(this.name).map(([ x, z ]) => { const holder = new THREE.Group(), mesh = add(holder); holder.position.set(x, GROUND + RADIUS, z); this.group.add(holder); return mesh })
        this.meshes = [ this.body, ...this.wheels, ...this.loose.map(({ mesh }) => mesh) ]
        // The rims stay round, only the rubber on the ground gives way
        const rubber = getCarMaterial(getTyrePosition())
        this.wheels.forEach(mesh => { mesh.material = rubber; Object.assign(mesh.userData, { flat: 0, roll: 0, foot: 0 }) })
        this.group.scale.setScalar(SIZE)
        this.group.visible = false
        this.game.scene.add(this.group)
        this.isOn = false
        
        this.turn = new THREE.Quaternion()
        this.euler = new THREE.Euler()
        this.point = new THREE.Vector3()
        this.whole = 0
    }

    // Once the files are there
    setLook(name, paint)
    {
        name = this.name = CARS[name] ? name : 'ridge'
        const places = getWheels(name)
        paintColor.value.set(PAINTS[paint] ?? PAINTS[0])
        const car = getCar(name)
        if(!car)
            return
        this.body.geometry = this.metal.set(car.body, places[0][0])
        this.wheels.forEach((mesh, i) =>
        {
            mesh.geometry = i % 2 ? car.mirrored : car.wheel
            mesh.parent.position.x = places[i][0]
            mesh.parent.position.z = places[i][1]
        })
        this.loose.forEach((item, i) =>
        {
            const geometry = item.mesh.geometry = car[LOOSE[i]]
            geometry.computeBoundingBox()
            geometry.boundingBox.getCenter(item.middle)
        })
    }

    set(isOn)
    {
        const { physicalVehicle: vehicle, world } = this.game
        this.isOn = this.group.visible = isOn
        const { place: [ x, z ], rise = 0.14, mass = 2.5 } = CARS[this.name]
        // Longer or heavier than this, and it hangs on logs and rocks at walking pace: the wheels are felt a little further in than
        // they are drawn
        const front = Math.min(x * SIZE, 1.72), belly = Math.min(x * SIZE, 1.12)
        vehicle.isTruck = isOn
        vehicle.rise = isOn ? rise : 0
        dirt.value = 0.08
        for(const item of this.loose)
            this.attach(item)
        // Skid plates: the belly slides over a stone, and it is higher and shorter than the wheels are apart
        const { body } = vehicle.chassis.physical
        for(let i = 0; i < 3; i++)
        {
            const collider = body.collider(i)
            collider.setFriction(isOn ? 0.06 : 0.4)
            i === 0 && collider.setHalfExtents(isOn ? { x: belly, y: 0.34, z: 0.88 } : { x: 1.3, y: 0.4, z: 0.85 })
        }
        world.visualVehicle.parts.chassis.visible = !isOn
        const { settings } = vehicle.wheels
        settings.offset = isOn ? { x: front, y: 0, z: z * 1.1 } : { x: 0.9, y: 0, z: 0.75 }
        settings.radius = isOn ? RADIUS * SIZE : 0.4
        vehicle.wheels.updateSettings()
        vehicle.car.set(isOn, mass, CARS[this.name])
    }

    attach(item)
    {
        item.swing = item.sway = 0
        item.isOff = false
        item.mesh.visible = true
        item.mesh.position.set(0, 0, 0)
        item.mesh.quaternion.identity()
        item.mesh.scale.setScalar(1)
        this.body.add(item.mesh)
    }

    // Flies away from the car, and stays on the ground for some seconds
    tear(item)
    {
        const { mesh, middle, speed, spin } = item, { physicalVehicle: vehicle, scene, audio } = this.game
        item.isOff = true
        item.time = 0
        scene.attach(mesh)
        speed.copy(vehicle.forward).multiplyScalar(vehicle.forwardSpeed * 0.7).add({ x: Math.random() * 3 - 1.5, y: 3 + Math.random() * 1.5, z: Math.random() * 3 - 1.5 })
        spin.set(Math.random() * 6 - 3, Math.random() * 4 - 2, Math.random() * 6 - 3)
        item.at = middle.clone().applyMatrix4(mesh.matrixWorld)
        audio.groups.get('hitDefault')?.playRandomNext(1, item.at)
    }

    // "way" is where it went when it hit, in the world
    hit(way, amount)
    {
        this.metal.dent(this.point.copy(way).applyQuaternion(this.turn.copy(this.group.quaternion).invert()), amount)
    }

    updateLoose(delta, damage)
    {
        // A repair takes the same part of the dents out
        if(damage < this.whole - 0.005)
            this.metal.mend(damage < 0.02 ? 1 : 1 - damage / this.whole)
        this.whole = damage
        const { terrain } = this.game
        this.loose.forEach((item, i) =>
        {
            if(!item.isOff)
            {
                // Its bolts go one after the other: it hangs and knocks before it falls
                const weak = clamp((damage - BREAKS[i] * 0.55) / (BREAKS[i] * 0.45), 0, 1)
                if(weak > 0 || item.swing)
                {
                    const { physicalVehicle: vehicle } = this.game, lift = vehicle.velocity.y * 60
                    item.sway = ((item.sway ?? 0) + ((lift - (item.lift ?? lift)) * 0.5 - (item.swing ?? 0) * 260) * delta) * Math.exp(- delta * 5)
                    item.lift = lift
                    item.swing = clamp((item.swing ?? 0) + item.sway * delta * weak, - 0.05, 0.05)
                    const { mesh, middle } = item, tilt = (i % 2 ? - 1 : 1) * weak * 0.09 + item.swing
                    mesh.rotation.set(tilt, 0, item.swing * 0.6)
                    // Around its own middle, and a little down
                    mesh.position.copy(middle).sub(this.point.copy(middle).applyEuler(mesh.rotation))
                    mesh.position.y -= weak * 0.035
                }
                return void (damage >= BREAKS[i] && this.tear(item))
            }
            // Repaired
            if(damage < BREAKS[i] - 0.1)
                return this.attach(item)
            const { mesh, speed, spin, at, middle } = item
            item.time += delta
            if(item.time > 7)
                mesh.visible = false
            if(!mesh.visible || speed.lengthSq() < 0.01)
                return
            speed.y -= 14 * delta
            at.addScaledVector(speed, delta)
            const ground = terrain.getHeight(at.x, at.z)
            if(at.y < ground + 0.2)
            {
                at.y = ground + 0.2
                speed.set(speed.x * 0.55, Math.abs(speed.y) > 1.2 ? Math.abs(speed.y) * 0.35 : 0, speed.z * 0.55)
                spin.multiplyScalar(0.5)
                if(speed.y === 0 && speed.lengthSq() < 0.3)
                    speed.set(0, 0, 0)
            }
            this.euler.set(spin.x * delta, spin.y * delta, spin.z * delta)
            mesh.quaternion.premultiply(this.turn.setFromEuler(this.euler)).normalize()
            mesh.position.copy(middle).negate().applyQuaternion(mesh.quaternion).add(at)
        })
    }

    update(delta)
    {
        if(!this.isOn)
            return
        const { physicalVehicle: vehicle } = this.game
        const { ground } = vehicle
        const weight = vehicle.chassis.physical.body.mass() * 9.81
        this.group.position.copy(vehicle.position)
        this.group.quaternion.copy(vehicle.quaternion)
        this.wheels.forEach((mesh, i) =>
        {
            // Each wheel turns, steers and moves as the physics has it
            const tyre = vehicle.car.items[i], y = clamp(- tyre.length, - 1.35, - 0.3)
            mesh.userData.roll = ((mesh.userData.roll ?? 0) - tyre.spin * 2 / RADIUS / SIZE * delta) % (Math.PI * 2)
            // The load presses a soft tyre flat: lower and wider, and the hub comes down with it
            const soft = tyre.isFlat ? 0.24 : clamp((30 - (this.game.world.trail?.psi ?? 21)) / 23, 0, 1) * 0.12, { parent } = mesh
            const flat = tyre.inContact ? clamp(tyre.load / weight * 4, 0, 1.6) * soft : 0
            mesh.userData.flat = (mesh.userData.flat ?? 0) + (flat - (mesh.userData.flat ?? 0)) * Math.min(1, delta * 12)
            // Never as far as the rim. On the edge of a stone it is pressed in from the front
            const low = mesh.userData.flat = Math.min(0.34, mesh.userData.flat), ahead = tyre.inContact ? clamp(- tyre.normal.dot(vehicle.forward), - 0.7, 0.7) : 0
            mesh.userData.foot += (Math.asin(ahead) - mesh.userData.foot) * Math.min(1, delta * 14)
            parent.position.y += (y / SIZE - low * RADIUS - parent.position.y) * Math.min(1, delta * 22)
            parent.rotation.y = tyre.turn
            this.heights[i] = parent.position.y
            mesh.rotation.z = mesh.userData.roll
        })
        // The body follows the middle of its wheels, with the springs in between
        // It stands still in the physics while they move below it: on a landing it goes down between them. A little lower on soft tyres
        const { shake } = this.game.world.trail.feel, low = this.wheels.reduce((sum, mesh) => sum + (mesh.userData.flat ?? 0), 0) / 4 * RADIUS
        const least = Math.min(...this.heights) - RADIUS - 0.2
        this.body.position.y = Math.max(least, - vehicle.car.stand / SIZE - RADIUS - low + shake.y)
        // Both wheels of an axle lean with it, and a bent one stands crooked
        const z = this.wheels[0].parent.position.z, { heights } = this
        this.wheels.forEach((mesh, i) =>
        {
            const pair = i < 2 ? 0 : 2, worn = vehicle.car.items[i].worn ?? 0, side = i % 2 ? - 1 : 1
            mesh.parent.rotation.x = - Math.atan((heights[pair] - heights[pair + 1]) / 2 / z) + side * worn * 0.13
            mesh.parent.rotation.y += side * worn * (i < 2 ? - 0.07 : 0.03)
        })
        for(let i = 0; i < 4; i++)
            heights[i] -= this.body.position.y
        this.metal.follow(heights, z)
        this.body.rotation.set(shake.roll, 0, shake.pitch)

        // Mud stays on the paint, a river takes it off
        const moves = Math.min(1, Math.abs(vehicle.forwardSpeed) / 3 + vehicle.spin)
        const isMud = ground.deep > 0.3, isWet = this.game.water && !this.game.worlds?.isAway && vehicle.position.y < this.game.water.surfaceElevation + 0.7
        dirt.value = clamp(dirt.value + (isWet ? - 0.25 : isMud ? 0.13 * moves : 0.0035 * moves) * delta, 0.04, 1)
        this.updateLoose(delta, this.game.world.trail?.damage ?? 0)
    }
}
