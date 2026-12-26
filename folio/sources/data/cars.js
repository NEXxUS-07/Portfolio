// "high" and "low" are the pull of the gears, in parts of the weight. "top" is their speed. "hurt" is what a hit costs, "safe" how
// fast it goes over rough ground without one
export const VEHICLES = {
    truck: { title: 'Off-road car', text: 'Heavy, with a diff lock', high: 0.34, low: 0.8, topHigh: 0.9, topLow: 0.4, grip: 1, turn: 0.8, hurt: 1.3, safe: 1 },
    bike: { title: 'Dirt bike', text: 'Fast, but it breaks sooner', high: 0.42, low: 0.78, topHigh: 1.1, topLow: 0.5, grip: 0.96, turn: 1, hurt: 2, safe: 1.2 }
}

// Four cars, each with its own tuning on top of "truck". "place" is where the wheels are, "drive" the push with the diff lock,
// "thirst" the fuel, "pump" how fast the tyres change, "rope" the winch, "rise" and "spring" the suspension.
// "engine" is the mass its engine was built for: a heavier load makes the car slower and no engine stronger
// "mass" is felt on a rope and in a hit, 2.5 is about 2.2 tonnes: the forces of the engine are parts of the weight.
// "tall" is the height of the centre of gravity in metres, "front" how much of the weight the front axle carries. "sag" is how far the springs
// give under that weight, front and rear: twice as far is twice as soft, and the wheel follows the ground twice as deep. "sway" are the bars
// that tie left and right together, "lean" how strong they are, "damp" how fast the car comes to rest.
// "stats" are for the garage: power, speed, climbing, strength, fuel
export const CARS = {
    ridge: {
        approach: 41, clearance: 31, tank: 85,
        title: 'Ridge Crawler', feature: 'Crawler gear and long springs: soft over rocks', paint: 0, place: [ 1.316, 0.796 ], mass: 2.4, engine: 2.4, size: 0.74,
        high: 0.33, low: 0.92, topHigh: 0.84, topLow: 0.34, grip: 1.03, turn: 0.86, hurt: 1.2, safe: 1.14, rise: 0.2, spring: 0.85,
        tall: 0.64, front: 0.54, sag: [ 0.3, 0.3 ], sway: [ 0.1, 0.06 ], damp: 1.12, stats: [ 0.9, 0.5, 0.9, 0.8, 0.6 ]
    },
    s70: {
        approach: 35, clearance: 25, tank: 138,
        title: 'S70 Expedition', turbo: true, feature: 'Big tank, fast air pump and the strongest winch', paint: 6, place: [ 1.328, 0.723 ], mass: 3.1, engine: 3.1, size: 0.72,
        high: 0.35, low: 0.8, topHigh: 0.8, turn: 0.8, hurt: 1.05, thirst: 0.62, pump: 2.2, rope: 1.35, spring: 1.1,
        tall: 0.77, front: 0.47, sag: [ 0.31, 0.29 ], sway: [ 0.2, 0.16 ], damp: 0.92, stats: [ 0.75, 0.42, 0.7, 0.95, 1 ]
    },
    runner: {
        approach: 37, clearance: 27, tank: 68,
        title: 'Trail Runner', turbo: true, feature: 'Light and quick: the fastest, but it breaks sooner', paint: 4, place: [ 1.302, 0.793 ], mass: 2.0, engine: 2.0, size: 0.74,
        high: 0.39, low: 0.76, topHigh: 1.06, topLow: 0.46, grip: 0.95, turn: 0.95, hurt: 2.1, thirst: 1.25, spring: 1.15,
        tall: 0.62, front: 0.55, sag: [ 0.26, 0.29 ], sway: [ 0.38, 0.12 ], damp: 1.05, stats: [ 0.8, 0.95, 0.65, 0.4, 0.5 ]
    },
    s79: {
        approach: 33, clearance: 26, tank: 85,
        title: 'S79 Overland', turbo: true, feature: 'Strong lockers: climbs with one wheel in the air', paint: 5, place: [ 1.328, 0.721 ], mass: 2.7, engine: 2.7, size: 0.72,
        drive: 1.2, turn: 0.84,
        tall: 0.72, front: 0.52, sag: [ 0.27, 0.23 ], sway: [ 0.17, 0.2 ], damp: 0.8, stats: [ 0.7, 0.62, 0.95, 0.7, 0.6 ]
    }
}
