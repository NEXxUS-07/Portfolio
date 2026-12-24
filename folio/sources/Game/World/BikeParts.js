import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Game } from '../Game.js'
import { box, part, tube } from './Props.js'

const GOLD = '#ffb81f', STEEL = '#c9d2de', ORANGE = '#ff5a26'
const both = (create) => [ create(- 1), create(1) ]

// What each part of data/championship.js adds, and where: "lean" is the bike, "steering" turns with the handlebar
const PIECES = {
    tyres: { rearWheel: () => rim(), frontWheel: () => rim() },
    exhaust: { lean: () => [ tube(0.075, 0.06, 0.62, 10, STEEL, [ - 1.02, 1.0, 0.21 ], [ 0, 0, 1.4 ]), tube(0.085, 0.085, 0.1, 10, '#5b6bd6', [ - 1.32, 1.05, 0.21 ], [ 0, 0, 1.4 ]) ] },
    guards: { steering: () => both(s => box(0.045, 0.17, 0.3, ORANGE, [ 0.11, 1.46, s * 0.44 ], [ 0, s * 0.35, 0 ])) },
    tank: { lean: () => [ tube(0.07, 0.07, 0.42, 10, '#2fc8ff', [ - 0.72, 0.8, 0.24 ], [ 0, 0, 1.4 ]), tube(0.03, 0.03, 0.1, 6, STEEL, [ - 0.47, 0.76, 0.24 ], [ 0, 0, 1.4 ]) ] },
    wings: { lean: () => both(s => box(0.42, 0.025, 0.16, ORANGE, [ 0.3, 1.1, s * 0.37 ], [ s * 0.45, s * - 0.18, 0.15 ])) },
    plate: { steering: () => [ box(0.03, 0.4, 0.38, GOLD, [ 0.125, 1.2, 0 ]), box(0.035, 0.26, 0.055, '#241c2c', [ 0.13, 1.2, 0 ]), box(0.035, 0.045, 0.14, '#241c2c', [ 0.13, 1.08, 0 ]), box(0.035, 0.045, 0.09, '#241c2c', [ 0.13, 1.3, 0.03 ]) ] }
}
const rim = () => [ part(new THREE.TorusGeometry(0.3, 0.022, 5, 26), GOLD) ]

/**
 * Parts won in the championship, on the bike of the rider
 */
export class BikeParts
{
    static meshes = []

    static show(names)
    {
        const game = Game.getInstance()
        const chassis = game.world.visualVehicle?.parts.chassis
        if(!chassis)
            return
        for(const mesh of BikeParts.meshes)
        {
            mesh.removeFromParent()
            mesh.geometry.dispose()
        }
        BikeParts.meshes = []
        const places = {}
        for(const name of names)
            for(const place in PIECES[name])
                (places[place] ??= []).push(...PIECES[name][place]())
        for(const place in places)
        {
            const parent = chassis.getObjectByName(place)
            if(!parent)
                continue
            const geometry = mergeGeometries(places[place])
            geometry.setAttribute('tint', new THREE.Float32BufferAttribute(new Float32Array(geometry.attributes.position.count * 3).fill(1.15), 3))
            const mesh = new THREE.Mesh(geometry, game.world.biomes.material)
            mesh.receiveShadow = true
            parent.add(mesh)
            BikeParts.meshes.push(mesh)
        }
    }
}
