import * as THREE from 'three/webgpu'
import { Game } from './Game.js'
import { smoothstep } from './utilities/maths.js'

const LONG = 5.4                                // Seconds
const CLOSE = 13, LOW = 0.26, SWEEP = 0.95      // Metres from the bike at the nearest, how high for each of them, and radians to each side
const up = new THREE.Vector3(0, 1, 0)

/**
 * The start of the ride on the island, seen from a drone: it comes down from the first picture, sweeps past the bike close by and rises
 * to the usual camera. The start and the end are the usual camera itself, so nothing jumps. Riding off ends it sooner
 */
export class Flight
{
    constructor()
    {
        this.game = Game.getInstance()
        this.time = 0
        this.isOn = false
        this.turn = new THREE.Quaternion()
        this.base = new THREE.Quaternion()
        this.offset = new THREE.Vector3()
        this.aim = new THREE.Vector3()
    }

    start()
    {
        if(matchMedia('(prefers-reduced-motion: reduce)').matches)
            return
        this.time = 0
        this.pace = 1
        this.isOn = true
    }

    apply(camera, focus)
    {
        if(!this.isOn)
            return
        const { ticker, physicalVehicle, tour, plane } = this.game, delta = Math.min(ticker.delta, 0.1)
        if(tour?.isActive || plane?.isActive)
            return void (this.isOn = false)
        this.pace += (((physicalVehicle?.xzSpeed ?? 0) > 1 ? 2.6 : 1) - this.pace) * Math.min(1, delta * 3)
        this.time += delta * this.pace / LONG
        if(this.time >= 1)
            return void (this.isOn = false)
        const t = this.time, k = t * t * t * (t * (t * 6 - 15) + 10), near = Math.sin(k * Math.PI) ** 2
        // To one side, past the front, to the other side and back
        this.turn.setFromAxisAngle(up, Math.sin(k * Math.PI * 2) * SWEEP)
        this.offset.subVectors(camera.position, focus)
        const far = this.offset.length(), low = this.offset.y / far
        this.offset.applyQuaternion(this.turn).setLength(far + (Math.min(CLOSE, far) - far) * near)
        this.offset.y *= 1 - near * (1 - LOW / low)
        this.base.multiplyQuaternions(this.turn, camera.quaternion)
        camera.position.copy(focus).add(this.offset)
        const ground = this.game.terrain?.getHeight(camera.position.x, camera.position.z) ?? 0
        camera.position.y = Math.max(camera.position.y, ground + 1.2)
        this.aim.copy(focus)
        this.aim.y += near * 0.8
        camera.lookAt(this.aim)
        camera.quaternion.slerp(this.base, 1 - smoothstep(near, 0, 0.25))
    }
}
