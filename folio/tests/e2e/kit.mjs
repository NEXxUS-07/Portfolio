// A real page of the game in a browser, from the test build in dist-test and the files of the site. Nothing goes to the internet
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { execSync } from 'node:child_process'
import { getPage } from '../../scripts/page.mjs'

export const FOLIO = path.join(path.dirname(new URL(import.meta.url).pathname), '../..'), SITE = path.join(FOLIO, '..'), BUILD = process.env.BUILD ?? path.join(FOLIO, 'dist-test')     // BUILD: another version, to compare
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', webp: 'image/webp', png: 'image/png', svg: 'image/svg+xml', wasm: 'application/wasm', woff2: 'font/woff2', mp3: 'audio/mpeg' }
export const getPlaywright = async () =>
{
    try { return await import('playwright') }
    // Installed for the whole machine
    catch { return createRequire(path.join(execSync('npm root -g').toString().trim(), 'x.js'))('playwright') }
}

// TRACE=failures: what a section did is kept in folio/failures when it fails, for "npx playwright show-trace"
const traced = []
export const trace = async (context) =>
{
    if(!process.env.TRACE)
        return
    await context.tracing.start({ snapshots: false, screenshots: true, sources: true })
    traced.push(context)
}
export const saveTraces = async (name) =>
{
    for(const [ i, context ] of traced.entries())
        await context.tracing.stop({ path: path.join(FOLIO, 'failures', `${name.replace(/\W+/g, '-')}-${i}.zip`) }).catch(error => console.log(`No trace: ${error.message}`))
}

export const getFile = (name) =>
{
    if(name === '/')
        return { body: getPage(fs.readFileSync(path.join(BUILD, 'index.html'), 'utf8')), contentType: 'text/html' }
    const file = path.normalize(name.startsWith('/world/assets/') ? path.join(BUILD, name.slice(6)) : path.join(SITE, name)), root = name.startsWith('/world/assets/') ? BUILD : SITE
    if(!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory())
        return null
    return { body: fs.readFileSync(file), contentType: TYPES[file.split('.').pop()] ?? 'application/octet-stream' }
}

/**
 * "isDrawn": pictures are really drawn. Without a graphics chip that takes most of the time, so only what is looked at is
 */
export const open = async ({ isPhone = false, width = 640, height = 360, address = '/', isGame = true, isDrawn = false, hash = '#skip-webgl', block = null } = {}) =>
{
    const { chromium, devices } = await getPlaywright()
    const browser = await chromium.launch({ args: [ '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--js-flags=--expose-gc', '--enable-precise-memory-info' ] })
    const context = await browser.newContext({ serviceWorkers: 'block', ...isPhone ? { ...devices['Pixel 7 landscape'], deviceScaleFactor: 1 } : { viewport: { width, height } } })
    await trace(context)
    const page = await context.newPage(), problems = []
    page.setDefaultTimeout(60000)
    page.on('pageerror', (error) => { problems.push(`page: ${error.message}`) })
    page.on('console', (message) =>
    {
        // There is no server here, and the game knows how to go on without one
        if(message.type() === 'error' && !/503|ERR_FAILED/.test(message.text()))
            problems.push(`console: ${message.text().slice(0, 300)}`)
        else if(/^\[core\]/.test(message.text()))
            problems.push(message.text().slice(0, 300))
    })
    await page.route('**/*', (route) =>
    {
        const url = new URL(route.request().url())
        if(url.hostname !== 'game.test')
            return route.abort()
        if(url.pathname.startsWith('/api'))
            return route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"off"}' })
        const file = block?.test(url.pathname) ? null : getFile(decodeURIComponent(url.pathname))
        if(!file && !block)
            problems.push(`missing: ${url.pathname}`)
        return route.fulfill(file ?? { status: 404 })
    })
    const kit = { browser, page, problems, run: (what, value) => page.evaluate(what, value) }
    await page.goto(`https://game.test${address}${isGame ? hash : ''}`)
    if(!isGame)
        return kit
    await page.waitForFunction(() => window.game?.reveal?.step >= 2 && game.warmup.isReady)
    if(!isDrawn)
        await kit.run(() => { game.quality.follow = () => {}; game.rendering.render = () => {} })

    // The clock in the hand of the test: "seconds" of the game at full speed, and what the driver does meanwhile
    await kit.run(() =>
    {
        const test = window.test = { pads: {} }, { player } = game
        test.hold = () =>
        {
            if(test.time)
                return
            game.rendering.renderer.setAnimationLoop(null)
            test.time = game.ticker.last * 1000
            player.updatePrePhysics = () => { Object.assign(player, { accelerating: test.pads.go ?? 0, braking: test.pads.brake ?? 0, steering: test.pads.steer ?? 0, pressed: 0, boosting: 0 }) }
        }
        test.go = (seconds, each = null, rate = 60) =>
        {
            test.hold()
            for(let i = 0; i < seconds * rate; i++)
            {
                test.time += 1000 / rate
                game.ticker.update(test.time)
                if(each?.() === false)
                    break
            }
        }
        test.kmh = () => game.physicalVehicle.forwardSpeed * 7.2
        test.isFine = () => { const { position: p, quaternion: q } = game.physicalVehicle; return [ p.x, p.y, p.z, q.x, q.y, q.z, q.w ].every(Number.isFinite) }
        // A wide floor in the sky, all of one ground. "pitch": degrees up the hill
        test.floor = (pitch = 0, grip = 0.9, resist = 0.014) =>
        {
            const { trail } = game.world, { RAPIER } = game, { world } = game.physics, vehicle = game.physicalVehicle, { car } = vehicle, { body } = vehicle.chassis.physical, a = pitch * Math.PI / 180
            test.hold()
            trail.hazards.update = () => {}
            trail.keep = () => {}
            // Far above the ground: nobody comes to fetch it
            trail.tow = () => {}
            const base = { ...trail.getBase(car.items[0], 0), deep: 0, kind: 'rock' }, ground = { ...trail.getGround(car.items[0]), grip, resist, bite: 0, deep: 0, fade: 0.1, drag: 0 }
            trail.getBase = () => base
            trail.getGround = () => ({ ...ground })
            trail.getWater = () => null
            trail.bed.isOn = false
            const at = test.at ??= { ...vehicle.position }
            for(const part of test.parts ?? [])
                world.removeCollider(part, true)
            const turn = { x: 0, y: 0, z: Math.sin(a / 2), w: Math.cos(a / 2) }
            test.parts = [ world.createCollider(RAPIER.ColliderDesc.cuboid(300, 0.5, 60).setTranslation(at.x, at.y + 90, at.z).setRotation(turn)) ]
            test.block = (x, z, high) => { test.parts.push(world.createCollider(RAPIER.ColliderDesc.cuboid(0.5, high, 0.4).setTranslation(at.x + x, at.y + 90.5, at.z + z))) }
            world.step()
            body.setTranslation({ x: at.x - Math.sin(a) * 1.9, y: at.y + 90 + Math.cos(a) * 1.9, z: at.z }, true)
            body.setRotation(turn, true)
            // As moveTo() does: else the jump itself would be a speed
            vehicle.position.copy(body.translation())
            body.setLinvel({ x: 0, y: 0, z: 0 }, true)
            body.setAngvel({ x: 0, y: 0, z: 0 }, true)
            trail.settle()
            trail.box.reset()
            Object.assign(trail, { damage: 0, fuel: 1 })
            trail.kit.isParked = false
            trail.kit.isRunning = true
            test.pads = {}
        }
    })
    kit.trail = async (map, options = {}) =>
    {
        await page.waitForFunction(() => game.worlds.canMove)
        await kit.run(([ map, options ]) => game.world.trail.start({ map, stage: 4, mode: 'explore', ...options }), [ map, options ])
        await page.waitForFunction(() => game.world.trail.run?.state === 'running')
    }
    return kit
}
