import * as THREE from 'three/webgpu'
import { Game } from '../Game.js'
import { Player } from '../Player.js'
import { Warmup } from '../Warmup.js'
import { WORLDS } from '../Worlds/Worlds.js'
import { Crown } from './Crown.js'
import { Drag } from './Drag.js'
import { Moto } from './Moto.js'
import { Lead } from './Lead.js'
import { Voice } from './Voice.js'
import { MOTO_PLACES } from '../Worlds/places.js'
import { WORLD_NAMES } from '../../data/championship.js'
import { buildRival } from '../World/Props.js'
import { getCar, loadCars, loadLightCar } from '../World/Cars.js'
import { OtherCar } from '../World/OtherCar.js'
import { PAINTS } from '../World/Cars.js'
import { CARS, MAPS } from '../../data/offroad.js'
import { clamp } from '../utilities/maths.js'
import { Link } from './Link.js'
import { FriendsList } from './FriendsList.js'
import { getName, SCAN } from './names.js'
import { Plates } from './Plates.js'
import { getSeat, keepSeat } from './Seat.js'
import { LONG } from '../World/Arrival.js'
import { Watch } from './Watch.js'

const COLOURS = [ '#ff5a3c', '#3aa0ff', '#ffc52e', '#b46bff', '#29c7a0', '#ff6fb1', '#f5f0e6', '#7bd13b' ]
const EMOJIS = [ '👋', '😂', '🔥', '❤️', '👍', '😎', '🏁', '😮' ]
const STORAGE_KEY = 'ride-party'
const LATE = 0.14, LATE_SLOW = 0.85      // Seconds behind, so that there is always a next position. LATE follows the network
const BYTES = 24
const GUESS = 0.22                      // Seconds a rider goes on when the next position is missing
const HEIGHT = 0.87                     // From the middle of the bike to the ground
const COUNTDOWN = 5
const GONE = 4.5                        // Seconds without a word on a direct line: disconnected
const READY = LONG + 3.3                // Seconds from the last chosen car to the start: loading, then the drone flight
const QUIET = 8                         // Seconds without a word: the rider has left, or is back under a new number
const FLYING = 1
const TRUCK = 2, NAMES = Object.keys(CARS)          // Which of the four cars is in the two bits after it
const WAIT = { peak: 40, amazon: 45, safari: 50, redrock: 50 }      // Seconds until the start at most: everybody chooses a car first. Sooner when all are there
const PLACES = { scanner: 720, camera: 940, vault: 1160, rooftop: 1400, crown: 1640, drag: 1900, sea: 1770, canyon: 3300, ...Object.fromEntries(WORLD_NAMES.map((name, i) => [ name, MOTO_PLACES[i][2] ])) }      // Small worlds, from their origin

const escape = (text) => String(text).replace(/[&<>"']/g, character => `&#${character.charCodeAt(0)};`)


/**
 * Other visitors on the same island, at the same time. Loaded when somebody opens the panel.
 */
export class Party
{
    static async open(room = null)
    {
        Party.get().show(room)
    }

    static get()
    {
        const { game } = Party
        return game.party ??= new Party()
    }

    // Straight into a game, from the map or a place of the city
    static play(name, map = null)
    {
        const { game } = Party
        game.party ??= new Party()
        game.party.play(name, map)
    }

    static get game()
    {
        return Game.getInstance()
    }

    constructor()
    {
        this.game = Game.getInstance()
        this.riders = new Map()
        this.race = null
        this.lastSent = 0
        this.buffer = new DataView(new ArrayBuffer(BYTES))
        this.name = ''
        try
        {
            this.name = String(localStorage.getItem(STORAGE_KEY) ?? '').slice(0, 14)
        }
        catch(error) {}

        this.link = new Link({
            change: () => { this.refresh() },
            gone: (id) => { this.miss(id); this.removeRider(id) },
            lost: () => { this.alert('Disconnected', 'Open the riders panel to join again', 'lost', 8) },
            trouble: (isLost) => { isLost ? this.alert('You are disconnected', 'Trying again…', 'lost', 6) : this.alert('Connected again', '', 'good') },
            state: (id, data, age) => { this.receive(id, data, age) },
            bulk: (id, view) => { this.game.convoy?.hearRuts(id, view) },
            message: (id, message, late) => { this.hear(id, message, late) },
            voice: (id, track, receiver) => { this.voice.hear(id, track, receiver) }
        }, () => this.getSlowState())

        this.crown = new Crown(this)
        this.drag = new Drag(this)
        this.moto = new Moto(this)
        this.voice = new Voice(this)
        this.missing = new Map()        // Names of those who disconnected: they may come back
        this.plates = new Plates()
        this.drives = new Set()         // Those a friend was asked about, or came along with
        this.setPanel()
        this.watch = new Watch(this)
        this.game.inputs.events.on('honk', (action) => { if(action.active && this.isOn) this.link.say({ e: 'honk' }) })
        this.game.ticker.events.on('tick', () => { this.update() }, 12)
        setInterval(() => { this.beat() }, 1000)
    }

    get isOn()
    {
        return !!this.link.me
    }

    save()
    {
        try { localStorage.setItem(STORAGE_KEY, this.name) } catch(error) {}
    }

    tell(title, text, seconds = 3, action = null)
    {
        this.game.notifications.show(`<div class="top"><div class="title">${escape(title)}</div></div><div class="bottom"><div class="description">${escape(text)}</div></div>`, 'achievement', seconds, action, 'party')
    }

    /**
     * Panel
     */
    setPanel()
    {
        const element = this.element = document.createElement('div')
        element.className = 'party'
        element.innerHTML = /* html */`
            <div class="sheet" role="dialog" aria-label="Riders online">
                <button class="close" aria-label="Close"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg></button>
                <div class="tabs" role="tablist"><button data-tab="ride" role="tab">Ride</button><button data-tab="friends" role="tab">Friends<b></b></button><button data-tab="games" role="tab">Games</button></div>
                <div class="out">
                    <p class="count"></p>
                    <form>
                        <label>Your name<input name="name" maxlength="14" autocomplete="nickname" autocapitalize="words" enterkeyhint="go" required></label>
                        <button class="is-main" type="submit">Join the riders</button>
                    </form>
                    <div class="more"><button class="scan"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SCAN}</svg><span>Scan code</span></button><button class="private">Private room</button><form class="by-number"><input name="room" inputmode="numeric" pattern="[1-9][0-9]{4}" maxlength="5" placeholder="Friend's number" aria-label="Number of a friend's room"><button type="submit">Join</button></form></div>
                    <p class="error" role="alert"></p>
                    <ul class="list"></ul>
                    <div class="games">
                        <button class="every">See all games</button>
                        <div class="play"><div><strong>Off-road</strong><span>Four maps, four cars</span></div><button data-game="trail">Drive</button></div>
                        <div class="play"><div><strong>Endless Canyon</strong><span>Beat the list of your friends</span></div><button data-world-game="canyon">Ride</button></div>
                        <div class="play"><div><strong>Motocross Championship</strong><span>Six tracks, five rivals, one cup</span></div><button data-game="moto">Race</button></div>
                        <div class="play"><div><strong>Crown Chase</strong><span>Try it now against computer riders</span></div><button data-game="crown">Play</button></div>
                        <div class="play"><div><strong>Midnight drag race</strong><span>One button, 360 metres</span></div><button data-game="drag">Race</button></div>
                    </div>
                    <p class="note">Riders in your room see your name and where you are. The devices connect directly, so another rider's device can see your internet address.</p>
                </div>
                <div class="in">
                    <div class="room"><canvas class="qr" role="img" aria-label="QR code to join this room"></canvas><div><p class="kind"></p><p class="number"></p><div class="more"><button class="copy">Copy the link</button><button class="leave">Leave the room</button></div></div></div>
                    <p class="hint">Friends scan the code, or type the number.</p>
                    <ul class="list"></ul>
                    <div class="games">
                        <div class="play"><div><strong>Off-road</strong><span>Four maps, up to 8 drivers</span></div><button data-game="trail" class="is-main">Race</button></div>
                        <div class="play"><div><strong>Motocross Championship</strong><span>Six tracks against each other and the rivals</span></div><button data-game="moto" class="is-main">Race</button></div>
                        <div class="play"><div><strong>Crown Chase</strong><span>Keep the crown for 40 seconds while all hunt you</span></div><button data-game="crown" class="is-main">Play</button></div>
                        <div class="play"><div><strong>Midnight drag race</strong><span>Start at green, change gear at the right moment</span></div><button data-game="drag" class="is-main">Race</button></div>
                        <div class="play"><div><strong>Canyon race</strong><span>First around the fire canyon</span></div><button class="race">Race</button></div>
                    </div>
                </div>
            </div>
            <div class="emojis" aria-label="Send an emoji">${EMOJIS.map((emoji, i) => `<button data-emoji="${i}" aria-label="Send ${emoji}">${emoji}</button>`).join('')}</div>`
        this.game.domElement.append(element)
        const get = (selector) => element.querySelector(selector)
        this.ui = { sheet: get('.sheet'), out: get('.out'), in: get('.in'), count: get('.count'), error: get('.error'), name: get('[name="name"]'), room: get('[name="room"]'), number: get('.number'), kind: get('.kind'), qr: get('.qr'), copy: get('.copy'), race: get('.race'), who: get('.out .list'), members: get('.in .list'), emojis: get('.emojis') }
        this.ui.name.value = this.name || getName()
        for(const button of element.querySelectorAll('[data-world-game]'))
            button.addEventListener('click', () => { button.blur(); this.hide(); this.game.worlds.enter(button.dataset.worldGame) })
        // Taps stay on the panel
        for(const type of [ 'pointerdown', 'touchstart', 'wheel' ])
            element.addEventListener(type, (event) => { event.stopPropagation() }, { passive: true })
        element.addEventListener('keydown', (event) => { if(event.code === 'Escape') this.hide(); if(!event.target.matches('input') && event.code === 'Space') event.stopPropagation() })

        get('.close').addEventListener('click', () => { this.hide() })
        this.tabs = [ ...element.querySelectorAll('[data-tab]') ]
        for(const button of this.tabs)
            button.addEventListener('click', () => { button.blur(); this.setTab(button.dataset.tab) })
        get('.out > form').addEventListener('submit', (event) => { event.preventDefault(); this.join({ room: this.wanted ?? '' }) })
        get('.by-number').addEventListener('submit', (event) => { event.preventDefault(); if(this.ui.room.value) this.join({ room: this.ui.room.value }) })
        get('.scan').addEventListener('click', () => { this.scan() })
        get('.private').addEventListener('click', () => { this.join({ isPrivate: true }) })
        get('.leave').addEventListener('click', () => { this.leave() })
        this.ui.copy.addEventListener('click', () => { this.share() })
        get('.every').addEventListener('click', async () => { this.hide(); (await import('../GamesPanel.js')).GamesPanel.show() })
        for(const button of element.querySelectorAll('[data-game]'))
            button.addEventListener('click', () => { this.play(button.dataset.game) })
        this.ui.race.addEventListener('click', () => { this.callRace() })
        this.ui.emojis.addEventListener('click', (event) =>
        {
            const button = event.target.closest('button')
            if(!button)
                return
            button.blur()
            this.sendEmoji(+button.dataset.emoji)
            this.toggleEmojis(false)
        })
        this.friendsList = new FriendsList(this)
        this.setTab('ride')
        this.trigger = this.game.domElement.querySelector('.js-party-trigger')
        this.badge = this.trigger.querySelector('.count')
        this.smile = this.game.domElement.querySelector('.js-emoji-trigger')
        this.smile.addEventListener('click', () => { this.smile.blur(); this.toggleEmojis() })
        this.game.inputs.addActions([ { name: 'emojis', categories: [ 'wandering', 'racing' ], keys: [ 'Keyboard.KeyT' ] } ])
        this.game.inputs.events.on('emojis', (action) => { if(action.active && this.isOn) this.toggleEmojis() })
        this.refresh()
    }

    show(room = null)
    {
        this.wanted = room
        if(room)
            this.setTab('ride')
        this.ui.error.textContent = ''
        if(room)
            this.ui.room.value = room
        this.element.classList.add('is-open')
        this.toggleEmojis(false)
        this.game.friends.look()
        this.refresh()
        if(!this.isOn)
        {
            this.look()
            if(room && this.name)
                this.join({ room })
            else if(!this.name && this.game.inputs.mode !== 3)
                this.ui.name.focus()
        }
        else if(room && room !== this.link.me.room)
            this.join({ room })
    }

    setTab(name)
    {
        this.element.dataset.page = name
        for(const button of this.tabs)
            button.setAttribute('aria-selected', String(button.dataset.tab === name))
        this.ui.out.scrollTop = this.ui.in.scrollTop = 0
    }

    hide()
    {
        this.element.classList.remove('is-open')
        document.activeElement?.blur()
    }

    toggleEmojis(isShown = !this.ui.emojis.classList.contains('is-visible'))
    {
        this.ui.emojis.classList.toggle('is-visible', isShown && this.isOn)
    }

    // Who rides now, before joining
    async look()
    {
        const { count, who } = this.ui
        count.textContent = 'Looking for riders…'
        who.replaceChildren()
        try
        {
            const { online, riders } = await Link.who()
            count.textContent = online ? `${online} ${online === 1 ? 'rider' : 'riders'} online now` : 'Nobody is online yet. Join, and invite a friend.'
            who.replaceChildren(...riders.slice(0, 8).map(({ name, colour, room }) => this.getRow(name, colour, '', 'Join', () => { this.join({ room }) })))
        }
        catch(error)
        {
            count.textContent = 'The riders list is not answering right now.'
        }
    }

    getRow(name, colour, text, label, action)
    {
        const row = document.createElement('li')
        const dot = document.createElement('i'), title = document.createElement('strong'), sub = document.createElement('span'), button = document.createElement('button')
        dot.style.background = COLOURS[colour] ?? COLOURS[0]
        title.textContent = name
        sub.textContent = text
        row.append(dot, title, sub)
        if(label)
        {
            button.textContent = label
            button.setAttribute('aria-label', `${label} ${name}`)
            button.addEventListener('click', action)
            row.append(button)
        }
        return row
    }

    async join(options)
    {
        const name = this.ui.name.value.trim()
        this.ui.error.textContent = ''
        if(!name)
        {
            this.setTab('ride')
            this.ui.error.textContent = 'Write a name first.'
            return this.ui.name.focus()
        }
        if(this.isJoining)
            return
        this.isJoining = true
        this.element.classList.add('is-busy')
        try
        {
            if(this.isOn)
                this.leave()
            const friend = await this.game.friends.start(name)
            const me = await this.link.join({ name, friend, ...options })
            this.name = me.name
            this.save()
            this.drawCode(me.room)
        }
        catch(error)
        {
            this.ui.error.textContent = error.status ? error.message : 'No answer. Check the connection and try again.'
        }
        this.isJoining = false
        this.element.classList.remove('is-busy')
        document.activeElement?.blur()
        this.refresh()
    }

    // The camera reads the code on the phone of a friend, and one is in the room
    async scan()
    {
        const { scanRoom } = await import('./Scan.js'), room = await scanRoom()
        if(!room)
            return
        this.ui.name.value ||= getName()
        await this.join({ room })
    }

    leave()
    {
        this.stopRace()
        this.missing.clear()
        keepSeat(null)
        this.link.leave()
        this.toggleEmojis(false)
        this.refresh()
        this.look()
    }

    // "game" begins as soon as they are in
    getUrl(room, game = '')
    {
        return `${location.origin}/#join=${room}${game ? `&play=${game}` : ''}`
    }

    async drawCode(room, qr = this.ui.qr, game = '')
    {
        const { default: qrcode } = await import('qrcode-generator')
        const code = qrcode(0, 'M')
        code.addData(this.getUrl(room, game))
        code.make()
        const count = code.getModuleCount(), unit = 8, border = 3
        qr.width = qr.height = (count + border * 2) * unit
        const context = qr.getContext('2d')
        context.fillStyle = '#ffffff'
        context.fillRect(0, 0, qr.width, qr.height)
        context.fillStyle = '#1d1721'
        for(let y = 0; y < count; y++)
            for(let x = 0; x < count; x++)
                if(code.isDark(y, x))
                    context.fillRect((x + border) * unit, (y + border) * unit, unit, unit)
    }

    async share(game = '')
    {
        const url = this.getUrl(this.link.me.room, game)
        try
        {
            if(navigator.share && matchMedia('(pointer: coarse)').matches)
                await navigator.share({ title: 'Ride with me', url })
            else
            {
                await navigator.clipboard.writeText(url)
                this.ui.copy.textContent = 'Copied'
                setTimeout(() => { this.ui.copy.textContent = 'Copy the link' }, 1600)
            }
        }
        catch(error)
        {
            if(error.name !== 'AbortError')
                prompt('Link to your room', url)
        }
    }

    refresh()
    {
        this.voice.refresh()
        const { ui, isOn, link } = this
        this.element.classList.toggle('is-on', isOn)
        this.smile.classList.toggle('is-on', isOn)
        this.trigger.classList.toggle('is-active', isOn)
        this.badge.textContent = isOn ? link.peers.size + 1 : ''
        this.friendsList.refresh()
        if(!isOn)
            return
        const { room, private: isPrivate } = link.me
        ui.number.textContent = room
        ui.kind.textContent = isPrivate === '1' ? 'Private room' : 'Room'
        this.refreshList()
        ui.race.disabled = !!this.race || !link.peers.size
        // New riders on the island
        for(const peer of link.peers.values())
            this.addRider(peer)
    }

    refreshList()
    {
        const { ui, link } = this
        const { position } = this.game.player
        const items = [ ...link.peers.values() ].map((peer) =>
        {
            const rider = this.riders.get(peer.id)
            const metres = rider?.isKnown ? Math.round(Math.hypot(rider.position.x - position.x, rider.position.z - position.z)) : null
            const place = !peer.isOpen && !rider?.isKnown ? link.isSlow(peer.id) ? 'Over the server' : 'Connecting' : rider?.isFlying ? 'In the plane' : this.getWorld(rider)?.title ?? (rider?.isKnown && this.game.terrain.getRadius(rider.position.x, rider.position.z) > 252 ? MAPS[this.game.worlds.getRing(rider.position.x, rider.position.z)].title : null) ?? (metres === null ? '' : `${metres} m away`)
            return [ peer, place, this.friendsList.getState(peer.id), this.voice.isMuted(peer.id), !!rider?.status?.drive, this.watch.canWatch(rider), peer.isMine ]
        })
        const missing = this.getMissing()
        const key = JSON.stringify([ items.map(([ peer, ...rest ]) => [ peer.id, ...rest ]), missing.map(([ name ]) => name) ])
        if(key === this.listKey)
            return
        this.listKey = key
        ui.members.replaceChildren(this.getRow(`${link.me.name} (you)`, link.me.colour, ''), ...items.map(([ peer, place, state, isMuted, drive, canWatch, isMine ]) =>
        {
            const row = this.getRow(isMine ? `${peer.name} (your other screen)` : peer.name, peer.colour, place, drive ? 'Join' : 'Ride to', () => { this.joinRider(peer.id) })
            if(canWatch)
            {
                const watch = document.createElement('button')
                watch.className = 'watch'
                watch.textContent = 'Watch'
                watch.setAttribute('aria-label', `Watch ${peer.name}`)
                watch.addEventListener('click', () => { this.watch.start(peer.id) })
                row.lastChild.before(watch)
            }
            const mute = document.createElement('button')
            mute.className = 'mute'
            mute.textContent = isMuted ? 'Unmute' : 'Mute'
            mute.setAttribute('aria-label', `${mute.textContent} ${peer.name}`)
            mute.addEventListener('click', () => { this.voice.mute(peer.id); this.refreshList() })
            // Nobody is asked to be friends with themselves
            row.lastChild.before(...isMine ? [] : [ this.friendsList.getSave(peer, state) ], mute)
            return row
        }), ...missing.map(([ name, { colour, place } ]) =>
        {
            const row = this.getRow(name, colour, place ? `Disconnected in ${place}` : 'Disconnected')
            row.className = 'is-lost'
            return row
        }))
    }

    /**
     * Riders
     */
    addRider({ id, name, colour }, isQuiet = false)
    {
        if(this.riders.has(id))
            return
        const { biomes } = this.game.world
        const main = COLOURS[colour] ?? COLOURS[0]
        const mesh = new THREE.Mesh(buildRival(this.game.resources.rivalModel, main, '#1d1721'), biomes.material)
        mesh.castShadow = mesh.receiveShadow = true
        mesh.visible = false
        const group = new THREE.Group()
        group.add(mesh)

        const makeLabel = (width, height, size) =>
        {
            const canvas = document.createElement('canvas')
            canvas.width = width
            canvas.height = height
            const texture = new THREE.CanvasTexture(canvas)
            texture.colorSpace = THREE.SRGBColorSpace
            const sprite = new THREE.Sprite(new THREE.SpriteNodeMaterial({ map: texture, transparent: true, depthWrite: false, depthTest: false }))
            sprite.scale.set(size, size * height / width, 1)
            sprite.renderOrder = 5
            sprite.visible = false
            this.game.scene.add(sprite)
            return { canvas, texture, label: sprite }
        }
        const rider = { id, name, tint: main, group, mesh, plate: this.plates.add(name), emoji: makeLabel(128, 128, 1.7), emojiTime: 0, samples: [], position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), lean: 0, isKnown: false, isFlying: false, progress: null, finish: null }
        this.game.scene.add(group)
        this.riders.set(id, rider)
        new Warmup().draw([ mesh, rider.emoji.label ])
        mesh.visible = rider.emoji.label.visible = false
        isQuiet || this.greet(id, name)
    }

    // Who comes into the room, in the lobby and while riding. Once for all who come at the same time
    greet(id, name)
    {
        // The same rider under a new number, after a reload or a moment without a network
        const same = [ ...this.riders.values() ].find(rider => rider.id !== id && rider.name === name)
        if(same && !same.isAway)
            return
        if(this.missing.delete(name))
            return this.alert(`${name} is back`, 'Connected again', 'good')
        const isNew = this.link.me?.members?.some(member => member.id === id)
        this.arrived = [ ...this.arrived ?? [], name ]
        clearTimeout(this.arrivalTimer)
        this.arrivalTimer = setTimeout(() =>
        {
            const { arrived } = this
            this.arrived = []
            this.alert(arrived.length > 1 ? `${arrived.slice(0, 2).join(', ')}${arrived.length > 2 ? ` and ${arrived.length - 2} more` : ''}` : arrived[0], isNew ? 'in the lobby' : 'came to the lobby', 'good')
        }, 700)
    }

    // Not heard any more. Whoever left on purpose said so
    miss(id)
    {
        const rider = this.riders.get(id)
        if(!rider || rider.isAway || rider.direct || !this.link.me || !this.link.peers.has(id) && rider.isGone)
            return
        const isBack = [ ...this.riders.values() ].some(other => other !== rider && other.name === rider.name && !other.isAway)
        rider.isAway = true
        if(isBack)
            return
        const map = this.getMap(rider)
        this.missing.set(rider.name, { colour: this.link.peers.get(id)?.colour ?? 0, since: performance.now(), place: map?.title ?? '' })
        this.alert(`${rider.name} disconnected`, map ? `Can rejoin ${map.title} at the same place` : 'Can come back to the lobby', 'lost', 5)
        this.refreshList()
    }

    comeBack(rider)
    {
        rider.isAway = false
        this.missing.delete(rider.name) && this.alert(`${rider.name} is back`, 'Connected again', 'good')
    }

    // Those who disconnected in the last minutes, for the lists
    getMissing()
    {
        for(const [ name, { since } ] of this.missing)
            if(performance.now() - since > 600000)
                this.missing.delete(name)
        return [ ...this.missing ]
    }

    // One line of glass: who, and what happened. "kind" is good, lost or wait
    alert(title, text = '', kind = 'good', seconds = 3.4)
    {
        if(!this.alerts)
        {
            this.alerts = document.createElement('div')
            this.alerts.className = 'alerts'
            this.alerts.setAttribute('role', 'status')
            document.body.append(this.alerts)
        }
        const item = document.createElement('div'), sub = document.createElement('span')
        item.className = 'alert'
        item.dataset.kind = kind
        item.textContent = title
        sub.textContent = text
        text && item.append(sub)
        while(this.alerts.children.length > 2)
            this.alerts.firstChild.remove()
        this.alerts.append(item)
        kind !== 'good' && this.game.audio.groups.get('click')?.play()
        setTimeout(() => { item.classList.add('is-leaving') }, seconds * 1000)
        setTimeout(() => { item.remove() }, seconds * 1000 + 350)
    }

    /**
     * Back to where one was, after the connection or the page was gone
     */
    // Every two seconds: the room, and the place on the trail
    keepPlace()
    {
        const { me } = this.link, { trail } = this.game.world, { run } = trail
        // At the start of a drive the last place still counts
        if(!me || run?.isTogether && run.state !== 'running')
            return
        const drive = run?.isTogether && run.state === 'running' && { map: run.map, stage: run.stage, mode: run.mode, isNight: run.isNight, seed: run.seed, at: Math.round(Math.max(run.keep, trail.metres)), time: Math.round(run.time), fuel: +trail.fuel.toFixed(3), car: trail.records.choice.car, was: trail.getStore() }
        keepSeat({ room: me.room, name: me.name, drive: drive || null })
    }

    // Asks once after the page was opened again
    offerSeat()
    {
        const seat = getSeat()
        if(!seat || this.isOn)
            return
        const map = seat.drive && MAPS[seat.drive.map]
        this.invite(map ? `You were disconnected in ${map.title}, ${(seat.drive.at / 1000).toFixed(1)} km` : `You were disconnected from room ${seat.room}`, 'Rejoin', () => { this.rejoin(seat) }, 30, () => { keepSeat(null) })
        this.element.querySelector('.invite')?.classList.add('is-lost')
    }

    async rejoin({ room, name, drive })
    {
        this.ui.name.value ||= name
        await this.join({ room })
        if(!this.isOn)
            return this.alert('Not connected', this.ui.error.textContent, 'lost', 5)
        const { trail } = this.game.world
        if(!drive || !MAPS[drive.map] || trail.run)
            return
        const { map, stage, mode, isNight, seed, car, was } = drive, last = MAPS[map].stages.at(- 1).to, at = clamp(+ drive.at || 0, 9, last - 30)
        if(!trail.start({ map, stage, mode, isNight, seed, at, wait: READY, isTogether: true, time: Math.max(0, + drive.time || 0), fuel: Number.isFinite(drive.fuel) ? clamp(drive.fuel, 0, 1) : 0.5, was: was && typeof was === 'object' ? was : null, ...CARS[car] && { car } }))
            return
        this.link.say({ e: 'trail-join', r: seed })
    }

    removeRider(id)
    {
        const rider = this.riders.get(id)
        if(!rider)
            return
        this.riders.delete(id)
        this.game.map?.removeFriend?.(id)
        rider.group.removeFromParent()
        rider.mesh.geometry.dispose()
        rider.car?.dispose()
        this.voice.remove(id)
        rider.plate.element.remove()
        rider.emoji.label.removeFromParent()
        rider.emoji.label.material.dispose()
        rider.emoji.texture.dispose()
    }

    // The off-road map a friend drives just now
    getMap(rider)
    {
        const { drive } = rider?.status ?? {}
        return drive ? MAPS[drive.map] : null
    }

    // Somebody of the room is on the way in an off-road map: along with them, or only watch
    hearDrive(rider)
    {
        const { drive } = rider.status, { trail } = this.game.world, key = drive && `${rider.id} ${drive.seed}`
        if(!drive || this.drives.has(key) || trail.run || this.watch.isOn || this.race || !this.game.worlds.canMove || this.game.worlds.isAway || this.game.isPanelOpen || this.game.studio.mode || this.element.querySelector('.invite'))
            return
        this.drives.add(key)
        this.invite(`${rider.name} drives in ${MAPS[drive.map].title}`, 'Join', () => { this.joinRider(rider.id) }, 14, null, { label: 'Watch', action: () => { this.watch.start(rider.id) } })
    }

    // Somebody of the room gets ready for the off-road game: the others are asked at once, not only at the start
    hearPlan(rider, { m, s, h, k })
    {
        const before = rider.plan, isHost = h === 1
        rider.plan = Object.hasOwn(MAPS, m) ? { map: m, stage: [ 0, 1, 2, 3, 4 ].includes(s) ? s : 4, isHost, isReady: k === 1 } : null
        this.onPlan?.()
        const { plan } = rider, card = this.element.querySelector('.invite[data-plan]')
        if(!plan?.isHost)
            return card?.dataset.plan === rider.id && card.remove()
        const isShown = card?.dataset.plan === rider.id
        if(this.game.world.trail.run || this.race || this.isAlong?.() || before?.isHost && !(isShown && before.map !== plan.map))
            return
        this.prepareGarage()
        this.invite(`${rider.name} goes to ${MAPS[plan.map].title}`, 'Choose car', () => { this.goAlong(rider.plan?.map ?? plan.map) }, 45)
        const added = this.element.querySelector('.invite')
        added && (added.dataset.plan = rider.id)
    }

    // The garage is ready before the question is answered: nobody stands in front of an empty place
    prepareGarage()
    {
        const { studio: { showroom, mode }, world: { trail } } = this.game
        if(mode || trail.run || showroom.isOn)
            return
        const { car, paint } = trail.records.choice
        showroom.wantedCar = [ car, paint ]
        import('../World/OffroadPanel.js').catch(() => {})
        showroom.preload().then(() => Promise.all(NAMES.map(loadLightCar))).catch((error) => { console.warn('Garage:', error.message) })
    }

    async goAlong(map)
    {
        this.hide()
        const { OffroadPanel } = await import('../World/OffroadPanel.js')
        OffroadPanel.wait(map)
    }

    // Into the drive of a friend, right behind them. Otherwise only to the place
    async joinRider(id)
    {
        const rider = this.riders.get(id), drive = rider?.status?.drive, { trail } = this.game.world
        if(!drive)
            return this.rideTo(id)
        if(trail.run?.isTogether && trail.run.seed === drive.seed)
            return this.tell('You drive together already', 'Watch shows you where your friend is')
        this.hide()
        const { OffroadPanel } = await import('../World/OffroadPanel.js')
        OffroadPanel.join(() => { this.enterDrive(id) }, performance.now() + 60000, () => {})
    }

    // With the car that was chosen
    enterDrive(id)
    {
        const { trail } = this.game.world, { drive } = this.riders.get(id)?.status ?? {}
        if(!drive)
            return this.tell('That drive is over', 'Ask for the next one', 3)
        const { stages } = MAPS[drive.map], last = stages.at(- 1).to, { from, to } = { ...stages[drive.stage] ?? { from: 0, to: last }, ...drive.mode === 'explore' && { to: last } }
        this.drives.add(`${id} ${drive.seed}`)
        // Where the friend is now, not where it was before the garage
        const share = this.riders.get(id).progress ?? 0, at = clamp(from + share * (to - from) - 9, Math.max(9, from), to - 30)
        trail.start({ map: drive.map, stage: drive.stage, isNight: drive.isNight, mode: drive.mode, isTogether: true, wait: READY, seed: drive.seed, at }) && this.link.say({ e: 'trail-join', r: drive.seed })
    }

    // World a rider is in, from the place
    getWorld(rider)
    {
        const name = this.getWorldName(rider)
        return name && WORLDS.find(item => item.name === name)
    }

    getWorldName(rider)
    {
        if(!rider?.isKnown || rider.position.z < 600)
            return null
        const away = (name) => Math.abs(PLACES[name] - rider.position.z)
        return Object.keys(PLACES).reduce((best, name) => away(name) < away(best) ? name : best)
    }

    getState()
    {
        const { plane, player, physicalVehicle } = this.game
        const isFlying = plane.isActive
        return { position: isFlying ? plane.position : player.position, quaternion: physicalVehicle.quaternion, flags: (isFlying ? FLYING : 0) | (this.game.world.trail?.truck.isOn ? TRUCK | NAMES.indexOf(this.game.world.trail.truck.name) << 2 | (this.game.world.trail.kit.lights & 3) << 4 | (this.game.world.trail.kit.isBraking ? 64 : 0) | (this.game.world.trail.kit.isRunning ? 0 : 128) : 0), progress: this.game.world.trail?.run ? this.game.world.trail.getProgress() : this.race?.state === 'running' ? Math.round(this.race.progress / this.race.length * 250) : this.race?.state === 'done' ? 251 : this.moto.world ? this.moto.getProgress() : 255 }
    }

    getSlowState()
    {
        const { position, quaternion, flags, progress } = this.getState()
        return [ ...position.toArray().map(value => value.toFixed(1)), ...quaternion.toArray().map(value => value.toFixed(2)), flags, progress ].join(',')
    }

    // "age": seconds the server had it
    receive(id, data, age = 0)
    {
        const rider = this.riders.get(id)
        if(!rider)
            return
        const isSlow = typeof data === 'string'
        // The rope between two cars, see World/Recovery/Pull.js
        if(!isSlow && data.byteLength === 38)
            return this.game.world.trail?.kit.rope.receive(id, data)
        // Computer riders of Crown Chase have another size
        if(!isSlow && data.byteLength !== BYTES)
            return data.byteLength > 4 && (data.byteLength - 4) % 12 === 0 && this.crown.hearBots(this.link.peers.get(id)?.number, data)
        const values = isSlow ? data.split(',').map(Number) : [ data.getFloat32(0), data.getFloat32(4), data.getFloat32(8), ...[ 12, 14, 16, 18 ].map(at => data.getInt16(at) / 32767), data.getUint8(20), data.getUint8(21) ]
        if(values.length !== 9 || !values.every(Number.isFinite) || Math.abs(values[0]) > 3000 || Math.abs(values[1]) > 500 || Math.abs(values[2]) > 3000)
            return
        const position = new THREE.Vector3(...values.slice(0, 3)), quaternion = new THREE.Quaternion(...values.slice(3, 7))
        if(quaternion.lengthSq() < 0.1)
            return
        const last = rider.samples.at(- 1)
        rider.heard = performance.now()
        rider.isAway && this.comeBack(rider)
        // Somebody who came back has a new number: the old one still stands where they were
        for(const other of this.riders.values())
            if(other !== rider && other.isKnown && other.name === rider.name && rider.heard - other.heard > 2500)
                this.lose(other)
        if(isSlow && last?.position.distanceTo(position) < 0.05 && rider.isKnown)
            return
        this.addSample(rider, position, quaternion.normalize(), isSlow ? LATE_SLOW : null, isSlow ? null : data.getUint16(22), age)
        rider.isFlying = !!(values[7] & FLYING)
        rider.lights = values[7]
        this.setTruck(rider, values[7] & TRUCK ? NAMES[values[7] >> 2 & 3] : null)
        rider.progress = values[8] <= 251 ? Math.min(1, values[8] / 250) : null
    }

    // Gone from the world, the maps and the ghost view, until it is heard again
    lose(rider)
    {
        rider.isKnown = false
        rider.samples.length = 0
        rider.mesh.visible = rider.emoji.label.visible = false
        this.plates.hide(rider.plate)
        rider.car?.setVisible(false)
    }

    // Drives one of the cars, in the same colour as the bike. Null is the bike
    setTruck(rider, name)
    {
        // The paint comes with the other news of the car, a moment later
        if(name === (rider.isTruck ?? null) && (!name || (rider.paint ?? null) === rider.look))
            return
        rider.isTruck = name
        rider.look = rider.paint ?? null
        rider.car?.dispose()
        rider.car = null
        if(name)
            loadCars(name).catch(() => {}).then(() => { if(rider.isTruck === name && !rider.car && getCar(name, '-far') && this.riders.get(rider.id) === rider) rider.car = new OtherCar(name, PAINTS[rider.look] ?? rider.tint, !this.game.quality.isMobile) })
    }

    // By the clock of the sender: the network delivers unevenly, but the drive was even. In seconds of this device, null when it
    // comes after a newer one
    getSent(rider, stamp)
    {
        const now = performance.now(), clock = rider.clock ??= { stamp, sent: 0, offset: Infinity, spread: 0, gap: 66 }
        const step = (stamp - clock.stamp) & 65535
        if(step > 32768)
            return null
        clock.stamp = stamp
        clock.sent += step
        const offset = now - clock.sent
        // The fastest way counts. A bit of patience, as two clocks never run the same
        if(offset < clock.offset || offset - clock.offset > 1500)
            clock.offset = offset
        else
            clock.offset += (offset - clock.offset) * 0.004
        clock.spread = Math.max(offset - clock.offset, clock.spread * 0.985)
        clock.gap += (clamp(step, 16, 200) - clock.gap) * 0.05
        const late = clamp((clock.gap * 1.6 + clock.spread) / 1000 + 0.015, 0.07, 0.4)
        rider.late = rider.late > 0.6 || !rider.late ? late : rider.late + (late - rider.late) * 0.06
        return (clock.sent + clock.offset) / 1000
    }

    addSample(rider, position, quaternion, late = LATE, stamp = null, age = 0)
    {
        const time = stamp === null ? performance.now() / 1000 - age : this.getSent(rider, stamp), { samples } = rider
        if(time === null)
            return
        // The first one after the other way
        while(samples.length && samples.at(- 1).time >= time)
            samples.pop()
        samples.push({ time, position, quaternion })
        if(samples.length > 40)
            samples.shift()
        if(stamp === null)
            rider.late = late
        rider.isKnown = true
    }

    updateRider(rider, delta)
    {
        const { samples, mesh, group, emoji } = rider
        if(!rider.isKnown)
            return
        const quiet = rider.direct ? 0 : (performance.now() - rider.heard) / 1000
        if(quiet > GONE && !rider.isAway && !this.link.isSlow(rider.id) || quiet > QUIET)
            this.miss(rider.id)
        if(quiet > QUIET)
            return this.lose(rider)
        // Was moved here a moment ago, its first message is still on the way
        if(!rider.direct && !samples.length)
            return
        const { position, quaternion } = rider
        if(rider.direct)
        {
            position.copy(rider.direct.position)
            quaternion.copy(rider.direct.quaternion)
        }
        else
        {
            const time = this.now - rider.late
            let index = samples.length - 1
            while(index > 0 && samples[index].time > time)
                index--
            const a = samples[index], b = samples[index + 1], before = samples[index - 1], goal = this.goal ??= new THREE.Vector3(), turn = this.turned ??= new THREE.Quaternion()
            if(!b)
            {
                // The next one is missing: a moment further the same way
                goal.copy(a.position)
                turn.copy(a.quaternion)
                const way = before ? a.time - before.time : 0
                if(way > 0.01 && way < 2 && before.position.distanceTo(a.position) < 25)
                    goal.addScaledVector((this.way ??= new THREE.Vector3()).subVectors(a.position, before.position), clamp(time - a.time, 0, GUESS) / way)
            }
            else if(a.position.distanceTo(b.position) > 25)
            {
                goal.copy(b.position)
                turn.copy(b.quaternion)
            }
            else
            {
                // A curve through the positions: straight pieces would shake at every corner
                const span = b.time - a.time, k = clamp((time - a.time) / span, 0, 1), k2 = k * k, k3 = k2 * k, after = samples[index + 2]
                const from = before && a.time - before.time < span * 3 && before.position.distanceTo(a.position) < 25 ? before : a, to = after && after.time - b.time < span * 3 && after.position.distanceTo(b.position) < 25 ? after : b
                const start = span / (b.time - from.time), end = span / (to.time - a.time)
                for(const axis of [ 'x', 'y', 'z' ])
                {
                    const p = a.position[axis], q = b.position[axis]
                    goal[axis] = p * (2 * k3 - 3 * k2 + 1) + q * (3 * k2 - 2 * k3) + (q - from.position[axis]) * start * (k3 - 2 * k2 + k) + (to.position[axis] - p) * end * (k3 - k2)
                }
                turn.slerpQuaternions(a.quaternion, b.quaternion, k)
            }
            // Cars are heavy enough to know where they are by now. A bike in the air is not
            if(rider.isTruck)
                (rider.lead ??= new Lead()).apply(goal, turn, rider.late + (this.link.peers.get(rider.id)?.travel ?? 0.03), delta)
            else
                rider.lead?.reset()
            const ease = position.distanceTo(goal) > 6 ? 1 : 1 - Math.exp(- delta * (rider.isTruck ? 45 : 28))
            position.lerp(goal, ease)
            quaternion.slerp(turn, ease)
        }

        const away = position.distanceTo(this.game.view.place)
        const isNear = away < 170
        mesh.castShadow = away < 55
        mesh.visible = isNear && !rider.isFlying && !rider.isTruck
        const isNamed = isNear && away > 1.5
        if(rider.car)
        {
            rider.car.setLights(rider.lights >> 4 & 3, !!(rider.lights & 64), delta)
            rider.car.isOff = !!(rider.lights & 128)
            rider.car.update(delta, position, quaternion, away)
            rider.car.setVisible(isNear && !rider.isFlying, away < 55)
        }
        const top = rider.car ? rider.car.position.y + 0.5 : position.y
        group.position.copy(position)
        group.quaternion.copy(quaternion)
        group.translateY(- HEIGHT)

        // Lean in the turns
        const yaw = Math.atan2(2 * (quaternion.w * quaternion.y + quaternion.x * quaternion.z), 1 - 2 * (quaternion.y * quaternion.y + quaternion.z * quaternion.z))
        const turn = clamp(Math.atan2(Math.sin(yaw - (rider.yaw ?? yaw)), Math.cos(yaw - (rider.yaw ?? yaw))) / Math.max(0.001, delta), - 4, 4)
        rider.yaw = yaw
        rider.lean += (clamp(- turn * 0.2, - 0.5, 0.5) - rider.lean) * Math.min(1, delta * 5)
        if(!rider.isTruck)
            group.rotateX(rider.lean)

        const size = 3 * clamp(away / 14, 0.9, 3)
        if(isNamed)
            this.plates.set(rider.plate, position, top + (rider.hasCrown ? 2.7 : 1.7), away, rider.isTalking, rider.isTruck && this.game.world.trail.run ? 20 : 0)
        else
            this.plates.hide(rider.plate)
        rider.emojiTime -= delta
        emoji.label.visible = isNamed && rider.emojiTime > 0
        if(emoji.label.visible)
        {
            const age = 3 - rider.emojiTime, pop = Math.min(1, age * 6) * Math.min(1, rider.emojiTime * 4)
            emoji.label.position.set(position.x, top + 2.5 + size * 0.3 + Math.sin(age * 5) * 0.1, position.z)
            emoji.label.scale.setScalar(size * 0.42 * pop + 0.001)
        }
    }

    // Next to a friend, wherever they are
    async rideTo(id)
    {
        const { worlds, overlay, terrain, physicalVehicle, view, world, player } = this.game
        const rider = this.riders.get(id)
        if(!rider?.isKnown || !worlds.canMove)
            return
        this.hide()
        const there = this.getWorld(rider)
        if(there && worlds.current?.item.name !== there.name)
            return worlds.enter(there.name)
        overlay.show(async () =>
        {
            const { x, z } = rider.position
            !there && await worlds.ready(x, z)
            if(worlds.isAway && !there)
                worlds.close()
            // On the ground below, if it flies
            const place = new THREE.Vector3(x + 3, there ? 1.6 : Math.max(0, terrain.getHeight(x + 3, z + 1.5), rider.isFlying ? 0 : rider.position.y - 1) + 1.6, z + 1.5)
            physicalVehicle.moveTo(place, rider.yaw ?? 0)
            player.state = Player.STATE_DEFAULT
            view.focusPoint.smoothedPosition.set(place.x, view.focusPoint.smoothedPosition.y, place.z)
            view.chase.face(rider.yaw ?? 0)
            overlay.hide()
        })
    }

    /**
     * Words
     */
    sendEmoji(index)
    {
        if(!this.isOn || performance.now() - (this.lastEmoji ?? 0) < 600)
            return
        this.lastEmoji = performance.now()
        this.link.say({ e: 'emoji', i: index })
        this.game.audio.groups.get('click')?.play()
        // One's own goes up from the button
        const ghost = document.createElement('span')
        ghost.className = 'sent'
        ghost.textContent = EMOJIS[index]
        this.element.append(ghost)
        setTimeout(() => { ghost.remove() }, 1500)
    }

    // "late" is in seconds: words that went over the server
    hear(id, message, late = 0)
    {
        const rider = this.riders.get(id), peer = this.link.peers.get(id)
        if(!rider || !peer || !message || typeof message !== 'object')
            return
        const { audio } = this.game
        if(message.e === 'emoji' && EMOJIS[message.i])
        {
            const { canvas, texture } = rider.emoji
            const context = canvas.getContext('2d')
            context.clearRect(0, 0, 128, 128)
            context.font = '96px sans-serif'
            context.textAlign = 'center'
            context.textBaseline = 'middle'
            context.fillText(EMOJIS[message.i], 64, 70)
            texture.needsUpdate = true
            rider.emojiTime = 3
            audio.groups.get('click')?.play()
        }
        else if(message.e === 'honk')
        {
            const away = rider.position.distanceTo(this.game.player.position)
            if(away < 60 && performance.now() - (rider.lastHonk ?? 0) > 500)
            {
                rider.lastHonk = performance.now()
                this.horn ??= new Audio('sounds/vehicle/honk/Car Horn Long 4.mp3')
                this.horn.volume = audio.mute.active ? 0 : 0.35 * (1 - away / 60)
                this.horn.currentTime = 0
                this.horn.play().catch(() => {})
                clearTimeout(this.hornTimer)
                this.hornTimer = setTimeout(() => { this.horn.pause() }, 550)
                this.game.world.animals?.scare?.(rider.position)
            }
        }
        else if(message.e === 'race' && !this.race)
            this.invite(`${peer.name} starts a race`, 'Race!', () => { this.startRace(1 + [ ...this.link.peers.keys() ].indexOf(peer.id) % 3) })
        else if(message.e === 'trail-plan')
            this.hearPlan(rider, message)
        else if(message.e === 'trail-ready' || message.e === 'trail-no')
        {
            if(message.r === this.start?.seed)
                this.start.here.add(peer.id)
            this.checkStart()
        }
        else if(message.e === 'trail-invite' && this.game.world.trail.run)
            this.link.say({ e: 'trail-no', r: message.r })
        else if(message.e === 'trail-here')
            this.game.world.trail.holdStart(message.r, late)
        else if(message.e === 'trail-join')
        {
            // Only the drive that was meant: others in the room go on alone
            this.game.world.trail.openRun(message.r) && this.tell(`${peer.name} drives along`, 'Right behind you', 2.5)
        }
        else if(message.e === 'trail-invite')
        {
            const since = performance.now() - late * 1000, seed = Number.isInteger(message.r) ? message.r : 1
            this.drives.add(`${peer.id} ${seed}`)
            const map = Object.hasOwn(MAPS, message.m) ? message.m : 'peak', stage = [ 0, 1, 2, 3, 4 ].includes(message.s) ? message.s : 4
            const { trail } = this.game.world
            this.start = { seed, here: new Set([ peer.id ]) }
            const end = since + (WAIT[map] - 5) * 1000, refuse = () => { this.link.say({ e: 'trail-no', r: seed }) }
            const join = () => { this.link.say({ e: 'trail-ready', r: seed }); trail.start({ map, stage, lane: 1 + [ ...this.link.peers.keys() ].indexOf(peer.id) % 6, isNight: message.n === 1, mode: [ 'race', 'explore', 'extreme', 'extreme' ][message.x] ?? 'race', isPractice: message.x === 3, isTogether: true, wait: WAIT[map] - (performance.now() - since) / 1000, seed }); this.checkStart() }
            // In front of the same questions: comes along as soon as the car is chosen
            if(this.onTrail?.(join, end, refuse))
                return
            this.prepareGarage()
            const choose = () => import('../World/OffroadPanel.js').then(({ OffroadPanel }) => { OffroadPanel.join(join, end, refuse) })
            this.invite(`${peer.name}: ${MAPS[map].title}, ${message.x === 2 ? 'Extreme. One attempt, no tow truck' : message.x === 3 ? 'Extreme, practice' : MAPS[map].stages[stage]?.name ?? 'whole trail'}`, 'Choose car', choose, 15, refuse)
        }
        else if(message.e === 'trail-done' && Number.isFinite(message.t) && message.t > 5 && message.t < 36000)
        {
            rider.trailTime = message.t
            this.tell(`${peer.name} is at the finish`, `${Math.floor(message.t / 60)}:${(message.t % 60).toFixed(1).padStart(4, '0')}`, 3)
        }
        else if(message.e === 'bye')
        {
            rider.isGone = rider.isAway = true
            this.missing.delete(rider.name)
            this.alert(rider.name, 'left the lobby', 'wait')
            this.lose(rider)
        }
        else if(message.e === 'friend')
            this.game.friends.look()
        else if(message.e === 'crew')
            this.game.convoy?.hear(rider, message)
        else if(message.e === 'tow')
            this.game.world.trail.kit.rope.hear(rider, message)
        else if(message.e === 'cheers')
        {
            this.game.world.trail.station.lift()
            this.tell(`${peer.name} says cheers`, 'On top of NEXX Peak', 3)
        }
        else if(message.e === 'crown-invite' && this.game.worlds.current?.item.name !== 'crown')
            this.invite(`${peer.name} starts Crown Chase`, 'Play!', () => { this.enterGame('crown') })
        else if(message.e === 'crown' || message.e === 'again')
            this.crown.hear(peer.number, message)
        else if(message.e === 'drag-invite' && this.game.worlds.current?.item.name !== 'drag')
            this.invite(`${peer.name} starts a drag race`, 'Race!', () => { this.enterGame('drag') })
        else if(message.e === 'drag' || message.e === 'drag-done' || message.e === 'drag-again')
            this.drag.hear(peer.number, message)
        else if(message.e === 'moto-invite' && !this.moto.world)
            this.invite(`${peer.name} starts the Motocross Championship`, 'Race!', () => { this.moto.join(message.k) })
        else if(typeof message.e === 'string' && message.e.startsWith('moto'))
            this.moto.hear(peer.number, message)
        else if(message.e === 'finish' && this.race && Number.isFinite(message.t) && message.t > 5 && message.t < 3600)
        {
            rider.finish = message.t
            if(this.race.state !== 'done')
                this.tell(`${peer.name} finished`, `${message.t.toFixed(1)} s`, 2.5)
        }
    }

    /**
     * Race on the canyon road
     */
    callRace()
    {
        if(this.race || !this.game.worlds.canMove)
            return
        this.link.say({ e: 'race' })
        this.hide()
        this.startRace(0)
    }

    // "crown" or "drag": a small world, and who is in the room is asked to come
    play(name, map = null)
    {
        if(name === 'trail')
        {
            this.hide()
            return import('../World/OffroadPanel.js').then(({ OffroadPanel }) => { OffroadPanel.show(map) })
        }
        if(this.game.worlds.current?.item.name === name || name === 'moto' && this.moto.world)
            return this.hide()
        const hasFriends = this.link.peers.size > 0
        if(!this.enterGame(name, hasFriends))
            return
        this.hide()
        if(hasFriends)
            this.link.say({ e: `${name}-invite`, k: name === 'moto' ? this.moto.round : 0 })
    }

    // The off-road game, see World/OffroadPanel.js. Who is in the room is asked to come
    startTrail({ map, stage, isNight, mode = 'race', isPractice = false })
    {
        const isTogether = this.link.peers.size > 0
        const seed = Math.floor(Math.random() * 1e9)
        if(!this.game.world.trail.start({ map, stage, isNight, mode, isPractice, isTogether, wait: WAIT[map], seed }))
            return false
        this.start = { seed, here: new Set() }
        if(isTogether)
            this.link.say({ e: 'trail-invite', r: seed, m: map, s: stage, n: isNight ? 1 : 0, x: mode === 'explore' ? 1 : mode === 'extreme' ? isPractice ? 3 : 2 : 0 })
        return true
    }

    // Who still chooses a car, for the ones at the start
    getLate()
    {
        const names = [ ...this.link?.peers.values() ?? [] ].filter(({ id }) => !this.start?.here.has(id)).map(({ name }) => name)
        return names.length > 2 ? `${names[0]} and ${names.length - 1} others` : names.join(' and ')
    }

    // All are there, or said no: off they go
    checkStart()
    {
        const { run } = this.game.world.trail
        if(!run?.isTogether || run.state === 'running' || this.getLate())
            return
        // Long enough for the drone flight of the last one to choose
        run.end = Math.min(run.end, performance.now() + READY * 1000)
        run.left = Math.min(run.left, READY)
    }

    enterGame(name, isWaiting = false)
    {
        const { worlds, story } = this.game
        if(this[name])
            this[name].isWaiting = isWaiting
        const hasRoom = isWaiting
        if(!worlds.canMove)
            return false
        this.stopRace()
        story?.isActive && story.stop()
        return worlds.enter(name === 'moto' ? this.moto.getWorldName(hasRoom) : name)
    }

    invite(title, label, action, seconds = 15, refuse = null, extra = null)
    {
        const end = performance.now() + seconds * 1000
        clearTimeout(this.inviteTimer)
        // In the middle of a change of place: a moment later
        if(!this.game.worlds.canMove)
        {
            if(seconds > 1)
                this.inviteTimer = setTimeout(() => { this.invite(title, label, action, seconds - 0.5, refuse, extra) }, 500)
            return
        }
        const card = document.createElement('div')
        card.className = 'invite'
        const text = document.createElement('p'), yes = document.createElement('button'), no = document.createElement('button')
        text.textContent = title
        yes.textContent = label
        yes.className = 'is-main'
        no.textContent = 'Not now'
        card.append(text, yes)
        if(extra)
        {
            const more = document.createElement('button')
            more.textContent = extra.label
            more.addEventListener('click', () => { close(); extra.action() })
            card.append(more)
        }
        card.append(no)
        const close = () => { clearTimeout(timer); card.remove() }
        const timer = setTimeout(() => { close(); refuse?.() }, seconds * 1000)
        // Who waits in the panel of all games sees the card above it, and goes along from there
        yes.addEventListener('click', () => { close(); this.game.gamesPanel?.isOpen && this.game.gamesPanel.hide(); if(performance.now() < end) action() })
        no.addEventListener('click', () => { close(); refuse?.() })
        this.element.querySelector('.invite')?.remove()
        this.element.append(card)
        this.game.audio.groups.get('alarm')?.play(this.game.player.position.clone())
    }

    // A friend asked: into the room, then into the game
    async come(room, game = '')
    {
        if(this.link.me?.room !== room)
        {
            await this.join({ room })
            if(this.link.me?.room !== room)
                return this.show()
        }
        this.hide()
        // The car can be chosen while the devices find each other
        if(game.startsWith('trail'))
            return this.goAlong(game.slice(6))
        if(![ 'moto', 'crown', 'drag' ].includes(game))
            return
        // The others are asked too, as soon as there is a connection
        for(let i = 0; i < 40 && this.isOn && !this.link.peers.size; i++)
            await new Promise(resolve => setTimeout(resolve, 250))
        if(this.link.me?.room === room)
            this.play(game)
    }

    startRace(lane)
    {
        const { overlay, player, world, worlds, physicalVehicle, view, story } = this.game
        const { arena } = world
        const land = arena.lands.desert
        story?.isActive && story.stop()
        for(const rider of this.riders.values())
            rider.finish = null
        const race = this.race = { state: 'waiting', title: 'Race', text: '', target: null, land, length: land.length, start: 24, progress: 0, index: 8, time: 0, left: COUNTDOWN + 3 }
        overlay.show(() =>
        {
            if(this.race !== race)
                return overlay.hide()
            if(worlds.isAway)
                worlds.close()
            const place = arena.getRoad(land, race.start - lane * 2.6, lane % 2 ? 1.5 : - 1.5)
            race.hold = new THREE.Vector3(place.x, arena.getGround(place.x, place.z) + 1.4, place.z)
            physicalVehicle.moveTo(race.hold, place.angle)
            view.focusPoint.smoothedPosition.set(place.x, view.focusPoint.smoothedPosition.y, place.z)
            view.chase.face(place.angle)
            player.state = Player.STATE_LOCKED
            race.state = 'countdown'
            overlay.hide()
        })
        this.refresh()
    }

    stopRace()
    {
        if(!this.race)
            return
        if(this.game.player.state === Player.STATE_LOCKED && this.race.state === 'countdown')
            this.game.player.state = Player.STATE_DEFAULT
        this.race = null
        this.game.missions.show()
        if(this.isOn)
            this.refresh()
    }

    updateRace(delta)
    {
        const { race } = this
        const { world, audio, player } = this.game
        const { arena } = world
        if(race.state === 'waiting' || race.state === 'countdown')
        {
            const before = Math.ceil(race.left)
            race.left -= delta
            const now = Math.ceil(race.left)
            if(race.state === 'waiting')
                return
            if(now !== before && now > 0 && now <= 3)
            {
                arena.hud.say(String(now), 0.8)
                audio.groups.get('click')?.play()
            }
            if(race.left <= 0)
            {
                race.state = 'running'
                player.state = Player.STATE_DEFAULT
                arena.hud.say('Go!', 1)
                audio.groups.get('whistle')?.play(player.position.clone())
            }
            return
        }
        if(race.state === 'done')
        {
            race.left -= delta
            if(race.left <= 0)
                this.stopRace()
            return
        }

        // Along the road, never by a short cut
        race.time += delta
        const { points } = race.land
        let best = 0, bestDistance = Infinity
        for(let i = - 2; i <= 8; i++)
        {
            const point = points[(race.index + i + points.length) % points.length]
            const distance = Math.hypot(point[0] - player.position.x, point[1] - player.position.z)
            if(distance < bestDistance)
            {
                bestDistance = distance
                best = i
            }
        }
        if(bestDistance < 22)
            race.index += best
        race.progress = clamp(race.index * 3 - race.start, 0, race.length)
        const next = points[(race.index + 8) % points.length]
        race.target = { x: next[0], z: next[1] }
        const others = [ ...this.riders.values() ].filter(rider => rider.progress !== null || rider.finish)
        race.place = 1 + others.filter(rider => rider.finish || rider.progress * race.length > race.progress).length
        race.text = `${race.place} of ${others.length + 1} · ${Math.round(race.progress / race.length * 100)}% · ${race.time.toFixed(0)} s`
        if(race.progress >= race.length - 6)
        {
            race.state = 'done'
            race.left = 6
            race.place = 1 + others.filter(rider => rider.finish && rider.finish < race.time).length
            this.link.say({ e: 'finish', t: Math.round(race.time * 10) / 10 })
            arena.hud.say(race.place === 1 ? 'You won!' : `Number ${race.place}`, 3)
            race.target = null
            race.text = `Number ${race.place} · ${race.time.toFixed(1)} s`
            audio.groups.get('fanfare')?.play()
            this.game.upgrades.earn(race.place === 1 ? 70 : 30)
            this.game.haptics?.play('win')
            world.confetti?.pop(player.position.clone())
        }
        else if(race.time > 240 || this.game.plane.isActive || this.game.worlds.current)
            this.stopRace()
    }

    sendPlace(time)
    {
        const { position, quaternion, flags, progress } = this.getState()
        const { buffer } = this
        position.toArray().forEach((value, i) => { buffer.setFloat32(i * 4, value) })
        quaternion.toArray().forEach((value, i) => { buffer.setInt16(12 + i * 2, Math.round(clamp(value, - 1, 1) * 32767)) })
        buffer.setUint8(20, flags)
        buffer.setUint8(21, progress)
        buffer.setUint16(22, Math.round(time * 1000) & 65535)
        this.link.sendState(buffer.buffer)
    }

    // Behind a panel nothing is drawn, but the friends must not think that this one is gone
    beat()
    {
        if(this.isOn && this.link.peers.size && !document.hidden && performance.now() - (this.lastUpdate ?? 0) > 700)
            this.sendPlace(performance.now() / 1000)
    }

    update()
    {
        const { ticker } = this.game
        const delta = Math.min(0.1, ticker.delta)
        // The time this image stands for, not the moment it is calculated: the bikes and cars move by the same clock
        this.now = ticker.last - ticker.owed
        // This device slept for a while: nobody else was silent
        const now_ = performance.now()
        if(now_ - (this.lastUpdate ?? now_) > 1200)
            for(const rider of this.riders.values())
                rider.heard = Math.max(rider.heard ?? 0, now_ - 500)
        this.lastUpdate = now_
        this.riders.size && this.plates.begin()
        if(this.race)
            this.updateRace(delta)
        for(const rider of this.riders.values())
            this.updateRider(rider, delta)
        if(!this.isOn)
            return

        // 30 times per second in a small room, 20 in a full one. An even beat, whatever the screen does
        const now = ticker.elapsed, gap = this.link.peers.size > 4 ? 0.05 : 0.0333
        if(now - this.lastSent > gap - 0.004)
        {
            this.lastSent = now - this.lastSent > gap * 2 ? now : this.lastSent + gap
            this.sendPlace(this.now)
        }
        if(now - (this.lastPlace ?? 0) > 2)
        {
            this.lastPlace = now
            this.keepPlace()
        }
        if(now - (this.lastTravel ?? 0) > 2.5)
        {
            this.lastTravel = now
            this.link.measure()
        }
        if(this.element.classList.contains('is-open') && now - (this.lastList ?? 0) > 1)
        {
            this.lastList = now
            this.refreshList()
        }
    }
}
