// The site with its own room server on this computer: the real functions of /api over a real Redis ("redis-server" has to be installed).
// For two players, and for what a browser only does with a real server. Nothing goes to the internet or into the numbers of the live site
import http from 'node:http'
import net from 'node:net'
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { FOLIO, getFile, getPlaywright } from './kit.mjs'
import { make } from '../../scripts/lock.mjs'

const getFree = () => new Promise(resolve => { const server = net.createServer().listen(0, '127.0.0.1', () => { const { port } = server.address(); server.close(() => resolve(port)) }) })
const getBody = (request) => new Promise(resolve => { const parts = []; request.on('data', part => parts.push(part)).on('end', () => resolve(Buffer.concat(parts).toString())) })

// The language of Redis, and the REST way in front of it that the functions speak
const startRedis = async () =>
{
    const port = await getFree(), child = spawn('redis-server', [ '--port', port, '--save', '', '--appendonly', 'no', '--bind', '127.0.0.1' ], { stdio: 'ignore' })
    await new Promise((resolve, reject) => { child.on('error', () => reject(new Error('Two players need "redis-server" on this computer'))); setTimeout(resolve, 600) })
    process.on('exit', () => child.kill())
    const socket = net.connect(port, '127.0.0.1'), waiting = []
    let left = Buffer.alloc(0)
    const read = (at) =>
    {
        const end = left.indexOf('\r\n', at)
        if(end < 0)
            return null
        const kind = String.fromCharCode(left[at]), text = left.toString('utf8', at + 1, end), next = end + 2
        if(kind === '+')
            return [ text, next ]
        if(kind === '-')
            return [ { error: text }, next ]
        if(kind === ':')
            return [ Number(text), next ]
        const size = Number(text)
        if(size < 0)
            return [ null, next ]
        if(kind === '$')
            return left.length < next + size + 2 ? null : [ left.toString('utf8', next, next + size), next + size + 2 ]
        const list = []
        let place = next
        for(let i = 0; i < size; i++)
        {
            const item = read(place)
            if(!item)
                return null
            list.push(item[0])
            place = item[1]
        }
        return [ list, place ]
    }
    socket.on('data', (data) =>
    {
        left = Buffer.concat([ left, data ])
        for(let item; waiting.length && (item = read(0));)
        {
            left = left.subarray(item[1])
            waiting.shift()(item[0])
        }
    })
    const rest = http.createServer(async (request, response) =>
    {
        const words = JSON.parse(await getBody(request)).map(String), result = await new Promise(resolve => { waiting.push(resolve); socket.write(`*${words.length}\r\n${words.map(word => `$${Buffer.byteLength(word)}\r\n${word}\r\n`).join('')}`) })
        response.setHeader('content-type', 'application/json')
        response.end(JSON.stringify(result?.error ? result : { result }))
    }).listen(0, '127.0.0.1')
    await new Promise(resolve => rest.on('listening', resolve))
    return { url: `http://127.0.0.1:${rest.address().port}`, stop: () => { socket.destroy(); rest.close(); child.kill() } }
}

/**
 * "state.answer": may answer a request itself, to play a server that is gone or a build that is broken
 */
export const serve = async ({ hasRooms = false } = {}) =>
{
    const redis = hasRooms ? await startRedis() : null, state = { answer: null, asked: [] }, require = createRequire(path.join(FOLIO, '../api/x.js'))
    if(redis)
        Object.assign(process.env, { KV_REST_API_URL: redis.url, KV_REST_API_TOKEN: 'test' })
    const getLock = () =>
    {
        const lock = make(), hash = (name) => createHash('sha256').update(getFile(name).body).digest('hex'), folder = path.join(process.env.BUILD ?? path.join(FOLIO, 'dist-test'), 'assets')
        for(const name of Object.keys(lock.files))
            name.startsWith('/world/assets/') && delete lock.files[name]
        for(const name of fs.readdirSync(folder))
            lock.files[`/world/assets/${name}`] = hash(`/world/assets/${name}`)
        lock.files['/index.html'] = hash('/')
        lock.version = getFile('/').body.match(/assets\/(index-[\w-]+)\.js/)[1]
        return JSON.stringify(lock)
    }
    const server = http.createServer(async (request, response) =>
    {
        const { pathname, searchParams } = new URL(request.url, 'http://x'), name = decodeURIComponent(pathname)
        state.asked.push(name)
        const own = state.answer?.(name)
        if(own)
            return response.writeHead(own.status ?? 200, { 'content-type': own.type ?? 'text/html' }).end(own.body ?? '')
        if(name.startsWith('/api/'))
        {
            const file = path.join(FOLIO, '../api', `${path.basename(name)}.js`)
            if(!redis || !fs.existsSync(file))
                return response.writeHead(503, { 'content-type': 'application/json' }).end('{"error":"off"}')
            const text = await getBody(request), answer = {
                status(code) { response.statusCode = code; return answer }, setHeader: (key, value) => { response.setHeader(key, value) },
                json(data) { response.setHeader('content-type', 'application/json'); response.end(JSON.stringify(data)) }, send(data) { response.end(data) }, end(data) { response.end(data) }
            }
            return require(file)({ method: request.method, query: Object.fromEntries(searchParams), headers: { ...request.headers, origin: request.headers.origin?.replace('http:', 'https:') }, body: text ? JSON.parse(text) : undefined }, answer)
        }
        const file = name === '/world/lock.json' ? { body: state.lock ??= getLock(), contentType: 'application/json' } : getFile(name)
        response.writeHead(file ? 200 : 404, { 'content-type': file?.contentType ?? 'text/plain' }).end(file?.body ?? '')
    }).listen(0, '127.0.0.1')
    await new Promise(resolve => server.on('listening', resolve))
    return { state, address: `http://127.0.0.1:${server.address().port}`, stop: () => { server.closeAllConnections(); server.close(); redis?.stop() } }
}

export const launch = async () => (await getPlaywright()).chromium.launch({ args: [ '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding' ] })
