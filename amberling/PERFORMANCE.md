# PERFORMANCE

> **Honesty note.** Every visual check so far ran in a cloud container. That container renders WebGL with **SwiftShader**, a CPU software rasterizer, so its frame rate says nothing about real GPUs or phones. No GPU fps numbers are claimed anywhere in this repo. Real-device profiling is still open (see ROADMAP).

## Budgets built into the code
| Resource | Desktop cap | Mobile cap | Notes |
|---|---|---|---|
| Enemies | 900 | 450 | SoA pool; spawns stop at the cap |
| Player projectiles | 1400 | 1400 | |
| Hostile shots | 400 | 400 | |
| Pickups | 1600 | 1600 | Above 1150 pickups, XP gems are merged |
| Zones (puddles, webs, wells) | 220 | 220 | |
| Procs per tick | 96 | 96 | Dropped procs are counted in the balance report |
| Damage numbers (DOM) | 80 | 80 | Pooled elements |
| Particles | 600–6000 | by preset | Points-based CPU pool |

## Quality presets (`src/render/stage.ts`)
| Preset | Pixel ratio | Shadows | Bloom | Particles | Flash lights | fps cap |
|---|---|---|---|---|---|---|
| ultra | 2 | 2048 | yes | 6000 | 2 | 240 |
| high | 1.5 | 2048 | yes | 4000 | 2 | 240 |
| medium | 1.25 | 1024 | yes | 2500 | 2 | 120 |
| low | 1 | off | no | 1200 | 0 | 60 |
| battery | 0.75 | off | no, no post | 600 | 0 | 30 |

Auto mode picks medium on touch or small screens and high otherwise. It steps down one preset whenever the measured fps stays under 40 for 4 seconds.

## v0.2 additions (cost not measured on a GPU)
| Feature | Presets | Cost |
|---|---|---|
| Tilt-shift DOF (2 separable passes, 5 taps each) | ultra, high, medium | two full-screen passes |
| MSAA | 4× on medium and above, 2× on low | multisampled half-float render target |
| Leg, strand and tail tubes | all | about 1.4k vertices rebuilt on the CPU each frame, 1 draw call |
| Gibs | all (40 on battery, 160 otherwise) | 2 instanced draws |
| Prop contact occlusion | all | 1 instanced draw, at most 2400 quads |

## Draw calls
- Critters: one instanced mesh per shape, plus one for shadows.
- Projectiles, gems, pickups and zones: one instanced mesh per kind.
- The hero and bosses are a handful of meshes.
- So draw calls do not grow with enemy count.

## Simulation cost (measured headless, CPU only)
The balance lab ran 84 full runs (most end early) in about 29 s of wall time on the cloud container (b10). That is far faster than real time, so simulation is not the bottleneck. Rendering on weak GPUs is the open question.

## Bundle
| File | Size | gzip |
|---|---|---|
| JS | 871 kB | 242 kB |
| CSS | 17.5 kB | — |

Most of the JS is Three.js. Code-splitting the showcase and lazy-loading rare render paths would help first load (KNOWN_ISSUES #3).
