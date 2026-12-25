import * as THREE from 'three/webgpu'
import { Player } from '../Player.js'
import { clamp } from '../utilities/maths.js'

const START = - 180, FINISH = 180       // Metres along the strip
const LANES = [ - 1.5, 1.5, - 4.5, 4.5, - 7.5, 7.5, - 10.5, 10.5 ]
const LEAST = 4                         // Riders. Computer riders fill the free lanes
const BEAT = 0.25                       // Seconds between two messages of the referee
const STEP = 1 / 120
const TOPS = [ 11, 19, 27.5, 37, 50 ]   // Speed at the top of each gear, in m/s
const PULL = [ 8.4, 7, 5.8, 4.9, 3.9 ]  // How hard each gear pulls
const GREEN = [ 0.74, 0.78, 0.8, 0.82 ] // Revs where the green part of the bar begins, for each gear
const PERFECT = 0.89, LIMIT = 0.985     // Best moment, and where the engine stops pulling
const NITRO = 1.9                       // Seconds
const FOUL = 0.9                        // Seconds lost by starting too early
const BOTS = [ { name: 'Turbo', colour: 0, skill: 0.88 }, { name: 'Pixel', colour: 4, skill: 0.75 }, { name: 'Sandy', colour: 2, skill: 0.5 } ]
const STORAGE_KEY = 'ride-drag'
const PLACES = [ '1st', '2nd', '3rd' ]

// The same numbers on every device, from the seed of the round
const getRandom = (seed) => () =>
{
    seed = seed + 0x6d2b79f5 | 0
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed)
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
    return ((t ^ t >>> 14) >>> 0) / 4294967296
}

/**
 * Midnight drag race: 360 metres straight ahead, with one button. Start at green, then change gear in the green of the bar.
 * Everybody runs on their own clock from the same start, and tells the others only the time at the line, so a slow
 * connection never costs a win. One of the players is the referee, as in Crown.js, and says when a round begins and ends.
 */
export class Drag
{
    constructor(party)
    {
        this.party = party
        this.game = party.game
        this.world = null
        this.best = null
        try { this.best = parseFloat(localStorage.getItem(STORAGE_KEY)) || null } catch(error) {}
        this.place = new THREE.Vector3()
        this.turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI)
        this.setHud()

        const { inputs } = this.game
        inputs.addActions([
            { name: 'dragShift', categories: [ 'wandering', 'racing' ], keys: [ 'Keyboard.Space', 'Keyboard.Enter', 'Keyboard.KeyE', 'Keyboard.ArrowUp', 'Keyboard.KeyW', 'Gamepad.cross' ] },
            { name: 'dragNitro', categories: [ 'wandering', 'racing' ], keys: [ 'Keyboard.ShiftLeft', 'Keyboard.ShiftRight', 'Keyboard.KeyX', 'Gamepad.circle' ] }
        ])
        inputs.events.on('dragShift', (action) => { if(action.active) this.press() })
        inputs.events.on('dragNitro', (action) => { if(action.active) this.fire() })
    }

    get me()
    {
        return this.party.link.me?.number ?? 0
    }

    setHud()
    {
        const element = this.element = document.createElement('div')
        element.className = 'drag'
        element.innerHTML = /* html */`
            <div class="lights" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
            <div class="way" aria-hidden="true"></div>
            <div class="dash">
                <div class="gear"><span>Gear</span><strong>N</strong></div>
                <div class="revs" aria-hidden="true"><div class="zone"></div><div class="fill"></div><div class="needle"></div></div>
                <div class="speed"><strong>0</strong><span>km/h</span></div>
            </div>
            <p class="tip" role="status"></p>
            <button class="nitro" aria-label="Nitro"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><g transform="rotate(32 12 12)"><rect x="7.500" y="7.500" width="9" height="13.500" rx="3.500"/><path d="M10 7.500V5h4v2.500M12 5V2.500M9.800 2.500h4.400"/><path fill="currentColor" stroke="none" d="M13 9.800l-3.400 4.900h2.200l-.8 4 3.500-5.200h-2.300z"/></g></svg><span class="key">Shift</span></button>
            <button class="shift"><strong>Start</strong><span class="key">Space</span></button>`
        this.game.domElement.append(element)
        const get = (selector) => element.querySelector(selector)
        this.ui = { lights: [ ...element.querySelectorAll('.lights i') ], way: get('.way'), gear: get('.gear strong'), zone: get('.zone'), fill: get('.fill'), needle: get('.needle'), speed: get('.speed strong'), tip: get('.tip'), nitro: get('.nitro'), shift: get('.shift'), label: get('.shift strong') }
        this.shown = {}
        const bind = (button, action) =>
        {
            button.addEventListener('pointerdown', (event) => { event.preventDefault(); event.stopPropagation(); action() })
            button.addEventListener('contextmenu', (event) => { event.preventDefault() })
            button.addEventListener('keydown', (event) => { event.preventDefault() })
        }
        bind(this.ui.shift, () => { this.press() })
        bind(this.ui.nitro, () => { this.fire() })
        // On phones the whole picture is the button
        this.game.canvasElement.addEventListener('pointerdown', () => { if(this.world) this.press() })
    }

    // Only writes what changed
    show(name, value, write)
    {
        if(this.shown[name] === value)
            return
        this.shown[name] = value
        write(value)
    }

    /**
     * In and out
     */
    begin(world)
    {
        this.world = world
        this.age = 0
        this.sent = 0
        this.isReferee = false
        this.heard = null
        this.wantsAgain = false
        this.phase = 'wait'
        this.time = 0
        this.round = 0
        this.lanes = []
        this.runners = []
        this.results = new Map()
        this.lit = - 1
        this.engine = this.game.player.engine
        this.element.classList.add('is-visible')
        document.documentElement.classList.add('is-drag')
        this.tip('Start at green, then change gear in the green of the bar')
    }

    end()
    {
        this.world = null
        this.clearBots()
        this.ui.way.replaceChildren()
        this.element.classList.remove('is-visible', 'is-over')
        document.documentElement.classList.remove('is-drag')
        if(this.engine)
            this.engine.forced = null
        this.game.player.state = Player.STATE_DEFAULT
    }

    clearBots()
    {
        for(let i = 1; i <= BOTS.length; i++)
            this.party.removeRider(`drag-${i}`)
    }

    tip(text)
    {
        this.show('tip', text, (value) => { this.ui.tip.textContent = value })
    }

    // Everybody on the strip, by number. Not who left the tab open somewhere behind
    getHumans()
    {
        const { party } = this
        const humans = [ { number: this.me, name: 'You', isMe: true } ]
        for(const peer of party.link.peers.values())
        {
            const rider = party.riders.get(peer.id)
            if(peer.isOpen && rider?.isKnown && performance.now() / 1000 - rider.samples.at(- 1).time < 3 && !rider.isFlying && party.getWorldName(rider) === 'drag')
                humans.push({ number: peer.number, name: peer.name, rider })
        }
        return humans.sort((a, b) => a.number - b.number)
    }

    /**
     * A round
     */
    start(seed, lanes, time)
    {
        const random = getRandom(seed)
        this.phase = 'race'
        this.seed = seed
        this.lanes = lanes
        this.clock = time
        this.done = 0           // Steps are done up to here: who hears late catches up
        this.lit = - 1
        // Nobody can learn the moment by heart
        this.green = 3.4 + random() * 0.9
        this.results = new Map()
        this.isTold = false
        this.game.worlds.hideCard()
        this.element.classList.remove('is-over')
        this.game.worlds.hud.element.classList.add('is-visible')
        this.runners = []
        lanes.forEach((number, index) =>
        {
            const runner = { number, lane: LANES[index], x: START, v: 0, gear: 0, shift: 0, boost: 0, nitro: NITRO, reaction: null, start: null, time: null, foul: false, isMe: number === this.me }
            if(number < 0)
            {
                const { skill } = BOTS[- 1 - number]
                const miss = () => (random() + random() - 1) * (1 - skill)
                runner.plan = { start: this.green + 0.22 + random() * 0.12 + (1 - skill) * 0.4, shifts: GREEN.map(() => clamp(0.9 + miss() * 0.34, 0.6, 1.2)), nitro: 1 + Math.floor(random() * 3) }
                runner.start = runner.plan.start
            }
            if(runner.isMe || runner.plan)
                this.runners.push(runner)
        })
        this.mine = this.runners.find(({ isMe }) => isMe) ?? null
        this.put(this.mine?.x ?? START, this.mine?.lane ?? 13)
        this.setWay()
        this.tip(this.mine ? 'Wait for green' : 'You ride in the next race')
        this.world.setLights(- 1)
    }

    // One small dot for each rider, on the way to the line
    setWay()
    {
        this.dots = new Map()
        this.ui.way.replaceChildren(...this.lanes.map((number) =>
        {
            const dot = document.createElement('i')
            dot.classList.toggle('is-me', number === this.me)
            this.dots.set(number, dot)
            return dot
        }))
    }

    press()
    {
        const { mine } = this
        if(!this.world || this.game.worlds.isMoving)
            return
        if(this.phase !== 'race' || !mine || mine.time !== null)
            return
        if(mine.start === null)
        {
            if(this.clock < this.green - 1.8)
                return
            if(this.clock < this.green)
            {
                mine.foul = true
                mine.start = this.green + FOUL
                mine.reaction = null
                this.world.say('Too early!', 1.2)
                this.game.audio.groups.get('alarm')?.play(this.game.player.position.clone())
                return
            }
            mine.start = this.clock
            mine.reaction = this.clock - this.green
            this.world.say(mine.reaction < 0.2 ? 'Perfect start!' : mine.reaction < 0.4 ? 'Good start' : `${mine.reaction.toFixed(2)} s`, 0.9)
            if(mine.reaction < 0.2)
                mine.v += 2
            this.game.haptics?.play('boost')
            return
        }
        this.change(mine)
    }

    change(runner)
    {
        if(runner.gear >= TOPS.length - 1 || runner.shift > 0 || this.clock < runner.start)
            return
        const revs = runner.v / TOPS[runner.gear]
        const isPerfect = revs >= PERFECT && revs < LIMIT, isGood = revs >= GREEN[runner.gear]
        runner.gear ++
        runner.shift = isPerfect ? 0.07 : isGood ? 0.16 : 0.42
        if(isPerfect)
            runner.v += 1.1
        if(!runner.isMe)
            return
        this.tip(isPerfect ? 'Perfect!' : isGood ? 'Good' : 'Too early: wait for the green')
        this.element.classList.remove('is-perfect')
        if(isPerfect)
        {
            void this.element.offsetWidth
            this.element.classList.add('is-perfect')
        }
        this.game.audio.groups.get(isPerfect ? 'boostPad' : 'click')?.play()
        this.game.audio.groups.get('enginePop')?.playRandomNext()
        this.game.haptics?.play(isPerfect ? 'boost' : 'land')
        this.lift = isPerfect ? 0.2 : 0.09
    }

    fire(runner = this.mine)
    {
        if(!this.world || this.phase !== 'race' || !runner || runner.nitro <= 0 || runner.boost > 0 || runner.time !== null || runner.start === null || this.clock < runner.start)
            return
        runner.boost = runner.nitro
        runner.nitro = 0
        if(!runner.isMe)
            return
        this.game.audio.groups.get('boostPad')?.play()
        this.game.haptics?.play('boost')
        this.lift = 0.3
    }

    // One fixed step: the same on slow and fast devices
    step(runner, now)
    {
        if(runner.start === null || now < runner.start)
            return
        if(runner.time !== null)
        {
            runner.v = Math.max(0, runner.v - 15 * STEP)
            runner.x += runner.v * STEP
            return
        }
        const { plan } = runner
        const revs = runner.v / TOPS[runner.gear]
        if(plan)
        {
            if(runner.gear < TOPS.length - 1 && runner.shift <= 0)
            {
                const wanted = plan.shifts[runner.gear]
                plan.late = revs >= LIMIT ? (plan.late ?? 0) + STEP : 0
                if(revs >= wanted || plan.late > Math.max(0, wanted - LIMIT) * 2)
                    this.change(runner)
            }
            if(runner.gear === plan.nitro + 1)
                this.fire(runner)
        }
        let pull = 0
        if(runner.shift > 0)
            runner.shift -= STEP
        else if(revs < 1)
            pull = PULL[runner.gear] * (revs < 0.45 ? 0.5 + revs * 1.1 : 1 - Math.max(0, revs - 0.93) * 3)
        if(runner.boost > 0)
        {
            runner.boost -= STEP
            pull += 6.5
        }
        // Too fast for the gear without nitro: the engine holds back
        else if(revs > 1.01)
            pull = - 3
        runner.v = Math.min(runner.v + pull * STEP, TOPS[runner.gear] * (runner.boost > 0 ? 1.16 : 1.06) + 0.5)
        runner.x += runner.v * STEP
        if(runner.x >= FINISH)
        {
            runner.time = now - this.green - (runner.x - FINISH) / Math.max(1, runner.v)
            this.finish(runner)
        }
    }

    finish(runner)
    {
        this.results.set(runner.number, { time: runner.time, reaction: runner.reaction })
        this.firstFinish ??= this.clock
        if(!runner.isMe)
            return
        this.party.link.me && this.party.link.say({ e: 'drag-done', d: this.seed, t: Math.round(runner.time * 1000), q: Math.round((runner.reaction ?? 9) * 1000) })
        const place = this.getOrder().findIndex(({ number }) => number === this.me)
        this.world.say(place === 0 ? 'First!' : PLACES[place] ?? `${place + 1}th`, 2)
        this.tip(`${runner.time.toFixed(3)} s`)
        this.isRecord = !this.best || runner.time < this.best
        if(this.isRecord)
        {
            this.best = runner.time
            try { localStorage.setItem(STORAGE_KEY, runner.time.toFixed(3)) } catch(error) {}
        }
        this.game.upgrades.earn(place === 0 ? 45 : 15)
        this.game.haptics?.play('win')
        if(place === 0)
        {
            this.game.audio.groups.get('fanfare')?.play()
            this.game.world.confetti?.pop(this.game.player.position.clone())
        }
    }

    getOrder()
    {
        return this.lanes.map((number) => ({ number, ...this.results.get(number) })).sort((a, b) => (a.time ?? 1e3) - (b.time ?? 1e3))
    }

    getName(number)
    {
        if(number === this.me)
            return 'You'
        if(number < 0)
            return BOTS[- 1 - number]?.name ?? 'Rider'
        return [ ...this.party.link.peers.values() ].find(peer => peer.number === number)?.name ?? 'Left'
    }

    /**
     * Referee
     */
    again()
    {
        if(this.phase !== 'over')
            return this.tip('Wait for the others')
        if(this.isReferee)
            this.wantsAgain = true
        else
        {
            this.party.link.say({ e: 'drag-again' })
            this.tip('Getting ready')
        }
    }

    referee(delta, humans)
    {
        this.time += delta
        const isReady = this.phase === 'wait' && this.time > (this.isWaiting && humans.length < 2 ? 9 : humans.length > 1 ? 4 : 0.6)
        if(isReady || this.phase === 'over' && this.wantsAgain)
        {
            const lanes = humans.slice(0, LANES.length).map(({ number }) => number)
            for(let i = 1; lanes.length < LEAST; i++)
                lanes.push(- i)
            this.round ++
            this.firstFinish = null
            this.start(Math.floor(Math.random() * 1e9), lanes, 0)
            this.sent = 0
        }
        else if(this.phase === 'race')
        {
            const here = new Set(humans.map(({ number }) => number))
            const isDone = this.lanes.every((number) => this.results.has(number) || number >= 0 && !here.has(number))
            const isLate = this.firstFinish !== null && this.clock > this.firstFinish + 12 || this.clock > this.green + 45
            if(isDone || isLate)
            {
                this.phase = 'over'
                this.sent = 0
            }
        }
        this.wantsAgain = false
        if((this.sent -= delta) <= 0 && this.party.isOn)
        {
            this.sent = BEAT
            this.party.link.say({ e: 'drag', p: this.phase, t: Math.round((this.phase === 'race' ? this.clock : 0) * 1000) / 1000, d: this.seed ?? 0, l: this.lanes })
        }
    }

    hear(number, message)
    {
        if(!this.world)
            return
        const { d, t, l, p, q } = message
        if(message.e === 'drag-again')
        {
            if(this.isReferee && this.phase === 'over')
                this.wantsAgain = true
        }
        else if(message.e === 'drag-done')
        {
            if(d === this.seed && this.lanes.includes(number) && Number.isFinite(t) && t > 5000 && t < 90000)
            {
                this.results.set(number, { time: t / 1000, reaction: Number.isFinite(q) && q < 9000 ? q / 1000 : null })
                this.firstFinish ??= this.clock
            }
        }
        else
        {
            // The lowest number decides, also when two believe it's them
            if(this.isReferee && number > this.me || ![ 'wait', 'race', 'over' ].includes(p) || !Number.isInteger(d) || !Number.isFinite(t) || t < 0 || !Array.isArray(l) || l.length > LANES.length || !l.every(Number.isInteger) || new Set(l).size !== l.length || l.some(lane => lane < - BOTS.length))
                return
            this.heard = { number, time: performance.now() }
            if(p === 'race' && (d !== this.seed || this.phase !== 'race'))
            {
                this.firstFinish = null
                this.start(d, l, t)
            }
            else if(p === 'over' && this.phase === 'race' && d === this.seed)
                this.phase = 'over'
            else if(p === 'wait' && this.phase !== 'wait')
            {
                this.phase = 'wait'
                this.time = 0
            }
        }
    }

    /**
     * Each image
     */
    // The bike on its lane. The physics only keeps it on the wheels
    put(x, lane, isJump = true)
    {
        const { game, world, place } = this
        place.copy(world.at(x, 1.2, lane))
        if(isJump)
        {
            game.physicalVehicle.moveTo(place.clone(), Math.PI)
            game.view.focusPoint.isTracking = true
            game.view.focusPoint.smoothedPosition.set(place.x, game.view.focusPoint.smoothedPosition.y, place.z)
            game.view.chase.face(Math.PI)
        }
    }

    update(delta)
    {
        const { party, game } = this
        const now = performance.now()
        // Back from another tab: somebody else may have gone on
        if(now - (this.lastUpdate ?? now) > 2000 && party.isOn)
        {
            this.isReferee = false
            this.age = 0
        }
        this.lastUpdate = now
        this.age += delta
        game.player.state = Player.STATE_LOCKED

        const humans = this.getHumans()
        const isFirst = humans[0].isMe
        const isQuiet = !this.heard || now - this.heard.time > 1500
        const was = this.isReferee
        this.isReferee = isFirst && (was || this.age > (party.link.peers.size ? 1.6 : 0.2)) && (humans.length === 1 || isQuiet || was || this.heard.number > this.me)

        // Time runs on, also behind the loading screen of a friend
        if(this.phase !== 'wait')
        {
            this.clock += delta
            for(; this.done < this.clock; this.done += STEP)
                for(const runner of this.runners)
                    this.step(runner, this.done)
        }
        if(this.isReferee && !game.worlds.isMoving)
            this.referee(delta, humans)
        this.ride(delta)
        this.showBots()
        this.showLights()
        this.showDash()
        if(this.phase === 'over' && !this.isTold)
        {
            this.isTold = true
            this.tell()
        }
    }

    ride(delta)
    {
        const { game, mine } = this
        // Before the first round everybody already stands on a lane, who came too late stands at the side
        const waiting = this.phase === 'wait' ? LANES[this.getHumans().findIndex(({ isMe }) => isMe)] : undefined
        const runner = mine ?? { x: waiting === undefined ? START - 6 : START, lane: waiting ?? 13, v: 0, gear: 0 }
        const { body } = game.physicalVehicle.chassis.physical
        const { x, z } = this.world.at(runner.x, 0, runner.lane)
        const y = clamp(body.translation().y, 0.4, 1.6)
        body.setTranslation({ x, y, z }, true)
        body.setLinvel({ x: - runner.v / 2, y: clamp(body.linvel().y, - 2, 1), z: 0 }, true)
        body.setAngvel({ x: 0, y: 0, z: 0 }, true)
        body.setRotation(this.turn, true)

        // Front wheel up after the start, a perfect shift and the nitro
        const isGoing = mine && mine.start !== null && this.clock >= mine.start && mine.time === null
        if(isGoing && mine.v < 6)
            this.lift = Math.max(this.lift ?? 0, 0.24)
        this.lift = Math.max(0, (this.lift ?? 0) - delta * 0.42)
        this.pitch = (this.pitch ?? 0) + (this.lift - (this.pitch ?? 0)) * Math.min(1, delta * 9)
        const chassis = game.world.visualVehicle?.parts.chassis
        if(chassis && this.pitch > 0.002)
        {
            chassis.rotateZ(this.pitch)
            chassis.position.y += Math.sin(this.pitch) * 0.55
        }

        const revs = isGoing ? runner.v / TOPS[runner.gear] : 0
        const isWaiting = this.phase === 'race' && mine?.start === null && this.clock > this.green - 1.8
        const { engine } = this
        engine.forced ??= {}
        engine.forced.throttle = isGoing && runner.shift <= 0 ? 1 : isWaiting ? 0.6 : 0.05
        engine.forced.rpm = isGoing ? 2900 + Math.max(0.22, Math.min(revs, 1.05)) * 7900 : isWaiting ? 5200 + Math.sin(this.clock * 9) * 900 : runner.v > 1 ? 3600 : 1900

        // Fire behind the bikes with nitro
        this.fireTime = (this.fireTime ?? 0) - delta
        if(this.fireTime <= 0)
        {
            this.fireTime = 0.05
            for(const item of this.runners)
                if(item.boost > 0)
                    game.world.effects.burst('boost', this.world.at(item.x - 1.1, 0.75, item.lane), 2, 1.5, 0.5, 0.8)
                else if(item.start !== null && this.clock > item.start && this.clock < item.start + 0.7)
                    game.world.effects.burst('smoke', this.world.at(item.x - 0.9, 0.2, item.lane), 1, 1.2, 0.8, 0.8)
        }
    }

    showBots()
    {
        const { party } = this
        for(let i = 1; i <= BOTS.length; i++)
        {
            const id = `drag-${i}`
            const runner = this.phase === 'wait' ? { x: START, lane: LANES[Math.max(1, this.getHumans().length) - 1 + i] } : this.runners.find(({ number }) => number === - i)
            if(!runner || runner.lane === undefined || this.phase === 'wait' && this.getHumans().length - 1 + i >= LEAST)
            {
                party.removeRider(id)
                continue
            }
            if(!party.riders.has(id))
                party.addRider({ id, name: BOTS[i - 1].name, colour: BOTS[i - 1].colour }, true)
            const rider = party.riders.get(id)
            rider.direct ??= { position: new THREE.Vector3(), quaternion: this.turn }
            rider.direct.position.copy(this.world.at(runner.x, 0.87, runner.lane))
            rider.isKnown = true
        }
    }

    // Three amber lights, then green
    showLights()
    {
        let lit = - 1
        if(this.phase === 'race')
        {
            const left = this.green - this.clock
            lit = left > 1.8 ? - 1 : left > 1.2 ? 0 : left > 0.6 ? 1 : left > 0 ? 2 : 3
            if(this.mine?.foul && lit === 3 && this.clock < this.mine.start)
                lit = 4
        }
        if(lit === this.lit)
            return
        this.lit = lit
        this.world.setLights(lit)
        this.ui.lights.forEach((light, i) => { light.className = lit === 4 && i === 3 ? 'is-red' : i === 3 && lit === 3 ? 'is-green' : i < 3 && lit < 3 && i <= lit ? 'is-amber' : '' })
        if(lit >= 0 && lit < 3)
            this.game.audio.groups.get('click')?.play()
        if(lit === 3)
        {
            this.game.audio.groups.get('whistle')?.play(this.game.player.position.clone())
            if(this.mine && this.mine.start === null)
                this.tip('Go!')
        }
    }

    showDash()
    {
        const { ui, mine, phase } = this
        const isGoing = mine && phase === 'race' && mine.start !== null && this.clock >= mine.start
        const gear = isGoing ? mine.gear : 0
        const revs = isGoing ? clamp(mine.v / TOPS[gear], 0, 1.04) : phase === 'race' && this.clock > this.green - 1.8 ? 0.45 + Math.sin(this.clock * 9) * 0.05 : 0.12
        const isLast = gear === TOPS.length - 1
        const isIn = isGoing && !isLast && revs >= GREEN[gear] && revs < LIMIT
        this.show('gear', isGoing ? String(gear + 1) : 'N', (value) => { ui.gear.textContent = value })
        this.show('speed', Math.round((mine?.v ?? 0) * 3.6), (value) => { ui.speed.textContent = value })
        this.show('zone', isLast ? 1 : GREEN[gear], (value) => { ui.zone.style.left = `${value / 1.04 * 100}%`; ui.zone.style.opacity = value === 1 ? 0 : 1 })
        this.show('revs', Math.round(revs * 400), () =>
        {
            ui.fill.style.transform = `scaleX(${revs / 1.04})`
            ui.needle.style.transform = `translateX(${revs / 1.04 * 100}%)`
        })
        this.show('in', isIn, (value) => { this.element.classList.toggle('is-in', value) })
        this.show('late', !!(isGoing && !isLast && revs >= LIMIT && mine.time === null), (value) => { this.element.classList.toggle('is-late', value) })
        this.show('label', isGoing ? isLast ? 'Hold on' : 'Shift' : 'Start', (value) => { ui.label.textContent = value })
        this.show('nitro', !!(isGoing && mine.nitro > 0 && mine.time === null), (value) => { ui.nitro.classList.toggle('is-empty', !value) })
        this.show('goal', this.best ? `Best ${this.best.toFixed(3)} s` : '360 metres', (value) => { this.game.worlds.hud.goal.textContent = value })

        if(!this.dots)
            return
        for(const [ number, dot ] of this.dots)
        {
            const runner = this.runners.find(item => item.number === number)
            let x = runner?.x
            if(x === undefined)
            {
                const peer = [ ...this.party.link.peers.values() ].find(item => item.number === number)
                const rider = peer && this.party.riders.get(peer.id)
                x = rider?.isKnown ? this.world.origin.x - rider.position.x : START
            }
            const at = Math.round(clamp((x - START) / (FINISH - START), 0, 1) * 500) / 5
            if(dot.at !== at)
            {
                dot.at = at
                dot.style.left = `${at}%`
            }
        }
    }

    tell()
    {
        const { worlds } = this.game
        const order = this.getOrder()
        const place = order.findIndex(({ number }) => number === this.me)
        const mine = order[place]
        const { seed } = this
        setTimeout(() =>
        {
            if(this.phase !== 'over' || this.seed !== seed || !this.world)
                return
            this.element.classList.add('is-over')
            worlds.showCard({
                title: place === 0 && mine.time ? 'You win!' : place < 0 ? 'Race over' : `${this.getName(order[0].number)} wins`,
                text: !mine ? 'You ride in the next one.' : !mine.time ? 'Start when the light turns green, then change gear in the green of the bar.' : this.isRecord ? `New best time: ${mine.time.toFixed(3)} s` : `Your best time: ${this.best.toFixed(3)} s`,
                facts: order.map(({ number, time, reaction }, index) => [ `${index + 1}. ${this.getName(number)}`, time ? `${time.toFixed(3)} s${reaction != null ? ` · start ${reaction.toFixed(2)} s` : ''}` : 'Not finished' ]),
                buttons: [ { label: 'Race again', isMain: true, action: () => { this.again() } }, { label: 'Leave', action: () => { worlds.leave() } } ],
                isGold: place === 0 && !!mine?.time
            })
            this.isRecord = false
        }, 1300)
    }
}
