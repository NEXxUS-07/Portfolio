import * as THREE from 'three/webgpu'
import { CARS } from '../../data/offroad.js'

const ARROW = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>'
const EYE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z"/><circle cx="12" cy="12" r="3"/></svg>'

/**
 * Ghost view: the camera goes along with a friend, the own ride waits with the brake on.
 * View and Chase ask for "subject", which looks like the physical vehicle of the friend
 */
export class Watch
{
    constructor(party)
    {
        this.party = party
        this.game = party.game
        this.id = null
        this.subject = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), forward: new THREE.Vector3(1, 0, 0), upward: new THREE.Vector3(0, 1, 0), last: new THREE.Vector3(), xzSpeed: 0, forwardSpeed: 0, isTruck: false }
        const element = this.element = document.createElement('div')
        element.className = 'watch-bar'
        element.setAttribute('role', 'dialog')
        element.setAttribute('aria-label', 'Ghost view')
        element.innerHTML = `<button data-step="-1" aria-label="Friend before">${ARROW}</button><p>${EYE}<strong></strong><span></span></p><button data-step="1" aria-label="Next friend">${ARROW}</button><button data-act="join">Join</button><button data-act="back" class="is-main">Back to mine</button>`
        this.ui = { name: element.querySelector('strong'), text: element.querySelector('span'), join: element.querySelector('[data-act=join]'), steps: element.querySelectorAll('[data-step]') }
        for(const type of [ 'pointerdown', 'touchstart' ])
            element.addEventListener(type, (event) => { event.stopPropagation() }, { passive: true })
        element.addEventListener('click', (event) =>
        {
            const button = event.target.closest('button')
            if(!button)
                return
            button.blur()
            if(button.dataset.step)
                return this.step(Number(button.dataset.step))
            const { id } = this
            this.stop()
            button.dataset.act === 'join' && party.joinRider(id)
        })
        this.game.domElement.append(element)
        addEventListener('keydown', (event) => { if(event.code === 'Escape' && this.isOn) this.stop() })
        // After the riders have moved
        this.game.ticker.events.on('tick', () => { this.update() }, 12)
    }

    get isOn()
    {
        return this.id !== null
    }

    get rider()
    {
        return this.party.riders.get(this.id)
    }

    // On the island or in one of the off-road maps. The small worlds are other places
    canWatch(rider)
    {
        return !!rider?.isKnown && !this.party.getWorld(rider)
    }

    getList()
    {
        return [ ...this.party.riders.values() ].filter(rider => this.canWatch(rider))
    }

    start(id)
    {
        const { party, game } = this, { worlds, world: { trail }, overlay, terrain, plane, studio } = game, rider = party.riders.get(id)
        if(!this.canWatch(rider))
            return party.tell('Not to be seen now', `${rider?.name ?? 'Your friend'} is in another world`)
        // Not in the middle of a countdown, a flight or another game
        const isFree = trail.run ? trail.run.state === 'running' && !trail.isTowing && !worlds.isMoving : worlds.canMove
        if(!isFree || worlds.isAway || plane.isActive || party.race || studio.mode || this.isWaiting)
            return party.tell('Not now', 'Finish this first, then watch your friend')
        party.hide()
        this.isWaiting = true
        overlay.show(async () =>
        {
            const { x, z } = rider.position
            if(terrain.getRadius(x, z) > 230)
                await Promise.race([ worlds.load('amazon').then(world => world && worlds.warm(world)), new Promise(resolve => setTimeout(resolve, 20000)) ])
            this.isWaiting = false
            if(party.riders.has(id))
                this.set(id)
            overlay.hide()
        })
    }

    set(id)
    {
        const { game, subject } = this
        this.id = id
        const { rider } = this
        subject.position.copy(rider.position)
        subject.last.copy(rider.position)
        subject.quaternion.copy(rider.quaternion)
        subject.xzSpeed = subject.forwardSpeed = 0
        this.read(rider)
        this.look()
        this.steps()
        this.element.classList.add('is-visible')
        document.documentElement.classList.add('is-watching')
        this.tick = 0
    }

    // The camera is there at once
    look(position = this.subject.position, forward = this.subject.forward)
    {
        const { view } = this.game
        view.focusPoint.isTracking = true
        view.focusPoint.trackedPosition.copy(position)
        view.focusPoint.position.set(position.x, view.focusPoint.position.y, position.z)
        view.focusPoint.smoothedPosition.set(position.x, view.focusPoint.smoothedPosition.y, position.z)
        view.chase.height = position.y
        view.chase.face(Math.atan2(- forward.z, forward.x))
    }

    steps()
    {
        const isMany = this.getList().length > 1
        for(const button of this.ui.steps)
            button.hidden = !isMany
    }

    step(way)
    {
        const list = this.getList(), at = list.findIndex(({ id }) => id === this.id)
        if(list.length > 1)
            this.start(list[(at + way + list.length) % list.length].id)
    }

    stop()
    {
        if(!this.isOn)
            return
        const { game } = this, { physicalVehicle: vehicle, overlay, player } = game
        this.element.classList.remove('is-visible')
        document.documentElement.classList.remove('is-watching')
        this.id = null
        vehicle.handbrake = 0           // A car knows its own one, see World/CarKit.js
        // Falling, water and rocks had no meaning for an empty car
        if(game.world.trail.run)
            game.world.trail.run.calm = 2.5
        const isFar = this.subject.position.distanceTo(player.position) > 60
        this.look(player.position, vehicle.forward)
        isFar && overlay.show(() => { overlay.hide() })
    }

    read(rider)
    {
        const { subject } = this
        subject.isTruck = !!rider.isTruck
        subject.quaternion.copy(rider.quaternion)
        subject.forward.set(1, 0, 0).applyQuaternion(rider.quaternion)
        subject.upward.set(0, 1, 0).applyQuaternion(rider.quaternion)
        subject.position.copy(rider.position)
    }

    update()
    {
        if(!this.isOn)
            return
        const { rider, subject, ui, game, party } = this, { trail } = game.world, delta = Math.max(0.001, Math.min(0.1, game.ticker.delta))
        // Gone, or a game of one's own begins
        if(!this.canWatch(rider) || game.worlds.isAway || party.race || trail.run && trail.run.state !== 'running')
        {
            rider || party.tell('Your friend is gone', 'Back to your own ride')
            return this.stop()
        }
        game.physicalVehicle.handbrake = true
        this.read(rider)
        const speed = Math.min(40, Math.hypot(subject.position.x - subject.last.x, subject.position.z - subject.last.z) / delta)
        const way = (subject.position.x - subject.last.x) * subject.forward.x + (subject.position.z - subject.last.z) * subject.forward.z
        subject.xzSpeed += (speed / 2 - subject.xzSpeed) * Math.min(1, delta * 5)
        subject.forwardSpeed = subject.xzSpeed * (way < 0 ? - 1 : 1)
        // Moved to another place
        if(subject.position.distanceTo(subject.last) > 25)
            this.look()
        subject.last.copy(subject.position)
        this.tick -= delta
        if(this.tick > 0)
            return
        this.tick = 0.5
        this.steps()
        const map = party.getMap(rider), away = Math.round(rider.position.distanceTo(game.player.position))
        ui.name.textContent = rider.name
        ui.text.textContent = [ rider.isTruck ? CARS[rider.isTruck]?.title : rider.isFlying ? 'Plane' : 'Bike', map && map.title, rider.progress !== null && map ? `${Math.round(rider.progress * 100)}%` : '', `${away} m away` ].filter(Boolean).join(' · ')
        ui.join.textContent = map ? 'Join the drive' : 'Ride there'
    }
}
