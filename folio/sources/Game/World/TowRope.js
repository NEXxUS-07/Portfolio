import * as THREE from 'three/webgpu'
import { CARS } from '../../data/offroad.js'
import { clamp } from '../utilities/maths.js'
import { getHook, HOOKS, FRONT, REAR } from './Recovery/hooks.js'
import { EQUIPMENT, getLimit, KN, Line, TYPES } from './Recovery/Line.js'
import { BYTES, Pull, SILENT } from './Recovery/Pull.js'
import { RopeView } from './Recovery/RopeView.js'
import { creakSound, hookSound, Motor, snapSound } from './Recovery/sounds.js'
import { TowPanel } from './Recovery/TowPanel.js'
import { Dummy } from './Recovery/Dummy.js'
import { Convoy } from './Recovery/Convoy.js'

const OVER = 0.6                // Metres a rope is lifted by a stone it lies on
const NEAR = 24                 // Metres in which a car can be asked
const WAIT = 15                 // Seconds for an answer
const PAUSE = 3, SULK = 12      // Seconds until the next request, and after a no
const MOST = 2                  // Ropes at one car
const RATE = 1 / 30             // Seconds between two messages of a rope
const TELL = 0.3, HEARD = 1.2   // Seconds between two words of a winch that turns, and until one that is not told any more stops
const SLOW = 0.45               // Seconds between two messages of a rope over the server
const WIRE = 0.25, STILL = 1, OLD = 4      // Seconds between two news of the own winch: while it changes, else, and until it is gone for the others
const HOOKED = { near: 10, far: 16 }         // Seconds until a new rope has to be on, directly and over the server
const ALONE = 14                // Seconds a rival helps
const STORAGE_KEY = 'ride-rescue'
const getAdvice = (over) => `Move ${Math.max(0.1, over).toFixed(1)} m closer`
export const ALLOWED = { all: 'Everyone', convoy: 'My convoy', friends: 'Friends', none: 'Nobody' }

/**
 * Ropes between cars. Nobody is hooked on without a yes: one asks, with the hooks and the equipment, the other one accepts.
 * Both cars stay two cars, each on its own device. Between them is only what a rope can do, see Recovery/Pull.js and Line.js.
 * Only one of the two devices works a rope out, also over the server.
 * Messages are { e: 'tow', a, k, to }: "a" is ask, yes, no, cancel, off, line (still there), at (where the own hook is), reel or data, "k" the number of the rope.
 * "wire" are the lines of an own winch to trees, rocks and the ground, only to be seen: see tellWires()
 */
export class TowRope
{
    constructor(kit)
    {
        this.kit = kit
        this.game = kit.game
        this.lines = new Map()          // All of the room. Those of the own car have a "pull"
        this.asked = null               // The own request
        this.request = null             // Somebody else's
        this.blocked = new Set()
        this.pauses = new Map()
        this.retired = new Set()        // Numbers of ropes that are off: a late message brings none of them back
        this.near = null
        this.look = this.sent = this.elapsed = 0
        this.view = new DataView(new ArrayBuffer(BYTES))
        this.motor = new Motor()
        this.a = new THREE.Vector3()
        this.allowed = 'all'
        try { this.allowed = ALLOWED[localStorage.getItem(STORAGE_KEY)] ? localStorage.getItem(STORAGE_KEY) : 'all' } catch(error) {}
        this.convoy = this.game.convoy = new Convoy(kit)
        this.panel = new TowPanel(this)
    }

    /**
     * Who is there
     */
    get party()
    {
        const { party } = this.game
        return party?.isOn ? party : null
    }

    get me()
    {
        return this.party?.link.me.id ?? 'me'
    }

    // Ropes at the own car
    get own()
    {
        return [ ...this.lines.values() ].filter(({ pull }) => pull)
    }

    get partner()
    {
        for(const { pull, other } of this.lines.values())
            if(pull)
                return other
        return null
    }

    get car()
    {
        return this.kit.truck.name
    }

    setAllowed(name)
    {
        this.allowed = name
        try { localStorage.setItem(STORAGE_KEY, name) } catch(error) {}
    }

    block(id)
    {
        this.blocked.add(id)
        this.game.party?.voice.isMuted(id) || this.game.party?.voice.mute(id)
        for(const line of this.own)
            line.other.id === id && this.end(line)
        this.request?.from === id && this.answer(false)
    }

    // Everybody who could take a rope, the closest first
    getOthers()
    {
        const { position } = this.game.player, { run } = this.kit.trail, list = []
        list.push(...this.getRiders())
        this.dummy && list.push(this.dummy.end)
        if(!list.length && run?.state === 'running' && !run.isTogether && !this.rest)
            for(const bot of run.bots)
                if(bot.rider.mesh.visible)
                    list.push(this.getBot(bot))
        for(const other of list)
            other.away = other.position.distanceTo(position)
        return list.filter(({ away }) => away < NEAR).sort((a, b) => a.away - b.away)
    }

    // Friends in cars, however far
    getRiders()
    {
        const list = []
        for(const rider of this.party?.riders.values() ?? [])
            if(rider.isKnown && rider.isTruck && !rider.isFlying && !this.blocked.has(rider.id))
            {
                const end = this.getRider(rider)
                end.away = end.position.distanceTo(this.game.player.position)
                list.push(end)
            }
        return list
    }

    getRider(rider)
    {
        const end = rider.towEnd ??= { id: rider.id, name: rider.name, rider, position: rider.position, quaternion: rider.quaternion }
        end.car = rider.isTruck || 'ridge'
        end.mass = CARS[end.car].mass
        return end
    }

    // A rival ahead: nobody can hold it back, and it lets go after a while
    getBot(bot)
    {
        const { mesh } = bot.rider
        return bot.towEnd ??= {
            id: `bot${this.kit.trail.run.bots.indexOf(bot)}`, name: 'Rival', car: 'ridge', mass: 2.5, bot, position: mesh.position, quaternion: mesh.quaternion, height: 0.9, isLocal: true, isFixed: true, yes: true,
            speed: new THREE.Vector3(), last: mesh.position.clone(),
            begin: ({ key, far, line }) =>
            {
                const end = bot.towEnd
                this.getPlace(end.id, this.lines.get(key).b.hook, far.position)
                far.velocity.copy(end.speed)
                far.age = 0
                far.isKnown = true
                far.ack = [ ...line.impulse ]
            }
        }
    }

    // Over the server the other car is seen where it was a second ago. The owner works the rope out softly, with that place
    getSlow(end)
    {
        const last = end.position.clone(), speed = new THREE.Vector3()
        return { ...end, isLocal: true, isFixed: true, isSlow: true, speed, last, begin: ({ key, far, line }) =>
        {
            const item = this.lines.get(key)
            this.getPlace(end.id, (item.a.who === this.me ? item.b : item.a).hook, far.position)
            far.velocity.copy(speed)
            far.age = 0
            far.isKnown = true
            far.ack = [ ...line.impulse ]
        } }
    }

    getState(other)
    {
        const up = this.a.set(0, 1, 0).applyQuaternion(other.quaternion).y, { status } = other.rider ?? {}
        return up < 0.35 ? 'Overturned' : status?.isStuck ? 'Stuck' : status && status.damage > 0.5 ? `Damage ${Math.round(status.damage * 100)}%` : status && status.fuel < 0.15 ? 'Low fuel' : 'Ready'
    }

    // Place of a hook in the world
    getPlace(who, index, out)
    {
        if(who === this.me)
        {
            const { physicalVehicle: vehicle } = this.game
            return getHook(this.car, index, out).applyQuaternion(vehicle.quaternion).add(vehicle.position)
        }
        const other = this.getEnd(who)
        if(!other)
            return null
        getHook(other.car, index, out)
        out.y += other.height ?? 0
        return out.applyQuaternion(other.quaternion).add(other.position)
    }

    getEnd(id)
    {
        if(this.dummy?.end.id === id)
            return this.dummy.end
        const rider = this.party?.riders.get(id)
        if(rider)
            return rider.isTruck && !rider.isFlying ? this.getRider(rider) : null
        const bot = this.kit.trail.run?.bots.find(item => item.towEnd?.id === id)
        return bot?.towEnd ?? null
    }

    // What a yes is for: this car on this map. Whoever sits in another one meanwhile, or drives elsewhere, is asked again
    getSeal(id)
    {
        const rider = this.party?.riders.get(id), { run } = this.kit.trail
        return id === this.me ? `${this.car} ${run?.map ?? ''}` : rider ? `${rider.isTruck} ${rider.status?.map ?? ''}` : id
    }

    // The map of a friend comes a moment later than the car: not known yet is not another one
    isSame(id, seal)
    {
        const [ car, map ] = this.getSeal(id).split(' '), [ was, before ] = seal.split(' ')
        return car === was && (!map || !before || map === before)
    }

    // How many ropes a car has, and whether one leads to another over some cars
    getCount(id)
    {
        return [ ...this.lines.values() ].filter(({ a, b }) => a.who === id || b.who === id).length
    }

    isJoined(from, to)
    {
        const seen = new Set([ from ]), todo = [ from ]
        while(todo.length)
        {
            const at = todo.pop()
            if(at === to)
                return true
            for(const { a, b } of this.lines.values())
            {
                const next = a.who === at ? b.who : b.who === at ? a.who : null
                if(next && !seen.has(next))
                {
                    seen.add(next)
                    todo.push(next)
                }
            }
        }
        return false
    }

    // Why it is not possible, or null. "from" and "to" are { who, hook }
    getProblem(from, to, type)
    {
        const a = this.getPlace(from.who, from.hook, new THREE.Vector3()), b = this.getPlace(to.who, to.hook, new THREE.Vector3())
        if(!a || !b || !EQUIPMENT[type])
            return 'Not in reach'
        if(this.getCount(from.who) >= MOST || this.getCount(to.who) >= MOST)
            return 'Two ropes at one car are the most'
        if(this.isJoined(from.who, to.who))
            return 'These cars are already on one rope'
        if([ ...this.lines.values() ].some(({ a, b }) => [ a, b ].some(({ who, hook }) => who === from.who && hook === from.hook || who === to.who && hook === to.hook)))
            return 'This point is taken'
        if(type === 'winch' && from.hook !== FRONT && from.hook !== REAR)
            return 'The winch is in the middle, front or rear'
        // Every rope begins slack: what is longer than it would pull at once
        const away = a.distanceTo(b), limit = getLimit(type)
        if(away > limit)
            return getAdvice(away - limit)
        return this.isShut(a, b) ? 'Something is in the way' : null
    }

    /**
     * Asking
     */
    tell(text, kind = 'gust')
    {
        const { trail } = this.kit
        trail.run ? trail.warn(text, kind) : this.game.world.arena.hud.say(text, 1.6)
    }

    say(a, line, more = {})
    {
        this.party?.link.say({ e: 'tow', a, k: line.key, to: line.to ?? line.other?.id, ...more })
    }

    // Key and button: the menu, or away with it
    toggle()
    {
        this.panel.toggle()
    }

    ask(other, type, from, to, kind = 'pull')
    {
        const { me } = this, now = performance.now()
        const problem = this.getProblem({ who: me, hook: from }, { who: other.id, hook: to }, type)
        if(problem)
            return this.tell(problem)
        if(this.asked)
            return this.tell('Wait for the answer first')
        if(now < (this.pauses.get(other.id) ?? 0))
            return this.tell(`${other.name} needs a moment. Try again soon`)
        const key = 1 + Math.floor(Math.random() * 65534)
        if(other.yes)
        {
            this.connect({ key, type, a: { who: me, hook: from }, b: { who: other.id, hook: to } })
            return this.tell(other.bot ? 'A rival gives you a tow' : 'Rope on. Now pull slowly')
        }
        this.pauses.set(other.id, now + PAUSE * 1000)
        this.asked = { key, type, from, hook: to, to: other.id, name: other.name, left: WAIT, seals: [ this.getSeal(me), this.getSeal(other.id) ] }
        this.say('ask', this.asked, { t: TYPES.indexOf(type), f: from, h: to, w: kind === 'help' ? 1 : 0, s: this.isFar(other.id) ? 1 : 0 })
        this.game.audio.groups.get('click')?.play()
    }

    // With the winch, at the closest end of the other car
    askNear(other, isRear)
    {
        const from = isRear ? REAR : FRONT, at = this.getPlace(this.me, from, new THREE.Vector3())
        const away = [ FRONT, REAR ].map(hook => this.getPlace(other.id, hook, new THREE.Vector3()).distanceTo(at))
        this.ask(other, 'winch', from, away[0] < away[1] ? FRONT : REAR)
        this.asked && this.tell(`Asked ${other.name}. The rope comes with a yes`, 'good')
    }

    cancel()
    {
        if(!this.asked)
            return
        this.say('cancel', this.asked)
        this.asked = null
    }

    // No direct connection: everything takes seconds over the server
    isFar(id)
    {
        return !this.party?.link.peers.get(id)?.isOpen
    }

    isAllowed(rider)
    {
        const { party, game: { friends }, kit: { trail } } = this
        if(this.blocked.has(rider.id) || this.allowed === 'none')
            return false
        if(this.allowed === 'friends')
            return friends.list.some(({ player }) => player === rider.id)
        return this.allowed === 'all' || !!trail.run?.isTogether && !!party
    }

    // From the others
    hear(rider, message)
    {
        if(message.a === 'wire')
            return this.hearWires(rider, message.w)
        const { a, k: key, to } = message, isMine = to === this.me, line = this.lines.get(key)
        if(!Number.isInteger(key) || key < 1 || key > 65535 || this.retired.has(key))
            return
        const isGood = TYPES[message.t] && HOOKS[message.f] && HOOKS[message.h]
        if(a === 'ask' && isMine && isGood)
        {
            const now = performance.now(), type = TYPES[message.t]
            const answer = (r) => { this.party.link.say({ e: 'tow', a: 'no', k: key, to: rider.id, r }) }
            if(now < (rider.nextAsk ?? 0))
                return
            rider.nextAsk = now + PAUSE * 800
            if(!this.isAllowed(rider) || !this.kit.isOn)
                return answer(1)
            if(this.request)
                return answer(2)
            if(this.getProblem({ who: rider.id, hook: message.f }, { who: this.me, hook: message.h }, type))
                return answer(3)
            this.request = { key, type, from: rider.id, name: rider.name, hook: message.f, mine: message.h, isHelp: message.w === 1, isSlow: message.s === 1 || this.isFar(rider.id), left: WAIT, seals: [ this.getSeal(this.me), this.getSeal(rider.id) ] }
            this.panel.showRequest()
            this.game.audio.groups.get('alarm')?.play(this.game.player.position.clone())
            this.game.haptics?.play('near')
        }
        else if(a === 'cancel' && this.request?.key === key && this.request.from === rider.id)
        {
            this.tell(`${rider.name} took it back`)
            this.closeRequest()
        }
        else if(a === 'no' && isMine && this.asked?.key === key && this.asked.to === rider.id)
        {
            this.pauses.set(rider.id, performance.now() + SULK * 1000)
            this.asked = null
            this.tell([ `${rider.name} said no`, `${rider.name} takes no ropes`, `${rider.name} is asked by somebody else`, 'It moved too far away', `${rider.name} gave no answer` ][message.r] ?? 'No')
        }
        else if(a === 'yes' && isGood)
        {
            // The one who asked is "a". For all the others it is only something to see
            if(isMine ? this.asked?.key !== key || this.asked.to !== rider.id : !this.party.riders.has(to))
                return
            const { seals } = this.asked ?? {}
            isMine && (this.asked = null)
            const ends = { a: { who: to, hook: message.f }, b: { who: rider.id, hook: message.h } }
            // Somebody drove on while the answer was on its way
            const problem = isMine && (!this.isSame(this.me, seals[0]) || !this.isSame(rider.id, seals[1]) ? 'Another car now. Ask again' : this.getProblem(ends.a, ends.b, TYPES[message.t]))
            if(problem)
            {
                this.party.link.say({ e: 'tow', a: 'off', k: key, to: rider.id, r: 2 })
                this.retire(key)
                return this.tell(problem)
            }
            this.connect({ key, type: TYPES[message.t], ...ends, isSlow: message.s === 1 }) && isMine && this.tell(`${rider.name} is on the rope`)
        }
        else if(a === 'off' && line && [ line.a.who, line.b.who ].includes(rider.id))
        {
            line.pull && this.tell(message.r === 4 && message.m > 0 ? `Rope off. ${getAdvice(message.m)}` : [ `${rider.name} let the rope go`, 'The rope tore', 'Too far apart', 'Connection lost', 'Rope off', 'Something is in the way', 'Another car now. Ask again' ][message.r] ?? 'Rope off', message.r === 1 ? 'hit' : 'gust')
            message.r === 1 && snapSound()
            this.drop(line)
        }
        else if(a === 'line' && isGood && this.party.riders.has(message.b) && message.b !== this.me)
        {
            line ?? this.connect({ key, type: TYPES[message.t], a: { who: rider.id, hook: message.f }, b: { who: message.b, hook: message.h } })
            const seen = this.lines.get(key)
            if(!seen || seen.pull)
                return
            seen.time = 0
            if(message.l >= 2 && message.l <= 22)
                seen.line.length = message.l
        }
        else if(a === 'data' && isMine && line?.pull && !line.pull.isOwner && line.other.id === rider.id && typeof message.d === 'string' && message.d.length === BYTES * 2 && /^[0-9a-f]+$/.test(message.d))
            line.pull.read(new DataView(Uint8Array.from(message.d.match(/../g), byte => parseInt(byte, 16)).buffer), performance.now())
        else if(a === 'at' && isMine && line?.pull?.isOwner && line.other.id === rider.id)
            line.pull.isReady || line.pull.tell(message.p)
        else if(a === 'reel' && line?.pull?.isOwner && line.a.who === rider.id && [ - 1, 0, 1 ].includes(message.w))
        {
            // An old word never starts it again
            if(!line.pull.isReady || !(message.n > (line.heard ?? 0)))
                return
            line.heard = message.n
            line.line.reel = message.w
            line.until = performance.now() + HEARD * (line.other.isSlow ? 3000 : 1000)
        }
    }

    answer(isYes)
    {
        const { request } = this
        if(!request)
            return
        const { key, type, from, hook, mine, isSlow, seals } = request
        const problem = isYes && (!this.isSame(this.me, seals[0]) || !this.isSame(from, seals[1]) ? 'Another car now. Ask again' : null) || isYes && this.getProblem({ who: from, hook }, { who: this.me, hook: mine }, type)
        if(problem)
            this.tell(problem)
        this.party?.link.say(isYes && !problem ? { e: 'tow', a: 'yes', k: key, to: from, t: TYPES.indexOf(type), f: hook, h: mine, s: isSlow ? 1 : 0 } : { e: 'tow', a: 'no', k: key, to: from, r: problem ? 3 : 0 })
        this.closeRequest()
        if(isYes && !problem && this.connect({ key, type, a: { who: from, hook }, b: { who: this.me, hook: mine }, isSlow }))
            this.tell('Rope on. It hangs slack until one of you pulls', 'good')
    }

    closeRequest()
    {
        this.request = null
        this.panel.hideRequest()
    }

    /**
     * On the rope
     */
    connect({ key, type, a, b, isSlow = false })
    {
        const { me } = this
        if(this.lines.has(key) || this.retired.has(key))
            return false
        const item = { key, type, a, b, line: null, pull: null, other: null, time: 0, warned: 0 }
        const from = this.getPlace(a.who, a.hook, new THREE.Vector3()), to = this.getPlace(b.who, b.hook, new THREE.Vector3()), isA = a.who === me, isOwn = isA || b.who === me
        // Nobody guesses how long it is
        if(isOwn && !(from && to))
            return false
        this.lines.set(key, item)
        const line = item.line = new Line(type, from && to ? from.distanceTo(to) : 6)
        if(!isOwn)
            return true
        const end = this.getEnd(isA ? b.who : a.who), other = item.other = isSlow && end.rider ? this.getSlow(end) : end, { party } = this
        // Whose winch it is
        line.strength = CARS[isA ? this.car : other.car].rope ?? 1
        // The one who was first in the room works it out
        const isOwner = !other.rider || party.link.me.number < party.link.peers.get(other.id).number
        item.pull = new Pull({ key, line, local: getHook(this.car, (isA ? a : b).hook, new THREE.Vector3()), isOwner, other })
        this.game.physicalVehicle.car.pulls.push(item.pull)
        item.seals = [ this.getSeal(me), this.getSeal(other.id) ]
        item.start = { position: other.position.clone(), isOver: this.getState(other) === 'Overturned', isStuck: !!other.rider?.status?.isStuck }
        hookSound()
        this.game.haptics?.play('land', 0.4)
        this.kit.trail.run && (this.kit.trail.run.ropes = (this.kit.trail.run.ropes ?? 0) + 1)
        this.panel.close()
        return true
    }

    drop(item)
    {
        this.checkDeed(item)
        this.lines.delete(item.key)
        this.retire(item.key)
        const { pulls } = this.game.physicalVehicle.car, at = pulls.indexOf(item.pull)
        at >= 0 && pulls.splice(at, 1)
        if(item.other?.bot)
            this.rest = 20
    }

    retire(key)
    {
        this.retired.add(key)
        if(this.retired.size > 200)
            this.retired.delete(this.retired.values().next().value)
    }

    // Was it a help? The other one was stuck or on its roof, and is not any more
    checkDeed({ other, pull, line, start })
    {
        if(!pull || !other.rider || Math.hypot(...line.impulse) < 4)
            return
        if(start.isOver && this.getState(other) !== 'Overturned')
            this.convoy.count('righted')
        else if((start.isStuck || start.isOver) && other.position.distanceTo(start.position) > 6)
            this.convoy.count('pulled')
    }

    // Lets go, without a push for either of them. "reason" as in hear()
    end(item, reason = 0, more = {})
    {
        item.other?.rider && this.say('off', item, { r: reason, ...more })
        this.drop(item)
    }

    // All ropes of the own car
    release()
    {
        for(const item of this.own)
            this.end(item)
        this.asked && this.cancel()
        this.request && this.answer(false)
        this.convoy.answer(false)
        this.dummy?.remove()
        this.panel.close()
        this.wired = STILL
        this.tellWires()
    }

    reel(item, way)
    {
        // The one who brought the winch has the control
        if(!item.pull || !EQUIPMENT[item.type].isWinch || item.a.who !== this.me)
            return
        const now = performance.now(), { pull, other } = item
        // Without news from the other car the motor stands
        if(pull.silence > (other.isSlow ? 3 : TELL * 2))
            way = 0
        // A button that was already down when the rope came on is no order: let go first
        if(!pull.isReady || item.isStale && way)
        {
            item.isStale = true
            way = 0
        }
        else if(!way)
            item.isStale = false
        if(pull.isOwner)
            item.line.reel = way
        if(way === (item.way ?? 0) && (!way || now < item.next))
            return
        item.way = way
        item.next = now + TELL * (other.isSlow ? 3000 : 1000)
        if(!pull.isOwner)
            this.say('reel', item, { w: way, n: item.count = (item.count ?? 0) + 1 })
    }

    receive(id, view)
    {
        const item = this.lines.get(view.getUint16(0))
        if(item?.pull && item.other.id === id)
            item.pull.read(view, performance.now())
        else if(!item && performance.now() > (this.stray ?? 0))
        {
            // It is gone here: the other one missed it
            this.stray = performance.now() + 500
            this.party?.link.say({ e: 'tow', a: 'off', k: view.getUint16(0), to: id, r: 3 })
        }
    }

    // Somebody for training, when nobody else is there
    practise(isOver = false)
    {
        this.dummy?.remove()
        this.dummy = new Dummy(this, isOver)
        this.tell(isOver ? 'Hook on to its sill and pull it over' : 'It is stuck. Hook on and pull it out')
    }

    /**
     * Update
     */
    getFlags(item)
    {
        const { player, physicalVehicle: vehicle } = this.game
        return (vehicle.handbrake || player.braking > 0.1 || this.kit.trail.box.isHeld ? 1 : 0) | (player.accelerating > 0.1 ? 2 : 0) | (player.accelerating < - 0.1 ? 4 : 0) | (vehicle.car.slip > 0.4 ? 8 : 0) | (vehicle.upward.y < 0.35 ? 16 : 0) | (item.isBlocked ? 32 : 0) | (item.line.isOver ? 64 : 0) | (item.line.isIn ? 128 : 0)
    }

    // One word for what is going on, and how bad it is
    getNotice(item)
    {
        const { line, pull } = item, flags = item.other.isSlow ? 0 : pull.far.flags, load = line.tension / line.most, { player, physicalVehicle: vehicle } = this.game
        if(!pull.isLocal && pull.silence > (pull.isSlow ? 4 : 1))
            return [ 'Connection lost', 'red' ]
        if(line.is.isWinch && (line.heat > 0.9 || line.isOver || pull.isOwner === false && flags & 64))
            return [ line.heat > 0.9 ? 'Winch is hot' : 'Winch overload', 'red' ]
        if(load > 0.8)
            return [ 'Too much tension', 'red' ]
        if(item.isBlocked)
            return [ 'Something is in the way', 'orange' ]
        if(flags & 1)
            return [ `${item.other.name}: brake is on`, 'orange' ]
        // A rope opens no brake: that is for the driver
        if(load > 0.1 && Math.abs(player.accelerating) < 0.1 && (this.kit.trail.box.isHeld || vehicle.handbrake))
            return [ 'Your brake is on. N rolls free', 'orange' ]
        if(vehicle.car.slip > 0.55 && Math.abs(player.accelerating) > 0.2)
            return [ 'No traction', 'orange' ]
        if(load < 0.01)
            return [ 'Rope is slack', 'green' ]
        return load > 0.12 ? [ 'Pulling', load > 0.5 ? 'yellow' : 'green' ] : [ 'Connected', 'green' ]
    }

    update(delta)
    {
        const { kit, game, party, own } = this
        this.rest = Math.max(0, (this.rest ?? 0) - delta)
        this.elapsed += delta
        this.look -= delta
        if(this.look < 0)
        {
            this.look = 0.2
            this.others = this.getOthers()
            this.near = this.others[0] ?? null
            for(const item of own)
                this.checkWay(item)
        }
        this.dummy?.update()
        for(const wait of [ this.asked, this.request ])
        {
            if(!wait || (wait.left -= delta) > 0)
                continue
            if(wait === this.asked)
            {
                this.tell('No answer')
                this.cancel()
            }
            else
            {
                party?.link.say({ e: 'tow', a: 'no', k: wait.key, to: wait.from, r: 4 })
                this.closeRequest()
            }
        }

        this.sent += delta
        const isTime = this.sent > RATE
        if(isTime)
            this.sent = Math.min(RATE, this.sent - RATE)
        let load = 0, isIn = false
        for(const item of [ ...this.lines.values() ])
        {
            item.time += delta
            if(!item.pull)
            {
                // Seen only: gone with its cars, or when nobody speaks of it any more
                if(!this.getEnd(item.a.who) || !this.getEnd(item.b.who) || item.time > 14)
                    this.drop(item)
                continue
            }
            const { pull, line, other } = item
            const isThere = (other.isSlow ? !!this.getEnd(other.id) : other === this.getEnd(other.id)) && (!other.bot || item.time < ALONE && kit.trail.run?.state === 'running')
            if(!isThere || !pull.update(delta) || !pull.isReady && item.time > (other.isSlow ? HOOKED.far : HOOKED.near))
            {
                isThere ? this.tell('Connection lost') : other.bot || this.tell('The other car is gone')
                this.end(item, 3)
                continue
            }
            // Never pulls a car nobody said yes for
            if(!this.isSame(this.me, item.seals[0]) || other.rider && !this.isSame(other.id, item.seals[1]))
            {
                this.tell('Another car now. Ask again')
                this.end(item, 6)
                continue
            }
            // Before it holds the way has to be free. Later it may lie over a rock and come free again
            if(!pull.isReady && pull.isOwner && item.isBlocked)
            {
                this.tell('Something is in the way')
                this.end(item, 5)
                continue
            }
            if(pull.refused !== null)
            {
                this.tell(`Rope off. ${getAdvice(pull.refused)}`)
                this.end(item, 4, { m: Math.round(pull.refused * 100) / 100 })
                continue
            }
            if(other.speed)
                this.moveBot(item, delta)
            if(pull.isOwner)
            {
                if(item.a.who !== this.me && line.reel && performance.now() > (item.until ?? 0))
                    line.reel = 0
                // Blind it winds nothing
                item.isBlocked || !pull.far.isKnown || pull.silence > SILENT || line.wind(delta)
                if(line.isBroken)
                {
                    this.tell('The rope tore', 'hit')
                    snapSound()
                    game.haptics?.play('hit', 0.8)
                    this.end(item, 1)
                    continue
                }
                if(line.distance > line.length + (other.isSlow ? 32 : 14))
                {
                    this.tell('Too far apart')
                    this.end(item, 2)
                    continue
                }
                // For those who come later
                if(other.rider && (item.told = (item.told ?? 0) + delta) > 5)
                {
                    item.told = 0
                    const isA = item.a.who === this.me, [ mine, far ] = isA ? [ item.a, item.b ] : [ item.b, item.a ]
                    this.say('line', item, { t: TYPES.indexOf(item.type), b: far.who, f: mine.hook, h: far.hook, l: Math.round(line.length * 10) / 10 })
                }
            }
            if(isTime && other.rider && !other.isSlow)
                party.link.sendTo(other.id, pull.write(this.view, Math.round(performance.now()), this.getFlags(item)))
            if(other.isSlow && pull.isOwner && (item.wait = (item.wait ?? 0) - delta) < 0)
            {
                item.wait = SLOW
                pull.write(this.view, Math.round(performance.now()), this.getFlags(item))
                party.link.say({ e: 'tow', a: 'data', k: item.key, to: other.id, d: Array.from(new Uint8Array(this.view.buffer), byte => byte.toString(16).padStart(2, '0')).join('') }, `tow${item.key}`)
            }
            // The owner only sees where this car was: before it begins it has to know where the hook is now
            if(other.isSlow && !pull.isOwner && !pull.isReady && (item.wait = (item.wait ?? 0) - delta) < 0)
            {
                item.wait = SLOW
                this.say('at', item, { p: this.getPlace(this.me, (item.a.who === this.me ? item.a : item.b).hook, new THREE.Vector3()).toArray().map(value => Math.round(value * 100) / 100) })
            }
            load = Math.max(load, line.tension / line.most)
            isIn ||= line.is.isWinch && (pull.isOwner ? line.isIn : !!(pull.far.flags & 128))
        }
        this.motor.set(isIn, load)
        if(load > 0.45 && this.elapsed > (this.creak ?? 0))
        {
            this.creak = this.elapsed + 0.25 + Math.random() * 0.5 * (1.4 - load)
            creakSound(load)
            load > 0.7 && game.haptics?.play('road', load)
        }
        this.tellWires(delta)
        if(this.lines.size || this.wasDrawn || this.panel.tab === 'tow' || [ ...party?.riders.values() ?? [] ].some(({ wires }) => wires?.list.length))
            this.draw(delta)
        this.convoy.update(delta)
        this.panel.update(delta)
    }

    // How fast the other one is, from where it is seen
    moveBot({ other }, delta)
    {
        const { speed, last, position } = other
        speed.lerp(this.a.copy(position).sub(last).divideScalar(Math.max(0.001, delta) * 2).clampLength(0, 6), Math.min(1, delta * 8))
        last.copy(position)
    }

    // A rock or the slope between the hooks. The owner of the rope looks, the other one hears it, so both say the same. Over something
    // low the rope just lies: the way a bit higher has to be shut too
    checkWay(item)
    {
        const { pull } = item
        if(!pull.isOwner)
            return this.setBlocked(item, !!(pull.far.flags & 32))
        const from = this.getPlace(item.a.who, item.a.hook, new THREE.Vector3()), to = this.getPlace(item.b.who, item.b.hook, new THREE.Vector3())
        if(!from || !to || pull.isReady && !pull.isBlocked && item.line.distance < item.line.length - 0.3)
            return this.setBlocked(item, false)
        this.setBlocked(item, this.isShut(from, to))
    }

    isShut(from, to)
    {
        const { RAPIER, physics } = this.game, way = to.clone().sub(from), length = way.length()
        way.divideScalar(length || 1)
        const flags = RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC | RAPIER.QueryFilterFlags.EXCLUDE_SENSORS
        const isHit = (up) => !!physics.world.castRay(new RAPIER.Ray({ x: from.x + way.x * 0.5, y: from.y + way.y * 0.5 + up, z: from.z + way.z * 0.5 }, way), length - 1, true, flags)
        return length > 1.5 && isHit(0) && isHit(OVER)
    }

    // Free again only after it was free twice: at an edge it would come and go
    setBlocked(item, isBlocked)
    {
        item.free = isBlocked ? 0 : (item.free ?? 0) + 1
        const now = isBlocked || !!item.isBlocked && item.free < 2
        if(now !== !!item.isBlocked)
            item.pull.block(now)
        item.isBlocked = now
    }

    /**
     * The own winch: its line pulls only this car, the others just see it
     */
    tellWires(delta = 0)
    {
        const { party } = this
        this.wired = (this.wired ?? 0) + delta
        if(!party || this.wired < WIRE)
            return
        const { first, second } = this.kit.trail, round = (value) => Math.round(value * 100) / 100
        const list = [ first, second ].filter(({ isOn, out }) => isOn && out === 1).map(({ isRear, isOver, target, over, length, load }) => [ isRear ? 1 : 0, ...target.toArray().map(round), round(length), round(load), ...isOver ? over.toArray().map(round) : [] ])
        const key = JSON.stringify([ list, party.link.peers.size ])
        if(key === this.wireKey && (this.wired < STILL || !list.length))
            return
        this.wireKey = key
        this.wired = 0
        party.link.peers.size && party.link.say({ e: 'tow', a: 'wire', w: list }, 'wire')
    }

    hearWires(rider, list)
    {
        if(!Array.isArray(list) || list.length > 2 || !list.every(item => Array.isArray(item) && [ 6, 9 ].includes(item.length) && item.every(value => Number.isFinite(value) && Math.abs(value) < 3000)))
            return
        const old = rider.wires?.list ?? []
        rider.wires = { at: performance.now(), list: list.map(([ isRear, x, y, z, length, load, ...over ]) =>
        {
            const known = old.find(item => item.isRear === !!isRear) ?? { from: new THREE.Vector3() }
            return Object.assign(known, { isRear: !!isRear, to: new THREE.Vector3(x, y, z), length: clamp(length, 1, 30), load: clamp(load, 0, 1), over: over.length ? new THREE.Vector3(...over) : null })
        }) }
    }

    addWires(items)
    {
        const now = performance.now(), { position } = this.game.player
        for(const rider of this.party?.riders.values() ?? [])
        {
            if(!rider.wires)
                continue
            if(now - rider.wires.at > OLD * 1000)
            {
                rider.wires = null
                continue
            }
            for(const { isRear, from, to, over, length, load } of rider.wires.list)
            {
                if(!this.getPlace(rider.id, isRear ? REAR : FRONT, from) || from.distanceTo(position) > 120 || from.distanceTo(to) > 40)
                    continue
                const key = `${rider.id} ${isRear ? 'rear' : 'front'}`, near = over ?? to, behind = over ? over.distanceTo(to) : 0
                items.push({ key, from, to: near, length: Math.max(from.distanceTo(near), length - behind), tension: load, thick: 1 })
                over && items.push({ key: `${key} over`, from: over, to, length: behind + 0.02, tension: load, thick: 1 })
            }
        }
    }

    draw(delta)
    {
        const items = []
        for(const item of this.lines.values())
        {
            const from = this.getPlace(item.a.who, item.a.hook, item.from ??= new THREE.Vector3()), to = this.getPlace(item.b.who, item.b.hook, item.to ??= new THREE.Vector3())
            if(from && to && from.distanceTo(this.game.player.position) < 120)
                items.push({ key: item.key, from, to, length: item.line.length, tension: item.pull ? clamp(item.line.tension / item.line.most, 0, 1) : from.distanceTo(to) > item.line.length ? 0.4 : 0, thick: item.type === 'strap' ? 1.5 : item.type === 'winch' ? 0.75 : 1.1 })
        }
        this.addWires(items)
        const preview = this.panel.getPreview()
        preview && items.push(preview)
        this.wasDrawn = items.length > 0
        this.ropes ??= new RopeView(this.game, this.kit.trail.ropeGeometry)
        this.ropes.update(items, delta)
    }

    getKilonewtons(value)
    {
        return value * KN
    }
}
