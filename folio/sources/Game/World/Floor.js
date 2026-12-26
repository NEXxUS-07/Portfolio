import * as THREE from 'three/webgpu'
import { Game } from '../Game.js'
import { color, float, Fn, If, max, materialNormal, min, mix, mul, normalWorld, positionLocal, positionWorld, smoothstep, texture, uv, varying, vec2, vec3, vec4 } from 'three/tsl'
import { uniform } from '../utilities/uniform.js'
import { pictures, wildGround } from './Wild.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'

export class Floor
{
    constructor()
    {
        this.game = Game.getInstance()

        // Debug
        if(this.game.debug.active)
        {
            this.debugPanel = this.game.debug.panel.addFolder({
                title: '⏥ Floor',
                expanded: false,
            })
        }

        this.setVisual()
        this.setPhysical()
        this.setBedRock()

        this.game.ticker.events.on('tick', () =>
        {
            this.update()
        }, 10)
    }

    setVisual()
    {
        // Cells line up with the physical ground
        this.cellSize = 1.5
        this.aerial = uniform(0)     // 1 from the plane
        const createGeometry = () =>
        {
            this.subdivisions = Math.ceil((this.game.view.optimalArea.radius * 2 + 1) / this.cellSize / 2) * 2
            this.size = this.subdivisions * this.cellSize
            const geometry = new THREE.PlaneGeometry(this.size, this.size, this.subdivisions, this.subdivisions)
            geometry.rotateX(-Math.PI * 0.5)
            geometry.deleteAttribute('normal')
            return geometry
        }
        let geometry = createGeometry()

        // On the mountain, steep, white
        const { normalNode, heightNode } = this.game.terrain
        const peak = varying(Fn(() =>
        {
            const height = heightNode(positionWorld.xz)
            const flat = normalNode(positionWorld.xz).y
            const isPeak = smoothstep(104, 112, positionWorld.x).mul(smoothstep(- 36, - 44, positionWorld.z))
            return vec3(isPeak, smoothstep(0.93, 0.8, flat), smoothstep(23.6, 29.6, height).mul(smoothstep(0.5, 0.75, flat)).mul(isPeak))
        })())

        // Terrain data
        const terrainData = this.game.terrain.terrainNode(positionWorld.xz)
        const slabHighColor = uniform(color('#ffcf8b'))
        const slabLowColor = uniform(color('#a87762'))
        const slabTextureFrequency = uniform(0.175)
        const slabNoiseFrequency = uniform(0.03)
        const colorNode = Fn(() =>
        {
            const baseColor = this.game.terrain.colorNode(terrainData, positionWorld.xz)
            
            const slabTerrain = terrainData.r
            const slabNoiseUv = positionWorld.xz.mul(slabNoiseFrequency)
            const slabNoise = texture(this.game.noises.perlin, slabNoiseUv).r
            const slabsTexture = texture(this.game.resources.floorSlabsTexture, positionWorld.xz.mul(slabTextureFrequency)).r
            const slabColor = mix(slabLowColor, slabHighColor, slabsTexture).toVar()

            const lands = this.game.terrain.biomeNode(positionWorld.xz)
            // return vec3(slabsTexture.mul(slabStrength))

            const slab = slabTerrain.mul(mix(slabNoise, float(0.85), lands))
            // return vec3(slab)
            
            const finalColor = mix(baseColor, slabColor, slab).toVar()

            // NEXX Peak: brown trail, bare rock where it is steep, snow at the top. Worked out for each corner of the ground, not each pixel
            const isPeak = peak.x.toVar()
            const dirt = mix(vec3(0.27, 0.15, 0.08), vec3(0.45, 0.29, 0.17), slabNoise.mul(0.75).add(slabsTexture.mul(0.25)))
            finalColor.assign(mix(finalColor, dirt.mul(smoothstep(0.36, 0.6, slabTerrain).mul(- 0.45).add(1)), slabTerrain.mul(3).clamp(0, 1).mul(isPeak)))
            const rockColor = mix(vec3(0.24, 0.23, 0.24), vec3(0.5, 0.47, 0.46), slabsTexture.mul(0.6).add(slabNoise.mul(0.4)))
            finalColor.assign(mix(finalColor, rockColor, peak.y.mul(isPeak)))
            finalColor.assign(mix(finalColor, vec3(0.93, 0.93, 1), peak.z.mul(smoothstep(0.34, 0.1, slabTerrain).mul(0.42).add(0.58))))

            // What the wheels leave behind: dark in the earth, blue in the snow
            finalColor.mulAssign(mix(vec3(1), mix(vec3(0.5, 0.42, 0.42), vec3(0.66, 0.72, 0.92), peak.z), terrainData.a.mul(1.5).clamp(0, 1).mul(terrainData.b.mul(4).clamp(0, 1).oneMinus()).mul(0.85)))

            // Light of the waves on the bottom, where it is not deep. In a condition only a fixed level can be read
            if(!this.game.quality.isMobile)
            {
                const shallow = smoothstep(0.08, 0.3, terrainData.b).mul(smoothstep(1, 0.55, terrainData.b)).toVar()
                If(shallow.greaterThan(0.01), () =>
                {
                    const drift = this.game.wind.localTime.mul(0.12)
                    const a = texture(this.game.noises.voronoi, positionWorld.xz.mul(0.11).add(drift)).level(0).r
                    const b = texture(this.game.noises.voronoi, positionWorld.xz.mul(0.147).sub(drift.mul(1.3))).level(0).r
                    finalColor.addAssign(vec3(0.25, 0.6, 0.5).mul(smoothstep(0.3, 0.9, a.mul(b).mul(1.9))).mul(shallow).mul(0.5))
                })
            }

            // From the plane the grass is not drawn, only its colour
            const meadow = texture(this.game.noises.perlin, positionWorld.xz.mul(0.045)).r.mul(0.7).add(0.62)
            return mix(finalColor, finalColor.mul(meadow), terrainData.g.mul(this.aerial))
        })()

        // The mountain during an off-road ride: stones, ruts, mud and grass from close by
        const wildColorNode = Fn(() =>
        {
            const p = positionWorld.xz
            const place = texture(pictures.peak, p.sub(vec2(99.75, - 240)).div(240)).rgb
            const steep = peak.y.mul(1.15)
            const wild = wildGround({ p, away: place.r.mul(8), wet: max(place.g, smoothstep(0.1, 0.4, terrainData.b)), stone: max(place.b.mul(smoothstep(0.75, 0.5, place.r)), steep), snow: peak.z, side: varying(this.game.terrain.normalNode(p)) }).toVar()
            wild.mulAssign(mix(vec3(1), mix(vec3(0.5, 0.45, 0.42), vec3(0.7, 0.76, 0.9), peak.z), terrainData.a.mul(1.5).clamp(0, 1).mul(terrainData.b.mul(4).clamp(0, 1).oneMinus()).mul(0.8)))
            return mix(this.game.terrain.colorNode(terrainData, p), wild, peak.x)
        })()

        // Material
        const create = (colorNode) => new MeshDefaultMaterial({
            colorNode: colorNode,
            normalNode: varying(this.game.terrain.normalNode(positionWorld.xz)).normalize(),
            shadowNode: max(terrainData.g.mul(this.aerial.oneMinus()), this.game.wind.cloudNode(positionWorld.xz)),
            hasWater: false,
            hasLightBounce: false,
            wireframe: false
        })
        const material = this.material = create(colorNode)
        this.wildMaterial = create(wildColorNode)
        // Displacement
        material.positionNode = this.wildMaterial.positionNode = Fn(() =>
        {
            const uvDim = min(min(uv().x, uv().y).mul(20), 1)

            const newPosition = positionLocal
            newPosition.y.addAssign(terrainData.b.mul(-1.5).add(this.game.terrain.heightNode(positionWorld.xz)).mul(uvDim))

            return newPosition
        })()

        // Mesh
        this.mesh = new THREE.Mesh(geometry, material)
        this.mesh.receiveShadow = true
        // this.mesh.castShadow = true
        this.game.scene.add(this.mesh)

        // Resize
        this.game.viewport.events.on('throttleChange', () =>
        {
            geometry.dispose()
            geometry = createGeometry()
            this.mesh.geometry = geometry
        }, 2)

        if(this.game.debug.active)
        {
            this.debugPanel.addBinding(slabTextureFrequency, 'value', { label: 'slabTextureFrequency', min: 0, max: 1, step: 0.001 })
            this.debugPanel.addBinding(slabNoiseFrequency, 'value', { label: 'slabNoiseFrequency', min: 0, max: 0.1, step: 0.001 })
            this.game.debug.addThreeColorBinding(this.debugPanel, slabHighColor.value, 'slabHighColor')
            this.game.debug.addThreeColorBinding(this.debugPanel, slabLowColor.value, 'slabLowColor')
        }
    }

    // Stands ready before the ride, see Trail.start()
    setWild(isWild)
    {
        this.mesh.material = isWild ? this.wildMaterial : this.material
        this.game.world.grass.wild.value = isWild ? 1 : 0
    }

    setPhysical()
    {
        const terrain = this.game.terrain
        const rowsCount = terrain.rows
        const heights = new Float32Array(rowsCount * rowsCount)

        // Rapier wants columns first
        for(let i = 0; i < rowsCount; i++)
            for(let j = 0; j < rowsCount; j++)
                heights[j + i * rowsCount] = terrain.heights[j * rowsCount + i]

        const object = this.game.objects.add(
            null,
            {
                type: 'fixed',
                friction: 0.2,
                restitution: 0.15,
                colliders: [
                    { shape: 'heightfield', parameters: [ rowsCount - 1, rowsCount - 1, heights, { x: terrain.size, y: 1, z: terrain.size } ], position: { x: terrain.center.x, y: 0, z: terrain.center.z }, category: 'floor' }
                ]
            }
        )
        this.physical = object.physical
    }

    setBedRock()
    {
        this.bedRock = {}
        this.bedRock.halfHeight = 0.5
        this.bedRock.halfWidth = 6
        this.bedRock.enabled = false


        this.bedRock.physical = this.game.physics.getPhysical({
            type: 'kinematicPositionBased',
            position: new THREE.Vector3(0, this.game.water.depthElevation - this.bedRock.halfHeight, 0),
            frictionRule: 'min',
            friction: 0.5,
            enabled: true,
            colliders:
            [
                { shape: 'cuboid', parameters: [ this.bedRock.halfWidth, this.bedRock.halfHeight, this.bedRock.halfWidth ] },
            ]
        })
    }

    update()
    {
        this.mesh.position.x = Math.round(this.game.view.optimalArea.position.x / this.cellSize) * this.cellSize
        this.mesh.position.z = Math.round(this.game.view.optimalArea.position.z / this.cellSize) * this.cellSize

        // Bedrock
        if(
            (Math.abs(this.game.player.position.x - this.game.terrain.center.x) > this.game.terrain.size / 2 - this.bedRock.halfWidth ||
            Math.abs(this.game.player.position.z - this.game.terrain.center.z) > this.game.terrain.size / 2 - this.bedRock.halfWidth) &&
            !(this.game.worlds?.getLand(this.game.worlds.getRing(this.game.player.position.x, this.game.player.position.z)) && this.game.terrain.getRadius(this.game.player.position.x, this.game.player.position.z) < this.game.terrain.whole.size / 2 - this.bedRock.halfWidth)
        )
        {
            if(!this.bedRock.enabled)
            {
                this.bedRock.enabled = true
                this.bedRock.physical.body.setEnabled(true)
            }
            const x = Math.round(this.game.player.position.x)
            const z = Math.round(this.game.player.position.z)
            this.bedRock.physical.body.setNextKinematicTranslation({
                x,
                y: this.game.water.depthElevation - this.bedRock.halfHeight,
                z
            })
            this.bedRock.physical.body.setLinvel({ x: 0, y: 0, z: 0 })
        }
        else
        {
            if(this.bedRock.enabled)
            {
                this.bedRock.enabled = false
                this.bedRock.physical.body.setEnabled(false)
            }
        }
    }
}