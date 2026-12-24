import * as THREE from 'three/webgpu'
import { cameraPosition, color, mix, normalWorld, positionWorld } from 'three/tsl'
import { uniform } from '../utilities/uniform.js'
import { Game } from '../Game.js'
import { buildRival } from './Props.js'
import { clamp } from '../utilities/maths.js'

const STEP = 0.1                // Seconds between two samples
const BYTES = 10                // x, y, z on 2 bytes each (centimetres), then the rotation on 4
const LONGEST = 180             // Seconds
const STORAGE_KEY = 'ride-ghost-'
const CHOICES = [ [ 'both', 'On' ], [ 'mine', 'My best' ], [ 'top', 'Top visitor' ], [ 'off', 'Off' ] ]

const positionA = new THREE.Vector3(), positionB = new THREE.Vector3()
const quaternionA = new THREE.Quaternion(), quaternionB = new THREE.Quaternion()

/**
 * See-through replays of the best rides.
 * The rider's own are kept in the browser, the one of the fastest visitor comes with the leaderboard.
 */
export class Ghosts
{
    static CHOICES = CHOICES

    constructor()
    {
        this.game = Game.getInstance()
        this.ride = null            // Being recorded
        this.last = null            // Finished ride, sent along with the lap time
        this.top = null
        this.choice = 'both'
        try { this.choice = CHOICES.find(([ key ]) => key === localStorage.getItem(`${STORAGE_KEY}choice`))?.[0] ?? 'both' } catch(error) {}

        this.height = 0.87          // From the middle of the bike to the ground

        this.element = this.game.domElement.querySelector('.js-ghost')
        this.nameElement = this.element.querySelector('.js-ghost-name')
        this.gapElement = this.element.querySelector('.js-ghost-gap')
        this.messageTime = 0

        this.riders = {
            mine: this.getRider('#7ff0ff'),
            top: this.getRider('#ffd84a')
        }
        this.game.ticker.events.on('tick', () => { this.update() }, 12)
    }

    getRider(tint)
    {
        this.geometry ??= buildRival(this.game.resources.rivalModel, '#ffffff', '#ffffff')
        const group = new THREE.Group()
        group.visible = false

        // Depth first, so that only the outside is seen through
        const depth = new THREE.Mesh(this.geometry, new THREE.MeshBasicNodeMaterial({ colorWrite: false, transparent: true }))
        depth.renderOrder = 3

        const opacity = uniform(0.4)
        const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false })
        const rim = positionWorld.sub(cameraPosition).normalize().dot(normalWorld).abs().oneMinus().pow(2)
        material.colorNode = mix(color(tint).mul(0.75), color('#ffffff').mul(1.4), rim.mul(0.6))
        material.opacityNode = opacity.mul(rim.mul(0.9).add(0.55))
        const body = new THREE.Mesh(this.geometry, material)
        body.renderOrder = 4
        group.add(depth, body)

        // Name
        const canvas = document.createElement('canvas')
        canvas.width = 512
        canvas.height = 96
        const texture = new THREE.CanvasTexture(canvas)
        texture.colorSpace = THREE.SRGBColorSpace
        const label = new THREE.Sprite(new THREE.SpriteNodeMaterial({ map: texture, transparent: true, depthWrite: false }))
        label.scale.set(3.4, 3.4 * 96 / 512, 1)
        label.renderOrder = 5
        label.visible = false
        this.game.scene.add(group, label)
        return { tint, group, label, canvas, texture, opacity, samples: null, name: '', lean: 0, position: new THREE.Vector3() }
    }

    setName(rider, name)
    {
        if(rider.name === name)
            return
        rider.name = name
        const { canvas } = rider
        const context = canvas.getContext('2d')
        context.clearRect(0, 0, canvas.width, canvas.height)
        context.font = '800 46px Nunito, sans-serif'
        const width = Math.min(500, context.measureText(name).width + 44)
        context.fillStyle = '#1d1721d9'
        context.beginPath()
        context.roundRect((512 - width) / 2, 12, width, 72, 26)
        context.fill()
        context.fillStyle = rider.tint
        context.textAlign = 'center'
        context.textBaseline = 'middle'
        context.fillText(name, 256, 50)
        rider.texture.needsUpdate = true
    }

    /**
     * Samples <=> text
     */
    encode(samples)
    {
        const bytes = new Uint8Array(samples.length * BYTES)
        const view = new DataView(bytes.buffer)
        samples.forEach(({ position, quaternion }, index) =>
        {
            const at = index * BYTES
            position.toArray().forEach((value, axis) => { view.setInt16(at + axis * 2, clamp(Math.round(value * 100), - 32767, 32767), true) })
            quaternion.toArray().forEach((value, axis) => { view.setInt8(at + 6 + axis, Math.round(value * 127)) })
        })
        let text = ''
        for(const byte of bytes)
            text += String.fromCharCode(byte)
        return btoa(text)
    }

    decode(text)
    {
        const raw = atob(text)
        if(raw.length < BYTES * 20 || raw.length % BYTES || raw.length > BYTES * (LONGEST / STEP + 2))
            throw new Error('Unexpected ghost')
        const view = new DataView(Uint8Array.from(raw, character => character.charCodeAt(0)).buffer)
        return { view, count: raw.length / BYTES }
    }

    read({ view }, index, position, quaternion)
    {
        const at = index * BYTES
        position.set(view.getInt16(at, true) / 100, view.getInt16(at + 2, true) / 100, view.getInt16(at + 4, true) / 100)
        quaternion?.set(view.getInt8(at + 6), view.getInt8(at + 7), view.getInt8(at + 8), view.getInt8(at + 9)).normalize()
    }

    getMine(track)
    {
        try
        {
            const { time, data } = JSON.parse(localStorage.getItem(STORAGE_KEY + track))
            return time > 0 ? { time, samples: this.decode(data) } : null
        }
        catch(error) { return null }
    }

    // Fastest visitor on the circuit
    async loadTop()
    {
        try
        {
            const response = await fetch('/api/studio?op=ghost', { signal: AbortSignal.timeout(6000) })
            const top = response.ok ? await response.json() : null
            this.top = top?.data ? { tag: String(top.tag).slice(0, 3), time: top.duration / 1000, samples: this.decode(top.data) } : null
        }
        catch(error) {}
    }

    choose(choice)
    {
        this.choice = choice
        try { localStorage.setItem(`${STORAGE_KEY}choice`, choice) } catch(error) {}
        if(this.ride)
            this.setRiders()
    }

    /**
     * Ride
     */
    setRiders()
    {
        const { track, mine } = this.ride
        const top = track === 'circuit' ? this.top : null
        const isSame = mine && top && Math.abs(mine.time - top.time) < 0.0015
        const wants = (name) => this.choice === 'both' || this.choice === name
        this.riders.top.samples = top && wants('top') ? top.samples : null
        this.riders.mine.samples = mine && wants('mine') && !(isSame && this.riders.top.samples) ? mine.samples : null
        this.setName(this.riders.mine, 'Your best')
        if(top)
            this.setName(this.riders.top, `${top.tag} · No. 1`)
        this.ride.usedTop = this.top

        // The gap is measured to one of them
        this.ride.reference = this.riders.mine.samples ? 'mine' : this.riders.top.samples ? 'top' : null
        this.ride.index = 0
        this.element.classList.toggle('is-visible', !!this.ride.reference)
        this.nameElement.textContent = this.ride.reference ? this.riders[this.ride.reference].name : ''
        this.gapElement.textContent = ''
    }

    // "clock" gives the seconds since the start
    begin(track, clock)
    {
        const { position, quaternion } = this.game.physicalVehicle
        this.last = null
        this.messageTime = 0
        this.ride = { track, clock, mine: this.getMine(track), samples: [], time: 0, before: { time: 0, position: position.clone(), quaternion: quaternion.clone() } }
        this.ride.samples.push({ position: position.clone(), quaternion: quaternion.clone() })
        this.element.classList.remove('is-ahead', 'is-behind')
        this.setRiders()
    }

    end(isFinished = false, time = 0)
    {
        const { ride } = this
        if(!ride)
            return
        this.ride = null
        for(const name in this.riders)
            this.riders[name].group.visible = this.riders[name].label.visible = false
        if(!isFinished)
        {
            this.element.classList.remove('is-visible')
            return
        }

        const reference = ride.reference === 'mine' ? ride.mine.time : ride.reference === 'top' ? this.top?.time : null
        const isRecorded = time <= LONGEST && ride.samples.length >= 20
        const isBest = isRecorded && (!ride.mine || time < ride.mine.time)
        if(isRecorded)
        {
            this.last = { track: ride.track, duration: Math.round(time * 1000), data: this.encode(ride.samples) }
            if(isBest)
                try { localStorage.setItem(STORAGE_KEY + ride.track, JSON.stringify({ time, data: this.last.data })) } catch(error) {}
        }

        if(reference)
        {
            this.nameElement.textContent = time < reference ? 'Ghost beaten by' : 'The ghost won by'
            this.setGap(time - reference, false)
        }
        else if(isBest)
        {
            this.nameElement.textContent = ride.mine ? 'New best ghost saved' : 'Ghost saved. Race it next time!'
            this.gapElement.textContent = ''
            this.element.classList.remove('is-ahead', 'is-behind')
        }
        this.element.classList.toggle('is-visible', !!reference || isBest)
        this.messageTime = 6
    }

    setGap(gap, isSigned = true)
    {
        this.gapElement.textContent = `${isSigned ? gap < 0 ? '−' : '+' : ''}${Math.abs(gap).toFixed(1)} s`
        this.element.classList.toggle('is-ahead', gap < 0)
        this.element.classList.toggle('is-behind', gap >= 0)
    }

    record(time)
    {
        const { ride } = this
        const { position, quaternion } = this.game.physicalVehicle
        const { before } = ride
        const isJump = before.position.distanceTo(position) > 4
        while(ride.samples.length * STEP <= time && ride.samples.length <= LONGEST / STEP)
        {
            const wanted = ride.samples.length * STEP
            const k = isJump ? 1 : clamp((wanted - before.time) / Math.max(0.0001, time - before.time), 0, 1)
            ride.samples.push({ position: before.position.clone().lerp(position, k), quaternion: before.quaternion.clone().slerp(quaternion, k) })
        }
        before.time = time
        before.position.copy(position)
        before.quaternion.copy(quaternion)
    }

    play(rider, time, delta)
    {
        const { samples, group, label } = rider
        const at = time / STEP
        const isShown = !!samples && at < samples.count - 1
        group.visible = label.visible = isShown
        if(!isShown)
            return
        const index = Math.floor(at)
        this.read(samples, index, positionA, quaternionA)
        this.read(samples, index + 1, positionB, quaternionB)
        const k = positionA.distanceTo(positionB) > 6 ? 0 : at - index

        // Lean in the turns
        const turn = 2 * (quaternionB.y * quaternionA.w - quaternionA.y * quaternionB.w) * Math.sign(quaternionA.dot(quaternionB) || 1) / STEP
        rider.lean += (clamp(- turn * 0.22, - 0.5, 0.5) - rider.lean) * Math.min(1, delta * 6)
        group.position.lerpVectors(positionA, positionB, k)
        group.quaternion.slerpQuaternions(quaternionA, quaternionB, k)
        group.translateY(- this.height)
        group.rotateX(rider.lean)
        rider.position.copy(group.position)
        label.position.copy(group.position)
        label.position.y += 3.2

        // Never in the way
        const distance = group.position.distanceTo(this.game.player.position)
        const near = clamp((distance - 1.5) / 4, 0, 1)
        rider.opacity.value = 0.14 + near * 0.46
        label.material.opacity = near
        label.visible = near > 0.05
    }

    // How long ago (or how much later) the ghost was here
    updateGap(time)
    {
        const { ride } = this
        const { samples } = this.riders[ride.reference]
        const player = this.game.player.position
        let best = Infinity, index = ride.index
        for(let i = Math.max(0, ride.index - 10); i <= Math.min(samples.count - 1, ride.index + 60); i++)
        {
            this.read(samples, i, positionA)
            const distance = Math.hypot(positionA.x - player.x, positionA.z - player.z) + Math.abs(i - ride.index) * 0.01
            if(distance < best)
            {
                best = distance
                index = i
            }
        }
        if(best > 25)
            return
        ride.index = index
        if(time - (ride.shown ?? - 1) > 0.25)
        {
            ride.shown = time
            this.setGap(time - index * STEP)
        }
    }

    update()
    {
        const { delta } = this.game.ticker
        if(this.messageTime > 0 && (this.messageTime -= delta) <= 0 && !this.ride)
            this.element.classList.remove('is-visible')
        if(!this.ride)
            return

        // Arrived after the start
        if(this.ride.track === 'circuit' && this.top !== this.ride.usedTop && this.ride.time < 3)
            this.setRiders()

        const time = this.ride.time = this.ride.clock()
        this.record(time)
        for(const name in this.riders)
            this.play(this.riders[name], time, delta)
        if(this.ride.reference)
            this.updateGap(time)
    }
}
