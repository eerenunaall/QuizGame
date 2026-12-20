# AGENTS.md — rules for anyone (human or AI) working on AMBERLING

## Ground rules
1. **Originality.** This game takes genre-level inspiration from horde-survival games ("bullet heaven" or "survivors-like"). Never copy proprietary source, assets, names, characters, exact maps, UI layouts, or progression and balance tables from any existing game. Every creature, item, number and string here was designed for this project.
2. **No fabrication.** Never claim results, benchmarks, screenshots or deployments that you did not produce. GPU performance is never measured in the cloud container: it renders WebGL with SwiftShader on the CPU.
3. **No runtime AI, no paid providers, no telemetry.** Player data stays in `localStorage`. Nothing is uploaded.
4. **No manipulative monetization.** There are no loot boxes, energy timers, or premium currency.
5. **Determinism.** The simulation (`src/sim`) must stay deterministic for a given seed:
   - use the seeded `Rng`, never `Math.random`;
   - keep the fixed 60 Hz step;
   - the simulation must not read the clock or the DOM.
6. **Sim and render split.** `src/sim` and `src/data` must not import Three.js or the DOM. Presentation listens to the `FxQueue` event bus.

## Before you commit
```bash
npm run typecheck && npm test && npm run build && npm run e2e
npm run balance -- 12 all pip "what changed"   # if you touched numbers; then update BALANCE.md
```
If you change any balance number, bump `BALANCE_VERSION` in `src/data/balance.ts`.

## Code conventions
Headless scripts run under `node --experimental-strip-types`, so files in `src/core`, `src/data` and `src/sim` must follow these rules:
- relative imports end with `.ts`;
- no `enum` (use `as const` objects instead);
- no parameter properties;
- no `namespace`.

Other conventions:
- Hot paths use structure-of-arrays stores (`src/sim/stores.ts`) and swap-remove. Do not allocate per entity per tick.
- Every new player-facing string needs both `tr` and `en` in `src/ui/i18n.ts` or in the data `name` / `desc` fields. `tests/data.test.ts` checks this.
- Shaders: changing the number of lights recompiles every material. Flash lights are a fixed pool for that reason.

## Branches
- `claude` is the Claude-built version of the game.
- `gpt` is reserved for the owner's experiments with other tools.
