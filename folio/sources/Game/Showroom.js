import * as THREE from 'three/webgpu'
import { attribute, cameraPosition, cameraViewMatrix, color, dot, float, Fn, max, mix, normalMap, normalWorld, positionLocal, positionWorld, reflect, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl'
import { Game } from './Game.js'
import { lerp } from './utilities/maths.js'
import { getCar, getEmpty, getInk, getWheels, loadLightCar, loadStudioCar, LOOSE, paint as paintColor, PAINTS, RADIUS } from './World/Cars.js'
import { CARS } from '../data/offroad.js'
import { createBike, FORK_ANGLE, FRONT_X, RIDE_Y, WHEEL_RADIUS } from './World/BikeModel.js'

const LAYER = 5                                     // Only this is drawn in here, nothing of the island
const FLOOR = RIDE_Y - WHEEL_RADIUS                 // Below the centre of the bike
const REAR = [ - 0.347 * 2.75, - 0.173 * 2.75 ]     // As in scripts/bike.py

// The light one is there at once, the one with all its details takes its place when it has come
const anyCar = name => name && (getCar(name, '-studio') ? null : Promise.any([ loadLightCar(name), loadStudioCar(name) ]))

/**
 * Room of the garage: the bike with all its details on a round stand, in the light of a studio.
 * Loaded the first time the garage opens. Its own copy of the bike, so the one on the island keeps its light model.
 */
export class Showroom
{
    constructor()
    {
        this.game = Game.getInstance()
        this.isOn = false
        this.isReady = false
        this.ring = uniform(color('#ff7a1c'))
        this.group = new THREE.Group()
        this.group.visible = false
        this.position = this.group.position
        this.extras = []
        this.wantedCar = [ null ]
        this.carShadow = uniform(0)
        this.stay = uniform(1)          // No shadow on the stand while it slides away
        this.slide = { x: 0, goal: 0 }
        this.side = new THREE.Vector3()
        this.curtain = this.game.domElement.querySelector('.js-studio-curtain')
        this.game.ticker.events.on('tick', () => { this.update() }, 2)
    }

    async load()
    {
        const { resources, resourcesLoader, scene } = this.game
        // The bike is not seen next to a car: nobody waits for it there
        const bikeFiles = [ [ 'model', 'bike/bike-studio.glb', 'gltf' ] ], files = [
            [ 'normal', 'bike/normal.webp', 'texture', (resource) => { resource.flipY = false; resource.anisotropy = 4 } ]
        ]
        // Phones ride with a lighter rider
        if(this.game.quality.level === 1)
            bikeFiles.push([ 'rider', 'bike/rider.glb?cb=2', 'gltf' ])
        const isCar = !!this.wantedCar[0], bikeModel = isCar ? null : resourcesLoader.load(bikeFiles)
        const [ { normal }, fine ] = await Promise.all([ resourcesLoader.load(files), bikeModel, anyCar(this.wantedCar[0]) ])

        this.bike = createBike()
        const lean = this.bike.getObjectByName('lean')
        const fork = this.bike.getObjectByName('fork')
        fork.position.set(FRONT_X, RIDE_Y, 0)
        fork.rotation.z = FORK_ANGLE
        this.steering = this.bike.getObjectByName('steering')
        this.bike.getObjectByName('rearWheel').position.set(...REAR, 0)

        const materials = this.createMaterials(resources, normal)
        const parts = { frameMesh: 'body', energy: 'energy', swingarmMesh: 'swingarm', rearMesh: 'rear', steeringMesh: 'steering', sliderMesh: 'slider', frontMesh: 'front', decalBodyMesh: 'decalBody', decalPlateMesh: 'decalPlate' }
        this.bike.traverse((child) =>
        {
            if(!child.isMesh)
                return
            if(child.name === 'riderMesh')
                child.material = materials.rider
            else
                child.material = child.name.startsWith('decal') ? materials.decal : child.name === 'tubes' ? materials.metal : child.name === 'stopLights' ? materials.lamp : materials.bike
            child.renderOrder = child.name.startsWith('decal') ? 5 : 0
        })
        this.rider = this.bike.userData.rider
        const dress = ({ model, rider }) => { this.bike.traverse((child) =>
        {
            const source = child.isMesh && (child.name === 'riderMesh' ? rider?.scene.getObjectByName('rider') : model.scene.getObjectByName(parts[child.name]))
            if(source)
                child.geometry = source.geometry
        }) }
        fine && dress(fine)
        this.isDressed = !!fine
        this.loadBike = () => this.dressing ??= resourcesLoader.load(bikeFiles).then((files) => { dress(files); this.isDressed = true }).catch((error) => { this.dressing = null; throw error })
        this.setCar(materials)
        this.group.add(this.bike)
        this.setRoom(materials)
        scene.add(this.group)

        // Everything is prepared behind the curtain, or behind the questions before it
        this.car.visible = true
        this.bike.visible = this.isDressed
        await this.game.worlds.warm(this, true)
        this.showCar(...this.wantedCar)
        this.group.traverse((child) => { child.layers.set(LAYER) })
        this.group.visible = false
        this.isReady = true
    }

    // Lamps of the room: a big one above, a warm and a cold one on the sides
    createMaterials(resources, normalTexture)
    {
        const { bikeColorTexture, bikeSurfaceTexture, bikeDecalsTexture, riderTexture, behindTheSceneStarsTexture } = resources
        const { bikePaints } = this.game.materials
        const { noises, ticker } = this.game
        const ring = this.ring
        this.turn = uniform(0)          // The lamps stand still around the bike, whatever way it looks

        const KEY = new THREE.Vector3(0.45, 0.8, 0.55).normalize()
        const WARM = new THREE.Vector2(0.75, - 0.66).normalize(), COLD = new THREE.Vector2(- 0.8, 0.6).normalize()
        const local = (direction) =>
        {
            const c = this.turn.cos(), s = this.turn.sin()
            return vec3(direction.x.mul(c).sub(direction.z.mul(s)), direction.y, direction.x.mul(s).add(direction.z.mul(c)))
        }

        // What is mirrored in the paint
        const room = (direction, blur) =>
        {
            const flat = direction.xz.div(direction.xz.length().max(0.001))
            const soft = blur.mul(0.5).add(0.03)
            const band = direction.y.smoothstep(soft.mul(- 1), soft.add(0.05)).mul(direction.y.smoothstep(float(0.5).sub(soft), float(0.62).add(soft)).oneMinus())
            const lamp = (place, width) => dot(flat, vec2(place.x, place.y)).smoothstep(float(width).sub(soft), float(width).add(soft)).mul(band)
            const strips = vec3(1.25, 0.72, 0.42).mul(lamp(WARM, 0.86)).add(vec3(0.55, 0.55, 1.25).mul(lamp(COLD, 0.84)))
            const above = vec3(1.1, 1.05, 0.98).mul(direction.y.smoothstep(float(0.72).sub(soft), float(0.86).add(soft)))
            const wall = mix(ring.mul(0.16), vec3(0.075, 0.055, 0.095), direction.y.smoothstep(- 0.5, 0.15))
            return wall.add(strips.mul(1.5)).add(above.mul(1.4))
        }

        const shade = (base, normal, roughness, metal, shadow) =>
        {
            const view = cameraPosition.sub(positionWorld).normalize()
            const n = local(normal)
            const facing = view.dot(normal).max(0)
            const key = n.dot(KEY).mul(0.6).add(0.4).max(0).pow(1.5)
            const side = n.dot(vec3(- 0.6, 0.15, - 0.78)).max(0)
            const low = n.y.negate().max(0)
            const light = vec3(1.28, 1.2, 1.1).mul(key).add(vec3(0.3, 0.27, 0.42)).add(vec3(0.26, 0.24, 0.5).mul(side)).add(ring.mul(low).mul(0.35))
            const mirror = room(local(reflect(view.negate(), normal)).normalize(), roughness)
            const fresnel = facing.oneMinus().pow(5).mul(0.55)
            const gloss = roughness.oneMinus().max(0.08)
            const tint = mix(vec3(0.05), base, metal).add(fresnel.mul(gloss))
            return base.mul(light).mul(metal.mul(0.35).oneMinus()).mul(shadow).add(mirror.mul(tint).mul(gloss).mul(1.9).mul(shadow))
        }

        const make = (output, parameters = {}) =>
        {
            const material = new THREE.MeshBasicNodeMaterial(parameters)
            material.fog = false
            material.outputNode = Fn(() => output())()
            return material
        }

        // The same paints as on the island
        const painted = (paint, map, normal, roughness, metal, shadow) => make(() =>
        {
            const body = map.g.sub(max(map.r, map.b)).smoothstep(0.03, 0.12)
            const colour = paint.color.mul(map.g.mul(2.6).clamp(0.4, 1.2))
            const grey = map.dot(vec3(0.3, 0.6, 0.1))
            const base = mix(mix(vec3(grey), map, 1.18).max(0).mul(1.12), colour, body.mul(paint.mix))
            // Fresh paint shines more than in the texture
            const smooth = mix(roughness, roughness.mul(0.42), body)
            const result = shade(base, normal, smooth, metal, shadow).toVar()
            const flow = positionWorld.xy.add(vec2(positionWorld.z, ticker.elapsedScaledUniform.mul(- 0.35))).mul(0.45)
            const flame = texture(noises.voronoi, flow).r.smoothstep(0.42, 0.3)
            result.assign(mix(result, mix(color('#ff2a00'), color('#ff9c20'), flame).mul(2), flame.mul(body).mul(paint.flames)))
            const glow = cameraPosition.sub(positionWorld).normalize().dot(normal).remapClamp(0.45, 0, 0, 1)
            const stars = texture(behindTheSceneStarsTexture, uv().mul(3)).rgb.pow(2).mul(5)
            result.assign(mix(result, result.add(mix(stars, color('#6053ff').mul(3), glow)), body.mul(paint.stars)))
            return vec4(result, 1)
        })

        const surface = texture(bikeSurfaceTexture, uv())
        const relief = normalMap(texture(normalTexture, uv()), vec2(0.75)).transformDirection(cameraViewMatrix).normalize()
        const gear = texture(riderTexture, uv())
        const gloss = gear.a.sub(0.25).div(0.75).clamp(0, 1)
        const decal = texture(bikeDecalsTexture, uv())
        const decals = make(() => vec4(shade(decal.rgb, normalWorld, float(0.35), float(0), float(1)), decal.a), { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: - 2, polygonOffsetUnits: - 2 })
        // Triangles on the edge of a sticker reach into the next one of the texture
        decals.maskNode = this.game.materials.bikeDecalMask

        return {
            bike: painted(bikePaints.bike, texture(bikeColorTexture, uv()).rgb, relief, surface.g.clamp(0.12, 1), surface.b, surface.r.mul(0.75).add(0.25)),
            rider: painted(bikePaints.rider, gear.rgb, normalWorld, gloss.oneMinus().max(0.2), gloss.mul(0.4), float(1)),
            decal: decals,
            metal: make(() => vec4(shade(vec3(0.78, 0.8, 0.85), normalWorld, float(0.15), float(1), float(1)), 1)),
            lamp: make(() => vec4(3, 0.35, 0.1, 1)),
            make, shade
        }
    }

    // Cars of the off-road game, smaller so that they fit on the stand
    setCar({ make, shade })
    {
        const look = attribute('look', 'vec4'), ink = getInk().mul(1.15).add(0.008)
        const material = make(() =>
        {
            const open = look.z.mul(0.85).add(0.15)
            return vec4(shade(ink, normalWorld.normalize(), look.x.mul(0.92).oneMinus(), look.y, open).add(ink.mul(look.w).mul(1.6)), 1)
        })
        this.car = new THREE.Group()
        this.car.position.y = FLOOR
        const empty = getEmpty()
        const add = () => { const mesh = new THREE.Mesh(empty, material); mesh.frustumCulled = false; this.car.add(mesh); return mesh }
        this.carParts = { body: add(), loose: LOOSE.map(add), wheels: [ 0, 1, 2, 3 ].map(add) }
        this.wheelPlace = uniform(new THREE.Vector2(0.9, 0.67))
        this.group.add(this.car)
        this.showCar(...this.wantedCar)
    }

    // null is the bike
    showCar(name, paint)
    {
        this.wantedCar = [ name, paint ]
        if(!this.car)
            return
        this.car.visible = !!name
        this.bike.visible = !name
        this.carShadow.value = name ? 1 : 0
        const fine = name && getCar(name, '-studio'), car = fine || name && getCar(name, '-far')
        // Still on its way: shown as soon as it is there, if nobody chose another one meanwhile
        if(name && !fine)
            loadStudioCar(name).then(() => { this.wantedCar[0] === name && !this.turning && this.showCar(...this.wantedCar) }).catch((error) => { console.warn('Showroom:', error.message) })
        if(!car)
            return
        paintColor.value.set(PAINTS[paint])
        this.carParts.body.geometry = car.body
        this.carParts.loose.forEach((mesh, i) => { mesh.geometry = car[LOOSE[i]] })
        const { size } = CARS[name], places = getWheels(name)
        this.car.scale.setScalar(size)
        this.carParts.wheels.forEach((mesh, i) =>
        {
            mesh.geometry = i % 2 ? car.mirrored : car.wheel
            mesh.position.set(places[i][0], RADIUS, places[i][1])
        })
        this.wheelPlace.value.set(...places[0]).multiplyScalar(size)
    }

    // The next one comes from the side, the other one leaves on the opposite side
    async change(direction, name, paint)
    {
        this.wantedCar = [ name, paint ]
        if(!this.isOn)
            return
        const turn = this.turning = {}
        const ready = name ? Promise.resolve(anyCar(name)).catch(() => {}) : null
        this.slide.goal = - direction * 9
        await Promise.all([ ready, new Promise(resolve => setTimeout(resolve, 170)) ])
        if(turn !== this.turning)
            return
        this.turning = null
        this.showCar(...this.wantedCar)
        this.slide.x = direction * 9
        this.slide.goal = 0
    }

    setRoom({ make, shade })
    {
        const { ring } = this
        const plum = color('#1d1721'), light = color('#3b2a44')
        const add = (geometry, material, y = 0, order = 0) =>
        {
            const mesh = new THREE.Mesh(geometry, material)
            mesh.position.y = FLOOR + y
            mesh.renderOrder = order
            mesh.frustumCulled = false
            this.group.add(mesh)
            return mesh
        }

        // Wall, with the name of the bike all around
        const RADIUS = 15
        const wall = make(() =>
        {
            const height = positionLocal.y
            const base = mix(light, plum, height.smoothstep(0, 7)).toVar()
            base.addAssign(ring.mul(0.1).mul(height.div(3).abs().oneMinus().max(0).pow(2)))
            const letters = texture(this.game.resources.bikeDecalsTexture, vec2(uv().x.oneMinus().mul(8).fract(), uv().y.sub(0.07).div(0.13).oneMinus().mul(420 / 1024)))
            const inside = uv().y.greaterThan(0.07).and(uv().y.lessThan(0.2)).select(1, 0)
            base.addAssign(ring.mul(letters.r.mul(letters.a)).mul(inside).mul(0.05))
            return vec4(base, 1)
        }, { side: THREE.BackSide })
        const cylinder = new THREE.CylinderGeometry(RADIUS, RADIUS, 16, 64, 1, true)
        cylinder.translate(0, 8 - 0.35, 0)
        add(cylinder, wall, 0, 2)
        const roof = new THREE.CircleGeometry(RADIUS, 32).rotateX(Math.PI / 2)
        add(roof, make(() => vec4(plum, 1)), 15.6, 2)

        // Floor, in the glow of the stand
        const floor = new THREE.CircleGeometry(RADIUS, 64).rotateX(- Math.PI / 2)
        add(floor, make(() =>
        {
            const distance = positionLocal.xz.length()
            const near = distance.sub(2.1).div(5).clamp(0, 1).oneMinus().pow(3)
            return vec4(mix(color('#251c2b'), light, distance.smoothstep(4, RADIUS)).add(ring.mul(near).mul(0.32)), 1)
        }), - 0.35, 1)

        // Stand
        const top = new THREE.CircleGeometry(1.98, 72).rotateX(- Math.PI / 2)
        this.top = add(top, make(() =>
        {
            const p = positionLocal.xz
            // Soft shadows of the bike and its wheels
            const blob = (x, z, w, d) => p.sub(vec2(x, z)).div(vec2(w, d)).length().oneMinus().max(0).pow(1.4)
            const bike = max(blob(0, 0, 1.75, 0.75).mul(0.62), blob(FRONT_X, 0, 0.5, 0.22), blob(REAR[0], 0, 0.5, 0.24))
            const wheel = p.abs().sub(this.wheelPlace).div(vec2(0.55, 0.36)).length().oneMinus().max(0).pow(1.2)
            const under = p.abs().div(vec2(1.75, 1.05))
            const car = max(max(under.x, under.y).smoothstep(1, 0.45).mul(0.8), wheel)
            const dark = mix(bike, car, this.carShadow).mul(this.stay)
            const radius = p.length()
            const line = radius.sub(1.55).abs().smoothstep(0.03, 0.018)
            const lit = p.sub(vec2(0.3, 0.4)).length().smoothstep(2.6, 0)
            const base = mix(color('#3a2f43'), color('#6d5a72'), lit)
            return vec4(mix(base, ring, line.mul(0.55)).mul(dark.mul(0.88).oneMinus()), 1)
        }), 0, 1)
        const rim = new THREE.CylinderGeometry(2.1, 2.1, 0.1, 72, 1, true)
        add(rim, make(() => vec4(ring.mul(2.2), 1)), - 0.09, 1)
        const edge = new THREE.LatheGeometry([ [ 1.98, 0 ], [ 2.1, - 0.04 ] ].map(p => new THREE.Vector2(...p)).reverse(), 72)
        add(edge, make(() => vec4(shade(vec3(0.12, 0.1, 0.14), normalWorld, float(0.25), float(0.4), float(1)), 1)), 0, 1)
        const foot = new THREE.CylinderGeometry(2.1, 2.25, 0.22, 72, 1, true)
        add(foot, make(() => vec4(color('#2b2232'), 1)), - 0.25, 1)
    }

    // Dark for a moment, while one picture is exchanged for the other
    cover()
    {
        this.curtain.classList.add('is-closed')
        return new Promise(resolve => setTimeout(resolve, 190))
    }

    uncover()
    {
        setTimeout(() => { this.curtain.classList.remove('is-closed') }, 60)
    }

    preload()
    {
        this.loading ??= this.load().catch((error) => { this.loading = null; throw error })
        return this.loading
    }

    async enter()
    {
        const { studio, physicalVehicle: vehicle } = this.game
        this.isWanted = true
        try
        {
            if(!this.isReady)
                await Promise.all([ this.cover(), this.preload() ])
            else
                await Promise.all([ this.cover(), anyCar(this.wantedCar[0]) ])
        }
        catch(error)
        {
            // Without it, the garage shows the bike on the island
            console.warn('Showroom:', error)
        }
        if(this.isReady && !this.isDressed && studio.mode !== 'offroad')
            await this.loadBike().catch((error) => { console.warn('Showroom:', error.message) })
        if(this.isReady && this.isWanted && studio.isRoom && !this.isOn)
        {
            this.position.copy(vehicle.position)
            this.turn.value = Math.atan2(- vehicle.forward.z, vehicle.forward.x)
            this.group.rotation.y = this.turn.value
            this.group.visible = true
            this.showCar(...studio.mode === 'offroad' ? this.wantedCar : [ null ])
            this.game.view.camera.layers.set(LAYER)
            this.isOn = true
            this.last = undefined
            this.wait = 0
            Object.assign(this.slide, { x: 0, goal: 0 })
            this.game.garage.showFire()
            this.game.quality.isShowroom = true
            this.game.viewport.refresh()
            studio.start = - Infinity       // Already there
        }
        this.uncover()
    }

    leave()
    {
        this.isWanted = false
        if(!this.isOn)
            return
        this.curtain.classList.add('is-closed')
        this.isOn = false
        this.group.visible = false
        this.game.view.camera.layers.set(0)
        this.game.quality.isShowroom = false
        this.game.viewport.refresh()
        this.uncover()
    }

    update()
    {
        if(!this.isOn)
            return
        const time = this.game.ticker.elapsed
        const steering = Math.sin(time * 0.4) * 0.22
        this.steering.rotation.y = steering
        for(const i of [ 0, 1 ])
            this.carParts.wheels[i].rotation.y = steering

        // Follows the finger, then its goal
        const { slide, side } = this, { delta } = this.game.ticker, { studio } = this.game
        slide.x += ((slide.goal ?? 0) + (studio.drag ?? 0) - slide.x) * (1 - Math.exp(- delta * (slide.goal ? 13 : 10)))
        this.stay.value = Math.max(0, 1 - Math.abs(slide.x) / 1.6)
        side.set(Math.cos(studio.eased.theta - this.turn.value), 0, - Math.sin(studio.eased.theta - this.turn.value)).multiplyScalar(slide.x)
        for(const item of [ this.car, this.bike ])
        {
            item.position.x = side.x
            item.position.z = side.z
        }

        // As sharp as the device draws it without waiting
        const now = performance.now(), time_ = now - (this.last ?? now)
        this.last = now
        this.wait = time_ > 200 ? 0 : (this.wait ?? 0) + 1
        this.mean = lerp(this.mean ?? 16, time_ > 200 ? 16 : time_, 0.06)
        if(this.wait > 50 && this.mean > 27 && this.game.quality.showroomScale > 0.45)
        {
            this.game.quality.showroomScale *= 0.8
            this.game.viewport.refresh()
            this.wait = 0
            this.mean = 16
        }
        this.rider.update(this.game.ticker.delta, { steering, lean: 0, speed: 0, accelerating: 0, boosting: false, braking: false, inAir: false, verticalSpeed: 0 })
    }
}
