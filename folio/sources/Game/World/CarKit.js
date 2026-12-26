import { Beams } from './Lamps.js'
import * as THREE from 'three/webgpu'
import { positionLocal, uniform, vec4 } from 'three/tsl'
import { Howler } from 'howler'
import { Game } from '../Game.js'
import { clamp } from '../utilities/maths.js'
import { TowRope } from './TowRope.js'
import { Cockpit } from './Cockpit.js'

const LIGHTS = [ 'Lights off', 'Fog lights', 'High beam', 'Roof lights' ]
const CRANK = 1.15          // Seconds of the starter

/**
 * What every car has besides its wheels: the key, a handbrake, a horn, lamps, a radio, the view over the bonnet and a tow rope.
 * The lamps light the ground without a real light: see setLamps() in Ligthing.js
 */
export class CarKit
{
    constructor(trail)
    {
        this.game = Game.getInstance()
        this.trail = trail
        this.truck = trail.truck
        this.isOn = false
        this.isParked = false
        this.isRunning = false
        this.lights = 0
        this.power = 0
        this.flicker = 0
        this.forward = new THREE.Vector3()
        this.element = this.game.domElement.querySelector('.js-car-kit')
        this.buttons = Object.fromEntries([ ...this.element.querySelectorAll('[data-kit]') ].map(button => [ button.dataset.kit, button ]))
        this.rope = new TowRope(this)
        this.cockpit = new Cockpit(this)
        this.setGlow()
        this.setInputs()
        this.setTaps()
        this.game.radio?.live.onChange(() => { this.buttons.radio.classList.toggle('is-on', this.game.radio.live.isOn) })
    }

    // Small bright discs: white in front, red behind
    setGlow()
    {
        const make = (colour, turn) =>
        {
            const power = uniform(0), material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
            const c = new THREE.Color(colour), near = positionLocal.length().oneMinus().clamp(0, 1)
            material.outputNode = vec4(near.pow(2.5).mul(c.r * 2).mul(power), near.pow(2.5).mul(c.g * 2).mul(power), near.pow(2.5).mul(c.b * 2).mul(power), 1)
            const geometry = new THREE.CircleGeometry(1, 14)
            return [ - 1, 1 ].map(side =>
            {
                const mesh = new THREE.Mesh(geometry, material)
                const holder = new THREE.Group()
                holder.rotation.y = turn
                holder.userData = { side, power }
                holder.add(mesh)
                holder.visible = false
                this.truck.body.add(holder)
                return holder
            })
        }
        this.front = make('#fff0c8', Math.PI / 2)
        this.back = make('#ff2a18', - Math.PI / 2)
        this.low = make('#ffb43a', Math.PI / 2)          // The fog lamps in the bumper
        this.roof = make('#fff4d8', Math.PI / 2)
        this.beams = new Beams(this.truck.body)
    }

    // Where the lamps are on this car
    fit()
    {
        const { geometry } = this.truck.body
        geometry.boundingBox ?? geometry.computeBoundingBox()
        const { min, max } = geometry.boundingBox
        this.nose = max.x
        this.beams.mesh.position.set(max.x, 0.98, 0)
        for(const [ list, x, size ] of [ [ this.front, max.x - 0.03, 0.2 ], [ this.back, min.x - 0.02, 0.17 ], [ this.low, max.x + 0.02, 0.12 ], [ this.roof, max.x * 0.2, 0.17 ] ])
            for(const holder of list)
            {
                holder.position.set(x, list === this.low ? 0.72 : list === this.roof ? max.y + 0.05 : 0.98, holder.userData.side * max.z * (list === this.roof ? 0.38 : 0.68))
                holder.scale.setScalar(size)
            }
    }

    setInputs()
    {
        const { inputs, view, radio } = this.game
        inputs.addActions([
            { name: 'handbrake', categories: [ 'wandering', 'racing' ], keys: [ 'Keyboard.Space', 'Gamepad.triangle' ] },
            { name: 'lights', categories: [ 'wandering', 'racing' ], keys: [ 'Keyboard.KeyJ' ] },
            { name: 'towRope', categories: [ 'wandering', 'racing' ], keys: [ 'Keyboard.KeyO' ] }
        ])
        inputs.events.on('handbrake', ({ active }) => { if(this.isOn) this.isHeld = !!active })
        inputs.events.on('lights', ({ active }) => { if(active && this.isOn) this.changeLights() })
        inputs.events.on('towRope', ({ active }) => { if(active && this.isOn) this.rope.toggle() })

        const press = {
            start: () => { this.turnKey() },
            brake: () => { this.park(!this.isParked) },
            lights: () => { this.changeLights() },
            view: () => { view.chase.toggle() },
            radio: () => { radio?.live.toggle() },
            station: () => { radio?.live.next() },
            tow: () => { this.rope.toggle() }
        }
        for(const [ name, button ] of Object.entries(this.buttons))
        {
            for(const type of [ 'touchstart', 'wheel' ])
                button.addEventListener(type, (event) => { event.stopPropagation() }, { passive: true })
            button.addEventListener('contextmenu', (event) => { event.preventDefault() })
            button.addEventListener('pointerdown', (event) => { event.stopPropagation(); name === 'horn' && this.honk(true) })
            if(name === 'horn')
                for(const type of [ 'pointerup', 'pointerleave', 'pointercancel' ])
                    button.addEventListener(type, () => { this.honk(false) })
            else
                button.addEventListener('click', () => { button.blur(); press[name]() })
        }
    }

    // Standing still, a tap on a rock, a tree or the slope takes the rope of the winch there
    setTaps()
    {
        const { canvasElement, viewport, view } = this.game, ray = new THREE.Raycaster(), point = new THREE.Vector2()
        let down = null
        canvasElement.addEventListener('pointerdown', ({ clientX, clientY, isPrimary, button }) => { down = isPrimary && button === 0 ? { x: clientX, y: clientY, time: performance.now() } : null })
        canvasElement.addEventListener('pointerup', ({ clientX, clientY }) =>
        {
            const { trail, cockpit } = this
            // Only while the winch asks where to
            if(!down || !cockpit.isPicking || trail.winch.isOn && (trail.other.isOn || trail.winch.isRear === cockpit.isRear) || performance.now() - down.time > 350 || Math.hypot(clientX - down.x, clientY - down.y) > 8)
                return
            ray.setFromCamera(point.set(clientX / viewport.width * 2 - 1, 1 - clientY / viewport.height * 2), view.camera)
            const place = trail.getSurface(ray.ray.origin, ray.ray.direction)
            place && cockpit.stop()
            place ? trail.pull(place, cockpit.isRear) : trail.warn('Too far for the rope', 'gust')
        })
    }

    // Two tones, as long as it is pressed. Friends hear it too
    honk(isHeld)
    {
        this.buttons.horn.classList.toggle('is-on', isHeld)
        const context = Howler.ctx
        if(!isHeld)
        {
            if(this.horn)
            {
                const { gain, tones } = this.horn, now = context.currentTime
                gain.gain.setTargetAtTime(0, now, 0.03)
                tones.forEach(tone => tone.stop(now + 0.25))
                this.horn = null
            }
            return
        }
        if(this.horn)
            return
        this.game.player.honk()
        this.game.party?.isOn && this.game.party.link.say({ e: 'honk' })
        this.game.world.animals?.scare?.()
        if(!context || context.state !== 'running' || this.game.audio.mute.active)
            return
        const gain = context.createGain(), filter = context.createBiquadFilter()
        filter.type = 'lowpass'
        filter.frequency.value = 2200
        gain.gain.value = 0
        gain.gain.setTargetAtTime(0.13, context.currentTime, 0.015)
        filter.connect(gain).connect(Howler.masterGain)
        const tones = [ 311, 392, 313 ].map((frequency) =>
        {
            const tone = context.createOscillator()
            tone.type = 'sawtooth'
            tone.frequency.value = frequency
            tone.connect(filter)
            tone.start()
            return tone
        })
        this.horn = { gain, tones }
    }

    park(isParked)
    {
        if(this.isParked === isParked)
            return
        this.isParked = isParked
        this.game.audio.groups.get('click')?.play()
        this.game.haptics?.play('road', 1)
    }

    changeLights(value = (this.lights + 1) % 4)
    {
        this.isChosen = true            // No longer by itself
        this.lights = value
        this.game.audio.groups.get('click')?.play()
        this.trail.run ? this.trail.warn(LIGHTS[value], 'gust') : this.game.world.arena.hud.say(LIGHTS[value], 1)
    }

    // Dusk, night, rain and the mist of the jungle ask for the fog lights
    getWanted()
    {
        const { dayCycles, weather } = this.game
        const isDark = this.trail.isDark || !this.trail.run && dayCycles.intervalEvents.get('night')?.inInterval || (this.trail.hazards?.rain ?? 0) > 0.4 || (weather?.rain?.value ?? 0) > 0.4
        return isDark ? 1 : 0
    }

    turnKey()
    {
        if(this.starting > 0)
            return
        if(!this.isRunning)
            return this.trail.run?.drowned > 0 ? this.trail.warn('The engine is under water: winch out first', 'hit') : this.ignite()
        this.stall()
        this.isCut = true
        this.trail.run && this.trail.warn('Engine off', 'gust')
        this.game.audio.groups.get('click')?.play()
        this.game.haptics?.play('tap')
    }

    // It dies by itself, and gas starts it again
    stall()
    {
        this.isRunning = false
        this.isCut = false
        this.game.player.engine.isOff = true
    }

    // The key: the starter turns the engine, it catches, shakes, blows some smoke
    ignite()
    {
        const { player } = this.game
        this.starting = CRANK
        this.isRunning = this.isCut = false
        player.engine.isOff = false
        this.isParked = true
        this.fit()
        player.engine.crank = CRANK + 0.05
        player.engine.once.start.play()
    }

    setOn(isOn)
    {
        this.isOn = isOn
        this.cockpit.setOn(isOn)
        this.isRunning = false
        this.isParked = this.isHeld = this.isChosen = false
        this.lights = 0
        this.starting = 0
        this.element.classList.toggle('is-visible', isOn)
        document.documentElement.classList.toggle('is-in-car', isOn)
        const { player, view, physicalVehicle: vehicle } = this.game
        player.engine.sitIn(isOn)
        for(const holder of [ ...this.front, ...this.back, ...this.low, ...this.roof ])
            holder.visible = isOn
        this.beams.mesh.visible = false
        if(isOn)
            return this.fit()
        vehicle.handbrake = 0
        this.trail.release(true)
        view.chase.leaveCar()
        this.game.radio?.leaveCar()
        this.honk(false)
        this.rope.release()
        this.game.lighting.lampPower.value = this.power = 0
    }

    update(delta)
    {
        if(this.truck.isOn !== this.isOn)
        {
            this.setOn(this.truck.isOn)
            this.isOn && !this.trail.run && this.ignite()
        }
        if(!this.isOn)
            return
        const { player, physicalVehicle: vehicle, lighting, world, view } = this.game
        const { run } = this.trail

        if(this.starting > 0)
        {
            this.starting -= delta
            this.truck.shake = 0.5
            if(this.starting <= 0)
            {
                this.flicker = 1
                this.isRunning = true
                const { x, y, z } = vehicle.position, { forward } = vehicle
                world.effects.burst('smoke', { x: x - forward.x * 2.7, y: y - 0.7, z: z - forward.z * 2.7 }, 7, 1.6, 1.4, 0.7)
                this.truck.shake = 2.4
                this.game.haptics?.play('land', 0.6)
            }
        }
        // Gas lets it go, as a driver does
        if(this.isParked && this.trail.box.raw > 0.2 && this.trail.gear !== 'N' && (!run || run.state === 'running'))
            this.park(false)
        vehicle.handbrake = this.isHeld || this.isParked || this.game.party?.watch.isOn ? 1 : 0

        if(!this.isChosen)
            this.lights = this.getWanted()
        this.flicker = Math.max(0, this.flicker - delta * 1.6)
        const isLit = this.starting <= 0 ? 1 : 0.25 + 0.2 * Math.sin(this.game.ticker.elapsed * 50)
        const wanted = Math.max(this.lights ? 1 : 0, this.flicker > 0 ? 0.8 : 0) * isLit
        this.power += (wanted - this.power) * Math.min(1, delta * 9)
        const isHigh = this.lights > 1
        this.wide = (this.wide ?? 0) + ((this.lights === 3 ? 0.7 : isHigh ? 0 : 1) - (this.wide ?? 0)) * Math.min(1, delta * 6)

        const forward = this.forward.copy(vehicle.forward)
        lighting.lampPosition.value.copy(vehicle.position).addScaledVector(forward, 2.2)
        lighting.lampDirection.value.copy(forward)
        lighting.lampWide.value = this.wide
        // Hardly seen in the sun
        const isRoof = this.lights === 3, night = Math.max(0.3, this.trail.dark, this.trail.cover ?? 0)
        lighting.lampPower.value = this.power < 0.01 ? 0 : this.power * (isRoof ? 1.9 : isHigh ? 1.5 : 1) * night
        this.front[0].userData.power.value = this.power * (isHigh ? 1 : 0.7)
        this.isBraking = !!(player.braking || vehicle.handbrake || this.trail.box.raw < - 0.05)
        this.back[0].userData.power.value = clamp((this.isBraking ? 1 : 0) + this.power * 0.35, 0, 1)
        this.low[0].userData.power.value = this.power * (isHigh && !isRoof ? 0 : 1)
        this.roof[0].userData.power.value = this.power * (isRoof ? 1 : 0)
        // Mist, rain and the dark make the light itself visible
        const thick = Math.max(this.trail.dark * 0.55, this.trail.cover ? this.trail.cover * 0.5 : 0, Math.min(1, this.trail.hazards?.rain ?? 0) * 0.6, 0.05), beam = this.power * thick * (isRoof ? 0.34 : 0.24)
        this.beams.power.value = beam
        this.beams.mesh.visible = beam > 0.01 && !view.chase.isFront

        const state = [ this.isRunning, this.starting > 0, vehicle.handbrake, this.lights, view.chase.isFront, !!this.rope.partner, !!this.rope.near ].join()
        if(state !== this.state)
        {
            this.state = state
            const { start, brake, lights, view: camera, tow } = this.buttons
            start.classList.toggle('is-on', this.isRunning)
            start.classList.toggle('is-needed', !this.isRunning && !(this.starting > 0))
            brake.classList.toggle('is-on', !!vehicle.handbrake)
            lights.classList.toggle('is-on', this.lights > 0)
            lights.classList.toggle('is-high', isHigh)
            camera.classList.toggle('is-on', !!view.chase.isFront)
            tow.classList.toggle('is-on', !!this.rope.partner)
            tow.classList.toggle('is-ready', !!this.rope.near && !this.rope.partner)
        }
        this.rope.update(delta)
        this.cockpit.update()
    }
}
