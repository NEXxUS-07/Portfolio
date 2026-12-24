import { Events } from './Events.js'
import { Game } from './Game.js'

// Seconds to settle, and gap between two images of a fast screen
const SETTLE = { time: 20, fast: 1 / 100 }

// How much the graphics cost. Each step has a budget of pixels, and the picture is scaled inside that budget.
// It starts from a guess about the device and settles during the first seconds of riding. Then it holds: Low and High
// never change by themselves again, and sharpness only goes down when the ride has been slow for a while.
// What worked is remembered for the next visit.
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
        else if(saved.version !== 5 && saved.version !== 6)
            saved = {}

        // Low or High picked by the visitor stays. Until then it follows the device. Sharpness always follows the frame rate
        this.isAuto = !isTier(saved.choice)
        this.tier = this.isAuto ? (isTier(saved.learned) ? saved.learned : this.guess()) : saved.choice
        this.scale = saved.scale >= 0.45 && saved.scale <= 1 ? saved.scale : this.isMobile ? 0.75 : 1     // Phones start light and get sharper
        this.isHalf = saved.isHalf === true         // Fast screen that can't be followed: every second image, always
        this.isLimited = false
        this.canRise = true
        this.rests = [ 45, 240 ]                    // Seconds before trying all the images again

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
        this.isSteady = this.isLimited = this.isHalf = false
        this.canRise = true
        this.state = null
        this.next = null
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
        try { localStorage.setItem(Quality.STORAGE_KEY, JSON.stringify({ [this.isAuto ? 'learned' : 'choice']: this.next?.tier ?? this.tier, scale: this.next?.scale ?? this.scale, isHalf: !!this.isHalf, version: 6 })) } catch(error) {}
    }

    // Seconds between two images. 0 is as fast as the screen
    get rhythm()
    {
        return this.isSteady ? 1 / 30 : this.isHalf && this.period < SETTLE.fast ? this.period * 2 : 0
    }

    // Called for every image of the screen, drawn or not: the shortest usual gap is the speed of the screen
    watch(delta)
    {
        if(delta <= 0 || delta > 0.1)
            return
        const gaps = this.gaps ??= []
        gaps.push(delta)
        if(gaps.length < 90)
            return
        gaps.sort((a, b) => a - b)
        const period = gaps[18]
        this.period = Math.min(this.period ?? Infinity, period)
        gaps.length = 0
    }

    // Still too slow for every image of the screen: an even rhythm looks smoother than a changing one
    setSteady(frame)
    {
        if(frame <= 1 / 34)
            return
        this.isSteady = true
        this.steadyTime = 0
    }

    // Called every frame with the real time between two frames
    follow(delta)
    {
        if(this.isSteady)
        {
            // It may have been a hot phone or a heavy place: try all the images again, but only twice
            this.steadyTime += Math.min(delta, 0.1)
            if(!this.rests.length || this.steadyTime < this.rests[0])
                return
            this.rests.shift()
            this.isSteady = false
            this.state.deltas.length = 0
            this.state.wait = 0.5
        }
        const state = this.state ??= { deltas: [], wait: 1.5, age: 0, slow: 0, calm: 0, uneven: 0, stuck: 0 }

        // Loading, or back from another tab
        if(delta > 1)
        {
            state.wait = 1
            state.deltas.length = 0
            return
        }
        state.age += delta
        if((state.wait -= delta) > 0)
            return

        state.deltas.push(delta)
        const time = state.deltas.reduce((sum, value) => sum + value, 0)
        if(time < 0.9 || state.deltas.length < 6)
            return
        const { length } = state.deltas
        const frame = state.deltas.sort((a, b) => a - b)[Math.floor(length * 0.6)]
        const late = this.period ? state.deltas.filter(value => value > this.period * 1.5).length / length : 0
        state.deltas.length = 0
        const isSettling = state.age < SETTLE.time
        const change = (tier, scale) =>
        {
            state.before = frame
            state.calm = state.slow = 0
            state.wait = 0.6
            this.set(tier, scale)
        }

        // Screens of 120 images and more: 84, then 110, then 95 feels worse than 60 all the time
        if(!this.isHalf && this.period < SETTLE.fast)
        {
            state.uneven = late > 0.12 ? state.uneven + 1 : 0
            if(state.uneven >= 3)
            {
                this.isHalf = true
                state.wait = 0.5
                this.save()
                return
            }
        }

        if(frame > 1 / 48)
        {
            state.calm = 0
            state.slow++

            // The last step up was too much
            if(state.tried)
            {
                const { tried } = state
                state.tried = null
                this.canRise = false
                return change(this.tier, tried)
            }

            // One slow moment isn't a reason to change the picture
            if(state.slow < (isSettling ? 1 : 4))
                return

            // The processor is the limit, not the pixels
            if(this.isLimited)
                return state.slow >= 3 && this.setSteady(frame)

            // Two steps down that changed nothing: the limit is elsewhere (battery saver, 30 Hz screen)
            if(state.before)
                state.stuck = frame > state.before * 0.93 ? state.stuck + 1 : 0
            if(state.stuck >= 2)
            {
                // Fewer pixels didn't help, so they can come back
                this.isLimited = true
                this.canRise = false
                if(this.scale < 0.7)
                    change(this.tier, 0.7)
                return
            }

            const isStrong = frame > 1 / 32
            if(this.isAuto && this.tier > 0 && (isStrong || this.scale <= 0.6))
            {
                if(isSettling)
                    return change(this.tier - 1, 1)
                // Too late to change everything: the next visit starts there
                this.next = { tier: this.tier - 1, scale: 1 }
                this.save()
            }
            if(this.scale > 0.45)
                change(this.tier, Math.max(0.45, this.scale - (isStrong ? 0.25 : 0.15)))
            else if(state.slow >= 3)
                this.setSteady(frame)
            return
        }

        state.slow = state.stuck = 0
        state.before = null
        state.calm += time
        this.isLimited = false
        if(state.tried && state.calm > 3)
            state.tried = null

        // A bit sharper: at the start while the bike rests, or for the next visit after a long smooth ride
        if(this.scale >= 1 || !this.canRise)
            return
        const isResting = (this.game.physicalVehicle?.xzSpeed ?? 0) < 1
        if(isSettling && isResting && !state.tried && state.calm > 2.5)
        {
            state.tried = this.scale
            change(this.tier, Math.min(1, this.scale + 0.15))
        }
        else if(!isSettling && !this.next && state.calm > 60)
        {
            this.next = { tier: this.tier, scale: Math.min(1, this.scale + 0.1) }
            this.save()
        }
    }
}
