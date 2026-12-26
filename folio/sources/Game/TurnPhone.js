import { Game } from './Game.js'

/**
 * The game fills the screen, on laptops and phones. Browsers only allow that after a click, a key, a touch or a real turn of
 * the phone, so the first one of them does it. iPhones don't allow it at all, except for a page saved on the home screen.
 * Phones are also asked to be turned, for two seconds.
 */
const HINT = 2000
export class TurnPhone
{
    constructor()
    {
        this.game = Game.getInstance()
        this.isPhone = this.game.quality.isMobile
        this.root = document.documentElement
        this.element = this.game.domElement.querySelector('.js-turn')
        this.trigger = this.game.domElement.querySelector('.js-screen-trigger')
        this.isApp = !!navigator.standalone || matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches
        this.canFill = !this.isApp && !!(this.root.requestFullscreen || this.root.webkitRequestFullscreen) && (document.fullscreenEnabled ?? document.webkitFullscreenEnabled ?? true)
        this.sideways = matchMedia('(orientation: landscape)')
        this.isWanted = this.canFill
        this.isLocked = false

        if(this.isPhone)
        {
            this.setHint()
            this.setTurn()
        }
        if(this.canFill)
            this.setFill()
    }

    get isFull()
    {
        return !!(document.fullscreenElement || document.webkitFullscreenElement)
    }

    setHint()
    {
        const go = this.element.querySelector('.js-turn-go')
        if(!this.canFill)
        {
            go.remove()
            this.element.querySelector('.js-turn-text').textContent = this.isApp ?
                'You see more of the road that way.' :
                'Full screen: tap Share, then "Add to Home Screen".'
        }
        go.addEventListener('click', async () =>
        {
            this.hide()
            await this.fill(true)
        })
        this.element.querySelector('.js-turn-stay').addEventListener('click', () => { this.isUpright = true; this.hide() })
        this.ask()
    }

    // Says it, and goes again by itself
    ask()
    {
        if(this.sideways.matches)
            return
        this.element.classList.add('is-visible')
        clearTimeout(this.timer)
        this.timer = setTimeout(() => { this.hide() }, HINT)
    }

    hide()
    {
        this.element.classList.remove('is-visible')
    }

    async fill(isTurning = false)
    {
        try
        {
            if(!this.isFull)
                await (this.root.requestFullscreen?.({ navigationUI: 'hide' }) ?? this.root.webkitRequestFullscreen())
            this.isWanted = false
        }
        catch(error) { return }     // Not allowed now: the next touch tries again

        if(!this.isPhone)
        {
            // Escape closes panels in the game. Held down it still leaves the full screen
            navigator.keyboard?.lock?.([ 'Escape' ]).catch((error) => { console.info('Escape leaves the full screen here', error.name) })
            return
        }

        // Sideways it stays sideways: a ride leans the phone, and must not turn the picture
        if(!isTurning && !this.sideways.matches)
            return
        try
        {
            await screen.orientation.lock('landscape')
            this.isLocked = true
        }
        catch(error) {}             // The phone has to be turned by hand
    }

    // A game begins, out of a tap: sideways, on the full screen and locked. Where the browser doesn't allow it the hint asks for it
    async play()
    {
        if(!this.isPhone)
            return this.isWanted ? this.fill() : null
        if(this.canFill)
            await this.fill(true)
        else if(this.isApp)
            await screen.orientation?.lock?.('landscape').catch(() => {})
        if(!this.sideways.matches)
            setTimeout(() => { this.ask() }, 400)
    }

    leave()
    {
        this.isLeaving = this.isFull
        this.isWanted = false
        if(this.isLocked)
            screen.orientation.unlock()
        this.isLocked = false
        if(this.isFull)
            (document.exitFullscreen ?? document.webkitExitFullscreen).call(document)
    }

    setTurn()
    {
        const turned = () =>
        {
            if(this.sideways.matches)
            {
                this.hide()
                if(this.canFill && !this.isFull)
                {
                    this.isWanted = true
                    this.fill()
                }
            }
        }

        // A turn of the phone counts as a permission only inside this event
        if(screen.orientation?.addEventListener)
            screen.orientation.addEventListener('change', turned)
        else
            this.sideways.addEventListener?.('change', turned)
        // Without the event above, the hint still has to go
        this.sideways.addEventListener?.('change', () => { if(this.sideways.matches) this.hide() })
    }

    setFill()
    {
        const first = ({ target, key }) =>
        {
            // Links open another page, and the button does it itself
            if(!this.isWanted || this.isFull || key === 'Escape' || target?.closest?.('a[href], .js-screen-trigger, .js-turn'))
                return
            this.fill(this.isPhone && !this.isUpright)
        }
        addEventListener('pointerup', first, true)
        addEventListener('keydown', first, true)

        const changed = () =>
        {
            this.trigger.classList.toggle('is-active', this.isFull)
            this.trigger.setAttribute('aria-pressed', this.isFull)
            if(this.isFull)
                return
            this.isLocked = false
            // Pushed out by a message or a gesture in the middle of a trail: the next touch brings it back
            this.isWanted = this.isPhone && !this.isLeaving && !!this.game.world?.trail?.run
            this.isLeaving = false
        }
        document.addEventListener('fullscreenchange', changed)
        document.addEventListener('webkitfullscreenchange', changed)

        this.trigger.classList.add('is-usable')
        this.trigger.addEventListener('click', () =>
        {
            if(this.isFull)
                this.leave()
            else
                this.fill(true)
        })
    }
}
