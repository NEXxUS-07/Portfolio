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

const noise = (context, { length, volume, from, to = from, sharp = 1, delay = 0, type = 'bandpass' }) =>
{
    const { sampleRate, currentTime } = context, start = currentTime + delay
    const source = context.createBufferSource(), filter = context.createBiquadFilter(), gain = context.createGain()
    if(!noise.buffer)
    {
        noise.buffer = context.createBuffer(1, sampleRate * 2, sampleRate)
        const data = noise.buffer.getChannelData(0)
        for(let i = 0; i < data.length; i++)
            data[i] = Math.random() * 2 - 1
    }
    source.buffer = noise.buffer
    source.loop = true
    filter.type = type
    filter.Q.value = sharp
    filter.frequency.setValueAtTime(from, start)
    filter.frequency.exponentialRampToValueAtTime(to, start + length)
    gain.gain.setValueAtTime(0.0005, start)
    gain.gain.exponentialRampToValueAtTime(volume, start + Math.min(0.012, length * 0.2))
    gain.gain.exponentialRampToValueAtTime(0.0005, start + length)
    source.connect(filter).connect(gain).connect(Howler.masterGain)
    source.start(start, Math.random())
    source.stop(start + length + 0.02)
}

// A dull bang, and the air whistles out, slower and slower
export const puncture = () =>
{
    const context = getContext()
    if(!context)
        return
    ring(context, { type: 'sine', from: 150, to: 42, length: 0.24, volume: 0.5, filter: 900 })
    noise(context, { length: 0.13, volume: 0.6, from: 1900, to: 500, sharp: 0.6 })
    noise(context, { length: 2.5, volume: 0.17, from: 5600, to: 2100, sharp: 1.6, delay: 0.09 })
    for(let i = 0; i < 6; i++)
        noise(context, { length: 0.07, volume: 0.09, from: 260, sharp: 1.2, delay: 0.55 + i * (0.16 + i * 0.03), type: 'lowpass' })
}

export const doorSound = (isOpen) =>
{
    const context = getContext()
    if(!context)
        return
    ring(context, { from: 1250, to: 900, length: 0.05, volume: 0.05, filter: 4200 })
    if(isOpen)
        return creak(context)
    ring(context, { type: 'sine', from: 118, to: 52, length: 0.2, volume: 0.42, filter: 700, delay: 0.05 })
    noise(context, { length: 0.1, volume: 0.22, from: 900, to: 320, sharp: 0.7, delay: 0.05 })
}
const creak = (context) => ring(context, { type: 'sawtooth', from: 210, to: 330, length: 0.42, volume: 0.016, filter: 1300, delay: 0.12 })

export const ratchetSound = () =>
{
    const context = getContext()
    if(context)
        for(let i = 0; i < 5; i++)
            ring(context, { from: 2100 + i * 60, to: 1700, length: 0.022, volume: 0.03, filter: 6000, delay: i * 0.036 })
}

// Each stroke a little higher: the tyre gets hard
export const pumpSound = (done) =>
{
    const context = getContext()
    if(!context)
        return
    noise(context, { length: 0.3, volume: 0.13, from: 700 + done * 500, to: 1500 + done * 900, sharp: 1.4 })
    ring(context, { type: 'sine', from: 95 + done * 40, to: 70, length: 0.09, volume: 0.13, filter: 600, delay: 0.3 })
}

// Two cars touch: plates and a blow, more with "force" from 0 to 1
export const crunchSound = (force) =>
{
    const context = getContext()
    if(!context)
        return
    ring(context, { type: 'sine', from: 135, to: 44, length: 0.22, volume: 0.22 + force * 0.4, filter: 800 })
    noise(context, { length: 0.12 + force * 0.24, volume: 0.14 + force * 0.36, from: 2400, to: 480, sharp: 0.6 })
    for(const from of [ 640, 1130, 1790 ])
        ring(context, { from: from * (0.9 + Math.random() * 0.2), to: from * 0.7, length: 0.09 + force * 0.16, volume: 0.02 + force * 0.04, filter: 3800, delay: Math.random() * 0.05 })
}

// The foot of an elephant
export const stompSound = (near) =>
{
    const context = getContext()
    if(!context || near < 0.03)
        return
    ring(context, { type: 'sine', from: 72, to: 31, length: 0.24, volume: 0.5 * near, filter: 300 })
    noise(context, { length: 0.16, volume: 0.16 * near, from: 420, to: 140, sharp: 0.6 })
}
