import { coat, plain, sheet } from './skins.js'
import { eye, feathers, LandAnimals, lump, NONE, pair, skin, wing } from './LandAnimals.js'
import data from '../../data/amazon.json'

const RED = '#b3221c', BLUE = '#1f4fa8', GOLD = '#d79a24'

// Forward is +x, the feet at 0
const MODELS = {
    macaw: () => [ skin([ [ - 0.24, 0.02, 0, 0.05 ], [ - 0.08, 0.04, 0, 0.1 ], [ 0.1, 0.07, 0, 0.105 ], [ 0.21, 0.12, 0, 0.075 ], [ 0.29, 0.13, 0, 0.06 ] ], coat(RED, '#c23a2a', { rough: 0.2 })), lump(0.05, plain('#e9ddc8'), [ 0.29, 0.125, 0 ], [ 0.7, 0.8, 1.15 ]), skin([ [ 0.32, 0.15, 0, 0.035 ], [ 0.38, 0.13, 0, 0.026 ], [ 0.39, 0.08, 0, 0.008 ] ], plain('#d9ceb4'), { sides: 5 }), ...eye(0.3, 0.15, 0.052, 0.012, '#e8d9a0'),
        skin([ [ - 0.2, 0.03, 0, 0.03, 0.055 ], [ - 0.5, 0, 0, 0.012, 0.045 ], [ - 0.82, - 0.03, 0, 0.004, 0.012 ] ], coat(RED, BLUE), { sides: 6, steps: 2 }), ...pair(s => wing(s, [ 0.14, 0.09, 0.24 ], [ 0.12, 0.34, 0.22 ], [ - 0.16, 0.72 ], feathers(RED, GOLD, BLUE, '#163a80'))) ],
    butterfly: () => [ skin([ [ - 0.09, 0, 0, 0.008 ], [ 0, 0, 0, 0.014 ], [ 0.07, 0, 0, 0.01 ] ], plain('#2a211b'), { sides: 5, steps: 1 }), ...pair(s => [ sheet([ [ 0.03, 0, 0 ], [ - 0.02, 0, 0 ], [ 0.13, 0, s * 0.2 ], [ 0.02, 0, s * 0.22 ] ], [ [ 0, 1, 2 ], [ 1, 3, 2 ] ], feathers('#2f8fd6', '#1f78c8', '#14171f'), [ NONE, NONE, [ 0, 0, 0, 0.9 ], [ 0, 0, 0, 0.9 ] ]), sheet([ [ 0.01, 0, 0 ], [ - 0.05, 0, 0 ], [ 0.01, 0, s * 0.2 ], [ - 0.11, 0, s * 0.14 ] ], [ [ 0, 1, 2 ], [ 1, 3, 2 ] ], feathers('#3aa0dd', '#2a6fc0', '#1a2434'), [ NONE, NONE, [ 0, 0, 0, 0.8 ], [ 0, 0, 0, 0.6 ] ]) ]) ]
}
const MOST = { macaw: 15, butterfly: 7, toucan: 4, jaguar: 2, capybara: 10, monkey: 6, sloth: 3, caiman: 5, frog: 6, snake: 5, viper: 5, dolphin: 3 }

/**
 * Everything that lives in the Amazon. The anaconda on the trail is one of World/Hazards.js
 */
export class AmazonAnimals extends LandAnimals
{
    constructor(world)
    {
        super(world, MODELS, MOST, { free: [ 'macaw', 'butterfly' ], plain: [ 'butterfly', 'frog' ], patterns: { jaguar: 'rosettes', caiman: 'hide', dolphin: 'hide' } })
    }

    setSpots()
    {
        const { random } = this, add = this.add.bind(this), beside = this.beside.bind(this)
        const order = [ 'monkey', 'viper', 'toucan', 'frog', 'snake', 'capybara', 'sloth', 'monkey', 'jaguar', 'viper', 'frog', 'toucan', 'snake' ]
        for(let metres = 34, n = 0; metres < data.length - 30; metres += 17, n++)
        {
            const name = order[n % order.length], way = random() < 0.5 ? 1 : - 1
            const side = way * ({ monkey: 5.4, viper: 5, frog: 4.6, snake: 5.2, jaguar: 9.5, capybara: 7.5, toucan: 5.6, sloth: 5.4 }[name] + random())
            const [ x, z, angle ] = beside(metres, side)
            // Hanging ones need a tree
            const [ , tx, tz ] = data.anchors.reduce((best, anchor) => Math.abs(anchor[0] - metres) < Math.abs(best[0] - metres) ? anchor : best)
            const tree = [ this.world.origin.x - tx, this.world.origin.z - tz ]
            if(name === 'sloth' || name === 'toucan')
                add(name, tree[0] + (name === 'sloth' ? 0.42 : 0.7), tree[1], { yaw: 0, lift: name === 'sloth' ? 2.6 : 4.5 })
            else if(name === 'monkey')
                for(let i = 0; i < 2; i++)
                    add(name, tree[0] + (i ? - 1 : 1), tree[1] + (i ? 0.6 : - 0.4), { lift: 4.4 + i * 0.4 })
            else if(name === 'capybara')
                for(let i = 0; i < 4; i++)
                    add(name, x + (random() - 0.5) * 4, z + (random() - 0.5) * 4, { size: i > 1 ? 0.55 : 1 })
            else
                add(name, x, z, { yaw: name === 'jaguar' || name === 'viper' ? angle : random() * 6.28, away: angle - way * Math.PI / 2 })
        }
        // In and at the river
        const { river } = data
        for(let i = 4; i < river.length - 4; i += 5)
        {
            const [ x, z, y ] = river[i]
            if(Math.hypot(x - data.fall[0], z - data.fall[1]) < 14)
                continue
            const place = [ this.world.origin.x - x, this.world.origin.z - z ], level = this.world.origin.y + y
            if(i % 3 === 0)
                add('dolphin', ...place, { level, yaw: Math.PI / 2, size: 1 })
            else
                add('caiman', place[0] + (random() - 0.5) * 4, place[1], { level })
            if(i % 2)
                for(let k = 0; k < 3; k++)
                    add('capybara', place[0] + (k % 2 ? 1 : - 1) * (7.4 + random()), place[1] + k * 1.3, { size: k ? 0.95 : 0.55 })
        }
        // They are where the rider is
        for(let i = 0; i < MOST.macaw; i++)
            add('macaw', 0, 0, { flock: Math.floor(i / 5), size: 1.5 })
        for(let i = 0; i < MOST.butterfly; i++)
            add('butterfly', 0, 0, { size: 1.2 })
        this.flocks = [ 0, 1, 2 ].map(i => ({ x: 0, z: 0, y: 0, turn: i % 2 ? 1 : - 1, radius: 9 + i * 4 }))
    }

    jaguar(spot, time, delta, terrain) { return this.walk(spot, time, delta, terrain, { pace: 1.3, path: 11, shy: 9, run: 9 }) }

    capybara(spot, time, delta, terrain) { return this.walk(spot, time, delta, terrain, { pace: 0.5, path: 2.4, shy: 5, run: 5 }) }

    viper(spot, time, delta, terrain)
    {
        const state = this.walk(spot, time, delta, terrain, { pace: 0.6, path: 7, shy: 0, run: 1 })
        state.yaw += Math.sin(time * 5) * 0.22
        return state
    }

    monkey(spot, time, delta, terrain) { return { x: spot.x, y: terrain.getHeight(spot.x, spot.z) + spot.lift, z: spot.z, pitch: Math.sin(time * 1.9) * 0.42, beat: time * 6, size: spot.size * 1.25, yaw: spot.yaw + Math.sin(time * 0.4) * 0.5 } }

    sloth(spot, time, delta, terrain) { return { x: spot.x, y: terrain.getHeight(spot.x, spot.z) + spot.lift + Math.sin(time * 0.16) * 0.7, z: spot.z, yaw: Math.PI, pitch: Math.sin(time * 0.7) * 0.05, size: 1.1 } }

    toucan(spot, time, delta, terrain) { return { x: spot.x, y: terrain.getHeight(spot.x, spot.z) + spot.lift + Math.max(0, Math.sin(time * 1.3) - 0.93) * 2, z: spot.z, yaw: Math.round(Math.sin(time * 0.6) * 2) * 0.6, pitch: Math.sin(time * 2.2) * 0.08, size: 1.5 } }

    frog(spot, time, delta, terrain)
    {
        const hop = time % 2.6, up = hop < 0.45 ? Math.sin(hop / 0.45 * Math.PI) : 0
        const turn = Math.floor(time / 2.6), k = Math.min(1, hop / 0.45)
        const a = (turn - 1 + k) * 1.1
        return { x: spot.x + Math.cos(a) * 0.8, y: terrain.getHeight(spot.x, spot.z) + up * 0.7, z: spot.z + Math.sin(a) * 0.8, yaw: - a - Math.PI / 2, pitch: up * 0.3, size: 1.4 }
    }

    snake(spot, time, delta, terrain)
    {
        // Looks at whoever comes
        const position = this.game.view.place
        const yaw = Math.atan2(spot.z - position.z, position.x - spot.x)
        return { x: spot.x, y: terrain.getHeight(spot.x, spot.z), z: spot.z, yaw: spot.near < 16 ? yaw : spot.yaw, beat: time * (spot.near < 8 ? 7 : 1.6), size: spot.size * 1.35 }
    }

    caiman(spot, time)
    {
        const isAngry = spot.near < 11
        return { x: spot.x + Math.sin(time * 0.13) * 1.4, y: spot.level - 0.1 + Math.sin(time * 1.1) * 0.03, z: spot.z + Math.sin(time * 0.17) * 3, yaw: spot.yaw + Math.sin(time * 0.17) * 0.5, open: isAngry ? Math.max(0, Math.sin(time * 7)) : Math.max(0, Math.sin(time * 0.5) - 0.7) * 3, size: 1.15 }
    }

    // Pink, and only here
    dolphin(spot, time, delta, terrain, index)
    {
        const round = time % 6.5, t = round / 1.5
        const isUp = round < 1.5
        const way = Math.floor(time / 6.5) % 2 ? 1 : - 1
        if(isUp !== spot.isUp && spot.near < 45)
            this.game.world.effects.burst('splash', { x: spot.x, y: spot.level + 0.2, z: spot.z + (isUp ? - 2.2 : 2.2) * way }, 9, 3, 4)
        spot.isUp = isUp
        return isUp ? { x: spot.x, y: spot.level - 0.5 + Math.sin(t * Math.PI) * 1.9, z: spot.z + (t - 0.5) * 4.6 * way, yaw: - way * Math.PI / 2, pitch: (0.5 - t) * 2.1 } : { x: spot.x, y: spot.level - 3, z: spot.z, size: 0 }
    }

    macaw(...parameters) { return this.fly(...parameters) }

    butterfly(spot, time, delta, terrain)
    {
        const position = this.game.view.place
        if(!spot.x || spot.near > 24)
        {
            const { forward } = this.game.view.chase.vehicle, side = (Math.random() < 0.5 ? - 1 : 1) * (3 + Math.random() * 6), ahead = 8 + Math.random() * 14
            spot.x = position.x + forward.x * ahead - forward.z * side
            spot.z = position.z + forward.z * ahead + forward.x * side
        }
        const x = spot.x + Math.sin(time * 0.8) * 1.6, z = spot.z + Math.cos(time * 0.63) * 1.6
        return { x, y: terrain.getHeight(x, z) + 1.3 + Math.sin(time * 1.7) * 0.5, z, yaw: time * 0.7, beat: time * 11, open: 1 }
    }
}
