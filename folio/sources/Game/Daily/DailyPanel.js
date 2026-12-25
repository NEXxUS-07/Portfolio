import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Game } from '../Game.js'
import { Warmup } from '../Warmup.js'
import { getChallenge } from './challenges.js'

const NAME_KEY = 'ride-party', ID_KEY = 'ride-id'       // Same name as with other riders
const GOLD = [ 3, 1.7, 0.4 ], ORANGE = [ 3, 0.75, 0.2 ]
const REACH = 5.5
const FLAME = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2c1.200 4.500 6.500 6.500 6.500 12.500a6.500 6.500 0 0 1-13 0c0-2.600 1.300-4.500 2.700-5.800 0 2 .8 3.300 2 3.800C9.500 8.500 10 5 12 2z"/></svg>'

/**
 * The challenge itself, its result and the list of the day.
 */
export class DailyPanel
{
    constructor(daily)
    {
        this.game = Game.getInstance()
        this.daily = daily
        this.score = null
        this.setElement()
        this.setMarks()
        this.game.stunts.events.on('land', (points) => { if(this.run) this.run.points += points })
        this.game.ticker.events.on('tick', () => { this.update() }, 13)
    }

    setElement()
    {
        const element = this.element = document.createElement('div')
        element.className = 'wall-panel daily-panel'
        element.innerHTML = /* html */`
            <div class="sheet" role="dialog" aria-label="Daily challenge">
                <button class="close" aria-label="Close"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg></button>
                <div class="about">
                    <h2></h2>
                    <p class="help"></p>
                    <p class="streak">${FLAME}<span></span></p>
                    <p class="result" role="status"></p>
                    <form novalidate><label>Your name<input name="name" maxlength="14" autocomplete="nickname" autocapitalize="words" enterkeyhint="done"></label><button class="send" type="submit">Join the list</button></form>
                    <p class="error" role="alert"></p>
                    <button class="start">Start</button>
                </div>
                <div class="today"><h3>Today</h3><ol></ol><p class="note"></p></div>
            </div>`
        this.game.domElement.append(element)
        const get = (selector) => element.querySelector(selector)
        this.ui = { title: get('h2'), help: get('.help'), streak: get('.streak'), days: get('.streak span'), result: get('.result'), form: get('form'), name: get('input'), send: get('.send'), error: get('.error'), start: get('.start'), list: get('ol'), note: get('.note') }
        try { this.ui.name.value = String(localStorage.getItem(NAME_KEY) ?? '').slice(0, 14) } catch(error) {}

        // Taps and keys stay here
        for(const type of [ 'pointerdown', 'touchstart', 'wheel' ])
            element.addEventListener(type, (event) => { event.stopPropagation() }, { passive: true })
        for(const type of [ 'keydown', 'keyup' ])
            element.addEventListener(type, (event) =>
            {
                event.stopPropagation()
                if(type === 'keydown' && event.code === 'Escape')
                    this.hide()
            })
        element.addEventListener('click', (event) =>
        {
            if(event.target === element || event.target.closest('.close'))
                this.hide()
        })
        this.ui.start.addEventListener('click', () => { this.start() })
        this.ui.form.addEventListener('submit', (event) => { event.preventDefault(); this.send() })
    }

    // Lights to ride through. Their material has been ready since the start
    setMarks()
    {
        const { neon } = this.game.world.cityGate.materials
        const make = (pieces) =>
        {
            const mesh = new THREE.Mesh(mergeGeometries(pieces.map(([ geometry, colour ]) =>
            {
                const g = geometry.index ? geometry.toNonIndexed() : geometry
                g.deleteAttribute('uv')
                g.deleteAttribute('normal')
                const { count } = g.attributes.position
                g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(count).fill(colour).flat(), 3))
                g.setAttribute('beat', new THREE.BufferAttribute(new Float32Array(count), 1))
                return g
            })), neon)
            mesh.visible = false
            this.game.scene.add(mesh)
            return mesh
        }
        // The one to reach has a beam seen from far away, the one after it is only a ring
        this.mark = make([ [ new THREE.OctahedronGeometry(0.9), GOLD ], [ new THREE.BoxGeometry(0.24, 30, 0.24).translate(0, 15, 0), ORANGE ], [ new THREE.RingGeometry(REACH - 1, REACH - 0.6, 40).rotateX(- Math.PI / 2).translate(0, - 1.3, 0), GOLD ] ])
        this.after = make([ [ new THREE.OctahedronGeometry(0.5), ORANGE ], [ new THREE.RingGeometry(1.6, 1.9, 32).rotateX(- Math.PI / 2).translate(0, - 1.3, 0), ORANGE ] ])
        new Warmup().draw([ this.mark, this.after ])
        this.mark.visible = this.after.visible = false
    }

    show()
    {
        if(this.run)
            this.stop()
        const { ui, daily } = this
        const challenge = this.challenge = this.result ? this.result.challenge : getChallenge()
        const { result } = this
        const best = daily.saved.last === challenge.day ? daily.saved.best : null
        ui.title.textContent = challenge.title
        ui.help.textContent = challenge.help
        ui.help.hidden = !!result
        ui.streak.hidden = !daily.streak
        ui.days.textContent = `${daily.streak} ${daily.streak === 1 ? 'day' : 'days in a row'}`
        ui.result.hidden = best === null && !result
        ui.result.textContent = result ? `${result.score === null ? 'Nothing this time' : challenge.show(result.score)}${result.isBest ? ' · Your best today' : ''}` : best === null ? '' : `Your best today: ${challenge.show(best)}`
        ui.form.hidden = best === null || this.sent === `${challenge.day} ${best}`
        ui.error.textContent = ''
        ui.start.textContent = best === null && !result ? 'Start' : 'Try again'
        this.element.classList.add('is-open')
        this.game.isPanelOpen = true
        this.load()
        this.result = null
    }

    hide()
    {
        this.element.classList.remove('is-open')
        this.game.isPanelOpen = false
        document.activeElement?.blur()
    }

    list({ scores = [], count = 0 } = {}, rank = null)
    {
        const { ui, challenge } = this
        ui.list.replaceChildren(...scores.map(({ name, score, isMe }) =>
        {
            const row = document.createElement('li')
            const left = document.createElement('span'), right = document.createElement('b')
            left.textContent = name
            right.textContent = challenge.show(score).replace(/ (points|s in the air)$/, (_, unit) => unit === 'points' ? '' : ' s')
            row.classList.toggle('is-me', !!isMe)
            row.append(left, right)
            return row
        }))
        const hours = Math.max(1, Math.ceil(24 - Date.now() % 86400000 / 3600000))
        ui.note.textContent = `${!scores.length ? 'Nobody yet: be the first.' : rank ? `You are number ${rank} of ${count}.` : ''} A new one in ${hours} h.`.trim()
    }

    async load()
    {
        this.ui.note.textContent = 'Loading…'
        this.ui.list.replaceChildren()
        const asked = this.asked = {}
        try
        {
            const response = await fetch('/api/daily', { signal: AbortSignal.timeout(8000) })
            const state = await response.json()
            if(!response.ok)
                throw new Error()
            if(asked === this.asked)
                this.list(state)
        }
        catch(error)
        {
            if(asked === this.asked)
                this.ui.note.textContent = 'The list is not answering. You can ride anyway.'
        }
    }

    async send()
    {
        const { ui, daily, challenge } = this
        const name = ui.name.value.trim(), { best } = daily.saved
        ui.error.textContent = ''
        if(!name)
        {
            ui.error.textContent = 'Write your name first.'
            return ui.name.focus()
        }
        ui.send.disabled = true
        try
        {
            let id = localStorage.getItem(ID_KEY)
            if(!id)
                localStorage.setItem(ID_KEY, id = crypto.randomUUID())
            const response = await fetch('/api/daily', {
                method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Studio': '1' }, signal: AbortSignal.timeout(9000),
                body: JSON.stringify({ day: challenge.day, score: best, name, id })
            })
            const data = await response.json().catch(() => ({}))
            if(!response.ok)
                throw new Error(data.error || 'No answer. Try again soon.')
            localStorage.setItem(NAME_KEY, name)
            this.asked = null
            this.sent = `${challenge.day} ${best}`
            ui.form.hidden = true
            this.list(data, data.rank)
        }
        catch(error)
        {
            ui.error.textContent = error.name === 'Error' ? error.message : 'No answer. Check the connection and try again.'
        }
        ui.send.disabled = false
        document.activeElement?.blur()
    }

    start()
    {
        const { player, worlds, view } = this.game
        if(!worlds.canMove || worlds.current || this.game.party?.isOn)
        {
            this.ui.error.textContent = 'Come back to the island first.'
            return
        }
        this.hide()
        const challenge = getChallenge()
        this.run = this.daily.run = {
            challenge, points: 0, air: 0, next: 0, start: null, title: challenge.title, text: 'Get ready', target: null, isReady: false,
            press: () => { this.stop(); this.show() }
        }
        const { run } = this
        player.respawn(challenge.place, () =>
        {
            view.focusPoint.isTracking = true
            view.chase.hasLeft = true
            setTimeout(() =>
            {
                if(this.run !== run)
                    return
                run.lights = challenge.getPoints?.(this.game, challenge.day).map(([ x, z ]) => new THREE.Vector3(x, Math.max(0, this.game.terrain.getHeight(x, z)) + 1.5, z)) ?? null
                run.isReady = true
                run.from = player.position.clone()
                this.place()
                this.game.stunts.say(challenge.title, 'The clock starts when you ride')
            }, 900)
        })
    }

    place()
    {
        const { lights, next } = this.run
        this.mark.visible = !!lights?.[next]
        this.after.visible = !!lights?.[next + 1]
        if(this.mark.visible)
            this.mark.position.copy(lights[next])
        if(this.after.visible)
            this.after.position.copy(lights[next + 1])
        this.run.target = lights?.[next] ?? null
    }

    stop()
    {
        this.run = this.daily.run = null
        this.mark.visible = this.after.visible = false
        this.game.missions.show()
    }

    finish(score)
    {
        const { audio, haptics, world, player } = this.game
        const { challenge } = this.run
        this.stop()
        const isBest = score !== null && this.daily.keep(challenge.day, score, challenge.isTime)
        this.result = { challenge, score, isBest }
        if(score !== null)
        {
            audio.groups.get('fanfare')?.play()
            this.game.upgrades.earn(isBest ? 50 : 15)
            haptics?.play('win')
            world.confetti?.pop(player.position.clone())
        }
        setTimeout(() => { if(!this.run) this.show() }, 1200)
    }

    update()
    {
        const { run } = this
        if(!run?.isReady)
            return
        const { player, worlds, plane, world, party, physicalVehicle, audio, haptics, stunts, ticker, view, story } = this.game
        // Something else has begun
        if(worlds.current || plane.isActive || party?.isOn || story?.isActive || world.arena?.mode || view.chase.isRacing)
            return this.stop()

        const now = performance.now()
        const { challenge, lights } = run
        if(run.start === null)
        {
            run.text = lights ? `${lights.length} lights` : `${challenge.seconds} seconds`
            if(physicalVehicle.xzSpeed < 1.5 || Math.hypot(player.position.x - run.from.x, player.position.z - run.from.z) < 0.6 && !player.accelerating)
                return
            run.start = now
            run.points = run.air = 0
            audio.groups.get('coin')?.play()
        }
        const time = now - run.start

        if(lights)
        {
            this.mark.rotation.y = ticker.elapsed * 1.6
            this.after.rotation.y = - this.mark.rotation.y
            const light = lights[run.next]
            if(Math.hypot(player.position.x - light.x, player.position.z - light.z) < REACH && Math.abs(player.position.y - light.y) < 7)
            {
                run.next++
                audio.groups.get('coin')?.play()
                haptics?.play('land')
                world.effects.burst('spark', light, 12, 5, 5)
                if(run.next === lights.length)
                    return this.finish(Math.round(time))
                this.place()
            }
            run.text = `${run.next} of ${lights.length} · ${Math.floor(time / 1000)} s`
            if(time > 890000)
                this.stop()
            return
        }

        const left = challenge.seconds - time / 1000
        const isAir = !challenge.show(1000).includes('points')
        if(isAir)
            run.air = Math.max(run.air, stunts.flight?.time ?? 0)
        run.text = `${isAir ? `${run.air.toFixed(2)} s` : `${run.points.toLocaleString('en')} points`} · ${Math.max(0, Math.ceil(left))} s left`
        // The last jump may land
        if(left <= 0 && (!stunts.flight || left < - 5))
        {
            const score = isAir ? Math.round(run.air * 1000) : run.points
            this.finish(score >= (isAir ? 100 : 1) ? score : null)
        }
    }
}
