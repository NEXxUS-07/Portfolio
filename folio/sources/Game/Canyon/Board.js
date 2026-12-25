import { Events } from '../Events.js'

const NAME_KEY = 'ride-party', ID_KEY = 'ride-id', SENT_KEY = 'ride-canyon-sent'       // Same name as with other riders

const read = (key) => { try { return localStorage.getItem(key) } catch(error) { return null } }
const write = (key, value) => { try { localStorage.setItem(key, value) } catch(error) {} }

/**
 * The lists: everyone, and friends
 */
export class Board
{
    constructor(run)
    {
        this.run = run
        this.events = new Events()
        this.scores = []
        this.friends = null
        this.count = 0
        this.rank = null
        this.error = ''
        this.sent = parseInt(read(SENT_KEY)) || 0
    }

    get name()
    {
        return (read(NAME_KEY) ?? '').trim()
    }

    get id()
    {
        let id = read(ID_KEY)
        if(!id)
            write(ID_KEY, id = crypto.randomUUID())
        return id
    }

    // The best one has not been sent
    get isWaiting()
    {
        return this.run.saved.best > this.sent
    }

    // The next one to beat, from the best of the list down
    getNext(score)
    {
        const list = [ ...this.scores, ...this.friends ?? [] ].filter(item => !item.isMe && item.score > score)
        return list.length ? list.reduce((a, b) => b.score < a.score ? b : a) : null
    }

    async ask(body = {})
    {
        const { me } = this.run.game.friends
        const asked = this.asked = {}
        try
        {
            const response = await fetch('/api/canyon', {
                method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Studio': '1' }, signal: AbortSignal.timeout(9000),
                body: JSON.stringify({ id: this.id, friend: me ? { id: me.id, key: me.key } : undefined, ...body })
            })
            const data = await response.json().catch(() => ({}))
            if(!response.ok)
                throw new Error(data.error || 'No answer. Try again soon.')
            this.error = ''
            if(asked === this.asked || body.score)
                Object.assign(this, { scores: data.scores ?? [], count: data.count ?? 0, rank: data.rank, friends: data.friends })
            this.isLoaded = true
            return true
        }
        catch(error)
        {
            this.error = error.name === 'Error' ? error.message : 'The list is not answering. Your best is kept here.'
            return false
        }
        finally { this.events.trigger('change') }
    }

    load()
    {
        return this.isWaiting && this.name ? this.send() : this.ask()
    }

    async send(name = this.name)
    {
        const { best, bestMetres, metres } = this.run.saved
        const isSent = await this.ask({ score: best, metres: bestMetres ?? metres, name })
        if(isSent)
        {
            this.sent = best
            write(SENT_KEY, best)
            write(NAME_KEY, name)
            this.events.trigger('change')
        }
        return isSent
    }

    // After each run. Only a better one goes out
    finish({ isBest })
    {
        if(isBest && this.name)
            this.send()
    }
}
