const AFTER = 45                    // Seconds of a good ride until this version counts as good
const BAD = [ 'script', 'promise', 'update', 'physics', 'vehicle', 'wheels' ]
const ROOM = 150e6                  // Bytes that have to be free

/**
 * After a while without any error the version that runs is kept, file by file as it was locked when it was built: for the day the server
 * or a file is gone, or a later version doesn't start. See /sw.js, which only uses it then
 */
export class Keep
{
    constructor(core)
    {
        this.core = core
        this.state = 'waiting'
        performance.setResourceTimingBufferSize?.(3000)
        this.seconds = 0
        this.timer = setInterval(() => { document.hidden || ++ this.seconds < AFTER || this.start() }, 1000)
    }

    get version()
    {
        return document.querySelector('script[type=module][src*="assets/index-"]')?.src.match(/(index-[\w-]+)\.js/)?.[1] ?? null
    }

    async start()
    {
        clearInterval(this.timer)
        const { errors } = this.core, { version } = this
        try
        {
            if(!('serviceWorker' in navigator) || !version || navigator.connection?.saveData)
                return this.state = 'not here'
            if(errors.list.some(({ kind }) => BAD.includes(kind)))
                return this.state = 'had errors'
            const { quota = 0, usage = 0 } = await navigator.storage?.estimate?.() ?? {}
            if(quota - usage < ROOM)
                return this.state = 'no room'
            await navigator.serviceWorker.register('/sw.js')
            const { active } = await navigator.serviceWorker.ready, channel = new MessageChannel()
            const paths = performance.getEntriesByType('resource').filter(({ name, initiatorType }) => name.startsWith(`${location.origin}/world/`) && ![ 'audio', 'video' ].includes(initiatorType)).map(({ name }) => name.slice(location.origin.length))
            channel.port1.onmessage = ({ data }) =>
            {
                this.state = data === true ? 'kept' : data?.error ?? 'another version is there'
                data?.error && errors.add('keep', data.error)
            }
            active.postMessage({ type: 'keep', version, paths }, [ channel.port2 ])
            this.state = 'keeping'
        }
        catch(error)
        {
            this.state = 'failed'
            errors.add('keep', error)
        }
    }
}
