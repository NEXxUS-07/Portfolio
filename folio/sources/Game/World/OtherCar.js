import * as THREE from 'three/webgpu'
import { Game } from '../Game.js'
import { getGlow, getGlowMaterial } from './Lamps.js'
import { buildParts, getCarMaterial, getWheels, RADIUS, SIZE } from './Cars.js'
import { clamp } from '../utilities/maths.js'

const REST = 0.92, SHORT = 0.42, LONG = 1.3     // Metres from the middle of the car down to the hubs
const R = RADIUS * SIZE

/**
 * The car of somebody else. Only its place comes over the network: the four wheels look for the ground below them, roll and
 * steer the way it moves, and the body leans on its springs. So it drives on the ground, and never above it
 */
export class OtherCar
{
    constructor(name, tint, isFine = false)
    {
        this.game = Game.getInstance()
        this.name = name
        const parts = this.parts = buildParts(tint, name, isFine), material = getCarMaterial(), places = getWheels(name)
        const add = (geometry, parent) => { const mesh = new THREE.Mesh(geometry, material); mesh.castShadow = mesh.receiveShadow = true; parent.add(mesh); return mesh }
        this.group = new THREE.Group()
        this.group.scale.setScalar(SIZE)
        this.group.visible = false
        this.body = add(parts.body, this.group)
        this.wheels = places.map(([ x, z ], i) =>
        {
            const holder = new THREE.Group(), mesh = add(i % 2 ? parts.mirrored : parts.wheel, holder)
            holder.position.set(x, - REST / SIZE, z)
            this.group.add(holder)
            return { holder, mesh, x: x * SIZE, z: z * SIZE, isFront: x > 0, length: REST }
        })
        this.long = places[0][0] * 2 * SIZE
        this.position = new THREE.Vector3()
        this.last = new THREE.Vector3(Infinity, 0, 0)
        this.forward = new THREE.Vector3()
        this.up = new THREE.Vector3()
        this.side = new THREE.Vector3()
        this.point = new THREE.Vector3()
        this.turn = new THREE.Quaternion()
        this.euler = new THREE.Euler()
        this.speed = this.yaw = this.steer = this.lean = this.dive = this.lift = this.roll = 0
        this.game.scene.add(this.group)
        this.setLamps()
    }

    // Two in front, two behind and the bar on the roof, each pair in one piece. The same for all cars
    setLamps()
    {
        const { geometry } = this.body
        geometry.computeBoundingBox()
        const { min, max } = geometry.boundingBox, wide = max.z * 0.68
        this.lamps = [ [ 'fog', max.x + 0.03, 0.72, wide * 0.92, 0.2, 1 ], [ 'head', max.x + 0.03, 0.98, wide, 0.27, 1 ], [ 'roof', max.x * 0.2, max.y + 0.06, wide * 0.6, 0.2, 1 ], [ 'tail', min.x - 0.03, 0.98, wide, 0.17, - 1 ] ].map(([ kind, x, y, z, size, way ]) =>
        {
            const mesh = new THREE.Mesh(getGlow(way, size, z), getGlowMaterial(kind))
            mesh.position.set(x, y, 0)
            mesh.visible = false
            this.body.add(mesh)
            return mesh
        })
        this.lights = 0
    }

    // Off, fog, high beam, all. The lamps behind are brighter on the brake
    setLights(mode, isBraking)
    {
        const [ fog, head, roof, tail ] = this.lamps
        fog.visible = mode > 0
        head.visible = mode > 0
        roof.visible = mode === 3
        tail.visible = mode > 0 || isBraking
        tail.scale.set(1, isBraking ? 1.5 : 1, isBraking ? 1.12 : 1)
    }

    // Metres below a point: bridges, logs and rocks near the player are in the physics, the rest is the terrain
    getDepth(point, isNear)
    {
        const { terrain, physics, RAPIER } = this.game, { up } = this
        let depth = (point.y - terrain.getHeight(point.x, point.z)) / Math.max(0.5, up.y)
        if(isNear)
        {
            const ray = this.ray ??= new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: - 1, z: 0 })
            Object.assign(ray.origin, { x: point.x, y: point.y, z: point.z })
            Object.assign(ray.dir, { x: - up.x, y: - up.y, z: - up.z })
            const hit = physics.world.castRay(ray, 4, true, RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC | RAPIER.QueryFilterFlags.EXCLUDE_KINEMATIC | RAPIER.QueryFilterFlags.EXCLUDE_SENSORS)
            if(hit)
                depth = Math.min(depth, hit.timeOfImpact)
        }
        return depth
    }

    // "position" is the middle of the car as its own physics has it
    update(delta, position, quaternion, away)
    {
        const { group, forward, up, side, last, wheels, body } = this
        forward.set(1, 0, 0).applyQuaternion(quaternion)
        up.set(0, 1, 0).applyQuaternion(quaternion)
        side.set(0, 0, 1).applyQuaternion(quaternion)
        const isMoved = last.distanceTo(position) > 12
        const speed = isMoved ? 0 : ((position.x - last.x) * forward.x + (position.y - last.y) * forward.y + (position.z - last.z) * forward.z) / delta
        const yaw = Math.atan2(- forward.z, forward.x), turn = isMoved ? 0 : Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw)) / delta
        last.copy(position)
        this.yaw = yaw
        const ease = 1 - Math.exp(- delta * 7), before = this.speed
        this.speed += (clamp(speed, - 30, 30) - this.speed) * ease
        const push = (this.speed - before) / delta
        // The front wheels point where the car goes
        const steer = Math.abs(this.speed) > 0.5 ? clamp(Math.atan(this.long * turn / this.speed), - 0.55, 0.55) : this.steer * 0.98
        this.steer += (steer - this.steer) * ease

        const isNear = away < 60
        if(up.y > 0.4 && away < 170)
        {
            let least = Infinity, most = - Infinity
            for(const wheel of wheels)
            {
                this.point.copy(position).addScaledVector(forward, wheel.x).addScaledVector(side, wheel.z).addScaledVector(up, 0.35)
                wheel.goal = this.getDepth(this.point, isNear) - 0.35 - R
                least = Math.min(least, wheel.goal)
                most = Math.max(most, wheel.goal)
            }
            // Above the reach of its springs or in the ground: the network was late, the ground is right. A real jump is short
            this.air = least > LONG ? (this.air ?? 0) + delta : 0
            const wanted = least > LONG ? this.air > 0.35 || least > LONG + 2.5 ? least - REST : 0 : least < SHORT ? least - SHORT : 0
            this.lift += (wanted - this.lift) * (isMoved ? 1 : Math.min(1, delta * 9))
        }
        else
            for(const wheel of wheels)
                wheel.goal = REST
        this.position.copy(position).addScaledVector(up, - this.lift)
        group.position.copy(this.position)
        group.quaternion.copy(quaternion)

        this.roll = (this.roll - this.speed / R * delta) % (Math.PI * 2)
        let middle = 0
        for(const wheel of wheels)
        {
            wheel.length += (clamp(wheel.goal - this.lift, SHORT, LONG) - wheel.length) * (isMoved ? 1 : Math.min(1, delta * 16))
            middle += wheel.length / 4
            wheel.holder.position.y = - wheel.length / SIZE
            wheel.holder.rotation.y = wheel.isFront ? this.steer : 0
            wheel.mesh.rotation.z = this.roll
        }
        this.lean += (clamp(this.speed * turn * 0.006, - 0.07, 0.07) - this.lean) * Math.min(1, delta * 6)
        this.dive += (clamp(push * 0.006, - 0.06, 0.06) - this.dive) * Math.min(1, delta * 5)
        const shake = this.isOff ? 0 : Math.sin(this.game.ticker.elapsed * 50 + this.long * 9) * (0.0025 + Math.min(0.006, Math.abs(this.speed) * 0.0005))
        // The body follows its wheels slowly: on a bump they go up into it
        this.middle = isMoved || !this.middle ? middle : this.middle + (middle - this.middle) * Math.min(1, delta * 2.6)
        body.position.y = - this.middle / SIZE - RADIUS + shake
        // Both wheels of an axle lean together
        for(let i = 0; i < 4; i += 2)
            wheels[i].holder.rotation.x = wheels[i + 1].holder.rotation.x = Math.atan((wheels[i].length - wheels[i + 1].length) / 2 / wheels[i].z)
        body.rotation.set(this.lean, 0, this.dive)

        // Its engine: a puff of the exhaust now and then, dark ones when it pulls away
        this.puff = (this.puff ?? 0) - delta * (1 + Math.min(3, Math.abs(this.speed)))
        if(this.puff <= 0 && away < 34 && group.visible && !this.isOff)
        {
            this.puff = 0.34
            this.point.copy(this.position).addScaledVector(forward, - this.long * 0.86).addScaledVector(side, 0.42).addScaledVector(up, - wheels[2].length + 0.08)
            this.game.world.effects.emit(push > 1.2 ? 'soot' : 'fume', this.point.x, this.point.y, this.point.z, forward.x * (this.speed - 2), 0.2, forward.z * (this.speed - 2), 1)
        }

        // Dust behind it
        this.dust = (this.dust ?? 0) - delta * Math.min(2, Math.abs(this.speed) / 4)
        if(this.dust <= 0 && isNear && group.visible && Math.abs(this.speed) > 2.5)
        {
            this.dust = 0.22
            const wheel = wheels[2 + Math.floor(Math.random() * 2)]
            this.point.copy(this.position).addScaledVector(forward, wheel.x - 0.5).addScaledVector(side, wheel.z).addScaledVector(up, - wheel.length - R + 0.1)
            this.game.world.effects.burst('dust', this.point, 1, 0.9, 0.9, 0.7)
        }
    }

    setVisible(isVisible, hasShadow = true)
    {
        this.group.visible = isVisible
        for(const mesh of [ this.body, ...this.wheels.map(({ mesh }) => mesh) ])
            mesh.castShadow = hasShadow
    }

    dispose()
    {
        this.group.removeFromParent()
        for(const name of [ 'body', 'wheel', 'mirrored' ])
            this.parts[name].dispose()
    }
}
