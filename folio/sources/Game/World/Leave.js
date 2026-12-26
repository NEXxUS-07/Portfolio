import { Game } from '../Game.js'

/**
 * Enough of the mountain or the jungle: back on the bike, at the landing or at the lighthouse
 */
export class Leave
{
    constructor(trail)
    {
        this.game = Game.getInstance()
        this.trail = trail
        this.isOpen = false
        this.element = this.game.domElement.querySelector('.js-leave')
        this.recover = this.element.querySelector('[data-leave="recover"]')
        this.stay = this.element.querySelector('[data-leave="stay"]')
        for(const button of this.element.querySelectorAll('[data-leave]'))
            button.addEventListener('click', () => { button.blur(); this.go(button.dataset.leave) })
        for(const type of [ 'pointerdown', 'mousedown', 'touchstart', 'wheel' ])
            this.element.addEventListener(type, (event) => { event.stopPropagation() }, { passive: true })
        addEventListener('keydown', (event) =>
        {
            if(!this.isOpen || event.code !== 'Escape')
                return
            event.preventDefault()
            event.stopImmediatePropagation()
            this.close()
        }, true)
    }

    open()
    {
        if(this.isOpen)
            return this.close()
        const { run } = this.trail, tows = run?.state === 'running' ? run.tows : 0
        this.recover.hidden = tows === 0
        this.element.querySelector('b').textContent = this.trail.extreme.isStrict ? 'Give up this attempt?' : 'Leave the trail?'
        this.recover.lastElementChild.textContent = tows === 99 ? 'As often as you like' : `${tows} ${tows === 1 ? 'tow' : 'tows'} left`
        this.trail.kit.cockpit.stop()
        this.isOpen = true
        this.element.classList.add('is-visible')
        this.stay.focus({ preventScroll: true })
    }

    close()
    {
        this.isOpen = false
        this.element.classList.remove('is-visible')
    }

    go(name)
    {
        this.close()
        const { trail } = this
        if(name === 'stay' || !trail.run || this.game.worlds?.isMoving)
            return
        if(name === 'recover')
            return trail.tow('Recovered.')
        this.game.player.respawn(name, () =>
        {
            trail.stop()
            trail.choice.end()
            trail.truck.set(false)
        })
    }
}
