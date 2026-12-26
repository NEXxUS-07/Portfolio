import { Game } from './Game.js'

const STORAGE_KEY = 'ride-guide'
const PATIENCE = 14         // Seconds, then the next one comes anyway

/**
 * First ride on a phone: three short hints, each next to what it is about. One goes away as soon as the visitor has done it.
 */
export class Guide
{
    constructor()
    {
        this.game = Game.getInstance()
        this.isActive = false
        let isDone = true
        try { isDone = !!localStorage.getItem(STORAGE_KEY) } catch(error) {}
        if(!this.game.quality.isMobile || isDone)
            return

        const { stick } = this.game
        this.steps = [
            { title: 'Hold to ride', text: 'Anywhere on this half of the screen. Slide left or right to turn.', get: () => [ stick.slider ], seconds: 1.6, isDoing: () => stick.active && stick.throttle > 0 },
            { title: 'Go back', text: 'Pull your thumb down, or hold Back.', get: () => [ stick.back ], seconds: 0.6, isDoing: () => stick.throttle < 0 },
            { title: 'Nitro', text: 'Hold the red button and fly.', get: () => [ stick.held.boost ], seconds: 0.5, isDoing: () => stick.boost },
        ]
        this.isActive = true
        this.index = 0
        this.wait = 0.8
        this.setElement()
        this.reset()
        this.update = this.update.bind(this)
        this.game.ticker.events.on('tick', this.update, 14)
    }

    setElement()
    {
        this.ring = document.createElement('div')
        this.ring.className = 'guide-ring'
        this.element = document.createElement('div')
        this.element.className = 'guide'
        this.element.setAttribute('role', 'status')
        this.element.innerHTML = '<button aria-label="Close the hints"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg></button><h2></h2><p></p><span class="dots"><i></i><i></i><i></i></span>'
        this.element.querySelector('button').addEventListener('click', () => { this.end() })
        this.game.domElement.append(this.ring, this.element)
    }

    reset()
    {
        const { title, text } = this.steps[this.index]
        this.done = this.time = 0
        this.place = null
        this.element.querySelector('h2').textContent = title
        this.element.querySelector('p').textContent = text
        this.element.querySelectorAll('i').forEach((dot, i) => { dot.classList.toggle('is-on', i <= this.index) })
    }

    show(isShown)
    {
        if(this.isShown === isShown)
            return
        this.isShown = isShown
        this.element.classList.toggle('is-visible', isShown)
        this.ring.classList.toggle('is-visible', isShown)
    }

    // Next to the thing on a wide screen, above it on an upright one
    setPlace()
    {
        const { stick, viewport } = this.game
        const [ target ] = this.steps[this.index].get()
        const rect = target.getBoundingClientRect()
        const place = [ rect.left, rect.top, rect.width, viewport.width, viewport.height ].map(Math.round).join()
        if(place === this.place || !rect.width)
            return
        this.place = place
        const gap = 9
        Object.assign(this.ring.style, { left: `${rect.left - gap}px`, top: `${rect.top - gap}px`, width: `${rect.width + gap * 2}px`, height: `${rect.height + gap * 2}px` })

        const { offsetWidth: width, offsetHeight: height } = this.element
        const all = [ stick.slider, stick.back, ...Object.values(stick.held) ].map(item => item.getBoundingClientRect()).filter(item => item.width)
        const isLeft = rect.left + rect.width / 2 < viewport.width / 2
        let x, y
        if(viewport.width > viewport.height)
        {
            // In the free middle
            const side = all.filter(item => (item.left + item.width / 2 < viewport.width / 2) === isLeft)
            x = isLeft ? Math.max(...side.map(item => item.right)) + 20 : Math.min(...side.map(item => item.left)) - 20 - width
            y = rect.top + rect.height / 2 - height / 2
        }
        else
        {
            x = (viewport.width - width) / 2
            y = Math.min(...all.map(item => item.top)) - height - 24
        }
        const clamp = (value, most) => Math.max(10, Math.min(most - 10, value))
        this.element.style.left = `${clamp(x, viewport.width - width)}px`
        this.element.style.top = `${clamp(y, viewport.height - height)}px`
    }

    update()
    {
        const { stick, controls, worlds, reveal, party, tour, layout, domElement, ticker } = this.game
        if(reveal.step !== 2)
            return
        // The hints are about the slider. Not in the middle of something else
        const isFree = stick.isUsable && controls.isSlider && !worlds.current && !this.game.world.trail?.run && !party?.isOn && !tour.isActive && !layout.isOpen && !domElement.querySelector('.turn.is-visible, .wall-panel.is-open')
        if(!isFree || (this.wait -= ticker.delta) > 0)
            return this.show(false)

        this.show(true)
        if((this.measure = (this.measure ?? 0) - ticker.delta) <= 0 || !this.place)
        {
            this.measure = 0.4
            this.setPlace()
        }
        const { isDoing, seconds } = this.steps[this.index]
        this.time += ticker.delta
        if(isDoing())
            this.done += ticker.delta
        if(this.done < seconds && this.time < PATIENCE)
            return
        if(this.done >= seconds)
            this.game.audio.groups.get('coin')?.play()
        this.show(false)
        if(++this.index === this.steps.length)
            return this.end()
        this.reset()
        this.wait = 0.5
    }

    end()
    {
        this.isActive = false
        this.game.ticker.events.off('tick', this.update)
        this.show(false)
        try { localStorage.setItem(STORAGE_KEY, 1) } catch(error) {}
        setTimeout(() => { this.element.remove(); this.ring.remove() }, 600)
    }
}
