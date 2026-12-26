// Tells about invitations of friends while the page is closed. Nothing else: it doesn't touch the page or its files.
const getMe = async () => (await (await caches.open('ride-friends')).match('/ride-friends-me'))?.json()
const GAMES = { moto: 'the Motocross Championship', crown: 'Crown Chase', drag: 'a midnight drag race', trail: 'an off-road race', 'trail-peak': 'off-road on NEXX Peak', 'trail-amazon': 'off-road in the Amazon', 'trail-safari': 'off-road on the Safari', 'trail-redrock': 'off-road on Red Rock' }

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()))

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
