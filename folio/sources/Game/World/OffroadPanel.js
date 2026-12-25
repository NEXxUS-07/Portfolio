import { Game } from '../Game.js'
import { CARS, MAPS } from '../../data/offroad.js'
import { getTime } from './Trail.js'
import { PAINTS } from './Cars.js'

const STAR = (count) => `<em aria-label="${count} of 3 stars">${'★'.repeat(count)}${'☆'.repeat(3 - count)}</em>`
const ARROW = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 4l-8 8 8 8"/></svg>'
const RIDES = [ ...Object.keys(CARS), 'bike' ]
const STATS = [ 'Power', 'Speed', 'Climbing', 'Strength', 'Fuel' ]
const BIKE = { title: 'NEXXUS29', feature: 'A real dirt bike: agile and fast, with two wheels to balance', stats: [ 0.72, 1, 0.6, 0.35, 0.6 ] }

/**
 * Where an off-road race begins: which trail, which part of it, and the truck or the bike. Friends in the room are asked to come
 */
export class OffroadPanel
{
    static show(map = null)
    {
        (OffroadPanel.instance ??= new OffroadPanel()).show(map)
    }

    constructor()
    {
        this.game = Game.getInstance()
        const element = this.element = document.createElement('div')
        element.className = 'wall-panel offroad-panel'
        element.innerHTML = /* html */`
            <div class="sheet" role="dialog" aria-label="Off-road">
                <button class="close" aria-label="Close"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg></button>
                <div class="maps">${Object.entries(MAPS).map(([ name, { title, text, image } ]) => `<button data-map="${name}"><img src="${image}" alt="" loading="lazy" decoding="async"><strong>${title}</strong><span>${text}</span></button>`).join('')}</div>
                <div class="choice">
                    <div class="stages"></div>
                    <p class="note" role="status"></p>
                    <button class="go">Go</button>
                </div>
            </div>`
        this.game.domElement.append(element)
        this.ui = { maps: [ ...element.querySelectorAll('[data-map]') ], stages: element.querySelector('.stages'), note: element.querySelector('.note'), go: element.querySelector('.go') }

        for(const type of [ 'pointerdown', 'touchstart', 'wheel' ])
            element.addEventListener(type, (event) => { event.stopPropagation() }, { passive: true })
        for(const type of [ 'keydown', 'keyup' ])
            element.addEventListener(type, (event) => { event.stopPropagation(); if(event.code === 'Escape') this.hide() })
        element.addEventListener('click', (event) =>
        {
            if(event.target === element || event.target.closest('.close'))
                return this.hide()
            const { map, stage } = event.target.closest('button')?.dataset ?? {}
            if(map)
            {
                this.choice.map = map
                this.choice.stage = this.getNext(map)
            }
            else if(stage)
                this.choice.stage = Number(stage)
            else if(event.target.closest('.go'))
                return this.openGarage()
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
        if(map && map !== this.choice.map)
            Object.assign(this.choice, { map, stage: this.getNext(map) })
        if(!this.trail.isOpen(this.choice.map, this.choice.stage))
            this.choice.stage = this.getNext(this.choice.map)
        this.fill()
        this.element.classList.add('is-open')
        this.game.isPanelOpen = true
    }

    hide()
    {
        this.element.classList.remove('is-open')
        this.game.isPanelOpen = false
        document.activeElement?.blur()
    }

    fill()
    {
        const { ui, choice, trail } = this
        const { map, stage } = choice
        const { stages } = MAPS[map], { stars, times } = trail.records[map]
        for(const button of ui.maps)
            button.setAttribute('aria-pressed', button.dataset.map === map)
        const list = [ ...stages, { name: 'Whole trail', from: 0, to: stages.at(- 1).to } ]
        ui.stages.innerHTML = list.map(({ name, from, to }, i) => `<button data-stage="${i}" aria-pressed="${i === stage}" ${trail.isOpen(map, i) ? '' : 'disabled'}><b>${i === 4 ? '★' : i + 1}</b><span>${name}<small>${i === 4 ? '' : `${Math.round((to - from) / 10) * 10} m`}${times[i] ? `${i === 4 ? '' : ' · '}${getTime(times[i])}` : i === 4 ? `${(to / 1000).toFixed(2)} km` : ''}</small></span>${trail.isOpen(map, i) ? STAR(stars[i]) : '<em>Locked</em>'}</button>`).join('')
        ui.note.textContent = this.isLate ? 'Finish the other race first.' : `${stage === 4 ? '3 tows' : '1 tow'}, third star below ${getTime(trail.getPar(map, stage)).replace(/\.\d$/, '')}.`
        this.isLate = false
        ui.go.textContent = 'Garage'
    }

    // The car or the bike, on the stand of the garage
    openGarage()
    {
        const { studio, party } = this.game
        this.hide()
        if(!this.garage)
        {
            const element = this.garage = document.createElement('div')
            element.className = 'ride-garage'
            element.innerHTML = /* html */`
                <button class="back">${ARROW}<span>Trails</span></button>
                <div class="ride"><button class="step" data-step="-1" aria-label="Before">${ARROW}</button><div><strong role="status"></strong><span class="dots" aria-hidden="true">${RIDES.map(() => '<i></i>').join('')}</span></div><button class="step" data-step="1" aria-label="Next">${ARROW}</button></div>
                <div class="paints" role="group" aria-label="Colour">${PAINTS.map((colour, i) => `<button data-paint="${i}" style="--paint:${colour}" aria-label="Colour ${i + 1}"></button>`).join('')}</div>
                <div class="stats">${STATS.map(name => `<span>${name}<i></i></span>`).join('')}</div>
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
                    studio.close()
                    return button.classList.contains('go') ? this.go() : this.show()
                }
                this.game.audio.groups.get('click')?.play()
                this.fillGarage()
            })
        }
        studio.onSwipe = (step) => { this.change(step) }
        const friends = party ? [ ...party.link.peers.values() ].filter(peer => peer.isOpen).length : 0
        this.garage.querySelector('.go').textContent = friends ? `Go with ${friends} ${friends === 1 ? 'friend' : 'friends'}` : 'Go'
        // Chosen before the room opens, so that only this one is loaded
        studio.showroom.wantedCar = [ this.ride === 'bike' ? null : this.ride, this.choice.paint ]
        studio.open('offroad')
        // Not possible now, in a race for example
        if(studio.mode !== 'offroad')
            return this.go()
        this.fillGarage()
    }

    change(step)
    {
        const { choice } = this
        const ride = RIDES[(RIDES.indexOf(this.ride) + step + RIDES.length) % RIDES.length]
        choice.vehicle = ride === 'bike' ? 'bike' : 'truck'
        if(ride !== 'bike')
        {
            // Each one keeps the colour it was given
            choice.car = ride
            choice.paint = this.paints?.[ride] ?? CARS[ride].paint
        }
        this.game.audio.groups.get('click')?.play()
        this.fillGarage(step)
    }

    get ride()
    {
        return this.choice.vehicle === 'bike' ? 'bike' : this.choice.car
    }

    fillGarage(step = 0)
    {
        const { garage, ride, choice } = this, isBike = ride === 'bike', car = isBike ? BIKE : CARS[ride]
        garage.querySelector('strong').textContent = car.title
        garage.querySelector('p').textContent = car.feature
        garage.querySelector('.paints').classList.toggle('is-off', isBike)
        for(const button of garage.querySelectorAll('[data-paint]'))
            button.setAttribute('aria-pressed', Number(button.dataset.paint) === choice.paint)
        garage.querySelectorAll('.stats i').forEach((bar, i) => { bar.style.setProperty('--amount', car.stats[i]) })
        garage.querySelectorAll('.dots i').forEach((dot, i) => { dot.classList.toggle('is-on', RIDES[i] === ride) })
        const { showroom } = this.game.studio, shown = [ isBike ? null : ride, choice.paint ]
        step ? showroom.change(step, ...shown) : showroom.showCar(...shown)
    }

    go()
    {
        const { party } = this.game
        this.hide()
        Object.assign(this.trail.records.choice, { car: this.choice.car, paint: this.choice.paint })
        const isOn = party ? party.startTrail(this.choice) : this.trail.start(this.choice)
        if(!isOn)
        {
            this.isLate = true
            this.show()
        }
    }
}
