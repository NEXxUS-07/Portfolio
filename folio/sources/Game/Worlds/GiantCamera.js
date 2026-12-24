import * as THREE from 'three/webgpu'
import { World } from './World.js'
import { box, tube, ball, part } from '../World/Props.js'
import { clamp } from '../utilities/maths.js'

const PAGE = { x: 0, z: 0, width: 56, depth: 35 }
// Pixels of the page to metres: 2048 pixels for 56 metres
const K = PAGE.width / 2048

// What nobody should see on a screenshot: [ text, x, y, width ] in pixels of the page. The page is read from the start of the ride
const SECRETS = [
    [ 'password: hunter2', 150, 420, 400 ],
    [ 'card: 4242 4242 4242 4242', 150, 610, 560 ],
    [ 'me@private.example', 930, 420, 430 ],
    [ 'API key: demo-0000-1234', 930, 700, 520 ],
    [ '12 Secret Street', 150, 910, 380 ],
    [ 'balance: 1,204,000', 1450, 920, 430 ]
]

/**
 * NEXXSNAP: hide the private parts of a page as big as a square, then press the shutter.
 */
export default class GiantCamera extends World
{
    constructor(worlds, item)
    {
        super(worlds, item, [ 0, 0, 940 ], { spawn: [ - 35, 0, 0 ], fog: { near: 34, far: 118 }, progress: 0.07 })
    }

    async build()
    {
        this.addGround(96, 54)
        this.setDesk()
        this.setPage()
        this.setCamera()
        this.addExit(- 33, 15, '#ffb02e')
    }

    setDesk()
    {
        this.addEarth(96, 54, 6.75)
        this.addPlants({
            bushes: this.getHedge(100, 58),
            cherry: [ [ - 30, 32, 1.2 ], [ 22, - 33, 1.2 ], [ 56, 14, 1.4 ] ],
            birch: [ [ 8, 34, 1.3 ], [ - 8, - 33, 1.2 ], [ 55, - 16, 1.3 ], [ - 54, - 12, 1.2 ] ],
            oak: [ [ 32, 34, 1.2 ], [ - 36, - 33, 1.2 ], [ - 54, 14, 1.2 ] ]
        })

        const objects = []
        // Pencil, eraser, mug, sticky notes, paper clip
        objects.push(tube(0.9, 0.9, 26, 6, '#ffc93c', [ - 14, 0.85, 23 ], [ 0, 0.05, Math.PI / 2 ]), part(new THREE.ConeGeometry(0.9, 2.6, 6), '#f4d8b0', [ 0.3, 0.85, 22.3 ], [ 0, 0.05, - Math.PI / 2 ]), part(new THREE.ConeGeometry(0.32, 0.9, 6), '#2b2430', [ 1.2, 0.85, 22.26 ], [ 0, 0.05, - Math.PI / 2 ]), tube(0.95, 0.95, 1.5, 8, '#cbbfd6', [ - 27.6, 0.85, 23.68 ], [ 0, 0.05, Math.PI / 2 ]), tube(0.9, 0.9, 1.8, 8, '#ff8fa3', [ - 29.2, 0.85, 23.76 ], [ 0, 0.05, Math.PI / 2 ]))
        this.collide([ [ - 14, 0, 23, 30, 1.7, 1.7, 0.05 ] ])
        objects.push(box(6, 1.8, 3, '#ffffff', [ 16, 0.9, 23.5 ], [ 0, 0.3, 0 ]), box(3.2, 1.86, 3.06, '#4f8dff', [ 14.6, 0.92, 23.93 ], [ 0, 0.3, 0 ]))
        this.collide([ [ 16, 0, 23.5, 6, 1.8, 3, 0.3 ] ])
        const mug = [ - 26, - 23 ]
        objects.push(tube(3.6, 3.4, 7, 20, '#f2f2ff', [ mug[0], 3.5, mug[1] ]), tube(3.2, 3.2, 0.2, 20, '#5a3420', [ mug[0], 7, mug[1] ]), part(new THREE.TorusGeometry(1.9, 0.5, 7, 16), '#f2f2ff', [ mug[0] + 3.8, 3.6, mug[1] ]))
        this.collide([ [ ...[ mug[0], 0, mug[1] ], 6.6, 7, 6 ] ])
        for(let i = 0; i < 4; i++)
            objects.push(box(6, 0.25, 6, [ '#ffe45c', '#ffe88a', '#7fe0c0', '#ff9fc0' ][i], [ 4 + (i % 2) * 0.2, 0.13 + i * 0.25, - 23.2 ], [ 0, 0.12 + i * 0.09, 0 ]))
        this.add(objects)
    }

    setPage()
    {
        const top = 0.07
        this.add([ box(PAGE.width + 1.2, 0.12, PAGE.depth + 1.2, '#3a4356', [ 0, - 0.02, 0 ]) ], { shadow: false })
        this.addBoard(PAGE.width, PAGE.depth, this.game.quality.level === 1 ? 1536 : 2048, (c, w) =>
        {
            c.scale(w / 2048, w / 2048)
            const height = 1280
            c.fillStyle = '#ffffff'
            c.fillRect(0, 0, 2048, height)
            // Window
            c.fillStyle = '#dfe4ee'
            c.fillRect(0, 0, 2048, 120)
            for(const [ i, colour ] of [ '#ff6b5f', '#ffc044', '#46cf68' ].entries())
            {
                c.fillStyle = colour
                c.beginPath()
                c.arc(62 + i * 58, 60, 20, 0, 7)
                c.fill()
            }
            c.fillStyle = '#ffffff'
            c.beginPath()
            c.roundRect(260, 24, 1500, 72, 36)
            c.fill()
            c.fillStyle = '#5a6478'
            c.font = '700 38px Nunito, sans-serif'
            c.fillText('my-account.example', 310, 74)
            // Contents
            c.fillStyle = '#241c2c'
            c.font = '700 130px "Amatic SC", sans-serif'
            c.fillText('My account', 140, 280)
            c.fillStyle = '#c9d2e0'
            for(const [ x, y, width ] of [ [ 150, 500, 620 ], [ 150, 690, 600 ], [ 150, 740, 480 ], [ 930, 500, 420 ], [ 930, 550, 380 ], [ 930, 780, 480 ], [ 150, 990, 560 ], [ 150, 1040, 420 ], [ 930, 900, 380 ], [ 930, 950, 430 ], [ 930, 1000, 300 ], [ 1450, 1000, 400 ] ])
            {
                c.beginPath()
                c.roundRect(x, y, width, 26, 13)
                c.fill()
            }
            // Picture
            const sky = c.createLinearGradient(0, 220, 0, 760)
            sky.addColorStop(0, '#6f7dff')
            sky.addColorStop(1, '#ffb27a')
            c.fillStyle = sky
            c.beginPath()
            c.roundRect(1500, 220, 420, 520, 30)
            c.fill()
            c.fillStyle = '#ffe9a8'
            c.beginPath()
            c.arc(1750, 420, 62, 0, 7)
            c.fill()
            c.fillStyle = '#3d2f63'
            c.beginPath()
            c.moveTo(1500, 740)
            c.lineTo(1640, 520)
            c.lineTo(1740, 640)
            c.lineTo(1830, 560)
            c.lineTo(1920, 700)
            c.lineTo(1920, 740)
            c.fill()
            // Private things
            c.font = '800 46px Nunito, sans-serif'
            for(const [ text, x, y, width ] of SECRETS)
            {
                c.fillStyle = '#ffe1e1'
                c.beginPath()
                c.roundRect(x - 14, y - 52, width + 28, 78, 14)
                c.fill()
                c.strokeStyle = '#ff5a5a'
                c.lineWidth = 5
                c.stroke()
                c.fillStyle = '#c21f3a'
                c.fillText(text, x, y)
            }
        }, { position: [ 0, top, 0 ], rotation: [ - Math.PI / 2, 0, 0 ], glow: 0.92 })

        // The top of the page is on the left of the rider, like a sheet read from the side of the desk
        this.secrets = SECRETS.map(([ , x, y, width ]) =>
        {
            const w = width * K + 1.1, d = 2.5
            const item = { x: (x + width / 2) * K - PAGE.width / 2, z: (y - 13) * K - PAGE.depth / 2, w, d, k: 0, isDone: false }
            const cover = this.add([ box(w, 0.12, d, '#17121c', [ w / 2, 0.06, 0 ]) ], { shadow: false })
            cover.position.set(item.x - w / 2, top, item.z)
            item.cover = cover
            const frame = 0.1, red = [ 2.6, 0.35, 0.3 ]
            item.frame = this.addLight([ - 1, 1 ].flatMap(side => [
                [ new THREE.BoxGeometry(w + 0.7, frame, frame).translate(0, 0, side * (d / 2 + 0.35)), red ],
                [ new THREE.BoxGeometry(frame, frame, d + 0.7).translate(side * (w / 2 + 0.35), 0, 0), red ]
            ]))
            item.frame.position.set(item.x, 0.18, item.z)
            return item
        })

        // Corners of the picture, closing in when everything is hidden
        const corner = (sx, sz) => [ [ new THREE.BoxGeometry(5, 0.3, 0.5).translate(- sx * 2.25, 0, 0), [ 1.9, 1, 0.2 ] ], [ new THREE.BoxGeometry(0.5, 0.3, 5).translate(0, 0, - sz * 2.25), [ 1.9, 1, 0.2 ] ] ]
        this.corners = [ [ - 1, - 1 ], [ 1, - 1 ], [ 1, 1 ], [ - 1, 1 ] ].map(([ sx, sz ]) => ({ sx, sz, mesh: this.addLight(corner(sx, sz)) }))
    }

    setCamera()
    {
        const x = 41
        const pieces = [
            box(7, 11, 17, '#3d3350', [ x + 2, 6.4, 0 ]), box(7.2, 2.2, 17.2, '#ffb02e', [ x + 2, 2.6, 0 ]), box(4.4, 2.4, 6.4, '#3d3350', [ x + 2.4, 13, - 1 ]),
            box(0.3, 1.5, 3.4, '#cfefff', [ x + 0.1, 13.1, - 1 ]), box(2, 1, 2.4, '#ff5a4f', [ x + 2.4, 12.4, 5.6 ]), tube(0.9, 0.9, 1, 12, '#cbbfd6', [ x + 2.4, 12.4, - 6.6 ])
        ]
        const turn = [ 0, 0, Math.PI / 2 ]
        pieces.push(tube(5, 5, 2, 26, '#cbbfd6', [ x - 2.4, 6.8, 0 ], turn), tube(4.5, 4.5, 2.4, 26, '#211c2b', [ x - 3.4, 6.8, 0 ], turn), tube(3.6, 3.6, 0.3, 26, '#3a4a78', [ x - 4.6, 6.8, 0 ], turn), tube(2.3, 2.3, 0.3, 26, '#1b2347', [ x - 4.7, 6.8, 0 ], turn), ball(0.8, '#dff4ff', [ x - 4.7, 8.5, - 1.5 ], [ 0, 0, 0 ], [ 0.3, 1, 1 ]), ball(0.4, '#dff4ff', [ x - 4.7, 5.4, 1.2 ], [ 0, 0, 0 ], [ 0.3, 1, 1 ]))
        // Three legs would hide the button
        for(const side of [ - 1, 1 ])
            pieces.push(box(2, 1.4, 3, '#211c2b', [ x + 2, 0.7, side * 6 ]))
        this.add(pieces)
        this.collide([ [ x + 1.5, 0, 0, 8, 9, 17 ] ])

        // Shutter, big enough to park on
        const bx = this.button = { x: 32.5, z: 0 }
        this.add([ tube(4.1, 4.4, 0.22, 26, '#cbbfd6', [ bx.x, 0.11, 0 ]) ])
        this.shutter = this.add([ tube(3.3, 3.3, 0.4, 26, '#ff4a40', [ 0, 0.2, 0 ]), tube(2.6, 2.6, 0.06, 26, '#ff7a6c', [ 0, 0.42, 0 ]) ])
        this.shutter.position.set(bx.x, 0.08, 0)
        this.glow = this.addLight([ [ new THREE.TorusGeometry(4.25, 0.12, 6, 34).rotateX(Math.PI / 2), [ 2.4, 1.3, 0.25 ] ] ])
        this.glow.position.set(bx.x, 0.3, 0)

        // Files that come out
        this.files = [ [ 'PDF', '#ff5a4f' ], [ 'PNG', '#2fa8ff' ], [ 'HTML', '#ff9a2e' ] ].map(([ text, colour ], i) =>
        {
            const board = this.addBoard(3.4, 4.4, 256, (c, w, h) =>
            {
                c.fillStyle = '#ffffff'
                c.fillRect(0, 0, w, h)
                c.fillStyle = colour
                c.fillRect(0, h * 0.58, w, h * 0.42)
                c.fillStyle = '#ffffff'
                c.font = '800 84px Nunito, sans-serif'
                c.textAlign = 'center'
                c.fillText(text, w / 2, h * 0.87)
                c.fillStyle = '#d5dce8'
                for(let k = 0; k < 4; k++)
                    c.fillRect(34, 40 + k * 36, w - 68 - (k === 3 ? 70 : 0), 15)
            }, { rotation: [ 0, - Math.PI / 2, 0 ] })
            board.mesh.material.side = THREE.DoubleSide
            return { mesh: board.mesh, z: (i - 1) * 5 }
        })
    }

    reset()
    {
        this.isOver = false
        this.shot = null
        this.close = 0
        for(const secret of this.secrets)
        {
            secret.k = 0
            secret.isDone = false
        }
        for(const { mesh } of this.files)
            mesh.visible = false
        this.worlds.setGoal('Ride over the red boxes to hide the private parts', 0, this.secrets.length)
    }

    update(delta, bike)
    {
        this.time += delta
        for(const secret of this.secrets)
        {
            if(!secret.isDone && bike.y < 2.5 && Math.abs(bike.x - secret.x) < secret.w / 2 + 0.4 && Math.abs(bike.z - secret.z) < secret.d / 2 + 0.5)
            {
                secret.isDone = true
                const count = this.secrets.filter(item => item.isDone).length
                this.sound('coin')
                this.game.haptics?.play('land')
                this.say(count === this.secrets.length ? 'All hidden!' : 'Hidden')
                this.worlds.setGoal(count === this.secrets.length ? 'Now ride onto the red shutter button' : 'Ride over the red boxes to hide the private parts', count, this.secrets.length)
            }
            secret.k += ((secret.isDone ? 1 : 0) - secret.k) * Math.min(1, delta * 9)
            secret.cover.visible = secret.k > 0.01
            secret.cover.scale.x = Math.max(0.001, secret.k)
            secret.frame.visible = !secret.isDone
            secret.frame.position.y = 0.18 + Math.max(0, Math.sin(this.time * 4 + secret.x)) * 0.16
        }

        const isReady = this.secrets.every(secret => secret.isDone)
        this.close += ((isReady ? 1 : 0) - this.close) * Math.min(1, delta * 3)
        for(const { sx, sz, mesh } of this.corners)
            mesh.position.set(sx * (PAGE.width / 2 + 2.6 - this.close * 2), 0.35, sz * (PAGE.depth / 2 + 2.6 - this.close * 2))
        const isOn = Math.hypot(bike.x - this.button.x, bike.z - this.button.z) < 3.4 && bike.y < 2
        this.glow.visible = isReady && Math.sin(this.time * 7) > - 0.4
        this.shutter.position.y += ((isOn ? - 0.12 : 0.08) - this.shutter.position.y) * Math.min(1, delta * 14)
        if(isOn && !this.wasOn)
        {
            this.sound('click')
            if(!isReady)
                this.say('Hide the private parts first', 1.8)
        }
        this.wasOn = isOn

        if(isOn && isReady && !this.isOver)
        {
            this.isOver = true
            this.shot = 0
            this.worlds.flash()
            this.sound('discChange')
            this.game.haptics?.play('boost')
            this.worlds.setGoal('Saved as PDF, PNG and HTML', this.secrets.length, this.secrets.length)
            this.worlds.complete(this, {
                title: 'NEXXSNAP',
                text: 'My Chrome extension does this to real screenshots. Everything happens on the computer, so nothing private is sent anywhere.',
                facts: [ [ 'Edit', ' and draw on a screenshot' ], [ 'Redact', ' the private parts' ], [ 'Export', ' to PDF, PNG and HTML' ] ],
                link: 'https://github.com/NEXxUS-07/NEXXSNAP', label: 'See it on GitHub'
            })
        }
        if(this.shot !== null)
        {
            this.shot += delta
            this.files.forEach(({ mesh, z }, i) =>
            {
                const k = clamp(this.shot * 1.1 - i * 0.25, 0, 1)
                const ease = 1 - (1 - k) ** 3
                mesh.visible = k > 0
                mesh.position.set(37 - ease * 13, 6.8 - ease * 2.6 + Math.sin(this.time * 2 + i) * 0.25, z * ease)
                mesh.scale.setScalar(0.2 + ease * 0.8)
                mesh.rotation.y = - Math.PI / 2 + (1 - ease) * 5
            })
        }
    }
}
