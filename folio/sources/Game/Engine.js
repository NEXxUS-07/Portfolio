import { Game } from './Game.js'
import { clamp, remapClamp } from './utilities/maths.js'

// Sound of the two-stroke: engine speed follows the throttle, the road speed and the gear.
export class Engine
{
    static LOOPS = [ 3100, 3850, 5400, 6650, 8850 ]     // rpm of each recording, see scripts/engine.py
    static GEARS = [ 3.6, 6.5, 10, 14.5, 23 ]           // Speed at the top of each gear

    constructor()
    {
        this.game = Game.getInstance()

        this.rpm = 1900
        this.throttle = 0
        this.gear = 0
        this.shift = 0
        this.wobble = 0
        this.isCar = false
        this.isOff = false      // The key of the car
        this.crank = 0          // Seconds of the starter, see World/CarKit.js

        Engine.LOOPS.forEach((rpm, index) =>
        {
            this.game.audio.register({
                path: `sounds/engine/rpm${index}.mp3`,
                autoplay: true,
                loop: true,
                volume: 0,
                onPlaying: (item) =>
                {
                    // Equal power fade between the two closest recordings
                    const loops = Engine.LOOPS
                    let weight = 0
                    if(index === 0 && this.rpm <= rpm || index === loops.length - 1 && this.rpm >= rpm)
                        weight = 1
                    else if(index > 0 && this.rpm <= rpm)
                        weight = clamp((this.rpm - loops[index - 1]) / (rpm - loops[index - 1]), 0, 1)
                    else if(index < loops.length - 1 && this.rpm > rpm)
                        weight = clamp(1 - (this.rpm - rpm) / (loops[index + 1] - rpm), 0, 1)

                    const loudness = (0.16 + this.throttle * 0.34) * remapClamp(this.rpm, 1900, 9000, 0.75, 1) * (1 - (this.game.plane?.progress ?? 0))
                    item.volume = Math.sin(weight * Math.PI * 0.5) * loudness
                    // A big four-stroke turns half as fast. Silent until the key was turned
                    if(this.isCar)
                        item.volume *= this.crank > 0 || this.isOff ? 0 : 1.25
                    item.rate = this.isCar ? clamp(this.rpm / rpm * 0.52, 0.34, 1.1) : clamp(this.rpm / rpm, 0.55, 1.9)
                }
            })
        })

        for(let i = 0; i < 3; i++)
            this.game.audio.register({ group: 'enginePop', path: `sounds/engine/pop${i}.mp3`, volume: 0.35, antiSpam: 0.08, onPlay: (item) => { item.rate = 0.85 + Math.random() * 0.3 } })

        this.game.ticker.events.on('tick', () => { this.update() }, 9)
    }

    update()
    {
        const vehicle = this.game.physicalVehicle
        const player = this.game.player
        if(!vehicle || !player)
            return

        const delta = this.game.ticker.delta
        if(this.crank > 0)
        {
            this.crank -= delta
            this.throttle = 0.4
            this.rpm = 6200         // Catches, and falls back to idle
            return
        }
        // The drag race has a gearbox of its own
        if(this.forced)
        {
            this.gear = 0
            this.throttle += (this.forced.throttle - this.throttle) * Math.min(1, delta * 14)
            this.rpm += (this.forced.rpm - this.rpm) * Math.min(1, delta * 16)
            return
        }
        // So have the cars, see World/Gearbox.js
        if(this.isCar)
        {
            const { box } = this.game.world.trail
            this.gear = box.gear
            this.throttle += (box.pedal * (box.shifting > 0.05 ? 0.3 : 0.9) - this.throttle) * Math.min(1, delta * 10)
            this.wobble += delta * (6 + Math.random() * 5)
            this.rpm = (1900 + clamp((box.rpm - 700) / 3600, 0, 1) * 7600) * (1 + Math.sin(this.wobble) * 0.012)
            return
        }
        const wanted = Math.min(1, Math.abs(player.accelerating) * (player.boosting ? 1 : 0.72))
        const speed = vehicle.xzSpeed
        const inAir = vehicle.wheels.inContactCount === 0

        // Letting go at high revs
        if(this.wasOpen && wanted < 0.1 && this.rpm > 6500)
            this.pops = 2 + Math.floor(Math.random() * 3)
        this.wasOpen = wanted > 0.3
        if(this.pops > 0 && Math.random() < delta * 11)
        {
            this.pops--
            this.game.audio.groups.get('enginePop').playRandomNext()
        }

        // Gearbox
        const gears = Engine.GEARS
        this.shift = Math.max(0, this.shift - delta)
        if(!inAir && this.shift === 0)
        {
            if(this.gear < gears.length - 1 && speed > gears[this.gear])
            {
                this.gear++
                this.shift = 0.16
            }
            else if(this.gear > 0 && speed < gears[this.gear - 1] * 0.72)
            {
                this.gear--
                this.shift = 0.1
            }
        }

        const open = this.shift > 0.04 && !inAir ? 0.1 : wanted
        this.throttle += (open - this.throttle) * Math.min(1, delta * (open > this.throttle ? 14 : 8))

        // The clutch slips at low speed, and nothing holds the engine back in the air
        const locked = 2600 + clamp(speed / gears[this.gear], 0, 1.08) * 7600
        const slipping = 1900 + this.throttle * 4600
        let target = speed < 0.6 && wanted < 0.1 ? 1900 : Math.max(locked, this.gear === 0 ? slipping : 0)
        // The rear wheel spins in the mud
        target += (10200 - target) * vehicle.spin * 0.55
        if(inAir)
            target = wanted > 0.1 ? 10800 : Math.max(3200, this.rpm - 2500)
        this.wobble += delta * (6 + Math.random() * 5)
        target *= 1 + Math.sin(this.wobble) * 0.012

        this.rpm += (target - this.rpm) * Math.min(1, delta * (target > this.rpm ? 9 : 5.5))
    }
}
