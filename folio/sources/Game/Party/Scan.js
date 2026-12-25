import { Game } from '../Game.js'

const EVERY = 120               // Milliseconds between two looks at the picture
const SIZE = 480

// Only codes of this site, or the number alone
const getRoom = (text) => text.match(/^([1-9]\d{4})$/)?.[1] ?? (() =>
{
    try
    {
        const url = new URL(text)
        return url.host === location.host ? url.hash.match(/join=([1-9]\d{4})(?!\d)/)?.[1] ?? null : null
    }
    catch(error) { return null }
})()

// The one of the browser, or a small library for those without (iPhone, Firefox)
const getReader = async () =>
{
    try
    {
        if((await globalThis.BarcodeDetector?.getSupportedFormats())?.includes('qr_code'))
        {
            const detector = new BarcodeDetector({ formats: [ 'qr_code' ] })
            return async (canvas) => (await detector.detect(canvas)).map(({ rawValue }) => rawValue)
        }
    }
    catch(error) {}
    const { default: read } = await import('jsqr')
    return async (canvas, context) =>
    {
        const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height)
        const code = read(data, width, height, { inversionAttempts: 'dontInvert' })
        return code ? [ code.data ] : []
    }
}

/**
 * Opens the camera until it sees the code of a room. Pictures never leave the device. Gives the number, or null
 */
export const scanRoom = () => new Promise((resolve) =>
{
    const game = Game.getInstance(), element = document.createElement('div')
    element.className = 'party-scan'
    element.setAttribute('role', 'dialog')
    element.setAttribute('aria-label', 'Scan the code of a friend')
    element.innerHTML = /* html */`
        <video playsinline muted></video>
        <div class="frame" aria-hidden="true"><i></i></div>
        <p role="status">Opening the camera…</p>
        <button class="close" aria-label="Close"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg></button>`
    const video = element.querySelector('video'), text = element.querySelector('p')
    let stream = null, timer = null, isDone = false

    const end = (room) =>
    {
        if(isDone)
            return
        isDone = true
        clearTimeout(timer)
        stream?.getTracks().forEach(track => track.stop())
        element.remove()
        removeEventListener('keydown', onKey, true)
        resolve(room)
    }
    const onKey = (event) =>
    {
        event.stopPropagation()
        event.code === 'Escape' && end(null)
    }
    for(const type of [ 'pointerdown', 'touchstart', 'wheel' ])
        element.addEventListener(type, (event) => { event.stopPropagation() }, { passive: true })
    element.querySelector('.close').addEventListener('click', () => { end(null) })
    addEventListener('keydown', onKey, true)
    game.domElement.append(element)

    const start = async () =>
    {
        if(!navigator.mediaDevices?.getUserMedia)
            throw Object.assign(new Error(), { name: 'NotFoundError' })
        const [ camera, read ] = await Promise.all([ navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } } }), getReader() ])
        stream = camera
        if(isDone)
            return stream.getTracks().forEach(track => track.stop())
        video.srcObject = stream
        await video.play()
        text.textContent = 'Point at the code of a friend'
        const canvas = document.createElement('canvas'), context = canvas.getContext('2d', { willReadFrequently: true })
        const look = async () =>
        {
            const { videoWidth: width, videoHeight: height } = video, side = Math.min(width, height)
            if(side)
            {
                canvas.width = canvas.height = SIZE
                context.drawImage(video, (width - side) / 2, (height - side) / 2, side, side, 0, 0, SIZE, SIZE)
                const codes = await read(canvas, context).catch(() => []), room = codes.map(getRoom).find(Boolean)
                if(room)
                {
                    game.haptics?.play('land', 0.6)
                    game.audio.groups.get('click')?.play()
                    return end(room)
                }
                if(codes.length)
                    text.textContent = 'This is not a code of a room'
            }
            if(!isDone)
                timer = setTimeout(look, EVERY)
        }
        look()
    }
    start().catch(({ name }) =>
    {
        element.classList.add('is-failed')
        text.textContent = name === 'NotAllowedError' ? 'The camera is not allowed. Allow it for this site in the browser, or type the number.' : name === 'NotFoundError' ? 'No camera here. Type the number instead.' : 'The camera does not start. Type the number instead.'
    })
})
