// What lies on the road. The same for everyone on the same day, from the number of the day.
export const LANE = 2.1             // Metres between two of the five lanes
export const EDGE = 5.6             // From the middle to the edge of the road
const DAY = 86400000

export const getDay = () => Math.floor(Date.now() / DAY)

// Metres per second after some metres
export const getSpeed = (metres) => 19 + 21 * (1 - Math.exp(- Math.max(0, metres) / 2300))

const getRandom = (seed) => () =>
{
    seed = seed + 0x6d2b79f5 | 0
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed)
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
    return ((t ^ t >>> 14) >>> 0) / 4294967296
}

// Half length, half width and height. What is over 3 metres can't be jumped
export const KINDS = {
    rock: { half: 0.75, wide: 0.8, high: 1.05 },
    crate: { half: 0.65, wide: 0.7, high: 1.1 },
    cactus: { half: 0.4, wide: 0.55, high: 2.2 },
    pillar: { half: 0.8, wide: 0.85, high: 9 },
    log: { half: 0.4, wide: EDGE, high: 0.8 },
    boulder: { half: 1, wide: 1.05, high: 1.9, speed: 9 }
}

/**
 * Rows are made as the rider comes closer. One lane is always free, and never more than two lanes away from the last one.
 */
export class Course
{
    constructor(day)
    {
        this.random = getRandom(day * 7919 + 17)
        this.items = []         // { kind, x, z }
        this.coins = []         // { x, y, z }
        this.cans = []
        this.gaps = []          // { from, to }
        this.at = 70
        this.free = 0
        this.rows = 0
        this.lastCan = 0
    }

    // Up to these metres
    extend(metres)
    {
        while(this.at < metres)
            this.addRow()
    }

    // Behind the rider
    forget(metres)
    {
        const isAhead = ({ x }) => x > metres
        this.items = this.items.filter(isAhead)
        this.coins = this.coins.filter(isAhead)
        this.cans = this.cans.filter(isAhead)
        this.gaps = this.gaps.filter(({ to }) => to > metres)
    }

    pick(list)
    {
        const total = list.reduce((sum, [ , weight ]) => sum + weight, 0)
        let value = this.random() * total
        return list.find(([ , weight ]) => (value -= weight) < 0)?.[0] ?? list[0][0]
    }

    addCoins(x, z, count, step, getHeight = () => 0)
    {
        for(let i = 0; i < count; i++)
            this.coins.push({ x: x + i * step, y: 0.9 + getHeight(count > 1 ? i / (count - 1) : 0.5), z })
    }

    addRow()
    {
        const { random, at } = this
        const speed = getSpeed(at), hard = Math.min(1, at / 3200)
        const row = this.rows++
        let room = speed * (1.12 - 0.36 * hard)
        const move = Math.round((random() * 2 - 1) * 2)
        const free = this.free = Math.max(- 2, Math.min(2, this.free + move))

        const kind = row < 3 ? 'field' : this.pick([
            [ 'field', 5 ],
            [ 'log', at > 160 ? 1.5 : 0 ],
            [ 'gap', at > 260 ? 1.6 : 0 ],
            [ 'gate', at > 420 ? 1.3 : 0 ],
            [ 'boulder', at > 700 ? 1.1 : 0 ],
            [ 'rest', 1 ]
        ])

        if(kind === 'field')
        {
            const chance = row < 3 ? 0.35 : 0.42 + 0.36 * hard
            for(let lane = - 2; lane <= 2; lane++)
                if(lane !== free && random() < chance)
                    this.items.push({ kind: this.pick([ [ 'rock', 4 ], [ 'crate', 2.4 ], [ 'cactus', 1.6 ], [ 'pillar', at > 300 ? 1.4 : 0 ] ]), x: at + (random() - 0.5) * 3, z: lane * LANE })
            if(random() < 0.55)
                this.addCoins(at - 5, free * LANE, 5, 2.4)
        }
        else if(kind === 'log')
        {
            this.items.push({ kind: 'log', x: at, z: 0 })
            this.addCoins(at - 5, free * LANE, 5, 2.5, k => Math.sin(k * Math.PI) * 1.9)
        }
        else if(kind === 'gap')
        {
            const length = speed * (0.3 + 0.1 * hard)
            this.gaps.push({ from: at, to: at + length, x: at })
            this.addCoins(at - 1, free * LANE, 5, (length + 2) / 4, k => Math.sin(k * Math.PI) * 2)
            room += length * 0.9
        }
        else if(kind === 'gate')
        {
            for(let lane = - 2; lane <= 2; lane++)
                if(lane !== free)
                    this.items.push({ kind: 'pillar', x: at, z: lane * LANE })
            this.addCoins(at - 3, free * LANE, 4, 2.2)
            room *= 1.12
        }
        else if(kind === 'boulder')
        {
            const lane = free > 0 ? free - 1 - Math.floor(random() * 2) : free + 1 + Math.floor(random() * 2)
            // They roll toward the rider: placed where they will be met
            this.items.push({ kind: 'boulder', x: at, z: lane * LANE, meet: at })
            this.addCoins(at - 4, free * LANE, 4, 2.4)
        }
        else
        {
            this.addCoins(at - 8, free * LANE, 7, 2.6)
            if(at - this.lastCan > 260)
            {
                this.lastCan = at
                this.cans.push({ x: at + 12, z: free * LANE })
            }
        }
        this.at += room
    }
}
