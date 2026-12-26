import { CARS, MAPS } from '../../data/offroad.js'

const TIPS = [ 'Low air grips better in mud and sand', 'Low gears hold the car back downhill', 'Watch the fuel: the cans are on the roof', 'Stuck? The hook button pulls you out', 'Slow over rocks, or something breaks' ]

/**
 * What is seen between "Start" and the first picture of a trail: the place, the car, and how far the loading is. Never an empty screen
 */
export class Travel
{
    constructor(game)
    {
        this.game = game
        const element = this.element = document.createElement('div')
        element.className = 'travel'
        element.setAttribute('role', 'status')
        element.innerHTML = '<img alt=""><div class="words"><small></small><strong></strong><span></span></div><i class="bar"><b></b></i><p></p>'
        game.domElement.append(element)
        const get = (selector) => element.querySelector(selector)
        this.ui = { image: get('img'), stage: get('small'), title: get('strong'), car: get('span'), bar: get('b'), tip: get('p') }
    }

    // Over everything at once. "getProgress" is 0 to 1, or null while only the network works
    show({ map, stage, car }, getProgress = () => null)
    {
        const { ui } = this, { title, stages } = MAPS[map]
        const image = `/world/ui/map/intro-${map}.webp`
        ui.image.getAttribute('src') !== image && (ui.image.src = image)
        ui.stage.textContent = stages[stage]?.name ?? 'Whole trail'
        ui.title.textContent = title
        ui.car.textContent = CARS[car]?.title ?? ''
        ui.tip.textContent = TIPS[Math.floor(Math.random() * TIPS.length)]
        ui.bar.style.transform = 'scaleX(0)'
        this.element.classList.add('is-on')
        this.isOn = true
        let soft = 0, part = 0
        const tick = () =>
        {
            soft += (0.92 - soft) * 0.035
            const real = getProgress()
            part = Math.max(part, real === null ? soft * 0.4 : 0.4 + real * 0.55)
            ui.bar.style.transform = `scaleX(${part.toFixed(3)})`
        }
        clearInterval(this.timer)
        this.timer = setInterval(tick, 120)
        // Whatever happens, nobody stays behind the picture
        cancelAnimationFrame(this.leaving)
        clearTimeout(this.last)
        this.last = setTimeout(() => { this.hide() }, 60000)
    }

    // The drawing begins again now, but the picture stays until there is something behind it: the first image of a new place takes
    // a phone up to a few seconds, and the screen was empty for that time
    hide()
    {
        if(!this.isOn)
            return
        this.isOn = false
        clearInterval(this.timer)
        clearTimeout(this.last)
        this.ui.bar.style.transform = 'scaleX(1)'
        const { rendering } = this.game, from = rendering.drawn ?? 0, start = performance.now()
        let last = start, even = 0
        const look = (now) =>
        {
            even = rendering.drawn - from > 2 && now - last < 120 ? even + 1 : 0
            last = now
            if(even > 2 || now - start > 6000)
                return this.element.classList.remove('is-on')
            this.leaving = requestAnimationFrame(look)
        }
        this.leaving = requestAnimationFrame(look)
    }
}
