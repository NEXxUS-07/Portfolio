/**
 * Live voice in a room. The sound goes directly from device to device, never through the server, and nobody records it.
 * The microphone is off until its button is tapped, and it is let go when it is turned off. Until then it stays on: after a phone
 * call, a locked screen or a new connection it is taken again
 */
export class Voice
{
    constructor(party)
    {
        this.party = party
        this.track = null
        this.isWanted = false           // Turned on by the visitor, and not off again
        this.sounds = new Map()         // Of each rider: { audio, receiver, isMuted, heard }
        this.button = party.game.domElement.querySelector('.js-voice-trigger')
        this.button.addEventListener('click', () => { this.button.blur(); this.toggle() })
        // A phone may only play sound after a tap
        addEventListener('pointerdown', () => { for(const { audio } of this.sounds.values()) if(audio.paused) audio.play().catch(() => {}) }, { passive: true })
        document.addEventListener('visibilitychange', () => { if(!document.hidden) this.takeAgain() })
        party.game.ticker.events.on('tick', () => { this.update() }, 13)
        this.refresh()
    }

    async toggle()
    {
        if(this.isWanted)
            return this.stop()
        if(await this.take())
            this.party.tell('Microphone on', 'Everybody in the room hears you', 2)
    }

    // The phone took it away, for a call for example
    async takeAgain(tries = 5)
    {
        clearTimeout(this.timer)
        if(!this.isWanted || !this.party.isOn || document.hidden || this.track?.readyState === 'live')
            return
        for(const { audio } of this.sounds.values())
            audio.paused && audio.play().catch(() => {})
        if(await this.take(true) || !this.isWanted)
            return
        if(tries > 0)
            this.timer = setTimeout(() => { this.takeAgain(tries - 1) }, 2500)
        else
            this.stop()
    }

    async take(isAgain = false)
    {
        if(this.isAsking)
            return false
        this.isAsking = true
        try
        {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
            const track = stream.getAudioTracks()[0]
            // Left the room or turned off in the meantime
            if(!this.party.isOn || isAgain && !this.isWanted)
                track.stop()
            else
            {
                this.track = track
                this.isWanted = true
                track.addEventListener('ended', () => { if(this.track === track) this.takeAgain() })
                this.party.link.setTrack(track)
            }
        }
        catch(error)
        {
            isAgain || this.party.tell('No microphone', error.name === 'NotAllowedError' ? 'Allow it for this page in your browser' : 'None was found on this device', 3.5)
        }
        this.isAsking = false
        this.refresh()
        return this.track?.readyState === 'live'
    }

    stop()
    {
        clearTimeout(this.timer)
        this.isWanted = false
        this.track?.stop()
        this.track = null
        this.party.link.setTrack(null)
        this.refresh()
    }

    refresh()
    {
        const { button, isWanted, party } = this
        if(party.link.isRenewing)
            return
        if(isWanted && !party.isOn)
            return this.stop()
        button.classList.toggle('is-on', party.isOn && !!navigator.mediaDevices?.getUserMedia)
        button.classList.toggle('is-live', isWanted)
        button.setAttribute('aria-pressed', isWanted)
        button.setAttribute('aria-label', isWanted ? 'Turn the microphone off' : 'Talk to the room')
    }

    hear(id, track, receiver)
    {
        this.remove(id)
        const audio = new Audio()
        audio.srcObject = new MediaStream([ track ])
        audio.muted = !!this.muted?.has(id)
        audio.play().catch(() => {})
        this.sounds.set(id, { audio, receiver, heard: 0 })
    }

    remove(id)
    {
        const sound = this.sounds.get(id)
        if(!sound)
            return
        sound.audio.pause()
        sound.audio.srcObject = null
        this.sounds.delete(id)
    }

    isMuted(id)
    {
        return !!this.muted?.has(id)
    }

    mute(id)
    {
        this.muted ??= new Set()
        this.muted.has(id) ? this.muted.delete(id) : this.muted.add(id)
        const sound = this.sounds.get(id)
        if(sound)
            sound.audio.muted = this.muted.has(id)
    }

    // Who speaks has a microphone next to the name
    update()
    {
        const now = performance.now()
        if(now - (this.last ?? 0) < 180)
            return
        this.last = now
        for(const [ id, sound ] of this.sounds)
        {
            const rider = this.party.riders.get(id)
            if(!rider)
                continue
            // The last one stays in the list for a while after the microphone is off
            const source = sound.receiver.getSynchronizationSources?.()[0]
            if(source && source.timestamp !== sound.stamp && (source.audioLevel ?? 0) > 0.015)
                sound.heard = now
            sound.stamp = source?.timestamp
            const isTalking = sound.heard > now - 900 && !this.isMuted(id)
            if(isTalking !== !!rider.isTalking)
            {
                rider.isTalking = isTalking
                this.party.drawName(rider, rider.name || this.party.link.peers.get(id)?.name || '')
            }
        }
    }
}
