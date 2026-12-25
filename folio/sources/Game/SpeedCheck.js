import { Game } from './Game.js'
import { Player } from './Player.js'

// Name, respawn, and what happens there
const PLACES = [
    [ 'Landing', 'landing' ], [ 'Projects', 'projects' ], [ 'Circuit', 'circuit' ], [ 'Fire canyon', 'desert', 'explosions' ], [ 'Oasis', 'oasis' ],
    [ 'NEXX Peak', 'peak' ], [ 'Airfield', 'airfield' ], [ 'Lighthouse', 'lighthouse' ], [ 'Project worlds', 'worlds' ], [ 'Storm', 'landing', 'storm' ], [ 'Endless Canyon', null, 'canyon' ]
]
const SETTLE = 1.6, MEASURE = 6         // Seconds

// At the circuit, one part after the other is left out: what makes the biggest difference is what this device suffers from
const TRIALS = [
    [ 'All of it', () => () => {} ],
    [ 'Fewer pixels', ({ quality, viewport }) => { const { scale } = quality; quality.scale = 0.45; viewport.refresh(); return () => { quality.scale = scale; viewport.refresh() } } ],
    [ 'No glow', ({ rendering: { bloomPass } }) => { const { updateBefore } = bloomPass; bloomPass.updateBefore = () => {}; return () => { bloomPass.updateBefore = updateBefore } } ],
    [ 'No new shadows', ({ quality }) => { quality.isShadowHeld = true; return () => { quality.isShadowHeld = false } } ],
    [ 'Fewer things', ({ quality }) => { const { light } = quality; quality.light = 2; return () => { quality.light = light } } ],
    [ 'Nothing drawn', ({ rendering }) => { rendering.render = () => {}; return () => { delete rendering.render } } ]
]

const wait = (seconds) => new Promise(resolve => setTimeout(resolve, seconds * 1000))
const until = async (test, seconds) => { for(let i = 0; i < seconds * 10 && !test(); i++) await wait(0.1) }

/**
 * #check at the end of the address: the bike rides by itself at each place, and the images per second are written down.
 */
export class SpeedCheck
{
    constructor()
    {
        this.game = Game.getInstance()
        this.results = []
        this.gaps = null
        this.element = document.createElement('div')
        this.element.className = 'speed-check'
        this.element.innerHTML = '<p class="now" role="status">Speed check: start the ride and put the phone down. It takes about 3 minutes.</p>'
        this.game.domElement.append(this.element)
        this.now = this.element.querySelector('.now')
        this.run()
    }

    setMeter()
    {
        const { ticker, player } = this.game
        let last = 0, begin = 0
        ticker.events.on('tick', () => { begin = performance.now() }, 0)
        // It rides by itself: straight on, in soft curves
        ticker.events.on('tick', () =>
        {
            if(this.isRiding)
            {
                player.accelerating = 0.75
                player.braking = 0
                player.steering = Math.sin(ticker.elapsed * 1.3) * 0.45
            }
        }, 1)
        ticker.events.on('tick', () =>
        {
            const now = performance.now()
            if(this.gaps)
            {
                this.gaps.push(now - last)
                this.work += now - begin
                this.works.push(now - begin)
            }
            last = now
        }, 999)
    }

    async run()
    {
        const { game } = this
        const { reveal, warmup, player, worlds, overlay, climate } = game
        await until(() => reveal.step === 2 && warmup.isReady, 600)
        this.setMeter()
        await wait(3)
        for(const [ index, [ name, respawn, extra ] ] of PLACES.entries())
        {
            this.now.textContent = `Speed check ${index + 1}/${PLACES.length}: ${name}`
            if(extra === 'canyon')
            {
                worlds.enter('canyon')
                await until(() => worlds.current?.run?.state === 'ride', 20)
                if(!worlds.current)
                    continue
            }
            else
            {
                climate.forced = extra === 'storm' ? 'thunder' : 'clear'
                player.respawn(respawn)
                await wait(1.4)
                await until(() => !overlay.mesh.visible, 12)
                if(extra === 'storm')
                    await wait(8)
            }
            player.state = Player.STATE_DEFAULT
            this.isRiding = extra !== 'canyon'
            await wait(SETTLE)
            await this.measure(name, extra === 'explosions' ? () => { this.explode() } : null)
            this.isRiding = false
        }
        climate.forced = 'clear'
        worlds.leave()
        await wait(1)
        await until(() => !worlds.current && !worlds.isMoving && !overlay.mesh.visible, 12)
        player.respawn('circuit')
        await wait(1.4)
        await until(() => !overlay.mesh.visible, 12)
        player.state = Player.STATE_DEFAULT
        this.isRiding = game.quality.isHeld = true
        await wait(3)
        for(const [ index, [ name, start ] ] of TRIALS.entries())
        {
            this.now.textContent = `Now without some parts, ${index + 1}/${TRIALS.length}: ${name}`
            const stop = start(game)
            await wait(1.2)
            await this.measure(name, null, 4)
            stop()
        }
        this.isRiding = game.quality.isHeld = false
        climate.forced = null
        await this.show()
    }

    explode()
    {
        const { player, world } = this.game
        world.effects?.explode?.(player.position.clone().add({ x: 5, y: 0, z: 3 }))
    }

    async measure(name, action, seconds = MEASURE)
    {
        this.gaps = []
        this.works = []
        this.work = 0
        const changes = this.game.quality.changes ?? 0
        for(let i = 0; i < seconds; i++)
        {
            action?.()
            await wait(1)
        }
        const gaps = this.gaps.slice(1).sort((a, b) => a - b), { quality } = this.game
        this.gaps = null
        if(!gaps.length)
            return
        const total = gaps.reduce((sum, gap) => sum + gap, 0)
        const slow = gaps.slice(Math.floor(gaps.length * 0.95))
        const works = this.works.sort((a, b) => a - b).slice(Math.floor(this.works.length * 0.95))
        this.results.push({
            name, fps: gaps.length * 1000 / total, low: 1000 / (slow.reduce((sum, gap) => sum + gap, 0) / slow.length), worst: gaps.at(- 1),
            script: this.work / gaps.length, freezes: gaps.filter(gap => gap > 100).length, scale: quality.scale,
            peak: works.reduce((sum, value) => sum + value, 0) / works.length, changes: (quality.changes ?? 0) - changes, light: quality.light
        })
    }

    async show()
    {
        const { quality, viewport, rendering } = this.game
        const device = {
            cores: navigator.hardwareConcurrency, hertz: quality.hertz, wanted: quality.rate, quality: quality.settings.name,
            size: `${Math.round(viewport.width * viewport.pixelRatio)}x${Math.round(viewport.height * viewport.pixelRatio)}`,
            renderer: rendering.renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL',
            system: /Android/.test(navigator.userAgent) ? 'Android' : /iPhone|iPad/.test(navigator.userAgent) ? 'iOS' : 'Computer'
        }
        let code = null
        try
        {
            const response = await fetch('/api/speed', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Studio': '1' }, body: JSON.stringify({ device, places: this.results }), signal: AbortSignal.timeout(9000) })
            code = (await response.json()).code
        }
        catch(error) {}

        const rows = this.results.map(({ name, fps, low, worst, script, peak }) => `<tr class="${fps < 50 ? 'is-slow' : ''}"><td>${name}</td><td>${Math.round(fps)}</td><td>${Math.round(low)}</td><td>${Math.round(worst)}</td><td>${script.toFixed(1)}</td><td>${Math.round(peak)}</td></tr>`).join('')
        this.element.classList.add('is-done')
        this.element.innerHTML = `<div class="head"><h2>${code ? `Your code: <b>${code}</b>` : 'Done. Take a picture of this table'}</h2><button type="button">Close</button></div>
            <p>${device.quality} · ${device.size} · ${device.renderer} · ${device.cores} cores · screen ${device.hertz} Hz, wants ${device.wanted}</p>
            <table><thead><tr><th>Place</th><th>FPS</th><th>Slowest 5%</th><th>Worst ms</th><th>Script ms</th><th>Its peak</th></tr></thead><tbody>${rows}</tbody></table>`
        this.element.querySelector('button').addEventListener('click', () => { this.element.remove() })
    }
}
