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
    [ 'city', 168, - 34, 1.57 ],
    [ 'rooftops', 132, - 70, 0 ],
    [ 'dragRace', 247, - 92, 0 ],
    [ 'airfield', 176, - 7, 0 ],
    [ 'lighthouse', 110, 17, 0.5 ],
    [ 'worlds', 90, 45, 2.36 ],
    [ 'train', - 45.5, 127.2, 2.42 ],
    [ 'wall', 102.5, - 1.7, 2.79 ],
]

export const signs = [
    { type: 'sign', x: 80, z: 27, title: 'Fire canyon', text: 'A volcano, mines, cannons and a bomber plane. Race three rivals, survive the bombing or blow everything up.' },
    { type: 'sign', x: 84, z: 13, title: 'Tokyo', text: 'It is always night there. Cross Shibuya, jump from roof to roof, read my skills on the walls and win the drag race.' },
    { type: 'sign', x: - 51.5, z: 114.5, title: 'Train heist', text: 'Call the train, ride up the ramp and land on the roof. Grab the gold and reach the safe in 60 seconds. For all of it, land on the last car.' },
    { type: 'sign', x: 280, z: - 35, rotation: 2.7, title: 'Train heist', text: 'Call the train, ride up the ramp and land on the roof. Grab the gold and reach the safe in 60 seconds. For all of it, land on the last car.' },
]

// Ramps for tricks on the home island, on flat ground with nothing around. Forward is the way up
export const ramps = [
    { type: 'ramp', x: 5, z: 23, rotation: 0, scale: 1.15 },
    { type: 'ramp', x: 50, z: - 34, rotation: 3.93, scale: 1.15 },
]
