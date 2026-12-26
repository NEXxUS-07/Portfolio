import gsap from 'gsap'
import { Howler } from 'howler'
import { Game } from './Game.js'
import { lerp } from './utilities/maths.js'
import { LiveRadio } from './LiveRadio.js'

const STORAGE_KEY = 'ride-radio'
const AUTO = 'auto'
const FADE = 2.4            // Seconds from one track to the next

/**
 * Music to ride to. It sounds far away when the bike rests, opens up with the speed, and hits hard with the boost.
 * By itself it follows the place, the time and what happens. Two streams at most, and only during a change.
 */
export class Radio
{
    // "gain" brings them to the same loudness
    static STATIONS = [
        { name: 'Neon Rider', by: 'NEXXUS29', path: 'sounds/musics/NeonRider.mp3', gain: 0.42, isLoop: true },
        { name: 'Sudo', by: 'Kounine', path: 'sounds/musics/Sudo.mp3', gain: 0.8 },
        { name: 'Boy', by: 'Kounine', path: 'sounds/musics/Boy.mp3', gain: 1.2 },
        { name: 'Baguira', by: 'Kounine', path: 'sounds/musics/Baguira.mp3', gain: 1.25 },
        { name: 'Full Throttle', by: 'NEXXUS29', path: 'sounds/musics/FullThrottle.mp3', gain: 0.4, isLoop: true },
        { name: 'Deep Packet', by: 'NEXXUS29', path: 'sounds/musics/DeepPacket.mp3', gain: 0.45, isLoop: true }
    ]

    // Station of each situation. "open": how clear it sounds at rest, from 0 to 1. "wait": seconds before it starts
    static SCENES = {
        day: { station: 2 },
        night: { station: 3 },
        canyon: { station: 1 },
        peak: { station: 0 },
        flight: { station: 2, open: 0.4 },
        action: { station: 4, open: 0.45, wait: 0.3 },
        scanner: { station: 3, open: 0.3, wait: 0 },
        camera: { station: 2, open: 0.3, wait: 0 },
        vault: { station: 5, open: 0.35, wait: 0 },
        rooftop: { station: 4, open: 0.55, wait: 0 },
        sea: { station: 2, open: 0.2, wait: 0 },
        amazon: { station: 2, open: 0.3, wait: 0 },
        safari: { station: 0, open: 0.35, wait: 0 },
        redrock: { station: 1, open: 0.35, wait: 0 }
    }

    constructor()
    {
        this.game = Game.getInstance()
        const { STATIONS } = Radio
        let saved = null
        try { saved = localStorage.getItem(STORAGE_KEY) } catch(error) {}
        const index = parseInt(saved)
        this.choice = index >= - 1 && index < STATIONS.length ? index : AUTO        // - 1 is off
        this.scene = 'day'
        this.level = 0
        this.storm = 0
        this.decks = []
        this.deck = null
        this.places = {}
        this.listeners = []
        this.isSwitching = false
        this.isAway = false
        this.isStarted = false
        this.live = new LiveRadio()
        // Once the real radio was used, the car has no other music
        this.live.onChange(() => { this.isQuiet = !!this.game.world?.trail?.kit?.isOn; this.follow() })

        this.game.inputs.addActions([ { name: 'radio', categories: [ 'wandering', 'racing', 'tour' ], keys: [ 'Keyboard.KeyN' ] } ])
        this.game.inputs.events.on('radio', (action) => { if(action.active) this.press() })
        this.game.audio.events.on('muteChange', () => { this.follow() })
        addEventListener('blur', () => { this.isAway = true; this.follow() })
        addEventListener('focus', () => { this.isAway = false; this.follow() })
        document.addEventListener('visibilitychange', () => { this.isAway = document.hidden; this.follow() })
        // The browser may refuse until the page is touched
        for(const type of [ 'pointerup', 'keydown' ])
            addEventListener(type, () => { if(this.deck?.element.paused) this.follow() }, { passive: true })
        this.game.ticker.events.on('tick', () => { this.update() }, 14)
    }

    get index()
    {
        return this.choice === AUTO ? Radio.SCENES[this.scene].station : this.choice
    }

    get station()
    {
        return Radio.STATIONS[this.index] ?? null
    }

    get title()
    {
        return this.choice === AUTO ? 'Automatic' : this.station?.name ?? 'Off'
    }

    onChange(callback)
    {
        this.listeners.push(callback)
        callback()
    }

    start()
    {
        this.isStarted = true
        this.scene = this.getScene()
        this.tune()
    }

    // Two decks into one chain
    setChain()
    {
        const context = Howler.ctx
        if(context)
        {
            this.filter = context.createBiquadFilter()
            this.filter.type = 'lowpass'
            this.filter.Q.value = 0.4
            this.bass = context.createBiquadFilter()
            this.bass.type = 'lowshelf'
            this.bass.frequency.value = 130
            this.gain = context.createGain()
            this.gain.gain.value = 0
            this.filter.connect(this.bass).connect(this.gain).connect(Howler.masterGain)
        }
        for(let i = 0; i < 2; i++)
        {
            const deck = { element: document.createElement('audio'), station: null, fade: 0, wanted: 0, gain: null }
            deck.element.preload = 'none'
            deck.element.addEventListener('ended', () => { if(deck === this.deck) this.skip() })
            if(context)
            {
                deck.gain = context.createGain()
                deck.gain.gain.value = 0
                context.createMediaElementSource(deck.element).connect(deck.gain).connect(this.filter)
            }
            this.decks.push(deck)
        }
    }

    // Brings the wanted station in, the other one goes away slowly
    tune()
    {
        for(const callback of this.listeners)
            callback()
        if(!this.isStarted)
            return
        const { station } = this
        if(!station)
        {
            this.deck = null
            for(const deck of this.decks)
                deck.wanted = 0
            return
        }
        if(!this.decks.length)
            this.setChain()
        if(this.deck?.station === station)
            return this.follow()

        // Still there from the last change, or the quieter one
        const deck = this.decks.find(item => item.station === station) ?? this.decks.reduce((a, b) => a !== this.deck && (b === this.deck || a.fade <= b.fade) ? a : b)
        if(deck.station !== station)
        {
            this.remember(deck)
            deck.element.pause()
            deck.fade = 0
            deck.station = station
            const { element } = deck
            element.src = station.path
            element.loop = !!station.isLoop || this.choice === AUTO
            // Goes on where it was left
            const from = this.places[station.name] ?? 0
            if(from > 1)
                element.addEventListener('loadedmetadata', () => { if(deck.station === station && from < element.duration - 8) element.currentTime = from }, { once: true })
        }
        for(const item of this.decks)
            item.wanted = item === deck ? 1 : 0
        this.deck = deck
        this.follow()
    }

    remember({ station, element })
    {
        if(station)
            this.places[station.name] = element.currentTime
    }

    // Plays or rests
    follow()
    {
        const isOn = !this.isQuiet && !this.isAway && !this.isSwitching && !this.game.audio.mute.active
        for(const deck of this.decks)
            if(isOn && deck.station && (deck.wanted || deck.fade > 0.01))
                deck.element.play()?.catch(() => {})
            else
                deck.element.pause()
    }

    // At the end of a station chosen by hand
    skip()
    {
        if(this.choice === AUTO)
            return
        this.choice = (this.choice + 1) % Radio.STATIONS.length
        this.show()
        this.tune()
    }

    // The key: stations on the air in the car, the own music everywhere else
    press()
    {
        this.game.world?.trail?.kit?.isOn ? this.live.toggle() : this.next()
    }

    leaveCar()
    {
        this.live.leave()
        this.isQuiet = false
        this.follow()
    }

    // By hand: automatic, each station, then off
    next()
    {
        if(this.isSwitching)
            return
        const last = Radio.STATIONS.length - 1
        this.choice = this.choice === AUTO ? 0 : this.choice === - 1 ? AUTO : this.choice === last ? - 1 : this.choice + 1
        try { localStorage.setItem(STORAGE_KEY, this.choice) } catch(error) {}
        for(const deck of this.decks)
            deck.element.pause()
        this.isSwitching = true
        this.game.audio.groups.get('discChange')?.play()
        for(const callback of this.listeners)
            callback()
        this.show()
        gsap.delayedCall(0.7, () => { this.isSwitching = false; this.tune() })
    }

    show()
    {
        const { station } = this
        const isAuto = this.choice === AUTO
        this.game.notifications.show(/* html */`
            <div class="top">
                <div class="title">${isAuto ? 'Automatic radio' : station ? 'Now playing' : 'Radio'}<br /><span class="song-name">${station ? `${station.name} · ${station.by}` : 'Off'}</span></div>
                <div class="music-note-icon"></div>
            </div>
        `, 'song', 3, null, 'radio')
    }

    getScene()
    {
        const { worlds, plane, view, world, weather, dayCycles, terrain } = this.game
        if(worlds?.current)
            return Radio.SCENES[worlds.current.item.name] ? worlds.current.item.name : 'action'
        if(plane?.isActive)
            return 'flight'
        if(view?.chase?.isRacing || world?.arena?.mode)
            return 'action'
        if(terrain && weather)
        {
            const { desert, peak } = weather.biomes
            if(peak.strength > 0.5)
                return 'peak'
            if(desert.strength > 0.5)
                return 'canyon'
        }
        return dayCycles.intervalEvents.get('night')?.inInterval ? 'night' : 'day'
    }

    // A new situation has to last a bit: nothing jumps on a border
    listen(delta)
    {
        const scene = this.getScene()
        if(scene === this.scene)
        {
            this.pending = null
            return
        }
        if(scene !== this.pending)
        {
            this.pending = scene
            this.waited = 0
        }
        this.waited += delta
        if(this.waited < (Radio.SCENES[scene].wait ?? 2.5) || this.isSwitching)
            return
        const before = this.index
        this.scene = scene
        this.pending = null
        if(this.choice === AUTO && this.index !== before)
            this.tune()
    }

    update()
    {
        if(!this.isStarted)
            return
        const { player, physicalVehicle: vehicle, ticker, menu, climate } = this.game
        const { delta } = ticker
        this.listen(delta)
        if(!this.decks.length || this.isAway || this.isSwitching || this.game.audio.mute.active)
            return

        for(const deck of this.decks)
        {
            if(deck.fade === deck.wanted)
                continue
            deck.fade = deck.wanted > deck.fade ? Math.min(1, deck.fade + delta / FADE) : Math.max(0, deck.fade - delta / FADE)
            if(deck.fade === 0)
            {
                this.remember(deck)
                deck.element.pause()
            }
        }

        const isBoosting = !!player?.boosting && player.accelerating > 0
        const speed = Math.min(1, (vehicle?.xzSpeed ?? 0) / 22)
        const open = this.choice === AUTO ? Radio.SCENES[this.scene].open ?? 0 : 0
        // The podium has a song of its own
        const wanted = this.game.party?.moto?.stage ? 0 : menu.state === menu.constructor.OPEN ? 0.1 : isBoosting ? 1 : Math.max(open, speed * 0.6)
        this.level += (wanted - this.level) * Math.min(1, delta * (wanted > this.level ? 5 : 1.4))
        // Behind the thunder
        const storm = this.game.worlds?.current ? 0 : (climate?.amounts.thunder ?? 0) * 0.7
        this.storm += (storm - this.storm) * Math.min(1, delta)
        // A few times per second is enough, the sound card does the rest
        if(!this.gain || ticker.elapsed - (this.last ?? 0) < 0.08)
            return
        this.last = ticker.elapsed
        const { level } = this
        const now = Howler.ctx.currentTime
        this.filter.frequency.setTargetAtTime(1500 * Math.pow(12, level) * (1 - this.storm * 0.55), now, 0.09)
        this.bass.gain.setTargetAtTime(level > 0.6 ? (level - 0.6) * 15 : 0, now, 0.09)
        this.gain.gain.setTargetAtTime(lerp(0.2, 0.46, level) * (1 - this.storm * 0.25), now, 0.09)
        // Same loudness all along
        for(const deck of this.decks)
            deck.gain.gain.setTargetAtTime((deck.station?.gain ?? 0) * Math.sin(deck.fade * Math.PI / 2), now, 0.06)
    }
}
