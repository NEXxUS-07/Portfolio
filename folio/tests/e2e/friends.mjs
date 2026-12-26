// Two or three players on this computer, with a network between them that is as bad as asked for
import assert from 'node:assert/strict'
import { trace } from './kit.mjs'
import { launch, serve } from './server.mjs'

/**
 * "trip": milliseconds there and back. "shake": up to so many more. "loss": of what may be lost. "isSlow": no way between the two devices,
 * everything goes over the server
 */
export const friends = async ({ trip = 0, shake = 0, loss = 0, isSlow = false, hasThird = false } = {}) =>
{
    const site = await serve({ hasRooms: true }), browser = await launch(), problems = [], notes = []
    const kit = { problems, browser: { close: async () => { await browser.close(); site.stop() } } }
    try
    {
        const enter = async (context) =>
        {
            const page = await context.newPage()
            page.setDefaultTimeout(110000)
            page.on('pageerror', (error) => { problems.push(`page: ${error.message}`) })
            page.on('console', (message) => { /^\[core\]/.test(message.text()) && problems.push(message.text().slice(0, 300)) })
            await page.addInitScript(({ trip, shake, loss, isSlow }) =>
            {
                if(isSlow)
                {
                    const { prototype } = RTCPeerConnection, set = prototype.setRemoteDescription
                    prototype.setRemoteDescription = function({ type, sdp }) { return set.call(this, { type, sdp: sdp.replace(/a=candidate.*\r\n/g, '') }) }
                    prototype.addIceCandidate = async () => {}
                }
                const { prototype } = RTCDataChannel, send = prototype.send
                prototype.send = function(data)
                {
                    const isLoose = this.maxRetransmits === 0
                    if(isLoose && Math.random() < loss)
                        return
                    if(!trip && !loss)
                        return send.call(this, data)
                    const copy = typeof data === 'string' ? data : data.buffer ? data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) : data.slice(0)
                    // Order stays where the line promises it
                    const now = performance.now(), at = isLoose ? now + trip / 2 + Math.random() * shake : this.next = Math.max(this.next ?? 0, now + trip / 2 + Math.random() * shake)
                    const go = () => { this.readyState === 'open' && send.call(this, copy) }
                    setTimeout(go, at - now)
                    // Some come twice
                    isLoose && Math.random() < loss && setTimeout(go, at - now + 40)
                }
            }, { trip, shake, loss, isSlow })
            await page.goto(`${site.address}/#skip-webgl`)
            await page.waitForFunction(() => window.game?.reveal?.step >= 2 && game.warmup.isReady)
            await page.evaluate(() => { game.quality.follow = () => {}; game.rendering.render = () => {} })
            return page
        }
        const open = async () => { const context = await browser.newContext({ viewport: { width: 480, height: 300 }, serviceWorkers: 'block' }); await trace(context); return enter(context) }
        const join = (page, room) => page.evaluate(async (room) =>
        {
            document.querySelector('.js-party-trigger').click()
            while(!game.party)
                await new Promise(resolve => setTimeout(resolve, 100))
            await game.party.join(room ? { room } : { isPrivate: true })
            game.party.hide()
            return game.party.link.me.room
        }, room)
        // Next to each other on the first metres, everything off that moves a car
        const place = (page, metres) => page.evaluate((metres) =>
        {
            const { trail } = game.world, at = trail.getPlace(metres)
            trail.hazards.update = () => {}
            trail.tow = () => {}
            game.physicalVehicle.moveTo({ x: at.x, y: at.y + 1.2, z: at.z }, at.angle)
            trail.index = Math.floor(metres / 3)
            trail.metres = metres
            trail.run.lost = - 1e4
            trail.kit.isRunning || trail.kit.ignite()
            trail.gear = 'L'
            trail.assists.hold = true
            trail.kit.park(true)
            const rope = window.rope = trail.kit.rope
            window.pushes ??= []
            window.told = []
            rope.tell = (text) => { told.push(text) }
            // Every small step of every rope is looked at
            rope.connect = ((connect) => function(...all)
            {
                const isOn = connect.apply(this, all), item = [ ...this.lines.values() ].at(- 1)
                if(isOn && item.pull)
                {
                    const { step } = item.pull, log = { key: item.key, most: 0, other: item.other.id }
                    pushes.push(log)
                    item.pull.step = function(h, car)
                    {
                        const { addImpulse } = car
                        car.addImpulse = function(x, y, z, arm) { log.most = Math.max(log.most, Math.hypot(x, y, z)); addImpulse.call(car, x, y, z, arm) }
                        step.call(this, h, car)
                        delete car.addImpulse
                    }
                }
                return isOn
            })(rope.constructor.prototype.connect)
        }, metres)
        const move = (page, metres) => page.evaluate((metres) => { const at = game.world.trail.getPlace(metres); game.physicalVehicle.moveTo({ x: at.x, y: at.y + 1.2, z: at.z }, at.angle) }, metres)
        // How far the hooks are for this device, once the picture of the other one has settled
        const getGap = (page, id) => page.evaluate((id) => { const V = game.player.position.constructor, a = rope.getPlace(rope.me, 1, new V()), b = rope.getPlace(id, 4, new V()); return a && b ? a.distanceTo(b) : null }, id)
        const ask = (page, type, id) => page.evaluate(([ type, id ]) =>
        {
            rope.pauses.clear()
            rope.asked = null
            rope.ask(rope.getRiders().find(end => end.id === id), type, 1, 4)
            return rope.asked ? 'asked' : `${told.at(- 1)}`
        }, [ type, id ])
        const wait = isSlow ? 3500 : 900 + trip * 2

        const [ A, B, C ] = await Promise.all([ open(), open(), ...hasThird ? [ open() ] : [] ]), pages = [ A, B, ...C ? [ C ] : [] ]
        const room = await join(A)
        await join(B, room)
        C && await join(C, room)
        if(isSlow)
            await A.waitForTimeout(11000)
        else
            await Promise.all(pages.map(page => page.waitForFunction(count => { const list = [ ...game.party.link.peers.values() ]; return list.length === count && list.every(peer => peer.isOpen) }, pages.length - 1)))
        assert.equal(await A.evaluate(() => [ ...game.party.link.peers.values() ].some(peer => peer.isOpen)), !isSlow)
        const ids = await Promise.all(pages.map(page => page.evaluate(() => game.party.link.me.id)))
        const start = (page) => page.evaluate(() => { game.world.trail.start({ map: 'peak', stage: 4, mode: 'explore', isTogether: true, seed: 7, isNight: false }) })
        await Promise.all(pages.map(start))
        await Promise.all(pages.map(page => page.waitForFunction(() => game.world.trail.run?.state === 'running', null, { polling: 100 })))
        await Promise.all([ place(A, 60), place(B, 80), C && place(C, 66) ])
        await A.waitForTimeout(wait + 2500)

        // Who asked sees the other one where it was: it moved off while the yes was on its way
        for(const type of [ 'winch', 'rope' ])
        {
            const near = type === 'winch' ? 79 : 67.5
            await move(B, near)
            C && await move(C, type === 'winch' ? 100 : 100)
            await A.waitForTimeout(wait + 700)
            assert.equal(await ask(A, type, ids[1]), 'asked', `${type}: ${await getGap(A, ids[1])}`)
            await B.waitForFunction(() => rope.request)
            C && await move(C, 66)
            await B.evaluate((metres) =>
            {
                const at = game.world.trail.getPlace(metres)
                rope.answer(true)
                game.physicalVehicle.moveTo({ x: at.x, y: at.y + 1.2, z: at.z }, at.angle)
            }, near + 7)
            await A.waitForTimeout(isSlow ? 9000 : 2500 + trip * 4)
            for(const page of pages)
            {
                const o = await page.evaluate(() => ({ told, own: rope.own.length, lines: rope.lines.size, most: Math.max(0, ...pushes.map(({ most }) => most)), others: pushes.map(({ other }) => other) }))
                assert.equal(o.own, 0, `${type} still on: ${JSON.stringify(o)}`)
                assert.equal(o.lines, 0, `${type} still drawn`)
                assert.equal(o.most, 0, `${type} pulled: ${JSON.stringify(o)}`)
                assert.ok(!C || !o.others.includes(ids[2]), 'took somebody else')
            }
        }
        notes.push('moved off: refused, 0 impulse')

        // A good one: slack, then the motor, and both get the same
        await move(B, 74)
        await A.waitForTimeout(wait + 700)
        assert.equal(await ask(A, 'winch', ids[1]), 'asked')
        await B.waitForFunction(() => rope.request)
        await B.evaluate(() => rope.answer(true))
        await Promise.all([ A, B ].map(page => page.waitForFunction(() => rope.own[0]?.pull.isReady)))
        const key = await A.evaluate(() => rope.own[0].key)
        await A.waitForTimeout(2500)
        assert.deepEqual(await Promise.all([ A, B ].map(page => page.evaluate(() => pushes.at(- 1).most))), [ 0, 0 ])
        assert.equal(await A.evaluate(() => rope.own[0].pull.isOwner) !== await B.evaluate(() => rope.own[0].pull.isOwner), true)
        const hold = () => A.evaluate(() => { window.motor = setInterval(() => { rope.panel.held = rope.own[0] ? { key: rope.own[0].key, way: 1 } : null }, 50) })
        await hold()
        await A.waitForTimeout(9000)
        const get = (page) => page.evaluate(() => { const item = rope.own[0]; return item && { sum: item.pull.isOwner ? item.line.impulse : item.pull.done, length: item.line.length, tension: item.line.tension } })
        const [ a, b ] = await Promise.all([ get(A), get(B) ])
        assert.ok(a && b, 'the rope is gone')
        const [ x, y ] = [ a, b ].map(({ sum }) => Math.hypot(...sum))
        assert.ok(x > 5 && Math.abs(x - y) < Math.max(isSlow ? 30 : 3, x * (isSlow ? 0.25 : 0.08)), `pushes ${x} ${y}`)
        notes.push(`pulls ${x.toFixed(0)}/${y.toFixed(0)}`)

        // The ground both drive on
        const roll = (page, from, slip) => page.evaluate(([ from, slip ]) => { const { soil } = game.physicalVehicle.car; for(let key = from; key < from + 300; key++) for(let i = 0; i < 20; i++) soil.roll(key, 0.05, { load: 1, slip, speed: 3, deep: 0.8, rain: 0 }) }, [ from, slip ])
        const feel = (page) => page.evaluate(() => { const { soil } = game.physicalVehicle.car; return [ 1000, 1299, 2000, 2299 ].map(key => soil.feel(key, 0)?.grip ?? null) })
        await roll(A, 1000, 0)
        await roll(B, 2000, 0.9)
        if(!isSlow)
        {
            await A.waitForTimeout(2500 + trip * 2)
            const [ mine, theirs ] = await Promise.all([ feel(A), feel(B) ])
            assert.ok(mine.every((grip, i) => grip !== null && theirs[i] !== null && Math.abs(grip - theirs[i]) < 0.002) && Math.abs(mine[0] - mine[2]) > 0.01, `${mine} ${theirs}`)
            notes.push('same ground')
        }

        // Gone in the middle of the pull, with a car that has seen better days
        const before = { psi: 14.5, goal: isSlow || trip ? 36 : 14.5, coolant: 125, fluid: 160, damage: 0.31, flat: 2, kits: 0, cans: 1, charge: 0.2, fuel: 0.13, gear: 'L-' }
        await B.evaluate(async (was) =>
        {
            const { trail } = game.world, { train } = trail.box
            Object.assign(trail, { psi: was.psi, goal: was.goal, damage: was.damage, fuel: was.fuel, gear: was.gear })
            Object.assign(trail.run, { kits: was.kits, cans: was.cans })
            Object.assign(train, { coolant: was.coolant, fluid: was.fluid })
            trail.winch.charge = was.charge
            game.physicalVehicle.car.items[was.flat].isFlat = game.physicalVehicle.car.items[3].isFlat = true
            game.party.keepPlace()
            // Nothing after this moment
            game.party.keepPlace = () => {}
        }, before)
        const context = B.context()
        await B.close({ runBeforeUnload: false })
        await A.waitForFunction(() => !rope.own.length, null, { timeout: 40000 })
        const alone = await A.evaluate(() => ({ way: rope.lines.size, isIn: rope.motor?.isOn ?? false }))
        assert.equal(alone.way, 0)
        await A.evaluate(() => { clearInterval(motor); rope.panel.held = null })
        const again = await enter(context)
        const back = await again.evaluate(async () =>
        {
            const seat = JSON.parse(localStorage.getItem('ride-seat')), { Party } = await (async () => { document.querySelector('.js-party-trigger').click(); while(!game.party) await new Promise(resolve => setTimeout(resolve, 100)); return { Party: game.party } })()
            const { trail } = game.world, { takeBack } = trail
            let at = null
            trail.takeBack = function(was) { takeBack.call(this, was); at = { psi: this.psi, goal: this.goal, coolant: this.box.train.coolant, fluid: this.box.train.fluid, damage: this.damage, flat: game.physicalVehicle.car.items.findIndex(({ isFlat }) => isFlat), kits: this.run.kits, cans: this.run.cans, charge: this.winch.charge, fuel: this.fuel, gear: this.gear } }
            await Party.rejoin(seat)
            for(let i = 0; i < 600 && trail.run?.state !== 'running'; i++)
                await new Promise(resolve => setTimeout(resolve, 100))
            Party.hide()
            return { at, now: { state: trail.run?.state, coolant: trail.box.train.coolant, flat: trail.repair.flat, flats: trail.repair.flats.length, kits: trail.run?.kits, charge: trail.winch.charge, goal: trail.goal, gear: trail.gear, damage: trail.damage, fuel: trail.fuel }, own: trail.kit.rope.own.length }
        })
        assert.deepEqual(back.at, before)
        const { now } = back
        assert.ok(now.state === 'running' && now.flat === before.flat && now.flats === 2 && now.kits === 0 && now.gear === 'L-' && now.goal === before.goal && Math.abs(now.damage - 0.31) < 0.02 && now.charge < 0.75 && now.fuel < 0.14, JSON.stringify(now))
        assert.equal(back.own, 0)
        notes.push('back with the same car')

        // What still comes from the old rope does nothing, a new one needs a new yes
        await place(again, 74)
        const id = await again.evaluate(() => game.party.link.me.id)
        isSlow ? await A.waitForTimeout(6000) : await A.waitForFunction(id => game.party.link.peers.get(id)?.isOpen, id, { timeout: 40000 })
        await again.evaluate(([ key, to ]) =>
        {
            for(const message of [ { a: 'yes', t: 2, f: 0, h: 1 }, { a: 'reel', w: 1, n: 999 }, { a: 'line', t: 2, b: 'x', f: 0, h: 1, l: 9 } ])
                game.party.link.say({ e: 'tow', k: key, to, ...message })
        }, [ key, ids[0] ])
        await A.waitForTimeout(wait + 1500)
        assert.equal(await A.evaluate(() => rope.lines.size), 0)
        if(!isSlow)
        {
            // Everything of the ground, for whoever comes later
            await again.waitForFunction(() => { const { soil } = game.physicalVehicle.car; return soil.feel(1000, 0) && soil.feel(2299, 0) }, null, { timeout: 15000 })
            const [ mine, theirs ] = await Promise.all([ feel(A), feel(again) ])
            assert.ok(mine.every((grip, i) => Math.abs(grip - theirs[i]) < 0.003), `${mine} ${theirs}`)
        }
        assert.equal(await ask(A, 'winch', id), 'asked')
        await again.waitForFunction(() => rope.request)
        assert.equal(await A.evaluate(() => rope.own.length), 0)
        await again.evaluate(() => rope.answer(true))
        await Promise.all([ A, again ].map(page => page.waitForFunction(() => rope.own[0]?.pull.isReady)))
        notes.push('new rope after a new yes')
        assert.ok(await A.evaluate(() => { const { position: p } = game.physicalVehicle; return Number.isFinite(p.x + p.y + p.z) }))
        kit.note = notes.join(', ')
        return kit
    }
    catch(error)
    {
        const heard = await Promise.all(browser.contexts().flatMap(context => context.pages()).map(page => page.evaluate(() => told.slice(- 4)).catch(() => 'gone')))
        error.message = `${error.message}\n      so far: ${notes.join(', ')} ${problems.slice(0, 3)}\n      told: ${JSON.stringify(heard)}`
        throw error
    }
}
