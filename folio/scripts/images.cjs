// Draws the images made of text: career labels, skill cards, project result cards, icons.
// Usage: node scripts/images.cjs   (needs playwright)
const { chromium } = require('playwright')
const fs = require('fs'), path = require('path')
const sharp = require(path.join(__dirname, '../node_modules/sharp'))
const site = path.join(__dirname, '../..'), world = path.join(site, 'world')
const url = (f) => `data:image/${f.endsWith('jpg') ? 'jpeg' : 'webp'};base64,` + fs.readFileSync(path.join(site, f)).toString('base64')

const fonts = '<link href="https://fonts.googleapis.com/css2?family=Amatic+SC:wght@700&family=Nunito:wght@400;700;900&family=Inter:wght@500;900&display=block" rel="stylesheet">'

const career = {
    careerSchool: [ 'SSLC', 'VIVEKANANDA ENGLISH MEDIUM', '2017 – 2019' ],
    careerPreUniversity: [ 'PRE-UNIVERSITY', 'VIVEKANANDA PU COLLEGE', '2019 – 2021' ],
    careerDiploma: [ 'DIPLOMA, COMPUTER SCIENCE', 'VIVEKANANDA POLYTECHNIC', '2021 – 2024' ],
    careerDegree: [ 'B.TECH, INFORMATION SCIENCE', 'NMAM INSTITUTE, NITTE', '2024 – 2027' ],
    careerZephyr: [ 'FULL STACK INTERN', 'ZEPHYR TECHNOLOGIES', 'JAN – MAR 2024 · BEST INTERN' ],
    careerInternshala: [ 'ETHICAL HACKING + AI INTERN', 'INTERNSHALA TRAININGS', 'MAY – AUG 2025' ]
}

const cards = {
    programming: [ 'Programming', [ 'Python', 'Java', 'C', 'JavaScript', 'PHP', 'SQL' ] ],
    ai: [ 'AI & Machine Learning', [ 'PyTorch', 'scikit-learn', 'Transformers', 'ONNX Runtime', 'EfficientNet', 'DINOv2', 'CLIP', 'Diffusion', 'Grad-CAM', 'SHAP' ] ],
    web: [ 'Web & App Development', [ 'React', 'Tailwind CSS', 'Node.js', 'FastAPI', 'REST APIs', 'Electron', 'Capacitor', 'HTML', 'CSS' ] ],
    security: [ 'Security & Testing', [ 'VAPT', 'OWASP Top 10', '2FA & passkeys', 'Packet analysis', 'Burp Suite', 'Wireshark', 'Nmap', 'Scapy', 'Reporting' ] ],
    databases: [ 'Databases', [ 'PostgreSQL', 'MySQL', 'SQLite', 'MongoDB', 'MS SQL Server' ] ],
    tools: [ 'Tools', [ 'Git', 'Docker', 'Kali Linux', 'Arch Linux', 'Pytest', 'Playwright' ] ],
    languages: [ 'Languages', [ 'English', 'Hindi', 'Kannada' ] ],
    'certificate-hacking': [ 'Ethical Hacking with AI', [ 'Internshala Trainings', 'August 2025' ] ],
    'certificate-intern': [ 'Best Intern', [ 'Full Stack Development', 'Zephyr Technologies', '2024' ] ],
    'certificate-uiux': [ 'UI/UX Design & HTML Advanced', [ 'Course certificate' ] ],
    resume: [ 'Kaushik DB', [ 'Software', 'AI / ML', 'Cybersecurity', 'Graduating 2027' ] ]
}
const hues = [ [ '#ff3a3a', '#721551' ], [ '#7a3cff', '#1b0f5e' ], [ '#ff940d', '#af0071' ], [ '#1c6dd0', '#160c4a' ] ]

const stats = {
    'skinfair-3': [ 'Results on held-out images', [ [ '77.4%', 'balanced accuracy, 1,503 images' ], [ '73.5%', 'melanoma recall' ], [ '72.2%', '24 conditions, 4,667 photos' ] ] ],
    'skinfair-4': [ 'What training changed', [ [ '32.5 → 61.4%', 'melanoma recall, class balancing' ], [ '7.5 → 42.6%', 'phone photos, trained with SCIN' ], [ '0.772 – 0.901', 'AUROC across skin types' ] ] ],
    'skinfair-5': [ 'Built to be used', [ [ '186', 'automated tests (178 + 8 e2e)' ], [ '99.9%', 'offline photo type check (int8 ONNX)' ], [ '3', 'platforms: web, desktop, Android' ] ] ],
    'nexxsnap-3': [ 'Everything stays in the browser', [ [ 'Capture', 'a region or a whole tab' ], [ 'Mark up', 'crop, blur, annotate, redact' ], [ 'Export', 'PDF, PNG or HTML' ] ] ],
    'wifi-3': [ 'Inside the toolkit', [ [ 'Discover', 'interfaces and devices, by ARP' ], [ 'Inspect', 'DNS traffic and packets' ], [ 'Test', 'sniffer and proxy modules' ] ] ],
    'steganography-3': [ 'Inside the toolkit', [ [ 'Gather', 'information about a target' ], [ 'Scan', 'for vulnerabilities' ], [ 'Test', 'with penetration utilities' ] ] ]
}

const frame = ([ a, b ], body) => `${fonts}<style>*{box-sizing:border-box;margin:0}body{width:960px;height:540px;background:linear-gradient(160deg,${a},${b});color:#fff;font-family:Nunito;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:34px;padding:40px;overflow:hidden}
h1{font:700 104px/1 'Amatic SC';text-align:center}ul{display:flex;flex-wrap:wrap;justify-content:center;gap:16px;list-style:none;padding:0}li{background:#fff;color:${b};font-weight:900;font-size:34px;padding:10px 24px;border-radius:12px}
.s{display:flex;gap:44px;text-align:center}.s div{width:270px}.s b{display:block;font:700 76px/1.1 'Amatic SC';white-space:nowrap}.s span{font-weight:700;font-size:27px;line-height:1.2;display:block}</style>${body}`

;(async () =>
{
    const browser = await chromium.launch()
    const page = await browser.newPage({ viewport: { width: 960, height: 540 } })
    const show = async (html) => { await page.setContent(html, { waitUntil: 'load' }); await page.evaluate(() => document.fonts.ready) }
    const save = (file, buffer, w, h) => { fs.mkdirSync(path.dirname(path.join(world, file)), { recursive: true }); return sharp(buffer).resize(w, h).webp({ quality: 82 }).toFile(path.join(world, file)) }

    // Career: red is the text, green is the box behind it
    const sizes = {}, sizesFile = path.join(__dirname, 'career-sizes.json')
    // Signs in the areas model were cut to these sizes
    const known = fs.existsSync(sizesFile) ? JSON.parse(fs.readFileSync(sizesFile)) : {}
    for(const [ name, lines ] of Object.entries(career))
    {
        await show(`${fonts}<style>body{margin:0;background:#000}div{width:${(known[name] || [])[0] ? known[name][0] + 'px' : 'max-content'}}p{margin:0 0 6px;width:max-content;background:#0f0;color:#f00;font:500 50px/58px Inter;padding:0 8px;letter-spacing:-1px}p:first-child{font-weight:900}</style><div>${lines.map(l => `<p>${l}</p>`).join('')}</div>`)
        const element = await page.$('div')
        const box = await element.boundingBox()
        sizes[name] = [ Math.round(box.width), Math.round(box.height) ]
        fs.mkdirSync(path.join(world, 'career'), { recursive: true })
        await element.screenshot({ path: path.join(world, `career/${name}.png`) })
    }
    fs.writeFileSync(path.join(__dirname, 'career-sizes.json'), JSON.stringify(sizes, null, 4) + '\n')

    let i = 0
    for(const [ name, [ title, list ] ] of Object.entries(cards))
    {
        await show(frame(hues[i++ % 4], `<h1>${title}</h1><ul>${list.map(l => `<li>${l}</li>`).join('')}</ul>`))
        const shot = await page.screenshot()
        await save(`lab/images/${name}.webp`, shot, 960, 540)
        await show(frame(hues[(i - 1) % 4], `<h1 style="font-size:190px;line-height:.95">${title}</h1>`))
        await save(`lab/images/${name}-mini.webp`, await page.screenshot(), 240, 136)
    }

    i = 0
    for(const [ name, [ title, list ] ] of Object.entries(stats))
    {
        await show(frame(hues[i++ % 4], `<h1 style="font-size:86px">${title}</h1><div class="s">${list.map(([ a, b ]) => `<div><b>${a}</b><span>${b}</span></div>`).join('')}</div>`))
        await save(`projects/images/${name}.webp`, await page.screenshot(), 960, 540)
    }

    // Project art and real screenshots
    const names = [ 'skinfair', 'nexxsnap', 'wifi', 'steganography' ]
    for(let n = 0; n < 4; n++)
    {
        await sharp(path.join(site, `assets/exhibit-${n + 1}.webp`)).resize(960, 540, { fit: 'cover' }).webp({ quality: 84 }).toFile(path.join(world, `projects/images/${names[n]}-1.webp`))
        await show(`<style>body{margin:0;background:#1d1721;display:grid;place-items:center;height:540px}img{max-width:920px;max-height:510px;display:block}</style><img src="${url(`archive/${n + 1}.jpg`)}">`)
        await save(`projects/images/${names[n]}-2.webp`, await page.screenshot(), 960, 540)
    }

    // Icon: the folio diamond with a K
    const icon = (pad) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${pad ? '<rect width="512" height="512" fill="#ff3a3a"/>' : ''}<g transform="translate(256 256) scale(${pad ? 0.74 : 1}) translate(-256 -256)"><path d="M256 0 512 256 256 512 0 256Z" fill="#251f2b"/><path d="M196 152h42v84l76-84h52l-82 90 88 118h-51l-64-88-19 21v67h-42z" fill="#fff"/></g></svg>`
    const fav = path.join(world, 'favicons')
    fs.writeFileSync(path.join(fav, 'favicon.svg'), icon(false))
    for(const [ file, size, pad ] of [ [ 'favicon-96x96.png', 96 ], [ 'apple-touch-icon.png', 180, 1 ], [ 'web-app-manifest-192x192.png', 192, 1 ], [ 'web-app-manifest-512x512.png', 512, 1 ], [ 'favicon.ico', 48 ] ])
        fs.writeFileSync(path.join(fav, file), await sharp(Buffer.from(icon(pad)), { density: 200 }).resize(size, size).png().toBuffer())

    // Map marker: the bike from above, facing right
    const bike = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160"><g stroke="#fff" stroke-width="12" stroke-linejoin="round"><rect x="14" y="72" width="44" height="16" rx="8"/><rect x="104" y="72" width="44" height="16" rx="8"/><rect x="94" y="44" width="10" height="72" rx="5"/><path d="M34 70h40l30 -6v32l-30 -6H34z"/></g><g><rect x="14" y="72" width="44" height="16" rx="8" fill="#1e0603"/><rect x="104" y="72" width="44" height="16" rx="8" fill="#1e0603"/><path d="M34 70h40l30 -6v32l-30 -6H34z" fill="#ff3a3a"/><rect x="94" y="44" width="10" height="72" rx="5" fill="#4a413c"/><circle cx="72" cy="80" r="15" fill="#ff3a3a" stroke="#1e0603" stroke-width="4"/></g></svg>'
    await sharp(Buffer.from(bike), { density: 144 }).resize(160, 160).webp({ quality: 92 }).toFile(path.join(world, 'ui/map/player.webp'))

    await browser.close()
})()
