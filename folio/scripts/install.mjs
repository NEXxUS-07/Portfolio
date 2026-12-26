// Copies the built page into the site: /index.html plus hashed bundles in /world/assets.
import fs from 'node:fs'
import path from 'node:path'
import { getPage } from './page.mjs'
import { write } from './lock.mjs'
const here = path.dirname(new URL(import.meta.url).pathname)
const dist = path.join(here, '../dist'), site = path.join(here, '../..')
fs.rmSync(path.join(site, 'world/assets'), { recursive: true, force: true })
fs.cpSync(path.join(dist, 'assets'), path.join(site, 'world/assets'), { recursive: true })
fs.writeFileSync(path.join(site, 'index.html'), getPage(fs.readFileSync(path.join(dist, 'index.html'), 'utf8')))
write()
