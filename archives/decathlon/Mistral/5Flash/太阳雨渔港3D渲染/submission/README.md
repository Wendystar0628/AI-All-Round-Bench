# 太阳雨の小さな漁港堤防 (Sunshower at the Small Fishing Port)

A miniature Three.js diorama of a small Japanese fishing port in a sunshower,
rendered in a toon (三渲二) anime-background style. Everything is built
procedurally in code — all models, textures and animations are generated at
runtime; there are no external assets.

## Running

Serve this directory with any static file server and open `index.html`:

```
cd <this directory>
python3 -m http.server 8000        # or: npx serve .
# open http://127.0.0.1:8000/index.html
```

The work is fully static: `index.html` + `src/` + `vendor/` (three.js r160 is
vendored locally). No network access, build step or server-side code is
required. PC only — drag to orbit, wheel to zoom, right-drag to pan.

## What is in the scene

- A square collectible-model base, half concrete quay / half harbor water,
  with visible cross-section sides: block-built quay walls with tide lines,
  barnacles and swaying seaweed on the land sides; a semi-transparent teal
  water cross-section on the sea sides, through which the gravel seabed, a
  sunken tire, an anchor chain, rocks, starfish, sea grass and fish schools
  can be seen.
- An L-shaped quay with steps, a boarding platform, a slipway with an
  overturned wooden sampan, striped edge curbs, cast-iron bollards with
  two-tone mooring ropes, tetrapods, a short breakwater with a red-and-white
  lighthouse, and a tree-covered hill with tiled-roof houses in the far corner.
- Four moored boats (one open fishing boat, three with fully modelled cabins:
  steering wheel, glowing radar and fish-finder screens, charts and tide
  tables, thermos and enamel cup, a yellow raincoat on a hook, an omamori
  charm and a catch photo by the window). The outermost cabin boat
  periodically unties, rounds the breakwater and returns, trailing a wake
  that rocks the buoys and moored boats.
- A fishery co-op warehouse with a half-raised shutter and a visible
  interior (stacked fish boxes, freezer, scale, rain boots, auction
  blackboard, wet floor with ice, high-window light shafts and ceiling
  caustics), and a waiting room with floor-to-ceiling glass (bench, timetable,
  radio, kettle, pothos, tilted wall clock).
- Port props: ring-headed lamp posts with slung wires and flags, wet fish
  boxes and crates, drying nets on racks, float lines, a rusty winch and
  davit, numbered mooring buoys, a long-handled net and bucket, a glowing
  vending machine with a rusty awning, a port signboard, a windsock and
  pennant strings, two silver instrument cases and a transparent umbrella
  with rain beads — the traces of people who just left.
- Weather and light: a high-key pale-cyan sky, thin drifting clouds that dim
  the sun and sweep a shadow across the base, slanted sunshower rain with warm
  glints, drips with impact ripples, puddles and rain rings, posterized
  (色块化) planar water reflections, a faint rainbow when the rain lightens,
  and a rare dim event where the lighthouse lamp lights up.
- Life: circling gulls (perched ones flush when the camera pushes in), a
  harbor cat that shelters under the sampan and walks the quay when the rain
  lightens (looking up at a close camera), and underwater fish that scatter
  when watched closely.

All animation is a pure function of a global scene time `T`, so any moment
can be reproduced exactly.

## Video export interface

The work exposes a fixed interface for automated capture:

```js
window.videoExport.runs                          // ['tour']
await window.videoExport.begin('tour', { fps })  // -> { frames }
await window.videoExport.frame(i)                // frame i fully presented
window.videoExport.end()                         // back to free viewing
```

`tour` is a built-in ~60 second camera run (twelve shots: wide push-in, quay
tracking, gull close-up, umbrella/cases, cat close-up, gust, cabin interior,
warehouse, waiting room, base cross-section, lighthouse, departing boat).
Frame `i` corresponds to internal time `i / fps`; the result does not depend
on wall-clock time or machine speed. Works at preview 3 fps and export 60 fps
(and any resolution up to 3840×2160 — the canvas follows the window size).

## Code layout

- `index.html` — entry, import map, full-window canvas (no UI elements).
- `src/main.js` — renderer, camera/controls, global time, frame loop,
  `window.videoExport`.
- `src/sky.js` — sky dome shader (gradient, sun, rainbow), light rig, clouds.
- `src/base.js` — base slabs, cross-section walls, water panels, seabed,
  underwater environment, hill.
- `src/water.js` — planar reflector, posterized water shader, puddles, foam,
  caustic projectors.
- `src/dock.js` — quay furniture, bollards/ropes, tetrapods, lighthouse,
  lamp posts/wires, hill trees & houses, windsock, signboard, winch, buoys.
- `src/boats.js` — hulls, cabins with interiors, roof gear, departure path
  and wake, distant boats.
- `src/buildings.js` — warehouse and waiting room with visible interiors.
- `src/props.js` — loose props (boxes, nets, vending machine, cases,
  umbrella, sampan, ...).
- `src/weather.js` — rain, drips, mist.
- `src/life.js` — gulls, cat, fish.
- `src/tour.js` — the built-in camera run.
- `src/env.js` — deterministic environment cycles (rain, gust, cloud, dim,
  boat schedule, cat schedule, boat path).
- `src/materials.js` — toon materials, wet-specular patch, outlines.
- `src/textures.js` — all procedural canvas textures.
- `src/layout.js`, `src/util.js`, `src/cloth.js` — shared constants/helpers.
- `vendor/` — three.js r160 and OrbitControls (MIT), vendored locally.
