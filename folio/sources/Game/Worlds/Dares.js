import data from '../../data/redrock.json'

const STORAGE_KEY = 'ride-dares', TIME = 45, COINS = 250

/**
 * Three places beside the trail that nobody has to drive, and hardly anybody can: down to the water of a bowl and out again, or up on
 * the high dome and down again. The clock runs from the far point, the winch does not count
 */
export class Dares
{
    constructor(land)
    {
        this.land = land
        this.game = land.game
        this.done = new Set()
        try { this.done = new Set(JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? []) } catch {}
        this.list = data.dares.map(([ name, x, z, y, r, deep, metres ]) =>
        {
            const middle = land.at(x, y - deep, z), i = Math.round(metres / 3), away = Math.hypot(data.points[i][0] - x, data.points[i][1] - z), k = (away - 7.5) / away
            // The board between trail and bowl
            const sx = data.points[i][0] + (x - data.points[i][0]) * (1 - k), sz = data.points[i][1] + (z - data.points[i][1]) * (1 - k)
            land.addBoard(2.6, 1.5, 512, (c, w, h) =>
            {
                c.fillStyle = '#241c2c'
                c.fillRect(0, 0, w, h)
                c.strokeStyle = '#ff6a1c'
                c.lineWidth = 12
                c.strokeRect(6, 6, w - 12, h - 12)
                c.textAlign = 'center'
                c.textBaseline = 'middle'
                c.fillStyle = '#ffffff'
                c.font = '700 108px "Amatic SC", sans-serif'
                c.fillText(name, w / 2, h * 0.32)
                c.fillStyle = '#ff8a3c'
                c.font = '700 66px "Amatic SC", sans-serif'
                c.fillText(deep > 0 ? 'Down to the water and out' : 'Up to the top and down', w / 2, h * 0.7)
            }, { position: [ sx, land.sample(sx, sz) + 1.5, sz ], rotation: [ 0, Math.atan2(data.points[i][0] - sx, data.points[i][1] - sz), 0 ] })
            return { name, x: middle.x, y: middle.y, z: middle.z, r, isUp: deep < 0, reach: Math.max(r, away) + 9, metres, state: 'wait' }
        })
        land.zones = this.list
    }

    get count()
    {
        return this.done.size
    }

    update(delta)
    {
        const { trail } = this.game.world, { run } = trail
        if(run?.map !== 'redrock' || run.state !== 'running')
        {
            for(const dare of this.list)
                dare.state = 'wait'
            return
        }
        const { x, z } = this.game.player.position
        for(const dare of this.list)
        {
            const away = Math.hypot(x - dare.x, z - dare.z)
            if(away > dare.reach + 12)
            {
                dare.state = 'wait'
                continue
            }
            if(dare.state === 'wait' && away < dare.reach + 6)
            {
                dare.state = 'near'
                trail.warn(this.done.has(dare.name) ? `${dare.name}: you did it before` : `Dare: ${dare.name}. No winch!`, 'tip')
            }
            if((dare.state === 'near' || dare.state === 'failed') && away < 4)
            {
                dare.state = 'deep'
                dare.left = TIME
                dare.tows = run.tows
                trail.warn(dare.isUp ? `On top! Down in ${TIME} seconds` : `Now out again: ${TIME} seconds, no winch`, 'gust')
            }
            else if(dare.state === 'deep')
            {
                dare.left -= delta
                if(trail.isTowing || run.tows < dare.tows || trail.winch.isOn || dare.left < 0)
                {
                    dare.state = 'failed'
                    trail.warn(dare.left < 0 ? 'Time is up. Back to the middle to try again' : 'With help it does not count', 'gust')
                }
                else if(away > dare.r + 1)
                    this.win(dare)
            }
        }
    }

    win(dare)
    {
        const { trail, confetti } = this.game.world, isFirst = !this.done.has(dare.name), coins = isFirst ? COINS : 40
        dare.state = 'won'
        this.done.add(dare.name)
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify([ ...this.done ])) } catch {}
        this.game.upgrades.earn(coins)
        trail.warn(`${dare.name} beaten! ${coins} coins · ${this.done.size}/${this.list.length}`, 'good')
        this.game.audio.groups.get('fanfare')?.play()
        this.game.haptics?.play('win')
        confetti?.pop(this.game.player.position.clone())
    }
}
