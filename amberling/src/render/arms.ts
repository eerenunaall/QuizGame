import * as THREE from 'three';

/**
 * Two gooey arms grown out of the body: the off hand carries a glowing antibody shield, the main hand a crystal
 * sword. Everything here lives in the body's yawed, radius-normalised frame (1 unit = body radius), so it scales and
 * turns with the hero for free.
 *
 * - Arms are one dynamic tube buffer (quadratic bezier shoulder → elbow droop → hand) rebuilt per frame, no allocs.
 * - Hands ride critically-damped-ish springs toward their pose targets: goo overshoots a little and settles.
 * - The sword swing is a three-beat motion (anticipation → strike → follow-through) along an arc that is rotated
 *   toward the attack direction, with an additive ribbon trail sampled from the blade.
 * - The shield braces (snaps to the front, flashes) when the body is hit.
 */

const RINGS = 12;
const RAD = 8;
const ARMS = 2;
const TRAIL = 10;

class VSpring {
  x = new THREE.Vector3(); v = new THREE.Vector3();
  k: number; c: number;
  constructor(k: number, c: number) { this.k = k; this.c = c; }
  step(target: THREE.Vector3, dt: number) {
    const ax = -this.k * (this.x.x - target.x) - this.c * this.v.x;
    const ay = -this.k * (this.x.y - target.y) - this.c * this.v.y;
    const az = -this.k * (this.x.z - target.z) - this.c * this.v.z;
    this.v.x += ax * dt; this.v.y += ay * dt; this.v.z += az * dt;
    this.x.addScaledVector(this.v, dt);
  }
}

const easeOut = (t: number) => 1 - (1 - t) * (1 - t) * (1 - t);
const easeIn = (t: number) => t * t * t;
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function heaterShield(w: number, h: number): THREE.Vector2[] {
  // classic heater outline: flat-ish top with rounded shoulders, sides curving into a point
  const pts: THREE.Vector2[] = [];
  const top = h * 0.5, n = 14;
  for (let i = 0; i <= n; i++) { // right edge, top → bottom point
    const t = i / n;
    const x = w * 0.5 * Math.cos(Math.pow(t, 1.6) * Math.PI * 0.5) * (1 - 0.05 * Math.sin(t * Math.PI));
    const y = top - t * h;
    pts.push(new THREE.Vector2(x, y));
  }
  for (let i = n - 1; i >= 1; i--) pts.push(new THREE.Vector2(-pts[i].x, pts[i].y));
  for (let i = 0; i <= 6; i++) { // slightly arched top edge back to start
    const t = i / 6;
    const x = -w * 0.5 + t * w;
    pts.push(new THREE.Vector2(x * 0.98, top + Math.sin(t * Math.PI) * h * 0.04));
  }
  return pts;
}

export class HeroArms {
  readonly group = new THREE.Group();
  readonly trail: THREE.Mesh;
  private mesh: THREE.Mesh;
  private pos: Float32Array; private nor: Float32Array;
  private geo: THREE.BufferGeometry;
  private hands: THREE.Mesh[] = [];
  private hand = [new VSpring(320, 26), new VSpring(260, 20)]; // 0 = sword hand, 1 = shield hand
  private shield = new THREE.Group();
  private shieldGlow: THREE.MeshStandardMaterial;
  private shieldFace: THREE.MeshPhysicalMaterial;
  readonly sword = new THREE.Group();
  private bladeMat: THREE.MeshPhysicalMaterial;
  private swingT = 1; // 0..1 progress, 1 = idle
  private swingDur = 0.42;
  private swingAmp = 1;
  private swingYaw = 0;
  private swingSide = 1;
  private braceT = 0;
  private time = 0;
  private bladeDir = new THREE.Vector3(0, 1, 0);
  private trailPos: Float32Array; private trailAlpha: Float32Array;
  private trailGeo: THREE.BufferGeometry;
  private trailHist: THREE.Vector3[] = [];
  private tmp = new THREE.Vector3(); private tmp2 = new THREE.Vector3(); private tmp3 = new THREE.Vector3();
  private q = new THREE.Quaternion();
  private vSword = new THREE.Vector3(); private vShield = new THREE.Vector3();
  private vs = Array.from({ length: 7 }, () => new THREE.Vector3());
  private up = new THREE.Vector3(0, 1, 0);
  /** shoulder anchor on the deformed body surface for side −1 / +1 (local units) */
  shoulder: (side: number, out: THREE.Vector3) => THREE.Vector3 = (s, o) => o.set(s * 0.9, 0.05, 0.25);

  constructor(armMat: THREE.Material) {
    // ---- arm tubes ----
    const verts = ARMS * RINGS * RAD;
    this.pos = new Float32Array(verts * 3);
    this.nor = new Float32Array(verts * 3);
    const aU = new Float32Array(verts);
    const idx: number[] = [];
    for (let a = 0; a < ARMS; a++) {
      for (let r = 0; r < RINGS; r++) for (let k = 0; k < RAD; k++) aU[(a * RINGS + r) * RAD + k] = (r / (RINGS - 1)) * 0.45;
      for (let r = 0; r < RINGS - 1; r++) for (let k = 0; k < RAD; k++) {
        const i0 = (a * RINGS + r) * RAD, i1 = i0 + RAD;
        const k1 = (k + 1) % RAD;
        idx.push(i0 + k, i0 + k1, i1 + k, i0 + k1, i1 + k1, i1 + k);
      }
    }
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aU', new THREE.BufferAttribute(aU, 1));
    this.geo.setIndex(idx);
    this.mesh = new THREE.Mesh(this.geo, armMat);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.group.add(this.mesh);
    for (let i = 0; i < 2; i++) {
      const h = new THREE.Mesh(new THREE.SphereGeometry(0.17, 14, 10), armMat);
      h.castShadow = true;
      // fists need the aU attribute too (the shared material reads it)
      const n = h.geometry.attributes.position.count;
      h.geometry.setAttribute('aU', new THREE.BufferAttribute(new Float32Array(n).fill(0.4), 1));
      this.hands.push(h);
      this.group.add(h);
    }

    // ---- antibody shield ----
    const outline = heaterShield(0.95, 1.2);
    const shape = new THREE.Shape(outline);
    const faceGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.03, bevelSegments: 3, curveSegments: 4 });
    faceGeo.translate(0, 0, -0.025);
    this.shieldFace = new THREE.MeshPhysicalMaterial({
      color: 0xffe8c8, roughness: 0.06, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03, transparent: true, opacity: 0.42,
      emissive: 0xff9a30, emissiveIntensity: 0.18, side: THREE.DoubleSide, depthWrite: false, iridescence: 0.5,
    });
    const face = new THREE.Mesh(faceGeo, this.shieldFace);
    face.renderOrder = 2;
    this.shieldGlow = new THREE.MeshStandardMaterial({ color: 0xffd070, emissive: 0xffb040, emissiveIntensity: 2.2, roughness: 0.3, metalness: 0.4 });
    const rimCurve = new THREE.CatmullRomCurve3(outline.map((p) => new THREE.Vector3(p.x, p.y, 0)), true, 'centripetal');
    const rim = new THREE.Mesh(new THREE.TubeGeometry(rimCurve, 90, 0.04, 6, true), this.shieldGlow);
    // the antibody: a Y with knobbed arms (heavy chains), drawn as glowing capsules on the front face
    const y = new THREE.Group();
    const cap = (len: number, r: number, x: number, yy: number, rot: number) => {
      const c = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 4, 8), this.shieldGlow);
      c.position.set(x, yy, 0.06); c.rotation.z = rot; y.add(c);
    };
    cap(0.36, 0.045, -0.035, -0.18, 0); cap(0.36, 0.045, 0.035, -0.18, 0);
    cap(0.34, 0.045, -0.16, 0.13, 0.62); cap(0.34, 0.045, 0.16, 0.13, -0.62);
    cap(0.22, 0.035, -0.27, 0.12, 0.62); cap(0.22, 0.035, 0.27, 0.12, -0.62);
    this.shield.add(face, rim, y);
    this.shield.scale.setScalar(1.05);
    this.group.add(this.shield);

    // ---- crystal sword (+y along the blade, grip at the origin) ----
    this.bladeMat = new THREE.MeshPhysicalMaterial({
      color: 0xffd0cc, emissive: 0xff5a50, emissiveIntensity: 0.55, roughness: 0.04, metalness: 0.05, clearcoat: 1,
      transparent: true, opacity: 0.88, flatShading: true, iridescence: 0.6, iridescenceIOR: 1.6,
    });
    const blade = new THREE.CylinderGeometry(0, 0.11, 1.25, 4, 1);
    blade.rotateY(Math.PI / 4); blade.scale(1, 1, 0.42); blade.translate(0, 0.62 + 0.2, 0);
    const ricasso = new THREE.CylinderGeometry(0.11, 0.07, 0.14, 4, 1);
    ricasso.rotateY(Math.PI / 4); ricasso.scale(1, 1, 0.42); ricasso.translate(0, 0.13, 0);
    const bladeMesh = new THREE.Mesh(blade, this.bladeMat);
    const ric = new THREE.Mesh(ricasso, this.bladeMat);
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.02, 1.2, 5), new THREE.MeshBasicMaterial({ color: 0xffe6e0 }));
    core.position.y = 0.72;
    const gold = new THREE.MeshStandardMaterial({ color: 0xe0a848, metalness: 0.85, roughness: 0.25, emissive: 0x3a1a00 });
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.06, 0.1), gold);
    guard.position.y = 0.05;
    for (const s of [-1, 1]) {
      const tip = new THREE.Mesh(new THREE.OctahedronGeometry(0.05), gold);
      tip.position.set(s * 0.22, 0.05, 0); tip.scale.set(1.3, 0.8, 0.8); this.sword.add(tip);
    }
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.05), new THREE.MeshStandardMaterial({ color: 0xff3a3a, emissive: 0xff2020, emissiveIntensity: 0.8, roughness: 0.1 }));
    gem.position.set(0, 0.05, 0.06); gem.scale.set(0.8, 1.1, 0.5);
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.26, 8), new THREE.MeshStandardMaterial({ color: 0x4a1a14, roughness: 0.8 }));
    grip.position.y = -0.1;
    const pommel = new THREE.Mesh(new THREE.OctahedronGeometry(0.055), gold);
    pommel.position.y = -0.25;
    for (const m of [bladeMesh, ric, guard, grip, pommel]) m.castShadow = true;
    this.sword.add(bladeMesh, ric, core, guard, gem, grip, pommel);
    this.sword.scale.setScalar(1.45);
    this.group.add(this.sword);

    // ---- swing trail (lives in the hero root frame, so it streaks behind instead of turning with the body) ----
    this.trailPos = new Float32Array(TRAIL * 2 * 3);
    this.trailAlpha = new Float32Array(TRAIL * 2);
    const tIdx: number[] = [];
    for (let i = 0; i < TRAIL - 1; i++) { const a = i * 2; tIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    this.trailGeo = new THREE.BufferGeometry();
    this.trailGeo.setAttribute('position', new THREE.BufferAttribute(this.trailPos, 3).setUsage(THREE.DynamicDrawUsage));
    this.trailGeo.setAttribute('aA', new THREE.BufferAttribute(this.trailAlpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.trailGeo.setIndex(tIdx);
    const trailMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: 'attribute float aA; varying float vA; void main(){ vA = aA; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: 'varying float vA; void main(){ vec3 c = mix(vec3(1.0,0.25,0.2), vec3(1.0,0.92,0.88), vA*vA); gl_FragColor = vec4(c * vA * 1.4, vA); }',
    });
    this.trail = new THREE.Mesh(this.trailGeo, trailMat);
    this.trail.frustumCulled = false;
    this.trail.renderOrder = 3;
    for (let i = 0; i < TRAIL * 2; i++) this.trailHist.push(new THREE.Vector3());
    this.hand[0].x.set(-1.2, 0.1, 0.4);
    this.hand[1].x.set(1.2, 0, 0.5);
  }

  /** Swing toward a local direction (x, z in the body frame). amp < 1 = a quick flick. */
  attack(lx: number, lz: number, amp = 1) {
    if (this.swingT < 0.55 && amp < 1) return; // flicks never interrupt a real strike
    this.swingYaw = Math.max(-1.3, Math.min(1.3, Math.atan2(lx, Math.max(-0.2, lz))));
    this.swingAmp = amp;
    this.swingDur = amp < 1 ? 0.28 : 0.42;
    this.swingSide = -this.swingSide;
    this.swingT = 0;
  }

  /** floating hands: hide the goo tubes and fists, keep the weapons hovering where the hands would be */
  setFloating(on: boolean) {
    this.mesh.visible = !on;
    for (const h of this.hands) h.visible = !on;
  }

  brace() { this.braceT = 0.45; this.shieldGlow.emissiveIntensity = 5; }

  setTint(body: THREE.Color) {
    this.bladeMat.emissive.copy(body).lerp(new THREE.Color(1, 0.4, 0.35), 0.5);
  }

  /** Sword-hand pose for swing phase s (0..1) on an arc around the body; side alternates fore/back-hand. */
  private swingPose(s: number, out: THREE.Vector3) {
    const side = this.swingSide;
    // key poses: wind-up behind the shoulder, through the front, follow-through across
    const wind = this.tmp2.set(-1.15 * side, 0.75, -0.35);
    const mid = this.tmp3.set(0, 0.15, 1.55);
    const fol = out;
    let ax: number, ay: number, az: number;
    if (s < 0.28) { // anticipation: ease out into the wind-up
      const t = easeOut(s / 0.28);
      const idle = this.idleSword(this.tmp);
      ax = idle.x + (wind.x - idle.x) * t; ay = idle.y + (wind.y - idle.y) * t; az = idle.z + (wind.z - idle.z) * t;
    } else if (s < 0.5) { // strike: accelerate through an arc (slerp-ish via angle around y)
      const t = easeIn((s - 0.28) / 0.22) * 0.6 + ((s - 0.28) / 0.22) * 0.4;
      const a0 = Math.atan2(wind.x, wind.z), a1 = Math.atan2(1.2 * side, 0.6);
      const a = a0 + (a1 - a0) * t;
      const r = 1.3 + Math.sin(t * Math.PI) * 0.35;
      ax = Math.sin(a) * r; az = Math.cos(a) * r; ay = wind.y + (-0.05 - wind.y) * t;
      void mid;
    } else { // follow-through and recover
      const t = easeInOut((s - 0.5) / 0.5);
      const a1 = Math.atan2(1.2 * side, 0.6);
      const fx = Math.sin(a1) * 1.3, fz = Math.cos(a1) * 1.3, fy = -0.05;
      const idle = this.idleSword(this.tmp);
      ax = fx + (idle.x - fx) * t; ay = fy + (idle.y - fy) * t; az = fz + (idle.z - fz) * t;
    }
    // blend by amplitude toward the idle pose, then rotate the whole arc toward the target
    const idle = this.idleSword(this.tmp);
    const k = this.swingAmp;
    ax = idle.x + (ax - idle.x) * k; ay = idle.y + (ay - idle.y) * k; az = idle.z + (az - idle.z) * k;
    const c = Math.cos(this.swingYaw), sn = Math.sin(this.swingYaw);
    fol.set(ax * c + az * sn, ay, -ax * sn + az * c);
    return fol;
  }

  private idleSword(out: THREE.Vector3) {
    const t = this.time;
    return out.set(-1.25 + Math.sin(t * 1.7) * 0.03, 0.22 + Math.sin(t * 2.1 + 1) * 0.04, 0.5 + Math.sin(t * 1.3) * 0.03);
  }

  update(dt: number, moveLocalZ: number, bob: number, dead: boolean, root: THREE.Object3D) {
    this.time += dt;
    const swinging = this.swingT < 1;
    if (swinging) this.swingT = Math.min(1, this.swingT + dt / this.swingDur);
    this.braceT = Math.max(0, this.braceT - dt);
    this.shieldGlow.emissiveIntensity += (2.2 + Math.sin(this.time * 3) * 0.3 - this.shieldGlow.emissiveIntensity) * Math.min(1, dt * 6);

    // ---- targets ----
    const swordT = swinging ? this.swingPose(this.swingT, this.vSword) : this.idleSword(this.vSword);
    const brace = this.braceT > 0 ? Math.min(1, this.braceT / 0.15) : 0;
    const shieldT = this.vShield.set(1.22 - brace * 0.55, 0.0 + Math.sin(this.time * 1.9) * 0.04 + brace * 0.15, 0.55 + brace * 0.6);
    // walking: arms counter-swing a little; dead: arms flop to the ground
    swordT.z += moveLocalZ * 0.06 * Math.sin(this.time * 9); shieldT.z -= moveLocalZ * 0.05 * Math.sin(this.time * 9);
    swordT.y += bob * 0.05; shieldT.y += bob * 0.05;
    if (dead) { swordT.set(-1.4, -0.75, 0.2); shieldT.set(1.4, -0.75, 0.3); }

    // springs, sub-stepped (the strike is fast — keep it stable)
    const sub = 4, h = Math.min(dt, 1 / 20) / sub;
    for (let i = 0; i < sub; i++) { this.hand[0].step(swordT, h); this.hand[1].step(shieldT, h); }
    // during the strike the hand tracks the arc tightly (spring lag would cut the arc short)
    if (swinging && this.swingT > 0.28 && this.swingT < 0.55) this.hand[0].x.lerp(swordT, 0.6);

    // ---- tubes ----
    const [S, C, H, P, T, N, B] = this.vs;
    for (let a = 0; a < ARMS; a++) {
      const side = a === 0 ? -1 : 1;
      this.shoulder(side, S);
      H.copy(this.hand[a].x);
      // elbow: out from the shoulder, drooping under gravity, more when the arm is short
      const len = S.distanceTo(H);
      C.copy(S).add(H).multiplyScalar(0.5);
      C.x += side * 0.25; C.y -= 0.12 + Math.max(0, 1.2 - len) * 0.2;
      for (let r = 0; r < RINGS; r++) {
        const u = r / (RINGS - 1);
        const iu = 1 - u;
        P.set(iu * iu * S.x + 2 * iu * u * C.x + u * u * H.x, iu * iu * S.y + 2 * iu * u * C.y + u * u * H.y, iu * iu * S.z + 2 * iu * u * C.z + u * u * H.z);
        T.set(2 * iu * (C.x - S.x) + 2 * u * (H.x - C.x), 2 * iu * (C.y - S.y) + 2 * u * (H.y - C.y), 2 * iu * (C.z - S.z) + 2 * u * (H.z - C.z)).normalize();
        N.copy(Math.abs(T.y) > 0.95 ? this.tmp.set(1, 0, 0) : this.up).cross(T).normalize();
        B.copy(T).cross(N);
        // goo radius: fat where it melts into the body, thin forearm, bulge into the fist
        const rad = 0.095 + 0.12 * Math.pow(iu, 3) + 0.035 * Math.sin(u * Math.PI) + 0.012 * Math.sin(this.time * 6 + u * 9 + a);
        for (let k = 0; k < RAD; k++) {
          const ang = (k / RAD) * Math.PI * 2;
          const cx = Math.cos(ang), sy = Math.sin(ang);
          const nx = N.x * cx + B.x * sy, ny = N.y * cx + B.y * sy, nz = N.z * cx + B.z * sy;
          const o = ((a * RINGS + r) * RAD + k) * 3;
          this.pos[o] = P.x + nx * rad; this.pos[o + 1] = P.y + ny * rad; this.pos[o + 2] = P.z + nz * rad;
          this.nor[o] = nx; this.nor[o + 1] = ny; this.nor[o + 2] = nz;
        }
      }
      this.hands[a].position.copy(H);
      this.hands[a].scale.set(1, 0.9 + Math.sin(this.time * 5 + a) * 0.04, 1);
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.normal.needsUpdate = true;
    this.geo.computeBoundingSphere();

    // ---- sword orientation: blade points out from the shoulder line; raised when idle ----
    const handS = this.hand[0].x;
    const out = this.tmp.set(handS.x, 0, handS.z).normalize();
    if (swinging && this.swingT > 0.2) {
      // during the strike the blade leads along the arc: radial out + a touch of the swing tangent
      const target = this.tmp2.copy(out).multiplyScalar(1).add(this.tmp3.set(0, 0.25 - (this.swingT > 0.5 ? 0 : 0.2), 0)).normalize();
      this.bladeDir.lerp(target, Math.min(1, dt * 30)).normalize();
    } else {
      const target = this.tmp2.copy(out).multiplyScalar(0.3).add(this.tmp3.set(0.05, 1, 0.3)).normalize();
      this.bladeDir.lerp(target, Math.min(1, dt * 10)).normalize();
    }
    if (dead) this.bladeDir.lerp(this.tmp2.set(-1, -0.1, 0.4).normalize(), Math.min(1, dt * 4)).normalize();
    this.sword.position.copy(handS);
    this.q.setFromUnitVectors(this.up, this.bladeDir);
    this.sword.quaternion.copy(this.q);

    // ---- shield faces forward-out from the off hand ----
    const hs = this.hand[1].x;
    this.shield.position.copy(hs).add(this.tmp.set(0.12, 0.05, 0.12));
    const face = this.tmp2.set(0.55 - brace * 0.5, 0.05, 1).normalize();
    this.shield.quaternion.setFromUnitVectors(this.tmp3.set(0, 0, 1), face);
    this.shield.rotateZ(Math.sin(this.time * 1.9) * 0.04 - (dead ? 1.2 : 0));

    // ---- trail: sample blade base & tip in the root frame ----
    this.group.updateMatrixWorld(true);
    const base = this.sword.localToWorld(this.tmp.set(0, 0.95, 0));
    const tip = this.sword.localToWorld(this.tmp2.set(0, 1.45, 0));
    root.worldToLocal(base); root.worldToLocal(tip);
    for (let i = TRAIL - 1; i > 0; i--) { this.trailHist[i * 2].copy(this.trailHist[(i - 1) * 2]); this.trailHist[i * 2 + 1].copy(this.trailHist[(i - 1) * 2 + 1]); }
    this.trailHist[0].copy(base); this.trailHist[1].copy(tip);
    const strike = swinging ? Math.max(0, Math.sin(Math.min(1, Math.max(0, (this.swingT - 0.25) / 0.45)) * Math.PI)) * this.swingAmp : 0;
    for (let i = 0; i < TRAIL; i++) {
      const fade = Math.pow(1 - i / (TRAIL - 1), 2);
      for (let j = 0; j < 2; j++) {
        const p = this.trailHist[i * 2 + j];
        const o = (i * 2 + j) * 3;
        this.trailPos[o] = p.x; this.trailPos[o + 1] = p.y; this.trailPos[o + 2] = p.z;
        this.trailAlpha[i * 2 + j] = strike * fade * (j === 1 ? 0.75 : 0);
      }
    }
    this.trailGeo.attributes.position.needsUpdate = true;
    (this.trailGeo.attributes.aA as THREE.BufferAttribute).needsUpdate = true;
    this.trail.visible = strike > 0.01;
  }
}
