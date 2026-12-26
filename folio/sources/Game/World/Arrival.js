import * as THREE from 'three/webgpu'
import { clamp, lerp, smoothstep } from '../utilities/maths.js'
import { CARS } from '../../data/offroad.js'

export const LONG = 7.2
const LEAST = 3.2                   // Seconds
const LINES = { peak: 'Two kilometres up to the snow', amazon: 'Three kilometres of jungle and rivers', safari: 'Seven kilometres to the old caves', redrock: 'Nine kilometres of slickrock, arches and cliffs' }

/**
 * The first look at a map: a drone comes back along the trail, goes around the car once and hands the camera over. A tap or a key ends it
 */
export class Arrival
{
    constructor(trail)
    {
        this.trail = trail
        this.game = trail.game
        this.isOn = false
        this.points = [ 0, 1, 2, 3, 4, 5 ].map(() => new THREE.Vector3())
        this.curve = new THREE.CatmullRomCurve3(this.points, false, 'centripetal')
        const element = this.element = document.createElement('div')
        element.className = 'arrival'
        element.innerHTML = '<div class="name"><b></b><span></span></div><small>Tap to drive</small>'
        this.game.domElement.append(element)
        const skip = () => { if(this.isOn && this.time > 0.5) this.skip() }
        addEventListener('pointerdown', skip)
        addEventListener('keydown', skip)
    }

    // What a drive alone waits longer
    get length()
    {
        return this.game.view.chase.reduced || this.trail.run?.vehicle !== 'truck' ? 0 : LONG - 1.6
    }

    start()
    {
        const { trail, game, points } = this, { run, metres, map } = trail, { chase } = game.view
        const total = this.total = Math.min(LONG, run.left - 1.6)
        if(!this.length || total < LEAST)
            return
        const { terrain } = game, limit = trail.length - 6
        // High over what comes next, back to the car, once around it
        const set = (point, ahead, side, high) =>
        {
            const place = trail.getPlace(Math.min(limit, metres + ahead), side)
            let ground = Math.max(place.y, terrain.getHeight(place.x, place.z))
            point.set(place.x, ground + high, place.z)
        }
        set(points[0], 74, - 9, 23)
        set(points[1], 44, 6, 14)
        set(points[2], 17, 4, 4.8)
        // The chosen car: from the front, along its side
        set(points[3], 6.6, 3.4, 1.5)
        set(points[4], 0.4, 6.4, 1.8)
        const back = trail.getPlace(Math.max(1, metres), 4.5), car = trail.getPlace(metres, 0), sin = Math.sin(car.angle), cos = Math.cos(car.angle)
        points[5].set(back.x - cos * 7.5, 0, back.z + sin * 7.5)
        points[5].y = Math.max(back.y, terrain.getHeight(points[5].x, points[5].z)) + 3
        this.curve.updateArcLengths()
        this.isOn = true
        game.quality.setShow('film')
        this.time = 0
        this.end = 0
        this.isNamed = false
        this.setWords(map.title, LINES[map.name] ?? '')
        document.documentElement.classList.add('is-arriving')
        this.element.classList.add('is-on')
        chase.film = (eye, aim, delta) => this.film(eye, aim, delta)
    }

    setName({ title, feature } = {})
    {
        this.isNamed = true
        const { element } = this
        title && element.classList.add('is-changing')
        title && setTimeout(() => { this.setWords(title, feature); element.classList.remove('is-changing') }, 260)
    }

    setWords(title, line)
    {
        const [ name, text ] = this.element.querySelectorAll('b, span')
        name.textContent = title
        text.textContent = line
    }

    skip()
    {
        const { run } = this.trail
        this.end = Math.max(this.end, this.time)
        this.total = Math.min(this.total, this.time + 0.7)
        if(run?.state === 'countdown' && !run.isTogether)
            run.left = Math.min(run.left, 3.3)
        this.close()
    }

    close()
    {
        this.isOn && this.game.quality.setShow(null)
        this.isOn = false
        document.documentElement.classList.remove('is-arriving')
        this.element.classList.remove('is-on')
    }

    film(eye, aim, delta)
    {
        const { trail, game, total, curve } = this, { position } = game.physicalVehicle
        this.time += Math.min(delta, 0.05)
        if(!trail.run || this.time >= total)
            return this.close(), 0
        if(this.isOn && this.time > total - 1.1)
            this.close()
        const t = clamp(this.time / (total - 0.4), 0, 1), k = lerp(1 - (1 - t) ** 2.1, t * t * (3 - 2 * t), 0.25)
        curve.getPointAt(k, eye)
        eye.y = Math.max(eye.y, game.terrain.getHeight(eye.x, eye.z) + 1.6)
        // First over the land in front of the car, then the car
        const place = trail.getPlace(Math.min(trail.length - 2, trail.metres + 26 * (1 - smoothstep(k, 0.15, 0.6)))), near = smoothstep(k, 0.3, 0.66)
        // First the name of the map, then the car that was chosen
        if(near > 0.75 && !this.isNamed)
            this.setName(CARS[trail.truck.name])
        aim.set(place.x, place.y + 1.4, place.z).lerp(position, near)
        return 1 - smoothstep(this.time, total - 1.3, total)
    }
}
