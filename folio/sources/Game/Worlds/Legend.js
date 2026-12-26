import * as THREE from 'three/webgpu'
import { ball, box, part, tube } from '../World/Props.js'
import { Jobs } from './Jobs.js'
import { person } from './people.js'
import { Player } from '../Player.js'
import { clamp } from '../utilities/maths.js'
import data from '../../data/redrock.json'

const WOOD = '#8f5c3c', DARK = '#3b3a3c', STEEL = '#a9adb2', ORANGE = '#ff6a1c', SKIN = [ '#8a5a3a', '#c58a62' ]
const SCENE = 15
// Where people and things of the story are: metres, and on which side. Flat places, looked up in the heights
export const PLACES = { log: [ 30, 1 ], prints: [ 882, 1 ], ray: [ 3756, - 1 ], plate0: [ 5160, - 1 ], plate1: [ 5922, 1 ], plate2: [ 6336, - 1 ], june: [ 8316, - 1 ], camp: [ 8970, 1 ] }
const PLATES = [ 0, 1, 2 ].map(i => PLACES[`plate${i}`][0])

/**
 * The story of Red Rock. June Calloway drew the first map of this land in 1962 and marked it with steel plates. She was never paid and her
 * name was left out. Tess, a ranger, asks over the radio to look for what is left of her
 */
const JOBS = [
    { name: 'log', title: 'Sign the trail log', action: 'Sign', doing: 'Signing', seconds: 1.6, isMust: true, say: 'Tess: sign the log, then I know who is out there', done: 'Tess: a June Calloway signed first, in 1962' },
    { name: 'prints', title: 'Photograph the dinosaur tracks', isPhoto: true, action: 'Take the photo', doing: 'Hold still', seconds: 2, say: 'Tess: old tracks in the slab ahead. A photo, please', late: 'The tracks are behind you', done: 'Tess: June drew these too. 60 coins', gift: (trail) => { trail.game.upgrades.earn(60) } },
    { name: 'ray', title: 'Help Ray, his engine is hot', action: 'Give water', doing: 'Cooling the engine', seconds: 5, isTimed: true, spare: 60, say: 'Ray: my engine boils. Can somebody bring water?', late: 'Another driver helped Ray', done: 'Ray: take my spare can. Look for June’s plates!', gift: (trail, run) => { run.cans++; trail.showCans() } },
    { name: 'plates', title: 'Find June’s steel plates', part: 'Plate', action: 'Clean the plate', doing: 'Cleaning', seconds: 2.4, places: PLATES, metres: PLATES.at(- 1), say: 'Tess: three plates in the basin, orange flags beside them', late: 'A plate was left behind', done: 'All three plates! 150 coins', gift: (trail) => { trail.game.upgrades.earn(150) } },
    { name: 'dusk', title: 'Reach the rim before the wind', metres: 7560, isTimed: true, spare: 40, say: 'Tess: strong wind in the evening. Be on the rim before it', late: 'Tess: the wind is there. Stay off the edge', done: 'On the rim in time. One repair kit', gift: (trail, run) => { run.kits++ } },
    { name: 'june', title: 'Look into the old car', action: 'Open the box', doing: 'Opening', seconds: 3.2, say: 'Tess: somebody saw an old car on the rim road', late: 'You drove past the old car', done: 'June’s first map, with her name on it!' },
    { name: 'camp', needs: 'june', title: 'Bring June’s map to Tess', metres: data.length - 6, say: 'Tess: bring it to the rim camp. Slowly!', late: 'The map stays in the old car' }
]

export class Legend extends Jobs
{
    constructor(land)
    {
        super(land, 'redrock', Object.entries(PLACES).map(([ name, [ metres, side ] ]) =>
        {
            const i = Math.round(metres / 3), [ x, z, y ] = data.points[i], [ nx, nz ] = data.points[i + 1], long = Math.hypot(nx - x, nz - z), dx = (nx - x) / long, dz = (nz - z) / long
            const ground = Math.min(...[ 6, 7.5, 9 ].map(far => land.sample(x - dz * side * far, z + dx * side * far))) - y
            return { name, metres, side, x, z, y, turn: Math.atan2(- dz, dx), ground }
        }))
        const { log, prints, ray, june, camp } = this.sites
        const text = (site, width, lines, size, at, turn = 0) => this.sign(site, width, width * 0.6, (c, w, h) => { c.font = `700 ${size}px "Amatic SC", sans-serif`; lines.forEach((line, i) => { c.fillText(line, w / 2, h * (i + 0.7) / (lines.length + 0.3)) }) }, at, turn)

        // The log: a box on a post, a board with a roof
        const facing = (site) => site.side > 0 ? Math.PI : 0
        this.add(log, [ ...[ - 1.3, 1.3 ].map(x => box(0.14, 2.5, 0.14, WOOD, [ x, 1.2, 0 ])), box(2.9, 0.08, 0.7, '#6b4329', [ 0, 2.55, 0 ], [ 0.2, 0, 0 ]), box(2.5, 1.5, 0.06, '#6b4329', [ 0, 1.55, 0 ]), box(0.09, 1, 0.09, DARK, [ 2.1, 0.5, 0 ]), box(0.5, 0.3, 0.36, ORANGE, [ 2.1, 1.05, 0 ]) ], [ 0, 7 ], facing(log))
        text(log, 2.3, [ 'Red Rock', '9 km  ·  take water', 'sign the log' ], 84, [ 0, log.ground + 1.55, log.side * 6.95 ], facing(log))
        this.tess = this.add(log, person({ uniform: [ '#b9a06a', '#4d5a32' ], hat: [ 'brim', '#6b4329' ], skin: SKIN[1], isWoman: true, hands: [ [ 0.3, 1.55, 0.2 ], [ 0.14, 0.9, - 0.28 ] ] }), [ - 2.3, 6.6 ], log.side * Math.PI / 2)

        // Three toes, one after the other over the slab
        const toes = []
        for(let i = 0; i < 7; i++)
            for(const a of [ - 0.5, 0, 0.5 ])
                toes.push(part(new THREE.SphereGeometry(0.2, 8, 4), '#5b2a1b', [ - 3 + i + Math.cos(a) * 0.24, 0.03, (i % 2 ? 0.34 : - 0.34) + Math.sin(a) * 0.24 ], [ 0, - a, 0 ], [ 1.25, 0.12, 0.42 ]))
        this.add(prints, [ ...toes, ...[ - 3.9, 3.9 ].flatMap(x => [ - 1.2, 1.2 ].map(z => tube(0.05, 0.05, 0.8, 6, WOOD, [ x, 0.4, z ]))), ...[ - 1.2, 1.2 ].map(z => box(7.8, 0.035, 0.035, '#e8d8b8', [ 0, 0.68, z ])) ], [ 0, 7.4 ])
        text(prints, 1.1, [ '160 million', 'years old' ], 100, [ 0, prints.ground + 1, prints.side * 8.9 ], facing(prints))

        // Ray, the bonnet, a can
        this.ray = this.add(ray, person({ uniform: [ '#7f9a8a', '#5a5550' ], hat: [ 'cap', ORANGE ], skin: SKIN[0], beard: '#5a5048', hands: [ [ 0.3, 1.9, 0.22 ], [ 0.14, 0.9, - 0.28 ] ] }), [ 3.4, 6.4 ], ray.side * Math.PI / 2)
        this.add(ray, [ box(0.42, 0.55, 0.24, '#2f62b8', [ 0, 0.28, 0 ]), box(0.5, 0.36, 0.4, DARK, [ 0.8, 0.18, 0.1 ]) ], [ 4.6, 7.4 ])
        this.park(ray, 'runner', '#c9a13a', [ 0.4, 8.4 ], 0.12)

        // Each plate lies on a block of stone, beside it a flag
        for(const i of [ 0, 1, 2 ])
        {
            const site = this.sites[`plate${i}`]
            this.add(site, [ part(new THREE.CylinderGeometry(0.62, 0.8, 0.85, 7), '#9c6148', [ 0, 0.35, 0 ]), part(new THREE.CylinderGeometry(0.42, 0.42, 0.05, 20), STEEL, [ 0, 0.8, 0 ]), ...[ 0, 1, 2, 3 ].map(k => ball(0.03, DARK, [ Math.cos(k * 1.57) * 0.35, 0.84, Math.sin(k * 1.57) * 0.35 ])), tube(0.03, 0.03, 2.6, 6, DARK, [ 0.9, 1.3, 0.4 ]), box(0.02, 0.42, 0.7, ORANGE, [ 0.9, 2.35, 0.75 ]) ], [ 0, 6.6 ])
            this.sign(site, 0.62, 0.36, (c, w, h) => { c.font = '700 130px "Amatic SC", sans-serif'; c.fillText('J. C. 1962', w / 2, h / 2) }, [ 0, site.ground + 0.52, site.side * 5.84 ], facing(site))
        }

        // The car she left here
        this.park(june, 's79', '#8a5436', [ 0, 8.2 ], 0.3, 1)
        this.add(june, [ box(0.6, 0.34, 0.4, '#6b4329', [ 0, 0.17, 0 ]), box(0.62, 0.05, 0.42, DARK, [ 0, 0.36, 0 ]), ...[ 0, 1, 2 ].map(i => part(new THREE.IcosahedronGeometry(0.3 - i * 0.07, 0), '#9c6148', [ 1.1, 0.15 + i * 0.32, 0.1 ], [ i, i * 2, 0 ], [ 1.1, 0.7, 1 ])) ], [ - 0.4, 6.2 ])

        // The rim: the stone with her name
        this.add(camp, [ part(new THREE.CylinderGeometry(0.95, 1.2, 1.9, 7), '#9c6148', [ 0, 0.8, 0 ]), part(new THREE.CylinderGeometry(0.8, 0.95, 0.4, 7), '#c78f6d', [ 0, 1.9, 0 ]) ], [ 0, 7.4 ])
        text(camp, 1.25, [ 'June Calloway', 'drew this map', '1962' ], 96, [ 0, camp.ground + 1.1, camp.side * 6.32 ], facing(camp))
        this.keeper = this.add(camp, person({ uniform: [ '#b9a06a', '#4d5a32' ], hat: [ 'brim', '#6b4329' ], skin: SKIN[1], isWoman: true, hands: [ [ 0.34, 1.3, 0.1 ], [ 0.34, 1.3, - 0.1 ] ] }), [ 2, 6.4 ], camp.side * Math.PI / 2)
    }

    start(run)
    {
        const from = Math.max(run.from, run.at ?? 0)
        this.begin(run, JOBS.map(job => ({ ...job, metres: this.sites[job.name]?.metres ?? job.metres })).map(job => job.name === 'camp' ? { ...job, metres: data.length - 6 } : job)
            // The ones without a place of their own begin where the last one was
            // An attempt has no story: nothing that takes time is asked for
            .filter(job => run.mode !== 'extreme' && (job.places?.[0] ?? job.metres) > from + 14 && job.metres <= run.to && !(job.name === 'log' && run.mode === 'race')))
    }

    // Heard over the radio, when nothing else is said
    onNext(job)
    {
        this.words = { text: job.say, wait: 3.4 }
    }

    onStop()
    {
        this.words = null
    }

    follow(job, ahead)
    {
        if(job.name !== 'dusk' || ahead > 0)
            return false
        this.end(job.left > 0)
        return true
    }

    getAim(job)
    {
        return this.sites[job.places ? `plate${job.index}` : job.name]?.middle ?? this.sites.june.middle
    }

    deliver()
    {
        const { job } = this
        this.isFound = job?.name === 'camp'
        if(this.isFound)
            job.state = 'done'
    }

    /**
     * The end: around the car on the rim, with what became of her
     */
    arrive()
    {
        if(this.isFilmed)
            return
        const { player, audio, haptics } = this.game
        this.isFilmed = true
        this.time = 0
        this.line = - 1
        this.lines = this.isFound ? [ 'June drew this land in 1962', 'Her name was left off the map', 'You brought it back to the rim', 'Red Rock, by June and by you' ] : [ 'Nine kilometres of red rock', 'June drew it first, in 1962', 'Her map is still out there', 'Come back and find it' ]
        this.middle = player.position.clone()
        player.state = Player.STATE_LOCKED
        document.documentElement.classList.add('is-cheering', 'is-filming')
        audio.groups.get('fanfare')?.play()
        haptics?.play('win')
    }

    film(delta)
    {
        const { view: { cinematic, camera }, player, world, terrain } = this.game, t = this.time += delta, { middle } = this, k = clamp(t / SCENE, 0, 1), camp = this.sites.camp
        // Low around the car first, then up and back, until the whole land lies behind it
        const angle = - camp.turn + 0.9 + k * 2.4, rise = k * k * (3 - 2 * k), far = (camera.aspect < 1 ? 13 : 10) + rise * 24
        cinematic.progress = 1
        cinematic.position.set(middle.x + Math.cos(angle) * far, 0, middle.z + Math.sin(angle) * far)
        cinematic.position.y = Math.max(terrain.getHeight(cinematic.position.x, cinematic.position.z) + 2.2, middle.y + 2.6 + rise * 13)
        cinematic.target.set(middle.x, middle.y + 1.4 + rise * 1.5, middle.z)
        const line = Math.min(this.lines.length - 1, Math.floor(t / 3.6))
        if(line !== this.line)
        {
            this.line = line
            world.arena.hud.say(this.lines[line], 3.2)
        }
        if(t < SCENE)
            return
        cinematic.progress = 0
        this.isFilmed = false
        document.documentElement.classList.remove('is-cheering', 'is-filming')
        if(player.state === Player.STATE_LOCKED)
            player.state = Player.STATE_DEFAULT
    }

    update(delta)
    {
        this.updateJobs(delta)
        this.isFilmed && this.film(delta)
        const { words, game } = this, { trail } = game.world, time = game.ticker.elapsed
        if(words && trail.run?.state === 'running' && (words.wait -= delta) < 0)
        {
            this.words = null
            words.text && trail.warn(words.text, 'tip')
        }
        this.tess.rotation.z = Math.sin(time * 1.3) * 0.012
        this.ray.rotation.z = Math.abs(Math.sin(time * 2.2)) * 0.05
        this.keeper.rotation.z = Math.sin(time * 1.1) * 0.012
    }
}
