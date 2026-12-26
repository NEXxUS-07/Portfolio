import { Game } from './Game.js'
import { clamp, remapClamp } from './utilities/maths.js'

// Sound of the two-stroke: engine speed follows the throttle, the road speed and the gear.
export class Engine
{
    static LOOPS = [ 3100, 3850, 5400, 6650, 8850 ]     // rpm of each recording, see scripts/engine.py
    static CAR = [ 725, 1900, 2425, 3275 ]              // The same of the diesel, see scripts/carengine.py
    static TONES = { ridge: 1, s70: 0.93, runner: 1.07, s79: 0.88 }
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
                    item.volume = this.isCar ? 0 : Math.sin(weight * Math.PI * 0.5) * loudness
                    item.rate = clamp(this.rpm / rpm, 0.55, 1.9)
                }
            })
        })
        this.setCar()

        for(let i = 0; i < 3; i++)
            this.game.audio.register({ group: 'enginePop', path: `sounds/engine/pop${i}.mp3`, volume: 0.35, antiSpam: 0.08, onPlay: (item) => { item.rate = 0.85 + Math.random() * 0.3 } })

        this.game.ticker.events.on('tick', () => { this.update() }, 9)
    }

    // A diesel of its own for the cars, see scripts/carengine.py. Loads once somebody sits in one
    setCar()
    {
        this.turns = 700        // Of the car, in a minute
        this.load = 0           // How hard it works: more fuel, a harder knock
        this.boost = 0          // Of the turbo
        const { audio } = this.game, isHeard = () => this.isCar && !this.isOff && !(this.crank > 0) && this.catching > 0
        // Dry tank: the turns run out
        const fade = () => this.catching * clamp((this.turns - 150) / 400, 0, 1)
        this.car = Engine.CAR.map((rpm, index) => audio.register({
            path: `sounds/engine/car${index}.mp3`,
            preload: false,
            loop: true,
            volume: 0,
            onPlaying: (item) =>
            {
                const loops = Engine.CAR, turns = this.turns, before = loops[index - 1] ?? 0, after = loops[index + 1] ?? Infinity
                const weight = turns <= rpm ? index === 0 ? 1 : clamp((turns - before) / (rpm - before), 0, 1) : after === Infinity ? 1 : clamp(1 - (turns - rpm) / (after - rpm), 0, 1)
                item.volume = isHeard() ? Math.sin(weight * Math.PI * 0.5) * (0.3 + this.load * 0.5 + remapClamp(turns, 700, 4000, 0, 0.16)) * fade() : 0
                item.rate = clamp(turns / rpm * this.tone, 0.5, 2)
            }
        }))
        this.car.push(audio.register({
            path: 'sounds/engine/carturbo.mp3',
            preload: false,
            loop: true,
            volume: 0,
            onPlaying: (item) =>
            {
                item.volume = isHeard() ? this.boost ** 2 * 0.2 : 0
                item.rate = 0.6 + this.boost * 0.75
            }
        }))
        const once = (name, volume) => audio.register({ path: `sounds/engine/${name}.mp3`, preload: false, volume, antiSpam: 0.25, onPlay: (item) => { item.rate = (0.94 + Math.random() * 0.12) * this.tone } })
        this.once = { start: once('carstart', 0.75), release: once('carrelease', 0.3), shift: once('carshift', 0.35) }
        this.tone = 1
        this.catching = 0
    }

    sitIn(isCar)
    {
        this.isCar = isCar
        this.isOff = false
        this.turns = 700
        this.load = this.boost = this.catching = 0
        for(const item of this.car)
            if(isCar && !item.howl.playing())
                item.play()
            else if(!isCar)
                item.howl.stop()
        if(isCar)
            for(const item of Object.values(this.once))
                if(!item.loaded)
                {
                    item.loaded = true
                    item.howl.load()
                }
    }

    updateCar(delta)
    {
        const { box } = this.game.world.trail, { pedal } = box
        // Every car has its own voice: the heavy ones are deeper
        this.tone = Engine.TONES[this.game.world.trail.truck.name] ?? 1
        this.catching = Math.min(1, this.catching + delta * 5)
        const isShifting = box.shifting > 0.05
        if(box.gear !== this.gear)
        {
            this.gear = box.gear
            this.once.shift.play()
        }
        this.wobble += delta * (6 + Math.random() * 5)
        this.turns = box.rpm * (1 + Math.sin(this.wobble) * (box.rpm < 900 ? 0.02 : 0.007))
        // Fuel makes the noise: the more goes in, the harder every combustion knocks. Without gas a rolling engine only hums
        const { train } = box
        const work = train ? train.load * (isShifting ? 0.6 : 1) : clamp(pedal * 0.45 + (box.flow - 1) / 18, 0, 1) * (isShifting ? 0.35 : 1)
        this.load += (work - this.load) * Math.min(1, delta * (work > this.load ? 9 : 6))
        const boost = train ? train.boost : clamp((box.rpm - 1300) / 2200, 0, 1) * clamp(this.load * 1.6, 0, 1)
        if(this.boost > 0.45 && pedal < 0.15 && !this.isReleased)
            this.once.release.play()
        this.isReleased = pedal < 0.15
        this.boost += (boost - this.boost) * Math.min(1, delta * (boost > this.boost ? 1.8 : 4))
    }

    update()
    {
        const vehicle = this.game.physicalVehicle
        const player = this.game.player
        if(!vehicle || !player)
            return

        const delta = this.game.ticker.delta
        if(this.crank > 0 && this.isCar)
        {
            this.crank -= delta
            this.turns = 1500       // Catches, and falls back to idle
            this.catching = this.load = 0
            return
        }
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
            this.updateCar(delta)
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
