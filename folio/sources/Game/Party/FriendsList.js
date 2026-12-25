import { GAMES } from '../Friends.js'

const getAge = (time) =>
{
    const minutes = (Date.now() - time) / 60000
    return minutes < 60 ? 'Here a moment ago' : minutes < 1440 ? `Here ${Math.round(minutes / 60)} h ago` : `Here ${Math.round(minutes / 1440)} d ago`
}

const button = (text, action, className = '') =>
{
    const element = document.createElement('button')
    element.type = 'button'
    element.textContent = text
    element.className = className
    element.addEventListener('click', () => { element.blur(); action(element) })
    return element
}

/**
 * Friends in the riders panel: requests, who is online, and what to ask them
 */
export class FriendsList
{
    constructor(party)
    {
        this.party = party
        this.friends = party.game.friends
        this.open = null            // Whose choices are shown
        this.called = new Map()
        this.element = document.createElement('div')
        this.element.className = 'friends'
        this.element.innerHTML = '<p class="empty">No friends yet. Join a room, tap Save next to a rider, and invite them any time.</p><ul class="list"></ul><div class="notify"><span></span></div><p class="error" role="alert"></p>'
        const get = (selector) => this.element.querySelector(selector)
        this.ui = { empty: get('.empty'), list: get('.list'), notify: get('.notify'), text: get('.notify span'), error: get('.error') }
        this.ui.notify.append(this.toggle = button('', () => this.run(() => this.friends.setNotified(!this.friends.me?.isNotified))))
        this.friends.events.on('change', () => { this.refresh(); if(party.isOn) party.refreshList() })
    }

    async run(action)
    {
        this.ui.error.textContent = ''
        this.element.classList.add('is-busy')
        try { await action() }
        catch(error) { this.ui.error.textContent = error.name === 'TimeoutError' || error.name === 'TypeError' ? 'No answer. Check the connection and try again.' : error.message }
        this.element.classList.remove('is-busy')
        this.key = null
        this.refresh()
    }

    // Of a rider in the room
    getState(player)
    {
        return this.friends.list.some(friend => friend.player === player) ? 'friend' : this.friends.asked.has(player) ? 'asked' : 'new'
    }

    getSave({ id, name }, state)
    {
        const element = button({ friend: 'Friend', asked: 'Asked', new: 'Save' }[state], () =>
        {
            element.disabled = true
            this.run(() => this.friends.add(id)).then(() => { this.party.listKey = null; if(this.party.isOn) this.party.refreshList() })
        }, 'save')
        element.disabled = state !== 'new'
        element.setAttribute('aria-label', state === 'new' ? `Save ${name} as a friend` : `${name}: ${element.textContent}`)
        return element
    }

    async call(friend, game)
    {
        const { party } = this
        if(!party.isOn)
            await party.join({ isPrivate: true })
        if(!party.isOn)
            throw new Error(party.ui.error.textContent || 'No answer. Try again.')
        const { isSent } = await this.friends.call(friend.id, game)
        this.open = null
        this.called.set(friend.id, Date.now())
        setTimeout(() => { this.key = null; this.refresh() }, 20500)
        if(!friend.isOnline && !isSent)
            throw new Error(`${friend.n} is not here now, and will see it when coming back in the next 10 minutes.`)
    }

    refresh()
    {
        const { friends, party, ui } = this
        // Above the games, in the part of the panel that is shown
        const parent = party.isOn ? party.ui.in : party.ui.out
        if(this.element.parentElement !== parent)
            parent.querySelector('.games').before(this.element)

        const isNotified = !!friends.me?.isNotified
        const isApple = /iPhone|iPad/.test(navigator.userAgent) && !('PushManager' in window)
        ui.notify.hidden = !friends.list.length || !friends.canNotify && !isApple
        ui.text.textContent = isApple ? 'Messages when this page is closed: tap Share, Add to Home Screen, and open it from there.' : isNotified ? 'You get a message when a friend invites you' : 'Get a message when a friend invites you, even with this page closed'
        this.toggle.hidden = isApple
        this.toggle.textContent = isNotified ? 'Turn off' : 'Turn on'

        const key = JSON.stringify([ friends.list.map(({ id, n, isOnline, player, room, t }) => [ id, n, isOnline, player, room, isOnline ? 0 : getAge(t) ]), friends.asks, this.open, party.link?.me?.room, [ ...this.called ] ])
        if(key === this.key)
            return
        this.key = key
        // On the tab: requests, or who is here
        const online = friends.list.filter(({ isOnline }) => isOnline).length, badge = party.element.querySelector('[data-tab=friends] b')
        badge.textContent = friends.asks.length || online || ''
        badge.classList.toggle('is-new', friends.asks.length > 0)
        ui.empty.hidden = friends.list.length + friends.asks.length > 0

        const rows = []
        for(const { id, n } of friends.asks)
        {
            const row = party.getRow(n, 2, 'New request')
            row.append(button('Accept', () => this.run(() => friends.answer(id, true)), 'is-main'), button('No', () => this.run(() => friends.answer(id, false))))
            rows.push(row)
        }
        for(const friend of friends.list)
        {
            const { id, n, isOnline, player, room, t } = friend
            const isHere = party.isOn && party.link.peers.has(player)
            const wasCalled = Date.now() - (this.called.get(id) ?? 0) < 20000
            const row = party.getRow(n, isOnline ? 7 : 6, isHere ? 'In your room' : player ? 'Riding with others' : isOnline ? 'Online' : getAge(t))
            row.classList.toggle('is-away', !isOnline)
            const main = button(wasCalled ? 'Asked' : 'Invite', () => { this.open = this.open === id ? null : id; this.refresh() })
            main.disabled = wasCalled
            main.setAttribute('aria-expanded', String(this.open === id))
            row.append(main)
            rows.push(row)
            if(this.open !== id)
                continue
            const choices = document.createElement('li')
            choices.className = 'choices'
            if(room && !isHere)
                choices.append(button('Go to them', () => this.run(async () => { this.open = null; await party.join({ room }) })))
            for(const [ game, title ] of Object.entries(GAMES))
                choices.append(button(title, () => this.run(() => this.call(friend, game)), 'is-main'))
            const remove = button('Delete', () =>
            {
                if(remove.isSure)
                    return this.run(() => friends.remove(id))
                remove.isSure = true
                remove.textContent = 'Sure?'
                remove.classList.add('is-sure')
            })
            choices.append(remove)
            rows.push(choices)
        }
        ui.list.replaceChildren(...rows)
    }
}
