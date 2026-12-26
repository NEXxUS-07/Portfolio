import { Frames } from '../../data/frames.js'

const PARTS = [ [ 3, 'Input' ], [ 4, 'Physics' ], [ 14, 'World' ], [ 20, 'Camera' ], [ 21, 'Culling' ], [ 998, 'Late' ], [ Infinity, 'Drawing' ] ]

/**
 * Watches the ride without costing one: a few numbers for each image. The parts of an image and the graphics chip are only measured
 * while somebody looks at them
 */
export class Monitor
{
    constructor(core)
    {
        this.core = core
        this.game = core.game
        this.frames = new Frames()
        this.long = { count: 0, time: 0, worst: 0 }
        this.isDetailed = false
        this.parts = Object.fromEntries(PARTS.map(([ , name ]) => [ name, 0 ]))
        this.gpu = null
        this.memory = []
        try
        {
            new PerformanceObserver((list) =>
            {
                for(const { duration } of list.getEntries())
                {
                    this.long.count++
                    this.long.time += duration
                    this.long.worst = Math.max(this.long.worst, duration)
                }
            }).observe({ type: 'longtask' })
        }
        catch(error) { this.long = null }           // Only some browsers tell
    }

    begin()
    {
        this.start = performance.now()
    }

    end()
    {
        const now = performance.now(), gap = now - (this.last ?? now), { quality, reveal, worlds } = this.game
        this.last = now
        if(!gap || gap > 1000 || reveal?.step !== 2 || worlds?.isCovered)
            return
        const work = now - this.start
        this.frames.add(gap, work, (quality.rhythm || quality.period || 1 / 60) * 1000)
        if(now - (this.looked ?? 0) > 5000)
        {
            this.looked = now
            this.lookAtMemory(now)
        }
        this.isDetailed && this.readGpu()
    }

    // Time of one order of the ticker, while the page is open
    addPart(order, time)
    {
        const [ , name ] = PARTS.find(([ to ]) => order < to)
        this.parts[name] += (time - this.parts[name]) * 0.05
    }

    setDetailed(isDetailed)
    {
        this.isDetailed = isDetailed
        const { backend } = this.game.rendering.renderer
        // Asked of the graphics chip itself, where it can answer
        const canTell = backend.isWebGPUBackend ? backend.hasFeature('timestamp-query') : !!backend.disjoint
        this.canGpu = canTell
        backend.trackTimestamp = isDetailed && canTell
        this.gpu = null
    }

    async readGpu()
    {
        if(!this.canGpu || this.isReading)
            return
        this.isReading = true
        try
        {
            const time = await this.game.rendering.renderer.resolveTimestampsAsync('render')
            if(time > 0 && time < 1000)
                this.gpu = this.gpu === null ? time : this.gpu + (time - this.gpu) * 0.1
        }
        catch(error)
        {
            this.core.errors.add('gpu timing', error)
            this.canGpu = false
            this.game.rendering.renderer.backend.trackTimestamp = false
        }
        this.isReading = false
    }

    get heap()
    {
        const { memory } = performance
        return memory ? { used: memory.usedJSHeapSize / 1048576, limit: memory.jsHeapSizeLimit / 1048576 } : null
    }

    // The last ten minutes, and a word when it comes near what the browser gives
    lookAtMemory(now)
    {
        const { heap } = this, { memory } = this.game.rendering.renderer.info
        this.memory.push([ Math.round(now / 1000), heap ? Math.round(heap.used) : null, memory.geometries, memory.textures ])
        if(this.memory.length > 120)
            this.memory.shift()
        if(heap && heap.used > heap.limit * 0.85)
            this.core.errors.add('memory', `${Math.round(heap.limit * 0.85)} MB of the page are in use`)
    }

    // All of it as plain numbers, for the page and the file
    getState()
    {
        const { game, core } = this, { renderer } = game.rendering, { info, backend } = renderer, { quality, load, physics, physicalVehicle: vehicle, world, viewport, worlds } = game, { trail } = world, round = (value, digits = 1) => Number.isFinite(value) ? + value.toFixed(digits) : null
        const numbers = Object.fromEntries(Object.entries(this.frames.getNumbers()).map(([ name, value ]) => [ name, round(value) ])), { car } = vehicle ?? {}
        return {
            time: new Date().toISOString(),
            frames: { ...numbers, dropped: this.frames.dropped, counted: this.frames.total, wanted: quality.isSteady ? 30 : quality.rate, screen: quality.hertz },
            time_ms: { calculation: numbers.work, graphics: round(this.gpu, 2), canMeasureGraphics: !!this.canGpu, parts: Object.fromEntries(Object.entries(this.parts).map(([ name, value ]) => [ name, round(value, 2) ])) },
            longTasks: this.long && { count: this.long.count, total: Math.round(this.long.time), worst: Math.round(this.long.worst) },
            picture: { draws: info.render.drawCalls, triangles: info.render.triangles, geometries: info.memory.geometries, textures: info.memory.textures, width: Math.round(viewport.width * viewport.pixelRatio), height: Math.round(viewport.height * viewport.pixelRatio), backend: backend.isWebGPUBackend ? 'WebGPU' : 'WebGL 2' },
            graphics: { preset: quality.preset, tier: quality.settings.name, sharpness: round(quality.scale, 2), details: load.level, limit: load.limit, heat: Math.round(load.heat), heatStep: load.warm.step, sharpWhenWarm: load.warm.sharp },
            physics: { steps: 60, stepsThisImage: game.ticker.steps.count, blend: game.ticker.steps.isEven ? 'one step for each image' : 'filled in between two steps', bodies: physics.world.bodies.len(), colliders: physics.world.colliders.len(), ...physics.reach.numbers },
            worker: { state: core.workers.state, done: core.workers.done, failed: core.workers.failed, last: Math.round(core.workers.time) },
            memory: this.heap ? { used: Math.round(this.heap.used), limit: Math.round(this.heap.limit) } : null,
            memoryOverTime: this.memory,
            place: { x: round(vehicle?.position.x), y: round(vehicle?.position.y), z: round(vehicle?.position.z), land: worlds.current?.item.name ?? worlds.getRing(vehicle.position.x, vehicle.position.z) ?? 'island', loaded: Object.values(worlds.items).filter(({ world }) => world).map(({ name }) => name), squares: worlds.current?.squares?.filter(({ mesh }) => mesh.visible).length ?? null, rain: round(game.weather.rain?.value, 2), night: round(game.dayCycles.progress, 2) },
            car: vehicle?.isTruck ? {
                speed: round(Math.abs(vehicle.forwardSpeed) * 7.2), gear: trail.gear, rpm: Math.round(trail.box?.rpm ?? 0), throttle: round(game.player.accelerating, 2), engine: round(car.force, 3), share: round(car.share, 2), slip: round(car.slip, 2),
                wheels: car.items.map(wheel => ({ inContact: wheel.inContact, slip: round(wheel.slip, 2), load: round(wheel.load, 2), length: round(wheel.length, 3), rest: round(wheel.rest, 3), spin: round(wheel.spin), on: wheel.inContact ? wheel.on ?? trail.kind ?? null : null }))
            } : null,
            drivetrain: vehicle?.isTruck && trail.box?.train ? trail.box.train.getNumbers(car.slip) : null,
            recovered: { ...core.guard.numbers },
            errors: core.errors.list.map(({ first, last, ...item }) => ({ ...item, last: new Date(last).toISOString() })),
            device: { cores: navigator.hardwareConcurrency, memory: navigator.deviceMemory ?? null, chip: load.chip ?? null, isMobile: quality.isMobile, pixels: devicePixelRatio, isIsolated: !!globalThis.crossOriginIsolated }
        }
    }
}
