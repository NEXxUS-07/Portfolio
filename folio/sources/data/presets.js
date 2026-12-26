import { CARS } from './cars.js'
import { check, getDefault, LIMITS } from './limits.js'

const ORIGINAL = { ...CARS }, BUILT = Object.fromEntries(Object.keys(CARS).map(name => [ name, Object.fromEntries(Object.keys(LIMITS).map(key => [ key, getDefault(name, key) ])) ]))
const base = (name, key) => BUILT[name][key]
const deep = (car) => { Object.values(car).forEach(value => typeof value === 'object' && Object.freeze(value)); return Object.freeze(car) }

/**
 * The cars as the owner published them. Each one is checked, then replaced as a whole and locked: no other part of the game, and no script
 * typed in by a visitor, can bend a value during a drive. A car that isn't right keeps the values it was built with
 */
export const lockCars = (given) =>
{
    const wrong = []
    for(const name of Object.keys(BUILT))
    {
        const result = check(name, given && Object.hasOwn(given, name) ? given[name] : null, base)
        // What was never written down for a car stays that way, unless it was changed
        const changed = Object.fromEntries(Object.entries(result.values).filter(([ key, value ]) => value !== BUILT[name][key] || ORIGINAL[name][key] !== undefined))
        CARS[name] = deep({ ...ORIGINAL[name], ...changed })
        wrong.push(...result.wrong.map(key => `${name}.${key}`))
    }
    return wrong
}

lockCars(null)
