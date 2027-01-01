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

  function features(x) {
    var bw = SR / N, bands = [], b, k, i, n;
    for (b = 0; b < B; b++) {
      var lo = 55 * Math.pow(9000 / 55, b / B), hi = 55 * Math.pow(9000 / 55, (b + 1) / B), list = [];
      for (k = 0; k <= N / 2; k++) {
        var w = (Math.min(hi, (k + 0.5) * bw) - Math.max(lo, (k - 0.5) * bw)) / bw;
        if (w > 0) list.push([k, w]);
      }
      bands.push(list);
    }
    var frames = Math.floor(x.length / H) + 1;
    var out = new Float32Array(frames * B), re = new Float64Array(N), im = new Float64Array(N), win = new Float64Array(N);
    for (i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N);
    for (n = 0; n < frames; n++) {
      var start = n * H - N / 2;
      for (i = 0; i < N; i++) { var s = start + i; re[i] = s >= 0 && s < x.length ? x[s] * win[i] : 0; im[i] = 0; }
      fft(re, im);
      for (b = 0; b < B; b++) {
        var p = 0, l = bands[b];
        for (i = 0; i < l.length; i++) { k = l[i][0]; p += l[i][1] * (re[k] * re[k] + im[k] * im[k]); }
        out[n * B + b] = Math.sqrt(p) / (N / 4);
      }
    }
    return out;
  }

  var WEIGHT = new Float32Array(B);
  for (var wb = 0; wb < B; wb++) WEIGHT[wb] = 0.7 + 0.9 * wb / B;

  function coarse(src, at, out, oat) {
    var i, n = 0;
    for (i = 0; i < 24; i++) out[oat + i] = 0;
    for (var t = 0; t < T; t++) for (var b = 0; b < B; b++) out[oat + (b / 3 | 0)] += src[at + t * B + b];
    for (i = 0; i < 24; i++) n += out[oat + i] * out[oat + i];
    n = Math.sqrt(n) || 1;
    for (i = 0; i < 24; i++) out[oat + i] /= n;
  }

  function grains(id, F) {
    var frames = F.length / B, energy = [], max = 0, i, j;
    if (frames < T) { var padded = new Float32Array(T * B); padded.set(F); F = padded; frames = T; }
    for (i = 0; i < frames; i++) {
      var e = 0;
      for (j = 0; j < B; j++) e += F[i * B + j] * F[i * B + j];
      e = Math.sqrt(e); energy.push(e); if (e > max) max = e;
    }
    if (max < 0.01) return [];
    var onset = 0, loudest = 0;
    while (onset < frames - 1 && energy[onset] <= max * 0.15) onset++;
    for (i = 0; i < frames; i++) if (energy[i] === max) { loudest = Math.max(0, i - 1); break; }
    var cand = [onset, loudest], out = [], used = [];
    for (i = onset + 12; i < frames - T; i += 16) cand.push(i);
    for (var c = 0; c < cand.length && out.length < 5; c++) {
      var s = Math.min(cand[c], frames - T);
      if (used.some(function (u) { return Math.abs(s - u) < T; })) continue;
      var g = F.slice(s * B, (s + T) * B), en = 0;
      for (j = 0; j < D; j++) en += g[j] * g[j];
      if (en < 0.0009) continue;
      used.push(s);
      out.push({ id: id, start: s, data: g });
    }
    return out;
  }

  function makeIndex(list) {
    var count = list.length, ids = new Uint16Array(count), starts = new Uint16Array(count);
    var atoms = new Float32Array(count * D), co = new Float32Array(count * 24), energy = [], i, j;
    for (i = 0; i < count; i++) {
      var e = 0;
      ids[i] = list[i].id; starts[i] = list[i].start;
      for (j = 0; j < D; j++) {
        var v = list[i].data[j] * WEIGHT[j % B];
        atoms[i * D + j] = v; e += v * v;
      }
      energy.push(Math.sqrt(e));
      coarse(atoms, i * D, co, i * 24);
    }
    energy.sort(function (a, b) { return a - b; });
    return { count: count, ids: ids, starts: starts, atoms: atoms, coarse: co, loud: energy[Math.floor(count * 0.8)] };
  }

  function matchPass(target, frames, index, allowed, progress) {
    var patches = [], p;
    for (p = 0; p < frames; p += STEP) patches.push(p);
    var est = new Float32Array((frames + T) * B), events = [], used = {};
    var S = new Float32Array(D), R = new Float32Array(D), rc = new Float32Array(24);
    var shortN = 500, topI = new Int32Array(shortN), topS = new Float32Array(shortN);
    var at = 0;
    function onePosition(p) {
      var i, j, k, total = 0;
      for (j = 0; j < D; j++) { S[j] = p * B + j < frames * B ? target[p * B + j] : 0; total += S[j] * S[j]; }
      if (total < 1e-5) return;
      for (var voice = 0; voice < VOICES; voice++) {
        var err = 0;
        for (j = 0; j < D; j++) {
          var cur = Math.sqrt(est[p * B + j]), d = S[j] - cur;
          R[j] = d > 0 ? d : 0; err += d * d;
        }
        coarse(R, 0, rc, 0);
        var filled = 0, min = 0;
        for (i = 0; i < index.count; i++) {
          if (allowed && !allowed[index.ids[i]]) continue;
          var sc = 0, co = i * 24;
          for (k = 0; k < 24; k++) sc += rc[k] * index.coarse[co + k];
          if (filled < shortN) {
            topI[filled] = i; topS[filled] = sc; filled++;
            if (filled === shortN) { min = 0; for (k = 1; k < shortN; k++) if (topS[k] < topS[min]) min = k; }
          } else if (sc > topS[min]) {
            topI[min] = i; topS[min] = sc;
            for (k = 0; k < shortN; k++) if (topS[k] < topS[min]) min = k;
          }
        }
        var bestErr = err, best = -1, bestG = 0;
        for (k = 0; k < filled; k++) {
          var a = topI[k] * D, dot = 0, aa = 0;
          for (j = 0; j < D; j++) { var av = index.atoms[a + j]; dot += R[j] * av; aa += av * av; }
          if (dot <= 0) continue;
          var g = Math.min(2, dot / aa), e = 0, g2 = g * g;
          if (g < 0.03) continue;
          for (j = 0; j < D; j++) {
            var v = index.atoms[a + j], df = S[j] - Math.sqrt(est[p * B + j] + g2 * v * v);
            e += df * df;
            if (e >= bestErr) break;
          }
          if (e < bestErr) { bestErr = e; best = topI[k]; bestG = g; }
        }
        if (best < 0 || err - bestErr < total * 0.006) break;
        var ba = best * D;
        for (j = 0; j < D; j++) { var x = bestG * index.atoms[ba + j]; est[p * B + j] += x * x; }
        var id = index.ids[best];
        used[id] = (used[id] || 0) + bestG;
        events.push({ id: id, t: p * H / SR, start: Math.round(index.starts[best] * H / SR * 1000), vol: Math.round(bestG * 100) / 100 });
      }
    }
    return new Promise(function (resolve, reject) {
      function chunk() {
        try {
          var end = Math.min(patches.length, at + 12);
          for (; at < end; at++) onePosition(patches[at]);
          if (progress) progress(at / patches.length);
          if (at < patches.length) setTimeout(chunk, 0);
          else resolve({ events: events, used: used });
        } catch (err) { reject(err); }
      }
      chunk();
    });
  }

  function match(samples, index, progress) {
    var F = features(samples), frames = F.length / B, i, energies = [];
    for (i = 0; i < frames; i++) {
      var e = 0;
      for (var b = 0; b < B; b++) { F[i * B + b] *= WEIGHT[b]; e += F[i * B + b] * F[i * B + b]; }
      energies.push(Math.sqrt(e * T));
    }
    energies.sort(function (a, b) { return a - b; });
    var scale = index.loud * 1.3 / (energies[Math.floor(frames * 0.9)] || 1);
    for (i = 0; i < F.length; i++) F[i] *= scale;
    return matchPass(F, frames, index, null, progress && function (f) { progress(f * 0.6); }).then(function (first) {
      var allowed = {};
      Object.keys(first.used).sort(function (a, b) { return first.used[b] - first.used[a]; }).slice(0, MAXSFX).forEach(function (id) { allowed[id] = true; });
      return matchPass(F, frames, index, allowed, progress && function (f) { progress(0.6 + f * 0.4); });
    }).then(function (second) { return second.events; });
  }

  function levelString(events, duration) {
    var parts = ['kA4,0,kA2,0,kA3,0'];
    var lane = 0, last = -1;
    events.forEach(function (ev) {
      lane = ev.t === last ? lane + 1 : 0;
      last = ev.t;
      var x = Math.round((ev.t * SPEED + 30) * 100) / 100;
      parts.push('1,3602,2,' + x + ',3,' + (195 + lane * 30) + ',36,1,392,' + ev.id + ',406,' + ev.vol + ',408,' + ev.start + ',410,' + (ev.start + 215) + ',433,1');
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
      gain.gain.setValueAtTime(0, ev.t);
      gain.gain.linearRampToValueAtTime(ev.vol, ev.t + 0.01);
      gain.gain.setValueAtTime(ev.vol, ev.t + 0.155);
      gain.gain.linearRampToValueAtTime(0, ev.t + 0.215);
      src.connect(gain); gain.connect(out);
      src.start(ev.t, Math.min(ev.start / 1000, Math.max(0, buf.duration - 0.02)), 0.215);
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

  var core = { SR: SR, grains: grains, makeIndex: makeIndex, match: match, features: features, levelString: levelString };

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
        function ready(b) {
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
    version: '3.1.0',
    core: core,
    run: supplySounds,
    open: function (api, box) {
      var SOUNDS = '14175 14235 14250 18741 3802 3813 14176 3800 3812 3801 3803 14174 3811 3810 3809 18740 18734 14225 14223 14220 14221 18738 14224 18742 3814 14222 3805 3804 18736 14170 14234 18733 3806 18737 14178 18735 3807 3651 14168 3646 18739 3640 3642 14169 14226 14227 14219 3648 3945 3638 14173 3654 3939 14177 3940 14242 14248 14253 3946 3650 3937 3944 3932 21358 21384 14246 3636 3943 14247 3947 3639 14218 3942 3925 3635 3927 14249 3926 14255 3948 3933 3934 3930 14217 14244 21381 14254 21377 3935 14228 21351 14258 21369 14172 21390 21387 14171 14257 21392 21394 21366 21385 21380 21376 21388 21383 21382 21373 18630 21357 14231 3808 21364 21374 21356 21378 3929 3928 3647 3941 3931 21350 3936 21367 18666 18633 18658 18647 18650 18663 14239 18656 21386 21365 21352 14240 21379 18652 18659 18660 21349 14232 21359 14233 18657 3938 18621 14245 21375 3641 14241 21361 21391 18628 14229 3721 5231 2312 20330 5265 20332 20331 5261 5260 5264 5230 5225 15914 5226 5266 7128 22852 5258 7115 7130 3500 5259 22853 5257 7131 5262 5256 2311 22754 15923 15920 15922 20336 15921 7112 20334 7126 20335 7109 7127 15919 13186 15915 20333 4997 13185 15926 22823 3513 5263 20337 18727 22729 15925 7108 7116 7110 19932 3493 5776 5229 19931 7124 5777 5780 13181 5779 3491 18728 7122 22822 19939 7111 15924 7123 7121 3501 606 7129 595 593 456 594 605 4866 19938 596 4867 592 457 454 533 7114 3492 534 7118 590 604 7120 531 532 588 455 602 450 587 453 4868 603 530 7119 591 449 7117 598 597 5227 5781 589 3512 19930 22810 447 23995 448 20694 12888 624 19937 19933 19925 446 12887 24443 7113 13182 13183 18729 13184 18725 19927 19942 22825 24445 22824 12890 24444 23994 571 18726 5228 569 12893 568 19941 4251 567 570 15917 12895 487 19926 12898 24447 24448 12889 12899 24446 24369 19940 22826 486 15916 12894 2851 12897 19943 9691 20611 19924 15918 617 623 485 19929 19928 619 5778 12886 620 618 622 6139 12856 12896 19935 484 634 12892 483 4326 24463 23985 4313 621 4314 6135 19936 23984 23785 616 614 4312 4325 633 615 24464 24465 12891 2853 613 19934 8218 24402 4252 7125 635 4253 20614 13187 6137 8217 6138 20608 20612 6140 8219 12855 24401 24400 24351 2303 488 6134 24368 6133 9643 4227 24350 20646 636 20607 4254 24353 24449 24450 2305 6141 20609 24352 20606 9641 20613 6131 20976 4250 2302 24451 16789 16790 4169 2304 4168 4176 4175 18146 4173 4177 4174 4225 4166 4165 4172 4224 4167 16788 4170 18462 6132 4171 18147 16792 17934 9640 3876 3878 3865 18705 18686 18687 3880 18681 18692 3879 18696 3870 3872 3875 3873 3871 3867 18680 3869 14186 3881 18698 18684 18719 18675 18678 3920 3868 18714 18715 3910 18676 3915 18708 3914 18685 18683 18677 3913 18682 3862 18707 3877 3916 3921 3917 3820 3923 3922 3919 3850 3831 3912 3826 3821 3824 3918 3911 3852 3866 3832 3851 3924 18747 3825 3863 3854 3819 3853 3818 3883 3901 3828 3859 3882 3823 3815 3817 3903 3884 3900 18679 18690 18718 3849 18697 3829 14181 18693 3856 3907 3909 18691 3827 3874 3833 3822 3834 18717 3830 3816 3860 3908 18689 18674 18706 3905 18702 3902 3906 14183 3904 18756 18688 18752 18695 18751 14184 18704 18694 18700 18703 18701 14180 3893 18754 18755 18748 18716 3887 3886 3897 3891 3898 3885 18744 3894 3895 3892 3861 3845 3846 3855 3848 3888 3864 3890 3899 3889 3847 3858 3857 3896 18758 18757 18749 18746 18750 18745 14103 14102 18710 18753 18713 18712 14096 18711 18709 14104 14105 14182 14086 18699 14185 14087 14088 14095 14098 14091 14089 14085 14099 14092 14106 14090 14094 3960 3957 3950 3958 14100 3959 3838 3955 3836 14093 3839 3951 3842 3949 3840 3961 3837 3963 3962 3841 3956 3952 14101 3844 3835 3953 3954 14097 3843 3663 3714 3687 3657 3678 3672 3712 3708 3666 18605 3681 3711'.split(' ').map(Number);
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
          if (done < ids.length * 0.7) throw new Error('Too many sound effects failed to download. Try again.');
          return files;
        });
      }

      var library = null;
      function loadLibrary(ctx) {
        if (library) return Promise.resolve(library);
        return fetchAll(SOUNDS).then(function (files) {
          var ids = Object.keys(files), list = [], at = 0;
          function next() {
            if (at >= ids.length) {
              if (!list.length) throw new Error('No sound effects could be read.');
              library = makeIndex(list);
              return library;
            }
            var id = ids[at++];
            if (at % 20 === 0) say('Listening to sound effects ' + at + ' / ' + ids.length);
            return ctx.decodeAudioData(files[id].slice().buffer).then(toMono).then(function (m) {
              list.push.apply(list, grains(Number(id), features(m)));
            }, function () {}).then(next);
          }
          return next();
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
          return loadLibrary(ctx);
        }).then(function (index) {
          return match(samples, index, function (f) { say('Matching your song ' + Math.round(f * 100) + '%'); });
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
            return ctx.decodeAudioData(files[id].slice().buffer).then(function (b) { buffers[id] = b; }, function () {});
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
