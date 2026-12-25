import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Game } from './Game.js'
import { Warmup } from './Warmup.js'
import { RUNWAY } from './World/Airfield.js'
import roads from '../data/biomesRoads.json'
import social from '../data/social.js'

const STORAGE_KEY = 'ride-story'
const GOLD = [ 3, 1.7, 0.4 ], CYAN = [ 0.25, 1.7, 2.8 ]
const MOST = 6

// "place" is a respawn. Points are taken in any order, or one after the other with "isOrdered"
const CHAPTERS = [
    {
        name: 'Power cores', place: 'desert', seconds: 0,
        intro: 'GLITCH, a giant robot, has switched off this world. Collect the five power cores on the canyon road.',
        help: 'power cores', getPoints: () => [ 0.08, 0.22, 0.38, 0.55, 0.72 ].map(k => roads.desert[Math.floor(k * roads.desert.length)])
    },
    {
        name: 'Peak beacons', place: 'peak', seconds: 0,
        intro: 'Now the mountain needs its beacons. Climb NEXX Peak and light five of them along the trail.',
        help: 'beacons', getPoints: (game) => [ 60, 150, 240, 330, 420 ].map(metres => { const { x, z } = game.world.trail.getPlace(metres); return [ x, z ] })
    },
    {
        name: 'Catch the signal', place: 'circuit', seconds: 100, isOrdered: true,
        intro: 'GLITCH sends a signal around the circuit. Pass six gates before the time is up.',
        help: 'gates', getPoints: (game) => { const { items } = game.world.areas.circuit.checkpoints; return Array.from({ length: 6 }, (_, i) => items[Math.min(items.length - 1, Math.round((i + 1) * (items.length - 1) / 6))].position).map(({ x, z }) => [ x, z ]) }
    },
    {
        name: 'Eyes in the sky', place: 'airfield', seconds: 0, isOrdered: true, isFlight: true,
        intro: 'Find the hiding place from above. Fly through six rings, then land.',
        help: 'rings', getPoints: () => []
    },
    {
        name: 'GLITCH', world: 'rooftop',
        intro: 'There it is, on the highest roof of its own city. Bring energy cells to the cannons and switch it off.'
    }
]

/**
 * Five short missions and a fight at the end. It only loads when somebody starts it. The progress is kept.
 */
export class Story
{
    static async open()
    {
        const game = Game.getInstance()
        game.story ??= new Story()
        game.story.isActive ? game.story.stop() : game.story.tell()
    }

    constructor()
    {
        this.game = Game.getInstance()
        this.index = 0
        this.isActive = false
        this.isDone = false
        this.points = []
        this.target = null
        this.text = ''
        this.time = 0
        try
        {
            const saved = JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? {}
            this.index = Math.min(CHAPTERS.length - 1, Math.max(0, saved.index | 0))
            this.isDone = !!saved.isDone
        }
        catch(error) {}
        this.setMarks()
        this.game.ticker.events.on('tick', () => { this.update() }, 13)
    }

    save()
    {
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ index: this.index, isDone: this.isDone })) } catch(error) {}
    }

    get chapter()
    {
        return CHAPTERS[this.index]
    }

    get title()
    {
        return `${this.index + 1}/${CHAPTERS.length} ${this.chapter.name}`
    }

    // Lights to ride or fly through. Their material has been ready since the start
    setMarks()
    {
        const { neon } = this.game.world.neonKit.materials
        const make = (pieces) =>
        {
            const mesh = new THREE.Mesh(mergeGeometries(pieces.map(([ geometry, colour ]) =>
            {
                const g = geometry.index ? geometry.toNonIndexed() : geometry
                g.deleteAttribute('uv')
                g.deleteAttribute('normal')
                const { count } = g.attributes.position
                g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(count).fill(colour).flat(), 3))
                g.setAttribute('beat', new THREE.BufferAttribute(new Float32Array(count), 1))
                return g
            })), neon)
            mesh.visible = false
            this.game.scene.add(mesh)
            return mesh
        }
        const core = [ [ new THREE.OctahedronGeometry(0.9), GOLD ], [ new THREE.TorusGeometry(1.4, 0.07, 5, 24).rotateX(1.2), CYAN ], [ new THREE.BoxGeometry(0.2, 26, 0.2).translate(0, 13, 0), [ 1.6, 0.9, 0.25 ] ], [ new THREE.RingGeometry(2, 2.3, 32).rotateX(- Math.PI / 2).translate(0, - 1.3, 0), GOLD ] ]
        this.cores = Array.from({ length: MOST }, () => make(core.map(([ geometry, colour ]) => [ geometry.clone(), colour ])))
        const ring = [ [ new THREE.TorusGeometry(6.4, 0.42, 6, 32).rotateY(Math.PI / 2), GOLD ], [ new THREE.TorusGeometry(7.3, 0.14, 5, 32).rotateY(Math.PI / 2), CYAN ] ]
        this.rings = Array.from({ length: MOST }, () => make(ring.map(([ geometry, colour ]) => [ geometry.clone(), colour ])))
        new Warmup().draw([ this.cores[0], this.rings[0] ])
        for(const mesh of [ this.cores[0], this.rings[0] ])
            mesh.visible = false
    }

    /**
     * From one chapter to the next
     */
    tell(isAgain = false)
    {
        const { worlds, menu } = this.game
        menu.close()
        if(!worlds.canMove || worlds.current)
            return
        const { chapter } = this
        worlds.showCard({
            title: `${this.index + 1}. ${chapter.name}`,
            text: isAgain ? 'Time is up. The signal is still there, try once more.' : chapter.intro,
            facts: [],
            buttons: [
                { label: isAgain ? 'Try again' : this.index ? 'Go on' : 'Start', isMain: true, action: () => { this.start() } },
                ...this.isDone || this.index ? [ { label: 'From the start', action: () => { this.index = 0; this.save(); this.tell() } } ] : [],
                { label: 'Not now', action: () => { this.stop() } }
            ]
        })
    }

    start()
    {
        const { worlds, player, plane } = this.game
        const { chapter } = this
        this.clear()
        if(chapter.world)
        {
            this.isActive = false
            document.documentElement.classList.remove('is-in-story')
            return worlds.enter(chapter.world)
        }
        this.isActive = true
        this.isReady = false
        document.documentElement.classList.add('is-in-story')
        player.respawn(chapter.place)
        // Behind the black screen
        setTimeout(() =>
        {
            if(!this.isActive || this.chapter !== chapter)
                return
            this.setPoints()
            this.isReady = true
            if(chapter.isFlight)
                setTimeout(() => { if(this.isActive && this.chapter === chapter) plane.start() }, 2600)
        }, 2200)
    }

    setPoints()
    {
        const { chapter, game } = this
        const { terrain, plane } = game
        this.time = chapter.seconds
        this.taken = 0
        if(chapter.isFlight)
        {
            // Along the way of the plane, from the end of the runway
            const { curve, marks } = plane
            const start = marks.reduce((best, mark, i) => Math.hypot(mark.x - RUNWAY.east - 60, mark.z - RUNWAY.z - 20) < Math.hypot(marks[best].x - RUNWAY.east - 60, marks[best].z - RUNWAY.z - 20) ? i : best, 0) / 120
            this.points = Array.from({ length: MOST }, (_, i) =>
            {
                const u = (start + 0.07 + i * 0.085) % 1
                const mesh = this.rings[i], way = curve.getTangentAt(u)
                curve.getPointAt(u, mesh.position)
                mesh.rotation.y = Math.atan2(- way.z, way.x)
                return { mesh, reach: 9.5, isTaken: false }
            })
        }
        else
            this.points = chapter.getPoints(game).map(([ x, z ], i) =>
            {
                const mesh = this.cores[i]
                mesh.position.set(x, Math.max(0, terrain.getHeight(x, z)) + 1.5, z)
                return { mesh, reach: chapter.isOrdered ? 5 : 3, isTaken: false }
            })
        for(const { mesh } of this.points)
            mesh.visible = true
    }

    clear()
    {
        for(const { mesh } of this.points)
            mesh.visible = false
        this.points = []
        this.target = null
    }

    stop()
    {
        this.clear()
        this.isActive = false
        document.documentElement.classList.remove('is-in-story')
        this.game.missions.show()
        this.game.worlds.hideCard()
    }

    finish()
    {
        const { audio, haptics, world, player } = this.game
        this.stop()
        this.index = Math.min(CHAPTERS.length - 1, this.index + 1)
        this.save()
        audio.groups.get('fanfare')?.play()
        this.game.upgrades.earn(100)
        haptics?.play('win')
        world.confetti?.pop(player.position.clone())
        setTimeout(() => { if(!this.isActive) this.tell() }, 1300)
    }

    onBoss()
    {
        this.isDone = true
        this.index = 0
        this.save()
    }

    // The reward. The same links are also in the menu, for those who don't play
    getContactCard()
    {
        const find = (name) => social.find(item => item.name === name).url
        const mail = find('Mail').replace('mailto:', '')
        const card = [ 'BEGIN:VCARD', 'VERSION:3.0', 'N:DB;Kaushik;;;', 'FN:Kaushik DB', 'TITLE:B.Tech Information Science, graduating in 2027', `EMAIL;TYPE=INTERNET:${mail}`, `URL:${location.origin}`, `URL:${find('LinkedIn')}`, `URL:${find('GitHub')}`, 'END:VCARD', '' ].join('\r\n')
        return {
            isGold: true,
            title: 'Kaushik DB',
            text: 'You switched GLITCH off. Here is my card: let\'s build something together.',
            facts: [ [ 'Mail', mail, `mailto:${mail}` ], [ 'LinkedIn', find('LinkedIn').replace(/^https:\/\/(www\.)?/, ''), find('LinkedIn') ], [ 'GitHub', find('GitHub').replace('https://', ''), find('GitHub') ] ],
            buttons: [ { label: 'Save my contact', isMain: true, href: `data:text/vcard;charset=utf-8,${encodeURIComponent(card)}`, download: 'Kaushik-DB.vcf' }, { label: 'Fight again', action: () => { this.game.worlds.current?.reset(); this.game.worlds.place() } }, { label: 'Leave', action: () => { this.game.worlds.leave() } } ]
        }
    }

    // A tap on the mission
    press()
    {
        const { plane } = this.game
        if(this.isReady && this.chapter.isFlight && !plane.isActive)
            plane.start()
    }

    update()
    {
        if(!this.isActive || !this.isReady)
        {
            this.text = this.isActive ? 'Get ready' : ''
            return
        }
        const { chapter, points } = this
        const { ticker, player, plane } = this.game
        const position = plane.isActive ? plane.position : player.position
        const delta = Math.min(0.1, ticker.delta)
        const seconds = ticker.elapsed

        let target = null, best = Infinity
        points.forEach(({ mesh, isTaken, reach }, i) =>
        {
            if(isTaken)
                return
            const isNext = !chapter.isOrdered || i === this.taken
            if(!chapter.isFlight)
                mesh.rotation.y = seconds * 1.6 + i
            mesh.scale.setScalar(isNext ? 1 + Math.sin(seconds * 4) * 0.05 : 0.6)
            if(!isNext)
                return
            const { x, y, z } = mesh.position
            const away = Math.hypot(position.x - x, position.z - z)
            if(away < best)
            {
                best = away
                target = mesh.position
            }
            if(away < reach && Math.abs(position.y - y) < (chapter.isFlight ? 9 : 5) && (!chapter.isFlight || plane.isActive))
                this.take(points[i])
        })
        this.target = target
        if(!this.isActive)
            return

        const left = points.length - this.taken
        if(chapter.isFlight && !plane.isActive)
        {
            this.target = null
            this.text = 'Tap here to fly'
        }
        else if(!left)
        {
            this.text = plane.phase === 'air' ? 'Now press Land' : 'Coming down'
            if(plane.phase === 'parked')
            {
                plane.leave()
                this.finish()
            }
        }
        else
            this.text = `${this.taken} of ${points.length} ${chapter.help}`

        if(chapter.seconds && left)
        {
            this.time -= delta
            this.text += ` · ${Math.max(0, Math.ceil(this.time))} s`
            if(this.time <= 0)
            {
                this.stop()
                this.game.audio.groups.get('alarm')?.play(player.position.clone())
                this.tell(true)
            }
        }
    }

    take(point)
    {
        const { audio, haptics, world } = this.game
        point.isTaken = true
        point.mesh.visible = false
        this.taken++
        audio.groups.get('coin')?.play()
        haptics?.play('land')
        world.effects.burst('spark', point.mesh.position, 16, 7, 7)
        if(this.taken === this.points.length && !this.chapter.isFlight)
            this.finish()
    }
}
