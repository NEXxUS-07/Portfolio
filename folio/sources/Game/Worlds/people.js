import { cloud, coat, loft, orb, plain } from './skins.js'

// Somebody, feet on 0, looks along +x. In hides, or with "uniform" in shirt and trousers. "down" is how far the hip is lower, "hands" where they are
export const person = ({ uniform = null, hat = null, skin = '#6b3d26', hide = '#a8743f', hair = '#1e1512', beard = null, size = 1, down = 0, lean = 0, hands = [ [ 0.2, 0.75, 0.3 ], [ 0.2, 0.75, - 0.3 ] ], isWoman = false, paint = true }) =>
{
    const own = coat(skin, skin, { rough: 0.14, fine: 16, spot: '#f2e2c2', mark: (p) => paint && Math.abs(p.y - 1.22 + down) < 0.018 ? 0.8 : 0 }), fur = coat(hide, hide, { rough: 0.4, fine: 30, spot: '#4a2c18', mark: (p) => cloud(p.x * 14, p.y * 14, p.z * 14) > 0.66 ? 0.7 : 0 }), dark = plain(hair, 0.35), cloth = uniform && coat(uniform[0], uniform[0], { rough: 0.12, fine: 18 }), trousers = uniform && coat(uniform[1], uniform[1], { rough: 0.12, fine: 18 }), body = own
    const hip = 0.86 - down, chest = [ lean * 0.6, hip + 0.4 ], head = [ lean, hip + 0.76 ]
    const pieces = [
        loft([ [ 0, hip - 0.04, 0, 0.1, 0.14 ], [ lean * 0.2, hip + 0.14, 0, 0.115, 0.15 ], [ chest[0], chest[1], 0, 0.13, 0.2 ], [ lean * 0.75, hip + 0.54, 0, 0.07, 0.14 ], [ lean * 0.8, hip + 0.6, 0, 0.055 ], [ lean * 0.95, hip + 0.68, 0, 0.052 ] ], cloth ?? body, { sides: 12, steps: 4 }),
        uniform ? loft([ [ 0, hip - 0.06, 0, 0.128, 0.16 ], [ 0, hip + 0.06, 0, 0.13, 0.165 ] ], plain('#2f2620'), { sides: 12, steps: 1 }) : loft([ [ 0, hip + 0.1, 0, 0.15, 0.18 ], [ 0.01, hip - 0.1, 0, 0.18, 0.21 ], [ 0.01, hip - 0.28, 0, 0.2, 0.22 ] ], fur, { sides: 14, steps: 3, flare: (a, t) => Math.cos(a * 6) * 0.1 * t }),
        orb(0.13, body, [ head[0], head[1] + 0.06, 0 ], [ 1, 1.18, 0.9 ], { detail: 3 }), orb(0.026, body, [ head[0] + 0.13, head[1] + 0.04, 0 ], [ 1, 1, 1.1 ]),
        orb(0.14, dark, [ head[0] - 0.035, head[1] + 0.12, 0 ], [ 1, 1, 1 ], { detail: 2 }),
        ...[ - 1, 1 ].flatMap(s => [ orb(0.02, plain('#f0e8dc'), [ head[0] + 0.112, head[1] + 0.085, s * 0.045 ], [ 0.7, 0.8, 1 ]), orb(0.011, plain('#120d0a'), [ head[0] + 0.126, head[1] + 0.085, s * 0.045 ]), orb(0.03, body, [ head[0], head[1] + 0.06, s * 0.12 ], [ 0.6, 1, 0.5 ]) ]),
        ...[ 1, - 1 ].map((s, i) => { const [ x, y, z ] = hands[i], from = [ chest[0], hip + 0.5, s * 0.18 ]; return loft([ [ ...from, 0.055 ], [ (from[0] + x) / 2 - 0.05, (from[1] + y) / 2 - 0.1, (from[2] + z) / 2 + s * 0.09, 0.042 ], [ x, y, z, 0.032 ], [ x + 0.06, y + 0.01, z, 0.036 ] ], body, { sides: 7, steps: 3 }) }),
        // Standing, or with the knees up
        ...[ - 1, 1 ].map(s => down > 0.3 ? loft([ [ 0, hip - 0.04, s * 0.1, 0.085 ], [ 0.36, hip + 0.2, s * 0.15, 0.065 ], [ 0.42, 0.06, s * 0.14, 0.04 ], [ 0.56, 0.03, s * 0.14, 0.035 ] ], trousers ?? body, { sides: 8, steps: 3 }) : loft([ [ 0, hip - 0.04, s * 0.1, 0.09 ], [ 0.03, hip * 0.52, s * 0.11, 0.062 ], [ 0, 0.07, s * 0.11, 0.042 ], [ 0.15, 0.03, s * 0.115, 0.035 ] ], trousers ?? body, { sides: 8, steps: 3 }))
    ]
    if(beard)
        pieces.push(loft([ [ head[0] + 0.07, head[1] + 0.02, 0, 0.07, 0.085 ], [ head[0] + 0.1, head[1] - 0.12, 0, 0.05, 0.06 ], [ head[0] + 0.08, head[1] - 0.26, 0, 0.012 ] ], plain(beard, 0.3), { sides: 8, steps: 2 }))
    if(uniform)
        for(const [ i, s ] of [ 1, - 1 ].entries())
        {
            // Sleeve, badge on the shoulder and boots
            const [ x, y, z ] = hands[i], from = [ chest[0], hip + 0.5, s * 0.18 ], to = [ (from[0] + x) / 2 - 0.05, (from[1] + y) / 2 - 0.1, (from[2] + z) / 2 + s * 0.09 ], k = 0.72
            pieces.push(loft([ [ ...from, 0.066 ], [ ...from.map((v, n) => v + (to[n] - v) * k), 0.056 ] ], cloth, { sides: 8, steps: 2 }), orb(0.03, plain('#ff8a2c'), from.map((v, n) => v + (to[n] - v) * 0.4 + (n === 2 ? s * 0.055 : 0)), [ 1, 1, 0.4 ]), orb(0.07, plain('#2a211b'), down > 0.3 ? [ 0.5, 0.05, s * 0.14 ] : [ 0.06, 0.05, s * 0.115 ], [ 1.6, 0.8, 0.8 ]))
        }
    if(hat)
        pieces.push(orb(0.15, plain(hat[1], 0.12), [ head[0] - 0.01, head[1] + 0.15, 0 ], [ 1.05, 0.72, 0.98 ], { detail: 2 }), hat[0] === 'brim' ? orb(0.26, plain(hat[1], 0.12), [ head[0], head[1] + 0.13, 0 ], [ 1, 0.09, 0.95 ], { detail: 2 }) : orb(0.12, plain(hat[1], 0.12), [ head[0] + 0.14, head[1] + 0.12, 0 ], [ 1, 0.16, 0.9 ], { detail: 2 }))
    if(isWoman)
        pieces.push(loft([ [ head[0] - 0.08, head[1] + 0.12, 0, 0.12, 0.13 ], [ head[0] - 0.14, head[1] - 0.08, 0, 0.07, 0.12 ], [ head[0] - 0.12, head[1] - 0.24, 0, 0.03, 0.08 ] ], dark, { sides: 9, steps: 2 }), ...uniform ? [] : [ loft([ [ lean * 0.8 + 0.09, hip + 0.5, 0.12, 0.018 ], [ lean * 0.8 + 0.14, hip + 0.43, 0, 0.02 ], [ lean * 0.8 + 0.09, hip + 0.5, - 0.12, 0.018 ] ], plain('#f2e2c2'), { sides: 5, steps: 3 }) ])
    return pieces.map(piece => piece.scale(size, size, size))
}
