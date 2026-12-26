import { Game } from '../Game.js'
import { Events } from '../Events.js'
import { Inputs } from './Inputs.js'
import { clamp } from '../utilities/maths.js'

const RADIUS = 66       // Pixels
const DEAD = 7
const HALF = { radius: 58, dead: 4, back: 40, rest: 26, hold: 90 }        // Half of the screen: pixels, and milliseconds before a tap is a ride

/**
 * Touch controls behind the bike.
 * The slider and the stick work alike: hold to ride, left or right to turn.
 * The slider has its place on the screen, with a button to go back below it: the thumb can slide from one to the other.
 * It also listens to its whole half of the screen: the thumb is the middle wherever it comes down, pulled down it goes back.
 * The other half turns the camera.
 * The stick appears under the thumb, pulled down it brakes and goes back.
 */
export class Stick
{
    constructor()
    {
        this.game = Game.getInstance()
        this.events = new Events()
        this.active = false         // Being held
        this.isOn = false           // Moved enough to ride
        this.steering = 0
        this.throttle = 0
        this.boost = false
        this.brake = false
        this.gas = this.left = this.right = false      // Only with the buttons
        this.pedal = false              // Only on the mountain
        this.origin = { x: 0, y: 0 }

        this.element = this.game.domElement.querySelector('.js-stick')
        this.knob = this.element.querySelector('.js-stick-knob')
        this.slider = this.game.domElement.querySelector('.js-ride-slider')
        this.sliderKnob = this.slider.querySelector('i')
        this.back = this.slider.querySelector('.js-ride-back')
        this.buttons = this.game.domElement.querySelector('.js-ride-buttons')
        this.pads = this.game.domElement.querySelector('.js-ride-pads')
        this.held = {}
        for(const button of [ ...this.buttons.children, ...this.pads.children ])
            this.held[button.dataset.ride] = button

        this.setTouches()
        this.setButtons()
        this.game.ticker.events.on('tick', () => { this.update() }, 0)
    }

    get isUsable()
    {
        const { inputs, view } = this.game
        return inputs.mode === Inputs.MODE_TOUCH && !!view?.chase?.active && (inputs.filters.has('wandering') || inputs.filters.has('racing'))
    }

    // On the mountain and in a car the accelerator is a button, and the slider only turns and goes back
    get hasPedal()
    {
        return !!(this.game.world?.trail?.run || this.game.physicalVehicle?.isTruck) && !this.game.controls.isButtons
    }

    setTouches()
    {
        const element = this.game.canvasElement
        const find = (list) => [ ...list ].find(touch => touch.identifier === this.identifier)

        // The knob comes to the thumb at once
        this.slider.addEventListener('contextmenu', event => event.preventDefault())
        this.slider.addEventListener('touchstart', (event) =>
        {
            event.preventDefault()
            if(this.active || !this.isUsable)
                return
            const touch = event.changedTouches[0]
            const { left, width, bottom } = this.slider.getBoundingClientRect()
            this.scale = width / this.slider.offsetWidth
            // Everything below the slider goes back, not only the button
            const edge = bottom + 9 * this.scale
            const isBack = touch.clientY > edge
            this.identifier = touch.identifier
            this.active = this.isOn = true
            this.isHalf = false
            this.startTime = - Infinity
            this.backTop = edge
            this.throttle = isBack ? - 1 : 1
            // Straight back, wherever the button is touched
            this.origin.x = isBack ? touch.clientX : left + width / 2
            this.origin.y = touch.clientY
            this.move(touch)
        }, { passive: false })

        element.addEventListener('touchstart', (event) =>
        {
            // With buttons, and beside the half of the slider, a finger on the picture turns the camera, see Chase.js
            if(this.active || !this.isUsable || this.game.controls.isButtons)
                return
            const { isSlider } = this.game.controls
            const touch = isSlider ? [ ...event.changedTouches ].find(({ clientX }) => this.isMine(clientX)) : event.changedTouches[0]
            if(!touch)
                return
            this.isHalf = isSlider
            this.identifier = touch.identifier
            this.scale = 1
            this.backTop = null
            this.active = true
            this.isOn = false
            this.startTime = performance.now()
            this.origin.x = touch.clientX
            this.origin.y = touch.clientY
            this.move(touch)
        }, { passive: true })

        const follow = (event) =>
        {
            const touch = this.active && find(event.changedTouches)
            if(touch)
                this.move(touch)
        }

        const end = (event) =>
        {
            if(!this.active || !find(event.changedTouches))
                return
            const isTap = event.type === 'touchend' && !this.isOn && performance.now() - this.startTime < 260
            this.release()
            if(isTap && !this.isHalf)
                this.events.trigger('tap')
        }
        for(const target of [ element, this.slider ])
        {
            target.addEventListener('touchmove', follow, { passive: true })
            target.addEventListener('touchend', end)
            target.addEventListener('touchcancel', end)
        }
        addEventListener('blur', () => { this.release(); this.setHeld(null, false) })
    }

    // The half of the screen where the slider stands
    isMine(x)
    {
        const { left, width } = this.slider.getBoundingClientRect(), half = innerWidth / 2
        return (x < half) === (left + width / 2 < half)
    }

    // Anywhere on that half. The middle follows the thumb, so the other way and back out of reverse are always near
    moveHalf({ clientX, clientY })
    {
        const { origin } = this, { radius, dead, back, rest } = HALF
        origin.x = clamp(origin.x, clientX - radius, clientX + radius)
        origin.y = clamp(origin.y, clientY - back * 1.5, clientY + 8)
        const x = clientX - origin.x, y = clientY - origin.y
        if(Math.hypot(x, y) > DEAD)
            this.isOn = true
        this.steering = - Math.sign(x) * this.game.controls.shape(clamp((Math.abs(x) - dead) / (radius - dead), 0, 1), 0.35)
        this.throttle = !this.isOn ? 0 : y > (this.throttle < 0 ? rest : back) ? - 1 : 1
        this.offset = { x: x / radius * RADIUS, y: 0 }
    }

    move(touch)
    {
        if(this.isHalf)
            return this.moveHalf(touch)
        const { clientX, clientY } = touch
        const radius = RADIUS * this.scale      // The slider can be made larger
        let x = clientX - this.origin.x
        const y = clientY - this.origin.y
        if(Math.hypot(x, y) > DEAD * 1.6)
            this.isOn = true

        // The stick follows a thumb that goes too far, so turning the other way is always at once
        if(Math.abs(x) > radius)
        {
            this.origin.x = clientX - radius * Math.sign(x)
            x = radius * Math.sign(x)
        }
        if(y < - RADIUS)
            this.origin.y = clientY + RADIUS
        else if(y > RADIUS * 1.4)
            this.origin.y = clientY - RADIUS * 1.4

        // Precise in the middle, strong at the end
        const side = clamp((Math.abs(x) - DEAD) / (radius - DEAD), 0, 1)
        this.steering = this.isOn ? - Math.sign(x) * this.game.controls.shape(side) : 0
        if(this.backTop !== null)       // A thumb on the edge doesn't change its mind all the time
            this.throttle = clientY > this.backTop + (this.throttle < 0 ? - 16 : 0) ? - 1 : 1
        else
            this.throttle = !this.isOn ? 0 : y > RADIUS * 0.6 ? - 1 : 1
        this.offset = { x, y: clamp(clientY - this.origin.y, - RADIUS, RADIUS) }
    }

    release()
    {
        this.active = this.isOn = false
        this.steering = this.throttle = 0
    }

    setHeld(name, isHeld)
    {
        for(const item of name ? [ name ] : Object.keys(this.held))
        {
            // The jump and the trick happen once, only their button stays down
            if(item in this)
                this[item] = isHeld
            this.held[item].classList.toggle('is-held', isHeld)
            if(isHeld)
                this.held[item].classList.remove('is-new')
        }
    }

    setButtons()
    {
        // One button for each thumb. It can slide from one to the next without leaving the screen
        const thumbs = new Map()
        const press = (id, name) =>
        {
            const last = thumbs.get(id)
            if(last === (name ?? undefined))
                return
            if(last)
                thumbs.delete(id)
            if(last && ![ ...thumbs.values() ].includes(last))
                this.setHeld(last, false)
            if(!name)
                return
            thumbs.set(id, name)
            this.setHeld(name, true)
            if(name === 'jump')
                this.events.trigger('tap')
            else if(name === 'trick')
                this.game.stunts?.start()
        }
        const find = ({ clientX, clientY }) =>
        {
            for(const button of this.buttons.children)
            {
                const { left, top, width, height } = button.getBoundingClientRect()
                if(Math.hypot(clientX - left - width / 2, clientY - top - height / 2) < width / 2 + 4)
                    return button.dataset.ride
            }
            return null
        }

        for(const button of Object.values(this.held))
        {
            button.addEventListener('contextmenu', event => event.preventDefault())
            button.addEventListener('pointerdown', (event) =>
            {
                event.preventDefault()
                button.setPointerCapture?.(event.pointerId)
                press(event.pointerId, button.dataset.ride)
            })
            // Between two buttons the last one stays down
            if(button.parentElement === this.buttons)
                button.addEventListener('pointermove', (event) =>
                {
                    const name = thumbs.has(event.pointerId) && find(event)
                    if(name)
                        press(event.pointerId, name)
                })
            for(const type of [ 'pointerup', 'pointercancel', 'lostpointercapture' ])
                button.addEventListener(type, event => press(event.pointerId, null))
        }
    }

    update()
    {
        // Held still: rides straight on
        if(this.active && this.isHalf && !this.isOn && performance.now() - this.startTime > HALF.hold)
        {
            this.isOn = true
            this.throttle = 1
        }
        const isUsable = this.isUsable
        if(isUsable !== this.wasUsable)
        {
            this.wasUsable = isUsable
            this.buttons.classList.toggle('is-visible', isUsable)
            this.slider.classList.toggle('is-visible', isUsable)
            this.pads.classList.toggle('is-visible', isUsable)
            if(isUsable)
                this.game.layout?.apply()
            else
            {
                this.release()
                this.setHeld(null, false)
            }
        }
        if(this.active !== this.wasActive)
        {
            this.wasActive = this.active
            this.element.classList.toggle('is-visible', this.active && !this.game.controls.isSlider)
            this.slider.classList.toggle('is-held', this.active)
            if(!this.active)
                this.sliderKnob.style.transform = ''
        }
        const isBack = this.active && this.throttle < 0
        if(isBack !== this.wasBack)
        {
            this.back.classList.toggle('is-held', this.wasBack = isBack)
            this.slider.classList.toggle('is-back', isBack)
        }
        if(this.active && this.game.controls.isSlider)
        {
            this.sliderKnob.style.transform = `translate3d(${this.offset.x / (this.isHalf ? 1 : this.scale)}px, 0, 0)`
            return
        }
        if(this.active)
        {
            this.element.style.transform = `translate3d(${this.origin.x}px, ${this.origin.y}px, 0)`
            this.knob.style.transform = `translate3d(${this.offset.x}px, ${this.offset.y}px, 0)`
        }
    }
}
