import { Game } from './Game.js'

const getAge = (time) =>
{
    const minutes = (Date.now() - time) / 60000
    return minutes < 60 ? 'Here a moment ago' : minutes < 1440 ? `Here ${Math.round(minutes / 60)} h ago` : `Here ${Math.round(minutes / 1440)} d ago`
}

/**
 * Friends in the menu: who is here, invite, delete. Playing starts in the panel "Ride together".
 */
export class FriendsTab
{
    constructor()
    {
        this.game = Game.getInstance()
        const { menu, friends, domElement } = this.game
        this.item = menu.items.get('friends')
        const get = (selector) => domElement.querySelector(selector)
        this.element = this.item.contentElement
        this.ui = { list: get('.js-friends-tab'), empty: this.element.querySelector('.empty'), error: get('.js-friends-error'), ride: get('.js-friends-ride'), notify: get('.js-friends-notify'), count: get('.js-friends-count') }

        this.ui.ride.addEventListener('click', () => { this.goRide() })
        this.ui.notify.addEventListener('click', () => { this.ui.notify.blur(); this.run(() => friends.setNotified(!friends.me?.isNotified)) })
        for(const button of domElement.querySelectorAll('[data-friends]'))
            button.addEventListener('click', () => { button.blur(); menu.open('friends') })
        this.item.events.on('open', () => { friends.look(); this.refresh() })
        friends.events.on('change', () => { this.refresh() })
        this.refresh()
    }

    async goRide(friend = null)
    {
        document.activeElement?.blur?.()
        this.game.menu.close()
        const { Party } = await import('./Party/Party.js')
        const party = Party.get()
        party.show()
        party.setTab(friend ? 'friends' : 'ride')
        if(friend)
            party.friendsList.run(() => party.friendsList.call(friend))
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

    getButton(text, action, className = '')
    {
        const element = document.createElement('button')
        element.type = 'button'
        element.textContent = text
        element.className = `button is-small ${className}`
        element.addEventListener('click', () => { element.blur(); action(element) })
        return element
    }

    getRow(name, state, isOnline, buttons)
    {
        const row = document.createElement('li'), letter = document.createElement('i'), text = document.createElement('div'), strong = document.createElement('strong'), span = document.createElement('span')
        letter.textContent = [ ...name ][0]?.toUpperCase() ?? '?'
        strong.textContent = name
        span.textContent = state
        row.classList.toggle('is-online', isOnline)
        text.append(strong, span)
        row.append(letter, text, ...buttons)
        return row
    }

    refresh()
    {
        const { friends } = this.game, { ui } = this
        const online = friends.list.filter(({ isOnline }) => isOnline).length
        ui.count.textContent = friends.asks.length || online || ''
        ui.count.classList.toggle('is-new', friends.asks.length > 0)
        ui.empty.hidden = friends.list.length + friends.asks.length > 0
        ui.notify.hidden = !friends.list.length || !friends.canNotify
        ui.notify.textContent = `Messages: ${friends.me?.isNotified ? 'On' : 'Off'}`

        const key = JSON.stringify([ friends.asks, friends.list.map(({ id, n, isOnline, player, t }) => [ id, n, isOnline, !!player, isOnline ? 0 : getAge(t) ]) ])
        if(key === this.key)
            return
        this.key = key
        ui.list.replaceChildren(
            ...friends.asks.map(({ id, n }) => this.getRow(n, 'Wants to be your friend', true, [
                this.getButton('Accept', () => this.run(() => friends.answer(id, true)), 'is-main'),
                this.getButton('No', () => this.run(() => friends.answer(id, false)))
            ])),
            ...friends.list.map((friend) =>
            {
                const { id, n, isOnline, player, t } = friend
                const remove = this.getButton('Delete', () =>
                {
                    // Two taps: the first may be a slip
                    if(!remove.classList.contains('is-sure'))
                    {
                        remove.classList.add('is-sure')
                        remove.textContent = 'Sure?'
                        setTimeout(() => { remove.classList.remove('is-sure'); remove.textContent = 'Delete' }, 3500)
                        return
                    }
                    this.run(async () =>
                    {
                        await friends.ask('remove', { friend: id })
                        row.classList.add('is-leaving')
                        await new Promise(resolve => setTimeout(resolve, 240))
                        friends.forget(id)
                    })
                })
                remove.setAttribute('aria-label', `Delete ${n} from your friends`)
                const row = this.getRow(n, player ? 'Riding with others' : isOnline ? 'Online' : getAge(t), isOnline, [ this.getButton('Invite', () => { this.goRide(friend) }, 'is-main'), remove ])
                return row
            })
        )
    }
}
