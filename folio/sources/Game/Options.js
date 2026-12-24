import { Game } from './Game.js'
import { Ghosts } from './World/Ghosts.js'

export class Options
{
    constructor()
    {
        this.game = Game.getInstance()
        this.element = this.game.menu.items.get('options').contentElement

        this.setSound()
        this.setQuality()
        this.setControls()
        this.setRadio()
        this.setWeather()
        this.setHaptics()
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
            text.textContent = quality.settings.name
        }
        update()

        element.addEventListener('click', () => { quality.choose(1 - quality.tier) })
        quality.events.on('change', update)

        // Images per second
        const rate = this.element.querySelector('.js-rate-toggle')
        const rateText = rate.querySelector('span')
        const updateRate = () => { rateText.textContent = quality.isCalm ? 'Up to 60' : `Automatic (${quality.isSteady ? 30 : quality.rate})` }
        updateRate()
        rate.addEventListener('click', () => { quality.toggleCalm() })
        quality.events.on('change', updateRate)
        this.game.menu.items.get('options').events.on('open', updateRate)
    }

    setControls()
    {
        const element = this.element.querySelector('.js-controls-toggle')
        const text = element.querySelector('span')
        const update = () => { text.textContent = this.game.controls.title }
        this.game.menu.items.get('options').events.on('open', update)
        this.game.inputs.events.on('modeChange', update)
        element.addEventListener('click', async () => { await this.game.controls.toggle(); update() })
    }

    setRadio()
    {
        const element = this.element.querySelector('.js-radio-toggle')
        const text = element.querySelector('span')
        this.game.radio.onChange(() => { text.textContent = this.game.radio.title })
        element.addEventListener('click', () => { this.game.radio.next() })
    }

    setWeather()
    {
        const element = this.element.querySelector('.js-weather-toggle')
        const text = element.querySelector('span')
        this.game.menu.items.get('options').events.on('open', () => { text.textContent = this.game.climate.title })
        element.addEventListener('click', () => { this.game.climate.toggle(); text.textContent = this.game.climate.title })
    }

    // Only where the phone can do it
    setHaptics()
    {
        const { haptics } = this.game
        const row = this.element.querySelector('.js-haptics-row')
        if(!haptics.isSupported)
            return row.remove()
        const element = row.querySelector('button')
        const text = element.querySelector('span')
        const update = () => { text.textContent = haptics.isOn ? 'On' : 'Off' }
        update()
        element.addEventListener('click', () => { haptics.toggle(); update() })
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
            if(this.game.quality.isWebGL)
            {
                element.querySelector('span').textContent = 'WebGL'
                element.querySelector('.js-tooltip').textContent = 'The fastest on this device'
                return
            }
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