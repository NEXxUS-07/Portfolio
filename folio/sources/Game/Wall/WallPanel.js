import { Game } from '../Game.js'
import countries from '../../data/countries.js'
import { COLOURS, drawSignature, drawSticker, GRID, STICKERS } from '../../../../admin/wallArt.js'

const STORAGE_KEY = 'ride-party'        // Same name as with other riders
const POINTS = 400, LINES = 24          // The most the server takes

/**
 * Where visitors draw a signature, or pick a sticker or a flag. Loaded when somebody opens it.
 */
export class WallPanel
{
    constructor(wall)
    {
        this.game = Game.getInstance()
        this.wall = wall
        this.kind = 'sign'
        this.colour = 0
        this.sticker = 'star'
        this.strokes = []
        this.setElement()
        this.setDrawing()
        this.pick('sign')
    }

    setElement()
    {
        const element = this.element = document.createElement('div')
        element.className = 'wall-panel'
        element.innerHTML = /* html */`
            <div class="sheet" role="dialog" aria-label="Visitor Wall">
                <button class="close" aria-label="Close"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg></button>
                <h2>Visitor Wall</h2>
                <form novalidate>
                    <div class="kinds" role="group" aria-label="What to leave"><button type="button" data-kind="sign">Signature</button><button type="button" data-kind="sticker">Sticker</button><button type="button" data-kind="flag">Flag</button></div>
                    <div class="work">
                        <div class="pane" data-pane="sign">
                            <canvas width="${GRID.width * 2}" height="${GRID.height * 2}" role="img" aria-label="Draw your signature here"></canvas>
                            <span class="tip">Draw here</span>
                            <div class="inks"><div class="colours" role="group" aria-label="Colour">${COLOURS.map((colour, i) => `<button type="button" data-colour="${i}" aria-label="Colour ${i + 1}"></button>`).join('')}</div><button type="button" class="undo">Undo</button></div>
                        </div>
                        <div class="pane stickers" data-pane="sticker" role="group" aria-label="Stickers">${Object.keys(STICKERS).map(name => `<button type="button" data-sticker="${name}" aria-label="${name}"><canvas width="112" height="112"></canvas></button>`).join('')}</div>
                        <div class="pane flags" data-pane="flag"><img alt=""><label>Country<select>${countries.map(([ name, , code ]) => `<option value="${code}">${name}</option>`).join('')}</select></label></div>
                    </div>
                    <div class="side">
                        <label>Your name<input name="name" maxlength="14" autocomplete="nickname" autocapitalize="words" enterkeyhint="done"></label>
                        <button class="send" type="submit">Put it on the wall</button>
                        <p class="error" role="alert"></p>
                        <p class="note">You see it at once. Everybody else sees it, with your name, when Kaushik approves it.</p>
                    </div>
                </form>
                <div class="done" role="status"><strong>Thank you!</strong><p>It is on the wall now, but only you see it. When Kaushik approves it, it stays there for everyone.</p><button class="again">Leave another</button><button class="ride">Back to the ride</button></div>
            </div>`
        this.game.domElement.append(element)
        const get = (selector) => element.querySelector(selector)
        this.ui = { canvas: get('[data-pane="sign"] canvas'), tip: get('.tip'), name: get('[name="name"]'), error: get('.error'), send: get('.send'), flag: get('.flags img'), select: get('select'), form: get('form') }
        for(const button of element.querySelectorAll('[data-colour]'))
            button.style.background = COLOURS[button.dataset.colour]
        for(const button of element.querySelectorAll('[data-sticker]'))
            drawSticker(button.firstChild.getContext('2d'), button.dataset.sticker, 4, 4, 104)
        try { this.ui.name.value = String(localStorage.getItem(STORAGE_KEY) ?? '').slice(0, 14) } catch(error) {}

        let code = localStorage.getItem('countryCode') || new Intl.Locale(navigator.language).region?.toLowerCase()
        if(!countries.some(country => country[2] === code))
            code = 'in'
        this.ui.select.value = code
        const showFlag = () => { this.ui.flag.src = `ui/flags/${this.ui.select.value}.webp` }
        this.ui.select.addEventListener('change', showFlag)
        showFlag()

        // Taps and keys stay here
        for(const type of [ 'pointerdown', 'touchstart', 'wheel' ])
            element.addEventListener(type, (event) => { event.stopPropagation() }, { passive: true })
        for(const type of [ 'keydown', 'keyup' ])
            element.addEventListener(type, (event) =>
            {
                event.stopPropagation()
                if(type === 'keydown' && event.code === 'Escape')
                    this.hide()
            })
        element.addEventListener('click', (event) =>
        {
            if(event.target === element)
                return this.hide()
            const button = event.target.closest('button')
            const data = button?.dataset ?? {}
            if(data.kind)
                this.pick(data.kind)
            else if(data.colour)
            {
                this.colour = +data.colour
                this.refresh()
            }
            else if(data.sticker)
            {
                this.sticker = data.sticker
                this.refresh()
            }
            else if(button?.matches('.undo'))
            {
                this.strokes.pop()
                this.refresh()
            }
            else if(button?.matches('.close, .ride'))
                this.hide()
            else if(button?.matches('.again'))
            {
                this.strokes = []
                element.classList.remove('is-done')
                this.refresh()
            }
        })
        this.ui.form.addEventListener('submit', (event) => { event.preventDefault(); this.send() })
    }

    setDrawing()
    {
        const { canvas } = this.ui
        const getPoint = (event) =>
        {
            const { left, top, width, height } = canvas.getBoundingClientRect()
            const clamp = (value, max) => Math.max(0, Math.min(max, Math.round(value)))
            return [ clamp((event.clientX - left) / width * GRID.width, GRID.width), clamp((event.clientY - top) / height * GRID.height, GRID.height) ]
        }
        let current = null
        canvas.addEventListener('pointerdown', (event) =>
        {
            if(current || this.strokes.length >= LINES || this.room <= 0)
                return
            canvas.setPointerCapture(event.pointerId)
            current = { id: event.pointerId, points: getPoint(event) }
            this.strokes.push(current.points)
            this.refresh()
        })
        canvas.addEventListener('pointermove', (event) =>
        {
            if(current?.id !== event.pointerId || this.room <= 0)
                return
            const { points } = current
            const [ x, y ] = getPoint(event)
            if(Math.hypot(x - points[points.length - 2], y - points[points.length - 1]) < 6)
                return
            points.push(x, y)
            // Once per image, however often the finger is measured
            this.frame ??= requestAnimationFrame(() => { this.frame = null; this.paint() })
        })
        const end = (event) => { if(current?.id === event.pointerId) current = null }
        canvas.addEventListener('pointerup', end)
        canvas.addEventListener('pointercancel', end)
    }

    // Points that can still be drawn
    get room()
    {
        return POINTS - this.strokes.reduce((sum, points) => sum + points.length / 2, 0)
    }

    pick(kind)
    {
        this.kind = kind
        this.refresh()
    }

    refresh()
    {
        const { element, ui, strokes } = this
        ui.error.textContent = ''
        const mark = (name, value) =>
        {
            for(const button of element.querySelectorAll(`[data-${name}]`))
            {
                const isPicked = button.dataset[name] === String(value)
                button.classList.toggle('is-picked', isPicked)
                button.setAttribute('aria-pressed', isPicked)
            }
        }
        mark('kind', this.kind)
        mark('colour', this.colour)
        mark('sticker', this.sticker)
        for(const pane of element.querySelectorAll('[data-pane]'))
            pane.hidden = pane.dataset.pane !== this.kind
        this.paint()
    }

    paint()
    {
        const { ui, strokes } = this
        ui.tip.hidden = strokes.length > 0
        const context = ui.canvas.getContext('2d')
        context.clearRect(0, 0, ui.canvas.width, ui.canvas.height)
        drawSignature(context, strokes, COLOURS[this.colour], 0, 0, ui.canvas.width, ui.canvas.height)
    }

    async send()
    {
        const { ui, kind, element } = this
        const name = ui.name.value.trim()
        ui.error.textContent = ''
        if(kind === 'sign' && !this.strokes.length)
        {
            ui.error.textContent = 'Draw your signature first.'
            return
        }
        if(!name)
        {
            ui.error.textContent = 'Write your name first.'
            return ui.name.focus()
        }
        if(this.isSending)
            return
        this.isSending = true

        // On the wall at once, the server is told meanwhile
        const { wall } = this
        const entry = { id: `new-${Date.now()}`, k: kind, n: name.slice(0, 14), t: Date.now(), s: { sign: this.strokes.map(points => [ ...points ]), sticker: this.sticker, flag: ui.select.value }[kind], c: this.colour }
        const body = JSON.stringify({ kind, name, strokes: this.strokes, colour: this.colour, sticker: this.sticker, country: ui.select.value })
        wall.keepMine(entry)
        element.classList.add('is-done')
        document.activeElement?.blur()
        try
        {
            const response = await fetch('/api/wall', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Studio': '1' }, signal: AbortSignal.timeout(12000), body })
            const data = await response.json().catch(() => ({}))
            if(!response.ok || !data.entry?.id)
                throw new Error(data.error || 'No answer. Try again soon.')
            try { localStorage.setItem(STORAGE_KEY, name) } catch(error) {}
            wall.replaceMine(entry.id, data.entry)
        }
        catch(error)
        {
            // Refused: off the wall again, and the drawing is still in the window
            const text = error.name === 'Error' ? error.message : 'No answer. Check the connection and try again.'
            wall.replaceMine(entry.id, null)
            element.classList.remove('is-done')
            ui.error.textContent = text
            if(!element.classList.contains('is-open'))
                this.game.notifications.show(`<div class="top"><div class="title">Not on the wall yet</div></div><div class="bottom"><div class="description"></div><div class="open-icon"></div></div>`, '', 5, () => { this.game.isPanelOpen = true; element.classList.add('is-open') }, 'wall')
        }
        this.isSending = false
    }

    show()
    {
        this.element.classList.remove('is-done')
        this.refresh()
        this.element.classList.add('is-open')
        this.game.isPanelOpen = true
    }

    hide()
    {
        this.element.classList.remove('is-open')
        this.game.isPanelOpen = false
        document.activeElement?.blur()
    }
}
