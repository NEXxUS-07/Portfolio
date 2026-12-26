import { PAINTS } from '../Cars.js'
import { CARS, MAPS } from '../../../data/offroad.js'
import { BYTES } from '../../../data/soil.js'
import { clamp } from '../../utilities/maths.js'

const STORAGE_KEY = 'ride-convoy'
const MAP_NAMES = Object.keys(MAPS), MODE_NAMES = [ 'race', 'explore', 'skill', 'extreme' ]
const CHUNK = 130                           // Cells of the ground in one message: Party/Link.js takes 1200 bytes at most
const CELL = 5 + BYTES                      // Bytes of each: where, how deep the rut is, and what the tyres made of the ground
const QUEUE = 9000                          // Most that wait for one friend
const QUIET = 1.4                           // Seconds between two phrases
const HELP = 60, HELP_TIME = 45             // Metres and seconds in which somebody could come
const REACH = 9                             // Metres to hand something over

export const PHRASES = [
    'Need help', "I'm stuck", 'Connect your rope', 'Accept my request', 'Start pulling', 'Stop pulling', 'Release brakes', 'Reverse slowly', 'Turn left',
    'Turn right', 'Follow me', 'Wait here', 'Need fuel', 'Need repairs', 'Low battery', 'Vehicle overturned', 'Disconnect rope', 'Thank you'
]
export const MARKS = [
    { title: 'Danger', colour: '#ff5038' }, { title: 'Deep mud', colour: '#c58a4a' }, { title: 'Other route', colour: '#6fc3ff' }, { title: 'Fuel required', colour: '#ffd84a' },
    { title: 'Recovery needed', colour: '#ff8a2a' }, { title: 'Meeting point', colour: '#ffffff' }, { title: 'Safe crossing', colour: '#7be08a' }
]
export const GOODS = {
    can: { title: 'Fuel can', key: 'cans' },
    kit: { title: 'Repair kit', key: 'kits' }
}
// What was done, and from how much on it is worth a word
export const DEEDS = {
    pulled: { title: 'Cars pulled free', badges: [ [ 1, 'First rescue' ], [ 5, 'Tow truck' ], [ 25, 'Guardian of the trail' ] ] },
    righted: { title: 'Cars turned over', badges: [ [ 1, 'Back on its wheels' ], [ 10, 'Heavy lifter' ] ] },
    given: { title: 'Things given', badges: [ [ 1, 'Good neighbour' ], [ 10, 'Supply line' ] ] },
    trained: { title: 'Trainings done', badges: [ [ 1, 'Rope licence' ] ] }
}

/**
 * Those of the room who drive together: how their cars are, short phrases, marks on the map, spare fuel for others, the same ruts.
 * Messages are { e: 'crew', a, ... }
 */
export class Convoy
{
    constructor(kit)
    {
        this.kit = kit
        this.game = kit.game
        this.marks = new Map()
        this.queues = new Map()         // Ruts on the way to each friend
        this.offer = null               // From somebody: { id, name, good, number }
        this.gift = null                // To somebody
        this.said = this.time = this.sent = this.rutTime = this.stuck = 0
        this.deeds = Object.fromEntries(Object.keys(DEEDS).map(name => [ name, 0 ]))
        try { Object.assign(this.deeds, JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? {}) } catch(error) {}
    }

    get trail()
    {
        return this.kit.trail
    }

    get party()
    {
        return this.game.party?.isOn ? this.game.party : null
    }

    say(message)
    {
        this.party?.link.say({ e: 'crew', ...message })
    }

    count(name)
    {
        const now = this.deeds[name] = (Number(this.deeds[name]) || 0) + 1
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.deeds)) } catch(error) {}
        const badge = DEEDS[name].badges.find(([ amount ]) => amount === now)
        badge && this.game.world.arena.hud.say(`Badge: ${badge[1]}`, 3)
    }

    /**
     * From the others
     */
    hear(rider, message)
    {
        const { a } = message, { rope } = this.kit, isMine = message.to === this.party.link.me.id
        if(rope.blocked.has(rider.id))
            return
        const now = performance.now()
        if(a === 'car')
        {
            const share = (value) => clamp(Number(value) || 0, 0, 100) / 100, flags = Number(message.s) || 0
            rider.status = { damage: share(message.d), fuel: share(message.f), charge: share(message.w), isStuck: !!(flags & 1), isOver: !!(flags & 2), map: MAP_NAMES[message.m] ?? null, drive: this.readDrive(message.g) }
            if(Number.isInteger(message.p) && PAINTS[message.p])
                rider.paint = message.p
            this.party.hearDrive(rider)
        }
        else if(a === 'say' && PHRASES[message.i] && now - (rider.lastSaid ?? 0) > QUIET * 700)
        {
            rider.lastSaid = now
            rider.phrase = { text: PHRASES[message.i], until: now + 6000 }
            if(this.kit.isOn && rider.isTruck)
            {
                rope.panel.log(`${rider.name}: ${PHRASES[message.i]}`)
                this.game.audio.groups.get('click')?.play()
            }
        }
        else if(a === 'mark' && MARKS[message.i] && [ message.x, message.z ].every(value => Number.isFinite(value) && Math.abs(value) < 3000))
        {
            this.addMark(rider.id, rider.name, message.i, message.x, message.z)
            this.kit.isOn && rope.panel.log(`${rider.name} marked: ${MARKS[message.i].title}`)
        }
        else if(a === 'unmark')
            this.marks.delete(rider.id)
        else if(a === 'ruts?' && this.isTeller(rider))
            this.queueRuts(this.getGround(this.game.physicalVehicle.car.soil.cells.keys(), this.game.physicalVehicle.car.ruts), rider.id)
        // Hand over: offered, taken, given. Only "given" adds something, and only once
        else if(a === 'offer' && isMine && GOODS[message.g] && Number.isInteger(message.n))
        {
            if(this.offer || !this.trail.run || rope.allowed === 'none' || now < (rider.nextOffer ?? 0))
                return this.say({ a: 'refuse', to: rider.id, n: message.n })
            rider.nextOffer = now + 3000
            this.offer = { id: rider.id, name: rider.name, good: message.g, number: message.n, left: 15 }
            rope.panel.showRequest()
            this.game.haptics?.play('near')
        }
        else if(a === 'refuse' && isMine && this.gift?.number === message.n && this.gift.id === rider.id)
        {
            this.gift = null
            rope.tell(`${rider.name} doesn't take it`)
        }
        else if(a === 'take' && isMine && this.gift?.number === message.n && this.gift.id === rider.id)
        {
            const { run } = this.trail, { good } = this.gift, { key, title } = GOODS[good]
            this.gift = null
            if(!run || !(run[key] > 0))
                return
            run[key]--
            this.trail.showCans()
            this.say({ a: 'given', to: rider.id, n: message.n })
            this.count('given')
            rope.tell(`${title} given to ${rider.name}`, 'good')
            this.game.audio.groups.get('alarm')?.play(this.game.player.position.clone())
        }
        else if(a === 'given' && isMine && this.awaited?.number === message.n && this.awaited.id === rider.id)
        {
            const { run } = this.trail, { key, title } = GOODS[this.awaited.good]
            this.awaited = null
            if(!run)
                return
            run[key]++
            this.trail.showCans()
            rope.tell(`${title} from ${rider.name}`, 'good')
        }
    }

    /**
     * To the others
     */
    speak(i)
    {
        const now = performance.now()
        if(now - this.said < QUIET * 1000)
            return
        this.said = now
        this.say({ a: 'say', i })
        this.kit.rope.panel.log(`You: ${PHRASES[i]}`)
    }

    mark(i)
    {
        const { x, z } = this.game.player.position
        this.addMark('me', 'You', i, Math.round(x), Math.round(z))
        this.say({ a: 'mark', i, x: Math.round(x), z: Math.round(z) })
    }

    // One of everybody, the last one counts
    addMark(id, name, i, x, z)
    {
        this.marks.set(id, { ...MARKS[i], name, x, z, y: this.game.terrain.getHeight(x, z) + 2.4 })
    }

    unmark()
    {
        this.marks.delete('me')
        this.say({ a: 'unmark' })
    }

    give(good, other)
    {
        const { run } = this.trail, { tell } = this.kit.rope, say = tell.bind(this.kit.rope)
        if(!run || !(run[GOODS[good].key] > 0))
            return say(`No ${GOODS[good].title.toLowerCase()} left`)
        if(!other?.rider)
            return say('Nobody is near')
        if(other.away > REACH)
            return say(`Drive closer: ${other.away.toFixed(0)} m of ${REACH} m`)
        if(this.gift)
            return say('Wait for the answer first')
        this.gift = { id: other.id, good, number: Math.floor(Math.random() * 1e9), left: 17 }
        this.say({ a: 'offer', to: other.id, g: good, n: this.gift.number })
        say(`Offered to ${other.name}`)
    }

    answer(isYes)
    {
        const { offer } = this
        if(!offer)
            return
        this.offer = null
        if(isYes)
            this.awaited = offer
        this.say({ a: isYes ? 'take' : 'refuse', to: offer.id, n: offer.number })
        this.kit.rope.panel.hideRequest()
    }

    /**
     * Ruts: what the own tyres pressed goes to all, who comes later asks for the whole
     */
    get mapIndex()
    {
        const { run } = this.trail
        return run?.isTogether && run.state !== 'waiting' ? MAP_NAMES.indexOf(run.map) : - 1
    }

    // What is driven just now, so that a friend can come along later: map, stage, mode, night, seed
    getDrive()
    {
        const { run } = this.trail
        return run?.state === 'running' ? [ MAP_NAMES.indexOf(run.map), run.stage, MODE_NAMES.indexOf(run.mode), run.isNight ? 1 : 0, run.seed ?? 0 ] : []
    }

    readDrive(list)
    {
        if(!Array.isArray(list) || list.length !== 5 || !list.every(Number.isInteger) || !MAP_NAMES[list[0]] || !(list[1] >= 0 && list[1] <= 4) || !MODE_NAMES[list[2]])
            return null
        return { map: MAP_NAMES[list[0]], stage: list[1], mode: MODE_NAMES[list[2]] === 'skill' ? 'race' : MODE_NAMES[list[2]], isNight: list[3] === 1, seed: list[4] }
    }

    // One is enough to answer: who was in the room first, of those on this map
    isTeller(asking)
    {
        const { link, riders } = this.party, { mapIndex } = this
        if(mapIndex < 0 || !this.game.physicalVehicle.car.ruts.size)
            return false
        return ![ ...link.peers.values() ].some(peer => peer.id !== asking.id && peer.isOpen && peer.number < link.me.number && riders.get(peer.id)?.status?.map === MAP_NAMES[mapIndex])
    }

    // What each friend still has to get. It stays here until the line took it: a slow or broken one only makes it later
    queueRuts(ruts, id = null)
    {
        const { peers } = this.party.link
        for(const known of this.queues.keys())
            peers.has(known) || this.queues.delete(known)
        for(const to of id ? [ id ] : peers.keys())
        {
            let queue = this.queues.get(to)
            queue || this.queues.set(to, queue = new Map())
            for(const [ key, depth ] of ruts)
                depth > (queue.get(key) ?? - 1) && queue.set(key, depth)
            for(const key of queue.keys())
            {
                if(queue.size <= QUEUE)
                    break
                queue.delete(key)
            }
        }
    }

    // The ruts, and the cells that were only rolled firm or churned up
    getGround(keys, pressed)
    {
        const { ruts } = this.game.physicalVehicle.car, ground = new Map(pressed)
        for(const key of keys)
            ground.has(key) || ground.set(key, ruts.get(key) ?? 0)
        return ground
    }

    sendRuts()
    {
        const { soil } = this.game.physicalVehicle.car, { rain } = this.trail.hazards
        for(const [ id, queue ] of this.queues)
            while(queue.size)
            {
                const part = []
                for(const cell of queue)
                    if(part.push(cell) === CHUNK)
                        break
                const view = new DataView(new ArrayBuffer(4 + part.length * CELL))
                view.setUint8(0, 2)
                view.setUint8(1, this.mapIndex)
                view.setUint16(2, part.length)
                part.forEach(([ key, depth ], i) =>
                {
                    view.setInt32(4 + i * CELL, key)
                    view.setUint8(8 + i * CELL, clamp(Math.round(depth * 250), 0, 255))
                    soil.write(view, 9 + i * CELL, key, rain)
                })
                if(!this.party.link.sendBulk(view.buffer, id))
                    break
                for(const [ key ] of part)
                    queue.delete(key)
            }
    }

    hearRuts(id, view)
    {
        if(view.byteLength < 4 || view.getUint8(0) !== 2 || view.getUint8(1) !== this.mapIndex || !this.party?.riders.has(id))
            return
        const count = view.getUint16(2), { car } = this.game.physicalVehicle
        if(view.byteLength !== 4 + count * CELL)
            return
        for(let i = 0; i < count; i++)
        {
            const key = view.getInt32(4 + i * CELL), depth = view.getUint8(8 + i * CELL) / 250
            // The deeper one is right, whoever hears it first
            depth > (car.ruts.get(key) ?? 0) && car.ruts.set(key, Math.min(0.4, depth))
            car.soil.read(view, 9 + i * CELL, key)
        }
        car.wash()
    }

    /**
     * Somebody could come and help: then the tow truck of the mountain waits
     */
    isHelped(seconds)
    {
        const { run } = this.trail, { rope } = this.kit
        if(rope.own.some(({ other }) => other.rider))
            return true
        return !!run?.isTogether && seconds < HELP_TIME && rope.getRiders().some(({ away }) => away < HELP)
    }

    update(delta)
    {
        const { party, trail, kit } = this, { player, physicalVehicle: vehicle } = this.game
        for(const name of [ 'gift', 'offer' ])
            if(this[name] && (this[name].left -= delta) < 0)
                name === 'offer' ? this.answer(false) : this[name] = null
        this.stuck = Math.abs(trail.box?.raw ?? player.accelerating) > 0.4 && kit.isRunning && !vehicle.handbrake && vehicle.xzSpeed < 0.35 ? this.stuck + delta : 0
        if(!party)
            return
        this.time += delta
        this.sent -= delta
        if(this.sent < 0)
        {
            this.sent = 1.5
            const { mapIndex } = this, isOver = vehicle.upward.y < 0.35
            const state = [ Math.round(trail.damage * 20) * 5, Math.round(trail.fuel * 20) * 5, Math.round(trail.winch.charge * 10) * 10, (this.stuck > 2.5 ? 1 : 0) | (isOver ? 2 : 0), mapIndex, party.link.peers.size, trail.records.choice.paint, ...this.getDrive() ].join()
            if(state !== this.state || this.time > 12)
            {
                this.state = state
                this.time = 0
                const [ d, f, w, s, m, , p, ...g ] = state.split(',').map(Number)
                this.say({ a: 'car', d, f, w, s, m, p, g })
            }
            if(mapIndex !== this.lastMap)
            {
                this.queues.clear()
                this.lastMap = mapIndex
                this.asks = mapIndex < 0 ? 0 : 3
            }
            // Until somebody could hear it
            if(this.asks > 0 && [ ...party.link.peers.values() ].some(peer => peer.isOpen))
            {
                this.asks--
                this.say({ a: 'ruts?' })
            }
        }
        this.rutTime -= delta
        const { pressed, soil } = vehicle.car
        if(this.rutTime < 0)
        {
            this.rutTime = 0.5
            if((pressed.size || soil.changed.size) && this.mapIndex >= 0 && party.link.peers.size)
                this.queueRuts(this.getGround(soil.changed, pressed))
            pressed.clear()
            soil.changed.clear()
            this.mapIndex >= 0 ? this.sendRuts() : this.queues.clear()
        }
    }

    // All of the convoy: the closest first
    getMembers()
    {
        return this.kit.rope.getRiders().map(end => ({ ...end, carName: CARS[end.car].title ?? end.car, state: this.kit.rope.getState(end) })).sort((a, b) => a.away - b.away)
    }
}
