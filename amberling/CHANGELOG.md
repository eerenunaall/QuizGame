# CHANGELOG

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
