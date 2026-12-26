import { Game } from './Game.js'
import { getName } from './Party/names.js'

const icon = (path) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`
const ONE = icon('<circle cx="12" cy="8" r="4"/><path d="M4.500 20.500c.6-4 3.700-6 7.500-6s6.900 2 7.500 6"/>'), MORE = icon('<circle cx="8.500" cy="8.500" r="3.500"/><path d="M2 20c.4-3.600 3-5.500 6.500-5.500S14.600 16.400 15 20M15.500 5.300a3.500 3.500 0 0 1 0 6.400M18 14.900c2.300.7 3.700 2.500 4 5.100"/>')

/**
 * All games. "solo" and "team" say how each one starts: in a "map" of the off-road game, by the same name in Party.play(), in a small
 * "world", or with a "press" on the button of the menu that is there already. "code" is what an invitation calls it, see Friends.js
 */
export const GAMES = [
    { name: 'peak', title: 'NEXX Peak', text: '2 km up to the snow', image: 'ui/map/intro-peak.webp', map: 'peak', most: 8 },
    { name: 'redrock', title: 'Red Rock', text: '9 km of slickrock', image: 'ui/map/intro-redrock.webp', map: 'redrock', most: 8 },
    { name: 'amazon', title: 'Amazon', text: 'Mud, rivers and snakes', image: 'ui/map/intro-amazon.webp', map: 'amazon', most: 8 },
    { name: 'safari', title: 'Safari', text: '7 km with elephants', image: 'ui/map/intro-safari.webp', map: 'safari', most: 8 },
    { name: 'moto', title: 'Motocross', text: 'Six tracks, one cup', image: 'ui/cards/moto.webp', most: 8 },
    { name: 'crown', title: 'Crown Chase', text: 'Take it and ride away', image: 'ui/cards/crown.webp', most: 8 },
    { name: 'drag', title: 'Midnight drag', text: 'One button, 360 metres', image: 'ui/cards/drag.webp', most: 8 },
    { name: 'race', title: 'Canyon race', text: 'First around the fire canyon', image: 'ui/cards/worlds.webp', most: 8, isTeamOnly: true },
    { name: 'canyon', title: 'Endless Canyon', text: 'One crash ends it', image: 'ui/cards/canyon.webp', isSoloOnly: true, world: 'canyon' },
    { name: 'story', title: 'Story mode', text: 'Five chapters, one boss', image: 'ui/cards/story.webp', isSoloOnly: true, press: '[data-story]' },
    { name: 'daily', title: 'Daily challenge', text: 'A new one each day', image: 'ui/cards/daily.webp', isSoloOnly: true, press: '[data-daily]' },
    { name: 'worlds', title: 'Project worlds', text: 'Play what I built', image: 'ui/cards/friends.webp', isSoloOnly: true, press: '[data-doors]' },
    { name: 'plane', title: 'Fly', text: 'See it all from above', image: 'ui/cards/plane.webp', isSoloOnly: true, press: '[data-plane]' }
]
const FILTERS = { team: [ MORE, 'With friends' ], solo: [ ONE, 'Solo' ] }

/**
 * Every game in one panel with two sides, with friends and alone: a tap on a picture is all. Alone it starts at once. With friends a room comes first: make one, type its number or scan its code, ask
 * friends, and start when somebody is there
 */
export class GamesPanel
{
    static show(name = null, isTogether = false)
    {
        (GamesPanel.instance ??= new GamesPanel()).show(name, isTogether)
    }

    constructor()
    {
        this.game = Game.getInstance()
        this.game.gamesPanel = this
        this.invited = new Map()
        const element = this.element = document.createElement('div')
        element.className = 'wall-panel games-panel'
        element.innerHTML = /* html */`
            <div class="sheet" role="dialog" aria-label="All games">
                <button class="close" data-do="close" aria-label="Close">${icon('<path d="M5 5l14 14M19 5L5 19"/>')}</button>
                <section class="all">
                    <header><h2>Games</h2><nav role="group" aria-label="How to play">${Object.entries(FILTERS).map(([ name, [ sign, title ] ]) => `<button data-filter="${name}">${sign}${title}</button>`).join('')}</nav></header>
                    <ul>${GAMES.map((item, i) => `<li data-kind="${item.isTeamOnly ? 'team' : item.isSoloOnly ? 'solo' : 'both'}" style="--n:${i}"><button data-game="${item.name}"><img src="${item.image}" alt="" loading="lazy" draggable="false"><strong>${item.title}</strong><span>${item.text}</span></button></li>`).join('')}</ul>
                </section>
                <section class="room">
                    <header><button class="back" data-do="back" aria-label="All games">${icon('<path d="M15 4l-8 8 8 8"/>')}</button><h2></h2></header>
                    <div class="enter">
                        <form><label>Your name<input name="name" maxlength="14" autocomplete="nickname" autocapitalize="words" required></label><button class="is-main" type="submit">Make a room</button></form>
                        <form class="by-number"><label>Or join one<input name="room" inputmode="numeric" pattern="[1-9][0-9]{4}" maxlength="5" placeholder="Room number" required></label><button type="submit">Join</button><button type="button" data-do="scan">Scan</button></form>
                    </div>
                    <div class="here"><canvas class="qr" role="img" aria-label="QR code to join this room"></canvas><div><small>Room</small><b class="number"></b><button data-do="share">Share the link</button><button data-do="leave">Leave</button></div></div>
                    <ul class="people"></ul>
                    <p class="error" role="alert"></p>
                    <button class="go is-main" data-do="start"></button>
                </section>
            </div>`
        this.game.domElement.append(element)
        const find = (name) => element.querySelector(name)
        this.ui = { list: find('.all ul'), title: find('.room h2'), make: find('.enter form'), join: find('.by-number'), qr: find('.qr'), number: find('.number'), people: find('.people'), error: find('.error'), go: find('.go'), share: find('[data-do="share"]') }
        // Taps and keys stay in here
        for(const type of [ 'pointerdown', 'touchstart', 'wheel', 'keydown', 'keyup' ])
            element.addEventListener(type, (event) => { event.stopPropagation(); event.type === 'keydown' && event.code === 'Escape' && this.hide() }, { passive: true })
        element.addEventListener('click', ({ target }) =>
        {
            if(target === element)
                return this.hide()
            const button = target.closest('button')
            if(!button || button.form && button.type === 'submit')
                return
            this.game.audio.groups.get('click')?.play()
            const { filter, game, call, do: act } = button.dataset
            filter ? this.setFilter(filter) : game ? this.element.dataset.filter === 'team' ? this.openRoom(game) : this.play(game) : call ? this.call(call) : this[act]?.()
        })
        this.ui.make.addEventListener('submit', (event) => { event.preventDefault(); this.enter() })
        this.ui.join.addEventListener('submit', (event) => { event.preventDefault(); this.enter(this.ui.join.elements.room.value) })
        this.game.friends.events.on('change', () => { this.fill() })
        this.setFilter('team')
    }

    get isOpen()
    {
        return this.element.classList.contains('is-open')
    }

    getItem(name)
    {
        return GAMES.find(item => item.name === name)
    }

    show(name = null, isTogether = false)
    {
        this.picked = null
        this.element.dataset.step = 'all'
        this.element.classList.add('is-open')
        this.game.isPanelOpen = this.game.worlds.isCovered = true
        clearInterval(this.clock)
        this.clock = setInterval(() => { this.fill() }, 1000)
        // Opened for one game: on the side where it is
        if(this.getItem(name)?.isSoloOnly)
            this.setFilter('solo')
        if(name && isTogether)
            this.openRoom(name)
        else if(name)
            this.ui.list.querySelector(`[data-game="${name}"]`)?.focus()
    }

    hide()
    {
        clearInterval(this.clock)
        this.element.classList.remove('is-open')
        this.game.isPanelOpen = this.game.worlds.isCovered = false
        document.activeElement?.blur()
    }

    close()
    {
        this.hide()
    }

    back()
    {
        this.picked = null
        this.element.dataset.step = 'all'
    }

    setFilter(name)
    {
        this.element.dataset.filter = name
        for(const button of this.element.querySelectorAll('[data-filter]'))
            button.setAttribute('aria-pressed', String(button.dataset.filter === name))
    }

    /**
     * Alone
     */
    async play(name)
    {
        const item = this.getItem(name)
        this.hide()
        if(item.map)
            return (await import('./World/OffroadPanel.js')).OffroadPanel.show(item.map, false)
        if(item.press)
            return document.querySelector(`.js-menu ${item.press}`)?.click()
        if(!this.game.worlds.canMove)
            return this.refuse()
        if(item.world)
            return this.game.worlds.enter(item.world)
        // Not to the room: who is in it was not meant
        const party = (await import('./Party/Party.js')).Party.get()
        party.enterGame(name, false) || this.refuse()
    }

    refuse()
    {
        this.game.notifications.show('<div class="top"><div class="title">One moment</div></div><div class="bottom"><div class="description">Finish this ride first, then pick the next game</div></div>', '', 3, null, 'games')
    }

    /**
     * With friends
     */
    async openRoom(name)
    {
        const item = this.getItem(name)
        // The off-road game has a waiting room of its own, with the garage behind it
        if(item.map)
        {
            this.hide()
            return (await import('./World/OffroadPanel.js')).OffroadPanel.show(item.map, true)
        }
        this.picked = item
        this.party = (await import('./Party/Party.js')).Party.get()
        this.element.dataset.step = 'room'
        this.ui.title.textContent = item.title
        this.ui.error.textContent = ''
        this.ui.make.elements.name.value = this.party.name || getName()
        this.game.friends.look()
        this.fill()
        // Known already: straight into a room
        if(this.party.name && !this.party.isOn)
            await this.enter()
    }

    async enter(room = '')
    {
        const { party } = this
        party.ui.name.value = this.ui.make.elements.name.value
        this.element.classList.add('is-busy')
        await party.join(room ? { room } : { isPrivate: true })
        this.element.classList.remove('is-busy')
        this.ui.error.textContent = party.isOn ? '' : party.ui.error.textContent
        this.fill()
    }

    async scan()
    {
        const { scanRoom } = await import('./Party/Scan.js'), room = await scanRoom()
        if(room)
            await this.enter(room)
    }

    leave()
    {
        this.party.leave()
        this.fill()
    }

    async share()
    {
        await this.party.share(this.code)
        this.ui.share.textContent = 'Link copied'
        setTimeout(() => { this.ui.share.textContent = 'Share the link' }, 1600)
    }

    // What the link and the call of a friend say. The race through the canyon begins inside the room
    get code()
    {
        return this.picked && this.picked.name !== 'race' ? this.picked.name : ''
    }

    async call(id)
    {
        this.invited.set(id, performance.now())
        this.fill()
        try { await this.game.friends.call(id, this.code) }
        catch(error)
        {
            this.invited.delete(id)
            this.ui.error.textContent = error.message
        }
        this.fill()
    }

    start()
    {
        const { party, picked } = this
        if(!party?.link.peers.size)
            return
        if(!this.game.worlds.canMove)
            return this.refuse()
        this.hide()
        picked.name === 'race' ? party.callRace() : party.play(picked.name)
    }

    fill()
    {
        const { party, picked, ui } = this
        if(!this.isOpen || !picked || !party)
            return
        const { isOn } = party
        this.element.classList.toggle('is-in-room', isOn)
        const others = isOn ? [ ...party.link.peers.values() ] : []
        const friends = isOn ? this.game.friends.list.filter(({ player }) => !others.some(({ id }) => id === player)).slice(0, 6) : []
        ui.go.hidden = !isOn
        ui.go.disabled = !others.length
        ui.go.textContent = others.length ? `Start with ${others.length === 1 ? others[0].name : `${others.length} friends`}` : 'Waiting for a friend…'
        if(!isOn)
            return ui.people.replaceChildren()
        const { room } = party.link.me, key = `${room} ${this.code}`
        if(this.drawn !== key)
        {
            this.drawn = key
            ui.number.textContent = room
            party.drawCode(room, ui.qr, this.code)
        }
        // Built from nodes, not from text: names come from other players
        const rows = [ ...others.map(({ name, isOpen }) => ({ name, text: isOpen ? 'In the room' : 'Connecting…', isHere: true })), ...friends.map(({ id, n, isOnline }) => ({ id, name: n, text: isOnline ? 'Online' : 'Offline', isOnline })) ]
        const now = performance.now(), state = JSON.stringify([ rows, [ ...this.invited ].filter(([ , time ]) => now - time < 20000).map(([ id ]) => id) ])
        if(state === this.state)
            return
        this.state = state
        ui.people.replaceChildren(...rows.map(({ id, name, text, isHere, isOnline }) =>
        {
            const row = document.createElement('li'), dot = document.createElement('i'), title = document.createElement('strong'), sub = document.createElement('span')
            row.classList.toggle('is-here', !!(isHere || isOnline))
            title.textContent = name
            sub.textContent = text
            row.append(dot, title, sub)
            if(id)
            {
                const button = document.createElement('button'), isAsked = now - (this.invited.get(id) ?? - Infinity) < 20000
                button.textContent = isAsked ? 'Asked' : 'Invite'
                button.disabled = isAsked
                button.dataset.call = id
                row.append(button)
            }
            return row
        }))
    }
}
