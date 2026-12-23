import { Events } from './Events.js'
import { Game } from './Game.js'

// How much the graphics cost. Each step has a budget of pixels, and the picture is
// scaled inside that budget. "Auto" starts from a guess about the device, then follows
// the measured frame rate and remembers what worked for the next visit.
export class Quality
{
    static STORAGE_KEY = 'ride-graphics'

    static TIERS = [
        { name: 'Low',    ratio: 1,   mobileRatio: 1.25, pixels: 0.95e6, shadows: 512,  grass: 0.45, bloom: false, details: false, blur: false },
        { name: 'Medium', ratio: 1,   mobileRatio: 1.35, pixels: 1.7e6,  shadows: 1024, grass: 0.7,  bloom: true,  details: false, blur: false },
        { name: 'High',   ratio: 1.5, mobileRatio: 2,    pixels: 3.7e6,  shadows: 2048, grass: 1,    bloom: true,  details: true,  blur: false },
        { name: '4K',     ratio: 4,   mobileRatio: 4,    pixels: 3840 * 2160, shadows: 3072, grass: 1, bloom: true, details: true, blur: true, supersample: true }
    ]

    constructor()
    {
        this.game = Game.getInstance()

        this.events = new Events()

        this.isMobile = /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent))

        // Kind of device. Doesn't change: framing and simulation depend on it
        this.level = this.isMobile ? 1 : 0

        let saved = {}
        try { saved = JSON.parse(localStorage.getItem(Quality.STORAGE_KEY)) || {} } catch(error) {}
        const isTier = (value) => Number.isInteger(value) && value >= 0 && value < Quality.TIERS.length

        this.isAuto = !isTier(saved.choice)
        this.scale = 1
        this.tier = this.isAuto ? this.guess() : saved.choice
        this.best = this.isMobile ? 1 : 2           // Auto never goes above
        if(this.isAuto && isTier(saved.learned))
        {
            this.tier = Math.min(saved.learned, this.best)
            this.scale = saved.scale >= 0.6 && saved.scale <= 1 ? saved.scale : 1
        }
        if(/4k/i.test(location.hash))
        {
            this.isAuto = false
            this.tier = 3
        }

        // Smooth edges are chosen once: changing them rebuilds every shader
        this.samples = this.tier >= 2 ? 4 : 0
    }

    get settings()
    {
        return Quality.TIERS[this.tier]
    }

    guess()
    {
        const cores = navigator.hardwareConcurrency || 4
        const memory = navigator.deviceMemory || 8
        if(this.isMobile)
            return cores <= 4 && memory <= 4 && !/iPhone|iPad|Macintosh/.test(navigator.userAgent) ? 0 : 1

        let name = ''
        try
        {
            const context = document.createElement('canvas').getContext('webgl')
            const info = context.getExtension('WEBGL_debug_renderer_info')
            name = context.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : context.RENDERER)
            context.getExtension('WEBGL_lose_context')?.loseContext()
        }
        catch(error) {}

        if(/swiftshader|llvmpipe|basic render|software/i.test(name) || cores <= 2)
            return 0
        return /nvidia|geforce|rtx|quadro|radeon (rx|pro)|apple m\d/i.test(name) ? 2 : 1
    }

    getPixelRatio(width, height)
    {
        const { ratio, mobileRatio, pixels, supersample } = this.settings
        const screen = supersample ? 4 : window.devicePixelRatio
        const max = Math.min(screen, this.isMobile ? mobileRatio : ratio, Math.sqrt(pixels / Math.max(1, width * height)))
        return Math.max(0.45, max * this.scale)
    }

    // null for auto
    choose(tier)
    {
        this.isAuto = tier === null
        this.scale = 1
        this.set(this.isAuto ? this.guess() : tier, 1)
        this.save()
    }

    set(tier, scale = 1)
    {
        const isNew = tier !== this.tier
        this.tier = tier
        this.scale = scale
        if(isNew)
            this.events.trigger('tier', [ tier ])
        this.game.viewport.refresh()
        this.events.trigger('change')
        if(this.isAuto)
            this.save()
    }

    save()
    {
        try { localStorage.setItem(Quality.STORAGE_KEY, JSON.stringify(this.isAuto ? { learned: this.tier, scale: this.scale } : { choice: this.tier })) } catch(error) {}
    }

    // Called every frame with the real time between two frames
    follow(delta)
    {
        if(!this.isAuto)
            return
        const state = this.state ??= { deltas: [], wait: 1.5, calm: 0, tried: null, failures: 0, stuck: 0 }

        // Loading, or back from another tab
        if(delta > 1)
        {
            state.wait = 1
            state.deltas.length = 0
            return
        }
        if((state.wait -= delta) > 0)
            return

        state.deltas.push(delta)
        const time = state.deltas.reduce((sum, value) => sum + value, 0)
        if(time < 0.7 || state.deltas.length < 6)
            return
        const frame = state.deltas.sort((a, b) => a - b)[Math.floor(state.deltas.length * 0.6)]
        state.deltas.length = 0
        const change = (tier, scale) =>
        {
            state.before = frame
            state.calm = 0
            state.wait = 0.6
            this.set(tier, scale)
        }

        if(frame > 1 / 48)
        {
            // The last step up was too much
            if(state.tried)
            {
                const { tier, scale } = state.tried
                state.tried = null
                state.failures++
                return change(tier, scale)
            }

            // Two steps down that changed nothing: the limit is elsewhere (battery saver, 30 Hz screen)
            if(state.before)
                state.stuck = frame > state.before * 0.93 ? state.stuck + 1 : 0
            if(state.stuck >= 2)
                return

            const strong = frame > 1 / 32
            if(this.scale > 0.75 && !strong)
                change(this.tier, Math.max(0.7, this.scale - 0.15))
            else if(this.tier > 0)
                change(this.tier - 1, 1)
            else if(this.scale > 0.6)
                change(0, Math.max(0.6, this.scale - 0.2))
            return
        }

        state.before = null
        state.stuck = 0
        state.calm += time

        // Steady for a while: try a bit sharper, less and less often when it fails
        if(state.tried && state.calm > 6)
            state.tried = null
        const isResting = (this.game.physicalVehicle?.xzSpeed ?? 0) < 1
        if(isResting && state.failures < 2 && !state.tried && state.calm > 8 * (1 + state.failures * 4))
        {
            const now = { tier: this.tier, scale: this.scale }
            if(this.scale < 1)
                change(this.tier, Math.min(1, this.scale + 0.15))
            else if(this.tier < this.best && state.failures === 0)
                change(this.tier + 1, 0.85)
            else
                return
            state.tried = now
        }
    }
}
