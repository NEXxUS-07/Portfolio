import { Game } from './Game.js'
import { clamp } from './utilities/maths.js'

const STORAGE_KEY = 'ride-load'
const WINDOW = 0.5                              // Seconds that are looked at together
const MOST = 4
const KEEP = 3 * 24 * 3600 * 1000               // Milliseconds
const WARM = 300, COOL = 360                    // Seconds: a phone gets warm after so long, and is given so long to cool down

// What each step gives up, from hardly to be seen to clearly. Nothing of it builds a shader or the picture anew, so it can change
// while driving. "small": size over distance below which things are left out, "shadow": drawn for one of how many images,
// "dust": share of the particles, "bed": metres of loose stones around the car
const STEPS = [
    { light: 0, small: 0, shadow: 0, dust: 1, bed: 1, grass: 1 },
    { light: 1, small: 0.004, shadow: 1, dust: 0.75, bed: 0.9, grass: 1 },
    { light: 1, small: 0.008, shadow: 1, dust: 0.55, bed: 0.8, grass: 0.75 },
    { light: 2, small: 0.012, shadow: 2, dust: 0.4, bed: 0.7, grass: 0.55 },
    { light: 2, small: 0.017, shadow: 3, dust: 0.25, bed: 0.6, grass: 0.4 }
]
// Graphics chips that are known to be slow
const WEAK = /mali-(4|t|g3|g5[127]|g6[18])|adreno.{0,6} ([345]\d\d|6[01]\d)\b|powervr|videocore|intel.{0,24}(hd|uhd) graphics|swiftshader|llvmpipe/i

/**
 * The second watch over the speed. Quality.js looks after the sharpness and the rhythm of the images, slowly, as each change of them is
 * felt. This one looks at every half second and takes work away at once: small things far off, shadows, dust, blades of grass. It comes
 * back when there is room again, later each time it was too early
 */
export class Load
{
    constructor()
    {
        this.game = Game.getInstance()
        this.level = 0
        this.least = 0
        this.ridden = 0             // Seconds of riding without a rest
        this.gaps = []
        this.time = 0
        this.behind = 0
        this.calm = 0
        this.patience = 10
        this.isWeak = this.guess()
        this.test = location.hash.match(/load=(\d)/i)?.[1]

        let saved = {}
        try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? {} } catch(error) {}
        const isRecent = Date.now() - saved.date < KEEP && saved.level >= 0 && saved.level <= MOST
        this.level = this.test ? clamp(+ this.test, 0, MOST) : isRecent ? saved.level : this.isWeak ? 2 : 0
        this.game.ticker.events.on('tick', () => { this.update() }, 0)
    }

    guess()
    {
        const { quality } = this.game, memory = navigator.deviceMemory ?? 8, cores = navigator.hardwareConcurrency ?? 8
        if(memory <= 3 || cores <= 4 && quality.isMobile || cores <= 2)
            return true
        let name = ''
        try
        {
            const context = document.createElement('canvas').getContext('webgl'), info = context.getExtension('WEBGL_debug_renderer_info')
            name = context.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : context.RENDERER)
            context.getExtension('WEBGL_lose_context')?.loseContext()
        }
        catch(error) {}
        this.chip = name
        return WEAK.test(name)
    }

    get step()
    {
        return STEPS[this.game.quality.show ? Math.min(1, this.level) : this.level]
    }

    // What holds the images up: the calculation, or the graphics chip
    get limit()
    {
        const { quality } = this.game
        return quality.isBusy ? 'processor' : 'graphics'
    }

    update()
    {
        const now = performance.now(), gap = (now - (this.last ?? now)) / 1000, { quality, reveal, view, warmup } = this.game
        this.last = now
        if(this.test || !gap)
            return
        // Loading, another tab, or nobody rides
        if(gap > 0.4 || reveal?.step !== 2 || warmup && !warmup.isReady || quality.show || quality.isIdle || quality.isHeld || view?.chase?.film)
        {
            this.gaps.length = 0
            this.time = 0
            return
        }
        this.gaps.push(gap)
        this.time += gap
        if(this.time < WINDOW || this.gaps.length < 6)
            return
        this.watchHeat(this.time)
        const { gaps } = this, wanted = Math.max(quality.rhythm || quality.period || 1 / 60, 1 / 120), mean = this.time / gaps.length
        const late = gaps.filter(value => value > wanted * 1.6).length / gaps.length
        this.mean = mean
        this.late = late
        this.gaps = []
        this.time = 0
        const isBehind = mean > wanted * 1.12 || late > 0.14, isFar = mean > wanted * 1.45
        if(isBehind)
        {
            this.calm = 0
            this.behind += isFar ? 2 : 1
            if(this.behind >= 3 && this.level < MOST)
            {
                // It was given back too early
                if(this.raised && now - this.raised < 20000)
                    this.patience = Math.min(240, this.patience * 2.5)
                // Long smooth, and suddenly slow: a hot phone slows its chips down. Less work until it is cool again
                if(quality.isMobile && this.ridden > 150 && now - (this.changed ?? 0) > 60000)
                    this.hotUntil = now + COOL * 1000
                this.raised = null
                this.set(this.level + (isFar ? 2 : 1))
            }
            return
        }
        this.behind = Math.max(0, this.behind - 1)
        this.calm += WINDOW
        // Work left over for the next step? On a phone half of the time belongs to the system
        const room = (quality.work ?? 0) < wanted * 1000 * (quality.isMobile ? 0.34 : 0.5)
        if(this.calm > this.patience && room && late < 0.04 && !(now < this.hotUntil) && this.level > Math.max(this.least, this.isWeak ? 1 : 0))
        {
            this.raised = now
            this.set(this.level - 1)
        }
    }

    // A phone in the hand has no fan: after five minutes the first step, which is hardly to be seen, is given up before it gets hot
    watchHeat(seconds)
    {
        if(!this.game.quality.isMobile)
            return
        const now = performance.now()
        if(now - (this.lastRide ?? now) > 60000)
            this.ridden = 0
        this.lastRide = now
        this.ridden += seconds
        this.least = this.ridden > WARM ? 1 : 0
        this.level < this.least && this.set(this.least)
    }

    set(level)
    {
        level = clamp(level, 0, MOST)
        if(level === this.level)
            return
        this.level = level
        this.changed = performance.now()
        this.behind = this.calm = 0
        this.game.world?.grass?.setDensity()
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ level, date: Date.now() })) } catch(error) {}
    }
}
