import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { attribute, mix, positionLocal, sin, texture, uv, vec3, vec4 } from 'three/tsl'
import { Game } from '../Game.js'
import { InteractivePoints } from '../InteractivePoints.js'
import { withTint, Worlds } from '../Worlds/Worlds.js'
import { box, tube } from './Props.js'
import { drawEntry } from '../../../../admin/wallArt.js'

// Next to the road, between the first island and the lighthouse. "rotation" is where it looks
export const WALL = { x: 95.5, z: - 4, rotation: 1.22 }
const FACE = { width: 10.4, height: 4.456, pixels: 1792, tall: 768, top: 124, columns: 8, rows: 4 }
const FLAGS = { count: 16, side: 4, width: 192, height: 160 }
const WOOD = '#a8573f', DARK = '#3a3046', STONE = '#6b5a78', CREAM = '#fff3e2'
const MINE_KEY = 'ride-wall', MINE = 6      // Left by this visitor and not approved yet: only seen here
const FRESH = 5        // Seconds between two looks, while somebody is near

/**
 * Signatures, stickers and small flags left by visitors. Only what the owner approved comes here.
 * Everything on the wall is one picture, all the flags are one object: two things to draw, however many visitors.
 */
export class VisitorWall
{
    constructor()
    {
        this.game = Game.getInstance()
        this.time = 0
        this.matrix = new THREE.Matrix4().makeRotationY(WALL.rotation).setPosition(WALL.x, 0, WALL.z)

        this.setWall()
        this.setFlags()
        this.setPoint()
        this.state = { wall: [], flags: [] }
        this.drawWall([])
        this.drawFlags([], new Map())
        this.look()

        for(const button of this.game.domElement.querySelectorAll('[data-wall]'))
            button.addEventListener('click', () => { button.blur(); this.game.menu.close(); this.open() })
        this.game.ticker.events.on('tick', () => { this.update() }, 14)
    }

    getCanvas(width, height, material)
    {
        const canvas = document.createElement('canvas')
        // Phones show fewer pixels: a smaller picture is quicker to send to the graphics card
        const size = this.game.quality.level === 1 ? 0.6 : 1
        canvas.width = Math.round(width * size)
        canvas.height = Math.round(height * size)
        const map = new THREE.CanvasTexture(canvas)
        map.colorSpace = THREE.SRGBColorSpace
        map.anisotropy = 4
        const context = canvas.getContext('2d')
        context.scale(size, size)
        return { canvas, context, map }
    }

    setWall()
    {
        const { width, height } = FACE
        const parts = [
            box(width + 0.5, 0.75, 0.9, STONE, [ 0, 0.3, 0 ]),
            ...Array.from({ length: 7 }, (_, i) => box(1.3, 0.36, 0.14, i % 2 ? '#7d6a8c' : '#5b4b69', [ (i - 3) * 1.55, 0.3, 0.42 ])),
            box(width + 0.1, height + 0.1, 0.24, DARK, [ 0, 0.7 + height / 2, 0 ]),
            // Planks behind
            ...Array.from({ length: 5 }, (_, i) => box(width, 0.72, 0.08, i % 2 ? WOOD : '#984c38', [ 0, 1.12 + i * 0.88, - 0.15 ])),
            box(width + 0.5, 0.2, 0.42, WOOD, [ 0, 0.72, 0.02 ]),
            box(width + 1, 0.22, 0.62, WOOD, [ 0, 0.82 + height, 0 ]),
            box(width + 0.5, 0.16, 0.46, '#c96b4c', [ 0, 1 + height, 0 ])
        ]
        for(const side of [ - 1, 1 ])
        {
            const x = side * (width / 2 + 0.2)
            parts.push(box(0.42, height + 0.9, 0.5, WOOD, [ x, 0.7 + height / 2, 0 ]), box(0.62, 0.26, 0.7, '#c96b4c', [ x, 1.28 + height, 0 ]), box(0.56, 0.9, 0.7, STONE, [ x, 0.4, 0 ]))
            // Pots with brushes
            parts.push(tube(0.24, 0.19, 0.4, 8, '#ff5a26', [ side * 5.9, 0.2, 0.75 ]), tube(0.02, 0.02, 0.6, 5, CREAM, [ side * 5.88, 0.55, 0.72 ], [ 0.12, 0, 0.15 ]), tube(0.02, 0.02, 0.6, 5, '#ffc52e', [ side * 5.95, 0.55, 0.78 ], [ - 0.1, 0, - 0.2 ]))
        }
        const mesh = new THREE.Mesh(withTint(mergeGeometries(parts).applyMatrix4(this.matrix)), this.game.world.biomes.material)
        mesh.castShadow = mesh.receiveShadow = true
        this.game.scene.add(mesh)

        this.face = this.getCanvas(FACE.pixels, FACE.tall)
        const material = Worlds.boardMaterial(this.face.map)
        material.hasFog = true
        const plane = new THREE.PlaneGeometry(width, height).translate(0, 0.7 + height / 2, 0.135).applyMatrix4(this.matrix)
        this.game.scene.add(new THREE.Mesh(plane, material))

        this.game.objects.add(null, {
            type: 'fixed', position: new THREE.Vector3(WALL.x, 2.8, WALL.z), rotation: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), WALL.rotation), friction: 0.4,
            colliders: [ { shape: 'cuboid', parameters: [ width / 2 + 0.45, 2.8, 0.45 ], category: 'object' } ]
        })
    }

    // Two rows of small flags, like a way in
    setFlags()
    {
        const { count, side, width, height } = FLAGS
        this.cloth = this.getCanvas(width * side, height * side)
        const pieces = []
        const paint = (geometry, u, v, w, h) =>
        {
            const { uv: at } = geometry.attributes
            for(let i = 0; i < at.count; i++)
                at.setXY(i, u + at.getX(i) * w, v + at.getY(i) * h)
        }
        for(let i = 0; i < count; i++)
        {
            const way = i % 2 ? 1 : - 1, step = i >> 1
            const x = way * (5.9 + (step % 2) * 0.5), z = 1.5 + step * 0.72, y = 1.62 + (step % 3) * 0.14
            const column = i % side, row = Math.floor(i / side)
            // Its corner of the picture. The pole takes its colour from the hem
            const flag = new THREE.PlaneGeometry(1.02, 0.85, 6, 1)
            paint(flag, column / side, 1 - (row + 1) / side, 1 / side, 1 / side)
            const sway = new Float32Array(flag.attributes.position.count)
            for(let k = 0; k < sway.length; k++)
                sway[k] = flag.attributes.position.getX(k) / 1.02 + 0.5
            flag.setAttribute('sway', new THREE.BufferAttribute(sway, 1))
            flag.translate(0.53, 0, 0)
            if(way < 0)
            {
                // Mirrored places, not mirrored pictures
                const { position, sway: s } = flag.attributes
                for(let k = 0; k < position.count; k++)
                {
                    position.setX(k, position.getX(k) - 1.06)
                    s.array[k] = 1 - s.array[k]
                }
            }
            flag.translate(x, y - 0.44, z)
            const pole = new THREE.CylinderGeometry(0.028, 0.034, y + 0.1, 5).toNonIndexed()
            pole.setIndex([ ...Array(pole.attributes.position.count).keys() ])
            pole.attributes.uv.array.forEach((_, k, array) => { array[k] = k % 2 ? 1 - (row + 0.004) / side : (column + 0.5) / side })
            pole.setAttribute('sway', new THREE.BufferAttribute(new Float32Array(pole.attributes.position.count), 1))
            pole.translate(x, (y + 0.1) / 2, z)
            pieces.push(flag, pole)
            this.perFlag ??= flag.index.count + pole.index.count
        }
        const geometry = mergeGeometries(pieces).applyMatrix4(this.matrix)
        const { fog, ticker } = this.game
        const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide })
        const wave = sin(ticker.elapsedScaledUniform.mul(5).sub(attribute('sway', 'float').mul(4)).add(positionLocal.x.mul(1.7))).mul(attribute('sway', 'float'))
        material.positionNode = positionLocal.add(vec3(wave.mul(0.09), wave.mul(0.03), wave.mul(0.09)))
        const light = wave.mul(0.12).add(0.96)
        material.outputNode = vec4(mix(texture(this.cloth.map, uv()).rgb.mul(light), fog.color, fog.strength), 1)
        material.hasFog = true
        this.flags = new THREE.Mesh(geometry, material)
        this.flags.frustumCulled = true
        geometry.computeBoundingSphere()
        this.game.scene.add(this.flags)
    }

    setPoint()
    {
        const place = new THREE.Vector3(0, 2, 3.4).applyMatrix4(this.matrix)
        this.place = place
        const point = this.game.interactivePoints.create(place, 'Sign the wall', InteractivePoints.ALIGN_RIGHT, InteractivePoints.STATE_CONCEALED, () => { this.open() })

        // It blinks until somebody is there
        let last = 1
        this.game.ticker.events.on('tick', () =>
        {
            if(!point.group.visible)
                return
            const isWaiting = point.state === InteractivePoints.STATE_CONCEALED
            const size = isWaiting ? 1.35 + Math.sin(this.game.ticker.elapsed * 5) * 0.45 : 1
            if(size === last)
                return
            last = size
            point.group.scale.setScalar(0.85 * size)
        }, 9)
    }

    async open()
    {
        const { WallPanel } = await import('../Wall/WallPanel.js')
        this.panel ??= new WallPanel(this)
        this.panel.show()
    }

    async look()
    {
        if(this.isLooking)
            return
        this.isLooking = true
        this.time = performance.now()
        try
        {
            const response = await fetch('/api/wall', { signal: AbortSignal.timeout(8000) })
            const state = response.ok ? await response.json() : null
            if(state && Array.isArray(state.wall) && Array.isArray(state.flags))
            {
                this.state = state
                await this.checkMine()
                await this.show()
            }
        }
        catch(error) {}
        this.isLooking = false
    }

    // What everybody sees and what only this visitor sees, painted only when something is new
    async show()
    {
        const isThere = ({ id }) => this.state.wall.some(entry => entry.id === id) || this.state.flags.some(entry => entry.id === id)
        const mine = this.getMine().filter(entry => !isThere(entry)).map(entry => ({ ...entry, isMine: true }))
        const wall = [ ...mine.filter(({ k }) => k !== 'flag'), ...this.state.wall ].slice(0, FACE.columns * FACE.rows)
        const flags = [ ...mine.filter(({ k }) => k === 'flag'), ...this.state.flags ].slice(0, FLAGS.count)
        const turn = this.turn = (this.turn ?? 0) + 1

        this.images ??= new Map()
        await Promise.all([ ...new Set(flags.map(({ s }) => s)) ].filter(code => /^[a-z-]{2,6}$/.test(code) && !this.images.has(code)).map(async (code) =>
        {
            const image = new Image()
            image.src = `ui/flags/${code}.webp`
            await image.decode().catch(() => {})
            this.images.set(code, image.naturalWidth ? image : null)
        }))
        await (this.font ??= document.fonts.load('700 40px "Amatic SC"').catch(() => {}))
        // Something newer came meanwhile
        if(turn !== this.turn)
            return

        const wallText = JSON.stringify(wall), flagText = JSON.stringify(flags)
        if(wallText !== this.wallText)
        {
            this.wallText = wallText
            this.drawWall(wall)
        }
        if(flagText !== this.flagText)
        {
            this.flagText = flagText
            this.drawFlags(flags, this.images)
        }
    }

    getMine()
    {
        if(this.mine)
            return this.mine
        try
        {
            const list = JSON.parse(localStorage.getItem(MINE_KEY))
            return this.mine = Array.isArray(list) ? list.filter(entry => entry && typeof entry.id === 'string' && typeof entry.n === 'string').slice(0, MINE) : []
        }
        catch(error) { return this.mine = [] }
    }

    // The visitor sees it at once. Everybody else does after the owner said yes, and a refused one goes away
    keepMine(entry)
    {
        this.setMine([ entry, ...this.getMine() ])
        this.show()
        this.isNew = true
    }

    // The answer of the server. Nothing: it was refused
    replaceMine(id, entry)
    {
        this.setMine(this.getMine().flatMap(item => item.id === id ? entry ? [ entry ] : [] : [ item ]))
        this.show()
    }

    setMine(list)
    {
        this.mine = list.slice(0, MINE)
        try { localStorage.setItem(MINE_KEY, JSON.stringify(this.mine.filter(({ id }) => !id.startsWith('new-')))) } catch(error) {}
    }

    // Approved ones come with the others, refused ones are gone
    async checkMine()
    {
        const asked = this.getMine().filter(({ id }) => !id.startsWith('new-')).map(({ id }) => id)
        if(!asked.length)
            return
        const response = await fetch(`/api/wall?mine=${asked.join()}`, { signal: AbortSignal.timeout(8000) })
        if(!response.ok)
            return
        const states = await response.json()
        const all = [ ...this.state.wall, ...this.state.flags ]
        this.setMine(this.getMine().filter(({ id }) => !asked.includes(id) || states[id] === 'waiting' || states[id] === 'shown' && !all.some(entry => entry.id === id)))
    }

    drawWall(wall)
    {
        const { pixels, tall, top, columns, rows } = FACE
        const { context } = this.face
        const back = context.createLinearGradient(0, 0, pixels, tall)
        back.addColorStop(0, '#3a3044')
        back.addColorStop(1, '#241c2c')
        context.fillStyle = back
        context.fillRect(0, 0, pixels, tall)
        context.fillStyle = '#ffffff0b'
        for(let i = 0; i < 8; i++)
            context.fillRect(0, top + i * 81, pixels, 3)
        context.fillStyle = '#c21515'
        context.fillRect(0, 0, pixels, top - 14)
        context.strokeStyle = '#ffceca66'
        context.lineWidth = 3
        context.strokeRect(12, 11, pixels - 24, top - 36)
        context.fillStyle = '#ffffff'
        context.textAlign = 'center'
        context.textBaseline = 'middle'
        context.font = '700 92px "Amatic SC", sans-serif'
        context.fillText('Visitor Wall', pixels / 2, top / 2 - 6)
        if(!wall.length)
        {
            context.fillStyle = '#ffceca'
            context.font = '700 110px "Amatic SC", sans-serif'
            context.fillText('Be the first to sign it', pixels / 2, top + (tall - top) / 2)
        }
        const width = pixels / columns, height = (tall - top) / rows
        wall.slice(0, columns * rows).forEach((entry, i) =>
        {
            // Put there by hand, never quite straight
            const turn = (parseInt(entry.id?.slice(0, 2), 16) / 255 - 0.5) * 0.14 || 0
            context.save()
            context.translate((i % columns + 0.5) * width, top + (Math.floor(i / columns) + 0.5) * height)
            context.rotate(turn)
            drawEntry(context, entry, - width * 0.44, - height * 0.45, width * 0.88, height * 0.9)
            if(entry.isMine)
            {
                context.fillStyle = '#ff5a26'
                context.fillRect(- width * 0.44, - height * 0.45, width * 0.5, 30)
                context.fillStyle = '#ffffff'
                context.textAlign = 'center'
                context.textBaseline = 'middle'
                context.font = '700 28px "Amatic SC", sans-serif'
                context.fillText('Only you see it', - width * 0.19, - height * 0.45 + 16)
            }
            context.restore()
        })
        this.face.map.needsUpdate = true
    }

    drawFlags(flags, images)
    {
        const { side, count } = FLAGS
        const { context: cloth } = this.cloth
        flags.slice(0, count).forEach((entry, i) =>
        {
            const w = FLAGS.width, h = FLAGS.height, x = i % side * w, y = Math.floor(i / side) * h
            cloth.fillStyle = CREAM
            cloth.fillRect(x, y, w, h)
            const image = images.get(entry.s)
            if(image)
                cloth.drawImage(image, x, y + 5, w, h * 0.72)
            cloth.fillStyle = '#2b2233'
            cloth.textAlign = 'center'
            cloth.textBaseline = 'middle'
            cloth.font = '700 38px "Amatic SC", sans-serif'
            cloth.fillText(entry.n, x + w / 2, y + h * 0.88, w * 0.92)
        })
        this.cloth.map.needsUpdate = true
        this.flags.geometry.setDrawRange(0, Math.min(flags.length, count) * this.perFlag)
        this.flags.visible = flags.length > 0
    }

    update()
    {
        // Back from the window: now they see it
        if(this.isNew && !this.game.isPanelOpen)
        {
            this.isNew = false
            this.game.world.confetti?.pop(this.place.clone())
        }
        if(performance.now() - this.time > FRESH * 1000 && this.game.player.position.distanceToSquared(this.place) < 900)
            this.look()
    }
}
