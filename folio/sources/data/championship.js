// The Motocross Championship: six tracks, five rivals. Used by Worlds/Motocross.js and Party/Moto.js

// Points of a race, from first to last
export const POINTS = [ 25, 22, 20, 18, 16, 15, 14, 13 ]

// "skill" is the speed, "start" how fast out of the gate, "home" the round they love
export const RIVALS = [
    { name: 'Rio', number: 7, colour: 0, main: '#ff5a3c', skill: 1, start: 0.12, home: 4, text: 'Fast out of the gate' },
    { name: 'Yuki', number: 21, colour: 5, main: '#ff6fb1', skill: 0.985, start: 0.25, home: 3, text: 'At home between the neon lights' },
    { name: 'Viper', number: 13, colour: 7, main: '#7bd13b', skill: 0.965, start: 0.2, home: 0, text: 'Never lifts in the sand' },
    { name: 'Nova', number: 5, colour: 3, main: '#b46bff', skill: 0.945, start: 0.32, home: 1, text: 'Loves the night' },
    { name: 'Duke', number: 88, colour: 1, main: '#3aa0ff', skill: 0.92, start: 0.4, home: 2, text: 'Slow start, strong end' }
]

// One for each race, for a place on the podium. The numbers only count in the championship, alone
export const PARTS = [
    { name: 'tyres', title: 'Paddle tyres', text: 'More grip in the turns', grip: 1.12 },
    { name: 'exhaust', title: 'Titanium exhaust', text: 'Pulls harder', power: 1.06 },
    { name: 'guards', title: 'Hand guards', text: 'Contact slows you less', guard: 0.5 },
    { name: 'tank', title: 'Neon nitro tank', text: 'Nitro lasts longer', nitro: 1.3 },
    { name: 'wings', title: 'Racing wings', text: 'Nitro fills faster in the air', refill: 1.3 },
    { name: 'plate', title: 'Champion plate', text: 'Gold number 1, for the champion' }
]

/**
 * "points" are the corners of the track, [ x, z, radius ], in the direction of the ride. The first one is at the end of the
 * start straight, which runs along +x. "jumps" are put on the straights where they fit.
 */
export const TRACKS = [
    {
        name: 'dunes', title: 'Red Dunes', place: 'Desert', colour: '#ffb02e', laps: 2,
        points: [ [ 60, 38 ], [ 60, 12 ], [ - 28, 12 ], [ - 28, - 14 ], [ 60, - 14 ], [ 60, - 40 ], [ - 62, - 40 ], [ - 62, 38 ] ],
        jumps: [ 'roller', 'whoops', 'table', 'double', 'table', 'roller', 'table', 'step', 'step', 'step' ]
    },
    {
        name: 'canyon', title: 'Volcano Run', place: 'Fire canyon', colour: '#ff5a26', laps: 2,
        points: [ [ 64, 40 ], [ 64, - 38 ], [ 24, - 38 ], [ 24, 8 ], [ - 16, 8 ], [ - 16, - 38 ], [ - 62, - 38 ], [ - 62, 40 ] ],
        jumps: [ 'double', 'table', 'roller', 'whoops', 'table', 'double', 'table', 'step', 'step', 'step' ]
    },
    {
        name: 'forest', title: 'Cherry Woods', place: 'Forest', colour: '#ff8f9b', laps: 2,
        points: [ [ 60, 36 ], [ 64, - 34, 13 ], [ 34, - 42 ], [ 18, 4 ], [ - 10, 4 ], [ - 22, - 42 ], [ - 52, - 42 ], [ - 66, - 6, 14 ], [ - 62, 36 ] ],
        jumps: [ 'table', 'roller', 'table', 'whoops', 'roller', 'table', 'step', 'step', 'step' ]
    },
    {
        name: 'tokyo', title: 'Neon Harbour', place: 'The night city', colour: '#ff5fc0', laps: 2,
        points: [ [ 62, 40 ], [ 62, 12 ], [ 22, 12 ], [ 22, - 13 ], [ 62, - 13 ], [ 62, - 40 ], [ - 62, - 40 ], [ - 62, - 13 ], [ - 20, - 13 ], [ - 20, 13 ], [ - 62, 13 ], [ - 62, 40 ] ],
        jumps: [ 'table', 'double', 'whoops', 'roller', 'table', 'step', 'step', 'step' ]
    },
    {
        name: 'coast', title: 'Lighthouse Bay', place: 'Coast', colour: '#3fd0e0', laps: 2,
        points: [ [ 64, 34 ], [ 64, - 6 ], [ 14, 0 ], [ 2, - 40 ], [ - 30, - 42 ], [ - 36, 2 ], [ - 66, - 2 ], [ - 66, 34 ] ],
        jumps: [ 'whoops', 'table', 'roller', 'table', 'double', 'step', 'step', 'step' ]
    },
    {
        name: 'stadium', title: 'The Final', place: 'Stadium', colour: '#ffd45e', laps: 3,
        points: [ [ 54, 32 ], [ 54, 8 ], [ - 28, 8 ], [ - 28, - 15 ], [ 54, - 15 ], [ 54, - 38 ], [ - 54, - 38 ], [ - 54, 32 ] ],
        jumps: [ 'double', 'table', 'whoops', 'table', 'double', 'roller', 'table', 'step', 'step', 'step' ]
    }
]

export const WORLD_NAMES = TRACKS.map(({ name }) => `moto-${name}`)
