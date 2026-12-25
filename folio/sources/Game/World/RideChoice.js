import { Game } from '../Game.js'

const FAR = 14          // Metres from where the trail was left

/**
 * After a trail the car stays: a message asks once whether to go on with the bike. Who says no drives around the whole map in it,
 * like in any car. A small button switches later on. Races and small worlds always bring the bike back.
 * On the mountain and in the jungle there is no bike: nothing is asked there.
 */
export class RideChoice
{
    constructor(trail)
    {
        this.game = Game.getInstance()
        this.trail = trail
        this.isFree = false
        this.element = this.game.domElement.querySelector('.js-ride-choice')
        this.button = this.game.domElement.querySelector('.js-ride-bike')
        const press = (selector, action) =>
        {
            const button = this.element.querySelector(selector)
            button.addEventListener('click', () => { button.blur(); action() })
        }
        press('.js-ride-switch', () => { this.toBike() })
        press('.js-ride-keep', () => { this.ask(false) })
        this.button.addEventListener('click', () => { this.button.blur(); this.toBike() })
        for(const element of [ this.element, this.button ])
            for(const type of [ 'pointerdown', 'touchstart', 'wheel', 'keydown' ])
                element.addEventListener(type, (event) => { event.stopPropagation() }, { passive: true })
    }

    // The trail is over
    free()
    {
        const { x, z } = this.game.player.position
        this.isFree = true
        this.isAsked = false
        this.from = { x, z }
    }

    ask(isShown)
    {
        this.isAsked = true
        this.element.classList.toggle('is-visible', isShown)
        this.button.classList.toggle('is-visible', !isShown && this.isFree)
    }

    // Another trail begins, or the bike is back
    end()
    {
        this.isFree = false
        this.ask(false)
    }

    toBike()
    {
        if(!this.isFree)
            return
        this.end()
        this.trail.truck.set(false)
        const { player, audio, haptics, world } = this.game
        world.effects.burst('dust', player.position, 14, 3, 3)
        audio.groups.get('click')?.play()
        haptics?.play('road', 1)
    }

    update(isRace)
    {
        if(!this.isFree)
            return
        if(isRace)
            return this.toBike()
        const { player, worlds, modals } = this.game
        const isOffroad = !!this.trail.gates.getZone(player.position)
        this.button.classList.toggle('is-visible', this.isAsked && !isOffroad && !this.element.classList.contains('is-visible'))
        if(isOffroad)
        {
            this.element.classList.remove('is-visible')
            return
        }
        const isBusy = modals.current || worlds.hud.card.classList.contains('is-visible') || worlds.isMoving
        if(!this.isAsked && !isBusy && Math.hypot(player.position.x - this.from.x, player.position.z - this.from.z) > FAR)
            this.ask(true)
    }
}
