/**
 * How sharp each place could be drawn on this device: a heavy map starts where it ended up the last time, and does not have to stutter
 * first to find out. The island keeps its own value. Plain logic, so that it can be tested without a browser
 */
export const KEEP = 7 * 24 * 3600 * 1000        // Milliseconds. After that it tries the full picture again

export class Places
{
    constructor(saved = {})
    {
        this.known = {}
        for(const name in saved ?? {})
        {
            const { scale, date } = saved[name] ?? {}
            if(scale >= 0.45 && scale <= 1 && Number.isFinite(date))
                this.known[name] = { scale, date }
        }
        this.name = null
        this.home = null
    }

    // To a map, or back to the island with null. "scale" is the one of now, the answer is the one to go on with
    go(name, scale, now)
    {
        if(name === this.name)
            return scale
        if(!this.name)
            this.home = scale
        this.name = name
        if(!name)
            return this.home
        const place = this.known[name]
        return place && now - place.date < KEEP ? place.scale : this.home
    }

    // What was found out while riding there
    learn(scale, now)
    {
        if(this.name)
            this.known[this.name] = { scale: Math.round(scale * 100) / 100, date: now }
    }
}
