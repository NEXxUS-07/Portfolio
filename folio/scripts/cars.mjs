// The limits and the built values of the four cars, for /admin and the server: node scripts/cars.mjs
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { CARS } from '../sources/data/cars.js'
import { getDefault, LIMITS } from '../sources/data/limits.js'

export const getSheet = () => ({
    limits: LIMITS,
    cars: Object.fromEntries(Object.entries(CARS).map(([ name, { title } ]) => [ name, { title, values: Object.fromEntries(Object.keys(LIMITS).map(key => [ key, getDefault(name, key) ])) } ]))
})

if(process.argv[1] === fileURLToPath(import.meta.url))
    writeFileSync(new URL('../../admin/cars.json', import.meta.url), JSON.stringify(getSheet(), null, 1) + '\n')
