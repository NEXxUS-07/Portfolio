import { Vector3 } from 'three/webgpu'
import { clamp } from 'three/src/math/MathUtils.js'
import { Game } from './Game.js'
import { Inputs } from './Inputs/Inputs.js'
import { Relief } from './Relief.js'

const STORAGE_KEY = 'ride-map'
// A helmet with its visor: this is how a friend looks on the map
export const HELMET = 'M3.500 14.500C3.500 8 7.500 4 13 4c5 0 8 3.300 8 7.500v.8h-7.600l-1.600 2.900 1 3.300 7.700.3v1.200c0 .6-.4 1-1 1H8.500c-3 0-5-2.500-5-6.500z'

// Drawn on the pins and in the list of the games
const ICONS = {
    flag: '<path d="M6 21V4h12l-3 4 3 4H6"/>', pin: '<circle cx="12" cy="12" r="9"/><path d="M9 8v.1M14 7v.1M12.500 11.500v.1"/>',
    flame: '<path d="M12 3c1 4 5 5.500 5 10.500a5 5 0 0 1-10 0c0-2 1-3.500 2-4.500 0 2 1 3 2 3 1-3-1-5 1-9z"/>',
    bomb: '<circle cx="10" cy="14" r="7"/><path d="M15 9l2.500-2.500M19 2.500v2M22 5.500h-2"/>', portal: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/>',
    train: '<rect x="5" y="3" width="14" height="14" rx="3"/><path d="M5 10.500h14M8.500 14v.1M15.500 14v.1M8 17l-2.500 4M16 17l2.500 4"/>',
    road: '<path d="M8 21 10.500 3M16 21 13.500 3M12 19v-3M12 12.500v-2.500M12 7V5.500"/>',
    pen: '<path d="M4 20l1-5L16 4l4 4L9 19l-5 1M13.500 6.500l4 4"/>',
    calendar: '<path d="M4 6h16v14H4zM4 10.500h16M8.500 3.500v4M15.500 3.500v4M9 15.500l2 2 4-4"/>',
    jungle: '<path d="M12 21c0-5 .5-8 2-11M14 10c-4-4-8-3-11 0 3-1 6-1 8 1M14 10c-1-4 1-6 6-7-1 3-2 5-4 6 3-1 5 1 5 5-2-2-4-3-7-4"/>',
    safari: '<path d="M12 21c.5-4 .5-6 0-9M12 14l-5-4M12 13l5-3M3 9c1-4 5-5 9-5s8 1 9 5c-3 1-5 .5-6 0-2 1-4 1-6 0-1 .5-3 1-6 0M7 21h10"/>',
    redrock: '<path d="M2 20h20M4 20V11c0-5 3.500-8 8-8s8 3 8 8v9M9 20v-7c0-2 1-3.500 3-3.500s3 1.500 3 3.500v7"/>',
    globe: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5.500"/><path d="M12 12v.1"/>',
    peak: '<path d="M2 20 9.500 6l4 7 2.500-4L22 20zM9.500 6v-4l4 1.500-4 1.500"/>', sea: '<path d="M3 8c3-3 6 3 9 0s6 3 9 0M3 13c3-3 6 3 9 0s6 3 9 0M3 18c3-3 6 3 9 0s6 3 9 0"/>', crown: '<path d="M3 8l4.500 4L12 5l4.500 7L21 8l-2 11H5z"/>'
}
const getIcon = (name) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`

export class Map
{
    static LOCATIONS = [
        { name: 'Achievements', respawnName: 'achievements', offset: { x: 0, y: -0.005 } },
        { name: 'Altar', respawnName: 'altar', offset: { x: 0, y: -0.025 } },
        { name: 'Behind<br /> the scene', respawnName: 'behindTheScene', offset: { x: 0.005, y: 0 } },
        { name: 'Bowling', icon: 'pin', respawnName: 'bowling', offset: { x: -0.04, y: 0.015 } },
        { name: 'Career', respawnName: 'career', offset: { x: 0, y: -0.03 } },
        { name: 'Circuit', icon: 'flag', respawnName: 'circuit', offset: { x: -0.04, y: -0.025 } },
        { name: 'Cookie', respawnName: 'cookie', offset: { x: -0.01, y: -0.005 } },
        { name: 'Lab', respawnName: 'lab', offset: { x: -0.015, y: 0 } },
        { name: 'Landing', respawnName: 'landing', offset: { x: 0.01, y: 0 } },
        { name: 'Projects', respawnName: 'projects', offset: { x: 0, y: -0.01 } },
        { name: 'Social', respawnName: 'social', offset: { x: -0.005, y: -0.02 } },
        { name: 'Canyon race and bombs', icon: 'flame', respawnName: 'desert', offset: { x: 0.05, y: -0.015 } },
        { name: 'Oasis', respawnName: 'oasis', offset: { x: 0, y: 0 } },
        { name: 'NEXX Peak', icon: 'peak', game: 'trail', map: 'peak', respawnName: 'peak', isNew: true, offset: { x: 0.13, y: -0.17 } },
        { name: 'Base camp', respawnName: 'peak', offset: { x: 0, y: 0 } },
        { name: 'Amazon', icon: 'jungle', game: 'trail', map: 'amazon', respawnName: 'amazon', isNew: true, offset: { x: 0.03, y: 0.24 } },
        { name: 'Safari', icon: 'safari', game: 'trail', map: 'safari', respawnName: 'safari', isNew: true, isFar: true, offset: { x: 0, y: 0.02 } },
        { name: 'Red Rock', icon: 'redrock', game: 'trail', map: 'redrock', respawnName: 'redrock', isNew: true, isFar: true, offset: { x: 0, y: 0.02 } },
        { name: 'Airfield', respawnName: 'airfield', offset: { x: 0.03, y: 0 } },
        { name: 'Lighthouse', respawnName: 'lighthouse', offset: { x: 0, y: 0 } },
        { name: 'Project worlds', icon: 'portal', respawnName: 'worlds', offset: { x: -0.005, y: 0.02 } },
        // Their doors are close together: the pins stand further apart
        { name: 'Endless Canyon', icon: 'road', game: 'canyon', isNew: true, offset: { x: 0.12, y: 0.0 } },
        { name: 'Motocross', icon: 'flag', game: 'moto', isNew: true, offset: { x: 0.065, y: 0.055 } },
        { name: 'Under the sea', icon: 'sea', game: 'sea', isNew: true, offset: { x: - 0.075, y: 0.13 } },
        { name: 'Visitor Wall', icon: 'pen', isWriting: true, respawnName: 'wall', offset: { x: 0, y: 0 } },
        { name: 'Train heist', icon: 'train', respawnName: 'train', offset: { x: 0, y: 0 } },
        { name: 'Bomb drop', icon: 'bomb', respawnName: 'timeMachine', offset: { x: 0, y: 0 } },
    ]

    constructor()
    {
        this.game = Game.getInstance()

        this.initiated = false
        this.modal = this.game.modals.items.get('map')
        this.element = this.modal.element.querySelector('.js-map-container')
        this.sheet = this.element.querySelector('.js-map-sheet')
        this.near = { scale: 1, x: 0, y: 0 }

        this.setTrigger()
        this.setInputs()

        this.modal.events.on('open', () =>
        {
            if(!this.initiated)
                this.init()

            this.texture.update()
            // Out there the rider is only on the whole map
            const { x, z } = this.game.player.position
            this.setView(this.game.terrain.getRadius(x, z) > 402)
            this.setMode(this.is3D)
        })
        this.modal.events.on('close', () => { this.relief?.close() })
    }

    init()
    {
        this.initiated = true
        
        this.setLocations()
        this.setPlayer()
        this.setTexture()
        this.setFingers()
        this.relief = new Relief(this)
        this.is3D = true
        try { this.is3D = localStorage.getItem(STORAGE_KEY) !== 'flat' } catch {}
        addEventListener('resize', () => { this.modal.isOpen && this.place() })

        this.game.ticker.events.on('tick', () =>
        {
            this.update()
        }, 14)
    }

    setLocations()
    {
        this.locations = { items: Map.LOCATIONS }

        for(const item of this.locations.items)
        {
            // HTML
            const html = /* html */`
                <div class="pin">${item.icon ? getIcon(item.icon) : ''}</div>
                <div class="name-container">
                    <div class="name">${item.name}</div>
                </div>
            `

            const element = document.createElement('div')
            element.classList.add('location')
            element.classList.toggle('is-game', !!item.icon)
            element.classList.toggle('is-new', !!item.isNew)
            element.classList.toggle('is-writing', !!item.isWriting)
            element.innerHTML = html
            element.classList.toggle('is-far', !!item.isFar)
            item.element = element
            this.sheet.append(element)

            // With a finger: the first tap shows the name, the second one goes there. Some names are always shown
            element.addEventListener('click', () =>
            {
                if(this.game.inputs.mode === Inputs.MODE_TOUCH && this.selected !== element && !element.classList.contains('is-named'))
                    return this.select(element)
                this.go(item)
            })
        }
        this.setGames()
        this.setView(false)
    }

    // As a model of the land around the rider, or flat
    setMode(is3D)
    {
        this.is3D = is3D
        this.element.classList.toggle('is-3d', is3D)
        this.mode.textContent = is3D ? '2D' : '3D'
        this.mode.setAttribute('aria-label', is3D ? 'Flat map' : 'Map in 3D')
        if(is3D)
        {
            this.near = { scale: 1, x: 0, y: 0 }
            this.place()
            this.relief.open().then((isFine) => { isFine || this.setMode(false) })
            return this.setZoomName()
        }
        this.relief.close()
        for(const { element } of this.locations.items)
            element.style.visibility = ''
        this.setView(this.isWhole)
    }

    setZoomName()
    {
        const isWide = this.is3D && this.relief ? this.relief.isWide : this.isWhole
        this.zoom.innerHTML = `${getIcon('globe')}<span>${isWide ? this.is3D ? 'Where I am' : 'Island' : 'Whole map'}</span>`
    }

    // Pins, friends and the rider stand on the model
    placeOnRelief(isMoved)
    {
        const { relief, player, game } = this, isWide = relief.isWide
        if(isWide !== this.element.classList.contains('is-whole'))
            this.element.classList.toggle('is-whole', isWide), this.setZoomName()
        const put = (element, x, z, up) =>
        {
            const at = relief.project(x, z, up)
            element.style.visibility = at.isSeen ? '' : 'hidden'
            element.style.left = `${(at.x * 100).toFixed(2)}%`
            element.style.top = `${(at.y * 100).toFixed(2)}%`
            return at
        }
        const pins = []
        for(const item of this.locations.items)
        {
            const { x, z } = item.place ??= this.getPosition(item), at = put(item.element, x, z, 0)
            item.element.style.zIndex = Math.round(clamp(at.y, 0, 1) * 1000)
            if(isWide && item.isNew && at.isSeen)
                pins.push({ ...at, element: item.element })
        }
        isWide && this.spread(pins)
        const { x, z } = game.player.position, turn = game.physicalVehicle.yRotation, at = put(player.element, x, z, 0), ahead = relief.project(x + Math.cos(turn) * 8, z - Math.sin(turn) * 8)
        player.element.style.transform = `rotate(${Math.atan2(ahead.y - at.y, ahead.x - at.x)}rad)`
        for(const [ id, { element } ] of this.friends ?? [])
        {
            const rider = game.party?.riders.get(id)
            if(!rider || element.hidden)
                continue
            const at = put(element, rider.position.x, rider.position.z, 0), { x: fx, z: fz } = (this.forward ??= new Vector3()).set(1, 0, 0).applyQuaternion(rider.quaternion), ahead = relief.project(rider.position.x + fx * 8, rider.position.z + fz * 8)
            element.style.setProperty('--turn', `${Math.atan2(ahead.y - at.y, ahead.x - at.x)}rad`)
        }
        if(isMoved)
            this.waiting ??= requestAnimationFrame(() => { this.waiting = null; this.setNames() })
    }

    // From far away the games of the island are on one spot: they make room for each other
    spread(pins)
    {
        const { clientWidth: width, clientHeight: height } = this.relief.canvas, room = (pins[0]?.element.firstElementChild.offsetWidth || 20) * 1.75
        for(let turn = 0; turn < 24; turn++)
            for(let i = 0; i < pins.length; i++)
                for(let j = i + 1; j < pins.length; j++)
                {
                    const a = pins[i], b = pins[j], dx = (b.x - a.x) * width || 0.5, dy = (b.y - a.y) * height || 0.5, away = Math.hypot(dx, dy)
                    if(away >= room)
                        continue
                    const push = (room - away) / 2 / away
                    a.x -= dx * push / width
                    a.y -= dy * push / height
                    b.x += dx * push / width
                    b.y += dy * push / height
                }
        for(const { element, x, y } of pins)
        {
            element.style.left = `${(x * 100).toFixed(2)}%`
            element.style.top = `${(y * 100).toFixed(2)}%`
        }
    }

    // The island with the jungle, or all of the map: "extent" metres from edge to edge
    setView(isWhole)
    {
        const { whole } = this.game.terrain
        this.isWhole = isWhole
        this.extent = isWhole ? whole.size : whole.near
        this.element.classList.toggle('is-whole', isWhole)
        for(const { element, offset, ...item } of this.locations.items)
        {
            const { x, y } = this.worldToMap(this.getPosition(item)), k = whole.near / this.extent
            element.style.left = `${(x + offset.x * k) * 100}%`
            element.style.top = `${(y + offset.y * k) * 100}%`
            element.style.zIndex = Math.round(y * 1000)
        }
        for(const friend of this.friends?.values() ?? [])
            friend.key = ''
        if(this.player)
            this.player.roundedPosition.x = NaN
        if(!this.zoom)
        {
            this.zoom = document.createElement('button')
            this.zoom.className = 'zoom'
            this.zoom.addEventListener('click', () => { this.is3D ? this.relief.setWide(!this.relief.isWide) : this.setView(!this.isWhole) })
            this.element.append(this.zoom)
            const steps = document.createElement('div')
            steps.className = 'steps'
            for(const [ sign, name, by ] of [ [ '+', 'Closer', 1.6 ], [ '−', 'Further away', 1 / 1.6 ] ])
            {
                const button = document.createElement('button')
                button.textContent = sign
                button.setAttribute('aria-label', name)
                button.addEventListener('click', () => { this.zoomBy(by) })
                steps.append(button)
            }
            this.mode = document.createElement('button')
            this.mode.addEventListener('click', () =>
            {
                try { localStorage.setItem(STORAGE_KEY, this.is3D ? 'flat' : '3d') } catch {}
                this.setMode(!this.is3D)
            })
            steps.prepend(this.mode)
            this.element.append(steps)
        }
        this.setZoomName()
        this.near = { scale: 1, x: 0, y: 0 }
        this.place()
    }

    /**
     * Closer with two fingers, the wheel or the buttons, and moved with one. Only the sheet grows: pins and names keep their size
     */
    place()
    {
        const { near, sheet } = this, least = 1 - near.scale
        near.x = clamp(near.x, least, 0)
        near.y = clamp(near.y, least, 0)
        Object.assign(sheet.style, { left: `${near.x * 100}%`, top: `${near.y * 100}%`, width: `${near.scale * 100}%`, height: `${near.scale * 100}%` })
        this.element.classList.toggle('is-near', near.scale > 1.02)
        this.waiting ??= requestAnimationFrame(() => { this.waiting = null; this.setNames() })
    }

    // "x" and "y" stay where they are, in parts of the window
    zoomBy(by, x = 0.5, y = 0.5)
    {
        if(this.is3D)
            return this.relief.zoomBy(by)
        const { near } = this, scale = clamp(near.scale * by, 1, 6), k = scale / near.scale
        // Further than all of the island: the whole map
        if(near.scale * by < 0.86 && !this.isWhole)
            return this.setView(true)
        near.x = x - (x - near.x) * k
        near.y = y - (y - near.y) * k
        near.scale = scale
        this.place()
    }

    setFingers()
    {
        const { element } = this, fingers = new window.Map()
        let isMoved = false, start = null
        const getPlace = (event) => { const { left, top, width, height } = element.getBoundingClientRect(); return { x: (event.clientX - left) / width, y: (event.clientY - top) / height, width } }
        const getPair = () => { const [ a, b ] = [ ...fingers.values() ]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, away: Math.hypot(a.x - b.x, a.y - b.y) || 0.001 } }
        element.addEventListener('pointerdown', (event) =>
        {
            if(event.target.closest('.zoom, .steps') || event.button > 0)
                return
            if(!fingers.size)
                isMoved = false
            fingers.set(event.pointerId, getPlace(event))
            start = getPlace(event)
        })
        const move = (event) =>
        {
            if(!fingers.has(event.pointerId))
                return
            const now = getPlace(event), before = fingers.get(event.pointerId)
            if(fingers.size === 1)
            {
                if(!isMoved && Math.hypot(now.x - start.x, now.y - start.y) * now.width < 7)
                    return
                isMoved = true
                if(this.is3D)
                {
                    this.relief.rotate(now.x - before.x, now.y - before.y)
                    return fingers.set(event.pointerId, now)
                }
                this.near.x += now.x - before.x
                this.near.y += now.y - before.y
                fingers.set(event.pointerId, now)
                return this.place()
            }
            const from = getPair()
            fingers.set(event.pointerId, now)
            const to = getPair()
            isMoved = true
            if(this.is3D)
                return this.relief.zoomBy(to.away / from.away)
            this.near.x += to.x - from.x
            this.near.y += to.y - from.y
            this.zoomBy(to.away / from.away, to.x, to.y)
            // The whole map came: these fingers did their work
            this.near.scale === 1 && this.isWhole && to.away < from.away && from.away - to.away > 0.05 && fingers.clear()
        }
        addEventListener('pointermove', move)
        for(const type of [ 'pointerup', 'pointercancel' ])
            addEventListener(type, (event) => { fingers.delete(event.pointerId) })
        // A finger that moved the map doesn't travel
        element.addEventListener('click', (event) =>
        {
            if(!isMoved || event.target.closest('.zoom, .steps'))
                return
            event.stopPropagation()
            event.preventDefault()
        }, true)
        element.addEventListener('dblclick', (event) => { if(!event.target.closest('button, .location')) { const { x, y } = getPlace(event); this.zoomBy(this.near.scale > 3 ? 1 / this.near.scale : 2, x, y) } })
        element.addEventListener('wheel', (event) =>
        {
            event.preventDefault()
            event.stopPropagation()
            const { x, y } = getPlace(event)
            this.zoomBy(Math.exp(- clamp(event.deltaY * (event.deltaMode ? 20 : 1), - 120, 120) * 0.0035), x, y)
        }, { passive: false })
        for(const type of [ 'touchstart', 'touchmove' ])
            element.addEventListener(type, (event) => { event.stopPropagation() }, { passive: true })
    }

    // The names that are always there look for room: below the pin, above, on its right or left. From close by all of them have one
    setNames()
    {
        const { near, element } = this, { clientWidth: width, clientHeight: height } = element, all = near.scale > 1.9
        if(!width)
            return
        const taken = [], shown = []
        for(const item of this.locations.items)
        {
            const { element: pin } = item
            if(!pin.offsetWidth)
                continue
            const x = (near.x + parseFloat(pin.style.left) / 100 * near.scale) * width, y = (near.y + parseFloat(pin.style.top) / 100 * near.scale) * height, half = item.icon ? pin.firstElementChild.offsetWidth * 0.62 : 9
            if(x < - 20 || y < - 20 || x > width + 20 || y > height + 20)
                continue
            taken.push([ x - half, y - half, x + half, y + half, pin ])
            shown.push({ item, pin, x, y, half })
        }
        for(const button of element.querySelectorAll('.zoom, .steps'))
            taken.push([ button.offsetLeft, button.offsetTop, button.offsetLeft + button.offsetWidth, button.offsetTop + button.offsetHeight, null ])
        shown.sort((a, b) => (b.item.isNew || b.item.isWriting ? 2 : b.item.icon ? 1 : 0) - (a.item.isNew || a.item.isWriting ? 2 : a.item.icon ? 1 : 0))
        for(const { item, pin, x, y, half } of shown)
        {
            const isNamed = all || item.isNew || item.isWriting
            pin.classList.toggle('is-named', !!isNamed)
            if(!isNamed)
                continue
            const name = pin.querySelector('.name'), w = name.offsetWidth, h = name.offsetHeight, gap = 3
            const spots = { below: [ x - w / 2, y + half + gap ], above: [ x - w / 2, y - half - gap - h ], right: [ x + half + gap, y - h / 2 ], left: [ x - half - gap - w, y - h / 2 ] }
            const isFree = ([ a, b ]) => a > 2 && b > 2 && a + w < width - 2 && b + h < height - 2 && !taken.some(([ l, t, r, d, owner ]) => owner !== pin && a < r + 1 && a + w > l - 1 && b < d + 1 && b + h > t - 1)
            const side = Object.keys(spots).find(name => isFree(spots[name]))
            pin.dataset.side = side ?? 'none'
            if(side)
                taken.push([ spots[side][0], spots[side][1], spots[side][0] + w, spots[side][1] + h, pin ])
        }
    }

    select(element)
    {
        this.selected?.classList.remove('is-selected')
        this.selected = element
        element.classList.add('is-selected')
    }

    // In front of a place, or the door of a small world
    getPosition({ respawnName, game })
    {
        return respawnName ? this.game.respawns.getByName(respawnName).position : this.game.worlds.items[game]
    }

    async go(item)
    {
        if(item.game)
        {
            this.game.modals.close()
            // Alone or together, then the garage, then the map
            if(item.game === 'trail')
                return (await import('./World/OffroadPanel.js')).OffroadPanel.show(item.map)
            // Those that are ridden alone, and the ones with others
            return [ 'sea', 'canyon' ].includes(item.game) ? this.game.worlds.enter(item.game) : (await import('./Party/Party.js')).Party.play(item.game, item.map)
        }
        this.game.player.respawn(item.respawnName, () =>
        {
            this.game.view.focusPoint.isTracking = true
        })
        this.game.modals.close()
    }

    // All the games beside the map
    setGames()
    {
        const list = this.modal.element.querySelector('.js-map-games')
        const add = (name, icon, action) =>
        {
            const button = document.createElement('button')
            button.innerHTML = `${getIcon(icon)}<span>${name}</span>`
            button.addEventListener('click', action)
            list.append(button)
            return button
        }
        const { items } = this.locations
        add('Daily challenge', 'calendar', () => { this.game.daily.open() })
        for(const item of items.filter(item => item.isNew))
            add(item.name, item.icon, () => { this.go(item) })
        for(const item of items.filter(item => item.isWriting))
            add('Sign the wall', item.icon, () => { this.go(item) }).classList.add('is-writing')
        for(const item of [ { name: 'Crown Chase', icon: 'crown', game: 'crown' }, ...items.filter(item => item.icon && !item.isNew && !item.isWriting) ])
            add(item.name, item.icon, () => { this.go(item) })
    }
    
    // Names and positions, for the mini map
    getPlaces()
    {
        return Map.LOCATIONS.map(item => ({ name: item.name.replace(/<br \/>/g, ''), isGame: !!item.icon, isWriting: !!item.isWriting, position: this.getPosition(item) }))
    }

    setPlayer()
    {
        this.player = {}
        this.player.element = this.element.querySelector('.js-player')
        this.player.roundedPosition = { x: 0, y: 0 }
    }
    
    setTexture()
    {
        this.texture = {}
        this.texture.element = this.element.querySelector('.js-texture')
        this.texture.previousUrl = null

        this.texture.element.addEventListener('load', () =>
        {
            this.texture.element.classList.add('is-visible')
        })
        
        this.texture.update = () =>
        {
            const url = this.game.dayCycles.intervalEvents.get('night').inInterval ? 'ui/map/whole-night.webp?cb=2' : 'ui/map/whole-day.webp?cb=2'

            if(url !== this.texture.previousUrl)
            {
                this.texture.element.classList.remove('is-visible')
                this.texture.previousUrl = url
                this.texture.element.src = url
            }
        }
    }

    setTrigger()
    {
        const element = this.game.domElement.querySelector('.js-map-trigger')
        
        element.addEventListener('click', (event) =>
        {
            this.game.modals.open('map')
        })
        element.addEventListener('keydown', (event) =>
        {
            event.preventDefault()
        })
    }

    setInputs()
    {
        // Inputs keyboard
        this.game.inputs.addActions([
            { name: 'map', categories: [ 'modal', 'menu', 'wandering' ], keys: [ 'Keyboard.m', 'Keyboard.KeyM' ] },
        ])
        this.game.inputs.events.on('map', (action) =>
        {
            if(action.active)
            {
                if(!this.modal.isOpen)
                    this.game.modals.open('map')
                else
                    this.game.modals.close()
            }
        })
    }

    worldToMap(coordinates)
    {
        let x = coordinates.x
        let y = typeof coordinates.z !== 'undefined' ? coordinates.z : coordinates.y

        x = (x - this.game.terrain.center.x) / this.extent
        y = (y - this.game.terrain.center.z) / this.extent

        x += 0.5
        y += 0.5

        x = clamp(x, 0, 1)
        y = clamp(y, 0, 1)

        return { x, y }
    }

    // Everybody of the room, with the name. A tap on one goes along in the ghost view
    updateFriends()
    {
        const { party } = this.game, friends = this.friends ??= new window.Map()
        for(const rider of party?.riders.values() ?? [])
        {
            const isShown = rider.isKnown && !party.getWorld(rider)
            let friend = friends.get(rider.id)
            if(!friend)
            {
                if(!isShown)
                    continue
                const element = document.createElement('button')
                element.className = 'friend'
                element.setAttribute('aria-label', `Watch ${rider.name}`)
                element.innerHTML = `<i></i><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${HELMET}"/></svg><span></span>`
                element.style.setProperty('--tint', rider.tint)
                element.lastChild.textContent = rider.name
                element.addEventListener('click', () => { this.game.modals.close(); party.watch.start(rider.id) })
                this.sheet.append(element)
                friends.set(rider.id, friend = { element, key: '' })
            }
            friend.element.hidden = !isShown
            if(!isShown)
                continue
            const { x, y } = this.worldToMap(rider.position), { x: fx, z: fz } = (this.forward ??= new Vector3()).set(1, 0, 0).applyQuaternion(rider.quaternion), turn = Math.round(Math.atan2(fz, fx) * 20) / 20
            const key = `${(x * 100).toFixed(1)} ${(y * 100).toFixed(1)} ${turn}`
            if(key === friend.key)
                continue
            friend.key = key
            if(this.is3D)
                continue
            friend.element.style.left = `${x * 100}%`
            friend.element.style.top = `${y * 100}%`
            friend.element.style.setProperty('--turn', `${turn}rad`)
        }
    }

    removeFriend(id)
    {
        this.friends?.get(id)?.element.remove()
        this.friends?.delete(id)
    }

    update()
    {
        if(!this.modal.isOpen)
            return
        this.updateFriends()
        if(this.is3D)
        {
            const isMoved = this.relief.update(this.game.ticker.delta)
            isMoved !== null && this.placeOnRelief(isMoved)
            return
        }

        const playerRoundedX = Math.round(this.game.player.position.x)
        const playerRoundedY = Math.round(this.game.player.position.z)

        if(playerRoundedX !== this.player.roundedPosition.x || playerRoundedY !== this.player.roundedPosition.y)
        {
            this.player.roundedPosition.x = playerRoundedX
            this.player.roundedPosition.y = playerRoundedY

            const playerCoordinates = this.worldToMap(this.player.roundedPosition)
            const x = Math.round(playerCoordinates.x * 1000) / 10
            const y = Math.round(playerCoordinates.y * 1000) / 10

            this.player.element.style.left = `${x}%`
            this.player.element.style.top = `${y}%`
            this.player.element.style.transform = `rotate(${-this.game.physicalVehicle.yRotation}rad)`
        }
    }
}