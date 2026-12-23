import * as THREE from 'three/webgpu'

const text = `
╔═ Kaushik DB ══════════╗
║ Thank you for visiting my portfolio, you sneaky developer!
║ Mail      ⇒ kaushikdb2004@gmail.com
║ GitHub    ⇒ https://github.com/NEXxUS-07
║ LinkedIn  ⇒ https://www.linkedin.com/in/kaushikdb
╚═══════════════════════╝

╔═ Credits ═════════════╗
║ This world is based on the portfolio of Bruno Simon, shared under MIT license.
║ https://github.com/brunosimon/folio-2025
║ Music by Kounine, CC0 ⇒ https://linktr.ee/Kounine
║ Three.js (release: ${THREE.REVISION}) ⇒ https://threejs.org/
║ Rapier ⇒ https://rapier.rs/   Howler.js ⇒ https://howlerjs.com/
╚═══════════════════════╝

╔═ Debug ═══════════════╗
║ You can access the debug mode by adding #debug at the end of the URL and reloading.
║ Press [V] to toggle the free camera.
╚═══════════════════════╝
`
let finalText = ''
let finalStyles = []
const stylesSet = {
    letter: 'color: #ffffff; font: 400 1em monospace;',
    pipe: 'color: #D66FFF; font: 400 1em monospace;',
}
let currentStyle = null
for(let i = 0; i < text.length; i++)
{
    const char = text[i]

    const style = char.match(/[╔║═╗╚╝╔╝]/) ? 'pipe' : 'letter'
    if(style !== currentStyle)
    {
        currentStyle = style
        finalText += '%c'

        finalStyles.push(stylesSet[currentStyle])
    }
    finalText += char
}

export default [finalText, ...finalStyles]