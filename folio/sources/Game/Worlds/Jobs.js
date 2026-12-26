import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { OtherCar } from '../World/OtherCar.js'
import { loadCars, RADIUS, SIZE } from '../World/Cars.js'
import { withTint, Worlds } from './Worlds.js'
import { clamp } from '../utilities/maths.js'

const NEAR = 9, STILL = 1.2, WAIT = 1.6          // How close, how slow, and how long until it starts by itself
const PACE = 2.9                                  // Metres a second that the time for a mission is made from

/**
 * Missions along a trail, one after the other: places with people and cars beside the way, the panel on top, the button, the clock.
 * A job is { name, title, action, doing, seconds, done, late, isTimed, places, needs, gift }. What is special is in Errands.js and Legend.js.
 * "sites" are { name, metres, side, x, y, z, turn, ground }, "at" is their place in the land
 */
export class Jobs
{
    constructor(land, map, sites)
    {
        this.land = land
        this.game = land.game
        this.map = map
        this.run = this.job = null
        this.sites = Object.fromEntries(sites.map(site =>
        {
            const group = new THREE.Group()
            group.position.set(site.x, site.y, site.z)
            group.rotation.y = site.turn
            land.group.add(group)
            // Beside the trail, looks at it
            const place = new THREE.Group(), middle = land.at(site.x, site.y, site.z)
            group.add(place)
            return [ site.name, { ...site, group, place, middle, matrix: new THREE.Matrix4().makeRotationY(site.turn).setPosition(site.x, site.y, site.z) } ]
        }))
        this.setPanel()
        this.game.inputs.events.on('interact', (action) => { action.active && this.press() })
    }

    // What a map does beyond that
    onNext() {}

    onDone() {}

    onStop() {}

    // { title, ahead, isFar, isTimed } when they are not those of the job
    getLook() { return {} }

    // True when the job was looked after here
    follow() { return false }

    begin(run, jobs)
    {
        this.run = run
        run.jobs = jobs.map((job, i) => ({ ...job, number: i + 1, state: 'open' }))
        this.job = null
        this.next()
    }

    // The run that these missions belong to, or null
    getRun()
    {
        const { run } = this.game.world.trail
        return run?.map === this.map && [ 'countdown', 'running', 'done' ].includes(run.state) ? run : null
    }

    updateJobs(delta)
    {
        const { game, panel, sites } = this, { trail } = game.world, run = this.getRun()
        if(run && run !== this.run)
            this.start(run)
        else if(!run && this.run)
        {
            this.run = this.job = null
            this.onStop()
        }
        const { place: eye } = game.view
        for(const site of Object.values(sites))
            site.group.visible = site.middle.distanceToSquared(eye) < 28900
        const { job } = this, isShown = !!job && run?.state === 'running'
        if(isShown !== this.wasShown)
        {
            this.wasShown = isShown
            panel.box.hidden = panel.aim.hidden = !isShown
        }
        this.isThere = false
        if(isShown)
        {
            const ahead = job.metres - trail.metres
            this.isThere = !!job.action && Math.abs(ahead) < (job.near ?? NEAR) && trail.aside < 9 && game.physicalVehicle.xzSpeed < STILL
            if(job.isTimed)
                job.left -= delta
            if(this.isThere)
            {
                this.stood += delta
                if(this.stood > WAIT && !job.isAsked)
                    this.isBusy = true
                if(this.isBusy)
                    this.done += delta / job.seconds
            }
            else
            {
                this.stood = 0
                this.isBusy = false
                this.done = Math.max(0, this.done - delta * 0.5)
            }
            this.showJob(job, ahead)
            if(this.done >= 1)
                this.end(true)
            else if(!this.follow(job, ahead, delta) && (job.isTimed && job.left <= 0 || job.action && !job.isMust && ahead < (job.places ? - 22 : - 45)))
                this.end(false)
        }
        if(this.isThere !== this.wasThere)
        {
            this.wasThere = this.isThere
            panel.act.classList.toggle('is-visible', this.isThere)
        }
    }

    // Ahead, up and beside the trail on the side of the place
    toWorld(site, ahead, up, side)
    {
        const point = new THREE.Vector3(ahead, up, side * site.side).applyMatrix4(site.matrix)
        return this.land.at(point.x, point.y, point.z)
    }

    add(site, pieces, [ ahead, side ] = [ 0, 0 ], turn = 0)
    {
        const mesh = new THREE.Mesh(withTint(mergeGeometries(pieces)), this.land.material)
        mesh.position.set(ahead, site.ground, side * site.side)
        mesh.rotation.y = turn
        mesh.castShadow = mesh.receiveShadow = true
        site.group.add(mesh)
        return mesh
    }

    sign(site, width, height, draw, at, turn = 0)
    {
        const canvas = document.createElement('canvas')
        canvas.width = 512
        canvas.height = Math.round(512 * height / width)
        const c = canvas.getContext('2d')
        const paint = () => { c.fillStyle = '#3a2418'; c.fillRect(0, 0, canvas.width, canvas.height); c.strokeStyle = '#8a5f3e'; c.lineWidth = 12; c.strokeRect(6, 6, canvas.width - 12, canvas.height - 12); c.fillStyle = '#f6ead2'; c.textAlign = 'center'; c.textBaseline = 'middle'; draw(c, canvas.width, canvas.height) }
        paint()
        const map = new THREE.CanvasTexture(canvas)
        map.colorSpace = THREE.SRGBColorSpace
        document.fonts?.load?.('700 32px "Amatic SC"').then(() => { paint(); map.needsUpdate = true })
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), Worlds.boardMaterial(map, 0.95))
        mesh.position.set(...at)
        mesh.rotation.y = turn
        site.group.add(mesh)
    }

    // A car of the garage that stands here. Loaded when somebody comes
    park(site, name, tint, [ ahead, side ], turn, flat = - 1)
    {
        loadCars(name).then(() =>
        {
            const car = new OtherCar(name, tint), { group } = car
            group.removeFromParent()
            site.group.add(group)
            group.visible = true
            car.body.position.y = - 0.92 / SIZE - RADIUS
            group.rotation.set(flat < 0 ? 0 : flat % 2 ? - 0.03 : 0.03, turn, flat < 0 ? 0 : 0.02)
            group.position.set(ahead, site.ground + 0.92 + RADIUS * SIZE, side * site.side)
            // The one without a tyre is on the jack
            if(flat >= 0)
                car.wheels[flat].holder.visible = false
            site.car = car
        }).catch(() => {})
        this.land.collide([ (() => { const p = new THREE.Vector3(ahead, 0.9, side * site.side).applyMatrix4(site.matrix); return [ p.x, p.y, p.z, 5, 1.8, 2.2, site.turn + turn ] })() ])
    }

    setPanel()
    {
        const { game } = this, find = (name) => game.domElement.querySelector(`.js-trail [data-quest="${name}"]`)
        this.panel = Object.fromEntries([ 'box', 'step', 'title', 'far', 'left', 'aim', 'act', 'key', 'word', 'bar' ].map(name => [ name, find(name) ]))
        this.panel.act.addEventListener('pointerdown', (event) => { event.preventDefault(); event.stopPropagation(); this.press() })
        this.panel.act.addEventListener('touchstart', (event) => { event.stopPropagation() }, { passive: true })
    }

    next()
    {
        const { run } = this, { trail } = this.game.world
        for(const job of run.jobs)
            if(job.needs && run.jobs.find(({ name }) => name === job.needs)?.state === 'missed')
                job.state = 'missed'
        this.job = run.jobs.find(({ state }) => state === 'open') ?? null
        if(this.job?.places)
            Object.assign(this.job, { index: 0, metres: this.job.places[0] })
        this.job && this.onNext(this.job)
        this.done = this.stood = 0
        this.isBusy = false
        if(this.job?.isTimed)
            this.job.left = this.job.all = (this.job.metres - Math.max(trail.metres, run.from)) / PACE + (this.job.spare ?? 25)
    }

    end(isDone)
    {
        const { job, run } = this, { world, audio, haptics } = this.game
        // One sample after the other
        if(isDone && job.places && ++job.index < job.places.length)
        {
            job.metres = job.places[job.index]
            this.done = this.stood = 0
            this.isBusy = false
            this.flash()
            world.trail.warn(`${job.part} ${job.index}/${job.places.length}`, 'good')
            return
        }
        job.state = isDone ? 'done' : 'missed'
        world.trail.warn(isDone ? job.done : job.late, isDone ? 'good' : 'gust')
        if(isDone)
        {
            job.gift?.(world.trail, run)
            audio.groups.get('fanfare')?.play()
            haptics?.play('win')
            if(job.isPhoto || job.places)
                this.flash()
            this.onDone(job)
        }
        this.next()
    }

    flash()
    {
        const light = document.createElement('div')
        light.className = 'quest-flash'
        this.game.domElement.append(light)
        setTimeout(() => { light.remove() }, 700)
    }

    press()
    {
        if(this.isThere && !this.isBusy)
        {
            this.isBusy = true
            this.game.audio.groups.get('click')?.play()
        }
    }

    // For the card at the end
    getResult(run)
    {
        const all = run?.jobs ?? []
        return all.length ? `${all.filter(({ state }) => state === 'done').length}/${all.length}` : null
    }

    showJob(job, ahead)
    {
        const { panel, game } = this, { physicalVehicle: { forward }, player } = game
        // Where it is, on the compass above
        const aim = this.getAim(job)
        const turn = Math.atan2(aim.z - player.position.z, aim.x - player.position.x) - Math.atan2(forward.z, forward.x), way = Math.atan2(Math.sin(turn), Math.cos(turn)) / (Math.PI * 2)
        panel.aim.style.translate = `${(clamp(way * 8, - 1.75, 1.75) * 26 - 4).toFixed(1)}px 0`
        if(this.isThere)
            panel.bar.style.transform = `scaleX(${clamp(this.done, 0, 1).toFixed(3)})`
        this.tick = (this.tick ?? 0) - game.ticker.delta
        if(this.tick > 0)
            return
        this.tick = 0.15
        const write = (name, text) => { if(panel[name].textContent !== text) panel[name].textContent = text }
        const jobs = this.run.jobs
        write('step', `Mission ${jobs.findIndex(({ name }) => name === job.name) + 1}/${jobs.length}`)
        const look = this.getLook(job, ahead)
        ahead = look.ahead ?? ahead
        write('title', look.title ?? (job.places ? `${job.title} ${job.index}/${job.places.length}` : job.title))
        panel.far.classList.toggle('is-low', !!look.isFar)
        write('far', Math.abs(ahead) < 1000 ? `${Math.max(0, Math.round(Math.abs(ahead)))} m` : `${(ahead / 1000).toFixed(1)} km`)
        const left = Math.max(0, Math.ceil(job.left ?? 0))
        write('left', job.isTimed || look.isTimed ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : '')
        panel.left.classList.toggle('is-low', job.isTimed ? job.left < (job.short ?? 45) : look.isTimed && left < 15)
        if(this.isThere)
            write('word', this.isBusy ? `${job.doing} ${Math.round(clamp(this.done, 0, 1) * 100)}%` : job.action)
        panel.act.classList.toggle('is-busy', this.isBusy)
    }
}
