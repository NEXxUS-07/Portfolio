import * as THREE from 'three/webgpu'
import { attribute, cameraPosition, Fn, mix, positionWorld, sin, texture, time, vec2, vec3, vec4 } from 'three/tsl'
import { Land, SEA, smooth } from './Land.js'
import { AmazonAnimals } from './AmazonAnimals.js'
import { jungle } from './jungle.js'
import { ball, box, part, tube } from '../World/Props.js'
import { daylight } from '../World/Wild.js'
import data from '../../data/amazon.json'

// How wet it is, and how much bare rock
const SOILS = { Mud: [ 0.85, 0 ], 'Mud hole': [ 1, 0 ], Swamp: [ 1, 0 ], 'Leaf track': [ 0.3, 0 ], 'Rock steps': [ 0.1, 1 ], 'Rock garden': [ 0.15, 0.9 ], River: [ 0.7, 0.2 ], Roots: [ 0.45, 0 ], 'Side slope': [ 0.2, 0.15 ] }

/**
 * The Amazon: a ring of jungle around the whole island, with 3.29 kilometres of trail from the river bank to the lost temple.
 * It belongs to the same map. Worlds.js loads it when the rider comes near and shows it from then on.
 * Made by scripts/amazon.py. The rules are those of World/Trail.js, which takes the trail from here.
 */
export default class Amazon extends Land
{
    constructor(worlds, item)
    {
        const small = [ 'fern', 'bush', 'heliconia', 'mushroom', 'lily', 'roots', 'leaves' ], solid = [ 'kapok', 'hut', 'boulder', 'jungle', 'acai' ]
        super(worlds, item, { origin: [ 120, - 3.3, 0 ], rows: 561, half: 420, chunks: 16, files: { heights: 'amazon/heights.bin?cb=3', trail: 'amazon/trail.png?cb=3' }, data, soils: SOILS, props: jungle, small, solid, sunk: [ 'kapok', 'jungle' ], grass: { from: 246 } },
            { fog: { a: '#d9e2c8', b: '#a9bfae', near: 20, far: 128 }, light: { strength: 1, ...daylight } })
    }

    setAnimals()
    {
        this.animals = new AmazonAnimals(this)
    }

    // 1 on the sand next to the island and at the sea outside
    getBeach(x, z, y)
    {
        const away = Math.hypot(x, z) + Math.sin(x * 0.21) * 2 + Math.sin(z * 0.17) * 2
        return Math.max(smooth(SEA + 1.9, SEA + 1, y), smooth(264, 250, away) * smooth(SEA + 6, SEA + 2.5, y))
    }

    // One ribbon from the mountains to the sea, white where it falls
    setWater()
    {
        const { river } = data, position = [], flow = [], index = []
        const edge = [ - 1, - 0.45, 0.45, 1 ]
        let along = 0
        river.forEach(([ x, z, y ], i) =>
        {
            const [ ax, az, ay ] = river[Math.max(0, i - 1)], [ bx, bz, by ] = river[Math.min(river.length - 1, i + 1)]
            const length = Math.hypot(bx - ax, bz - az) || 1, falls = smooth(0.4, 1.4, Math.abs(by - ay) / length)
            along += i ? Math.hypot(x - ax, z - az) + Math.abs(y - ay) : 0
            for(const side of edge)
            {
                position.push(x - (bz - az) / length * side * 6.6, y, z + (bx - ax) / length * side * 6.6)
                flow.push(side, along, falls)
            }
            if(i < river.length - 1)
                for(let k = 0; k < 3; k++)
                {
                    const a = i * 4 + k
                    index.push(a, a + 4, a + 1, a + 1, a + 4, a + 5)
                }
        })
        const geometry = new THREE.BufferGeometry()
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
        geometry.setAttribute('flow', new THREE.Float32BufferAttribute(flow, 3))
        geometry.setIndex(index)
        const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide })
        const { fog, noises } = this.game
        material.outputNode = Fn(() =>
        {
            const flow = attribute('flow', 'vec3')
            const speed = flow.z.mul(5).add(1.2)
            const cloud = texture(noises.perlin, vec2(positionWorld.x.mul(0.05), flow.y.mul(0.035).sub(time.mul(speed).mul(0.035)))).r
            const wave = sin(flow.y.mul(1.3).sub(time.mul(speed)).add(cloud.mul(9))).mul(0.5).add(0.5)
            const colour = mix(vec3(0.05, 0.085, 0.05), vec3(0.13, 0.19, 0.12), cloud.smoothstep(0.35, 0.7)).toVar()
            colour.addAssign(wave.smoothstep(0.93, 1).mul(0.16))
            // The sky in it
            const flat = cameraPosition.sub(positionWorld).normalize().y.clamp(0, 1).oneMinus().pow(3)
            colour.assign(mix(colour, fog.color, flat.mul(0.6).add(0.08)))
            colour.assign(mix(colour, vec3(0.92, 1.05, 1.05), flow.z.mul(wave.mul(0.45).add(0.5)).clamp(0, 1)))
            return vec4(mix(colour, fog.color, fog.strength), 1)
        })()
        this.group.add(new THREE.Mesh(geometry, material))
    }

    // The end of the trail: a stepped pyramid with a door of gold, columns and torches
    setEnd()
    {
        const [ x, z, y, turn ] = data.end
        const matrix = new THREE.Matrix4().makeRotationY(turn).setPosition(x, y, z)
        const STONE = '#a09a8c', DARK = '#7b766a', MOSS = '#66793a', GOLD = '#ffc83a'
        const at = 17.5             // Behind the place where the trail ends
        const pieces = [
            ...[ 0, 1, 2, 3, 4 ].flatMap(i => { const w = 19 - i * 3.5, h = 2.1; return [ box(w, h, w, i % 2 ? DARK : STONE, [ at, h * (i + 0.5) - 0.4, 0 ]), box(w + 0.3, 0.3, w + 0.3, i % 2 ? STONE : MOSS, [ at, h * (i + 1) - 0.5, 0 ]) ] }),
            ...Array.from({ length: 16 }, (_, i) => box(0.9, 0.66, 4.4, i % 2 ? '#b3ad9e' : STONE, [ at - 11.6 + i * 0.6, i * 0.64, 0 ])), ...[ - 1, 1 ].map(s => box(11.6, 0.8, 0.7, DARK, [ at - 6.3, 5.2, s * 2.6 ], [ 0, 0, 0.82 ])),
            box(3.4, 3.2, 4, STONE, [ at, 11.6, 0 ]), box(4.2, 0.5, 4.8, MOSS, [ at, 13.4, 0 ]), box(3, 0.7, 3.4, DARK, [ at, 13.9, 0 ]), box(0.2, 2.2, 1.7, '#2e2a26', [ at - 1.7, 11.2, 0 ]),
            ...[ - 1, 1 ].flatMap(s => [ 0, 1, 2 ].flatMap(i => { const h = [ 5, 3.2, 4.4 ][i]; return [ tube(0.62, 0.72, h, 8, i % 2 ? DARK : STONE, [ - 7 + i * 6.4, h / 2 - 0.2, s * 9.6 ]), box(1.8, 0.4, 1.8, i % 2 ? STONE : DARK, [ - 7 + i * 6.4, h, s * 9.6 ]) ] })),
            ...[ - 1, 1 ].flatMap(s => [ box(1.7, 0.7, 1.7, DARK, [ 5.2, 0.2, s * 5.6 ]), box(1.2, 2.4, 1.3, STONE, [ 5.2, 1.7, s * 5.6 ]), box(1.4, 0.34, 1.5, GOLD, [ 5.2, 2.9, s * 5.6 ]), ...[ - 1, 1 ].map(k => box(0.08, 0.26, 0.3, '#2b2233', [ 4.58, 2.1, s * 5.6 + k * 0.32 ])), box(0.24, 0.6, 0.24, '#b3ad9e', [ 4.56, 1.7, s * 5.6 ]), box(0.08, 0.16, 0.7, '#2b2233', [ 4.58, 1.2, s * 5.6 ]) ]),
            part(new THREE.CylinderGeometry(3.6, 3.8, 0.18, 18), DARK, [ 0, 0.02, 0 ]), part(new THREE.CylinderGeometry(3, 3, 0.2, 18), '#b3ad9e', [ 0, 0.05, 0 ]), part(new THREE.CylinderGeometry(1.1, 1.1, 0.22, 8), GOLD, [ 0, 0.07, 0 ]),
            ...Array.from({ length: 26 }, (_, i) => part(new THREE.DodecahedronGeometry(0.5 + i % 3 * 0.22, 0), i % 2 ? '#6fae3e' : '#4f8f3a', [ at + Math.cos(i * 2.4) * (6.6 + i % 4), 1.5 + (i * 7 % 5) * 1.6, Math.sin(i * 2.4) * (6.6 + i % 4) ], [ i, i, 0 ], [ 1.2, 0.6, 1.2 ]))
        ].map(piece => piece.applyMatrix4(matrix))
        this.add(pieces)
        this.addLight([ [ box(0.12, 1.9, 1.3, undefined, [ at - 1.78, 11.2, 0 ]), [ 2.6, 1.7, 0.5 ] ], ...[ - 1, 1 ].map(s => [ ball(0.42, '#ffffff', [ 5.2, 3.4, s * 5.6 ]), [ 3, 1.2, 0.3 ] ]) ].map(([ geometry, colour ]) => [ geometry.applyMatrix4(matrix), colour ]))
        const local = (a, b, c) => new THREE.Vector3(a, b, c).applyMatrix4(matrix)
        const wall = (a, b, w, h, d) => { const p = local(a, 0, b); return [ p.x, p.y - 0.5, p.z, w, h, d, turn ] }
        this.collide([ wall(at, 0, 19, 11, 19), ...[ - 1, 1 ].flatMap(s => [ wall(5.2, s * 5.6, 1.5, 3.4, 1.5), ...[ 0, 1, 2 ].map(i => wall(- 7 + i * 6.4, s * 9.6, 1.3, 4, 1.3)) ]) ])
        this.fires.push(...[ - 1, 1 ].map(s => { const p = local(5.2, 3.5, s * 5.6); return this.at(p.x, p.y, p.z) }))

        // Over the start, high enough for the camera, and far enough ahead to be seen
        const [ sx, sz, sy ] = data.points[13], angle = Math.atan2(data.points[13][1] - data.points[15][1], data.points[15][0] - data.points[13][0])
        const place = new THREE.Vector3(sx, sy + 8.7, sz)
        this.add([ ...[ - 1, 1 ].flatMap(s => [ tube(0.3, 0.42, 9.6, 7, '#8f5c3c', [ 0, 4.6, s * 4.6 ]), part(new THREE.DodecahedronGeometry(0.9, 0), '#6fae3e', [ 0, 9.6, s * 4.7 ], [ s, 0, 0 ], [ 1.2, 0.7, 1.1 ]) ]), box(0.3, 1.9, 9.6, '#5a3320', [ 0, 8.7, 0 ]), box(0.36, 0.16, 9.9, GOLD, [ 0, 9.7, 0 ]) ].map(piece => piece.rotateY(angle).translate(sx, sy, sz)))
        this.addBoard(9, 1.7, 1024, (c, w, h) =>
        {
            c.fillStyle = '#2b2233'
            c.fillRect(0, 0, w, h)
            c.textAlign = 'center'
            c.textBaseline = 'middle'
            c.fillStyle = '#ffffff'
            c.font = '700 128px "Amatic SC", sans-serif'
            c.fillText('Amazon', w * 0.17, h / 2 + 4)
            c.fillStyle = '#ffc83a'
            c.font = '700 78px "Amatic SC", sans-serif'
            c.fillText('3.29 km to the lost temple', w * 0.65, h / 2 + 4)
        }, { position: [ place.x - Math.cos(angle) * 0.2, place.y, place.z + Math.sin(angle) * 0.2 ], rotation: [ 0, angle - Math.PI / 2, 0 ] })
    }

    updateFires(eye)
    {
        super.updateFires(eye)
        // The mist below the fall
        const fall = this.fall ??= this.at(data.fall[0], this.sample(...data.fall) + 1, data.fall[1] + 3)
        if(fall.distanceToSquared(eye) < 6400)
            this.game.world.effects.emit('splash', fall.x + (Math.random() - 0.5) * 7, fall.y, fall.z + (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, 2 + Math.random() * 4, - Math.random() * 3, 2.6)
    }
}
