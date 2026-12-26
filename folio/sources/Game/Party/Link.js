const SERVERS = [ { urls: [ 'stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478' ] } ]
const PATIENCE = 8              // Seconds to connect directly, then the slow way
const AWAY = 6, SLOW = 3        // Seconds between two messages to the server: in the background, all connected
const FAST = 0.4, FIRST = 0.4   // Over the server, and while two get to know each other
const FRESH = 180, NEW = 1.5    // Alone in a new room: somebody will come any moment
const HIDDEN = 12000             // Milliseconds of silence: who is that quiet is a page that was closed, not a rider
const TAB = crypto.randomUUID()  // Of this page: when the answer to "join" gets lost, the server knows who asks again
const GAP = 2.5                 // Seconds without a line until a new one is made
const SESSION = 'ride-session'  // Of this tab: after a reload the old one leaves at once

// Which call it belongs to
const getName = (sdp) => /a=ice-ufrag:(\S+)/.exec(sdp)?.[1] ?? ''

const post = async (op, body, options = {}) =>
{
    const response = await fetch(`/api/play?op=${op}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Studio': '1' }, body: JSON.stringify(body), signal: AbortSignal.timeout(9000), ...options })
    const data = await response.json().catch(() => ({}))
    if(!response.ok)
        throw Object.assign(new Error(data.error ?? 'No answer. Try again.'), { status: response.status })
    return data
}

/**
 * Riders of one room. They talk directly to each other: the server only introduces them, and passes the positions on
 * for those whose network doesn't allow it.
 * "on" gets: change(), state(id, view), message(id, object), gone(id), voice(id, track, receiver)
 */
export class Link
{
    constructor(on, getState)
    {
        this.on = on
        this.getState = getState        // Text for the slow way
        this.me = null
        this.peers = new Map()
        this.online = 0
        this.mail = []
        addEventListener('pagehide', () => { this.sayGoodbye() })
        addEventListener('offline', () => { this.setTrouble(true) })
        addEventListener('online', () => { if(this.me) this.beat() })
        document.addEventListener('visibilitychange', () => { if(!document.hidden && this.me) this.beat() })
    }

    static async who()
    {
        const response = await fetch('/api/play?op=who', { signal: AbortSignal.timeout(6000) })
        if(!response.ok)
            throw new Error('No answer')
        return response.json()
    }

    async join(options)
    {
        const me = await post('join', { ...options, tab: TAB, keep: !!this.me, old: this.getOld() })
        // The same room again: nobody has left, the microphone stays on
        this.isRenewing = this.me?.room === me.room
        if(!this.isRenewing || this.me.id !== me.id)
            this.close()
        this.me = me
        this.got = 0
        this.isRenewing = false
        try { sessionStorage.setItem(SESSION, JSON.stringify({ id: me.id, key: me.key })) } catch(error) {}
        this.joined = performance.now()
        this.options = { ...options, room: me.room }
        this.update(me.members, me.online)
        this.plan(0.3)
        return me
    }

    getOld()
    {
        try { return JSON.parse(sessionStorage.getItem(SESSION)) ?? undefined } catch(error) { return undefined }
    }

    sayGoodbye()
    {
        if(this.me)
            post('leave', { id: this.me.id, key: this.me.key }, { keepalive: true, signal: undefined }).catch(() => {})
    }

    // On purpose: the others hear it, before the lines are cut
    leave()
    {
        const lines = [ ...this.peers.values() ].filter(({ isOpen }) => isOpen)
        for(const peer of lines)
        {
            const { connection, safe } = peer
            if(safe.readyState !== 'open')
                continue
            safe.send('{"e":"bye"}')
            peer.connection = null
            setTimeout(() => { connection.close() }, 400)
        }
        this.sayGoodbye()
        this.close()
    }

    // One's own way to the server
    setTrouble(isLost)
    {
        if(!this.me || !!this.isLost === isLost)
            return
        this.isLost = isLost
        this.on.trouble?.(isLost)
    }

    close()
    {
        clearTimeout(this.timer)
        this.me = null
        this.mail = []
        for(const id of [ ...this.peers.keys() ])
            this.remove(id)
    }

    remove(id)
    {
        const peer = this.peers.get(id)
        if(!peer)
            return
        this.peers.delete(id)
        peer.connection?.close()
        this.on.gone(id)
        this.on.change()
    }

    plan(seconds = null)
    {
        clearTimeout(this.timer)
        const now = performance.now(), waiting = [ ...this.peers.values() ].filter(peer => !peer.isOpen)
        const usual = document.hidden ? AWAY : waiting.some(({ since }) => now - since < PATIENCE * 1000) ? FIRST : waiting.length ? FAST : !this.peers.size && now - this.joined < FRESH * 1000 ? NEW : SLOW
        this.timer = setTimeout(() => { this.beat() }, (seconds ?? usual) * 1000)
    }

    async beat()
    {
        const { me } = this
        if(!me || this.isBeating)
            return
        clearTimeout(this.timer)
        this.isBeating = true
        this.pack()
        const mail = this.mail.splice(0, 8)
        this.lastBeat = performance.now()
        try
        {
            const answer = await post('beat', { id: me.id, key: me.key, state: this.getState(), mail, got: this.got })
            if(this.me !== me)
                return
            this.misses = 0
            this.setTrouble(false)
            this.update(answer.members, answer.online)
            for(const { from, data, k = Infinity } of answer.mail)
            {
                if(k <= this.got)
                    continue
                if(k < Infinity)
                    this.got = k
                this.receive(from, data).catch(error => console.warn('Party', error.message))
            }
        }
        catch(error)
        {
            if(this.me !== me)
                return
            // Asleep for a while: the same room again, with new connections
            if(error.status === 410)
            {
                try { await this.join(this.options) }
                catch(again) { this.close(); this.on.lost?.() }
            }
            else
            {
                this.mail.unshift(...mail)
                this.misses = (this.misses ?? 0) + 1
                // Who talks directly to the others does not need the server
                if(this.misses > 2 && ![ ...this.peers.values() ].some(({ isOpen }) => isOpen) || navigator.onLine === false)
                    this.setTrouble(true)
            }
        }
        finally
        {
            this.isBeating = false
            if(this.me)
                this.plan(this.misses ? Math.min(6, 2 ** (this.misses - 1)) : null)
        }
    }

    update(members, online)
    {
        const { me } = this
        this.online = online
        const now = performance.now()
        for(const { id, n, c, j, s, q = 0, o } of members)
        {
            if(id === me.id)
                continue
            let peer = this.peers.get(id)
            // Its page was closed without a word: the server forgets it soon
            if(!peer && q > HIDDEN)
                continue
            if(!peer)
            {
                peer = { id, name: String(n).slice(0, 14), colour: c | 0, number: j, since: now, first: now, next: Infinity, isOpen: false, tries: 0, letters: [] }
                this.peers.set(id, peer)
                this.on.change()
                // The last to come calls the others
                if(me.number > j)
                    this.call(peer).catch(() => {})
            }
            peer.isMine = !!o
            peer.seen = now - q
            if(!peer.isOpen && s)
                this.on.state(id, s, Math.min(3, q / 1000))
            // Again from time to time: a phone changes from one network to the other
            if(!peer.isOpen && me.number > j && now > peer.next)
                this.call(peer).catch(() => {})
        }
        for(const [ id, peer ] of this.peers)
            if(!members.some(member => member.id === id) && (!peer.isOpen || now - Math.max(peer.seen, peer.heard ?? 0) > 20000))
                this.remove(id)
    }

    /**
     * Direct connections
     */
    open(peer)
    {
        peer.connection?.close()
        peer.isOpen = false
        peer.since = performance.now()
        const connection = peer.connection = new RTCPeerConnection({ iceServers: this.me?.relay ? [ ...SERVERS, this.me.relay ] : SERVERS })
        connection.ontrack = ({ track, receiver }) => { this.on.voice?.(peer.id, track, receiver) }
        // Positions may get lost, words may not
        peer.fast = connection.createDataChannel('fast', { negotiated: true, id: 1, ordered: false, maxRetransmits: 0 })
        peer.safe = connection.createDataChannel('safe', { negotiated: true, id: 2 })
        // Ruts and other long lists, in order
        peer.bulk = connection.createDataChannel('bulk', { negotiated: true, id: 3 })
        peer.bulk.binaryType = 'arraybuffer'
        peer.bulk.onmessage = ({ data }) => { if(data instanceof ArrayBuffer && data.byteLength <= 1200) this.on.bulk?.(peer.id, new DataView(data)) }
        peer.fast.binaryType = 'arraybuffer'
        peer.fast.onmessage = ({ data }) => { if(data instanceof ArrayBuffer && data.byteLength <= 40) { peer.heard = performance.now(); this.on.state(peer.id, new DataView(data)) } }
        peer.safe.onmessage = ({ data }) =>
        {
            if(typeof data !== 'string' || data.length > 400)
                return
            this.hear(peer, data)
        }
        peer.safe.onopen = () =>
        {
            peer.isOpen = true
            peer.tries = 0
            this.on.change()
        }
        const end = () =>
        {
            if(peer.connection !== connection || !peer.isOpen && connection.connectionState !== 'failed')
                return
            peer.isOpen = false
            peer.since = performance.now()
            peer.next = peer.since + 300 + peer.tries * 4000
            this.on.change()
            if(this.me)
                this.plan(0.4)
        }
        // Left, or lost
        peer.safe.onclose = end
        let timer = null
        connection.onconnectionstatechange = () =>
        {
            clearTimeout(timer)
            const { connectionState: state } = connection
            if(state === 'failed')
                end()
            else if(state === 'disconnected')
                timer = setTimeout(end, GAP * 1000)
            // It came back by itself
            else if(state === 'connected' && peer.connection === connection && !peer.isOpen && peer.safe.readyState === 'open')
                peer.safe.onopen()
        }
        return connection
    }

    // Nobody needs more than a few words per second
    hear(peer, text, late = 0)
    {
        const now = performance.now()
        peer.words = (peer.words ?? []).filter(time => now - time < 2000)
        if(peer.words.push(now) > 40)
            return
        try { this.on.message(peer.id, JSON.parse(text), late) } catch(error) {}
    }

    // Many mobile networks allow no direct connection. After a while everything goes over the server
    isSlow(id)
    {
        const peer = this.peers.get(id)
        return !!peer && !peer.isOpen && performance.now() - peer.first > PATIENCE * 1000
    }

    // Words for those without a direct connection go along with the next message to the server
    pack()
    {
        const now = performance.now()
        for(const peer of this.peers.values())
        {
            const letters = peer.letters.splice(0).filter(({ time }) => now - time < 15000)
            if(letters.length)
                this.mail.push({ to: peer.id, data: JSON.stringify({ type: 'words', k: this.letter = (this.letter ?? 0) + 1, words: letters.map(({ time, text }) => [ Math.round(now - time), text ]) }) })
        }
    }

    // A line for the voice is there from the start, silent until the microphone is on: nothing has to be agreed on again
    setVoice(peer, transceiver)
    {
        if(!transceiver)
            return
        peer.voice = transceiver
        const codecs = RTCRtpReceiver.getCapabilities?.('audio')?.codecs.filter(({ mimeType }) => /opus/i.test(mimeType))
        if(codecs?.length)
            transceiver.setCodecPreferences?.(codecs)
        transceiver.direction = 'sendrecv'
        if(this.track)
            transceiver.sender.replaceTrack(this.track).catch(() => {})
    }

    setTrack(track)
    {
        this.track = track
        for(const { voice, connection } of this.peers.values())
            if(voice && connection?.signalingState !== 'closed')
                voice.sender.replaceTrack(track).catch(() => {})
    }

    // The addresses are part of the message: one letter each way is enough
    async describe(connection)
    {
        await connection.setLocalDescription()
        if(connection.iceGatheringState !== 'complete')
            await new Promise((resolve) =>
            {
                const timer = setTimeout(resolve, 1500)
                // All the addresses that matter come first: with one from outside the letter can go
                connection.addEventListener('icecandidate', ({ candidate }) => { if(candidate && (this.me?.relay ? candidate.type === 'relay' : candidate.type === 'srflx')) setTimeout(() => { clearTimeout(timer); resolve() }, 120) })
                connection.addEventListener('icegatheringstatechange', () => { if(connection.iceGatheringState === 'complete') { clearTimeout(timer); resolve() } })
            })
        const { type, sdp } = connection.localDescription
        this.follow(connection)
        return JSON.stringify({ type, sdp })
    }

    // Addresses that are found later go after the letter: on many mobile networks only one of them leads to the other
    follow(connection)
    {
        const list = []
        let timer = null
        connection.addEventListener('icecandidate', ({ candidate }) =>
        {
            const peer = [ ...this.peers.values() ].find(peer => peer.connection === connection)
            if(!candidate?.candidate || !peer || peer.isOpen)
                return
            list.push({ candidate: candidate.candidate, sdpMid: candidate.sdpMid, sdpMLineIndex: candidate.sdpMLineIndex })
            timer ??= setTimeout(() =>
            {
                timer = null
                if(!this.me || peer.isOpen || peer.connection !== connection)
                    return
                const name = getName(connection.localDescription.sdp)
                this.mail.push({ to: peer.id, data: JSON.stringify({ type: 'more', of: name, k: `${name}${this.letter = (this.letter ?? 0) + 1}`, list: list.splice(0, 12) }) })
                this.plan(0.05)
            }, 150)
        })
    }

    // Those that came before the letter wait for it
    async meet(peer)
    {
        const { connection, met = [] } = peer
        if(!connection?.remoteDescription)
            return
        const name = getName(connection.remoteDescription.sdp)
        for(const { of, list } of met.splice(0))
            for(const item of of === name ? list : [])
                await connection.addIceCandidate(item).catch(error => { console.warn('Party', error.message) })
    }

    async call(peer)
    {
        peer.tries++
        peer.next = performance.now() + (peer.tries < 3 ? PATIENCE : Math.min(40, peer.tries * 10)) * 1000
        const connection = this.open(peer)
        this.setVoice(peer, connection.addTransceiver('audio', { direction: 'sendrecv' }))
        const data = await this.describe(connection)
        if(peer.connection !== connection || !this.me)
            return
        this.mail.push({ to: peer.id, data })
        this.beat()
    }

    async receive(from, text)
    {
        const { type, sdp, words, k, of, list } = JSON.parse(text)
        const peer = this.peers.get(from)
        // Sent twice, as the first answer got lost
        const mark = type === 'words' || type === 'more' ? k : sdp
        if(peer && mark !== undefined)
        {
            peer.marks ??= []
            if(peer.marks.includes(mark))
                return
            peer.marks.push(mark)
            peer.marks.length > 30 && peer.marks.shift()
        }
        if(peer && type === 'words' && Array.isArray(words))
        {
            // It lay on the server for half a turn
            for(const [ age, word ] of words.slice(0, 12))
                if(typeof word === 'string' && word.length <= 400)
                    this.hear(peer, word, Math.min(15, Math.max(0, Number(age) || 0) / 1000 + FAST / 2))
            return
        }
        if(peer && type === 'more' && Array.isArray(list) && typeof of === 'string')
        {
            (peer.met ??= []).push({ of, list: list.slice(0, 12).filter(item => typeof item?.candidate === 'string') })
            peer.met.length > 6 && peer.met.shift()
            return this.meet(peer)
        }
        if(!peer || typeof sdp !== 'string')
            return
        if(type === 'offer')
        {
            const connection = this.open(peer)
            await connection.setRemoteDescription({ type, sdp })
            this.meet(peer)
            this.setVoice(peer, connection.getTransceivers().find(({ receiver }) => receiver.track.kind === 'audio'))
            const data = await this.describe(connection)
            if(peer.connection !== connection || !this.me)
                return
            this.mail.push({ to: from, data })
            this.beat()
        }
        else if(type === 'answer' && peer.connection?.signalingState === 'have-local-offer')
        {
            await peer.connection.setRemoteDescription({ type, sdp })
            this.meet(peer)
        }
    }

    sendState(buffer)
    {
        for(const { isOpen, fast } of this.peers.values())
            if(isOpen && fast.readyState === 'open' && fast.bufferedAmount < 2000)
                fast.send(buffer)
    }

    // How long a message is on its way to each of them, in seconds: half of there and back
    async measure()
    {
        for(const peer of this.peers.values())
        {
            if(!peer.isOpen)
                continue
            try
            {
                for(const item of (await peer.connection.getStats()).values())
                    if(item.type === 'candidate-pair' && item.nominated && item.currentRoundTripTime !== undefined)
                        peer.travel = Math.min(0.2, item.currentRoundTripTime / 2)
            }
            catch(error) {}
        }
    }

    // To one rider: the rope between two cars
    sendTo(id, buffer)
    {
        const peer = this.peers.get(id)
        if(peer?.isOpen && peer.fast.readyState === 'open' && peer.fast.bufferedAmount < 2000)
            peer.fast.send(buffer)
    }

    // To one rider or to all. False when it is too much at once
    sendBulk(buffer, id = null)
    {
        for(const peer of id ? [ this.peers.get(id) ] : this.peers.values())
        {
            if(!peer?.isOpen || peer.bulk.readyState !== 'open')
            {
                if(id)
                    return false
                continue
            }
            if(peer.bulk.bufferedAmount > 60000)
                return false
            peer.bulk.send(buffer)
        }
        return true
    }

    // "only": for news that replace each other. On the slow way just the last one waits
    say(message, only = null)
    {
        const text = JSON.stringify(message)
        let isWaiting = false
        for(const { isOpen, safe, letters } of this.peers.values())
        {
            if(isOpen && safe.readyState === 'open')
                safe.send(text)
            else
            {
                const old = only === null ? - 1 : letters.findIndex(letter => letter.only === only)
                old >= 0 && letters.splice(old, 1)
                letters.push({ time: performance.now(), text, only })
                letters.length > 12 && letters.splice(Math.max(0, letters.findIndex(letter => letter.only !== null)), 1)
                isWaiting = true
            }
        }
        // At once, but not more than twice per second
        if(isWaiting && this.me)
            this.plan(Math.max(0.02, 0.5 - (performance.now() - (this.lastBeat ?? 0)) / 1000))
    }
}
