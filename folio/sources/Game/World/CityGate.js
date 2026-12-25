import * as THREE from 'three/webgpu'
import { attribute, bool, cameraPosition, color, Fn, float, mix, positionView, positionWorld, screenUV, texture, uv, vec2, vec3, vec4 } from 'three/tsl'
import { uniform } from '../utilities/uniform.js'
import { Game } from '../Game.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'

const LAND = { x: 196, z: - 92, width: 76, depth: 62 }
const NEAR = 75             // Metres before the coast where the city starts to load
const FAR = 130

/**
 * The code, buildings and lights of Tokyo are in a separate file, fetched while the rest is loading and built behind the loading screen.
 * On a slow network the ride starts without it, and it comes once the bike is near.
 */
export class CityGate
{
    constructor()
    {
        this.game = Game.getInstance()
        this.city = null
        this.loading = null

        this.wetness = uniform(0)
        this.setMaterials()
        this.setSamples()
        this.game.ticker.events.on('tick', () => { this.update() }, 10)
        this.code = import('./City.js')
        this.code.catch(() => {})
    }

    setMaterials()
    {
        const { fog, ticker } = this.game
        this.bike = { place: uniform(new THREE.Vector2()), depth: uniform(0), height: uniform(0), aspect: uniform(1), size: uniform(0) }

        // Walls between the camera and the bike open around it. 1 on the edge of the hole
        const open = Fn(([ canOpen ]) =>
        {
            const { place, depth, aspect, size } = this.bike
            const away = screenUV.sub(place).mul(vec2(aspect, 1)).length()
            const isBefore = canOpen.and(positionView.z.negate().lessThan(depth.sub(3)))
            isBefore.and(away.lessThan(size)).discard()
            return isBefore.select(away.sub(size).div(0.004).oneMinus().clamp(0, 1), float(0))
        })

        // Everything solid. "seed" is ( random, kind ): 0 to 1 is the share of lit windows, plus 1 for a building with shops below,
        // - 1 the wet streets, - 2 something that glows
        const seed = attribute('seed', 'vec2')
        const paint = attribute('color', 'vec3')
        const walls = new MeshDefaultMaterial({ colorNode: paint, hasLightBounce: false, hasWater: false })
        const base = walls.outputNode
        const { perlin } = this.game.noises
        walls.outputNode = Fn(() =>
        {
            const result = base.toVar()

            // The night is blue: the paint keeps its own colour
            const light = result.rgb.dot(vec3(0.2, 0.5, 0.3)).toVar()
            result.rgb.assign(mix(result.rgb, paint.mul(light.mul(2.6).add(0.1)), 0.72))

            // Windows
            const isShop = seed.y.greaterThan(1)
            const share = isShop.select(seed.y.sub(1), seed.y).toVar()
            // Three kinds: squares, long bands, and narrow ones
            const style = seed.x.mul(5.3).fract().toVar()
            const isBand = style.greaterThan(0.62), isNarrow = style.lessThan(0.28)
            const cell = uv().div(isBand.select(vec2(3.1, 2.3), isNarrow.select(vec2(1.05, 1.9), vec2(1.55, 1.9)))).toVar()
            const id = cell.floor().add(seed.x.mul(97).round())
            const random = id.dot(vec2(12.9898, 78.233)).sin().mul(43758.5453).fract().toVar()
            const inside = cell.fract().sub(0.5).abs().toVar()
            const isWindow = share.greaterThan(0.01).and(inside.x.lessThan(isBand.select(0.47, 0.34))).and(inside.y.lessThan(isBand.select(0.24, 0.3)))
            const pane = random.div(share.max(0.01)).toVar()
            const tint = pane.lessThan(0.62).select(color('#ffb765'), pane.lessThan(0.86).select(color('#fff0d2'), color('#7fd4ff')))
            const lit = tint.mul(pane.mul(0.5).add(0.45)).mul(inside.y.mul(- 0.9).add(1.1))
            result.rgb.assign(isWindow.select(random.lessThan(share).select(mix(lit, fog.color, fog.strength), result.rgb.mul(0.45)), result.rgb))

            // Shops: bright glass between dark posts, with things on the shelves
            const bay = uv().x.div(1.5).toVar()
            const goods = vec2(uv().x.mul(3).floor(), uv().y.mul(2.6).floor()).dot(vec2(41.3, 17.9)).sin().mul(9173.7).fract()
            const isGlass = isShop.and(uv().y.lessThan(2.9)).and(uv().y.greaterThan(0.75)).and(bay.fract().sub(0.5).abs().lessThan(0.45))
            const glass = mix(color('#ffc27a'), color('#ff8f5a'), seed.x).mul(goods.mul(0.75).add(0.55)).mul(1.15)
            result.rgb.assign(isGlass.select(mix(glass, fog.color, fog.strength), result.rgb))

            // Rain on the streets: the signs in the puddles
            const { xz } = positionWorld
            const view = cameraPosition.sub(positionWorld).normalize()
            const wet = texture(perlin, xz.mul(0.045)).r.smoothstep(this.wetness.mul(- 0.3).add(0.4), this.wetness.mul(- 0.35).add(0.75))
            const hue = texture(perlin, xz.mul(0.017).add(0.37)).r.toVar()
            const streak = texture(perlin, xz.mul(vec2(0.11, 0.09)).add(ticker.elapsedUniform.mul(0.004))).r
            const shine = mix(mix(color('#ff2a66'), color('#ff9a3c'), hue.smoothstep(0.35, 0.5)), color('#2fa8ff'), hue.smoothstep(0.52, 0.62))
            const mirror = view.y.oneMinus().clamp(0, 1).pow(1.6).mul(wet.mul(0.7).add(0.3)).mul(mix(streak.smoothstep(0.2, 0.8), float(0.75), this.wetness.mul(0.6)))
            const road = result.rgb.mul(wet.mul(- 0.25).add(1.15)).add(shine.mul(mirror).mul(this.wetness.mul(0.25).add(0.3)).mul(fog.strength.oneMinus()))
            result.rgb.assign(seed.y.lessThan(- 1.5).select(mix(paint, fog.color, fog.strength), seed.y.lessThan(- 0.5).select(road, result.rgb)))

            result.rgb.assign(mix(result.rgb, vec3(3, 0.35, 0.25), open(positionWorld.y.greaterThan(this.bike.height))))
            return result
        })()

        // Tubes, lines and signs. "beat" makes some of them flicker
        const beat = attribute('beat', 'float')
        const pulse = beat.lessThan(0.01).select(float(1), ticker.elapsedUniform.mul(beat.mul(3).add(1.5)).add(beat.mul(50)).sin().mul(0.3).add(0.75))
        const shine = (value) => Fn(() =>
        {
            open(bool(true))
            return vec4(mix(value.mul(pulse), fog.color, fog.strength), 1)
        })()
        const neon = new THREE.MeshBasicNodeMaterial()
        neon.outputNode = shine(attribute('color', 'vec3'))

        const empty = new THREE.DataTexture(new Uint8Array(4), 1, 1)
        empty.colorSpace = THREE.SRGBColorSpace
        empty.needsUpdate = true
        this.letters = texture(empty, uv())
        const signs = new THREE.MeshBasicNodeMaterial()
        signs.outputNode = Fn(() =>
        {
            this.letters.a.lessThan(0.4).discard()
            open(bool(true))
            return vec4(mix(this.letters.rgb.mul(1.25), fog.color, fog.strength), 1)
        })()

        // Rings to fly through: one colour each
        const rings = new THREE.MeshBasicNodeMaterial()
        const state = attribute('state', 'vec3')
        rings.outputNode = vec4(mix(state, fog.color, fog.strength), 1)

        this.materials = { walls, neon, signs, rings }
    }

    // Tiny hidden pieces with the same data as the real ones: drawn once by Warmup, never shown
    setSamples()
    {
        this.samples = new THREE.Group()
        const make = (names, material) =>
        {
            const geometry = new THREE.PlaneGeometry(0.01, 0.01)
            for(const [ name, size ] of names)
                geometry.setAttribute(name, new THREE.Float32BufferAttribute(new Float32Array(4 * size), size))
            const mesh = new THREE.Mesh(geometry, material)
            this.samples.add(mesh)
            return mesh
        }
        const { walls, neon, signs, rings } = this.materials
        const mesh = make([ [ 'color', 3 ], [ 'seed', 2 ] ], walls)
        mesh.castShadow = mesh.receiveShadow = true
        make([ [ 'color', 3 ], [ 'beat', 1 ] ], neon)
        make([], signs)
        const ring = new THREE.PlaneGeometry(0.01, 0.01)
        ring.setAttribute('state', new THREE.InstancedBufferAttribute(new Float32Array(8 * 3), 3))
        this.samples.add(new THREE.InstancedMesh(ring, rings, 8))
        this.samples.visible = false
        this.game.scene.add(this.samples)
    }

    // Metres to the coast
    getDistance({ x, z })
    {
        return Math.hypot(Math.max(0, Math.abs(x - LAND.x) - LAND.width), Math.max(0, Math.abs(z - LAND.z) - LAND.depth))
    }

    load()
    {
        const code = this.code ?? import('./City.js')
        this.code = null
        return this.loading ??= code
            .then(async ({ City }) =>
            {
                const city = new City(this)
                await city.build(this.game.reveal?.step === 2)
                this.city = city
                this.game.warmup.add(city.group)
            })
            .catch((error) =>
            {
                // No network: try again next time
                console.warn('City', error)
                this.loading = null
            })
    }

    // Behind the loading screen, but nobody waits long for it
    prepareAll()
    {
        return Promise.race([ this.load(), new Promise(resolve => setTimeout(resolve, 5000)) ])
    }

    // Before someone is moved there
    async prepare(position)
    {
        if(this.getDistance(position) < NEAR)
            await Promise.race([ this.load(), new Promise(resolve => setTimeout(resolve, 6000)) ])
    }

    // Height of what one can ride on, for the tricks and the animals
    getRoof(x, z)
    {
        return this.city?.getRoof(x, z) ?? - Infinity
    }

    update()
    {
        const { view } = this.game
        const distance = this.getDistance(view.place)
        if((distance < NEAR || this.game.plane?.isActive) && !this.loading && this.game.reveal.step === 2)
            this.load()
        if(!this.city)
            return
        this.city.group.visible = distance < FAR || !!this.game.plane?.isShown
        if(!this.city.group.visible)
            return

        // Shop windows light the rider
        if(!this.game.studio?.mode && !this.game.studio?.progress)
            this.game.materials.bikeLamp.value = Math.max(0, 1 - distance / 14) * 0.42
        this.updateBike()
        this.city.hide()
        this.city.update()
    }

    // Where the bike is on the screen, for the walls that open around it
    updateBike()
    {
        const { player, view, viewport } = this.game
        const { place, depth, aspect, size, height } = this.bike
        height.value = player.position.y - 0.75
        const point = this.point ??= new THREE.Vector3()
        point.copy(player.position).applyMatrix4(view.camera.matrixWorldInverse)
        depth.value = - point.z
        point.applyMatrix4(view.camera.projectionMatrix)
        place.value.set(point.x * 0.5 + 0.5, 0.5 - point.y * 0.5)
        aspect.value = viewport.width / viewport.height
        size.value = Math.min(0.62, 6 / Math.max(1, depth.value) / Math.tan(view.camera.fov * Math.PI / 360) / 2)
    }
}
