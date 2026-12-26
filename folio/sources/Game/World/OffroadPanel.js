import { Game } from '../Game.js'
import { CARS, MAPS, MODES } from '../../data/offroad.js'
import { COURSES, getRules, isExtreme } from '../../data/extreme.js'
import { getTime } from './Trail.js'
import { loadLightCar, loadStudioCar, PAINTS } from './Cars.js'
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
    // "isTogether" is said already in the panel of all games: then nobody is asked again
    static show(map = null, isTogether = null)
    {
        const panel = OffroadPanel.instance ??= new OffroadPanel()
        panel.show(map)
        panel.wants = isTogether
    }

    // Asked by a friend: only the car is left to choose, the trail is theirs
    static join(...call)
    {
        const panel = OffroadPanel.instance ??= new OffroadPanel()
        panel.choice = { ...panel.trail.records.choice }
        panel.isTogether = true
        panel.follow(...call)
    }

    // Invited by somebody in the room: the trail is known, so it goes straight to the car, and along as soon as they start
    static wait(map)
    {
        const panel = OffroadPanel.instance ??= new OffroadPanel()
        panel.hide()
        panel.choice = { ...panel.trail.records.choice }
        panel.isTogether = panel.isWaiting = true
        panel.hasCar = false
        panel.call = null
        panel.seen = 0
        panel.setMap(map)
        panel.watch()
        panel.step = 'lobby'
        panel.game.turnPhone.play()
        panel.openGarage()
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
                    <div class="room"><canvas class="qr" role="img" aria-label="Code of this room, for the camera of a friend"></canvas><div class="code"><small>Room</small><strong></strong></div><button data-share>Share the link</button><button data-other>Other room</button></div>
                    <div class="where" role="group" aria-label="Where to">${Object.entries(MAPS).map(([ name, { title } ]) => `<button data-map="${name}">${title}</button>`).join('')}</div>
                    <p class="plan" role="status"></p>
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
                    <div class="row"><button class="night" data-night aria-pressed="false">${icon('<path d="M20 14.500A8.500 8.500 0 0 1 9.500 4a8.500 8.500 0 1 0 10.500 10.500z"/>')}<span>Night</span></button><button class="night" data-practice aria-pressed="false">${icon('<path d="M4 12a8 8 0 1 0 2.500-5.800M4 4v4.500h4.500"/>')}<span>Practice</span></button><button class="car" data-garage>${ARROW}<span>Garage</span></button><button class="go" data-start>Start</button></div>
                </div>
            </div>`
        this.game.domElement.append(element)
        this.ui = { maps: [ ...element.querySelectorAll('[data-map]') ], modes: [ ...element.querySelectorAll('[data-mode]') ], stages: element.querySelector('.stages'), note: element.querySelector('.note'), route: element.querySelector('.route'), night: element.querySelector('[data-night]'), practice: element.querySelector('[data-practice]'), form: element.querySelector('.enter'), number: element.querySelector('.code strong'), people: element.querySelector('.people'), error: element.querySelector('.error'), share: element.querySelector('[data-share]'), start: element.querySelector('[data-start]'), qr: element.querySelector('.qr'), plan: element.querySelector('.plan') }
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
            const { map, stage, who, invite, along, mode, ...rest } = event.target.closest('button')?.dataset ?? {}
            if(who)
                return this.choose(who === 'together')
            if(invite)
                return this.invite(invite)
            if(along)
                return OffroadPanel.wait(this.game.party.riders.get(along)?.plan?.map ?? this.choice.map)
            if('other' in rest)
                return this.leaveRoom()
            if('scan' in rest)
                return this.scan()
            if('share' in rest)
                return this.share()
            if('start' in rest)
                return this.go()
            if('night' in rest)
                this.choice.isNight = !this.choice.isNight
            else if('practice' in rest)
                this.choice.isPractice = !this.choice.isPractice
            else if('garage' in rest)
                return this.openGarage()
            else if(map)
            {
                if(this.isWaiting)
                    return
                this.setMap(map)
                this.trail.prepare(this.choice.map, this.choice.car)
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

    setMap(map)
    {
        if(MAPS[map] && map !== this.choice.map)
            Object.assign(this.choice, { map, stage: this.getNext(map), mode: this.choice.mode === 'extreme' && !isExtreme(map) ? 'race' : this.choice.mode })
    }

    show(map)
    {
        this.isWaiting = false
        this.wants = null
        this.choice = { ...this.trail.records.choice }
        const { party } = this.game
        this.isTogether = !!party?.isOn
        this.hasCar = false
        this.call = null
        this.watch()
        this.setMap(map)
        if(!this.trail.isOpen(this.choice.map, this.choice.stage, this.choice.mode))
            this.choice.stage = this.getNext(this.choice.map)
        this.element.classList.add('is-open')
        this.game.isPanelOpen = this.game.worlds.isCovered = true
        this.startIntro()
        // The room and its car are there before the garage opens
        const { showroom } = this.game.studio
        showroom.wantedCar = [ this.ride, this.choice.paint ]
        showroom.isReady ? loadStudioCar(this.ride).catch(() => {}) : showroom.preload().catch(() => {}).then(() => { this.element.classList.contains('is-open') && this.trail.prepare(this.choice.map, this.choice.car) })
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
        this.trail.prepare(this.choice.map, this.choice.car)
        if(this.wants !== null)
            this.choose(this.wants)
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
        const { party } = this.game
        this.ui.form.elements.name.value = party.name || getName()
        this.fill()
        // Known already: straight into a room, so that friends can be asked at once
        if(party.name && !party.isOn)
            await this.enter()
    }

    // To write another number, or to scan
    leaveRoom()
    {
        this.game.party.leave()
        this.ui.form.elements.room.value = ''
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
            const isOpen = this.element.classList.contains('is-open'), inGarage = this.game.studio.mode === 'offroad' && !isOpen
            if(!this.isTogether || !inGarage && !isOpen)
                return false
            if(!this.hasCar || inGarage)
                this.follow(join, end, refuse)
            else
            {
                this.keep()
                join()
                this.hide()
            }
            return true
        }
        const refresh = () =>
        {
            this.tellPlan()
            this.catchUp()
            if(this.step === 'lobby' && this.element.classList.contains('is-open'))
                this.fillLobby()
        }
        party.onPlan = refresh
        party.isAlong = () => this.isOpen && this.isTogether && this.step !== 'who' && this.step !== 'intro'
        friends.events.on('change', refresh)
        setInterval(refresh, 1000)
    }

    get isOpen()
    {
        return this.element.classList.contains('is-open') || this.game.studio.mode === 'offroad'
    }

    // Who is in the room knows at once where this goes, long before anybody starts
    tellPlan()
    {
        const { party } = this.game
        if(!party?.isOn)
            return this.told = null
        const { map, stage } = this.choice, isOn = this.isOpen && this.isTogether && this.step !== 'intro' && this.step !== 'who' && !this.trail.run
        const plan = isOn ? { e: 'trail-plan', m: map, s: stage, h: this.isWaiting ? 0 : 1, k: this.hasCar ? 1 : 0 } : { e: 'trail-plan' }
        const key = JSON.stringify([ plan, isOn && [ ...party.link.peers.values() ].filter(({ isOpen }) => isOpen).map(({ id }) => id) ])
        if(key === this.told || !isOn && !this.told)
            return
        this.told = isOn ? key : null
        party.link.peers.size && party.link.say(plan)
    }

    // The one who picks the trail, for those who wait
    getHost()
    {
        return [ ...this.game.party.riders.values() ].find(({ plan }) => plan?.isHost)
    }

    // The others changed their mind, or drive already
    catchUp()
    {
        const { party } = this.game
        if(!this.isWaiting || !this.isOpen || this.trail.run || !party?.isOn)
            return
        const { plan } = this.getHost() ?? {}
        if(plan && (plan.map !== this.choice.map || plan.stage !== this.choice.stage))
        {
            this.choice.map = plan.map
            this.choice.stage = plan.stage
            // First the garage they stand in, then the land behind it
            const { map } = plan
            this.game.studio.showroom.preload().catch(() => {}).then(() => { this.choice.map === map && !this.trail.run && this.trail.prepare(map, this.choice.car) })
        }
        const rider = this.hasCar && !this.call && [ ...party.riders.values() ].find(({ status }) => status?.drive?.map === this.choice.map)
        this.seen = rider ? (this.seen ?? 0) + 1 : 0
        if(this.seen < 4)
            return
        this.keep()
        party.enterDrive(rider.id)
        this.hide()
    }

    // The garage with a clock. "end" is when the others leave
    follow(join, end, refuse)
    {
        clearInterval(this.clock)
        const call = this.call = { join, end, refuse }
        this.game.studio.mode === 'offroad' && !this.element.classList.contains('is-open') || this.openGarage()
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
        if(!isIn)
        {
            this.hide()
            return call.refuse()
        }
        this.keep()
        call.join()
        this.hide()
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
        try { await friends.call(id, `trail-${this.choice.map}`) }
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
        this.element.querySelector('.lobby [data-garage]').textContent = this.hasCar ? 'Change the car' : 'Choose the car'
        const host = this.isWaiting ? this.getHost() : null, { map, stage } = this.choice
        const where = `${MAPS[map].title} · ${MAPS[map].stages[stage]?.name ?? 'Whole trail'}`
        ui.plan.textContent = !this.isWaiting ? 'Friends see at once where you go, and come straight here.' : host ? `${where}. ${this.hasCar ? `Waiting for ${host.name} to start` : `${host.name} picks the trail`}` : 'Waiting for your friend…'
        const row = (name, text, id = null, along = null) =>
        {
            const item = document.createElement('li'), strong = document.createElement('strong'), span = document.createElement('span')
            strong.textContent = name
            span.textContent = text
            item.append(strong, span)
            if(along)
            {
                const button = document.createElement('button')
                button.dataset.along = along
                button.textContent = 'Go along'
                item.append(button)
            }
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
        const getState = ({ id, isOpen }) =>
        {
            const { plan } = party.riders.get(id) ?? {}
            return !isOpen && !link.isSlow(id) ? 'Connecting' : plan?.isHost && !this.isWaiting ? `Picks ${MAPS[plan.map].title}` : plan?.isReady ? 'Ready' : plan ? 'Choosing the car' : 'In the room'
        }
        const list = [ [ 'You', this.hasCar ? 'Ready' : 'Choose your car' ], ...peers.map((peer) => [ peer.name, getState(peer), null, !this.isWaiting && party.riders.get(peer.id)?.plan?.isHost ? peer.id : null ]), ...party.getMissing().map(([ name ]) => [ name, 'Disconnected, can come back' ]), ...friends.list.filter(({ player }) => !here.has(player)).map(({ n, isOnline, id }) => [ n, isOnline ? 'Online' : 'Away', id ]) ]
        const key = JSON.stringify([ list, [ ...this.invited ?? [] ].map(([ id, time ]) => [ id, performance.now() - time < 20000 ]) ])
        if(key !== this.lobbyKey)
        {
            this.lobbyKey = key
            ui.people.replaceChildren(...list.map(item => row(...item)))
        }
    }

    // "isGarage" goes on to the garage, which stays as it is behind the maps
    hide(isGarage = false)
    {
        const wasOpen = this.element.classList.contains('is-open')
        if(this.step === 'intro')
        {
            clearTimeout(this.introTimer)
            this.element.querySelector('.intro video').pause()
        }
        this.element.classList.remove('is-open')
        if(wasOpen)
            this.game.isPanelOpen = this.game.worlds.isCovered = false
        !isGarage && this.game.studio.mode === 'offroad' && this.game.studio.close()
        !isGarage && this.game.party && this.isWatching && setTimeout(() => { this.tellPlan() }, 0)
        document.activeElement?.blur()
    }

    fill()
    {
        const { ui, choice, trail } = this
        // Points are for one driver
        if(this.isTogether && choice.mode === 'skill')
            choice.mode = 'race'
        if(choice.mode === 'extreme')
            isExtreme(choice.map) ? choice.stage = 4 : choice.mode = 'race'
        const { map, stage, mode } = choice, isHardest = mode === 'extreme', isRace = mode === 'race'
        this.element.style.setProperty('--place', `url(/world/ui/map/intro-${map}.webp)`)
        this.element.classList.toggle('is-waiting', !!this.isWaiting)
        this.isWatching && this.tellPlan()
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
            button.hidden = button.dataset.mode === 'extreme' && !isExtreme(map)
        }
        for(const button of ui.maps)
            button.setAttribute('aria-pressed', button.dataset.map === map)
        ui.practice.hidden = !isHardest
        ui.practice.setAttribute('aria-pressed', !!choice.isPractice)
        this.element.classList.toggle('is-extreme', isHardest)
        const list = [ ...stages, { name: 'Whole trail', from: 0, to: stages.at(- 1).to } ]
        ui.stages.innerHTML = list.map(({ name, from, to }, i) => `<button data-stage="${i}" aria-pressed="${i === stage}" ${trail.isOpen(map, i, mode) ? '' : 'disabled'}><b>${i === 4 ? '★' : i + 1}</b><span>${name}<small>${i === 4 ? '' : `${Math.round((to - from) / 10) * 10} m`}${isRace && times[i] ? `${i === 4 ? '' : ' · '}${getTime(times[i])}` : i === 4 ? `${(to / 1000).toFixed(2)} km` : ''}</small></span>${!trail.isOpen(map, i, mode) ? '<em>Locked</em>' : isRace ? STAR(stars[i]) : mode === 'skill' ? `<em>${skill[i] ? `${skill[i]}%` : 'New'}</em>` : '<em>Start</em>'}</button>`).filter((_, i) => !isHardest || i === 4).join('')
        const part = list[stage], minutes = Math.max(1, Math.round((part.to - part.from) / MAPS[map].pace / 60 * 1.35)), grounds = MAPS[map].grounds[stage] ?? [ ...new Set(MAPS[map].grounds.flat()) ].slice(0, 4)
        ui.route.textContent = isHardest ? `${COURSES[map].name}: ${COURSES[map].words} · ${trail.extreme.getRecord(map)}` : `${grounds.join(' · ')} · about ${minutes} min`
        ui.note.textContent = this.isLate ? 'Finish the other race first.' : isHardest ? getRules(map, choice.isPractice) : mode === 'explore' ? 'From here to the end of the trail. Recover to the last checkpoint as often as you like.' : mode === 'skill' ? 'Each hard part: no damage, no wheelspin, one go. After 2 tows from the last checkpoint.' : `${stage === 4 ? '3 tows' : '1 tow'}, then again from the last checkpoint. Third star below ${getTime(trail.getPar(map, stage)).replace(/\.\d$/, '')}.`
        this.isLate = false
    }

    // The car, on the stand of the garage
    openGarage()
    {
        const { studio } = this.game
        this.hide(true)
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
                    this.hasCar = button.classList.contains('go')
                    this.hasCar && this.trail.prepare(this.choice.map, this.choice.car)
                    return this.back(this.isTogether && (this.isWaiting || !this.hasCar) ? 'lobby' : this.hasCar ? 'map' : 'who')
                }
                this.game.audio.groups.get('click')?.play()
                this.fillGarage()
            })
        }
        studio.onSwipe = (step) => { this.change(step) }
        this.garage.querySelector('.go').textContent = this.isWaiting ? 'Ready' : 'Map'
        // Chosen before the room opens, so that only this one is loaded
        studio.showroom.wantedCar = [ this.ride, this.choice.paint ]
        studio.mode !== 'offroad' && studio.open('offroad')
        // The other three while this one is looked at: a swipe shows them at once
        Promise.all(RIDES.map(loadLightCar)).catch((error) => { console.warn('Garage:', error.message) })
        // Not possible now, in a race for example
        if(studio.mode !== 'offroad')
            return this.call || this.back(this.isWaiting ? 'lobby' : 'map')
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
        this.element.classList.add('is-open')
        this.fill()
        this.game.isPanelOpen = this.game.worlds.isCovered = true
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
        this.keep()
        // First the picture of the trail, then the panel goes: nothing is seen in between
        const isOn = party && this.isTogether ? party.startTrail(this.choice) : this.trail.start(this.choice)
        this.hide()
        if(!isOn)
        {
            this.isLate = true
            this.back()
        }
    }
}
