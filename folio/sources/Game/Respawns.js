import * as THREE from 'three/webgpu'
import { Game } from './Game.js'
import { respawns } from '../data/biomes.js'

export class Respawns
{
    constructor(defaultName = 'landing')
    {
        this.game = Game.getInstance()
        this.defaultName = defaultName

        this.setItems()
        this.setPlace()
    }

    // Back from the portfolio page: the ride goes on where it was left
    setPlace()
    {
        try
        {
            const isReturning = sessionStorage.getItem('ride-return')
            sessionStorage.removeItem('ride-return')
            const place = JSON.parse(localStorage.getItem('ride-place'))
            if(isReturning && place && Date.now() - place.at < 6 * 3600 * 1000 && [ place.x, place.y, place.z, place.rotation ].every(Number.isFinite))
            {
                this.items.set('place', { name: 'place', position: new THREE.Vector3(place.x, place.y, place.z), rotation: place.rotation })
                this.defaultName = 'place'
                this.isReturning = true
            }
        }
        catch(error) {}

        addEventListener('pageshow', (event) => { if(event.persisted) sessionStorage.removeItem('ride-return') })
        addEventListener('pagehide', () => { this.savePlace() })
        document.addEventListener('visibilitychange', () => { if(document.hidden) this.savePlace() })
    }

    savePlace()
    {
        const { reveal, player, physicalVehicle, terrain, worlds, world } = this.game
        if(!(reveal?.step >= 2))
            return
        const { forward } = physicalVehicle
        let place = { x: player.position.x, z: player.position.z, rotation: Math.atan2(- forward.z, forward.x) }
        // In a world of its own: in front of its door
        if(worlds?.current)
            place = worlds.isAway ? worlds.back ?? this.items.get('landing').position : { x: 318, z: - 40, rotation: 0.3 }
        const ground = terrain.getHeight(place.x, place.z)
        const isHigh = !worlds?.current && player.position.y - ground > 2
        // High up, or in the water: the closest starting point
        if(isHigh || ground < - 0.4 || this.game.plane?.isActive)
        {
            let best = Infinity
            for(const item of this.items.values())
            {
                const distance = Math.hypot(item.position.x - place.x, item.position.z - place.z)
                if(item.name !== 'place' && distance < best)
                {
                    best = distance
                    this.closest = item
                }
            }
            const { position, rotation } = this.closest
            place = { x: position.x, y: position.y, z: position.z, rotation }
        }
        else
            place = { y: ground + 1.6, rotation: 0, ...place }
        try { localStorage.setItem('ride-place', JSON.stringify({ ...place, at: Date.now() })) } catch(error) {}
    }

    setItems()
    {
        this.items = new Map()

        for(const child of this.game.resources.respawnsReferencesModel.scene.children)
        {
            child.rotation.reorder('YXZ')

            let name = child.name.replace(/^respawn(.+)$/i, '$1')

            name = name.charAt(0).toLowerCase() + name.slice(1)

            const item = {
                name: name,
                position: new THREE.Vector3(
                    child.position.x,
                    4,
                    child.position.z
                ),
                rotation: child.rotation.y
            }

            this.items.set(name, item)
        }

        // Desert
        for(const [ name, x, z, rotation ] of respawns)
            this.items.set(name, { name, position: new THREE.Vector3(x, 5.5, z), rotation })
        // Where the road goes into the jungle
        this.items.set('amazon', { name: 'amazon', position: new THREE.Vector3(322, 4, - 42), rotation: 0.45 })
        // The first metres of the Safari
        this.items.set('safari', { name: 'safari', position: new THREE.Vector3(536, 7.4, - 166.5), rotation: 0.67 })
        // And of Red Rock
        this.items.set('redrock', { name: 'redrock', position: new THREE.Vector3(794.6, 9.2, 73.2), rotation: 0.06 })
    }

    getByName(name)
    {
        return this.items.get(name)
    }

    getDefault()
    {
        return this.items.get(this.defaultName)
    }

    getClosest(position)
    {
        if(this.game.worlds?.current)
            return this.game.worlds.getRespawn()

        let closestItem = null
        let closestDistance = Infinity

        this.items.forEach((item) =>
        {
            const distance = Math.hypot(item.position.x - position.x, item.position.z - position.z)

            if(distance < closestDistance)
            {
                closestDistance = distance
                closestItem = item
            }
        })

        return closestItem
    }
}