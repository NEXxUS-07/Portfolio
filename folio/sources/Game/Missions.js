import { Game } from './Game.js'
import missions from '../data/missions.js'
import garage from '../data/garage.js'
import { ramps } from '../data/biomes.js'

const STORAGE_KEY = 'ride-missions'

/**
 * Small goals, one after the other. Each one unlocks a colour in the garage.
 */
export class Missions
{
    constructor()
    {
        this.game = Game.getInstance()
        this.seen = new Set()
        this.lastUpdate = 0
        this.index = Math.min(missions.length, parseInt(localStorage.getItem(STORAGE_KEY)) || 0)

        this.element = this.game.domElement.querySelector('.js-mission')
        this.arrow = this.element.querySelector('.js-mission-arrow')
        this.title = this.element.querySelector('.js-mission-title')
        this.sub = this.element.querySelector('.js-mission-sub')
        this.list = this.game.menu.items.get('garage').contentElement.querySelector('.js-missions')
        this.element.addEventListener('click', () => { this.game.party?.race ? this.game.party.stopRace() : this.game.daily?.run ? this.game.daily.run.press() : this.game.story?.isActive ? this.game.story.press() : this.game.menu.open('garage') })
        this.element.addEventListener('keydown', (event) => { event.preventDefault() })

        this.setEvents()
        this.setList()
        this.show()
        this.game.ticker.events.on('tick', () => { this.update() }, 14)
    }

    get current()
    {
        return missions[this.index] ?? null
    }

    setEvents()
    {
        // Many things already count for the achievements
        const { achievements, stunts } = this.game
        for(const name of [ 'setProgress', 'addProgress' ])
        {
            const original = achievements[name].bind(achievements)
            achievements[name] = (group, value) =>
            {
                const result = original(group, value)
                this.report(group === 'circuitFinish' ? 'race' : group, value)
                return result
            }
        }
        stunts.events.on('land', (points) =>
        {
            this.report('trick', points)
            this.report('points', points)
        })
    }

    static getReward({ reward: [ kind, name ] })
    {
        const [ , title, colour ] = garage[kind].find(item => item[0] === name)
        return { kind, name, title, colour, text: `${title} ${{ bike: 'bike', rider: 'rider', fire: 'fire' }[kind]}` }
    }

    // Mission that unlocks a colour, from 1
    static getNumber(kind, name)
    {
        return missions.findIndex(({ reward }) => reward[0] === kind && reward[1] === name) + 1
    }

    isUnlocked(kind, name)
    {
        const number = Missions.getNumber(kind, name)
        return !number || number <= this.index
    }

    setList()
    {
        this.rows = missions.map((mission, index) =>
        {
            const row = document.createElement('li')
            const reward = Missions.getReward(mission)
            row.innerHTML = /* html */`<span class="number">${index + 1}</span><div><strong></strong><span class="help"></span></div><i class="colour" title=""></i>`
            row.querySelector('strong').textContent = mission.title
            row.querySelector('.help').textContent = mission.help
            row.querySelector('i').style.background = reward.colour
            row.querySelector('i').title = reward.text
            this.list.append(row)
            return row
        })
    }

    show()
    {
        this.seen.clear()
        this.rows.forEach((row, index) =>
        {
            row.classList.toggle('is-done', index < this.index)
            row.classList.toggle('is-current', index === this.index)
        })
        this.element.classList.toggle('is-over', !this.current)
        this.places ??= { ramp: ramps[0], ...Object.fromEntries([ 'projects', 'career', 'landing', 'lab', 'desert', 'city', 'rooftops' ].map(name => [ name, this.game.respawns.getByName(name).position ])) }
        this.target = this.current?.place ? this.places[this.current.place] : null
        if(this.current)
            this.title.textContent = this.current.title
        this.lastText = null
    }

    report(name, value = 1)
    {
        const mission = this.current
        if(!mission || mission.event[0] !== name || this.game.reveal.step !== 2)
            return
        if(mission.event[1] !== undefined && mission.event[1] !== value || mission.goal && value < mission.goal)
            return
        this.seen.add(value)
        if(mission.count && this.seen.size < mission.count)
            return
        this.complete()
    }

    complete()
    {
        const mission = this.current
        const reward = Missions.getReward(mission)
        this.index++
        try { localStorage.setItem(STORAGE_KEY, this.index) } catch(error) {}
        this.show()

        this.game.audio.groups.get('fanfare')?.play()
        this.game.upgrades.earn(100)
        this.game.haptics?.play('win')
        this.game.world.confetti?.pop(this.game.player.position.clone())
        this.game.notifications.show(/* html */`
            <div class="top">
                <div class="title">${mission.title}</div>
                <div class="progress"><div class="check-icon"></div><span class="current">${this.index}</span> / <span>${missions.length}</span></div>
            </div>
            <div class="bottom"><div class="description">New in the garage: ${reward.text}</div><div class="open-icon"></div></div>`,
            'achievement', 4, () => { this.game.studio.open('garage') })
        this.game.garage.update()
    }

    update()
    {
        const now = this.game.ticker.elapsed
        if(this.game.reveal.step !== 2 || now - this.lastUpdate < 0.12)
            return
        this.lastUpdate = now

        const { world, view, terrain, player } = this.game
        const { position } = player
        const race = this.game.party?.race
        const story = race?.text ? race : this.game.daily?.run ? this.game.daily.run : this.game.story?.isActive ? this.game.story : null
        const isBusy = view.chase.isRacing || !!world.arena?.mode || !!world.train?.isTalking
        if(isBusy !== this.wasBusy)
        {
            this.wasBusy = isBusy
            this.element.classList.toggle('is-busy', isBusy)
        }
        this.element.classList.add('is-visible')
        if(story)
        {
            this.element.classList.remove('is-over')
            if(this.title.textContent !== story.title)
                this.title.textContent = story.title
            return this.point(story.target, story.text, true)
        }
        const mission = this.current
        if(!mission)
            return

        // What doesn't announce itself
        if(mission.event[0] === 'career')
        {
            for(const line of world.areas?.career?.lines.items ?? [])
                if(line.isIn && Math.abs(line.origin.x - position.x) < 14)
                    this.report('career', line)
        }
        else if(mission.event[0] === 'desert' && terrain.getBiome(position.x, position.z).desert > 0.6)
            this.report('desert')
        else if(mission.event[0] === 'city' && terrain.getBiome(position.x, position.z).city > 0.6 && position.z < - 45)
            this.report('city')
        else if(mission.event[0] === 'race' && world.arena?.mode?.name === 'race' && world.arena.mode.state === 'done')
            this.report('race')
        if(mission !== this.current || isBusy)
            return

        this.point(this.target, mission.help, false, mission.count ? `${this.seen.size} of ${mission.count} · ` : '')
    }

    // The arrow and the second line
    point(target, help, isBoth = false, before = '')
    {
        const { view, plane } = this.game
        const position = plane?.isActive ? plane.position : this.game.player.position
        let text = help
        if(target)
        {
            const x = target.x - position.x, z = target.z - position.z
            const distance = Math.hypot(x, z)
            const isFar = distance > 14
            this.arrow.classList.toggle('is-hidden', !isFar)
            if(isFar)
            {
                // Up on the screen is away from the camera
                const theta = plane?.isActive ? plane.cameraYaw - Math.PI / 2 : view.chase.theta ?? view.spherical.theta
                this.arrow.style.transform = `rotate(${Math.atan2(x, - z) + theta}rad)`
                text = isBoth ? `${help} · ${Math.round(distance)} m` : `${Math.round(distance)} m`
            }
        }
        else
            this.arrow.classList.add('is-hidden')
        text = before + text
        if(text !== this.lastText)
            this.sub.textContent = this.lastText = text
    }
}
