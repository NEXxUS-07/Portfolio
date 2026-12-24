import * as THREE from 'three/webgpu'
import { Game } from './Game.js'
import projects from '../data/projects.js'
import { clamp, lerp } from './utilities/maths.js'

const wrap = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle))
const smooth = (t) => t * t * (3 - 2 * t)
const LENGTH = 60

// The way, from the start to the contact links. Found by looking for free ground in the world
const PATH = [ [ 39.5, 37.8 ], [ 39.6, 34 ], [ 39.4, 30.4 ], [ 38.8, 27 ], [ 37.8, 24 ], [ 36.8, 21.4 ], [ 36, 19.4 ], [ 35.4, 17.8 ], [ 32, 18 ], [ 28, 18.2 ], [ 24, 18.2 ], [ 20.6, 18.2 ], [ 19.2, 16.4 ], [ 20.4, 14.4 ], [ 23, 12.6 ], [ 25.6, 10.6 ], [ 26.6, 8 ], [ 26.8, 4 ], [ 27, 0 ], [ 27.4, - 4 ], [ 27.6, - 8 ], [ 26.8, - 11.4 ], [ 25.8, - 13.8 ] ]

// Seconds and point of the way. Between two of them the bike speeds up and slows down
const STEPS = [ [ 0, 0 ], [ 1.2, 0 ], [ 6.5, 7 ], [ 22, 7 ], [ 25, 12 ], [ 32.5, 12 ], [ 35, 16 ], [ 48, 20 ], [ 50, 22 ], [ LENGTH, 22 ] ]

// Seconds, then the camera: angle from the back of the bike, height, distance
const VIEWS = [ [ 0, 2.5, 1.3, 7 ], [ 3, 0.35, 1.24, 9 ], [ 7, - 0.5, 1.2, 10 ], [ 22, 0.75, 1.16, 11 ], [ 25, 0.5, 1.2, 9.5 ], [ 32.5, - 0.8, 1.2, 9.5 ], [ 36, - 0.45, 1.12, 9.5 ], [ 48, 0.5, 1.12, 9.5 ], [ 51, 0.6, 1.2, 10 ], [ LENGTH, 2.2, 1.25, 8.5 ] ]

const TEXTS = {
    'SkinFair AI': [ 'Skin analysis for web, desktop and Android. 77.4% balanced accuracy on 1,503 held-out images, checked across skin types.', 'PyTorch · FastAPI · React · Electron' ],
    'NEXXSNAP': [ 'Chrome extension that edits and redacts screenshots locally, and exports PDF, PNG and HTML.', 'JavaScript · PDF · HTML' ],
    'WiFi Monitoring & Security Testing': [ 'Finds devices, analyses traffic and watches DNS on a network, for authorised testing.', 'Python · Scapy · ARP · DNS' ],
    'Steganography & Web Security': [ 'Utilities for information gathering, vulnerability scanning and penetration tests.', 'Python · Web security' ]
}
const CAREER = [
    [ '2017 – 2019', 'SSLC', 'Vivekananda English Medium School, Puttur' ],
    [ '2019 – 2021', 'Pre-University', 'Vivekananda PU College, Puttur' ],
    [ '2021 – 2024', 'Diploma in Computer Science', 'Vivekananda Polytechnic College, Puttur' ],
    [ 'Jan – Mar 2024', 'Full Stack Intern', 'Zephyr Technologies, Mangalore. Best Intern award' ],
    [ '2024 – 2027', 'B.Tech, Information Science', 'NMAM Institute of Technology, Nitte' ],
    [ 'May – Aug 2025', 'Ethical Hacking with AI Intern', 'Internshala Trainings, remote' ]
]
const SKILLS = [
    [ 'Development', 'Python, Java, JavaScript, React, Node.js, FastAPI' ],
    [ 'AI and machine learning', 'PyTorch, Transformers, ONNX, Grad-CAM, SHAP' ],
    [ 'Security', 'OWASP Top 10, Burp Suite, Wireshark, Nmap, Scapy' ],
    [ 'Data', 'PostgreSQL, MongoDB, Docker, Linux, Git' ]
]

/**
 * One minute for people who don't want to play: the bike rides alone past the projects, the skills and the career,
 * and stops at the resume and the contact links.
 */
export class Tour
{
    constructor()
    {
        this.game = Game.getInstance()
        this.element = this.game.domElement.querySelector('.js-tour')
        this.bar = this.element.querySelector('.js-tour-bar')
        this.pauseButton = this.element.querySelector('.js-tour-pause')
        this.isActive = false
        this.progress = 0       // Of the camera
        this.eased = { turn: 0, phi: 1.2, radius: 9 }
        this.target = new THREE.Vector3()
        this.offset = new THREE.Vector3()
        this.dummy = new THREE.Object3D()
        this.setCards()

        this.game.inputs.addActions([ { name: 'tourPause', categories: [ 'tour' ], keys: [ 'Keyboard.Space' ] }, { name: 'tourClose', categories: [ 'tour' ], keys: [ 'Keyboard.Escape', 'Gamepad.circle' ] } ])
        this.game.inputs.events.on('tourPause', (action) => { if(action.active) this.pause(!this.isPaused) })
        this.game.inputs.events.on('tourClose', (action) => { if(action.active) this.game.ticker.wait(1, () => { this.close() }) })
        this.pauseButton.addEventListener('click', () => { this.pause(!this.isPaused) })
        this.element.querySelector('.js-tour-close').addEventListener('click', () => { this.close() })
        for(const button of this.game.domElement.querySelectorAll('[data-tour]'))
            button.addEventListener('click', () => { button.blur(); this.start() })
        this.game.menu.events.on('open', () => { this.close() })
        this.game.ticker.events.on('tick', () => { this.update() }, 2)
    }

    // For people in a hurry: a small button on the first screen
    showIntro(next)
    {
        this.introButton = this.game.domElement.querySelector('.js-intro-tour')
        this.introButton.classList.add('is-visible')
        this.introButton.addEventListener('click', () =>
        {
            this.isWanted = true
            next()
        }, { once: true })
    }

    leaveIntro()
    {
        this.introButton?.classList.remove('is-visible')
    }

    startAfterIntro()
    {
        if(this.isWanted)
            this.game.ticker.wait(2, () => { this.start() })
    }

    setCards()
    {
        const card = (from, to, name, html) => ({ from, to, name, html })
        this.cards = [
            card(0.6, 6.4, 'hello', '<h2>Kaushik DB</h2><p>Final-year B.Tech student in Information Science, graduating in 2027.</p><p class="tags">Looking for an entry-level role in software, AI or cybersecurity</p>'),
            ...projects.map((project, i) => card(6.6 + i * 4, 10.6 + i * 4, 'project', `<img src="projects/images/${project.images[0]}" alt=""><h2>${project.title.replace('&', '&amp;')}</h2><p>${TEXTS[project.title][0]}</p><p class="tags">${TEXTS[project.title][1]}</p>`)),
            card(24.4, 33.8, 'skills', `<h2>Skills</h2><dl>${SKILLS.map(([ name, list ]) => `<dt>${name}</dt><dd>${list}</dd>`).join('')}</dl>`),
            ...CAREER.map(([ years, title, place ], i) => card(34.4 + i * 2.4, 36.8 + i * 2.4, 'career', `<span class="years">${years}</span><h2>${title}</h2><p>${place}</p>`)),
            card(49.4, Infinity, 'contact', '<h2>Let\'s talk</h2><p>Thanks for riding along. Everything you need is here.</p><div class="links"><a class="main" href="/assets/Kaushik-DB.pdf" target="_blank" rel="noreferrer">Resume</a><a href="mailto:kaushikdb2004@gmail.com">Email</a><a href="https://www.linkedin.com/in/kaushikdb" target="_blank" rel="noreferrer">LinkedIn</a><a href="https://github.com/NEXxUS-07" target="_blank" rel="noreferrer">GitHub</a><a href="/reading.html">Read as a page</a><button class="js-tour-ride">Keep riding</button></div>')
        ]
        const parent = this.element.querySelector('.js-tour-cards')
        for(const item of this.cards)
        {
            item.element = document.createElement('div')
            item.element.className = `card ${item.name}`
            item.element.innerHTML = item.html
            item.element.inert = true
            parent.append(item.element)
        }
        this.element.querySelector('.js-tour-ride').addEventListener('click', () => { this.close() })
    }

    // The way needs the terrain
    setPath()
    {
        const { terrain } = this.game
        this.curve = new THREE.CatmullRomCurve3(PATH.map(([ x, z ]) => new THREE.Vector3(x, terrain.getHeight(x, z), z)), false, 'centripetal')
        this.curve.arcLengthDivisions = 400
        this.length = this.curve.getLength()
        const lengths = this.curve.getLengths(400)
        this.steps = STEPS.map(([ time, index ]) => [ time, lengths[Math.round(index / (PATH.length - 1) * 400)] ])
    }

    getDistance(time)
    {
        const { steps } = this
        const i = Math.max(1, steps.findIndex(step => step[0] >= time))
        const [ t0, d0 ] = steps[i - 1], [ t1, d1 ] = steps[i]
        return lerp(d0, d1, smooth(clamp((time - t0) / (t1 - t0), 0, 1)))
    }

    start()
    {
        const { reveal, view, world, player, notifications, menu, studio } = this.game
        if(this.isActive || this.game.worlds?.current || this.game.worlds?.isMoving)
            return
        if(reveal.step < 2)
            return
        if(view.chase.isRacing || world.arena?.mode)
        {
            menu.close()
            return notifications.show('<div class="top"><div class="title">Finish the game first</div></div><div class="bottom"><div class="description">The tour starts after it</div></div>', '', 2.5, null, 'tour')
        }
        menu.close()
        studio.close()
        const isThere = Math.hypot(player.position.x - PATH[0][0], player.position.z - PATH[0][1]) < 2
        if(isThere)
            this.begin()
        else
            player.respawn('landing', () => { this.game.ticker.wait(2, () => { this.begin() }) })
    }

    begin()
    {
        const { inputs, stick, view, dayCycles } = this.game
        if(!this.curve)
            this.setPath()
        this.isActive = true
        this.time = 0
        this.isBetween = false
        inputs.filters.clear()
        inputs.filters.add('tour')
        stick.release()
        stick.setHeld(null, false)
        for(const action of inputs.actions.values())
            if(action.active && action.categories.includes('wandering'))
            {
                action.active = false
                action.value = 0
                action.activeKeys.clear()
                inputs.events.trigger(action.name, [ action ])
            }
        for(const item of this.game.interactivePoints.items)
            item.group.visible = false
        view.chase.hasLeft = true
        dayCycles.override.start({ progress: 0.07 }, 1.5)
        this.element.classList.add('is-visible')
        this.pause(false)
        this.from = this.progress
        this.changed = performance.now()
        this.show()
    }

    pause(isPaused)
    {
        this.isPaused = isPaused
        this.element.classList.toggle('is-paused', isPaused)
        this.pauseButton.setAttribute('aria-label', isPaused ? 'Go on' : 'Pause')
    }

    close()
    {
        if(!this.isActive)
            return
        const { inputs, dayCycles } = this.game
        this.isActive = false
        this.from = this.progress
        this.changed = performance.now()
        this.element.classList.remove('is-visible')
        this.show(null)
        for(const item of this.game.interactivePoints.items)
            item.group.visible = true
        dayCycles.override.end(4)
        inputs.filters.clear()
        inputs.filters.add('wandering')
    }

    show(time = this.time)
    {
        for(const item of this.cards)
        {
            const isVisible = time !== null && time >= item.from && time < item.to
            if(isVisible === !!item.isVisible)
                continue
            item.isVisible = isVisible
            item.element.classList.toggle('is-visible', isVisible)
            item.element.inert = !isVisible
        }
    }

    // Before the physics: the bike has the speed that brings it to the right place
    update()
    {
        if(!this.isActive)
            return
        const { ticker, physicalVehicle: vehicle, player } = this.game
        const delta = Math.min(ticker.delta, 0.05)
        if(!this.isPaused)
            this.time = Math.min(LENGTH, this.time + delta)
        this.show()
        this.bar.style.transform = `scaleX(${this.time / LENGTH})`

        const u = clamp(this.getDistance(this.time) / this.length, 0, 1)
        const point = this.curve.getPointAt(u), way = this.curve.getTangentAt(Math.min(1, u + 0.004))
        const { body } = vehicle.chassis.physical
        const position = body.translation(), speed = body.linvel(), spin = body.angvel(), q = body.rotation()
        const push = (value) => clamp(value * 9, - 13, 13)
        const yaw = Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.x * q.x))
        const turn = wrap(Math.atan2(- way.z, way.x) - yaw)
        body.setLinvel({ x: push(point.x - position.x), y: speed.y, z: push(point.z - position.z) }, true)
        body.setAngvel({ x: spin.x * 0.9, y: clamp(turn * 6, - 4, 4), z: spin.z * 0.9 }, true)
        player.steering = clamp(turn * 1.5, - 1, 1)
    }

    // Called by View, once its own camera is placed
    apply(camera)
    {
        if(!this.isActive && this.progress === 0)
            return
        const { player, terrain, water, view, ticker } = this.game
        const { chase } = view
        const k = clamp((performance.now() - this.changed) / 1100, 0, 1)
        this.progress = lerp(this.from ?? 0, this.isActive ? 1 : 0, smooth(k))
        if(this.progress === 0)
            return

        const i = Math.max(1, VIEWS.findIndex(item => item[0] >= this.time))
        const a = VIEWS[i - 1], b = VIEWS[i]
        const t = smooth(clamp((this.time - a[0]) / (b[0] - a[0]), 0, 1))
        const isPortrait = camera.aspect < 1
        const theta = chase.yaw + lerp(a[1], b[1], t)
        const radius = lerp(a[3], b[3], t) * (isPortrait ? 1.35 : 1)
        this.offset.setFromSphericalCoords(radius, lerp(a[2], b[2], t), theta)
        this.target.copy(player.position)
        this.target.y += 0.6
        const room = chase.getRoom(this.target, this.offset, radius)
        this.room = (this.room ?? 1) + (room - (this.room ?? 1)) * Math.min(1, ticker.delta * 5)
        // The card covers a part of the screen
        if(isPortrait)
            this.target.y -= radius * 0.17
        else
        {
            this.target.x -= Math.cos(theta) * radius * 0.2 * this.room
            this.target.z += Math.sin(theta) * radius * 0.2 * this.room
        }
        const { dummy } = this
        dummy.position.copy(this.target).addScaledVector(this.offset, this.room)
        dummy.position.y = Math.max(dummy.position.y, Math.max(terrain.getHeight(dummy.position.x, dummy.position.z), water?.surfaceElevation ?? 0) + 0.6)
        dummy.up.set(0, 1, 0)
        dummy.lookAt(this.target)
        // Objects look with +z, cameras with - z
        dummy.rotateY(Math.PI)
        camera.position.lerp(dummy.position, this.progress)
        camera.quaternion.slerp(dummy.quaternion, this.progress)
    }
}
