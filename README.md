# Kaushik DB 

Extract the ZIP. Start a local HTTP server in this folder with `python3 -m http.server 3000` and open http://localhost:3000. For Vercel, use the Other framework preset with no build command or run `npx vercel` in this folder. The static site needs no credentials or third-party APIs.

## Hyperion gallery

The architectural scene in palace.js uses repeated meshes and local textures from palace/. On software WebGL, scrolling scales and dims the previous view until the camera settles. Hardware WebGL moves through the gallery in real time.

The tour opens with a skippable 3D chariot ride. Reduced motion and direct chapter links bypass the ride. The guardian uses a textured relief mesh over the animated eclipse. Scroll, swipe, use the arrows or press M for the map. Select a frame to open the project. Tap the waveform in the header to play or pause the original 64-second stereo score. Motion can be paused independently. Recruiter view works without WebGL.

Ultra is automatic, up to 3840 × 2160 on compatible displays. The renderer reduces pixel count and fine geometry during movement and restores detail when scrolling stops. Actual frame rates depend on the device. The original concept illustrations are available by typing VAULT outside a dialog.

The tour uses journey.js, controls.js and cosmos.js. The optional Portfolio.glb contains the gallery and an extra brass instrument from an earlier design. The site renders its own geometry and never downloads this export. Three.js and font licenses are bundled in hall and assets.

## Nova update
The renderer samples frame times while travelling and targets 60 fps. Detail returns after movement stops. The eclipse uses a stylized radial lens and rotating plasma. With motion on, triple-tap the black hole or type NOVA. Tap the sound waveform to hear the changing filter and echo. The GitHub panel uses public REST endpoints with a five-minute local cache. Its counts describe recent public events and exclude private work.

## Admin dashboard

See [setup and publishing instructions](ADMIN.md) for the Vercel function and Upstash Redis. Static local previews use the bundled content only.

## The Centurion’s Archive

Stories opens a ten-chapter reader. Listen uses local MP3s generated with Piper and the en_US Bryce medium model (public-domain dataset, https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_US/bryce/medium). Paragraph starts are recorded in voice/timing.json. Audio loads on demand. Keep these files in sync with the default templates and cases.js when changing the static content. On sites with published Studio data the reader uses browser speech synthesis for the new text. Devices without a voice can still show the transcript.

The intro uses the articulated soldier, two horses and a chariot built in legion.js against a generated battlefield plate. The figures are stylized. The short instrumental and hoofbeat track is opt-in. The on-screen soldier's Narrate button follows the current scroll stop. Narration restarts when changing stops. Captions use paragraph timing and estimated phrase boundaries. The animated jaw follows speaking state, without phoneme recognition.

Portfolio book opens the collection at the current project. The last room has a book on a pedestal. The volume contains an interactive workflow per project and a local screenshot-annotation example. Select Print / PDF to save all chapters. The screenshots have their original resolution and the rendered canvas supports up to 3840 × 2160 on compatible devices.

## Image sources

- SkinFair dashboard from https://github.com/NEXxUS-07/SkinFair/blob/main/SkinFair-9.5.0-source/docs/screenshots/dash_dark.jpg
- NEXXSNAP workspace rendered from the public dist/workspace.html in https://github.com/NEXxUS-07/NEXXSNAP
- NetVision and NWExX previews are typeset excerpts from NEXxUS-07/NEXXUS-WIFI-TOOLS and NEXxUS-07/NWExX-SETGO documentation. These are not application screenshots. The latter repository documents media linking and web generation. The portfolio's security assessment description is separate.
