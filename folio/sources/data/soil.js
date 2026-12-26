import { clamp } from '../Game/utilities/maths.js'

const FILL = 35, DRAIN = 110          // Seconds until most of the water is in a rut, and out of it again
const MOST = 6000
export const BYTES = 4                 // Of a cell for a friend

/**
 * What the tyres made of the ground: rolling over it presses it firm, spinning wheels churn it up, and rain stands in it until it has
 * drained. Kept for each square of 30 cm, as long as the ruts are. Ground nobody drove on is not in here and stays as the map says it is
 */
export class Soil
{
    constructor()
    {
        this.cells = new Map()          // { pack: - 1 churned to 1 firm, water: 0 to 1, time, rolled: seconds tyres worked on it }
        this.changed = new Set()        // Since the friends heard the last time
        this.time = 0
    }

    clear()
    {
        this.cells.clear()
        this.changed.clear()
    }

    drain(cell, rain)
    {
        const past = this.time - cell.time
        // Pressed ground lets less water through
        cell.water += (rain - cell.water) * (1 - Math.exp(- past / (rain > cell.water ? FILL : DRAIN * (1 + Math.max(0, cell.pack)))))
        cell.time = this.time
        return cell
    }

    // One tyre for "delta" seconds. "load" is 1 for a car that stands level, "slip" 0 to 1, "speed" of the tread in metres per second
    roll(key, delta, { load, slip, speed, deep, rain })
    {
        const cell = this.cells.get(key) ?? { pack: 0, water: rain * 0.5, time: this.time, rolled: 0 }
        this.drain(cell, rain)
        const work = clamp(speed, 0, 3) * delta
        const firm = work * Math.min(1.6, load) * Math.max(0, 1 - slip * 3) * (1 - cell.water * 0.6) * 1.1
        const loose = work * slip * (0.6 + cell.water) * deep * 1.6
        cell.pack = clamp(cell.pack + firm * (1 - Math.max(0, cell.pack)) - loose, - 1, 1)
        cell.rolled += work > 0 ? delta : 0
        this.changed.add(key)
        this.keep(key, cell)
        return cell
    }

    keep(key, cell)
    {
        this.cells.set(key, cell)
        if(this.cells.size > MOST)
            this.cells.delete(this.cells.keys().next().value)
    }

    /**
     * For the friends: as it is now. Of two that know a cell the one whose tyres worked longer on it is right, so in whatever order the news
     * come, everybody ends with the same ground
     */
    write(view, at, key, rain)
    {
        const cell = this.cells.get(key)
        if(cell)
            this.drain(cell, rain)
        view.setInt8(at, Math.round((cell?.pack ?? 0) * 127))
        view.setUint8(at + 1, Math.round((cell?.water ?? 0) * 255))
        view.setUint16(at + 2, cell ? clamp(Math.round(cell.rolled * 100), 1, 65535) : 0)
    }

    read(view, at, key)
    {
        const rolled = view.getUint16(at + 2) / 100, pack = clamp(view.getInt8(at) / 127, - 1, 1), water = view.getUint8(at + 1) / 255, cell = this.cells.get(key)
        // 0: not known there
        if(!rolled || cell && (rolled < cell.rolled - 0.005 || Math.abs(rolled - cell.rolled) <= 0.005 && pack <= cell.pack))
            return false
        this.keep(key, { pack, water, rolled, time: this.time })
        return true
    }

    // What it does to a tyre: parts of the grip and of the resistance the map gives
    feel(key, rain)
    {
        const cell = this.cells.get(key)
        if(!cell)
            return null
        const { pack, water } = this.drain(cell, rain)
        return { grip: 1 + pack * 0.07 - water * 0.06, resist: 1 - pack * 0.24 + water * 0.1 }
    }
}
