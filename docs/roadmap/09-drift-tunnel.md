# Drift — liquid tunnel

**Implementation brief · Flow workstream 09 · Public prototype `/drift`**

Build a small, independently loadable instrument within Flow. A gentle current carries the listener through a luminous liquid tunnel. They play by moving a field through passing lights. A still hand should hear an occasional melody. A curious hand should be able to find one on purpose.

This brief stands alone. Leave [the retired performer](02-drift.md) closed. Do not restore its settings, idle logic or harmony engine.

## What the first minute should feel like

Open on a bend in a dark, translucent tunnel. The far glow slips behind a fold. Specks of dust passing near the camera reveal how large the space is. The journey is already underway, silently. One small **Begin listening** control and the line “Move through the lights. Hold to gather.” are enough.

After activation, a bright mote curls toward the resting field within a few seconds. Its halo grows, a soft note rises, and a ring of reflected light travels along the wall. The core unravels into drifting dust. The ring dims with the tail of the note. Let the next few lights pass untouched. Nothing calls attention to them leaving.

A little farther on, three lights round the bend in a loose spiral. Follow them to hear a phrase. Hold still and widen the field to gather several voices instead. As the chord changes, the tunnel opens into a broader chamber. Give the listener room to hear the last sound fade.

**Creative test** — After a minute, can someone deliberately play a softer note, recognize a playable light at a distance, and enjoy letting the current take over? If any answer is no, tune the first minute before adding variety.

## Decisions to preserve

- Travel is automatic, perceptible and gentle, with slow variations. The pointer gives a little parallax and banking. It cannot steer off course.
- The walls look liquid first. Use ethereal ribbons in the reflections and occasional cellular detail at the edges. Keep the center quiet. Avoid visible polygon seams, hard concentric rings, star streaks, cockpit graphics and flashing beats.
- Midnight blue, petrol and violet carry the shadows. Reserve peach, gold, cyan and a soft lilac for the four voices. Pair each hue with a distinct core or halo shape so color alone never carries playability.
- Use Three.js for the camera and individually tracked motes, with custom GLSL for the tunnel. Reuse Flow’s samples, harmony and effects. Keep the 2D fluid solver out of this route.
- Provide a normal, visible **Drift** link from Flow’s main navigation or existing menu and a **Back to Flow** link. Direct visits and refreshes must work for anonymous visitors. No secret gesture, query flag or sign-in.
- Keep one compact settings panel. Offer Soundscape, Tempo, Mote density, Travel speed and Volume. Leave custom voice editing, importing Flow preferences, recording, sharing, scores and progression systems outside this prototype.

## Build in playable increments

Complete the stages in order. At each checkpoint, record what was run, what was observed and any remaining uncertainty. All numeric values below are starting points for tuning unless labeled as acceptance targets.

### 1 · Establish the route and prove one note

- [x] Follow [the root handler](../../app/route.ts) for `app/drift/route.ts` and a dedicated HTML shell. Keep styles and modules under `public/drift/` with absolute asset paths. Reuse Flow typography and controls where practical. Inspect `app/instrument.html` for local WebAudioFont script order.
- [x] Start with one moving light and a stationary field. Build a small audio adapter around [music.js](../../public/music.js). Use [playDrop and chordAt](../../public/app.js) as references. Importing the entire workspace would also initialize unrelated UI and simulation state.
- [x] On explicit activation initialize one AmbientAudio instance, resume its context, load the four selected voices and call setPlaying(true) when ready. Show loading and retry states. Start the musical clock when playable. Suppress collisions during loading and discard stale asynchronous work on pause or preset change.
- [x] Start with Stillwater, the Weightless progression, 64 BPM, four beats per chord and Flow’s default master level. Use the exported soundscape voices, reverb and delay with Flow’s existing unit conversions. Keep settings under a separate versioned Drift key.
- [x] Use audio context time for chord selection. Accumulate beats up to each tempo edit before changing the rate. At contact, resolve the current chord and call pitchForPosition with clamped horizontal position, color index and Flow’s usual octave range. Call AmbientAudio.note with the resolved voice, pitch and bounded levelScale. Let Flow handle envelopes and tails.

**Checkpoint** — Direct-load and refresh the route. Verify silence before activation, one note on contact and the expected new chord after 3.75 seconds at the starting tempo. Verify the main instrument still opens and plays independently.


#### Phase 1 checkpoint · 2026-12-13

- The home actions and session menu link to the standalone shell. A root base URL keeps Flow’s relative sample requests local. No solver, workspace scripts or new dependencies. The stationary center field follows pointer or touch input and resets to center on first play so moving to the button cannot strand it. One peach light plays voice zero once per entry. The prompt describes contact only until gathering exists.
- Soundscape, tempo and volume use `chromaflow-drift-v1`. Preset changes currently pause for loading. Cached samples stay on one engine. Stale loads cannot start playback. Phase 5 will keep the previous set playable on failure.
- Ran `node checks/drift-audio.test.mjs` and `node checks/drift-main.test.mjs`. Passed the Dmaj7 → A boundary at 3.75 s, tempo continuity, pause, replacement, retry and contact checks. Ran `for test_file in checks/*.test.mjs; do node "$test_file" || exit 1; done` and individual reruns. All 59 scripts passed across runs. Bloom's distinct-tone assertion also failed intermittently on the untouched base. The bindings check required local socket access. `npx tsc --noEmit` and the Sites production build passed.
- Playwright Chromium against the built Worker (1100×720 and 390×844 Drift, 1280×820 Flow). Direct entry and reload worked. No context before activation. One sample onset on resting contact around 2 s, a second on pointer contact around 4.8 s, nonzero master output, successful blocked-sample retry. Drift retained 65 BPM on reload with all non-Drift storage unchanged. Return and session links worked. Flow painted and produced audio without requesting Drift assets. Physical speakers, subjective balance and real phone input remain unverified.
- Phase 2 replaces the static canvas wash and sine path with a locally pinned Three.js scene, shared centerline, continuous tube and camera, dust and 8–14 tracked lights. Keep the field in CSS pixels and the adapter independent of rendering. Check two recycling cycles and grayscale readability before adding expressive gestures.

### 2 · Make the current convincing

- [x] Pin Three.js locally and expose it through a route-only build entry or a locally served ESM bundle consistent with the HTML shell. Verify the production browser resolves every import. The main route should fetch no Drift assets.
- [x] Define one smooth centerline sampled by distance traveled. Derive both camera and tunnel rings from it. Transport the ring orientation smoothly along bends to avoid sudden flips. Recycle distant segments in fog. Keep noise coordinates continuous across the recycle boundary.
- [x] Render the inside of an open tube. Displace its radius with two slow, differently scaled noise fields, keeping a clear camera corridor. In the fragment shader layer grazing highlights, distorted translucent bands and depth fog. Fake refraction by offsetting samples of the procedural color field. Fade detail with distance. Start with additive halos and reserve a low-resolution bloom pass for highlights if needed.
- [x] Ease the camera toward a point ahead. Limit lateral offset to 4% of tunnel radius and bank to 1.5 degrees. Smooth over roughly half a second. Keep field movement immediate. Moving the pointer must never pull the target away faster than the hand can follow.
- [x] Populate the volume with hundreds of dim GPU points and initially 8–14 brighter playable motes in view. Give playable motes stable IDs, depth, voice index, a luminous core and a halo of overlapping, gently rippling petals. Advance along curling currents inside the tunnel bounds. Fade motes before they clip the camera.

**Checkpoint** — Watch two complete geometry recycling cycles. Check for seams, jumps, exposed tube ends and camera roll. In a grayscale still, playable cores should stand out from dust and reflections.

#### Phase 2 checkpoint · 2026-12-13

- [x] The public shell loads a local Three.js 0.180.0 ESM subset with its MIT license. To refresh, re-export the Three symbols used by `tunnel.js` from a scratch entry beside the pinned npm package and run esbuild 0.28.0 with `--bundle --minify --format=esm`. Keep the version in the filename. No added Flow runtime dependency.
- [x] A single axial distance drives the path, camera and parallel-transported rings. A 144 × 112 open tube advances one 0.375-unit row at a time through a wrapped index buffer. Its 54-unit cycle ends in fog. Absolute path coordinates keep two vertex swells and the refracted color layers continuous. Finite differences smooth the grazing light. Additive point halos were enough without a bloom pass.
- [x] The camera looks 4.8 units ahead with a 0.42 s easing time, 0.195 maximum offset on a nominal radius of 5 and 0.025 radians of bank. A level camera avoids inheriting cumulative wall twist. Reduced motion freezes travel, wall flow and dust while lights keep passing. The immediate 7% field stays in CSS pixels.
- [x] Chrome 158 on Apple M1 Pro, Metal, built Worker at 1280×800. Reviewed 45 captures over 95.5 s, more than two complete ring cycles. No visible gaps, end caps, roll flips or recycling jumps. The grayscale view kept bright cores distinct from dust and folds. Two draw calls, 59.95 fps, 16.7 ms median and 16.8 ms p95 frame intervals. JS frame work including draw submission took 0.6 ms p95. No sustained bottleneck here. Watch full-screen fragment cost and multisampling at high DPR. Resolution is capped at 1.65× and 2.2 million pixels.
- [x] Playwright tested direct entry, refresh, 1360×850 desktop, 390×844 portrait, emulated touch, reduced motion, missing WebGL, both navigation links and blocked-sample retry. No audio context before activation. Sample starts at 2.03 s resting and 3.81 s with the pointer, with nonzero output. Drift retained 65 BPM without changing Flow storage. Flow painted and played without Drift requests. Community tracks returned 503 locally and 200 on the live site. Physical phones, headphone balance and speaker listening remain unverified.
- [x] Ran `node checks/drift-tunnel.test.mjs` (three wraps, shared rim vertices, camera limits, projections, ID turnover), `node checks/drift-main.test.mjs` (rest, following a light, pause) and `node checks/drift-audio.test.mjs`. All 60 scripts passed in one run of `for test_file in checks/*.test.mjs; do node "$test_file" || exit 1; done`. `npx tsc --noEmit` and the Sites production build passed. Bloom distinct pitches and sleep timing were intermittent on earlier runs. Added the missing filter and connection stubs to the Chaos voice test after random filtered voices failed.
- Phase 3 can use the pooled records returned by `createCurrent().frame`. 1,100 dust particles and 15 reusable slots share a point buffer, with 8–14 visible lights in the test layouts. Each pass has a fresh ID. Projected x/y already use the final camera. Depth is axial distance. Basic contact latches on overlap up to 8.7 units. Copy previous positions by ID before advancing the pool. Add explicit visibility around bends, eligibility cues, swept contact, dynamics, gathering, dissolution and onset limits next. The initial crossing follows a real trajectory. Subsequent resting contacts are incidental.

### 3 · Give the field musical expression

Project playable centers through the final camera each frame. Measure distance in CSS pixels relative to the canvas, independent of device pixel ratio. Exclude objects behind the camera, hidden around a bend or outside the near playable stretch. Signal eligibility by bringing the core into focus. Distort the surrounding wall near the field while keeping visible cores aligned with hit testing.

| Moment | Response |
| --- | --- |
| Approach | Within 1.6 field radii, bloom the halo and bend the trajectory gently inward. Let the visual swell lead the sound. |
| Graze | Crossing the outer field begins a quiet note. A near miss outside it stays silent. |
| Direct pass | A closer passage produces a stronger attack, brighter core and a longer dust trail. |
| Sweep | A curved group of three or four can produce a rising or falling phrase. Resolve every note against the chord at its own onset. |
| Hold | Expand from 7% to 15% of the shorter viewport dimension over 800 ms. Ease back on release. Keep the field centered on the hand. |
| Rest | Keep the field active. Bias occasional trajectories through it, initially every 6–12 seconds. Only actual contact makes sound. |

**Solve the edge problem.** Every direct pass crosses the quiet edge first. Track relative motion of both field and mote between frames. Test the swept segment against the radius and estimate closest approach over the next 50 ms. Use the deeper of observed and predicted penetration for levelScale, starting around 0.2 at a graze and 0.85 at center. Trigger immediately on real entry. Never play on prediction alone. A newly expanded field can capture a stationary mote.

Use a one-way lifecycle of distant → eligible → sounding → dissolving → recycled. Latch the ID before awaiting audio. Recycle with a fresh ID. Maintain a small bounded queue for simultaneous contacts, spacing a cluster by about 70 ms. Limit to four new onsets in 250 ms. Fade excess contacts softly and avoid delayed bursts. Test the loudest combination with long-release voices.

For depth, make distant contacts softer and more diffuse. Check whether the engine supports per-note wet sends before attempting them. If sends are shared, leave the preset mix intact and express distance through level, halo softness and the existing tail. Never change the whole mix for one mote.

**Checkpoint** — With a fixed seed, reproduce a stationary capture, graze, direct pass, rapid crossing, hold and release. Confirm distinct dynamics and one onset per ordinary mote at 30 and 60 fps. A fast sweep must work even when neither frame endpoint overlaps the target.

#### Phase 3 checkpoint · 2026-12-13

- [x] Project through the banked camera into CSS pixels. Check the sight line at six points inside a conservative 3.34-unit corridor. Bring cores into focus at 8.7 units. Within 1.6 field radii, ease toward a 14% inward pull with a small tangential component and a 0.21-unit displacement cap. The wall shader offsets only its procedural samples. Camera, geometry, lighting, dust count and petal profiles are unchanged.
- [x] Test the relative segment with changing radius, order entries by crossing time and use 50 ms of extrapolation only for dynamics. Scale from 0.2 to 0.85 with up to 32% attenuation of the expressive range at depth. The production sends are shared, so the soundscape mix stays fixed. Holding expands the radius from 7% to 15% over 800 ms and releasing takes 520 ms. A fresh touch starts a new path.
- [x] Latch each pass before dispatch. After a 120 ms bloom the core fades with a cloud of 20 grains for a 1.5–3.4 s particle lifetime. Fifteen reusable clouds share the point draw. Unplayed lights pass silently. Every recycled slot gets a new ID. Alternating trios arc through four individual lights. A resting target is sampled every 6.4–11.6 s after the welcome arc. It can be missed. In the 1000 × 600 fixed path test, widening the trios and turning the individual paths reduced the first 65 seconds from 28 to 22 resting contacts, with an opening gap of nearly six seconds.
- [x] Resolve the chord at each scheduled Web Audio onset, including the engine’s 8 ms lead. Keep four slots, a 66 ms minimum interval and 250 ms expiry. Dispatch at most one per frame. At full volume, 12 simultaneous synthetic contacts repeated every 16 frames for 360 frames initially reached 65 overlapping envelopes on Submerged Cinema. Softening close neighbors and limiting starts to eight per two seconds reduced this to 24 with peak 0.703. Stillwater reached 15 and 0.782. Excess contacts fade without a backlog.
- [x] Ran `node checks/drift-field.test.mjs` with fixed analytic trajectories at 30 and 60 Hz. Covered actual camera projection, visibility, distance, rests, both phrase directions, changing radius, moving endpoints, fast sweeps, misses, dynamics, recycling, density and delayed dispatch across Dmaj7 → A. Ran `for test_file in checks/*.test.mjs; do node "$test_file" || exit 1; done` and `npx tsc --noEmit`. All 61 scripts and TypeScript passed on rerun after the known intermittent Bloom distinct-tone assertion. Sites production build passed.
- [x] Chrome 158 against the built Worker, direct entry and refresh, silence before activation, sample retry, reduced motion, WebGL fallback, both navigation links and isolated settings passed. Flow painted and produced audio without Drift requests. The local Community list returned 503. Stillwater piano sweeps across a 60 px radius at offsets 60.1, 59.9 and 0 produced measured peaks 0, 0.069 and 0.280. Desktop and emulated touch each gathered three voices. At 1360 × 850 the field diameter went from 119 to 255 px and back. At 390 × 844 it went from 54.6 to 117 px and back. Over 306 s of development playback and repeated gathers at 1280 × 800 on Apple M1 Pro Metal, Chrome sustained 60.0 fps with a 16.7 ms p95 interval, 1.1 ms p95 JS submission and two draws. No sustained CPU bottleneck appeared. Portrait Chrome emulation at DPR 3 averaged 55.8 fps without screenshot capture. Physical phones, headphones and subjective listening remain unverified.
- Phase 4 should take the contact point, strength, voice and onset from the dispatched event before the mote slot recycles. Keep the wall response in tunnel coordinates. Share the onset budget with any rare chord voice. Check full-screen fragment cost and high-DPR fill before adding shader layers.

### 4 · Let the world remember the music

- [x] Feed a bounded list of contact positions, times, hues and strengths into the wall shader. Expand a soft ring from the nearest wall point in tunnel coordinates so it stays behind as the listener moves. Mirror the note envelope in the dust and let echoes produce faint secondary light.
- [x] Ease wall width and reflected color across chord changes. Over several minutes vary chamber width, current speed and darkness independently. Keep the four voice colors stable. Preserve quiet stretches between clusters.
- [x] Once ordinary contacts feel right, introduce a rare jellyfish-like mote. Its wider, slow pulse signals a sustained voicing of the current chord. Share the onset budget, divide the level across tones and let it pass silently if untouched. Keep it rare enough to be a discovery.

**Checkpoint** — Watch and listen for five minutes. Confirm that the pulse stays attached to the wall, phrases remain playable through bends and no chord change produces a flash or abrupt camera movement.

#### Phase 4 checkpoint · 2026-12-13

- [x] Copy the axial station and radial angle in the transported ring frame from the attracted point on entry. Keep these coordinates through the queue and use the actual returned WebAudioFont envelope and scheduled time. The memory pool holds 36 impressions. The shader evaluates the shortest arc on the vertex lattice, so the seam and recycled row numbers cannot repeat a wave. Offset the existing refraction with the two spreading lobes and let the folds break up their highlights. Stronger contacts travel farther. The first pass washed out overlaps, so the bright lobe is narrower and the color saturates gently.
- [x] Dust and wall light read Flow’s envelope curve. Wall light rises over 180 ms, tapers before a sample cutoff and leaves a short haze proportional to reverb. Two faint inner reflections use the shared delay spacing at dispatch and its feedback. These are approximations of the wet tail. No extra notes or changes to the shared mix. Reduced motion holds width, travel, wall drift and wave radius still.
- [x] Ease toward the active Weightless harmony over 1.65 s. Dmaj7 and Gmaj7 open the chamber, A settles it and Bm7 draws inward. Independent slow changes in light, fog, width and speed let the same progression return in a different space. The speed function uses elapsed seconds only. Keep a 3.34-unit sight corridor.
- [x] A staggered solitary slot once per 161 passes carries a pulsing bell with two membranes, fine ribs and five short curls. The welcome and rest arcs skip it. Contact plays voice 2 with the root, fifth or seventh, and raised third at the scheduled onset. Split the level three ways, including very soft grazes below the engine’s per-tone scale floor. The 4.58 s envelope may end earlier on short samples. Count all three starts against both rolling windows, discard excess and never queue a partial chord. A brighter inner reflection and wider cloud follow the release.
- Chrome 158, Apple M1 Pro Metal, 1280 × 800. During 306 s of development play with regular sweeps, holds and rests, 212 sample starts included three chord encounters. Reviewed sampled frames across seven wraps. No visible repeated wave or camera jump. At 59.95 fps, p95 frame interval was 16.7 ms and p95 JS submission was 1.0 ms, close to Phase 3. Maximum ten active impressions, two draws, two geometries, two programs and one texture. A late bend showed a dark silhouette at the far fog transition. Softened the fade and replayed the bend. Final tuning also capped inward movement, softened sample cutoffs and corrected very quiet chord levels.
- WebGL timer queries on the indexed wall draw, median of 120 measurements after warmup. Phase 3, then Phase 4 with 0 / 8 / 32 impressions measured 2.17, 2.03 / 1.95 / 2.21 ms at 1280 × 800 and 5.36, 5.54 / 5.51 / 5.77 ms at the 2.2 MP cap. Small differences include measurement noise. No extra fullscreen pass. Keep the pixel cap and profile real phone fill rate in Phase 5.
- Ran `for test_file in checks/*.test.mjs; do node "$test_file" || exit 1; done` (62 passed), `npx tsc --noEmit` and the Sites production build. New `checks/drift-memory.test.mjs` covers lifetimes, echoes, pooled capacity, anchoring across a wrap and sprite reuse, slow transitions, rarity, missed and latched encounters, chord selection across a boundary, level division and shared limits. Phase 3 projection, dynamics, tempo continuity and phrase checks still pass.
- Verified desktop and 390 × 844 emulated touch at DPR 3. Field diameter went from 54.6 to 117 CSS px and back. Portrait ran at 60 fps without screenshots and 47 with captures. Reduced motion kept the camera stationary through gathers and tempo edits. Built Worker direct entry, reload, blocked sample retry, navigation, isolated storage and Flow painting/audio passed. Flow requested no Drift assets. No audio context before activation. In a 10 s full-volume Submerged Cinema stress test, repeated clusters of 12 synthetic contacts including rare motes produced 40 starts with five chords, at most 23 overlapping envelopes, and −6.4 dBFS recorded true peak.
- Reviewed sampled travel frames and short motion captures, measured master output and saved audio clips. No physical phone test or subjective five-minute listening check. Verify quieter reflections, overlap and chord balance on headphones and phone speakers. For Phase 5 keep the audio clock separate from travel, clear pending hits and stale impressions on transport interruption, and recheck mobile rendering after adding speed and density controls.

### 5 · Finish controls, comfort and resilience

- Keep pause/resume, settings and a way back reachable when controls fade. Preserve keyboard focus and visible focus rings. Use arrow keys to move the field, hold Shift to gather and Space to toggle transport outside focused controls. Support a single touch with pointer capture. On release, leave the field at its last position. Cancel gathering on pointer cancellation, blur or panel open. Ignore input over controls.
- Start density and speed at 1×, allow 0.5–1.5×, and smooth edits. Changing speed must leave tempo unchanged. Preload replacement voices before swapping soundscapes. Keep the previous playable set on failure.
- Honor reduced motion by removing bank and parallax, holding the camera nearly still and floating motes across the view. Provide a persistent motion toggle. Pause rendering and transport when hidden, clear queued contacts and resume without a time jump or catch-up notes.
- Target 60 fps on a typical laptop and 30 fps on a midrange phone. Cap pixel ratio, pool sprites and trails, and reduce bloom, wall resolution and dust first. Keep hit testing independent of render scale. Handle resize, rotation, WebGL context loss and teardown. If WebGL is unavailable, offer a clear explanation and working return link.

**Checkpoint** — Navigate in and out repeatedly. Verify a single animation loop and audio engine, stable resource counts and no lingering sound after exit. Confirm settings do not affect Flow’s saved workspace.

## Release evidence

- [x] Add deterministic tests under `checks/` for projection, swept contact, one-shot IDs, hold expansion, queue limits, tempo continuity, pause and preset races. Include the exact commands and results in the handoff.
- [x] Run the production build. Test direct anonymous entry, refresh and both navigation links in the built app. Smoke-test Flow’s existing painting, audio and saved settings.
- [ ] Capture desktop and portrait views of a bend, a contact and the expanded field. Listen on headphones and phone speakers. Check soft grazes against central passes, a dense cluster, silence before activation and a failed sample retry.
- [ ] Record device, browser, viewport, frame times and resource counts during a five-minute run. Test touch, keyboard, reduced motion, background return and graphics fallback. State any untested conditions explicitly.
- [ ] Follow [Flow’s source and publication workflow](../../AGENTS.md). Verify the same commit on Sites and GitHub, successful deployment and the live public route. Report the URL, commit, test evidence and remaining limitations.

If time is tight, finish the ordinary mote interaction and reliable audio first. Defer the rare chord mote and extra bloom before compromising the feel of a single contact.
