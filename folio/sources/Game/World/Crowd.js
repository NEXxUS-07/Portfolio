import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Fn, abs, attribute, cos, float, fract, max, mix, normalWorld, positionLocal, select, sin, smoothstep, step, varying, vec3 } from 'three/tsl'
import { Game } from '../Game.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'
import { uniform } from '../utilities/uniform.js'

const SHIRTS = [ '#ff5a26', '#2f8bff', '#ffc52e', '#9b5cff', '#21c49a', '#ff5fa8', '#fff2dc', '#79cf3a', '#e8332b', '#33405e' ]
const SKINS = [ '#8a5538', '#d79a6c', '#f2c39b', '#5f3a28', '#b97a50' ]
const HAIRS = [ '#2b1c1a', '#5c3420', '#a8622c', '#e8b45a', '#1d1721', '#8d8794' ]
// What a corner belongs to: its colour, and how it moves
const SHIRT = 0, SKIN = 1, HAIR = 2, TROUSERS = 3, WHITE = 4
const BODY = 0, LEFT = 1, RIGHT = 2
// What somebody has: a cap, long hair, a flag, a scarf held up. "- 1" is for everybody
const ALL = - 1, SHORT = 0, CAP = 1, LONG = 2, FLAG = 3, SCARF = 4, BARE = 5       // BARE: everybody without a cap

/**
 * Fans on the stands. One geometry and one draw call for each block of seats: every person is four numbers, and the
 * shader moves them. They sit in the "cheer" of the race: waiting, clapping, and jumping with their arms up.
 */
export class Crowd
{
    constructor()
    {
        this.game = Game.getInstance()
        this.cheer = uniform(0.35)
        this.setMaterial()
        this.models = [ this.getPerson(true), this.getPerson(false) ]
    }

    // Close people have legs, hands, faces and a neck. Those in the back rows are a third of that
    getPerson(isClose)
    {
        const pieces = []
        const add = (geometry, paint, limb = BODY, wears = ALL) =>
        {
            const piece = geometry.index ? geometry.toNonIndexed() : geometry
            piece.deleteAttribute('uv')
            piece.computeVertexNormals()
            const count = piece.attributes.position.count
            piece.setAttribute('role', new THREE.Float32BufferAttribute(Array.from({ length: count }, () => [ paint, limb, wears ]).flat(), 3))
            pieces.push(piece)
        }
        const sides = isClose ? 6 : 5
        if(isClose)
            for(const side of [ - 1, 1 ])
            {
                add(new THREE.CylinderGeometry(0.085, 0.07, 0.62, 5, 1, true).translate(side * 0.1, 0.33, 0), TROUSERS)
                add(new THREE.BoxGeometry(0.12, 0.08, 0.24).translate(side * 0.1, 0.04, - 0.04), WHITE)
            }
        // Hips, chest and shoulders in one turned shape, flatter than wide
        const profile = isClose ? [ [ 0.165, 0.56 ], [ 0.175, 0.7 ], [ 0.225, 1.04 ], [ 0.19, 1.17 ], [ 0.07, 1.23 ] ] : [ [ 0.17, 0 ], [ 0.225, 1.05 ], [ 0.07, 1.23 ] ]
        add(new THREE.LatheGeometry(profile.map(([ x, y ]) => new THREE.Vector2(x, y)), sides).scale(1, 1, 0.68), SHIRT)
        if(isClose)
        {
            add(new THREE.CylinderGeometry(0.055, 0.06, 0.12, 5, 1, true).translate(0, 1.27, 0), SKIN)
            // A stripe on the shirt
            add(new THREE.CylinderGeometry(0.219, 0.212, 0.09, sides, 1, true).scale(1, 1, 0.7).translate(0, 0.93, 0), WHITE, BODY, SCARF)
            for(const side of [ - 1, 1 ])
                add(new THREE.PlaneGeometry(0.03, 0.045).rotateY(Math.PI).translate(side * 0.055, 1.44, - 0.147), HAIR)
        }
        add(isClose ? new THREE.SphereGeometry(0.145, 7, 4).scale(0.95, 1.1, 1).translate(0, 1.42, 0) : new THREE.IcosahedronGeometry(0.15).translate(0, 1.42, 0), SKIN)

        // Hair, or a cap in the colour of the shirt
        const top = (radius, down, depth = 0.02) => new THREE.SphereGeometry(radius, isClose ? 6 : 5, 2, 0, Math.PI * 2, 0, down).rotateX(0.32).translate(0, 1.43, depth)
        add(top(0.192, 1.62), HAIR, BODY, BARE)
        add(new THREE.BoxGeometry(0.27, 0.32, 0.09).translate(0, 1.27, 0.11), HAIR, BODY, LONG)
        add(top(0.19, 1.45, 0), SHIRT, BODY, CAP)
        if(isClose)
            add(new THREE.BoxGeometry(0.21, 0.025, 0.17).translate(0, 1.47, - 0.2), WHITE, BODY, CAP)

        // Arms hang from the shoulder, the shader turns them around it
        for(const [ side, limb ] of [ [ - 1, LEFT ], [ 1, RIGHT ] ])
        {
            add(new THREE.CylinderGeometry(0.058, 0.05, 0.3, isClose ? 4 : 3, 1, true).translate(side * 0.235, 0.97, 0), SHIRT, limb)
            add(new THREE.CylinderGeometry(0.045, 0.038, 0.28, isClose ? 4 : 3, 1, true).translate(side * 0.235, 0.69, 0), SKIN, limb)
            if(isClose)
                add(new THREE.OctahedronGeometry(0.065).translate(side * 0.235, 0.53, 0), SKIN, limb)
        }
        // The flag points down with the arm: it stands when the arm is up
        add(new THREE.CylinderGeometry(0.014, 0.014, 1.1, 3, 1, true).translate(0.235, 0.12, 0), WHITE, RIGHT, FLAG)
        for(const turn of [ 0, Math.PI ])
            add(new THREE.PlaneGeometry(0.72, 0.46, isClose ? 3 : 1, 1).rotateY(turn).translate(0.605, - 0.2, 0), SHIRT, RIGHT, FLAG)
        // A scarf between both hands, above the head
        for(const turn of [ 0, Math.PI ])
            for(const [ x, w, paint ] of [ [ 0, 0.36, WHITE ], [ - 0.3, 0.26, SHIRT ], [ 0.3, 0.26, SHIRT ] ])
                add(new THREE.PlaneGeometry(w, 0.15).rotateY(turn).translate(x, 1.86, - 0.02), paint, BODY, SCARF)
        return mergeGeometries(pieces)
    }

    setMaterial()
    {
        const role = attribute('role', 'vec3')
        const place = attribute('place', 'vec4')        // Feet, and a number of their own
        const looks = attribute('looks', 'vec4')        // Shirt, skin, hair as numbers, and what they have
        const own = place.w
        const time = this.game.ticker.elapsedScaledUniform.mul(0.5)

        const pick = (list, value) =>
        {
            let node = vec3(...new THREE.Color(list[0]).toArray())
            for(let i = 1; i < list.length; i++)
                node = select(value.greaterThan(i - 0.5), vec3(...new THREE.Color(list[i]).toArray()), node)
            return node
        }
        const paint = Fn(() =>
        {
            const shirt = pick(SHIRTS, looks.x), skin = pick(SKINS, looks.y), hair = pick(HAIRS, looks.z)
            const trousers = mix(vec3(0.03, 0.05, 0.13), vec3(0.32, 0.22, 0.13), step(0.6, fract(own.mul(7.3))))
            return select(role.x.lessThan(0.5), shirt, select(role.x.lessThan(1.5), skin, select(role.x.lessThan(2.5), hair, select(role.x.lessThan(3.5), trousers, vec3(0.95, 0.9, 0.82)))))
        })()

        this.material = new MeshDefaultMaterial({ colorNode: varying(paint), normalNode: normalWorld.add(vec3(0, 1.1, 0)).normalize(), hasWater: false, hasLightBounce: false, hasDropShadows: false })
        this.material.positionNode = Fn(() =>
        {
            const point = positionLocal.toVar()
            const beat = time.mul(own.mul(1.4).add(5.2)).add(own.mul(40))
            // Nobody cheers all the time: each has a mood that comes and goes, and a wave runs along the seats
            const mood = sin(time.mul(0.55).add(own.mul(63))).mul(0.5).add(0.5)
            const wave = smoothstep(0.93, 1, sin(place.x.mul(0.07).sub(time.mul(1.1)))).mul(smoothstep(0.3, 0.55, this.cheer))
            const joy = max(smoothstep(mood.mul(0.75), mood.mul(0.75).add(0.3), this.cheer), wave).toVar()
            const holds = looks.w.greaterThan(2.5)
            const up = select(looks.w.greaterThan(3.5), float(1), select(holds, max(joy, 0.75), joy)).toVar()

            // Arms: hanging, clapping in front, or above the head
            const isArm = step(0.5, role.y)
            const side = role.y.mul(2).sub(3)
            const claps = step(0.45, fract(own.mul(5.7))).mul(up.oneMinus())
            const swing = select(looks.w.greaterThan(3.5), sin(beat.mul(0.35)).mul(0.06), sin(beat).mul(0.26))
            const angle = mix(float(0.16), float(2.72).add(swing), up).mul(side)
            const arm = point.sub(vec3(side.mul(0.2), 1.12, 0)).toVar()
            // Flags move in the wind
            const cloth = step(2.5, role.z).mul(step(role.z, 3.5)).mul(max(abs(arm.x).sub(0.1), 0))
            arm.z.addAssign(sin(beat.mul(1.4).add(arm.x.mul(7))).mul(cloth).mul(0.28))
            const raised = vec3(arm.x.mul(cos(angle)).sub(arm.y.mul(sin(angle))), arm.x.mul(sin(angle)).add(arm.y.mul(cos(angle))), arm.z)
            // Clapping: forward and together
            const near = smoothstep(- 0.2, 0.9, sin(beat.mul(1.6)))
            const reach = arm.y.negate()
            const clapped = vec3(arm.x.sub(side.mul(reach).mul(mix(float(0.1), float(0.36), near))), reach.mul(- 0.42), reach.mul(- 0.82).add(arm.z))
            const turned = mix(raised, clapped, step(0.5, claps)).add(vec3(side.mul(0.2), 1.12, 0))
            point.assign(mix(point, turned, isArm))

            // Hide what this one does not have
            const has = select(role.z.lessThan(- 0.5), float(1), select(role.z.greaterThan(4.5), step(0.5, abs(looks.w.sub(CAP))), step(abs(role.z.sub(looks.w)), 0.5)))
            point.mulAssign(has)

            // Lean and jump
            const lean = sin(beat.mul(0.5)).mul(mix(float(0.025), float(0.09), up)).mul(point.y)
            const jump = max(sin(beat), 0).mul(joy).mul(0.34).add(wave.mul(0.25))
            const size = fract(own.mul(3.1)).mul(0.24).add(1.16)
            return point.mul(size).add(vec3(lean, jump, 0)).add(place.xyz)
        })()
    }

    /**
     * "people": [ x, y, z, isClose ], looking at - z before the turn of the block
     */
    addBlock(parent, people, random, { x = 0, y = 0, z = 0, turn = 0 } = {})
    {
        for(const isClose of [ true, false ])
        {
            const list = people.filter(person => person[3] === isClose)
            if(!list.length)
                continue
            const model = this.models[isClose ? 0 : 1]
            const geometry = new THREE.InstancedBufferGeometry()
            for(const name of [ 'position', 'normal', 'role' ])
                geometry.setAttribute(name, model.attributes[name])
            const places = [], looks = []
            const sphere = new THREE.Box3()
            for(const [ px, py, pz ] of list)
            {
                const what = random()
                places.push(px, py, pz, random())
                looks.push(Math.floor(random() * SHIRTS.length), Math.floor(random() * SKINS.length), Math.floor(random() * HAIRS.length), what < 0.36 ? SHORT : what < 0.62 ? CAP : what < 0.85 ? LONG : what < 0.93 ? FLAG : SCARF)
                sphere.expandByPoint(new THREE.Vector3(px, py + 1, pz))
            }
            geometry.setAttribute('place', new THREE.InstancedBufferAttribute(new Float32Array(places), 4))
            geometry.setAttribute('looks', new THREE.InstancedBufferAttribute(new Float32Array(looks), 4))
            geometry.instanceCount = list.length
            geometry.boundingSphere = sphere.getBoundingSphere(new THREE.Sphere())
            geometry.boundingSphere.radius += 2
            const mesh = new THREE.Mesh(geometry, this.material)
            mesh.position.set(x, y, z)
            mesh.rotation.y = turn
            parent.add(mesh)
        }
    }
}
