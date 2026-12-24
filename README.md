<div align="center">

**A portfolio you ride through on a dirt bike.**

[![Riding through the portfolio on a dirt bike](docs/preview.webp)](https://kaushiknexx.vercel.app)

### [▶ Ride it live: kaushiknexx.vercel.app](https://kaushiknexx.vercel.app)

[Quick read](https://kaushiknexx.vercel.app/reading.html) · [Resume](https://kaushiknexx.vercel.app/assets/Kaushik-DB.pdf) · [LinkedIn](https://linkedin.com/in/kaushikdb) · [Email](mailto:kaushikdb2004@gmail.com)

</div>

| Tokyo | Tokyo drag race | Fire canyon |
| :---: | :---: | :---: |
| ![The crossing at night, with a big screen and shop signs](docs/tokyo.jpg) | ![Two visitors and computer riders in a drag race](docs/together.jpg) | ![Boosting between rows of fire](docs/desert.jpg) |
| **Career road** | **Project worlds** | **Boss fight** |
| ![Riding along the career road](docs/career.jpg) | ![Riding between skin samples to scan](docs/scanner-lab.jpg) | ![GLITCH, the giant robot on the rooftop](docs/boss.jpg) |

## What's inside

- **Portfolio:** career road, projects, skills, certificates and contact links. In a hurry? Take the 60-second tour.
- **Project worlds:** small playable worlds for SkinFair AI, NEXXSNAP and the security tools.
- **Play together:** up to 8 riders in a room. Tokyo drag race, Crown Chase, canyon race or free ride. The first two also work alone.
- **Train heist:** a steam train runs around the whole island. Jump on from a ramp, ride along the roofs, grab the gold and reach the safe.
- **Visitor Wall:** leave a signature, a sticker or a flag. It stays there for everyone once Kaushik approves it.
- **More games:** story mode with a boss, race circuit, rooftop jumps, bowling, bomb survival, 12 missions and 24 coins.
- **The island:** home, a fire canyon, Tokyo at night, a lighthouse, and rain and thunderstorms.
- **The ride:** NEXXUS29 dirt bike with stunts, a garage, a plane to fly, a drone view, photo mode and music that follows you.

## Controls

| Action | Key | Action | Key |
| --- | --- | --- | --- |
| Ride | `W` `A` `S` `D` / arrows | Camera / drone | `C` / `V` |
| Boost | `Shift` | Map | `M` |
| Jump | `Space` | Plane | `L` |
| Trick | `Q` | Garage / photo | `G` / `P` |
| Drop a bomb | `X` | Music | `N` |
| Interact | `Enter` | Respawn | `R` |

Drag race: `Space` to start and change gear, `Shift` for nitro. Phones have a slider to steer, or buttons, tilt or a thumb stick, with a sensitivity setting (Options). Gamepads work too.

Graphics are High or Low under Menu → Options. Add [`#fps`](https://kaushiknexx.vercel.app/#fps) to the address to see the frame rate.

## Run it

Three.js, Rapier, GSAP, Howler and Vite, hosted on Vercel.

```bash
cd folio
npm install --force
npm run dev
```

`npm run build` writes `index.html` and `world/assets/`. Commit both: Vercel has no build step.

| Path | What it is |
| --- | --- |
| `folio/` | Source of the 3D world. Text and links are in `folio/sources/data/` |
| `world/` | Models, sounds, images and the built bundle |
| `admin/`, `api/` | Owner dashboard ([setup](docs/admin.md)), leaderboard, whispers, visitor wall and multiplayer |
| `reading.html`, `assets/` | Quick-read page, resume and fonts |

Riders in a room connect directly, so their devices can see each other's internet address.

## Credits

The NEXXUS29 bike, the fire canyon, Tokyo, the games and the content are made for this portfolio by Kaushik. The home island and the engine are built on open source code under the [MIT license](folio/license.md). Music by Kounine, CC0, and Neon Rider, Full Throttle and Deep Packet, made for this site by `folio/scripts/music.py`. City signs drawn with Dela Gothic One and Reggae One (SIL Open Font License). Engine recordings by [martian](https://freesound.org/s/148868/) and [craigsmith](https://freesound.org/s/675214/), CC0.
