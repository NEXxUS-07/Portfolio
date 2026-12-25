import { Game } from './Game.js'
import { Missions } from './Missions.js'
import choices from '../data/garage.js'
import parts from '../data/upgrades.js'
import { MOST } from './Upgrades.js'

const STORAGE_KEY = 'ride-garage'
const TITLES = { bike: 'Bike', rider: 'Rider', fire: 'Boost fire' }

/**
 * Colours of the bike, the rider and the fire. The panel is shown by Studio.js, next to the turning bike.
 */
export class Garage
{
    constructor()
    {
        this.game = Game.getInstance()
        this.chosen = { bike: null, rider: 'factory', fire: 'orange' }      // Without a bike colour, the achievements decide
        try { Object.assign(this.chosen, JSON.parse(localStorage.getItem(STORAGE_KEY))) } catch(error) {}
        for(const kind in choices)
            if(this.chosen[kind] && (!choices[kind].some(item => item[0] === this.chosen[kind]) || !this.game.missions.isUnlocked(kind, this.chosen[kind])))
                this.chosen[kind] = { bike: null, rider: 'factory', fire: 'orange' }[kind]

        this.element = this.game.domElement.querySelector('.js-garage')
        this.note = this.element.querySelector('.js-garage-note')
        this.setButtons()
        this.setTabs()
        this.setParts()

        const alone = this.element.querySelector('.js-garage-alone')
        alone.addEventListener('click', () =>
        {
            const { rider } = this.game.studio.showroom
            if(!rider)
                return
            rider.group.visible = !rider.group.visible
            alone.textContent = rider.group.visible ? 'Only the bike' : 'With rider'
            alone.setAttribute('aria-pressed', !rider.group.visible)
        })

        // Rewards picked in the achievements replace the colour of the garage
        this.game.achievements.events.on('rewardActiveChange', () =>
        {
            if(this.isChoosing)
                return
            this.chosen.bike = null
            this.save()
            this.update()
        })
        for(const kind in choices)
            this.apply(kind)
        this.update()
    }

    save()
    {
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.chosen)) } catch(error) {}
    }

    getCurrent(kind)
    {
        return this.chosen[kind] ?? this.game.achievements.rewards.current.name
    }

    getLock(kind, [ name, , , from ])
    {
        if(from === 'mission' && !this.game.missions.isUnlocked(kind, name))
            return `Finish mission ${Missions.getNumber(kind, name)}`
        const reward = this.game.achievements.rewards.items.get(name)
        if(from === 'reward' && reward?.locked)
            return `Get ${reward.threshold} achievements`
        return null
    }

    setButtons()
    {
        this.buttons = []
        const rows = this.element.querySelector('.js-garage-rows')
        for(const kind in choices)
        {
            const row = document.createElement('div')
            row.className = 'row'
            row.innerHTML = /* html */`<div class="kind">${TITLES[kind]}</div><div class="colours" role="group" aria-label="${TITLES[kind]}"></div>`
            for(const choice of choices[kind])
            {
                const button = document.createElement('button')
                button.className = 'colour'
                button.style.setProperty('--colour', choice[2])
                button.addEventListener('click', () => { this.choose(kind, choice) })
                row.lastElementChild.append(button)
                this.buttons.push({ kind, choice, button })
            }
            rows.append(row)
        }
    }

    // Upgrades first, colours second
    setTabs()
    {
        this.tabs = [ ...this.element.querySelectorAll('.js-garage-tab') ]
        this.pages = { upgrades: this.element.querySelector('.js-garage-parts'), colours: this.element.querySelector('.js-garage-rows') }
        for(const tab of this.tabs)
            tab.addEventListener('click', () => { this.showTab(tab.dataset.tab) })
        this.showTab('upgrades')
    }

    showTab(name)
    {
        for(const tab of this.tabs)
            tab.setAttribute('aria-selected', tab.dataset.tab === name)
        for(const key in this.pages)
            this.pages[key].hidden = key !== name
        this.note.textContent = name === 'colours' ? 'Choose your colours' : 'Coins come from rides, games and missions. In games against others, everybody rides the same bike.'
    }

    setParts()
    {
        this.purse = this.element.querySelector('.js-garage-coins')
        this.parts = parts.map(({ name, title, text, icon }) =>
        {
            const element = document.createElement('div')
            element.className = 'part'
            element.innerHTML = /* html */`${icon}<div class="about"><strong>${title}</strong><span>${text}</span><div class="pips">${'<i></i>'.repeat(MOST)}</div></div><button></button>`
            const button = element.querySelector('button')
            button.addEventListener('click', () => { this.buy(name, title) })
            this.pages.upgrades.append(element)
            return { name, title, element, button, pips: [ ...element.querySelectorAll('i') ] }
        })
        this.showCoins()
    }

    buy(name, title)
    {
        const { upgrades, achievements, haptics } = this.game
        const price = upgrades.getPrice(name)
        if(price === null)
            return
        if(!upgrades.buy(name))
        {
            this.note.textContent = `${price - upgrades.coins} more coins for this one`
            return
        }
        achievements.sounds.paint.play()
        haptics?.play('boost')
        this.note.textContent = `${title}: level ${upgrades.levels[name]} of ${MOST}`
        this.showCoins()
        const { element } = this.parts.find(part => part.name === name)
        element.classList.remove('is-new')
        void element.offsetWidth
        element.classList.add('is-new')
    }

    showCoins()
    {
        const { upgrades } = this.game
        this.purse.textContent = upgrades.coins.toLocaleString('en')
        for(const { name, title, button, pips } of this.parts)
        {
            const price = upgrades.getPrice(name)
            pips.forEach((pip, index) => { pip.classList.toggle('is-on', index < upgrades.levels[name]) })
            button.textContent = price ?? 'Full'
            button.disabled = price === null
            button.classList.toggle('is-dear', price > upgrades.coins)
            button.setAttribute('aria-label', price === null ? `${title} is complete` : `${title}, next level for ${price} coins`)
        }
    }

    choose(kind, choice)
    {
        const lock = this.getLock(kind, choice)
        this.note.textContent = lock ? `${choice[1]}: ${lock.toLowerCase()} to unlock it` : choice[1]
        if(lock)
            return
        const [ name ] = choice
        const { rewards, sounds } = this.game.achievements
        if(kind === 'bike' && rewards.items.has(name))
        {
            this.isChoosing = true
            rewards.set(name)
            this.isChoosing = false
            this.chosen.bike = null
        }
        else
            this.chosen[kind] = name
        this.apply(kind)
        sounds.paint.play()
        this.save()
        this.update()
    }

    apply(kind)
    {
        const name = this.getCurrent(kind)
        const colour = choices[kind].find(item => item[0] === name)?.[2]
        if(kind === 'fire')
            this.game.world.effects.setFire(name === 'orange' ? null : colour)
        else
            this.game.materials.bikePaint(name, colour, kind)
        if(kind === 'fire')
            this.game.world.visualVehicle.boostTrails.instance.setColour(name === 'orange' ? null : colour)
        // The stand glows in the colour of the fire
        this.showFire = () => { this.game.studio?.showroom.ring.value.set(this.getCurrent('fire') === 'orange' ? '#ff7a1c' : choices.fire.find(item => item[0] === this.getCurrent('fire'))[2]) }
        this.showFire()
    }

    update()
    {
        for(const { kind, choice, button } of this.buttons)
        {
            const lock = this.getLock(kind, choice)
            const isActive = this.getCurrent(kind) === choice[0]
            button.classList.toggle('is-locked', !!lock)
            button.classList.toggle('is-active', isActive)
            button.setAttribute('aria-pressed', isActive)
            button.setAttribute('aria-label', lock ? `${choice[1]}, locked. ${lock}` : choice[1])
            button.title = lock ? `${choice[1]}: ${lock}` : choice[1]
        }
    }
}
