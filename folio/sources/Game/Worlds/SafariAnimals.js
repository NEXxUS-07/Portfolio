import { coat, plain } from './skins.js'
import { feathers, LandAnimals, lump, pair, skin, wing } from './LandAnimals.js'
import { Elephants } from './Elephants.js'
import data from '../../data/safari.json'

// Forward is +x, the feet at 0
export const VULTURE = () => [ skin([ [ - 0.42, 0, 0, 0.03, 0.09 ], [ - 0.2, 0.02, 0, 0.09, 0.1 ], [ 0.1, 0.03, 0, 0.11 ], [ 0.26, 0.05, 0, 0.06 ] ], coat('#3a2a20', '#5e4836', { rough: 0.25 }), { sides: 8 }), lump(0.06, plain('#c9a08c'), [ 0.33, 0.05, 0 ], [ 1.2, 0.8, 0.8 ]), ...pair(s => wing(s, [ 0.18, 0.05, 0.36 ], [ 0.2, 0.52, 0.36 ], [ 0, 1.12 ], feathers('#6a5140', '#4a3628', '#241a14'))) ]
const MODELS = {
    egret: () => [ skin([ [ - 0.24, 0, 0, 0.02 ], [ - 0.08, 0.02, 0, 0.08 ], [ 0.1, 0.03, 0, 0.075 ], [ 0.2, 0.08, 0, 0.04 ], [ 0.3, 0.07, 0, 0.035 ] ], plain('#f6f3ea', 0.05), { sides: 8 }), skin([ [ 0.3, 0.07, 0, 0.018 ], [ 0.46, 0.05, 0, 0.004 ] ], plain('#e8a83a'), { sides: 5, steps: 1 }), skin([ [ - 0.22, - 0.01, 0, 0.012 ], [ - 0.6, - 0.02, 0, 0.007 ] ], plain('#3a332c'), { sides: 4, steps: 1 }), ...pair(s => wing(s, [ 0.14, 0.04, 0.24 ], [ 0.14, 0.36, 0.24 ], [ - 0.06, 0.8 ], feathers('#fbf8f0', '#ffffff', '#efece2'))) ],
    vulture: VULTURE
}
const MOST = { elephant: 6, giraffe: 5, zebra: 9, buffalo: 14, antelope: 12, oryx: 7, lion: 3, lioness: 5, cheetah: 2, hyena: 5, rhino: 3, warthog: 6, ostrich: 5, hippo: 5, crocodile: 5, meerkat: 8, flamingo: 12, egret: 10, vulture: 5, cobra: 3 }

/**
 * Everything that lives in the Safari. Herds that cross the trail and an angry rhino are "runners": World/Hazards.js moves them
 */
export class SafariAnimals extends LandAnimals
{
    constructor(world)
    {
        super(world, MODELS, MOST, { free: [ 'egret', 'vulture' ], patterns: { cheetah: 'spots', hyena: 'spots', giraffe: 'patches', zebra: 'stripes', elephant: 'hide', rhino: 'hide', hippo: 'hide', buffalo: 'hide', warthog: 'hide' } })
    }

    setSpots()
    {
        const { random } = this, add = this.add.bind(this), beside = this.beside.bind(this), { origin } = this.world
        // Groups on the grass, others in the sand and the rocks: [ kind, metres beside the trail, how many, room ]
        const grass = [ [ 'zebra', 15, 6, 7 ], [ 'giraffe', 21, 3, 10 ], [ 'antelope', 12, 7, 8 ], [ 'warthog', 9, 4, 4 ], [ 'elephant', 24, 4, 12 ], [ 'ostrich', 13, 3, 7 ], [ 'lioness', 14, 3, 5 ], [ 'buffalo', 20, 6, 9 ], [ 'meerkat', 7.5, 6, 2.4 ], [ 'antelope', 16, 6, 9 ], [ 'cheetah', 13, 1, 1 ], [ 'zebra', 18, 5, 8 ], [ 'hyena', 12, 3, 5 ], [ 'rhino', 19, 2, 8 ] ]
        const sand = [ [ 'oryx', 14, 5, 8 ], [ 'cobra', 6, 1, 1 ], [ 'ostrich', 14, 4, 8 ], [ 'meerkat', 7.5, 7, 2.4 ], [ 'hyena', 13, 3, 5 ], [ 'oryx', 12, 3, 6 ], [ 'cobra', 6, 1, 1 ], [ 'elephant', 25, 3, 11 ], [ 'cheetah', 13, 2, 4 ] ]
        for(let metres = 46, n = 0; metres < data.length - 60; metres += 38 + random() * 14, n++)
        {
            const list = metres > data.stages[2][1] ? sand : grass, [ name, far, count, room ] = list[n % list.length], way = random() < 0.5 ? 1 : - 1
            const [ x, z, angle ] = beside(metres, way * (far + random() * 5))
            for(let i = 0; i < count; i++)
            {
                const isYoung = i === 1 && [ 'elephant', 'giraffe', 'zebra' ].includes(name)
                add(name, x + (i ? (random() - 0.5) * room * 1.6 : 0), z + (i ? (random() - 0.5) * room * 1.6 : 0), { yaw: random() * 6.28, away: angle - way * Math.PI / 2, ...isYoung && { size: 0.45 } })
            }
        }
        // In front of the lookout, and what stands near the other places of the missions
        for(const { name, metres, side } of data.sites)
            for(const [ kind, count, far ] of { gate: [ [ 'zebra', 3, 22 ] ], tyre: [ [ 'elephant', 2, - 20 ], [ 'zebra', 2, - 26 ] ], photo: [ [ 'elephant', 5, 21 ] ], patrol: [ [ 'giraffe', 2, - 19 ] ] }[name])
                for(let i = 0; i < count; i++)
                {
                    const [ x, z, angle ] = beside(metres + (i - count / 2) * 5, side * (far + i % 2 * 5))
                    add(kind, x, z, { yaw: random() * 6.28, away: angle, isStill: true, ...i === 1 && { size: 0.45 } })
                }
        // Lions on the blocks of the hills
        data.plants.kopje.forEach(([ x, z, turn, scale ], i) => { i % 3 === 0 && add('lion', origin.x - x, origin.z - z, { lift: 3.1 * scale, yaw: turn, size: 1.15 }) })
        // At the water: they drink, swim and wait
        data.pools.forEach(([ x, z, y, radius ], i) =>
        {
            const px = origin.x - x, pz = origin.z - z, level = origin.y + y
            const ring = (count, far, make) => { const from = random() * 6.28; for(let k = 0; k < count; k++) { const a = from + k * 0.24; make(px + Math.cos(a) * far, pz + Math.sin(a) * far, a, k) } }
            if(i % 2 === 0)
                ring(3, radius * 0.42, (px, pz, a, k) => add('hippo', px + k * 1.4, pz, { level: level - 0.1, yaw: a + k }))
            ring(2, radius + 1.2, (px, pz, a, k) => add('crocodile', px, pz, { yaw: a + Math.PI / 2 + k }))
            ring(8, radius * 0.82, (px, pz, a, k) => add('flamingo', px, pz, { level: level - 0.35, yaw: a + k * 1.7, size: 1.1 }))
            const drinkers = [ 'elephant', 'zebra', 'antelope', 'buffalo', 'giraffe' ][i % 5]
            ring(4, radius + 3.4, (px, pz, a, k) => add(drinkers, px, pz, { yaw: Math.PI - a, isStill: true, ...k === 1 && drinkers === 'elephant' && { size: 0.45 } }))
        })
        for(let i = 0; i < MOST.egret; i++)
            add('egret', 0, 0, { flock: Math.floor(i / 5), size: 1.5 })
        for(let i = 0; i < MOST.vulture; i++)
            add('vulture', 0, 0, { flock: 2, size: 1.7 })
        this.flocks = [ 0, 1, 2 ].map(i => ({ x: 0, z: 0, y: 0, turn: i % 2 ? 1 : - 1, radius: 9 + i * 5 }))
        // Off the map until a hazard needs them
        const runner = (name) => ({ ...add(name, 0, 0, { isRunner: true, size: name === 'rhino' ? 1.2 : 1.05 }), state: null })
        this.runners = { buffalo: Array.from({ length: 7 }, () => runner('buffalo')), rhino: [ runner('rhino') ] }
        for(const name in this.runners)
            this.kinds[name].spots = [ ...this.runners[name], ...this.kinds[name].spots.filter(spot => !spot.isRunner) ]
    }

    // The large ones stand and look, the others keep away from the car
    graze(spot, time, delta, terrain, settings)
    {
        if(!spot.isStill)
            return this.walk(spot, time, delta, terrain, settings)
        return { x: spot.x, y: terrain.getHeight(spot.x, spot.z), z: spot.z, yaw: spot.yaw + Math.sin(time * 0.3) * 0.1, pitch: Math.sin(time * 0.8) * 0.02 - 0.03, beat: Math.sin(time * 0.6 + spot.phase) * 0.12 }
    }

    elephant(spot, time, delta, terrain, index)
    {
        const angry = this.elephants ??= new Elephants(this), state = angry.move(spot, time, delta, terrain) ?? this.graze(spot, time, delta, terrain, { pace: 0.75, path: 9, shy: 6, run: 3, step: 2.6 })
        spot.lastX = state.x
        spot.lastZ = state.z
        return state
    }

    update(delta)
    {
        this.elephants?.update(delta)
        super.update(delta)
    }

    giraffe(...p) { return this.graze(...p, { pace: 0.8, path: 8, shy: 11, run: 6, step: 3 }) }

    zebra(...p) { return this.graze(...p, { pace: 0.7, path: 6, shy: 13, run: 10 }) }

    buffalo(...p) { return this.graze(...p, { pace: 0.5, path: 5, shy: 8, run: 7, step: 5 }) }

    oryx(...p) { return this.graze(...p, { pace: 0.7, path: 6, shy: 13, run: 11 }) }

    antelope(...p)
    {
        const state = this.graze(...p, { pace: 0.7, path: 5, shy: 16, run: 12 })
        // Springboks jump when they run
        if(p[0].fled > 0 && p[0].fled < 26)
            state.y += Math.abs(Math.sin(p[1] * 5)) * 0.8
        return state
    }

    lion(spot, time, delta, terrain) { return { x: spot.x, y: terrain.getHeight(spot.x, spot.z) + spot.lift, z: spot.z, yaw: spot.yaw + Math.sin(time * 0.25) * 0.5, pitch: Math.sin(time * 1.1) * 0.02, beat: Math.sin(time * 0.5) * 0.08 } }

    lioness(...p) { return this.walk(...p, { pace: 1, path: 10, shy: 6, run: 8 }) }

    cheetah(...p) { return this.walk(...p, { pace: 1.6, path: 14, shy: 14, run: 15 }) }

    hyena(...p) { return this.walk(...p, { pace: 1.2, path: 9, shy: 9, run: 8 }) }

    rhino(...p) { return this.walk(...p, { pace: 0.6, path: 6, shy: 6, run: 6, step: 4 }) }

    warthog(...p) { return this.walk(...p, { pace: 0.8, path: 4, shy: 10, run: 9, step: 11 }) }

    ostrich(...p) { return this.walk(...p, { pace: 1.1, path: 9, shy: 15, run: 13, step: 5 }) }

    hippo(spot, time) { return { x: spot.x + Math.sin(time * 0.1) * 1.2, y: spot.level - 0.1 + Math.sin(time * 0.35) * 0.16, z: spot.z + Math.cos(time * 0.13), yaw: spot.yaw + Math.sin(time * 0.12) * 0.6, beat: Math.sin(time * 0.9) } }

    crocodile(spot, time, delta, terrain) { return { x: spot.x, y: terrain.getHeight(spot.x, spot.z) + 0.02, z: spot.z, yaw: spot.yaw, open: Math.max(0, Math.sin(time * 0.35)) * 1.4, beat: 1.57 } }

    // Up on their feet, looking around. Gone into the ground when a car comes
    meerkat(spot, time, delta, terrain)
    {
        spot.fled = Math.min(1, Math.max(0, spot.fled + (spot.near < 7 ? 5 : - 0.8) * delta))
        return { x: spot.x, y: terrain.getHeight(spot.x, spot.z) - spot.fled * 0.9, z: spot.z, yaw: spot.yaw + Math.round(Math.sin(time * 0.9) * 2) * 0.7, beat: time * 3, size: spot.size * 1.5 }
    }

    flamingo(spot, time) { return { x: spot.x, y: spot.level, z: spot.z, yaw: spot.yaw + Math.sin(time * 0.3) * 0.4, pitch: Math.sin(time * 0.7) * 0.03, beat: Math.sin(time * 1.1) } }

    cobra(spot, time, delta, terrain) { return { x: spot.x, y: terrain.getHeight(spot.x, spot.z), z: spot.z, yaw: Math.atan2(spot.z - this.game.player.position.z, this.game.player.position.x - spot.x) + Math.sin(time * 1.4) * 0.15, beat: time * 2.2, size: 1.3 } }

    egret(...p) { return this.fly(...p, { high: 7, beat: 7 }) }

    vulture(...p)
    {
        const state = this.fly(...p, { high: 17, beat: 0.9 })
        return { ...state, open: 1, beat: Math.sin(p[1] * 0.7) * 0.5 + 0.4 }
    }
}
