import * as THREE from 'three/webgpu'
import { attribute, normalWorld } from 'three/tsl'
import { Game } from '../Game.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'

const COUNT = 1500                              // Pieces of track, the oldest are used again
const LENGTH = 0.45                             // Metres of a piece
const ACROSS = [ - 0.42, - 0.24, 0, 0.24, 0.42 ]    // Bank, edge, floor, edge, bank
const SOILS = { mud: [ '#3b2515', '#4a301c', '#170e08' ], snow: [ '#e3ebf4', '#ffffff', '#a9b9cc' ] }
// Lumps: the same place is always the same
const lump = (x, z) => { const n = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return n - Math.floor(n) }
const VERTS = ACROSS.length * 2, INDEX = (ACROSS.length - 1) * 6

/**
 * What the tyres leave in soft ground: a dark wet floor between two banks, higher the deeper the wheel stands in it. The physics has the
 * same ruts, see CarPhysics.js. One mesh, one draw, and only new pieces are sent to the graphics card
 */
export class RutMarks
{
    constructor()
    {
        this.game = Game.getInstance()
        this.last = new Map()
        this.next = 0
        const geometry = this.geometry = new THREE.BufferGeometry()
        const add = (name) =>
        {
            const item = new THREE.BufferAttribute(new Float32Array(COUNT * VERTS * 3), 3)
            item.setUsage(THREE.DynamicDrawUsage)
            geometry.setAttribute(name, item)
            return item
        }
        this.position = add('position')
        this.colour = add('color')
        const normal = add('normal')
        normal.array.forEach((_, i) => { normal.array[i] = i % 3 === 1 ? 1 : 0 })
        const index = new Uint16Array(COUNT * INDEX), n = ACROSS.length
        for(let p = 0, k = 0; p < COUNT; p++)
            for(let i = 0; i < n - 1; i++)
            {
                const a = p * VERTS + i, b = a + n
                index.set([ a, b, a + 1, a + 1, b, b + 1 ], k)
                k += 6
            }
        geometry.setIndex(new THREE.BufferAttribute(index, 1))
        this.mesh = new THREE.Mesh(geometry, new MeshDefaultMaterial({ colorNode: attribute('color', 'vec3'), normalNode: normalWorld, hasWater: false, side: THREE.DoubleSide }))
        this.mesh.frustumCulled = false
        this.mesh.receiveShadow = true
        this.mesh.visible = false
        this.game.scene.add(this.mesh)
        this.soils = Object.fromEntries(Object.entries(SOILS).map(([ name, list ]) => [ name, list.map(value => new THREE.Color(value)) ]))
        this.side = new THREE.Vector3()
        this.up = new THREE.Vector3()
    }

    clear()
    {
        this.position.array.fill(0)
        this.position.needsUpdate = true
        this.last.clear()
        this.mesh.visible = false
    }

    // "key" is one wheel of one car, "point" where it stands, "turn" how the car is turned, "sink" how deep
    add(key, point, turn, sink, { isSnow = false } = {})
    {
        const { side, up, last } = this
        up.set(0, 1, 0).applyQuaternion(turn)
        side.set(0, 0, 1).applyQuaternion(turn)
        const line = last.get(key) ?? { x: 0, y: 0, z: 0, row: null }
        const away = Math.hypot(point.x - line.x, point.y - line.y, point.z - line.z)
        if(line.row && away < LENGTH)
            return
        const bank = 0.03 + Math.min(0.12, sink * 0.32), row = []
        for(const [ i, out ] of ACROSS.entries())
        {
            // The wheel stands in the rut, the picture lies on the ground beside it
            const rough = lump(point.x + i, point.z), high = sink + (i % 4 === 0 ? - 0.02 : i === 2 ? 0.02 : bank * (0.35 + rough * 0.9)), wide = i === 2 ? out : out * (0.86 + rough * 0.34)
            row.push(point.x + side.x * wide + up.x * high, point.y + side.y * wide + up.y * high, point.z + side.z * wide + up.z * high)
        }
        if(line.row && away < 1.6)
        {
            const start = this.next * VERTS * 3, colours = this.soils[isSnow ? 'snow' : 'mud']
            this.position.array.set(line.row, start)
            this.position.array.set(row, start + row.length)
            for(let i = 0; i < VERTS; i++)
            {
                const at = i % ACROSS.length, colour = colours[at === 2 ? 2 : at % 4 ? 1 : 0]
                const at3 = start + i * 3, shade = 0.72 + lump(this.position.array[at3], this.position.array[at3 + 2]) * 0.5
                this.colour.array[at3] = colour.r * shade
                this.colour.array[at3 + 1] = colour.g * shade
                this.colour.array[at3 + 2] = colour.b * shade
            }
            for(const item of [ this.position, this.colour ])
            {
                item.addUpdateRange(start, VERTS * 3)
                item.needsUpdate = true
            }
            this.next = (this.next + 1) % COUNT
            this.mesh.visible = true
        }
        last.set(key, { x: point.x, y: point.y, z: point.z, row })
    }

    // Sent: the ranges of the last frame are not needed again
    update()
    {
        for(const item of [ this.position, this.colour ])
            item.version === item.userData?.version ? item.clearUpdateRanges() : (item.userData = { version: item.version })
    }
}
