# Flipstone Isles

**A first-person voxel sandbox on a floating archipelago where gravity can be flipped.**

[![Make Minecraft bounty](https://make.fun/badge/make-minecraft-01.svg)](https://make.fun/bounty/make-minecraft-01)
[![Entry rank](https://make.fun/badge/make-minecraft-01/aldifirman-dev/make-minecraft-20261128/rank.svg)](https://make.fun/competitions/make-minecraft-01/entries)
[![Entry reward](https://make.fun/badge/make-minecraft-01/aldifirman-dev/make-minecraft-20261128/reward.svg)](https://make.fun/competitions/make-minecraft-01/entries)

This is an entry for make.fun's **[Make Minecraft (with a twist!) bounty](https://make.fun/bounty/make-minecraft-01)**:
a voxel sandbox played with keyboard and mouse in desktop Chrome, with one rule of the genre bent
until the whole world tilts.

## The game in one breath

A seed grows an archipelago in the sky: a mossy main island with loam and palestone under the turf,
crystal veins deep in the stone, driftwood trees, ponds, cloud shelves and a ring of small islets.
The entire island hangs mirrored above itself, so the second island is a lawn for a ceiling. You mine
blocks, carry six kinds in the hotbar and place them again, and the one odd rule is that **gravity has
a switch on `G`**. Press it and you fall upward, land on the turf overhead, and keep digging and
building while your feet point at the clouds.

Eight **sky-shards** are bedded in that upside-down ceiling and on two outer islets, and the run is
over when all eight are in hand. The islets can only be reached by walking the underside and flipping
back down onto them, so the twist is not scenery: it is the route. Five hearts are the other half of
the pressure — step off into the mist and one is gone, along with your position.

- Eight shards win the run; the win card scores shards, hearts left and time.
- `R` regrows the world and restarts, `Esc` pauses, `M` mutes every sound including the music.
- Everything you hear is synthesised: impacts and chimes in WebAudio, and a slow generative pad
  that drifts through a pentatonic set while you play.

## The twist, up close

Flipping does not teleport you. You leave the ground, rise past the gap between the two islands and
land on the mirrored island's lowest blocks, which are turf — so the ceiling has grass under your
boots and trees hanging down out of it. Every rule keeps working up there: blocks break, blocks
place, the hotbar counts down, and a ledge built on the ceiling hangs into the sky. The one thing
that changes is which way a fall goes, and the HUD says so in the corner: `GRAVITY UP`, feet on the
turf ceiling.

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
| `M` | Mute or unmute the effects and the ambient pad |
| `R` | Restart the run |
| `Esc` | Pause menu |

Cloudstone is solid, so cloud bridges reach out into open sky; pondwater is not, so you swim out of a
pond instead of standing on it.

## Run it

```sh
node serve.ts
# then open http://localhost:8080
```

`serve.ts` is a small static server for `game/` that needs nothing past Node 22. Any static server
aimed at `game/` behaves the same: the page and its modules are plain files, with Three.js vendored
under `game/vendor/`, and the game makes no network request of any kind.

Screenshot scenes come from the URL: `?shot=start`, `?shot=play`, `?shot=flip` or `?shot=end`, plus
an optional `&seed=N`. Each stages a real state of the game and flips `window.__shotReady` once a
frame is on screen.

## Inside the source

| File | Job |
| --- | --- |
| `game/index.html` | Page shell, HUD and menu markup, all styling |
| `game/src/main.js` | Boot, URL seed and scene, fixed-step loop, camera, sound wiring |
| `game/src/config.js` | World size, block table, physics and run constants |
| `game/src/random.js` | Seeded generator, value noise and fbm |
| `game/src/generator.js` | Island, mirrored sky island, islets, trees, ponds, ore, shards |
| `game/src/world.js` | Voxel grid, chunk dirtying, block raycast |
| `game/src/mesher.js` | Chunk meshing with hidden-face culling and baked occlusion |
| `game/src/textures.js` | The block atlas, painted pixel by pixel in canvas |
| `game/src/scene.js` | Renderer, sky, lights, chunk meshes, shard halos and glow, particles |
| `game/src/player.js` | Swept AABB body, two-way gravity, swimming, camera orientation |
| `game/src/input.js` | Keyboard, mouse and pointer lock |
| `game/src/audio.js` | Procedural effects, the mute switch, the music wiring |
| `game/src/music.js` | Slow generative WebAudio pad, no samples |
| `game/src/hud.js` | Shards, hearts, clock, gravity banner, hotbar, screens |
| `game/src/game.js` | Run rules: mine, build, flip, shards, damage, win and loss |
| `game/src/shots.js` | Scripted screenshot scenes, including the ceiling planner |
| `tools/shot.mjs` | Dev helper that drives headless Chrome to capture a scene |
| `tools/verify-flip.mjs` | Dev check that the flip frame really contains its subjects |

## Hand-in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` copies `game/` and `screenshots/` into the output directory and writes `dossier.json` with
the kit's `vendor/makefun-game.ts`, so the judge receives the source outline and the screenshot
contact sheet. The program reads no clock and no random source: the same files always produce the
same dossier.

## Licence

MIT — see [LICENSE](LICENSE).
