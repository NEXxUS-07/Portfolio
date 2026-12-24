import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { attribute, cameraPosition, color, mix, normalWorld, positionLocal, positionWorld, sin, uv, vec3 } from 'three/tsl'
import { uniform } from '../utilities/uniform.js'
import { Game } from '../Game.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'
import { LIGHTHOUSE } from './lighthousePlace.js'
import { ball, box, part, tube } from './Props.js'

const RED = '#ff4b36', CREAM = '#fff3e2', DARK = '#3a3350', STONE = '#b7a4ea'
const LAMP = 13.6           // Height of the light

// Five rows of up to five squares
const LETTERS = {
    N: [ 'X..X', 'XX.X', 'X.XX', 'X..X', 'X..X' ],
    E: [ 'XXX', 'X..', 'XX.', 'X..', 'XXX' ],
    X: [ 'X.X', 'X.X', '.X.', 'X.X', 'X.X' ],
    U: [ 'X.X', 'X.X', 'X.X', 'X.X', 'XXX' ],
    S: [ 'XXX', 'X..', 'XXX', '..X', 'XXX' ]
}

/**
 * The middle of the island. NEXXUS in lights, and a lamp that turns day and night.
 * The lights ignore the fog: they show the way from far away.
 */
export class Lighthouse
{
    constructor()
    {
        this.game = Game.getInstance()
        this.group = new THREE.Group()
        this.group.position.set(LIGHTHOUSE.x, 0, LIGHTHOUSE.z)
        this.game.scene.add(this.group)
        this.time = uniform(0)
        this.power = uniform(0.5)
        this.setTower()
        this.setName()
        this.setLights()
        this.game.ticker.events.on('tick', () => { this.update() }, 10)
    }

    setTower()
    {
        const radius = (y) => 2.5 - y * 0.085
        const parts = [
            tube(3.7, 4.3, 0.9, 12, STONE, [ 0, 0.4, 0 ]), tube(3.1, 3.3, 0.5, 12, '#d8c9ff', [ 0, 1.05, 0 ]),
            ...[ 0, 1, 2, 3, 4 ].map(i => tube(radius(i * 2.1 + 3.1), radius(i * 2.1 + 1), 2.1, 20, i % 2 ? CREAM : RED, [ 0, i * 2.1 + 2.05, 0 ])),
            // Door and windows
            box(0.4, 1.9, 1.2, DARK, [ - 2.35, 2, 0 ]), box(0.5, 0.25, 1.6, CREAM, [ - 2.4, 3.05, 0 ]),
            ...[ [ 4.4, 0.9 ], [ 4.4, 3.8 ], [ 10.7, 2.6 ] ].map(([ y, a ]) => box(0.3, 0.9, 0.6, '#ffd98a', [ Math.cos(a) * radius(y), y, - Math.sin(a) * radius(y) ], [ 0, a, 0 ])),
            // Gallery
            tube(2.35, 1.7, 0.8, 20, CREAM, [ 0, LAMP - 2, 0 ]), tube(2.5, 2.5, 0.22, 20, DARK, [ 0, LAMP - 1.55, 0 ]),
            part(new THREE.TorusGeometry(2.4, 0.06, 5, 24), DARK, [ 0, LAMP - 0.7, 0 ], [ Math.PI / 2, 0, 0 ]),
            ...Array.from({ length: 12 }, (_, i) => tube(0.05, 0.05, 0.9, 5, DARK, [ Math.cos(i * 0.5236) * 2.4, LAMP - 1.1, Math.sin(i * 0.5236) * 2.4 ])),
            ...Array.from({ length: 6 }, (_, i) => tube(0.08, 0.08, 2.4, 5, DARK, [ Math.cos(i * 1.047) * 1.35, LAMP - 0.2, Math.sin(i * 1.047) * 1.35 ])),
            part(new THREE.ConeGeometry(1.9, 1.7, 12), RED, [ 0, LAMP + 1.8, 0 ]), ball(0.26, '#ffc53d', [ 0, LAMP + 2.8, 0 ])
        ]
        const material = new MeshDefaultMaterial({ colorNode: attribute('color', 'vec3'), hasWater: false, hasLightBounce: false })
        this.tower = new THREE.Mesh(mergeGeometries(parts), material)
        this.tower.castShadow = this.tower.receiveShadow = true
        this.group.add(this.tower)
        this.game.objects.add(null, {
            type: 'fixed', position: new THREE.Vector3(LIGHTHOUSE.x, 6, LIGHTHOUSE.z), friction: 0.5,
            colliders: [ { shape: 'cylinder', parameters: [ 6, 2.7 ], category: 'object' }, { shape: 'cylinder', parameters: [ 0.6, 4 ], position: { x: 0, y: - 5.5, z: 0 }, category: 'object' } ]
        })
    }

    // On both sides of the tower: to the first island, and to the airfield
    setName()
    {
        const cells = [], size = 0.52, away = 2.95
        let columns = 0
        const placed = []
        for(const letter of 'NEXXUS')
        {
            const rows = LETTERS[letter]
            placed.push([ rows, columns ])
            columns += rows[0].length + 1
        }
        columns--
        const turns = [ - 0.93, - 0.93 + Math.PI ]
        for(const turn of turns)
            for(const [ rows, start ] of placed)
                rows.forEach((row, y) => [ ...row ].forEach((cell, x) =>
                {
                    if(cell === 'X')
                        cells.push(new THREE.PlaneGeometry(size, size).translate((start + x - (columns - 1) / 2) * size, 9.2 - y * size, away).rotateY(turn))
                }))
        const geometry = mergeGeometries(cells)
        geometry.deleteAttribute('uv')
        const material = new THREE.MeshBasicNodeMaterial()
        const wave = sin(positionWorld.x.add(positionWorld.z).mul(0.5).add(positionWorld.y.mul(0.6)).sub(this.time.mul(2.4)))
        material.colorNode = mix(vec3(0.12, 1.15, 1.45), vec3(1.7, 0.14, 0.85), wave.mul(0.5).add(0.5))
        this.name = new THREE.Mesh(geometry, material)
        this.group.add(this.name)

        // Flat, so the back of the far one never shows. Dark board behind, with a line of light
        const width = columns * size + 1.1, height = 5 * size + 1.1, middle = 9.2 - 2 * size
        const board = new THREE.Mesh(mergeGeometries(turns.map(turn => box(width, height, 0.25, '#241c33').translate(0, middle, away - 0.24).rotateY(turn))), this.tower.material)
        const frame = new THREE.Mesh(mergeGeometries(turns.flatMap(turn => [
            ...[ - 1, 1 ].map(side => new THREE.PlaneGeometry(width, 0.12).translate(0, middle + side * height / 2, away - 0.2).rotateY(turn)),
            ...[ - 1, 1 ].map(side => new THREE.PlaneGeometry(0.12, height).translate(side * width / 2, middle, away - 0.2).rotateY(turn))
        ])), material)
        this.group.add(board, frame)
    }

    // A lamp that turns: two soft beams in the air, and real light on all that they pass (see MeshDefaultMaterial)
    setLights()
    {
        const length = 66
        const cone = (from, to, turn) => new THREE.CylinderGeometry(to, from, length, 20, 1, true).translate(0, length / 2, 0).rotateZ(- Math.PI / 2 - 0.13).rotateY(turn)
        const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })
        const toCamera = cameraPosition.sub(positionWorld)
        const along = positionLocal.xz.length().div(length).clamp(0, 1)
        // No edge, and never a veil in front of the camera
        const soft = normalWorld.dot(toCamera.normalize()).abs().pow(1.6)
        material.colorNode = vec3(1, 0.86, 0.56).mul(1.25)
        material.opacityNode = soft.mul(along.oneMinus().pow(1.5)).mul(toCamera.length().smoothstep(10, 32)).mul(this.power).mul(0.42)
        this.beams = new THREE.Mesh(mergeGeometries([ 0, Math.PI ].flatMap(turn => [ cone(0.5, 5, turn), cone(0.3, 2.2, turn) ])), material)
        this.beams.position.y = LAMP
        this.beams.frustumCulled = false
        this.beams.renderOrder = 5
        this.group.add(this.beams)

        const lamp = new THREE.MeshBasicNodeMaterial()
        lamp.colorNode = color('#ffe7a8').mul(2.2)
        const bulb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.75, 2), lamp)
        bulb.position.y = LAMP
        this.group.add(bulb)

        // The glow of the lamp. It flashes when a beam looks at you
        const glow = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
        const shine = uv().sub(0.5).length().mul(2).oneMinus().clamp(0, 1)
        glow.colorNode = vec3(1, 0.88, 0.6).mul(1.4)
        glow.opacityNode = shine.pow(3).mul(this.power.mul(0.7).add(0.2))
        this.glow = new THREE.Sprite(glow)
        this.glow.position.y = LAMP
        this.glow.renderOrder = 6
        this.group.add(this.glow)
    }

    update()
    {
        const { ticker, view, dayCycles, terrain, lighting } = this.game
        const delta = Math.min(ticker.delta, 0.05)
        this.time.value += delta

        // One turn in fourteen seconds
        const angle = this.time.value * 0.45
        this.beams.rotation.y = angle % (Math.PI * 2)
        lighting.beamDirection.value.set(Math.cos(angle), - Math.sin(angle))

        // Stronger in the dark
        const { place, camera } = view
        const isDark = dayCycles.intervalEvents.get('night')?.inInterval || terrain.getBiome(place.x, place.z).city > 0.5
        this.power.value += ((isDark ? 1 : 0.5) - this.power.value) * Math.min(1, delta)
        lighting.beamPower.value = this.power.value ** 2 * 1.5

        const x = camera.position.x - LIGHTHOUSE.x, z = camera.position.z - LIGHTHOUSE.z
        // The high camera of a rider in front of the visitor wall is where the lamp is: never look out from the inside
        this.group.visible = Math.hypot(x, z) > 5 || camera.position.y > LAMP + 5
        const facing = Math.abs(x * Math.cos(angle) - z * Math.sin(angle)) / Math.max(1, Math.hypot(x, z))
        this.glow.scale.setScalar(5 + 13 * facing ** 60)
    }
}
