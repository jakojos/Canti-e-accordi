/* Lettura del testo di un PDF (con pdf.js) mantenendo le posizioni delle parole,
   per dividere il libro in canti con lo stesso metodo usato per le foto (ocr.js). */
(function (global) {
  'use strict';
  function loadScript(src) {
    return new Promise(function (ok, ko) {
      var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = function () { ko(new Error('impossibile caricare ' + src)); };
      document.head.appendChild(s);
    });
  }
  var ready = null;
  function load() {
    if (!ready) {
      ready = loadScript('pdfjs/pdf.min.js').then(function () { return loadScript('pdfjs/pdf.worker.min.js'); }).then(function () {
        // il worker gira nella pagina stessa (niente worker separato: più semplice in WebView)
        global.pdfjsLib.GlobalWorkerOptions.workerSrc = 'pdfjs/pdf.worker.min.js';
      });
    }
    return ready;
  }

  function pageWords(items, viewport, scale) {
    var lines = [];
    items.forEach(function (it) {
      if (!it.str || !it.str.trim()) return;
      var tr = it.transform;
      var fh = Math.hypot(tr[2], tr[3]) || it.height || 10;
      var p = viewport.convertToViewportPoint(tr[4], tr[5]);
      var x = p[0], base = p[1];
      var top = base - fh * scale * 0.82, bottom = base + fh * scale * 0.2;
      var w = (it.width || fh * it.str.length * 0.5) * scale;
      var cw = w / it.str.length;
      var fk = it.fontName + '|' + Math.round(fh);
      var re = /\S+/g, m;
      while ((m = re.exec(it.str))) {
        lines.push({ t: m[0], x0: x + m.index * cw, x1: x + (m.index + m[0].length) * cw, y0: top, y1: bottom, base: base, fh: fh * scale, f: fk,
          lead: m.index === 0 && !/^\s/.test(it.str), trail: m.index + m[0].length === it.str.length });
      }
    });
    // pezzi della stessa parola spezzati in più elementi (es. "Re" + "-"): si riuniscono
    lines.sort(function (a, b) { return (Math.abs(a.base - b.base) < a.fh * 0.3 ? 0 : a.base - b.base) || a.x0 - b.x0; });
    var out = [];
    lines.forEach(function (w) {
      var pv = out[out.length - 1];
      if (pv && Math.abs(pv.base - w.base) < Math.max(pv.fh, w.fh) * 0.3 && w.x0 - pv.x1 < Math.min(pv.fh, w.fh) * 0.12 && w.x0 >= pv.x0) {
        pv.t += w.t; pv.x1 = Math.max(pv.x1, w.x1); pv.y0 = Math.min(pv.y0, w.y0); pv.y1 = Math.max(pv.y1, w.y1);
        return;
      }
      out.push({ t: w.t, x0: w.x0, x1: w.x1, y0: w.y0, y1: w.y1, base: w.base, fh: w.fh, f: w.f });
    });
    return out.map(function (w) { return { w: [{ t: w.t, x0: w.x0, x1: w.x1, y0: w.y0, y1: w.y1, f: w.f }] }; });
  }

  // bytes: Uint8Array. onPage(i, n). Restituisce {pages:[...], chars}
  function extract(bytes, onPage) {
    return load().then(function () {
      return global.pdfjsLib.getDocument({ data: bytes, isEvalSupported: false, disableFontFace: true }).promise;
    }).then(function (pdf) {
      var n = pdf.numPages, pages = [], chars = 0, i = 0;
      function next() {
        if (i >= n) return Promise.resolve({ pages: pages, chars: chars, numPages: n });
        var idx = ++i;
        return pdf.getPage(idx).then(function (page) {
          var scale = 200 / 72;
          var vp = page.getViewport({ scale: scale });
          return page.getTextContent().then(function (tc) {
            var lines = pageWords(tc.items, vp, scale);
            lines.forEach(function (l) { l.w.forEach(function (w) { chars += w.t.length; }); });
            pages.push({ width: vp.width, height: vp.height, lines: lines });
            page.cleanup();
            if (onPage) onPage(idx - 1, n);
            return new Promise(function (r) { setTimeout(r, 0); }).then(next);
          });
        });
      }
      return next();
    });
  }

  global.PdfText = { extract: extract, load: load };
})(window);
