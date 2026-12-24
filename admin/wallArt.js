// What visitors leave on the wall: drawn the same way in the world, in the window of the visitor and here in the studio.
export const GRID = { width: 400, height: 200 }     // A signature is written in whole numbers inside this
export const COLOURS = [ '#ffb95e', '#ff5a26', '#ff6fb1', '#8fe8ff', '#d5ff95', '#fff3e2' ]

// Layers of a sticker, on a square of 24: [ shape, colour, is it a line ]
export const STICKERS = {
    star: [ [ 'M12 2l3 6.600 7.200.8-5.400 4.800 1.600 7.100L12 17.600l-6.400 3.700 1.600-7.100L1.800 9.400 9 8.600z', '#ffc52e' ] ],
    heart: [ [ 'M12 21C5 15.500 2 12 2 8a5 5 0 0 1 10-1.500A5 5 0 0 1 22 8c0 4-3 7.500-10 13z', '#ff4f6d' ], [ 'M6 6.500a3 3 0 0 0-1.500 2', '#ffd9dd', true ] ],
    flame: [ [ 'M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-2.500 1.200-4 2.400-5 0 2 1 3 2 3 1.200-3-.8-6 1.600-10z', '#ff5a26' ], [ 'M12 13c.5 1.500 2.500 2.300 2.500 4.300a2.500 2.500 0 0 1-5 0c0-2 1.800-2.800 2.500-4.300z', '#ffd24a' ] ],
    bolt: [ [ 'M14 2 5 13.500h5.500L9 22l10-12.500h-6z', '#ffd24a' ] ],
    crown: [ [ 'M3 7l5 4.500L12 4l4 7.500L21 7l-2 12H5z', '#ffb02e' ], [ 'M5.500 16.200h13', '#c2410c', true ] ],
    smile: [ [ 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z', '#ffd24a' ], [ 'M8.500 8.600v1.600M15.500 8.600v1.600M7.500 14c1.800 3.600 7.200 3.600 9 0', '#2b2233', true ] ],
    bike: [ [ 'M5.500 12.500a4.200 4.200 0 1 0 0 8.400 4.200 4.200 0 0 0 0-8.400zM18.500 12.500a4.200 4.200 0 1 0 0 8.400 4.200 4.200 0 0 0 0-8.400z', '#2b2233' ], [ 'M4 9.500l5.500-1 3 1.500 4-3.500 2.500 1-3 5.500-3 3.500H9.500L8 12z', '#7bd13b' ], [ 'M5.500 16.700h.1M18.500 16.700h.1M16 6l-1-2.500h2.500M18.500 16.500L16.300 7', '#fff3e2', true ] ],
    diamond: [ [ 'M6 4h12l4 6-10 11L2 10z', '#58c9f5' ], [ 'M2.500 10h19M8.500 10L12 20l3.500-10L12 4.500z', '#d9f6ff', true ] ],
    trophy: [ [ 'M7 3h10v2h4c0 4-1.500 6-4.600 6.300A5 5 0 0 1 13.300 14v3H16v4H8v-4h2.700v-3a5 5 0 0 1-3.100-2.700C4.500 11 3 9 3 5h4z', '#ffc52e' ], [ 'M10 5.500v4', '#fff3c9', true ] ],
    rocket: [ [ 'M8 14l-4 3v4l4-2zM16 14l4 3v4l-4-2z', '#ff5a26' ], [ 'M12 1.500c4.300 3.500 5.200 9 4 16H8c-1.200-7-.3-12.500 4-16z', '#fff3e2' ], [ 'M12 7a2.200 2.200 0 1 0 0 4.400A2.200 2.200 0 0 0 12 7z', '#3aa0ff' ], [ 'M10 18.500h4l-2 4z', '#ffc52e' ] ],
    ghost: [ [ 'M5 21V10a7 7 0 0 1 14 0v11l-2.300-2-2.400 2L12 19l-2.300 2-2.400-2z', '#c9b6ff' ], [ 'M9.500 9.500v1.600M14.500 9.500v1.600', '#2b2233', true ] ],
    helmet: [ [ 'M2.500 14C2.500 7.500 7 3.500 12.500 3.500S21.500 8 21.500 13v6.500H14L12 15z', '#29c7a0' ], [ 'M12 10.500h9.300V14H13z', '#2b2233' ], [ 'M6 9.500c1-1.800 2.300-2.800 4-3.300', '#d5fff2', true ] ]
}

const shapes = new Map()
const getShape = (path) =>
{
    if(!shapes.has(path))
        shapes.set(path, new Path2D(path))
    return shapes.get(path)
}

export function drawSticker(context, name, x, y, size)
{
    const layers = STICKERS[name]
    if(!layers)
        return
    context.save()
    context.translate(x, y)
    context.scale(size / 28, size / 28)
    context.translate(2, 2)
    context.lineJoin = context.lineCap = 'round'
    // Cut out of white paper
    for(const [ width, colour ] of [ [ 4, '#ffffff' ], [ 1.3, '#2b2233' ] ])
    {
        context.lineWidth = width
        context.strokeStyle = colour
        for(const [ path, , isLine ] of layers)
            if(!isLine)
                context.stroke(getShape(path))
    }
    context.lineWidth = 1.5
    for(const [ path, colour, isLine ] of layers)
    {
        context[isLine ? 'strokeStyle' : 'fillStyle'] = colour
        context[isLine ? 'stroke' : 'fill'](getShape(path))
    }
    context.restore()
}

// Soft corners between the points
export function drawSignature(context, strokes, colour, x, y, width, height)
{
    const scale = Math.min(width / GRID.width, height / GRID.height)
    context.save()
    context.translate(x + (width - GRID.width * scale) / 2, y + (height - GRID.height * scale) / 2)
    context.scale(scale, scale)
    context.strokeStyle = colour
    context.lineWidth = 9
    context.lineJoin = context.lineCap = 'round'
    for(const s of strokes)
    {
        context.beginPath()
        context.moveTo(s[0], s[1])
        for(let i = 2; i < s.length - 2; i += 2)
            context.quadraticCurveTo(s[i], s[i + 1], (s[i] + s[i + 2]) / 2, (s[i + 1] + s[i + 3]) / 2)
        context.lineTo(s[s.length - 2] + 0.1, s[s.length - 1])
        context.stroke()
    }
    context.restore()
}

// One thing with the name under it. "flag" is the picture of the country
export function drawEntry(context, entry, x, y, width, height, flag = null)
{
    const text = height * 0.24, room = height - text
    if(entry.k === 'sign')
        drawSignature(context, entry.s, COLOURS[entry.c] ?? COLOURS[0], x + width * 0.05, y, width * 0.9, room)
    else if(entry.k === 'sticker')
        drawSticker(context, entry.s, x + width / 2 - room / 2, y, room)
    else if(flag)
        context.drawImage(flag, x + width / 2 - room * 0.7, y + room * 0.03, room * 1.4, room * 0.94)
    context.fillStyle = '#fff3e2'
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.font = `700 ${text * 0.98}px "Amatic SC", sans-serif`
    context.fillText(entry.n, x + width / 2, y + height - text * 0.42, width * 0.96)
}
