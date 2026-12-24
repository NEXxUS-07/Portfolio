import { Color } from 'three/webgpu'
import { Game } from './Game.js'
import { lerp } from './utilities/maths.js'

const STORAGE_KEY = 'ride-weather'

// One turn is ten minutes, read from the clock: everyone has the same sky at the same moment
const SKIES = [
    { name: 'clear', seconds: 150 },
    { name: 'sand', seconds: 90 },
    { name: 'clear', seconds: 80 },
    { name: 'rain', seconds: 90 },
    { name: 'thunder', seconds: 90 },
    { name: 'clear', seconds: 100 }
]
const LENGTH = SKIES.reduce((sum, { seconds }) => sum + seconds, 0)
const FADE = 14             // Seconds from one to the next

const VALUES = {
    sand: { temperature: 34, humidity: 0.05, clouds: 0, wind: 1, rain: 0, snow: - 1, electricField: 0 },
    rain: { temperature: 16, humidity: 0.9, clouds: 0.8, wind: 0.5, rain: 0.8, snow: - 1, electricField: 0 },
    thunder: { temperature: 15, humidity: 1, clouds: 1, wind: 0.85, rain: 1, snow: - 1, electricField: 0.16 },
    fair: { rain: 0, snow: - 1, electricField: 0, clouds: - 0.4 }
}
const SAND = [ new Color('#ff9a3d'), new Color('#d9662b') ]
const FLASH = new Color('#dfe6ff')

/**
 * Sandstorms, rain and thunder that come and go. It only sets the numbers: the wind, the grass, the rain and the sounds
 * already follow Weather.js. Phones get fewer grains and drops.
 */
export class Climate
{
    constructor()
    {
        this.game = Game.getInstance()
        this.isLiving = true
        try { this.isLiving = localStorage.getItem(STORAGE_KEY) !== 'clear' } catch(error) {}
        this.amounts = { sand: 0, rain: 0, thunder: 0 }
        this.dust = 0
        this.flash = 0
        this.forced = null
        this.sky = null
        this.isCalm = matchMedia('(prefers-reduced-motion: reduce)').matches
        this.game.climate = this
        for(const button of this.game.domElement.querySelectorAll('[data-story]'))
            button.addEventListener('click', async () => { button.blur(); this.game.menu.close(); (await import('./Story.js')).Story.open() })
        for(const button of this.game.domElement.querySelectorAll('[data-party]'))
            button.addEventListener('click', async () => { button.blur(); this.game.menu.close(); (await import('./Party/Party.js')).Party.open() })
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
        const { amounts } = this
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

    // Called by Fog.js: the storm closes the view and colours it
    applyFog({ colorA, colorB, near, far })
    {
        const { worlds, plane } = this.game
        if(worlds?.current)
            return
        const high = plane?.isActive ? 0.35 : 1
        const dust = this.dust * high
        if(dust > 0.005)
        {
            const colour = this.colour ??= new Color()
            // Dark at night
            const light = Math.min(1, 0.22 + (colorA.value.r + colorA.value.g + colorB.value.r + colorB.value.g) * 0.4)
            colorA.value.lerp(colour.copy(SAND[0]).multiplyScalar(light), dust * 0.85)
            colorB.value.lerp(colour.copy(SAND[1]).multiplyScalar(light), dust * 0.85)
            near.value *= 1 - dust * 0.55
            far.value *= 1 - dust * 0.4
        }
        const wet = Math.max(this.amounts.rain * 0.7, this.amounts.thunder) * high
        if(wet > 0.005)
        {
            for(const { value } of [ colorA, colorB ])
            {
                const grey = value.r * 0.3 + value.g * 0.5 + value.b * 0.2
                value.setRGB(lerp(value.r, grey * 0.72, wet * 0.5), lerp(value.g, grey * 0.78, wet * 0.5), lerp(value.b, grey, wet * 0.5))
            }
            far.value *= 1 - wet * 0.12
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
        const text = { sand: [ 'Sandstorm', 'Watch the road, the dust hides it' ], rain: [ 'Rain is coming', 'The neon city shines when it is wet' ], thunder: [ 'Thunderstorm', 'Stay away from the lightning' ] }[this.sky]
        if(!text || reveal.step < 2 || worlds.current || !inputs.filters.has('wandering'))
            return
        notifications.show(`<div class="top"><div class="title">${text[0]}</div></div><div class="bottom"><div class="description">${text[1]}</div></div>`, 'achievement', 3, null, 'climate')
    }

    async answerLink()
    {
        this.wantsParty = false
        const room = location.hash.match(/join=([1-9]\d{4})(?!\d)/)?.[1]
        if(!room)
            return
        // Reloading doesn't ask again
        history.replaceState(null, '', location.pathname + location.search)
        ;(await import('./Party/Party.js')).Party.open(room)
    }

    update()
    {
        if(this.wantsParty && this.game.reveal.step === 2)
            this.answerLink()

        const { ticker, weather, world, quality } = this.game
        this.follow()
        if(this.isNews)
            this.tell()
        const { desert, city } = weather.biomes
        this.dust = this.amounts.sand * lerp(0.5 - city.strength * 0.2, 1, desert.strength)
        this.flash = Math.max(0, this.flash - ticker.delta * 2.4)
        this.grains = quality.level === 0 ? 1 : 0.45
        if(world.cityGate?.wetness)
            world.cityGate.wetness.value = Math.max(this.amounts.rain * 0.75, this.amounts.thunder)
    }
}
