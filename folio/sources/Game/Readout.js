import { Game } from './Game.js'

// Open the site with #fps at the end of the address: real numbers of this device, to read on a phone
export class Readout
{
    constructor()
    {
        this.game = Game.getInstance()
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
                `${quality.settings.name} ${quality.scale.toFixed(2)}${quality.isSteady ? ' steady 30' : quality.rhythm ? ` steady ${Math.round(1 / quality.rhythm)}` : ''}  ${Math.round(viewport.width * viewport.pixelRatio)}x${Math.round(viewport.height * viewport.pixelRatio)}  ${backend.isWebGPUBackend ? 'WebGPU' : 'WebGL'}  ${navigator.hardwareConcurrency} cores`
            ].join('\n')
            start = now
            gaps = []
            work = 0
        }, 999)
    }
}
