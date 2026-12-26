import * as THREE from 'three/webgpu'
import gsap from 'gsap'
import { Game } from './Game.js'
import { Inputs } from './Inputs/Inputs.js'
import { clamp, lerp } from './utilities/maths.js'
import { Showroom } from './Showroom.js'

// Colour matrices, rows of [ r, g, b, plus ]. The same one is used on the screen and in the saved picture
const FILTERS = {
    None: null,
    Warm: [ [ 1.12, 0.06, 0, 0.02 ], [ 0.02, 1.02, 0, 0.01 ], [ 0, 0, 0.82, 0 ] ],
    Cold: [ [ 0.86, 0, 0.04, 0 ], [ 0, 1, 0.04, 0 ], [ 0, 0.04, 1.14, 0.03 ] ],
    Vivid: [ [ 1.42, - 0.3, - 0.06, - 0.02 ], [ - 0.12, 1.22, - 0.06, - 0.02 ], [ - 0.12, - 0.3, 1.48, - 0.02 ] ],
    Film: [ [ 0.86, 0.12, 0.04, 0.06 ], [ 0.06, 0.84, 0.06, 0.04 ], [ 0.06, 0.14, 0.68, 0.08 ] ],
    Mono: [ [ 0.32, 0.62, 0.12, 0 ], [ 0.32, 0.62, 0.12, 0 ], [ 0.32, 0.62, 0.12, 0 ] ]
}
const TIMES = { Now: null, Day: 0.07, Sunset: 0.24, Night: 0.45 }

/**
 * Camera turning around the bike, for the garage and the photos.
 * Photos freeze the world, so a jump can be seen from every side.
 */
export class Studio
{
    constructor()
    {
        this.game = Game.getInstance()
        this.mode = null            // 'garage', 'offroad' (choice of a car) or 'photo'
        this.progress = 0
        this.theta = 0
        this.phi = 1.3
        this.radius = 6
        this.eased = { theta: 0, phi: 1.3, radius: 6 }
        this.lift = 0
        this.filter = 'None'
        this.time = 'Now'
        this.target = new THREE.Vector3()
        this.offset = new THREE.Vector3()
        this.dummy = new THREE.PerspectiveCamera()

        this.element = this.game.domElement.querySelector('.js-studio')
        this.stage = this.element.querySelector('.js-studio-stage')
        this.result = this.element.querySelector('.js-photo-result')
        this.image = this.result.querySelector('img')
        this.matrix = this.element.querySelector('feColorMatrix')

        this.showroom = new Showroom()
        this.setInputs()
        this.setStage()
        this.setPhoto()
        this.capture = 0
        this.game.ticker.events.on('tick', () =>
        {
            if(this.capture && -- this.capture === 0)
                this.save()
        }, 999)
    }

    setInputs()
    {
        const { inputs, menu } = this.game
        inputs.addActions([
            { name: 'garage', categories: [ 'wandering' ], keys: [ 'Keyboard.KeyG' ] },
            { name: 'photo', categories: [ 'wandering', 'racing' ], keys: [ 'Keyboard.KeyP' ] },
            { name: 'studioClose', categories: [ 'studio' ], keys: [ 'Keyboard.Escape', 'Gamepad.cross', 'Gamepad.circle' ] }
        ])
        inputs.events.on('garage', (action) => { if(action.active) this.open('garage') })
        inputs.events.on('photo', (action) => { if(action.active) this.open('photo') })
        // One frame later, or the same key would open the menu
        inputs.events.on('studioClose', (action) => { if(action.active) this.game.ticker.wait(1, () => { this.close() }) })

        for(const button of this.game.domElement.parentElement.querySelectorAll('[data-studio]'))
        {
            button.addEventListener('click', () => { this.open(button.dataset.studio) })
            button.addEventListener('keydown', (event) => { if(button.closest('.minimap')) event.preventDefault() })
        }
        for(const button of this.element.querySelectorAll('.js-studio-close'))
            button.addEventListener('click', () => { this.close() })
        menu.events.on('open', () => { this.close(false) })
    }

    // Drag to turn, two fingers or the wheel to come closer
    setStage()
    {
        const pointers = new Map()
        let distance = 0
        const spread = () =>
        {
            const [ a, b ] = [ ...pointers.values() ]
            return Math.hypot(a.x - b.x, a.y - b.y)
        }
        this.stage.addEventListener('pointerdown', (event) =>
        {
            this.stage.setPointerCapture?.(event.pointerId)
            pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
            this.isTouched = this.mode !== 'offroad'
            this.swipe = this.drag = 0
            this.since = performance.now()
            if(pointers.size === 2)
                distance = spread()
        })
        this.stage.addEventListener('pointermove', (event) =>
        {
            const pointer = pointers.get(event.pointerId)
            if(!pointer)
                return
            const x = event.clientX - pointer.x, y = event.clientY - pointer.y
            pointer.x = event.clientX
            pointer.y = event.clientY
            if(pointers.size === 1 && this.mode === 'offroad')
            {
                // One car at a time: a swipe brings the next
                this.swipe += x
                this.drag = this.swipe * 5 / Math.max(300, innerWidth)
                this.phi = clamp(this.phi - y * 0.003, 0.9, 1.5)
            }
            else if(pointers.size === 1)
            {
                this.theta -= x * 0.0065
                this.phi = clamp(this.phi - y * 0.0045, 0.25, 1.62)
            }
            else if(pointers.size === 2)
            {
                const next = spread()
                this.radius = clamp(this.radius * distance / Math.max(1, next), 3.2, 16)
                distance = next
                this.lift = clamp(this.lift + y * 0.004, - 1, 2.5)
            }
        })
        for(const type of [ 'pointerup', 'pointercancel', 'lostpointercapture' ])
            this.stage.addEventListener(type, (event) =>
            {
                if(!pointers.delete(event.pointerId) || this.mode !== 'offroad')
                    return
                const { swipe } = this, isFast = performance.now() - this.since < 280
                this.swipe = this.drag = 0
                if(type === 'pointerup' && Math.abs(swipe) > (isFast ? 28 : Math.min(110, innerWidth * 0.18)))
                    this.onSwipe?.(swipe < 0 ? 1 : - 1)
            })
        this.stage.addEventListener('wheel', (event) =>
        {
            event.preventDefault()
            this.radius = clamp(this.radius * (1 + clamp(event.deltaY, - 100, 100) * 0.0015), 3.2, 16)
        }, { passive: false })
    }

    setPhoto()
    {
        const make = (selector, names, choose) =>
        {
            const parent = this.element.querySelector(selector)
            const buttons = names.map((name) =>
            {
                const button = document.createElement('button')
                button.textContent = name
                button.addEventListener('click', () => { choose(name); show(name) })
                parent.append(button)
                return button
            })
            const show = (name) =>
            {
                for(const button of buttons)
                {
                    button.classList.toggle('is-active', button.textContent === name)
                    button.setAttribute('aria-pressed', button.textContent === name)
                }
            }
            show(names[0])
            return (name) => { choose(name); show(name) }
        }
        this.setFilter = make('.js-photo-filters', Object.keys(FILTERS), (name) =>
        {
            this.filter = name
            const rows = FILTERS[name]
            if(rows)
                this.matrix.setAttribute('values', rows.map(([ r, g, b, plus ]) => `${r} ${g} ${b} 0 ${plus}`).join(' ') + ' 0 0 0 1 0')
            this.game.canvasElement.style.filter = rows ? 'url(#photo-filter)' : ''
        })
        this.setTime = make('.js-photo-times', Object.keys(TIMES), (name) =>
        {
            this.time = name
            this.light(TIMES[name])
        })

        this.element.querySelector('.js-photo-take').addEventListener('click', () => { this.take() })
        this.element.querySelector('.js-photo-again').addEventListener('click', () => { this.hideResult() })
        this.element.querySelector('.js-photo-save').addEventListener('click', () =>
        {
            const link = document.createElement('a')
            link.href = this.url
            link.download = 'NEXXUS29.jpg'
            link.click()
        })
        this.share = this.element.querySelector('.js-photo-share')
        this.share.addEventListener('click', () =>
        {
            navigator.share({ files: [ this.file ], title: 'NEXXUS29', url: 'https://nexxus-expedition.vercel.app' }).catch(() => {})
        })
    }

    get isRoom()
    {
        return this.mode === 'garage' || this.mode === 'offroad'
    }

    // Sun and sky of an hour, or the real ones again
    light(progress)
    {
        const { dayCycles, fog, lighting } = this.game
        if(progress === null)
            dayCycles.override.end(0)
        else
            dayCycles.override.start({ progress }, 0)
        dayCycles.update()
        lighting.update()
        fog.update()
    }

    open(mode)
    {
        const { menu, inputs, reveal, view, physicalVehicle: vehicle, ticker } = this.game
        if(this.mode === mode || reveal.step !== 2 || view.cinematic.active)
            return
        const isBusy = view.chase.isRacing || !!this.game.world.arena?.mode
        if(mode !== 'photo' && isBusy)
        {
            menu.close()
            this.game.notifications.show('<div class="top"><div class="title">Finish the game first</div></div><div class="bottom"><div class="description">The garage opens after it</div></div>', '', 2.5, null, 'garage')
            return
        }
        if(this.mode)
            this.close()
        menu.close()

        this.filters = [ ...inputs.filters ]
        inputs.filters.clear()
        inputs.filters.add('studio')
        this.game.stick.release()
        this.game.stick.setHeld(null, false)
        for(const action of inputs.actions.values())
        {
            if(action.active && action.categories.includes('wandering'))
            {
                action.active = false
                action.value = 0
                action.activeKeys.clear()
                inputs.events.trigger(action.name, [ action ])
            }
        }

        // Three quarters from the front
        this.mode = mode
        this.isTouched = mode === 'photo'
        this.swipe = this.drag = 0
        const front = Math.atan2(vehicle.forward.x, vehicle.forward.z)
        if(mode !== 'photo')
            this.light(TIMES.Day)
        // On the side of the sun
        const side = Math.sin(this.game.lighting.spherical.theta - front) < 0 ? - 1 : 1
        this.theta = front + side * (mode !== 'photo' ? 0.75 : 0.95)
        this.swing = 0
        this.phi = mode !== 'photo' ? 1.32 : 1.38
        this.radius = mode === 'offroad' ? innerHeight < 480 ? 7 : 6.2 : mode !== 'photo' ? 5.6 : 6.4
        // Above the bar with the buttons, which takes a third of a phone
        this.lift = mode === 'offroad' ? innerHeight < 480 ? - 0.62 : - 0.12 : 0
        Object.assign(this.eased, { theta: this.theta, phi: this.phi, radius: this.radius })
        view.speedLines.mesh.visible = false
        for(const item of this.game.interactivePoints.items)
            item.group.visible = false
        if(mode !== 'photo')
        {
            if(mode === 'garage')
            {
                this.game.garage.update()
                this.game.garage.showTab('upgrades')
            }
            this.showroom.enter()
        }
        else
        {
            ticker.isFrozen = true
            gsap.globalTimeline.pause()
        }
        this.element.dataset.mode = mode
        this.element.classList.add('is-visible')
        this.from = this.progress
        this.start = performance.now()
    }

    close(isBack = true)
    {
        if(!this.mode)
            return
        const { inputs, view, ticker } = this.game
        this.hideResult()
        if(this.mode === 'photo')
        {
            ticker.isFrozen = false
            gsap.globalTimeline.resume()
            this.setFilter('None')
            this.setTime('Now')
        }
        else
        {
            this.showroom.leave()
            this.light(null)
        }
        this.mode = null
        this.from = this.progress
        this.start = performance.now()
        view.speedLines.mesh.visible = true
        for(const item of this.game.interactivePoints.items)
            item.group.visible = true
        this.element.classList.remove('is-visible')
        if(isBack)
        {
            inputs.filters.clear()
            for(const filter of this.filters)
                inputs.filters.add(filter)
        }
    }

    // Called by View, once its own camera is placed
    apply(camera)
    {
        if(!this.mode && this.progress === 0)
            return
        const { view, terrain, water, player, ticker } = this.game
        const { chase } = view
        const k = chase.reduced ? 1 : clamp((performance.now() - this.start) / 700, 0, 1)
        this.progress = lerp(this.from, this.mode ? 1 : 0, k * k * (3 - 2 * k))
        // Noon leaves the sides of the bike in the shade
        if(this.mode)
            this.lamp = this.isRoom ? 1 : 0.4
        this.game.materials.bikeLamp.value = this.progress * this.lamp
        if(this.progress === 0)
            return

        if(this.isRoom && !this.isTouched && !chase.reduced)
        {
            // The car turns to show every side, the bike goes from side to side, in the light
            const before = Math.sin(this.swing)
            this.swing += ticker.delta * 0.35
            this.theta += this.mode === 'offroad' ? ticker.delta * 0.16 : (Math.sin(this.swing) - before) * 0.7
        }
        const ease = 1 - Math.exp(- ticker.delta * 14)
        for(const name in this.eased)
            this.eased[name] += (this[name] - this.eased[name]) * ease

        // The panel hides a part of the screen: the bike goes in the middle of the rest
        const { theta, phi } = this.eased
        const isPortrait = camera.aspect < 1
        const radius = this.eased.radius * (isPortrait ? 1.5 : 1)
        const aside = this.mode === 'garage' ? radius * (isPortrait ? 0.16 : 0.2) : 0
        this.target.copy(this.showroom.isOn ? this.showroom.position : player.position)
        this.target.y += (this.showroom.isOn ? 0.2 : 0.35) + this.lift
        this.offset.setFromSphericalCoords(radius, phi, theta)
        const { showroom } = this
        const room = showroom.isOn ? 1 : chase.getRoom(this.target, this.offset, radius)
        if(isPortrait)
            this.target.y -= aside
        else
        {
            this.target.x += Math.cos(theta) * aside * room
            this.target.z -= Math.sin(theta) * aside * room
        }

        const { dummy } = this
        dummy.position.copy(this.target).addScaledVector(this.offset, room)
        dummy.position.y = showroom.isOn ? Math.max(dummy.position.y, showroom.position.y - 0.7) : Math.max(dummy.position.y, Math.max(terrain.getHeight(dummy.position.x, dummy.position.z), water?.surfaceElevation ?? 0) + 0.25)
        dummy.lookAt(this.target)
        camera.position.lerp(dummy.position, this.progress)
        camera.quaternion.slerp(dummy.quaternion, this.progress)
        for(const item of [ camera, view.camera ])
        {
            item.fov = lerp(item === camera ? camera.fov : view.camera.fov, 42, this.progress)
            item.updateProjectionMatrix()
        }

        // What is drawn around the view follows
        chase.theta = theta
        chase.amount = Math.max(chase.amount, this.progress)
    }

    // The frozen world still has to follow the camera
    follow()
    {
        const { lighting, world } = this.game
        lighting.update()
        world.grass.update()
        world.foliage?.update()
        world.floor.update()
    }

    // Sharper than on the screen, for one image. The scene is drawn once per frame: the big one comes with the next frames
    take()
    {
        if(this.capture)
            return
        const { rendering, viewport } = this.game
        rendering.renderer.setPixelRatio(clamp(2200 / Math.max(viewport.width, viewport.height), rendering.renderer.getPixelRatio(), 4))
        rendering.isResized = true
        rendering.postProcessing.render()
        this.capture = 2
    }

    // Right after the drawing, the canvas is empty later on
    save()
    {
        const { rendering, viewport, canvasElement, missions } = this.game
        const { renderer } = rendering

        const canvas = document.createElement('canvas')
        canvas.width = canvasElement.width
        canvas.height = canvasElement.height
        const context = canvas.getContext('2d', { willReadFrequently: true })
        context.drawImage(canvasElement, 0, 0)
        renderer.setPixelRatio(viewport.pixelRatio)
        rendering.postProcessing.render()

        const { width, height } = canvas
        const rows = FILTERS[this.filter]
        if(rows)
        {
            const picture = context.getImageData(0, 0, width, height)
            const { data } = picture
            const [ [ a, b, c, p ], [ d, e, f, q ], [ g, h, i, s ] ] = rows
            for(let at = 0; at < data.length; at += 4)
            {
                const red = data[at], green = data[at + 1], blue = data[at + 2]
                data[at] = a * red + b * green + c * blue + p * 255
                data[at + 1] = d * red + e * green + f * blue + q * 255
                data[at + 2] = g * red + h * green + i * blue + s * 255
            }
            context.putImageData(picture, 0, 0)
        }

        // Signature
        const unit = Math.min(width, height) / 100
        context.textBaseline = 'alphabetic'
        context.shadowColor = '#1d1721'
        context.shadowBlur = unit
        context.fillStyle = '#ffffff'
        context.font = `700 ${unit * 6}px "Amatic SC", sans-serif`
        context.fillText('NEXXUS29', unit * 3, height - unit * 6)
        context.font = `700 ${unit * 2.4}px Nunito, sans-serif`
        context.fillText('nexxus-expedition.vercel.app', unit * 3, height - unit * 3)

        canvas.toBlob((blob) =>
        {
            if(!blob || this.mode !== 'photo')
                return
            this.file = new File([ blob ], 'NEXXUS29.jpg', { type: 'image/jpeg' })
            this.url = URL.createObjectURL(blob)
            this.image.src = this.url
            this.share.hidden = this.game.inputs.mode !== Inputs.MODE_TOUCH && !matchMedia('(pointer: coarse)').matches || !navigator.canShare?.({ files: [ this.file ] })
            this.result.classList.add('is-visible')
            this.element.classList.add('has-result')
            this.game.audio.groups.get('click')?.play(true)
            missions.report('photo')
        }, 'image/jpeg', 0.92)
    }

    hideResult()
    {
        this.result.classList.remove('is-visible')
        this.element.classList.remove('has-result')
        if(this.url)
            URL.revokeObjectURL(this.url)
        this.url = null
    }
}
