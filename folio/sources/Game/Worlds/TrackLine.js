import { clamp, safeMod } from '../utilities/maths.js'

const HALF = 5.2                // Metres from the middle to the edge of the track
const smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x) }

// Up, over and down. "at" is in metres from where they begin
const JUMPS = {
    table: { length: 27, height: (x) => x < 9 ? 2 * ramp(x / 9) : x < 16 ? 2 : 2 * (1 - smooth((x - 16) / 11)) },
    double: { length: 33, height: (x) => x < 9 ? 2.1 * ramp(x / 9) : x < 10.5 ? 2.1 * (1 - 0.55 * smooth((x - 9) / 1.5)) : x < 15.5 ? 0.945 : x < 18.5 ? 0.945 + 0.855 * smooth((x - 15.5) / 3) : 1.8 * (1 - smooth((x - 18.5) / 14.5)) },
    step: { length: 18, height: (x) => x < 8 ? 1.45 * ramp(x / 8) : 1.45 * (1 - smooth((x - 8) / 10)) },
    roller: { length: 26, height: (x) => 2.2 * (0.5 - 0.5 * Math.cos(x / 26 * Math.PI * 2)) },
    whoops: { length: 30, height: (x) => 0.42 * (0.5 - 0.5 * Math.cos(x / 6 * Math.PI * 2)) }
}
// Bends up from flat and leaves with a slope
const ramp = (k) => k * k * (1.9 - 0.9 * k)

/**
 * The line of a motocross track: a closed line with a point every metre, jumps on its straights and banked turns.
 * Nothing of three.js: the riders, the camera, the ground and the little map all read the same numbers.
 */
export class TrackLine
{
    static HALF = HALF
    static EDGE = HALF + 3.4    // Where the slope at the side reaches the flat ground

    constructor({ points, jumps })
    {
        this.setPoints(points)
        this.setTurns()
        this.setJumps(jumps)
        this.setSpeeds()
    }

    // Straight from corner to corner, each corner is part of a circle. [ x, z, radius ]
    setPoints(points)
    {
        points = [ points.at(- 1), ...points.slice(0, - 1) ]
        const count = points.length, fine = []
        for(let i = 0; i < count; i++)
        {
            const [ a, b, c ] = [ - 1, 0, 1 ].map(k => points[(i + k + count) % count])
            const back = [ a[0] - b[0], a[1] - b[1] ], on = [ c[0] - b[0], c[1] - b[1] ]
            const m = Math.hypot(...back), n = Math.hypot(...on)
            const half = Math.acos((back[0] * on[0] + back[1] * on[1]) / m / n) / 2
            const cut = Math.min((b[2] ?? 12) / Math.tan(half), m * 0.49, n * 0.49)
            const radius = cut * Math.tan(half)
            const from = [ b[0] + back[0] / m * cut, b[1] + back[1] / m * cut ]
            const turn = Math.sign(- back[0] * on[1] + back[1] * on[0]) * (Math.PI - half * 2)
            const start = Math.atan2(- back[1], - back[0]), way = Math.sign(turn)
            const centre = [ from[0] - Math.sin(start) * radius * way, from[1] + Math.cos(start) * radius * way ]
            for(let k = 0; k <= 40; k++)
            {
                const angle = start + turn * k / 40
                fine.push([ centre[0] + Math.sin(angle) * radius * way, centre[1] - Math.cos(angle) * radius * way ])
            }
        }
        // From the beginning of the first straight
        fine.push(...fine.splice(0, 40))
        const far = [ 0 ]
        fine.push(fine[0])
        for(let i = 1; i < fine.length; i++)
            far.push(far[i - 1] + Math.hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1]))
        this.length = Math.round(far.at(- 1))
        const step = far.at(- 1) / this.length
        this.x = new Float32Array(this.length)
        this.z = new Float32Array(this.length)
        for(let i = 0, j = 0; i < this.length; i++)
        {
            while(far[j + 1] < i * step)
                j++
            const k = (i * step - far[j]) / (far[j + 1] - far[j])
            this.x[i] = fine[j][0] + (fine[j + 1][0] - fine[j][0]) * k
            this.z[i] = fine[j][1] + (fine[j + 1][1] - fine[j][1]) * k
        }
    }

    // Direction and bend of each point. "side" is to the right of the ride
    setTurns()
    {
        const { length, x, z } = this
        const angles = Array.from({ length }, (_, i) => Math.atan2(z[(i + 1) % length] - z[(i - 1 + length) % length], x[(i + 1) % length] - x[(i - 1 + length) % length]))
        this.angle = Float32Array.from(angles)
        const raw = angles.map((angle, i) =>
        {
            const turn = angles[(i + 4) % length] - angles[(i - 4 + length) % length]
            return Math.atan2(Math.sin(turn), Math.cos(turn)) / 8
        })
        this.bend = Float32Array.from(raw, (_, i) => { let sum = 0; for(let k = - 5; k <= 5; k++) sum += raw[(i + k + length) % length]; return sum / 11 })
    }

    // On what is straight enough, one after the other. The first metres are for the start
    setJumps(names)
    {
        const { length, bend } = this
        const left = [ ...names ]
        const isFree = (from, size) =>
        {
            if(from + size > length - 16)
                return false
            for(let k = - 1; k <= size + 2; k++)
                if(Math.abs(bend[(from + k) % length]) > 0.02)
                    return false
            return true
        }
        this.jumps = []
        this.start = 10
        for(let at = this.start + 27; at < length - 22; at++)
        {
            const index = left.findIndex(name => isFree(at, JUMPS[name].length))
            if(index < 0)
                continue
            const [ name ] = left.splice(index, 1), size = JUMPS[name].length
            this.jumps.push({ name, at, size })
            at += size + 7
        }
        this.height = new Float32Array(length)
        for(const { name, at, size } of this.jumps)
            for(let k = 0; k <= size; k++)
                this.height[at + k] = JUMPS[name].height(k)
    }

    // How fast a good rider can be: slower in the turns, and braking before them
    setSpeeds()
    {
        const { length, bend } = this
        this.speed = Float32Array.from(bend, value => clamp(Math.sqrt(19 / Math.max(0.001, Math.abs(value))), 13.5, 24))
        for(let round = 0; round < 2; round++)
            for(let i = length - 1; i >= 0; i--)
                this.speed[i] = Math.min(this.speed[i], this.speed[(i + 1) % length] + 0.42)
    }

    read(list, metres)
    {
        const at = safeMod(metres, this.length), i = Math.floor(at), k = at - i
        return list[i % this.length] * (1 - k) + list[(i + 1) % this.length] * k
    }

    // Place at some metres along and aside, in the world of the track
    at(metres, lane = 0, target = {})
    {
        const angle = this.read(this.angleAt(metres), metres)
        target.x = this.read(this.x, metres) - Math.sin(angle) * lane
        target.z = this.read(this.z, metres) + Math.cos(angle) * lane
        target.angle = angle
        return target
    }

    // Angles without the jump from PI to -PI around a place
    angleAt(metres)
    {
        const i = Math.floor(safeMod(metres, this.length)) % this.length, j = (i + 1) % this.length
        this.pair ??= { length: this.length }
        const { angle } = this
        const turn = Math.atan2(Math.sin(angle[j] - angle[i]), Math.cos(angle[j] - angle[i]))
        this.pair[i] = angle[i]
        this.pair[j] = angle[i] + turn
        return this.pair
    }

    // The ground: jumps in the middle, higher on the outside of a turn, down to the flat at the sides
    getHeight(metres, lane)
    {
        const bend = this.read(this.bend, metres)
        const away = Math.abs(lane)
        const outside = lane * - Math.sign(bend)
        const bank = clamp(Math.abs(bend) * 17, 0, 1) * 1.15 * smooth((outside - 1.6) / (HALF + 0.6 - 1.6))
        const height = this.read(this.height, metres) + bank + 0.06
        return height * (1 - smooth((away - HALF - 0.6) / (TrackLine.EDGE - HALF - 0.6)))
    }

    // Closest metre to a place, near "from". Also how far it is from the middle
    find(x, z, from, reach = 10)
    {
        let best = Math.round(from), least = Infinity
        for(let i = Math.round(from) - reach; i <= Math.round(from) + reach; i++)
        {
            const k = safeMod(i, this.length)
            const away = (this.x[k] - x) ** 2 + (this.z[k] - z) ** 2
            if(away < least)
            {
                least = away
                best = i
            }
        }
        return { metres: best, away: Math.sqrt(least) }
    }
}
