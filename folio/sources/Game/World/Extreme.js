import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Game } from '../Game.js'
import { Warmup } from '../Warmup.js'
import { withTint } from '../Worlds/Worlds.js'
import { box, tube } from './Props.js'
import { CARS, MAPS } from '../../data/offroad.js'
import { COURSES, EXTREME_MAPS, isExtreme, judge, REASONS, START } from '../../data/extreme.js'

const STORAGE_KEY = 'ride-extreme-1', OPEN_KEY = 'ride-extreme-open', QUEUE_KEY = 'ride-extreme-queue'
const RED = '#d8321f', WHITE = '#f4efe6', POST = '#3a3e44', ORANGE = '#ff7a2c'
const FAR = 90, MOST = 20               // Results that wait for a network
const OLD = 7 * 86400 * 1000            // Milliseconds it is tried. The server knows an attempt for longer, see api/extreme.js
const WORDS = { left: 'You left the trail.', reset: 'A reset ends the attempt.', wrecked: 'The car is wrecked.', rolled: 'The car stayed on its roof.', fuel: 'Out of fuel.', lost: 'Too far off the trail.' }

// Of the attempt, by chance: it says nothing about anybody
const getId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), value => value.toString(16).padStart(2, '0')).join('')
const read = (key, other) => { try { return JSON.parse(localStorage.getItem(key)) ?? other } catch(error) { return other } }
const write = (key, value) => { try { value === null ? localStorage.removeItem(key) : localStorage.setItem(key, JSON.stringify(value)) } catch(error) { console.warn('Extreme: nothing can be saved here', error.name) } }

/**
 * Extreme Expedition on the trail: its gates and its last section, the attempts of this device, and what is told to the server of them:
 * map, version, how it ended and at which gate. No name and no number of anybody
 */
export class Extreme
{
    constructor(trail)
    {
        this.game = Game.getInstance()
        this.trail = trail
        this.items = []
        const saved = read(STORAGE_KEY, {})
        this.records = Object.fromEntries(EXTREME_MAPS.map((map) =>
        {
            const { version } = COURSES[map], old = saved[map] ?? {}, number = (name) => Math.max(0, Number(old[name]) || 0)
            return [ map, { version, tries: number('tries'), won: number('won'), best: number('best'), gates: number('gates') } ]
        }))
        this.queue = read(QUEUE_KEY, [])
        Array.isArray(this.queue) || (this.queue = [])
        // The page went away in the middle of one: closed, crashed or no network. Nobody knows which, so it doesn't count
        const open = read(OPEN_KEY, null)
        if(open && isExtreme(open.map))
            this.send({ ...open, ...judge({ isClosed: true }) })
        write(OPEN_KEY, null)
    }

    // The drive that is on, if it is one of these
    get run()
    {
        const { run } = this.trail
        return run?.mode === 'extreme' ? run : null
    }

    // With all of its rules: not to practise, and not for whoever came later
    get isStrict()
    {
        const { run } = this
        return !!run && !run.isPractice && run.at === null
    }

    // Gates between start and finish
    getGates()
    {
        const { run, trail } = this
        return trail.map.checks.map((metres, i) => ({ metres, i })).filter(({ metres }) => metres > run.from + 8 && metres < run.to - 8)
    }

    /**
     * The trail
     */
    // "run" is the one that begins, or nothing: the trail is as it always was
    build(run)
    {
        this.clear()
        const { trail } = this, course = this.course = run?.mode === 'extreme' ? COURSES[run.map] : null
        this.anchors = []
        trail.bed.setRows(course?.rows ?? null)
        if(!course)
            return
        // Another name for the ground there, for the dial and the tips
        trail.data = { ...trail.map.data, parts: [ ...course.mud?.map(({ from, to }) => [ 'Mud', from, to ]) ?? [], ...trail.map.data.parts ] }
        const add = (mesh, metres) =>
        {
            const { x, z } = trail.getPlace(metres)
            this.game.scene.add(mesh)
            this.items.push({ mesh, x, z })
        }
        for(const { metres, i } of this.getGates())
            add(this.buildGate(metres, i + 1), metres)
        add(this.buildBoard(course), course.final[0])
        for(const part of course.narrow ?? [])
            add(this.buildPosts(part), (part.from + part.to) / 2)
        for(const part of course.mud ?? [])
            add(this.buildMud(part), (part.from + part.to) / 2)
        for(const [ metres, side ] of course.anchors ?? [])
        {
            const { x, z, angle } = trail.getPlace(metres, side), mesh = this.getMesh([ tube(0.13, 0.17, 2, 8, ORANGE, [ 0, 0.6, 0 ]), box(0.5, 0.12, 0.5, POST, [ 0, 0.06, 0 ]) ])
            mesh.position.set(x, this.game.terrain.getHeight(x, z), z)
            mesh.rotation.y = angle
            this.anchors.push([ metres, x, z ])
            add(mesh, metres)
        }
        new Warmup().draw(this.items.map(({ mesh }) => mesh))
    }

    clear()
    {
        for(const { mesh } of this.items.splice(0))
        {
            mesh.removeFromParent()
            mesh.traverse((part) => { part.geometry?.dispose(); part.material?.map?.dispose() })
        }
    }

    getMesh(pieces)
    {
        const mesh = new THREE.Mesh(withTint(mergeGeometries(pieces)), this.game.world.biomes.material)
        mesh.castShadow = mesh.receiveShadow = true
        return mesh
    }

    // Two flags to drive through, with the number of the gate
    buildGate(metres, number)
    {
        const { terrain } = this.game, { trail } = this, place = trail.getPlace(metres + 4), pieces = []
        for(const side of [ - 4.3, 4.3 ])
        {
            const spot = trail.getPlace(metres + 4, side), y = terrain.getHeight(spot.x, spot.z) - place.y
            pieces.push(tube(0.07, 0.09, 3.6, 7, POST, [ side, y + 1.7, 0 ]), box(0.95, 0.62, 0.05, ORANGE, [ side - Math.sign(side) * 0.52, y + 3.1, 0 ]), box(0.95, 0.1, 0.06, WHITE, [ side - Math.sign(side) * 0.52, y + 2.76, 0 ]))
        }
        const mesh = this.getMesh(pieces)
        mesh.position.set(place.x, place.y, place.z)
        mesh.rotation.y = place.angle - Math.PI / 2
        const plate = trail.gates.getPlate(number, `Gate ${number}`)
        plate.scale.setScalar(0.34)
        const spot = trail.getPlace(metres + 4, - 4.3)
        plate.position.set(- 4.3, terrain.getHeight(spot.x, spot.z) - place.y + 2.2, 0.12)
        mesh.add(plate)
        return mesh
    }

    // What comes now, said before it begins
    buildBoard({ final: [ metres ], name })
    {
        const { terrain } = this.game, { trail } = this, spot = trail.getPlace(metres, 4.5)
        const mesh = this.getMesh([ tube(0.08, 0.1, 2.9, 7, POST, [ - 1.3, 1.05, 0 ]), tube(0.08, 0.1, 2.9, 7, POST, [ 1.3, 1.05, 0 ]), box(3.3, 0.86, 0.09, '#1d1721', [ 0, 2.2, 0 ]) ])
        const plate = trail.gates.getPlate('!', name)
        plate.scale.setScalar(0.6)
        plate.position.set(0, 2.2, 0.06)
        mesh.add(plate)
        mesh.position.set(spot.x, terrain.getHeight(spot.x, spot.z), spot.z)
        mesh.rotation.y = spot.angle - Math.PI / 2
        return mesh
    }

    buildPosts({ from, to, half })
    {
        const { terrain } = this.game, { trail } = this, middle = trail.getPlace((from + to) / 2), pieces = []
        for(let metres = from; metres <= to; metres += 3)
            for(const side of [ - 1, 1 ])
            {
                const { x, z } = trail.getPlace(metres, side * (half + 0.45)), y = terrain.getHeight(x, z) - middle.y
                for(let i = 0; i < 4; i++)
                    pieces.push(tube(0.07, 0.07, 0.3, 6, i % 2 ? WHITE : RED, [ x - middle.x, y + 0.1 + i * 0.3, z - middle.z ]))
            }
        const mesh = this.getMesh(pieces)
        mesh.position.set(middle.x, middle.y, middle.z)
        return mesh
    }

    // Lies on the ground: dark where it is soaked, stones on the firm side
    buildMud({ from, to, firm })
    {
        const { terrain } = this.game, { trail } = this, middle = trail.getPlace((from + to) / 2), position = [], colour = [], index = [], wide = 2.7, across = 18, along = Math.round((to - from) / 0.6)
        const mud = [ new THREE.Color('#2a1c11'), new THREE.Color('#4b3522') ], stones = [ new THREE.Color('#77706a'), new THREE.Color('#a39a8c') ], c = new THREE.Color()
        const luck = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v) }
        for(let i = 0; i <= along; i++)
            for(let k = 0; k <= across; k++)
            {
                const isEdge = k === 0 || k === across || i === 0 || i === along, side = (k / across * 2 - 1) * (wide + (isEdge ? luck(i, k) * 0.5 - 0.1 : 0)), { x, z } = trail.getPlace(from + (to - from) * i / along + (i === 0 || i === along ? luck(k, i) - 0.5 : 0), side)
                // The edge goes into the ground
                position.push(x - middle.x, terrain.getHeight(x, z) + (isEdge ? - 0.05 : 0.025) - middle.y, z - middle.z)
                const isFirm = Math.abs(side - firm.side) < firm.half + (luck(i, 3) - 0.5) * 0.3
                c.lerpColors(...isFirm ? stones : mud, luck(i * 3, k * 7))
                colour.push(c.r, c.g, c.b)
                if(i < along && k < across)
                {
                    const a = i * (across + 1) + k, b = a + across + 1
                    index.push(a, a + 1, b, a + 1, b + 1, b)
                }
            }
        const geometry = new THREE.BufferGeometry()
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
        geometry.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3))
        geometry.setIndex(index)
        geometry.computeVertexNormals()
        // Whichever way round the trail runs: the light comes from above
        const { normal } = geometry.attributes
        if(normal.getY(Math.floor(normal.count / 2)) < 0)
        {
            geometry.setIndex(index.map((_, i) => index[i % 3 === 1 ? i + 1 : i % 3 === 2 ? i - 1 : i]))
            geometry.computeVertexNormals()
        }
        const mesh = new THREE.Mesh(withTint(geometry), this.game.world.biomes.material)
        mesh.receiveShadow = true
        mesh.position.set(middle.x, middle.y, middle.z)
        return mesh
    }

    // Under one wheel: "mud", "gravel" on the firm strip, or nothing of its own
    getKind(metres, { x, z })
    {
        const part = this.course?.mud?.find(({ from, to }) => metres >= from && metres <= to)
        if(!part)
            return null
        return Math.abs(this.trail.bed.locate(x, z).side - part.firm.side) < part.firm.half ? 'gravel' : 'mud'
    }

    // How far to the side the car gets here
    getEdge(metres)
    {
        return this.course?.narrow?.find(({ from, to }) => metres >= from && metres <= to)?.half ?? Infinity
    }

    update()
    {
        const { run, course, trail } = this, eye = this.game.view.camera.position
        for(const { mesh, x, z } of this.items)
            mesh.visible = !!run && Math.hypot(x - eye.x, z - eye.z) < FAR
        if(run?.state !== 'running')
            return
        // Here it begins. Until the end is known the page keeps a note of it
        if(this.isStrict && !run.isCounted && trail.metres > START)
        {
            run.isCounted = true
            run.id = getId()
            const { records: { [run.map]: record } } = this
            run.isRetry = record.tries > 0
            record.tries++
            write(STORAGE_KEY, this.records)
            write(OPEN_KEY, this.getReport())
        }
        if(!run.isWarned && trail.metres > course.final[0] - 6)
        {
            run.isWarned = true
            this.game.world.arena.hud.say(course.name, 2.6)
            trail.warn(course.words, 'tip')
            trail.told = 7
        }
    }

    /**
     * The end of an attempt
     */
    getReport()
    {
        const { run, trail } = this
        return { map: run.map, version: COURSES[run.map].version, gate: run.saved.length, seconds: Math.round(run.time), isRetry: !!run.isRetry, isConvoy: !!run.isTogether, car: trail.truck.name, id: run.id ??= getId() }
    }

    // Once for each drive. "reason" is one of data/extreme.js
    note(reason)
    {
        const { run, trail } = this
        if(!run || run.verdict || run.state !== 'running' && run.state !== 'done')
            return null
        const gates = this.getGates(), verdict = judge({ isPractice: run.isPractice, isLate: run.at !== null, metres: Math.max(trail.metres, run.isCounted ? START : 0), gates: gates.length, saved: run.saved, reason })
        if(!verdict)
            return null
        run.verdict = verdict
        write(OPEN_KEY, null)
        const record = this.records[run.map]
        if(verdict.result !== 'out')
        {
            record.gates = Math.max(record.gates, run.saved.length)
            if(verdict.result === 'won')
            {
                record.won++
                record.best = record.best ? Math.min(record.best, Math.round(run.time)) : Math.round(run.time)
            }
            write(STORAGE_KEY, this.records)
        }
        this.send({ ...this.getReport(), ...verdict })
        return verdict
    }

    // It is over before the finish
    fail(reason)
    {
        const { run, trail } = this, { world, audio, haptics, worlds } = this.game
        // Not over the start yet: nothing was lost
        const isCounted = !!this.note(reason)
        run.state = 'done'
        trail.release(true)
        audio.groups.get('alarm')?.play(this.game.player.position.clone())
        haptics?.play('crash', 1)
        world.arena.hud.say(WORDS[reason] ?? WORDS.left, 2.4)
        const gates = this.getGates().length, { map } = run, record = this.records[map]
        setTimeout(() =>
        {
            if(trail.run !== run)
                return
            trail.stop()
            worlds.showCard({
                title: isCounted ? `Gate ${run.saved.length} of ${gates}` : 'Not started',
                text: `${WORDS[reason] ?? WORDS.left} ${isCounted ? `Attempt ${record.tries} on ${MAPS[map].title}, ${record.won} won.` : 'This one does not count.'} Practice shows every section without a limit.`,
                facts: [ [ `${(trail.metres / 1000).toFixed(2)} km`, 'Driven' ], [ trail.getTime(run.time), 'Time' ], ...trail.getSums(run) ],
                buttons: [ { label: 'New attempt', isMain: true, action: () => { run.isTogether ? trail.choose() : trail.start({ map, mode: 'extreme', isPractice: false }) } }, { label: 'Practice', action: () => { trail.start({ map, mode: 'extreme', isPractice: true }) } }, { label: 'Back', action: () => { trail.choose() } } ],
                isResult: true
            })
        }, 2400)
    }

    // For the menu
    getRecord(map)
    {
        const { tries, won, best, gates } = this.records[map]
        return tries ? `${won} of ${tries} won${best ? `, best ${this.trail.getTime(best).replace(/\.\d$/, '')}` : gates ? `, furthest gate ${gates}` : ''}` : 'No attempt yet'
    }

    /**
     * The server
     */
    send(report)
    {
        if(this.game.quality?.isTest || !REASONS.includes(report.reason))
            return
        report.car = CARS[report.car] ? report.car : 'ridge'
        this.queue.push({ ...report, date: Date.now() })
        this.queue.splice(0, this.queue.length - MOST)
        this.flush()
    }

    // One after the other. What does not arrive waits for the next time
    async flush()
    {
        if(this.isSending)
            return
        this.isSending = true
        // Older versions kept no date
        this.queue = this.queue.filter(({ date }) => !date || Date.now() - date < OLD)
        write(QUEUE_KEY, this.queue)
        try
        {
            while(this.queue.length)
            {
                const response = await fetch('/api/extreme', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', 'X-Studio': '1' }, body: JSON.stringify(this.queue[0]), signal: AbortSignal.timeout(8000) })
                // Refused for good: another try would end the same way
                if(!response.ok && response.status !== 400)
                    break
                this.queue.shift()
                write(QUEUE_KEY, this.queue)
            }
        }
        catch(error)
        {
            console.info('Extreme: the result is sent later', error.name)
        }
        this.isSending = false
    }
}
