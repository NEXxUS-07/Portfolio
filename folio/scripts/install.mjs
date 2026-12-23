// Copies the built page into the site: /index.html plus hashed bundles in /world/assets.
import fs from 'node:fs'
import path from 'node:path'
const here = path.dirname(new URL(import.meta.url).pathname)
const dist = path.join(here, '../dist'), site = path.join(here, '../..')
fs.rmSync(path.join(site, 'world/assets'), { recursive: true, force: true })
fs.cpSync(path.join(dist, 'assets'), path.join(site, 'world/assets'), { recursive: true })
let html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8')
// Everything the game loads is relative, so point the page at /world/.
html = html.replace(/<head>/, '<head>\n    <base href="/world/">').replace(/(href|src)="\/(?!world\/|\/)(behindTheScene|favicons|intro|palette|respawns|areas|vehicle|ui)/g, '$1="/world/$2')
fs.writeFileSync(path.join(site, 'index.html'), html)
