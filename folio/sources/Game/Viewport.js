import { Events } from './Events.js'
import { Game } from './Game.js'

export class Viewport
{
    constructor(domElement)
    {
        this.domElement = domElement

        this.events = new Events()
        
        this.measure()
        this.setResize()
    }

    measure()
    {
        const bounding = this.domElement.getBoundingClientRect()

        this.width = bounding.width
        this.height = bounding.height
        this.ratio = this.width / this.height

        this.pixelRatioPure = window.devicePixelRatio

        this.pixelRatio = Game.getInstance().quality.getPixelRatio(this.width, this.height)
    }

    // Same size, other sharpness
    refresh()
    {
        const pixelRatio = this.pixelRatio
        this.measure()
        if(Math.abs(pixelRatio - this.pixelRatio) > 0.01)
            this.events.trigger('change')
    }

    setResize()
    {
        const throttleDuration = 400
        let throttleTimeout = null
        let settled = { width: this.width, height: this.height }
        addEventListener('resize', () =>
        {
            this.measure()
            this.events.trigger('change')

            if(throttleTimeout)
            {
                clearTimeout(throttleTimeout)
            }

            throttleTimeout = setTimeout(() =>
            {
                throttleTimeout = null

                // Phone address bars come and go: the world doesn't need to be rebuilt for that
                if(this.width === settled.width && Math.abs(this.height - settled.height) < settled.height * 0.2)
                    return
                settled = { width: this.width, height: this.height }
                this.events.trigger('throttleChange')
            }, throttleDuration)
        })
    }
}