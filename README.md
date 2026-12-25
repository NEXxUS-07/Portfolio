<div align="center">

**A portfolio you ride through on a dirt bike.**

[![One film of everything: the island, two off-road maps, the games and the portfolio](docs/preview.webp)](https://kaushiknexx.vercel.app)

### [▶ Ride it live: kaushiknexx.vercel.app](https://kaushiknexx.vercel.app)

[Quick read](https://kaushiknexx.vercel.app/reading.html) · [Resume](https://kaushiknexx.vercel.app/assets/Kaushik-DB.pdf) · [LinkedIn](https://linkedin.com/in/kaushikdb) · [Email](mailto:kaushikdb2004@gmail.com)

</div>

## What's inside

- **Off-road:** drive one of four cars with real grip, tyre pressure, low gear, diff lock, fuel, damage and a winch. Three maps, four stages each, every stage steeper and muddier than the one before. Camps give half a tank, and a damaged car loses power, pulls to one side and grips less.
  - **Three ways to drive:** a race against rivals and the clock, an expedition without either, and a technical trail with points for clean driving.
  - **Physics:** each wheel has its own load, grip, slip and ruts. The differentials lock in steps, soft tyres flatten and can puncture, and the ruts stay for everyone behind.
  - **Like a real car:** choose solo or together, the map and the car, then the engine starts. Handbrake, horn, fog lights and high beam, night drives, music, a view over the bonnet, and a camera that turns all the way around.
  - **Ropes:** the winch hooks on to trees, rocks and the ground. Two spare fuel cans are offered when the tank is nearly empty.
  - **Rescue friends:** ask another player for a tow rope, a kinetic strap or the winch (`O`). They have 15 seconds to accept. Both cars stay on their own wheels, the rope only pulls, tears when it is too much, and turns a car on its side back on its wheels. The same panel has 18 short phrases, fuel cans and repair kits to give away, marks on the trail, who may ask for a rope, and a training car.
  - **Garage:** swipe between Ridge Crawler (crawler gear, long springs), S70 Expedition (tank, air pump, winch), Trail Runner (light and quick) and S79 Overland (strong lockers). Each one is tuned differently and wears differently.
  - **NEXX Peak (2 km):** mud, rock steps and ice, with snowballs, rockfalls and burning trees, up to a bike station with a summit book.
  - **Amazon (3.29 km):** a jungle all around the island, on the same map: swamps, rivers and ruins between falling trunks, an anaconda, jaguars, monkeys, macaws and river dolphins.
  - **Safari (7 km):** the hardest one, a ring of African savanna and desert around the jungle, on the same map. 20 kinds of animals live there, from elephants to meerkats, and there are stampedes, a charging rhino and sandstorms. Eight missions on the way: the gate of the reserve, a flat tyre, a photo of the elephants, a missing patrol, a convoy through the sand, a collapsing mine, a crystal cave and medicine for the elders. It ends at old caves with drawings of the visitors, a fire and a piece of meat.
- **Play together:** up to 8 riders in a room, with live voice chat, invites, a friends list and a scanner for the room code of a friend. Friends show on the map: join their drive, or go along in the ghost view. Off-road, motocross, drag race, Crown Chase, canyon race or free ride.
- **More games:** Motocross Championship, Endless Canyon, train heist, story mode with a boss, daily challenge and missions.
- **Portfolio:** career road, projects as small playable worlds, skills, certificates, a 60-second tour and a Visitor Wall to sign.
- **The ride:** bike upgrades, stunts, a garage, a plane, a drone, photo mode, a city below the sea, and weather.

## Controls

| Action | Key | Action | Key |
| --- | --- | --- | --- |
| Ride | `W` `A` `S` `D` / arrows | Camera / drone | `C` / `V` |
| Boost / jump | `Shift` / `Space` | Map / plane | `M` / `L` |
| Trick / bomb | `Q` / `X` | Garage / photo | `G` / `P` |
| Interact / respawn | `Enter` / `R` | Music | `N` |
| Car: handbrake / horn | `Space` / `H` | Car: lights / tow rope | `J` / `O` |
| Off-road: winch / gear | `Z` / `U` | Off-road: diff lock / tyres | `X` / `,` `.` |
| Off-road: spare fuel | `K` | Look around | Drag |
| Car: engine / camera | `I` / `C` | Off-road: fold the tilt panel | `Y` |
| Winch: next / front, rear | `G` / `F` | Winch on: in / out / unhook | `Z` / `X` / `C` |

Cars have a real gearbox. `A` is automatic, up to 66 km/h on a trail. `L+`, `L` and `L-` are low range, up to about 38, 23 and 9 km/h: more pull, and the engine holds the car downhill. `N` rolls freely, `R` goes back. The door icon leaves a trail for the landing or the lighthouse, or brings the car back to the last camp for one tow.

Phones have a slider, buttons, tilt or a thumb stick, and gamepads work too. Frame rate (Auto 60, Medium 70, High 90) and graphics are under Menu → Options. Add [`#check`](https://kaushiknexx.vercel.app/#check) to the address for a speed check.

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

Riders in a room connect directly, so their devices can see each other's internet address. Voice goes the same way, and the microphone stays off until you tap it.

## Credits

The NEXXUS29 bike, the off-road cars, the fire canyon, NEXX Peak, the Amazon, the Safari, the games and the content are made for this portfolio by Kaushik. The home island and the engine are built on open source code under the [MIT license](folio/license.md). Music by Kounine, CC0, and Neon Rider, Full Throttle and Deep Packet, made for this site by `folio/scripts/music.py`. City signs drawn with Dela Gothic One and Reggae One (SIL Open Font License). Engine recordings by [martian](https://freesound.org/s/148868/), [craigsmith](https://freesound.org/s/675214/), [Alex_hears_things](https://freesound.org/s/379914/) and [Mihacappy](https://freesound.org/s/827860/), crowd recordings by [FoolBoyMedia](https://freesound.org/s/397434/), [benfree](https://freesound.org/s/130568/) and [itmightgetloud](https://freesound.org/s/829453/), all CC0. Icons on the dashboard from [Material Design Icons](https://pictogrammers.com/library/mdi/), Apache 2.0. Room codes are read with [jsQR](https://github.com/cozmo/jsQR), Apache 2.0.
