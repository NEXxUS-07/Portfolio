import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Game } from '../Game.js'
import { InteractivePoints } from '../InteractivePoints.js'
import { withTint } from '../Worlds/Worlds.js'
import { clamp, remapClamp } from '../utilities/maths.js'
import points from '../../data/track.json'
import { stations } from '../../data/train.js'
import { ball, box, tube } from './Props.js'
import { buildEngine, buildRod, buildTender, buildWagon, buildWheel, CRANK, DRIVERS, HALF, ROOF, TRUCKS } from './TrainModel.js'

const STORAGE_KEY = 'ride-train'
const PITCH = 10, CARS = 9, SAFE = 2                  // Metres from one car to the next, the locomotive is the first
const BED = 0.12, RAIL = 0.3                // Heights over the ground
const BARS = 18, TIME = 60
const FAR = 190                             // Metres to the rider where nothing is drawn any more
const STEEL = '#7d7489', GOLD = '#ffc52e', CREAM = '#fff1d8', WOOD = '#8a5238'
const up = new THREE.Vector3(0, 1, 0)

/**
 * A train on a track around the whole island. Ride up a ramp, land on the roof, grab the gold and reach the safe.
 * The cars are obstacles moved by hand. Who is on the roof is moved along with them, so the bike rides there as on the ground.
 */
export class Train
{
    constructor()
    {
        this.game = Game.getInstance()
        this.head = 0                       // Front of the train, metres along the track
        this.speed = 8
        this.on = null                      // Car under the rider
        this.heist = null
        this.hitTime = this.landed = 0
        this.isShown = true
        this.matrix = new THREE.Matrix4()
        this.position = new THREE.Vector3()
        this.quaternion = new THREE.Quaternion()
        this.local = new THREE.Vector3()
        this.dummy = new THREE.Object3D()
        this.best = this.load()

        this.setTrack()
        this.setCars()
        this.setGold()
        this.setSmoke()
        this.setStations()
        this.setSounds()
        this.setPanel()
        this.head = this.stations[0].metres - 200
        this.place(true)

        // Before the physics, after the forces of the bike
        this.game.ticker.events.on('tick', () => { this.update() }, 2)
        this.game.ticker.events.on('tick', () => { this.draw() }, 10)
    }

    load()
    {
        try
        {
            const [ gold, time ] = JSON.parse(localStorage.getItem(STORAGE_KEY))
            return Number.isFinite(gold) && Number.isFinite(time) ? { gold, time } : null
        }
        catch(error) { return null }
    }

    // ---- Track

    setTrack()
    {
        const count = points.length
        const track = this.track = { x: new Float32Array(count + 1), y: new Float32Array(count + 1), z: new Float32Array(count + 1), at: new Float32Array(count + 1), count }
        for(let i = 0; i <= count; i++)
        {
            [ track.x[i], track.z[i], track.y[i] ] = points[i % count]
            track.at[i] = i ? track.at[i - 1] + Math.hypot(track.x[i] - track.x[i - 1], track.z[i] - track.z[i - 1]) : 0
        }
        track.length = track.at[count]

        const chunk = 15, supports = []
        this.chunks = []
        for(let start = 0; start < count; start += chunk)
        {
            const parts = []
            for(let i = start; i < Math.min(start + chunk, count); i++)
            {
                const a = this.getPoint(track.at[i]), b = this.getPoint(track.at[i + 1])
                const length = track.at[i + 1] - track.at[i], angle = - Math.atan2(b.z - a.z, b.x - a.x), pitch = Math.atan2(b.y - a.y, length)
                const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2, z = (a.z + b.z) / 2
                const place = (geometry) => geometry.applyMatrix4(this.matrix.compose(this.position.set(x, y, z), this.quaternion.setFromEuler(new THREE.Euler(0, angle, pitch, 'YZX')), up.clone().set(1, 1, 1)))
                const isSea = points[i][3] > 0.05 || points[(i + 1) % count][3] > 0.05
                // Planks over the water, gravel on the beach. A little longer, so no gap shows in the turns
                const wide = length + 0.22
                parts.push(place(isSea ? box(wide, 0.22, 4.4, i % 2 ? WOOD : '#80492f', [ 0, BED - 0.11, 0 ]) : box(wide, 0.3, 4.2, i % 2 ? '#a5826f' : '#9c7a69', [ 0, BED - 0.15, 0 ])))
                for(const side of [ - 1.2, 1.2 ])
                    parts.push(place(box(wide - 0.1, RAIL - BED, 0.16, STEEL, [ 0, (RAIL + BED) / 2, side ])))
                for(const along of [ - 0.33, 0, 0.33 ])
                    parts.push(place(box(0.42, 0.12, 3.5, isSea ? '#5d3626' : '#6b4030', [ along * length, BED + 0.04, 0 ])))
                if(isSea)
                {
                    if(i % 2 === 0)
                        parts.push(place([ - 1.7, 1.7 ].map(side => tube(0.2, 0.24, 2.6, 6, '#5d3626', [ 0, - 1.25, side ])).reduce((sum, geometry) => mergeGeometries([ sum, geometry ]))), place(box(0.3, 0.3, 4.9, '#6b4030', [ 0, - 0.2, 0 ])))
                    supports.push({ shape: 'cuboid', parameters: [ wide / 2, 0.15, 2.2 ], position: { x, y: y + BED - 0.15, z }, quaternion: this.quaternion.clone(), category: 'floor' })
                }
            }
            const mesh = new THREE.Mesh(withTint(mergeGeometries(parts)), this.game.world.biomes.material)
            mesh.receiveShadow = true
            mesh.geometry.computeBoundingSphere()
            this.game.scene.add(mesh)
            this.chunks.push(mesh)
        }
        // The bridges carry the bike too
        this.game.objects.add(null, { type: 'fixed', position: new THREE.Vector3(), friction: 0.5, colliders: supports })
    }

    getPoint(metres, target = {})
    {
        const { track } = this
        const m = ((metres % track.length) + track.length) % track.length
        let i = clamp(Math.floor(m / track.length * track.count), 0, track.count - 1)
        while(i > 0 && track.at[i] > m) i--
        while(i < track.count - 1 && track.at[i + 1] <= m) i++
        const t = (m - track.at[i]) / (track.at[i + 1] - track.at[i])
        target.x = track.x[i] + (track.x[i + 1] - track.x[i]) * t
        target.y = track.y[i] + (track.y[i + 1] - track.y[i]) * t
        target.z = track.z[i] + (track.z[i + 1] - track.z[i]) * t
        return target
    }

    // ---- Cars. Forward is +x, 0 is on the ground under the middle

    setCars()
    {
        const material = this.game.world.biomes.material
        const getSide = (i) => (i - SAFE) % 2 ? 1 : - 1
        this.cars = Array.from({ length: CARS }, (_, i) =>
        {
            const mesh = new THREE.Mesh(withTint(i === 0 ? buildEngine() : i === 1 ? buildTender() : buildWagon(i - SAFE, getSide(i))), material)
            mesh.castShadow = mesh.receiveShadow = true
            mesh.matrixAutoUpdate = false
            this.game.scene.add(mesh)
            const colliders = i === 1 ? [ { shape: 'cuboid', parameters: [ 5, 1.9, 1.9 ], position: { x: 0, y: 2.2, z: 0 }, category: 'object' } ] : i === 0
                ? [ { shape: 'cuboid', parameters: [ 4.6, 1.9, 1.7 ], position: { x: 0, y: 2.2, z: 0 }, category: 'object' }, { shape: 'cuboid', parameters: [ 1.5, 2, 2 ], position: { x: - 2.9, y: 2.3, z: 0 }, category: 'object' } ]
                : [ { shape: 'cuboid', parameters: [ PITCH / 2 + 0.05, (ROOF - 0.5) / 2, HALF ], position: { x: 0.2, y: 0.5 + (ROOF - 0.5) / 2, z: 0 }, category: 'floor' },
                    ...[ - 1, 1 ].map(side => ({ shape: 'cuboid', parameters: [ PITCH / 2, 0.3, 0.07 ], position: { x: 0.2, y: ROOF + 0.28, z: side * (HALF + 0.02) }, category: 'object' })),
                    i === SAFE ? { shape: 'cuboid', parameters: [ 0.75, 0.6, 0.8 ], position: { x: 3.4, y: ROOF + 0.6, z: 0 }, category: 'object' } : { shape: 'cuboid', parameters: [ 0.5, 0.33, 0.5 ], position: { x: 1.7, y: ROOF + 0.33, z: getSide(i) * 1.65 }, category: 'object' } ]
            const { physical } = this.game.objects.add(null, { type: 'fixed', position: new THREE.Vector3(0, - 50, 0), friction: 0.5, colliders })
            return { mesh, body: physical.body, now: new THREE.Matrix4(), before: new THREE.Matrix4(), yaw: 0, turn: 0, velocity: new THREE.Vector3() }
        })

        // Everything that turns is drawn at once
        this.turning = this.cars.flatMap((_, car) => (car ? TRUCKS : DRIVERS).map(([ x, radius, side ]) => ({ car, radius, position: new THREE.Vector3(x, 0.32 + radius, side * 1.2) })))
        this.wheels = new THREE.InstancedMesh(withTint(buildWheel()), material, this.turning.length)
        this.rods = new THREE.InstancedMesh(withTint(buildRod()), material, 2)
        for(const mesh of [ this.wheels, this.rods ])
        {
            mesh.frustumCulled = false
            mesh.receiveShadow = true
            this.game.scene.add(mesh)
        }
        this.turned = 0
    }

    // Puts every car on the track. "isJump" when it comes from somewhere else
    place(isJump = false)
    {
        const a = {}, b = {}
        this.cars.forEach((car, i) =>
        {
            const middle = this.head - 5 - i * PITCH
            this.getPoint(middle + 3, a)
            this.getPoint(middle - 3, b)
            const yaw = - Math.atan2(a.z - b.z, a.x - b.x), pitch = Math.atan2(a.y - b.y, 6)
            car.before.copy(car.now)
            this.quaternion.setFromEuler(new THREE.Euler(0, yaw, pitch, 'YZX'))
            car.now.compose(this.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), this.quaternion, this.dummy.scale.set(1, 1, 1))
            car.turn = isJump ? 0 : Math.atan2(Math.sin(yaw - car.yaw), Math.cos(yaw - car.yaw))
            car.yaw = yaw
            if(isJump)
                car.before.copy(car.now)
            car.velocity.set(Math.cos(yaw), Math.sin(pitch), - Math.sin(yaw)).multiplyScalar(this.speed)
            car.body.setTranslation(this.position, false)
            car.body.setRotation(this.quaternion, false)
        })
    }

    // ---- Gold

    setGold()
    {
        // Three on each roof, always on the side without the chimney. The rear one first
        this.bars = []
        for(let car = CARS - 1; car > SAFE; car--)
            for(const x of [ - 3.4, - 0.6, 2.4 ])
                this.bars.push({ car, x, z: ((car - SAFE) % 2 ? - 1 : 1) * (x === - 0.6 ? - 0.7 : 1.15), isTaken: false })
        const bar = mergeGeometries([ box(0.95, 0.34, 0.5, GOLD), box(0.75, 0.12, 0.32, '#ffe28a', [ 0, 0.2, 0 ]) ])
        this.gold = new THREE.InstancedMesh(withTint(bar, 2.1), this.game.world.biomes.material, BARS)
        this.gold.castShadow = true
        this.gold.frustumCulled = false
        this.game.scene.add(this.gold)
    }

    setSmoke()
    {
        this.puffs = Array.from({ length: 9 }, () => ({ age: 9, position: new THREE.Vector3(), size: 1 }))
        this.smoke = new THREE.InstancedMesh(withTint(ball(0.8, '#f4e6ee'), 1.1), this.game.world.biomes.material, this.puffs.length)
        this.smoke.frustumCulled = false
        this.game.scene.add(this.smoke)
        this.puffTime = 0
    }

    // ---- Ramps

    setStations()
    {
        const length = 16, height = 3.9, away = 14 * Math.PI / 180
        const slope = Math.atan2(height, length), long = Math.hypot(height, length)
        const parts = [], colliders = []
        this.stations = stations.map(({ point, name }) =>
        {
            // The high end is next to the track, turned a little to it
            const metres = this.track.at[point], end = this.getPoint(metres), ahead = this.getPoint(metres + 4)
            const yaw = - Math.atan2(ahead.z - end.z, ahead.x - end.x)
            const forward = new THREE.Vector3(Math.cos(yaw), 0, - Math.sin(yaw)), side = new THREE.Vector3(- forward.z, 0, forward.x)
            const turned = yaw + away
            const top = new THREE.Vector3(end.x, end.y, end.z).addScaledVector(side, 4.35)
            const way = new THREE.Vector3(Math.cos(turned), 0, - Math.sin(turned))
            const foot = top.clone().addScaledVector(way, - length)
            const ground = Math.max(0, this.game.terrain.getHeight(foot.x, foot.z))
            foot.y = ground - 0.12
            const matrix = new THREE.Matrix4().makeRotationY(turned).setPosition(foot)
            const pieces = [
                ...Array.from({ length: 16 }, (_, i) => box(long / 16 + 0.02, 0.22, 3.4, i % 2 ? '#e8542f' : '#f0663a', [ (i + 0.5), (i + 0.5) * height / 16 - 0.12, 0 ], [ 0, 0, slope ])),
                ...[ 4, 8, 12 ].map(x => box(0.5, 0.05, 2.2, CREAM, [ x, x * height / 16 + 0.02, 0 ], [ 0, 0, slope ])),
                ...[ - 1.72, 1.72 ].map(z => box(long, 0.16, 0.16, CREAM, [ length / 2, height / 2 + 0.03, z ], [ 0, 0, slope ])),
                ...[ 6, 11, 15.7 ].flatMap(x => [ - 1.5, 1.5 ].map(z => box(0.26, x * height / 16 + 0.6, 0.26, WOOD, [ x, x * height / 32 - 0.35, z ])).concat(box(0.18, 0.18, 3.1, WOOD, [ x, x * height / 32, 0 ])))
            ]
            parts.push(...pieces.map(piece => piece.applyMatrix4(matrix)))
            const middle = new THREE.Vector3(length / 2, height / 2 - 0.12, 0).applyMatrix4(matrix)
            colliders.push({ shape: 'cuboid', parameters: [ long / 2, 0.11, 1.7 ], position: middle, quaternion: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, turned, slope, 'YZX')), category: 'floor' })
            // Nobody rides under it
            colliders.push({ shape: 'cuboid', parameters: [ 4.5, 0.8, 1.4 ], position: new THREE.Vector3(11.3, 0.8, 0).applyMatrix4(matrix), quaternion: new THREE.Quaternion().setFromAxisAngle(up, turned), category: 'object' })

            const point_ = foot.clone().addScaledVector(way, - 9).addScaledVector(side, 1.5)
            point_.y = Math.max(0, this.game.terrain.getHeight(point_.x, point_.z)) + 1.6
            const station = { name, metres, foot, top, way, point: point_ }
            this.game.interactivePoints.create(point_, 'Call the train', InteractivePoints.ALIGN_RIGHT, InteractivePoints.STATE_CONCEALED, () => { this.call(station) })
            return station
        })
        const mesh = new THREE.Mesh(withTint(mergeGeometries(parts)), this.game.world.biomes.material)
        mesh.castShadow = mesh.receiveShadow = true
        mesh.frustumCulled = false
        this.game.scene.add(mesh)
        this.ramps = mesh
        this.game.objects.add(null, { type: 'fixed', position: new THREE.Vector3(), friction: 0.6, colliders })
    }

    // It comes around the corner, wherever it was
    call(station)
    {
        const { track } = this
        const before = (((station.metres - this.head) % track.length) + track.length) % track.length
        if(this.heist || this.on)
            return
        const rear = this.head - CARS * PITCH
        const isPassing = before > track.length - CARS * PITCH - 25
        if(before > 85 && !isPassing || rear > station.metres)
        {
            this.head = station.metres - 85
            this.place(true)
        }
        this.game.audio.groups.get('trainWhistle')?.play()
        this.say(isPassing ? 'The train is here. Go!' : 'Here it comes!', 2.4)
        this.called = 25
    }

    // ---- Sounds and words

    setSounds()
    {
        const { audio, ticker, player } = this.game
        audio.register({ group: 'trainWhistle', path: 'sounds/ride/trainWhistle.mp3', volume: 0.35, antiSpam: 1 })
        audio.register({ group: 'trainLoop', path: 'sounds/ride/train.mp3', autoplay: true, loop: true, volume: 0, onPlaying: (item) =>
        {
            const distance = this.distance
            item.volume += ((this.isShown ? remapClamp(distance, 6, 60, 0.4, 0) : 0) - item.volume) * (1 - Math.exp(- ticker.delta * 6))
            item.rate = 0.55 + this.speed * 0.055
        } })
    }

    say(text, seconds = 1.6)
    {
        const { message, element } = this.panel
        message.textContent = text
        message.classList.remove('is-visible')
        element.classList.add('is-visible')
        void message.offsetWidth
        message.classList.add('is-visible')
        this.messageTime = seconds
    }

    setPanel()
    {
        const element = document.createElement('div')
        element.className = 'arena heist'
        element.innerHTML = '<div class="panel"><div><div class="title">Train heist</div><div class="main"></div><div class="sub"></div></div></div><div class="message" role="status"></div>'
        this.game.domElement.append(element)
        const get = (name) => element.querySelector(`.${name}`)
        this.panel = { element, box: get('panel'), main: get('main'), sub: get('sub'), message: get('message') }
        this.panelTime = this.messageTime = 0
    }

    write(main, sub)
    {
        if(this.panel.main.textContent !== main)
            this.panel.main.textContent = main
        if(this.panel.sub.textContent !== sub)
            this.panel.sub.textContent = sub
    }

    // Its panel is where the mission is
    get isTalking()
    {
        return !!this.heist || this.panelTime > 0
    }

    // ---- The heist

    start()
    {
        this.heist = { time: 0, gold: 0 }
        for(const bar of this.bars)
            bar.isTaken = false
        this.panelTime = 0
        this.panel.box.classList.add('is-visible')
        this.game.audio.groups.get('trainWhistle')?.play()
        this.say('To the safe!', 2)
    }

    end(isSafe)
    {
        const { gold, time } = this.heist
        this.heist = null
        this.panelTime = 6
        this.called = 0
        const isBest = isSafe && (!this.best || gold > this.best.gold || gold === this.best.gold && time < this.best.time)
        if(isBest)
        {
            this.best = { gold, time: +time.toFixed(1) }
            try { localStorage.setItem(STORAGE_KEY, JSON.stringify([ gold, this.best.time ])) } catch(error) {}
        }
        const best = this.best ? ` · Best ${this.best.gold} in ${this.best.time.toFixed(1)} s` : ''
        this.write(isSafe ? gold === BARS ? 'All the gold!' : 'Safe open!' : time >= TIME ? 'Too slow' : 'You fell off', `${gold} of ${BARS} gold · ${time.toFixed(1)} s${best}`)
        if(isSafe)
        {
            this.game.upgrades.earn(gold * 10)
            this.say(gold === BARS ? 'All the gold!' : 'Safe open!', 2.5)
            this.game.audio.groups.get('fanfare')?.play()
            this.game.world.confetti?.pop(this.game.player.position.clone())
        }
        else
            this.say(time >= TIME ? 'Too slow' : 'You fell off', 1.6)
    }

    // ---- Every frame

    update()
    {
        const { ticker, physicalVehicle: vehicle, worlds, plane } = this.game
        const delta = Math.min(ticker.deltaScaled, 0.05)
        const { body } = vehicle.chassis.physical
        const place = this.place3 = body.translation()
        const isAway = !!worlds?.current

        // Slower where somebody waits for it, faster with a rider on the roof
        const near = isAway ? null : this.stations.find(station => Math.hypot(place.x - station.top.x, place.z - station.top.z) < 34)
        let target = this.on ? 9.5 : 8
        if(near && !this.on)
        {
            const ahead = this.wrap(near.metres - this.head)
            // The front passes quickly: whoever jumps lands at the back, with all the gold ahead
            target = ahead < - 52 && ahead > - CARS * PITCH - 4 ? 3.2 : ahead < 90 && ahead >= - 52 ? 12 : 8
        }
        // Comes by itself for somebody at a ramp, from where the fog hides it
        if(near && !this.on && !this.heist && !this.isShown && vehicle.xzSpeed < 40)
        {
            const ahead = this.wrap(near.metres - this.head), start = Math.max(this.game.fog.far.value + 45, 110)
            if(ahead > start + 10 || ahead < - CARS * PITCH - 30)
            {
                this.head = (near.metres - start + this.track.length) % this.track.length
                this.place(true)
                this.called = 25
                this.game.audio.groups.get('trainWhistle')?.play()
            }
        }
        this.called = Math.max(0, (this.called ?? 0) - delta)
        this.speed += (target - this.speed) * (1 - Math.exp(- delta * 1.6))
        this.head = (this.head + this.speed * delta) % this.track.length
        this.turned += this.speed * delta
        this.place()

        this.distance = isAway ? Infinity : this.getDistance(place)
        this.isShown = this.distance < Math.min(FAR, this.game.fog.far.value + 50)

        if(isAway || plane?.isActive || this.distance > 30)
        {
            this.on = null
            this.last = null
        }
        else
            this.carry(body, place, vehicle, delta)

        if(this.heist)
            this.play(delta)
        else if(this.panelTime > 0 && (this.panelTime -= delta) <= 0)
            this.panel.box.classList.remove('is-visible')
        if(this.messageTime > 0 && (this.messageTime -= delta) <= 0)
            this.panel.message.classList.remove('is-visible')
    }

    wrap(metres)
    {
        const { length } = this.track
        return ((metres + length / 2) % length + length) % length - length / 2
    }

    getDistance({ x, z })
    {
        let best = Infinity
        for(const { now: { elements } } of this.cars)
            best = Math.min(best, Math.hypot(elements[12] - x, elements[14] - z))
        return best
    }

    // Where the rider is on the train, and what the train does with the bike
    carry(body, place, vehicle, delta)
    {
        const { local, matrix } = this
        // Taken somewhere else since the last frame
        const isMoved = this.last && Math.hypot(place.x - this.last.x, place.y - this.last.y, place.z - this.last.z) > 4
        if(isMoved)
            this.on = null

        let car = null, best = Infinity
        for(const other of this.cars)
        {
            this.position.copy(place).applyMatrix4(matrix.copy(other.before).invert())
            const along = Math.abs(this.position.x)
            if(along < best)
            {
                best = along
                car = other
                local.copy(this.position)
            }
        }
        const index = this.cars.indexOf(car)
        const over = local.y - ROOF, wasOn = this.on
        const isOver = index >= SAFE && best < PITCH / 2 + 0.6
        this.on = isOver && (wasOn ? Math.abs(local.z) < HALF + 0.7 && over > - 0.2 && over < 7 : Math.abs(local.z) < HALF + 0.3 && over > 0.1 && over < 2.6) ? car : null
        const velocity = body.linvel()

        if(this.on)
        {
            // The same place on the car as before it moved. The speed of the bike is the one on the roof
            this.position.copy(local).applyMatrix4(car.now)
            const dx = this.position.x - place.x, dy = this.position.y - place.y, dz = this.position.z - place.z
            body.setTranslation(this.position, true)
            vehicle.position.x += dx
            vehicle.position.y += dy
            vehicle.position.z += dz
            const r = body.rotation()
            body.setRotation(this.quaternion.setFromAxisAngle(up, car.turn).multiply(this.dummy.quaternion.set(r.x, r.y, r.z, r.w)), true)

            const v = this.dummy.position.copy(velocity)
            if(!wasOn)
                v.sub(car.velocity)
            v.applyAxisAngle(up, car.turn)
            if(!wasOn)
            {
                // Never so fast that half of the train is flown over
                const ahead = v.x * Math.cos(car.yaw) - v.z * Math.sin(car.yaw), less = Math.min(0, 5 - ahead)
                v.x += Math.cos(car.yaw) * less
                v.z -= Math.sin(car.yaw) * less
                v.y = Math.min(v.y, 1)
            }
            // Landing, or caught on the railing: to the middle, and turned to where the train goes
            this.landed = wasOn ? this.landed + delta : 0
            const isCaught = Math.abs(local.z) > 1.45
            if(this.landed < 0.7 || isCaught)
            {
                const soft = Math.min(1, delta * (isCaught ? 14 : 9))
                const change = (clamp(- local.z * 3, - 4, 4) - v.x * Math.sin(car.yaw) - v.z * Math.cos(car.yaw)) * soft
                v.x += Math.sin(car.yaw) * change
                v.z += Math.cos(car.yaw) * change
            }
            if(this.landed < 0.7)
            {
                const soft = Math.min(1, delta * 9)
                const { forward } = vehicle, turn = car.yaw - Math.atan2(- forward.z, forward.x)
                const spin = body.angvel()
                body.setAngvel({ x: spin.x * (1 - soft), y: clamp(Math.atan2(Math.sin(turn), Math.cos(turn)) * 5, - 4, 4), z: spin.z * (1 - soft * 0.5) }, true)
            }
            else
                this.glide(car, v, body, vehicle, delta)
            body.setLinvel(v, true)
            if(!wasOn && !this.heist)
                this.start()
        }
        else if(wasOn && !isMoved)
            body.setLinvel(this.dummy.position.copy(velocity).add(wasOn.velocity), true)
        else if(vehicle.wheels.inContactCount === 0 && isOver && over > - 0.4 && Math.abs(local.z) < 6.5 && this.isAtRamp(place))
        {
            // In the air beside the roof, from the ramp: helped to the middle, at the speed of the train
            const v = this.dummy.position.copy(velocity)
            const { yaw } = car
            const sideways = v.x * Math.sin(yaw) + v.z * Math.cos(yaw)
            const change = clamp(- local.z / 0.4, - 8, 8) - sideways
            v.x += Math.sin(yaw) * change
            v.z += Math.cos(yaw) * change
            const ahead = v.x * Math.cos(yaw) - v.z * Math.sin(yaw), less = Math.min(0, this.speed + 5 - ahead)
            v.x += Math.cos(yaw) * less
            v.z -= Math.sin(yaw) * less
            v.y = clamp(v.y, over < 0.9 ? 1.5 : - 2, 3)
            body.setLinvel(v, true)
        }
        else if(index === 0 && best < 6.4 && best > 3 && local.x > 0 && Math.abs(local.z) < 2.6 && local.y < 3 && this.game.ticker.elapsed - this.hitTime > 1.5)
        {
            // In the way of the locomotive
            this.hitTime = this.game.ticker.elapsed
            const side = local.z < 0 ? - 1 : 1
            const v = this.dummy.position.copy(car.velocity).multiplyScalar(1.1)
            v.x += Math.sin(car.yaw) * side * 7
            v.z += Math.cos(car.yaw) * side * 7
            v.y = 5
            body.setLinvel(v, true)
            this.game.audio.groups.get('trainWhistle')?.play()
            this.game.haptics?.crash(12)
        }
        else
            this.guide(place, vehicle, body, delta)
        const after = body.translation()
        this.last = { x: after.x, y: after.y, z: after.z }
    }

    // Along the roof: left and right move the bike across it, and it looks where the train goes. The rest is timing
    glide(car, v, body, vehicle, delta)
    {
        const { forward, wheels } = vehicle, { player } = this.game, { local } = this
        const turn = car.yaw - Math.atan2(- forward.z, forward.x)
        const away = Math.atan2(Math.sin(turn), Math.cos(turn))
        if(Math.abs(away) > 1.2 || vehicle.upward.y < 0.5)
            return
        const side = - player.steering
        // Less and less towards the railing
        const room = clamp((1.8 - local.z * Math.sign(side)) / 0.8, 0, 1)
        const soft = Math.min(1, delta * (wheels.inContactCount ? 12 : 6))
        const change = (side * 6 * room - v.x * Math.sin(car.yaw) - v.z * Math.cos(car.yaw)) * soft
        v.x += Math.sin(car.yaw) * change
        v.z += Math.cos(car.yaw) * change
        const spin = body.angvel()
        body.setAngvel({ x: spin.x, y: spin.y + (clamp((away - side * room * 0.3) * 8, - 5, 5) - spin.y) * soft, z: spin.z }, true)
    }

    // Up the ramp: whoever aims at it is kept in its middle, and fast enough to reach the roof
    guide(place, vehicle, body, delta)
    {
        const { forward } = vehicle
        if(this.game.player.accelerating <= 0 || vehicle.upward.y < 0.6)
            return
        for(const { foot, way } of this.stations)
        {
            const x = place.x - foot.x, z = place.z - foot.z
            const along = x * way.x + z * way.z, across = z * way.x - x * way.z
            if(along < - 15 || along > 16.5 || Math.abs(across) > (along < 0 ? 3.4 : 1.9) || forward.x * way.x + forward.z * way.z < 0.75)
                continue
            const v = body.linvel()
            const speed = v.x * way.x + v.z * way.z, sideways = v.z * way.x - v.x * way.z
            const soft = Math.min(1, delta * 6)
            const push = (clamp(- across * 2.5, - 5, 5) - sideways) * soft
            const more = along > - 4 ? clamp(10.5 - speed, 0, 30 * delta) : 0
            body.setLinvel({ x: v.x - way.z * push + way.x * more, y: v.y, z: v.z + way.x * push + way.z * more }, true)
            const turn = Math.atan2(- way.z, way.x) - Math.atan2(- forward.z, forward.x)
            const spin = body.angvel()
            body.setAngvel({ x: spin.x, y: spin.y + (clamp(Math.atan2(Math.sin(turn), Math.cos(turn)) * 5, - 3, 3) - spin.y) * soft, z: spin.z }, true)
        }
    }

    isAtRamp(place)
    {
        return this.stations.some(({ top }) => Math.hypot(place.x - top.x, place.z - top.z) < 16)
    }

    play(delta)
    {
        const { heist, local } = this
        heist.time += delta
        if(this.on)
        {
            heist.fallen = 0
            const index = this.cars.indexOf(this.on)
            for(const bar of this.bars)
                if(!bar.isTaken && bar.car === index && Math.hypot(bar.x - local.x, bar.z - local.z) < 1.55 && local.y - ROOF < 2.6)
                {
                    bar.isTaken = true
                    heist.gold++
                    this.game.audio.groups.get('coin')?.play()
                    this.game.haptics?.crash(5)
                }
            if(index === SAFE && local.x > 0.3 && local.y - ROOF < 2.6)
                return this.end(true)
        }
        else if((heist.fallen = (heist.fallen ?? 0) + delta) > 0.6)
            return this.end(false)
        if(heist.time >= TIME)
            return this.end(false)
        this.write(`${heist.gold} / ${BARS}`, `${Math.ceil(TIME - heist.time)} s to the safe`)
    }

    draw()
    {
        const { isShown } = this
        const { view, ticker, fog } = this.game
        const far = fog.far.value + 40
        const isAway = !!this.game.worlds?.current
        const eye = view.camera.position, focus = view.focusPoint.position
        for(const mesh of this.chunks)
        {
            const { center, radius } = mesh.geometry.boundingSphere
            mesh.visible = !isAway && Math.min(Math.hypot(center.x - eye.x, center.z - eye.z), Math.hypot(center.x - focus.x, center.z - focus.z)) < far + radius
        }
        this.ramps.visible = !isAway && this.stations.some(({ top }) => Math.hypot(top.x - focus.x, top.z - focus.z) < far + 20)
        this.gold.visible = this.smoke.visible = this.wheels.visible = this.rods.visible = isShown
        for(const car of this.cars)
        {
            car.mesh.visible = isShown
            if(isShown)
            {
                car.mesh.matrix.copy(car.now)
                car.mesh.matrixWorldNeedsUpdate = true
            }
        }
        if(!isShown)
            return

        const { dummy, matrix } = this
        dummy.scale.setScalar(1)
        this.turning.forEach(({ car, radius, position }, i) =>
        {
            dummy.position.copy(position)
            dummy.rotation.set(0, 0, - this.turned / radius)
            dummy.scale.setScalar(radius)
            dummy.updateMatrix()
            this.wheels.setMatrixAt(i, matrix.multiplyMatrices(this.cars[car].now, dummy.matrix))
        })
        this.wheels.instanceMatrix.needsUpdate = true
        const angle = - this.turned / DRIVERS[0][1]
        for(const [ i, side ] of [ - 1, 1 ].entries())
        {
            dummy.position.set(DRIVERS[2][0] - Math.cos(angle) * CRANK, 0.32 + DRIVERS[0][1] - Math.sin(angle) * CRANK, side * 1.42)
            dummy.rotation.set(0, 0, 0)
            dummy.scale.setScalar(1)
            dummy.updateMatrix()
            this.rods.setMatrixAt(i, matrix.multiplyMatrices(this.cars[0].now, dummy.matrix))
        }
        this.rods.instanceMatrix.needsUpdate = true

        this.bars.forEach((bar, i) =>
        {
            dummy.position.set(bar.x, ROOF + 0.75 + Math.sin(ticker.elapsedScaled * 3 + i) * 0.12, bar.z).applyMatrix4(this.cars[bar.car].now)
            dummy.quaternion.setFromAxisAngle(up, ticker.elapsedScaled * 2 + i)
            dummy.scale.setScalar(bar.isTaken ? 0 : 1)
            dummy.updateMatrix()
            this.gold.setMatrixAt(i, dummy.matrix)
        })
        this.gold.instanceMatrix.needsUpdate = true

        const delta = Math.min(ticker.deltaScaled, 0.05)
        this.puffTime -= delta * this.speed
        if(this.puffTime < 0)
        {
            this.puffTime = 2.6
            const puff = this.puffs.reduce((old, other) => other.age > old.age ? other : old)
            puff.age = 0
            puff.size = 0.8 + Math.random() * 0.5
            puff.position.set(4.05, 5.3, 0).applyMatrix4(this.cars[0].now)
        }
        this.puffs.forEach((puff, i) =>
        {
            puff.age += delta
            const t = puff.age / 2.2
            dummy.position.copy(puff.position).setY(puff.position.y + puff.age * 1.7)
            dummy.quaternion.identity()
            dummy.scale.setScalar(t < 1 ? puff.size * Math.min(1, t * 5) * (0.5 + t) * (1 - t ** 4) : 0)
            dummy.updateMatrix()
            this.smoke.setMatrixAt(i, dummy.matrix)
        })
        this.smoke.instanceMatrix.needsUpdate = true
        dummy.scale.setScalar(1)
    }
}
