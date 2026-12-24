import { Game } from '../Game.js'

/**
 * Below the sea: a deep hum with bubbles, and whales that sing now and then
 */
export class SeaSounds
{
    static instance = null

    static get()
    {
        return SeaSounds.instance ??= new SeaSounds()
    }

    constructor()
    {
        this.game = Game.getInstance()
        this.wanted = 0
        this.wait = 4
        const register = (name, volume, options = {}) => this.game.audio.register({ group: `sea-${name}`, path: `sounds/sea/${name}.mp3`, volume, ...options })
        register('song', 0.5, { antiSpam: 6, onPlay: (item) => { item.rate = 0.85 + Math.random() * 0.25 } })
        register('bubbles', 0.45, { antiSpam: 0.5 })
        register('deep', 0, { loop: true, onPlaying: (item) =>
        {
            item.volume += (this.wanted - item.volume) * 0.04
            if(this.wanted === 0 && item.volume < 0.004)
            {
                item.howl.stop()
                item.playing = false
            }
        } })
    }

    play(name)
    {
        this.game.audio.groups.get(`sea-${name}`)?.play()
    }

    update()
    {
        this.wanted = 0.4
        const deep = this.game.audio.groups.get('sea-deep')?.items[0]
        if(deep && !deep.playing)
            deep.play()
        if((this.wait -= Math.min(0.1, this.game.ticker.delta)) < 0)
        {
            this.wait = 14 + Math.random() * 16
            this.play('song')
        }
    }

    stop()
    {
        this.wanted = 0
        this.wait = 4
    }
}
