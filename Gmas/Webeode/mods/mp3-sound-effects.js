(function () {
  var SR = 22050, N = 2048, H = 512, B = 72, T = 8, D = B * T, STEP = 4, VOICES = 5, MAXSFX = 450;
  var SPEED = 311.576;
  var LEVEL_NAME = 'MP3 SFX Song';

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

  var LEAD = 14219, LEAD_NOTE = 72, KICK = 14186, SNARE = 14181, HAT = 3858;
  function cutFor(id) { return Number(id) === LEAD ? 0.4 : CUT; }
  var CUT = 0.45, HOP = 1024, SIZE = 4096;

  function spectra(x) {
    var frames = Math.floor(x.length / HOP) + 1, out = [], win = new Float64Array(SIZE), re = new Float64Array(SIZE), im = new Float64Array(SIZE), i, n;
    for (i = 0; i < SIZE; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / SIZE);
    for (n = 0; n < frames; n++) {
      var start = n * HOP - SIZE / 2;
      for (i = 0; i < SIZE; i++) { var s = start + i; re[i] = s >= 0 && s < x.length ? x[s] * win[i] : 0; im[i] = 0; }
      fft(re, im);
      var mag = new Float32Array(SIZE / 2);
      for (i = 0; i < SIZE / 2; i++) mag[i] = Math.sqrt(re[i] * re[i] + im[i] * im[i]) / (SIZE / 4);
      out.push(mag);
    }
    return out;
  }

  function range(midi, h) {
    var f = 440 * Math.pow(2, (midi - 69) / 12) * h, bin = SIZE / SR;
    var lo = Math.max(1, Math.round(f * 0.975 * bin)), hi = Math.min(SIZE / 2 - 1, Math.round(f * 1.025 * bin));
    return [lo, Math.max(lo, hi)];
  }

  function peakIn(mag, r) {
    var m = 0;
    for (var i = r[0]; i <= r[1]; i++) if (mag[i] > m) m = mag[i];
    return m;
  }

  function pitches(mag) {
    var work = mag.slice(0), found = [], first = 0;
    for (var v = 0; v < 3; v++) {
      var best = -1, bestS = 0;
      for (var midi = 36; midi <= 96; midi++) {
        var sal = 0, top = 0, base = 0;
        for (var h = 1; h <= 6; h++) {
          var p = peakIn(work, range(midi, h));
          if (h === 1) base = p;
          if (p > top) top = p;
          sal += p * Math.pow(0.75, h - 1);
        }
        if (base < top * 0.25) continue;
        if (sal > bestS) { bestS = sal; best = midi; }
      }
      if (best < 0 || bestS < first * 0.35) break;
      if (!v) first = bestS;
      found.push({ midi: best, sal: bestS });
      for (var k = 1; k <= 8; k++) {
        var r = range(best, k);
        for (var i = r[0]; i <= r[1]; i++) work[i] *= 0.1;
      }
    }
    return found;
  }

  function speedFor(midi) {
    var s = midi - LEAD_NOTE;
    while (s > 12) s -= 12;
    while (s < -12) s += 12;
    return s;
  }

  function percentile(list, q) {
    var c = list.slice().sort(function (a, b) { return a - b; });
    return c[Math.floor((c.length - 1) * q)] || 0;
  }

  function flux(spec, fromHz, toHz) {
    var lo = Math.floor(fromHz * SIZE / SR), hi = Math.min(SIZE / 2, Math.ceil(toHz * SIZE / SR)), out = [0];
    for (var n = 1; n < spec.length; n++) {
      var s = 0;
      for (var i = lo; i < hi; i++) s += Math.max(0, spec[n][i] - spec[n - 1][i]);
      out.push(s);
    }
    return out;
  }

  function hits(values, id, vol, gap) {
    var mean = values.reduce(function (a, b) { return a + b; }, 0) / (values.length || 1);
    var dev = Math.sqrt(values.reduce(function (a, b) { return a + (b - mean) * (b - mean); }, 0) / (values.length || 1));
    var out = [], last = -9;
    for (var n = 1; n < values.length - 1; n++) {
      var t = n * HOP / SR;
      if (values[n] > mean + 1.6 * dev && values[n] >= values[n - 1] && values[n] >= values[n + 1] && t - last >= gap) {
        out.push({ id: id, t: t, vol: vol });
        last = t;
      }
    }
    return out;
  }

  function match(samples, progress) {
    var spec = spectra(samples), steps = [], n = 0;
    return new Promise(function (resolve, reject) {
      function chunk() {
        try {
          var end = Math.min(spec.length, n + 120);
          for (; n < end; n += 2) steps.push({ t: n * HOP / SR, notes: pitches(spec[n]) });
          if (progress) progress(Math.min(1, n / spec.length));
          if (n < spec.length) return setTimeout(chunk, 0);
          var all = [];
          steps.forEach(function (s) { if (s.notes.length) all.push(s.notes[0].sal); });
          var ref = percentile(all, 0.9), events = [], lastLead = null, lastBass = null, leadAt = -9, bassAt = -9;
          steps.forEach(function (s) {
            var notes = s.notes.filter(function (note) { return note.sal >= ref * 0.15; });
            if (!notes.length) { lastLead = null; lastBass = null; return; }
            var lead = notes.reduce(function (a, b) { return b.midi > a.midi && b.sal > a.sal * 0.5 ? b : a; }, notes[0]);
            var bass = notes.reduce(function (a, b) { return b.midi < a.midi ? b : a; }, notes[0]);
            var loud = Math.sqrt(Math.min(1, lead.sal / ref));
            if (lead.midi !== lastLead || s.t - leadAt > 0.55) {
              events.push({ id: LEAD, t: s.t, vol: Math.round(Math.max(0.04, loud * 0.11) * 100) / 100, speed: speedFor(lead.midi), midi: lead.midi });
              leadAt = s.t;
            }
            lastLead = lead.midi;
            if (bass.midi < lead.midi - 4 && bass.midi < 60) {
              if (bass.midi !== lastBass || s.t - bassAt > 0.8) {
                events.push({ id: LEAD, t: s.t, vol: Math.round(Math.max(0.04, Math.sqrt(Math.min(1, bass.sal / ref)) * 0.09) * 100) / 100, speed: Math.max(-24, speedFor(bass.midi) - 12), midi: bass.midi });
                bassAt = s.t;
              }
              lastBass = bass.midi;
            } else lastBass = null;
          });
          events = events.concat(hits(flux(spec, 30, 150), KICK, 0.2, 0.2), hits(flux(spec, 1500, 4000), SNARE, 0.1, 0.3), hits(flux(spec, 7000, 11000), HAT, 0.03, 0.14));
          events.sort(function (a, b) { return a.t - b.t; });
          resolve(events);
        } catch (err) { reject(err); }
      }
      chunk();
    });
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

  function render(ctxClass, events, buffers, duration) {
    var off = new ctxClass(2, Math.ceil((duration + 1) * 44100), 44100);
    var out = off.createDynamicsCompressor();
    out.threshold.value = -8; out.ratio.value = 8;
    out.connect(off.destination);
    events.forEach(function (ev) {
      var buf = buffers[ev.id];
      if (!buf) return;
      var src = off.createBufferSource(), gain = off.createGain();
      src.buffer = buf;
      if (ev.speed) src.playbackRate.value = Math.pow(2, ev.speed / 12);
      gain.gain.setValueAtTime(0, ev.t);
      gain.gain.linearRampToValueAtTime(ev.vol, ev.t + 0.005);
      src.connect(gain); gain.connect(out);
      src.start(ev.t);
    });
    return off.startRendering();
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

  var core = { SR: SR, match: match, levelString: levelString, cut: CUT };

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
    version: '5.0.0',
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
        var ctx, duration, samples, events, files;
        say('Reading the song...');
        Promise.resolve().then(function () {
          ctx = context();
          return file.arrayBuffer();
        }).then(function (b) { return ctx.decodeAudioData(b); }).then(function (song) {
          duration = song.duration;
          return toMono(song);
        }).then(function (m) {
          samples = m;
          return match(samples, function (f) { say('Matching your song ' + Math.round(f * 100) + '%'); });
        }).then(function (ev) {
          events = ev;
          if (!events.length) throw new Error('That song came out silent.');
          var ids = Object.keys(events.reduce(function (o, e) { o[e.id] = 1; return o; }, {})).map(Number);
          return fetchAll(ids);
        }).then(function (f) {
          files = f;
          say('Building the preview...');
          var buffers = {};
          return Promise.all(Object.keys(files).map(function (id) {
            return ctx.decodeAudioData(files[id].slice().buffer).then(function (b) { buffers[id] = shorten(ctx, b, Math.min(b.length, Math.floor(b.sampleRate * cutFor(id)))); }, function () {});
          })).then(function () { return render(OfflineAudioContext, events, buffers, duration); });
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
