import * as THREE from 'three/webgpu'
import gsap from 'gsap'
import { Game } from '../Game.js'
import { Player } from '../Player.js'
import { roads } from '../../data/biomes.js'
import { buildMachine, buildRival } from './Props.js'
import { clamp, remapClamp, safeMod } from '../utilities/maths.js'

const up = new THREE.Vector3(0, 1, 0)
const random = (low, high) => low + Math.random() * (high - low)

// What fights back in the two lands: rival riders, a plane, a helicopter, bombs, traps, and three games
export class Arena
{
    static STORAGE_KEY = 'ride-arena'

    static LANDS = {
        desert: { craft: 'plane', craftName: 'Plane', shell: 'lava', roller: 'boulder', laps: 2, rivals: [ [ 'Blaze', '#ffb02c', '#2a2433' ], [ 'Venom', '#8fdc4f', '#2a2433' ], [ 'Magma', '#d45cff', '#ffe14a' ] ] },
        winter: { craft: 'heli', craftName: 'Helicopter', shell: 'ice', roller: 'snowBoulder', laps: 3, rivals: [ [ 'Frost', '#3cb4ff', '#ffffff' ], [ 'Yeti', '#ffffff', '#35405e' ], [ 'Comet', '#ff5a7a', '#25304a' ] ] }
    }

    constructor()
    {
        this.game = Game.getInstance()
        this.biomes = this.game.world.biomes
        this.records = this.biomes.arenaRecords
        this.near = []
        this.nearCenter = new THREE.Vector3(Infinity, 0, 0)
        this.land = null
        this.mode = null                // Running game
        this.bombs = 3
        this.safe = 0                   // Seconds before the rider can be hurt again
        this.time = 0
        this.warned = {}

        try { this.best = JSON.parse(localStorage.getItem(Arena.STORAGE_KEY)) || {} } catch(error) { this.best = {} }

        this.setSounds()
        this.setProjectiles()
        this.setRocket()
        this.setLands()
        this.setHud()
        this.setInputs()

        this.game.explosions.events.on('explode', (coordinates, radius) => { this.onExplosion(coordinates, radius) })
        this.game.ticker.events.on('tick', () => { this.update() }, 10)
    }

    /**
     * Setup
     */
    setSounds()
    {
        const register = (group, file, volume, options = {}) => this.game.audio.register({ group, path: `sounds/ride/${file}.mp3`, volume, ...options })
        const around = { positions: new THREE.Vector3(), distanceFade: 30, onPlay: (item, position) => { item.positions[0].copy(position); item.rate = random(0.9, 1.1) } }
        register('whistle', 'whistle', 0.3, { ...around, positions: new THREE.Vector3(), antiSpam: 0.15 })
        register('alarm', 'alarm', 0.35, { ...around, positions: new THREE.Vector3(), antiSpam: 0.1 })
        register('rocket', 'rocket', 0.6)

        const follow = (group, path, volume, rate = null) => this.game.audio.register({ group, path, autoplay: true, loop: true, volume: 0, onPlaying: (item) =>
        {
            item.volume += (volume() - item.volume) * 0.12
            if(rate)
                item.rate = rate()
        } })
        const craftVolume = (name) => () =>
        {
            const craft = this.land && this.lands[this.land].craft
            return craft && craft.kind === name && craft.state !== 'gone' ? remapClamp(craft.mesh.position.distanceTo(this.game.player.position), 8, 48, 0.5, 0.03) : 0
        }
        follow('planeLoop', 'sounds/ride/plane.mp3', craftVolume('plane'))
        follow('heliLoop', 'sounds/ride/heli.mp3', craftVolume('heli'))
        follow('rivalLoop', 'sounds/engine/rpm2.mp3', () => this.rivalDistance ? remapClamp(this.rivalDistance, 2, 26, 0.3, 0) : 0, () => this.rivalRate || 1)
    }

    makeMesh(geometry, castShadow = true)
    {
        const mesh = new THREE.Mesh(geometry, this.biomes.material)
        mesh.castShadow = castShadow
        mesh.receiveShadow = true
        mesh.visible = false
        this.game.scene.add(mesh)
        return mesh
    }

    // Bombs, lava and ice, each with a mark on the ground where it lands
    setProjectiles()
    {
        const markGeometry = new THREE.RingGeometry(0.72, 1, 24)
        markGeometry.rotateX(- Math.PI / 2)
        const markMaterial = new THREE.MeshBasicNodeMaterial({ color: new THREE.Color('#ff2a2a').multiplyScalar(1.6), side: THREE.DoubleSide })
        this.projectiles = []
        for(const kind of [ 'bomb', 'lava', 'ice' ])
        {
            const geometry = buildMachine(kind)
            for(let i = 0; i < 10; i++)
            {
                const mark = new THREE.Mesh(markGeometry, markMaterial)
                mark.visible = false
                this.game.scene.add(mark)
                this.projectiles.push({ kind, mesh: this.makeMesh(geometry), mark, active: false, from: new THREE.Vector3(), to: new THREE.Vector3() })
            }
        }
    }

    setRocket()
    {
        this.rocket = { mesh: this.makeMesh(buildMachine('rocket')), velocity: new THREE.Vector3(), life: 0 }
    }

    setLands()
    {
        this.lands = {}
        for(const name in Arena.LANDS)
        {
            const settings = Arena.LANDS[name]
            const land = { ...settings, name, points: roads[name], length: roads[name].length * 3 }

            land.riders = settings.rivals.map(([ title, main, second ], index) =>
            ({
                title, index, color: main,
                mesh: this.makeMesh(buildRival(this.game.resources.rivalModel, main, second)),
                progress: land.length * (0.2 + index * 0.27), lane: (index - 1) * 1.6, wantedLane: (index - 1) * 1.6,
                speed: 8, y: null, velocityY: 0, stun: 0, spin: 0
            }))

            const mesh = this.makeMesh(buildMachine(settings.craft))
            const rotor = new THREE.Mesh(buildMachine(`${settings.craft}Rotor`), this.biomes.material)
            settings.craft === 'plane' ? rotor.position.set(2.5, 0, 0) : rotor.position.set(0.2, 1.5, 0)
            mesh.rotation.reorder('YZX')
            mesh.add(rotor)
            land.craft = { kind: settings.craft, mesh, rotor, state: 'gone', timer: 6, heading: 0, bank: 0, load: 0, bombTimer: 0, attack: 0 }

            // Traps that roll across the road
            land.ball = this.makeMesh(buildMachine(settings.roller))

            // Boards that start the games
            const titles = { race: 'Race 3 rivals', survive: 'Survive the bombs', demolition: 'Blow it all up' }
            this.biomes.addItems(Object.keys(titles).map((mode, index) =>
            {
                const [ x, z ] = roads[`${name}Boards`][index]
                return { type: 'sign', x, z, title: titles[mode], action: () => { this.start(mode, name) } }
            }))
            this.lands[name] = land
        }
    }

    setHud()
    {
        const element = this.game.domElement.querySelector('.js-arena')
        const get = (name) => element.querySelector(`.js-arena-${name}`)
        this.hud = { element, panel: get('panel'), title: get('title'), main: get('main'), sub: get('sub'), message: get('message'), alert: get('alert'), alertText: get('alert-text'), danger: get('danger'), flash: get('flash'), bomb: get('bomb'), count: get('count') }
        get('close').addEventListener('click', () => { this.stop() })
        this.hud.bomb.addEventListener('click', () => { this.dropBomb() })

        this.hud.set = (name, text) =>
        {
            if(this.hud[name].textContent !== text)
                this.hud[name].textContent = text
        }
        this.hud.say = (text, duration = 1.4) =>
        {
            this.hud.set('message', text)
            this.hud.message.classList.remove('is-visible', 'is-go')
            void this.hud.message.offsetWidth
            this.hud.message.classList.add('is-visible')
            this.hud.messageTime = duration
        }
        this.hud.replay = (name) =>
        {
            this.hud[name].classList.remove('is-playing')
            void this.hud[name].offsetWidth
            this.hud[name].classList.add('is-playing')
        }
    }

    setInputs()
    {
        this.game.inputs.addActions([ { name: 'bomb', categories: [ 'wandering' ], keys: [ 'Keyboard.KeyX', 'Gamepad.triangle' ] } ])
        this.game.inputs.events.on('bomb', (action) => { if(action.active) this.dropBomb() })
    }

    /**
     * Helpers
     */
    getGround(x, z)
    {
        return Math.max(this.game.terrain.getHeight(x, z), this.game.water.surfaceElevation)
    }

    // Place on the road, in metres from the start
    getRoad(land, metres, lane = 0)
    {
        const points = land.points
        const at = (value) =>
        {
            const position = safeMod(value, land.length) / 3
            const i = Math.floor(position) % points.length, k = position - Math.floor(position)
            const a = points[i], b = points[(i + 1) % points.length]
            return [ a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k ]
        }
        const [ x, z ] = at(metres), a = at(metres - 2), b = at(metres + 2)
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
        const dx = (b[0] - a[0]) / length, dz = (b[1] - a[1]) / length
        return { x: x - dz * lane, z: z + dx * lane, angle: Math.atan2(- dz, dx) }
    }

    hasRest()
    {
        // Nobody gets bombed while reading
        return this.game.reveal.step !== 2 || this.game.modals.state !== this.game.modals.constructor.CLOSED
    }

    pushPlayer(x, y, z)
    {
        const body = this.game.physicalVehicle.chassis.physical.body
        const velocity = body.linvel()
        body.setLinvel({ x: velocity.x + x, y: Math.max(velocity.y, y), z: velocity.z + z }, true)
    }

    // Warning on top of the screen, not twice the same in a row
    warn(name, text, duration = 1.8, rest = 5)
    {
        if(this.time < (this.warned[name] ?? 0) || this.hasRest() || this.mode?.state === 'countdown')
            return
        this.warned[name] = this.time + rest
        this.hud.set('alertText', text)
        this.hud.alert.classList.add('is-visible')
        this.hud.replay('alert')
        this.hud.alertTime = duration
    }

    // Something is about to hit the rider
    updateDanger(delta)
    {
        const player = this.game.player.position
        let isClose = false
        for(const item of this.projectiles)
            if(item.active && !item.isMine && Math.hypot(item.to.x - player.x, item.to.z - player.z) < item.radius + 1.5)
                isClose = true
        for(const record of this.near)
        {
            if(record.gone)
                continue
            const distance = Math.hypot(record.position.x - player.x, record.position.z - player.z)
            if(record.fuse && distance < 7)
                isClose = true
            if(record.prop.arena === 'mine' && distance < 13 && this.game.physicalVehicle.xzSpeed > 4)
            {
                const { forward } = this.game.physicalVehicle
                if((record.position.x - player.x) * forward.x + (record.position.z - player.z) * forward.z > distance * 0.8)
                    this.warn('mine', 'Mine ahead!', 1.2, 6)
            }
        }
        if(this.land)
        {
            const { ball, craft, craftName } = this.lands[this.land]
            if(ball.visible && ball.position.distanceTo(player) < 14)
                this.warn('ball', this.land === 'winter' ? 'Giant snowball!' : 'Rolling boulder!', 1.5, 8)
            if(craft.state === 'flying' && !craft.isLeaving && craft.attack <= 0)
            {
                const distance = Math.hypot(craft.mesh.position.x - player.x, craft.mesh.position.z - player.z)
                if(distance < 42 && distance > 14)
                    this.warn('craft', `${craftName} attack!`, 2, 12)
            }
        }
        this.isInDanger = isClose && !this.hasRest()
        this.hud.danger.classList.toggle('is-visible', this.isInDanger)

        if(this.hud.alertTime > 0 && (this.hud.alertTime -= delta) <= 0)
            this.hud.alert.classList.remove('is-visible')
    }

    hurt()
    {
        if(this.safe > 0)
            return
        this.safe = 1.3
        this.hud.replay('flash')
        if(this.mode?.name === 'survive' && this.mode.state === 'running')
        {
            this.mode.lives--
            this.hud.say(this.mode.lives > 0 ? 'Hit!' : 'Out!')
            if(this.mode.lives <= 0)
                this.finish(false)
        }
    }

    /**
     * Explosions
     */
    blow(position, { radius = 5, strength = 6, fire = 4, isMine = false } = {})
    {
        const sounds = this.game.world.explosiveCrates.sounds.explosions
        sounds[Math.floor(Math.random() * sounds.length)].play(position)
        this.game.world.fireballs.create(position, fire, radius, strength, Infinity)
        if(!isMine && this.game.player.position.distanceTo(position) < radius * 0.75)
            this.hurt()
    }

    // Everything that can blow up, blows up its neighbours
    onExplosion(coordinates, radius)
    {
        for(const record of this.near)
        {
            if((!record.prop.explosive && record.prop.arena !== 'mine') || record.fuse || record.gone)
                continue
            const distance = Math.hypot(record.reference.position.x - coordinates.x, record.reference.position.z - coordinates.z)
            if(distance < radius * 0.9)
                this.light(record, 0.12 + distance * 0.06)
        }
        if(this.land)
            for(const rider of this.lands[this.land].riders)
                if(rider.mesh.position.distanceTo(coordinates) < radius * 0.8)
                    this.knock(rider, 1.6)
    }

    light(record, delay = 0.35)
    {
        if(record.fuse || record.gone || this.time - (record.restored ?? - 9) < 1 || this.game.reveal.step !== 2)
            return
        record.fuse = delay
        record.time = null
        if(!this.near.includes(record))
            this.near.push(record)
        this.game.audio.groups.get('alarm').play(record.reference.position)
    }

    explodeRecord(record)
    {
        const position = record.reference.position.clone()
        record.fuse = null
        record.gone = this.time
        record.amount = 0
        this.biomes.setMatrix(record)
        if(record.object)
            this.game.objects.disable(record.object)
        this.blow(position, record.prop.explosive ? {} : { strength: 7, radius: 4 })

        if(record.prop.explosive && this.mode?.name === 'demolition' && this.mode.state === 'running')
        {
            this.mode.score++
            this.hud.say(`${this.mode.score}`)
            if(this.mode.score >= this.mode.goal)
                this.finish(true)
        }
    }

    restore(record)
    {
        record.gone = null
        record.fuse = null
        record.amount = 1
        if(record.object)
        {
            record.object.physical.body.setEnabled(true)
            this.game.objects.resetObject(record.object)
            record.restored = this.time
        }
        this.biomes.setMatrix(record, record.position)
    }

    // Lands in "duration" seconds
    launch(kind, from, x, z, { duration = 1.1, arc = 0, isMine = false, radius = 5 } = {})
    {
        const item = this.projectiles.find(item => item.kind === kind && !item.active)
        if(!item)
            return
        Object.assign(item, { active: true, time: 0, duration, arc, isMine, radius })
        item.from.copy(from)
        item.to.set(x, this.getGround(x, z), z)
        item.mesh.position.copy(from)
        item.mesh.visible = true
        item.mark.visible = !isMine
        item.mark.position.copy(item.to)
        item.mark.position.y += 0.3
        const slope = (dx, dz) => this.getGround(x + dx, z + dz)
        item.mark.quaternion.setFromUnitVectors(up, new THREE.Vector3(slope(- 1.5, 0) - slope(1.5, 0), 3, slope(0, - 1.5) - slope(0, 1.5)).normalize())
        if(!isMine)
            this.game.audio.groups.get('whistle').play(item.to)
    }

    dropBomb()
    {
        if(!this.land || this.game.player.state !== Player.STATE_DEFAULT || this.mode?.state === 'countdown')
            return
        if(this.bombs <= 0)
            return this.hud.say('No bombs')
        if(this.time - (this.lastDrop ?? - 1) < 0.25)
            return
        this.lastDrop = this.time
        if(this.mode?.name !== 'demolition')
            this.bombs--
        const back = this.game.physicalVehicle.forward.clone().setY(0).normalize().multiplyScalar(- 2.6)
        const position = this.game.player.position
        this.launch('bomb', position.clone().setY(position.y + 0.8), position.x + back.x, position.z + back.z, { duration: 0.85, arc: 1.4, isMine: true })
    }

    // Bombs all around a place, one after the other
    bombard(center)
    {
        if(this.time < (this.bombardEnd ?? 0))
            return
        this.bombardEnd = this.time + 4
        const start = Math.random() * Math.PI * 2
        for(let i = 0; i < 9; i++)
            gsap.delayedCall(0.5 + i * 0.28, () =>
            {
                const angle = start + i * 2.4
                const radius = 4.5 + (i % 3) * 2.6
                const x = center.x + Math.cos(angle) * radius, z = center.z + Math.sin(angle) * radius
                this.launch('bomb', new THREE.Vector3(x + random(- 4, 4), this.getGround(x, z) + 24, z + random(- 4, 4)), x, z, { duration: 1.2, radius: 4.5 })
            })
    }

    updateProjectiles(delta)
    {
        for(const item of this.projectiles)
        {
            if(!item.active)
                continue
            item.time += delta
            const k = Math.min(1, item.time / item.duration)
            item.mesh.position.lerpVectors(item.from, item.to, k)
            item.mesh.position.y = item.arc ? item.mesh.position.y + Math.sin(k * Math.PI) * item.arc : item.from.y + (item.to.y - item.from.y) * k * k
            item.mesh.rotation.set(item.time * 5, item.time * 3, 0)
            const trail = { lava: 'flame', ice: 'snow', bomb: 'smoke' }[item.kind]
            if(Math.random() < delta * 30)
                this.game.world.effects.emit(trail, item.mesh.position.x, item.mesh.position.y, item.mesh.position.z, random(- 0.5, 0.5), random(- 0.5, 0.5), random(- 0.5, 0.5), item.kind === 'lava' ? 1 : 0.6)
            item.mark.scale.setScalar(0.6 + k * 1.8 + Math.sin(item.time * 26) * 0.12)
            if(k === 1)
            {
                item.active = item.mesh.visible = item.mark.visible = false
                this.blow(item.to, { isMine: item.isMine, radius: item.radius, strength: item.isMine ? 5 : 6 })
            }
        }
    }

    /**
     * Traps
     */
    updateRecords(delta)
    {
        const player = this.game.player.position

        if(this.nearCenter.distanceTo(player) > 6 || this.nearCount !== this.records.length)
        {
            this.nearCenter.copy(player)
            this.nearCount = this.records.length
            this.near = this.records.filter(record => record.fuse || Math.hypot(record.position.x - player.x, record.position.z - player.z) < 55)
        }

        for(const record of this.near)
        {
            const { prop, item, position } = record
            const dx = player.x - position.x, dz = player.z - position.z, dy = player.y - position.y
            const distance = Math.hypot(dx, dz)

            // Burning fuse
            if(record.fuse)
            {
                this.biomes.setTint(record, Math.sin(this.time * 45) > 0 ? 3.5 : 1)
                if((record.fuse -= delta) <= 0)
                {
                    this.biomes.setTint(record, prop.shine ?? 1)
                    this.explodeRecord(record)
                }
                continue
            }
            if(record.gone)
            {
                if(this.time - record.gone > (prop.arena === 'bombBox' ? 9 : 22) && (distance > 14 || prop.arena === 'bombBox') && this.mode?.name !== 'demolition')
                    this.restore(record)
                continue
            }
            if(!prop.arena)
                continue

            const isLevel = dy > - 1.5 && dy < 2
            const c = Math.cos(item.rotation), s = Math.sin(item.rotation)
            const alongX = dx * c - dz * s, alongZ = dx * s + dz * c
            const isIn = prop.halfWidth ? Math.abs(alongX) < prop.radius && Math.abs(alongZ) < prop.halfWidth : distance < (prop.radius ?? 0) * item.scale

            if(prop.arena === 'mine')
            {
                this.biomes.setTint(record, 1 + Math.max(0, Math.sin(this.time * (distance < 9 ? 16 : 4))) * 1.2)
                if(isIn && isLevel)
                    this.light(record, 0.28)
            }
            else if(prop.arena === 'spikes')
            {
                // Down, shake, up
                const phase = safeMod(this.time + position.x, 3)
                const height = phase < 1.7 ? 0.06 : phase < 2 ? 0.16 + Math.sin(phase * 90) * 0.06 : phase < 2.08 ? (phase - 2) / 0.08 : phase < 2.8 ? 1 : 1 - (phase - 2.8) / 0.2
                this.biomes.setMatrix(record, position, record.reference.quaternion, item.scale, item.scale * Math.max(0.05, height))
                if(isIn && isLevel && height > 0.5 && this.time - (record.hitTime ?? - 9) > 1)
                {
                    record.hitTime = this.time
                    this.pushPlayer(random(- 2, 2), 7.5, random(- 2, 2))
                    this.game.audio.groups.get('hitMetal')?.playRandomNext(14, position)
                    this.hurt()
                }
            }
            else if(prop.arena === 'roller')
                this.updateRoller(record, distance)
            else if(prop.arena === 'cannon')
            {
                record.reload = (record.reload ?? random(0, 2)) - delta
                if(record.reload < 0 && distance < 30 && distance > 5 && !this.hasRest())
                {
                    record.reload = this.mode?.name === 'survive' ? 1.8 : 3.4
                    record.time = 0
                    const velocity = this.game.physicalVehicle.velocity.clone().divideScalar(Math.max(0.001, this.game.ticker.delta))
                    const from = new THREE.Vector3(1.7 * c, 2.7, - 1.7 * s).add(position)
                    this.launch(this.lands[this.land]?.shell ?? 'bomb', from, player.x + velocity.x * 0.9 + random(- 2, 2), player.z + velocity.z * 0.9 + random(- 2, 2), { duration: 1.25, arc: 5 })
                    this.game.audio.groups.get('rocket').play()
                }
                if(typeof record.time === 'number')
                {
                    record.time += delta
                    const k = Math.max(0, 1 - record.time / 0.4)
                    this.biomes.setMatrix(record, position, record.reference.quaternion, item.scale * (1 + k * 0.18), item.scale * (1 - k * 0.2))
                    if(k === 0)
                        record.time = null
                }
            }
            else if(prop.arena === 'bombBox' || prop.arena === 'rocketPad')
            {
                if(prop.arena === 'bombBox')
                    this.biomes.setMatrix(record, position, new THREE.Quaternion().setFromAxisAngle(up, this.time * 2))
                if(isIn && dy > - 2.2 && dy < 2.5)
                    prop.arena === 'bombBox' ? this.takeBombs(record) : this.fireRocket(record)
            }
        }
    }

    updateRoller(record, distance)
    {
        const land = this.lands[record.type === 'avalanche' ? 'winter' : 'desert']
        const roll = record.roll ??= { time: random(0, 3) }
        if(land.rollerOwner !== record)
        {
            // One ball for each land: the closest trap has it
            if(distance > 40 || (land.rollerOwner && land.rollerDistance < distance))
                return
            land.rollerOwner = record
        }
        land.rollerDistance = distance
        if(distance > 45)
        {
            land.rollerOwner = null
            land.ball.visible = false
            return
        }

        roll.time += this.game.ticker.delta
        const cycle = safeMod(roll.time, 6.4), side = Math.floor(roll.time / 6.4) % 2 ? 1 : - 1
        const k = clamp(cycle / 2.4, 0, 1)
        const across = (k * 2 - 1) * 12 * side
        const rotation = record.item.rotation
        const x = record.position.x + Math.sin(rotation) * across, z = record.position.z + Math.cos(rotation) * across
        const ball = land.ball
        ball.visible = k < 1
        ball.position.set(x, this.getGround(x, z) + 1.5 + Math.abs(Math.sin(k * Math.PI * 3)) * 0.5, z)
        ball.quaternion.setFromAxisAngle(new THREE.Vector3(Math.cos(rotation), 0, - Math.sin(rotation)), across / 1.5)

        if(ball.visible && ball.position.distanceTo(this.game.player.position) < 2.4 && this.time - (record.hitTime ?? - 9) > 1)
        {
            record.hitTime = this.time
            this.pushPlayer(Math.sin(rotation) * side * 9, 6, Math.cos(rotation) * side * 9)
            this.game.audio.groups.get(record.type === 'avalanche' ? 'snowHit' : 'hitBrick')?.playRandomNext(16, ball.position)
            this.hurt()
        }
        if(ball.visible)
            for(const rider of land.riders)
                if(ball.position.distanceTo(rider.mesh.position) < 2.2)
                    this.knock(rider, 1.4)
    }

    takeBombs(record)
    {
        record.gone = this.time
        record.amount = 0
        this.biomes.setMatrix(record)
        this.bombs = Math.min(9, this.bombs + 3)
        this.game.audio.groups.get('coin').play()
        this.hud.say('+3 bombs')
    }

    fireRocket(record)
    {
        const craft = this.lands[this.land]?.craft
        if(!craft || craft.state !== 'flying' || this.rocket.life > 0 || this.time - (record.hitTime ?? - 9) < 5)
            return
        record.hitTime = this.time
        this.rocket.life = 4
        this.rocket.mesh.visible = true
        this.rocket.mesh.position.copy(record.position).setY(record.position.y + 2)
        this.rocket.velocity.set(0, 12, 0)
        this.game.audio.groups.get('rocket').play()
        this.hud.say('Rocket away!')
    }

    updateRocket(delta)
    {
        const { mesh, velocity } = this.rocket
        if(this.rocket.life <= 0)
            return
        this.rocket.life -= delta
        const craft = this.lands[this.land]?.craft
        if(!craft || craft.state !== 'flying' || this.rocket.life <= 0)
        {
            this.rocket.life = 0
            mesh.visible = false
            return
        }
        const wanted = craft.mesh.position.clone().sub(mesh.position)
        const distance = wanted.length()
        velocity.lerp(wanted.setLength(46), Math.min(1, delta * 5))
        mesh.position.addScaledVector(velocity, delta)
        mesh.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), velocity.clone().normalize())
        const { effects } = this.game.world
        effects.emit('flame', mesh.position.x, mesh.position.y, mesh.position.z, - velocity.x * 0.1, - velocity.y * 0.1, - velocity.z * 0.1, 0.9)
        effects.emit('smoke', mesh.position.x, mesh.position.y, mesh.position.z, random(- 1, 1), 0, random(- 1, 1), 0.9)
        if(distance < 3.2)
        {
            this.rocket.life = 0
            mesh.visible = false
            craft.state = 'falling'
            craft.fall = 0
            this.blow(craft.mesh.position.clone(), { isMine: true, strength: 1, fire: 5 })
            this.game.audio.groups.get('fanfare').play()
            this.hud.say(`${this.lands[this.land].craftName} down!`, 2)
        }
    }

    /**
     * Plane and helicopter
     */
    updateCraft(land, delta)
    {
        const craft = land.craft, { mesh } = craft
        const player = this.game.player.position
        const isHard = this.mode?.name === 'survive' && this.mode.state === 'running'
        craft.rotor.rotation[craft.kind === 'plane' ? 'x' : 'y'] += delta * 26

        if(craft.state === 'gone')
        {
            mesh.visible = false
            craft.timer -= delta
            if(craft.timer > 0 && !(isHard && craft.timer < 14))
                return
            const angle = random(0, Math.PI * 2)
            mesh.position.set(player.x + Math.cos(angle) * 55, player.y + 12, player.z + Math.sin(angle) * 55)
            craft.heading = Math.atan2(Math.sin(angle), - Math.cos(angle))
            Object.assign(craft, { state: 'flying', isLeaving: false, attack: 0, load: 0 })
            mesh.visible = true
        }

        if(craft.state === 'falling')
        {
            craft.fall += delta
            this.game.world.effects.emit(Math.random() < 0.5 ? 'flame' : 'smoke', mesh.position.x, mesh.position.y, mesh.position.z, random(- 1, 1), random(0, 2), random(- 1, 1), 1.8)
            mesh.position.y -= craft.fall * 13 * delta
            mesh.position.x += Math.cos(craft.heading) * 12 * delta
            mesh.position.z -= Math.sin(craft.heading) * 12 * delta
            mesh.rotation.set(craft.fall * 7, craft.heading + craft.fall * 2, - Math.min(1, craft.fall))
            const ground = this.getGround(mesh.position.x, mesh.position.z)
            if(mesh.position.y < ground + 0.6)
            {
                this.blow(mesh.position.clone().setY(ground), { radius: 7, fire: 7 })
                craft.state = 'gone'
                craft.timer = 20
            }
            return
        }

        // Dive over the rider, fly away, come back
        const dx = player.x - mesh.position.x, dz = player.z - mesh.position.z
        const distance = Math.hypot(dx, dz)
        craft.attack -= delta
        if(!craft.isLeaving && distance < 7)
        {
            craft.isLeaving = true
            craft.attack = isHard ? 0 : 14
        }
        else if(craft.isLeaving && distance > (craft.attack > 0 ? 46 : 32))
            craft.isLeaving = false

        const wanted = Math.atan2(- dz, dx) + (craft.isLeaving ? Math.PI : craft.attack > 0 ? 1.25 : 0)
        const turn = Math.atan2(Math.sin(wanted - craft.heading), Math.cos(wanted - craft.heading))
        const step = craft.isLeaving && distance < 24 ? 0 : clamp(turn, - 1.5 * delta, 1.5 * delta)
        craft.heading += step
        craft.bank += (clamp(step / Math.max(delta, 0.001) * 0.5, - 0.8, 0.8) - craft.bank) * Math.min(1, delta * 4)
        const speed = craft.kind === 'plane' ? 24 : 18
        mesh.position.x += Math.cos(craft.heading) * speed * delta
        mesh.position.z -= Math.sin(craft.heading) * speed * delta
        const altitude = this.getGround(mesh.position.x, mesh.position.z) * 0.4 + (distance < 22 ? 7.5 : 11) + Math.sin(this.time * 1.7) * 0.4
        mesh.position.y += (altitude - mesh.position.y) * Math.min(1, delta * 1.6)
        mesh.rotation.set(- craft.bank, craft.heading, craft.kind === 'plane' ? 0 : - 0.16)

        // Bombs
        craft.bombTimer -= delta
        if(distance > 24)
            craft.load = isHard ? 4 : 2
        else if(craft.load > 0 && craft.bombTimer <= 0 && distance < 15 && (isHard || craft.attack <= 0 || craft.isLeaving) && !this.hasRest())
        {
            craft.load--
            craft.bombTimer = 0.32
            const velocity = this.game.physicalVehicle.velocity.clone().divideScalar(Math.max(0.001, this.game.ticker.delta))
            this.launch('bomb', mesh.position.clone().setY(mesh.position.y - 1), player.x + velocity.x * 0.7 + random(- 4, 4), player.z + velocity.z * 0.7 + random(- 4, 4), { duration: 1 })
        }
    }

    updateVolcano(delta)
    {
        const volcano = this.volcano ??= this.biomes.groups.flatMap(group => group.items).find(item => item.type === 'volcano')
        this.eruption = (this.eruption ?? 4) - delta
        const player = this.game.player.position
        const distance = Math.hypot(player.x - volcano.x, player.z - volcano.z)
        const { effects } = this.game.world
        if(distance < 60 && Math.random() < delta * 14)
            effects.emit('spark', volcano.x + random(- 2, 2), 10, volcano.z + random(- 2, 2), random(- 3, 3), random(6, 12), random(- 3, 3), 1.8)
        if(this.eruption < 1.4 && distance < 45)
            this.warn('volcano', 'The volcano erupts!', 1.8, 3)
        if(this.eruption > 0 || distance > 60 || this.hasRest())
            return
        effects.burst('flame', { x: volcano.x, y: 10, z: volcano.z }, 26, 7, 17, 2.4)
        effects.burst('smoke', { x: volcano.x, y: 10, z: volcano.z }, 12, 5, 10, 2.6)
        if(!effects.calm && distance < 45)
            this.game.view.roll.kick(0.8)
        this.eruption = this.mode?.name === 'survive' ? 4 : 7
        const from = new THREE.Vector3(volcano.x, 10, volcano.z)
        for(let i = 0; i < 4; i++)
        {
            const angle = random(0, Math.PI * 2), reach = random(14, 26)
            const isAimed = i === 0 && distance > 13
            this.launch('lava', from, isAimed ? player.x + random(- 5, 5) : volcano.x + Math.cos(angle) * reach, isAimed ? player.z + random(- 5, 5) : volcano.z + Math.sin(angle) * reach, { duration: random(1.5, 2.1), arc: 9 })
        }
    }

    /**
     * Rivals
     */
    knock(rider, duration)
    {
        if(rider.stun > 0)
            return
        rider.stun = duration
        rider.velocityY = 5
        rider.speed *= 0.3
    }

    updateRiders(land, delta)
    {
        const player = this.game.player.position
        const isRace = this.mode?.name === 'race' && this.mode.land === land
        const isWaiting = isRace && this.mode.state === 'countdown'
        this.rivalDistance = Infinity

        for(const rider of land.riders)
        {
            // Pace. Those ahead wait a little, those behind push
            let wanted = 11 + rider.index
            if(isRace)
                wanted = 16.5 + rider.index * 1.3 + clamp((this.mode.progress - rider.progress) * 0.14, - 6, 6)
            if(isWaiting || rider.stun > 0)
                wanted = 0
            rider.stun = Math.max(0, rider.stun - delta)
            rider.speed += (wanted - rider.speed) * Math.min(1, delta * (rider.stun > 0 ? 4 : 1.6))
            rider.progress += rider.speed * delta

            // Pick a side, keep away from the others
            if(Math.random() < delta * 0.35)
                rider.wantedLane = random(- 2.3, 2.3)
            for(const other of land.riders)
                if(other !== rider && Math.abs(other.progress - rider.progress) < 4 && Math.abs(other.lane - rider.wantedLane) < 1.2)
                    rider.wantedLane = clamp(rider.wantedLane + (rider.index > other.index ? 1.4 : - 1.4), - 2.5, 2.5)
            if(!isWaiting)
                rider.lane += clamp(rider.wantedLane - rider.lane, - 2.2 * delta, 2.2 * delta)

            const place = this.getRoad(land, rider.progress, rider.lane)
            const ahead = this.getRoad(land, rider.progress + 1, rider.lane)
            const ground = this.getGround(place.x, place.z)
            rider.y ??= ground
            rider.velocityY -= 20 * delta
            rider.y += rider.velocityY * delta
            const isDown = rider.y <= ground
            if(isDown)
            {
                rider.y = ground
                rider.velocityY = Math.max(0, rider.velocityY)

                // Jump over what is on the road
                if(rider.stun === 0 && rider.speed > 6)
                    for(const obstacle of this.jumps[land.name])
                        if(Math.hypot(obstacle.x - place.x, obstacle.z - place.z) < 6.5 && (obstacle.x - place.x) * (ahead.x - place.x) + (obstacle.z - place.z) * (ahead.z - place.z) > 0)
                            rider.velocityY = 9
            }

            const mesh = rider.mesh
            const turn = Math.atan2(Math.sin(ahead.angle - place.angle), Math.cos(ahead.angle - place.angle))
            rider.lean = (rider.lean ?? 0) + (clamp(- turn * rider.speed * 0.35, - 0.6, 0.6) - (rider.lean ?? 0)) * Math.min(1, delta * 6)
            mesh.position.set(place.x, rider.y, place.z)
            mesh.rotation.set(rider.lean + (rider.stun > 0 ? Math.sin(this.time * 18) * 0.5 : 0), place.angle + (rider.stun > 0 ? rider.stun * 9 : 0), isDown ? clamp((this.getGround(ahead.x, ahead.z) - ground) * 0.8, - 0.5, 0.5) : clamp(rider.velocityY * 0.05, - 0.4, 0.45), 'YZX')

            // Elbows out
            const distance = mesh.position.distanceTo(player)
            mesh.visible = distance < 75
            if(distance < 1.9 && this.time - (rider.hitTime ?? - 9) > 0.6)
            {
                rider.hitTime = this.time
                const away = player.clone().sub(mesh.position).setY(0).normalize()
                this.pushPlayer(away.x * 4, 1, away.z * 4)
                rider.wantedLane = clamp(rider.lane - 1.6 * Math.sign(rider.lane || 1), - 2.5, 2.5)
                if(this.game.physicalVehicle.xzSpeed > rider.speed + 4)
                    this.knock(rider, 1.2)
                this.game.audio.groups.get('hitMetal')?.playRandomNext(10, mesh.position)
            }
            if(distance < this.rivalDistance)
            {
                this.rivalDistance = distance
                this.rivalRate = clamp(0.7 + rider.speed * 0.035, 0.6, 1.8)
            }
        }
    }

    // How far the rider went along the road
    updateProgress()
    {
        const { land } = this.mode
        const player = this.game.player.position
        let best = 0, bestDistance = Infinity
        for(let i = - 7; i <= 7; i++)
        {
            const point = land.points[safeMod(this.mode.index + i, land.points.length)]
            const distance = Math.hypot(point[0] - player.x, point[1] - player.z)
            if(distance < bestDistance)
            {
                bestDistance = distance
                best = i
            }
        }
        this.mode.index += best
        this.mode.progress = this.mode.index * 3
        this.mode.isLost = bestDistance > 28
    }

    // Lost, in the water or stuck: back on the road
    updateRescue(delta)
    {
        const mode = this.mode
        const isPushing = Math.abs(this.game.player.accelerating) > 0.3
        const isStill = this.game.physicalVehicle.xzSpeed < 0.8 && isPushing
        mode.trouble = mode.isLost || isStill ? (mode.trouble ?? 0) + delta : 0
        if(mode.trouble < 1.6)
            return
        mode.trouble = 0
        const place = this.getRoad(mode.land, mode.progress)
        this.game.physicalVehicle.moveTo(new THREE.Vector3(place.x, this.getGround(place.x, place.z) + 1.2, place.z), place.angle)
    }

    /**
     * Games
     */
    start(name, landName)
    {
        if(this.mode || this.game.player.state !== Player.STATE_DEFAULT)
            return
        const land = this.lands[landName]
        const metres = roads[`${landName}Boards`][name === 'race' ? 0 : 1][2]
        const place = this.getRoad(land, metres, name === 'race' ? 2.2 : 0)

        this.mode = { name, land, state: 'countdown', countdown: 3.4, elapsed: 0, index: Math.round(metres / 3), progress: metres, start: metres, lives: 3, score: 0, goal: landName === 'desert' ? 15 : 12, rain: 2 }
        this.game.player.state = Player.STATE_LOCKED
        this.mode.hold = new THREE.Vector3(place.x, this.getGround(place.x, place.z) + 1.4, place.z)
        this.game.physicalVehicle.moveTo(this.mode.hold, place.angle)
        this.bombs = name === 'demolition' ? 9 : 3

        for(const item of this.projectiles)
            item.active = item.mesh.visible = item.mark.visible = false
        for(const record of this.records)
            if(record.gone || record.fuse)
                this.restore(record)
        if(name === 'race')
            for(const rider of land.riders)
                Object.assign(rider, { progress: metres + 3 - rider.index * 3.4, lane: rider.index % 2 ? 0.4 : - 1.9, wantedLane: rider.index % 2 ? 0.4 : - 1.9, speed: 0, stun: 0, y: null, velocityY: 0 })

        this.hud.set('title', { race: 'Race', survive: 'Survive', demolition: 'Blow it all up' }[name])
        this.hud.panel.classList.add('is-visible')
        this.hud.say({ race: `${land.laps} laps, 3 rivals`, survive: 'Stay alive for 45 seconds', demolition: `Blow up ${this.mode.goal} crates` }[name], 1.2)
    }

    updateMode(delta)
    {
        const mode = this.mode
        if(!mode)
            return
        const player = this.game.player.position

        if(mode.state === 'countdown')
        {
            const before = Math.ceil(mode.countdown)
            mode.countdown -= delta
            const now = Math.ceil(mode.countdown)
            if(player.distanceTo(mode.hold) > 3)
                this.game.physicalVehicle.moveTo(mode.hold, this.getRoad(mode.land, mode.start).angle)
            const body = this.game.physicalVehicle.chassis.physical.body, velocity = body.linvel()
            body.setLinvel({ x: 0, y: velocity.y, z: 0 }, true)
            const sounds = this.game.world.areas?.circuit?.sounds
            const ahead = (metres, side) => this.getRoad(mode.land, mode.start + metres, side)
            if(now !== before && now > 0 && now <= 3 && mode.countdown < 2.99)
            {
                this.hud.say(`${now}`, 0.9)
                this.game.world.effects.count(ahead, mode.land.name === 'winter')
                sounds?.countdown1.play()
            }
            if(mode.countdown <= 0)
            {
                mode.state = 'running'
                this.game.player.state = Player.STATE_DEFAULT
                this.hud.say('Go!')
                this.hud.message.classList.add('is-go')
                this.game.world.effects.launch(ahead, mode.land.name === 'winter')
                if(mode.name === 'race')
                    this.game.world.ghosts.begin(mode.land.name, () => mode.elapsed)
                this.game.audio.groups.get('rocket')?.play()

                // Throttle already open: a push out of the start
                if(this.game.inputs.actions.get('forward').active || this.game.inputs.nipple.active || this.game.stick.throttle > 0)
                {
                    const { forward } = this.game.physicalVehicle
                    this.pushPlayer(forward.x * 6, 0, forward.z * 6)
                }
                sounds?.countdown2.play()
            }
        }
        else if(mode.state === 'running')
        {
            mode.elapsed += delta
            if(mode.name === 'race')
            {
                this.updateProgress()
                this.updateRescue(delta)
                const done = mode.progress - mode.start
                const place = 1 + mode.land.riders.filter(rider => rider.progress > mode.progress).length
                const goal = mode.land.laps * mode.land.length
                if(mode.elapsed > 3 && mode.shown && place !== mode.shown)
                {
                    this.hud.replay('main')
                    if(place === 1)
                        this.warn('lead', 'You lead!', 1.4, 5)
                }
                mode.shown = place
                if(done > goal - mode.land.length && !mode.isLast)
                {
                    mode.isLast = true
                    this.hud.say('Last lap!', 1.6)
                }
                const road = this.getRoad(mode.land, mode.progress), { forward } = this.game.physicalVehicle
                mode.wrong = forward.x * Math.cos(road.angle) - forward.z * Math.sin(road.angle) < - 0.5 ? (mode.wrong ?? 0) + delta : 0
                if(mode.wrong > 0.8)
                    this.warn('wrong', 'Wrong way!', 1.4, 2)
                this.hud.set('main', [ '1st', '2nd', '3rd', '4th' ][place - 1])
                this.hud.set('sub', mode.isLost ? 'Back to the road!' : `Lap ${clamp(Math.floor(done / mode.land.length) + 1, 1, mode.land.laps)} / ${mode.land.laps} · ${mode.elapsed.toFixed(1)} s`)
                if(done >= goal)
                {
                    mode.place = place
                    this.finish(place === 1)
                }
            }
            else if(mode.name === 'survive')
            {
                this.hud.set('main', `${Math.max(0, 45 - mode.elapsed).toFixed(0)} s`)
                this.hud.set('sub', '❤'.repeat(Math.max(0, mode.lives)) + '♡'.repeat(3 - Math.max(0, mode.lives)))
                if((mode.rain -= delta) < 0)
                {
                    mode.rain = remapClamp(mode.elapsed, 0, 40, 1.3, 0.5)
                    const x = player.x + random(- 8, 8), z = player.z + random(- 8, 8)
                    this.launch(Math.random() < 0.5 ? mode.land.shell : 'bomb', new THREE.Vector3(x + random(- 4, 4), player.y + 20, z), x, z, { duration: 1.2 })
                }
                if(mode.elapsed > 45)
                    this.finish(true)
            }
            else
            {
                this.hud.set('main', `${mode.score} / ${mode.goal}`)
                this.hud.set('sub', `${Math.max(0, 75 - mode.elapsed).toFixed(0)} s left`)
                if(mode.elapsed > 75)
                    this.finish(false)
            }
        }
        else if((mode.countdown -= delta) < 0)
            this.stop()

        // Gone to another part of the world
        if(this.mode && this.land !== mode.land.name)
            this.stop()
    }

    finish(isWon)
    {
        const mode = this.mode
        mode.state = 'done'
        mode.countdown = 5
        const key = `${mode.land.name}-${mode.name}`
        if(mode.name === 'race')
            this.game.world.ghosts.end(true, mode.elapsed)
        const value = mode.name === 'survive' ? Math.min(45, mode.elapsed) : mode.elapsed
        const isBetter = mode.name === 'survive' ? value > (this.best[key] ?? 0) : (mode.name === 'race' || isWon) && value < (this.best[key] ?? Infinity)
        if(isBetter)
        {
            this.best[key] = Math.round(value * 10) / 10
            try { localStorage.setItem(Arena.STORAGE_KEY, JSON.stringify(this.best)) } catch(error) {}
        }
        this.hud.set('main', mode.name === 'race' ? [ 'You won!', '2nd place', '3rd place', '4th place' ][mode.place - 1] : isWon ? 'You won!' : 'Game over')
        this.hud.set('sub', `${value.toFixed(1)} s${this.best[key] ? ` · Best ${this.best[key]} s` : ''}`)
        if(isWon)
        {
            this.hud.say('You won!', 2.5)
            this.game.audio.groups.get('fanfare').play()
            this.game.world.confetti.pop(this.game.player.position.clone())
        }
        else
            this.hud.say(mode.name === 'race' ? 'Finish!' : 'Game over', 2)
    }

    stop()
    {
        if(!this.mode)
            return
        if(this.mode.state === 'countdown')
            this.game.player.state = Player.STATE_DEFAULT
        const isDemolition = this.mode.name === 'demolition'
        if(this.mode.state !== 'done')
            this.game.world.ghosts.end()
        this.mode = null
        this.bombs = Math.min(this.bombs, isDemolition ? 3 : 9)
        this.hud.panel.classList.remove('is-visible')
    }

    /**
     * Update
     */
    enter(name)
    {
        if(this.land)
        {
            const { craft, riders, ball } = this.lands[this.land]
            craft.mesh.visible = ball.visible = false
            craft.state = 'gone'
            for(const rider of riders)
                rider.mesh.visible = false
        }
        this.land = name
        if(name)
            this.lands[name].craft.timer = 7
        this.rivalDistance = 0
        this.hud.element.classList.toggle('is-visible', !!name)
    }

    update()
    {
        // Seconds, slowed down with the rest of the world
        const delta = Math.min(0.1, this.game.ticker.deltaScaled / 2)
        const player = this.game.player.position
        this.time += delta
        this.safe -= delta

        this.jumps ??= Object.fromEntries(Object.keys(this.lands).map(name => [ name, this.biomes.groups.flatMap(group => group.items).filter(item => /^(ramp|skiJump|spikes|iceSpikes|block)/.test(item.type) && (item.z > 0) === (name === 'desert')) ]))

        const biome = this.game.terrain.getBiome(player.x, player.z)
        const isPlaying = this.mode && player.x > 60
        const name = this.game.reveal.step !== 2 ? null : isPlaying ? this.mode.land.name : biome.desert > 0.5 ? 'desert' : biome.winter > 0.5 ? 'winter' : null
        if(name !== this.land)
            this.enter(name)

        this.updateMode(delta)
        this.updateRecords(delta)
        this.updateProjectiles(delta)
        this.updateDanger(delta)

        if(this.land)
        {
            const land = this.lands[this.land]
            this.updateRiders(land, delta)
            this.updateCraft(land, delta)
            this.updateRocket(delta)
            if(this.land === 'desert')
                this.updateVolcano(delta)
            this.hud.set('count', this.mode?.name === 'demolition' ? '∞' : `${this.bombs}`)
            this.hud.bomb.classList.toggle('is-empty', this.bombs === 0)
        }

        if(this.hud.messageTime > 0 && (this.hud.messageTime -= delta) <= 0)
            this.hud.message.classList.remove('is-visible')
    }
}
