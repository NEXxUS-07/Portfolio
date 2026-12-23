import * as THREE from 'three/webgpu'
import { Game } from './Game.js'
import MeshGridMaterial, { MeshGridMaterialLine } from './Materials/MeshGridMaterial.js'
import { color, Fn, mix, sin, smoothstep as smoothstepNode, texture, uniform, vec2, vec3 } from 'three/tsl'
import { clamp, lerp, smoothstep } from './utilities/maths.js'

export class Terrain
{
    constructor()
    {
        this.game = Game.getInstance()

        // World square. Bruno's island is the 192 x 192 part around 0, 0.
        this.size = 384
        this.center = { x: 96, z: 0 }
        this.rows = 257
        this.maxHeight = 6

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
            const hill = source[i] / 10000
            this.heights[i] = hill - source[count + i] / 10000 * 1.5
            hills[i] = THREE.DataUtils.toHalfFloat(hill)
        }

        this.heightTexture = new THREE.DataTexture(hills, this.rows, this.rows, THREE.RedFormat, THREE.HalfFloatType)
        this.heightTexture.minFilter = THREE.LinearFilter
        this.heightTexture.magFilter = THREE.LinearFilter
        this.heightTexture.needsUpdate = true
    }

    getHeight(x, z)
    {
        const cell = this.size / (this.rows - 1)
        const u = clamp((x - this.center.x + this.size / 2) / cell, 0, this.rows - 1.001)
        const v = clamp((z - this.center.z + this.size / 2) / cell, 0, this.rows - 1.001)
        const i = Math.floor(u), j = Math.floor(v)
        const at = (a, b) => this.heights[b * this.rows + a]
        return lerp(lerp(at(i, j), at(i + 1, j), u - i), lerp(at(i, j + 1), at(i + 1, j + 1), u - i), v - j)
    }

    // 0 to 1. Same edges as biomeNode
    getBiome(x, z)
    {
        const east = smoothstep(x, 92, 106)
        const south = smoothstep(z, -8, 8)
        return { desert: east * south, winter: east * (1 - south) }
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

        this.terrainNode = Fn(([position]) =>
        {
            const textureUv = worldPositionToUvNode(position)
            const data = texture(this.game.resources.terrainTexture, textureUv)

            // Wheel tracks
            const groundDataColor = texture(
                this.game.tracks.renderTarget.texture,
                position.sub(- this.game.tracks.halfSize).sub(this.tracksDelta).div(this.game.tracks.size)
            )
            data.g.mulAssign(groundDataColor.r.oneMinus())

            return data
        })
        
        this.heightNode = Fn(([position]) =>
        {
            const cells = position.sub(vec2(this.center.x, this.center.z)).div(this.size).add(0.5).mul(this.rows - 1)
            return texture(this.heightTexture, cells.add(0.5).div(this.rows)).level(0).r
        })

        this.normalNode = Fn(([position]) =>
        {
            const shift = 1.5
            const x = this.heightNode(position.sub(vec2(shift, 0))).sub(this.heightNode(position.add(vec2(shift, 0))))
            const z = this.heightNode(position.sub(vec2(0, shift))).sub(this.heightNode(position.add(vec2(0, shift))))
            return vec3(x, shift * 2, z).normalize()
        })

        // x: desert, y: winter
        this.biomeNode = Fn(([position]) =>
        {
            const wobble = texture(this.game.noises.perlin, position.mul(0.03)).r.sub(0.5).mul(6)
            const east = smoothstepNode(92, 106, position.x.add(wobble))
            const south = smoothstepNode(-8, 8, position.y.add(wobble))
            return vec2(east.mul(south), east.mul(south.oneMinus()))
        })

        this.desertColorUniform = uniform(color('#e0734a'))
        this.desertRippleUniform = uniform(color('#ffa65c'))
        this.desertGrassUniform = uniform(color('#a8a02c'))
        this.winterColorUniform = uniform(color('#9fc4f5'))

        this.colorNode = Fn(([terrainData, position]) =>
        {
            // Dirt and water
            const baseColor = texture(this.gradientTexture, vec2(0, terrainData.b.oneMinus())).toVar()

            // Desert and winter ground, fading out in the water
            const biome = this.biomeNode(position)
            const dry = terrainData.b.mul(5).oneMinus().clamp(0, 1)
            const warp = texture(this.game.noises.perlin, position.mul(0.02)).r.mul(24)
            const ripple = sin(position.x.mul(0.8).add(position.y.mul(1.7)).add(warp)).smoothstep(0.3, 1).mul(0.4)
            const sand = mix(this.desertColorUniform, this.desertRippleUniform, ripple)
            baseColor.rgb.assign(mix(baseColor.rgb, sand, biome.x.mul(dry)))
            baseColor.rgb.assign(mix(baseColor.rgb, this.winterColorUniform, biome.y.mul(dry)))

            // Grass
            baseColor.rgb.assign(mix(baseColor.rgb, mix(this.grassColorUniform, this.desertGrassUniform, biome.x), terrainData.g))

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
        this.tracksDelta.value.set(
            this.game.tracks.focusPoint.x,
            this.game.tracks.focusPoint.y
        )
    }
}