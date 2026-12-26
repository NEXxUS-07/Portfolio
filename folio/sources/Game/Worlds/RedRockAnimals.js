import { LandAnimals } from './LandAnimals.js'
import { VULTURE } from './SafariAnimals.js'
import data from '../../data/redrock.json'

const MOST = { ram: 7, coyote: 3, lizard: 6, vulture: 5 }

/**
 * What lives on Red Rock: wild sheep on the ledges, coyotes, lizards in the sun, and vultures over the cliffs
 */
export class RedRockAnimals extends LandAnimals
{
    constructor(world)
    {
        super(world, { vulture: VULTURE }, MOST, { free: [ 'vulture' ] })
    }

    setSpots()
    {
        const { random } = this
        const list = [ [ 'ram', 13, 5, 7 ], [ 'lizard', 5.6, 2, 2 ], [ 'coyote', 14, 2, 5 ], [ 'lizard', 5.2, 3, 3 ], [ 'ram', 11, 3, 5 ], [ 'lizard', 5.6, 1, 1 ] ]
        for(let metres = 60, n = 0; metres < data.length - 60; metres += 42 + random() * 16, n++)
        {
            const [ name, far, count, room ] = list[n % list.length], way = random() < 0.5 ? 1 : - 1, [ x, z, angle ] = this.beside(metres, way * (far + random() * 4))
            for(let i = 0; i < count; i++)
                this.add(name, x + (i ? (random() - 0.5) * room * 1.6 : 0), z + (i ? (random() - 0.5) * room * 1.6 : 0), { yaw: random() * 6.28, away: angle - way * Math.PI / 2, ...name === 'ram' && i === 1 && { size: 0.6 } })
        }
        for(let i = 0; i < MOST.vulture; i++)
            this.add('vulture', 0, 0, { flock: 0, size: 1.7 })
        this.flocks = [ { x: 0, z: 0, y: 0, turn: 1, radius: 13 } ]
        this.runners = {}
    }

    ram(...p) { return this.walk(...p, { pace: 0.6, path: 4, shy: 10, run: 9 }) }

    coyote(...p) { return this.walk(...p, { pace: 1.2, path: 9, shy: 12, run: 10 }) }

    // Lies still, then it is gone
    lizard(...p) { return this.walk(...p, { pace: 0.25, path: 1.2, shy: 5, run: 6, step: 14 }) }

    vulture(...p) { return { ...this.fly(...p, { high: 17, beat: 0.9 }), open: 1, beat: Math.sin(p[1] * 0.7) * 0.5 + 0.4 } }
}
