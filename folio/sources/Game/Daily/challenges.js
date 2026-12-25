import roads from '../../data/biomesRoads.json'

const PLACES = [ 'projects', 'career', 'lab', 'altar', 'cookie', 'bowling', 'circuit', 'behindTheScene', 'achievements', 'timeMachine' ]

export const getDay = () => Math.floor(Date.now() / 86400000)

const getRandom = (seed) => () =>
{
    seed = seed + 0x6d2b79f5 | 0
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed)
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
    return ((t ^ t >>> 14) >>> 0) / 4294967296
}
const getTime = (score) => `${Math.floor(score / 60000)}:${(score % 60000 / 1000).toFixed(2).padStart(5, '0')}`

/**
 * One for each day, in turn: api/daily.js has the same order. Where the lights are comes from the number of the day,
 * so everybody rides the same way.
 */
export const KINDS = [
    {
        title: 'Island tour', help: 'Ride through 5 lights around the island, as fast as you can.', place: 'landing', isTime: true, show: getTime,
        getPoints: (game, day) =>
        {
            const random = getRandom(day)
            const names = [ ...PLACES ]
            const picked = Array.from({ length: 5 }, () => game.respawns.getByName(names.splice(Math.floor(random() * names.length), 1)[0]).position)
            // Always on to the closest one: no zigzag
            const points = []
            let last = game.respawns.getByName('landing').position
            while(picked.length)
            {
                picked.sort((a, b) => a.distanceToSquared(last) - b.distanceToSquared(last))
                points.push(last = picked.shift())
            }
            return points.map(({ x, z }) => [ x, z ])
        }
    },
    { title: 'Trick minute', help: 'Collect as many trick points as you can in 60 seconds.', place: 'landing', seconds: 60, show: (score) => `${score.toLocaleString('en')} points` },
    {
        title: 'Canyon dash', help: 'Follow 10 lights along the canyon road, as fast as you can.', place: 'desert', isTime: true, show: getTime,
        getPoints: (game, day) =>
        {
            const random = getRandom(day)
            const start = 6 + Math.floor(random() * 8), gap = 7 + Math.floor(random() * 4)
            return Array.from({ length: 10 }, (_, i) => roads.desert[(start + i * gap) % roads.desert.length])
        }
    },
    { title: 'Big air', help: 'One jump, as long as you can. You have 60 seconds. Ramps and nitro help.', place: 'landing', seconds: 60, show: (score) => `${(score / 1000).toFixed(2)} s in the air` },
]

export const getChallenge = (day = getDay()) => ({ day, ...KINDS[day % KINDS.length] })
