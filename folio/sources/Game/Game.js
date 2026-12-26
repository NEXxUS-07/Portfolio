import { Rescue } from './Rescue.js'
import * as THREE from 'three/webgpu'

import { Debug } from './Debug.js'
import { Inputs } from './Inputs/Inputs.js'
import { Physics } from './Physics/Physics.js'
import { Rendering } from './Rendering.js'
import { ResourcesLoader } from './ResourcesLoader.js'
import { Ticker } from './Ticker.js'
import { Time } from './Time.js'
import { Player } from './Player.js'
import { View } from './View.js'
import { Viewport } from './Viewport.js'
import { World } from './World/World.js'
import { Tracks } from './Tracks.js'
// import { Monitoring } from './Monitoring.js'
import { Lighting } from './Ligthing.js'
import { Materials } from './Materials.js'
import { Objects } from './Objects.js'
import { Stick } from './Inputs/Stick.js'
import { Culling } from './Culling.js'
import { Fog } from './Fog.js'
import { DayCycles } from './Cycles/DayCycles.js'
import { Weather } from './Weather.js'
import { Resume } from './Resume.js'
import { Climate } from './Climate.js'
import { Noises } from './Noises.js'
import { Wind } from './Wind.js'
import { Terrain } from './Terrain.js'
import { Explosions } from './Explosions.js'
import { YearCycles } from './Cycles/YearCycles.js'
import { Server } from './Server.js'
import { Modals } from './Modals.js'
import { PhysicsVehicle } from './Physics/PhysicsVehicle.js'
import { PhysicsWireframe } from './Physics/PhysicsWireframe.js'
import { Zones } from './Zones.js'
import { Overlay } from './Overlay.js'
import { Tornado } from './Tornado.js'
import { InteractivePoints } from './InteractivePoints.js'
import { Respawns } from './Respawns.js'
import { Audio } from './Audio.js'
import { ClosingManager } from './ClosingManager.js'
import { RayCursor } from './RayCursor.js'
import { Water } from './Water.js'
import { Reveal } from './Reveal.js'
import { KonamiCode } from './KonamiCode.js'
import { Achievements } from './Achievements.js'
import { Notifications } from './Notifications.js'
import { Load } from './Load.js'
import { Quality } from './Quality.js'
import { Batches } from './Batches.js'
import { Readout } from './Readout.js'
import { Warmup } from './Warmup.js'
import { TurnPhone } from './TurnPhone.js'
import { Menu } from './Menu.js'
import { Title } from './Title.js'
import { PreRenderer } from './PreRenderer.js'
import { Options } from './Options.js'
import gsap from 'gsap'
import { Map } from './Map.js'
import { Core } from './Core/Core.js'
import { Stunts } from './Stunts.js'
import { Missions } from './Missions.js'
import { Garage } from './Garage.js'
import { Upgrades } from './Upgrades.js'
import { Friends } from './Friends.js'
import { FriendsTab } from './FriendsTab.js'
import { Daily } from './Daily.js'
import { Guide } from './Guide.js'
import { Layout } from './Inputs/Layout.js'
import { Tour } from './Tour.js'
import { Plane } from './Plane.js'
import { Worlds } from './Worlds/Worlds.js'
import { Radio } from './Radio.js'
import { Haptics } from './Haptics.js'
import { Studio } from './Studio.js'
import { Controls } from './Inputs/Controls.js'
import { MiniMap } from './MiniMap.js'
import { breathe } from './utilities/breathe.js'

export class Game
{
    static getInstance()
    {
        return Game.instance
    }

    constructor()
    {
        // Singleton
        if(Game.instance)
            return Game.instance

        Game.instance = this

        // Whatever fails before the start would leave an empty page
        this.init().catch((error) => { console.error(error); Rescue.start(error?.message) })
    }

    async getHeights(tries = 0)
    {
        try
        {
            const response = await fetch(`terrain/heights.bin?cb=11${tries ? `&again=${Date.now()}` : ''}`, { signal: AbortSignal.timeout(12000 * (tries + 1)) })
            if(!response.ok)
                throw new Error('No heights')
            return await response.arrayBuffer()
        }
        catch(error)
        {
            if(tries >= 2)
                throw error
            return this.getHeights(tries + 1)
        }
    }

    async init()
    {
        // Setup
        this.domElement = document.querySelector('.game')
        this.canvasElement = this.domElement.querySelector('.js-canvas')
        document.documentElement.classList.add('is-started')

        // First batch for intro
        this.core = new Core()
        this.scene = new THREE.Scene()
        this.debug = new Debug()
        this.resourcesLoader = new ResourcesLoader()
        this.quality = new Quality()
        this.server = new Server()
        this.ticker = new Ticker()
        this.load = new Load()
        this.time = new Time()
        this.dayCycles = new DayCycles()
        this.yearCycles = new YearCycles()
        this.inputs = new Inputs([], [ 'intro' ])
        this.audio = new Audio()
        this.notifications = new Notifications()
        this.rayCursor = new RayCursor()
        this.viewport = new Viewport(this.domElement)
        this.modals = new Modals()
        this.menu = new Menu()
        this.turnPhone = new TurnPhone()
        this.rendering = new Rendering()
        await this.rendering.setRenderer()

        const compressed = !!import.meta.env.VITE_COMPRESSED
        const compressedModelSuffix = compressed ? '-compressed' : ''
        const compressedTextureFormat = compressed ? 'textureKtx' : 'texture'
        const compressedTextureExtension = compressed ? 'ktx' : 'png'

        const cb = '?cb=1'
        this.resources = await this.resourcesLoader.load([
            [ 'respawnsReferencesModel',    `respawns/respawnsReferences${compressedModelSuffix}.glb${cb}`, 'gltf' ],
            [ 'behindTheSceneStarsTexture', `behindTheScene/stars.${compressedTextureExtension}${cb}`,      compressedTextureFormat, (resource) => { resource.colorSpace = THREE.SRGBColorSpace; resource.minFilter = THREE.NearestFilter; resource.magFilter = THREE.NearestFilter; resource.generateMipmaps = false; resource.wrapS = THREE.RepeatWrapping; resource.wrapT = THREE.RepeatWrapping; } ],
            [ 'soundTexture',               `intro/sound.${compressedTextureExtension}${cb}`,               compressedTextureFormat, (resource) => { resource.minFilter = THREE.LinearFilter; resource.magFilter = THREE.LinearFilter; resource.generateMipmaps = false; resource.repeat.x = 0.5; } ],
            [ 'paletteTexture',             `palette.${compressedTextureExtension}${cb}`,                   compressedTextureFormat, (resource) => { resource.minFilter = THREE.NearestFilter; resource.magFilter = THREE.NearestFilter; resource.generateMipmaps = false; resource.colorSpace = THREE.SRGBColorSpace; } ],

        ])
        this.respawns = new Respawns(import.meta.env.VITE_PLAYER_SPAWN || 'landing')
        this.view = new View()
        this.stick = new Stick()
        this.controls = new Controls()
        this.radio = new Radio()
        this.rendering.setPostprocessing()
        this.rendering.start()
        this.reveal = new Reveal()
        this.noises = new Noises()
        this.weather = new Weather()
        this.wind = new Wind()
        this.tracks = new Tracks()
        this.lighting = new Lighting()
        this.fog = new Fog()
        this.culling = new Culling()
        this.water = new Water()
        this.materials = new Materials()
        this.objects = new Objects()
        this.explosions = new Explosions()
        this.world = new World()

        // Load and init RAPIER
        const rapierPromise = import('@dimforge/rapier3d')

        const careerTexture = (resource) => { resource.flipY = false; resource.minFilter = THREE.LinearFilter; resource.magFilter = THREE.LinearFilter; resource.generateMipmaps = false; resource.wrapS = THREE.ClampToEdgeWrapping; resource.wrapT = THREE.ClampToEdgeWrapping; }

        // Load rest of resources
        const resourcesPromise = this.resourcesLoader.load(
            [
                [ 'foliageTexture',                        `foliage/foliageSDF.${compressedTextureExtension}${cb}`,                              compressedTextureFormat, (resource) => { resource.minFilter = THREE.NearestFilter; resource.magFilter = THREE.NearestFilter; resource.generateMipmaps = false; } ],
                [ 'bushesReferences',                      `bushes/bushesReferences${compressedModelSuffix}.glb${cb}`,                           'gltf' ],
                [ 'playgroundVisual',                      `playground/playgroundVisual${compressedModelSuffix}.glb${cb}`,                       'gltf' ],
                [ 'playgroundPhysical',                    `playground/playgroundPhysical${compressedModelSuffix}.glb${cb}`,                     'gltf' ],
                [ 'flowersReferencesModel',                `flowers/flowersReferences${compressedModelSuffix}.glb${cb}`,                         'gltf' ],
                [ 'bricksModel',                           `bricks/bricks${compressedModelSuffix}.glb${cb}`,                                     'gltf' ],
                [ 'fencesModel',                           `fences/fences${compressedModelSuffix}.glb${cb}`,                                     'gltf' ],
                [ 'benchesModel',                          `benches/benches${compressedModelSuffix}.glb${cb}`,                                   'gltf' ],
                [ 'explosiveCratesModel',                  `explosiveCrates/explosiveCrates${compressedModelSuffix}.glb${cb}`,                   'gltf' ],
                [ 'lanternsModel',                         `lanterns/lanterns${compressedModelSuffix}.glb${cb}`,                                 'gltf' ],
                [ 'bikeModel', this.quality.level === 1 ? 'bike/bike-lite.glb' : 'bike/bike.glb?cb=2', 'gltf' ],
                [ 'riderModel', this.quality.level === 1 ? 'bike/rider-lite.glb' : 'bike/rider.glb', 'gltf' ],
                [ 'rivalModel', 'bike/rival.glb', 'gltf' ],
                [ 'riderTexture', 'bike/rider.webp', 'texture', (resource) => { resource.flipY = false; resource.colorSpace = THREE.SRGBColorSpace; resource.anisotropy = 4 } ],
                [ 'bikeColorTexture', 'bike/color.webp?cb=1', 'texture', (resource) => { resource.flipY = false; resource.colorSpace = THREE.SRGBColorSpace; resource.anisotropy = 8 } ],
                [ 'bikeSurfaceTexture', 'bike/orm.webp?cb=1', 'texture', (resource) => { resource.flipY = false; resource.anisotropy = 4 } ],
                [ 'bikeDecalsTexture', 'bike/decals.webp?cb=1', 'texture', (resource) => { resource.flipY = false; resource.colorSpace = THREE.SRGBColorSpace; resource.anisotropy = 16 } ],
                [ 'terrainTexture', 'terrain/terrain-large.png?cb=10', 'texture', (resource) => { resource.flipY = false; resource.minFilter = THREE.LinearFilter; resource.magFilter = THREE.LinearFilter; resource.generateMipmaps = false } ],
                [ 'floorSlabsTexture',                     `floor/slabs.${compressedTextureExtension}`,                                     compressedTextureFormat, (resource) => { resource.wrapS = THREE.RepeatWrapping; resource.wrapT = THREE.RepeatWrapping; resource.minFilter = THREE.LinearFilter; resource.magFilter = THREE.LinearFilter; resource.generateMipmaps = false } ],
                [ 'birchTreesVisualModel',                 `birchTrees/birchTreesVisual${compressedModelSuffix}.glb${cb}`,                       'gltf' ],
                [ 'birchTreesReferencesModel',             `birchTrees/birchTreesReferences${compressedModelSuffix}.glb${cb}`,                   'gltf' ],
                [ 'oakTreesVisualModel',                   `oakTrees/oakTreesVisual${compressedModelSuffix}.glb${cb}`,                           'gltf' ],
                [ 'oakTreesReferencesModel',               `oakTrees/oakTreesReferences${compressedModelSuffix}.glb${cb}`,                                               'gltf' ],
                [ 'cherryTreesVisualModel',                `cherryTrees/cherryTreesVisual${compressedModelSuffix}.glb${cb}`,                     'gltf' ],
                [ 'cherryTreesReferencesModel',            `cherryTrees/cherryTreesReferences${compressedModelSuffix}.glb${cb}`,                 'gltf' ],
                [ 'sceneryModel',                          `scenery/scenery${compressedModelSuffix}.glb${cb}`,                                   'gltf' ],
                [ 'areasModel',                            `areas/areas${compressedModelSuffix}.glb?cb=2`,                                       'gltf' ],
                [ 'poleLightsModel',                       `poleLights/poleLights${compressedModelSuffix}.glb${cb}`,                             'gltf' ],
                [ 'whisperFlameTexture',                   `whispers/whisperFlame.${compressedTextureExtension}${cb}`,                           compressedTextureFormat, (resource) => { resource.minFilter = THREE.LinearFilter; resource.magFilter = THREE.LinearFilter; resource.generateMipmaps = false } ],
                [ 'satanStarTexture',                      `areas/satanStar.${compressedTextureExtension}${cb}`,                                 compressedTextureFormat, (resource) => { resource.minFilter = THREE.LinearFilter; resource.magFilter = THREE.LinearFilter; resource.generateMipmaps = false } ],
                [ 'tornadoPathReferencesModel',            `tornado/tornadoPathReferences${compressedModelSuffix}.glb${cb}`,                     'gltf' ],
                [ 'overlayPatternTexture',                 `overlay/overlayPattern.${compressedTextureExtension}${cb}`,                          compressedTextureFormat, (resource) => { resource.wrapS = THREE.RepeatWrapping; resource.wrapT = THREE.RepeatWrapping; resource.magFilter = THREE.NearestFilter; resource.minFilter = THREE.NearestFilter; resource.generateMipmaps = false } ],
                [ 'interactivePointsKeyIconCrossTexture',  `interactivePoints/interactivePointsKeyIconCross.${compressedTextureExtension}${cb}`, compressedTextureFormat, (resource) => { resource.minFilter = THREE.NearestFilter; resource.magFilter = THREE.NearestFilter; resource.generateMipmaps = false } ],
                [ 'interactivePointsKeyIconEnterTexture',  `interactivePoints/interactivePointsKeyIconEnter.${compressedTextureExtension}${cb}`, compressedTextureFormat, (resource) => { resource.minFilter = THREE.NearestFilter; resource.magFilter = THREE.NearestFilter; resource.generateMipmaps = false } ],
                [ 'interactivePointsKeyIconATexture',      `interactivePoints/interactivePointsKeyIconA.${compressedTextureExtension}${cb}`,     compressedTextureFormat, (resource) => { resource.minFilter = THREE.NearestFilter; resource.magFilter = THREE.NearestFilter; resource.generateMipmaps = false } ],
                [ 'jukeboxMusicNotes',                     `jukebox/jukeboxMusicNotes.${compressedTextureExtension}${cb}`,                       compressedTextureFormat, (resource) => { resource.minFilter = THREE.LinearFilter; resource.magFilter = THREE.LinearFilter; resource.generateMipmaps = false } ],
                [ 'achievementsGlyphsTexture',             `achievements/glyphs.${compressedTextureExtension}${cb}`,                             compressedTextureFormat, (resource) => { resource.minFilter = THREE.LinearFilter; resource.magFilter = THREE.LinearFilter; resource.generateMipmaps = false; resource.wrapS = THREE.RepeatWrapping; } ],
                [ 'careerSchoolTexture',             'career/careerSchool.png?cb=3', 'texture', careerTexture ],
                [ 'careerPreUniversityTexture',      'career/careerPreUniversity.png?cb=3', 'texture', careerTexture ],
                [ 'careerDiplomaTexture',            'career/careerDiploma.png?cb=3', 'texture', careerTexture ],
                [ 'careerDegreeTexture',             'career/careerDegree.png?cb=3', 'texture', careerTexture ],
                [ 'careerZephyrTexture',             'career/careerZephyr.png?cb=3', 'texture', careerTexture ],
                [ 'careerInternshalaTexture',        'career/careerInternshala.png?cb=3', 'texture', careerTexture ],
                [ 'timeMachineScreenLitTexture', 'timeMachine/bombs-lit.png', 'texture', (resource) => { resource.flipY = false; resource.minFilter = THREE.NearestFilter; resource.magFilter = THREE.NearestFilter; resource.generateMipmaps = false; resource.wrapS = THREE.ClampToEdgeWrapping; resource.wrapT = THREE.ClampToEdgeWrapping; resource.colorSpace = THREE.SRGBColorSpace; } ],
                [ 'timeMachineScreenReadyTexture', 'timeMachine/bombs-ready.png', 'texture', (resource) => { resource.flipY = false; resource.minFilter = THREE.NearestFilter; resource.magFilter = THREE.NearestFilter; resource.generateMipmaps = false; resource.wrapS = THREE.ClampToEdgeWrapping; resource.wrapT = THREE.ClampToEdgeWrapping; resource.colorSpace = THREE.SRGBColorSpace; } ],
            ],
            (toLoad, total) =>
            {
                this.world.intro.updateProgress((1 - toLoad / total) * 0.75)
            }
        )

        const heightsPromise = this.getHeights()
        const [ newResources, RAPIER, terrainHeights ] = await Promise.all([ resourcesPromise, rapierPromise, heightsPromise ])
        this.RAPIER = RAPIER
        this.resources = { ...newResources, ...this.resources, terrainHeights }

        // In small steps: the phone is often turned right now, and the page has to follow
        this.warmup = new Warmup()
        this.warmup.begin()
        this.isBuilding = true
        await breathe()
        this.terrain = new Terrain()
        await breathe()
        this.physics = new Physics()
        await breathe()
        this.wireframe = new PhysicsWireframe()
        await breathe()
        this.physicalVehicle = new PhysicsVehicle()
        await breathe()
        this.zones = new Zones()
        await breathe()
        this.player = new Player()
        await breathe()
        this.closingManager = new ClosingManager()
        await breathe()
        this.interactivePoints = new InteractivePoints()
        await breathe()
        this.konamiCode = new KonamiCode()
        await breathe()
        this.achievements = new Achievements()
        await breathe()
        this.tornado = new Tornado()
        await breathe()
        this.map = new Map()
        await breathe()
        this.miniMap = new MiniMap(this.map)
        await breathe()
        this.stunts = new Stunts()
        await breathe()
        this.title = new Title()
        await breathe()
        // this.monitoring = new Monitoring()
        await this.world.build()
        this.overlay = new Overlay()
        await breathe()
        this.haptics = new Haptics()
        this.layout = new Layout()
        this.guide = new Guide()
        await breathe()
        this.options = new Options()
        await breathe()
        this.missions = new Missions()
        this.daily = new Daily()
        this.friends = new Friends()
        this.friendsTab = new FriendsTab()
        await breathe()
        this.upgrades = new Upgrades()
        this.garage = new Garage()
        await breathe()
        this.studio = new Studio()
        await breathe()
        this.tour = new Tour()
        await breathe()
        this.plane = new Plane()
        await breathe()
        this.worlds = new Worlds()
        await breathe()
        this.climate = new Climate()
        this.resume = new Resume()
        await breathe()

        // Pre-render if quality high
        if(this.quality.level === 0 && this.rendering.renderer.backend.isWebGPUBackend)
            PreRenderer.render()

        this.readout = new Readout()
        if(/check/i.test(location.hash))
            import('./SpeedCheck.js').then(({ SpeedCheck }) => { new SpeedCheck() })
        await breathe()
        if(!/nobatch/.test(location.hash))
            this.batches = new Batches()

        this.isBuilding = false
        this.core.start()

        // The place around the start is ready to draw before the visitor can go
        await this.warmup.run((progress) => { window.rideProgress?.(); this.world.intro.updateProgress(0.75 + progress * 0.25) })
        this.warmup.end()
        this.warmup.continue()
        this.audio.load()

        this.ticker.wait(3, () =>
        {
            document.documentElement.classList.add('is-ready')
            this.reveal.updateStep(0)
        })

        // Debug achievement
        if(this.debug.active)
        {
            this.achievements.setProgress('debug', 1)
        }
    }

    reset()
    {
        // Interactive buttons
        this.inputs.interactiveButtons.clearItems()

        // Player respawn
        this.player.respawn(null, () =>
        {
            // Objects reset
            this.objects.resetAll()

            // Explosive crates
            if(this.world.explosiveCrates)
                this.world.explosiveCrates.reset()

            // Bowling
            if(this.world.areas.bowling)
                this.world.areas.bowling.restart()

            // Cookie
            if(this.world.areas.cookie)
                this.world.areas.cookie.cookies.instancedGroup.needsUpdate = true

            // Toilet
            if(this.world.areas.toilet)
                this.world.areas.toilet.cabin.down = false

            // Social
            if(this.world.areas.social)
            {
                this.world.areas.social.statue.down = false
                this.world.areas.social.fans.instancedGroup.needsUpdate = true
            }
            
            // Benches
            if(this.world.benches)
                this.world.benches.instancedGroup.needsUpdate = true
            
            // Fences
            if(this.world.fences)
                this.world.fences.instancedGroup.needsUpdate = true
            
            // Bricks
            if(this.world.biomes)
                this.world.biomes.reset()

            if(this.world.bricks)
                this.world.bricks.instancedGroup.needsUpdate = true
            
            // Lanterns
            if(this.world.lanterns)
                this.world.lanterns.instancedGroup.needsUpdate = true

            // Achievement
            gsap.delayedCall(2, () =>
            {
                this.achievements.setProgress('reset', 1)
            })
        })
    }
}

