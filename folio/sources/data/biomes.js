import layout from './biomesLayout.json'
import roads from './biomesRoads.json'

// Made by scripts/terrain.py: [ type, x, z, rotation, scale ]. "@n" stacks an object n steps up.
export { layout }

// Middle of each ring road, a point every 3 metres
export { roads }

// [ name, x, z, rotation ]
export const respawns = [
    [ 'desert', 112, 40, - 0.35 ],
    [ 'oasis', 166, 138, 1.57 ],
    [ 'winter', 116, - 40, 0.35 ],
    [ 'lake', 176, - 62, 1 ],
]

export const signs = [
    { type: 'sign', x: 80, z: 27, title: 'Fire canyon', text: 'A volcano, mines, cannons and a bomber plane. Race three rivals, survive the bombing or blow everything up.' },
    { type: 'sign', x: 82, z: - 23, title: 'Ice ring', text: 'A fast ring around a frozen lake, with ice spikes, giant snowballs and a helicopter. Race three rivals, survive the bombing or blow everything up.' },
    { type: 'sign', x: 208.5, z: 8, title: 'Fire / Ice', text: 'The road goes both ways.' },
]
