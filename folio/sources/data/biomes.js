import layout from './biomesLayout.json'
import roads from './biomesRoads.json'

// Made by scripts/terrain.py: [ type, x, z, rotation, scale ]. "@n" stacks an object n steps up.
export { layout }

// Middle of the ring road, a point every 3 metres
export { roads }

// [ name, x, z, rotation ]
export const respawns = [
    [ 'desert', 112, 40, - 0.35 ],
    [ 'oasis', 166, 138, 1.57 ],
]

export const signs = [
    { type: 'sign', x: 80, z: 27, title: 'Fire canyon', text: 'A volcano, mines, cannons and a bomber plane. Race three rivals, survive the bombing or blow everything up.' },
]
