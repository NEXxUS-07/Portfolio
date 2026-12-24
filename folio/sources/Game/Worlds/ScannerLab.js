import * as THREE from 'three/webgpu'
import { World, textLines } from './World.js'
import { box, tube, ball, part } from '../World/Props.js'
import { clamp } from '../utilities/maths.js'

const TONES = [ '#f7dac6', '#e6b592', '#cc9468', '#a56c3d', '#734729', '#412819' ]
const ROMAN = [ 'I', 'II', 'III', 'IV', 'V', 'VI' ]
const SCAN = 1.15           // Seconds on a sample
const TEAL = [ 0.15, 1.9, 1.55 ], OFF = [ 0.16, 0.24, 0.3 ]

// Cold to hot, like the maps that show where the model looked
const heat = (k) => new THREE.Color().setHSL(0.66 * (1 - k), 0.95, 0.5)

/**
 * SkinFair AI: scan a sample of each skin type, then ride through the scanner.
 */
export default class ScannerLab extends World
{
    constructor(worlds, item)
    {
        super(worlds, item, [ 0, 0, 720 ], { spawn: [ - 29, 0, 0 ], fog: { near: 30, far: 105 }, progress: 0.07 })
    }

    async build()
    {
        this.addGround(76, 46)
        this.setRoom()
        this.setPads()
        this.setScanner()
        this.addExit(- 24, - 9, '#2fe0c0')
    }

    setRoom()
    {
        this.addEarth(76, 46)
        const floor = []
        // The way to the scanner
        for(let x = - 26; x < 20; x += 4)
            floor.push(part(new THREE.ConeGeometry(0.75, 1.5, 3), '#ffd9a0', [ x, 0.012, 0 ], [ 0, 0, - Math.PI / 2 ], [ 0.008, 0.8, 1 ]))
        this.add(floor, { shadow: false })

        const pieces = []
        this.addPlants({
            bushes: [ ...this.getHedge(80, 50), [ - 12, - 17, 1.3 ], [ 6, 19, 1.4 ], [ - 15, 20, 1.2 ], [ 27, 14, 1.2 ] ],
            cherry: [ [ - 30, - 19, 1 ], [ 2, - 21, 0.9 ], [ 30, 20, 1 ], [ - 10, 21, 0.9 ], [ 47, 9, 1.2 ], [ 47, - 12, 1.1 ] ],
            birch: [ [ - 44, 10, 1.1 ], [ 6, 30, 1.2 ], [ 40, - 27, 1.2 ], [ - 20, 30, 1 ], [ - 44, - 16, 1.2 ] ],
            oak: [ [ 24, - 30, 1.2 ], [ - 14, - 30, 1.1 ], [ 26, 31, 1.2 ] ]
        })

        // Microscope
        const scope = (x, z, turn) =>
        {
            const c = Math.cos(turn), s = Math.sin(turn)
            const at = (a, y, b) => [ x + a * c + b * s, y, z - a * s + b * c ]
            pieces.push(
                box(6, 0.8, 4.4, '#574a66', at(0, 0.4, 0), [ 0, turn, 0 ]), box(1.3, 7, 1.6, '#efe3d2', at(- 2, 4, 0), [ 0, turn, 0 ]),
                box(4.6, 0.4, 3.4, '#7d6f8f', at(0.4, 3, 0), [ 0, turn, 0 ]), box(3.6, 1.3, 1.6, '#efe3d2', at(- 0.4, 7.6, 0), [ 0, turn, 0 ]),
                tube(0.75, 0.75, 2.2, 10, '#29b8a2', at(0.9, 6.2, 0)), tube(0.5, 0.35, 1, 10, '#574a66', at(0.9, 4.7, 0)),
                tube(0.62, 0.62, 2.6, 10, '#574a66', at(0.1, 9.2, 0), [ 0, turn, 0.5 ]), tube(0.8, 0.8, 0.5, 10, '#29b8a2', at(- 0.6, 10.4, 0), [ 0, turn, 0.5 ])
            )
            this.collide([ [ x, 0, z, 6, 3, 4.4, turn ] ])
        }
        scope(- 20, - 17, - 0.5)
        scope(18, 17.5, 2.4)

        // Test tubes
        const COLOURS = [ '#ff7f9f', '#ffc64d', '#6fdc8c', '#5fb8ff', '#b78cff' ]
        for(let i = 0; i < 5; i++)
        {
            const x = 13 + i * 2.3, z = - 18.5
            pieces.push(tube(0.75, 0.75, 3.2, 10, COLOURS[i], [ x, 2.3, z ]), ball(0.75, COLOURS[i], [ x, 0.75, z ]), tube(0.8, 0.8, 1.3, 10, '#ffffff', [ x, 4.5, z ]), tube(0.95, 0.95, 0.3, 10, '#ffffff', [ x, 5.2, z ]))
        }
        pieces.push(box(12.6, 0.4, 2.4, '#c9a27a', [ 17.6, 2.9, - 18.5 ]), box(0.5, 3, 2.4, '#a87f58', [ 11.6, 1.5, - 18.5 ]), box(0.5, 3, 2.4, '#a87f58', [ 23.6, 1.5, - 18.5 ]))
        this.collide([ [ 17.6, 0, - 18.5, 12.6, 3, 2.4 ] ])

        // Dishes
        for(const [ x, z, colour ] of [ [ - 32, 15, '#ff9fb4' ], [ - 26.5, 18, '#9fe3c4' ], [ 30, - 17, '#ffd98a' ] ])
            pieces.push(tube(2.4, 2.2, 0.55, 20, '#ffffff', [ x, 0.28, z ]), tube(2.1, 2.1, 0.1, 20, colour, [ x, 0.56, z ]), ball(0.4, '#ffffff', [ x + 0.7, 0.6, z ], [ 0, 0, 0 ], [ 1, 0.35, 1 ]), ball(0.6, '#ffffff', [ x - 0.6, 0.6, z + 0.5 ], [ 0, 0, 0 ], [ 1, 0.3, 1 ]))

        // Phone, for the pictures people take themselves
        pieces.push(box(0.7, 9, 4.8, '#241c2c', [ - 8, 4.9, - 19.5 ], [ 0, - Math.PI / 2 + 0.25, 0 ]))
        this.collide([ [ - 8, 0, - 19.5, 0.8, 8, 4.8, - Math.PI / 2 + 0.25 ] ])
        this.add(pieces)
        this.addBoard(4.3, 8.2, 512, (c, w, h) =>
        {
            c.fillStyle = '#1d1721'
            c.fillRect(0, 0, w, h)
            c.fillStyle = '#e6b592'
            c.fillRect(36, 120, w - 72, 400)
            c.fillStyle = '#7a4326'
            c.beginPath()
            c.ellipse(w / 2, 320, 84, 66, 0.4, 0, 7)
            c.fill()
            c.strokeStyle = '#2fe0c0'
            c.lineWidth = 10
            c.strokeRect(w / 2 - 130, 205, 260, 230)
            c.fillStyle = '#ffffff'
            c.textAlign = 'center'
            c.font = '700 72px "Amatic SC", sans-serif'
            c.fillText('Phone photos', w / 2, 76)
            c.font = '700 44px Nunito, sans-serif'
            c.fillText('before', w * 0.28, 620)
            c.fillText('now', w * 0.72, 620)
            c.font = '800 84px Nunito, sans-serif'
            c.fillStyle = '#ff8f8f'
            c.fillText('7.5%', w * 0.28, 720)
            c.fillStyle = '#2fe0c0'
            c.fillText('42.6%', w * 0.71, 720)
            c.fillStyle = '#ffffff'
            c.font = '700 36px Nunito, sans-serif'
            c.fillText('accuracy on the SCIN set', w / 2, 810)
        }, { position: [ - 8 + Math.sin(0.25) * 0.37, 4.95, - 19.5 + Math.cos(0.25) * 0.37 ], rotation: [ 0, 0.25, 0 ] })
    }

    setPads()
    {
        const base = [], spots = []
        this.pads = TONES.map((tone, i) =>
        {
            const x = - 17 + i * 6.6, z = i % 2 ? 9 : - 9
            base.push(tube(3.1, 3.3, 0.14, 26, '#574a66', [ x, 0.07, z ]), tube(2.75, 2.75, 0.06, 26, tone, [ x, 0.16, z ]))
            const dark = '#' + new THREE.Color(tone).multiplyScalar(0.42).getHexString()
            for(const [ dx, dz, r ] of [ [ 0.1, 0, 0.75 ], [ 0.7, 0.35, 0.5 ], [ - 0.5, 0.4, 0.45 ], [ 0.1, - 0.6, 0.4 ] ])
                spots.push(ball(r, dark, [ x + dx, 0.17, z + dz ], [ 0, 0, 0 ], [ 1, 0.08, 1 ]))

            const map = new THREE.RingGeometry(0.02, 2.7, 26, 9)
            map.rotateX(- Math.PI / 2)
            const { position } = map.attributes, colours = []
            for(let k = 0; k < position.count; k++)
            {
                const px = position.getX(k), pz = position.getZ(k)
                const c = heat(clamp(1.12 - Math.hypot(px - 0.2, (pz - 0.1) * 1.15) / 2.35, 0, 1))
                colours.push(c.r * 1.25, c.g * 1.25, c.b * 1.25)
            }
            map.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3))
            const heatmap = this.addLight([ [ map, null ] ])
            heatmap.position.set(x, 0.215, z)
            const ring = this.addLight([ [ new THREE.TorusGeometry(2.95, 0.09, 6, 30).rotateX(Math.PI / 2), TEAL ] ])
            ring.position.set(x, 0.2, z)
            const label = this.addBoard(2.2, 1.1, 256, (c, w, h) =>
            {
                c.fillStyle = '#574a66'
                c.fillRect(0, 0, w, h)
                c.fillStyle = '#ffffff'
                c.textAlign = 'center'
                c.textBaseline = 'middle'
                c.font = '800 62px Nunito, sans-serif'
                c.fillText(`Type ${ROMAN[i]}`, w / 2, h / 2 + 4)
            }, { position: [ x, 1.35, z + Math.sign(z) * 3.6 ], rotation: [ 0, z < 0 ? - 0.55 : - Math.PI + 0.55, 0 ] })
            label.mesh.material.side = THREE.DoubleSide
            base.push(box(0.12, 0.9, 0.12, '#574a66', [ x, 0.45, z + Math.sign(z) * 3.65 ]))
            return { x, z, ring, heatmap, k: 0, isDone: false }
        })
        this.add(base)
        this.add(spots, { shadow: false })
    }

    setScanner()
    {
        const x = 25
        const pieces = []
        for(const side of [ - 1, 1 ])
            pieces.push(box(3.6, 6.6, 1.5, '#efe3d2', [ x, 3.3, side * 4.6 ]), box(3.8, 0.8, 2, '#574a66', [ x, 0.4, side * 4.6 ]), box(3.75, 0.5, 1.6, '#29b8a2', [ x, 5.6, side * 4.6 ]))
        pieces.push(box(3.6, 1.7, 10.7, '#efe3d2', [ x, 7.2, 0 ]), box(3.8, 0.4, 10.9, '#29b8a2', [ x, 8.2, 0 ]))
        // Stand of the screen
        pieces.push(box(0.6, 9.4, 16.8, '#574a66', [ 36.5, 6.4, 0 ]), box(1, 2, 2, '#574a66', [ 36.6, 1, - 5 ]), box(1, 2, 2, '#574a66', [ 36.6, 1, 5 ]))
        this.add(pieces)
        this.collide([ [ x, 0, - 4.6, 3.6, 7, 1.7 ], [ x, 0, 4.6, 3.6, 7, 1.7 ], [ 36.5, 0, 0, 1, 9, 16 ] ])

        const frame = (colour) => [ [ new THREE.BoxGeometry(0.2, 5.8, 0.14).translate(x - 1.9, 3.3, - 3.78), colour ], [ new THREE.BoxGeometry(0.2, 5.8, 0.14).translate(x - 1.9, 3.3, 3.78), colour ], [ new THREE.BoxGeometry(0.2, 0.14, 7.6).translate(x - 1.9, 6.25, 0), colour ] ]
        this.gate_ = { off: this.addLight(frame(OFF)), on: this.addLight(frame(TEAL)), x }
        // Curtain of light that goes up and down
        const lines = Array.from({ length: 5 }, (_, i) => [ new THREE.BoxGeometry(0.06, 0.06, 7.4).translate((i - 2) * 0.55, i * 0.05, 0), TEAL ])
        this.curtain = this.addLight(lines)
        this.curtain.position.set(x, 1, 0)

        this.screen = this.addBoard(16, 8.6, 1024, (c, w, h) => { this.drawScreen(c, w, h) }, { position: [ 36.15, 6.5, 0 ], rotation: [ 0, - Math.PI / 2, 0 ], glow: 1.05 })
    }

    drawScreen(c, w, h)
    {
        c.fillStyle = '#1d1721'
        c.fillRect(0, 0, w, h)
        c.fillStyle = '#ffffff'
        c.textBaseline = 'alphabetic'
        const done = this.pads.filter(pad => pad.isDone).length
        if(this.isOver)
        {
            c.font = '700 96px "Amatic SC", sans-serif'
            c.fillText('SkinFair AI', 56, 96)
            c.fillStyle = '#2fe0c0'
            c.font = '800 170px Nunito, sans-serif'
            c.fillText('77.4%', 48, 280)
            c.fillStyle = '#ffffff'
            c.font = '700 38px Nunito, sans-serif'
            textLines(c, 'balanced accuracy on 1,503 images it had never seen', 560, 200, 420, 48)
            c.fillText('Fair for every skin type', 56, 380)
            c.font = '700 30px Nunito, sans-serif'
            c.fillStyle = '#ffceca'
            c.fillText('AUROC from 0.77 to 0.90 across the Fitzpatrick types', 56, 426)
        }
        else
        {
            c.font = '700 96px "Amatic SC", sans-serif'
            c.fillText(done === 6 ? 'Ride through the scanner' : 'Skin types checked', 56, 100)
            c.font = '700 34px Nunito, sans-serif'
            c.fillStyle = '#ffceca'
            c.fillText(done === 6 ? 'All the samples are in' : 'A model is only fair if it was tested on everyone', 56, 156)
        }
        TONES.forEach((tone, i) =>
        {
            const x = 56 + i * 154, y = h - 100
            const pad = this.pads[i]
            c.fillStyle = tone
            c.beginPath()
            c.roundRect(x, y - (this.isOver ? 0 : 160), 134, this.isOver ? 60 : 160, 16)
            c.fill()
            if(!this.isOver)
            {
                c.fillStyle = '#ffffff'
                c.font = '800 34px Nunito, sans-serif'
                c.textAlign = 'center'
                c.fillText(ROMAN[i], x + 67, y + 48)
                c.textAlign = 'left'
            }
            if(pad.isDone)
            {
                c.strokeStyle = this.isOver ? '#ffffff' : '#2fe0c0'
                c.lineWidth = this.isOver ? 9 : 18
                c.lineCap = c.lineJoin = 'round'
                const cx = x + 67, cy = this.isOver ? y + 30 : y - 80, r = this.isOver ? 13 : 34
                c.shadowColor = '#000000'
                c.shadowBlur = 8
                c.beginPath()
                c.moveTo(cx - r, cy)
                c.lineTo(cx - r * 0.25, cy + r * 0.75)
                c.lineTo(cx + r * 1.1, cy - r * 0.8)
                c.stroke()
                c.shadowBlur = 0
            }
        })
    }

    reset()
    {
        this.isOver = false
        for(const pad of this.pads)
        {
            pad.k = pad.shown = 0
            pad.isDone = false
        }
        this.screen.redraw()
        this.worlds.setGoal('Ride onto each skin sample and hold still while it is scanned', 0, 6)
    }

    update(delta, bike)
    {
        this.time += delta
        let done = 0
        for(const pad of this.pads)
        {
            const isOn = !pad.isDone && Math.hypot(bike.x - pad.x, bike.z - pad.z) < 2.9
            pad.k = pad.isDone ? 1 : clamp(pad.k + (isOn ? delta / SCAN : - delta), 0, 1)
            if(isOn && !pad.wasOn)
                this.sound('click')
            pad.wasOn = isOn
            if(isOn && pad.k === 1)
            {
                pad.isDone = true
                this.sound('coin')
                this.burst('spark', pad.x, 0.6, pad.z, 14, 5, 7)
                this.game.haptics?.play('land')
                this.screen.redraw()
                const count = this.pads.filter(item => item.isDone).length
                this.say(count === 6 ? 'All skin types checked!' : `Type ${ROMAN[this.pads.indexOf(pad)]} checked`)
                this.worlds.setGoal(count === 6 ? 'Now ride through the big scanner' : 'Ride onto each skin sample and hold still while it is scanned', count, 6)
            }
            pad.shown += ((pad.isDone ? 1 : 0) - pad.shown) * Math.min(1, delta * 5)
            pad.heatmap.visible = pad.shown > 0.02
            pad.heatmap.scale.set(pad.shown, 1, pad.shown)
            // The ring goes up and down around the bike
            pad.ring.position.y = 0.2 + (pad.k > 0 && !pad.isDone ? (0.5 - Math.cos(pad.k * Math.PI * 4) * 0.5) * 2.3 : 0)
            pad.ring.scale.setScalar(pad.isDone ? 1 : 1 + Math.sin(this.time * 3 + pad.x) * 0.025)
            done += pad.isDone ? 1 : 0
        }

        const isReady = done === 6
        this.gate_.on.visible = isReady
        this.gate_.off.visible = !isReady
        this.curtain.visible = isReady
        this.curtain.position.y = 3.1 + Math.sin(this.time * 1.9) * 2.7
        if(isReady && !this.isOver && Math.abs(bike.x - this.gate_.x) < 1.6 && Math.abs(bike.z) < 3.9)
        {
            this.isOver = true
            this.screen.redraw()
            this.worlds.flash()
            this.worlds.setGoal('Done. Ride on, or go back through the door', 6, 6)
            this.worlds.complete(this, {
                title: 'SkinFair AI',
                text: 'My final-year project looks at photos of skin and is checked on every skin type, not only the light ones.',
                facts: [ [ '77.4%', ' balanced accuracy on 1,503 held-out images' ], [ '61.4%', ' melanoma recall, up from 32.5%' ], [ '4 models', ' together: EfficientNet, DINOv2, CLIP, PanDerm' ] ],
                link: '/reading.html#case1', label: 'Read the case study'
            })
        }
    }
}
