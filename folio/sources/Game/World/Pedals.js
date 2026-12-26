import { clamp } from '../utilities/maths.js'

const DEAD = 0.06                   // A finger that hardly lies on the brake, or a trigger that never comes back to zero

/**
 * The two feet of a car. The gas comes softly and goes faster, but the brake has the last word: with it nothing pushes, at once, and
 * nothing of the gas is kept for the moment it is released
 */
export class Pedals
{
    constructor()
    {
        this.reset()
    }

    reset()
    {
        this.gas = 0                // - 1 to 1, with the way of the gear
        this.brake = 0
    }

    update(delta, { gas, brake })
    {
        this.brake = brake > DEAD ? clamp((brake - DEAD) / (1 - DEAD), 0, 1) : 0
        if(this.brake > 0)
            return this.gas = 0
        const rate = Math.abs(gas) < Math.abs(this.gas) || gas * this.gas < 0 ? 7 : 4
        return this.gas += clamp(gas - this.gas, - rate * delta, rate * delta)
    }
}
