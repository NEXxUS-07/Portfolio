import gsap from 'gsap'
import { Howler } from 'howler'
import { Game } from './Game.js'
import { lerp } from './utilities/maths.js'

const STORAGE_KEY = 'ride-radio'

/**
 * Music to ride to. It sounds far away when the bike rests, opens up with the speed, and hits hard with the boost.
 * One stream only, whatever the station: nothing is decoded ahead, which phones like.
 */
export class Radio
{
    // "gain" brings them to the same loudness
    static STATIONS = [
        { name: 'Neon Rider', by: 'NEXXUS29', path: 'sounds/musics/NeonRider.mp3', gain: 0.42, isLoop: true },
        { name: 'Sudo', by: 'Kounine', path: 'sounds/musics/Sudo.mp3', gain: 0.8 },
        { name: 'Boy', by: 'Kounine', path: 'sounds/musics/Boy.mp3', gain: 1.2 },
        { name: 'Baguira', by: 'Kounine', path: 'sounds/musics/Baguira.mp3', gain: 1.25 }
    ]

    constructor()
    {
        this.game = Game.getInstance()
        const { STATIONS } = Radio
        const saved = parseInt(localStorage.getItem(STORAGE_KEY) ?? 0)
        this.index = saved >= - 1 && saved < STATIONS.length ? saved : 0        // - 1 is off
        this.level = 0
        this.listeners = []
        this.isSwitching = false
        this.isAway = false
        this.isStarted = false

        this.game.inputs.addActions([ { name: 'radio', categories: [ 'wandering', 'racing', 'tour' ], keys: [ 'Keyboard.KeyN' ] } ])
        this.game.inputs.events.on('radio', (action) => { if(action.active) this.next() })
        this.game.audio.events.on('muteChange', () => { this.follow() })
        addEventListener('blur', () => { this.isAway = true; this.follow() })
        addEventListener('focus', () => { this.isAway = false; this.follow() })
        document.addEventListener('visibilitychange', () => { this.isAway = document.hidden; this.follow() })
        // The browser may refuse until the page is touched
        for(const type of [ 'pointerup', 'keydown' ])
            addEventListener(type, () => { if(this.element?.paused) this.follow() }, { passive: true })
        this.game.ticker.events.on('tick', () => { this.update() }, 14)
    }

    get station()
    {
        return Radio.STATIONS[this.index] ?? null
    }

    get title()
    {
        return this.station?.name ?? 'Off'
    }

    onChange(callback)
    {
        this.listeners.push(callback)
        callback()
    }

    start()
    {
        this.isStarted = true
        this.tune()
    }

    setChain()
    {
        this.element = document.createElement('audio')
        this.element.preload = 'none'
        this.element.addEventListener('ended', () => { this.next(false) })
        const context = Howler.ctx
        if(!context)
            return
        this.filter = context.createBiquadFilter()
        this.filter.type = 'lowpass'
        this.filter.Q.value = 0.4
        this.bass = context.createBiquadFilter()
        this.bass.type = 'lowshelf'
        this.bass.frequency.value = 130
        this.gain = context.createGain()
        this.gain.gain.value = 0
        context.createMediaElementSource(this.element).connect(this.filter).connect(this.bass).connect(this.gain).connect(Howler.masterGain)
    }

    tune()
    {
        for(const callback of this.listeners)
            callback()
        if(!this.isStarted)
            return
        if(!this.station)
            return this.element?.pause()
        if(!this.element)
            this.setChain()
        this.element.src = this.station.path
        this.element.loop = !!this.station.isLoop
        this.follow()
    }

    // Plays or rests
    follow()
    {
        if(!this.element)
            return
        if(this.station && !this.isAway && !this.isSwitching && !this.game.audio.mute.active)
            this.element.play()?.catch(() => {})
        else
            this.element.pause()
    }

    // The next station, "Off" comes after the last one when chosen by hand
    next(withOff = true)
    {
        if(this.isSwitching)
            return
        const count = Radio.STATIONS.length
        this.index = withOff ? (this.index + 2) % (count + 1) - 1 : (this.index + 1) % count
        try { localStorage.setItem(STORAGE_KEY, this.index) } catch(error) {}
        this.element?.pause()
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
        this.game.notifications.show(/* html */`
            <div class="top">
                <div class="title">${station ? 'Now playing' : 'Radio'}<br /><span class="song-name">${station ? `${station.name} · ${station.by}` : 'Off'}</span></div>
                <div class="music-note-icon"></div>
            </div>
        `, 'song', 3, null, 'radio')
    }

    update()
    {
        if(!this.element || this.element.paused || !this.station)
            return
        const { player, physicalVehicle: vehicle, ticker, menu } = this.game
        const isBoosting = !!player?.boosting && player.accelerating > 0
        const speed = Math.min(1, (vehicle?.xzSpeed ?? 0) / 22)
        const wanted = menu.state === menu.constructor.OPEN ? 0.1 : isBoosting ? 1 : speed * 0.6
        this.level += (wanted - this.level) * Math.min(1, ticker.delta * (wanted > this.level ? 5 : 1.4))
        // A few times per second is enough, the sound card does the rest
        if(!this.gain || ticker.elapsed - (this.last ?? 0) < 0.08)
            return
        this.last = ticker.elapsed
        const { level } = this
        const now = Howler.ctx.currentTime
        this.filter.frequency.setTargetAtTime(1500 * Math.pow(12, level), now, 0.09)
        this.bass.gain.setTargetAtTime(level > 0.6 ? (level - 0.6) * 15 : 0, now, 0.09)
        this.gain.gain.setTargetAtTime(this.station.gain * lerp(0.2, 0.46, level), now, 0.09)
    }
}
