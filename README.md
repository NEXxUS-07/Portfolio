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

| Fire canyon | Ice ring |
| :---: | :---: |
| ![Race start with rows of fire in the desert canyon](docs/desert.jpg) | ![Waiting for the start on the ice road while snow falls](docs/snow.jpg) |

- **Career:** education and internships light up along a road from 2017 to 2027.
- **Projects:** SkinFair AI, NEXXSNAP, a WiFi security toolkit and a steganography toolkit.
- **Lab:** skills, certificates and awards.
- **Social:** links to the resume, GitHub, LinkedIn, email and more.
- **Fire canyon:** a volcano that throws lava, mines, TNT, spikes, rolling boulders, cannons and a bomber plane.
- **Ice ring:** a fast road around a frozen lake, with ice spikes, giant snowballs, ski jumps, gift bombs and a helicopter.
- **Three games in each land:** race three computer riders, survive 45 seconds of bombs, or blow up the crates before time runs out. Collect bombs to drop behind you, and ride over a rocket pad to shoot the aircraft down.
- **The bike:** NEXXUS29, with working suspension, steering, unlockable paints and the recorded sound of a real two-stroke, with gears.
- **A real rider:** sculpted for this bike, with moving joints. Hands stay on the bars, the body leans over the bike, the inside foot comes out in tight turns. [Picture](docs/rider.jpg)
- **Ghost racing:** a see-through replay of your best ride in every race, and of the fastest visitor on the circuit, with the time gap live.
- **Three cameras and a live map:** behind the bike, from above or a drone, with a mini-map that turns with the screen.
- **Shared by everyone:** whispers left around the map, and the ten best lap times.
- **To find:** a race circuit, bowling, achievements, bike paints, whispers, weather, day and night, and secrets.

## Controls

| Action | Keys |
| --- | --- |
| Ride | `W` `A` `S` `D` or arrows |
| Boost | `Shift` |
| Jump | `Space` |
| Drop a bomb | `X` |
| Camera behind the bike / from above | `C` |
| Drone view | `V` |
| Interact | `Enter` |
| Map | `M` |
| Respawn | `R` |

Graphics are set to Auto: they start from a guess about your device, follow the frame rate, and remember what ran well. Choose Low, Medium, High or 4K yourself under Menu → Options, or add `#4k` to the address.

On a phone, hold anywhere for the thumb stick: slide sideways to turn, pull down to go back. Boost, brake and jump are on the right. Gamepads work too. The full list is in the in-game menu.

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
| `museum.html`, `museum/` | Earlier 3D museum, no longer linked from the map ([notes](docs/museum.md)) |
| `admin/`, `api/` | Owner dashboard: place signs, traps and objects on the world map, remove whispers and lap times, edit the museum and quick-read page ([setup](docs/admin.md)) |
| `assets/` | Resume, project images and fonts |

`folio/scripts/` rebuilds the terrain and map (`terrain.py`), the sounds (`sounds.py`, `engine.py`) and the bike (`bike.py`).

Whispers and lap times are stored in Redis through `api/studio.js`. Cookies, coins and achievements stay in each visitor's own browser.

## Credits

The world is based on [folio-2025](https://github.com/brunosimon/folio-2025) by [Bruno Simon](https://bruno-simon.com), used under the [MIT license](folio/license.md). The two lands and their games, the NEXXUS29 bike and the content are Kaushik's version. Music by Kounine, CC0. Engine recordings by [martian](https://freesound.org/s/148868/) and [craigsmith](https://freesound.org/s/675214/), CC0.
