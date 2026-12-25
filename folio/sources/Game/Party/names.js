// A name to start with. Everybody can write another one
let name = null
export const getName = () => name ??= `Rider ${10 + Math.floor(Math.random() * 90)}`

export const SCAN = '<path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M4 12h16"/>'
