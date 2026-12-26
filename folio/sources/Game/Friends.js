import { Events } from './Events.js'
import { Game } from './Game.js'

const KEY = 'ride-friends', NAME_KEY = 'ride-party'
const PAUSE = 2, QUIET = 5        // Seconds between two looks, and when nobody touched the page for three minutes
export const GAMES = { '': 'Just ride', moto: 'Motocross', crown: 'Crown Chase', drag: 'Drag race', trail: 'Off-road', 'trail-peak': 'NEXX Peak off-road', 'trail-amazon': 'Amazon off-road', 'trail-safari': 'Safari off-road', 'trail-redrock': 'Red Rock off-road' }

const post = async (op, body) =>
{
    const response = await fetch(`/api/friends?op=${op}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Studio': '1' }, body: JSON.stringify(body), signal: AbortSignal.timeout(9000) })
    const data = await response.json().catch(() => ({}))
    if(!response.ok)
        throw Object.assign(new Error(data.error ?? 'No answer. Try again.'), { status: response.status })
    return data
}

/**
 * Riders saved by both sides. They can ask each other to come, also when the page is closed.
 */
export class Friends
{
    constructor()
    {
        this.game = Game.getInstance()
        this.events = new Events()
        this.list = []
        this.asks = []
        this.asked = new Set()      // Riders of this room who got a request
        this.shown = new Set()
        this.me = null
        try
        {
            const me = JSON.parse(localStorage.getItem(KEY))
            if(typeof me?.id === 'string' && typeof me.key === 'string')
                this.me = me
        }
        catch(error) {}

        document.addEventListener('visibilitychange', () => { if(!document.hidden) this.look() })
        navigator.serviceWorker?.addEventListener('message', ({ data }) => { if(data?.type === 'friends') this.look() })
        this.touched = performance.now()
        for(const type of [ 'pointerdown', 'keydown' ])
            addEventListener(type, () => { this.touched = performance.now() }, { capture: true, passive: true })
        this.plan(2)
        if(this.me?.isNotified)
            this.subscribe().catch(() => {})
    }

    save()
    {
        try
        {
            if(this.me)
                localStorage.setItem(KEY, JSON.stringify(this.me))
            else
                localStorage.removeItem(KEY)
        }
        catch(error) {}
    }

    get name()
    {
        try { return localStorage.getItem(NAME_KEY) ?? '' } catch(error) { return '' }
    }

    // Before joining a room, so that others can save this rider
    async start(name)
    {
        if(!this.me)
        {
            try
            {
                const { id, key } = await post('start', { name })
                this.me = { id, key }
                this.save()
            }
            catch(error) { return null }
        }
        this.plan(PAUSE)
        return { id: this.me.id, key: this.me.key }
    }

    async ask(op, body = {})
    {
        if(!this.me)
            throw new Error('Join a room first.')
        const { id, key } = this.me
        try { return await post(op, { id, key, ...body }) }
        catch(error)
        {
            // Not used for half a year
            if(error.status === 410)
            {
                this.me = null
                this.list = []
                this.asks = []
                this.save()
                this.events.trigger('change')
            }
            throw error
        }
    }

    plan(seconds = performance.now() - this.touched < 180000 ? PAUSE : QUIET)
    {
        clearTimeout(this.timer)
        if(this.me)
            this.timer = setTimeout(() => { this.look() }, seconds * 1000)
    }

    async look()
    {
        if(!this.me || document.hidden)
            return
        if(this.isLooking)
            return this.plan(1)
        this.isLooking = true
        try
        {
            const { friends, asks, calls, now } = await this.ask('look', { name: this.name })
            const before = this.hasLooked ? new Set(this.list.map(({ id }) => id)) : null
            this.list = friends.map(friend => ({ ...friend, isOnline: now - friend.t < 45000 })).sort((a, b) => b.isOnline - a.isOnline || b.t - a.t)
            this.asks = asks
            this.hasLooked = true
            const isNew = before && this.list.find(({ id }) => !before.has(id))
            if(isNew && this.game.party)
                this.game.party.tell(`${isNew.n} is your friend now`, 'Invite each other any time')
            this.events.trigger('change')
            this.show(calls)
        }
        // One lost answer must not end it: an invitation would never come
        catch(error) { this.isLooking = false; return this.plan(QUIET) }
        this.isLooking = false
        if(this.list.length || this.asks.length || this.game.party?.isOn)
            this.plan()
    }

    // Cards in the middle of the screen, not in the middle of something else
    async show(calls)
    {
        const { worlds, reveal, tour, story } = this.game
        const isFree = () => reveal.step === 2 && worlds.canMove && !this.game.party?.race && !story?.isActive && !tour?.isActive
        const call = calls.sort((a, b) => b.t - a.t).find(({ id, t }) => !this.shown.has(id + t))
        const ask = this.asks.find(({ id }) => !this.shown.has(id))
        if(!call && !ask || !isFree())
            return
        const party = await (await import('./Party/Party.js')).Party.get()
        if(!isFree() || party.element.querySelector('.invite'))
            return
        if(call)
        {
            this.shown.add(call.id + call.t)
            this.ask('heard', { friend: call.id }).catch(() => {})
            // Already there
            if(party.link.me?.room === call.r && !call.g)
                return
            party.invite(call.g ? `${call.n} wants to play ${GAMES[call.g] ?? 'a game'}` : `${call.n} wants to ride with you`, call.g ? 'Play!' : 'Join', () => { party.come(call.r, call.g) }, 25)
        }
        else
        {
            this.shown.add(ask.id)
            party.invite(`${ask.n} wants to be your friend`, 'Accept', () => { this.answer(ask.id, true).catch(() => {}) }, 15)
        }
    }

    async add(player)
    {
        const { result } = await this.ask('add', { player, me: this.game.party.link.me?.id })
        this.asked.add(player)
        this.poke()
        this.look()
        return result
    }

    async answer(friend, accept)
    {
        await this.ask('answer', { friend, accept })
        this.asks = this.asks.filter(({ id }) => id !== friend)
        await this.look()
        this.poke()
        this.events.trigger('change')
    }

    // Who rides in the same room looks at once, without waiting for the next turn
    poke()
    {
        const { party } = this.game
        party?.isOn && party.link.say({ e: 'friend' })
    }

    async remove(friend)
    {
        await this.ask('remove', { friend })
        this.poke()
        this.forget(friend)
    }

    forget(friend)
    {
        this.list = this.list.filter(({ id }) => id !== friend)
        this.events.trigger('change')
    }

    call(friend, game)
    {
        return this.ask('call', { friend, game, me: this.game.party.link.me?.id })
    }

    /**
     * Messages while the page is closed
     */
    get canNotify()
    {
        return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && Notification.permission !== 'denied'
    }

    async subscribe()
    {
        const registration = await navigator.serviceWorker.register('/sw.js')
        await navigator.serviceWorker.ready
        let subscription = await registration.pushManager.getSubscription()
        if(!subscription)
        {
            const { key } = await (await fetch('/api/friends?op=key', { signal: AbortSignal.timeout(9000) })).json()
            const bytes = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), character => character.charCodeAt(0))
            subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes })
        }
        const { id, key } = this.me
        await (await caches.open('ride-friends')).put('/ride-friends-me', new Response(JSON.stringify({ id, key })))
        await this.ask('push', { endpoint: subscription.endpoint })
    }

    async setNotified(isNotified)
    {
        if(isNotified)
        {
            if(await Notification.requestPermission() !== 'granted')
                throw new Error('Allow notifications for this page in your browser first.')
            try { await this.subscribe() }
            catch(error) { throw new Error(error.status ? error.message : 'This browser cannot get messages right now.') }
        }
        else
        {
            await this.ask('push', { endpoint: '' })
            await (await (await navigator.serviceWorker.getRegistration('/sw.js'))?.pushManager.getSubscription())?.unsubscribe()
            await caches.delete('ride-friends')
        }
        this.me.isNotified = isNotified
        this.save()
        this.events.trigger('change')
    }
}
