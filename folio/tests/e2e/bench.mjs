/**
 * A long drive, as fast as this computer calculates it: npm run bench -- redrock 10   ("redrock" for ten minutes of the game).
 * It says what one image costs the processor, on average and in the slowest hundredth, and whether memory grows. The graphics chip and the
 * heat of a real phone can't be measured this way: open the game there with #dashboard. BUILD=folder compares with another build
 */
import { open } from './kit.mjs'

const [ map = 'redrock', minutes = 5, device = 'phone' ] = process.argv.slice(2)
const kit = await open({ isPhone: device === 'phone', width: 960, height: 540 })
await kit.trail(map, { stage: 4 })
const result = await kit.run(async (minutes) =>
{
    const { trail } = game.world, vehicle = game.physicalVehicle, times = [], heap = [], stepTimes = [], errands = game.worlds.getLand(trail.map.name)?.errands
    test.hold()
    errands && Object.assign(errands, { isOpen: true, job: null, words: null })
    trail.hazards.update = () => {}
    const { steps } = game.ticker, run = steps.run.bind(steps), real = performance.now.bind(performance)
    let stepTime = 0
    steps.run = () => { const start = real(); run(); stepTime = real() - start }
    let last = trail.metres, still = 0, driven = 0
    for(let i = 0; i < minutes * 3600; i++)
    {
        const { position: p } = vehicle, aim = trail.getPlace(trail.metres + 5.5), wanted = Math.atan2(- (aim.z - p.z), aim.x - p.x), now = Math.atan2(- vehicle.forward.z, vehicle.forward.x), off = Math.atan2(Math.sin(wanted - now), Math.cos(wanted - now))
        test.pads = { go: trail.box.waits ? - 1 : vehicle.forwardSpeed > 4.5 ? 0.2 : 1, steer: Math.max(- 1, Math.min(1, off * 2.2)) }
        test.time += 1000 / 60
        const start = real()
        game.ticker.update(test.time)
        times.push(real() - start)
        stepTimes.push(stepTime)
        if(i % 60)
            continue
        Object.assign(trail, { damage: 0, fuel: 1 })
        const gone = trail.metres - last
        driven += Math.max(0, Math.min(40, gone))
        still = gone > 1 ? 0 : still + 1
        last = trail.metres
        // Stuck, or at the end: further on, or from the start again
        if(still > 5 || trail.metres > trail.length - 60)
        {
            const to = trail.metres > trail.length - 90 ? 20 : trail.metres + 25
            Object.assign(trail, { index: Math.floor(to / 3), metres: to })
            Object.assign(trail.run, { keep: to, lost: - 6 })
            trail.put(trail.getPlace(to))
            last = to
            still = 0
        }
        if(i % 1800 === 0)
        {
            gc()
            heap.push(Math.round(performance.memory.usedJSHeapSize / 1048576))
        }
        await new Promise(resolve => setTimeout(resolve, 0))
    }
    const get = (list) => { const sorted = [ ...list ].sort((a, b) => b - a), slow = sorted.slice(0, Math.ceil(list.length / 100)), sum = (list) => list.reduce((a, b) => a + b, 0); return { mean: + (sum(list) / list.length).toFixed(2), slow: + (sum(slow) / slow.length).toFixed(2) } }
    return { metres: Math.round(driven), image: get(times.slice(300)), steps: get(stepTimes.slice(300)), heap, errors: game.core?.errors.list.length ?? null, isFine: test.isFine() }
}, Number(minutes))
await kit.browser.close()
console.log(`${map} ${device}, ${minutes} min, ${result.metres} m: one image ${result.image.mean} ms (slowest 1 %: ${result.image.slow}), of it steps ${result.steps.mean} ms (${result.steps.slow}). Memory ${result.heap.join(' ')} MB. Errors ${result.errors}, problems ${kit.problems.length} ${kit.problems.slice(0, 3).join(' | ')}`)
