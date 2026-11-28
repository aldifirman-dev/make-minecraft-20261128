# Flipstone Isles

**A first-person voxel sandbox on a floating archipelago where gravity can be flipped.**

[![Make Minecraft bounty](https://make.fun/badge/make-minecraft-01.svg)](https://make.fun/competitions/make-minecraft-01)
[![Entry rank](https://make.fun/badge/make-minecraft-01/aldifirman-dev/make-minecraft-20261128/rank.svg)](https://make.fun/competitions/make-minecraft-01/entries)
[![Entry reward](https://make.fun/badge/make-minecraft-01/aldifirman-dev/make-minecraft-20261128/reward.svg)](https://make.fun/competitions/make-minecraft-01/entries)

## What it is

Flipstone Isles is a small 3D voxel sandbox, played in a desktop browser. A seeded archipelago grows
from one seed: a big mossy island floating in the sky, dirt and palestone beneath it, deep crystal
veins in the stone, driftwood trees, ponds, clouds, and a few smaller islets drifting around it.
You mine blocks, carry them in a six-slot hotbar and build with them, all from first person with
pointer-lock mouse look.

It is built from HTML, CSS and ES modules with [Three.js](https://threejs.org/) vendored under
`game/vendor/`. Every texture is painted at load into one canvas atlas, every sound is synthesised
with WebAudio, and the game loads no image, font, sound or script from the network.

## The twist: the second island is upside down

A mirrored copy of the whole archipelago hangs above the first, flipped around a plane in the sky.
Its lowest layer is turf, so from below it looks like a lawn for a ceiling with a forest growing
down out of it. **Press `G`** (or the on-screen **Flip gravity** button) and gravity reverses: you
fall up, land on the underside of that sky island, and keep mining and building exactly as before —
except your feet point at the clouds.

Eight **sky-shards** are lodged in the sky island's ceiling and on two of the outer islets. You need
all eight. Getting up is only half the job: the islets can only be reached from the ceiling, by
walking across the underside and flipping back down onto them.

- Eight shards win the run, with a score from shards, hearts left and time.
- Five hearts. Fall out of the isles into the void mist and you lose one, respawn at the spawn point,
  and gravity resets to normal. At zero hearts the run is over.
- `R` restarts from a freshly grown world; `Esc` pauses.

## Controls

| Key | Action |
| --- | --- |
| `W` `A` `S` `D` | Walk (relative to where you look) |
| Mouse | Look — click the page to lock the pointer |
| `Space` | Jump, always away from gravity |
| Left click | Mine the block under the crosshair (hold to keep mining) |
| Right click | Place the selected block on the face you are looking at |
| `1` – `6` | Pick loam, palestone, driftwood, isleleaf, sunstrand or cloudstone |
| `G` | Flip gravity |
| `R` | Restart the run |
| `Esc` | Pause menu |

Cloudstone is solid, so you can build cloud bridges out into the sky. Water is not solid; you can
swim out of a pond.

## How to play

```sh
node serve.ts
# then open http://localhost:8080
```

`serve.ts` is a small static server for `game/` and needs nothing beyond Node 22. Any static server
pointed at `game/` works the same, since `index.html` and its modules are plain files.

Screenshot scenes are staged from the URL: `?shot=start`, `?shot=play`, `?shot=flip` or
`?shot=end`, optionally with `&seed=N`. Each stages the scene with the real rules and sets
`window.__shotReady` once a frame is on screen.

## How it is built

| File | Job |
| --- | --- |
| `game/index.html` | Page shell, HUD and menu markup, all styling |
| `game/src/main.js` | Boot, URL seed/shot, fixed-step loop, camera |
| `game/src/config.js` | World size, block table, physics and rule constants |
| `game/src/random.js` | Seeded PRNG plus value noise and fbm |
| `game/src/generator.js` | Islands, mirrored sky island, islets, trees, ponds, ore, shards |
| `game/src/world.js` | Voxel grid, chunk dirtying, block raycast |
| `game/src/mesher.js` | Chunk meshing with hidden-face culling and baked corner occlusion |
| `game/src/textures.js` | The whole block atlas, painted in canvas |
| `game/src/scene.js` | Renderer, sky, lights, chunk meshes, shard halos, particles |
| `game/src/player.js` | Swept AABB body, two-way gravity, swimming, camera orientation |
| `game/src/input.js` | Keyboard, mouse, pointer lock |
| `game/src/audio.js` | Procedural WebAudio sounds |
| `game/src/hud.js` | Shards, hearts, clock, gravity pointer, hotbar, screens |
| `game/src/game.js` | Run rules: mine, build, flip, shards, damage, win and loss |
| `game/src/shots.js` | Scripted screenshot scenes |
| `tools/shot.mjs` | Development helper that drives headless Chrome to capture a scene |

## Hand-in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` copies `game/` and `screenshots/` into the output directory and writes `dossier.json` with
the kit's `vendor/makefun-game.ts` library, so the judge gets the source outline and the screenshot
contact sheet.

## Licence

MIT — see [LICENSE](LICENSE).
