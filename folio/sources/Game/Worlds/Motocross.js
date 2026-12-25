import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { World } from './World.js'
import { TrackLine } from './TrackLine.js'
import { NightCity, PINK, CYAN, GOLD, WARM } from '../World/NightCity.js'
import { Crowd } from '../World/Crowd.js'
import { CrowdSounds } from '../World/CrowdSounds.js'
import { ball, box, buildProp, part, tube } from '../World/Props.js'
import { TRACKS } from '../../data/championship.js'
import { clamp } from '../utilities/maths.js'
import { MOTO_PLACES } from './places.js'

const LANES = [ - 8.6, - 7.2, - 5.8, - 5.2, - 3, - 1, 1, 3, 5.2, 5.8, 7.2, 8.6 ]
const COLOURS = [ '#ff5a3c', '#3aa0ff', '#ffc52e', '#b46bff', '#29c7a0', '#ff6fb1' ]
const PODIUM = { x: 0, z: 55 }
const BLOCKS = [ [ 0, 1.5 ], [ - 3.3, 1 ], [ 3.3, 0.65 ] ]

// Colours of the ground, the light and what stands around, for each track
const LOOKS = {
    dunes: { ground: '#f2a65a', far: '#e8964a', dirt: '#c8642f', dark: '#b45526', edge: '#ffc98a', progress: 0.07, fog: { near: 55, far: 190 } },
    canyon: { ground: '#d9743f', far: '#b95c3c', dirt: '#8c4a3a', dark: '#793c33', edge: '#ffa25e', progress: 0.24, fog: { near: 50, far: 180 } },
    forest: { ground: '#aaa02c', far: '#98942a', dirt: '#b0693a', dark: '#9d5930', edge: '#d8cf3b', progress: 0.07, fog: { near: 50, far: 175 } },
    tokyo: { ground: '#4a3f5c', far: '#3a3049', dirt: '#8a5a4c', dark: '#784b42', edge: '#ff8fc4', progress: 0.45, lamp: 0.35, fog: { near: 55, far: 210 }, light: { strength: 0.55, lightColor: '#c8a8ff', lightIntensity: 2.2, shadowColor: '#5a2fd8' } },
    coast: { ground: '#ffd08a', far: '#ffc678', dirt: '#dd9350', dark: '#ca8142', edge: '#fff0c8', progress: 0.03, fog: { near: 60, far: 230 } },
    stadium: { ground: '#7a4a8c', far: '#4b3266', dirt: '#b5643a', dark: '#a1552f', edge: '#ffd45e', progress: 0.42, lamp: 0.3, fog: { near: 70, far: 230 }, light: { strength: 0.9, lightColor: '#ffe0c4', lightIntensity: 1.7, shadowColor: '#5b35d6' } }
}

/**
 * The tracks of the Motocross Championship. All six are made here, from data/championship.js: the item says which one.
 * The rules are in Party/Moto.js
 */
export default class Motocross extends NightCity(World)
{
    constructor(worlds, item)
    {
        const index = TRACKS.findIndex(({ name }) => item.name === `moto-${name}`)
        const track = TRACKS[index], look = LOOKS[track.name]
        if(look.light)
            for(const key of [ 'lightColor', 'shadowColor' ])
                look.light[key] = new THREE.Color(look.light[key])
        const line = new TrackLine(track)
        const spawn = line.at(line.start - 3)
        super(worlds, item, MOTO_PLACES[index], { spawn: [ spawn.x, spawn.z, 0 ], fog: look.fog, progress: look.progress, lamp: look.lamp ?? 0, light: look.light })
        this.parts = { walls: [], neon: [], signs: [] }
        this.index = index
        this.track = track
        this.look = look
        this.line = line
        this.crowd = new Crowd()
        this.cheer = this.crowd.cheer
        this.sounds = CrowdSounds.get()
        this.isStadium = track.name === 'stadium'
        this.random = 0
        this.fallen = 0
    }

    // Nothing of the towers to run into: they stand behind the fence
    addSolid() {}

    async build()
    {
        this.addGround(172, 124)
        this.setHeights()
        this.setTrack()
        this.setSides()
        this.setGate()
        this.setPodium()
        this.setCans()
        if(this.track.name === 'tokyo')
            await this.loadSigns()
        // Best times are stored under the name of the track, so it keeps its old one
        this[this.track.name === 'tokyo' ? 'setNight' : `set${this.track.name[0].toUpperCase()}${this.track.name.slice(1)}`]()
        this.setStands()
        for(const name of [ 'walls', 'neon', 'signs' ])
            if(this.parts[name].length)
                this.finish(name)
        for(const child of this.group.children)
            child.visible = true
        this.cup.visible = false
        // Nothing here moves on its own, except a few
        for(const child of this.group.children)
            if(child.isMesh && child !== this.gate_ && child !== this.cup && child !== this.cans)
            {
                child.updateMatrix()
                child.matrixAutoUpdate = false
            }
    }

    next()
    {
        this.random = (this.random * 9301 + 49297) % 233280
        return this.random / 233280
    }

    // Metres to the middle of the track
    getAway(x, z)
    {
        let least = Infinity
        for(let i = 0; i < this.line.length; i += 2)
            least = Math.min(least, (this.line.x[i] - x) ** 2 + (this.line.z[i] - z) ** 2)
        return Math.sqrt(least)
    }

    /**
     * Ground
     */
    // One number for each square metre: for the camera, the dust and the shadows
    setHeights()
    {
        const w = this.gridWidth = 173, d = this.gridDepth = 125
        this.heights = new Float32Array(w * d)
        const near = new Float32Array(w * d).fill(Infinity)
        const { line } = this
        for(let i = 0; i < line.length; i++)
            for(let a = - 9; a <= 9; a++)
                for(let b = - 9; b <= 9; b++)
                {
                    const u = Math.round(line.x[i] + 86) + a, v = Math.round(line.z[i] + 62) + b
                    if(u < 0 || v < 0 || u >= w || v >= d)
                        continue
                    const dx = u - 86 - line.x[i], dz = v - 62 - line.z[i]
                    const away = dx * dx + dz * dz, at = v * w + u
                    if(away >= near[at])
                        continue
                    near[at] = away
                    this.heights[at] = line.getHeight(i, dz * Math.cos(line.angle[i]) - dx * Math.sin(line.angle[i]))
                }
    }

    getHeight(x, z)
    {
        const u = clamp(this.origin.x - x + 86, 0, this.gridWidth - 1.001), v = clamp(this.origin.z - z + 62, 0, this.gridDepth - 1.001)
        const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j
        const { heights: h, gridWidth: w } = this, at = j * w + i
        return (h[at] * (1 - a) + h[at + 1] * a) * (1 - b) + (h[at + w] * (1 - a) + h[at + w + 1] * a) * b
    }

    // The same triangles are drawn and ridden on
    setTrack()
    {
        const { line, look } = this
        const across = LANES.length, positions = [], place = {}
        for(let i = 0; i < line.length; i++)
            for(const lane of LANES)
            {
                line.at(i, lane, place)
                positions.push(place.x, line.getHeight(i, lane), place.z)
            }
        const indices = []
        for(let i = 0; i < line.length; i++)
            for(let k = 0; k < across - 1; k++)
            {
                const a = i * across + k, b = (i + 1) % line.length * across + k
                indices.push(a, a + 1, b, b, a + 1, b + 1)
            }

        const smooth = new THREE.BufferGeometry()
        smooth.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
        smooth.setIndex(indices)
        smooth.computeVertexNormals()
        const geometry = smooth.toNonIndexed()
        const colours = Object.fromEntries([ 'ground', 'dirt', 'dark', 'edge' ].map(name => [ name, new THREE.Color(look[name]) ]))
        const red = new THREE.Color('#e8452f'), cream = new THREE.Color('#fff0d8')
        const list = new Float32Array(indices.length * 3)
        const colour = new THREE.Color()
        for(let i = 0, at = 0; i < line.length; i++)
        {
            // Red and cream where a jump begins
            const jump = line.jumps.find(({ name, at: from, size }) => name !== 'whoops' && name !== 'roller' && i >= from && i < from + size)
            const up = jump && i - jump.at < 9 ? i - jump.at : - 1
            for(let k = 0; k < across - 1; k++)
            {
                if(k < 2 || k > across - 4)
                    colour.copy(colours.ground).lerp(colours.dirt, k === 1 || k === across - 3 ? 0.55 : 0.12)
                else if(k === 2 || k === across - 4)
                    colour.copy(colours.edge)
                else
                    colour.copy(k % 2 ? colours.dirt : colours.dark).multiplyScalar(0.96 + (i * 7 + k * 5) % 9 * 0.01)
                if(up >= 5 && k > 2 && k < across - 4)
                    colour.copy(up % 2 ? cream : red)
                for(let n = 0; n < 6; n++, at += 3)
                    colour.toArray(list, at)
            }
        }
        geometry.setAttribute('color', new THREE.BufferAttribute(list, 3))
        geometry.setAttribute('tint', new THREE.BufferAttribute(new Float32Array(list.length).fill(1), 3))
        const mesh = new THREE.Mesh(geometry, this.material)
        mesh.receiveShadow = true
        mesh.castShadow = false
        this.group.add(mesh)

        this.game.objects.add(null, {
            type: 'fixed', friction: 0.5, restitution: 0, position: this.origin.clone(), rotation: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI),
            colliders: [ { shape: 'trimesh', parameters: [ new Float32Array(positions), new Uint32Array(indices) ], category: 'floor' } ]
        })

        const pieces = [ box(460, 0.4, 420, look.far, [ 0, - 0.24, 0 ]), box(176, 0.4, 128, look.ground, [ 0, - 0.2, 0 ]) ]
        // The line of the start, black and white
        const start = line.at(line.start)
        for(let k = 0; k < 10; k++)
            for(let j = 0; j < 2; j++)
                pieces.push(box(0.7, 0.03, 1.04, (k + j) % 2 ? '#fff6e6' : '#241c2c', [ start.x + j * 0.7, 0.09, start.z - 4.7 + k * 1.04 ]))
        this.add(pieces, { shadow: false })
    }

    // Small flags on both sides, straw outside of the turns, and arrows before them
    setSides()
    {
        const { line, look, track } = this
        const pieces = []
        for(let i = 0; i < line.length; i += 9)
            for(const side of [ - 1, 1 ])
            {
                const { x, z, angle } = line.at(i, side * 8.1)
                pieces.push(tube(0.05, 0.06, 1.3, 5, '#fff0d8', [ x, 0.65, z ]), box(0.55, 0.36, 0.05, i / 9 % 2 ? track.colour : '#fff6e6', [ x - Math.cos(angle) * 0.28, 1.12, z - Math.sin(angle) * 0.28 ], [ 0, - angle, 0 ]))
            }
        for(let i = 0; i < line.length; i += 2)
        {
            const bend = line.bend[i]
            if(Math.abs(bend) < 0.05)
                continue
            const { x, z, angle } = line.at(i, - Math.sign(bend) * 9.3)
            // Not where another part of the track is close
            if(this.getAway(x, z) > 8.6)
                pieces.push(box(1.7, 0.75, 0.85, i % 4 ? '#f7c04a' : '#e8a93a', [ x, 0.37, z ], [ 0, - angle, 0 ]), box(0.14, 0.78, 0.88, '#c9482f', [ x, 0.375, z ], [ 0, - angle, 0 ]))
        }
        for(let i = 0; i < line.length; i++)
        {
            const isBefore = Math.abs(line.bend[i]) < 0.02 && Math.abs(line.bend[(i + 9) % line.length]) >= 0.02
            if(!isBefore || Math.abs(line.bend[(i + 1) % line.length]) >= 0.02 && i % 2)
                continue
            i += 8
            const bend = line.bend[(i + 8) % line.length]
            const { x, z, angle } = line.at(i + 9, - Math.sign(bend) * 10.6)
            if(this.getAway(x, z) < 9)
                continue
            // The arrow lies on a board that looks at the riders
            const matrix = new THREE.Matrix4().makeRotationY(- angle).setPosition(x, 0, z)
            const way = Math.sign(bend)
            pieces.push(...[ box(0.2, 1.7, 4.4, '#241c2c', [ 0, 1.7, 0 ]), box(0.24, 0.16, 4.4, look.edge, [ 0, 0.92, 0 ]), ...[ - 1.6, 1.6 ].map(k => box(0.16, 1, 0.16, '#574a66', [ 0, 0.5, k ])),
                ...[ - 1.2, 0, 1.2 ].flatMap(k => [ - 1, 1 ].map(up => box(0.06, 0.26, 0.95, track.colour, [ - 0.13, 1.76 + up * 0.28, k * way ], [ up * way * 0.78, 0, 0 ]))) ].map(piece => piece.applyMatrix4(matrix)))
        }
        this.add(pieces, { shadow: this.game.quality.level === 0 })
    }

    // Arch over the start, and the low fence that falls when the race begins
    setGate()
    {
        const { line, track } = this
        const { x, z } = line.at(line.start + 5)
        const pieces = []
        for(const side of [ - 1, 1 ])
            pieces.push(box(1, 6.6, 1, '#3a3046', [ x, 3.3, z + side * 7.2 ]), box(1.3, 0.8, 1.3, track.colour, [ x, 0.4, z + side * 7.2 ]), box(1.3, 0.5, 1.3, track.colour, [ x, 6.5, z + side * 7.2 ]))
        pieces.push(box(0.6, 2, 15, '#241c2c', [ x, 7.4, 0 + z ]), box(0.7, 0.22, 15.2, track.colour, [ x, 6.36, z ]))
        this.add(pieces)
        this.collide([ - 1, 1 ].map(side => [ x, 0, z + side * 7.2, 1, 6, 1 ]))
        for(const side of [ - 1, 1 ])
            this.addBoard(14.2, 1.75, 1024, (c, w, h) =>
            {
                c.fillStyle = '#241c2c'
                c.fillRect(0, 0, w, h)
                c.textAlign = 'center'
                c.textBaseline = 'middle'
                c.fillStyle = side < 0 ? '#ffffff' : track.colour
                c.font = '700 108px "Amatic SC", sans-serif'
                c.fillText(side < 0 ? `${this.index + 1}. ${track.title}` : 'Finish', w / 2, h / 2 + 4)
            }, { position: [ x + side * 0.31, 7.42, z ], rotation: [ 0, side * Math.PI / 2, 0 ] })

        const bars = []
        for(let k = 0; k < 9; k++)
            bars.push(box(0.12, 0.62, 1.05, k % 2 ? track.colour : '#fff6e6', [ 0, 0.36, - 4.6 + k * 1.15 ]))
        bars.push(box(0.16, 0.1, 10.4, '#574a66', [ 0, 0.05, 0 ]))
        this.gate_ = this.add(bars)
        this.gate_.position.set(line.at(line.start - 1.2).x, 0.06, z)
    }

    setGateDown(isDown)
    {
        this.isDown = isDown
    }

    /**
     * Around
     */
    // Rows of seats with people on both sides of the podium. In the stadium all around
    setStands()
    {
        const { isStadium } = this
        const seats = []
        const random = () => this.next()
        const stand = (x, z, length, turn, rows) =>
        {
            const c = Math.cos(turn), s = Math.sin(turn)
            const at = (a, y, b) => [ x + a * c + b * s, y, z - a * s + b * c ]
            for(let row = 0; row < rows; row++)
                seats.push(box(length, 0.85 * (row + 1), 1.5, row % 2 ? '#5d4c78' : '#6d5a8c', at(0, 0.425 * (row + 1), row * 1.5), [ 0, turn, 0 ]))
            seats.push(box(length, 1.15, 0.2, this.track.colour, at(0, 0.57, - 0.9), [ 0, turn, 0 ]))
            // In blocks, so that those behind the camera cost nothing
            const people = []
            for(let row = 0; row < rows; row++)
                for(let a = - length / 2 + 0.6; a < length / 2 - 0.4; a += isStadium ? this.game.quality.level === 0 ? 1.08 : 1.4 : 0.92)
                    if(this.next() > 0.1)
                        people.push([ a + this.next() * 0.3, 0.85 * (row + 1), row * 1.5 + this.next() * 0.3, isStadium ? row === 0 && turn === 0 : row < 2 ])
            this.crowd.addBlock(this.group, people, random, { x, z, turn })
        }
        if(isStadium)
        {
            stand(- 34, 63, 50, 0, 6)
            stand(34, 63, 50, 0, 6)
            stand(- 30, - 53, 58, Math.PI, 6)
            stand(30, - 53, 58, Math.PI, 6)
            stand(74, 3, 96, Math.PI / 2, 6)
            stand(- 74, 3, 96, - Math.PI / 2, 6)
        }
        else
        {
            stand(- 26, 55, 32, 0, 4)
            stand(26, 55, 32, 0, 4)
        }
        this.add(seats, { shadow: false })
        this.collide(isStadium ? [] : [ [ - 26, 0, 57, 32, 4, 6 ], [ 26, 0, 57, 32, 4, 6 ] ])
    }

    // Three blocks behind the start, where everybody can see them
    setPodium()
    {
        const { x, z } = PODIUM
        const pieces = [ box(12.5, 0.24, 5.4, '#3a3046', [ x, 0.12, z ]), box(12.7, 0.12, 5.6, this.track.colour, [ x, 0.06, z ]), box(12, 5.2, 0.4, '#241c2c', [ x, 3, z + 3.1 ]), box(12.4, 0.3, 0.5, this.track.colour, [ x, 5.7, z + 3.1 ]) ]
        BLOCKS.forEach(([ side, height ], i) =>
        {
            pieces.push(box(3.1, height, 3.4, [ '#ffb81f', '#cfd4e2', '#d98a4a' ][i], [ x + side, height / 2 + 0.2, z ]), box(3.2, 0.12, 3.5, '#fff6e6', [ x + side, height + 0.2, z ]))
        })
        this.add(pieces)
        this.collide([ [ x, 0, z + 0.4, 12.4, 1.2, 5.6 ] ])
        this.addBoard(11.4, 2, 1024, (c, w, h) =>
        {
            c.fillStyle = '#241c2c'
            c.fillRect(0, 0, w, h)
            c.textAlign = 'center'
            c.textBaseline = 'middle'
            c.fillStyle = this.track.colour
            c.font = '700 116px "Amatic SC", sans-serif'
            c.fillText('Motocross Championship', w / 2, h / 2 + 4)
        }, { position: [ x, 4.5, z + 2.88 ], rotation: [ 0, Math.PI, 0 ] })

        const gold = '#ffc02e'
        this.cup = this.add([ tube(0.5, 0.2, 0.75, 12, gold, [ 0, 0.95, 0 ]), tube(0.09, 0.09, 0.4, 8, gold, [ 0, 0.4, 0 ]), tube(0.3, 0.36, 0.2, 10, '#3a3046', [ 0, 0.1, 0 ]), ...[ - 1, 1 ].map(s => part(new THREE.TorusGeometry(0.24, 0.05, 5, 12), gold, [ s * 0.52, 1.05, 0 ])), ball(0.12, '#fff3b0', [ 0, 1.4, 0 ]) ])
        this.cup.scale.setScalar(1.25)
    }

    // Place on the podium: 0 is the winner. From 3 on, on the ground next to it
    getPodium(place)
    {
        const { x, z } = PODIUM
        if(place < 3)
        {
            const [ side, height ] = BLOCKS[place]
            return { x: x + side, y: height + 0.26, z, turn: - Math.PI / 2 + 0.75 }
        }
        return { x: x + (place % 2 ? - 1 : 1) * (8.2 + Math.floor((place - 3) / 2) * 2.6), y: 0, z: z - 4.4, turn: - Math.PI / 2 + 0.75 }
    }

    getPodiumView()
    {
        return { position: this.at(PODIUM.x + 2.2, 4, PODIUM.z - 16), target: this.at(PODIUM.x, 2.7, PODIUM.z) }
    }

    // Cans of nitro on the way, on the side where nobody rides by chance
    setCans()
    {
        const { line } = this
        this.canPlaces = []
        for(let k = 0; k < 7; k++)
        {
            const metres = line.start + 42 + k * (line.length - 70) / 7
            const lane = (k % 2 ? 1 : - 1) * (1.6 + k % 3)
            const { x, z } = line.at(metres, lane)
            this.canPlaces.push({ metres, x, z, y: line.getHeight(metres, lane) + 0.95, rest: 0 })
        }
        const geometry = mergeGeometries([ tube(0.3, 0.3, 0.85, 10, '#2f8bff'), tube(0.12, 0.3, 0.16, 10, '#2f8bff', [ 0, 0.5, 0 ]), tube(0.1, 0.1, 0.18, 6, '#fff6e6', [ 0, 0.64, 0 ]), tube(0.315, 0.315, 0.2, 10, '#fff6e6', [ 0, 0, 0 ]) ])
        geometry.setAttribute('tint', new THREE.Float32BufferAttribute(new Float32Array(geometry.attributes.position.count * 3).fill(1.7), 3))
        this.cans = new THREE.InstancedMesh(geometry, this.material, this.canPlaces.length)
        this.cans.frustumCulled = false
        this.group.add(this.cans)
        this.dummy_ = new THREE.Object3D()
    }

    // Something of Props.js
    prop(name, x, z, turn = 0, scale = 1, y = 0)
    {
        this.models ??= {}
        this.models[name] ??= buildProp(name)
        return this.models[name].clone().applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn), new THREE.Vector3(scale, scale, scale)))
    }

    // Free places, never on the track, the stands or the way to them
    scatter(count, margin, { x: wide = 112, z: deep = 84, tries = 12, isFree = () => true } = {})
    {
        const list = []
        for(let i = 0; i < count; i++)
            for(let k = 0; k < tries; k++)
            {
                const x = (this.next() * 2 - 1) * wide, z = (this.next() * 2 - 1) * deep
                if(this.getAway(x, z) < margin + 9 || z > 44 && Math.abs(x) < 50 || list.some(other => Math.hypot(other[0] - x, other[1] - z) < margin * 1.7) || !isFree(x, z))
                    continue
                list.push([ x, z, 0.85 + this.next() * 0.5, this.next() * 6.28 ])
                break
            }
        return list
    }

    // Far away, in a ring. "draw" gets the angle, x and z
    ring(count, distance, draw)
    {
        for(let i = 0; i < count; i++)
        {
            const angle = (i + this.next() * 0.5) / count * Math.PI * 2, far = distance * (1 + this.next() * 0.25)
            draw(Math.cos(angle) * far * 1.18, Math.sin(angle) * far * 0.92, angle, i)
        }
    }

    // Torches and lamps with their own light
    glow(list, colour, radius = 0.25)
    {
        this.addLight(list.map(([ x, y, z ]) => [ new THREE.IcosahedronGeometry(radius, 1).translate(x, y, z), colour ]))
    }

    /**
     * The six places
     */
    setDunes()
    {
        const pieces = []
        for(const [ x, z, s, turn ] of this.scatter(30, 2.2))
            pieces.push(this.prop(this.next() < 0.6 ? 'cactus' : 'cactusSmall', x, z, turn, s * 1.15))
        for(const [ x, z, s, turn ] of this.scatter(16, 2.6))
            pieces.push(this.prop('rock', x, z, turn, s * 1.2))
        // Dunes and table mountains
        this.ring(17, 104, (x, z, angle, i) => { pieces.push(this.prop('mesa', x, z, angle, 2.6 + this.next() * 2.2), part(new THREE.IcosahedronGeometry(1, 2), i % 2 ? '#f7b468' : '#ee9f52', [ x * 0.88, - 1, z * 0.88 ], [ 0, angle, 0 ], [ 20, 5.5, 11 ])) })
        pieces.push(this.prop('pyramid', - 74, - 74, 0.4, 1.7), this.prop('bones', 18, 25, 0.5, 1.2), this.prop('skull', - 44, 0, 1.2, 2), this.prop('tent', 74, 52, 2.6, 1.2), this.prop('tent', 80, 46, 2.2, 1))
        this.add(pieces)
        this.addPlants({ bushes: this.scatter(22, 2) })
    }

    setCanyon()
    {
        const pieces = [], lights = []
        for(const [ x, z, s, turn ] of this.scatter(30, 2.6))
            pieces.push(this.prop('rock', x, z, turn, s * 1.5))
        this.ring(20, 96, (x, z, angle) => { pieces.push(this.prop('mesa', x, z, angle, 2.8 + this.next() * 2.6)) })
        pieces.push(this.prop('volcano', 4, - 74, 0, 2.1))
        this.glow([ [ 4, 19.4, - 74 ] ], [ 4, 1.1, 0.15 ], 5.2)
        // Lava between the turns, with a dark border
        const pools = [ [ 4, - 26, 9, 17 ], [ - 40, 14, 11, 9 ], [ 44, 12, 7, 12 ] ]
        for(const [ x, z, a, b ] of pools)
        {
            pieces.push(part(new THREE.CylinderGeometry(1, 1, 0.12, 18), '#4a2a3c', [ x, 0.06, z ], [ 0, 0, 0 ], [ a + 0.9, 1, b + 0.9 ]))
            lights.push([ new THREE.CylinderGeometry(1, 1, 0.14, 18).scale(a, 1, b).translate(x, 0.09, z), [ 3, 0.75, 0.1 ] ], [ new THREE.CylinderGeometry(1, 1, 0.15, 14).scale(a * 0.6, 1, b * 0.6).translate(x + 1, 0.1, z - 1), [ 3.6, 1.6, 0.25 ] ])
            for(let k = 0; k < 7; k++)
                pieces.push(this.prop('rock', x + Math.cos(k * 0.9) * (a + 0.4), z + Math.sin(k * 0.9) * (b + 0.4), k, 0.7))
        }
        const flames = []
        for(let i = 0; i < this.line.length; i += 27)
        {
            const { x, z } = this.line.at(i, i / 27 % 2 ? 9.7 : - 9.7)
            if(this.getAway(x, z) < 9)
                continue
            pieces.push(this.prop('torch', x, z))
            flames.push([ x, 2.75, z ])
        }
        this.add(pieces)
        this.addLight(lights, this.group, 0)
        this.glow(flames, [ 4, 1.5, 0.3 ], 0.3)
    }

    setForest()
    {
        const pieces = []
        for(const [ x, z, s, turn ] of this.scatter(14, 2.4))
            pieces.push(this.prop('rock', x, z, turn, s))
        // Cut trees beside the track
        for(const [ x, z, , turn ] of this.scatter(9, 2.8, { x: 70, z: 44 }))
            for(const [ k, y ] of [ [ - 0.62, 0.55 ], [ 0.62, 0.55 ], [ 0, 1.55 ] ])
                pieces.push(tube(0.55, 0.55, 5.4, 9, '#a5633d', [ x + Math.sin(turn) * k, y, z + Math.cos(turn) * k ], [ 0, turn, Math.PI / 2 ]), tube(0.4, 0.4, 5.5, 9, '#ffd3a0', [ x + Math.sin(turn) * k, y, z + Math.cos(turn) * k ], [ 0, turn, Math.PI / 2 ]))
        for(let i = 0; i < 90; i++)
        {
            const { x, z } = this.line.at(this.next() * this.line.length, (this.next() * 2 - 1) * 5)
            pieces.push(box(0.24, 0.02, 0.17, i % 3 ? '#ff7d78' : '#ffc06a', [ x, 0.09, z ], [ 0, i, 0 ]))
        }
        const near = this.scatter(26, 3.4, { x: 84, z: 56 })
        const far = this.scatter(40, 4.5)
        this.add(pieces)
        this.addPlants({
            bushes: [ ...this.scatter(46, 2), ...this.getHedge(180, 132, 7) ],
            cherry: [ ...near.filter((_, i) => i % 3 !== 2), ...far.filter((_, i) => i % 3 === 0) ],
            birch: [ ...near.filter((_, i) => i % 3 === 2), ...far.filter((_, i) => i % 3 === 1) ],
            oak: far.filter((_, i) => i % 3 === 2)
        })
    }

    setNight()
    {
        // The harbour: towers behind the fence, boxes and cranes inside
        for(let i = 0; i < 46; i++)
        {
            const angle = i / 46 * Math.PI * 2
            const far = i % 2 ? 1.28 : 1
            const x = Math.cos(angle) * 116 * far, z = Math.sin(angle) * 96 * far
            const h = 15 + this.next() * 20 + i % 2 * 12
            this.addSkyline(x, - 1, z, 13 + this.next() * 5, h, 12, i, Math.abs(x) > Math.abs(z) * 1.2 ? (x > 0 ? - 1 : 1) * Math.PI / 2 : z > 0 ? Math.PI : 0)
        }
        this.addRedTower(- 96, - 104, - 1, 1.6)
        this.addTorii(this.line.at(this.line.length - 60).x, this.line.at(this.line.length - 60).z, 0, 7.2, 6)
        const colours = [ '#e0342c', '#2f7bd8', '#ffb02e', '#29a58a', '#f0ece4' ]
        for(const [ x, z, , turn ] of this.scatter(20, 4.6, { x: 80, z: 58 }))
        {
            const isTurned = turn > 3.14, count = 1 + Math.floor(this.next() * 2.6)
            for(let k = 0; k < count; k++)
            {
                const colour = colours[Math.floor(this.next() * 5)]
                this.addBox(x, 1.3 + k * 2.6, z, isTurned ? 2.5 : 6.2, 2.55, isTurned ? 6.2 : 2.5, colour)
                for(let n = - 2; n <= 2; n++)
                    this.addBox(x + (isTurned ? 1.26 : n * 1.15), 1.3 + k * 2.6, z + (isTurned ? n * 1.15 : - 1.26), isTurned ? 0.06 : 0.12, 2.1, isTurned ? 0.12 : 0.06, '#241c2c')
            }
        }
        // Light along the track
        for(let i = 0; i < this.line.length; i += 22)
            for(const side of [ - 1, 1 ])
            {
                const { x, z, angle } = this.line.at(i + (side > 0 ? 11 : 0), side * 9.2)
                if(this.getAway(x, z) < 8.8)
                    continue
                this.addTube(x, 1.5, z, 0.09, 0.12, 3, '#6d6478', 0, 6)
                this.addNeon(x, 2.7, z, 1.5, 0.22, 0.12, side > 0 ? PINK : CYAN, i % 88 / 88, [ 0, - angle, 0 ])
            }
        for(const [ x, z, colour ] of [ [ - 40, - 26, GOLD ], [ 42, - 26, CYAN ], [ 0, - 14, PINK ] ])
            for(let k = 0; k < 3; k++)
                this.addLantern(x + k * 1.4, 2.4, z, 0.42)
        for(let k = 0; k < 40; k++)
            this.addNeon(- 85 + k * 4.4, 1.15, - 60.5, 2.6, 0.16, 0.1, k % 2 ? PINK : WARM, k / 40)
    }

    setCoast()
    {
        const pieces = []
        const isLand = (x, z) => z > - 50 && x < 88
        // Sea behind the track, three colours and white lines
        pieces.push(box(520, 0.2, 200, '#5bd0c4', [ 0, 0.02, - 156 ]), box(520, 0.22, 180, '#2fa3b5', [ 0, 0.04, - 170 ]), box(520, 0.24, 160, '#1f6f97', [ 0, 0.06, - 186 ]))
        for(let k = 0; k < 30; k++)
            pieces.push(part(new THREE.CylinderGeometry(1, 1, 0.1, 10), '#fff6e6', [ - 150 + k * 10.4, 0.1, - 56.4 + Math.sin(k * 1.7) * 1.1 ], [ 0, 0, 0 ], [ 6, 1, 0.8 ]))
        for(let k = 0; k < 40; k++)
            pieces.push(box(3 + k % 4, 0.05, 0.3, '#d8fff4', [ (this.next() * 2 - 1) * 170, 0.19, - 66 - this.next() * 70 ]))
        for(const [ x, z, s, turn ] of this.scatter(34, 2.6, { isFree: isLand }))
            pieces.push(this.prop('palm', x, z, turn, s * 1.35))
        for(const [ x, z, s, turn ] of this.scatter(10, 2.4, { isFree: isLand }))
            pieces.push(this.prop('rock', x, z, turn, s))
        // Parasols and towels
        for(const [ x, z, , turn ] of this.scatter(13, 3, { x: 80, z: 50, isFree: isLand }))
        {
            const colour = COLOURS[Math.floor(turn * 3) % 6]
            pieces.push(tube(0.06, 0.06, 2.6, 5, '#fff6e6', [ x, 1.3, z ]), part(new THREE.ConeGeometry(1.7, 0.8, 8), colour, [ x, 2.7, z ]), part(new THREE.ConeGeometry(1.0, 0.5, 8), '#fff6e6', [ x, 2.95, z ]), box(2.1, 0.06, 0.95, colour, [ x + 1.7, 0.1, z ], [ 0, turn, 0 ]))
        }
        // Boats
        for(const [ x, z, colour ] of [ [ - 60, - 84, '#e0342c' ], [ 20, - 96, '#ffb02e' ], [ 78, - 78, '#3aa0ff' ] ])
            pieces.push(box(9, 1.6, 3.2, '#fff6e6', [ x, 0.9, z ]), box(9.4, 0.5, 3.5, colour, [ x, 1.6, z ]), tube(0.12, 0.12, 9, 6, '#8a5a3c', [ x, 5.6, z ]), part(new THREE.ConeGeometry(3.4, 7.6, 3), colour, [ x + 0.2, 6.2, z ], [ 0, 0.5, 0 ], [ 1, 1, 0.12 ]))
        // The lighthouse on its rock
        const [ x, z ] = [ - 86, - 66 ]
        pieces.push(part(new THREE.DodecahedronGeometry(9, 0), '#8f7fb4', [ x, 0, z ], [ 0.4, 0.2, 0 ], [ 1.4, 0.6, 1.2 ]))
        for(let k = 0; k < 6; k++)
            pieces.push(tube(3.1 - k * 0.24, 3.34 - k * 0.24, 3.4, 14, k % 2 ? '#fff6e6' : '#e0342c', [ x, 5.6 + k * 3.4, z ]))
        pieces.push(tube(2.6, 2.6, 0.5, 14, '#3a3046', [ x, 24.4, z ]), tube(0.2, 2.3, 2, 14, '#e0342c', [ x, 28, z ]))
        this.add(pieces)
        this.addLight([ [ new THREE.CylinderGeometry(1.5, 1.5, 2.3, 12).translate(x, 25.8, z), [ 3.2, 2.4, 1 ] ] ])
        this.addPlants({ bushes: this.scatter(22, 2, { isFree: isLand }) })
    }

    setStadium()
    {
        const pieces = [], lights = []
        // Walls behind the seats, with a line of light, and four towers of lamps
        for(const [ x, z, w, d ] of [ [ 0, 74, 190, 3 ], [ 0, - 64, 190, 3 ], [ 85, 5, 3, 140 ], [ - 85, 5, 3, 140 ] ])
        {
            pieces.push(box(w, 11, d, '#3a2f52', [ x, 5.5, z ]), box(w + 0.4, 0.8, d + 0.4, '#5d4c78', [ x, 11.2, z ]))
            lights.push([ new THREE.BoxGeometry(w > d ? w : 0.2, 0.3, w > d ? 0.2 : d).translate(x + (w > d ? 0 : - Math.sign(x) * 1.75), 9.6, z + (w > d ? - Math.sign(z) * 1.75 : 0)), w > d ? GOLD : PINK ])
        }
        for(const sx of [ - 1, 1 ])
            for(const sz of [ - 1, 1 ])
            {
                const x = sx * 80, z = 5 + sz * 63
                pieces.push(tube(0.7, 1.1, 27, 8, '#574a66', [ x, 13.5, z ]))
                const turn = Math.atan2(- x, - z)
                const matrix = new THREE.Matrix4().makeRotationY(turn).setPosition(x, 28, z)
                pieces.push(box(11, 6, 0.7, '#241c2c').applyMatrix4(matrix))
                for(let a = 0; a < 5; a++)
                    for(let b = 0; b < 3; b++)
                        lights.push([ new THREE.CylinderGeometry(0.75, 0.75, 0.2, 8).rotateX(Math.PI / 2).translate(- 4 + a * 2, - 1.8 + b * 1.8, 0.42).applyMatrix4(matrix), [ 3.6, 3.2, 2.3 ] ])
            }
        // Boards beside the track with what the portfolio is about
        const names = [ 'KAUSHIK DB', 'SkinFair AI', 'NEXXSNAP', 'NEXXUS29', 'Security tools' ]
        const places = [ [ 12, 21, 0 ], [ - 30, - 27, 0 ], [ 14, - 3.5, 0 ] ]
        for(const [ x, z ] of places)
            pieces.push(box(22, 1.5, 0.3, '#241c2c', [ x, 0.9, z ]))
        this.add(pieces, { shadow: false })
        this.addLight(lights)
        places.forEach(([ x, z ], i) =>
        {
            for(const side of [ - 1, 1 ])
                this.addBoard(21.6, 1.3, 1024, (c, w, h) =>
                {
                    c.fillStyle = [ '#ff5a26', '#241c2c', '#ffb81f' ][i]
                    c.fillRect(0, 0, w, h)
                    c.fillStyle = i === 2 ? '#241c2c' : '#ffffff'
                    c.font = '900 40px Nunito, sans-serif'
                    c.textAlign = 'center'
                    c.textBaseline = 'middle'
                    for(let k = 0; k < 3; k++)
                        c.fillText(names[(i * 2 + k) % 5], w * (k + 0.5) / 3, h / 2 + 3)
                }, { position: [ x, 0.92, z + side * 0.17 ], rotation: [ 0, side > 0 ? 0 : Math.PI, 0 ] })
        })
        // Big number on the ground, seen in the jumps
        const middle = [ - 6, 21 ]
        this.add([ tube(5.4, 5.4, 0.08, 30, '#ffd45e', [ - 38, 0.04, 21 ]), tube(4.8, 4.8, 0.1, 30, '#4b3266', [ - 38, 0.05, 21 ]), box(1.3, 0.1, 6, '#ffd45e', [ - 38, 0.07, 21 ]), box(3.4, 0.1, 1, '#ffd45e', [ - 38, 0.07, 23.6 ]) ], { shadow: false })
        this.fireworks = [ [ - 60, - 58 ], [ 0, - 60 ], [ 60, - 58 ], middle ]
    }

    /**
     * Race
     */
    reset()
    {
        this.isDown = false
        this.fallen = 0
        this.cup.visible = false
        this.game.party?.moto?.begin(this)
    }

    stop()
    {
        this.sounds.stop()
        this.game.party?.moto?.end()
    }

    // True when the rider takes one
    takeCan(local)
    {
        for(const can of this.canPlaces)
            if(can.rest <= 0 && Math.abs(can.x - local.x) < 1.5 && Math.abs(can.z - local.z) < 1.5 && Math.abs(can.y - local.y) < 2.2)
            {
                can.rest = 7
                return can
            }
        return null
    }

    updateCans(delta)
    {
        const { dummy_: dummy, cans } = this
        this.canPlaces.forEach((can, i) =>
        {
            can.rest -= delta
            dummy.position.set(can.x, can.y + Math.sin(this.time * 2.6 + i) * 0.12, can.z)
            dummy.rotation.set(0.25, this.time * 2 + i, 0)
            dummy.scale.setScalar(can.rest > 0 ? 0.0001 : 1)
            dummy.updateMatrix()
            cans.setMatrixAt(i, dummy.matrix)
        })
        cans.instanceMatrix.needsUpdate = true
    }

    update(delta, local)
    {
        this.time += delta
        this.fallen += ((this.isDown ? 1 : 0) - this.fallen) * Math.min(1, delta * 14)
        this.gate_.rotation.z = - this.fallen * 1.52
        if(this.cup.visible)
            this.cup.rotation.y += delta * 1.4
        this.updateCans(delta)
        // Loud where the seats are, everywhere in the stadium
        const away = this.isStadium ? 0 : Math.hypot(Math.max(0, Math.abs(local.x) - 34), local.z - 52)
        this.sounds.update(this.cheer.value, 1 - Math.min(0.75, away / 110), this.isStadium)
        this.game.party?.moto?.update(delta, local)
    }
}
