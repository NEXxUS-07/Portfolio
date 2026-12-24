import { Game } from './Game.js'
import { clamp } from './utilities/maths.js'

const STORAGE_KEY = 'ride-haptics'

/**
 * Small buzzes in the hand. Only Android browsers can do it, so the option is only there.
 */
export class Haptics
{
    constructor()
    {
        this.game = Game.getInstance()
        this.isSupported = typeof navigator.vibrate === 'function' && (this.game.quality.isMobile || matchMedia('(pointer: coarse)').matches)
        this.isOn = localStorage.getItem(STORAGE_KEY) !== '0'
        this.last = 0
        this.fall = 0
        this.wasInAir = false
        this.wasBoosting = false
        if(this.isSupported)
            this.game.ticker.events.on('tick', () => { this.update() }, 9)
    }

    toggle()
    {
        this.isOn = !this.isOn
        try { localStorage.setItem(STORAGE_KEY, this.isOn ? 1 : 0) } catch(error) {}
        this.play('boost')
    }

    // strength is 0 to 1
    play(name, strength = 1)
    {
        const now = performance.now()
        if(!this.isSupported || !this.isOn || now - this.last < 90)
            return
        this.last = now
        const length = Math.round(12 + strength * 40)
        try { navigator.vibrate({ boost: [ 14, 24, 22 ], land: length, crash: [ length * 1.6, 30, length ], win: [ 30, 50, 30, 50, 80 ] }[name]) } catch(error) {}
    }

    crash(force)
    {
        if(force > 45)
            this.play('crash', clamp((force - 45) / 160, 0.1, 1))
    }

    update()
    {
        const { physicalVehicle: vehicle, player, ticker, reveal } = this.game
        if(!vehicle || !player || reveal?.step !== 2)
            return
        const inAir = vehicle.wheels.inContactCount === 0
        if(inAir)
            this.fall = Math.max(this.fall, - vehicle.velocity.y / Math.max(0.001, ticker.deltaScaled))
        else if(this.wasInAir)
        {
            if(this.fall > 3)
                this.play('land', clamp((this.fall - 3) / 12, 0, 1))
            this.fall = 0
        }
        this.wasInAir = inAir
        const isBoosting = !!player.boosting && player.accelerating > 0
        if(isBoosting && !this.wasBoosting)
            this.play('boost')
        this.wasBoosting = isBoosting
    }
}
