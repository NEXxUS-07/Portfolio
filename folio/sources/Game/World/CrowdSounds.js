import { Game } from '../Game.js'

const LOOPS = [ 'murmur', 'drums', 'podium' ]

/**
 * What the fans do for the ears: a murmur that grows with the race, cheers, horns, clapping with drums, and the song of
 * the podium. Loaded with the first track
 */
export class CrowdSounds
{
    static instance = null

    static get()
    {
        return CrowdSounds.instance ??= new CrowdSounds()
    }

    constructor()
    {
        this.game = Game.getInstance()
        const register = (group, file, volume, options = {}) => this.game.audio.register({ group: `crowd-${group}`, path: `sounds/crowd/${file}.mp3`, volume, ...options })
        const once = (group, files, volume, antiSpam) =>
        {
            for(const file of files)
                register(group, file, volume, { antiSpam, onPlay: (item, power = 1) =>
                {
                    item.volume = volume * power * (0.45 + 0.55 * this.near)
                    item.rate = 0.94 + Math.random() * 0.12
                } })
        }
        this.near = 1
        this.song = null
        this.wanted = { murmur: 0, drums: 0, podium: 0 }
        once('cheer', [ 'cheer0', 'cheer1', 'cheer2' ], 0.55, 1)
        once('ooh', [ 'ooh' ], 0.5, 2)
        once('horn', [ 'horn' ], 0.22, 1.5)
        for(const name of LOOPS)
            register(name, name, 0, { autoplay: false, loop: true, onPlaying: (item) =>
            {
                item.volume += (this.wanted[name] - item.volume) * 0.06
                // Silent ones cost nothing
                if(this.wanted[name] === 0 && item.volume < 0.004)
                {
                    item.howl.stop()
                    item.playing = false
                }
            } })
    }

    play(name, power = 1)
    {
        const group = this.game.audio.groups.get(`crowd-${name}`)
        group?.items.length > 1 ? group.playRandomNext(power) : group?.play(power)
    }

    // "drums", "podium" or nothing
    setSong(name, volume = 1)
    {
        this.song = name
        this.level = volume
    }

    update(cheer, near, isStadium)
    {
        this.near = near
        this.wanted.murmur = (0.12 + cheer * 0.3) * near * (isStadium ? 1.25 : 1)
        this.wanted.drums = this.song === 'drums' ? 0.3 * this.level * near : 0
        this.wanted.podium = this.song === 'podium' ? 0.36 : 0
        for(const name of LOOPS)
        {
            const item = this.game.audio.groups.get(`crowd-${name}`)?.items[0]
            if(item && !item.playing && this.wanted[name] > 0)
                item.play()
        }
    }

    stop()
    {
        this.song = null
        this.wanted.murmur = this.wanted.drums = this.wanted.podium = 0
    }
}
