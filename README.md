<div align="center">

# 🏍️ Kaushik DB

**A portfolio you ride through on a dirt bike.**

[![Riding through the portfolio on a dirt bike](docs/preview.gif)](https://kaushiknexx.vercel.app)

### [▶ Ride it live: kaushiknexx.vercel.app](https://kaushiknexx.vercel.app)

[Quick read](https://kaushiknexx.vercel.app/reading.html) · [Resume](https://kaushiknexx.vercel.app/assets/Kaushik-DB.pdf) · [LinkedIn](https://linkedin.com/in/kaushikdb) · [Email](mailto:kaushikdb2004@gmail.com)

</div>

Final-year B.Tech Information Science student from Puttur, India, graduating in 2027. Looking for an entry-level role in software, AI/ML or cybersecurity.

## What's in the world

| Start | Career | Circuit |
| :---: | :---: | :---: |
| ![Name letters and the dirt bike](docs/start.jpg) | ![The career road](docs/career.jpg) | ![The race circuit](docs/circuit.jpg) |

- **Career:** education and internships light up along a road from 2017 to 2027.
- **Projects:** SkinFair AI, NEXXSNAP, a WiFi security toolkit and a steganography toolkit.
- **Lab:** skills, certificates and awards.
- **Social:** links to the resume, GitHub, LinkedIn, email and more.
- **To find:** a race circuit, bowling, achievements, bike paints, whispers, weather, day and night, and secrets.

## Controls

| Action | Keys |
| --- | --- |
| Ride | `W` `A` `S` `D` or arrows |
| Boost | `Shift` |
| Jump | `Space` |
| Interact | `Enter` |
| Map | `M` |
| Respawn | `R` |

Touch and gamepads work too. The full list is in the in-game menu.

## Built with

Three.js (WebGPU with a WebGL fallback), Rapier physics, GSAP, Howler and Vite. Hosted on Vercel.

## Run it

```bash
cd folio
npm install --force
npm run dev
```

`npm run build` writes `index.html` and `world/assets/`. Commit both: Vercel serves this repository as it is, with no build step.

## Folders

| Path | What it is |
| --- | --- |
| `folio/` | Source of the 3D world. Edit text and links in `folio/sources/data/` and `folio/sources/index.html` |
| `world/` | Models, sounds, images and the built bundle |
| `index.html` | Built homepage. Don't edit it by hand |
| `reading.html` | Quick-read page |
| `museum.html`, `museum/` | Earlier 3D museum, opened from the time machine ([notes](docs/museum.md)) |
| `admin/`, `api/` | Owner dashboard for the museum and quick-read page ([setup](docs/admin.md)) |
| `assets/` | Resume, project images and fonts |

Whispers, lap times and cookies are saved in each visitor's own browser.

## Credits

The world is based on [folio-2025](https://github.com/brunosimon/folio-2025) by [Bruno Simon](https://bruno-simon.com), used under the [MIT license](folio/license.md). The dirt bike and the content are Kaushik's version. Music by Kounine, CC0.
