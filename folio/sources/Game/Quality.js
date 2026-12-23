import { Events } from './Events.js'
import { Game } from './Game.js'

// How much the graphics cost. Each step has a budget of pixels, and the picture is
// scaled inside that budget. It starts from a guess about the device, then follows the
// measured frame rate and remembers what worked for the next visit.
export class Quality
{
    static STORAGE_KEY = 'ride-graphics'

    // The two settings of folio-2025: High on computers, Low on phones
    static TIERS = [
        { name: 'Low',  ratio: 2, pixels: 2.1e6, shadows: 512, focus: false },
        { name: 'High', ratio: 2, pixels: 8.3e6, shadows: 2048, focus: true }
    ]

    // Phones, as in folio-2025, leave out the soft top and bottom: it reads the picture 25 times for every pixel
    static MOBILE_TIERS = [
        { name: 'Low',  ratio: 2, pixels: 2.1e6, shadows: 512, focus: false },
        { name: 'High', ratio: 2, pixels: 3.5e6, shadows: 1024, focus: false }
    ]

    constructor()
    {
        this.game = Game.getInstance()

        this.events = new Events()

        this.isMobile = /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent))

        // Android phones draw much faster with WebGL (106 images per second against 59 on a real one), computers are sharper with WebGPU.
        // #webgl or #webgpu in the address to compare both
        this.isTest = /webgl|webgpu/i.test(location.hash)
        this.isWebGL = /webgl/i.test(location.hash) || (/Android/i.test(navigator.userAgent) && !/webgpu/i.test(location.hash))

        // Kind of device. Doesn't change: framing and simulation depend on it
        this.level = this.isMobile ? 1 : 0

        let saved = {}
        try { saved = JSON.parse(localStorage.getItem(Quality.STORAGE_KEY)) || {} } catch(error) {}
        const isTier = (value) => Number.isInteger(value) && value >= 0 && value < Quality.TIERS.length

        // Choices of older versions had other steps
        if(saved.version === 3)
            saved.scale = null      // Measured with a heavier picture
        else if(saved.version === 4)
        {
            // Computers may have learned from a comparison with the slower way of drawing
            if(!this.isMobile)
                saved.scale = saved.learned = null
        }
        else if(saved.version !== 5)
            saved = {}

        // Low or High picked by the visitor stays. Until then it follows the device. Sharpness always follows the frame rate
        this.isAuto = !isTier(saved.choice)
        this.tier = this.isAuto ? (isTier(saved.learned) ? saved.learned : this.guess()) : saved.choice
        this.scale = saved.scale >= 0.45 && saved.scale <= 1 ? saved.scale : this.isMobile ? 0.75 : 1     // Phones start light and get sharper
        this.best = this.isMobile ? 0 : 1           // Never goes above by itself

        // Smooth edges are chosen once: changing them rebuilds every shader
        this.samples = this.tier === 1 && !this.isMobile && window.devicePixelRatio < 1.5 ? 4 : 0
    }

    get settings()
    {
        return (this.isMobile ? Quality.MOBILE_TIERS : Quality.TIERS)[this.tier]
    }

    guess()
    {
        const cores = navigator.hardwareConcurrency || 4
        if(this.isMobile)
            return 0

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
        return 1
    }

    getPixelRatio(width, height)
    {
        const { ratio, pixels } = this.settings
        const max = Math.min(window.devicePixelRatio, ratio, Math.sqrt(pixels / Math.max(1, width * height)))
        return Math.max(0.45, max * this.scale)
    }

    choose(tier)
    {
        this.isAuto = false
        this.isSteady = false
        this.state = null
        this.rest = 8
        this.isLimited = this.isTrying = false
        this.set(tier, 1)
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
        this.save()
    }

    save()
    {
        if(this.isTest)
            return
        try { localStorage.setItem(Quality.STORAGE_KEY, JSON.stringify({ [this.isAuto ? 'learned' : 'choice']: this.tier, scale: this.scale, version: 5 })) } catch(error) {}
    }

    // Still too slow for every image of the screen: an even rhythm looks smoother than a changing one
    setSteady(frame)
    {
        if(!this.isMobile || frame <= 1 / 34)
            return
        // One slow moment isn't enough
        this.slow = (this.slow ?? 0) + 1
        if(this.slow < 3)
            return
        this.slow = 0
        this.isSteady = true
        this.steadyTime = 0
        this.rest = Math.min((this.rest ?? 8) * 2, 90)
    }

    // Called every frame with the real time between two frames
    follow(delta)
    {
        if(this.isSteady)
        {
            // It may have been a hot phone or a heavy place: try all the images again, less and less often
            this.steadyTime += Math.min(delta, 0.1)
            if(this.steadyTime < this.rest)
                return
            this.isSteady = false
            this.slow = 2
            this.state = null
            this.isTrying = true
        }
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
            // The try failed: back to the even rhythm, with the same picture
            if(this.isTrying)
            {
                this.isTrying = false
                this.setSteady(frame)
                if(this.isSteady)
                    return
            }

            // The processor is the limit, not the pixels
            if(this.isLimited)
                return this.setSteady(frame)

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
            {
                // Fewer pixels didn't help, so they can come back
                this.isLimited = this.isMobile
                if(this.isLimited && this.scale < 0.7)
                    change(this.tier, 0.7)
                return
            }

            const strong = frame > 1 / 32
            if(this.scale > 0.75 && !strong)
                change(this.tier, Math.max(0.6, this.scale - 0.15))
            else if(this.isAuto && this.tier > 0)
                change(this.tier - 1, 1)
            else if(this.scale > 0.45)
                change(this.tier, Math.max(0.45, this.scale - 0.15))
            else
                this.setSteady(frame)
            return
        }

        this.slow = 0
        this.isTrying = false
        this.isLimited = false
        state.before = null
        state.stuck = 0
        state.calm += time

        // Steady for a while: try a bit sharper, less and less often when it fails
        if(state.tried && state.calm > 6)
            state.tried = null
        const isResting = (this.game.physicalVehicle?.xzSpeed ?? 0) < 1
        if((isResting || this.scale < 0.7) && state.failures < 2 && !state.tried && state.calm > 8 * (1 + state.failures * 4))
        {
            const now = { tier: this.tier, scale: this.scale }
            if(this.scale < 1)
                change(this.tier, Math.min(1, this.scale + 0.15))
            else if(this.isAuto && this.tier < this.best && state.failures === 0)
                change(this.tier + 1, 0.85)
            else
                return
            state.tried = now
        }
    }
}
