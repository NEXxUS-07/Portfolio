import * as THREE from 'three/webgpu'
import { clamp, lerp } from '../utilities/maths.js'

// Same joints as scripts/rider.py, in the space of the chassis: forward +x, up +y, right +z
const PELVIS = new THREE.Vector3(- 0.5, 0.7, 0)
const NECK = new THREE.Vector3(- 0.13, 1.27, 0)
const SHOULDER = new THREE.Vector3(- 0.17, 1.19, 0.24)
const WRIST = new THREE.Vector3(0.13, 0.87, 0.48)
const HIP = new THREE.Vector3(- 0.47, 0.66, 0.13)
const ANKLE = new THREE.Vector3(- 0.11, - 0.1, 0.345)
const FOOT_OUT = new THREE.Vector3(0.08, - 0.17, 0.53)      // Inside foot, in the turns
const ARM = [ 0.36, 0.34 ]
const LEG = [ 0.575, 0.56 ]
const ELBOW_SIDE = new THREE.Vector3(- 0.3, 0.5, 1)
const KNEE_SIDE = new THREE.Vector3(1, 0.2, 0.35)

const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1)
const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3(), side = new THREE.Vector3()
const matrix = new THREE.Matrix4(), turn = new THREE.Quaternion(), quaternion = new THREE.Quaternion(), tilt = new THREE.Quaternion()

/**
 * Rider of the dirt bike. One skinned mesh, posed every frame:
 * the hands hold the handlebar, the feet stay on the pegs, the body does the rest.
 */
export class Rider
{
    // "fork" is { position, angle }: the axis the handlebar turns around
    constructor(geometry, material, fork, isPilot = false)
    {
        this.isPilot = isPilot
        this.fork = { position: fork.position, tilt: new THREE.Quaternion().setFromAxisAngle(Z, fork.angle) }
        this.fork.back = this.fork.tilt.clone().invert()

        this.group = new THREE.Group()
        this.group.name = 'rider'
        this.bones = Array.from({ length: 15 }, () =>
        {
            const bone = new THREE.Bone()
            this.group.add(bone)
            return bone
        })

        this.state = { steering: 0, lean: 0, back: 0, height: 0, heightSpeed: 0, stand: 0, footOut: 0, look: 0, time: 0, verticalSpeed: 0, cheer: 0, rest: 0 }
        this.pose()       // The mesh is modelled on the bike
        this.group.updateMatrixWorld(true)

        this.mesh = new THREE.SkinnedMesh(geometry, material)
        this.mesh.name = 'riderMesh'
        this.mesh.frustumCulled = false
        this.group.add(this.mesh)
        this.mesh.bind(new THREE.Skeleton(this.bones), new THREE.Matrix4())
        if(isPilot)
            this.posePilot(0, 0)
    }

    // Follows a limb: x along the bone, y toward the side it bends
    setLimb(bone, from, to, pole)
    {
        b.subVectors(to, from).normalize()
        c.crossVectors(b, pole).normalize()
        d.crossVectors(c, b)
        bone.position.copy(from)
        bone.quaternion.setFromRotationMatrix(matrix.makeBasis(b, d, c))
    }

    // Two bones from "from" to "to", bending toward "pole"
    bend(upper, lower, from, to, [ first, second ], pole)
    {
        const line = a.subVectors(to, from)
        const length = Math.min(line.length(), (first + second) * 0.999)
        line.normalize()
        const along = (first * first - second * second + length * length) / (2 * length)
        const height = Math.sqrt(Math.max(0, first * first - along * along))
        const middle = side.copy(pole).addScaledVector(line, - pole.dot(line)).normalize().multiplyScalar(height).addScaledVector(line, along).add(from).clone()
        this.setLimb(upper, from, middle, pole)
        this.setLimb(lower, middle, to, pole)
    }

    // Seated in the plane, legs straight ahead under the hood
    posePilot(roll, pitch)
    {
        const { bones, state } = this
        const [ pelvis, chest, head ] = bones
        pelvis.position.set(- 0.42, 0.6, 0)
        pelvis.quaternion.identity()
        chest.position.copy(pelvis.position)
        chest.quaternion.setFromAxisAngle(X, - roll * 0.14).multiply(turn.setFromAxisAngle(Z, 0.5 + Math.sin(state.time * 2.1) * 0.01))
        head.position.subVectors(NECK, PELVIS).applyQuaternion(chest.quaternion).add(chest.position)
        head.quaternion.setFromAxisAngle(Y, state.look).multiply(turn.setFromAxisAngle(X, - roll * 0.35)).multiply(turn.setFromAxisAngle(Z, 0.12 - pitch * 0.3))
        for(const sign of [ 1, - 1 ])
        {
            const at = sign > 0 ? 3 : 9
            const mirror = (x, y, z) => new THREE.Vector3(x, y, z * sign)
            const wrist = mirror(- 0.1 - pitch * 0.05, 0.94 + roll * sign * 0.03, 0.08)
            bones[at + 2].position.copy(wrist)
            bones[at + 2].quaternion.setFromAxisAngle(Y, sign * 0.5)
            this.bend(bones[at], bones[at + 1], mirror(SHOULDER.x, SHOULDER.y, 0.2).sub(PELVIS).applyQuaternion(chest.quaternion).add(chest.position), wrist, ARM, mirror(- 0.4, - 1, - 0.15))
            const ankle = mirror(0.6, 0.5, 0.12)
            bones[at + 5].position.copy(ankle)
            bones[at + 5].quaternion.setFromAxisAngle(Z, 0.6)
            this.bend(bones[at + 3], bones[at + 4], mirror(- 0.39, 0.56, 0.11), ankle, LEG, mirror(0.1, 1, 0))
        }
    }

    updatePilot(delta, { roll, pitch })
    {
        this.state.time += delta
        const wanted = clamp(- roll * 0.7, - 0.6, 0.6) + Math.sin(this.state.time * 0.5) * 0.12
        this.state.look += (wanted - this.state.look) * (1 - Math.exp(- delta * 4))
        this.posePilot(roll, pitch)
    }

    pose()
    {
        const { bones, state } = this
        const [ pelvis, chest, head ] = bones
        const { steering, lean, back, height, stand, footOut, look, time } = state
        const breath = Math.sin(time * 2.1) * 0.006
        const up = height + stand * 0.16

        // The bike goes down in the turns, the rider stays over it
        pelvis.position.copy(PELVIS)
        pelvis.position.x += - back * 0.14 + stand * 0.1
        pelvis.position.y += up + Math.abs(lean) * 0.02
        pelvis.position.z += - lean * 0.2       // Hangs off to the inside
        pelvis.quaternion.setFromAxisAngle(X, - lean * 0.25).multiply(turn.setFromAxisAngle(Z, - stand * 0.12 + back * 0.1))

        chest.quaternion.setFromAxisAngle(Y, steering * 0.22).multiply(turn.setFromAxisAngle(X, - lean * 0.52)).multiply(turn.setFromAxisAngle(Z, height * 0.9 - back * 0.22 + breath + stand * 0.05))
        chest.position.copy(pelvis.position)

        head.position.subVectors(NECK, PELVIS).applyQuaternion(chest.quaternion).add(chest.position)
        head.quaternion.setFromAxisAngle(Y, look).multiply(turn.setFromAxisAngle(X, - lean * 0.75)).multiply(turn.setFromAxisAngle(Z, - height * 0.4 + back * 0.05))

        for(const sign of [ 1, - 1 ])
        {
            const at = sign > 0 ? 3 : 9
            const mirror = (vector) => new THREE.Vector3(vector.x, vector.y, vector.z * sign)

            // Hand, turning with the handlebar
            quaternion.copy(this.fork.tilt).multiply(turn.setFromAxisAngle(Y, steering)).multiply(this.fork.back)
            const wrist = mirror(WRIST).sub(this.fork.position).applyQuaternion(quaternion).add(this.fork.position)
            // Fist in the air after a win, a wave with the other hand when nothing happens
            const joy = sign > 0 ? state.cheer : Math.max(0, state.rest)
            if(joy > 0.01)
            {
                const beat = Math.sin(time * (sign > 0 ? 11 : 6))
                const above = mirror(SHOULDER)
                above.x += 0.1
                above.y += 0.5 + up + (sign > 0 ? beat * 0.07 : 0)
                above.z += sign * (0.1 + (sign > 0 ? 0 : beat * 0.12))
                wrist.lerp(above, joy)
            }
            const hand = bones[at + 2]
            hand.position.copy(wrist)
            hand.quaternion.copy(quaternion)
            const shoulder = mirror(SHOULDER).sub(PELVIS).applyQuaternion(chest.quaternion).add(chest.position)
            const elbow = mirror(ELBOW_SIDE)
            elbow.y += clamp(- lean * sign, - 0.4, 1) * 0.5      // Outside elbow up
            this.bend(bones[at], bones[at + 1], shoulder, wrist, ARM, elbow)

            // Foot on the peg, or out in front on the inside of the turn
            const out = Math.max(0, footOut * sign)
            const ankle = mirror(ANKLE).lerp(mirror(FOOT_OUT), out)
            const foot = bones[at + 5]
            foot.position.copy(ankle)
            foot.quaternion.setFromAxisAngle(Z, out * 0.28).multiply(tilt.setFromAxisAngle(Y, - out * 0.25 * sign))
            const hip = mirror(HIP).sub(PELVIS).applyQuaternion(pelvis.quaternion).add(pelvis.position)
            const knee = mirror(KNEE_SIDE)
            knee.z += out * 0.5 * sign
            this.bend(bones[at + 3], bones[at + 4], hip, ankle, LEG, knee)
        }
    }

    celebrate(seconds = 2)
    {
        this.joy = seconds
    }

    /**
     * steering: angle of the handlebar
     * lean: of the bike, positive to the right
     */
    update(delta, { steering, lean, speed, accelerating, boosting, braking, inAir, verticalSpeed })
    {
        const { state } = this
        const ease = (name, wanted, rate) => { state[name] += (wanted - state[name]) * (1 - Math.exp(- delta * rate)) }
        state.time += delta
        state.steering = steering
        state.lean = lean

        // Alone for a while: a wave now and then
        this.idle = speed < 0.4 && !inAir ? (this.idle ?? 0) + delta : 0
        this.joy = Math.max(0, (this.joy ?? 0) - delta)
        ease('cheer', this.joy > 0 ? 1 : 0, 9)
        ease('rest', this.idle > 7 && this.idle % 9 > 7 ? 1 : 0, 6)

        ease('back', braking ? - 0.5 : boosting ? 1.25 : clamp(accelerating, - 0.4, 1) * 0.45, 5)
        ease('stand', inAir ? 1.15 : this.joy > 0 ? 0.8 : boosting ? 0.35 : 0, inAir ? 5 : 9)
        ease('look', clamp(steering * 1.1 - lean * 0.45, - 0.8, 0.8) + (speed < 0.6 ? Math.sin(state.time * 0.7) * 0.25 : 0), 7)

        // Inside foot out in the slower, tighter turns
        const isOut = !inAir && Math.abs(lean) > 0.3 && speed > 3
        ease('footOut', isOut ? Math.sign(lean) * clamp((Math.abs(lean) - 0.3) / 0.15, 0, 1) : 0, 7)

        // Legs take the bumps
        const jolt = clamp(verticalSpeed - state.verticalSpeed, - 4, 4)
        state.verticalSpeed = verticalSpeed
        state.heightSpeed += - jolt * 0.22 - (state.height * 130 + state.heightSpeed * 13) * delta
        state.height = clamp(state.height + state.heightSpeed * delta, - 0.13, 0.12)
        if(speed > 4 && !inAir)
            state.height += Math.sin(state.time * 23) * 0.0025
        this.pose()
    }
}
