import layout from './biomesLayout.json'

// Made by scripts/terrain.py: [ type, x, z, rotation, scale ]. "@n" stacks an object n steps up.
export { layout }

// [ name, x, z, rotation ]
export const respawns = [
    [ 'desert', 117, 42, - 0.35 ],
    [ 'oasis', 212, 124, 1.57 ],
    [ 'winter', 117, - 42, 0.35 ],
    [ 'lake', 174, - 66, 1 ],
]

export const signs = [
    { type: 'sign', x: 80, z: 27, title: 'Desert', text: 'Dunes, an oasis and a pyramid. Follow the road.' },
    { type: 'sign', x: 82, z: - 23, title: 'Snow land', text: 'A pine forest and a frozen lake. Mind the ice.' },
    { type: 'sign', x: 208.5, z: 8, title: 'Desert / Snow land', text: 'The road goes both ways.' },
]
