import * as THREE from 'three/webgpu'
import { CARS } from '../../../data/offroad.js'
import { FRONT, getHook, HOOKS, REAR } from './hooks.js'
import { EQUIPMENT, getLimit, SLACK, TYPES } from './Line.js'
import { DEEDS, GOODS, MARKS, PHRASES } from './Convoy.js'
import { ALLOWED } from '../TowRope.js'
import { BLOCK, CLOSE, GIVE, MARK, NO, TALK, TEAM, TOW, YES } from './icons.js'

const TABS = { tow: [ TOW, 'Tow' ], talk: [ TALK, 'Talk' ], give: [ GIVE, 'Share' ], mark: [ MARK, 'Mark' ], team: [ TEAM, 'Convoy' ] }
const FAR = 140             // Metres in which phrases are seen above a car
// Names come from other players
const clean = (text) => String(text).replace(/[&<>"']/g, letter => `&#${letter.charCodeAt(0)};`)

/**
 * All there is to see and press for a rope and the convoy: the panel (O), the question of somebody else, one small dashboard per rope,
 * and signs above the cars
 */
export class TowPanel
{
    constructor(tow)
    {
        this.tow = tow
        this.game = tow.game
        this.tab = null
        this.type = 'rope'
        this.mine = FRONT
        this.theirs = REAR
        this.chosen = null
        this.tick = 0
        this.text = new Map()
        this.vector = new THREE.Vector3()
        const element = this.element = document.createElement('div')
        element.className = 'crew'
        element.innerHTML = `<div class="signs"></div><div class="lines"></div><p class="log" role="status" hidden></p>
            <section class="request" role="alertdialog" aria-label="Request" hidden><p></p><small></small><i class="left"></i><div><button data-do="no">${NO}<span>Decline</span><kbd>N</kbd></button><button data-do="yes" class="is-main">${YES}<span>Accept</span><kbd>Enter</kbd></button></div></section>
            <section class="board" aria-label="Convoy" hidden><nav>${Object.entries(TABS).map(([ name, [ icon, title ] ]) => `<button data-do="tab" data-value="${name}" title="${title}" aria-label="${title}">${icon}</button>`).join('')}<button data-do="close" aria-label="Close">${CLOSE}</button></nav><div class="body"></div></section>`
        const find = (name) => element.querySelector(name)
        this.ui = { signs: find('.signs'), lines: find('.lines'), log: find('.log'), request: find('.request'), board: find('.board'), body: find('.body') }
        this.game.domElement.append(element)
        this.setInputs()
    }

    setInputs()
    {
        const { element, tow } = this
        // Not for the camera nor the stick below
        for(const type of [ 'pointerdown', 'mousedown', 'touchstart', 'wheel' ])
            element.addEventListener(type, (event) => { event.stopPropagation() }, { passive: true })
        element.addEventListener('contextmenu', (event) => { event.preventDefault() })
        element.addEventListener('click', ({ target }) =>
        {
            const button = target.closest('[data-do]')
            if(!button || button.disabled)
                return
            this.press(button.dataset.do, button.dataset.value, button)
            // The space bar is the handbrake
            button.blur()
        })
        // The winch pulls as long as it is held
        element.addEventListener('pointerdown', ({ target, pointerId }) =>
        {
            const button = target.closest('[data-reel]')
            if(!button)
                return
            button.setPointerCapture(pointerId)
            this.held = { key: Number(button.dataset.key), way: Number(button.dataset.reel) }
        })
        for(const type of [ 'pointerup', 'pointercancel', 'lostpointercapture' ])
            element.addEventListener(type, () => { this.held = null })

        // Before the keys of the game, and only those that are asked for
        addEventListener('keydown', (event) =>
        {
            if(event.repeat || !tow.kit.isOn || /INPUT|TEXTAREA/.test(event.target.tagName))
                return
            const isAsked = !this.ui.request.hidden
            const act = isAsked && event.code === 'Enter' ? () => { this.press('yes') } : isAsked && event.code === 'KeyN' ? () => { this.press('no') } : this.tab && event.code === 'Escape' ? () => { this.close() } : null
            const winch = this.winch, way = { PageUp: 1, PageDown: - 1 }[event.code]
            if(winch && way)
                this.held = { key: winch.key, way, code: event.code }
            else if(!act)
                return
            event.preventDefault()
            event.stopImmediatePropagation()
            act?.()
        }, true)
        addEventListener('keyup', ({ code }) => { if(this.held?.code === code) this.held = null }, true)
        addEventListener('blur', () => { this.held = null })
        document.addEventListener('visibilitychange', () => { this.held = null })

        // Controller: L1 opens it, L1 and R1 go through the buttons, cross and circle press and close
        const { inputs } = this.game, categories = [ 'wandering', 'racing' ]
        inputs.addActions([
            { name: 'crewNext', categories, keys: [ 'Gamepad.l1' ] }, { name: 'crewBefore', categories, keys: [ 'Gamepad.r1' ] },
            { name: 'crewPress', categories, keys: [ 'Gamepad.cross' ] }, { name: 'crewClose', categories, keys: [ 'Gamepad.circle' ] }
        ])
        const on = (name, act) => { inputs.events.on(name, ({ active }) => { if(active && tow.kit.isOn) act() }) }
        on('crewNext', () => { this.tab || !this.ui.request.hidden ? this.step(1) : this.toggle() })
        on('crewBefore', () => { this.step(- 1) })
        on('crewPress', () => { this.ui.request.hidden ? this.at?.isConnected && this.at.click() : this.press('yes') })
        on('crewClose', () => { this.ui.request.hidden ? this.close() : this.press('no') })
    }

    // With a controller there is no pointer: the chosen one has a frame
    step(way)
    {
        if(!this.tab)
            return
        const list = [ ...this.element.querySelectorAll('.board button:not(:disabled), .lines button') ]
        const at = list.findIndex(button => button.classList.contains('is-at'))
        list[at]?.classList.remove('is-at')
        this.at = list[(at + way + list.length) % list.length]
        this.at.classList.add('is-at')
        this.at.scrollIntoView({ block: 'nearest' })
    }

    press(name, value)
    {
        const { tow } = this, { convoy } = tow
        this.game.audio.groups.get('click')?.play()
        const other = this.getChosen()
        const acts = {
            close: () => { this.close() },
            tab: () => { this.open(value) },
            yes: () => { convoy.offer ? convoy.answer(true) : tow.answer(true) },
            no: () => { convoy.offer ? convoy.answer(false) : tow.answer(false) },
            car: () => { this.chosen = value; this.choose() },
            type: () => { this.type = value; value === 'winch' && this.mine !== FRONT && this.mine !== REAR && (this.mine = FRONT) },
            mine: () => { this.mine = Number(value) },
            theirs: () => { this.theirs = Number(value) },
            ask: () => { other && tow.ask(other, this.type, this.mine, this.theirs, 'pull') },
            help: () => { other && tow.ask(other, this.type, this.mine, this.theirs, 'help') },
            cancel: () => { tow.cancel() },
            off: () => { const line = tow.lines.get(Number(value)); line?.pull && tow.end(line) },
            say: () => { convoy.speak(Number(value)) },
            give: () => { convoy.give(value, other) },
            repair: () => { tow.kit.trail.repair() },
            mark: () => { convoy.mark(Number(value)) },
            unmark: () => { convoy.unmark() },
            allow: () => { tow.setAllowed(value) },
            block: () => { tow.block(value) },
            train: () => { tow.practise(value === 'over'); this.open('tow') },
            invite: () => { this.close(); document.querySelector('.js-party-trigger')?.click() }
        }
        acts[name]?.()
        this.key = null
        this.tick = 0
    }

    /**
     * Panel
     */
    toggle()
    {
        this.tab ? this.close() : this.open('tow')
    }

    open(tab)
    {
        this.tab = tab
        this.key = null
        if(!this.getChosen())
            this.chosen = null
        this.ui.board.hidden = false
        this.ui.board.dataset.tab = tab
        for(const button of this.ui.board.querySelectorAll('nav [data-value]'))
            button.classList.toggle('is-on', button.dataset.value === tab)
        tab === 'tow' && this.choose()
        this.ui.body.scrollTop = 0
        this.element.classList.add('is-open')
        this.game.layout?.settle()
    }

    close()
    {
        if(!this.tab)
            return
        this.tab = this.at = null
        this.ui.board.hidden = true
        this.element.classList.remove('is-open')
        // The rope that was only shown
        this.tow.draw(0)
    }

    getChosen()
    {
        const { others = [] } = this.tow
        // Who was chosen stays it, also when somebody else comes closer
        return this.chosen === null ? others[0] ?? null : others.find(({ id }) => id === this.chosen) ?? null
    }

    // The two ends that are closest to each other. A car that lies there is pulled at its side: at the upper one, or on its roof at the
    // far one, so that it rolls towards the rope
    choose()
    {
        const { tow } = this, other = this.getChosen()
        if(!other)
            return
        this.chosen = other.id
        const place = (who, hook) => tow.getPlace(who, hook, new THREE.Vector3())
        if(this.isOver(other))
        {
            const [ left, right ] = [ 6, 7 ].map(hook => place(other.id, hook)), { position } = this.game.player
            const isLeft = Math.abs(left.y - right.y) > 0.6 ? left.y > right.y : left.distanceTo(position) > right.distanceTo(position)
            this.theirs = isLeft ? 6 : 7
        }
        let best = Infinity
        for(const mine of [ FRONT, REAR ])
            for(const theirs of this.isOver(other) ? [ this.theirs ] : [ FRONT, REAR ])
            {
                const away = place(tow.me, mine).distanceTo(place(other.id, theirs))
                if(away < best)
                {
                    best = away
                    this.mine = mine
                    this.theirs = theirs
                }
            }
    }

    isOver(other)
    {
        return this.tow.getState(other) === 'Overturned'
    }

    // The rope before it is there
    getPreview()
    {
        const other = this.tab === 'tow' && this.getChosen()
        if(!other || this.tow.lines.size)
            return null
        const from = this.tow.getPlace(this.tow.me, this.mine, this.from ??= new THREE.Vector3()), to = this.tow.getPlace(other.id, this.theirs, this.to ??= new THREE.Vector3())
        if(!from || !to)
            return null
        // As long as it will be
        const away = from.distanceTo(to), { isWinch, length } = EQUIPMENT[this.type]
        return away <= getLimit(this.type) ? { key: 'preview', from, to, length: isWinch ? away + SLACK : length, tension: 0, thick: 0.7 } : null
    }

    getBody()
    {
        const { tow, tab } = this, { convoy, kit: { trail } } = tow, other = this.getChosen()
        const button = (act, value, text, more = '') => `<button data-do="${act}" data-value="${clean(value)}" ${more}>${text}</button>`
        if(tab === 'talk')
            return `<div class="grid">${PHRASES.map((text, i) => button('say', i, text)).join('')}</div>${tow.party ? '' : '<p>Nobody hears it yet. Ride together first.</p>'}`
        if(tab === 'mark')
            return `<p>A sign where you stand, for all of the convoy</p><div class="grid">${MARKS.map(({ title, colour }, i) => button('mark', i, `<i style="background:${colour}"></i>${title}`)).join('')}${button('unmark', '', 'Remove mine')}</div>`
        if(tab === 'give')
            return `<p>${other?.rider ? `To <b>${clean(other.name)}</b>, ${Math.round(other.away)} m away` : 'Stop next to a friend to share'}</p>${Object.entries(GOODS).map(([ name, { title, key } ]) => `<div class="row"><b>${title}</b><span>${trail.run?.[key] ?? 0}</span>${button('give', name, 'Give', other?.rider && trail.run?.[key] > 0 ? '' : 'disabled')}</div>`).join('')}${button('repair', '', 'Use a repair kit here', trail.run?.kits > 0 ? 'class="wide"' : 'class="wide" disabled')}`
        if(tab === 'team')
        {
            const members = convoy.getMembers()
            return `${members.length ? members.map(({ id, name, away, state, carName, rider }) => `<div class="row"><i style="background:${rider.tint}"></i><b>${clean(name)}</b><small>${carName} · ${away < 1000 ? `${Math.round(away / 5) * 5} m` : `${(away / 1000).toFixed(1)} km`} · ${state}</small>${button('block', id, BLOCK, `title="Block: no ropes, no voice" aria-label="Block ${clean(name)}"`)}</div>`).join('') : '<p>Nobody else is in a car here.</p>'}${button('invite', '', 'Invite with a code', 'class="wide"')}
                <p>Who may ask for a rope</p><div class="switch">${Object.entries(ALLOWED).map(([ name, title ]) => button('allow', name, title, `class="${tow.allowed === name ? 'is-on' : ''}"`)).join('')}</div>
                <p>Training car</p><div class="switch">${button('train', 'stuck', 'Stuck in mud')}${button('train', 'over', 'On its side')}</div>
                <ul>${Object.entries(DEEDS).map(([ name, { title } ]) => `<li>${title}<b>${convoy.deeds[name]}</b></li>`).join('')}</ul>`
        }
        // Tow
        if(tow.asked)
            return `<p>Asked <b>${clean(tow.asked.name)}</b>. ${Math.ceil(tow.asked.left)} s left</p>${button('cancel', '', 'Cancel request', 'class="wide"')}`
        if(!other && tow.others?.length)
            return `<p>That car is gone or too far away. Choose one:</p><div class="switch">${tow.others.slice(0, 3).map(({ id, name }) => button('car', id, clean(name))).join('')}</div>`
        if(other)
            this.chosen ??= other.id
        if(!other)
            return `<p>No car within 24 m. Drive closer, or train with an empty car.</p><div class="switch">${button('train', 'stuck', 'Stuck in mud')}${button('train', 'over', 'On its side')}</div>`
        const problem = (mine, theirs) => tow.getProblem({ who: tow.me, hook: mine }, { who: other.id, hook: theirs }, this.type)
        const car = (act, chosen, test) => `<div class="hooks" role="group" aria-label="${act === 'mine' ? 'My hook' : 'Their hook'}" style="background-image:url(ui/cars/${act === 'mine' ? tow.car : other.car}.webp)">${HOOKS.map(({ name }, i) => button(act, i, '', `style="${this.getSpot(act === 'mine' ? tow.car : other.car, i)}" class="${chosen === i ? 'is-on ' : ''}${test(i) ? 'is-bad' : ''}" title="${name}" aria-label="${name}"`)).join('')}<small>${act === 'mine' ? 'Mine' : 'Theirs'}: ${HOOKS[chosen].name}</small></div>`
        const wrong = problem(this.mine, this.theirs)
        return `${tow.others.length > 1 ? `<div class="switch">${tow.others.slice(0, 3).map(({ id, name }) => button('car', id, clean(name), `class="${id === other.id ? 'is-on' : ''}"`)).join('')}</div>` : ''}
            <p><b>${clean(other.name)}</b> ${CARS[other.car].title} · ${Math.round(other.away)} m · ${tow.getState(other)}</p>
            <div class="switch">${TYPES.map(name => button('type', name, EQUIPMENT[name].title, `class="${name === this.type ? 'is-on' : ''}" title="${EQUIPMENT[name].text}"`)).join('')}</div>
            <div class="cars">${car('mine', this.mine, i => problem(i, this.theirs))}${car('theirs', this.theirs, i => problem(this.mine, i))}</div>
            <p class="${wrong ? 'is-bad' : 'is-good'}">${wrong ?? `${this.getAway(other).toFixed(1)} m, up to ${getLimit(this.type).toFixed(1)} m. ${EQUIPMENT[this.type].text}`}</p>
            <div class="switch is-last">${other.yes ? button('ask', '', 'Hook on', wrong ? 'disabled' : 'class="is-main"') : `${button('help', '', 'Offer help', wrong ? 'disabled' : '')}${button('ask', '', 'Request tow', wrong ? 'disabled' : 'class="is-main"')}`}</div>`
    }

    // On the picture from above, see world/ui/cars. The outer ones a little further out, for the thumb
    getSpot(car, index)
    {
        const { x, z } = getHook(car, index, this.vector), wide = index === FRONT || index === REAR ? 1 : HOOKS[index].isSide ? 1.05 : 1.5
        return `left:${(50 + z * wide / 1.375 * 50).toFixed(1)}%;top:${(50 - x / 2.75 * 50).toFixed(1)}%`
    }

    getAway(other)
    {
        return this.tow.getPlace(this.tow.me, this.mine, new THREE.Vector3()).distanceTo(this.tow.getPlace(other.id, this.theirs, this.vector))
    }

    /**
     * The question of somebody else
     */
    showRequest()
    {
        const { ui: { request }, tow } = this, { offer } = tow.convoy, ask = tow.request, [ title, text ] = request.children
        if(!ask && !offer)
            return
        if(offer)
        {
            title.textContent = `${offer.name} gives you a ${GOODS[offer.good].title.toLowerCase()}`
            text.textContent = 'Take it?'
        }
        else
        {
            const from = tow.getPlace(ask.from, ask.hook, new THREE.Vector3()), away = from?.distanceTo(tow.getPlace(tow.me, ask.mine, this.vector)) ?? 0
            title.textContent = ask.isHelp ? `${ask.name} wants to help you with a ${EQUIPMENT[ask.type].title.toLowerCase()}` : `${ask.name} wants to connect a ${EQUIPMENT[ask.type].title.toLowerCase()} to your vehicle`
            text.textContent = `Your hook: ${HOOKS[ask.mine].name} · ${away.toFixed(1)} m`
        }
        request.hidden = false
    }

    hideRequest()
    {
        this.ui.request.hidden = true
        this.showRequest()
    }

    log(text)
    {
        const { log } = this.ui
        log.textContent = text
        log.hidden = false
        this.logTime = 5
    }

    /**
     * Update
     */
    set(element, value)
    {
        if(this.text.get(element) !== value)
        {
            this.text.set(element, value)
            element.textContent = value
        }
    }

    updateLines()
    {
        const { tow, ui: { lines } } = this, { own } = tow
        const key = own.map(item => item.key).join()
        if(key !== this.linesKey)
        {
            this.linesKey = key
            this.text.clear()
            lines.innerHTML = own.map(({ key, type, a, other }) => `<section><header><b>${clean(other.name)}</b><em></em></header><div class="load"><i></i></div><p><span></span><span></span><span></span></p>${EQUIPMENT[type].isWinch ? '<p><span></span><span></span></p>' : ''}<div class="keys">${EQUIPMENT[type].isWinch && a.who === tow.me ? `<button data-reel="1" data-key="${key}" title="Page up">Pull in</button><button data-reel="-1" data-key="${key}" title="Page down">Let out</button>` : ''}<button data-do="off" data-value="${key}">Unhook</button></div></section>`).join('')
        }
        this.winch = own.find(({ type, a }) => EQUIPMENT[type].isWinch && a.who === tow.me) ?? null
        own.forEach((item, i) =>
        {
            const { line, pull, other } = item, section = lines.children[i], [ word, colour ] = tow.getNotice(item)
            const from = tow.getPlace(item.a.who, item.a.hook, new THREE.Vector3()), to = tow.getPlace(item.b.who, item.b.hook, new THREE.Vector3())
            if(!section || !from || !to)
                return
            const distance = from.distanceTo(to), spans = section.querySelectorAll('span')
            // Only the owner works it out
            if(!pull.isOwner)
                line.distance = distance
            section.dataset.colour = colour
            this.set(section.querySelector('em'), word)
            section.querySelector('i').style.transform = `scaleX(${Math.min(1, line.tension / line.most).toFixed(2)})`
            this.set(spans[0], `${distance.toFixed(1)} / ${line.length.toFixed(1)} m`)
            this.set(spans[1], `${tow.getKilonewtons(line.tension).toFixed(0)} / ${tow.getKilonewtons(line.most).toFixed(0)} kN`)
            this.set(spans[2], other.isSlow ? 'Slow' : `+${Math.max(0, (distance / line.length - 1) * 100).toFixed(0)}%`)
            if(line.is.isWinch)
            {
                this.set(spans[3], `Motor ${Math.round(30 + line.heat * 90)} °C`)
                this.set(spans[4], `Battery ${Math.round(line.battery * 100)}%`)
            }
        })
    }

    // Above the cars and at the marks of the convoy
    updateSigns()
    {
        const { tow, ui: { signs }, game } = this, { convoy } = tow, now = performance.now(), list = []
        for(const other of tow.getRiders())
        {
            const isRoped = tow.own.some(item => item.other.id === other.id) || game.world.trail.winch.isOn || tow.kit.cockpit.isPicking
            const { phrase } = other.rider, isSaid = phrase && phrase.until > now && other.away < FAR
            if(isSaid || other.away < 24 && !isRoped)
                list.push({ id: other.id, x: other.position.x, y: other.position.y + 1.5, z: other.position.z, text: isSaid ? phrase.text : `${CARS[other.car].title} · ${Math.round(other.away)} m · ${tow.getState(other)}`, kind: isSaid ? 'is-phrase' : tow.getState(other) === 'Ready' ? '' : 'is-need' })
        }
        if(tow.dummy)
        {
            const { end } = tow.dummy
            list.push({ id: end.id, x: end.position.x, y: end.position.y + 1.9, z: end.position.z, text: `Training car · ${Math.round(end.position.distanceTo(game.player.position))} m`, kind: '' })
        }
        for(const [ id, mark ] of convoy.marks)
        {
            const away = Math.hypot(mark.x - game.player.position.x, mark.z - game.player.position.z)
            if(away < 400)
                list.push({ id: `mark-${id}`, x: mark.x, y: mark.y, z: mark.z, text: `${mark.title} · ${Math.round(away)} m`, kind: 'is-mark', colour: mark.colour })
        }
        this.signs ??= new Map()
        for(const [ id, sign ] of this.signs)
            if(!list.some(item => item.id === id))
            {
                sign.remove()
                this.signs.delete(id)
            }
        for(const { id, x, y, z, text, kind, colour } of list)
        {
            let sign = this.signs.get(id)
            if(!sign)
            {
                sign = document.createElement('span')
                signs.append(sign)
                this.signs.set(id, sign)
            }
            this.set(sign, text)
            if(sign.className !== kind)
                sign.className = kind
            colour && sign.style.setProperty('--mark', colour)
            const point = this.vector.set(x, y, z).project(game.view.camera), isSeen = point.z < 1 && Math.abs(point.x) < 0.96 && Math.abs(point.y) < 0.96
            sign.hidden = !isSeen
            if(isSeen)
                sign.style.transform = `translate(${((point.x + 1) / 2 * game.viewport.width).toFixed(1)}px,${((1 - point.y) / 2 * game.viewport.height).toFixed(1)}px) translate(-50%,-100%)`
        }
    }

    update(delta)
    {
        const { ui, tow } = this
        if(this.winch)
            tow.reel(this.winch, this.held?.key === this.winch.key ? this.held.way : 0)
        this.updateSigns()
        if(this.logTime > 0 && (this.logTime -= delta) <= 0)
            ui.log.hidden = true
        this.tick -= delta
        if(this.tick > 0)
            return
        this.tick = 0.12
        this.updateLines()
        const asked = tow.convoy.offer ?? tow.request
        if(asked)
            ui.request.style.setProperty('--left', Math.max(0, asked.left / 15).toFixed(3))
        if(!this.tab)
            return
        const body = this.getBody()
        if(body !== this.key)
        {
            // Not under a finger that is down
            if(this.key && ui.body.matches(':active'))
                return
            const { scrollTop } = ui.body, at = this.at && [ ...ui.body.querySelectorAll('button') ].indexOf(this.at)
            this.key = body
            ui.body.innerHTML = body
            ui.body.scrollTop = scrollTop
            if(at >= 0)
            {
                this.at = ui.body.querySelectorAll('button')[at] ?? null
                this.at?.classList.add('is-at')
            }
        }
    }
}
