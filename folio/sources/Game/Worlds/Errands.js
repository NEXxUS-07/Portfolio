import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { ball, box, part, tube } from '../World/Props.js'
import { OtherCar } from '../World/OtherCar.js'
import { loadCars, RADIUS, SIZE } from '../World/Cars.js'
import { person } from './people.js'
import { SAMPLES, TUNNELS } from './Tunnels.js'
import { withTint, Worlds } from './Worlds.js'
import { clamp, lerp } from '../utilities/maths.js'
import data from '../../data/safari.json'

const KHAKI = '#b9a06a', GREEN = '#4d5a32', CAP = '#5a6a3a', WOOD = '#7b4e33', RED = '#d8402a', WHITE = '#f4ece0', ORANGE = '#ff7a2c'
const NEAR = 9, STILL = 1.2, WAIT = 1.6          // How close, how slow, and how long until it starts by itself
const ESCAPE = 48, LOST = 75                      // Seconds in the mine, and metres behind the convoy
const PACE = 2.9                                  // Metres a second that the time for a mission is made from

/**
 * What has to be done on the way through the reserve, in this order. "seconds" at a place that is reached in time.
 * The gate is the only one that nobody gets around
 */
const JOBS = [
    { name: 'gate', title: 'Enter the reserve', action: 'Show permit', doing: 'Checking permit', seconds: 1.8, done: 'Welcome to the reserve. Drive slowly near the animals!' },
    { name: 'tyre', title: 'Help Arun with a flat tyre', action: 'Change tyre', doing: 'Changing tyre', seconds: 5.5, isTimed: true, late: 'Another ranger helped Arun', done: 'Arun gives you a can of fuel', gift: (trail, run) => { run.cans++; trail.showCans() } },
    { name: 'photo', title: 'Photograph the elephants', action: 'Take the photo', doing: 'Hold still', seconds: 2, isTimed: true, late: 'The elephants have moved on', done: 'What a picture! One more tow for you', gift: (trail, run) => { run.tows++ } },
    { name: 'patrol', title: 'Find the missing patrol', action: 'Repair the car', doing: 'Repairing', seconds: 7, isTimed: true, late: 'The flare went out. The patrol was not found', done: 'Maya fixes your car and hands you medicine for the elders', gift: (trail) => { trail.damage = 0 } },
    { name: 'convoy', needs: 'patrol', title: 'Stay with the convoy', metres: 5080, late: 'You lost the convoy', done: 'Maya and Kavi thank you: full tank!', gift: (trail) => { trail.fuel = 1 } },
    { name: 'mine', title: 'Get to the old mine', inside: 'Escape the mine!', metres: TUNNELS.mine.to, late: 'Stones fell on your car', done: 'Out of the mine!', gift: (trail, run) => { run.kits++ } },
    { name: 'crystals', title: 'Scan the crystals', action: 'Scan', doing: 'Scanning', seconds: 2.4, places: SAMPLES, metres: SAMPLES.at(- 1), late: 'A crystal was not scanned', done: 'All three samples! 150 coins', gift: (trail) => { trail.game.upgrades.earn(150) } },
    { name: 'medicine', needs: 'patrol', title: 'Medicine for the elders', isTimed: true, late: 'The medicine came too late' }
]

export class Errands
{
    constructor(land)
    {
        this.land = land
        this.game = land.game
        this.run = null
        this.open = 0
        this.sites = Object.fromEntries(data.sites.map(site =>
        {
            const group = new THREE.Group()
            group.position.set(site.x, site.y, site.z)
            group.rotation.y = site.turn
            land.group.add(group)
            // Beside the trail, looks at it
            const place = new THREE.Group(), middle = land.at(site.x, site.y, site.z)
            group.add(place)
            return [ site.name, { ...site, group, place, middle, matrix: new THREE.Matrix4().makeRotationY(site.turn).setPosition(site.x, site.y, site.z) } ]
        }))
        this.setGate()
        this.setTyre()
        this.setPhoto()
        this.setPatrol()
        this.setPanel()
        this.game.inputs.events.on('interact', (action) => { action.active && this.press() })
    }

    // Ahead, up and beside the trail on the side of the place
    toWorld(site, ahead, up, side)
    {
        const point = new THREE.Vector3(ahead, up, side * site.side).applyMatrix4(site.matrix)
        return this.land.at(point.x, point.y, point.z)
    }

    add(site, pieces, [ ahead, side ] = [ 0, 0 ], turn = 0)
    {
        const mesh = new THREE.Mesh(withTint(mergeGeometries(pieces)), this.land.material)
        mesh.position.set(ahead, site.ground, side * site.side)
        mesh.rotation.y = turn
        mesh.castShadow = mesh.receiveShadow = true
        site.group.add(mesh)
        return mesh
    }

    sign(site, width, height, draw, at, turn = 0)
    {
        const canvas = document.createElement('canvas')
        canvas.width = 512
        canvas.height = Math.round(512 * height / width)
        const c = canvas.getContext('2d')
        const paint = () => { c.fillStyle = '#3a2418'; c.fillRect(0, 0, canvas.width, canvas.height); c.strokeStyle = '#8a5f3e'; c.lineWidth = 12; c.strokeRect(6, 6, canvas.width - 12, canvas.height - 12); c.fillStyle = '#f6ead2'; c.textAlign = 'center'; c.textBaseline = 'middle'; draw(c, canvas.width, canvas.height) }
        paint()
        const map = new THREE.CanvasTexture(canvas)
        map.colorSpace = THREE.SRGBColorSpace
        document.fonts?.load?.('700 32px "Amatic SC"').then(() => { paint(); map.needsUpdate = true })
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), Worlds.boardMaterial(map, 0.95))
        mesh.position.set(...at)
        mesh.rotation.y = turn
        site.group.add(mesh)
    }

    // The house of the rangers with a barrier over the trail
    setGate()
    {
        const site = this.sites.gate, s = site.side, blocks = []
        for(let i = 0; i < 30; i++)
            blocks.push(part(new THREE.IcosahedronGeometry(0.27, 0), [ '#8d8070', '#a5988a', '#766a5e' ][i % 3], [ (i % 10) * 0.47 - 2.1, 0.2 + Math.floor(i / 10) * 0.36, - 1.72 ], [ i, i * 2, 0 ], [ 1.05, 0.8, 0.45 ]))
        this.add(site, [
            box(4.6, 1.05, 3.3, '#8d8070', [ 0, 0.5, 0 ]), ...blocks, box(4.3, 1.9, 3, '#d9bd8c', [ 0, 1.9, 0 ]),
            // Windows, door and the frames of wood
            ...[ - 1.1, 1.1 ].flatMap(x => [ box(1.5, 1, 0.08, '#2c3a40', [ x, 2.1, - 1.52 ]), box(1.7, 0.1, 0.16, WOOD, [ x, 2.65, - 1.54 ]), box(1.7, 0.1, 0.24, WOOD, [ x, 1.56, - 1.56 ]), box(0.07, 1, 0.12, WOOD, [ x, 2.1, - 1.54 ]) ]), box(0.08, 1.9, 0.95, WOOD, [ - 2.18, 1.3, 0 ]),
            ...[ - 1, 1 ].flatMap(x => [ - 1, 1 ].map(z => box(0.18, 2.9, 0.18, WOOD, [ x * 2.22, 1.6, z * 1.57 ]))), ...[ - 1, 1 ].map(x => box(0.14, 2.7, 0.14, WOOD, [ x * 2.3, 1.4, - 2.9 ])),
            // A green roof over the porch
            box(5.6, 0.12, 3.6, '#4c7a4e', [ 0, 3.35, - 1.55 ], [ - 0.3, 0, 0 ]), box(5.6, 0.12, 2.4, '#437046', [ 0, 3.4, 1.2 ], [ 0.42, 0, 0 ]), ...Array.from({ length: 10 }, (_, i) => box(0.07, 0.07, 3.6, '#5f9160', [ - 2.6 + i * 0.58, 3.43, - 1.55 ], [ - 0.3, 0, 0 ])), box(5.7, 0.16, 0.24, '#3b603e', [ 0, 3.88, 0.12 ]),
            box(0.24, 0.42, 0.24, '#ffd27a', [ 2.3, 2.5, - 2.9 ]), box(0.32, 0.06, 0.32, '#2f2620', [ 2.3, 2.74, - 2.9 ])
        ], [ 1.5, 8.6 ], s < 0 ? Math.PI : 0)
        this.sign(site, 1.7, 0.9, (c, w, h) => { c.font = '700 120px "Amatic SC", sans-serif'; c.fillText('Ranger', w / 2, h * 0.32); c.fillText('checkpoint', w / 2, h * 0.7) }, [ - 1.05, site.ground + 1.35, s * 5.55 ], s > 0 ? Math.PI : 0)
        // Name of the reserve on the other side
        this.add(site, [ - 1.4, 1.4 ].flatMap(z => [ tube(0.1, 0.13, 3.4, 7, WOOD, [ 0, 1.6, z ]), ball(0.13, '#a9744a', [ 0, 3.35, z ]) ]).concat([ box(0.12, 1.6, 2.9, '#5d3a22', [ 0, 2.3, 0 ]), ...[ - 1.5, 0, 1.4 ].map((z, i) => part(new THREE.IcosahedronGeometry(0.5 + i * 0.08, 1), '#a08c7a', [ 0.2, 0, z ], [ i, i, 0 ], [ 1, 0.7, 1 ])) ]), [ 5, - 6.4 ])
        this.sign(site, 2.7, 1.42, (c, w, h) => { c.font = '700 124px "Amatic SC", sans-serif'; c.fillText('NEXXUS', w / 2, h * 0.32); c.fillText('Reserve', w / 2, h * 0.72) }, [ 4.92, site.ground + 2.3, - s * 6.4 ], - Math.PI / 2)

        // The post with the lamp, and the arm that goes up
        this.add(site, [ box(0.7, 1.15, 0.6, '#6d6a66', [ 0, 0.5, 0 ]), box(0.76, 0.12, 0.66, '#4a4845', [ 0, 1.1, 0 ]), box(0.3, 0.16, 0.3, ORANGE, [ 0, 1.24, 0 ]) ], [ 4, 4.5 ])
        this.add(site, [ tube(0.08, 0.1, 1.1, 6, '#4a4845', [ 0, 0.5, 0 ]), box(0.3, 0.08, 0.3, '#4a4845', [ 0, 1.02, 0 ]) ], [ 4, - 4.6 ])
        this.arm = this.add(site, [ ...Array.from({ length: 10 }, (_, i) => box(0.12, 0.17, 0.92, i % 2 ? WHITE : RED, [ 0, 0, - s * (0.45 + i * 0.92) ])), box(0.3, 0.34, 0.6, '#4a4845', [ 0, 0, s * 0.45 ]) ], [ 3.6, 4.5 ])
        this.arm.position.y = site.ground + 0.98
        const middle = this.toWorld(site, 3.6, 0.9, 0), turn = site.turn
        this.bar = this.game.objects.add(null, { type: 'fixed', position: middle, rotation: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn), friction: 0.3, colliders: [ { shape: 'cuboid', parameters: [ 0.12, 0.6, 5 ], category: 'object' } ] })
        const ranger = person({ uniform: [ KHAKI, GREEN ], hat: [ 'brim', '#5b5a34' ], skin: '#5f3521', hands: [ [ 0.34, 1.02, 0.1 ], [ 0.36, 1.05, - 0.16 ] ] })
        this.ranger = this.add(site, [ ...ranger, box(0.04, 0.34, 0.26, '#8a5a35', [ 0.42, 1.12, - 0.03 ], [ 0, 0, - 0.5 ]), box(0.03, 0.29, 0.21, '#fbf6ea', [ 0.4, 1.14, - 0.03 ], [ 0, 0, - 0.5 ]) ], [ 1, 4.3 ], s * Math.PI / 2 + 0.5)
    }

    // A car of the garage that stands here. Loaded when somebody comes
    park(site, name, tint, [ ahead, side ], turn, flat = - 1)
    {
        loadCars(name).then(() =>
        {
            const car = new OtherCar(name, tint), { group } = car
            group.removeFromParent()
            site.group.add(group)
            group.visible = true
            car.body.position.y = - 0.92 / SIZE - RADIUS
            group.rotation.set(flat < 0 ? 0 : flat % 2 ? - 0.03 : 0.03, turn, flat < 0 ? 0 : 0.02)
            group.position.set(ahead, site.ground + 0.92 + RADIUS * SIZE, side * site.side)
            // The one without a tyre is on the jack
            if(flat >= 0)
                car.wheels[flat].holder.visible = false
            site.car = car
        }).catch(() => {})
        this.land.collide([ (() => { const p = new THREE.Vector3(ahead, 0.9, side * site.side).applyMatrix4(site.matrix); return [ p.x, p.y, p.z, 5, 1.8, 2.2, site.turn + turn ] })() ])
    }

    // Arun and a pickup without a wheel
    setTyre()
    {
        const site = this.sites.tyre
        const wheel = (x, y, z, turn) => [ part(new THREE.TorusGeometry(0.4, 0.17, 9, 20), '#241f1d', [ x, y, z ], turn), part(new THREE.CylinderGeometry(0.27, 0.27, 0.2, 12), '#5a5550', [ x, y, z ], [ turn[0] + Math.PI / 2, turn[1], turn[2] ]), ...[ 0, 1, 2, 3, 4 ].map(i => part(new THREE.CylinderGeometry(0.035, 0.035, 0.24, 6), '#8d8780', [ x + Math.cos(i * 1.257) * 0.14, y, z + Math.sin(i * 1.257) * 0.14 ])) ]
        this.add(site, [
            ...wheel(1.1, 0.16, - 1.2, [ Math.PI / 2, 0, 0 ]),
            // Open box with tools, the jack
            box(0.9, 0.3, 0.5, '#2f2b28', [ - 0.5, 0.17, - 1.5 ]), box(0.92, 0.05, 0.06, ORANGE, [ - 0.5, 0.33, - 1.74 ]), ...[ 0, 1, 2 ].map(i => tube(0.025, 0.025, 0.6, 5, i % 2 ? '#c9c4bb' : RED, [ - 0.6 + i * 0.12, 0.36, - 1.5 ], [ 0, i * 0.3, Math.PI / 2 ])), box(0.36, 0.1, 0.36, RED, [ 0.3, 0.06, - 0.1 ]), box(0.12, 0.5, 0.12, '#8d8780', [ 0.3, 0.3, - 0.1 ])
        ], [ - 1.5, 7.4 ])
        this.arun = this.add(site, [ ...person({ uniform: [ KHAKI, '#6b5a3c' ], hat: [ 'cap', '#cdb27a' ], skin: '#7a4a2f', beard: '#1e1512', down: 0.45, lean: 0.24, hands: [ [ 0.62, 0.62, 0.12 ], [ 0.6, 0.66, - 0.12 ] ] }), tube(0.022, 0.022, 0.6, 5, '#c9c4bb', [ 0.72, 0.63, 0 ], [ Math.PI / 2, 0, 0 ]) ], [ - 1.5, 6.5 ], - site.side * Math.PI / 2 - 0.5)
        this.park(site, 's79', '#ff7418', [ 0.4, 8.7 ], 0, site.side > 0 ? 3 : 2)
    }

    // A lookout above the water hole, two guests with a camera
    setPhoto()
    {
        const site = this.sites.photo
        this.add(site, [
            ...[ - 1, 1 ].flatMap(x => [ - 1, 1 ].map(z => tube(0.11, 0.15, 4.6, 7, WOOD, [ x * 1.7, 2.1, z * 1.3 ]))), box(3.9, 0.14, 3.1, '#9a6a45', [ 0, 1.55, 0 ]), ...[ - 1, 1 ].flatMap(z => [ box(3.7, 0.08, 0.08, WOOD, [ 0, 2.45, z * 1.35 ]), box(3.7, 0.06, 0.06, WOOD, [ 0, 2.05, z * 1.35 ]) ]),
            part(new THREE.ConeGeometry(3.1, 1.6, 4), '#cfae6c', [ 0, 5, 0 ], [ 0, Math.PI / 4, 0 ], [ 1, 1, 0.86 ]), part(new THREE.ConeGeometry(3.3, 0.5, 4), '#b8965a', [ 0, 4.35, 0 ], [ 0, Math.PI / 4, 0 ], [ 1, 1, 0.86 ]), ...Array.from({ length: 5 }, (_, i) => box(0.75, 0.07, 0.2, '#9a6a45', [ - 2.05 - i * 0.2, 1.4 - i * 0.3, 0 ]))
        ], [ 0, 7.6 ])
        const guest = (look, x, z, turn) => { const mesh = this.add(site, person(look), [ x, z ], turn); mesh.position.y += 1.62; return mesh }
        const away = - site.side * Math.PI / 2
        guest({ uniform: [ '#e8dfcc', '#8a7350' ], hat: [ 'brim', '#d9c79a' ], skin: '#c58a62', paint: false, isWoman: true, hands: [ [ 0.3, 1.42, 0.08 ], [ 0.3, 1.42, - 0.08 ] ] }, - 0.6, 8.2, away)
        guest({ uniform: [ '#7f9a8a', '#5a5550' ], hat: [ 'cap', ORANGE ], skin: '#8a5a3a', paint: false, hands: [ [ 0.5, 1.3, 0.3 ], [ 0.16, 0.95, - 0.26 ] ] }, 0.7, 8.1, away - 0.3)
    }

    // Maya, a blue car, and a red flare that can be seen from far away
    setPatrol()
    {
        const site = this.sites.patrol
        this.maya = this.add(site, [ ...person({ uniform: [ GREEN, '#5d6b3c' ], hat: [ 'cap', CAP ], skin: '#a86f4a', isWoman: true, paint: false, hands: [ [ 0.3, 1.9, 0.22 ], [ 0.14, 0.9, - 0.28 ] ] }), box(0.2, 0.42, 0.34, '#8a8a4a', [ - 0.24, 1.22, 0 ]), box(0.08, 0.16, 0.26, '#77773f', [ - 0.37, 1.15, 0 ]), tube(0.03, 0.03, 0.36, 6, RED, [ 0.36, 2.06, 0.22 ], [ 0, 0, - 0.2 ]) ], [ - 3.2, 6.2 ], site.side * 0.9)
        this.add(site, [ box(0.8, 0.34, 0.5, '#b8432e', [ 0, 0.18, 0 ]), box(0.1, 0.02, 0.32, WHITE, [ 0, 0.36, 0 ]), box(0.32, 0.02, 0.1, WHITE, [ 0, 0.361, 0 ]), box(0.5, 0.4, 0.36, '#4d5a32', [ - 0.8, 0.2, 0.1 ]) ], [ - 3.7, 7.4 ])
        this.park(site, 'runner', '#2f62b8', [ 0.6, 8.4 ], site.side * 0.35)
        this.land.addLight([ [ new THREE.IcosahedronGeometry(0.13, 1).translate(0, 0, 0), [ 9, 1.1, 0.5 ] ] ], this.flare = new THREE.Group())
        this.flare.position.set(- 2.95, site.ground + 2.3, site.side * 6.4)
        site.group.add(this.flare)
        this.light = this.toWorld(site, - 2.95, site.ground + 2.3, 6.4)
    }

    setPanel()
    {
        const { game } = this, find = (name) => game.domElement.querySelector(`.js-trail [data-quest="${name}"]`)
        this.panel = Object.fromEntries([ 'box', 'step', 'title', 'far', 'left', 'aim', 'act', 'key', 'word', 'bar' ].map(name => [ name, find(name) ]))
        this.panel.act.addEventListener('pointerdown', (event) => { event.preventDefault(); event.stopPropagation(); this.press() })
        this.panel.act.addEventListener('touchstart', (event) => { event.stopPropagation() }, { passive: true })
    }

    /**
     * Missions
     */
    begin(run)
    {
        this.run = run
        this.isOpen = run.mode === 'race' || run.from > this.sites.gate.metres || (run.at ?? 0) > this.sites.gate.metres
        const from = Math.max(run.from, run.at ?? 0)
        run.jobs = JOBS.map((job, i) => ({ ...job, metres: this.sites[job.name]?.metres ?? job.metres ?? data.length - 6, number: i + 1, state: 'open' })).filter(job => job.metres > from + 20 && job.metres <= run.to && !(job.name === 'gate' && this.isOpen) && !(job.name === 'convoy' && from > this.sites.patrol.metres))
        this.sites.tyre.car?.wheels.forEach(({ holder }, i) => { holder.visible = i !== this.flat })
        this.job = null
        this.next()
    }

    next()
    {
        const { run } = this, { trail } = this.game.world
        // Without the patrol there is no convoy, and nobody has the medicine
        for(const job of run.jobs)
            if(job.needs && run.jobs.find(({ name }) => name === job.needs)?.state === 'missed')
                job.state = 'missed'
        this.job = run.jobs.find(({ state }) => state === 'open') ?? null
        if(this.job?.places)
            Object.assign(this.job, { index: 0, metres: this.job.places[0] })
        this.job?.name === 'convoy' && this.setOff()
        this.done = this.stood = 0
        this.isBusy = false
        if(this.job?.isTimed)
            this.job.left = this.job.all = (this.job.metres - Math.max(trail.metres, run.from)) / PACE + 25
    }

    end(isDone)
    {
        const { job, run } = this, { world, audio, haptics } = this.game
        // One sample after the other
        if(isDone && job.places && ++job.index < job.places.length)
        {
            job.metres = job.places[job.index]
            this.done = this.stood = 0
            this.isBusy = false
            this.flash()
            world.trail.warn(`Sample ${job.index}/${job.places.length}`, 'good')
            return
        }
        job.state = isDone ? 'done' : 'missed'
        world.trail.warn(isDone ? job.done : job.late, isDone ? 'good' : 'gust')
        if(isDone)
        {
            job.gift?.(world.trail, run)
            audio.groups.get('fanfare')?.play()
            haptics?.play('win')
            if(job.name === 'photo' || job.places)
                this.flash()
            else if(job.name === 'tyre' && this.sites.tyre.car)
                this.sites.tyre.car.wheels.forEach(({ holder }) => { holder.visible = true })
            else if(job.name === 'gate')
                this.isOpen = true
        }
        this.next()
    }

    flash()
    {
        const light = document.createElement('div')
        light.className = 'quest-flash'
        this.game.domElement.append(light)
        setTimeout(() => { light.remove() }, 700)
    }

    press()
    {
        if(this.isThere && !this.isBusy)
        {
            this.isBusy = true
            this.game.audio.groups.get('click')?.play()
        }
    }

    /**
     * Maya and Kavi drive ahead through the sand
     */
    setOff()
    {
        const { patrol } = this.sites
        this.convoy ??= [ 'runner', 'ridge' ].map((name, i) => ({ name: [ 'Maya', 'Kavi' ][i], car: null, look: [ name, i ? '#e8dfcc' : '#2f62b8' ], tag: this.getTag([ 'Maya', 'Kavi' ][i]) }))
        this.convoy.forEach((item, i) => Object.assign(item, { metres: patrol.metres + 4 + i * 11, speed: 0, side: i ? 0 : patrol.side * 5 }))
        for(const item of this.convoy)
            item.car ? 0 : loadCars(item.look[0]).then(() => { item.car ??= new OtherCar(...item.look) }).catch(() => {})
        this.isDriving = true
        this.behind = 0
        if(patrol.car)
            patrol.car.group.visible = false
        this.maya.visible = false
    }

    driveConvoy(delta, isFollowed)
    {
        const { trail, effects } = this.game.world, up = new THREE.Vector3(), { camera } = this.game.view
        for(const item of this.convoy)
        {
            const gap = item.metres - trail.metres, kind = data.parts.find(([ , from, to ]) => item.metres >= from && item.metres <= to)?.[0]
            const slow = { 'Deep sand': 0.62, 'Steep climb': 0.7, 'Rock steps': 0.45, 'Rock garden': 0.5, 'Side slope': 0.75 }[kind] ?? 1
            // They look into the mirror, but not for long
            const goal = !isFollowed ? 6 : gap < 13 ? 5.6 : gap > 48 ? 1.6 : 4.1
            item.speed += (goal * slow - item.speed) * Math.min(1, delta * 1.2)
            item.metres = Math.min(data.length - 80, item.metres + item.speed * delta)
            item.side += clamp(Math.sin(item.metres * 0.05 + item.speed) - item.side, - delta * 1.6, delta * 1.6)
            const isSeen = !!item.car && gap < 120 && gap > - 40
            item.car?.setVisible(isSeen, gap < 45)
            item.tag.visible = isSeen && gap < 80
            if(!isSeen)
                continue
            const place = trail.getPlace(item.metres, item.side), ahead = trail.getPlace(item.metres + 2.4, item.side), pose = item.pose ??= new THREE.Object3D()
            pose.position.set(place.x, place.y, place.z)
            pose.rotation.set(0, place.angle, Math.atan2(ahead.y - place.y, 2.4), 'YZX')
            item.car.update(Math.max(0.001, delta), up.set(0, 1.45, 0).applyQuaternion(pose.quaternion).add(pose.position), pose.quaternion, camera.position.distanceTo(pose.position))
            item.tag.position.set(place.x, place.y + 4.1, place.z)
            item.tag.lookAt(camera.position)
            if(Math.random() < 0.5)
                effects.emit('dust', place.x - Math.cos(place.angle) * 2.2, place.y + 0.3, place.z + Math.sin(place.angle) * 2.2, Math.random() - 0.5, 0.8 + Math.random(), Math.random() - 0.5, 2)
        }
        if(!isFollowed && this.convoy.every(({ car }) => !car?.group.visible) && Math.abs(this.convoy[0].metres - trail.metres) > 119)
            this.isDriving = false
    }

    // A name that turns to the camera
    getTag(name)
    {
        const canvas = document.createElement('canvas'), c = canvas.getContext('2d')
        canvas.width = 256
        canvas.height = 80
        c.fillStyle = '#1b1512'
        c.beginPath()
        c.roundRect(2, 2, 252, 76, 20)
        c.fill()
        c.fillStyle = '#ff8a2c'
        c.beginPath()
        c.arc(42, 40, 11, 0, 7)
        c.fill()
        c.fillStyle = '#ffffff'
        c.font = '900 42px "Nunito", sans-serif'
        c.textAlign = 'center'
        c.textBaseline = 'middle'
        c.fillText(name, 148, 43)
        const map = new THREE.CanvasTexture(canvas)
        map.colorSpace = THREE.SRGBColorSpace
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.5), new THREE.MeshBasicNodeMaterial({ map, transparent: true, depthWrite: false }))
        mesh.visible = false
        this.game.scene.add(mesh)
        return mesh
    }

    // The old wood gives way behind the car
    shake(job, delta)
    {
        const { trail, effects } = this.game.world, { haptics, view } = this.game
        job.left ??= ESCAPE
        job.left -= delta
        if(Math.random() < 0.45)
        {
            const { x, y, z } = trail.getPlace(clamp(trail.metres - 5 + Math.random() * 22, TUNNELS.mine.from, job.metres), (Math.random() - 0.5) * 11)
            effects.emit(Math.random() < 0.5 ? 'earth' : 'dust', x, y + 7, z, Math.random() - 0.5, - 3, Math.random() - 0.5, 2.6)
        }
        this.boom = (this.boom ?? 0) - delta
        if(this.boom < 0)
        {
            this.boom = lerp(0.8, 3.4, clamp(job.left / ESCAPE, 0, 1))
            view.chase.kick.value += 0.22
            haptics?.play('land', 0.5)
        }
    }

    // For the card at the end
    getResult(run)
    {
        const all = run?.jobs ?? []
        return all.length ? `${all.filter(({ state }) => state === 'done').length}/${all.length}` : null
    }

    // At the caves
    deliver()
    {
        const { job } = this
        if(job?.name === 'medicine')
            job.state = 'done'
    }

    update(delta)
    {
        const { game, panel, sites } = this, { trail, effects } = game.world, { ticker, player, physicalVehicle: vehicle, view: { place: eye } } = game
        const run = trail.run?.map === 'safari' && [ 'countdown', 'running', 'done' ].includes(trail.run.state) ? trail.run : null
        if(run && run !== this.run)
            this.begin(run)
        else if(!run && this.run)
        {
            this.run = this.job = null
            this.isOpen = this.maya.visible = true
            if(sites.patrol.car)
                sites.patrol.car.group.visible = true
        }

        // Without a run the way is free for everybody
        const goal = !run || this.isOpen ? 1 : 0
        this.open = clamp(this.open + (goal > this.open ? delta : - delta) * 0.7, 0, 1)
        const ease = this.open * this.open * (3 - 2 * this.open)
        this.arm.rotation.x = sites.gate.side * ease * 1.35
        const isShut = this.open < 0.45
        if(isShut !== this.isShut)
        {
            this.isShut = isShut
            this.bar.physical?.body.setEnabled(isShut)
        }

        for(const site of Object.values(sites))
            site.group.visible = site.middle.distanceToSquared(eye) < 28900
        const time = ticker.elapsed
        this.ranger.rotation.z = Math.sin(time * 1.3) * 0.01
        this.arun.rotation.z = - Math.abs(Math.sin(time * 2.4)) * 0.06
        this.maya.rotation.x = Math.sin(time * 3) * 0.05
        const patrol = run?.jobs.find(({ name }) => name === 'patrol'), isLit = !patrol || patrol.state === 'open'
        this.flare.visible = isLit
        this.flare.scale.setScalar(1 + Math.sin(time * 31) * 0.25)
        this.puff = (this.puff ?? 0) + delta
        if(isLit && this.puff > 0.09 && this.light.distanceToSquared(eye) < 40000)
        {
            this.puff = 0
            effects.emit('flare', this.light.x, this.light.y + 0.2, this.light.z, 0.9 + Math.random() * 0.6, 3.4 + Math.random(), 0.3 + Math.random() * 0.5, 1)
        }

        if(this.isDriving)
            this.driveConvoy(delta, this.job?.name === 'convoy' && !!run)
        const { job } = this, isShown = !!job && run?.state === 'running'
        if(isShown !== this.wasShown)
        {
            this.wasShown = isShown
            panel.box.hidden = panel.aim.hidden = !isShown
        }
        this.isThere = false
        if(isShown)
        {
            const ahead = job.metres - trail.metres
            this.isThere = !!job.action && Math.abs(ahead) < NEAR && trail.aside < 9 && vehicle.xzSpeed < STILL
            if(job.isTimed)
                job.left -= delta
            if(this.isThere)
            {
                this.stood += delta
                if(this.stood > WAIT)
                    this.isBusy = true
                if(this.isBusy)
                    this.done += delta / job.seconds
            }
            else
            {
                this.stood = 0
                this.isBusy = false
                this.done = Math.max(0, this.done - delta * 0.5)
            }
            this.showJob(job, ahead)
            if(this.done >= 1)
                this.end(true)
            else if(job.name === 'convoy')
            {
                this.behind = this.convoy[0].metres - trail.metres > LOST ? this.behind + delta : 0
                if(ahead < 0 || this.behind > 8)
                    this.end(ahead < 0)
            }
            else if(job.name === 'mine')
            {
                if(ahead < 0)
                    this.end(true)
                else if(trail.metres > TUNNELS.mine.from)
                {
                    this.shake(job, delta)
                    if(job.left <= 0)
                    {
                        trail.hurt(0.35)
                        this.end(false)
                    }
                }
            }
            else if(job.isTimed && job.left <= 0 || job.action && job.name !== 'gate' && ahead < (job.places ? - 22 : - 45))
                this.end(false)
        }
        if(this.isThere !== this.wasThere)
        {
            this.wasThere = this.isThere
            panel.act.classList.toggle('is-visible', this.isThere)
        }
    }

    getAim(job)
    {
        const { items, samples } = this.land.tunnels, { mine } = items
        if(job.name === 'convoy')
            return this.convoy[0].pose?.position ?? this.sites.patrol.middle
        if(job.name === 'mine')
            return this.game.world.trail.metres > TUNNELS.mine.from - 5 ? mine.points.at(- 1) : mine.points[0]
        return job.places ? samples[job.index] : this.sites[job.name]?.middle ?? this.land.cave.position
    }

    showJob(job, ahead)
    {
        const { panel, game } = this, { physicalVehicle: { forward }, player } = game
        // Where it is, on the compass above
        const aim = this.getAim(job)
        const turn = Math.atan2(aim.z - player.position.z, aim.x - player.position.x) - Math.atan2(forward.z, forward.x), way = Math.atan2(Math.sin(turn), Math.cos(turn)) / (Math.PI * 2)
        panel.aim.style.transform = `translateX(${(clamp(way * 8, - 1.75, 1.75) * 26 - 4).toFixed(1)}px)`
        if(this.isThere)
            panel.bar.style.transform = `scaleX(${clamp(this.done, 0, 1).toFixed(3)})`
        this.tick = (this.tick ?? 0) - game.ticker.delta
        if(this.tick > 0)
            return
        this.tick = 0.15
        const write = (name, text) => { if(panel[name].textContent !== text) panel[name].textContent = text }
        const jobs = this.run.jobs
        write('step', `Mission ${jobs.findIndex(({ name }) => name === job.name) + 1}/${jobs.length}`)
        const isInside = job.inside && this.game.world.trail.metres > TUNNELS.mine.from
        write('title', isInside ? job.inside : job.places ? `${job.title} ${job.index}/${job.places.length}` : job.title)
        if(job.name === 'convoy')
            ahead = this.convoy[0].metres - this.game.world.trail.metres
        else if(job.inside && !isInside)
            ahead -= TUNNELS.mine.to - TUNNELS.mine.from
        panel.far.classList.toggle('is-low', job.name === 'convoy' && ahead > LOST - 20)
        write('far', Math.abs(ahead) < 1000 ? `${Math.max(0, Math.round(Math.abs(ahead)))} m` : `${(ahead / 1000).toFixed(1)} km`)
        const left = Math.max(0, Math.ceil(job.left ?? 0))
        write('left', job.isTimed || isInside ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : '')
        panel.left.classList.toggle('is-low', job.isTimed ? job.left < 45 : isInside && left < 15)
        if(this.isThere)
            write('word', this.isBusy ? `${job.doing} ${Math.round(clamp(this.done, 0, 1) * 100)}%` : job.action)
        panel.act.classList.toggle('is-busy', this.isBusy)
    }
}
