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
  const point = false;
  t.magFilter = point ? THREE.NearestFilter : THREE.LinearFilter;
  t.minFilter = point ? THREE.NearestMipmapLinearFilter : THREE.LinearMipmapLinearFilter;
  t.wrapS = t.wrapT = (info && info.wrap === 1) ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  t.anisotropy = 16;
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
const sharp = () => Math.min(window.devicePixelRatio || 1, Math.max(1, Math.sqrt(2.6e6 / (window.innerWidth * window.innerHeight))));
renderer.setPixelRatio(sharp());
function resize() { renderer.setPixelRatio(sharp()); renderer.setSize(window.innerWidth, window.innerHeight, false); if (game.scene && game.scene.camera) { game.scene.camera.aspect = window.innerWidth / window.innerHeight; game.scene.camera.updateProjectionMatrix(); } }
window.addEventListener('resize', resize);

const REAL = (() => {
  const US = 3.3, TIERS = [null,
    { ao: 5, ssr: 0, vol: 0, sm: 1024, pcf: 4, taa: 0, cloud: 0, bloom: 4 },
    { ao: 7, ssr: 10, vol: 6, sm: 1024, pcf: 6, taa: 1, cloud: 1, bloom: 5 },
    { ao: 10, ssr: 20, vol: 10, sm: 2048, pcf: 9, taa: 1, cloud: 1, bloom: 6 }];
  let tier = matchMedia('(pointer: coarse)').matches ? 2 : 3, frameNo = 0, histOK = false, R = null, scene = null, dead = false;
  let last = 0, acc = 0, cnt = 0, warm = 0;
  var LIB = `
in vec2 uv;uniform vec3 eye,r0,rx,ry,sun,sunC,ambC;uniform vec2 px,lin;uniform mat4 vp,pvp,S0,S1;uniform float time,frame,skyMode,fogD;
vec3 ray(vec2 u){return r0+rx*u.x+ry*u.y;}
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float hash3(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float ign(vec2 p){return fract(52.9829189*fract(dot(p+5.588238*mod(frame,32.),vec2(.06711056,.00583715))));}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*vn(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return s;}
float lum(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
vec3 skyBase(vec3 d){float y=max(d.y,0.),m=max(dot(d,sun),0.);
 if(skyMode>2.5){vec3 c=mix(vec3(.030,.040,.075),vec3(.004,.008,.022),pow(y,.45));return c+vec3(.25,.32,.5)*(pow(m,900.)*2.+pow(m,12.)*.04);}
 if(skyMode>1.5){return mix(vec3(.50,.55,.62),vec3(.20,.25,.33),pow(y,.6))+vec3(.12)*pow(m,6.);}
 float h=clamp(sun.y*1.7,0.,1.),lo=1.-h;
 vec3 zen=mix(vec3(.20,.17,.36),vec3(.07,.21,.60),h),hor=mix(vec3(1.05,.58,.33),vec3(.56,.72,.92),h);
 float t=pow(1.-y,mix(1.55,4.5,h));vec3 c=mix(zen,mix(hor,vec3(.86,.52,.42),lo*(1.-smoothstep(-.4,.9,dot(normalize(d.xz+1e-4),normalize(sun.xz+1e-4))))*.75),t);
 c+=vec3(1.,.62,.32)*(pow(m,6.)*.28*lo+pow(m,48.)*.5)+vec3(1.,.86,.62)*pow(m,380.)*2.2;return c;}
vec3 skyFull(vec3 d){vec3 c=skyBase(d);float m=max(dot(d,sun),0.);
 if(skyMode>2.5){vec3 s=floor(d*210.);float st=hash3(s);c+=vec3(.8,.9,1.)*step(.9975,st)*(st-.9975)*260.*smoothstep(.02,.3,d.y);c+=vec3(1.,1.05,1.2)*smoothstep(.9996,.99975,m)*1.6;}
 else if(skyMode<1.5)c+=vec3(1.,.84,.6)*smoothstep(.99985,.99993,m)*28.;
#if CLOUDS
 if(d.y>.015){vec2 q=d.xz/(d.y+.09)*1.05+time*.0035;float w=fbm(q*1.3+7.),n=fbm(q*1.7+w*.9),cov=skyMode>1.5&&skyMode<2.5?.22:.47;
  float a=smoothstep(cov,cov+.32,n);if(a>.001){float n2=fbm(q*1.7+w*.9+sun.xz*.16);float li=clamp(.55+(n-n2)*3.2,0.,1.);
   vec3 lit=skyMode>2.5?vec3(.05,.06,.09):skyMode>1.5?vec3(.62,.66,.72):mix(vec3(1.35,.80,.50),vec3(1.25,1.2,1.12),clamp(sun.y*1.7,0.,1.));
   vec3 dk=skyMode>2.5?vec3(.012,.016,.03):skyMode>1.5?vec3(.20,.23,.29):mix(vec3(.36,.30,.40),vec3(.52,.58,.70),clamp(sun.y*1.7,0.,1.));
   vec3 cc=mix(dk,lit,li)+lit*pow(m,24.)*(1.-a)*1.4;c=mix(c,cc,a*smoothstep(.015,.16,d.y)*.94);}}
#endif
 return c;}
`;
  var SHL = `
uniform sampler2DShadow sh0,sh1;uniform vec2 shT;
float shOne(vec3 p,float r,float a){vec3 q=(S0*vec4(p,1.)).xyz*.5+.5;bool nr=all(greaterThan(q,vec3(.02)))&&all(lessThan(q,vec3(.98)));if(!nr){q=(S1*vec4(p,1.)).xyz*.5+.5;if(any(lessThan(q,vec3(.01)))||any(greaterThan(q,vec3(.99))))return 1.;r*=.35;}
 float s=0.;for(int i=0;i<PCF_N;i++){float f=(float(i)+.5)/float(PCF_N),t=float(i)*2.39996+a*6.2832;vec2 o=vec2(cos(t),sin(t))*sqrt(f)*r*shT.x;vec3 k=vec3(q.xy+o,q.z);s+=nr?texture(sh0,k):texture(sh1,k);}return s/float(PCF_N);}
float shFast(vec3 p){vec3 q=(S0*vec4(p,1.)).xyz*.5+.5;if(all(greaterThan(q,vec3(.02)))&&all(lessThan(q,vec3(.98))))return texture(sh0,q);q=(S1*vec4(p,1.)).xyz*.5+.5;if(any(lessThan(q,vec3(.01)))||any(greaterThan(q,vec3(.99))))return 1.;return texture(sh1,q);}
`;
  var GEO = LIB + `uniform sampler2D dep;uniform float kk;out vec4 o;
float L(vec2 u){return lin.x/(texture(dep,u).x*2.-1.-lin.y);}
void main(){vec2 uv=min((floor(gl_FragCoord.xy)*kk+.5)*px,1.-px*.5);float w=L(uv);vec2 e=px;vec3 p=ray(uv)*w;float a=L(uv+vec2(e.x,0)),b=L(uv-vec2(e.x,0)),c=L(uv+vec2(0,e.y)),d=L(uv-vec2(0,e.y));
vec3 dx=abs(a-w)<abs(b-w)?ray(uv+vec2(e.x,0))*a-p:p-ray(uv-vec2(e.x,0))*b,dy=abs(c-w)<abs(d-w)?ray(uv+vec2(0,e.y))*c-p:p-ray(uv-vec2(0,e.y))*d;
vec3 n=normalize(cross(dx,dy));if(dot(n,p)>0.)n=-n;o=vec4(n,texture(dep,uv).x>.99999?6e4:min(w,5e4));}`;
  var AO = LIB + `uniform sampler2D geo,col;out vec4 o;
void main(){vec4 G=texture(geo,uv);if(G.w>5e4){o=vec4(0,0,0,1);return;}vec3 n=G.xyz,P=ray(uv)*G.w;float R=clamp(G.w*.16,.5,2.6),rp=R/(G.w*length(ry))*1.;rp=min(rp,.35);
float a=ign(gl_FragCoord.xy)*6.2832,j=ign(gl_FragCoord.yx+17.);float occ=0.;vec3 gi=vec3(0);
for(int i=0;i<AO_N;i++){float f=(float(i)+j)/float(AO_N),t=a+float(i)*2.39996;vec2 u=uv+vec2(cos(t)*px.x/px.y,sin(t))*rp*(f*f*.95+.05);if(any(lessThan(u,vec2(0)))||any(greaterThan(u,vec2(1))))continue;u=(floor(u/px)+.5)*px;
vec4 s=textureLod(geo,u,0.);if(s.w>5e4)continue;vec3 v=ray(u)*s.w-P;float d=length(v)+1e-4,c=dot(v,n)/d;occ+=max(c-.12-.004*G.w/d,0.)*clamp(1.-d*d/(R*R),0.,1.);
vec3 k=textureLod(col,u,0.).rgb;k*=k;gi+=k*max(c,0.)*max(-dot(s.xyz,v)/d,0.)/(1.+d*d*.35);}
o=vec4(gi*3.2/float(AO_N),pow(clamp(1.-occ*2.9/float(AO_N),0.,1.),1.35));}`;
  var AOB = LIB + `uniform sampler2D geo,src;out vec4 o;void main(){vec4 G=texture(geo,uv),s=vec4(0);float w=0.;for(int x=-2;x<=1;x++)for(int y=-2;y<=1;y++){vec2 u=uv+(vec2(x,y)+.5)*px;vec4 q=texture(geo,u);float k=exp(-abs(q.w-G.w)/(.04*G.w+.02)*3.)*pow(max(dot(q.xyz,G.xyz),0.),6.)+1e-4;s+=texture(src,u)*k;w+=k;}o=s/w;}`;
  var VOL = LIB + SHL + `uniform sampler2D geo;uniform float volK;out vec4 o;
void main(){
#if VOL_N
float w=min(texture(geo,uv).w,110.);vec3 r=ray(uv);float len=length(r)*w;vec3 d=normalize(r);float j=ign(gl_FragCoord.xy),s=0.;for(int i=0;i<VOL_N;i++){float f=(float(i)+j)/float(VOL_N);f*=f;s+=shFast(eye+d*len*f)*2.*sqrt(f+.0001);}
s/=float(VOL_N);float m=max(dot(d,sun),0.),ph=.10+.55*pow(m,5.)+.9*pow(m,40.);o=vec4(sunC*s*ph*volK*(1.-exp(-len*.013)),1.);
#else
o=vec4(0,0,0,1);
#endif
}`;
  var LIT = LIB + SHL + `uniform sampler2D col,dep,geo,ao,vol,hist;uniform sampler2DShadow roof;uniform mat4 S2;uniform float lamps;
float openSky(vec3 p,float a){vec3 q=(S2*vec4(p,1.)).xyz*.5+.5;if(any(lessThan(q.xy,vec2(.01)))||any(greaterThan(q.xy,vec2(.99))))return 1.;float s=0.;for(int i=0;i<10;i++){float t=float(i)*2.39996+a*6.2832;s+=texture(roof,vec3(q.xy+vec2(cos(t),sin(t))*sqrt((float(i)+.5)/10.)*.011,q.z-.0004));}return s*.1;}
const float GR=6.0606;const float LH=2.98;
float lampOn(vec2 c){float h=hash(c+3.7);return h<.62?mix(.75,1.1,hash(c+9.1)):0.;}
vec3 lamp(vec3 p,vec3 n){vec3 s=vec3(0);vec2 g=(p.xz-1.515)/GR,b=floor(g);for(int x=0;x<=1;x++)for(int y=0;y<=1;y++){vec2 c=b+vec2(x,y);float o=lampOn(c);if(o<=0.)continue;vec3 l=vec3(c.x*GR+1.515,LH,c.y*GR+1.515)-p;float d2=dot(l,l),d=sqrt(d2);float f=max(1.-d2/42.,0.);s+=o*f*f*(max(dot(n,l)/d,0.)*.85+.15)/(1.+d2*.16);}return s*vec3(1.,.95,.84);}
uniform float wet,hok,sunOn;out vec4 o;
float opnW(vec3 p){vec3 q=(S2*vec4(p+vec3(0,.1,0),1.)).xyz*.5+.5;if(any(lessThan(q.xy,vec2(.01)))||any(greaterThan(q.xy,vec2(.99))))return 1.;return texture(roof,vec3(q.xy,q.z-.0004));}
vec3 C(vec2 u){vec3 c=texture(col,u).rgb;return pow(c,vec3(2.2));}
float lw(vec2 u){return lin.x/(textureLod(dep,u,0.).x*2.-1.-lin.y);}
void main(){float z=texture(dep,uv).x;vec3 r=ray(uv),V=normalize(r);
if(z>.99999){vec3 s=skyMode>.5?skyFull(V):C(uv);if(skyMode>.5)s=mix(s,skyBase(normalize(vec3(V.x,.02,V.z))),smoothstep(.03,-.03,V.y));o=vec4(s+texture(vol,uv).rgb*.6,6e4);return;}
float w=lin.x/(z*2.-1.-lin.y);vec3 P=r*w,W=eye+P,c=C(uv);
float a=lw(uv+vec2(px.x,0)),b=lw(uv-vec2(px.x,0)),e=lw(uv+vec2(0,px.y)),d=lw(uv-vec2(0,px.y));
vec3 dx=abs(a-w)<abs(b-w)?ray(uv+vec2(px.x,0))*a-P:P-ray(uv-vec2(px.x,0))*b,dy=abs(e-w)<abs(d-w)?ray(uv+vec2(0,px.y))*e-P:P-ray(uv-vec2(0,px.y))*d;
vec3 N=normalize(cross(dx,dy));if(dot(N,P)>0.)N=-N;float dist=length(P);
vec3 A=abs(N);vec2 q=A.y>.6?W.xz:A.x>A.z?W.zy:W.xy;float nr=exp(-dist*.16);
float gr=nr>.004?(vn(q*38.)*.6+vn(q*121.)*.4-.5)*nr:0.;float gn=step(.5,skyMode)*smoothstep(.22,.42,(c.g-c.b)/(max(c.r,c.g)+.004))*smoothstep(.86,1.02,c.g/(c.r+.002))*smoothstep(.8,.95,N.y)*exp(-dist*.045);
if(gn>.01){vec2 gq=q+vec2(vn(q*3.),vn(q*3.+9.))*.35;float b1=vn(gq*vec2(95.,31.)),b2=vn(gq*vec2(37.,88.)+5.),cl=fbm(q*2.3),bl=max(b1,b2);c*=mix(1.,(.42+1.15*bl*bl+.30*b1*b2)*mix(.72,1.28,cl),gn);c=mix(c,c*mix(vec3(1.18,1.04,.62),vec3(.88,1.02,.82),vn(q*1.1+20.)),gn*.6);}
c*=1.+gr*.30;
float l0=lum(c),lx=lum(C(uv+vec2(px.x,0)))-lum(C(uv-vec2(px.x,0))),ly=lum(C(uv+vec2(0,px.y)))-lum(C(uv-vec2(0,px.y)));
float flatK=step(abs(a+b-2.*w),.02*w)*step(abs(e+d-2.*w),.02*w)*exp(-dist*.05);
vec3 bump=N-flatK*clamp(1.1/(l0+.08),0.,5.)*.20*(normalize(dx)*clamp(lx,-.12,.12)+normalize(dy)*clamp(ly,-.12,.12));
if(nr>.004)bump+=nr*.10*(vec3(vn(q*90.),vn(q*90.+40.),vn(q*90.+80.))-.5);bump=normalize(bump);
vec4 G=texture(ao,uv);float occ=G.a,j=ign(gl_FragCoord.xy);
float up=smoothstep(.90,.985,N.y),green=smoothstep(.22,.42,(c.g-c.b)/(max(c.r,c.g)+.004))*smoothstep(.80,1.,c.g/(c.r+.002)),wt=clamp(wet,0.,2.)*opnW(W)*up*(1.-green*.9)*exp(-dist*.006),pud=skyMode>.5&&wt>.002?smoothstep(.46,.66,fbm(W.xz*.42+3.)):0.;
float pool=clamp(wt*pud,0.,1.),damp=clamp(wt*.45,0.,.6);
if(skyMode<.5){pool=0.;damp=0.;}
vec3 alb=c*mix(1.,.52,clamp(pool+damp*.5,0.,1.));
float opn=skyMode>.5?openSky(W+N*.12,ign(gl_FragCoord.yx+5.)):0.;vec3 inC=vec3(.115,.108,.098);vec3 lp=lamps>.5?lamp(W,bump)*(1.-opn)*1.5:vec3(0);
vec3 light=ambC*occ;float vis=0.,ndl=0.;
if(sunOn>.5){float gl=max(dot(N,sun),0.);ndl=max(dot(bump,sun),0.)*smoothstep(0.,.08,gl);if(ndl>0.)vis=shOne(W+N*(.03+.0016*w)+sun*.02,2.6+w*.02,j);
 light=mix(inC,ambC*(.72+.28*N.y),opn)*occ+lp*mix(1.,occ,.6)+sunC*ndl*vis;}
if(lamps>.5&&N.y<-.9&&W.y>2.9&&W.y<3.15&&opn<.6){vec2 c=floor((W.xz-1.515)/GR+.5),f=abs(W.xz-1.515-c*GR);float o=lampOn(c),m=smoothstep(.62,.60,f.x)*smoothstep(.32,.30,f.y),fr=m-smoothstep(.58,.56,f.x)*smoothstep(.28,.26,f.y);alb=mix(alb,vec3(.5),m);if(o>0.)light+=vec3(1.,.96,.86)*(m-fr)*9.*o;}
vec3 res=alb*light+(alb*.75+.05*l0)*G.rgb*mix(.45,1.5,sunOn);
vec3 Hn=normalize(mix(bump,N,pool));float ndv=max(dot(N,-V),.02),F=.03+.97*pow(1.-ndv,5.);
if(sunOn>.5){vec3 H=normalize(sun-V);float rough=mix(.52,.09,max(pool,damp)),al=rough*rough,nh=max(dot(Hn,H),0.),dn=nh*nh*(al*al-1.)+1.;float sp=al*al/(3.1416*dn*dn);res+=sunC*vis*ndl*min(sp,40.)*(.03+.97*pow(1.-max(dot(H,-V),0.),5.))*.32;}
float gls=skyMode<.5?up*wet*.55:max(pool,damp*.55);
float glass=skyMode>5.5?(1.-smoothstep(.0,.25,A.y))*smoothstep(.045,.008,l0)*smoothstep(3.,9.,dist)*smoothstep(.12,.4,ndv)*.5:0.;gls=max(gls,glass);float shine=(1.-opn)*up*.30*smoothstep(.30,.12,(max(c.r,max(c.g,c.b))-min(c.r,min(c.g,c.b)))/(max(c.r,max(c.g,c.b))+.01));gls=max(gls,shine);
gls*=smoothstep(.02,.10,F+gls*.08);
if(gls>.01){vec3 rn=normalize(mix(N+(vec3(hash(gl_FragCoord.xy+frame),0.,hash(gl_FragCoord.yx+frame+9.))-.5)*.05*(1.-pool),N,glass>0.?1.:0.));vec3 Rv=reflect(V,rn);vec3 rc=skyMode>.5?skyBase(vec3(Rv.x,abs(Rv.y),Rv.z)):vec3(0);float rk=skyMode>.5?occ*opn:0.;
#if SSR_N
 float t=.12+w*.012,pt=0.;for(int i=0;i<SSR_N;i++){float tt=t*(1.+j*.35);vec3 X=W+N*.02+Rv*tt;vec4 k=vp*vec4(X,1.);if(k.w<.1)break;vec2 u=k.xy/k.w*.5+.5;if(any(lessThan(u,vec2(0)))||any(greaterThan(u,vec2(1))))break;float sw=textureLod(geo,u,0.).w,df=k.w-sw;
  if(df>0.&&df<.25+t*.45){float lo=pt,hi=tt;for(int b=0;b<4;b++){float m=(lo+hi)*.5;vec4 q2=vp*vec4(W+N*.02+Rv*m,1.);vec2 u2=q2.xy/q2.w*.5+.5;if(q2.w>textureLod(geo,u2,0.).w){hi=m;u=u2;}else lo=m;}
   vec4 h=pvp*vec4(W+Rv*hi,1.);vec2 hu=h.xy/h.w*.5+.5;vec2 ed=smoothstep(vec2(0),vec2(.08),u)*smoothstep(vec2(0),vec2(.08),1.-u);float k2=ed.x*ed.y;vec3 hc=hok>.5&&all(greaterThan(hu,vec2(0)))&&all(lessThan(hu,vec2(1)))?textureLod(hist,hu,0.).rgb:C(u)*(ambC+sunC*.4);rc=mix(rc,min(hc,vec3(6.)),k2);rk=max(rk,k2);break;}
  pt=tt;t*=SSR_N>24?1.24:SSR_N>12?1.38:1.8;}
#endif
 float K=clamp(mix(F*1.5+.05,F+.10,pool)*gls*rk*1.6,0.,.92);if(glass>0.)K=clamp((F+.16)*glass*1.4,0.,.42);res=mix(res,rc,K);}
if(skyMode>.5){float hf=exp(-max(W.y-eye.y,-30.)*.012),fg=1.-exp(-dist*fogD*hf);vec3 fc=skyBase(normalize(vec3(V.x,.04+max(V.y,0.)*.5,V.z)));res=mix(res,min(fc,vec3(1.4)),clamp(fg,0.,.94));}
res+=texture(vol,uv).rgb;o=vec4(max(res,0.),w);}`;
  var TAA = LIB + `uniform sampler2D cur,hist,dep;uniform float hok;out vec4 o;
void main(){vec4 c=texture(cur,uv);if(hok<.5){o=c;return;}vec3 m=vec3(0),s=vec3(0);float best=c.a;for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++){vec4 k=texture(cur,uv+vec2(x,y)*px);vec3 q=k.rgb/(1.+lum(k.rgb));m+=q;s+=q*q;best=min(best,k.a);}
m/=9.;s=sqrt(max(s/9.-m*m,0.));vec3 W=best>5e4?eye+ray(uv)*4e4:eye+ray(uv)*best;vec4 h=pvp*vec4(W,1.);vec2 u=h.xy/h.w*.5+.5;
if(h.w<=0.||any(lessThan(u,vec2(0)))||any(greaterThan(u,vec2(1)))){o=c;return;}
vec4 H=texture(hist,u);vec3 p=H.rgb/(1.+lum(H.rgb));p=clamp(p,m-s*1.35,m+s*1.35);vec3 q=c.rgb/(1.+lum(c.rgb));float v=length((u-uv)/px);q=mix(p,q,mix(.09,.22,clamp(v*.05,0.,1.)));o=vec4(q/max(1.-lum(q),.02),c.a);}`;
  var DOWN = LIB + `uniform sampler2D src;uniform float first;out vec4 o;void main(){vec3 s=vec3(0);float w=0.;for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++){vec3 c=min(texture(src,uv+vec2(x,y)*px).rgb,vec3(30.));float k=(2.-abs(float(x)))*(2.-abs(float(y)));if(first>.5)k/=1.+lum(c);s+=c*k;w+=k;}o=vec4(s/w,1.);}`;
  var UPS = LIB + `uniform sampler2D src,low;out vec4 o;void main(){vec3 s=vec3(0);for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)s+=texture(low,uv+vec2(x,y)*px).rgb*(2.-abs(float(x)))*(2.-abs(float(y)));o=vec4(mix(texture(src,uv).rgb,s/16.,.62),1.);}`;
  var EXPO = LIB + `uniform sampler2D src,old;uniform float hok;out vec4 o;void main(){float s=0.;for(int x=0;x<5;x++)for(int y=0;y<5;y++)s+=log(lum(texture(src,(vec2(x,y)+.5)/5.).rgb)+.015);float v=exp(s/25.),p=texture(old,vec2(.5)).x;o=vec4(hok>.5&&p>0.?mix(p,v,.035):v);}`;
  var TONE = LIB + `uniform sampler2D src,bloom,ex;uniform float expo,sat;out vec4 o;
vec3 aces(vec3 v){v=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777)*v;v=(v*(v+.0245786)-.000090537)/(v*(.983729*v+.4329510)+.238081);return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*v,0.,1.);}
void main(){vec3 c=texture(src,uv).rgb;vec3 bl=(texture(src,uv+vec2(px.x,0)).rgb+texture(src,uv-vec2(px.x,0)).rgb+texture(src,uv+vec2(0,px.y)).rgb+texture(src,uv-vec2(0,px.y)).rgb)*.25;c=max(c+clamp((c-bl)*.62,-.15,.15),0.);
c=mix(c,texture(bloom,uv).rgb,.055);float e=clamp(pow(.20/max(texture(ex,vec2(.5)).x,.01),.45),.72,1.75);c=aces(c*e*expo*1.45);float l=lum(c);c=mix(vec3(l),c,sat);c=pow(c,vec3(1./2.2));o=vec4(c+(hash(gl_FragCoord.xy+frame)-.5)/255.,1.);}`;
  var LENS = LIB + `uniform sampler2D src;uniform float grain;out vec4 o;
vec3 T(vec2 u){return texture(src,u).rgb;}
void main(){vec2 k=uv-.5;float rr=dot(k,k);vec3 c=T(uv),a=T(uv+vec2(px.x,0)),b=T(uv-vec2(px.x,0)),d=T(uv+vec2(0,px.y)),e=T(uv-vec2(0,px.y));float l=lum(c),la=lum(a),lb=lum(b),ld=lum(d),le=lum(e),mx=max(l,max(max(la,lb),max(ld,le))),mn=min(l,min(min(la,lb),min(ld,le)));
if(mx-mn>max(.045,mx*.13)){vec2 dir=vec2(-(ld-le),la-lb);dir=normalize(dir+1e-5)*px;c=mix(c,(T(uv+dir*.5)+T(uv-dir*.5)+c)/3.,.75);}
vec2 ca=k*rr*.0075;c.r=mix(c.r,texture(src,uv+ca).r,step(.02,rr));c.b=mix(c.b,texture(src,uv-ca).b,step(.02,rr));
c*=1.-rr*.52;c+=(hash(gl_FragCoord.xy+frame*7.13)-.5)*.055*grain*(1.-lum(c)*.6);o=vec4(clamp(c,0.,1.),1.);}`;
  const defs = () => { const t = TIERS[tier]; return `#define AO_N ${t.ao}\n#define SSR_N ${t.ssr}\n#define VOL_N ${t.vol}\n#define PCF_N ${t.pcf}\n#define CLOUDS ${t.cloud}\n`; };
  const fsGeo = new THREE.BufferGeometry(); fsGeo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const fsMesh = new THREE.Mesh(fsGeo); fsMesh.frustumCulled = false;
  const fsScene = new THREE.Scene(); fsScene.add(fsMesh); fsScene.matrixWorldAutoUpdate = false;
  const fsCam = new THREE.Camera(), progs = {};
  const HEAD = 'precision highp float;precision highp int;precision highp sampler2D;precision highp sampler2DShadow;\n';
  function pass(name, src, target, uni) {
    const k = name + tier; let m = progs[k];
    if (!m) {
      const u = {}; const body = defs() + src;
      for (const n of ['eye','r0','rx','ry','sun','sunC','ambC','px','lin','vp','pvp','S0','S1','S2','time','frame','skyMode','fogD','sh0','sh1','shT','roof','lamps','dep','geo','col','ao','vol','hist','src','cur','low','old','first','volK','hok','sunOn','wet','bloom','ex','expo','sat','grain','kk']) if (new RegExp('\\b' + n + '\\b').test(body)) u[n] = { value: null };
      m = progs[k] = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, blending: THREE.NoBlending, uniforms: u, vertexShader: HEAD + 'in vec3 position;out vec2 uv;void main(){uv=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: HEAD + body });
    }
    for (const n in m.uniforms) if (uni[n] !== undefined) m.uniforms[n].value = uni[n];
    fsMesh.material = m; renderer.setRenderTarget(target); renderer.render(fsScene, fsCam);
  }
  function rt(w, h, type, near) { return new THREE.WebGLRenderTarget(w, h, { type, minFilter: near ? THREE.NearestFilter : THREE.LinearFilter, magFilter: near ? THREE.NearestFilter : THREE.LinearFilter, depthBuffer: false, generateMipmaps: false }); }
  function shadowRT(n) {
    const t = new THREE.WebGLRenderTarget(n, n, { format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    const d = new THREE.DepthTexture(n, n, THREE.UnsignedIntType); d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter; t.depthTexture = d;
    return { t, d, n, M: new THREE.Matrix4(), when: -999 };
  }
  function targets(w, h) {
    if (R && R.w === w && R.h === h && R.tier === tier) return;
    if (R) R.all.forEach(x => { if (x.depthTexture) x.depthTexture.dispose(); x.dispose(); });
    const c = TIERS[tier], H = THREE.HalfFloatType, k = Math.max(2, Math.ceil(w / 1000)), hw = Math.ceil(w / k), hh = Math.ceil(h / k);
    const col = new THREE.WebGLRenderTarget(w, h, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    col.depthTexture = new THREE.DepthTexture(w, h, THREE.FloatType); col.depthTexture.minFilter = col.depthTexture.magFilter = THREE.NearestFilter;
    R = { w, h, tier, k, hw, hh, col, geo: rt(hw, hh, THREE.FloatType, true), ao: rt(hw, hh, H), ao2: rt(hw, hh, H), vol: rt(hw, hh, H), hdr: rt(w, h, H), hist: [rt(w, h, H), rt(w, h, H)], ldr: rt(w, h, THREE.UnsignedByteType), bloom: [], up: [], exp: [rt(1, 1, H), rt(1, 1, H)], sh: [shadowRT(c.sm), shadowRT(c.sm)], roof: shadowRT(2048) };
    for (let i = 0, a = Math.ceil(w / 2), b = Math.ceil(h / 2); i < c.bloom && a > 6 && b > 6; i++) { R.bloom.push(rt(a, b, H)); R.up.push(rt(a, b, H)); a = Math.ceil(a / 2); b = Math.ceil(b / 2); }
    R.all = [R.col, R.geo, R.ao, R.ao2, R.vol, R.hdr, ...R.hist, R.ldr, ...R.bloom, ...R.up, ...R.exp, R.sh[0].t, R.sh[1].t, R.roof.t]; histOK = false;
  }
  const NOISE = 'float rh(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}float rn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(rh(i),rh(i+vec2(1,0)),f.x),mix(rh(i+vec2(0,1)),rh(i+vec2(1,1)),f.x),f.y);}float rf(vec2 p){return rn(p)*.5+rn(p*2.03+7.)*.25+rn(p*4.1+3.)*.15+rn(p*8.3)*.1;}\n';
  function natural(mat, kind) {
    if (mat.userData.real) return; mat.userData.real = true;
    const lim = kind === 'plain' ? '.55' : '.52';
    const tree = `{vec2 tu=vMapUv;vec2 wob=vec2(rf(tu*34.),rf(tu*34.+50.))-.47;vec4 d=texture2D(map,tu+wob*.085);float crown=smoothstep(.34,.40,tu.y+wob.y*.06);
      if(crown>.5){float hole=rf(tu*58.+4.);float a=d.a*step(.20,hole+d.a*.05);float sh=dot(d.rgb,vec3(.2,.7,.1));float lf=rf(tu*95.),cl=rf(tu*15.+9.);vec3 g=mix(vec3(.13,.19,.07),vec3(.40,.47,.17),clamp(sh*1.5+(lf-.5)*.9+(cl-.5)*.5,0.,1.));diffuseColor=vec4(g*(.62+lf*.75),a);}
      else{float bk=rf(vec2(tu.x*130.,tu.y*17.)),b2=rf(tu*60.);diffuseColor=vec4(mix(vec3(.19,.145,.105),vec3(.46,.38,.29),bk*.8+b2*.2)*(.72+.45*dot(d.rgb,vec3(.6,.35,.05))),d.a);}}`;
    const grade = `{vec3 k=diffuseColor.rgb;float mx=max(k.r,max(k.g,k.b)),mn=min(k.r,min(k.g,k.b)),st=(mx-mn)/(mx+.001);k=mx-(mx-k)*min(1.,${lim}/max(st,.001));float gr=smoothstep(.0,.25,(k.g-max(k.r,k.b))/(mx+.001));k=mix(k,vec3(k.g*.86,k.g*.95,k.g*.50),gr*.85);diffuseColor.rgb=k*.80;}`;
    mat.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('void main() {', NOISE + 'void main() {').replace('#include <map_fragment>', '#include <map_fragment>\n' + (kind === 'tree' ? tree : grade)); };
    mat.customProgramCacheKey = () => 'real' + kind; mat.needsUpdate = true;
  }
  function adopt(S) {
    scene = S; histOK = false; R && (R.sh[0].when = R.sh[1].when = R.roof.when = -999);
    S.three.traverse(o => { if (o.isAmbientLight) { o.color.set(0xffffff); o.intensity = Math.PI; } else if (o.isDirectionalLight) { S.realSun = o.position.clone(); o.intensity = 0; } });
    const sprites = new Set(); S.renderObjs.forEach(r => { if (r.sprite) { sprites.add(r.sprite); if (/^Tree/.test(r.o.n)) { r.sprite.material.alphaTest = 0.4; natural(r.sprite.material, 'tree'); } } });
    S.three.traverse(o => { if (o.isMesh && !sprites.has(o) && (!S.sky || o.parent !== S.sky) && o.material.isMeshLambertMaterial) natural(o.material, 'plain'); });
  }
  const shCam = new THREE.Camera(); shCam.matrixAutoUpdate = false; shCam.matrixWorldAutoUpdate = false;
  const toM = new THREE.Matrix4().makeScale(1 / US, 1 / US, 1 / US), sides = new Map();
  function depthPass(S, s, roofOnly) {
    const sky = S.sky && S.sky.visible, bg = S.three.background; if (S.sky) S.sky.visible = false; S.three.background = null;
    const hid = []; if (roofOnly) S.renderObjs.forEach(r => { if (r.group.visible) { r.group.visible = false; hid.push(r.group); } });
    S.three.traverse(o => { if (o.isMesh && !sides.has(o.material)) { sides.set(o.material, o.material.side); o.material.side = THREE.DoubleSide; } });
    shCam.projectionMatrix.copy(s.M).multiply(toM); shCam.projectionMatrixInverse.copy(shCam.projectionMatrix).invert();
    renderer.setRenderTarget(s.t); renderer.clear(); renderer.render(S.three, shCam);
    sides.forEach((v, m) => { m.side = v; }); sides.clear(); hid.forEach(x => { x.visible = true; });
    if (S.sky) S.sky.visible = sky; S.three.background = bg; s.when = frameNo;
  }
  function lightM(M, c, sun, rad, n, D) {
    const up = Math.abs(sun.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0), X = up.cross(sun).normalize(), Y = new THREE.Vector3().crossVectors(sun, X), q = 2 * rad / n;
    const cx = Math.round(c.dot(X) / q) * q, cy = Math.round(c.dot(Y) / q) * q, cz = c.dot(sun), k = 1 / rad, z = -1 / D;
    M.set(X.x * k, X.y * k, X.z * k, -cx * k, Y.x * k, Y.y * k, Y.z * k, -cy * k, sun.x * z, sun.y * z, sun.z * z, -cz * z, 0, 0, 0, 1);
  }
  function halton(i, b) { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; }
  const V = new THREE.Matrix4(), JV = new THREE.Matrix4(), PV = new THREE.Matrix4(), IV = new THREE.Matrix4(), fromM = new THREE.Matrix4().makeScale(US, US, US);
  const vec = () => new THREE.Vector3(), eye = vec(), fwd = vec();
  function draw(S) {
    const cam = S.camera, size = renderer.getDrawingBufferSize(new THREE.Vector2()), w = size.x, h = size.y; frameNo++;
    if (S !== scene) adopt(S);
    targets(w, h); cam.updateMatrixWorld(); cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    const c = TIERS[tier], pe = cam.projectionMatrix.elements, p8 = pe[8], p9 = pe[9]; let jx = 0, jy = 0;
    const vpOf = M => { M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).multiply(fromM); const e = M.elements; for (let i = 0; i < 16; i++) e[i] /= US; };
    vpOf(V); if (c.taa) { const i = frameNo % 8 + 1; jx = (halton(i, 2) - 0.5) * 2 / w; jy = (halton(i, 3) - 0.5) * 2 / h; }
    pe[8] -= jx; pe[9] -= jy; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); vpOf(JV);
    cam.getWorldDirection(fwd); eye.setFromMatrixPosition(cam.matrixWorld).multiplyScalar(1 / US);
    const outdoor = !!S.sky, sun = S.realSun ? S.realSun.clone() : new THREE.Vector3(0.4, 0, 1); sun.y = 0; sun.normalize().multiplyScalar(Math.cos(0.23)); sun.y = Math.sin(0.23);
    renderer.autoClear = true; renderer.setRenderTarget(R.col); renderer.render(S.three, cam);
    pe[8] = p8; pe[9] = p9; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    if (outdoor) {
      if (R.roof.when < 0) { lightM(R.roof.M, new THREE.Vector3(1, 0, -50), new THREE.Vector3(0, 1, 0), 74, 2048, 60); depthPass(S, R.roof, true); }
      for (const [i, rad, push, every] of [[1, 95, 40, 12], [0, 20, 11, 2]]) if (frameNo - R.sh[i].when >= every) { lightM(R.sh[i].M, eye.clone().addScaledVector(fwd, push), sun, rad, R.sh[i].n, 260); depthPass(S, R.sh[i], false); if (histOK) break; }
    }
    renderer.autoClear = false;
    IV.copy(JV).invert(); const e = JV.elements, f3 = vec().set(e[3], e[7], e[11]);
    const ray = (x, y) => { const p = new THREE.Vector4(x, y, 0, 1).applyMatrix4(IV), v = vec().set(p.x / p.w, p.y / p.w, p.z / p.w).sub(eye); return v.multiplyScalar(1 / v.dot(f3)); };
    const r0 = ray(-1, -1), rx = ray(1, -1).sub(r0), ry = ray(-1, 1).sub(r0), za = e[2] * f3.x + e[6] * f3.y + e[10] * f3.z;
    const dep = R.col.depthTexture, H = R.hist[frameNo & 1].texture, H0 = R.hist[(frameNo + 1) & 1].texture, full = new THREE.Vector2(1 / w, 1 / h), half = new THREE.Vector2(1 / R.hw, 1 / R.hh);
    const U = { eye, r0, rx, ry, sun, lin: new THREE.Vector2(e[14] - za * e[15], za), vp: JV, pvp: histOK ? PV : V, S0: R.sh[0].M, S1: R.sh[1].M, S2: R.roof.M, sh0: R.sh[0].d, sh1: R.sh[1].d, roof: R.roof.d, shT: new THREE.Vector2(1 / R.sh[0].n, 0), sunC: outdoor ? vec().set(2.9, 1.62, 0.82) : vec(), ambC: outdoor ? vec().set(0.54, 0.50, 0.58) : vec().set(0.8, 0.78, 0.74), time: performance.now() / 1000, frame: frameNo % 1024, skyMode: outdoor ? 1 : 0, fogD: outdoor ? 0.0024 : 0, hok: histOK ? 1 : 0, sunOn: outdoor ? 1 : 0, lamps: outdoor ? 1 : 0, wet: 0.85, col: R.col.texture, dep, geo: R.geo.texture, ao: R.ao2.texture, vol: R.vol.texture, hist: H0 };
    const go = (n, s, t, x) => pass(n, s, t, Object.assign({}, U, x));
    go('geo', GEO, R.geo, { px: full, kk: R.k });
    go('ao', AO, R.ao, { px: half });
    go('aob', AOB, R.ao2, { px: half, src: R.ao.texture });
    go('vol', VOL, R.vol, { px: half, volK: 0.6 });
    go('lit', LIT, R.hdr, { px: full });
    let res = R.hdr; if (c.taa) { go('taa', TAA, R.hist[frameNo & 1], { px: full, cur: R.hdr.texture }); res = R.hist[frameNo & 1]; }
    let s = res; const n = R.bloom.length;
    for (let i = 0; i < n; i++) { go('down', DOWN, R.bloom[i], { src: s.texture, px: new THREE.Vector2(1 / s.width, 1 / s.height), first: i ? 0 : 1 }); s = R.bloom[i]; }
    let low = R.bloom[n - 1];
    for (let i = n - 2; i >= 0; i--) { go('ups', UPS, R.up[i], { src: R.bloom[i].texture, low: low.texture, px: new THREE.Vector2(1 / low.width, 1 / low.height) }); low = R.up[i]; }
    go('expo', EXPO, R.exp[frameNo & 1], { src: R.bloom[n - 1].texture, old: R.exp[(frameNo + 1) & 1].texture, px: full });
    go('tone', TONE, R.ldr, { src: res.texture, bloom: low.texture, ex: R.exp[frameNo & 1].texture, px: full, expo: 1.1, sat: 1.05 });
    go('lens', LENS, null, { src: R.ldr.texture, px: full, grain: 0.35 });
    PV.copy(V); histOK = true; renderer.autoClear = true;
    const t = performance.now(), d = t - last; last = t;
    if (d < 400 && !document.hidden && ++warm > 90) { acc += d; if (++cnt >= 120) { if (acc / cnt > 36 && tier > 1) { tier--; warm = 0; histOK = false; } acc = cnt = 0; } }
  }
  return { draw(S) { if (!dead) try { return draw(S); } catch (e) { dead = true; console.error('Realistic graphics turned off: ' + e.message); renderer.setRenderTarget(null); renderer.autoClear = true; } renderer.render(S.three, S.camera); } };
})();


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
        if (canvas.style.visibility !== 'hidden') REAL.draw(S);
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
