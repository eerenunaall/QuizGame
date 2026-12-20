/**
 * Ability runtime. Each ability kind has a cast routine; continuous kinds (orbit, beam, summon) also tick.
 * All numbers come from data/abilities.ts × player stats. Proc recursion is bounded by depth + per-tick budget.
 */
import { Fx } from '../core/fx.ts';
import { PK, ZK } from './stores.ts';
import { DF, SRC, type OwnedAbility } from './types.ts';
import type { World } from './world.ts';
import type { Boss } from './bosses.ts';

const T = { x: 0, y: 0, i: -1, boss: null as Boss | null };

export function abilityAmount(w: World, a: OwnedAbility) { return Math.max(1, Math.round(a.st.amount + w.stats.amount)); }

export function orbitRadius(w: World, a: OwnedAbility) {
  const living = w.has('livingorbit') ? Math.max(1, w.player.radius / 0.62) * 0.6 + 0.4 : 1;
  return (a.st.range * w.areaMul() + w.player.radius * 0.6) * living;
}

export function updateAbilities(w: World, dt: number) {
  if (!w.player.alive) return;
  for (const a of w.abilities) {
    continuous(w, a, dt);
    a.cd -= dt;
    if (a.cd <= 0) {
      const ok = cast(w, a);
      if (ok) {
        a.casts++;
        w.castCounter++;
        let cd = a.st.cooldown * w.cdMul();
        if (w.stats.echo && w.castCounter % 4 === 0) cd = 0.15; // Echo Cell: this cast repeats almost instantly
        a.cd = Math.max(0.05, cd);
      } else a.cd = 0.15; // nothing to target — try again soon
    }
  }
  // beams fade
  for (let i = w.beams.length - 1; i >= 0; i--) { w.beams[i].life -= dt; if (w.beams[i].life <= 0) w.beams.splice(i, 1); }
}

function continuous(w: World, a: OwnedAbility, dt: number) {
  const p = w.player;
  const st = a.st;
  switch (a.def.kind) {
    case 'orbit': {
      const permanent = a.def.flags?.includes('permanent');
      if (a.rt.active > 0 || permanent) {
        a.rt.active -= dt;
        a.rt.a += st.speed * (1 + w.stats.projSpeed * 0.5) * dt;
        const n = abilityAmount(w, a);
        const R = orbitRadius(w, a);
        const seedR = 0.42 * w.areaMul() * (w.has('livingorbit') ? Math.max(1, p.radius / 0.62) * 0.5 + 0.5 : 1);
        const dmg = st.damage * (w.has('livingorbit') ? 1 + (p.mass - 10) / 80 : 1);
        const E = w.enemies;
        for (let k = 0; k < n; k++) {
          const ang = a.rt.a + (k / n) * Math.PI * 2;
          const sx = p.x + Math.cos(ang) * R, sy = p.y + Math.sin(ang) * R;
          if (w.orbs.length < 256) w.orbs.push(sx, sy, seedR, a.gidx);
          w.grid.query(sx, sy, seedR + 1, (j) => {
            if (E.hp[j] <= 0 || E.cdA[j] > 0) return;
            const rr = seedR + E.radius[j];
            if ((E.x[j] - sx) ** 2 + (E.y[j] - sy) ** 2 < rr * rr) {
              E.cdA[j] = 0.35;
              w.damageEnemy(j, dmg, a.gidx, p.x, p.y, st.knockback, 0, DF.Crit);
            }
          });
          for (const b of w.bosses) if (b.alive && b.cdOrbit <= 0 && b.hitCircle(w, sx, sy, seedR, dmg, a.gidx, true)) b.cdOrbit = 0.35;
        }
      }
      break;
    }
    case 'beam': {
      if (a.rt.active > 0) {
        a.rt.active -= dt;
        a.rt.t -= dt;
        // sweep toward the nearest prey
        if (w.nearestTarget(p.x, p.y, st.range * w.areaMul(), T)) {
          const want = Math.atan2(T.y - p.y, T.x - p.x);
          let d = want - a.rt.a;
          while (d > Math.PI) d -= Math.PI * 2;
          while (d < -Math.PI) d += Math.PI * 2;
          a.rt.a += Math.sign(d) * Math.min(Math.abs(d), st.speed * dt);
        } else a.rt.a += st.speed * 0.5 * dt;
        const n = abilityAmount(w, a);
        const len = st.range * w.areaMul();
        const width = 0.35 * st.area * w.areaMul();
        const burn = a.def.flags?.includes('burn') ? DF.Burn : 0;
        for (let k = 0; k < n; k++) {
          const ang = a.rt.a + (n > 1 ? (k / n) * Math.PI * 2 : 0);
          const ex = p.x + Math.cos(ang) * len, ey = p.y + Math.sin(ang) * len;
          if (a.rt.t <= 0) w.damageSegment(p.x, p.y, ex, ey, width, st.damage, a.gidx, 0, st.knockback, DF.Crit | burn);
          const vis = w.beams.find((b) => b.abil === a.gidx * 8 + k);
          if (vis) { vis.x = p.x; vis.y = p.y; vis.ang = ang; vis.len = len; vis.width = width; vis.life = 0.12; }
          else w.beams.push({ x: p.x, y: p.y, ang, len, width, life: 0.12, color: a.def.color, abil: a.gidx * 8 + k });
        }
        if (a.rt.t <= 0) a.rt.t = st.tick;
      }
      break;
    }
    case 'summon': {
      // buds hover around the player and spit at prey
      const permanent = a.def.flags?.includes('permanent');
      const volley = a.def.flags?.includes('volley') ? 3 : 1;
      for (let i = w.buds.length - 1; i >= 0; i--) {
        const b = w.buds[i];
        b.px = b.x; b.py = b.y;
        if (!permanent) b.life -= dt;
        if (b.life <= 0) { w.buds.splice(i, 1); continue; }
        b.ang += dt * 1.2;
        const tx = p.x + Math.cos(b.ang) * (1.6 + p.radius), ty = p.y + Math.sin(b.ang) * (1.6 + p.radius);
        b.x += (tx - b.x) * Math.min(1, dt * 6); b.y += (ty - b.y) * Math.min(1, dt * 6);
        b.cd -= dt;
        if (b.cd <= 0 && w.nearestTarget(b.x, b.y, st.range, T)) {
          b.cd = 0.85;
          for (let v = 0; v < volley; v++) {
            const ang = Math.atan2(T.y - b.y, T.x - b.x) + (v - (volley - 1) / 2) * 0.18;
            const s = w.proj.add(PK.Bud, b.x, b.y, Math.cos(ang) * st.speed * w.speedMul(), Math.sin(ang) * st.speed * w.speedMul(), 0.9, st.damage, 0.15);
            if (s >= 0) { w.proj.abil[s] = a.gidx; w.proj.knock[s] = 0.3; }
          }
        }
      }
      break;
    }
  }
}

function cast(w: World, a: OwnedAbility): boolean {
  const p = w.player;
  const st = a.st;
  const flags = a.def.flags ?? [];
  switch (a.def.kind) {
    case 'projectile': {
      if (!w.nearestTarget(p.x, p.y, st.range, T)) return false;
      const n = abilityAmount(w, a);
      const base = Math.atan2(T.y - p.y, T.x - p.x);
      const sp = st.speed * w.speedMul();
      const corrosion = w.has('corrosion') ? 2 : 0;
      for (let k = 0; k < n; k++) {
        const ang = base + (k - (n - 1) / 2) * 0.13;
        const ox = p.x + Math.cos(ang) * p.radius * 0.8, oy = p.y + Math.sin(ang) * p.radius * 0.8;
        const i = w.proj.add(PK.Spit, ox, oy, Math.cos(ang) * sp, Math.sin(ang) * sp, st.duration * w.durMul(), st.damage, 0.22 * Math.sqrt(st.area * w.areaMul()));
        if (i < 0) break;
        w.proj.abil[i] = a.gidx; w.proj.pierce[i] = st.pierce; w.proj.bounce[i] = st.bounce; w.proj.knock[i] = st.knockback; w.proj.flags[i] = corrosion;
      }
      w.fx.push(Fx.Shoot, p.x, p.y, n, base, 0, a.def.id);
      return true;
    }
    case 'lash': {
      const spin = flags.includes('spin');
      const reach = st.range * st.area * w.areaMul() + p.radius;
      const width = 0.75 * st.area * w.areaMul();
      const dmgFlags = DF.Crit | (flags.includes('slow') ? DF.Slow : 0) | (flags.includes('drain') ? DF.Drain : 0);
      if (spin) {
        w.explode(p.x, p.y, reach, st.damage, a.gidx, 0, st.knockback, dmgFlags);
        w.fx.push(Fx.Lash, p.x, p.y, reach, p.facing, 1, a.def.id);
        return true;
      }
      const n = Math.min(4, abilityAmount(w, a));
      // aim at nearest prey if any, else where you're heading
      const aim = w.nearestTarget(p.x, p.y, reach + 3, T) ? Math.atan2(T.y - p.y, T.x - p.x) : p.facing;
      for (let k = 0; k < n; k++) {
        const ang = aim + (k % 2 ? Math.PI : 0) + Math.floor(k / 2) * (Math.PI / 2);
        const delay = k * 0.09;
        const fire = () => {
          const ex = w.player.x + Math.cos(ang) * reach, ey = w.player.y + Math.sin(ang) * reach;
          w.damageSegment(w.player.x, w.player.y, ex, ey, width, st.damage, a.gidx, 0, st.knockback, dmgFlags);
          w.fx.push(Fx.Lash, w.player.x, w.player.y, reach, ang, 0, a.def.id);
        };
        if (delay === 0) fire(); else w.later(delay, fire);
      }
      return true;
    }
    case 'orbit': {
      if (flags.includes('permanent')) return true;
      a.rt.active = st.duration * w.durMul();
      return true;
    }
    case 'beam': {
      if (!w.nearestTarget(p.x, p.y, st.range * w.areaMul(), T)) return false;
      a.rt.active = st.duration * w.durMul();
      a.rt.a = Math.atan2(T.y - p.y, T.x - p.x) - 0.5;
      a.rt.t = 0;
      w.fx.push(Fx.Beam, p.x, p.y, 0, a.rt.a, 0, a.def.id);
      return true;
    }
    case 'trail': {
      if (Math.hypot(p.vx, p.vy) < 0.6) return false;
      const r = (0.75 + p.radius * 0.5) * st.area * w.areaMul();
      const z = w.zones.add(ZK.Trail, p.x - p.vx * 0.05, p.y - p.vy * 0.05, r, st.duration * w.durMul(), st.damage, st.tick, 0);
      if (z < 0) return false;
      w.zones.abil[z] = a.gidx;
      w.zones.flags[z] = (flags.includes('root') ? 2 : 0) | (w.has('napalm') ? 4 : 0);
      return true;
    }
    case 'homing': {
      if (!w.nearestTarget(p.x, p.y, st.range, T)) return false;
      const n = abilityAmount(w, a);
      const sp = st.speed * w.speedMul();
      for (let k = 0; k < n; k++) {
        const ang = p.facing + Math.PI + (k - (n - 1) / 2) * 0.5 + w.rng.range(-0.2, 0.2);
        const i = w.proj.add(PK.Homing, p.x, p.y, Math.cos(ang) * sp * 0.6, Math.sin(ang) * sp * 0.6, st.duration * w.durMul(), st.damage, 0.2);
        if (i < 0) break;
        w.proj.abil[i] = a.gidx; w.proj.pierce[i] = st.pierce; w.proj.speed[i] = sp; w.proj.knock[i] = st.knockback;
      }
      w.fx.push(Fx.Shoot, p.x, p.y, n, 0, 1, a.def.id);
      return true;
    }
    case 'spines': {
      const n = abilityAmount(w, a) + Math.max(0, Math.round(w.stats.amount)) * 2;
      const sp = st.speed * w.speedMul();
      const rot = w.rng.angle();
      for (let k = 0; k < n; k++) {
        const ang = rot + (k / n) * Math.PI * 2;
        const i = w.proj.add(PK.Spine, p.x + Math.cos(ang) * p.radius, p.y + Math.sin(ang) * p.radius, Math.cos(ang) * sp, Math.sin(ang) * sp, st.duration * w.durMul(), st.damage, 0.16 * Math.sqrt(w.areaMul()));
        if (i < 0) break;
        w.proj.abil[i] = a.gidx; w.proj.pierce[i] = st.pierce; w.proj.knock[i] = st.knockback;
      }
      w.fx.push(Fx.Shoot, p.x, p.y, n, rot, 2, a.def.id);
      return true;
    }
    case 'chain': {
      const range = st.range * w.areaMul();
      const origins: { x: number; y: number }[] = [{ x: p.x, y: p.y }];
      if (flags.includes('rods')) for (let f = 0; f < w.frags.count; f++) if (w.frags.state[f] === 0) origins.push({ x: w.frags.x[f], y: w.frags.y[f] });
      let any = false;
      for (const o of origins) {
        let cx = o.x, cy = o.y;
        w.stamp++;
        const st0 = w.stamp;
        const hops = abilityAmount(w, a);
        for (let k = 0; k < hops; k++) {
          if (!w.nearestTarget(cx, cy, k === 0 ? range : range * 0.75, T, st0)) break;
          any = true;
          if (T.i >= 0) {
            w.enemies.stamp[T.i] = st0;
            w.damageEnemy(T.i, st.damage, a.gidx, cx, cy, st.knockback, 0, DF.Crit);
            if (w.enemies.hp[T.i] > 0) w.enemies.shockT[T.i] = Math.max(w.enemies.shockT[T.i], 1.2);
            w.enemies.stamp[T.i] = st0; // keep excluded even after damage bookkeeping
          } else if (T.boss) T.boss.hitCircle(w, T.x, T.y, 0.5, st.damage, a.gidx, true);
          w.fx.push(Fx.Chain, cx, cy, T.x, T.y, k, a.def.id);
          cx = T.x; cy = T.y;
          if (T.boss) break;
        }
      }
      return any;
    }
    case 'well': {
      const n = abilityAmount(w, a);
      let any = false;
      for (let k = 0; k < n; k++) {
        // find a crowd: sample a few prey near the player, pick the one with most neighbours
        let bx = 0, by = 0, best = -1;
        const E = w.enemies;
        for (let s = 0; s < 6 && E.count > 0; s++) {
          const j = Math.floor(w.rng.next() * E.count);
          if (E.hp[j] <= 0) continue;
          const d = Math.hypot(E.x[j] - p.x, E.y[j] - p.y);
          if (d > 11) continue;
          let c = 0;
          w.grid.query(E.x[j], E.y[j], 2.5, () => { c++; });
          if (c > best) { best = c; bx = E.x[j]; by = E.y[j]; }
        }
        if (best < 0) { if (!w.nearestTarget(p.x, p.y, 10, T)) continue; bx = T.x; by = T.y; }
        const r = st.range * w.areaMul() * st.area;
        const z = w.zones.add(ZK.Well, bx, by, r, st.duration * w.durMul(), st.damage, st.tick, 0);
        if (z < 0) continue;
        w.zones.abil[z] = a.gidx;
        w.zones.flags[z] = (flags.includes('feed') ? 1 : 0) | (flags.includes('burst') || w.has('implosion') ? 2 : 0);
        any = true;
      }
      return any;
    }
    case 'summon': {
      const n = abilityAmount(w, a);
      const permanent = flags.includes('permanent');
      if (permanent && w.buds.length >= n) return true;
      if (!permanent) w.buds.length = 0;
      for (let k = w.buds.length; k < n; k++) w.buds.push({ x: p.x, y: p.y, px: p.x, py: p.y, life: st.duration * w.durMul(), cd: 0.3 + k * 0.15, ang: (k / n) * Math.PI * 2 });
      w.fx.push(Fx.Split, p.x, p.y, n, 0);
      return true;
    }
    case 'pulse': {
      const massScale = flags.includes('massScale') ? 0.6 + p.radius * 0.7 : 1;
      const r = (st.range * w.areaMul() + p.radius * 0.5) * massScale;
      const fl = DF.Crit | (flags.includes('stun') ? DF.Stun : 0) | (w.has('shatter') ? DF.Shatter : 0);
      const hits = w.explode(p.x, p.y, r, st.damage * massScale, a.gidx, 0, st.knockback, fl);
      w.fx.push(Fx.Pulse, p.x, p.y, r, 0, hits);
      if (flags.includes('double')) w.later(0.28, () => {
        const r2 = r * 1.25;
        w.explode(w.player.x, w.player.y, r2, st.damage * massScale * 0.7, a.gidx, 0, st.knockback, fl);
        w.fx.push(Fx.Pulse, w.player.x, w.player.y, r2, 0, 0);
      });
      return true;
    }
    case 'volatile': {
      const n = abilityAmount(w, a);
      for (let k = 0; k < n; k++) {
        let bx: number, by: number;
        if (w.nearestTarget(p.x, p.y, 6, T) && k === 0) { bx = T.x; by = T.y; }
        else { const ang = w.rng.angle(), d = w.rng.range(1.5, 4); bx = p.x + Math.cos(ang) * d; by = p.y + Math.sin(ang) * d; }
        const z = w.zones.add(ZK.Bomb, bx, by, st.range * w.areaMul() * st.area, st.duration, st.damage, 0, 0);
        if (z < 0) break;
        w.zones.abil[z] = a.gidx;
        w.zones.flags[z] = flags.includes('cluster') ? 1 : 0;
      }
      return true;
    }
  }
  return false;
}

/** Supernova Core: every level-up detonates around the player. */
export function castLevelBlast(w: World) {
  const p = w.player;
  const r = 6 + p.radius * 2;
  w.explode(p.x, p.y, r, 40 + p.level * 6, SRC.Supernova, 1, 4, DF.Crit);
  w.fx.push(Fx.Explosion, p.x, p.y, r, 4);
}
