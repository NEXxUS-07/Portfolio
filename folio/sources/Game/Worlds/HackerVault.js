import * as THREE from 'three/webgpu'
import { float, mix, texture, uv, vec2, vec4 } from 'three/tsl'
import { uniform } from '../utilities/uniform.js'
import { World, textLines } from './World.js'
import { box, tube, part } from '../World/Props.js'
import { clamp } from '../utilities/maths.js'

const VIOLET = [ 1.3, 0.45, 3 ], CYAN = [ 0.25, 1.7, 2.8 ], RED = [ 3.4, 0.25, 0.2 ], GREEN = [ 0.3, 2.6, 0.9 ]
const INK = '#1a1626', STEEL = '#565072', DARK = '#2a243c'

// Data packets: [ x, z ]
const PACKETS = [ [ - 22, - 13 ], [ - 22, 13 ], [ - 8, - 5 ], [ - 8, 15 ], [ 4, - 15 ], [ 7, 6 ], [ 18, - 7 ], [ 18, 14 ] ]
const DOOR = 34

/**
 * WiFi and steganography: pick up the packets between the firewalls, open the vault, and see what the picture hides.
 */
export default class HackerVault extends World
{
    constructor(worlds, item)
    {
        super(worlds, item, [ 0, 0, 1160 ], { spawn: [ - 33, 0, 0 ], fog: { near: 22, far: 90 }, progress: 0.45, lamp: 0.42 })
    }

    async build()
    {
        this.collide([ [ 8, - 2, 0, 116, 2, 56 ] ], 'floor', 0.4)
        // Room, then the vault behind the door
        this.collide([ [ - 41, 0, 0, 2, 7, 50 ], [ - 3, 0, 24, 76, 7, 2 ], [ - 3, 0, - 24, 76, 7, 2 ], [ DOOR + 1, 0, 14.5, 3, 9, 19 ], [ DOOR + 1, 0, - 14.5, 3, 9, 19 ], [ 62, 0, 0, 2, 9, 28 ], [ 49, 0, 12, 28, 9, 2 ], [ 49, 0, - 12, 28, 9, 2 ] ])
        this.setRoom()
        this.setTowers()
        this.setPackets()
        this.setFirewalls()
        this.setDoor()
        this.setPicture()
        this.addExit(- 30, 17, '#b46bff')
        this.finish('walls')
        this.finish('neon')
        for(const child of this.group.children)
            child.visible = true
    }

    setRoom()
    {
        this.addBox(8, - 0.3, 0, 118, 0.6, 58, '#2c2549')
        for(let x = - 36; x <= 32; x += 8)
            this.addNeon(x, 0.02, 0, 0.07, 0.03, 46, [ 0.34, 0.16, 0.85 ])
        for(let z = - 20; z <= 20; z += 8)
            this.addNeon(- 3, 0.02, z, 74, 0.03, 0.07, [ 0.34, 0.16, 0.85 ])
        // Walls like server racks
        for(const side of [ - 1, 1 ])
            for(let i = 0; i < 12; i++)
            {
                const x = - 36 + i * 6.2, h = 5 + (i * 7 % 4) * 1.6
                this.addWall(x, 0, side * 25.4, 5.6, h, 3, i % 2 ? DARK : '#241f36')
                for(let y = 0; y < Math.floor(h / 1.1); y++)
                {
                    this.addBox(x, 0.7 + y * 1.05, side * 23.86, 4.8, 0.75, 0.1, INK)
                    const colour = [ CYAN, GREEN, VIOLET, RED ][(i * 3 + y * 5) % 4]
                    this.addNeon(x - 1.8 + (i * 5 + y * 3) % 4 * 0.5, 0.7 + y * 1.05, side * 23.78, 0.7, 0.14, 0.06, colour, ((i + y * 3) % 5) / 5 + 0.05)
                    this.addNeon(x + 1.6, 0.7 + y * 1.05, side * 23.78, 0.2, 0.2, 0.06, GREEN, ((i * 2 + y) % 7) / 7 + 0.05)
                }
            }
        this.addWall(- 42, 0, 0, 3, 6, 52, DARK)
        // Vault room
        for(const side of [ - 1, 1 ])
        {
            this.addWall(49, 0, side * 13, 30, 9, 2, '#302a48')
            for(let x = 38; x < 60; x += 5)
                this.addNeon(x, 4.5, side * 11.9, 0.14, 7, 0.1, [ 2.4, 1.5, 0.4 ])
        }
        this.addWall(63.5, 0, 0, 2, 12, 28, '#302a48')
    }

    // They send waves over the packets
    setTowers()
    {
        const places = [ [ - 15, 4 ], [ 12, - 17 ], [ 24, 5 ] ]
        this.collide(places.map(([ x, z ]) => [ x, 0, z, 2.2, 8, 2.2 ]))
        for(const [ x, z ] of places)
        {
            this.addBox(x, 0.4, z, 3, 0.8, 3, STEEL)
            for(const [ dx, dz ] of [ [ - 1, - 1 ], [ 1, - 1 ], [ 1, 1 ], [ - 1, 1 ] ])
                this.addBeam([ x + dx, 0.6, z + dz ], [ x + dx * 0.15, 7.6, z + dz * 0.15 ], 0.2, STEEL)
            for(const y of [ 2.4, 4.4, 6 ])
                this.addBox(x, y, z, 1.7 - y * 0.17, 0.16, 1.7 - y * 0.17, STEEL)
            this.addNeon(x, 8, z, 0.5, 0.5, 0.5, CYAN, 0.4)
        }
        this.waves = places.flatMap(([ x, z ]) => [ 0, 1, 2 ].map(i =>
        {
            const mesh = this.addLight([ [ new THREE.TorusGeometry(1, 0.045, 5, 30).rotateX(Math.PI / 2), CYAN ] ])
            mesh.position.set(x, 8, z)
            return { mesh, phase: i / 3 }
        }))
    }

    setPackets()
    {
        this.packets = PACKETS.map(([ x, z ], i) =>
        {
            const mesh = this.addLight([ [ new THREE.OctahedronGeometry(0.75), i % 2 ? GREEN : CYAN ], ...[ 0, 1 ].map(k => [ new THREE.TorusGeometry(1.15, 0.05, 4, 20).rotateX(k ? 0.5 : Math.PI / 2), VIOLET ]) ])
            const mark = this.addLight([ [ new THREE.RingGeometry(1.5, 1.7, 26).rotateX(- Math.PI / 2), i % 2 ? GREEN : CYAN ] ])
            mark.position.set(x, 0.05, z)
            mesh.position.set(x, 1.4, z)
            return { x, z, mesh, mark, isDone: false }
        })
    }

    // Beams at the height of the bike. Jump over them, or wait
    setFirewalls()
    {
        const height = 0.75
        const bar = (length) => [ [ new THREE.BoxGeometry(length, 0.16, 0.16), RED ], [ new THREE.BoxGeometry(length, 0.05, 0.05).translate(0, 0.3, 0), RED ] ]
        const post = (x, z) => { this.addBox(x, 0.7, z, 0.8, 1.4, 0.8, STEEL); this.addNeon(x, 1.5, z, 0.5, 0.2, 0.5, RED) }
        this.walls = []
        // Turning ones
        for(const [ x, z, length, speed ] of [ [ - 1, 4, 13, 0.75 ], [ 13, - 2, 11, - 0.95 ] ])
        {
            post(x, z)
            this.collide([ [ x, 0, z, 0.8, 1.6, 0.8 ] ])
            const mesh = this.addLight(bar(length))
            this.walls.push({ kind: 'turn', x, z, length, speed, mesh })
        }
        // Sliding ones, across the room
        for(const [ x, length, speed, phase ] of [ [ - 15, 18, 0.7, 0 ], [ 26, 20, 0.85, 2 ] ])
        {
            const mesh = this.addLight(bar(length))
            mesh.rotation.y = Math.PI / 2
            this.walls.push({ kind: 'slide', x, z: 0, length, speed, phase, mesh })
        }
        for(const wall of this.walls)
            wall.mesh.position.set(wall.x, height, wall.z)
    }

    setDoor()
    {
        // Frame
        for(const side of [ - 1, 1 ])
            this.addWall(DOOR + 1, 0, side * 14.6, 3, 12, 19, '#302a48')
        this.addBox(DOOR + 1, 10.6, 0, 3, 2.8, 11, '#302a48')
        this.addNeon(DOOR - 0.6, 9.1, 0, 0.12, 0.16, 10, [ 2.4, 1.5, 0.4 ])
        for(const side of [ - 1, 1 ])
            this.addNeon(DOOR - 0.6, 4.6, side * 5, 0.12, 9, 0.16, [ 2.4, 1.5, 0.4 ])

        const turn = [ 0, 0, Math.PI / 2 ]
        this.door = new THREE.Group()
        this.group.add(this.door)
        const pieces = [ tube(4.8, 4.8, 1, 30, '#6f688c', [ 0, 0, 0 ], turn), tube(4, 4, 1.2, 30, '#8a82a8', [ 0, 0, 0 ], turn), tube(1.1, 1.1, 1.8, 14, '#3a3454', [ 0, 0, 0 ], turn) ]
        for(let i = 0; i < 12; i++)
            pieces.push(tube(0.22, 0.22, 1.3, 7, '#c9c2e0', [ 0, Math.sin(i / 12 * Math.PI * 2) * 4.4, Math.cos(i / 12 * Math.PI * 2) * 4.4 ], turn))
        this.add(pieces, { parent: this.door })
        const wheel = [ part(new THREE.TorusGeometry(1.9, 0.2, 7, 24), '#ffb02e', [ - 1.1, 0, 0 ], [ 0, Math.PI / 2, 0 ]) ]
        for(let i = 0; i < 4; i++)
            wheel.push(box(0.2, 3.8, 0.24, '#ffb02e', [ - 1.1, 0, 0 ], [ i * Math.PI / 4, 0, 0 ]))
        this.wheel = this.add(wheel, { parent: this.door })
        this.block = this.game.objects.add(null, { type: 'kinematicPositionBased', friction: 0.4, position: this.at(DOOR + 1, 4.5, 0), colliders: [ { shape: 'cuboid', parameters: [ 0.8, 4.5, 5 ], category: 'object' } ] })
    }

    // Noise that turns into the message
    setPicture()
    {
        const draw = (canvas, isClear) =>
        {
            const c = canvas.getContext('2d')
            const { width: w, height: h } = canvas
            const sky = c.createLinearGradient(0, 0, 0, h)
            sky.addColorStop(0, '#40307a')
            sky.addColorStop(1, '#ff9a6a')
            c.fillStyle = sky
            c.fillRect(0, 0, w, h)
            c.fillStyle = '#ffe2a0'
            c.beginPath()
            c.arc(w * 0.7, h * 0.4, 60, 0, 7)
            c.fill()
            c.fillStyle = '#2a1d4a'
            c.beginPath()
            c.moveTo(0, h)
            for(const [ x, y ] of [ [ 0, 0.7 ], [ 0.2, 0.45 ], [ 0.36, 0.68 ], [ 0.5, 0.5 ], [ 0.72, 0.75 ], [ 0.88, 0.58 ], [ 1, 0.72 ], [ 1, 1 ] ])
                c.lineTo(x * w, y * h)
            c.fill()
            if(!isClear)
                return
            c.fillStyle = '#0a0816e6'
            c.fillRect(0, 0, w, h)
            c.fillStyle = '#5dffb0'
            c.font = '800 52px Nunito, sans-serif'
            c.fillText('Hidden in this picture:', 60, 110)
            c.fillStyle = '#ffffff'
            c.font = '800 68px Nunito, sans-serif'
            textLines(c, 'Security is my favourite puzzle. Let\'s work together.', 60, 220, w - 120, 84)
            c.fillStyle = '#b48cff'
            c.font = '700 44px Nunito, sans-serif'
            c.fillText('Kaushik DB', 60, h - 60)
        }
        const [ before, after ] = [ false, true ].map(isClear =>
        {
            const canvas = document.createElement('canvas')
            canvas.width = 1024
            canvas.height = 576
            draw(canvas, isClear)
            const map = new THREE.CanvasTexture(canvas)
            map.colorSpace = THREE.SRGBColorSpace
            return map
        })
        this.reveal = uniform(0)
        const { fog } = this.game
        const material = new THREE.MeshBasicNodeMaterial()
        const cell = uv().mul(vec2(64, 36)).floor()
        const random = cell.dot(vec2(12.9898, 78.233)).sin().mul(43758.5453).fract()
        const isRead = random.mul(0.7).add(uv().x.mul(0.3)).lessThan(this.reveal)
        const edge = random.mul(0.7).add(uv().x.mul(0.3)).sub(this.reveal).abs().lessThan(0.03).and(this.reveal.greaterThan(0.001))
        const image = mix(texture(before, uv()).rgb, texture(after, uv()).rgb, isRead.select(float(1), float(0)))
        material.outputNode = vec4(mix(edge.select(vec4(0.3, 2.4, 1.1, 1).rgb, image), fog.color, fog.strength), 1)
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(15, 8.44), material)
        mesh.position.set(61.6, 5.6, 0)
        mesh.rotation.y = - Math.PI / 2
        this.group.add(mesh)
        this.addBox(62.2, 5.6, 0, 0.8, 9.4, 16, '#c79a3a')
    }

    reset()
    {
        this.isOver = false
        this.open = 0
        this.isOpen = false
        this.reveal.value = 0
        this.safe = 2
        for(const packet of this.packets)
            packet.isDone = false
        this.moveDoor()
        this.show()
    }

    show()
    {
        const count = this.packets.filter(packet => packet.isDone).length
        this.isOpen = count === this.packets.length
        this.worlds.setGoal(this.isOpen ? 'The vault is open. Ride in' : 'Pick up the data packets. Mind the red firewalls', count, this.packets.length)
    }

    moveDoor()
    {
        const k = clamp(this.open - 0.35, 0, 1)
        const ease = k * k * (3 - 2 * k)
        this.wheel.rotation.x = Math.min(1, this.open / 0.4) * Math.PI * 1.5
        this.door.position.set(DOOR, 4.6, ease * 9.6)
        this.door.rotation.x = ease * 2
        this.block.physical.body.setNextKinematicTranslation(this.at(DOOR + 1, this.isOpen ? - 20 : 4.5, 0))
    }

    hit(bike)
    {
        if(this.safe > 0)
            return
        this.safe = 1.6
        const { physicalVehicle, haptics, world } = this.game
        const { x, z } = physicalVehicle.forward
        world.arena.pushPlayer(- x * 9, 5, - z * 9)
        world.arena.hud.replay('flash')
        haptics?.play('crash')
        this.sound('alarm', this.at(bike.x, 1, bike.z))
        this.burst('spark', bike.x, 0.6, bike.z, 16, 8, 8)
        // One packet goes back
        const lost = !this.isOpen && this.packets.filter(packet => packet.isDone).pop()
        if(lost)
            lost.isDone = false
        this.say(lost ? 'Blocked! One packet lost' : 'Blocked!')
        this.show()
    }

    update(delta, bike)
    {
        this.time += delta
        this.safe -= delta
        for(const { mesh, phase } of this.waves)
        {
            const k = (this.time * 0.4 + phase) % 1
            mesh.scale.set(1 + k * 7, 1 - k, 1 + k * 7)
        }

        for(const packet of this.packets)
        {
            packet.mesh.visible = packet.mark.visible = !packet.isDone
            if(packet.isDone)
                continue
            packet.mesh.rotation.y = this.time * 2 + packet.x
            packet.mesh.position.y = 1.4 + Math.sin(this.time * 2.4 + packet.z) * 0.2
            if(Math.hypot(bike.x - packet.x, bike.z - packet.z) < 1.9 && bike.y < 4)
            {
                packet.isDone = true
                this.sound('coin')
                this.burst('spark', packet.x, 1, packet.z, 10, 5, 6)
                this.show()
                if(this.isOpen)
                {
                    this.say('Vault open!')
                    this.sound('assemble')
                }
            }
        }

        for(const wall of this.walls)
        {
            const { mesh, length } = wall
            if(wall.kind === 'turn')
                mesh.rotation.y += wall.speed * delta
            else
                mesh.position.z = Math.sin(this.time * wall.speed + wall.phase) * 14
            mesh.visible = !this.isOpen
            if(this.isOpen)
                continue
            // Distance of the bike to the beam
            const angle = mesh.rotation.y, c = Math.cos(angle), s = - Math.sin(angle)
            const dx = bike.x - mesh.position.x, dz = bike.z - mesh.position.z
            const along = dx * c + dz * s, across = - dx * s + dz * c
            if(Math.abs(along) < length / 2 + 0.2 && Math.abs(across) < 0.55 && bike.y < 1.75)
                this.hit(bike)
        }

        this.open += ((this.isOpen ? 1.35 : 0) - this.open) * Math.min(1, delta * 1.4)
        this.moveDoor()

        if(this.isOpen && bike.x > DOOR + 6)
        {
            if(!this.isOver)
            {
                this.isOver = true
                this.sound('reveal')
                this.worlds.setGoal('A picture can hide a message. This one did', this.packets.length, this.packets.length)
                this.worlds.complete(this, {
                    title: 'Security tools',
                    text: 'I write tools for authorised testing: they find the devices on a network, watch the traffic, and hide or find messages in pictures.',
                    facts: [ [ 'WiFi', ' devices, traffic and DNS, with Python and Scapy' ], [ 'Pictures', ' that carry hidden messages (steganography)' ], [ 'Web', ' scanning and penetration tests' ] ],
                    link: '/reading.html#case3', label: 'Read the case study'
                })
            }
            this.reveal.value = Math.min(1.1, this.reveal.value + delta * 0.5)
        }
    }
}
