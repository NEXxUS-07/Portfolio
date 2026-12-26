// The kept copy of the version that ran well, with a real server that then breaks in different ways. See /sw.js and Core/Keep.js
import assert from 'node:assert/strict'
import { launch, serve } from './server.mjs'

export const lock = async () =>
{
    const site = await serve(), { state } = site, browser = await launch(), context = await browser.newContext({ viewport: { width: 480, height: 300 } }), page = await context.newPage(), problems = [], notes = []
    page.setDefaultTimeout(90000)
    const kit = { problems, browser: { close: async () => { await browser.close(); site.stop() } } }
    try
    {
        const isReady = () => page.waitForFunction(() => window.game?.reveal?.step >= 2 && game.warmup.isReady)
        await page.goto(`${site.address}/#skip-webgl`)
        await isReady()
        // Not after an error
        const bad = await page.evaluate(async () => { const { keep, errors } = game.core; errors.add('script', 'made up'); await keep.start(); const { state } = keep; errors.items.clear(); return state })
        assert.equal(bad, 'had errors')
        const kept = await page.evaluate(async () => { const { keep } = game.core; await keep.start(); for(let i = 0; i < 600 && keep.state === 'keeping'; i++) await new Promise(resolve => setTimeout(resolve, 100)); return keep.state })
        assert.equal(kept, 'kept')
        const { good, count } = await page.evaluate(async () => { const { good } = await (await (await caches.open('ride-state')).match('/ride-state')).json(); return { good, count: (await (await caches.open(`ride-good-${good}`)).keys()).length } })
        assert.ok(count > 50, `${count}`)
        notes.push(`${count} files kept`)

        // While the server is fine it is always asked first
        state.asked.length = 0
        await page.reload()
        await isReady()
        assert.ok(state.asked.includes('/'))

        // The server is gone, the browser has nothing of its own
        const cdp = await context.newCDPSession(page)
        await cdp.send('Network.clearBrowserCache')
        state.answer = () => ({ status: 500, body: 'gone' })
        await page.reload()
        await isReady()
        notes.push('starts with the server gone')

        // One file is missing on the server
        await cdp.send('Network.clearBrowserCache')
        state.answer = (name) => name.endsWith('.js') && !name.includes('/index-') && name !== '/sw.js' ? { status: 404 } : null
        await page.reload()
        await isReady()
        notes.push('missing files come from the copy')

        // A new version that never starts: the page repairs itself, then goes back
        const { getFile } = await import('./kit.mjs'), html = getFile('/').body
        await cdp.send('Network.clearBrowserCache')
        state.answer = (name) => name === '/' ? { body: html.replaceAll(good, 'index-broken11') } : name.includes('index-broken11') ? { status: name.endsWith('.js') ? 200 : 404, type: 'text/javascript', body: 'throw new Error("a broken build")' } : null
        await page.reload()
        const isBack = await page.evaluate(() => new Promise(resolve => window.goBack(resolve)))
        assert.equal(isBack, true)
        await page.reload()
        await isReady()
        notes.push('back from a broken build')

        // And the one that mends it is taken at once
        state.answer = (name) => name === '/' ? { body: '<!doctype html><title>mended</title><script type="module" src="assets/index-mended22.js"></script>' } : null
        await page.reload()
        assert.equal(await page.title(), 'mended')
        notes.push('the next good build is taken')
        kit.note = notes.join(', ')
        return kit
    }
    catch(error)
    {
        error.message = `${error.message}\n      so far: ${notes.join(', ')}`
        throw error
    }
}
