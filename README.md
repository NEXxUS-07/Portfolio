# Kaushik DB | Ultra 4K portfolio

Extract the ZIP. Start a local HTTP server in this folder with `python3 -m http.server 3000` and open http://localhost:3000. For Vercel, use the Other framework preset with no build command or run `npx vercel` in this folder. The static site needs no credentials or third-party APIs.

## Red Eclipse

The tour opens directly on the eclipse. Scroll, swipe, use the arrows or press M for the map. Select a frame to open the project. Tap the waveform in the header to play or pause the original 64-second stereo score. Motion can be paused independently. Recruiter view works without WebGL.

Ultra is automatic, up to 3840 × 2160 on compatible displays. The renderer reduces pixel count and fine geometry during movement and restores detail when scrolling stops. Actual frame rates depend on the device. The four project illustrations are 1672 × 941 textures.

The tour uses journey.js, controls.js and cosmos.js. The optional Portfolio.glb contains the gallery and an extra brass instrument from an earlier design. The site renders its own geometry and never downloads this export. Three.js and font licenses are bundled in hall and assets.

The architectural textures hall-wall.webp, hall-vault.webp and hall-mouth.webp came from https://ryoku.dev/art/hyperion/ and are also used by the optional GLB file. Confirm usage rights before public distribution. The included PDF contains personal contact details. Check that these are intended for publication.

## Nova update
The renderer samples frame times while travelling and targets 60 fps. Detail returns after movement stops. The eclipse uses a stylized radial lens and rotating plasma. With motion on, triple-tap the black hole or type NOVA. Tap the sound waveform to hear the changing filter and echo. The GitHub panel uses public REST endpoints with a five-minute local cache. Its counts describe recent public events and exclude private work.

## Admin dashboard

See [setup and publishing instructions](ADMIN.md) for the Vercel function and Upstash Redis. Static local previews use the bundled content only.
