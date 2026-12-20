# KNOWN ISSUES

| # | Area | Issue | Status |
|---|---|---|---|
| 1 | Balance | Beginner-style play dies before the first boss (bot median 3:57 vs the 4:30 boss). Spitter shots and ram charges cause most deaths. | Waiting for human playtests before further nerfs. See BALANCE.md |
| 2 | Performance | Never profiled on a real GPU or phone. All captures are SwiftShader (CPU). | Open; needs real devices |
| 3 | Bundle | A single 871 kB JS chunk (gzip 242 kB), mostly Three.js | Could code-split the showcase and lazy-load boss views |
| 4 | PWA | The manifest exists, but there is no service worker, so no offline play | Open |
| 5 | Balance | Barrage and Heartquake dominate the damage share in skilled runs; Sunlance and Brood Mother are rarely evolved | Watch; tune after human data |
| 6 | Input | No key-rebinding screen; the gamepad uses the standard mapping only | Open (needed for Steam) |
| 7 | Accessibility | No colour-blind palette or reduced-motion preset beyond the screen-shake slider | Open |
| 8 | Audio | The procedural mix has only been reviewed in headless runs, never on real speakers | Open |
| 9 | Visual | On low and battery presets, transmission (true refraction) is off, so the hero looks less glassy | By design (cost) |
| 10 | Tooling | `scripts/capture.mjs` frames render slowly under SwiftShader | Expected in the cloud |
