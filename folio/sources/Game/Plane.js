import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { attribute, vec3 } from 'three/tsl'
import { Game } from './Game.js'
import { MeshDefaultMaterial } from './Materials/MeshDefaultMaterial.js'
import { box, part, tube } from './World/Props.js'
import { RUNWAY } from './World/Airfield.js'
import { Rider } from './World/Rider.js'
import { LIGHTHOUSE } from './World/lighthousePlace.js'
import { InteractivePoints } from './InteractivePoints.js'
import { clamp, lerp } from './utilities/maths.js'

const wrap = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle))
const smooth = (t) => t * t * (3 - 2 * t)
const RED = '#ff5436', CREAM = '#fff0d8', DARK = '#3a3350', YELLOW = '#ffc53d', WOOD = '#a5663c'

// Once around the island: x, height, z
const ROUTE = [ [ 46, 30, 60 ], [ 22, 26, 46 ], [ 6, 25, 22 ], [ - 22, 30, 4 ], [ - 40, 34, - 40 ], [ 8, 30, - 62 ], [ 62, 30, - 52 ], [ 112, 32, - 66 ], [ 164, 31, - 88 ], [ 226, 34, - 100 ], [ 262, 36, - 48 ], [ 246, 32, 18 ], [ 262, 32, 74 ], [ 220, 34, 128 ], [ 166, 30, 132 ], [ 130, 28, 92 ], [ 118, 26, 46 ], [ 82, 28, 34 ] ]

// Name, respawn, what it is
const PLACES = [
    [ 'Start', 'landing', 'Where the ride begins' ],
    [ 'Projects', 'projects', 'SkinFair AI, NEXXSNAP and security tools' ],
    [ 'Lab', 'lab', 'Skills and certificates' ],
    [ 'Career', 'career', 'Education and internships, 2017 to 2027' ],
    [ 'Contact', 'social', 'Resume, GitHub, LinkedIn and email' ],
    [ 'Circuit', 'circuit', 'Three laps against the clock' ],
    [ 'Bowling', 'bowling', 'Knock the pins down with the bike' ],
    [ 'Bomb Drop', 'timeMachine', 'Bombs away' ],
    [ 'NEXX Peak', 'peak', 'Four stages of mud, rock and snow', [ 212, - 124 ] ],
    [ 'Fire canyon', 'desert', 'Races, traps and a volcano', [ 190, 52 ] ],
    [ 'Oasis', 'oasis', 'The quiet side of the canyon' ],
    [ 'Amazon', 'amazon', '3.29 kilometres of jungle around the island', [ 330, 190 ] ],
    [ 'Safari', 'safari', 'Seven kilometres of Africa around everything', [ 540, - 165 ] ],
    [ 'Red Rock', 'redrock', 'Nine kilometres of slickrock at the edge of the map', [ 790, 74 ] ],
    [ 'Lighthouse', 'lighthouse', 'The NEXXUS light in the middle of the island', [ LIGHTHOUSE.x, LIGHTHOUSE.z ] ]
]
// Names on the whole map, with some room between them
const WHOLE = { landing: [ 46, 74 ], projects: [ 44, 14 ], circuit: [ - 60, 4 ], timeMachine: [ - 34, - 84 ], peak: [ 212, - 124 ], desert: [ 176, 88 ], oasis: [ 166, 138 ], airfield: [ 226, - 10 ], lighthouse: [ 160, 35 ], amazon: [ 330, 200 ], safari: [ 500, - 230 ], redrock: [ 780, 90 ] }
const WHEELS = 1.3           // From the ground to the middle of the plane

/**
 * A small plane to see the island from above. It knows a way around, and anyone can take the controls.
 * From up here everything is far away: the ground is one large mesh, without grass.
 */
export class Plane
{
    constructor()
    {
        this.game = Game.getInstance()
        this.element = this.game.domElement.querySelector('.js-plane')
        this.isActive = false
        this.isWhole = false
        this.progress = 0       // Camera, from the bike (0) to the plane (1)
        this.whole = 0          // Camera, from the plane (0) to high above the island (1)
        this.position = new THREE.Vector3()
        this.velocity = new THREE.Vector3(1, 0, 0)
        this.yaw = this.pitch = this.roll = this.cameraYaw = 0
        this.steer = { x: 0, y: 0 }
        this.drag = null
        this.free = 0           // Seconds before the plane finds its way again
        this.dummy = new THREE.Object3D()
        this.target = new THREE.Vector3()
        this.point = new THREE.Vector3()
        this.curve = new THREE.CatmullRomCurve3(ROUTE.map(point => new THREE.Vector3(...point)), true, 'centripetal')
        this.length = this.curve.getLength()
        this.marks = this.curve.getSpacedPoints(120)
        this.places = PLACES.map(([ title, name, text, middle ]) => ({ title, name, text, position: middle ? { x: middle[0], z: middle[1] } : this.game.respawns.getByName(name).position }))

        this.setModel()
        this.setTrails()
        this.setClouds()
        this.setGround()
        this.setHud()
        this.setInputs()
        this.phase = 'air'
        this.power = 1
        this.side = this.speed = 0
        this.show(false)
        const { interactivePoints, inputs } = this.game
        interactivePoints.create(
            new THREE.Vector3(RUNWAY.park + 0.4, 2.2, RUNWAY.z + 2.6), 'Fly', InteractivePoints.ALIGN_RIGHT, InteractivePoints.STATE_CONCEALED,
            () => { this.start() },
            () => { inputs.interactiveButtons.addItems([ 'interact' ]) },
            () => { inputs.interactiveButtons.removeItems([ 'interact' ]) },
            () => { inputs.interactiveButtons.removeItems([ 'interact' ]) }
        )
        this.game.objects.add(null, { type: 'fixed', position: new THREE.Vector3(RUNWAY.park, 1, RUNWAY.z), friction: 0.5, colliders: [ { shape: 'cuboid', parameters: [ 2, 1, 0.7 ], category: 'object' } ] })
        this.game.ticker.events.on('tick', () => { this.update() }, 6)
    }

    setModel()
    {
        const body = (points, colour) => part(new THREE.LatheGeometry(points.map(([ r, x ]) => new THREE.Vector2(r, x)), 14), colour, [ 0, 0, 0 ], [ 0, 0, - Math.PI / 2 ])
        const wing = (span, chord, thick, colour, position, rotation = [ 0, 0, 0 ]) => part(new THREE.CapsuleGeometry(chord / 2, span, 4, 12), colour, position, [ Math.PI / 2 + rotation[0], rotation[1], rotation[2] ], [ 1, 1, thick / chord ])
        const parts = [
            // Round nose, thin tail
            body([ [ 0.02, - 2.5 ], [ 0.16, - 2.3 ], [ 0.4, - 1.1 ], [ 0.56, 0 ], [ 0.6, 0.7 ], [ 0.6, 0.95 ] ], RED),
            body([ [ 0.61, 0.94 ], [ 0.66, 1.02 ], [ 0.66, 1.5 ], [ 0.52, 1.72 ], [ 0, 1.76 ] ], CREAM),
            body([ [ 0.545, - 0.36 ], [ 0.575, - 0.35 ], [ 0.6, - 0.12 ], [ 0.57, - 0.11 ] ], CREAM),
            // Two wings and their posts
            wing(4.7, 1.15, 0.15, RED, [ 0.45, 1.12, 0 ]), wing(3.9, 1.05, 0.14, RED, [ 0.25, - 0.36, 0 ]),
            ...[ - 1, 1 ].flatMap(side => [
                box(1.16, 0.165, 0.34, CREAM, [ 0.45, 1.12, side * 1.9 ]), box(1.06, 0.155, 0.3, CREAM, [ 0.25, - 0.36, side * 1.6 ]),
                ...[ 0.08, 0.62 ].map(x => tube(0.035, 0.035, 1.5, 6, WOOD, [ x, 0.38, side * 1.72 ], [ 0, 0, - 0.08 ])),
                ...[ 0.2, 0.7 ].map(x => tube(0.03, 0.03, 0.72, 6, WOOD, [ x, 0.78, side * 0.32 ], [ side * 0.25, 0, 0 ])),
                // Wheels
                tube(0.34, 0.34, 0.2, 14, DARK, [ 0.62, - 0.96, side * 0.72 ], [ Math.PI / 2, 0, 0 ]), tube(0.17, 0.17, 0.24, 10, YELLOW, [ 0.62, - 0.96, side * 0.72 ], [ Math.PI / 2, 0, 0 ]),
                part(new THREE.CapsuleGeometry(0.3, 0.3, 3, 10), RED, [ 0.56, - 0.82, side * 0.72 ], [ 0, 0, Math.PI / 2 ], [ 1, 1, 0.45 ]),
                tube(0.05, 0.05, 0.6, 6, DARK, [ 0.5, - 0.62, side * 0.6 ], [ side * - 0.3, 0, 0 ])
            ]),
            // Tail and its small wheel
            tube(0.13, 0.13, 0.1, 10, DARK, [ - 2.1, - 0.52, 0 ], [ Math.PI / 2, 0, 0 ]), tube(0.03, 0.03, 0.4, 5, DARK, [ - 2.08, - 0.32, 0 ], [ 0, 0, 0.2 ]),
            wing(1.5, 0.66, 0.1, RED, [ - 2.12, 0.1, 0 ]),
            part(new THREE.CapsuleGeometry(0.36, 0.42, 4, 10), RED, [ - 2.18, 0.5, 0 ], [ 0, 0, 0.35 ], [ 1, 1, 0.16 ]),
            part(new THREE.CapsuleGeometry(0.2, 0.24, 4, 10), CREAM, [ - 2.24, 0.56, 0 ], [ 0, 0, 0.35 ], [ 1, 1, 0.34 ]),
            // Seat, small window and the pilot, in the colours of the bike
            part(new THREE.TorusGeometry(0.36, 0.07, 6, 14), WOOD, [ - 0.5, 0.5, 0 ], [ Math.PI / 2, 0, 0.1 ], [ 1.15, 1, 1 ]),
            part(new THREE.CapsuleGeometry(0.2, 0.5, 4, 10), RED, [ - 1.12, 0.5, 0 ], [ 0, 0, Math.PI / 2 - 0.22 ], [ 1, 1, 0.8 ]),
            part(new THREE.SphereGeometry(0.3, 10, 6, 0, Math.PI * 2, 0, 1.4), '#8fd8ff', [ - 0.02, 0.5, 0 ], [ 0, 0, 0.5 ], [ 0.55, 1.1, 1.1 ]),
            ...[ 0, 1, 2, 3, 4, 5 ].map(i => tube(0.05, 0.05, 0.14, 6, DARK, [ 1.28, Math.sin(i * 1.047) * 0.67, Math.cos(i * 1.047) * 0.67 ], [ i * 1.047, 0, 0 ]))
        ]
        const material = this.material = new MeshDefaultMaterial({ colorNode: attribute('color', 'vec3'), hasWater: false, hasLightBounce: false })
        this.group = new THREE.Group()
        this.group.rotation.order = 'YZX'
        const add = (geometry, parent) =>
        {
            const mesh = new THREE.Mesh(geometry, material)
            mesh.frustumCulled = false
            mesh.castShadow = true
            parent.add(mesh)
            return mesh
        }
        add(mergeGeometries(parts), this.group)
        this.setPilot()
        this.propeller = add(mergeGeometries([
            part(new THREE.SphereGeometry(0.19, 10, 8), YELLOW, [ 1.8, 0, 0 ], [ 0, 0, 0 ], [ 1.4, 1, 1 ]),
            ...[ 0, 1, 2 ].map(i => part(new THREE.CapsuleGeometry(0.1, 0.78, 3, 8).translate(0, 0.55, 0), WOOD, [ 1.84, 0, 0 ], [ i * 2.0944, 0, 0 ], [ 0.35, 1, 1 ]))
        ]), this.group)
        this.game.scene.add(this.group)
    }

    // The rider of the bike, in the same clothes, with both hands on the stick
    setPilot()
    {
        this.pilot = new THREE.Group()
        this.group.add(this.pilot)
        const rider = this.game.world.visualVehicle?.model?.userData.rider
        if(!rider)
            return
        this.pilotRider = new Rider(rider.mesh.geometry, rider.mesh.material, { position: new THREE.Vector3(), angle: 0 }, true)
        this.pilotRider.mesh.castShadow = true
        this.pilot.add(this.pilotRider.group)
        this.pilotRider.group.position.set(- 0.1, - 0.57, 0)
        this.pilotRider.group.scale.setScalar(1)

        // Scarf in the wind
        const scarf = this.scarf = new THREE.Group()
        scarf.position.set(- 0.62, 0.72, 0)
        this.pilot.add(scarf)
        this.scarfParts = [ 0, 1, 2 ].map(i =>
        {
            const mesh = new THREE.Mesh(box(0.3, 0.05, 0.17 - i * 0.02, i % 2 ? CREAM : RED, [ - 0.14, 0, 0 ]), this.material)
            mesh.frustumCulled = false
            mesh.position.x = i ? - 0.27 : 0
            return mesh
        })
        scarf.add(this.scarfParts[0])
        this.scarfParts[0].add(this.scarfParts[1])
        this.scarfParts[1].add(this.scarfParts[2])
    }

    updatePilot(delta)
    {
        this.pilotRider?.updatePilot(delta, { roll: this.roll, pitch: this.pitch })
        this.scarfParts?.forEach((mesh, i) => { mesh.rotation.set(0, Math.sin(this.time * 9 - i * 1.3) * 0.2, Math.sin(this.time * 7 - i) * 0.12) })
    }

    // White lines behind the wings, stronger in turns
    setTrails()
    {
        const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide })
        material.colorNode = vec3(1.4)
        material.opacityNode = attribute('fade', 'float')
        const size = this.trailSize = 36
        this.trails = [ - 1, 1 ].map(side =>
        {
            const geometry = new THREE.BufferGeometry()
            geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(size * 6), 3).setUsage(THREE.DynamicDrawUsage))
            geometry.setAttribute('fade', new THREE.BufferAttribute(new Float32Array(size * 2), 1).setUsage(THREE.DynamicDrawUsage))
            geometry.setIndex(Array.from({ length: size - 1 }, (_, i) => [ i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2 ]).flat())
            const mesh = new THREE.Mesh(geometry, material)
            mesh.frustumCulled = false
            this.game.scene.add(mesh)
            return { side, mesh, points: [] }
        })
    }

    setClouds()
    {
        const puff = (r, x, y, z) => part(new THREE.IcosahedronGeometry(r, 2), '#ffffff', [ x, y, z ], [ x, y, z ], [ 1, 0.8, 1 ])
        const geometry = mergeGeometries([ puff(3, 0, 0.6, 0), puff(2.3, 3, 0, 0.6), puff(2.1, - 3.1, - 0.1, - 0.4), puff(1.5, 5.3, - 0.5, 0), puff(1.4, - 5.2, - 0.6, 0.3), puff(1.9, 0.8, - 0.2, 2) ])
        const material = new MeshDefaultMaterial({ colorNode: vec3(1), hasWater: false, hasLightBounce: false })
        const count = this.game.quality.level === 1 ? 12 : 20
        this.clouds = new THREE.InstancedMesh(geometry, material, count)
        this.clouds.frustumCulled = false
        const { dummy } = this
        for(let i = 0; i < count; i++)
        {
            // Beside the way, some below and some above
            const u = i / count
            const at = this.curve.getPointAt(u), way = this.curve.getTangentAt(u)
            const side = (i % 2 ? 1 : - 1) * (17 + (i * 7 % 5) * 5)
            dummy.position.set(at.x - way.z * side, at.y + [ - 5, 7, 2, 11 ][i % 4], at.z + way.x * side)
            dummy.rotation.set(0, i * 1.7, 0)
            dummy.scale.setScalar(0.65 + (i * 3 % 4) * 0.18)
            dummy.updateMatrix()
            this.clouds.setMatrixAt(i, dummy.matrix)
        }
        dummy.rotation.set(0, 0, 0)
        dummy.scale.setScalar(1)
        this.game.scene.add(this.clouds)
    }

    // The ground around the bike is only 60 metres wide. This is the whole island, and the sea up to the horizon
    setGround()
    {
        const { terrain, quality, world } = this.game
        const cells = quality.level === 1 ? 150 : 230
        const geometry = new THREE.PlaneGeometry(2, 2, cells, cells)
        geometry.rotateX(- Math.PI / 2)
        geometry.deleteAttribute('normal')
        const half = terrain.size / 2
        const place = (t) => Math.abs(t) <= 0.94 ? t / 0.94 * half : Math.sign(t) * (half + (Math.abs(t) - 0.94) / 0.06 * 1200)
        const { position, uv: uvs } = geometry.attributes
        for(let i = 0; i < position.count; i++)
        {
            position.setXYZ(i, place(position.getX(i)), 0, place(position.getZ(i)))
            uvs.setXY(i, 0.5, 0.5)      // The edges go down in the small one
        }
        this.ground = new THREE.Mesh(geometry, world.floor.mesh.material)
        this.ground.position.set(terrain.center.x, 0, terrain.center.z)
        this.ground.receiveShadow = true
        this.ground.frustumCulled = false
        this.game.scene.add(this.ground)
    }

    setHud()
    {
        const find = (name) => this.element.querySelector(`.js-plane-${name}`)
        this.hud = { title: find('title'), text: find('text'), land: find('land'), whole: find('whole'), close: find('close'), hint: find('hint'), strip: find('strip'), labels: find('labels') }
        this.hud.close.addEventListener('click', () => { this.close() })
        this.hud.whole.addEventListener('click', () => { this.toggleWhole() })
        this.hud.strip.addEventListener('click', () => { this.approach() })
        find('switch').addEventListener('click', () => { this.leave() })
        find('again').addEventListener('click', () => { this.takeOff() })
        this.hud.land.addEventListener('click', () => { if(this.near) this.ride(this.near) })
        for(const button of this.game.domElement.querySelectorAll('[data-plane]'))
        {
            button.addEventListener('click', () => { button.blur(); this.start() })
            button.addEventListener('keydown', (event) => { if(button.closest('.minimap')) event.preventDefault() })
        }
        // Names above the island, each one is a place to land
        this.labels = Object.entries(WHOLE).map(([ name, [ x, z ] ]) =>
        {
            const place = this.places.find(item => item.name === name) ?? { name, title: 'Airfield' }
            const element = document.createElement('button')
            element.textContent = place.title
            element.addEventListener('click', () => { name === 'airfield' ? this.approach() : this.ride(place) })
            this.hud.labels.append(element)
            return { x, z, element }
        })
    }

    setInputs()
    {
        const { inputs } = this.game
        const categories = [ 'flying' ]
        inputs.addActions([
            { name: 'plane', categories: [ 'wandering' ], keys: [ 'Keyboard.KeyL' ] },
            { name: 'planeUp', categories, keys: [ 'Keyboard.ArrowUp', 'Keyboard.KeyW', 'Gamepad.up' ] },
            { name: 'planeDown', categories, keys: [ 'Keyboard.ArrowDown', 'Keyboard.KeyS', 'Gamepad.down' ] },
            { name: 'planeLeft', categories, keys: [ 'Keyboard.ArrowLeft', 'Keyboard.KeyA', 'Gamepad.left' ] },
            { name: 'planeRight', categories, keys: [ 'Keyboard.ArrowRight', 'Keyboard.KeyD', 'Gamepad.right' ] },
            { name: 'planeFast', categories, keys: [ 'Keyboard.ShiftLeft', 'Keyboard.ShiftRight', 'Gamepad.r2' ] },
            { name: 'planeWhole', categories, keys: [ 'Keyboard.KeyM', 'Gamepad.triangle' ] },
            { name: 'planeStrip', categories, keys: [ 'Keyboard.KeyF', 'Gamepad.square' ] },
            { name: 'planeLand', categories, keys: [ 'Keyboard.Enter', 'Gamepad.cross' ] },
            { name: 'planeClose', categories, keys: [ 'Keyboard.Escape', 'Keyboard.KeyL', 'Gamepad.circle' ] }
        ])
        const on = (name, callback) => { inputs.events.on(name, (action) => { if(action.active) this.game.ticker.wait(1, callback) }) }
        on('plane', () => { this.start() })
        on('planeWhole', () => { this.toggleWhole() })
        on('planeStrip', () => { this.approach() })
        on('planeLand', () => { if(this.phase === 'parked') this.leave(); else if(this.near && !this.isWhole && this.phase === 'air') this.ride(this.near) })
        on('planeClose', () => { this.isWhole ? this.toggleWhole() : this.phase === 'parked' ? this.leave() : this.close() })
        this.game.menu.events.on('open', () => { this.close() })

        // One finger or the mouse, anywhere
        const { element } = this
        element.addEventListener('pointerdown', (event) =>
        {
            if(!this.isActive || this.isWhole || ![ 'air', 'approach' ].includes(this.phase) || event.target.closest('button'))
                return
            this.drag = { id: event.pointerId, x: event.clientX, y: event.clientY, dx: 0, dy: 0 }
            element.setPointerCapture(event.pointerId)
        })
        element.addEventListener('pointermove', (event) =>
        {
            if(this.drag?.id !== event.pointerId)
                return
            this.drag.dx = clamp((event.clientX - this.drag.x) / 70, - 1, 1)
            this.drag.dy = clamp((this.drag.y - event.clientY) / 70, - 1, 1)
        })
        for(const name of [ 'pointerup', 'pointercancel' ])
            element.addEventListener(name, (event) => { if(this.drag?.id === event.pointerId) this.drag = null })
    }

    start()
    {
        const { reveal, view, world, notifications, menu, studio, inputs, stick, player, physicalVehicle: vehicle, tour } = this.game
        if(this.isActive || this.isLanding || tour.isActive || reveal.step < 2 || this.game.worlds.current || this.game.worlds.isMoving)
            return
        menu.close()
        if(view.chase.isRacing || world.arena?.mode)
            return notifications.show('<div class="top"><div class="title">Finish the game first</div></div><div class="bottom"><div class="description">The plane waits for you</div></div>', '', 2.5, null, 'plane')
        studio.close()
        if(view.chase.isDrone)
            view.chase.toggleDrone()

        inputs.filters.clear()
        inputs.filters.add('flying')
        stick.release()
        stick.setHeld(null, false)
        for(const action of inputs.actions.values())
            if(action.active && action.categories.includes('wandering'))
            {
                action.active = false
                action.value = 0
                action.activeKeys.clear()
                inputs.events.trigger(action.name, [ action ])
            }
        for(const item of this.game.interactivePoints.items)
            item.group.visible = false

        this.sound ??= this.game.audio.register({ path: 'sounds/ride/plane.mp3', autoplay: true, loop: true, volume: 0, onPlaying: (item) =>
        {
            item.volume = this.progress * (this.isActive ? 0.16 : 0.1) * Math.min(1, this.power * 1.2) * (1 - this.whole * 0.6)
            item.rate = 0.6 + this.power * 0.45 + this.speed * 0.008 - this.pitch * 0.2
        } })

        // It comes from behind the bike and climbs
        const { x, z } = vehicle.forward
        const isAtField = Math.hypot(player.position.x - RUNWAY.park, player.position.z - RUNWAY.z) < 32
        this.yaw = this.cameraYaw = Math.atan2(- z, x)
        this.position.set(player.position.x - x * 12, player.position.y + 9, player.position.z - z * 12)
        this.pitch = 0.3
        this.roll = 0
        this.speed = 15
        this.power = 1
        this.side = 0
        this.whole = 0
        this.isWhole = false
        this.free = 0
        this.isActive = true
        this.near = undefined
        this.along = null
        this.distance ??= 500
        for(const trail of this.trails)
            trail.points.length = 0
        this.setProgress()
        this.setPhase('air')
        this.show(true)
        this.element.classList.add('is-visible')
        this.element.classList.remove('is-whole', 'is-known')
        if(isAtField)
        {
            this.cameraYaw = 0
            this.side = 1
            this.takeOff()
        }
        this.hud.whole.setAttribute('aria-pressed', false)
        this.game.dayCycles.override.start({ progress: 0.07 }, 2)
    }

    // air, approach (to the runway), final (in line with it), roll, turn, parked, takeoff
    setPhase(phase)
    {
        this.phase = phase
        this.phaseTime = 0
        this.element.dataset.phase = phase
        this.hud.strip.disabled = phase !== 'air'
    }

    approach()
    {
        if(!this.isActive || this.isLanding || this.phase !== 'air')
            return
        if(this.isWhole)
            this.toggleWhole()
        this.drag = null
        this.free = 0
        // Around the end of the island, then straight to the runway
        const side = this.position.z >= RUNWAY.z ? 1 : - 1
        this.gates = [ [ 292, 28, RUNWAY.z + side * 46 ], [ 324, 26, RUNWAY.z + side * 34 ], [ 334, 24, RUNWAY.z + side * 8 ] ]
        if(this.position.x > 280)
            this.gates.shift()
        this.setPhase('approach')
    }

    takeOff()
    {
        if(!this.isActive || this.isLanding)
            return
        this.position.set(RUNWAY.park, WHEELS, RUNWAY.z)
        this.yaw = 0
        this.pitch = this.roll = this.speed = 0
        this.power = 0
        for(const trail of this.trails)
            trail.points.length = 0
        this.setPhase('takeoff')
    }

    // Off the plane, on the bike, right there
    leave()
    {
        if(!this.isActive || this.phase !== 'parked')
            return
        const { physicalVehicle: vehicle, world } = this.game
        const place = new THREE.Vector3(RUNWAY.park - 1, 1.6, RUNWAY.z + 4.6)
        vehicle.moveTo(place, Math.PI)
        this.game.view.focusPoint.smoothedPosition.set(place.x, this.game.view.focusPoint.smoothedPosition.y, place.z)
        world.effects.burst('dust', { x: place.x, y: 0.4, z: place.z }, 14, 3, 2.4, 1)
        this.end()
    }

    // On the runway the plane follows its own rules
    updateRunway(delta)
    {
        const { position, phase } = this
        const { effects } = this.game.world
        this.phaseTime += delta
        const ease = (speed) => 1 - Math.exp(- delta * speed)
        if(phase === 'final')
        {
            this.speed += (14 - this.speed) * ease(0.8)
            position.x -= this.speed * delta
            position.z += (RUNWAY.z - position.z) * ease(1.6)
            // Down in a line, then the nose comes up
            const height = WHEELS + Math.max(0, position.x - RUNWAY.touch) * 0.3
            const before = position.y
            position.y += (height - position.y) * ease(position.x > RUNWAY.touch + 20 ? 1.6 : 4)
            const isFlare = position.y < 6
            this.pitch += ((isFlare ? 0.14 : Math.atan2(position.y - before, this.speed * delta)) - this.pitch) * ease(isFlare ? 2.5 : 3)
            this.yaw += wrap(Math.PI - this.yaw) * ease(2.4)
            this.roll *= 1 - ease(2.4)
            if(position.y < WHEELS + 0.12)
            {
                position.y = WHEELS
                this.landingX = position.x
                this.landingSpeed = this.speed
                this.setPhase('roll')
                this.game.haptics?.play('land', 0.7)
                this.game.audio.groups.get('hitDefault')?.playRandomNext(6, position)
                for(const side of [ - 0.8, 0.8 ])
                    effects.burst('dust', { x: position.x + 0.6, y: 0.2, z: position.z + side }, 12, 3, 2.6, 1)
            }
        }
        else if(phase === 'roll')
        {
            const left = clamp((position.x - RUNWAY.park) / (this.landingX - RUNWAY.park), 0, 1)
            this.speed = Math.max(1.4, this.landingSpeed * Math.sqrt(left))
            position.x -= this.speed * delta
            // One small bounce
            position.y = WHEELS + Math.abs(Math.sin(this.phaseTime * 5.2)) * 0.5 * Math.exp(- this.phaseTime * 2.6)
            position.z += (RUNWAY.z - position.z) * ease(2)
            this.yaw += wrap(Math.PI - this.yaw) * ease(4)
            this.pitch += ((left < 0.75 ? 0.1 : - 0.02) - this.pitch) * ease(2)
            this.roll = Math.sin(this.phaseTime * 9) * 0.05 * Math.exp(- this.phaseTime)
            this.power += (0.45 - this.power) * ease(1)
            if(position.x <= RUNWAY.park + 0.1)
                this.setPhase('turn')
        }
        else if(phase === 'turn')
        {
            // Ready for the next flight
            const k = smooth(clamp(this.phaseTime / 2.4, 0, 1))
            this.speed = 1.5 * (1 - k)
            this.yaw = Math.PI * (1 + k)
            position.set(RUNWAY.park - Math.sin(k * Math.PI) * 1.6, WHEELS, RUNWAY.z)
            this.power += (0.3 - this.power) * ease(1)
            if(k === 1)
            {
                this.yaw = 0
                this.setPhase('parked')
            }
        }
        else if(phase === 'parked')
        {
            this.speed = 0
            this.power += (0 - this.power) * ease(1.1)
        }
        else if(phase === 'takeoff')
        {
            this.power += (1 - this.power) * ease(1.8)
            this.speed = Math.min(19, this.speed + delta * 8 * Math.max(0, this.power - 0.35))
            const isUp = this.speed > 15.5
            this.pitch += ((isUp ? 0.34 : this.speed > 7 ? 0.02 : 0.1) - this.pitch) * ease(isUp ? 1.5 : 3)
            position.x += Math.cos(this.pitch) * this.speed * delta
            position.y = Math.max(WHEELS, position.y + (isUp ? Math.sin(this.pitch) * this.speed * delta : 0))
            position.z = RUNWAY.z
            this.yaw = 0
            if(position.y < WHEELS + 0.3 && this.speed > 4 && Math.random() < delta * 26)
                effects.burst('dust', { x: position.x - 1, y: 0.2, z: position.z + (Math.random() - 0.5) * 1.8 }, 1, 1.4, 1.2, 0.8)
            if(position.y > 9)
            {
                this.steer.x = this.steer.y = 0
                this.along = null
                this.setPhase('air')
            }
        }
        this.velocity.set(Math.cos(this.yaw), 0, - Math.sin(this.yaw))
    }

    setProgress()
    {
        this.from = this.progress
        this.changed = performance.now()
    }

    toggleWhole()
    {
        if(!this.isActive)
            return
        this.isWhole = !this.isWhole
        this.drag = null
        this.element.classList.toggle('is-whole', this.isWhole)
        this.hud.whole.setAttribute('aria-pressed', this.isWhole)
    }

    // Back to the bike
    close()
    {
        if(!this.isActive || this.isLanding)
            return
        const { player, overlay } = this.game
        if(this.whole < 0.02 && Math.hypot(this.position.x - player.position.x, this.position.z - player.position.z) < 80)
            return this.end()
        // Too far to look good
        this.isLanding = true
        this.element.classList.remove('is-visible')
        overlay.show(() => { this.end(true); overlay.hide() })
    }

    // The bike starts there, at once
    ride(place)
    {
        if(!this.isActive || this.isLanding)
            return
        this.isLanding = true
        this.element.classList.remove('is-visible')
        this.game.player.respawn(place.name, () => { this.end(true) })
    }

    end(isCut = false)
    {
        const { inputs, dayCycles } = this.game
        this.isActive = false
        this.isLanding = false
        this.isWhole = false
        this.drag = null
        this.setProgress()
        if(isCut)
        {
            this.progress = this.from = this.whole = 0
            this.show(false)
        }
        this.element.classList.remove('is-visible', 'is-whole')
        for(const item of this.game.interactivePoints.items)
            item.group.visible = true
        dayCycles.override.end(isCut ? 0.1 : 3)
        inputs.filters.clear()
        inputs.filters.add('wandering')
    }

    // What only exists in the air, and what only exists on the ground
    show(isShown)
    {
        if(this.isShown === isShown)
            return
        this.isShown = isShown
        const { world, view } = this.game
        for(const mesh of [ this.clouds, this.ground, ...this.trails.map(trail => trail.mesh) ])
            mesh.visible = isShown
        this.pilot.visible = isShown
        if(!isShown)
        {
            // Waits on the runway
            this.group.position.set(RUNWAY.park, WHEELS, RUNWAY.z)
            this.group.rotation.set(0, 0, 0.1)
            this.group.scale.setScalar(1)
        }
        world.floor.mesh.visible = !isShown
        const water = world.waterSurface.mesh
        if(isShown)
            this.waterScale = water.scale.x
        water.scale.setScalar(isShown ? 2600 : this.waterScale ?? water.scale.x)
        if(!isShown)
            world.grass.mesh.visible = true
        // The shadows stay where the bike is. The trees far below don't need theirs
        this.game.lighting.light.shadow.autoUpdate = !isShown
        if(!isShown)
        {
            world.floor.aerial.value = 0
            this.game.culling.minSize = 0
        }
        const rider = world.visualVehicle?.model?.userData.rider?.group
        if(rider)
            rider.visible = !isShown
        for(const camera of [ view.camera, view.defaultCamera ])
        {
            camera.near = isShown ? 0.6 : 0.1
            camera.far = isShown ? 2400 : 200
            camera.updateProjectionMatrix()
        }
    }

    // What the hands ask for, or null
    getHands()
    {
        const { inputs } = this.game
        if(this.drag)
            return { x: this.drag.dx, y: this.drag.dy }
        const value = (name) => inputs.actions.get(name).active ? 1 : 0
        const x = value('planeRight') - value('planeLeft'), y = value('planeUp') - value('planeDown')
        const { left } = inputs.gamepad.joysticks
        if(left?.active)
            return { x: left.x, y: - left.y }
        return x || y ? { x, y } : null
    }

    updateFlight(delta)
    {
        const { terrain, inputs } = this.game
        const { position, steer } = this
        // Who flies
        const hands = this.isActive && !this.isWhole ? this.getHands() : null
        if(hands)
        {
            // Taking the controls back
            if(this.phase === 'approach')
                this.setPhase('air')
            this.free = 3
            this.element.classList.add('is-known')
        }
        else
            this.free = Math.max(0, this.free - delta)

        const wanted = { x: 0, y: 0 }
        if(hands)
            Object.assign(wanted, hands)
        else if(this.phase === 'approach')
        {
            const [ x, y, z ] = this.gates[0]
            wanted.x = clamp(- wrap(Math.atan2(- (z - position.z), x - position.x) - this.yaw) * 2, - 1, 1)
            wanted.y = clamp((y - position.y) * 0.09 - this.pitch * 0.6, - 1, 1)
            if(Math.hypot(x - position.x, z - position.z) < 17)
            {
                this.gates.shift()
                if(!this.gates.length)
                    return this.setPhase('final')
            }
        }
        else if(this.free === 0)
        {
            // The closest point of the way, then a point ahead of it
            if(this.along === null)
                this.along = this.marks.reduce((best, mark, i) => Math.hypot(mark.x - position.x, mark.z - position.z) < Math.hypot(this.marks[best].x - position.x, this.marks[best].z - position.z) ? i : best, 0) / 120
            for(let i = 0; i < 12; i++)
            {
                this.curve.getPointAt(this.along, this.point)
                if(Math.hypot(this.point.x - position.x, this.point.z - position.z) > 24)
                    break
                this.along = (this.along + 2 / this.length) % 1
            }
            const { point } = this
            wanted.x = clamp(- wrap(Math.atan2(- (point.z - position.z), point.x - position.x) - this.yaw) * 1.6, - 1, 1)
            wanted.y = clamp((point.y - position.y) * 0.09 - this.pitch * 0.6, - 1, 1)
        }
        if(this.free > 0)
            this.along = null

        // Never too low, too high or too far
        // Mountains ahead count too
        const floor = Math.max(0, ...[ 0, 14, 28, 42, 60 ].map(ahead => terrain.getHeight(position.x + Math.cos(this.yaw) * ahead, position.z - Math.sin(this.yaw) * ahead) - ahead * 0.12)) + (terrain.getRadius(position.x, position.z) > 250 ? 17 : 9)       // Trees
        // Over the lamp of the lighthouse
        const tower = Math.hypot(position.x - LIGHTHOUSE.x, position.z - LIGHTHOUSE.z)
        if(tower < 30 && position.y < 28 && this.isActive)
            wanted.y = 1
        if(position.y < floor + 6 && this.isActive)
            wanted.y = Math.max(wanted.y, (floor + 6 - position.y) / 6)
        if(position.y > 95)
            wanted.y = Math.min(wanted.y, (95 - position.y) / 8)
        const away = Math.hypot(position.x - terrain.center.x, position.z - terrain.center.z)
        const edge = this.edge
        if(away > edge - 15 && this.phase === 'air')
        {
            const home = - wrap(Math.atan2(position.z - terrain.center.z, terrain.center.x - position.x) - this.yaw)
            wanted.x = lerp(wanted.x, clamp(home * 1.5, - 1, 1), clamp((away - edge + 15) / 20, 0, 1))
        }

        // The plane leans, then turns
        const ease = 1 - Math.exp(- delta * 3.2)
        steer.x += (wanted.x - steer.x) * ease
        steer.y += (wanted.y - steer.y) * ease
        this.yaw -= steer.x * delta * 0.95
        this.pitch += (steer.y * 0.5 - this.pitch) * (1 - Math.exp(- delta * 2.6))
        this.roll += (steer.x * 0.85 - this.roll) * (1 - Math.exp(- delta * 4))
        const isFast = this.isActive && inputs.actions.get('planeFast').active || this.phase === 'approach' && this.gates.length === 3
        this.speed += ((isFast ? 30 : 17) - this.pitch * 6 - this.speed) * (1 - Math.exp(- delta * 1.5))
        this.velocity.set(Math.cos(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), - Math.sin(this.yaw) * Math.cos(this.pitch)).multiplyScalar(this.speed)
        position.addScaledVector(this.velocity, delta)
    }

    update()
    {
        if(!this.isShown)
        {
            const { x, z } = this.game.player.position
            this.group.visible = Math.hypot(x - RUNWAY.park, z - RUNWAY.z) < 95
            return
        }
        this.group.visible = true
        const { ticker, terrain, dayCycles } = this.game
        const delta = Math.min(ticker.delta, 0.05)
        const { position } = this

        const k = clamp((performance.now() - this.changed) / (this.isActive ? 2200 : 1500), 0, 1)
        this.progress = lerp(this.from, this.isActive ? 1 : 0, smooth(k))
        if(this.progress === 0 && !this.isActive)
            return this.show(false)
        this.whole = clamp(this.whole + (this.isWhole ? delta : - delta) / 2, 0, 1)
        const { floor: ground, grass } = this.game.world
        // On the runway the grass and the shadows are back
        const isLow = this.progress < 0.35 || ![ 'air', 'approach' ].includes(this.phase) && this.position.y < 7
        grass.mesh.visible = isLow
        ground.aerial.value = isLow ? 0 : 1
        this.game.lighting.light.shadow.autoUpdate = isLow
        this.game.culling.minSize = (this.game.quality.level === 1 ? 0.008 : 0.004) * this.progress * (1 - this.whole * 0.5)

        const isOnRunway = ![ 'air', 'approach' ].includes(this.phase)
        if(isOnRunway)
            this.updateRunway(delta)
        else
            this.updateFlight(delta)

        // From the side on the ground, from behind in the air
        const isRest = [ 'roll', 'turn', 'parked' ].includes(this.phase)
        this.side += ((isRest || this.phase === 'takeoff' && this.speed < 9 ? 1 : 0) - this.side) * (1 - Math.exp(- delta * 1.3))
        const isTurning = this.phase === 'turn' || this.phase === 'parked'
        if(!isTurning)
            this.cameraYaw += wrap(this.yaw - this.cameraYaw) * (1 - Math.exp(- delta * 2.4))

        const biome = terrain.getBiome(position.x, position.z)
        this.time = (this.time ?? 0) + delta
        this.group.position.copy(position)
        const float = isOnRunway ? 0 : 1
        this.group.position.y += Math.sin(this.time * 1.7) * 0.12 * float
        this.group.rotation.set(this.roll + Math.sin(this.time * 1.3) * 0.03 * float, this.yaw, this.pitch)
        this.group.scale.setScalar(lerp(1, 5, smooth(this.whole)))
        this.updatePilot(delta)
        this.propeller.rotation.x += delta * 26 * this.power
        this.clouds.visible = this.whole < 0.3

        if(this.isActive)
            dayCycles.override.progress = 0.07
        this.updateTrails()
        this.updateHud()
    }

    updateTrails()
    {
        const { point, group } = this
        group.updateMatrixWorld()
        for(const { side, mesh, points } of this.trails)
        {
            point.set(0.1, 1.12, side * 2.9).applyMatrix4(group.matrixWorld)
            if(!points.length || point.distanceTo(points[0]) > 0.7)
                points.unshift({ x: point.x, y: point.y, z: point.z, power: 0.18 + Math.min(1, Math.abs(this.roll) * 1.5) * 0.5 })
            points.length = Math.min(points.length, this.trailSize - 1)
            const { position, fade } = mesh.geometry.attributes
            for(let i = 0; i < this.trailSize; i++)
            {
                const p = i === 0 ? point : points[Math.min(i - 1, points.length - 1)]
                const width = 0.05 + i * 0.002
                position.setXYZ(i * 2, p.x, p.y - width, p.z)
                position.setXYZ(i * 2 + 1, p.x, p.y + width, p.z)
                const value = i > points.length ? 0 : (p.power ?? points[0].power) * (1 - i / (this.trailSize - 1)) * Math.min(1, i / 3) * (1 - this.whole)
                fade.setX(i * 2, value)
                fade.setX(i * 2 + 1, value)
            }
            position.needsUpdate = fade.needsUpdate = true
        }
    }

    updateHud()
    {
        if(!this.isActive || this.isLanding || this.phase !== 'air')
            return
        // The closest place, a little ahead
        const x = this.position.x + Math.cos(this.yaw) * 14, z = this.position.z - Math.sin(this.yaw) * 14
        let near = null, best = 44
        for(const place of this.places)
        {
            const distance = Math.hypot(place.position.x - x, place.position.z - z) - (place === this.near ? 4 : 0)
            if(distance < best)
            {
                best = distance
                near = place
            }
        }
        if(near !== this.near)
        {
            this.near = near
            this.element.classList.toggle('has-place', !!near)
            if(near)
            {
                this.hud.title.textContent = near.title
                this.hud.text.textContent = near.text
            }
        }
    }

    // Names on the island, once the camera is there
    placeLabels()
    {
        const { view, viewport } = this.game
        for(const { x, z, element } of this.labels)
        {
            this.point.set(x, 3, z).project(view.camera)
            element.style.transform = `translate(${((this.point.x * 0.5 + 0.5) * viewport.width).toFixed(1)}px, ${((0.5 - this.point.y * 0.5) * viewport.height).toFixed(1)}px) translate(-50%, -50%)`
        }
    }

    // Called by View, once its own camera is placed
    apply(camera)
    {
        if(!this.isShown)
            return
        const { dummy, target, position } = this
        const { terrain, view } = this.game
        const isPortrait = camera.aspect < 1

        // Wide, whatever the camera of the bike is
        const fov = lerp(camera.fov, isPortrait ? 64 : 50, this.progress)
        for(const item of [ camera, view.camera ])
            if(item.fov !== fov)
            {
                item.fov = fov
                item.updateProjectionMatrix()
            }
        const { side } = this
        const angle = this.cameraYaw + side * 0.95
        const cos = Math.cos(angle), sin = Math.sin(angle)
        const back = (isPortrait ? 17 : 13) - side * 2.5
        const ahead = lerp(9, 0, side)
        dummy.position.set(position.x - cos * back, position.y + lerp(5.4, 2.6, side), position.z + sin * back)
        target.set(position.x + cos * ahead, position.y - 1.6 + side * 1.4, position.z - sin * ahead)
        dummy.up.set(0, 1, 0)
        dummy.lookAt(target)
        // Objects look with +z, cameras with - z
        dummy.rotateY(Math.PI)
        dummy.rotateZ(- this.roll * 0.18)
        camera.position.lerp(dummy.position, this.progress)
        camera.quaternion.slerp(dummy.quaternion, this.progress)

        // The whole island fits, on any screen
        if(this.whole > 0)
        {
            const half = Math.tan(camera.fov * Math.PI / 360)
            const distance = Math.max(this.edge * 1.03 / half, this.edge * 1.012 / (half * camera.aspect))
            const tilt = 0.95
            this.distance = distance
            dummy.position.set(terrain.center.x, Math.sin(tilt) * distance, terrain.center.z + 22 + Math.cos(tilt) * distance)
            target.set(terrain.center.x, 0, terrain.center.z + 22)
            dummy.lookAt(target)
            dummy.rotateY(Math.PI)
            const k = smooth(this.whole)
            camera.position.lerp(dummy.position, k)
            camera.quaternion.slerp(dummy.quaternion, k)
            view.camera.position.copy(camera.position)
            view.camera.quaternion.copy(camera.quaternion)
            view.camera.updateMatrixWorld()
            this.placeLabels()
        }
    }

    // Metres to where the last land ends that is there
    get edge()
    {
        const { worlds } = this.game
        return worlds.getLand('redrock') ? 893 : worlds.getLand('safari') ? 540 : 400
    }

    // What is drawn around the camera goes below the plane
    applyArea(area)
    {
        if(!this.isShown || this.progress < 0.35)
            return
        area.position.x = this.position.x + Math.cos(this.cameraYaw) * 16
        area.position.z = this.position.z - Math.sin(this.cameraYaw) * 16
        const reach = lerp(this.getReach(), 800, Math.ceil(this.whole))
        const cos = Math.cos(this.cameraYaw), sin = Math.sin(this.cameraYaw)
        const { x, z } = this.position
        const corners = this.whole > 0 ? [ [ 800, - 800 ], [ 800, 800 ], [ - 800, 800 ], [ - 800, - 800 ] ] : [ [ 14, - 16 ], [ reach * 0.8, reach ], [ - reach * 0.8, reach ], [ - 14, - 16 ] ]
        corners.forEach(([ side, front ], i) =>
        {
            area.quad2[i].offseted.x = x + cos * front + sin * side
            area.quad2[i].offseted.y = z - sin * front + cos * side
        })
    }

    // Metres one can see. Less on phones, there is less to draw
    getReach()
    {
        return this.game.quality.level === 1 ? 165 : 250
    }

    applyFog({ near, far })
    {
        if(!this.isShown)
            return
        const reach = this.getReach(), k = smooth(this.whole)
        near.value = lerp(near.value, lerp(reach * 0.45, this.distance * 1.4, k), this.progress)
        far.value = lerp(far.value, lerp(reach, this.distance * 2.6, k), this.progress)
    }
}
