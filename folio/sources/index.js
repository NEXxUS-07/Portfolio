import './threejs-override.js'
import { Game } from './Game/Game.js'
import consoleLog from './data/consoleLog.js'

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
