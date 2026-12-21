// Unity UGUI (Canvas / RectTransform / Image / RawImage / Text / TMP / Button / Toggle / Slider) rendered in the DOM.
// Everything is driven by the mod's own exported scene data.

const ALIGN_TMP = { // TextAlignmentOptions -> [h, v]
  257: ['left', 'top'], 258: ['center', 'top'], 260: ['right', 'top'], 264: ['justify', 'top'],
  513: ['left', 'middle'], 514: ['center', 'middle'], 516: ['right', 'middle'], 520: ['justify', 'middle'],
  1025: ['left', 'bottom'], 1026: ['center', 'bottom'], 1028: ['right', 'bottom'],
  2049: ['left', 'baseline'], 2050: ['center', 'baseline'], 2052: ['right', 'baseline'],
  4097: ['left', 'middle'], 4098: ['center', 'middle'], 4100: ['right', 'middle'],
};
const ALIGN_TEXT = [['left', 'top'], ['center', 'top'], ['right', 'top'], ['left', 'middle'], ['center', 'middle'], ['right', 'middle'], ['left', 'bottom'], ['center', 'bottom'], ['right', 'bottom']];
const css = (c, mul = 1) => c ? `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${(c.a * mul).toFixed(3)})` : '';

export function spriteCSS(el, spr, w, h, preserve) {
  // spr: {tex,tw,th,r:[x,y,w,h]}
  const [sx, sy, sw, sh] = spr.r;
  el.style.backgroundImage = `url("tex/${spr.tex}")`;
  el.style.backgroundRepeat = 'no-repeat';
  if (sx === 0 && sy === 0 && sw === spr.tw && sh === spr.th) {
    el.style.backgroundSize = preserve ? 'contain' : '100% 100%';
    el.style.backgroundPosition = 'center';
    return;
  }
  // crop an atlas region using percentages so it scales with the element
  const bw = spr.tw / sw * 100, bh = spr.th / sh * 100;
  const top = spr.th - sy - sh;
  el.style.backgroundSize = `${bw}% ${bh}%`;
  const px = spr.tw === sw ? 0 : sx / (spr.tw - sw) * 100;
  const py = spr.th === sh ? 0 : top / (spr.th - sh) * 100;
  el.style.backgroundPosition = `${px}% ${py}%`;
}

export class UIManager {
  constructor(root, scene) {
    this.root = root; // DOM container
    this.scene = scene; // engine scene (objects by id, components, behaviours)
    this.nodes = new Map(); // goId -> {el, o}
    this.canvases = [];
    this.byComp = new Map(); // component pid -> {kind, o, d}
    this.hover = null;
    window.addEventListener('resize', () => this.layout());
  }
  build() {
    const S = this.scene;
    for (const o of S.objects) {
      if (!o.rt) continue;
      const parent = S.byId.get(o.p);
      if (o.c.some(c => c.t === 'Canvas') && !(parent && parent.rt && this.isUnderCanvas(parent))) {
        this.canvases.push(o);
      }
    }
    for (const cv of this.canvases) {
      const el = this.makeNode(cv, this.root);
      el.classList.add('ucanvas');
    }
    this.layout();
  }
  isUnderCanvas(o) {
    while (o) { if (o.c.some(c => c.t === 'Canvas')) return true; o = this.scene.byId.get(o.p); }
    return false;
  }
  makeNode(o, parentEl) {
    const el = document.createElement('div');
    el.className = 'unode';
    el.dataset.n = o.n;
    parentEl.appendChild(el);
    const node = { el, o, img: null, txt: null };
    this.nodes.set(o.id, node);
    for (const c of o.c) {
      if (c.t !== 'MB') continue;
      const d = c.d; const cls = c.cls;
      this.byComp.set(c.pid, { cls, o, d, c, node });
      if (cls === 'Image' || cls === 'RawImage') {
        node.img = { cls, d, c };
        this.applyImage(node);
      } else if (cls === 'TextMeshProUGUI' || cls === 'Text') {
        const t = document.createElement('div');
        t.className = 'utext';
        el.appendChild(t);
        node.txt = { cls, d, c, el: t };
        this.applyText(node);
      } else if (cls === 'Button' || cls === 'Toggle') {
        node.button = { cls, d, c };
        el.classList.add('uclick');
        el.addEventListener('pointerenter', () => this.setHover(node, true));
        el.addEventListener('pointerleave', () => this.setHover(node, false));
        el.addEventListener('click', (ev) => { ev.stopPropagation(); this.click(node); });
      } else if (cls === 'Slider') {
        node.slider = { d, c };
        el.classList.add('uclick');
        const set = (ev) => {
          const r = el.getBoundingClientRect();
          let v = Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width));
          d.m_Value = d.m_MinValue + v * (d.m_MaxValue - d.m_MinValue);
          this.updateSlider(node);
          if (this.scene.onSlider) this.scene.onSlider(node);
        };
        el.addEventListener('pointerdown', (ev) => { ev.stopPropagation(); set(ev); const mv = (e) => set(e); window.addEventListener('pointermove', mv); window.addEventListener('pointerup', () => window.removeEventListener('pointermove', mv), { once: true }); });
      }
    }
    for (const k of o.kids) {
      const ko = this.scene.byId.get(k);
      if (ko && ko.rt) this.makeNode(ko, el);
    }
    this.applyActive(node);
    return el;
  }
  applyActive(node) {
    let on = node.o.a;
    if (on && this.canvases.includes(node.o)) on = this.scene.activeInHierarchy(node.o);
    node.el.style.display = on ? '' : 'none';
  }
  setActive(goId, on) {
    const n = this.nodes.get(goId);
    if (n) { n.o.a = on; this.applyActive(n); if (on) this.layout(); }
    else { // a non-UI parent of canvases toggled
      for (const cv of this.canvases) { const cn = this.nodes.get(cv.id); if (cn) this.applyActive(cn); }
    }
  }
  colorMul(node) {
    // Selectable ColorTint transition on the target graphic
    return null;
  }
  applyImage(node) {
    const { cls, d } = node.img;
    const el = node.el;
    let spr = null;
    if (cls === 'Image' && node.overrideSprite !== undefined) spr = node.overrideSprite;
    else if (cls === 'Image') spr = d.m_Sprite && d.m_Sprite.spr;
    const tex = cls === 'RawImage' && d.m_Texture && d.m_Texture.tex ? d.m_Texture : null;
    let col = d.m_Color || { r: 1, g: 1, b: 1, a: 1 };
    if (node.tint) col = { r: col.r * node.tint.r, g: col.g * node.tint.g, b: col.b * node.tint.b, a: col.a * node.tint.a };
    el.style.backgroundImage = '';
    if (node.padEl) { node.padEl.remove(); node.padEl = null; }
    el.style.backgroundColor = '';
    el.style.filter = '';
    if (spr && spr.pad) { // tightly trimmed sprite: keep the transparent border Unity keeps
      const p = node.padEl = document.createElement('div'), [l, b, r, t] = spr.pad;
      p.style.cssText = `position:absolute;pointer-events:none;left:${l * 100}%;bottom:${b * 100}%;right:${r * 100}%;top:${t * 100}%`;
      el.prepend(p); spriteCSS(p, spr, 0, 0, d.m_PreserveAspect);
    } else if (spr) {
      spriteCSS(el, spr, 0, 0, d.m_PreserveAspect);
    } else if (tex) {
      el.style.backgroundImage = `url("tex/${tex.tex}")`;
      el.style.backgroundSize = '100% 100%';
      el.style.backgroundRepeat = 'no-repeat';
      const uv = d.m_UVRect;
      if (uv && (uv.width !== 1 || uv.height !== 1 || uv.x || uv.y)) {
        el.style.backgroundSize = `${100 / uv.width}% ${100 / uv.height}%`;
        el.style.backgroundPosition = `${uv.width === 1 ? 0 : uv.x / (1 - uv.width) * 100}% ${uv.height === 1 ? 0 : (1 - uv.y - uv.height) / (1 - uv.height) * 100}%`;
      }
    } else if (!(cls === 'RawImage' && d.m_Texture)) {
      el.style.backgroundColor = css(col);
      return;
    }
    // tint: approximate with opacity + multiply via CSS filter-free trick (use mix-blend on pseudo is costly)
    el.style.opacity = col.a;
    if (col.r < 0.99 || col.g < 0.99 || col.b < 0.99) {
      if (col.r < 0.02 && col.g < 0.02 && col.b < 0.02) el.style.filter = 'brightness(0)';
      else {
        // approximate tint: grayscale-tinted multiply using drop shadow is not exact; use sepia+hue for strong colours
        el.style.filter = `brightness(${Math.max(col.r, col.g, col.b)})`;
        if (col.g > 0.9 && col.r < 0.1 && col.b < 0.1) el.style.filter = 'sepia(1) saturate(6) hue-rotate(60deg)';
        else if (col.r > 0.9 && col.g < 0.1 && col.b < 0.1) el.style.filter = 'sepia(1) saturate(8) hue-rotate(-50deg)';
      }
    }
  }
  setSprite(compPid, spr) {
    const b = this.byComp.get(compPid);
    if (!b) return;
    b.node.overrideSprite = spr;
    this.applyImage(b.node);
  }
  setRawTexture(compPid, tex) {
    const b = this.byComp.get(compPid);
    if (!b) return;
    b.d.m_Texture = tex;
    this.applyImage(b.node);
  }
  applyText(node) {
    const { cls, d, el } = node.txt;
    let text, size, col, align, wrap = true, bold = false, italic = false, autosize = false, minS = 0, maxS = 0;
    if (cls === 'TextMeshProUGUI') {
      text = d.m_text; size = d.m_fontSize; col = d.m_fontColor; align = ALIGN_TMP[d.m_textAlignment] || ['left', 'top'];
      wrap = !!d.m_enableWordWrapping; bold = (d.m_fontStyle & 1) !== 0; italic = (d.m_fontStyle & 2) !== 0;
      autosize = !!d.m_enableAutoSizing; minS = d.m_fontSizeMin; maxS = d.m_fontSizeMax;
      if (d.m_fontStyle & 16) text = (text || '').toUpperCase();
    } else {
      const fd = d.m_FontData || {};
      text = d.m_Text; size = fd.m_FontSize || 14; col = d.m_Color; align = ALIGN_TEXT[fd.m_Alignment || 0];
      wrap = fd.m_HorizontalOverflow !== 1; bold = fd.m_FontStyle === 1 || fd.m_FontStyle === 3; italic = fd.m_FontStyle >= 2;
      autosize = !!fd.m_BestFit; minS = fd.m_MinSize; maxS = fd.m_MaxSize;
    }
    let fam = '"GameComic"';
    if (cls === 'Text') { const f = d.m_FontData && d.m_FontData.m_Font && d.m_FontData.m_Font.font; fam = f === 'Comic' ? '"GameComic"' : f ? `"${f === 'Arial' ? 'GameArial' : f}"` : '"GameArial"'; }
    el.style.fontFamily = fam + ', "GameComic", sans-serif';
    node.txt.size = size; node.txt.autosize = autosize; node.txt.minS = minS; node.txt.maxS = maxS;
    el.innerHTML = this.richText(text || '');
    el.style.color = css(col);
    el.style.textAlign = align[0];
    el.style.justifyContent = align[1] === 'top' ? 'flex-start' : align[1] === 'bottom' ? 'flex-end' : 'center';
    el.style.whiteSpace = wrap ? 'pre-wrap' : 'pre';
    el.style.fontWeight = bold ? 'bold' : 'normal';
    el.style.fontStyle = italic ? 'italic' : 'normal';
    el.style.fontSize = `calc(${size}px * var(--cs))`;
  }
  richText(t) {
    const esc = t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return esc
      .replace(/&lt;color=(#?[0-9a-zA-Z]+)&gt;/g, '<span style="color:$1">').replace(/&lt;\/color&gt;/g, '</span>')
      .replace(/&lt;b&gt;/g, '<b>').replace(/&lt;\/b&gt;/g, '</b>')
      .replace(/&lt;i&gt;/g, '<i>').replace(/&lt;\/i&gt;/g, '</i>')
      .replace(/&lt;u&gt;/g, '<u>').replace(/&lt;\/u&gt;/g, '</u>')
      .replace(/&lt;size=(\d+)%?&gt;/g, '<span>').replace(/&lt;\/size&gt;/g, '</span>');
  }
  setText(compPid, text) {
    const b = this.byComp.get(compPid);
    if (!b || !b.node.txt) return;
    if (b.cls === 'TextMeshProUGUI') { if (b.d.m_text === text) return; b.d.m_text = text; } else { if (b.d.m_Text === text) return; b.d.m_Text = text; }
    this.applyText(b.node);
  }
  getText(compPid) {
    const b = this.byComp.get(compPid);
    if (!b) return '';
    return b.cls === 'TextMeshProUGUI' ? b.d.m_text : b.d.m_Text;
  }
  setSliderValue(compPid, v) {
    const b = this.byComp.get(compPid);
    if (!b || !b.node.slider) return;
    b.d.m_Value = Math.min(b.d.m_MaxValue, Math.max(b.d.m_MinValue, v));
    this.updateSlider(b.node);
  }
  updateSlider(node) {
    const d = node.slider.d;
    const t = (d.m_Value - d.m_MinValue) / ((d.m_MaxValue - d.m_MinValue) || 1);
    const fill = d.m_FillRect && this.compNode(d.m_FillRect.ref);
    const handle = d.m_HandleRect && this.compNode(d.m_HandleRect.ref);
    if (fill) { fill.o.rt.m_AnchorMin = [0, fill.o.rt.m_AnchorMin[1]]; fill.o.rt.m_AnchorMax = [t, fill.o.rt.m_AnchorMax[1]]; }
    if (handle) { handle.o.rt.m_AnchorMin = [t, handle.o.rt.m_AnchorMin[1]]; handle.o.rt.m_AnchorMax = [t, handle.o.rt.m_AnchorMax[1]]; }
    this.layoutNode(node, node.lastW, node.lastH, true);
  }
  compNode(compPid) {
    // RectTransform component pid -> node
    const go = this.scene.compOwner.get(compPid);
    return go ? this.nodes.get(go.id) : null;
  }
  setHover(node, on) {
    const d = node.button.d;
    const tgPid = d.m_TargetGraphic && d.m_TargetGraphic.ref;
    const tg = tgPid ? this.byComp.get(tgPid) : null;
    if (!tg) return;
    if (d.m_Transition === 2) { // sprite swap
      const hs = d.m_SpriteState && d.m_SpriteState.m_HighlightedSprite;
      if (on && hs && hs.spr) tg.node.overrideSprite = hs.spr; else delete tg.node.overrideSprite;
      this.applyImage(tg.node);
    } else if (d.m_Transition === 1) {
      tg.node.tint = on ? d.m_Colors.m_HighlightedColor : null;
      this.applyImage(tg.node);
    }
    if (on && this.scene.audio && this.scene.onHover) this.scene.onHover(node);
  }
  click(node) {
    const b = node.button;
    if (b.cls === 'Toggle') {
      b.d.m_IsOn = b.d.m_IsOn ? 0 : 1;
      const g = b.d.graphic && this.byComp.get(b.d.graphic.ref);
      if (g) g.node.el.style.visibility = b.d.m_IsOn ? 'visible' : 'hidden';
      if (this.scene.onToggle) this.scene.onToggle(node);
    }
    const ev = b.cls === 'Toggle' ? b.d.onValueChanged : b.d.m_OnClick;
    this.setHover(node, false);
    if (ev && ev.m_PersistentCalls) this.scene.invokeCalls(ev.m_PersistentCalls.m_Calls, node);
  }
  layout() {
    const W = this.root.clientWidth || window.innerWidth, H = this.root.clientHeight || window.innerHeight;
    for (const cv of this.canvases) {
      const node = this.nodes.get(cv.id);
      const scaler = cv.c.find(c => c.cls === 'CanvasScaler');
      let s = 1;
      if (scaler) {
        const d = scaler.d; const rw = d.m_ReferenceResolution.x, rh = d.m_ReferenceResolution.y;
        if (d.m_UiScaleMode === 1) {
          if (d.m_ScreenMatchMode === 1) s = Math.min(W / rw, H / rh);
          else if (d.m_ScreenMatchMode === 2) s = Math.max(W / rw, H / rh);
          else { const m = d.m_MatchWidthOrHeight; s = Math.pow(2, (1 - m) * Math.log2(W / rw) + m * Math.log2(H / rh)); }
        } else s = d.m_ScaleFactor || 1;
      }
      s *= (this.scene.uiScale || 1);
      const el = node.el;
      el.style.left = '0px'; el.style.top = '0px';
      el.style.width = (W / s) + 'px'; el.style.height = (H / s) + 'px';
      el.style.transform = `scale(${s})`; el.style.transformOrigin = '0 0';
      el.style.setProperty('--cs', 1);
      for (const k of cv.kids) { const kn = this.nodes.get(k); if (kn) this.layoutNode(kn, W / s, H / s); }
    }
  }
  layoutNode(node, pw, ph, deep = true) {
    const o = node.o, rt = o.rt;
    node.lastW = pw; node.lastH = ph;
    if (!rt) return;
    const [aminx, aminy] = rt.m_AnchorMin, [amaxx, amaxy] = rt.m_AnchorMax;
    const [apx, apy] = rt.m_AnchoredPosition, [sdx, sdy] = rt.m_SizeDelta, [pvx, pvy] = rt.m_Pivot;
    const w = (amaxx - aminx) * pw + sdx, h = (amaxy - aminy) * ph + sdy;
    const refx = pw * (aminx + (amaxx - aminx) * pvx), refy = ph * (aminy + (amaxy - aminy) * pvy);
    const left = refx + apx - pvx * w, bottom = refy + apy - pvy * h;
    const el = node.el;
    el.style.left = left + 'px'; el.style.top = (ph - bottom - h) + 'px';
    el.style.width = Math.max(0, w) + 'px'; el.style.height = Math.max(0, h) + 'px';
    el.style.rotate = rt.rz ? (-rt.rz) + 'deg' : '';
    const sc = rt.scale || [1, 1];
    if (sc[0] !== 1 || sc[1] !== 1 || node.extraScale) {
      const e = node.extraScale || 1;
      el.style.transform = `scale(${sc[0] * e},${sc[1] * e})`; el.style.transformOrigin = `${pvx * 100}% ${(1 - pvy) * 100}%`;
    } else el.style.transform = '';
    if (node.txt && node.txt.autosize) this.fitText(node, w, h);
    if (deep) for (const k of o.kids) { const kn = this.nodes.get(k); if (kn) this.layoutNode(kn, w, h); }
  }
  fitText(node, w, h) {
    const el = node.txt.el; let s = node.txt.maxS;
    el.style.fontSize = s + 'px';
    let guard = 0;
    while (s > node.txt.minS && (el.scrollHeight > h + 1 || el.scrollWidth > w + 1) && guard++ < 60) { s -= 1; el.style.fontSize = s + 'px'; }
  }
}
