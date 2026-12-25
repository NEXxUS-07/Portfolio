import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Game } from '../Game.js'
import { Warmup } from '../Warmup.js'
import { withTint } from '../Worlds/Worlds.js'
import { part, box, tube } from './Props.js'
import { MAPS } from '../../data/offroad.js'

const RED = '#d8321f', WHITE = '#f4efe6', POST = '#3a3e44'
const PEAK = { x: 213, z: - 128, radius: 100 }      // Everything of the mountain
const JUNGLE = 240                                  // From the middle of the island
const ROAD = { x: 354.5, z: - 57, angle: 0.36 }     // Where the road to the jungle crosses that
const FAR = 90

/**
 * The mountain, the jungle and the savanna are closed: a red and white boom at each entrance opens for those who chose a map, or came along
 * with friends. On the way up, gates with the names of the stages, and a tent with a fire at every cache.
 */
export class TrailGates
{
    constructor(trail)
    {
        this.game = Game.getInstance()
        this.trail = trail
        this.items = []
        this.last = new THREE.Vector3()
        this.zone = null
        this.isAsked = false
        this.setBooms()
    }

    getMesh(pieces, tint = 1)
    {
        const mesh = new THREE.Mesh(withTint(mergeGeometries(pieces), tint), this.game.world.biomes.material)
        mesh.castShadow = mesh.receiveShadow = true
        this.game.scene.add(mesh)
        return mesh
    }

    // Stripes along x, from 0 to "length"
    getBeam(length, y, size)
    {
        const count = Math.round(length / 0.8)
        return Array.from({ length: count }, (_, i) => box(length / count, size, size, i % 2 ? WHITE : RED, [ (i + 0.5) * length / count, y, 0 ]))
    }

    setBooms()
    {
        const { points } = this.trail.maps.peak
        const at = Math.max(1, points.findIndex(([ x, z ]) => Math.hypot(x - PEAK.x, z - PEAK.z) < PEAK.radius + 0.5))
        const [ x, z ] = points[at], [ nextX, nextZ ] = points[at + 1]
        this.booms = [ { x, z, angle: Math.atan2(- (nextZ - z), nextX - x), zone: 'peak' }, { ...ROAD, zone: 'amazon' } ].map((place) =>
        {
            const post = this.getMesh([ box(0.5, 1.5, 0.5, POST, [ 0, 0.55, 0 ]), box(0.6, 0.12, 0.6, RED, [ 0, 1.36, 0 ]), box(0.34, 1.3, 0.34, POST, [ 9.4, 0.45, 0 ]) ])
            const boom = this.getMesh([ ...this.getBeam(9.4, 0, 0.18), box(0.9, 0.5, 0.4, POST, [ - 0.5, 0, 0 ]) ])
            // Across the road, the post on its left
            const across = place.angle + Math.PI / 2
            const from = { x: place.x - Math.cos(across) * 4.7, z: place.z + Math.sin(across) * 4.7 }
            for(const mesh of [ post, boom ])
            {
                mesh.position.set(from.x, 0, from.z)
                mesh.rotation.set(0, across, 0, 'YXZ')
            }
            return { ...place, from, post, boom, open: 0 }
        })
    }

    // Once per map, before its first race
    build(name)
    {
        if(this.items.some(item => item.map === name))
            return
        const { terrain } = this.game, { trail } = this
        const { stages } = MAPS[name], meshes = []
        const add = (mesh, x, z) =>
        {
            this.items.push({ mesh, x, z, map: name })
            meshes.push(mesh)
        }
        stages.forEach((stage, i) =>
        {
            const metres = i ? stage.from + 1 : 22
            const place = trail.getPlace(metres), left = trail.getPlace(metres, - 4.6), right = trail.getPlace(metres, 4.6)
            const low = [ left, right ].map(({ x, z }) => terrain.getHeight(x, z) - place.y)
            // Only the wheels drive through: the posts stand beside the road, as deep as the ground there
            const legs = low.map((y, k) => { const foot = Math.max(- 5, Math.min(2.6, y)) - 0.5; return tube(0.16, 0.2, 5.9 - foot, 7, POST, [ (k * 2 - 1) * 4.6, (5.9 + foot) / 2, 0 ]) })
            const mesh = this.getMesh([ ...legs, ...this.getBeam(9.6, 5.9, 0.3).map(piece => piece.translate(- 4.8, 0, 0)), box(5.4, 1.15, 0.16, '#1d1721', [ 0, 6.65, 0 ]) ])
            mesh.position.set(place.x, place.y, place.z)
            mesh.rotation.y = place.angle - Math.PI / 2
            const plate = this.getPlate(i + 1, stage.name)
            plate.position.set(0, 6.65, 0.1)
            mesh.add(plate)
            add(mesh, place.x, place.z)
            this.items.at(- 1).isGate = true
        })
        trail.map.checks.forEach((metres, i) =>
        {
            // The side with a flat place
            const road = trail.getPlace(metres + 3)
            const spot = [ - 8, 8, - 7, 7 ].map(side => { const place = trail.getPlace(metres + 3, side), h = (dx, dz) => terrain.getHeight(place.x + dx, place.z + dz); return { ...place, h: h(0, 0), rough: Math.max(...[ [ 2, 0 ], [ - 2, 0 ], [ 0, 2 ], [ 0, - 2 ] ].map(([ dx, dz ]) => Math.abs(h(dx, dz) - h(0, 0)))) + Math.abs(h(0, 0) - road.y) * 0.5 } }).sort((a, b) => a.rough - b.rough)[0]
            if(spot.rough > 1.3)
                return
            const cloth = [ '#e8a322', '#c9462f', '#2f7a78' ][i % 3]
            const wall = (side) => part(new THREE.BoxGeometry(2.6, 0.06, 1.9), cloth, [ - 0.8, 0.72, side * 0.62 ], [ side * 1.02, 0, 0 ])
            const mesh = this.getMesh([
                wall(1), wall(- 1), box(2.5, 0.08, 2.3, '#5a4a52', [ - 0.8, 0.02, 0 ]),
                ...[ 0, 1, 2, 3, 4, 5, 6 ].map(k => part(new THREE.DodecahedronGeometry(0.17), '#8a8290', [ 1.9 + Math.cos(k * 0.9) * 0.55, 0.08, Math.sin(k * 0.9) * 0.55 ])),
                ...[ 0, 1, 2 ].map(k => part(new THREE.CylinderGeometry(0.07, 0.07, 0.9, 6), '#6a4028', [ 1.9, 0.16, 0 ], [ Math.PI / 2, 0, k * 1.05 ])),
                box(0.7, 0.4, 0.4, '#3f6b8a', [ 0.9, 0.2, 1.3 ])
            ])
            const fire = this.getMesh([ part(new THREE.ConeGeometry(0.3, 0.9, 6), '#ff7a1a', [ 0, 0.5, 0 ]), part(new THREE.ConeGeometry(0.18, 0.6, 5), '#ffd24a', [ 0.05, 0.42, 0.14 ]) ], 2.2)
            fire.castShadow = false
            fire.position.x = 1.9
            mesh.add(fire)
            mesh.position.set(spot.x, spot.h, spot.z)
            mesh.rotation.y = spot.angle + (i % 2 ? 0.5 : - 0.4)
            add(mesh, spot.x, spot.z)
            this.items.at(- 1).fire = fire
        })
        new Warmup().draw(meshes)
    }

    getPlate(number, name)
    {
        const canvas = document.createElement('canvas')
        canvas.width = 512
        canvas.height = 104
        const context = canvas.getContext('2d')
        context.fillStyle = '#1d1721'
        context.fillRect(0, 0, 512, 104)
        context.fillStyle = '#ff7a2c'
        context.fillRect(0, 0, 104, 104)
        context.fillStyle = '#ffffff'
        context.textBaseline = 'middle'
        context.textAlign = 'center'
        context.font = '900 72px Nunito, sans-serif'
        context.fillText(number, 52, 56)
        context.font = '900 50px Nunito, sans-serif'
        context.fillText(name, 308, 56, 380)
        const texture = new THREE.CanvasTexture(canvas)
        texture.colorSpace = THREE.SRGBColorSpace
        texture.anisotropy = 4
        return new THREE.Mesh(new THREE.PlaneGeometry(5.2, 1.05), new THREE.MeshBasicNodeMaterial({ map: texture }))
    }

    getZone({ x, z })
    {
        if(Math.hypot(x - PEAK.x, z - PEAK.z) < PEAK.radius)
            return 'peak'
        return this.game.terrain.getRadius(x, z) > JUNGLE ? this.game.worlds?.getRing(x, z) ?? 'amazon' : null
    }

    // Before the physics. Who drives in without a race is held at the edge and asked for the map
    hold()
    {
        const { player, plane, physicalVehicle: vehicle, worlds, terrain } = this.game
        const { position } = player
        const isAway = worlds?.isAway || worlds?.isMoving
        const zone = isAway ? null : this.getZone(position), isJump = this.last.distanceTo(position) > 8
        if(zone === this.zone || this.trail.run || plane?.isActive || isJump || !zone)
        {
            this.zone = zone
            this.last.copy(position)
            // Away from the edge: the next visit is asked again
            if(this.isAsked && Math.hypot(position.x - this.isAsked.x, position.z - this.isAsked.z) > 14)
                this.isAsked = false
            return
        }
        const middle = zone === 'peak' ? PEAK : { x: terrain.center?.x ?? 120, z: terrain.center?.z ?? 0 }
        const way = zone === 'peak' ? 1 : - 1
        const dx = (position.x - middle.x) * way, dz = (position.z - middle.z) * way, length = Math.hypot(dx, dz) || 1
        const { body } = vehicle.chassis.physical, { y } = body.linvel()
        body.setLinvel({ x: dx / length * 3, y, z: dz / length * 3 }, true)
        const { x: bodyX, y: bodyY, z: bodyZ } = body.translation()
        body.setTranslation({ x: bodyX + this.last.x - position.x + dx / length * 0.2, y: bodyY, z: bodyZ + this.last.z - position.z + dz / length * 0.2 }, true)
        if(this.isAsked)
            return
        this.isAsked = { x: position.x, z: position.z }
        this.game.haptics?.play('road', 1)
        import('./OffroadPanel.js').then(({ OffroadPanel }) => { OffroadPanel.show(zone) })
    }

    update(delta)
    {
        const { player, ticker, terrain, worlds, view } = this.game, eye = view.camera.position
        const isAway = worlds?.isAway
        for(const item of this.booms)
        {
            const isNear = !isAway && Math.hypot(item.x - eye.x, item.z - eye.z) < 110
            item.post.visible = item.boom.visible = isNear
            if(!isNear)
                continue
            const isOpen = this.trail.run || this.zone === item.zone
            item.open += ((isOpen ? 1 : 0) - item.open) * Math.min(1, delta * 2.4)
            const y = terrain.getHeight(item.from.x, item.from.z)
            item.post.position.y = y
            item.boom.position.y = y + 1.15
            item.boom.rotation.z = item.open * 1.35
        }
        const { chase } = view, isNearby = (x, z) => Math.hypot(x - eye.x, z - eye.z) < 26
        for(const { mesh, x, z, fire, isGate } of this.items)
        {
            // Not between the camera and the car
            mesh.visible = !isAway && Math.hypot(x - eye.x, z - eye.z) < FAR && !(isGate && isNearby(x, z) && this.trail.truck.isOn && chase.isBetween({ x, z }))
            if(fire && mesh.visible)
                fire.scale.set(1, 0.85 + Math.sin(ticker.elapsed * 13 + x) * 0.16 + Math.sin(ticker.elapsed * 7.3) * 0.1, 1)
        }
    }
}
