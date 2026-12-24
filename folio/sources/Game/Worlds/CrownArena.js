import * as THREE from 'three/webgpu'
import { World } from './World.js'
import { box, part, tube } from '../World/Props.js'
import { clamp } from '../utilities/maths.js'

const GOLD = [ 3, 1.8, 0.4 ], CYAN = [ 0.25, 1.7, 2.8 ]
const HALF = { x: 40, z: 27 }           // Playground, from the middle
const RAMPS = [ [ - 16, 0, 0 ], [ 16, 0, Math.PI ], [ 0, - 15, - Math.PI / 2 ], [ 0, 15, Math.PI / 2 ] ]
const ROCKS = [ [ - 23, - 13, 2.6 ], [ 23, 13, 2.6 ], [ - 23, 13, 2.2 ], [ 23, - 13, 2.2 ], [ - 7.5, 8, 1.5 ], [ 7.5, - 8, 1.5 ], [ - 7.5, - 8, 1.5 ], [ 7.5, 8, 1.5 ] ]

/**
 * Playground of Crown Chase: flat sand, rocks to turn around and four ramps. The rules are in Party/Crown.js
 */
export default class CrownArena extends World
{
    static HALF = HALF

    constructor(worlds, item)
    {
        super(worlds, item, [ 0, 0, 1640 ], { spawn: [ - 34, 0, 0 ], fog: { near: 40, far: 135 }, progress: 0.07 })
        // What the computer riders go around: [ x, z, radius ]
        this.obstacles = [ ...ROCKS.map(([ x, z, r ]) => [ x, z, r + 1.1 ]), ...RAMPS.map(([ x, z ]) => [ x, z, 3.1 ]) ]
    }

    async build()
    {
        const width = HALF.x * 2, depth = HALF.z * 2
        this.addGround(width, depth)
        this.addEarth(width, depth)
        this.addPlants({
            bushes: this.getHedge(width + 4, depth + 4),
            cherry: [ [ - 46, - 12, 1.2 ], [ 47, 10, 1.3 ], [ - 14, 33, 1.2 ], [ 18, - 33, 1.2 ] ],
            birch: [ [ - 47, 14, 1.2 ], [ 47, - 14, 1.2 ], [ 12, 34, 1.2 ], [ - 20, - 34, 1.3 ] ],
            oak: [ [ 32, 34, 1.2 ], [ - 36, - 33, 1.2 ], [ 2, - 35, 1.1 ], [ - 36, 33, 1.2 ] ]
        })

        const pieces = []
        for(const [ x, z, r ] of ROCKS)
        {
            pieces.push(part(new THREE.DodecahedronGeometry(r, 0), '#8f7fb4', [ x, r * 0.45, z ], [ x, z, 0 ]), part(new THREE.DodecahedronGeometry(r * 0.45, 0), '#7a6a9e', [ x + r * 0.8, r * 0.2, z + r * 0.7 ], [ z, x, 1 ]))
            this.collide([ [ x, 0, z, r * 1.5, r * 1.3, r * 1.5 ], [ x, 0, z, r * 1.5, r * 1.3, r * 1.5, Math.PI / 4 ] ])
        }
        // Red ramps, as on the island
        for(const [ x, z, turn ] of RAMPS)
        {
            const slope = 0.3, length = 5, c = Math.cos(turn), s = Math.sin(turn)
            const at = (a, y, b) => [ x + a * c + b * s, y, z - a * s + b * c ]
            const shape = new THREE.Shape([ new THREE.Vector2(- length / 2, 0), new THREE.Vector2(length / 2, 0), new THREE.Vector2(length / 2, length * Math.tan(slope)) ])
            const wedge = new THREE.ExtrudeGeometry(shape, { depth: 4, bevelEnabled: false })
            wedge.translate(0, 0, - 2)
            pieces.push(part(wedge, '#d8362f', [ x, 0, z ], [ 0, turn, 0 ]))
            for(const b of [ - 1.2, 0, 1.2 ])
                pieces.push(part(new THREE.BoxGeometry(length * 0.8, 0.05, 0.3).rotateZ(slope), '#fff0d8', at(0, length / 2 * Math.tan(slope) + 0.07, b), [ 0, turn, 0 ]))
            const long = length / Math.cos(slope)
            const [ px, , pz ] = at(0.15, 0, 0)
            this.collide([ [ px, length / 2 * Math.tan(slope) - 0.52, pz, long, 0.52, 4, turn, slope ] ], 'floor', 0.6)
        }
        // Middle, where the crown waits
        pieces.push(tube(3.4, 3.6, 0.06, 28, '#fff0d8', [ 0, 0.02, 0 ]), tube(3, 3, 0.07, 28, '#f07a3a', [ 0, 0.025, 0 ]))
        // Flags at the corners
        for(const sx of [ - 1, 1 ])
            for(const sz of [ - 1, 1 ])
                pieces.push(tube(0.12, 0.16, 7, 6, '#574a66', [ sx * (HALF.x - 1.5), 3.5, sz * (HALF.z - 1.5) ]), box(2.4, 1.3, 0.08, sx * sz > 0 ? '#ffc53d' : '#ff5436', [ sx * (HALF.x - 1.5) - sx * 1.25, 6.2, sz * (HALF.z - 1.5) ]))
        this.add(pieces)

        // Crown: five points around a ring
        this.crown = new THREE.Group()
        const crown = [ part(new THREE.CylinderGeometry(0.5, 0.44, 0.26, 10, 1, true), '#ffb81f') ]
        const gems = []
        for(let i = 0; i < 5; i++)
        {
            const angle = i / 5 * Math.PI * 2
            crown.push(part(new THREE.ConeGeometry(0.17, 0.42, 4), '#ffb81f', [ Math.cos(angle) * 0.47, 0.3, Math.sin(angle) * 0.47 ]))
            gems.push([ new THREE.IcosahedronGeometry(0.08).translate(Math.cos(angle) * 0.47, 0.55, Math.sin(angle) * 0.47), GOLD ], [ new THREE.IcosahedronGeometry(0.075).translate(Math.cos(angle + 0.63) * 0.48, 0, Math.sin(angle + 0.63) * 0.48), i % 2 ? CYAN : [ 3, 0.3, 0.4 ] ])
        }
        crown.push(part(new THREE.TorusGeometry(0.46, 0.06, 5, 18).rotateX(Math.PI / 2), '#ffd45e', [ 0, - 0.12, 0 ]))
        this.add(crown, { parent: this.crown })
        this.addLight(gems, this.crown)
        this.group.add(this.crown)
        this.beam = this.addLight([ [ new THREE.BoxGeometry(0.1, 12, 0.1).translate(0, 7, 0), GOLD ] ])
        this.mark = this.addLight([ [ new THREE.RingGeometry(1.35, 1.55, 30).rotateX(- Math.PI / 2), GOLD ] ])
        this.mark.position.y = 0.07
        this.addExit(- 38, - 20, '#ffc53d')
    }

    getSpawn(index)
    {
        const angle = Math.PI + index * 2.4
        return [ Math.cos(angle) * 27, Math.sin(angle) * 19 ]
    }

    // On a head or in the middle. "place" is in this world
    setCrown(place, isHeld, isMine)
    {
        this.crown.position.set(place.x, place.y, place.z)
        this.crown.rotation.y = this.time * (isHeld ? 1.2 : 2.4)
        this.crown.scale.setScalar(isMine ? 0.62 : isHeld ? 1 : 1.9)
        this.beam.visible = !isMine
        this.beam.position.set(place.x, place.y, place.z)
        this.mark.position.set(place.x, 0.07, place.z)
        this.mark.scale.setScalar(1 + Math.sin(this.time * 5) * 0.1)
    }

    // Nearest free place
    keepIn(point, margin = 1.2)
    {
        point.x = clamp(point.x, - HALF.x + margin, HALF.x - margin)
        point.z = clamp(point.z, - HALF.z + margin, HALF.z - margin)
        for(const [ x, z, r ] of this.obstacles)
        {
            const dx = point.x - x, dz = point.z - z, away = Math.hypot(dx, dz)
            if(away < r)
            {
                point.x = x + dx / (away || 1) * r
                point.z = z + dz / (away || 1) * r
            }
        }
    }

    reset()
    {
        this.game.party?.crown?.begin(this)
    }

    stop()
    {
        this.game.party?.crown?.end()
    }

    update(delta, local)
    {
        this.time += delta
        this.game.party?.crown?.update(delta, local)
    }
}
