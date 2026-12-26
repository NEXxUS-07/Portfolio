import * as THREE from 'three/webgpu'
import { clamp, smoothstep } from './utilities/maths.js'
import { MAPS } from '../data/offroad.js'

const ROWS = 229, HIGH = 1.25                    // Points from edge to edge, and how much higher than in the world
const LEAST = 90, NEAR = 260                     // Metres from the eye to the middle. The furthest shows all of the land, see getFit()
const FOV = 38

const VERTEX = `
attribute vec3 position; attribute vec2 more; uniform mat4 view; uniform float wide; varying vec2 place; varying float light; varying float line;
void main() { vec3 p = position; line = wide; light = more.x;
if(wide > 0.) { p.xz += more * wide; p.y += wide * .5 + 1.; }
place = position.xz; gl_Position = view * vec4(p, 1.); }`
const FRAGMENT = `
precision mediump float; uniform sampler2D map; uniform float size; uniform vec3 paint; uniform vec3 sea; varying vec2 place; varying float light; varying float line;
void main() { if(line > 0.) { gl_FragColor = vec4(paint, 1.); return; }
vec2 edge = abs(place) / size * 2.;
gl_FragColor = vec4(mix(texture2D(map, place / size + .5).rgb * light, sea, smoothstep(.86, .985, max(max(edge.x, edge.y), length(edge) * .93))), 1.); }`

/**
 * The map as a model of the land, seen from above and from the side. It has a small canvas of its own and only draws while the map is open.
 * Heights are those of ui/map/heights.png, a point every eight metres; the colours are the picture of the flat map
 */
export class Relief
{
    constructor(map)
    {
        this.map = map
        this.game = map.game
        this.camera = new THREE.PerspectiveCamera(FOV, 1, 5, 6000)
        this.turn = 0
        this.tilt = 0.72
        this.away = this.goal = NEAR
        this.most = 2400
        this.above = 1.1
        this.sea = [ 0.09, 0.14, 0.2 ]
        this.focus = new THREE.Vector3()
        this.point = new THREE.Vector3()
        this.canvas = document.createElement('canvas')
        this.canvas.className = 'relief'
        map.element.prepend(this.canvas)
        const card = this.card = document.createElement('div')
        card.className = 'here'
        card.innerHTML = '<canvas width="192" height="108"></canvas><div><b></b><span></span></div>'
        map.element.append(card)
        this.photo = card.firstChild.getContext('2d')
        // Right after the picture of the game was drawn: later its canvas is empty
        this.game.ticker.events.on('tick', () => { this.isWaiting && this.takePhoto() }, 998.5)
    }

    get size() { return this.game.terrain.whole.size }

    async load()
    {
        const image = await new THREE.ImageLoader().loadAsync('ui/map/heights.png?cb=1'), canvas = document.createElement('canvas')
        canvas.width = canvas.height = ROWS
        const context = canvas.getContext('2d', { willReadFrequently: true })
        context.drawImage(image, 0, 0, ROWS, ROWS)
        const { data } = context.getImageData(0, 0, ROWS, ROWS), { size } = this, step = size / (ROWS - 1), h = this.heights = Float32Array.from({ length: ROWS * ROWS }, (_, i) => data[i * 4] * 0.37 - 1)
        const points = this.points = new Float32Array(ROWS * ROWS * 5), index = this.index = new Uint16Array((ROWS - 1) ** 2 * 6)
        for(let j = 0, n = 0; j < ROWS; j++)
            for(let i = 0; i < ROWS; i++)
            {
                const at = j * ROWS + i, dx = h[at + (i < ROWS - 1 ? 1 : 0)] - h[at - (i ? 1 : 0)], dz = h[at + (j < ROWS - 1 ? ROWS : 0)] - h[at - (j ? ROWS : 0)]
                points.set([ i * step - size / 2, Math.max(0, h[at]) * HIGH, j * step - size / 2, clamp(1.06 - dx * 0.035 - dz * 0.02, 0.55, 1.45), 0 ], at * 5)
                if(h[at] > 0.4)
                    this.reach = Math.max(this.reach ?? 0, Math.hypot(i * step - size / 2, j * step - size / 2))
                if(i < ROWS - 1 && j < ROWS - 1)
                {
                    index.set([ at, at + ROWS, at + 1, at + 1, at + ROWS, at + ROWS + 1 ], n)
                    n += 6
                }
            }
    }

    // Height in the model at a place of the world
    getHeight(x, z)
    {
        const { size, heights } = this, { center } = this.game.terrain, u = clamp((x - center.x) / size + 0.5, 0, 0.9999) * (ROWS - 1), v = clamp((z - center.z) / size + 0.5, 0, 0.9999) * (ROWS - 1), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, at = j * ROWS + i
        return Math.max(0, (heights[at] * (1 - a) + heights[at + 1] * a) * (1 - b) + (heights[at + ROWS] * (1 - a) + heights[at + ROWS + 1] * a) * b) * HIGH
    }

    // False when this browser cannot: the flat map stays
    async open()
    {
        try
        {
            this.isOpen = true
            await (this.loading ??= this.load())
            if(!this.isOpen)
                return true
            const gl = this.gl = this.canvas.getContext('webgl', { antialias: true, powerPreference: 'low-power' })
            if(!gl)
                return false
            this.isReady || this.build(gl)
            this.isReady = true
            this.setFit()
            this.isStill = false
            this.isWaiting = true
            this.last = 0
            return true
        }
        catch(error)
        {
            console.warn('Map', error)
            this.loading = null
            return false
        }
    }

    close()
    {
        this.isOpen = this.isWaiting = false
    }

    build(gl)
    {
        const program = this.program = gl.createProgram()
        for(const [ kind, code ] of [ [ gl.VERTEX_SHADER, VERTEX ], [ gl.FRAGMENT_SHADER, FRAGMENT ] ])
        {
            const shader = gl.createShader(kind)
            gl.shaderSource(shader, code)
            gl.compileShader(shader)
            if(!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
                throw new Error(gl.getShaderInfoLog(shader))
            gl.attachShader(program, shader)
        }
        gl.bindAttribLocation(program, 0, 'position')
        gl.bindAttribLocation(program, 1, 'more')
        gl.linkProgram(program)
        gl.useProgram(program)
        this.at = Object.fromEntries([ 'view', 'wide', 'size', 'paint', 'sea' ].map(name => [ name, gl.getUniformLocation(program, name) ]))
        this.land = gl.createBuffer()
        gl.bindBuffer(gl.ARRAY_BUFFER, this.land)
        gl.bufferData(gl.ARRAY_BUFFER, this.points, gl.STATIC_DRAW)
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, this.index, gl.STATIC_DRAW)
        this.line = gl.createBuffer()
        this.texture = gl.createTexture()
        gl.bindTexture(gl.TEXTURE_2D, this.texture)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, new Uint8Array([ 60, 50, 60 ]))
        gl.enable(gl.DEPTH_TEST)
        gl.enableVertexAttribArray(0)
        gl.enableVertexAttribArray(1)
        this.points = this.index = null
        this.canvas.addEventListener('webglcontextlost', () => { this.isReady = false; this.isOpen = false; this.loading = null; this.map.setMode(false) })
    }

    // The picture of the flat map, by day or by night
    setPicture(image)
    {
        const { gl } = this
        if(!gl || this.picture === image.src || !image.complete || !image.naturalWidth)
            return
        this.picture = image.src
        // A power of two, so that it has smaller copies for further away
        const canvas = document.createElement('canvas'), wide = canvas.width = canvas.height = Math.min(2048, gl.getParameter(gl.MAX_TEXTURE_SIZE))
        const context = canvas.getContext('2d')
        context.drawImage(image, 0, 0, wide, wide)
        // The open sea goes on where the picture ends, by day and by night
        const corner = context.getImageData(4, 4, 1, 1).data
        this.sea = [ corner[0] / 255, corner[1] / 255, corner[2] / 255 ]
        this.map.element.style.setProperty('--sea', `rgb(${corner[0]}, ${corner[1]}, ${corner[2]})`)
        gl.bindTexture(gl.TEXTURE_2D, this.texture)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, canvas)
        gl.generateMipmap(gl.TEXTURE_2D)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
        this.isStill = false
    }

    // The trail as a ribbon: each point twice, with the way to its side
    setTrail()
    {
        const { trail } = this.game.world, { gl } = this, points = trail?.points, isHere = trail && (trail.run || this.game.worlds.current?.item.name === trail.map.name)
        const name = isHere && points ? trail.map.name : null
        if(name === this.trail)
            return
        this.trail = name
        this.count = 0
        if(!name)
            return
        const { center } = this.game.terrain, list = [], step = 3
        for(let i = 0; i < points.length; i += step)
        {
            const a = points[Math.max(0, i - step)], b = points[Math.min(points.length - 1, i + step)], long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, [ x, z ] = points[i]
            for(const side of [ - 1, 1 ])
                list.push(x - center.x, this.getHeight(x, z), z - center.z, - (b[1] - a[1]) / long * side, (b[0] - a[0]) / long * side)
        }
        gl.bindBuffer(gl.ARRAY_BUFFER, this.line)
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(list), gl.STATIC_DRAW)
        this.count = list.length / 5
    }

    zoomBy(by)
    {
        this.goal = clamp(this.goal / by, LEAST, this.most)
        this.isStill = false
    }

    rotate(x, y)
    {
        this.turn -= x * 3.2
        this.tilt = clamp(this.tilt + y * 1.8, 0.32, 1.45)
        this.isStill = false
    }

    get isWide() { return this.goal > this.most * 0.45 }

    // Between the ride and the whole map
    setWide(isWide)
    {
        this.goal = isWide ? this.most : NEAR
        this.isStill = false
    }

    // From how far all of the land just fills the window, however wide or high that is
    setFit()
    {
        const { canvas, reach = 880 } = this, wasMost = this.goal > this.most * 0.98, w = canvas.clientWidth, h = canvas.clientHeight
        if(!w || !h || this.fitted === `${w} ${h}`)
            return
        this.fitted = `${w} ${h}`
        // How steep it looks down on all of it: more from the side where the window is wide
        const above = this.above = clamp(1.36 - (w / h - 1) * 0.42, 0.98, 1.36)
        const eye = new THREE.PerspectiveCamera(FOV, w / h, 1, 20000), point = new THREE.Vector3()
        const isIn = (away) =>
        {
            eye.position.set(0, Math.sin(above) * away, Math.cos(above) * away)
            eye.lookAt(0, 0, 0)
            eye.updateMatrixWorld()
            for(let i = 0; i < 24; i++)
            {
                point.set(Math.cos(i * Math.PI / 12) * reach, 0, Math.sin(i * Math.PI / 12) * reach).project(eye)
                if(point.z > 1 || Math.abs(point.x) > 0.97 || Math.abs(point.y) > 0.97)
                    return false
            }
            return true
        }
        let from = 400, to = 9000
        while(to - from > 5)
        {
            const middle = (from + to) / 2
            isIn(middle) ? to = middle : from = middle
        }
        this.most = to
        this.goal = wasMost ? to : Math.min(this.goal, to)
        this.isStill = false
    }

    // Where a place of the world is in the window: parts of it from the left and the top, and whether it can be seen
    project(x, z, up = 0)
    {
        const { center } = this.game.terrain, { point } = this
        point.set(x - center.x, this.getHeight(x, z) + up, z - center.z).project(this.camera)
        return { x: point.x / 2 + 0.5, y: 0.5 - point.y / 2, isSeen: point.z < 1 && Math.abs(point.x) < 1.02 && Math.abs(point.y) < 1.02 }
    }

    // Null between two pictures, true when something moved. Friends move without it
    update(delta)
    {
        const { gl, camera, canvas, game } = this
        if(!this.isReady || !this.isOpen)
            return null
        // Thirty pictures a second are enough for a map
        this.last += delta
        if(this.last < 0.03)
            return null
        const passed = this.last
        this.last = 0
        this.setPicture(this.map.texture.element)
        this.setTrail()
        this.setFit()
        const { x, z } = game.view.place, { center } = game.terrain, wide = smoothstep(this.away, this.most * 0.28, this.most * 0.85)
        this.away += (this.goal - this.away) * (1 - Math.exp(- passed * 7))
        const px = (x - center.x) * (1 - wide), pz = (z - center.z) * (1 - wide), py = this.getHeight(x, z) * (1 - wide)
        const key = [ px, pz, py, this.away, this.turn, this.tilt, canvas.clientWidth, this.trail ].map(value => typeof value === 'number' ? value.toFixed(2) : value).join()
        if(key === this.key && this.isStill)
            return false
        this.key = key
        this.isStill = true
        const density = Math.min(1.5, devicePixelRatio || 1), w = Math.round(canvas.clientWidth * density), h = Math.round(canvas.clientHeight * density)
        if(!w || !h)
            return null
        if(canvas.width !== w || canvas.height !== h)
        {
            canvas.width = w
            canvas.height = h
        }
        // From further away more from above
        const tilt = Math.max(this.tilt, wide * this.above), flat = Math.cos(tilt) * this.away
        this.focus.set(px, py, pz)
        camera.aspect = w / h
        camera.near = this.away * 0.05
        camera.far = this.away * 3 + 1500
        camera.position.set(px + Math.sin(this.turn) * flat, py + Math.sin(tilt) * this.away, pz + Math.cos(this.turn) * flat)
        // Never below a hill
        camera.position.y = Math.max(camera.position.y, this.getHeight(camera.position.x + center.x, camera.position.z + center.z) + 20)
        camera.lookAt(this.focus)
        camera.updateProjectionMatrix()
        camera.updateMatrixWorld()
        const view = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
        gl.viewport(0, 0, w, h)
        gl.clearColor(...this.sea, 1)
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
        gl.uniform3f(this.at.sea, ...this.sea)
        gl.uniformMatrix4fv(this.at.view, false, view.elements)
        gl.uniform1f(this.at.size, this.size)
        const bind = (buffer) => { gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12) }
        gl.uniform1f(this.at.wide, 0)
        bind(this.land)
        gl.drawElements(gl.TRIANGLES, (ROWS - 1) ** 2 * 6, gl.UNSIGNED_SHORT, 0)
        if(this.count)
        {
            bind(this.line)
            for(const [ width, colour ] of [ [ 0.0085, [ 0.11, 0.09, 0.13 ] ], [ 0.0052, [ 1, 1, 1 ] ] ])
            {
                gl.uniform1f(this.at.wide, clamp(this.away * width, 1, width * 1200))
                gl.uniform3f(this.at.paint, ...colour)
                gl.drawArrays(gl.TRIANGLE_STRIP, 0, this.count)
                gl.clear(gl.DEPTH_BUFFER_BIT)
            }
        }
        return true
    }

    // What the game shows right now, small, and the name of the place
    takePhoto()
    {
        this.isWaiting = false
        const { game, photo, card } = this, from = game.rendering.renderer.domElement
        try
        {
            const k = Math.max(192 / from.width, 108 / from.height), w = 192 / k, h = 108 / k
            photo.drawImage(from, (from.width - w) / 2, (from.height - h) / 2, w, h, 0, 0, 192, 108)
        }
        catch {}
        const { trail } = game.world, map = trail?.run && MAPS[trail.map.name], [ title, text ] = card.querySelectorAll('b, span')
        title.textContent = map ? map.title : game.miniMap?.label.textContent || 'You are here'
        text.textContent = map ? `${map.stages.find(({ to }) => trail.metres < to)?.name ?? map.top} · ${(trail.metres / 1000).toFixed(1)} of ${(trail.length / 1000).toFixed(1)} km` : 'You are here'
    }
}
