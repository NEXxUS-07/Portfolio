import { Color } from 'three/webgpu'
import { Game } from './Game.js'
import { lerp } from './utilities/maths.js'

const STORAGE_KEY = 'ride-weather'

// One turn is seven minutes, read from the clock: everyone has the same sky at the same moment
const SKIES = [
    { name: 'clear', seconds: 130 },
    { name: 'rain', seconds: 80 },
    { name: 'thunder', seconds: 90 },
    { name: 'clear', seconds: 60 },
    { name: 'rain', seconds: 60 }
]
const LENGTH = SKIES.reduce((sum, { seconds }) => sum + seconds, 0)
const FADE = 14             // Seconds from one to the next

const VALUES = {
    rain: { temperature: 16, humidity: 0.75, clouds: 0.35, wind: 0.3, rain: 0.3, snow: - 1, electricField: 0 },
    thunder: { temperature: 15, humidity: 1, clouds: 1, wind: 0.75, rain: 0.5, snow: - 1, electricField: 0.12 },
    fair: { rain: 0, snow: - 1, electricField: 0, clouds: - 0.4 }
}
const LOCAL = {
    rain: { humidity: 1, clouds: 1, wind: 0.6, rain: 0.9, snow: - 1, electricField: 0 },
    wind: { wind: 1.4, clouds: 0.6 }
}
const FLASH = new Color('#dfe6ff'), SNOW = new Color('#e2e4ff')

/**
 * Light rain and thunderstorms that come and go. It only sets the numbers: the wind, the grass, the rain and the sounds
 * already follow Weather.js. The lightning that
 * hunts the rider is in World/Lightnings.js.
 */
export class Climate
{
    constructor()
    {
        this.game = Game.getInstance()
        this.isLiving = true
        try { this.isLiving = localStorage.getItem(STORAGE_KEY) !== 'clear' } catch(error) {}
        this.amounts = { rain: 0, thunder: 0 }
        this.flash = 0
        this.forced = null
        this.sky = null
        this.isCalm = matchMedia('(prefers-reduced-motion: reduce)').matches
        this.game.climate = this
        for(const button of this.game.domElement.querySelectorAll('[data-story]'))
            button.addEventListener('click', async () => { button.blur(); this.game.menu.close(); (await import('./Story.js')).Story.open() })
        for(const button of this.game.domElement.querySelectorAll('[data-party]'))
            button.addEventListener('click', async () => { button.blur(); this.game.menu.close(); this.game.reveal.skip?.(); (await import('./Party/Party.js')).Party.open() })
        // There before it is pressed: loaded while the island opens
        const ready = async () =>
        {
            try { (await import('./Party/Party.js')).Party.get(); await import('./World/OffroadPanel.js') } catch(error) {}
        }
        this.game.warmup.whenReady.then(() => { setTimeout(ready, 200) })
        this.setHint()
        // Link of a friend: #join=12345
        addEventListener('hashchange', () => { this.wantsParty = true })
        this.wantsParty = true
        this.follow(true)
        this.game.ticker.events.on('tick', () => { this.update() }, 7)
    }

    get title()
    {
        return this.isLiving ? 'Living' : 'Always clear'
    }

    toggle()
    {
        this.isLiving = !this.isLiving
        try { localStorage.setItem(STORAGE_KEY, this.isLiving ? 'living' : 'clear') } catch(error) {}
    }

    getSky()
    {
        if(!this.isLiving)
            return 'clear'
        if(this.forced)
            return this.forced
        let time = Date.now() / 1000 % LENGTH
        return SKIES.find(({ seconds }) => (time -= seconds) < 0).name
    }

    follow(isNow = false)
    {
        const sky = this.getSky()
        const step = isNow ? 1 : this.game.ticker.delta / FADE
        for(const name in this.amounts)
            this.amounts[name] += Math.max(- step, Math.min(step, (sky === name ? 1 : 0) - this.amounts[name]))
        if(sky !== this.sky)
        {
            this.sky = sky
            if(!isNow)
                this.isNews = true
        }
    }

    // Called by each value of Weather.js, after the regions
    apply(name, value)
    {
        const { amounts, local } = this
        // Cloudburst and wind of the mountain, see World/Hazards.js
        if(local?.rain && LOCAL.rain[name] !== undefined)
            return lerp(value, LOCAL.rain[name], local.rain)
        if(local?.wind && LOCAL.wind[name] !== undefined)
            return lerp(value, LOCAL.wind[name], local.wind)
        if(!this.isLiving)
            return VALUES.fair[name] ?? value
        const { desert } = this.game.weather.biomes
        for(const sky in amounts)
        {
            if(!amounts[sky])
                continue
            let target = VALUES[sky][name]
            // The canyon stays dry, even in a storm
            if(name === 'rain')
                target *= 1 - desert.strength
            value = lerp(value, target, amounts[sky])
        }
        return value
    }

    // Called by Fog.js: the storm greys the view
    applyFog({ colorA, colorB, near, far })
    {
        const { worlds, plane } = this.game
        if(worlds?.current)
            return
        const high = plane?.isActive ? 0.35 : 1
        const wet = Math.max(this.amounts.rain * 0.4, this.amounts.thunder * 0.9, this.local?.rain ?? 0) * high
        if(wet > 0.005)
        {
            for(const { value } of [ colorA, colorB ])
            {
                const grey = value.r * 0.3 + value.g * 0.5 + value.b * 0.2
                value.setRGB(lerp(value.r, grey * 0.72, wet * 0.5), lerp(value.g, grey * 0.78, wet * 0.5), lerp(value.b, grey, wet * 0.5))
            }
            far.value *= 1 - wet * 0.12
        }
        // Blown snow
        const { wind = 0 } = this.local ?? {}
        if(wind > 0.01)
        {
            colorA.value.lerp(SNOW, wind * 0.5)
            colorB.value.lerp(SNOW, wind * 0.5)
            far.value *= 1 - wind * 0.3
        }
        if(this.flash > 0.01)
        {
            colorA.value.lerp(FLASH, this.flash * 0.6)
            colorB.value.lerp(FLASH, this.flash * 0.45)
        }
    }

    // Light of a lightning in the sky, soft and never twice in a row
    strike()
    {
        if(this.isCalm || this.game.ticker.elapsed - (this.lastStrike ?? - 9) < 1.2)
            return
        this.lastStrike = this.game.ticker.elapsed
        this.flash = 1
    }

    tell()
    {
        const { notifications, inputs, reveal, worlds } = this.game
        this.isNews = false
        const text = { rain: [ 'Light rain', 'The ground is wet and shiny' ], thunder: [ 'Thunderstorm', 'Lightning hunts you: turn away from the blue ring' ] }[this.sky]
        if(!text || reveal.step < 2 || worlds.current || !inputs.filters.has('wandering'))
            return
        notifications.show(`<div class="top"><div class="title">${text[0]}</div></div><div class="bottom"><div class="description">${text[1]}</div></div>`, 'achievement', 3, null, 'climate')
    }

    // Some seconds after the landing: a small banner of all games, and their button blinks
    setHint()
    {
        const { domElement } = this.game
        this.hint = { element: domElement.querySelector('.js-party-hint'), trigger: domElement.querySelector('.js-games-trigger'), time: 0, state: 'waiting' }
        domElement.querySelector('.js-party-hint-close').addEventListener('click', () => { this.endHint() })
        for(const button of domElement.querySelectorAll('[data-party], [data-games]'))
            button.addEventListener('click', () => { this.endHint() })
        for(const button of domElement.querySelectorAll('[data-games]'))
            button.addEventListener('click', async () => { button.blur(); this.game.menu.close(); (await import('./GamesPanel.js')).GamesPanel.show(button.dataset.games || null) })
    }

    endHint()
    {
        this.hint.state = 'done'
        this.hint.element.classList.remove('is-visible')
        this.hint.trigger.classList.remove('is-calling')
    }

    updateHint()
    {
        const { hint, game } = this
        const { filters } = game.inputs
        if(hint.state === 'done' || game.reveal.step !== 2)
            return
        if(game.party?.isOn || game.story?.isActive)
            return this.endHint()
        // Not in the middle of something else
        const isFree = !game.daily.run && game.worlds.canMove && !game.worlds.current && (filters.has('wandering') || !filters.size)
        if(hint.state === 'waiting')
        {
            if(isFree)
                hint.time += game.ticker.delta
            // On a phone the first ride explains the buttons meanwhile, at the bottom: a little later then
            if(hint.time < (game.guide.isActive ? 15 : 12))
                return
            hint.state = 'shown'
            hint.time = 0
            hint.element.classList.add('is-visible')
            hint.trigger.classList.add('is-calling')
        }
        else if((hint.time += game.ticker.delta) > 30 || !isFree)
            this.endHint()
    }

    async answerLink()
    {
        this.wantsParty = false
        const room = location.hash.match(/join=([1-9]\d{4})(?!\d)/)?.[1]
        if(!room)
        {
            // The connection or the page was gone in the middle of a ride with friends
            if(!this.wasAsked && (await import('./Party/Seat.js')).getSeat())
                (await import('./Party/Party.js')).Party.get().offerSeat()
            this.wasAsked = true
            return
        }
        const game = location.hash.match(/play=(moto|crown|drag|trail(?:-(?:peak|amazon|safari|redrock))?)\b/)?.[1]
        // Reloading doesn't ask again
        history.replaceState(null, '', location.pathname + location.search)
        const { Party } = await import('./Party/Party.js')
        if(game && Party.get().name)
            Party.get().come(room, game)
        else
            Party.open(room)
    }

    update()
    {
        this.updateHint()
        if(this.wantsParty && this.game.reveal.step === 2)
            this.answerLink()

        const { ticker, world } = this.game
        this.follow()
        if(this.isNews)
            this.tell()
        this.flash = Math.max(0, this.flash - ticker.delta * 2.4)
        if(world.neonKit?.wetness)
            world.neonKit.wetness.value = Math.max(this.amounts.rain * 0.6, this.amounts.thunder)
    }
}
