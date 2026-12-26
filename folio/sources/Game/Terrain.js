import * as THREE from 'three/webgpu'
import { Game } from './Game.js'
import MeshGridMaterial, { MeshGridMaterialLine } from './Materials/MeshGridMaterial.js'
import { color, Fn, mix, sin, smoothstep as smoothstepNode, texture, vec2, vec3 } from 'three/tsl'
import { uniform } from './utilities/uniform.js'
import { clamp, lerp, smoothstep } from './utilities/maths.js'

export class Terrain
{
    constructor()
    {
        this.game = Game.getInstance()

        // World square. The home island is the 192 x 192 part around 0, 0.
        this.size = 480
        this.center = { x: 120, z: 0 }
        this.rows = 321
        this.maxHeight = 6
        // All of the map, with the lands around the island. "near" is the part up to the Amazon
        this.whole = { size: 1830, near: 840, radius: 893 }

        if(this.game.debug.active)
        {
            this.debugPanel = this.game.debug.panel.addFolder({
                title: '🏔️ Terrain Data',
                expanded: false,
            })
        }

        this.setHeights()
        this.setGradient()
        this.setNodes()

        this.game.ticker.events.on('tick', () =>
        {
            this.update()
        }, 10)
    }

    setHeights()
    {
        const count = this.rows * this.rows
        const source = new Uint16Array(this.game.resources.terrainHeights)
        this.heights = new Float32Array(count)      // Ground, with the sea floor
        const hills = new Uint16Array(count)        // Hills only, for the shaders

        for(let i = 0; i < count; i++)
        {
            const hill = source[i] / 1000
            this.heights[i] = hill - source[count + i] / 1000 * 1.5
            hills[i] = THREE.DataUtils.toHalfFloat(hill)
        }

        this.heightTexture = new THREE.DataTexture(hills, this.rows, this.rows, THREE.RedFormat, THREE.HalfFloatType)
        this.heightTexture.minFilter = THREE.LinearFilter
        this.heightTexture.magFilter = THREE.LinearFilter
        this.heightTexture.needsUpdate = true
    }

    getHeight(x, z)
    {
        // Small worlds have their own flat ground
        const worlds = this.game?.worlds
        if(worlds?.current && !worlds.current.settings.isLand)
            return worlds.current.getHeight(x, z)
        const radius = this.getRadius(x, z)
        let height = this.getIslandHeight(x, z)
        if(worlds && radius > 215)
        {
            if(radius < 420)
                height = Math.max(height, worlds.getLand('amazon')?.getHeight(x, z) ?? height)
            if(radius > 392 && radius < 552)
                height = Math.max(height, worlds.getLand('safari')?.getHeight(x, z) ?? height)
            if(radius > 526)
                height = Math.max(height, worlds.getLand('redrock')?.getHeight(x, z) ?? height)
        }
        return height
    }

    // Metres from the middle of the map
    getRadius(x, z)
    {
        return Math.hypot(x - this.center.x, z - this.center.z)
    }

    getIslandHeight(x, z)
    {
        const cell = this.size / (this.rows - 1)
        const u = clamp((x - this.center.x + this.size / 2) / cell, 0, this.rows - 1.001)
        const v = clamp((z - this.center.z + this.size / 2) / cell, 0, this.rows - 1.001)
        const i = Math.floor(u), j = Math.floor(v)
        const at = (a, b) => this.heights[b * this.rows + a]
        const height = lerp(lerp(at(i, j), at(i + 1, j), u - i), lerp(at(i, j + 1), at(i + 1, j + 1), u - i), v - j)
        const outside = Math.max(Math.abs(x - this.center.x), Math.abs(z - this.center.z)) - this.size / 2
        return outside > 0 ? lerp(height, - 1.5, smoothstep(outside, 0, 4)) : height
    }

    // 0 to 1. Same edges as biomeNode
    getBiome(x, z)
    {
        const east = smoothstep(x, 92, 106) * smoothstep(this.getRadius(x, z), 262, 246), north = smoothstep(- z, 14, 28)
        return { desert: east * (1 - north), peak: east * north }
    }

    setGradient()
    {
        const height = 16

        const canvas = document.createElement('canvas')
        canvas.width = 1
        canvas.height = height

        this.gradientTexture = new THREE.Texture(canvas)
        this.gradientTexture.colorSpace = THREE.SRGBColorSpace

        const context = canvas.getContext('2d')

        this.colors = [
            { stop: 0.1, value: '#ffa94e' },
            { stop: 0.3, value: '#5bc2b9' },
            { stop: 0.9, value: '#13375f' },
        ]

        const update = () =>
        {
            const gradient = context.createLinearGradient(0, 0, 0, height)
            for(const color of this.colors)
                gradient.addColorStop(color.stop, color.value)

            context.fillStyle = gradient
            context.fillRect(0, 0, 1, height)
            this.gradientTexture.needsUpdate = true
        }

        update()

        // // Debug
        // canvas.style.position = 'fixed'
        // canvas.style.zIndex = 999
        // canvas.style.top = 0
        // canvas.style.left = 0
        // canvas.style.width = '128px'
        // canvas.style.height = `256px`
        // document.body.append(canvas)
        
        if(this.game.debug.active)
        {
            for(const color of this.colors)
            {
                this.debugPanel.addBinding(color, 'stop', { min: 0, max: 1, step: 0.001 }).on('change', update)
                this.debugPanel.addBinding(color, 'value', { view: 'color' }).on('change', update)
            }
        }
    }

    setNodes()
    {
        this.grassColorUniform = uniform(color('#b8b62e'))
        this.tracksDelta = uniform(vec2(0))

        const worldPositionToUvNode = Fn(([position]) =>
        {
            return position.sub(vec2(this.center.x, this.center.z)).div(this.size).add(0.5)
        })

        const outsideNode = (position) => { const away = position.sub(vec2(this.center.x, this.center.z)).abs(); return away.x.max(away.y).sub(this.size / 2).smoothstep(0, 4) }

        this.terrainNode = Fn(([position]) =>
        {
            const textureUv = worldPositionToUvNode(position)
            const data = texture(this.game.resources.terrainTexture, textureUv)

            // Beyond the square there is only sea
            const out = outsideNode(position)
            data.b.assign(data.b.max(out))
            data.g.mulAssign(out.oneMinus())

            // Wheel tracks
            const groundDataColor = texture(
                this.game.tracks.renderTarget.texture,
                position.sub(- this.game.tracks.halfSize).sub(this.tracksDelta).div(this.game.tracks.size)
            )
            data.g.mulAssign(groundDataColor.r.oneMinus())
            data.a.assign(groundDataColor.r)        // For the marks on bare ground, see World/Floor.js

            return data
        })
        
        this.heightNode = Fn(([position]) =>
        {
            const cells = position.sub(vec2(this.center.x, this.center.z)).div(this.size).add(0.5).mul(this.rows - 1)
            return mix(texture(this.heightTexture, cells.add(0.5).div(this.rows)).level(0).r, - 1.5, outsideNode(position))
        })

        this.normalNode = Fn(([position]) =>
        {
            const shift = 1.5
            const x = this.heightNode(position.sub(vec2(shift, 0))).sub(this.heightNode(position.add(vec2(shift, 0))))
            const z = this.heightNode(position.sub(vec2(0, shift))).sub(this.heightNode(position.add(vec2(0, shift))))
            return vec3(x, shift * 2, z).normalize()
        })

        // How much of the canyon and the peak
        this.biomeNode = Fn(([position]) =>
        {
            const wobble = texture(this.game.noises.perlin, position.mul(0.03)).r.sub(0.5).mul(6)
            return smoothstepNode(92, 106, position.x.add(wobble))
        })

        this.rippleUniform = uniform(color('#ffbf6b'))

        this.colorNode = Fn(([terrainData, position]) =>
        {
            // Dirt and water
            const baseColor = texture(this.gradientTexture, vec2(0, terrainData.b.oneMinus())).toVar()

            // Ripples in the sand of the canyon, on the same ground as everywhere
            const dry = terrainData.b.mul(5).oneMinus().clamp(0, 1)
            const warp = texture(this.game.noises.perlin, position.mul(0.02)).r.mul(24)
            const ripple = sin(position.x.mul(0.8).add(position.y.mul(1.7)).add(warp)).smoothstep(0.3, 1).mul(0.45)
            baseColor.rgb.assign(mix(baseColor.rgb, this.rippleUniform, ripple.mul(this.biomeNode(position)).mul(dry)))

            // Grass
            baseColor.rgb.assign(mix(baseColor.rgb, this.grassColorUniform, terrainData.g))

            return baseColor.rgb
        })

        if(this.game.debug.active)
        {
            this.game.debug.addThreeColorBinding(this.debugPanel, this.grassColorUniform.value, 'grassColor')
        }
    }
    
    update()
    {
        // Tracks delta
        // The tracks move their own centre, once drawn
    }
}