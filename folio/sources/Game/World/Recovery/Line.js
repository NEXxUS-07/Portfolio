import { clamp } from '../../utilities/maths.js'

const WEIGHT = 2.5 * 9.81       // Of a car of middle weight, in the units of the physics
export const KN = 21.6 / WEIGHT // To kilonewtons, for a car of 2.2 tonnes

// "stiff" and "damp" of the material, "grow" makes it harder the longer it gets. "most" is where it breaks or, for the winch, where
// the drum gives way. Lengths in metres
export const EQUIPMENT = {
    rope: { title: 'Tow rope', text: 'Hardly stretches', length: 5.5, stiff: 170, grow: 0, damp: 18, most: 2.7 * WEIGHT },
    strap: { title: 'Kinetic strap', text: 'Stretches and pulls with a swing', length: 6.5, stiff: 34, grow: 0.3, damp: 4.5, most: 2.4 * WEIGHT },
    winch: { title: 'Winch', text: 'Motor pulls, up to 20 m', length: 6, stiff: 170, grow: 0, damp: 20, most: 1.5 * WEIGHT, reach: 20, isWinch: true }
}
export const TYPES = Object.keys(EQUIPMENT)
export const BREAK = 0.35              // Seconds of too much pull until a rope tears
const SHORTEST = 2.2, LONGEST = 22
export const SLACK = 0.3               // Metres a new rope hangs through: hooking on pulls nobody

// How far apart the hooks may be: what is longer would begin with a jerk
export const getLimit = (type) => (EQUIPMENT[type].isWinch ? EQUIPMENT[type].reach : EQUIPMENT[type].length) - SLACK

// What a drum winds in, metres in a real second at so many kilonewtons, by the table of a real 12 V winch: slow, so the wheels help
const DRUM = [ [ 0, 0.2032 ], [ 8.9, 0.0914 ], [ 17.79, 0.066 ], [ 26.69, 0.0457 ], [ 35.59, 0.0356 ], [ 44.48, 0.0254 ] ]
export const getDrumSpeed = (kn) =>
{
    for(let i = 1; i < DRUM.length; i++)
        if(kn <= DRUM[i][0])
            return DRUM[i - 1][1] + (DRUM[i][1] - DRUM[i - 1][1]) * (kn - DRUM[i - 1][0]) / (DRUM[i][0] - DRUM[i - 1][0])
    return 0
}

/**
 * What is between two hooks. Only one device works it out, for both cars: see TowRope.js. It pulls and never pushes, and what it
 * gives to one end it takes from the other: "impulse" is the sum of it since the start
 */
export class Line
{
    constructor(type, distance = 0)
    {
        this.type = EQUIPMENT[type] ? type : 'rope'
        this.is = EQUIPMENT[this.type]
        // A winch pays out what is needed
        this.length = this.is.isWinch ? clamp(distance + SLACK, SHORTEST, LONGEST) : this.is.length
        this.force = [ 0, 0, 0 ]
        this.impulse = [ 0, 0, 0 ]
        this.tension = this.stretch = this.distance = this.strain = this.heat = 0
        this.battery = 1
        this.reel = 0
        this.strength = 1
        this.patience = BREAK           // Longer on a slow line, where every peak lasts longer than it should
        this.isBroken = this.isOver = false
        this.ease = 1                   // Back to 1 after something was in the way
    }

    // Something stands between the hooks: nothing pulls, nothing is wound in or kept for later. A winch lets out what the cars need
    rest()
    {
        this.force.fill(0)
        this.tension = this.stretch = this.strain = this.ease = 0
        this.isOver = this.isIn = false
        if(this.is.isWinch)
            this.length = clamp(this.distance, this.length, LONGEST)
    }

    // After a silence of the network: not all at once
    calm()
    {
        this.tension *= 0.9
        this.ease = 0
    }

    // Hooked on, at the true distance: slack, nothing kept from before, and the motor waits for a new order
    begin(distance)
    {
        this.tension = this.stretch = this.strain = this.reel = this.ease = 0
        this.impulse.fill(0)
        this.distance = distance
        if(this.is.isWinch)
            this.length = clamp(distance + SLACK, SHORTEST, LONGEST)
    }

    // The news are back after a silence. Nobody let out any cable meanwhile: it gets hold again slowly, at the length it had
    resume()
    {
        this.tension = this.strain = this.ease = 0
    }

    get most()
    {
        return this.is.most * this.strength
    }

    /**
     * "a" and "b" are hooks: { position, velocity } as arrays. "delay" is what is left of the way over the network after the
     * other end was foretold, in seconds of the physics: a stiff spring that answers late shakes itself up, so it gets softer. "mass" is the smaller share of
     * both. Leaves the force on "a" in this.force
     */
    step(h, a, b, delay = 0, mass = 1.25)
    {
        const { force, impulse } = this, { stiff, grow, damp } = this.is
        const x = b.position[0] - a.position[0], y = b.position[1] - a.position[1], z = b.position[2] - a.position[2]
        const distance = this.distance = Math.hypot(x, y, z) || 0.001
        const nx = x / distance, ny = y / distance, nz = z / distance
        const speed = (b.velocity[0] - a.velocity[0]) * nx + (b.velocity[1] - a.velocity[1]) * ny + (b.velocity[2] - a.velocity[2]) * nz
        const stretch = this.stretch = distance - this.length
        let pull = 0
        if(stretch > 0)
        {
            const c = delay > 0.02 ? Math.min(damp, 0.5 * mass / delay) : damp, k = delay > 0.02 ? Math.min(stiff, 0.35 * c / delay, 0.2 * mass / delay / delay) : stiff
            pull = Math.max(0, k * stretch * (1 + grow * stretch) + c * speed * Math.min(1, stretch * 5))
        }
        this.ease = Math.min(1, this.ease + h * 0.6)
        pull *= this.ease
        // The drum slips, a rope tears when it is too much for a moment
        this.isOver = pull > this.most
        pull = Math.min(pull, this.most)
        this.strain = this.isOver ? this.strain + h : Math.max(0, this.strain - h * 2)
        if(this.is.isWinch)
        {
            if(this.isOver)
                this.length = Math.max(this.length, Math.min(LONGEST, this.length + h * 0.8))
        }
        else if(this.strain > this.patience)
            this.isBroken = true
        this.tension += (pull - this.tension) * Math.min(1, h * 24)
        force[0] = nx * pull
        force[1] = ny * pull
        force[2] = nz * pull
        impulse[0] += force[0] * h
        impulse[1] += force[1] * h
        impulse[2] += force[2] * h
        return pull
    }

    // The motor, once per frame. "delta" in real seconds
    wind(delta)
    {
        if(!this.is.isWinch)
            return
        const load = this.tension / this.most
        const isIn = this.reel > 0 && this.battery > 0 && this.heat < 1 && this.length > SHORTEST
        if(this.reel < 0)
            this.length = Math.min(LONGEST, this.length + delta * 2.4)
        else if(isIn)
            this.length = Math.max(SHORTEST, this.length - delta * getDrumSpeed(this.tension * KN / this.strength) * clamp((1.02 - load) * 6, 0, 1))
        this.battery = clamp(this.battery + delta * (isIn ? - 0.002 - load * 0.005 : 0.02), 0, 1)
        this.heat = clamp(this.heat + delta * (isIn ? 0.002 + load * 0.003 + load * load * 0.016 : - 0.03), 0, 1)
        // Has to cool down first
        if(this.heat >= 1)
            this.reel = Math.min(0, this.reel)
        this.isIn = isIn
    }
}
