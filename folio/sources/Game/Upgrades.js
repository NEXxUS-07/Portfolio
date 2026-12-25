import { Game } from './Game.js'
import { clamp } from './utilities/maths.js'
import parts from '../data/upgrades.js'

const STORAGE_KEY = 'ride-upgrades'
const PRICES = [ 60, 140, 260, 420 ]
export const MOST = PRICES.length

/**
 * Engine, tyres, nitro and suspension. Each level changes the forces of the bike, not only a number on the screen.
 * Coins come from everything on the island. In games against others and in the daily challenge, everybody rides the same bike.
 */
export class Upgrades
{
    constructor()
    {
        this.game = Game.getInstance()
        this.levels = Object.fromEntries(parts.map(({ name }) => [ name, 0 ]))
        let saved = null
        try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY)) } catch(error) {}
        for(const name in this.levels)
            this.levels[name] = clamp(Math.floor(Number(saved?.levels?.[name]) || 0), 0, MOST)
        // Whoever has been riding before gets what that was worth
        this.coins = saved ? Math.max(0, Math.floor(Number(saved.coins) || 0)) : (this.game.world.biomes?.coins.found.size ?? 0) * 5 + this.game.missions.index * 100

        const vehicle = this.game.physicalVehicle
        const { frictionSlip, sideFrictionStiffness, maxSuspensionForce, suspensionRelaxation, suspensionCompression } = vehicle.wheels.settings
        const { engineForceAmplitude, topSpeed, topSpeedBoost, grip, brakeAmplitude, balance } = vehicle
        this.stock = {
            vehicle: { engineForceAmplitude, topSpeed, topSpeedBoost, grip, brakeAmplitude, balance, thrust: 0 },
            wheels: { frictionSlip, sideFrictionStiffness, maxSuspensionForce, suspensionRelaxation, suspensionCompression },
            heights: { ...vehicle.suspensionsHeights },
            stiffness: { ...vehicle.suspensionsStiffness }
        }
        this.isHeld = false         // The championship sets the bike itself
        this.apply()
        this.game.ticker.events.on('tick', () =>
        {
            if(!this.isHeld && this.isFair !== this.wasFair)
                this.apply()
        }, 1)
    }

    // The same bike for everybody
    get isFair()
    {
        const { worlds, party, daily, world } = this.game
        return !!(party?.race || world.trail?.run?.isTogether || daily?.run || worlds?.current?.item?.name === 'crown')
    }

    // Everything as it left the factory, then what each part adds
    apply(isStock = this.isFair)
    {
        this.wasFair = this.isFair
        const { stock } = this
        const vehicle = this.game.physicalVehicle
        const part = (name) => isStock ? 0 : this.levels[name] / MOST
        const engine = part('engine'), tyres = part('tyres'), nitro = part('nitro'), suspension = part('suspension')

        Object.assign(vehicle, stock.vehicle)
        vehicle.engineForceAmplitude *= 1 + engine * 0.4
        vehicle.topSpeed *= 1 + engine * 0.7
        vehicle.balance *= 1 + engine * 1.2 + nitro * 0.6           // More power would only lift the front wheel
        vehicle.grip *= 1 + tyres * 0.6
        vehicle.brakeAmplitude *= 1 + tyres * 0.7
        vehicle.topSpeedBoost *= 1 + nitro * 0.12
        vehicle.thrust = nitro * 9                                  // Metres per second, every second

        Object.assign(vehicle.wheels.settings, stock.wheels)
        const { settings } = vehicle.wheels
        settings.frictionSlip *= 1 + tyres * 0.6
        settings.sideFrictionStiffness *= 1 + tyres * 0.4
        settings.maxSuspensionForce *= 1 + suspension * 0.9
        settings.suspensionRelaxation *= 1 + suspension * 0.9
        settings.suspensionCompression *= 1 + suspension * 0.3
        vehicle.wheels.updateSettings()
        vehicle.suspensionsHeights.high = stock.heights.high * (1 + suspension * 0.16)
        vehicle.suspensionsStiffness.low = stock.stiffness.low * (1 + suspension * 0.15)
        vehicle.suspensionsStiffness.high = stock.stiffness.high * (1 + suspension * 0.3)
    }

    getPrice(name)
    {
        return PRICES[this.levels[name]] ?? null
    }

    buy(name)
    {
        const price = this.getPrice(name)
        if(price === null || price > this.coins)
            return false
        this.coins -= price
        this.levels[name]++
        this.save()
        this.apply()
        return true
    }

    // isQuiet: the coins of the island have their own counter
    earn(amount, isQuiet = false)
    {
        amount = Math.round(amount)
        if(!(amount > 0))
            return
        const couldBuy = this.canBuy
        this.coins += amount
        this.save()
        this.game.garage?.showCoins()
        if(!isQuiet)
            this.game.world.biomes?.showCoins(`+${amount}`)
        if(!couldBuy && this.canBuy)
            this.game.notifications.show('<div class="top"><div class="title">Your bike can get better</div></div><div class="bottom"><div class="description">Enough coins for an upgrade in the garage</div><div class="open-icon"></div></div>', '', 4, () => { this.game.studio.open('garage') }, 'upgrades')
    }

    get canBuy()
    {
        return parts.some(({ name }) => (this.getPrice(name) ?? Infinity) <= this.coins)
    }

    save()
    {
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ coins: this.coins, levels: this.levels })) } catch(error) {}
    }
}
