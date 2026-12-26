import { Controls } from './Inputs/Controls.js'
import { Game } from './Game.js'
import { Quality } from './Quality.js'
import { DETAILS, GRAPHICS, SHARPNESS } from '../data/graphics.js'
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
        this.setAssists()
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
        const { quality } = this.game, names = Object.keys(GRAPHICS), find = (name) => this.element.querySelector(`.js-${name}`)
        const element = find('quality-toggle'), text = element.querySelector('span'), hint = element.querySelector('.tooltip'), sharp = find('sharp-toggle'), detail = find('detail-toggle')
        const update = () =>
        {
            const { preset, custom } = quality
            text.textContent = GRAPHICS[preset].name
            hint.textContent = GRAPHICS[preset].text
            for(const button of [ sharp, detail ])
                button.closest('tr').hidden = preset !== 'custom'
            sharp.querySelector('span').textContent = `${Math.round(SHARPNESS[custom.sharp] * 100)} %`
            detail.querySelector('span').textContent = DETAILS[custom.detail][0]
        }
        update()

        element.addEventListener('click', () => { quality.choose(names[(names.indexOf(quality.preset) + 1) % names.length]) })
        sharp.addEventListener('click', () => { quality.choose('custom', { sharp: (quality.custom.sharp + 1) % SHARPNESS.length }) })
        detail.addEventListener('click', () => { quality.choose('custom', { detail: (quality.custom.detail + 1) % DETAILS.length }) })
        quality.events.on('change', update)

        // Images per second: a tap or a swipe goes to the next choice, a swipe to the right goes back
        const button = this.element.querySelector('.js-rate-toggle')
        const rateText = button.querySelector('span')
        const tooltip = button.querySelector('.js-tooltip')
        const updateRate = () =>
        {
            const { target, hertz, rate, frame, rhythm, period } = quality
            const real = quality.isSteady ? 30 : rate
            const isShort = frame > (rhythm || period) * 1.2
            const wanted = target || Quality.AUTO
            rateText.textContent = Quality.RATE_NAMES[Quality.RATES.indexOf(target)]
            if(isShort)
                tooltip.textContent = `This device reaches about ${Math.round(1 / frame)} here`
            else if(wanted > hertz * 1.05)
                tooltip.textContent = `Your screen shows ${hertz} at most`
            else if(target === 70)
                tooltip.textContent = 'A bit faster: 70 images per second'
            else if(target)
                tooltip.textContent = 'Smoothest: 90. Needs a strong device'
            else
                tooltip.textContent = real < wanted - 2 ? 'As even as your device can' : 'A steady 60, easy on the battery'
        }
        const move = (step) =>
        {
            const { RATES } = Quality
            quality.chooseRate(RATES[(RATES.indexOf(quality.target) + step + RATES.length) % RATES.length])
        }
        let start = null, isSwiped = false
        button.addEventListener('pointerdown', (event) => { start = event.clientX; isSwiped = false })
        button.addEventListener('pointerup', (event) =>
        {
            const distance = event.clientX - (start ?? event.clientX)
            if(Math.abs(distance) > 24)
            {
                isSwiped = true
                move(distance < 0 ? 1 : - 1)
            }
        })
        button.addEventListener('click', () =>
        {
            if(!isSwiped)
                move(1)
            isSwiped = false
        })
        updateRate()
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

        // Only where there are buttons to touch
        const row = this.element.querySelector('.js-layout-row')
        if(this.game.quality.isMobile)
            row.querySelector('button').addEventListener('click', () => { this.game.layout.open() })
        else
            row.remove()


        const sensitivity = this.element.querySelector('.js-sensitivity-toggle')
        const show = () => { sensitivity.querySelector('span').textContent = Controls.SENSITIVITIES[this.game.controls.level][0] }
        show()
        sensitivity.addEventListener('click', () => { this.game.controls.toggleSensitivity(); show() })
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
        // A controller may come later
        const show = () => { row.style.display = haptics.isSupported ? '' : 'none' }
        show()
        this.game.menu.items.get('options').events.on('open', show)
        const element = row.querySelector('button')
        const text = element.querySelector('span')
        const update = () => { text.textContent = haptics.title }
        update()
        element.addEventListener('click', () => { haptics.toggle(); update() })
    }

    // What helps in a car
    setAssists()
    {
        for(const element of this.element.querySelectorAll('.js-assist-toggle'))
        {
            const { assist } = element.dataset, text = element.querySelector('span')
            this.game.menu.items.get('options').events.on('open', () => { text.textContent = this.game.world.trail.assists[assist] ? 'On' : 'Off' })
            element.addEventListener('click', () => { text.textContent = this.game.world.trail.toggleAssist(assist) ? 'On' : 'Off' })
        }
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

    // Saved friends, and a way to delete them. Below the row, over the whole width
}
