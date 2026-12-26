import peak from './trail.json'
import safari from './safariTrail.json'

// "psi" is the best tyre pressure. "grip" is the friction of the tyres: 0.5 climbs half a metre on one, less what the ground
// takes. "hold" is that resistance, in parts of the weight. "rough" breaks the truck when it is too fast. "deep" is where wheels dig in
export const GROUNDS = {
    mud: { title: 'Mud', psi: 9, grip: 0.5, hold: 0.17, rough: 0.05, loose: 1, deep: 1 },
    swamp: { title: 'Swamp', psi: 8, grip: 0.46, hold: 0.19, rough: 0.05, loose: 1, deep: 1 },
    snow: { title: 'Snow', psi: 9, grip: 0.5, hold: 0.13, rough: 0.05, loose: 0.85, deep: 0.8 },
    sand: { title: 'Sand', psi: 11, grip: 0.48, hold: 0.12, rough: 0.05, loose: 1, deep: 0.7 },
    deepsand: { title: 'Deep sand', psi: 8, grip: 0.45, hold: 0.18, rough: 0.05, loose: 1, deep: 1 },
    ice: { title: 'Ice', psi: 12, grip: 0.19, hold: 0.01, rough: 0.05, loose: 1, deep: 0 },
    rock: { title: 'Rock', psi: 13, grip: 0.86, hold: 0.05, rough: 1, loose: 0.2, deep: 0 },
    water: { title: 'Creek', psi: 14, grip: 0.52, hold: 0.13, rough: 0.35, loose: 0.45, deep: 0.3 },
    leaves: { title: 'Leaves', psi: 13, grip: 0.45, hold: 0.05, rough: 0.12, loose: 0.8, deep: 0.1 },
    roots: { title: 'Roots', psi: 14, grip: 0.7, hold: 0.05, rough: 0.6, loose: 0.4, deep: 0 },
    slope: { title: 'Slope', psi: 13, grip: 0.76, hold: 0.04, rough: 0.3, loose: 0.6, deep: 0.1 },
    gravel: { title: 'Gravel', psi: 19, grip: 0.6, hold: 0.03, rough: 0.15, loose: 0.7, deep: 0.1 },
    logs: { title: 'Logs', psi: 15, grip: 0.74, hold: 0.04, rough: 0.9, loose: 0.12, deep: 0 },
    dirt: { title: 'Dirt', psi: 21, grip: 0.68, hold: 0.025, rough: 0.12, loose: 0.6, deep: 0.1 },
    wood: { title: 'Wood', psi: 25, grip: 0.7, hold: 0.015, rough: 0, loose: 0.1, deep: 0 }
}
export const KINDS = {
    Gravel: 'gravel', Creek: 'water', River: 'water', Logs: 'logs', Mud: 'mud', 'Mud hole': 'mud', Swamp: 'swamp', 'Rock garden': 'rock', 'Rock steps': 'rock', 'Steep climb': 'slope', 'Plank bridge': 'wood',
    Ruts: 'dirt', 'Side slope': 'slope', 'Leaf track': 'leaves', Roots: 'roots', Snow: 'snow', Ice: 'ice', Sand: 'sand', 'Deep sand': 'deepsand', 'Cross axle': 'dirt', 'Rock slabs': 'rock', Crest: 'dirt'
}

// "high" and "low" are the pull of the gears, in parts of the weight. "top" is their speed. "hurt" is what a hit costs, "safe" how
// fast it goes over rough ground without one
export const VEHICLES = {
    truck: { title: 'Off-road car', text: 'Heavy, with a diff lock', high: 0.34, low: 0.8, topHigh: 0.9, topLow: 0.4, grip: 1, turn: 0.8, hurt: 1.3, safe: 1 },
    bike: { title: 'Dirt bike', text: 'Fast, but it breaks sooner', high: 0.42, low: 0.78, topHigh: 1.1, topLow: 0.5, grip: 0.96, turn: 1, hurt: 2, safe: 1.2 }
}

// Four cars, each with its own tuning on top of "truck". "place" is where the wheels are, "drive" the push with the diff lock,
// "thirst" the fuel, "pump" how fast the tyres change, "rope" the winch, "rise" and "spring" the suspension.
// "mass" is felt on a rope and in a hit, 2.5 is about 2.2 tonnes: the forces of the engine are parts of the weight.
// "stats" are for the garage: power, speed, climbing, strength, fuel
export const CARS = {
    ridge: {
        approach: 41, clearance: 31, tank: 85,
        title: 'Ridge Crawler', feature: 'Crawler gear and long springs: soft over rocks', paint: 0, place: [ 1.316, 0.796 ], mass: 2.4, size: 0.74,
        high: 0.33, low: 0.92, topHigh: 0.84, topLow: 0.34, grip: 1.03, turn: 0.86, hurt: 1.2, safe: 1.14, rise: 0.2, spring: 0.85, stats: [ 0.9, 0.5, 0.9, 0.8, 0.6 ]
    },
    s70: {
        approach: 35, clearance: 25, tank: 138,
        title: 'S70 Expedition', feature: 'Big tank, fast air pump and the strongest winch', paint: 6, place: [ 1.328, 0.723 ], mass: 3.1, size: 0.72,
        high: 0.35, low: 0.8, topHigh: 0.8, turn: 0.8, hurt: 1.05, thirst: 0.62, pump: 2.2, rope: 1.35, spring: 1.1, stats: [ 0.75, 0.42, 0.7, 0.95, 1 ]
    },
    runner: {
        approach: 37, clearance: 27, tank: 68,
        title: 'Trail Runner', feature: 'Light and quick: the fastest, but it breaks sooner', paint: 4, place: [ 1.302, 0.793 ], mass: 2.0, size: 0.74,
        high: 0.39, low: 0.76, topHigh: 1.06, topLow: 0.46, grip: 0.95, turn: 0.95, hurt: 2.1, thirst: 1.25, spring: 1.15, stats: [ 0.8, 0.95, 0.65, 0.4, 0.5 ]
    },
    s79: {
        approach: 33, clearance: 26, tank: 85,
        title: 'S79 Overland', feature: 'Strong lockers: climbs with one wheel in the air', paint: 5, place: [ 1.328, 0.721 ], mass: 2.7, size: 0.72,
        drive: 1.2, turn: 0.84, stats: [ 0.7, 0.62, 0.95, 0.7, 0.6 ]
    }
}

// Three ways to drive a trail. "explore": nobody else, no clock, always a way back to the last checkpoint. "skill": every hard part is judged
export const MODES = {
    race: { title: 'Race', text: 'Rivals, clock and stars' },
    explore: { title: 'Expedition', text: 'No rivals, no clock' },
    skill: { title: 'Technical', text: 'Points for clean driving' }
}
// Tyre pressure for a kind of ground
export const PRESSURES = { Mud: 10, Trail: 16, Gravel: 26, Road: 36 }

// Obstacles between the parts of the terrain: wheels in the air, ledges of granite, a hump that catches the belly
export const EXTRAS = {
    peak: [ [ 'Cross axle', 118, 140 ], [ 'Crest', 518, 540 ], [ 'Rock slabs', 1057, 1079 ], [ 'Crest', 1306, 1326 ], [ 'Cross axle', 1743, 1757 ], [ 'Rock slabs', 1926, 1946 ] ],
    amazon: [ [ 'Cross axle', 270, 296 ], [ 'Crest', 454, 474 ], [ 'Rock slabs', 978, 1002 ], [ 'Cross axle', 1634, 1652 ], [ 'Crest', 2234, 2256 ], [ 'Rock slabs', 2410, 2432 ], [ 'Rock slabs', 3070, 3092 ] ],
    safari: safari.extras
}

// "pace" in metres per second is worth the third star. "grounds" of each stage: the parts that take the most of it
export const MAPS = {
    peak: {
        title: 'NEXX Peak', text: '2 km up to the snow', image: '/world/ui/map/trail.webp', top: 'Summit', pace: 4.1,
        stages: peak.stages.map(([ name, from, to ]) => ({ name, from, to })),
        grounds: [ [ 'Logs', 'Mud', 'Creek' ], [ 'Rock garden', 'Mud hole', 'Side slope' ], [ 'Rock steps', 'Side slope', 'Steep climb' ], [ 'Snow', 'Ice', 'Rock garden' ] ],
        clear: [ 'Plank bridge', 'Logs', 'Rock garden', 'Rock steps', 'Ice', 'Cross axle', 'Rock slabs', 'Crest' ],
        rain: peak.parts.filter(([ name ]) => name.startsWith('Mud')).map(([ , from ]) => from - 48),
        hazards: { snowball: { from: 1440, to: 1880, count: 2 }, gust: { from: 1390, to: 1900, count: 2 }, rocks: { from: 330, to: 1420, count: 5 }, fire: { from: 150, to: 1300, count: 3 } }
    },
    amazon: {
        title: 'Amazon', text: '3.29 km around the island', image: '/world/ui/map/amazon.webp?cb=2', top: 'Lost temple', pace: 4.1,
        stages: [ { name: 'River bank', from: 0, to: 885 }, { name: 'Deep jungle', from: 885, to: 1838 }, { name: 'Waterfall', from: 1838, to: 2787 }, { name: 'Lost temple', from: 2787, to: 3289 } ],
        grounds: [ [ 'Logs', 'Swamp', 'Roots' ], [ 'Swamp', 'River', 'Steep climb' ], [ 'Swamp', 'Roots', 'Rock garden' ], [ 'Rock steps', 'Logs', 'Mud hole' ] ],
        clear: [ 'Plank bridge', 'Logs', 'Rock garden', 'Rock steps', 'River', 'Cross axle', 'Rock slabs', 'Crest' ],
        rain: null,
        hazards: { snake: { from: 60, to: 3180, count: 7 }, nuts: { from: 120, to: 3150, count: 6 }, tree: { from: 240, to: 3180, count: 5 } }
    },
    // The hardest one. "hard" is what a hit costs more than on the other maps
    safari: {
        title: 'Safari', text: '7 km of Africa, the hardest', image: '/world/ui/map/safari.webp?cb=1', top: 'Old caves', pace: 4.4, hard: 1.35,
        stages: safari.stages.map(([ name, from, to ]) => ({ name, from, to })),
        grounds: [ [ 'Sand', 'Ruts', 'Steep climb' ], [ 'Swamp', 'River', 'Mud hole' ], [ 'Deep sand', 'Side slope', 'Steep climb' ], [ 'Rock garden', 'Rock steps', 'Deep sand' ] ],
        clear: [ 'Plank bridge', 'Logs', 'Rock garden', 'Rock steps', 'River', 'Deep sand', 'Cross axle', 'Rock slabs', 'Crest' ],
        rain: [ 380, 1370, 2085, 2645 ],
        hazards: { stampede: { from: 180, to: 5150, count: 9 }, charge: { from: 700, to: 6900, count: 7 }, sand: { from: 3330, to: 5150, count: 5 }, rocks: { from: 5200, to: 6900, count: 6 } }
    }
}
