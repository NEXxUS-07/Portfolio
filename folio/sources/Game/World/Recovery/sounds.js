import { Howler } from 'howler'
import { Game } from '../../Game.js'

// Made here, no recordings: a hook of steel, a rope that creaks, a rope that tears, the motor of the winch
const getContext = () => Howler.ctx?.state === 'running' && !Game.getInstance().audio.mute.active ? Howler.ctx : null

const ring = (context, { type = 'square', from, to = from, length, volume, filter = 2400, delay = 0 }) =>
{
    const start = context.currentTime + delay, tone = context.createOscillator(), gain = context.createGain(), low = context.createBiquadFilter()
    tone.type = type
    tone.frequency.setValueAtTime(from, start)
    tone.frequency.exponentialRampToValueAtTime(to, start + length)
    low.type = 'lowpass'
    low.frequency.value = filter
    gain.gain.setValueAtTime(volume, start)
    gain.gain.exponentialRampToValueAtTime(0.0005, start + length)
    tone.connect(low).connect(gain).connect(Howler.masterGain)
    tone.start(start)
    tone.stop(start + length + 0.02)
}

export const hookSound = () =>
{
    const context = getContext()
    if(!context)
        return
    for(const [ from, delay ] of [ [ 1420, 0 ], [ 2130, 0.01 ], [ 960, 0.09 ] ])
        ring(context, { from, to: from * 0.93, length: 0.16, volume: 0.05, filter: 5200, delay })
}

export const creakSound = (load) =>
{
    const context = getContext()
    context && ring(context, { type: 'sawtooth', from: 74 + load * 60 + Math.random() * 25, to: 60 + Math.random() * 30, length: 0.12 + Math.random() * 0.12, volume: 0.05 * load, filter: 620 })
}

export const snapSound = () =>
{
    const context = getContext()
    if(!context)
        return
    ring(context, { type: 'sawtooth', from: 900, to: 70, length: 0.22, volume: 0.22, filter: 3200 })
    ring(context, { from: 140, to: 50, length: 0.3, volume: 0.18, filter: 700, delay: 0.02 })
}

// Runs as long as the drum turns, lower the harder it pulls
export class Motor
{
    set(isOn, load)
    {
        const context = getContext()
        if((!isOn || !context) && this.tone)
        {
            const { tone, gain } = this
            gain.gain.setTargetAtTime(0, Howler.ctx.currentTime, 0.05)
            tone.stop(Howler.ctx.currentTime + 0.4)
            this.tone = null
        }
        if(!isOn || !context)
            return
        if(!this.tone)
        {
            this.tone = context.createOscillator()
            this.gain = context.createGain()
            const low = context.createBiquadFilter()
            this.tone.type = 'sawtooth'
            low.type = 'lowpass'
            low.frequency.value = 900
            this.gain.gain.value = 0
            this.tone.connect(low).connect(this.gain).connect(Howler.masterGain)
            this.tone.start()
        }
        this.tone.frequency.setTargetAtTime(210 - load * 95, context.currentTime, 0.08)
        this.gain.gain.setTargetAtTime(0.045 + load * 0.035, context.currentTime, 0.06)
    }
}
