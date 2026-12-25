const CRASH = { gap: 'The canyon got you', rock: 'Into the rock', crate: 'Boom!', cactus: 'Ouch, a cactus', pillar: 'Into the pillar', log: 'Jump over the logs', boulder: 'Rolled over' }
const show = (value) => Math.round(value).toLocaleString('en')

/**
 * What is on the screen in the canyon: points, multiplier, nitro, and the result.
 * It changes at most 15 times per second, and only what is different.
 */
export class Hud
{
    constructor(run)
    {
        this.run = run
        this.game = run.game
        this.isTyping = false
        this.shown = {}
        this.rest = 0
        this.tab = 'all'

        const element = this.element = document.createElement('div')
        element.className = 'canyon'
        element.innerHTML = /* html */`
            <div class="top">
                <div class="score"><strong>0</strong><span class="far">0 m</span></div>
                <div class="chain" aria-hidden="true"><svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="28"/><circle class="left" cx="32" cy="32" r="28" pathLength="100"/></svg><b>×1</b></div>
                <p class="next"></p>
            </div>
            <div class="pops" aria-hidden="true"><p></p><p></p><p></p></div>
            <div class="meter" aria-hidden="true"><span>Nitro</span><i></i><kbd>Shift</kbd></div>
            <p class="tip"></p>
            <div class="wash" aria-hidden="true"></div>
            <div class="result" role="dialog" aria-label="Your run">
                <div class="mine">
                    <p class="by"></p>
                    <strong class="points">0</strong>
                    <p class="note"></p>
                    <ul class="facts"></ul>
                    <form novalidate><label>Your name<input name="name" maxlength="14" autocomplete="nickname" autocapitalize="words" enterkeyhint="done"></label><button type="submit">Join the list</button></form>
                    <p class="error" role="alert"></p>
                    <div class="buttons"><button class="again">Ride again</button><button class="leave">Leave</button></div>
                </div>
                <div class="lists">
                    <div class="tabs" role="tablist"><button data-list="all" role="tab">World</button><button data-list="friends" role="tab">Friends</button></div>
                    <ol></ol>
                    <p class="rank"></p>
                </div>
            </div>`
        this.game.domElement.append(element)
        const get = (selector) => element.querySelector(selector)
        this.ui = {
            score: get('.score strong'), far: get('.far'), chain: get('.chain'), times: get('.chain b'), left: get('.left'), next: get('.next'), pops: [ ...element.querySelectorAll('.pops p') ],
            meter: get('.meter'), tip: get('.tip'), result: get('.result'), by: get('.by'), points: get('.points'), note: get('.note'), facts: get('.facts'), form: get('form'), name: get('input'), send: get('form button'),
            error: get('.error'), again: get('.again'), leave: get('.leave'), tabs: [ ...element.querySelectorAll('[data-list]') ], list: get('ol'), rank: get('.rank')
        }
        this.boost = this.game.stick.held.boost
        this.popped = 0

        const { result, form, name } = this.ui
        for(const type of [ 'pointerdown', 'touchstart', 'wheel' ])
            result.addEventListener(type, (event) => { event.stopPropagation() }, { passive: true })
        name.addEventListener('focus', () => { this.isTyping = true })
        name.addEventListener('blur', () => { this.isTyping = false })
        for(const type of [ 'keydown', 'keyup' ])
            form.addEventListener(type, (event) => { event.stopPropagation() })
        this.ui.again.addEventListener('click', () => { this.ui.again.blur(); if(run.state === 'over') run.begin() })
        this.ui.leave.addEventListener('click', () => { this.ui.leave.blur(); this.game.worlds.leave() })
        for(const tab of this.ui.tabs)
            tab.addEventListener('click', () => { tab.blur(); this.tab = tab.dataset.list; this.showList() })
        form.addEventListener('submit', async (event) =>
        {
            event.preventDefault()
            const value = name.value.trim()
            if(!value)
                return name.focus()
            this.ui.send.disabled = true
            await run.board.send(value)
            this.ui.send.disabled = false
            name.blur()
        })
        run.board.events.on('change', () => { this.showList() })
    }

    begin(isFirst)
    {
        const { element, ui, run } = this
        element.classList.add('is-visible')
        element.classList.remove('is-over', 'is-burning')
        this.shown = {}
        this.set(ui.tip, isFirst ? this.game.inputs.mode === 3 ? 'Steer left and right. Tap ︽ to jump, ↻ to flip' : 'Steer with ← →. Space jumps, Q flips, Shift is nitro' : '')
        ui.tip.classList.toggle('is-visible', isFirst)
        clearTimeout(this.tipTimer)
        clearTimeout(this.countTimer)
        this.rest = 0
        this.update(1)
        run.board.isLoaded || run.board.error || run.board.load()
    }

    go()
    {
        this.game.world.arena?.hud.say('Go!', 0.8)
        this.tipTimer = setTimeout(() => { this.ui.tip.classList.remove('is-visible') }, 4500)
    }

    close()
    {
        this.element.classList.remove('is-visible', 'is-over', 'is-burning')
        clearTimeout(this.tipTimer)
        this.boost?.style.removeProperty('--nitro')
        document.activeElement?.blur?.()
    }

    set(element, text)
    {
        if(element.textContent !== text)
            element.textContent = text
    }

    // A few words that fly up
    pop(title, points, isPlace = false)
    {
        const item = this.ui.pops[this.popped++ % this.ui.pops.length]
        item.textContent = title
        const value = document.createElement('b')
        value.textContent = points
        item.append(value)
        item.className = ''
        void item.offsetWidth
        item.className = isPlace ? 'is-on is-place' : 'is-on'
    }

    update(delta)
    {
        if((this.rest -= delta) > 0)
            return
        this.rest = 0.066
        const { run, ui, shown } = this
        this.set(ui.score, show(run.score))
        this.set(ui.far, `${show(run.metres)} m`)

        const { multiplier } = run
        if(shown.multiplier !== multiplier)
        {
            const isMore = multiplier > (shown.multiplier ?? 1)
            shown.multiplier = multiplier
            ui.times.textContent = `×${multiplier}`
            ui.chain.style.setProperty('--heat', (multiplier - 1) / 9)
            ui.chain.classList.toggle('is-on', multiplier > 1)
            ui.chain.classList.remove('is-more')
            if(isMore)
            {
                void ui.chain.offsetWidth
                ui.chain.classList.add('is-more')
            }
        }
        const left = multiplier > 1 ? Math.max(0, Math.min(1, run.chainTime / 4)).toFixed(2) : 0
        if(shown.left !== left)
            ui.left.style.strokeDashoffset = 100 - (shown.left = left) * 100

        const nitro = run.nitro.toFixed(2)
        if(shown.nitro !== nitro)
        {
            shown.nitro = nitro
            ui.meter.style.setProperty('--nitro', nitro)
            this.boost?.style.setProperty('--nitro', nitro)
        }
        const isReady = run.nitro > 0.24
        if(shown.isReady !== isReady)
        {
            shown.isReady = isReady
            ui.meter.classList.toggle('is-ready', isReady)
            this.boost?.classList.toggle('is-empty', !isReady)
        }
        const isBurning = run.burning > 0
        if(shown.isBurning !== isBurning)
            this.element.classList.toggle('is-burning', shown.isBurning = isBurning)

        // Somebody just ahead
        const next = run.metres > 150 && run.state === 'ride' ? run.board.getNext(run.score) : null
        const text = next ? `${show(next.score - run.score)} to ${next.name}` : run.score > run.saved.best && run.saved.best ? 'New best!' : ''
        this.set(ui.next, text)
    }

    over(result)
    {
        const { ui, run } = this
        const { score, metres, coins, chain, misses, flips, isBest, before, by } = result
        ui.by.textContent = CRASH[by] ?? 'Crash'
        const next = run.board.getNext(score)
        ui.note.textContent = isBest ? before ? 'New best!' : 'Your first run' : `${show(before - score + 1)} more for a new best`
        if(next && isBest)
            ui.note.textContent += ` · ${show(next.score - score)} to beat ${next.name}`
        ui.note.classList.toggle('is-best', isBest)
        ui.facts.replaceChildren(...[ [ show(metres), 'metres' ], [ coins, 'coins' ], [ `×${chain}`, 'best chain' ], [ misses, 'near misses' ], [ flips, 'flips' ] ].map(([ value, label ]) =>
        {
            const item = document.createElement('li'), strong = document.createElement('b')
            strong.textContent = value
            item.append(strong, label)
            return item
        }))
        ui.name.value = run.board.name.slice(0, 14)
        this.element.classList.add('is-over')
        this.showList()

        // The points count up
        const start = performance.now(), time = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 650
        const count = () =>
        {
            const k = Math.min(1, (performance.now() - start) / time)
            ui.points.textContent = show(score * (1 - Math.pow(1 - k, 3)))
            if(k < 1)
                this.countTimer = setTimeout(count, 33)
        }
        count()
    }

    showList()
    {
        const { ui, run } = this
        const { board } = run
        ui.form.hidden = !!board.name || !run.saved.best || !board.isWaiting
        ui.error.textContent = ui.form.hidden ? '' : board.error
        for(const tab of ui.tabs)
            tab.setAttribute('aria-selected', String(tab.dataset.list === this.tab))
        const isFriends = this.tab === 'friends'
        const scores = isFriends ? board.friends ?? [] : board.scores
        ui.list.replaceChildren(...scores.slice(0, 25).map(({ name, score, isMe }) =>
        {
            const row = document.createElement('li'), left = document.createElement('span'), right = document.createElement('b')
            left.textContent = isMe ? `${name} (you)` : name
            right.textContent = score ? show(score) : 'No run yet'
            row.classList.toggle('is-me', !!isMe)
            row.append(left, right)
            return row
        }))
        ui.rank.textContent = isFriends
            ? scores.length > 1 ? '' : 'Save friends in “Ride together” and see who gets farthest.'
            : board.error && !scores.length ? board.error : !board.isLoaded ? 'Loading…' : !scores.length ? 'Nobody yet: be the first.' : board.rank ? `You are number ${board.rank} of ${board.count}` : `${board.count} ${board.count === 1 ? 'rider' : 'riders'}`
    }
}
