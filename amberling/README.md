# AMBERLING

*Codename: GLOOP.* A 3D horde-survival roguelite for the browser. You play a hungry, slightly unsettling drop of living amber resin. It swallows the stitched-together critters of a dead garden; whatever it eats stays visible, suspended inside its glassy body.

- **Engine:** TypeScript + Three.js (WebGL2), built with Vite. No game engine, no runtime AI and no paid services.
- **Assets:** every mesh, texture, icon, sound and music note is generated procedurally in code. The only third-party asset is the UI font, Fredoka (SIL Open Font License 1.1, `public/fonts/OFL.txt`).
- **Languages:** Turkish (default) and English.
- **Platforms:** desktop (keyboard, mouse or gamepad) and mobile (floating touch joystick).

## Quick start

```bash
npm install
npm run dev          # http://localhost:5173
npm run build        # typecheck + production build into dist/
npm run preview      # serve dist/ on :4173
npm test             # 33 unit / red-team tests (vitest)
npm run e2e          # browser smoke test against dist/ (needs `npm run build` first)
npm run balance -- 12 all pip "label"   # headless balance lab: 12 seeds × 7 bot profiles
```

## Controls

| Action | Desktop | Mobile | Gamepad |
|---|---|---|---|
| Move | WASD / arrows | drag anywhere (floating stick) | left stick |
| Split / Recall (mass action) | Space, Shift or E | round button bottom-right | A / RB / RT |
| Pause | Esc / P | pause button | Start |
| Pick a level-up card | 1–4 or click | tap | D-pad + A |

## What is in the box

| Content | Count |
|---|---|
| Characters (archetypes) | 4: Pip, Molasses, Fizz, Clot |
| Abilities | 12 base + 12 evolutions |
| Mutations (passives) | 24 common + 6 rare |
| Synergies | 9 |
| Enemy types | 13 (12 archetypes + split spawn) |
| Bosses | 3: Hollow Gardener (4:30), Glass Devourer (9:00), The First Drop (13:30) |
| Biomes | 3 |
| Skins / accessories | 12 / 7 |
| Quests | 42 (they unlock skins, abilities and stat attunements) |
| Modes | Normal (win by killing The First Drop, ~14 min), Endless, Daily (date seed), Seeded |

## QA / debug URL parameters

`?q=battery|low|medium|high|ultra` · `autoplay=expert|optimizer|beginner|kiter|collector|random|stationary` · `seed=` · `char=` · `biome=` · `skin=` · `mode=` · `lang=tr|en` · `t=<start seconds>` · `ff=<fast-forward seconds>` · `play=1` · `manual=1` (no rAF loop; drive with `window.__step(n, dt)`)

Showcase scenes for the character and world: `showcase.html?scene=walk|emotions|splash|...`

## Documentation

[DESIGN](DESIGN.md) · [ARCHITECTURE](ARCHITECTURE.md) · [BALANCE](BALANCE.md) · [PERFORMANCE](PERFORMANCE.md) · [QA_REPORT](QA_REPORT.md) · [RESEARCH](RESEARCH.md) · [KNOWN_ISSUES](KNOWN_ISSUES.md) · [ROADMAP](ROADMAP.md) · [PROJECT_STATE](PROJECT_STATE.md) · [CHANGELOG](CHANGELOG.md) · [AGENTS](AGENTS.md)
