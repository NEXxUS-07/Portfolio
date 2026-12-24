import * as THREE from 'three/webgpu'
import plants from '../../data/plants.json'

// Where each model of the first island gets its places from, and how high it stands
const KINDS = {
    birch: [ 'birchTreesReferencesModel', 0 ], oak: [ 'oakTreesReferencesModel', 0 ], cherry: [ 'cherryTreesReferencesModel', 0 ],
    bushes: [ 'bushesReferences', 0.75 ], flowers: [ 'flowersReferencesModel', 0.4 ], poleLights: [ 'poleLightsModel', 1.7 ],
    lanterns: [ 'lanternsModel', 0.5 ], benches: [ 'benchesModel', 0.78 ]
}

/**
 * The same trees, bushes, flowers and lamps in the canyon and the city: more places for the models of the first island.
 * They are drawn together with the others, so they cost next to nothing. Made by scripts/terrain.py.
 */
export const plant = ({ resources, terrain }) =>
{
    for(const kind in KINDS)
    {
        const [ name, height ] = KINDS[kind]
        const { scene } = resources[name]
        const first = scene.children[0]
        for(const [ x, z, rotation, scale ] of plants[kind])
        {
            const place = kind === 'flowers' || kind === 'bushes' ? new THREE.Object3D() : first.clone()
            place.position.set(x, terrain.getHeight(x, z) + height, z)
            place.rotation.set(0, rotation, 0)
            place.scale.copy(first.scale).multiplyScalar(scale)
            scene.add(place)
        }
        scene.updateMatrixWorld(true)
    }
}
