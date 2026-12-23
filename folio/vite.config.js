import restart from 'vite-plugin-restart'
import wasm from 'vite-plugin-wasm'
import { nodePolyfills } from 'vite-plugin-node-polyfills'

// Static files live in ../world and are served from /world on the site.
export default ({ command }) => ({
    root: 'sources/',
    envDir: '../',
    publicDir: command === 'serve' ? '../../world/' : false,
    base: './',
    server: { host: true, port: 3222 },
    build: { outDir: '../dist', emptyOutDir: true, sourcemap: false },
    plugins: [ wasm(), restart({ restart: [ '../../world/**' ] }), nodePolyfills() ]
})
