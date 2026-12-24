import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Kit } from '../World/Kit.js'
import { Foliage } from '../World/Foliage.js'
import { Trees } from '../World/Trees.js'
import { box } from '../World/Props.js'
import { color } from 'three/tsl'
import { uniform } from '../utilities/uniform.js'
import { Worlds, withTint } from './Worlds.js'

/**
 * Base of the small worlds. Everything is placed from the "origin", where the ground is at 0.
 * "settings" are { spawn: [ x, z, rotation ], exit: [ x, z ], fog: { a, b, near, far }, progress (time of the day), height }
 */
export class World extends Kit
{
    constructor(worlds, item, origin, settings)
    {
        super(worlds.game.world.cityGate)
        this.worlds = worlds
        this.item = item
        this.origin = new THREE.Vector3(...origin)
        this.settings = settings
        this.group.name = item.name
        this.group.position.copy(this.origin)
        this.group.rotation.y = Math.PI       // The sun lights what the rider looks at
        this.material = this.game.world.biomes.material
        this.parts = { walls: [], neon: [] }
        this.time = 0
        this.extras = []
    }

    // From the world to the map
    at(x, y, z)
    {
        return new THREE.Vector3(this.origin.x - x, this.origin.y + y, this.origin.z - z)
    }

    // One mesh from pieces of Props.js
    add(pieces, { shadow = true, parent = this.group } = {})
    {
        const mesh = new THREE.Mesh(withTint(pieces.length > 1 ? mergeGeometries(pieces) : pieces[0]), this.material)
        mesh.castShadow = shadow
        mesh.receiveShadow = true
        parent.add(mesh)
        return mesh
    }

    // Light of its own. "pieces" are [ geometry, colour above 1 ]
    addLight(pieces, parent = this.group, beat = 0)
    {
        const mesh = new THREE.Mesh(mergeGeometries(pieces.map(([ geometry, colour ]) =>
        {
            const g = geometry.index ? geometry.toNonIndexed() : geometry
            g.deleteAttribute('uv')
            g.deleteAttribute('normal')
            const { count } = g.attributes.position
            if(colour)
                g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(count).fill(colour).flat(), 3))
            g.setAttribute('beat', new THREE.BufferAttribute(new Float32Array(count).fill(beat), 1))
            return g
        })), this.gate.materials.neon)
        parent.add(mesh)
        return mesh
    }

    // Canvas on a rectangle. "draw" gets ( context, width, height ) again at each redraw()
    addBoard(width, height, pixels, draw, { position = [ 0, 0, 0 ], rotation = [ 0, 0, 0 ], glow = 1, parent = this.group } = {})
    {
        const canvas = document.createElement('canvas')
        canvas.width = pixels
        canvas.height = Math.round(pixels * height / width)
        const context = canvas.getContext('2d')
        const map = new THREE.CanvasTexture(canvas)
        map.colorSpace = THREE.SRGBColorSpace
        map.anisotropy = 4
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), Worlds.boardMaterial(map, glow))
        mesh.position.set(...position)
        mesh.rotation.set(...rotation)
        parent.add(mesh)
        const redraw = () =>
        {
            context.save()
            draw(context, canvas.width, canvas.height)
            context.restore()
            map.needsUpdate = true
        }
        redraw()
        return { mesh, redraw }
    }

    // Solid things: [ x, y, z, width, height, depth, rotation ], "y" is the bottom
    collide(boxes, category = 'object', friction = 0.5)
    {
        for(const [ x, y, z, w, h, d, turn = 0, tilt = 0 ] of boxes)
        {
            const quaternion = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, turn + Math.PI, tilt, 'YXZ'))
            this.game.objects.add(null, {
                type: 'fixed', friction, restitution: 0.05, rotation: quaternion,
                position: this.at(x, y + h / 2, z),
                colliders: [ { shape: 'cuboid', parameters: [ w / 2, h / 2, d / 2 ], category } ]
            })
        }
    }

    // Flat ground from edge to edge, with a wall nobody can cross around it
    addGround(width, depth, isWalled = true)
    {
        this.collide([ [ 0, - 2, 0, width + 4, 2, depth + 4 ] ], 'floor', 0.4)
        this.size = { width, depth }
        if(isWalled)
            this.collide([ [ width / 2 + 1, 0, 0, 2, 7, depth + 4 ], [ - width / 2 - 1, 0, 0, 2, 7, depth + 4 ], [ 0, 0, depth / 2 + 1, width, 7, 2 ], [ 0, 0, - depth / 2 - 1, width, 7, 2 ] ])
    }

    // The earth and the grass of the island, up to the fog
    addEarth(width, depth, lines = 6)
    {
        const pieces = [ box(300, 0.4, 260, '#aaa02c', [ 0, - 0.26, 0 ]), box(width + 5, 0.4, depth + 5, '#e08a45', [ 0, - 0.23, 0 ]), box(width, 0.4, depth, '#f59d55', [ 0, - 0.2, 0 ]) ]
        for(let x = - width / 2 + lines; x < width / 2 - 1; x += lines)
            pieces.push(box(0.1, 0.02, depth, '#e18a47', [ x, 0, 0 ]))
        for(let z = - depth / 2 + lines; z < depth / 2 - 1; z += lines)
            pieces.push(box(width, 0.02, 0.1, '#e18a47', [ 0, 0, z ]))
        // A few red leaves on the ground
        for(let i = 0; i < 46; i++)
            pieces.push(box(0.24, 0.02, 0.17, i % 3 ? '#e0502c' : '#ffc06a', [ (i * 0.618 % 1 - 0.5) * width, 0.02, (i * 0.381 * 7 % 1 - 0.5) * depth ], [ 0, i, 0 ]))
        this.add(pieces, { shadow: false })
    }

    // Bushes and trees of the island: lists of [ x, z, scale ]. They are only drawn when they can be seen
    addPlants({ bushes = [], birch = [], oak = [], cherry = [] })
    {
        const reference = ([ x, z, scale = 1 ], i, y = 0) =>
        {
            const object = new THREE.Object3D()
            object.position.copy(this.at(x, y * scale, z))
            object.rotation.y = i * 2.4
            object.scale.setScalar(scale)
            object.updateMatrixWorld()
            return object
        }
        const { resources, scene } = this.game
        const before = new Set(scene.children)
        if(bushes.length)
            new Foliage(bushes.map((item, i) => reference(item, i, 0.55)), uniform(color('#b4b536')), uniform(color('#d8cf3b')))
        for(const [ name, list, a, b ] of [ [ 'birch', birch, '#ff4f2b', '#ff903f' ], [ 'oak', oak, '#b4b536', '#d8cf3b' ], [ 'cherry', cherry, '#ff6d6d', '#ff9990' ] ])
            if(list.length)
                new Trees(name, resources[`${name}TreesVisualModel`].scene, list.map((item, i) => reference(item, i)), a, b)
        this.extras.push(...scene.children.filter(child => !before.has(child)))
    }

    // Around the playground
    getHedge(width, depth, step = 3.1)
    {
        const list = []
        const add = (x, z) => { const i = list.length; list.push([ x + Math.sin(i * 7) * 0.7, z + Math.cos(i * 5) * 0.7, 1.25 + (i * 0.618 % 1) * 0.75 ]) }
        for(let x = - width / 2; x <= width / 2; x += step)
        {
            add(x, depth / 2)
            add(x, - depth / 2)
        }
        for(let z = - depth / 2 + step; z < depth / 2; z += step)
        {
            add(width / 2, z)
            add(- width / 2, z)
        }
        return list
    }

    addExit(x, z, colour = '#ffffff')
    {
        this.settings.exit = [ x, z ]
        const mesh = this.add(Worlds.buildRing(colour))
        mesh.position.set(x, 0, z)
        const disc = new THREE.Mesh(Worlds.buildDisc(colour), this.worlds.swirl)
        disc.position.set(x, 0, z)
        this.group.add(disc)
        this.collide([ [ x, 0, z - 2.15, 0.7, 2, 0.7 ], [ x, 0, z + 2.15, 0.7, 2, 0.7 ] ])
        this.addBoard(4.6, 1.15, 512, (c, w, h) =>
        {
            c.fillStyle = '#241c2c'
            c.fillRect(0, 0, w, h)
            c.fillStyle = '#ffffff'
            c.font = '800 66px Nunito, sans-serif'
            c.textAlign = 'center'
            c.textBaseline = 'middle'
            c.fillText('Back outside', w / 2, h / 2 + 4)
        }, { position: [ x + 0.2, 4.75, z ], rotation: [ 0, Math.PI / 2, 0 ] })
    }

    say(text, seconds = 1.4)
    {
        this.game.world.arena?.hud.say(text, seconds)
    }

    sound(group, ...parameters)
    {
        this.game.audio.groups.get(group)?.play(...parameters)
    }

    burst(kind, x, y, z, ...rest)
    {
        this.game.world.effects.burst(kind, this.at(x, y, z), ...rest)
    }

    // Height of the ground at a place of the map, for the camera and the effects
    getHeight()
    {
        return this.origin.y
    }

    reset() {}

    update() {}
}

export const textLines = (context, text, x, y, width, line) =>
{
    let row = ''
    for(const word of text.split(' '))
    {
        if(row && context.measureText(`${row} ${word}`).width > width)
        {
            context.fillText(row, x, y)
            y += line
            row = word
        }
        else
            row = row ? `${row} ${word}` : word
    }
    context.fillText(row, x, y)
    return y + line
}
