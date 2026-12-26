import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js'
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js'
import * as THREE from 'three/webgpu'
import { Game } from './Game.js'

export class ResourcesLoader
{
    constructor()
    {
        this.game = Game.getInstance()
        this.loaders = new Map()
        this.cache = new Map()
    }

    getLoader(_type)
    {
        if(this.loaders.has(_type))
            return this.loaders.get(_type)

        let loader = null
        
        if(_type === 'texture')
        {
            loader = new THREE.TextureLoader()
        }
        else if(_type === 'textureKtx')
        {
            loader = new KTX2Loader()
            loader.setTranscoderPath('./basis/')
            loader.detectSupport(this.game.rendering.renderer)
        }
        else if(_type === 'draco')
        {
            loader = new DRACOLoader()
            loader.setDecoderPath('./draco/')
            loader.preload()
        }
        else if(_type === 'gltf')
        {
            const dracoLoader = this.getLoader('draco')

            const ktx2Loader = this.getLoader('textureKtx')
            
            loader = new GLTFLoader()
            loader.setDRACOLoader(dracoLoader)
            loader.setKTX2Loader(ktx2Loader)
        }

        this.loaders.set(_type, loader)

        return loader
    }

    load(_files, _progressCallback = null)
    {
        return new Promise((resolve, reject) =>
        {
            let toLoad = _files.length
            const loadedResources = {}

            // Progress
            const progress = () =>
            {
                toLoad--
                window.rideProgress?.()

                if(typeof _progressCallback === 'function')
                    _progressCallback(toLoad, _files.length)
                
                if(toLoad === 0)
                    resolve(loadedResources)
            }

            // Save
            const save = (_file, _resource) =>
            {
                // Apply modifier
                if(typeof _file[3] !== 'undefined')
                    _file[3](_resource)
                    
                // Save in resources object
                loadedResources[_file[0]] = _resource

                // Save in cache
                this.cache.set(_file[1], _resource)
            }

            // Error
            const error = (_file) =>
            {
                this.game.core.errors.add('asset', `Could not load ${_file[1]}`)
                // A picture that never comes is a plain grey one, so that everything else goes on
                if(_file[2] !== 'texture')
                    return reject(new Error(`Could not load ${_file[1]}`))
                const canvas = document.createElement('canvas'), context = canvas.getContext('2d')
                canvas.width = canvas.height = 4
                context.fillStyle = '#8a8480'
                context.fillRect(0, 0, 4, 4)
                const texture = new THREE.CanvasTexture(canvas)
                _file[3]?.(texture)
                loadedResources[_file[0]] = texture
                progress()
            }

            // Each file
            for(const _file of _files)
            {
                // In cache
                if(this.cache.has(_file[1]))
                {
                    // Save cached file directly in resources object
                    loadedResources[_file[0]] = this.cache.get(_file[1])

                    progress()
                }

                // Not in cache
                else
                {
                    // A kept file of the browser can be broken or never come: then the same one under a new address
                    const loader = this.getLoader(_file[2])
                    let isDone = false, tries = 0
                    const load = () =>
                    {
                        const url = tries ? `${_file[1]}${_file[1].includes('?') ? '&' : '?'}again=${Date.now()}` : _file[1]
                        tries++
                        const timer = setTimeout(again, 10000 * tries)
                        const failed = () =>
                        {
                            clearTimeout(timer)
                            tries < 3 ? again() : isDone || error(_file)
                        }
                        loader.load(url, resource =>
                        {
                            clearTimeout(timer)
                            if(isDone)
                                return
                            isDone = true
                            save(_file, resource)
                            progress()
                        }, undefined, failed)
                    }
                    const again = () => { isDone || tries >= 3 || load() }
                    load()
                }
            }
        })
    }
}