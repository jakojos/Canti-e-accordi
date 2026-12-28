/* Canti e Accordi, app web (iPhone, iPad e ogni browser).
   L'app e' la stessa dell'APK per Android: qui window.Android fa nel browser quello che sul telefono fa Android.
   - I dati (canti, correzioni degli spartiti, registrazioni) stanno nella memoria del browser (IndexedDB). All'avvio
     si leggono tutti, poi l'app parte: cosi' le chiamate che l'app fa ad Android (che rispondono subito) restano uguali.
   - I libri e gli spartiti NON sono nel sito: arrivano dal "file dei libri" (uno zip), che si importa una volta e
     resta nel telefono. Dentro ci sono libri_inclusi.js e spartiti/*.js, gli stessi file dell'APK.
   - Foto e PDF fatti di immagini: Tesseract.js (cartella ocr), come nel programma per PC.
   - File che escono dall'app: il foglio "Condividi" dell'iPhone (WhatsApp, Salva in File...), o lo scaricamento. */
(function () {
  'use strict';
  var VERSIONE = (document.currentScript && document.currentScript.getAttribute('data-versione')) || '';
  window.CANTI_WEB_VERSIONE = '0.32 web' + (VERSIONE ? ' ' + VERSIONE : '');
  var SEGNO_LIBRI = 'canti-accordi-web-libri.json';
  var SCRIPT_APP = ["revisioni/indice.js", "chords.js", "chitarra.js", "rigo.js", "ocr.js", "pdftext.js", "suona.js", "registrazioni.js", "registra.js", "sillabe.js", "esporta.js", "spartiti.js", "accordi.js", "app.js"];      // scritto da prepara_web.py: gli script dell'index.html dell'APK, nello stesso ordine
  var MAX_AUDIO = 300 * 1024 * 1024;
  var IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var STANDALONE = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;

  // ---------------------------------------------------------------- memoria del browser (IndexedDB)
  // kv: canti ("canti") e archivio degli spartiti ("sp:<chiave>"); file: i file del libro importato (percorso -> testo);
  // rec: registrazioni finite (nome -> Blob); part: pezzi delle registrazioni in corso ("<nome>#000001" -> byte)
  var db = null;
  function apri() {
    return new Promise(function (ok, ko) {
      var r = indexedDB.open('canti-accordi', 1);
      r.onupgradeneeded = function () {
        var d = r.result;
        ['kv', 'file', 'rec', 'part'].forEach(function (s) { if (!d.objectStoreNames.contains(s)) d.createObjectStore(s); });
      };
      r.onsuccess = function () { ok(r.result); };
      r.onerror = function () { ko(r.error || new Error('memoria del browser non disponibile')); };
      r.onblocked = function () { ko(new Error('l\u2019app \u00e8 aperta in un\u2019altra finestra: chiudila e riprova')); };
    });
  }
  function tx(store, modo, fn) {
    return new Promise(function (ok, ko) {
      var t = db.transaction(store, modo), s = t.objectStore(store), out;
      out = fn(s);
      t.oncomplete = function () { ok(out && out.result !== undefined ? out.result : out); };
      t.onerror = function () { ko(t.error || new Error('errore della memoria del browser')); };
      t.onabort = function () { ko(t.error || new Error('memoria del browser piena?')); };
    });
  }
  function tutti(store, filtro) {           // -> [{k, v}]
    return new Promise(function (ok, ko) {
      var l = [], t = db.transaction(store, 'readonly'), c = t.objectStore(store).openCursor();
      c.onsuccess = function () { var x = c.result; if (!x) return; if (!filtro || filtro(x.key)) l.push({ k: x.key, v: x.value }); x.continue(); };
      t.oncomplete = function () { ok(l); };
      t.onerror = function () { ko(t.error); };
    });
  }
  function chiavi(store) {
    return new Promise(function (ok, ko) {
      var t = db.transaction(store, 'readonly'), s = t.objectStore(store), r = s.getAllKeys ? s.getAllKeys() : null, l = [];
      if (r) { r.onsuccess = function () { l = r.result; }; }
      else { var c = s.openKeyCursor(); c.onsuccess = function () { if (c.result) { l.push(c.result.key); c.result.continue(); } }; }
      t.oncomplete = function () { ok(l); };
      t.onerror = function () { ko(t.error); };
    });
  }
  function leggi(store, k) { return tx(store, 'readonly', function (s) { return s.get(k); }); }
  // le scritture partono subito; se una non riesce lo si dice (una volta ogni tanto)
  var avvisoScrittura = 0, inScrittura = 0;
  function scrivi(store, k, v) {
    inScrittura++;
    return tx(store, 'readwrite', function (s) { if (v === undefined) s.delete(k); else s.put(v, k); }).then(function () { inScrittura--; }, function (e) {
      inScrittura--;
      if (Date.now() - avvisoScrittura > 20000) { avvisoScrittura = Date.now(); toast('Attenzione: salvataggio non riuscito (' + dico(e) + ')'); }
      throw e;
    });
  }

  // quello che l'app legge "subito": tutto in memoria
  var kv = {};                 // chiave -> testo
  var recs = {};               // nome -> { blob, b }
  var parti = {};              // nome -> { pezzi: [Uint8Array], b }
  var libri = null;            // il file dei libri importato: { libro, creato, spartiti, ... } oppure null
  var testoLibri = '';         // libri_inclusi.js del file dei libri

  // ---------------------------------------------------------------- piccole cose
  function dico(e) { var m = (e && (e.message || e.name)) || (typeof e === 'string' ? e : ''); return String(m || 'errore sconosciuto').slice(0, 160); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function toast(msg) {
    var t = document.getElementById('toast'); if (!t) return;
    t.textContent = msg; t.classList.remove('hidden');
    clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.add('hidden'); }, 2600);
  }
  function b64(bytes) { var s = ''; for (var i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); }
  function daB64(t) { var s = atob(t || ''), b = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; }
  function peso(b) { b = b || 0; return b >= 1048576 ? (b / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(b / 1024)) + ' kB'; }
  function leggiFile(f) {
    if (f.arrayBuffer) return f.arrayBuffer().then(function (b) { return new Uint8Array(b); });
    return new Promise(function (ok, ko) { var r = new FileReader(); r.onload = function () { ok(new Uint8Array(r.result)); }; r.onerror = function () { ko(new Error('non riesco a leggere il file')); }; r.readAsArrayBuffer(f); });
  }
  function testoDa(bytes) {
    var t;
    try { t = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch (e) { t = new TextDecoder('windows-1252').decode(bytes); }
    return t.replace(/^\ufeff/, '');
  }
  // una finestra sopra a tutto, che non dipende da quelle dell'app
  function finestra(html) {
    var ov = document.createElement('div');
    ov.className = 'overlay center webov';
    ov.innerHTML = '<div class="panel webfin">' + html + '</div>';
    document.body.appendChild(ov);
    return ov;
  }
  // il selettore di file del telefono
  function scegli(accept, multipli, cb, cattura) {
    var inp = document.createElement('input');
    inp.type = 'file';
    if (accept) inp.accept = accept;
    if (multipli) inp.multiple = true;
    if (cattura) inp.setAttribute('capture', cattura);
    inp.style.display = 'none';
    inp.onchange = function () { var l = Array.prototype.slice.call(inp.files || []); inp.remove(); if (l.length) cb(l); };
    document.body.appendChild(inp);
    inp.click();
  }

  // ---------------------------------------------------------------- nomi dei file audio (come in Android)
  var EST_AUDIO = ['.mp3', '.wav', '.m4a', '.mp4', '.aac', '.ogg', '.oga', '.opus', '.flac', '.webm', '.amr', '.3gp', '.wma'];
  function audioNome(shown, tipo) {
    var n = String(shown || '').replace(/[\\/:*?"<>|\x00-\x1f]+/g, ' ').replace(/\s+/g, ' ').trim(), low = n.toLowerCase();
    if (!EST_AUDIO.some(function (e) { return low.slice(-e.length) === e; })) {
      var t = String(tipo || '').toLowerCase();
      var e = t.indexOf('ogg') >= 0 ? '.ogg' : t.indexOf('opus') >= 0 ? '.opus' : (t.indexOf('mp4') >= 0 || t.indexOf('m4a') >= 0) ? '.m4a' : t.indexOf('aac') >= 0 ? '.aac'
        : t.indexOf('wav') >= 0 ? '.wav' : t.indexOf('flac') >= 0 ? '.flac' : t.indexOf('amr') >= 0 ? '.amr' : t.indexOf('3gp') >= 0 ? '.3gp' : t.indexOf('webm') >= 0 ? '.webm' : '.mp3';
      n = (n || 'registrazione') + e;
    }
    if (n.length > 100) n = n.slice(0, 60).trim() + n.slice(-8);
    return n;
  }
  function audioTipo(n) {
    n = String(n || '').toLowerCase();
    return /\.mp3$/.test(n) ? 'audio/mpeg' : /\.wav$/.test(n) ? 'audio/wav' : /\.(m4a|mp4)$/.test(n) ? 'audio/mp4' : /\.aac$/.test(n) ? 'audio/aac'
      : /\.(ogg|oga|opus)$/.test(n) ? 'audio/ogg' : /\.flac$/.test(n) ? 'audio/flac' : /\.amr$/.test(n) ? 'audio/amr' : /\.3gp$/.test(n) ? 'audio/3gpp'
      : /\.webm$/.test(n) ? 'audio/webm' : /\.wma$/.test(n) ? 'audio/x-ms-wma' : 'audio/mpeg';
  }
  function eAudio(f) {
    var t = String(f.type || ''), n = String(f.name || '').toLowerCase();
    if (/^audio\//.test(t) || t === 'application/ogg') return true;
    if (/^(video|image|text)\//.test(t)) return false;
    return ['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.oga', '.opus', '.flac', '.amr', '.wma'].some(function (e) { return n.slice(-e.length) === e; });
  }
  function nomeLibero(name) {
    var q = Date.now(), s;
    do { s = q.toString(36) + '_' + name; q++; } while (recs[s] || parti[s]);
    return s;
  }
  // un file audio scelto: va nella memoria dell'app e la pagina lo collega a un canto
  function prendiAudio(f, gettone) {
    var shown = f.name || 'registrazione';
    if (f.size > MAX_AUDIO) { audioNo(gettone, 'Impossibile leggere il file audio: il file \u00e8 troppo grande'); return; }
    leggiFile(f).then(function (bytes) {
      if (!bytes.length) throw new Error('il file \u00e8 vuoto');
      var stored = nomeLibero(audioNome(shown, f.type));
      var blob = new Blob([bytes], { type: audioTipo(stored) });
      return scrivi('rec', stored, blob).then(function () {
        recs[stored] = { blob: blob, b: bytes.length };
        if (window.onAudioFile) window.onAudioFile(stored, shown, bytes.length, gettone || '');
      });
    }).catch(function (e) { audioNo(gettone, 'Impossibile salvare il file audio: ' + dico(e)); });
  }
  function audioNo(gettone, perche) { if (window.onAudioNo) window.onAudioNo(gettone || '', perche || ''); }

  // ---------------------------------------------------------------- file che escono dall'app
  // Sull'iPhone il modo giusto e' il foglio "Condividi" (WhatsApp, Mail, "Salva in File"); dove non c'e', si scarica.
  // Il foglio si puo' aprire solo subito dopo un tocco: se il file e' pronto troppo tardi, si chiede un tocco in piu'.
  function offri(nome, blob, perCondividere) {
    var tipo = blob.type || 'application/octet-stream', file = null;
    try { file = new File([blob], nome, { type: tipo }); } catch (e) { file = null; }
    var puo = !!(file && navigator.share && navigator.canShare && navigator.canShare({ files: [file] }));
    function scarica() {
      var a = document.createElement('a'), url = URL.createObjectURL(blob);
      a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 120000);
      toast(IOS ? 'File pronto: ' + nome : 'Salvato in Download: ' + nome);
    }
    if (!puo) { scarica(); return; }
    function condividi() {
      return navigator.share({ files: [file], title: nome }).then(function () { }, function (e) {
        if (e && e.name === 'AbortError') return;          // chiuso dall'utente
        if (e && e.name === 'NotAllowedError') { chiedi(); return; }
        toast('Condivisione non riuscita: ' + dico(e));
      });
    }
    function chiedi() {
      var ov = finestra('<h3>Il file \u00e8 pronto</h3><p style="overflow-wrap:anywhere"><b>' + esc(nome) + '</b> (' + peso(blob.size) + ')</p>' +
        '<p style="font-size:14px;color:var(--muted)">' + (perCondividere ? 'Tocca \u201cCondividi\u201d e scegli WhatsApp, Mail o un\u2019altra app.' : 'Tocca \u201cSalva o condividi\u201d e scegli \u201cSalva in File\u201d (oppure Drive, Mail, WhatsApp).') + '</p>' +
        '<div class="btns"><button class="btn" data-a="no">Annulla</button><button class="btn" data-a="giu">Scarica</button><button class="btn pri" data-a="ok">' + (perCondividere ? 'Condividi' : 'Salva o condividi') + '</button></div>');
      ov.querySelector('[data-a=no]').onclick = function () { ov.remove(); };
      ov.querySelector('[data-a=giu]').onclick = function () { ov.remove(); scarica(); };
      ov.querySelector('[data-a=ok]').onclick = function () { ov.remove(); condividi(); };
    }
    // dopo un lavoro lungo il tocco e' "scaduto": meglio chiedere subito che far fallire la condivisione
    if (navigator.userActivation && !navigator.userActivation.isActive) { chiedi(); return; }
    condividi();
  }
  var uscita = [];

  // ---------------------------------------------------------------- PDF e foto: lettura del testo (come nel PC)
  var pdfBytes = null;
  var OCR = { dpi: 200, latoMax: IOS ? 2600 : 3400, latoMin: 1700, foto: IOS ? 2200 : 2600, avvio: 120000, modo: '3' };
  var lettura = null, motoreOcr = null;
  function caricaScript(src) {
    return new Promise(function (ok, ko) {
      var s = document.createElement('script');
      s.src = src;
      s.onload = function () { ok(); };
      s.onerror = function () { s.remove(); ko(new Error('manca il file ' + src)); };
      document.head.appendChild(s);
    });
  }
  function motore() {
    if (!motoreOcr) {
      motoreOcr = caricaScript('ocr/tesseract.min.js').then(function () {
        if (!window.Tesseract || !window.Tesseract.createWorker) throw new Error('il riconoscimento del testo non si \u00e8 caricato');
      }).catch(function (e) { motoreOcr = null; throw e; });
    }
    return motoreOcr;
  }
  function lavoratore() {
    var base = new URL('ocr', location.href).href;
    return new Promise(function (ok, ko) {
      var scaduto = false;
      var t = setTimeout(function () { scaduto = true; ko(new Error('il riconoscimento del testo non parte (la prima volta serve internet)')); }, OCR.avvio);
      // workerBlobURL false: il lettore si carica dal sito, cosi' il telefono lo tiene anche senza internet
      window.Tesseract.createWorker('ita', 1, { workerPath: base + '/worker.min.js', corePath: base, langPath: base, gzip: true, cacheMethod: 'none', workerBlobURL: false }, { debug_file: '/dev/null' }).then(function (w) {
        if (scaduto) { try { w.terminate(); } catch (e) { } return null; }
        return w.setParameters({ tessedit_pageseg_mode: OCR.modo }).then(function () { clearTimeout(t); ok(w); });
      }).catch(function (e) { clearTimeout(t); ko(e instanceof Error ? e : new Error(dico(e))); });
    });
  }
  function quantiLettori(n) {
    if (IOS) return 1;                              // sull'iPhone la memoria e' poca: un lettore solo
    var nuclei = navigator.hardwareConcurrency || 2, memoria = navigator.deviceMemory || 4;
    var q = nuclei >= 8 ? 3 : nuclei >= 4 ? 2 : 1;
    if (memoria < 4) q = 1;
    return Math.max(1, Math.min(q, n));
  }
  function paginaLetta(dati, larg, alt) {
    var lines = [];
    ((dati && dati.blocks) || []).forEach(function (b) {
      (b.paragraphs || []).forEach(function (p) {
        (p.lines || []).forEach(function (l) {
          var w = [];
          (l.words || []).forEach(function (x) {
            var t = String(x.text || '').trim();
            if (!t || !x.bbox) return;
            w.push({ t: t, x0: x.bbox.x0, y0: x.bbox.y0, x1: x.bbox.x1, y1: x.bbox.y1, c: Math.round(x.confidence || 0) });
          });
          if (w.length) lines.push({ w: w });
        });
      });
    });
    return { width: larg, height: alt, lines: lines };
  }
  function leggiPagine(prepara, tela, chiudi) {
    if (lettura) return;
    var st = lettura = { stop: false, lav: [], finita: false };
    var n = 0, prossima = 0, fatte = 0, saltate = 0, t0 = 0;
    function scriviStato(testo, parte) {
      var p = document.getElementById('ocrp'), b = document.getElementById('ocrbar');
      if (p && testo) p.textContent = testo;
      if (b && parte != null) b.style.width = Math.max(3, Math.round(parte * 100)) + '%';
    }
    function fine(errore) {
      if (st.finita) return;
      st.finita = true;
      st.lav.forEach(function (w) { try { w.terminate(); } catch (e) { } });
      st.lav = [];
      if (lettura === st) lettura = null;
      try { if (chiudi) chiudi(); } catch (e) { }
      if (!errore && n && saltate >= n) errore = n === 1 ? 'non riesco a leggere questa pagina' : 'non riesco a leggere queste pagine';
      if (errore) { window.onOcrError(errore); return; }
      window.onOcrDone();
      if (saltate) toast(saltate === 1 ? 'Una pagina non \u00e8 stata letta' : saltate + ' pagine non sono state lette');
    }
    st.annulla = function () { st.stop = true; fine('annullato'); };
    function quanto() {
      if (fatte < 2 || fatte >= n) return '';
      var resto = (Date.now() - t0) / fatte * (n - fatte) / 1000;
      return resto >= 90 ? ', ancora circa ' + Math.round(resto / 60) + ' minuti' : resto >= 40 ? ', ancora circa un minuto' : ', ancora pochi secondi';
    }
    function giro(w) {
      if (!w) return null;
      if (st.stop || st.finita) { try { w.terminate(); } catch (e) { } return null; }
      st.lav.push(w);
      if (!t0) t0 = Date.now();
      function avanti() {
        if (st.stop || prossima >= n) return null;
        var i = prossima++;
        return tela(i).then(function (c) {
          if (st.stop) return null;
          return w.recognize(c, {}, { blocks: true, text: false }).then(function (r) {
            var pag = paginaLetta(r && r.data, c.width, c.height);
            c.width = c.height = 0;
            return pag;
          });
        }).then(null, function (e) {
          if (st.stop) return null;
          saltate++;
          if (saltate > Math.max(2, n * 0.2)) throw e;
          return { width: 0, height: 0, lines: [] };
        }).then(function (pag) {
          if (st.stop || !pag) return null;
          fatte++;
          window.onOcrPage(i, n, JSON.stringify(pag));
          scriviStato('Pagina ' + fatte + ' di ' + n + quanto() + '\u2026', fatte / n);
          return avanti();
        });
      }
      return avanti();
    }
    window.onOcrStart();
    scriviStato('Preparo il riconoscimento del testo\u2026', 0);
    Promise.all([prepara(), motore()]).then(function (r) {
      n = r[0] || 0;
      if (st.stop) return null;
      if (!n) throw new Error('non ci sono pagine da leggere');
      return lavoratore().then(function (primo) {
        var giri = [giro(primo)], q = quantiLettori(n);
        for (var k = 1; k < q; k++) giri.push(lavoratore().then(giro, function () { return null; }));
        return Promise.all(giri);
      });
    }).then(function () { if (!st.stop) fine(null); }).catch(function (e) { if (!st.stop) fine(dico(e)); });
  }
  function ocrPdf() {
    if (!pdfBytes) { window.onOcrError('non c\u2019\u00e8 un PDF aperto'); return; }
    var doc = null;
    leggiPagine(function () {
      return window.PdfText.load().then(function () {
        return window.pdfjsLib.getDocument({ data: new Uint8Array(pdfBytes), isEvalSupported: false }).promise;
      }).then(function (d) { doc = d; return d.numPages; }, function (e) {
        throw new Error(e && e.name === 'PasswordException' ? 'il PDF \u00e8 protetto da una password' : 'non riesco ad aprire questo PDF');
      });
    }, function (i) {
      return doc.getPage(i + 1).then(function (page) {
        var v = page.getViewport({ scale: 1 }), lato = Math.max(v.width, v.height) || 1;
        var scala = OCR.dpi / 72;
        if (lato * scala > OCR.latoMax) scala = OCR.latoMax / lato;
        if (lato * scala < OCR.latoMin) scala = OCR.latoMin / lato;
        var vp = page.getViewport({ scale: scala });
        var c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(vp.width)); c.height = Math.max(1, Math.round(vp.height));
        return page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise.then(function () {
          try { page.cleanup(); } catch (e) { }
          return c;
        });
      });
    }, function () { if (doc) { try { doc.destroy(); } catch (e) { } doc = null; } });
  }
  function telaDaImmagine(file) {
    return new Promise(function (ok, ko) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        try {
          var w = img.naturalWidth, h = img.naturalHeight, lato = Math.max(w, h) || 1;
          var s = lato > OCR.foto ? OCR.foto / lato : lato < 1300 ? Math.min(2, OCR.latoMin / lato) : 1;
          var c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(h * s));
          var g = c.getContext('2d');
          g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
          g.imageSmoothingQuality = 'high';
          g.drawImage(img, 0, 0, c.width, c.height);
          URL.revokeObjectURL(url);
          ok(c);
        } catch (e) { URL.revokeObjectURL(url); ko(e); }
      };
      img.onerror = function () { URL.revokeObjectURL(url); ko(new Error('immagine non leggibile (le foto HEIC si leggono se l\u2019iPhone le converte: Impostazioni > Foto > Trasferisci su Mac o PC > Automatico)')); };
      img.src = url;
    });
  }
  function ocrImmagini(files) {
    files = Array.prototype.slice.call(files || []).sort(function (a, b) {
      return String(a.name).localeCompare(String(b.name), undefined, { numeric: true, sensitivity: 'base' });
    });
    if (!files.length) return;
    leggiPagine(function () { return Promise.resolve(files.length); }, function (i) { return telaDaImmagine(files[i]); }, null);
  }

  // ---------------------------------------------------------------- un file scelto con "Importa" (come fa Android)
  function eZip(bytes) { return bytes.length > 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 3 && bytes[3] === 4; }
  function apriFile(f) {
    var nome = f.name || 'file', tipo = String(f.type || '');
    if (tipo === 'application/pdf' || /\.pdf$/i.test(nome)) {
      leggiFile(f).then(function (b) { pdfBytes = b; window.onPdfFile(b.length, null, nome); }, function (e) { toast('Impossibile leggere il file: ' + dico(e)); });
      return;
    }
    if (/^image\//.test(tipo) || /\.(jpe?g|png|webp|gif|bmp|heic)$/i.test(nome)) { ocrImmagini([f]); return; }
    if (eAudio(f)) { prendiAudio(f, ''); return; }
    leggiFile(f).then(function (b) {
      if (eZip(b)) {
        if (ePacchettoLibri(b)) { importaLibri(nome, b); return; }
        pdfBytes = b; window.onZipFile(nome, b.length); return;
      }
      if (b.length > 1500000) { pdfBytes = b; window.onBigFile(nome, b.length); return; }
      window.onFileImported(nome, testoDa(b));
    }, function (e) { toast('Impossibile leggere il file: ' + dico(e)); });
  }

  // ---------------------------------------------------------------- il ponte: quello che l'app chiede ad Android
  var wake = null;
  window.Android = {
    load: function () { return kv.canti || ''; },
    save: function (json) { kv.canti = json; scrivi('kv', 'canti', json).catch(function () { }); return true; },
    openFile: function () { scegli('', false, function (l) { apriFile(l[0]); }); },
    openPdf: function () { scegli('application/pdf,.pdf', false, function (l) { apriFile(l[0]); }); },
    apriPdfDati: function (dati, fatto, nome) { pdfBytes = dati; window.onPdfFile(pdfBytes.length, fatto, nome); },
    pdfChunk: function (off, len) { return pdfBytes ? b64(pdfBytes.subarray(off, off + len)) : ''; },
    saveFile: function (name, content, mime) { offri(name, new Blob([content], { type: mime || 'application/octet-stream' }), false); },
    shareText: function (title, text) {
      if (navigator.share) { navigator.share({ title: title, text: text }).catch(function (e) { if (!e || e.name !== 'AbortError') copia(); }); return; }
      copia();
      function copia() { try { navigator.clipboard.writeText(text).then(function () { toast('Testo copiato: incollalo dove vuoi'); }); } catch (e) { } }
    },
    keepScreenOn: function (on) {
      try {
        if (on && navigator.wakeLock && !wake) navigator.wakeLock.request('screen').then(function (w) { wake = w; w.addEventListener('release', function () { wake = null; }); }).catch(function () { });
        if (!on && wake) { wake.release(); wake = null; }
      } catch (e) { }
    },
    setBarColor: function (hex) { var m = document.querySelector('meta[name=theme-color]'); if (m && hex) m.setAttribute('content', hex); },
    setFullscreen: function (on) {
      // l'iPhone non lascia nascondere la barra in alto; l'iPad e i computer si'
      try {
        var d = document.documentElement, rq = d.requestFullscreen || d.webkitRequestFullscreen, ex = document.exitFullscreen || document.webkitExitFullscreen;
        var dentro = document.fullscreenElement || document.webkitFullscreenElement;
        if (on && !dentro && rq) { var p = rq.call(d); if (p && p.catch) p.catch(function () { }); }
        if (!on && dentro && ex) { var q = ex.call(document); if (q && q.catch) q.catch(function () { }); }
      } catch (e) { }
    },
    photo: function (source) {
      if (source === 'camera') scegli('image/*', false, ocrImmagini, 'environment');
      else scegli('image/*', true, ocrImmagini);
    },
    hasPhoto: function () { return true; },
    ocrPdf: ocrPdf,
    cancelOcr: function () { if (lettura) lettura.annulla(); },
    leggiImmagini: ocrImmagini,
    // file che escono (spartiti, libri, copie grosse): arrivano a pezzi in base64
    outStart: function () { uscita = []; return true; },
    outChunk: function (t) { try { uscita.push(daB64(t)); return true; } catch (e) { return false; } },
    outSave: function (name, mime) { var b = new Blob(uscita, { type: mime || 'application/octet-stream' }); uscita = []; offri(name, b, false); },
    outShare: function (name, mime) { var b = new Blob(uscita, { type: mime || 'application/octet-stream' }); uscita = []; offri(name, b, true); },
    // archivio degli spartiti
    spGet: function (k) { return kv['sp:' + k] || ''; },
    spPut: function (k, t) { t = t == null ? '' : String(t); kv['sp:' + k] = t; scrivi('kv', 'sp:' + k, t).catch(function () { }); return true; },
    spDel: function (k) { delete kv['sp:' + k]; scrivi('kv', 'sp:' + k, undefined).catch(function () { }); },
    // registrazioni
    openAudio: function (gettone) {
      scegli('audio/*,.mp3,.m4a,.wav,.aac,.ogg,.opus,.flac', false, function (l) {
        if (eAudio(l[0])) prendiAudio(l[0], gettone); else audioNo(gettone, 'Non \u00e8 un file audio');
      });
    },
    recSize: function (n) { return recs[n] ? String(recs[n].b) : '-1'; },
    recChunk: function () { return ''; },
    // i byte di una registrazione, tutti insieme (registrazioni.js nella versione web chiede questo)
    recBytes: function (n, fino) {
      var r = recs[n];
      if (!r) return Promise.reject(new Error('il file audio non c\u2019\u00e8 pi\u00f9'));
      var b = fino && fino < r.b ? r.blob.slice(0, fino) : r.blob;
      return b.arrayBuffer ? b.arrayBuffer() : new Response(b).arrayBuffer();
    },
    recDel: function (n) { if (!recs[n]) return false; delete recs[n]; scrivi('rec', n, undefined).catch(function () { }); return true; },
    // niente indirizzo diretto: Safari a volte non suona i file presi dalla memoria del browser; l'app ne fa una copia
    recUrl: function () { return ''; },
    recList: function () { return JSON.stringify(Object.keys(recs).map(function (n) { return { n: n, b: recs[n].b }; })); },
    recNew: function (shown) {
      var stored = nomeLibero(audioNome(shown, 'audio/mpeg'));
      parti[stored] = { pezzi: [], b: 0 };
      return stored;
    },
    recAppend: function (stored, t) {
      var p = parti[stored]; if (!p) return '-1';
      var b; try { b = daB64(t); } catch (e) { return '-1'; }
      if (p.b + b.length > MAX_AUDIO) return '-1';
      var i = p.pezzi.length;
      p.pezzi.push(b); p.b += b.length;
      scrivi('part', stored + '#' + ('00000' + i).slice(-6), b).catch(function () { });
      return String(p.b);
    },
    recPartSize: function (stored) { return parti[stored] ? String(parti[stored].b) : '-1'; },
    recDone: function (stored) {
      var p = parti[stored];
      if (!p) return !!recs[stored];
      if (!p.b || recs[stored]) return false;
      var blob = new Blob(p.pezzi, { type: audioTipo(stored) });
      recs[stored] = { blob: blob, b: p.b };
      delete parti[stored];
      scrivi('rec', stored, blob).then(function () { return togliPezzi(stored); }).catch(function () { });
      return true;
    },
    recDrop: function (stored) { if (!parti[stored]) return false; delete parti[stored]; togliPezzi(stored).catch(function () { }); return true; },
    recParts: function () { return JSON.stringify(Object.keys(parti).map(function (n) { return { n: n, b: parti[n].b }; })); },
    recShare: function (stored, shown) {
      var r = recs[stored];
      if (!r) { toast('Il file audio non c\u2019\u00e8 pi\u00f9'); return; }
      offri(audioNome(shown, audioTipo(stored)), r.blob, true);
    },
    toast: toast
  };
  function togliPezzi(stored) {
    return tx('part', 'readwrite', function (s) { s.delete(IDBKeyRange.bound(stored + '#', stored + '#\uffff')); });
  }

  // ---------------------------------------------------------------- il file dei libri
  // Uno zip con: canti-accordi-web-libri.json (cosa contiene), libri_inclusi.js, spartiti/indice.js, spartiti/<id>.js.
  // Si importa una volta (e di nuovo quando arriva una versione nuova): i file restano nella memoria del browser.
  function ePacchettoLibri(bytes) {
    try { return window.Esporta.unzip(bytes).nomi.indexOf(SEGNO_LIBRI) >= 0; } catch (e) { return false; }
  }
  function importaLibri(nome, bytes) {
    var Z, info;
    try { Z = window.Esporta.unzip(bytes); } catch (e) { erroreLibri(dico(e)); return; }
    var ov = finestra('<h3>Importo i libri\u2026</h3><p id="wlp" style="color:var(--muted);font-size:14px">' + esc(nome) + '</p>' +
      '<div style="height:8px;background:var(--line);border-radius:4px;overflow:hidden"><div id="wlb" style="height:100%;width:3%;background:var(--accent)"></div></div>');
    var stato = ov.querySelector('#wlp'), barra = ov.querySelector('#wlb');
    Z.testo(SEGNO_LIBRI).then(function (t) {
      info = JSON.parse(t);
      if (!info || info.formato !== 'canti-accordi-web-libri') throw new Error('non \u00e8 un file dei libri');
      var nomi = Z.nomi.filter(function (n) { return n === 'libri_inclusi.js' || /^spartiti\/[a-z0-9-]+\.js$/.test(n); });
      if (nomi.indexOf('libri_inclusi.js') < 0 && nomi.indexOf('spartiti/indice.js') < 0) throw new Error('nel file non ci sono libri');
      var i = 0, letti = [];
      // prima si legge tutto (se il file e' rovinato non si tocca niente), poi si scrive
      function leggiAncora() {
        if (i >= nomi.length) return Promise.resolve();
        var blocco = nomi.slice(i, i + 50); i += blocco.length;
        return Promise.all(blocco.map(function (n) { return Z.testo(n).then(function (t) { letti.push([n, t]); }); })).then(function () {
          stato.textContent = 'Leggo ' + i + ' file di ' + nomi.length + '\u2026'; barra.style.width = Math.round(i / nomi.length * 50) + '%';
          return leggiAncora();
        });
      }
      return leggiAncora().then(function () {
        return tx('file', 'readwrite', function (s) { s.clear(); });
      }).then(function () {
        var j = 0;
        function scriviAncora() {
          if (j >= letti.length) return Promise.resolve();
          var blocco = letti.slice(j, j + 100); j += blocco.length;
          return tx('file', 'readwrite', function (s) { blocco.forEach(function (x) { s.put(x[1], x[0]); }); }).then(function () {
            stato.textContent = 'Salvo ' + j + ' file di ' + letti.length + '\u2026'; barra.style.width = (50 + Math.round(j / letti.length * 50)) + '%';
            return scriviAncora();
          });
        }
        return scriviAncora();
      }).then(function () {
        info.importato = new Date().toISOString(); info.file = nome;
        return tx('file', 'readwrite', function (s) { s.put(JSON.stringify(info), SEGNO_LIBRI); });
      });
    }).then(function () {
      ov.remove();
      var f = finestra('<h3>Libri importati</h3><p>' + esc(descriviLibri(info)) + '</p><p style="font-size:14px;color:var(--muted)">L\u2019app si riapre per caricarli. I canti che hai modificato tu restano come li hai lasciati.</p>' +
        '<div class="btns"><button class="btn pri" data-a="ok">OK</button></div>');
      f.querySelector('[data-a=ok]').onclick = function () { location.reload(); };
    }).catch(function (e) { ov.remove(); erroreLibri(dico(e)); });
  }
  function erroreLibri(msg) {
    var f = finestra('<h3>Importazione non riuscita</h3><p>' + esc(msg) + '</p><div class="btns"><button class="btn pri" data-a="ok">OK</button></div>');
    f.querySelector('[data-a=ok]').onclick = function () { f.remove(); };
  }
  function descriviLibri(i) {
    if (!i) return '';
    var l = (i.libri || []).join(', ');
    return (i.canti ? i.canti + ' canti con accordi' : '') + (i.canti && i.spartiti ? ' e ' : '') + (i.spartiti ? i.spartiti + ' spartiti' : '') + (l ? ' (' + l + ')' : '') +
      (i.versione_libri ? ', versione ' + i.versione_libri : '') + '.';
  }
  function scegliLibri() {
    scegli('', false, function (l) {
      leggiFile(l[0]).then(function (b) {
        if (!eZip(b) || !ePacchettoLibri(b)) { erroreLibri('\u201c' + (l[0].name || 'file') + '\u201d non \u00e8 il file dei libri di Canti e Accordi.'); return; }
        importaLibri(l[0].name || 'file', b);
      }, function (e) { erroreLibri(dico(e)); });
    });
  }
  // gli spartiti (spartiti/<id>.js) li chiede spartiti.js: si leggono dal file dei libri importato
  var eseguiti = {};
  function esegui(testo) { (0, eval)(testo); }   // eslint-disable-line no-eval
  window.CantiWeb = {
    script: function (src) {
      if (!/^spartiti\//.test(src)) return null;
      if (eseguiti[src]) return Promise.resolve();
      return leggi('file', src).then(function (t) {
        if (typeof t !== 'string') {
          if (src === 'spartiti/indice.js') { window.SPARTITI_INDICE = window.SPARTITI_INDICE || []; return; }
          throw new Error('spartito non trovato');
        }
        esegui(t);
        if (src === 'spartiti/indice.js') eseguiti[src] = true;
      });
    },
    libri: function () { return libri; },
    importaLibri: scegliLibri,
    versione: function () { return window.CANTI_WEB_VERSIONE; }
  };

  // ---------------------------------------------------------------- avvisi della versione web
  function benvenuto() {
    if (libri || sessionStorage.getItem('webBenvenuto')) return;
    var ov = finestra('<h3>Benvenuto in Canti e Accordi</h3>' +
      '<p>L\u2019app non contiene canti: i libri e gli spartiti stanno nel <b>file dei libri</b> (uno .zip). Aprilo una volta e restano su questo ' + (IOS ? 'iPhone' : 'apparecchio') + ', anche senza internet.</p>' +
      (IOS ? '<p style="font-size:14px;color:var(--muted)">Se il file \u00e8 su Google Drive: nella finestra che si apre tocca \u201cSfoglia\u201d e scegli Drive (serve l\u2019app Google Drive), oppure prima salvalo in File.</p>' : '') +
      '<div class="btns"><button class="btn" data-a="no">Pi\u00f9 tardi</button><button class="btn pri" data-a="ok">Apri il file dei libri</button></div>');
    ov.querySelector('[data-a=no]').onclick = function () { sessionStorage.setItem('webBenvenuto', '1'); ov.remove(); suggerisciHome(); };
    ov.querySelector('[data-a=ok]').onclick = function () { ov.remove(); scegliLibri(); };
  }
  function suggerisciHome() {
    if (!IOS || STANDALONE || localStorage.getItem('webHome')) return;
    var ov = finestra('<h3>Mettila nella schermata Home</h3><p>Cos\u00ec si apre come un\u2019app, funziona senza internet e Safari non cancella i canti.</p>' +
      '<p>In Safari tocca <b>Condividi</b> (il quadrato con la freccia in su), poi <b>Aggiungi alla schermata Home</b>. Da allora apri l\u2019app dall\u2019icona.</p>' +
      '<div class="btns"><button class="btn pri" data-a="ok">Ho capito</button></div>');
    ov.querySelector('[data-a=ok]').onclick = function () { localStorage.setItem('webHome', '1'); ov.remove(); };
  }
  // nella pagina delle impostazioni: la riga del file dei libri
  function rigaImpostazioni() {
    var info = document.getElementById('infoVer');
    if (!info || document.getElementById('webLibri')) return;
    var d = document.createElement('div');
    d.id = 'webLibri';
    d.style.cssText = 'margin-top:12px';
    d.innerHTML = '<b>File dei libri:</b> ' + (libri ? esc(descriviLibri(libri)) + (libri.importato ? ' Importato il ' + esc(new Date(libri.importato).toLocaleDateString('it-IT')) + '.' : '') : 'non ancora importato.') +
      '<br><button class="btn" style="margin-top:8px" data-a="libri">' + (libri ? 'Importa una versione nuova dei libri' : 'Apri il file dei libri') + '</button>' +
      '<p style="font-size:13px;color:var(--muted)">Versione web: i dati stanno nella memoria di questo browser. Fai spesso \u201cEsporta copia di sicurezza\u201d.</p>';
    info.appendChild(d);
    d.querySelector('[data-a=libri]').onclick = scegliLibri;
  }

  // ---------------------------------------------------------------- avvio
  function caricaApp() {
    // libri_inclusi.js del file dei libri, prima dell'app (che lo unisce ai canti al primo avvio)
    if (testoLibri) { try { esegui(testoLibri); } catch (e) { console.error(e); } }
    testoLibri = '';
    var i = 0;
    (function prossimo() {
      if (i >= SCRIPT_APP.length) { dopoAvvio(); return; }
      var s = document.createElement('script');
      s.src = SCRIPT_APP[i++];
      s.onload = prossimo;
      s.onerror = function () { mostraErrore('manca il file ' + s.src + ' (serve internet la prima volta)'); };
      document.body.appendChild(s);
    })();
  }
  function dopoAvvio() {
    new MutationObserver(function () { rigaImpostazioni(); }).observe(document.getElementById('app'), { childList: true, subtree: true });
    setTimeout(function () { if (libri) suggerisciHome(); else benvenuto(); }, 600);
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () { });
  }
  function mostraErrore(msg) {
    var a = document.getElementById('app');
    if (a) a.innerHTML = '<div style="padding:24px;font-size:16px"><h3>L\u2019app non parte</h3><p>' + esc(msg) + '</p></div>';
  }
  function avvia() {
    if (!window.indexedDB) { mostraErrore('questo browser non ha la memoria che serve all\u2019app (IndexedDB). Su iPhone usa Safari, e non la navigazione privata.'); return; }
    apri().then(function (d) {
      db = d;
      return Promise.all([
        tutti('kv').then(function (l) { l.forEach(function (x) { kv[x.k] = x.v; }); }),
        tutti('rec').then(function (l) { l.forEach(function (x) { if (x.v && x.v.size !== undefined) recs[x.k] = { blob: x.v, b: x.v.size }; }); }),
        tutti('part').then(function (l) {
          l.forEach(function (x) {
            var n = String(x.k).replace(/#\d+$/, '');
            if (!parti[n]) parti[n] = { pezzi: [], b: 0 };
            parti[n].pezzi.push(new Uint8Array(x.v)); parti[n].b += x.v.byteLength;
          });
        }),
        leggi('file', SEGNO_LIBRI).then(function (t) { try { libri = t ? JSON.parse(t) : null; } catch (e) { libri = null; } }),
        leggi('file', 'libri_inclusi.js').then(function (t) { testoLibri = typeof t === 'string' ? t : ''; })
      ]);
    }).then(function () {
      // prima della 0.30 web i canti potevano stare nel localStorage (prove nel browser): si tengono
      if (!kv.canti) { try { var vecchi = localStorage.getItem('canti'); if (vecchi) { kv.canti = vecchi; scrivi('kv', 'canti', vecchi).catch(function () { }); } } catch (e) { } }
      caricaApp();
    }).catch(function (e) { mostraErrore(dico(e)); });
  }

  // iPhone: con l'interruttore del silenzioso acceso Safari zittisce l'ascolto degli spartiti; cosi' si sente come
  // un lettore musicale. Quando si apre il microfono serve "registra e suona".
  try {
    if (navigator.audioSession) {
      navigator.audioSession.type = 'playback';
      var md = navigator.mediaDevices;
      if (md && md.getUserMedia) {
        var gum = md.getUserMedia.bind(md);
        md.getUserMedia = function (c) {
          try { if (c && c.audio) navigator.audioSession.type = 'play-and-record'; } catch (e) { }
          return gum(c).then(function (s) {
            // microfono chiuso: si torna a "suona e basta" (altrimenti l'iPhone puo' suonare piano, dall'altoparlante delle telefonate)
            s.getTracks().forEach(function (tr) {
              var ferma = tr.stop.bind(tr);
              tr.stop = function () { ferma(); if (s.getTracks().every(function (x) { return x.readyState === 'ended'; })) { try { navigator.audioSession.type = 'playback'; } catch (e) { } } };
            });
            return s;
          });
        };
      }
    }
  } catch (e) { }

  // il sito si tiene nel telefono (service worker): funziona anche senza internet
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    var ricarica = false;
    navigator.serviceWorker.register('sw.js').then(function (r) {
      r.addEventListener('updatefound', function () {
        var w = r.installing; if (!w) return;
        w.addEventListener('statechange', function () {
          if (w.state === 'installed' && navigator.serviceWorker.controller && !ricarica) {
            ricarica = true;
            toast('C\u2019\u00e8 una versione nuova dell\u2019app: chiudila e riaprila per usarla');
          }
        });
      });
    }).catch(function () { });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', avvia); else avvia();
})();
