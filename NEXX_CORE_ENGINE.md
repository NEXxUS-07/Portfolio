# NEXX CORE ENGINE

What keeps the 3D world fast, cool and alive. It runs in the browser only: no server, no paid service, no new engine. Three.js draws, Rapier calculates, as before.

## What it is made of

| Part | File in `folio/sources/` | What it does |
| --- | --- | --- |
| Core | `Game/Core/Core.js` | Starts the others, opens the F3 page |
| Errors | `Game/Core/Errors.js` | One list of everything that goes wrong: scripts, promises, files, shaders, graphics chip, worker, physics |
| Guard | `Game/Core/Guard.js` | Repairs what can be repaired, a limited number of times |
| Monitor | `Game/Core/Monitor.js`, `data/frames.js` | Times of the images, parts of one image, graphics chip, long tasks, memory |
| Workers | `Game/Core/Workers.js`, `terrain.worker.js`, `data/ground.js` | Makes the ground of a map beside the picture |
| Dashboard | `Game/Core/Dashboard.js` | The F3 page. Loaded when it is asked for |
| Reach | `Game/Physics/Reach.js` | Only what is near takes part in the physics |
| Heat | `data/heat.js`, `Game/Load.js` | A phone gives up work in small steps before it gets hot |
| Graphics | `data/graphics.js`, `Game/Quality.js` | The seven choices in the settings |

## What was slow, and what was done

Profiled first, then changed.

| Found | Done |
| --- | --- |
| About 5,000 solid things (stones, trees, fences) were in the physics all the time, the car touches a dozen | Beyond 155 m of the car and the camera they sleep, at 130 m they are back. Ground and buildings always stay |
| The ground of a map was calculated on the main thread | A worker does it. Its arrays are handed over, not copied |
| Every small thing was asked one by one if it is in the picture | A compact list with one cheap test |
| All bodies were gone through in each step to fill in between two steps | Only those that move |
| Phones got hot after ten minutes | See below |

### Before and after

`npm run bench`, phone size, two minutes of the game on each map. The old and the new version ran at the same time on the same computer.

| Map | One image, before → now | Slowest 1 % | Of it the physics steps |
| --- | --- | --- | --- |
| Red Rock | 2.85 → 1.94 ms | 6.86 → 5.34 | 1.19 → 0.48 ms |
| Safari | 2.78 → 1.99 ms | 6.45 → 5.72 | 1.15 → 0.50 ms |
| Amazon | 2.82 → 1.99 ms | 6.62 → 5.49 | 1.23 → 0.57 ms |
| NEXX Peak | 2.25 → 2.00 ms | 6.15 → 5.93 | 0.82 → 0.62 ms |

Memory is the same as before: 194 and 194 MB on Red Rock. It doesn't grow: three rounds between two maps 268 → 281 → 281 MB, with the same number of shapes and solid things after the second round. Fifteen minutes of driving on Red Rock (6.5 km): 194 → 199 MB, 1 MB of it in the second half, no error.

These are times of the processor on a server **without a graphics chip**. They say how much less work there is, not how many images per second a phone shows.

## Physics

- 60 steps per second, always. The picture is filled in between two steps, so 30, 60, 90, 120 or 144 images per second drive the same way: within 2.5 % after four seconds of full gas, tested at 30, 60 and 120.
- After a stop at most 1/30 s is made up, so nothing jumps and the steps can't pile up.
- **No worker for the physics.** The rule was: only if it is the bottleneck. Its steps were about 40 % of 2.8 ms, out of 16.7 ms that one image has, and are about 25 % of 2 ms now. A worker would add up to one image of delay to the steering, and copying for every wheel.
- **No SharedArrayBuffer.** It needs the headers `Cross-Origin-Opener-Policy` and `Cross-Origin-Embedder-Policy`, and with them radio streams and other files from strangers, which don't send the matching header, can be blocked. Handing arrays over is fast enough: one map needs it once.

## Engine and gearbox of the cars

`World/Drivetrain.js` works in real units: the foot gives fuel, the fuel gives torque, and a torque converter (slip, multiplication, lock-up, also backwards) brings it to the wheels, whose turning is felt by the engine. Nothing aims at a speed, so a car can roll back in Drive on a steep hill with little gas. The turbo gives torque only in the three cars that have one. Coolant and gearbox oil have their own temperature: a warning first, then less power, and it comes back by itself once cool. The sound follows the load of the crank. Everything is on the page behind `F3`.

The older model is still there: open the page with `#engine=classic`, or set `MODEL` in `data/engine.js`.

| Simple driver, same stretch | Older model | Now |
|---|---|---|
| Ridge, NEXX Peak 0 to 900 m | 170 s, 0.69 tank | 171 s, 0.68 tank |
| S70, Safari 0 to 900 m | 135 s, 0.32 tank | 137 s, 0.31 tank |
| Runner, Amazon 1500 to 2400 m | 153 s, 0.85 tank | 175 s, 0.90 tank |

At 30, 60 and 120 steps a second braking distance and rolling back differ by less than 2 %.

Tyres: the rim stays round, only the rubber on the ground is pressed in. `data/soil.js` remembers where was driven: rolling packs the ground, spinning churns it, rain fills it and it drains, for as long as the drive lasts.

## Extreme Expedition

`data/extreme.js` is the only place to change it: the maps, and for each course its fuel, obstacles and `version`. The aim is that 15 of 100 attempts of one driver alone are won. That is a guess until there are 1,000 attempts on a map: then change **one** obstacle and raise the version. Nothing in the physics knows about results, there are no hidden cuts of power or grip.

- **Won:** all gates in order and the finish, without a reset. **Lost:** given up, reset, wrecked, 40 s on the roof, 30 s without fuel or 14 s off the trail. **Left out:** practice, who came later into a drive, pages that closed on the way. Drives with friends are counted on their own.
- `api/extreme.js` keeps counters only: no name, no address, no id. The admin page shows them, with the gate after which most are lost.

## The worker

One, for the ground of the maps. It starts with the first map, has 20 seconds for a map, and ends 20 seconds after its last work, so its memory goes back. When it fails, or the browser has none, the same code (`data/ground.js`) does the work in small steps on the main thread. After two failures it isn't tried again. A test compares both ways: the ground is the same to the last number.

## Heat

A web page can't read the temperature of a phone. So it counts: seconds of riding, 1.5 times as fast on the charger, and a rest cools 1.6 times as fast.

| After | Given up |
| --- | --- |
| 2½ min | First step of details: small things far away |
| 5½ min | Second step, 8 % of the sharpness |
| 10 min | 15 % of the sharpness, and 70 or 90 images per second go down to 60 |

A rest gives it back. Physics, controls and the ground near the car are never touched. Laptops are left alone.

## When something breaks

| What | Then |
| --- | --- |
| The place or the speed of the car is no number | Back to its last good place. After four times in 20 seconds: respawn |
| A part of the game fails in one image | The others go on. After 180 failures it is left out, and that is in the list |
| The physics itself fails three times | Your place is kept and the page starts again |
| A picture is missing | Grey instead, and in the list. Models are still needed to start |
| The graphics chip is lost | The page starts again where you were, as before |

Nothing is hidden: the first of each kind is written to the console, all are on the F3 page.

## F3

Press `F3`, on a phone open [`#dashboard`](https://nexxus-expedition.vercel.app/#dashboard). Images per second with the lowest 1 %, times of each part, graphics chip, steps, solid and sleeping things, memory, worker, wheels, slip, engine, errors. **Export** saves it all as a file. The parts and the graphics chip are only measured while it is open. Not every browser tells the time of its graphics chip.

## Graphics

Settings → Quality: Automatic, Ultra low, Low, Balanced, High, Ultra, Custom (own sharpness and details). Whatever is chosen, sharpness still gives way for a moment when the device can't follow.

## Tests

```bash
cd folio
npm test                      # the numbers, seconds
npm run test:game             # the real game in a browser, about 20 minutes
npm run test:game -- map car  # only sections with these words
npm run bench -- redrock 10   # ten minutes of driving
```

`test:game` builds into `dist-test/`, so the site is not touched. It covers the landing page, the reading, museum and admin pages, every menu tab, the panel of all games, all graphics choices, the 3D map, every place of the island, the mini worlds and games, all four off-road maps by day and night on every kind of ground, all four cars (start, brake, reverse, neutral on a hill, engine braking, climb, one wheel on a stone, 30/60/120 images), the winch, repairs, the worker, F3, and memory over repeated map changes.

### Bugs it found

- **Endless Canyon didn't open** from the map or the games list.
- **A gear dropped out on steep hills.** When the car rolled back faster than 5 km/h, the gear that was in was taken out and the gas did nothing. Now a gear that is in stays in. Putting one in still needs the car to be almost still.
- A speed that is no number stopped the physics for good. It is now caught before the step.

## Known limits

- Images per second, heat, battery and vibration of a **real phone** can't be measured on the server that built this. Ride ten minutes, open `#dashboard` and look at the lowest 1 %.
- The first visit to a map still has short waits behind the curtain while the graphics chip prepares its materials. That can't be done in a worker.
- Maps that were visited stay in memory, so that going back is instant. It doesn't grow after that.
- `npm run test:game -- friends` plays two and three players on one computer, with delay, loss and without a direct way. Real phones and mobile networks are not in it.

## The lock

What keeps the finished version running by itself:

- **Fixed packages.** Exact versions in `package-lock.json`, and the site itself is a finished build: nothing is fetched or built again on the way.
- **A number for every file.** The build writes `world/lock.json`. `npm run lock` and GitHub Actions compare all files of the site with it.
- **A kept copy.** After 45 seconds without an error the browser keeps the files this version used, each compared with the lock, or none. The server is still asked first every time. The copy steps in when the server or a file is gone, and when a later version doesn't start three times. The next version that is different is taken at once. See `sw.js` and `Core/Keep.js`. F3 shows whether there is a copy.
- **In the game.** A callback that fails doesn't stop the others, a car whose place is no number goes back to the last good one, a broken physics or graphics device starts the page again where you were. See `Core/Guard.js` and `Rescue.js`.

It can't mend a wrong idea in the code, and without the server there are no friends, records or visitor wall.

## Publishing and going back

Nothing changed for Vercel: no build step, no new headers, no new variables. `npm run build` in `folio/`, commit `index.html` and `world/assets/`, push `main`.

To go back to the version before this: `git revert` the commit that added this file and push. Saved games and settings work in both.
