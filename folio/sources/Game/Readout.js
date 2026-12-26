import { Game } from './Game.js'

// Images per second beside the map, and more numbers with #fps at the end of the address
export class Readout
{
    constructor()
    {
        this.game = Game.getInstance()
        this.setLabel()
        if(!/fps/i.test(location.hash))
            return

        const element = document.createElement('div')
        element.style.cssText = 'position:fixed;left:50%;bottom:8px;transform:translateX(-50%);z-index:99;padding:6px 12px;border-radius:8px;background:#1d1721;color:#fff;font:700 13px/1.5 monospace;white-space:pre;pointer-events:none'
        document.body.append(element)

        let last = performance.now(), start = last, gaps = [], work = 0, freezes = 0
        this.game.ticker.events.on('tick', () => { this.begin = performance.now() }, 0)
        this.game.ticker.events.on('tick', () =>
        {
            const now = performance.now()
            work += now - this.begin
            gaps.push(now - last)
            last = now
            if(now - start < 1000)
                return
            const { quality, viewport, rendering, reveal } = this.game
            if(reveal.step === 2)
                freezes += gaps.filter(gap => gap > 100 && gap < 1000).length
            const { backend } = rendering.renderer
            element.textContent = [
                `${Math.round(gaps.length * 1000 / (now - start))} fps  worst ${Math.max(...gaps).toFixed(0)} ms  script ${(work / gaps.length).toFixed(1)} ms  freezes ${freezes}`,
                `${quality.settings.name} ${quality.scale.toFixed(2)}  screen ${quality.hertz} Hz, wants ${quality.isSteady ? 30 : quality.rate}  ${Math.round(viewport.width * viewport.pixelRatio)}x${Math.round(viewport.height * viewport.pixelRatio)}  ${backend.isWebGPUBackend ? 'WebGPU' : 'WebGL'}  ${navigator.hardwareConcurrency} cores`,
                `load ${this.game.load.level} of 4${this.game.load.isWeak ? ' (small device)' : ''}  limit ${this.game.load.limit}  late ${Math.round((this.game.load.late ?? 0) * 100)} %`
            ].join('\n')
            start = now
            gaps = []
            work = 0
        }, 999)
    }

    // Changes once a second at most: it must not cost what it measures
    setLabel()
    {
        const element = this.game.domElement.querySelector('.js-fps')
        const value = element.querySelector('.js-fps-value')
        let start = performance.now(), count = 0, shown = 60
        this.game.ticker.events.on('tick', () =>
        {
            const now = performance.now()
            count++
            const time = now - start
            if(time < 1000)
                return
            const rate = Math.round(count * 1000 / time)
            start = now
            count = 0
            // After a pause the count means nothing
            if(time > 2000 || rate === shown)
                return
            shown = rate
            value.textContent = rate
            element.style.setProperty('--part', Math.min(rate / this.game.quality.hertz, 1).toFixed(2))
        }, 999)
    }
}
