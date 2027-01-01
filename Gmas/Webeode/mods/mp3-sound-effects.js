(function () {
  var SR = 22050;
  var SPEED = 311.576;
  var LEVEL_NAME = 'MP3 SFX Song';

  var INST = { 448: 72, 603: 67, 604: 72, 605: 79, 606: 84, 455: 72, 456: 79, 590: 67, 449: 79, 450: 84, 4130: 60, 4133: 64, 4131: 72, 3925: 66, 3927: 72, 14219: 72, 5983: 60, 5513: 79, 3937: 40 };
  var DRUMS = [14186, 14181, 3879, 3919, 3858];
  var PALETTE = Object.keys(INST).map(Number).concat(DRUMS);
  function cutFor(id) { return INST[id] ? 0.8 : 0.45; }

  function engine(INST, DRUMS) {
    var SR = 22050, N = 2048, H = 512, B = 110, FPS = 86.1328;
  function fft(re, im) {
      var n = re.length, i, j = 0, k, bit, len;
      for (i = 1; i < n; i++) {
        for (bit = n >> 1; j & bit; bit >>= 1) j ^= bit;
        j ^= bit;
        if (i < j) { var a = re[i]; re[i] = re[j]; re[j] = a; a = im[i]; im[i] = im[j]; im[j] = a; }
      }
      for (len = 2; len <= n; len <<= 1) {
        var ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
        for (i = 0; i < n; i += len) {
          var cr = 1, ci = 0;
          for (k = 0; k < len / 2; k++) {
            var x = i + k, y = x + len / 2;
            var tr = re[y] * cr - im[y] * ci, ti = re[y] * ci + im[y] * cr;
            re[y] = re[x] - tr; im[y] = im[x] - ti; re[x] += tr; im[x] += ti;
            var nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
          }
        }
      }
    }
    var win = new Float64Array(N), bands = [], b, i;
    for (i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (N - 1));
    var lo = 12 * Math.log2(50 / 440), hi = 12 * Math.log2(10000 / 440), edge = [];
    for (i = 0; i < B + 2; i++) edge.push(440 * Math.pow(2, (lo + (hi - lo) * i / (B + 1)) / 12));
    for (b = 0; b < B; b++) {
      var list = [], sum = 0;
      for (i = 0; i <= N / 2; i++) {
        var f = i * SR / N, w = Math.min((f - edge[b]) / (edge[b + 1] - edge[b]), (edge[b + 2] - f) / (edge[b + 2] - edge[b + 1]));
        if (w > 0) { list.push([i, w]); sum += w; }
      }
      bands.push(sum < 0.001 ? [[Math.round(edge[b + 1] * N / SR), 1]] : list);
    }

    function spec(x, limit) {
      var T = Math.floor((x.length + N / 2) / H);
      if (limit) T = Math.min(T, limit);
      var out = new Float32Array(T * B), re = new Float64Array(N), im = new Float64Array(N);
      for (var t = 0; t < T; t++) {
        var i, s = t * H - N / 2;
        for (i = 0; i < N; i++) { re[i] = s + i >= 0 && s + i < x.length ? x[s + i] * win[i] : 0; im[i] = 0; }
        fft(re, im);
        for (var b = 0; b < B; b++) {
          var e = 0, q = bands[b];
          for (i = 0; i < q.length; i++) { var k = q[i][0]; e += q[i][1] * (re[k] * re[k] + im[k] * im[k]); }
          out[t * B + b] = Math.sqrt(e);
        }
      }
      return out;
    }

    function resample(sound, semi) {
      var a = sound.data, r = Math.pow(2, semi / 12) * sound.rate / SR, k = Math.max(1, Math.round(r)), n = Math.floor(a.length / r), out = new Float32Array(n);
      for (var i = 0; i < n; i++) {
        var p = i * r, j = Math.floor(p), v = 0;
        if (k === 1) v = a[j] + ((a[j + 1] || 0) - a[j]) * (p - j);
        else { for (var m = 0; m < k; m++) v += a[j + m - (k >> 1)] || 0; v /= k; }
        out[i] = v;
      }
      return out;
    }

    function notes(F, O) {
      var T = F.length, out = [], t, p, maxO = 0, maxD = 1e-9, D = [];
      for (t = 0; t < T; t++) {
        D.push(new Float32Array(88));
        for (p = 0; p < 88; p++) {
          if (O[t][p] > maxO) maxO = O[t][p];
          if (t > 1) D[t][p] = Math.max(0, F[t][p] - Math.max(F[t - 1][p], F[t - 2][p]));
          if (D[t][p] > maxD) maxD = D[t][p];
        }
      }
      for (t = 0; t < T; t++) for (p = 0; p < 88; p++) D[t][p] = Math.max(O[t][p], D[t][p] * maxO / maxD);
      for (t = 1; t < T - 1; t++) for (p = 0; p < 88; p++) {
        var v = D[t][p];
        if (v < 0.25 || v <= D[t - 1][p] || v < D[t + 1][p]) continue;
        var k = t + 1, miss = 0;
        while (k < T && miss < 11) { miss = F[k][p] < 0.2 ? miss + 1 : 0; k++; }
        if (k - miss - t > 5) out.push({ t: t / FPS, midi: p + 21 });
      }
      return out;
    }

    function arrange(x, sounds, F, O, progress) {
      var X = spec(x), T = X.length / B, dur = x.length / SR, mean = 0, i, t, b;
      for (i = 0; i < X.length; i++) mean += X[i];
      mean = mean / X.length * 0.02 + 1e-9;
      var found = notes(F, O).filter(function (n) { return n.t < dur - 0.1; }), flux = [0], acts = [], cache = {};
      for (t = 1; t < T; t++) { var s = 0; for (b = 0; b < B; b++) s += Math.max(0, X[t * B + b] - X[(t - 1) * B + b]); flux.push(s); }
      function template(id, semi) {
        var key = id + ':' + semi;
        if (!cache[key]) {
          var q = spec(resample(sounds[id], semi), 70), sum = 1e-6;
          for (var i = 0; i < q.length; i++) sum += q[i];
          cache[key] = { q: q, sum: sum };
        }
        return cache[key];
      }
      function add(group, time, id, semi) {
        var at = Math.round(time * SR / H);
        if (sounds[id] && at < T) { var m = template(id, semi); acts.push({ group: group, t: time, at: at, id: id, semi: semi, q: m.q, sum: m.sum, g: 0.02 }); }
      }
      found.forEach(function (n, g) {
        Object.keys(INST).forEach(function (id) { var semi = n.midi - INST[id]; if (semi >= -24 && semi <= 12) add(g, n.t, Number(id), semi); });
      });
      for (t = 21; t < T - 21; t++) {
        var near = flux.slice(t - 20, t + 20).sort(function (a, b) { return a - b; }), mid = near[near.length >> 1];
        if (flux[t] > 1.5 * mid && flux[t] >= flux[t - 1] && flux[t] > flux[t + 1]) DRUMS.forEach(function (id) { add('d' + t, t * H / SR, id, 0); });
      }
      var step = 0, steps = 52;
      function solve(times) {
        for (var n = 0; n < times; n++) {
          var Y = new Float32Array(X.length).fill(mean), i, e, j, o;
          for (i = 0; i < acts.length; i++) { e = acts[i]; o = e.at * B; var l = Math.min(e.q.length, Y.length - o); for (j = 0; j < l; j++) Y[o + j] += e.g * e.q[j]; }
          for (i = 0; i < Y.length; i++) Y[i] = X[i] / Y[i];
          for (i = 0; i < acts.length; i++) { e = acts[i]; o = e.at * B; var c = 0, z = Math.min(e.q.length, Y.length - o); for (j = 0; j < z; j++) c += Y[o + j] * e.q[j]; e.g = Math.min(2, e.g * c / e.sum); }
          if (progress) progress(++step / steps);
        }
      }
      solve(12);
      var best = {};
      acts.forEach(function (e) { var k = best[e.group]; if (!k || e.g * e.sum > k.g * k.sum) best[e.group] = e; });
      acts = Object.keys(best).map(function (k) { return best[k]; });
      solve(25);
      acts.sort(function (a, b) { return b.g * b.sum - a.g * a.sum; });
      var total = acts.reduce(function (a, e) { return a + e.g * e.sum; }, 0), run = 0;
      acts = acts.filter(function (e) { var keep = run < total * 0.96; run += e.g * e.sum; return keep; });
      solve(15);
      var tail = Math.min(1.5, dur * 0.2);
      return acts.map(function (e) {
        var fade = e.t > dur - tail ? Math.max(0.15, (dur - e.t) / tail) : 1;
        return { id: e.id, t: e.t, speed: e.semi, vol: Math.round(e.g * fade * 1000) / 1000 };
      }).filter(function (e) { return e.vol >= 0.01; }).sort(function (a, b) { return a.t - b.t; });
    }

    function listen(tf, model, x, progress) {
      var WIN = 43844, OV = 7680, HOP = WIN - OV, pad = new Float32Array(x.length + OV / 2), F = [], O = [], at = 0;
      pad.set(x, OV / 2);
      var want = Math.floor(x.length * 86 / SR);
      function next() {
        if (at >= pad.length) return Promise.resolve({ F: F.slice(0, want), O: O.slice(0, want) });
        var part = new Float32Array(WIN);
        part.set(pad.subarray(at, Math.min(pad.length, at + WIN)));
        var input = tf.tensor3d(part, [1, WIN, 1]), res = model.execute(input, ['Identity_1', 'Identity_2']);
        return Promise.all([res[0].array(), res[1].array()]).then(function (r) {
          input.dispose(); res[0].dispose(); res[1].dispose();
          F = F.concat(r[0][0].slice(15, -15));
          O = O.concat(r[1][0].slice(15, -15));
          at += HOP;
          if (progress) progress(Math.min(1, at / pad.length));
          return next();
        });
      }
      return next();
    }
    return { spec: spec, notes: notes, arrange: arrange, listen: listen };
  }

  var TF = 'https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@3.21.0/dist/tf.min.js';
  var TFW = 'https://cdn.jsdelivr.net/npm/@tensorflow/tfjs-backend-wasm@3.21.0/dist/';
  var MODEL = 'https://cdn.jsdelivr.net/npm/@spotify/basic-pitch@1.0.1/model/model.json';

  function workerMain(engine, TF, TFW, MODEL, INST, DRUMS) {
    self.onmessage = function (m) {
      var e = engine(INST, DRUMS), x = m.data.samples;
      Promise.resolve().then(function () {
        importScripts(TF, TFW + 'tf-backend-wasm.min.js');
        tf.wasm.setWasmPaths(TFW);
        return tf.setBackend('wasm').then(function (ok) { if (!ok) return tf.setBackend('cpu'); }, function () { return tf.setBackend('cpu'); });
      }).then(function () { return tf.ready(); }).then(function () { return tf.loadGraphModel(MODEL); }).then(function (model) {
        return e.listen(tf, model, x, function (f) { self.postMessage({ stage: 'Listening for notes ', f: f }); });
      }).then(function (r) {
        self.postMessage({ events: e.arrange(x, m.data.sounds, r.F, r.O, function (f) { self.postMessage({ stage: 'Picking GD sounds ', f: f }); }) });
      }).catch(function (err) { self.postMessage({ error: String(err && err.message || err) }); });
    };
  }

  function match(samples, sounds, progress) {
    var code = '(' + workerMain + ')(' + engine + ',' + [TF, TFW, MODEL, INST, DRUMS].map(function (v) { return JSON.stringify(v); }).join(',') + ');';
    var url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' })), worker = new Worker(url);
    return new Promise(function (resolve, reject) {
      worker.onmessage = function (m) {
        if (m.data.error) reject(new Error(m.data.error));
        else if (m.data.events) resolve(m.data.events);
        else if (progress) progress(m.data.stage, m.data.f);
      };
      worker.onerror = function (err) { reject(new Error(err.message || 'The note finder could not start.')); };
      worker.postMessage({ samples: samples, sounds: sounds });
    }).finally(function () { worker.terminate(); URL.revokeObjectURL(url); });
  }

  function levelString(events, duration) {
    var parts = ['kA4,0,kA2,0,kA3,0'];
    var lane = 0, last = -1;
    events.forEach(function (ev) {
      lane = ev.t === last ? lane + 1 : 0;
      last = ev.t;
      var x = Math.round((ev.t * SPEED + 30) * 100) / 100;
      parts.push('1,3602,2,' + x + ',3,' + (195 + lane * 30) + ',36,1,392,' + ev.id + ',406,' + ev.vol + (ev.speed ? ',404,' + ev.speed : '') + ',433,1');
    });
    parts.push('1,1,2,' + Math.round(duration * SPEED + 400) + ',3,795');
    return parts.join(';') + ';';
  }

  function render(ctx, events, buffers, duration) {
    var rate = ctx.sampleRate, out = ctx.createBuffer(2, Math.ceil((duration + 1) * rate), rate), peak = 0, c, i;
    for (c = 0; c < 2; c++) {
      var mix = out.getChannelData(c);
      events.forEach(function (ev) {
        var buf = buffers[ev.id];
        if (!buf) return;
        var d = buf.getChannelData(Math.min(c, buf.numberOfChannels - 1)), step = Math.pow(2, (ev.speed || 0) / 12) * buf.sampleRate / rate;
        var at = Math.round(ev.t * rate), n = Math.min(mix.length - at, Math.floor((d.length - 1) / step));
        for (var k = 0; k < n; k++) { var p = k * step, j = p | 0; mix[at + k] += (d[j] + (d[j + 1] - d[j]) * (p - j)) * ev.vol; }
      });
      for (i = 0; i < mix.length; i++) peak = Math.max(peak, Math.abs(mix[i]));
    }
    var level = Math.min(2, 0.9 / (peak || 1));
    events.forEach(function (ev) { ev.vol = Math.min(2, Math.round(ev.vol * level * 1000) / 1000); });
    for (c = 0; c < 2; c++) { var ch = out.getChannelData(c); for (i = 0; i < ch.length; i++) ch[i] *= level; }
    return out;
  }

  function gzip(bytes, mode) {
    var stream = new Blob([bytes]).stream().pipeThrough(mode === 'un' ? new DecompressionStream('gzip') : new CompressionStream('gzip'));
    return new Response(stream).arrayBuffer().then(function (b) { return new Uint8Array(b); });
  }

  function ascii(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i += 32768) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768));
    return s;
  }

  function toB64(bytes) { return btoa(ascii(bytes)).replace(/\+/g, '-').replace(/\//g, '_'); }

  function fromB64(text) {
    var s = atob(text.replace(/-/g, '+').replace(/_/g, '/').replace(/[^A-Za-z0-9+\/=]/g, ''));
    var out = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }

  function xor(bytes) {
    var out = new Uint8Array(bytes.length);
    for (var i = 0; i < bytes.length; i++) out[i] = bytes[i] ^ 11;
    return out;
  }

  function decodeSave(bytes) {
    var head = ascii(bytes.subarray(0, 5));
    if (head.indexOf('<?xml') === 0 || head.indexOf('<plis') === 0) return Promise.resolve({ xml: new TextDecoder().decode(bytes), kind: 'plain' });
    if (bytes[0] === 31 && bytes[1] === 139) return gzip(bytes, 'un').then(function (b) { return { xml: new TextDecoder().decode(b), kind: 'gzip' }; });
    var text = ascii(xor(bytes)).split('\0')[0];
    return gzip(fromB64(text), 'un').then(function (b) { return { xml: new TextDecoder().decode(b), kind: 'gd' }; });
  }

  function encodeSave(xml, kind) {
    var data = new TextEncoder().encode(xml);
    if (kind === 'plain') return Promise.resolve(data);
    return gzip(data).then(function (z) {
      if (kind === 'gzip') return z;
      return xor(new TextEncoder().encode(toB64(z)));
    });
  }

  function addLevel(xml, data) {
    if (!xml) xml = '<?xml version="1.0"?><plist version="1.0" gjver="2.0"><dict><k>LLM_01</k><d><k>_isArr</k><t /></d><k>LLM_02</k><i>35</i></dict></plist>';
    var doc = new DOMParser().parseFromString(xml, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('Could not read your created levels, so nothing was changed.');
    var root = doc.documentElement.firstElementChild;
    var kids = Array.prototype.slice.call(root.children), list = null, i;
    for (i = 0; i < kids.length; i++) if (kids[i].textContent === 'LLM_01') list = kids[i + 1];
    if (!list) {
      var key = doc.createElement('k'); key.textContent = 'LLM_01';
      list = doc.createElement('d');
      list.appendChild(doc.createElement('k')).textContent = '_isArr';
      list.appendChild(doc.createElement('t'));
      root.appendChild(key); root.appendChild(list);
    }
    var items = Array.prototype.slice.call(list.children), levels = [];
    for (i = 0; i + 1 < items.length; i += 2) {
      if (!/^k_\d+$/.test(items[i].textContent)) continue;
      var dict = items[i + 1], f = dict.children, mine = false;
      for (var j = 0; j + 1 < f.length; j += 2) if (f[j].textContent === 'k2' && f[j + 1].textContent === LEVEL_NAME) mine = true;
      if (!mine) levels.push(dict);
      list.removeChild(items[i]); list.removeChild(dict);
    }
    var level = doc.createElement('d');
    function put(k, tag, val) {
      level.appendChild(doc.createElement('k')).textContent = k;
      var el = level.appendChild(doc.createElement(tag));
      if (val !== undefined) el.textContent = val;
    }
    put('kCEK', 'i', 4);
    put('k2', 's', LEVEL_NAME);
    put('k4', 's', data);
    put('k5', 's', 'Player');
    put('k13', 't');
    put('k21', 'i', 2);
    put('k16', 'i', 1);
    put('k50', 'i', 45);
    put('k47', 't');
    levels.unshift(level);
    levels.forEach(function (d, n) {
      list.appendChild(doc.createElement('k')).textContent = 'k_' + n;
      list.appendChild(d);
    });
    return new XMLSerializer().serializeToString(doc);
  }

  var core = { SR: SR, match: match, engine: engine, inst: INST, drums: DRUMS, levelString: levelString, render: render, cutFor: cutFor };

  function downloadSfx(id) {
    var url = 'https://geometrydashfiles.b-cdn.net/sfx/s' + id + '.ogg';
    var tries = [url].concat((window.__gdProxyBases || []).map(function (base) { return base + encodeURIComponent(url); }));
    function attempt(n) {
      if (n >= tries.length) return Promise.reject(new Error('Could not download sound effect ' + id + '.'));
      return fetch(tries[n]).then(function (r) {
        if (!r.ok) throw new Error('bad');
        return r.arrayBuffer();
      }).then(function (b) {
        var u = new Uint8Array(b);
        if (u[0] !== 79 || u[1] !== 103) throw new Error('bad');
        return u;
      }).catch(function () { return attempt(n + 1); });
    }
    return attempt(0);
  }

  function shorten(ctx, full, length) {
    var out = ctx.createBuffer(full.numberOfChannels, length, full.sampleRate), fade = Math.min(length, Math.floor(full.sampleRate * 0.06));
    for (var c = 0; c < full.numberOfChannels; c++) {
      var d = out.getChannelData(c);
      d.set(full.getChannelData(c).subarray(0, length));
      for (var i = 0; i < fade; i++) d[length - 1 - i] *= i / fade;
    }
    return out;
  }

  function supplySounds(api) {
    var cache = {};
    function buffer(ctx, id) {
      if (!cache[id]) {
        cache[id] = api.store.get('sfx:' + id).then(function (saved) { return saved || downloadSfx(id); })
          .then(function (bytes) { return ctx.decodeAudioData(bytes.slice().buffer); })
          .then(function (b) { cache[id].ready = b; return b; });
        cache[id].catch(function () { delete cache[id]; });
      }
      return cache[id];
    }
    var timer = setInterval(function () {
      var audio = window.Module && window.Module.__gdAudio;
      if (!audio || !audio.soundNew) return;
      clearInterval(timer);
      var original = audio.soundNew;
      audio.soundNew = function (path, isStream) {
        var match = /(?:^|[\\\/])s(\d+)\.ogg$/i.exec(String(path));
        var ctx = match && this.ensure();
        if (!ctx) return original.call(this, path, isStream);
        var id = this.next++, sound = { id: id, buf: null, len: 0, state: 0, path: path }, number = match[1];
        this.sounds[id] = sound;
        function ready(full) {
          var length = Math.min(full.length, Math.floor(full.sampleRate * cutFor(number)));
          var b = shorten(ctx, full, length);
          sound.buf = b;
          sound.len = Math.round(b.duration * 1000);
          sound.state = 1;
          var queued = sound.onready;
          sound.onready = null;
          if (queued) queued.forEach(function (fn) { fn(); });
        }
        var pending = buffer(ctx, number);
        if (pending.ready) ready(pending.ready);
        else pending.then(ready, function () { sound.state = 2; });
        return id;
      };
      api.store.get('used').then(function (ids) {
        var ctx = audio.ensure();
        (ids || []).forEach(function (id) { buffer(ctx, id).catch(function () {}); });
      });
    }, 100);
  }

  Webeode.define({
    id: 'mp3-sound-effects',
    name: 'MP3 To Sound Effects',
    version: '6.1.0',
    core: core,
    run: supplySounds,
    open: function (api, box) {
      var state = { result: null, playing: null, busy: false };
      var line = document.createElement('div');
      line.className = 'wbd-line';
      var fileInput = document.createElement('input');
      fileInput.type = 'file';
      fileInput.accept = 'audio/*,.mp3';
      var statusEl = document.createElement('div');
      statusEl.className = 'wbd-empty';
      function button(label, onClick) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'wbd-btn';
        b.textContent = label;
        b.addEventListener('click', onClick);
        line.appendChild(b);
        return b;
      }
      line.appendChild(fileInput);
      var buildBtn = button('Build from song', build);
      var playBtn = button('Preview', preview);
      var levelBtn = button('Make level with SFX triggers', makeLevel);
      playBtn.disabled = levelBtn.disabled = true;
      box.appendChild(line);
      box.appendChild(statusEl);

      function say(text, bad) {
        statusEl.textContent = text;
        statusEl.style.color = bad ? '#ff8a8a' : '#9be39b';
      }
      say('Pick a song, then click Build from song.');

      function context() {
        var a = window.Module && window.Module.__gdAudio;
        var ctx = a && a.ensure ? a.ensure() : null;
        if (!ctx) throw new Error('Game audio is not ready yet.');
        ctx.resume().catch(function () {});
        return ctx;
      }

      function toMono(buffer) {
        var off = new OfflineAudioContext(1, Math.ceil(buffer.duration * SR), SR);
        var src = off.createBufferSource();
        src.buffer = buffer;
        src.connect(off.destination);
        src.start();
        return off.startRendering().then(function (b) { return b.getChannelData(0); });
      }

      function fetchAll(ids) {
        var files = {}, next = 0, done = 0;
        function worker() {
          if (next >= ids.length) return Promise.resolve();
          var id = ids[next++];
          return api.store.get('sfx:' + id).then(function (saved) {
            return saved || downloadSfx(id).then(function (b) {
              return api.store.set('sfx:' + id, b).then(function () { return b; });
            });
          }).then(function (b) {
            files[id] = b; done++;
            say('Reading sound effects ' + done + ' / ' + ids.length);
          }, function () {}).then(worker);
        }
        var pool = [];
        for (var i = 0; i < 12; i++) pool.push(worker());
        return Promise.all(pool).then(function () {
          if (done < ids.length * 0.9) throw new Error('Too many sound effects failed to download. Try again.');
          return files;
        });
      }

      function build() {
        var file = fileInput.files && fileInput.files[0];
        if (!file || state.busy) return say(file ? 'Still working.' : 'Pick a song first.', true);
        state.busy = true; buildBtn.disabled = true; playBtn.disabled = levelBtn.disabled = true;
        var ctx, duration, samples, events, files, buffers = {};
        say('Reading the song...');
        Promise.resolve().then(function () {
          ctx = context();
          return file.arrayBuffer();
        }).then(function (b) { return ctx.decodeAudioData(b); }).then(function (song) {
          duration = song.duration;
          return toMono(song);
        }).then(function (m) {
          samples = m;
          return fetchAll(PALETTE);
        }).then(function (f) {
          files = f;
          return Promise.all(Object.keys(files).map(function (id) {
            return ctx.decodeAudioData(files[id].slice().buffer).then(function (b) { buffers[id] = shorten(ctx, b, Math.min(b.length, Math.floor(b.sampleRate * cutFor(id)))); }, function () {});
          }));
        }).then(function () {
          var sounds = {};
          Object.keys(buffers).forEach(function (id) {
            var b = buffers[id], data = new Float32Array(b.length);
            for (var c = 0; c < b.numberOfChannels; c++) { var d = b.getChannelData(c); for (var i = 0; i < d.length; i++) data[i] += d[i] / b.numberOfChannels; }
            sounds[id] = { rate: b.sampleRate, data: data };
          });
          say('Loading the note finder...');
          return match(samples, sounds, function (stage, f) { say(stage + Math.round(f * 100) + '%'); });
        }).then(function (ev) {
          events = ev;
          if (!events.length) throw new Error('That song came out silent.');
          var used = {};
          events.forEach(function (e) { if (files[e.id]) used[e.id] = files[e.id]; });
          files = used;
          say('Building the preview...');
          return render(ctx, events, buffers, duration);
        }).then(function (audio) {
          state.result = { events: events, files: files, duration: duration, audio: audio };
          playBtn.disabled = levelBtn.disabled = false;
          say('Done: ' + events.length + ' SFX triggers using ' + Object.keys(files).length + ' sound effects. Preview it, then make the level.');
        }).catch(function (err) {
          say(err && err.message || 'Something went wrong.', true);
        }).then(function () { state.busy = false; buildBtn.disabled = false; });
      }

      function preview() {
        if (state.playing) { state.playing.stop(); state.playing = null; playBtn.textContent = 'Preview'; return; }
        var ctx = context(), src = ctx.createBufferSource();
        src.buffer = state.result.audio;
        src.connect(ctx.destination);
        src.onended = function () { if (state.playing === src) { state.playing = null; playBtn.textContent = 'Preview'; } };
        src.start();
        state.playing = src;
        playBtn.textContent = 'Stop';
      }

      function idbPut(entries) {
        return new Promise(function (resolve, reject) {
          var req = indexedDB.open('gdwasm_saves', 1);
          req.onupgradeneeded = function () { if (!req.result.objectStoreNames.contains('files')) req.result.createObjectStore('files'); };
          req.onerror = function () { reject(req.error); };
          req.onsuccess = function () {
            var db = req.result, tx = db.transaction('files', 'readwrite');
            entries.forEach(function (e) { tx.objectStore('files').put(e[1], e[0]); });
            tx.oncomplete = function () { db.close(); resolve(); };
            tx.onerror = tx.onabort = function () { db.close(); reject(tx.error); };
          };
        });
      }

      function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

      function makeLevel() {
        if (!state.result || state.busy) return;
        var fs = window.Module && window.Module.FS;
        if (!fs) return say('The game is not ready yet.', true);
        state.busy = true; levelBtn.disabled = true;
        say('Saving the game first...');
        var res = state.result, mod = window.Module, path = '/AppData/CCLocalLevels.dat';
        try { if (mod._gd_request_save) mod._gd_request_save(); } catch (e) {}
        wait(2000).then(function () {
          window.__gdProgressMutation = true;
          window.__gdSkipBeforeUnloadSave = true;
          if (mod._gd_autosave_set) mod._gd_autosave_set(0);
          var old = null;
          try { old = fs.readFile(path); } catch (e) {}
          return old && old.length ? decodeSave(old) : { xml: '', kind: 'gd' };
        }).then(function (save) {
          say('Placing ' + res.events.length + ' SFX triggers...');
          return gzip(new TextEncoder().encode(levelString(res.events, res.duration))).then(function (z) {
            return encodeSave(addLevel(save.xml, toB64(z)), save.kind);
          });
        }).then(function (bytes) {
          try { fs.mkdir('/AppData'); } catch (e) {}
          var entries = [['AppData/CCLocalLevels.dat', bytes]];
          fs.writeFile(path, bytes);
          Object.keys(res.files).forEach(function (id) {
            fs.writeFile('/AppData/s' + id + '.ogg', res.files[id]);
            entries.push(['AppData/s' + id + '.ogg', res.files[id]]);
            ['/Resources', '/Resources/sfx'].forEach(function (dir) { try { fs.mkdir(dir); } catch (e) {} });
            fs.writeFile('/Resources/sfx/s' + id + '.ogg', res.files[id]);
            entries.push(['sfx/s' + id + '.ogg', res.files[id]]);
          });
          return api.store.set('used', Object.keys(res.files)).then(function () { return idbPut(entries); });
        }).then(function () {
          say('Done. Reloading. Open Create, then your levels, then ' + LEVEL_NAME + '.');
          return wait(2500);
        }).then(function () { location.reload(); }).catch(function (err) {
          window.__gdProgressMutation = false;
          window.__gdSkipBeforeUnloadSave = false;
          if (mod._gd_autosave_set) mod._gd_autosave_set(1);
          state.busy = false; levelBtn.disabled = false;
          say(err && err.message || 'Could not make the level.', true);
        });
      }
    }
  });
})();
