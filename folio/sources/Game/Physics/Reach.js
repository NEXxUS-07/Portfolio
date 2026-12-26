import { Game } from '../Game.js'

const NEAR = 130, FAR = 155         // Metres: solid from here on, and no longer beyond that
const EVERY = 12                    // Steps between two looks
const JUMP = 15                     // Metres: put somewhere else, looked at once

/**
 * The maps have five thousand solid things, and the car touches a dozen of them. What is far from it and from the camera leaves the
 * physics until it comes near again: stones and trees by their colliders, things that can be pushed when they are at rest.
 * Ground is never touched, nor anything as big as a building seen from afar
 */
export class Reach
{
    constructor(physics)
    {
        this.physics = physics
        this.game = Game.getInstance()
        this.fixed = []                 // [ x, z, radius, collider ]
        this.places = new Float32Array(0)
        this.movers = []
        this.isOut = []
        this.turn = 0
        this.last = null
        this.numbers = { solidNear: 0, solidFar: 0, looseFar: 0 }
    }

    getRadius({ shape, parameters })
    {
        if(shape === 'cuboid')
            return Math.hypot(...parameters)
        if(shape === 'ball')
            return parameters[0]
        if(shape === 'cylinder')
            return Math.hypot(parameters[0], parameters[1])
        if(shape !== 'hull')
            return Infinity
        const [ points ] = parameters
        let most = 0
        for(let i = 0; i < points.length; i += 3)
            most = Math.max(most, points[i] ** 2 + points[i + 1] ** 2 + points[i + 2] ** 2)
        return Math.sqrt(most)
    }

    add(physical, description)
    {
        if(physical.type === 'fixed')
        {
            const items = []
            for(const [ i, collider ] of physical.colliders.entries())
            {
                const radius = this.getRadius(description.colliders[i])
                if(radius < 40)
                    items.push({ collider, radius, ...collider.translation() })
            }
            this.fixed.push(...items)
            this.isNew ||= items.length > 0
            // It is moved after all: solid everywhere
            const { body } = physical, move = body.setTranslation
            body.setTranslation = (...rest) =>
            {
                body.setTranslation = move
                for(const { collider } of items)
                    collider.setEnabled(true)
                const own = new Set(items)
                this.fixed = this.fixed.filter(item => !own.has(item))
                this.isNew = true
                return move.apply(body, rest)
            }
            return
        }
        this.movers.push(physical)
        if(physical.type === 'dynamic')
            this.watch(physical)
    }

    // Everybody else sees what they asked for: a body that is far is "enabled" for them, and is so again as soon as somebody uses it
    watch(physical)
    {
        const { body } = physical, set = body.setEnabled.bind(body), get = body.isEnabled.bind(body)
        physical.isFar = false
        physical.setFar = (isFar) =>
        {
            physical.isFar = isFar
            set(!isFar)
        }
        body.setEnabled = (isEnabled) =>
        {
            physical.isFar = false
            set(isEnabled)
        }
        body.isEnabled = () => physical.isFar || get()
        for(const name of [ 'setTranslation', 'applyImpulse', 'applyImpulseAtPoint', 'setLinvel' ])
        {
            const usual = body[name].bind(body)
            body[name] = (...rest) =>
            {
                physical.isFar && physical.setFar(false)
                return usual(...rest)
            }
        }
    }

    update()
    {
        const { physicalVehicle: vehicle, view } = this.game
        if(!vehicle || !view)
            return
        const { x, z } = vehicle.position, { x: fx, z: fz } = view.focusPoint.position
        if(!Number.isFinite(x + z + fx + fz))
            return
        const { last } = this, isAway = !last || (x - last.x) ** 2 + (z - last.z) ** 2 > JUMP ** 2 || (fx - last.fx) ** 2 + (fz - last.fz) ** 2 > JUMP ** 2
        if(-- this.turn > 0 && !isAway && !this.isNew)
            return
        this.turn = EVERY
        this.last = { x, z, fx, fz }
        const { fixed } = this
        if(this.isNew)
        {
            this.isNew = false
            this.places = new Float32Array(fixed.length * 3)
            this.isOut = new Uint8Array(fixed.length)
            fixed.forEach((item, i) =>
            {
                this.places.set([ item.x, item.z, item.radius ], i * 3)
                this.isOut[i] = item.isOut ? 1 : 0
            })
        }
        const { places, isOut } = this
        let far = 0
        for(let i = 0; i < fixed.length; i++)
        {
            const at = i * 3, room = places[at + 2] + (isOut[i] ? NEAR : FAR), a = places[at] - x, b = places[at + 1] - z, c = places[at] - fx, d = places[at + 1] - fz
            const isFar = a * a + b * b > room * room && c * c + d * d > room * room ? 1 : 0
            far += isFar
            if(isFar === isOut[i])
                continue
            isOut[i] = isFar
            fixed[i].isOut = !!isFar
            fixed[i].collider.setEnabled(!isFar)
        }
        let loose = 0
        for(const physical of this.movers)
        {
            if(physical.type !== 'dynamic')
                continue
            const { body } = physical
            if(!physical.isFar && (!body.isEnabled() || !body.isSleeping()))
                continue
            const { x: px, z: pz } = physical.isFar ? physical.farPlace : body.translation(), room = physical.isFar ? NEAR : FAR
            const isFar = (px - x) ** 2 + (pz - z) ** 2 > room * room && (px - fx) ** 2 + (pz - fz) ** 2 > room * room
            loose += isFar ? 1 : 0
            if(isFar === physical.isFar)
                continue
            physical.farPlace = { x: px, z: pz }
            physical.setFar(isFar)
            // It was at rest, and rests on
            isFar || body.sleep()
        }
        this.numbers.solidNear = fixed.length - far
        this.numbers.solidFar = far
        this.numbers.looseFar = loose
    }
}
