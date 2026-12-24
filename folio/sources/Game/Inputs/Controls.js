import { Game } from '../Game.js'
import { Inputs } from './Inputs.js'
import { clamp } from '../utilities/maths.js'

const STORAGE_KEY = 'ride-controls'

/**
 * Two ways to ride, chosen in the options.
 * Touch: a stick under the thumb, or buttons. Computer: the keyboard, or the mouse (the keys still work).
 */
export class Controls
{
    constructor()
    {
        this.game = Game.getInstance()
        this.choice = localStorage.getItem(STORAGE_KEY) === '1' ? 1 : 0
        this.mouse = { x: 0, isInside: false, gas: false, back: false }
        this.guide = this.game.domElement.querySelector('.js-mouse-guide')
        this.dot = this.guide.querySelector('i')
        this.setMouse()
        this.show()
        this.game.ticker.events.on('tick', () => { this.update() }, 0)
    }

    get isTouch()
    {
        return this.game.inputs.mode === Inputs.MODE_TOUCH
    }

    get isButtons()
    {
        return this.choice === 1 && this.isTouch
    }

    get isMouse()
    {
        const { inputs, view, reveal } = this.game
        return this.choice === 1 && inputs.mode === Inputs.MODE_MOUSEKEYBOARD && !this.game.quality.isMobile && reveal?.step === 2 && !!view?.chase?.active && (inputs.filters.has('wandering') || inputs.filters.has('racing'))
    }

    get title()
    {
        const isTouch = this.isTouch || this.game.quality.isMobile
        return [ isTouch ? 'Thumb stick' : 'Keyboard', isTouch ? 'Buttons' : 'Mouse' ][this.choice]
    }

    toggle()
    {
        this.choice = 1 - this.choice
        try { localStorage.setItem(STORAGE_KEY, this.choice) } catch(error) {}
        this.game.stick.release()
        this.game.stick.setHeld(null, false)
        this.show()
    }

    show()
    {
        document.documentElement.classList.toggle('has-ride-pads', this.choice === 1)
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
