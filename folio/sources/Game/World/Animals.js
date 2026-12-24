import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { attribute, cos, Fn, modelNormalMatrix, positionGeometry, normalGeometry, sin, uniform, vec3, vec4 } from 'three/tsl'
import { Game } from '../Game.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'
import { clamp } from '../utilities/maths.js'

const random = (min, max) => min + Math.random() * (max - min)
const wrap = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle))
const smooth = (t) => t * t * (3 - 2 * t)

// Where the birds eat: next to the roads of the whole island
const FLOCKS = [ [ 47, 33 ], [ 31, 21 ], [ 15, 2 ], [ 52, - 14 ], [ - 14, 30 ], [ 6, - 40 ], [ 62, 44 ], [ 100, 6 ], [ 130, 60 ], [ 176, 128 ], [ 232, 74 ], [ 60, - 112 ], [ - 40, - 84 ], [ 30, 130 ], [ 284, 0 ], [ 270, - 100 ], [ 196, - 30 ] ]
const BIRDS = 6

const shape = (geometry, colour, { position = [ 0, 0, 0 ], rotation = [ 0, 0, 0 ], scale = [ 1, 1, 1 ], joint = [ 0, 0, 0, 0 ] } = {}) =>
{
    if(geometry.index)
        geometry = geometry.toNonIndexed()
    geometry.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...position), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)), new THREE.Vector3(...scale)))
    geometry.computeVertexNormals()
    geometry.deleteAttribute('uv')
    const { count } = geometry.attributes.position
    const { r, g, b } = new THREE.Color(colour)
    geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3).map((_, i) => [ r, g, b ][i % 3]), 3))
    geometry.setAttribute('joint', new THREE.BufferAttribute(new Float32Array(count * 4).map((_, i) => joint[i % 4]), 4))
    return geometry
}

/**
 * Birds that fly away, fish that jump, and a dog that runs behind the bike.
 * Three draw calls. The wings, the tails and the legs move in the shader.
 */
export class Animals
{
    constructor()
    {
        this.game = Game.getInstance()
        this.setFlying()
        this.setBirds()
        this.setFishes()
        this.setDog()
        this.game.inputs.events.on('honk', (action) => { if(action.active) this.scare() })
        this.game.explosions.events.on('explode', (position) => { this.scare(position, 40) })
        this.game.ticker.events.on('tick', () => { this.update() }, 11)
    }

    // place: position and size. pose: yaw, pitch, beat of the wings, 0 folded to 1 open. joint: move of the open wing, and its beat
    setFlying()
    {
        const place = attribute('place', 'vec4'), pose = attribute('pose', 'vec4'), joint = attribute('joint', 'vec4')
        const turn = Fn(([ value ]) =>
        {
            const cp = cos(pose.y), sp = sin(pose.y), cy = cos(pose.x), sy = sin(pose.x)
            const x = value.x.mul(cp).sub(value.y.mul(sp)), y = value.x.mul(sp).add(value.y.mul(cp))
            return vec3(x.mul(cy).add(value.z.mul(sy)), y, value.z.mul(cy).sub(x.mul(sy)))
        })
        this.flying = new MeshDefaultMaterial({ colorNode: attribute('color', 'vec3'), normalNode: turn(normalGeometry).normalize(), hasWater: false, hasLightBounce: false })
        this.flying.positionNode = Fn(() =>
        {
            const p = positionGeometry.add(joint.xyz.mul(pose.w)).toVar()
            p.y.addAssign(joint.w.mul(sin(pose.z)).mul(pose.w).mul(0.3))
            return turn(p).mul(place.w).add(place.xyz)
        })()
    }

    makeFlying(parts, count)
    {
        const geometry = new THREE.InstancedBufferGeometry().copy(mergeGeometries(parts))
        const place = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(THREE.DynamicDrawUsage)
        const pose = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(THREE.DynamicDrawUsage)
        geometry.setAttribute('place', place)
        geometry.setAttribute('pose', pose)
        geometry.instanceCount = count
        const mesh = new THREE.Mesh(geometry, this.flying)
        mesh.frustumCulled = false
        mesh.castShadow = true
        this.game.scene.add(mesh)
        return { mesh, place, pose }
    }

    setBirds()
    {
        const wing = (side) =>
        {
            const geometry = new THREE.BufferGeometry()
            // Folded along the body, on both faces
            const a = [ 0.1, 0.1, side * 0.1 ], b = [ - 0.16, 0.08, side * 0.1 ], c = [ - 0.32, 0.1, side * 0.09 ]
            geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([ ...a, ...b, ...c, ...a, ...c, ...b ]), 3))
            const made = shape(geometry, '#a9a3c4')
            const { joint, normal } = made.attributes
            for(const i of [ 2, 4 ])
                joint.setXYZW(i, 0.25, 0, side * 0.46, 1)
            for(let i = 0; i < 6; i++)
                normal.setXYZ(i, 0, 1, 0)
            return made
        }
        const parts = [
            shape(new THREE.IcosahedronGeometry(0.13, 1), '#fff4ea', { position: [ 0, 0.08, 0 ], scale: [ 1.6, 0.9, 0.95 ] }),
            shape(new THREE.IcosahedronGeometry(0.085, 1), '#fff4ea', { position: [ 0.2, 0.19, 0 ] }),
            shape(new THREE.ConeGeometry(0.035, 0.12, 5), '#ff8a2a', { position: [ 0.31, 0.18, 0 ], rotation: [ 0, 0, - Math.PI / 2 ] }),
            shape(new THREE.ConeGeometry(0.08, 0.22, 4), '#8d86ad', { position: [ - 0.27, 0.1, 0 ], rotation: [ 0, 0, 1.45 ], scale: [ 1, 1, 0.9 ] }),
            wing(- 1), wing(1)
        ]
        this.flocks = FLOCKS.map(([ x, z ], index) => ({ index, x, z, calm: 0, isScared: false, height: random(8, 12), radius: random(8, 13), turn: Math.random() < 0.5 ? 1 : - 1 }))
        this.birds = []
        for(const flock of this.flocks)
            for(let i = 0; i < BIRDS; i++)
            {
                const angle = random(0, 6.28), away = random(0.6, 3)
                const x = flock.x + Math.cos(angle) * away, z = flock.z + Math.sin(angle) * away
                this.birds.push({ flock, home: new THREE.Vector3(x, 0, z), at: new THREE.Vector3(), up: 0, delay: random(0, 0.35), yaw: random(0, 6), wait: random(0, 3), orbit: random(0, 6.28), beat: random(0, 6), size: random(1.15, 1.5) })
            }
        this.birdMesh = this.makeFlying(parts, this.birds.length)
        this.isPlaced = false
    }

    // The heights are known once the terrain is loaded
    land()
    {
        const { terrain } = this.game
        this.isPlaced = true
        for(const bird of this.birds)
        {
            bird.home.y = Math.max(terrain.getHeight(bird.home.x, bird.home.z), - 0.35) + 0.02
            bird.at.copy(bird.home)
        }
    }

    scare(position = this.game.player.position, distance = 22)
    {
        for(const flock of this.flocks)
            if(Math.hypot(position.x - flock.x, position.z - flock.z) < distance)
                this.flush(flock)
        if(position === this.game.player.position)
            this.bark()
    }

    flush(flock)
    {
        if(!flock.isScared)
        {
            const sound = this.game.audio.groups.get('birdTweet')
            if(sound)
                sound.items[flock.index % sound.items.length].play()
        }
        flock.isScared = true
        flock.calm = 0
    }

    updateBirds(delta)
    {
        const { player, physicalVehicle, ticker } = this.game
        const { place, pose } = this.birdMesh
        let isSomeNear = false
        for(const flock of this.flocks)
        {
            const distance = Math.hypot(player.position.x - flock.x, player.position.z - flock.z)
            flock.isNear = distance < 75
            isSomeNear ||= flock.isNear
            if(distance < (physicalVehicle.xzSpeed > 3 ? 9 : 4.5))
                this.flush(flock)
            // Back to the ground once it is quiet
            if(flock.isScared && distance > 14 && (flock.calm += delta) > 7)
                flock.isScared = false
        }
        this.birdMesh.mesh.visible = isSomeNear
        if(!isSomeNear)
            return
        const time = ticker.elapsed
        this.birds.forEach((bird, i) =>
        {
            const { flock, home, at } = bird
            if(!flock.isNear)
                return place.setW(i, 0)
            if(flock.isScared && bird.delay > 0 && bird.up === 0)
                bird.delay -= delta
            else
                bird.up = clamp(bird.up + (flock.isScared ? delta * 0.62 : - delta * 0.28), 0, 1)
            if(bird.up === 0)
            {
                if(!flock.isScared)
                    bird.delay = random(0, 0.35)
                // Pecks, hops and looks around
                bird.wait -= delta
                if(bird.wait < 0)
                {
                    bird.wait = random(0.6, 3)
                    bird.peck = Math.random() < 0.6 ? 0.7 : 0
                    bird.hop = Math.random() < 0.4 ? 0.25 : 0
                    if(bird.hop)
                        bird.yaw += random(- 1.4, 1.4)
                }
                bird.peck = Math.max(0, (bird.peck ?? 0) - delta)
                bird.hop = Math.max(0, (bird.hop ?? 0) - delta)
                place.setXYZW(i, home.x, home.y + Math.sin(bird.hop / 0.25 * Math.PI) * 0.14, home.z, bird.size)
                pose.setXYZW(i, bird.yaw, bird.peck > 0 ? - Math.abs(Math.sin(bird.peck * 14)) * 0.7 : 0, 0, 0)
                return
            }
            // Up to a circle over the place, and back
            const k = smooth(bird.up)
            const angle = bird.orbit + time * 0.55 * flock.turn
            const radius = flock.radius + Math.sin(bird.orbit * 3) * 2.5
            const x = home.x + (flock.x + Math.cos(angle) * radius - home.x) * k
            const y = home.y + (flock.height + Math.sin(time * 0.8 + bird.orbit * 2) * 1.2) * Math.pow(bird.up, 0.7)
            const z = home.z + (flock.z + Math.sin(angle) * radius - home.z) * k
            const vx = x - at.x, vy = y - at.y, vz = z - at.z
            const flat = Math.hypot(vx, vz)
            if(flat > 0.001)
                bird.yaw += wrap(Math.atan2(- vz, vx) - bird.yaw) * Math.min(1, delta * 7)
            at.set(x, y, z)
            // Beats hard to climb, glides from time to time
            const isGliding = bird.up === 1 && Math.sin(time * 0.9 + bird.orbit * 5) > 0.35
            bird.beat += delta * (isGliding ? 0 : 15 + (flock.isScared && bird.up < 1 ? 9 : 0))
            place.setXYZW(i, x, y, z, bird.size)
            pose.setXYZW(i, bird.yaw, clamp(Math.atan2(vy, Math.max(flat, 0.01)), - 0.5, 0.7), isGliding ? 0.5 : bird.beat, Math.min(1, bird.up * 9))
        })
        place.needsUpdate = pose.needsUpdate = true
    }

    setFishes()
    {
        const parts = [
            shape(new THREE.IcosahedronGeometry(0.2, 1), '#ff7a3c', { scale: [ 1.9, 0.95, 0.55 ] }),
            shape(new THREE.IcosahedronGeometry(0.13, 1), '#ffe9d4', { position: [ 0.1, - 0.06, 0 ], scale: [ 1.9, 0.9, 0.7 ] }),
            shape(new THREE.ConeGeometry(0.17, 0.26, 4), '#ff5a2a', { position: [ - 0.44, 0, 0 ], rotation: [ 0, 0, - Math.PI / 2 ], scale: [ 1, 1, 0.3 ] }),
            shape(new THREE.ConeGeometry(0.1, 0.2, 4), '#ff5a2a', { position: [ - 0.02, 0.2, 0 ], rotation: [ 0, 0, 0.5 ], scale: [ 1, 1, 0.3 ] })
        ]
        this.fishes = [ 0.5, 2, 3.5 ].map(wait => ({ wait, time: 0, isUp: false, from: new THREE.Vector3(), yaw: 0 }))
        this.fishMesh = this.makeFlying(parts, this.fishes.length)
        this.fishMesh.mesh.visible = false
    }

    updateFishes(delta)
    {
        const { player, terrain, water, world } = this.game
        const { place, pose, mesh } = this.fishMesh
        const surface = water.surfaceElevation
        let isSome = false
        this.fishes.forEach((fish, i) =>
        {
            if(!fish.isUp)
            {
                place.setW(i, 0)
                fish.wait -= delta
                if(fish.wait > 0)
                    return
                // Some water around
                fish.wait = 0.4
                const angle = random(0, 6.28), distance = random(7, 26)
                const x = player.position.x + Math.cos(angle) * distance, z = player.position.z + Math.sin(angle) * distance
                fish.yaw = random(0, 6.28)
                const reach = 2.4
                if(terrain.getHeight(x, z) > surface - 0.6 || terrain.getHeight(x + Math.cos(fish.yaw) * reach, z - Math.sin(fish.yaw) * reach) > surface - 0.6)
                    return
                fish.from.set(x, surface, z)
                fish.isUp = true
                fish.time = 0
                fish.size = random(1.3, 2.1)
                world.effects.burst('splash', fish.from, 10, 2.2, 5)
            }
            isSome = true
            const t = (fish.time += delta) / 0.95
            if(t >= 1)
            {
                fish.isUp = false
                fish.wait = random(1.2, 5)
                world.effects.burst('splash', { x: fish.from.x + Math.cos(fish.yaw) * 2.4, y: surface, z: fish.from.z - Math.sin(fish.yaw) * 2.4 }, 14, 2.6, 6)
                return place.setW(i, 0)
            }
            place.setXYZW(i, fish.from.x + Math.cos(fish.yaw) * 2.4 * t, surface - 0.3 + Math.sin(t * Math.PI) * 1.9, fish.from.z - Math.sin(fish.yaw) * 2.4 * t, fish.size)
            pose.setXYZW(i, fish.yaw + Math.sin(fish.time * 24) * 0.16, Math.cos(t * Math.PI) * 1.05, 0, 0)
        })
        if(isSome || mesh.visible)
            place.needsUpdate = pose.needsUpdate = true
        mesh.visible = isSome
    }

    // A shiba. joint: pivot x and y, kind ( 1 legs, 3 head, 4 tail ), phase of the step
    setDog()
    {
        const FUR = '#f08a3c', LIGHT = '#fff1df', DARK = '#2a1a1c', RED = '#e0261c'
        const ball = (r, colour, options) => shape(new THREE.IcosahedronGeometry(r, 1), colour, options)
        const head = { joint: [ 0.3, 0.6, 3, 0 ] }
        const parts = [
            ball(0.21, FUR, { position: [ 0.02, 0.5, 0 ], scale: [ 1.75, 0.95, 0.9 ] }),
            ball(0.17, LIGHT, { position: [ 0.16, 0.44, 0 ], scale: [ 1.25, 0.95, 0.95 ] }),
            shape(new THREE.CylinderGeometry(0.135, 0.17, 0.2, 8), FUR, { position: [ 0.31, 0.62, 0 ], rotation: [ 0, 0, - 0.6 ] }),
            shape(new THREE.CylinderGeometry(0.155, 0.16, 0.055, 8), RED, { position: [ 0.32, 0.63, 0 ], rotation: [ 0, 0, - 0.6 ] }),
            ball(0.17, FUR, { position: [ 0.44, 0.77, 0 ], scale: [ 1, 0.95, 1 ], ...head }),
            ball(0.1, LIGHT, { position: [ 0.58, 0.72, 0 ], scale: [ 1.25, 0.75, 0.9 ], ...head }),
            ball(0.035, DARK, { position: [ 0.7, 0.75, 0 ], ...head }),
            shape(new THREE.BoxGeometry(0.1, 0.02, 0.05), '#ff6d7a', { position: [ 0.63, 0.65, 0 ], rotation: [ 0, 0, - 0.4 ], ...head }),
            shape(new THREE.TorusGeometry(0.11, 0.055, 5, 9, 4.6), FUR, { position: [ - 0.36, 0.68, 0 ], rotation: [ 0, 0, - 0.4 ], joint: [ - 0.3, 0.55, 4, 0 ] })
        ]
        for(const side of [ - 1, 1 ])
        {
            parts.push(
                shape(new THREE.ConeGeometry(0.065, 0.15, 4), FUR, { position: [ 0.4, 0.95, side * 0.095 ], rotation: [ side * 0.15, 0.78, 0 ], ...head }),
                ball(0.024, DARK, { position: [ 0.585, 0.81, side * 0.075 ], ...head }),
                shape(new THREE.CylinderGeometry(0.06, 0.045, 0.44, 6), FUR, { position: [ 0.24, 0.24, side * 0.1 ], joint: [ 0.24, 0.42, 1, side * 0.35 ] }),
                ball(0.06, LIGHT, { position: [ 0.26, 0.045, side * 0.1 ], scale: [ 1.2, 0.75, 1 ], joint: [ 0.24, 0.42, 1, side * 0.35 ] }),
                shape(new THREE.CylinderGeometry(0.085, 0.045, 0.44, 6), FUR, { position: [ - 0.27, 0.24, side * 0.1 ], joint: [ - 0.27, 0.42, 2, Math.PI + side * 0.35 ] }),
                ball(0.06, LIGHT, { position: [ - 0.25, 0.045, side * 0.1 ], scale: [ 1.2, 0.75, 1 ], joint: [ - 0.27, 0.42, 2, Math.PI + side * 0.35 ] })
            )
        }
        const step = uniform(0), swing = uniform(0), sit = uniform(0), wag = uniform(0), look = uniform(new THREE.Vector2())
        const joint = attribute('joint', 'vec4')
        const material = new MeshDefaultMaterial({ colorNode: attribute('color', 'vec3'), hasWater: false, hasLightBounce: false, normalNode: modelNormalMatrix.mul(normalGeometry).normalize() })
        const rotate = (point, pivot, angle) =>
        {
            const away = point.xy.sub(pivot).toVar()
            return vec3(away.x.mul(cos(angle)).sub(away.y.mul(sin(angle))).add(pivot.x), away.x.mul(sin(angle)).add(away.y.mul(cos(angle))).add(pivot.y), point.z)
        }
        material.positionNode = Fn(() =>
        {
            const p = positionGeometry.toVar()
            const kind = joint.z
            const isLeg = kind.greaterThan(0.5).and(kind.lessThan(2.5))
            const angle = isLeg.select(sin(step.add(joint.w)).mul(swing).add(sit.mul(kind.greaterThan(1.5).select(0.8, - 0.4))), kind.sub(3).abs().lessThan(0.5).select(look.y, 0))
            p.assign(rotate(p, joint.xy, angle))
            // Head to the sides, tail too
            p.z.addAssign(kind.greaterThan(3.5).select(p.y.sub(0.5).mul(wag), 0))
            p.z.addAssign(kind.sub(3).abs().lessThan(0.5).select(p.x.sub(joint.x).mul(look.x), 0))
            p.assign(rotate(p, vec3(- 0.28, 0.42, 0).xy, sit.mul(0.4)))
            p.y.subAssign(sit.mul(0.2))
            return p
        })()
        const mesh = new THREE.Mesh(mergeGeometries(parts), material)
        mesh.frustumCulled = false
        mesh.castShadow = true
        mesh.scale.setScalar(1.15)
        this.game.scene.add(mesh)
        this.dog = { mesh, step, swing, sit, wag, look, trail: [], yaw: 0, speed: 0, hop: 0, hopSpeed: 0, bored: 0, isPlaced: false }

        this.barking = this.game.audio.register({ group: 'dog', path: 'sounds/dog/bark.mp3', autoplay: false, loop: false, volume: 0.35, antiSpam: 1.2, positions: new THREE.Vector3(), distanceFade: 30, onPlay: (item) =>
        {
            item.positions[0].copy(mesh.position)
            item.rate = random(0.94, 1.1)
        } })
    }

    bark()
    {
        const { dog } = this
        if(!dog.mesh.visible || dog.mesh.position.distanceTo(this.game.player.position) > 25)
            return
        this.game.ticker.wait(20, () => { this.barking.play(); this.hop(3) })
    }

    hop(speed = 3.4)
    {
        if(this.dog.hop === 0)
            this.dog.hopSpeed = speed
    }

    // The dog runs where the bike has been: no wall and no river on the way
    updateDog(delta)
    {
        const { player, physicalVehicle: vehicle, terrain, water, world, ticker } = this.game
        const { dog } = this
        const { mesh, trail } = dog
        const target = player.position
        const getGround = (x, z) => terrain.getHeight(x, z)

        // Steps of the bike, on dry ground
        const last = trail[trail.length - 1]
        const ground = getGround(target.x, target.z)
        const isOnGround = vehicle.wheels.inContactCount > 1 && ground > water.surfaceElevation - 0.35
        if(isOnGround && (!last || Math.hypot(target.x - last.x, target.z - last.z) > 0.9))
        {
            // Roofs and ramps are higher than the ground
            const above = target.y - ground
            trail.push({ x: target.x, z: target.z, y: above > 1.9 ? target.y - 0.95 : null })
            if(trail.length > 70)
                trail.shift()
        }

        const far = Math.hypot(target.x - mesh.position.x, target.z - mesh.position.z)
        if(!dog.isPlaced || far > 60)
        {
            // Comes out from behind the camera
            const point = trail[Math.max(0, trail.length - 14)]
            const isFirst = !dog.isPlaced
            if(!point || (!isFirst && trail.length < 14))
                return
            dog.isPlaced = true
            if(isFirst)
                mesh.position.set(target.x + vehicle.sideward.x * 1.7, 0, target.z + vehicle.sideward.z * 1.7)
            else
                mesh.position.set(point.x, 0, point.z)
            dog.yaw = Math.atan2(- vehicle.forward.z, vehicle.forward.x)
            dog.height = null
            trail.splice(0, isFirst ? trail.length : Math.max(0, trail.length - 14))
        }

        // The next step to reach
        while(trail.length > 1 && (Math.hypot(trail[0].x - mesh.position.x, trail[0].z - mesh.position.z) < 1.4))
            trail.shift()
        const next = trail[0] ?? { x: mesh.position.x, z: mesh.position.z, y: null }
        const isResting = vehicle.xzSpeed < 1.5 && far < 4.2
        dog.bored = isResting ? dog.bored + delta : 0
        const rest = far + Math.max(0, trail.length - 6) * 0.5
        const wanted = isResting ? 0 : clamp((rest - 3.2) * 2.1, 0, 27)
        dog.speed += (wanted - dog.speed) * Math.min(1, delta * 5)
        const dx = next.x - mesh.position.x, dz = next.z - mesh.position.z
        const away = Math.hypot(dx, dz)
        if(dog.speed > 0.25 && away > 0.05)
        {
            const move = Math.min(away, dog.speed * delta)
            mesh.position.x += dx / away * move
            mesh.position.z += dz / away * move
            dog.yaw += wrap(Math.atan2(- dz, dx) - dog.yaw) * Math.min(1, delta * 9)
        }

        // A hop now and then, and when the rider lands a trick
        dog.hop += dog.hopSpeed * delta
        dog.hopSpeed -= 13 * delta
        if(dog.hop <= 0)
            dog.hop = dog.hopSpeed = 0
        const floor = next.y !== null && Math.abs(next.y - (dog.height ?? next.y)) < 6 ? next.y : Math.max(getGround(mesh.position.x, mesh.position.z), water.surfaceElevation - 0.25)
        dog.height = dog.height === null || dog.height === undefined ? floor : dog.height + (floor - dog.height) * Math.min(1, delta * 16)

        const run = clamp(dog.speed / 9, 0, 1)
        dog.step.value += delta * (6 + Math.min(16, dog.speed * 1.5)) * (dog.speed > 0.25 ? 1 : 0)
        const swing = dog.speed > 0.25 ? 0.35 + run * 0.6 : 0
        dog.swing.value += (swing - dog.swing.value) * Math.min(1, delta * 10)
        dog.sit.value += ((dog.bored > 1.1 ? 1 : 0) - dog.sit.value) * Math.min(1, delta * 6)
        dog.wag.value = Math.sin(ticker.elapsed * (dog.bored > 1.1 ? 11 : 17)) * 0.55

        // Looks at the rider while sitting
        const facing = dog.bored > 0.4 ? clamp(wrap(Math.atan2(- (target.z - mesh.position.z), target.x - mesh.position.x) - dog.yaw), - 0.9, 0.9) : 0
        dog.look.value.x += (- facing - dog.look.value.x) * Math.min(1, delta * 4)
        dog.look.value.y = (dog.bored > 0.4 ? 0.12 : 0) + Math.sin(ticker.elapsed * 9) * 0.025

        mesh.position.y = dog.height + dog.hop + Math.abs(Math.sin(dog.step.value * 0.5)) * 0.14 * run
        mesh.rotation.set(0, dog.yaw, Math.sin(dog.step.value) * 0.1 * run)
        mesh.visible = far < 70
        dog.dust = (dog.dust ?? 0) - delta
        if(dog.speed > 9 && dog.dust < 0 && dog.hop === 0)
        {
            dog.dust = 0.16
            world.effects.burst('dust', { x: mesh.position.x, y: mesh.position.y - 0.25, z: mesh.position.z }, 1, 0.8, 0.8, 0.5)
        }
    }

    update()
    {
        const { ticker, terrain, player } = this.game
        if(!terrain || !player)
            return
        if(!this.isPlaced)
            this.land()
        const delta = Math.min(ticker.deltaScaled, 0.05)
        this.updateBirds(delta)
        this.updateFishes(delta)
        this.updateDog(delta)
    }
}
