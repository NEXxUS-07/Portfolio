import { Game } from '../Game.js'
import { clamp } from '../utilities/maths.js'

const STORAGE_KEY = 'ride-layout'
const LEAST = 0.6, MOST = 1.6, STEP = 0.1
const GAP = 7, GRID = 6          // Pixels between two buttons, and between two places that are tried
const FIXED = '.trail .panel, .trail .way, .trail .gauges, .trail .quest, .trail .flow .goal, .menu-trigger, .party-trigger.is-voice, .car-kit, .ride-slider, .ride-buttons .pedal, .ride-buttons .brake'
const NAMES = { slider: 'Slider', boost: 'Nitro', brake: 'Brake', jump: 'Jump', trick: 'Trick', left: 'Left', right: 'Right', gas: 'Gas', pedal: 'Accelerator', gate: 'Gears' }

/**
 * Touch buttons where the visitor wants them. Kept as a part of the screen, once for each way of holding the phone,
 * so they stay in place on full screen. Without a change everything is where the style sheet puts it.
 */
export class Layout
{
    constructor()
    {
        this.game = Game.getInstance()
        this.isOpen = false
        this.saved = { wide: {}, tall: {} }
        try
        {
            const saved = JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? {}
            for(const way of [ 'wide', 'tall' ])
                for(const name in NAMES)
                {
                    const { x, y, size } = saved[way]?.[name] ?? {}
                    if([ x, y, size ].every(Number.isFinite))
                        this.saved[way][name] = { x, y, size: clamp(size, LEAST, MOST) }
                }
        }
        catch(error) {}
        this.menu = this.game.domElement.querySelector('.menu-trigger')
        this.items = { slider: this.game.stick.slider, ...this.game.stick.held, gate: this.game.domElement.querySelector('.js-cockpit .shifter') }
        this.game.viewport.events.on('change', () => { this.apply(); this.isOpen && this.setHandles() }, 3)
        // The gears and the tools of a car find their own free place, whatever the screen and wherever the pedals were moved
        this.tools = this.game.domElement.querySelector('.trail .tools')
        let left = 0
        this.game.ticker.events.on('tick', () =>
        {
            if(!this.game.physicalVehicle?.isTruck || !this.game.stick.isUsable || this.isOpen || (left -= this.game.ticker.delta) > 0)
                return
            left = 0.4
            this.settle()
        }, 14)
    }

    // The closest place to the usual one that nothing else covers. Only worked out again when something moved
    settle()
    {
        const { width, height } = this.game.viewport, { gate, pedal } = this.items, { tools } = this
        const root = document.documentElement
        if(root.classList.contains('is-mode-touch') === false)
            return
        const measure = (element) => { const { left, top, right, bottom } = element.getBoundingClientRect(); return { left, top, right, bottom } }
        const isShown = (element) => element.offsetWidth > 0 && getComputedStyle(element).visibility !== 'hidden'
        const fixed = [ ...this.game.domElement.querySelectorAll(FIXED) ].filter(isShown).map(measure)
        const moving = [ gate, tools ].filter(isShown)
        const isOver = (box) => fixed.some(other => box.left < other.right + GAP && box.right > other.left - GAP && box.top < other.bottom + GAP && box.bottom > other.top - GAP)
        // Nothing moves under a thumb, but for the gears when they came down on a pedal: with the gas held for a whole climb they stayed there
        const isPressed = Object.values(this.game.stick.held).some(button => button.classList.contains('is-held'))
        if(isPressed && !(isShown(gate) && isOver({ ...measure(gate), top: measure(gate).top + GAP, bottom: measure(gate).bottom - GAP })))
            return
        const key = JSON.stringify([ width, height, fixed, moving.map(measure) ].flat(3), (_, value) => typeof value === 'number' ? Math.round(value) : value)
        if(!pedal.offsetWidth || key === this.settled)
            return
        for(const element of moving)
        {
            // Where the visitor put them they stay, or as close to it as the pedals let them
            const isPlaced = element === gate && !!this.places.gate
            isPlaced ? this.apply([ 'gate' ]) : element.style.translate = ''
            const [ x = 0, y = 0 ] = element.style.translate.split(' ').map(parseFloat).filter(Number.isFinite)
            const box = measure(element), wide = box.right - box.left, high = box.bottom - box.top
            let best = null, least = Infinity
            if(isOver(box) || box.left < GAP || box.top < GAP || box.right > width - 2 || box.bottom > height - 2)
                for(let top = GAP; top < height - high - GAP; top += GRID)
                    for(let left = GAP; left < width - wide - GAP; left += GRID)
                    {
                        // Up and down rather than to the side: the thumb is there
                        const far = Math.hypot((left - box.left) * 1.5, top - box.top)
                        if(far < least && !isOver({ left, top, right: left + wide, bottom: top + high }))
                        {
                            least = far
                            best = { left, top }
                        }
                    }
            if(best)
                element.style.translate = `${x + best.left - box.left}px ${y + best.top - box.top}px`
            fixed.push(measure(element))
        }
        this.settled = JSON.stringify([ width, height, [ ...this.game.domElement.querySelectorAll(FIXED) ].filter(isShown).map(measure), moving.map(measure) ].flat(3), (_, value) => typeof value === 'number' ? Math.round(value) : value)
    }

    get places()
    {
        const { width, height } = this.game.viewport
        return this.saved[width > height ? 'wide' : 'tall']
    }

    // On the trail the accelerator has the place of the nitro
    getPlace(name)
    {
        return this.places[name] ?? (name === 'pedal' ? this.places.boost : undefined)
    }

    // On the screen, with the button to go back that belongs to the slider
    getBox(name)
    {
        const { back } = this.game.stick
        // A car has no button to go back: what is hidden measures as the corner of the screen
        const rects = [ this.items[name], ...name === 'slider' && back.offsetWidth ? [ back ] : [] ].map(item => item.getBoundingClientRect())
        const left = Math.min(...rects.map(rect => rect.left)), top = Math.min(...rects.map(rect => rect.top))
        return { left, top, width: Math.max(...rects.map(rect => rect.right)) - left, height: Math.max(...rects.map(rect => rect.bottom)) - top }
    }

    // Hidden ones can't be measured: they follow when they are shown
    apply(names = Object.keys(this.items))
    {
        const { width, height } = this.game.viewport
        for(const name of names)
        {
            const element = this.items[name]
            const place = this.getPlace(name)
            element.style.translate = element.style.scale = ''
            if(!place || !element.offsetWidth)
                continue
            element.style.scale = place.size
            const box = this.getBox(name)
            // Never out of reach, whatever the screen
            let x = clamp(place.x * width, box.width / 2 + 4, width - box.width / 2 - 4)
            const y = clamp(place.y * height, box.height / 2 + 4, height - box.height / 2 - 4)
            // Nor on top of the menu: nobody could open it again
            const menu = this.menu.getBoundingClientRect()
            if(menu.width && y - box.height / 2 < menu.bottom + 4)
                x = Math.min(x, menu.left - 4 - box.width / 2)
            // Small phones draw the whole group smaller
            const group = new DOMMatrix(getComputedStyle(element.parentElement).transform).a || 1
            element.style.translate = `${(x - box.left - box.width / 2) / group}px ${(y - box.top - box.height / 2) / group}px`
        }
    }

    save()
    {
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.saved)) } catch(error) {}
    }

    // Opened from the options: the buttons have to be there first
    open()
    {
        const { menu, stick, ticker, notifications } = this.game
        menu.close()
        let left = 2.5
        const tick = () =>
        {
            left -= ticker.delta
            if(!stick.isUsable && left > 0)
                return
            ticker.events.off('tick', tick)
            if(stick.isUsable)
                return requestAnimationFrame(() => { this.start() })
            notifications.show('<div class="top"><div class="title">Move buttons</div></div><div class="bottom"><div class="description">Ride a bit first, then open it again</div></div>', '', 3, null, 'layout')
        }
        ticker.events.on('tick', tick, 14)
    }

    start()
    {
        if(this.isOpen)
            return
        this.isOpen = true
        document.documentElement.classList.add('is-moving-buttons')
        this.picked = null
        this.game.stick.release()
        const element = this.element = document.createElement('div')
        element.className = 'layout'
        element.innerHTML = /* html */`
            <div class="bar" role="dialog" aria-label="Move your buttons">
                <h2>Move your buttons</h2>
                <p></p>
                <div class="tools"><button data-do="less" aria-label="Smaller">−</button><output></output><button data-do="more" aria-label="Larger">+</button><button data-do="reset">Reset</button><button data-do="done" class="is-main">Done</button></div>
            </div>`
        element.addEventListener('contextmenu', event => event.preventDefault())
        for(const type of [ 'touchstart', 'pointerdown' ])
            element.addEventListener(type, (event) => { event.stopPropagation() }, { passive: true })
        element.addEventListener('click', ({ target }) =>
        {
            const action = target.closest('button')?.dataset.do
            if(action === 'less' || action === 'more')
                this.resize(action === 'more' ? STEP : - STEP)
            else if(action === 'reset')
            {
                for(const name in NAMES)
                    delete this.places[name]
                this.picked = null
                this.apply()
                this.save()
                this.setHandles()
            }
            else if(action === 'done')
                this.close()
        })
        this.handles = {}
        this.game.domElement.append(element)
        for(const name in this.items)
            this.setHandle(name)
        this.setHandles()
    }

    setHandle(name)
    {
        const handle = document.createElement('div')
        handle.className = `handle is-${name}`
        handle.setAttribute('aria-label', NAMES[name])
        this.element.prepend(handle)
        this.handles[name] = handle
        let grip = null
        handle.addEventListener('pointerdown', (event) =>
        {
            if(grip)
                return
            handle.setPointerCapture(event.pointerId)
            const box = this.getBox(name)
            grip = { id: event.pointerId, x: box.left + box.width / 2 - event.clientX, y: box.top + box.height / 2 - event.clientY }
            this.picked = name
            this.setHandles()
        })
        handle.addEventListener('pointermove', (event) =>
        {
            if(grip?.id === event.pointerId)
                this.put(name, { x: event.clientX + grip.x, y: event.clientY + grip.y })
        })
        for(const type of [ 'pointerup', 'pointercancel' ])
            handle.addEventListener(type, () => { grip = null; this.save() })
    }

    // Middle of the button, in pixels
    put(name, { x, y } = {}, size = this.getPlace(name)?.size ?? 1)
    {
        const { width, height } = this.game.viewport
        const box = this.getBox(name)
        x ??= box.left + box.width / 2
        y ??= box.top + box.height / 2
        this.places[name] = { x: clamp(x / width, 0, 1), y: clamp(y / height, 0, 1), size }
        this.apply([ name ])
        this.setHandles()
    }

    // The picked one, or all of them
    resize(step)
    {
        for(const name of this.picked ? [ this.picked ] : Object.keys(this.items).filter(name => this.items[name].offsetWidth))
            this.put(name, {}, Math.round(clamp((this.getPlace(name)?.size ?? 1) + step, LEAST, MOST) * 10) / 10)
        this.save()
    }

    setHandles()
    {
        for(const name in this.handles)
        {
            const handle = this.handles[name]
            const isShown = this.items[name].offsetWidth > 0
            handle.hidden = !isShown
            if(!isShown)
                continue
            const box = this.getBox(name)
            Object.assign(handle.style, { left: `${box.left - 6}px`, top: `${box.top - 6}px`, width: `${box.width + 12}px`, height: `${box.height + 12}px` })
            handle.classList.toggle('is-picked', name === this.picked)
        }
        this.element.querySelector('p').textContent = this.picked ? `${NAMES[this.picked]}: drag it, or change its size` : 'Drag them. Tap one to change its size'
        this.element.querySelector('output').textContent = this.picked ? `${Math.round((this.getPlace(this.picked)?.size ?? 1) * 100)} %` : 'All'
    }

    close()
    {
        this.save()
        this.isOpen = false
        document.documentElement.classList.remove('is-moving-buttons')
        this.element.remove()
    }
}
