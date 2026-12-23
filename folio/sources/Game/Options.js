import { Game } from './Game.js'
import { Quality } from './Quality.js'
import { Ghosts } from './World/Ghosts.js'

export class Options
{
    constructor()
    {
        this.game = Game.getInstance()
        this.element = this.game.menu.items.get('options').contentElement

        this.setSound()
        this.setQuality()
        this.setGhosts()
        this.setRespawn()
        this.setReset()
        this.setRenderer()
        this.setServer()
    }

    setSound()
    {
        const element = this.element.querySelector('.js-audio-toggle')

        element.addEventListener('click', this.game.audio.mute.toggle)
    }

    setQuality()
    {
        const element = this.element.querySelector('.js-quality-toggle')
        const text = element.querySelector('span')
        const quality = this.game.quality
        const update = () =>
        {
            text.textContent = quality.isAuto ? `Auto (${quality.settings.name})` : quality.settings.name
        }
        update()

        // Auto, Low, Medium, High, 4K
        element.addEventListener('click', () =>
        {
            const next = quality.isAuto ? 0 : quality.tier + 1
            quality.choose(next === Quality.TIERS.length ? null : next)
        })
        quality.events.on('change', update)
    }

    setGhosts()
    {
        const element = this.element.querySelector('.js-ghost-toggle')
        const text = element.querySelector('span')
        const getIndex = () => Ghosts.CHOICES.findIndex(([ key ]) => key === (this.game.world?.ghosts?.choice ?? 'both'))
        this.game.menu.items.get('options').events.on('open', () => { text.textContent = Ghosts.CHOICES[getIndex()][1] })
        element.addEventListener('click', () =>
        {
            const [ key, title ] = Ghosts.CHOICES[(getIndex() + 1) % Ghosts.CHOICES.length]
            this.game.world?.ghosts?.choose(key)
            text.textContent = title
        })
    }

    setRespawn()
    {
        const element = this.element.querySelector('.js-respawn')

        element.addEventListener('click', () =>
        {
            this.game.player.respawn()
            this.game.menu.close()
        })
    }

    setReset()
    {
        const element = this.element.querySelector('.js-reset')

        element.addEventListener('click', () =>
        {
            this.game.reset()
            this.game.menu.close()
        })
    }

    setRenderer()
    {        
        if(this.game.rendering.renderer.backend.isWebGLBackend)
        {
            const element = this.element.querySelector('.js-renderer')
            element.classList.remove('is-success')
            element.classList.add('is-danger')

            const text = element.querySelector('span')
            text.textContent = 'WebGL'

            const tooltip = element.querySelector('.js-tooltip')
            tooltip.innerHTML = /* html */`Your browser is <strong>not compatible</strong> with WebGPU resulting in performance loss`
        }
    }

    setServer()
    {
        const element = this.element.querySelector('.js-server')
        const text = element.querySelector('span')
        const tooltip = element.querySelector('.js-tooltip')
        
        const update = (connected) =>
        {
            if(connected)
            {
                element.classList.add('is-success')
                element.classList.remove('is-danger')
                
                text.textContent = 'Online'

                tooltip.innerHTML = /* html */`Whispers and lap times are <strong>shared by every rider</strong>`
            }
            else
            {
                element.classList.remove('is-success')
                element.classList.add('is-danger')
                text.textContent = 'Offline'

                tooltip.innerHTML = /* html */`Should be back soon`
            }
        }

        update(this.game.server.connected)

        this.game.server.events.on('connected', () =>
        {
            update(true)
        })
        this.game.server.events.on('disconnected', () =>
        {
            update(false)
        })
    }
}