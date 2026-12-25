import { Game } from './Game.js'
import { getChallenge, getDay } from './Daily/challenges.js'

const STORAGE_KEY = 'ride-daily'

/**
 * A short challenge every day, the same for everyone. Here is only what has to be there from the start:
 * the days in a row, the buttons and the hint. The rest loads when somebody opens it.
 */
export class Daily
{
    constructor()
    {
        this.game = Game.getInstance()
        this.run = null         // While it is ridden, for the box of the missions
        this.time = 0
        this.saved = { last: 0, streak: 0, best: null }
        try { Object.assign(this.saved, JSON.parse(localStorage.getItem(STORAGE_KEY))) } catch(error) {}

        for(const button of this.game.domElement.querySelectorAll('[data-daily]'))
            button.addEventListener('click', () => { button.blur(); this.open() })
        this.game.ticker.events.on('tick', () => { this.update() }, 14)
    }

    get isDone()
    {
        return this.saved.last === getDay()
    }

    // Days in a row. A missed day starts again
    get streak()
    {
        return this.saved.last >= getDay() - 1 ? this.saved.streak : 0
    }

    // True for the best one of the day
    keep(day, score, isTime)
    {
        const { saved } = this
        if(saved.last !== day)
        {
            saved.streak = saved.last === day - 1 ? saved.streak + 1 : 1
            saved.best = null
            saved.last = day
        }
        const isBest = saved.best === null || (isTime ? score < saved.best : score > saved.best)
        if(isBest)
            saved.best = score
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(saved)) } catch(error) {}
        return isBest
    }

    async open()
    {
        this.game.menu.close()
        this.game.modals.close()
        this.isHinted = true
        const { DailyPanel } = await import('./Daily/DailyPanel.js')
        this.panel ??= new DailyPanel(this)
        this.panel.show()
    }

    // Once per visit, when the visitor has found the way around
    update()
    {
        const { game } = this
        if(this.isHinted || game.reveal.step !== 2)
            return
        const isFree = game.worlds.canMove && !game.worlds.current && game.inputs.filters.has('wandering') && !game.party?.isOn && !game.story?.isActive && !game.plane.isActive && !game.guide.isActive
        if(!isFree || (this.time += game.ticker.delta) < 50)
            return
        this.isHinted = true
        if(this.isDone)
            return
        const { title } = getChallenge()
        const text = this.streak ? `${this.streak} ${this.streak > 1 ? 'days' : 'day'} in a row: keep it going` : 'One minute, one list for everybody'
        game.notifications.show(`<div class="top"><div class="title">Today: ${title}</div></div><div class="bottom"><div class="description">${text}</div><div class="open-icon"></div></div>`, 'achievement', 6, () => { this.open() }, 'daily')
    }
}
