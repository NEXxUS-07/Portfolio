import * as THREE from 'three/webgpu'
import { clamp } from '../utilities/maths.js'

const GOAL = 40                 // Seconds with the crown to win
const LONGEST = 180             // Seconds of one round
const REACH = 2.7               // Metres to take the crown
const SHIELD = 2                // Seconds nobody can take it
const LEAST = 4                 // Riders. Computer riders fill the free places
const BEAT = 0.25               // Seconds between two messages of the referee
const BOTS = [ { name: 'Turbo', colour: 0 }, { name: 'Pixel', colour: 4 }, { name: 'Sandy', colour: 2 } ]
const STORAGE_KEY = 'ride-crown'

const angleTo = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from))

/**
 * Crown Chase: keep the crown while everybody hunts you.
 * One of the players is the referee: who came to the room first. The referee moves the computer riders and says who has
 * the crown, all the others only show it. If the referee leaves, the next one goes on from the last message.
 * Players are known by their number in the room. Computer riders have the numbers -1 to -3.
 */
export class Crown
{
    constructor(party)
    {
        this.party = party
        this.game = party.game
        this.world = null
        this.wins = 0
        try { this.wins = Math.max(0, parseInt(localStorage.getItem(STORAGE_KEY)) || 0) } catch(error) {}
        this.place = new THREE.Vector3()
        this.buffers = {}

        const list = this.list = document.createElement('ol')
        list.className = 'scores'
        this.game.worlds.hud.goal.after(list)
        this.rows = new Map()
    }

    get me()
    {
        return this.party.link.me?.number ?? 0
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
        this.last = null
        this.set({ phase: 'wait', time: 0, holder: null, shield: 0, scores: {}, bots: 0, round: 0 })
        this.bots = BOTS.map((settings, index) => ({ ...settings, number: - 1 - index, x: 0, z: 0, yaw: 0, speed: 0, rest: 0, side: index % 2 ? 1 : - 1 }))
        this.game.worlds.hud.goal.textContent = ''
        this.list.replaceChildren()
        this.rows.clear()
    }

    end()
    {
        this.world = null
        this.list.replaceChildren()
        this.rows.clear()
        for(const { number } of BOTS.map((_, i) => ({ number: - 1 - i })))
            this.party.removeRider(`bot${number}`)
    }

    set(state)
    {
        this.state = state
    }

    // Everybody in the arena, as { number, name, x, y, z }
    getPlayers(local)
    {
        const { party, world, state } = this
        const players = [ { number: this.me, name: 'You', isMe: true, x: local.x, y: local.y, z: local.z } ]
        for(const peer of party.link.peers.values())
        {
            const rider = party.riders.get(peer.id)
            // Also not who left the tab open somewhere behind
            if(!peer.isOpen || !rider?.isKnown || performance.now() / 1000 - rider.samples.at(- 1).time > 3 || rider.isFlying || party.getWorldName(rider) !== 'crown')
                continue
            players.push({ number: peer.number, name: peer.name, rider, x: world.origin.x - rider.position.x, y: rider.position.y, z: world.origin.z - rider.position.z })
        }
        const humans = players.length
        for(let i = 0; i < state.bots; i++)
        {
            const bot = this.bots[i], rider = party.riders.get(`bot${bot.number}`)
            players.push(this.isReferee || !rider?.isKnown ? { number: bot.number, name: bot.name, bot, rider, x: bot.x, y: 0.9, z: bot.z } : { number: bot.number, name: bot.name, bot, rider, x: world.origin.x - rider.position.x, y: 0.9, z: world.origin.z - rider.position.z })
        }
        return { players, humans }
    }

    /**
     * Rounds, by the referee
     */
    newRound(players)
    {
        const { state } = this
        this.set({ phase: 'ready', time: 3, holder: null, shield: 0, scores: {}, bots: state.bots, round: state.round + 1 })
        for(const { bot, number } of players)
            if(bot)
            {
                const [ x, z ] = this.world.getSpawn(1 - number)
                Object.assign(bot, { x, z, yaw: Math.atan2(z, - x), speed: 0, rest: 0 })
            }
        this.sent = 0
    }

    again()
    {
        if(this.state.phase !== 'over')
            return
        if(this.isReferee)
            this.wantsAgain = true
        else
            this.party.link.say({ e: 'again' })
    }

    referee(delta, players, humans)
    {
        const { state } = this
        const bots = clamp(LEAST - humans, 0, BOTS.length)
        if(bots !== state.bots)
        {
            for(let i = state.bots; i < bots; i++)
            {
                const [ x, z ] = this.world.getSpawn(2 + i)
                Object.assign(this.bots[i], { x, z, yaw: Math.atan2(z, - x), speed: 0, rest: 0 })
            }
            state.bots = bots
            players = this.getPlayers(this.local).players
        }

        if(state.phase === 'wait')
        {
            // Friends need a moment to arrive
            state.time += delta
            if(state.time > (this.isWaiting && humans < 2 ? 9 : humans > 1 ? 4 : 1.2))
                this.newRound(players)
        }
        else if(state.phase === 'ready')
        {
            if((state.time -= delta) <= 0)
            {
                state.phase = 'play'
                state.time = 0
                this.sent = 0
            }
        }
        else if(state.phase === 'play')
        {
            state.time += delta
            this.moveBots(delta, players)
            this.judge(delta, players)
        }
        else if(state.phase === 'over')
        {
            state.time += delta
            if(this.wantsAgain)
                this.newRound(players)
        }
        this.wantsAgain = false

        // The others hear about it
        if((this.sent -= delta) <= 0 && this.party.isOn)
        {
            this.sent = BEAT
            this.party.link.say({ e: 'crown', p: state.phase, t: Math.round(state.time * 10) / 10, h: state.holder, i: Math.round(state.shield * 10) / 10, b: state.bots, r: state.round, w: state.winner ?? null, s: Object.entries(state.scores).map(([ number, value ]) => [ + number, Math.round(value * 10) ]) })
        }
        this.sendBots(delta)
    }

    judge(delta, players)
    {
        const { state } = this
        let holder = players.find(({ number }) => number === state.holder)
        if(!holder && state.holder !== null)
            state.holder = null
        state.shield = Math.max(0, state.shield - delta)
        const place = holder ?? { x: 0, y: 1, z: 0 }
        if(state.shield <= 0)
        {
            let best = holder ? REACH : 3, taker = null
            for(const player of players)
            {
                if(player === holder || player.bot?.rest > 0)
                    continue
                const away = Math.hypot(player.x - place.x, (player.y - place.y) * 0.8, player.z - place.z)
                if(away < best)
                {
                    best = away
                    taker = player
                }
            }
            if(taker)
            {
                if(holder?.bot)
                    holder.bot.rest = 1.6
                state.holder = taker.number
                state.shield = SHIELD
                holder = taker
                this.sent = 0
            }
        }
        if(holder)
            state.scores[holder.number] = (state.scores[holder.number] ?? 0) + delta
        const best = Math.max(0, ...Object.values(state.scores))
        if(best >= GOAL || state.time >= LONGEST && best > 0)
        {
            state.winner = + Object.entries(state.scores).sort((a, b) => b[1] - a[1])[0][0]
            state.phase = 'over'
            state.time = 0
            this.sent = 0
        }
    }

    /**
     * Computer riders
     */
    moveBots(delta, players)
    {
        const { state, world } = this
        const holder = players.find(({ number }) => number === state.holder)
        const mine = state.scores[this.me] ?? 0
        const theirs = Math.max(0, ...Object.entries(state.scores).filter(([ number ]) => + number < 0).map(([ , value ]) => value))
        // A bit faster when the player is far ahead, a bit slower when far behind
        const effort = clamp((mine - theirs) / 60, - 0.18, 0.12)

        for(let i = 0; i < state.bots; i++)
        {
            const bot = this.bots[i]
            bot.rest = Math.max(0, bot.rest - delta)
            const isHolder = state.holder === bot.number
            let wanted
            if(isHolder)
            {
                // Away from everybody, and from the walls
                let x = - bot.x / 34, z = - bot.z / 22
                x *= Math.abs(x)
                z *= Math.abs(z)
                for(const player of players)
                {
                    if(player.bot === bot)
                        continue
                    const dx = bot.x - player.x, dz = bot.z - player.z, away = Math.max(1, Math.hypot(dx, dz))
                    x += dx / away * 9 / (away + 2)
                    z += dz / away * 9 / (away + 2)
                }
                wanted = Math.atan2(- z, x)
            }
            else
            {
                // Where the crown will be. Each comes from another side
                const target = holder ?? { x: 0, z: 0 }
                const away = Math.hypot(target.x - bot.x, target.z - bot.z)
                const side = holder ? Math.min(7, away * 0.35) * (i - 1) : 0
                const ahead = holder ? this.velocity.get(holder.number) ?? { x: 0, z: 0 } : { x: 0, z: 0 }
                const time = Math.min(1.1, away / 14)
                const heading = Math.atan2(target.z - bot.z, target.x - bot.x)
                wanted = Math.atan2(- (target.z + ahead.z * time + Math.cos(heading) * side - bot.z), target.x + ahead.x * time - Math.sin(heading) * side - bot.x)
            }

            // Around what stands in the way
            let best = wanted, bestCost = Infinity
            for(let k = 0; k < 11; k++)
            {
                const turn = Math.ceil(k / 2) * (k % 2 ? 1 : - 1) * 0.3 * bot.side
                const angle = wanted + turn
                let cost = Math.abs(turn) + Math.abs(angleTo(bot.yaw, angle)) * 0.25
                for(const reach of [ 2.5, 5, 8 ])
                {
                    const x = bot.x + Math.cos(angle) * reach, z = bot.z - Math.sin(angle) * reach
                    if(Math.abs(x) > 38.5 || Math.abs(z) > 25.5 || world.obstacles.some(([ ox, oz, r ]) => Math.hypot(x - ox, z - oz) < r + 0.4))
                        cost += 9 / reach
                }
                if(cost < bestCost)
                {
                    bestCost = cost
                    best = angle
                }
            }
            const turn = angleTo(bot.yaw, best)
            const most = delta * 3.1
            bot.yaw += clamp(turn, - most, most)
            const top = (bot.rest > 0 ? 4 : isHolder ? 11.8 : 12.6 - i * 0.7) * (1 + effort)
            const speed = top * (1 - Math.min(0.45, Math.abs(turn) * 0.3))
            bot.speed += clamp(speed - bot.speed, - 22 * delta, 13 * delta)
            bot.x += Math.cos(bot.yaw) * bot.speed * delta
            bot.z -= Math.sin(bot.yaw) * bot.speed * delta
            for(let j = 0; j < state.bots; j++)
            {
                const other = this.bots[j], dx = bot.x - other.x, dz = bot.z - other.z, away = Math.hypot(dx, dz)
                if(j !== i && away < 1.8)
                {
                    bot.x += dx / (away || 1) * (1.8 - away) * 0.5
                    bot.z += dz / (away || 1) * (1.8 - away) * 0.5
                }
            }
            world.keepIn(bot)
        }
    }

    sendBots(delta)
    {
        this.botTime = (this.botTime ?? 0) - delta
        const { bots } = this.state
        if(this.botTime > 0 || !bots || !this.party.isOn)
            return
        this.botTime = 0.08
        const view = this.buffers[bots] ??= new DataView(new ArrayBuffer(4 + bots * 12))
        view.setUint32(0, bots)
        for(let i = 0; i < bots; i++)
        {
            const { x, z, yaw } = this.bots[i]
            view.setFloat32(4 + i * 12, x)
            view.setFloat32(8 + i * 12, z)
            view.setFloat32(12 + i * 12, yaw)
        }
        this.party.link.sendState(view.buffer)
    }

    /**
     * From the referee
     */
    hear(number, message)
    {
        if(!this.world)
            return
        if(message.e === 'again')
        {
            if(this.isReferee && this.state.phase === 'over')
                this.wantsAgain = true
            return
        }
        const { p, t, h, i, b, r, w, s } = message
        // The lowest number decides, also when two believe it's them
        if(this.isReferee && number > this.me || ![ 'wait', 'ready', 'play', 'over' ].includes(p) || ![ t, i, b, r ].every(Number.isFinite) || !Array.isArray(s) || s.length > 12)
            return
        this.heard = { number, time: performance.now() }
        const scores = {}
        for(const item of s)
            if(Array.isArray(item) && Number.isInteger(item[0]) && Number.isFinite(item[1]))
                scores[item[0]] = clamp(item[1] / 10, 0, LONGEST)
        this.set({ phase: p, time: t, holder: Number.isInteger(h) ? h : null, shield: i, bots: clamp(Math.floor(b), 0, BOTS.length), round: Math.floor(r), winner: Number.isInteger(w) ? w : null, scores })
    }

    hearBots(number, view)
    {
        if(!this.world || this.isReferee || this.heard?.number !== number)
            return
        const count = Math.min(BOTS.length, (view.byteLength - 4) / 12)
        for(let i = 0; i < count; i++)
        {
            const x = view.getFloat32(4 + i * 12), z = view.getFloat32(8 + i * 12), yaw = view.getFloat32(12 + i * 12)
            if(![ x, z, yaw ].every(Number.isFinite) || Math.abs(x) > 60 || Math.abs(z) > 60)
                continue
            Object.assign(this.bots[i], { x, z, yaw })
            const rider = this.party.riders.get(`bot${this.bots[i].number}`)
            if(rider)
                this.party.addSample(rider, ...this.getPose(this.bots[i]))
        }
    }

    // On the map
    getPose({ x, z, yaw })
    {
        return [ this.world.at(x, 0.87, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw + Math.PI) ]
    }

    /**
     * Each image
     */
    update(delta, local)
    {
        const { party, world } = this
        const now = performance.now()
        this.local = local
        // Back from another tab: somebody else may have gone on
        if(now - (this.lastUpdate ?? now) > 2000 && party.isOn)
        {
            this.isReferee = false
            this.age = 0
        }
        this.lastUpdate = now
        this.age += delta
        let { players, humans } = this.getPlayers(local)

        // The first of the room. New ones listen for a moment before they decide anything
        const isFirst = players.every(player => player.bot || player.isMe || player.number > this.me)
        const isAlone = humans === 1
        const isQuiet = !this.heard || now - this.heard.time > 1500
        const wasReferee = this.isReferee
        this.isReferee = isFirst && (wasReferee || this.age > (party.link.peers.size ? 1.6 : 0.2)) && (isAlone || isQuiet || wasReferee || this.heard.number > this.me)

        // How fast they go, for the hunters
        this.velocity ??= new Map()
        for(const { number, x, z } of players)
        {
            const item = this.velocity.get(number) ?? { x: 0, z: 0, px: x, pz: z }
            if(delta > 0)
            {
                const k = Math.min(1, delta * 8)
                item.x += (clamp((x - item.px) / delta, - 25, 25) - item.x) * k
                item.z += (clamp((z - item.pz) / delta, - 25, 25) - item.z) * k
            }
            item.px = x
            item.pz = z
            this.velocity.set(number, item)
        }

        if(this.isReferee)
            this.referee(delta, players, humans)
        else if(this.state.phase === 'play' || this.state.phase === 'wait' || this.state.phase === 'over')
            this.state.time += delta
        else if(this.state.phase === 'ready')
            this.state.time -= delta
        ;({ players } = this.getPlayers(local))

        this.showBots()
        this.showCrown(players)
        this.tell(players)
    }

    showBots()
    {
        const { party, state } = this
        for(let i = 0; i < BOTS.length; i++)
        {
            const bot = this.bots[i], id = `bot${bot.number}`
            if(i >= state.bots)
            {
                party.removeRider(id)
                continue
            }
            if(!party.riders.has(id))
                party.addRider({ id, name: bot.name, colour: bot.colour }, true)
            if(this.isReferee)
            {
                const rider = party.riders.get(id)
                const [ position, quaternion ] = this.getPose(bot)
                rider.direct = { position, quaternion }
                rider.isKnown = true
            }
            else
                party.riders.get(id).direct = null
        }
    }

    showCrown(players)
    {
        const holder = players.find(({ number }) => number === this.state.holder)
        const { place, world } = this
        if(holder)
            place.set(holder.x, holder.y + (holder.isMe ? 1.45 : 1.55), holder.z)
        else
            place.set(0, 2.1 + Math.sin(world.time * 2) * 0.2, 0)
        world.setCrown(place, !!holder, !!holder?.isMe)
        for(const { rider, number } of players)
            if(rider)
                rider.hasCrown = number === this.state.holder
    }

    getName(number, players)
    {
        return players.find(player => player.number === number)?.name ?? BOTS[- 1 - number]?.name ?? 'Someone'
    }

    // Words, sounds and the list of seconds
    tell(players)
    {
        const { state, world, game } = this
        const before = this.last
        const { hud } = game.worlds
        const second = Math.ceil(state.time)
        const isMine = state.holder === this.me && state.phase === 'play'

        if(!before || before.round !== state.round || before.phase !== state.phase)
        {
            if(state.phase === 'ready' || state.phase === 'wait')
                game.worlds.hideCard()
            if(state.phase === 'play' && before?.phase === 'ready')
            {
                world.say('Go!', 1)
                world.sound('whistle', game.player.position.clone())
            }
            if(state.phase === 'over' && before)
                this.celebrate(players)
        }
        if(state.phase === 'ready' && (before?.phase !== 'ready' || before.second !== second) && second > 0)
        {
            world.say(String(second), 0.8)
            world.sound('click')
        }
        if(state.phase === 'play' && before?.phase === 'play' && before.holder !== state.holder)
        {
            if(isMine)
            {
                world.say('You have the crown!', 1.3)
                world.sound('coin', game.player.position.clone())
                game.haptics?.play('boost')
            }
            else if(before.holder === this.me)
            {
                world.say(`${this.getName(state.holder, players)} took it!`, 1.3)
                game.audio.groups.get('hitMetal')?.playRandomNext?.(6, game.player.position.clone())
                game.haptics?.play('crash')
            }
            else
                world.sound('click')
        }
        // The last seconds
        const most = Math.max(0, ...Object.values(state.scores))
        const left = Math.ceil(GOAL - most)
        if(state.phase === 'play' && left <= 5 && left > 0 && before?.left !== left)
            world.sound('click')

        const goal = state.phase === 'wait' ? 'Get ready' : state.phase === 'over' ? 'Round over' : isMine ? 'Ride away! Keep the crown' : state.holder === null ? 'Take the crown in the middle' : `Catch ${this.getName(state.holder, players)}`
        if(hud.goal.textContent !== goal)
            hud.goal.textContent = goal

        this.last = { phase: state.phase, round: state.round, holder: state.holder, second, left }

        if(this.shown && performance.now() - this.shown < 200)
            return
        this.shown = performance.now()
        const sorted = players.map(({ number, name, isMe, bot, rider }) => ({ number, name, isMe, colour: isMe ? '#d5ff95' : rider?.tint ?? '#ffffff', score: state.scores[number] ?? 0 })).sort((a, b) => b.score - a.score)
        for(const [ number, row ] of this.rows)
            if(!sorted.some(item => item.number === number))
            {
                row.element.remove()
                this.rows.delete(number)
            }
        sorted.forEach((item, index) =>
        {
            let row = this.rows.get(item.number)
            if(!row)
            {
                const element = document.createElement('li')
                const name = document.createElement('span'), value = document.createElement('b'), bar = document.createElement('i')
                name.textContent = item.name
                element.append(bar, name, value)
                row = { element, value, bar }
                this.rows.set(item.number, row)
            }
            if(this.list.children[index] !== row.element)
                this.list.insertBefore(row.element, this.list.children[index] ?? null)
            row.bar.style.background = item.colour
            row.bar.style.transform = `scaleX(${clamp(item.score / GOAL, 0, 1)})`
            row.value.textContent = Math.floor(item.score)
            row.element.classList.toggle('is-holder', item.number === state.holder)
        })
    }

    celebrate(players)
    {
        const { state, game, world } = this
        const isWon = state.winner === this.me
        const mine = Math.floor(state.scores[this.me] ?? 0)
        if(isWon)
        {
            this.wins++
            try { localStorage.setItem(STORAGE_KEY, this.wins) } catch(error) {}
            world.sound('fanfare')
            game.haptics?.play('win')
            game.world.confetti?.pop(game.player.position.clone())
        }
        game.upgrades.earn(isWon ? 80 : 25)
        const name = this.getName(state.winner, players)
        world.say(isWon ? 'You won!' : `${name} won`, 2)
        game.worlds.showCard({
            title: isWon ? 'You keep the crown!' : `${name} keeps the crown`,
            text: isWon ? 'Nobody could catch you.' : 'So close. One more round?',
            facts: [ [ `${mine} s`, ' with the crown' ], [ String(this.wins), this.wins === 1 ? ' round won so far' : ' rounds won so far' ] ],
            buttons: [ { label: 'Play again', isMain: true, action: () => { this.again() } }, { label: 'Leave', action: () => { game.worlds.leave() } } ],
            isGold: isWon
        })
    }
}
