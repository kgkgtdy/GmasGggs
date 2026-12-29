(function () {
  function saved(k) { try { return localStorage.getItem(k) === "1"; } catch (e) { return false; } }
  var opts = window.__pdOpts = { god: saved("pd-god"), overtime: saved("pd-overtime"), extra: saved("pd-no") };

  var F = {
    instantiate: 12856, getName: 3949, setHideFlags: 16022, clone: 89456, newArray: 2473, newObject: 92315, pin: 10142,
    setPixel: 48016, apply: 48022, reinit: 48024, texWidth: 47967, texHeight: 47969,
    spriteCreate: 49080, getPosition: 3442, setPosition: 5683, getForward: 3505, rotate: 49004, lookAt: 49009,
    getTransform: 3441, getGameObject: 3055, setActive: 6310, setSprite: 49050,
    deltaTime: 3858, findAll: 48654, getType: 88566, ansi: 6422,
    stopMidi: 19596, setItem: 18842, returnToMenu: 17561,
    spawnNPC: 6127, addArrow: 6908, getEntity: 19859, getNavigator: 19856, npcTimeScale: 19864,
    setSpeed: 19767, roomAvoid: 19768, findPath: 19746, hasDestination: 19729, wander: 19755,
    setHeight: 18137, addForce: 5571, newForce: 5570, inSight: 19259, makeNoise: 18289, allCells: 18275, updateLight: 18262,
    safeCell: 5940, tileTransform: 5859, center: 6121,
    addTimeScale: 18292, newTimeScale: 20898, raycast: 51497, hitTransform: 51541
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
        c.getContext("2d").drawImage(img, 0, 0);
        pixels[n] = c;
        res();
      };
      img.onerror = function () { rej(new Error("missing image " + n)); };
      img.src = new URL("assets/" + n + ".png", document.baseURI).href;
    });
  }

  var actx = null, paused = false;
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
    window.addEventListener(t, function () { if (actx && actx.state === "suspended" && !paused) actx.resume(); }, true);
  });
  window.__pdResume = function () { if (actx) actx.resume(); else audio(); };
  window.PrincipalsDayReady = Promise.all(images.map(loadImage).concat(sounds.map(loadSound)));

  var caption = document.createElement("div");
  caption.style.cssText = "position:fixed;left:50%;bottom:13%;transform:translateX(-50%);padding:5px 14px;background:rgba(0,0,0,.72);font:22px 'Comic Sans MS','Comic Neue',cursive;color:#fff;z-index:50;pointer-events:none;display:none;white-space:nowrap";
  var godButton = document.createElement("button");
  godButton.style.cssText = "position:fixed;right:6px;top:32px;font:13px 'Comic Sans MS','Comic Neue',cursive;z-index:100000;opacity:.8;padding:4px 8px";
  function showGod() { godButton.textContent = "God mode: " + (opts.god ? "on" : "off"); }
  godButton.onclick = function () {
    opts.god = !opts.god;
    try { localStorage.setItem("pd-god", opts.god ? "1" : "0"); } catch (e) {}
    var box = document.getElementById("pd-god");
    if (box) box.checked = opts.god;
    showGod();
    godButton.blur();
  };
  window.__pdShowGod = showGod;
  showGod();
  document.body.appendChild(caption);
  document.body.appendChild(godButton);
  var captionUntil = 0;
  function say(text, color, ms) {
    caption.textContent = text;
    caption.style.color = color;
    caption.style.display = "block";
    captionUntil = performance.now() + ms;
  }

  var playing = [];
  function play(name, o) {
    o = o || {};
    if (!buffers[name]) return;
    var c = audio(), src = c.createBufferSource(), gain = c.createGain();
    var pan = c.createStereoPanner ? c.createStereoPanner() : null;
    src.buffer = buffers[name];
    src.loop = !!o.loop;
    src.connect(gain);
    if (pan) { gain.connect(pan); pan.connect(c.destination); } else gain.connect(c.destination);
    var v = { src: src, gain: gain, pan: pan, owner: o.owner || null, done: false };
    src.onended = function () { v.done = true; };
    if (v.owner) place(v);
    src.start();
    playing.push(v);
  }
  function place(v) {
    v.gain.gain.value = v.owner.volume;
    if (v.pan) v.pan.pan.value = v.owner.pan;
  }
  function flush(owner) {
    playing.forEach(function (v) { if (!owner || v.owner === owner) { try { v.src.stop(); } catch (e) {} v.done = true; } });
    playing = playing.filter(function (v) { return !v.done; });
  }
  function busy(owner) { return playing.some(function (v) { return !v.done && v.owner === owner; }); }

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
  function tmp() { slot = (slot + 1) % 32; return scratch + slot * 64; }
  function floats(list) { var p = tmp(); for (var i = 0; i < list.length; i++) wf(p + i * 4, list[i]); return p; }
  function vec(name, self) { var p = tmp(); table.get(F[name])(p, self, 0); return [rf(p), rf(p + 4), rf(p + 8)]; }
  function arrLen(a) { return a ? u32(a + 12) : 0; }
  function arrGet(a, i) { return u32(a + 16 + i * 4); }
  function arrSet(a, i, v) { w32(a + 16 + i * 4, v); }
  function listLen(l) { return l ? u32(l + 12) : 0; }
  function listGet(l, i) { return arrGet(u32(l + 8), i); }
  function cString(p) { var s = ""; for (var c = p; M.HEAPU8[c]; c++) s += String.fromCharCode(M.HEAPU8[c]); return s; }
  function className(o) { return o ? cString(u32(u32(o) + 8)) : ""; }
  function readString(s) {
    if (!s) return "";
    var n = u32(s + 8), out = "", v = view();
    for (var i = 0; i < n; i++) out += String.fromCharCode(v.getUint16(s + 12 + i * 2, true));
    return out;
  }
  function pin(o) { if (o) call("pin", o); return o; }
  function makeString(t) {
    var p = M._malloc(t.length + 1);
    for (var i = 0; i < t.length; i++) M.HEAPU8[p + i] = t.charCodeAt(i) & 255;
    M.HEAPU8[p + t.length] = 0;
    var s = call("ansi", p);
    M._free(p);
    return pin(s);
  }
  var typeCache = {};
  function typeOf(name) {
    if (!typeCache[name]) typeCache[name] = pin(call("getType", makeString(name + ", Assembly-CSharp")));
    return typeCache[name];
  }
  function findAll(name) {
    var t = typeOf(name);
    if (!t) return [];
    var a = call("findAll", t), out = [];
    for (var i = 0; i < arrLen(a); i++) out.push(arrGet(a, i));
    return out;
  }
  function blank(name) { return call("newObject", typeOf(name)); }
  function duplicate(o) { var c = pin(call("instantiate", o)); call("setHideFlags", c, 61); return c; }
  function positionOf(component) { return vec("getPosition", call("getTransform", component)); }
  function dist(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); }

  var made = {};
  function paint(tex, canvas, w, h) {
    var c = document.createElement("canvas");
    c.width = w; c.height = h;
    var g = c.getContext("2d");
    g.imageSmoothingEnabled = false;
    g.drawImage(canvas, 0, 0, w, h);
    var d = g.getImageData(0, 0, w, h).data;
    var col = M._malloc(16), set = table.get(F.setPixel), v = view();
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var o = (y * w + x) * 4;
        if (v.buffer !== M.HEAPU8.buffer) v = view();
        for (var k = 0; k < 4; k++) v.setFloat32(col + k * 4, d[o + k] / 255, true);
        set(tex, x, h - 1 - y, col, 0);
      }
    }
    M._free(col);
    call("apply", tex);
  }
  var templateTex = 0;
  function wallTexture(n) {
    if (!made[n]) {
      var t = duplicate(templateTex);
      paint(t, pixels[n], call("texWidth", t), call("texHeight", t));
      made[n] = t;
    }
    return made[n];
  }
  function freeTexture(n) {
    var key = "free:" + n;
    if (!made[key]) {
      var t = duplicate(templateTex), img = pixels[n];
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
      var s = pin(call("spriteCreate", freeTexture(n), floats([0, 0, img.width, img.height]), floats([0.5, 0.5]), ppu));
      call("setHideFlags", s, 61);
      made[key] = s;
    }
    return made[key];
  }

  function grow(array, typeName, extra) {
    var n = arrLen(array), bigger = call("newArray", typeOf(typeName), n + extra.length);
    for (var i = 0; i < n; i++) arrSet(bigger, i, arrGet(array, i));
    for (var j = 0; j < extra.length; j++) arrSet(bigger, n + j, extra[j]);
    return bigger;
  }
  function weightedEntry(like, selection, weight) {
    var e = call("clone", like);
    w32(e + 8, selection);
    w32(e + 12, weight);
    return e;
  }
  function has(array, selection) {
    for (var i = 0; i < arrLen(array); i++) if (u32(arrGet(array, i) + 8) === selection) return true;
    return false;
  }

  var knife = 0;
  function makeKnife(template) {
    if (knife) return;
    var k = duplicate(template);
    w32(k + 0x14, sprite("RustyKnifeSmall", 25));
    w32(k + 0x18, sprite("RustyKnife", 50));
    w32(k + 0x20, makeString("Rusty Knife"));
    w32(k + 0x24, makeString("Rusty Knife\ndo not stab the principal"));
    w32(k + 0x28, 60);
    w32(k + 0x2c, 1000);
    knife = k;
  }

  var core = 0, level = null, decorated = {};
  var typeSets = { 1: ["FFloor", "FWall", null], 2: ["LFloor", "LWall", "LCeiling"], 3: ["MFloor", "MWall", "MCeiling"] };

  function retexture(list, name) {
    for (var i = 0; i < arrLen(list); i++) w32(arrGet(list, i) + 8, wallTexture(name));
  }

  function changeFloor(builder) {
    endLevel();
    var scene = u32(builder + 0x10), ld = u32(builder + 0x14);
    if (!ld || !scene) return;
    var no = i32(scene + 0x48), type = i32(ld + 0x0c);
    var walls = u32(ld + 0x70);
    if (arrLen(walls) && !templateTex) templateTex = pin(u32(arrGet(walls, 0) + 8));
    if (!templateTex) return;
    [ld + 0x34, scene + 0x28].forEach(function (p) { wf(p, 0); wf(p + 4, 0); wf(p + 8, 0); wf(p + 12, 1); });
    w32(ld + 0x100, 7);
    var light = no === 1 || no === 3 ? [0.49, 0.49, 0.569, 1] : no === 0 ? null : [0.608, 0.451, 0.451, 1];
    if (no >= 0 && no < 3) retexture(walls, "Wall" + (no + 1));
    if (light) light.forEach(function (c, i) { wf(ld + 0x104 + i * 4, c); });
    var set = typeSets[type];
    if (set) {
      retexture(u32(ld + 0x74), set[0]);
      retexture(walls, set[1]);
      if (set[2]) retexture(u32(ld + 0x78), set[2]);
    }

    var posters = u32(ld + 0x138), plain = 0;
    for (var i = 0; i < arrLen(posters) && !plain; i++) {
      var p = u32(arrGet(posters, i) + 8);
      if (p && !arrLen(u32(p + 0x24)) && !arrLen(u32(p + 0x28))) plain = p;
    }
    if (plain && !decorated[posters]) {
      var mine = ["poster1", "poster2"].map(function (n) {
        if (!made[n]) { made[n] = duplicate(plain); w32(made[n] + 0x20, freeTexture(n)); w32(made[n] + 0x10, 0); }
        return made[n];
      });
      if (!has(posters, mine[0])) {
        var like = arrGet(posters, 0);
        var bigger = grow(posters, "WeightedPosterObject", mine.map(function (m) { return weightedEntry(like, m, 200); }));
        w32(ld + 0x138, bigger);
        decorated[bigger] = 1;
      }
    }

    var potential = u32(ld + 0x144);
    if (arrLen(potential)) {
      makeKnife(u32(arrGet(potential, 0) + 8));
      if (!has(potential, knife)) w32(ld + 0x144, grow(potential, "WeightedItemObject", [weightedEntry(arrGet(potential, 0), knife, 20)]));
    }
    var shop = u32(scene + 0x60);
    if (knife && arrLen(shop) && !has(shop, knife)) w32(scene + 0x60, grow(shop, "WeightedItemObject", [weightedEntry(arrGet(shop, 0), knife, 85)]));

    var forced = u32(ld + 0xb8);
    for (var j = 0; j < arrLen(forced); j++) {
      var sp = arrGet(forced, j);
      if (!sp || className(u32(sp + 8)) !== "Structure_StudentSpawner") continue;
      var params = u32(sp + 0x0c), minMax = params ? u32(params + 0x0c) : 0;
      if (arrLen(minMax)) { w32(minMax + 16, 0); w32(minMax + 20, 0); }
    }

    if (no === 2) {
      var list = u32(ld + 0x140);
      if (knife && list) {
        var n = listLen(list), found = false;
        for (var f = 0; f < n; f++) if (listGet(list, f) === knife) found = true;
        if (!found) {
          var items = u32(list + 8);
          if (n >= arrLen(items)) { items = grow(items, "ItemObject", [0]); w32(list + 8, items); }
          arrSet(items, n, knife);
          w32(list + 12, n + 1);
          w32(list + 16, i32(list + 16) + 1);
        }
      }
      if (!opts.overtime) {
        var ending = findAll("SceneObject").filter(function (o) { return readString(call("getName", o)) === "PlaceholderEnding"; })[0];
        if (ending) { w32(scene + 0x3c, ending); w8(ld + 0x1a4, 1); }
      }
    }
  }

  function endLevel() {
    level = null;
    flush();
    caption.style.display = "none";
  }

  function begin(manager) {
    level = { ec: u32(manager + 0x24), pm: 0, hims: [], books: 0, spawned: false, death: null, music: null, musicTimer: 0 };
    var scene = core ? u32(core + 0x18) : 0;
    level.floor = scene ? i32(scene + 0x48) : 0;
  }

  function findPrefab(ec) {
    var lists = [u32(ec + 0x108), u32(ec + 0x10c)];
    for (var l = 0; l < lists.length; l++)
      for (var i = 0; i < listLen(lists[l]); i++)
        if (className(listGet(lists[l], i)) === "Principal") return listGet(lists[l], i);
    var all = findAll("Principal");
    for (var k = 0; k < all.length; k++) if (readString(call("getName", call("getGameObject", all[k]))).indexOf("(Clone)") < 0) return all[k];
    return all.length ? all[0] : 0;
  }

  function pickRoom(ec, preferred, avoided) {
    var rooms = u32(ec + 0x70), all = [];
    for (var i = 0; i < listLen(rooms); i++) all.push(listGet(rooms, i));
    var pool = all.filter(preferred);
    if (!pool.length) pool = all.filter(avoided);
    return pool[Math.floor(Math.random() * pool.length)] || u32(ec + 0xec);
  }

  function spawnOne(prefab, room) {
    var ec = level.ec, cell = call("safeCell", room), pos = tmp();
    w32(pos, u32(cell + 0x0c)); w32(pos + 4, u32(cell + 0x10));
    var npc = call("spawnNPC", ec, prefab, pos);
    var h = {
      npc: npc, state: "", look: "him", anger: 0, strikes: 0, timer: 0, stun: 0, repath: 0, lightTimer: 0,
      zones: {}, volume: 0, pan: 0, speed: (opts.overtime ? 14 : 10)
    };
    var nav = call("getNavigator", npc), entity = call("getEntity", npc);
    h.entity = entity;
    call("setSpeed", nav, 20);
    call("roomAvoid", nav, 0);
    call("setHeight", entity, 5.8);
    var map = u32(ec + 0xe0);
    if (map) call("addArrow", map, entity, floats([0.0078, 0.09, 0.2588, 1]));
    level.hims.push(h);
    wanderState(h);
  }

  function spawn() {
    var ec = level.ec, prefab = findPrefab(ec);
    if (!prefab) return;
    var category = function (r) { return i32(r + 0x10); };
    var room = pickRoom(ec, function (r) { return category(r) === 3; }, function (r) { return category(r) !== 1; });
    if (!room) return;
    spawnOne(prefab, room);
    if (opts.extra)
      for (var i = 0; i < 4; i++)
        spawnOne(prefab, pickRoom(ec, function (r) { return category(r) !== 3; }, function (r) { return category(r) !== 1; }));
    findAll("HappyBaldi").forEach(function (b) {
      var go = call("getGameObject", b);
      if (readString(call("getName", go)).indexOf("(Clone)") >= 0) call("setActive", go, 0);
    });
  }

  function himFor(npc) {
    if (!level) return null;
    for (var i = 0; i < level.hims.length; i++) if (level.hims[i].npc === npc) return level.hims[i];
    return null;
  }

  function setLook(h, name) {
    h.look = name;
    var renderers = u32(h.npc + 0x28);
    if (arrLen(renderers)) call("setSprite", arrGet(renderers, 0), sprite(name, 60));
  }
  function wanderState(h) {
    h.state = "wander";
    h.anger = 0;
    setLook(h, h.look);
    flush(h);
    play("ambience", { owner: h });
    say("[Creepy ambience]", "#4a6cff", 2500);
  }
  var strikeLooks = ["displeasure", "displeasure2", "displeasureLastChance"];
  function displease(h) {
    h.strikes++;
    h.state = "displeased";
    h.timer = 5;
    flush(h);
    if (h.strikes <= 3) {
      play("strike" + h.strikes, { owner: h });
      say("[!!!]", "#5b7bff", 3500);
      setLook(h, strikeLooks[h.strikes - 1]);
    } else {
      play("endbell", { owner: h });
      say("[Bell rings]", "#5b7bff", 4000);
      setLook(h, "welpYouDoneItNow");
      lights(h, function () { return [0, 0, 0]; });
      h.timer = 10;
    }
  }
  function goodbye(h) {
    h.state = "goodbye";
    setLook(h, "goodbye");
    flush(h);
    play("goodbyeChase", { owner: h, loop: true });
    say("[!!!!!]", "#ff3b3b", 3000);
    h.lightTimer = 0;
    h.zones = {};
  }
  function whistle() {
    if (!level || level.death) return;
    level.hims.forEach(function (h) {
      h.state = "whistle";
      setLook(h, "goodbye");
      flush(h);
      h.repath = 0;
    });
  }

  function eachCell(fn) {
    var list = call("allCells", level.ec);
    for (var i = 0; i < listLen(list); i++) fn(listGet(list, i));
  }
  function lights(h, colorFor) {
    var himPos = positionOf(h.npc);
    eachCell(function (cell) {
      var t = call("tileTransform", cell);
      if (!t) return;
      var c = colorFor(cell, t, himPos);
      if (!c) return;
      wf(cell + 0x14, c[0]); wf(cell + 0x18, c[1]); wf(cell + 0x1c, c[2]); wf(cell + 0x20, 1);
      call("updateLight", u32(u32(cell + 8) + 0x0c), cell);
    });
  }

  function gameOver(h) {
    if (!level || level.death || opts.god || h.stun > 0) return;
    var files = findAll("PlayerFileManager")[0];
    var calm = files ? u8(files + 0x53) : 0;
    var d = level.death = { him: h, time: 6, tiles: [], mult: calm ? 2 : 1, calm: calm };
    var freeze = blank("TimeScaleModifier");
    pin(freeze);
    call("newTimeScale", freeze, 0, 0, 0);
    call("addTimeScale", level.ec, freeze);
    eachCell(function (cell) {
      var t = call("tileTransform", cell);
      if (t) d.tiles.push({ t: t, a: [Math.random() * 5, Math.random() * 5, Math.random() * 5] });
    });
    var eye = positionOf(u32(level.pm + 0x20)), me = positionOf(h.npc);
    d.eye = [eye[0], eye[1] + 2, eye[2]];
    d.look = [me[0], me[1] + 2, me[2]];
    if (core) w8(core + 0x80, 1);
    flush();
    play("caught");
    say("GOODBYE", "#ff3b3b", 6000);
  }

  function deathFrame(dt) {
    var d = level.death, cam = call("getTransform", u32(level.pm + 0x20));
    call("lookAt", cam, floats(d.look));
    call("setPosition", cam, floats(d.eye));
    d.tiles.forEach(function (x) { call("rotate", x.t, floats([x.a[0] * d.mult, x.a[1] * d.mult, x.a[2] * d.mult])); });
    if (!d.calm) d.mult += dt;
    d.time -= dt;
    if (d.time <= 0 && core) {
      var manager = core;
      endLevel();
      call("returnToMenu", manager);
    }
  }

  function hearing(h, me, you) {
    var d = dist(me, you);
    h.volume = d <= 10 ? 1 : d >= 800 ? 0 : Math.max(0.04, Math.min(1, 30 / d));
    var cam = call("getTransform", u32(level.pm + 0x20)), f = vec("getForward", cam);
    var fl = Math.hypot(f[0], f[2]) || 1, dx = me[0] - you[0], dz = me[2] - you[2], dl = Math.hypot(dx, dz) || 1;
    h.pan = d < 1 ? 0 : Math.max(-1, Math.min(1, (dx * f[2] - dz * f[0]) / fl / dl));
    playing.forEach(function (v) { if (v.owner === h) place(v); });
  }

  function think(h, dt, pm, you) {
    var npc = h.npc, nav = call("getNavigator", npc), sdt = dt * call("npcTimeScale", npc);
    var me = positionOf(npc), looker = u32(npc + 0x1c);
    var seen = !!(looker && call("inSight", looker, pm) & 1);
    hearing(h, me, you);
    setLook(h, h.look);
    h.repath -= dt;
    var speed = 0;
    if (h.state === "wander") {
      speed = h.speed;
      if (!busy(h)) play("ambience", { owner: h });
      if (!u8(pm + 0x62) && u8(pm + 0x60)) call("makeNoise", level.ec, floats(you), 0);
      if (seen) h.anger += sdt;
      else if (h.anger > 0) h.anger -= sdt;
      if (h.anger >= 0.3) { displease(h); speed = 0; }
    } else if (h.state === "displeased") {
      h.timer -= sdt;
      if (h.timer <= 0 && !busy(h)) { if (h.strikes <= 3) wanderState(h); else goodbye(h); }
    } else if (h.state === "goodbye") {
      speed = opts.overtime ? 40 : 30;
      h.lightTimer -= dt;
      if (h.lightTimer <= 0) {
        h.lightTimer = 0.2;
        lights(h, function (cell, t, himPos) {
          var d = dist(himPos, vec("getPosition", t)), zone = d <= 50 ? 2 : d <= 100 ? 1 : 0;
          if (h.zones[cell] === zone) return null;
          h.zones[cell] = zone;
          return zone === 2 ? [0.608, 0, 0] : zone === 1 ? [0.49, 0.216, 0.216] : [0.216, 0.216, 0.216];
        });
      }
      if (seen && h.repath <= 0) { h.repath = 0.1; call("findPath", nav, floats(you)); }
      if (!busy(h)) play("goodbyeChase", { owner: h, loop: true });
    } else if (h.state === "whistle") {
      speed = 60;
      if (h.repath <= 0) { h.repath = 0.1; call("findPath", nav, floats(you)); }
    }
    if (h.stun > 0) { h.stun -= sdt; speed = 0; }
    call("setSpeed", nav, speed);
    if (speed > 0 && h.state !== "whistle" && !(call("hasDestination", nav) & 1)) call("wander", nav);
    if ((h.state === "goodbye" || h.state === "whistle") && dist(me, you) < 2.5) gameOver(h);
  }

  var lastTick = 0, wasGod = false;
  function godFrame(pm) {
    var movement = u32(pm + 0x18);
    if (opts.god) {
      w8(pm + 0x61, 1);
      if (movement) wf(movement + 0x78, rf(movement + 0x84));
    } else if (wasGod) w8(pm + 0x61, 0);
    wasGod = opts.god;
  }

  function tick(pm) {
    lastTick = performance.now();
    if (captionUntil && lastTick > captionUntil) { caption.style.display = "none"; captionUntil = 0; }
    godFrame(pm);
    if (!level || !level.ec) return;
    if (u32(pm + 0x10) !== level.ec) { endLevel(); return; }
    level.pm = pm;
    var dt = call("deltaTime"), still = dt === 0;
    if (still !== paused) { paused = still; if (actx) actx[paused ? "suspend" : "resume"](); }
    if (paused) return;
    if (level.death) return deathFrame(dt);
    if (!level.spawned) { level.spawned = true; spawn(); return; }
    level.musicTimer -= dt;
    if (level.musicTimer <= 0) {
      level.musicTimer = 0.5;
      if (!level.music) level.music = findAll("MusicManager");
      level.music.forEach(function (m) { call("stopMidi", m); });
    }
    playing = playing.filter(function (v) { return !v.done; });
    var you = positionOf(pm);
    for (var i = 0; i < level.hims.length && level && !level.death; i++) think(level.hims[i], dt, pm, you);
  }

  function collectNotebook() {
    if (!level) return;
    var last = core ? i32(core + 0xac) : 0;
    level.hims.forEach(function (h) { h.speed += last >= 2 ? 3 : 2; });
  }

  function useItem(manager) {
    var items = u32(manager + 0x10), slotNo = i32(manager + 0x30);
    if (!knife || !items || arrGet(items, slotNo) !== knife) return true;
    if (!level || level.death) return false;
    var pm = u32(manager + 0x0c), pc = u32(pm + 0x1c);
    var cam = call("getTransform", u32(pm + 0x20));
    var eye = vec("getPosition", cam), forward = vec("getForward", cam), hit = M._malloc(96);
    var struck = null;
    if (call("raycast", floats(eye), floats(forward), hit, pc ? rf(pc + 0x28) : 10) & 1) {
      var go = call("getGameObject", call("hitTransform", hit));
      struck = level.hims.filter(function (h) { return call("getGameObject", h.npc) === go; })[0];
    }
    M._free(hit);
    if (!struck) return false;
    var me = positionOf(struck.npc), you = positionOf(pm);
    var dx = me[0] - you[0], dy = me[1] - you[1], dz = me[2] - you[2], len = Math.hypot(dx, dy, dz) || 1;
    var force = blank("Force");
    pin(force);
    call("newForce", force, floats([dx / len, dy / len, dz / len]), 50, -30);
    call("addForce", struck.entity, force);
    struck.stun = 10;
    play("stun");
    say("*Knife Swipe*", "#fff", 2000);
    call("setItem", manager, u32(manager + 0x14), slotNo);
    return false;
  }

  function touched(entity, collider) {
    if (!level || !level.pm || level.death) return;
    var h = level.hims.filter(function (x) { return x.entity === entity; })[0];
    if (!h || (h.state !== "goodbye" && h.state !== "whistle")) return;
    if (call("getGameObject", collider) === call("getGameObject", level.pm)) gameOver(h);
  }

  var notHim = function (p) { return !himFor(p); };
  var stateNotHim = function (self) { return !himFor(u32(self + 0x14)); };
  var handlers = {
    19076: function (self) { changeFloor(self); },
    17543: function (self) { core = self; },
    19263: function (self) { begin(self); },
    20126: function (self) { tick(self); },
    19270: function () { collectNotebook(); },
    19266: function () { endLevel(); },
    17013: function () { return false; },
    19872: function (self, source, position) {
      var h = himFor(self);
      if (!h) return true;
      if (h.state === "wander" || h.state === "goodbye") call("findPath", call("getNavigator", h.npc), floats([rf(position), rf(position + 4), rf(position + 8)]));
      return false;
    },
    20257: stateNotHim,
    20258: stateNotHim,
    20219: notHim,
    20220: notHim,
    20221: notHim,
    20222: notHim,
    20224: function (self) { return !himFor(self) && !opts.god; },
    6502: notHim,
    6290: notHim,
    18965: function () { whistle(); },
    18843: function (self) { return useItem(self); },
    18105: function (self, collider) { touched(self, collider); },
    16958: function () { return !opts.god; },
    17064: function () { return !opts.god; },
    17564: function () { return !opts.god; },
    20064: function (self) {
      endLevel();
      var dancer = u32(self + 0x78);
      if (dancer) call("setPosition", call("getTransform", dancer), floats([900, 900, 900]));
    }
  };

  var broken = {};
  function guard(id, fn) {
    return function () {
      try {
        M = window.game.instance.Module;
        if (!scratch) scratch = M._malloc(32 * 64);
        return fn.apply(null, arguments);
      } catch (e) {
        if (!broken[id]) { broken[id] = 1; console.error("[PrincipalsDay] hook " + id + ": " + (e && (e.stack || e.message) || e)); }
      }
    };
  }
  Object.keys(handlers).forEach(function (id) { handlers[id] = guard(id, handlers[id]); });

  window.PrincipalsDayBoot = function (wasm) {
    var patched = window.PDPatch.patch(wasm, Object.keys(handlers).map(Number));
    function installed(result) {
      var instance = result.instance || result;
      if (instance.exports && instance.exports["pd_20126"]) table = window.PDPatch.install(instance.exports, patched.hooks, handlers);
      return result;
    }
    var plain = WebAssembly.instantiate;
    WebAssembly.instantiate = function () { return plain.apply(WebAssembly, arguments).then(installed); };
    if (WebAssembly.instantiateStreaming) {
      var streaming = WebAssembly.instantiateStreaming;
      WebAssembly.instantiateStreaming = function () { return streaming.apply(WebAssembly, arguments).then(installed); };
    }
    return patched.bytes;
  };

  setInterval(function () {
    if (actx && lastTick && performance.now() - lastTick > 600 && !paused) { paused = true; actx.suspend(); }
  }, 300);
})();
