// IT'S ALL GONE (Baldi mod) - web port engine.
// Loads the mod's real exported scenes (geometry, materials, sprites, sounds, UI and script settings)
// and re-implements the mod's C# scripts (decompiled from its Assembly-CSharp.dll) in JavaScript.
import * as THREE from 'three';
import { mergeGeometries } from './BufferGeometryUtils.js';
import { UIManager, spriteCSS } from './ui.js';

THREE.ColorManagement.enabled = false; // Unity 2019 project uses gamma colour space

// ---------------------------------------------------------------- prefs (PlayerPrefs)
const Prefs = {
  get(k, d) { const v = localStorage.getItem('iag_' + k); return v === null ? d : JSON.parse(v); },
  set(k, v) { localStorage.setItem('iag_' + k, JSON.stringify(v)); },
  has(k) { return localStorage.getItem('iag_' + k) !== null; },
};

// ---------------------------------------------------------------- audio
class AudioSys {
  constructor() {
    this.ctx = null; this.buffers = new Map(); this.loading = new Map(); this.master = null; this.paused = false;
  }
  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain(); this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }
  load(f) {
    if (!f) return Promise.resolve(null);
    if (this.buffers.has(f)) return Promise.resolve(this.buffers.get(f));
    if (this.loading.has(f)) return this.loading.get(f);
    const p = fetch('aud/' + f).then(r => r.arrayBuffer()).then(ab => new Promise((res) => {
      this.ensure();
      this.ctx.decodeAudioData(ab, b => { this.buffers.set(f, b); res(b); }, () => res(null));
    })).catch(() => null);
    this.loading.set(f, p);
    return p;
  }
}
const audio = new AudioSys();

class AudioSourceJS { // UnityEngine.AudioSource
  constructor(c, obj, scene) {
    this.c = c; this.obj = obj; this.scene = scene;
    this.clip = c.clip; this.loop = !!c.loop; this.volume = c.vol; this.pitch = c.pitch || 1;
    this.node = null; this.shots = new Set(); this.gain = null; this.startedAt = 0; this.pausedAt = -1;
    this.spatial = c.sp || 0; this.minD = c.minD; this.maxD = c.maxD;
    if (this.clip) audio.load(this.clip);
  }
  out() {
    audio.ensure();
    if (!this.gain) { this.gain = audio.ctx.createGain(); this.gain.connect(audio.master); }
    this.updateGain();
    return this.gain;
  }
  updateGain() {
    if (!this.gain) return;
    let v = this.volume;
    if (this.spatial > 0 && this.scene.listener) {
      const p = this.scene.worldPos(this.obj);
      const d = p.distanceTo(this.scene.listener);
      let att = 1;
      if (this.c.roll === 0) att = d <= this.minD ? 1 : this.minD / d; // logarithmic
      else att = 1 - Math.min(1, Math.max(0, (d - this.minD) / (this.maxD - this.minD)));
      if (d > this.maxD && this.c.roll === 0) att *= Math.max(0, 1 - (d - this.maxD) / this.maxD);
      v *= (1 - this.spatial) + this.spatial * att;
    }
    this.gain.gain.value = v;
  }
  get isPlaying() {
    if (this.node && (this.loop || audio.ctx.currentTime - this.startedAt < this.dur)) return true;
    return false;
  }
  get anyPlaying() { return this.isPlaying || this.shots.size > 0; }
  async Play() {
    this.Stop();
    const f = this.clip; if (!f) return;
    const token = this.token = {};
    const b = await audio.load(f); if (!b || token !== this.token) return;
    const n = audio.ctx.createBufferSource(); n.buffer = b; n.loop = this.loop; n.playbackRate.value = this.pitch;
    n.connect(this.out()); n.start();
    this.node = n; this.startedAt = audio.ctx.currentTime; this.dur = b.duration / this.pitch;
    n.onended = () => { if (this.node === n) this.node = null; };
  }
  Stop() { this.token = null; if (this.node) { try { this.node.stop(); } catch (e) { } this.node = null; } }
  async PlayOneShot(f, vol = 1) {
    if (!f) return;
    const b = await audio.load(f); if (!b) return;
    const n = audio.ctx.createBufferSource(); n.buffer = b; n.playbackRate.value = this.pitch;
    const g = audio.ctx.createGain(); g.gain.value = vol; n.connect(g); g.connect(this.out());
    n.start(); this.shots.add(n); n.onended = () => this.shots.delete(n);
  }
  stopAll() { this.Stop(); for (const s of this.shots) { try { s.stop(); } catch (e) { } } this.shots.clear(); }
}

// ---------------------------------------------------------------- input
const Input = {
  keys: new Set(), down: new Set(), mouseDown: new Set(), mouseDx: 0, wheel: 0, anyDown: false,
  locked: false, touch: { mx: 0, mz: 0, look: 0, run: false, tap: false, back: false },
  begin() { },
  end() { this.down.clear(); this.mouseDown.clear(); this.mouseDx = 0; this.wheel = 0; this.anyDown = false; this.touch.look = 0; this.touch.tap = false; },
  key(k) { return this.keys.has(k); },
  keyDown(k) { return this.down.has(k); },
  axis(neg, pos) { return (this.keys.has(pos) ? 1 : 0) - (this.keys.has(neg) ? 1 : 0); },
};
window.addEventListener('keydown', e => {
  const k = e.code;
  if (!Input.keys.has(k)) Input.down.add(k);
  Input.keys.add(k); Input.anyDown = true;
  if (['Space', 'ArrowUp', 'ArrowDown', 'Tab'].includes(k)) e.preventDefault();
  audio.ensure();
});
window.addEventListener('keyup', e => Input.keys.delete(e.code));
window.addEventListener('blur', () => Input.keys.clear());

// ---------------------------------------------------------------- helpers
const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3(), tmpM = new THREE.Matrix4();
const rand = (a, b) => a + Math.random() * (b - a); // UnityEngine.Random.Range(float,float)
const roundToInt = (x) => { const r = Math.round(x); return (Math.abs(x % 1) === 0.5) ? (r % 2 === 0 ? r : r - 1) : r; }; // banker's rounding like Mathf.RoundToInt

const texCache = new Map();
function getTexture(file, info) {
  const key = file;
  if (texCache.has(key)) return texCache.get(key);
  const t = new THREE.TextureLoader().load('tex/' + file);
  t.colorSpace = THREE.NoColorSpace;
  const point = !info || info.filter === 0;
  t.magFilter = point ? THREE.NearestFilter : THREE.LinearFilter;
  t.minFilter = point ? THREE.NearestMipmapLinearFilter : THREE.LinearMipmapLinearFilter;
  t.wrapS = t.wrapT = (info && info.wrap === 1) ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  t.anisotropy = 4;
  texCache.set(key, t);
  return t;
}

// ---------------------------------------------------------------- data
let COMMON = null;
const levelCache = new Map();
async function loadJSON(u) { const r = await fetch(u); if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); }
async function loadLevel(name) {
  if (!levelCache.has(name)) levelCache.set(name, await loadJSON('data/' + name + '.json'));
  return JSON.parse(JSON.stringify(levelCache.get(name))); // fresh copy per load (scene state is mutated)
}

// ---------------------------------------------------------------- renderer
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
function resize() { renderer.setSize(window.innerWidth, window.innerHeight, false); if (game.scene && game.scene.camera) { game.scene.camera.aspect = window.innerWidth / window.innerHeight; game.scene.camera.updateProjectionMatrix(); } }
window.addEventListener('resize', resize);

// ---------------------------------------------------------------- Scene (one Unity scene)
class Scene {
  constructor(data) {
    this.data = data; this.name = data.name;
    this.objects = data.objects;
    this.byId = new Map(this.objects.map(o => [o.id, o]));
    this.compOwner = new Map(); // component pid -> object
    this.compById = new Map(); // component pid -> component record
    for (const o of this.objects) {
      o.cp.forEach(pid => this.compOwner.set(pid, o));
      for (const c of o.c) if (c.pid) this.compById.set(c.pid, c);
      o.matrix = new THREE.Matrix4().fromArray(o.m);
    }
    this.three = new THREE.Scene();
    this.behaviours = []; this.audioSources = new Map(); this.renderObjs = new Map();
    this.colliders = []; this.triggers = []; this.timeScale = 1; this.time = 0;
    this.listener = new THREE.Vector3();
  }
  activeInHierarchy(o) { while (o) { if (!o.a) return false; o = this.byId.get(o.p); } return true; }
  worldPos(o) { const r = this.renderObjs.get(o.id); if (r && r.dynamic) { return r.group.getWorldPosition(new THREE.Vector3()); } return new THREE.Vector3().setFromMatrixPosition(o.matrix); }
  find(name) { return this.objects.find(o => o.n === name); }
  comp(o, cls) { return o.c.find(c => c.t === 'MB' && c.cls === cls); }
  descendants(o, out = []) { out.push(o); for (const k of o.kids) { const ko = this.byId.get(k); if (ko) this.descendants(ko, out); } return out; }
  refObj(ref) { if (!ref) return null; const id = ref.ref; return this.byId.get(id) || this.compOwner.get(id) || null; }

  // ---- build 3D
  build() {
    const M = COMMON.materials, MESH = COMMON.meshes;
    const matCache = new Map();
    const getMat = (k, sprite) => {
      const ck = k + (sprite ? 's' : '');
      if (matCache.has(ck)) return matCache.get(ck);
      const m = M[k];
      let mat;
      if (!m) mat = new THREE.MeshLambertMaterial({ color: 0xff00ff });
      else {
        const opts = { side: THREE.FrontSide };
        if (m.tex) {
          let t = getTexture(m.tex, COMMON.tex[m.tex]);
          if (m.scale[0] !== 1 || m.scale[1] !== 1 || m.offset[0] || m.offset[1]) {
            t = t.clone(); t.repeat.set(m.scale[0], m.scale[1]); t.offset.set(m.offset[0], m.offset[1]); t.needsUpdate = true;
          }
          opts.map = t;
        }
        opts.color = new THREE.Color(m.color[0], m.color[1], m.color[2]);
        const sh = m.shader || '';
        if (sh.includes('Cutout')) { opts.alphaTest = m.cutoff || 0.5; opts.side = THREE.DoubleSide; }
        if (sh.includes('Transparent') && !sh.includes('Cutout')) { opts.transparent = true; }
        if (sh.startsWith('Unlit') || sh === 'Sprites/Default' || sh.includes('Skybox')) mat = new THREE.MeshBasicMaterial(opts);
        else mat = new THREE.MeshLambertMaterial(opts);
        mat.userData.key = k;
      }
      matCache.set(ck, mat);
      return mat;
    };
    this.getMat = getMat;
    const geoCache = new Map();
    const getGeo = (mk, sub) => {
      const key = mk + '#' + sub;
      if (geoCache.has(key)) return geoCache.get(key);
      const me = MESH[mk]; if (!me) return null;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(me.v, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(me.uv, 2));
      const idx = me.sub[sub] || [];
      // Unity winding is clockwise; after the z mirror it's counter-clockwise = three.js front faces
      const flipped = new Array(idx.length);
      for (let i = 0; i < idx.length; i += 3) { flipped[i] = idx[i]; flipped[i + 1] = idx[i + 2]; flipped[i + 2] = idx[i + 1]; }
      g.setIndex(flipped);
      g.computeVertexNormals();
      geoCache.set(key, g);
      return g;
    };
    this.getGeo = getGeo;

    // which objects must stay dynamic (moved / swapped by scripts)
    const dyn = new Set();
    const markTree = (o) => this.descendants(o).forEach(x => dyn.add(x.id));
    for (const o of this.objects) {
      for (const c of o.c) {
        if (c.t !== 'MB') continue;
        if (['NotebookScript', 'PickupScript', 'Billboard', 'PickupAnimationScript', 'TapePlayerScript'].includes(c.cls)) markTree(o);
        if (['DoorScript', 'SwingingDoorScript', 'DarkDoorScript', 'EntranceScript'].includes(c.cls)) {
          for (const f of ['inside', 'outside', 'mesh', 'wall']) { const t = this.refObj(c.d[f]); if (t) dyn.add(t.id); }
        }
      }
      if (!this.activeInHierarchy(o)) dyn.add(o.id);
    }
    // static batching: merge every static renderer by material
    const batches = new Map();
    for (const o of this.objects) {
      if (!o.mesh || !o.mr || !o.mr.enabled) continue;
      if (dyn.has(o.id)) continue;
      if (!this.activeInHierarchy(o)) continue;
      o.mr.mats.forEach((mk, i) => {
        const g = getGeo(o.mesh, Math.min(i, MESH[o.mesh] ? MESH[o.mesh].sub.length - 1 : 0)); if (!g) return;
        const gg = g.clone(); gg.applyMatrix4(o.matrix);
        if (!batches.has(mk)) batches.set(mk, []);
        batches.get(mk).push(gg);
      });
    }
    for (const [mk, list] of batches) {
      const merged = mergeGeometries(list, false);
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, getMat(mk));
      mesh.matrixAutoUpdate = false;
      this.three.add(mesh);
    }
    // dynamic objects: one group per object (hierarchy kept flat using world matrices captured at load)
    for (const o of this.objects) {
      const hasR = (o.mesh && o.mr) || o.sr;
      if (!hasR || !(dyn.has(o.id) || o.sr)) continue;
      const group = new THREE.Group();
      group.matrixAutoUpdate = false;
      group.matrix.copy(o.matrix);
      const r = { o, group, meshes: [], dynamic: true, basePos: new THREE.Vector3().setFromMatrixPosition(o.matrix), offset: new THREE.Vector3() };
      if (o.mesh && o.mr) {
        o.mr.mats.forEach((mk, i) => {
          const g = getGeo(o.mesh, Math.min(i, MESH[o.mesh] ? MESH[o.mesh].sub.length - 1 : 0)); if (!g) return;
          const mesh = new THREE.Mesh(g, getMat(mk)); group.add(mesh); r.meshes.push(mesh);
        });
        r.enabled = !!o.mr.enabled;
      }
      if (o.sr) {
        const s = o.sr;
        const w = s.r[2] / s.ppu, h = s.r[3] / s.ppu;
        const g = new THREE.PlaneGeometry(w, h);
        g.translate((0.5 - s.pv[0]) * w, (0.5 - s.pv[1]) * h, 0);
        // UVs to the sprite's atlas rectangle
        const uv = g.attributes.uv;
        for (let i = 0; i < uv.count; i++) {
          const u = uv.getX(i), v = uv.getY(i);
          uv.setXY(i, (s.r[0] + u * s.r[2]) / s.tw, (s.r[1] + v * s.r[3]) / s.th);
        }
        const mk = s.mats && s.mats[0]; const sm = mk && M[mk];
        const lit = sm && sm.shader === 'Sprites/Diffuse';
        const opts = { map: getTexture(s.tex, COMMON.tex[s.tex]), transparent: true, alphaTest: 0.05, side: THREE.DoubleSide, color: new THREE.Color(s.col[0], s.col[1], s.col[2]), opacity: s.col[3], depthWrite: true };
        const mat = lit ? new THREE.MeshLambertMaterial(opts) : new THREE.MeshBasicMaterial(opts);
        const mesh = new THREE.Mesh(g, mat);
        if (s.fx) mesh.scale.x = -1;
        group.add(mesh); r.meshes.push(mesh); r.sprite = mesh; r.enabled = !!s.en;
        // Unity sprites face -Z of their transform; our mirror makes that +Z which is what PlaneGeometry faces
      }
      this.renderObjs.set(o.id, r);
      this.three.add(group);
    }
    this.refreshVisibility();

    // lights: Unity Legacy Diffuse = ambient + directional (three's Lambert divides by PI)
    const amb = this.data.ambient || { r: 0.2, g: 0.2, b: 0.2 };
    this.three.add(new THREE.AmbientLight(new THREE.Color(amb.r, amb.g, amb.b), Math.PI));
    for (const o of this.objects) {
      const l = o.c.find(c => c.t === 'Light');
      if (!l || !this.activeInHierarchy(o) || l.type !== 1) continue;
      const dl = new THREE.DirectionalLight(new THREE.Color(l.color.r, l.color.g, l.color.b), l.intensity * Math.PI);
      const fwd = new THREE.Vector3(0, 0, -1).applyMatrix4(new THREE.Matrix4().extractRotation(o.matrix)); // Unity +Z forward after mirror
      dl.position.copy(fwd).multiplyScalar(-100); dl.target.position.set(0, 0, 0);
      this.three.add(dl); this.three.add(dl.target);
    }
    // camera
    const camO = this.objects.find(o => o.c.some(c => c.t === 'Camera') && this.activeInHierarchy(o));
    const cc = camO ? camO.c.find(c => c.t === 'Camera') : { fov: 60, near: 0.3, far: 1000, clear: 2, bg: [0, 0, 0] };
    this.camObj = camO;
    this.camera = new THREE.PerspectiveCamera(cc.fov, window.innerWidth / window.innerHeight, cc.near, cc.far);
    if (camO) { camO.matrix.decompose(this.camera.position, this.camera.quaternion, tmpV); }
    this.three.background = new THREE.Color(cc.bg[0], cc.bg[1], cc.bg[2]);
    if (cc.clear === 1 && this.data.sky) this.buildSky(this.data.sky);
    if (this.data.fog && this.data.fog.on) {
      const f = this.data.fog; const col = new THREE.Color(f.color.r, f.color.g, f.color.b);
      this.three.fog = f.mode === 1 ? new THREE.Fog(col, 0, 300) : new THREE.FogExp2(col, f.density);
    }
    // colliders
    this.buildColliders();
    // audio sources
    for (const o of this.objects) for (const c of o.c) if (c.t === 'Audio') {
      const s = new AudioSourceJS(c, o, this); this.audioSources.set(c.pid, s);
    }
  }
  buildSky(sky) {
    const g = new THREE.Group();
    const size = 500;
    const face = (tex, pos, rotY, rotX) => {
      if (!tex) return;
      const t = getTexture(tex, { filter: 1, wrap: 1 });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(size * 2, size * 2), new THREE.MeshBasicMaterial({ map: t, depthWrite: false, fog: false }));
      m.position.copy(pos); m.rotation.order = 'YXZ'; m.rotation.y = rotY; m.rotation.x = rotX;
      g.add(m);
    };
    // Unity front = +Z (three -Z after mirror). Planes face +Z by default (toward camera at origin when placed at -Z).
    face(sky._FrontTex, new THREE.Vector3(0, 0, -size), 0, 0);
    face(sky._BackTex, new THREE.Vector3(0, 0, size), Math.PI, 0);
    face(sky._LeftTex, new THREE.Vector3(-size, 0, 0), Math.PI / 2, 0);
    face(sky._RightTex, new THREE.Vector3(size, 0, 0), -Math.PI / 2, 0);
    face(sky._UpTex, new THREE.Vector3(0, size, 0), 0, Math.PI / 2);
    face(sky._DownTex, new THREE.Vector3(0, -size, 0), 0, -Math.PI / 2);
    g.renderOrder = -1;
    g.children.forEach(m => m.renderOrder = -1);
    this.sky = g; this.three.add(g);
  }
  refreshVisibility() {
    for (const [id, r] of this.renderObjs) {
      r.group.visible = this.activeInHierarchy(r.o) && r.enabled !== false;
    }
  }
  setActive(o, on) {
    o.a = on;
    this.refreshVisibility();
    if (this.ui) this.ui.setActive(o.id, on);
    for (const col of this.colliders) if (this.descendants(o).includes(col.o)) col.active = this.activeInHierarchy(col.o);
  }
  setMaterial(rendererRef, matRef) {
    const o = this.refObj(rendererRef); if (!o || !matRef || !matRef.mat) return;
    const r = this.renderObjs.get(o.id); if (!r) return;
    const mat = this.getMat(matRef.mat);
    r.meshes.forEach(m => m.material = mat);
  }
  moveObj(o, worldPos) { // set world position of a dynamic object (and its children)
    const base = new THREE.Vector3().setFromMatrixPosition(o.matrix);
    const delta = worldPos.clone().sub(base);
    for (const x of this.descendants(o)) {
      x.matrix.elements[12] += delta.x; x.matrix.elements[13] += delta.y; x.matrix.elements[14] += delta.z;
      const r = this.renderObjs.get(x.id); if (r) { r.group.matrix.copy(x.matrix); }
      for (const col of this.colliders) if (col.o === x) col.updateMatrix();
    }
  }
  // ---- colliders
  buildColliders() {
    const MESH = COMMON.meshes;
    for (const o of this.objects) {
      for (const c of o.c) {
        let col = null;
        if (c.t === 'Box') col = new Collider(this, o, c, 'box');
        else if (c.t === 'MeshCol' && c.mesh && MESH[c.mesh]) col = new Collider(this, o, c, 'mesh');
        else if (c.t === 'Capsule') col = new Collider(this, o, c, 'capsule');
        if (col) { this.colliders.push(col); c.collider = col; }
      }
    }
  }
  collidersFor(compPid) {
    const c = this.compById.get(compPid); if (c && c.collider) return c.collider;
    const o = this.compOwner.get(compPid); if (!o) return null;
    const list = this.colliders.filter(x => x.o === o);
    return list[0] || null;
  }
  raycastCenter() { // Physics.Raycast(Camera.main.ScreenPointToRay(center))
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(0, 0), this.camera);
    ray.far = 1000;
    let best = null;
    for (const col of this.colliders) {
      if (!col.active || !col.enabled) continue;
      if (col.o.layer === 2) continue; // Ignore Raycast layer
      const hit = col.raycast(ray.ray);
      if (hit === null) continue;
      if (!best || hit < best.d - 1e-3 || (Math.abs(hit - best.d) <= 1e-3 && col.trigger && !best.col.trigger)) best = { d: hit, col };
    }
    return best;
  }
}

// ---------------------------------------------------------------- colliders
class Collider {
  constructor(scene, o, c, kind) {
    this.scene = scene; this.o = o; this.c = c; this.kind = kind;
    this.enabled = c.enabled !== 0 && c.enabled !== false; this.trigger = !!c.trigger;
    this.active = scene.activeInHierarchy(o);
    this.updateMatrix();
  }
  updateMatrix() {
    this.m = this.o.matrix.clone(); this.inv = this.m.clone().invert();
    this.segCache = null;
    if (this.kind === 'mesh') {
      const me = COMMON.meshes[this.c.mesh];
      const v = me.v; const tris = [];
      const P = (i) => new THREE.Vector3(v[i * 3], v[i * 3 + 1], v[i * 3 + 2]).applyMatrix4(this.m);
      for (const sub of me.sub) for (let i = 0; i < sub.length; i += 3) tris.push([P(sub[i]), P(sub[i + 1]), P(sub[i + 2])]);
      this.tris = tris;
      this.box = new THREE.Box3(); tris.forEach(t => t.forEach(p => this.box.expandByPoint(p)));
    } else if (this.kind === 'box') {
      const ctr = new THREE.Vector3(...this.c.c), s = this.c.s;
      this.lbox = new THREE.Box3(ctr.clone().sub(new THREE.Vector3(s[0] / 2, s[1] / 2, s[2] / 2)), ctr.clone().add(new THREE.Vector3(s[0] / 2, s[1] / 2, s[2] / 2)));
      this.box = this.lbox.clone().applyMatrix4(this.m);
    } else if (this.kind === 'capsule') {
      const sc = new THREE.Vector3().setFromMatrixScale(this.m);
      this.center = new THREE.Vector3(...this.c.c).applyMatrix4(this.m);
      const ax = this.c.dir === 0 ? sc.x : this.c.dir === 2 ? sc.z : sc.y;
      this.radius = this.c.r * Math.max(sc.x, sc.z);
      this.half = Math.max(this.radius, this.c.h * ax / 2);
      this.box = new THREE.Box3(this.center.clone().sub(new THREE.Vector3(this.radius, this.half, this.radius)), this.center.clone().add(new THREE.Vector3(this.radius, this.half, this.radius)));
    }
  }
  raycast(ray) {
    const hit = new THREE.Vector3();
    if (!ray.intersectsBox(this.box)) return null;
    if (this.kind !== 'mesh' && this.box.containsPoint(ray.origin)) return null; // rays starting inside a collider ignore it (like PhysX)
    if (this.kind === 'mesh') {
      let best = null;
      for (const t of this.tris) {
        const p = ray.intersectTriangle(t[0], t[2], t[1], !this.c.convex, hit); // PhysX ignores back faces of non-convex mesh colliders
        if (p) { const d = p.distanceTo(ray.origin); if (best === null || d < best) best = d; }
      }
      return best;
    } else if (this.kind === 'box') {
      const lr = ray.clone().applyMatrix4(this.inv);
      const p = lr.intersectBox(this.lbox, hit);
      if (!p) return null;
      return p.applyMatrix4(this.m).distanceTo(ray.origin);
    } else {
      const p = ray.intersectBox(this.box, hit);
      return p ? p.distanceTo(ray.origin) : null;
    }
  }
  // XZ segments/shapes of the collider that intersect the vertical band [y0,y1]
  segments(y0, y1) {
    if (this.segCache && this.segCache.y0 === y0 && this.segCache.y1 === y1) return this.segCache.s;
    const segs = [];
    if (this.box.max.y < y0 || this.box.min.y > y1) { this.segCache = { y0, y1, s: segs }; return segs; }
    if (this.kind === 'mesh') {
      const levels = [y0 + 0.01, (y0 + y1) / 2, y1 - 0.01];
      for (const t of this.tris) {
        const minY = Math.min(t[0].y, t[1].y, t[2].y), maxY = Math.max(t[0].y, t[1].y, t[2].y);
        if (maxY - minY < 0.05) continue; // horizontal (floor/ceiling)
        for (const y of levels) {
          if (y < minY || y > maxY) continue;
          const pts = [];
          for (let i = 0; i < 3; i++) {
            const a = t[i], b = t[(i + 1) % 3];
            if ((a.y - y) * (b.y - y) <= 0 && a.y !== b.y) { const k = (y - a.y) / (b.y - a.y); pts.push([a.x + (b.x - a.x) * k, a.z + (b.z - a.z) * k]); }
          }
          if (pts.length >= 2) segs.push([pts[0][0], pts[0][1], pts[1][0], pts[1][1]]);
        }
      }
    } else if (this.kind === 'box') {
      const b = this.lbox; const cs = [];
      for (const [x, z] of [[b.min.x, b.min.z], [b.max.x, b.min.z], [b.max.x, b.max.z], [b.min.x, b.max.z]]) {
        const p = new THREE.Vector3(x, (b.min.y + b.max.y) / 2, z).applyMatrix4(this.m); cs.push([p.x, p.z]);
      }
      for (let i = 0; i < 4; i++) segs.push([cs[i][0], cs[i][1], cs[(i + 1) % 4][0], cs[(i + 1) % 4][1]]);
    } else if (this.kind === 'capsule') {
      segs.push({ circle: [this.center.x, this.center.z, this.radius] });
    }
    this.segCache = { y0, y1, s: segs };
    return segs;
  }
  // is a capsule (player) overlapping this trigger volume
  overlapsPlayer(pos, r, y0, y1) {
    if (this.box.max.y < y0 || this.box.min.y > y1) return false;
    if (this.kind === 'box') {
      const lp = pos.clone().applyMatrix4(this.inv);
      const sc = new THREE.Vector3().setFromMatrixScale(this.m);
      const q = lp.clone().clamp(this.lbox.min, this.lbox.max);
      const d = new THREE.Vector3((lp.x - q.x) * sc.x, 0, (lp.z - q.z) * sc.z);
      return d.length() <= r;
    }
    if (this.kind === 'capsule') return Math.hypot(pos.x - this.center.x, pos.z - this.center.z) <= r + this.radius;
    // mesh trigger: test against box
    const ex = this.box.clone().expandByScalar(r);
    return pos.x >= ex.min.x && pos.x <= ex.max.x && pos.z >= ex.min.z && pos.z <= ex.max.z;
  }
}

// ---------------------------------------------------------------- character controller (XZ circle vs walls)
function moveCharacter(scene, pos, delta, radius, y0, y1, ignore) {
  const steps = Math.max(1, Math.ceil(delta.length() / (radius * 0.5)));
  const step = delta.clone().divideScalar(steps);
  const near = [];
  const reach = delta.length() + radius + 2;
  for (const col of scene.colliders) {
    if (!col.active || !col.enabled || col.trigger || col === ignore) continue;
    const b = col.box;
    if (pos.x + reach < b.min.x || pos.x - reach > b.max.x || pos.z + reach < b.min.z || pos.z - reach > b.max.z) continue;
    for (const s of col.segments(y0, y1)) near.push(s);
  }
  for (let i = 0; i < steps; i++) {
    pos.x += step.x; pos.z += step.z;
    for (let it = 0; it < 4; it++) {
      let pushed = false;
      for (const s of near) {
        if (s.circle) {
          const [cx, cz, cr] = s.circle; const dx = pos.x - cx, dz = pos.z - cz; const d = Math.hypot(dx, dz); const R = cr + radius;
          if (d < R && d > 1e-6) { pos.x = cx + dx / d * R; pos.z = cz + dz / d * R; pushed = true; }
          continue;
        }
        const [ax, az, bx, bz] = s;
        const ex = bx - ax, ez = bz - az; const L2 = ex * ex + ez * ez;
        let t = L2 > 0 ? ((pos.x - ax) * ex + (pos.z - az) * ez) / L2 : 0; t = Math.max(0, Math.min(1, t));
        const qx = ax + ex * t, qz = az + ez * t; const dx = pos.x - qx, dz = pos.z - qz; const d = Math.hypot(dx, dz);
        if (d < radius) {
          if (d > 1e-6) { pos.x = qx + dx / d * radius; pos.z = qz + dz / d * radius; }
          else { const nx = -ez, nz = ex; const nl = Math.hypot(nx, nz) || 1; pos.x = qx + nx / nl * radius; pos.z = qz + nz / nl * radius; }
          pushed = true;
        }
      }
      if (!pushed) break;
    }
  }
}

// ---------------------------------------------------------------- behaviours (ported C# scripts)
const B = {};
class Behaviour {
  constructor(scene, o, c) { this.scene = scene; this.o = o; this.c = c; this.d = c.d; this.enabled = !!c.en; }
  get active() { return this.enabled && this.scene.activeInHierarchy(this.o); }
  start() { } update(dt) { } lateUpdate(dt) { }
  audio(ref) { return ref ? this.scene.audioSources.get(ref.ref) : null; }
  myAudio() { const a = this.o.c.find(c => c.t === 'Audio'); return a ? this.scene.audioSources.get(a.pid) : null; }
}
function beh(scene, ref) { return ref ? scene.behaviourByPid.get(ref.ref) : null; }

// GameControllerScript (as modified by the mod: no enemies, no spoop-mode spawns, empty exit handling)
B.GameControllerScript = class extends Behaviour {
  start() {
    const S = this.scene;
    this.player = beh(S, this.d.player);
    this.audioDevice = this.myAudio();
    this.mode = Prefs.get('CurrentMode', 'story');
    this.notebooks = 0; this.failedNotebooks = 0; this.spoopMode = false; this.finaleMode = false; this.exitsReached = 0;
    this.learningActive = false; this.gamePaused = false; this.itemSelected = 0; this.item = [0, 0, 0];
    this.gameOverDelay = 0.5;
    this.schoolMusic = this.audio(this.d.schoolMusic); this.learnMusic = this.audio(this.d.learnMusic);
    const bs = beh(S, this.d.baldiScrpt); if (bs && this.mode === 'endless') bs.endless = true;
    if (this.schoolMusic) this.schoolMusic.Play();
    this.LockMouse();
    this.UpdateNotebookCount();
    this.itemSelected = 0;
    this.warning = S.refObj(this.d.warning);
    this.pauseMenu = S.refObj(this.d.pauseMenu);
    this.UpdateItemName();
  }
  UpdateNotebookCount() {
    const t = this.mode === 'story' ? this.notebooks + '/7 Notebooks' : this.notebooks + ' Notebooks';
    if (this.d.notebookCount) this.scene.ui.setText(this.d.notebookCount.ref, t);
    if (this.notebooks === 7 && this.mode === 'story') this.ActivateFinaleMode();
  }
  CollectNotebook() { this.notebooks++; this.UpdateNotebookCount(); }
  LockMouse() { game.wantLock = true; game.requestLock(); }
  UnlockMouse() { game.wantLock = false; if (document.pointerLockElement) document.exitPointerLock(); }
  PauseGame() { this.UnlockMouse(); this.scene.timeScale = 0; this.gamePaused = true; document.getElementById('touch').classList.add('hidden'); if (this.pauseMenu) this.scene.setActive(this.pauseMenu, true); }
  UnpauseGame() { this.scene.timeScale = 1; this.gamePaused = false; if (game.isTouch) document.getElementById('touch').classList.remove('hidden'); if (this.pauseMenu) this.scene.setActive(this.pauseMenu, false); this.LockMouse(); }
  ExitGame() { game.loadScene('MainMenu'); }
  ActivateSpoopMode() {
    this.spoopMode = true;
    if (this.audioDevice) this.audioDevice.PlayOneShot(this.d.aud_Hang && this.d.aud_Hang.aud);
    if (this.learnMusic) this.learnMusic.Stop();
  }
  ActivateFinaleMode() { this.finaleMode = true; }
  ExitReached() { this.exitsReached++; } // the mod removed everything that used to happen here
  UpdateItemName() { if (this.d.itemText) this.scene.ui.setText(this.d.itemText.ref, 'Nothing'); }
  UpdateItemSelection() {
    const sel = this.scene.ui.compNode(this.d.itemSelect && this.d.itemSelect.ref);
    // item selector frame positions (from the original slot layout)
    const xs = [-85.90919494628906, -47.9, -9.9];
    if (sel) { sel.o.rt.m_AnchoredPosition = [xs[this.itemSelected], sel.o.rt.m_AnchoredPosition[1]]; this.scene.ui.layout(); }
    this.UpdateItemName();
  }
  update(dt) {
    const S = this.scene;
    if (!this.learningActive) {
      if (Input.keyDown('Escape') || Input.touch.pause) {
        Input.touch.pause = false;
        if (!this.gamePaused) this.PauseGame(); else this.UnpauseGame();
      }
      if (Input.keyDown('KeyY') && this.gamePaused) this.ExitGame();
      else if (Input.keyDown('KeyN') && this.gamePaused) this.UnpauseGame();
      if (!this.gamePaused && S.timeScale !== 1) S.timeScale = 1;
      if (S.timeScale !== 0) {
        if (Input.wheel > 0) { this.itemSelected = (this.itemSelected + 2) % 3; this.UpdateItemSelection(); }
        else if (Input.wheel < 0) { this.itemSelected = (this.itemSelected + 1) % 3; this.UpdateItemSelection(); }
        if (Input.keyDown('Digit1')) { this.itemSelected = 0; this.UpdateItemSelection(); }
        else if (Input.keyDown('Digit2')) { this.itemSelected = 1; this.UpdateItemSelection(); }
        else if (Input.keyDown('Digit3')) { this.itemSelected = 2; this.UpdateItemSelection(); }
      }
    } else if (S.timeScale !== 0) S.timeScale = 0;
    const p = this.player;
    if (p && this.warning) {
      if (p.stamina < 0 && !this.warning.a) S.setActive(this.warning, true);
      else if (p.stamina > 0 && this.warning.a) S.setActive(this.warning, false);
    }
    if (this.finaleMode && this.audioDevice && !this.audioDevice.anyPlaying && this.exitsReached === 3 && !this.machineLoop) {
      this.machineLoop = true;
      this.audioDevice.clip = this.d.aud_MachineLoop && this.d.aud_MachineLoop.aud; this.audioDevice.loop = true; this.audioDevice.Play();
    }
  }
};

// PlayerScript (movement, stamina) - CharacterController radius/height from the scene
B.PlayerScript = class extends Behaviour {
  start() {
    const S = this.scene;
    this.gc = beh(S, this.d.gc);
    const cc = this.o.c.find(c => c.t === 'CC') || { r: 2, h: 2.4, c: [0, 0.25, 0] };
    this.cc = cc;
    this.pos = new THREE.Vector3().setFromMatrixPosition(this.o.matrix);
    this.height = this.pos.y;
    const q = new THREE.Quaternion(); this.o.matrix.decompose(tmpV, q, tmpV2);
    this.yaw = new THREE.Euler().setFromQuaternion(q, 'YXZ').y;
    this.stamina = this.d.maxStamina; this.maxStamina = this.d.maxStamina; this.staminaRate = this.d.staminaRate;
    this.walkSpeed = this.d.walkSpeed; this.runSpeed = this.d.runSpeed;
    this.mouseSensitivity = Prefs.get('MouseSensitivity', 2);
    this.gameOver = false; this.velocity = new THREE.Vector3();
    this.fwdS = 0; this.strS = 0;
    this.collider = this.o.c.find(c => c.t === 'Capsule');
    this.triggersInside = new Set();
  }
  update(dt) {
    const S = this.scene;
    if (S.timeScale === 0) { this.velocity.set(0, 0, 0); return; }
    // MouseMove
    const sens = this.mouseSensitivity;
    this.yaw -= THREE.MathUtils.degToRad(Input.mouseDx * 0.1 * sens * S.timeScale);
    this.yaw -= THREE.MathUtils.degToRad(Input.touch.look * sens * 0.25);
    // PlayerMove (Input axes "Forward"/"Strafe" with Unity-style smoothing, sensitivity 3 / gravity 3)
    const rawF = Input.axis('KeyS', 'KeyW') + Input.axis('ArrowDown', 'ArrowUp') + Input.touch.mz;
    const rawS = Input.axis('KeyA', 'KeyD') + Input.axis('ArrowLeft', 'ArrowRight') + Input.touch.mx;
    const tf = Math.max(-1, Math.min(1, rawF)), ts = Math.max(-1, Math.min(1, rawS));
    const smooth = (cur, target) => {
      if (target === 0) { const s = Math.sign(cur); cur -= s * 3 * dt; if (Math.sign(cur) !== s) cur = 0; return cur; }
      if (Math.sign(cur) !== Math.sign(target) && cur !== 0) cur = 0;
      return cur + (target - cur) * Math.min(1, 3 * dt * 2) || target * 3 * dt;
    };
    this.fwdS = Math.abs(tf) > 0 && Input.touch.mz !== 0 ? tf : smooth(this.fwdS, tf);
    this.strS = Math.abs(ts) > 0 && Input.touch.mx !== 0 ? ts : smooth(this.strS, ts);
    const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const v0 = forward.clone().multiplyScalar(this.fwdS), v1 = right.clone().multiplyScalar(this.strS);
    const running = Input.key('ShiftLeft') || Input.key('ShiftRight') || Input.touch.run;
    let speed = this.walkSpeed, sensitivity = 1;
    if (this.stamina > 0 && running) speed = this.runSpeed;
    else if (Input.touch.mx || Input.touch.mz) sensitivity = Math.min(1, Math.hypot(Input.touch.mx, Input.touch.mz));
    const dir = v0.add(v1);
    const move = dir.lengthSq() > 0 ? dir.normalize().multiplyScalar(speed * dt * sensitivity) : new THREE.Vector3();
    const before = this.pos.clone();
    const r = this.cc.r, y0 = this.pos.y + this.cc.c[1] - this.cc.h / 2, y1 = this.pos.y + this.cc.c[1] + this.cc.h / 2;
    moveCharacter(S, this.pos, move, r, y0 + 0.3, y1, this.collider && this.collider.collider);
    this.pos.y = this.height;
    this.velocity.copy(this.pos).sub(before).divideScalar(dt || 1);
    // StaminaCheck
    if (this.velocity.length() > 0.1) {
      if (running && this.stamina > 0) this.stamina -= this.staminaRate * dt;
      if (this.stamina < 0 && this.stamina > -5) this.stamina = -5;
    } else if (this.stamina < this.maxStamina) this.stamina += this.staminaRate * dt;
    if (this.d.staminaBar) S.ui.setSliderValue(this.d.staminaBar.ref, this.stamina / this.maxStamina * 100);
    // write back transform
    const m = new THREE.Matrix4().compose(this.pos, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, this.yaw, 0, 'YXZ')), new THREE.Vector3(1, 1, 1));
    this.o.matrix.copy(m);
    if (this.collider && this.collider.collider) this.collider.collider.updateMatrix();
    // triggers (OnTriggerEnter / Stay / Exit for every MonoBehaviour on trigger objects)
    const inside = new Set();
    const ry0 = this.pos.y + this.cc.c[1] - this.cc.h / 2, ry1 = this.pos.y + this.cc.c[1] + this.cc.h / 2;
    for (const col of S.colliders) {
      if (!col.trigger || !col.active || !col.enabled || col.o === this.o) continue;
      if (col.overlapsPlayer(this.pos, r, ry0, ry1)) inside.add(col);
    }
    for (const col of inside) {
      const bs = S.behavioursOf(col.o);
      if (!this.triggersInside.has(col)) bs.forEach(b => b.active && b.onTriggerEnter && b.onTriggerEnter(this));
      bs.forEach(b => b.active && b.onTriggerStay && b.onTriggerStay(this));
    }
    for (const col of this.triggersInside) if (!inside.has(col)) S.behavioursOf(col.o).forEach(b => b.active && b.onTriggerExit && b.onTriggerExit(this));
    this.triggersInside = inside;
  }
  ResetGuilt() { }
};
B.PlayerScript.prototype.tag = 'Player';

// CameraScript: follows the player with the scene offset; "Look Behind" (Space)
B.CameraScript = class extends Behaviour {
  start() {
    this.ps = beh(this.scene, this.d.ps);
    const pp = this.ps ? this.ps.pos : new THREE.Vector3();
    this.offset = new THREE.Vector3().setFromMatrixPosition(this.o.matrix).sub(pp);
    this.lookBehind = 0;
  }
  lateUpdate() {
    if (!this.ps) return;
    this.lookBehind = (Input.key('Space') || Input.touch.back) ? Math.PI : 0;
    const cam = this.scene.camera;
    cam.position.copy(this.ps.pos).add(this.offset);
    cam.quaternion.setFromEuler(new THREE.Euler(0, this.ps.yaw + this.lookBehind, 0, 'YXZ'));
    this.o.matrix.compose(cam.position, cam.quaternion, new THREE.Vector3(1, 1, 1));
  }
};

// NotebookScript (the mod removed the math game: clicking a notebook just collects it)
B.NotebookScript = class extends Behaviour {
  start() {
    this.gc = beh(this.scene, this.d.gc); this.up = true; this.respawnTime = 0;
    this.playerT = this.scene.refObj(this.d.player);
    this.audioDevice = this.audio(this.d.audioDevice);
    this.col = this.scene.colliders.find(c => c.o === this.o);
  }
  pos() { return new THREE.Vector3().setFromMatrixPosition(this.o.matrix); }
  update(dt) {
    const S = this.scene, gc = this.gc;
    const ppos = gc.player.pos;
    if (gc.mode === 'endless') {
      if (this.respawnTime > 0) {
        if (this.pos().distanceTo(ppos) > 60) this.respawnTime -= dt;
      } else if (!this.up) {
        const p = this.pos(); S.moveObj(this.o, new THREE.Vector3(p.x, 4, p.z));
        this.up = true; if (this.audioDevice) this.audioDevice.Play();
      }
    }
    if (S.clicked && S.timeScale !== 0) {
      const hit = S.clickHit;
      if (hit && hit.col.o.tag === 'Notebook' && hit.col.o === this.o && ppos.distanceTo(this.pos()) < this.d.openingDistance) {
        const p = this.pos(); S.moveObj(this.o, new THREE.Vector3(p.x, -20, p.z));
        this.up = false; this.respawnTime = 120;
        gc.CollectNotebook();
        if (gc.notebooks === 2) gc.ActivateSpoopMode();
        if (gc.player.stamina <= 100) gc.player.stamina = 100;
      }
    }
  }
};

// DoorScript (classroom doors)
B.DoorScript = class extends Behaviour {
  start() {
    const S = this.scene;
    this.myAudio_ = this.myAudio();
    this.barrier = S.collidersFor(this.d.barrier && this.d.barrier.ref);
    this.invisibleBarrier = S.collidersFor(this.d.invisibleBarrier && this.d.invisibleBarrier.ref);
    this.trigger = S.collidersFor(this.d.trigger && this.d.trigger.ref);
    this.playerT = S.refObj(this.d.player);
    this.bDoorOpen = false; this.bDoorLocked = false; this.openTime = 0; this.lockTime = this.d.lockTime || 0; this.silentOpens = this.d.silentOpens || 0;
  }
  update(dt) {
    const S = this.scene;
    if (this.lockTime > 0) this.lockTime -= dt; else if (this.bDoorLocked) this.bDoorLocked = false;
    if (this.openTime > 0) this.openTime -= dt;
    if (!(this.openTime > 0) && this.bDoorOpen) {
      if (this.barrier) this.barrier.enabled = true; if (this.invisibleBarrier) this.invisibleBarrier.enabled = true;
      this.bDoorOpen = false;
      S.setMaterial(this.d.inside, this.d.closed); S.setMaterial(this.d.outside, this.d.closed);
      if (this.silentOpens <= 0 && this.myAudio_) this.myAudio_.PlayOneShot(this.d.doorClose && this.d.doorClose.aud, 1);
    }
    if (S.clicked && S.timeScale !== 0 && S.clickHit && this.trigger && S.clickHit.col === this.trigger) {
      const pp = S.gc.player.pos; const dp = new THREE.Vector3().setFromMatrixPosition(this.o.matrix);
      if (pp.distanceTo(dp) < this.d.openingDistance && !this.bDoorLocked) {
        this.OpenDoor();
        if (this.silentOpens > 0) this.silentOpens--;
      }
    }
  }
  OpenDoor() {
    const S = this.scene;
    if (this.silentOpens <= 0 && !this.bDoorOpen && this.myAudio_) this.myAudio_.PlayOneShot(this.d.doorOpen && this.d.doorOpen.aud, 1);
    if (this.barrier) this.barrier.enabled = false; if (this.invisibleBarrier) this.invisibleBarrier.enabled = false;
    this.bDoorOpen = true;
    S.setMaterial(this.d.inside, this.d.open); S.setMaterial(this.d.outside, this.d.open);
    this.openTime = 3;
  }
};

// SwingingDoorScript (hall doors; the mod made them unlock from the start: requirement is notebooks >= 0)
B.SwingingDoorScript = class extends Behaviour {
  start() {
    const S = this.scene;
    this.gc = beh(S, this.d.gc); this.myAudio_ = this.myAudio();
    this.barrier = S.collidersFor(this.d.barrier && this.d.barrier.ref);
    this.obstacle = S.refObj(this.d.obstacle);
    this.bDoorOpen = false; this.bDoorLocked = true; this.requirementMet = false; this.openTime = 0; this.lockTime = 0;
  }
  update(dt) {
    if (!this.requirementMet && this.gc.notebooks >= 0) { this.requirementMet = true; this.UnlockDoor(); }
    if (this.openTime > 0) this.openTime -= dt;
    if (this.lockTime > 0) this.lockTime -= dt; else if (this.bDoorLocked && this.requirementMet) this.UnlockDoor();
    if (!(this.openTime > 0) && this.bDoorOpen && !this.bDoorLocked) {
      this.bDoorOpen = false;
      this.scene.setMaterial(this.d.inside, this.d.closed); this.scene.setMaterial(this.d.outside, this.d.closed);
    }
  }
  onTriggerStay(p) {
    if (this.bDoorLocked) return;
    this.bDoorOpen = true;
    this.scene.setMaterial(this.d.inside, this.d.open); this.scene.setMaterial(this.d.outside, this.d.open);
    this.openTime = 2;
  }
  onTriggerEnter(p) {
    if (this.gc.notebooks < 2) return; // (player tag) - the mod keeps this check
    if (this.bDoorLocked) return;
    if (this.myAudio_) this.myAudio_.PlayOneShot(this.d.doorOpen && this.d.doorOpen.aud, 1);
  }
  LockDoor(t) { if (this.barrier) this.barrier.enabled = true; if (this.obstacle) this.scene.setActive(this.obstacle, true); this.bDoorLocked = true; this.lockTime = t; this.scene.setMaterial(this.d.inside, this.d.locked); this.scene.setMaterial(this.d.outside, this.d.locked); }
  UnlockDoor() { if (this.barrier) this.barrier.enabled = false; if (this.obstacle) this.scene.setActive(this.obstacle, false); this.bDoorLocked = false; this.scene.setMaterial(this.d.inside, this.d.closed); this.scene.setMaterial(this.d.outside, this.d.closed); }
};

B.DarkDoorScript = class extends Behaviour {
  start() { this.door = beh(this.scene, this.d.door); this.last = null; }
  update() {
    if (!this.door) return;
    const m = this.door.bDoorOpen ? this.d.lightDoo60 : this.door.bDoorLocked ? this.d.lightDooLock : this.d.lightDoo0;
    if (m !== this.last) { this.scene.setMaterial(this.d.mesh, m); this.last = m; }
  }
};

// EntranceScript / NearExitTriggerScript / ExitTriggerScript / NeedMoreScript
B.EntranceScript = class extends Behaviour {
  start() { this.gc = beh(this.scene, this.d.gc); }
  Lower() {
    const p = new THREE.Vector3().setFromMatrixPosition(this.o.matrix); p.y -= 10; this.scene.moveObj(this.o, p);
    if (this.gc.finaleMode && this.d.wall) this.scene.setMaterial(this.d.wall, this.d.map);
  }
  Raise() { const p = new THREE.Vector3().setFromMatrixPosition(this.o.matrix); p.y += 10; this.scene.moveObj(this.o, p); }
};
B.NearExitTriggerScript = class extends Behaviour {
  start() { this.gc = beh(this.scene, this.d.gc); this.es = beh(this.scene, this.d.es); }
  onTriggerEnter(p) {
    if (this.gc.exitsReached < 3 && this.gc.finaleMode) { this.gc.ExitReached(); if (this.es) this.es.Lower(); }
  }
};
B.ExitTriggerScript = class extends Behaviour {
  start() { this.gc = beh(this.scene, this.d.gc); }
  onTriggerEnter(p) { if (this.gc.notebooks >= 7) game.loadScene('Results'); }
};
B.NeedMoreScript = class extends Behaviour {
  start() { this.gc = beh(this.scene, this.d.gc); this.audioDevice = this.audio(this.d.audioDevice); }
  onTriggerEnter(p) { if (this.gc.notebooks < 2 && this.audioDevice) this.audioDevice.PlayOneShot(this.d.baldiDoor && this.d.baldiDoor.aud, 1); }
};
B.TapePlayerScript = class extends Behaviour { };

// Billboard: face the camera every frame
B.Billboard = class extends Behaviour {
  lateUpdate() {
    const r = this.scene.renderObjs.get(this.o.id); if (!r) return;
    const p = new THREE.Vector3(), s = new THREE.Vector3(), q = new THREE.Quaternion();
    this.o.matrix.decompose(p, q, s);
    r.group.matrix.compose(p, this.scene.camera.quaternion, s);
  }
};
B.PickupAnimationScript = class extends Behaviour {
  start() { this.parent = this.scene.byId.get(this.o.p); }
  update(dt) { // localPosition = (0, sin(Time.frameCount deg)/2 + 1, 0)
    if (!this.parent) return;
    const pp = new THREE.Vector3().setFromMatrixPosition(this.parent.matrix);
    const fc = game.frameCount;
    this.o.matrix.elements[12] = pp.x; this.o.matrix.elements[13] = pp.y + Math.sin(fc * 0.017453292) / 2 + 1; this.o.matrix.elements[14] = pp.z;
  }
};

// AudioSource-only scripts that play on trigger
B.Script = class extends Behaviour {
  start() { this.audioDevice = this.audio(this.d.audioDevice); this.played = false; }
  onTriggerEnter(p) { if (!this.played && this.audioDevice) { this.audioDevice.Play(); this.played = true; } }
  update() { if (this.played && this.audioDevice && !this.audioDevice.isPlaying && this.audioDevice.startedAt) { this.played = false; game.loadScene('MainMenu'); } }
};

// Menus
B.WarningScreenScript = class extends Behaviour {
  update() { if (Input.anyDown || Input.touch.tap || this.scene.clickedAnywhere) game.loadScene('MainMenu'); }
};
B.MenuController = class extends Behaviour {
  update() {
    if (Input.keyDown('Escape') && this.d.back) {
      const b = this.scene.refObj(this.d.back); if (b) { this.scene.setActive(b, true); this.scene.setActive(this.o, false); }
    }
  }
};
B.StartButton = class extends Behaviour {
  StartGame() {
    Prefs.set('CurrentMode', this.d.currentMode ? 'endless' : 'story');
    game.loadScene('School', true);
  }
};
B.ExitButtonScript = class extends Behaviour { ExitGame() { game.quit(); } };
B.SecretScript = class extends Behaviour { LoadScene() { game.loadScene('Secret'); } };
B.EndlessTextScript = class extends Behaviour {
  start() { const pid = this.o.c.find(c => c.cls === 'TextMeshProUGUI' || c.cls === 'Text'); if (pid) this.scene.ui.setText(pid.pid, this.scene.ui.getText(pid.pid) + '\nHigh Score: ' + Prefs.get('HighBooks', 0) + ' Notebooks'); }
};
B.OptionsManager = class extends Behaviour {
  start() {
    const S = this.scene;
    if (Prefs.has('OptionsSet')) {
      if (this.d.slider) S.ui.setSliderValue(this.d.slider.ref, Prefs.get('MouseSensitivity', 2));
    } else {
      Prefs.set('OptionsSet', 1); Prefs.set('MouseSensitivity', 2);
      if (this.d.slider) S.ui.setSliderValue(this.d.slider.ref, 2);
    }
  }
};
B.YouWonScript = class extends Behaviour {
  start() { this.delay = 10; }
  update(dt) { this.delay -= dt; if (this.delay <= 0 && !this.done) { this.done = true; game.loadScene('Secret'); } }
};
B.ScoreScript = class extends Behaviour {
  start() {
    if (Prefs.get('CurrentMode', 'story') === 'endless') {
      const st = this.scene.refObj(this.d.scoreText); if (st) this.scene.setActive(st, true);
      if (this.d.text) this.scene.ui.setText(this.d.text.ref, 'Score:\n' + Prefs.get('CurrentBooks', 0) + ' Notebooks');
    }
  }
};
B.GameOverScript = class extends Behaviour {
  start() {
    this.delay = 5; this.chance = rand(1, 99);
    const img = this.o.c.find(c => c.cls === 'Image');
    const imgs = this.d.images || [];
    const spr = this.chance < 98 ? imgs[roundToInt(rand(0, 4))] : this.d.rare;
    if (img && spr && spr.spr) this.scene.ui.setSprite(img.pid, spr.spr);
    this.audioDevice = this.myAudio();
  }
  update(dt) {
    this.delay -= dt;
    if (this.delay <= 0) {
      if (this.chance < 98) { if (!this.done) { this.done = true; game.loadScene('MainMenu'); } return; }
      const n = this.scene.ui.nodes.get(this.o.id); if (n) { n.extraScale = 5; this.scene.ui.layout(); }
      if (this.audioDevice && !this.audioDevice.isPlaying) this.audioDevice.Play();
      if (this.delay <= -5 && !this.done) { this.done = true; game.loadScene('MainMenu'); }
    }
  }
};
B.PauseMenuScript = class extends Behaviour { };

// ---------------------------------------------------------------- Game (scene manager + loop)
const game = {
  scene: null, wantLock: false, last: performance.now(), loadingScene: false,
  requestLock() {
    if (this.isTouch) return;
    if (this.wantLock && !document.pointerLockElement && this.scene && this.scene.name !== 'MainMenu') {
      try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => { }); } catch (e) { }
    }
  },
  quit() {
    document.getElementById('quit').classList.remove('hidden');
  },
  async loadScene(name, showLoad) {
    if (this.loadingScene) return;
    this.loadingScene = true;
    const loadEl = document.getElementById('loading');
    if (showLoad) loadEl.classList.remove('hidden');
    if (this.scene) {
      for (const s of this.scene.audioSources.values()) s.stopAll();
      this.scene.three.traverse(o => { if (o.geometry) o.geometry.dispose(); });
    }
    const uiRoot = document.getElementById('ui'); uiRoot.innerHTML = '';
    const data = await loadLevel(name);
    const S = new Scene(data);
    S.build();
    S.ui = new UIManager(uiRoot, S);
    S.invokeCalls = (calls, node) => invokeCalls(S, calls, node);
    S.onSlider = (node) => { if (node.o.n === 'TurnSlider' || node.o.n.includes('Slider')) Prefs.set('MouseSensitivity', node.slider.d.m_Value); };
    S.onHover = () => { };
    S.ui.build();
    // behaviours
    S.behaviourByPid = new Map(); S.behavioursByObj = new Map();
    for (const o of S.objects) for (const c of o.c) {
      if (c.t !== 'MB') continue;
      const K = B[c.cls]; if (!K) continue;
      const b = new K(S, o, c);
      S.behaviours.push(b); S.behaviourByPid.set(c.pid, b);
      if (!S.behavioursByObj.has(o.id)) S.behavioursByObj.set(o.id, []);
      S.behavioursByObj.get(o.id).push(b);
    }
    S.behavioursOf = (o) => S.behavioursByObj.get(o.id) || [];
    S.gc = S.behaviours.find(b => b instanceof B.GameControllerScript);
    // sliders initial
    for (const n of S.ui.nodes.values()) if (n.slider) S.ui.updateSlider(n);
    // Toggle graphics initial
    for (const n of S.ui.nodes.values()) if (n.button && n.button.cls === 'Toggle') { const g = n.button.d.graphic && S.ui.byComp.get(n.button.d.graphic.ref); if (g) g.node.el.style.visibility = n.button.d.m_IsOn ? 'visible' : 'hidden'; }
    // Start(): player first so others can read it
    const order = (b) => b instanceof B.PlayerScript ? 0 : b instanceof B.GameControllerScript ? 1 : 2;
    [...S.behaviours].sort((a, b) => order(a) - order(b)).forEach(b => { if (b.active || b.o.a !== undefined) try { if (S.activeInHierarchy(b.o)) b.start(); else b.lateStart = true; } catch (e) { console.error(b.c.cls, e); } });
    this.scene = S;
    resize();
    // playOnAwake audio
    for (const [pid, s] of S.audioSources) if (s.c.poa && s.c.en && S.activeInHierarchy(s.obj) && s.clip) s.Play();
    document.body.dataset.scene = name;
    const is3D = S.camObj && S.objects.some(o => o.mesh || o.sr);
    canvas.style.visibility = is3D ? 'visible' : 'hidden';
    if (showLoad) setTimeout(() => loadEl.classList.add('hidden'), 400); else loadEl.classList.add('hidden');
    document.getElementById('touch').classList.toggle('hidden', !(this.isTouch && S.gc));
    if (name === 'MainMenu' || !S.gc) { this.wantLock = false; if (document.pointerLockElement) document.exitPointerLock(); }
    this.loadingScene = false;
  },
  frame(now) {
    const dtReal = Math.min(0.1, (now - this.last) / 1000); this.last = now;
    const S = this.scene;
    this.frameCount = (this.frameCount || 0) + 1;
    if (S && !this.loadingScene) {
      const dt = dtReal * S.timeScale;
      S.time += dt;
      // click handling (Input.GetMouseButtonDown(0) + raycast from screen centre)
      S.clicked = (Input.mouseDown.has(0) && (document.pointerLockElement || this.isTouch || !S.gc)) || Input.touch.tap;
      S.clickHit = S.clicked && S.gc ? S.raycastCenter() : null;
      S.clickedAnywhere = Input.mouseDown.has(0) || Input.touch.tap;
      for (const b of S.behaviours) {
        if (b.lateStart && S.activeInHierarchy(b.o)) { b.lateStart = false; b.start(); }
        if (!b.lateStart && b.active) try { b.update(dt); } catch (e) { console.error(b.c.cls, e); b.enabled = false; }
        if (this.scene !== S) break;
      }
      if (this.scene === S) {
        for (const b of S.behaviours) if (!b.lateStart && b.active) b.lateUpdate(dt);
        if (S.sky) S.sky.position.copy(S.camera.position);
        S.listener.copy(S.camera.position);
        for (const a of S.audioSources.values()) if (a.spatial > 0) a.updateGain();
        if (canvas.style.visibility !== 'hidden') renderer.render(S.three, S.camera);
      }
    }
    Input.end();
    requestAnimationFrame(t => this.frame(t));
  },
};
window.__game = game; window.__input = Input;

function invokeCalls(S, calls, node) {
  for (const call of calls) {
    const target = call.m_Target && call.m_Target.ref;
    const method = call.m_MethodName; const args = call.m_Arguments || {};
    const go = S.byId.get(target);
    if (go && method === 'SetActive') { S.setActive(go, !!args.m_BoolArgument); if (args.m_BoolArgument) { S.behavioursOf(go).forEach(b => { if (b.lateStart) { b.lateStart = false; b.start(); } }); } continue; }
    const b = S.behaviourByPid.get(target);
    if (b && typeof b[method] === 'function') { b[method](args.m_BoolArgument, args.m_StringArgument); continue; }
    if (method === 'ExitGame') { game.quit(); continue; }
    if (method === 'LoadScene') { game.loadScene(args.m_StringArgument); continue; }
    console.log('unhandled UI call', method, target);
  }
}

// ---------------------------------------------------------------- pointer / touch input
canvas.addEventListener('mousedown', e => { audio.ensure(); Input.mouseDown.add(e.button); game.requestLock(); });
document.getElementById('ui').addEventListener('mousedown', e => { audio.ensure(); if (e.target === e.currentTarget || !e.target.closest('.uclick')) { Input.mouseDown.add(e.button); game.requestLock(); } });
window.addEventListener('mousemove', e => { if (document.pointerLockElement) Input.mouseDx += e.movementX; });
window.addEventListener('wheel', e => { Input.wheel += -Math.sign(e.deltaY); }, { passive: true });
document.addEventListener('pointerlockchange', () => {
  const S = game.scene;
  if (!document.pointerLockElement && game.wantLock && S && S.gc && !S.gc.gamePaused && !game.isTouch) S.gc.PauseGame();
});
document.addEventListener('contextmenu', e => e.preventDefault());

game.isTouch = matchMedia('(pointer: coarse)').matches || ('ontouchstart' in window && navigator.maxTouchPoints > 0);
(function setupTouch() {
  const T = Input.touch;
  const stick = document.getElementById('stick'), knob = document.getElementById('knob');
  let stickId = null, sx = 0, sy = 0, lookId = null, lx = 0, ly = 0, lookMoved = 0, lookStart = 0;
  const area = document.getElementById('touch');
  area.addEventListener('touchstart', e => {
    audio.ensure();
    for (const t of e.changedTouches) {
      const btn = t.target.closest('[data-btn]');
      if (btn) {
        const b = btn.dataset.btn;
        if (b === 'run') { T.run = !T.run; btn.classList.toggle('on', T.run); }
        if (b === 'back') { T.back = true; btn.dataset.tid = t.identifier; }
        if (b === 'pause') { T.pause = true; }
        if (b === 'use') { T.tap = true; }
        continue;
      }
      if (t.clientX < window.innerWidth * 0.4 && stickId === null) {
        stickId = t.identifier; sx = t.clientX; sy = t.clientY;
        stick.style.left = (sx - 60) + 'px'; stick.style.top = (sy - 60) + 'px'; stick.classList.add('on');
        knob.style.transform = 'translate(0px,0px)';
      } else if (lookId === null) { lookId = t.identifier; lx = t.clientX; ly = t.clientY; lookMoved = 0; lookStart = performance.now(); }
    }
    e.preventDefault();
  }, { passive: false });
  area.addEventListener('touchmove', e => {
    for (const t of e.changedTouches) {
      if (t.identifier === stickId) {
        let dx = t.clientX - sx, dy = t.clientY - sy; const L = Math.hypot(dx, dy), R = 50;
        if (L > R) { dx = dx / L * R; dy = dy / L * R; }
        knob.style.transform = `translate(${dx}px,${dy}px)`;
        T.mx = dx / R; T.mz = -dy / R;
      } else if (t.identifier === lookId) {
        const dx = t.clientX - lx; lx = t.clientX; ly = t.clientY; T.look += dx; lookMoved += Math.abs(dx);
      }
    }
    e.preventDefault();
  }, { passive: false });
  const end = e => {
    for (const t of e.changedTouches) {
      if (t.identifier === stickId) { stickId = null; T.mx = 0; T.mz = 0; stick.classList.remove('on'); }
      else if (t.identifier === lookId) { lookId = null; if (lookMoved < 12 && performance.now() - lookStart < 350) T.tap = true; }
      const bb = document.querySelector('[data-btn="back"]'); if (bb && bb.dataset.tid == t.identifier) { T.back = false; delete bb.dataset.tid; }
    }
  };
  area.addEventListener('touchend', end); area.addEventListener('touchcancel', end);
})();
document.getElementById('quit').addEventListener('click', () => document.getElementById('quit').classList.add('hidden'));

// ---------------------------------------------------------------- boot
(async function boot() {
  const bar = document.getElementById('bar');
  try {
    COMMON = await loadJSON('data/common.json');
    bar.style.width = '30%';
    const names = ['Warning', 'MainMenu', 'School'];
    let i = 0;
    for (const n of names) { levelCache.set(n, await loadJSON('data/' + n + '.json')); bar.style.width = (30 + (++i) * 20) + '%'; }
    // warm textures used by the school so the first load is smooth
    await game.loadScene('Warning');
    document.getElementById('boot').classList.add('hidden');
    requestAnimationFrame(t => { game.last = t; game.frame(t); });
  } catch (e) {
    console.error(e);
    document.querySelector('#boot div').textContent = 'Failed to load: ' + e.message;
  }
})();
