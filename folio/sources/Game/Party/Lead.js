import * as THREE from 'three/webgpu'
import { clamp } from '../utilities/maths.js'

const MOST = 0.26                               // Seconds: more would be guessing
const up = new THREE.Vector3(0, 1, 0), way = new THREE.Vector3(), turn = new THREE.Quaternion()

/**
 * News of a friend are always old: they waited for an even drive ("late") and travelled through the network. This works out where the
 * car is by now, from its speed and its turning, so two cars side by side are side by side on both screens
 */
export class Lead
{
    constructor()
    {
        this.speed = new THREE.Vector3()
        this.last = new THREE.Vector3()
        this.offset = new THREE.Vector3()
        this.yaw = this.spin = 0
        this.isFresh = true
    }

    reset()
    {
        this.isFresh = true
        this.speed.set(0, 0, 0)
        this.offset.set(0, 0, 0)
        this.spin = 0
    }

    // "goal" and "facing" are the place on the old, even line. They are moved on to now
    apply(goal, facing, seconds, delta)
    {
        const yaw = Math.atan2(2 * (facing.w * facing.y + facing.x * facing.z), 1 - 2 * (facing.y * facing.y + facing.z * facing.z))
        if(this.isFresh || goal.distanceTo(this.last) > 6)
        {
            this.reset()
            this.isFresh = false
            this.last.copy(goal)
            this.yaw = yaw
            return
        }
        if(delta > 0.0005)
        {
            const ease = 1 - Math.exp(- delta * 14)
            way.subVectors(goal, this.last).divideScalar(delta)
            // What changes suddenly is a stone or a wall, not a direction
            this.speed.lerp(way, way.lengthSq() < this.speed.lengthSq() ? 1 - Math.exp(- delta * 26) : ease)
            this.spin += (clamp(Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw)) / delta, - 3, 3) - this.spin) * ease
        }
        this.last.copy(goal)
        this.yaw = yaw
        const lead = clamp(seconds, 0, MOST)
        // Halfway through the turn is its mean direction. Up and down the ground decides more than the speed
        way.copy(this.speed).multiplyScalar(lead).applyAxisAngle(up, this.spin * lead * 0.5)
        way.y *= 0.6
        this.offset.lerp(way, 1 - Math.exp(- delta * 20))
        goal.add(this.offset)
        facing.premultiply(turn.setFromAxisAngle(up, this.spin * lead * 0.8))
    }
}
