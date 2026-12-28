/* Canti e Accordi - app */
(function () {
  'use strict';
  var A = window.Android || null;
  var C = window.Chords;
  // sul PC la versione e' quella del programma che ha servito la pagina (server.py)
  var VERSION = window.IS_PC ? 'PC ' + ((window.PcCartelle && window.PcCartelle.versione()) || '1.27') : (window.CANTI_WEB_VERSIONE || '0.32');

  // ---------- utilità ----------
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function norm(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’'`]/g, ' ').replace(/[^a-z0-9#\s]/g, ' ').replace(/\s+/g, ' ').trim(); }
  function uid() { return 'u-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function numCmp(a, b) {
    var na = parseInt(a, 10), nb = parseInt(b, 10);
    if (!isNaN(na) && !isNaN(nb) && na !== nb) return na - nb;
    if (isNaN(na) !== isNaN(nb)) return isNaN(na) ? 1 : -1;
    return String(a || '').localeCompare(String(b || ''), 'it');
  }
  var toastTimer;
  function toast(msg) {
    var t = $('#toast'); t.textContent = msg; t.classList.remove('hidden');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.add('hidden'); }, 2200);
  }
  var ICON = {
    back: '<svg viewBox="0 0 24 24"><path d="M20 11H7.8l5.6-5.6L12 4l-8 8 8 8 1.4-1.4L7.8 13H20z"/></svg>',
    more: '<svg viewBox="0 0 24 24"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>',
    search: '<svg viewBox="0 0 24 24"><path d="M15.5 14h-.8l-.3-.3A6.5 6.5 0 1 0 14 15.5l.3.3v.8l5 5 1.5-1.5-5-5zm-6 0a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9z"/></svg>',
    close: '<svg viewBox="0 0 24 24"><path d="M19 6.4 17.6 5 12 10.6 6.4 5 5 6.4 10.6 12 5 17.6 6.4 19 12 13.4 17.6 19 19 17.6 13.4 12z"/></svg>',
    text: '<svg viewBox="0 0 24 24"><path d="M9 4v3h5v12h3V7h5V4H9zm-6 8h3v7h3v-7h3V9H3v3z"/></svg>',
    home: '<svg viewBox="0 0 24 24"><path d="M12 3.2 2.5 11.6h2.7V20h4.9v-5.6h3.8V20h4.9v-8.4h2.7z"/></svg>',
    prev: '<svg viewBox="0 0 24 24"><path d="M5.5 5h2.6v14H5.5zM19.5 5v14L9.6 12z"/></svg>',
    next: '<svg viewBox="0 0 24 24"><path d="M15.9 5h2.6v14h-2.6zM4.5 5v14l9.9-7z"/></svg>'
  };

  // ---------- dati ----------
  var DEFAULT_SETTINGS = { dark: false, notation: 'orig', showChords: true, minFont: 14, keepScreenOn: true, fit: true, manualFont: 20, columns: 'auto', scrollSpeed: 25, instrument: 'C', titolo: 100, numGrassetto: true, coroCorsivo: true, triangoli: true, edModo: 'vis', chitarra: false, chitSuono: true, accTocco: false, accStrumento: 'chitarra' };
  var db;
  function emptyDb() { return { v: 1, bundledVersion: 0, books: [], songs: [], setlist: [], shift: {}, deletedBundled: [], settings: {} }; }
  function loadDb() {
    var raw = '';
    try { raw = A ? A.load() : (localStorage.getItem('canti') || ''); } catch (e) { raw = ''; }
    try { db = raw ? JSON.parse(raw) : emptyDb(); } catch (e) { db = emptyDb(); }
    var d = emptyDb();
    Object.keys(d).forEach(function (k) { if (db[k] === undefined) db[k] = d[k]; });
    var s = {}; Object.keys(DEFAULT_SETTINGS).forEach(function (k) { s[k] = db.settings[k] === undefined ? DEFAULT_SETTINGS[k] : db.settings[k]; });
    // le scelte fatte negli spartiti (grandezza, vista, nomi delle note, strumento dell'ascolto) stanno qui dentro:
    // fino alla 1.21 a ogni avvio si perdevano
    if (db.settings.spartiti && typeof db.settings.spartiti === 'object' && !Array.isArray(db.settings.spartiti)) s.spartiti = db.settings.spartiti;
    db.settings = s;
    mergeBundled();
  }
  function mergeBundled() {
    var B = window.LIBRI_INCLUSI;
    if (!B || (db.bundledVersion || 0) >= B.version) return;
    (B.books || []).forEach(function (b) { if (db.books.indexOf(b) < 0) db.books.push(b); });
    var byId = {}; db.songs.forEach(function (s) { byId[s.id] = s; });
    B.songs.forEach(function (bs) {
      var ex = byId[bs.id];
      if (ex) { if (!ex.edited) { Object.keys(bs).forEach(function (k) { ex[k] = bs[k]; }); } }
      else if (db.deletedBundled.indexOf(bs.id) < 0) { var n = JSON.parse(JSON.stringify(bs)); n.bundled = true; db.songs.push(n); }
    });
    // canti inclusi che non ci sono più nella nuova versione (es. i canti di esempio): via, se non modificati
    var inBundle = {}; B.songs.forEach(function (bs) { inBundle[bs.id] = 1; });
    var gone = db.songs.filter(function (s) { return s.bundled && !s.edited && !inBundle[s.id]; }).map(function (s) { return s.id; });
    if (gone.length) deleteSongs(gone);
    db.books = db.books.filter(function (b) { return (B.books || []).indexOf(b) >= 0 || db.songs.some(function (s) { return s.book === b; }); });
    db.bundledVersion = B.version;
    saveNow();
  }
  var saveTimer;
  function save() { invalidate(); clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 300); }
  function saveNow() {
    clearTimeout(saveTimer);
    var json = JSON.stringify(db);
    try {
      if (A) { if (!A.save(json)) toast('Attenzione: salvataggio non riuscito'); }
      else localStorage.setItem('canti', json);
    } catch (e) { toast('Attenzione: salvataggio non riuscito'); }
  }
  document.addEventListener('visibilitychange', function () { if (document.hidden && saveTimer) saveNow(); });

  function getSong(id) { for (var i = 0; i < db.songs.length; i++) if (db.songs[i].id === id) return db.songs[i]; return null; }
  function allBooks() {
    var list = db.books.slice();
    db.songs.forEach(function (s) { if (s.book && list.indexOf(s.book) < 0) list.push(s.book); });
    return list;
  }
  var BOOK_COLORS = ['#2f6fb5', '#c0392b', '#2e8b57', '#d9822b', '#8e44ad', '#138d90', '#8d6e63', '#c2185b', '#5d6d7e', '#7cb342'];
  function bookColor(b) { if (b && db.bookColors && db.bookColors[b]) return db.bookColors[b]; var i = b ? allBooks().indexOf(b) : -1; return i < 0 ? '' : BOOK_COLORS[i % BOOK_COLORS.length]; }
  var PICK_COLORS = ['#2f6fb5', '#1565c0', '#138d90', '#2e8b57', '#7cb342', '#c9a227', '#d9822b', '#e64a19', '#c0392b', '#c2185b', '#8e44ad', '#5e35b1', '#8d6e63', '#5d6d7e', '#37474f', '#000000'];
  function setBookColor(name, c) {
    var o = {}; Object.keys(db.bookColors || {}).forEach(function (k) { if (k !== name) o[k] = db.bookColors[k]; });
    if (c) o[name] = c;
    db.bookColors = o;
  }
  // ---------- il colore della linguetta, per ogni libro ----------
  // k = 'c:Nome' (libro di canti con accordi), 's:Nome' (libro di spartiti, anche "Canti singoli"), '_none' (Senza libro),
  // '_set' (Scaletta). I libri di canti tengono il colore in db.bookColors (per nome), gli altri in db.coloriLibri (per
  // chiave): un libro di canti e uno di spartiti con lo stesso nome hanno ognuno il suo colore.
  var RE_COLORE = /^#[0-9a-fA-F]{6}$/;
  function coloreScelto(k) {
    k = String(k || '');
    var c = k.slice(0, 2) === 'c:' ? (db.bookColors && db.bookColors[k.slice(2)]) : (db.coloriLibri && db.coloriLibri[k]);
    return typeof c === 'string' && RE_COLORE.test(c) ? c : '';
  }
  // il colore da usare: quello scelto, altrimenti quello automatico ('' = quello fisso del foglio di stile)
  function coloreLibro(k) { k = String(k || ''); return coloreScelto(k) || (k.slice(0, 2) === 'c:' ? bookColor(k.slice(2)) : ''); }
  function coloreMetti(k, c) {
    k = String(k || ''); c = RE_COLORE.test(c || '') ? c : '';
    if (k.slice(0, 2) === 'c:') { setBookColor(k.slice(2), c); return; }
    var o = {}; Object.keys(db.coloriLibri || {}).forEach(function (x) { if (x !== k) o[x] = db.coloriLibri[x]; });
    if (c) o[k] = c;
    db.coloriLibri = o;
  }
  // i colori che arrivano da un file: solo le chiavi e i valori che l'app conosce
  function coloriPuliti(o) {
    var r = {};
    if (o && typeof o === 'object') Object.keys(o).slice(0, 500).forEach(function (k) { if (/^(s:.{1,80}|_none|_set)$/.test(k) && typeof o[k] === 'string' && RE_COLORE.test(o[k])) r[k] = o[k]; });
    return r;
  }
  function pickColore(k, done) {
    var cur = coloreLibro(k), tipo = k.slice(0, 2);
    var cosa = tipo === 'c:' ? k.slice(2) + ' \u00b7 canti con accordi' : tipo === 's:' ? k.slice(2) + ' \u00b7 spartiti' : k === '_set' ? 'Scaletta' : 'Senza libro';
    var p = modal('<h3>Colore del libro</h3><p>' + esc(cosa) + '</p><p style="font-size:13px;color:var(--muted)">\u00c8 il colore della linguetta nella pagina iniziale' + (k === '_set' ? '' : ' e dei numeri negli elenchi') + '.</p>' +
      '<div class="swatches">' + PICK_COLORS.map(function (c) { return '<button class="sw' + (c === cur ? ' on' : '') + '" data-c="' + c + '" style="background:' + c + '" aria-label="' + c + '"></button>'; }).join('') + '</div>' +
      '<div class="btns"><button class="btn" data-c="">Automatico</button><button class="btn" data-x="1">Annulla</button></div>', { center: true });
    p.querySelector('[data-x]').onclick = function () { closeModal(); };
    Array.prototype.forEach.call(p.querySelectorAll('[data-c]'), function (b) { b.onclick = function () {
      coloreMetti(k, b.dataset.c); save(); closeModal(true); if (done) done();
    }; });
  }
  function pickBookColor(name, done) { pickColore('c:' + name, done); }
  // il quadratino del numero: con il colore del libro (i canti senza libro e gli spartiti solo se ne hanno uno scelto)
  function numStyle(b) { var c = b ? bookColor(b) : coloreScelto('_none'); return c ? ' bk" style="--bc:' + c : ''; }
  function numSp(libro) { var c = coloreScelto('s:' + (libro || '')); return c ? ' bk" style="--bc:' + c : ''; }
  // ---------- il colore del singolo canto (dalla PC 1.18 / 0.23) ----------
  // Un canto di testo tiene il suo colore in s.colore; uno spartito in db.coloriSpartiti[id], accanto ai colori dei
  // libri, perche' gli spartiti inclusi nell'app del telefono non si possono cambiare. Senza una scelta il canto ha il
  // colore del suo libro. Il colore non fa parte del contenuto del canto: sceglierlo non e' una correzione, e non
  // cambia ne' il segno "rivisto" ne' il conto dei canti cambiati dopo una revisione.
  function coloreOk(c) { return typeof c === 'string' && RE_COLORE.test(c) ? c : ''; }
  function coloreCanto(s) { return s ? coloreOk(s.colore) : ''; }
  function coloreSpartito(id) { return coloreOk(db.coloriSpartiti && db.coloriSpartiti[String(id || '')]); }
  function coloreSpMetti(id, c) {
    id = String(id || ''); c = coloreOk(c);
    var o = {}; Object.keys(db.coloriSpartiti || {}).forEach(function (x) { if (x !== id) o[x] = db.coloriSpartiti[x]; });
    if (c && spOk(id)) o[id] = c;
    db.coloriSpartiti = o;
  }
  // i colori degli spartiti che arrivano da un file: solo gli id e i valori che l'app conosce
  function coloriSpPuliti(o) {
    var r = {};
    if (o && typeof o === 'object' && !Array.isArray(o)) Object.keys(o).slice(0, 20000).forEach(function (k) { if (spOk(k) && coloreOk(o[k])) r[k] = o[k]; });
    return r;
  }
  // ... si aggiungono dove qui lo spartito non ha gia' un colore scelto; restituisce quanti ne ha messi
  function coloriSpAggiungi(o) {
    var n = 0; o = coloriSpPuliti(o);
    Object.keys(o).forEach(function (k) { if (!coloreSpartito(k)) { if (!db.coloriSpartiti) db.coloriSpartiti = {}; db.coloriSpartiti[k] = o[k]; n++; } });
    return n;
  }
  // il quadratino del numero di un canto e di uno spartito: il colore scelto per lui, altrimenti quello del libro
  function numCanto(s) { var c = coloreCanto(s) || (s.book ? bookColor(s.book) : coloreScelto('_none')); return c ? ' bk" style="--bc:' + c : ''; }
  function numSpartito(x) { var c = coloreSpartito(x && x.id) || coloreScelto('s:' + ((x && x.libro) || '')); return c ? ' bk" style="--bc:' + c : ''; }
  // la finestra del colore di un canto o di uno spartito:
  // o = { tipo: 'canto' | 'spartito', titolo, libro ('' = fuori dai libri), attuale, metti: function (colore oppure '') }
  function pickColoreCanto(o) {
    var sp = o.tipo === 'spartito', lui = sp ? 'lo spartito' : 'il canto';
    var p = modal('<h3>' + (sp ? 'Colore dello spartito' : 'Colore del canto') + '</h3><p>' + esc(o.titolo || '') + '</p>' +
      '<p style="font-size:13px;color:var(--muted)">\u00c8 il colore del suo numero negli elenchi e nella ricerca. ' +
      (o.libro ? 'Senza una scelta ' + lui + ' ha il colore del suo libro (' + esc(o.libro) + ').' : 'Senza una scelta ' + lui + ' ha il colore di tutti gli altri.') + '</p>' +
      '<div class="swatches">' + PICK_COLORS.map(function (c) { return '<button class="sw' + (c === o.attuale ? ' on' : '') + '" data-c="' + c + '" style="background:' + c + '" aria-label="' + c + '"></button>'; }).join('') + '</div>' +
      '<div class="btns"><button class="btn" data-c="">' + (o.libro ? 'Come il libro' : 'Nessun colore') + '</button><button class="btn" data-x="1">Annulla</button></div>', { center: true });
    p.id = 'colCanto';
    p.querySelector('[data-x]').onclick = function () { closeModal(); };
    Array.prototype.forEach.call(p.querySelectorAll('[data-c]'), function (b) { b.onclick = function () { closeModal(true); o.metti(coloreOk(b.dataset.c)); }; });
  }
  function coloreCantoScegli() {
    var s = cur && cur.song; if (!s) return;
    pickColoreCanto({ tipo: 'canto', titolo: (s.number ? s.number + '. ' : '') + s.title, libro: s.book || '', attuale: coloreCanto(s), metti: function (c) {
      if (c) s.colore = c; else delete s.colore;
      save(); drawSong();
      toast(c ? 'Colore scelto: \u00e8 quello del numero, negli elenchi e nella ricerca' : (s.book ? 'Il canto torna al colore del suo libro' : 'Colore tolto'));
    } });
  }
  function bookOrder(b) { var i = allBooks().indexOf(b); return i < 0 ? 999 : i; }
  // Ordine unico dei libri (pagina iniziale e "Gestisci libri"): canti con accordi ('c:nome') e libri di spartiti ('s:nome')
  // insieme, in db.ordineLibri. I libri nuovi vanno in fondo; senza un ordine scelto vengono prima i canti e poi gli spartiti.
  function libriSpartiti() { return (window.Spartiti && window.Spartiti.libri && window.Spartiti.libri()) || null; }
  function ordineLibri() {
    var sp = libriSpartiti();
    var canti = allBooks().map(function (b) { return 'c:' + b; }), spart = (sp || []).map(function (x) { return 's:' + x.libro; });
    // finché l'elenco degli spartiti non è caricato le loro voci restano dove sono
    var ord = (db.ordineLibri || []).filter(function (k, i, a) { return a.indexOf(k) === i && (k.slice(0, 2) === 'c:' ? canti.indexOf(k) >= 0 : (!sp || spart.indexOf(k) >= 0)); });
    canti.concat(spart).forEach(function (k) { if (ord.indexOf(k) < 0) ord.push(k); });
    return ord;
  }
  function salvaOrdine(ord) {
    db.ordineLibri = ord.slice();
    // l'ordine dei libri di canti (filtri, elenchi, esportazione) segue quello scelto
    db.books = ord.filter(function (k) { return k.slice(0, 2) === 'c:'; }).map(function (k) { return k.slice(2); });
    save();
  }
  function sortSongs(arr) {
    return arr.sort(function (a, b) {
      return (bookOrder(a.book) - bookOrder(b.book)) || numCmp(a.number, b.number) || a.title.localeCompare(b.title, 'it');
    });
  }

  // indice di ricerca (cache)
  var idx = null;
  function invalidate() { idx = null; }
  function index() {
    if (idx) return idx;
    idx = {};
    db.songs.forEach(function (s) {
      var plain = C.plainText(s.body);
      idx[s.id] = {
        t: ' ' + norm(s.title) + ' ', k: ' ' + norm((s.keywords || '') + ' ' + (s.author || '')) + ' ',
        x: ' ' + norm(plain) + ' ', n: String(s.number || '').toLowerCase().trim(), b: norm(s.book), lines: plain.split('\n')
      };
    });
    return idx;
  }
  function search(q, book) {
    var I = index();
    var toks = norm(q).split(' ').filter(Boolean);
    var nq = norm(q);
    var res = [];
    db.songs.forEach(function (s) {
      if (book === '_none') { if (s.book) return; } else if (book && book !== '*' && s.book !== book) return;
      var e = I[s.id];
      if (!toks.length) { res.push({ s: s, score: 0 }); return; }
      var score = 0;
      for (var i = 0; i < toks.length; i++) {
        var t = toks[i], hit = 0;
        if (e.n && e.n === t) hit += 40;
        if (e.t.indexOf(' ' + t) >= 0) hit += 15; else if (e.t.indexOf(t) >= 0) hit += 8;
        if (e.k.indexOf(' ' + t) >= 0) hit += 7; else if (e.k.indexOf(t) >= 0) hit += 4;
        if (e.x.indexOf(' ' + t) >= 0) hit += 3; else if (e.x.indexOf(t) >= 0) hit += 1;
        if (e.b.indexOf(t) >= 0 && toks.length > 1) hit += 1;
        if (!hit) return;
        score += hit;
      }
      if (toks.length > 1) {
        if (e.t.indexOf(nq) >= 0) score += 40;
        if (e.x.indexOf(nq) >= 0) score += 20;
      }
      res.push({ s: s, score: score });
    });
    res.sort(function (a, b) {
      return (b.score - a.score) || (bookOrder(a.s.book) - bookOrder(b.s.book)) || numCmp(a.s.number, b.s.number) || a.s.title.localeCompare(b.s.title, 'it');
    });
    return { items: res, toks: toks };
  }
  function snippet(s, toks) {
    if (!toks.length) return '';
    var e = index()[s.id];
    if (toks.every(function (t) { return e.t.indexOf(t) >= 0; })) return '';
    var best = null, bestN = 0;
    e.lines.forEach(function (l) {
      var nl = norm(l); if (!nl) return;
      var n = toks.filter(function (t) { return nl.indexOf(t) >= 0; }).length;
      if (n > bestN) { bestN = n; best = l; }
    });
    if (!best) return '';
    return highlight(best.trim(), toks);
  }
  function highlight(text, toks) {
    // evidenzia ignorando gli accenti
    var base = text.normalize('NFD');
    var map = []; var flat = '';
    for (var i = 0; i < base.length; i++) { if (/[\u0300-\u036f]/.test(base[i])) continue; flat += base[i].toLowerCase(); map.push(i); }
    var marks = [];
    toks.forEach(function (t) { var p = flat.indexOf(t); if (p >= 0) marks.push([map[p], (map[p + t.length - 1] || base.length - 1) + 1]); });
    marks.sort(function (a, b) { return a[0] - b[0]; });
    var out = '', last = 0;
    marks.forEach(function (m) { if (m[0] < last) return; out += esc(base.slice(last, m[0]).normalize('NFC')) + '<b>' + esc(base.slice(m[0], m[1]).normalize('NFC')) + '</b>'; last = m[1]; });
    return out + esc(base.slice(last).normalize('NFC'));
  }

  // ---------- stato e navigazione ----------
  var state = { q: '', book: '*', nav: null, listScroll: 0, immersive: false, panel: null };
  function go(h, replace) { if (replace) location.replace('#' + h); else location.hash = h; }
  function route() {
    // l'editor del rigo \u00e8 aperto sopra l'editor del canto: la pagina sotto non cambia
    if (window.Spartiti && window.Spartiti.rigoAperto && window.Spartiti.rigoAperto() && edAperto) {
      if (location.hash !== edAperto.hash) history.replaceState(null, '', edAperto.hash || '#');
      return;
    }
    // l'editor di un canto con modifiche non salvate: prima di cambiare pagina si chiede
    if (edSporco()) {
      if (location.hash === edAperto.hash) return;
      var voluto = location.hash;
      history.replaceState(null, '', edAperto.hash || '#');      // l'editor resta dov'è, con il suo indirizzo
      chiediUscita(function () { location.replace(voluto || '#'); });
      return;
    }
    edAperto = null;
    var h = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
    var parts = h.split('/');
    // una registrazione in ascolto continua solo se la pagina nuova e' dello stesso canto (il suo spartito, il suo testo)
    if (window.Reg) window.Reg.semplice.rotta(parts[0] === 'song' ? { tipo: 'c', id: parts[1] } : parts[0] === 'spartito' ? { tipo: 's', id: parts[1] } : null);
    rigoZitto();
    closeModal(true);
    stopAutoScroll();
    if (A) A.keepScreenOn(staRegistrando());
    if (parts[0] === 'song' && getSong(parts[1])) return renderSong(parts[1]);
    if (A) A.setFullscreen(false);
    state.immersive = false;
    if (parts[0] === 'edit') return renderEdit(parts[1] === 'new' ? null : parts[1], parts[2]);
    if (parts[0] === 'books') return renderBooks();
    if (parts[0] === 'settings') return renderSettings();
    if ((parts[0] === 'spartiti' || parts[0] === 'spartito') && window.Spartiti) return window.Spartiti.route(parts);
    if (parts[0] === 'canti' || !window.Spartiti) return renderHome();
    renderLibri();
  }
  function showCanti() { if (window.Spartiti && location.hash !== '#canti') go('canti', true); else renderHome(); }
  window.addEventListener('hashchange', route);
  // sul PC, chiudere la finestra con un canto non salvato: il programma di navigazione chiede conferma
  window.addEventListener('beforeunload', function (e) { if (window.IS_PC && edSporco()) { e.preventDefault(); e.returnValue = ''; } });
  window.appBack = function () {
    if (modalOpen()) { closeModal(); return true; }
    if (window.Spartiti && window.Spartiti.rigoAperto && window.Spartiti.rigoAperto()) { window.Spartiti.rigoChiudi(); return true; }
    if (edSporco()) { chiediUscita(function () { history.back(); }); return true; }
    if (state.chordEdit) { exitChordEdit(); return true; }
    if (window.Spartiti && window.Spartiti.indietro && window.Spartiti.indietro()) return true;
    if (location.hash && location.hash !== '#' && location.hash !== '#/') { history.back(); return true; }
    if (state.q) { state.q = ''; route(); return true; }
    if (staRegistrando()) { toast('Stai registrando: prima ferma e salva la registrazione'); return true; }
    return false;
  };
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { window.appBack(); return; }
    // frecce a destra e a sinistra nella pagina di un canto con accordi: canto successivo e precedente
    if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && $('#sv') && cur && cur.song && !modalOpen() && !state.chordEdit && !e.altKey && !e.metaKey &&
      !/^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || '')) {
      e.preventDefault(); step(e.key === 'ArrowRight' ? 1 : -1);
    }
  });

  function applyTheme() {
    document.body.classList.toggle('dark', !!db.settings.dark);
    document.body.style.setProperty('--tt', String(titoloOra() / 100));
    if (A) A.setBarColor(db.settings.dark ? '#11161c' : '#2E4A62');
  }
  // ---------- titolo nella barra in alto (canti e spartiti): la grandezza la sceglie chi usa l'app ----------
  var TITOLO_PASSI = [80, 100, 115, 130, 150, 175, 200, 250];
  function titoloOra() { var t = Math.round(+db.settings.titolo) || 100; return Math.max(80, Math.min(250, t)); }
  function titoloPasso(d) {
    var t = titoloOra(), i = 0;
    TITOLO_PASSI.forEach(function (v, k) { if (Math.abs(v - t) < Math.abs(TITOLO_PASSI[i] - t)) i = k; });
    db.settings.titolo = TITOLO_PASSI[Math.max(0, Math.min(TITOLO_PASSI.length - 1, i + d))];
    save(); applyTheme();
    return db.settings.titolo;
  }
  // testo: il titolo per intero (nella barra può essere tagliato); dopo(true) a ogni cambio, dopo() alla chiusura
  function titoloDialog(testo, dopo) {
    var p = modal('<h3>Titolo in alto</h3><p id="ttx" style="font-weight:600;line-height:1.25;margin:0 0 10px"></p>' +
      '<div class="row"><div class="lab">Grandezza del titolo<br><span style="font-size:12px;color:var(--muted)">vale per tutti i canti e gli spartiti</span></div>' +
      '<button class="round" data-d="-1">A\u2212</button><div id="ttv" style="min-width:58px;text-align:center;font-weight:700"></div><button class="round" data-d="1">A+</button></div>' +
      '<div class="btns"><button class="btn pri" data-ok="1">Fatto</button></div>', { onclose: function () { if (dopo) dopo(false); } });
    function mostra() {
      $('#ttv', p).textContent = titoloOra() + '%';
      var x = $('#ttx', p); x.textContent = testo || ''; x.style.fontSize = Math.round(17 * titoloOra() / 100) + 'px';
      x.classList.toggle('hidden', !testo);
    }
    $$('[data-d]', p).forEach(function (b) { b.onclick = function () { titoloPasso(+b.dataset.d); mostra(); if (dopo) dopo(true); }; });
    $('[data-ok]', p).onclick = function () { closeModal(); };
    mostra();
  }
  // ---------- numero della strofa e scritte come "Coro:" in grassetto ----------
  // "1.", "2)", "3°", "1 " a inizio strofa; non i numeri veri ("144.000 saranno")
  var RE_NUM = /^(\s*\d{1,3}\s*[.)\u00b0\u00aa]?)(?=\s|[A-Za-z\u00c0-\u00ff\u201c"'\u00ab(]|$)/;
  // "Coro:", "CORO:", "1° Coro:", "Rit.", "Ritornello:", "Finale:" a inizio riga
  var RE_ETI = /^(\s*(?:\d{1,3}\s*[.)\u00b0\u00aa]?\s*)?(?:coro|ritornello|rit\.?|finale|coda|bridge|strofa)\s*\d{0,2}\s*[:.])/i;
  var RE_CORO = /^(\s*(?:coro|ritornello|rit\.?)\s*)$/i;
  function numGrassetto() { return db.settings.numGrassetto !== false; }
  // ---------- il coro in corsivo ----------
  // una riga che apre il coro ("Coro:", "CORO", "1° Coro:", "Rit.") e una che apre un'altra parte (un numero di strofa, "Finale:")
  var RE_CORO_APRE = /^\s*(?:\d{1,3}\s*[.)\u00b0\u00aa]?\s*)?(?:coro|ritornello|rit\.?)\s*\d{0,2}\s*(?:[:.]|$)/i;
  var RE_ALTRA_PARTE = /^\s*(?:\d{1,2}\s*[.)]\s+\S|(?:\d{1,2}\s*[.)\u00b0\u00aa]?\s*)?(?:finale|coda|bridge|ponte|strofa)\s*\d{0,2}\s*[:.])/i;
  var RE_NOTA_CORO = /^(?:coro|rit(?:ornello)?\.?|chorus|refrain)\s*[:.]?$/i;
  function coroCorsivo() { return db.settings.coroCorsivo !== false; }
  // il triangolo sugli spartiti "da controllare" (acceso se non \u00e8 mai stato spento)
  function triangoli() { return db.settings.triangoli !== false; }
  // Segue le righe di una strofa, una dopo l'altra, e dice quali sono del coro: tutte se la strofa è un coro (tutto),
  // altrimenti da una riga che comincia con "Coro:" fino alla fine della strofa o a una riga che apre un'altra parte.
  function seguiCoro(tutto) {
    var dentro = !!tutto;
    return function (t) {
      if (tutto || !t || !t.trim()) return dentro;
      if (RE_CORO_APRE.test(t)) dentro = true;
      else if (dentro && RE_ALTRA_PARTE.test(t)) dentro = false;
      return dentro;
    };
  }
  // la riga con il suo inizio in grassetto, se comincia con un'etichetta o (primaRiga) con il numero della strofa
  function rigaSegnata(t, primaRiga) {
    var m = RE_ETI.exec(t) || RE_CORO.exec(t) || (primaRiga && numGrassetto() ? RE_NUM.exec(t) : null);
    if (!m || !m[1].trim()) return esc(t);
    return '<b class="ns">' + esc(m[1]) + '</b>' + esc(t.slice(m[1].length));
  }
  // una strofa scritta sotto lo spartito (testo con gli a capo) in HTML
  function strofaHtml(testo) {
    var primo = true, segue = seguiCoro(false), corsivo = coroCorsivo();
    return String(testo || '').split('\n').map(function (r) {
      var h = rigaSegnata(r, primo), co = segue(r) && corsivo;
      if (r.trim()) primo = false;
      return '<div class="rg' + (co ? ' co' : '') + '">' + (h || '&nbsp;') + '</div>';
    }).join('');
  }
  // tasto Casa: la pagina iniziale con i libri, senza ricerca aperta
  function goHome() {
    state.q = ''; state.libriScroll = 0;
    if (!window.Spartiti) state.book = '*';
    if (location.hash.replace(/^#\/?/, '')) go(''); else route();
  }

  // ---------- modali ----------
  function modalOpen() { return !!$('#modal-root').firstChild; }
  function closeModal(silent) { var r = $('#modal-root'); if (r.firstChild && r._onclose && !silent) r._onclose(); r.innerHTML = ''; r._onclose = null; }
  function modal(html, opts) {
    opts = opts || {};
    var r = $('#modal-root');
    r.innerHTML = '<div class="overlay' + (opts.center ? ' center' : '') + '"><div class="panel">' + html + '</div></div>';
    r._onclose = opts.onclose || null;
    var ov = r.firstChild;
    ov.addEventListener('click', function (e) { if (e.target === ov && !opts.locked) closeModal(); });
    return ov.firstChild;
  }
  function confirmBox(title, text, okLabel, onOk, danger) {
    var p = modal('<h3>' + esc(title) + '</h3><p>' + text + '</p><div class="btns"><button class="btn" data-a="no">Annulla</button><button class="btn pri' + (danger ? ' danger' : '') + '" data-a="ok">' + esc(okLabel) + '</button></div>', { center: true });
    p.querySelector('[data-a=no]').onclick = function () { closeModal(); };
    p.querySelector('[data-a=ok]').onclick = function () { closeModal(true); onOk(); };
  }
  function promptBox(title, value, okLabel, onOk) {
    var p = modal('<h3>' + esc(title) + '</h3><input id="pb" value="' + esc(value || '') + '"><div class="btns"><button class="btn" data-a="no">Annulla</button><button class="btn pri" data-a="ok">' + esc(okLabel) + '</button></div>', { center: true });
    var inp = p.querySelector('#pb'); setTimeout(function () { inp.focus(); inp.select(); }, 50);
    p.querySelector('[data-a=no]').onclick = function () { closeModal(); };
    function ok() { var v = inp.value.trim(); if (!v) return; closeModal(true); onOk(v); }
    p.querySelector('[data-a=ok]').onclick = ok;
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') ok(); });
  }
  function menu(items) {
    var p = modal('<div class="menu">' + items.map(function (it, i) { return '<button data-i="' + i + '"' + (it.danger ? ' style="color:var(--danger)"' : '') + '>' + esc(it.label) + '</button>'; }).join('') + '</div>');
    $$('button', p).forEach(function (b) { b.onclick = function () { closeModal(true); items[+b.dataset.i].fn(); }; });
    // un menu lungo che non sta tutto nello schermo si stringe un po': le voci si vedono tutte senza scorrere
    if (p.scrollHeight > p.clientHeight + 2) p.classList.add('stretto');
  }

  // ---------- HOME ----------
  function renderHome() {
    var books = allBooks();
    var hasNone = db.songs.some(function (s) { return !s.book; });
    var counts = {}; db.songs.forEach(function (s) { counts[s.book || '_none'] = (counts[s.book || '_none'] || 0) + 1; });
    if (state.book !== '*' && state.book !== '_set' && state.book !== '_none' && books.indexOf(state.book) < 0) state.book = '*';
    var chips = '<button class="chip' + (state.book === '*' ? ' on' : '') + '" data-b="*">Tutti<span class="n">' + db.songs.length + '</span></button>' +
      '<button class="chip' + (state.book === '_set' ? ' on' : '') + '" data-b="_set">\u2605 Scaletta<span class="n">' + db.setlist.length + '</span></button>' +
      books.map(function (b) { return '<button class="chip' + (state.book === b ? ' on' : '') + '" data-b="' + esc(b) + '"><i class="dot" style="background:' + bookColor(b) + '"></i>' + esc(b) + '<span class="n">' + (counts[b] || 0) + '</span></button>'; }).join('') +
      (hasNone ? '<button class="chip' + (state.book === '_none' ? ' on' : '') + '" data-b="_none">Senza libro<span class="n">' + counts._none + '</span></button>' : '');
    // sto rivedendo questo libro: il filtro "Da rivedere" mostra solo i canti senza il segno
    var daRiv = libroVero() && revLavoro('c:' + state.book) ? db.songs.filter(function (s) { return s.book === state.book && !s.rivisto; }).length : 0;
    if (!daRiv) state.daRiv = false;
    if (daRiv) chips += '<button class="chip crev' + (state.daRiv ? ' on' : '') + '" id="chRiv">Da rivedere<span class="n">' + daRiv + '</span></button>';
    $('#app').innerHTML =
      '<div class="page">' +
      '<div class="bar">' + (window.Spartiti ? '<button class="ib" id="toLibri" aria-label="Libri">' + ICON.back + '</button><div class="ttl">' + esc(state.book === '*' ? 'Tutti i canti con accordi' : state.book === '_set' ? 'Scaletta' : state.book === '_none' ? 'Canti senza libro' : state.book) + '</div>' : '<div class="ttl">Canti e Accordi</div>') + '<button class="ib" id="menuBtn" aria-label="Menu">' + ICON.more + '</button></div>' +
      '<div class="searchwrap">' + ICON.search.replace('<svg', '<svg class="sicon"') + '<input id="q" type="search" autocomplete="off" placeholder="Cerca titolo, parole, numero\u2026" value="' + esc(state.q) + '"><button class="ib clear' + (state.q ? '' : ' hidden') + '" id="clr">' + ICON.close + '</button></div>' +
      '<div class="chips" id="chips">' + chips + '</div>' +
      '<div class="list" id="list"></div>' +
      '<button class="fab" id="add" aria-label="Nuovo canto">+</button></div>';
    var q = $('#q');
    q.addEventListener('input', function () { state.q = q.value; $('#clr').classList.toggle('hidden', !q.value); state.listScroll = 0; renderList(); });
    q.addEventListener('keydown', function (e) { if (e.key === 'Enter') q.blur(); });
    $('#clr').onclick = function () { state.q = ''; q.value = ''; $('#clr').classList.add('hidden'); renderList(); };
    $$('#chips .chip[data-b]').forEach(function (c) { c.onclick = function () { state.book = c.dataset.b; state.daRiv = false; state.listScroll = 0; renderHome(); }; });
    if ($('#chRiv')) $('#chRiv').onclick = function () { state.daRiv = !state.daRiv; state.listScroll = 0; renderHome(); };
    var on = $('#chips .chip.on'); if (on) on.scrollIntoView({ inline: 'center', block: 'nearest' });
    $('#add').onclick = addMenu;
    $('#menuBtn').onclick = homeMenu;
    if ($('#toLibri')) $('#toLibri').onclick = function () { go('', true); };
    renderList();
    $('#list').scrollTop = state.listScroll;
  }
  // ---------- PAGINA PRINCIPALE: i libri, e una sola ricerca per canti e spartiti ----------
  function renderLibri() {
    $('#app').innerHTML =
      '<div class="page">' +
      // la versione installata si legge qui, in alto nella pagina iniziale (e in fondo alle Impostazioni)
      '<div class="bar"><div class="ttl">Canti e Spartiti</div><span class="ver" id="verHome" title="Versione installata">versione ' + esc(VERSION.replace(/^PC /, '')) + '</span>' +
      '<button class="ib" id="menuBtn" aria-label="Menu">' + ICON.more + '</button></div>' +
      '<div class="searchwrap">' + ICON.search.replace('<svg', '<svg class="sicon"') + '<input id="q" type="search" autocomplete="off" placeholder="Cerca in tutti i libri: titolo, parole, numero\u2026" value="' + esc(state.q) + '"><button class="ib clear' + (state.q ? '' : ' hidden') + '" id="clr">' + ICON.close + '</button></div>' +
      (window.IS_PC ? '<div id="cartAvv"></div><div id="revAvv"></div>' : '') +
      '<div class="list" id="list"></div>' +
      '<button class="fab" id="add" aria-label="Aggiungi">+</button></div>';
    var q = $('#q');
    q.addEventListener('input', function () { state.q = q.value; $('#clr').classList.toggle('hidden', !q.value); state.libriScroll = 0; renderLibriList(); });
    q.addEventListener('keydown', function (e) { if (e.key === 'Enter') q.blur(); });
    $('#clr').onclick = function () { state.q = ''; q.value = ''; $('#clr').classList.add('hidden'); renderLibriList(); };
    $('#add').onclick = function () { state.book = '*'; addMenu(); };
    $('#menuBtn').onclick = homeMenu;
    if (window.IS_PC && window.Spartiti && window.Spartiti.cartellaAvviso) window.Spartiti.cartellaAvviso();
    if (window.IS_PC) { revAvviso(); if (Date.now() - revCercato > 60000) revCerca(); }
    renderLibriList();
    if (window.Spartiti && window.Spartiti.libri && !window.Spartiti.libri()) window.Spartiti.loadIndex().then(function () { if (onLibri()) renderLibriList(); }).catch(function () { });
  }
  function revTegola(k) { if (!/^[cs]:/.test(k)) return ''; var t = revRiga(k, revLavoro(k) ? revContaLibro(k) : null); return t ? '<span class="lr">' + esc(t) + '</span>' : ''; }
  function onLibri() { return !!$('#list') && !location.hash.replace(/^#\/?/, ''); }
  function renderLibriList() {
    var el = $('#list'); if (!el) return;
    var toks = norm(state.q).split(' ').filter(Boolean);
    if (!toks.length) {
      var books = allBooks();
      var counts = {}; db.songs.forEach(function (s) { counts[s.book || '_none'] = (counts[s.book || '_none'] || 0) + 1; });
      var spl = (window.Spartiti && window.Spartiti.libri && window.Spartiti.libri()) || [];
      var html = '<div class="libri">';
      // ogni linguetta ha il suo colore, a scelta: dai tre puntini sulla linguetta oppure da Gestisci libri
      var tegola = function (cls, attr, k, titolo, sotto, colore) {
        return '<div class="lw"><button class="libro' + cls + '" ' + attr + (colore ? ' style="--bc:' + colore + '"' : '') + '><span class="lt">' + titolo + '</span><span class="ls">' + sotto + '</span>' + revTegola(k) + '</button>' +
          '<button class="lmn" data-k="' + esc(k) + '" aria-label="Colore e altro" title="Colore del libro e altro">' + ICON.more + '</button></div>';
      };
      ordineLibri().forEach(function (k) {
        var b = k.slice(2);
        if (k.slice(0, 2) === 'c:') {
          if (books.indexOf(b) >= 0) html += tegola('', 'data-c="' + esc(b) + '"', k, esc(b), '\u266b Canti con accordi \u00b7 ' + (counts[b] || 0), bookColor(b) || 'var(--accent)');
          return;
        }
        var x = spl.filter(function (y) { return y.libro === b; })[0];
        if (x) html += tegola(' sp', 'data-s="' + esc(x.libro) + '"', k, esc(x.libro), '\ud83c\udfbc Spartiti \u00b7 ' + x.n, coloreScelto(k));
      });
      if (counts._none) html += tegola(' altro', 'data-c="_none"', '_none', 'Senza libro', '\u266b ' + counts._none + ' canti', coloreScelto('_none'));
      html += tegola(' altro', 'data-c="_set"', '_set', '\u2605 Scaletta', db.setlist.length + ' canti', coloreScelto('_set'));
      html += '</div>';
      el.innerHTML = html;
      $$('.lmn', el).forEach(function (b) {
        b.onclick = function (e) {
          e.stopPropagation();
          var k = b.dataset.k;
          menu([
            { label: k === '_set' || k === '_none' ? 'Colore della linguetta\u2026' : 'Colore del libro\u2026', fn: function () { pickColore(k, function () { if (onLibri()) renderLibriList(); }); } },
            { label: 'Revisione del libro\u2026', no: !/^[cs]:/.test(k), fn: function () { revisioneLibro(k); } },
            { label: 'Gestisci libri', fn: function () { go('books'); } }
          ].filter(function (v) { return !v.no; }));
        };
      });
      $$('.libro', el).forEach(function (b) {
        b.onclick = function () {
          state.q = '';
          if (b.dataset.s !== undefined) { window.Spartiti.setQuery(''); window.Spartiti.setLibro(b.dataset.s); go('spartiti'); return; }
          state.book = b.dataset.c; state.daRiv = false; state.listScroll = 0; go('canti');
        };
      });
      return;
    }
    // ricerca unica: canti con accordi e spartiti nella stessa lista, i piu' pertinenti prima
    var res = search(state.q, '*').items.map(function (x) { return { k: 'c', s: x.s, score: x.score }; });
    var sp = window.Spartiti && window.Spartiti.search ? window.Spartiti.search(state.q, function () { if (onLibri()) renderLibriList(); }) : null;
    var nq = norm(state.q);
    (sp || []).forEach(function (x) {
      var t = norm(x.titolo), inc = norm(x.incipit), score = 0;
      toks.forEach(function (k) {
        if (String(parseInt(x.numero, 10)) === k) score += 40;
        if ((' ' + t).indexOf(' ' + k) >= 0) score += 15; else if (t.indexOf(k) >= 0) score += 8;
        if (inc.indexOf(k) >= 0) score += 4; else score += 2;
      });
      if (toks.length > 1 && t.indexOf(nq) >= 0) score += 40;
      if (toks.length > 1 && (x._h || '').indexOf(nq) >= 0) score += 20;
      res.push({ k: 's', x: x, score: score });
    });
    res.sort(function (a, b) { return b.score - a.score; });
    var nC = res.filter(function (r) { return r.k === 'c'; }).length, nS = res.length - nC;
    if (!res.length) { el.innerHTML = '<div class="empty">Nessun canto o spartito trovato.</div>'; return; }
    var max = 250;
    state.lastList = res.filter(function (r) { return r.k === 'c'; }).map(function (r) { return r.s.id; });
    el.innerHTML = '<div class="count">' + nC + (nC === 1 ? ' canto' : ' canti') + ' con accordi \u00b7 ' + nS + ' spartiti</div>' + res.slice(0, max).map(function (r) {
      if (r.k === 'c') {
        var s = r.s, sn = snippet(s, toks);
        return '<div class="item" data-id="' + esc(s.id) + '"><div class="num' + numCanto(s) + '">' + esc(s.number || '\u2022') + '</div><div class="main"><div class="t">' + esc(s.title) + segnoCanto(s) + '</div><div class="s">\u266b ' + esc(s.book || 'Senza libro') + (sn ? ' \u00b7 ' + sn : '') + '</div></div>' + sideHtml(s) + '</div>';
      }
      var x = r.x;
      return '<div class="item spitem" data-sp="' + esc(x.id) + '"><div class="num sp' + numSpartito(x) + '">' + esc(x.numero || '\u266a') + '</div><div class="main"><div class="t">' + esc(x.titolo || 'Senza titolo') + '</div><div class="s">\ud83c\udfbc ' + esc(x.libro || '') + (x.incipit ? ' \u00b7 ' + esc(x.incipit) : '') + '</div></div><div class="side">\ud83c\udfbc</div></div>';
    }).join('') + (res.length > max ? '<div class="count">\u2026 e altri ' + (res.length - max) + ': aggiungi una parola per restringere</div>' : '');
    $$('.item', el).forEach(function (it) {
      it.onclick = function () {
        state.libriScroll = el.scrollTop;
        if (it.dataset.sp) { window.Spartiti.setBack(''); go('spartito/' + it.dataset.sp); return; }
        state.nav = null;
        go('song/' + encodeURIComponent(it.dataset.id));
      };
    });
    el.scrollTop = state.libriScroll || 0;
  }
  function addMenu() {
      var bk = encodeURIComponent(state.book !== '*' && state.book !== '_set' && state.book !== '_none' ? state.book : '');
      if (window.IS_PC) {
        menu([
          { label: 'Scrivi un canto nuovo', fn: function () { go('edit/new/' + bk); } },
          { label: '\ud83d\udcc4  Importa un PDF di canti (testo e accordi), anche fatto di immagini', fn: function () { A.openPdf(); } },
          { label: '\ud83d\uddbc\ufe0f  Da immagini o foto di canti (JPG, PNG): legge testo e accordi', fn: function () { A.photo('gallery'); } },
          { label: 'Da altro file (.canti, testo, ChordPro)', fn: importFile },
          { label: '\ud83c\udfbc  Importa spartiti (PDF, Finale, MusicXML, foto): libro nuovo o canto singolo', fn: function () { window.Spartiti.importa(); } },
          { label: '\ud83d\udce5  Importa dalla cartella \u201cDa importare\u201d', fn: function () { window.Spartiti.cartella(); } },
          { label: 'Vai a tutti gli spartiti', fn: function () { go('spartiti'); } }
        ]);
        return;
      }
      if (!(A && A.hasPhoto && A.hasPhoto())) { go('edit/new/' + bk); return; }
      menu([
        { label: '\ud83d\udcc4  Importa un PDF di canti', fn: function () { A.openPdf ? A.openPdf() : importFile(); } },
        { label: 'Scrivi un canto nuovo', fn: function () { go('edit/new/' + bk); } },
        { label: 'Da foto: scatta una foto', fn: function () { A.photo('camera'); } },
        { label: 'Da foto: scegli dalla galleria (anche pi\u00f9 foto)', fn: function () { A.photo('gallery'); } },
        { label: 'Da altro file (.canti, testo, ChordPro)', fn: importFile },
        { label: '\ud83c\udfbc  Spartiti da un file dell\u2019app (.zip): libro, canto o correzioni', fn: function () { window.Spartiti.importa(); } }
      ]);
  }
  function libroVero() { return state.book !== '*' && state.book !== '_set' && state.book !== '_none'; }
  function renderList() {
    var el = $('#list'); if (!el) return;
    var items, toks = [];
    if (state.book === '_set') {
      var r0 = search(state.q, '*'); toks = r0.toks;
      var ok = {}; r0.items.forEach(function (x) { ok[x.s.id] = 1; });
      items = db.setlist.map(getSong).filter(function (s) { return s && ok[s.id]; });
    } else {
      var r = search(state.q, state.book); toks = r.toks;
      items = r.items.map(function (x) { return x.s; });
    }
    var soloDaRiv = !!state.daRiv && libroVero();
    if (soloDaRiv) items = items.filter(function (s) { return !s.rivisto; });
    state.lastList = items.map(function (s) { return s.id; });
    function legaRiv() { var b = $('#rivNo'); if (b) b.onclick = function () { state.daRiv = false; state.listScroll = 0; renderHome(); }; }
    if (soloDaRiv && !items.length) {
      el.innerHTML = '<div class="empty">' + (state.q ? 'Nessun canto da rivedere con queste parole.' : 'Nessun canto da rivedere: in questo libro sono tutti rivisti.') + '<br><br><button class="btn" id="rivNo">Mostra tutti</button></div>';
      legaRiv(); return;
    }
    var spHtml = spartitiResults(toks);
    if (!items.length && spHtml) { el.innerHTML = '<div class="count">Nessun canto con accordi trovato.</div>' + spHtml; bindSpResults(el); return; }
    if (!items.length) {
      el.innerHTML = '<div class="empty">' + (state.book === '_set' && !db.setlist.length ?
        'La scaletta \u00e8 vuota.<br>Apri un canto e dal menu \u22ee scegli \u201cAggiungi alla scaletta\u201d.' :
        db.songs.length ? 'Nessun canto trovato.' : 'Non ci sono ancora canti.<br>Tocca + per aggiungerne uno, oppure importa un file dal menu \u22ee.') + '</div>';
      return;
    }
    var html = soloDaRiv ? '<div class="count">' + items.length + ' da rivedere <button class="lnk" id="rivNo">Mostra tutti</button></div>' :
      (state.q ? '<div class="count">' + items.length + (items.length === 1 ? ' canto' : ' canti') + '</div>' : '');
    html += items.map(function (s, i) {
      var sn = snippet(s, toks);
      var sub = state.book === '*' || state.book === '_set' ? esc(s.book || 'Senza libro') : '';
      if (sn) sub = (sub ? sub + ' \u00b7 ' : '') + sn;
      else if (!sub && s.author) sub = esc(s.author);
      return '<div class="item" data-id="' + esc(s.id) + '"><div class="num' + numCanto(s) + '">' + (state.book === '_set' ? (i + 1) : esc(s.number || '\u2022')) + '</div><div class="main"><div class="t">' + esc(s.title) + segnoCanto(s) + '</div>' + (sub ? '<div class="s">' + sub + '</div>' : '') + '</div>' + sideHtml(s) + '</div>';
    }).join('');
    el.innerHTML = html + spHtml;
    bindSpResults(el);
    legaRiv();
    el.onclick = function (e) {
      var it = e.target.closest('.item'); if (!it || it.dataset.sp) return;
      state.listScroll = el.scrollTop;
      // dal filtro "Da rivedere" precedente e successivo passano solo per i canti ancora da rivedere
      state.nav = state.book === '_set' ? { ids: state.lastList.slice(), label: 'Scaletta' } : (soloDaRiv ? { ids: state.lastList.slice(), label: 'Da rivedere' } : null);
      go('song/' + encodeURIComponent(it.dataset.id));
    };
  }
  // ricerca unica: sotto i canti con accordi mostra anche gli spartiti trovati
  function spartitiResults(toks) {
    if (true || !window.Spartiti || !toks.length) return '';
    var r = window.Spartiti.search(state.q, function () { if ($('#list') && !$('.songview')) renderList(); });
    if (!r || !r.length) return '';
    var max = 60;
    return '<div class="sechead">\ud83c\udfbc Spartiti <span>' + r.length + '</span></div>' + r.slice(0, max).map(function (x) {
      return '<div class="item spitem" data-sp="' + esc(x.id) + '"><div class="num">' + esc(x.numero || '\u266a') + '</div><div class="main"><div class="t">' + esc(x.titolo || 'Senza titolo') + '</div><div class="s">\ud83c\udfbc ' + esc(x.libro || '') + (x.incipit ? ' \u00b7 ' + esc(x.incipit) : '') + '</div></div></div>';
    }).join('') + (r.length > max ? '<div class="count">\u2026 e altri ' + (r.length - max) + ' nella scheda Spartiti</div>' : '');
  }
  function bindSpResults(el) {
    $$('.spitem', el).forEach(function (it) { it.onclick = function (e) { e.stopPropagation(); state.listScroll = el.scrollTop; if (window.Spartiti.setBack) window.Spartiti.setBack(''); go('spartito/' + it.dataset.sp); }; });
  }
  function homeMenu() {
    var voci = [
      { label: 'Importa un PDF di canti', fn: function () { A && A.openPdf ? A.openPdf() : importFile(); } },
      { label: 'Gestisci libri', fn: function () { go('books'); } },
      { label: 'Importa canti (PDF, foto, file .canti o testo)', fn: importFile },
      { label: 'Esporta / salva copia di tutto', fn: exportAll }
    ];
    // sul telefono gli spartiti tolti dall'elenco si possono ripristinare
    var nEl = !window.IS_PC && window.Spartiti && window.Spartiti.quantiEliminati ? window.Spartiti.quantiEliminati() : 0;
    if (nEl) voci.push({ label: 'Spartiti eliminati (' + nEl + '): ripristina\u2026', fn: function () { window.Spartiti.eliminati(); } });
    // sul PC: la cartella dove si lasciano i file da aggiungere
    if (window.IS_PC && window.Spartiti && window.Spartiti.cartella) {
      var nC = window.Spartiti.cartellaQuanti();
      voci.push({ label: '\ud83d\udce5  Importa dalla cartella \u201cDa importare\u201d' + (nC ? ' (' + nC + ' file)' : ''), fn: function () { window.Spartiti.cartella(); } });
      voci.push({ label: 'Apri la cartella \u201cDa importare\u201d', fn: function () { window.Spartiti.cartellaApri('da_importare'); } });
    }
    voci.push({ label: 'Impostazioni', fn: function () { go('settings'); } });
    menu(voci);
  }

  // ---------- VISTA CANTO ----------
  var cur = null; // {song, shift}
  function songShift(id) { return db.shift[id] || 0; }
  // strumenti traspositori: semitoni da aggiungere ai suoni reali per ottenere la parte scritta
  var INSTR = { C: 0, Bb: 2, Eb: 9, F: 7 };
  var INSTR_LABEL = { C: 'Do (concerto)', Bb: 'Sib', Eb: 'Mib', F: 'Fa' };
  function instShift() { return INSTR[db.settings.instrument] || 0; }
  function totalShift(id) { var t = ((songShift(id) + instShift()) % 12 + 12) % 12; return t > 6 ? t - 12 : t; }
  function renderSong(id) {
    var s = getSong(id);
    cur = { song: s };
    state.chordEdit = false; state.ceSel = null;
    // precedente e successivo: i canti dello stesso libro, numero dopo numero (dalla scaletta: quelli della scaletta)
    if (!state.nav || state.nav.ids.indexOf(id) < 0) state.nav = { ids: sortSongs(db.songs.filter(function (x) { return (x.book || '') === (s.book || ''); })).map(function (x) { return x.id; }), label: '' };
    if (A) A.keepScreenOn(!!db.settings.keepScreenOn || staRegistrando());
    // la barra ha due gruppi: a sinistra indietro, casa e titolo; a destra precedente, successivo e gli strumenti.
    // Se non stanno su una riga, il secondo gruppo scende sotto e il titolo si vede per intero (vedi style.css)
    $('#app').innerHTML =
      '<div class="songview' + (state.immersive ? ' immersive' : '') + '" id="sv">' +
      '<div class="bar"><div class="bl"><button class="ib" id="bk" aria-label="Indietro" title="Indietro">' + ICON.back + '</button>' +
      '<button class="ib" id="hm" aria-label="Pagina iniziale" title="Pagina iniziale: i libri">' + ICON.home + '</button>' +
      '<div class="ttl" id="stt" title="Tocca per cambiare la grandezza del titolo"></div></div>' +
      '<div class="br"><button class="ib" id="pv" aria-label="Canto precedente" title="Canto precedente">' + ICON.prev + '</button>' +
      '<button class="ib" id="nx" aria-label="Canto successivo" title="Canto successivo">' + ICON.next + '</button>' +
      '<button class="txtbtn spsbtn hidden" id="sps" title="Lo spartito di questo canto: la melodia con le note">\u266a<span class="lb"> Spartito</span></button><i class="spz"></i>' +
      '<button class="txtbtn rvbtn hidden" id="rvb">\u2713<span class="lb"> Rivisto</span></button>' +
      '<button class="ib hidden" id="rga" aria-label="Ascolta il rigo musicale" title="Ascolta il rigo musicale del canto">' + ICO_VIA + '</button>' +
      '<button class="txtbtn keybtn" id="keyb"></button>' +
      '<button class="ib" id="view" aria-label="Visualizzazione">' + ICON.text + '</button>' +
      '<button class="ib" id="more" aria-label="Altro">' + ICON.more + '</button></div></div>' +
      '<div class="suono regbar hidden" id="svReg"></div>' +
      '<div class="stage" id="stage"><div class="sheet" id="sheet"></div></div></div>';
    // i comandi di una registrazione in ascolto (si vedono solo quando ce n'e' una)
    if (window.Reg) window.Reg.semplice.vista($('#svReg'), true);
    $('#bk').onclick = function () { window.appBack(); };
    $('#hm').onclick = goHome;
    $('#pv').onclick = function () { step(-1); };
    $('#nx').onclick = function () { step(1); };
    $('#sps').onclick = spartitoApri;
    $('#rvb').onclick = rivistoCambia;
    $('#rga').onclick = rigoTasto;
    $('#stt').onclick = function () { titoloDialog($('#stt').textContent, function () { layoutSong(); }); };
    $('#keyb').onclick = transposePanel;
    $('#view').onclick = viewPanel;
    $('#more').onclick = songMenu;
    attachGestures($('#stage'));
    drawSong();
  }
  // sotto il titolo: il canto e' rivisto, oppure l'ho cambiato io dopo l'ultima revisione del libro
  function revMeta(s) {
    var x = cantoStato(s);
    return x === 'rivisto' ? '\u2713 rivisto' : x === 'mio' ? (s.rev && s.rev.n >= 1 ? '\u270e cambiato da te dopo la revisione' : '\u270e aggiunto da te: non viene dalla revisione del libro') : '';
  }
  function drawSong() {
    rigoZitto();
    if (state.chordEdit) { rigoTastoVedi(false); chitVia(); drawChordEdit(); return; }
    var s = cur.song, st = db.settings;
    var shift = totalShift(s.id);
    var notation = st.notation;
    var pf = C.preferFlatFor(s, shift);
    var tf = function (ch) { return C.transformChord(ch, { shift: shift, notation: notation, preferFlat: pf }); };
    $('#stt').textContent = (s.number ? s.number + '. ' : '') + s.title;
    var ni = state.nav ? state.nav.ids.indexOf(s.id) : -1;
    $('#pv').disabled = ni <= 0; $('#nx').disabled = ni < 0 || ni >= state.nav.ids.length - 1;
    spartitoTasto();
    rivistoTasto();
    $('#keyb').textContent = C.keyLabel(s, shift, notation) + (instShift() ? ' \u00b7 ' + INSTR_LABEL[st.instrument] : '');
    var meta = [s.book, s.key ? 'Tono: ' + tf(s.key) + (shift ? ' (orig. ' + s.key + ')' : '') : '', instShift() ? 'parte per strumento in ' + INSTR_LABEL[st.instrument] : '', s.author, revMeta(s)].filter(Boolean).join(' \u00b7 ');
    var html = '<div class="head"><div class="st">' + (s.number ? '<span class="sn" style="color:' + (coloreCanto(s) || bookColor(s.book) || 'inherit') + '">' + esc(s.number) + '.</span> ' : '') + esc(s.title) + '</div>' + (meta ? '<div class="meta">' + esc(meta) + '</div>' : '') + datiCantoHtml(s.body) + '</div>';
    html += renderBodyHtml(s.body, st.showChords, tf);
    var sh = $('#sheet');
    sh.innerHTML = html;
    sh.classList.toggle('nochords', !st.showChords);
    rigoTastoVedi(!!$('.rigo', sh));
    chitCanto(tf, shift);
    layoutSong();
  }
  // i dati scritti nel canto con {capo: 2} {tempo: 4/4} {bpm: 90}: la riga sotto il titolo
  function datiCantoHtml(body) {
    var m = C.parse(body).meta, p = [];
    if (m.capo) p.push('Capotasto ' + m.capo);
    if (m.tempo) p.push('Tempo ' + m.tempo);
    if (m.bpm) p.push('\u2669 = ' + m.bpm);
    return p.length ? '<div class="meta dati">' + esc(p.join(' \u00b7 ')) + '</div>' : '';
  }
  // i tratti di una riga con il loro stile (grassetto, corsivo, sottolineato, colore, evidenziato), una nota in mezzo
  // alla riga, i segni di una ripetizione scritta dentro la riga
  function trattiHtml(runs, ed) {
    var X = ed ? ' data-x="1"' : '';      // per l'editor visuale: questo non fa parte delle parole
    return runs.map(function (r) {
      if (r.mk === 'A') return '<span class="rpm"' + X + '>\u2016:</span>';
      if (r.mk === 'Z') return '<span class="rpm"' + X + '>:\u2016\u00a0\u00d7' + r.n + '</span>';
      if (r.nt) return '<span class="nti"' + X + '>' + esc(r.t) + '</span>';
      var cls = [], sty = '';
      if (r.g) cls.push('tg');
      if (r.c) cls.push('tc');
      if (r.s) cls.push('ts');
      if (r.col) { if (r.col.charAt(0) === '#') sty += 'color:' + r.col + ';'; else cls.push('tk-' + r.col); }
      if (r.ev) { cls.push('te'); if (r.ev.charAt(0) === '#') sty += 'background:' + r.ev + ';'; else cls.push('te-' + r.ev); }
      if (!cls.length && !sty) return esc(r.t);
      return '<span' + (cls.length ? ' class="' + cls.join(' ') + '"' : '') + (sty ? ' style="' + sty + '"' : '') + '>' + esc(r.t) + '</span>';
    }).join('');
  }
  // Il canto in HTML. Le strofe e i cori di sempre escono identici a prima; in piu' ci sono le parti con la scritta
  // ({ponte}, {intro}...), il numero dato con {strofa: 2}, le ripetizioni (di righe, di strofe, dentro la riga), gli stili.
  // ed (solo nell'editor visuale): ogni pezzo dice da quale riga del testo viene (data-rg), quello che non fa parte delle
  // parole e' segnato (data-x), e la riga ed.att, quella che si sta scrivendo, esce vuota: i suoi pezzi tornano in ed.riga.
  function renderBodyHtml(body, showChords, tf, ed) {
    var corsivo = coroCorsivo(), X = ed ? ' data-x="1"' : '';
    function rg(o) { return ed && o && o.rg ? ' data-rg="' + o.rg + '"' + (o.rg === ed.att ? ' data-att="1"' : '') : ''; }
    function qui(o) { return !!(ed && o && o.rg && o.rg === ed.att); }
    function volte(o) { return ed && o.rg ? ' data-rip="' + o.rg + '"' + (o.rgz ? ' data-rgz="' + o.rgz + '"' : '') + ' title="Tocca per cambiare le volte o togliere la ripetizione"' : ''; }
    function blocchi(lista) { return lista.map(blocco).join(''); }
    // un rigo musicale: qui c'\u00e8 solo il suo posto, il disegno lo mette righiMetti (serve Verovio, che si carica a parte)
    function rigoHtml(testo, o) { return '<div class="rigo"' + rg(o) + X + ' data-rigo="' + esc(testo) + '"><div class="rigov"></div></div>'; }
    function blocco(b) {
      if (b.type === 'rigo') return rigoHtml(b.text, b);
      if (b.type === 'comment') {
        // {chorus} e {ripeti coro} richiamano il ritornello
        if (qui(b)) ed.riga = { nota: true };
        return '<div class="cmt' + (b.rich ? ' rit' : '') + '"' + rg(b) + '>' + (qui(b) ? '' : esc(b.text)) + '</div>';
      }
      if (b.type === 'rip') return '<div class="ripb"><div class="ripc">' + blocchi(b.blocks) + '</div><div class="ripn"' + volte(b) + '>\u00d7' + b.n + '</div></div>';
      // senza accordi, un'intro o un intermezzo di soli accordi non lascia la scritta con sotto il vuoto
      if (!showChords && b.sez && !conParole(b.lines)) return '';
      var h = '<div class="blk ' + b.type + (b.sez ? ' sz-' + b.sez : '') + '"' + (ed && b.rg ? ' data-brg="' + b.rg + '"' : '') + '>' + (b.label ? '<div class="lbl">' + esc(b.label) + '</div>' : '');
      // prima = la prima riga scritta della strofa: l\u00ec sta il suo numero
      // il coro in corsivo: il blocco del coro, quello attaccato a una riga "Rit.", le righe dopo "Coro:" in una strofa
      var st = { prima: true, num: b.num, sez: b.sez, blk: b, segue: seguiCoro(b.type === 'chorus' || (b.dopo !== undefined && RE_NOTA_CORO.test(String(b.dopo).trim()))) };
      return h + righe(b.lines, st) + '</div>';
    }
    function conParole(lines) {
      return lines.some(function (segs) {
        if (!segs) return false;
        if (!Array.isArray(segs)) return segs.rip ? conParole(segs.lines) : true;
        return segs.some(function (x) { return x.t && x.t.trim(); });
      });
    }
    function righe(lines, st) {
      return lines.map(function (segs) {
        if (!segs) return '<div class="ln sp"></div>';
        if (!Array.isArray(segs)) {
          if (segs.rip) return '<div class="ripl"><div class="ripc">' + righe(segs.lines, st) + '</div><div class="ripn"' + volte(segs) + '>\u00d7' + segs.rip + '</div></div>';
          if (segs.rigo !== undefined) return rigoHtml(segs.rigo, segs);
          if (qui(segs)) ed.riga = { nota: true };
          return '<div class="cmt in"' + rg(segs) + '>' + (qui(segs) ? '' : esc(segs.cmt)) + '</div>';
        }
        var hasC = showChords && segs.some(function (x) { return x.c; });
        var conNum = st.prima, primoTesto = -1, testo = segs.map(function (x) { return x.t; }).join('');
        var stile = segs.some(function (x) { return x.r; }), num = '';
        if (segs.some(function (x) { return x.t && x.t.trim(); })) {
          // il numero dato con {strofa: 2} va davanti alla prima riga scritta, se non c'\u00e8 gi\u00e0
          if (st.prima && st.num !== undefined && !new RegExp('^\\s*' + st.num + '\\s*[.)]').test(testo)) num = st.num + '. ';
          st.prima = false;
        }
        var numH = num ? (numGrassetto() ? '<b class="ns"' + X + '>' + esc(num) + '</b>' : (ed ? '<span' + X + '>' + esc(num) + '</span>' : esc(num))) : '';
        var co = st.segue(testo) && corsivo ? ' co' : '';
        if (qui(segs)) {
          ed.riga = { segs: segs, blk: st.blk };
          return '<div class="ln' + co + '"' + rg(segs) + (num ? ' data-num="' + esc(num) + '"' : '') + '></div>';
        }
        if (!hasC) {
          if (!stile && !num) return '<div class="ln' + co + '"' + rg(segs) + '>' + rigaSegnata(testo, conNum) + '</div>';
          return '<div class="ln' + co + '"' + rg(segs) + '>' + numH + segs.map(function (x) { return x.r ? trattiHtml(x.r, ed) : esc(x.t); }).join('') + '</div>';
        }
        segs.some(function (x, i) { if (x.t && x.t.trim()) { primoTesto = i; return true; } return false; });
        var fatto = 0;
        return '<div class="ln wc' + co + (st.sez && primoTesto < 0 ? ' sa' : '') + '"' + rg(segs) + '>' + segs.map(function (x, i) {
          var t = x.t, da = fatto;
          fatto += t.length;
          if (!t) t = ' ';
          var nx = segs[i + 1];
          var cn = x.c ? tf(x.c) : '';
          // accordo dentro una parola e pi\u00f9 largo della sillaba: trattino di unione
          var mid = nx && /[A-Za-zÀ-ÿ]$/.test(t) && /^[A-Za-zÀ-ÿ]/.test(nx.t) && cn.length * 0.95 + 0.6 > t.length;
          var th = x.r ? trattiHtml(x.r, ed) : (i === primoTesto && !num ? rigaSegnata(t, conNum) : esc(t));
          return '<span class="sg' + (mid ? ' mid' : '') + '"><span class="c"' + (ed ? X + ' data-p="' + da + '"' : '') + '>' + esc(cn) + '</span><span class="t"' + (ed && !x.t ? X : '') + '>' + (i === primoTesto ? numH : '') + th + '</span></span>';
        }).join('') + '</div>';
      }).join('');
    }
    return blocchi(C.parse(body).blocchi);
  }

  // ---------- RIGHI MUSICALI DENTRO UN CANTO ----------
  // {rigo: ...} nel testo del canto (vedi rigo.js): renderBodyHtml lascia il posto, qui ci va il disegno fatto da
  // Verovio (in spartiti.js). La prima volta Verovio va caricato: intanto c'\u00e8 una riga che lo dice, e quando \u00e8
  // pronto "poi" ridisegna. Il rigo \u00e8 largo "em" volte il carattere: cresce e cala con il testo del canto.
  var righiPoi = [];
  function righiMetti(dove, opz, poi) {
    var el = $$('.rigo', dove), S = window.Spartiti;
    if (!el.length) return 0;
    function scritta(e, t) { e.firstChild.style.width = ''; e.firstChild.innerHTML = '<div class="rigoatt">' + t + '</div>'; e.__rigo = null; }
    if (!S || !S.rigoSvg || !window.Rigo) { el.forEach(function (e) { scritta(e, '\u266a rigo musicale'); }); return el.length; }
    if (!S.rigoCaricato()) {
      el.forEach(function (e) { scritta(e, '\u266a preparo il rigo musicale\u2026'); });
      if (poi && righiPoi.indexOf(poi) < 0) righiPoi.push(poi);
      if (righiPoi.length <= 1 || !righiMetti.attesa) {
        righiMetti.attesa = true;
        S.rigoPronto().then(function () { var l = righiPoi; righiPoi = []; righiMetti.attesa = false; l.forEach(function (f) { try { f(); } catch (e) { } }); },
          function () { righiPoi = []; righiMetti.attesa = false; $$('.rigo .rigoatt').forEach(function (x) { x.textContent = '\u266a rigo musicale (qui non si riesce a disegnarlo)'; }); });
      }
      return el.length;
    }
    var em = Math.round(Math.max(8, Math.min(60, opz.em || 24)));
    el.forEach(function (e) {
      var testo = e.getAttribute('data-rigo') || '', chiave = [em, opz.semitoni || 0, opz.notazione, testo].join('\n');
      if (e.__rigo === chiave) return;
      var svg = S.rigoSvg(testo, { em: em, semitoni: opz.semitoni || 0, notazione: opz.notazione });
      if (!svg) { scritta(e, '\u266a rigo musicale che non si riesce a disegnare'); return; }
      // il disegno e' fatto a 20 punti per carattere: un rigo corto (una riga sola, non piena) e' largo quanto le sue note
      var vb = /viewBox="0 0 ([\d.]+) /.exec(svg), larga = vb ? Math.min(em, Math.round(parseFloat(vb[1]) / 2) / 10) : em;
      e.firstChild.style.width = larga + 'em';
      e.firstChild.innerHTML = svg;
      e.classList.remove('suona');
      e.__rigo = chiave;
    });
    return el.length;
  }
  // quanti caratteri \u00e8 largo un riquadro: la larghezza per i righi dove il testo va a capo da solo
  function righiEm(el) {
    var f = parseFloat(getComputedStyle(el).fontSize) || 16;
    return Math.round(Math.max(10, Math.min(44, el.clientWidth / f - 0.5)));
  }
  // l'ascolto di un rigo disegnato: le note si accendono mentre suonano; un secondo tocco ferma
  var ICO_VIA = '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>', ICO_STOP = '<svg viewBox="0 0 24 24"><path d="M6 6h12v12H6z"/></svg>';
  function rigoZitto(finito) {
    if (!finito && window.Spartiti && window.Spartiti.rigoFerma) window.Spartiti.rigoFerma();
    $$('.rigo.suona').forEach(function (b) {
      b.classList.remove('suona');
      $$('.suona', b).forEach(function (e) { e.classList.remove('suona'); });
    });
    var k = $('#rga'); if (k) { k.innerHTML = ICO_VIA; k.classList.remove('on'); }
  }
  // il pulsante nella barra del canto si vede solo se il canto ha dei righi (e non mentre si spostano gli accordi)
  function rigoTastoVedi(si) {
    var k = $('#rga'); if (k) k.classList.toggle('hidden', !si || !window.Suona || !window.Spartiti || !window.Spartiti.rigoSuona || !window.Rigo);
  }
  // come si chiama un rigo nel menu: la scritta della parte in cui sta (Intro, Intermezzo...), altrimenti il suo numero
  function rigoNome(r, i) {
    var p = r.previousElementSibling, l = p && p.classList.contains('blk') && !p.querySelector('.ln') ? p.querySelector('.lbl') : null;
    var n = window.Rigo.conta(window.Rigo.leggi(r.getAttribute('data-rigo') || '')).misure;
    return (l && l.textContent.trim() ? l.textContent.trim() : 'Rigo ' + (i + 1)) + ' (' + n + (n === 1 ? ' misura)' : ' misure)');
  }
  function rigoTasto() {
    var s = cur && cur.song, righi = $$('#sheet .rigo'); if (!s || !righi.length) return;
    if ($('#sheet .rigo.suona')) { rigoZitto(); return; }
    var bpm = C.parse(s.body).meta.bpm, sem = songShift(s.id);
    if (righi.length === 1) { rigoAscolta(righi[0], sem, bpm); return; }
    menu(righi.map(function (r, i) { return { label: '\u25b6  ' + rigoNome(r, i), fn: function () { rigoAscolta(r, sem, bpm); } }; }));
  }
  function rigoAscolta(blocco, semitoni, bpm) {
    var S = window.Spartiti; if (!blocco || !S || !S.rigoSuona) return;
    var suonava = blocco.classList.contains('suona');
    rigoZitto();
    if (suonava) return;
    function nota(id) { return blocco.querySelector('[data-id="' + id + '"]'); }
    var ok = S.rigoSuona(blocco.getAttribute('data-rigo') || '', { semitoni: semitoni || 0, bpm: bpm || 0,
      suNote: function (on, off) {
        off.forEach(function (id) { var e = nota(id); if (e) e.classList.remove('suona'); });
        on.forEach(function (id) { var e = nota(id); if (e) e.classList.add('suona'); });
      },
      suFine: function () { rigoZitto(true); } });
    if (!ok) { toast('Qui non riesco a far sentire il rigo'); return; }
    blocco.classList.add('suona');
    var k = $('#rga'); if (k) { k.innerHTML = ICO_STOP; k.classList.add('on'); }
    if (blocco.scrollIntoView && layoutInfo.scroll) blocco.scrollIntoView({ block: 'nearest' });
  }
  // ---- stampa di un canto di testo: titolo, parole con gli accordi nel tono che si vede, righi musicali
  function stampaCanto(s) {
    var st = db.settings, shift = totalShift(s.id), pf = C.preferFlatFor(s, shift);
    var tf = function (ch) { return C.transformChord(ch, { shift: shift, notation: st.notation, preferFlat: pf }); };
    var vecchio = document.getElementById('spPrint'); if (vecchio) vecchio.remove();
    var d = document.createElement('div'); d.id = 'spPrint'; d.className = 'pcanto';
    var meta = [s.key ? 'Tono: ' + tf(s.key) : '', s.author].filter(Boolean).join(' \u00b7 ');
    d.innerHTML = '<table><thead><tr><td><div class="pm"></div></td></tr></thead><tfoot><tr><td><div class="pm"></div></td></tr></tfoot><tbody><tr><td>' +
      '<div class="pt"><span>' + esc((s.number ? s.number + '. ' : '') + s.title) + '</span><span class="pl">' + esc(s.book || '') + '</span></div>' +
      (meta ? '<div class="pmeta">' + esc(meta) + '</div>' : '') + chitStampaHtml(s, shift, tf) +
      '<div class="sheet wrap' + (st.showChords ? '' : ' nochords') + '">' + datiCantoHtml(s.body) + renderBodyHtml(s.body, st.showChords, tf) + '</div></td></tr></tbody></table>';
    document.body.appendChild(d);
    document.body.classList.add('stampa');
    function via() {
      righiMetti(d, { em: 40, semitoni: shift, notazione: st.notation });
      setTimeout(function () {
        if (window.Android && window.Android.printPage) window.Android.printPage(((s.number ? s.number + ' ' : '') + s.title).replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'canto');
        else window.print();
      }, 150);
    }
    if ($('.rigo', d) && window.Spartiti && window.Spartiti.rigoPronto && !window.Spartiti.rigoCaricato()) { toast('Preparo i righi musicali\u2026'); window.Spartiti.rigoPronto().then(via, via); }
    else via();
  }
  window.addEventListener('afterprint', function () { var d = document.getElementById('spPrint'); if (d && d.classList.contains('pcanto') && !(window.Android && window.Android.printPage)) { d.remove(); document.body.classList.remove('stampa'); } });

  // adattamento alla schermata
  var layoutInfo = { font: 20, scroll: false };
  function layoutSong() {
    var stage = $('#stage'), sh = $('#sheet');
    if (!stage || !sh) return;
    var st = db.settings;
    var cs = getComputedStyle(stage);
    var W = stage.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    var H = stage.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    function setScroll(font) {
      stage.classList.add('scroll'); sh.classList.add('wrap');
      sh.style.columnCount = ''; sh.style.height = ''; sh.style.fontSize = font + 'px';
      layoutInfo = { font: font, scroll: true };
      if (!state.chordEdit && $('.rigo', sh)) righiMetti(sh, { em: Math.round(Math.max(10, Math.min(44, W / font - 0.5))), semitoni: totalShift(cur.song.id), notazione: st.notation }, layoutSong);
    }
    if (state.chordEdit) { setScroll(Math.max(st.manualFont, 20)); sh.classList.remove('wrap'); stage.style.paddingBottom = '130px'; return; }
    stage.style.paddingBottom = '';
    if (!st.fit) { setScroll(st.manualFont); return; }
    stage.classList.remove('scroll'); sh.classList.remove('wrap');
    stage.scrollTop = 0;
    // misure di base a 100px, una colonna, senza limiti
    sh.style.columnCount = '1'; sh.style.height = 'auto'; sh.style.width = '100000px'; sh.style.fontSize = '100px';
    var maxW = 0;
    $$('.ln', sh).forEach(function (l) {
      var r = document.createRange(); r.selectNodeContents(l);
      var w = r.getBoundingClientRect().width;
      for (var e = l.parentElement; e && e !== sh; e = e.parentElement) if (e.classList.contains('ripc')) w += 260;
      if (w > maxW) maxW = w;
    });
    // i righi musicali: larghi come la riga pi\u00f9 lunga del canto (ma non meno di 16 caratteri, n\u00e9 pi\u00f9 di 34)
    if ($('.rigo', sh)) {
      var rigoEm = Math.round(Math.max(16, Math.min(34, maxW / 100)));
      righiMetti(sh, { em: rigoEm, semitoni: totalShift(cur.song.id), notazione: st.notation }, layoutSong);
      $$('.rigo .rigov', sh).forEach(function (e) { if (e.style.width) maxW = Math.max(maxW, parseFloat(e.style.width) * 100); });
    }
    var H100 = sh.scrollHeight;
    sh.style.width = '';
    maxW = maxW * 1.02 + 2;
    var gapEm = 2.2;
    var maxCols = st.columns === 'auto' ? (W >= 1000 ? 3 : W >= 560 ? 2 : 1) : +st.columns;
    var minCols = st.columns === 'auto' ? 1 : +st.columns;
    var MAXF = Math.max(28, Math.min(48, W / 12));
    var best = null;
    for (var n = minCols; n <= maxCols; n++) {
      // larghezza colonna = (W - gap*(n-1))/n, con gap = gapEm*f
      var fW = W / (n * maxW / 100 + gapEm * (n - 1));
      var fH = 100 * (H * n) / H100 * (n > 1 ? 0.93 : 1);
      var f = Math.min(fW, fH, MAXF);
      f = fitDown(sh, n, H, W, f);
      if (!best || f > best.f * (n > best.n ? 1.08 : 1)) best = { n: n, f: f };
    }
    if (best.f < st.minFont) {
      var f1 = Math.max(st.minFont, Math.min(W / (maxW / 100), 21));
      setScroll(Math.floor(f1));
      return;
    }
    sh.style.columnCount = String(best.n); sh.style.height = H + 'px'; sh.style.fontSize = best.f.toFixed(2) + 'px';
    layoutInfo = { font: best.f, scroll: false };
  }
  function fitDown(sh, n, H, W, f) {
    sh.style.columnCount = String(n); sh.style.height = H + 'px';
    for (var i = 0; i < 40 && f > 5; i++) {
      sh.style.fontSize = f.toFixed(2) + 'px';
      if (sh.scrollWidth <= sh.clientWidth + 1 && sh.scrollHeight <= H + 1 && linesFit(sh, n, W, f)) return f;
      f *= 0.96;
    }
    return f;
  }
  function linesFit(sh, n, W, f) {
    if (n === 1) return true;
    var colW = (W - 2.2 * f * (n - 1)) / n;
    var ok = true;
    $$('.ln', sh).some(function (l) { if (l.scrollWidth > colW + 1) { ok = false; return true; } return false; });
    return ok;
  }
  var resizeT;
  window.addEventListener('resize', function () { clearTimeout(resizeT); resizeT = setTimeout(function () { chitMisura(); if ($('#sheet')) layoutSong(); }, 120); });

  // gesti: tocco = schermo intero, scorrimento orizzontale = canto successivo, due dita = zoom
  // ---------- MODIFICA ACCORDI NELLA VISTA ----------
  // ogni lettera è toccabile: tocca un accordo per sceglierlo, poi tocca la lettera dove spostarlo
  function cpParse(line) {
    var text = '', chords = [], re = /\[([^\]]*)\]/g, m, last = 0;
    while ((m = re.exec(line))) { text += line.slice(last, m.index); chords.push({ pos: text.length, c: m[1] }); last = re.lastIndex; }
    text += line.slice(last);
    return { text: text, chords: chords };
  }
  function cpBuild(p) {
    var cs = p.chords.slice().sort(function (a, b) { return a.pos - b.pos; });
    var out = '', last = 0;
    cs.forEach(function (c) { var pos = Math.min(c.pos, p.text.length); out += p.text.slice(last, pos) + '[' + c.c + ']'; last = pos; });
    return out + p.text.slice(last);
  }
  function ceLines() { return cur.song.body.replace(/\r/g, '').split('\n'); }
  function ceSave(lines) {
    cur.song.body = lines.join('\n').replace(/[ \t]+$/gm, '');
    cur.song.edited = true; cur.song.updated = Date.now();
    save();
  }
  function drawChordEdit() {
    var lines = ceLines(), sel = state.ceSel;
    var html = '<div class="head"><div class="st">' + esc(cur.song.title) + '</div><div class="meta">Modifica accordi \u2013 accordi come scritti, senza trasposizione</div></div>';
    lines.forEach(function (line, li) {
      var t = line.trim();
      // una riga fatta di un solo codice ({soc: Coro}, {fine coro}, {strofa: 2}) resta una riga a parte, senza accordi;
      // una riga di testo che comincia e finisce con un codice ({grassetto}Gloria{fine_grassetto}) e' una riga del canto
      var d = C.rigaCodice(t);
      if (d && d.def && d.def.k === 'rigo') { html += '<div class="cmt" style="opacity:.7">\u266a rigo musicale</div>'; return; }
      if (d) { html += '<div class="cmt" style="opacity:.7">' + esc(d.val || t.replace(/^\{\s*|\s*\}$/g, '')) + '</div>'; return; }
      if (!t) { html += '<div class="ln sp"></div>'; return; }
      var p = cpParse(line);
      var at = {}; p.chords.forEach(function (c, k) { (at[c.pos] = at[c.pos] || []).push(k); });
      var chars = p.text.split('');
      var h = '<div class="ln wc ce">';
      for (var i = 0; i <= chars.length; i++) {
        var cs = (at[i] || []).map(function (k) {
          var on = sel && sel.l === li && sel.k === k;
          return '<b class="ch' + (on ? ' on' : '') + '" data-l="' + li + '" data-k="' + k + '">' + esc(p.chords[k].c) + '</b>';
        }).join(' ');
        var ch = i < chars.length ? chars[i] : '\u2003';
        h += '<span class="sg" data-l="' + li + '" data-p="' + i + '"><span class="c">' + cs + '</span><span class="t">' + esc(ch) + '</span></span>';
      }
      html += h + '</div>';
    });
    var sh = $('#sheet');
    sh.innerHTML = html;
    sh.classList.remove('nochords');
    layoutSong();
    var bar = $('#cebar');
    if (!bar) {
      bar = document.createElement('div'); bar.id = 'cebar'; bar.className = 'cebar';
      $('#sv').appendChild(bar);
    }
    bar.innerHTML = '<div class="cehint">' + (sel ? 'Tocca la lettera dove spostare <b>' + esc(cpParse(lines[sel.l]).chords[sel.k].c) + '</b>, oppure usa le frecce' : 'Tocca un accordo per spostarlo. Tocca una lettera per aggiungerne uno nuovo.') + '</div>' +
      '<div class="cebtns">' +
      (sel ? '<button class="round" data-ce="left">\u25c0</button><button class="round" data-ce="right">\u25b6</button><button class="round" data-ce="ren" title="Rinomina">\u270e</button><button class="round" data-ce="del" title="Elimina" style="color:var(--danger)">\u2715</button>' : '') +
      '<button class="btn pri" data-ce="done" style="margin-left:auto">Fine</button></div>';
    $$('[data-ce]', bar).forEach(function (b) { b.onclick = function (e) { e.stopPropagation(); ceAction(b.dataset.ce); }; });
  }
  function ceAction(a) {
    var lines = ceLines(), sel = state.ceSel;
    if (a === 'done') { exitChordEdit(); return; }
    if (!sel) return;
    var p = cpParse(lines[sel.l]), c = p.chords[sel.k];
    if (a === 'left' || a === 'right') {
      c.pos = Math.max(0, Math.min(p.text.length, c.pos + (a === 'left' ? -1 : 1)));
      lines[sel.l] = cpBuild(p); ceSave(lines);
      state.ceSel = { l: sel.l, k: cpParse(lines[sel.l]).chords.map(function (x) { return x.pos + '|' + x.c; }).indexOf(c.pos + '|' + c.c) };
      drawChordEdit(); return;
    }
    if (a === 'del') { p.chords.splice(sel.k, 1); lines[sel.l] = cpBuild(p); ceSave(lines); state.ceSel = null; drawChordEdit(); return; }
    if (a === 'ren') {
      promptBox('Accordo', c.c, 'OK', function (v) { c.c = v.replace(/[\[\]]/g, ''); lines[sel.l] = cpBuild(p); ceSave(lines); drawChordEdit(); });
    }
  }
  function ceTap(target) {
    var chEl = target.closest('.ch');
    var lines = ceLines(), sel = state.ceSel;
    if (chEl) {
      var l = +chEl.dataset.l, k = +chEl.dataset.k;
      state.ceSel = sel && sel.l === l && sel.k === k ? null : { l: l, k: k };
      drawChordEdit(); return;
    }
    var sg = target.closest('.sg[data-p]');
    if (!sg) { if (sel) { state.ceSel = null; drawChordEdit(); } return; }
    var tl = +sg.dataset.l, tp = +sg.dataset.p;
    if (sel) {
      var src = cpParse(lines[sel.l]), c = src.chords.splice(sel.k, 1)[0];
      lines[sel.l] = cpBuild(src);
      var dst = cpParse(lines[tl]);
      c.pos = tp; dst.chords.push(c);
      lines[tl] = cpBuild(dst); ceSave(lines);
      var after = cpParse(lines[tl]).chords;
      var idx = -1; after.forEach(function (x, i) { if (x.pos === tp && x.c === c.c) idx = i; });
      state.ceSel = { l: tl, k: idx };
      drawChordEdit(); return;
    }
    promptBox('Nuovo accordo in questo punto', '', 'Aggiungi', function (v) {
      var d2 = cpParse(lines[tl]); d2.chords.push({ pos: tp, c: v.replace(/[\[\]]/g, '') });
      lines[tl] = cpBuild(d2); ceSave(lines); drawChordEdit();
    });
  }
  function enterChordEdit() {
    state.chordEdit = true; state.ceSel = null;
    rigoZitto(); rigoTastoVedi(false);      // qui i righi non si vedono: niente ascolto
    if (state.immersive) { state.immersive = false; $('#sv').classList.remove('immersive'); if (A) A.setFullscreen(false); }
    $('#sheet').onclick = function (e) { if (state.chordEdit) { e.stopPropagation(); ceTap(e.target); } };
    chitVia();
    drawChordEdit();
  }
  function exitChordEdit() {
    state.chordEdit = false; state.ceSel = null;
    var bar = $('#cebar'); if (bar) bar.remove();
    toast('Accordi salvati');
    drawSong();
  }

  function attachGestures(stage) {
    var sx, sy, st0, moved, pinch = null, toccato = 0;
    stage.addEventListener('touchstart', function (e) {
      if (e.touches.length === 2) {
        pinch = { d: dist(e.touches), f: layoutInfo.font };
        return;
      }
      sx = e.touches[0].clientX; sy = e.touches[0].clientY; st0 = Date.now(); moved = false;
    }, { passive: true });
    stage.addEventListener('touchmove', function (e) {
      if (pinch && e.touches.length === 2) {
        var f = Math.max(8, Math.min(80, pinch.f * dist(e.touches) / pinch.d));
        var sh = $('#sheet');
        if (!stage.classList.contains('scroll')) { stage.classList.add('scroll'); sh.classList.add('wrap'); sh.style.columnCount = ''; sh.style.height = ''; }
        sh.style.fontSize = f + 'px'; pinch.cur = f;
        e.preventDefault();
        return;
      }
      if (Math.abs(e.touches[0].clientX - sx) > 10 || Math.abs(e.touches[0].clientY - sy) > 10) moved = true;
    }, { passive: false });
    stage.addEventListener('touchend', function (e) {
      if (pinch) {
        if (e.touches.length === 0) {
          if (pinch.cur) { db.settings.fit = false; db.settings.manualFont = Math.round(pinch.cur); save(); layoutInfo.font = pinch.cur; layoutSong(); toast('Dimensione manuale \u2013 per adattare di nuovo: pulsante Aa'); }
          pinch = null;
        }
        return;
      }
      if (state.chordEdit) return;
      var t = e.changedTouches[0];
      var dx = t.clientX - sx, dy = t.clientY - sy, dt = Date.now() - st0;
      if (Math.abs(dx) > 70 && Math.abs(dx) > 2 * Math.abs(dy) && dt < 700) { step(dx < 0 ? 1 : -1); return; }
      toccato = Date.now();
      if (!moved && dt < 400) {
        // il clic che il browser fa seguire al tocco qui non serve: senza, uscendo dallo schermo intero non finisce
        // sul pulsante della barra che ricompare sotto il dito
        if (e.cancelable) e.preventDefault();
        if (!chitTocco(e.target, t.clientX, t.clientY)) toggleImmersive();
      }
    });
    // con il mouse (anche su un PC che ha pure lo schermo a tocco): un clic su un accordo lo fa suonare
    accLungo(stage, function (t, x, y) { return state.chordEdit || !window.Accordi || !db.settings.showChords || !t.closest ? null : chitVicino(t, x, y, $('#sv')); },
      function (c) { accScheda(accLista(), c.textContent); });
    stage.addEventListener('click', function (e) {
      if (state.chordEdit || modalOpen() || Date.now() - toccato < 700) return;
      if (chitTocco(e.target, e.clientX, e.clientY)) return;
      if (!('ontouchstart' in window)) toggleImmersive();
    });
  }
  function dist(t) { var dx = t[0].clientX - t[1].clientX, dy = t[0].clientY - t[1].clientY; return Math.sqrt(dx * dx + dy * dy) || 1; }
  function toggleImmersive() {
    state.immersive = !state.immersive;
    $('#sv').classList.toggle('immersive', state.immersive);
    if (A) A.setFullscreen(state.immersive);
    layoutSong();
    setTimeout(layoutSong, 350);
  }
  function step(dir) {
    var ids = state.nav.ids, i = ids.indexOf(cur.song.id) + dir;
    if (i < 0 || i >= ids.length) { toast((dir > 0 ? 'Ultimo canto' : 'Primo canto') + (state.nav.label ? ' della ' + state.nav.label.toLowerCase() : (cur.song.book ? ' del libro' : ''))); return; }
    go('song/' + encodeURIComponent(ids[i]), true);
    var s = getSong(ids[i]);
    showNavTip((i + 1) + '/' + ids.length + (state.nav.label ? ' ' + state.nav.label : '') + ' \u00b7 ' + s.title);
  }
  function showNavTip(text) {
    setTimeout(function () {
      var stage = $('#stage'); if (!stage) return;
      var d = document.createElement('div'); d.className = 'navtip'; d.textContent = text; stage.appendChild(d);
      setTimeout(function () { d.remove(); }, 1600);
    }, 30);
  }

  function transposePanel() {
    var s = cur.song;
    function body() {
      var sh = songShift(s.id), it = instShift(), tot = totalShift(s.id);
      return '<h3>Tonalit\u00e0</h3><div class="row" style="justify-content:center;gap:18px;border:0">' +
        '<button class="round" data-d="-1">\u2212</button><div class="big" id="kl">' + esc(C.keyLabel(s, sh, db.settings.notation)) + '</div><button class="round" data-d="1">+</button></div>' +
        '<p style="text-align:center;color:var(--muted);margin:0 0 6px">' + (sh ? (sh > 0 ? '+' : '') + sh + ' semitoni' + (s.key ? ' (originale ' + esc(s.key) + ')' : '') : 'Tonalit\u00e0 originale') + '</p>' +
        '<div class="row"><div class="lab">Strumento<br><span style="font-size:12px;color:var(--muted)">vale per tutti i canti su questo dispositivo</span></div>' + seg('instrument', [['C', 'Do'], ['Bb', 'Sib'], ['Eb', 'Mib'], ['F', 'Fa']], db.settings.instrument) + '</div>' +
        (it ? '<p style="text-align:center;margin:4px 0">Il gruppo suona in <b>' + esc(C.keyLabel(s, sh, db.settings.notation)) + '</b>: lo strumento in ' + INSTR_LABEL[db.settings.instrument] + ' legge in <b>' + esc(C.keyLabel(s, tot, db.settings.notation)) + '</b></p>' : '') +
        '<div class="btns" style="justify-content:center"><button class="btn" data-r="1">Torna all\'originale</button><button class="btn pri" data-ok="1">Fatto</button></div>' +
        '<p style="font-size:13px;color:var(--muted);text-align:center">La tonalit\u00e0 scelta resta salvata per questo canto.</p>';
    }
    var p = modal(body());
    function wire() {
      $$('[data-d]', p).forEach(function (b) { b.onclick = function () { var v = ((songShift(s.id) + +b.dataset.d + 17) % 12) - 5; db.shift[s.id] = v; if (!v) delete db.shift[s.id]; save(); drawSong(); p.innerHTML = body(); wire(); }; });
      $('[data-r]', p).onclick = function () { delete db.shift[s.id]; save(); drawSong(); p.innerHTML = body(); wire(); };
      $$('.seg button', p).forEach(function (b) { b.onclick = function () { db.settings.instrument = b.dataset.v; save(); drawSong(); p.innerHTML = body(); wire(); }; });
      $('[data-ok]', p).onclick = function () { closeModal(); };
    }
    wire();
  }
  function seg(name, opts, val) {
    return '<div class="seg" data-k="' + name + '">' + opts.map(function (o) { return '<button data-v="' + o[0] + '"' + (String(val) === String(o[0]) ? ' class="on"' : '') + '>' + o[1] + '</button>'; }).join('') + '</div>';
  }
  function sw(name, on) { return '<button class="switch' + (on ? ' on' : '') + '" data-sw="' + name + '"></button>'; }
  // un interruttore è acceso? (quelli nati dopo valgono accesi anche se nei dati salvati non ci sono ancora)
  function acceso(k) { return k === 'numGrassetto' ? numGrassetto() : k === 'coroCorsivo' ? coroCorsivo() : k === 'triangoli' ? triangoli() : k === 'accTocco' ? accSuona() : !!db.settings[k]; }
  function cambiaSw(k) { var v = !acceso(k); if (k === 'accTocco') accSuonaMetti(v); else db.settings[k] = v; }
  function viewPanel() {
    var p;
    function body() {
      var st = db.settings;
      return '<h3>Visualizzazione</h3>' +
        '<div class="row"><div class="lab">Mostra accordi</div>' + sw('showChords', st.showChords) + '</div>' +
        '<div class="row"><div class="lab">Accordi per chitarra<br><span style="font-size:12px;color:var(--muted)">sotto il canto i diagrammi con le dita</span></div>' + sw('chitarra', st.chitarra) + '</div>' +
        accRighe() +
        '<div class="row"><div class="lab">Adatta tutto allo schermo</div>' + sw('fit', st.fit) + '</div>' +
        '<div class="row"><div class="lab">Grandezza testo' + (st.fit && !layoutInfo.scroll ? '<br><span style="font-size:12px;color:var(--muted)">premendo \u2212/+ si passa a dimensione manuale</span>' : '') + '</div><button class="round" data-z="-1">A\u2212</button><button class="round" data-z="1">A+</button></div>' +
        (st.fit ? '<div class="row"><div class="lab">Colonne</div>' + seg('columns', [['auto', 'Auto'], ['1', '1'], ['2', '2'], ['3', '3']], st.columns) + '</div>' : '') +
        (layoutInfo.scroll ? '<div class="row"><div class="lab">Scorrimento automatico</div><button class="round" data-sp="-1">\u2212</button><button class="round" id="play">' + (autoScroll ? '\u275a\u275a' : '\u25b6') + '</button><button class="round" data-sp="1">+</button></div>' : '') +
        '<div class="row"><div class="lab">Notazione accordi</div>' + seg('notation', [['orig', 'Come scritto'], ['it', 'Do Re Mi'], ['en', 'C D E']], st.notation) + '</div>' +
        '<div class="row"><div class="lab">Titolo in alto (ora ' + titoloOra() + '%)</div><button class="round" data-tt="-1">A\u2212</button><button class="round" data-tt="1">A+</button></div>' +
        '<div class="row"><div class="lab">Numero della strofa in grassetto</div>' + sw('numGrassetto', numGrassetto()) + '</div>' +
        '<div class="row"><div class="lab">Coro in corsivo</div>' + sw('coroCorsivo', coroCorsivo()) + '</div>' +
        '<div class="row"><div class="lab">Tema scuro</div>' + sw('dark', st.dark) + '</div>';
    }
    function wire() {
      $$('[data-sw]', p).forEach(function (b) { b.onclick = function () {
        var k = b.dataset.sw; cambiaSw(k);
        if (k === 'chitarra' && db.settings.chitarra) db.settings.showChords = true;      // i diagrammi stanno con gli accordi
        save(); if (k === 'dark') applyTheme(); drawSong(); refresh();
        if (k === 'chitarra' && db.settings.chitarra) toast(chit.voci.length && chit.el && chit.el.isConnected ? (accSuona() ? 'Tocca un accordo per sentirlo; tienilo premuto per le altre posizioni' : 'Tieni premuto un diagramma per le altre posizioni') : 'In questo canto non ci sono accordi');
      }; });
      accCollega(p);
      $$('.seg', p).forEach(function (sg) { $$('button', sg).forEach(function (b) { b.onclick = function () { db.settings[sg.dataset.k] = b.dataset.v; save(); drawSong(); refresh(); }; }); });
      $$('[data-tt]', p).forEach(function (b) { b.onclick = function () { titoloPasso(+b.dataset.tt); layoutSong(); refresh(); }; });
      $$('[data-z]', p).forEach(function (b) { b.onclick = function () { var f = Math.round(layoutInfo.font) + 2 * +b.dataset.z; db.settings.fit = false; db.settings.manualFont = Math.max(8, Math.min(80, f)); save(); layoutSong(); refresh(); }; });
      $$('[data-sp]', p).forEach(function (b) { b.onclick = function () { db.settings.scrollSpeed = Math.max(5, Math.min(150, db.settings.scrollSpeed + 5 * +b.dataset.sp)); save(); toast('Velocit\u00e0 ' + db.settings.scrollSpeed); }; });
      var pl = $('#play', p); if (pl) pl.onclick = function () { if (autoScroll) stopAutoScroll(); else { closeModal(); startAutoScroll(); } refresh(); };
    }
    function refresh() { if (!p || !p.isConnected) return; p.innerHTML = body(); wire(); }
    p = modal(body());
    wire();
  }
  var autoScroll = null;
  function startAutoScroll() {
    var stage = $('#stage'); if (!stage) return;
    var last = performance.now(), acc = 0;
    function f(now) {
      if (!autoScroll) return;
      acc += (now - last) / 1000 * db.settings.scrollSpeed; last = now;
      if (acc >= 1) { var px = Math.floor(acc); stage.scrollTop += px; acc -= px; }
      if (stage.scrollTop + stage.clientHeight >= stage.scrollHeight - 1) { stopAutoScroll(); return; }
      autoScroll = requestAnimationFrame(f);
    }
    autoScroll = requestAnimationFrame(f);
    toast('Scorrimento avviato \u2013 tocca Aa per fermarlo');
  }
  function stopAutoScroll() { if (autoScroll) cancelAnimationFrame(autoScroll); autoScroll = null; }

  // ---------- REGISTRAZIONI ----------
  // I file audio collegati a un canto (le prove del coro, un vocale ricevuto) e, per chi ha lo spartito, le registrazioni
  // da ascoltare a tempo con le note: tutto in registrazioni.js. Qui: la voce del menu del canto e, per quel file, che
  // cosa c'e' sullo schermo. Un canto di testo vede anche le registrazioni del suo spartito, e lo spartito le sue.
  function regCantoDi(s) { return { tipo: 'c', id: s.id, libro: s.book || '', numero: String(s.number || ''), titolo: s.title || '' }; }
  function regChiaviCanto(s) { var k = [{ tipo: 'c', id: s.id }]; if (s.spartito) k.push({ tipo: 's', id: s.spartito }); return k; }
  function regAperto() {
    if ($('#spv')) return window.Spartiti && window.Spartiti.regAperto ? window.Spartiti.regAperto() : null;
    if ($('#sv') && cur && cur.song) return { canto: regCantoDi(cur.song), chiavi: regChiaviCanto(cur.song), cambiato: function () { }, finestra: regFinestraCanto };
    return null;
  }
  // registrare dalla pagina (registra.js, dalla 1.24 / 0.29)
  function staRegistrando() { return !!(window.Registra && window.Registra.inCorso()); }
  // finita la registrazione lo schermo torna come lo vuole la pagina che c'e'
  function schermoDiPagina() { if (A) A.keepScreenOn(!!(($('#sv') && db.settings.keepScreenOn) || $('#spv'))); }
  function regFinestraCanto() {
    var s = cur.song, sv = spartitoVoce(s);
    window.Reg.finestra({ chiavi: regChiaviCanto(s), canto: regCantoDi(s), titolo: (s.number ? s.number + '. ' : '') + s.title,
      conSpartito: !!(sv && window.Spartiti && window.Spartiti.regAscoltaDopo),
      // a tempo si ascolta dallo spartito del canto: lo apre e fa partire quella registrazione
      ascolta: function (fonte) { if (!cur || cur.song !== s || !$('#sv')) return; window.Spartiti.regAscoltaDopo(fonte.chiave); spartitoApri(); } });
  }
  function regVoceCanto(s) {
    if (!window.Reg || !window.Reg.possibile()) return [];
    var n = window.Reg.quante(regChiaviCanto(s));
    return [{ label: 'Registrazioni' + (n ? ' (' + n + ')' : '') + '\u2026', fn: regFinestraCanto }];
  }
  function songMenu() {
    var s = cur.song;
    var inSet = db.setlist.indexOf(s.id) >= 0;
    // lo spartito del canto: si apre, si scollega, oppure si aggiunge
    var vociSp = [], sv = spartitoVoce(s);
    if (window.Spartiti && window.Spartiti.aggiungiA) {
      if (sv || (sv === undefined && s.spartito)) {
        vociSp.push({ label: '\u266a  Apri lo spartito di questo canto', fn: spartitoApri });
        vociSp.push({ label: 'Scollega lo spartito da questo canto\u2026', fn: spartitoScollega });
      } else vociSp.push({ label: '\u266a  Aggiungi lo spartito di questo canto (la melodia)\u2026', fn: function () { window.Spartiti.aggiungiA(s.id); } });
    }
    menu([
      { label: 'Sposta / aggiungi accordi (tocca e sposta)', fn: enterChordEdit },
      { label: 'Modifica canto (testo completo)', fn: function () { go('edit/' + encodeURIComponent(s.id)); } }
    ].concat((accLista() || { voci: [] }).voci.length ? [{ label: '\u266a  Accordi di questo canto (come si suonano)\u2026', fn: function () { accElenco(accLista()); } }] : [], s.book ? [{ label: s.rivisto ? 'Togli il segno \u201crivisto\u201d' : '\u2713  Segna come rivisto', fn: rivistoCambia }] : [], primaVoci(s), vociSp, [
      { label: inSet ? 'Togli dalla scaletta' : 'Aggiungi alla scaletta', fn: function () {
        if (inSet) db.setlist.splice(db.setlist.indexOf(s.id), 1); else db.setlist.push(s.id);
        save(); toast(inSet ? 'Tolto dalla scaletta' : 'Aggiunto alla scaletta (' + db.setlist.length + ')');
      } },
      { label: 'Colore del canto\u2026', fn: coloreCantoScegli },
      { label: 'Condividi testo con accordi', fn: function () { shareSong(s); } },
      { label: 'Stampa o salva in PDF\u2026', fn: function () { stampaCanto(s); } }
    ], regVoceCanto(s), [
      { label: 'Duplica (per farne una versione diversa)', fn: function () {
        var n = JSON.parse(JSON.stringify(s)); n.id = uid(); n.title += ' (copia)'; n.bundled = false; n.edited = true; delete n.spartito; delete n.rivisto; delete n.prima; n.rev = { n: 0, f: '' }; db.songs.push(n); save(); go('edit/' + encodeURIComponent(n.id), true);
      } }
    ]));
  }
  function shareSong(s) {
    var shift = totalShift(s.id);
    var pf = C.preferFlatFor(s, shift);
    var body = s.body.replace(/\[([^\]]*)\]/g, function (m, c) { return '[' + C.transformChord(c, { shift: shift, notation: db.settings.notation, preferFlat: pf }) + ']'; });
    var text = (s.number ? s.number + '. ' : '') + s.title + (s.book ? ' (' + s.book + ')' : '') + '\n\n' + C.toChordsOver(body);
    if (A) A.shareText(s.title, text);
    else if (navigator.share) navigator.share({ title: s.title, text: text });
    else { navigator.clipboard && navigator.clipboard.writeText(text); toast('Testo copiato'); }
  }

  // ---------- ACCORDI PER CHITARRA, E GLI ACCORDI AL TOCCO ----------
  // Sotto il canto, una striscia con i diagrammi degli accordi che ci sono nel canto, nella tonalita' che si vede: la
  // posizione delle dita sulla tastiera. Un tocco su un diagramma, o su un accordo scritto nel canto, lo fa suonare
  // come una pennata, subito (ci si puo' accompagnare a ritmo); tenendo premuto un diagramma si sceglie un'altra
  // posizione, che resta per quell'accordo in tutti i canti (db.chitPos). Le posizioni le trova chitarra.js, il suono
  // lo fa suona.js. La stessa striscia sta sotto gli spartiti visti come "Solo testo e accordi" (chitSpartito).
  var chit = { el: null, voci: [], perNome: {}, capo: 0 };
  function chitC() { return window.Chitarra; }
  function chitAccesa() { return !!(chitC() && db.settings.chitarra); }
  function chitCambia(si) { db.settings.chitarra = !!si; save(); }
  function chitScelte() { if (!db.chitPos || typeof db.chitPos !== 'object' || Array.isArray(db.chitPos)) db.chitPos = {}; return db.chitPos; }
  // le posizioni scelte che arrivano da una copia di sicurezza: solo chiavi e valori fatti come quelli dell'app
  function chitPosPulite(o) {
    var r = {};
    if (o && typeof o === 'object' && !Array.isArray(o)) Object.keys(o).slice(0, 2000).forEach(function (k) {
      if (/^\d{1,2}:[0-9.+]{1,40}(\/\d{1,2})?$/.test(k) && typeof o[k] === 'string' && /^[x0-9()]{6,24}$/.test(o[k])) r[k] = o[k];
    });
    return r;
  }
  function chitVia() { var el = $('#chit'); if (el) el.remove(); if (!chit.el || chit.el === el) { chit.el = null; chit.voci = []; chit.perNome = {}; } }
  // Gli accordi di un canto, uno per uno nell'ordine in cui si incontrano (anche quelli dei righi musicali):
  // nome = come si vede (tonalita' e nomi scelti), scritto = com'e' nel canto. piu = che cosa vuol dire "+" in quel canto.
  function chitVociCanto(s, shift, tf) {
    var G = chitC(), voci = [], visti = {}, scritti = [];
    var pf = C.preferFlatFor(s, shift), notR = db.settings.notation === 'en' ? 'en' : 'it';
    function metti(scritto, mostrato) {
      var a = G.nomi(scritto), b = G.nomi(mostrato), pari = a.length === b.length;
      (pari ? a : b).forEach(function (n, i) {
        if (pari) scritti.push(n);
        var nome = pari ? b[i] : n;
        if (visti[nome]) return;
        visti[nome] = 1;
        voci.push({ nome: nome, scritto: n, semitoni: pari ? shift : 0 });
      });
    }
    function rigo(testo) {
      if (!window.Rigo) return;
      try {
        window.Rigo.figure(window.Rigo.leggi(testo)).forEach(function (q) {
          var a = q.f && q.f.acc;
          if (a) metti(a, C.transformChord(a, { shift: shift, notation: notR, preferFlat: pf }));
        });
      } catch (e) { }
    }
    function riga(segs) {
      if (!segs) return;
      if (!Array.isArray(segs)) { if (segs.rip) segs.lines.forEach(riga); else if (segs.rigo !== undefined) rigo(segs.rigo); return; }
      segs.forEach(function (x) { if (x.c) metti(x.c, tf(x.c)); });
    }
    function blocco(b) { if (b.type === 'rigo') rigo(b.text); else if (b.type === 'rip') (b.blocks || []).forEach(blocco); else if (b.lines) b.lines.forEach(riga); }
    C.parse(s.body).blocchi.forEach(blocco);
    return { voci: voci, piu: G.segnoPiu(scritti) };
  }
  // per ogni accordo la sua posizione: la prima che trova chitarra.js, oppure quella scelta da chi suona
  function chitPosti(voci, piu) {
    var G = chitC(), scelte = chitScelte(), out = [];
    voci.forEach(function (v) {
      var r = null;
      try { r = G.posizioni(v.scritto, v.semitoni, 5, piu); } catch (e) { r = null; }
      if (!r || !r.lista.length) return;
      var k = 0, sc = scelte[r.chiave];
      if (sc) r.lista.forEach(function (p, i) { if (p.testo === sc) k = i; });
      out.push({ nome: v.nome, r: r, k: k, scritto: v.scritto, semitoni: v.semitoni });
    });
    return out;
  }
  function chitNomeHtml(nome) { var n = nome.length; return '<span class="chnm' + (n > 8 ? ' xl' : n > 5 ? ' lg' : '') + '">' + esc(nome) + '</span>'; }
  function chitPadHtml(v, i) {
    var incerta = v.r.semplice || v.r.senzaBasso || v.r.incerto;
    return '<button type="button" class="chpad' + (incerta ? ' appr' : '') + '" data-i="' + i + '" aria-label="Accordo ' + esc(v.nome) + '" title="Tocca per sentirlo; tieni premuto (o tasto destro) per le altre posizioni">' +
      chitNomeHtml(v.nome) + chitC().svg(v.r.lista[v.k]) + '</button>';
  }
  // riempie la striscia: un pulsante per accordo, con il nome e il diagramma
  function chitMetti(el, voci, opz) {
    var buone = chitPosti(voci, opz.piu), perNome = {};
    buone.forEach(function (v, i) { perNome[v.nome] = i; });
    chit.el = el; chit.voci = buone; chit.perNome = perNome; chit.capo = opz.capo || 0; chit.piu = opz.piu;
    el.innerHTML = (chit.capo && buone.length ? '<div class="chcapo" title="I tasti dei diagrammi si contano dal capotasto">capo<b>' + chit.capo + '</b></div>' : '') + buone.map(chitPadHtml).join('');
    el.classList.toggle('hidden', !buone.length);
    if (!el.__chit) { el.__chit = true; chitEventi(el); }
    chitMisura(el);
    if (buone.length) accPrepara();
    return buone.length;
  }
  // La grandezza dei pulsanti: tutti su una riga se ci stanno larghi almeno 52 punti, altrimenti su due o tre righe;
  // la striscia non prende piu' di un terzo abbondante dello schermo. --chh (l'altezza della striscia) serve agli
  // spartiti per tenere sopra i pulsanti delle pagine.
  function chitMisura(el) {
    el = el || chit.el;
    if (!el || !el.isConnected) return;
    var n = el.querySelectorAll('.chpad').length, sopra = el.parentElement, vista = !el.classList.contains('hidden');
    if (n && vista) {
      var cs = getComputedStyle(el), gap = 4;
      var W = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - (el.querySelector('.chcapo') ? 38 : 0);
      var alto = (sopra ? sopra.clientHeight : window.innerHeight) * 0.36, w = 44;
      for (var r = 1; r <= 4; r++) {
        var per = Math.ceil(n / r), x = Math.min(r === 1 ? 84 : 70, Math.floor((W - (per - 1) * gap) / per));
        if (x >= 52 || r === 4) { w = Math.max(44, x); break; }
      }
      while (w > 44 && Math.ceil(n / Math.max(1, Math.floor((W + gap) / (w + gap)))) * (w * 1.06 + 28) > alto) w -= 2;
      el.style.setProperty('--chw', w + 'px');
    }
    if (sopra) sopra.style.setProperty('--chh', (vista && n ? el.offsetHeight : 0) + 'px');
  }
  // I tocchi sui pulsanti: il suono parte appena il dito tocca (non quando si alza); tenendo premuto, o con il tasto
  // destro del mouse, si aprono le altre posizioni.
  function chitEventi(el) {
    var lungo = null, x0 = 0, y0 = 0;
    function pad(e) { var b = e.target && e.target.closest ? e.target.closest('.chpad') : null; return b && el.contains(b) ? b : null; }
    function lascia() { clearTimeout(lungo); lungo = null; }
    el.addEventListener('pointerdown', function (e) {
      var b = pad(e);
      if (!b || (e.pointerType === 'mouse' && e.button !== 0)) return;
      var i = +b.dataset.i;
      x0 = e.clientX; y0 = e.clientY;
      chitSuona(i);
      lascia();
      lungo = setTimeout(function () { lungo = null; senzaClic(); chitPosizioni(i); }, 650);
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (n) { el.addEventListener(n, lascia); });
    el.addEventListener('pointermove', function (e) { if (lungo && (Math.abs(e.clientX - x0) > 12 || Math.abs(e.clientY - y0) > 12)) lascia(); });
    el.addEventListener('contextmenu', function (e) {
      var b = pad(e);
      e.preventDefault();
      lascia();
      if (b && !$('#chPos')) chitPosizioni(+b.dataset.i);
    });
    // dalla tastiera (Invio o spazio su un pulsante): un "click" che non viene da un tocco
    el.addEventListener('click', function (e) { var b = pad(e); if (b && e.detail === 0) chitSuona(+b.dataset.i); });
  }
  // corde = sempre con la chitarra (quando si sceglie una posizione), qualunque sia lo strumento degli accordi
  function chitSuona(i, corde) {
    var v = chit.voci[i]; if (!v) return;
    var b = chit.el && chit.el.querySelector('.chpad[data-i="' + i + '"]');
    if (b) { b.classList.add('on'); clearTimeout(b.__t); b.__t = setTimeout(function () { b.classList.remove('on'); }, 230); }
    if (!accSuona() || !window.Suona) return;
    if (corde || accStrumento() === 'chitarra') window.Suona.pennata(chitC().midi(v.r.lista[v.k], chit.capo));
    else accDaiVoci(v.scritto, v.semitoni, chit.piu, chit.capo);
  }
  // L'accordo scritto nel testo che sta sotto il dito, o li' accanto. Conta la scritta, non la sua casella (che arriva
  // fino all'accordo dopo): un tocco nel vuoto tra due accordi non suona. Il dito non e' preciso e le scritte sono
  // piccole: vale la piu' vicina entro 14 punti di lato, 8 sopra e 10 sotto (dove cominciano le parole).
  function chitVicino(t, x, y, pagina) {
    var c = t.closest('.c, .harm');
    if (x === undefined || y === undefined) return c && c.textContent.trim() ? c : null;
    var d0 = 1e9, rg = document.createRange();
    c = null;
    $$('.ln .c, .rigo .harm', pagina).forEach(function (e) {
      if (!e.textContent.trim()) return;
      var r;
      if (e.ownerSVGElement) r = e.getBoundingClientRect();      // l'accordo sopra un rigo musicale
      else { rg.selectNodeContents(e); r = rg.getBoundingClientRect(); }
      if (!r.width) return;
      var dx = x < r.left ? r.left - x : x > r.right ? x - r.right : 0, su = r.top - y, giu = y - r.bottom, dy = Math.max(0, su, giu);
      if (dx <= 14 && su <= 8 && giu <= 10 && dx + dy < d0) { d0 = dx + dy; c = e; }
    });
    return c;
  }
  // Un tocco su un accordo scritto nel canto: suona, e se sotto c'e' la striscia si accende il suo diagramma. Ritorna
  // true se era un accordo (allora il tocco non porta a tutto schermo).
  function chitTocco(t, x, y) {
    if (!chitC() || !t || !t.closest) return false;
    var striscia = !!(chit.el && chit.el.isConnected && !chit.el.classList.contains('hidden'));
    if (!striscia && !accSuona()) return false;
    var pagina = striscia ? chit.el.parentNode : $('#sv') || $('#spv'), c = pagina && chitVicino(t, x, y, pagina);
    if (!c) return false;
    var nn = chitC().nomi(c.textContent.trim()), i = -1;
    if (striscia) nn.some(function (n) { if (chit.perNome[n] !== undefined) { i = chit.perNome[n]; return true; } return false; });
    if (i < 0 && (!nn.length || !accSuona())) return false;
    accLampo(c);
    if (i >= 0) chitSuona(i); else accSuonaNome(nn[0]);
    return true;
  }
  // ---- il suono degli accordi al tocco, con lo strumento scelto
  // Un interruttore solo: con i diagrammi per chitarra accesi vale chitSuono (nato con loro, acceso), senza diagrammi
  // accTocco (spento, finche' uno non lo vuole: il tocco sul canto lo porta a tutto schermo, e nel mezzo di una prova un
  // accordo partito per sbaglio disturba). L'interruttore che si vede li cambia insieme.
  function accSuona() { return !!(chitC() && window.Suona) && (db.settings.chitarra ? db.settings.chitSuono !== false : !!db.settings.accTocco); }
  function accSuonaMetti(si) { db.settings.chitSuono = db.settings.accTocco = !!si; if (si) accPrepara(); }
  function accStrumento() { var v = db.settings.accStrumento; return window.Suona && window.Suona.STRUMENTI.some(function (x) { return x[0] === v; }) ? v : 'chitarra'; }
  function accPrepara() { if (accSuona() && window.Suona.pennataPrepara) window.Suona.pennataPrepara(accStrumento()); }
  function accLampo(c) {
    c.classList.add('suona'); clearTimeout(c.__t);
    c.__t = setTimeout(function () { c.classList.remove('suona'); }, 260);
  }
  function accDaiVoci(scritto, semitoni, piu, capo) {
    var str = accStrumento(), l = chitC().voci(scritto, semitoni, str, piu); if (!l) return false;
    return window.Suona.pennata(l.map(function (m) { return m + (capo || 0); }), { strumento: str });
  }
  // suona un accordo dal suo nome: con la chitarra nella posizione scelta per lui, con gli altri strumenti come alla
  // tastiera. Nella pagina di un canto valgono il capotasto e il "+" di quel canto; negli spartiti "+" e' l'aumentato.
  function accSuonaNome(nome) {
    if (!chitC() || !window.Suona) return false;
    var v = { nome: nome, scritto: nome, semitoni: 0 }, piu = 'aum', capo = 0, s = $('#sv') && cur && cur.song;
    if (s) {
      var shift = totalShift(s.id), pf = C.preferFlatFor(s, shift), d = chitVociCanto(s, shift, function (ch) { return C.transformChord(ch, { shift: shift, notation: db.settings.notation, preferFlat: pf }); });
      piu = d.piu; capo = C.parse(s.body).meta.capo; capo = capo > 0 && capo <= 12 ? +capo : 0;
      d.voci.some(function (x) { if (x.nome === nome) { v = x; return true; } return false; });
    }
    if (accStrumento() === 'chitarra') { var p = chitPosti([v], piu)[0]; if (p) return window.Suona.pennata(chitC().midi(p.r.lista[p.k], capo)); }
    return accDaiVoci(v.scritto, v.semitoni, piu, capo);
  }
  // le due righe (interruttore e strumento) di "Visualizzazione", delle Impostazioni e della finestra degli spartiti
  function accRighe() {
    if (!chitC() || !window.Suona) return '';
    var str = accStrumento(), si = accSuona();
    return '<div class="row"><div class="lab">Suono degli accordi al tocco<br><span style="font-size:12px;color:var(--muted)">un tocco su un accordo del canto o dello spartito lo fa sentire; tenendolo premuto vedi come si suona</span></div>' + sw('accTocco', si) + '</div>' +
      (si ? '<div class="row"><div class="lab">Strumento degli accordi</div><select class="accstr" aria-label="Strumento degli accordi">' + window.Suona.STRUMENTI.map(function (x) { return '<option value="' + x[0] + '"' + (x[0] === str ? ' selected' : '') + '>' + esc(x[1]) + '</option>'; }).join('') + '</select><button class="round accprova" title="Senti come suona" aria-label="Senti come suona">\u266a</button></div>' : '');
  }
  // un accordo della pagina che c'e' sotto, per sentire lo strumento; se non ce ne sono, il Do
  function accEsempio() {
    var e = $$('#sheet .ln .c, #spArea .ln .c, #spScore g.harm').filter(function (x) { return chitC().nomi(x.textContent.trim()).length; })[0];
    accSuonaNome(e ? chitC().nomi(e.textContent.trim())[0] : 'Do');
  }
  function accCollega(p) {
    var s = $('.accstr', p), b = $('.accprova', p);
    if (s) s.onchange = function () { db.settings.accStrumento = s.value; save(); accEsempio(); };
    if (b) b.onclick = accEsempio;
  }
  function accFinestra() {
    var p;
    function disegna() {
      p.innerHTML = '<h3>Accordi al tocco</h3>' + accRighe() + '<div class="btns"><button class="btn pri" data-ok="1">Fatto</button></div>';
      $('[data-sw]', p).onclick = function () { cambiaSw('accTocco'); save(); disegna(); };
      $('[data-ok]', p).onclick = function () { closeModal(); };
      accCollega(p);
    }
    p = modal(''); disegna();
  }
  // la posizione k scelta per l'accordo v (come le da' chitPosti): vale per quell'accordo in tutti i canti, e la
  // striscia, se c'e', la mostra subito
  function chitPosScegli(v, k) {
    var sc = chitScelte();
    v.k = k;
    if (k === 0) delete sc[v.r.chiave]; else sc[v.r.chiave] = v.r.lista[k].testo;
    save();
    chit.voci.forEach(function (x, i) {
      if (x.r.chiave !== v.r.chiave) return;
      x.k = k;
      var pad = chit.el && chit.el.querySelector('.chpad[data-i="' + i + '"]');
      if (pad) pad.outerHTML = chitPadHtml(x, i);
    });
  }
  // ---- la scheda per imparare un accordo (accordi.js): si apre tenendo premuto un accordo scritto, o dal menu
  // gli accordi del canto aperto, come li vuole la scheda
  function accLista() {
    var s = $('#sv') && cur && cur.song; if (!s || !chitC() || !window.Accordi) return null;
    var shift = totalShift(s.id), pf = C.preferFlatFor(s, shift), capo = C.parse(s.body).meta.capo;
    var d = chitVociCanto(s, shift, function (ch) { return C.transformChord(ch, { shift: shift, notation: db.settings.notation, preferFlat: pf }); });
    return { voci: d.voci, piu: d.piu, capo: capo > 0 && capo <= 12 ? +capo : 0, titolo: (s.number ? s.number + '. ' : '') + s.title };
  }
  function accScheda(l, testo) {
    var nn = l ? chitC().nomi(String(testo || '').trim()) : [], i = -1;
    if (!nn.length) return false;
    l.voci.some(function (v, k) { if (v.nome === nn[0]) { i = k; return true; } return false; });
    if (i < 0) return false;
    window.Accordi.scheda(l.voci, i, { piu: l.piu, capo: l.capo });
    return true;
  }
  function accElenco(l) { if (l && l.voci.length) window.Accordi.elenco(l.voci, { piu: l.piu, capo: l.capo, titolo: l.titolo }); else toast('In questo canto non ci sono accordi'); }
  // Il dito tenuto fermo su un accordo (o il tasto destro del mouse). trova(bersaglio, x, y) ritorna l'accordo che c'e'
  // li', apri(accordo) apre la scheda. Chi tiene premuto altrove non trova niente di diverso da prima.
  // Quando la finestra si apre con il dito ancora giu', il clic che arriva alzandolo cadrebbe sulla finestra (un
  // pulsante, o lo sfondo che la chiude): quel clic non conta.
  function senzaClic() {
    function no(e) { e.stopPropagation(); e.preventDefault(); }
    function basta() { window.removeEventListener('pointerup', su, true); window.removeEventListener('pointercancel', su, true); setTimeout(function () { window.removeEventListener('click', no, true); }, 350); }
    function su() { basta(); }
    window.addEventListener('click', no, true);
    window.addEventListener('pointerup', su, true); window.addEventListener('pointercancel', su, true);
  }
  function accLungo(box, trova, apri) {
    var t = null, x0 = 0, y0 = 0, id = null, fatto = 0;
    function lascia() { clearTimeout(t); t = null; }
    function via(c) { lascia(); if (Date.now() - fatto < 900) return; fatto = Date.now(); apri(c); }
    box.addEventListener('pointerdown', function (e) {
      if (t) { lascia(); return; }      // un secondo dito: e' un pizzico
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      var c = trova(e.target, e.clientX, e.clientY); if (!c) return;
      x0 = e.clientX; y0 = e.clientY; id = e.pointerId;
      t = setTimeout(function () { t = null; senzaClic(); via(c); }, 600);
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (n) { box.addEventListener(n, lascia); });
    box.addEventListener('pointermove', function (e) { if (t && e.pointerId === id && (Math.abs(e.clientX - x0) > 10 || Math.abs(e.clientY - y0) > 10)) lascia(); });
    box.addEventListener('scroll', lascia, true);
    // il tasto destro, e il tocco lungo di Android (che senza questo selezionerebbe la scritta)
    box.addEventListener('contextmenu', function (e) {
      var c = trova(e.target, e.clientX, e.clientY); if (!c) return;
      e.preventDefault();
      if (!modalOpen()) via(c);
    });
  }
  // Le posizioni di un accordo: si toccano per sentirle, e quella scelta resta per quell'accordo in tutti i canti
  function chitPosizioni(i) {
    var v = chit.voci[i]; if (!v) return;
    var G = chitC(), l = v.r.lista, p;
    function body() {
      var nota = v.r.semplice ? 'Sulla chitarra non ho trovato questo accordo per intero: la posizione \u00e8 quella dell\u2019accordo pi\u00f9 semplice. '
        : v.r.senzaBasso ? 'Il basso scritto dopo la barra non si riesce a mettere sotto: la posizione \u00e8 quella dell\u2019accordo senza quel basso. '
          : v.r.incerto ? 'Di questo accordo non ho capito tutti i segni: controlla la posizione. ' : '';
      return '<h3>' + esc(v.nome) + (l.length > 1 ? ': ' + l.length + ' posizioni' : '') + '</h3>' +
        '<div class="chscelta" id="chPos">' + l.map(function (q, k) {
          return '<button type="button" class="chpad' + (k === v.k ? ' scelta' : '') + '" data-k="' + k + '"><span class="chnm">' + (k === v.k ? '\u2713 ' : '') + (k + 1) + '\u00aa</span>' + G.svg(q) + '</button>';
        }).join('') + '</div>' +
        '<p style="font-size:13px;color:var(--muted);margin:10px 0 0">' + esc(nota) + (l.length > 1 ? 'Tocca una posizione per sentirla e sceglierla: vale per questo accordo in tutti i canti. ' : '') +
        'I numeri sono le dita (1 indice, 2 medio, 3 anulare, 4 mignolo); \u25cb corda a vuoto, \u00d7 corda che non si suona' + (chit.capo ? '; i tasti si contano dal capotasto' : '') + '.</p>' +
        '<div class="btns">' + (window.Accordi ? '<button class="btn" data-impara="1">Impara questo accordo</button>' : '') + '<button class="btn pri" data-ok="1">Fatto</button></div>';
    }
    function wire() {
      var im = $('[data-impara]', p);
      if (im) im.onclick = function () { var l = chit.voci, o = { piu: chit.piu, capo: chit.capo }; closeModal(true); window.Accordi.scheda(l, i, o); };
      $$('[data-k]', p).forEach(function (b) {
        b.onclick = function () {
          var k = +b.dataset.k, sc = chitScelte();
          v.k = k;
          if (k === 0) delete sc[v.r.chiave]; else sc[v.r.chiave] = l[k].testo;
          save();
          var pad = chit.el && chit.voci[i] === v ? chit.el.querySelector('.chpad[data-i="' + i + '"]') : null;
          if (pad) pad.outerHTML = chitPadHtml(v, i);
          chitSuona(i, true);
          p.innerHTML = body(); wire();
        };
      });
      $('[data-ok]', p).onclick = function () { closeModal(); };
    }
    p = modal(body());
    wire();
  }
  // la striscia nella pagina del canto: sta sotto il canto, anche a schermo intero
  function chitCanto(tf, shift) {
    var sv = $('#sv'), s = cur && cur.song, st = db.settings;
    if (sv && s && st.showChords && !state.chordEdit) accPrepara();
    if (!sv || !s || !chitAccesa() || !st.showChords || state.chordEdit) { chitVia(); return 0; }
    var el = $('#chit');
    if (!el) { el = document.createElement('div'); el.id = 'chit'; el.className = 'chit'; sv.appendChild(el); }
    var d = chitVociCanto(s, shift, tf), capo = C.parse(s.body).meta.capo;
    return chitMetti(el, d.voci, { piu: d.piu, capo: capo > 0 && capo <= 12 ? capo : 0 });
  }
  // La striscia sotto uno spartito visto come "Solo testo e accordi". nomi = gli accordi dello spartito come si vedono
  // (gia' nella tonalita' e con i nomi scelti), nell'ordine in cui vengono; negli spartiti "+" e' l'accordo aumentato.
  // nomi = null: la striscia sparisce.
  function chitSpartito(el, nomi) {
    if (!el) return 0;
    if (!chitAccesa() || !nomi) {
      el.innerHTML = ''; el.classList.add('hidden');
      if (chit.el === el) { chit.el = null; chit.voci = []; chit.perNome = {}; }
      chitMisura(el);
      return 0;
    }
    var G = chitC(), voci = [], visti = {};
    nomi.forEach(function (t) {
      G.nomi(t).forEach(function (n) { if (!visti[n]) { visti[n] = 1; voci.push({ nome: n, scritto: n, semitoni: 0 }); } });
    });
    return chitMetti(el, voci, { piu: 'aum', capo: 0 });
  }
  // nella stampa: i diagrammi degli accordi del canto, sotto il titolo
  function chitStampaHtml(s, shift, tf) {
    if (!chitAccesa() || !db.settings.showChords) return '';
    var d = chitVociCanto(s, shift, tf), l = chitPosti(d.voci, d.piu);
    if (!l.length) return '';
    return '<div class="pchit">' + l.map(function (v) { return '<div class="chpad">' + chitNomeHtml(v.nome) + chitC().svg(v.r.lista[v.k]) + '</div>'; }).join('') + '</div>';
  }

  // ---------- LO SPARTITO DI UN CANTO DI TESTO ----------
  // Il canto tiene l'id del suo spartito (s.spartito). Uno spartito aggiunto apposta per un canto ("diCanto") non
  // compare tra gli spartiti finché il canto lo indica: si apre dal canto, così il canto non si vede due volte.
  function spOk(v) { return typeof v === 'string' && /^[a-z0-9-]{1,80}$/.test(v); }
  // la voce dell'elenco degli spartiti: null se lo spartito non c'è (più), undefined se l'elenco non è ancora stato letto
  function spartitoVoce(s) {
    if (!window.Spartiti || !window.Spartiti.voce) return null;
    if (!s || !spOk(s.spartito)) return window.Spartiti.voce('') === undefined ? undefined : null;
    return window.Spartiti.voce(s.spartito);
  }
  function spDeiCanti(libro) { return window.Spartiti && window.Spartiti.deiCanti ? window.Spartiti.deiCanti(libro) : 0; }
  function cantoDiSpartito(sid) { for (var i = 0; i < db.songs.length; i++) if (db.songs[i].spartito === sid) return db.songs[i]; return null; }
  function spartitiPuntati() { var m = {}; db.songs.forEach(function (s) { if (spOk(s.spartito) && !m[s.spartito]) m[s.spartito] = s.id; }); return m; }
  // nelle liste: la nota davanti alla tonalità dice che il canto ha anche lo spartito
  function sideHtml(s) {
    var nota = s.spartito && spartitoVoce(s) !== null;
    if (!nota && !s.key) return '';
    return '<div class="side"' + (nota ? ' title="Questo canto ha anche lo spartito"' : '') + '>' + (nota ? '\u266a ' : '') + esc(s.key || '') + '</div>';
  }
  // il tasto "Spartito" nella barra del canto: c'è quando il canto ha uno spartito che esiste
  function spartitoTasto() {
    var b = $('#sps'), s = cur && cur.song; if (!b || !s) return;
    var v = spartitoVoce(s);
    if (v === undefined) {
      window.Spartiti.loadIndex().then(function () {
        if (cur && cur.song === s && $('#sps') && window.Spartiti.voce(s.spartito) !== undefined) { spartitoTasto(); layoutSong(); }
      }).catch(function () { });
    }
    b.classList.toggle('hidden', !v);
  }
  function spartitoApri() {
    var s = cur && cur.song; if (!s || !s.spartito) return;
    window.Spartiti.apriDaCanto(s.spartito, s.id);
  }
  function spartitoScollega() {
    var s = cur.song, v = spartitoVoce(s), sid = s.spartito;
    var suo = !!(v && v.diCanto);
    var p = modal('<h3>Scollegare lo spartito?</h3><p>Il canto torna di solo testo. ' +
      (suo ? 'Lo spartito era stato aggiunto apposta per questo canto: puoi tenerlo tra gli spartiti' + (v.libro ? ' (libro \u201c' + esc(v.libro) + '\u201d)' : '') + ' oppure eliminarlo.' : 'Lo spartito resta nel suo libro, com\u2019\u00e8.') + '</p>' +
      '<div class="btns"><button class="btn" data-a="no">Annulla</button>' + (suo ? '<button class="btn danger" data-a="el">Scollega ed elimina lo spartito</button>' : '') +
      '<button class="btn pri" data-a="ok">' + (suo ? 'Scollega e tieni lo spartito' : 'Scollega') + '</button></div>', { center: true });
    function fatto(msg) { delete s.spartito; s.updated = Date.now(); save(); toast(msg); spartitoTasto(); layoutSong(); }
    p.querySelector('[data-a=no]').onclick = function () { closeModal(); };
    p.querySelector('[data-a=ok]').onclick = function () {
      closeModal(true);
      window.Spartiti.scollega(sid, false).then(function () { fatto(suo ? 'Scollegato: lo spartito ora sta tra gli spartiti' : 'Spartito scollegato'); });
    };
    var be = p.querySelector('[data-a=el]');
    if (be) be.onclick = function () {
      closeModal(true);
      window.Spartiti.scollega(sid, true).then(function () { fatto('Spartito scollegato ed eliminato'); }, function (e) { toast('Non eliminato: ' + ((e && e.message) || 'errore')); });
    };
  }
  // Le strofe di un canto di testo come servono allo spartito: senza accordi, una riga per verso. tipo 'strofa' (con il
  // suo numero n) oppure 'coro' (una volta sola). prima = si canta prima della seconda strofa: è il testo che va sotto le note.
  var RE_CORO_RIGA = /^(?:coro|rit(?:ornello)?\.?|chorus|refrain)\s*[:.]?\s*$/i, RE_CORO_INIZIO = /^(?:coro|rit(?:ornello)?\.?|chorus|refrain)\s*[:.]\s*(\S.*)$/i;
  function strofeDiCanto(s) {
    var out = [], n = 0, cori = {}, dopoRit = false;
    C.parseBody((s && s.body) || '').forEach(function (b) {
      if (b.type === 'comment') { dopoRit = RE_CORO_RIGA.test(String(b.text || '').trim()); return; }
      if (b.type !== 'verse' && b.type !== 'chorus') return;
      var righe = [], coro = b.type === 'chorus' || dopoRit;
      dopoRit = false;
      (b.lines || []).forEach(function (segs) {
        if (!segs) return;
        var t = segs.map(function (x) { return x.t || ''; }).join('').replace(/\s+/g, ' ').trim();
        if (/[A-Za-z\u00c0-\u00ff]/.test(t)) righe.push(t);
      });
      if (righe.length && RE_CORO_RIGA.test(righe[0])) { coro = true; righe.shift(); }
      else if (righe.length && RE_CORO_INIZIO.test(righe[0])) { coro = true; righe[0] = RE_CORO_INIZIO.exec(righe[0])[1]; }
      if (!righe.length) return;
      if (coro) {
        var k = norm(righe.join(' ')); if (cori[k]) return; cori[k] = 1;
        out.push({ tipo: 'coro', righe: righe, prima: n <= 1 });
        return;
      }
      var m = /^(\d{1,2})\s*[.)]\s*(\S.*)$/.exec(righe[0]);
      if (m) { n = parseInt(m[1], 10); righe[0] = m[2]; } else n++;
      out.push({ tipo: 'strofa', n: n, righe: righe, prima: n <= 1 });
    });
    return out;
  }
  // Uno spartito "del canto" rimasto senza canto (per esempio arrivato da un altro apparecchio con un file dell'app):
  // si riattacca al canto di testo dello stesso libro con lo stesso numero (senza numero: lo stesso titolo), se ce n'è
  // uno solo e non ha già il suo spartito. ids = gli spartiti che ci sono.
  function cantoPerSpartito(x, ids, singoli) {
    var cand = db.songs.filter(function (s) {
      if (spOk(s.spartito) && ids[s.spartito]) return false;
      if ((s.book || singoli || '') !== (x.libro || '')) return false;
      return x.numero ? String(s.number || '').replace(/^0+/, '') === String(x.numero).replace(/^0+/, '') : norm(s.title) === norm(x.titolo);
    });
    if (cand.length !== 1) return false;
    cand[0].spartito = x.id; save();
    return true;
  }
  // Dallo spartito di un canto: il canto prima o dopo nello stesso libro (o nella scaletta). Se anche quello ha lo
  // spartito si resta sulle note, altrimenti si apre il suo testo. guarda = dice solo se c'è.
  function passoCanto(id, d, guarda) {
    var s = getSong(id); if (!s) return false;
    var ids = state.nav && state.nav.ids.indexOf(id) >= 0 ? state.nav.ids : sortSongs(db.songs.filter(function (x) { return (x.book || '') === (s.book || ''); })).map(function (x) { return x.id; });
    var i = ids.indexOf(id) + d;
    if (i < 0 || i >= ids.length) { if (!guarda) toast(d > 0 ? 'Ultimo canto' : 'Primo canto'); return false; }
    if (guarda) return true;
    var t = getSong(ids[i]);
    if (!t) return false;
    if (spartitoVoce(t)) window.Spartiti.apriDaCanto(t.spartito, t.id, true);
    else go('song/' + encodeURIComponent(t.id), true);
    return true;
  }

  // ---------- modifica di un canto: l'editor, in due modalit\u00e0 ----------
  // Il testo con i codici resta quello che si salva. In modalit\u00e0 Testo lo si vede e lo si scrive: i pulsanti scrivono
  // i codici attorno a quello che \u00e8 scelto, l'anteprima accanto (sotto, sul telefono) mostra il canto come verr\u00e0.
  // In modalit\u00e0 Visuale si scrive sul canto disegnato, senza codici in vista (pi\u00f9 sotto: "la modalita' visuale").
  // Le due modalit\u00e0 lavorano sullo stesso testo e sulla stessa storia di Annulla e Ripristina.
  var edAperto = null;      // l'editor aperto: { hash, sporco() }
  function edSporco() { return !!(edAperto && $('#f_body') && edAperto.sporco()); }
  function chiediUscita(poi) {
    confirmBox('Uscire senza salvare?', 'Le modifiche a questo canto non sono state salvate.', 'Esci senza salvare', function () { edAperto = null; poi(); }, true);
  }
  var ED_PARTI = [['strofa', 'Strofa', 'Una strofa con il suo numero davanti'], ['coro', 'Coro', 'Il ritornello'], ['ponte', 'Ponte', 'Il ponte, con la scritta sopra'],
    ['intro', 'Intro', 'L\u2019introduzione, anche di soli accordi'], ['intermezzo', 'Intermezzo', 'Un passaggio strumentale'], ['finale', 'Finale', 'Il finale, con la scritta sopra']];
  function edAiuto() {
    return '<b>Due modi di scrivere</b>, e si passa dall\u2019uno all\u2019altro quando si vuole: il canto \u00e8 lo stesso. In <b>Visuale</b> scrivi sul canto come apparir\u00e0: tocca una riga e scrivi; un accordo si mette con i pulsanti degli accordi nel punto dove sta il cursore (per un accordo che tra i pulsanti non c\u2019\u00e8 premi <code>[ ]</code> o scrivi una parentesi quadra aperta), e poi si tocca per spostarlo, cambiarlo o toglierlo; i pulsanti delle parti, degli stili, della nota e della ripetizione valgono per la riga dove sei (gli stili e la ripetizione anche solo per le parole che hai scelto) e lo stesso pulsante un\u2019altra volta toglie quello che ha messo; Invio comincia una riga nuova, due volte Invio una strofa nuova. In <b>Testo</b> vedi e scrivi i codici tra parentesi che trovi qui sotto: \u00e8 il modo pi\u00f9 comodo per incollare un canto intero o per correggere un codice.<br><br>' +
      '<b>Accordi</b>: tra parentesi quadre subito prima della sillaba su cui cadono, <code>[Re]Alle[Sol]luia, [La]canta con [Re]noi</code>. ' +
      'Vanno bene sia <code>Do Re Mi</code> sia <code>C D E</code>; i minori come <code>La-</code>, <code>Lam</code> o <code>Am</code>. ' +
      'Se incolli un canto con gli accordi <b>sulla riga sopra</b> il testo, in Visuale vanno subito sulle sillabe; in Testo premi \u201cConverti accordi sopra il testo\u201d (viene fatto anche da solo al salvataggio).<br>' +
      '<b>Accordi della prima strofa sulle altre</b>: mette sulle strofe che non hanno accordi quelli della prima strofa che li ha, riga per riga e sillaba per sillaba; poi controlla e sposta dove serve. Non tocca i cori n\u00e9 le strofe che hanno gi\u00e0 degli accordi.<br><br>' +
      '<b>Strofe</b>: una riga vuota separa le strofe. <code>{strofa: 2}</code> sulla riga sopra mette il numero davanti alla strofa.<br><br>' +
      '<b>Parti del canto</b>: <code>{coro}</code>, <code>{ponte}</code>, <code>{intro}</code>, <code>{intermezzo}</code>, <code>{finale}</code> sulla riga sopra. ' +
      'Valgono fino alla prima riga vuota; per tenere dentro anche una riga vuota chiudi con <code>{fine_coro}</code> (o con <code>{fine}</code>, che chiude l\u2019ultimo codice aperto). ' +
      'Con una scritta tua: <code>{finale: Coda}</code>. Un <code>{coro}</code> senza righe sotto richiama il ritornello (\u201cRit.\u201d).<br><br>' +
      '<b>Ripetizioni</b>: <code>{ripeti: 2}</code> e <code>{fine_ripeti}</code> attorno a delle righe, attorno a pi\u00f9 strofe, oppure in mezzo a una riga: <code>Alle{ripeti: 3}luia{fine_ripeti}</code>.<br><br>' +
      '<b>Note</b>: <code>{nota: Piano, solo voci}</code> su una riga sua o in mezzo alla riga.<br><br>' +
      '<b>Righi musicali</b> (un\u2019intro, un assolo, un intermezzo scritti con le note): il pulsante <b>\u266a Rigo</b> apre l\u2019editor del rigo, dove le note si scrivono con i pulsanti <code>Do Re Mi</code> e si correggono come negli spartiti. ' +
      'Alla fine il rigo sta nel canto su una riga sua, <code>{rigo: \u2026}</code>, che si pu\u00f2 anche scrivere o ritoccare a mano: <code>{rigo: 2# 3/4 [Re]re4 fa la | [La7]sol2 mi4 | re2. |]}</code>. ' +
      'In testa i diesis o i bemolli in chiave (<code>2#</code>, <code>1b</code>) e il tempo; poi le note, ognuna con la durata (<code>1</code> intero, <code>2</code> met\u00e0, <code>4</code> quarto, <code>8</code> ottavo, <code>16</code> sedicesimo; il punto la allunga; senza numero vale la durata della nota prima). ' +
      '<code>\u0027</code> alza di un\u2019ottava e <code>,</code> la abbassa (<code>do</code> \u00e8 il Do centrale); <code>fa#</code> <code>sib</code> <code>fa=</code> sono diesis, bemolle e bequadro (il segno si scrive subito dopo il nome della nota); <code>p</code> \u00e8 la pausa, <code>|</code> la stanghetta, <code>~</code> la legatura con la nota uguale che segue, <code>[Sol]</code> l\u2019accordo sopra la nota. Il resto (terzine, ritornelli, corone, pi\u00f9 note insieme) \u00e8 spiegato nel LEGGIMI. ' +
      'Nella pagina del canto il rigo cambia tono insieme agli accordi e si ascolta con il pulsante \u25b6 in alto; chi ha una versione precedente dell\u2019app vede il canto senza il rigo.<br><br>' +
      '<b>Stili</b>: <code>{grassetto}</code>\u2026<code>{fine_grassetto}</code>, <code>{corsivo}</code>, <code>{sottolineato}</code>, <code>{colore: rosso}</code>, <code>{evidenzia}</code>, ' +
      'anche uno dentro l\u2019altro e anche su pi\u00f9 righe. Scorciatoie: <code>*corsivo*</code> e <code>**grassetto**</code>.<br>' +
      'Colori: ' + C.colori.join(', ') + ' (oppure <code>#rrggbb</code>). Evidenziatori: ' + C.evidenze.join(', ') + '.<br><br>' +
      '<b>Sotto il titolo</b>: <code>{capo: 2}</code>, <code>{tempo: 4/4}</code>, <code>{bpm: 90}</code> (capotasto, tempo, velocit\u00e0).<br><br>' +
      'I nomi dei codici si possono scrivere anche con le maiuscole e con lo spazio (<code>{Fine coro}</code>). I codici di sempre valgono ancora: <code>{soc}</code> <code>{eoc}</code> <code>{c: \u2026}</code>.<br>' +
      'Chi ha una versione dell\u2019app precedente alla 1.19 del PC o alla 0.24 del telefono vede questi canti senza le novit\u00e0: i codici scritti su una riga loro restano nascosti, quelli in mezzo alla riga si vedono scritti, e una riga che comincia e finisce con un codice non si vede. Conviene che tutti aggiornino l\u2019app.';
  }
  function renderEdit(id, presetBook) {
    var s = id ? getSong(id) : null;
    var isNew = !s;
    var fromPhoto = !s && state.draft;
    var d = s ? JSON.parse(JSON.stringify(s)) : (state.draft || { title: '', book: presetBook || '', number: '', key: '', author: '', keywords: '', body: '' });
    state.draft = null;
    if (fromPhoto && !d.book) d.book = presetBook || '';
    var books = allBooks();
    var opts = '<option value="">\u2014 Senza libro \u2014</option>' + books.map(function (b) { return '<option' + (b === d.book ? ' selected' : '') + '>' + esc(b) + '</option>'; }).join('') + '<option value="__new">+ Nuovo libro\u2026</option>';
    function bt(attr, testo, titolo, cls) { return '<button type="button" class="btn' + (cls ? ' ' + cls : '') + '" ' + attr + ' title="' + esc(titolo) + '">' + testo + '</button>'; }
    $('#app').innerHTML =
      '<div class="page"><div class="bar"><button class="ib" id="cancel">' + ICON.close + '</button><div class="ttl">' + (isNew ? 'Nuovo canto' : 'Modifica canto') + '</div><button class="txtbtn" id="saveB">Salva</button></div>' +
      '<div class="form ed" id="edForm">' +
      (fromPhoto ? '<div class="help" style="margin-top:12px">Testo letto dalla foto: controllalo prima di salvare. Gli accordi possono essere spostati di una sillaba o letti male.</div>' : '') +
      '<label>Titolo</label><input id="f_title" value="' + esc(d.title) + '">' +
      '<div class="two"><div><label>Libro</label><select id="f_book">' + opts + '</select></div><div style="flex:.45"><label>Numero</label><input id="f_number" inputmode="numeric" value="' + esc(d.number) + '"></div></div>' +
      '<div class="two"><div style="flex:.45"><label>Tonalit\u00e0</label><input id="f_key" placeholder="es. Re o D" value="' + esc(d.key) + '"></div><div><label>Autore</label><input id="f_author" value="' + esc(d.author) + '"></div></div>' +
      '<label>Parole chiave (separate da virgola)</label><input id="f_keywords" placeholder="es. Natale, lode, comunione" value="' + esc(d.keywords) + '">' +
      '<div class="edcorpo"><div class="edsx">' +
      '<div class="edbarre" id="edBarre"><div class="edtit"><span class="edmodo" id="edModo">' + bt('data-m="vis"', 'Visuale', 'Scrivi sul canto come apparir\u00e0, senza codici in vista') + bt('data-m="testo"', 'Testo', 'Il testo con i codici tra parentesi: comodo per incollare un canto intero') + '</span><span class="edur">' + bt('id="edAnn"', '\u21b6 Annulla', 'Annulla l\u2019ultima modifica al testo (Ctrl+Z)') + bt('id="edRif"', '\u21b7 Ripristina', 'Rimette la modifica annullata (Ctrl+Y)') + '</span></div>' +
      bt('id="edGr"', '', 'Passa agli altri pulsanti: accordi, parti, stile', 'edgr') +
      '<div class="edbarra" id="edParti">' + ED_PARTI.map(function (x) { return bt('data-p="' + x[0] + '"', x[1], x[2] + ': {' + x[0] + '}'); }).join('') + '<span class="sep"></span>' +
      bt('data-x="nota"', 'Nota', 'Una nota per chi canta o suona: {nota: \u2026}') + bt('data-x="rip"', 'Ripeti \u00d72', 'Le righe o le parole scelte si ripetono: {ripeti: 2} \u2026 {fine_ripeti}') +
      bt('data-x="rigo"', '\u266a Rigo', 'Un rigo musicale per un\u2019intro, un assolo, un intermezzo: {rigo: \u2026}. Sul rigo gi\u00e0 scritto lo apre per correggerlo') + '</div>' +
      '<div class="edbarra" id="edStili">' + bt('data-s="grassetto"', '<b>G</b>', 'Grassetto (Ctrl+B)') + bt('data-s="corsivo"', '<i>C</i>', 'Corsivo (Ctrl+I)') + bt('data-s="sottolineato"', '<u>S</u>', 'Sottolineato (Ctrl+U)') +
      bt('data-x="colore"', 'Colore', 'Colore delle parole o delle righe scelte') + bt('data-x="evidenzia"', 'Evidenzia', 'Evidenziatore sulle parole o sulle righe scelte') + '<span class="sep"></span>' +
      bt('data-d="capo"', 'Capotasto', 'Il capotasto, scritto sotto il titolo: {capo: 2}') + bt('data-d="tempo"', 'Tempo', 'Il tempo, scritto sotto il titolo: {tempo: 4/4}') + bt('data-d="bpm"', 'Velocit\u00e0', 'I battiti al minuto, scritti sotto il titolo: {bpm: 90}') + '</div>' +
      '<div class="edbarra hidden" id="edTav"></div>' +
      '<div class="edbarra" id="edAcc"></div></div>' +
      '<div id="edVis" class="edvis preview"></div>' +
      '<textarea id="f_body" spellcheck="false" autocapitalize="sentences">' + esc(d.body) + '</textarea>' +
      '<div id="edAvv" class="edavv"></div>' +
      '<div class="tools"><button class="btn" id="conv">Converti accordi sopra il testo</button><button class="btn" id="prev">Nascondi anteprima</button><button class="btn" id="copiaAcc" title="Mette sulle strofe senza accordi quelli della prima strofa che li ha, sillaba per sillaba">Accordi della prima strofa sulle altre</button><button class="btn" id="hlp">Come si scrive?</button></div>' +
      '<div id="helpBox" class="help hidden">' + edAiuto() + '</div>' +
      '</div><div class="eddx" id="edDx"><label>Anteprima</label><div id="edpv" class="preview"></div></div></div>' +
      (isNew ? '' : '<div class="btns" style="justify-content:flex-start;margin-top:28px"><button class="btn danger" id="del">Elimina canto</button></div>') +
      '</div></div>';
    var bookSel = $('#f_book'), ta = $('#f_body');
    bookSel.onchange = function () {
      if (bookSel.value !== '__new') return;
      promptBox('Nome del nuovo libro', '', 'Crea', function (v) {
        if (db.books.indexOf(v) < 0) db.books.push(v);
        var o = document.createElement('option'); o.textContent = v; o.selected = true; bookSel.insertBefore(o, bookSel.lastChild);
        save();
      });
      bookSel.value = d.book || '';
    };

    // --- la storia delle modifiche al testo: Annulla e Ripristina valgono anche per quello che scrivono i pulsanti
    var pila = [{ v: ta.value, a: 0, b: 0 }], pos = 0, tmStoria = null, tmDis = null;
    function statoStoria() {
      var ba = $('#edAnn'), br = $('#edRif');
      if (!ba || !br || !document.body.contains(ta)) return;      // l'editor e' gia' stato chiuso (un conto alla rovescia rimasto)
      ba.disabled = pos <= 0 && pila[pos].v === ta.value; br.disabled = pos >= pila.length - 1;
    }
    function segna() {
      clearTimeout(tmStoria); tmStoria = null;
      var u = pila[pos];
      if (u.v === ta.value) { u.a = ta.selectionStart; u.b = ta.selectionEnd; return; }
      pila.length = pos + 1; pila.push({ v: ta.value, a: ta.selectionStart, b: ta.selectionEnd });
      if (pila.length > 300) pila.shift();
      pos = pila.length - 1; statoStoria();
    }
    function torna(passo) {
      sincro(); segna();
      if (pos + passo < 0 || pos + passo >= pila.length) return;
      pos += passo;
      var u = pila[pos];
      ta.value = u.v; ta.focus(); ta.setSelectionRange(u.a, u.b); statoStoria(); cambiato();
      if (modo === 'vis') daTesto(true);
    }
    function cambiato() { clearTimeout(tmDis); tmDis = setTimeout(disegna, 180); statoStoria(); }
    // al posto del pezzo da a fino a b mette il testo, poi sceglie da selA a selB
    function metti(a, b, testo, selA, selB) {
      segna();
      ta.value = ta.value.slice(0, a) + testo + ta.value.slice(b);
      ta.focus(); ta.setSelectionRange(selA, selB === undefined ? selA : selB);
      segna(); cambiato();
    }
    function codiceDi(riga) { var c = C.rigaCodice(riga); return c && c.def ? c.def : null; }
    function apreParte(riga) { var x = codiceDi(riga); return !!x && x.k === 'apre'; }
    function chiudeParte(riga) { var x = codiceDi(riga); return !!x && x.k === 'chiude' && !x.rip && !x.s; }
    function datoRiga(riga) { var x = codiceDi(riga); return !!x && x.k === 'dato'; }
    // le righe intere toccate dalla selezione
    function righeScelte() {
      var v = ta.value, a = ta.selectionStart, b = ta.selectionEnd;
      if (b > a && v.charAt(b - 1) === '\n') b--;
      a = a ? v.lastIndexOf('\n', a - 1) + 1 : 0;
      var e = v.indexOf('\n', b);
      return { a: a, b: e < 0 ? v.length : e };
    }
    // senza selezione: la parte attorno al cursore, cio\u00e8 le righe scritte vicine fino a una riga vuota o al codice di un'altra parte
    function parteAttorno() {
      var righe = ta.value.split('\n'), ini = [], p = 0, cur = -1, i;
      for (i = 0; i < righe.length; i++) { ini.push(p); if (cur < 0 && ta.selectionStart <= p + righe[i].length) cur = i; p += righe[i].length + 1; }
      if (cur < 0) cur = righe.length - 1;
      if (!righe[cur].trim() || datoRiga(righe[cur])) return null;
      var a = cur, b = cur;
      if (!apreParte(righe[cur])) while (a > 0 && righe[a - 1].trim() && !chiudeParte(righe[a - 1]) && !datoRiga(righe[a - 1])) { a--; if (apreParte(righe[a])) break; }
      if (!chiudeParte(righe[cur])) while (b < righe.length - 1 && righe[b + 1].trim() && !apreParte(righe[b + 1])) { b++; if (chiudeParte(righe[b])) break; }
      return { a: ini[a], b: ini[b] + righe[b].length };
    }
    function prossimaStrofa(fin) {
      var n = 0;
      ta.value.slice(0, fin).split('\n').forEach(function (r) { var c = C.rigaCodice(r); if (c && c.def && c.def.k === 'apre' && c.def.sez === 'strofa' && /^\d{1,3}$/.test(c.val)) n = +c.val; });
      return n + 1;
    }
    // Strofa, Coro, Ponte...: il codice va sopra le righe scelte (senza selezione, sopra la parte dove sta il cursore).
    // Se quelle righe hanno gi\u00e0 il codice di una parte lo cambia; lo stesso pulsante un'altra volta lo toglie.
    // -> di quante righe scendono (o salgono) le righe della parte; null se il codice \u00e8 andato su una riga vuota
    function parte(nome) {
      var v = ta.value, r = ta.selectionEnd > ta.selectionStart ? righeScelte() : parteAttorno();
      function apre(dove) { return '{' + nome + (nome === 'strofa' ? ': ' + prossimaStrofa(dove) : '') + '}'; }
      if (!r) {      // riga vuota: scrivo il codice, e sotto si scrive la parte
        r = righeScelte();
        var solo = (v.slice(r.a, r.b).trim() ? v.slice(r.a, r.b) + '\n' : '') + apre(r.a) + '\n';
        // se subito sotto c'\u00e8 gi\u00e0 del testo lascio una riga vuota, cos\u00ec la parte nuova non se lo prende
        var sotto = r.b < v.length ? v.slice(r.b + 1).split('\n')[0] : '';
        metti(r.a, r.b, solo + (sotto.trim() ? '\n' : ''), r.a + solo.length);
        return null;
      }
      var righe = v.slice(r.a, r.b).split('\n'), prima = null;
      if (apreParte(righe[0])) prima = codiceDi(righe.shift()).sez;
      if (righe.length && chiudeParte(righe[righe.length - 1])) righe.pop();
      var corpo = righe.join('\n'), nuovo = corpo, coda = '';
      if (prima !== nome) {
        // la chiusura serve solo se dentro c'\u00e8 una riga vuota o se subito sotto il canto continua
        var dopo = r.b < v.length ? v.slice(r.b + 1).split('\n')[0] : '';
        if (righe.some(function (x) { return !x.trim(); }) || (dopo.trim() && !apreParte(dopo))) coda = '\n{fine_' + nome + '}';
        nuovo = apre(r.a) + '\n' + corpo + coda;
      }
      metti(r.a, r.b, nuovo, r.a + nuovo.length - coda.length);
      return (prima !== nome ? 1 : 0) - (prima !== null ? 1 : 0);
    }
    function nota() {
      var v = ta.value, a = ta.selectionStart, b = ta.selectionEnd, sc = v.slice(a, b);
      if (b > a && sc.indexOf('\n') < 0) metti(a, b, '{nota: ' + sc + '}', a + 7, a + 7 + sc.length);
      else metti(a, a, '{nota: }', a + 7);
    }
    function ripeti() {
      var v = ta.value, a = ta.selectionStart, b = ta.selectionEnd, sc = v.slice(a, b), r = righeScelte();
      if (b > a && sc.indexOf('\n') < 0 && !(a === r.a && b === r.b)) { metti(a, b, '{ripeti: 2}' + sc + '{fine_ripeti}', a + 11, a + 11 + sc.length); return; }
      var righe = v.slice(r.a, r.b);
      metti(r.a, r.b, '{ripeti: 2}\n' + righe + '\n{fine_ripeti}', r.a + 12, r.a + 12 + righe.length);
    }
    function stile(nome, val) {
      var v = ta.value, a = ta.selectionStart, b = ta.selectionEnd, sc = v.slice(a, b);
      var apre = '{' + nome + (val ? ': ' + val : '') + '}', chiude = '{fine_' + nome + '}';
      // pi\u00f9 righe, o una riga intera: i due codici su righe loro. (Una riga che comincia e finisce con un codice
      // le versioni dell'app precedenti alla 1.19 / 0.24 la nascondono: cos\u00ec invece ne nascondono solo i codici.)
      var r = righeScelte();
      if (b > a && (sc.indexOf('\n') >= 0 || (a === r.a && b === r.b))) {
        var righe = v.slice(r.a, r.b);
        metti(r.a, r.b, apre + '\n' + righe + '\n' + chiude, r.a + apre.length + 1, r.a + apre.length + 1 + righe.length);
        return;
      }
      metti(a, b, apre + sc + chiude, a + apre.length, a + apre.length + sc.length);
    }
    // capotasto, tempo, velocit\u00e0: una riga in cima al testo; se c'\u00e8 gi\u00e0 ne sceglie il valore, da riscrivere
    function dato(nome, esempio) {
      var righe = ta.value.split('\n'), p = 0, i;
      for (i = 0; i < righe.length; i++) {
        var c = C.rigaCodice(righe[i]);
        if (c && c.def && c.def.k === 'dato' && c.def.d === nome) {
          var j = c.val ? righe[i].lastIndexOf(c.val) : -1;
          ta.focus();
          if (j >= 0) ta.setSelectionRange(p + j, p + j + c.val.length); else ta.setSelectionRange(p, p + righe[i].length);
          return;
        }
        p += righe[i].length + 1;
      }
      var t = '{' + nome + ': ';
      metti(0, 0, t + esempio + '}\n', t.length, t.length + esempio.length);
      ta.scrollTop = 0;
    }
    // gli accordi della tonalit\u00e0 del canto, pi\u00f9 quelli gi\u00e0 scritti nel testo: un tocco li mette dove sta il cursore
    function barraAccordi() {
      if (!document.body.contains(ta)) return;
      var testo = ta.value, chiave = $('#f_key').value.trim(), k = C.keyIndex(chiave), usati = [], visti = {}, m, re = /\[([^\]]+)\]/g, lista = [];
      var RE_MIN = /^(m(?!aj)|min|-)/;
      while ((m = re.exec(testo))) { var n = m[1].trim(); if (n && !visti[n] && C.parseChord(n)) { visti[n] = 1; usati.push(n); } }
      if (k) {
        var kc = C.parseChord(chiave), it = kc.root.length > 1, mm = RE_MIN.exec(kc.qual), segno = mm ? mm[1] : '';
        if (!segno) usati.some(function (x) { var q = RE_MIN.exec(C.parseChord(x).qual); if (q) segno = q[1]; return !!q; });
        if (!segno) segno = it ? '-' : 'm';
        var gradi = k.minor ? [[0, 'm'], [3, ''], [5, 'm'], [7, 'm'], [7, ''], [8, ''], [10, ''], [7, '7']] : [[0, ''], [2, 'm'], [4, 'm'], [5, ''], [7, ''], [9, 'm'], [7, '7']];
        var bem = C.preferFlatFor({ key: chiave, body: testo }, 0);
        lista = gradi.map(function (g) { return C.transformChord('C', { shift: k.idx + g[0], notation: it ? 'it' : 'en', preferFlat: bem }) + (g[1] === 'm' ? segno : g[1]); });
      }
      var altri = usati.filter(function (x) { return lista.indexOf(x) < 0; }).slice(0, 14);
      function b(c) { return '<button type="button" class="btn acc" data-c="' + esc(c) + '" title="Mette [' + esc(c) + '] dove sta il cursore">' + esc(c) + '</button>'; }
      // in modalit\u00e0 visuale, con un accordo scelto: prima i pulsanti per spostarlo o toglierlo, e gli accordi gli cambiano il nome
      var scelto = modo === 'vis' && att && att.m && att.sel >= 0 && att.m.tok[att.sel] && att.m.tok[att.sel].k === 'a' ? att.m.tok[att.sel] : null;
      function mv(q, testo, titolo) { return '<button type="button" class="btn" data-mv="' + q + '" title="' + titolo + '">' + testo + '</button>'; }
      $('#edAcc').innerHTML = (scelto ? '<span class="et">Accordo <b>' + esc(scelto.c.trim() || '?') + '</b></span>' + mv('pp', '\u00ab', 'Alla parola prima') + mv('p', '\u2039', 'Una lettera indietro') +
        mv('s', '\u203a', 'Una lettera avanti') + mv('ss', '\u00bb', 'Alla parola dopo') + mv('qui', 'Al cursore', 'Lo porta dove sta il cursore') + mv('via', 'Togli', 'Toglie questo accordo') + mv('ok', 'Fatto', 'Lascia stare questo accordo') +
        '<span class="sep"></span><span class="et">Cambia in</span>' : '<span class="et">' + (lista.length || altri.length ? 'Accordi' : 'Scrivi la tonalit\u00e0 per avere qui i suoi accordi') + '</span>') + lista.map(b).join('') +
        (lista.length && altri.length ? '<span class="sep"></span>' : '') + altri.map(b).join('') +
        '<button type="button" class="btn" data-c="" title="Due parentesi quadre vuote, per scrivere un altro accordo">[ ]</button>';
      var eb = $('#edAcc'), come = scelto ? '1' : '0';
      if (eb.getAttribute('data-sc') !== come) { eb.setAttribute('data-sc', come); eb.scrollLeft = 0; }
    }
    function tavolozza(quale) {
      var t = $('#edTav');
      if (!t.classList.contains('hidden') && t.getAttribute('data-q') === quale) { t.classList.add('hidden'); return; }
      t.setAttribute('data-q', quale); t.classList.remove('hidden');
      t.innerHTML = '<span class="et">' + (quale === 'colore' ? 'Colore' : 'Evidenzia') + '</span>' + (quale === 'colore' ? C.colori : C.evidenze).map(function (n) {
        return '<button type="button" class="dot ' + (quale === 'colore' ? 'tk-' : 'te-') + n + '" data-v="' + n + '" title="' + n + '" aria-label="' + n + '"></button>';
      }).join('');
    }
    // l'anteprima e gli avvisi
    function disegna() {
      clearTimeout(tmDis); tmDis = null;
      if (!document.body.contains(ta)) return;
      if (modo === 'vis') {      // il canto \u00e8 gi\u00e0 disegnato: qui gli avvisi e gli accordi
        $('#edAvv').innerHTML = C.parse(ta.value).avvisi.map(function (x) { return '<button type="button" class="avv ' + x.tipo + '" data-r="' + x.riga + '">' + esc(x.testo) + '</button>'; }).join('');
        barraAccordi();
        return;
      }
      var grezzo = ta.value.replace(/\r/g, ''), pronto = prepareBody(ta.value);
      var conv = pronto !== grezzo.replace(/\s+$/, '');      // gli accordi sopra il testo: al salvataggio vengono convertiti
      var dati = datiCantoHtml(pronto);
      $('#edpv').innerHTML = (conv ? '<div class="edconv">Gli accordi scritti sopra il testo vengono messi tra parentesi quadre quando salvi.</div>' : '') +
        '<div class="sheet">' + (dati ? '<div class="head">' + dati + '</div>' : '') + renderBodyHtml(pronto, true, function (c) { return c; }) + '</div>';
      righiQui($('#edpv'));
      $('#edAvv').innerHTML = C.parse(conv ? pronto : grezzo).avvisi.map(function (x) {
        return '<button type="button" class="avv ' + x.tipo + '"' + (conv ? '' : ' data-r="' + x.riga + '"') + '>' + (conv ? '' : 'Riga ' + x.riga + ': ') + esc(x.testo) + '</button>';
      }).join('');
      barraAccordi();
    }
    // ---- righi musicali: {rigo: ...} su una riga sua. Si scrivono e si correggono nell'editor del rigo (spartiti.js),
    // che si apre sopra questa pagina e alla fine ridà la riga scritta
    function rigoDi(riga) { var c = C.rigaCodice(riga); return c && c.def && c.def.k === 'rigo' ? c : null; }
    function righiQui(dove) {
      var fg = dove.querySelector('.sheet'); if (!fg || !$('.rigo', dove)) return;
      righiMetti(dove, { em: righiEm(fg), semitoni: 0, notazione: db.settings.notation }, function () { if (document.body.contains(dove)) righiQui(dove); });
    }
    // n = la riga del testo (da 1). come: 'cambia' = il rigo che sta su quella riga, 'qui' = un rigo nuovo al posto di
    // quella riga (vuota), 'dopo' = un rigo nuovo sotto quella riga
    function rigoEditor(n, come) {
      var S = window.Spartiti, righe = righeTa(), c = come === 'cambia' ? rigoDi(righe[n - 1]) : null, prima = righe[n - 1];
      if (!S || !S.rigoApri || !window.Rigo) { toast('Qui i righi musicali non si possono scrivere'); return; }
      if (come === 'cambia' && !c) return;
      rigoZitto();
      var meta = C.parse(ta.value).meta, titolo = $('#f_title').value.trim(), tono = $('#f_key').value.trim();
      if (!tono) { var pa = /\[([^\]]+)\]/.exec(ta.value.replace(/^[ \t]*\{\s*rigo\b[^\n]*$/gim, '')); if (pa && C.parseChord(pa[1].trim())) tono = pa[1].trim(); }
      // il tempo di un rigo nuovo: quello scritto nel canto ({tempo: 3/4}), altrimenti quello del rigo pi\u00f9 vicino (sopra, poi sotto)
      var tempo = meta.tempo || '', vicino = null, i;
      if (!c && !tempo) {
        for (i = Math.min(n, righe.length) - 1; i >= 0 && !vicino; i--) vicino = rigoDi(righe[i]);
        for (i = n; i < righe.length && !vicino; i++) vicino = rigoDi(righe[i]);
        if (vicino) { var tv = window.Rigo.leggi(vicino.val).tempo; tempo = tv[0] + '/' + tv[1]; }
      }
      S.rigoApri({ testo: c ? c.val : '', titolo: 'Rigo musicale' + (titolo ? ' \u2013 ' + titolo : ''), tono: tono, tempo: tempo, semitoni: 0,
        notazione: db.settings.notation, bpm: meta.bpm || 0,
        fatto: function (testo) {
          var riga = '{rigo: ' + testo + '}', rr = righeTa(), sotto = false;
          // la riga deve essere ancora quella di quando si e' aperto il rigo: se no si cerca, e alla peggio il rigo va in fondo
          if (rr[n - 1] !== prima) { n = rr.indexOf(prima) + 1; if (!n) { n = rr.length; come = 'dopo'; } }
          if (modo === 'vis') {
            cambiaRighe(function (r) {
              if (come === 'dopo') { r.splice(n, 0, riga); return att && att.n > n ? 1 : 0; }
              r[n - 1] = riga;
              // al posto di una riga vuota: sotto il rigo resta una riga dove continuare a scrivere (se non ci si scrive, sparisce).
              // Dopo il rigo di un'intro, di un intermezzo o di un finale quella riga comincia una parte nuova: una riga vuota la stacca
              if (come === 'qui' && att && att.n === n) {
                var su = n > 1 ? C.rigaCodice(r[n - 2]) : null, stacca = !!(su && su.def && su.def.k === 'apre' && /^(intro|intermezzo|finale)$/.test(su.def.sez));
                r.splice(n, 0, ''); if (stacca) r.splice(n, 0, '');
                att.a = att.b = 0; att.sel = -1; att.fresca = true; att.staccata = stacca; sotto = true;
                return stacca ? 2 : 1;
              }
              return 0;
            });
            if (sotto && att && att.rt) att.rt.focus();      // il cursore torna sulla riga dove si continua a scrivere
            return;
          }
          var a = inizioRiga(rr, n), b = a + (rr[n - 1] || '').length;
          if (come === 'dopo') metti(b, b, '\n' + riga, b + 1 + riga.length);
          else metti(a, b, riga, a + riga.length);
        } }).catch(function (e) { toast('Non riesco ad aprire il rigo: ' + ((e && e.message) || 'errore')); });
    }
    // il pulsante "Rigo": apre il rigo su cui sta il cursore, altrimenti ne comincia uno nuovo sotto la riga dove si sta scrivendo
    function rigoBottone() {
      var righe = righeTa(), n;
      if (modo === 'vis') {
        if (att && att.rt) { sincro(); att.a = att.rt.selectionStart; att.b = att.rt.selectionEnd; }
        n = att ? att.n : righe.length;
        rigoEditor(n, righe[n - 1] !== undefined && !righe[n - 1].trim() ? 'qui' : 'dopo');
        return;
      }
      n = rigaDi(ta.selectionStart).n;
      if (rigoDi(righe[n - 1])) rigoEditor(n, 'cambia');
      else rigoEditor(n, !righe[n - 1].trim() ? 'qui' : 'dopo');
    }
    // un tocco su un rigo disegnato (in Visuale): correggerlo, ascoltarlo, toglierlo
    function menuRigo(n, el) {
      menu([{ label: '\u270e  Correggi il rigo: note, accordi, misure\u2026', fn: function () { rigoEditor(n, 'cambia'); } },
        { label: '\u25b6  Ascolta il rigo', fn: function () { rigoAscolta(el, 0, C.parse(ta.value).meta.bpm); } },
        { label: 'Scrivi una riga sotto il rigo', fn: function () { rigaSotto(n); } },
        { label: 'Togli il rigo', danger: true, fn: function () { rigoZitto(); cambiaRighe(function (r) { r.splice(n - 1, 1); return att && n < att.n ? -1 : 0; }); } }]);
    }
    // nell'anteprima (in Testo) un tocco su un rigo lo apre: e' il rigo numero k del testo
    $('#edpv').addEventListener('click', function (e) {
      var r = e.target.closest ? e.target.closest('.rigo') : null; if (!r || modo === 'vis') return;
      var k = $$('.rigo', $('#edpv')).indexOf(r), righe = righeTa(), i;
      for (i = 0; i < righe.length; i++) if (rigoDi(righe[i]) && k-- === 0) { rigoEditor(i + 1, 'cambia'); return; }
    });
    function suBarra(sel, f) {
      var el = $(sel);
      el.addEventListener('mousedown', function (e) { if (e.target.closest('button')) e.preventDefault(); });      // il testo non perde il cursore
      el.addEventListener('click', function (e) { var b = e.target.closest('button'); if (b && !b.disabled) f(b); });
    }
    suBarra('#edParti', function (b) {
      var p = b.getAttribute('data-p'), x = b.getAttribute('data-x'), v = modo === 'vis';
      if (p) (v ? parteVis : parte)(p); else if (x === 'nota') (v ? notaVis : nota)(); else if (x === 'rip') (v ? ripetiVis : ripeti)(); else if (x === 'rigo') rigoBottone();
    });
    suBarra('#edStili', function (b) {
      var st = b.getAttribute('data-s'), x = b.getAttribute('data-x'), dd = b.getAttribute('data-d');
      if (st) (modo === 'vis' ? stileVis : stile)(st); else if (x) tavolozza(x); else if (dd && modo === 'vis') datoVis(dd); else if (dd) dato(dd, { capo: '2', tempo: '4/4', bpm: '90' }[dd]);
    });
    suBarra('#edTav', function (b) { var q = $('#edTav').getAttribute('data-q'), n = b.getAttribute('data-v'); (modo === 'vis' ? stileVis : stile)(q, q === 'evidenzia' && n === 'giallo' ? '' : n); });
    suBarra('#edAcc', function (b) {
      var c = b.getAttribute('data-c'), a = ta.selectionStart, mvq = b.getAttribute('data-mv');
      if (modo === 'vis') { if (mvq) muoviAccordo(mvq); else if (c) mettiAccordo(c); else chiediAccordo(); return; }
      metti(a, a, '[' + c + ']', c ? a + c.length + 2 : a + 1);
    });
    suBarra('.edur', function (b) { torna(b.id === 'edAnn' ? -1 : 1); });
    ta.addEventListener('input', function () { clearTimeout(tmStoria); tmStoria = setTimeout(segna, 500); cambiato(); });
    ta.addEventListener('keydown', function (e) {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      var k = String(e.key).toLowerCase();
      if (k === 'z') { e.preventDefault(); torna(e.shiftKey ? 1 : -1); }
      else if (k === 'y') { e.preventDefault(); torna(1); }
      else if (k === 'b') { e.preventDefault(); stile('grassetto'); }
      else if (k === 'i') { e.preventDefault(); stile('corsivo'); }
      else if (k === 'u') { e.preventDefault(); stile('sottolineato'); }
    });
    // un tocco su un avviso porta alla sua riga
    $('#edAvv').addEventListener('click', function (e) {
      var b = e.target.closest('button'), r = b ? +b.getAttribute('data-r') : 0;
      if (!r) return;
      var righe = ta.value.split('\n'), p = 0, i;
      if (modo === 'vis') {      // la riga dell'avviso: se e' una riga di parole diventa quella attiva, se e' un codice si va a vederla nel testo
        var mr = C.modelloRiga(righe[r - 1] || '');
        if (mr.tipo !== 'codice' && (righe[r - 1] || '').trim()) { attiva(r, 0, mr.vis.length); return; }
        mettiModo('testo'); toast('Questo si corregge qui, nel testo con i codici');
      }
      for (i = 0; i < r - 1 && i < righe.length; i++) p += righe[i].length + 1;
      ta.focus(); ta.setSelectionRange(p, p + (righe[r - 1] || '').length);
      ta.scrollTop = Math.max(0, (r - 4) * (parseFloat(getComputedStyle(ta).lineHeight) || 20));
    });
    $('#f_key').addEventListener('input', barraAccordi);
    $('#conv').onclick = function () {
      if (!C.countChordLines(ta.value)) { toast('Non ho trovato righe di soli accordi'); return; }
      segna(); ta.value = C.convertChordsOver(ta.value); segna(); cambiato(); toast('Accordi convertiti');
    };
    $('#prev').onclick = function () { $('#prev').textContent = $('#edForm').classList.toggle('nopv') ? 'Mostra anteprima' : 'Nascondi anteprima'; };
    $('#hlp').onclick = function () { $('#helpBox').classList.toggle('hidden'); };
    // ---------- la modalita' visuale: si scrive sul canto come appare ----------
    // Il testo con i codici resta quello della casella #f_body (qui nascosta) ed e' l'unico che si salva. Il canto e'
    // disegnato come nella sua pagina; la riga che si sta scrivendo ha un campo con sole le parole, sopra gli accordi
    // come etichette e, dietro il campo, le stesse parole disegnate con il loro stile (lo "specchio": nel campo le
    // lettere sono trasparenti, si vedono quelle dello specchio). Ogni tasto viene riportato nel testo con
    // C.ritoccaRiga, che tiene accordi e codici agganciati alle loro lettere; i pulsanti lavorano sullo stesso testo.
    var vis = $('#edVis'), form = $('#edForm'), modo = 'testo', att = null, ultimoHtml = null, edr = null;
    var SEGNA = '\ue000', TOCCA = 'Tocca prima una riga del canto';
    var NOMI_STILE = { grassetto: 'g', corsivo: 'c', sottolineato: 's', colore: 'col', evidenzia: 'ev' };
    var GRUPPI = [['acc', 'Accordi'], ['parti', 'Parti'], ['stile', 'Stile']];
    function righeTa() { return ta.value.split('\n'); }
    function accordiSopra(v) { return !C.hasBracketChords(v) && C.countChordLines(v) > 0; }
    function inizioRiga(righe, n) { var p = 0, i; for (i = 0; i < n - 1 && i < righe.length; i++) p += righe[i].length + 1; return p; }
    function rigaDi(p) {
      var righe = righeTa(), q = 0, i;
      for (i = 0; i < righe.length; i++) { if (p <= q + righe[i].length) return { n: i + 1, off: p - q }; q += righe[i].length + 1; }
      return { n: righe.length, off: righe[righe.length - 1].length };
    }
    // la selezione del campo riportata nel testo con i codici (per la storia e per i comandi che lavorano sul testo)
    function sincro() {
      if (modo !== 'vis' || !att || !att.rt) return;
      var ini = inizioRiga(righeTa(), att.n), a = att.rt.selectionStart, b = att.rt.selectionEnd;
      ta.setSelectionRange(ini + C.srcDi(att.m, a, true), ini + C.srcDi(att.m, b, b === a));
    }
    function segnaScritto() { sincro(); segna(); }
    // il testo da disegnare: la riga attiva, se e' vuota, conta come una riga scritta (cosi' ha il suo posto nel canto)
    function corpoVis() {
      if (!att) return ta.value;
      var righe = righeTa();
      if (att.n <= righe.length && !righe[att.n - 1].trim()) { righe[att.n - 1] = SEGNA; return righe.join('\n'); }
      return ta.value;
    }
    function rendi() {
      var corpo = corpoVis(), dati = datiCantoHtml(corpo);
      edr = { att: att ? att.n : 0, riga: null };
      return (dati ? '<div class="head">' + dati + '</div>' : '') + renderBodyHtml(corpo, true, function (c) { return c; }, edr);
    }
    function ridisegna(fuoco) {
      if (modo !== 'vis') return;
      var righe = righeTa();
      if (!att && !ta.value.trim()) att = { n: 1, a: 0, b: 0, sel: -1 };
      if (att) {
        if (att.n > righe.length) att.n = righe.length;
        if (att.n < 1) att.n = 1;
        att.m = C.modelloRiga(righe[att.n - 1]);
        att.el = att.rt = null;
        if (att.m.tipo === 'codice') att = null;      // un codice non si scrive qui: si vede per quello che fa
      }
      ultimoHtml = rendi();
      vis.innerHTML = '<button type="button" class="edfine edcima" id="edCima">+ Riga nuova in cima al canto</button><div class="sheet wrap">' + ultimoHtml +
        '</div><button type="button" class="edfine" id="edFine">+ Riga nuova in fondo al canto</button>';
      righiQui(vis);
      if (att) monta(fuoco);
      statoBarre();
    }
    // il campo della riga attiva, al posto della riga disegnata
    function monta(fuoco) {
      var el = vis.querySelector('[data-att]');
      if (!el) { att = null; return; }
      var m = att.m, num = el.getAttribute('data-num') || '';
      el.classList.add('eda');
      el.style.scrollMarginTop = ($('#edBarre').offsetHeight + 10) + 'px';      // le barre restano in alto: la riga non deve finirci sotto
      for (var su = el.parentNode; su && su !== vis; su = su.parentNode) if (su.classList && su.classList.contains('ripc')) su.classList.add('edlarga');
      if (el.classList.contains('cmt')) el.classList.add('edn');
      el.innerHTML = (num ? '<span class="ednum' + (numGrassetto() ? ' ns' : '') + '">' + esc(num) + '</span>' : '') +
        '<div class="edcampo"><div class="edmir" aria-hidden="true"></div>' +
        '<textarea class="edrt" rows="1" spellcheck="false" autocomplete="off" autocapitalize="sentences" aria-label="Riga del canto"' + (ta.value.trim() ? '' : ' placeholder="Scrivi qui la prima riga del canto"') + '></textarea>' +
        '<div class="edlay"></div></div><div class="edinl"></div>';
      att.el = el; att.rt = el.querySelector('.edrt'); att.mir = el.querySelector('.edmir'); att.lay = el.querySelector('.edlay'); att.inl = el.querySelector('.edinl');
      att.rt.value = m.vis;
      var a = Math.max(0, Math.min(att.a || 0, m.vis.length)), b = Math.max(a, Math.min(att.b === undefined ? a : att.b, m.vis.length));
      att.rt.setSelectionRange(a, b);
      specchio();
      if (fuoco) { att.rt.focus(); att.rt.setSelectionRange(a, b); if (el.scrollIntoView) el.scrollIntoView({ block: 'nearest' }); }
    }
    // i tratti della riga attiva con lo stile che hanno nel canto (anche quello aperto nelle righe sopra)
    function trattiAttiva() {
      var v = att.m.vis, out = [], mostrato = '';
      if (att.m.tipo !== 'testo' || !edr || !edr.riga || !edr.riga.segs) return [{ t: v }];
      edr.riga.segs.forEach(function (x) {
        if (x.r) x.r.forEach(function (r) { if (!r.mk && !r.nt && r.t) { out.push(r); mostrato += r.t; } });
        else if (x.t) { out.push({ t: x.t }); mostrato += x.t; }
      });
      var k = !mostrato || mostrato === SEGNA ? -1 : v.indexOf(mostrato);
      if (k < 0) return [{ t: v }];
      return [{ t: v.slice(0, k) }].concat(out, [{ t: v.slice(k + mostrato.length) }]);
    }
    function specchio() {
      var h = '';
      trattiAttiva().forEach(function (r) {
        if (!r.t) return;
        var cls = [], sty = '', dentro = esc(r.t);
        if (r.s) cls.push('ts');
        if (r.col) { if (r.col.charAt(0) === '#') sty += 'color:' + r.col + ';'; else cls.push('tk-' + r.col); }
        if (r.ev) { cls.push('te'); if (r.ev.charAt(0) === '#') sty += 'background:' + r.ev + ';'; else cls.push('te-' + r.ev); }
        // grassetto e corsivo parola per parola: poi ogni parola torna larga quanto e' nel campo (pareggia)
        if (r.g || r.c) dentro = r.t.split(/(\s+)/).map(function (w) { return !w || /^\s+$/.test(w) ? esc(w) : '<span class="mw' + (r.g ? ' tg' : '') + (r.c ? ' tc' : '') + '">' + esc(w) + '</span>'; }).join('');
        h += cls.length || sty ? '<span' + (cls.length ? ' class="' + cls.join(' ') + '"' : '') + (sty ? ' style="' + sty + '"' : '') + '>' + dentro + '</span>' : dentro;
      });
      att.mir.innerHTML = h + '<span class="edfin">\u200b</span>';
      pareggia(); etichette(); inRiga();
    }
    // Una parola in grassetto o in corsivo e' larga diversamente dalla stessa parola nel campo, e il cursore non
    // cadrebbe piu' sulle lettere: lo spazio tra le sue lettere viene ritoccato finche' le due larghezze sono uguali.
    function pareggia() {
      var ws = att.mir.querySelectorAll('.mw'), i, h = '', d = [];
      if (!ws.length) return;
      var mis = document.createElement('span');
      mis.className = 'edmis';
      for (i = 0; i < ws.length; i++) h += '<span>' + esc(ws[i].textContent) + '</span>';
      mis.innerHTML = h;
      att.mir.appendChild(mis);
      for (i = 0; i < ws.length; i++) d.push((mis.children[i].getBoundingClientRect().width - ws[i].getBoundingClientRect().width) / Math.max(1, ws[i].textContent.length));
      att.mir.removeChild(mis);
      for (i = 0; i < ws.length; i++) if (Math.abs(d[i]) > 0.003) ws[i].style.letterSpacing = d[i].toFixed(3) + 'px';
    }
    // dove sta, nello specchio, la lettera numero p: li' sopra va il suo accordo
    function puntoMir(p) {
      var w = document.createTreeWalker(att.mir, NodeFilter.SHOW_TEXT, null), nodo, fatto = 0, rg = document.createRange(), rc = null;
      while ((nodo = w.nextNode())) {
        if (nodo.parentNode.className === 'edfin') break;
        if (p < fatto + nodo.length) {
          rg.setStart(nodo, p - fatto); rg.setEnd(nodo, p - fatto + 1);
          rc = rg.getClientRects()[0] || null;
          if (!rc || (!rc.width && !rc.height)) { rg.collapse(true); rc = rg.getClientRects()[0] || null; }
          break;
        }
        fatto += nodo.length;
      }
      if (!rc) rc = att.mir.querySelector('.edfin').getBoundingClientRect();
      var base = att.mir.getBoundingClientRect();
      return { x: rc.left - base.left, y: rc.top - base.top };
    }
    // le etichette degli accordi sopra le loro lettere; due accordi vicini non si coprono
    function etichette() {
      var m = att.m, acc = [], pts = [], ws = [], i, ult = null;
      m.tok.forEach(function (t, k) { if (t.k === 'a') acc.push(k); });
      att.el.classList.toggle('ca', acc.length > 0);
      att.lay.innerHTML = acc.map(function (k) {
        var c = m.tok[k].c.trim();
        return '<button type="button" class="edch' + (k === att.sel ? ' sel' : '') + '" data-i="' + k + '" title="Tocca per spostare, cambiare o togliere questo accordo">' + (c ? esc(c) : '?') + '</button>';
      }).join('');
      var bs = att.lay.children, larg = att.mir.clientWidth;
      for (i = 0; i < acc.length; i++) { pts.push(puntoMir(m.tok[acc[i]].p)); ws.push(bs[i].offsetWidth); }
      for (i = 0; i < acc.length; i++) {
        var x = pts[i].x;
        if (ult && Math.abs(ult.y - pts[i].y) < 2 && x < ult.fine + 3) x = ult.fine + 3;
        if (x + ws[i] > larg) x = Math.max(0, larg - ws[i]);
        bs[i].style.left = x + 'px'; bs[i].style.top = pts[i].y + 'px';
        ult = { y: pts[i].y, fine: x + ws[i] };
      }
    }
    // sotto il campo: le ripetizioni e le note scritte in mezzo alla riga (gli stili si vedono gia' nelle parole)
    function inRiga() {
      var m = att.m;
      att.inl.innerHTML = m.tipo !== 'testo' ? '' : C.coppieRiga(m).map(function (x, i) {
        if (x.tipo === 'rip') return '<button type="button" class="edcp" data-i="' + i + '" title="Tocca per cambiare le volte o togliere la ripetizione">\u2016: ' + esc(m.vis.slice(x.a, x.b)) + ' :\u2016 \u00d7' + (/^\d{1,2}$/.test(x.val) && +x.val >= 2 ? +x.val : 2) + '</button>';
        if (x.tipo === 'nota') return '<button type="button" class="edcp nt" data-i="' + i + '" title="Tocca per cambiare o togliere la nota">Nota: ' + esc(x.val) + '</button>';
        return '';
      }).join('');
    }
    // Dopo una modifica: se il resto del canto non cambia aspetto si aggiorna solo la riga attiva, senza toccare il
    // campo (cosi' la tastiera del telefono non viene disturbata); altrimenti si ridisegna tutto e il cursore resta dov'era.
    function aggiorna() {
      if (modo !== 'vis') return;
      if (att && att.rt && document.body.contains(att.rt) && rendi() === ultimoHtml) { specchio(); statoBarre(); return; }
      var fuoco = !!(att && att.rt && document.activeElement === att.rt);
      if (att && att.rt) { att.a = att.rt.selectionStart; att.b = att.rt.selectionEnd; }
      ridisegna(fuoco);
    }
    // si e' scritto nel campo della riga attiva
    function scritto() {
      var rt = att.rt, nv = rt.value, cur = rt.selectionStart, m0 = att.m;
      if (nv === m0.vis) return;
      // una quadra aperta e' un accordo da scrivere (lasciata nel testo si porterebbe via tutto fino alla prossima quadra chiusa)
      if (m0.tipo === 'testo' && nv.length === m0.vis.length + 1 && nv.charAt(cur - 1) === '[' && nv.slice(0, cur - 1) + nv.slice(cur) === m0.vis) {
        rt.value = m0.vis; rt.setSelectionRange(cur - 1, cur - 1);
        chiediAccordo();
        return;
      }
      if (m0.tipo === 'nota' && nv.indexOf('\n') >= 0) {      // Invio in una nota: si continua sulla riga sotto
        rt.value = m0.vis;
        rigaSotto(att.n);
        return;
      }
      if (m0.tipo === 'nota' && /[{}]/.test(nv)) {      // in una nota le graffe non si scrivono: chiuderebbero il suo codice
        var senza = nv.slice(0, cur).replace(/[{}]/g, '').length;
        nv = nv.replace(/[{}]/g, ''); cur = senza;
        rt.value = nv; rt.setSelectionRange(cur, cur);
        if (nv === m0.vis) return;
      }
      // subito dopo un codice chiuso scrivendolo a mano ("*forte*", "[Re]") quello che si scrive va dopo il codice
      var dopo = att.dopo >= 0 && nv.length > m0.vis.length && cur - (nv.length - m0.vis.length) === att.dopo;
      att.dopo = -1;
      var m1 = C.ritoccaRiga(m0, nv, cur, dopo), src = C.sorgenteRiga(m1), righe = righeTa(), ini = inizioRiga(righe, att.n), curSrc = C.srcDi(m1, cur, false);
      if (m0.tipo === 'testo' && !nv && m0.vis.trim() && m0.tok.length) { m1 = C.modelloRiga(''); src = ''; curSrc = 0; }      // cancellate tutte le parole: non restano accordi e codici senza niente sotto
      righe[att.n - 1] = src;
      ta.value = righe.join('\n');
      clearTimeout(tmStoria); tmStoria = setTimeout(segnaScritto, 500);
      att.sel = -1;
      if (src.indexOf('\n') >= 0) { piuRighe(ini + curSrc, nv.length - m0.vis.length > 1); return; }
      if (!src.trim()) att.fresca = true;
      var m2 = m0.tipo === 'nota' ? m1 : C.modelloRiga(src);      // nella nota gli spazi in fondo restano dove si scrivono
      att.m = m2;
      if (m2.tipo === 'codice') {      // si e' scritto un codice ({coro}, {strofa: 2}...): vale, e si continua sulla riga sotto
        var n0 = att.n;
        clearTimeout(tmStoria); tmStoria = null; segna();
        att = null;
        sottoCodice(n0);
        return;
      }
      if (m2.vis !== nv) { var c2 = C.visDi(m2, curSrc); rt.value = m2.vis; rt.setSelectionRange(c2, c2); att.dopo = c2; }      // le lettere scritte hanno chiuso un accordo, un codice o un *corsivo*
      aggiorna();
      cambiato();
    }
    // nel campo e' arrivato un a capo (Invio, o piu' righe incollate): la riga e' diventata piu' righe del testo
    function piuRighe(p, incollato) {
      var v = ta.value;
      if (incollato && accordiSopra(v)) {      // incollati gli accordi sopra il testo: sulle sillabe, come al salvataggio
        clearTimeout(tmStoria); tmStoria = null;
        ta.setSelectionRange(p, p); segna();
        ta.value = C.convertChordsOver(v); ta.setSelectionRange(0, 0); segna();
        att = null; ridisegna(false); cambiato();
        toast('Gli accordi scritti sopra il testo ora stanno sulle sillabe');
        return;
      }
      var r = rigaDi(p), riga = righeTa()[r.n - 1], a = C.visDi(C.modelloRiga(riga), r.off);
      att = { n: r.n, a: a, b: a, sel: -1, fresca: !riga.trim() };
      ridisegna(true);
      cambiato();
    }
    // La riga attiva smette di esserlo. Una riga vuota aperta con Invio e lasciata vuota se ne va, con i codici rimasti
    // senza niente dentro. -> { da, quante }: le righe tolte dal testo (per chi deve rifare i conti), o null
    function attivaVuota(righe) {
      if (!att || att.n > righe.length || righe.length < 2) return false;
      var r = righe[att.n - 1], m;
      if (!r.trim()) return !!att.fresca;
      m = C.modelloRiga(r);
      return m.tipo === 'nota' && !m.vis.trim();
    }
    // la riga vuota che stacca dal rigo la riga appena aperta (tolta dal posto i): va via con lei, se sotto non c'e' subito altro testo
    function staccoDa(righe, i) { return !!(att && att.staccata && i > 0 && !righe[i - 1].trim() && (i >= righe.length || !righe[i].trim())); }
    // la riga vuota messa da "+ Riga nuova in cima" sotto la riga appena aperta (ora al posto j): va via con lei, se sopra non \u00e8
    // rimasto niente di quello che si \u00e8 scritto (una parte, un rigo)
    function staccoCima(righe, j) { return !!(att && att.cima && j >= 0 && j < righe.length - 1 && !righe[j].trim() && (j === 0 || !righe[j - 1].trim() || datoRiga(righe[j - 1]))); }
    function lascia() {
      if (!att) return null;
      if (att.rt && tmStoria) segnaScritto();
      var tolte = null, righe = righeTa(), i = att.n - 1;
      if (attivaVuota(righe)) {
        righe.splice(i, 1); tolte = { da: i + 1, quante: 1 };
        var su = i > 0 ? C.rigaCodice(righe[i - 1]) : null, giu = i < righe.length ? C.rigaCodice(righe[i]) : null;
        if (staccoDa(righe, i)) { righe.splice(i - 1, 1); tolte = { da: i, quante: 2 }; }
        else if (su && su.def && giu && giu.def && giu.def.k === 'chiude' && ((su.def.k === 'stile' && giu.def.s === su.def.s) || (su.def.k === 'rip' && giu.def.rip))) { righe.splice(i - 1, 2); tolte = { da: i, quante: 3 }; }
        else if (su && su.def && su.def.k === 'apre' && su.def.sez !== 'coro' && (i >= righe.length || !righe[i].trim() || (giu && giu.def && giu.def.k === 'apre'))) { righe.splice(i - 1, 1); tolte = { da: i, quante: 2 }; }
        if (staccoCima(righe, tolte.da - 1)) { righe.splice(tolte.da - 1, 1); tolte.quante++; }
        ta.value = righe.join('\n');
      }
      att = null;
      return tolte;
    }
    function dopoTolte(n, t) { return t && n >= t.da ? Math.max(t.da, n - t.quante) : n; }
    function attiva(n, a, b, sel) {
      n = dopoTolte(n, lascia());
      att = { n: n, a: a || 0, b: b === undefined ? (a || 0) : b, sel: sel === undefined ? -1 : sel };
      ridisegna(true);
      cambiato();
    }
    // il testo da salvare (e da confrontare per sapere se e' cambiato): senza la riga vuota appena aperta e non scritta
    function testoPulito() {
      if (modo !== 'vis' || !att) return ta.value;
      var righe = righeTa();
      if (attivaVuota(righe)) {
        var i = att.n - 1;
        righe.splice(i, 1);
        if (staccoDa(righe, i)) { righe.splice(i - 1, 1); i--; }
        if (staccoCima(righe, i)) righe.splice(i, 1);
      }
      return righe.join('\n');
    }
    // il testo di una riga disegnata, senza quello che non fa parte delle parole (accordi, numero messo da {strofa}, segni)
    function testoMostrato(el) {
      var w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null), nodo, t = '', nodi = [];
      while ((nodo = w.nextNode())) {
        var x = nodo.parentNode.closest('[data-x]'), fuori = !!(x && el.contains(x));
        nodi.push({ nodo: nodo, da: t.length, fuori: fuori });
        if (!fuori) t += nodo.nodeValue;
      }
      return { t: t, nodi: nodi };
    }
    // a quale lettera di quel testo corrisponde il punto toccato (-1: non si sa, vale la fine della riga)
    function puntoToccato(e, mostrato) {
      var nodo = null, o = 0, r, i;
      if (document.caretRangeFromPoint) { r = document.caretRangeFromPoint(e.clientX, e.clientY); if (r) { nodo = r.startContainer; o = r.startOffset; } }
      else if (document.caretPositionFromPoint) { r = document.caretPositionFromPoint(e.clientX, e.clientY); if (r) { nodo = r.offsetNode; o = r.offset; } }
      if (!nodo) return -1;
      for (i = 0; i < mostrato.nodi.length; i++) if (mostrato.nodi[i].nodo === nodo) return mostrato.nodi[i].fuori ? mostrato.nodi[i].da : mostrato.nodi[i].da + o;
      return -1;
    }
    // un tocco su una riga del canto: diventa la riga attiva, con il cursore sulla lettera toccata (o con l'accordo toccato gia' scelto)
    function tocca(el, e) {
      var n = +el.getAttribute('data-rg'), righe = righeTa();
      if (!(n >= 1 && n <= righe.length)) return;
      var m = C.modelloRiga(righe[n - 1]);
      if (m.tipo === 'codice') { if (el.classList.contains('rit')) menuRichiamo(n); else if (el.classList.contains('rigo') && rigoDi(righe[n - 1])) menuRigo(n, el); return; }
      var off = m.vis.length, sel = -1;
      if (m.tipo === 'testo' && el.classList.contains('ln')) {
        var mo = testoMostrato(el), k = Math.max(0, m.vis.indexOf(mo.t)), c = e.target.closest ? e.target.closest('.c[data-p]') : null, d;
        if (c && el.contains(c)) {
          off = Math.min(m.vis.length, k + (+c.getAttribute('data-p')));
          m.tok.forEach(function (t, i) { if (t.k === 'a' && t.p === off && (sel < 0 || t.c.trim() === c.textContent.trim())) sel = i; });
        } else if ((d = puntoToccato(e, mo)) >= 0) off = Math.min(m.vis.length, k + d);
      }
      attiva(n, off, off, sel);
      if (sel >= 0) { gruppo('acc'); barraAccordi(); }
    }
    // Cambia il testo riga per riga (f riceve le righe e le cambia, e dice di quanto si sposta la riga attiva), poi ridisegna
    function cambiaRighe(f) {
      var fuoco = !!(att && att.rt && document.activeElement === att.rt);
      if (att && att.rt) { sincro(); att.a = att.rt.selectionStart; att.b = att.rt.selectionEnd; }
      segna();
      var righe = righeTa(), sp = f(righe) || 0;
      ta.value = righe.join('\n');
      if (att) att.n += sp;
      ridisegna(fuoco);
      segnaScritto(); cambiato();
    }
    // una riga nuova, vuota, sotto la riga n: ci si scrive subito
    function rigaSotto(n) {
      n = dopoTolte(n, lascia());
      segna();
      var righe = righeTa();
      righe.splice(n, 0, ''); ta.value = righe.join('\n');
      att = { n: n + 1, a: 0, b: 0, sel: -1, fresca: true };
      ridisegna(true); segnaScritto(); cambiato();
    }
    // la prima riga sotto un codice (la scritta di una parte, un richiamo): quella che c'e', oppure una nuova
    function sottoCodice(n) {
      var righe = righeTa(), sotto = n < righe.length ? righe[n] : null;
      if (sotto !== null && sotto.trim() && C.modelloRiga(sotto).tipo !== 'codice') attiva(n + 1, 0);
      else rigaSotto(n);
    }
    // "+ Riga nuova in fondo al canto": una riga staccata da quello che c'e' (una strofa nuova)
    function inFondo() {
      lascia(); segna();
      var v = ta.value.replace(/\s+$/, '');
      ta.value = v ? v + '\n\n' : '';
      att = { n: righeTa().length, a: 0, b: 0, sel: -1, fresca: !!v };
      ridisegna(true); segnaScritto(); cambiato();
    }
    // "+ Riga nuova in cima al canto": una riga staccata sopra la prima riga del canto (sotto capotasto, tempo e velocit\u00e0,
    // se sono scritti in cima). Serve per un'intro, per un rigo, per una strofa da mettere davanti alle altre: con le frecce e
    // con Invio sopra la prima riga non si arriva. Se la riga non viene usata, la riga vuota che la stacca se ne va con lei.
    function inCima() {
      lascia();
      var righe = righeTa(), k = 0;
      while (k < righe.length && (!righe[k].trim() || datoRiga(righe[k]))) k++;
      if (k >= righe.length) { inFondo(); return; }      // nel canto ci sono solo i dati (o niente): la riga nuova \u00e8 quella in fondo
      segna();
      righe.splice(k, 0, '', '');
      ta.value = righe.join('\n');
      att = { n: k + 1, a: 0, b: 0, sel: -1, fresca: true, cima: true };
      ridisegna(true); segnaScritto(); cambiato();
    }
    function trovaScritta(n, d) {
      var righe = righeTa(), i;
      for (i = n; i >= 1 && i <= righe.length; i += d) if (righe[i - 1].trim() && C.modelloRiga(righe[i - 1]).tipo !== 'codice') return i;
      return 0;
    }
    // con le frecce da una riga scritta all'altra (le righe vuote e i codici si saltano)
    function vai(d, col) {
      var k = trovaScritta(att.n + d, d);
      if (!k) return false;
      attiva(k, Math.min(col, C.modelloRiga(righeTa()[k - 1]).vis.length));
      return true;
    }
    // Backspace all'inizio della riga (d = -1) o Canc alla fine (d = 1): la riga si unisce a quella accanto
    function unisci(d) {
      var righe = righeTa(), n = att.n, i = d < 0 ? n - 2 : n - 1;      // i = la riga di sopra delle due
      if (i < 0 || i + 1 >= righe.length) return;
      var altra = C.modelloRiga(righe[d < 0 ? i : i + 1]);
      if (att.m.tipo === 'testo' && altra.tipo === 'testo') {
        var giunta = righe[i] + righe[i + 1], punto = righe[i].length;
        sincro(); segna();
        righe.splice(i, 2, giunta); ta.value = righe.join('\n');
        att = { n: i + 1, a: C.visDi(C.modelloRiga(giunta), punto), sel: -1 }; att.b = att.a;
        ridisegna(true); segnaScritto(); cambiato();
        return;
      }
      // una riga vuota (o una nota vuota) accanto a un codice o a una nota: se ne va lei
      if (!att.m.vis.trim() && !att.m.tok.length) {
        sincro(); segna();
        righe.splice(n - 1, 1);
        if (staccoCima(righe, n - 1)) righe.splice(n - 1, 1);
        ta.value = righe.join('\n');
        att = null;
        var k = trovaScritta(d < 0 ? n - 1 : n, d);
        if (k) { att = { n: k, a: d < 0 ? C.modelloRiga(righeTa()[k - 1]).vis.length : 0, sel: -1 }; att.b = att.a; }
        ridisegna(true); segnaScritto(); cambiato();
      }
    }
    function fila(p) { return Math.round(puntoMir(p).y); }
    function tasto(e) {
      var rt = att.rt, a = rt.selectionStart, b = rt.selectionEnd, k = e.key, len = rt.value.length;
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        var q = String(k).toLowerCase();
        if (q === 'z') { e.preventDefault(); torna(e.shiftKey ? 1 : -1); }
        else if (q === 'y') { e.preventDefault(); torna(1); }
        else if (q === 'b') { e.preventDefault(); stileVis('grassetto'); }
        else if (q === 'i') { e.preventDefault(); stileVis('corsivo'); }
        else if (q === 'u') { e.preventDefault(); stileVis('sottolineato'); }
        return;
      }
      if (e.altKey || e.isComposing) return;
      if (k === 'Backspace' && a === 0 && b === 0) { e.preventDefault(); unisci(-1); }
      else if (k === 'Delete' && a === len && b === len) { e.preventDefault(); unisci(1); }
      else if (k === 'ArrowUp' && !e.shiftKey && fila(a) === fila(0)) { if (vai(-1, a)) e.preventDefault(); }
      else if (k === 'ArrowDown' && !e.shiftKey && fila(b) === fila(len)) { if (vai(1, b)) e.preventDefault(); }
      else if (k === 'ArrowLeft' && !e.shiftKey && a === 0 && b === 0) { if (vai(-1, 1e9)) e.preventDefault(); }
      else if (k === 'ArrowRight' && !e.shiftKey && a === len && b === len) { if (vai(1, 0)) e.preventDefault(); }
    }
    // La riga attiva riscritta (un accordo, uno stile, una nota in piu' o in meno): le parole di solito restano quelle
    function nuovaAttiva(src, a, b, sel) {
      var rt = att.rt;
      if (a === undefined) { a = rt.selectionStart; b = rt.selectionEnd; }
      sincro(); segna();
      var righe = righeTa();
      righe[att.n - 1] = src; ta.value = righe.join('\n');
      att.m = C.modelloRiga(src);
      att.sel = sel === undefined ? -1 : sel;
      if (rt.value !== att.m.vis) rt.value = att.m.vis;
      rt.setSelectionRange(Math.min(a, att.m.vis.length), Math.min(b, att.m.vis.length));
      aggiorna();
      segnaScritto(); cambiato();
    }
    function conTok(m, tok) { return C.sorgenteRiga({ pre: m.pre, vis: m.vis, tok: tok, post: m.post }); }
    // ----- gli accordi
    function mettiAccordo(c) {
      if (!att || !att.rt || att.m.tipo !== 'testo') { toast('Tocca prima la riga dove va l\u2019accordo'); return; }
      var m = att.m, raw = '[' + c + ']', sc = att.sel;
      if (sc >= 0 && m.tok[sc] && m.tok[sc].k === 'a') {      // c'e' un accordo scelto: gli cambia il nome
        nuovaAttiva(conTok(m, m.tok.map(function (t, k) { return k === sc ? { p: t.p, raw: raw } : t; })), undefined, undefined, sc);
        barraAccordi();
        return;
      }
      var riga = C.sorgenteRiga(m), off = C.srcDi(m, att.rt.selectionStart, true);
      nuovaAttiva(riga.slice(0, off) + raw + riga.slice(off));
    }
    function chiediAccordo() {
      if (!att || !att.rt || att.m.tipo !== 'testo') { toast('Tocca prima la riga dove va l\u2019accordo'); return; }
      var sc = att.sel >= 0 && att.m.tok[att.sel] && att.m.tok[att.sel].k === 'a' ? att.m.tok[att.sel].c.trim() : '';
      promptBox(sc ? 'Cambia l\u2019accordo' : 'Accordo da mettere', sc, 'Va bene', function (v) {
        v = v.replace(/[\[\]{}]/g, '').trim();
        if (!v || !att || !att.rt) return;
        mettiAccordo(v);
        if (att && att.rt) { att.rt.focus(); if (!sc) att.dopo = att.rt.selectionStart; }      // scritto a mano: quello che si scrive ora gli sta sotto
      });
    }
    function scegliAccordo(i) {
      att.sel = att.sel === i ? -1 : i;
      etichette(); barraAccordi();
      if (att.sel >= 0) gruppo('acc');
    }
    // l'accordo scelto: indietro e avanti di una lettera o di una parola, dove sta il cursore, via
    function muoviAccordo(come) {
      var m = att && att.m, t = m && m.tok[att.sel];
      if (!t || t.k !== 'a') return;
      var v = m.vis, p = t.p, q = p, i;
      if (come === 'ok') { att.sel = -1; etichette(); barraAccordi(); return; }
      if (come === 'via') { nuovaAttiva(conTok(m, m.tok.filter(function (x) { return x !== t; }))); barraAccordi(); return; }
      if (come === 'p') q = Math.max(0, p - 1);
      else if (come === 's') q = Math.min(v.length, p + 1);
      else if (come === 'pp') { for (i = p - 1; i > 0 && !(/\S/.test(v.charAt(i)) && /\s/.test(v.charAt(i - 1))); i--); q = Math.max(0, i); }
      else if (come === 'ss') { for (i = p + 1; i < v.length && !(/\S/.test(v.charAt(i)) && /\s/.test(v.charAt(i - 1))); i++); q = Math.min(v.length, i); }
      else if (come === 'qui') q = att.rt.selectionStart;
      if (q === p) return;
      var tok = m.tok.filter(function (x) { return x !== t; }), sel = -1;
      for (i = tok.length; i > 0 && tok[i - 1].p > q; i--);
      tok.splice(i, 0, { p: q, raw: t.raw });
      var src = conTok(m, tok);
      C.modelloRiga(src).tok.forEach(function (x, k) { if (x.k === 'a' && x.p === q && x.c === t.c) sel = k; });
      nuovaAttiva(src, undefined, undefined, sel);
      barraAccordi();
    }
    // ----- le parti, gli stili, le ripetizioni, le note, i dati sotto il titolo
    function parteVis(nome) {
      if (!att || !att.rt) { toast(TOCCA); return; }
      var a = att.rt.selectionStart, b = att.rt.selectionEnd, n = att.n, fuoco = document.activeElement === att.rt, ini, cima = att.cima;
      sincro(); segna();
      ini = inizioRiga(righeTa(), n);
      ta.setSelectionRange(ini, ini);
      var sp = parte(nome);
      if (sp === null) { att = { n: rigaDi(ta.selectionStart).n, a: 0, b: 0, sel: -1, fresca: true, cima: cima }; fuoco = true; }
      else att = { n: n + sp, a: a, b: b, sel: -1 };
      ridisegna(fuoco);
    }
    // uno stile o una ripetizione su tutta la riga attiva: i due codici su righe loro (C.avvolgiRiga)
    function avvolgiVis(K, val) {
      var fuoco = document.activeElement === att.rt, a = att.rt.selectionStart, b = att.rt.selectionEnd, fresca = att.fresca;
      sincro(); segna();
      var w = C.avvolgiRiga(corpoVis(), att.n, K, val);
      if (!w) { toast('Qui non si pu\u00f2: tocca una riga con le parole'); return; }
      var righe = w.testo.split('\n');
      if (righe[w.n - 1] === SEGNA) righe[w.n - 1] = '';
      ta.value = righe.join('\n');
      att = { n: w.n, a: a, b: b, sel: -1, fresca: fresca };
      ridisegna(fuoco); segnaScritto(); cambiato();
    }
    // Lo stile sulle lettere da a fino a b della riga, con due codici scritti nella riga: lo stesso pulsante lo toglie;
    // un altro colore sulle stesse lettere di una coppia che c'e' gia' cambia quel colore. -> la riga nuova
    function stileSu(m, a, b, nome, val) {
      var K = NOMI_STILE[nome], r = C.stileRiga(m, a, b, K, val || ''), cambia = null;
      if (!r.tolto && (K === 'col' || K === 'ev')) C.coppieRiga(m).forEach(function (x) { if (x.tipo === 'stile' && x.s === K && x.a === a && x.b === b) cambia = x; });
      if (cambia) return conTok(m, m.tok.map(function (t, k) { return k === cambia.io ? { p: t.p, raw: '{' + nome + (val ? ': ' + val : '') + '}' } : t; }));
      return C.sorgenteRiga(r.m);
    }
    // la coppia di codici (stile K, oppure una ripetizione) scritta nella riga attorno al cursore: la piu' stretta
    function coppiaAlCursore(m, a, K) {
      var q = null;
      C.coppieRiga(m).forEach(function (x) { if ((K === 'rip' ? x.tipo === 'rip' : x.tipo === 'stile' && x.s === K) && x.b > x.a && x.a <= a && x.b > a) q = x; });
      return q;
    }
    function stileVis(nome, val) {
      if (!att || !att.rt || att.m.tipo !== 'testo') { toast(TOCCA); return; }
      var K = NOMI_STILE[nome], m = att.m, a = att.rt.selectionStart, b = att.rt.selectionEnd, lun = m.vis.length;
      // senza selezione, con il cursore dentro delle parole che hanno quello stile da due codici scritti nella riga: vale per quelle parole
      var x = b === a ? coppiaAlCursore(m, a, K) : null;
      if (x && !(x.a === 0 && x.b === lun)) { nuovaAttiva(stileSu(m, x.a, x.b, nome, val), a, b); return; }
      // delle parole scelte: i due codici dentro la riga (lo stesso pulsante li toglie)
      if (b > a && !(a === 0 && b === lun)) { nuovaAttiva(stileSu(m, a, b, nome, val), a, b); return; }
      // tutta la riga: se lo stile le viene da due codici scritti dentro la riga li toglie (o ne cambia il colore), altrimenti i codici vanno su righe loro
      if (m.vis.trim() && C.coppieRiga(m).some(function (y) { return y.tipo === 'stile' && y.s === K && y.a === 0 && y.b === lun; })) { nuovaAttiva(stileSu(m, 0, lun, nome, val), a, b); return; }
      avvolgiVis(K, val || '');
    }
    function ripetiVis() {
      if (!att || !att.rt || att.m.tipo !== 'testo') { toast(TOCCA); return; }
      var m = att.m, a = att.rt.selectionStart, b = att.rt.selectionEnd;
      // il cursore dentro una ripetizione scritta nella riga, o scelte proprio le sue parole: lo stesso pulsante la toglie
      var gia = b === a ? coppiaAlCursore(m, a, 'rip') : null;
      if (b > a) C.coppieRiga(m).forEach(function (x) { if (x.tipo === 'rip' && x.a === a && x.b === b) gia = x; });
      if (gia) { nuovaAttiva(C.sorgenteRiga(C.togliCoppia(m, gia)), a, b); return; }
      if (b > a && !(a === 0 && b === m.vis.length)) {
        var riga = C.sorgenteRiga(m), sa = C.srcDi(m, a, true), sb = C.srcDi(m, b, false);
        nuovaAttiva(riga.slice(0, sa) + '{ripeti: 2}' + riga.slice(sa, sb) + '{fine_ripeti}' + riga.slice(sb), a, b);
        return;
      }
      avvolgiVis('rip', 2);
    }
    function notaVis() {
      if (!att || !att.rt) { toast(TOCCA); return; }
      var m = att.m, rt = att.rt, a = rt.selectionStart, b = rt.selectionEnd;
      if (m.tipo === 'nota') { rt.focus(); return; }
      function pulita(t) { return String(t).replace(/[{}\n]/g, ' ').replace(/\s+/g, ' ').trim(); }
      if (b > a) {      // le parole scelte diventano la nota
        var parole = pulita(m.vis.slice(a, b)), m1 = C.ritoccaRiga(m, m.vis.slice(0, a) + m.vis.slice(b), a), r1 = C.sorgenteRiga(m1), o1 = C.srcDi(m1, a, true);
        if (parole) nuovaAttiva(r1.slice(0, o1) + '{nota: ' + parole + '}' + r1.slice(o1), a, a);
        return;
      }
      promptBox('Nota per chi canta o suona', '', 'Va bene', function (v) {
        v = pulita(v);
        if (!v || !att || !att.rt) return;
        var mm = att.m;
        if (mm.tipo !== 'testo') return;
        if (!mm.vis.trim() && !mm.tok.length) nuovaAttiva('{nota: ' + v + '}', v.length, v.length);      // su una riga vuota: la nota ha una riga sua
        else if (a === 0) cambiaRighe(function (righe) { righe.splice(att.n - 1, 0, '{nota: ' + v + '}'); return 1; });      // all'inizio della riga: sulla riga sopra
        else { var riga = C.sorgenteRiga(mm), off = C.srcDi(mm, Math.min(a, mm.vis.length), true); nuovaAttiva(riga.slice(0, off) + '{nota: ' + v + '}' + riga.slice(off), a, a); }
        if (att && att.rt) att.rt.focus();
      });
    }
    function datoVis(nome) {
      var righe = righeTa(), dove = -1, val = '', i, c;
      for (i = 0; i < righe.length && dove < 0; i++) { c = C.rigaCodice(righe[i]); if (c && c.def && c.def.k === 'dato' && c.def.d === nome) { dove = i; val = c.val; } }
      var T = { capo: ['Capotasto: su quale tasto? (0 = senza)', '2', 'il capotasto'], tempo: ['Tempo del canto, per esempio 4/4', '4/4', 'il tempo'], bpm: ['Velocit\u00e0: quanti battiti al minuto?', '90', 'la velocit\u00e0'] }[nome];
      function via(r) { r.splice(dove, 1); return att && dove < att.n - 1 ? -1 : 0; }
      function chiedi() {
        promptBox(T[0], val || T[1], 'Va bene', function (v) {
          var buono = nome === 'capo' ? /^(?:\d|1[0-2])$/.test(v) : nome === 'tempo' ? /^\d{1,2}\s*\/\s*\d{1,2}$/.test(v) : (/^\d{2,3}$/.test(v) && +v >= 30 && +v <= 300);
          if (!buono) { toast(nome === 'capo' ? 'Il capotasto vuole un numero da 0 a 12' : nome === 'tempo' ? 'Il tempo si scrive cos\u00ec: 4/4' : 'La velocit\u00e0 vuole un numero da 30 a 300'); return; }
          cambiaRighe(function (r) {
            if (nome === 'capo' && v === '0') return dove >= 0 ? via(r) : 0;
            if (dove >= 0) { r[dove] = '{' + nome + ': ' + v.replace(/\s+/g, '') + '}'; return 0; }
            r.unshift('{' + nome + ': ' + v.replace(/\s+/g, '') + '}');
            return 1;
          });
        });
      }
      if (dove < 0) { chiedi(); return; }
      menu([{ label: 'Cambia ' + T[2] + ' (ora ' + val + ')\u2026', fn: chiedi }, { label: 'Togli ' + T[2], danger: true, fn: function () { cambiaRighe(via); } }]);
    }
    // ----- i menu di quello che si tocca nel canto
    function menuRip(rg, rgz) {
      var c = C.rigaCodice(righeTa()[rg - 1] || '');
      if (!c || !c.def || c.def.k !== 'rip') { toast('Questa ripetizione si cambia nella modalit\u00e0 Testo'); return; }
      function volte(k) { return function () { cambiaRighe(function (r) { r[rg - 1] = '{ripeti: ' + k + '}'; }); }; }
      menu([{ label: 'Ripeti 2 volte', fn: volte(2) }, { label: 'Ripeti 3 volte', fn: volte(3) }, { label: 'Ripeti 4 volte', fn: volte(4) },
        { label: 'Un altro numero\u2026', fn: function () { promptBox('Quante volte si ripete?', '', 'Va bene', function (v) { if (/^\d{1,2}$/.test(v) && +v >= 2) volte(+v)(); else toast('Scrivi un numero da 2 in su'); }); } },
        { label: 'Togli la ripetizione', danger: true, fn: function () {
          cambiaRighe(function (r) {
            var sp = 0;
            [rgz, rg].forEach(function (n) { var x = n ? C.rigaCodice(r[n - 1] || '') : null; if (x && x.def && (x.def.k === 'rip' || x.def.k === 'chiude')) { r.splice(n - 1, 1); if (att && n < att.n) sp--; } });
            return sp;
          });
        } }]);
    }
    function menuCoppia(i) {
      var x = C.coppieRiga(att.m)[i];
      if (!x) return;
      function riscrivi(raw) { nuovaAttiva(conTok(att.m, att.m.tok.map(function (t, k) { return k === x.io ? { p: t.p, raw: raw } : t; }))); }
      function togli() { nuovaAttiva(C.sorgenteRiga(C.togliCoppia(att.m, x))); }
      function volte(k) { return function () { riscrivi('{ripeti: ' + k + '}'); }; }
      if (x.tipo === 'rip') menu([{ label: 'Ripeti 2 volte', fn: volte(2) }, { label: 'Ripeti 3 volte', fn: volte(3) }, { label: 'Ripeti 4 volte', fn: volte(4) }, { label: 'Togli la ripetizione', danger: true, fn: togli }]);
      else if (x.tipo === 'nota') menu([{ label: 'Cambia il testo della nota\u2026', fn: function () { promptBox('Nota', x.val, 'Va bene', function (v) { v = v.replace(/[{}\n]/g, ' ').trim(); if (v && att && att.rt) riscrivi('{nota: ' + v + '}'); }); } }, { label: 'Togli la nota', danger: true, fn: togli }]);
    }
    function menuRichiamo(n) {
      menu([{ label: 'Scrivi qui sotto le righe del coro', fn: function () { sottoCodice(n); } },
        { label: 'Togli il richiamo del coro', danger: true, fn: function () { cambiaRighe(function (r) { r.splice(n - 1, 1); return att && n < att.n ? -1 : 0; }); } }]);
    }
    // dopo Annulla o Ripristina: la riga attiva e' quella dove il testo ha il cursore
    function daTesto(fuoco) {
      var r = rigaDi(ta.selectionStart), righe = righeTa(), riga = righe[r.n - 1], m = C.modelloRiga(riga);
      var separa = !riga.trim() && r.n < righe.length && !!righe[r.n].trim() && C.modelloRiga(righe[r.n]).tipo !== 'codice';      // la riga vuota che divide due strofe resta vuota
      if (m.tipo === 'codice' || separa) att = null;
      else { var a = C.visDi(m, r.off), r2 = rigaDi(ta.selectionEnd); att = { n: r.n, a: a, b: r2.n === r.n ? C.visDi(m, r2.off) : a, sel: -1 }; }
      ridisegna(fuoco);
    }
    // i pulsanti accesi: la parte dove sta la riga attiva, gli stili che ha
    function statoBarre() {
      var parteQui = '', st = {};
      if (modo === 'vis' && att && att.rt && edr && edr.riga && edr.riga.segs) {
        var bl = edr.riga.blk;
        if (bl && bl.rg) parteQui = bl.sez || (bl.type === 'chorus' ? 'coro' : 'strofa');
        (edr.riga.segs.ap || []).forEach(function (x) { if (x.k === 'st') st[x.s] = 1; else st.rip = 1; });
        if (att.m.tipo === 'testo') { var a = att.rt.selectionStart, b = att.rt.selectionEnd; C.coppieRiga(att.m).forEach(function (x) { if (x.tipo !== 'nota' && x.b > x.a && x.a <= a && x.b >= b && (b > a || x.b > a)) st[x.tipo === 'rip' ? 'rip' : x.s] = 1; }); }
      }
      $$('#edParti [data-p]').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-p') === parteQui); });
      $$('#edStili [data-s]').forEach(function (b) { b.classList.toggle('on', !!st[NOMI_STILE[b.getAttribute('data-s')]]); });
      var br = $('#edParti [data-x="rip"]');
      if (br) br.classList.toggle('on', !!st.rip);
      $$('#edFine, #edCima').forEach(function (bf) { bf.classList.toggle('hidden', !ta.value.trim()); });
    }
    // sugli schermi stretti si vede un gruppo di pulsanti alla volta: Accordi, Parti, Stile
    function gruppo(g) {
      var i = 0;
      GRUPPI.forEach(function (x, k) { if (x[0] === g) i = k; });
      $('#edBarre').setAttribute('data-g', GRUPPI[i][0]);
      $('#edGr').innerHTML = esc(GRUPPI[i][1]) + ' \u25b8';
      $('#edGr').setAttribute('data-i', i);
    }
    // da una modalita' all'altra: il testo e' lo stesso, e il cursore resta sulla stessa riga
    function mettiModo(q, apertura) {
      var fuoco = !apertura && (document.activeElement === ta || !!(att && att.rt && document.activeElement === att.rt));
      if (q === 'vis') {
        if (modo !== 'vis' && !apertura) segna();
        modo = 'vis'; form.classList.add('vis');
        var v = ta.value;
        if (!apertura && accordiSopra(v)) {      // accordi scritti sopra il testo: sulle sillabe, come al salvataggio
          ta.value = C.convertChordsOver(v); ta.setSelectionRange(0, 0);
          segna(); toast('Gli accordi scritti sopra il testo ora stanno sulle sillabe');
          att = null; ridisegna(false);
        } else if (apertura) { att = null; ridisegna(false); }
        else daTesto(fuoco);
      } else {
        if (modo === 'vis') {
          var qui = att && att.rt ? att.n : 0;
          if (qui) sincro();
          var tolte = lascia();
          if (qui && tolte) { var p2 = inizioRiga(righeTa(), dopoTolte(qui, tolte)); ta.setSelectionRange(p2, p2); }
        }
        modo = 'testo'; form.classList.remove('vis');
        att = null; vis.innerHTML = ''; ultimoHtml = null;
        if (!apertura) {
          var riga = rigaDi(ta.selectionStart).n;
          if (fuoco) ta.focus();
          ta.scrollTop = Math.max(0, (riga - 4) * (parseFloat(getComputedStyle(ta).lineHeight) || 20));
        }
      }
      $$('#edModo button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-m') === modo); });
      if (!apertura && db.settings.edModo !== modo) { db.settings.edModo = modo; save(); }
      statoBarre();
      if (!apertura) { statoStoria(); disegna(); }
    }
    vis.addEventListener('input', function (e) { if (att && e.target === att.rt) scritto(); });
    vis.addEventListener('keydown', function (e) { if (att && e.target === att.rt) tasto(e); });
    // sul telefono Backspace e Canc possono arrivare solo cosi'
    vis.addEventListener('beforeinput', function (e) {
      if (!att || e.target !== att.rt) return;
      var a = att.rt.selectionStart, b = att.rt.selectionEnd;
      if (e.inputType === 'deleteContentBackward' && a === 0 && b === 0) { e.preventDefault(); unisci(-1); }
      else if (e.inputType === 'deleteContentForward' && a === att.rt.value.length && b === a) { e.preventDefault(); unisci(1); }
    });
    ['keyup', 'mouseup', 'touchend'].forEach(function (q) { vis.addEventListener(q, function (e) { if (att && e.target === att.rt) { if (att.rt.selectionStart !== att.dopo) att.dopo = -1; setTimeout(statoBarre, 0); } }); });
    vis.addEventListener('mousedown', function (e) { if (e.target.closest('.edch, .edcp')) e.preventDefault(); });      // il campo non perde il cursore
    vis.addEventListener('click', function (e) {
      if (modo !== 'vis') return;
      var t = e.target, x;
      if (att && att.el && att.el.contains(t)) {
        if ((x = t.closest('.edch'))) scegliAccordo(+x.getAttribute('data-i'));
        else if ((x = t.closest('.edcp'))) menuCoppia(+x.getAttribute('data-i'));
        return;
      }
      if (t.closest('#edFine')) { inFondo(); return; }
      if (t.closest('#edCima')) { inCima(); return; }
      if ((x = t.closest('.ripn[data-rip]'))) { menuRip(+x.getAttribute('data-rip'), +x.getAttribute('data-rgz') || 0); return; }
      if ((x = t.closest('[data-rg]'))) { tocca(x, e); return; }
      if ((x = t.closest('.lbl')) && (x = x.closest('[data-brg]'))) sottoCodice(+x.getAttribute('data-brg'));
    });
    $('#edModo').addEventListener('mousedown', function (e) { if (e.target.closest('button')) e.preventDefault(); });
    $('#edModo').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b && b.getAttribute('data-m') !== modo) mettiModo(b.getAttribute('data-m')); });
    $('#edGr').addEventListener('mousedown', function (e) { e.preventDefault(); });
    $('#edGr').addEventListener('click', function () { gruppo(GRUPPI[((+$('#edGr').getAttribute('data-i') || 0) + 1) % GRUPPI.length][0]); });
    $('#copiaAcc').onclick = function () {
      if (modo === 'vis') lascia();
      var r = C.copiaAccordi(ta.value, window.Sillabe && window.Sillabe.sillabe);
      if (r.errore) { toast(r.errore === 'prima' ? 'Metti prima gli accordi su una strofa: poi li copio sulle altre' : 'Non ci sono altre strofe senza accordi'); if (modo === 'vis') ridisegna(false); return; }
      var a = ta.selectionStart;
      segna(); ta.value = r.testo; ta.setSelectionRange(Math.min(a, r.testo.length), Math.min(a, r.testo.length)); segna(); cambiato();
      if (modo === 'vis') ridisegna(false);
      toast('Accordi messi su ' + (r.strofe === 1 ? 'una strofa' : r.strofe + ' strofe') + ': controlla e sposta dove serve');
    };
    gruppo('acc');
    mettiModo(db.settings.edModo === 'testo' || accordiSopra(ta.value) ? 'testo' : 'vis', true);

    // uscire senza salvare: l'editor sa se qualcosa \u00e8 cambiato da quando \u00e8 stato aperto
    function fotoCampi() { return JSON.stringify([$('#f_title').value, bookSel.value, $('#f_number').value, $('#f_key').value, $('#f_author').value, $('#f_keywords').value, testoPulito().replace(/\s+$/, '')]); }
    var iniziale = fromPhoto ? null : fotoCampi();
    edAperto = { hash: location.hash, sporco: function () { return fotoCampi() !== iniziale; } };
    $('#cancel').onclick = function () { if (edSporco()) chiediUscita(function () { history.back(); }); else { edAperto = null; history.back(); } };
    $('#saveB').onclick = function () {
      var title = $('#f_title').value.trim();
      if (!title) { toast('Manca il titolo'); $('#f_title').focus(); return; }
      var target = s || { id: uid() }, eraIn = isNew ? null : (target.book || '');
      target.title = title;
      target.book = bookSel.value === '__new' ? '' : bookSel.value;
      target.number = $('#f_number').value.trim();
      target.key = $('#f_key').value.trim();
      target.author = $('#f_author').value.trim();
      target.keywords = $('#f_keywords').value.trim();
      target.body = prepareBody(testoPulito());
      target.edited = true; target.updated = Date.now();
      if (target.book && db.books.indexOf(target.book) < 0) db.books.push(target.book);
      if (isNew) { target.rev = { n: 0, f: '' }; db.songs.push(target); }
      else if (eraIn !== target.book) {
        if (target.rev && target.rev.n >= 1 && eraIn) { if (!db.revTolti) db.revTolti = {}; db.revTolti[target.id] = 1; }      // dal libro di prima l'ho tolto io
        var rvp = eraIn ? revDi('c:' + eraIn) : null; if (rvp && rvp.mia) rvp.toltiDopo = (rvp.toltiDopo || 0) + 1;
        target.rev = { n: 0, f: '' };
      }
      save(); saveNow();
      edAperto = null;
      toast('Salvato');
      if (isNew) go('song/' + encodeURIComponent(target.id), true); else history.back();
    };
    if ($('#del')) $('#del').onclick = function () {
      var vsp = s.spartito ? spartitoVoce(s) : null, suo = !!(vsp && vsp.diCanto);
      confirmBox('Eliminare il canto?', '\u201c' + esc(s.title) + '\u201d verr\u00e0 eliminato da questo dispositivo.' +
        (suo ? ' Lo spartito aggiunto a questo canto non viene eliminato: resta tra gli spartiti' + (vsp.libro ? ', nel libro \u201c' + esc(vsp.libro) + '\u201d' : '') + '.' : ''), 'Elimina', function () {
        if (suo && window.Spartiti && window.Spartiti.scollega) window.Spartiti.scollega(s.spartito, false);
        deleteSongs([s.id]);
        save(); saveNow();
        edAperto = null;
        toast('Canto eliminato');
        state.nav = null;
        go('', true);
      }, true);
    };
    disegna(); statoStoria();
  }
  function prepareBody(b) {
    b = b.replace(/\r/g, '').replace(/\s+$/, '');
    if (!C.hasBracketChords(b) && C.countChordLines(b) > 0) b = C.convertChordsOver(b);
    return b;
  }
  function deleteSongs(ids) {
    db.songs = db.songs.filter(function (x) {
      if (ids.indexOf(x.id) < 0) return true;
      if (x.bundled) db.deletedBundled.push(x.id);
      // un canto arrivato con una revisione e tolto da me non torna con la prossima; a chi crea le revisioni resta il conto
      if (x.rev && x.book) { if (!db.revTolti) db.revTolti = {}; db.revTolti[x.id] = 1; var rr = revDi('c:' + x.book); if (rr && rr.mia) rr.toltiDopo = (rr.toltiDopo || 0) + 1; }
      delete db.shift[x.id];
      return false;
    });
    db.setlist = db.setlist.filter(function (x) { return ids.indexOf(x) < 0; });
  }

  // ---------- LIBRI ----------
  function renderBooks() {
    // prima serve l'elenco degli spartiti: senza, i loro libri non si possono mettere in ordine
    if (window.Spartiti && window.Spartiti.libri && !window.Spartiti.libri()) {
      $('#app').innerHTML = '<div class="page"><div class="bar"><button class="ib" id="bk">' + ICON.back + '</button><div class="ttl">Libri</div></div><div class="list"><div class="empty">Carico\u2026</div></div></div>';
      $('#bk').onclick = function () { history.back(); };
      var poi = function () { if (location.hash.replace(/^#\/?/, '') === 'books') renderBooksList(); };
      window.Spartiti.loadIndex().then(poi, poi);
      return;
    }
    renderBooksList();
  }
  function revInRiga(k) { var t = revRiga(k, revLavoro(k) ? revContaLibro(k) : null); return t ? ' \u00b7 <span class="rvl">' + esc(t) + '</span>' : ''; }
  function renderBooksList() {
    var ord = ordineLibri(), sp = libriSpartiti() || [];
    var counts = {}; db.songs.forEach(function (s) { counts[s.book] = (counts[s.book] || 0) + 1; });
    var nSp = {}; sp.forEach(function (x) { nSp[x.libro] = x.n; });
    // i libri di spartiti si mostrano solo quando il loro elenco è arrivato
    var righe = ord.filter(function (k) { return k.slice(0, 2) === 'c:' || nSp[k.slice(2)] !== undefined; });
    $('#app').innerHTML =
      '<div class="page"><div class="bar"><button class="ib" id="bk">' + ICON.back + '</button><div class="ttl">Libri</div><button class="txtbtn" id="addB">+ Libro</button></div>' +
      '<div class="list" id="bl">' + (righe.length ? righe.map(function (k, i) {
        var b = k.slice(2), canti = k.slice(0, 2) === 'c:';
        return '<div class="item" data-k="' + esc(k) + '"><div class="num' + (canti ? numStyle(b) : ' sp' + numSp(b)) + '">' + (i + 1) + '</div><div class="main"><div class="t">' + esc(b) + '</div><div class="s">' +
          (canti ? '\u266b Canti con accordi \u00b7 ' + (counts[b] || 0) : '\ud83c\udfbc Spartiti \u00b7 ' + nSp[b]) + revInRiga(k) + '</div></div>' +
          '<button class="ib" data-up="' + i + '" aria-label="Sposta pi\u00f9 su" style="color:var(--muted)' + (i ? '' : ';visibility:hidden') + '">\u25b2</button>' +
          '<button class="ib" data-dn="' + i + '" aria-label="Sposta pi\u00f9 gi\u00f9" style="color:var(--muted)' + (i < righe.length - 1 ? '' : ';visibility:hidden') + '">\u25bc</button>' +
          '<button class="ib" data-m="' + i + '" aria-label="Colore e altro" style="color:var(--muted)">' + ICON.more + '</button></div>';
      }).join('') : '<div class="empty">Nessun libro. Tocca \u201c+ Libro\u201d.</div>') +
      '<div class="empty" style="font-size:14px">L\u2019ordine dei libri qui \u00e8 quello della pagina iniziale, degli elenchi e dei filtri: vale per i canti con accordi e per gli spartiti. Usa \u25b2 e \u25bc per spostare un libro. Per cambiare il colore di un libro tocca il quadratino con il numero. Anche un singolo canto pu\u00f2 avere un colore suo: aprilo e dal menu \u22ee scegli \u201cColore del canto\u2026\u201d (per uno spartito \u201cColore dello spartito\u2026\u201d).</div></div></div>';
    $('#bk').onclick = function () { history.back(); };
    $('#addB').onclick = function () { promptBox('Nome del nuovo libro', '', 'Crea', function (v) { if (allBooks().indexOf(v) < 0) db.books.push(v); save(); renderBooksList(); }); };
    function sposta(i, d) {
      var j = i + d; if (j < 0 || j >= righe.length) return;
      // si scambia con il libro vicino tra quelli che si vedono; gli altri restano dove sono
      var o = ordineLibri(), a = o.indexOf(righe[i]), b2 = o.indexOf(righe[j]);
      o[a] = righe[j]; o[b2] = righe[i];
      salvaOrdine(o); renderBooksList();
    }
    $$('#bl .num').forEach(function (n) { n.onclick = function (e) { e.stopPropagation(); pickColore(n.parentNode.dataset.k, renderBooksList); }; });
    $$('[data-up]').forEach(function (b) { b.onclick = function (e) { e.stopPropagation(); sposta(+b.dataset.up, -1); }; });
    $$('[data-dn]').forEach(function (b) { b.onclick = function (e) { e.stopPropagation(); sposta(+b.dataset.dn, 1); }; });
    $$('[data-m]').forEach(function (b) {
      b.onclick = function (e) {
        e.stopPropagation();
        var k = righe[+b.dataset.m], name = k.slice(2);
        if (k.slice(0, 2) === 's:') {
          var vociSp = [{ label: 'Colore del libro\u2026', fn: function () { pickColore(k, renderBooksList); } },
            { label: 'Revisione del libro\u2026', fn: function () { revisioneLibro(k); } }];
          if (window.IS_PC) vociSp.push({ label: 'Elimina tutti gli spartiti di \u201c' + name + '\u201d\u2026', danger: true, fn: function () { window.Spartiti.eliminaLibro(name, renderBooks); } });
          menu(vociSp);
          return;
        }
        menu([
          { label: 'Rinomina', fn: function () { promptBox('Nuovo nome per \u201c' + name + '\u201d', name, 'Rinomina', function (v) {
            if (v === name) return;
            var o = ordineLibri();
            if (o.indexOf('c:' + v) >= 0) o.splice(o.indexOf('c:' + name), 1); else o[o.indexOf('c:' + name)] = 'c:' + v;
            var oc = db.bookColors && db.bookColors[name]; if (oc) { setBookColor(name, ''); setBookColor(v, oc); }
            revSposta('c:' + name, 'c:' + v);
            db.songs.forEach(function (s) { if (s.book === name) { s.book = v; s.edited = true; } });
            if (db.books.indexOf(v) < 0) db.books[db.books.indexOf(name)] = v; else db.books.splice(db.books.indexOf(name), 1);
            salvaOrdine(o); renderBooksList();
          }); } },
          { label: 'Colore del libro\u2026', fn: function () { pickColore(k, renderBooksList); } },
          { label: 'Revisione del libro\u2026', fn: function () { revisioneLibro(k); } },
          { label: 'Esporta questo libro (file .canti)', fn: function () { exportBook(name); } },
          { label: '\u266a  Esporta gli spartiti aggiunti ai canti di questo libro (' + spDeiCanti(name) + ')\u2026', no: !spDeiCanti(name), fn: function () { window.Spartiti.esportaDeiCanti(name); } },
          { label: 'Elimina libro\u2026', danger: true, fn: function () {
            var n = counts[name] || 0;
            function via() { var i = db.books.indexOf(name); if (i >= 0) db.books.splice(i, 1); revVia('c:' + name); save(); renderBooksList(); }
            if (!n) { via(); return; }
            var p = modal('<h3>Eliminare \u201c' + esc(name) + '\u201d?</h3><p>Il libro contiene ' + n + ' canti.</p><div class="btns"><button class="btn" data-a="no">Annulla</button><button class="btn" data-a="keep">Elimina solo il libro (i canti restano senza libro)</button><button class="btn pri danger" data-a="all">Elimina libro e canti</button></div>', { center: true });
            p.querySelector('[data-a=no]').onclick = function () { closeModal(); };
            p.querySelector('[data-a=keep]').onclick = function () { closeModal(true); db.songs.forEach(function (s) { if (s.book === name) { s.book = ''; s.edited = true; } }); via(); };
            p.querySelector('[data-a=all]').onclick = function () { closeModal(true); deleteSongs(db.songs.filter(function (s) { return s.book === name; }).map(function (s) { return s.id; })); via(); };
          } }
        ].filter(function (v) { return !v.no; }));
      };
    });
    $$('#bl .item').forEach(function (it) { it.onclick = function () {
      var k = it.dataset.k, nome = k.slice(2);
      state.q = '';
      if (k.slice(0, 2) === 's:') { window.Spartiti.setQuery(''); window.Spartiti.setLibro(nome); go('spartiti'); return; }
      state.book = nome; state.daRiv = false; state.listScroll = 0; go('canti');
    }; });
  }

  // l'elenco dei libri che hanno una revisione, per le Impostazioni
  function revElenco() {
    var t = revTutte(), righe = Object.keys(t).filter(function (k) { return t[k] && t[k].n; }).sort().map(function (k) {
      return esc(k.slice(2)) + ' (' + (k.charAt(0) === 'c' ? 'canti con accordi' : 'spartiti') + '): revisione ' + t[k].n + (t[k].data ? ' del ' + dataIt(t[k].data) : '');
    });
    return righe.length ? righe.join('<br>') + '<br><br>' : 'Nessun libro ha ancora una revisione.<br><br>';
  }

  // ---------- IMPOSTAZIONI ----------
  function renderSettings() {
    var st = db.settings;
    $('#app').innerHTML =
      '<div class="page"><div class="bar"><button class="ib" id="bk">' + ICON.back + '</button><div class="ttl">Impostazioni</div></div>' +
      '<div class="list" style="background:var(--card)">' +
      '<div class="section">Visualizzazione</div><div style="padding:0 16px">' +
      '<div class="row"><div class="lab">Tema scuro</div>' + sw('dark', st.dark) + '</div>' +
      '<div class="row"><div class="lab">Mostra accordi</div>' + sw('showChords', st.showChords) + '</div>' +
      '<div class="row"><div class="lab">Accordi per chitarra<br><span style="font-size:12px;color:var(--muted)">sotto i canti i diagrammi con le dita</span></div>' + sw('chitarra', st.chitarra) + '</div>' +
      accRighe() +
      '<div class="row"><div class="lab">Adatta il canto allo schermo</div>' + sw('fit', st.fit) + '</div>' +
      '<div class="row"><div class="lab">Schermo sempre acceso mentre si legge un canto</div>' + sw('keepScreenOn', st.keepScreenOn) + '</div>' +
      '<div class="row"><div class="lab">Notazione accordi</div>' + seg('notation', [['orig', 'Come scritto'], ['it', 'Do Re Mi'], ['en', 'C D E']], st.notation) + '</div>' +
      '<div class="row"><div class="lab">Strumento<br><span style="font-size:12px;color:var(--muted)">per strumenti traspositori (tromba, clarinetto, sax, corno)</span></div>' + seg('instrument', [['C', 'Do'], ['Bb', 'Sib'], ['Eb', 'Mib'], ['F', 'Fa']], st.instrument) + '</div>' +
      '<div class="row"><div class="lab">Titolo del canto in alto<br><span style="font-size:12px;color:var(--muted)">nella barra, per i canti e per gli spartiti</span></div><button class="round" data-tt="-1">A\u2212</button><div style="min-width:58px;text-align:center;font-weight:700">' + titoloOra() + '%</div><button class="round" data-tt="1">A+</button></div>' +
      '<div class="row"><div class="lab">Numero della strofa in grassetto</div>' + sw('numGrassetto', numGrassetto()) + '</div>' +
      '<div class="row"><div class="lab">Coro in corsivo<br><span style="font-size:12px;color:var(--muted)">nei canti e negli spartiti, anche sotto le note</span></div>' + sw('coroCorsivo', coroCorsivo()) + '</div>' +
      '<div class="row"><div class="lab">Triangolo \u26a0 sugli spartiti da controllare<br><span style="font-size:12px;color:var(--muted)">nell\u2019elenco degli spartiti; spento, non si vede pi\u00f9 su nessuno</span></div>' + sw('triangoli', triangoli()) + '</div>' +
      '<div class="row"><div class="lab">Testo minimo leggibile<br><span style="font-size:12px;color:var(--muted)">se il canto non entra a questa grandezza, si scorre</span></div><button class="round" data-mf="-1">\u2212</button><div style="min-width:44px;text-align:center;font-weight:700">' + st.minFont + '</div><button class="round" data-mf="1">+</button></div>' +
      '</div><div class="section">Dati</div><div style="padding:0 16px" class="menu">' +
      '<button id="imp">Importa canti (PDF, immagine, .canti, .cho, .txt)</button>' +
      '<button id="exp">Esporta copia di sicurezza di tutto (.canti)</button>' +
      '<button id="clrSet">Svuota la scaletta</button>' +
      '</div><div class="section">Informazioni</div><div class="empty" style="text-align:left;padding:8px 16px 30px" id="infoVer">' + (window.IS_PC ? 'Canti e Spartiti per PC, versione ' + VERSION.replace(/^PC /, '') : 'Canti e Accordi, versione ' + VERSION) + '<br>' + db.songs.length + ' canti in ' + allBooks().length + ' libri. I canti restano solo su questo dispositivo: usa \u201cEsporta copia di sicurezza\u201d per passarli su un altro telefono o tablet.</div>' +
      '<div class="section">Revisioni dei libri</div><div class="empty" style="text-align:left;padding:8px 16px 24px" id="infoRev">' + revElenco() +
      'Per rivedere un libro e crearne la revisione: Gestisci libri, menu \u22ee del libro, \u201cRevisione del libro\u201d.</div>' +
      (window.PcCartelle ? window.PcCartelle.riga() : '') +
      '</div></div>';
    if (window.PcCartelle) window.PcCartelle.collega();
    $('#bk').onclick = function () { history.back(); };
    $$('[data-sw]').forEach(function (b) { b.onclick = function () { var k = b.dataset.sw; cambiaSw(k); if (k === 'chitarra' && db.settings.chitarra) db.settings.showChords = true; save(); applyTheme(); renderSettings(); }; });
    accCollega($('#app'));
    $$('[data-tt]').forEach(function (b) { b.onclick = function () { titoloPasso(+b.dataset.tt); renderSettings(); }; });
    $$('.seg').forEach(function (sg) { $$('button', sg).forEach(function (b) { b.onclick = function () { db.settings[sg.dataset.k] = b.dataset.v; save(); renderSettings(); }; }); });
    $$('[data-mf]').forEach(function (b) { b.onclick = function () { db.settings.minFont = Math.max(8, Math.min(30, db.settings.minFont + +b.dataset.mf)); save(); renderSettings(); }; });
    $('#imp').onclick = importFile;
    $('#exp').onclick = exportAll;
    $('#clrSet').onclick = function () { db.setlist = []; save(); toast('Scaletta svuotata'); };
  }

  // ---------- IMPORT / EXPORT ----------
  function today() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function download(name, content, mime) {
    if (A && A.outStart && window.Esporta && content.length > 400000) {
      try { window.Esporta.salva(name, content, mime, 'salva'); } catch (e) { toast(e.message); }
      return;
    }
    if (A) { A.saveFile(name, content, mime); return; }
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([content], { type: mime }));
    a.download = name; document.body.appendChild(a); a.click(); a.remove();
  }
  // ---------- FORMATO NATIVO (.canti) ----------
  // Documentato in FORMATO_CANTI.md. JSON UTF-8:
  // { "formato": "canti-accordi", "versione": 1, "tipo": "raccolta"|"copia", "libri": [{nome}], "canti": [{libro, numero, titolo, tonalita, autore, parole_chiave, testo}], "scaletta": [id] }
  var FORMAT_ID = 'canti-accordi', FORMAT_VER = 1;
  function toNative(songs, tipo) {
    var books = [];
    songs.forEach(function (s) { if (s.book && books.indexOf(s.book) < 0) books.push(s.book); });
    books.sort(function (a, b) { return bookOrder(a) - bookOrder(b); });
    var out = {
      formato: FORMAT_ID, versione: FORMAT_VER, tipo: tipo, creato_con: 'Canti e Accordi ' + VERSION, data: new Date().toISOString(),
      libri: books.map(function (b) { var o = { nome: b }; if (db.bookColors && db.bookColors[b]) o.colore = db.bookColors[b]; return o; }),
      canti: songs.map(function (s) {
        var c = { id: s.id, libro: s.book || '', numero: s.number || '', titolo: s.title, testo: s.body || '' };
        if (s.key) c.tonalita = s.key;
        if (s.author) c.autore = s.author;
        if (s.keywords) c.parole_chiave = s.keywords.split(',').map(function (k) { return k.trim(); }).filter(Boolean);
        if (spOk(s.spartito)) c.spartito = s.spartito;      // lo spartito di questo canto (il suo id tra gli spartiti)
        if (coloreCanto(s)) c.colore = s.colore;      // il colore scelto per questo canto (senza, ha quello del libro)
        if (tipo !== 'raccolta' && s.rivisto) c.rivisto = true;      // il segno "rivisto": nelle revisioni e nella copia di sicurezza
        if (tipo === 'copia' && s.rev) c.rev = s.rev;
        if (tipo === 'copia' && s.prima) c.prima = s.prima;      // la mia versione di un canto sostituito da una revisione
        return c;
      })
    };
    if (tipo === 'copia') {
      out.scaletta = db.setlist.slice();
      var rvs = revPulite(db.revisioni);      // a che revisione e' ogni libro
      if (Object.keys(rvs).length) out.revisioni = rvs;
      if (db.ordineLibri && db.ordineLibri.length) out.ordine_libri = ordineLibri();
      // i colori scelti per i libri di spartiti, per "Senza libro" e per la scaletta (quelli dei libri di canti sono in "libri")
      var cl = coloriPuliti(db.coloriLibri);
      if (Object.keys(cl).length) out.colori_libri = cl;
      // i colori scelti per i singoli spartiti (quelli dei canti di testo viaggiano con i canti)
      var cs = coloriSpPuliti(db.coloriSpartiti);
      if (Object.keys(cs).length) out.colori_spartiti = cs;
      // le posizioni scelte per gli accordi per chitarra (valgono per l'accordo, in tutti i canti)
      var cpz = chitPosPulite(db.chitPos);
      if (Object.keys(cpz).length) out.posizioni_chitarra = cpz;
      // spartiti inclusi nell'app (telefono): tonalit\u00e0 scelta, correzioni e velocit\u00e0 di ascolto, spartiti tolti dall'elenco
      if (!window.IS_PC && window.Spartiti) {
        out.spartiti_utente = window.Spartiti.perCopia ? window.Spartiti.perCopia() : (db.spartitiUtente || {});
        out.spartiti_eliminati = (db.spartitiEliminati || []).slice();
        // spartiti importati sul telefono (quelli che l'app non contiene): interi
        var imp = window.Spartiti.importatiPerCopia ? window.Spartiti.importatiPerCopia() : [];
        if (imp.length) out.spartiti_importati = imp;
      }
    }
    return out;
  }
  function fromNative(data) {
    var defBook = data.libro || (data.libri && data.libri.length === 1 ? (data.libri[0].nome || data.libri[0]) : '');
    return (data.canti || []).map(function (c) {
      var kw = c.parole_chiave;
      var o = {
        id: c.id, book: c.libro || defBook || '', number: c.numero != null ? String(c.numero) : '', title: c.titolo || 'Senza titolo',
        key: c.tonalita || '', author: c.autore || '', keywords: Array.isArray(kw) ? kw.join(', ') : (kw || ''), body: c.testo || ''
      };
      if (spOk(c.spartito)) o.spartito = c.spartito;
      if (coloreOk(c.colore)) o.colore = c.colore;
      if (c.rivisto === true) o.rivisto = true;
      var rf = revDaFile(c.rev); if (rf) o.rev = rf;
      var pr = primaDaFile(c.prima); if (pr) o.prima = pr;
      return o;
    });
  }
  function exportAll() {
    download('canti_copia_' + today() + '.canti', JSON.stringify(toNative(sortSongs(db.songs.slice()), 'copia'), null, 1), 'application/json');
  }
  function exportBook(name) {
    var songs = sortSongs(db.songs.filter(function (s) { return s.book === name; }));
    download(name.replace(/[^\w\- ]+/g, '_') + '.canti', JSON.stringify(toNative(songs, 'raccolta'), null, 1), 'application/json');
  }
  function importFile() {
    if (A) { A.openFile(); return; }
    var inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.canti,.txt,.cho,.chordpro,.chopro,.crd,.pro,.json,text/plain,application/json';
    inp.onchange = function () { var f = inp.files[0]; if (!f) return; var r = new FileReader(); r.onload = function () { window.onFileImported(f.name, r.result); }; r.readAsText(f, 'utf-8'); };
    inp.click();
  }
  // telefono: un file grosso (una copia di sicurezza con molti spartiti) arriva da Android a pezzi, non in una volta
  window.onBigFile = function (name, size) {
    var text;
    try {
      var bytes = window.Esporta.daAndroid(size);
      try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch (e) { text = new TextDecoder('windows-1252').decode(bytes); }
    } catch (e2) { toast('Impossibile leggere il file'); return; }
    window.onFileImported(name, text.replace(/^\ufeff/, ''));
  };
  // fatto: chiamata quando i canti sono stati importati davvero (serve alla cartella "Da importare" del PC)
  var dopoImporta = null;
  function importaFatto() { var f = dopoImporta; dopoImporta = null; if (f) { try { f(); } catch (e) { } } }
  window.onFileImported = function (name, text, fatto) {
    // uno spartito (MusicXML o MEI) arrivato come file: lo prende la parte degli spartiti
    if (window.Spartiti && window.Spartiti.fileXml && typeof text === 'string' && /^\s*</.test(text.slice(0, 200)) && /<score-(partwise|timewise)[\s>]|<mei[\s>]/.test(text.slice(0, 6000))) {
      window.Spartiti.fileXml(name, text, typeof fatto === 'function' ? fatto : null);
      return;
    }
    dopoImporta = typeof fatto === 'function' ? fatto : null;
    var data = null;
    try { data = JSON.parse(text); } catch (e) { data = null; }
    if (data && data.formato === FORMAT_ID) {
      if (data.versione > FORMAT_VER) toast('File creato con una versione pi\u00f9 nuova: potrebbe mancare qualcosa');
      // la revisione di un libro: ha la sua finestra, che chiede prima di sostituire i canti cambiati qui
      if (data.tipo === 'revisione' && data.revisione && typeof data.revisione === 'object') return revisioneArrivata(name, data);
      var ns = fromNative(data);
      (data.libri || []).forEach(function (b) { var n = b.nome || b; if (n && db.books.indexOf(n) < 0) db.books.push(n); if (n && b.colore && /^#[0-9a-fA-F]{6}$/.test(b.colore)) setBookColor(n, b.colore); });
      if (data.tipo === 'copia') return importBackup({ songs: ns, books: (data.libri || []).map(function (b) { return b.nome || b; }), setlist: data.scaletta || [],
        ordine: Array.isArray(data.ordine_libri) ? data.ordine_libri.filter(function (k) { return typeof k === 'string' && /^[cs]:./.test(k) && k.length < 200; }) : null,
        colori: data.colori_libri && typeof data.colori_libri === 'object' ? coloriPuliti(data.colori_libri) : null,
        coloriSp: data.colori_spartiti && typeof data.colori_spartiti === 'object' ? coloriSpPuliti(data.colori_spartiti) : null,
        chitPos: data.posizioni_chitarra && typeof data.posizioni_chitarra === 'object' && !Array.isArray(data.posizioni_chitarra) ? chitPosPulite(data.posizioni_chitarra) : null,
        revisioni: revPulite(data.revisioni),
        spartiti: spartitiDaCopia(data.spartiti_utente), importati: !window.IS_PC && Array.isArray(data.spartiti_importati) ? data.spartiti_importati : null, spartitiEliminati: !window.IS_PC && Array.isArray(data.spartiti_eliminati) ? data.spartiti_eliminati.filter(function (x) { return typeof x === 'string' && /^[a-z0-9-]+$/.test(x); }) : null });
      return importDialog(name, ns);
    }
    if (data && (Array.isArray(data) || Array.isArray(data.songs))) return importBackup(data);
    var songs = C.parseSongFile(text, {});
    if (!songs.length) { toast('Nessun canto trovato nel file'); return; }
    importDialog(name, songs);
  };
  function importDialog(name, songs, nota, libroProposto) {
    var fileBooks = songs.map(function (s) { return s.book; }).filter(function (x, i, a) { return x && a.indexOf(x) === i; });
    var missing = songs.filter(function (s) { return !s.book; }).length;
    var numbered = songs.filter(function (s) { return s.number; }).length;
    var books = allBooks();
    var defBook = state.book !== '*' && state.book !== '_set' && state.book !== '_none' ? state.book : '';
    var p = modal('<h3>Importa canti</h3><p>Da <b>' + esc(decodeURIComponent(name).split('/').pop()) + '</b>: <b>' + songs.length + '</b> canti' + (fileBooks.length ? ' (libro: ' + esc(fileBooks.join(', ')) + ')' : '') + '. Togli la spunta a quelli che non vuoi.</p>' +
      (nota ? '<p id="impnota" style="font-size:14px;color:var(--muted);margin-top:-4px">' + esc(nota) + '</p>' : '') +
      '<div style="display:flex;gap:8px;margin-bottom:6px"><button class="btn" data-sel="1" style="font-size:13px;padding:6px 10px">Tutti</button><button class="btn" data-sel="0" style="font-size:13px;padding:6px 10px">Nessuno</button><span id="selc" style="margin-left:auto;align-self:center;font-size:13px;color:var(--muted)"></span></div>' +
      '<div class="help" style="max-height:34vh;overflow:auto;margin-top:0">' + songs.map(function (s, i) {
        var skip = numbered > songs.length / 2 && !s.number; // es. pagine dell'indice
        return '<label style="display:flex;gap:10px;align-items:center;margin:0;padding:6px 0;color:var(--fg);font-size:15px"><input type="checkbox" data-i="' + i + '"' + (skip ? '' : ' checked') + ' style="width:20px;height:20px;flex:none">' + esc((s.number ? s.number + '. ' : '') + (s.title || 'Senza titolo')) + '</label>';
      }).join('') + '</div>' +
      (missing ? '<label>Libro in cui metterli</label><select id="ib">' + '<option value="">\u2014 Senza libro \u2014</option>' + books.map(function (b) { return '<option' + (b === defBook ? ' selected' : '') + '>' + esc(b) + '</option>'; }).join('') + '<option value="__new">+ Nuovo libro\u2026</option></select><input id="ibn" class="hidden" placeholder="Nome del nuovo libro" style="margin-top:8px" value="' + esc(libroProposto || '') + '">' : '') +
      '<div class="row" style="border:0;margin-top:8px"><div class="lab" style="font-size:14px">Se un canto con lo stesso titolo esiste gi\u00e0 nello stesso libro, sostituiscilo</div>' + sw('rep', true) + '</div>' +
      '<div class="btns"><button class="btn" data-a="no">Annulla</button><button class="btn pri" data-a="ok">Importa</button></div>');
    function count() { var n = $$('input[data-i]:checked', p).length; $('#selc', p).textContent = n + ' scelti'; return n; }
    count();
    $$('input[data-i]', p).forEach(function (c) { c.onchange = count; });
    $$('[data-sel]', p).forEach(function (b) { b.onclick = function () { $$('input[data-i]', p).forEach(function (c) { c.checked = b.dataset.sel === '1'; }); count(); }; });
    var ib = $('#ib', p);
    if (ib) ib.onchange = function () { $('#ibn', p).classList.toggle('hidden', ib.value !== '__new'); };
    var rep = $('[data-sw=rep]', p); rep.onclick = function () { rep.classList.toggle('on'); };
    p.querySelector('[data-a=no]').onclick = function () { closeModal(); };
    p.querySelector('[data-a=ok]').onclick = function () {
      if (!count()) { toast('Nessun canto scelto'); return; }
      var book = ib ? (ib.value === '__new' ? $('#ibn', p).value.trim() : ib.value) : '';
      var replace = rep.classList.contains('on');
      var chosen = $$('input[data-i]:checked', p).map(function (c) { return songs[+c.dataset.i]; });
      closeModal(true);
      var r = addSongs(chosen.map(function (s) { if (!s.book) s.book = book; return s; }), replace, true);
      toast(r.added + ' canti aggiunti' + (r.replaced ? ', ' + r.replaced + ' sostituiti' : ''));
      state.book = book || (fileBooks.length === 1 ? fileBooks[0] : state.book);
      state.q = '';
      showCanti();
      importaFatto();
    };
  }
  function addSongs(songs, replace, daFile) {
    var added = 0, replaced = 0;
    var key = function (s) { return (s.book || '') + '|' + norm(s.title); };
    // Si sostituiscono solo i canti che c'erano gi\u00e0 PRIMA di questa importazione, e ognuno una volta sola: due canti con lo
    // stesso titolo nello stesso file (due versioni, due "Alleluia") sono due canti, il secondo non prende il posto del primo.
    var num = function (s) { return String(s.number === undefined || s.number === null ? '' : s.number).trim(); };
    var map = {}, presi = [];
    if (replace) {
      db.songs.forEach(function (s) { var k = key(s); (map[k] = map[k] || []).push(s); });
      songs.forEach(function (s, i) {          // prima quelli che hanno anche lo stesso numero
        var l = map[key(s)] || [], j;
        for (j = 0; j < l.length; j++) if (num(l[j]) === num(s)) { presi[i] = l[j]; l.splice(j, 1); break; }
      });
      songs.forEach(function (s, i) {          // poi, con il solo titolo, quelli rimasti liberi
        var l = map[key(s)] || [];
        if (!presi[i] && l.length) presi[i] = l.shift();
      });
    }
    songs.forEach(function (s, i) {
      if (s.book && db.books.indexOf(s.book) < 0) db.books.push(s.book);
      var ex = presi[i];
      if (ex) {
        ['title', 'book', 'number', 'key', 'author', 'keywords', 'body'].forEach(function (k) { if (s[k] !== undefined) ex[k] = s[k]; });
        if (spOk(s.spartito) && !ex.spartito) ex.spartito = s.spartito;      // il mio collegamento, se c'\u00e8, resta
        if (coloreOk(s.colore) && !coloreCanto(ex)) ex.colore = s.colore;      // il colore del file solo se qui il canto non ne ha uno scelto
        if (s.rev) { ex.rev = s.rev; if (s.rivisto) ex.rivisto = true; else delete ex.rivisto; }      // da una copia di sicurezza
        if (s.prima && !ex.prima) ex.prima = s.prima;
        ex.edited = true; ex.updated = Date.now(); replaced++;
      } else {
        var n = { id: s.id && !getSong(s.id) ? s.id : uid(), title: s.title || 'Senza titolo', book: s.book || '', number: s.number || '', key: s.key || '', author: s.author || '', keywords: s.keywords || '', body: s.body || '', edited: true, updated: Date.now() };
        if (spOk(s.spartito)) n.spartito = s.spartito;
        if (coloreOk(s.colore)) n.colore = s.colore;
        if (s.rivisto) n.rivisto = true;
        // com'era appena arrivato da un file: cosi' una revisione del libro sa se poi l'ho cambiato io
        if (s.rev) n.rev = s.rev; else if (daFile) n.rev = { n: 0, f: firmaCanto(n) };
        if (s.prima) n.prima = s.prima;
        if (db.revTolti) delete db.revTolti[n.id];
        db.songs.push(n); added++;
      }
    });
    save(); saveNow();
    return { added: added, replaced: replaced };
  }
  function spartitiDaCopia(o) {
    // le modifiche agli spartiti da una copia di sicurezza: solo i campi che l'app conosce
    if (!o || typeof o !== 'object' || window.IS_PC) return null;
    var r = {};
    Object.keys(o).forEach(function (k) {
      var v = o[k]; if (!/^[a-z0-9-]+$/.test(k) || !v || typeof v !== 'object') return;
      var x = {};
      if (typeof v.tono === 'string' && v.tono.length < 8) x.tono = v.tono;
      if (typeof v.mei === 'string' && v.mei.indexOf('<mei') >= 0) { x.mei = v.mei; x.modificato = true; }
      if (typeof v.bpm === 'number' && v.bpm > 20 && v.bpm < 400) x.bpm = v.bpm;
      // strofe corrette a mano
      if (Array.isArray(v.strofe)) x.strofe = v.strofe.filter(function (y) { return y && typeof y.testo === 'string' && y.testo.trim(); }).slice(0, 80).map(function (y) { return { testo: y.testo.slice(0, 4000) }; });
      // sillabe delle altre strofe corrette a mano
      var sil = window.Spartiti && window.Spartiti.sillabePulite ? window.Spartiti.sillabePulite(v.sillabeStrofe) : null;
      if (sil) x.sillabeStrofe = sil;
      if (typeof v.controllato === 'string' && v.controllato) x.controllato = v.controllato.slice(0, 9000);      // segnato come controllato
      if (v.rivisto === true) x.rivisto = true;      // rivisto da chi cura il libro: arrivato con una revisione
      if (v.rev && typeof v.rev === 'object' && typeof v.rev.f === 'string' && v.rev.f.length < 40) x.rev = { n: revNumero(v.rev.n), f: v.rev.f, v: typeof v.rev.v === 'string' && v.rev.v.length < 40 ? v.rev.v : '' };
      if (Object.keys(x).length) r[k] = x;
    });
    return r;
  }
  function spartitiCambiati() { if (window.Spartiti && window.Spartiti.loadIndex) window.Spartiti.loadIndex(true).catch(function () { }); }
  function importBackup(data) {
    var songs = Array.isArray(data) ? data : data.songs;
    var nMod = data.spartiti ? Object.keys(data.spartiti).length : 0, nImp = data.importati ? data.importati.length : 0, SP = window.Spartiti;
    var p = modal('<h3>Copia di sicurezza</h3><p>Il file contiene <b>' + songs.length + '</b> canti' + (nMod ? (nImp ? ', ' : ' e ') + 'le tue modifiche a <b>' + nMod + '</b> spartiti' : '') + (nImp ? ' e <b>' + nImp + '</b> spartiti importati' : '') + '.</p><p>Vuoi <b>aggiungerli</b> a quelli che hai gi\u00e0, oppure <b>sostituire tutto</b> (i canti attuali vengono cancellati)?</p>' +
      '<div class="btns"><button class="btn" data-a="no">Annulla</button><button class="btn" data-a="rep">Sostituisci tutto</button><button class="btn pri" data-a="add">Aggiungi</button></div>', { center: true });
    p.querySelector('[data-a=no]').onclick = function () { closeModal(); };
    p.querySelector('[data-a=add]').onclick = function () {
      closeModal(true);
      (data.books || []).forEach(function (b) { if (db.books.indexOf(b) < 0) db.books.push(b); });
      // i colori dei libri: quelli della copia dove qui non ne è stato scelto uno
      if (data.colori) Object.keys(data.colori).forEach(function (k) { if (!coloreScelto(k)) coloreMetti(k, data.colori[k]); });
      if (data.coloriSp) coloriSpAggiungi(data.coloriSp);
      if (data.chitPos) Object.keys(data.chitPos).forEach(function (k) { var sc = chitScelte(); if (!sc[k]) sc[k] = data.chitPos[k]; });
      // le revisioni dei libri: quelle della copia dove qui il libro non ne ha una
      if (data.revisioni) Object.keys(data.revisioni).forEach(function (k) { if (!revDi(k)) revTutte()[k] = data.revisioni[k]; });
      var nSp = 0, persi = 0;
      if (data.spartiti) {
        // le modifiche agli spartiti si aggiungono dove sul telefono non ce ne sono gi\u00e0
        if (!db.spartitiUtente) db.spartitiUtente = {};
        Object.keys(data.spartiti).forEach(function (k) {
          if (db.spartitiUtente[k]) return;
          try { if (SP && SP.mettiCorrezione) SP.mettiCorrezione(k, data.spartiti[k]); else db.spartitiUtente[k] = data.spartiti[k]; nSp++; } catch (e) { persi++; }
        });
      }
      // gli spartiti importati che sul telefono non ci sono gi\u00e0
      if (data.importati && SP && SP.mettiImportato) data.importati.forEach(function (x) { try { if (x && !SP.haImportato(x.id) && SP.mettiImportato(x)) nSp++; } catch (e) { persi++; } });
      if (data.spartiti || data.importati) spartitiCambiati();
      var r = addSongs(songs, true); toast(r.added + ' canti aggiunti, ' + r.replaced + ' aggiornati' + (nSp ? ', ' + nSp + ' spartiti con le tue modifiche' : '') + (persi ? '. ' + persi + ' spartiti non salvati: memoria del telefono piena?' : '')); showCanti();
      importaFatto();
    };
    p.querySelector('[data-a=rep]').onclick = function () {
      closeModal(true);
      confirmBox('Sostituire tutto?', 'Tutti i canti attuali saranno sostituiti da quelli del file.' + (data.spartiti || data.spartitiEliminati || data.importati ? ' Anche le modifiche agli spartiti, gli spartiti importati e l\u2019elenco degli spartiti eliminati tornano come nella copia.' : ''), 'Sostituisci', function () {
        var persi = 0;
        db.songs = songs.map(function (s) { s.id = s.id || uid(); s.edited = true; return s; });
        db.books = data.books || []; db.setlist = data.setlist || []; db.shift = {};
        if (data.ordine) db.ordineLibri = data.ordine; else delete db.ordineLibri;
        if (data.colori) db.coloriLibri = data.colori;
        if (data.coloriSp) db.coloriSpartiti = data.coloriSp;
        if (data.chitPos) db.chitPos = data.chitPos;
        db.revisioni = data.revisioni || {}; db.revTolti = {}; db.revisioniSaltate = {};
        if (data.spartiti) {                                                     // solo se la copia li contiene
          if (SP && SP.mettiCorrezione) {
            SP.togliCorrezioni();
            Object.keys(data.spartiti).forEach(function (k) { try { SP.mettiCorrezione(k, data.spartiti[k]); } catch (e) { persi++; } });
          } else db.spartitiUtente = data.spartiti;
        }
        if (data.importati && SP && SP.mettiImportato) {
          SP.togliImportati();
          data.importati.forEach(function (x) { try { SP.mettiImportato(x); } catch (e) { persi++; } });
        }
        if (data.spartitiEliminati) db.spartitiEliminati = data.spartitiEliminati;
        if (data.spartiti || data.spartitiEliminati || data.importati) spartitiCambiati();
        db.deletedBundled = (window.LIBRI_INCLUSI ? window.LIBRI_INCLUSI.songs : []).map(function (s) { return s.id; }).filter(function (id) { return !getSong(id); });
        save(); saveNow(); toast('Canti sostituiti' + (persi ? '. ' + persi + ' spartiti non salvati: memoria del telefono piena?' : '')); showCanti();
        importaFatto();
      }, true);
    };
  }

  // ---------- REVISIONI DEI LIBRI (dalla PC 1.17 / 0.22) ----------
  // Chi rivede un libro segna ogni canto come "rivisto" e poi crea la revisione del libro, con numero e data: un file
  // da dare a chi usa l'app. Su ogni canto: rivisto (il segno) e rev = { n, f }, cioe' il numero dell'ultima revisione
  // vista e l'impronta di com'era il canto in quella revisione. Per ogni libro: db.revisioni['c:Nome' | 's:Nome'] =
  // { n, data, nota, mia (creata qui), lavoro (sto rivedendo questo libro), quando }. Chi riceve una revisione tiene
  // le proprie correzioni: l'app chiede prima di sostituire un canto cambiato da tutti e due.
  // rev.n = 0 vuol dire "arrivato da un file qualsiasi" (f = com'era appena importato) oppure "scritto qui" (f vuoto).
  // prima = la mia versione di un canto che una revisione ha sostituito: si rimette dal menu del canto.
  // l'impronta di un testo: serve solo a capire se un canto e' cambiato, non protegge niente
  function impronta(t) {
    t = String(t == null ? '' : t);
    var h1 = 0xdeadbeef, h2 = 0x41c6ce57, i, ch;
    for (i = 0; i < t.length; i++) { ch = t.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  }
  function numS(s) { return String(s.number === undefined || s.number === null ? '' : s.number).trim(); }
  function firmaCanto(s) {
    var kw = String(s.keywords || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean).join(', ');
    return impronta(JSON.stringify([String(s.title || '').trim(), numS(s), String(s.key || '').trim(), String(s.author || '').trim(), kw, String(s.body || '').replace(/\r/g, '').replace(/\s+$/, '')]));
  }
  function revNumero(v) { var n = typeof v === 'number' ? v : parseInt(v, 10); return n >= 1 && n <= 99999 && Math.floor(n) === n ? n : 0; }
  function dataPulita(d) { var m = /^(\d{4})-(\d\d)-(\d\d)/.exec(String(d || '')); return m ? m[1] + '-' + m[2] + '-' + m[3] : ''; }
  function dataIt(d) { var m = /^(\d{4})-(\d\d)-(\d\d)/.exec(String(d || '')); return m ? m[3] + '/' + m[2] + '/' + m[1] : ''; }
  function idPulito(v) { return typeof v === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(v) ? v : ''; }
  function storiaPulita(l) { return Array.isArray(l) ? l.map(idPulito).filter(Boolean).slice(-200) : []; }
  function revTutte() { if (!db.revisioni || typeof db.revisioni !== 'object' || Array.isArray(db.revisioni)) db.revisioni = {}; return db.revisioni; }
  function revDi(k) { var r = revTutte()[k]; return r && typeof r === 'object' ? r : null; }
  function revMetti(k, o) {
    var t = revTutte(), r = revDi(k) || {};
    Object.keys(o).forEach(function (x) { if (o[x] === undefined || o[x] === null || o[x] === false || o[x] === '') delete r[x]; else r[x] = o[x]; });
    if (Object.keys(r).length) t[k] = r; else delete t[k];
  }
  function revLavoro(k) { var r = revDi(k); return !!(r && r.lavoro); }
  function revSaltate() { if (!db.revisioniSaltate || typeof db.revisioniSaltate !== 'object') db.revisioniSaltate = {}; return db.revisioniSaltate; }
  // un libro cambia nome o viene eliminato: la sua revisione lo segue (o resta scritto fin dove era arrivato)
  function revSposta(da, a) {
    var t = revTutte();
    if (t[da] && !t[a]) t[a] = t[da];
    delete t[da];
  }
  function revVia(k) { var r = revDi(k); if (r && r.n) revSaltate()[k] = r.n; delete revTutte()[k]; }
  // le revisioni scritte in una copia di sicurezza: solo quello che l'app conosce
  function revPulite(o) {
    var out = {};
    if (o && typeof o === 'object') Object.keys(o).slice(0, 500).forEach(function (k) {
      var v = o[k]; if (!/^[cs]:.{1,80}$/.test(k) || !v || typeof v !== 'object') return;
      var r = {};
      if (revNumero(v.n)) r.n = revNumero(v.n);
      if (dataPulita(v.data)) r.data = dataPulita(v.data);
      if (typeof v.nota === 'string' && v.nota) r.nota = v.nota.slice(0, 300);
      if (v.mia === true) r.mia = true;
      if (v.lavoro === true) r.lavoro = true;
      if (typeof v.quando === 'string') r.quando = v.quando.slice(0, 40);
      if (idPulito(v.id)) r.id = v.id;
      if (storiaPulita(v.st).length) r.st = storiaPulita(v.st);
      if (Object.keys(r).length) out[k] = r;
    });
    return out;
  }
  function revDaFile(v) { return v && typeof v === 'object' && (v.n === 0 || revNumero(v.n)) && typeof v.f === 'string' && v.f.length < 40 ? { n: v.n === 0 ? 0 : revNumero(v.n), f: v.f } : null; }
  // la mia versione messa da parte, letta da una copia di sicurezza
  function primaDaFile(v) {
    if (!v || typeof v !== 'object' || typeof v.body !== 'string') return null;
    var o = { n: v.n === 0 ? 0 : revNumero(v.n), q: dataPulita(v.q) };
    ['title', 'number', 'key', 'author', 'keywords', 'body'].forEach(function (x) { o[x] = typeof v[x] === 'string' ? v[x] : ''; });
    return o;
  }
  // la revisione in arrivo continua quella che ho? Falso = e' partita da un'altra copia del libro
  function revContinua(r, info) {
    var mio = r ? idPulito(r.id) : '', suo = idPulito(info && info.id);
    if (!mio || !suo) return true;                 // non si sa
    return suo === mio || storiaPulita(info.storia).indexOf(mio) >= 0 || storiaPulita(r.st).indexOf(suo) >= 0;
  }
  // i canti che arrivano con l'app, per id
  var inclusiPerId = null;
  function cantoIncluso(id) {
    if (!inclusiPerId) { inclusiPerId = {}; ((window.LIBRI_INCLUSI || {}).songs || []).forEach(function (b) { inclusiPerId[b.id] = b; }); }
    return inclusiPerId[id] || null;
  }
  // com'era il canto quando mi e' arrivato (con una revisione, da un file, con l'app): la sua impronta.
  // undefined = non si sa (canti arrivati prima che l'app tenesse il conto)
  function revBase(l) {
    if (l.rev && typeof l.rev.f === 'string') return l.rev.f;
    var o = cantoIncluso(l.id);
    if (o) return firmaCanto(o);
    return l.bundled && !l.edited ? firmaCanto(l) : undefined;
  }
  // come si vede un canto negli elenchi: 'rivisto', 'mio' (in un libro ricevuto con una revisione: cambiato o aggiunto da me) oppure ''
  function cantoStato(s) {
    var r = s.book ? revDi('c:' + s.book) : null;
    if (r && r.n && !r.mia && !(s.rev && s.rev.n >= 1 && firmaCanto(s) === s.rev.f)) return 'mio';
    return s.rivisto ? 'rivisto' : '';
  }
  function segnoRev(stato) {
    if (stato === 'rivisto') return ' <span class="rv" title="Rivisto">\u2713</span>';
    if (stato === 'mio') return ' <span class="rv mio" title="Diverso dalla revisione del libro: lo hai cambiato o aggiunto tu">\u270e</span>';
    return '';
  }
  function segnoCanto(s) { return segnoRev(cantoStato(s)); }
  // quanti canti del libro sono rivisti e quanti sono cambiati dopo l'ultima revisione
  function contaRev(nome) {
    var l = db.songs.filter(function (s) { return s.book === nome; }), r = revDi('c:' + nome);
    return { tot: l.length, rivisti: l.filter(function (s) { return s.rivisto; }).length,
      cambiati: r && r.n ? l.filter(function (s) { return !(s.rev && s.rev.n === r.n && firmaCanto(s) === s.rev.f); }).length + (r.toltiDopo || 0) : l.length };
  }
  function rivistoMetti(s, acceso) {
    if (acceso) s.rivisto = true; else delete s.rivisto;
    s.updated = Date.now();
    var k = 'c:' + (s.book || ''), prima = revLavoro(k);
    if (acceso && s.book && !prima) revMetti(k, { lavoro: true });
    save();
    return acceso && s.book && !prima;      // vero: da adesso questo libro e' "in revisione"
  }
  // il pulsante rapido nella barra del canto: c'e' quando sto rivedendo il libro del canto
  function rivistoTasto() {
    var b = $('#rvb'), s = cur && cur.song; if (!b || !s) return;
    var si = !!(s.book && revLavoro('c:' + s.book));
    b.classList.toggle('hidden', !si);
    b.classList.toggle('on', !!s.rivisto);
    b.title = s.rivisto ? 'Rivisto: tocca per togliere il segno' : 'Segna questo canto come rivisto';
  }
  function rivistoCambia() {
    var s = cur && cur.song; if (!s) return;
    var ora = !s.rivisto, primo = rivistoMetti(s, ora);
    toast(ora ? 'Segnato come rivisto' + (primo ? ': da adesso in alto c\u2019\u00e8 il pulsante \u2713' : '') : 'Segno \u201crivisto\u201d tolto');
    drawSong();
  }
  // la riga sotto il nome del libro, nella pagina iniziale e in Gestisci libri
  function revRiga(k, conta) {
    var r = revDi(k), parti = [];
    if (r && r.n) parti.push('revisione ' + r.n + (r.data ? ' del ' + dataIt(r.data) : ''));
    if (r && r.lavoro && conta && conta.tot) parti.push('rivisti ' + conta.rivisti + ' di ' + conta.tot);
    return parti.join(' \u00b7 ');
  }
  function revContaLibro(k) {
    if (k.slice(0, 2) === 'c:') return contaRev(k.slice(2));
    return window.Spartiti && window.Spartiti.revConta ? window.Spartiti.revConta(k.slice(2)) : null;
  }
  function nomeFileRev(t) { return String(t || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').replace(/^[ .]+|[ .]+$/g, '').slice(0, 80) || 'libro'; }
  var revModo = 'condividi';        // telefono: il file della revisione si condivide (WhatsApp, posta) oppure si salva
  function suTelefono() { return !!(A && A.outStart) && !window.IS_PC; }
  // ---- la finestra del libro: a che punto e' la revisione, e il pulsante per crearne una
  function revisioneLibro(k, letto) {
    // spartiti: prima si rilegge l'elenco, cosi' i conti (rivisti, cambiati) sono quelli di adesso
    if (k.slice(0, 2) === 's:' && !letto && window.Spartiti && window.Spartiti.loadIndex) { window.Spartiti.loadIndex(true).catch(function () { }).then(function () { revisioneLibro(k, true); }); return; }
    var canti = k.slice(0, 2) === 'c:', nome = k.slice(2), r = revDi(k) || {}, c = revContaLibro(k) || { tot: 0, rivisti: 0, cambiati: 0 };
    var mancano = Math.max(0, c.tot - c.rivisti), prossima = (r.n || 0) + 1;
    var rifai = !!(r.n && r.mia && !c.cambiati);       // niente e' cambiato dopo la revisione creata qui: si puo' solo rifare il file
    var unCosa = canti ? 'un canto' : 'uno spartito';
    var ricevo = !canti && !window.IS_PC;              // le revisioni dei libri di spartiti si creano dal PC: sul telefono arrivano
    var p = modal('<h3>Revisione del libro</h3><p style="margin:-4px 0 10px"><b>' + esc(nome) + '</b> \u00b7 ' + (canti ? 'canti con accordi' : 'spartiti') + '</p>' +
      '<div class="revst">' +
      '<div><span>Revisione</span><b id="rvOra">' + (r.n ? r.n + (r.data ? ' del ' + dataIt(r.data) : '') : 'nessuna') + '</b>' + (r.n ? '<i>' + (r.mia ? 'creata qui' : 'ricevuta') + '</i>' : '') + '</div>' +
      (ricevo ? '' : '<div><span>Rivisti</span><b id="rvQuanti">' + c.rivisti + ' di ' + c.tot + '</b><i>' + (mancano ? (mancano === 1 ? 'ne manca 1' : 'ne mancano ' + mancano) : (c.tot ? 'tutti' : '')) + '</i></div>') +
      (r.n ? '<div><span>' + (ricevo ? 'Cambiati da te dopo la revisione ' : 'Cambiati dopo la revisione ') + r.n + '</span><b id="rvCamb">' + c.cambiati + '</b></div>' : '') +
      (r.nota ? '<div><span>Nota</span><i style="margin:0">' + esc(r.nota) + '</i></div>' : '') + '</div>' +
      (r.n && !r.mia && !ricevo ? '<p class="revavv" id="rvRic">La revisione ' + r.n + ' l\u2019hai ricevuta. Se ne crei una tu, mettiti d\u2019accordo con chi cura il libro: altrimenti girano due revisioni ' + prossima + ' diverse.</p>' : '') +
      (ricevo ? '<p id="rvSoloPc" style="font-size:14px;color:var(--muted)">Le revisioni dei libri di spartiti si creano con il programma per PC. Qui arrivano: apri il file che ti mandano, per esempio da WhatsApp, e l\u2019app aggiorna il libro. ' +
        'Se hai corretto uno spartito per conto tuo, l\u2019app ti chiede prima di sostituirlo.</p>'
        : '<p style="font-size:14px;color:var(--muted)">Apri ' + unCosa + ', correggilo e segnalo come rivisto dal menu \u22ee. Quando il libro \u00e8 pronto crea la revisione: ' + (canti ? 'esce un file' : 'escono i file') + ' da mandare a chi usa l\u2019app, per esempio su WhatsApp. ' +
        'Chi ' + (canti ? 'lo' : 'li') + ' apre aggiorna il libro; se ha corretto ' + unCosa + ' per conto suo, l\u2019app gli chiede prima di sostituirlo.</p>' +
        '<div class="row" style="border:0"><div class="lab" style="font-size:14px">Sto rivedendo questo libro<br><span style="font-size:12px;color:var(--muted)">in alto, ne' + (canti ? 'i canti' : 'gli spartiti') + ', c\u2019\u00e8 il pulsante \u2713 e nell\u2019elenco il filtro \u201cDa rivedere\u201d</span></div>' + sw('lav', !!r.lavoro) + '</div>') +
      '<div class="btns">' + (window.IS_PC && window.PcCartelle ? '<button class="btn" data-a="cart">Apri la cartella delle revisioni</button>' : '') +
      (mancano && c.rivisti && !ricevo ? '<button class="btn" data-a="da">Mostra i ' + mancano + ' da rivedere</button>' : '') +
      '<button class="btn' + (ricevo ? ' pri' : '') + '" data-a="no">Chiudi</button>' +
      (ricevo ? '' : '<button class="btn pri" data-a="ok"' + (c.tot ? '' : ' disabled') + '>' + (rifai ? 'Rifai ' + (canti ? 'il file' : 'i file') + ' della revisione ' + r.n : 'Crea la revisione ' + prossima + '\u2026') + '</button>') + '</div>', { center: true });
    p.id = 'revDlg';
    var lav = $('[data-sw=lav]', p);
    if (lav) lav.onclick = function () { lav.classList.toggle('on'); revMetti(k, { lavoro: lav.classList.contains('on') }); save(); if (onLibri()) renderLibriList(); else if ($('#bl')) renderBooksList(); };
    p.querySelector('[data-a=no]').onclick = function () { closeModal(); };
    var bc = p.querySelector('[data-a=cart]'); if (bc) bc.onclick = function () { revCartella(); };
    var bd = p.querySelector('[data-a=da]');
    if (bd) bd.onclick = function () {
      closeModal(true); revMetti(k, { lavoro: true }); save();
      if (canti) { state.q = ''; state.book = nome; state.daRiv = true; state.listScroll = 0; go('canti'); }
      else if (window.Spartiti && window.Spartiti.revMostra) window.Spartiti.revMostra(nome);
    };
    var bo = p.querySelector('[data-a=ok]');
    if (bo) bo.onclick = function () { closeModal(true); revCreaDialog(k, rifai ? r.n : prossima, rifai); };
  }
  function revCartella() {
    fetch('/api/apri_cartella', { method: 'POST', body: JSON.stringify({ quale: 'revisioni' }) }).then(function (x) { return x.json(); }).then(function (x) {
      toast(x.ok ? 'Cartella aperta in Esplora file' : 'La cartella \u00e8: ' + x.cartella);
    }).catch(function () { toast('Non riesco ad aprire la cartella'); });
  }
  function revCreaDialog(k, n, rifai) {
    var canti = k.slice(0, 2) === 'c:', nome = k.slice(2), r = revDi(k) || {}, c = revContaLibro(k) || { tot: 0, rivisti: 0 }, tel = suTelefono();
    var sp = !canti && window.Spartiti && window.Spartiti.revScelte ? window.Spartiti.revScelte(nome) : null;      // spartiti: che cosa mettere nel file
    var p = modal('<h3>' + (rifai ? 'Rifai ' + (canti ? 'il file' : 'i file') + ' della revisione ' + n : 'Crea la revisione ' + n) + '</h3><p style="margin:-4px 0 10px"><b>' + esc(nome) + '</b> \u00b7 ' + c.tot + (canti ? ' canti' : ' spartiti') + ', ' + c.rivisti + ' rivisti</p>' +
      (c.rivisti < c.tot && !rifai ? '<p class="revavv" id="rvMeno">' + (c.rivisti ? (c.tot - c.rivisti === 1 ? 'Uno non \u00e8 ancora segnato come rivisto' : (c.tot - c.rivisti) + ' non sono ancora segnati come rivisti') + ': entrano nella revisione lo stesso, come sono adesso.' : 'Nessuno \u00e8 ancora segnato come rivisto: la revisione si pu\u00f2 creare lo stesso, con il libro com\u2019\u00e8 adesso.') + '</p>' : '') +
      '<label>Che cosa cambia in questa revisione (facoltativo: lo legge chi la riceve)</label><input id="rvNota" maxlength="200" value="' + esc(rifai ? (r.nota || '') : '') + '"' + (rifai ? ' disabled' : '') + '>' +
      (sp ? sp.html : '') +
      (tel ? '<label>Il file</label><div class="seg" id="rvm"><button data-v="condividi">Lo condivido (WhatsApp, posta, Drive\u2026)</button><button data-v="salva">Lo salvo sul telefono</button></div>' : '') +
      '<p style="font-size:13px;color:var(--muted)">' + (canti ? 'Nel file c\u2019\u00e8 tutto il libro com\u2019\u00e8 adesso. ' : '') +
      (window.IS_PC ? (canti ? 'Il file viene salvato' : 'I file vengono salvati') + ' nella cartella Download; una copia resta nella cartella delle revisioni, dentro la cartella dei canti.' : 'Chi lo riceve lo apre con l\u2019app.') + '</p>' +
      '<div class="btns"><button class="btn" data-a="no">Annulla</button><button class="btn pri" data-a="ok">' + (rifai ? (canti ? 'Rifai il file' : 'Rifai i file') : 'Crea la revisione') + '</button></div>', { center: true });
    p.id = 'revCrea';
    var seg = $('#rvm', p);
    function mostra() { if (seg) $$('button', seg).forEach(function (b) { b.classList.toggle('on', b.dataset.v === revModo); }); }
    if (seg) $$('button', seg).forEach(function (b) { b.onclick = function () { revModo = b.dataset.v; mostra(); }; });
    mostra();
    if (sp && sp.lega) sp.lega(p);
    p.querySelector('[data-a=no]').onclick = function () { closeModal(); };
    p.querySelector('[data-a=ok]').onclick = function () {
      var nota = rifai ? (r.nota || '') : $('#rvNota', p).value.trim().slice(0, 200), quale = sp && sp.leggi ? sp.leggi(p) : null;
      closeModal(true);
      var info = { libro: nome, numero: n, data: rifai && r.data ? r.data : today(), nota: nota,
        id: rifai && idPulito(r.id) ? r.id : uid(), storia: rifai ? storiaPulita(r.st) : storiaPulita(r.st).concat(idPulito(r.id) ? [r.id] : []) };
      if (canti) revCreaCanti(info, rifai);
      else window.Spartiti.revCrea(info, { modo: revModo, quale: quale, rifai: rifai });
    };
  }
  // il libro (o la revisione) scritto nel file, com'e' adesso
  function revisioneJson(info) {
    var songs = sortSongs(db.songs.filter(function (s) { return s.book === info.libro; }));
    var out = toNative(songs, 'revisione');
    out.revisione = { libro: info.libro, numero: info.numero, data: info.data, nota: info.nota || '', canti: songs.length, rivisti: songs.filter(function (s) { return s.rivisto; }).length,
      id: info.id, storia: info.storia || [] };
    return JSON.stringify(out, null, 1);
  }
  // sul PC una copia di ogni file di revisione resta in Dati\revisioni
  function revArchivia(nome, dati, scarica) {
    if (!window.IS_PC) return Promise.resolve(null);
    return fetch('/api/revisione_salva?nome=' + encodeURIComponent(nome) + (scarica ? '&scarica=1' : ''), { method: 'POST', body: dati, headers: { 'Content-Type': 'application/octet-stream' } }).then(function (x) {
      return x.json().then(function (j) { if (!x.ok || !j.ok) throw new Error((j && j.errore) || ('errore ' + x.status)); return j; });
    });
  }
  function revFatta(k, info, rifai) {
    revMetti(k, { n: info.numero, data: info.data, nota: info.nota || '', mia: true, lavoro: true, quando: new Date().toISOString(), toltiDopo: 0,
      id: idPulito(info.id), st: storiaPulita(info.storia).length ? storiaPulita(info.storia) : null });
    delete revSaltate()[k];
    save(); saveNow();
    if (onLibri()) renderLibriList(); else if ($('#bl')) renderBooksList();
  }
  function revDetto(info, file, archivio, altro) {
    var piu = Array.isArray(file) && file.length > 1;
    var p = modal('<h3>Revisione ' + info.numero + ' ' + (altro && altro.rifai ? 'salvata di nuovo' : 'creata') + '</h3><p><b>' + esc(info.libro) + '</b>, revisione ' + info.numero + ' del ' + dataIt(info.data) + '.</p>' +
      '<p id="rvFile">' + (window.IS_PC ? (piu ? 'I file sono nella cartella Download:' : 'Il file \u00e8 nella cartella Download:') : 'Il file:') + '<br><b style="overflow-wrap:anywhere">' + (Array.isArray(file) ? file.map(esc).join('<br>') : esc(file)) + '</b></p>' +
      (altro && altro.testo ? '<p style="font-size:14px;color:var(--muted)">' + altro.testo + '</p>' : '') +
      '<p style="font-size:14px;color:var(--muted)">' + (piu ? 'Mandali a chi usa l\u2019app: chi ne apre uno aggiorna il libro. ' : 'Mandalo a chi usa l\u2019app: aprendolo aggiorna il libro. ') +
      (window.IS_PC ? (piu ? 'Sul PC basta lasciarli nei Download: il programma li trova da solo. ' : 'Sul PC basta lasciarlo nei Download: il programma lo trova da solo. ') : '') +
      (piu ? 'Per avere la revisione gi\u00e0 dentro l\u2019app di chi la installa da zero, va messa nella prossima versione dell\u2019app.</p>' : 'Per farlo trovare gi\u00e0 pronto a chi installa l\u2019app da zero, il file va messo dentro la prossima versione dell\u2019app.</p>') +
      (archivio && archivio.errore ? '<p class="revavv">La copia nella cartella delle revisioni non \u00e8 riuscita: ' + esc(archivio.errore) + '</p>' : '') +
      '<div class="btns">' + (window.IS_PC && window.PcCartelle ? '<button class="btn" data-a="cart">Apri la cartella delle revisioni</button>' : '') + '<button class="btn pri" data-a="ok">OK</button></div>', { center: true });
    p.id = 'revFatta';
    var bc = p.querySelector('[data-a=cart]'); if (bc) bc.onclick = revCartella;
    p.querySelector('[data-a=ok]').onclick = function () { closeModal(true); };
  }
  function revCreaCanti(info, rifai) {
    var k = 'c:' + info.libro, testo, nome = nomeFileRev(info.libro) + ' - revisione ' + info.numero + '.canti';
    try { testo = revisioneJson(info); } catch (e) { toast('Revisione non creata: ' + e.message); return; }
    revArchivia(nome, testo).catch(function (e) { return { errore: e.message }; }).then(function (arch) {
      try {
        if (suTelefono() && window.Esporta) window.Esporta.salva(nome, testo, 'application/octet-stream', revModo);
        else download(nome, testo, 'application/json');
      } catch (e) { toast('Non riesco a salvare il file: ' + e.message); return; }
      // da adesso ogni canto del libro ricorda com'era in questa revisione
      db.songs.forEach(function (s) { if (s.book === info.libro) s.rev = { n: info.numero, f: firmaCanto(s) }; });
      revFatta(k, info, rifai);
      revDetto(info, nome, arch, { rifai: rifai });
    });
  }
  // ---- una revisione che arriva (da un file, oppure insieme all'app)
  // Il piano: che cosa succede a ogni canto del libro. Si confrontano tre cose: il canto com'e' qui, com'era nell'ultima
  // revisione vista (l'impronta in rev.f) e com'e' nella revisione nuova.
  function revPiano(data, dest) {
    var info = data.revisione || {}, canti = fromNative(data);
    var miei = db.songs.filter(function (s) { return s.book === dest; });
    var preso = {}, perId = {}, perNT = {}, perT = {}, perN = {}, coppie = [];
    function nt(s) { return numS(s) + '|' + norm(s.title); }
    function metti(m, kk, s) { (m[kk] = m[kk] || []).push(s); }
    miei.forEach(function (s) { perId[s.id] = s; metti(perNT, nt(s), s); metti(perT, norm(s.title), s); if (numS(s)) metti(perN, numS(s), s); });
    function liberi(l) { return (l || []).filter(function (x) { return !preso[x.id]; }); }
    function lega(i, l) { coppie[i] = l; preso[l.id] = 1; }
    // lo stesso canto: stesso id; poi stesso numero e titolo; poi stesso titolo o stesso numero, quando non ci si puo' sbagliare
    canti.forEach(function (c, i) { var l = c.id && perId[c.id]; if (l && !preso[l.id]) lega(i, l); });
    canti.forEach(function (c, i) { if (coppie[i]) return; var l = liberi(perNT[nt(c)])[0]; if (l) lega(i, l); });
    [[function (c) { return norm(c.title); }, perT], [function (c) { return numS(c); }, perN]].forEach(function (giro) {
      var chi = giro[0], mappa = giro[1], dalFile = {};
      canti.forEach(function (c, i) { if (!coppie[i] && chi(c)) metti(dalFile, chi(c), i); });
      Object.keys(dalFile).forEach(function (kk) { var ls = liberi(mappa[kk]); if (dalFile[kk].length === 1 && ls.length === 1) lega(dalFile[kk][0], ls[0]); });
    });
    var nuovoLibro = !miei.length && allBooks().indexOf(dest) < 0;
    var tolti = nuovoLibro ? {} : (db.revTolti || {});      // i canti di questo libro che avevo eliminato io
    var p = { k: 'c:' + dest, libro: dest, n: revNumero(info.numero), info: info, loc: revDi('c:' + dest), nuovoLibro: nuovoLibro,
      uguali: [], aggiorna: [], nuovi: [], conflitti: [], tenuti: [], tolti: [], eliminatiDaMe: 0, soloMiei: 0, tot: canti.length };
    canti.forEach(function (c, i) {
      var l = coppie[i];
      if (!l) { if (c.id && tolti[c.id]) p.eliminatiDaMe++; else p.nuovi.push(c); return; }
      var fR = firmaCanto(c), fL = firmaCanto(l), base = revBase(l);
      if (fL === fR) p.uguali.push({ l: l, c: c });
      else if (base === undefined) p.conflitti.push({ l: l, c: c, incerto: true });      // non si sa se l'ho cambiato io: si chiede
      else if (base === fL) p.aggiorna.push({ l: l, c: c });           // qui non l'ho toccato: prendo la revisione
      else if (base === fR) p.tenuti.push({ l: l, c: c });             // l'ho cambiato io e nella revisione non e' cambiato: resta il mio
      else p.conflitti.push({ l: l, c: c });                           // cambiato da tutti e due: si chiede
    });
    miei.forEach(function (s) {
      if (preso[s.id]) return;
      // un canto che la revisione non ha piu': si toglie solo se arrivava da una revisione (o dall'app) e non l'ho toccato
      var o = cantoIncluso(s.id), com = s.rev ? (s.rev.n >= 1 ? s.rev.f : null) : (o ? firmaCanto(o) : null);
      if (com !== null && firmaCanto(s) === com) p.tolti.push(s); else p.soloMiei++;
    });
    // tanti canti da togliere: forse non e' lo stesso libro, e allora la spunta non e' gia' messa
    p.toltiSicuri = p.tolti.length <= Math.max(2, Math.round(miei.length * 0.15));
    p.continua = revContinua(p.loc, info);
    return p;
  }
  // la mia versione di un canto, messa da parte quando una revisione la sostituisce
  function primaTieni(l, n) { l.prima = { n: n, q: today(), title: l.title || '', number: numS(l), key: l.key || '', author: l.author || '', keywords: l.keywords || '', body: l.body || '' }; }
  function primaVoci(s) {
    return s.prima ? [{ label: 'La mia versione di prima' + (s.prima.n ? ' (sostituita dalla revisione ' + s.prima.n + ')' : '') + '\u2026', fn: function () { primaMostra(s); } }] : [];
  }
  function primaMostra(s) {
    var v = s.prima; if (!v) return;
    var p = modal('<h3>La tua versione di prima</h3><p>' + (v.n ? 'La revisione ' + v.n + ' del libro ha sostituito questo canto' + (v.q ? ' il ' + dataIt(v.q) : '') + '. ' : '') + 'La versione che avevi tu \u00e8 rimasta da parte:</p>' +
      '<div class="help" id="primaT" style="max-height:34vh;overflow:auto;white-space:pre-wrap;font-size:13px;margin-top:0">' + esc((v.number ? v.number + '. ' : '') + (v.title || '') + (v.key ? '   (' + v.key + ')' : '') + '\n\n' + v.body) + '</div>' +
      '<p style="font-size:13px;color:var(--muted)">Se la rimetti, il canto torna come lo avevi tu; la versione della revisione si pu\u00f2 riprendere aprendo di nuovo il file della revisione.</p>' +
      '<div class="btns"><button class="btn" data-a="via">Non mi serve pi\u00f9</button><button class="btn" data-a="no">Chiudi</button><button class="btn pri" data-a="ok">Rimetti la mia versione</button></div>', { center: true });
    p.id = 'primaDlg'; p.classList.add('largo');
    p.querySelector('[data-a=no]').onclick = function () { closeModal(); };
    p.querySelector('[data-a=via]').onclick = function () { closeModal(true); delete s.prima; save(); toast('Versione di prima eliminata'); };
    p.querySelector('[data-a=ok]').onclick = function () {
      closeModal(true);
      ['title', 'number', 'key', 'author', 'keywords', 'body'].forEach(function (x) { s[x] = v[x] || ''; });
      if (!s.title) s.title = 'Senza titolo';
      delete s.prima; delete s.rivisto; s.edited = true; s.updated = Date.now();
      save(); saveNow();
      toast('Il canto \u00e8 tornato come lo avevi tu');
      if (cur && cur.song === s) route();
    };
  }
  // prendi = { id: true } per i canti "da chiedere" da sostituire; togli = via i canti che la revisione non ha piu';
  // anche = sostituisci pure quelli cambiati da me che nella revisione non sono cambiati
  function revApplica(p, prendi, togli, anche) {
    var ora = Date.now(), n = p.n, fatti = { aggiornati: 0, nuovi: 0, tenuti: 0, tolti: 0, daParte: 0 };
    // il colore non fa parte del contenuto: quello della revisione vale dove qui il canto non ne ha uno scelto, in ogni caso
    function colore(l, c) { if (coloreOk(c.colore) && !coloreCanto(l)) l.colore = c.colore; }
    function metti(l, c, mio) {
      if (mio) { primaTieni(l, n); fatti.daParte++; }
      colore(l, c);
      ['title', 'number', 'key', 'author', 'keywords', 'body'].forEach(function (x) { l[x] = c[x] === undefined || c[x] === null ? '' : c[x]; });
      l.book = p.libro;
      if (spOk(c.spartito) && !l.spartito) l.spartito = c.spartito;
      if (c.rivisto) l.rivisto = true; else delete l.rivisto;
      l.rev = { n: n, f: firmaCanto(l) }; l.edited = true; l.updated = ora;
    }
    function resta(l, c) { l.rev = { n: n, f: firmaCanto(c) }; delete l.rivisto; l.edited = true; colore(l, c); fatti.tenuti++; }      // resta il mio: ricordo quale versione ho visto
    p.aggiorna.forEach(function (x) { metti(x.l, x.c, false); fatti.aggiornati++; });
    p.uguali.forEach(function (x) { if (x.c.rivisto) x.l.rivisto = true; else delete x.l.rivisto; x.l.rev = { n: n, f: firmaCanto(x.l) }; x.l.edited = true; colore(x.l, x.c); });
    p.conflitti.forEach(function (x) { if (prendi && prendi[x.l.id]) { metti(x.l, x.c, true); fatti.aggiornati++; } else resta(x.l, x.c); });
    p.tenuti.forEach(function (x) { if (anche) { metti(x.l, x.c, true); fatti.aggiornati++; } else resta(x.l, x.c); });
    if (db.books.indexOf(p.libro) < 0) db.books.push(p.libro);
    p.nuovi.forEach(function (c) {
      var s = { id: c.id && !getSong(c.id) ? c.id : uid(), title: c.title || 'Senza titolo', book: p.libro, number: c.number || '', key: c.key || '', author: c.author || '', keywords: c.keywords || '', body: c.body || '', edited: true, updated: ora };
      if (spOk(c.spartito)) s.spartito = c.spartito;
      if (c.rivisto) s.rivisto = true;
      if (coloreOk(c.colore)) s.colore = c.colore;
      s.rev = { n: n, f: firmaCanto(s) };
      if (db.revTolti) delete db.revTolti[s.id];
      db.songs.push(s); fatti.nuovi++;
    });
    if (togli && p.tolti.length) {
      deleteSongs(p.tolti.map(function (s) { return s.id; })); fatti.tolti = p.tolti.length;
      p.tolti.forEach(function (s) { if (db.revTolti) delete db.revTolti[s.id]; });      // li ha tolti la revisione, non io
    }
    revMetti(p.k, { n: n, data: dataPulita(p.info.data), nota: String(p.info.nota || '').slice(0, 300), mia: false, quando: new Date().toISOString(), toltiDopo: 0,
      id: idPulito(p.info.id), st: storiaPulita(p.info.storia).length ? storiaPulita(p.info.storia) : null });
    delete revSaltate()[p.k];
    save(); saveNow();
    return fatti;
  }
  function plurale(n, uno, tanti) { return n === 1 ? uno : n + ' ' + tanti; }
  // La finestra di una revisione in arrivo, uguale per i canti con accordi e per gli spartiti.
  // o = { libro, tipo, n, data, nota, attuale ({n, data} oppure null), nuovoLibro, righe: [testo],
  //       conflitti: [{ id, t, incerto }] (incerto = non si sa se l'ho cambiato io), tenuti: quanti restano miei senza chiedere,
  //       tolti: [{ t }], toltiSicuri, cosa: ['canto', 'canti'], inclusa (arriva con l'app), altra (non continua la mia revisione),
  //       rete (la mia versione resta da parte), incertiSpunta, altri: html in piu', ok: function (prendi, togli, anche), no: function (maiPiu),
  //       dopo: il libro e' gia' stato aggiornato e resta solo da decidere per quelli dell'elenco (spartiti: la finestra
  //       arriva dopo il primo giro; "no" allora vuol dire "non sostituire niente") }
  function revFinestra(o) {
    var cosa = o.cosa || ['canto', 'canti'], esse = /^(s[^aeiou]|z|gn|ps|x)/.test(cosa[0]), uno = esse ? 'Uno ' : 'Un ', il = esse ? 'lo ' : 'il ', i = esse ? 'gli ' : 'i ';
    var vecchia = !!(o.attuale && o.attuale.n >= o.n), nt = o.tolti.length, ten = o.tenuti || 0, miei = [], incerti = [];
    o.conflitti.forEach(function (c, k) { (c.incerto ? incerti : miei).push(k); });
    var nm = miei.length, ni = incerti.length, nc = nm + ni;
    function lista(ind, spunta) {
      return '<div class="help" style="max-height:22vh;overflow:auto;margin-top:0">' + ind.map(function (k) {
        return '<label style="display:flex;gap:10px;align-items:center;margin:0;padding:6px 0;color:var(--fg);font-size:15px"><input type="checkbox" data-c="' + k + '"' + (spunta ? ' checked' : '') + ' style="width:20px;height:20px;flex:none">' + esc(o.conflitti[k].t) + '</label>';
      }).join('') + '</div>';
    }
    var p = modal('<h3>' + (o.dopo ? cosa[1].charAt(0).toUpperCase() + cosa[1].slice(1) + ' cambiati da te' : o.inclusa ? 'Revisione arrivata con l\u2019app' : 'Revisione di un libro') + '</h3>' +
      '<p style="margin:-4px 0 8px"><b>' + esc(o.libro) + '</b>, revisione <b>' + o.n + '</b>' + (o.data ? ' del ' + dataIt(o.data) : '') + ' \u00b7 ' + esc(o.tipo) + '</p>' +
      (o.nota ? '<p class="revnota">' + esc(o.nota) + '</p>' : '') +
      (o.dopo ? '<p id="revDopo" style="font-size:14px;color:var(--muted)">Il libro \u00e8 stato aggiornato:</p>' : '<p id="revOra" style="font-size:14px;color:var(--muted)">' + (o.nuovoLibro ? 'Questo libro qui non c\u2019\u00e8 ancora: viene aggiunto.' : o.attuale && o.attuale.n ? 'Tu hai la revisione ' + o.attuale.n + (o.attuale.data ? ' del ' + dataIt(o.attuale.data) : '') + '.' : 'Il tuo libro non ha ancora una revisione.') + '</p>') +
      (vecchia ? '<p class="revavv" id="revVecchia">Questa revisione non \u00e8 pi\u00f9 nuova della tua. Puoi applicarla lo stesso: vale quello che c\u2019\u00e8 scritto qui sotto.</p>' : '') +
      (o.altra ? '<p class="revavv" id="revAltra">Questa revisione non continua quella che hai tu: \u00e8 partita da un\u2019altra copia del libro, forse fatta da un\u2019altra persona. Controlla di aver ricevuto il file giusto.</p>' : '') +
      (o.altri || '') +
      '<ul class="revl" id="revRighe">' + o.righe.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') + '</ul>' +
      (nc ? '<div class="revc">' +
        (nm ? '<p id="revMiei"><b>' + (nm === 1 ? uno + cosa[0] + ' lo hai cambiato tu' : nm + ' ' + cosa[1] + ' li hai cambiati tu') + '</b> e nella revisione ' + (nm === 1 ? '\u00e8 diverso' : 'sono diversi') +
          '. Metti la spunta a quelli da sostituire con la revisione: gli altri restano come li hai lasciati.</p>' + lista(miei, false) : '') +
        (ni ? '<p id="revInc"' + (nm ? ' style="margin-top:12px"' : '') + '><b>' + (ni === 1 ? uno + cosa[0] + ' qui \u00e8 diverso dalla revisione' : ni + ' ' + cosa[1] + ' qui sono diversi dalla revisione') + '</b>, e l\u2019app non pu\u00f2 sapere se ' +
          (ni === 1 ? 'lo hai corretto tu, perch\u00e9 \u00e8 qui' : 'li hai corretti tu, perch\u00e9 sono qui') + ' da prima delle revisioni. ' +
          (o.incertiSpunta === false ? 'Metti la spunta a quelli da sostituire con la revisione.' : 'Togli la spunta a quelli che vuoi tenere come li hai tu.') + '</p>' + lista(incerti, o.incertiSpunta !== false) : '') +
        (nc > 1 ? '<div style="display:flex;gap:8px;margin-top:8px"><button class="btn" data-t="1" style="font-size:13px;padding:6px 10px">Sostituisci tutti</button><button class="btn" data-t="0" style="font-size:13px;padding:6px 10px">Tieni tutti i miei</button></div>' : '') +
        (o.rete ? '<p id="revRete" style="font-size:13px;color:var(--muted);margin:8px 0 0">La tua versione dei canti sostituiti non va persa: resta da parte, nel menu \u22ee del canto.</p>' : '') + '</div>' : '') +
      (ten ? '<label class="revtg" style="display:flex;gap:10px;align-items:flex-start;margin:10px 0 0;color:var(--fg);font-size:15px"><input type="checkbox" id="revAnche" style="width:20px;height:20px;flex:none"><span>Sostituisci anche ' +
        (ten === 1 ? il + cosa[0] + ' cambiato da te che nella revisione non \u00e8 cambiato' : i + ten + ' ' + cosa[1] + ' cambiati da te che nella revisione non sono cambiati') + '</span></label>' : '') +
      (nt ? '<label class="revtg" style="display:flex;gap:10px;align-items:flex-start;margin:10px 0 0;color:var(--fg);font-size:15px"><input type="checkbox" id="revTogli"' + (o.toltiSicuri === false ? '' : ' checked') + ' style="width:20px;height:20px;flex:none"><span>' +
        (nt === 1 ? uno + cosa[0] + ' nella revisione non c\u2019\u00e8 pi\u00f9: toglilo anche da qui' : nt + ' ' + cosa[1] + ' nella revisione non ci sono pi\u00f9: toglili anche da qui') +
        ' <span style="color:var(--muted);font-size:13px">(' + esc(o.tolti.slice(0, 6).map(function (x) { return x.t; }).join('; ')) + (nt > 6 ? '\u2026' : '') + ')</span>' +
        (o.toltiSicuri === false ? '<br><span class="revavv" id="revTanti" style="display:inline-block;margin-top:4px">Sono tanti: prima di toglierli controlla che la revisione sia di questo libro.</span>' : '') + '</span></label>' : '') +
      '<div class="btns">' + (o.inclusa ? '<button class="btn" data-a="mai">Non chiedermelo pi\u00f9</button>' : '') +
      '<button class="btn" data-a="no">' + (o.dopo ? 'Non sostituire niente' : o.inclusa ? 'Pi\u00f9 tardi' : 'Annulla') + '</button><button class="btn pri" data-a="ok">' + (o.dopo ? 'Sostituisci quelli con la spunta' : 'Aggiorna il libro') + '</button></div>', { center: true, locked: !!o.inclusa || !!o.dopo });
    p.id = 'revArr'; p.classList.add('largo');
    $$('[data-t]', p).forEach(function (b) { b.onclick = function () { $$('input[data-c]', p).forEach(function (c) { c.checked = b.dataset.t === '1'; }); }; });
    var mai = p.querySelector('[data-a=mai]'); if (mai) mai.onclick = function () { closeModal(true); if (o.no) o.no(true); };
    p.querySelector('[data-a=no]').onclick = function () { closeModal(true); if (o.no) o.no(false); };
    p.querySelector('[data-a=ok]').onclick = function () {
      var prendi = {}; $$('input[data-c]:checked', p).forEach(function (c) { prendi[o.conflitti[+c.dataset.c].id] = true; });
      var togli = !!($('#revTogli', p) && $('#revTogli', p).checked), anche = !!($('#revAnche', p) && $('#revAnche', p).checked);
      closeModal(true);
      o.ok(prendi, togli, anche);
    };
    return p;
  }
  function etiCanto(s) { return (numS(s) ? numS(s) + '. ' : '') + (s.title || 'Senza titolo'); }
  function revRighe(p) {
    var r = [];
    if (p.aggiorna.length) r.push(plurale(p.aggiorna.length, 'un canto aggiornato', 'canti aggiornati'));
    if (p.nuovi.length) r.push(plurale(p.nuovi.length, 'un canto nuovo', 'canti nuovi'));
    if (p.uguali.length) r.push(p.uguali.length === 1 ? 'un canto \u00e8 gi\u00e0 uguale' : p.uguali.length + ' canti sono gi\u00e0 uguali');
    if (p.tenuti.length) r.push(p.tenuti.length === 1 ? 'un canto cambiato da te resta com\u2019\u00e8 (nella revisione non \u00e8 cambiato)' : p.tenuti.length + ' canti cambiati da te restano come sono (nella revisione non sono cambiati)');
    if (p.soloMiei) r.push(p.soloMiei === 1 ? 'un canto che hai solo tu resta nel libro' : p.soloMiei + ' canti che hai solo tu restano nel libro');
    if (p.eliminatiDaMe) r.push(p.eliminatiDaMe === 1 ? 'un canto lo avevi eliminato tu e non torna' : p.eliminatiDaMe + ' canti li avevi eliminati tu e non tornano');
    if (!r.length) r.push('nessun canto');
    return r;
  }
  function revEsito(p, f) {
    var t = [];
    if (f.aggiornati) t.push(plurale(f.aggiornati, 'un canto aggiornato', 'canti aggiornati'));
    if (f.nuovi) t.push(plurale(f.nuovi, 'un canto nuovo', 'canti nuovi'));
    if (f.tolti) t.push(plurale(f.tolti, 'un canto tolto', 'canti tolti'));
    if (f.tenuti) t.push(f.tenuti === 1 ? 'un canto resta come lo avevi tu' : f.tenuti + ' canti restano come li avevi tu');
    if (f.daParte) t.push(f.daParte === 1 ? 'la tua versione di un canto \u00e8 rimasta da parte' : 'le tue versioni di ' + f.daParte + ' canti sono rimaste da parte');
    return '\u201c' + p.libro + '\u201d \u00e8 alla revisione ' + p.n + (t.length ? ': ' + t.join(', ') : ': era gi\u00e0 tutto uguale');
  }
  // un file .canti con dentro la revisione di un libro
  function revisioneArrivata(nome, data, dest) {
    var info = data.revisione, n = revNumero(info.numero), libro = String(info.libro || (data.libri && data.libri[0] && (data.libri[0].nome || data.libri[0])) || '').trim().slice(0, 80);
    if (!n || !libro || !Array.isArray(data.canti) || !data.canti.length) { toast('Questo file di revisione non si legge'); dopoImporta = null; return; }
    var qui = allBooks(), scelto = dest || libro, p = revPiano(data, scelto);
    // il libro qui puo' avere un altro nome: si puo' scegliere quale aggiornare
    var altri = qui.indexOf(libro) < 0 && qui.length ? '<label>Libro da aggiornare</label><select id="revDest"><option value="">\u2014 Nuovo libro \u201c' + esc(libro) + '\u201d \u2014</option>' +
      qui.map(function (b) { return '<option' + (b === scelto ? ' selected' : '') + '>' + esc(b) + '</option>'; }).join('') + '</select>' : '';
    var colore = data.libri && data.libri[0] && data.libri[0].colore;
    var w = revFinestra({ libro: scelto, tipo: 'canti con accordi', n: n, data: dataPulita(info.data), nota: String(info.nota || '').slice(0, 300), attuale: p.loc && p.loc.n ? p.loc : null, nuovoLibro: p.nuovoLibro,
      righe: revRighe(p), conflitti: p.conflitti.map(function (x) { return { id: x.l.id, t: etiCanto(x.l), incerto: !!x.incerto }; }), tenuti: p.tenuti.length,
      tolti: p.tolti.map(function (s) { return { t: etiCanto(s) }; }), toltiSicuri: p.toltiSicuri, altra: !p.continua, rete: true, altri: altri,
      ok: function (prendi, togli, anche) {
        var f = revApplica(p, prendi, togli, anche);
        if (colore && RE_COLORE.test(colore) && !coloreScelto('c:' + scelto)) { setBookColor(scelto, colore); save(); }
        toast(revEsito(p, f));
        state.book = scelto; state.q = ''; state.daRiv = false;
        showCanti();
        importaFatto();
      },
      no: function () { dopoImporta = null; } });
    var sel = $('#revDest', w);
    if (sel) sel.onchange = function () { closeModal(true); revisioneArrivata(nome, data, sel.value || libro); };
  }
  // ---- le revisioni che arrivano insieme all'app (cartella revisioni/): chi installa da zero le trova gia' applicate
  var revAttesa = null;
  window.__revisioneInclusa = function (dati) { var f = revAttesa; revAttesa = null; if (f) f(dati); };
  function caricaScript(src) {
    return new Promise(function (ok, ko) {
      var s = document.createElement('script'); s.src = src;
      s.onload = function () { s.remove(); ok(); };
      s.onerror = function () { s.remove(); ko(new Error('file non trovato')); };
      document.head.appendChild(s);
    });
  }
  // aspetta che non ci siano finestre aperte (all'avvio ce ne possono essere altre)
  function quandoLibero(fn) {
    var giri = 0, liberi = 0;
    (function guarda() {
      liberi = modalOpen() || document.querySelector('.pcavv') ? 0 : liberi + 1;
      if (liberi >= 3) return fn(true);
      if (++giri > 600) return fn(false);
      setTimeout(guarda, 400);
    })();
  }
  function revInclusaCanti(e, data, poi) {
    var libro = String(e.libro), k = 'c:' + libro, n = revNumero(e.numero);
    if (!data || data.formato !== FORMAT_ID || !data.revisione || revNumero(data.revisione.numero) !== n || !Array.isArray(data.canti) || !data.canti.length) return poi();
    var p = revPiano(data, libro);
    // un libro che ho eliminato io non torna da solo
    if (p.nuovoLibro && (revSaltate()[k] || data.canti.some(function (c) { return c && db.deletedBundled.indexOf(c.id) >= 0; }))) { revSaltate()[k] = n; save(); return poi(); }
    // niente da chiedere: nessun canto cambiato da chi usa l'app, e i pochi canti che la revisione non ha piu' sono
    // quelli arrivati con l'app e mai toccati (una revisione messa dentro l'app e' gia' stata controllata)
    if (!p.conflitti.length && (!p.tolti.length || p.toltiSicuri)) {
      var f = revApplica(p, null, p.tolti.length > 0, false);
      if (f.aggiornati || f.nuovi) toast(revEsito(p, f));
      if (onLibri()) renderLibriList();
      return poi();
    }
    quandoLibero(function (libero) {
      if (!libero) return poi();
      revFinestra({ libro: libro, tipo: 'canti con accordi', n: n, data: dataPulita(data.revisione.data), nota: String(data.revisione.nota || '').slice(0, 300), attuale: p.loc && p.loc.n ? p.loc : null, nuovoLibro: false, inclusa: true,
        righe: revRighe(p), conflitti: p.conflitti.map(function (x) { return { id: x.l.id, t: etiCanto(x.l), incerto: !!x.incerto }; }), tenuti: p.tenuti.length,
        tolti: p.tolti.map(function (s) { return { t: etiCanto(s) }; }), toltiSicuri: p.toltiSicuri, rete: true,
        ok: function (prendi, togli, anche) { toast(revEsito(p, revApplica(p, prendi, togli, anche))); route(); poi(); },
        no: function (mai) { if (mai) { revSaltate()[k] = n; save(); } poi(); } });
    });
  }
  function revisioniIncluse() {
    var l = Array.isArray(window.REVISIONI_INCLUSE) ? window.REVISIONI_INCLUSE.slice(0, 60) : [];
    (function avanti(i) {
      if (i >= l.length) return;
      var e = l[i] || {}, tipo = e.tipo === 's' ? 's' : 'c', libro = String(e.libro || '').trim(), n = revNumero(e.numero), k = tipo + ':' + libro, r = revDi(k);
      function poi() { avanti(i + 1); }
      if (!libro || !n || !/^[a-z0-9._-]{1,80}\.js$/.test(String(e.file || '')) || (r && r.n >= n) || revSaltate()[k] >= n) return poi();
      revAttesa = function (dati) {
        try {
          if (tipo === 'c') revInclusaCanti(e, dati, poi);
          else if (window.Spartiti && window.Spartiti.revInclusa) window.Spartiti.revInclusa(e, dati, poi);
          else poi();
        } catch (ex) { poi(); }
      };
      caricaScript('revisioni/' + e.file).then(function () { if (revAttesa) { revAttesa = null; poi(); } }, function () { revAttesa = null; poi(); });
    })(0);
  }
  // ---- PC: i file delle revisioni lasciati nei Download (o accanto al programma) si trovano da soli
  var revTrovate = [], revNonOra = {}, revCercato = 0;
  function revCerca() {
    if (!window.IS_PC || !window.PcCartelle) return;
    revCercato = Date.now();
    fetch('/api/revisioni_trovate').then(function (x) { return x.json(); }).then(function (l) {
      var meglio = {};
      (Array.isArray(l) ? l : []).forEach(function (x) {
        var tipo = x.tipo === 's' ? 's' : 'c', n = revNumero(x.numero), k = tipo + ':' + x.libro, r = revDi(k);
        if (!x.libro || !n || !x.id || (r && r.n >= n)) return;
        var ho = tipo === 'c' ? allBooks().indexOf(x.libro) >= 0 : !!(window.Spartiti && window.Spartiti.revHaLibro && window.Spartiti.revHaLibro(x.libro));
        // per gli spartiti: a chi ha gia' il libro basta il file piccolo, a chi non ce l'ha serve il libro intero
        var voto = n * 10 + (tipo === 's' ? ((x.parte === 'aggiornamento') === ho ? 2 : 1) : 0);
        if (!meglio[k] || voto > meglio[k].voto) meglio[k] = { k: k, tipo: tipo, libro: x.libro, n: n, data: dataPulita(x.data), id: x.id, nome: x.nome, dove: x.dove, parte: x.parte || '', voto: voto };
      });
      revTrovate = Object.keys(meglio).map(function (k) { return meglio[k]; });
      revAvviso();
    }).catch(function () { });
  }
  function revAvviso() {
    var el = $('#revAvv'); if (!el) return;
    var l = revTrovate.filter(function (x) { var r = revDi(x.k); return !(r && r.n >= x.n) && revNonOra[x.k] !== x.n; }).slice(0, 4);
    el.innerHTML = l.map(function (x, i) {
      return '<div class="revavviso"><button class="cartavv" data-rv="' + i + '">\ud83d\udcd7\u2002Ho trovato la revisione ' + x.n + ' di \u201c' + esc(x.libro) + '\u201d' + (x.dove ? ' ' + esc(x.dove) : '') + ': tocca qui per aggiornare il libro</button>' +
        '<button class="ib" data-rn="' + i + '" aria-label="Non ora" title="Non ora">' + ICON.close + '</button></div>';
    }).join('');
    $$('[data-rn]', el).forEach(function (b) { b.onclick = function () { var x = l[+b.dataset.rn]; revNonOra[x.k] = x.n; revAvviso(); }; });
    $$('[data-rv]', el).forEach(function (b) { b.onclick = function () { revApriTrovata(l[+b.dataset.rv]); }; });
  }
  function revApriTrovata(x) {
    fetch('/api/revisione_file?id=' + encodeURIComponent(x.id)).then(function (r) {
      if (!r.ok) throw new Error('Non trovo pi\u00f9 quel file');
      return r.arrayBuffer();
    }).then(function (buf) {
      if (x.tipo === 's') { if (window.Spartiti && window.Spartiti.revApri) window.Spartiti.revApri(x.nome, buf); return; }
      var testo = new TextDecoder('utf-8').decode(new Uint8Array(buf)).replace(/^\ufeff/, '');
      window.onFileImported(encodeURIComponent(x.nome), testo);
    }).catch(function (e) { toast(e.message); revCerca(); });
  }

  // ---------- FOTO E PDF ----------
  var ocrPages = [];
  window.onOcrStart = function () {
    ocrPages = [];
    var p = modal('<h3>Leggo il documento\u2026</h3><p id="ocrp">Sto riconoscendo testo e accordi.</p><div style="height:8px;background:var(--chip);border-radius:4px;overflow:hidden"><div id="ocrbar" style="height:100%;width:3%;background:var(--accent)"></div></div><div class="btns"><button class="btn" id="ocrx">Annulla</button></div>', { center: true, locked: true });
    $('#ocrx', p).onclick = function () { if (A && A.cancelOcr) A.cancelOcr(); $('#ocrp', p).textContent = 'Annullo\u2026'; };
  };
  window.onOcrPage = function (i, n, json) {
    try { ocrPages[i] = JSON.parse(json); } catch (e) { }
    var t = $('#ocrp'); if (t) t.textContent = n > 1 ? 'Pagina ' + (i + 1) + ' di ' + n + '\u2026' : 'Quasi fatto\u2026';
    var b = $('#ocrbar'); if (b) b.style.width = Math.round((i + 1) / n * 100) + '%';
  };
  var ocrDaPdf = false;      // il riconoscimento ottico in corso è quello di un PDF aperto con onPdfFile
  window.onOcrError = function (msg) {
    ocrDaPdf = false;
    closeModal(true);
    if (msg !== 'annullato') toast('Lettura non riuscita: ' + msg); else toast('Lettura annullata');
  };
  window.onOcrDone = function () {
    closeModal(true);
    var daPdf = ocrDaPdf;
    if (!daPdf) dopoImporta = null;
    ocrDaPdf = false;
    handleOcr({ pages: ocrPages.filter(Boolean) }, true, daPdf ? pdfNome : '');
  };
  window.onOcrResult = function (json) { closeModal(true); dopoImporta = null; ocrDaPdf = false; try { handleOcr(typeof json === 'string' ? JSON.parse(json) : json, true); } catch (e) { toast('Risultato non valido'); } };
  // ottico: le pagine vengono dal riconoscimento del testo (foto, PDF fatto di immagini) e non da un PDF con il testo
  function handleOcr(data, ottico, nome) {
    var songs = window.Ocr.toSongs(data);
    if (!songs.length) { toast('Non ho trovato testo'); return; }
    var bk = state.book !== '*' && state.book !== '_set' && state.book !== '_none' ? state.book : '';
    if (songs.length === 1) {
      var sg = songs[0];
      state.draft = { title: sg.title, book: bk, number: sg.number, key: '', author: '', keywords: '', body: sg.body };
      go('edit/new/' + encodeURIComponent(bk));
      return;
    }
    importDialog(nome ? encodeURIComponent(nome) : 'documento letto', songs.map(function (sg) { return { title: sg.title || 'Senza titolo', number: sg.number, book: '', keywords: sg.keywords || '', body: sg.body }; }),
      ottico ? 'Il testo \u00e8 stato riconosciuto dalle immagini: dopo l\u2019importazione controlla i canti, perch\u00e9 qualche parola o accordo pu\u00f2 essere sbagliato. Gli accordi scritti a penna non vengono letti.' : '', nome ? nome.replace(/\.pdf$/i, '') : '');
  }

  // PDF con testo: lo legge pdf.js direttamente (preciso); PDF scansionato: riconoscimento ottico
  var pdfNome = '';         // il nome del PDF aperto, quando chi lo apre lo sa (PC)
  window.onPdfFile = function (size, fatto, nome) {
    dopoImporta = typeof fatto === 'function' ? fatto : null;
    pdfNome = typeof nome === 'string' ? nome : '';
    window.onOcrStart();
    var t = $('#ocrp'); if (t) t.textContent = 'Apro il PDF\u2026';
    var stop = false;
    var x = $('#ocrx'); if (x) x.onclick = function () { stop = true; if (A && A.cancelOcr) A.cancelOcr(); var q = $('#ocrp'); if (q) q.textContent = 'Annullo\u2026'; };
    function fallback() { if (stop) return window.onOcrError('annullato'); closeModal(true); if (A && A.ocrPdf) { ocrDaPdf = true; A.ocrPdf(); } else toast('Questo PDF non contiene testo leggibile'); }
    var bytes;
    try {
      bytes = new Uint8Array(size);
      var CH = 393216, off = 0;
      while (off < size) {
        var b64 = A.pdfChunk(off, Math.min(CH, size - off));
        if (!b64) break;
        var bin = atob(b64);
        for (var k = 0; k < bin.length; k++) bytes[off + k] = bin.charCodeAt(k);
        off += bin.length;
        if (!bin.length) break;
      }
    } catch (e) { return fallback(); }
    window.PdfText.load().then(function () {
      return window.PdfText.extract(bytes, function (i, n) {
        if (stop) throw new Error('annullato');
        var q = $('#ocrp'); if (q) q.textContent = 'Pagina ' + (i + 1) + ' di ' + n + '\u2026';
        var b = $('#ocrbar'); if (b) b.style.width = Math.round((i + 1) / n * 100) + '%';
      });
    }).then(function (r) {
      if (stop) return window.onOcrError('annullato');
      // poco testo: è una scansione, serve il riconoscimento ottico
      if (!r.numPages || r.chars < r.numPages * 60) return fallback();
      closeModal(true);
      handleOcr({ pages: r.pages }, false, pdfNome);
    }).catch(function (e) {
      if (stop || (e && e.message === 'annullato')) return window.onOcrError('annullato');
      fallback();
    });
  };

  // ---------- avvio ----------
  if (window.Accordi) window.Accordi.init({ db: function () { return db; }, save: save, modal: modal, closeModal: closeModal, accStrumento: accStrumento, chitPosti: chitPosti, chitPosScegli: chitPosScegli,
    accPiuSu: function (nome, st) { return C.transformChord(nome, { shift: st, notation: db.settings.notation, preferFlat: /b/.test(nome.replace(/b\d/g, '')) || /^(Fa|F)(?!#)/.test(nome) }); } });
  if (window.Reg) window.Reg.init({ modal: modal, closeModal: closeModal, toast: toast, menu: menu, confirmBox: confirmBox, promptBox: promptBox, go: go, aperto: regAperto });
  if (window.Registra) window.Registra.init({ toast: toast, aperto: regAperto, modalOpen: modalOpen, schermo: schermoDiPagina, modal: modal, closeModal: closeModal });
  if (window.Spartiti) window.Spartiti.init({
    db: function () { return db; }, save: save, modal: modal, closeModal: closeModal, menu: menu, toast: toast, go: go,
    refreshLibri: function () { if (onLibri()) renderLibriList(); },
    // i libri di spartiti nell'ordine scelto in "Gestisci libri" (solo quelli già messi in ordine)
    ordineSpartiti: function () { return (db.ordineLibri || []).filter(function (k) { return k.slice(0, 2) === 's:'; }).map(function (k) { return k.slice(2); }); },
    confirmBox: confirmBox, promptBox: promptBox, ICON: ICON, versione: function () { return VERSION; },
    searchSongs: function (q) { return search(q, '*').items.map(function (x) { return x.s; }); },
    getQuery: function () { return state.q; }, setQuery: function (q) { state.q = q || ''; state.listScroll = 0; },
    canto: getSong, cantoDiSpartito: cantoDiSpartito, spartitiPuntati: spartitiPuntati, strofeDiCanto: strofeDiCanto, cantoPerSpartito: cantoPerSpartito, passoCanto: passoCanto,
    collega: function (cid, sid) { var s = getSong(cid); if (!s || !spOk(sid)) return false; s.spartito = sid; s.updated = Date.now(); save(); return true; },
    chitSpartito: chitSpartito, chitTocco: chitTocco, chitAccesa: chitAccesa, chitCambia: chitCambia,
    accLungo: accLungo, accScheda: accScheda, accElenco: accElenco, chitVicino: chitVicino,
    accSuona: accSuona, accSuonaNome: accSuonaNome, accFinestra: accFinestra, accPrepara: accPrepara, accLampo: accLampo,
    home: goHome, corpoHtml: function (corpo, conAccordi, ed) { return renderBodyHtml(corpo, conAccordi, function (c) { return c; }, ed); }, titoloDialog: titoloDialog, titoloOra: titoloOra, titoloPasso: titoloPasso, strofaHtml: strofaHtml,
    coroCorsivo: coroCorsivo, coroCorsivoMetti: function (v) { db.settings.coroCorsivo = !!v; save(); },
    coloreScelto: coloreScelto, coloreMetti: coloreMetti, numSp: numSp,
    coloreSpartito: coloreSpartito, coloreSpMetti: coloreSpMetti, coloriSpAggiungi: coloriSpAggiungi, numSpartito: numSpartito, pickColoreCanto: pickColoreCanto,
    triangoli: triangoli, triangoliMetti: function (v) { db.settings.triangoli = !!v; save(); },
    // revisioni dei libri
    revDi: revDi, revMetti: revMetti, revLavoro: revLavoro, revSaltate: revSaltate, revFinestra: revFinestra, revFatta: revFatta, revDetto: revDetto, revArchivia: revArchivia,
    revNumero: revNumero, impronta: impronta, dataIt: dataIt, dataPulita: dataPulita, segnoRev: segnoRev, plurale: plurale, nomeFileRev: nomeFileRev, quandoLibero: quandoLibero,
    revisioneLibro: revisioneLibro, oggi: today, suTelefono: suTelefono, revContinua: revContinua, revVia: revVia
  });
  loadDb();
  if (window.Spartiti && window.Spartiti.avvio) window.Spartiti.avvio();
  applyTheme();
  route();
  setTimeout(function () { try { revisioniIncluse(); } catch (e) { } revCerca(); }, 600);
})();
