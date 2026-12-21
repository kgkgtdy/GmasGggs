// THE PORTAL MISSED MY CLICKY - web port engine.
// Loads the mod's real exported scenes, textures, sounds, animations and baked NavMesh.
// Engine base is the one used for the It's All Gone port; mod.js re-implements this mod's C# scripts.
import * as THREE from 'three';
import { mergeGeometries } from './BufferGeometryUtils.js';
import { UIManager, spriteCSS } from './ui.js';

THREE.ColorManagement.enabled = false; // Unity 2019 project uses gamma colour space

// ---------------------------------------------------------------- prefs (PlayerPrefs)
const Prefs = {
  get(k, d) { const v = localStorage.getItem('tpm_' + k); return v === null ? d : JSON.parse(v); },
  set(k, v) { localStorage.setItem('tpm_' + k, JSON.stringify(v)); },
  has(k) { return localStorage.getItem('tpm_' + k) !== null; },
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
      this.master = this.ctx.createGain(); this.filter = this.ctx.createBiquadFilter(); this.filter.type = 'lowpass'; this.filter.frequency.value = 22000;
      this.master.connect(this.filter); this.filter.connect(this.ctx.destination);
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
    if (!this.gain) {
      this.gain = audio.ctx.createGain(); this.an = audio.ctx.createAnalyser(); this.an.fftSize = 1024; this.an.smoothingTimeConstant = 0;
      this.gain.connect(this.an); this.an.connect(audio.master);
    }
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
    this.gain.gain.value = this.mute ? 0 : v;
  }
  // AudioSource.GetOutputData -> RMS of what this source is putting out right now
  rms() {
    if (!this.an || !this.anyPlaying) return 0;
    const b = this.buf || (this.buf = new Float32Array(this.an.fftSize)); this.an.getFloatTimeDomainData(b);
    let s = 0; for (let i = 0; i < b.length; i++) s += b[i] * b[i];
    return Math.sqrt(s / b.length);
  }
  setPitch(p) { this.pitch = p; if (this.node) this.node.playbackRate.value = p; }
  Pause() { if (this.node && !this.paused) { this.pauseAt = audio.ctx.currentTime - this.startedAt; this.Stop(); this.paused = true; } }
  UnPause() { if (this.paused) { this.paused = false; this.Play(this.pauseAt); } }
  get isPlaying() {
    if (this.pending) return true;
    if (this.node && (this.loop || audio.ctx.currentTime - this.startedAt < this.dur)) return true;
    return false;
  }
  get anyPlaying() { return this.isPlaying || this.shots.size > 0 || this.queued > 0; }
  async Play(offset = 0) {
    this.Stop();
    const f = this.clip; if (!f) return;
    const token = this.token = {}; this.pending = true;
    const b = await audio.load(f); if (token !== this.token) return; this.pending = false; if (!b) return;
    const n = audio.ctx.createBufferSource(); n.buffer = b; n.loop = this.loop; n.playbackRate.value = this.pitch;
    n.connect(this.out()); n.start(0, offset % b.duration);
    this.node = n; this.startedAt = audio.ctx.currentTime - offset; this.dur = b.duration / this.pitch;
    n.onended = () => { if (this.node === n) this.node = null; };
  }
  Stop() { this.token = null; this.pending = false; this.paused = false; if (this.node) { try { this.node.stop(); } catch (e) { } this.node = null; } }
  async PlayOneShot(f, vol = 1) {
    if (!f) return;
    this.queued = (this.queued || 0) + 1;
    const b = await audio.load(f); this.queued--; if (!b) return;
    const n = audio.ctx.createBufferSource(); n.buffer = b; n.playbackRate.value = this.pitch;
    const g = audio.ctx.createGain(); g.gain.value = vol; n.connect(g); g.connect(this.out());
    n.start(); this.shots.add(n); n.onended = () => this.shots.delete(n);
  }
  stopAll() { this.Stop(); for (const s of this.shots) { try { s.stop(); } catch (e) { } } this.shots.clear(); }
}

// ---------------------------------------------------------------- input
const Input = {
  keys: new Set(), held: new Set(), down: new Set(), mouseDown: new Set(), mouseDx: 0, wheel: 0, anyDown: false,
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
    this.listener = new THREE.Vector3(); this.sprGeo = new Map();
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
    const DYN = ['NotebookScript', 'PickupScript', 'Billboard', 'PickupAnimationScript', 'TapePlayerScript', 'EntranceScript', 'SpriteRendererSpin', 'SpriteSeizure', 'SpriteRendererSkew', 'BsodaSparyScript'];
    for (const o of this.objects) {
      for (const c of o.c) {
        if (c.t === 'Agent' || c.t === 'Animator') markTree(o);
        if (c.t !== 'MB') continue;
        if (DYN.includes(c.cls)) markTree(o);
        if (['DoorScript', 'SwingingDoorScript'].includes(c.cls)) {
          for (const f of ['inside', 'outside', 'obstacle']) { const t = this.refObj(c.d[f]); if (t) markTree(t); }
        }
        if (c.cls === 'EntranceScript') { const t = this.refObj(c.d.wall); if (t) dyn.add(t.id); }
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
    this.ambLight = new THREE.AmbientLight(new THREE.Color(amb.r, amb.g, amb.b), Math.PI); this.three.add(this.ambLight);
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
  setMaterial(rendererRef, matRef) {
    const o = this.refObj(rendererRef); if (!o || !matRef || !matRef.mat) return;
    const r = this.renderObjs.get(o.id); if (!r) return;
    const mat = this.getMat(matRef.mat);
    r.meshes.forEach(m => m.material = mat);
  }
  setWorld(o, M) { // move/rotate an object and its whole hierarchy (what assigning to a Transform does)
    const delta = M.clone().multiply(o.matrix.clone().invert());
    for (const x of this.descendants(o)) {
      if (x === o) x.matrix.copy(M); else x.matrix.premultiply(delta);
      const r = this.renderObjs.get(x.id); if (r) r.group.matrix.copy(x.matrix);
      if (x.cols) for (const col of x.cols) col.updateMatrix();
    }
  }
  setSprite(o, spr) { // SpriteRenderer.sprite = ...
    const r = this.renderObjs.get(o.id); if (!r || !r.sprite || !spr) return;
    const key = spr.tex + ':' + spr.r.join();
    if (r.sprKey === key) return; r.sprKey = key;
    let g = this.sprGeo.get(key);
    if (!g) {
      const w = spr.r[2] / spr.ppu, h = spr.r[3] / spr.ppu;
      g = new THREE.PlaneGeometry(w, h); g.translate((0.5 - spr.pv[0]) * w, (0.5 - spr.pv[1]) * h, 0);
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (spr.r[0] + uv.getX(i) * spr.r[2]) / spr.tw, (spr.r[1] + uv.getY(i) * spr.r[3]) / spr.th);
      this.sprGeo.set(key, g);
    }
    r.sprite.geometry = g; r.sprite.material.map = getTexture(spr.tex, COMMON.tex[spr.tex]);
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
        if (col) { this.colliders.push(col); c.collider = col; (o.cols || (o.cols = [])).push(col); }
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


// ---------------------------------------------------------------- math helpers (three space = Unity with z mirrored)
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const Q = () => new THREE.Quaternion();
const D2R = Math.PI / 180;
const posOf = (o) => V().setFromMatrixPosition(o.matrix);
const trs = (o) => { const p = V(), q = Q(), s = V(); o.matrix.decompose(p, q, s); return { p, q, s }; };
const compose = (p, q, s) => new THREE.Matrix4().compose(p, q, s);
const yawQ = (yaw) => Q().setFromEuler(new THREE.Euler(0, yaw, 0, 'YXZ'));
const unityEuler = (x, y, z) => Q().setFromEuler(new THREE.Euler(-x * D2R, -y * D2R, z * D2R, 'YXZ'));
const forwardOf = (q) => V(0, 0, -1).applyQuaternion(q);
const rint = (a, b) => roundToInt(rand(a, b));
const clamp01 = (t) => Math.max(0, Math.min(1, t));
const smooth = (t) => t * t * (3 - 2 * t);
const smoother = (t) => { t = clamp01(t); return t * t * t * (t * (t * 6 - 15) + 10); };
const dB = (a) => 20 * Math.log10(Math.max(a, 1e-5));

// ---------------------------------------------------------------- NavMesh (the game's own baked polygons, rasterised)
const NAV = {
  cell: 0.5,
  build(polys) {
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
    for (const p of polys) for (const v of p) { x0 = Math.min(x0, v[0]); z0 = Math.min(z0, v[2]); x1 = Math.max(x1, v[0]); z1 = Math.max(z1, v[2]); }
    const c = this.cell; this.x0 = x0 - c; this.z0 = z0 - c;
    const W = this.W = Math.ceil((x1 - this.x0) / c) + 2, H = this.H = Math.ceil((z1 - this.z0) / c) + 2;
    this.grid = new Uint8Array(W * H); this.block = new Uint8Array(W * H);
    for (const p of polys) {
      const zs = p.map(v => v[2]);
      const j0 = Math.floor((Math.min(...zs) - this.z0) / c), j1 = Math.ceil((Math.max(...zs) - this.z0) / c);
      for (let j = j0; j <= j1; j++) {
        const z = this.z0 + (j + 0.5) * c; const xs = [];
        for (let i = 0; i < p.length; i++) {
          const a = p[i], b = p[(i + 1) % p.length];
          if ((a[2] <= z && b[2] >= z) || (b[2] <= z && a[2] >= z)) if (a[2] !== b[2]) xs.push(a[0] + (b[0] - a[0]) * (z - a[2]) / (b[2] - a[2]));
        }
        if (xs.length < 2) continue;
        const i0 = Math.floor((Math.min(...xs) - this.x0) / c), i1 = Math.floor((Math.max(...xs) - this.x0 - 1e-3) / c);
        for (let i = i0; i <= i1; i++) this.grid[j * W + i] = 1;
      }
    }
  },
  ok(i, j) { if (i < 0 || j < 0 || i >= this.W || j >= this.H) return false; const k = j * this.W + i; return this.grid[k] === 1 && this.block[k] === 0; },
  toCell(p) { return [Math.floor((p.x - this.x0) / this.cell), Math.floor((p.z - this.z0) / this.cell)]; },
  center(i, j, y = 0) { return V(this.x0 + (i + 0.5) * this.cell, y, this.z0 + (j + 0.5) * this.cell); },
  nearest(p) {
    const [i, j] = this.toCell(p);
    if (this.ok(i, j)) return [i, j];
    for (let r = 1; r < 60; r++) {
      let best = null, bd = 1e9;
      for (let a = -r; a <= r; a++) for (const [di, dj] of [[a, -r], [a, r], [-r, a], [r, a]]) if (this.ok(i + di, j + dj)) { const d = di * di + dj * dj; if (d < bd) { bd = d; best = [i + di, j + dj]; } }
      if (best) return best;
    }
    return null;
  },
  los(a, b) { // straight walk between two cells stays on the mesh
    let [x, y] = a; const [x1, y1] = b;
    const dx = Math.abs(x1 - x), dy = Math.abs(y1 - y), sx = x < x1 ? 1 : -1, sy = y < y1 ? 1 : -1;
    let e = dx - dy;
    for (; ;) {
      if (!this.ok(x, y)) return false;
      if (x === x1 && y === y1) return true;
      const e2 = e * 2, mx = e2 > -dy, my = e2 < dx;
      if (mx && my && !(this.ok(x + sx, y) && this.ok(x, y + sy))) return false;
      if (mx) { e -= dy; x += sx; }
      if (my) { e += dx; y += sy; }
    }
  },
  path(from, to) { // returns list of world points
    const s = this.nearest(from), g = this.nearest(to); if (!s || !g) return [];
    if (this.los(s, g)) return [this.center(g[0], g[1])];
    const W = this.W, N = W * this.H;
    if (!this.cost) { this.cost = new Float32Array(N); this.from = new Int32Array(N); this.seen = new Int32Array(N); this.stamp = 0; }
    const { cost, from: came, seen } = this; const stamp = ++this.stamp;
    const heap = []; // [f, idx]
    const push = (f, k) => { let n = heap.length; heap.push(null); while (n) { const p = (n - 1) >> 1; if (heap[p][0] <= f) break; heap[n] = heap[p]; n = p; } heap[n] = [f, k]; };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { let n = 0; const L = heap.length; for (; ;) { let c = 2 * n + 1; if (c >= L) break; if (c + 1 < L && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= last[0]) break; heap[n] = heap[c]; n = c; } heap[n] = last; } return top; };
    const h = (i, j) => { const a = Math.abs(i - g[0]), b = Math.abs(j - g[1]); return Math.max(a, b) + 0.414 * Math.min(a, b); };
    const sk = s[1] * W + s[0], gk = g[1] * W + g[0];
    seen[sk] = stamp; cost[sk] = 0; came[sk] = -1; push(h(s[0], s[1]), sk);
    let found = false, it = 0;
    while (heap.length && it++ < 200000) {
      const [f, k] = pop(); if (k === gk) { found = true; break; }
      const i = k % W, j = (k / W) | 0;
      if (f > cost[k] + h(i, j) + 1e-3) continue;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const ni = i + di, nj = j + dj; if (!this.ok(ni, nj)) continue;
        if (di && dj && !(this.ok(i + di, j) && this.ok(i, j + dj))) continue;
        const nk = nj * W + ni, c = cost[k] + (di && dj ? 1.414 : 1);
        if (seen[nk] !== stamp || c < cost[nk]) { seen[nk] = stamp; cost[nk] = c; came[nk] = k; push(c + h(ni, nj), nk); }
      }
    }
    if (!found) return [];
    const cells = []; for (let k = gk; k !== -1; k = came[k]) cells.push([k % W, (k / W) | 0]); cells.reverse();
    const out = []; let a = 0;
    while (a < cells.length - 1) { let b = a + 1; while (b + 1 < cells.length && this.los(cells[a], cells[b + 1])) b++; out.push(this.center(cells[b][0], cells[b][1])); a = b; }
    return out;
  },
};

// ---------------------------------------------------------------- NavMeshAgent
class Agent {
  constructor(scene, o, c) {
    this.scene = scene; this.o = o; const t = trs(o);
    this.pos = t.p; this.q = t.q; this.scale = t.s; this.y = t.p.y;
    this.speed = c.speed; this.acceleration = c.accel; this.velocity = V(); this.path = []; this.destination = t.p.clone();
    this.isStopped = false; this.autoBraking = true; this.updateRotation = true; this.destKey = null;
  }
  setDestination(p) {
    this.destination.set(p.x, this.y, p.z);
    const c = NAV.toCell(p), key = (c[0] >> 1) + ',' + (c[1] >> 1);
    if (key === this.destKey && this.path.length) { this.path[this.path.length - 1].set(p.x, this.y, p.z); if (!NAV.ok(c[0], c[1])) this.destKey = null; return; }
    this.destKey = key;
    this.path = NAV.path(this.pos, p); for (const v of this.path) v.y = this.y;
  }
  warp(p) { this.pos.set(p.x, this.y, p.z); this.path = []; this.destKey = null; this.velocity.set(0, 0, 0); this.destination.copy(this.pos); this.write(); }
  get steeringTarget() { return this.path[0] || this.pos; }
  step(dt) {
    if (this.override) { this.velocity.copy(this.override); this.velocity.y = 0; this.move(dt); this.path = []; this.destKey = null; return; }
    while (this.path.length && Math.hypot(this.path[0].x - this.pos.x, this.path[0].z - this.pos.z) < 0.15) this.path.shift();
    const want = V();
    if (this.path.length && !this.isStopped && this.speed > 0) {
      const t = this.path[0]; want.set(t.x - this.pos.x, 0, t.z - this.pos.z);
      const d = want.length(); want.normalize();
      let sp = this.speed;
      if (this.path.length === 1) { if (this.autoBraking) sp = Math.min(sp, Math.sqrt(2 * this.acceleration * d)); sp = Math.min(sp, d / dt); }
      want.multiplyScalar(sp);
    }
    const dv = want.sub(this.velocity); const m = this.acceleration * dt;
    if (dv.length() > m) dv.setLength(m);
    this.velocity.add(dv);
    if (this.speed <= 0) this.velocity.set(0, 0, 0);
    this.move(dt);
  }
  move(dt) {
    if (this.velocity.lengthSq() < 1e-6) return;
    let dist = this.velocity.length() * dt; const before = this.pos.clone();
    if (!this.override && this.path.length) { // walk along the path without overshooting corners
      while (dist > 1e-4 && this.path.length) {
        const t = this.path[0], dx = t.x - this.pos.x, dz = t.z - this.pos.z, d = Math.hypot(dx, dz);
        if (d <= dist) { this.pos.x = t.x; this.pos.z = t.z; dist -= d; this.path.shift(); }
        else { this.pos.x += dx / d * dist; this.pos.z += dz / d * dist; dist = 0; }
      }
    } else {
      this.pos.addScaledVector(this.velocity, dt);
      const open = () => { const c = NAV.toCell(this.pos); return NAV.ok(c[0], c[1]); };
      if (!open()) { // slide along the wall like a NavMeshAgent does, instead of stopping dead
        const nx = this.pos.x, nz = this.pos.z;
        this.pos.z = before.z; if (!open()) { this.pos.x = before.x; this.pos.z = nz; if (!open()) this.pos.z = before.z; }
      }
    }
    const dx = this.pos.x - before.x, dz = this.pos.z - before.z;
    if (this.updateRotation && dx * dx + dz * dz > 1e-6) this.q.copy(yawQ(Math.atan2(-dx, -dz)));
    this.write();
  }
  write() { this.scene.setWorld(this.o, compose(this.pos, this.q, this.scale)); }
}

// ---------------------------------------------------------------- Physics
const SIGHT_MASK = 769;
function lineOfSight(S, from, to, self, mask = SIGHT_MASK) {
  const dir = to.clone().sub(from); const dist = dir.length(); if (dist < 0.01) return true; dir.divideScalar(dist);
  const ray = new THREE.Ray(from, dir); const hit = V(); const lim = dist - 1;
  for (const col of S.colliders) {
    if (col.trigger || !col.active || !col.enabled || col.o === self || col.o.n === 'Player') continue;
    if (!(mask & (1 << col.o.layer))) continue;
    const p = ray.intersectBox(col.box, hit);
    if (!p || (p.distanceTo(from) > lim && !col.box.containsPoint(from))) continue;
    const d = col.raycast(ray); if (d !== null && d < lim) return false;
  }
  return true;
}

// ---------------------------------------------------------------- Animators (sprite-swap clips)
let ANIMS = null;
const CTRL = {
  'a': 'hahahaha', 'BaldiSprite': 'Baldi_Slap', 'BaldiTutor': 'BaldiWave', 'BaldiFeed': 'Baldi_Idle', 'Rope': 'RopeIdle', 'Sprite': 'Playtime',
  'SpinController': 'Baldi_Spin', 'TitleImage': 'more shit', 'baldeh cutscene': 'Cutscene', 'BaldiShake': 'Baldi_Shake', 'BaldiNod': 'Bald_Nod',
};
class Animator {
  constructor(scene, o, c) { this.scene = scene; this.o = o; this.ctrl = c.ctrl; this.speed = 1; this.bools = {}; this.play(CTRL[c.ctrl]); }
  play(name) { this.name = name; this.clip = ANIMS[name]; this.t = 0; this.applied = -1; }
  trigger(n) {
    if (n === 'slap') this.play('Baldi_Slap');
    else if (n === 'angry') this.play('Baldi_Frown');
    else if (n === 'ActivateJumpRope') this.play('JumpRope');
  }
  setBool(n, v) {
    if (this.bools[n] === v) return; this.bools[n] = v;
    if (n === 'talking' && this.name !== 'Baldi_Frown') this.play(v ? 'Baldi_Talk' : 'Baldi_Idle');
    if (n === 'disappointed') this.play(v ? 'PlaytimeSad' : 'Playtime');
  }
  update(dt, udt) {
    const cl = this.clip; if (!cl || !cl.frames.length) return;
    const ui = !!this.o.rt;
    this.t += (ui && this.scene.gc && this.scene.gc.gamePaused ? udt : dt) * this.speed;
    let t = this.t;
    if (cl.loop && this.name !== 'JumpRope') t = cl.len > 0 ? t % cl.len : 0;
    else if (t >= cl.len && this.name === 'JumpRope') { this.play('RopeIdle'); return; }
    let k = 0; while (k + 1 < cl.frames.length && cl.frames[k + 1][0] <= t) k++;
    const spr = cl.frames[k][1]; if (!spr) return;
    if (ui) {
      const n = this.scene.ui.nodes.get(this.o.id);
      if (n && n.img && (this.applied !== k || n.overrideSprite !== spr)) { this.applied = k; n.overrideSprite = spr; this.scene.ui.applyImage(n); }
    } else this.scene.setSprite(this.o, spr);
  }
}

// ---------------------------------------------------------------- behaviours (ported from this mod's Assembly-CSharp.dll)
const B = {};
class Behaviour {
  constructor(scene, o, c) { this.scene = scene; this.o = o; this.c = c; this.d = c.d; this.enabled = !!c.en; }
  get active() { return this.enabled && this.scene.activeInHierarchy(this.o); }
  start() { } update(dt) { } lateUpdate(dt) { }
  ref(r) { return this.scene.refObj(r); }
  beh(r) { return r ? this.scene.behaviourByPid.get(r.ref) : null; }
  audio(r) { if (!r) return null; const s = this.scene.audioSources.get(r.ref); if (s) return s; const o = this.scene.refObj(r); return o ? this.audioOn(o) : null; }
  audioOn(o) { const a = o.c.find(c => c.t === 'Audio'); return a ? this.scene.audioSources.get(a.pid) : null; }
  myAudio() { return this.audioOn(this.o); }
  myAgent() { return this.scene.agents.get(this.o.id); }
  anim(r) { if (!r) return null; let a = this.scene.animators.get(r.ref); if (!a) { const o = this.scene.refObj(r); if (o) a = [...this.scene.animators.values()].find(x => x.o === o); } return a || null; }
  play(src, clip, vol = 1) { if (src && clip && clip.aud) src.PlayOneShot(clip.aud, vol); }
  node() { return this.scene.ui.nodes.get(this.o.id); }
  co(gen) { this.scene.coroutines.push({ gen, owner: this }); return gen; }
  stopCo(gen) { this.scene.coroutines = this.scene.coroutines.filter(c => c.gen !== gen); }
}
const aimAtPlayer = (S, b, up = 0) => { const from = posOf(b.o); from.y += up; return lineOfSight(S, from, S.player.pos, b.o); };
const clickTarget = (S, name) => S.clickHit && S.clickHit.col.o.n === name;

B.GameControllerScript = class extends Behaviour {
  start() {
    const S = this.scene, d = this.d;
    this.player = this.beh(d.player); this.audioDevice = this.myAudio();
    this.mode = Prefs.get('CurrentMode', 'story');
    this.notebooks = 0; this.failedNotebooks = 0; this.spoopMode = false; this.finaleMode = false; this.exitsReached = 0;
    this.learningActive = false; this.gamePaused = false; this.itemSelected = 0; this.item = [0, 0, 0]; this.gameOverDelay = 0.5;
    this.names = ['your nothing', 'Energy flavored Zesty Bar', 'Yellow Door Lock', "Principal's Keys", 'Jazzy Juice', 'you euro', 'Baldi Anti Hearing and Disorienting Tape', 'Alarm Clock', 'WD-NoSquee (Door Type)', 'Safety Scissors', "Big Ol' Boots", 'Teleportation Teleporter'];
    this.schoolMusic = this.audio(d.schoolMusic); this.learnMusic = this.audio(d.learnMusic); this.chaseMusic = this.audio(d.chaseMusic);
    this.tutor = this.audio(d.tutorBaldi);
    this.baldi = this.beh(d.baldiScrpt); if (this.baldi && this.mode === 'endless') this.baldi.endless = true;
    this.warning = this.ref(d.warning); this.pauseMenu = this.ref(d.pauseMenu);
    if (this.schoolMusic) this.schoolMusic.Play();
    if (this.chaseMusic) this.chaseMusic.Stop();
    this.LockMouse(); this.UpdateNotebookCount(); this.UpdateItemName();
  }
  setCount(t) { if (this.d.notebookCount) this.scene.ui.setText(this.d.notebookCount.ref, t); }
  UpdateNotebookCount() {
    this.setCount(this.spoopMode ? this.notebooks + '/11 PORTALS' : this.mode === 'story' ? this.notebooks + '/3 Get la notebooks' : this.notebooks + ' Notebooks');
    if (this.notebooks === 11 && this.mode === 'story') this.ActivateFinaleMode();
  }
  CollectNotebook() { this.notebooks++; this.UpdateNotebookCount(); }
  setReticle(on) { const r = this.ref(this.d.reticle); if (r) this.scene.setActive(r, on); }
  LockMouse() { if (this.learningActive) return; game.wantLock = true; game.requestLock(); this.mouseLocked = true; this.setReticle(true); }
  UnlockMouse() { game.wantLock = false; if (document.pointerLockElement) document.exitPointerLock(); this.mouseLocked = false; this.setReticle(false); }
  PauseGame() {
    if (this.learningActive) return;
    this.UnlockMouse(); this.scene.timeScale = 0; this.gamePaused = true; showTouch(false);
    if (this.pauseMenu) this.scene.setActive(this.pauseMenu, true); audio.ctx && audio.ctx.suspend();
  }
  UnpauseGame() {
    this.scene.timeScale = 1; this.gamePaused = false; showTouch(true);
    if (this.pauseMenu) this.scene.setActive(this.pauseMenu, false); this.LockMouse(); audio.ctx && audio.ctx.resume();
  }
  ExitGame() { audio.ctx && audio.ctx.resume(); game.loadScene('MainMenu'); }
  ActivateSpoopMode() {
    if (this.spoopMode) return; // the mod only reaches this once per run in practice
    const S = this.scene, d = this.d;
    this.spoopMode = true; this.UpdateNotebookCount();
    if (S.cameraScript) S.cameraScript.StartSpoopCamera();
    for (const k of ['entrance_0', 'entrance_1', 'entrance_2', 'entrance_3']) { const e = this.beh(d[k]); if (e) e.Lower(); }
    const on = (r, v) => { const o = this.ref(r); if (o) S.setActive(o, v); };
    on(d.baldiTutor, false);
    for (const k of ['crafters', 'playtime', 'gottaSweep', 'bully', 'firstPrize']) on(d[k], true);
    this.play(this.audioDevice, d.aud_Hang);
    if (this.learnMusic) this.learnMusic.Stop();
    if (this.schoolMusic) this.schoolMusic.Stop();
    if (this.chaseMusic) this.chaseMusic.Play();
    this.player.walkSpeed = 25; this.player.runSpeed = 35;
  }
  ActivateFinaleMode() {
    if (this.finaleMode) return; this.finaleMode = true;
    for (const k of ['entrance_0', 'entrance_1', 'entrance_2', 'entrance_3']) { const e = this.beh(this.d[k]); if (e) e.Raise(); }
  }
  GetAngry(v) { if (!this.spoopMode) this.ActivateSpoopMode(); this.baldi.GetAngry(v); }
  DeactivateLearningGame() {
    this.learningActive = false;
    if (this.player.stamina < 100) this.player.stamina = 100;
    if (this.notebooks === 1 && !this.spoopMode) { const q = this.ref(this.d.quarter); if (q) this.scene.setActive(q, true); this.play(this.tutor, this.d.aud_Prize); }
    else if (this.notebooks === 7 && this.mode === 'story') this.play(this.audioDevice, this.d.aud_AllNotebooks, 0.8);
  }
  UpdateItemName() { if (this.d.itemText) this.scene.ui.setText(this.d.itemText.ref, this.names[this.item[this.itemSelected]]); }
  UpdateItemSelection() {
    const sel = this.scene.ui.compNode(this.d.itemSelect && this.d.itemSelect.ref);
    if (sel) { sel.o.rt.m_AnchoredPosition = [this.d.itemSelectOffset[this.itemSelected], -12.5]; this.scene.ui.layout(); }
    this.UpdateItemName();
  }
  setSlot(i) { const s = this.d.itemSlot[i], t = this.d.itemTextures[this.item[i]]; if (s && t) this.scene.ui.setRawTexture(s.ref, t); }
  CollectItem(id) {
    let i = this.item.indexOf(0); if (i < 0) i = this.itemSelected;
    this.item[i] = id; this.setSlot(i); this.UpdateItemName();
  }
  ResetItem() { this.item[this.itemSelected] = 0; this.setSlot(this.itemSelected); this.UpdateItemName(); }
  LoseItem(i) { this.item[i] = 0; this.setSlot(i); this.UpdateItemName(); }
  UseItem() {
    const S = this.scene, id = this.item[this.itemSelected]; if (!id) return;
    const hit = S.raycastCenter(); const o = hit && hit.col.o;
    const near = o && this.player.pos.distanceTo(posOf(o)) <= 10;
    const jumpCancel = () => { this.player.DeactivateJumpRope(); const p = this.beh(this.d.playtimeScript); if (p) p.Disappoint(); this.ResetItem(); };
    const comp = (cls) => S.behavioursOf(o).find(b => b.c.cls === cls);
    if (id === 1) { this.player.stamina = this.player.maxStamina * 2; this.ResetItem(); }
    else if (id === 2) { if (o && o.tag === 'SwingingDoor' && near) { const c = comp('SwingingDoorScript'); if (c) { c.LockDoor(15); this.ResetItem(); } } }
    else if (id === 3) { if (o && o.tag === 'Door' && near) { const c = comp('DoorScript'); if (c && c.bDoorLocked) { c.UnlockDoor(); c.OpenDoor(); this.ResetItem(); } } }
    else if (id === 4) { S.spawn('BSODA_Spray', this.player.pos.clone(), yawQ(this.player.yaw)); this.ResetItem(); this.player.ResetGuilt('drink', 1); this.play(this.audioDevice, this.d.aud_Soda); }
    else if (id === 5) {
      if (o && near) {
        if (o.n === 'BSODAMachine') { this.ResetItem(); this.CollectItem(4); }
        else if (o.n === 'ZestyMachine') { this.ResetItem(); this.CollectItem(1); }
        else if (o.n.startsWith('PayPhone')) { const t = comp('TapePlayerScript'); if (t) { t.Play(); this.ResetItem(); } }
      }
    } else if (id === 6) {
      if (this.player.jumpRope) jumpCancel();
      else if (o && near && o.n.startsWith('TapePlayer')) { const t = comp('TapePlayerScript'); if (t) { t.Play(); this.ResetItem(); } }
    } else if (id === 7) { S.spawn('AlarmClockDrop', this.player.pos.clone(), yawQ(this.player.yaw)); this.ResetItem(); }
    else if (id === 8) { if (o && o.tag === 'Door' && near) { const c = comp('DoorScript'); if (c) { c.silentOpens = 4; this.ResetItem(); this.play(this.audioDevice, this.d.aud_Spray); } } }
    else if (id === 9) {
      if (this.player.jumpRope) jumpCancel();
      else if (o && o.n === '1st Prize') { const f = this.beh(this.d.firstPrizeScript); if (f) { f.crazyTime = 15; this.ResetItem(); } }
    } else if (id === 10) { this.player.ActivateBoots(); this.co(this.BootAnimation()); this.ResetItem(); }
    else if (id === 11) { this.co(this.Teleporter()); this.ResetItem(); }
  }
  *BootAnimation() {
    const S = this.scene, o = this.ref(this.d.boots) || S.compOwner.get(this.d.boots && this.d.boots.ref); if (!o || !o.rt) return;
    let t = 15, h = 375; S.setActive(o, true);
    const set = () => { o.rt.m_AnchoredPosition = [o.rt.m_AnchoredPosition[0], h]; S.ui.layout(); };
    while (h > -375) { h -= 375 * S.dt; t -= S.dt; set(); yield; }
    h = -375; set(); S.setActive(o, false);
    while (t > 0) { t -= S.dt; yield; }
    S.setActive(o, true);
    while (h < 375) { h += 375 * S.dt; set(); yield; }
    S.setActive(o, false);
  }
  *Teleporter() {
    const S = this.scene, p = this.player; p.noclip = true;
    const n = 12 + Math.floor(Math.random() * 4); let count = 0, base = 0.2, cur = base;
    const sel = this.beh(this.d.AILocationSelector);
    while (count < n) {
      cur -= S.dt;
      if (cur < 0) {
        sel.GetNewTarget(); const t = posOf(sel.o); p.pos.x = t.x; p.pos.z = t.z; this.play(this.audioDevice, this.d.aud_Teleport);
        count++; base *= 1.1; cur = base;
      }
      p.height = this.flipped ? 6 : 4;
      yield;
    }
    p.noclip = false;
  }
  ExitReached() {
    const S = this.scene, p = this.player; this.exitsReached++;
    if (this.exitsReached === 1) {
      S.ambLight.color.setRGB(0, 0, 1);
      const f = S.data.fog; const col = new THREE.Color(f.color.r, f.color.g, f.color.b);
      S.three.fog = f.mode === 1 ? new THREE.Fog(col, 0, 300) : new THREE.FogExp2(col, f.density);
      this.chaseMusic.setPitch(1.125); this.setCount('1 Exit Reached'); p.walkSpeed = 28; p.runSpeed = 38;
    }
    if (this.exitsReached === 2) { this.chaseMusic.setPitch(1.2); this.setCount('Almost There'); p.walkSpeed = 31; p.runSpeed = 42; }
    if (this.exitsReached === 3) { this.chaseMusic.setPitch(1.3125); this.setCount('GO TO THE LAST EXIT!!!'); p.walkSpeed = 35; p.runSpeed = 45; }
  }
  Fliparoo() { this.flipped = true; this.player.height = 6; this.player.fliparoo = Math.PI; this.player.flipaturn = -1; if (this.scene.cameraScript) this.scene.cameraScript.offset.set(0, -1, 0); }
  update(dt) {
    const S = this.scene, p = this.player;
    if (!this.learningActive) {
      if ((InputMan.pressed(12) || Input.touch.pause) && !p.gameOver) { Input.touch.pause = false; if (!this.gamePaused) this.PauseGame(); else this.UnpauseGame(); }
      if (Input.keyDown('KeyY') && this.gamePaused) this.ExitGame();
      else if (Input.keyDown('KeyN') && this.gamePaused) this.UnpauseGame();
      if (!this.gamePaused && !p.gameOver && S.timeScale !== 1) S.timeScale = 1;
      if (S.timeScale !== 0) {
        if (S.useItem) this.UseItem();
        if (Input.wheel > 0) { this.itemSelected = (this.itemSelected + 2) % 3; this.UpdateItemSelection(); }
        else if (Input.wheel < 0) { this.itemSelected = (this.itemSelected + 1) % 3; this.UpdateItemSelection(); }
        for (let i = 0; i < 3; i++) if (InputMan.held(6 + i) && this.itemSelected !== i) { this.itemSelected = i; this.UpdateItemSelection(); }
      }
    } else if (S.timeScale !== 0) S.timeScale = 0;
    if (this.warning) { if (p.stamina < 0 && !this.warning.a) S.setActive(this.warning, true); else if (p.stamina > 0 && this.warning.a) S.setActive(this.warning, false); }
    if (p.gameOver) {
      const hs = this.ref(this.d.highScoreText);
      if (this.mode === 'endless' && this.notebooks > Prefs.get('HighBooks', 0) && hs) S.setActive(hs, true);
      S.timeScale = 0; this.gameOverDelay -= S.udt * 0.5;
      S.camera.far = Math.max(0.5, this.gameOverDelay * 400); S.camera.updateProjectionMatrix();
      if (!this.buzzed) { this.buzzed = true; this.play(this.audioDevice, this.d.aud_buzz); }
      if (this.gameOverDelay <= 0 && !this.left) {
        this.left = true;
        if (this.mode === 'endless') { if (this.notebooks > Prefs.get('HighBooks', 0)) Prefs.set('HighBooks', this.notebooks); Prefs.set('CurrentBooks', this.notebooks); }
        game.loadScene('GameOver');
      }
    }
    if (this.finaleMode && this.audioDevice && !this.audioDevice.anyPlaying && this.exitsReached === 3 && !this.machineLoop) {
      this.machineLoop = true;
      if (this.d.aud_MachineLoop) { this.audioDevice.clip = this.d.aud_MachineLoop.aud; this.audioDevice.loop = true; this.audioDevice.Play(); }
    }
  }
};

B.PlayerScript = class extends Behaviour {
  start() {
    const S = this.scene, d = this.d; S.player = this;
    this.gc = this.beh(d.gc);
    this.cc = this.o.c.find(c => c.t === 'CC') || { r: 2, h: 2.4, c: [0, 0.25, 0] };
    const t = trs(this.o); this.pos = t.p; this.scale = t.s; this.height = t.p.y;
    this.yaw = new THREE.Euler().setFromQuaternion(t.q, 'YXZ').y;
    this.stamina = d.maxStamina; this.maxStamina = d.maxStamina; this.staminaRate = d.staminaRate;
    this.walkSpeed = d.walkSpeed; this.runSpeed = d.runSpeed;
    this.mouseSensitivity = Prefs.get('MouseSensitivity', 2);
    this.velocity = V(); this.guilt = 0; this.guiltType = ''; this.gameOver = false; this.fliparoo = 0; this.flipaturn = 1;
    this.jumpRope = false; this.sweeping = false; this.hugging = false; this.sweepingFailsave = 0; this.principalBugFixer = 1; this.bootsActive = false; this.lookingBehind = false; this.frozen = t.p.clone();
  }
  ResetGuilt(type, amount) { if (amount >= this.guilt) { this.guilt = amount; this.guiltType = type; } }
  ActivateJumpRope() { const s = this.ref(this.d.jumpRopeScreen); if (s) this.scene.setActive(s, true); this.jumpRope = true; this.frozen.copy(this.pos); }
  DeactivateJumpRope() { const s = this.ref(this.d.jumpRopeScreen); if (s) this.scene.setActive(s, false); this.jumpRope = false; }
  ActivateBoots() { this.bootsActive = true; this.co(this.BootTimer()); }
  *BootTimer() { let t = 25; while (t > 0) { t -= this.scene.dt; yield; } this.bootsActive = false; }
  write() { this.scene.setWorld(this.o, compose(this.pos, yawQ(this.yaw), this.scale)); }
  update(dt) {
    const S = this.scene, cam = S.cameraScript;
    if (S.timeScale === 0) { this.velocity.set(0, 0, 0); return; }
    this.pos.y = this.height;
    const sens = this.mouseSensitivity;
    this.yaw -= (Input.mouseDx * 0.1 * sens * this.flipaturn) * D2R + Input.touch.look * sens * 0.25 * D2R * this.flipaturn;
    const k = (a) => InputMan.held(a) ? 1 : 0;
    let f = k(2) - k(3) + Input.touch.mz;
    let s = k(1) - k(0) + Input.touch.mx;
    f = Math.max(-1, Math.min(1, f)); s = Math.max(-1, Math.min(1, s));
    const fwd = V(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)), right = V(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const dir = fwd.multiplyScalar(f).add(right.multiplyScalar(s));
    const running = InputMan.held(9) || Input.touch.run;
    let speed = this.walkSpeed;
    if (this.stamina > 0 && running) { speed = this.runSpeed; if (this.velocity.length() > 0.1 && !this.hugging && !this.sweeping) this.ResetGuilt('running', 0.1); }
    let analog = 1; if ((Input.touch.mx || Input.touch.mz) && !running) analog = Math.min(1, Math.hypot(Input.touch.mx, Input.touch.mz));
    let move = dir.lengthSq() > 0 ? dir.normalize().multiplyScalar(speed * dt * analog) : V();
    const sweep = S.agentByName('Gotta Sweep'), prize = S.agentByName('1st Prize');
    if (this.sweeping && !this.bootsActive && sweep) move = sweep.velocity.clone().multiplyScalar(dt).add(move.multiplyScalar(0.3));
    else if (this.hugging && !this.bootsActive && prize) {
      const pf = forwardOf(prize.q); const tgt = V(prize.pos.x, this.height, prize.pos.z).add(V(Math.round(pf.x), 0, Math.round(pf.z)).multiplyScalar(3));
      move = prize.velocity.clone().multiplyScalar(1.2 * dt).add(tgt.sub(this.pos)).multiplyScalar(this.principalBugFixer);
    } else if (this.jumpRope) { if (cam.jumpHeight > 0.1) move.multiplyScalar(this.d.jumpRopeSpeedMultiplier ?? 0.5); else move.set(0, 0, 0); }
    const before = this.pos.clone();
    const r = this.cc.r, y0 = this.height + this.cc.c[1] - this.cc.h / 2, y1 = this.height + this.cc.c[1] + this.cc.h / 2;
    if (this.noclip) this.pos.add(move);
    else moveCharacter(S, this.pos, move, r, y0 + 0.3, y1, this.o.cols && this.o.cols[0]);
    this.pos.y = this.height;
    this.velocity.copy(this.pos).sub(before).divideScalar(dt || 1);
    if (this.jumpRope && (this.pos.distanceTo(this.frozen) >= 1) && cam.jumpHeight < 0.1) this.DeactivateJumpRope();
    if (this.jumpRope && cam.jumpHeight > 0.1) this.frozen.copy(this.pos);
    if (this.velocity.length() > 0.1) {
      if (running && this.stamina > 0) this.stamina -= this.staminaRate * dt;
      if (this.stamina < 0 && this.stamina > -5) this.stamina = -5;
    } else if (this.stamina < this.maxStamina) this.stamina += this.staminaRate * dt;
    if (this.d.staminaBar) S.ui.setSliderValue(this.d.staminaBar.ref, this.stamina / this.maxStamina * 100);
    if (this.guilt > 0) this.guilt -= dt;
    if (this.sweepingFailsave > 0) this.sweepingFailsave -= dt; else { this.sweeping = false; this.hugging = false; }
    this.write();
  }
  onTriggerEnter(other) {
    const n = other.n;
    if ((n === 'Baldi' || n === 'Baldi2' || n === 'BaldiMondays' || n === 'BaldiPerfect') && !this.gc.d.debugMode) {
      this.gameOver = true; this.scene.killer = other;
      const s = this.ref(this.d.jumpRopeScreen); if (s) this.scene.setActive(s, false);
      this.scene.hideHud(true); if (this.scene.sky) this.scene.sky.visible = false; this.scene.three.background = new THREE.Color(0, 0, 0);
    } else if (n === 'Playtime' && !this.jumpRope) { const p = this.scene.behavioursOf(other).find(b => b.c.cls === 'PlaytimeScript'); if (p && p.playCool <= 0) this.ActivateJumpRope(); }
  }
  onTriggerStay(other) {
    if (other.n === 'Gotta Sweep') { this.sweeping = true; this.sweepingFailsave = 1; }
    else if (other.n === '1st Prize') { const a = this.scene.agentByName('1st Prize'); if (a && a.velocity.length() > 5) { this.hugging = true; this.sweepingFailsave = 1; } }
  }
  onTriggerExit(other) {
    if (other.n === 'Office Trigger') { const door = this.beh(this.d.door); this.ResetGuilt('escape', door ? door.lockTime : 0); }
    else if (other.n === 'Gotta Sweep') this.sweeping = false;
    else if (other.n === '1st Prize') this.hugging = false;
  }
};

B.CameraScript = class extends Behaviour {
  start() {
    const S = this.scene; S.cameraScript = this;
    this.ps = S.player; this.gc = this.ps.gc;
    this.offset = posOf(this.o).sub(this.ps.pos);
    this.lookBehind = 0; this.sideTilt = 0; this.jumpHeight = 0; this.velocity = 0; this.cutscene = false; this.played = false;
    this.shakeT = 0; this.shakeE = 0; this.shakeS = 0; this.music = this.audio(this.d.music);
    this.tilt = 0; this.tiltTarget = 0; this.tiltVel = 0; this.beatCool = 0; this.beatDir = -1; this.avg = null;
    S.camera.fov = 54; S.camera.updateProjectionMatrix();
    this.walkT = 0;
  }
  ShakeNotebook() { this.shakeT = this.d.notebookShakeDuration; this.shakeE = 0; this.shakeS = this.d.notebookShakeMaxStrength; }
  StartSpoopCamera() { if (!this.played) { this.played = true; this.co(this.SpoopCameraCutscene()); } }
  beat(dt) {
    this.beatCool -= dt;
    if (this.music && this.music.isPlaying) {
      const e = this.music.rms();
      if (this.avg === null) this.avg = e;
      else {
        if (e > Math.max(this.avg * this.d.cutsceneBeatThreshold, this.d.cutsceneMinimumEnergy) && this.beatCool <= 0) { this.beatDir *= -1; this.tiltTarget = this.beatDir * this.d.cutsceneTiltAmount; this.beatCool = this.d.cutsceneBeatCooldown; }
        this.avg += (e - this.avg) * clamp01(dt * 2);
      }
    } else this.avg = null;
    if (Math.abs(this.tilt) > 1 && Math.abs(this.tilt - this.tiltTarget) < 2) this.tiltTarget = 0;
    const st = 0.075, om = 2 / st, x = om * dt, exp = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    const change = this.tilt - this.tiltTarget, temp = (this.tiltVel + om * change) * dt;
    this.tiltVel = (this.tiltVel - om * temp) * exp; this.tilt = this.tiltTarget + (change + temp) * exp;
  }
  *SpoopCameraCutscene() {
    const S = this.scene, d = this.d, cam = S.camera;
    this.cutscene = true; let ct = 0;
    const co = S.behaviours.find(b => b.c.cls === 'SpoopCutsceneObjects'); if (co) co.CutsceneStarted();
    S.hideHud(true);
    const saved = cam.fov;
    const v3 = (v) => V(v.x, v.y, -v.z);
    const far = v3(d.spoopStartPosition), close = v3(d.spoopClosePosition);
    const e = d.spoopFaceRotation, q = unityEuler(e.x, e.y, e.z);
    const roll = (a) => Q().setFromAxisAngle(V(0, 0, 1), a * D2R);
    // click / tap / Space skips it; timed on the real clock so a slow device doesn't stretch it
    const hint = document.createElement('div');
    hint.textContent = game.isTouch ? 'Tap to skip' : 'Click or press Space to skip';
    hint.style.cssText = 'position:absolute;right:16px;bottom:14px;z-index:30;font-size:18px;color:#fff;text-shadow:0 0 4px #000,0 0 4px #000;pointer-events:none';
    document.getElementById('ui').appendChild(hint);
    let skip = false;
    const tick = () => {
      if (S.dt === 0) return 0; // paused
      if (ct > 0.5 && (Input.mouseDown.has(0) || Input.touch.tap || Input.keyDown('Space'))) skip = true;
      return S.realDt;
    };
    let t = 0;
    while (t < d.spoopZoomDuration && !skip) {
      const step = tick(); t += step; ct += step; const k = smooth(clamp01(t / d.spoopZoomDuration));
      this.beat(S.dt);
      cam.position.lerpVectors(far, close, k); cam.quaternion.copy(q).multiply(roll(this.tilt)); cam.fov = d.spoopStartFOV + (d.spoopZoomFOV - d.spoopStartFOV) * k; cam.updateProjectionMatrix();
      yield;
    }
    let look = 0;
    while (look < d.spoopLookDuration && !skip) {
      const step = tick(); look += step; ct += step; this.beat(S.dt);
      cam.position.copy(close); cam.quaternion.copy(q).multiply(roll(this.tilt + Math.sin(look * d.closeRotationSpeed * D2R) * d.closeRotationAmount)); cam.fov = d.spoopZoomFOV; cam.updateProjectionMatrix();
      yield;
    }
    while (ct < d.spoopCameraDuration && !skip) { ct += tick(); this.beat(S.dt); yield; }
    hint.remove();
    cam.fov = saved; cam.updateProjectionMatrix();
    S.hideHud(false);
    if (co) co.CutsceneEnded();
    this.cutscene = false;
  }
  update(dt) {
    const S = this.scene, ps = this.ps;
    if (this.cutscene) return;
    if (ps.jumpRope) {
      this.velocity -= this.d.gravity * dt; this.jumpHeight += this.velocity * dt;
      if (this.jumpHeight <= 0) { this.jumpHeight = 0; if (Input.mouseDown.has(0) || Input.touch.tap) this.velocity = this.d.initVelocity; }
    } else {
      const back = Input.key('Space') || Input.touch.back;
      const sp = back ? (this.gc.spoopMode ? 15 : 8) : (this.gc.spoopMode ? 13 : 5);
      this.lookBehind += ((back ? 180 : 0) - this.lookBehind) * clamp01(dt * sp);
    }
  }
  lateUpdate(dt) {
    const S = this.scene, ps = this.ps, cam = S.camera, d = this.d;
    if (this.cutscene) return;
    cam.position.copy(ps.pos).add(this.offset);
    if (!ps.gameOver && !ps.jumpRope) {
      const b = Input.key('KeyA') ? 5 : Input.key('KeyD') ? -5 : 0;
      this.sideTilt += (b - this.sideTilt) * clamp01(dt * 15);
      cam.quaternion.setFromEuler(new THREE.Euler(0, ps.yaw - this.lookBehind * D2R, this.sideTilt * D2R + ps.fliparoo, 'YXZ'));
      // the walking-bob camera (AnimatedCameraController) rides on top of the main camera
      const moving = Input.key('KeyW') || Input.key('KeyA') || Input.key('KeyS') || Input.key('KeyD') || Math.hypot(Input.touch.mx, Input.touch.mz) > 0.1;
      const clip = ANIMS[moving ? 'Walking' : 'Idle'];
      if (moving !== this.wasMoving) { this.wasMoving = moving; this.walkT = 0; }
      this.walkT += dt * 1.5;
      const tt = this.walkT % clip.len;
      for (const c of clip.curves) {
        let i = 0; while (i + 2 < c.keys.length && c.keys[i + 1][0] <= tt) i++;
        const [t0, a] = c.keys[i], [t1, bb] = c.keys[i + 1]; const k = smooth(clamp01((tt - t0) / (t1 - t0)));
        if (c.kind === 'Position') cam.position.y += (a.y + (bb.y - a.y) * k - 5) * 3.5;
        else { cam.quaternion.multiply(unityEuler(a.x + (bb.x - a.x) * k, 0, a.z + (bb.z - a.z) * k)); }
      }
    } else if (ps.jumpRope && !ps.gameOver) {
      cam.position.y += this.jumpHeight;
      cam.quaternion.copy(yawQ(ps.yaw));
    }
    if (this.shakeT > 0 && d.notebookShakeDuration > 0) {
      this.shakeT -= dt; this.shakeE += dt;
      this.shakeS = d.notebookShakeMaxStrength * (1 - smooth(clamp01(this.shakeE / d.notebookShakeDuration)));
      cam.quaternion.multiply(Q().setFromAxisAngle(V(0, 0, 1), rand(d.notebookShakeMin, d.notebookShakeMax) * this.shakeS * D2R));
      const a = d.notebookShakePositionAmount;
      cam.position.add(V(rand(-a.x, a.x), rand(-a.y, a.y), rand(-a.z, a.z)).multiplyScalar(this.shakeS));
    }
    // field of view
    let fov = cam.fov;
    if (ps.gameOver) fov = 90;
    else {
      const run = (InputMan.held(9) || Input.touch.run) && ps.stamina > 0 && ps.velocity.length() > 0.1;
      if (!this.gc.spoopMode) fov += ((run ? 80 : 60) - fov) * clamp01(dt * 5);
      else {
        const amp = clamp01(Math.sqrt((this.music ? this.music.rms() : 0) * d.fovBeatSensitivity));
        fov += (80 + 50 * amp - fov) * clamp01(d.fovBeatSmooth * dt);
      }
    }
    if (Math.abs(fov - cam.fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
  }
};

B.SpoopCutsceneObjects = class extends Behaviour {
  set(list, v) { for (const r of list || []) { const o = this.ref(r); if (o) this.scene.setActive(o, v); } }
  CutsceneStarted() { this.set(this.d.objectsToDisable, false); this.set(this.d.objectsToEnable, true); }
  CutsceneEnded() { this.set(this.d.objectsToDisable, true); this.set(this.d.objectsToEnable, false); this.set(this.d.enableObjectsAfterCutscene, true); }
};

B.NotebookScript = class extends Behaviour {
  start() { this.gc = this.beh(this.d.gc); this.up = true; this.respawnTime = 0; this.audioDevice = this.audio(this.d.audioDevice); }
  update(dt) {
    const S = this.scene, gc = this.gc, p = posOf(this.o), pp = S.player.pos;
    const move = (y) => { const t = trs(this.o); t.p.y = y; S.setWorld(this.o, compose(t.p, t.q, t.s)); };
    if (gc.mode === 'endless') {
      if (this.respawnTime > 0) { if (p.distanceTo(pp) > 60) this.respawnTime -= dt; }
      else if (!this.up) { move(4); this.up = true; if (this.audioDevice) this.audioDevice.Play(); }
    }
    if (S.clicked && S.timeScale !== 0 && S.clickHit && S.clickHit.col.o === this.o && pp.distanceTo(p) < this.d.openingDistance) {
      move(-20); this.up = false; this.respawnTime = 120;
      gc.CollectNotebook();
      const pop = S.behaviours.find(b => b.c.cls === 'NotebookPopup'); if (pop) pop.ShowMessage('THE PORTAL MISSED MY CLICKY');
      const an = S.behaviours.find(b => b.c.cls === 'NotebookPopupAnimation'); if (an) an.PlayPopup();
      if (S.cameraScript) S.cameraScript.ShakeNotebook();
      const sh = S.behaviours.find(b => b.c.cls === 'TMPIndividualLetterShrink'); if (sh) sh.PlayShrink();
      openMathGame(S, gc);
    }
  }
};

B.PickupScript = class extends Behaviour {
  update() {
    const S = this.scene;
    if (!S.clicked || S.timeScale === 0 || !S.clickHit) return;
    const hit = S.clickHit.col.o; if (S.player.pos.distanceTo(posOf(this.o)) >= 10) return;
    const names = ['EnergyFlavoredZestyBar', 'YellowDoorLock', 'Key', 'BSODA', 'Quarter', 'Tape', 'AlarmClock', 'WD-3D', 'SafetyScissors', 'BigBoots', 'Teleporter'];
    if (hit !== this.o) return; // every pickup runs this script; only the one under the cursor reacts
    const id = names.indexOf(hit.n.replace('Pickup_', '')) + 1;
    if (id > 0) { S.setActive(hit, false); this.beh(this.d.gc).CollectItem(id); S.clickHit = null; }
  }
};
B.QuarterSpawnScript = class extends Behaviour {
  start() {
    const w = this.beh(this.d.wanderer); w.QuarterExclusive();
    const p = posOf(w.o); p.y += 4; const t = trs(this.o); this.scene.setWorld(this.o, compose(p, t.q, t.s));
  }
};
B.PickupAnimationScript = class extends Behaviour {
  start() { this.parent = this.scene.byId.get(this.o.p); }
  update() {
    if (!this.parent) return;
    const pp = posOf(this.parent), t = trs(this.o); pp.y += Math.sin(game.frameCount * D2R) / 2 + 1;
    this.scene.setWorld(this.o, compose(pp, t.q, t.s));
  }
};
B.Billboard = class extends Behaviour {
  lateUpdate() {
    const r = this.scene.renderObjs.get(this.o.id); if (!r) return;
    const t = trs(this.o); r.group.matrix.compose(t.p, this.scene.camera.quaternion, t.s);
  }
};

// ---- doors
B.DoorScript = class extends Behaviour {
  start() {
    const S = this.scene, d = this.d;
    this.src = this.myAudio();
    this.barrier = S.collidersFor(d.barrier && d.barrier.ref); this.invisible = S.collidersFor(d.invisibleBarrier && d.invisibleBarrier.ref); this.trig = S.collidersFor(d.trigger && d.trigger.ref);
    this.bDoorOpen = false; this.bDoorLocked = false; this.openTime = 0; this.lockTime = d.lockTime || 0; this.silentOpens = d.silentOpens || 0;
  }
  LockDoor(t) { this.bDoorLocked = true; this.lockTime = t; }
  UnlockDoor() { this.bDoorLocked = false; }
  OpenDoor() {
    const S = this.scene;
    if (this.silentOpens <= 0 && !this.bDoorOpen) this.play(this.src, this.d.doorOpen);
    if (this.barrier) this.barrier.enabled = false; if (this.invisible) this.invisible.enabled = false;
    if (!this.bDoorOpen) { S.setMaterial(this.d.inside, this.d.open); S.setMaterial(this.d.outside, this.d.openOutside || this.d.open); }
    this.bDoorOpen = true; this.openTime = 3;
  }
  update(dt) {
    const S = this.scene;
    if (this.lockTime > 0) this.lockTime -= dt; else if (this.bDoorLocked) this.UnlockDoor();
    if (this.openTime > 0) this.openTime -= dt;
    if (this.openTime <= 0 && this.bDoorOpen) {
      if (this.barrier) this.barrier.enabled = true; if (this.invisible) this.invisible.enabled = true;
      this.bDoorOpen = false;
      S.setMaterial(this.d.inside, this.d.closed); S.setMaterial(this.d.outside, this.d.closedOutside || this.d.closed);
      if (this.silentOpens <= 0) this.play(this.src, this.d.doorClose);
    }
    if (S.interact && S.timeScale !== 0 && S.clickHit && this.trig && S.clickHit.col === this.trig && S.player.pos.distanceTo(posOf(this.o)) < this.d.openingDistance && !this.bDoorLocked) {
      const baldi = this.beh(this.d.baldi);
      if (baldi && baldi.active && this.silentOpens <= 0) baldi.Hear(posOf(this.o), 1);
      this.OpenDoor(); if (this.silentOpens > 0) this.silentOpens--;
    }
  }
  onTriggerStay(other) { if (!this.bDoorLocked && this.scene.agents.has(other.id)) this.OpenDoor(); }
};
B.SwingingDoorScript = class extends Behaviour {
  start() {
    const S = this.scene;
    this.gc = this.beh(this.d.gc); this.src = this.myAudio(); this.barrier = S.collidersFor(this.d.barrier && this.d.barrier.ref);
    this.obstacle = this.ref(this.d.obstacle);
    this.bDoorOpen = false; this.bDoorLocked = true; this.requirementMet = false; this.openTime = 0; this.lockTime = 0;
    this.carve(true);
  }
  carve(on) { // NavMeshObstacle
    const p = posOf(this.o), r = 5.5; if (this.carved === on) return; this.carved = on;
    const [i0, j0] = NAV.toCell(V(p.x - r, 0, p.z - r)), [i1, j1] = NAV.toCell(V(p.x + r, 0, p.z + r));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (i >= 0 && j >= 0 && i < NAV.W && j < NAV.H) {
      const c = NAV.center(i, j); if (Math.hypot(c.x - p.x, c.z - p.z) <= r) NAV.block[j * NAV.W + i] += on ? 1 : -1;
    }
  }
  mats(state) {
    const d = this.d; this.scene.setMaterial(d.inside, d[state]);
    this.scene.setMaterial(d.outside, d[state + 'Outside'] || d[state]);
  }
  LockDoor(t) { if (this.barrier) this.barrier.enabled = true; if (this.obstacle) this.scene.setActive(this.obstacle, true); this.carve(true); this.bDoorLocked = true; this.lockTime = t; this.mats('locked'); }
  UnlockDoor() { if (this.barrier) this.barrier.enabled = false; if (this.obstacle) this.scene.setActive(this.obstacle, false); this.carve(false); this.bDoorLocked = false; this.mats('closed'); }
  update(dt) {
    if (!this.requirementMet && this.gc.notebooks >= 3) { this.requirementMet = true; this.UnlockDoor(); }
    if (this.openTime > 0) this.openTime -= dt;
    if (this.lockTime > 0) this.lockTime -= dt; else if (this.bDoorLocked && this.requirementMet) this.UnlockDoor();
    if (this.openTime <= 0 && this.bDoorOpen && !this.bDoorLocked) { this.bDoorOpen = false; this.mats('closed'); }
  }
  onTriggerStay() { if (!this.bDoorLocked) { if (!this.bDoorOpen) this.mats('open'); this.bDoorOpen = true; this.openTime = 2; } }
  onTriggerEnter(other) {
    if (this.gc.notebooks < 3 && other.tag === 'Player') return;
    if (this.bDoorLocked) return;
    this.play(this.src, this.d.doorOpen);
    const baldi = this.beh(this.d.baldi); if (other.tag === 'Player' && baldi && baldi.active) baldi.Hear(posOf(this.o), 1);
  }
};
B.EntranceScript = class extends Behaviour {
  start() { this.gc = this.beh(this.d.gc); }
  shift(dy) { const t = trs(this.o); t.p.y += dy; this.scene.setWorld(this.o, compose(t.p, t.q, t.s)); }
  Lower() { this.gc = this.gc || this.beh(this.d.gc); this.shift(-10); if (this.gc.finaleMode && this.d.wall) this.scene.setMaterial(this.d.wall, this.d.map); }
  Raise() { this.shift(10); }
};
B.NearExitTriggerScript = class extends Behaviour {
  start() { this.gc = this.beh(this.d.gc); this.es = this.beh(this.d.es); }
  onTriggerEnter(other) {
    if (other.tag === 'Player' && this.gc.exitsReached < 3 && this.gc.finaleMode) {
      this.gc.ExitReached(); this.es.Lower(); this.enabled = false;
      if (this.gc.baldi && this.gc.baldi.active) this.gc.baldi.Hear(posOf(this.o), 8);
    }
  }
};
B.ExitTriggerScript = class extends Behaviour {
  start() { this.gc = this.beh(this.d.gc); }
  onTriggerEnter(other) { if (other.tag === 'Player' && this.gc.notebooks >= 7) game.loadScene(this.gc.failedNotebooks >= 7 ? 'Secret' : 'Results'); }
};
B.NeedMoreScript = class extends Behaviour {
  start() { this.gc = this.beh(this.d.gc); this.src = this.audio(this.d.audioDevice); }
  onTriggerEnter(other) { if (this.gc.notebooks < 2 && other.tag === 'Player') this.play(this.src, this.d.baldiDoor); }
};
B.FacultyTriggerScript = class extends Behaviour { onTriggerStay(other) { if (other.tag === 'Player') this.scene.player.ResetGuilt('faculty', 1); } };

// ---- AI
B.AmbienceScript = class extends Behaviour {
  PlayAudio() {
    const src = this.audio(this.d.audioDevice) || this.myAudio(); if (!src || src.anyPlaying || rint(0, 49) !== 0) return;
    const l = this.ref(this.d.aiLocation); if (l) { const t = trs(this.o); this.scene.setWorld(this.o, compose(posOf(l), t.q, t.s)); }
    this.play(src, this.d.sounds[rint(0, this.d.sounds.length - 1)]);
  }
};
B.AILocationSelectorScript = class extends Behaviour {
  go(id) {
    const n = this.ref(this.d.newLocation[id]); if (!n) return;
    const t = trs(this.o); this.scene.setWorld(this.o, compose(posOf(n), t.q, t.s));
  }
  ambient() { const a = this.beh(this.d.ambience) || this.scene.behaviours.find(b => b.c.cls === 'AmbienceScript'); if (a) a.PlayAudio(); }
  GetNewTarget() { this.go(rint(0, 28)); this.ambient(); }
  GetNewTargetHallway() { this.go(rint(0, 15)); this.ambient(); }
  QuarterExclusive() { this.go(rint(1, 15)); }
};

B.BaldiScript = class extends Behaviour {
  start() {
    const d = this.d; this.agent = this.myAgent(); this.src = this.myAudio(); this.animator = this.anim(d.baldiAnimator);
    this.wanderer = this.beh(d.wanderer);
    for (const k of ['speed', 'baldiAnger', 'baldiTempAnger', 'baldiWait', 'baldiSpeedScale', 'angerRate', 'angerRateRate', 'angerFrequency', 'timeToAnger']) if (this[k] === undefined) this[k] = d[k];
    if (this.pendingAnger) { this.baldiAnger = d.baldiAnger; this.pendingAnger.forEach(v => this.applyAnger(v)); this.pendingAnger = null; }
    this.timeToMove = d.baseTime; this.coolDown = 0; this.moveFrames = 0; this.priority = 0; this.antiHearing = false; this.antiHearingTime = 0; this.previous = V(1e9, 0, 0); this.ready = true;
    this.Wander();
  }
  Wander() { if (!this.wanderer) return; this.wanderer.GetNewTarget(); this.agent.setDestination(posOf(this.wanderer.o)); this.coolDown = 1; this.priority = 0; }
  TargetPlayer() { this.agent.setDestination(this.scene.player.pos); this.coolDown = 1; this.priority = 0; }
  Move() {
    if (this.agent.pos.distanceTo(this.previous) < 1e-4 && this.coolDown < 0) this.Wander();
    this.moveFrames = 10; this.timeToMove = this.baldiWait - this.baldiTempAnger; this.previous.copy(this.agent.pos);
    this.play(this.src, this.d.slap); if (this.animator) this.animator.trigger('slap');
  }
  applyAnger(v) { this.baldiAnger = Math.max(0.5, this.baldiAnger + v); this.baldiWait = 3 * this.baldiAnger / (this.baldiAnger + 2 / this.baldiSpeedScale) + 3; }
  GetAngry(v) { if (!this.ready) { (this.pendingAnger || (this.pendingAnger = [])).push(v); return; } this.applyAnger(v); }
  GetTempAngry(v) { if (this.baldiTempAnger === undefined) this.baldiTempAnger = this.d.baldiTempAnger; this.baldiTempAnger += v; }
  Hear(loc, priority) { if (this.ready && !this.antiHearing && priority >= this.priority) { this.agent.setDestination(loc); this.priority = priority; } }
  ActivateAntiHearing(t) { this.Wander(); this.antiHearing = true; this.antiHearingTime = t; }
  update(dt) {
    if (this.timeToMove > 0) this.timeToMove -= 25 * dt; else this.Move();
    if (this.coolDown > 0) this.coolDown -= dt;
    this.baldiTempAnger = this.baldiTempAnger > 0 ? this.baldiTempAnger - 0.02 * dt : 0;
    if (this.antiHearingTime > 0) this.antiHearingTime -= dt; else this.antiHearing = false;
    if (this.endless) { if (this.timeToAnger > 0) { this.timeToAnger -= dt; return; } this.timeToAnger = this.angerFrequency; this.GetAngry(this.angerRate); this.angerRate += this.angerRateRate; }
  }
  fixedUpdate() {
    if (this.moveFrames > 0) { this.moveFrames--; this.agent.speed = this.speed; } else this.agent.speed = 0;
    const moving = this.agent.velocity.length() > 0.1;
    if (this.src) { this.src.mute = !moving; this.src.updateGain(); }
    if (this.animator) this.animator.speed = moving ? 1 : 0;
    const still = this.d.stillSprite && this.scene.compOwner.get(this.d.stillSprite.ref), mv = this.d.baldiSprite && this.scene.compOwner.get(this.d.baldiSprite.ref);
    if (still && still !== mv) this.scene.enableRenderer(still, !moving);
    if (mv && still !== mv) this.scene.enableRenderer(mv, moving);
    if (aimAtPlayer(this.scene, this, 2)) this.TargetPlayer();
  }
};

B.AudioQueueScript = class extends Behaviour {
  start() { this.src = this.myAudio(); this.q = this.q || []; }
  QueueAudio(c) { (this.q || (this.q = [])).push(c); }
  Clear() { this.q = []; }
  update() { if (this.src && !this.src.anyPlaying && this.q.length) this.play(this.src, this.q.shift()); }
};

B.PrincipalScript = class extends Behaviour {
  start() {
    this.agent = this.myAgent(); this.src = this.myAudio(); this.wanderer = this.beh(this.d.wanderer);
    this.queue = this.scene.behavioursOf(this.o).find(b => b.c.cls === 'AudioQueueScript');
    this.detentions = 0; this.seesRuleBreak = false; this.angry = false; this.inOffice = false; this.bullySeen = false; this.coolDown = 0; this.seen = 0;
    this.whistle = this.audio(this.d.quietAudioDevice); this.officeDoor = this.beh(this.d.officeDoor);
    this.Wander();
  }
  Wander() {
    this.scene.player.principalBugFixer = 1; this.wanderer.GetNewTarget(); this.agent.setDestination(posOf(this.wanderer.o)); this.agent.isStopped = false; this.coolDown = 1;
    if (rand(0, 10) <= 1) this.play(this.whistle, this.d.aud_Whistle);
  }
  TargetPlayer() { this.agent.setDestination(this.scene.player.pos); this.coolDown = 1; }
  CorrectPlayer() {
    this.queue.Clear(); const k = { faculty: 'audNoFaculty', running: 'audNoRunning', drink: 'audNoDrinking', escape: 'audNoEscaping' }[this.scene.player.guiltType];
    if (k) this.queue.QueueAudio(this.d[k]);
  }
  update(dt) {
    if (this.seesRuleBreak) { this.seen += dt; if (this.seen >= 0.5 && !this.angry) { this.angry = true; this.seesRuleBreak = false; this.seen = 0; this.TargetPlayer(); this.CorrectPlayer(); } }
    else this.seen = 0;
    if (this.coolDown > 0) this.coolDown -= dt;
  }
  fixedUpdate() {
    const S = this.scene, p = S.player;
    if (!this.angry) {
      if (p.guilt > 0 && !this.inOffice && aimAtPlayer(S, this)) this.seesRuleBreak = true;
      else { this.seesRuleBreak = false; if (this.agent.velocity.length() <= 1 && this.coolDown <= 0) this.Wander(); }
      const bully = this.beh(this.d.bullyScript);
      if (bully && bully.active && bully.guilt > 0 && !this.inOffice && !this.angry && !this.bullySeen && lineOfSight(S, posOf(this.o), posOf(bully.o), this.o)) {
        this.agent.setDestination(posOf(bully.o)); this.queue.QueueAudio(this.d.audNoBullying); this.bullySeen = true;
      }
    } else this.TargetPlayer();
  }
  onTriggerStay(other) {
    if (other.n === 'Office Trigger') this.inOffice = true;
    if (other.tag === 'Player' && this.angry) {
      const S = this.scene, p = S.player; this.inOffice = true; p.principalBugFixer = 0;
      const pd = this.ref(this.d.principalDetentionPoint), pl = this.ref(this.d.playerDetentionPoint);
      this.agent.warp(posOf(pd)); this.agent.isStopped = true;
      const t = posOf(pl); p.pos.set(t.x, 4, t.z); p.write();
      this.queue.QueueAudio(this.d.aud_Delay); this.queue.QueueAudio(this.d.audTimes[this.detentions]); this.queue.QueueAudio(this.d.audDetention); this.queue.QueueAudio(this.d.audScolds[rint(0, 2)]);
      if (this.officeDoor) this.officeDoor.LockDoor([15, 30, 45, 60, 99][this.detentions]);
      const baldi = this.beh(this.d.baldiScript); if (baldi && baldi.active) baldi.Hear(posOf(this.o), 8);
      this.coolDown = 5; this.angry = false; this.detentions = Math.min(4, this.detentions + 1);
    }
  }
  onTriggerExit(other) { if (other.n === 'Office Trigger') this.inOffice = false; if (other.n === 'Its a Bully') this.bullySeen = false; }
};

B.PlaytimeScript = class extends Behaviour {
  start() {
    this.agent = this.myAgent(); this.src = this.myAudio(); this.wanderer = this.beh(this.d.wanderer); this.animator = this.anim(this.d.animator);
    this.playerSeen = false; this.playCool = 0; this.coolDown = 0; this.jumpRopeStarted = false;
    this.separate = this.audio(this.d.separateAudio); this.oAlgo = this.audio(this.d.oAlgo);
    this.flash = this.beh(this.d.jumpRopeFlash);
    if (this.oAlgo) { this.oAlgo.loop = true; this.oAlgo.volume = 1; this.oAlgo.Play(); }
    this.Wander();
  }
  Wander() { if (!this.wanderer) return; this.wanderer.GetNewTargetHallway(); this.agent.setDestination(posOf(this.wanderer.o)); this.agent.speed = 160; this.coolDown = 1; }
  TargetPlayer() { if (this.animator) this.animator.setBool('disappointed', false); this.agent.setDestination(this.scene.player.pos); this.agent.speed = 160; this.coolDown = 0.2; }
  Disappoint() { if (this.animator) this.animator.setBool('disappointed', true); }
  update(dt) {
    const d = this.d;
    if (this.separate && d.separateAudio) {
      const t = clamp01((posOf(this.o).distanceTo(this.scene.player.pos) - d.separateAudioCloseDistance) / (d.separateAudioFarDistance - d.separateAudioCloseDistance));
      const v = d.separateAudioCloseVolume + (d.separateAudioNormalVolume - d.separateAudioCloseVolume) * t;
      this.separate.volume += (v - this.separate.volume) * clamp01(d.separateAudioSmoothSpeed * dt); this.separate.updateGain();
    }
    if (this.coolDown > 0) this.coolDown -= dt;
    if (this.playCool >= 0) this.playCool -= dt;
    else if (this.animator && this.animator.bools.disappointed) { this.playCool = 0; this.animator.setBool('disappointed', false); }
  }
  fixedUpdate() {
    const S = this.scene, p = S.player;
    if (!p.jumpRope) {
      if (this.playCool <= 0 && posOf(this.o).distanceTo(p.pos) <= 80 && aimAtPlayer(S, this)) { this.playerSeen = true; this.TargetPlayer(); }
      else if (this.playerSeen && this.coolDown <= 0) { this.playerSeen = false; this.Wander(); }
      else if (this.agent.velocity.length() <= 1 && this.coolDown <= 0) this.Wander();
      this.jumpRopeStarted = false; return;
    }
    if (!this.jumpRopeStarted) {
      this.agent.warp(this.agent.pos.clone().addScaledVector(forwardOf(this.agent.q), -10));
      if (this.flash) this.flash.Flash();
    }
    this.jumpRopeStarted = true; this.agent.speed = 0; this.playCool = 2.5;
  }
};

B.SweepScript = class extends Behaviour {
  start() { this.agent = this.myAgent(); this.src = this.myAudio(); this.wanderer = this.beh(this.d.wanderer); this.origin = posOf(this.o); this.waitTime = rand(120, 180); this.coolDown = 0; this.wanders = 0; this.on = false; }
  Wander() { this.wanderer.GetNewTargetHallway(); this.agent.setDestination(posOf(this.wanderer.o)); this.coolDown = 1; this.wanders++; }
  update(dt) {
    if (this.coolDown > 0) this.coolDown -= dt;
    if (this.waitTime > 0) this.waitTime -= dt;
    else if (!this.on) { this.on = true; this.wanders = 0; this.Wander(); this.play(this.src, this.d.aud_Intro); }
  }
  fixedUpdate() {
    if (this.agent.velocity.length() <= 0.1 && this.coolDown <= 0 && this.wanders < 5 && this.on) this.Wander();
    else if (this.wanders >= 5) { this.agent.setDestination(this.origin); this.waitTime = rand(120, 180); this.wanders = 0; this.on = false; }
  }
  onTriggerEnter(other) { if (this.scene.agents.has(other.id) || other.tag === 'Player') this.play(this.src, this.d.aud_Sweep); }
};

B.FirstPrizeScript = class extends Behaviour {
  start() {
    this.agent = this.myAgent(); this.agent.updateRotation = false; this.src = this.myAudio(); this.wanderer = this.beh(this.d.wanderer); this.motor = this.audio(this.d.motorAudio);
    this.coolDown = 1; this.autoBrakeCool = 0; this.crazyTime = 0; this.playerSeen = false; this.hugAnnounced = false; this.currentSpeed = this.d.normSpeed;
    this.Wander();
  }
  say(list) { if (this.src && !this.src.anyPlaying) this.play(this.src, list[rint(0, 1)]); }
  Wander() {
    if (!this.wanderer) return;
    this.wanderer.GetNewTargetHallway(); this.agent.setDestination(posOf(this.wanderer.o)); this.hugAnnounced = false;
    if (rint(0, 9) === 0 && this.coolDown <= 0) this.say(this.d.aud_Random);
    this.coolDown = 1;
  }
  update(dt) {
    const a = this.agent;
    if (this.coolDown > 0) this.coolDown -= dt;
    if (this.autoBrakeCool > 0) this.autoBrakeCool -= dt; else a.autoBraking = true;
    if (this.crazyTime <= 0) {
      const st = a.steeringTarget, dx = st.x - a.pos.x, dz = st.z - a.pos.z;
      if (dx * dx + dz * dz > 0.01) {
        const want = Math.atan2(-dx, -dz), cur = new THREE.Euler().setFromQuaternion(a.q, 'YXZ').y;
        const diff = Math.atan2(Math.sin(want - cur), Math.cos(want - cur));
        if (Math.abs(diff) < 5 * D2R) { a.q.copy(yawQ(want)); a.speed = this.currentSpeed; }
        else { a.q.copy(yawQ(cur + Math.sign(diff) * Math.min(Math.abs(diff), this.d.turnSpeed * dt))); a.speed = 0; a.write(); }
      }
    } else {
      a.speed = 0; const cur = new THREE.Euler().setFromQuaternion(a.q, 'YXZ').y; a.q.copy(yawQ(cur - 180 * D2R * dt)); a.write(); this.crazyTime -= dt;
    }
    if (this.motor) this.motor.setPitch(Math.min(4, a.velocity.length() + 1));
  }
  fixedUpdate() {
    if (aimAtPlayer(this.scene, this)) {
      if (!this.playerSeen) this.say(this.d.aud_Found);
      this.playerSeen = true; this.agent.setDestination(this.scene.player.pos); this.coolDown = 0.5; this.currentSpeed = this.d.runSpeed; return;
    }
    this.currentSpeed = this.d.normSpeed;
    if (this.playerSeen && this.coolDown <= 0) { this.say(this.d.aud_Lost); this.playerSeen = false; this.Wander(); }
    else if (this.agent.velocity.length() <= 1 && this.coolDown <= 0 && posOf(this.o).distanceTo(this.agent.destination) < 5) this.Wander();
  }
  onTriggerEnter(other) { if (other.tag === 'Player') { if (!this.hugAnnounced) { this.say(this.d.aud_Hug); this.hugAnnounced = true; } this.agent.autoBraking = false; } }
  onTriggerExit(other) { if (other.tag === 'Player') this.autoBrakeCool = 1; }
};
B.FirstPrizeSpriteScript = class extends Behaviour {
  update() {
    const body = this.ref(this.d.body); if (!body) return;
    const b = posOf(body), c = this.scene.camera.position;
    let a = Math.atan2(-(c.z - b.z), c.x - b.x) / D2R; if (a < 0) a += 360;
    const yawU = -new THREE.Euler().setFromQuaternion(trs(body).q, 'YXZ').y / D2R;
    a += (yawU % 360 + 360) % 360;
    const i = ((roundToInt(a / 22.5) % 16) + 16) % 16;
    const s = this.d.sprites[i]; if (s && s.spr) this.scene.setSprite(this.o, s.spr);
  }
};

B.BullyScript = class extends Behaviour {
  start() { this.src = this.myAudio(); this.wanderer = this.beh(this.d.wanderer); this.gc = this.beh(this.d.gc); this.waitTime = rand(60, 120); this.on = false; this.activeTime = 0; this.guilt = 0; this.spoken = false; }
  place(p) { const t = trs(this.o); this.scene.setWorld(this.o, compose(p, t.q, t.s)); }
  Activate() {
    for (let i = 0; i < 20; i++) { this.wanderer.GetNewTargetHallway(); const p = posOf(this.wanderer.o); p.y += 5; this.place(p); if (p.distanceTo(this.scene.player.pos) >= 20) break; }
    this.on = true;
  }
  Reset() { const p = posOf(this.o); p.y -= 20; this.place(p); this.waitTime = rand(60, 120); this.on = false; this.activeTime = 0; this.spoken = false; }
  update(dt) {
    if (this.waitTime > 0) this.waitTime -= dt; else if (!this.on) this.Activate();
    if (this.on) { this.activeTime += dt; if (this.activeTime >= 180 && posOf(this.o).distanceTo(this.scene.player.pos) >= 120) this.Reset(); }
    if (this.guilt > 0) this.guilt -= dt;
  }
  fixedUpdate() {
    if (!this.on) return;
    if (posOf(this.o).distanceTo(this.scene.player.pos) <= 30 && aimAtPlayer(this.scene, this, 4)) {
      if (!this.spoken) { this.play(this.src, this.d.aud_Taunts[rint(0, 1)]); this.spoken = true; }
      this.guilt = 10;
    }
  }
  onTriggerEnter(other) {
    if (other.tag !== 'Player' || !this.on) return;
    const it = this.gc.item; if (!it[0] && !it[1] && !it[2]) { this.play(this.src, this.d.aud_Denied); return; }
    let n = rint(0, 2); while (!it[n]) n = rint(0, 2);
    this.gc.LoseItem(n); this.play(this.src, this.d.aud_Thanks[rint(0, 1)]); this.Reset();
  }
  onTriggerStay(other) { if (other.n === 'Principal of the Thing' && this.guilt > 0) this.Reset(); }
};

B.CraftersScript = class extends Behaviour {
  start() {
    this.agent = this.myAgent(); this.src = this.myAudio(); this.gc = this.beh(this.d.gc); this.sprite = this.ref(this.d.sprite);
    this.forceShow = 0; this.anger = 0; this.angry = false; this.gettingAngry = false;
    if (this.sprite) this.scene.setActive(this.sprite, false);
  }
  GiveLocation(loc, flee) { if (!this.angry && this.agent && this.active) { this.agent.setDestination(loc); if (flee) this.forceShow = 3; } }
  update(dt) {
    const S = this.scene, p = S.player.pos, me = posOf(this.o);
    if (this.forceShow > 0) this.forceShow -= dt;
    if (this.gettingAngry) {
      this.anger += dt;
      if (this.anger >= 1 && !this.angry) { this.angry = true; this.play(this.src, this.d.aud_Intro); const s = this.d.angrySprite; if (s && s.spr && this.sprite) S.setSprite(this.sprite, s.spr); }
    } else if (this.anger > 0) this.anger -= dt;
    if (!this.angry) { if (this.sprite) S.setActive(this.sprite, (me.distanceTo(this.agent.destination) <= 20 && me.distanceTo(p) >= 60) || this.forceShow > 0); return; }
    this.agent.speed += 60 * dt; this.agent.setDestination(p);
    if (this.src && !this.src.anyPlaying) this.play(this.src, this.d.aud_Loop);
  }
  fixedUpdate() {
    if (this.gc.notebooks >= 7) {
      const me = posOf(this.o), cam = this.scene.camera; cam.updateMatrixWorld();
      const v = me.clone().setY(me.y + 2).project(cam);
      this.gettingAngry = v.z < 1 && Math.abs(v.x) <= 1.1 && !!this.sprite && this.sprite.a && aimAtPlayer(this.scene, this, 2);
    }
  }
  onTriggerEnter(other) {
    if (other.tag === 'Player' && this.angry) {
      const S = this.scene, p = S.player, t = posOf(this.ref(this.d.playerTeleportPoint)); p.pos.set(t.x, 4, t.z); p.write();
      const ba = S.agentByName('Baldi'); if (ba) ba.warp(posOf(this.ref(this.d.baldiTeleportPoint)));
      S.setActive(this.o, false);
    }
  }
};
B.CraftersTriggerScript = class extends Behaviour {
  give(r, flee) { const c = this.beh(this.d.crafters); const t = this.ref(r); if (c && c.active && c.agent && t) c.GiveLocation(posOf(t), flee); }
  onTriggerEnter(other) { if (other.tag === 'Player') this.give(this.d.goTarget, false); }
  onTriggerExit(other) { if (other.tag === 'Player') this.give(this.d.fleeTarget, true); }
};

B.AgentTest = class extends Behaviour {
  start() { this.agent = this.myAgent(); this.wanderer = this.beh(this.d.wanderer); this.coolDown = 0; }
  fixedUpdate() {
    if (!this.agent || !this.wanderer) return;
    if (this.coolDown > 0) this.coolDown -= 0.02;
    if (aimAtPlayer(this.scene, this)) { this.agent.setDestination(this.scene.player.pos); this.coolDown = 1; }
    else if (this.agent.velocity.length() <= 1 && this.coolDown <= 0) { this.wanderer.GetNewTarget(); this.agent.setDestination(posOf(this.wanderer.o)); this.coolDown = 1; }
  }
};

B.BsodaEffectScript = class extends Behaviour {
  start() { this.agent = this.myAgent(); this.inB = 0; this.vel = V(); }
  update(dt) {
    if (!this.agent) return;
    if (this.inB > 0) { this.inB -= dt; this.agent.override = this.vel; }
    else if (this.stun > 0) { this.stun -= dt; this.agent.override = this.still || (this.still = V()); } // asked-for change to the mod: Baldi stays stunned after a BSODA
    else this.agent.override = null;
  }
  onTriggerStay(other) {
    if (!this.agent) return;
    const bs = this.scene.behavioursOf(other).find(b => b.c.cls === 'BsodaSparyScript');
    if (bs) { this.vel.copy(bs.velocity); this.inB = 1; if (this.o.n === 'Baldi') this.stun = 5; }
    else if (other.n === 'Gotta Sweep' && this.o.n !== 'Gotta Sweep') { const s = this.scene.agents.get(other.id); this.vel.copy(forwardOf(this.agent.q)).multiplyScalar(this.agent.speed * 0.1).add(s.velocity); this.inB = 1; }
  }
  onTriggerExit() { this.inB = 0; }
};
B.BsodaSparyScript = class extends Behaviour {
  start() { this.velocity = forwardOf(trs(this.o).q).multiplyScalar(this.d.speed); this.life = 30; }
  update(dt) {
    const t = trs(this.o); t.p.addScaledVector(this.velocity, dt); this.scene.setWorld(this.o, compose(t.p, t.q, t.s));
    this.life -= dt; if (this.life < 0) this.scene.setActive(this.o, false);
  }
};
B.AlarmClockScript = class extends Behaviour {
  start() { this.timeLeft = 30; this.life = 35; this.rang = false; this.src = this.myAudio(); }
  update(dt) {
    if (this.timeLeft >= 0) this.timeLeft -= dt;
    else if (!this.rang) {
      this.rang = true; const b = this.scene.gc.baldi; if (b && b.active) b.Hear(posOf(this.o), 8);
      if (this.src && this.d.ring) { this.src.clip = this.d.ring.aud; this.src.loop = false; this.src.Play(); }
    }
    if (this.life >= 0) this.life -= dt; else { if (this.src) this.src.stopAll(); this.scene.setActive(this.o, false); }
  }
};
B.TapePlayerScript = class extends Behaviour {
  start() { this.src = this.myAudio(); }
  Play() {
    const s = this.ref(this.d.sprite) || this.scene.compOwner.get(this.d.sprite && this.d.sprite.ref);
    if (s && this.d.closedSprite && this.d.closedSprite.spr) this.scene.setSprite(s, this.d.closedSprite.spr);
    if (this.src) this.src.Play();
    const b = this.scene.gc.baldi; if (b && b.active) b.ActivateAntiHearing(30);
  }
};

// ---- jump rope, popups, HUD
B.JumpRopeScript = class extends Behaviour {
  start() { this.onEnable(); }
  onEnable() { this.jumpDelay = 0.1; this.ropeHit = true; this.jumpStarted = false; this.jumps = 0; this.ropePosition = 0; this.scene.ui.setText(this.d.jumpCount.ref, 'oh oh oh he sac the queen'); if (this.scene.cameraScript) this.scene.cameraScript.jumpHeight = 0; }
  update(dt) {
    if (this.jumpDelay > 0) this.jumpDelay -= dt;
    else if (!this.jumpStarted) { this.jumpStarted = true; this.ropePosition = 1; const r = this.anim(this.d.rope); if (r) r.trigger('ActivateJumpRope'); this.ropeHit = false; }
    if (this.ropePosition > 0) this.ropePosition -= dt;
    else if (!this.ropeHit) {
      this.ropeHit = true;
      if (this.scene.cameraScript.jumpHeight <= 0.2) { this.jumps = 0; this.jumpDelay = 0.5; }
      else { this.jumps++; this.jumpDelay = 0.1; if (this.jumps >= 1) this.scene.player.DeactivateJumpRope(); }
      this.jumpStarted = false;
    }
  }
};
B.JumpRopeImageFlash = class extends Behaviour {
  parts() { return ['flashImage', 'secondFlashImage', 'flashText', 'flashTMPText'].map(k => this.d[k] && this.scene.ui.byComp.get(this.d[k].ref)).filter(Boolean); }
  alpha(a) { for (const p of this.parts()) { p.node.el.style.opacity = a; p.node.el.style.visibility = a > 0.001 ? '' : 'hidden'; } }
  start() { if (this.d.hideOnStart) this.alpha(0); }
  Flash() {
    if (this.gen) { if (!this.d.restartIfAlreadyPlaying) return; this.stopCo(this.gen); }
    const src = this.audio(this.d.flashAudio); if (this.d.playAudio && src) src.Play();
    this.gen = this.co(this.run());
  }
  *run() {
    let t = 0; const d = this.d;
    while (t < d.fadeDuration) { t += this.scene.dt; this.alpha(d.startingAlpha + (d.endingAlpha - d.startingAlpha) * clamp01(t / d.fadeDuration)); yield; }
    this.alpha(d.endingAlpha); this.gen = null;
  }
};
B.NotebookPopup = class extends Behaviour {
  start() { this.entry = this.d.popupText && this.scene.ui.byComp.get(this.d.popupText.ref); this.set(0); }
  set(a) { this.a = a; if (this.entry) this.entry.node.txt.el.style.opacity = a; }
  ShowMessage(m) { if (!this.entry) return; if (this.gen) this.stopCo(this.gen); this.scene.ui.setText(this.d.popupText.ref, m); this.gen = this.co(this.run()); }
  *run() {
    const S = this.scene, src = this.audio(this.d.audioSource) || this.myAudio();
    this.set(1); if (src) src.Play(); yield;
    while (src && src.anyPlaying) yield;
    this.set(0); this.gen = null;
  }
};
B.NotebookPopupAnimation = class extends Behaviour {
  start() { const e = this.d.anim; this.target = e && (this.scene.compOwner.get(e.ref) || this.o); this.base = this.o.rt && this.o.rt.m_AnchoredPosition.slice(); }
  PlayPopup() { if (this.gen) this.stopCo(this.gen); this.gen = this.co(this.run()); }
  *run() {
    const S = this.scene, clip = ANIMS.TextPopupAnimation, n = this.node(); if (!n) return;
    const sample = (keys, t) => { if (t <= keys[0][0]) return keys[0][1]; for (let i = 0; i + 1 < keys.length; i++) if (t <= keys[i + 1][0]) { const k = (t - keys[i][0]) / (keys[i + 1][0] - keys[i][0]); const a = keys[i][1], b = keys[i + 1][1]; if (typeof a === 'number') return a + (b - a) * k; return { z: a.z + (b.z - a.z) * k }; } return keys[keys.length - 1][1]; };
    let t = 0, x = this.base[0], y = this.base[1];
    while (t < clip.len) {
      t += S.dt;
      for (const c of clip.curves) {
        const v = sample(c.keys, t);
        if (c.attr === 'm_AnchoredPosition.x') x = v; else if (c.attr === 'm_AnchoredPosition.y') y = v;
        else if (c.kind === 'Euler') n.el.style.rotate = -v.z + 'deg';
      }
      n.el.style.translate = (x - this.base[0]) + 'px ' + (this.base[1] - y) + 'px';
      yield;
    }
  }
};
B.TMPIndividualLetterShrink = class extends Behaviour {
  PlayShrink() { if (this.gen) this.stopCo(this.gen); this.gen = this.co(this.run()); }
  *run() {
    const d = this.d, n = this.node(); if (!n || !n.txt) return; let t = 0;
    while (t < d.shrinkDuration) {
      t += this.scene.dt; const k = smooth(clamp01(t / d.shrinkDuration));
      const sx = d.startingScale.x + (d.endingScale.x - d.startingScale.x) * k, sy = d.startingScale.y + (d.endingScale.y - d.startingScale.y) * k;
      n.txt.el.style.scale = sx + ' ' + sy; yield;
    }
  }
};
B.DetentionTextScript = class extends Behaviour {
  start() { this.door = this.beh(this.d.door); const c = this.o.c.find(c => c.cls === 'TextMeshProUGUI'); this.pid = c && c.pid; }
  update() { if (this.door) this.scene.ui.setText(this.pid, this.door.lockTime > 0 ? 'You have detention! \n' + Math.ceil(this.door.lockTime) + ' seconds remain!' : ''); }
};
B.ClickIndicator = class extends Behaviour {
  update() {
    if (++this.n % 3 !== 0 && this.n) return; this.n = this.n || 0;
    const S = this.scene, hit = S.raycastCenter(), o = hit && hit.col.o, cur = this.ref(this.d.MouseCursor); if (!cur) return;
    let on = false; if (o) { const dist = S.player.pos.distanceTo(posOf(o)); on = (o.tag === 'Door' && dist <= 15) || ((o.tag === 'Item' || o.tag === 'Notebook') && dist <= 10); }
    S.setActive(cur, on);
  }
};
B.SpoopObjectMover = class extends Behaviour {
  start() { this.gc = this.beh(this.d.gc); this.played = false; this.target = this.ref(this.d.objectToEnable) || this.o; if (this.d.disableObjectOnStart) this.scene.setActive(this.target, false); }
  update() { if (!this.played && this.gc && this.gc.spoopMode) { this.played = true; this.scene.setActive(this.target, true); this.co(this.run()); } }
  *run() {
    const S = this.scene, d = this.d, o = this.target; let t = 0;
    const set = (y) => { o.rt.m_AnchoredPosition = [o.rt.m_AnchoredPosition[0], y]; S.ui.layout(); };
    while (t < d.duration) { t += S.dt; set(d.startY + (d.endY - d.startY) * smooth(clamp01(t / d.duration))); yield; }
    set(d.endY);
  }
};

// ---- UI effects
B.SmoothUIPosition = class extends Behaviour {
  start() { this.from = this.o.rt.m_AnchoredPosition.slice(); this.t = 0; }
  update() {
    const d = this.d, S = this.scene; if (this.done) return;
    this.t += S.udt; const k = smooth(clamp01(this.t / Math.max(0.001, d.moveDuration)));
    this.o.rt.m_AnchoredPosition = [this.from[0] + (d.targetPosition.x - this.from[0]) * k, this.from[1] + (d.targetPosition.y - this.from[1]) * k];
    const n = this.node(); if (n) S.ui.layoutNode(n, n.lastW, n.lastH);
    if (k >= 1) this.done = true;
  }
};
const src0 = (b, r) => b.audio(r && (Array.isArray(r) ? r[0] : r));
B.DancinToAudio = class extends Behaviour {
  start() { this.src = src0(this, this.d.targetObjects); this.s = [1, 1]; }
  update(dt) {
    const n = this.node(), d = this.d; if (!n) return;
    if (this.src && this.src.isPlaying) {
      const a = clamp01(Math.sqrt(this.src.rms() / 16) * 10), k = clamp01(d.zoomSpeed * dt);
      this.s[0] += (d.minDance + (d.maxDance - d.minDance) * a - this.s[0]) * k; this.s[1] += (d.minDance_Y + (d.maxDanceY - d.minDance_Y) * a - this.s[1]) * k;
      n.el.style.scale = (d.usingAllTransform || d.x ? this.s[0] : 1) + ' ' + (d.usingAllTransform || d.y ? this.s[1] : 1);
    } else n.el.style.scale = '';
  }
};
B.ScalePulse = class extends Behaviour {
  start() { this.src = src0(this, this.d.audioSource); this.can = true; this.th = this.d.audioSensitivity; this.state = 0; this.t = 0; }
  update(dt) {
    const d = this.d, n = this.node(); if (!n || !this.src || !d.enablePulse) return;
    const db = dB(this.src.rms());
    if (db < d.audioSensitivity) { this.can = true; this.th = d.audioSensitivity; }
    if (this.can && db >= this.th) { if (this.state === 0) { this.state = 1; this.t = 0; } this.can = false; this.th = d.loudAudioSensitivity; }
    if (!this.state) { n.el.style.scale = ''; return; }
    this.t += dt; let v = 1;
    if (this.state === 1) { const k = this.t / Math.max(0.001, d.riseDuration); v = smoother(k); if (k >= 1) { this.state = 2; this.t = 0; } }
    else if (this.state === 2) { if (this.t >= d.waitDuration) { this.state = 3; this.t = 0; } }
    else { const k = this.t / Math.max(0.001, d.returnDuration); v = 1 - smoother(k); if (k >= 1) this.state = 0; }
    n.el.style.scale = 1 + d.pulseAmount * v;
  }
};
B.BeatSprite = class extends Behaviour {
  start() { this.src = src0(this, this.d.music); this.last = -10; this.left = true; this.angle = 0; this.t = 0; }
  update(dt) {
    const d = this.d, n = this.node(); if (!n) return; this.t += dt;
    if (this.src && this.src.isPlaying && this.src.rms() * 0.9 > d.beatThreshold && this.t - this.last > d.beatCooldown) { this.last = this.t; this.angle = this.left ? d.rotateAmount : -d.rotateAmount; this.left = !this.left; }
    this.angle -= this.angle * clamp01(d.returnSpeed * dt);
    n.el.style.rotate = -((this.o.rt.rz || 0) + this.angle) + 'deg';
  }
};
B.AudioUIShake = class extends Behaviour {
  start() { this.srcs = (this.d.audioSources || []).map(r => this.audio(r)).filter(Boolean); }
  update() {
    const n = this.node(); if (!n) return; let db = -80;
    for (const s of this.srcs) if (s.isPlaying) db = Math.max(db, dB(s.rms()));
    if (db > this.d.thresholdDB) { const k = clamp01((db - this.d.thresholdDB) / 20) * this.d.shakeStrength; n.el.style.translate = rand(-1, 1) * k + 'px ' + rand(-1, 1) * k + 'px'; }
    else n.el.style.translate = '';
  }
};
B.ShittyRotateThing = class extends Behaviour {
  start() { this.src = src0(this, this.d.audioSource); this.armed = true; this.pos = true; this.loud = false; this.angle = 0; this.t = 9; }
  update(dt) {
    const d = this.d, n = this.node(); if (!n) return;
    const db = this.src && this.src.isPlaying ? dB(this.src.rms()) : -80;
    if (db < d.audioSensitivity) { this.loud = false; this.armed = true; }
    const th = this.loud ? d.loudAudioSensitivity : d.audioSensitivity; if (db < th) this.armed = true;
    if (this.armed && db >= th) { this.armed = false; this.loud = true; this.from = this.pos ? d.initialAngle : -d.initialAngle; this.to = this.pos ? d.positiveAngle : d.negativeAngle; this.pos = !this.pos; this.t = 0; }
    this.t += dt; const r = Math.max(0.001, d.rotationDuration), ret = Math.max(0.001, d.returnDuration);
    if (this.t < r) this.angle = this.from + (this.to - this.from) * smoother(this.t / r); else if (this.t < r + ret) this.angle = this.to * (1 - smoother((this.t - r) / ret)); else this.angle = 0;
    n.el.style.rotate = -((this.o.rt.rz || 0) + this.angle) + 'deg';
  }
};
B.UIImageAlphaLoop = class extends Behaviour {
  start() { this.src = src0(this, this.d.audioSource); this.t = 9; this.loud = false; this.armed = true; const n = this.node(); if (n) { n.el.style.opacity = 0; n.el.style.pointerEvents = 'none'; } }
  update(dt) {
    const d = this.d, n = this.node(); if (!n) return;
    const db = this.src && this.src.isPlaying ? dB(this.src.rms()) : -80;
    if (db < d.normalThresholdDB) { this.loud = false; this.armed = true; }
    const th = this.loud ? d.loudThresholdDB : d.normalThresholdDB; if (db < th) this.armed = true;
    if (this.armed && this.t >= d.fadeDuration && db >= th) { this.armed = false; this.loud = true; this.t = 0; }
    this.t += dt; n.el.style.opacity = d.startingAlpha * Math.max(0, 1 - this.t / Math.max(0.001, d.fadeDuration));
  }
};
B.ButtonHoverScale = class extends Behaviour {
  start() { const n = this.node(); if (!n) return; n.el.style.transition = 'scale 0.2s ease-out'; n.el.addEventListener('pointerenter', () => n.el.style.scale = this.d.hoverScale); n.el.addEventListener('pointerleave', () => n.el.style.scale = 1); }
};
B.TextUnderliner = class extends Behaviour {
  set(v) { const n = this.node(); const t = this.d.text && this.scene.ui.byComp.get(this.d.text.ref); const el = t && t.node.txt && t.node.txt.el; if (el) el.style.textDecoration = v; }
  Underline() { this.set('underline'); }
  Ununderline() { this.set('none'); }
};
B.MouseoverScript = class extends Behaviour {
  start() {
    const n = this.node(); if (!n) return;
    n.el.addEventListener('pointerenter', () => this.scene.invokeCalls(this.d.mouseOver.m_PersistentCalls.m_Calls, n));
    if (this.d.mouseExit) n.el.addEventListener('pointerleave', () => this.scene.invokeCalls(this.d.mouseExit.m_PersistentCalls.m_Calls, n));
  }
};
B.PlayAfterAudio = class extends Behaviour {
  start() { this.intro = this.audio(this.d.musicIntro); this.loopSrc = this.audio(this.d.musicLoop); this.started = false; if (this.intro) this.intro.Play(); }
  update() {
    if (!this.intro || !this.loopSrc) return;
    if (this.intro.isPlaying && !this.intro.pending) this.started = true;
    if (this.started && (!this.intro.isPlaying || audio.ctx.currentTime - this.intro.startedAt >= this.intro.dur - 0.05)) { this.intro.Stop(); this.loopSrc.loop = true; this.loopSrc.Play(); this.enabled = false; }
  }
};
// approximations of the cosmetic sprite effects
B.SpriteRendererSpin = class extends Behaviour {
  start() { this.angle = 0; this.parent = this.scene.byId.get(this.o.p); const t = trs(this.o); this.local = t.p.clone().sub(posOf(this.parent)); this.s = t.s; }
  update(dt) { if (!this.d.enableSpin) return; this.angle = (this.angle + this.d.spinSpeed * dt) % 360; this.scene.setWorld(this.o, compose(posOf(this.parent).add(this.local), yawQ(-this.angle * D2R), this.s)); }
};
B.SpriteSeizure = class extends Behaviour {
  start() { this.t = 0; }
  update(dt) {
    this.t += dt; if (this.t < this.d.speed) return; this.t = 0;
    const d = this.d, t = trs(this.o); this.scene.setWorld(this.o, compose(t.p, unityEuler(rand(-d.rotationRangeX, d.rotationRangeX), rand(-d.rotationRangeY, d.rotationRangeY), rand(-d.rotationRangeZ, d.rotationRangeZ)), t.s));
  }
};
B.BeatSpriteMovement = class extends Behaviour {
  start() { this.parent = this.scene.byId.get(this.o.p); this.local = this.parent.matrix.clone().invert().multiply(this.o.matrix); this.t = 0; this.fwd = true; this.bt = 9; }
  update(dt) {
    const d = this.d; this.t += dt; const k = smooth(clamp01(this.t / d.moveDuration)); const h = d.horizontalDistance;
    const x = this.fwd ? -h + 2 * h * k : h - 2 * h * k;
    if (this.lastX !== undefined && ((this.lastX < 0 && x >= 0) || (this.lastX > 0 && x <= 0))) this.bt = 0; this.lastX = x;
    this.bt += dt; let by = 0, q = 1;
    if (this.bt < d.bounceDuration) { const s = Math.sin(this.bt / d.bounceDuration * Math.PI); by = -s * d.bounceDistance; q = 1 + (d.squashAmount - 1) * s; }
    const m = new THREE.Matrix4().makeTranslation(x, by, 0).multiply(this.local).multiply(new THREE.Matrix4().makeScale(1 / q, q, 1));
    this.scene.setWorld(this.o, this.parent.matrix.clone().multiply(m));
    if (this.t >= d.moveDuration) { this.t = 0; this.fwd = !this.fwd; }
  }
};
const skewWobble = class extends Behaviour {
  start() { this.t = 0; }
  update(dt) {
    const n = this.node(); if (!n || this.d.enableEffect === false) return; this.t += dt * (this.d.animationSpeed || 1);
    const a = (this.d.maxSkew || 0.1) * 12 * Math.sin(this.t * 9); const el = n.img ? n.el : (n.txt && n.txt.el); if (el && !el.style.transform.includes('scale')) el.style.transform = `skewX(${a.toFixed(2)}deg)`;
  }
};
B.leImageSkew = skewWobble;
B.leImageSkew_butwithCenterScaleX = skewWobble;

// ---- menus, endings
B.WarningScreenScript = class extends Behaviour { update() { if (Input.anyDown || Input.touch.tap || this.scene.clickedAnywhere) game.loadScene(this.d.LoadScene || 'MainMenu'); } };
B.MenuController = class extends Behaviour {
  update() {
    if (Input.keyDown('Escape') && this.d.back) { const b = this.ref(this.d.back); if (b && b !== this.o) { this.scene.setActive(b, true); this.scene.setActive(this.o, false); } }
  }
};
B.StartButton = class extends Behaviour { StartGame() { Prefs.set('CurrentMode', this.d.currentMode ? 'endless' : 'story'); game.loadScene(this.d.LoadScene || 'School', true); } };
B.ExitButtonScript = class extends Behaviour { ExitGame() { game.quit(); } };
B.SecretScript = class extends Behaviour { LoadScene() { game.loadScene('Secret'); } };
B.EndlessTextScript = class extends Behaviour {
  start() { const c = this.o.c.find(c => c.cls === 'TextMeshProUGUI' || c.cls === 'Text'); if (c) this.scene.ui.setText(c.pid, this.scene.ui.getText(c.pid) + '\nHigh Score: ' + Prefs.get('HighBooks', 0) + ' Notebooks'); }
};
B.OptionsManager = class extends Behaviour {
  start() { if (!Prefs.has('MouseSensitivity')) Prefs.set('MouseSensitivity', 2); if (this.d.slider) this.scene.ui.setSliderValue(this.d.slider.ref, Prefs.get('MouseSensitivity', 2)); }
};
B.GameOverScript = class extends Behaviour {
  start() { this.delay = 6.5; this.src = this.myAudio(); const c = this.o.c.find(c => c.cls === 'Image'); if (c && this.d.gameOverImage) this.scene.ui.setSprite(c.pid, this.d.gameOverImage.spr); }
  update(dt) { this.delay -= dt; if (this.delay <= 0 && !this.done) { this.done = true; game.loadScene(this.d.LoadScene || 'MainMenu'); } }
};
B.YouWonScript = class extends Behaviour { start() { this.delay = 10; } update(dt) { this.delay -= dt; if (this.delay <= 0 && !this.done) { this.done = true; game.quit(); } } };
B.ScoreScript = class extends Behaviour {
  start() {
    if (Prefs.get('CurrentMode', 'story') === 'endless') {
      const st = this.ref(this.d.scoreText); if (st) this.scene.setActive(st, true);
      if (this.d.text) this.scene.ui.setText(this.d.text.ref, 'Score:\n' + Prefs.get('CurrentBooks', 0) + ' Notebooks');
    }
  }
};
B.Script = class extends Behaviour {
  start() { this.src = this.audio(this.d.audioDevice); this.played = false; }
  onTriggerEnter(other) { if (!this.played && other.tag === 'Player' && this.src) { this.src.Play(); this.played = true; } }
  update() { if (this.played && this.src && !this.src.isPlaying && !this.done) { this.done = true; game.quit(); } }
};

// ---------------------------------------------------------------- InputManager (InputAction order and defaults from the game)
const InputMan = {
  defaults: () => [['KeyA'], ['KeyD'], ['KeyW'], ['KeyS'], ['', 'Mouse0'], ['', 'Mouse1'], ['Digit1'], ['Digit2'], ['Digit3'], ['ShiftLeft'], ['Space'], ['Space'], ['Escape']].map(a => [a[0], a[1] || '']),
  map: null,
  get() { if (!this.map) { const s = Prefs.get('bindings', ''); try { this.map = s ? JSON.parse(s) : null; } catch (e) { } if (!this.map) this.map = this.defaults(); } return this.map; },
  save() { Prefs.set('bindings', JSON.stringify(this.get())); },
  btn: (k) => k === 'Mouse0' ? 0 : k === 'Mouse1' ? 2 : k === 'Mouse2' ? 1 : +k.slice(5),
  held(a) { return this.get()[a].some(k => k && (k.startsWith('Mouse') ? Input.held.has(this.btn(k)) : Input.key(k))); },
  pressed(a) { return this.get()[a].some(k => k && (k.startsWith('Mouse') ? Input.mouseDown.has(this.btn(k)) : Input.keyDown(k))); },
  label(k) {
    if (!k) return '';
    const m = { Mouse0: 'Left Mouse Button', Mouse1: 'Right Mouse Button', Mouse2: 'Middle Mouse Button', Escape: 'ESC', ShiftLeft: 'LeftShift', ShiftRight: 'RightShift', ControlLeft: 'LeftControl', ControlRight: 'RightControl', AltLeft: 'LeftAlt', AltRight: 'RightAlt' };
    return m[k] || k.replace(/^Key|^Digit/, '');
  },
};
B.ControlsMenu = class extends Behaviour {
  start() { this.onEnable(); }
  onEnable() { this.update_texts(); }
  update_texts() {
    const map = InputMan.get();
    (this.d.labelTexts || []).forEach((_, i) => {
      if (!map[i]) return;
      if (this.d.buttonTexts[i]) this.scene.ui.setText(this.d.buttonTexts[i].ref, InputMan.label(map[i][0]));
      if (this.d.secondaryButtonTexts[i]) this.scene.ui.setText(this.d.secondaryButtonTexts[i].ref, InputMan.label(map[i][1]));
    });
  }
  show(k, v) { const o = this.ref(this.d[k]); if (o) this.scene.setActive(o, v); }
  open_(i, mouse) {
    this.i = i; this.mouse = mouse; this.show('confirmationPanel', true);
    const l = this.scene.ui.getText(this.d.labelTexts[i].ref), c = this.scene.ui.getText((mouse ? this.d.secondaryButtonTexts : this.d.buttonTexts)[i].ref);
    this.scene.ui.setText(this.d.confirmText.ref, l + '\n\n' + c);
  }
  StartRebindKeyboard(i) { this.open_(i, false); }
  StartRebindMouse(i) { this.open_(i, true); }
  ShowResetConfirmation() { this.show('resetConfirmationPanel', true); }
  CancelRebind() { this.show('confirmationPanel', false); this.left = 0; }
  CancelReset() { this.show('resetConfirmationPanel', false); }
  ConfirmReset() { this.show('resetConfirmationPanel', false); InputMan.map = InputMan.defaults(); InputMan.save(); this.update_texts(); }
  ResetKey() { InputMan.get()[this.i][this.mouse ? 1 : 0] = ''; InputMan.save(); this.update_texts(); this.CancelRebind(); }
  ConfirmRebind() { this.show('confirmationPanel', false); this.show('panel', true); this.left = 5; this.skip = true; }
  update() {
    if (!(this.left > 0)) return;
    const l = this.scene.ui.getText(this.d.labelTexts[this.i].ref);
    this.scene.ui.setText(this.d.counterText.ref, l + '\nPress a key to assign it to ' + l + '\n\n\n' + Math.ceil(this.left));
    if (this.skip) { this.skip = false; return; }
    let k = null;
    if (this.mouse) { for (const n of Input.mouseDown) k = 'Mouse' + (n === 2 ? 1 : n === 1 ? 2 : n); }
    else for (const c of Input.down) k = c;
    this.left -= this.scene.udt;
    if (k) { InputMan.get()[this.i][this.mouse ? 1 : 0] = k; InputMan.save(); this.left = 0; }
    if (this.left <= 0) { this.show('panel', false); this.update_texts(); }
  }
};

// ---------------------------------------------------------------- the math game
// In this mod MathGameScript.Start() ends with gc.DeactivateLearningGame(gameObject), so the screen is destroyed
// the frame it appears and no question is ever shown. Only the side effects of Start() run.
function openMathGame(S, gc) {
  if (gc.tutor) gc.tutor.Stop();
  if (gc.notebooks >= 2 && gc.mode === 'story') { gc.baldi.GetAngry(1); gc.baldi.GetTempAngry(0.25); }
  if (gc.notebooks === 3) gc.ActivateSpoopMode();
  if (gc.notebooks >= 2 ? false : gc.mode === 'endless') gc.baldi.GetAngry(-1);
  gc.DeactivateLearningGame();
}
function showTouch(on) { document.getElementById('touch').classList.toggle('hidden', !(on && game.isTouch)); }

// ---------------------------------------------------------------- runtime additions to a scene
Scene.prototype.behavioursOf = function (o) { return this.behavioursByObj.get(o.id) || []; };
Scene.prototype.agentByName = function (n) { for (const a of this.agents.values()) if (a.o.n === n && this.activeInHierarchy(a.o)) return a; return null; };
Scene.prototype.enableRenderer = function (o, on) { const r = this.renderObjs.get(o.id); if (!r || r.enabled === on) return; r.enabled = on; r.group.visible = on && this.activeInHierarchy(o); };
Scene.prototype.hideHud = function (hide) {
  const names = ['Hud'];
  for (const o of this.objects) if (o.rt && names.includes(o.n) && o.c.some(c => c.t === 'Canvas')) { const n = this.ui.nodes.get(o.id); if (n) n.el.style.visibility = hide ? 'hidden' : ''; }
};
Scene.prototype.setActive = function (o, on) {
  if (!!o.a === !!on) return;
  o.a = on;
  this.refreshVisibility();
  if (this.ui) this.ui.setActive(o.id, on);
  for (const x of this.descendants(o)) {
    if (x.cols) for (const col of x.cols) col.active = this.activeInHierarchy(x);
    for (const b of this.behavioursOf(x)) if (b.started && on && b.active && b.onEnable) b.onEnable();
    if (on && this.activeInHierarchy(x)) for (const c of x.c) if (c.t === 'Audio' && c.poa && c.en) { const s = this.audioSources.get(c.pid); if (s && s.clip) s.Play(); }
    if (!on) for (const c of x.c) if (c.t === 'Audio') { const s = this.audioSources.get(c.pid); if (s) s.stopAll(); }
  }
};
let spawnId = 1e9;
Scene.prototype.spawn = async function (prefab, pos, quat) { // Object.Instantiate
  const data = await loadLevel(prefab); if (game.scene !== this) return;
  const map = new Map(data.objects.map(o => [o.id, ++spawnId])); const pmap = new Map();
  const objs = data.objects;
  const rootO = objs.find(o => !map.has(o.p));
  const inv = new THREE.Matrix4().fromArray(rootO.m).invert();
  const rootScale = V().setFromMatrixScale(new THREE.Matrix4().fromArray(rootO.m));
  const world = compose(pos, quat, rootScale);
  for (const o of objs) {
    o.id = map.get(o.id); o.p = map.get(o.p) || 0; o.kids = o.kids.map(k => map.get(k));
    o.matrix = world.clone().multiply(inv).multiply(new THREE.Matrix4().fromArray(o.m));
    for (const c of o.c) if (c.pid) { const np = ++spawnId; pmap.set(c.pid, np); c.pid = np; }
    this.objects.push(o); this.byId.set(o.id, o); o.cp = o.c.map(c => c.pid);
    for (const c of o.c) if (c.pid) { this.compOwner.set(c.pid, o); this.compById.set(c.pid, c); }
  }
  for (const o of objs) {
    for (const c of o.c) if (c.d) for (const k in c.d) { const v = c.d[k]; if (v && v.ref && pmap.has(v.ref)) c.d[k] = { ref: pmap.get(v.ref) }; }
    this.addRender(o);
    for (const c of o.c) {
      if (c.t === 'Audio') this.audioSources.set(c.pid, new AudioSourceJS(c, o, this));
      if (c.t === 'Box' || c.t === 'Capsule') { const col = new Collider(this, o, c, c.t === 'Box' ? 'box' : 'capsule'); this.colliders.push(col); (o.cols || (o.cols = [])).push(col); }
    }
  }
  for (const o of objs) for (const c of o.c) if (c.t === 'MB') this.addBehaviour(o, c);
  for (const o of objs) for (const c of o.c) if (c.t === 'Audio' && c.poa && c.en) this.audioSources.get(c.pid).Play();
  if (prefab === 'BSODA_Spray') this.movers.push(rootO);
};
Scene.prototype.addRender = function (o) {
  if (!o.sr) return;
  const s = o.sr, group = new THREE.Group(); group.matrixAutoUpdate = false; group.matrix.copy(o.matrix);
  const g = new THREE.PlaneGeometry(1, 1); const mat = new THREE.MeshBasicMaterial({ transparent: true, alphaTest: 0.05, side: THREE.DoubleSide, map: getTexture(s.tex, COMMON.tex[s.tex]) });
  const mesh = new THREE.Mesh(g, mat); group.add(mesh); this.three.add(group);
  this.renderObjs.set(o.id, { o, group, meshes: [mesh], sprite: mesh, dynamic: true, enabled: !!s.en });
  this.setSprite(o, s); group.visible = this.activeInHierarchy(o) && !!s.en;
};
Scene.prototype.addBehaviour = function (o, c) {
  const K = B[c.cls]; if (!K) return;
  const b = new K(this, o, c);
  this.behaviours.push(b); this.behaviourByPid.set(c.pid, b);
  if (!this.behavioursByObj.has(o.id)) this.behavioursByObj.set(o.id, []);
  this.behavioursByObj.get(o.id).push(b);
  return b;
};

// ---------------------------------------------------------------- triggers (player, NPCs and spray against every trigger collider)
function runTriggers(S) {
  const movers = S.movers;
  for (const m of movers) {
    if (!S.activeInHierarchy(m)) { m.inside = null; continue; }
    const isPlayer = m.tag === 'Player' || m.n === 'Player';
    let p, r, y0, y1;
    if (isPlayer) { const ps = S.player; p = ps.pos; r = ps.cc.r; y0 = p.y + ps.cc.c[1] - ps.cc.h / 2; y1 = p.y + ps.cc.c[1] + ps.cc.h / 2; }
    else {
      const col = m.cols && (m.cols.find(c => c.trigger) || m.cols[0]); if (!col || !col.enabled) continue;
      p = col.box.getCenter(V()); r = col.kind === 'capsule' ? col.radius : (col.box.max.x - col.box.min.x) / 2; y0 = col.box.min.y; y1 = col.box.max.y;
    }
    const inside = new Set();
    for (const col of S.colliders) {
      if (col.o === m || !col.active || !col.enabled) continue;
      const other = col.o; const otherMover = movers.includes(other);
      if (!col.trigger && !otherMover) continue;
      if (otherMover && other.n === 'Player') continue; // handled from the player's side
      const b = col.box; if (p.x + r < b.min.x || p.x - r > b.max.x || p.z + r < b.min.z || p.z - r > b.max.z) continue;
      if (col.overlapsPlayer(p, r, y0, y1)) inside.add(other);
    }
    const prev = m.inside || new Set();
    const send = (name, a, b) => { for (const s of S.behavioursOf(a)) if (s.started && s.active && s[name]) s[name](b); };
    const both = (name, other) => { send(name, m, other); send(name, other, m); };
    for (const other of inside) { if (!prev.has(other)) both('onTriggerEnter', other); if (S.activeInHierarchy(other)) both('onTriggerStay', other); }
    for (const other of prev) if (!inside.has(other)) both('onTriggerExit', other);
    m.inside = inside;
  }
}

// ---------------------------------------------------------------- Game (scene manager + loop)
const FIXED = 0.02;
const game = {
  scene: null, wantLock: false, last: performance.now(), loadingScene: false, frameCount: 0, acc: 0,
  requestLock() {
    if (this.isTouch) return;
    if (this.wantLock && !document.pointerLockElement && this.scene && this.scene.gc) {
      try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => { }); } catch (e) { }
    }
  },
  quit() { document.getElementById('quit').classList.remove('hidden'); },
  async loadScene(name, showLoad) {
    if (this.loadingScene) return;
    this.loadingScene = true;
    const loadEl = document.getElementById('loading');
    if (showLoad) loadEl.classList.remove('hidden');
    if (this.scene) {
      for (const s of this.scene.audioSources.values()) s.stopAll();
      this.scene.three.traverse(o => { if (o.geometry) o.geometry.dispose(); });
    }
    if (audio.ctx) audio.ctx.resume();
    const uiRoot = document.getElementById('ui'); uiRoot.innerHTML = ''; document.getElementById('quit').classList.add('hidden');
    const data = await loadLevel(name);
    const S = new Scene(data);
    S.build();
    S.ui = new UIManager(uiRoot, S);
    S.invokeCalls = (calls, node) => invokeCalls(S, calls, node);
    S.onSlider = (node) => { if (node.o.n.includes('Slider')) Prefs.set('MouseSensitivity', node.slider.d.m_Value); };
    S.onHover = () => { };
    S.ui.build();
    S.behaviours = []; S.behaviourByPid = new Map(); S.behavioursByObj = new Map(); S.coroutines = []; S.agents = new Map(); S.animators = new Map(); S.movers = [];
    S.dt = 0; S.udt = 0;
    NAV.block.fill(0);
    for (const o of S.objects) for (const c of o.c) {
      if (c.t === 'MB') S.addBehaviour(o, c);
      else if (c.t === 'Agent') { S.agents.set(o.id, new Agent(S, o, c)); S.movers.push(o); }
      else if (c.t === 'Animator') { if (CTRL[c.ctrl]) S.animators.set(c.pid, new Animator(S, o, c)); }
      else if (c.t === 'CC') S.movers.unshift(o);
      else if (c.t === 'Video' && !uiRoot.querySelector('.uvideo')) {
        const v = document.createElement('video');  v.loop = false; v.playsInline = true; v.className = 'uvideo'; const screen = [...S.ui.nodes.values()].find(n => n.img && n.img.d.m_Texture && n.img.d.m_Texture.type === 'RenderTexture');
        if (screen) screen.el.appendChild(v); else uiRoot.prepend(v); fetch('portal.mp4').then(r => r.arrayBuffer()).then(b => { v.src = URL.createObjectURL(new Blob([b], { type: 'video/mp4' })); v.play().catch(() => { v.muted = true; v.play().catch(() => { }); }); });
      }
    }
    S.gc = S.behaviours.find(b => b instanceof B.GameControllerScript);
    for (const n of S.ui.nodes.values()) if (n.slider) S.ui.updateSlider(n);
    for (const n of S.ui.nodes.values()) if (n.button && n.button.cls === 'Toggle') { const g = n.button.d.graphic && S.ui.byComp.get(n.button.d.graphic.ref); if (g) g.node.el.style.visibility = n.button.d.m_IsOn ? 'visible' : 'hidden'; }
    // the Secret scene's Hud is a World Space canvas parked far off the map, not a screen overlay
    if (name === 'Secret') for (const [id, n] of S.ui.nodes) if (n.o.n === 'Hud' && n.o.c.some(c => c.t === 'Canvas')) n.el.style.visibility = 'hidden';
    for (const n of S.ui.nodes.values()) if (n.o.n === 'PauseMenu') n.el.style.zIndex = 5;
    this.scene = S; this.acc = 0;
    this.startNew(S);
    resize();
    for (const s of S.audioSources.values()) if (s.c.poa && s.c.en && S.activeInHierarchy(s.obj) && s.clip && !s.isPlaying) s.Play();
    document.body.dataset.scene = name;
    const is3D = S.camObj && S.objects.some(o => o.mesh || o.sr);
    canvas.style.visibility = is3D ? 'visible' : 'hidden';
    if (showLoad) setTimeout(() => loadEl.classList.add('hidden'), 400); else loadEl.classList.add('hidden');
    showTouch(!!S.gc);
    if (!S.gc) { this.wantLock = false; if (document.pointerLockElement) document.exitPointerLock(); }
    this.loadingScene = false;
  },
  startNew(S) { // Start() for everything that has just become active: player first, then controller, camera, the rest
    const order = (b) => b instanceof B.PlayerScript ? 0 : b instanceof B.GameControllerScript ? 1 : b instanceof B.CameraScript ? 2 : 3;
    const todo = S.behaviours.filter(b => !b.started && b.active);
    if (!todo.length) return;
    todo.sort((a, b) => order(a) - order(b));
    for (const b of todo) { b.started = true; try { b.start(); } catch (e) { console.error(b.c.cls, b.o.n, e.stack || e); b.enabled = false; } }
  },
  safe(b, fn, a) { try { b[fn](a); } catch (e) { console.error(b.c.cls, b.o.n, fn, e.stack || e); b.enabled = false; } },
  step(dtReal, elapsed = dtReal) {
    const S = this.scene;
    if (!S || this.loadingScene) { Input.end(); return; }
    this.frameCount++;
    const dt = dtReal * S.timeScale; S.dt = dt; S.udt = dtReal; S.realDt = S.timeScale ? elapsed : 0; S.time += dt;
    const click = (Input.mouseDown.has(0) && (!!document.pointerLockElement || this.isTouch || !S.gc || this.testing)) || Input.touch.tap;
    const locked = !!document.pointerLockElement || this.testing;
    S.clicked = S.interact = !!(S.gc ? (Input.touch.tap || (locked && InputMan.pressed(4))) : click);
    S.useItem = !!(S.gc && (Input.touch.useItem || InputMan.pressed(5)));
    Input.touch.useItem = false;
    S.clickHit = S.interact && S.gc ? S.raycastCenter() : null;
    S.clickedAnywhere = Input.mouseDown.has(0) || Input.touch.tap;
    this.startNew(S);
    if (S.gc && S.player) { // FixedUpdate: AI, agent movement, triggers
      this.acc += dt;
      let n = 0;
      while (this.acc >= FIXED && n++ < 6 && this.scene === S && S.timeScale !== 0) {
        this.acc -= FIXED;
        for (const b of S.behaviours) if (b.started && b.fixedUpdate && b.active) this.safe(b, 'fixedUpdate');
        for (const a of S.agents.values()) if (S.activeInHierarchy(a.o)) a.step(FIXED);
        runTriggers(S);
      }
      if (n >= 6) this.acc = 0;
    }
    for (const b of S.behaviours) { if (this.scene !== S || this.loadingScene) break; if (b.started && b.active) this.safe(b, 'update', dt); }
    if (this.scene === S && !this.loadingScene) {
      for (const c of [...S.coroutines]) if (S.coroutines.includes(c) && c.gen.next().done) S.coroutines = S.coroutines.filter(x => x !== c);
      for (const a of S.animators.values()) if (S.activeInHierarchy(a.o)) a.update(dt, dtReal);
      for (const b of S.behaviours) if (b.started && b.active) this.safe(b, 'lateUpdate', dt);
      if (S.sky) { S.sky.position.copy(S.camera.position); S.skySpeed = Math.min(180, (S.skySpeed || 0) + 47 * dt); if (S.gc) S.sky.rotation.y += S.skySpeed * D2R * dt; }
      S.listener.copy(S.camera.position);
      for (const a of S.audioSources.values()) if (a.spatial > 0) a.updateGain();
      if (canvas.style.visibility !== 'hidden' && !this.noRender) renderer.render(S.three, S.camera);
    }
    Input.end();
  },
  frame(now) {
    const elapsed = Math.max(0, Math.min(1, (now - this.last) / 1000)), dtReal = Math.min(0.1, elapsed); this.last = now;
    if (!this.testing) this.step(dtReal, elapsed);
    requestAnimationFrame(t => this.frame(t));
  },
};
window.__game = game; window.__input = Input; window.__nav = NAV; window.__render = () => renderer.render(game.scene.three, game.scene.camera);

function invokeCalls(S, calls, node) {
  for (const call of calls) {
    const target = call.m_Target && call.m_Target.ref;
    const method = call.m_MethodName; const args = call.m_Arguments || {};
    const go = S.byId.get(target);
    const tb = S.behaviourByPid.get(target);
    if (method === 'set_text') { S.ui.setText(target, args.m_StringArgument); continue; }
    if (call.m_Mode === 3 && tb && tb[method]) { tb[method](args.m_IntArgument); continue; }
    if (go && method === 'SetActive') { S.setActive(go, !!args.m_BoolArgument); game.startNew(S); continue; }
    const src = S.audioSources.get(target);
    if (src && method === 'Play') { src.Play(); continue; }
    const b = S.behaviourByPid.get(target);
    if (b && typeof b[method] === 'function') { b[method](args.m_BoolArgument, args.m_StringArgument); continue; }
    if (method === 'ExitGame') { game.quit(); continue; }
    console.warn('unhandled UI call', method, target);
  }
}

// ---------------------------------------------------------------- pointer / touch input
window.addEventListener('mousedown', e => Input.held.add(e.button), true); window.addEventListener('mouseup', e => Input.held.delete(e.button), true); window.addEventListener('blur', () => Input.held.clear());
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
        if (b === 'item') { T.useItem = true; }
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
    ANIMS = await loadJSON('data/anims.json');
    NAV.build(await loadJSON('data/nav.json'));
    bar.style.width = '40%';
    let i = 0;
    for (const n of ['Warning', 'MainMenu', 'School']) { levelCache.set(n, await loadJSON('data/' + n + '.json')); bar.style.width = (40 + (++i) * 20) + '%'; }
    await game.loadScene('Warning');
    document.getElementById('boot').classList.add('hidden');
    requestAnimationFrame(t => { game.last = t; game.frame(t); });
  } catch (e) {
    console.error(e.stack || e);
    document.querySelector('#boot div').textContent = 'Failed to load: ' + e.message;
  }
})();
