import * as THREE from 'three/webgpu'
import { part } from './Props.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const PLACE = 32            // Metres from the start of the drive

/**
 * The first drive alone teaches the winch, at a post beside the track: hook on, reel, let go. It never stops the car or the clock,
 * and one tap skips it for good
 */
export class Lesson
{
    constructor(trail)
    {
        this.trail = trail
        this.game = trail.game
        this.step = - 1
        const element = this.element = document.createElement('div')
        element.className = 'quest trail-lesson'
        element.hidden = true
        element.innerHTML = '<b></b><span role="status"></span><button type="button">Skip</button>'
        element.querySelector('button').addEventListener('click', () => { this.end() })
        trail.element.querySelector('.quest').after(element)
    }

    get isDone()
    {
        return !!this.trail.records.choice.hasWinched
    }

    begin()
    {
        this.stop()
        const { trail } = this, { run } = trail
        if(this.isDone || run.isTogether || run.vehicle !== 'truck' || run.mode === 'skill' || run.mode === 'extreme' || run.at !== null)
            return
        this.at = run.from + PLACE
        // On the side that is higher: a post stands on a bank, not in a creek
        const { terrain } = this.game, places = [ - 1, 1 ].map(side => trail.getPlace(this.at, side * (trail.edge + 1.3))), [ a, b ] = places.map(({ x, z }) => terrain.getHeight(x, z))
        const { x, z } = places[a > b ? 0 : 1], y = Math.max(a, b)
        if(!this.post)
        {
            const parts = [ part(new THREE.CylinderGeometry(0.15, 0.18, 1.9, 9), '#8a5a34', [ 0, 0.75, 0 ]), part(new THREE.CylinderGeometry(0.17, 0.17, 0.2, 9), '#ff7a2c', [ 0, 1.35, 0 ]), part(new THREE.CylinderGeometry(0.168, 0.168, 0.12, 9), '#fff4e2', [ 0, 1.1, 0 ]), part(new THREE.TorusGeometry(0.14, 0.035, 6, 14), '#2b2522', [ 0, 0.95, 0.2 ]) ]
            this.post = new THREE.Mesh(mergeGeometries(parts), this.game.world.biomes.material)
            this.post.castShadow = true
            this.game.scene.add(this.post)
        }
        this.post.position.set(x, y, z)
        this.post.visible = true
        this.anchor = [ this.at, x, z ]
        this.anchors = trail.map.anchors
        this.anchors.push(this.anchor)
        this.step = 0
        this.show()
    }

    // Words for the keys, or for the buttons of a phone
    getText()
    {
        const isTouch = document.documentElement.classList.contains('is-mode-touch')
        return [
            [ 'Try the winch', 'Drive up to the post with the orange ring and stop' ],
            [ 'Hook on', isTouch ? 'Tap the winch button, then the post' : 'Press Z, then click the post' ],
            [ 'Reel in', isTouch ? 'Hold the reel button. Keep the foot brake off' : 'Hold the reel button, or drive slowly with the line' ],
            [ 'Let go', isTouch ? 'Tap the winch button again' : 'Press Z again to release the line' ]
        ][this.step]
    }

    show()
    {
        const [ title, text ] = this.getText()
        this.element.querySelector('b').textContent = title
        this.element.querySelector('span').textContent = text
        this.element.hidden = false
        this.element.classList.remove('is-new')
        void this.element.offsetWidth
        this.element.classList.add('is-new')
    }

    update()
    {
        const { trail, step } = this
        if(step < 0)
            return
        const { run, winch, metres } = trail
        if(run?.state !== 'running')
            return
        // Drove on: another time
        if(metres > this.at + 26)
            return this.stop()
        const { x, z } = this.post.position, { position } = this.game.player, away = Math.hypot(position.x - x, position.z - z)
        let next = step
        if(winch.isOn)
        {
            if(step < 2)
            {
                next = 2
                this.from = winch.length
            }
            else if(step === 2 && (winch.length < this.from - 2.2 || winch.length < 3))
                next = 3
        }
        else if(step === 3)
        {
            trail.praise('Winch learned', 'You can hook on to trees, rocks and cars')
            return this.end()
        }
        else
            next = away < 13 ? 1 : 0
        if(next !== step)
        {
            this.step = next
            this.show()
        }
    }

    // For good
    end()
    {
        this.trail.records.choice.hasWinched = true
        this.trail.save()
        this.stop()
    }

    stop()
    {
        this.step = - 1
        this.element.hidden = true
        this.post && (this.post.visible = false)
        const i = this.anchor ? this.anchors.indexOf(this.anchor) : - 1
        i >= 0 && this.anchors.splice(i, 1)
        this.anchor = null
    }
}
