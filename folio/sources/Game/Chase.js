import * as THREE from 'three/webgpu'
import gsap from 'gsap'
import { Game } from './Game.js'
import { Events } from './Events.js'
import { clamp, lerp } from './utilities/maths.js'

const STORAGE_KEY = 'ride-camera'
const SEAT = { x: 0.78, y: 0.86 }       // Of the view over the bonnet, from the middle of the physics
const WHEEL_SEAT = { x: - 2.7, y: 0.35, z: 2.15 }     // Beside the car: the front and the rear tyre are seen
const CAR_VIEWS = [ 'far', 'close', 'low', 'spot', 'wheel', 'front' ], OUTSIDE = [ 'far', 'close', 'low', 'spot' ]
const wrap = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle))

/**
 * Camera behind the bike, everywhere by default. Races and free riding are switched separately.
 * It swings the usual camera around the rider: `progress` goes from the view from above (0) to behind (1).
 */
export class Chase
{
    constructor()
    {
        this.game = Game.getInstance()
        this.events = new Events()

        this.active = false
        this.progress = 0
        this.amount = 0         // Progress, without the close-ups
        this.yaw = 0
        this.turn = 0           // From the usual angle to the one behind the bike, never jumps by a full turn
        this.phi = Math.PI * 0.425
        this.fov = { base: 25, landscape: 50, portrait: 64 }
        this.wide = 0           // On the phone, in a car
        this.film = null        // Somebody else holds the camera: (eye, aim) => how much, 0 ends it
        this.target = new THREE.Vector3()
        this.offset = new THREE.Vector3()
        this.lowOffset = new THREE.Vector3()
        this.height = 0
        this.isDrone = false
        this.drone = 0          // From behind the bike (0) to up in the air (1)
        this.orbit = 0          // The drone circles around when the bike stops
        this.time = 0
        this.room = 1           // Shorter when something is in the way
        this.arrival = 0        // After a change of place the camera comes closer, 1 to 0
        this.push = 0           // Speed: the view opens, 0 to 1 and a bit more
        this.kick = { value: 0, speed: 0 }          // A landing goes through the camera
        this.carView = 'far'    // In a car: 'far' over what comes next, 'close', 'low' behind the wheels, 'spot' from above to place them, 'wheel' beside the tyres, 'front' over the bonnet
        this.seated = null      // The last seat in the car, 'wheel' or 'front'
        this.front = 0
        this.far = 0
        this.under = 0          // How much of the views 'low' and 'spot'
        this.above = 0
        this.look = { yaw: 0, pitch: 0, rest: 0, touch: null }      // Turned by hand, all the way around
        this.seat = new THREE.Vector3()
        this.seatTurn = new THREE.Quaternion()
        this.seatLook = new THREE.Quaternion()
        this.low = 0            // Ducks under what is above: start gantry, arches

        this.choice = { race: true, ride: true }
        try { Object.assign(this.choice, JSON.parse(localStorage.getItem(STORAGE_KEY))) } catch(error) {}
        if(OUTSIDE.includes(this.choice.car))
            this.carView = this.choice.car

        this.game.inputs.addActions([ { name: 'camera', categories: [ 'wandering', 'racing' ], keys: [ 'Keyboard.KeyC' ] } ])
        this.game.inputs.events.on('camera', (action) => { if(action.active) this.toggle() })
        this.game.inputs.addActions([ { name: 'drone', categories: [ 'wandering', 'racing' ], keys: [ 'Keyboard.KeyV' ] } ])
        this.game.inputs.events.on('drone', (action) => { if(action.active) this.toggleDrone() })
        this.setLook()
    }

    // Drag to look around: the mouse anywhere, a finger that doesn't steer, or the right stick of a gamepad
    setLook()
    {
        const element = this.game.canvasElement, { look } = this
        const turn = (x, y) =>
        {
            const speed = 4.2 / Math.min(innerWidth, innerHeight)
            look.yaw = wrap(look.yaw - x * speed)
            look.pitch = clamp(look.pitch - y * speed * 0.6, - 0.75, 0.6)
            look.rest = 2.2
        }
        let mouse = null
        element.addEventListener('mousedown', (event) => { if(this.active && event.button === 0) mouse = { x: event.clientX, y: event.clientY, isOn: false } })
        addEventListener('mousemove', (event) =>
        {
            if(!mouse)
                return
            const x = event.clientX - mouse.x, y = event.clientY - mouse.y
            // A click is not a drag
            if(!mouse.isOn && Math.hypot(x, y) < 5)
                return
            Object.assign(mouse, { x: event.clientX, y: event.clientY, isOn: true })
            if(!this.game.controls?.isMouse)
                turn(x, y)
        })
        addEventListener('mouseup', () => { mouse = null })

        element.addEventListener('touchstart', (event) =>
        {
            // The first finger may be the one that steers, with the slider the one on its half of the screen
            const { stick, controls } = this.game
            const touch = [ ...event.changedTouches ].find(({ identifier, clientX }) => controls.isButtons || (stick.active ? stick.identifier !== identifier : controls.isSlider && (!stick.isUsable || !stick.isMine(clientX))))
            if(this.active && touch && !look.touch)
                look.touch = { id: touch.identifier, x: touch.clientX, y: touch.clientY, isOn: false }
        }, { passive: true })
        element.addEventListener('touchmove', (event) =>
        {
            const touch = look.touch && [ ...event.changedTouches ].find(({ identifier }) => identifier === look.touch.id)
            if(!touch)
                return
            // A thumb that only rests, or slips off a pedal, doesn't turn the picture
            if(!look.touch.isOn && Math.hypot(touch.clientX - look.touch.x, touch.clientY - look.touch.y) < 12)
                return
            if(look.touch.isOn)
                turn(touch.clientX - look.touch.x, (touch.clientY - look.touch.y) * (this.isSteady() ? 0.6 : 1))
            look.touch.isOn = true
            look.touch.x = touch.clientX
            look.touch.y = touch.clientY
        }, { passive: true })
        for(const type of [ 'touchend', 'touchcancel' ])
            element.addEventListener(type, (event) => { if([ ...event.changedTouches ].some(({ identifier }) => identifier === look.touch?.id)) look.touch = null })
        this.turnLook = turn
        // On a phone in a car: a wider picture. It stands still until a thumb is drawn over it, all the way around to both sides
        this.isSteady = () => !!this.game.physicalVehicle?.isTruck && document.documentElement.classList.contains('is-mode-touch') && !!this.game.world?.trail?.run && !this.game.world.trail.kit.cockpit.isPicking
        this.isDragging = () => !!mouse?.isOn || !!look.touch?.isOn
    }

    // Goes back behind the rider while riding on, stays while standing
    updateLook(delta)
    {
        const { look } = this, { right } = this.game.inputs.gamepad.joysticks
        if(right.active)
            this.turnLook(right.safeX * delta * 420, right.safeY * delta * 300)
        if(this.isDragging())
            return
        look.rest = Math.max(0, look.rest - delta)
        if(look.rest === 0 && (this.vehicle?.xzSpeed ?? 0) > 1.2 && (look.yaw || look.pitch))
        {
            const keep = Math.exp(- delta * 2.6)
            look.yaw *= keep
            look.pitch *= keep
            if(Math.abs(look.yaw) + Math.abs(look.pitch) < 0.002)
                look.yaw = look.pitch = 0
        }
    }

    // One's own, or the one of a friend in the ghost view
    get vehicle()
    {
        const { party, physicalVehicle } = this.game
        return party?.watch.isOn ? party.watch.subject : physicalVehicle
    }

    get isRacing()
    {
        const circuit = this.game.world?.areas?.circuit
        return this.game.world?.arena?.mode?.name === 'race' || !!this.game.world?.trail?.run || !!circuit && circuit.state !== circuit.constructor.STATE_PENDING
    }

    toggle()
    {
        const key = this.isRacing ? 'race' : 'ride'
        // In a car: from above, close behind, beside the wheels, over the bonnet
        if(this.game.physicalVehicle?.isTruck && this.active && !this.isDrone)
        {
            this.carView = CAR_VIEWS[(CAR_VIEWS.indexOf(this.carView) + 1) % CAR_VIEWS.length]
            this.look.yaw = this.look.pitch = 0
            this.game.audio.groups.get('click')?.play()
            if(OUTSIDE.includes(this.carView))
            {
                this.choice.car = this.carView
                try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.choice)) } catch(error) {}
            }
            return
        }
        if(!this.hasLeft && !this.isRacing && !this.isDrone)
        {
            this.hasLeft = this.choice.ride = true
            return
        }

        // From the drone, always land behind the bike
        this.choice[key] = this.isDrone || !this.choice[key]
        if(this.isDrone)
            this.toggleDrone()
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.choice)) } catch(error) {}
    }

    // Sits on the car
    get isFront()
    {
        return this.carView === 'front' || this.carView === 'wheel'
    }

    leaveCar()
    {
        if(this.isFront)
            this.carView = this.choice.car ?? 'far'
    }

    // Whether something stands between the camera and the car
    isBetween(position, room = 6)
    {
        const { position: from } = this.game.view.camera, { position: to } = this.game.physicalVehicle
        const x = to.x - from.x, z = to.z - from.z, length = Math.hypot(x, z) || 1
        const along = ((position.x - from.x) * x + (position.z - from.z) * z) / length, side = Math.abs((position.x - from.x) * z - (position.z - from.z) * x) / length
        return along > - 1.5 && along < length + 0.5 && side < room
    }

    toggleDrone()
    {
        this.isDrone = !this.isDrone
        gsap.to(this, { drone: this.isDrone ? 1 : 0, duration: this.reduced ? 0 : 1.8, ease: 'power2.inOut', overwrite: 'auto' })
    }

    get reduced()
    {
        return window.matchMedia('(prefers-reduced-motion: reduce)').matches
    }

    setActive(active)
    {
        this.active = active
        this.turn = wrap(this.turn)
        if(active)
            this.game.view.focusPoint.isTracking = true
        gsap.to(this, { progress: active ? 1 : 0, duration: this.reduced ? 0 : 1.6, ease: 'power2.inOut', overwrite: 'auto' })
        this.events.trigger('change', [ active ])
    }

    // Free distance between the rider and the camera
    getRoom(target, offset, radius)
    {
        const { RAPIER, physics } = this.game
        const ray = new RAPIER.Ray(target, { x: offset.x / radius, y: offset.y / radius, z: offset.z / radius })
        const flags = RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC | RAPIER.QueryFilterFlags.EXCLUDE_SENSORS
        const hit = physics.world.castRay(ray, radius, true, flags, physics.categories.floor)
        return hit ? clamp((hit.timeOfImpact - 0.5) / radius, 0.3, 1) : 1
    }

    // The name is written for the opening view: stay there until the bike rides off
    getHasLeft()
    {
        if(!this.hasLeft && this.game.reveal?.step === 2)
        {
            const { position } = this.game.physicalVehicle
            this.start ??= position.clone()
            this.hasLeft = Math.hypot(position.x - this.start.x, position.z - this.start.z) > 5
        }
        return this.hasLeft
    }

    // The nitro opens the view, quickly in and slowly out
    getPush()
    {
        const { player, physicalVehicle, ticker } = this.game
        if(this.reduced_ ??= this.reduced)
            return 0
        if(!document.documentElement.classList.contains('is-in-canyon'))
        {
            const wanted = player?.boosting && player.accelerating > 0 ? Math.min(1, physicalVehicle.xzSpeed / 14) : 0
            this.push += (wanted - this.push) * (1 - Math.exp(- ticker.delta * (wanted > this.push ? 4 : 2)))
            if(Math.abs(wanted - this.push) < 0.004)
                this.push = wanted
        }
        this.arrival = Math.max(0, this.arrival - ticker.delta / 1.7)
        const { kick } = this
        kick.speed += (- kick.value * 160 - kick.speed * 17) * ticker.delta
        kick.value += kick.speed * ticker.delta
        return this.push + this.arrival * this.arrival * (3 - 2 * this.arrival) * 1.5
    }

    arrive()
    {
        this.arrival = this.reduced_ ? 0 : 1
    }

    // "force" from 0 to 1
    land(force)
    {
        if(!this.reduced_)
            this.kick.speed -= force * 3.2
    }

    // Changes the camera computed by View
    // At once behind a bike that has just been turned
    face(rotation)
    {
        this.yaw = Math.atan2(- Math.cos(rotation), Math.sin(rotation))
        this.turn = wrap(this.yaw - this.game.view.spherical.theta)
    }

    apply(camera, focus, spherical, zoom)
    {
        const choice = this.isRacing ? this.choice.race : this.choice.ride && this.game.view?.focusPoint?.isTracking && this.getHasLeft()
        const isWanted = this.game.reveal?.step === 2 && (this.isDrone || !!choice)
        if(isWanted !== this.active)
            this.setActive(isWanted)

        const vehicle = this.vehicle
        const isMoving = this.progress > 0
        if(vehicle)
        {
            // Keep the last direction during flips
            const { x, z } = vehicle.forward
            if(vehicle.upward.y > 0.2 && Math.hypot(x, z) > 0.35)
            {
                const wanted = Math.atan2(- x, - z)
                const step = wrap(wanted - this.yaw)
                const eased = isMoving ? step * (1 - Math.exp(- this.game.ticker.delta * lerp(4.5, 1.3, this.drone))) : step
                this.yaw += eased
                this.turn = isMoving ? this.turn + eased : wrap(this.yaw - spherical.theta)
            }
            this.height += (vehicle.position.y - this.height) * (isMoving ? Math.min(1, this.game.ticker.delta * 8) : 1)
        }

        // The close-ups of projects, career... are framed for the usual camera
        const p = this.amount = this.progress * (1 - (this.game.view?.cinematic?.progress ?? 0))
        const isPortrait = camera.aspect < 1
        this.wide += ((vehicle?.isTruck && this.isSteady() ? 1 : 0) - this.wide) * Math.min(1, this.game.ticker.delta * 2)
        if(this.wide < 0.002)
            this.wide = 0
        const fov = lerp(this.fov.base, (isPortrait ? this.fov.portrait : this.fov.landscape) + this.wide * 7 + this.far * 6 + this.getPush() * 9, p)
        if(camera.fov !== fov)
        {
            for(const item of [ camera, this.game.view.camera ])
            {
                item.fov = fov
                item.updateProjectionMatrix()
            }
        }

        // Hover, and look around while the bike rests
        const { delta } = this.game.ticker
        this.time += delta
        this.updateLook(delta)
        const { look } = this
        if(this.isDrone && !this.reduced && vehicle?.xzSpeed < 1)
            this.orbit = wrap(this.orbit + delta * 0.22)
        else
            this.orbit *= Math.exp(- delta * 1.6)

        this.theta = spherical.theta + (this.turn + look.yaw + (this.orbit + Math.sin(this.time * 0.5) * 0.05) * this.drone) * p
        if(p === 0)
        {
            // Not inside the mountain
            const ground = (this.game.terrain?.getHeight(camera.position.x, camera.position.z) ?? - 9) + 1.5
            if(camera.position.y < ground)
                camera.position.y = ground
            return
        }

        // Look a little ahead of the rider
        const isCar = vehicle?.isTruck
        this.far += ((isCar && this.carView === 'far' ? 1 : 0) - this.far) * Math.min(1, delta * 3)
        const near = Math.min(1, delta * 3)
        this.under += ((isCar && this.carView === 'low' ? 1 : 0) - this.under) * near
        this.above += ((isCar && this.carView === 'spot' ? 1 : 0) - this.above) * near
        // Low and close below a roof
        const roof = isCar ? this.game.world?.trail?.roof ?? 0 : 0
        const radius = lerp(lerp(lerp(lerp(12, 7, zoom) * (isCar ? 1.14 : 1), lerp(14.6, 8.5, zoom), this.far) * (1 - this.under * 0.3) * (1 - this.above * 0.12), lerp(9.5, 6.5, zoom), roof), lerp(22, 14, zoom) + Math.sin(this.time * 0.8) * 0.5, this.drone)
        const ahead = lerp(lerp(2.5, 3.4, this.far) - this.above * 2.6, 4, this.drone) * p * (isCar && vehicle.forwardSpeed < - 0.6 ? 0.3 : 1)
        const phi = clamp(lerp(lerp(lerp(this.phi, Math.PI * 0.35, this.far) + this.under * 0.12 - this.above * 0.85, Math.PI * 0.425, roof), Math.PI * 0.21, this.drone) + look.pitch, 0.35, 1.62)
        this.target.copy(focus)
        this.target.x -= Math.sin(this.yaw + this.orbit + look.yaw) * ahead
        this.target.z -= Math.cos(this.yaw + this.orbit + look.yaw) * ahead
        this.target.y = lerp(focus.y, this.height + 1.3, p)

        this.offset.setFromSphericalCoords(lerp(spherical.radius.current, radius + ahead, p), lerp(spherical.phi, phi, p), this.theta)
        let room = 1
        let isLow = false
        if(p === 1)
        {
            room = this.getRoom(this.target, this.offset, this.offset.length())

            // Same place but level with the rider: if nothing is in the way there, no need to come closer.
            // Going up again waits until everything in between is behind the camera
            if(this.drone === 0 && (room < 1 || this.low > 0.02))
            {
                const isFree = (height) =>
                {
                    this.lowOffset.copy(this.offset).setY(lerp(- 0.2, this.offset.y, height))
                    return this.getRoom(this.target, this.lowOffset, this.lowOffset.length()) === 1
                }
                isLow = isFree(0) && (room < 1 || !isFree(0.25) || !isFree(0.5) || !isFree(0.75))
            }
            if(isLow)
                room = 1
        }
        this.room += (room - this.room) * Math.min(1, delta * (room < this.room ? 14 : p === 1 ? 2.5 : 4))
        this.low += ((isLow ? 1 : 0) - this.low) * Math.min(1, delta * (isLow ? 9 : 2.5))
        this.offset.y = lerp(this.offset.y, - 0.2, this.low)

        camera.position.copy(this.target).addScaledVector(this.offset, this.room)
        const ground = this.game.terrain.getHeight(camera.position.x, camera.position.z)
        camera.position.y += this.kick.value * p
        camera.position.y = Math.max(camera.position.y, Math.max(ground, this.game.water?.surfaceElevation ?? 0) + 0.9)
        camera.rotation.set(0, 0, 0)
        camera.lookAt(this.target)
        this.applyFront(camera, vehicle, delta)
        if(this.film)
        {
            const eye = this.eye ??= new THREE.Vector3(), aim = this.aim ??= new THREE.Vector3(), k = this.film(eye, aim, delta)
            if(!(k > 0))
                return void (this.film = null)
            const from = (this.filmTurn ??= new THREE.Quaternion()).copy(camera.quaternion)
            camera.position.lerp(eye, k)
            camera.lookAt(aim)
            camera.quaternion.slerpQuaternions(from, (this.filmGoal ??= new THREE.Quaternion()).copy(camera.quaternion), k)
            camera.updateMatrixWorld()
        }
    }

    // A seat over the bonnet: the car rolls and pitches below, and the head follows softly
    applyFront(camera, vehicle, delta)
    {
        const wanted = this.isFront && vehicle?.isTruck && !this.isDrone && this.active ? 1 : 0
        if(wanted)
            this.seated = this.carView
        this.front = clamp(this.front + Math.sign(wanted - this.front) * delta * 3, 0, 1)
        if(this.front === 0)
            return
        const isWheel = this.seated === 'wheel', place = isWheel ? WHEEL_SEAT : SEAT
        const k = this.front * this.front * (3 - 2 * this.front), { look, seat, seatTurn, seatLook } = this
        // The physics looks along x, the camera along -z
        seatLook.setFromEuler(this.seatEuler ??= new THREE.Euler(0, - Math.PI / 2, 0))
        const turn = (this.seatGoal ??= new THREE.Quaternion()).copy(vehicle.quaternion).multiply(seatLook)
        this.front < 0.05 ? seatTurn.copy(turn) : seatTurn.slerp(turn, 1 - Math.exp(- delta * 11))
        seatLook.setFromEuler((this.headEuler ??= new THREE.Euler(0, 0, 0, 'YXZ')).set(clamp(look.pitch * - 1 - (isWheel ? 0.3 : 0.07), - 0.8, 0.6), look.yaw + (isWheel ? 0.3 : 0), 0))
        turn.copy(seatTurn).multiply(seatLook)
        seat.set(place.x, place.y + this.kick.value * 0.4, place.z ?? 0).applyQuaternion(vehicle.quaternion).add(vehicle.position)
        if(isWheel)
            seat.y = Math.max(seat.y, this.game.terrain.getHeight(seat.x, seat.z) + 0.35)
        camera.position.lerp(seat, k)
        camera.quaternion.slerp(turn, k)
        camera.updateMatrixWorld()
    }

    // Everything drawn around the view goes in front of the rider
    applyArea(area, focus)
    {
        const p = this.amount
        if(p === 0)
            return
        const forward = { x: - Math.sin(this.theta), z: - Math.cos(this.theta) }
        const { radius } = area
        const shift = radius * lerp(0.8, 0.3, this.drone)
        area.position.x = lerp(area.position.x, focus.x + forward.x * shift, p)
        area.position.z = lerp(area.position.z, focus.z + forward.z * shift, p)

        const corners = [ [ lerp(8, radius, this.drone), lerp(- 12, - 22, this.drone) ], [ radius, radius * 1.9 ], [ - radius, radius * 1.9 ], [ - lerp(8, radius, this.drone), lerp(- 12, - 22, this.drone) ] ]
        corners.forEach(([ side, front ], index) =>
        {
            const point = area.quad2[index].offseted
            point.x = lerp(point.x, focus.x + forward.x * front - forward.z * side, p)
            point.y = lerp(point.y, focus.z + forward.z * front + forward.x * side, p)
        })
    }
}
