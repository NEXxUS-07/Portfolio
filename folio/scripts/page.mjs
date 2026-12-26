// Everything the game loads is relative, so point the page at /world/.
export const getPage = (html) => html.replace(/<head>/, '<head>\n    <base href="/world/">').replace(/(href|src)="\/(?!world\/|\/)(behindTheScene|favicons|intro|palette|respawns|areas|vehicle|ui)/g, '$1="/world/$2')
