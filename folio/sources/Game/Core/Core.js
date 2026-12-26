import { Game } from '../Game.js'
import { Errors } from './Errors.js'
import { Guard } from './Guard.js'
import { Keep } from './Keep.js'
import { Monitor } from './Monitor.js'
import { Workers } from './Workers.js'

/**
 * NEXX CORE: the watch over errors, speed, memory and the background worker. See NEXX_CORE_ENGINE.md. F3 opens its page
 */
export class Core
{
    constructor()
    {
        this.game = Game.getInstance()
        this.errors = new Errors()
        this.workers = new Workers(this.errors)
        this.guard = new Guard(this)
        this.monitor = new Monitor(this)

        // For whoever builds the game: nothing of the page is loaded before it is asked for
        addEventListener('keydown', (event) =>
        {
            if(event.code !== 'F3' || event.ctrlKey || event.metaKey || event.altKey)
                return
            event.preventDefault()
            event.repeat || this.toggle()
        })
        if(/dashboard/i.test(location.hash))
            this.isAsked = true
    }

    // Once everything is there
    start()
    {
        const { renderer } = this.game.rendering
        renderer.debug.onShaderError = (gl, program, vertex, fragment) =>
        {
            const text = [ vertex, fragment ].map(shader => gl.getShaderInfoLog(shader)).filter(Boolean).join(' ') || gl.getProgramInfoLog(program)
            this.errors.add('shader', text || 'A shader could not be built')
        }
        const { device } = renderer.backend
        device?.addEventListener('uncapturederror', ({ error }) => { this.errors.add('graphics', error, '', true) })
        this.isStarted = true
        this.keep = new Keep(this)
        this.isAsked && this.toggle()
    }

    async toggle()
    {
        if(!this.isStarted)
            return void (this.isAsked = !this.isAsked)
        try
        {
            this.loading ??= import('./Dashboard.js').then(({ Dashboard }) => new Dashboard(this))
            const dashboard = await this.loading
            dashboard.toggle()
        }
        catch(error)
        {
            this.loading = null
            this.errors.add('dashboard', error)
        }
    }
}
