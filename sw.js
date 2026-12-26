// Two things: invitations of friends while the page is closed, and a kept copy of the last version that really worked.
// The network always comes first. The copy is only used for what the server doesn't give, or after a new version failed to start
// again and again: until there is another one. Every file of it was compared with the numbers in /world/lock.json
const getMe = async () => (await (await caches.open('ride-friends')).match('/ride-friends-me'))?.json()
const GAMES = { moto: 'the Motocross Championship', crown: 'Crown Chase', drag: 'a midnight drag race', trail: 'an off-road race', 'trail-peak': 'off-road on NEXX Peak', 'trail-amazon': 'off-road in the Amazon', 'trail-safari': 'off-road on the Safari', 'trail-redrock': 'off-road on Red Rock' }

const PREFIX = 'ride-good-', STATE = 'ride-state', PATIENCE = 8000
const getVersion = (html) => html.match(/assets\/(index-[\w-]+)\.js/)?.[1] ?? null
const getState = async () => (await (await caches.open(STATE)).match('/ride-state'))?.json().catch(() => null) ?? {}
const setState = async (state) => (await caches.open(STATE)).put('/ride-state', new Response(JSON.stringify(state)))
const getKept = async (path) =>
{
    const { good } = await getState()
    if(!good)
        return null
    const cache = await caches.open(PREFIX + good)
    return await cache.match(path) ?? await cache.match(path, { ignoreSearch: true }) ?? null
}
const getHash = async (buffer) => [ ...new Uint8Array(await crypto.subtle.digest('SHA-256', buffer)) ].map(byte => byte.toString(16).padStart(2, '0')).join('')

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', event => event.waitUntil((async () =>
{
    // The page itself doesn't wait for this worker to wake up
    await self.registration.navigationPreload?.enable()
    await self.clients.claim()
})()))

// The page: from the server, and only when that gives none in time, from the copy
const getPage = async (event) =>
{
    const state = await getState(), ask = async () => await event.preloadResponse || await fetch(event.request)
    if(!state.good)
        return ask()
    let answer = null
    try { answer = await Promise.race([ ask(), new Promise((resolve, reject) => setTimeout(reject, PATIENCE, new Error('slow'))) ]) } catch(error) {}
    if(answer?.ok && state.bad)
    {
        // Still the one that failed?
        if(getVersion(await answer.clone().text()) === state.bad)
            answer = null
        else
            await setState({ good: state.good })
    }
    return answer && answer.status < 500 ? answer : await getKept('/') ?? answer ?? ask()
}

const getFile = async (request) =>
{
    const { pathname, search } = new URL(request.url)
    let answer = null, problem = null
    try { answer = await fetch(request) } catch(error) { problem = error }
    if(answer?.ok || request.signal?.aborted)
        return answer ?? Promise.reject(problem)
    const kept = await getKept(pathname + search)
    if(kept)
        return kept
    if(answer)
        return answer
    throw problem
}

self.addEventListener('fetch', event =>
{
    const { request } = event, { origin, pathname } = new URL(request.url)
    if(request.method !== 'GET' || origin !== self.location.origin || request.headers.has('range'))
        return
    if(request.mode === 'navigate')
        pathname === '/' && event.respondWith(getPage(event))
    else if(pathname.startsWith('/world/') && pathname !== '/world/lock.json')
        event.respondWith(getFile(request))
})

// The page ran well for a while: what it used is kept, whole or not at all
const keep = async ({ version, paths }) =>
{
    const state = await getState()
    if(!version)
        return false
    // Known already: only what is new, another map for example
    const isMore = state.good === version
    const lock = await (await fetch('/world/lock.json', { cache: 'no-cache' })).json(), name = PREFIX + version
    if(lock.version !== version)
        return false
    const cache = await caches.open(name), known = new Set((await cache.keys()).map(({ url }) => url.slice(self.location.origin.length))), todo = [ '/', ...new Set(paths) ].filter(path => !isMore || !known.has(path))
    const take = async (path) =>
    {
        const wanted = lock.files[path === '/' ? '/index.html' : path.split('?')[0]]
        // Not one of the locked files: not kept
        if(!wanted)
            return
        for(const mode of [ 'force-cache', 'reload' ])
        {
            const answer = await fetch(path, { cache: path === '/' ? 'reload' : mode }), buffer = answer.ok ? await answer.arrayBuffer() : null
            if(buffer && await getHash(buffer) === wanted)
                return cache.put(path, new Response(buffer, { headers: { 'Content-Type': answer.headers.get('Content-Type') ?? 'application/octet-stream' } }))
        }
        throw new Error(`Not as locked: ${path}`)
    }
    try
    {
        await Promise.all([ 0, 1, 2 ].map(async () => { while(todo.length) await take(todo.shift()) }))
    }
    catch(error)
    {
        isMore || await caches.delete(name)
        throw error
    }
    if(isMore)
        return true
    await setState({ good: version })
    for(const other of await caches.keys())
        other.startsWith(PREFIX) && other !== name && await caches.delete(other)
    return true
}

self.addEventListener('message', event =>
{
    const { data, ports: [ port ] } = event
    const answer = (work) => event.waitUntil(work.then(value => port?.postMessage(value), error => port?.postMessage({ error: String(error?.message ?? error) })))
    if(data?.type === 'keep')
        answer(keep(data))
    // It doesn't start: back to the version that did
    else if(data?.type === 'back')
        answer((async () =>
        {
            const { good } = await getState()
            if(!good || !await getKept('/'))
                return false
            await setState({ good, bad: data.version })
            return true
        })())
})

self.addEventListener('push', event => event.waitUntil((async () =>
{
    // Somebody rides: the page shows it itself
    const pages = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for(const page of pages)
        page.postMessage({ type: 'friends' })
    if(pages.some(page => page.visibilityState === 'visible'))
        return

    let call = null
    try
    {
        const me = await getMe()
        const response = await fetch('/api/friends?op=look', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Studio': '1' }, body: JSON.stringify({ ...me, isQuiet: true }) })
        call = (await response.json()).calls.sort((a, b) => b.t - a.t)[0]
    }
    catch(error) {}
    await self.registration.showNotification(call ? `${call.n} is riding` : 'A friend is riding', {
        body: call?.g ? `Come and play ${GAMES[call.g] ?? 'a game'}!` : 'Come and ride along!',
        icon: '/world/favicons/web-app-manifest-192x192.png',
        tag: 'ride-friends',
        renotify: true,
        data: call ? `/#join=${call.r}${call.g ? `&play=${call.g}` : ''}` : '/'
    })
})()))

self.addEventListener('notificationclick', event =>
{
    event.notification.close()
    event.waitUntil((async () =>
    {
        const pages = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
        const page = pages.find(({ url }) => ![ '/admin', '/reading', '/museum' ].some(path => new URL(url).pathname.startsWith(path)))
        if(page)
        {
            await page.focus()
            return page.postMessage({ type: 'friends' })
        }
        return self.clients.openWindow(event.notification.data)
    })())
})
