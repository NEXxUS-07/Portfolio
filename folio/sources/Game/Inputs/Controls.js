import { Game } from '../Game.js'
import { Inputs } from './Inputs.js'
import { clamp } from '../utilities/maths.js'

const STORAGE_KEY = 'ride-controls'

/**
 * Ways to ride, chosen in the options.
 * Touch: a stick under the thumb, buttons, or the phone turned like a handlebar. Computer: the keyboard, or the mouse (the keys still work).
 */
export class Controls
{
    constructor()
    {
        this.game = Game.getInstance()
        this.choice = Math.max(0, [ '0', '1', '2' ].indexOf(localStorage.getItem(STORAGE_KEY)))
        this.tilt = { value: 0, last: - Infinity, isAsked: false }
        if(this.choice === 2 && !this.canTilt)
            this.choice = 0
        this.mouse = { x: 0, isInside: false, gas: false, back: false }
        this.guide = this.game.domElement.querySelector('.js-mouse-guide')
        this.dot = this.guide.querySelector('i')
        this.setMouse()
        this.setTilt()
        this.show()
        this.game.ticker.events.on('tick', () => { this.update() }, 0)
    }

    get isTouch()
    {
        return this.game.inputs.mode === Inputs.MODE_TOUCH
    }

    get isButtons()
    {
        return this.choice > 0 && this.isTouch
    }

    get canTilt()
    {
        return this.game.quality.isMobile && 'DeviceOrientationEvent' in window
    }

    get isTilt()
    {
        return this.choice === 2 && this.isTouch
    }

    // Phone turned like a handlebar: which side is up, seen on the screen. 1 is fully left
    get tiltSteering()
    {
        const side = clamp((Math.abs(this.tilt.value) - 0.035) / 0.42, 0, 1)
        return Math.sign(this.tilt.value) * (side * 0.55 + side * side * 0.45)
    }

    get isMouse()
    {
        const { inputs, view, reveal } = this.game
        return this.choice === 1 && inputs.mode === Inputs.MODE_MOUSEKEYBOARD && !this.game.quality.isMobile && reveal?.step === 2 && !!view?.chase?.active && (inputs.filters.has('wandering') || inputs.filters.has('racing'))
    }

    get title()
    {
        const isTouch = this.isTouch || this.game.quality.isMobile
        return [ isTouch ? 'Thumb stick' : 'Keyboard', isTouch ? 'Buttons' : 'Mouse', 'Tilt' ][this.choice]
    }

    async toggle()
    {
        let next = (this.choice + 1) % (this.canTilt ? 3 : 2)
        if(next === 2 && !await this.askTilt())
            next = 0
        this.choice = next
        try { localStorage.setItem(STORAGE_KEY, next) } catch(error) {}
        this.game.stick.release()
        this.game.stick.setHeld(null, false)
        this.show()
    }

    show()
    {
        const { classList } = document.documentElement
        classList.toggle('has-ride-pads', this.choice > 0)
        classList.toggle('has-ride-tilt', this.choice === 2)
    }

    // iPhones ask the visitor, and only during a tap
    async askTilt()
    {
        this.tilt.isAsked = true
        try
        {
            if(await DeviceOrientationEvent.requestPermission?.() === 'denied')
                throw new Error('denied')
        }
        catch(error)
        {
            this.warn('Your phone did not allow it')
            return false
        }
        // Phones without the sensor never say so
        clearTimeout(this.tilt.check)
        this.tilt.check = setTimeout(() =>
        {
            if(this.choice !== 2 || this.tilt.last > - Infinity)
                return
            this.choice = 0
            this.show()
            this.warn('This phone has no tilt sensor')
        }, 1500)
        return true
    }

    warn(text)
    {
        this.game.notifications.show(`<div class="top"><div class="title">Tilt to steer</div></div><div class="bottom"><div class="description">${text}</div></div>`, '', 3, null, 'tilt')
    }

    setTilt()
    {
        if(!this.canTilt)
            return
        addEventListener('deviceorientation', (event) =>
        {
            if(event.beta === null || event.gamma === null)
                return
            const b = event.beta * Math.PI / 180, g = event.gamma * Math.PI / 180
            const angle = (screen.orientation?.angle ?? window.orientation ?? 0) * Math.PI / 180
            // The sky in the axes of the phone, then along the right side of the screen
            const x = - Math.cos(b) * Math.sin(g), y = Math.sin(b)
            const up = x * Math.cos(angle) - y * Math.sin(angle)
            const value = Math.asin(clamp(up, - 1, 1))
            this.tilt.value += (value - this.tilt.value) * (this.tilt.last > - Infinity ? 0.45 : 1)
            this.tilt.last = performance.now()
        })
        // Chosen on an earlier visit: iPhones want to be asked again
        if(this.choice === 2 && DeviceOrientationEvent.requestPermission)
            addEventListener('pointerup', () => { if(!this.tilt.isAsked) this.askTilt() }, { once: true })
    }

    setMouse()
    {
        const { canvasElement } = this.game
        const press = (event, isDown) =>
        {
            if(event.button === 0)
                this.mouse.gas = isDown
            else if(event.button === 2)
                this.mouse.back = isDown
        }
        addEventListener('mousemove', (event) =>
        {
            this.mouse.x = event.clientX / innerWidth * 2 - 1
            this.mouse.isInside = true
        }, { passive: true })
        document.addEventListener('mouseleave', () => { this.mouse.isInside = false })
        canvasElement.addEventListener('mousedown', (event) => { press(event, true) })
        addEventListener('mouseup', (event) => { press(event, false) })
        addEventListener('blur', () => { this.mouse.gas = this.mouse.back = false })
        canvasElement.addEventListener('contextmenu', (event) => { if(this.choice === 1) event.preventDefault() })
    }

    // Precise in the middle, full before the edge of the window
    get steering()
    {
        if(!this.mouse.isInside)
            return 0
        const { x } = this.mouse
        const side = clamp((Math.abs(x) - 0.05) / 0.55, 0, 1)
        return - Math.sign(x) * (side * 0.5 + side * side * 0.5)
    }

    update()
    {
        const { isMouse } = this
        if(isMouse !== this.wasMouse)
        {
            this.wasMouse = isMouse
            this.guide.classList.toggle('is-visible', isMouse)
        }
        if(isMouse)
            this.dot.style.transform = `translate3d(${- this.steering * 70}px, 0, 0)`
    }
}
