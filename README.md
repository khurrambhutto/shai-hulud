# Dune Crossing

Ride a giant sandworm across a sea of dunes. Dive beneath a ridge, then release to launch into the air.

[![Gameplay screenshot of a rider steering the sandworm through a dune with sand spraying behind them](docs/gameplay.png)][demo]

**[Play in your browser][play]** · [Watch the demo with sound][demo] · [Offline game](index.html) · [Download video](https://raw.githubusercontent.com/khurrambhutto/shai-hulud/main/crossing.mp4)

[play]: https://shai-hulud-1rj.pages.dev/
[demo]: https://cdn.jsdelivr.net/gh/khurrambhutto/shai-hulud@99b831c/crossing.mp4

Pick **Free ride** or a level from the title screen, then press **W** to ride. On a phone or tablet, turn to landscape and hold **Go**. Use a WebGL 2 browser with hardware acceleration.

To play offline, open [index.html](index.html) on GitHub and select **Download raw file**. Open the saved file in your browser. The game includes the models, audio and Three.js.

## Riding

The worm starts at rest. Accelerate to the speed you want, then release the key to cruise. The desert has no boundaries, and a free ride has no objectives.

### Missions

The title screen lists three levels. Winning one unlocks the next. Each awards up to three stars: one for winning, one for losing no health, and one for meeting the level's target. The browser remembers your best result when local storage is available.

1. **Spice Run**: Ram 4 harvesters before they drive off. The first heads straight away, the second crosses your path, and the last two split up. Each one gives you 20 seconds, and two escapes lose the level. Ram from the surface, because a diving or high-flying worm passes them by. The third star is for finishing within 30 seconds.
2. **Hunted**: Bring down 3 ornithopters, one at a time, with 4 health. Each one holds station ahead of you. A red ring marks where its rocket will land: the place you will reach if you keep your speed and turn, so holding your course gets you hit. Dive when told and stay under until the blast. A hit costs 1 health and the ornithopter comes round for another run. Once you dodge its salvo, it swoops in low ahead of you. Keep your speed up and jump when told to bite it out of the air. The first one does not fire, the second fires once and the third twice. Six missed passes also lose the level. The third star is for catching every pass.
3. **The Old One**: Wound a rival worm 3 times, with 4 health. It shows itself once, then stalks you as a moving ridge of sand and surfaces across your path. Ram the pale band on its flank and stay clear of the mouth, which costs 1 health. On the first crossing, ride straight on. On the second it comes early, so brake or steer behind the mouth. From the third it sends a shockwave over the sand first: jump it, land and strike. Diving keeps you clear of the body, but not of the shockwave, and cannot wound it. The rival only comes while you keep your speed up, and gets away after 8 crossings. The third star is for winning within 4 crossings.

A diamond marks each target, even behind a dune, and a countdown marks each rocket's landing spot. When the target leaves the screen, an arrow at the edge shows which way to turn. Pausing freezes the mission. **Restart** starts the current level again, and **Levels** in the pause menu returns to the title screen.

### Hook turns

Press **Q** to hook left or **E** to hook right. On a touchscreen, double-tap the steering arrow on that side. The rider raises a hook line, leans out and recovers as the worm carves a turn. The angle depends on entry speed, from 60° at low speed to 90° at full speed. Brake to cut the turn short.

The worm lifts its head and banks into the turn. The twist travels down its back as the rider stands up again. Chase pulls back as the worm rolls. Press **C** twice from Chase to see the mouth tilt head-on, or switch to Wide to see the full arc.

### Touch controls

Play in landscape. Turning your device upright pauses the ride. Turn it sideways and tap **Resume** to continue.

On Android, the game fills the screen when you first lift your thumbs off the controls. You can also tap **Play full screen** while the device is upright to turn the game sideways without rotating it first. Leaving full screen pauses the ride, and **Resume** fills the screen again. On iPhone and iPad, tap Share, then **Add to Home Screen**, and open the game from there.

- **Left thumb** — Steer with the arrows. Slide between them to change direction.
- **Right thumb** — Hold **Go** to accelerate, release to cruise, or hold **Brake** to stop. Hold **Jump** to stay high. Slide from **Dive** to **Jump** for extra lift.
- **Camera** — Drag on the desert to look around, pinch to zoom, or tap the camera button to cycle views.

### Keyboard and mouse

| Input | Action |
|---|---|
| W or Up | Accelerate |
| A / D or Left / Right | Turn. Steering from a stop starts a slow ride. |
| Q / E | Hook turn left / right |
| S or Down | Brake to a stop |
| Space | Tap to jump. Hold to stay raised, then release to land. |
| Shift | Hold to dive, then release to rebound. Press Space as you release or within 0.23 seconds for extra lift. |
| C | Cycle Chase, Rider, Front, Wide and Profile cameras |
| Drag / wheel | Look around / zoom |
| P or Escape | Pause or resume |
| R | Restart the ride or level |
| Arrows and Enter | Choose from a menu |
| M or speaker button | Mute or restore sound |

[![Side view of the worm jumping over a ridge and diving back into the sand](docs/ride.webp)][demo]

## Sound

Starting a ride or level starts an original instrumental score and a stereo mix of wind, sand spray, subterranean movement and creature calls. Speed, steering, height and camera distance affect the mix. The game quiets the ground rumble in flight and muffles wind on a dive. Jump and impact sounds follow the physics.

Pause to adjust **Music** and **Effects** separately. The browser remembers levels and mute status when local storage is available. All playback assets are embedded in the standalone HTML.

The original score and sound effects were generated with Sound. The game builds from the included MP3 files. If you have the separate WAV masters in `audio/originals/`, run `sh audio/prepare.sh` to regenerate the MP3s. The video recorder schedules the same mix using the simulation clock.

## Landscape

This is a procedural, repeating sand sea at game scale. The long crests, secondary ridges and flatter corridors draw on [NASA imagery of the Grand Erg Oriental](https://science.nasa.gov/earth/earth-observatory/dunes-of-the-grand-erg-oriental-87798/) and [NASA's dune gallery](https://science.nasa.gov/blogs/earth-matters/2012/11/02/dune-gallery/). The cross sections and ripples follow [USGS descriptions of wind erosion and deposition](https://pubs.usgs.gov/gip/deserts/eolian/). [David Vyvlečka's Erg Chebbi photograph](https://www.davidvyvlecka.cz/cs/maroko) informed the color and lighting. No photographs are embedded.

The lighting and rider pose also draw on published *Dune: Part Two* images of [the dune field](https://www.slashfilm.com/1387884/creating-arrakis-dune-2-director-denis-villeneuve-sand-traumatized/) and [worm riding](https://www.slashfilm.com/1630599/dune-sandworm-riding-source-material/). The animation uses the supplied models.

## Development

- Cloudflare Pages rebuilds the [live game][play] on pushes to `main`. It runs `npm run build && mkdir -p dist && cp index.html dist/` and publishes only `dist/`.
- Run `npm ci` and `npm run build` to rebuild the standalone page. The two packed geometry files are included.
- [missions.mjs](missions.mjs) holds the level data, mission rules and saved progress. [enemies.mjs](enemies.mjs) moves the enemies and tests collisions in step with the ride. [foes.js](foes.js) draws them with the models in [harvester.js](harvester.js), [thopter.js](thopter.js), [rival.js](rival.js) and [models.js](models.js), and [hud.js](hud.js) runs the menus and display.
- Run `npm test` for movement, mission and browser tests. A scripted rider plays each finished level on the real dunes at 30, 60 and 144 frames per second. In Levels 2 and 3 it reacts to the prompts up to 0.7 seconds late. Sweeps over the dunes check that one jump on the prompt reaches the low pass, and that the rival's crossings can be won and its body never kinks, floats or shows its tail. The browser harness uses Playwright Chromium and Linux GPU acceleration. Set `CHROME` to override the browser executable.
- Run `bash record.sh` to capture a scripted keyboard ride to [crossing.mp4](crossing.mp4) with FFmpeg. It replaces the previous recording.
- To regenerate the geometry, place the separate Blender collection in `Dune-Blender-Collection/`. Run `.venv/bin/python export.py` and `.venv/bin/python export_rider.py` with bpy and NumPy installed, then rebuild. The scripts read the Blender projects without running embedded scripts.

The head records its route by distance. Body segments follow the stored positions and the camera tests terrain clearance. The spray samples recent positions and velocities to keep ejected grains airborne through turns. The displaced sand relaxes behind the worm.
