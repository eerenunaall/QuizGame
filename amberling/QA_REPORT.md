# QA REPORT — Red Team pass (2026-12-20, balance b10)

## Summary
| Suite | Result |
|---|---|
| `npm run typecheck` | clean |
| `npm test` (vitest, 3 files) | **33 / 33 passed** |
| `npm run e2e` (production build, headless Chromium + SwiftShader) | **14 / 14 checks passed**, 0 page errors |
| `npm run build` | OK; one JS chunk of 871 kB (gzip 242 kB) |
| Balance lab b10 (84 runs) | 0 NaN, 0 crashes |
| REA `audit-release-exposure dist/` | 0 exposed findings (details in RESEARCH.md) |

## Red-team unit tests (`tests/`)
**Simulation abuse (`sim.test.ts`):**
- the same seed and bot profile give an identical run, different seeds diverge, and RNG state round-trips;
- no NaN across all 7 bot profiles;
- an endless swarm never exceeds any pool cap, and a full store returns `-1`;
- spamming the action button every tick is safe and respects the split cooldown;
- garbage movement vectors (NaN, Infinity, huge values) are sanitized;
- the sim freezes while a choice is open;
- death works with level-ups still pending;
- reroll, banish and skip respect their counters;
- revival triggers exactly once;
- the proc budget holds against chain-reaction builds;
- every boss can be spawned, damaged and killed without errors;
- XP requirement and enemy scaling are monotonic and finite.

**Save abuse (`save.test.ts`):**
- round trip;
- corrupt JSON gives defaults plus a backup copy and never throws;
- non-object roots fall back to defaults;
- hostile values (wrong types, out-of-range numbers, unknown ids) are clamped or dropped;
- v1 → v2 migration;
- storage that throws on get or set;
- quests complete once and grant rewards; mastery quests attune abilities; locked abilities unlock through quests;
- meta shop costs, caps and free refund;
- run fossils are never negative or NaN;
- starter content is unlocked and unknown ids are locked.

**Content (`data.test.ts`):**
- the ability evolution graph is consistent;
- ability stats stay finite and sane at every level, including attuned levels;
- 24 passives + 6 rares and 8+ synergies, all with valid references;
- the director only references real enemies;
- quest rewards point at real content, and every unlock has a quest;
- at least 12 enemy archetypes and 3 bosses;
- every player-facing string exists in both TR and EN.

## E2E checks (`scripts/e2e.mjs`)
1. The production build boots to the title menu in Turkish, with 8 menu buttons.
2. A bot plays 40 s of a seeded run: time advances, enemies spawn and die, the player levels up, HP stays finite.
3. In a manual run the level-up overlay shows at least 3 cards, and pressing `1` picks one and closes it.
4. `Escape` pauses.
5. A phone-sized viewport (390×844) boots.
6. A corrupt save boots to the menu and the corrupt data is backed up.
7. Zero page errors or console errors across all of the above.

## Bugs found by this QA pass (all fixed)
| # | Severity | Bug | Found by | Fix |
|---|---|---|---|---|
| 1 | High | Starter character (Pip) and starter biome showed as **locked** on a fresh save. `isUnlocked` used `null ?? 'x'`, so a missing unlock id became a required quest. | unit test | explicit "has no unlock requirement" check, plus a regression test |
| 2 | Medium | `recordRun` could write `NaN` fossils into the save from a malformed run result | unit test | finite check and clamp |
| 3 | High | Critter fragment shader failed to compile ("uTime undeclared"), so no critters rendered | visual capture | declared the uniform |
| 4 | Medium | Logo lost its first letter (inline-block span lost the gradient text clip) and wrapped on phones | visual capture | span inherits the gradient; `nowrap` + clamp |
| 5 | Medium | The tutorial overlapped level-up cards; the mobile action button showed over overlays | mobile capture | `overlay-open` HUD class |
| 6 | Low | Language fell back to EN on English-locale browsers; the spec says TR is the default | visual capture | default is always `tr` |
| 7 | Low | The first frame after a fast-forward showed the camera at the wrong spot | visual capture | camera snaps after `ff` |
| 8 | Medium | Gardener hit flash washed the whole screen white | visual capture | emissive reduced |
| 9 | Low | Glowing mushroom caps read as enemies; pink biomass too loud; black puddles; charge telegraph too thick; beam too white; trail looked like a worm | visual capture | material and shader tuning |
| 10 | Low | Menu creature hidden behind buttons in portrait | mobile capture | portrait camera framing |
| 11 | Low | `capture.mjs` GIF step crashed when `steps > 120` (fps rounded to 0) | tooling | `max(1, …)` |

The boss test also produced one false alarm. The test player died because HP is re-derived from mass every tick; that was a test bug, and the tests now use `invuln`.

## Visual QA
Deterministic captures (`scripts/capture.mjs`) were reviewed frame by frame: title screen, early play, level-up, Gardener intro and fight, Devourer fight, late game (fast-forward to 3:20 with 1000+ kills), and iPhone 13 portrait for menu, play and level-up. Captures are software-rendered and only used to judge composition, readability and bugs, **never performance**.

## Not yet covered
- Real-device testing on phones and low-end GPUs.
- Human playtests for difficulty and readability; balance currently relies on bots.
- Accessibility pass: colour-blind palettes, reduced motion. There is a screen-shake slider, but no full audit yet.
- Audio-mix review on real speakers.
