# BALANCE

All numbers live in `src/data/balance.ts`, `src/data/abilities.ts`, `src/data/mutations.ts` and `src/data/enemies.ts`. They are versioned with `BALANCE_VERSION`. The current version is **b12**.

## Method
`npm run balance -- 12 all pip "<label>"` runs **12 seeds × 7 bot profiles** headlessly through the real simulation. Each run lasts until the bot dies or wins, capped at 1000 s of game time.

| Bot profile | Behaviour |
|---|---|
| stationary | does not move; picks cards at random (a floor test) |
| random | wanders aimlessly; picks cards at random |
| beginner | flees nearby enemies and collects gems, but with slower reactions and a shorter look-ahead; ignores ground telegraphs; picks cards at random |
| kiter | circles the swarm |
| collector | prioritises pickups |
| expert | dodges telegraphs and projectiles and picks good cards |
| optimizer | greedy build theory |

Bots are a proxy, not players. They cannot read the screen the way a human does, and the beginner bot ignores ground telegraphs entirely. Treat the results as relative signals between balance versions.

## Targets
| Profile | Target | b10 result |
|---|---|---|
| stationary / random | die early (under 2 min) | 0:56 / 1:38 ✔ |
| beginner | reach the first boss (4:30) in some runs | median 3:57, 1/12 killed the Gardener ✗ (close) |
| expert | win 40–60% | 58% ✔, median 13:43, level 50 |
| any | NaN = 0, no runaway procs | NaN 0 ✔; 900 procs dropped by the budget in total (cap working as intended) |
| evolutions | first ones at around 9–10 min | median 9:18–9:32 ✔ |
| synergies | all reachable | all 9 seen ✔ |

## Curves (b10)
| Curve | Formula |
|---|---|
| XP needed for level k | `round(5 + 6k + 0.36k²)` |
| Enemy HP multiplier at time t (s) | `1 + t/360 + (t/700)²` |
| Bosses | 4:30 Gardener, 9:00 Devourer, 13:30 First Drop. Each always drops a chest. |

## b12 — medicines (36 seeds × each profile)
Changes since b10/b11:
- **4 medicines**, each with its own category: they never take one of the six passive slots.
  - **Penicillin:** +15% crit chance vs bacteria per level.
  - **Oseltamivir:** +15% crit chance vs viruses.
  - **Fluconazole:** +15% crit chance vs fungi.
  - **Albendazole:** +15% crit chance vs parasites.
  - Each has max level 4. Crit chance is capped at 95%.
- The other passives were renamed (Interferon, Vitamin C, Iron, …). Their numbers are unchanged.
- The props were relaid: plaques, fungi and alveoli now replace the old rocks and mushrooms.

| profile | win% | median survival | median level |
|---|---|---|---|
| beginner | 0% | 3:39 | 15 |
| kiter | 0% | 4:10 | 17 |
| collector | 0% | 3:39 | 15 |
| expert | **42%** ✔ (target 40–60%) | 7:46 | 22 |
| optimizer | 28% | 6:01 | 21 |

Variance warning: medicines change the card pool, and so the RNG stream. Twelve seeds gave the expert anywhere from 17% to 58% across otherwise-equal builds. Judge balance changes on 36 or more seeds.

What was tried on the way:
- At +8% per level, with medicines taking a passive slot, the expert dropped to 33%. The medicines were weak picks that displaced Interferon or an evolution passive.
- Giving medicines their own slot and +15% per level brought the expert back to 42%; without medicines it is 47%.

## Open balance issues
- **Beginners die before the first boss.** Top causes: spitter projectiles, ram charges, mold webs. The beginner bot ignores telegraphs, so humans will probably do better. This needs human playtesting before more nerfs.
- **The optimizer is below the expert** (17% vs 58%). Its greedy picks over-invest in early AoE. This is a bot heuristic issue, not a game issue, but it also suggests the scaling cards (barrage, heartquake) are strong.
- **Damage share is concentrated** in barrage (15%) and heartquake (13%). Watch them; consider small nerfs once human data exists.
- **Rarely picked abilities:** Sunlance, Brood Mother and Static Skin rarely get picked or evolved. They are candidates for buffs.

## History (raw balance-lab output)

### Run b7 — baseline (84 simulations, pip, 18s wall)

| profile | runs | win% | median survival | median level | kills/min | boss kills (G/D/F) | top death causes | NaN |
|---|---|---|---|---|---|---|---|---|
| stationary | 12 | 0% | 0:31 | 4 | 71 | 0/0/0 | mite 11, twinlet 1 | 0 |
| beginner | 12 | 0% | 2:43 | 13 | 266 | 0/0/0 | projectile 6, mite 3, twinlet 2 | 0 |
| random | 12 | 0% | 0:46 | 5 | 118 | 0/0/0 | mite 11, skitter 1 | 0 |
| kiter | 12 | 0% | 2:45 | 12 | 262 | 0/0/0 | projectile 10, mite 1, skitter 1 | 0 |
| collector | 12 | 0% | 2:49 | 13 | 267 | 0/0/0 | projectile 7, skitter 2, mite 2 | 0 |
| expert | 12 | 0% | 4:16 | 17 | 351 | 0/0/0 | projectile 9, stalker 2, ram 1 | 0 |
| optimizer | 12 | 8% | 4:19 | 17 | 322 | 1/1/1 | projectile 4, ram 2, skitter 2 | 0 |

Damage share (skilled profiles): well 18.0% · scythe 14.6% · recall 9.3% · spit 8.2% · bite 7.7% · spines 6.2% · barrage 5.7% · other 5.0% · beam 3.4% · orbit 2.8% · volatile 2.6% · lash 2.6% · trail 2.6% · static 2.4% · homing 2.0% · pulse 1.9% · slam 1.5% · mimic 1.2% · tarcarpet 0.8% · storm 0.6% · supernova 0.5% · network 0.3% · status 0.1% · thorns 0.0% · fossilnova 0.0%

Ability pick counts: spit 47 · beam 22 · homing 20 · orbit 19 · pulse 18 · volatile 16 · mimic 16 · lash 15 · trail 14 · static 14 · well 14 · spines 12 · storm 1 · barrage 1 · tarcarpet 1 · scythe 1 · fossilnova 1

Evolutions (count, median time): storm 1× @3:18 · scythe 1× @9:06 · barrage 1× @11:45 · tarcarpet 1× @12:42 · fossilnova 1× @13:43

Median level at 1:00 7 · 3:00 13 · 5:00 14 · 9:00 14 · 13:30 14
Peak enemies (median/max): 76/175 · peak projectiles max 64 · procs dropped total 0
Synergies seen: barbedbulk, corrosion, livingorbit, implosion, broodswarm, shatter, network, gravrecall

### Run b8 — softer early game (84 simulations, pip, 27s wall)

| profile | runs | win% | median survival | median level | kills/min | boss kills (G/D/F) | top death causes | NaN |
|---|---|---|---|---|---|---|---|---|
| stationary | 12 | 0% | 1:15 | 8 | 198 | 0/0/0 | mite 8, twin 3, skitter 1 | 0 |
| beginner | 12 | 0% | 3:19 | 15 | 281 | 0/0/0 | projectile 6, mite 3, ram 2 | 0 |
| random | 12 | 0% | 1:21 | 7 | 193 | 0/0/0 | mite 11, skitter 1 | 0 |
| kiter | 12 | 0% | 3:50 | 16 | 315 | 1/0/0 | projectile 7, ram 3, stalker 2 | 0 |
| collector | 12 | 0% | 3:29 | 15 | 317 | 0/0/0 | projectile 7, skitter 2, ram 2 | 0 |
| expert | 12 | 25% | 6:45 | 22 | 400 | 5/3/3 | gardener 2, ram 2, skitter 1 | 0 |
| optimizer | 12 | 8% | 5:55 | 21 | 396 | 5/2/1 | ram 3, projectile 2, shell 2 | 0 |

Damage share (skilled profiles): recall 15.9% · halo 9.4% · barrage 7.6% · chaindet 6.9% · volatile 6.3% · bite 6.2% · spit 5.9% · heartquake 5.9% · other 5.6% · well 3.9% · orbit 3.8% · trail 3.1% · beam 2.9% · spines 2.7% · swarm 2.6% · pulse 2.4% · static 2.1% · homing 1.9% · mimic 1.4% · network 1.0% · lash 0.9% · slam 0.9% · horizon 0.4% · broodmother 0.2% · status 0.1% · supernova 0.0% · thorns 0.0%

Ability pick counts: spit 44 · homing 23 · beam 22 · trail 20 · pulse 19 · volatile 18 · mimic 18 · spines 16 · static 15 · orbit 15 · well 14 · lash 11 · barrage 4 · heartquake 3 · broodmother 2 · chaindet 2 · swarm 1 · halo 1 · horizon 1

Evolutions (count, median time): barrage 4× @11:58 · heartquake 3× @12:54 · broodmother 2× @13:58 · chaindet 2× @9:29 · halo 1× @6:28 · swarm 1× @8:25 · horizon 1× @12:35

Median level at 1:00 7 · 3:00 14 · 5:00 18 · 9:00 18 · 13:30 18
Peak enemies (median/max): 84/297 · peak projectiles max 138 · procs dropped total 87
Synergies seen: livingorbit, gravrecall, napalm, corrosion, broodswarm, implosion, network, barbedbulk, shatter

### Run b9 — b9 softer mid + boss chests (84 simulations, pip, 31s wall)

| profile | runs | win% | median survival | median level | kills/min | boss kills (G/D/F) | top death causes | NaN |
|---|---|---|---|---|---|---|---|---|
| stationary | 12 | 0% | 0:56 | 6 | 174 | 0/0/0 | mite 11, twin 1 | 0 |
| beginner | 12 | 0% | 3:46 | 16 | 297 | 0/0/0 | projectile 5, skitter 3, ram 2 | 0 |
| random | 12 | 0% | 1:38 | 8 | 198 | 0/0/0 | mite 9, skitter 1, twin 1 | 0 |
| kiter | 12 | 0% | 3:48 | 16 | 300 | 0/0/0 | projectile 6, ram 3, skitter 2 | 0 |
| collector | 12 | 0% | 3:48 | 16 | 316 | 0/0/0 | projectile 6, ram 3, skitter 1 | 0 |
| expert | 12 | 42% | 13:37 | 41 | 658 | 6/6/5 | projectile 3, gardener 2, twinlet 1 | 0 |
| optimizer | 12 | 33% | 9:26 | 26 | 394 | 6/4/4 | skitter 2, gardener 1, boss 1 | 0 |

Damage share (skilled profiles): heartquake 11.5% · barrage 9.7% · recall 8.9% · scythe 7.2% · other 6.7% · spit 6.4% · swarm 5.7% · well 4.9% · fossilnova 4.7% · bite 4.7% · spines 4.2% · orbit 3.5% · trail 2.7% · homing 2.5% · status 2.2% · lash 2.0% · sunlance 1.6% · horizon 1.6% · static 1.5% · volatile 1.4% · pulse 1.4% · beam 1.3% · mimic 0.8% · supernova 0.7% · slam 0.6% · tarcarpet 0.5% · broodmother 0.4% · storm 0.3% · network 0.3% · chaindet 0.2% · thorns 0.0%

Ability pick counts: spit 42 · pulse 20 · homing 20 · trail 20 · lash 18 · spines 17 · volatile 17 · mimic 16 · static 15 · well 15 · orbit 13 · beam 10 · barrage 6 · heartquake 6 · scythe 6 · fossilnova 4 · swarm 4 · sunlance 2 · tarcarpet 2 · chaindet 2 · horizon 1 · broodmother 1 · storm 1

Evolutions (count, median time): barrage 6× @10:18 · heartquake 6× @12:32 · scythe 6× @12:42 · fossilnova 4× @13:40 · swarm 4× @9:19 · horizon 1× @11:36 · sunlance 2× @13:50 · tarcarpet 2× @13:33 · broodmother 1× @9:40 · storm 1× @12:32 · chaindet 2× @13:47

Median level at 1:00 7 · 3:00 14 · 5:00 18 · 9:00 18 · 13:30 18
Peak enemies (median/max): 80/228 · peak projectiles max 192 · procs dropped total 494
Synergies seen: livingorbit, gravrecall, corrosion, shatter, implosion, barbedbulk, napalm, broodswarm, network

### Run b10 — b10 fewer spitter shots, smaller stampede (84 simulations, pip, 29s wall)

| profile | runs | win% | median survival | median level | kills/min | boss kills (G/D/F) | top death causes | NaN |
|---|---|---|---|---|---|---|---|---|
| stationary | 12 | 0% | 0:56 | 6 | 174 | 0/0/0 | mite 11, twin 1 | 0 |
| beginner | 12 | 0% | 3:57 | 17 | 289 | 1/0/0 | projectile 2, mold 2, twinlet 2 | 0 |
| random | 12 | 0% | 1:38 | 8 | 198 | 0/0/0 | mite 9, skitter 1, twin 1 | 0 |
| kiter | 12 | 0% | 4:21 | 17 | 310 | 0/0/0 | ram 6, projectile 2, gardener 2 | 0 |
| collector | 12 | 0% | 3:49 | 15 | 312 | 0/0/0 | projectile 8, ram 2, skitter 1 | 0 |
| expert | 12 | 58% | 13:43 | 50 | 900 | 8/8/7 | projectile 2, gardener 1, mite 1 | 0 |
| optimizer | 12 | 17% | 5:29 | 21 | 360 | 4/3/2 | gardener 3, boss 2, projectile 2 | 0 |

Damage share (skilled profiles): barrage 15.2% · heartquake 12.6% · fossilnova 9.9% · recall 8.0% · swarm 7.3% · other 6.0% · scythe 5.8% · bite 5.0% · spit 4.5% · well 3.6% · spines 3.2% · tarcarpet 2.3% · beam 1.9% · status 1.8% · homing 1.5% · lash 1.5% · trail 1.5% · volatile 1.5% · static 1.4% · pulse 1.2% · supernova 1.0% · mimic 0.8% · orbit 0.7% · storm 0.7% · slam 0.5% · broodmother 0.2% · network 0.2% · sunlance 0.1% · thorns 0.0%

Ability pick counts: spit 39 · pulse 23 · lash 21 · homing 19 · volatile 19 · trail 18 · well 17 · spines 15 · orbit 15 · beam 13 · mimic 13 · static 12 · barrage 9 · heartquake 6 · tarcarpet 5 · scythe 4 · swarm 4 · fossilnova 4 · storm 2 · broodmother 2 · sunlance 1

Evolutions (count, median time): tarcarpet 5× @9:26 · barrage 9× @9:18 · heartquake 6× @12:38 · swarm 4× @9:19 · scythe 4× @10:01 · fossilnova 4× @9:32 · storm 2× @13:02 · sunlance 1× @12:47 · broodmother 2× @13:47

Median level at 1:00 7 · 3:00 14 · 5:00 19 · 9:00 19 · 13:30 19
Peak enemies (median/max): 80/172 · peak projectiles max 175 · procs dropped total 900
Synergies seen: livingorbit, gravrecall, corrosion, shatter, barbedbulk, implosion, napalm, broodswarm, network

