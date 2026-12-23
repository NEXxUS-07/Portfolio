# Kaushik DB 

Extract the ZIP. Start a local HTTP server in this folder with `python3 -m http.server 3000` and open http://localhost:3000. For Vercel, use the Other framework preset with no build command or run `npx vercel` in this folder. The static site needs no credentials or third-party APIs.

## Dirt bike world

The homepage is based on [Bruno Simon's folio-2025](https://github.com/brunosimon/folio-2025) (MIT, see `folio/license.md`), with a dirt bike in place of the car and Kaushik's content. Music by Kounine, CC0.

- `folio/` is the source. `world/` holds the models, sounds, images and built bundles. `index.html` is built.
- Content: `folio/sources/data/` (projects, skills in `lab.js`, links in `social.js`), the menu text in `folio/sources/index.html`, and career labels in `folio/scripts/images.cjs`. The admin studio edits the museum and the recruiter view, not this world.
- The bike is `folio/sources/Game/World/BikeModel.js`. The name letters, timeline and link sculptures are written into `world/areas/areas-compressed.glb` by `folio/scripts/areas.mjs`.
- Build: `cd folio && npm install --force && npm run build`, then commit `index.html` and `world/`. Vercel needs no build step.
- Whispers, lap times, cookies and the altar are stored in the visitor's browser (`folio/sources/Game/Server.js`). The original's private multiplayer server was never published.

The earlier 3D museum lives at `/museum.html`. The sections below describe it.

## Hyperion gallery

The architectural scene in palace.js uses repeated meshes and local textures from palace/. On software WebGL, scrolling scales and dims the previous view until the camera settles. Hardware WebGL moves through the gallery in real time.

The tour opens at the guardian. The guardian uses a textured relief mesh over the animated eclipse. Scroll, swipe, use the arrows or press M for the map. Select a device to open the project. Tap the waveform in the header to play or pause the original 64-second stereo score. Motion can be paused independently. Recruiter view works without WebGL.

Ultra is automatic, up to 3840 × 2160 on compatible displays. The renderer reduces pixel count and fine geometry during movement and restores detail when scrolling stops. Actual frame rates depend on the device. The four project illustrations are 1672 × 941 textures.

The tour uses journey.js, controls.js and cosmos.js. The optional Portfolio.glb contains the gallery and an extra brass instrument from an earlier design. The site renders its own geometry and never downloads this export. Three.js and font licenses are bundled in hall and assets.

## Nova update
The renderer samples frame times while travelling and targets 60 fps. Detail returns after movement stops. The eclipse uses a stylized radial lens and rotating plasma. With motion on, triple-tap the black hole or type NOVA. Tap the sound waveform to hear the changing filter and echo. The GitHub panel uses public REST endpoints with a five-minute local cache. Its counts describe recent public events and exclude private work.

## Admin dashboard

See [setup and publishing instructions](ADMIN.md) for the Vercel function and Upstash Redis. Static local previews use the bundled content only.

## The museum book

Stories opens a ten-chapter reader. Listen uses local MP3s generated with Piper and the en_US Bryce medium model (public-domain dataset, https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_US/bryce/medium). Paragraph starts are recorded in voice/timing.json. Audio loads on demand. Keep these files in sync with the default templates and cases.js when changing the static content. On sites with published Studio data the reader uses browser speech synthesis for the new text. Devices without a voice can still show the transcript.

Open Portfolio book for a curved, two-page model with a flexible turning leaf. On narrow screens, switch between the left and right page using the button at the top. Read & zoom opens the full HTML chapter, including the original images and accessible text. Print / PDF exports every chapter. Type VAULT outside a dialog for the engraving collection.

The gallery combines a textured backdrop with 3D columns, arches, brass rings, devices and a marble pedestal. The guardian is a sculpted relief with a separate animated sky. The illustrations are independent of the editable text. The render buffer can reach UHD even when individual textures and screenshots are smaller.

## Sources

- SkinFair dashboard and phone screenshots from the [project documentation](https://github.com/NEXxUS-07/SkinFair/tree/main/SkinFair-9.5.0-source/docs/screenshots).
- NEXXSNAP workspace captured from the [extension build](https://github.com/NEXxUS-07/NEXXSNAP).
- NetVision and NWExX previews are rendered README excerpts. NWExX documents web generation and media linking. It is distinct from the assessment work in the fourth project description.
