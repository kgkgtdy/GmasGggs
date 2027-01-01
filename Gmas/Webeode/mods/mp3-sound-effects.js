Webeode.define({
  id: 'mp3-sound-effects',
  name: 'MP3 To Sound Effects',
  version: '1.0.0',
  run: function (api) {
    var originals = {};
    var decodedCache = {};

    function baseName(name) {
      return String(name).replace(/^.*[\\/]/, '').toLowerCase();
    }

    function matches(audio, sound) {
      var found = [];
      var sounds = audio.sounds || {};
      Object.keys(sounds).forEach(function (id) {
        var s = sounds[id];
        if (s && typeof s.name === 'string' && baseName(s.name) === sound) found.push(s);
      });
      return found;
    }

    function decode(audio, assignment) {
      if (decodedCache[assignment.id]) return Promise.resolve(decodedCache[assignment.id]);
      return audio.ctx.decodeAudioData(assignment.bytes.slice(0)).then(function (buffer) {
        decodedCache[assignment.id] = buffer;
        return buffer;
      });
    }

    function applyAssignment(audio, assignment) {
      var targets = matches(audio, assignment.sound);
      if (!targets.length) return Promise.resolve(false);
      return decode(audio, assignment).then(function (buffer) {
        targets.forEach(function (s) {
          if (!(assignment.sound in originals)) originals[assignment.sound] = [];
          if (originals[assignment.sound].indexOf(s) === -1) {
            originals[assignment.sound].push(s);
            s.__webeodeOriginal = s.buf;
          }
          s.buf = buffer;
          s.__webeodeAssignment = assignment.id;
        });
        return true;
      });
    }

    function restore(sound) {
      var list = originals[sound] || [];
      list.forEach(function (s) {
        if (s.__webeodeOriginal !== undefined) s.buf = s.__webeodeOriginal;
        delete s.__webeodeAssignment;
      });
      delete originals[sound];
    }

    function loadAll() {
      return api.store.get('assignments').then(function (list) { return list || []; });
    }

    api.whenAudioReady(function (audio) {
      var running = false;
      setInterval(function () {
        if (running) return;
        running = true;
        loadAll().then(function (list) {
          return Promise.all(list.map(function (a) {
            var targets = matches(audio, a.sound);
            var unapplied = targets.some(function (s) { return s.__webeodeAssignment !== a.id; });
            return unapplied ? applyAssignment(audio, a).catch(function (err) {
              console.error('[MP3 To Sound Effects] could not apply ' + a.sound, err);
            }) : null;
          }));
        }).finally(function () { running = false; });
      }, 1000);
    });

    api.mp3 = {
      restore: restore,
      apply: function (audio, assignment) { return applyAssignment(audio, assignment); },
      load: loadAll,
      baseName: baseName
    };
    window.__webeodeMp3 = api.mp3;
  },
  open: function (api, box) {
    if (!window.__webeodeMp3) {
      box.textContent = 'Enable this mod and reload the page to use it.';
      return;
    }

    function el(tag, text, cls) {
      var e = document.createElement(tag);
      if (text !== undefined) e.textContent = text;
      if (cls) e.className = cls;
      return e;
    }

    function btn(label, onClick, cls) {
      var b = el('button', label, 'wbd-btn' + (cls ? ' ' + cls : ''));
      b.type = 'button';
      b.addEventListener('click', onClick);
      return b;
    }

    var status = el('div', '', 'wbd-line');
    var nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.placeholder = 'Sound effect name, like playsound_01.ogg';
    var datalist = document.createElement('datalist');
    datalist.id = 'wbdSfxNames';
    nameInput.setAttribute('list', 'wbdSfxNames');
    var fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = '.mp3,audio/mpeg';
    var listBox = el('div');

    function setStatus(text, isError) {
      status.textContent = text;
      status.style.color = isError ? '#ff8a8a' : '#9be39b';
    }

    function fillNames() {
      var audio = window.Module && window.Module.__gdAudio;
      datalist.innerHTML = '';
      if (!audio || !audio.sounds) return;
      var seen = {};
      Object.keys(audio.sounds).forEach(function (id) {
        var s = audio.sounds[id];
        if (!s || typeof s.name !== 'string') return;
        var n = window.__webeodeMp3.baseName(s.name);
        if (seen[n]) return;
        seen[n] = true;
        var o = document.createElement('option');
        o.value = n;
        datalist.appendChild(o);
      });
    }

    function renderAssignments() {
      api.store.get('assignments').then(function (list) {
        list = list || [];
        listBox.innerHTML = '';
        if (!list.length) {
          listBox.appendChild(el('div', 'No sound effects replaced yet.', 'wbd-empty'));
          return;
        }
        list.forEach(function (a) {
          var row = el('div', '', 'wbd-row');
          row.appendChild(el('div', a.sound + '  <-  ' + a.source, 'wbd-info'));
          row.appendChild(btn('Remove', function () {
            var next = list.filter(function (x) { return x.id !== a.id; });
            api.store.set('assignments', next).then(function () {
              window.__webeodeMp3.restore(a.sound);
              setStatus('Removed. ' + a.sound + ' is back to the original.');
              renderAssignments();
            });
          }, 'wbd-danger'));
          listBox.appendChild(row);
        });
      });
    }

    var convert = btn('Convert and apply', function () {
      var file = fileInput.files && fileInput.files[0];
      var sound = window.__webeodeMp3.baseName(nameInput.value.trim());
      if (!file) return setStatus('Pick an MP3 file first.', true);
      if (!sound) return setStatus('Type the sound effect name to replace.', true);
      var audio = window.Module && window.Module.__gdAudio;
      if (!audio || !audio.ctx) return setStatus('Wait for the game to finish loading, then try again.', true);
      setStatus('Converting ' + file.name + '...');
      audio.ctx.resume().catch(function () {});
      file.arrayBuffer().then(function (bytes) {
        var assignment = {
          id: Date.now() + '-' + Math.floor(Math.random() * 1e6),
          sound: sound,
          source: file.name,
          bytes: bytes
        };
        return api.store.get('assignments').then(function (list) {
          list = (list || []).filter(function (x) { return x.sound !== sound; });
          list.push(assignment);
          return api.store.set('assignments', list).then(function () {
            return window.__webeodeMp3.apply(audio, assignment);
          }).then(function (applied) {
            if (!applied) {
              setStatus('Saved. "' + sound + '" is not loaded in the game yet, so it will apply when it loads.');
            } else {
              setStatus('Applied ' + file.name + ' to ' + sound + '.');
            }
            renderAssignments();
          });
        });
      }).catch(function (err) {
        setStatus('Could not convert that file: ' + err.message, true);
      });
    });

    box.appendChild(el('div', 'Pick an MP3, then type the GD sound effect it should replace.', 'wbd-empty'));
    box.appendChild(fileInput);
    box.appendChild(nameInput);
    box.appendChild(datalist);
    box.appendChild(el('div', '', 'wbd-line')).appendChild(convert);
    box.appendChild(status);
    box.appendChild(el('div', 'Replaced sound effects', 'wbd-sub'));
    box.appendChild(listBox);

    fillNames();
    renderAssignments();
  }
});
