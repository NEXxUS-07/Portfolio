// In order. "place" is on the map, "event" comes from the game: [ name, value to have ]
export default [
    { title: 'Ride to my projects', help: 'Follow the arrow to the Projects boards.', place: 'projects', event: [ 'areas', 'projects' ], reward: [ 'fire', 'blue' ] },
    { title: 'Open a project', help: 'Stop on the mark and press Enter, or tap Interact.', place: 'projects', event: [ 'projects' ], reward: [ 'bike', 'pink' ] },
    { title: 'Land your first trick', help: 'Press Q, or tap Trick. Steer for a 360.', event: [ 'trick' ], reward: [ 'rider', 'red' ] },
    { title: 'Ride my timeline', help: 'Ride along 4 stops of the Career road.', place: 'career', event: [ 'career' ], count: 4, reward: [ 'rider', 'white' ] },
    { title: 'Blow up 3 crates', help: 'Ride into the red crates. There are some near my name.', place: 'landing', event: [ 'explosiveCrates' ], count: 3, reward: [ 'fire', 'green' ] },
    { title: 'Visit my lab', help: 'Skills and certificates are there.', place: 'lab', event: [ 'areas', 'lab' ], reward: [ 'bike', 'teal' ] },
    { title: 'Land 1,500 points in one jump', help: 'Two tricks in one jump: start from the red ramp.', place: 'ramp', event: [ 'points' ], goal: 1500, reward: [ 'rider', 'purple' ] },
    { title: 'Reach the Fire canyon', help: 'Over the bridge. Mind the lava.', place: 'desert', event: [ 'desert' ], reward: [ 'fire', 'pink' ] },
    { title: 'Finish a race', help: 'In the canyon or on the circuit.', place: 'desert', event: [ 'race' ], reward: [ 'rider', 'gold' ] },
    { title: 'Take a photo', help: 'Press P, or open it from the menu.', event: [ 'photo' ], reward: [ 'bike', 'gold' ] },
    { title: 'Ride to Neon City', help: 'Over the bridge, then left. It is always night there.', place: 'city', event: [ 'city' ], reward: [ 'bike', 'violet' ] },
    { title: 'Fly through 8 neon rings', help: 'Boost up the ramps, roof to roof, both ways.', place: 'rooftops', event: [ 'rings' ], goal: 8, reward: [ 'fire', 'white' ] },
]
