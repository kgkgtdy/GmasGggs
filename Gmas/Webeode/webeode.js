(function () {
  'use strict';
  if (window.Webeode) return;

  var BASE = 'https://raw.githubusercontent.com/kgkgtdy/GmasGggs/cfd2e1cdef258e517181eab2dbc2b251b74d29dd/Gmas/Webeode/';
  var MP3_MOD_URL = BASE + 'mods/mp3-sound-effects.js';
  var DB_NAME = 'webeode';
  var DB_VERSION = 1;
  var STORE = 'kv';
  var MODS_KEY = 'mods';
  var POLL_MS = 500;

  var panel = null;
  var statusEl = null;
  var listEl = null;
  var loaded = {};

  function openDb() {
    return new Promise(function (resolve, reject) {
      var req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = function () {
        if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }

  function run(mode, fn) {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE, mode);
        var req = fn(tx.objectStore(STORE));
        tx.oncomplete = function () { db.close(); resolve(req ? req.result : undefined); };
        tx.onerror = tx.onabort = function () { db.close(); reject(tx.error || new Error('storage failed')); };
      });
    });
  }

  var kv = {
    get: function (key) { return run('readonly', function (s) { return s.get(key); }); },
    set: function (key, value) { return run('readwrite', function (s) { return s.put(value, key); }); },
    del: function (key) { return run('readwrite', function (s) { return s.delete(key); }); }
  };

  function setStatus(message, isError) {
    if (!statusEl) return;
    statusEl.textContent = message;
    statusEl.style.color = isError ? '#ff8a8a' : '#9be39b';
  }

  function evalMod(text) {
    var defined = null;
    var host = {
      define: function (def) {
        if (def && typeof def.id === 'string') defined = def;
      }
    };
    new Function('Webeode', text)(host);
    return defined;
  }

  function makeApi(def) {
    var prefix = 'data:' + def.id + ':';
    return {
      id: def.id,
      audio: function () { return window.Module && window.Module.__gdAudio; },
      whenAudioReady: function (fn) {
        var timer = setInterval(function () {
          var audio = window.Module && window.Module.__gdAudio;
          if (audio && audio.sounds && Object.keys(audio.sounds).length) {
            clearInterval(timer);
            fn(audio);
          }
        }, POLL_MS);
      },
      store: {
        get: function (key) { return kv.get(prefix + key); },
        set: function (key, value) { return kv.set(prefix + key, value); },
        del: function (key) { return kv.del(prefix + key); }
      }
    };
  }

  function runMod(def) {
    if (loaded[def.id]) return;
    loaded[def.id] = true;
    try {
      if (typeof def.run === 'function') def.run(makeApi(def));
    } catch (err) {
      console.error('[Webeode] ' + def.id + ' failed', err);
    }
  }

  function listMods() {
    return kv.get(MODS_KEY).then(function (mods) { return mods || []; });
  }

  function saveMods(mods) {
    return kv.set(MODS_KEY, mods);
  }

  function installSource(text, sourceLabel) {
    var def;
    try {
      def = evalMod(text);
    } catch (err) {
      return Promise.reject(new Error('That file is not a valid Webeode mod (' + err.message + ').'));
    }
    if (!def) return Promise.reject(new Error('That file does not call Webeode.define.'));
    return listMods().then(function (mods) {
      var entry = { id: def.id, name: def.name || def.id, version: def.version || '1.0.0', enabled: true };
      var next = mods.filter(function (m) { return m.id !== def.id; });
      next.push(entry);
      return kv.set('src:' + def.id, text).then(function () { return saveMods(next); }).then(function () {
        setStatus(entry.name + ' installed from ' + sourceLabel + '. Reload the page to run it.');
        renderList();
        return entry;
      });
    });
  }

  function removeMod(id) {
    return listMods().then(function (mods) {
      return saveMods(mods.filter(function (m) { return m.id !== id; }));
    }).then(function () {
      return kv.del('src:' + id);
    }).then(function () {
      setStatus('Removed. Reload the page to fully clear it.');
      renderList();
    });
  }

  function toggleMod(id) {
    return listMods().then(function (mods) {
      mods.forEach(function (m) { if (m.id === id) m.enabled = !m.enabled; });
      return saveMods(mods);
    }).then(function () {
      setStatus('Saved. Reload the page to apply.');
      renderList();
    });
  }

  function openMod(id) {
    kv.get('src:' + id).then(function (text) {
      var def = evalMod(text);
      var box = panel.querySelector('#wbdModBox');
      box.innerHTML = '';
      if (def && typeof def.open === 'function') {
        def.open(makeApi(def), box);
      } else {
        box.textContent = 'This mod has no panel.';
      }
    }).catch(function (err) { setStatus(err.message, true); });
  }

  function button(label, onClick, extra) {
    var b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.className = 'wbd-btn' + (extra ? ' ' + extra : '');
    b.addEventListener('click', onClick);
    return b;
  }

  function renderList() {
    if (!listEl) return;
    listMods().then(function (mods) {
      listEl.innerHTML = '';
      if (!mods.length) {
        var none = document.createElement('div');
        none.className = 'wbd-empty';
        none.textContent = 'No mods installed yet.';
        listEl.appendChild(none);
        return;
      }
      mods.forEach(function (m) {
        var row = document.createElement('div');
        row.className = 'wbd-row';
        var info = document.createElement('div');
        info.className = 'wbd-info';
        info.textContent = m.name + '  v' + m.version + (m.enabled ? '' : '  (disabled)');
        row.appendChild(info);
        var actions = document.createElement('div');
        actions.className = 'wbd-actions';
        actions.appendChild(button('Open', function () { openMod(m.id); }));
        actions.appendChild(button(m.enabled ? 'Disable' : 'Enable', function () { toggleMod(m.id); }));
        actions.appendChild(button('Remove', function () {
          if (confirm('Remove ' + m.name + '?')) removeMod(m.id);
        }, 'wbd-danger'));
        row.appendChild(actions);
        listEl.appendChild(row);
      });
    });
  }

  function readFileText(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = function () { reject(reader.error); };
      reader.readAsText(file);
    });
  }

  function installBundledMp3() {
    setStatus('Downloading MP3 To Sound Effects...');
    fetch(MP3_MOD_URL, { cache: 'no-cache' })
      .then(function (res) {
        if (!res.ok) throw new Error('Download failed (' + res.status + ').');
        return res.text();
      })
      .then(function (text) { return installSource(text, 'the Webeode repo'); })
      .catch(function (err) { setStatus(err.message, true); });
  }

  function buildPanel() {
    var style = document.createElement('style');
    style.textContent =
      '#wbdPanel{position:fixed;inset:0;z-index:200;display:none;align-items:center;justify-content:center;background:rgba(0,0,0,.55);font:13px/1.45 system-ui,sans-serif;color:#e8e8ee}' +
      '#wbdPanel.wbd-open{display:flex}' +
      '#wbdCard{width:min(520px,94vw);max-height:84vh;overflow:auto;box-sizing:border-box;padding:18px;background:#16171d;border:1px solid #33343d;border-radius:12px;box-shadow:0 12px 40px #000a}' +
      '#wbdHead{display:flex;align-items:center;justify-content:space-between;margin-bottom:12px}' +
      '#wbdHead h2{margin:0;font-size:18px;font-weight:700;letter-spacing:.2px}' +
      '.wbd-sub{margin:14px 0 6px;color:#9aa0b4;font-size:12px}' +
      '.wbd-row{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;background:#1e2028;border-radius:8px;margin-bottom:6px}' +
      '.wbd-info{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
      '.wbd-actions{display:flex;gap:6px;flex-shrink:0}' +
      '.wbd-btn{font:inherit;padding:6px 10px;border-radius:7px;border:1px solid #454856;background:#272a34;color:#eef;cursor:pointer}' +
      '.wbd-btn:hover{background:#31343f}' +
      '.wbd-danger{border-color:#6b3434;color:#ffb4b4}' +
      '.wbd-empty{color:#8a8fa3;padding:6px 2px}' +
      '#wbdStatus{min-height:18px;margin-top:10px;font-size:12px}' +
      '#wbdModBox{margin-top:8px}' +
      '#wbdModBox input[type=file],#wbdModBox input[type=text]{font:inherit;color:#e8e8ee;margin:4px 0;max-width:100%}' +
      '#wbdModBox input[type=text]{padding:6px 8px;background:#1e2028;border:1px solid #454856;border-radius:7px;width:100%;box-sizing:border-box}' +
      '.wbd-line{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:6px 0}';
    document.head.appendChild(style);

    panel = document.createElement('div');
    panel.id = 'wbdPanel';
    var card = document.createElement('div');
    card.id = 'wbdCard';
    var head = document.createElement('div');
    head.id = 'wbdHead';
    var title = document.createElement('h2');
    title.textContent = 'Webeode';
    var close = button('Close', function () { closePanel(); });
    head.appendChild(title);
    head.appendChild(close);
    card.appendChild(head);

    var modsTitle = document.createElement('div');
    modsTitle.className = 'wbd-sub';
    modsTitle.textContent = 'Installed mods';
    card.appendChild(modsTitle);

    listEl = document.createElement('div');
    card.appendChild(listEl);

    var installTitle = document.createElement('div');
    installTitle.className = 'wbd-sub';
    installTitle.textContent = 'Install';
    card.appendChild(installTitle);

    var line = document.createElement('div');
    line.className = 'wbd-line';
    var fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = '.js,.webeode,text/javascript';
    fileInput.addEventListener('change', function () {
      var file = fileInput.files && fileInput.files[0];
      fileInput.value = '';
      if (!file) return;
      readFileText(file)
        .then(function (text) { return installSource(text, file.name); })
        .catch(function (err) { setStatus(err.message, true); });
    });
    line.appendChild(fileInput);
    card.appendChild(line);

    var bundled = button('Install MP3 To Sound Effects', function () { installBundledMp3(); });
    card.appendChild(bundled);

    var modBox = document.createElement('div');
    modBox.id = 'wbdModBox';
    card.appendChild(modBox);

    statusEl = document.createElement('div');
    statusEl.id = 'wbdStatus';
    card.appendChild(statusEl);

    panel.appendChild(card);
    panel.addEventListener('click', function (event) {
      if (event.target === panel) closePanel();
    });
    document.body.appendChild(panel);
  }

  function openPanel() {
    if (!panel) buildPanel();
    panel.classList.add('wbd-open');
    renderList();
  }

  function closePanel() {
    if (panel) panel.classList.remove('wbd-open');
  }

  function attachButton() {
    var bar = document.querySelector('#gdUtilityMenu .gdMenuButtons');
    if (!bar || bar.querySelector('[data-webeode]')) return;
    var b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('data-webeode', '');
    b.textContent = 'Webeode';
    b.addEventListener('click', function (event) {
      event.stopPropagation();
      openPanel();
    });
    bar.appendChild(b);
  }

  function refreshBundled() {
    return listMods().then(function (mods) {
      var has = mods.filter(function (m) { return m.id === 'mp3-sound-effects'; })[0];
      if (!has || has.version === '6.0.0') return;
      return fetch(MP3_MOD_URL).then(function (res) {
        if (!res.ok) throw new Error('update failed');
        return res.text();
      }).then(function (text) {
        has.version = '6.0.0';
        return kv.set('src:' + has.id, text).then(function () { return saveMods(mods); });
      });
    }).catch(function (err) {
      console.error('[Webeode] could not update the bundled mod', err);
    });
  }

  function boot() {
    refreshBundled().then(listMods).then(function (mods) {
      mods.forEach(function (m) {
        if (!m.enabled) return;
        kv.get('src:' + m.id).then(function (text) {
          if (!text) return;
          var def = evalMod(text);
          if (def) runMod(def);
        }).catch(function (err) {
          console.error('[Webeode] could not load ' + m.id, err);
        });
      });
    }).catch(function (err) {
      console.error('[Webeode] could not read mods', err);
    });
    setInterval(attachButton, POLL_MS);
  }

  window.Webeode = {
    version: '1.0.0',
    open: openPanel,
    close: closePanel
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
