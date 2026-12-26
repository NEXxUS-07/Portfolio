import { uniform } from './utilities/uniform.js'
import { Events } from './Events.js'
import { Game } from './Game.js'
import { Steps } from './Steps.js'
import gsap from 'gsap'

export class Ticker
{
    constructor()
    {
        this.game = Game.getInstance()

        this.elapsed = 0
        this.last = 0               // Clock of the browser
        this.owed = 0               // Time kept back to even out the images
        this.isFrozen = false       // Photos: only the camera and the drawing go on
        this.delta = 1 / 60
        this.maxDelta = 1 / 30
        this.scale = 2
        this.deltaScaled = this.delta * this.scale
        this.elapsedScaled = 0
        this.waits = []
        this.lastDeltas = []

        this.elapsedUniform = uniform(this.elapsed)
        this.deltaUniform = uniform(this.delta)
        this.elapsedScaledUniform = uniform(this.elapsedScaled)
        this.deltaScaledUniform = uniform(this.deltaScaled)

        this.events = new Events()
        this.steps = new Steps(this)
    }

    update(elapsed)
    {
        this.game.core.monitor.begin()
        const elapsedSeconds = elapsed / 1000
        const real = Math.max(0, elapsedSeconds - this.last)
        this.last = elapsedSeconds
        this.delta = this.getEven(Math.min(real, this.maxDelta))
        if(this.isFrozen)
        {
            this.updateFrozen()
            return
        }
        this.elapsed += real
        this.deltaScaled = this.delta * this.scale
        this.elapsedScaled += this.deltaScaled

        this.lastDeltas.unshift(this.delta)
        const arrayLength = this.lastDeltas.length
        const count = 30
        if(arrayLength > count)
        {
            this.lastDeltas.splice(count, arrayLength - count)
        }
        this.deltaAverage = this.lastDeltas.reduce((total, value) => total + value) / arrayLength


        this.elapsedUniform.value = this.elapsed
        this.deltaUniform.value = this.delta
        this.elapsedScaledUniform.value = this.elapsedScaled
        this.deltaScaledUniform.value = this.deltaScaled

        this.updateWaits()
        // The physics has its own pace, between the callbacks before 3 and the others
        const { tick } = this.events.callbacks, { core } = this.game, { monitor } = core
        let isStepped = false
        for(const order in tick)
        {
            if(!isStepped && order >= 3)
            {
                isStepped = true
                const start = monitor.isDetailed ? performance.now() : 0
                this.steps.run()
                start && monitor.addPart(3, performance.now() - start)
            }
            const start = monitor.isDetailed ? performance.now() : 0, list = tick[order]
            for(let i = 0; i < list.length; i++)
            {
                try
                {
                    list[i]()
                }
                catch(error)
                {
                    if(core.guard.fail(list[i], error))
                        list.splice(i--, 1)
                }
            }
            start && monitor.addPart(+ order, performance.now() - start)
        }
        monitor.end()
    }

    // The clock trembles a little from image to image, which shows as small jerks. Even steps hide it, without losing time
    getEven(delta)
    {
        const average = this.deltaAverage ?? delta
        if(Math.abs(delta - average) > average * 0.45)
        {
            // Never zero, speeds are divided by it
            const all = Math.max(0.001, delta + this.owed)
            this.owed = 0
            return Math.min(all, this.maxDelta)
        }
        this.owed += delta
        const even = Math.max(0.001, average + (this.owed - average) * 0.12)
        this.owed -= even
        return even
    }

    updateFrozen()
    {
        this.updateWaits()
        const callbacks = this.events.callbacks.tick
        for(const order of [ 0, 7, 14, 20, 996, 998, 999 ])
        {
            for(const callback of callbacks[order] ?? [])
                callback()
            if(order === 7)
                Game.getInstance().studio?.follow()
        }
    }

    updateWaits()
    {
        for(let i = 0; i < this.waits.length; i++)
        {
            const wait = this.waits[i]
            wait[0]--

            if(wait[0] === 0)
            {
                wait[1]()
                this.waits.splice(i, 1)
                i--
            }
        }
    }

    wait(frames, callback)
    {
        this.waits.push([ frames, callback ])
    }
}