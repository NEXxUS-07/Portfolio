const MOST = 60

/**
 * Everything that goes wrong comes here: kept with its kind, how often and when, for the F3 page. Nothing is hidden, the first of each is
 * written to the console. What can be repaired is repaired by whoever noticed it, a limited number of times
 */
export class Errors
{
    constructor()
    {
        this.items = new Map()
        this.count = 0
        addEventListener('error', (event) =>
        {
            if(event.message)
                this.add('script', event.error ?? event.message, `${(event.filename ?? '').split('/').pop()}:${event.lineno}`, true)
            else if(event.target?.src || event.target?.href)
                this.add('asset', event.target.src || event.target.href)
        }, true)
        addEventListener('unhandledrejection', ({ reason }) => { this.add('promise', reason, '', true) })
    }

    // "isShown": the browser writes it to the console itself
    add(kind, error, place = '', isShown = false)
    {
        const text = String(error?.message ?? error ?? 'unknown').slice(0, 300), key = `${kind} ${text}`, now = Date.now()
        this.count++
        const item = this.items.get(key)
        if(item)
        {
            item.count++
            item.last = now
            return item
        }
        const made = { kind, text, place: place || String(error?.stack ?? '').split('\n')[1]?.trim().slice(0, 160) || '', count: 1, first: now, last: now }
        this.items.set(key, made)
        if(this.items.size > MOST)
            this.items.delete(this.items.keys().next().value)
        isShown || console.warn('[core]', kind, error)
        return made
    }

    get list()
    {
        return [ ...this.items.values() ].sort((a, b) => b.last - a.last)
    }
}
