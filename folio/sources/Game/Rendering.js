import * as THREE from 'three/webgpu'
import { pass, mrt, output, emissive, renderOutput, vec4, Fn, vec3, mix } from 'three/tsl'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import { Game } from './Game.js'
import { Menu } from './Menu.js'
import { Refresh } from './Refresh.js'
import { Shaders } from './Shaders.js'
import { cheapDOF } from './Passes/cheapDOF.js'
import { fxaa } from 'three/addons/tsl/display/FXAANode.js'
import { Inspector } from 'three/addons/inspector/Inspector.js'

// Deeper shadows and richer colours, around a middle grey
const CONTRAST = 1.12, SATURATION = 1.03
const grade = (node) => Fn(() =>
{
    const colour = node.toVar()
    const deep = colour.rgb.max(0).div(0.55).pow(CONTRAST).mul(0.55).toVar()
    const grey = deep.dot(vec3(0.3, 0.55, 0.15))
    return vec4(mix(vec3(grey), deep, SATURATION).max(0), colour.a)
})()

export class Rendering
{
    constructor()
    {
        this.game = Game.getInstance()

        if(this.game.debug.active)
        {
            this.debugPanel = this.game.debug.panel.addFolder({
                title: '📸 Rendering',
                expanded: false,
            })
        }
    }

    start()
    {
        this.setStats()

        this.game.ticker.events.on('tick', () =>
        {
            this.render()
        }, 998)

        this.game.viewport.events.on('change', () =>
        {
            this.resize()
        })

        this.game.quality.events.on('change', () =>
        {
            this.awake = 8
            this.refresh.reset()
        })
        this.setResolution()
    }

    async setRenderer()
    {
        this.renderer = new THREE.WebGPURenderer({
            canvas: this.game.canvasElement,
            powerPreference: 'high-performance',
            forceWebGL: this.game.quality.isWebGL,
            antialias: false
        })
        this.renderer.setSize(this.game.viewport.width, this.game.viewport.height)
        this.renderer.setPixelRatio(this.game.viewport.pixelRatio)
        this.renderer.sortObjects = false

        this.renderer.domElement.classList.add('experience')
        this.renderer.shadowMap.enabled = true
        // this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
        this.renderer.setOpaqueSort((a, b) =>
        {
            return a.renderOrder - b.renderOrder
        })
        this.renderer.setTransparentSort((a, b) =>
        {
            return a.renderOrder - b.renderOrder
        })

        if(location.hash.match(/inspector/i))
        {
            this.renderer.inspector = new Inspector()
        }

        // Make the renderer control the ticker
        this.renderer.setAnimationLoop((elapsedTime) =>
        {
            // Half built: nothing moves yet, only the loading ring is drawn
            if(this.game.isBuilding)
                this.render()
            else if(!this.isTooSoon(elapsedTime) && !this.isResting())
                this.game.ticker.update(elapsedTime)
        })

        return this.renderer
            .init()
            .then(() =>
            {
                this.setUploads()
                this.refresh = new Refresh(this.renderer)
                this.shaders = new Shaders(this.renderer)
            })
    }

    // The values of an object are sent in up to ten small pieces. Sending the stretch between the first and the last at once is faster
    setUploads()
    {
        const { backend } = this.renderer
        const updateBinding = backend.updateBinding.bind(backend)
        const stretch = { start: 0, count: 0 }
        backend.updateBinding = (binding) =>
        {
            const ranges = binding.updateRanges
            if(ranges?.length > 1)
            {
                const last = ranges[ranges.length - 1]
                stretch.start = ranges[0].start
                stretch.count = last.start + last.count - stretch.start
                ranges.length = 0
                ranges.push(stretch)        // Three.js clears it afterwards
            }
            updateBinding(binding)
        }
    }

    // An even rhythm, slower than the screen, when the device can't follow it
    isTooSoon(time)
    {
        const { quality } = this.game
        quality.watch((time - (this.lastTime ?? time)) / 1000)
        this.lastTime = time
        const { rhythm } = quality
        if(!rhythm || this.isResized)
        {
            this.lastDrawn = time
            return false
        }
        if(time - (this.lastDrawn ?? 0) < rhythm * 1000 - Math.min(quality.period ?? 0.016, 0.016) * 500)
            return true
        this.lastDrawn = time
        return false
    }

    // Behind an open menu, phones keep the last picture: nothing is drawn or calculated until it closes.
    // Drawing only some of the images made the picture flicker
    isResting()
    {
        const { menu, reveal, quality } = this.game
        const isResting = quality.isMobile && reveal?.step === 2 && menu?.state === Menu.OPEN
        if(!isResting || this.isResized)
            this.awake = 8
        return isResting && -- this.awake < 0
    }

    setPostprocessing()
    {
        this.postProcessing = new THREE.RenderPipeline(this.renderer)

        const scenePass = pass(this.game.scene, this.game.view.camera, { samples: this.game.quality.samples })
        const scenePassColor = scenePass.getTextureNode('output')

        this.bloomPass = bloom(scenePassColor)
        this.bloomPass._nMips = this.game.quality.level === 0 ? 5 : 2
        // The glow is soft: every second image is enough on phones
        if(this.game.quality.level === 1)
        {
            const updateBefore = this.bloomPass.updateBefore.bind(this.bloomPass)
            let isSkipped = true
            this.bloomPass.updateBefore = (frame) =>
            {
                isSkipped = !isSkipped
                if(!isSkipped)
                    return updateBefore(frame)
            }
        }
        this.bloomPass.threshold.value = 1
        this.bloomPass.strength.value = 0.25
        this.bloomPass.smoothWidth.value = 1

        // High: soft top and bottom, like a small model seen through a camera
        this.focusPass = cheapDOF(renderOutput(scenePass))
        this.focus = this.focusPass.amount.value

        // Low: edges smoothed by one cheap pass
        const outputs = [
            () =>
            {
                const node = grade(scenePassColor.add(this.bloomPass))
                // The small pixels of phones don't need it
                return this.game.quality.isMobile ? node : fxaa(renderOutput(node, this.renderer.toneMapping, this.renderer.outputColorSpace))
            },
            () => grade(this.focusPass.add(this.bloomPass))
        ]
        const nodes = []
        const update = () =>
        {
            const tier = this.game.quality.settings.focus ? 1 : 0
            const node = nodes[tier] ??= outputs[tier]()
            if(node === this.postProcessing.outputNode)
                return
            this.postProcessing.outputNode = node
            this.postProcessing.outputColorTransform = tier === 1 || this.game.quality.isMobile
            this.postProcessing.needsUpdate = true
        }
        update()
        this.game.quality.events.on('tier', update)

        // Debug
        if(this.game.debug.active)
        {
            const bloomPanel = this.debugPanel.addFolder({
                title: 'bloom',
                expanded: false,
            })

            bloomPanel.addBinding(this.bloomPass.threshold, 'value', { label: 'threshold', min: 0, max: 2, step: 0.01 })
            bloomPanel.addBinding(this.bloomPass.strength, 'value', { label: 'strength', min: 0, max: 3, step: 0.01 })
            bloomPanel.addBinding(this.bloomPass.radius, 'value', { label: 'radius', min: 0, max: 1, step: 0.01 })
            bloomPanel.addBinding(this.bloomPass.smoothWidth, 'value', { label: 'smoothWidth', min: 0, max: 1, step: 0.01 })
        }
    }

    setStats()
    {
        if(!location.hash.match(/stats/i))
            return
            
        this.stats = {}
        this.stats.feed = {}
        this.stats.update = () =>
        {
            this.stats.feed.drawCalls = this.renderer.info.render.drawCalls.toLocaleString()
            this.stats.feed.triangles = this.renderer.info.render.triangles.toLocaleString()
            this.stats.feed.geometries = this.renderer.info.memory.geometries.toLocaleString()
            this.stats.feed.textures = this.renderer.info.memory.textures.toLocaleString()
        }

        this.stats.update()

        // Debug
        if(this.game.debug.active)
        {
             const debugPanel = this.debugPanel.addFolder({
                title: 'Stats',
                expanded: true,
            })

            for(const feedName in this.stats.feed)
            {
                debugPanel.addBinding(this.stats.feed, feedName, { readonly: true })
            }
        }
    }

    // Real time between frames decides how much the graphics may cost
    setResolution()
    {
        // Before the drawing: a canvas that changes size is empty until the next one
        let last = performance.now()
        this.game.ticker.events.on('tick', () =>
        {
            const now = performance.now()
            const delta = (now - last) / 1000
            last = now
            const { filters } = this.game.inputs
            if(!document.hidden && !this.game.ticker.isFrozen && this.game.reveal?.step === 2 && !filters.has('menu') && !filters.has('modal'))
                this.game.quality.follow(delta)
        }, 0)
        this.game.ticker.events.on('tick', () => { this.game.quality.setWork(performance.now() - last) }, 999)
    }

    resize()
    {
        this.renderer.setSize(this.game.viewport.width, this.game.viewport.height)
        this.renderer.setPixelRatio(this.game.viewport.pixelRatio)
        this.isResized = true
        this.refresh?.reset()
    }

    async render()
    {
        this.isResized = false

        // Behind the bike the road ahead stays sharp
        const { amount } = this.focusPass
        amount.value += ((this.game.view.chase.active ? 0 : this.focus) - amount.value) * (1 - Math.exp(- this.game.ticker.delta * 6.3))

        // this.renderer.render(this.game.scene, this.game.view.camera)
        const { batches, warmup } = this.game
        if(warmup?.isLoading)
        {
            warmup.drawLoading()
            return
        }
        if(batches)
            batches.isListed = true
        this.postProcessing.render()
        if(batches)
            batches.isListed = false

        if(this.stats)
            this.stats.update()

        if(this.game.monitoring?.stats)
        {
            this.game.rendering.renderer.resolveTimestampsAsync(THREE.TimestampQuery.RENDER)
            this.game.monitoring.stats.update()
        }
    }
}