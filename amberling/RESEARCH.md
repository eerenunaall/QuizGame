# RESEARCH

Every claim below carries one of these labels:

| Label | Meaning |
|---|---|
| **Verified** | Checked by running a tool or test in this repo |
| **Observed** | Seen directly, for example in a capture |
| **Inferred** | Reasoned from evidence |
| **Hypothesis** | Not tested yet |
| **Original** | A design decision made for this project |

## 1. Genre research: horde-survival / "survivors-like"
**Sources:** public, general design knowledge of the genre only. That means playing experience, public talks and articles, and community discussion.

**Not used:** no game files, decompiled code, data tables, assets or UI from any commercial game were accessed or used. No commercial game binary was available in this environment, and REA was **not** run against any third-party game.

Genre conventions adopted, at the level of ideas (not expression):
- auto-firing weapons;
- a growing swarm;
- XP gems and level-up cards;
- evolutions combining a maxed weapon with a passive;
- timed bosses;
- meta currency.

What AMBERLING does differently (**Original**):
- **Mass as health and size.** The body itself is the build, with a Split/Recall verb that turns defence into offence. Most games in the genre have a passive player body.
- **Synergies.** Ability + mutation pairs create emergent cross-effects, separate from evolutions.
- **Attunements.** Quest-driven stat expansion: mastery quests permanently add stats to an item. This is the owner's request that "item stats expand through quests".
- **Swallowed critters.** They stay visible inside the translucent hero, so the build reads on the character.
- **Telegraphs.** Every hostile attack has a readable telegraph, and hostile shots get their own danger shader.
- **A deterministic sim with bot profiles.** This enables daily seeds, the balance lab and future replays.
- **Art direction.** A creepy-cute stitched-toy world built entirely from procedural geometry. It takes tonal inspiration from dark-cartoon and fairy-tale-horror aesthetics, with no characters, shapes or designs copied from any existing property.

## 2. REA (rea-agents 7.1.0)
Installed once in the session scratchpad and **not** reinstalled. Native providers (Ghidra, IDA, JADX) were not installed; they were not needed for a web build.

### 2a. `rea audit-release-exposure dist/` on AMBERLING's own production build — **Verified** (2026-12-20)
| Check | Status | Notes |
|---|---|---|
| javascript.source_maps | unknown (2 skipped) | Vite config has `sourcemap: false`; a manual `grep sourceMappingURL dist/` finds nothing → **Verified no maps shipped** |
| javascript.source_map_sources | unknown | same as above |
| text.credential_markers | unknown (4 scanned, 1 skipped) | The 871 kB JS chunk exceeds REA's 256 KiB text-scan allowance. A manual grep for common key prefixes (`sk-`, `ghp_`, `AKIA`, `xox`, `api_key`) found nothing → **Verified** (by grep, not REA) |
| electron.* fuses (4 checks) | unknown | No Electron build exists yet. **Action for a future Steam/desktop build:** set RunAsNode=false, EnableEmbeddedAsarIntegrityValidation=true, OnlyLoadAppFromAsar=true, EnableNodeCliInspectArguments=false |
| packaging.extractable_payload | not_observed | |
| native.debug_companions | not_observed | |
| android.manifest | not_assessed | no APK |

REA summary: **0 exposed**, highest severity none, `no_exposure_observed_in_assessed_checks: true`. REA's own limitation applies: "this report states what static analysis recovered; it does not establish that the application is secure."

**Inferred:** a web game ships its client code by nature. Everything in `dist/` should be treated as public, which is fine because nothing secret is in it. There is no server, no keys and no analytics.

## 3. Technical research decisions (Original, with rationale)
- **Three.js + custom shaders instead of a full engine.** This keeps the browser build small, gives full control over the liquid-glass shader, and keeps a path to desktop via a wrapper.
- **Structure-of-arrays simulation separated from rendering.** This allows headless balance simulation at much faster than real time (**Verified:** 84 runs in about 29 s) and deterministic tests.
- **Procedural everything.** There are no licensing questions and the download stays tiny. The cost is visual fidelity, which is mitigated by shader work (fresnel, subsurface tint, refraction via transmission on medium and higher presets).
