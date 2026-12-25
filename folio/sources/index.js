import './threejs-override.js'
import { Game } from './Game/Game.js'
import consoleLog from './data/consoleLog.js'

// A new version came while the page was open: its parts have other names now. Loads the page again, instead of a button that does nothing
addEventListener('vite:preloadError', () =>
{
    const last = Number(sessionStorage.getItem('ride-reloaded') ?? 0)
    if(Date.now() - last < 60000)
        return
    sessionStorage.setItem('ride-reloaded', String(Date.now()))
    location.reload()
})

if(import.meta.env.VITE_LOG)
    console.log(
        ...consoleLog
    )

if(import.meta.env.VITE_GAME_PUBLIC)
    window.game = new Game()
else
    new Game()

// Anonymous visit count, read in /admin
if(import.meta.env.PROD && location.protocol === 'https:')
    fetch('/api/studio?op=visit', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Studio': '1' }, body: '{"view":"tour"}' }).catch(() => {})
