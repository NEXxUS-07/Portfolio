import { alea } from 'seedrandom'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { float, Fn, instance, instancedBufferAttribute, normalLocal, vec3, mix, normalWorld, positionLocal, positionView, rotateUV, screenSize, screenUV, smoothstep, texture, uv, vec2 } from 'three/tsl'
import { uniform } from '../utilities/uniform.js'
import * as THREE from 'three/webgpu'
import { Game } from '../Game.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'

const rng = new alea('foliage')

export class Foliage
{
    constructor(references, colorANode, colorBNode, seeThrough = false)
    {
        this.game = Game.getInstance()

        this.references = references
        this.colorANode = colorANode
        this.colorBNode = colorBNode
        this.seeThrough = seeThrough
        this.seeThroughMultiplier = 1

        this.setGeometry()
        this.turn = uniform(0)
        // Where the bike passes, and how fast (0 to 1). The same for all the trees and bushes
        this.passing = Foliage.passing ??= uniform(new THREE.Vector3())
        this.setFromReferences()
        this.originsAttribute = new THREE.InstancedBufferAttribute(new Float32Array(this.transformMatrices.flatMap(matrix => matrix.elements.slice(12, 15))), 3)
        this.originsAttribute.setUsage(THREE.DynamicDrawUsage)
        this.origins = instancedBufferAttribute(this.originsAttribute)
        this.setMaterial()
        this.setInstancedMesh()

        this.game.ticker.events.on('tick', () =>
        {
            this.update()
        }, 10)
    }

    setGeometry()
    {
        const count = 80
        const planes = []

        for(let i = 0; i < count; i++)
        {
            const plane = new THREE.PlaneGeometry(0.8, 0.8)

            // Position
            const spherical = new THREE.Spherical(
                1 - Math.pow(rng(), 3),
                Math.PI * 2 * rng(),
                Math.PI * rng()
            )
            const position = new THREE.Vector3().setFromSpherical(spherical)

            plane.rotateZ(rng() * 9999)
            plane.rotateY(0)
            plane.translate(
                position.x,
                position.y,
                position.z
            )

            // Normal
            const normal = position.clone().normalize()
            const normalArray = new Float32Array(12)
            for(let i = 0; i < 4; i++)
            {
                const i3 = i * 3

                const position = new THREE.Vector3(
                    plane.attributes.position.array[i3    ],
                    plane.attributes.position.array[i3 + 1],
                    plane.attributes.position.array[i3 + 2],
                )

                const mixedNormal = position.lerp(normal, 0.85)
                
                normalArray[i3    ] = mixedNormal.x
                normalArray[i3 + 1] = mixedNormal.y
                normalArray[i3 + 2] = mixedNormal.z
            }
            
            plane.setAttribute('normal', new THREE.BufferAttribute(normalArray, 3))

            // Save
            planes.push(plane)
        }

        // Merge all planes
        this.geometry = mergeGeometries(planes)
    }

    setMaterial()
    {
        this.material = {}
        
        // Alpha
        this.material.threshold = uniform(0.3)

        this.material.seeThroughPosition = uniform(vec2())
        this.material.seeThroughEdgeMin = uniform(0.11)
        this.material.seeThroughEdgeMax = uniform(0.57)

        const foliageAlpha = Fn(() =>
        {
            const rotatedUv = rotateUV(
                uv(),
                this.game.wind.offsetNode(positionLocal.xz).length().mul(2.2),
                vec2(0.5)
            )
            
            return texture(this.game.resources.foliageTexture, rotatedUv).r
        })

        const alphaNode = Fn(() =>
        {
            let alpha = float(1)

            // See through around the vehicle
            if(this.seeThrough)
            {
                // Distance to vehicle fade
                const toVehicle = screenUV.sub(this.material.seeThroughPosition)
                toVehicle.mulAssign(vec2(screenSize.x.div(screenSize.y), 1))
                const distanceToVehicle = toVehicle.length()
                const distanceFade = smoothstep(this.material.seeThroughEdgeMin, this.material.seeThroughEdgeMax, distanceToVehicle)

                // Foliage texture
                const foliageSDF = foliageAlpha()

                // Alpha
                alpha.assign(foliageSDF.mul(distanceFade.mul(this.material.threshold.oneMinus()).add(this.material.threshold)))
            }
            else
            {
                // Alpha
                alpha.assign(foliageAlpha())
            }

            // Behind the bike the camera goes through trees and bushes: they open before it
            alpha.mulAssign(positionView.z.negate().smoothstep(3, 9))

            alpha.subAssign(this.material.threshold)
            return alpha
        })()
        
        // Instance
        const colorNode = Fn(() =>
        {
            const mixStrength = normalWorld.dot(this.game.lighting.directionUniform).smoothstep(0, 1)
            return mix(this.colorANode, this.colorBNode, mixStrength)
        })()
        this.material.instance = new MeshDefaultMaterial({
            // shadowSide: THREE.FrontSide,
            colorNode: colorNode,
            alphaNode: alphaNode,
            hasWater: false
        })
        // this.material.instance.outputNode = vec4(colorNode, 1)
    
        // Position
        this.material.instance.positionNode = Fn( ( { object } ) =>
        {
            instance(this.instanceMatrix).toStack()

            // The leaves are flat, keep them in front of the camera when it turns
            const cos = this.turn.cos().toVar()
            const sin = this.turn.sin().toVar()
            const turned = (value) => vec3(value.x.mul(cos).add(value.z.mul(sin)), value.y, value.z.mul(cos).sub(value.x.mul(sin)))
            positionLocal.assign(turned(positionLocal.sub(this.origins).toVar()).add(this.origins))
            normalLocal.assign(turned(normalLocal.toVar()))

            // The whole crown moves with the wind
            const sway = this.game.wind.offsetNode(this.origins.xz)
            positionLocal.addAssign(vec3(sway.x, sway.length().mul(- 0.2), sway.y).mul(0.32))

            // And bends away from a bike that passes close by, then swings back
            const away = this.origins.xz.sub(this.passing.xy)
            const distance = away.length().max(0.01)
            const push = distance.remapClamp(1, 5.5, 1, 0).mul(this.passing.z)
            const bent = away.div(distance).mul(push)
            positionLocal.addAssign(vec3(bent.x, push.mul(- 0.35), bent.y).mul(0.55))

            return positionLocal//.add(vec3(wind.x, 0, wind.y).mul(multiplier))
        })()

        // Received shadow position
        this.material.shadowOffset = uniform(1)
        this.material.instance.receivedShadowPositionNode = positionLocal.add(this.game.lighting.directionUniform.mul(this.material.shadowOffset))

        this.material.instance.maskShadowNode = texture(this.game.resources.foliageTexture).r.greaterThan(0.5)
    }

    setFromReferences()
    {
        this.transformMatrices = []

        const towardCamera = this.game.view.spherical.offset.clone().normalize()

        for(const _child of this.references)
        {
            const size = _child.scale.x

            const object = new THREE.Object3D()
            
            // Rotate randomly but always facing the camera default angle
            const angle = Math.PI * 2 * rng()
            object.up.set(Math.sin(angle), Math.cos(angle), 0)
            object.lookAt(towardCamera)

            object.position.copy(_child.position)
            object.scale.setScalar(size)
            object.updateMatrix()

            this.transformMatrices.push(object.matrix)
        }
    }
    
    setInstancedMesh()
    {
        this.mesh = new THREE.InstancedMesh(this.geometry, this.material.instance, this.transformMatrices.length)
        this.mesh.receiveShadow = true
        this.mesh.castShadow = true
        this.mesh.count = this.transformMatrices.length
        this.mesh.frustumCulled = false
        this.game.scene.add(this.mesh)

        this.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(this.mesh.count * 16), 16)
        this.instanceMatrix.setUsage(THREE.DynamicDrawUsage)

        let i = 0
        for(const matrix of this.transformMatrices)
        {
            matrix.toArray(this.instanceMatrix.array, i * 16)
            i++
        }

        this.mesh.userData.places = this.instanceMatrix.array.slice()

        // Only draw what can be seen
        this.game.culling.add([ { mesh: this.mesh, attribute: this.instanceMatrix } ], this.instanceMatrix.array.slice(), this.transformMatrices.map(matrix => matrix.getMaxScaleOnAxis() * 1.6), [ this.originsAttribute ])
    }

    update()
    {
        this.turn.value = this.game.view.chase.theta - this.game.view.spherical.theta
        const { physicalVehicle: vehicle, ticker } = this.game
        const passing = this.passing.value
        passing.x = vehicle.position.x
        passing.y = vehicle.position.z
        passing.z += (Math.min(1, vehicle.xzSpeed / 14) - passing.z) * Math.min(1, ticker.delta * 2.5)
        this.material.seeThroughPosition.value.copy(this.game.world.visualVehicle.screenPosition)

        this.material.seeThroughEdgeMin.value = 3 / this.game.view.spherical.radius.current * this.seeThroughMultiplier
        this.material.seeThroughEdgeMax.value = 15 / this.game.view.spherical.radius.current * this.seeThroughMultiplier
    }
}