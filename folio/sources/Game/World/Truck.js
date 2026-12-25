import * as THREE from 'three/webgpu'
import { Game } from '../Game.js'
import { dirt, getCar, getCarMaterial, getEmpty, getWheels, LOOSE, paint as paintColor, PAINTS, RADIUS, SIZE } from './Cars.js'
import { CARS } from '../../data/offroad.js'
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
        // Hang on the body until they tear off
        this.loose = BREAKS.map(() => ({ mesh: add(this.body), isOff: false, time: 0, speed: new THREE.Vector3(), spin: new THREE.Vector3(), middle: new THREE.Vector3() }))
        this.name = 'ridge'
        this.wheels = getWheels(this.name).map(([ x, z ]) => { const mesh = add(this.group); mesh.position.set(x, GROUND + RADIUS, z); mesh.rotation.order = 'YXZ'; return mesh })
        this.meshes = [ this.body, ...this.wheels, ...this.loose.map(({ mesh }) => mesh) ]
        this.group.scale.setScalar(SIZE)
        this.group.visible = false
        this.game.scene.add(this.group)
        this.isOn = false
        this.steering = this.roll = 0
        this.turn = new THREE.Quaternion()
        this.euler = new THREE.Euler()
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
        this.body.geometry = car.body
        this.wheels.forEach((mesh, i) =>
        {
            mesh.geometry = i % 2 ? car.mirrored : car.wheel
            mesh.position.x = places[i][0]
            mesh.position.z = places[i][1]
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
        const { place: [ x, z ], rise = 0.14, spring = 1 } = CARS[this.name]
        // Longer or heavier than this, and it hangs on logs and rocks at walking pace: the wheels are felt a little further in than
        // they are drawn
        const front = Math.min(x, 1.12)
        vehicle.isTruck = isOn
        vehicle.rise = isOn ? rise : 0
        vehicle.spring = isOn ? spring : 1
        dirt.value = 0.08
        for(const item of this.loose)
            this.attach(item)
        // Skid plates: the belly slides over a stone, and it is higher and shorter than the wheels are apart
        const { body } = vehicle.chassis.physical
        for(let i = 0; i < 3; i++)
        {
            const collider = body.collider(i)
            collider.setFriction(isOn ? 0.06 : 0.4)
            i === 0 && collider.setHalfExtents(isOn ? { x: front, y: 0.34, z: 0.88 } : { x: 1.3, y: 0.4, z: 0.85 })
        }
        world.visualVehicle.parts.chassis.visible = !isOn
        const { settings } = vehicle.wheels
        settings.offset = isOn ? { x: front, y: 0, z: z * 1.1 } : { x: 0.9, y: 0, z: 0.75 }
        settings.radius = isOn ? RADIUS * SIZE : 0.4
        vehicle.wheels.updateSettings()
    }

    attach(item)
    {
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

    updateLoose(delta, damage)
    {
        const { terrain } = this.game
        this.loose.forEach((item, i) =>
        {
            if(!item.isOff)
                return void (damage >= BREAKS[i] && this.tear(item))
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
        const { ground, wheels } = vehicle
        this.group.position.copy(vehicle.position)
        this.group.quaternion.copy(vehicle.quaternion)
        this.steering += (vehicle.steer - this.steering) * Math.min(1, delta * 12)
        this.roll -= (vehicle.forwardSpeed * 2 + vehicle.spin * 9 * Math.sign(this.game.player.accelerating)) / RADIUS / SIZE * delta
        const sink = ground.deep * 0.1 + (ground.dig ?? 0) * 0.2
        this.wheels.forEach((mesh, i) =>
        {
            const { suspensionLength, inContact } = wheels.items[i]
            const y = clamp(- (suspensionLength ?? 0.5), - 1, - 0.18) - (inContact ? sink : 0)
            mesh.position.y += (y / SIZE - mesh.position.y) * Math.min(1, delta * 22)
            mesh.rotation.set(0, i < 2 ? this.steering : 0, this.roll)
        })
        // The body follows the middle of its wheels, with the springs in between
        const middle = this.wheels.reduce((sum, mesh) => sum + mesh.position.y, 0) / 4
        // Leans out of the turns, squats under power and dives when it brakes
        const speed = vehicle.forwardSpeed
        const push = delta > 0 ? clamp((speed - (this.lastSpeed ?? speed)) / delta, - 14, 14) : 0
        this.lastSpeed = speed
        const sway = this.sway ??= { roll: 0, rollSpeed: 0, pitch: 0, pitchSpeed: 0 }, soft = 1 / (CARS[this.name].spring ?? 1)
        const swing = (name, target) =>
        {
            const rate = `${name}Speed`
            sway[rate] += ((target - sway[name]) * 90 - sway[rate] * 9) * Math.min(delta, 0.03)
            sway[name] += sway[rate] * Math.min(delta, 0.03)
        }
        swing('roll', clamp(speed * vehicle.chassis.physical.body.angvel().y * 0.012 * soft, - 0.1, 0.1))
        swing('pitch', clamp(push * 0.008 * soft, - 0.07, 0.07))
        this.body.rotation.set(sway.roll, 0, sway.pitch)
        const shake = Math.abs(this.game.player.accelerating) * 0.006 * Math.sin(this.game.ticker.elapsed * 60)
        this.body.position.y = middle - RADIUS + shake

        // Mud stays on the paint, a river takes it off
        const moves = Math.min(1, Math.abs(vehicle.forwardSpeed) / 3 + vehicle.spin)
        const isMud = ground.deep > 0.3, isWet = this.game.water && !this.game.worlds?.isAway && vehicle.position.y < this.game.water.surfaceElevation + 0.7
        dirt.value = clamp(dirt.value + (isWet ? - 0.25 : isMud ? 0.13 * moves : 0.0035 * moves) * delta, 0.04, 1)
        this.updateLoose(delta, this.game.world.trail?.damage ?? 0)
    }
}
