/* Document models. Each opened file becomes a doc with pages that are drawn exactly as the source looks;
   only the chord words are replaced when transposing.
   doc = { kind, title, pages, render(i, host, zoom) -> page view }
   view = { tokens: [orig chord words], text: plain text, apply(n, pref) } */
(function () {
  'use strict';
  var base = new URL('.', location.href).href;
  function abs(p) { return new URL(p, base).href; }
  var CDN = window.HS_CDN;

  /* ---------- helpers ---------- */
  var mctx = document.createElement('canvas').getContext('2d');
  var wcache = {};
  function charWidths(str, family) {
    mctx.font = '100px ' + family;
    var out = [];
    for (var i = 0; i < str.length; i++) {
      var k = family + '|' + str[i];
      if (wcache[k] === undefined) wcache[k] = mctx.measureText(str[i]).width;
      out.push(wcache[k]);
    }
    return out;
  }
  function median(a) {
    if (!a.length) return 0;
    a = a.slice().sort(function (x, y) { return x - y; });
    return a[Math.floor(a.length / 2)];
  }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  // One visual line from positioned pieces. Keeps, for every character, its x range and source piece.
  function buildLine(segs, gapMin) {
    segs.sort(function (a, b) { return a.x - b.x; });
    var L = { text: '', xs: [], xe: [], src: [], end: 0 };
    var end = null;
    segs.forEach(function (s) {
      var str = s.str;
      if (!str || !str.trim()) return;
      var ws = charWidths(str, s.family || 'sans-serif');
      var tot = ws.reduce(function (a, b) { return a + b; }, 0) || 1;
      var k = s.w > 0 ? s.w / tot : 1;
      var x = s.x, cx = [], ce = [];
      for (var i = 0; i < str.length; i++) { cx.push(x); x += ws[i] * k; ce.push(x); }
      if (end !== null && L.text && !/\s$/.test(L.text) && s.x - end > gapMin) { L.text += ' '; L.xs.push(end); L.xe.push(s.x); L.src.push(null); }
      for (var j = 0; j < str.length; j++) {
        if (!L.text && /\s/.test(str[j])) continue;
        L.text += str[j]; L.xs.push(cx[j]); L.xe.push(ce[j]); L.src.push(s);
      }
      end = ce[str.length - 1];
    });
    while (/\s$/.test(L.text)) { L.text = L.text.slice(0, -1); L.xs.pop(); L.xe.pop(); L.src.pop(); }
    L.end = end === null ? 0 : end;
    return L;
  }

  // Positioned items for a page -> lines, chord words with boxes, and plain text
  function analyze(items) {
    items = items.filter(function (it) { return it.str && it.str.trim(); });
    if (!items.length) return { tokens: [], text: '' };
    items.sort(function (a, b) { return a.y - b.y || a.x - b.x; });
    var groups = [];
    items.forEach(function (it) {
      var g = groups[groups.length - 1];
      if (g && Math.abs(it.y - g.y) < 0.45 * Math.max(g.h, it.h)) { g.items.push(it); g.h = Math.max(g.h, it.h); }
      else groups.push({ y: it.y, h: it.h, items: [it] });
    });
    var hs = median(items.map(function (i) { return i.h; })) || 10;
    var cws = items.filter(function (i) { return i.str.trim().length >= 3; }).map(function (i) { return i.w / i.str.length; });
    var charW = median(cws) || hs * 0.5;
    var deltas = [];
    for (var i = 1; i < groups.length; i++) deltas.push(groups[i].y - groups[i - 1].y);
    var step = median(deltas) || hs * 1.2;
    var lines = [], prevY = null, tokens = [];
    groups.forEach(function (g) {
      if (prevY !== null && g.y - prevY > step * 1.7) lines.push({ text: '', xs: [], xe: [], src: [], end: 0 });
      var L = buildLine(g.items, charW * 0.3);
      L.y = g.y;
      lines.push(L);
      prevY = g.y;
      if (CT.isChordLine(L.text)) {
        var re = /\S+/g, m;
        while ((m = re.exec(L.text))) {
          var a = m.index, b = a + m[0].length - 1;
          var s0 = L.src[a] || {};
          var y0 = Infinity, y1 = -Infinity;
          for (var c = a; c <= b; c++) { var sc = L.src[c]; if (sc && sc.y0 !== undefined) { y0 = Math.min(y0, sc.y0); y1 = Math.max(y1, sc.y1); } }
          tokens.push({ str: m[0], x0: L.xs[a], x1: L.xe[b], y: s0.y !== undefined ? s0.y : g.y, h: s0.h || g.h, font: s0.font, y0: isFinite(y0) ? y0 : null, y1: isFinite(y1) ? y1 : null });
        }
      }
    });
    var minX = Math.min.apply(null, lines.filter(function (l) { return l.xs.length; }).map(function (l) { return l.xs[0]; }));
    return { tokens: tokens, text: CT.layout(lines, charW, minX) };
  }

  // Background = most common colour in the box; ink = colour farthest from it.
  function colours(ctx, x, y, w, h) {
    x = Math.max(0, Math.floor(x)); y = Math.max(0, Math.floor(y));
    w = Math.max(1, Math.min(ctx.canvas.width - x, Math.ceil(w))); h = Math.max(1, Math.min(ctx.canvas.height - y, Math.ceil(h)));
    var d;
    try { d = ctx.getImageData(x, y, w, h).data; } catch (e) { return { bg: '#fff', fg: '#000', ink: 0 }; }
    var counts = {}, best = 0, bestN = 0;
    for (var yy = 0; yy < h; yy++) {
      for (var xx = 0; xx < w; xx++) {
        if (yy > 1 && yy < h - 2 && xx > 1 && xx < w - 2) continue; // border pixels only
        var i = (yy * w + xx) * 4;
        var key = (d[i] >> 4) + ',' + (d[i + 1] >> 4) + ',' + (d[i + 2] >> 4);
        var n = (counts[key] = (counts[key] || 0) + 1);
        if (n > bestN) { bestN = n; best = i; }
      }
    }
    var br = d[best], bgc = d[best + 1], bb = d[best + 2];
    var far = 0, fi = best, inkN = 0;
    for (var j = 0; j < d.length; j += 4) {
      var dist = Math.abs(d[j] - br) + Math.abs(d[j + 1] - bgc) + Math.abs(d[j + 2] - bb);
      if (dist > far) { far = dist; fi = j; }
      if (dist > 200) inkN++;
    }
    var fg = far < 90 ? ((br + bgc + bb) / 3 > 128 ? 'rgb(0,0,0)' : 'rgb(255,255,255)') : 'rgb(' + d[fi] + ',' + d[fi + 1] + ',' + d[fi + 2] + ')';
    return { bg: 'rgb(' + br + ',' + bgc + ',' + bb + ')', fg: fg, ink: inkN / (d.length / 4) };
  }

  function fontFor(meta, px, inkBold) {
    var name = (meta && meta.name) || '';
    name = name.replace(/^[A-Z]{6}\+/, '');
    var fam = name.split(/[-,]/)[0].replace(/(PS)?MT$/, '').replace(/PS$/, '');
    var spaced = fam.replace(/([a-z])([A-Z])/g, '$1 $2');
    var bold = (meta && (meta.bold || meta.black)) || /bold|black|heavy|semibold|demi/i.test(name) || inkBold;
    var italic = (meta && meta.italic) || /italic|oblique/i.test(name);
    var fb = (meta && meta.fallbackName) || 'sans-serif';
    var fams = [];
    if (fam) { fams.push('"' + fam + '"'); if (spaced !== fam) fams.push('"' + spaced + '"'); }
    fams.push(fb === 'monospace' || fb === 'serif' ? fb : 'Arial, Helvetica, sans-serif');
    return (italic ? 'italic ' : '') + (bold ? 'bold ' : '') + px.toFixed(1) + 'px ' + fams.join(', ');
  }

  // Redraw the page from its pristine copy and paint transposed chords over the old ones.
  function paintCanvas(ctx, pristine, tokens, n, pref, ocrMode) {
    ctx.drawImage(pristine, 0, 0);
    if (!n) return;
    var pctx = pristine.getContext('2d', { willReadFrequently: true });
    // For photos, use one letter size, baseline and weight per chord line so the new chords look even
    var lineInfo = {};
    if (ocrMode) {
      tokens.forEach(function (t) {
        if (t.y0 === null) return;
        var k = Math.round(t.y);
        (lineInfo[k] = lineInfo[k] || { caps: [], bases: [], inks: [] });
        lineInfo[k].caps.push(t.y1 - t.y0); lineInfo[k].bases.push(t.y1);
        var capH = t.y1 - t.y0;
        lineInfo[k].inks.push(colours(pctx, t.x0, t.y0, t.x1 - t.x0, capH).ink);
      });
      for (var k in lineInfo) { var L = lineInfo[k]; L.cap = median(L.caps); L.base = median(L.bases); L.bold = median(L.inks) > 0.28; }
    }
    // room before the next chord on the same line, so a longer name never runs into it
    var sorted = tokens.slice().sort(function (a, b) { return a.y - b.y || a.x0 - b.x0; });
    sorted.forEach(function (t, i) {
      var nx = sorted[i + 1];
      t.room = nx && Math.abs(nx.y - t.y) < t.h * 0.3 ? nx.x0 - t.x0 - t.h * 0.25 : Infinity;
    });
    tokens.forEach(function (t) {
      var nt = CT.transposeToken(t.str, n, pref);
      if (nt === t.str) return;
      var px, top, bot, base, bold = false;
      var li = ocrMode && t.y0 !== null ? lineInfo[Math.round(t.y)] : null;
      if (li) {
        var capH = li.cap;
        px = capH / 0.72; base = li.base; top = Math.min(t.y0, base - capH) - capH * 0.2; bot = Math.max(t.y1, base) + capH * 0.2; bold = li.bold;
      } else {
        px = t.h; base = t.y;
        var asc = t.font && isFinite(t.font.ascent) && t.font.ascent > 0.5 ? t.font.ascent : 0.9;
        top = base - px * asc; bot = base + px * 0.25;
      }
      var padX = px * (ocrMode ? 0.1 : 0.06);
      var ring = px * 0.12;
      var c = colours(pctx, t.x0 - padX - ring, top - ring, t.x1 - t.x0 + (padX + ring) * 2, bot - top + ring * 2);
      ctx.font = fontFor(li ? null : t.font, px, bold);
      var mw = ctx.measureText(t.str).width || 1;
      var k2 = clamp((t.x1 - t.x0) / mw, 0.75, 1.3);
      var nw = ctx.measureText(nt).width * k2;
      if (nw > t.room && t.room > 0) { k2 = Math.max(k2 * 0.6, k2 * t.room / nw); nw = ctx.measureText(nt).width * k2; }
      ctx.fillStyle = c.bg;
      ctx.fillRect(t.x0 - padX, top, Math.max(t.x1 - t.x0, nw) + padX * 2, bot - top);
      ctx.fillStyle = c.fg;
      ctx.save(); ctx.translate(t.x0, base); ctx.scale(k2, 1); ctx.textBaseline = 'alphabetic'; ctx.fillText(nt, 0, 0); ctx.restore();
    });
  }

  function makeCanvas(host, cssW, pxW, pxH) {
    var cv = document.createElement('canvas');
    cv.width = Math.round(pxW); cv.height = Math.round(pxH);
    cv.style.width = cssW + 'px';
    cv.className = 'paper';
    host.appendChild(cv);
    return cv;
  }
  function pixelRatio(cssW, aspect) {
    var dpr = Math.min(window.devicePixelRatio || 1, 3);
    var max = 12e6; // stay under iPhone canvas limits
    var w = cssW * dpr, h = w * aspect;
    if (w * h > max) dpr *= Math.sqrt(max / (w * h));
    return dpr;
  }

  /* ---------- PDF ---------- */
  async function openPdf(buf, title, onProgress) {
    if (!CDN) pdfjsLib.GlobalWorkerOptions.workerSrc = abs('vendor/pdf.worker.min.js');
    else if (!window.pdfjsWorker) pdfjsLib.GlobalWorkerOptions.workerSrc = CDN.pdfWorker;
    var pdf = await pdfjsLib.getDocument({ data: buf, isEvalSupported: false }).promise;
    // Is there real text? Check the first few pages.
    var hasText = false;
    for (var p = 1; p <= Math.min(3, pdf.numPages) && !hasText; p++) {
      var tc = await (await pdf.getPage(p)).getTextContent();
      hasText = tc.items.some(function (i) { return i.str && i.str.trim(); });
    }
    var ocrCache = {};
    return {
      kind: hasText ? 'pdf' : 'scan', title: title, pages: pdf.numPages,
      render: async function (i, host, zoom, progress) {
        var page = await pdf.getPage(i + 1);
        var v1 = page.getViewport({ scale: 1 });
        var cssW = Math.floor(host.clientWidth * zoom);
        var dpr = pixelRatio(cssW, v1.height / v1.width);
        var vp = page.getViewport({ scale: (cssW / v1.width) * dpr });
        var pristine = document.createElement('canvas');
        pristine.width = Math.round(vp.width); pristine.height = Math.round(vp.height);
        await page.render({ canvasContext: pristine.getContext('2d'), viewport: vp }).promise;
        var tokens, text;
        if (hasText) {
          var tc = await page.getTextContent();
          var items = tc.items.filter(function (it) { return it.str; }).map(function (it) {
            var tx = pdfjsLib.Util.transform(vp.transform, it.transform);
            var meta = null;
            try { if (page.commonObjs.has(it.fontName)) meta = page.commonObjs.get(it.fontName); } catch (e) { }
            var st = tc.styles[it.fontName] || {};
            return { x: tx[4], y: tx[5], w: it.width * vp.scale, h: Math.hypot(tx[2], tx[3]), str: it.str, family: st.fontFamily || 'sans-serif', font: meta };
          });
          var a = analyze(items); tokens = a.tokens; text = a.text;
        } else {
          // Scanned page: read it once at a fixed size, then map boxes onto this rendering
          if (!ocrCache[i]) {
            var sv = page.getViewport({ scale: 2400 / Math.max(v1.width, v1.height) });
            var sc = document.createElement('canvas'); sc.width = sv.width; sc.height = sv.height;
            await page.render({ canvasContext: sc.getContext('2d'), viewport: sv }).promise;
            ocrCache[i] = { r: await ocr(sc, progress, 'page ' + (i + 1)), w: sc.width };
          }
          var f = pristine.width / ocrCache[i].w;
          tokens = ocrCache[i].r.tokens.map(function (t) { return scaleTok(t, f); });
          text = ocrCache[i].r.text;
        }
        var cv = makeCanvas(host, cssW, pristine.width, pristine.height);
        var ctx = cv.getContext('2d');
        return {
          tokens: tokens.map(function (t) { return t.str; }), text: text,
          apply: function (n, pref) { paintCanvas(ctx, pristine, tokens, n, pref, !hasText); }
        };
      }
    };
  }
  function scaleTok(t, f) {
    return { str: t.str, x0: t.x0 * f, x1: t.x1 * f, y: t.y * f, h: t.h * f, y0: t.y0 === null ? null : t.y0 * f, y1: t.y1 === null ? null : t.y1 * f, font: null };
  }

  /* ---------- Images ---------- */
  async function loadImage(file) {
    var url = URL.createObjectURL(file);
    try {
      var img = await new Promise(function (ok, bad) { var i = new Image(); i.onload = function () { ok(i); }; i.onerror = function () { bad(new Error('This image format could not be opened. Try a JPG or PNG.')); }; i.src = url; });
      var big = Math.max(img.naturalWidth, img.naturalHeight);
      var scale = big > 3200 ? 3200 / big : big < 2400 ? 2400 / big : 1;
      var c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * scale); c.height = Math.round(img.naturalHeight * scale);
      var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      return c;
    } finally { URL.revokeObjectURL(url); }
  }
  function openImages(files, title) {
    var cache = {};
    return {
      kind: 'image', title: title, pages: files.length,
      render: async function (i, host, zoom, progress) {
        if (!cache[i]) {
          progress && progress('Preparing photo', 0);
          var src = await loadImage(files[i]);
          cache[i] = { src: src, r: await ocr(src, progress, files.length > 1 ? 'photo ' + (i + 1) : 'photo') };
        }
        var src2 = cache[i].src;
        var cssW = Math.floor(host.clientWidth * zoom);
        var dpr = pixelRatio(cssW, src2.height / src2.width);
        var pw = Math.min(src2.width, cssW * dpr), f = pw / src2.width;
        var pristine = document.createElement('canvas');
        pristine.width = Math.round(pw); pristine.height = Math.round(src2.height * f);
        pristine.getContext('2d').drawImage(src2, 0, 0, pristine.width, pristine.height);
        var tokens = cache[i].r.tokens.map(function (t) { return scaleTok(t, f); });
        var cv = makeCanvas(host, cssW, pristine.width, pristine.height);
        var ctx = cv.getContext('2d');
        return {
          tokens: tokens.map(function (t) { return t.str; }), text: cache[i].r.text,
          apply: function (n, pref) { paintCanvas(ctx, pristine, tokens, n, pref, true); }
        };
      }
    };
  }

  /* ---------- OCR (tesseract.js) ---------- */
  var workerP = null, ocrCb = null;
  function getWorker() {
    if (!workerP) {
      var opts = {
        workerPath: CDN ? CDN.tessWorker : abs('vendor/worker.min.js'),
        corePath: CDN ? CDN.tessCore : abs('vendor/core/'),
        workerBlobURL: !!CDN,
        logger: function (m) { if (ocrCb) ocrCb(m); }
      };
      if (!CDN) opts.langPath = abs('vendor/lang');
      workerP = Tesseract.createWorker(['eng', 'spa'], 1, opts);
      workerP.catch(function () { workerP = null; });
    }
    return workerP;
  }
  function splitWord(wd) {
    var whole = [{ text: wd.text, x0: wd.bbox.x0, x1: wd.bbox.x1 }];
    var sy = (wd.symbols || []).filter(function (s) { return s.text && s.text.trim(); });
    if (sy.length < 2) return whole;
    var hs = sy.map(function (s) { return s.bbox.y1 - s.bbox.y0; }).sort(function (a, b) { return a - b; });
    var h = hs[Math.floor(hs.length / 2)] || 10;
    var out = [], cur = null;
    sy.forEach(function (s, i) {
      if (cur && s.bbox.x0 - sy[i - 1].bbox.x1 > 0.3 * h) { out.push(cur); cur = null; }
      if (!cur) cur = { text: '', x0: s.bbox.x0, x1: s.bbox.x1 };
      cur.text += s.text; cur.x1 = Math.max(cur.x1, s.bbox.x1);
    });
    out.push(cur);
    if (out.length > 1 && !CT.isChordToken(wd.text) && out.every(function (p) { return CT.isChordToken(p.text); })) return out;
    return whole;
  }
  function linesOf(data) {
    var out = [];
    (data.blocks || []).forEach(function (b) { (b.paragraphs || []).forEach(function (p) { (p.lines || []).forEach(function (l) { out.push(l); }); }); });
    return out;
  }
  function wordsOf(l, dx, dy) {
    dx = dx || 0; dy = dy || 0;
    var y = (l.baseline ? (l.baseline.y0 + l.baseline.y1) / 2 : l.bbox.y1) + dy;
    var h = l.bbox.y1 - l.bbox.y0, res = [];
    (l.words || []).forEach(function (wd) {
      if (wd.confidence < 25 && wd.text.length < 2 && !/[A-G]/.test(wd.text)) return;
      splitWord(wd).forEach(function (p) {
        res.push({ x: p.x0 + dx, y: y, w: p.x1 - p.x0, h: h, y0: wd.bbox.y0 + dy, y1: wd.bbox.y1 + dy, str: p.text, family: 'Arial, sans-serif' });
      });
    });
    return res;
  }
  function overlaps(a, b) { return a.x < b.x + b.w && b.x < a.x + a.w; }
  function mergeItems(first, second) {
    var ok = function (t) { return CT.isChordToken(t.str); };
    var out = second.map(function (s2) {
      if (ok(s2)) return s2;
      var o = first.filter(function (f) { return overlaps(f, s2) && ok(f); });
      return o.length === 1 ? o[0] : s2;
    });
    first.forEach(function (f) { if (ok(f) && !out.some(function (s2) { return overlaps(f, s2); })) out.push(f); });
    return out;
  }
  var CHORD_CHARS = 'ABCDEFGLMRSabdeijlmnosu#0123456789/()+-|';
  async function ocr(image, progress, label) {
    ocrCb = function (m) {
      var names = { 'loading tesseract core': 'Loading the photo reader', 'initializing tesseract': 'Starting the photo reader', 'loading language traineddata': 'Loading English and Spanish letters', 'initializing api': 'Starting the photo reader', 'recognizing text': 'Reading ' + (label || 'photo') };
      progress && progress(names[m.status] || m.status, m.progress || 0);
    };
    var w;
    try { w = await getWorker(); }
    catch (e) { console.error(e); throw new Error('The photo reader could not load here. PDF and Word files still work, or use Paste.'); }
    await w.setParameters({ tessedit_pageseg_mode: '6', tessedit_char_whitelist: '' });
    var res = await w.recognize(image, {}, { blocks: true });
    var lines = linesOf(res.data).map(function (l) { return { l: l, items: wordsOf(l) }; });
    var cand = lines.filter(function (L) {
      var toks = L.items.map(function (i) { return i.str; });
      if (!toks.length || toks.some(function (t) { return /:/.test(t) || /[a-z]{5,}/.test(t); })) return false;
      return toks.filter(CT.isChordToken).length / toks.length >= 0.5;
    });
    if (cand.length) {
      ocrCb = null;
      await w.setParameters({ tessedit_pageseg_mode: '7', tessedit_char_whitelist: CHORD_CHARS });
      for (var i = 0; i < cand.length; i++) {
        progress && progress('Checking chords', (i + 1) / cand.length);
        var L = cand[i], bb = L.l.bbox, h = bb.y1 - bb.y0;
        var top = Math.max(0, Math.round(bb.y0 - h * 0.35));
        var rh = Math.min(Math.round(h * 1.7), image.height - top);
        try {
          var pad = Math.round(h * 0.6);
          var cc = document.createElement('canvas'); cc.width = image.width + pad * 2; cc.height = rh + pad * 2;
          var cg = cc.getContext('2d'); cg.fillStyle = '#fff'; cg.fillRect(0, 0, cc.width, cc.height);
          cg.drawImage(image, 0, top, image.width, rh, pad, pad, image.width, rh);
          var r2 = await w.recognize(cc, {}, { blocks: true });
          var items = [];
          linesOf(r2.data).forEach(function (l2) { items = items.concat(wordsOf(l2, -pad, top - pad)); });
          items.forEach(function (it) { it.y = L.items[0].y; it.h = L.items[0].h; });
          L.items = mergeItems(L.items, items);
          for (var k = 0; k < L.items.length; k++) {
            var it = L.items[k];
            if (CT.isChordToken(it.str) || it.str.length > 6) continue;
            await w.setParameters({ tessedit_pageseg_mode: '8' });
            var c3 = document.createElement('canvas'), p3 = Math.round(h * 0.8);
            var cw = Math.round(it.w + h * 0.4);
            c3.width = cw + p3 * 2; c3.height = rh + p3 * 2;
            var g3 = c3.getContext('2d'); g3.fillStyle = '#fff'; g3.fillRect(0, 0, c3.width, c3.height);
            g3.drawImage(image, Math.max(0, it.x - h * 0.2), top, cw, rh, p3, p3, cw, rh);
            var t3 = ((await w.recognize(c3)).data.text || '').trim();
            if (CT.isChordToken(t3)) L.items[k] = Object.assign({}, it, { str: t3 });
            await w.setParameters({ tessedit_pageseg_mode: '7' });
          }
        } catch (e) { console.warn(e); }
      }
      await w.setParameters({ tessedit_pageseg_mode: '6', tessedit_char_whitelist: '' });
    }
    var all = [];
    lines.forEach(function (L) { all = all.concat(L.items); });
    return analyze(all);
  }

  /* ---------- Word .docx: rebuilt as HTML with its fonts, colours, sizes and spacing ---------- */
  var W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  var HL = { yellow: '#ffff00', green: '#00ff00', cyan: '#00ffff', magenta: '#ff00ff', blue: '#0000ff', red: '#ff0000', darkBlue: '#000080', darkCyan: '#008080', darkGreen: '#008000', darkMagenta: '#800080', darkRed: '#800000', darkYellow: '#808000', darkGray: '#808080', lightGray: '#c0c0c0', black: '#000000', white: '#ffffff' };
  function kid(el, name) { if (!el) return null; for (var c = el.firstChild; c; c = c.nextSibling) if (c.nodeType === 1 && c.localName === name) return c; return null; }
  function att(el, name) { return el ? el.getAttributeNS(W, name) || el.getAttribute('w:' + name) : null; }
  function onOff(el) { if (!el) return undefined; var v = att(el, 'val'); return !(v === '0' || v === 'false' || v === 'none'); }

  function readRPr(rpr, theme) {
    var p = {};
    if (!rpr) return p;
    var v;
    if ((v = onOff(kid(rpr, 'b'))) !== undefined) p.b = v;
    if ((v = onOff(kid(rpr, 'i'))) !== undefined) p.i = v;
    if ((v = onOff(kid(rpr, 'strike'))) !== undefined) p.s = v;
    if ((v = onOff(kid(rpr, 'caps'))) !== undefined) p.caps = v;
    var u = kid(rpr, 'u'); if (u) p.u = att(u, 'val') !== 'none';
    var c = kid(rpr, 'color'); if (c && att(c, 'val') && att(c, 'val') !== 'auto') p.color = '#' + att(c, 'val');
    var sz = kid(rpr, 'sz'); if (sz && att(sz, 'val')) p.sz = +att(sz, 'val') / 2;
    var f = kid(rpr, 'rFonts');
    if (f) {
      var name = att(f, 'ascii') || att(f, 'hAnsi');
      var th = att(f, 'asciiTheme') || att(f, 'hAnsiTheme');
      if (name) p.font = name; else if (th) p.font = /major/i.test(th) ? theme.major : theme.minor;
    }
    var hl = kid(rpr, 'highlight'); if (hl && HL[att(hl, 'val')]) p.bg = HL[att(hl, 'val')];
    var shd = kid(rpr, 'shd'); if (shd && att(shd, 'fill') && !/auto/i.test(att(shd, 'fill'))) p.bg = p.bg || '#' + att(shd, 'fill');
    var va = kid(rpr, 'vertAlign'); if (va) p.va = att(va, 'val');
    return p;
  }
  function readPPr(ppr) {
    var p = {};
    if (!ppr) return p;
    var jc = kid(ppr, 'jc'); if (jc) p.jc = att(jc, 'val');
    var sp = kid(ppr, 'spacing');
    if (sp) {
      if (att(sp, 'before') !== null && att(sp, 'before') !== '') p.before = +att(sp, 'before');
      if (att(sp, 'after') !== null && att(sp, 'after') !== '') p.after = +att(sp, 'after');
      if (att(sp, 'line')) { p.line = +att(sp, 'line'); p.lineRule = att(sp, 'lineRule') || 'auto'; }
    }
    var ind = kid(ppr, 'ind');
    if (ind) {
      var l = att(ind, 'left') || att(ind, 'start'); if (l) p.left = +l;
      var fl = att(ind, 'firstLine'); if (fl) p.first = +fl;
      var hg = att(ind, 'hanging'); if (hg) p.first = -hg;
    }
    var tabs = kid(ppr, 'tabs');
    if (tabs) {
      p.tabs = [];
      for (var t = tabs.firstChild; t; t = t.nextSibling) if (t.nodeType === 1 && att(t, 'val') !== 'clear') p.tabs.push(+att(t, 'pos'));
    }
    if (onOff(kid(ppr, 'pageBreakBefore'))) p.pbb = true;
    return p;
  }
  function assign(a, b) { for (var k in b) if (b[k] !== undefined) a[k] = b[k]; return a; }

  async function openDocx(buf, title) {
    var zip = await JSZip.loadAsync(buf);
    var f = zip.file('word/document.xml');
    if (!f) throw new Error('This does not look like a Word .docx file.');
    var parse = function (s) { return new DOMParser().parseFromString(s, 'application/xml'); };
    var doc = parse(await f.async('string'));
    var theme = { minor: 'Calibri', major: 'Calibri Light' };
    var tf = zip.file('word/theme/theme1.xml');
    if (tf) {
      var tx = parse(await tf.async('string'));
      var mn = tx.getElementsByTagName('a:minorFont')[0], mj = tx.getElementsByTagName('a:majorFont')[0];
      var lat = function (e) { var l = e && e.getElementsByTagName('a:latin')[0]; return l && l.getAttribute('typeface'); };
      theme.minor = lat(mn) || theme.minor; theme.major = lat(mj) || theme.major;
    }
    var defR = { font: theme.minor, sz: 11 }, defP = { after: 0, line: 240, lineRule: 'auto' };
    var styles = {};
    var sf = zip.file('word/styles.xml');
    if (sf) {
      var sx = parse(await sf.async('string'));
      var dd = sx.getElementsByTagNameNS(W, 'docDefaults')[0];
      if (dd) {
        var rpd = dd.getElementsByTagNameNS(W, 'rPr')[0]; assign(defR, readRPr(rpd, theme));
        var ppd = dd.getElementsByTagNameNS(W, 'pPr')[0]; assign(defP, readPPr(ppd));
      }
      Array.prototype.forEach.call(sx.getElementsByTagNameNS(W, 'style'), function (s) {
        var based = kid(s, 'basedOn');
        styles[att(s, 'styleId')] = { type: att(s, 'type'), based: based && att(based, 'val'), r: readRPr(kid(s, 'rPr'), theme), p: readPPr(kid(s, 'pPr')), def: att(s, 'default') === '1' };
      });
    }
    var defPara = null;
    for (var id in styles) if (styles[id].type === 'paragraph' && styles[id].def) defPara = id;
    function styleChain(id, key, out, depth) {
      var s = styles[id];
      if (!s || depth > 10) return out;
      styleChain(s.based, key, out, (depth || 0) + 1);
      return assign(out, s[key]);
    }
    var body = doc.getElementsByTagNameNS(W, 'body')[0] || doc.documentElement;
    var sect = body.getElementsByTagNameNS(W, 'sectPr');
    sect = sect[sect.length - 1];
    var pg = { w: 12240, h: 15840, top: 1440, bottom: 1440, left: 1440, right: 1440 };
    if (sect) {
      var sz = kid(sect, 'pgSz'); if (sz) { pg.w = +att(sz, 'w') || pg.w; pg.h = +att(sz, 'h') || pg.h; }
      var mar = kid(sect, 'pgMar'); if (mar) ['top', 'bottom', 'left', 'right'].forEach(function (k) { var v = att(mar, k); if (v !== null && v !== '') pg[k] = Math.abs(+v); });
    }

    // Walk paragraphs into pages -> paragraphs -> lines -> runs
    var pages = [[]];
    var paras = Array.prototype.filter.call(body.getElementsByTagNameNS(W, 'p'), function (p) {
      for (var n = p.parentNode; n; n = n.parentNode) if (n.localName === 'Fallback' || n.localName === 'txbxContent') return false;
      return true;
    });
    var sawText = false;
    paras.forEach(function (p) {
      var ppr = kid(p, 'pPr');
      var ps = kid(ppr, 'pStyle');
      var sid = ps ? att(ps, 'val') : defPara;
      var pp = assign(assign(assign({}, defP), styleChain(sid, 'p', {})), readPPr(ppr));
      var pr = assign(assign({}, defR), styleChain(sid, 'r', {}));
      var para = { p: pp, lines: [[]] };
      function newPage() {
        if (!sawText) return;
        var cur = para.lines;
        var hasContent = cur.some(function (l) { return l.length; });
        if (hasContent) { pages[pages.length - 1].push(para); para = { p: assign({}, pp, { before: 0, first: 0 }), lines: [[]] }; }
        pages.push([]);
        sawText = false;
      }
      if (pp.pbb) newPage();
      function walk(node, rp) {
        for (var c = node.firstChild; c; c = c.nextSibling) {
          if (c.nodeType !== 1) continue;
          var ln = c.localName;
          if (ln === 'pPr' || ln === 'rPr' || ln === 'del' || ln === 'p' || ln === 'instrText' || ln === 'Fallback' || ln === 'drawing' || ln === 'pict') continue;
          if (ln === 'r') {
            var rs = kid(kid(c, 'rPr'), 'rStyle');
            var rr = assign(assign(assign({}, rp), rs ? styleChain(att(rs, 'val'), 'r', {}) : {}), readRPr(kid(c, 'rPr'), theme));
            walk(c, rr);
          } else if (ln === 't') {
            var s = c.textContent;
            if (s) { para.lines[para.lines.length - 1].push({ t: s, r: rp }); if (s.trim()) sawText = true; }
          } else if (ln === 'tab') {
            para.lines[para.lines.length - 1].push({ tab: true, r: rp });
          } else if (ln === 'br' || ln === 'cr') {
            if (att(c, 'type') === 'page') newPage(); else para.lines.push([]);
          } else if (ln === 'lastRenderedPageBreak') {
            newPage();
          } else if (ln === 'noBreakHyphen') {
            para.lines[para.lines.length - 1].push({ t: '-', r: rp });
          } else {
            walk(c, rp);
          }
        }
      }
      walk(p, pr);
      pages[pages.length - 1].push(para);
    });
    pages = pages.filter(function (pgx) { return pgx.some(function (pa) { return pa.lines.some(function (l) { return l.some(function (r) { return r.tab || (r.t && r.t.trim()); }); }); }); });
    if (!pages.length) pages = [[]];

    var tw = function (v) { return (v / 20) + 'pt'; };
    function runStyle(r) {
      var s = '';
      if (r.font) s += 'font-family:"' + r.font.replace(/"/g, '') + '",' + (/courier|consolas|mono/i.test(r.font) ? 'monospace' : /times|georgia|garamond|cambria|serif/i.test(r.font) ? 'serif' : 'Arial,sans-serif') + ';';
      if (r.sz) s += 'font-size:' + (r.va && r.va !== 'baseline' ? r.sz * 0.65 : r.sz) + 'pt;';
      if (r.b) s += 'font-weight:700;';
      if (r.i) s += 'font-style:italic;';
      if (r.u || r.s) s += 'text-decoration:' + (r.u ? 'underline ' : '') + (r.s ? 'line-through' : '') + ';';
      if (r.color && /^#[0-9a-f]{6}$/i.test(r.color)) s += 'color:' + r.color + ';';
      if (r.bg && /^#[0-9a-f]{6}$/i.test(r.bg)) s += 'background:' + r.bg + ';';
      if (r.caps) s += 'text-transform:uppercase;';
      if (r.va === 'superscript') s += 'vertical-align:super;'; else if (r.va === 'subscript') s += 'vertical-align:sub;';
      return s;
    }
    function el(tag, cls, style) { var e = document.createElement(tag); if (cls) e.className = cls; if (style) e.setAttribute('style', style); return e; }

    function buildPage(paras) {
      var paper = el('div', 'docx-page', 'width:' + tw(pg.w) + ';min-height:' + tw(pg.h) + ';padding:' + tw(pg.top) + ' ' + tw(pg.right) + ' ' + tw(pg.bottom) + ' ' + tw(pg.left) + ';');
      var tabsToFix = [];
      paras.forEach(function (pa) {
        var p = pa.p;
        var st = 'margin:0;white-space:pre-wrap;position:relative;';
        st += 'margin-top:' + tw(p.before || 0) + ';margin-bottom:' + tw(p.after || 0) + ';';
        if (p.left) st += 'padding-left:' + tw(p.left) + ';';
        if (p.first) st += 'text-indent:' + tw(p.first) + ';';
        if (p.jc) st += 'text-align:' + ({ center: 'center', right: 'right', end: 'right', both: 'justify' }[p.jc] || 'left') + ';';
        if (p.line) st += p.lineRule === 'auto' ? 'line-height:' + (p.line / 240 * 1.17).toFixed(3) + ';' : 'line-height:' + tw(p.line) + ';';
        var pe = el('p', 'dp', st);
        pa.lines.forEach(function (line, li) {
          if (li) pe.appendChild(document.createElement('br'));
          var text = line.map(function (r) { return r.tab ? '\t' : r.t; }).join('');
          var chordLine = CT.isChordLine(text.replace(/\t/g, ' '));
          if (!line.length) { pe.appendChild(document.createTextNode('​')); return; }
          if (!chordLine) {
            line.forEach(function (r) {
              if (r.tab) { var tb = el('span', 'tab', runStyle(r.r)); tb.textContent = ' '; pe.appendChild(tb); tabsToFix.push({ span: tb, para: pe, stops: p.tabs || [], left: p.left || 0 }); }
              else { var s = el('span', '', runStyle(r.r)); s.textContent = r.t; pe.appendChild(s); }
            });
            return;
          }
          // Chord line: each chord word becomes its own span (styled like its first letter) so it can be swapped in place
          var chars = [];
          line.forEach(function (r) { if (r.tab) chars.push({ c: '\t', r: r.r }); else for (var k = 0; k < r.t.length; k++) chars.push({ c: r.t[k], r: r.r }); });
          var re = /\S+|\s+/g, m, full = chars.map(function (x) { return x.c; }).join('');
          while ((m = re.exec(full))) {
            var seg = m[0], start = m.index;
            if (/\S/.test(seg)) {
              var isC = CT.isChordToken(seg);
              var sp = el('span', isC ? 'ch' : '', runStyle(chars[start].r));
              sp.textContent = seg;
              if (isC) sp.dataset.o = seg;
              pe.appendChild(sp);
            } else {
              var k2 = start;
              while (k2 < start + seg.length) {
                var rr = chars[k2].r;
                if (chars[k2].c === '\t') { var tb2 = el('span', 'tab', runStyle(rr)); tb2.textContent = ' '; pe.appendChild(tb2); tabsToFix.push({ span: tb2, para: pe, stops: p.tabs || [], left: p.left || 0 }); k2++; continue; }
                var txt = '';
                while (k2 < start + seg.length && chars[k2].r === rr && chars[k2].c !== '\t') { txt += chars[k2].c; k2++; }
                var ws = el('span', '', runStyle(rr)); ws.textContent = txt; pe.appendChild(ws);
              }
            }
          }
        });
        paper.appendChild(pe);
      });
      return { paper: paper, tabs: tabsToFix };
    }

    return {
      kind: 'docx', title: title, pages: pages.length,
      render: async function (i, host, zoom) {
        var built = buildPage(pages[i]);
        var wrap = el('div', 'docx-wrap');
        wrap.appendChild(built.paper);
        host.appendChild(wrap);
        var pxPerPt = 4 / 3;
        // Tabs: stretch each tab to the next tab stop, like Word does
        built.tabs.forEach(function (t) {
          t.span.style.display = 'inline-block';
          t.span.style.width = '0px';
          var pr = t.para.getBoundingClientRect(), sr = t.span.getBoundingClientRect();
          var x = (sr.left - pr.left) / pxPerPt; // pt from the left margin, where Word measures tab stops
          var stops = t.stops.map(function (v) { return v / 20; }).filter(function (v) { return v > x + 0.5; });
          var next = stops.length ? stops[0] : (Math.floor(x / 36) + 1) * 36;
          t.span.style.width = ((next - x) * pxPerPt) + 'px';
        });
        // Lock every chord to its original width so a longer name never pushes the next chord
        var chs = Array.prototype.slice.call(built.paper.querySelectorAll('.ch'));
        var widths = chs.map(function (c) { return c.getBoundingClientRect().width; });
        chs.forEach(function (c, k) { c.style.display = 'inline-block'; c.style.width = widths[k] + 'px'; c.style.whiteSpace = 'nowrap'; c.style.textIndent = '0'; });
        // Fit the page to the screen
        var natW = built.paper.offsetWidth;
        var s = (host.clientWidth * zoom) / natW;
        built.paper.style.transform = 'scale(' + s + ')';
        built.paper.style.transformOrigin = '0 0';
        wrap.style.width = (natW * s) + 'px';
        wrap.style.height = (built.paper.offsetHeight * s) + 'px';
        return {
          tokens: chs.map(function (c) { return c.dataset.o; }),
          text: '',
          getText: function () { return built.paper.innerText; },
          apply: function (n, pref) { chs.forEach(function (c) { c.textContent = n ? CT.transposeToken(c.dataset.o, n, pref) : c.dataset.o; }); }
        };
      }
    };
  }

  /* ---------- Plain text (pasted or .txt) ---------- */
  function openText(text, title) {
    return {
      kind: 'text', title: title, pages: 1, text: text,
      render: async function (i, host) {
        var pre = document.createElement('pre');
        pre.className = 'textsong';
        host.appendChild(pre);
        var view = {
          tokens: [], text: text,
          apply: function (n, pref) {
            var out = CT.transposeText(this.text, n, pref);
            var esc = function (s) { return s.replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; }); };
            pre.innerHTML = out.split('\n').map(function (l) { return CT.isChordLine(l) ? '<span class="c">' + esc(l) + '</span>' : esc(l); }).join('\n');
            var longest = Math.max(20, Math.max.apply(null, out.split('\n').map(function (l) { return l.length; })));
            pre.style.fontSize = (window.HS_TEXT_FS || Math.max(11, Math.min(22, host.clientWidth / (longest * 0.6)))) + 'px';
          }
        };
        text.split('\n').forEach(function (l) { if (CT.isChordLine(l)) CT.tokensOf(l).forEach(function (t) { if (CT.isChordToken(t.text)) view.tokens.push(t.text); }); });
        return view;
      }
    };
  }

  async function open(files, progress) {
    files = Array.prototype.slice.call(files);
    var f = files[0];
    var name = f.name || 'Song';
    var ext = (name.split('.').pop() || '').toLowerCase();
    var title = name.replace(/\.[^.]+$/, '').replace(/_+/g, ' ');
    var isImg = function (x) { return /^image\//.test(x.type) || /\.(png|jpe?g|gif|webp|bmp|heic|heif)$/i.test(x.name || ''); };
    if (ext === 'pdf' || f.type === 'application/pdf') { progress('Opening PDF', 0.1); return openPdf(new Uint8Array(await f.arrayBuffer()), title, progress); }
    if (ext === 'docx') { progress('Opening Word file', 0.3); return openDocx(await f.arrayBuffer(), title); }
    if (ext === 'doc') throw new Error('Old .doc files are not supported. In Word, use Save As and pick .docx or PDF.');
    if (isImg(f)) return openImages(files.filter(isImg), files.length > 1 ? title + ' and ' + (files.length - 1) + ' more' : title);
    return openText((await f.text()).replace(/\r\n?/g, '\n').replace(/\t/g, '        '), title);
  }

  window.Docs = { open: open, openText: openText };
})();
