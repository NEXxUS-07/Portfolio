/**
 * Live voice in a room. The sound goes directly from device to device, never through the server, and nobody records it.
 * The microphone is off until its button is tapped, and it is let go when it is turned off
 */
export class Voice
{
    constructor(party)
    {
        this.party = party
        this.track = null
        this.sounds = new Map()         // Of each rider: { audio, receiver, isMuted, heard }
        this.button = party.game.domElement.querySelector('.js-voice-trigger')
        this.button.addEventListener('click', () => { this.button.blur(); this.toggle() })
        // A phone may only play sound after a tap
        addEventListener('pointerdown', () => { for(const { audio } of this.sounds.values()) if(audio.paused) audio.play().catch(() => {}) }, { passive: true })
        party.game.ticker.events.on('tick', () => { this.update() }, 13)
        this.refresh()
    }

    async toggle()
    {
        if(this.track)
            return this.stop()
        if(this.isAsking)
            return
        this.isAsking = true
        try
        {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
            const track = stream.getAudioTracks()[0]
            // Left the room in the meantime
            if(!this.party.isOn)
                track.stop()
            else
            {
                this.track = track
                track.addEventListener('ended', () => { if(this.track === track) this.stop() })
                this.party.link.setTrack(track)
                this.party.tell('Microphone on', 'Everybody in the room hears you', 2)
            }
        }
        catch(error)
        {
            this.party.tell('No microphone', error.name === 'NotAllowedError' ? 'Allow it for this page in your browser' : 'None was found on this device', 3.5)
        }
        this.isAsking = false
        this.refresh()
    }

    stop()
    {
        this.track?.stop()
        this.track = null
        this.party.link.setTrack(null)
        this.refresh()
    }

    refresh()
    {
        const { button, track, party } = this
        if(track && !party.isOn)
            return this.stop()
        button.classList.toggle('is-on', party.isOn && !!navigator.mediaDevices?.getUserMedia)
        button.classList.toggle('is-live', !!track)
        button.setAttribute('aria-pressed', !!track)
        button.setAttribute('aria-label', track ? 'Turn the microphone off' : 'Talk to the room')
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
