import { Events } from './Events.js'
import { Game } from './Game.js'
import { clamp } from './utilities/maths.js'

// Seconds to settle, and gap between two images of a fast screen
const SETTLE = { time: 20, fast: 1 / 85 }
const RETRY = 3 * 24 * 3600 * 1000      // Milliseconds

// How much the graphics cost. Each step has a budget of pixels, and the picture is scaled inside that budget.
// It starts from a guess about the device and settles during the first seconds of riding. Then it holds: Low and High
// never change by themselves again, and sharpness only goes down when the ride has been slow for a while.
// What worked is remembered for the next visit.
export class Quality
{
    static STORAGE_KEY = 'ride-graphics'

    // Two settings: High on computers, Low on phones
    static TIERS = [
        { name: 'Low',  ratio: 2, pixels: 2.1e6, shadows: 512, focus: false },
        { name: 'High', ratio: 2, pixels: 8.3e6, shadows: 2048, focus: true }
    ]

    // Phones leave out the soft top and bottom: it reads the picture 25 times for every pixel
    static MOBILE_TIERS = [
        { name: 'Low',  ratio: 2, pixels: 2.1e6, shadows: 512, focus: false },
        { name: 'High', ratio: 2, pixels: 3.5e6, shadows: 1024, focus: false }
    ]

    // Images per second to pick from. 0 is up to 90: the most the screen and the device can hold
    static RATES = [ 0, 60, 90 ]
    static RATE_NAMES = [ 'Auto', 'Medium', 'High' ]
    static AUTO = 90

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
        else if(![ 5, 6, 7, 8, 9 ].includes(saved.version))
            saved = {}
        // Learned while the island was still being prepared: too careful
        else if(saved.version === 8)
            saved.scale = null

        // Low or High picked by the visitor stays. Until then it follows the device. Sharpness always follows the frame rate
        this.isAuto = !isTier(saved.choice)
        this.tier = this.isAuto ? (isTier(saved.learned) ? saved.learned : this.guess()) : saved.choice
        // Phones start light and get sharper. The last bit is hard to see on their small pixels, but it makes them hot
        this.most = this.isMobile ? 0.74 : 1
        this.scale = saved.scale >= 0.45 && saved.scale <= 1 ? Math.min(saved.scale, this.most) : this.isMobile ? 0.7 : 1
        // Fast screens: all the images, or every second, third or fourth one when the device can't follow. Tried again after a few days
        const isRecent = saved.version === 9 && Date.now() - saved.date < RETRY
        this.divider = isRecent && saved.divider >= 1 && saved.divider <= 4 ? saved.divider : 1
        this.date = this.divider > 1 ? saved.date : null
        // Phones, when the processor is the limit: small things far away are left out, in two steps
        this.light = this.isMobile && isRecent && [ 1, 2 ].includes(saved.light) ? saved.light : 0
        if(this.light)
            this.date = saved.date
        // Picked by the visitor: held, and sharpness gives way instead. "isCalm" is the 60 of older visits
        this.target = [ 60, 90 ].includes(saved.target) ? saved.target : saved.isCalm === true && !saved.target ? 60 : 0
        // Auto on phones holds 60, and goes up once where the phone has a lot of room
        this.isFast = !this.isMobile || isRecent && saved.isFast === true
        this.isFastTried = isRecent && saved.isFastTried === true
        // 90 was picked, but this phone calculates too long for it: an even 60 until the next try
        this.isHeavy = this.isMobile && isRecent && saved.isHeavy === true
        this.room = 0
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
        // In the garage only the bike is drawn: as sharp as the screen, within reason
        if(this.isShowroom)
            return Math.max(max * this.scale, Math.min(window.devicePixelRatio, 2, Math.sqrt(2600000 / Math.max(1, width * height))))
        return Math.max(0.45, max * this.scale)
    }

    choose(tier)
    {
        this.isAuto = false
        this.isSteady = this.isLimited = false
        this.divider = 1
        this.light = 0
        this.date = null
        this.canRise = true
        this.state = null
        this.next = null
        this.set(tier, this.isMobile && tier === 0 ? this.most : 1)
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
        try { localStorage.setItem(Quality.STORAGE_KEY, JSON.stringify({ [this.isAuto ? 'learned' : 'choice']: this.next?.tier ?? this.tier, scale: this.next?.scale ?? this.scale, divider: this.divider, light: this.light, date: this.date ?? (this.isFastTried || this.isHeavy ? Date.now() : null), target: this.target, isFast: this.isFast, isFastTried: this.isFastTried, isHeavy: this.isHeavy, version: 9 })) } catch(error) {}
    }

    // What is really held of the wish
    get goal()
    {
        return this.target === 90 && this.isHeavy ? 60 : this.target
    }

    // Seconds between two images. 0 is as fast as the screen
    get rhythm()
    {
        if(this.isSteady || this.isIdle)
            return 1 / 30
        if(!(this.period < SETTLE.fast))
            return 0
        const { step } = this
        if(this.isUneven)
            return 1 / (this.goal || Quality.AUTO)
        return step > 1 ? this.period * step : 0
    }

    // One of how many images of the screen is drawn
    get step()
    {
        return this.goal ? this.getDivider(this.goal) : Math.max(this.divider, this.getDivider(this.isFast ? Quality.AUTO : 60))
    }

    // 90 on a screen of 120: three images out of four. 60 on a screen of 90: two out of three
    get isUneven()
    {
        const shown = this.hertz / this.step
        return this.goal === 60 ? shown > 80 : shown > 100
    }

    // A screen can only leave out whole images. The nearest even rhythm, rather a bit faster than much slower
    getDivider(target)
    {
        const { hertz } = this
        let best = 1
        for(let divider = 2; hertz / divider >= target * 0.8; divider++)
            if(Math.abs(hertz / divider - target) < Math.abs(hertz / best - target))
                best = divider
        return best
    }

    // Milliseconds of calculation for one image, without its rare jumps
    setWork(time)
    {
        this.work = this.work ? this.work + (Math.min(time, this.work * 2) - this.work) * 0.05 : time
    }

    // The calculation takes nearly all the time there is: fewer pixels wouldn't help
    get isBusy()
    {
        // On a real phone 7 of 16 milliseconds were enough to miss images: the system and the driver need the rest
        return this.work > (this.rhythm || this.period || 1 / 60) * 1000 * (this.isMobile ? 0.42 : 0.62)
    }

    setLight()
    {
        if(!this.isMobile || this.light >= 2 || !this.isBusy)
            return false
        this.light++
        this.date = Date.now()
        this.save()
        return true
    }

    // Images per second of the screen, among the usual ones
    get hertz()
    {
        const real = 1 / (this.period ?? 1 / 60)
        return [ 30, 48, 60, 72, 75, 90, 100, 120, 144, 165, 180, 200, 240, 360 ].reduce((best, value) => Math.abs(value - real) < Math.abs(best - real) ? value : best)
    }

    get rate()
    {
        return this.rhythm ? Math.round(this.hertz * (this.period ?? 1 / 60) / this.rhythm) : this.hertz
    }

    chooseRate(target)
    {
        this.target = target
        this.isHeavy = false
        // Worth a new try with everything
        this.isFastTried = false
        this.isFast = !this.isMobile
        this.room = 0
        this.divider = 1
        this.light = 0
        this.date = null
        this.isSteady = this.isLimited = false
        this.canRise = true
        this.frame = null
        this.state = null
        this.save()
        this.events.trigger('change')
    }

    // The least sharpness a fast rhythm may cost: a picture as fine as the screen counts more than its speed
    get sharpEnough()
    {
        const { width, height } = this.game.viewport
        const whole = this.getPixelRatio(width, height) / this.scale
        return clamp((this.isMobile ? 1.1 : Math.min(1.25, window.devicePixelRatio)) / whole, 0.6, 1)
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
        {
            // Between 30 and 60 on a fast screen: 40 even ones
            if(this.period < SETTLE.fast && this.step < 4 && this.period * (this.step + 1) < 1 / 38)
            {
                this.divider = this.step + 1
                this.date = Date.now()
                this.state = null
                this.save()
            }
            return
        }
        this.isSteady = true
        this.steadyTime = 0
    }

    // The visitor picked the images per second: details and sharpness give way until they are reached
    hold(frame, state, change)
    {
        state.calm = 0
        state.tried = null
        state.behind = (state.behind ?? 0) + 1
        if(state.behind < 2 || state.isVain)
            return
        state.behind = 0
        this.canRise = false
        // 11 milliseconds for one image, and half of them already gone before anything is drawn. 45, then 70, then 50 feels
        // much worse than 60 all the time. Fewer pixels wouldn't change it
        if(this.isMobile && this.target === 90 && !this.isHeavy && (this.work > 6 || state.tries >= 2 || this.scale < 0.6))
        {
            this.isHeavy = true
            this.date = Date.now()
            state.wait = 0.6
            state.last = null
            state.vain = 0
            if(state.sharp)
                this.set(this.tier, state.sharp)
            this.save()
            this.events.trigger('change')
            return
        }
        state.tries = (state.tries ?? 0) + 1
        if(this.setLight())
        {
            state.wait = 0.6
            return
        }
        // Fewer pixels twice, and not faster: they come back
        state.vain = state.last && frame > state.last * 0.95 ? (state.vain ?? 0) + 1 : 0
        state.last = frame
        state.sharp ??= this.scale
        if(state.vain >= 2)
        {
            state.isVain = true
            return change(this.tier, state.sharp)
        }
        if(this.scale > 0.49)
            change(this.tier, Math.max(0.45, this.scale - 0.15))
    }

    // A new sharpness builds the picture anew, and on phones that stops the ride for a moment.
    // It waits until nobody sees it: standing still, or behind the curtain of a new place
    get isQuiet()
    {
        return !this.isMobile || !!this.game.overlay?.mesh.visible || (this.game.physicalVehicle?.xzSpeed ?? 0) < 0.6
    }

    // Calls back once the change is made. Without a quiet moment for a long time, a really slow ride is worth one stop
    setLater(tier, scale, frame)
    {
        this.later = { tier, scale, since: performance.now(), isUrgent: frame > (this.rhythm || this.period || 1 / 60) * 1.45 && scale < this.scale }
    }

    applyLater()
    {
        const { later, state } = this
        if(!later)
            return
        const now = performance.now()
        const isDue = later.isUrgent && now - later.since > 6000 && now - (this.lastStop ?? - Infinity) > 45000
        if(!this.isQuiet && !isDue)
            return
        if(!this.isQuiet)
            this.lastStop = now
        this.later = null
        this.changes = (this.changes ?? 0) + 1
        this.set(later.tier, later.scale)
        if(state)
        {
            state.deltas.length = 0
            state.wait = 0.6
        }
    }

    // Called every frame with the real time between two frames
    follow(delta)
    {
        if(this.isHeld)
            return
        this.applyLater()
        // Nobody rides: slower on purpose
        if(this.isIdle)
        {
            if(this.state)
            {
                this.state.deltas.length = 0
                this.state.wait = 0.5
            }
            return
        }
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
        // Long and short gaps on purpose: the average counts
        const { isUneven } = this
        const middle = state.deltas.sort((a, b) => a - b)[Math.floor(length * 0.6)]
        const frame = isUneven ? time / length : middle
        const gaps = state.deltas
        this.frame = frame
        state.deltas = []
        const isSettling = state.age < SETTLE.time
        const change = (tier, scale) =>
        {
            state.before = frame
            state.calm = state.slow = 0
            state.wait = 0.6
            if(this.isQuiet)
            {
                this.changes = (this.changes ?? 0) + 1
                this.set(tier, scale)
            }
            else
                this.setLater(tier, scale, frame)
        }

        // Still waiting for its moment. A ride that is smooth again doesn't need fewer pixels
        if(this.later)
        {
            if(this.later.scale < this.scale && frame < (this.rhythm || this.period || 1 / 60) * 1.05)
                state.calmLater = (state.calmLater ?? 0) + 1
            else
                state.calmLater = 0
            if(state.calmLater >= 6)
            {
                this.later = null
                state.calmLater = 0
            }
            return
        }

        if(this.target && frame > (this.rhythm || this.period || 1 / 60) * 1.12)
            return this.hold(frame, state, change)

        // Auto on a phone
        if(this.isMobile && !this.target && this.period < SETTLE.fast)
        {
            if(this.isFast && this.divider === 1 && frame > (this.rhythm || this.period) * 1.12)
            {
                if(++this.room >= 2)
                {
                    // Not for this phone: back to an even 60, and it stays
                    this.isFast = false
                    this.room = 0
                    state.wait = 0.6
                    this.save()
                    this.events.trigger('change')
                }
                return
            }
            if(!this.isFast && !this.isFastTried && !this.light && this.divider === 1)
            {
                this.room = this.work < 3.8 ? this.room + time : 0
                if(this.room > 25)
                {
                    this.isFast = this.isFastTried = true
                    this.room = 0
                    state.wait = 0.6
                    this.save()
                    this.events.trigger('change')
                    return
                }
            }
            else if(this.isFast)
                this.room = 0
        }

        // Fast screens: 84 images, then 110, then 95 feels worse than an even number. First a bit less sharp, then fewer images.
        const rhythm = this.rhythm || this.period
        if(this.period < SETTLE.fast && frame < 1 / 40)
        {
            const late = isUneven ? (frame > rhythm * 1.1 ? 0.2 : 0) : gaps.filter(value => value > rhythm + this.period * 0.5).length / length
            state.uneven = late > 0.12 ? state.uneven + 1 : 0
            if(state.uneven >= 3)
            {
                state.uneven = 0
                // Too much to calculate: small things far away are left out first
                const isEnough = !isUneven && this.period * (this.step + 1) < 1 / 58
                if(!isEnough && this.setLight())
                {
                    state.wait = 0.6
                    return
                }
                const least = this.sharpEnough
                if(!state.isFed && !this.isBusy && this.scale > least + 0.04)
                {
                    state.sharp ??= this.scale
                    return change(this.tier, Math.max(least, this.scale - 0.15))
                }
                // Fewer pixels were not enough: they come back
                const wanted = Math.max(this.step + 1, Math.min(4, Math.ceil(frame / this.period - 0.1)))
                if(this.period * wanted <= (late > 0.4 ? 1 / 38 : 1 / 44))
                {
                    this.divider = wanted
                    this.date = Date.now()
                    state.isFed = state.sharp !== undefined        // Fewer pixels may still help at the new rhythm
                    this.isLimited = false
                    return change(this.tier, state.sharp ?? this.scale)
                }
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

            if(this.setLight())
            {
                state.wait = 0.6
                state.slow = 0
                return
            }

            // The processor is the limit, not the pixels: the picture stays sharp. But waiting for the graphics chip looks like
            // calculating too, so fewer pixels come first: a real phone went from 39 to 58 with them, and was held at 30 instead
            this.isLimited ||= this.isMobile && this.isBusy && this.scale <= 0.56
            if(this.isLimited && (this.isBusy || state.stuck >= 2))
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
        if(this.scale >= this.most || !this.canRise)
            return
        const isResting = (this.game.physicalVehicle?.xzSpeed ?? 0) < 1
        if(isSettling && isResting && !state.tried && state.calm > 2.5)
        {
            state.tried = this.scale
            change(this.tier, Math.min(this.most, this.scale + 0.15))
        }
        else if(!isSettling && !this.next && state.calm > 60)
        {
            this.next = { tier: this.tier, scale: Math.min(this.most, this.scale + 0.1) }
            this.save()
        }
    }
}
