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
  if (scene === 'emotions' || scene === 'splash') {
    // close-up portrait camera
    stage.camera.position.set(pos.x, 2.2 * r + 1.5, pos.y + 4.2 * r + 1.5);
    stage.camera.lookAt(pos.x, 0.7 * r, pos.y);
  }
  env.update(dt, t, stage.focus);
  if (draw) stage.render(dt);
}

function resize() { stage.resize(window.innerWidth, window.innerHeight); }
window.addEventListener('resize', resize);
resize();

const w = window as unknown as { __step: (n: number, dt: number) => void; __ready: boolean };
w.__step = (n: number, dt: number) => { for (let i = 0; i < n; i++) frame(dt, i === n - 1); };
// warm-up so springs settle and shaders compile
for (let i = 0; i < 3; i++) frame(1 / 30);
w.__ready = true;
if (!params.has('manual')) {
  let last = performance.now();
  const loop = () => { const now = performance.now(); frame(Math.min(0.05, (now - last) / 1000)); last = now; requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
}
