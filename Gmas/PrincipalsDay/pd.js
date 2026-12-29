(function () {
  var Q = new URLSearchParams(location.search);
  var OVERTIME = Q.get("overtime") === "1";
  try { if (localStorage.getItem("pd-overtime") === "1") OVERTIME = true; } catch (e) {}

  function overtime() { return window.__pdOvertime !== undefined ? window.__pdOvertime : OVERTIME; }
  window.__pdResume = function () { if (actx) actx.resume(); else audio(); };

  var F = {
    instantiate: 12856, getName: 3949, setHideFlags: 16022, destroy: 3056,
    setPixel: 48016, apply: 48022, reinit: 48024, texWidth: 47967, texHeight: 47969,
    spriteCreate: 49080, getPosition: 3442, setPosition: 5683, getForward: 3505, rotate: 49004, lookAt: 49009,
    getTransform: 3441, getGameObject: 3055, setActive: 6310, setSprite: 49050,
    deltaTime: 3858, setTimeScale: 48924, findAll: 48654, getType: 88566, ansi: 6422,
    stopMidi: 19596, assignItem: 6508, setItem: 18842,
    spawnNPC: 6127, addArrow: 6908, getEntity: 19859, getNavigator: 19856, npcTimeScale: 19864,
    setSpeed: 19767, roomAvoid: 19768, findPath: 19746, hasDestination: 19729, wander: 19755,
    setHeight: 18137, move: 18133, inSight: 19259, makeNoise: 18289, allCells: 18275, updateLight: 18262,
    safeCell: 5940, tileTransform: 5859, center: 6121
  };

  var images = ["him", "displeasure", "displeasure2", "displeasureLastChance", "welpYouDoneItNow", "goodbye", "Wall1", "Wall2", "Wall3", "MWall", "MFloor", "MCeiling", "LWall", "LFloor", "LCeiling", "FWall", "FFloor", "poster1", "poster2", "RustyKnife", "RustyKnifeSmall"];
  var sounds = ["ambience", "strike1", "strike2", "strike3", "endbell", "goodbyeChase", "caught", "stun"];
  var pixels = {}, buffers = {};

  function loadImage(n) {
    return new Promise(function (res, rej) {
      var img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = function () {
        var c = document.createElement("canvas");
        c.width = img.width; c.height = img.height;
        var g = c.getContext("2d");
        g.drawImage(img, 0, 0);
        pixels[n] = c;
        res();
      };
      img.onerror = function () { rej(new Error("missing image " + n)); };
      img.src = new URL("assets/" + n + ".png", document.baseURI).href;
    });
  }

  var actx = null;
  function audio() {
    if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
    return actx;
  }
  function loadSound(n) {
    return fetch(new URL("assets/" + n + ".wav", document.baseURI).href)
      .then(function (r) { if (!r.ok) throw new Error("missing sound " + n); return r.arrayBuffer(); })
      .then(function (b) { return new Promise(function (res, rej) { audio().decodeAudioData(b, res, rej); }); })
      .then(function (b) { buffers[n] = b; });
  }
  ["pointerdown", "keydown", "touchstart"].forEach(function (t) {
    window.addEventListener(t, function () { if (actx && actx.state === "suspended" && !S.paused) actx.resume(); }, true);
  });

  var ready = Promise.all(images.map(loadImage).concat(sounds.map(loadSound)));

  var caption = document.createElement("div");
  caption.style.cssText = "position:fixed;left:50%;bottom:13%;transform:translateX(-50%);padding:5px 14px;background:rgba(0,0,0,.72);font:22px 'Comic Sans MS','Comic Neue',cursive;color:#fff;z-index:50;pointer-events:none;display:none;white-space:nowrap";
  document.body.appendChild(caption);
  var captionUntil = 0;
  function say(text, color, ms) {
    caption.textContent = text;
    caption.style.color = color;
    caption.style.display = "block";
    captionUntil = performance.now() + ms;
  }

  var playing = [];
  function play(name, opts) {
    opts = opts || {};
    if (!buffers[name]) return null;
    var src = audio().createBufferSource(), gain = audio().createGain();
    src.buffer = buffers[name];
    src.loop = !!opts.loop;
    src.connect(gain);
    gain.connect(audio().destination);
    var v = { src: src, gain: gain, name: name, flat: !!opts.flat, done: false };
    src.onended = function () { v.done = true; };
    gain.gain.value = opts.flat ? 1 : S.volume;
    src.start();
    playing.push(v);
    return v;
  }
  function flush() {
    playing.forEach(function (v) { if (!v.flat) { try { v.src.stop(); } catch (e) {} v.done = true; } });
    playing = playing.filter(function (v) { return !v.done; });
  }
  function voiceBusy() { return playing.some(function (v) { return !v.done && !v.flat; }); }

  var S = { volume: 1, paused: false };
  var M, table, scratch = 0, slot = 0;
  function view() { return new DataView(M.HEAPU8.buffer); }
  function u32(p) { return view().getUint32(p, true); }
  function i32(p) { return view().getInt32(p, true); }
  function u8(p) { return M.HEAPU8[p]; }
  function w32(p, v) { view().setUint32(p, v >>> 0, true); }
  function w8(p, v) { M.HEAPU8[p] = v; }
  function wf(p, v) { view().setFloat32(p, v, true); }
  function rf(p) { return view().getFloat32(p, true); }
  function call(name) {
    var args = Array.prototype.slice.call(arguments, 1);
    args.push(0);
    return table.get(F[name]).apply(null, args);
  }
  function tmp() { slot = (slot + 1) % 32; return scratch + slot * 32; }
  function floats(list) { var p = tmp(); for (var i = 0; i < list.length; i++) wf(p + i * 4, list[i]); return p; }
  function vec(name, self) { var p = tmp(); table.get(F[name])(p, self, 0); return [rf(p), rf(p + 4), rf(p + 8)]; }
  function arrLen(a) { return a ? u32(a + 12) : 0; }
  function arrGet(a, i) { return u32(a + 16 + i * 4); }
  function listLen(l) { return l ? u32(l + 12) : 0; }
  function listGet(l, i) { return arrGet(u32(l + 8), i); }
  function readString(s) {
    if (!s) return "";
    var n = u32(s + 8), out = "", v = view();
    for (var i = 0; i < n; i++) out += String.fromCharCode(v.getUint16(s + 12 + i * 2, true));
    return out;
  }
  function makeString(t) {
    var p = M._malloc(t.length + 1);
    for (var i = 0; i < t.length; i++) M.HEAPU8[p + i] = t.charCodeAt(i) & 255;
    M.HEAPU8[p + t.length] = 0;
    var s = call("ansi", p);
    M._free(p);
    return s;
  }
  function findAll(type) {
    var t = call("getType", makeString(type + ", Assembly-CSharp"));
    if (!t) return [];
    var a = call("findAll", t), out = [];
    for (var i = 0; i < arrLen(a); i++) out.push(arrGet(a, i));
    return out;
  }
  function clone(o) {
    var c = call("instantiate", o);
    call("setHideFlags", c, 61);
    return c;
  }
  function transformOf(c) { return call("getTransform", c); }
  function positionOf(c) { return vec("getPosition", transformOf(c)); }
  function dist(a, b) { return Math.hypot(a[0] - b[0], a[2] - b[2]); }

  var made = {};
  function paint(tex, canvas, w, h) {
    var c = document.createElement("canvas");
    c.width = w; c.height = h;
    var g = c.getContext("2d");
    g.imageSmoothingEnabled = false;
    g.drawImage(canvas, 0, 0, w, h);
    var d = g.getImageData(0, 0, w, h).data;
    var col = M._malloc(16), set = table.get(F.setPixel);
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var o = (y * w + x) * 4;
        var v = view();
        v.setFloat32(col, d[o] / 255, true);
        v.setFloat32(col + 4, d[o + 1] / 255, true);
        v.setFloat32(col + 8, d[o + 2] / 255, true);
        v.setFloat32(col + 12, d[o + 3] / 255, true);
        set(tex, x, h - 1 - y, col, 0);
      }
    }
    M._free(col);
    call("apply", tex);
  }
  var templateTex = 0;
  function wallTexture(n) {
    if (!made[n]) {
      var t = clone(templateTex);
      paint(t, pixels[n], call("texWidth", t), call("texHeight", t));
      made[n] = t;
    }
    return made[n];
  }
  function freeTexture(n) {
    var key = "free:" + n;
    if (!made[key]) {
      var t = clone(templateTex), img = pixels[n];
      call("reinit", t, img.width, img.height, 4, 0);
      paint(t, img, img.width, img.height);
      made[key] = t;
    }
    return made[key];
  }
  function sprite(n, ppu) {
    var key = "sprite:" + n;
    if (!made[key]) {
      var img = pixels[n];
      var s = call("spriteCreate", freeTexture(n), floats([0, 0, img.width, img.height]), floats([0.5, 0.5]), ppu);
      call("setHideFlags", s, 61);
      made[key] = s;
    }
    return made[key];
  }

  var knife = 0;
  function makeKnife(template) {
    if (knife) return;
    var k = clone(template);
    w32(k + 0x14, sprite("RustyKnifeSmall", 25));
    w32(k + 0x18, sprite("RustyKnife", 50));
    w32(k + 0x20, makeString("Rusty Knife"));
    w32(k + 0x24, makeString("Rusty Knife\ndo not stab the principal"));
    w32(k + 0x2c, 1000);
    knife = k;
  }

  var level = null, core = 0, endingScene = 0;
  function freshLevel() {
    return { ec: 0, pm: 0, him: 0, prefab: 0, state: "", anger: 0, strikes: 0, timer: 0, seen: false, stun: 0, push: null, death: null, musicTimer: 0 };
  }

  var wallSets = [["Wall1"], ["Wall2"], ["Wall3"]];
  var typeSets = { 1: ["FFloor", "FWall", null], 2: ["LFloor", "LWall", "LCeiling"], 3: ["MFloor", "MWall", "MCeiling"] };

  function weighted(list, name) {
    for (var i = 0; i < arrLen(list); i++) w32(arrGet(list, i) + 8, wallTexture(name));
  }

  function changeFloor(builder) {
    var scene = u32(builder + 0x10), ld = u32(builder + 0x14);
    if (!ld || !scene) return;
    var no = i32(scene + 0x48), type = i32(ld + 0x0c);
    var walls = u32(ld + 0x70);
    if (arrLen(walls)) templateTex = templateTex || u32(arrGet(walls, 0) + 8);
    if (!templateTex) return;
    wf(ld + 0x34, 0); wf(ld + 0x38, 0); wf(ld + 0x3c, 0); wf(ld + 0x40, 1);
    wf(scene + 0x28, 0); wf(scene + 0x2c, 0); wf(scene + 0x30, 0); wf(scene + 0x34, 1);
    w32(ld + 0x100, 7);
    if (no >= 0 && no < 3) weighted(walls, wallSets[no][0]);
    var light = no === 1 || no === 3 ? [0.49, 0.49, 0.569, 1] : no === 0 ? null : [0.608, 0.451, 0.451, 1];
    if (light) light.forEach(function (c, i) { wf(ld + 0x104 + i * 4, c); });
    var set = typeSets[type];
    if (set) {
      weighted(u32(ld + 0x74), set[0]);
      weighted(walls, set[1]);
      if (set[2]) weighted(u32(ld + 0x78), set[2]);
    }
    var posters = u32(ld + 0x138);
    var plain = 0;
    for (var i = 0; i < arrLen(posters) && !plain; i++) {
      var p = u32(arrGet(posters, i) + 8);
      if (p && !arrLen(u32(p + 0x24)) && !arrLen(u32(p + 0x28))) plain = p;
    }
    if (plain) {
      ["poster1", "poster2"].forEach(function (n, k) {
        if (k >= arrLen(posters)) return;
        if (!made[n]) { made[n] = clone(plain); w32(made[n] + 0x20, freeTexture(n)); w32(made[n] + 0x10, 0); }
        var entry = arrGet(posters, k);
        w32(entry + 8, made[n]);
        w32(entry + 12, 200);
      });
    }
    var potential = u32(ld + 0x144);
    if (arrLen(potential)) {
      var first = u32(arrGet(potential, 0) + 8);
      if (first) makeKnife(first);
    }
    var shop = u32(scene + 0x60);
    if (knife && arrLen(shop)) {
      var last = arrGet(shop, arrLen(shop) - 1);
      w32(last + 8, knife);
      w32(last + 12, 85);
    }
    var forced = u32(ld + 0xb8);
    for (var j = 0; j < arrLen(forced); j++) {
      var sp = arrGet(forced, j);
      if (!sp) continue;
      var builderObj = u32(sp + 8), params = u32(sp + 0x0c);
      if (!builderObj || !params) continue;
      var klass = u32(builderObj), namePtr = u32(klass + 8), nm = "";
      for (var c = namePtr; M.HEAPU8[c]; c++) nm += String.fromCharCode(M.HEAPU8[c]);
      var minMax = u32(params + 0x0c);
      if (nm === "Structure_StudentSpawner" && arrLen(minMax)) { w32(minMax + 16, 0); w32(minMax + 20, 0); }
    }
    if (!overtime() && no === 2) {
      if (!endingScene) findAll("SceneObject").forEach(function (o) { if (readString(call("getName", o)) === "PlaceholderEnding") endingScene = o; });
      if (endingScene) { w32(scene + 0x3c, endingScene); w8(ld + 0x1a4, 1); }
    }
    level = null;
  }

  function begin(manager) {
    level = freshLevel();
    level.ec = u32(manager + 0x24);
    var scene = core ? u32(core + 0x18) : 0;
    level.floor = scene ? i32(scene + 0x48) : 0;
  }

  function hideHappyBaldi() {
    findAll("HappyBaldi").forEach(function (h) {
      var go = call("getGameObject", h);
      if (readString(call("getName", go)).indexOf("(Clone)") >= 0) call("setActive", go, 0);
    });
  }

  function findPrefab(ec) {
    var lists = [u32(ec + 0x108), u32(ec + 0x10c)];
    for (var l = 0; l < lists.length; l++) {
      for (var i = 0; i < listLen(lists[l]); i++) {
        var n = listGet(lists[l], i);
        if (!n) continue;
        var namePtr = u32(u32(n) + 8), nm = "";
        for (var c = namePtr; M.HEAPU8[c]; c++) nm += String.fromCharCode(M.HEAPU8[c]);
        if (nm === "Principal") return n;
      }
    }
    var all = findAll("Principal");
    for (var k = 0; k < all.length; k++) if (readString(call("getName", call("getGameObject", all[k]))).indexOf("(Clone)") < 0) return all[k];
    return all.length ? all[0] : 0;
  }

  function spawn() {
    var ec = level.ec;
    var prefab = findPrefab(ec);
    if (!prefab) return;
    var rooms = u32(ec + 0xe4), room = 0;
    if (listLen(rooms)) room = listGet(rooms, Math.floor(Math.random() * listLen(rooms)));
    if (!room) room = u32(ec + 0xec);
    if (!room) return;
    var cell = call("safeCell", room);
    var pos = tmp();
    w32(pos, u32(cell + 0x0c)); w32(pos + 4, u32(cell + 0x10));
    var him = call("spawnNPC", ec, prefab, pos);
    level.him = him;
    var nav = call("getNavigator", him), entity = call("getEntity", him);
    call("roomAvoid", nav, 0);
    call("setHeight", entity, 5.8);
    var map = u32(ec + 0xe0);
    if (map) call("addArrow", map, entity, floats([0.0078, 0.09, 0.2588, 1]));
    wanderState();
  }

  function normalSpeed() {
    var books = level.books || 0, s = overtime() ? 14 : 10;
    return s + books * (level.floor >= 2 ? 3 : 2);
  }
  function setLook(name) {
    var renderers = u32(level.him + 0x28);
    if (arrLen(renderers)) call("setSprite", arrGet(renderers, 0), sprite(name, 60));
    level.look = name;
  }
  function wanderState() {
    level.state = "wander";
    level.anger = 0;
    level.look = level.look || "him";
    setLook(level.look);
    flush();
    play("ambience", { loop: false });
    say("[Creepy ambience]", "#4a6cff", 2500);
  }
  var strikeLooks = ["displeasure", "displeasure2", "displeasureLastChance"];
  function displease() {
    level.strikes++;
    level.state = "displeased";
    level.timer = 5;
    flush();
    if (level.strikes <= 3) {
      play("strike" + level.strikes);
      say("[!!!]", "#5b7bff", 3500);
      setLook(strikeLooks[level.strikes - 1]);
    } else {
      play("endbell");
      say("[Bell rings]", "#5b7bff", 4000);
      setLook("welpYouDoneItNow");
      lights(function () { return [0, 0, 0]; });
      level.timer = 10;
    }
  }
  function goodbye() {
    level.state = "goodbye";
    setLook("goodbye");
    flush();
    play("goodbyeChase", { loop: true });
    say("[!!!!!]", "#ff3b3b", 3000);
    level.lightTimer = 0;
  }
  function whistle() {
    if (!level || !level.him || level.death) return;
    level.state = "whistle";
    setLook("goodbye");
    flush();
    level.repath = 0;
  }

  function eachCell(fn) {
    var list = call("allCells", level.ec);
    for (var i = 0; i < listLen(list); i++) fn(listGet(list, i));
  }
  function lights(colorFor) {
    var himPos = positionOf(level.him);
    eachCell(function (cell) {
      var t = call("tileTransform", cell);
      if (!t) return;
      var c = colorFor(cell, t, himPos);
      if (!c) return;
      wf(cell + 0x14, c[0]); wf(cell + 0x18, c[1]); wf(cell + 0x1c, c[2]); wf(cell + 0x20, 1);
      call("updateLight", u32(u32(cell + 8) + 0x0c), cell);
    });
  }

  function gameOver() {
    var d = level.death = { at: performance.now(), tiles: [], mult: 1 };
    eachCell(function (cell) {
      var t = call("tileTransform", cell);
      if (t) d.tiles.push({ t: t, a: [Math.random() * 5, Math.random() * 5, Math.random() * 5] });
    });
    var eye = positionOf(u32(level.pm + 0x20) || level.pm), me = positionOf(level.him);
    d.eye = [eye[0], eye[1] + 2, eye[2]];
    d.look = [me[0], me[1] + 2, me[2]];
    d.last = performance.now();
    if (core) w8(core + 0x80, 1);
    call("setTimeScale", 0);
    flush();
    play("caught", { flat: true });
    say("GOODBYE", "#ff3b3b", 6000);
  }
  function deathFrame() {
    var d = level.death, now = performance.now(), dt = Math.min(0.1, (now - d.last) / 1000);
    d.last = now;
    d.mult += dt;
    var cam = transformOf(u32(level.pm + 0x20));
    call("setPosition", cam, floats(d.eye));
    call("lookAt", cam, floats(d.look));
    var k = d.mult * dt * 60;
    d.tiles.forEach(function (x) { call("rotate", x.t, floats([x.a[0] * k, x.a[1] * k, x.a[2] * k])); });
    if (now - d.at > 6000 && !d.quit) {
      d.quit = true;
      call("setTimeScale", 1);
      window.__pdQuit();
    }
  }

  var lastTick = 0;
  function tick(pm) {
    lastTick = performance.now();
    if (captionUntil && lastTick > captionUntil) { caption.style.display = "none"; captionUntil = 0; }
    if (!level || !level.ec) return;
    if (u32(pm + 0x10) !== level.ec) { level = null; flush(); return; }
    level.pm = pm;
    if (level.death) return deathFrame();
    var dt = call("deltaTime");
    var paused = dt === 0;
    if (paused !== S.paused) { S.paused = paused; if (actx) actx[paused ? "suspend" : "resume"](); }
    if (paused) return;
    if (!level.him) {
      hideHappyBaldi();
      spawn();
      placeKnives();
      return;
    }
    level.musicTimer -= dt;
    if (level.musicTimer <= 0) {
      level.musicTimer = 1;
      if (!level.music) level.music = findAll("MusicManager");
      level.music.forEach(function (m) { call("stopMidi", m); });
    }
    var him = level.him, nav = call("getNavigator", him), scale = call("npcTimeScale", him);
    var me = positionOf(him), you = positionOf(pm);
    var looker = u32(him + 0x1c);
    var seen = !!(looker && call("inSight", looker, pm) & 1);
    var near = dist(me, you);
    var vol = near <= 10 ? 1 : near >= 800 ? 0 : 10 / near * (1 - (near - 10) / 790);
    S.volume = Math.max(0.04, Math.min(1, vol * 3));
    playing.forEach(function (v) { if (!v.flat) v.gain.gain.value = S.volume; });
    playing = playing.filter(function (v) { return !v.done; });
    call("setSprite", arrGet(u32(him + 0x28), 0), sprite(level.look, 60));
    level.repath = (level.repath || 0) - dt;
    if (level.push) push(dt, call("getEntity", him));
    var speed = 0;
    if (level.state === "wander") {
      speed = normalSpeed();
      if (!voiceBusy()) play("ambience");
      if (!u8(pm + 0x62) && u8(pm + 0x60)) call("makeNoise", level.ec, floats(you), 0);
      if (seen) level.anger += dt * scale;
      else if (level.anger > 0) level.anger -= dt * scale;
      if (level.anger >= 0.3) displease();
    } else if (level.state === "displeased") {
      level.timer -= dt * scale;
      if (level.timer <= 0 && !voiceBusy()) { if (level.strikes <= 3) wanderState(); else goodbye(); }
    } else if (level.state === "goodbye") {
      speed = overtime() ? 40 : 30;
      level.lightTimer -= dt;
      if (level.lightTimer <= 0) {
        level.lightTimer = 0.25;
        lights(function (cell, t, himPos) {
          var d = dist(himPos, vec("getPosition", t));
          var zone = d <= 50 ? 2 : d <= 100 ? 1 : 0;
          level.zones = level.zones || {};
          if (level.zones[cell] === zone) return null;
          level.zones[cell] = zone;
          return zone === 2 ? [0.608, 0, 0] : zone === 1 ? [0.49, 0.216, 0.216] : [0.216, 0.216, 0.216];
        });
      }
      if (seen && level.repath <= 0) { level.repath = 0.2; call("findPath", nav, floats(you)); }
      if (!voiceBusy()) play("goodbyeChase", { loop: true });
    } else if (level.state === "whistle") {
      speed = 60;
      if (level.repath <= 0) { level.repath = 0.2; call("findPath", nav, floats(you)); }
    }
    if (level.stun > 0) { level.stun -= dt * scale; speed = 0; }
    call("setSpeed", nav, speed);
    if (speed > 0 && level.state !== "whistle" && !(call("hasDestination", nav) & 1)) call("wander", nav);
    if ((level.state === "goodbye" || level.state === "whistle") && near < 4.5 && level.stun <= 0) gameOver();
  }

  function push(dt, entity) {
    var p = level.push;
    call("move", entity, floats([p.x * p.v * dt, 0, p.z * p.v * dt]));
    p.v -= 30 * dt;
    if (p.v <= 0) level.push = null;
  }

  function placeKnives() {
    if (!knife || level.knives) return;
    level.knives = true;
    var items = u32(level.ec + 0xa4), free = [];
    for (var i = 0; i < listLen(items); i++) {
      var p = listGet(items, i);
      if (p && u32(p + 0x0c) && i32(p + 0x20) <= 0) free.push(p);
    }
    var want = level.floor === 2 ? 2 : 1;
    while (want-- > 0 && free.length) {
      var pick = free.splice(Math.floor(Math.random() * free.length), 1)[0];
      call("assignItem", pick, knife);
    }
  }

  function useItem(manager) {
    var items = u32(manager + 0x10), slotNo = i32(manager + 0x30);
    if (!knife || !items || arrGet(items, slotNo) !== knife) return true;
    if (!level || !level.him || level.death) return false;
    var pm = u32(manager + 0x0c);
    var cam = transformOf(u32(pm + 0x20));
    var eye = vec("getPosition", cam), f = vec("getForward", cam), me = positionOf(level.him), you = positionOf(pm);
    var dx = me[0] - eye[0], dz = me[2] - eye[2], d = Math.hypot(dx, dz) || 1;
    var facing = (dx * f[0] + dz * f[2]) / d;
    if (d > 14 || facing < 0.85) return false;
    var ax = me[0] - you[0], az = me[2] - you[2], al = Math.hypot(ax, az) || 1;
    level.push = { x: ax / al, z: az / al, v: 50 };
    level.stun = 10;
    play("stun", { flat: true });
    say("[Knife swipe]", "#fff", 2000);
    call("setItem", manager, u32(manager + 0x14), slotNo);
    return false;
  }

  var broken = {};
  function guard(label, fn) {
    return function () {
      try {
        M = window.game.instance.Module;
        if (!table) table = Object.keys(M.asm).map(function (k) { return M.asm[k]; }).filter(function (v) { return v instanceof WebAssembly.Table; })[0];
        if (!scratch) scratch = M._malloc(32 * 32);
        return fn.apply(null, arguments);
      } catch (e) {
        if (!broken[label]) { broken[label] = 1; console.error("[PrincipalsDay] " + label + ": " + (e && (e.stack || e.message) || e)); }
      }
    };
  }

  function isHim(npc) { return level && (level.him && npc === level.him); }

  window.PrincipalsDayBoot = function () {
    var plugin = window.UnityWebModkit.Runtime.createPlugin({
      name: "PrincipalsDay", version: "1.0.0",
      referencedAssemblies: ["Assembly-CSharp.dll", "UnityEngine.CoreModule.dll", "mscorlib.dll"]
    });
    function hook(type, method, params, fn, returns) {
      var target = { typeName: type, methodName: method, params: params };
      if (returns) target.returnType = returns;
      plugin.hookPrefix(target, guard(type + "." + method, fn));
    }
    var two = ["i32", "i32"], three = ["i32", "i32", "i32"], four = ["i32", "i32", "i32", "i32"];
    hook("LevelGenerator", "StartGenerate", two, function (self) { changeFloor(self.val()); });
    hook("CoreGameManager", "Update", two, function (self) { core = self.val(); });
    hook("MainGameManager", "BeginPlay", two, function (self) { begin(self.val()); });
    hook("PlayerManager", "Update", two, function (self) { tick(self.val()); });
    hook("MainGameManager", "CollectNotebook", three, function () { if (level) level.books = (level.books || 0) + 1; });
    hook("MainGameManager", "LoadNextLevel", two, function () { level = null; flush(); });
    hook("BaldiTV", "Speak", three, function () { return false; });
    hook("NPC", "Hear", ["i32", "i32", "i32", "i32", "i32"], function (self, source, position) {
      if (!isHim(self.val())) return true;
      var p = position.val();
      if (level.state === "wander" || level.state === "goodbye") call("findPath", call("getNavigator", level.him), floats([rf(p), rf(p + 4), rf(p + 8)]));
      return false;
    });
    hook("Principal_Wandering", "Update", two, function (self) { return !isHim(u32(self.val() + 0x14)); });
    hook("Principal_Wandering", "PlayerInSight", three, function (self) { return !isHim(u32(self.val() + 0x14)); });
    hook("Principal", "ObservePlayer", three, function (self) { return !isHim(self.val()); });
    hook("Principal", "LoseTrackOfPlayer", three, function (self) { return !isHim(self.val()); });
    hook("Principal", "FacultyDoorHit", four, function (self) { return !isHim(self.val()); });
    hook("Principal", "KnockOnDoor", four, function (self) { return !isHim(self.val()); });
    hook("Principal", "SendToDetention", three, function (self) { return !isHim(self.val()); });
    hook("Principal", "Scold", three, function (self) { return !isHim(self.val()); });
    hook("Principal", "WhistleReact", three, function (self) { return !isHim(self.val()); });
    hook("ITM_PrincipalWhistle", "Use", three, function () { whistle(); return true; }, "i32");
    hook("ItemManager", "UseItem", two, function (self) { return useItem(self.val()); });
    hook("PlaceholderWinManager", "Initialize", two, function (self) {
      level = null;
      flush();
      var dancer = u32(self.val() + 0x78);
      if (dancer) call("setPosition", transformOf(dancer), floats([900, 900, 900]));
    });
    setInterval(function () {
      if (actx && lastTick && performance.now() - lastTick > 600 && !S.paused) { S.paused = true; actx.suspend(); }
    }, 300);
  };
  window.PrincipalsDayReady = ready;
})();
