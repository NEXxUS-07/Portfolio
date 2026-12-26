import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { clamp } from '../utilities/maths.js'
import { withTint } from '../Worlds/Worlds.js'
import { box, part } from './Props.js'

const STORAGE_KEY = 'ride-flow'
const GOLD = 40                                 // On each map, and it stays found
const HOLD = 16                                 // Seconds a chain waits for the next good thing
const MOST = 10
const chance = (n, k) => { const v = Math.sin(n * 77.7 + k * 31.1) * 43758.5453; return v - Math.floor(v) }

// What counts, when a stretch of it was driven without damage: [ text, points, metres ]
const PARTS = {
    rock: [ 'Clean crawl', 60, 9 ], slickrock: [ 'Clean slickrock', 45, 11 ], logs: [ 'Over the logs', 60, 6 ], roots: [ 'Over the roots', 40, 7 ], mud: [ 'Through the mud', 50, 8 ], swamp: [ 'Through the swamp', 70, 8 ],
    water: [ 'Crossing', 60, 6 ], sand: [ 'Sand run', 40, 12 ], deepsand: [ 'Deep sand', 60, 10 ], ice: [ 'On ice', 60, 8 ], snow: [ 'Snow run', 40, 12 ], slope: [ 'Clean slope', 50, 10 ], leaves: [ 'Slippery leaves', 30, 12 ]
}
// One after the other, a little more each time around: [ what, amount, text ]
const GOALS = [
    [ 'gold', 2, 'Find gold wheels' ], [ 'clean', 120, 'Metres without damage' ], [ 'part', 3, 'Hard parts, clean' ], [ 'chain', 250, 'Points in one chain' ], [ 'climb', 2, 'Steep climbs' ],
    [ 'gold', 4, 'Find gold wheels' ], [ 'tilt', 2, 'Side slopes, no roll' ], [ 'times', 4, 'Reach a chain of' ], [ 'clean', 260, 'Metres without damage' ], [ 'air', 1, 'Soft landing' ], [ 'chain', 600, 'Points in one chain' ], [ 'part', 6, 'Hard parts, clean' ]
]
const RANKS = [ [ 0, 'Rookie' ], [ 3, 'Trail driver' ], [ 7, 'Crawler' ], [ 12, 'Rock master' ], [ 20, 'Expedition lead' ], [ 32, 'Legend' ] ]

/**
 * Good driving in a row, on all maps: each hard part without damage makes the chain longer and what comes next worth more, a hit takes
 * half of it. Gold wheels lie on the harder line, and there is always one small goal ahead. Nothing is lost by a break
 */
export class Flow
{
    constructor(trail)
    {
        this.trail = trail
        this.game = trail.game
        this.saved = { goal: 0, best: {}, gold: {} }
        try
        {
            const { goal, best, gold } = JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? {}
            this.saved.goal = clamp(Math.floor(Number(goal)) || 0, 0, 9999)
            for(const map of [ 'peak', 'amazon', 'safari', 'redrock' ])
            {
                this.saved.best[map] = clamp(Math.floor(Number(best?.[map])) || 0, 0, 1e7)
                this.saved.gold[map] = Array.isArray(gold?.[map]) ? gold[map].filter(i => Number.isInteger(i) && i >= 0 && i < GOLD) : []
            }
        }
        catch(error) {}
        for(const map of [ 'peak', 'amazon', 'safari', 'redrock' ])
            this.saved.gold[map] ??= []

        const element = this.element = document.createElement('div')
        element.className = 'flow'
        element.innerHTML = '<div class="chain"><b data-flow="times">x1</b><span data-flow="points">0</span><i><em data-flow="left"></em></i></div><div class="goal"><span data-flow="goal"></span><b data-flow="count"></b></div><div class="feat" data-flow="feat"></div>'
        trail.element.append(element)
        this.ui = {}
        for(const child of element.querySelectorAll('[data-flow]'))
            this.ui[child.dataset.flow] = child
        this.text = {}
        this.setGold()
        this.reset()
    }

    reset()
    {
        Object.assign(this, { points: 0, times: 1, left: 0, kind: null, metres: 0, clean: 0, air: 0, tilt: 0, climb: 0, count: 0, damage: this.trail.damage ?? 0, wasIn: null, total: 0, run: this.trail.run })
        this.got = new Set()
        this.element.classList.remove('is-chained')
    }

    save()
    {
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.saved)) } catch(error) {}
    }

    set(name, value)
    {
        if(this.text[name] !== value)
            this.ui[name].textContent = this.text[name] = value
    }

    get rank()
    {
        return RANKS.findLast(([ least ]) => this.saved.goal >= least)[1]
    }

    /**
     * The chain
     */
    feat(text, points, what = null)
    {
        this.times = Math.min(MOST, this.points ? this.times + 1 : 1)
        const amount = points * this.times
        this.points += amount
        this.left = HOLD
        const { feat } = this.ui
        feat.textContent = `${text}  +${amount}`
        feat.classList.remove('is-new')
        void feat.offsetWidth
        feat.classList.add('is-new')
        this.game.audio.groups.get('coin')?.play()
        this.game.haptics?.play('coin')
        what && this.push(what, 1)
        this.push('chain', this.points, true)
        this.push('times', this.times, true)
    }

    // The chain is over: its points become coins
    bank()
    {
        const { trail, points, times, saved, game } = this, { name } = trail.map
        if(!points)
            return
        this.points = 0
        this.times = 1
        this.total += points
        const coins = Math.ceil(points / 25), isBest = points > (saved.best[name] ?? 0)
        game.upgrades?.earn(coins)
        if(isBest)
        {
            const isFirst = !saved.best[name]
            saved.best[name] = points
            this.save()
            isFirst || trail.warn(`Best chain on this map: ${points} points`, 'good')
        }
        else if(times > 2)
            trail.warn(`Chain ${points}  +${coins} coins`, 'good')
    }

    // "isWhole": the value itself, not one more
    push(what, amount, isWhole = false)
    {
        const { saved, game, trail } = this, [ key, wanted, text ] = GOALS[saved.goal % GOALS.length], round = Math.floor(saved.goal / GOALS.length), most = this.most = [ 'air', 'times' ].includes(key) ? wanted + Math.min(4, round) : Math.round(wanted * (1 + round * 0.4))
        if(key !== what)
            return
        this.count = Math.min(most, isWhole ? Math.max(this.count, amount) : this.count + amount)
        if(this.count < most)
            return
        const before = this.rank, coins = 30 + Math.min(120, saved.goal * 6)
        saved.goal++
        this.count = 0
        this.save()
        game.upgrades?.earn(coins)
        game.haptics?.play('win')
        this.element.classList.remove('is-done')
        void this.element.offsetWidth
        this.element.classList.add('is-done')
        trail.warn(this.rank === before ? `Goal done: ${text.toLowerCase()}  +${coins} coins` : `New rank: ${this.rank}  +${coins} coins`, 'good')
    }

    /**
     * Gold wheels
     */
    setGold()
    {
        const { PI } = Math, parts = [ part(new THREE.TorusGeometry(0.34, 0.1, 8, 20), '#ffb21c'), part(new THREE.CylinderGeometry(0.1, 0.1, 0.12, 10), '#ff7a14', [ 0, 0, 0 ], [ PI / 2, 0, 0 ]) ]
        for(let i = 0; i < 3; i++)
            parts.push(box(0.6, 0.07, 0.06, '#ffd257', [ 0, 0, 0 ], [ 0, 0, i * PI / 3 ]))
        this.mesh = new THREE.InstancedMesh(withTint(mergeGeometries(parts), 1.9), this.game.world.biomes.material, 4)
        this.mesh.frustumCulled = false
        this.mesh.visible = false
        this.game.scene.add(this.mesh)
        this.object = new THREE.Object3D()
    }

    updateGold(delta)
    {
        const { trail, game, mesh, object, saved, got } = this, { metres, length, map } = trail, gap = length / GOLD
        let count = 0
        for(let i = Math.max(0, Math.floor((metres - 8) / gap - 0.5)); i < GOLD && (i + 0.5) * gap < metres + 62 && count < 4; i++)
        {
            const at = (i + 0.5) * gap
            if(at < trail.run.from + 14 || at > trail.run.to - 10 || got.has(i))
                continue
            const side = (chance(i, 1) > 0.5 ? 1 : - 1) * (0.7 + chance(i, 2) * 1.1), place = trail.getPlace(at, side)
            const y = place.y + 1.15 + Math.sin(game.ticker.elapsed * 2.4 + i) * 0.1, { position } = game.player
            if(Math.hypot(position.x - place.x, position.z - place.z) < 1.75 && Math.abs(position.y - y) < 2.4)
            {
                got.add(i)
                const list = saved.gold[map.name], isNew = !list.includes(i)
                game.world.effects.burst('spark', { x: place.x, y, z: place.z }, 10, 3.4, 3)
                this.feat(isNew ? `Gold wheel ${list.length + 1} of ${GOLD}` : 'Gold wheel', isNew ? 40 : 20, 'gold')
                if(isNew)
                {
                    list.push(i)
                    this.save()
                    if(list.length === GOLD)
                    {
                        game.upgrades?.earn(1000)
                        trail.warn(`All ${GOLD} gold wheels of this map!  +1000 coins`, 'good')
                    }
                }
                continue
            }
            object.position.set(place.x, y, place.z)
            object.rotation.set(0, game.ticker.elapsed * 1.7 + i, 0)
            object.updateMatrix()
            mesh.setMatrixAt(count++, object.matrix)
        }
        mesh.count = count
        mesh.visible = count > 0
        mesh.instanceMatrix.needsUpdate = count > 0
    }

    update(delta)
    {
        const { trail, game, element } = this, { run } = trail, { physicalVehicle: vehicle } = game
        const isOn = run?.state === 'running' && trail.truck.isOn && !game.party?.watch.isOn
        if(isOn !== this.isOn)
        {
            this.isOn = isOn
            element.classList.toggle('is-on', isOn)
            isOn || (this.mesh.visible = false)
        }
        if(this.run !== run)
        {
            this.points && run === null && game.upgrades?.earn(Math.ceil(this.points / 25), true)
            this.reset()
        }
        if(!isOn || trail.repair?.isOn)
            return
        if(trail.isTowing)
        {
            this.damage = trail.damage
            this.kind = this.wasIn = null
            return
        }
        // Damage breaks half of it
        const isHurt = trail.damage > this.damage + 0.004
        this.damage = trail.damage
        if(isHurt)
        {
            this.clean = 0
            const { count } = this
            GOALS[this.saved.goal % GOALS.length][0] === 'clean' && count && (this.count = 0)
            this.isHit = true
            this.tilt = this.climb = 0
            if(this.points)
            {
                this.points = Math.floor(this.points / 2)
                this.times = Math.max(1, Math.floor(this.times / 2))
                element.classList.remove('is-hit')
                void element.offsetWidth
                element.classList.add('is-hit')
            }
        }
        // Metres, only forwards
        const now = trail.metres, way = now - (this.far ?? now)
        if(way > 0.5 && way < 12 || Math.abs(way) >= 12)
        {
            if(way < 12)
            {
                this.clean += way
                this.push('clean', Math.floor(this.clean), true)
                this.metres += way
            }
            this.far = now
        }
        this.far ??= now
        const { kind } = trail
        if(kind !== this.kind)
        {
            const item = PARTS[this.kind]
            if(item && this.metres >= item[2] && !this.isHit && trail.aside < 6)
                this.feat(item[0], item[1], 'part')
            this.kind = kind
            this.metres = 0
            this.isHit = false
        }
        // Leaning, climbing, in the air
        const up = vehicle.upward.y, roll = Math.abs(Math.asin(clamp(getRight(vehicle).y, - 1, 1))), inAir = vehicle.wheels.inContactCount === 0
        this.tilt = roll > 0.36 && up > 0.4 && vehicle.xzSpeed > 0.3 ? this.tilt + delta : this.tilt > 1.4 && roll < 0.2 ? (this.feat('Held the slope', 45, 'tilt'), 0) : roll < 0.2 ? 0 : this.tilt
        this.climb = vehicle.forward.y > 0.27 && vehicle.forwardSpeed > 0.4 ? this.climb + delta : this.climb > 3.2 && vehicle.forward.y < 0.12 ? (this.feat('Up the climb', 45, 'climb'), 0) : vehicle.forward.y < 0.12 ? 0 : this.climb
        if(inAir)
            this.air += delta
        else
        {
            if(this.air > 0.3 && !isHurt && up > 0.7)
                this.feat('Soft landing', 40, 'air')
            this.air = 0
        }
        this.updateGold(delta)

        // A hard part takes its time: only on easy ground it runs out
        if(this.points && (this.left -= delta * (PARTS[kind] || trail.winch.isOn ? 0.3 : 1)) <= 0)
            this.bank()
        element.classList.toggle('is-hidden', trail.lesson?.element.hidden === false)
        element.classList.toggle('is-chained', this.points > 0)
        this.set('times', `x${this.times}`)
        this.set('points', String(this.points))
        const goal = GOALS[this.saved.goal % GOALS.length]
        this.push(null, 0)
        this.set('goal', goal[2])
        this.set('count', `${this.count}/${this.most}`)
        const share = Math.round(clamp(this.left / HOLD, 0, 1) * 50) / 50
        if(share !== this.share)
            this.ui.left.style.transform = `scaleX(${this.share = share})`
    }
}

const right = new THREE.Vector3()
const getRight = (vehicle) => right.set(0, 0, 1).applyQuaternion(vehicle.quaternion)
