# CHANGELOG

## 0.3.0 — 2026-12-20 · jelly antibody, toon light, medicines
### Hero
- **The hero is a jelly antibody.**
  - It is a chunky, translucent Y raymarched as an SDF (`src/render/sdfhero.ts`).
  - Face: big glossy toon eyes with two catchlights, a small smile, blush, and brows that appear only with emotion.
  - Bubbles drift up through the jelly, and a drip stretches off the tail and lets go.
- **Toon gel shading:**
  - three soft-edged light bands, with shadows shifted toward deep blue;
  - hard catchlights and a thin-film (soap-bubble) rim;
  - refraction: the inside of the jelly is ray-traced;
  - premultiplied transparency.
- **Medicines are swallowed.**
  - A chosen medicine or nutrient drops in as a two-tone capsule, plops into the jelly, sinks to the belly and fizzes away in a coloured cloud.
  - When it finishes dissolving, the body takes on the build: its colour drifts toward what you have taken, damage items pump the arms, and health items make it bigger.

### Medicines and education
- 4 new medicines raise crit chance against one class of microbe. There are no immunity rules: it is simple and it stacks.
  - Penicillin → bacteria
  - Oseltamivir → viruses
  - Fluconazole → fungi
  - Albendazole → parasites
- Medicines have their own category and do not use a passive slot.
- The passives were renamed after real immune molecules and nutrients: Interferon, Vitamin C, Iron, Zinc, Histamine, Adrenaline, Vitamin D, Interleukin-2, Chemokine, Glucose, Vitamin K, Vitamin A, Memory Cell, Protein, Fibrin, Perforin, Cold Compress.
- Every card shows a one-line, fact-checked "what it really does" note (TR/EN).
- A level-up offering a medicine shows a safety line: real medicine only with a doctor and a grown-up.

### Look
- **Toon lighting for the whole world** (`src/render/toon.ts`): three's physical direct-light term is patched once, so every surface gets painted light bands and a thresholded specular. Light intensities are lowered. Props get a soft painted contour.
- **Living body:** every prop pulses with the 72 bpm heartbeat. The pulse travels across the tissue, and blood vessels swell and flush with each beat.
- **Lungs** are pink alveolar tissue: grape-like alveolar sacs wrapped in capillaries, cilia, and Aspergillus.
- **Fever Front:** inflamed tissue with pus-headed pustules.
- **Body fungi:** Aspergillus (spore chains) and Candida (budding hyphae) replace mushrooms everywhere.
- **Stomach:** the flat green acid sheets are gone.

### Readability ("colour ownership")
- **Enemy bullets** own hot magenta. No microbe class, friendly effect or tissue uses it.
- **Friendly buds** are hero cyan.
- **Kill splatter** is fewer, smaller, darker drops, so it no longer reads as pickups.
- **The NET trail** is drawn as a web of fibres, not a dark puddle.
- **The beam** is a crisp toon beam (gold core, thin sheath) instead of a white blow-out.

## 0.2.0 — 2026-12-20 · visual overhaul
### Changed: the hero is no longer a blob
- The Amberling now **walks** on six liquid-resin tentacle legs (`src/render/limbs.ts`):
  - **Procedural foot placement.** Planted feet stay glued to the world. Each foot steps on an eased arc when the body moves too far from it, and its target keeps following the body mid-swing, so turns bend steps instead of popping them.
  - **Tripod gait** with alternating leg groups, plus emergency steps during sprints.
  - **Idle life:** when the creature stands still it shifts its weight and taps its feet.
- **Sticky strands** stretch between a lifting foot and the ground, then snap into a droplet.
- **Verlet tail strand** that trails, swings on turns and drips.
- Fading sticky **footprints** on the ground.
- The body rides the gait: it rises during swings, settles into each plant, crouches when threatened and sags when dead.
- Legs and tail have their own resin shader: translucent core, a darker, richer colour toward the feet, and a cool sky rim.

### Visual
- **Animation clock.** Animations now run on the game clock instead of wall time. Slow-mo and hit-stop now affect every shader, gait and wobble, and frame-by-frame captures are smooth and deterministic.
- **Post-processing:** MSAA on every preset with post-processing (4× on medium and above, 2× on low); tilt-shift depth of field on medium and above; retuned bloom (higher threshold, so only real light sources glow).
- **Environment:** dappled, swaying canopy light on the ground; contact-occlusion pools under every solid prop; fewer, dimmer motes.
- **Readability:**
  - XP crystals now use cool hues and glow less.
  - Damage numbers are pooled per patch of ground (at most 5 every 0.17 s), smaller, with an outline.
  - Shockwave rings are thinner and no longer flood-fill a disc.
  - Flash lights are about half as strong.
- **Critters:** cool rim light on every critter; a death "pop" (squash, swell, burst); button eyes and stuffing chunks fly off, bounce and settle.
- **Glass Devourer:** redesigned as smoky black glass with glowing facet edges and burning eyes.
- **Camera:** critically damped spring follow, and more zoom-out as the creature grows.
- **UI:** bundled the Fredoka font (SIL OFL 1.1, with Turkish glyphs).

### Fixed
- The camera snapped to the world origin after a fast-forward or seeded start. The earlier "first frame after ff" fix had been undone by a second snap call.

### Tooling
- `MP4=1 node scripts/capture.mjs …` writes an H.264 video at the true sampling rate (for example 60 fps with 1 step per frame) instead of a 128-colour GIF.
- New showcase scene: `showcase.html?scene=stroll` (hero camera on the walking creature).

## 0.1.0 — 2026-12-20
### Added
- **Data layer:** abilities, mutations, synergies, enemies, bosses, characters, skins, accessories, biomes, quests, versioned balance.
- **World:** procedural chunked world with props; deformable liquid-amber hero; showcase scenes; visual QA capture harness.
- **Simulation core:** world, combat, director, 3 bosses, bot profiles, headless balance lab.
- **Rendering:** critters, entities, boss views, VFX (particles, rings, decals, flash lights).
- **Audio and input:** procedural audio and music; keyboard, touch and gamepad input.
- **Save:** versioned save with migrations and corruption backup.
- **UI:** TR/EN liquid-glass UI covering title, setup, collection, upgrades, quests, settings, HUD, level-up, chest, pause and results.
- **Tests:** red-team unit tests (33), e2e smoke test against the production build (`npm run e2e`).
- **Docs:** README, AGENTS, DESIGN, ARCHITECTURE, BALANCE, PERFORMANCE, QA_REPORT, RESEARCH, KNOWN_ISSUES, ROADMAP, PROJECT_STATE.

### Balance
- b7 → b10: softer early game; boss chests; fewer spitter shots; smaller ram stampede; ram and stalker damage reduced. Expert-bot win rate went from 0% to 58%. See BALANCE.md.

### Fixed
- Starter content showed as locked; NaN fossils; critter shader compile error; logo clipping; overlay overlaps on mobile; default language; camera after fast-forward; several readability issues. See QA_REPORT.md.
