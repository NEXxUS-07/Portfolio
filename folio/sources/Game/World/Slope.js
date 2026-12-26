const SURE = 0.5                    // Of the weight on the wheels: less, and what they say is not the hill

/**
 * How steep the ground is along the car, as a sine. It forgets the last place, takes the first good sample as it is, and follows fast
 * when several wheels that carry the car say that it is steep. A stone under one wheel only moves it slowly
 */
export class Slope
{
    constructor()
    {
        this.reset()
    }

    reset()
    {
        this.value = null
    }

    // "pitch" of the body, "support" the load on the wheels in parts of the weight, "wheels" how many carry some of it, "measured" the ground below
    update(delta, { pitch, support, wheels, measured })
    {
        // In the air there is no hill
        if(wheels === 0)
        {
            this.value = null
            return pitch
        }
        if(wheels < 2 || support < SURE)
            return this.value ?? pitch
        if(this.value === null)
            return this.value = measured
        const isSteeper = Math.abs(measured) > Math.abs(this.value) || measured * this.value < 0
        return this.value += (measured - this.value) * Math.min(1, delta * (isSteeper && wheels > 2 ? 20 : 5))
    }
}
