import { Game } from '../Game.js'
import { CARS, MAPS, MODES } from '../../data/offroad.js'
import { getTime } from './Trail.js'
import { PAINTS } from './Cars.js'
import { getName, SCAN } from '../Party/names.js'

const STAR = (count) => `<em aria-label="${count} of 3 stars">${'★'.repeat(count)}${'☆'.repeat(3 - count)}</em>`
const ARROW = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 4l-8 8 8 8"/></svg>'
const RIDES = Object.keys(CARS)
const icon = (path) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`
const STATS = [ 'Power', 'Speed', 'Climbing', 'Strength', 'Fuel' ]

/**
 * Where an off-road race begins, one question after the other: alone or together, which car, which trail. Who waits in the same
 * room with this panel open comes along as soon as one of them says go
 */
export class OffroadPanel
{
    static show(map = null)
    {
        (OffroadPanel.instance ??= new OffroadPanel()).show(map)
    }

    // Asked by a friend: only the car is left to choose, the trail is theirs
    static join(...call)
    {
        const panel = OffroadPanel.instance ??= new OffroadPanel()
        panel.choice = { ...panel.trail.records.choice }
        panel.isTogether = true
        panel.follow(...call)
    }

    constructor()
    {
        this.game = Game.getInstance()
        const element = this.element = document.createElement('div')
        element.className = 'wall-panel offroad-panel'
        element.innerHTML = /* html */`
            <div class="sheet" role="dialog" aria-label="Off-road">
                <button class="close" aria-label="Close"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg></button>
                <div class="intro" role="button" tabindex="0" aria-label="Skip the preview">
                    <img alt=""><video muted playsinline preload="auto"></video>
                    <div class="words"><strong></strong><span></span><ol></ol></div>
                    <i class="bar"></i><em>Skip</em>
                </div>
                <div class="who">
                    <button data-who="solo">${icon('<circle cx="12" cy="8" r="4"/><path d="M4.500 20.500c0-4.500 3-7 7.500-7s7.500 2.500 7.500 7"/>')}<strong>Solo</strong><span>Against three rivals</span></button>
                    <button data-who="together">${icon('<circle cx="8.500" cy="8.500" r="3.500"/><circle cx="16.500" cy="8.500" r="3"/><path d="M2 20c0-4 2.500-6.500 6.500-6.500S15 16 15 20M16 13.700c3.500-.3 6 2 6 6.300"/>')}<strong>Together</strong><span>Up to 8 friends, with voice and tow ropes</span></button>
                </div>
                <div class="lobby">
                    <form class="enter"><label>Your name<input name="name" maxlength="14" autocomplete="nickname" autocapitalize="words" required></label><label>Room number<input name="room" inputmode="numeric" pattern="[1-9][0-9]{4}" maxlength="5" placeholder="Empty: a new room"></label><button class="go" type="submit">Enter</button><button class="scan" type="button" data-scan>${icon(SCAN)}<span>Scan a friend's code</span></button></form>
                    <div class="room"><canvas class="qr" role="img" aria-label="Code of this room, for the camera of a friend"></canvas><div class="code"><small>Room</small><strong></strong></div><button data-share>Share the link</button></div>
                    <ul class="people"></ul>
                    <p class="error" role="alert"></p>
                    <button class="go" data-garage>Choose the car</button>
                </div>
                <div class="maps">${Object.entries(MAPS).map(([ name, { title, text, image } ]) => `<button data-map="${name}"><img src="${image}" alt="" loading="lazy" decoding="async"><strong>${title}</strong><span>${text}</span></button>`).join('')}</div>
                <div class="choice">
                    <div class="modes" role="group" aria-label="How to drive">${Object.entries(MODES).map(([ name, { title, text } ]) => `<button data-mode="${name}"><strong>${title}</strong><span>${text}</span></button>`).join('')}</div>
                    <div class="stages"></div>
                    <p class="route"></p>
                    <p class="note" role="status"></p>
                    <div class="row"><button class="night" data-night aria-pressed="false">${icon('<path d="M20 14.500A8.500 8.500 0 0 1 9.500 4a8.500 8.500 0 1 0 10.500 10.500z"/>')}<span>Night</span></button><button class="car" data-garage>${ARROW}<span>Garage</span></button><button class="go" data-start>Start</button></div>
                </div>
            </div>`
        this.game.domElement.append(element)
        this.ui = { maps: [ ...element.querySelectorAll('[data-map]') ], modes: [ ...element.querySelectorAll('[data-mode]') ], stages: element.querySelector('.stages'), note: element.querySelector('.note'), route: element.querySelector('.route'), night: element.querySelector('.night'), form: element.querySelector('.enter'), number: element.querySelector('.code strong'), people: element.querySelector('.people'), error: element.querySelector('.error'), share: element.querySelector('[data-share]'), start: element.querySelector('[data-start]'), qr: element.querySelector('.qr') }
        this.ui.form.addEventListener('submit', (event) => { event.preventDefault(); this.enter() })

        for(const type of [ 'pointerdown', 'touchstart', 'wheel' ])
            element.addEventListener(type, (event) => { event.stopPropagation() }, { passive: true })
        for(const type of [ 'keydown', 'keyup' ])
            element.addEventListener(type, (event) => { event.stopPropagation(); if(event.code === 'Escape') this.hide(); else if(type === 'keydown' && this.step === 'intro' && [ 'Enter', 'Space' ].includes(event.code)) { event.preventDefault(); this.endIntro() } })
        element.addEventListener('click', (event) =>
        {
            if(event.target === element || event.target.closest('.close'))
                return this.hide()
            if(event.target.closest('.intro'))
                return this.endIntro()
            const { map, stage, who, invite, mode, ...rest } = event.target.closest('button')?.dataset ?? {}
            if(who)
                return this.choose(who === 'together')
            if(invite)
                return this.invite(invite)
            if('scan' in rest)
                return this.scan()
            if('share' in rest)
                return this.share()
            if('start' in rest)
                return this.go()
            if('night' in rest)
                this.choice.isNight = !this.choice.isNight
            else if('garage' in rest)
                return this.openGarage()
            else if(map)
            {
                this.choice.map = map
                this.choice.stage = this.getNext(map)
            }
            else if(stage)
                this.choice.stage = Number(stage)
            else if(mode)
            {
                this.choice.mode = mode
                if(!this.trail.isOpen(this.choice.map, this.choice.stage, mode))
                    this.choice.stage = this.getNext(this.choice.map)
            }
            else
                return
            this.game.audio.groups.get('click')?.play()
            this.fill()
        })
    }

    get trail()
    {
        return this.game.world.trail
    }

    // The first one without a star
    getNext(map)
    {
        const next = this.trail.records[map].stars.slice(0, 4).findIndex(stars => !stars)
        return next < 0 ? 4 : next
    }

    show(map)
    {
        this.choice = { ...this.trail.records.choice }
        const { party } = this.game
        this.isTogether = !!party?.isOn
        this.hasCar = false
        this.call = null
        this.watch()
        if(map && map !== this.choice.map)
            Object.assign(this.choice, { map, stage: this.getNext(map) })
        if(!this.trail.isOpen(this.choice.map, this.choice.stage, this.choice.mode))
            this.choice.stage = this.getNext(this.choice.map)
        this.element.classList.add('is-open')
        this.game.isPanelOpen = true
        this.startIntro()
    }

    // Five seconds of the trail that was chosen, before the first question. A tap goes on
    startIntro()
    {
        const { map } = this.choice, { title, text, image, stages } = MAPS[map], intro = this.element.querySelector('.intro'), video = intro.querySelector('video')
        this.step = 'intro'
        this.fill()
        intro.querySelector('img').src = image
        intro.querySelector('strong').textContent = title
        intro.querySelector('span').textContent = text
        intro.querySelector('ol').innerHTML = stages.map(({ name }, i) => `<li style="--n:${i}">${name}</li>`).join('')
        // From the beginning, also the second time
        intro.classList.remove('is-playing', 'is-moving')
        void intro.offsetWidth
        intro.classList.add('is-playing')
        const src = `/world/ui/map/intro-${map}.mp4?cb=1`
        if(video.dataset.src !== src)
        {
            video.dataset.src = src
            video.src = src
        }
        video.currentTime = 0
        video.onplaying = () => { intro.classList.add('is-moving') }
        video.play().catch(() => {})
        clearTimeout(this.introTimer)
        this.introTimer = setTimeout(() => { this.endIntro() }, 5200)
    }

    endIntro()
    {
        clearTimeout(this.introTimer)
        this.element.querySelector('.intro video').pause()
        if(this.step !== 'intro')
            return
        this.step = 'who'
        this.fill()
    }

    // Alone, or in a room
    async choose(isTogether)
    {
        this.game.audio.groups.get('click')?.play()
        this.isTogether = isTogether
        this.game.turnPhone.play()
        if(!isTogether)
            return this.openGarage()
        this.step = 'lobby'
        const { Party } = await import('../Party/Party.js')
        Party.get()
        this.game.friends.look()
        this.watch()
        this.ui.form.elements.name.value = this.game.party.name || getName()
        this.fill()
    }

    // The others press go: along at once with the chosen car, or to the garage first
    watch()
    {
        const { party, friends } = this.game
        if(!party || this.isWatching)
            return
        this.isWatching = true
        party.onTrail = (join, end, refuse) =>
        {
            const { studio } = this.game, inGarage = studio.mode === 'offroad'
            if(!this.isTogether || !inGarage && !this.element.classList.contains('is-open'))
                return false
            if(!this.hasCar || inGarage)
                this.follow(join, end, refuse)
            else
            {
                this.hide()
                this.keep()
                join()
            }
            return true
        }
        const refresh = () => { if(this.step === 'lobby' && this.element.classList.contains('is-open')) this.fillLobby() }
        friends.events.on('change', refresh)
        setInterval(refresh, 1000)
    }

    // The garage with a clock. "end" is when the others leave
    follow(join, end, refuse)
    {
        clearInterval(this.clock)
        const call = this.call = { join, end, refuse }
        this.game.studio.mode === 'offroad' || this.openGarage()
        // The garage is closed to somebody in the middle of another game
        if(this.game.studio.mode !== 'offroad')
            return this.leave(true)
        const tick = () =>
        {
            if(this.call !== call)
                return clearInterval(this.clock)
            const left = Math.ceil((end - performance.now()) / 1000)
            this.garage.querySelector('.go').textContent = `Drive  ${Math.max(0, left)}`
            left <= 0 && this.leave(true)
        }
        this.clock = setInterval(tick, 250)
        tick()
    }

    // Out of the garage: to the friends, or not
    leave(isIn)
    {
        const { call, game: { studio } } = this
        this.call = null
        clearInterval(this.clock)
        this.hide()
        studio.mode === 'offroad' && studio.close()
        if(!isIn)
            return call.refuse()
        this.keep()
        call.join()
    }

    async enter()
    {
        const { party } = this.game, { name, room } = this.ui.form.elements
        party.ui.name.value = name.value
        this.element.classList.add('is-busy')
        await party.join(room.value ? { room: room.value } : { isPrivate: true })
        this.element.classList.remove('is-busy')
        this.ui.error.textContent = party.isOn ? '' : party.ui.error.textContent
        this.fill()
    }

    // The camera reads the code on the phone of a friend
    async scan()
    {
        const { scanRoom } = await import('../Party/Scan.js'), room = await scanRoom()
        if(!room)
            return
        this.ui.form.elements.room.value = room
        this.ui.form.elements.name.value ||= getName()
        await this.enter()
    }

    async invite(id)
    {
        const { friends } = this.game
        ;(this.invited ??= new Map()).set(id, performance.now())
        this.fillLobby()
        try { await friends.call(id, 'trail') }
        catch(error)
        {
            this.invited.delete(id)
            this.ui.error.textContent = error.message
        }
        this.fillLobby()
    }

    async share()
    {
        await this.game.party.share()
        this.ui.share.textContent = 'Link copied'
        setTimeout(() => { this.ui.share.textContent = 'Share the link' }, 1600)
    }

    // Who is in the room, and which friends could come
    fillLobby()
    {
        const { party, friends } = this.game, { ui } = this
        this.element.classList.toggle('is-in-room', party.isOn)
        if(!party.isOn)
            return ui.people.replaceChildren()
        const { room } = party.link.me
        if(this.drawn !== room)
        {
            this.drawn = room
            ui.number.textContent = room
            party.drawCode(room, ui.qr)
        }
        const row = (name, text, id = null) =>
        {
            const item = document.createElement('li'), strong = document.createElement('strong'), span = document.createElement('span')
            strong.textContent = name
            span.textContent = text
            item.append(strong, span)
            if(id)
            {
                const button = document.createElement('button'), isAsked = performance.now() - (this.invited?.get(id) ?? - Infinity) < 20000
                button.dataset.invite = id
                button.textContent = isAsked ? 'Asked' : 'Invite'
                button.disabled = isAsked
                item.append(button)
            }
            return item
        }
        const { link } = party, peers = [ ...link.peers.values() ], here = new Set(peers.map(({ id }) => id))
        const list = [ [ 'You', 'Ready' ], ...peers.map(({ id, name, isOpen }) => [ name, isOpen ? 'Ready' : link.isSlow(id) ? 'Ready, slow line' : 'Connecting' ]), ...party.getMissing().map(([ name ]) => [ name, 'Disconnected, can come back' ]), ...friends.list.filter(({ player }) => !here.has(player)).map(({ n, isOnline, id }) => [ n, isOnline ? 'Online' : 'Away', id ]) ]
        const key = JSON.stringify([ list, [ ...this.invited ?? [] ].map(([ id, time ]) => [ id, performance.now() - time < 20000 ]) ])
        if(key !== this.lobbyKey)
        {
            this.lobbyKey = key
            ui.people.replaceChildren(...list.map(item => row(...item)))
        }
    }

    hide()
    {
        this.step === 'intro' && this.endIntro()
        this.element.classList.remove('is-open')
        this.game.isPanelOpen = false
        document.activeElement?.blur()
    }

    fill()
    {
        const { ui, choice, trail } = this
        // Points are for one driver
        if(this.isTogether && choice.mode === 'skill')
            choice.mode = 'race'
        const { map, stage, mode } = choice, isRace = mode === 'race'
        this.element.dataset.step = this.step
        if(this.step === 'lobby')
            this.fillLobby()
        const friends = this.isTogether && this.game.party?.isOn ? this.game.party.link.peers.size : 0
        ui.start.textContent = friends ? `Start with ${friends} ${friends === 1 ? 'friend' : 'friends'}` : 'Start'
        ui.night.setAttribute('aria-pressed', !!choice.isNight)
        const { stages } = MAPS[map], { stars, times, skill } = trail.records[map]
        for(const button of ui.modes)
        {
            button.setAttribute('aria-pressed', button.dataset.mode === mode)
            button.disabled = this.isTogether && button.dataset.mode === 'skill'
        }
        for(const button of ui.maps)
            button.setAttribute('aria-pressed', button.dataset.map === map)
        const list = [ ...stages, { name: 'Whole trail', from: 0, to: stages.at(- 1).to } ]
        ui.stages.innerHTML = list.map(({ name, from, to }, i) => `<button data-stage="${i}" aria-pressed="${i === stage}" ${trail.isOpen(map, i, mode) ? '' : 'disabled'}><b>${i === 4 ? '★' : i + 1}</b><span>${name}<small>${i === 4 ? '' : `${Math.round((to - from) / 10) * 10} m`}${isRace && times[i] ? `${i === 4 ? '' : ' · '}${getTime(times[i])}` : i === 4 ? `${(to / 1000).toFixed(2)} km` : ''}</small></span>${!trail.isOpen(map, i, mode) ? '<em>Locked</em>' : isRace ? STAR(stars[i]) : mode === 'skill' ? `<em>${skill[i] ? `${skill[i]}%` : 'New'}</em>` : '<em>Start</em>'}</button>`).join('')
        const part = list[stage], minutes = Math.max(1, Math.round((part.to - part.from) / MAPS[map].pace / 60 * 1.35)), grounds = MAPS[map].grounds[stage] ?? [ ...new Set(MAPS[map].grounds.flat()) ].slice(0, 4)
        ui.route.textContent = `${grounds.join(' · ')} · about ${minutes} min`
        ui.note.textContent = this.isLate ? 'Finish the other race first.' : mode === 'explore' ? 'From here to the end of the trail. Recover to the last checkpoint as often as you like.' : mode === 'skill' ? 'Each hard part: no damage, no wheelspin, one go. After 2 tows from the last checkpoint.' : `${stage === 4 ? '3 tows' : '1 tow'}, then again from the last checkpoint. Third star below ${getTime(trail.getPar(map, stage)).replace(/\.\d$/, '')}.`
        this.isLate = false
    }

    // The car, on the stand of the garage
    openGarage()
    {
        const { studio } = this.game
        this.hide()
        if(!this.garage)
        {
            const element = this.garage = document.createElement('div')
            element.className = 'ride-garage'
            element.innerHTML = /* html */`
                <button class="back">${ARROW}<span>Back</span></button>
                <div class="ride"><button class="step" data-step="-1" aria-label="Before">${ARROW}</button><div><strong role="status"></strong><span class="dots" aria-hidden="true">${RIDES.map(() => '<i></i>').join('')}</span></div><button class="step" data-step="1" aria-label="Next">${ARROW}</button></div>
                <div class="paints" role="group" aria-label="Colour">${PAINTS.map((colour, i) => `<button data-paint="${i}" style="--paint:${colour}" aria-label="Colour ${i + 1}"></button>`).join('')}</div>
                <div class="stats">${STATS.map(name => `<span>${name}<i></i></span>`).join('')}<em class="facts"></em></div>
                <button class="go"></button>
                <p role="status"></p>`
            studio.element.append(element)
            element.addEventListener('click', (event) =>
            {
                const button = event.target.closest('button'), { choice } = this
                if(!button)
                    return
                const { step, paint } = button.dataset
                if(step)
                    return this.change(Number(step))
                if(paint)
                    (this.paints ??= {})[choice.car] = choice.paint = Number(paint)
                else
                {
                    if(this.call)
                        return this.leave(button.classList.contains('go'))
                    studio.close()
                    this.hasCar = button.classList.contains('go')
                    return this.back(button.classList.contains('go') ? 'map' : this.isTogether ? 'lobby' : 'who')
                }
                this.game.audio.groups.get('click')?.play()
                this.fillGarage()
            })
        }
        studio.onSwipe = (step) => { this.change(step) }
        this.garage.querySelector('.go').textContent = 'Map'
        // Chosen before the room opens, so that only this one is loaded
        studio.showroom.wantedCar = [ this.ride, this.choice.paint ]
        studio.open('offroad')
        // Not possible now, in a race for example
        if(studio.mode !== 'offroad')
            return this.call || this.back('map')
        this.fillGarage()
    }

    change(step)
    {
        const { choice } = this
        const ride = RIDES[(RIDES.indexOf(this.ride) + step + RIDES.length) % RIDES.length]
        // Each one keeps the colour it was given
        choice.car = ride
        choice.paint = this.paints?.[ride] ?? CARS[ride].paint
        this.game.audio.groups.get('click')?.play()
        this.fillGarage(step)
    }

    get ride()
    {
        return this.choice.car
    }

    fillGarage(step = 0)
    {
        const { garage, ride, choice } = this, car = CARS[ride]
        garage.querySelector('strong').textContent = car.title
        garage.querySelector('p[role]').textContent = car.feature
        garage.querySelector('.facts').textContent = `Approach ${car.approach}° · Clearance ${car.clearance} cm · Tank ${car.tank} l`
        for(const button of garage.querySelectorAll('[data-paint]'))
            button.setAttribute('aria-pressed', Number(button.dataset.paint) === choice.paint)
        garage.querySelectorAll('.stats i').forEach((bar, i) => { bar.style.setProperty('--amount', car.stats[i]) })
        garage.querySelectorAll('.dots i').forEach((dot, i) => { dot.classList.toggle('is-on', RIDES[i] === ride) })
        const { showroom } = this.game.studio, shown = [ ride, choice.paint ]
        step ? showroom.change(step, ...shown) : showroom.showCar(...shown)
    }

    // From the garage to the maps or to the first questions, with the same choice
    back(step = 'map')
    {
        this.step = step
        this.fill()
        this.element.classList.add('is-open')
        this.game.isPanelOpen = true
    }

    keep()
    {
        const { car, paint, isNight } = this.choice
        Object.assign(this.trail.records.choice, { car, paint, isNight: !!isNight })
    }

    go()
    {
        const { party } = this.game
        this.game.turnPhone.play()
        this.hide()
        this.keep()
        const isOn = party && this.isTogether ? party.startTrail(this.choice) : this.trail.start(this.choice)
        if(!isOn)
        {
            this.isLate = true
            this.back()
        }
    }
}
