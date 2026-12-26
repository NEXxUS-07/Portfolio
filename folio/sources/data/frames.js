/**
 * The last images: how long each took, and how much of it was calculation. A ring of numbers, nothing is made while riding
 */
export class Frames
{
    constructor(count = 900)
    {
        this.count = count
        this.gaps = new Float32Array(count)
        this.works = new Float32Array(count)
        this.clear()
    }

    clear()
    {
        this.at = this.filled = this.total = this.dropped = 0
    }

    add(gap, work, wanted)
    {
        this.gaps[this.at] = gap
        this.works[this.at] = work
        this.at = (this.at + 1) % this.count
        this.filled = Math.min(this.count, this.filled + 1)
        this.total++
        if(gap > wanted * 1.6)
            this.dropped += Math.max(1, Math.round(gap / wanted) - 1)
    }

    // The last "count" of them, the oldest first
    last(count, list = this.gaps)
    {
        const long = Math.min(count, this.filled)
        return Array.from({ length: long }, (_, i) => list[(this.at - long + i + this.count) % this.count])
    }

    // Images per second now, on average, and in the slowest hundredth
    getNumbers()
    {
        const gaps = this.last(this.count)
        if(!gaps.length)
            return { fps: 0, average: 0, low: 0, frame: 0, worst: 0, work: 0 }
        const mean = (list) => list.reduce((sum, value) => sum + value, 0) / list.length, sorted = [ ...gaps ].sort((a, b) => b - a), slow = sorted.slice(0, Math.max(1, Math.ceil(gaps.length / 100)))
        return { fps: 1000 / mean(gaps.slice(- 60)), average: 1000 / mean(gaps), low: 1000 / mean(slow), frame: mean(gaps.slice(- 60)), worst: sorted[0], work: mean(this.last(60, this.works)) }
    }
}
