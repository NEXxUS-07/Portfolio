import * as THREE from 'three/webgpu'
import { World } from './World.js'
import { NightCity, RED, PINK, CYAN, GOLD, WARM, LINE, INK, STEEL, GLOW, WET, VERMILION } from '../World/NightCity.js'

const HALF = 14.4                       // From the middle to the barrier
const LAMPS = { x: - 172, y: 7.7 }   // High enough for the camera to pass below
const OFF = [ 0.09, 0.07, 0.1 ], AMBER = [ 3, 1.5, 0.2 ], GREEN = [ 0.3, 3, 0.7 ], STOP = [ 3.2, 0.2, 0.12 ]

/**
 * The strip of the drag race: a motorway over a city at night, eight lanes and 360 metres. The rules are in Party/Drag.js
 */
export default class DragStrip extends NightCity(World)
{
    constructor(worlds, item)
    {
        super(worlds, item, [ 0, 0, 1900 ], { spawn: [ - 180, 0, 0 ], fog: { near: 60, far: 250 }, progress: 0.45, lamp: 0.35 })
        this.parts = { walls: [], neon: [], signs: [] }
    }

    // The gate and the tower stand beside the lanes: nothing to run into
    addSolid() {}

    async build()
    {
        await this.loadSigns()
        this.addGround(640, 34)
        this.setRoad()
        this.setTown()
        this.setGantry()
        for(const name of [ 'walls', 'neon', 'signs' ])
            this.finish(name)
        for(const child of this.group.children)
            child.visible = true

        this.lights = []
        for(let i = 0; i < 4; i++)
        {
            const geometries = []
            for(const z of [ - 9, - 3, 3, 9 ])
                geometries.push([ new THREE.CylinderGeometry(0.3, 0.3, 0.16, 14).rotateZ(Math.PI / 2).translate(LAMPS.x - 0.32, LAMPS.y + 1.14 - i * 0.76, z), OFF ])
            this.lights.push(this.addLight(geometries))
        }
    }

    setRoad()
    {
        this.addBox(60, - 0.16, 0, 560, 0.3, HALF * 2, '#2b2636', WET)
        this.addBox(60, - 1.3, 0, 560, 1.9, HALF * 2 + 1.2, '#6d6478')
        for(let i = - 4; i <= 4; i++)
        {
            const z = i * 3
            if(Math.abs(i) === 4)
            {
                this.addBox(60, 0.02, z, 560, 0.02, 0.2, LINE, GLOW)
                continue
            }
            for(let x = - 204; x < 330; x += 11)
                this.addBox(x, 0.02, z, 4.4, 0.02, 0.16, LINE, GLOW)
        }
        for(const side of [ - 1, 1 ])
        {
            const z = side * (HALF + 0.3)
            this.addBox(60, 0.45, z, 560, 1.1, 0.5, '#9088a4')
            this.addNeon(60, 0.86, z - side * 0.28, 560, 0.1, 0.06, side > 0 ? PINK : CYAN)
            this.addNeon(60, - 1.1, z + side * 0.4, 560, 0.12, 0.06, side > 0 ? CYAN : PINK)
            for(let x = - 196; x < 330; x += 28)
            {
                // Lamps that bow over the lanes
                this.addTube(x, 4.6, z, 0.12, 0.18, 9.2, STEEL, 0, 6)
                this.addBeam([ x, 9.1, z ], [ x, 9.7, z - side * 3.4 ], 0.14, STEEL)
                this.addBox(x, 9.62, z - side * 3.4, 0.5, 0.12, 1.5, WARM, GLOW)
            }
            // Patterns on the barrier, and arrows that run ahead
            for(let k = 0; k < 9; k++)
                this.addPattern(k % 4, - 150 + k * 40, 0.42, z - side * 0.27, 7.2, 0.72, side > 0 ? Math.PI : 0, 0, k % 2)
            for(let k = 0; k < 24; k++)
                this.addNeon(- 160 + k * 14, 1.5, z, 0.9, 0.5, 0.1, side > 0 ? PINK : CYAN, k % 6 / 6, [ 0, 0, 0.5 ])
        }

        // Line at both ends: black and white squares
        for(const x of [ - 177.6, 180.7 ])
            for(let k = 0; k < 24; k++)
                for(let j = 0; j < 2; j++)
                    this.addBox(x + j * 0.7, 0.025, - 11.5 + k, 0.7, 0.02, 1, (k + j) % 2 ? LINE : INK, (k + j) % 2 ? GLOW : 0)
        // Metres to go
        for(const [ x, colour ] of [ [ - 90, CYAN ], [ 0, GOLD ], [ 90, PINK ] ])
            this.addBox(x, 0.022, 0, 0.35, 0.02, 24, colour, GLOW)
    }

    setTown()
    {
        // Two rows of towers on each side, their feet far below
        for(let i = 0; i < 30; i++)
            for(const side of [ - 1, 1 ])
            {
                const n = i * 2 + (side > 0 ? 1 : 0)
                const isFar = i % 2
                const w = 13 + n * 0.618 % 1 * 6, d = 11 + n * 0.37 % 1 * 5
                const h = (isFar ? 34 : 19) + n * 0.7548 % 1 * (isFar ? 24 : 17)
                this.addSkyline(- 210 + i * 19, - 16, side * ((isFar ? 47 : 27) + d / 2), w, h, d, n, side > 0 ? Math.PI : 0)
            }
        this.addRedTower(330, 62, - 14, 1.7)
        this.addRedTower(120, - 74, - 14, 1.2)

        // Mount Fuji behind the end
        for(const [ top, bottom, y, h, colour ] of [ [ 30, 118, 14, 56, '#4a3f78' ], [ 11, 30, 52, 20, '#f1e6f4' ] ])
            this.addTube(455, y, 0, top, bottom, h, colour, 0, 18)

        // Motorway signs over the lanes
        for(const x of [ - 60, 60 ])
        {
            for(const side of [ - 1, 1 ])
                this.addTube(x, 5, side * (HALF + 0.9), 0.24, 0.3, 11, STEEL, 0, 8)
            this.addBox(x, 10.4, 0, 0.35, 0.35, HALF * 2 + 2, STEEL)
            for(const z of [ - 6, 6 ])
            {
                this.addBox(x + 0.04, 9.3, z, 0.12, 2.75, 10.2, INK)
                this.addPicture('motorway', x - 0.06, 9.3, z, 10, 2.5, - Math.PI / 2)
            }
        }
        // The gate behind the line
        this.addTorii(186, 0, Math.PI / 2, HALF + 0.6, 6)
    }

    setGantry()
    {
        const { x, y } = LAMPS
        for(const side of [ - 1, 1 ])
        {
            this.addBox(x, 5, side * (HALF - 0.6), 0.7, 11, 0.7, VERMILION)
            this.addLantern(x - 0.8, 8.2, side * (HALF - 2), 0.62)
            this.addLantern(x - 0.8, 6.3, side * (HALF - 2), 0.62)
        }
        this.addBox(x, 10.3, 0, 0.9, 1.5, HALF * 2, INK)
        this.addSign('wide', 6, x - 0.5, 10.3, 0, 1.36, - Math.PI / 2)
        for(const side of [ - 1, 1 ])
            this.addPattern(2, x - 0.52, 10.3, side * 8.4, 9.6, 1.3, - Math.PI / 2, 0, 1)
        this.addNeon(x - 0.5, 9.5, 0, 0.08, 0.1, HALF * 2, RED)
        for(const z of [ - 9, - 3, 3, 9 ])
        {
            this.addBox(x, y, z, 0.4, 3.2, 0.9, INK)
        }
    }

    // How many amber lights are on. 3: green, 4: somebody was too early
    setLights(lit)
    {
        this.lights?.forEach((mesh, i) =>
        {
            const colour = i === 3 ? lit === 3 ? GREEN : lit === 4 ? STOP : OFF : lit < 3 && i <= lit ? AMBER : OFF
            const attribute = mesh.geometry.attributes.color
            for(let k = 0; k < attribute.count; k++)
                attribute.setXYZ(k, ...colour)
            attribute.needsUpdate = true
        })
    }

    reset()
    {
        this.game.party?.drag?.begin(this)
    }

    stop()
    {
        this.game.party?.drag?.end()
    }

    update(delta, local)
    {
        this.time += delta
        this.game.party?.drag?.update(delta, local)
    }
}
