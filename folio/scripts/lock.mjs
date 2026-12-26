// The lock of a build: a number for every file the site gives out, made with it. "node scripts/lock.mjs" compares the files with it,
// "--write" makes it new (scripts/install.mjs does that). The kept copy of the page is compared with it too, see /sw.js
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
const site = path.join(path.dirname(new URL(import.meta.url).pathname), '../..'), file = path.join(site, 'world/lock.json')
const list = (name) => fs.readdirSync(path.join(site, name), { withFileTypes: true }).flatMap(item => item.isDirectory() ? list(`${name}/${item.name}`) : [ `${name}/${item.name}` ])

export const make = () =>
{
    const files = {}
    for(const name of [ '/index.html', '/sw.js', ...list('/world').filter(name => name !== '/world/lock.json').sort() ])
        files[name] = createHash('sha256').update(fs.readFileSync(path.join(site, name))).digest('hex')
    return { version: fs.readFileSync(path.join(site, 'index.html'), 'utf8').match(/assets\/(index-[\w-]+)\.js/)?.[1] ?? null, files }
}
export const write = () => { fs.writeFileSync(file, `${JSON.stringify(make(), null, 1)}\n`) }
export const compare = () =>
{
    const was = JSON.parse(fs.readFileSync(file, 'utf8')), now = make(), names = new Set([ ...Object.keys(was.files), ...Object.keys(now.files) ])
    return { version: was.version, count: Object.keys(was.files).length, changed: [ ...names ].filter(name => was.files[name] !== now.files[name]) }
}
if(process.argv[1] === new URL(import.meta.url).pathname)
{
    process.argv.includes('--write') && write()
    const { version, count, changed } = compare()
    console.log(changed.length ? `Not as locked:\n${changed.join('\n')}` : `${count} files as locked, ${version}`)
    process.exit(changed.length ? 1 : 0)
}
