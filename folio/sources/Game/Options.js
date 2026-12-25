import { Controls } from './Inputs/Controls.js'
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
            else if(target === 60)
                tooltip.textContent = 'Cooler, and easy on the battery'
            else if(target)
                tooltip.textContent = 'Smoothest. Needs a strong device'
            else
                tooltip.textContent = real < wanted - 2 ? 'Follows your device: as even as it can' : 'Follows your device'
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

        this.setFriends()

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

    // Saved friends, and a way to delete them. Below the row, over the whole width
    setFriends()
    {
        const { ticker } = this.game
        const button = this.element.querySelector('.js-friends-row button'), row = this.element.querySelector('.js-friends-list'), cell = row.querySelector('td')
        const refresh = () =>
        {
            const { list } = this.game.friends
            button.querySelector('span').textContent = list.length ? `${list.length} saved` : 'None'
            button.classList.toggle('is-disabled', !list.length)
            if(!list.length)
                toggle(false)
            const key = list.map(({ id, n }) => id + n).join()
            if(key === this.friendsKey)
                return
            this.friendsKey = key
            cell.replaceChildren(...list.map(({ id, n }) =>
            {
                const item = document.createElement('div'), name = document.createElement('strong'), remove = document.createElement('button')
                item.className = 'friend'
                name.textContent = n
                remove.type = 'button'
                remove.className = 'button is-small'
                remove.textContent = 'Delete'
                remove.setAttribute('aria-label', `Delete ${n} from your friends`)
                remove.addEventListener('click', async () =>
                {
                    remove.blur()
                    // Two taps: the first may be a slip
                    if(!remove.classList.contains('is-sure'))
                    {
                        remove.classList.add('is-sure')
                        remove.textContent = 'Sure?'
                        setTimeout(() => { remove.classList.remove('is-sure'); if(remove.textContent === 'Sure?') remove.textContent = 'Delete' }, 3500)
                        return
                    }
                    remove.disabled = true
                    remove.textContent = '…'
                    try
                    {
                        await this.game.friends.ask('remove', { friend: id })
                        item.classList.add('is-leaving')
                        setTimeout(() => { this.game.friends.forget(id) }, 260)
                    }
                    catch(error)
                    {
                        remove.disabled = false
                        remove.textContent = 'Try again'
                    }
                })
                item.append(name, remove)
                return item
            }))
        }
        const toggle = (isOpen) =>
        {
            row.classList.toggle('is-open', isOpen)
            button.setAttribute('aria-expanded', String(isOpen))
        }
        button.addEventListener('click', () =>
        {
            if(!this.game.friends.list.length)
                return
            toggle(!row.classList.contains('is-open'))
            if(row.classList.contains('is-open'))
                row.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
        })
        // The friends are made after the options
        ticker.wait(2, () =>
        {
            this.game.friends.events.on('change', refresh)
            refresh()
        })
    }
}
