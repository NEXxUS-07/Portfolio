import { Game } from './Game.js'

const KEY = 'ride-resume', FRESH = 60000

/**
 * When the graphics give up the page is opened again, see Rescue.js. A drive alone goes on at the same place then. With friends the
 * way back is asked by Party.js
 */
export class Resume
{
    constructor()
    {
        this.game = Game.getInstance()
        let last = null
        try { last = JSON.parse(sessionStorage.getItem(KEY)); sessionStorage.removeItem(KEY) } catch(error) {}
        if(!last || Date.now() - last.date > FRESH)
            return
        const { ticker } = this.game
        const tick = () =>
        {
            const { reveal, worlds, world } = this.game
            if(reveal?.step !== 2 || !worlds?.canMove || !world.trail)
                return
            ticker.events.off('tick', tick)
            world.trail.run || world.trail.start(last.drive)
        }
        ticker.events.on('tick', tick, 14)
    }

    // Just before the page is opened again
    static keep()
    {
        const game = Game.getInstance(), { trail } = game.world ?? {}, run = trail?.run
        if(!run || run.isTogether)
            return
        const { map, stage, mode, isNight, seed } = run, { car } = trail.records.choice
        const drive = { map, stage, mode, isNight, seed, car, time: Math.round(run.time), fuel: Math.max(0.25, trail.fuel), at: run.state === 'running' ? Math.round(Math.max(run.keep, trail.metres)) : null }
        try { sessionStorage.setItem(KEY, JSON.stringify({ date: Date.now(), drive })) } catch(error) {}
        trail.travel.show({ map, stage, car })
    }
}
