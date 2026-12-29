(function (root) {
  function reader(b) {
    var r = { p: 0, b: b };
    r.u = function () { var x = 0, s = 0, c; do { c = b[r.p++]; x += (c & 127) * Math.pow(2, s); s += 7; } while (c & 128); return x; };
    r.name = function () { var n = r.u(); r.p += n; return String.fromCharCode.apply(null, b.subarray(r.p - n, r.p)); };
    return r;
  }
  function leb(x) { var o = []; do { var c = x % 128; x = Math.floor(x / 128); o.push(x ? c | 128 : c); } while (x); return o; }
  function sleb(x) { var o = []; for (;;) { var c = x & 127; x >>= 7; if ((x === 0 && !(c & 64)) || (x === -1 && c & 64)) { o.push(c); return o; } o.push(c | 128); } }

  function patch(bytes, slots) {
    var r = reader(bytes), sections = [];
    r.p = 8;
    while (r.p < bytes.length) {
      var id = bytes[r.p++], size = r.u();
      sections.push({ id: id, start: r.p, size: size });
      r.p += size;
    }
    function sec(id) { return sections.filter(function (s) { return s.id === id; })[0]; }
    var types = [], imported = 0, funcTypes = [], table = {}, n, i, j;

    r.p = sec(1).start; n = r.u();
    for (i = 0; i < n; i++) {
      r.p++;
      var pc = r.u(), params = Array.from(bytes.subarray(r.p, r.p + pc)); r.p += pc;
      var rc = r.u(), results = Array.from(bytes.subarray(r.p, r.p + rc)); r.p += rc;
      types.push({ params: params, results: results });
    }
    r.p = sec(2).start; n = r.u();
    for (i = 0; i < n; i++) {
      r.name(); r.name();
      var kind = bytes[r.p++];
      if (kind === 0) { r.u(); imported++; }
      else if (kind === 1) { r.p++; var f = bytes[r.p++]; r.u(); if (f & 1) r.u(); }
      else if (kind === 2) { var g = bytes[r.p++]; r.u(); if (g & 1) r.u(); }
      else if (kind === 3) r.p += 2;
      else throw new Error("unknown import kind " + kind);
    }
    r.p = sec(3).start; n = r.u();
    var funcCountStart = r.p;
    for (i = 0; i < n; i++) funcTypes.push(r.u());
    var funcEntries = bytes.subarray(funcCountStart, r.p);

    r.p = sec(9).start; n = r.u();
    for (i = 0; i < n; i++) {
      var flags = r.u();
      if (flags !== 0) throw new Error("unsupported element segment " + flags);
      if (bytes[r.p++] !== 0x41) throw new Error("unsupported element offset");
      var offset = r.u(); r.p++;
      var count = r.u();
      for (j = 0; j < count; j++) table[offset + j] = r.u();
    }

    r.p = sec(10).start; n = r.u();
    var bodies = [];
    for (i = 0; i < n; i++) { var len = r.u(); bodies.push({ start: r.p, len: len }); r.p += len; }

    var targets = {}, extra = [], extraTypes = [], exportsAdded = [], hooks = {};
    slots.forEach(function (slot) {
      var func = table[slot];
      if (func === undefined || func < imported) throw new Error("no function at table slot " + slot);
      var local = func - imported;
      if (targets[local] !== undefined) { hooks[slot] = { alias: targets[local] }; return; }
      var type = funcTypes[local], t = types[type];
      var code = [0];
      for (var k = 0; k < t.params.length; k++) code.push.apply(code, [0x20].concat(leb(k)));
      code.push.apply(code, [0x41].concat(sleb(slot)));
      code.push.apply(code, [0x11].concat(leb(type), [0, 0x0b]));
      targets[local] = slot;
      var copy = imported + funcTypes.length + extra.length;
      var body = bodies[local];
      extra.push(bytes.subarray(body.start, body.start + body.len));
      extraTypes.push(type);
      exportsAdded.push({ name: "pd_" + slot, index: copy });
      hooks[slot] = { params: t.params, results: t.results };
      bodies[local] = { code: code };
    });

    var chunks = [bytes.subarray(0, 8)];
    function section(id, parts) {
      var size = parts.reduce(function (a, p) { return a + p.length; }, 0);
      chunks.push(Uint8Array.from([id].concat(leb(size))));
      parts.forEach(function (p) { chunks.push(p); });
    }
    sections.forEach(function (s) {
      var raw = bytes.subarray(s.start, s.start + s.size);
      if (s.id === 3) {
        section(3, [Uint8Array.from(leb(funcTypes.length + extraTypes.length)), funcEntries, Uint8Array.from([].concat.apply([], extraTypes.map(leb)))]);
      } else if (s.id === 7) {
        r.p = s.start; var have = r.u(), rest = bytes.subarray(r.p, s.start + s.size), more = [];
        exportsAdded.forEach(function (e) {
          more.push.apply(more, leb(e.name.length).concat(Array.from(e.name, function (c) { return c.charCodeAt(0); }), [0], leb(e.index)));
        });
        section(7, [Uint8Array.from(leb(have + exportsAdded.length)), rest, Uint8Array.from(more)]);
      } else if (s.id === 10) {
        var parts = [Uint8Array.from(leb(bodies.length + extra.length))], run = -1, end = -1;
        function flush() { if (run >= 0) parts.push(bytes.subarray(run, end)); run = -1; }
        bodies.forEach(function (b) {
          if (b.code) { flush(); parts.push(Uint8Array.from(leb(b.code.length).concat(b.code))); return; }
          var head = b.start - leb(b.len).length;
          if (run >= 0 && head === end) end = b.start + b.len;
          else { flush(); run = head; end = b.start + b.len; }
        });
        flush();
        extra.forEach(function (e) { parts.push(Uint8Array.from(leb(e.length))); parts.push(e); });
        section(10, parts);
      } else section(s.id, [raw]);
    });

    var total = chunks.reduce(function (a, c) { return a + c.length; }, 0), out = new Uint8Array(total), at = 0;
    chunks.forEach(function (c) { out.set(c, at); at += c.length; });
    return { bytes: out, hooks: hooks };
  }

  function trampoline(params, results, fn) {
    var type = [1, 0x60].concat(leb(params.length), params, leb(results.length), results);
    var bytes = [0, 97, 115, 109, 1, 0, 0, 0, 1].concat(leb(type.length), type, [2, 7, 1, 1, 101, 1, 102, 0, 0], [7, 5, 1, 1, 102, 0, 0]);
    return new WebAssembly.Instance(new WebAssembly.Module(Uint8Array.from(bytes)), { e: { f: fn } }).exports.f;
  }

  function install(exports, hooks, handlers) {
    var table = Object.keys(exports).map(function (k) { return exports[k]; }).filter(function (v) { return v instanceof WebAssembly.Table; })[0];
    Object.keys(hooks).forEach(function (slot) {
      var h = hooks[slot];
      if (h.alias !== undefined) return;
      var original = exports["pd_" + slot], handler = handlers[slot];
      table.set(Number(slot), trampoline(h.params, h.results, function () {
        if (handler.apply(null, arguments) === false) return h.results.length ? 0 : undefined;
        return original.apply(null, arguments);
      }));
    });
    return table;
  }

  var api = { patch: patch, install: install };
  if (typeof module !== "undefined") module.exports = api; else root.PDPatch = api;
})(typeof window !== "undefined" ? window : this);
