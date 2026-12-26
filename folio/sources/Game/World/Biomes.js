import { lockCars } from '../../data/presets.js'
import * as THREE from 'three/webgpu'
import { attribute, float, texture, uv, vertexColor } from 'three/tsl'
import { Game } from '../Game.js'
import { InteractivePoints } from '../InteractivePoints.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'
import { layout, ramps, signs } from '../../data/biomes.js'
import { props, buildProp, hasWood } from './Props.js'
import { buildTree, whenTrees } from './WildTrees.js'
import { getLeafMaterial, loadPictures, getRockMaterial } from './Wild.js'
import { buildScan, getScanMaterial, getWoodMaterial, isScanned, whenScans } from './Scans.js'
import { loadCars } from './Cars.js'
import { remapClamp } from '../utilities/maths.js'

const up = new THREE.Vector3(0, 1, 0)
const PEAK_TREES = [ 'fir', 'gum', 'pine', 'snag' ]

// The desert, the snow land, and everything the owner adds from /admin
export class Biomes
{
    static COINS_KEY = 'ride-coins'

    constructor()
    {
        this.game = Game.getInstance()
        this.groups = []
        this.dynamics = []
        this.triggers = []
        this.swingers = []
        this.swinging = new Set()
        this.swing = new THREE.Quaternion()
        this.arenaRecords = []      // Bombs and traps, see Arena.js
        this.near = []
        this.nearCenter = new THREE.Vector3(Infinity, 0, 0)
        this.dummy = new THREE.Object3D()
        this.lastBiome = null

        this.material = new MeshDefaultMaterial({ colorNode: vertexColor().rgb.mul(attribute('tint', 'vec3')) })
        this.glowMaterial = new THREE.MeshBasicNodeMaterial()
        this.glowMaterial.colorNode = vertexColor().rgb.mul(2.2)

        this.setSounds()

        this.addItems(layout.map(([ type, x, z, rotation, scale ]) => ({ type, x, z, rotation, scale })))
        this.addItems(signs)
        this.addItems(ramps)
        this.coinGoal = new THREE.Vector3()
        this.setCoins()
        this.setDetail()
        this.loadOwnerItems()

        this.game.ticker.events.on('tick', () => { this.update() }, 10)
    }

    setSounds()
    {
        const register = (group, file, volume, options = {}) => this.game.audio.register({ group, path: `sounds/ride/${file}.mp3`, volume, ...options })
        const hit = (group, files, volume, low = 3) =>
        {
            for(const file of files)
                register(group, file, volume, {
                    positions: new THREE.Vector3(), distanceFade: 25,
                    onPlay: (item, force = 10, position = null) =>
                    {
                        if(position)
                            item.positions[0].copy(position)
                        item.volume = volume * remapClamp(force, low, 18, 0.15, 1)
                        item.rate = 0.88 + Math.random() * 0.24
                    }
                })
        }

        for(let i = 0; i < 8; i++)
            register(`note${i}`, `note${i}`, 0.55, { antiSpam: 0.05 })
        register('bounce', 'bounce', 0.6)
        register('boostPad', 'boost', 0.5)
        register('fanfare', 'fanfare', 0.6)
        register('coin', 'coin', 0.4, { antiSpam: 0.03, onPlay: (item) => { item.rate = 1 + Math.min(this.coins.streak, 10) * 0.06 } })
        hit('snowHit', [ 'snow0', 'snow1', 'snow2' ], 0.8)
        hit('squeak', [ 'squeak0', 'squeak1', 'squeak0' ], 0.35)
        hit('ballHit', [ 'ball0', 'ball1', 'ball0' ], 0.6)

        // Loops follow the region, the speed and the ground
        const loop = (file, volume) => register(file, file, 0, { autoplay: true, loop: true, onPlaying: (item) => { const wanted = volume(); if(Number.isFinite(wanted)) item.volume += (wanted - item.volume) * 0.08 } })
        const riding = () => this.game.physicalVehicle.wheels.inContactCount > 0 ? remapClamp(this.game.physicalVehicle.xzSpeed, 1, 18, 0, 1) : 0
        const biome = (name) => this.game.weather.biomes[name].strength
        loop('loopDesert', () => biome('desert') * 0.35)
        loop('loopSandRide', () => riding() * (0.12 + biome('desert') * 0.18))
        // Air around the helmet
        loop('loopRush', () => Math.pow(remapClamp(this.game.physicalVehicle.xzSpeed, 4, 26, 0, 1), 1.6) * 0.34)
    }

    // Items are { type, x, z, rotation, scale, title, text, link, image }
    addItems(items)
    {
        const byGroup = new Map()
        for(const source of items)
        {
            const [ type, level = 0 ] = source.type.split('@')
            const prop = props[type]
            if(!prop || type === 'puddle')      // The ground has its own water there
                continue
            const key = `${type}${source.x > 100 ? 'desert' : 'home'}`
            if(!byGroup.has(key))
                byGroup.set(key, { type, prop, items: [] })
            const scale = source.scale || 1
            const { terrain, water } = this.game
            // Stones stand on the lowest of the ground below them, so nothing hangs in the air
            const wide = prop.isStone && !prop.follows ? 1.3 * scale : 0
            const ground = wide ? Math.min(...[ [ 0, 0 ], [ wide, 0 ], [ - wide, 0 ], [ 0, wide ], [ 0, - wide ] ].map(([ x, z ]) => terrain.getHeight(source.x + x, source.z + z) + (x || z ? 0.35 * scale : 0))) : terrain.getHeight(source.x, source.z)
            const y = Math.max(ground, water.surfaceElevation) + (prop.lift ?? 0) + level * (prop.step ?? 1.2)
            byGroup.get(key).items.push({ ...source, scale, y, rotation: source.rotation ?? (prop.board ? Math.PI * 0.25 : 0) })
        }

        for(const group of byGroup.values())
            this.addGroup(group)
    }

    addGroup({ type, prop, items })
    {
        const count = items.length
        const geometry = buildProp(type)
        const tint = new THREE.InstancedBufferAttribute(new Float32Array(count * 3).fill(prop.shine ?? 1), 3)
        if(prop.isStone)
            for(let i = 0; i < count; i++)
            {
                const light = 0.86 + (i * 0.618 % 1) * 0.3
                tint.array.set([ light * (0.97 + (i * 0.37 % 1) * 0.08), light, light * (0.94 + (i * 0.23 % 1) * 0.08) ], i * 3)
            }
        geometry.setAttribute('tint', tint)
        const meshes = [ new THREE.InstancedMesh(geometry, prop.isStone ? getRockMaterial() : hasWood(type, prop) ? getWoodMaterial() : this.material, count) ]
        // The real ones take the place as soon as they are here
        isScanned(type) && whenScans(() =>
        {
            const scan = buildScan(type)
            scan.setAttribute('tint', tint)
            meshes[0].geometry.dispose()
            meshes[0].geometry = scan
            meshes[0].material = getScanMaterial()
        })
        meshes[0].castShadow = !prop.flat
        meshes[0].receiveShadow = true

        for(const [ radius, y, color ] of prop.glow ?? [])
        {
            const glow = new THREE.IcosahedronGeometry(radius, 1)
            glow.translate(0, y, 0)
            const c = new THREE.Color(color)
            glow.setAttribute('color', new THREE.Float32BufferAttribute(new Array(glow.attributes.position.count).fill([ c.r, c.g, c.b ]).flat(), 3))
            meshes.push(new THREE.InstancedMesh(glow, this.glowMaterial, count))
        }

        if(prop.leaves)
        {
            const leaves = prop.leaves()
            leaves.setAttribute('tint', tint)
            const crown = new THREE.InstancedMesh(leaves, getLeafMaterial(), count)
            crown.castShadow = crown.receiveShadow = true
            meshes.push(crown)
        }

        // The better trees of NEXX Peak as well
        PEAK_TREES.includes(type) && whenTrees(() =>
        {
            const { wood, leaves } = buildTree(type)
            for(const [ i, shape ] of [ wood, leaves ].entries())
            {
                if(!shape || !meshes[i])
                    continue
                shape.setAttribute('tint', tint)
                meshes[i].geometry.dispose()
                meshes[i].geometry = shape
            }
        })

        const center = new THREE.Vector2()
        const entry = { items, meshes, tint, center, radius: 0 }
        geometry.computeBoundingSphere()
        const { center: middle, radius } = geometry.boundingSphere
        const room = middle.length() + radius + (prop.leaves ? 2.2 : 0)
        entry.culling = this.game.culling.add(meshes.map(mesh => ({ mesh, attribute: mesh.instanceMatrix })), new Float32Array(count * 16), items.map(item => room * item.scale), [ tint ])
        entry.culling.zone = null

        items.forEach((item, index) =>
        {
            const reference = new THREE.Object3D()
            const quaternion = new THREE.Quaternion().setFromAxisAngle(up, item.rotation)

            // Pads and tiles follow the slope
            if(prop.flat || prop.follows || type === 'ramp' || type === 'skiJump' || prop.arena === 'spikes' || prop.arena === 'mine')
            {
                const h = (x, z) => this.game.terrain.getHeight(item.x + x, item.z + z)
                const normal = new THREE.Vector3(h(- 1, 0) - h(1, 0), 2, h(0, - 1) - h(0, 1)).normalize()
                quaternion.premultiply(new THREE.Quaternion().setFromUnitVectors(up, normal))
            }
            reference.position.set(item.x, item.y, item.z)
            reference.quaternion.copy(quaternion)
            reference.scale.setScalar(item.scale)
            center.add({ x: item.x / count, y: item.z / count })

            const record = { type, prop, item, index, entry, reference, position: reference.position.clone(), amount: 1, cooldown: 0 }
            this.setMatrix(record)

            if([ 'sign', 'palm', 'cactus' ].includes(type))
                this.swingers.push(record)

            if(prop.colliders?.length)
                this.addPhysical(record, quaternion)
            if(prop.trigger)
                this.triggers.push(record)
            if(prop.arena || prop.explosive)
                this.arenaRecords.push(record)
            if(prop.board)
                this.addBoard(record)
            if(item.title && (item.text || item.link || item.image || item.action))
                this.addPoint(record)
        })
        for(const item of items)
            entry.radius = Math.max(entry.radius, Math.hypot(item.x - center.x, item.z - center.y) + 10)

        for(const mesh of meshes)
        {
            mesh.frustumCulled = false
            this.game.scene.add(mesh)
        }
        this.groups.push(entry)
    }

    addPhysical(record, quaternion)
    {
        const { prop, item, reference } = record
        const s = item.scale
        const colliders = prop.colliders.map(({ shape, size, points, position = [ 0, 0, 0 ] }) => ({
            shape,
            parameters: points ? [ new Float32Array(points.map(v => v * s)) ] : size.map(v => v * s),
            position: new THREE.Vector3(...position).multiplyScalar(s),
            category: 'object',
            ...(prop.restitution ? { restitution: prop.restitution } : {})
        }))
        const sound = prop.sound ?? 'hitDefault'
        const object = this.game.objects.add(
            prop.mass ? { model: reference, updateMaterials: false, castShadow: false, receiveShadow: false, parent: null } : null,
            {
                type: prop.mass ? 'dynamic' : 'fixed',
                position: reference.position.clone(),
                rotation: quaternion,
                friction: 0.6,
                restitution: prop.restitution ?? 0.1,
                sleeping: true,
                mass: prop.mass ? prop.mass * s * s * s / colliders.length : undefined,
                colliders,
                waterGravityMultiplier: - 1,
                contactThreshold: prop.explosive ? 0 : 5,
                onCollision: (force, position) => { if(prop.explosive) return this.game.world.arena?.light(record); this.game.audio.groups.get(sound).playRandomNext(force, position) }
            }
        )
        if(prop.mass)
        {
            record.object = object
            this.dynamics.push(record)
        }
    }

    addBoard(record)
    {
        const { prop, item } = record
        const [ width, height, y, z ] = prop.board
        const canvas = document.createElement('canvas')
        canvas.width = 640
        canvas.height = Math.round(640 * height / width)
        const context = canvas.getContext('2d')
        const map = new THREE.CanvasTexture(canvas)
        map.colorSpace = THREE.SRGBColorSpace

        const draw = (image = null) =>
        {
            context.fillStyle = '#1d1721'
            context.fillRect(0, 0, canvas.width, canvas.height)
            if(image)
            {
                const ratio = Math.max(canvas.width / image.width, canvas.height / image.height)
                context.drawImage(image, (canvas.width - image.width * ratio) / 2, (canvas.height - image.height * ratio) / 2, image.width * ratio, image.height * ratio)
            }
            else
            {
                const text = item.title || ''
                let size = 150
                do context.font = `700 ${size -= 6}px "Amatic SC"`
                while(size > 30 && context.measureText(text).width > canvas.width - 60)
                context.fillStyle = '#ffffff'
                context.textAlign = 'center'
                context.textBaseline = 'middle'
                context.fillText(text, canvas.width / 2, canvas.height / 2 + 6)
            }
            map.needsUpdate = true
        }
        draw()
        document.fonts?.load('700 100px "Amatic SC"').then(() => { if(!record.image) draw() }).catch(() => {})
        if(item.image)
        {
            const image = new Image()
            image.onload = () => { record.image = image; draw(image) }
            image.src = /^(https?:)?\//.test(item.image) ? item.image : `/${item.image}`
        }

        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new MeshDefaultMaterial({ colorNode: texture(map, uv()).rgb, hasWater: false, hasLightBounce: false, alphaNode: float(1) }))
        mesh.position.set(0, y, z)
        const group = new THREE.Group()
        group.position.copy(record.reference.position)
        group.quaternion.copy(record.reference.quaternion)
        group.scale.copy(record.reference.scale)
        group.add(mesh)
        this.game.scene.add(group)
    }

    addPoint(record)
    {
        const { item, reference } = record
        const buttons = this.game.inputs.interactiveButtons
        const front = new THREE.Vector3(0, 0, 2.2).applyQuaternion(reference.quaternion).add(reference.position)
        front.y += 0.9
        this.game.interactivePoints.create(
            front, item.title, InteractivePoints.ALIGN_RIGHT, InteractivePoints.STATE_CONCEALED,
            () => { item.action ? item.action() : this.detail.open(item) },
            () => { buttons.addItems([ 'interact' ]) },
            () => { buttons.removeItems([ 'interact' ]) },
            () => { buttons.removeItems([ 'interact' ]) }
        )
    }

    setDetail()
    {
        const element = this.game.modals.items.get('detail').element
        const get = (name) => element.querySelector(`.js-${name}`)
        this.detail = {}
        this.detail.open = (item) =>
        {
            get('title').textContent = item.title
            get('text').textContent = item.text || ''
            get('image').hidden = !item.image
            if(item.image)
                get('image').src = /^(https?:)?\//.test(item.image) ? item.image : `/${item.image}`
            get('link').hidden = !item.link
            if(item.link)
                get('link').href = item.link
            this.game.modals.open('detail')
        }
    }

    // Published from /admin, under World map
    async loadOwnerItems()
    {
        try
        {
            const response = await fetch('/api/studio?op=content', { cache: 'no-store' })
            if(!response.ok)
                return
            const content = (await response.json())?.content, items = content?.world
            const wrong = lockCars(content?.cars)
            wrong.length && console.warn('Cars: not used', wrong.join(', '))
            if(Array.isArray(items))
                this.addItems(items.filter(item => item && Number.isFinite(item.x) && Number.isFinite(item.z) && typeof item.type === 'string' && (!item.link || /^(https:\/\/|mailto:|\/)/i.test(item.link))))
            this.nearCenter.x = Infinity
        }
        catch(error) {}
    }

    setCoins()
    {
        const list = this.triggers.filter(record => record.type === 'coin')
        let saved = []
        try { saved = JSON.parse(localStorage.getItem(Biomes.COINS_KEY)) } catch(error) {}
        if(!Array.isArray(saved))
            saved = []
        this.coins = { list, found: new Set(), streak: 0, lastTime: 0, flying: new Set() }
        this.coins.element = this.game.domElement.querySelector('.js-coins')
        this.coins.text = this.coins.element.querySelector('span')
        const key = (record) => `${record.item.x},${record.item.z},${record.position.y.toFixed(1)}`

        for(const record of list)
        {
            record.key = key(record)
            if(saved.includes(record.key))
            {
                this.coins.found.add(record.key)
                record.amount = 0
                this.setMatrix(record)
            }
        }
        this.coins.save = () => { try { localStorage.setItem(Biomes.COINS_KEY, JSON.stringify([ ...this.coins.found ])) } catch(error) {} }
    }

    reset()
    {
        this.coins.found.clear()
        this.coins.save()
        this.coins.flying.clear()
        for(const record of this.coins.list)
        {
            record.amount = 1
            record.collected = false
            this.setMatrix(record)
        }
    }

    setMatrix(record, position = record.reference.position, quaternion = record.reference.quaternion, sx = record.item.scale * record.amount, sy = sx)
    {
        this.dummy.position.copy(position)
        this.dummy.quaternion.copy(quaternion)
        this.dummy.scale.set(sx, sy, sx)
        this.dummy.updateMatrix()
        const { culling } = record.entry
        this.dummy.matrix.toArray(culling.matrices, record.index * 16)
        culling.isDirty = true
    }

    setTint(record, value)
    {
        const { culling } = record.entry
        const { source } = culling.attributes[0]
        if(source[record.index * 3] === Math.fround(value))
            return
        source.fill(value, record.index * 3, record.index * 3 + 3)
        culling.isDirty = true
    }

    notify(title, id)
    {
        this.game.notifications.show(`<div class="top"><div class="title">${title}</div></div>`, 'song', 3, null, id)
    }

    activate(record)
    {
        const body = this.game.physicalVehicle.chassis.physical.body
        const velocity = body.linvel()
        const groups = this.game.audio.groups
        record.time = 0

        if(record.type === 'coin')
        {
            const now = this.game.ticker.elapsed
            this.coins.streak = now - this.coins.lastTime < 2 ? this.coins.streak + 1 : 0
            this.coins.lastTime = now
            this.coins.found.add(record.key)
            this.coins.save()
            this.game.upgrades?.earn(5, true)
            record.collected = true
            this.coins.flying.add(record)
            groups.get('coin').play()
            this.game.haptics?.play('coin')
            this.game.world.effects.burst('spark', record.position, 7, 2.6, 2.2, 0.7)
            this.showCoins()

            const left = this.coins.list.length - this.coins.found.size
            if(left === 0)
            {
                groups.get('fanfare').play()
                this.game.world.confetti.pop(this.game.player.position.clone())
                this.notify('Every coin found!', 'coins')
            }
        }
        else if(record.prop.trigger === 'note')
        {
            record.cooldown = 0.25
            groups.get(`note${record.prop.note}`).play()
        }
        else if(record.type === 'boost')
        {
            record.cooldown = 1
            const forward = new THREE.Vector3(1, 0, 0).applyQuaternion(record.reference.quaternion)

            // Push the way the rider is going
            if(velocity.x * forward.x + velocity.z * forward.z < - 1)
                forward.negate()
            const speed = Math.max(19, Math.hypot(velocity.x, velocity.z))
            body.setLinvel({ x: forward.x * speed, y: velocity.y, z: forward.z * speed }, true)
            groups.get('boostPad').play()
        }
        else if(record.type === 'bounce')
        {
            record.cooldown = 0.6
            body.setLinvel({ x: velocity.x, y: 10.5, z: velocity.z }, true)
            groups.get('bounce').play()
        }
    }

    // Counter on the screen, for a moment
    showCoins(title = null)
    {
        const { element, text, found, list } = this.coins
        text.textContent = title ?? `${found.size} / ${list.length}`
        element.classList.remove('is-visible')
        void element.offsetWidth
        element.classList.add('is-visible')
    }

    // Signs, palms and cactuses swing when the bike rushes past
    updateSwinging(player, delta)
    {
        const speed = this.game.physicalVehicle.xzSpeed
        if(speed > 5)
            for(const record of this.nearSwingers ?? [])
                if(!(record.swing > 0.6) && Math.hypot(record.position.x - player.x, record.position.z - player.z) < 4.5)
                {
                    record.swing = 1
                    record.force = Math.min(1, speed / 18) * (record.type === 'sign' ? 0.22 : 0.11)
                    const { forward } = this.game.physicalVehicle
                    record.axis = new THREE.Vector3(forward.z, 0, - forward.x).normalize()
                    this.swinging.add(record)
                }
        for(const record of this.swinging)
        {
            record.swing = Math.max(0, record.swing - delta / 1.7)
            const angle = Math.sin((1 - record.swing) * 19) * record.swing * record.swing * record.force
            this.swing.setFromAxisAngle(record.axis, angle).multiply(record.reference.quaternion)
            this.setMatrix(record, record.reference.position, this.swing)
            if(!record.swing)
                this.swinging.delete(record)
        }
    }

    // A coin that was touched flies into the rider. All of them, also when the bike is already far away
    updateFlying(player, delta, elapsed)
    {
        for(const record of this.coins.flying)
        {
            record.time += delta
            const t = Math.min(1, record.time / 0.38)
            record.amount = 1 - t * t * t
            const place = this.dummy.position.copy(record.position)
            place.y += Math.sin(t * Math.PI) * 1.1
            place.lerp(this.coinGoal.copy(player).setY(player.y + 0.7), t * t)
            this.dummy.quaternion.setFromAxisAngle(up, elapsed * 18)
            if(t === 1)
            {
                record.amount = 0
                record.collected = false
                this.coins.flying.delete(record)
            }
            this.setMatrix(record, this.dummy.position.clone(), this.dummy.quaternion.clone())
        }
    }

    update()
    {
        // Not while the page still starts
        if(!this.hasPictures && this.game.warmup?.isReady)
        {
            this.hasPictures = true
            Promise.all([ loadPictures(), loadCars('ridge') ]).catch(() => {})
        }
        const player = this.game.player.position
        const delta = this.game.ticker.delta
        const elapsed = this.game.ticker.elapsed

        for(const record of this.dynamics)
        {
            const body = record.object.physical.body
            const awake = body.isEnabled() && !body.isSleeping()
            if(awake || record.wasAwake || record.object.needsUpdate)
                this.setMatrix(record)
            record.wasAwake = awake || record.object.reseting
        }

        if(this.coins.flying.size)
            this.updateFlying(player, delta, elapsed)

        this.updateSwinging(player, delta)

        // Only look closely at what is around
        if(this.nearCenter.distanceTo(player) > 6)
        {
            this.nearCenter.copy(player)
            this.nearSwingers = this.swingers.filter(record => Math.hypot(record.position.x - player.x, record.position.z - player.z) < 14)
            this.near = this.triggers.filter(record => Math.hypot(record.position.x - player.x, record.position.z - player.z) < 45)
        }

        for(const record of this.near)
        {
            const { prop, position } = record
            record.cooldown -= delta
            const dx = player.x - position.x, dz = player.z - position.z, dy = player.y - position.y

            if(record.amount > 0 && !record.collected && record.cooldown <= 0 && dy > - 1.6 && dy < 1.9)
            {
                let isIn = false
                if(prop.halfWidth)
                {
                    const c = Math.cos(record.item.rotation), s = Math.sin(record.item.rotation)
                    isIn = Math.abs(dx * c - dz * s) < prop.radius && Math.abs(dx * s + dz * c) < prop.halfWidth
                }
                else
                    isIn = Math.hypot(dx, dz) < prop.radius * record.item.scale

                // Tiles ring once each time the bike comes back on
                if(isIn && !(prop.trigger === 'note' && record.isIn))
                    this.activate(record)
                record.isIn = isIn
            }

            if(record.type === 'coin')
            {
                if(record.amount === 0 || record.collected)
                    continue
                this.dummy.quaternion.setFromAxisAngle(up, elapsed * 2.4 + position.x)
                const lifted = this.dummy.position.copy(position)
                lifted.y += Math.sin(elapsed * 2 + position.z) * 0.12
                this.setMatrix(record, lifted.clone(), this.dummy.quaternion.clone())
            }
            else if(typeof record.time === 'number')
            {
                // Press, spring back and glow
                record.time += delta
                const k = Math.max(0, 1 - record.time / 0.7)
                const wave = Math.cos(record.time * 26) * k * k
                const s = record.item.scale
                this.setMatrix(record, position, record.reference.quaternion, s * (1 + wave * 0.05), s * (record.type === 'bounce' ? 1 + wave * 0.9 : Math.max(0.3, 1 - wave * 0.7)))
                this.setTint(record, (prop.shine ?? 1) + k * k * 2.2)
                if(k === 0)
                    record.time = null
            }
        }

        // Say hello on arrival
        const biome = this.game.terrain.getBiome(player.x, player.z)
        const name = biome.peak > 0.5 ? 'NEXX Peak' : biome.desert > 0.5 ? 'Fire canyon' : null
        if(name && name !== this.lastBiome && !this.game.world.trail?.run && this.game.reveal.step === 2)
            this.notify(name, `biome${name}`)
        this.lastBiome = name
    }
}
