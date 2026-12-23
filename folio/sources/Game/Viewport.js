import { Events } from './Events.js'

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

        // Start at the screen's own resolution. Rendering moves it between these limits, 4K at most.
        this.isMobile = /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
        const fit = Math.sqrt(3840 * 2160 / Math.max(1, this.width * this.height))
        this.pixelRatioMax = this.isMobile ? Math.min(this.pixelRatioPure, 2) : Math.min(fit, 4)
        this.pixelRatioMin = Math.min(0.6, this.pixelRatioMax)
        this.pixelRatioBase = Math.min(this.pixelRatioPure, this.pixelRatioMax, this.isMobile ? 1.5 : 2)
        this.pixelRatio = Math.min(this.pixelRatioMax, Math.max(this.pixelRatioMin, this.pixelRatioBase * (this.pixelRatioScale ?? 1)))
    }

    setResize()
    {
        const throttleDuration = 400
        let throttleTimeout = null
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
                this.events.trigger('throttleChange')
            }, throttleDuration)
        })
    }
}