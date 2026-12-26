import { Game } from './Game.js'

/**
 * Phones: asks to turn the phone, and fills the screen once it is sideways.
 * Browsers only allow full screen after a touch or a real turn of the phone. iPhones don't allow it at all,
 * except for a page saved on the home screen.
 */
export class TurnPhone
{
    constructor()
    {
        this.game = Game.getInstance()
        if(!this.game.quality.isMobile)
            return

        this.root = document.documentElement
        this.element = this.game.domElement.querySelector('.js-turn')
        this.trigger = this.game.domElement.querySelector('.js-screen-trigger')
        this.isApp = !!navigator.standalone || matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches
        this.canFill = !this.isApp && !!(this.root.requestFullscreen || this.root.webkitRequestFullscreen) && (document.fullscreenEnabled ?? document.webkitFullscreenEnabled ?? true)
        this.sideways = matchMedia('(orientation: landscape)')
        this.isWanted = this.canFill && this.sideways.matches
        this.isLocked = false

        this.setHint()
        this.setTurn()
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
                'You see more of the road that way. For full screen, tap Share, then "Add to Home Screen", and open it from there.'
        }
        go.addEventListener('click', async () =>
        {
            this.hide()
            await this.fill(true)
        })
        this.element.querySelector('.js-turn-stay').addEventListener('click', () => { this.hide() })

        if(!this.sideways.matches)
            this.element.classList.add('is-visible')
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
        if(!this.element)
            return
        if(this.canFill)
            await this.fill(true)
        else if(this.isApp)
            await screen.orientation?.lock?.('landscape').catch(() => {})
        if(!this.sideways.matches)
            setTimeout(() => { this.sideways.matches || this.element.classList.add('is-visible') }, 400)
    }

    leave()
    {
        this.isLeaving = this.isFull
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
            else
            {
                this.isWanted = false
                if(!this.isLocked)
                    this.leave()
            }
        }

        // A turn of the phone counts as a permission only inside this event
        if(screen.orientation?.addEventListener)
            screen.orientation.addEventListener('change', turned)
        else
            this.sideways.addEventListener?.('change', turned)
        // Without the event above, the hint still has to go
        this.sideways.addEventListener?.('change', () => { if(this.sideways.matches) this.hide() })

        if(!this.canFill)
            return

        addEventListener('pointerup', () =>
        {
            if(this.isWanted && this.sideways.matches && !this.isFull)
                this.fill()
        }, true)

        const changed = () =>
        {
            this.trigger.classList.toggle('is-active', this.isFull)
            this.trigger.setAttribute('aria-pressed', this.isFull)
            if(this.isFull)
                return
            this.isLocked = false
            // Pushed out by a message or a gesture in the middle of a trail: the next touch brings it back
            this.isWanted = !this.isLeaving && !!this.game.world?.trail?.run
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
