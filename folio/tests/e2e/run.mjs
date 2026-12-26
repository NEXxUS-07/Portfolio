// npm run test:game                  everything, two browsers at a time
// npm run test:game -- map memory    only sections with these words, KEEP=1 uses the last test build
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { SECTIONS } from './sections.mjs'

const here = path.dirname(new URL(import.meta.url).pathname), folio = path.join(here, '../..'), words = process.argv.slice(2)
if(words[0] === '--one')
{
    const start = Date.now()
    try
    {
        const kit = await SECTIONS[words[1]](), { problems, note } = kit
        await kit.browser.close()
        if(problems.length)
            throw new Error(`${problems.length} problems\n      ${[ ...new Set(problems) ].slice(0, 6).join('\n      ')}`)
        console.log(`ok    ${words[1]}  ${((Date.now() - start) / 1000).toFixed(0)} s${note ? `\n      ${note}` : ''}`)
        process.exit(0)
    }
    catch(error)
    {
        console.log(`FAIL  ${words[1]}  ${((Date.now() - start) / 1000).toFixed(0)} s\n      ${String(error?.stack ?? error).slice(0, 1400)}`)
        process.exit(1)
    }
}
const names = Object.keys(SECTIONS).filter(name => !words.length || words.some(word => name.includes(word)))
if(!process.env.KEEP || !fs.existsSync(path.join(folio, 'dist-test/index.html')))
    execFileSync('npx', [ 'vite', 'build', '--outDir', '../dist-test', '--logLevel', 'error' ], { cwd: folio, stdio: 'inherit', env: { ...process.env, VITE_GAME_PUBLIC: '1' } })
let failed = 0
const next = async () =>
{
    for(let name; name = names.shift();)
    {
        const isBad = await new Promise(resolve =>
        {
            const child = spawn(process.execPath, [ path.join(here, 'run.mjs'), '--one', name ], { stdio: [ 'ignore', 'inherit', 'inherit' ] })
            child.on('exit', (code) => { resolve(code !== 0) })
        })
        // Not "+= await": two of these run at once
        if(isBad)
            failed++
    }
}
await Promise.all(Array.from({ length: Number(process.env.JOBS) || 2 }, next))
console.log(failed ? `${failed} failed` : 'All passed')
process.exit(failed ? 1 : 0)
