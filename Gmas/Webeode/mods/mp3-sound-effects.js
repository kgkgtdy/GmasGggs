Webeode.define({
  id: 'mp3-sound-effects',
  name: 'MP3 To Sound Effects',
  version: '2.0.0',
  run: function (api) {
    var active = [];

    function stop() {
      active.forEach(function (src) { try { src.stop(); } catch (e) {} });
      active = [];
    }

    function lookup(audio) {
      var map = {};
      Object.keys(audio.sounds).forEach(function (id) {
        var s = audio.sounds[id];
        if (!s || !s.buf || typeof s.name !== 'string') return;
        var n = s.name.replace(/^.*[\\/]/, '').toLowerCase();
        if (!(n in map)) map[n] = s.buf;
      });
      return map;
    }

    function start() {
      var mod = window.Module;
      var audio = mod && mod.__gdAudio;
      if (!audio || !audio.ctx || !audio.sounds) return;
      api.store.get('plan').then(function (rec) {
        if (!rec || !rec.enabled || !rec.notes || !rec.notes.length) return;
        stop();
        var ctx = audio.ctx;
        ctx.resume().catch(function () {});
        var map = lookup(audio);
        var begin = ctx.currentTime + 0.05;
        rec.notes.forEach(function (n) {
          var buf = map[n.name];
          if (!buf) return;
          var src = ctx.createBufferSource();
          src.buffer = buf;
          src.playbackRate.value = n.rate;
          src.connect(ctx.destination);
          src.start(begin + n.t, 0, n.dur * n.rate);
          active.push(src);
        });
      }).catch(function (err) {
        console.error('[MP3 To Sound Effects] could not play the song', err);
      });
    }

    window.addEventListener('gd-inlevel', function () {
      if (window.gdInLevel) start();
      else stop();
    });
    if (window.gdInLevel) start();
  },
  open: function (api, box) {
    var mod = window.Module;
    var audio = mod && mod.__gdAudio;
    if (!audio || !audio.ctx || !audio.sounds) {
      box.textContent = 'Wait for the game to finish loading, then open this again.';
      return;
    }

    var ctx = audio.ctx;
    var pitchCache = new Map();
    var state = { result: null, url: null };

    var line = document.createElement('div');
    line.className = 'wbd-line';
    var fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = '.mp3,audio/mpeg';
    var statusEl = document.createElement('div');
    statusEl.className = 'wbd-empty';
    var buildBtn = button('Build from song', build);
    var playBtn = button('Play', play);
    var dlBtn = button('Download WAV', download);
    playBtn.disabled = true;
    dlBtn.disabled = true;

    function button(label, onClick) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'wbd-btn';
      b.textContent = label;
      b.addEventListener('click', onClick);
      return b;
    }

    function setStatus(text, isError) {
      statusEl.textContent = text;
      statusEl.style.color = isError ? '#ff8a8a' : '#9be39b';
    }

    function mono(buffer) {
      var out = new Float32Array(buffer.length);
      var ch = buffer.numberOfChannels;
      for (var c = 0; c < ch; c++) {
        var d = buffer.getChannelData(c);
        for (var i = 0; i < d.length; i++) out[i] += d[i] / ch;
      }
      return out;
    }

    function decimate(data, factor) {
      var n = Math.floor(data.length / factor);
      var out = new Float32Array(n);
      for (var i = 0; i < n; i++) {
        var s = 0;
        for (var j = 0; j < factor; j++) s += data[i * factor + j];
        out[i] = s / factor;
      }
      return out;
    }

    function pitchOf(data, sr) {
      var n = Math.min(data.length, Math.floor(sr * 0.1));
      if (n < 64) return 0;
      var energy = 0;
      for (var i = 0; i < n; i++) energy += data[i] * data[i];
      if (energy / n < 1e-6) return 0;
      var minLag = Math.max(2, Math.floor(sr / 1000));
      var maxLag = Math.min(Math.floor(sr / 80), n - 1);
      var best = 0;
      var bestLag = 0;
      for (var lag = minLag; lag <= maxLag; lag++) {
        var s = 0;
        for (var k = 0; k < n - lag; k++) s += data[k] * data[k + lag];
        if (s > best) {
          best = s;
          bestLag = lag;
        }
      }
      if (!bestLag || best / energy < 0.45) return 0;
      return sr / bestLag;
    }

    function fastPitch(data, sr) {
      var factor = Math.max(1, Math.floor(sr / 11025));
      var reduced = factor > 1 ? decimate(data, factor) : data;
      return pitchOf(reduced, sr / factor);
    }

    function library() {
      var seen = new Set();
      var list = [];
      Object.keys(audio.sounds).forEach(function (id) {
        var s = audio.sounds[id];
        if (!s || !s.buf || seen.has(s.buf)) return;
        if (s.buf.duration < 0.05 || s.buf.duration > 6) return;
        seen.add(s.buf);
        var p = pitchCache.get(s.buf);
        if (p === undefined) {
          p = fastPitch(mono(s.buf), s.buf.sampleRate);
          pitchCache.set(s.buf, p);
        }
        list.push({ buf: s.buf, pitch: p, name: String(s.name || id).replace(/^.*[\\/]/, '') });
      });
      return list;
    }

    function segment(song) {
      var data = mono(song);
      var sr = song.sampleRate;
      var win = 1024;
      var rms = [];
      var peak = 0;
      for (var i = 0; i + win <= data.length; i += win) {
        var e = 0;
        for (var k = 0; k < win; k++) e += data[i + k] * data[i + k];
        var r = Math.sqrt(e / win);
        rms.push(r);
        if (r > peak) peak = r;
      }
      var mean = rms.reduce(function (a, b) { return a + b; }, 0) / (rms.length || 1);
      var onsets = [];
      var minGap = Math.max(1, Math.floor(sr * 0.09 / win));
      for (var j = 2; j < rms.length; j++) {
        var rising = rms[j] > rms[j - 1] * 1.6 && rms[j] > mean * 0.6 && rms[j] > peak * 0.05;
        if (rising && (!onsets.length || j - onsets[onsets.length - 1] >= minGap)) onsets.push(j);
      }
      var segs = [];
      for (var s = 0; s < onsets.length; s++) {
        var startSample = onsets[s] * win;
        var endSample = s + 1 < onsets.length ? onsets[s + 1] * win : data.length;
        var len = Math.min(endSample - startSample, Math.floor(sr * 2));
        if (len < sr * 0.08) continue;
        var part = data.subarray(startSample, startSample + len);
        segs.push({ t: startSample / sr, dur: len / sr, pitch: fastPitch(part, sr) });
      }
      return segs;
    }

    function pick(lib, target, previous) {
      var ranked = lib.filter(function (x) {
        return target > 0 ? x.pitch > 0 : x.pitch === 0;
      });
      if (!ranked.length) ranked = lib.slice();
      ranked.sort(function (a, b) {
        var da = target > 0 && a.pitch > 0 ? Math.abs(Math.log2(a.pitch / target)) : 0;
        var db = target > 0 && b.pitch > 0 ? Math.abs(Math.log2(b.pitch / target)) : 0;
        return da - db;
      });
      for (var i = 0; i < ranked.length; i++) {
        if (ranked[i] !== previous) return ranked[i];
      }
      return ranked[0];
    }

    function render(plan, sr, duration, libSize, notes) {
      var total = Math.ceil((duration + 0.5) * sr);
      var off = new OfflineAudioContext(2, total, sr);
      plan.forEach(function (p) {
        var src = off.createBufferSource();
        src.buffer = p.buf;
        src.playbackRate.value = p.rate;
        src.connect(off.destination);
        src.start(p.t, 0, p.dur * p.rate);
      });
      return off.startRendering().then(function (buffer) {
        return { buffer: buffer, notes: notes, library: libSize, plan: plan };
      });
    }

    function build() {
      var file = fileInput.files && fileInput.files[0];
      if (!file) return setStatus('Pick an MP3 first.', true);
      buildBtn.disabled = true;
      setStatus('Reading the song...');
      ctx.resume().catch(function () {});
      file.arrayBuffer()
        .then(function (bytes) { return ctx.decodeAudioData(bytes); })
        .then(function (song) {
          setStatus('Mapping the song to the sound effect library...');
          return new Promise(function (resolve) { setTimeout(resolve, 30); }).then(function () {
            var lib = library();
            if (!lib.length) throw new Error('No sound effects are loaded in the game yet.');
            var segs = segment(song);
            if (!segs.length) throw new Error('Could not find any notes in that song.');
            var plan = [];
            var prev = null;
            segs.forEach(function (sg) {
              var chosen = pick(lib, sg.pitch, prev);
              prev = chosen;
              var rate = sg.pitch > 0 && chosen.pitch > 0 ? Math.min(4, Math.max(0.25, sg.pitch / chosen.pitch)) : 1;
              plan.push({ t: sg.t, dur: sg.dur, rate: rate, buf: chosen.buf, name: chosen.name });
            });
            return render(plan, song.sampleRate, song.duration, lib.length, plan.length);
          });
        })
        .then(function (result) {
          state.result = result;
          saveSong(result.plan);
          playBtn.disabled = false;
          dlBtn.disabled = false;
          setStatus('Done. ' + result.notes + ' notes built from ' + result.library + ' sound effects. Play it or download the WAV.');
        })
        .catch(function (err) {
          setStatus(err && err.message ? err.message : 'Something went wrong.', true);
        })
        .then(function () {
          buildBtn.disabled = false;
        });
    }

    function play() {
      if (!state.result) return;
      ctx.resume().catch(function () {});
      var src = ctx.createBufferSource();
      src.buffer = state.result.buffer;
      src.connect(ctx.destination);
      src.start();
    }

    function toWav(buffer) {
      var ch = buffer.numberOfChannels;
      var len = buffer.length;
      var sr = buffer.sampleRate;
      var out = new DataView(new ArrayBuffer(44 + len * ch * 2));
      var write = function (o, s) { for (var i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)); };
      write(0, 'RIFF');
      out.setUint32(4, 36 + len * ch * 2, true);
      write(8, 'WAVEfmt ');
      out.setUint32(16, 16, true);
      out.setUint16(20, 1, true);
      out.setUint16(22, ch, true);
      out.setUint32(24, sr, true);
      out.setUint32(28, sr * ch * 2, true);
      out.setUint16(32, ch * 2, true);
      out.setUint16(34, 16, true);
      write(36, 'data');
      out.setUint32(40, len * ch * 2, true);
      var chans = [];
      for (var c = 0; c < ch; c++) chans.push(buffer.getChannelData(c));
      var offset = 44;
      for (var i = 0; i < len; i++) {
        for (var c2 = 0; c2 < ch; c2++) {
          var v = Math.max(-1, Math.min(1, chans[c2][i]));
          out.setInt16(offset, v < 0 ? v * 32768 : v * 32767, true);
          offset += 2;
        }
      }
      return new Blob([out], { type: 'audio/wav' });
    }

    function download() {
      if (!state.result) return;
      if (state.url) URL.revokeObjectURL(state.url);
      state.url = URL.createObjectURL(toWav(state.result.buffer));
      var a = document.createElement('a');
      a.href = state.url;
      a.download = 'sound-effect-song.wav';
      document.body.appendChild(a);
      a.click();
      a.remove();
    }

    function saveSong(plan) {
      return api.store.get('plan').then(function (old) {
        var enabled = old ? !!old.enabled : true;
        return api.store.set('plan', {
          enabled: enabled,
          notes: plan.map(function (p) {
            return { t: p.t, dur: p.dur, rate: p.rate, name: p.name.toLowerCase() };
          })
        });
      }).then(function () {
        setStatus('Saved. It will play from the start of every level.');
      });
    }

    var toggle = document.createElement('label');
    var toggleBox = document.createElement('input');
    toggleBox.type = 'checkbox';
    toggleBox.checked = true;
    toggle.appendChild(toggleBox);
    toggle.appendChild(document.createTextNode(' Play it when a level starts'));
    toggleBox.addEventListener('change', function () {
      api.store.get('plan').then(function (rec) {
        if (!rec) return;
        rec.enabled = toggleBox.checked;
        return api.store.set('plan', rec);
      });
    });
    api.store.get('plan').then(function (rec) {
      if (rec) toggleBox.checked = !!rec.enabled;
    });

    line.appendChild(fileInput);
    line.appendChild(buildBtn);
    line.appendChild(playBtn);
    line.appendChild(dlBtn);
    box.appendChild(line);
    box.appendChild(toggle);
    box.appendChild(statusEl);
    setStatus('Pick a song and build it. The first build reads the whole sound effect library, so it can take a few seconds.');
  }
});
