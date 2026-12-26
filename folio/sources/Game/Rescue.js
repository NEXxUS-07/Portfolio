const SAFE = 'ride-safe', TRIES = 'ride-rescued'
const LONG = 3 * 24 * 3600 * 1000       // The simpler way of drawing stays that long, then the other one gets a new chance

/**
 * The graphics device of the browser can fail (a driver, sleep, too little memory): the page would stay empty for ever.
 * It is loaded again, with WebGL when it happened before the start. After three times a message is left, see index.html
 */
export class Rescue
{
    static get isSafe()
    {
        try { return Date.now() - Number(localStorage.getItem(SAFE) ?? 0) < LONG } catch(error) { return false }
    }

    static watch(renderer, keep)
    {
        let isLeaving = false
        addEventListener('pagehide', () => { isLeaving = true })
        addEventListener('pageshow', () => { isLeaving = false })
        const lost = (text) => { if(!isLeaving) { try { keep?.() } catch(error) {} Rescue.start(text) } }
        const { device } = renderer.backend
        if(device)
            return device.lost.then(({ message }) => { lost(message) })
        const before = renderer.onDeviceLost
        renderer.onDeviceLost = (info) => { before.call(renderer, info); lost(info.message) }
    }

    static start(text = '')
    {
        if(Rescue.isOn)
            return
        Rescue.isOn = true
        console.warn('Graphics lost', text)
        const isReady = document.documentElement.classList.contains('is-ready')
        try
        {
            const tries = Number(sessionStorage.getItem(TRIES) ?? 0)
            // Lost in the middle of a ride: the same way again, the first time
            if(!isReady || tries > 0)
                localStorage.setItem(SAFE, String(Date.now()))
            // Three times the same. The last version that ran well gets a turn, then only a message is left
            if(tries === 3 && !isReady && window.goBack)
            {
                sessionStorage.setItem(TRIES, '4')
                return window.goBack((isKept) => { isKept ? location.reload() : window.showStuck?.(text) })
            }
            if(tries >= 3)
                return window.showStuck?.(text)
            sessionStorage.setItem(TRIES, String(tries + 1))
        }
        // Nothing can be remembered here: no endless loop
        catch(error) { return window.showStuck?.(text) }
        // Not only the graphics: settings or files that were kept
        if(!isReady && Number(sessionStorage.getItem(TRIES)) > 1 && window.repairRide)
            return window.repairRide(Number(sessionStorage.getItem(TRIES)) > 2)
        // A hidden page gets no device
        const reload = () => { document.hidden || location.reload() }
        document.hidden ? document.addEventListener('visibilitychange', reload) : setTimeout(reload, 300)
    }
}
