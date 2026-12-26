import * as THREE from 'three/webgpu'
import { Game } from '../Game.js'
import { Track } from '../Tracks.js'
import { Trails } from '../Trails.js'
import { lerp, remapClamp } from '../utilities/maths.js'
import { cameraPosition, color, Fn, min, mix, normalWorld, positionViewDirection, positionWorld, screenCoordinate, texture, uv, vec2, vec3, vec4 } from 'three/tsl'
import { uniform } from '../utilities/uniform.js'
import { clamp } from 'three/src/math/MathUtils.js'
import gsap from 'gsap'
import { FORK_ANGLE, FRONT_X, RIDE_Y, SWING_ARM, SWING_REST, WHEEL_RADIUS } from './BikeModel.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'

export class VisualVehicle
{
    constructor(model)
    {
        this.game = Game.getInstance()
        
        this.model = model
        this.isBike = !!model.userData.isBike
        this.bikeRider = model.userData.rider

        this.setParts()
        this.setMainGroundTrack()
        this.setWheels()
        this.setBlinkers()
        this.setBackLights()
        this.setAntenna()
        this.setBoostTrails()
        this.setBoostAnimation()
        this.setScreenPosition()
        this.setPaints()

        this.tickCallback = () =>
        {
            this.update()
        }
        this.game.ticker.events.on('tick', this.tickCallback, 8)
    }

    destroy()
    {
        this.game.ticker.events.off('tick', this.tickCallback)

        if(this.blinkers)
        {
            this.game.inputs.events.off('left', this.blinkers.leftCallback)
            this.game.inputs.events.off('right', this.blinkers.rightCallback)
        }

        for(let partName in this.parts)
        {
            const part = this.parts[partName]
            part.removeFromParent()
        }

        this.game.tracks.remove(this.mainGroundTrack)

        for(const wheel of this.wheels.items)
        {
            if(wheel.groundTrack)
                this.game.tracks.remove(wheel.groundTrack)
        }
    }

    setParts()
    {
        this.parts = {}

        const searchList = [
            'bodyPainted',
            'chassis',
            'blinkerLeft',
            'blinkerRight',
            'stopLights',
            'backLights',
            'wheelContainer',
            'antenna',
            'cell1',
            'cell2',
            'cell3',
            'energy',
        ]
        for(let i = 0; i < searchList.length; i++)
        {
            searchList[i] = new RegExp(`^(${searchList[i]})`, 'i')
        }

        this.model.traverse((child) =>
        {
            if(child.isMesh)
            {
                child.receiveShadow = true
                // On phones only the big parts, the small ones are lost in the shadow anyway
                child.castShadow = this.game.quality.level === 0 || /^(frame|rear|front|rider)/.test(child.name)
                child.material.shadowSide = THREE.BackSide
            }

            for(const search of searchList)
            {
                const match = child.name.match(search)

                if(match)
                {
                    this.parts[match[0]] = child
                }
            }
        })

        // Chassis
        this.parts.chassis.rotation.reorder('YXZ')
        this.game.materials.updateObject(this.parts.chassis)
        this.game.scene.add(this.parts.chassis)

        // Blinker left
        if(this.parts.blinkerLeft)
            this.parts.blinkerLeft.visible = false

        // Blinker right
        if(this.parts.blinkerRight)
            this.parts.blinkerRight.visible = false

        // Stop lights
        if(this.parts.stopLights)
            this.parts.stopLights.visible = false

        // Back lights
        if(this.parts.backLights)
            this.parts.backLights.visible = false

        // Wheel
        if(this.parts.wheelContainer)
            this.game.materials.updateObject(this.parts.wheelContainer)
    }

    setPaints()
    {
        this.paints = {}

        this.paints.choices = {}
        this.paints.choices.red = this.game.materials.getFromName(this.isBike ? 'greenGradient' : 'redGradient')
        this.paints.choices.orange = this.game.materials.createGradient('orangeGradient', '#ff940d', '#af0071', this.game.materials.debugPanel?.addFolder({ title: 'orangeGradient' }))
        this.paints.choices.white = this.game.materials.createGradient('whiteGradient', '#ffffff', '#b5b5b5', this.game.materials.debugPanel?.addFolder({ title: 'whiteGradient' }))
        this.paints.choices.black = this.game.materials.createGradient('blackGradient', '#626262', '#262526', this.game.materials.debugPanel?.addFolder({ title: 'blackGradient' }))
        
        // Flames
        {
            const material = this.paints.choices.red.clone()
            const baseOutput = material.outputNode
            const colorA = uniform(color('#ff9c20'))
            const colorB = uniform(color('#ff0000'))
            const emissiveStrength = uniform(7.75)

            material.outputNode = Fn(() =>
            {
                // Flames
                {
                    const newUv = uv(1).toVar()
                    const uv3 = newUv.sub(vec2(0, this.game.ticker.elapsedScaledUniform.mul(-0.075))).mul(vec2(0.96 * 1.3, 0.35 * 1.3))
                    const noise3 = texture(this.game.noises.voronoi, uv3).r

                    const uv4 = newUv.sub(vec2(0, this.game.ticker.elapsedScaledUniform.mul(-0.041))).mul(vec2(1.28 * 1.3, 0.75 * 1.3))
                    const noise4 = texture(this.game.noises.voronoi, uv4).r

                    const noiseFinal = min(noise3, noise4)
                    const stepTreshold = newUv.y.oneMinus()
                    const flameMix = noiseFinal.step(stepTreshold)

                    const flameColor = mix(colorA, colorB, newUv.y).mul(emissiveStrength)

                    baseOutput.rgb.assign(mix(baseOutput.rgb, flameColor, flameMix))
                }


                return baseOutput
            })()

            this.paints.choices.flames = material

            // Debug
            if(this.game.debug.active && this.game.materials.debugPanel)
            {
                const debugPanel = this.game.materials.debugPanel.addFolder({
                    title: 'flames',
                    expanded: true,
                })
                this.game.debug.addThreeColorBinding(debugPanel, colorA.value, 'flamesColorA')
                this.game.debug.addThreeColorBinding(debugPanel, colorB.value, 'flamesColorB')
                debugPanel.addBinding(emissiveStrength, 'value', { label: 'emissiveStrength', min: 1, max: 10, step: 0.001 })
            }
        }
        
        // Abyssal
        {
            const material = new THREE.MeshBasicMaterial({ wireframe: false })
            const fresnelColor = uniform(color('#6053ff'))
            const fresnelIntensity = uniform(30)
            const starsIntensity = uniform(10)

            material.outputNode = Fn(() =>
            {
                const starsUv = screenCoordinate.div(256).fract()
                const starsColor = texture(this.game.resources.behindTheSceneStarsTexture, starsUv).rgb.pow(2).mul(starsIntensity)
				
                const viewDirection = positionWorld.sub( cameraPosition ).normalize();
                const fresnel = viewDirection.dot(normalWorld).remapClamp(-0.2, -0.4, 1, 0)
                
                const fresnelFinalColor = fresnelColor.mul(fresnelIntensity)
                const finalColor = mix(starsColor, fresnelFinalColor, fresnel)

                finalColor.assign(MeshDefaultMaterial.revealDiscardNodeBuilder(this.game, finalColor))

                return vec4(finalColor, 1)
            })()

            this.paints.choices.abyssal = material

            // Debug
            if(this.game.debug.active && this.game.materials.debugPanel)
            {
                const debugPanel = this.game.materials.debugPanel.addFolder({
                    title: 'abyssal',
                    expanded: true,
                })
                this.game.debug.addThreeColorBinding(debugPanel, fresnelColor.value, 'fresnelColor')
                debugPanel.addBinding(fresnelIntensity, 'value', { label: 'fresnelIntensity', min: 1, max: 40, step: 0.001 })
                debugPanel.addBinding(starsIntensity, 'value', { label: 'starsIntensity', min: 1, max: 40, step: 0.001 })
            }
        }

        this.paints.changeTo = (name = 'red') =>
        {
            const material = this.paints.choices[name]

            if(!material)
                return false

            if(this.isBike)
                this.game.materials.bikePaint(name)
            else
                this.parts.bodyPainted.material = material

            for(const wheel of this.wheels.items)
            {
                if(wheel.painted)
                    wheel.painted.material = material
            }
        }
        
        // From achievemnts
        this.paints.changeTo(this.game.achievements.rewards.current.name)

        this.game.achievements.events.on('rewardActiveChange', (reward) =>
        {
            this.paints.changeTo(reward.name)
        })
    }

    setMainGroundTrack()
    {
        this.mainGroundTrack = this.game.tracks.add(new Track(1.5, 'g'))
    }

    setWheels()
    {
        // Setup
        this.wheels = {}
        this.wheels.items = []
        this.wheels.steering = 0

        if(this.isBike)
        {
            this.setBike()
            return
        }

        // Create wheels
        for(let i = 0; i < 4; i++)
        {
            const wheel = {}

            // Clone group
            wheel.container = this.parts.wheelContainer.clone(true)
            this.parts.chassis.add(wheel.container)

            wheel.container.traverse((child) =>
            {
                if(child.name.match(/^wheelSuspension/))
                    wheel.suspension = child
                if(child.name.match(/^wheelCylinder/))
                    wheel.cylinder = child
                if(child.name.match(/^wheelPainted/))
                    wheel.painted = child
            })
            
            // Cylinder (actual wheel)
            wheel.cylinder.position.set(0, 0, 0)
            
            if(i === 0 || i === 2)
                wheel.container.rotation.y = Math.PI

            // Add new track
            wheel.groundTrack = this.game.tracks.add(new Track(0.5, 'r'))

            this.wheels.items.push(wheel)
        }
    }

    // Two wheels on screen, four in the physics
    setBike()
    {
        this.bike = {}
        for(const name of [ 'lean', 'swingarm', 'fork', 'steering', 'slider', 'frontWheel', 'rearWheel', 'rider' ])
            this.bike[name] = this.parts.chassis.getObjectByName(name)

        this.bike.groundY = - 0.87
        this.bike.leanAngle = 0
        this.bike.frontY = - 0.42
        this.bike.rearY = - 0.42
        this.bike.contactPoint = new THREE.Vector3()

        // Lean around the ground, not around the chassis center
        this.bike.lean.position.y = this.bike.groundY
        for(const child of this.bike.lean.children)
            child.position.y -= this.bike.groundY

        const painted = []
        this.parts.chassis.traverse((child) =>
        {
            if(child.name === 'wheelPainted')
                painted.push(child)
        })

        for(let i = 0; i < 2; i++)
            this.wheels.items.push({ groundTrack: this.game.tracks.add(new Track(0.35, 'r')) })

        for(const mesh of painted)
            this.wheels.items.push({ painted: mesh })
    }

    updateBike()
    {
        const physicalVehicle = this.game.physicalVehicle
        const items = physicalVehicle.wheels.items
        const delta = this.game.ticker.deltaScaled
        const bike = this.bike
        const ease = Math.min(1, delta * 25)

        // Axle heights, relative to the chassis (the wheels are larger than the physical ones)
        const axle = (a, b) => Math.min(items[a].basePosition.y - (items[a].suspensionLength + items[b].suspensionLength) / 2, - 0.3) + WHEEL_RADIUS - 0.45
        bike.frontY += (axle(0, 1) - bike.frontY) * ease
        bike.rearY += (axle(2, 3) - bike.rearY) * ease

        // Spin
        const locked = this.game.inputs.actions.get('brake').active && !this.game.inputs.actions.get('forward').active && !this.game.inputs.actions.get('backward').active
        if(!locked)
        {
            const spin = (physicalVehicle.forwardSpeed || 0) / WHEEL_RADIUS * delta
            bike.frontWheel.rotation.z -= spin
            bike.rearWheel.rotation.z -= spin + (physicalVehicle.spin || 0) * delta * 16 + (this.game.player.boosting && this.game.player.accelerating > 0 ? delta * 6 : 0)
        }

        // Lean into the corner
        const speedRatio = clamp(physicalVehicle.xzSpeed / 8, 0, 1)
        const inAir = physicalVehicle.wheels.inContactCount === 0
        const leanTarget = - this.wheels.steering / physicalVehicle.steeringAmplitude * (inAir ? 0.25 : speedRatio * 0.72) + (inAir ? 0 : clamp(physicalVehicle.slide * 0.45, - 0.22, 0.22) * physicalVehicle.ground.loose)
        bike.leanAngle += (leanTarget - bike.leanAngle) * Math.min(1, delta * 6)
        bike.lean.rotation.x = bike.leanAngle
        // Deep mud and snow: the wheels sink in, more when they spin
        const { slide, spin: wheelSpin, ground } = physicalVehicle
        bike.sink = (bike.sink ?? 0) + ((inAir ? 0 : ground.deep * (0.09 + wheelSpin * 0.05)) - (bike.sink ?? 0)) * Math.min(1, delta * 3)
        bike.lean.position.y = bike.groundY - bike.sink

        // The springs give way when it lands, and the whole bike with the rider goes down a bit and comes back
        const feel = this.feel ??= { fall: 0, squash: 0, speed: 0, inAir: false, burst: 0 }
        const fall = - physicalVehicle.velocity.y / this.game.ticker.deltaScaled
        if(inAir)
            feel.fall = Math.max(fall, feel.fall * 0.98)
        else if(feel.inAir)
        {
            const force = clamp((feel.fall - 2) / 8, 0, 1)
            if(force > 0.05)
            {
                feel.speed += force * 4.2
                this.game.view.chase.land(force)
                // The frame scrapes the ground
                if(force > 0.6 && physicalVehicle.position.y > 0)
                    this.game.world.effects?.burst('spark', { x: physicalVehicle.position.x, y: physicalVehicle.position.y - 0.9, z: physicalVehicle.position.z }, force * 14, 6, 4)
            }
            feel.fall = 0
        }
        feel.inAir = inAir
        // Pushed back when the nitro starts
        const isBurning = this.game.player.boosting && this.game.player.accelerating > 0
        feel.burst += ((isBurning ? 1 : 0) - feel.burst) * Math.min(1, delta * (isBurning ? 5 : 3))
        if(feel.speed || feel.squash)
        {
            feel.speed += (- feel.squash * 190 - feel.speed * 15) * this.game.ticker.delta
            feel.squash = clamp(feel.squash + feel.speed * this.game.ticker.delta, - 0.1, 0.2)
            if(Math.abs(feel.speed) + Math.abs(feel.squash) < 0.002)
                feel.speed = feel.squash = 0
        }
        this.parts.chassis.scale.set(1 + feel.squash * 0.35 + feel.burst * 0.035, 1 - feel.squash, 1 + feel.squash * 0.35)
        if(feel.squash)
            this.parts.chassis.position.y -= feel.squash * 0.5

        // Fork: the axle sits at the bottom, the tubes stay on the frame
        const frontX = FRONT_X
        const rideY = RIDE_Y
        bike.fork.position.set(frontX, rideY - bike.groundY, 0)
        bike.fork.rotation.z = FORK_ANGLE
        bike.steering.rotation.y = this.wheels.steering * lerp(0.75, 0.3, speedRatio) + clamp(slide * 0.75, - 0.5, 0.5) * Math.min(1, ground.loose * 1.4)      // Against the slide
            + Math.sin(physicalVehicle.shake * 2) * ground.loose * speedRatio * 0.05
        bike.slider.position.y = clamp((bike.frontY - rideY) / Math.cos(FORK_ANGLE), - 0.26, 0.2)

        this.bikeRider.update(this.game.ticker.delta, {
            steering: bike.steering.rotation.y,
            lean: bike.leanAngle,
            speed: physicalVehicle.xzSpeed,
            accelerating: this.game.player.accelerating,
            boosting: this.game.player.boosting && this.game.player.accelerating > 0,
            braking: this.game.player.braking,
            inAir,
            verticalSpeed: physicalVehicle.velocity.y / this.game.ticker.deltaScaled
        })

        // Rear wheel turns around the swingarm pivot
        const armLength = SWING_ARM
        const armY = clamp(bike.rearY - (bike.swingarm.position.y + bike.groundY), - 0.55, 0.15)
        const armAngle = Math.asin(armY / armLength)
        bike.swingarm.rotation.z = Math.asin(SWING_REST / armLength) - armAngle
        bike.rearWheel.position.set(bike.swingarm.position.x - Math.cos(armAngle) * armLength, bike.swingarm.position.y + armY, 0)

        // Ground tracks
        for(let i = 0; i < 2; i++)
        {
            const a = items[i * 2], b = items[i * 2 + 1]
            const inContact = a.inContact || b.inContact
            if(a.contactPoint && b.contactPoint)
                bike.contactPoint.copy(a.contactPoint).add(b.contactPoint).multiplyScalar(0.5)
            this.wheels.items[i].groundTrack.update(bike.contactPoint, inContact)
        }
    }

    setBlinkers()
    {
        if(!this.parts.blinkerLeft)
            return
            
        this.blinkers = {}

        let running = false
        let on = false

        const start = () =>
        {
            if(running)
                return

            running = true
            on = true

            this.parts.blinkerLeft.visible = this.game.inputs.actions.get('left').active ? on : false
            this.parts.blinkerRight.visible = this.game.inputs.actions.get('right').active ? on : false

            gsap.delayedCall(0.8, blink)
        }

        const blink = () =>
        {
            on = !on

            this.parts.blinkerLeft.visible = this.game.inputs.actions.get('left').active ? on : false
            this.parts.blinkerRight.visible = this.game.inputs.actions.get('right').active ? on : false

            if(!this.game.inputs.actions.get('left').active && !this.game.inputs.actions.get('right').active && !on)
            {
                running = false
            }
            else
            {
                gsap.delayedCall(0.8, blink)
            }
        }

        this.blinkers.leftCallback = (active) =>
        {
            if(active.active)
                start()
        }
        
        this.blinkers.rightCallback = (active) =>
        {
            if(active.active)
                start()
        }

        this.game.inputs.events.on('left', this.blinkers.leftCallback)
        this.game.inputs.events.on('right', this.blinkers.rightCallback)
    }

    setBackLights()
    {
        this.backLights = {}
        this.backLights.material = new THREE.MeshBasicNodeMaterial({ colorNode: vec3(2.2) })
    }

    setAntenna()
    {
        if(!this.parts.antenna)
            return

        this.antenna = {}
        this.antenna.target = new THREE.Vector3(0, 2, 0)
        this.antenna.target = new THREE.Vector3(0, 2, 0)
        this.antenna.object = this.parts.antenna
        this.antenna.head = this.model.getObjectByName('antennaHead')
        this.antenna.headAxle = this.antenna.head.children[0]
        this.antenna.headReference = this.antenna.object.getObjectByName('antennaHeadReference')

        this.game.materials.updateObject(this.antenna.head)
        this.game.scene.add(this.antenna.head)
    }

    setBoostTrails()
    {
        this.boostTrails = {}
        this.boostTrails.instance = new Trails()

        this.boostTrails.leftReference = new THREE.Object3D()
        this.boostTrails.leftReference.position.set(-1.28, this.isBike ? 0.26 : 0.1, this.isBike ? -0.06 : -0.55)
        this.parts.chassis.add(this.boostTrails.leftReference)

        this.boostTrails.left = this.boostTrails.instance.create()
        this.boostTrails.leftReference.getWorldPosition(this.boostTrails.left.position)
    
        this.boostTrails.rightReference = new THREE.Object3D()
        this.boostTrails.rightReference.position.set(-1.28, this.isBike ? 0.26 : 0.1, this.isBike ? 0.06 : 0.55)
        this.parts.chassis.add(this.boostTrails.rightReference)

        this.boostTrails.right = this.boostTrails.instance.create()
        this.boostTrails.rightReference.getWorldPosition(this.boostTrails.right.position)
    }

    setBoostAnimation()
    {
        this.boostAnimation = {}
        this.boostAnimation.mix = 0
        this.boostAnimation.speed = 1.2
        this.boostAnimation.mixUniform = uniform(0)

        // Energy
        if(this.parts.energy)
        {
            const emissiveOuput = this.game.materials.getFromName('emissivePurpleRadialGradient').outputNode
            const defaultOutput = this.parts.energy.material.outputNode

            const material = new THREE.MeshLambertNodeMaterial()
            material.outputNode = mix(defaultOutput, emissiveOuput, this.boostAnimation.mixUniform)

            this.parts.energy.material = material
        }
    }

    setScreenPosition()
    {
        this.screenPosition = new THREE.Vector2(0, 0)
    }

    update()
    {
        const physicalVehicle = this.game.physicalVehicle
        
        // Chassis
        this.parts.chassis.position.copy(physicalVehicle.position)
        this.parts.chassis.quaternion.copy(physicalVehicle.quaternion)
        this.game.stunts?.apply(this.parts.chassis)
        
        // Wheels
        this.wheels.steering += ((this.game.player.steering * physicalVehicle.steeringAmplitude) - this.wheels.steering) * this.game.ticker.deltaScaled * 16

        const wheelsRotation = (physicalVehicle.forwardSpeed) / physicalVehicle.wheels.settings.radius * 0.006

        if(this.isBike)
            this.updateBike()

        for(let i = 0; i < 4 && !this.isBike; i++)
        {
            const visualWheel = this.wheels.items[i]
            const physicalWheel = physicalVehicle.wheels.items[i]

            // visualWheel.container.position.copy(physicalWheel.basePosition)

            if(!this.game.inputs.actions.get('brake').active || this.game.inputs.actions.get('forward').active || this.game.inputs.actions.get('backward').active)
            {
                if(i === 0 || i === 2)
                    visualWheel.cylinder.rotation.z += wheelsRotation
                else
                    visualWheel.cylinder.rotation.z -= wheelsRotation
            }

            if(i === 0)
                visualWheel.container.rotation.y = Math.PI + this.wheels.steering

            if(i === 1)
                visualWheel.container.rotation.y = this.wheels.steering
  
            const suspensionLength = physicalWheel.suspensionLength
            let wheelY = physicalWheel.basePosition.y - suspensionLength
            wheelY = Math.min(wheelY, -0.5)

            visualWheel.container.position.x = physicalWheel.basePosition.x
            visualWheel.container.position.y += (wheelY - visualWheel.container.position.y) * 25 * this.game.ticker.deltaScaled
            visualWheel.container.position.z = physicalWheel.basePosition.z

            if(visualWheel.suspension)
            {
                const suspensionScale = Math.abs(visualWheel.container.position.y) - 0.5
                visualWheel.suspension.scale.y = suspensionScale
            }

            // Ground tracks
            visualWheel.groundTrack.update(physicalWheel.contactPoint, physicalWheel.inContact)
        }

        // Main ground track
        this.mainGroundTrack.update(physicalVehicle.position, physicalVehicle.wheels.inContactCount > 0)

        // Antenna
        if(this.antenna)
        {
            const angle = Math.atan2(this.antenna.target.x - physicalVehicle.position.x, this.antenna.target.z - physicalVehicle.position.z)
            this.antenna.object.rotation.y = angle - this.parts.chassis.rotation.y
            this.antenna.headReference.getWorldPosition(this.antenna.head.position)
            this.antenna.head.lookAt(this.antenna.target)

            const antennaTargetDistance = this.antenna.target.distanceTo(physicalVehicle.position)
            
            const antennaRotationSpeed = remapClamp(antennaTargetDistance, 50, 5, 1, 10)
            this.antenna.headAxle.rotation.z += this.game.ticker.deltaScaled * antennaRotationSpeed
        }

        // Stop/back lights
        if(this.game.player.braking)
        {
            if(this.parts.stopLights)
                this.parts.stopLights.visible = true

            if(this.parts.backLights)
            {
                this.parts.backLights.visible = true
                this.parts.backLights.material = this.game.materials.getFromName('emissiveOrangeRadialGradient')
            }
        }
        else
        {
            if(this.parts.stopLights)
                this.parts.stopLights.visible = false

            if(this.parts.backLights)
            {
                // Backward
                if(this.game.player.accelerating < 0)
                {
                    this.parts.backLights.visible = true
                    this.parts.backLights.material = this.backLights.material
                }
                // Backward
                else
                {
                    this.parts.backLights.visible = false
                }
            }
        }

        // Boost trails
        const trailAlpha = physicalVehicle.goingForward && this.game.player.boosting && this.game.player.accelerating > 0 ? 1 : 0
        this.boostTrails.leftReference.getWorldPosition(this.boostTrails.left.position)
        this.boostTrails.left.alpha = trailAlpha
        this.boostTrails.rightReference.getWorldPosition(this.boostTrails.right.position)
        this.boostTrails.right.alpha = trailAlpha

        // Boost animation
        this.boostAnimation.mix += (this.game.player.boosting ? 1 : - 1) * this.game.ticker.deltaScaled * this.boostAnimation.speed
        this.boostAnimation.mix = clamp(this.boostAnimation.mix, 0, 1)
        // this.boostAnimation.mixUniform.value = remapClamp(this.boostAnimation.mix, 0, 0.2, 0, 1)
        this.boostAnimation.mixUniform.value = 1 - Math.pow(1 - this.boostAnimation.mix, 7)
        if(this.parts.cell1)
        {
            this.parts.cell1.position.y = remapClamp(this.boostAnimation.mix, 0, 0.6, 0.2, 0)
            this.parts.cell3.position.y = remapClamp(this.boostAnimation.mix, 0.2, 0.8, 0.2, 0)
            this.parts.cell2.position.y = remapClamp(this.boostAnimation.mix, 0.4, 1, 0.2, 0)
        }

        // Screen position
        const vector = new THREE.Vector3()
        vector.setFromMatrixPosition(this.parts.chassis.matrixWorld)
        vector.project(this.game.view.camera)

        this.screenPosition.x = (vector.x * 0.5 + 0.5)
        this.screenPosition.y = (vector.y * -0.5 + 0.5)
    }
}