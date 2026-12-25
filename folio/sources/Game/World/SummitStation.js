import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Game } from '../Game.js'
import { Player } from '../Player.js'
import { InteractivePoints } from '../InteractivePoints.js'
import { withTint, Worlds } from '../Worlds/Worlds.js'
import { ball, box, part, tube } from './Props.js'
import data from '../../data/trail.json'

const NAME_KEY = 'ride-party', ID_KEY = 'ride-id', WAITING_KEY = 'ride-summit-waiting'      // Same name as with other riders
const WOOD = '#a86a44', DARK = '#7a4a2a', RED = '#d8432f', SNOW = '#f4f7ff', BEER = '#ffb02e', FOAM = '#fff6e2'
const BOARD = { width: 3.7, height: 2.5, x: - 1.95, y: 2.25, z: 0.36, pixels: 1024, tall: 692 }
const HOST = { x: 1.75, y: 0.35, z: - 0.35 }

const getTime = (seconds) => `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(1).padStart(4, '0')}`
const read = (key) => { try { return localStorage.getItem(key) } catch(error) { return null } }
const write = (key, value) => { try { value === null ? localStorage.removeItem(key) : localStorage.setItem(key, value) } catch(error) {} }

// Stands on y = 0, the handle to the right
const mug = (x = 0, y = 0, z = 0, size = 1) => [
    tube(0.13 * size, 0.12 * size, 0.3 * size, 9, BEER, [ x, y + 0.15 * size, z ]),
    ...[ 0.02, 0.27 ].map(h => tube(0.14 * size, 0.14 * size, 0.03 * size, 9, '#fff1d8', [ x, y + h * size, z ])),
    ...[ [ 0, 0, 0.12 ], [ 0.07, 0.03, 0.08 ], [ - 0.07, 0.05, 0.08 ], [ 0, - 0.07, 0.08 ] ].map(([ a, b, r ]) => part(new THREE.IcosahedronGeometry(r * size, 1), FOAM, [ x + a * size, y + 0.33 * size, z + b * size ])),
    part(new THREE.TorusGeometry(0.085 * size, 0.025 * size, 5, 9), '#fff1d8', [ x + 0.16 * size, y + 0.15 * size, z ])
]

/**
 * The bike station on top of NEXX Peak: a board with the climb so far, the summit book of all visitors, and a mug for
 * everybody who made it. The hut is one object, what moves are two more.
 */
export class SummitStation
{
    constructor(trail)
    {
        this.game = Game.getInstance()
        this.trail = trail
        this.state = { count: 0, cheers: 0, latest: [], fastest: [] }
        this.time = - Infinity
        this.cheering = 0
        const [ x, z, rotation ] = data.station
        this.position = new THREE.Vector3(x, 62, z)
        this.matrix = new THREE.Matrix4().makeRotationY(rotation).setPosition(this.position)
        this.rotation = rotation

        this.setHut()
        this.setHost()
        this.setBoard()
        this.setPoint()
        this.setPanel()
        this.game.ticker.events.on('tick', () => { this.update() }, 14)
    }

    toWorld(x, y, z)
    {
        return new THREE.Vector3(x, y, z).applyMatrix4(this.matrix)
    }

    add(pieces, isMoving = false)
    {
        const mesh = new THREE.Mesh(withTint(mergeGeometries(pieces)), this.game.world.biomes.material)
        if(!isMoving)
            mesh.geometry.applyMatrix4(this.matrix)
        mesh.castShadow = mesh.receiveShadow = true
        this.game.scene.add(mesh)
        return mesh
    }

    setHut()
    {
        const pieces = [
            // Deck
            box(8, 1.7, 3.1, '#8a7a90', [ 0, - 0.72, - 0.35 ]),
            ...Array.from({ length: 8 }, (_, i) => box(0.94, 0.08, 3.2, i % 2 ? WOOD : '#b8784e', [ (i - 3.5) * 1, 0.15, - 0.35 ])),
            // Bar: walls, counter, shelf and roof with snow
            box(3.4, 2.3, 0.14, DARK, [ 1.9, 1.3, - 1.7 ]), ...[ 0, 1, 2, 3 ].map(i => box(3.42, 0.06, 0.16, '#5a3320', [ 1.9, 0.5 + i * 0.52, - 1.68 ])),
            ...[ 0.2, 3.6 ].flatMap(x => [ box(0.18, 2.6, 0.18, DARK, [ x, 1.45, 0.7 ]), box(0.14, 2.3, 1.2, WOOD, [ x, 1.3, - 1.1 ]) ]),
            box(3.3, 0.95, 0.5, WOOD, [ 1.9, 0.65, 0.55 ]), box(3.6, 0.1, 0.75, '#e0b27c', [ 1.9, 1.17, 0.57 ]), ...[ - 1.1, 0, 1.1 ].map(x => box(0.8, 0.6, 0.06, RED, [ 1.9 + x, 0.65, 0.82 ])),
            box(2.9, 0.08, 0.34, '#e0b27c', [ 1.9, 1.9, - 1.48 ]), ...[ - 1.1, - 0.7, - 0.3, 0.9, 1.25 ].flatMap(x => mug(1.9 + x, 1.94, - 1.48, 0.8)),
            box(4.2, 0.14, 1.75, RED, [ 1.9, 2.98, 0.32 ], [ 0.32, 0, 0 ]), box(4.2, 0.14, 1.55, '#b4321f', [ 1.9, 2.98, - 1.2 ], [ - 0.36, 0, 0 ]), box(4.3, 0.18, 0.95, SNOW, [ 1.9, 3.24, - 0.42 ]),
            ...[ 0, 1, 2, 3, 4, 5, 6 ].map(i => part(new THREE.ConeGeometry(0.06, 0.24 + i % 3 * 0.09, 5), '#cfe9ff', [ 0.1 + i * 0.6, 2.56 - i % 3 * 0.04, 1.14 ], [ Math.PI, 0, 0 ])),
            // Barrel with a tap
            tube(0.36, 0.36, 0.75, 10, '#b8784e', [ 3, 1.6, 0.3 ], [ Math.PI / 2, 0, 0 ]), ...[ - 0.24, 0.24 ].map(z => tube(0.375, 0.375, 0.06, 10, '#4a4058', [ 3, 1.6, 0.3 + z ], [ Math.PI / 2, 0, 0 ])), box(0.07, 0.07, 0.2, BEER, [ 3, 1.5, 0.76 ]),
            // Board
            ...[ - 1, 1 ].map(s => box(0.2, 3.5, 0.2, DARK, [ BOARD.x + s * (BOARD.width / 2 + 0.05), 1.9, 0.18 ])), box(BOARD.width + 0.16, BOARD.height + 0.16, 0.16, '#5a3320', [ BOARD.x, BOARD.y, 0.25 ]),
            box(BOARD.width + 0.8, 0.14, 0.75, '#2fa89c', [ BOARD.x, 3.76, 0.42 ], [ 0.4, 0, 0 ]), box(BOARD.width + 0.8, 0.14, 0.75, SNOW, [ BOARD.x, 3.78, - 0.2 ], [ - 0.4, 0, 0 ]),
            // The bike corner: tyres, a pump, fuel and tools
            ...[ 0, 1, 2 ].map(i => part(new THREE.TorusGeometry(0.36, 0.13, 6, 12), i === 1 ? '#fff1d8' : '#2b2233', [ - 3.65, 0.34 + i * 0.25, - 0.9 ], [ Math.PI / 2, 0, 0 ])),
            box(0.5, 0.62, 0.26, RED, [ - 2.7, 0.5, - 0.8 ]), box(0.3, 0.08, 0.1, '#7d2418', [ - 2.7, 0.87, - 0.8 ]),
            box(0.5, 0.08, 0.3, '#4a4058', [ - 1.9, 0.22, - 0.8 ]), tube(0.08, 0.08, 0.9, 7, BEER, [ - 1.9, 0.65, - 0.8 ]), box(0.44, 0.07, 0.07, '#2b2233', [ - 1.9, 1.2, - 0.8 ]),
            box(1, 0.5, 0.45, '#3f8fe0', [ - 1, 0.45, - 0.8 ]), box(1.02, 0.06, 0.47, '#fff1d8', [ - 1, 0.55, - 0.8 ]),
            // Pennants from the board to the flagpole in the corner
            ...Array.from({ length: 12 }, (_, i) => { const t = i / 11 * 2 - 1; return box(0.34, 0.34, 0.03, [ '#ff5a26', '#ffd84a', '#5fd0c0', '#f4faff', '#b46bff' ][i % 5], [ t * 3.9, 3.95 + t * t * 0.45, 0.95 ], [ 0.12, 0, t * 0.2 ]) })
        ]
        this.add(pieces)
        const collider = (w, h, d, x, y, z) => ({ shape: 'cuboid', parameters: [ w, h, d ], position: { x, y, z }, category: 'object' })
        this.game.objects.add(null, {
            type: 'fixed', position: this.position.clone(), rotation: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.rotation), friction: 0.4,
            colliders: [ collider(4, 0.85, 1.55, 0, - 0.7, - 0.35), collider(1.85, 1.6, 1.2, 1.9, 1.6, - 0.4), collider(2, 1.9, 0.6, BOARD.x, 1.9, - 0.2) ]
        })
    }

    // The one behind the bar. The arm with the mug turns around the shoulder
    setHost()
    {
        this.host = this.add([
            tube(0.27, 0.33, 0.95, 8, '#2f8bff', [ 0, 0.95, 0 ]), tube(0.31, 0.33, 0.62, 8, '#fff1d8', [ 0, 0.85, 0.03 ]), tube(0.29, 0.29, 0.1, 8, RED, [ 0, 1.42, 0 ]),
            ball(0.25, '#d79a6c', [ 0, 1.68, 0 ]), part(new THREE.IcosahedronGeometry(0.2, 1), '#a8622c', [ 0, 1.57, 0.11 ], [ 0, 0, 0 ], [ 1, 1, 0.8 ]), ball(0.05, '#c27d52', [ 0, 1.69, 0.25 ]),
            ...[ - 1, 1 ].map(s => ball(0.035, '#1d1721', [ s * 0.09, 1.76, 0.21 ])),
            tube(0.2, 0.27, 0.2, 8, '#ff5a26', [ 0, 1.9, 0 ]), tube(0.275, 0.275, 0.09, 8, '#fff1d8', [ 0, 1.81, 0 ]), ball(0.08, '#fff1d8', [ 0, 2.05, 0 ]),
            tube(0.085, 0.1, 0.55, 6, '#2f8bff', [ - 0.36, 1.13, 0.12 ], [ - 0.5, 0, - 0.25 ]), ball(0.09, '#d79a6c', [ - 0.42, 0.9, 0.27 ])
        ], true)
        this.arm = this.add([ tube(0.085, 0.1, 0.62, 6, '#2f8bff', [ 0, 0, 0.3 ], [ Math.PI / 2, 0, 0 ]), ball(0.095, '#d79a6c', [ 0, 0, 0.62 ]), ...mug(0, - 0.1, 0.72) ], true)
        this.host.position.copy(this.toWorld(HOST.x, HOST.y, HOST.z))
        this.host.rotation.y = this.rotation
        this.arm.rotation.order = 'YXZ'

        // Mug of the rider, in the fist
        this.mug = this.add(mug(0, 0, 0, 1.15), true)
        this.mug.visible = false
        this.poseHost(0)
    }

    poseHost(up)
    {
        const { elapsed } = this.game.ticker
        this.host.position.y = this.position.y + HOST.y + Math.max(0, Math.sin(elapsed * 9)) * 0.1 * up
        this.arm.position.copy(this.toWorld(HOST.x + 0.3, HOST.y + 1.3, HOST.z + 0.06))
        this.arm.position.y += this.host.position.y - this.position.y - HOST.y
        this.arm.rotation.set(0.25 - up * 1.25 + Math.sin(elapsed * (up > 0.1 ? 9 : 1.6)) * (0.04 + up * 0.12), this.rotation, 0)
    }

    setBoard()
    {
        const canvas = document.createElement('canvas')
        const size = this.game.quality.level === 1 ? 0.7 : 1
        canvas.width = BOARD.pixels * size
        canvas.height = BOARD.tall * size
        this.map = new THREE.CanvasTexture(canvas)
        this.map.colorSpace = THREE.SRGBColorSpace
        this.map.anisotropy = 4
        this.context = canvas.getContext('2d')
        this.context.scale(size, size)
        const material = Worlds.boardMaterial(this.map)
        material.hasFog = true
        this.game.scene.add(new THREE.Mesh(new THREE.PlaneGeometry(BOARD.width, BOARD.height).translate(BOARD.x, BOARD.y, BOARD.z).applyMatrix4(this.matrix), material))
        this.draw()
        document.fonts?.load('700 60px "Amatic SC"').then(() => { this.draw() }).catch(() => {})
    }

    get medal()
    {
        return [ null, 'Bronze', 'Silver', 'Gold' ][this.trail.records.peak.stars[4]]
    }

    // What the board and the panel tell about this rider
    get facts()
    {
        const saved = this.trail.records.peak, { length } = data, { medal } = this
        return [
            [ `${(Math.min(saved.high, length) / 1000).toFixed(2)} km`, 'Highest point' ],
            [ saved.best ? getTime(saved.best) : '–', medal ? `${medal} medal` : 'Best time' ],
            [ String(saved.climbs), saved.climbs === 1 ? 'Summit' : 'Summits' ],
            [ `${data.checks.filter(metres => metres <= saved.high).length}/${data.checks.length}`, 'Caches' ],
            [ String(saved.dodges), 'Dodges' ],
            [ String(saved.cheers), 'Cheers' ]
        ]
    }

    draw()
    {
        const { context: c, state } = this
        const { pixels: w, tall: h } = BOARD
        const text = (value, x, y, font, colour, align = 'left', most) => { c.font = font; c.fillStyle = colour; c.textAlign = align; c.textBaseline = 'middle'; c.fillText(value, x, y, most) }
        const title = '"Amatic SC", sans-serif', plain = 'Nunito, sans-serif'
        c.fillStyle = '#2b2233'
        c.fillRect(0, 0, w, h)
        c.fillStyle = '#ff5a26'
        c.fillRect(0, 0, w, 104)
        text('NEXX Peak Station', 34, 54, `700 80px ${title}`, '#ffffff')
        text('3,100 m', w - 34, 54, `700 66px ${title}`, '#ffe6c8', 'right')

        // The way up, with a light for each flag
        const share = Math.min(1, this.trail.records.peak.high / data.length)
        c.fillStyle = '#4a4058'
        c.fillRect(34, 138, w - 68, 14)
        c.fillStyle = '#ffb02e'
        c.fillRect(34, 138, (w - 68) * share, 14)
        for(const metres of data.checks)
        {
            c.beginPath()
            c.arc(34 + metres / data.length * (w - 68), 145, 13, 0, Math.PI * 2)
            c.fillStyle = metres <= this.trail.records.peak.high ? '#8fe35a' : '#6a5f7c'
            c.fill()
        }
        this.facts.forEach(([ value, name ], i) =>
        {
            const x = 34 + (i % 2) * 236, y = 190 + Math.floor(i / 2) * 158
            c.fillStyle = '#ffffff14'
            c.fillRect(x, y, 222, 144)
            text(value, x + 111, y + 62, `700 76px ${title}`, '#ffffff', 'center', 206)
            text(name, x + 111, y + 116, `700 26px ${plain}`, '#ffceca', 'center', 206)
        })

        // Summit book
        c.fillStyle = '#fff3e2'
        c.fillRect(520, 190, w - 554, 460)
        text('Summit book', 544, 226, `700 58px ${title}`, '#c2381b')
        text(state.count ? `${state.count} up here` : '', w - 56, 230, `700 24px ${plain}`, '#7a5a4a', 'right')
        state.latest.slice(0, 8).forEach((entry, i) =>
        {
            const y = 284 + i * 45
            if(entry.isMe)
            {
                c.fillStyle = '#ffd9a0'
                c.fillRect(532, y - 21, w - 578, 42)
            }
            text(entry.name, 548, y, `800 28px ${plain}`, '#2b2233', 'left', 230)
            text(entry.time ? getTime(entry.time) : `${entry.climbs}x`, w - 58, y, `700 26px ${plain}`, '#7a5a4a', 'right')
        })
        if(!state.latest.length)
            text('Be the first in the book', 755, 430, `700 54px ${title}`, '#7a5a4a', 'center', 400)
        this.map.needsUpdate = true
    }

    setPoint()
    {
        const place = this.toWorld(0, 1, 3)
        this.point = this.game.interactivePoints.create(place, 'Peak station', InteractivePoints.ALIGN_RIGHT, InteractivePoints.STATE_CONCEALED, () => { this.show() })
    }

    /**
     * Panel
     */
    setPanel()
    {
        const element = this.element = document.createElement('div')
        element.className = 'wall-panel station-panel'
        element.innerHTML = /* html */`
            <div class="sheet" role="dialog" aria-label="NEXX Peak station">
                <button class="close" aria-label="Close"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg></button>
                <div class="mine">
                    <h2>NEXX Peak station</h2>
                    <div class="way" aria-hidden="true"><i></i>${data.checks.map(metres => `<b style="left:${(metres / data.length * 100).toFixed(1)}%"></b>`).join('')}</div>
                    <ul></ul>
                    <button class="cheers"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 9v10a2 2 0 0 0 2 2h7a2 2 0 0 0 2-2V9M16 11h2.500a1.500 1.500 0 0 1 1.500 1.500v3a1.500 1.500 0 0 1-1.500 1.500H16M9 12.500v5M12.500 12.500v5"/><path fill="currentColor" d="M5 9a2.700 2.700 0 0 1 .5-5.200A3.200 3.200 0 0 1 11 3a3 3 0 0 1 4.500 1.500A2.500 2.500 0 0 1 16 9z"/></svg>Cheers!</button>
                </div>
                <div class="book">
                    <div class="tabs" role="tablist"><button data-list="latest" role="tab">Summit book</button><button data-list="fastest" role="tab">Fastest</button></div>
                    <ol></ol>
                    <p class="note" role="status"></p>
                    <form novalidate><input name="name" maxlength="14" autocomplete="nickname" autocapitalize="words" enterkeyhint="done" placeholder="Your name" aria-label="Your name"><button type="submit">Sign</button></form>
                </div>
            </div>`
        this.game.domElement.append(element)
        const get = (selector) => element.querySelector(selector)
        this.ui = { way: get('.way i'), flags: [ ...element.querySelectorAll('.way b') ], facts: get('ul'), cheers: get('.cheers'), tabs: [ ...element.querySelectorAll('[data-list]') ], list: get('ol'), note: get('.note'), form: get('form'), name: get('input') }
        this.listName = 'latest'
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
        for(const tab of this.ui.tabs)
            tab.addEventListener('click', () => { this.listName = tab.dataset.list; this.fill() })
        this.ui.cheers.addEventListener('click', () => { this.hide(); this.cheer() })
        this.ui.form.addEventListener('submit', (event) =>
        {
            event.preventDefault()
            const name = this.ui.name.value.trim().slice(0, 14)
            if(!name)
                return this.ui.name.focus()
            write(NAME_KEY, name)
            this.ui.name.blur()
            this.send()
        })
    }

    show()
    {
        this.trail.save()
        this.ui.name.value = (read(NAME_KEY) ?? '').slice(0, 14)
        this.message = ''
        this.fill()
        this.element.classList.add('is-open')
        this.game.isPanelOpen = true
        this.look(true)
    }

    hide()
    {
        this.element.classList.remove('is-open')
        this.game.isPanelOpen = false
        document.activeElement?.blur()
    }

    fill()
    {
        const { ui, state } = this
        ui.way.style.width = `${Math.min(100, this.trail.records.peak.high / data.length * 100)}%`
        ui.flags.forEach((flag, i) => { flag.classList.toggle('is-on', data.checks[i] <= this.trail.records.peak.high) })
        const line = (name, ...texts) => { const item = document.createElement('li'); texts.forEach((text, i) => { const child = document.createElement([ 'strong', 'span', 'em' ][i]); child.textContent = text; item.append(child) }); item.className = name; return item }
        ui.facts.replaceChildren(...this.facts.map(([ value, name ]) => line('', value, name)))
        for(const tab of ui.tabs)
            tab.setAttribute('aria-selected', tab.dataset.list === this.listName)
        const list = state[this.listName] ?? []
        ui.list.replaceChildren(...list.map(({ name, time, climbs, isMe }) => line(isMe ? 'is-me' : '', name, this.listName === 'latest' ? `${climbs} ${climbs === 1 ? 'summit' : 'summits'}` : '', time ? getTime(time) : '')))
        const isWaiting = read(WAITING_KEY) !== null
        ui.form.hidden = !isWaiting
        ui.note.textContent = this.message || (isWaiting ? 'You made it to the top. Sign the book!' : list.length ? `${state.count} ${state.count === 1 ? 'rider' : 'riders'} made it up here · ${state.cheers} cheers` : 'Nobody is in the book yet. Climb up and be the first!')
    }

    /**
     * Summit book
     */
    async ask(body)
    {
        let id = read(ID_KEY)
        if(!id)
            write(ID_KEY, id = crypto.randomUUID())
        const response = await fetch('/api/summit', body ? { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Studio': '1' }, body: JSON.stringify({ id, ...body }), signal: AbortSignal.timeout(9000) } : { signal: AbortSignal.timeout(9000) })
        const answer = await response.json().catch(() => ({}))
        if(!response.ok)
            throw new Error(answer.error || 'The book is not answering. Try again soon.')
        this.state = { count: Number(answer.count) || 0, cheers: Number(answer.cheers) || 0, latest: answer.latest ?? [], fastest: answer.fastest ?? [] }
        this.time = performance.now()
        this.draw()
        this.fill()
    }

    // Not more often than needed
    look(isNow = false)
    {
        if(performance.now() - this.time < (isNow ? 5000 : 60000))
            return
        this.time = performance.now()
        this.ask().catch(() => {})
    }

    // On top: noted at once with a known name, otherwise the panel asks for one
    arrive(time = null)
    {
        write(WAITING_KEY, time === null ? read(WAITING_KEY) ?? '0' : String(time))
        this.draw()
        if((read(NAME_KEY) ?? '').trim())
            this.send()
    }

    async send()
    {
        const waiting = read(WAITING_KEY)
        if(waiting === null || this.isSending)
            return
        this.isSending = true
        try
        {
            const time = Number(waiting)
            await this.ask({ name: read(NAME_KEY), time: time >= 60 ? time : null })
            write(WAITING_KEY, null)
            this.message = 'You are in the summit book!'
        }
        catch(error) { this.message = error.name === 'Error' ? error.message : 'The book is not answering. Try again soon.' }
        this.isSending = false
        this.fill()
    }

    /**
     * Cheers
     */
    cheer()
    {
        const { player, world, audio, haptics, view, party } = this.game
        if(this.trail.run)
            return
        // Next to the bar, with a camera in front of both
        const spot = this.toWorld(- 0.2, 0, 2.1)
        this.trail.put({ x: spot.x, y: this.position.y - 0.6, z: spot.z, angle: this.rotation })
        view.chase?.face(this.rotation)
        player.state = Player.STATE_LOCKED
        this.isFilmed = true
        document.documentElement.classList.add('is-cheering')
        this.lift(4.6)
        this.trail.records.peak.cheers++
        this.trail.save()
        this.draw()
        world.visualVehicle.bikeRider?.celebrate(4.2)
        this.mug.visible = true
        world.arena.hud.say('Cheers!', 2)
        haptics?.play('win')
        audio.groups.get('fanfare')?.play()
        world.confetti?.pop(this.toWorld(1.7, 2, 1))
        party?.link?.say?.({ e: 'cheers' })
        this.ask({ cheer: true }).catch(() => {})
    }

    // Also when a friend in the room lifts a mug
    lift(seconds = 3)
    {
        const isNew = this.cheering <= 0
        this.cheering = seconds
        this.splash = 0.35
        if(isNew && this.game.player.position.distanceToSquared(this.position) < 1600)
        {
            this.sounds ??= [ 'cheer0', 'cheer2' ].map(file => this.game.audio.register({ group: 'station-cheer', path: `sounds/crowd/${file}.mp3`, volume: 0.4 }))
            this.game.audio.groups.get('station-cheer')?.play()
        }
    }

    update()
    {
        const { ticker, player, world } = this.game
        const away = player.position.distanceToSquared(this.position)
        const isNear = away < 14400
        this.host.visible = this.arm.visible = isNear
        if(!isNear)
            return
        if(away < 1600)
            this.look()
        this.cheering = Math.max(0, this.cheering - ticker.delta)
        if(this.isFilmed)
        {
            const { cinematic, camera } = this.game.view
            const isOver = this.cheering <= 0, far = camera.aspect < 1 ? 1.5 : 1
            this.point.group.visible = false
            cinematic.progress = isOver ? 0 : 1
            cinematic.position.copy(this.toWorld(3.4 - this.cheering * 0.45, 2.7, 14.5 * far))
            cinematic.target.copy(this.toWorld(0, 1.75, 0))
            if(isOver)
            {
                this.isFilmed = false
                document.documentElement.classList.remove('is-cheering')
                this.point.group.visible = true
                if(player.state === Player.STATE_LOCKED)
                    player.state = Player.STATE_DEFAULT
            }
        }
        this.up = (this.up ?? 0) + ((this.cheering > 0 ? 1 : 0) - (this.up ?? 0)) * Math.min(1, ticker.delta * 7)
        this.poseHost(this.up)

        // Foam from both mugs
        if(this.cheering > 0 && (this.splash -= ticker.delta) < 0)
        {
            this.splash = 0.65
            const place = this.arm.localToWorld(new THREE.Vector3(0, 0.25, 0.72))
            world.effects?.burst('snow', place, 7, 1.6, 2.4, 0.9)
            if(this.mug.visible)
                world.effects?.burst('snow', this.mug.position, 7, 1.6, 2.4, 0.9)
        }
        if(this.mug.visible)
        {
            const hand = world.visualVehicle.bikeRider?.bones[5]
            if(this.cheering <= 0 || !hand)
                this.mug.visible = false
            else
            {
                hand.getWorldPosition(this.mug.position)
                this.mug.position.y -= 0.08
                this.mug.rotation.set(Math.sin(ticker.elapsed * 9) * 0.16, this.rotation, 0)
            }
        }
    }
}
