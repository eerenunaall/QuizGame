# PROJECT STATE — 2026-12-20

**Version:** 0.2.0 (visual overhaul) · **Balance:** b10 · **Status:** playable vertical slice, with a complete loop from menu to run to results to meta.

## Done
- **Core loop.** Movement; mass, Split and Recall; 24 abilities (12 + 12 evolutions); 30 mutations; 9 synergies; level-up with reroll, banish and skip; chests and evolutions; 3 timed bosses; win and lose states; endless, daily and seeded modes.
- **Content.**
  - 4 characters, 3 biomes, 13 enemy types, 12 skins, 7 accessories.
  - 42 quests: they unlock content and add quest-driven ability attunements.
  - A meta shop paid in fossils.
- **Presentation.**
  - Spring-driven liquid-amber hero with eyes, emotions and visible swallowed critters.
  - Instanced, animated stitched critters.
  - Boss models and intro cards.
  - Particles, decals, rings, flash lights, bloom and grade.
  - Procedural SFX and adaptive music.
- **UI.** Liquid-glass DOM UI in TR (default) and EN; phone layout; gamepad navigation.
- **Engineering.** Deterministic sim, headless balance lab, 33 unit/red-team tests, Playwright e2e smoke test, visual capture tooling, versioned save with migration and corruption recovery.
- **Release audit.** REA audit of `dist/`: 0 exposed findings.

## Not done / next
See ROADMAP.md and KNOWN_ISSUES.md. The biggest gaps are human playtests and real-GPU profiling.

## How to verify the current state
```bash
npm ci && npm run typecheck && npm test && npm run build && npm run e2e
```
