import { v4 as uuidv4 } from 'uuid'
import { Events } from './Events.js'
import { Game } from './Game.js'

// The original folio talks to a private server that was never published.
// Whispers and lap times are shared by every visitor through /api/studio. Cookies and the
// altar are answered from the visitor's own browser, and so is everything else when the
// site's storage can't be reached.
export class Server
{
    static STORAGE_KEY = 'ride-world'
    static DAY = 24 * 60 * 60 * 1000
    static CATACLYSM_GOAL = 10
    static CATACLYSM_DURATION = 60 * 1000
    static POLL = 20 * 1000

    constructor()
    {
        this.game = Game.getInstance()

        this.connected = false
        this.initData = null
        this.events = new Events()
        document.documentElement.classList.add('is-server-offline')

        this.data = {
            whispers: [],
            scores: [],
            cookiesCount: 0,
            cataclysmCount: 0,
            cataclysmProgress: 0
        }

        try
        {
            const saved = JSON.parse(localStorage.getItem(Server.STORAGE_KEY))
            if(saved)
                for(const key in this.data)
                    if(typeof saved[key] === typeof this.data[key] && Array.isArray(saved[key]) === Array.isArray(this.data[key]))
                        this.data[key] = saved[key]
        }
        catch(error) {}

        this.cataclysmRunning = false
        this.shared = null
    }

    async request(op, body = null)
    {
        const response = await fetch(`/api/studio?op=${op}`, {
            ...(body ? { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Studio': '1' }, body: JSON.stringify(body) } : {}),
            signal: AbortSignal.timeout(6000)
        })
        const data = await response.json()
        if(!response.ok)
        {
            const error = new Error(data.error || '')
            error.isRefused = response.status === 400 || response.status === 429
            throw error
        }
        if(!Array.isArray(data.whispers) || !Array.isArray(data.scores))
            throw new Error('Unexpected answer')
        return data
    }

    // Tell the world what changed since the last answer
    apply(state)
    {
        const previous = this.shared ?? this.data
        this.shared = state
        const ids = (list) => new Set(list.map(whisper => whisper.id))
        const before = ids(previous.whispers), after = ids(state.whispers)
        const removed = previous.whispers.filter(whisper => !after.has(whisper.id))
        const added = state.whispers.filter(whisper => !before.has(whisper.id))
        if(removed.length)
            this.receive({ type: 'whispersDelete', whispers: removed })
        if(added.length)
            this.receive({ type: 'whispersInsert', whispers: added })
        if(JSON.stringify(previous.scores) !== JSON.stringify(state.scores))
            this.receive({ type: 'circuitUpdate', circuitLeaderboard: this.getLeaderboard() })
    }

    setPolling()
    {
        let last = Date.now()
        const poll = async () =>
        {
            if(document.hidden || this.sending || Date.now() - last < Server.POLL - 500)
                return
            last = Date.now()
            try
            {
                const state = await this.request('world')
                if(!this.sending)
                    this.apply(state)
            }
            catch(error) {}
        }
        setInterval(poll, Server.POLL)
        document.addEventListener('visibilitychange', poll)
    }

    // Shared with everyone, or kept here when the storage is away
    async share(op, body, keepLocally)
    {
        if(!this.shared)
            return keepLocally()

        this.sending = true
        try
        {
            this.apply(await this.request(op, body))
        }
        catch(error)
        {
            const message = error.isRefused ? error.message : 'Could not reach the server. Please try again.'
            const element = document.createElement('div')
            element.textContent = message
            this.game.notifications.show(`<div class="top"><div class="title">${element.innerHTML}</div></div>`, 'song', 5, null, 'server')
        }
        this.sending = false
    }

    async start()
    {
        try { this.shared = await this.request('world') } catch(error) {}
        this.setPolling()

        this.connected = true
        document.documentElement.classList.remove('is-server-offline')
        document.documentElement.classList.add('is-server-online')
        this.events.trigger('connected')

        this.receive({
            type: 'init',
            whispers: (this.shared ?? this.data).whispers,
            circuitLeaderboard: this.getLeaderboard(),
            circuitResetTime: 0,
            cookiesCount: this.data.cookiesCount,
            ...this.getCataclysm()
        })
    }

    getLeaderboard()
    {
        return (this.shared ?? this.data).scores.slice(0, 10).map(score => [ score.tag, score.countryCode, score.duration ])
    }

    getCataclysm()
    {
        return {
            cataclysmCount: this.data.cataclysmCount,
            cataclysmProgress: this.cataclysmRunning ? 1 : this.data.cataclysmProgress / Server.CATACLYSM_GOAL,
            cataclysmRunning: this.cataclysmRunning
        }
    }

    receive(data)
    {
        if(this.initData === null)
            this.initData = data

        this.events.trigger('message', [ data ])
    }

    save()
    {
        try
        {
            localStorage.setItem(Server.STORAGE_KEY, JSON.stringify(this.data))
        }
        catch(error) {}
    }

    send(message)
    {
        if(!this.connected)
            return false

        if(message.type === 'whispersInsert')
        {
            const { countryCode, x, y, z } = message
            this.share('whisper', { message: message.message, countryCode, x, y, z }, () =>
            {
                const whisper = { id: uuidv4(), message: message.message, countrycode: countryCode, x, y, z }
                this.data.whispers.push(whisper)

                // New whispers remove old ones
                const removed = this.data.whispers.splice(0, Math.max(0, this.data.whispers.length - 30))
                if(removed.length)
                    this.receive({ type: 'whispersDelete', whispers: removed })
                this.receive({ type: 'whispersInsert', whispers: [ whisper ] })
            })
        }
        else if(message.type === 'circuitInsert')
        {
            const score = { tag: message.tag, countryCode: message.countryCode, duration: Math.round(message.duration) }
            this.share('score', { ...score, ghost: message.ghost }, () =>
            {
                this.data.scores.push(score)
                this.data.scores.sort((a, b) => a.duration - b.duration)
                this.data.scores.length = Math.min(this.data.scores.length, 10)
                this.receive({ type: 'circuitUpdate', circuitLeaderboard: this.getLeaderboard() })
            })
        }
        else if(message.type === 'cookiesInsert')
        {
            this.data.cookiesCount += message.amount
            this.receive({ type: 'cookiesUpdate', cookiesCount: this.data.cookiesCount })
        }
        else if(message.type === 'cataclysmInsert')
        {
            this.data.cataclysmCount++

            if(!this.cataclysmRunning)
            {
                this.data.cataclysmProgress++

                if(this.data.cataclysmProgress >= Server.CATACLYSM_GOAL)
                {
                    this.data.cataclysmProgress = 0
                    this.cataclysmRunning = true
                    setTimeout(() =>
                    {
                        this.cataclysmRunning = false
                        this.receive({ type: 'cataclysmUpdate', ...this.getCataclysm() })
                    }, Server.CATACLYSM_DURATION)
                }
            }
            this.receive({ type: 'cataclysmUpdate', ...this.getCataclysm() })
        }

        this.save()
    }
}
