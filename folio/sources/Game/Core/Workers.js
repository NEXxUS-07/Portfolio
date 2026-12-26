const LONGEST = 20000               // Milliseconds one piece of work may take
const REST = 20000                  // Without work its memory is given back

/**
 * One worker for the ground of the maps. It starts with the first map and ends when there is nothing more to do. Whatever goes wrong
 * with it, the answer is null: whoever asked does the same work in small steps instead. After two failures it isn't tried again
 */
export class Workers
{
    constructor(errors)
    {
        this.errors = errors
        this.jobs = new Map()
        this.id = 0
        this.failed = 0
        this.done = 0
        this.time = 0               // Milliseconds of the last piece
    }

    get state()
    {
        return typeof Worker === 'undefined' || this.failed >= 2 ? 'off' : this.jobs.size ? 'working' : this.worker ? 'ready' : 'asleep'
    }

    start()
    {
        const worker = this.worker = new Worker(new URL('./terrain.worker.js', import.meta.url), { type: 'module' })
        worker.onmessage = ({ data: { id, result, error, time } }) =>
        {
            const job = this.jobs.get(id)
            if(error)
                this.errors?.add('worker', error)
            else
            {
                this.done++
                this.time = time
            }
            job?.(result ?? null)
        }
        worker.onerror = (event) =>
        {
            event.preventDefault?.()
            this.fail(event.message || 'could not start')
        }
        worker.onmessageerror = () => { this.fail('unreadable answer') }
    }

    fail(text)
    {
        this.failed++
        this.errors?.add('worker', text)
        this.stop()
    }

    stop()
    {
        clearTimeout(this.resting)
        this.worker?.terminate()
        this.worker = null
        for(const job of [ ...this.jobs.values() ])
            job(null)
    }

    // Null when it has to be done here
    getGround(work)
    {
        if(this.state === 'off')
            return Promise.resolve(null)
        clearTimeout(this.resting)
        try
        {
            this.worker ?? this.start()
        }
        catch(error)
        {
            this.fail(error.message)
            return Promise.resolve(null)
        }
        const id = ++this.id
        return new Promise(resolve =>
        {
            const timer = setTimeout(() => { this.fail('took too long') }, LONGEST)
            this.jobs.set(id, (result) =>
            {
                clearTimeout(timer)
                this.jobs.delete(id)
                if(!this.jobs.size && this.worker)
                    this.resting = setTimeout(() => { this.stop() }, REST)
                resolve(result)
            })
            try
            {
                this.worker.postMessage({ id, work })
            }
            catch(error)
            {
                this.fail(error.message)
            }
        })
    }
}
