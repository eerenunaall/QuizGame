# DESIGN — AMBERLING

## Pillars
1. **Cute-creepy, readable chaos.** The look is soft and toy-like:
   - stitched critters with button eyes;
   - a glassy amber hero with big expressive eyes. The hero is **not a slime**: it is a living knot of resin that walks on six sticky tentacle legs, dragging strands and a dripping tail, and leaving footprints.

   Underneath it is morbid. Critters burst into goo, leave sticky decals, and stay trapped and visible inside the hero (a nod to fossils in amber). The tone sits somewhere between a children's cartoon gone wrong and a pastoral horror fairy tale. Every shape, colour and creature is original to this project.
2. **The body is the build.** The hero's mass is both its health and its size.
   - Eating biomass and XP makes it bigger, tougher and slower.
   - Taking hits splits off fragments, which can be re-absorbed.
   - The mass action alternates between **Split** (shed mass as a shockwave) and **Recall** (reel the fragments back in; they deal damage on the way).
   - A big body is safe but sluggish, so the player is always trading risk for size.
3. **Liquid-glass feel.** Every motion is driven by springs:
   - squash on landing and stretch on dash;
   - wobble and jiggle on hit;
   - surface tension on turns.

   The UI follows the same language: frosted glass, warm amber light, soft refraction.
4. **Juice with restraint.** Feedback includes hit-stop, camera trauma, a bloom/grade pulse, damage numbers, gibs and adaptive music. Readability comes first: telegraphs are thin and clear, decorative glows are toned down, and hostile projectiles get their own danger shader.

## Core loop (one run, about 14 minutes)
1. Move (attacks fire automatically). Collect XP gems and biomass.
2. Level up and pick 1 of 3–4 cards: a new ability, an ability level, a mutation, or a heal or fossil fallback. Each run allows a limited number of rerolls, banishes and skips.
3. A max-level ability plus its paired mutation **evolves** when a chest is opened. Boss kills always drop a chest.
4. Specific pairs of abilities and mutations unlock **synergies**: emergent cross-effects such as napalm tar or lightning networks.
5. Bosses arrive at 4:30, 9:00 and 13:30. Killing The First Drop wins the run. In endless mode it does not end the run, and the director keeps scaling.
6. After the run, fossils (meta currency) buy permanent upgrades. Quests unlock skins, abilities and **attunements** (extra item stats).

## Director
The time-phase table in `src/data/balance.ts` sets for each phase:
- population target;
- spawn rate;
- enemy weights;
- scripted events (stampedes, swarms, rings, elite waves).

Enemy HP scales with `1 + t/360 + (t/700)²`. In endless mode the curve keeps growing.

## Enemies (originals)
Button Mite, Skitterling, Grub Bloat, Ram Beetle (charges), Gob Toad (spits), Twinling → Twinlet (splits), Shellback (armoured), Popcap (explodes), Mold Weaver (lays webs), Hymn Moth (buffs others), Sap Leech (drains), Hollow Stalker (ambush). Elites get a glow rim and extra HP.

## Bosses
- **The Hollow Gardener** (4:30): a lantern-eyed tree with a bone mask. Root slams, seed rings, charge lines.
- **The Glass Devourer** (9:00): a segmented crystal serpent that grows extra heads as it is damaged.
- **The First Drop** (13:30): a dark mirror of the hero wearing a bone crown. It uses mass mechanics against the player.

Each boss gets a letterbox intro card, its own music mode, telegraphs, and a guaranteed chest when it dies.

## Steam-readiness notes (not a commitment)
The Steam route is optional; ship there only if the web version shows traction.

Already done:
- deterministic simulation (makes replays and daily seeds easy);
- gamepad support;
- localization framework;
- quality presets;
- save versioning with migrations.

Still needed for Steam:
- an Electron or Tauri wrapper (set the Electron fuses REA flagged);
- Steamworks achievements mapped to the existing quests;
- cloud save;
- resolution and fullscreen options;
- a proper settings rebind screen;
- a trailer and capsule art;
- real-GPU performance testing on low-end hardware.
