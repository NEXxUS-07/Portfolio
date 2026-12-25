import * as THREE from 'three/webgpu'

export const RED = [ 3, 0.32, 0.12 ], PINK = [ 3, 0.35, 1.3 ], CYAN = [ 0.3, 1.7, 3 ], GOLD = [ 3, 1.5, 0.35 ], WARM = [ 2.2, 1.5, 0.75 ]
export const LINE = [ 0.85, 0.82, 0.78 ]
export const WALLS = [ '#d8cdc8', '#e6cfb4', '#a7aecb', '#dca68c', '#c3abc4', '#cfd4da' ]
export const VERMILION = '#e23a1e', INK = '#241c2c', TILE = '#2f3a4c', STEEL = '#8d8a96', CREAM = '#fff0d8'
export const GLOW = - 2, WET = - 1

// Places in world/city/signs.webp, made by scripts/signs.py: [ x, y, width, height ] in its 2048 pixels
export const PICTURES = {
    konbini: [ 0, 1024, 512, 200 ], ramen: [ 512, 1024, 512, 200 ], sushi: [ 0, 1224, 512, 200 ], game: [ 512, 1224, 512, 200 ],
    drug: [ 0, 1424, 512, 200 ], izakaya: [ 512, 1424, 512, 200 ], cafe: [ 0, 1624, 512, 200 ], books: [ 512, 1624, 512, 200 ],
    koban: [ 0, 1824, 512, 200 ], flowers: [ 512, 1824, 512, 200 ],
    fuji: [ 1024, 512, 512, 512 ], drift: [ 1536, 512, 512, 512 ], wave: [ 1024, 1024, 512, 512 ], cat: [ 1536, 1024, 512, 512 ],
    lantern: [ 1024, 1536, 512, 512 ], station: [ 1536, 1536, 512, 128 ], motorway: [ 1536, 1664, 512, 128 ]
}
export const BIG_SHOPS = [ 'konbini', 'game', 'drug', 'books', 'cafe', 'flowers' ], SMALL_SHOPS = [ 'ramen', 'sushi', 'izakaya' ]

const toUV = ([ x, y, w, h ]) => [ (x + 1) / 2048, 1 - (y + h - 1) / 2048, (w - 2) / 2048, (h - 2) / 2048 ]

/**
 * Pieces of the night city, for the drag race and the motocross: signs, shops, roofs, gates, towers and cars.
 * "Base" is Kit.js or something made from it.
 */
export const NightCity = (Base) => class extends Base
{
    // The picture is shared: the first place that needs it loads it
    async loadSigns()
    {
        const { gate } = this
        const map = await (gate.pictures ??= new THREE.TextureLoader().loadAsync('city/signs.webp?cb=2').catch((error) =>
        {
            gate.pictures = null
            throw error
        }))
        map.colorSpace = THREE.SRGBColorSpace
        map.anisotropy = 4
        gate.letters.value = map
    }

    // Part of the picture on any geometry with a uv from 0 to 1
    addPrint(geometry, place)
    {
        const [ u, v, du, dv ] = toUV(place)
        const { uv } = geometry.attributes
        for(let i = 0; i < uv.count; i++)
            uv.setXY(i, u + uv.getX(i) * du, v + uv.getY(i) * dv)
        geometry.deleteAttribute('normal')
        this.parts.signs.push(geometry)
        return geometry
    }

    addPicture(name, x, y, z, w, h, rotation = 0)
    {
        const geometry = new THREE.PlaneGeometry(w, h)
        geometry.rotateY(rotation)
        geometry.translate(x, y, z)
        return this.addPrint(geometry, PICTURES[name])
    }

    // One of the four patterns, in two colours: waves, hemp leaves, checks, cherry blossoms. "tilt" makes an awning of it
    addPattern(index, x, y, z, w, h, rotation = 0, tilt = 0, colour = 0)
    {
        const count = Math.max(1, Math.round(w / h))
        for(let i = 0; i < count; i++)
        {
            const geometry = new THREE.PlaneGeometry(w / count, h)
            geometry.translate((i + 0.5 - count / 2) * w / count, 0, 0)
            geometry.rotateX(- tilt)
            geometry.rotateY(rotation)
            geometry.translate(x, y, z)
            this.addPrint(geometry, [ 1536 + index * 128, 1792 + colour * 128, 128, 128 ])
        }
    }

    // kind: 'tall' ( 16 of them ), 'wide' ( 8 ) or 'board' ( 2 )
    addSign(kind, index, x, y, z, height, rotation = 0, isDouble = false)
    {
        const ratio = { tall: 0.25, wide: 4, board: 1 }[kind]
        const place = {
            tall: [ index % 8 * 128, Math.floor(index / 8) * 512, 128, 512 ],
            wide: [ 1024 + index % 2 * 512, Math.floor(index / 2) * 128, 512, 128 ],
            board: [ 1024 + index * 512, 512, 512, 512 ]
        }[kind]
        for(const side of isDouble ? [ 0, 1 ] : [ 0 ])
        {
            const geometry = new THREE.PlaneGeometry(height * ratio, height)
            geometry.translate(0, 0, 0.09)
            geometry.rotateY(rotation + side * Math.PI)
            geometry.translate(x, y, z)
            this.addPrint(geometry, place)
        }
        this.addBox(x, y, z, height * ratio * 0.97, height * 0.98, 0.15, INK, 0, [ 0, rotation, 0 ])
    }

    // Japanese roof: wide eaves, turned up at the corners
    addTiles(x, y, z, w, d, colour = TILE, height = 1.5)
    {
        const geometry = new THREE.CylinderGeometry(0.36, 0.7072, 1, 4, 3)
        geometry.rotateY(Math.PI / 4)
        const { position } = geometry.attributes
        for(let i = 0; i < position.count; i++)
        {
            const t = position.getY(i) + 0.5
            const px = position.getX(i), pz = position.getZ(i)
            const corner = Math.min(1, Math.abs(px * pz) * 4.2)
            const bend = 1 - t * (1 - t) * 0.55
            position.setXYZ(i, px * bend * w, (t * t * 0.6 + t * 0.4) * height + corner * (1 - t) * 0.42, pz * bend * d)
        }
        geometry.translate(x, y - 0.1, z)
        this.addPart(geometry, colour)
        this.addBox(x, y + height, z, w * 0.56, 0.24, 0.4, '#465469')
        this.addBox(x, y - 0.12, z, w * 0.86, 0.16, d * 0.86, '#8a3a24')
    }

    addLantern(x, y, z, radius = 0.32)
    {
        const geometry = new THREE.SphereGeometry(radius, 8, 6)
        geometry.scale(1, 1.25, 1)
        geometry.translate(x, y, z)
        this.addPart(geometry, [ 1.7, 0.13, 0.035 ], GLOW)
        for(const side of [ - 1, 1 ])
            this.addBox(x, y + side * radius * 1.18, z, radius * 1.05, radius * 0.24, radius * 1.05, INK)
    }

    addTube(x, y, z, top, bottom, h, colour, kind = 0, sides = 10)
    {
        const geometry = new THREE.CylinderGeometry(top, bottom, h, sides)
        geometry.translate(x, y, z)
        this.addPart(geometry, colour, kind)
    }

    addBall(x, y, z, radius, colour, kind = 0, scale = [ 1, 1, 1 ])
    {
        const geometry = new THREE.SphereGeometry(radius, 14, 10)
        geometry.scale(...scale)
        geometry.translate(x, y, z)
        this.addPart(geometry, colour, kind)
    }

    // Red gate over a road
    addTorii(x, z, rotation, half = 6.2, sign = 6)
    {
        const cos = Math.cos(rotation), sin = Math.sin(rotation)
        const at = (side, y, out = 0) => [ x + side * cos + out * sin, y, z - side * sin + out * cos ]
        for(const side of [ - 1, 1 ])
        {
            const [ px, , pz ] = at(side * half, 0)
            this.addTube(px, 4, pz, 0.42, 0.52, 9, VERMILION)
            this.addTube(px, 0.2, pz, 0.72, 0.78, 1.5, INK)
            this.addSolid(px, - 1, pz, 1.1, 9, 1.1)
            this.addLantern(...at(side * (half - 1.6), 5.8), 0.5)
        }
        const beam = (y, half, h, d, colour, rise = 0) =>
        {
            for(let k = 0; k < 6; k++)
            {
                const a = - half + k * half / 3, b = a + half / 3
                const lift = (t) => Math.pow(Math.abs(t) / half, 3) * rise
                const [ cx, , cz ] = at((a + b) / 2, 0)
                this.addBox(cx, y + (lift(a) + lift(b)) / 2, cz, half / 3 + 0.12, h, d, colour, 0, [ 0, rotation, Math.atan2(lift(b) - lift(a), half / 3), 'YXZ' ])
            }
        }
        beam(6.9, half + 1, 0.6, 0.55, VERMILION)
        beam(8.5, half + 2, 0.6, 0.8, VERMILION, 0.5)
        beam(8.95, half + 2.5, 0.4, 1.15, INK, 0.6)
        const [ sx, , sz ] = at(0, 0, 0)
        this.addSign('wide', sign, sx, 7.75, sz, 1.35, rotation, true)
        for(const out of [ - 0.5, 0.5 ])
        {
            const [ lx, , lz ] = at(0, 0, out)
            this.addNeon(lx, 6.55, lz, half * 2 - 0.4, 0.07, 0.07, RED, 0, [ 0, rotation, 0 ])
        }
    }

    // The tower: red and white, with two decks
    addRedTower(x, z, ground, scale = 1)
    {
        const width = (y) => (0.5 + 5.2 * Math.pow(1 - y / 52, 2.6)) * scale
        const levels = [ 0, 5, 10, 14.5, 19, 23.5, 28, 33, 38, 44 ]
        const corner = (k, y) => [ x + (k === 0 || k === 3 ? - 1 : 1) * width(y), ground + y * scale, z + (k < 2 ? - 1 : 1) * width(y) ]
        for(let i = 0; i < levels.length - 1; i++)
        {
            const colour = i % 2 ? [ 1.15, 0.95, 0.8 ] : [ 1.6, 0.24, 0.07 ]
            const y0 = levels[i], y1 = levels[i + 1]
            for(let k = 0; k < 4; k++)
            {
                this.addBeam(corner(k, y0), corner(k, y1), (0.5 - i * 0.03) * scale, colour, GLOW)
                this.addBeam(corner(k, y1), corner((k + 1) % 4, y1), 0.22 * scale, colour, GLOW)
                this.addBeam(corner(k, y0), corner((k + 1) % 4, y1), 0.16 * scale, colour, GLOW)
                this.addBeam(corner((k + 1) % 4, y0), corner(k, y1), 0.16 * scale, colour, GLOW)
            }
        }
        for(const [ y, w, h ] of [ [ 20, 5.4, 2.4 ], [ 34.4, 2.8, 1.5 ] ])
        {
            this.addBox(x, ground + y * scale, z, w * scale, h * scale, w * scale, '#d9d2cc')
            this.addBox(x, ground + y * scale, z, w * scale + 0.06, h * scale * 0.45, w * scale + 0.06, WARM, GLOW)
        }
        this.addBeam([ x, ground + 44 * scale, z ], [ x, ground + 54 * scale, z ], 0.2 * scale, [ 1.4, 1.2, 1 ], GLOW)
        this.addNeon(x, ground + 54 * scale, z, 0.6, 0.6, 0.6, RED, 0.6)
    }

    // Tall building seen from far: windows, a screen or a sign, red lights on top
    addSkyline(x, y, z, w, h, d, index, rotation)
    {
        this.addWall(x, y, z, w, h, d, WALLS[index % 6], 0.24 + index * 0.17 % 0.3)
        this.addBox(x, y + h + 0.15, z, w + 0.3, 0.5, d + 0.3, INK)
        this.addBox(x + w * 0.2, y + h + 0.9, z, w * 0.4, 1.4, d * 0.4, STEEL)
        for(const side of [ - 1, 1 ])
            this.addNeon(x + side * w * 0.48, y + h + 0.6, z + Math.cos(rotation) * d * 0.48, 0.3, 0.3, 0.3, RED, 0.6)
        const face = z + Math.cos(rotation) * (d / 2 + 0.15)
        if(index % 3 === 0)
            this.addPicture([ 'wave', 'cat', 'fuji', 'drift' ][index / 3 % 4], x, y + h * 0.72, face, w * 0.76, w * 0.76, rotation)
        else if(index % 3 === 1)
            for(const side of [ - 1, 1 ])
                this.addSign('tall', (index * 5 + side + 1) % 16, x + side * w * 0.36, y + h * 0.66, face, Math.min(9, h * 0.4), rotation)
        else
            this.addSign('wide', index % 8, x, y + h * 0.8, face, w * 0.2, rotation)
    }

    // Low coupe of the eighties and nineties, with a wing. Forward is +x. A taxi has a lamp on the roof
    getCar(colour, isTaxi = false)
    {
        return this.getPiece(() =>
        {
            const body = (points, half, paint, kind = 0) =>
            {
                const shape = new THREE.Shape(points.map(([ x, y ]) => new THREE.Vector2(x, y)))
                const geometry = new THREE.ExtrudeGeometry(shape, { depth: half * 2, bevelEnabled: false })
                geometry.translate(0, 0, - half)
                this.addPart(geometry, paint, kind)
            }
            if(isTaxi)
            {
                body([ [ - 2.2, 0.3 ], [ 2.2, 0.28 ], [ 2.24, 0.62 ], [ 2, 0.84 ], [ 0.95, 0.95 ], [ - 1.6, 0.98 ], [ - 2.2, 0.92 ] ], 0.88, colour)
                body([ [ 1.05, 0.93 ], [ 0.5, 1.46 ], [ - 1.15, 1.48 ], [ - 1.6, 0.95 ] ], 0.74, '#1a1622')
                body([ [ 0.46, 1.42 ], [ - 1.15, 1.44 ], [ - 1.15, 1.54 ], [ 0.42, 1.52 ] ], 0.76, colour)
                this.addBox(- 0.3, 1.66, 0, 0.3, 0.22, 0.7, [ 2.6, 2, 0.9 ], GLOW)
                for(const side of [ - 1, 1 ])
                    this.addBox(- 0.1, 0.72, side * 0.885, 3.4, 0.16, 0.02, '#2a6a5e')
            }
            else
            {
                body([ [ - 2.15, 0.28 ], [ 2.15, 0.24 ], [ 2.2, 0.55 ], [ 1.9, 0.74 ], [ 0.75, 0.86 ], [ - 1.5, 0.92 ], [ - 2.15, 0.86 ] ], 0.88, colour)
                body([ [ 0.85, 0.84 ], [ 0.15, 1.28 ], [ - 0.95, 1.3 ], [ - 1.7, 0.9 ] ], 0.72, '#1a1622')
                body([ [ 0.12, 1.25 ], [ - 0.95, 1.27 ], [ - 0.95, 1.34 ], [ 0.08, 1.32 ] ], 0.74, colour)
                this.addBox(- 1.98, 1.2, 0, 0.4, 0.05, 1.7, colour)
                this.addBox(0.1, 0.15, 0, 3, 0.05, 1.5, [ 1.6, 0.2, 1.1 ], GLOW)
            }
            this.addBox(0, 0.24, 0, 4, 0.14, 1.86, INK)
            for(const side of [ - 1, 1 ])
            {
                if(!isTaxi)
                    this.addBox(- 1.95, 1.05, side * 0.6, 0.1, 0.32, 0.06, INK)
                this.addBox(2.16, 0.55, side * 0.58, 0.1, 0.16, 0.42, [ 3, 2.7, 2.1 ], GLOW)
                this.addBox(- 2.16, 0.68, side * 0.56, 0.06, 0.16, 0.5, [ 3, 0.15, 0.08 ], GLOW)
                for(const x of [ - 1.35, 1.35 ])
                {
                    const wheel = (radius, width, sides, paint) =>
                    {
                        const geometry = new THREE.CylinderGeometry(radius, radius, width, sides)
                        geometry.rotateX(Math.PI / 2)
                        geometry.translate(x, 0.34, side * 0.8)
                        this.addPart(geometry, paint)
                    }
                    wheel(0.34, 0.26, 12, INK)
                    wheel(0.21, 0.28, 6, '#e6e0d8')
                }
            }
        })
    }
}
