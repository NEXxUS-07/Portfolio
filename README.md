<div align="center">

**A portfolio you ride through on a dirt bike.**

[![Riding through the portfolio on a dirt bike](docs/preview.webp)](https://kaushiknexx.vercel.app)

### [▶ Ride it live: kaushiknexx.vercel.app](https://kaushiknexx.vercel.app)

[Quick read](https://kaushiknexx.vercel.app/reading.html) · [Resume](https://kaushiknexx.vercel.app/assets/Kaushik-DB.pdf) · [LinkedIn](https://linkedin.com/in/kaushikdb) · [Email](mailto:kaushikdb2004@gmail.com)

</div>

| NEXX Peak | The bike station on top | Endless Canyon |
| :---: | :---: | :---: |
| ![A giant snowball rolling down the mountain trail](docs/peak.jpg) | ![Lifting a mug in front of the board with the progress and the summit book](docs/station.jpg) | ![Riding between rocks and coins down an endless road](docs/canyon.jpg) |
| **Motocross Championship** | **Midnight drag race** | **The city below the sea** |
| ![Leading the final in the stadium](docs/motocross.jpg) | ![Four riders at the lights of the drag race](docs/together.jpg) | ![Riding down the glass tunnel past a sunken ship](docs/deep.jpg) |
| **Career road** | **Project worlds** | **Boss fight** |
| ![Riding along the career road](docs/career.jpg) | ![Riding between skin samples to scan](docs/scanner-lab.jpg) | ![GLITCH, the giant robot on the rooftop](docs/boss.jpg) |

## What's inside

- **NEXX Peak:** two kilometres from the valley up to the snow, alone against three riders or with up to eight in a room.
  - **Real ground:** mud, gravel, snow and ice slide and slow you down. Tyre pressure, low gear, fuel and a winch matter.
  - **A living mountain:** giant snowballs, falling rocks, burning trees, cloudbursts and storm wind, different on every climb. Close dodges in a row earn coins.
  - **The station on top:** your progress on a board, a mug to lift with the barkeeper, and a summit book with the name of every visitor who made it.
- **Bike upgrades:** coins buy a stronger engine, tyres, nitro and suspension, and each one changes how the bike really rides.
- **Endless Canyon:** the road never ends and gets faster. Dodge rocks, jump gaps, and raise the multiplier with near misses and flips. One crash ends the run, one tap starts the next. World list, friends list and your own best run as a ghost.
- **Motocross Championship:** six races against Rio, Yuki, Viper, Nova and Duke, from the desert to a stadium with a singing crowd. Points, a podium and six bike parts to win. Alone or with friends.
- **The Deep:** ride down a glass tunnel past whales and a sunken ship to a city below the sea, and find seven hidden pearls.
- **Portfolio:** career road, projects, skills, certificates and contact links. In a hurry? Take the 60-second tour.
- **Project worlds:** small playable worlds for SkinFair AI, NEXXSNAP and the security tools.
- **Play together:** up to 8 riders in a room. NEXX Peak, Motocross Championship, Midnight drag race, Crown Chase, canyon race or free ride. The first four also work alone.
- **Train heist:** a steam train runs around the whole island. Jump on from a ramp, ride along the roofs, grab the gold and reach the safe.
- **Visitor Wall:** leave a signature, a sticker or a flag. You see it at once, everyone else once Kaushik approves it.
- **Friends:** save riders you meet, invite them to ride or play, and get a message on your device when they invite you.
- **Daily challenge:** a new one every day, the same for everyone, with a list of the best and your days in a row.
- **More games:** story mode with a boss, race circuit, bowling, bomb survival, 12 missions and 24 coins.
- **The island:** home, a fire canyon, a mountain with snow on top, a lighthouse, and rain and thunderstorms.
- **The ride:** NEXXUS29 dirt bike with stunts, a garage with a studio stand, a plane to fly, a drone view, photo mode, music that follows you, and vibration that follows the ground (Android and controllers).

## Controls

| Action | Key | Action | Key |
| --- | --- | --- | --- |
| Ride | `W` `A` `S` `D` / arrows | Camera / drone | `C` / `V` |
| Boost | `Shift` | Map | `M` |
| Jump | `Space` | Plane | `L` |
| Trick | `Q` | Garage / photo | `G` / `P` |
| Drop a bomb | `X` | Music | `N` |
| Interact | `Enter` | Respawn | `R` |

NEXX Peak: `Z` winch, `U` gear, `,` and `.` tyre pressure. Drag race: `Space` to start and change gear, `Shift` for nitro. On a phone the mountain has an accelerator pedal, and the slider only steers. Everywhere else phones have a slider to steer with a button to go back, or buttons, tilt or a thumb stick, with a sensitivity setting (Options). Gamepads work too.

Graphics are High or Low, and the frame rate Auto, Medium (60) or High (90), under Menu → Options. On a phone, Buttons → Move puts the controls where you like. Add [`#fps`](https://kaushiknexx.vercel.app/#fps) to the address to see the frame rate, or [`#check`](https://kaushiknexx.vercel.app/#check) for a two-minute speed check of the whole map.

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
| `admin/`, `api/` | Owner dashboard ([setup](docs/admin.md)), leaderboard, whispers, visitor wall, daily challenge, canyon list, summit book, speed check and multiplayer |
| `reading.html`, `assets/` | Portfolio as a page (its back button returns to the same place on the map), resume and fonts |

Riders in a room connect directly, so their devices can see each other's internet address.

## Credits

The NEXXUS29 bike, the fire canyon, NEXX Peak, the games and the content are made for this portfolio by Kaushik. The home island and the engine are built on open source code under the [MIT license](folio/license.md). Music by Kounine, CC0, and Neon Rider, Full Throttle and Deep Packet, made for this site by `folio/scripts/music.py`. City signs drawn with Dela Gothic One and Reggae One (SIL Open Font License). Engine recordings by [martian](https://freesound.org/s/148868/) and [craigsmith](https://freesound.org/s/675214/), crowd recordings by [FoolBoyMedia](https://freesound.org/s/397434/), [benfree](https://freesound.org/s/130568/) and [itmightgetloud](https://freesound.org/s/829453/), all CC0.
