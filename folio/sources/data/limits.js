import { CARS } from './cars.js'

/**
 * What /admin may change of the four cars, and how far. Outside of these a car tips over, cannot climb the trails or shakes on its springs:
 * nothing that comes from outside gets past "check". admin/cars.json is made from this file by scripts/cars.mjs, for the page and the server
 */
export const LIMITS = {
    high: { title: 'Pull in 4H', text: 'Push in the fast gears, in parts of the weight', least: 0.26, most: 0.5, step: 0.01, base: 0.34 },
    low: { title: 'Pull in 4L', text: 'Push of the crawler gears', least: 0.7, most: 1.05, step: 0.01, base: 0.8 },
    topHigh: { title: 'Top speed in 4H', text: 'Taller gears: faster, with less pull per turn', least: 0.7, most: 1.2, step: 0.01, base: 0.9 },
    topLow: { title: 'Top speed in 4L', text: 'Lower is slower and easier to control', least: 0.28, most: 0.55, step: 0.01, base: 0.4 },
    grip: { title: 'Tyre grip', text: 'How well the tyres hold on every ground', least: 0.85, most: 1.2, step: 0.01, base: 1 },
    turn: { title: 'Steering', text: 'How far the front wheels turn', least: 0.65, most: 1.05, step: 0.01, base: 0.8 },
    drive: { title: 'Diff lock', text: 'How much more the car climbs with the lockers on', least: 1.05, most: 1.3, step: 0.01, base: 1.12 },
    mass: { title: 'Weight', text: '2.5 is about 2.2 tonnes: felt on ropes and in hits', least: 1.8, most: 3.4, step: 0.1, base: 2.5 },
    rise: { title: 'Ride height', text: 'Higher clears more stones, but tips over sooner', least: 0.08, most: 0.24, step: 0.01, base: 0.14 },
    spring: { title: 'Spring strength', text: 'Low is soft and long, high is hard', least: 0.8, most: 1.3, step: 0.05, base: 1 },
    lean: { title: 'Sway bars', text: 'Strong ones lean less in bends, weak ones keep all wheels on the ground', least: 0.4, most: 1.8, step: 0.05, base: 1 },
    tall: { title: 'Centre of gravity', text: 'Its height in metres: a tall car leans and tips over sooner', least: 0.55, most: 0.88, step: 0.01, base: 0.68 },
    hurt: { title: 'Damage', text: 'What a hit costs: 2 is twice as much', least: 0.6, most: 2.6, step: 0.05, base: 1.3 },
    safe: { title: 'Rough ground', text: 'How fast it lands on stones without damage', least: 0.85, most: 1.3, step: 0.01, base: 1 },
    thirst: { title: 'Fuel use', text: 'Lower goes further with one tank', least: 0.5, most: 1.6, step: 0.01, base: 1 },
    rope: { title: 'Winch', text: 'Strength of the winch and the tow rope', least: 0.9, most: 1.5, step: 0.01, base: 1 },
    pump: { title: 'Air pump', text: 'How fast the tyres change their pressure', least: 0.6, most: 3, step: 0.1, base: 1 }
}

// Pairs that only work together: a slow crawler stays slower than the fast gears
const isFine = (car) => car.topLow < car.topHigh * 0.7 && car.low > car.high * 1.5

export const getDefault = (name, key) => CARS[name]?.[key] ?? LIMITS[key].base

/**
 * All of the values of one car. What is missing, no number or too far off is as the car was built, and so are all of them when they don't
 * go together. "wrong" are the names of what was turned down
 */
export const check = (name, given, base = getDefault) =>
{
    const values = {}, wrong = []
    for(const [ key, { least, most } ] of Object.entries(LIMITS))
    {
        const value = given && Object.hasOwn(given, key) ? given[key] : undefined, isGood = typeof value === 'number' && Number.isFinite(value) && value >= least && value <= most
        if(value !== undefined && !isGood)
            wrong.push(key)
        values[key] = isGood ? value : base(name, key)
    }
    if(isFine(values))
        return { values, wrong }
    return { values: Object.fromEntries(Object.keys(LIMITS).map(key => [ key, base(name, key) ])), wrong: [ ...wrong, 'gears' ] }
}
