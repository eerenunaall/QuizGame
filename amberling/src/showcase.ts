/**
 * Visual QA harness: deterministic, scripted scenes rendered frame-by-frame so screenshots and GIFs are reproducible.
 * URL: showcase.html?scene=walk|idle|emotions&biome=mossgrave&skin=amber&acc=sprout&q=high
 */
import * as THREE from 'three';
import { Stage, QUALITY, type QualityName } from './render/stage.ts';
import { Environment } from './render/environment.ts';
import { Amberling, type Emotion } from './render/amber.ts';
import { BIOME_BY_ID } from './data/biomes.ts';
import { SKIN_BY_ID } from './data/characters.ts';
import { WorldLayout } from './sim/worldgen.ts';
import { CreatureRenderer } from './render/creatures.ts';
import { GelField } from './render/gelfield.ts';
import { ENEMIES } from './data/enemies.ts';
import { SdfHero, ANTIBODY_GOLD, ANTIBODY_ICE } from './render/sdfhero.ts';

const params = new URLSearchParams(location.search);
const scene = params.get('scene') ?? 'walk';
const biome = BIOME_BY_ID[params.get('biome') ?? 'mossgrave'] ?? BIOME_BY_ID.mossgrave;
const q = QUALITY[(params.get('q') as QualityName) ?? 'high'] ?? QUALITY.high;
const canvas = document.getElementById('c') as HTMLCanvasElement;
const stage = new Stage(canvas, q, { preserveDrawingBuffer: true });
const layout = new WorldLayout(7, biome);
const env = new Environment(stage.renderer, stage.scene, biome, layout, { shadows: q.shadows, shadowSize: q.shadowSize, propRadius: q.propRadius, motes: q.motes, lanternLights: q.lanternLights, variants: q.variants });
const amber = new Amberling();
amber.setSkin(SKIN_BY_ID[params.get('skin') ?? 'amber'] ?? SKIN_BY_ID.amber, params.get('acc') ?? 'sprout');
stage.scene.add(amber.root);
const gel = new GelField(env.gel);
(window as unknown as { __gelObj: GelField; __stage: Stage }).__gelObj = gel;
(window as unknown as { __stage: Stage }).__stage = stage;
amber.onFootPlant = (x, z, size, impact) => gel.splat(x, z, size * 1.9, 0.4 + Math.min(0.4, impact * 0.25), 0);
const lastTrail = new THREE.Vector2(NaN, NaN);
amber.onDrip = (x, _y, z, size) => gel.splat(x, z, size * 3, 0.5, 0);
const dbgScene = new THREE.Scene(); const dbgCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const dbgMat = new THREE.MeshBasicMaterial({ color: 0xffffff }); dbgScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), dbgMat));
let zoo: CreatureRenderer | null = null;
if (scene === 'zoo') {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!; const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  zoo = new CreatureRenderer(16, new THREE.CanvasTexture(c));
  stage.scene.add(zoo.group);
  amber.root.visible = false;
}

if (params.get('legless') === '1') amber.setLegless(true);
if (params.get('hero') === 'sdf') amber.setSdf(true);
let sdf: SdfHero | null = null;
let sdfYaw = 0;
if (scene === 'sdf') {
  sdf = new SdfHero(params.get('pal') === 'gold' ? ANTIBODY_GOLD : ANTIBODY_ICE);
  amber.onFootPlant = null; amber.onDrip = null;
  stage.scene.add(sdf.root);
  amber.root.visible = false;
}

let t = 0;
const pos = new THREE.Vector2(0, 0);
const vel = new THREE.Vector2();
const danger = new THREE.Vector2();
let r = Number(params.get('r') ?? 0.75);
const camPos = new THREE.Vector3();

function script(dt: number) {
  let tv = new THREE.Vector2();
  if (scene === 'walk') {
    // figure: accelerate right, hard stop, reverse, diagonal sprint, sharp turn, hit, gulp
    if (t < 0.9) tv.set(1, 0);
    else if (t < 1.4) tv.set(0, 0);
    else if (t < 2.4) tv.set(-1, 0.3);
    else if (t < 3.2) tv.set(0.2, -1);
    else if (t < 3.9) tv.set(0.9, 0.6);
    else tv.set(0, 0);
    if (Math.abs(t - 2.0) < dt / 2) amber.hit(pos.x + 2, pos.y, 1);
    if (Math.abs(t - 4.2) < dt / 2) amber.gulp(pos.x - 1, pos.y + 1, true);
  } else if (scene === 'stroll') {
    // a lazy figure-eight, a full stop (idle weight-shifts), then a sprint and a hard turn
    if (t < 3.2) tv.set(Math.cos(t * 1.1), Math.sin(t * 2.2) * 0.8);
    else if (t < 5.2) tv.set(0, 0);
    else if (t < 6.2) tv.set(1, 0.2);
    else if (t < 6.9) tv.set(-0.6, 1);
    else tv.set(0, 0);
    if (Math.abs(t - 7.4) < dt / 2) amber.gulp(pos.x + 1, pos.y + 1, true);
  } else if (scene === 'emotions') {
    const seq: Emotion[] = ['idle', 'happy', 'fear', 'angry', 'surprise', 'satisfied', 'hungry', 'hurt'];
    const i = Math.floor(t / 0.7) % seq.length;
    if (Math.abs((t % 0.7)) < dt / 2) amber.setEmotion(seq[i], 0.69);
  } else if (scene === 'grow') {
    r = 0.6 + Math.min(1.4, t * 0.35);
    tv.set(Math.cos(t * 1.3), Math.sin(t * 1.3) * 0.6);
    if (Math.abs((t % 0.6)) < dt / 2) amber.gulp(pos.x + Math.cos(t * 5), pos.y + Math.sin(t * 5), t % 1.8 < 0.3);
  } else if (scene === 'slime') {
    tv.set(Math.cos(t * 0.9), Math.sin(t * 1.4) * 0.7);
  } else if (scene === 'hero') {
    // portrait: small steps, then sword strikes in different directions, a hit (shield brace), a flick volley
    if (t < 0.6) tv.set(0.3, 1); else if (t > 4.6 && t < 5.2) tv.set(-1, 0.2); else tv.set(0, 0);
    const beats = [1.0, 1.7, 2.5, 3.5, 5.6, 6.3];
    const angs = [Math.PI / 2, 0.4, Math.PI - 0.4, Math.PI / 2, 0.9, Math.PI / 2];
    beats.forEach((b, i) => { if (Math.abs(t - b) < dt / 2) amber.attack(angs[i], 1); });
    for (const f of [3.95, 4.1, 4.25]) if (Math.abs(t - f) < dt / 2) amber.attack(Math.PI / 2, 0.45);
    if (Math.abs(t - 3.0) < dt / 2) amber.hit(pos.x + 1.5, pos.y + 2, 0.8);
    if (Math.abs(t - 0.2) < dt / 2) amber.setEmotion('angry', 9);
  } else if (scene === 'sdf' && params.get('pill')) {
    // medicine demo: two capsules are swallowed and dissolve, then the build pumps the arms
    tv.set(0, 0);
    if (Math.abs(t - 0.3) < dt / 2) sdf?.swallow(0x3a7ad8, 0xf4f4ee);
    if (Math.abs(t - 0.9) < dt / 2) sdf?.swallow(0xf0c030, 0x9a9aa8);
    if (Math.abs(t - 3.2) < dt / 2 && sdf) sdf.muscleTarget = 1;
  } else if (scene === 'sdf') {
    if (t > 2.6 && t < 3.6) tv.set(1, 0.2); else tv.set(0, 0);
    for (const [b, sd] of [[0.8, 1], [1.5, -1], [2.2, 1]] as const) if (Math.abs(t - b) < dt / 2) sdf?.attack(sd);
    if (Math.abs(t - 1.9) < dt / 2) sdf?.hit();
  } else if (scene === 'splash') {
    if (Math.abs((t % 1.2) - 0.2) < dt / 2) amber.hit(pos.x + Math.cos(t * 3) * 2, pos.y + Math.sin(t * 3) * 2, 1.2);
    if (Math.abs((t % 2.4) - 1.0) < dt / 2) amber.split();
    if (Math.abs((t % 2.4) - 2.0) < dt / 2) amber.recombine(1);
  }
  const speed = scene === 'stroll' ? (t < 3.2 ? 2.6 : 6) : 6;
  const desired = tv.lengthSq() > 0 ? tv.normalize().multiplyScalar(speed) : tv;
  vel.lerp(desired, 1 - Math.exp(-dt * 18));
  pos.addScaledVector(vel, dt);
}

function frame(dt: number, draw = true) {
  t += dt;
  script(dt);
  danger.set(2.5, 1.5);
  amber.update(dt, { x: pos.x, z: pos.y, vx: vel.x, vz: vel.y, radius: r, speedNorm: vel.length() / 6, dangerDir: scene === 'emotions' ? null : danger, dangerDist: 5, hp01: 1 });
  stage.updateCamera(dt, pos.x, pos.y, vel.x, vel.y, r * (scene === 'emotions' ? 0.2 : 1), t <= dt);
  const camK = Number(params.get('cam') ?? 1);
  if (camK !== 1) stage.camera.position.lerp(new THREE.Vector3(stage.focus.x, 0.5, stage.focus.z), 1 - camK);
  if (scene === 'stroll') {
    // low three-quarter hero camera that trails the creature
    const tx = pos.x, tz = pos.y;
    camPos.lerp(new THREE.Vector3(tx + 2.4, 2.6 * r + 1.4, tz + 4.6), t <= dt ? 1 : 1 - Math.exp(-dt * 3));
    stage.camera.position.copy(camPos);
    stage.camera.lookAt(tx, 0.55 * r, tz);
  }
  if (scene === 'hero') {
    const k = Number(params.get('zoom') ?? 1);
    stage.camera.position.set(pos.x + 0.9 * k, (1.5 * r + 1.0) * k, pos.y + (3.4 * r + 1.6) * k);
    stage.camera.lookAt(pos.x, 0.65 * r, pos.y);
  }
  if (scene === 'emotions' || scene === 'splash') {
    // close-up portrait camera
    stage.camera.position.set(pos.x, 2.2 * r + 1.5, pos.y + 4.2 * r + 1.5);
    stage.camera.lookAt(pos.x, 0.7 * r, pos.y);
  }
  if (sdf) {
    if (vel.length() > 0.5) sdfYaw += (Math.atan2(vel.x, vel.y) - sdfYaw) * Math.min(1, dt * 8);
    else sdfYaw *= 1 - Math.min(1, dt * 3);
    sdf.update(dt, pos.x, pos.y, sdfYaw, vel.x, vel.y);
    sdf.setKeyFromCamera(stage.camera, new THREE.Color(biome.ambient).multiplyScalar(0.9), new THREE.Color(biome.hemiGround).multiplyScalar(0.8));
    const k = Number(params.get('zoom') ?? 1);
    stage.camera.position.set(pos.x + 0.6 * k, 2.2 * k, pos.y + 4.4 * k);
    stage.camera.lookAt(pos.x, 1.05, pos.y);
  }
  if (zoo) {
    const items = ENEMIES.map((_, i) => ({ ty: i, x: ((i % 7) - 3) * 1.9, z: i < 7 ? -1.4 : 1.1, yaw: Math.sin(t * 0.8 + i) * 0.35 }));
    zoo.lineup(items, t);
    stage.camera.position.set(0, 4.2, 9.5);
    stage.camera.lookAt(0, 0.4, 0);
  }
  env.update(dt, t, stage.focus);
  if (scene === 'slime') { // microbe slime test blobs around the path
    if (Math.abs((t % 0.5)) < dt / 2) gel.splat(pos.x + Math.cos(t * 3) * 2.5, pos.y + Math.sin(t * 3) * 2.5, 0.7, 0.8, 1);
  }
  // the body drags a thin film between its footprints: alone it stays below the gel threshold, but it bridges
  // the prints into one continuous, merged slime trail
  if (Number.isNaN(lastTrail.x)) lastTrail.copy(pos);
  if (!sdf && lastTrail.distanceTo(pos) > 0.12) { gel.smear(lastTrail.x, lastTrail.y, pos.x, pos.y, r * 0.42, 0.15, 0); lastTrail.copy(pos); }
  gel.update(stage.renderer, dt, stage.focus.x, stage.focus.z);
  if (draw) stage.render(dt);
  if (draw && params.get('debug') === 'gel') {
    const r = stage.renderer;
    dbgMat.map = env.gel.uGelTex.value; dbgMat.needsUpdate = true;
    r.autoClear = false; r.setViewport(0, 0, 300, 300); r.render(dbgScene, dbgCam); r.setViewport(0, 0, window.innerWidth, window.innerHeight); r.autoClear = true;
  }
}

function resize() { stage.resize(window.innerWidth, window.innerHeight); }
window.addEventListener('resize', resize);
resize();

const w = window as unknown as { __step: (n: number, dt: number) => void; __ready: boolean };
w.__step = (n: number, dt: number) => { for (let i = 0; i < n; i++) frame(dt, i === n - 1); };
// warm-up so springs settle and shaders compile
for (let i = 0; i < 3; i++) frame(1 / 30);
(window as unknown as { __gel: () => unknown }).__gel = () => ({ gel: gel.stats(stage.renderer), hero: [pos.x, pos.y], focus: [stage.focus.x, stage.focus.z] });
w.__ready = true;
if (!params.has('manual')) {
  let last = performance.now();
  const loop = () => { const now = performance.now(); frame(Math.min(0.05, (now - last) / 1000)); last = now; requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
}
