/**
 * Extreme Expedition: the whole trail in one go. This list says where it is offered, add a map here and give it a course below.
 * What a course asks for is all to be seen on the trail. Nothing in here, and nothing anywhere else, looks at who won how often: to make a
 * map harder or easier change one number of one obstacle, and raise "version", so that old and new attempts are never counted together.
 * "car": the one the course is tested with, as it stands in the garage
 */
export const EXTREME_MAPS = [ 'peak', 'amazon', 'redrock' ]
export const isExtreme = (map) => EXTREME_MAPS.includes(map)

export const GOAL = { won: 0.15, band: [ 0.12, 0.18 ], least: 1000 }      // Of the valid attempts of one driver alone, on each map
export const START = 22                 // Metres: here is the first gate, and here an attempt begins
export const STUFF = { kits: 1, patches: 2 }
// Seconds a car may lie on its roof, stand without fuel or beside the trail: time for the winch, a can or a friend
export const PATIENCE = { over: 40, dry: 30, lost: 14 }

/**
 * "ration": fuel at each gate, "cans": spare cans on the roof, both in parts of a tank. Measured:
 * a clean drive takes 1.9 tanks on the Peak, 3.1 in the Amazon and 5.3 on Red Rock. A full tank, the gates and the can together give about 1.3 times that.
 * "rows" lie across the track, metres from the start: "step" a ledge from side to side, "notch" two rocks with a gap, "log" wet timber,
 * "root" thinner. "high" in metres. "narrow": posts on both sides, and the car stays between them, "half" metres to each side.
 * "mud": soaked ground, but for the "firm" strip on one side
 */
export const COURSES = {
    peak: {
        version: 2, car: 'ridge', ration: 0.22, cans: 1, final: [ 1776, 1874 ],
        name: 'The last wall', words: 'Stop on the ledge, start again on the wall, then down between the posts',
        rows: [ { kind: 'step', metres: 1800, high: 0.2 }, { kind: 'step', metres: 1806.5, high: 0.22 }, { kind: 'step', metres: 1813, high: 0.24 } ],
        narrow: [ { from: 1836, to: 1872, half: 1.75 } ]
    },
    amazon: {
        version: 2, car: 'runner', ration: 0.4, cans: 1, final: [ 3104, 3226 ],
        name: 'River and bank', words: 'Through the river, then up the soaked bank. The gravel on the left is firm, at 14 psi or more',
        rows: [ { kind: 'root', metres: 3150, high: 0.1 }, { kind: 'log', metres: 3164, high: 0.17 }, { kind: 'root', metres: 3193, high: 0.11 }, { kind: 'log', metres: 3201, high: 0.16 } ],
        mud: [ { from: 3184, to: 3222, firm: { side: - 1.15, half: 1.1 } } ]
    },
    redrock: {
        version: 2, car: 's79', ration: 0.36, cans: 1, final: [ 8586, 8794 ],
        name: 'Notch and shelf', words: 'One tyre on each side of the notch, then up the shelf. The winch reaches it',
        rows: [ { kind: 'notch', metres: 8592, high: 0.42, gap: 0.62 }, { kind: 'step', metres: 8603, high: 0.26 }, { kind: 'step', metres: 8615, high: 0.28 } ],
        narrow: [ { from: 8676, to: 8716, half: 1.85 } ]
    }
}

// The rules, for the menu
export const getRules = (map, isPractice = false) =>
{
    const { cans } = COURSES[map]
    return isPractice ? 'Practice: the same trail, back to the last gate as often as you like. It does not count.'
        : `One attempt, all gates in order. No tow truck and no way back to a gate: a reset ends it. Winch and friends are allowed. On board: 1 repair kit, ${STUFF.patches} tyre patches, ${cans} fuel can${cans === 1 ? '' : 's'}. No time limit.`
}

/**
 * How an attempt is counted. "won": all gates and the finish without a reset. "lost": given up, reset, wrecked, or a car nobody can free.
 * Everything else is left out and listed on its own: practice, whoever came later into a drive, a page that closed or crashed on the way
 */
export const REASONS = [ 'finish', 'left', 'reset', 'wrecked', 'rolled', 'fuel', 'lost', 'practice', 'late', 'closed' ]
export const judge = ({ isPractice = false, isLate = false, isClosed = false, metres = 0, gates = 0, saved = [], reason = 'left' }) =>
{
    if(isPractice || isLate || isClosed)
        return { result: 'out', reason: isPractice ? 'practice' : isLate ? 'late' : 'closed' }
    if(metres < START)
        return null
    const isWhole = saved.length === gates && saved.every((at, i) => i === 0 || at > saved[i - 1])
    return reason === 'finish' ? isWhole ? { result: 'won', reason } : null : { result: 'lost', reason }
}

// Of the numbers the server keeps: how a map stands, and what to do with it
export const review = ({ won = 0, lost = 0 }) =>
{
    const count = won + lost, share = count ? won / count : 0
    return { count, share, word: count < GOAL.least ? `${GOAL.least - count} more attempts before it says anything` : share < GOAL.band[0] ? 'Too hard: change one obstacle' : share > GOAL.band[1] ? 'Too easy: change one obstacle' : 'As it should be' }
}
