# ARCHITECTURE

```
src/
  core/     rng (sfc32), math, spatial hash, FxQueue (sim → presentation event bus)   — no Three.js / DOM
  data/     abilities, mutations + synergies, enemies + bosses, characters + skins, biomes, quests, balance   — pure data
  sim/      stores (SoA pools), worldgen (chunked, deterministic), world (fixed-step sim), combat, bosses, bot, headless runner
  render/   stage (renderer, camera, post), amber (hero body + face), limbs (procedural legs / strands / tail),
            creatures, entities, bossview, vfx (particles, rings, decals, lights, gibs), environment, props, textures
  audio/    procedural Web Audio SFX + adaptive music box
  input/    keyboard / touch joystick / gamepad → one move vector + action + pause
  persist/  versioned localStorage save (sanitize, migrations, corrupt backup)
  ui/       DOM liquid-glass UI, i18n (TR default / EN), procedural SVG icons
  main.ts   game controller: state machine, frame loop, Fx → juice mapping, QA hooks
```

## Simulation (`src/sim`)
- **Fixed 60 Hz step.** `World.step()` is deterministic for a given `(seed, config, input sequence)`. The only randomness is the seeded `Rng`.
- **Structure-of-arrays stores.** Enemies, projectiles, hostile shots, pickups and zones each have a capped pool (`RUN.max*`).
  - Remove is swap-remove.
  - `add()` returns `-1` when the pool is full; callers handle it.
  - Mobile uses half the enemy cap.
- **SpatialHash** is rebuilt each tick for enemy queries.
- **Procs.** Damage events can trigger more damage (split-on-kill, chain lightning, volatile). Two limits prevent runaway chains:
  - a depth limit, `maxProcDepth = 2`;
  - a per-tick budget, `procBudgetPerTick = 96`; dropped procs are counted.
- **Player.** HP is derived from mass every tick. Fragments are a small array (max 16) with hunt and recall states.
- **Director.** A phase table drives the population target, spawn weights and scripted events. Bosses spawn at fixed times.
- **Bots** (`bot.ts`) play the real sim through the same input interface. They are used by the balance lab, the tests, and `?autoplay=`.

## Presentation
- Every frame, `main.ts` runs N fixed sim steps, then renders with interpolation `alpha`. Hit-stop and slow-mo work by scaling sim time only.
- The sim pushes `Fx` events: hit, kill, burst, level, boss, telegraph, and so on. `handleFx` turns them into particles, rings, decals, flash lights, camera trauma, hit-stop, sound and UI.
- **Instancing.**
  - Critters: one `InstancedMesh` per shape. Gait, wing flap and hit swell run in the vertex shader, driven by a per-instance `aFx` vec4.
  - Projectiles, gems, pickups and zones are also instanced.
- **Flash lights** are a fixed pool, because changing the light count recompiles every shader.
- **Post-processing:** bloom, plus a grade pass with `uHurt`, `uFlash` and `uDesat` (damage, boss and death beats).
- **Quality presets:** `battery`, `low`, `medium`, `high`, `ultra`. Auto picks medium on touch devices and high on desktop, and steps down if fps stays under 40 for 4 s.

## UI
- Plain DOM over the canvas. No framework.
- The HUD is updated from `World` once per frame.
- Damage numbers use a fixed pool of 80 elements.
- Overlays add `overlay-open` to the HUD, which hides the mobile action button and the tutorial.

## Persistence
- `amberling.save`: JSON with `version: 2`.
- `sanitize()` clamps every field, so hostile or garbage values cannot break the game.
- Unparseable JSON is backed up to `amberling.save.corrupt.<ts>` and replaced with defaults.
- If storage throws (private mode, quota), the game still runs.

## Testing layers
| Layer | Tool | What it covers |
|---|---|---|
| Unit / red team | `vitest` (`tests/*.test.ts`) | determinism, pool caps, garbage inputs, save abuse, content integrity, localization |
| Balance lab | `scripts/balance.ts` | 7 bot profiles × N seeds, headless, deterministic |
| E2E | `scripts/e2e.mjs` (Playwright) | production build boots, runs, levels up, pauses, survives a corrupt save, no page errors |
| Visual | `scripts/capture.mjs` | deterministic frame capture → PNG / GIF for review |
