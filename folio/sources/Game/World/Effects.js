import * as THREE from 'three/webgpu'
import { abs, attribute, float, Fn, max, mod, positionGeometry, smoothstep, step, uv, vec2, vec3, vec4 } from 'three/tsl'
import { uniform } from '../utilities/uniform.js'
import { Game } from '../Game.js'

const random = (min, max) => min + Math.random() * (max - min)

// Colours above 1 glow
const KINDS = {
    flame: { from: [ 1.9, 0.78, 0.07 ], to: [ 1.2, 0.07, 0.02 ], life: [ 0.35, 0.75 ], size: [ 0.18, 0.42 ], gravity: 5, drag: 2 },
    smoke: { from: [ 0.2, 0.15, 0.19 ], to: [ 0.07, 0.06, 0.09 ], life: [ 0.5, 1.1 ], size: [ 0.25, 0.5 ], gravity: 2, drag: 1.6, grows: true },
    boost: { from: [ 1.9, 0.78, 0.07 ], to: [ 1.2, 0.07, 0.02 ], life: [ 0.35, 0.75 ], size: [ 0.18, 0.42 ], gravity: 5, drag: 2 },     // Colour of the garage
    flare: { from: [ 3.4, 0.3, 0.22 ], to: [ 0.5, 0.07, 0.09 ], life: [ 1.8, 3 ], size: [ 0.35, 0.7 ], gravity: 0.6, drag: 0.35, grows: true },
    spark: { from: [ 4, 2.6, 0.8 ], to: [ 3, 0.6, 0.1 ], life: [ 0.5, 1 ], size: [ 0.07, 0.14 ], gravity: - 14, drag: 0.4 },
    volt: { from: [ 3.2, 4.2, 6 ], to: [ 0.5, 1.4, 5 ], life: [ 0.25, 0.6 ], size: [ 0.06, 0.15 ], gravity: - 6, drag: 1.5 },
    snow: { from: [ 0.95, 1, 1.05 ], to: [ 0.75, 0.88, 1.05 ], life: [ 0.35, 0.7 ], size: [ 0.1, 0.24 ], gravity: - 9, drag: 1 },
    splash: { from: [ 1.1, 1.15, 1.2 ], to: [ 0.45, 0.8, 1.05 ], life: [ 0.35, 0.75 ], size: [ 0.07, 0.17 ], gravity: - 13, drag: 0.8 },
    dust: { from: [ 0.95, 0.42, 0.2 ], to: [ 0.7, 0.27, 0.14 ], life: [ 0.35, 0.75 ], size: [ 0.14, 0.34 ], gravity: - 1, drag: 2, grows: true },
    mud: { from: [ 0.16, 0.1, 0.06 ], to: [ 0.12, 0.08, 0.05 ], life: [ 0.45, 0.95 ], size: [ 0.07, 0.21 ], gravity: - 12, drag: 0.7 },
    earth: { from: [ 0.36, 0.25, 0.15 ], to: [ 0.28, 0.2, 0.13 ], life: [ 0.35, 0.8 ], size: [ 0.08, 0.2 ], gravity: - 9, drag: 1.2 },
    sand: { from: [ 0.78, 0.52, 0.3 ], to: [ 0.62, 0.4, 0.23 ], life: [ 0.3, 0.7 ], size: [ 0.05, 0.14 ], gravity: - 9, drag: 1.4 },
    grit: { from: [ 0.4, 0.37, 0.34 ], to: [ 0.3, 0.27, 0.25 ], life: [ 0.35, 0.75 ], size: [ 0.03, 0.08 ], gravity: - 15, drag: 0.3 },
    leaf: { from: [ 0.42, 0.24, 0.07 ], to: [ 0.24, 0.17, 0.05 ], life: [ 0.6, 1.3 ], size: [ 0.05, 0.1 ], gravity: - 4, drag: 2.2 },
    haze: { from: [ 0.52, 0.4, 0.28 ], to: [ 0.66, 0.56, 0.46 ], life: [ 0.9, 2 ], size: [ 0.7, 1.3 ], gravity: 0.3, drag: 1.4, soft: 0.5 },
    // Of the diesel
    fume: { from: [ 0.5, 0.5, 0.53 ], to: [ 0.72, 0.73, 0.76 ], life: [ 0.8, 1.6 ], size: [ 0.34, 0.6 ], gravity: 1.1, drag: 1.8, soft: 0.62 },
    soot: { from: [ 0.02, 0.02, 0.024 ], to: [ 0.12, 0.12, 0.13 ], life: [ 1, 2 ], size: [ 0.45, 0.8 ], gravity: 1.5, drag: 1.5, soft: 0.97 },
    flash: { from: [ 5, 2.9, 0.9 ], to: [ 2.4, 0.4, 0.06 ], life: [ 0.07, 0.17 ], size: [ 0.16, 0.34 ], gravity: 1, drag: 1, soft: 1, glows: true },
    // Water under a tyre: drops, and the white of it
    drop: { from: [ 0.72, 0.8, 0.8 ], to: [ 0.5, 0.6, 0.6 ], life: [ 0.3, 0.7 ], size: [ 0.018, 0.05 ], gravity: - 13, drag: 0.5 },
    foam: { from: [ 0.84, 0.88, 0.86 ], to: [ 0.7, 0.76, 0.75 ], life: [ 0.3, 0.75 ], size: [ 0.28, 0.6 ], gravity: - 5, drag: 1.6, soft: 0.6 }
}

/**
 * Fire, smoke, sparks and dust in one draw call, and what floats in the air of each land.
 */
export class Effects
{
    constructor()
    {
        this.game = Game.getInstance()
        this.calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches

        this.setParticles()
        this.setAir()
        this.jets = []
        this.burn = 0               // Seconds of fire behind the bike after a launch
        this.tick = 0

        this.game.explosions.events.on('explode', (position, radius) => { this.explode(position, radius) })
        this.game.quality.events.on('change', () => { this.setAmount() })
        this.setAmount()
        this.game.ticker.events.on('tick', () => { this.update() }, 11)
    }

    // Fire of the exhaust. Null for the usual orange
    setFire(colour)
    {
        const { flame, boost } = KINDS
        const c = colour && new THREE.Color(colour)
        boost.from = c ? [ c.r * 1.6 + 0.35, c.g * 1.6 + 0.35, c.b * 1.6 + 0.35 ] : flame.from
        boost.to = c ? [ c.r, c.g, c.b ] : flame.to
    }

    setAmount()
    {
        this.amount = [ 0.6, 1 ][this.game.quality.tier] ?? 1
        this.air.mesh.geometry.instanceCount = Math.floor(this.air.count * this.amount)
    }

    setParticles()
    {
        this.max = 600
        this.items = []
        const material = new THREE.MeshBasicNodeMaterial()
        this.mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), material, this.max)
        this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
        this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 3), 3)
        this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage)
        this.mesh.frustumCulled = false
        this.mesh.count = 1
        this.game.scene.add(this.mesh)
        this.object = new THREE.Object3D()
        this.object.scale.setScalar(0)
        this.object.updateMatrix()
        this.mesh.setMatrixAt(0, this.object.matrix)
        this.setClouds()
    }

    // Smoke, flames and spray are soft and let the light through: flat puffs that look at the camera, the far ones first
    setClouds()
    {
        const count = this.most = 160, geometry = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(2, 2))
        const make = (name) => { const item = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4); item.setUsage(THREE.DynamicDrawUsage); geometry.setAttribute(name, item); return item }
        const place = make('place'), tone = make('tone')
        const right = uniform(new THREE.Vector3()), up = uniform(new THREE.Vector3())
        const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false })
        const seed = attribute('place', 'vec4').x.fract().mul(40)
        material.positionNode = Fn(() =>
        {
            const at = attribute('place', 'vec4'), angle = seed, c = angle.cos(), s = angle.sin(), { x, y } = positionGeometry
            return at.xyz.add(right.mul(x.mul(c).sub(y.mul(s)).mul(at.w))).add(up.mul(x.mul(s).add(y.mul(c)).mul(at.w)))
        })()
        // Billows: the edge is not a circle
        material.outputNode = Fn(() =>
        {
            const p = uv().sub(0.5).mul(2), turn = p.y.atan(p.x), tone = attribute('tone', 'vec4')
            const wave = turn.mul(3).sin().mul(0.1).add(turn.mul(5).add(1.7).sin().mul(0.07))
            const lump = vec2(p.x.mul(4.2).sin(), p.y.mul(4.7).add(1).sin()).dot(vec2(0.09))
            const body = smoothstep(1, 0.12, p.length().add(wave).add(lump).add(0.12))
            return vec4(tone.rgb.mul(p.y.mul(0.1).add(1)), body.mul(tone.a))
        })()
        this.clouds = { mesh: new THREE.Mesh(geometry, material), place, tone, right, up, items: [] }
        this.clouds.mesh.frustumCulled = false
        this.clouds.mesh.visible = false
        this.clouds.mesh.renderOrder = 6
        this.game.scene.add(this.clouds.mesh)
    }

    drawClouds()
    {
        const { mesh, place, tone, right, up, items } = this.clouds, { camera } = this.game.view, count = Math.min(items.length, this.most)
        const hadAny = mesh.visible
        mesh.visible = count > 0
        if(!count && !hadAny)
            return
        const { x, y, z } = camera.position, dark = this.game.dayCycles.intervalEvents.get('night').inInterval ? 0.3 : 1
        right.value.setFromMatrixColumn(camera.matrixWorld, 0)
        up.value.setFromMatrixColumn(camera.matrixWorld, 1)
        for(const item of items)
            item.far = (item.x - x) ** 2 + (item.y - y) ** 2 + (item.z - z) ** 2
        items.sort((a, b) => b.far - a.far)
        for(let i = 0; i < count; i++)
        {
            const item = items[items.length - count + i], { settings } = item, k = item.age / item.life, light = settings.glows ? 1 : dark
            place.array.set([ item.x, item.y, item.z, item.size * (0.35 + 0.95 * Math.sqrt(k)) ], i * 4)
            for(let c = 0; c < 3; c++)
                tone.array[i * 4 + c] = (settings.from[c] + (settings.to[c] - settings.from[c]) * k) * light
            // Never a wall in front of the lens
            tone.array[i * 4 + 3] = settings.soft * Math.min(1, k * 9) * (1 - k) * Math.min(1, Math.max(0, item.far - 1) / 9)
        }
        mesh.geometry.instanceCount = Math.max(1, count)
        place.needsUpdate = tone.needsUpdate = true
    }

    // Snow falls, embers rise
    setAir()
    {
        const count = 1500, size = vec3(56, 22, 56)
        const seeds = new Float32Array(count * 4).map(() => Math.random())
        const geometry = new THREE.InstancedBufferGeometry().copy(new THREE.CircleGeometry(1, 6))
        geometry.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4))

        this.air = {
            count, land: null, strength: 0,
            center: uniform(new THREE.Vector3()), travel: uniform(new THREE.Vector3()), eye: uniform(new THREE.Vector3()),
            right: uniform(new THREE.Vector3()), up: uniform(new THREE.Vector3()),
            color: uniform(new THREE.Color()), amount: uniform(0), scale: uniform(0.07), time: uniform(0)
        }
        const { center, travel, eye, right, up, color, amount, scale, time } = this.air
        const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide })
        material.colorNode = color
        material.positionNode = Fn(() =>
        {
            const seed = attribute('seed', 'vec4')
            const sway = vec3(time.mul(1.3).add(seed.x.mul(40)).sin(), 0, time.add(seed.z.mul(40)).cos()).mul(0.7)
            const local = mod(seed.xyz.mul(size).add(travel.mul(seed.w.mul(0.6).add(0.7))).sub(center), size).sub(size.mul(0.5)).toVar()
            const place = local.add(center).add(sway).toVar()

            // Appear and vanish softly at the borders, stay away from the lens
            const edge = max(max(abs(local.x), abs(local.z)).div(28), abs(local.y).div(11))
            const shown = smoothstep(1, 0.8, edge).mul(smoothstep(1.5, 5, place.sub(eye).length())).mul(step(seed.w, amount))
            const radius = scale.mul(seed.y.add(0.5)).mul(shown).mul(float(1))
            return place.add(right.mul(positionGeometry.x.mul(radius))).add(up.mul(positionGeometry.y.mul(radius)))
        })()
        this.air.mesh = new THREE.Mesh(geometry, material)
        this.air.mesh.frustumCulled = false
        this.air.mesh.visible = false
        this.game.scene.add(this.air.mesh)
    }

    /**
     * Emitters
     */
    emit(kind, x, y, z, vx, vy, vz, scale = 1)
    {
        if(this.items.length >= this.max)
            return
        const settings = KINDS[kind]
        this.items.push({ settings, x, y, z, vx, vy, vz, age: 0, life: random(...settings.life), size: random(...settings.size) * scale, spin: random(0, 6) })
    }

    burst(kind, position, count, speed, lift, scale = 1)
    {
        for(let i = 0; i < count * this.amount * this.game.load.step.dust; i++)
        {
            const angle = random(0, Math.PI * 2), power = random(0.3, 1) * speed
            this.emit(kind, position.x + Math.cos(angle) * 0.4, position.y + 0.3, position.z + Math.sin(angle) * 0.4, Math.cos(angle) * power, random(0.4, 1) * lift, Math.sin(angle) * power, scale)
        }
    }

    explode(position, radius)
    {
        const player = this.game.player.position
        if(Math.hypot(position.x - player.x, position.z - player.z) > 60)
            return
        const power = Math.min(1.5, radius / 5)
        this.burst('flame', position, 16, 9 * power, 9 * power, 1.4)
        this.burst('spark', position, 18, 12 * power, 13 * power)
        this.burst('smoke', position, 9, 5 * power, 6 * power, 2)
    }

    jet(x, z, { delay = 0, duration = 0.6, power = 1 } = {})
    {
        this.jets.push({ x, z, y: this.game.terrain.getHeight(x, z), delay, duration, power, kind: 'flame' })
    }

    // Two rows of fire. "at" gives the place at some metres along the road and aside
    count(at)
    {
        for(const side of [ - 1, 1 ])
        {
            const { x, z } = at(7, side * 5)
            this.jet(x, z, { duration: 0.35, power: 0.75 })
        }
    }

    launch(at)
    {
        for(let i = 0; i < 9; i++)
            for(const side of [ - 1, 1 ])
            {
                const { x, z } = at(4 + i * 6, side * 5)
                this.jet(x, z, { delay: i * 0.13, duration: 0.8, power: 1.35 })
            }
        this.burn = 2.2
        this.burst('spark', this.game.player.position, 26, 9, 9)
        this.burst('smoke', { ...this.game.player.position, y: this.game.player.position.y - 0.8 }, 12, 9, 0.5, 0.7)
        if(!this.calm)
            this.game.view.roll.kick(1.4)
    }

    updateJets(delta)
    {
        for(const jet of this.jets)
        {
            if((jet.delay -= delta) > 0)
                continue
            jet.duration -= delta
            jet.rest = (jet.rest ?? 0) + delta * 70 * this.amount
            for(; jet.rest > 1; jet.rest--)
                this.emit(jet.kind, jet.x + random(- 0.3, 0.3), jet.y + 0.2, jet.z + random(- 0.3, 0.3), random(- 1, 1), random(7, 14) * jet.power, random(- 1, 1), jet.power)
            if(Math.random() < delta * 10)
                this.emit('spark', jet.x, jet.y + 1, jet.z, random(- 4, 4), random(8, 14), random(- 4, 4))
        }
        this.jets = this.jets.filter(jet => jet.duration > 0)
    }

    // Exhaust, burning tyres, and what the wheel throws up
    updateBike(delta)
    {
        const { player, physicalVehicle: vehicle } = this.game
        const { forward, position } = vehicle
        const isPushing = player.accelerating > 0.2
        this.burn = Math.max(0, this.burn - delta)
        this.tick += delta
        if(this.tick < 0.028 / this.amount)
            return
        this.tick = 0
        const speed = vehicle.xzSpeed
        const back = (distance, side) => [ position.x - forward.x * distance - forward.z * side, position.z - forward.z * distance + forward.x * side ]

        if(isPushing && player.boosting || this.burn > 0)
        {
            const kind = 'boost'
            const [ x, z ] = back(1.25, 0.12)
            this.emit(kind, x, position.y + 0.1, z, - forward.x * 4 + random(- 0.6, 0.6), random(0, 1.4), - forward.z * 4 + random(- 0.6, 0.6), 0.5)
        }
        // A ring of dust where it comes down
        const isFlying = vehicle.wheels.inContactCount === 0
        this.fall = isFlying ? (this.fall ?? 0) + 0.028 : this.fall
        if(!isFlying && this.fall > 0.45 && position.y > 0)
            this.burst('dust', { x: position.x, y: position.y - 0.9, z: position.z }, Math.min(16, 5 + this.fall * 9), 5, 1.6, 0.9)
        if(!isFlying)
            this.fall = 0
        if(isFlying || speed < 3 && vehicle.spin < 0.2)
            return
        if(this.burn > 0)
            for(const side of [ - 0.25, 0.25 ])
            {
                const [ x, z ] = back(1, side)
                this.emit('boost', x, position.y - 0.45, z, 0, random(1, 3), 0, 0.6)
            }
        // A car does it with every tyre, see RoadFeel.js
        if(vehicle.isTruck)
            return
        // Clods of earth from the rear wheel in turns, when braking and when pulling away
        // Roost: the spinning wheel throws the ground in a high arc behind it, away from the turn
        const { spin, slide, ground } = vehicle
        const thrown = Math.min(1, spin * 1.1 + Math.abs(slide) * ground.loose * 0.9)
        if(thrown > 0.12)
        {
            const kind = this.getRoost()
            for(let i = 0; i < 1 + thrown * 3; i++)
            {
                const [ x, z ] = back(1, random(- 0.14, 0.14))
                const push = random(3, 9) * thrown, aside = slide * 7 + random(- 1.3, 1.3)
                this.emit(kind, x, position.y - 0.6, z, - forward.x * push - forward.z * aside, random(2.5, 7.5) * (0.4 + thrown * 0.6), - forward.z * push + forward.x * aside, random(0.7, 1.25))
            }
            // Both wheels plough through
            if(ground.deep > 0.4 && speed > 3)
                for(const side of [ - 1, 1 ])
                    this.emit(kind, position.x + forward.x * 0.9, position.y - 0.6, position.z + forward.z * 0.9, forward.x * speed * 0.3 - forward.z * side * random(1.5, 3.5), random(1.5, 3.5), forward.z * speed * 0.3 + forward.x * side * random(1.5, 3.5), 0.8)
            return
        }
        const isDigging = Math.abs(player.steering ?? 0) > 0.35 || player.braking > 0 || isPushing && speed < 7
        if(isDigging && position.y > 0 && speed > 3.5)
        {
            const [ x, z ] = back(0.95, random(- 0.12, 0.12))
            const aside = (player.steering ?? 0) * random(1, 4)
            this.emit('earth', x, position.y - 0.5, z, - forward.x * random(1, 5) - forward.z * aside, random(2.5, 6), - forward.z * random(1, 5) + forward.x * aside)
        }
        const land = this.air.land
        if(land && speed > 6)
        {
            const [ x, z ] = back(0.9, random(- 0.15, 0.15))
            this.emit('dust', x, position.y - 0.45, z, - forward.x * speed * 0.15 + random(- 1.5, 1.5), random(1.5, 4), - forward.z * speed * 0.15 + random(- 1.5, 1.5), Math.min(1.3, speed / 14))
        }
    }

    getRoost()
    {
        const { trail } = this.game.world
        if(!(trail?.aside < 4.6))
            return 'earth'
        return { mud: 'mud', swamp: 'mud', snow: 'snow', ice: 'snow', water: 'splash' }[trail.kind] ?? 'earth'
    }

    updateAir(delta)
    {
        const { air, game } = this
        const biome = game.terrain.getBiome(game.view.place.x, game.view.place.z)
        const wanted = biome.desert + biome.peak * 0.45
        air.land = biome.desert > 0.5 ? 'desert' : null
        const { worlds } = game
        air.strength += ((worlds?.current ? 0 : wanted * 0.22) - air.strength) * Math.min(1, delta * 1.5)
        const { wind: blown = 0 } = game.climate?.local ?? {}
        air.amount.value = Math.max(air.strength, blown * 0.75)
        air.mesh.visible = air.amount.value > 0.01
        if(!air.mesh.visible)
            return
        const wind = game.weather.wind.value
        air.color.value.setRGB(3 - biome.peak * 1.4, 0.9 + biome.peak * 0.75, 0.15 + biome.peak * 1.75)       // Embers in the canyon, snowflakes on the mountain
        air.scale.value = 0.045 + biome.peak * 0.03
        air.time.value += delta
        air.travel.value.x += delta * (1 + wind * 3 + blown * 16)
        air.travel.value.y += delta * 1.5
        air.travel.value.z += delta * (0.5 + wind * 2 + blown * 7)

        const { camera, optimalArea, chase, focusPoint } = game.view
        const k = chase.amount * 0.55
        air.center.value.set(
            focusPoint.smoothedPosition.x + (optimalArea.position.x - focusPoint.smoothedPosition.x) * k,
            game.player.position.y + 7,
            focusPoint.smoothedPosition.z + (optimalArea.position.z - focusPoint.smoothedPosition.z) * k
        )
        air.eye.value.copy(camera.position)
        air.right.value.setFromMatrixColumn(camera.matrixWorld, 0)
        air.up.value.setFromMatrixColumn(camera.matrixWorld, 1)
    }

    update()
    {
        // Slows down with the rest of the world
        const delta = Math.min(0.1, this.game.ticker.deltaScaled / 2)
        if(this.game.reveal.step === 2)
            this.updateBike(delta)
        this.updateJets(delta)
        this.updateAir(delta)

        const { object, mesh } = this
        const colors = mesh.instanceColor.array
        const { items: soft } = this.clouds
        soft.length = 0
        let count = 0, solid = 0
        for(const item of this.items)
        {
            const { settings } = item
            item.age += delta
            const k = item.age / item.life
            if(k >= 1)
                continue
            const drag = Math.max(0, 1 - settings.drag * delta)
            item.vx *= drag
            item.vz *= drag
            item.vy = item.vy * drag + settings.gravity * delta
            item.x += item.vx * delta
            item.y += item.vy * delta
            item.z += item.vz * delta

            this.items[count++] = item
            if(settings.soft)
            {
                soft.push(item)
                continue
            }
            object.position.set(item.x, item.y, item.z)
            settings.gravity > 2 ? object.rotation.set(0, item.spin + item.age * 5, Math.sin(item.spin * 9) * 0.35) : object.rotation.set(item.spin + item.age * 3, item.spin * 2, item.age * 2)
            object.scale.setScalar(item.size * (settings.grows ? Math.sin(Math.PI * Math.min(1, 0.18 + k * 0.82)) : Math.min(1, k * 8) * (1 - k * k)))
            if(settings.gravity > 2)
                object.scale.y *= 1.7
            object.updateMatrix()
            object.matrix.toArray(mesh.instanceMatrix.array, solid * 16)
            for(let c = 0; c < 3; c++)
                colors[solid * 3 + c] = settings.from[c] + (settings.to[c] - settings.from[c]) * k
            solid++
        }
        const hadAny = mesh.visible
        this.items.length = count
        mesh.visible = solid > 0
        mesh.count = Math.max(1, solid)
        this.drawClouds()
        if(solid || hadAny)
        {
            mesh.instanceMatrix.needsUpdate = true
            mesh.instanceColor.needsUpdate = true
        }
    }
}
