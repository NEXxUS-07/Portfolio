import * as THREE from 'three/webgpu'
import { Game } from '../Game.js'
import { clamp } from '../utilities/maths.js'

const MIC = '<svg viewBox="0 0 16 24" aria-hidden="true"><rect x="4.500" y="1" width="7" height="13" rx="3.500" fill="currentColor"/><path d="M1.500 10v1.500a6.500 6.500 0 0 0 13 0V10M8 18v4M4.500 22.500h7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>'
const place = new THREE.Vector3()

/**
 * The names over friends: small number plates with a screw at each end, or a red microphone while they speak. They are part of the page,
 * not of the 3D picture, so the letters are as sharp as the screen, however few pixels the world is drawn with
 */
export class Plates
{
    constructor()
    {
        this.game = Game.getInstance()
        this.element = document.createElement('div')
        this.element.className = 'plates'
        this.element.setAttribute('aria-hidden', 'true')
        this.game.canvasElement.after(this.element)
    }

    add(name)
    {
        const element = document.createElement('div')
        element.className = 'plate'
        element.innerHTML = `<i></i><b></b><i class="last"></i>${MIC}`
        element.querySelector('b').textContent = name
        this.element.append(element)
        return { element, isShown: false, isTalking: false, isFar: false }
    }

    // Once per image, before the names are placed
    begin()
    {
        const { camera } = this.game.view
        camera.updateMatrixWorld()
    }

    // "lift": pixels, above another sign over the same car
    set(plate, position, height, away, isTalking, lift = 0)
    {
        const { element } = plate, { viewport, view } = this.game
        place.set(position.x, height, position.z).project(view.camera)
        const isSeen = place.z < 1 && Math.abs(place.x) < 1.1 && Math.abs(place.y) < 1.1
        if(!isSeen)
            return this.hide(plate)
        // Whole pixels of the screen keep the letters sharp
        const dots = window.devicePixelRatio || 1, x = Math.round((place.x * 0.5 + 0.5) * viewport.width * dots) / dots, y = Math.round((0.5 - place.y * 0.5) * viewport.height * dots) / dots
        element.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, calc(-100% - ${lift}px))`
        if(!plate.isShown)
        {
            plate.isShown = true
            element.classList.add('is-on')
        }
        // Not at every metre: another size is another drawing of the letters
        const isFar = away > (plate.isFar ? 42 : 48)
        if(isFar !== plate.isFar)
            element.classList.toggle('is-far', plate.isFar = isFar)
        if(!!isTalking !== plate.isTalking)
            element.classList.toggle('is-talking', plate.isTalking = !!isTalking)
        const order = Math.round(clamp(200 - away, 0, 200))
        if(order !== plate.order)
            element.style.zIndex = plate.order = order
    }

    hide(plate)
    {
        if(!plate.isShown)
            return
        plate.isShown = false
        plate.element.classList.remove('is-on')
    }
}
