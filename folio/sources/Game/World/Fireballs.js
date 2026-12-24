import * as THREE from 'three/webgpu'
import { Game } from '../Game.js'
import { Fn, mix, positionGeometry, texture, vec3, vec4, normalGeometry, dot, max, min, mul, add, color, luminance, step, positionWorld } from 'three/tsl'
import { uniform } from '../utilities/uniform.js'
import gsap from 'gsap'

export class Fireballs
{
    constructor()
    {
        this.game = Game.getInstance()

        this.geometry = new THREE.SphereGeometry(0.5, 12, 6)

        this.emissiveColorA = uniform(color('red'))
        this.emissiveColorB = uniform(color('orange'))
        this.emissiveStrength = uniform(8)
        this.index = 0
        this.items = Array.from({ length: 8 }, () => this.getItem())

        // Debug
        if(this.game.debug.active)
        {
            this.debugPanel = this.game.debug.panel.addFolder({
                title: '🔥 Fireballs',
                expanded: false,
            })

            this.game.debug.addThreeColorBinding(this.debugPanel, this.emissiveColorA.value, 'emissiveColorA')
            this.game.debug.addThreeColorBinding(this.debugPanel, this.emissiveColorB.value, 'emissiveColorB')
            this.debugPanel.addBinding(this.emissiveStrength, 'value', { label: 'emissiveStrength', min: 0, max: 20, step: 0.1 })
        }

    }

    // Meshes are reused: building a material in the middle of a ride makes it stutter
    getItem()
    {
        const material = new THREE.MeshBasicNodeMaterial({ wireframe: false })

        const progress = uniform(0.5)
        material.outputNode = Fn(() =>
        {
            // Noise
            const noiseUvX = positionGeometry.yz.mul(0.8)
            const noiseUvY = positionGeometry.xz.mul(0.8).add(0.8)
            const noiseUvZ = positionGeometry.xy.mul(0.8).add(1.6)

            const noiseX = texture(this.game.noises.perlin, noiseUvX, 1).r
            const noiseY = texture(this.game.noises.perlin, noiseUvY, 1).r
            const noiseZ = texture(this.game.noises.perlin, noiseUvZ, 1).r

            const blending = normalGeometry.abs().normalize()
            blending.assign(blending.div(blending.x.add(blending.y).add(blending.z)))

            const noise = add(
                noiseX.mul(blending.x),
                noiseY.mul(blending.y),
                noiseZ.mul(blending.z),
            ).remap(0.15, 0.9, 0, 1).toVar()
            
            noise.mulAssign(positionWorld.y.mul(2).clamp(0, 1)) // Apply floor attenuation
            
            noise.subAssign(progress) // Apply progress

            // Emissive
            const emissiveColor = mix(
                this.emissiveColorA,
                this.emissiveColorB,
                noise
            )
            emissiveColor.mulAssign(this.emissiveStrength)

            // Goo
            const gooColor = this.game.fog.strength.mix(vec3(0), this.game.fog.color) // Fog

            // Mix
            const gooMask = step(noise, 0.1)
            const finalColor = mix(emissiveColor, gooColor, gooMask)

            // Discard
            noise.lessThan(0).discard()

            return vec4(vec3(finalColor), 1)
        })()

        const mesh = new THREE.Mesh(this.geometry, material)
        mesh.rotation.reorder('XYZ')
        mesh.visible = false
        this.game.scene.add(mesh)

        return { mesh, progress, scale: 0.5 }
    }

    create(coordinates, fireRadius = 5, explosionRadius = 5, strength = 8, bulletTimeStrengthThreshold = 3)
    {
        const { x, y, z } = coordinates
        const item = this.items[this.index++ % this.items.length]
        gsap.killTweensOf([ item, item.mesh.rotation, item.progress ])

        item.mesh.position.set(x, y, z)
        item.mesh.rotation.set(Math.random() * Math.PI * 2, Math.random() * Math.PI * 2, 0)
        item.mesh.visible = true

        // Animate
        gsap.fromTo(item, { scale: 0.5 }, { scale: fireRadius, duration: 0.6, ease: 'power3.out', onUpdate: () => { item.mesh.scale.setScalar(item.scale) } })
        gsap.fromTo(item.mesh.rotation, { z: 0 }, { z: - 1, duration: 2.25, ease: 'linear' })
        gsap.fromTo(item.progress, { value: 0.15 }, { value: 1, duration: 2, delay: 0.25, ease: 'linear', onComplete: () => { item.mesh.visible = false } })

        // Trigger explosion
        this.game.explosions.explode(new THREE.Vector3(x, y, z), explosionRadius, strength, false, bulletTimeStrengthThreshold)
    }
}
