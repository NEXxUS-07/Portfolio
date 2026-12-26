import { Rescue } from './Rescue.js'
import { Resume } from './Resume.js'
import * as THREE from 'three/webgpu'
import { pass, mrt, output, emissive, renderOutput, vec4, Fn, vec3, mix, select } from 'three/tsl'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import { Game } from './Game.js'
import { Menu } from './Menu.js'
import { Refresh } from './Refresh.js'
import { Shaders } from './Shaders.js'
import { cheapDOF } from './Passes/cheapDOF.js'
import { smoothEdges } from './Passes/smoothEdges.js'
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

// A pixel without a number stays one dark pixel. The glow would carry it over the whole picture
const whole = (node) => Fn(() =>
{
    const colour = node.toVar(), sum = colour.r.add(colour.g).add(colour.b).add(colour.a)
    return select(sum.greaterThanEqual(0).and(sum.lessThan(200000)), colour, vec4(0))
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
        this.setIdle()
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
                Rescue.watch(this.renderer, () => { Resume.keep() })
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
        const sent = new WeakMap()
        const { gl } = backend
        backend.updateBinding = (binding) =>
        {
            const ranges = binding.updateRanges
            // Long lists of places: only the ones in use, and only when something is different
            if(binding.isUniformBuffer && !binding.isUniformsGroup && binding.buffer instanceof Float32Array && binding.buffer.length > 256 && !ranges.length)
            {
                const { buffer } = binding
                const owner = this.game.culling?.owners.get(buffer)
                const count = owner ? Math.min(buffer.length, Math.max(1, owner.count) * 16) : buffer.length
                let last = sent.get(binding)
                if(!last || last.buffer !== buffer)
                {
                    // The first time everything is sent
                    sent.set(binding, { buffer, copy: buffer.slice(), count: buffer.length })
                    return updateBinding(binding)
                }
                const { copy } = last
                let i = last.count < count ? count : 0
                while(i < count && copy[i] === buffer[i])
                    i++
                if(i === count && last.count >= count)
                    return
                copy.set(count === buffer.length ? buffer : buffer.subarray(0, count))
                last.count = count
                if(gl && count < buffer.length)
                {
                    // A fresh piece of memory: the chip may still be reading the old one
                    gl.bindBuffer(gl.UNIFORM_BUFFER, backend.get(binding).bufferGPU)
                    gl.bufferData(gl.UNIFORM_BUFFER, buffer.byteLength, gl.DYNAMIC_DRAW)
                }
                stretch.start = 0
                stretch.count = count
                ranges.push(stretch)
            }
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

    // Phones left alone for a while draw half as often, until the next touch
    setIdle()
    {
        const { quality, ticker, viewport } = this.game
        if(!quality.isMobile)
            return
        let last = performance.now()
        const wake = () =>
        {
            last = performance.now()
            quality.isIdle = false
        }
        for(const type of [ 'touchstart', 'touchmove', 'pointerdown', 'keydown' ])
            addEventListener(type, wake, { passive: true, capture: true })
        viewport.events.on('change', wake)
        ticker.events.on('tick', () =>
        {
            const { physicalVehicle, plane, world, reveal, controls, view } = this.game
            const run = world?.trail?.run, isWaiting = run?.state === 'running' && Math.abs(this.game.player.accelerating) < 0.05
            const isBusy = reveal?.step !== 2 || physicalVehicle?.xzSpeed > 0.5 || plane?.isActive || world?.train?.on || controls?.isTilt || this.game.inputs.filters.has('racing') && !isWaiting || view?.cinematic?.progress > 0
            if(isBusy)
                last = performance.now()
            quality.isIdle = !isBusy && performance.now() - last > (run ? 6000 : 20000)
        }, 0)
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
            this.due = null
            return false
        }
        const early = Math.min(quality.period ?? 0.016, 0.016) * 500
        if(quality.isUneven)
        {
            // Counted from when the image was due, or 90 of 120 would come out as 120 or 60
            const due = this.due ?? time
            if(time < due - early)
                return true
            this.due = Math.max(due, time - rhythm * 1000) + rhythm * 1000
            this.lastDrawn = time
            return false
        }
        this.due = null
        if(time - (this.lastDrawn ?? 0) < rhythm * 1000 - early)
            return true
        this.lastDrawn = time
        return false
    }

    // Behind an open menu, phones keep the last picture: nothing is drawn or calculated until it closes.
    // Drawing only some of the images made the picture flicker
    isResting()
    {
        const { menu, reveal, quality, worlds, world } = this.game
        // Every device rests while a picture covers all of it: what is loaded behind it gets the whole machine
        const isResting = reveal?.step === 2 && (worlds?.isCovered || world?.trail?.travel.isOn || quality.isMobile && (menu?.state === Menu.OPEN || this.game.isPanelOpen))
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
        const pick = this.bloomPass.highPassFn
        this.bloomPass.highPassFn = ({ input, ...rest }) => pick({ input: whole(input), ...rest })
        // The glow is a dozen passes over the picture: on a device at its limit it is made for every second image. Phones have
        // their own rule for it below
        const glow = this.bloomPass.updateBefore.bind(this.bloomPass)
        let turn = 0
        this.bloomPass.updateBefore = (frame) => { if(this.game.quality.level === 1 || this.game.load.level < 2 || (turn = 1 - turn)) glow(frame) }
        this.bloomPass._nMips = this.game.quality.level === 0 ? 5 : 2
        // The glow is soft: every second image is enough on phones
        if(this.game.quality.level === 1)
        {
            const updateBefore = this.bloomPass.updateBefore.bind(this.bloomPass)
            this.bloomPass.updateBefore = (frame) =>
            {
                if(this.game.warmup?.isQuiet)
                    return
                // Not in the image that gets new shadows: every image takes the same time
                if(!this.game.lighting.isTurn)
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
                // Phones do it in this same pass
                if(this.game.quality.isMobile)
                {
                    this.edges = smoothEdges(scenePassColor)
                    return grade(this.edges.node.add(this.bloomPass))
                }
                const node = grade(scenePassColor.add(this.bloomPass))
                return fxaa(renderOutput(node, this.renderer.toneMapping, this.renderer.outputColorSpace))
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
            if(!document.hidden && !this.game.ticker.isFrozen && (this.game.reveal?.step === 2 || this.game.quality.show && this.game.reveal?.step >= 0 && this.game.warmup?.isReady) && !filters.has('menu') && !filters.has('modal'))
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
        // Given up last but one, when a phone is at its limit
        if(this.edges)
            this.edges.amount.value = this.game.load.level < 3 ? 1 : 0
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
        this.drawn = (this.drawn ?? 0) + 1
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