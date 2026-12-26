import { Game } from './Game.js'
import { clamp } from './utilities/maths.js'

const STORAGE_KEY = 'ride-live-radio'
const PATIENCE = 9000               // Milliseconds for a station to answer
const VOLUME = 0.55
// The public, community kept list of stations that send for free: radio-browser.info
const LISTS = [ 'https://de1.api.radio-browser.info', 'https://de2.api.radio-browser.info' ]
const SOMA = (name, path) => ({ name, by: 'SomaFM', url: `https://ice1.somafm.com/${path}-128-mp3` })
const ALWAYS = [ SOMA('Groove Salad', 'groovesalad'), SOMA('Secret Agent', 'secretagent'), SOMA('Left Coast 70s', 'seventies'), SOMA('Boot Liquor', 'bootliquor'), SOMA('Indie Pop Rocks', 'indiepop') ]
const clean = (text) => String(text).replace(/[&<>"']/g, letter => `&#${letter.charCodeAt(0)};`)

/**
 * The radio of the car: stations on the air right now. Nothing is loaded before the button is pressed. A station that doesn't answer
 * is skipped. The sound comes straight from the station, so it stays out of the filters of Radio.js
 */
export class LiveRadio
{
    constructor()
    {
        this.game = Game.getInstance()
        this.stations = [ ...ALWAYS ]
        this.isOn = this.isPlaying = false
        this.isAway = false
        this.failed = 0
        this.listeners = []
        this.wanted = null
        try { this.wanted = localStorage.getItem(STORAGE_KEY) } catch(error) {}
        this.index = 0
        this.game.audio.events.on('muteChange', () => { this.follow() })
        document.addEventListener('visibilitychange', () => { this.isAway = document.hidden; this.follow() })
    }

    get station()
    {
        return this.stations[this.index]
    }

    onChange(callback)
    {
        this.listeners.push(callback)
    }

    tell()
    {
        for(const callback of this.listeners)
            callback()
    }

    // On the air, or silent
    async toggle()
    {
        this.isOn = !this.isOn
        this.tell()
        if(!this.isOn)
        {
            this.stop()
            return this.show('Radio off')
        }
        this.failed = 0
        this.show('Tuning in', 'Looking for a station')
        // Made while the finger is still on the button, or the browser doesn't let it play
        this.element ?? this.setElement()
        await this.find()
        this.isOn && this.tune()
    }

    next()
    {
        this.failed = 0
        if(!this.isOn)
            return this.toggle()
        this.index = (this.index + 1) % this.stations.length
        this.tune()
    }

    setElement()
    {
        const element = this.element = document.createElement('audio')
        element.preload = 'none'
        element.volume = VOLUME
        element.addEventListener('playing', () =>
        {
            if(!this.isOn || this.isPlaying)
                return
            clearTimeout(this.timer)
            this.isPlaying = true
            this.failed = 0
            try { localStorage.setItem(STORAGE_KEY, this.station.url) } catch(error) {}
            this.tell()
            this.show(this.station.name, this.station.by)
        })
        element.addEventListener('error', () => { this.skip() })
        element.addEventListener('ended', () => { this.skip() })
    }

    // Stations of the country the clock is set to, before the ones that are always there. Asked once
    async find()
    {
        if(this.isFound)
            return
        this.isFound = true
        const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
        const country = /^Asia\/(Kolkata|Calcutta)$/.test(zone) ? 'IN' : navigator.language?.split('-')[1]?.toUpperCase()
        if(!/^[A-Z]{2}$/.test(country ?? ''))
            return
        for(const list of LISTS)
            try
            {
                const answer = await fetch(`${list}/json/stations/search?countrycode=${country}&hidebroken=true&is_https=true&order=clickcount&reverse=true&limit=40`, { signal: AbortSignal.timeout(3500), credentials: 'omit', referrerPolicy: 'no-referrer' })
                if(!answer.ok)
                    continue
                const known = new Set(), found = []
                // First the ones with a home of their own: real stations
                const all = (await answer.json()).sort((a, b) => !!b.homepage - !!a.homepage)
                for(const { name, url_resolved: url, codec, hls } of all)
                {
                    const title = String(name ?? '').trim().slice(0, 34), keys = [ title.toLowerCase(), String(url).split('?')[0].split('/').pop() || url ]
                    // A plain stream that every browser plays. A long key in the address is only good for some hours
                    if(hls || !/^(MP3|AAC\+?)$/.test(codec) || !/^https:\/\//.test(url) || /\?.{20}/.test(url) || !title || known.has(keys[0]) || keys[1].length > 9 && known.has(keys[1]))
                        continue
                    keys.forEach(key => known.add(key))
                    found.push({ name: title, by: 'On air', url })
                }
                this.stations = [ ...found.slice(0, 12), ...ALWAYS ]
                break
            }
            catch(error) {}
        this.index = Math.max(0, this.stations.findIndex(({ url }) => url === this.wanted))
    }

    tune()
    {
        const { element, station } = this
        this.isPlaying = false
        clearTimeout(this.timer)
        element.src = station.url
        this.tell()
        this.show(station.name, 'Tuning in')
        this.follow()
    }

    // This one is silent: the next one, until all of them were asked
    skip()
    {
        if(!this.isOn || this.isAway || this.game.audio.mute.active || !this.element.getAttribute('src'))
            return
        clearTimeout(this.timer)
        if(++ this.failed >= Math.min(4 + ALWAYS.length, this.stations.length))
        {
            this.isOn = false
            this.stop()
            this.tell()
            return this.show('No station answers', 'Check the connection and press again')
        }
        // Four in a row are silent: on to the ones that hardly ever are
        this.index = this.failed === 4 ? this.stations.length - ALWAYS.length : (this.index + 1) % this.stations.length
        this.tune()
    }

    // Live: paused it would go on where it was, minutes behind
    follow()
    {
        if(!this.isOn || !this.element)
            return
        clearTimeout(this.timer)
        if(this.isAway || this.game.audio.mute.active)
        {
            this.isPlaying = false
            this.element.removeAttribute('src')
            return void this.element.load()
        }
        if(this.element.getAttribute('src') !== this.station.url)
            this.element.src = this.station.url
        this.timer = setTimeout(() => { this.isPlaying || this.skip() }, PATIENCE)
        this.element.play()?.catch((error) =>
        {
            // Not allowed without a touch: the next press
            if(error.name === 'NotAllowedError')
            {
                this.isOn = false
                this.stop()
                this.tell()
                this.show('Radio', 'Press it once more')
            }
        })
    }

    // Lower while somebody talks
    setVolume(share)
    {
        if(this.element)
            this.element.volume = clamp(VOLUME * share, 0, 1)
    }

    stop()
    {
        clearTimeout(this.timer)
        this.isPlaying = false
        if(!this.element)
            return
        this.element.pause()
        this.element.removeAttribute('src')
        this.element.load()
    }

    // Out of the car
    leave()
    {
        if(!this.isOn)
            return
        this.isOn = false
        this.stop()
        this.tell()
    }

    show(title, text = '')
    {
        this.game.notifications.show(`<div class="top"><div class="title">${clean(title)}<br /><span class="song-name">${clean(text)}</span></div><div class="music-note-icon"></div></div>`, 'song', 3, null, 'radio')
    }
}
