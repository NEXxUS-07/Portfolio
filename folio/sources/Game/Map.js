import { clamp } from 'three/src/math/MathUtils.js'
import { Game } from './Game.js'

export class Map
{
    static LOCATIONS = [
        { name: 'Achievements', respawnName: 'achievements', offset: { x: 0, y: -0.005 } },
        { name: 'Altar', respawnName: 'altar', offset: { x: 0, y: -0.025 } },
        { name: 'Behind<br /> the scene', respawnName: 'behindTheScene', offset: { x: 0.005, y: 0 } },
        { name: 'Bowling', respawnName: 'bowling', offset: { x: -0.04, y: 0.015 } },
        { name: 'Career', respawnName: 'career', offset: { x: 0, y: -0.03 } },
        { name: 'Circuit', respawnName: 'circuit', offset: { x: -0.04, y: -0.025 } },
        { name: 'Cookie', respawnName: 'cookie', offset: { x: -0.01, y: -0.005 } },
        { name: 'Lab', respawnName: 'lab', offset: { x: -0.015, y: 0 } },
        { name: 'Landing', respawnName: 'landing', offset: { x: 0.01, y: 0 } },
        { name: 'Projects', respawnName: 'projects', offset: { x: 0, y: -0.01 } },
        { name: 'Social', respawnName: 'social', offset: { x: -0.005, y: -0.02 } },
        { name: 'Desert', respawnName: 'desert', offset: { x: 0, y: 0 } },
        { name: 'Oasis', respawnName: 'oasis', offset: { x: 0, y: 0 } },
        { name: 'Neon City', respawnName: 'city', offset: { x: 0, y: 0 } },
        { name: 'Rooftops', respawnName: 'rooftops', offset: { x: 0, y: 0 } },
        { name: 'Airfield', respawnName: 'airfield', offset: { x: 0.03, y: 0 } },
        { name: 'Lighthouse', respawnName: 'lighthouse', offset: { x: 0, y: 0 } },
        { name: 'Project worlds', respawnName: 'worlds', offset: { x: 0.005, y: 0 } },
        { name: 'Bomb Drop', respawnName: 'timeMachine', offset: { x: 0, y: 0 } },
    ]

    constructor()
    {
        this.game = Game.getInstance()

        this.initiated = false
        this.modal = this.game.modals.items.get('map')
        this.element = this.modal.element.querySelector('.js-map-container')

        this.setTrigger()
        this.setInputs()

        this.modal.events.on('open', () =>
        {
            if(!this.initiated)
                this.init()

            this.texture.update()
        })
    }

    init()
    {
        this.initiated = true
        
        this.setLocations()
        this.setPlayer()
        this.setTexture()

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
            const respawn = this.game.respawns.getByName(item.respawnName)
            const mapPosition = this.worldToMap(respawn.position)

            // HTML
            const html = /* html */`
                <div class="pin"></div>
                <div class="name-container">
                    <div class="name">${item.name}</div>
                </div>
            `

            const element = document.createElement('div')
            element.classList.add('location')
            element.innerHTML = html
            element.style.left = `${(mapPosition.x + item.offset.x)* 100}%`
            element.style.top = `${(mapPosition.y + item.offset.y)* 100}%`
            element.style.zIndex = Math.round(mapPosition.y * 1000)
            
            this.element.append(element)

            element.addEventListener('click', () =>
            {
                this.game.player.respawn(item.respawnName, () =>
                {
                    this.game.view.focusPoint.isTracking = true
                })
                this.game.modals.close()
            })
        }
    }
    
    // Names and positions, for the mini map
    getPlaces()
    {
        return Map.LOCATIONS.map(item => ({ name: item.name.replace(/<br \/>/g, ''), position: this.game.respawns.getByName(item.respawnName).position }))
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
            const url = this.game.dayCycles.intervalEvents.get('night').inInterval ? 'ui/map/map-night.webp?cb=6' : 'ui/map/map-day.webp?cb=6'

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

        x = (x - this.game.terrain.center.x) / this.game.terrain.size
        y = (y - this.game.terrain.center.z) / this.game.terrain.size

        x += 0.5
        y += 0.5

        x = clamp(x, 0, 1)
        y = clamp(y, 0, 1)

        return { x, y }
    }

    update()
    {
        if(!this.modal.isOpen)
            return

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