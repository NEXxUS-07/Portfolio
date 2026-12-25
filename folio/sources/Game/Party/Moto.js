import * as THREE from 'three/webgpu'
import { Player } from '../Player.js'
import { clamp } from '../utilities/maths.js'
import { PARTS, POINTS, RIVALS, TRACKS, WORLD_NAMES } from '../../data/championship.js'
import { BikeParts } from '../World/BikeParts.js'

const STORAGE_KEY = 'ride-moto'
const MOST = 8, LEAST = 6               // Riders. Rivals fill the free places
const STEP = 1 / 60
const BEAT = 0.25                       // Seconds between two messages of the referee
const GREEN = 4                         // Seconds from the grid to the start
const FALL = 39                         // The bike falls this fast
const HEIGHT = 0.87                     // From the middle of a bike to the ground
const NITRO = 2.6                       // Seconds of a full tank
const LATE = 35                         // Seconds everybody gets after the winner
const PLACES = [ '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th' ]

// The same numbers on every device, from the seed of the race
const getRandom = (seed) => () =>
{
    seed = seed + 0x6d2b79f5 | 0
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed)
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
    return ((t ^ t >>> 14) >>> 0) / 4294967296
}
const getTime = (seconds) => `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(1).padStart(4, '0')}`

/**
 * Motocross Championship: six races on six tracks (Worlds/Motocross.js), points for each place, a podium after each race.
 * The rivals ride on the same fixed steps from the same seed on every device, so nothing about them has to be sent. Alone
 * they also wait a little for who falls behind. With friends one of the players is the referee, as in Drag.js.
 * Alone the season is kept for the next visit. A room has a season of its own, with the same bike for all.
 */
export class Moto
{
    constructor(party)
    {
        this.party = party
        this.game = party.game
        this.world = null
        this.room = null                // Season of the room: { round, points }
        this.season = { round: 0, points: {}, parts: [], best: {}, titles: 0 }
        try
        {
            const saved = JSON.parse(localStorage.getItem(STORAGE_KEY))
            if(saved && Number.isInteger(saved.round) && saved.round >= 0 && saved.round < TRACKS.length)
                Object.assign(this.season, saved)
        }
        catch(error) {}
        this.nitro = 1
        this.turn = new THREE.Quaternion()
        this.euler = new THREE.Euler(0, 0, 0, 'YZX')
        this.setHud()
    }

    get me()
    {
        return this.party.link.me?.number ?? 0
    }

    get isRoom()
    {
        return !!this.room
    }

    get state()
    {
        return this.room ?? this.season
    }

    get round()
    {
        return this.state.round
    }

    save()
    {
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.season)) } catch(error) {}
    }

    /**
     * Screen
     */
    setHud()
    {
        const element = this.element = document.createElement('div')
        element.className = 'moto'
        element.innerHTML = /* html */`
            <div class="place"><strong></strong><span></span></div>
            <div class="tank" aria-hidden="true"><i></i></div>
            <svg class="plan" aria-hidden="true"><path class="road"/><path class="line"/><g></g></svg>`
        this.game.domElement.append(element)
        const get = (selector) => element.querySelector(selector)
        this.ui = { place: get('.place strong'), of: get('.place span'), tank: get('.tank'), fill: get('.tank i'), plan: get('.plan'), road: get('.road'), line: get('.line'), dots: get('g') }
        // The six races, above the list of a card
        this.calendar = document.createElement('div')
        this.calendar.className = 'moto-calendar'
        this.game.worlds.hud.facts.before(this.calendar)
        this.shown = {}
    }

    // Only writes what changed
    show(name, value, write)
    {
        if(this.shown[name] === value)
            return
        this.shown[name] = value
        write(value)
    }

    setPlan()
    {
        const { line } = this.world
        const points = Array.from({ length: Math.ceil(line.length / 5) }, (_, i) => `${line.x[i * 5].toFixed(1)} ${line.z[i * 5].toFixed(1)}`)
        const path = `M${points.join('L')}Z`
        this.ui.plan.setAttribute('viewBox', '-76 -52 152 102')
        this.ui.road.setAttribute('d', path)
        this.ui.line.setAttribute('d', path)
    }

    setDots()
    {
        this.dots = new Map()
        this.ui.dots.replaceChildren(...[ ...this.lanes ].sort((a, b) => (a === this.me) - (b === this.me)).map((number) =>
        {
            const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle')
            dot.setAttribute('r', number === this.me ? 7 : 5)
            dot.setAttribute('class', number === this.me ? 'is-me' : '')
            if(number < 0)
                dot.style.fill = RIVALS[- 1 - number].main
            this.dots.set(number, dot)
            return dot
        }))
    }

    showCalendar(isShown = true)
    {
        this.calendar.replaceChildren(...!isShown ? [] : TRACKS.map(({ title, colour }, index) =>
        {
            const item = document.createElement('div')
            item.style.setProperty('--colour', colour)
            item.className = index < this.round ? 'is-done' : index === this.round ? 'is-now' : ''
            const number = document.createElement('b'), name = document.createElement('span')
            number.textContent = index < this.round ? '✓' : index + 1
            name.textContent = title
            item.append(number, name)
            return item
        }))
    }

    /**
     * In and out
     */
    // Which track is next. With friends the season of the room begins
    getWorldName(isRoom)
    {
        if(isRoom)
            this.room ??= { round: 0, points: {} }
        else if(!this.hasFriends())
            this.room = null
        return WORLD_NAMES[this.round]
    }

    hasFriends()
    {
        return [ ...this.party.link.peers.values() ].some(peer => peer.isOpen)
    }

    // Asked by a friend, who is on track number "round"
    join(round)
    {
        this.room = { round: Number.isInteger(round) && round >= 0 && round < TRACKS.length ? round : 0, points: this.room?.points ?? {} }
        this.isWaiting = false
        const { worlds, story } = this.game
        if(!worlds.canMove)
            return
        this.party.stopRace()
        story?.isActive && story.stop()
        worlds.enter(WORLD_NAMES[this.round])
    }

    begin(world)
    {
        clearTimeout(this.timer)
        this.world = world
        this.phase = 'wait'
        this.age = 0
        this.time = 0
        this.sent = 0
        this.isReferee = false
        this.heard = null
        this.wants = null
        this.seed = 0
        this.clock = 0
        this.lanes = []
        this.runners = []
        this.results = new Map()
        this.metres = world.line.start - 3
        this.nitro = 1
        this.isLeaving = false
        world.sounds.setSong('drums', 0.6)
        this.setPlan()
        this.ui.dots.replaceChildren()
        this.dots = new Map()
        this.element.classList.add('is-visible')
        this.element.classList.remove('is-racing')
        document.documentElement.classList.add('is-moto')
        this.wasWaiting = null
        this.setBike(true)
        this.shown = {}
        // After the loading screen
        this.isAsked = false
    }

    end()
    {
        clearTimeout(this.timer)
        this.world = null
        this.clearRivals()
        this.setBike(false)
        this.endPodium()
        this.showCalendar(false)
        this.element.classList.remove('is-visible', 'is-racing')
        document.documentElement.classList.remove('is-moto', 'is-moto-waiting')
        this.game.player.state = Player.STATE_DEFAULT
    }

    clearRivals()
    {
        for(let i = 1; i <= RIVALS.length; i++)
            this.party.removeRider(`moto-${i}`)
    }

    // A racing bike: quick, but not faster than the turns. The parts only count alone
    setBike(isRacing)
    {
        const vehicle = this.game.physicalVehicle
        const { upgrades } = this.game
        upgrades.isHeld = isRacing
        upgrades.apply(true)
        this.usual ??= { topSpeed: vehicle.topSpeed, topSpeedBoost: vehicle.topSpeedBoost, engineForceAmplitude: vehicle.engineForceAmplitude, grip: vehicle.grip }
        Object.assign(vehicle, this.usual)
        this.powers = { grip: 1, power: 1, nitro: 1, refill: 1, guard: 1 }
        if(!isRacing)
            return upgrades.apply()
        if(!this.isRoom)
            for(const part of PARTS)
                if(this.season.parts.includes(part.name))
                    for(const name in this.powers)
                        this.powers[name] *= part[name] ?? 1
        vehicle.topSpeed = 7
        vehicle.topSpeedBoost = 9.5
        vehicle.engineForceAmplitude = this.usual.engineForceAmplitude * this.powers.power
        vehicle.grip = this.usual.grip * 1.15 * this.powers.grip
    }

    // Everybody on this track, by number
    getHumans()
    {
        const { party } = this
        const humans = [ { number: this.me, isMe: true } ]
        for(const peer of party.link.peers.values())
        {
            const rider = party.riders.get(peer.id)
            if(peer.isOpen && rider?.isKnown && rider.samples.length && performance.now() / 1000 - rider.samples.at(- 1).time < 3 && !rider.isFlying && party.getWorldName(rider) === this.world.item.name)
                humans.push({ number: peer.number, name: peer.name, rider })
        }
        return humans.sort((a, b) => a.number - b.number)
    }

    getName(number)
    {
        if(number === this.me)
            return 'You'
        if(number < 0)
            return RIVALS[- 1 - number]?.name ?? 'Rider'
        return [ ...this.party.link.peers.values() ].find(peer => peer.number === number)?.name ?? 'Left'
    }

    /**
     * Before the race
     */
    ask()
    {
        const { worlds } = this.game
        const track = TRACKS[this.round]
        const isFriend = this.isRoom && !this.isReferee
        this.showCalendar()
        const { best } = this.season
        const standing = this.getStanding()
        const facts = this.round > 0 && standing.length ? standing.slice(0, 4).map(({ number, points }, i) => [ `${i + 1}. ${this.getName(number)}`, `${points} points` ])
            : RIVALS.map(({ name, number, text }) => [ `#${number} ${name}`, text ])
        worlds.showCard({
            title: `Race ${this.round + 1} of ${TRACKS.length}: ${track.title}`,
            text: `${track.place}, ${track.laps} laps.${best[track.name] ? ` Your best: ${getTime(best[track.name])}.` : ' Jumps and blue cans fill your nitro.'}${isFriend ? ' Waiting for the start.' : ''}`,
            facts,
            buttons: [ { label: isFriend ? 'Ready' : 'Start the race', isMain: true, action: () => { this.wants = 'race'; this.party.isOn && this.party.link.say({ e: 'moto-want', w: 'race' }) } }, { label: 'Leave', action: () => { worlds.leave() } } ]
        })
    }

    getStanding()
    {
        return Object.entries(this.state.points).map(([ number, points ]) => ({ number: this.isRoom ? + number : number === 'me' ? this.me : + number, points })).sort((a, b) => b.points - a.points || b.number - a.number)
    }

    // Two rows of four behind the gate
    getGrid(index)
    {
        return { metres: this.world.line.start - 3 - Math.floor(index / 4) * 3.4, lane: [ - 1.3, 1.3, - 3.9, 3.9 ][index % 4] }
    }

    start(seed, lanes, time)
    {
        const { line } = this.world
        clearTimeout(this.timer)
        this.phase = 'race'
        this.seed = seed
        this.lanes = lanes
        this.clock = time
        this.done = 0           // Steps are done up to here: who hears late catches up
        this.count = null
        this.results = new Map()
        this.firstFinish = null
        this.isTold = false
        this.wants = null
        this.total = this.world.track.laps * line.length
        this.endPodium()
        this.world.cup.visible = false
        this.world.setGateDown(false)
        this.world.cheer.value = 0.6
        this.world.sounds.setSong('drums')
        this.placed = null
        this.game.worlds.hideCard()
        this.showCalendar(false)
        this.game.worlds.hud.element.classList.add('is-visible')
        const random = getRandom(seed)
        this.runners = []
        lanes.forEach((number, index) =>
        {
            if(number >= 0)
                return
            const rival = RIVALS[- 1 - number], grid = this.getGrid(index)
            this.runners.push({
                number, rival, metres: grid.metres, lane: grid.lane, v: 0, y: null, vy: 0, time: null, rest: 0, side: 0, wish: grid.lane, change: 0,
                random: getRandom(seed + number * 7919), go: GREEN + rival.start + random() * 0.25,
                skill: rival.skill * (rival.home === this.round ? 1.02 : 1) * (0.985 + random() * 0.03)
            })
        })
        const mine = lanes.indexOf(this.me)
        this.isRiding = mine >= 0
        this.mine = { time: null, lap: 1 }
        this.metres = line.start - 3
        this.lost = this.still = this.wrong = 0
        this.pressed = null
        this.nitro = 0.6
        this.air = 0
        this.setBike(true)
        if(this.isRiding)
        {
            const grid = this.getGrid(mine)
            this.metres = grid.metres
            this.put(grid.metres, grid.lane)
        }
        this.setDots()
        this.element.classList.toggle('is-racing', this.isRiding)
        this.shown = {}
    }

    // The bike on the track, looking ahead
    put(metres, lane = 0)
    {
        const { game, world } = this
        const { x, z, angle } = world.line.at(metres, lane)
        const place = world.at(x, world.line.getHeight(metres, lane) + 1.05, z), yaw = Math.PI - angle
        this.hold = place.clone()
        game.physicalVehicle.moveTo(place, yaw)
        const { focusPoint, chase } = game.view
        focusPoint.isTracking = true
        focusPoint.smoothedPosition.set(place.x, focusPoint.smoothedPosition.y, place.z)
        chase.face(yaw)
    }

    /**
     * Rivals: one fixed step, the same on slow and fast devices
     */
    step(runner, now)
    {
        const { line } = this.world
        if(now < runner.go)
            return
        const { random } = runner
        const isOver = runner.time !== null
        let wanted = line.read(line.speed, runner.metres + 5) * 0.98 * runner.skill
        // Alone: those ahead wait a little, those behind push. Friends all see the same race
        if(!this.isRoom && this.isRiding && this.mine.time === null)
            wanted *= 1 + clamp((this.metres - runner.metres) * 0.0032, - 0.13, 0.07)
        if(isOver)
            wanted = 9
        if(runner.rest > 0)
        {
            runner.rest -= STEP
            wanted *= 0.5
        }
        // No drive in the air
        const isDown = runner.vy === 0
        if(isDown)
            runner.v += clamp(wanted - runner.v, - 16 * STEP, 10.5 * STEP)
        runner.metres += runner.v * STEP

        // Inside of the turns, sometimes somewhere else, and never into each other
        if((runner.change -= STEP) < 0)
        {
            runner.change = 1.2 + random() * 2.5
            runner.wish = (random() * 2 - 1) * 3
        }
        const bend = line.read(line.bend, runner.metres + 9)
        let lane = clamp(bend * 34, - 2.8, 2.8) + runner.wish * (1 - Math.min(0.75, Math.abs(bend) * 9))
        for(const other of this.runners)
        {
            const ahead = other.metres - runner.metres, aside = other.lane - runner.lane
            if(other !== runner && Math.abs(ahead) < 3.4 && Math.abs(aside) < 1.5)
                lane = runner.lane + ((aside || other.number - runner.number) > 0 ? - 1.6 : 1.6)
        }
        const side = clamp(clamp(lane, - 4.1, 4.1) - runner.lane, - 1, 1) * 2.6
        runner.side += (side - runner.side) * STEP * 5
        if(isDown)
            runner.lane += runner.side * STEP

        // Over the ground, and off it where the ground falls away
        const ground = line.getHeight(runner.metres, runner.lane)
        const before = runner.y ?? ground
        if(isDown && before - ground < runner.v * STEP * 0.12)
        {
            runner.rise = (ground - before) / STEP
            runner.y = ground
        }
        else
        {
            if(isDown)
                runner.vy = clamp(runner.rise ?? 0, 0, 9) + 0.001
            runner.vy -= FALL * STEP
            runner.y = before + runner.vy * STEP
            if(runner.y <= ground)
            {
                runner.y = ground
                runner.vy = 0
                runner.rise = 0
                // Not every landing is a good one
                if(random() < 0.05)
                    runner.rest = 0.5
            }
        }
        if(!isOver && runner.metres - line.start >= this.total)
        {
            runner.time = now - GREEN - (runner.metres - line.start - this.total) / Math.max(1, runner.v)
            this.results.set(runner.number, runner.time)
            this.firstFinish ??= now
        }
    }

    showRivals()
    {
        const { party, world, euler } = this
        const waiting = this.phase === 'wait'
        const free = waiting ? clamp(LEAST - this.getHumans().length, 0, RIVALS.length) : 0
        for(let i = 1; i <= RIVALS.length; i++)
        {
            const id = `moto-${i}`
            const runner = waiting ? null : this.runners.find(({ number }) => number === - i)
            if(!runner && (!waiting || i > free))
            {
                party.removeRider(id)
                continue
            }
            if(!party.riders.has(id))
                party.addRider({ id, name: RIVALS[i - 1].name, colour: RIVALS[i - 1].colour }, true)
            const rider = party.riders.get(id)
            if(this.stage)
                continue
            rider.direct ??= { position: new THREE.Vector3(), quaternion: new THREE.Quaternion() }
            const grid = waiting ? this.getGrid(MOST - 1 - i) : null
            const metres = runner?.metres ?? grid.metres, lane = runner?.lane ?? grid.lane
            const { line } = world
            const { x, z, angle } = line.at(metres, lane)
            const y = runner?.y ?? line.getHeight(metres, lane)
            const slope = runner?.vy ? clamp(runner.vy * 0.045, - 0.4, 0.42) : Math.atan2(line.getHeight(metres + 0.8, lane) - line.getHeight(metres - 0.8, lane), 1.6)
            rider.pitch = (rider.pitch ?? 0) + (slope - (rider.pitch ?? 0)) * 0.35
            rider.direct.position.copy(world.at(x, y + HEIGHT, z))
            euler.set(0, Math.PI - angle - Math.atan2(runner?.side ?? 0, Math.max(6, runner?.v ?? 6)), rider.pitch)
            rider.direct.quaternion.setFromEuler(euler)
            rider.isKnown = true
        }
    }

    /**
     * Referee
     */
    referee(delta, humans)
    {
        this.time += delta
        const isAlone = !this.isRoom
        if((this.phase === 'wait' && (this.wants === 'race' || !isAlone && humans.length > 1 && this.time > 25)) || this.phase === 'over' && this.wants === 'again')
        {
            const lanes = humans.slice(0, MOST).map(({ number }) => number)
            const order = RIVALS.map((_, i) => - 1 - i)
            while(lanes.length < LEAST)
                lanes.splice(Math.floor(Math.random() * (lanes.length + 1)), 0, order.shift())
            this.start(Math.floor(Math.random() * 1e9), lanes, 0)
            this.sent = 0
        }
        else if(this.phase === 'race')
        {
            const here = new Set(humans.map(({ number }) => number))
            // Alone nobody has to wait for the last rivals
            if(isAlone && this.mine.time !== null && this.clock > this.mine.time + GREEN + 1.8)
                this.hurry()
            const isDone = this.lanes.every(number => this.results.has(number) || number >= 0 && !here.has(number))
            if(isDone || this.firstFinish !== null && this.clock > this.firstFinish + LATE || this.clock > 420)
            {
                this.finishRace()
                this.sent = 0
            }
        }
        else if(this.phase === 'over' && this.wants === 'next')
            this.go((this.round + 1) % TRACKS.length)
        if((this.sent -= delta) <= 0 && this.party.isOn && this.isRoom && !this.isLeaving)
        {
            this.sent = BEAT
            this.party.link.say({ e: 'moto', p: this.phase, k: this.round, d: this.seed, t: Math.round(this.clock * 1000) / 1000, l: this.lanes, r: this.phase === 'over' ? [ ...this.results ].map(([ number, time ]) => [ number, Math.round(time * 1000) ]) : [], s: Object.entries(this.room.points).map(([ number, points ]) => [ + number, points ]) })
        }
    }

    // The rest of the race, without looking
    hurry()
    {
        for(let i = 0; i < 60 * 120 && this.runners.some(({ time }) => time === null); i++, this.done += STEP)
            for(const runner of this.runners)
                if(runner.time === null)
                    this.step(runner, this.done)
    }

    // To another track. Friends follow when they hear it
    go(round)
    {
        const { worlds } = this.game
        if(this.isLeaving || worlds.isMoving)
            return
        this.isLeaving = true
        if(this.party.isOn && this.isRoom && this.isReferee)
            this.party.link.say({ e: 'moto-go', k: round })
        if(round === 0)
            this.state.points = {}
        this.state.round = round
        this.save()
        this.endPodium()
        this.game.player.state = Player.STATE_DEFAULT
        if(!worlds.enter(WORLD_NAMES[round]))
            this.isLeaving = false
    }

    hear(number, message)
    {
        if(!this.world || !this.isRoom)
            return
        const { d, t, l, p, k, r, s, w } = message
        const isRound = Number.isInteger(k) && k >= 0 && k < TRACKS.length
        if(message.e === 'moto-want')
        {
            if(this.isReferee && [ 'race', 'again', 'next' ].includes(w))
                this.wants ??= w
        }
        else if(message.e === 'moto-done')
        {
            if(d === this.seed && this.lanes.includes(number) && Number.isFinite(t) && t > 15000 && t < 500000)
            {
                this.results.set(number, t / 1000)
                this.firstFinish ??= this.clock
            }
        }
        else if(message.e === 'moto-go')
        {
            if(isRound && !this.isReferee && k !== this.round)
                this.go(k)
        }
        else if(message.e === 'moto')
        {
            // The lowest number decides, also when two believe it's them
            const isPairs = (list) => Array.isArray(list) && list.length <= 24 && list.every(item => Array.isArray(item) && item.length === 2 && item.every(Number.isFinite))
            if(this.isReferee && number > this.me || !isRound || ![ 'wait', 'race', 'over' ].includes(p) || !Number.isInteger(d) || !Number.isFinite(t) || t < 0 || t > 600 || !isPairs(r) || !isPairs(s) || !Array.isArray(l) || l.length > MOST || !l.every(Number.isInteger) || new Set(l).size !== l.length || l.some(lane => lane < - RIVALS.length))
                return
            if(k !== this.round)
                return this.go(k)
            this.heard = { number, time: performance.now() }
            if(p !== 'over')
                this.room.points = Object.fromEntries(s)
            if(p === 'race' && (d !== this.seed || this.phase !== 'race') && !this.game.worlds.isMoving)
                this.start(d, l, t)
            else if(p === 'over' && this.phase === 'race' && d === this.seed)
            {
                for(const [ who, time ] of r)
                    this.results.set(who, time / 1000)
                this.finishRace(Object.fromEntries(s))
            }
        }
    }

    /**
     * The rider
     */
    isGas()
    {
        const { inputs, stick, controls } = this.game
        return !!(inputs.actions.get('forward').active || inputs.nipple.active || stick.throttle > 0 && stick.active || stick.gas || controls.isMouse && controls.mouse.gas)
    }

    // Called by Player.js with what the rider wants
    limit(player)
    {
        if(!this.world || player.boosting <= 0)
            return
        if(this.phase !== 'race' || this.nitro <= 0.02 || this.mine?.time !== null)
            player.boosting = 0
    }

    // 0 to 250 for the others, 251 at the line
    getProgress()
    {
        if(this.phase !== 'race' || !this.isRiding)
            return 255
        return this.mine.time !== null ? 251 : Math.round(clamp((this.metres - this.world.line.start) / this.total, 0, 1) * 250)
    }

    ride(delta, local)
    {
        const { game, world, mine } = this
        const { line } = world
        const vehicle = game.physicalVehicle
        const { body } = vehicle.chassis.physical

        if(this.clock < GREEN)
        {
            game.player.state = Player.STATE_LOCKED
            const velocity = body.linvel()
            body.setLinvel({ x: 0, y: velocity.y, z: 0 }, true)
            if(game.player.position.distanceTo(this.hold) > 1.6)
                vehicle.moveTo(this.hold, Math.PI - line.at(this.metres).angle)
            this.pressed = this.isGas() ? this.pressed ?? this.clock : null
            return
        }
        if(this.count !== 0)
            return
        if(game.player.state === Player.STATE_LOCKED && mine.time === null)
        {
            game.player.state = Player.STATE_DEFAULT
            const isPerfect = this.pressed !== null && GREEN - this.pressed < 0.55
            if(this.pressed !== null)
            {
                const push = isPerfect ? 9 : 4
                game.world.arena.pushPlayer(vehicle.forward.x * push, 0, vehicle.forward.z * push)
            }
            if(isPerfect)
            {
                world.say('Perfect start!', 1)
                this.nitro = Math.min(1, this.nitro + 0.4)
            }
        }

        // Along the line, never by a short cut
        const { metres, away } = line.find(local.x, local.z, this.metres)
        const isOn = away < 13
        if(isOn)
            this.metres = metres
        const { angle } = line.at(this.metres)
        const ahead = - vehicle.forward.x * Math.cos(angle) - vehicle.forward.z * Math.sin(angle)
        const isStill = vehicle.xzSpeed < 0.7 && Math.abs(game.player.accelerating) > 0.3
        this.lost = isOn && !isStill && vehicle.upward.y > - 0.2 ? 0 : this.lost + delta
        if(this.lost > 1.5)
        {
            this.lost = 0
            this.put(this.metres, 0)
            world.sounds.play('ooh')
        }
        this.wrong = ahead < - 0.5 && vehicle.xzSpeed > 1 ? this.wrong + delta : 0
        if(this.wrong > 0.9)
        {
            this.wrong = - 1
            world.say('Wrong way!', 1.2)
        }

        // Nitro: a can, and every second in the air
        const isFlying = vehicle.wheels.inContactCount === 0
        // The fans like a big jump
        if(!isFlying && this.air > 0.75)
        {
            world.sounds.play(this.air > 1 ? 'horn' : 'cheer')
            world.cheer.value = Math.max(world.cheer.value, 0.75)
        }
        this.air = isFlying ? this.air + delta : 0
        if(isFlying && this.air > 0.12)
            this.nitro += delta * 0.42 * this.powers.refill
        else if(game.player.boosting && game.player.accelerating > 0)
            this.nitro -= delta / NITRO / this.powers.nitro
        else
            this.nitro += delta * 0.022
        if(world.takeCan(local))
        {
            this.nitro += 0.45
            world.burst('volt', local.x, local.y, local.z, 14, 6, 6)
            game.audio.groups.get('boostPad')?.play()
            game.haptics?.play('boost')
        }
        this.nitro = clamp(this.nitro, 0, 1)

        // Elbows out
        this.bump = (this.bump ?? 0) - delta
        if(this.bump <= 0)
            for(const rider of this.party.riders.values())
            {
                const { position } = game.player
                if(!rider.isKnown || rider.position.distanceTo(position) > 1.7)
                    continue
                this.bump = 0.6
                const x = position.x - rider.position.x, z = position.z - rider.position.z, far = Math.hypot(x, z) || 1
                const push = 3.2 * this.powers.guard
                game.world.arena.pushPlayer(x / far * push, 0.4, z / far * push)
                game.audio.groups.get('hitMetal')?.playRandomNext(8, position)
                const runner = this.runners.find(({ number }) => rider.id === `moto-${- number}`)
                if(runner && !this.isRoom)
                    runner.rest = 0.35
                break
            }

        const done = this.metres - line.start
        const lap = clamp(Math.floor(done / line.length) + 1, 1, world.track.laps)
        if(lap > mine.lap)
        {
            mine.lap = lap
            world.say(lap === world.track.laps ? 'Last lap!' : `Lap ${lap}`, 1.3)
            world.cheer.value = 0.9
            world.sounds.play('cheer')
            lap === world.track.laps && world.sounds.play('horn')
        }
        if(done >= this.total && mine.time === null)
            this.cross()
    }

    cross()
    {
        const { mine, world, game } = this
        const { name } = world.track
        mine.time = this.clock - GREEN
        this.results.set(this.me, mine.time)
        this.firstFinish ??= this.clock
        if(this.isRoom)
            this.party.link.say({ e: 'moto-done', d: this.seed, t: Math.round(mine.time * 1000) })
        const place = this.getPlaces().findIndex(({ number }) => number === this.me)
        if(place < 3)
            game.world.visualVehicle.bikeRider?.celebrate(2.6)
        world.say(place === 0 ? 'You win!' : `${PLACES[place]} place`, 2)
        world.cheer.value = 1
        world.sounds.play('cheer')
        world.sounds.play('horn')
        const { best } = this.season
        this.isRecord = !best[name] || mine.time < best[name]
        if(this.isRecord)
        {
            best[name] = Math.round(mine.time * 1000) / 1000
            this.save()
        }
        game.upgrades.earn([ 90, 60, 40 ][place] ?? 20)
        game.haptics?.play('win')
        game.audio.groups.get('fanfare')?.play()
        if(place < 3)
            game.world.confetti?.pop(game.player.position.clone())
        game.missions.report('race')
    }

    // First to last, now
    getPlaces()
    {
        return this.lanes.map((number) =>
        {
            const time = this.results.get(number)
            let metres = 0
            if(number === this.me)
                metres = this.metres
            else if(number < 0)
                metres = this.runners.find(runner => runner.number === number)?.metres ?? 0
            else
            {
                const peer = [ ...this.party.link.peers.values() ].find(item => item.number === number)
                const rider = peer && this.party.riders.get(peer.id)
                metres = rider?.progress ? rider.progress * this.total + this.world.line.start : rider ? this.world.line.start - 3 : - 100
            }
            return { number, time, metres }
        }).sort((a, b) => (a.time ?? 1e4) - (b.time ?? 1e4) || b.metres - a.metres)
    }

    /**
     * After the race
     */
    // "points" are those of the referee
    finishRace(points = null)
    {
        const { state } = this
        this.phase = 'over'
        this.wants = null
        this.order = this.getPlaces()
        this.before = { ...state.points }
        const getKey = (number) => this.isRoom ? number : number === this.me ? 'me' : number
        // Everybody has a line in the table from the first race on
        for(const { number } of this.order)
            state.points[getKey(number)] ??= 0
        // A race again takes the place of the last one
        const last = this.scored?.round === this.round && this.scored.state === state ? this.scored.gained : {}
        const gained = {}
        this.order.forEach(({ number }, place) =>
        {
            const key = getKey(number)
            gained[key] = POINTS[place] ?? 0
            state.points[key] += gained[key] - (last[key] ?? 0)
        })
        this.scored = { round: this.round, state, gained }
        if(points)
            state.points = points

        this.part = null
        const place = this.order.findIndex(({ number }) => number === this.me)
        this.isFinal = this.round === TRACKS.length - 1
        const isChampion = this.isFinal && this.getStanding()[0]?.number === this.me
        if(!this.isRoom)
        {
            const part = PARTS[this.round]
            const isEarned = part.name === 'plate' ? isChampion : place >= 0 && place < 3 && this.order[place].time
            if(isEarned && !this.season.parts.includes(part.name))
            {
                this.season.parts.push(part.name)
                this.part = part
                BikeParts.show(this.season.parts)
            }
        }
        if(isChampion && !this.isCounted)
        {
            this.isCounted = true
            this.season.titles++
        }
        this.save()
        this.isTold = false
        this.podiumAt = 0.4
    }

    // The best three on the blocks, the others beside them. After the final by the points of the season
    startPodium()
    {
        const { game, world } = this
        const numbers = (this.isFinal ? this.getStanding() : this.order).map(({ number }) => number)
        game.overlay?.hide?.()
        this.stage = numbers.map((number, place) => ({ number, ...world.getPodium(place) }))
        this.element.classList.remove('is-racing')
        for(const spot of this.stage)
        {
            const position = world.at(spot.x, spot.y + HEIGHT, spot.z)
            const quaternion = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI - spot.turn)
            if(spot.number === this.me)
            {
                this.mySpot = { position, quaternion }
                if(this.stage.indexOf(spot) < 3)
                    game.world.visualVehicle.bikeRider?.celebrate(12)
                game.physicalVehicle.moveTo(position.clone(), Math.PI - spot.turn)
                game.view.focusPoint.smoothedPosition.set(position.x, game.view.focusPoint.smoothedPosition.y, position.z)
                continue
            }
            const rider = this.getRider(spot.number)
            if(rider)
                rider.direct = { position, quaternion }
        }
        const { position, target } = world.getPodiumView()
        // A cut: on the way there the wall behind the blocks would be in the picture
        game.view.cinematic.progress = 1
        game.view.cinematic.start(position, target)
        if(this.isFinal)
        {
            world.cup.visible = true
            const { x, y, z } = world.getPodium(0)
            world.cup.position.set(x, y + 2.7, z + 0.3)
        }
        world.cheer.value = 1
        world.sounds.play('cheer')
        world.sounds.setSong('podium')
        world.say(this.isFinal ? `${numbers[0] === this.me ? 'You are' : `${this.getName(numbers[0])} is`} the champion!` : `${this.getName(numbers[0])} ${numbers[0] === this.me ? 'win' : 'wins'}!`, 2.6)
        game.audio.groups.get('fanfare')?.play()
        const winner = world.getPodium(0)
        game.world.confetti?.pop(world.at(winner.x, winner.y + 1, winner.z - 1.5))
        this.sparks = this.isFinal ? 9 : 3
        this.sparkTime = 0.5
        this.timer = setTimeout(() => { this.tell() }, this.isFinal ? 4600 : 3400)
    }

    getRider(number)
    {
        if(number < 0)
            return this.party.riders.get(`moto-${- number}`)
        const peer = [ ...this.party.link.peers.values() ].find(item => item.number === number)
        return peer && this.party.riders.get(peer.id)
    }

    endPodium()
    {
        if(!this.stage)
            return
        for(const { number } of this.stage)
            if(number >= 0)
            {
                const rider = this.getRider(number)
                if(rider)
                    rider.direct = null
            }
        this.stage = this.mySpot = null
        this.sparks = 0
        this.game.view.cinematic.end()
    }

    updatePodium(delta)
    {
        const { game, world, mySpot } = this
        if(mySpot)
        {
            const { body } = game.physicalVehicle.chassis.physical
            body.setTranslation(mySpot.position, true)
            body.setRotation(mySpot.quaternion, true)
            body.setLinvel({ x: 0, y: 0, z: 0 }, true)
            body.setAngvel({ x: 0, y: 0, z: 0 }, true)
        }
        if(this.sparks > 0 && (this.sparkTime -= delta) < 0)
        {
            this.sparks--
            this.sparkTime = 0.45
            const side = this.sparks % 2 ? - 1 : 1
            const x = side * (5 + this.sparks % 3 * 1.5)
            world.burst('spark', x, 8 + this.sparks % 3, 63, 24, 9, 8)
            world.burst('volt', x, 8 + this.sparks % 3, 63, 14, 7, 6)
        }
    }

    tell()
    {
        const { worlds } = this.game
        if(this.phase !== 'over' || !this.world || worlds.isMoving)
            return
        const place = this.order.findIndex(({ number }) => number === this.me)
        const standing = this.getStanding()
        const champion = standing[0]?.number
        const track = TRACKS[this.round]
        const mine = this.order[place]
        const { gained } = this.scored
        const list = this.isFinal ? standing : this.order
        const total = Object.fromEntries(standing.map(({ number, points }) => [ number, points ]))
        const want = (name) => () =>
        {
            if(this.isReferee)
                this.wants = name
            else
                this.party.link.say({ e: 'moto-want', w: name })
        }
        this.showCalendar()
        worlds.showCard({
            title: this.isFinal ? champion === this.me ? 'You are the champion!' : `${this.getName(champion)} is the champion` : place === 0 ? 'You win!' : place < 0 ? 'Race over' : `${PLACES[place]} place`,
            text: this.part ? `New bike part: ${this.part.title}. ${this.part.text}.` : this.isRecord ? `New best time on ${track.title}: ${getTime(this.season.best[track.name])}` : !this.isRoom && place > 2 && !this.season.parts.includes(PARTS[this.round].name) ? `A place on the podium wins you the ${PARTS[this.round].title.toLowerCase()}.` : mine?.time ? `Your time: ${getTime(mine.time)}` : `${track.title}, ${track.place}`,
            facts: list.map(({ number, time }, i) => [ `${i + 1}. ${this.getName(number)}`, this.isFinal ? `${total[number]} points` : `${time ? getTime(time) : 'Not finished'} · +${gained[this.isRoom ? number : number === this.me ? 'me' : number] ?? 0} · ${total[number] ?? 0} points` ]),
            buttons: [ { label: this.isFinal ? 'New season' : `Next: ${TRACKS[this.round + 1].title}`, isMain: true, action: want('next') }, { label: 'Race again', action: want('again') }, { label: 'Leave', action: () => { this.leave() } } ],
            isGold: this.isFinal ? champion === this.me : place === 0
        })
        this.isRecord = false
    }

    // The next visit goes on with the next race
    leave()
    {
        if(!this.isRoom)
        {
            this.season.round = (this.round + 1) % TRACKS.length
            if(this.season.round === 0)
                this.season.points = {}
            this.save()
        }
        this.game.worlds.leave()
    }

    /**
     * Each image
     */
    update(delta, local)
    {
        const { party, game, world } = this
        const now = performance.now()
        // Back from another tab: somebody else may have gone on
        if(now - (this.lastUpdate ?? now) > 2000 && party.isOn)
        {
            this.isReferee = false
            this.age = 0
        }
        this.lastUpdate = now
        this.age += delta
        const isWaiting = this.phase !== 'race' || !this.isRiding
        if(isWaiting !== this.wasWaiting)
            document.documentElement.classList.toggle('is-moto-waiting', this.wasWaiting = isWaiting)
        const real = Math.min(0.1, game.ticker.delta)

        const humans = this.isRoom ? this.getHumans() : [ { number: this.me, isMe: true } ]
        const isQuiet = !this.heard || now - this.heard.time > 1500
        const was = this.isReferee
        this.isReferee = !this.isRoom || humans[0].isMe && (was || this.age > (this.hasFriends() ? 1.6 : 0.2)) && (humans.length === 1 || isQuiet || was || this.heard.number > this.me)

        if(this.phase === 'wait')
        {
            game.player.state = Player.STATE_LOCKED
            const { body } = game.physicalVehicle.chassis.physical
            body.setLinvel({ x: 0, y: body.linvel().y, z: 0 }, true)
            if(!this.isAsked && !game.worlds.isMoving && this.age > (this.isRoom ? 1.8 : 0.1))
            {
                this.isAsked = true
                this.ask()
            }
        }
        else
        {
            this.clock += real
            for(; this.done < this.clock; this.done += STEP)
                for(const runner of this.runners)
                    this.step(runner, this.done)
        }
        if(this.phase === 'race')
        {
            this.countDown()
            if(this.isRiding)
                this.ride(real, local)
        }
        else if(this.phase === 'over')
        {
            game.player.state = Player.STATE_LOCKED
            if(!this.isTold && (this.podiumAt -= real) < 0)
            {
                this.isTold = true
                this.startPodium()
            }
            this.updatePodium(real)
        }
        if(this.isReferee && !game.worlds.isMoving && !this.isLeaving)
            this.referee(real, humans)
        if(!this.world)
            return
        world.cheer.value += (0.3 - world.cheer.value) * Math.min(1, real * (this.phase === 'over' ? 0.05 : 0.3))
        this.showRivals()
        this.showDash()
    }

    countDown()
    {
        const { world, game } = this
        const count = this.clock >= GREEN ? 0 : this.clock > GREEN - 3 ? Math.ceil(GREEN - this.clock) : 4
        if(count === this.count)
            return
        const isLate = this.count === null && count === 0
        this.count = count
        const sounds = game.world.areas?.circuit?.sounds
        if(count > 0 && count < 4)
        {
            world.say(String(count), 0.8)
            sounds?.countdown1.play()
        }
        if(count > 0)
            return
        world.setGateDown(true)
        if(isLate)
            return
        world.say('Go!', 1)
        world.cheer.value = 1
        world.sounds.play('cheer')
        sounds?.countdown2.play()
        const { line } = world
        const { x, z } = line.at(line.start + 4)
        for(const side of [ - 1, 1 ])
            world.burst('spark', x, 1, z + side * 6.4, 16, 6, 11)
        world.sounds.setSong(world.isStadium ? 'drums' : null, 0.4)
    }

    showDash()
    {
        const { ui, world, phase } = this
        const { hud } = this.game.worlds
        if(phase !== 'race')
            return this.show('goal', phase === 'wait' ? 'Motocross Championship' : world.track.place, (value) => { hud.goal.textContent = value })
        const time = Math.max(0, this.clock - GREEN)
        this.show('goal', this.isRiding ? this.mine.time !== null ? `Finished in ${getTime(this.mine.time)}` : `Lap ${this.mine.lap} of ${world.track.laps} · ${getTime(time)}` : 'You ride in the next race', (value) => { hud.goal.textContent = value })

        // Eight times per second is enough for the list and the plan
        this.dash = (this.dash ?? 0) + 1
        if(this.dash % 6 === 0)
        {
            const places = this.getPlaces()
            const place = places.findIndex(({ number }) => number === this.me)
            if(this.placed !== null && place < this.placed && time > 4 && this.mine.time === null)
            {
                world.sounds.play('cheer', 0.7)
                world.cheer.value = Math.max(world.cheer.value, 0.8)
            }
            this.placed = place
            if(place >= 0)
                this.show('place', PLACES[place], (value) =>
                {
                    ui.place.textContent = value
                    ui.of.textContent = `of ${places.length}`
                    ui.place.parentNode.classList.toggle('is-first', place === 0)
                })
        }
        if(this.dash % 2 === 0)
            for(const [ number, dot ] of this.dots)
            {
                const metres = number === this.me ? this.metres : number < 0 ? this.runners.find(runner => runner.number === number).metres : null
                let x, z
                if(metres === null)
                {
                    const rider = this.getRider(number)
                    if(!rider)
                        continue
                    x = world.origin.x - rider.position.x
                    z = world.origin.z - rider.position.z
                }
                else
                    ({ x, z } = world.line.at(metres))
                dot.setAttribute('transform', `translate(${x.toFixed(1)} ${z.toFixed(1)})`)
            }
        this.show('nitro', Math.round(this.nitro * 50), (value) =>
        {
            ui.fill.style.transform = `scaleX(${value / 50})`
            ui.tank.classList.toggle('is-low', value < 6)
        })
    }
}
