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
  window.__pdShowGod = function () { dirty = true; };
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
    lastCall = name;
    return table.get(F[name]).apply(null, args);
  }
  var lastCall = "";
  function why(e) {
    if (typeof e !== "number") return e && e.message ? e.name + ": " + e.message + " | " + String(e.stack || "").slice(0, 200) : String(e);
    var kind = "game error " + e;
    try {
      var o = u32(e), name = className(o);
      if (/^[A-Za-z]*Exception$/.test(name)) kind = name + ": " + readString(u32(o + 12)).slice(0, 160);
    } catch (x) {}
    return kind + " (in " + lastCall + ")";
  }
  function tmp() { slot = (slot + 1) % 32; return scratch + slot * 64; }
  function floats(list) { var p = tmp(); for (var i = 0; i < list.length; i++) wf(p + i * 4, list[i]); return p; }
  function vec(name, self) { var p = tmp(); lastCall = name; table.get(F[name])(p, self, 0); return [rf(p), rf(p + 4), rf(p + 8)]; }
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
    menuHide();
    flush();
    caption.style.display = "none";
  }

  function begin(manager) {
    level = { manager: manager, ec: u32(manager + 0x24), pm: 0, hims: [], books: 0, spawned: false, death: null, music: null, musicTimer: 0 };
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
    var ec = level.ec, cell = safeCellNear(room), pos = tmp();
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
    if (!prefab) throw new Error("no Principal to copy on this floor");
    var category = function (r) { return i32(r + 0x10); };
    var room = pickRoom(ec, function (r) { return category(r) === 3; }, function (r) { return category(r) !== 1; });
    if (!room) throw new Error("no room to put him in");
    spawnOne(prefab, room);
    if (opts.extra)
      for (var i = 0; i < 4; i++)
        spawnOne(prefab, pickRoom(ec, function (r) { return category(r) !== 3; }, function (r) { return category(r) !== 1; }));
  }

  function sendBaldiHome(now) {
    if (now - (level.homeAt || 0) < 700) return;
    level.homeAt = now;
    attempt("hide Baldi", function () { alive("HappyBaldi").forEach(function (b) { call("setActive", call("getGameObject", b), 0); }); });
    attempt("remove Baldi", function () { characters().forEach(function (c) { if (className(c) === "Baldi") call("despawn", c); }); });
  }

  var failed = {};
  function attempt(label, fn) {
    try { fn(); } catch (e) {
      if (!failed[label]) { failed[label] = 1; console.error("[PrincipalsDay] " + label + ": " + why(e)); }
    }
  }

  function safeCellNear(room) {
    var ec = level.ec, rooms = u32(ec + 0x70), list = [room, u32(ec + 0xec)], last = null;
    for (var i = 0; i < listLen(rooms); i++) list.push(listGet(rooms, i));
    for (var k = 0; k < list.length; k++) {
      if (!list[k]) continue;
      try {
        var cell = call("safeCell", list[k]);
        if (cell) return cell;
      } catch (e) { last = e; }
    }
    throw last || new Error("no safe cell on this floor");
  }

  function trySpawn(now) {
    if (now < (level.spawnAt || 0)) return;
    level.spawnAt = now + 2000;
    level.tries = (level.tries || 0) + 1;
    try {
      spawn();
      level.spawned = true;
    } catch (e) {
      var text = why(e);
      console.error("[PrincipalsDay] principal did not spawn: " + text);
      say("Principal did not spawn: " + text.slice(0, 120), "#ff6666", 8000);
      if (level.hims.length || level.tries >= 3) level.spawned = true;
    }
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
    menuFrame(pm);
    if (!level || !level.ec) return;
    if (u32(pm + 0x10) !== level.ec) { endLevel(); return; }
    level.pm = pm;
    var dt = call("deltaTime"), still = dt === 0;
    if (still !== paused) { paused = still; if (actx) actx[paused ? "suspend" : "resume"](); }
    if (paused) return;
    if (level.death) return deathFrame(dt);
    sendBaldiHome(lastTick);
    if (!level.spawned) { trySpawn(lastTick); return; }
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
  var FM = {
    goCtor: 48721, addComponent: 48715, renderMode: 57353, sortingOrder: 57365,
    anchorMin: 48956, anchorMax: 48958, anchored: 48960, sizeDelta: 48962, pivot: 48964, setParent: 48998, goTransform: 5681,
    color: 57604, raycastTarget: 57606, setText: 82677, fontSize: 82719, align: 82737, getFont: 82682, setFont: 82683, wrap: 82751,
    screenW: 47609, screenH: 47610, activeIn: 10970, setTimeScale: 48924, getTimeScale: 48923, localScale: 48993,
    despawn: 19893, setFrozen: 18122, teleport: 18146, clicked: 19849, collected: 19844,
    doorUnlock: 17813, standardUnlock: 20547, swingUnlock: 20782, stopEvents: 18311, volume: 47113, nextLevel: 19266, colliderEnabled: 51548, syncTransforms: 51527
  };
  for (var fk in FM) F[fk] = FM[fk];

  var cheat = { speed: 1, size: 1, gspeed: 1, vol: 1, on: {} };
  try { var kept = JSON.parse(localStorage.getItem("pd-cheats") || "null"); if (kept) { for (var ck in kept) cheat[ck] = kept[ck]; } } catch (e) {}
  delete cheat.on.noclip;
  function keep() { try { localStorage.setItem("pd-cheats", JSON.stringify(cheat)); } catch (e) {} }

  var ui = null, open = false, tab = 0, page = 0, clicks = [], dirty = true, note = "", noteUntil = 0;
  var TABS = ["Player", "Characters", "World", "Items", "Spawn", "Info"];
  var COLS = 2, ROWS = 7, lists = {}, collectQueue = [], collectAt = 0, walkBase = null, oldScale = 1, frames = 0, fps = 0, fpsAt = 0, effectAt = 0, hearAt = 0, followAt = 0, sizedOn = false, wasFrozen = false;

  var types = {};
  function engineType(full) { if (!types[full]) types[full] = pin(call("getType", makeString(full))); return types[full]; }
  var GO = "UnityEngine.GameObject, UnityEngine.CoreModule", CANVAS = "UnityEngine.Canvas, UnityEngine.UIModule", IMAGE = "UnityEngine.UI.Image, UnityEngine.UI", TEXT = "TMPro.TextMeshProUGUI, Unity.TextMeshPro";
  function newGO() { var go = pin(call("newObject", engineType(GO))); call("goCtor", go); return go; }
  function add(go, type) { return pin(call("addComponent", go, engineType(type))); }
  function active(go, on) { call("setActive", go, on ? 1 : 0); }
  function pair(a, b) { return floats([a, b]); }
  function raw(t) {
    var p = M._malloc(t.length + 1);
    for (var i = 0; i < t.length; i++) M.HEAPU8[p + i] = t.charCodeAt(i) & 127;
    M.HEAPU8[p + t.length] = 0;
    var s = call("ansi", p);
    M._free(p);
    return s;
  }
  function gameFont() {
    var all = call("findAll", engineType(TEXT));
    for (var i = 0; i < arrLen(all); i++) { var f = call("getFont", arrGet(all, i)); if (f) return pin(f); }
    return 0;
  }
  function placeRect(tr, x, y, w, h) {
    call("anchorMin", tr, pair(0, 0));
    call("anchorMax", tr, pair(0, 0));
    call("pivot", tr, pair(0.5, 0.5));
    call("sizeDelta", tr, pair(w, h));
    call("anchored", tr, pair(x, y));
  }
  function box(parent, x, y, w, h, rgba, label, size) {
    var go = newGO(), img = add(go, IMAGE), tr = pin(call("goTransform", go));
    call("setParent", tr, parent, 0);
    placeRect(tr, x, y, w, h);
    call("color", img, floats(rgba));
    call("raycastTarget", img, 0);
    var tgo = newGO(), text = add(tgo, TEXT), ttr = pin(call("goTransform", tgo));
    call("setParent", ttr, tr, 0);
    placeRect(ttr, w / 2, h / 2, w - 6, h);
    if (ui.font) call("setFont", text, ui.font);
    call("fontSize", text, size);
    call("align", text, 514);
    call("wrap", text, 0);
    call("raycastTarget", text, 0);
    call("color", text, floats([1, 1, 1, 1]));
    call("setText", text, raw(label));
    return { go: go, img: img, text: text, tr: tr, label: label, x: x, y: y, w: w, h: h, fn: null, shown: true };
  }
  function paintBox(b, label, rgba) {
    if (b.label !== label) { b.label = label; call("setText", b.text, raw(label)); }
    call("color", b.img, floats(rgba));
  }
  function show(b, on) { if (b.shown !== on) { b.shown = on; active(b.go, on); } }

  var DARK = [0.05, 0.05, 0.08, 0.9], OFF = [0.18, 0.18, 0.24, 1], ON = [0.18, 0.62, 0.25, 1], ACCENT = [0.55, 0.2, 0.7, 1];

  function build() {
    var W = call("screenW"), H = call("screenH");
    var root = newGO(), canvas = add(root, CANVAS);
    call("renderMode", canvas, 0);
    call("sortingOrder", canvas, 30000);
    var tr = pin(call("goTransform", root));
    ui = { W: W, H: H, root: root, font: gameFont(), slots: [], tabs: [] };
    var bw = Math.max(90, W * 0.11), bh = Math.max(30, H * 0.07);
    ui.button = box(tr, W - bw / 2 - 8, H - bh / 2 - 70, bw, bh, ACCENT, "CHEATS", bh * 0.5);
    ui.back = box(tr, W / 2, H / 2, W * 0.94, H * 0.92, DARK, "", 10);
    var pw = W * 0.9, left = (W - pw) / 2, rh = H * 0.082, top = H * 0.9;
    ui.title = box(tr, W / 2, top, pw, rh * 0.8, ACCENT, "Principal's Day cheats", rh * 0.42);
    var tw = pw / TABS.length;
    TABS.forEach(function (name, i) {
      var t = box(tr, left + tw * (i + 0.5), top - rh, tw - 4, rh * 0.85, OFF, name, Math.min(rh * 0.38, tw * 0.17));
      t.fn = function () { tab = i; page = 0; lists = {}; };
      ui.tabs.push(t);
    });
    var cw = pw / COLS;
    for (var i = 0; i < COLS * ROWS; i++) {
      var col = i % COLS, row = Math.floor(i / COLS);
      ui.slots.push(box(tr, left + cw * (col + 0.5), top - rh * (row + 2.05), cw - 6, rh * 0.9, OFF, "-", Math.min(rh * 0.42, cw * 0.065)));
    }
    var low = top - rh * (ROWS + 2.15);
    ui.prev = box(tr, left + pw * 0.1, low, pw * 0.18, rh * 0.85, OFF, "< Back", rh * 0.4);
    ui.prev.fn = function () { page--; };
    ui.pageText = box(tr, left + pw * 0.3, low, pw * 0.18, rh * 0.85, DARK, "1/1", rh * 0.4);
    ui.next = box(tr, left + pw * 0.5, low, pw * 0.18, rh * 0.85, OFF, "Next >", rh * 0.4);
    ui.next.fn = function () { page++; };
    ui.close = box(tr, left + pw * 0.82, low, pw * 0.3, rh * 0.85, [0.75, 0.2, 0.2, 1], "Close", rh * 0.42);
    ui.close.fn = function () { setOpen(false); };
    ui.info = box(tr, W * 0.2, H * 0.62, W * 0.38, H * 0.06, [0, 0, 0, 0.55], "", H * 0.028);
    show(ui.info, false);
    dirty = true;
  }

  function tell(text) { note = text; noteUntil = performance.now() + 2500; dirty = true; }

  var relock = false, cursorStyle = document.createElement("style");
  cursorStyle.textContent = "html.pd-menu, html.pd-menu * { cursor: default !important; }";
  (document.head || document.documentElement).appendChild(cursorStyle);
  ["requestPointerLock", "webkitRequestPointerLock"].forEach(function (k) {
    var real = window.Element && Element.prototype[k];
    if (real) Element.prototype[k] = function () { if (!open) return real.apply(this, arguments); };
  });
  document.addEventListener("pointerlockchange", function () {
    if (open && document.pointerLockElement) document.exitPointerLock();
  });
  window.addEventListener("mouseup", function () {
    if (!relock) return;
    setTimeout(function () {
      var canvas = document.getElementById("unity-canvas");
      if (open || !relock) return;
      relock = false;
      try { if (canvas && !document.pointerLockElement) { var p = canvas.requestPointerLock(); if (p && p.catch) p.catch(function () {}); } } catch (e) {}
    }, 120);
  }, true);
  function showCursor(on) {
    document.documentElement.classList.toggle("pd-menu", on);
    if (!on) return;
    relock = !!document.pointerLockElement || relock;
    try { if (document.exitPointerLock) document.exitPointerLock(); } catch (e) {}
  }

  function setOpen(on) {
    if (on === open) return;
    open = on;
    dirty = true;
    lists = {};
    showCursor(on);
    if (on) {
      oldScale = call("getTimeScale") || 1;
      call("setTimeScale", 0);
    } else call("setTimeScale", cheat.gspeed !== 1 ? cheat.gspeed : oldScale);
  }

  function alive(name) {
    return findAll(name).filter(function (o) { return call("activeIn", call("getGameObject", o)) & 1; });
  }
  function playerParts() {
    var pm = level && level.pm;
    if (!pm) return null;
    var mv = u32(pm + 0x18);
    return { pm: pm, mv: mv, entity: u32(mv + 0x14), pos: positionOf(pm) };
  }
  function goTo(name, words) {
    var p = playerParts(), found = alive(name);
    if (name === "Notebook") found = found.filter(function (n) { return !(call("collected", n) & 1); });
    if (!p || !found.length) return tell("No " + words + " found");
    var best = null, spot = null;
    found.forEach(function (o) { var at = positionOf(o), d = dist(at, p.pos); if (best === null || d < best) { best = d; spot = at; } });
    call("teleport", p.entity, floats([spot[0], p.pos[1], spot[2]]));
    setOpen(false);
  }
  function characters() { return alive("NPC"); }
  function despawn(onlyBaldi) {
    var n = 0;
    characters().forEach(function (c) {
      if (onlyBaldi && className(c) !== "Baldi") return;
      if (level) level.hims = level.hims.filter(function (h) { return h.npc !== c; });
      call("despawn", c);
      n++;
    });
    tell("Despawned " + n);
  }
  function unlockAll() {
    var n = 0;
    alive("Door").forEach(function (d) {
      var kind = className(d);
      call(kind === "StandardDoor" ? "standardUnlock" : kind === "SwingDoor" ? "swingUnlock" : "doorUnlock", d);
      n++;
    });
    tell("Unlocked " + n + " doors");
  }
  function collectAll() {
    collectQueue = alive("Notebook").filter(function (n) { return !(call("collected", n) & 1); });
    var n = collectQueue.length;
    setOpen(false);
    say(n ? "Collecting " + n + " notebooks" : "No notebooks left", "#fff", 2000);
  }
  function step(value, list) { return list[(list.indexOf(value) + 1) % list.length]; }

  function toggle(id, label) {
    return { label: label + (cheat.on[id] ? ": ON" : ": off"), on: !!cheat.on[id], run: function () { cheat.on[id] = !cheat.on[id]; keep(); } };
  }
  function button(label, run) { return { label: label, on: false, run: run }; }
  function cycle(key, label, values, after) {
    return { label: label + ": " + cheat[key] + "x", on: cheat[key] !== 1, run: function () { cheat[key] = step(cheat[key], values); keep(); if (after) after(cheat[key]); } };
  }
  function godItem() {
    return { label: "God mode" + (opts.god ? ": ON" : ": off"), on: opts.god, run: function () { opts.god = !opts.god; try { localStorage.setItem("pd-god", opts.god ? "1" : "0"); } catch (e) {} } };
  }

  function itemList() {
    if (lists.items) return lists.items;
    var seen = {};
    lists.items = [];
    findAll("ItemObject").forEach(function (item) {
      var name = readString(call("getName", item)) || "Item";
      if (seen[name]) return;
      seen[name] = 1;
      lists.items.push(button(name.slice(0, 28), function () {
        var manager = alive("ItemManager")[0];
        if (!manager) return tell("No inventory yet");
        call("setItem", manager, item, i32(manager + 0x30));
        tell("Gave " + name);
      }));
    });
    return lists.items;
  }
  function spawnList() {
    if (lists.spawn) return lists.spawn;
    var seen = {};
    lists.spawn = [];
    findAll("NPC").forEach(function (prefab) {
      var name = readString(call("getName", call("getGameObject", prefab)));
      if (name.indexOf("(Clone)") >= 0 || (call("activeIn", call("getGameObject", prefab)) & 1) || seen[name]) return;
      seen[name] = 1;
      lists.spawn.push(button("Spawn " + name.slice(0, 22), function () {
        if (!level || !level.ec) return tell("No floor yet");
        var room = pickRoom(level.ec, function () { return true; }, function () { return true; });
        var cell = call("safeCell", room), pos = tmp();
        w32(pos, u32(cell + 0x0c)); w32(pos + 4, u32(cell + 0x10));
        call("spawnNPC", level.ec, prefab, pos);
        tell("Spawned " + name);
      }));
    });
    return lists.spawn;
  }

  function entries() {
    if (tab === 0) return [
      godItem(), cycle("speed", "Speed", [1, 1.5, 2, 3, 4, 5]), toggle("noclip", "Noclip"), toggle("run", "Always run"), toggle("stam", "Infinite stamina"),
      toggle("nodet", "No detention"), toggle("mirror", "Mirror world"),
      button("Teleport to notebook", function () { goTo("Notebook", "notebooks"); }),
      button("Teleport to elevator", function () { goTo("Elevator", "elevator"); })
    ];
    if (tab === 1) return [
      godItem(), toggle("freeze", "Freeze everyone"), toggle("follow", "Everyone follows you"), toggle("hear", "Baldi always knows"),
      cycle("size", "Size", [1, 1.5, 2, 3, 0.5]),
      button("Despawn Baldi", function () { despawn(true); }),
      button("Despawn ALL", function () { despawn(false); })
    ];
    if (tab === 2) return [
      button("Collect every notebook", collectAll),
      button("Unlock all doors", unlockAll),
      button("Stop events", function () { if (level && level.ec) { call("stopEvents", level.ec); tell("Events stopped"); } }),
      button("Instant win (next floor)", function () { if (!level || !level.manager) return tell("No floor yet"); var m = level.manager; setOpen(false); call("nextLevel", m); }),
      cycle("gspeed", "Game speed", [1, 1.5, 2, 3, 0.5]),
      cycle("vol", "Game volume", [1, 0.5, 0.25, 0], function (v) { call("volume", v); }),
      button("SAFE MODE: all cheats off", function () { cheat.on = {}; cheat.speed = cheat.size = cheat.gspeed = cheat.vol = 1; opts.god = false; try { localStorage.setItem("pd-god", "0"); } catch (e) {} call("volume", 1); keep(); tell("Every cheat is off"); })
    ];
    if (tab === 3) return itemList();
    if (tab === 4) return spawnList();
    return [toggle("fps", "FPS"), toggle("coords", "Coordinates"), toggle("nbs", "Notebooks left"), toggle("bdist", "Baldi distance")];
  }

  function render() {
    if (!ui) return;
    dirty = false;
    var list = open ? entries() : [];
    var per = COLS * ROWS, pages = Math.max(1, Math.ceil(list.length / per));
    page = (page % pages + pages) % pages;
    [ui.back, ui.title, ui.prev, ui.pageText, ui.next, ui.close].concat(ui.tabs).forEach(function (b) { show(b, open); });
    show(ui.button, !open);
    ui.slots.forEach(function (slotBox, i) {
      var item = list[page * per + i];
      show(slotBox, !!item);
      slotBox.fn = item ? item.run : null;
      if (item) paintBox(slotBox, item.label, item.on ? ON : OFF);
    });
    if (!open) return;
    ui.tabs.forEach(function (t, i) { paintBox(t, TABS[i], i === tab ? ON : OFF); });
    paintBox(ui.title, note && performance.now() < noteUntil ? note : "Principal's Day cheats", ACCENT);
    paintBox(ui.pageText, (page + 1) + "/" + pages, DARK);
  }

  function press(x, y) {
    if (!ui) return;
    var all = open ? ui.slots.concat(ui.tabs, [ui.prev, ui.next, ui.close]) : [ui.button];
    for (var i = 0; i < all.length; i++) {
      var b = all[i];
      if (b.shown && Math.abs(x - b.x) <= b.w / 2 && Math.abs(y - b.y) <= b.h / 2) {
        if (b === ui.button) setOpen(true); else if (b.fn) b.fn();
        dirty = true;
        return;
      }
    }
  }

  var held = {}, clip = null;
  ["keydown", "keyup"].forEach(function (type) {
    window.addEventListener(type, function (e) { held[e.code] = type === "keydown"; }, true);
  });
  window.addEventListener("blur", function () { held = {}; });
  function noclip(mv) {
    if (!cheat.on.noclip) {
      if (clip) { call("colliderEnabled", clip.cc, 1); call("syncTransforms"); clip = null; }
      return;
    }
    var entity = u32(mv + 0x14), cc = u32(mv + 0x10);
    if (!entity || !cc) return;
    var tr = call("getTransform", entity), p = vec("getPosition", tr);
    if (!clip || clip.cc !== cc) clip = { cc: cc, y: p[1], set: null, bad: 0, teleport: false };
    call("colliderEnabled", cc, 0);
    if (clip.set && Math.hypot(p[0] - clip.set[0], p[2] - clip.set[2]) > 0.75 && ++clip.bad > 8) clip.teleport = true;
    var forward = (held.KeyW || held.ArrowUp ? 1 : 0) - (held.KeyS || held.ArrowDown ? 1 : 0);
    var side = (held.KeyD || held.ArrowRight ? 1 : 0) - (held.KeyA || held.ArrowLeft ? 1 : 0);
    var up = (held.KeyE || held.Space ? 1 : 0) - (held.KeyQ ? 1 : 0);
    var look = vec("getForward", tr), flat = Math.hypot(look[0], look[2]) || 1, fx = look[0] / flat, fz = look[2] / flat;
    var fast = held.ShiftLeft || held.ShiftRight || cheat.on.run;
    var speed = (walkBase ? (fast ? walkBase.run : walkBase.walk) : 16) * cheat.speed, dt = call("deltaTime");
    var mx = fx * forward + fz * side, mz = fz * forward - fx * side, length = Math.hypot(mx, mz);
    if (length > 0) { mx = mx / length * speed * dt; mz = mz / length * speed * dt; }
    clip.y += up * speed * 0.6 * dt;
    var to = [p[0] + mx, clip.y, p[2] + mz];
    if (clip.teleport) call("teleport", entity, floats(to)); else call("setPosition", tr, floats(to));
    clip.set = to;
  }

  function effects(pm, now) {
    var mv = u32(pm + 0x18);
    if (mv) {
      if (!walkBase || walkBase.mv !== mv) walkBase = { mv: mv, walk: rf(mv + 0x70), run: rf(mv + 0x74), dirty: false };
      if (cheat.speed !== 1 || cheat.on.run) {
        wf(mv + 0x70, (cheat.on.run ? walkBase.run : walkBase.walk) * cheat.speed);
        wf(mv + 0x74, walkBase.run * cheat.speed);
        walkBase.dirty = true;
      } else if (walkBase.dirty) { wf(mv + 0x70, walkBase.walk); wf(mv + 0x74, walkBase.run); walkBase.dirty = false; }
      if (cheat.on.stam) wf(mv + 0x78, rf(mv + 0x84));
      noclip(mv);
    }
    var canvas = document.getElementById("unity-canvas"), flip = cheat.on.mirror && !open ? "scaleX(-1)" : "";
    if (canvas && canvas.style.transform !== flip) canvas.style.transform = flip;
    if (collectQueue.length && now > collectAt) { collectAt = now + 300; var nb = collectQueue.shift(); if ((call("activeIn", call("getGameObject", nb)) & 1) && !(call("collected", nb) & 1)) call("clicked", nb, 0); }
    if (cheat.gspeed !== 1 && !open) { var ts = call("getTimeScale"); if (ts > 0.01 && Math.abs(ts - cheat.gspeed) > 0.01) call("setTimeScale", cheat.gspeed); }
    if (now - effectAt < 600) return;
    effectAt = now;
    if (cheat.vol !== 1) call("volume", cheat.vol);
    var frozen = !!cheat.on.freeze;
    if (frozen || wasFrozen) { characters().forEach(function (c) { call("setFrozen", call("getEntity", c), frozen ? 1 : 0); }); wasFrozen = frozen; }
    if (cheat.size !== 1 || sizedOn) { sizedOn = cheat.size !== 1; characters().forEach(function (c) { call("localScale", call("getTransform", c), floats([cheat.size, cheat.size, cheat.size])); }); }
    var follow = cheat.on.follow && now - followAt > 700, hear = cheat.on.hear && now - hearAt > 3000;
    if (follow || hear) {
      var you = positionOf(pm);
      characters().forEach(function (c) { if (follow || className(c) === "Baldi") call("findPath", call("getNavigator", c), floats(you)); });
      if (follow) followAt = now;
      if (hear) hearAt = now;
    }
  }

  function info(pm, now) {
    frames++;
    if (now - fpsAt < 500) return;
    fps = Math.round(frames * 1000 / (now - fpsAt));
    frames = 0;
    fpsAt = now;
    var parts = [], on = cheat.on;
    if (on.fps) parts.push("FPS " + fps);
    if (on.coords) { var p = positionOf(pm); parts.push("X " + p[0].toFixed(0) + " Z " + p[2].toFixed(0)); }
    if (on.nbs) parts.push("Notebooks left " + alive("Notebook").filter(function (n) { return !(call("collected", n) & 1); }).length);
    if (on.bdist) { var b = characters().filter(function (c) { return className(c) === "Baldi"; })[0]; if (b) parts.push("Baldi " + Math.round(dist(positionOf(b), positionOf(pm)) / 10) + " tiles"); }
    show(ui.info, parts.length > 0 && !open);
    if (parts.length) paintBox(ui.info, parts.join("  "), [0, 0, 0, 0.55]);
    if (open && note && now >= noteUntil) { note = ""; dirty = true; }
  }

  var menuBroken = false, menuErrors = 0;
  function menuFrame(pm) {
    if (menuBroken) return;
    try {
      var now = performance.now();
      if (ui && ui.pm !== pm) { ui = null; clip = null; if (open) { open = false; showCursor(false); call("setTimeScale", 1); } }
      if (!ui) { build(); ui.pm = pm; }
      if (ui.W !== call("screenW") || ui.H !== call("screenH")) { setOpen(false); active(ui.root, false); build(); ui.pm = pm; }
      while (clicks.length) { var c = clicks.shift(); press(c[0], c[1]); }
      if (!ui) return;
      if (level && level.ec) { level.pm = pm; effects(pm, now); }
      if (!ui) return;
      info(pm, now);
      if (dirty) render();
    } catch (e) {
      console.error("[PrincipalsDay] cheat menu: " + why(e));
      menuBroken = ++menuErrors >= 8;
      try { if (open) setOpen(false); if (ui) active(ui.root, false); } catch (x) {}
      ui = null;
      open = false;
      clicks = [];
    }
  }
  function menuHide() {
    try { if (open) setOpen(false); if (ui) active(ui.root, false); } catch (e) {}
    ui = null;
    open = false;
    collectQueue = [];
    walkBase = null;
    clip = null;
    wasFrozen = false;
  }

  function inGame() { return ui && !menuBroken && performance.now() - lastTick < 600; }
  function spotOf(e) {
    var canvas = document.getElementById("unity-canvas");
    if (!canvas) return null;
    var r = canvas.getBoundingClientRect(), t = e.changedTouches ? e.changedTouches[0] : e;
    return [(t.clientX - r.left) / r.width * ui.W, (1 - (t.clientY - r.top) / r.height) * ui.H];
  }
  var touchedAt = 0, swallowing = false;
  ["touchstart", "touchmove", "touchend", "touchcancel", "mousedown", "mouseup", "mousemove", "pointerdown", "pointerup", "click", "wheel"].forEach(function (type) {
    window.addEventListener(type, function (e) {
      if (!inGame()) return;
      var spot = type === "wheel" || type === "touchcancel" ? null : spotOf(e);
      var b = ui.button, onButton = !!spot && Math.abs(spot[0] - b.x) <= b.w / 2 && Math.abs(spot[1] - b.y) <= b.h / 2;
      var down = type === "touchstart" || type === "mousedown";
      if (down) swallowing = onButton || open;
      if (!open && !onButton && !swallowing) return;
      e.stopImmediatePropagation();
      if (e.cancelable && type.indexOf("touch") === 0) e.preventDefault();
      if (!down || !spot) return;
      if (type === "touchstart") touchedAt = performance.now();
      else if (performance.now() - touchedAt < 700) return;
      clicks.push(spot);
    }, { capture: true, passive: false });
  });
  window.addEventListener("keydown", function (e) {
    if (!inGame()) return;
    if (e.shiftKey && e.code === "Digit6") { e.preventDefault(); e.stopImmediatePropagation(); clicks.push(open ? [ui.close.x, ui.close.y] : [ui.button.x, ui.button.y]); return; }
    if (open && e.code === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); clicks.push([ui.close.x, ui.close.y]); }
  }, true);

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
    20224: function (self) { return !himFor(self) && !opts.god && !cheat.on.nodet; },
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
        if (!broken[id]) { broken[id] = 1; console.error("[PrincipalsDay] hook " + id + ": " + why(e)); }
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
