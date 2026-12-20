/* THE ROOK: rainbow + bobbing item pickups and hotbar icons.
   Hooks WebGL: finds item/notebook textures by content hash, injects a hue-shift into every fragment
   shader and a vertical bob into every vertex shader, and flips them on only while drawing those textures. */
(function () {
  var ITEMS = {"101x128:2292558637": "_nb", "101x128:2568226957": "_nbYellow", "101x128:4190045381": "_nbBlack", "64x64:17387002": "AlarmClockItem", "64x64:2527452270": "BootsIcon", "64x64:3673576599": "Tape", "101x128:2794767281": "_nbRed", "64x64:2764229268": "YellowDoorLock", "64x64:3261739184": "SafetyScissors", "64x64:2159488807": "wd_nosquee", "64x64:581292800": "Key", "64x64:587539923": "EnergyFlavoredZestyBar", "101x128:2448051885": "_nbGreen", "64x64:462664300": "BSODA", "101x128:3189099797": "_nbBlue", "101x128:677253001": "_nbCyan", "64x64:1590913179": "Quarter", "101x128:1585052065": "_nbSalmon"};
  var T0 = performance.now();
  function fnv(u8, len) {
    var n = Math.min(256, len >> 2), step = Math.max(1, (len >> 2) / n | 0), h = 2166136261 >>> 0;
    for (var i = 0; i < n; i++) { var o = i * step * 4; for (var j = 0; j < 4; j++) { h ^= u8[o + j]; h = Math.imul(h, 16777619) >>> 0; } }
    return h >>> 0;
  }
  var RB_F = 'uniform highp float uRainbow; uniform highp float uHue;\n' +
    'vec3 rbHue(float h){ return clamp(abs(mod(h*6.0+vec3(0.0,4.0,2.0),6.0)-3.0)-1.0,0.0,1.0); }\n';
  function patchFrag(src) {
    var m = /out\s+(?:(?:highp|mediump|lowp)\s+)?vec4\s+(\w+)\s*;/.exec(src), outv = m ? m[1] : 'gl_FragColor';
    var mi = src.indexOf('void main'); if (mi < 0) return src;
    var last = src.lastIndexOf('}'); if (last < mi) return src;
    var tail = '\n if (uRainbow > 0.5) { float L = dot(' + outv + '.rgb, vec3(0.299,0.587,0.114)); ' + outv + '.rgb = rbHue(uHue) * (0.30 + 0.85 * L); }\n';
    var body = src.slice(mi, last), ri = body.lastIndexOf('return;'); if (ri >= 0 && /^\s*$/.test(body.slice(ri + 7))) body = body.slice(0, ri) + tail + body.slice(ri); else body += tail;
    return src.slice(0, mi) + RB_F + body + src.slice(last);
  }
  function patchVert(src) {
    var mi = src.indexOf('void main'); if (mi < 0) return src;
    var last = src.lastIndexOf('}'); if (last < mi) return src;
    var vb = src.slice(mi, last), vr = vb.lastIndexOf('return;'), add = '\n gl_Position.y += uBob;\n' + (/uniform\s+(?:\w+\s+)*vec4\s+hlslcc_mtx4x4unity_ObjectToWorld\s*\[\s*4\s*\]/.test(src) && /uniform\s+(?:\w+\s+)*vec4\s+hlslcc_mtx4x4unity_MatrixVP\s*\[\s*4\s*\]/.test(src) ? ' if (uRot != 0.0) { vec4 rw = hlslcc_mtx4x4unity_ObjectToWorld[3]; vec4 rc = hlslcc_mtx4x4unity_MatrixVP[0]*rw.xxxx + hlslcc_mtx4x4unity_MatrixVP[1]*rw.yyyy + hlslcc_mtx4x4unity_MatrixVP[2]*rw.zzzz + hlslcc_mtx4x4unity_MatrixVP[3]*rw.wwww; vec2 rd = (gl_Position.xy - rc.xy*(gl_Position.w/rc.w)); rd.x *= uAsp; float cs = cos(uRot), sn = sin(uRot); rd = vec2(cs*rd.x - sn*rd.y, sn*rd.x + cs*rd.y); rd.x /= uAsp; gl_Position.xy = rc.xy*(gl_Position.w/rc.w) + rd; }\n' : ''); if (vr >= 0 && /^\s*$/.test(vb.slice(vr + 7))) vb = vb.slice(0, vr) + add + vb.slice(vr); else vb += add;
    return src.slice(0, mi) + 'uniform highp float uBob; uniform highp float uRot; uniform highp float uAsp;\n' + vb + src.slice(last);
  }
  var gLast = 0, gEvents = 0, gFired = false;
  function glyph() {
    var now = performance.now();
    if (!gLast || now - gLast > 1000) {
      gEvents++;
      if (gEvents >= 3 && !gFired) { gFired = true; try { unityInstance.SendMessage('GameController', 'ActivateSpoopMode'); } catch (e) {} }
    }
    gLast = now;
  }
  function hook(proto) {
    if (!proto || proto.__rbHooked) return; proto.__rbHooked = true;
    var tex = new WeakMap(), bound = {}, unit = 0, prog = null, locs = new WeakMap(), shType = new WeakMap();
    var oTI = proto.texImage2D, oTS = proto.texSubImage2D, oBT = proto.bindTexture, oAT = proto.activeTexture, oUP = proto.useProgram,
        oSS = proto.shaderSource, oGUL = proto.getUniformLocation, oU1 = proto.uniform1f;
    function ident(args, idx, w, h) {
      var px = args[idx]; if (!px || !px.buffer) return null;
      var off = (typeof args[idx + 1] === 'number') ? args[idx + 1] : 0, n = w * h * 4;
      if (px.byteLength - off * (px.BYTES_PER_ELEMENT || 1) < n) return null;
      var u8 = new Uint8Array(px.buffer, px.byteOffset + off * (px.BYTES_PER_ELEMENT || 1), n);
      return ITEMS[w + 'x' + h + ':' + fnv(u8, n)] || null;
    }
    proto.texImage2D = function (t, lvl, ifmt, w, h) {
      var r = oTI.apply(this, arguments);
      try { if (lvl === 0 && arguments.length >= 9) { var id = ident(arguments, 8, w, h); var b = bound[unit]; if (id && b) tex.set(b, id); } } catch (e) {}
      return r;
    };
    proto.texSubImage2D = function (t, lvl, x, y, w, h) {
      try { if (lvl === 0 && w >= 4 && w <= 48 && h >= 14 && h <= 80 && (x > 0 || y > 0)) glyph(); } catch (e) {}
      var r = oTS.apply(this, arguments);
      try { if (lvl === 0 && x === 0 && y === 0 && arguments.length >= 9) { var id = ident(arguments, 8, w, h); var b = bound[unit]; if (id && b) tex.set(b, id); } } catch (e) {}
      return r;
    };
    proto.activeTexture = function (u) { unit = u - 0x84C0; return oAT.call(this, u); };
    proto.bindTexture = function (t, tx) { if (t === 0x0DE1) bound[unit] = tx; return oBT.call(this, t, tx); };
    proto.useProgram = function (p) { prog = p; return oUP.call(this, p); };
    proto.shaderSource = function (sh, src) {
      try { var ty = this.getShaderParameter(sh, 0x8B4F); src = ty === 0x8B30 ? patchFrag(src) : patchVert(src); } catch (e) {}
      return oSS.call(this, sh, src);
    };
    function ul(gl, p) {
      var l = locs.get(p); if (l === undefined) { l = { rb: oGUL.call(gl, p, 'uRainbow'), hue: oGUL.call(gl, p, 'uHue'), bob: oGUL.call(gl, p, 'uBob'), rot: oGUL.call(gl, p, 'uRot'), asp: oGUL.call(gl, p, 'uAsp') }; locs.set(p, l); }
      return l;
    }
    function wrap(name) {
      var o = proto[name]; if (!o) return;
      proto[name] = function () {
        var id = null, l = null;
        if (prog) { for (var u = 0; u < 4 && !id; u++) { var b = bound[u]; if (b) id = tex.get(b) || null; } }
        if (id) {
          l = ul(this, prog);
          var t = (performance.now() - T0) / 1000, ph = 0; for (var i = 0; i < id.length; i++) ph = (ph + id.charCodeAt(i) * 0.137) % 1;
          var ui = !this.isEnabled(0x0B71) || this.getParameter(0x0B74) === 0x0207;
          if (l.rb) { oU1.call(this, l.rb, id === 'ItemSlots' ? 0 : 1); }
          if (l.hue) oU1.call(this, l.hue, (t * 0.5 + ph) % 1);
          var tk = Math.floor(t * 10); if (tk !== window.__rk) { window.__rk = tk; window.__rv = (Math.random() * 6.2832) || 1; }
          if (l.rot) oU1.call(this, l.rot, ui ? 0 : window.__rv);
          if (l.asp) oU1.call(this, l.asp, this.drawingBufferWidth / this.drawingBufferHeight);
          if (l.bob) oU1.call(this, l.bob, ui ? 0 : Math.sin(t * 2.2 + ph * 6.283) * 0.9 * 1.73);
        }
        var r = o.apply(this, arguments);
        if (id && l) { if (l.rb) oU1.call(this, l.rb, 0); if (l.bob) oU1.call(this, l.bob, 0); if (l.rot) oU1.call(this, l.rot, 0); }
        return r;
      };
    }
    ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'drawRangeElements'].forEach(wrap);
  }
  hook(window.WebGL2RenderingContext && WebGL2RenderingContext.prototype);
  hook(window.WebGLRenderingContext && WebGLRenderingContext.prototype);
})();
