import * as THREE from 'three/webgpu'
import gsap from 'gsap'
import { World } from './World.js'
import { box, tube, part } from '../World/Props.js'
import { clamp } from '../utilities/maths.js'

const CYAN = [ 0.25, 1.7, 2.8 ], RED = [ 3.4, 0.25, 0.2 ], GOLD = [ 3, 1.6, 0.35 ], PINK = [ 3, 0.35, 1.3 ]
const STEEL = '#6b5a86', DARK = '#2c2440', ORANGE = '#ff8440'
const EDGE = { left: - 25, right: 19, side: 21 }
const ROBOT = 30
const CELLS = [ [ - 14, - 9 ], [ - 6, 12 ], [ - 18, 8 ], [ 2, - 4 ], [ - 5, - 14 ], [ - 12, 2 ] ]
const CANNONS = [ [ 12, - 14 ], [ 12, 14 ] ]
const LIFE = 6, HEARTS = 5
const SHOULDER = new THREE.Vector3(ROBOT, 7.1, 6.6)

/**
 * The last fight: GLITCH stands behind the edge of the roof. Bring energy cells to the cannons, six shots switch it off.
 * It slams its fists, sweeps the roof with a laser to jump over, and throws bombs at the end.
 */
export default class Rooftop extends World
{
    constructor(worlds, item)
    {
        super(worlds, item, [ 0, 0, 1400 ], { spawn: [ - 21, 0, 0 ], fog: { near: 40, far: 150 }, progress: 0.24, lamp: 0.2 })
    }

    async build()
    {
        const { left, right, side } = EDGE
        this.collide([ [ 0, - 2, 0, 60, 2, 50 ] ], 'floor', 0.4)
        this.collide([ [ right + 1, 0, 0, 2, 9, 46 ], [ left - 1, 0, 0, 2, 9, 46 ], [ - 3, 0, side + 1, 48, 9, 2 ], [ - 3, 0, - side - 1, 48, 9, 2 ] ])
        this.setRoof()
        this.setSkyline()
        this.setRobot()
        this.setCannons()
        this.setDangers()
        this.addPlants({ cherry: [ [ left + 2.4, - side + 2.4, 0.85 ], [ left + 2.4, side - 2.4, 0.85 ] ], bushes: [ [ left + 2.4, - side + 2.4, 1 ], [ left + 2.4, side - 2.4, 1 ], [ - 2, - side + 1.6, 0.9 ], [ 1, - side + 1.6, 0.9 ], [ - 2, side - 1.6, 0.9 ], [ 1, side - 1.6, 0.9 ] ] })
        this.finish('walls')
        this.finish('neon')
        for(const child of this.group.children)
            child.visible = true

        this.game.explosions.events.on('explode', (position, radius) =>
        {
            if(this.worlds.current === this && this.state === 'fight' && this.game.player.position.distanceTo(position) < radius * 0.7)
                this.hurt()
        })
        this.hearts = this.worlds.hud.hearts
    }

    setRoof()
    {
        const { left, right, side } = EDGE
        const w = right - left, x = (left + right) / 2
        const tiles = [ box(w + 1.6, 0.6, side * 2 + 1.6, '#a892cc', [ x, - 0.3, 0 ]) ]
        for(let i = 1; i < 8; i++)
            tiles.push(box(0.1, 0.02, side * 2, '#8d78b0', [ left + i * w / 8, 0.01, 0 ]))
        for(let i = 1; i < 7; i++)
            tiles.push(box(w, 0.02, 0.1, '#8d78b0', [ x, 0.01, - side + i * side / 3.5 ]))
        this.add(tiles, { shadow: false })
        this.addWall(x, - 40, 0, w + 1.2, 39.4, side * 2 + 1.2, '#4e4468', 0.4)
        for(const s of [ - 1, 1 ])
        {
            this.addWall(x, 0, s * (side + 0.4), w + 1.6, 1.1, 0.6, DARK)
            this.addWall(s < 0 ? left - 0.4 : right + 0.4, 0, 0, 0.6, s < 0 ? 1.1 : 0.6, side * 2, DARK)
        }
        this.addRim(x, 1.15, 0, w + 0.8, side * 2 + 0.8, PINK, 0.12)
        // Lines of a landing place
        for(const s of [ - 1, 1 ])
        {
            this.addBox(x, 0.02, s * 17, w - 8, 0.03, 0.18, '#d8cfe6')
            for(const [ bx, bz ] of [ [ left + 2.4, s * (side - 2.4) ] ])
                this.addWall(bx, 0, bz, 3, 0.7, 3, '#8a5a4a')
            this.addWall(- 0.5, 0, s * (side - 1.6), 5.4, 0.7, 1.8, '#8a5a4a')
            // Machines of the roof
            this.addWall(- 9, 0, s * (side - 1.8), 4, 1.9, 2.4, '#5b5174')
            this.addBox(- 9, 1.2, s * (side - 3.04), 3.2, 1, 0.06, '#241c2c')
        }
        this.collide([ [ left + 2.4, 0, side - 2.4, 3, 1.4, 3 ], [ left + 2.4, 0, - side + 2.4, 3, 1.4, 3 ], [ - 0.5, 0, side - 1.6, 5.4, 1.4, 1.8 ], [ - 0.5, 0, - side + 1.6, 5.4, 1.4, 1.8 ], [ - 9, 0, side - 1.8, 4, 2, 2.4 ], [ - 9, 0, - side + 1.8, 4, 2, 2.4 ] ])
    }

    // Other buildings, lower behind the bike
    setSkyline()
    {
        const colours = [ '#6a6470', '#7c6a62', '#4e5468', '#8a7f78', '#5d4a56', '#73757e' ]
        for(let i = 0; i < 34; i++)
        {
            const angle = i / 34 * Math.PI * 2
            const isFront = Math.cos(angle) > 0.2
            const distance = 58 + (i * 0.618 % 1) * 34
            const x = Math.cos(angle) * distance, z = Math.sin(angle) * distance
            const top = (isFront ? 0 : - 9) + (i * 0.381 * 5 % 1) * (isFront ? 19 : 14)
            const w = 10 + (i * 7 % 6), d = 10 + (i * 5 % 7)
            this.addWall(x, - 40, z, w, 40 + top, d, colours[i % 6], 0.35)
            this.addRim(x, top + 0.2, z, w, d, [ PINK, CYAN, GOLD, RED ][i % 4], 0.24)
            if(i % 3 === 0)
                this.addNeon(x - Math.cos(angle) * w * 0.55, top - 6, z - Math.sin(angle) * d * 0.55, 1.4, 8, 1.4, [ CYAN, PINK, GOLD ][i / 3 % 3], (i % 5) / 6)
        }
    }

    setRobot()
    {
        const robot = this.robot = new THREE.Group()
        this.group.add(robot)
        const body = [
            box(7, 9, 9.6, STEEL, [ 0, 3, 0 ]), box(7.6, 2, 10.4, DARK, [ 0, - 2.4, 0 ]), box(7.4, 1.2, 10, ORANGE, [ 0, 6.8, 0 ]),
            box(0.6, 4.6, 5, DARK, [ - 3.5, 3, 0 ]), box(6, 12, 7, DARK, [ 0, - 9, 0 ]), tube(1.4, 1.8, 1.6, 8, DARK, [ 0, 8.2, 0 ])
        ]
        for(const s of [ - 1, 1 ])
        {
            body.push(part(new THREE.IcosahedronGeometry(2.5, 1), ORANGE, [ 0, 6.4, s * 6.4 ]), box(0.7, 0.5, 2.4, ORANGE, [ - 3.6, - 0.4, s * 3 ]))
            for(let i = 0; i < 3; i++)
                body.push(box(0.4, 0.3, 1.6, DARK, [ - 3.6, 5.2 - i * 0.7, s * 3.7 ]))
        }
        this.add(body, { parent: robot })
        this.core = this.addLight([ [ new THREE.OctahedronGeometry(1.35), CYAN ], [ new THREE.TorusGeometry(1.95, 0.14, 5, 22).rotateY(Math.PI / 2), CYAN ] ], robot)
        this.core.position.set(- 4, 3, 0)

        const head = this.head = new THREE.Group()
        head.position.set(- 0.4, 11, 0)
        robot.add(head)
        const pieces = [ box(5, 4.6, 6.6, STEEL, [ 0, 0, 0 ]), box(0.5, 3.6, 5.8, '#1d1721', [ - 2.6, 0, 0 ]), box(5.4, 0.8, 7, ORANGE, [ 0, 2.2, 0 ]) ]
        for(const s of [ - 1, 1 ])
            pieces.push(tube(0.9, 0.9, 0.8, 9, DARK, [ 0, 0, s * 3.6 ], [ Math.PI / 2, 0, 0 ]), tube(0.1, 0.14, 2.6, 6, DARK, [ 0.6, 3.6, s * 2 ], [ s * 0.25, 0, 0 ]))
        this.add(pieces, { parent: head })
        this.addLight([ [ new THREE.IcosahedronGeometry(0.32), RED ], [ new THREE.IcosahedronGeometry(0.32).translate(0, 0, - 4.6), RED ] ], head, 0.3).position.set(0.6, 4.9, 2.3)
        this.mood = 'angry'
        this.face = this.addBoard(5.4, 3.2, 270, (c, w, h) => { this.drawFace(c, w, h) }, { position: [ - 2.88, 0, 0 ], rotation: [ 0, - Math.PI / 2, 0 ], parent: head })

        // Arms that reach the whole roof
        const arm = [ box(1, 1.5, 1.5, STEEL, [ 0.5, 0, 0 ]), box(0.08, 2, 2, ORANGE, [ 0.25, 0, 0 ]), box(0.08, 2, 2, ORANGE, [ 0.75, 0, 0 ]) ]
        const fist = [ box(3.4, 2.6, 3.4, STEEL), box(3.8, 0.7, 3.8, ORANGE, [ 0, - 1, 0 ]), box(2.4, 0.6, 2.4, DARK, [ 0, 1.5, 0 ]) ]
        this.arms = [ - 1, 1 ].map(side => (
        {
            side, mesh: this.add(arm.map(geometry => geometry.clone())), fist: this.add(fist.map(geometry => geometry.clone())),
            shoulder: SHOULDER.clone().setZ(side * SHOULDER.z), rest: new THREE.Vector3(ROBOT - 6, 4.4, side * 10), place: new THREE.Vector3(), attack: null
        }))
    }

    drawFace(c, w, h)
    {
        c.fillStyle = '#1d1721'
        c.fillRect(0, 0, w, h)
        const colour = { angry: '#ff5a3c', hurt: '#ffe14a', off: '#6b5a86' }[this.mood]
        c.fillStyle = c.strokeStyle = colour
        c.lineWidth = 13
        c.lineCap = 'round'
        for(const s of [ - 1, 1 ])
        {
            const x = w / 2 + s * w * 0.24, y = h * 0.42
            c.beginPath()
            if(this.mood === 'angry')
            {
                c.moveTo(x - 30, y - 22 + (s > 0 ? 16 : - 6))
                c.lineTo(x + 30, y - 22 + (s > 0 ? - 6 : 16))
                c.lineTo(x + 24, y + 24)
                c.lineTo(x - 24, y + 24)
                c.fill()
            }
            else
            {
                c.moveTo(x - 20, y - 20)
                c.lineTo(x + 20, y + 20)
                c.moveTo(x + 20, y - 20)
                c.lineTo(x - 20, y + 20)
                c.stroke()
            }
        }
        c.lineWidth = 9
        c.beginPath()
        for(let i = 0; i <= 8; i++)
            c.lineTo(w * (0.3 + i * 0.05), h * 0.8 + (this.mood === 'off' ? 0 : i % 2 ? - 9 : 9))
        c.stroke()
    }

    setMood(mood)
    {
        if(this.mood === mood)
            return
        this.mood = mood
        this.face.redraw()
    }

    setCannons()
    {
        this.collide(CANNONS.map(([ x, z ]) => [ x + 3.4, 0, z, 1.8, 2, 1.8 ]))
        this.cannons = CANNONS.map(([ x, z ]) =>
        {
            this.add([ tube(1.2, 1.5, 0.9, 9, DARK, [ x + 3.4, 0.45, z ]), part(new THREE.CylinderGeometry(0.6, 0.85, 3.4, 9), ORANGE, [ x + 3.8, 2.1, z ], [ 0, 0, - 1 ]), part(new THREE.IcosahedronGeometry(1.05, 1), STEEL, [ x + 3.1, 1.5, z ]) ])
            const mark = this.addLight([ [ new THREE.RingGeometry(1.9, 2.3, 30).rotateX(- Math.PI / 2), GOLD ], [ new THREE.CircleGeometry(0.7, 3).rotateX(- Math.PI / 2), GOLD ] ])
            mark.position.set(x, 0.06, z)
            return { x, z, mark }
        })
        this.cell = this.addLight([ [ new THREE.OctahedronGeometry(0.75), CYAN ], [ new THREE.TorusGeometry(1.15, 0.06, 4, 20).rotateX(Math.PI / 2), GOLD ] ])
        this.cellMark = this.addLight([ [ new THREE.RingGeometry(1.5, 1.75, 28).rotateX(- Math.PI / 2), CYAN ], [ new THREE.BoxGeometry(0.14, 9, 0.14).translate(0, 4.5, 0), [ 0.2, 0.9, 1.5 ] ] ])
        this.shot = this.addLight([ [ new THREE.IcosahedronGeometry(0.8, 1), CYAN ], [ new THREE.IcosahedronGeometry(0.5, 1).translate(- 1, 0, 0), CYAN ] ])
    }

    setDangers()
    {
        this.marks = this.arms.map(() => this.addLight([ [ new THREE.RingGeometry(0.9, 1, 40).rotateX(- Math.PI / 2), RED ], [ new THREE.RingGeometry(0, 0.14, 12).rotateX(- Math.PI / 2), RED ] ]))
        this.wave = this.addLight([ [ new THREE.TorusGeometry(1, 0.05, 5, 40).rotateX(Math.PI / 2), GOLD ] ])
        const length = EDGE.right - EDGE.left
        this.beam = this.addLight([ [ new THREE.BoxGeometry(length, 0.2, 0.2), RED ], [ new THREE.BoxGeometry(length, 0.05, 1.1).translate(0, - 0.68, 0), [ 1.2, 0.12, 0.1 ] ] ])
        this.eye = this.addLight([ [ new THREE.BoxGeometry(1, 0.22, 0.22).translate(0.5, 0, 0), RED ] ])
    }

    /**
     * Rules
     */
    reset()
    {
        this.life = LIFE
        this.lives = HEARTS
        this.state = 'fight'
        this.rest = 3
        this.safe = 3
        this.shake = 0
        this.cellIndex = 0
        this.isCarrying = false
        this.fire = null
        this.laser = null
        this.fall = 0
        this.last = null
        this.setMood('angry')
        for(const arm of this.arms)
        {
            arm.attack = null
            arm.place.copy(arm.rest)
        }
        for(const mesh of [ ...this.marks, this.wave, this.beam, this.eye, this.shot ])
            mesh.visible = false
        this.show()
        this.say('GLITCH', 2)
    }

    stop()
    {
        this.hearts.textContent = ''
    }

    get stage()
    {
        return this.life > 4 ? 0 : this.life > 2 ? 1 : 2
    }

    show()
    {
        this.worlds.setGoal(this.state !== 'fight' ? 'GLITCH is switched off' : this.isCarrying ? 'Ride onto a golden ring to fire the cannon' : 'Pick up the blue energy cell', LIFE - this.life, LIFE)
        this.hearts.textContent = this.state === 'fight' ? '♥'.repeat(this.lives) + '♡'.repeat(HEARTS - this.lives) : ''
        this.hearts.setAttribute('aria-label', `${this.lives} lives`)
    }

    hurt()
    {
        if(this.safe > 0 || this.state !== 'fight')
            return
        this.safe = 1.8
        this.lives--
        const { world, haptics, player } = this.game
        world.arena.hud.replay('flash')
        haptics?.play('crash')
        this.sound('hitMetal', 60, player.position)
        if(this.lives > 0)
        {
            this.say('Hit!')
            return this.show()
        }
        // Again, from the start of this part of the fight
        this.lives = HEARTS
        this.life = Math.ceil(this.life / 2) * 2
        this.isCarrying = false
        this.rest = 3.5
        this.safe = 4
        this.laser = null
        this.worlds.flash()
        this.say('Try again', 2)
        this.worlds.place()
        this.show()
    }

    hitRobot()
    {
        this.life--
        this.shake = 1
        this.setMood('hurt')
        const { x, y, z } = this.robot.position
        this.game.world.fireballs.create(this.at(x - 4, y + 3, z), 5, 5, 0, Infinity)
        this.sound('hitMetal', 90, this.game.player.position)
        this.burst('spark', x - 5, y + 3, z, 26, 14, 9)
        this.rest = Math.max(this.rest, 1.4)
        if(this.life > 0)
        {
            this.say([ 'One more!', 'It is angry now!', 'Hit!', 'It is overheating!', 'Hit!' ][this.life - 1])
            gsap.delayedCall(0.9, () => { if(this.life > 0) this.setMood('angry') })
            this.cellIndex = (this.cellIndex + 1) % CELLS.length
            return this.show()
        }
        this.state = 'over'
        this.setMood('off')
        this.laser = null
        for(const arm of this.arms)
            arm.attack = null
        this.show()
        this.say('You did it!', 3)
    }

    attack(bike)
    {
        const { stage } = this
        const choices = stage === 0 ? [ 'slam' ] : stage === 1 ? [ 'slam', 'laser' ] : [ 'slam', 'laser', 'bombs' ]
        const kind = choices.filter(name => name !== this.last || choices.length === 1)[Math.floor(Math.random() * Math.max(1, choices.length - (this.last && choices.length > 1 ? 1 : 0)))]
        this.last = kind
        const { x: vx = 0, z: vz = 0 } = this.game.physicalVehicle.chassis.physical.body.linvel()
        const aim = (seconds, spread = 0) => [ clamp(bike.x - vx * seconds + (Math.random() - 0.5) * spread, EDGE.left + 3, EDGE.right - 3), clamp(bike.z - vz * seconds + (Math.random() - 0.5) * spread, - EDGE.side + 3, EDGE.side - 3) ]
        if(kind === 'slam')
        {
            const [ x, z ] = aim(0.55)
            const arm = this.arms.find(item => item.side === (z < 0 ? - 1 : 1))
            const start = (item, sx, sz, delay) => { item.attack = { time: - delay, duration: stage === 2 ? 1.15 : 1.4, x: sx, z: sz, isDown: false } }
            start(arm, x, z, 0)
            // Both hands at the end
            if(stage === 2)
                start(this.arms.find(item => item !== arm), ...aim(0.9, 8), 0.45)
            this.rest = stage === 2 ? 2.7 : 2.5
            this.sound('whistle', this.at(x, 1, z))
        }
        else if(kind === 'laser')
        {
            const side = Math.random() < 0.5 ? - 1 : 1
            this.laser = { time: 0, side, wait: 1.1, speed: stage === 2 ? 15 : 12.5 }
            this.rest = 1.1 + EDGE.side * 2 / this.laser.speed + 0.8
            this.sound('alarm', this.game.player.position.clone())
            this.say('Jump!', 1)
        }
        else
        {
            for(let i = 0; i < 3; i++)
            {
                const [ x, z ] = i ? aim(0.6, 18) : aim(0.7)
                const to = this.at(x, 0, z)
                gsap.delayedCall(i * 0.28, () =>
                {
                    if(this.worlds.current === this && this.state === 'fight')
                        this.game.world.arena.launch('bomb', this.at(ROBOT - 3, 11, (i - 1) * 3), to.x, to.z, { duration: 1.5, arc: 6, radius: 4.6 })
                })
            }
            this.rest = 2.9
        }
    }

    updateArms(delta, bike)
    {
        this.arms.forEach((arm, index) =>
        {
            const mark = this.marks[index]
            const { attack, place, rest, shoulder } = arm
            mark.visible = !!attack && !attack.isDown && attack.time > 0
            if(attack)
            {
                attack.time += delta
                const k = attack.time / attack.duration
                if(k > 0 && k < 1)
                {
                    mark.position.set(attack.x, 0.09, attack.z)
                    mark.scale.setScalar(4.6 * (0.55 + 0.45 * k) + Math.sin(attack.time * 24) * 0.1)
                }
                // Up over the place, then down at once
                if(k < 0.86)
                    place.lerp(this.aim ??= new THREE.Vector3(), 0).set(...[ [ attack.x, place.x ], [ 9, place.y ], [ attack.z, place.z ] ].map(([ to, now ]) => k < 0 ? now : now + (to - now) * (1 - Math.exp(- delta * 7))))
                else if(k < 1)
                    place.y += (1.3 - place.y) * (1 - Math.exp(- delta * 26))
                else if(!attack.isDown)
                {
                    attack.isDown = true
                    place.set(attack.x, 1.3, attack.z)
                    this.wave.position.set(attack.x, 0.3, attack.z)
                    this.waveTime = 0
                    this.sound('hitBrick', 90, this.at(attack.x, 0, attack.z))
                    this.burst('dust', attack.x, 0.5, attack.z, 22, 9, 4, 1.6)
                    this.game.haptics?.play('land')
                    const dx = bike.x - attack.x, dz = bike.z - attack.z, away = Math.hypot(dx, dz)
                    if(away < 4.8 && bike.y < 4)
                    {
                        const push = 9 / Math.max(0.6, away)
                        this.game.world.arena.pushPlayer(- dx * push, 6, - dz * push)
                        this.hurt()
                    }
                }
                else if(attack.time > attack.duration + 0.75)
                    arm.attack = null
            }
            else
            {
                const y = rest.y + Math.sin(this.time * 1.6 + index * 2) * 0.5
                place.set(...[ [ rest.x, place.x ], [ y, place.y ], [ rest.z, place.z ] ].map(([ to, now ]) => now + (to - now) * (1 - Math.exp(- delta * 3))))
            }
            arm.fist.position.copy(place).add(this.fallen)
            arm.mesh.position.copy(shoulder).add(this.fallen)
            const way = (this.way ??= new THREE.Vector3()).copy(place).sub(shoulder)
            arm.mesh.scale.x = way.length()
            arm.mesh.quaternion.setFromUnitVectors(this.axis ??= new THREE.Vector3(1, 0, 0), way.normalize())
        })

        if(this.waveTime !== null && this.waveTime < 0.5)
        {
            this.waveTime += delta
            this.wave.visible = this.waveTime < 0.5
            this.wave.scale.set(2 + this.waveTime * 18, 1 - this.waveTime, 2 + this.waveTime * 18)
        }
        else
            this.wave.visible = false
    }

    // Low beam from one side to the other: jump over it
    updateLaser(delta, bike)
    {
        const { laser, beam, eye } = this
        beam.visible = eye.visible = !!laser
        if(!laser)
            return
        laser.time += delta
        const isOn = laser.time > laser.wait
        const z = laser.side * (EDGE.side - 0.5 - Math.max(0, laser.time - laser.wait) * laser.speed)
        beam.position.set((EDGE.left + EDGE.right) / 2, 0.75, z)
        beam.scale.set(1, isOn ? 1 : 0.35, isOn ? 1 : 0.35)
        if(!isOn)
            beam.visible = laser.time * 8 % 1 < 0.6
        const from = (this.from ??= new THREE.Vector3()).copy(this.robot.position).add(this.head.position)
        from.x -= 3
        const way = this.way.set(EDGE.right, 0.75, z).sub(from)
        eye.position.copy(from)
        eye.scale.x = way.length()
        eye.quaternion.setFromUnitVectors(this.axis, way.normalize())
        if(isOn && Math.abs(bike.z - z) < 0.6 && bike.y < 1.7)
            this.hurt()
        if(laser.side * z < - EDGE.side + 0.5)
            this.laser = null
    }

    updateCell(delta, bike)
    {
        const { cell, cellMark, shot } = this
        const isOn = this.state === 'fight' && !this.fire
        cell.visible = isOn
        cellMark.visible = isOn && !this.isCarrying
        for(const { mark } of this.cannons)
        {
            mark.visible = isOn && this.isCarrying
            mark.scale.setScalar(1 + Math.sin(this.time * 6) * 0.07)
        }
        cell.rotation.y = this.time * 3
        if(isOn && !this.isCarrying)
        {
            const [ x, z ] = CELLS[this.cellIndex]
            cell.position.set(x, 1.5 + Math.sin(this.time * 3) * 0.2, z)
            cell.scale.setScalar(1)
            cellMark.position.set(x, 0.06, z)
            if(Math.hypot(bike.x - x, bike.z - z) < 2.1)
            {
                this.isCarrying = true
                this.sound('coin')
                this.burst('spark', x, 1, z, 12, 5, 6)
                this.show()
            }
        }
        else if(isOn)
        {
            cell.position.set(bike.x, bike.y + 2.1, bike.z)
            cell.scale.setScalar(0.6)
            const cannon = this.cannons.find(({ x, z }) => Math.hypot(bike.x - x, bike.z - z) < 2.6)
            if(cannon)
            {
                this.isCarrying = false
                this.fire = { time: 0, from: new THREE.Vector3(cannon.x + 5, 3, cannon.z) }
                this.sound('rocket')
                this.game.haptics?.play('boost')
                this.burst('flame', cannon.x + 5, 3, cannon.z, 14, 6, 4)
                this.show()
            }
        }

        shot.visible = !!this.fire
        if(this.fire)
        {
            this.fire.time += delta / 0.55
            const to = (this.to ??= new THREE.Vector3()).copy(this.robot.position).add(this.core.position)
            shot.position.lerpVectors(this.fire.from, to, Math.min(1, this.fire.time))
            this.game.world.effects.emit('flame', ...this.at(shot.position.x, shot.position.y, shot.position.z).toArray(), 0, 0, 0, 0.8)
            if(this.fire.time >= 1)
            {
                this.fire = null
                this.hitRobot()
            }
        }
    }

    // It breaks down and falls behind the roof
    updateFall(delta)
    {
        const before = this.fall
        this.fall += delta
        if(this.fall < 2.6 && Math.floor(this.fall / 0.32) !== Math.floor(before / 0.32))
        {
            const x = ROBOT - 3 - Math.random() * 2, y = 2 + Math.random() * 10, z = (Math.random() - 0.5) * 12
            this.game.world.explosiveCrates.sounds.explosions[0].play(this.at(x, y, z))
            this.game.world.fireballs.create(this.at(x, y, z), 5, 4, 0, Infinity)
        }
        if(this.fall > 4.4 && before <= 4.4)
            this.win()
    }

    async win()
    {
        const { Story } = await import('../Story.js')
        const story = this.game.story ??= new Story()
        this.worlds.complete(this, story.getContactCard())
        story.onBoss()
    }

    update(delta, bike)
    {
        this.time += delta
        this.safe -= delta
        this.shake = Math.max(0, this.shake - delta * 1.5)
        const drop = this.state === 'over' ? Math.pow(Math.max(0, this.fall - 2.2), 2) * 5 : 0
        this.fallen ??= new THREE.Vector3()
        this.fallen.set(drop * 0.12, - drop, 0)
        const isFar = drop > 60
        this.robot.visible = !isFar
        for(const { mesh, fist } of this.arms)
            mesh.visible = fist.visible = !isFar

        this.robot.position.set(ROBOT, 0.7 + Math.sin(this.time * 1.3) * 0.35, Math.sin(this.time * 40) * this.shake * 0.5).add(this.fallen)
        this.robot.rotation.z = - drop * 0.012 - this.shake * 0.08
        const look = clamp(Math.atan2(bike.z, ROBOT - bike.x), - 0.6, 0.6)
        this.head.rotation.y += (look - this.head.rotation.y) * Math.min(1, delta * 3)
        this.core.rotation.x = this.time * 1.4
        this.core.visible = this.state === 'fight' || this.fall * 9 % 1 < 0.5

        this.updateArms(delta, bike)
        this.updateLaser(delta, bike)
        this.updateCell(delta, bike)
        if(this.state === 'over')
            return this.updateFall(delta)
        this.rest -= delta
        if(this.rest <= 0 && !this.worlds.isMoving)
            this.attack(bike)
    }
}
