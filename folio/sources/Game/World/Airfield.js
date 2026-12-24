import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { attribute } from 'three/tsl'
import { Game } from '../Game.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'
import { ball, box, part, tube } from './Props.js'

// Same place as in scripts/terrain.py. The plane waits at the west end, next to the road
export const RUNWAY = { west: 186, east: 258, z: - 9, park: 195, touch: 246 }
const HANGAR = { x: 206, z: 7 }
const TAR = '#54495f', CREAM = '#fff3e2', RED = '#ff5436', DARK = '#3a3350', YELLOW = '#ffc53d'

/**
 * Where the plane takes off and lands: a runway, a hangar and a windsock
 */
export class Airfield
{
    constructor()
    {
        this.game = Game.getInstance()
        const { west, east, z } = RUNWAY
        const middle = (west + east) / 2, length = east - west
        const parts = [
            box(length + 4, 0.1, 12, TAR, [ middle, 0, z ]),
            ...[ - 5.5, 5.5 ].map(side => box(length + 2, 0.02, 0.22, CREAM, [ middle, 0.06, z + side ])),
            ...Array.from({ length: 9 }, (_, i) => box(3.6, 0.02, 0.36, CREAM, [ west + 12 + i * 6.2, 0.06, z ])),
            ...[ west + 1.8, east - 1.8 ].flatMap(x => [ - 4, - 2.7, - 1.4, 1.4, 2.7, 4 ].map(side => box(3.4, 0.02, 0.6, CREAM, [ x, 0.06, z + side ]))),
            ...Array.from({ length: 10 }, (_, i) => [ - 6.4, 6.4 ].flatMap(side => [ tube(0.09, 0.12, 0.3, 6, DARK, [ west + i * 8, 0.15, z + side ]), ball(0.13, i % 2 ? '#8fe8ff' : YELLOW, [ west + i * 8, 0.36, z + side ]) ])).flat(),
            // Hangar, open to the runway
            part(new THREE.CylinderGeometry(4.6, 4.6, 8, 14, 1, false, 0, Math.PI), RED, [ HANGAR.x, 0.9, HANGAR.z ], [ 0, Math.PI / 2, Math.PI / 2 ]),
            box(9.2, 1, 8, CREAM, [ HANGAR.x, 0.45, HANGAR.z ]),
            box(6.4, 3.3, 0.2, DARK, [ HANGAR.x, 1.65, HANGAR.z - 4.05 ]), box(7, 0.3, 0.4, YELLOW, [ HANGAR.x, 3.4, HANGAR.z - 4.1 ]),
            ...[ - 2.4, - 1.2, 0, 1.2, 2.4 ].map(x => box(0.07, 3.2, 0.24, '#5d5478', [ HANGAR.x + x, 1.62, HANGAR.z - 4.08 ])),
            // Windsock
            tube(0.07, 0.1, 5, 6, CREAM, [ 179, 2.5, - 16 ]),
            ...[ 0, 1, 2, 3 ].map(i => tube(0.42 - i * 0.08, 0.34 - i * 0.08, 0.62, 10, i % 2 ? CREAM : RED, [ 179.4 + i * 0.6, 4.75 - i * 0.07, - 16 ], [ 0, 0, Math.PI / 2 - 0.12 ])),
            // Barrels and a crate by the hangar
            ...[ [ 212, 4 ], [ 213, 5.1 ], [ 212.2, 6 ] ].map(([ x, z_ ], i) => tube(0.42, 0.42, 1.2, 10, i === 1 ? YELLOW : RED, [ x, 0.6, z_ ]))
        ]
        const material = new MeshDefaultMaterial({ colorNode: attribute('color', 'vec3'), hasWater: false, hasLightBounce: false })
        const mesh = new THREE.Mesh(mergeGeometries(parts), material)
        mesh.castShadow = mesh.receiveShadow = true
        this.game.scene.add(mesh)

        const solid = (x, y, z_, size) => this.game.objects.add(null, { type: 'fixed', position: new THREE.Vector3(x, y, z_), friction: 0.5, colliders: [ { shape: 'cuboid', parameters: size, category: 'object' } ] })
        solid(HANGAR.x, 2.5, HANGAR.z, [ 4.6, 2.5, 4 ])
        solid(179, 2.5, - 16, [ 0.12, 2.5, 0.12 ])
        solid(212.4, 0.6, 5, [ 0.9, 0.6, 1.4 ])
    }
}
