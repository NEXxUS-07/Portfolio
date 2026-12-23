import { v4 as uuidv4 } from 'uuid'
import { Events } from './Events.js'
import { Game } from './Game.js'

// The original folio talks to a private server that was never published.
// This one answers the same messages from the visitor's own browser, so whispers,
// lap times, cookies and the altar all work and are remembered on this device.
export class Server
{
    static STORAGE_KEY = 'ride-world'
    static DAY = 24 * 60 * 60 * 1000
    static CATACLYSM_GOAL = 10
    static CATACLYSM_DURATION = 60 * 1000

    constructor()
    {
        this.game = Game.getInstance()

        this.connected = false
        this.initData = null
        this.events = new Events()
        document.documentElement.classList.add('is-server-offline')

        this.data = {
            whispers: [],
            scores: [],
            cookiesCount: 0,
            cataclysmCount: 0,
            cataclysmProgress: 0
        }

        try
        {
            const saved = JSON.parse(localStorage.getItem(Server.STORAGE_KEY))
            if(saved)
                for(const key in this.data)
                    if(typeof saved[key] === typeof this.data[key] && Array.isArray(saved[key]) === Array.isArray(this.data[key]))
                        this.data[key] = saved[key]
        }
        catch(error) {}

        this.cataclysmRunning = false
    }

    start()
    {
        this.connected = true
        document.documentElement.classList.remove('is-server-offline')
        document.documentElement.classList.add('is-server-online')
        this.events.trigger('connected')

        this.receive({
            type: 'init',
            whispers: this.data.whispers,
            circuitLeaderboard: this.getLeaderboard(),
            circuitResetTime: 0,
            cookiesCount: this.data.cookiesCount,
            ...this.getCataclysm()
        })
    }

    getLeaderboard()
    {
        return this.data.scores.map(score => [ score.tag, score.countryCode, score.duration ])
    }

    getCataclysm()
    {
        return {
            cataclysmCount: this.data.cataclysmCount,
            cataclysmProgress: this.cataclysmRunning ? 1 : this.data.cataclysmProgress / Server.CATACLYSM_GOAL,
            cataclysmRunning: this.cataclysmRunning
        }
    }

    receive(data)
    {
        if(this.initData === null)
            this.initData = data

        this.events.trigger('message', [ data ])
    }

    save()
    {
        try
        {
            localStorage.setItem(Server.STORAGE_KEY, JSON.stringify(this.data))
        }
        catch(error) {}
    }

    send(message)
    {
        if(!this.connected)
            return false

        if(message.type === 'whispersInsert')
        {
            const whisper = {
                id: uuidv4(),
                message: message.message,
                countrycode: message.countryCode,
                x: message.x,
                y: message.y,
                z: message.z
            }
            this.data.whispers.push(whisper)

            // New whispers remove old ones
            const removed = this.data.whispers.splice(0, Math.max(0, this.data.whispers.length - 30))
            if(removed.length)
                this.receive({ type: 'whispersDelete', whispers: removed })
            this.receive({ type: 'whispersInsert', whispers: [ whisper ] })
        }
        else if(message.type === 'circuitInsert')
        {
            this.data.scores.push({ tag: message.tag, countryCode: message.countryCode, duration: message.duration })
            this.data.scores.sort((a, b) => a.duration - b.duration)
            this.data.scores.length = Math.min(this.data.scores.length, 10)
            this.receive({ type: 'circuitUpdate', circuitLeaderboard: this.getLeaderboard() })
        }
        else if(message.type === 'cookiesInsert')
        {
            this.data.cookiesCount += message.amount
            this.receive({ type: 'cookiesUpdate', cookiesCount: this.data.cookiesCount })
        }
        else if(message.type === 'cataclysmInsert')
        {
            this.data.cataclysmCount++

            if(!this.cataclysmRunning)
            {
                this.data.cataclysmProgress++

                if(this.data.cataclysmProgress >= Server.CATACLYSM_GOAL)
                {
                    this.data.cataclysmProgress = 0
                    this.cataclysmRunning = true
                    setTimeout(() =>
                    {
                        this.cataclysmRunning = false
                        this.receive({ type: 'cataclysmUpdate', ...this.getCataclysm() })
                    }, Server.CATACLYSM_DURATION)
                }
            }
            this.receive({ type: 'cataclysmUpdate', ...this.getCataclysm() })
        }

        this.save()
    }
}
