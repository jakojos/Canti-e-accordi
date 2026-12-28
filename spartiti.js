/* Canti e Spartiti per PC - sezione Spartiti
 * Mostra spartiti (MusicXML/MEI) con Verovio, li traspone (note, armatura, accordi)
 * e permette di correggere/aggiungere/togliere accordi toccandoli. */
(function () {
  'use strict';
  var App = null; // helper esposti da app.js (window.CantiApp)
  var C = window.Chords;

  // ---------------------------------------------------------------- utilità
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function norm(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’'`]/g, ' ').replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim(); }
  // ---- dati: sul PC dal server locale, sul telefono dagli spartiti inclusi nell'app + modifiche salvate nell'app
  var LOCAL = !window.IS_PC;
  var spCache = {};
  window.__spartito = function (o) { spCache[o.id] = o; };
  function loadScript(src) {
    var w = window.CantiWeb && window.CantiWeb.script ? window.CantiWeb.script(src) : null;
    if (w) return w;
    return new Promise(function (ok, ko) {
      var s = document.createElement('script'); s.src = src;
      s.onload = function () { ok(); s.remove(); };
      s.onerror = function () { s.remove(); ko(new Error('spartito non trovato')); };
      document.head.appendChild(s);
    });
  }
  function overlay() { var db = App.db(); if (!db.spartitiUtente) db.spartitiUtente = {}; return db.spartitiUtente; }
  function miei() { var db = App.db(); if (!db.spartitiMiei) db.spartitiMiei = {}; return db.spartitiMiei; }
  function slug(t) {
    t = String(t || '').toLowerCase().replace(/\u00e0/g, 'a').replace(/[\u00e8\u00e9]/g, 'e').replace(/\u00ec/g, 'i').replace(/\u00f2/g, 'o').replace(/\u00f9/g, 'u');
    return t.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'x';
  }
  function pad3(n) { n = String(n); while (n.length < 3) n = '0' + n; return n; }
  // ---- telefono: l'archivio degli spartiti. Ogni correzione (il MEI di uno spartito incluso, chiave "c-id") e ogni
  // spartito importato (chiave "s-id") sta in un file suo, cos\u00ec il file dei canti resta piccolo anche con centinaia
  // di spartiti corretti. Senza Android (prove nel browser) resta tutto nei dati dell'app, come fino alla 0.13.
  var Arch = {
    ok: function () { var A = window.Android; return !!(A && A.spPut && A.spGet); },
    leggi: function (k) { try { return window.Android.spGet(k) || ''; } catch (e) { return ''; } },
    scrivi: function (k, t) { var r = false; try { r = window.Android.spPut(k, t); } catch (e) { } if (!r) throw new Error('non riesco a salvare lo spartito (memoria del telefono piena?)'); },
    togli: function (k) { try { window.Android.spDel(k); } catch (e) { } }
  };
  function ovMei(id, o) {                 // la correzione (MEI) di uno spartito incluso, se c'\u00e8
    if (!o) return undefined;
    if (typeof o.mei === 'string' && o.mei) return o.mei;
    if (o.file) { var t = Arch.leggi('c-' + id); if (t) return t; }
    return undefined;
  }
  function ovMetti(id, o, mei) {          // mei: la correzione, oppure null per toglierla
    if (mei && Arch.ok()) { Arch.scrivi('c-' + id, mei); delete o.mei; o.file = 1; return; }
    if (o.file) { Arch.togli('c-' + id); delete o.file; }
    if (mei) o.mei = mei; else delete o.mei;
  }
  function ovPulisci(id, o) {             // una voce senza niente dentro non serve
    var ov = overlay();
    if (!o.tono && !o.mei && !o.file && !o.modificato && !o.bpm && !o.strofe && !o.sillabeStrofe && !o.controllato && !o.rivisto) delete ov[id]; else ov[id] = o;      // quello che sa della revisione (rev) da solo non la tiene
  }
  // ---- revisioni dei libri (dalla 0.22 / 1.17): l'impronta di uno spartito, per capire se e' cambiato dopo l'ultima
  // revisione vista. Guarda solo quello che una revisione porta: titolo, numero, musica, strofe e sillabe delle strofe
  // (tonalita', velocita' dell'ascolto e triangolo sono scelte di chi usa l'app). Sul PC le impronte le fa il programma.
  function hh(t) { return App.impronta(String(t || '')); }
  function strettoXml(x) { return String(x || '').replace(/>\s+</g, '><').trim(); }
  function testiDi(l) { return (Array.isArray(l) ? l : []).map(function (x) { return String((x && x.testo) || ''); }).filter(function (t) { return t.trim(); }); }
  function sillabeCanon(s) {
    if (!s || typeof s !== 'object') return null;
    var k = Object.keys(s).sort();
    return k.length ? k.map(function (n) { var x = s[n] || {}; return [n, x.testo, x.note, x.s]; }) : null;
  }
  // uno spartito importato sul telefono, e una voce di un libro pronto che lo sostituirebbe
  function statoMio(sp) {
    var m = sp.mei ? (sp.modificato ? 'M' : 'N') + hh(sp.mei) : (sp.musicxml ? 'X' + hh(strettoXml(sp.musicxml)) : '');
    return hh(JSON.stringify([sp.titolo || '', sp.numero || '', m, testiDi(sp.strofe), sillabeCanon(sp.sillabeStrofe)]));
  }
  function statoVoce(v) {
    var m = v.mei ? (v.corretto ? 'M' : 'N') + hh(v.mei) : (v.xml ? 'X' + hh(strettoXml(v.xml)) : '');
    return hh(JSON.stringify([v.t || '', v.num || '', m, testiDi(v.strofe), sillabeCanon(v.sillabe)]));
  }
  // uno spartito incluso nell'app: conta solo quello che gli sta sopra (correzione della musica, strofe, sillabe)
  function statoIncluso(o, mei) { return hh(JSON.stringify(['i', mei ? 'M' + hh(mei) : 'B', o.strofe ? testiDi(o.strofe) : 'B', sillabeCanon(o.sillabeStrofe)])); }
  function statoVoceInclusa(v) { return hh(JSON.stringify(['i', v.mei ? 'M' + hh(v.mei) : 'B', v.strofeOrig ? testiDi(v.strofe) : 'B', sillabeCanon(v.sillabe)])); }
  // rev = { n, f, v }: il numero dell'ultima revisione vista, l'impronta dello spartito subito dopo averla presa ('' se
  // era rimasto il mio) e l'impronta della voce del file
  function revPulita(r) { return r && typeof r === 'object' && typeof r.f === 'string' && r.f.length < 40 ? { n: App.revNumero(r.n), f: r.f, v: typeof r.v === 'string' && r.v.length < 40 ? r.v : '' } : null; }
  // Che cosa fare di una voce di una revisione davanti allo spartito che c'e' qui (sul PC: decidi_revisione):
  // 'nuovo', 'uguale', 'aggiorna' (qui non l'ho toccato), 'tenuto' (l'ho cambiato io e nella revisione e' come l'ultima
  // volta che l'ho vista), 'conflitto' (cambiato da tutti e due, oppure non si sa: si chiede)
  function revDecidi(cera, r, sl, sv, puro) {
    if (!cera) return 'nuovo';
    if (sl === sv) return 'uguale';
    if (r ? r.f === sl : puro) return 'aggiorna';
    if (r && r.v === sv) return 'tenuto';
    return 'conflitto';
  }
  function indiciDi(t) { var o = {}; String(t || '').split(',').forEach(function (x) { if (/^\s*\d+\s*$/.test(x)) o[parseInt(x, 10)] = true; }); return o; }
  // il blocco "revisione" scritto nel libro.json di un libro pronto: solo quello che l'app conosce, oppure null
  function revisioneDelFile(r, libro) {
    if (!r || typeof r !== 'object' || typeof r.numero !== 'number' || !App.revNumero(r.numero)) return null;
    function buono(x) { return typeof x === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(x); }
    return { libro: String(r.libro || libro || '').replace(/\s+/g, ' ').trim().slice(0, 80), numero: App.revNumero(r.numero), data: App.dataPulita(r.data), nota: String(r.nota || '').slice(0, 300),
      parte: r.parte === 'aggiornamento' ? 'aggiornamento' : 'intero', id: buono(r.id) ? r.id : '', storia: (Array.isArray(r.storia) ? r.storia : []).filter(buono).slice(-200) };
  }
  function archMigra() {                  // dalla 0.13: le correzioni escono dal file dei canti (una volta sola)
    if (!LOCAL || !Arch.ok()) return;
    var ov = overlay(), fatto = 0;
    Object.keys(ov).forEach(function (id) {
      var o = ov[id];
      if (!o || typeof o.mei !== 'string' || !o.mei) return;
      try { Arch.scrivi('c-' + id, o.mei); if (Arch.leggi('c-' + id) === o.mei) { delete o.mei; o.file = 1; fatto++; } } catch (e) { }
    });
    if (fatto) App.save();
  }
  // spartiti importati sul telefono (non inclusi nell'app): lo spartito intero nell'archivio, la voce dell'elenco
  // in db.spartitiMiei
  function incipitDi(sp) {
    var r = window.Esporta ? window.Esporta.righe(sp.mei || sp.musicxml || '') : [];
    if (r.length && r[0]) return r[0].length <= 78 ? r[0] : r[0].slice(0, 78).replace(/\s+\S*$/, '');
    return sp.strofe && sp.strofe.length ? String(sp.strofe[0].testo || '').split('\n')[0].slice(0, 80) : '';
  }
  function paroleDi(sp) {
    var p = window.Esporta ? window.Esporta.righe(sp.mei || sp.musicxml || '') : [];
    (sp.strofe || []).forEach(function (x) { p.push(x.testo || ''); });
    return p.join(' ').replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 4000);
  }
  function mioLeggi(id) {
    if (Arch.ok()) { var t = Arch.leggi('s-' + id); try { return t ? JSON.parse(t) : null; } catch (e) { return null; } }
    var a = App.db().spartitiMieiDati || {};
    return a[id] ? JSON.parse(JSON.stringify(a[id])) : null;
  }
  function mioScrivi(sp) {
    sp.haSpartito = !!(sp.musicxml || sp.mei);
    sp.incipit = incipitDi(sp); sp.parole = paroleDi(sp);
    if (Arch.ok()) Arch.scrivi('s-' + sp.id, JSON.stringify(sp));
    else { var db = App.db(); if (!db.spartitiMieiDati) db.spartitiMieiDati = {}; db.spartitiMieiDati[sp.id] = JSON.parse(JSON.stringify(sp)); }
    var v = { mio: true };
    ['id', 'libro', 'numero', 'titolo', 'melodia', 'problemi', 'controllato', 'tono', 'incipit', 'modificato', 'haSpartito', 'parole', 'versione'].forEach(function (k) { if (sp[k] !== undefined) v[k] = sp[k]; });
    if (Array.isArray(sp.strofeOrig)) v.strofeCorrette = true;
    if (sp.sillabeStrofe) v.sillabeCorrette = true;
    if (sp.diCanto) v.diCanto = true;
    if (sp.rivisto) v.rivisto = true;                    // il segno di chi cura il libro, arrivato con una revisione
    if (sp.rev && typeof sp.rev === 'object') { v.revN = sp.rev.n || 0; if (sp.rev.f !== statoMio(sp)) v.revMod = true; }
    miei()[sp.id] = v;
  }
  function mioTogli(id) {
    if (Arch.ok()) Arch.togli('s-' + id); else if (App.db().spartitiMieiDati) delete App.db().spartitiMieiDati[id];
    delete miei()[id];
  }
  function localApi(path) {
    if (path === 'spartiti') {
      return (window.SPARTITI_INDICE ? Promise.resolve() : loadScript('spartiti/indice.js')).then(function () {
        var ov = overlay(), del = App.db().spartitiEliminati || [], mm = miei();
        var l = (window.SPARTITI_INDICE || []).filter(function (x) { return del.indexOf(x.id) < 0 && !mm[x.id]; }).map(function (x) {
          var r = {}; Object.keys(x).forEach(function (k) { r[k] = x[k]; });
          var o = ov[x.id]; if (o) { r.tono = o.tono || ''; r.modificato = !!o.modificato; }
          // strofe corrette a mano: si vedono nell'elenco dei corretti e le trova la ricerca
          if (o && o.strofe) { r.strofeCorrette = true; r.parole = ((r.parole || '') + ' ' + o.strofe.map(function (y) { return y.testo || ''; }).join(' ').replace(/\s+/g, ' ').toLowerCase()).slice(0, 6000); }
          if (o && o.sillabeStrofe) r.sillabeCorrette = true;
          if (o && o.controllato) r.controllato = o.controllato;      // segnato come controllato
          if (o && o.rivisto) r.rivisto = true;                       // rivisto da chi cura il libro
          if (o && o.rev) { r.revN = o.rev.n || 0; if (o.revMod) r.revMod = true; }      // la revisione vista, e se da allora e' cambiato
          return r;
        });
        Object.keys(mm).forEach(function (id) { var r = {}; Object.keys(mm[id]).forEach(function (k) { r[k] = mm[id][k]; }); l.push(r); });
        return l;
      });
    }
    var m = /^spartito\?id=(.*)$/.exec(path);
    if (m) {
      var id = decodeURIComponent(m[1]);
      if (!/^[a-z0-9-]+$/.test(id)) return Promise.reject(new Error('spartito non trovato'));
      if (miei()[id]) { var mio = mioLeggi(id); return mio ? Promise.resolve(mio) : Promise.reject(new Error('spartito non trovato')); }
      return (spCache[id] ? Promise.resolve() : loadScript('spartiti/' + id + '.js')).then(function () {
        var b = spCache[id]; if (!b) throw new Error('spartito non trovato');
        var r = JSON.parse(JSON.stringify(b)), o = overlay()[id] || {};
        ['tono', 'modificato', 'bpm', 'controllato', 'rivisto', 'rev'].forEach(function (k) { if (o[k] !== undefined) r[k] = o[k]; });
        var mei = ovMei(id, o);
        if (mei !== undefined) r.mei = mei; else if (r.modificato) r.modificato = false;   // la correzione non c'\u00e8 pi\u00f9: resta l'originale
        if (Array.isArray(o.strofe)) { r.strofeOrig = r.strofe || []; r.strofe = JSON.parse(JSON.stringify(o.strofe)); }    // strofe corrette a mano
        if (o.sillabeStrofe) r.sillabeStrofe = JSON.parse(JSON.stringify(o.sillabeStrofe));      // sillabe delle altre strofe corrette a mano
        return r;
      });
    }
    return Promise.reject(new Error('non disponibile sul telefono'));
  }
  function localPost(path, data, q) {
    if (path === 'spartito') {
      try {
        if (miei()[data.id]) {
          var sp = mioLeggi(data.id); if (!sp) throw new Error('spartito non trovato');
          // uno spartito mai corretto e senza storia: se adesso viene cambiato ricordo com'era (per la prossima revisione)
          var comEra = !sp.rev && !(sp.modificato && sp.mei) && !Array.isArray(sp.strofeOrig) && !sp.sillabeStrofe ? statoMio(sp) : null;
          Object.keys(data).forEach(function (k) { if (k !== 'id' && k !== 'rev') sp[k] = data[k]; });
          if (sp.strofeOrig === null) delete sp.strofeOrig;           // strofe rimesse com'erano
          if (!sp.sillabeStrofe) delete sp.sillabeStrofe;
          if (!sp.diCanto) delete sp.diCanto;
          if (!sp.controllato) delete sp.controllato;
          if (!sp.rivisto) delete sp.rivisto;
          if (comEra !== null && statoMio(sp) !== comEra) sp.rev = { n: 0, f: comEra, v: comEra };
          mioScrivi(sp);
        } else {
          var o = overlay()[data.id] || {}, intatto = !o.rev && !o.modificato && !o.strofe && !o.sillabeStrofe;
          Object.keys(data).forEach(function (k) { if (k !== 'id' && k !== 'mei' && k !== 'strofe' && k !== 'strofeOrig' && k !== 'diCanto' && k !== 'rev') o[k] = data[k]; });
          // di uno spartito incluso si tengono solo le strofe corrette: le originali restano quelle dell'app
          if ('strofe' in data) { if (data.strofeOrig === null) delete o.strofe; else o.strofe = data.strofe; }
          if ('mei' in data) ovMetti(data.id, o, data.mei || null);
          if (!o.sillabeStrofe) delete o.sillabeStrofe;
          if (!o.controllato) delete o.controllato;
          if (!o.rivisto) delete o.rivisto;
          // la prima correzione di uno spartito incluso mai toccato: ricordo che prima era quello dell'app
          if (intatto && (('mei' in data ? data.mei : o.modificato) || o.strofe || o.sillabeStrofe)) { var base = statoIncluso({}, null); o.rev = { n: 0, f: base, v: base }; }
          // e' cambiato rispetto all'ultima revisione vista? Si guarda solo quando cambia quello che una revisione porta
          if (o.rev && ('mei' in data || 'strofe' in data || 'sillabeStrofe' in data)) {
            if (statoIncluso(o, 'mei' in data ? (data.mei || null) : (o.modificato ? ovMei(data.id, o) : null)) !== o.rev.f) o.revMod = 1; else delete o.revMod;
          }
          ovPulisci(data.id, o);
        }
      } catch (e) { return Promise.reject(e); }
      App.save();
      return Promise.resolve({ ok: true });
    }
    if (path === 'elimina_spartiti') {
      // gli spartiti inclusi nell'app si tolgono dall'elenco (e si possono ripristinare); quelli importati si eliminano davvero
      var db = App.db(), gia = db.spartitiEliminati || [], mm = miei();
      data.forEach(function (x) { if (mm[x]) mioTogli(x); else if (gia.indexOf(x) < 0) gia.push(x); });
      db.spartitiEliminati = gia; App.save();
      return Promise.resolve({ ok: true });
    }
    if (path === 'ripristina_spartiti') {
      // data = elenco degli id da rimettere; null = tutti
      var db2 = App.db();
      db2.spartitiEliminati = data ? (db2.spartitiEliminati || []).filter(function (x) { return data.indexOf(x) < 0; }) : [];
      App.save();
      return Promise.resolve({ ok: true });
    }
    if (path === 'importa_xml') return localApi('spartiti').then(function () { return importaXmlLocale(data, q || {}); });
    // prima l'elenco degli spartiti inclusi: serve per capire quali canti del file l'app contiene gi\u00e0
    if (path === 'importa_libro') return localApi('spartiti').then(function () { return importaLibroLocale(data, q || {}); });
    return Promise.reject(new Error('non disponibile sul telefono'));
  }
  // Un libro (o un solo canto) esportato dall'app, sul telefono. Lo stesso canto = stesso libro e stesso numero.
  // Dei canti inclusi nell'app arrivano solo le correzioni; gli altri vengono aggiunti agli spartiti del telefono.
  var MAX_FILE_LIBRO = 8 * 1024 * 1024;
  function importaLibroLocale(dati, q) {
    var Z;
    try { Z = window.Esporta.unzip(dati); } catch (e) { return Promise.reject(e); }
    var ind = Z.nomi.filter(function (n) { return n.split('/').pop() === 'indice.json'; }).sort(function (a, b) { return (a.split('/').length - b.split('/').length) || (a < b ? -1 : 1); });
    if (!ind.length) return Promise.reject(new Error('nel file non c\u2019\u00e8 l\u2019elenco dei canti (indice.json): non \u00e8 un libro di spartiti'));
    var base = ind[0].slice(0, ind[0].length - 'indice.json'.length);
    function testo(rel) {
      var parti = String(rel || '').replace(/\\/g, '/').split('/').filter(function (p) { return p && p !== '.'; });
      if (!parti.length || parti.indexOf('..') >= 0) return Promise.resolve(null);
      var n = base + parti.join('/'), g = Z.grandezza(n);
      if (g < 0 || g > MAX_FILE_LIBRO) return Promise.resolve(null);
      return Z.testo(n).catch(function () { return null; });
    }
    return Z.testo(ind[0]).then(function (t) {
      var elenco, libro = '';
      try { elenco = JSON.parse(t); } catch (e) { throw new Error('l\u2019elenco dei canti (indice.json) non si legge'); }
      if (elenco && !Array.isArray(elenco)) { libro = String(elenco.libro || ''); elenco = elenco.canti; }
      if (!Array.isArray(elenco)) throw new Error('l\u2019elenco dei canti (indice.json) non si legge');
      elenco = elenco.filter(function (v) { return v && typeof v === 'object'; });
      return testo('libro.json').then(function (lj) {
        var revisione = null;
        try { var info = JSON.parse(lj || '{}'); libro = String((info && info.libro) || libro); revisione = revisioneDelFile(info && info.revisione, libro); } catch (e) { }
        libro = libro.trim().slice(0, 80);
        if (q.guarda) return { libro: libro, canti: elenco.length, con_testo: 0, corretti: elenco.filter(function (v) { return (v.mei && (v.modificato || v.originale)) || Array.isArray(v.strofe_originali) || !!sillabePulite(v.sillabe_strofe); }).length, revisione: revisione };
        // la revisione di un libro. Primo giro: tutto quello che non ha bisogno di chiedere. Secondo giro (passo=2): le
        // voci che l'utente ha scelto di sostituire (prendi) e quelle che restano come sono qui (tieni).
        var R = null;
        if (revisione && q.rev) { R = { n: revisione.numero }; if (String(q.passo) === '2') { R.scelte = true; R.prendi = indiciDi(q.prendi); R.tieni = indiciDi(q.tieni); } }
        return importaVoci(String(q.libro || libro || '').trim() || SINGOLI, elenco, testo, !!q.sostituisci, R);
      });
    });
  }
  // lo stesso spartito anche quando cambia solo lo spazio tra un elemento e l'altro (gli spartiti inclusi nel telefono
  // sono scritti senza gli a capo)
  function stessoXml(a, b) {
    if (a === b) return true;
    if (!a || !b) return false;
    return a.replace(/>\s+</g, '><').trim() === b.replace(/>\s+</g, '><').trim();
  }
  // R = { n } quando il file e' la revisione numero n di un libro: allora ogni spartito si prende intero oppure resta
  // com'e' (revDecidi), e quelli cambiati sia qui sia nella revisione tornano in es.conflitti senza essere toccati.
  function importaVoci(libro, elenco, testo, sostLibro, R) {
    var es = { libro: libro, nuovi: 0, aggiornati: 0, uguali: 0, inclusi: 0, tenuti: [], errori: [], ids: [] };
    if (R) { es.rev = R.n; es.conflitti = []; es.tenutiI = []; } else es.senza_segno = 0;      // senza_segno: rivisti che il file ha cambiato
    var inclusi = {}; (window.SPARTITI_INDICE || []).forEach(function (x) { inclusi[x.id] = true; });
    function voceInclusa(sid, v, k) {          // canto incluso nell'app: contano solo le correzioni (musica e strofe)
      var o = overlay()[sid] || {}, mioMei = o.modificato ? ovMei(sid, o) : undefined, cambia = false, tenuto = false, uguale = false, presa = false, js = JSON.stringify;
      var sostituisci = sostLibro, sv = statoVoceInclusa(v), sl = statoIncluso(o, mioMei), r0 = revPulita(o.rev), mossa = '';
      if (R) {
        mossa = R.scelte ? (R.prendi[k] ? 'prendi' : 'tieni') : revDecidi(true, r0, sl, sv, !mioMei && !o.strofe && !o.sillabeStrofe);
        if (mossa === 'conflitto') { es.conflitti.push({ i: k, t: (v.num ? v.num + '. ' : '') + v.t, incerto: !r0 }); return; }      // si chiede, e intanto non si tocca
        if (mossa === 'tenuto' || mossa === 'tieni') {
          // resta com'e' qui: ricordo quale versione della revisione ho visto, cosi' non viene chiesto di nuovo
          o.rev = { n: R.n, f: (r0 && r0.f) || '', v: sv }; o.revMod = 1; delete o.rivisto;
          ovPulisci(sid, o); es.tenuti.push(v.num || v.t); es.tenutiI.push(k); return;
        }
        sostituisci = true;                 // della revisione lo spartito si prende intero
      }
      if (v.mei) {
        if (mioMei && v.mei === mioMei) uguale = true;
        else if (mioMei && !sostituisci) tenuto = true;
        else { ovMetti(sid, o, v.mei); o.modificato = true; cambia = presa = true; }
      } else if (mioMei && sostituisci) { ovMetti(sid, o, null); o.modificato = false; cambia = presa = true; }
      // le strofe corrette sull'altro apparecchio: le prendo se qui non le ho corrette, o se devono sostituire le mie
      if (v.strofeOrig) {
        if (o.strofe && js(o.strofe) === js(v.strofe)) uguale = uguale || !v.mei;
        else if (o.strofe && !sostituisci) tenuto = true;
        else { o.strofe = v.strofe; cambia = true; }
      } else if (o.strofe && sostituisci) { delete o.strofe; cambia = true; }
      // le sillabe delle altre strofe corrette a mano: restano le mie, del file prendo quelle che qui non ho
      var u = sillabeUnisci(o.sillabeStrofe, v.sillabe, sostituisci);
      if (js(u.sil || null) !== js(o.sillabeStrofe || null)) { if (u.sil) o.sillabeStrofe = u.sil; else delete o.sillabeStrofe; cambia = true; }
      else if (v.sillabe && !u.tenuto) uguale = uguale || (!v.mei && !v.strofeOrig);
      if (u.tenuto) tenuto = true;
      // tonalit\u00e0 e velocit\u00e0 dell'ascolto scelte sull'altro apparecchio: solo se qui non ne ho scelte, e mai per uno
      // spartito corretto qui che resta com'\u00e8
      // "controllato" segnato sull'altro apparecchio: lo prendo se qui non c'\u00e8 (o se il file deve vincere)
      if (v.controllato && v.controllato !== o.controllato && (sostituisci || !o.controllato)) { o.controllato = v.controllato; cambia = true; }
      if (presa || !mioMei) {
        if (!o.tono && v.tono) { o.tono = v.tono; cambia = true; }
        if (!o.bpm && v.bpm) { o.bpm = v.bpm; cambia = true; }
      }
      // quello che lo spartito sa della revisione: quale versione ho preso, e il segno "rivisto" di chi cura il libro
      var meiOra = presa ? (v.mei || null) : (mioMei || null), stOra = statoIncluso(o, meiOra), comEra = js([o.rev || null, !!o.rivisto, !!o.revMod]);
      if (R) { o.rev = { n: R.n, f: stOra, v: sv }; delete o.revMod; if (v.rivisto) o.rivisto = true; else delete o.rivisto; }
      else {
        // un file qualsiasi preso cosi' com'e': da qui si capira' se poi lo spartito viene cambiato a mano
        if (stOra === sv && (meiOra || o.strofe || o.sillabeStrofe)) { o.rev = { n: (r0 && r0.n) || 0, f: stOra, v: sv }; delete o.revMod; }
        else if (o.rev) { if (o.rev.f !== stOra) o.revMod = 1; else delete o.revMod; }
        if (o.rivisto && stOra !== sl) { delete o.rivisto; es.senza_segno++; }      // il file lo ha cambiato: va rivisto di nuovo
      }
      if (cambia || comEra !== js([o.rev || null, !!o.rivisto, !!o.revMod])) ovPulisci(sid, o);
      if (R) { if (mossa === 'uguale') es.uguali++; else es.aggiornati++; return; }
      if (tenuto) es.tenuti.push(v.num || v.t);
      else if (cambia) es.aggiornati++;
      else if (uguale) es.uguali++;
      else es.inclusi++;
    }
    function voceMia(sid, v, k) {              // canto che l'app non contiene: sta tra gli spartiti del telefono
      var cera = !!miei()[sid], vecchio = cera ? (mioLeggi(sid) || {}) : {};
      var sostituisci = sostLibro, sv = statoVoce(v), r0 = revPulita(vecchio.rev), mossa = '';
      if (R) {
        mossa = R.scelte ? (R.prendi[k] ? 'prendi' : 'tieni') : revDecidi(cera, r0, cera ? statoMio(vecchio) : '', sv, !(vecchio.modificato && vecchio.mei) && !Array.isArray(vecchio.strofeOrig) && !vecchio.sillabeStrofe);
        if (cera && mossa === 'conflitto') { es.conflitti.push({ i: k, t: (v.num ? v.num + '. ' : '') + v.t, incerto: !r0 }); return; }      // si chiede, e intanto non si tocca
        if (cera && (mossa === 'tenuto' || mossa === 'tieni')) {
          // resta com'e' qui: ricordo quale versione della revisione ho visto, cosi' non viene chiesto di nuovo
          var timbro = { n: R.n, f: (r0 && r0.f) || '', v: sv };
          if (JSON.stringify(vecchio.rev || null) !== JSON.stringify(timbro) || vecchio.rivisto) { vecchio.rev = timbro; delete vecchio.rivisto; mioScrivi(vecchio); }
          es.tenuti.push(v.num || v.t); es.tenutiI.push(k); return;
        }
        sostituisci = true;                 // della revisione lo spartito si prende intero
      }
      var sp = JSON.parse(JSON.stringify(vecchio));
      sp.id = sid; sp.libro = libro; sp.numero = v.num; sp.titolo = v.t; sp.problemi = v.problemi; sp.melodia = v.melodia;
      // le strofe scritte sotto, come la musica: quelle corrette qui restano (sotto cambia solo l'originale), quelle
      // corrette sull'altro apparecchio arrivano con il loro originale
      var mieS = Array.isArray(vecchio.strofeOrig), tenuto = false, js = JSON.stringify;
      if (v.strofeOrig) {
        if (sostituisci || !mieS) { sp.strofe = v.strofe; sp.strofeOrig = v.strofeOrig; }
        else { sp.strofe = vecchio.strofe || []; tenuto = js(v.strofe) !== js(sp.strofe); }
      } else if (mieS && !sostituisci) {
        sp.strofe = vecchio.strofe || [];
        if (js(v.strofe) !== js(vecchio.strofeOrig)) { sp.strofeOrig = v.strofe; tenuto = true; }
      } else { sp.strofe = v.strofe; delete sp.strofeOrig; }
      if (sp.strofeOrig && js(sp.strofeOrig) === js(sp.strofe)) delete sp.strofeOrig;
      var u = sillabeUnisci(vecchio.sillabeStrofe, v.sillabe, sostituisci);
      if (u.sil) sp.sillabeStrofe = u.sil; else delete sp.sillabeStrofe;
      if (u.tenuto) tenuto = true;
      if (!cera && v.diCanto) sp.diCanto = true;
      if (v.controllato && (sostituisci || !sp.controllato)) sp.controllato = v.controllato;
      if (sp.musicxml === undefined) sp.musicxml = null;
      if (sp.mei === undefined) sp.mei = null;
      if (v.versione !== null) sp.versione = v.versione;
      var mio = !!(vecchio.modificato && vecchio.mei);
      if (v.mei) {
        if ((sostituisci || !mio) && v.corretto) { sp.mei = v.mei; sp.modificato = true; sp.musicxml = vecchio.musicxml || v.orig || v.xml; }
        else if (sostituisci || !mio) { sp.mei = v.mei; sp.modificato = false; sp.musicxml = null; }     // nato in MEI, senza correzioni: torna com'era
        else if (v.mei !== vecchio.mei) tenuto = true;
      } else if (mio && !sostituisci) {
        if (v.xml && !stessoXml(v.xml, vecchio.musicxml)) { sp.musicxml = v.xml; tenuto = true; }
      } else if (v.xml) { sp.musicxml = stessoXml(v.xml, vecchio.musicxml) ? vecchio.musicxml : v.xml; sp.mei = null; sp.modificato = false; }
      var tengo = mio && !sostituisci;               // un canto che tengo com'\u00e8 non prende nemmeno tono e velocit\u00e0 del file
      sp.tono = vecchio.tono || (tengo ? '' : v.tono) || '';
      if (!vecchio.bpm && v.bpm && !tengo) sp.bpm = v.bpm;
      var uguale = cera && ['libro', 'numero', 'titolo', 'musicxml', 'mei', 'tono', 'melodia', 'versione', 'bpm', 'controllato'].every(function (k) { return (vecchio[k] || null) === (sp[k] || null); }) &&
        !!vecchio.modificato === !!sp.modificato && JSON.stringify(vecchio.strofe || []) === JSON.stringify(sp.strofe) && JSON.stringify(vecchio.problemi || []) === JSON.stringify(sp.problemi) &&
        JSON.stringify(vecchio.strofeOrig || null) === JSON.stringify(sp.strofeOrig || null) && JSON.stringify(vecchio.sillabeStrofe || null) === JSON.stringify(sp.sillabeStrofe || null);
      // quello che lo spartito sa della revisione: quale versione ho preso, e il segno "rivisto" di chi cura il libro
      var stOra = statoMio(sp), comEra = JSON.stringify([vecchio.rev || null, !!vecchio.rivisto]);
      if (R) { sp.rev = { n: R.n, f: stOra, v: sv }; if (v.rivisto) sp.rivisto = true; else delete sp.rivisto; }
      else {
        if (stOra === sv) sp.rev = { n: (r0 && r0.n) || 0, f: stOra, v: sv };      // un file qualsiasi preso cosi' com'e': da qui si capira' se poi viene cambiato a mano
        if (sp.rivisto && cera && statoMio(vecchio) !== stOra) { delete sp.rivisto; es.senza_segno++; }      // il file lo ha cambiato: va rivisto di nuovo
      }
      if (tenuto && !R) es.tenuti.push(v.num || v.t);
      if (uguale || mossa === 'uguale') { es.uguali++; if (!uguale || comEra !== JSON.stringify([sp.rev || null, !!sp.rivisto])) mioScrivi(sp); return; }
      mioScrivi(sp);
      es[cera ? 'aggiornati' : 'nuovi']++;
    }
    function unaVoce(v, k) {
      var numero = String(v.numero === null || v.numero === undefined ? '' : v.numero).trim().slice(0, 12), titolo = String(v.titolo || '').trim().slice(0, 200);
      var nome = numero ? 'n. ' + numero : (titolo || '?');
      var strofe = (Array.isArray(v.strofe) ? v.strofe : []).slice(0, 80).filter(function (x) { return x && typeof x === 'object' && x.testo; }).map(function (x) { return { testo: String(x.testo).slice(0, 4000) }; });
      var problemi = (Array.isArray(v.problemi) ? v.problemi : []).slice(0, 20).map(function (x) { return String(x).slice(0, 400); });
      // le strofe com'erano prima delle correzioni fatte sull'altro apparecchio (null = non corrette)
      var strofeOrig = Array.isArray(v.strofe_originali) ? v.strofe_originali.slice(0, 80).filter(function (x) { return x && typeof x === 'object' && x.testo; }).map(function (x) { return { testo: String(x.testo).slice(0, 4000) }; }) : null;
      var melodia = String(v.melodia || '').trim().slice(0, 60) || null;
      return Promise.all([v.file ? testo(v.file) : null, v.mei ? testo(v.mei) : null, v.originale ? testo(v.originale) : null]).then(function (r) {
        var xml = r[0], mei = r[1], orig = r[2];
        if (xml !== null && xml.indexOf('<score-partwise') < 0) xml = null;
        if (orig !== null && orig.indexOf('<score-partwise') < 0) orig = null;
        if (mei !== null && mei.indexOf('<mei') < 0) mei = null;
        if ((v.file && xml === null) || !(xml || mei || strofe.length || melodia)) { es.errori.push(nome + ': manca il file dello spartito'); return; }
        var t = titolo || 'Senza titolo', num = numero.replace(/^0+/, '') || (numero ? '0' : '');
        var sid = slug(libro) + '-' + (num ? pad3(num) : slug(t).slice(0, 30));
        var voce = { num: num, t: t, xml: xml, mei: mei, orig: orig, corretto: !!(mei && (v.modificato || orig)), strofe: strofe, strofeOrig: strofeOrig, sillabe: sillabePulite(v.sillabe_strofe), diCanto: !!v.di_canto, rivisto: !!v.rivisto, problemi: problemi, controllato: typeof v.controllato === 'string' ? v.controllato.slice(0, 9000) : '', melodia: melodia, tono: /^[A-G][#b]?$/.test(String(v.tono || '')) ? String(v.tono) : '',
          bpm: typeof v.bpm === 'number' && v.bpm > 20 && v.bpm < 400 ? v.bpm : 0, versione: (typeof v.versione === 'number' || typeof v.versione === 'string') ? v.versione : null };
        es.ids.push(sid);
        try { if (inclusi[sid] && !miei()[sid]) voceInclusa(sid, voce, k); else voceMia(sid, voce, k); }
        catch (e) { es.errori.push(nome + ': ' + e.message); }
      });
    }
    var i = 0;
    function avanti() {
      while (R && R.scelte && i < elenco.length && !R.prendi[i] && !R.tieni[i]) i++;      // secondo giro di una revisione: solo le voci scelte
      if (i >= elenco.length) return Promise.resolve();
      var k = i, v = elenco[i++];
      return unaVoce(v, k).then(function () { return i % 25 ? null : new Promise(function (ok) { setTimeout(ok, 0); }); }).then(avanti);
    }
    return avanti().then(function () { App.save(); return es; });
  }
  function api(path, opts) {
    if (LOCAL) {
      if (!(opts && opts.method === 'POST')) return localApi(path);
      var q = {};
      (path.split('?')[1] || '').split('&').forEach(function (kv) { if (!kv) return; var i = kv.indexOf('='); q[decodeURIComponent(i < 0 ? kv : kv.slice(0, i))] = i < 0 ? '' : decodeURIComponent(kv.slice(i + 1)); });
      return localPost(path.replace(/\?.*$/, ''), opts._data, q);
    }
    return fetch('/api/' + path, opts).then(function (r) {
      return r.text().then(function (t) {
        var j; try { j = t ? JSON.parse(t) : null; } catch (e) { j = t; }
        if (!r.ok) throw new Error((j && j.errore) || ('errore ' + r.status));
        return j;
      });
    });
  }
  function post(path, data, raw) {
    return api(path, { method: 'POST', _data: data, body: raw ? data : JSON.stringify(data), headers: raw ? { 'Content-Type': 'application/octet-stream' } : { 'Content-Type': 'application/json' } });
  }
  function settings() {
    var db = App.db();
    if (!db.settings.spartiti) db.settings.spartiti = { zoom: (window.innerWidth < 700 ? 36 : 55), notation: 'it', dark: false };
    var sp = db.settings.spartiti;
    if (!sp.testo) sp.testo = 100;          // grandezza del testo cantato, in %
    if (sp.libro === undefined) sp.libro = !!window.IS_PC; // due pagine affiancate su schermo largo
    return sp;
  }

  // ---------------------------------------------------------------- Verovio
  var tk = null, tkPromise = null;
  function verovio() {
    if (tk) return Promise.resolve(tk);
    if (tkPromise) return tkPromise;
    tkPromise = new Promise(function (ok, ko) {
      var s = document.createElement('script');
      s.src = 'verovio-toolkit-wasm.js';
      s.onload = function () {
        function go() { try { tk = new window.verovio.toolkit(); ok(tk); } catch (e) { ko(e); } }
        if (window.verovio.module.calledRun) go(); else window.verovio.module.onRuntimeInitialized = go;
      };
      s.onerror = function () { ko(new Error('Verovio non caricato')); };
      document.head.appendChild(s);
    });
    return tkPromise;
  }

  // ---------------------------------------------------------------- tonalità
  var MAJ = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  var MIN = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'];
  var FIFTHS_MAJ = { '-7': 'Cb', '-6': 'Gb', '-5': 'Db', '-4': 'Ab', '-3': 'Eb', '-2': 'Bb', '-1': 'F', '0': 'C', '1': 'G', '2': 'D', '3': 'A', '4': 'E', '5': 'B', '6': 'F#', '7': 'C#' };
  var IDX = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, Fb: 4, F: 5, 'E#': 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11, Cb: 11 };
  var IT = { C: 'Do', D: 'Re', E: 'Mi', F: 'Fa', G: 'Sol', A: 'La', B: 'Si' };
  function keyName(en, notation, minor) {
    var r = en.charAt(0), acc = en.slice(1);
    var base = notation === 'en' ? r : IT[r];
    return base + (acc === '#' ? '\u266f' : acc === 'b' ? '\u266d' : '') + (minor ? (notation === 'en' ? 'm' : ' min') : '');
  }
  function fifthsOf(mei) {
    var m = /<keySig[^>]*\ssig="(\d)([sf])"/.exec(mei) || /\skey\.sig="(\d)([sf])"/.exec(mei);
    if (!m) return 0;
    return (m[2] === 's' ? 1 : -1) * parseInt(m[1], 10);
  }
  function lastHarm(mei) {
    var all = mei.match(/<harm\b[^>]*>([\s\S]*?)<\/harm>/g);
    if (!all || !all.length) return null;
    return all[all.length - 1].replace(/<[^>]+>/g, '').trim();
  }
  function originalKey(sp) {
    var f = fifthsOf(sp.mei || '');
    var maj = FIFTHS_MAJ[String(f)] || 'C';
    var lh = lastHarm(sp.mei || '');
    var minor = !!(lh && /^[A-G][#b\u266f\u266d]?(m(?!aj)|min|-)/.test(lh));
    return { maj: maj, idx: IDX[maj], minor: minor };
  }
  function shiftOf(sp) {
    if (!sp.tono) return 0;
    var o = originalKey(sp);
    var d = ((IDX[sp.tono] - o.idx) % 12 + 12) % 12;
    return d > 6 ? d - 12 : d;
  }
  function displayKey(sp, notation) {
    var o = originalKey(sp);
    var maj = sp.tono || o.maj;
    if (o.minor) return keyName(MIN[(IDX[maj] + 9) % 12], notation, true);
    return keyName(maj, notation, false);
  }

  // ---------------------------------------------------------------- accordi
  function toDisplayChord(t, notation) {
    t = (t || '').trim();
    if (!t) return t;
    var plain = t.replace(/\u266f/g, '#').replace(/\u266d/g, 'b');
    var out = notation === 'en' ? plain : (C && C.transformChord ? C.transformChord(plain, { notation: 'it', shift: 0 }) : plain);

    if (notation !== 'en') out = out.replace(/^((?:Do|Re|Mi|Fa|Sol|La|Si)[\u266f\u266d]?)m(?!aj|in)/, '$1m');
    return out;
  }
  // accordo scritto dall'utente (nel tono e nella notazione mostrati) -> inglese nel tono originale
  function toCanonicalChord(t, shift) {
    var plain = (t || '').trim().replace(/\u266f/g, '#').replace(/\u266d/g, 'b').replace(/\s+/g, '');
    if (!plain) return '';
    var c = C.parseChord(plain);
    if (!c) return null;
    var flat = fifthsOf(cur && cur.mei || '') < 0 || (/b/.test(c.acc) && fifthsOf(cur && cur.mei || '') === 0);
    return C.transformChord(plain, { notation: 'en', shift: -shift || 0, preferFlat: flat }).replace(/#/g, '\u266f').replace(/([A-G])b/g, '$1\u266d');
  }

  // ---------------------------------------------------------------- stato
  var index = null;
  var st = { q: '', libro: '*', scroll: 0 };
  var cur = null; // spartito aperto
  var view = { edit: false, sel: null, sp: 0 };
  var backTo = 'spartiti';

  function loadIndex(force) {
    if (index && !force) return Promise.resolve(index);
    return api('spartiti').then(function (l) { index = l || []; try { riallaccia(); } catch (e) { } return index; });
  }
  // Uno spartito aggiunto apposta per un canto di testo ha diCanto: finch\u00e9 un canto lo indica non compare tra gli
  // spartiti (elenco, libri, ricerca, precedente e successivo). Si apre dal canto: cos\u00ec il canto non si vede due volte.
  function puntati() { return App && App.spartitiPuntati ? App.spartitiPuntati() : {}; }
  function visibili() {
    var l = index || [];
    if (!l.some(function (x) { return x.diCanto; })) return l;
    var p = puntati();
    return l.filter(function (x) { return !(x.diCanto && p[x.id]); });
  }
  // Il triangolo "da controllare": lo spartito ha delle segnalazioni (lettura del PDF, testo sotto le note...) e
  // l'utente non le ha ancora segnate come controllate. 'controllato' tiene le segnalazioni viste: se un giorno
  // cambiano (libro riletto, file nuovo) il triangolo torna da solo.
  function firmaProblemi(p) { return (Array.isArray(p) ? p : []).join('\n'); }
  function daControllare(x) { return !!(x && x.problemi && x.problemi.length) && x.controllato !== firmaProblemi(x.problemi); }
  function triangoliAccesi() { return !App.triangoli || App.triangoli(); }
  // i libri nell'ordine scelto in "Gestisci libri"; quelli non ancora messi in ordine dopo, come arrivano
  function ordLibro(b) { var o = App && App.ordineSpartiti ? App.ordineSpartiti() : [], i = o.indexOf(b); return i < 0 ? 999 : i; }
  function books() {
    var b = [];
    visibili().forEach(function (x) { if (x.libro && b.indexOf(x.libro) < 0) b.push(x.libro); });
    var o = App && App.ordineSpartiti ? App.ordineSpartiti() : [];
    if (!o.length) return b;
    return b.map(function (x, i) { var j = o.indexOf(x); return [j < 0 ? 999 : j, i, x]; }).sort(function (p, q) { return p[0] - q[0] || p[1] - q[1]; }).map(function (p) { return p[2]; });
  }
  function numCmp(a, b) {
    var na = parseInt(a.numero, 10), nb = parseInt(b.numero, 10);
    if (a.libro !== b.libro) return (ordLibro(a.libro) - ordLibro(b.libro)) || String(a.libro).localeCompare(String(b.libro), 'it');
    if (!isNaN(na) && !isNaN(nb) && na !== nb) return na - nb;
    return String(a.titolo || '').localeCompare(String(b.titolo || ''), 'it');
  }

  // ---------------------------------------------------------------- elenco
  function renderLibrary() {
    var app = $('#app');
    app.innerHTML = '<div class="page">' +
      '<div class="bar"><button class="ib" id="toCanti" aria-label="Libri">' + App.ICON.back + '</button><div class="ttl">' + esc(st.libro === '*' ? 'Tutti gli spartiti' : st.libro) + '</div>' +
      '<button class="ib" id="spMenu" aria-label="Menu">' + App.ICON.more + '</button></div>' +
      '<div class="searchwrap">' + App.ICON.search.replace('<svg', '<svg class="sicon"') + '<input id="sq" type="search" autocomplete="off" placeholder="Cerca numero, titolo o parole\u2026" value="' + esc(st.q) + '"><button class="ib clear' + (st.q ? '' : ' hidden') + '" id="sclr">' + App.ICON.close + '</button></div>' +
      '<div class="chips" id="schips"></div><div class="list" id="slist"><div class="empty">Carico\u2026</div></div>' +
      '<button class="fab" id="sadd" aria-label="Importa">+</button></div>';
    $('#toCanti').onclick = function () { App.go('', true); };
    var q = $('#sq');
    q.addEventListener('input', function () { st.q = q.value; $('#sclr').classList.toggle('hidden', !q.value); renderList(); });
    $('#sclr').onclick = function () { st.q = ''; q.value = ''; $('#sclr').classList.add('hidden'); renderList(); };
    $('#sadd').onclick = importMenu;
    $('#spMenu').onclick = libraryMenu;
    loadIndex(true).then(function () { renderChips(); renderList(); $('#slist').scrollTop = st.scroll; })
      .catch(function (e) { $('#slist').innerHTML = '<div class="empty">Non riesco a leggere gli spartiti: ' + esc(e.message) + '<br>L\u2019app va avviata con \u201cAvvia Canti e Spartiti\u201d.</div>'; });
  }
  function renderChips() {
    var bs = books();
    if (st.libro !== '*' && bs.indexOf(st.libro) < 0) { st.libro = '*'; var tt = $('.page .bar .ttl'); if (tt) tt.textContent = 'Tutti gli spartiti'; }
    var cnt = {}, vis = visibili(); vis.forEach(function (x) { cnt[x.libro] = (cnt[x.libro] || 0) + 1; });
    var nDa = quantiDaControllare();
    if (!nDa) st.daCtrl = false;
    // "Da rivedere": mentre si sta rivedendo il libro scelto (PC)
    var nRiv = rivedo(st.libro) ? vis.filter(function (x) { return x.libro === st.libro && !x.rivisto; }).length : 0;
    if (!nRiv) st.daRiv = false;
    $('#schips').innerHTML = '<button class="chip' + (st.libro === '*' ? ' on' : '') + '" data-b="*">Tutti<span class="n">' + vis.length + '</span></button>' +
      bs.map(function (b) {
        // il pallino del colore, come nei filtri dei canti con accordi, quando per il libro ne è stato scelto uno
        var cb = App.coloreScelto ? App.coloreScelto('s:' + b) : '';
        return '<button class="chip' + (st.libro === b ? ' on' : '') + '" data-b="' + esc(b) + '">' + (cb ? '<i class="dot" style="background:' + cb + '"></i>' : '') + esc(b) + '<span class="n">' + cnt[b] + '</span></button>';
      }).join('') +
      (nDa ? '<button class="chip cwarn' + (st.daCtrl ? ' on' : '') + '" id="chDa">\u26a0 Da controllare<span class="n">' + nDa + '</span></button>' : '') +
      (nRiv ? '<button class="chip crev' + (st.daRiv ? ' on' : '') + '" id="chRivS">Da rivedere<span class="n">' + nRiv + '</span></button>' : '');
    if ($('#chDa')) $('#chDa').onclick = function () { st.daCtrl = !st.daCtrl; st.scroll = 0; renderChips(); renderList(); };
    if ($('#chRivS')) $('#chRivS').onclick = function () { st.daRiv = !st.daRiv; st.scroll = 0; renderChips(); renderList(); };
    if (st.daCtrl || st.daRiv) $('#schips').scrollLeft = $('#schips').scrollWidth;      // il filtro acceso resta in vista anche sugli schermi stretti
    $$('#schips .chip[data-b]').forEach(function (c) { c.onclick = function () { st.libro = c.dataset.b; renderChips(); renderList(); var t = $('.page .bar .ttl'); if (t) t.textContent = st.libro === '*' ? 'Tutti gli spartiti' : st.libro; }; });
  }
  // quanti spartiti del libro scelto hanno ancora il triangolo (0 se i triangoli sono spenti)
  function quantiDaControllare() {
    if (!triangoliAccesi()) return 0;
    return visibili().filter(function (x) { return (st.libro === '*' || x.libro === st.libro) && daControllare(x); }).length;
  }
  function renderList() {
    var el = $('#slist'); if (!el || !index) return;
    var r0 = searchIndex(st.q, st.libro), toks = r0.toks, items = r0.items;
    var tri = triangoliAccesi(), soloDa = !!st.daCtrl && tri, soloRiv = !!st.daRiv && rivedo(st.libro);
    if (soloDa) items = items.filter(daControllare);
    if (soloRiv) items = items.filter(function (x) { return !x.rivisto; });
    var ctHtml = soloDa || soloRiv ? '' : cantiResults(toks);
    var testa = soloDa || soloRiv ? '<div class="count">' + items.length + (soloRiv ? ' da rivedere' : '') + (soloDa ? ' da controllare' : '') + ' <button class="lnk" id="daNo">Mostra tutti</button></div>' : '';
    function legaDa() { var b = $('#daNo'); if (b) b.onclick = function () { st.daCtrl = false; st.daRiv = false; st.scroll = 0; renderChips(); renderList(); }; }
    if (!visibili().length && LOCAL) {
      el.innerHTML = '<div class="empty">' + ((App.db().spartitiEliminati || []).length ? 'Hai eliminato tutti gli spartiti.<br><br>Per riaverli apri il menu \u22ee qui sopra e scegli <b>Spartiti eliminati</b>.' : 'In questa versione non ci sono spartiti.') + '</div>';
      return;
    }
    if (!visibili().length) {
      el.innerHTML = '<div class="empty">Non ci sono ancora spartiti.<br><br>Tocca <b>+</b> e scegli <b>Importa un PDF di spartiti</b>:<br>l\u2019app legge il PDF e crea uno spartito per ogni inno.</div>';
      return;
    }
    if (!items.length) { el.innerHTML = testa + (ctHtml ? '<div class="count">Nessuno spartito trovato.</div>' + ctHtml : '<div class="empty">Nessuno spartito trovato.</div>'); bindList(el); legaDa(); return; }
    var max = 400;
    el.innerHTML = (testa || (toks.length ? '<div class="count">' + items.length + ' spartiti</div>' : '')) + items.slice(0, max).map(function (x) {
      var sub = x.haSpartito === false && x.melodia ? 'Melodia dell\u2019inno ' + esc(melodiaNum(x.melodia)) : esc(x.incipit || x.libro || '');
      var warn = tri && daControllare(x) ? ' <span class="warn" title="Da controllare">\u26a0</span>' : '';
      return '<div class="item" data-id="' + esc(x.id) + '"><div class="num' + (App.numSpartito ? App.numSpartito(x) : '') + '">' + esc(x.numero || '\u266a') + '</div><div class="main"><div class="t">' + esc(x.titolo || 'Senza titolo') + warn + (App.segnoRev ? App.segnoRev(spStato(x)) : '') + '</div><div class="s">' + sub + '</div></div>' +
        (x.tono ? '<div class="side">' + esc(keyName(x.tono, settings().notation, false)) + '</div>' : '') + '</div>';
    }).join('') + (items.length > max ? '<div class="count">\u2026 e altri ' + (items.length - max) + ': scrivi qualcosa per cercare</div>' : '') + ctHtml;
    bindList(el);
    legaDa();
  }
  function bindList(el) {
    $$('.item', el).forEach(function (it) {
      it.onclick = function () {
        st.scroll = el.scrollTop;
        if (it.dataset.c) { if (App.setQuery) App.setQuery(st.q); App.go('song/' + encodeURIComponent(it.dataset.c)); return; }
        backTo = 'spartiti'; App.go('spartito/' + it.dataset.id);
      };
    });
  }
  function searchIndex(q, libro) {
    var toks = norm(q).split(' ').filter(Boolean);
    var items = visibili().filter(function (x) {
      if (libro && libro !== '*' && x.libro !== libro) return false;
      if (!toks.length) return true;
      if (x._h === undefined) x._h = norm((x.numero || '') + ' ' + (x.titolo || '') + ' ' + (x.incipit || '') + ' ' + (x.parole || ''));
      var hay = x._h;
      return toks.every(function (t) { return /^\d+$/.test(t) ? (String(parseInt(x.numero, 10)) === t || hay.indexOf(t) >= 0) : hay.indexOf(t) >= 0; });
    }).sort(numCmp);
    if (toks.length === 1 && /^\d+$/.test(toks[0])) {
      items.sort(function (a, b) { return (String(parseInt(b.numero, 10)) === toks[0]) - (String(parseInt(a.numero, 10)) === toks[0]); });
    }
    return { items: items, toks: toks };
  }
  function cantiResults(toks) {
    if (!toks.length || st.libro !== '*' || !App.searchSongs || true) return '';
    var r = App.searchSongs(st.q);
    if (!r.length) return '';
    var max = 60;
    return '<div class="sechead">\u266b Canti con accordi <span>' + r.length + '</span></div>' + r.slice(0, max).map(function (c) {
      return '<div class="item ctitem" data-c="' + esc(c.id) + '"><div class="num">' + esc(c.number || '\u2022') + '</div><div class="main"><div class="t">' + esc(c.title) + '</div><div class="s">\u266b ' + esc(c.book || 'Senza libro') + '</div></div>' + (c.key ? '<div class="side">' + esc(c.key) + '</div>' : '') + '</div>';
    }).join('') + (r.length > max ? '<div class="count">\u2026 e altri ' + (r.length - max) + ' nella scheda Canti</div>' : '');
  }
  function melodiaNum(m) {
    var x = (index || []).filter(function (y) { return y.id === m; })[0];
    if (!x && LOCAL) x = (window.SPARTITI_INDICE || []).filter(function (y) { return y.id === m; })[0];
    return x ? x.numero : m;
  }


  function libraryMenu() {
    var items = LOCAL ? [] : [
      { label: 'Importa spartiti (PDF, Finale, MusicXML, foto)\u2026', fn: importMenu }
    ];
    if (LOCAL) items.push({ label: 'Importa un file dell\u2019app (.zip): libro, canto o correzioni\u2026', fn: importLibro });
    if (st.libro !== '*') items.push({ label: 'Esporta il libro \u201c' + st.libro + '\u201d (file .zip)\u2026', fn: function () { esportaLibro(st.libro); } });
    var tuttiMiei = LOCAL && st.libro !== '*' && (index || []).some(function (x) { return x.libro === st.libro; }) && (index || []).every(function (x) { return x.libro !== st.libro || x.mio; });
    if (st.libro !== '*' && (!LOCAL || tuttiMiei)) items.push({ label: 'Elimina tutti gli spartiti di \u201c' + st.libro + '\u201d', danger: true, fn: function () { deleteBook(st.libro); } });
    var nEl = nEliminati();
    if (nEl) items.push({ label: 'Spartiti eliminati (' + nEl + '): ripristina\u2026', fn: eliminatiDialog });
    if (st.libro !== '*' && st.libro !== SINGOLI && App.revisioneLibro) items.push({ label: 'Revisione del libro\u2026', fn: function () { App.revisioneLibro('s:' + st.libro); } });
    var conSegn = visibili().filter(function (x) { return (st.libro === '*' || x.libro === st.libro) && x.problemi && x.problemi.length; }).length;
    if (conSegn && App.triangoliMetti) {
      var nDa = quantiDaControllare();
      if (nDa) items.push({ label: st.daCtrl ? 'Mostra tutti gli spartiti' : 'Mostra solo gli spartiti da controllare \u26a0 (' + nDa + ')', fn: function () { st.daCtrl = !st.daCtrl; st.scroll = 0; renderChips(); renderList(); } });
      items.push({ label: triangoliAccesi() ? 'Nascondi tutti i triangoli \u26a0 \u201cda controllare\u201d' : 'Mostra i triangoli \u26a0 \u201cda controllare\u201d', fn: function () {
        var ora = !triangoliAccesi(); App.triangoliMetti(ora); st.daCtrl = false; renderChips(); renderList();
        App.toast(ora ? 'I triangoli si vedono di nuovo' : 'Triangoli nascosti: si riaccendono da questo menu o dalle Impostazioni');
      } });
    }
    items.push({ label: 'Impostazioni (notazione, grandezza, triangoli)', fn: settingsDialog });
    App.menu(items);
  }
  // Sul telefono gli spartiti sono dentro l'app: "eliminare" li toglie da elenco e ricerca, e si possono ripristinare.
  function eliminatiLocali() {
    var del = App.db().spartitiEliminati || [];
    return (window.SPARTITI_INDICE || []).filter(function (x) { return del.indexOf(x.id) >= 0; }).sort(numCmp);
  }
  function nEliminati() {
    // quanti spartiti eliminati si possono ripristinare (contano solo quelli che questa versione dell'app contiene)
    var del = LOCAL ? App.db().spartitiEliminati || [] : [];
    if (!del.length) return 0;
    return window.SPARTITI_INDICE ? eliminatiLocali().length : del.length;
  }
  function eliminatiDialog() {
    var l = eliminatiLocali();
    if (!l.length) { App.toast('Nessuno spartito eliminato'); return; }
    var p = App.modal('<h3>Spartiti eliminati</h3><p>Tocca uno spartito per rimetterlo nell\u2019elenco, con le modifiche che avevi fatto.</p>' +
      '<div style="max-height:46vh;overflow:auto;border:1px solid var(--line);border-radius:10px">' + l.map(function (x) {
        return '<div class="item" data-r="' + esc(x.id) + '" style="cursor:pointer"><div class="num">' + esc(x.numero || '\u266a') + '</div><div class="main"><div class="t">' + esc(x.titolo || 'Senza titolo') +
          '</div><div class="s">' + esc(x.libro || '') + '</div></div><div class="side" style="font-weight:600;color:var(--accent)">Ripristina</div></div>';
      }).join('') + '</div>' +
      '<div class="btns"><button class="btn" data-a="no">Chiudi</button><button class="btn pri" data-a="tutti">Ripristina tutti (' + l.length + ')</button></div>');
    function dietro() {
      // aggiorna la pagina che sta sotto la finestra, senza chiuderla
      loadIndex(true).then(function () {
        if ($('#slist')) { renderChips(); renderList(); }
        else if (App.refreshLibri) App.refreshLibri();
      });
    }
    $$('[data-r]', p).forEach(function (e) {
      e.onclick = function () {
        var id = e.dataset.r;
        post('ripristina_spartiti', [id]).then(function () {
          l = l.filter(function (x) { return x.id !== id; });
          e.remove(); App.toast('Spartito ripristinato'); dietro();
          if (!l.length) { App.closeModal(); return; }
          p.querySelector('[data-a=tutti]').textContent = 'Ripristina tutti (' + l.length + ')';
        });
      };
    });
    p.querySelector('[data-a=no]').onclick = function () { App.closeModal(); };
    p.querySelector('[data-a=tutti]').onclick = function () {
      var n = l.length;
      post('ripristina_spartiti', null).then(function () {
        App.closeModal(); App.toast(n === 1 ? 'Spartito ripristinato' : n + ' spartiti ripristinati'); dietro();
      });
    };
  }
  function deleteBook(b, poi) {
    var ids = visibili().filter(function (x) { return x.libro === b; }).map(function (x) { return x.id; });
    App.confirmBox('Eliminare ' + ids.length + ' spartiti?', 'Tutti gli spartiti di \u201c' + esc(b) + '\u201d (anche le modifiche agli accordi) verranno eliminati.' + (LOCAL ? ' Per riaverli vanno importati di nuovo.' : ' Il PDF originale non viene toccato.'), 'Elimina', function () {
      post('elimina_spartiti', ids).then(function () {
        App.toast('Eliminati'); st.libro = '*';
        if (App.revVia) { App.revVia('s:' + b); App.save(); }      // il libro non c'e' piu': nemmeno la sua revisione
        if (poi) loadIndex(true).then(poi, poi); else renderLibrary();
      }).catch(function (e) { App.toast(e.message); });
    }, true);
  }

  // ---------------------------------------------------------------- importazione
  // Ogni importazione (PDF, Finale, MusicXML, foto) chiede dove mettere gli spartiti:
  // libro nuovo (raccolta), libro che c'è già, oppure canto singolo.
  var SINGOLI = 'Canti singoli';
  function importMenu() {
    if (LOCAL) {
      App.menu([{ label: '\ud83d\udcda  Da un file dell\u2019app (.zip): un libro, un canto o le correzioni fatte sul PC', fn: importLibro },
        { label: '\ud83c\udfb5  Da un file MusicXML (.musicxml, .mxl) o MEI, per esempio scritto con MuseScore', fn: function () {
          legame = null;
          if (window.Android && window.Android.openFile) window.Android.openFile();
          else pickFiles('.musicxml,.xml,.mei', false, function (fs) { fs[0].text().then(function (t) { fileXml(fs[0].name, t); }); });
        } }]);
      return;
    }
    loadIndex().catch(function () { return []; }).then(function () {
      App.menu([
        { label: '\ud83c\udfbc  Da un PDF di spartiti (un libro intero o qualche pagina)', fn: importPdf },
        { label: '\ud83c\udfb9  Da file di Finale (.mus, .musx), anche pi\u00f9 di uno', fn: importFinale },
        { label: '\ud83c\udfb5  Da file MusicXML (.musicxml, .mxl), anche pi\u00f9 di uno', fn: importXml },
        { label: '\ud83d\udcda  Da un file dell\u2019app o da un libro gi\u00e0 pronto (.zip), anche con il testo sotto le note', fn: importLibro },
        { label: '\ud83d\udcf7  Da una foto dello spartito', fn: importFoto },
        { label: '\ud83d\udce5  Dalla cartella \u201cDa importare\u201d' + (cart.file.length ? ' (' + cart.file.length + ' file)' : ''), fn: cartApriDialog }
      ]);
    });
  }
  // gia: i file arrivano già scelti (dalla cartella "Da importare"), senza aprire la finestra dei file
  function pickFiles(accept, multiple, cb, gia) {
    if (Array.isArray(gia) && gia.length) { cb(multiple ? gia.slice() : gia.slice(0, 1)); return; }
    var inp = document.createElement('input'); inp.type = 'file'; inp.accept = accept; if (multiple) inp.multiple = true;
    inp.onchange = function () { var fs = Array.prototype.slice.call(inp.files || []); if (fs.length) cb(fs); };
    inp.click();
  }
  function guessBook(name) {
    var n = name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ');
    if (/inni\s+di\s+lode/i.test(n)) return 'Inni di Lode';
    if (/nuovi\s*canti\s*cristiani/i.test(n)) return 'Nuovi Canti Cristiani';
    return n.replace(/\s+/g, ' ').trim();
  }
  function realBooks() { return books().filter(function (b) { return b !== SINGOLI; }); }
  // def: { mode: 'nuovo' | 'esistente' | 'singolo', name: nome proposto, book: libro proposto }
  function destDefault(name, many) {
    var bs = realBooks();
    if (name && bs.indexOf(name) >= 0) return { mode: 'esistente', book: name, name: name };
    if (st.libro !== '*' && bs.indexOf(st.libro) >= 0) return { mode: 'esistente', book: st.libro, name: name };
    return { mode: many ? 'nuovo' : 'singolo', name: name };
  }
  function destHtml(def) {
    var bs = realBooks();
    return '<label>Dove li metto</label><div class="seg dest" id="idest">' +
      '<button data-v="nuovo">Libro nuovo</button>' +
      (bs.length ? '<button data-v="esistente">Libro che c\u2019\u00e8 gi\u00e0</button>' : '') +
      '<button data-v="singolo">Canto singolo</button></div>' +
      '<input id="idn" placeholder="Nome del nuovo libro (raccolta di canti)" value="' + esc(def.name || '') + '" style="margin-top:8px">' +
      '<select id="ide" style="margin-top:8px">' + bs.map(function (b) { return '<option' + (b === def.book ? ' selected' : '') + '>' + esc(b) + '</option>'; }).join('') + '</select>' +
      '<p id="idh" style="font-size:13px;color:var(--muted);margin:6px 0 0"></p>';
  }
  function destBind(p, def) {
    var mode = def.mode;
    if (mode === 'esistente' && !realBooks().length) mode = 'nuovo';
    function show() {
      $$('#idest button', p).forEach(function (b) { b.classList.toggle('on', b.dataset.v === mode); });
      $('#idn', p).classList.toggle('hidden', mode !== 'nuovo');
      $('#ide', p).classList.toggle('hidden', mode !== 'esistente');
      $('#idh', p).textContent = mode === 'nuovo' ? 'Crea una raccolta nuova con questo nome: la trovi tra i libri nella pagina principale.' :
        mode === 'esistente' ? 'Li aggiunge alla raccolta scelta.' : 'Va tra i \u201c' + SINGOLI + '\u201d, fuori dalle raccolte.';
    }
    $$('#idest button', p).forEach(function (b) { b.onclick = function () { mode = b.dataset.v; show(); }; });
    show();
    return function () {
      if (mode === 'esistente') return $('#ide', p).value;
      if (mode === 'singolo') return SINGOLI;
      var v = $('#idn', p).value.trim();
      if (!v) { App.toast('Scrivi il nome del libro'); $('#idn', p).focus(); }
      return v;
    };
  }
  function fileList(fs) {
    var n = fs.map(function (f) { return f.name; });
    return esc(n.slice(0, 3).join(', ') + (n.length > 3 ? ' e altri ' + (n.length - 3) : ''));
  }
  var BTNS = '<div class="btns"><button class="btn" data-a="no">Annulla</button><button class="btn pri" data-a="ok">Importa</button></div>';
  // ---- cartella "Da importare" (solo PC): chi ha passato i file viene avvisato quando sono stati importati davvero
  var giro = null;   // { file: [File, ognuno con .daCartella = nome nella cartella], fine: function (nomi) }
  function giroFatto(fs) {
    var g = giro; if (!g || !fs) return;
    var nomi = fs.filter(function (f) { return f && g.file.indexOf(f) >= 0; }).map(function (f) { return f.daCartella; });
    if (!nomi.length) return;                 // un'importazione partita da un'altra parte: non tocca la cartella
    g.file = g.file.filter(function (f) { return fs.indexOf(f) < 0; });
    if (!g.file.length) giro = null;
    g.fine(nomi);
  }
  // il libro proposto per i file che stanno in una sottocartella di "Da importare": il nome della sottocartella
  function destCartella(gia, def) {
    var n = Array.isArray(gia) && gia.libro; if (!n) return def;
    return realBooks().indexOf(n) >= 0 ? { mode: 'esistente', book: n, name: n } : { mode: 'nuovo', name: n };
  }
  function afterImport(libro, ids, errs, fatti) {
    index = null;
    giroFatto(fatti);
    // (cambiare pagina chiude le finestre: l'avviso si apre dopo)
    function avviso() {
      if (errs && errs.length) App.confirmBox(ids.length ? 'Importati ' + ids.length + ', non letti ' + errs.length : 'Importazione non riuscita',
        errs.slice(0, 8).map(esc).join('<br>') + (errs.length > 8 ? '<br>\u2026' : ''), 'OK', function () { });
    }
    var uno = ids.length === 1, dove = uno ? 'spartito/' + ids[0] : 'spartiti';
    st.libro = libro;
    if (uno) backTo = 'spartiti'; else st.q = '';
    if (ids.length > 1) App.toast(ids.length + ' spartiti importati in \u201c' + libro + '\u201d');
    if (decodeURIComponent(location.hash.replace(/^#\/?/, '')) === dove) { if (uno) renderScore(ids[0]); else renderLibrary(); avviso(); }
    else {
      window.addEventListener('hashchange', function una() { window.removeEventListener('hashchange', una); setTimeout(avviso, 0); });
      App.go(dove);
    }
  }
  function importPdf(gia) {
    pickFiles('.pdf,application/pdf', false, function (fs) {
      var f = fs[0], g = guessBook(f.name), def = destDefault(g, true);
      if (def.mode === 'esistente' && def.book !== g) def = { mode: 'nuovo', name: g };
      var p = App.modal('<h3>Importa spartiti da PDF</h3><p style="color:var(--muted);font-size:14px">' + esc(f.name) + '</p>' + destHtml(def) +
        '<label>Pagine (lascia vuoto per tutto il PDF)</label><div style="display:flex;gap:8px"><input id="ia" inputmode="numeric" placeholder="dalla"><input id="iz" inputmode="numeric" placeholder="alla"></div>' +
        '<p style="font-size:13px;color:var(--muted)">Funziona con i PDF \u201cdigitali\u201d (fatti al computer, per esempio con Finale). Per un canto solo indica le sue pagine. I canti gi\u00e0 presenti nel libro vengono aggiornati, tranne quelli che hai modificato.</p>' + BTNS, { center: true });
      var get = destBind(p, def);
      p.querySelector('[data-a=no]').onclick = function () { App.closeModal(); };
      p.querySelector('[data-a=ok]').onclick = function () {
        var libro = get(); if (!libro) return;
        var da = parseInt($('#ia').value, 10) || 0, a = parseInt($('#iz').value, 10) || 0;
        App.closeModal(true);
        runImport(f, libro, da, a);
      };
    }, gia);
  }
  function pollJob(jid, onTick, onDone, onErr, isStopped) {
    (function poll() {
      if (isStopped && isStopped()) return;
      api('job?id=' + jid).then(function (j) {
        if (j.stato === 'in corso') { if (onTick) onTick(j); setTimeout(poll, 600); }
        else if (j.stato === 'fatto') onDone(j);
        else onErr(j.errore || 'errore');
      }).catch(function () { setTimeout(poll, 1500); });
    })();
  }
  function runImport(f, libro, da, a) {
    App.modal('<h3>Leggo gli spartiti\u2026</h3><p id="ipp">Carico il PDF\u2026</p><div class="pbar"><div id="ipb"></div></div><div class="btns"><button class="btn" id="ipx">Annulla</button></div>', { center: true, locked: true });
    var jid = null, stop = false;
    $('#ipx').onclick = function () { stop = true; if (jid) post('annulla?id=' + jid, {}); App.closeModal(true); };
    function fail(msg) { App.closeModal(true); App.confirmBox('Importazione non riuscita', esc(msg), 'OK', function () { }); }
    f.arrayBuffer().then(function (buf) {
      return post('importa_pdf?nome=' + encodeURIComponent(f.name) + '&libro=' + encodeURIComponent(libro) + '&da=' + da + '&a=' + a, buf, true);
    }).then(function (r) {
      jid = r.job;
      pollJob(jid, function (j) {
        var t = $('#ipp'), b = $('#ipb');
        if (t) t.textContent = j.totale ? 'Pagina ' + j.fatte + ' di ' + j.totale + '\u2026' : 'Apro il PDF\u2026';
        if (b && j.totale) b.style.width = Math.round(j.fatte / j.totale * 100) + '%';
      }, function (j) {
        App.closeModal(true);
        index = null;
        st.libro = libro; st.q = '';
        App.toast(j.trovati ? 'Trovati ' + j.trovati + ' canti' : 'Nessuno spartito trovato in questo PDF');
        if (j.trovati) giroFatto([f]);
        if (!j.trovati) App.confirmBox('Nessuno spartito trovato', 'Il PDF sembra una scansione (immagini) o non contiene spartiti scritti con il computer. Per le pagine fotografate o scansionate prova \u201cDa una foto dello spartito\u201d.', 'OK', function () { });
        if (location.hash.replace(/^#/, '') === 'spartiti') renderLibrary(); else App.go('spartiti');
      }, fail, function () { return stop; });
    }).catch(function (e) { fail(e.message); });
  }
  function importXml(gia) {
    pickFiles('.musicxml,.xml,.mxl,.mei', true, function (fs) {
      var one = fs.length === 1, def = destCartella(gia, destDefault('', !one));
      var p = App.modal('<h3>' + (one ? 'Importa uno spartito' : 'Importa ' + fs.length + ' spartiti') + '</h3><p style="color:var(--muted);font-size:14px">' + fileList(fs) + '</p>' + destHtml(def) +
        (one ? '<label>Titolo (vuoto = quello scritto nel file)</label><input id="it"><label>Numero (facoltativo)</label><input id="inu" inputmode="numeric">' : '') + BTNS, { center: true });
      var get = destBind(p, def);
      p.querySelector('[data-a=no]').onclick = function () { App.closeModal(); };
      p.querySelector('[data-a=ok]').onclick = function () {
        var libro = get(); if (!libro) return;
        var extra = one ? '&titolo=' + encodeURIComponent($('#it').value.trim()) + '&numero=' + encodeURIComponent($('#inu').value.trim()) : '';
        App.closeModal(true);
        App.modal('<h3>Importo\u2026</h3><p id="ipp"></p><div class="pbar"><div id="ipb"></div></div>', { center: true, locked: true });
        var ids = [], errs = [], fatti = [];
        (function next(i) {
          if (i >= fs.length) { App.closeModal(true); afterImport(libro, ids, errs, fatti); return; }
          var t = $('#ipp'), b = $('#ipb');
          if (t) t.textContent = fs[i].name + ' (' + (i + 1) + ' di ' + fs.length + ')';
          if (b) b.style.width = Math.round(i / fs.length * 100) + '%';
          fs[i].arrayBuffer().then(function (buf) {
            return post('importa_xml?nome=' + encodeURIComponent(fs[i].name) + '&libro=' + encodeURIComponent(libro) + extra, buf, true);
          }).then(function (r) { ids.push(r.id); fatti.push(fs[i]); next(i + 1); }).catch(function (e) { errs.push(fs[i].name + ': ' + e.message); next(i + 1); });
        })(0);
      };
    }, gia);
  }
  // Libro già pronto: un file .zip con l'elenco dei canti (indice.json) e gli spartiti, per esempio un innario con
  // il testo sotto le note. Lo stesso canto viene aggiornato; quelli corretti a mano tengono la correzione.
  function importLibro(gia) {
    // sul telefono il file lo fa scegliere Android, che poi lo passa a window.onZipFile
    if (LOCAL && window.Android && window.Android.openFile && window.Android.outStart) { window.Android.openFile(); return; }
    pickFiles('.zip,application/zip', false, function (fs) {
      fs[0].arrayBuffer().then(function (buf) { apriLibro(fs[0].name, buf, fs[0]); }, function () { App.toast('Non riesco a leggere il file'); });
    }, gia);
  }
  window.onZipFile = function (nome, lung) {
    var dati;
    try { dati = window.Esporta.daAndroid(lung).buffer; } catch (e) { App.toast(e.message); return; }
    nome = String(nome || 'file.zip').split('/').pop();
    // un MusicXML compresso (.mxl) \u00e8 uno zip anche lui: va agli spartiti, non ai file dell'app
    mxlTesto(dati).then(function (xml) {
      if (xml) return fileXml(nome, xml);
      legame = null;
      return loadIndex().catch(function () { return []; }).then(function () { apriLibro(nome, dati); });
    });
  };
  function apriLibro(nome, dati, file) {
    function fail(msg) { App.closeModal(true); App.confirmBox('Importazione non riuscita', esc(msg), 'OK', function () { }); }
    App.modal('<h3>Apro il file\u2026</h3><p style="color:var(--muted);font-size:14px">' + esc(nome) + '</p>', { center: true, locked: true });
    post('importa_libro?guarda=1', dati, true).then(function (info) {
      App.closeModal(true);
      if (info.revisione && info.revisione.numero) { revArrivata(nome, dati, file, info); return; }      // la revisione di un libro
      var uno = info.canti === 1, g = info.libro || (uno ? SINGOLI : guessBook(nome.replace(/\.(libro|spartito)\.zip$/i, '.zip'))), bs = realBooks();
      var def = g === SINGOLI ? { mode: 'singolo', name: '' } : (bs.indexOf(g) >= 0 ? { mode: 'esistente', book: g, name: g } : { mode: 'nuovo', name: g });
      var cosa = (uno ? 'un canto' : info.canti + ' canti') + (info.con_testo ? ', ' + (info.con_testo === info.canti ? (uno ? 'con' : 'tutti con') : info.con_testo + ' con') + ' il testo sotto le note' : '') +
        (info.corretti ? ', ' + (uno ? 'corretto' : info.corretti + ' corretti') + ' a mano' : '');
      var spiega = LOCAL ? 'Dei canti che l\u2019app contiene gi\u00e0 arrivano le correzioni; gli altri vengono aggiunti. Quelli che hai corretto tu su questo telefono restano come li hai lasciati.' :
        'I canti che il libro ha gi\u00e0 vengono aggiornati. Quelli che hai corretto tu restano come li hai lasciati: sotto cambia solo l\u2019originale, quello a cui torni con \u201cAnnulla tutte le modifiche\u201d.';
      var p = App.modal('<h3>' + (uno ? 'Importa uno spartito' : 'Importa un libro') + '</h3><p style="color:var(--muted);font-size:14px">' + esc(nome) + ': ' + cosa + '</p>' + destHtml(def) +
        '<p style="font-size:13px;color:var(--muted)">' + spiega + '</p>' +
        '<label style="display:flex;gap:10px;align-items:center;margin:0;padding:6px 0;color:var(--fg);font-size:15px"><input type="checkbox" id="ils" style="width:20px;height:20px;flex:none">Sostituisci anche i canti che ho corretto io (le mie correzioni si perdono)</label>' + BTNS, { center: true });
      var sing = p.querySelector('#idest [data-v=singolo]'); if (sing && !uno && g !== SINGOLI) sing.style.display = 'none';
      var get = destBind(p, def);
      p.querySelector('[data-a=no]').onclick = function () { App.closeModal(); };
      p.querySelector('[data-a=ok]').onclick = function () {
        var libro = get(); if (!libro) return;
        var sost = $('#ils').checked;
        App.closeModal(true);
        App.modal('<h3>Importo\u2026</h3><p style="color:var(--muted);font-size:14px">' + esc(libro) + '</p>', { center: true, locked: true });
        post('importa_libro?libro=' + encodeURIComponent(libro) + (sost ? '&sostituisci=1' : ''), dati, true).then(function (r) {
          // rileggendo l'elenco gli spartiti "di un canto" arrivati con il file si riattaccano ai loro canti (riallaccia)
          index = null;
          return loadIndex().catch(function () { return []; }).then(function () { return r; });
        }).then(function (r) {
          return coloreDelFile(dati).then(function (cf) {
            if (cf.colore && cf.libro && cf.libro === r.libro && App.coloreScelto && !App.coloreScelto('s:' + r.libro)) { App.coloreMetti('s:' + r.libro, cf.colore); App.save(); }
            if (coloriSpDalFile(cf, r.libro)) App.save();
            return r;
          });
        }).then(function (r) {
          App.closeModal(true);
          st.libro = r.libro; st.q = '';
          var pt = puntati(), att = (r.ids || []).filter(function (id) { return pt[id] && (index || []).some(function (x) { return x.id === id && x.diCanto; }); });
          if (file && (r.nuovi || r.aggiornati || r.uguali || (r.tenuti && r.tenuti.length))) giroFatto([file]);
          var righe = [];
          if (r.nuovi) righe.push(r.nuovi + (r.nuovi === 1 ? ' canto nuovo' : ' canti nuovi'));
          if (r.aggiornati) righe.push(r.aggiornati + (r.aggiornati === 1 ? ' canto aggiornato' : ' canti aggiornati'));
          if (r.uguali) righe.push(r.uguali + (r.uguali === 1 ? ' era gi\u00e0 uguale' : ' erano gi\u00e0 uguali'));
          if (r.inclusi) righe.push(r.inclusi + (r.inclusi === 1 ? ' \u00e8 gi\u00e0 nell\u2019app e resta com\u2019\u00e8' : ' sono gi\u00e0 nell\u2019app e restano come sono'));
          var t = esc(righe.join(', ') || 'Nessun canto') + '.';
          if (r.tenuti && r.tenuti.length) t += '<br><br>' + (r.tenuti.length === 1 ? 'Un canto lo avevi corretto tu e resta come lo hai lasciato' : r.tenuti.length + ' canti li avevi corretti tu e restano come li hai lasciati') +
            ' (n. ' + esc(r.tenuti.slice(0, 40).join(', ')) + (r.tenuti.length > 40 ? '\u2026' : '') + ').' + (LOCAL ? ' Per prendere la versione del file importalo di nuovo con la spunta su \u201cSostituisci\u201d.' : ' Per vedere la versione del libro apri il canto, tocca \u22ee e scegli \u201cAnnulla tutte le modifiche\u201d.');
          if (r.senza_segno) t += '<br><br>' + (r.senza_segno === 1 ? 'Uno spartito segnato come rivisto \u00e8 cambiato con questo file: il segno \u201crivisto\u201d \u00e8 stato tolto.'
            : r.senza_segno + ' spartiti segnati come rivisti sono cambiati con questo file: il segno \u201crivisto\u201d \u00e8 stato tolto.');
          if (r.errori && r.errori.length) t += '<br><br>Non letti: ' + r.errori.slice(0, 8).map(esc).join('; ') + (r.errori.length > 8 ? '\u2026' : '');
          if (att.length) t += '<br><br>' + (att.length === 1 ? 'Uno spartito \u00e8 la melodia di un canto di testo: l\u2019ho attaccato al suo canto. Non compare nell\u2019elenco degli spartiti: si apre'
            : att.length + ' spartiti sono la melodia di canti di testo: li ho attaccati ai loro canti. Non compaiono nell\u2019elenco degli spartiti: si aprono') + ' dal canto, con il pulsante \u201c\u266a Spartito\u201d.';
          // un canto solo, andato liscio: si apre e basta. Altrimenti il riepilogo, sopra l'elenco del libro.
          // (cambiare pagina chiude le finestre: il riepilogo si apre dopo)
          var liscio = uno && r.ids && r.ids.length === 1 && (r.nuovi || r.aggiornati || r.uguali) && !(r.tenuti && r.tenuti.length) && !(r.errori && r.errori.length);
          var dove = liscio ? 'spartito/' + r.ids[0] : 'spartiti';
          function dopo() {
            if (liscio) { App.toast((r.nuovi ? 'Spartito importato' : (r.aggiornati ? 'Spartito aggiornato' : 'Lo spartito era gi\u00e0 uguale')) + (att.length ? '. \u00c8 la melodia di un canto di testo: l\u2019ho attaccato al suo canto' : '')); return; }
            var p2 = App.modal('<h3>' + (uno ? 'Spartito importato' : 'Libro importato') + ' in \u201c' + esc(r.libro) + '\u201d</h3><p>' + t + '</p><div class="btns"><button class="btn pri" data-a="ok">OK</button></div>', { center: true });
            p2.querySelector('[data-a=ok]').onclick = function () { App.closeModal(true); };
          }
          if (liscio) backTo = 'spartiti';
          if (decodeURIComponent(location.hash.replace(/^#\/?/, '')) === dove) { if (liscio) renderScore(r.ids[0]); else renderLibrary(); dopo(); }
          else {
            window.addEventListener('hashchange', function una() { window.removeEventListener('hashchange', una); setTimeout(dopo, 0); });
            App.go(dove);
          }
        }).catch(function (e) { fail(e.message); });
      };
    }).catch(function (e) { fail(e.message); });
  }

  // ---------------------------------------------------------------- revisioni dei libri di spartiti (dalla 1.17 / 0.22)
  // Chi cura un libro segna gli spartiti come rivisti e crea la revisione, dal PC: due file .libro.zip che portano scritti
  // numero e data, il libro intero e l'aggiornamento con i soli spartiti corretti o rivisti. Chi li apre aggiorna il
  // libro: gli spartiti che non ha toccato si aggiornano da soli, per quelli che ha corretto per conto suo l'app chiede.
  // Le finestre e il registro delle revisioni (db.revisioni['s:Libro']) sono quelli dei canti con accordi, in app.js.
  function rivedo(libro) { return !LOCAL && !!libro && libro !== '*' && libro !== SINGOLI && !!(App.revLavoro && App.revLavoro('s:' + libro)); }
  // come si vede uno spartito nell'elenco: 'rivisto', 'mio' (in un libro ricevuto con una revisione: cambiato da me) oppure ''
  function spStato(x) {
    var r = App.revDi ? App.revDi('s:' + x.libro) : null;
    if (r && r.n && !r.mia && (x.revN === undefined ? (x.modificato || x.strofeCorrette || x.sillabeCorrette) : x.revMod)) return 'mio';
    return x.rivisto ? 'rivisto' : '';
  }
  // quanti spartiti del libro sono rivisti, e quanti sono cambiati dopo l'ultima revisione
  function revContaSp(nome) {
    if (!index) return null;
    var l = visibili().filter(function (x) { return x.libro === nome; }), r = App.revDi('s:' + nome);
    function cambiato(x) { return x.revN === undefined ? (r.mia ? true : !!(x.modificato || x.strofeCorrette || x.sillabeCorrette)) : (!!x.revMod || (!!r.mia && x.revN !== r.n)); }
    return { tot: l.length, rivisti: l.filter(function (x) { return x.rivisto; }).length, cambiati: r && r.n ? l.filter(cambiato).length + (r.toltiDopo || 0) : l.length };
  }
  // gli spartiti che escono nel file di aggiornamento: corretti, rivisti, cambiati o aggiunti dopo l'ultima revisione,
  // e quelli gia' usciti in un aggiornamento (chi ha saltato una revisione li deve trovare ancora)
  function revDentro(nome) {
    var r = App.revDi('s:' + nome) || {};
    return visibili().filter(function (x) { return x.libro === nome; }).sort(numCmp).filter(function (x) {
      return !!(x.modificato || x.strofeCorrette || x.sillabeCorrette || x.rivisto || x.revD || x.revMod || (x.controllato && !daControllare(x)) || (r.n && r.mia && x.revN !== r.n));
    });
  }
  // il pulsante rapido nella barra dello spartito: c'e' mentre si sta rivedendo il suo libro (sul PC)
  // il colore del singolo spartito (dalla PC 1.18 / 0.23): sta tra i dati dell'app, per id, e non nello spartito
  function coloreSpScegli() {
    if (!cur || !App.pickColoreCanto) return;
    var id = cur.id, libro = cur.libro && cur.libro !== SINGOLI ? cur.libro : '';
    App.pickColoreCanto({ tipo: 'spartito', titolo: (cur.numero ? cur.numero + '. ' : '') + (cur.titolo || ''), libro: libro, attuale: App.coloreSpartito(id), metti: function (c) {
      App.coloreSpMetti(id, c); App.save();
      App.toast(c ? 'Colore scelto: \u00e8 quello del numero, negli elenchi e nella ricerca' : (libro ? 'Lo spartito torna al colore del suo libro' : 'Colore tolto'));
    } });
  }
  function rivistoSpTasto() {
    var b = $('#spRv'); if (!b || !cur) return;
    b.classList.toggle('hidden', !rivedo(cur.libro));
    b.classList.toggle('on', !!cur.rivisto);
    b.title = cur.rivisto ? 'Rivisto: tocca per togliere il segno' : 'Segna questo spartito come rivisto';
  }
  function rivistoSp() {
    if (!cur || LOCAL) return;
    var ora = !cur.rivisto, k = 's:' + cur.libro, gia = App.revLavoro(k);
    saveCur({ rivisto: ora }).then(function (ok) {
      if (!ok) return;
      if (ora) cur.rivisto = true; else delete cur.rivisto;
      if (ora && !gia) { App.revMetti(k, { lavoro: true }); App.save(); }
      App.toast(ora ? 'Segnato come rivisto' + (gia ? '' : ': da adesso in alto c\u2019\u00e8 il pulsante \u2713') : 'Segno \u201crivisto\u201d tolto');
      rivistoSpTasto();
    });
  }
  // ---- creare la revisione (PC): che cosa esce
  function revScelteSp(nome) {
    if (LOCAL) return null;
    var tutti = visibili().filter(function (x) { return x.libro === nome; }).length, agg = revDentro(nome).length;
    return { html: '<p style="font-size:14px;margin:12px 0 0">Escono due file:</p><ul class="revl" id="rvDue"><li><b>il libro intero</b> (' + App.plurale(tutti, 'uno spartito', 'spartiti') + '), per chi non ha ancora questo libro</li>' +
      '<li><b>l\u2019aggiornamento</b>, pi\u00f9 piccolo, per chi il libro ce l\u2019ha gi\u00e0: ' + (agg ? App.plurale(agg, 'uno spartito', 'spartiti') + ' (quelli corretti, rivisti o aggiunti dopo l\u2019ultima revisione)' : 'adesso sarebbe vuoto, perch\u00e9 nessuno spartito \u00e8 corretto o rivisto, e non viene creato') + '</li></ul>' };
  }
  function revCreaSp(info, opz) {
    var libro = info.libro, k = 's:' + libro, rifai = !!(opz && opz.rifai);
    function blocco(parte) { return { libro: libro, numero: info.numero, data: info.data, nota: info.nota || '', parte: parte, id: info.id, storia: info.storia || [] }; }
    loadIndex(true).then(function () {
      var tutti = visibili().filter(function (x) { return x.libro === libro; }).sort(numCmp), agg = revDentro(libro);
      if (!tutti.length) { App.toast('In questo libro non ci sono spartiti'); return null; }
      var base = App.nomeFileRev(libro) + ' - revisione ' + info.numero, file = [], arch = null, avvisi = [];
      // prima si preparano i file (si puo' ancora annullare), poi si salvano tutti e due
      function prepara(lista, nome, parte, titolo) {
        return new Promise(function (ok, ko) {
          faiLibro(libro, lista, nome, 'salva', { rev: blocco(parte), titolo: titolo, no: ko, fine: function (bytes, indice, avv) { avvisi = avvisi.concat(avv || []); ok({ nome: nome, bytes: bytes }); } });
        });
      }
      // il programma scrive il file nella cartella Download e ne tiene una copia in Dati\revisioni
      function salva(x) {
        return App.revArchivia(x.nome, x.bytes, true).catch(function (e) { return { errore: e.message }; }).then(function (a) {
          if (a && a.errore) arch = a;
          if (!(a && a.download) && !salvaFuori(x.nome, x.bytes, 'application/zip', 'salva')) throw new Error('non riesco a salvare il file');
          file.push(x.nome);
        });
      }
      var pronti = [];
      return prepara(tutti, base + '.libro.zip', 'intero', 'Preparo il libro intero\u2026').then(function (x) {
        pronti.push(x);
        return agg.length ? prepara(agg, base + ' - aggiornamento.libro.zip', 'aggiornamento', 'Preparo l\u2019aggiornamento\u2026').then(function (y) { pronti.push(y); }) : null;
      }).then(function () { return salva(pronti[0]); }).then(function () { return pronti[1] ? salva(pronti[1]) : null; }).then(function () {
        // da adesso ogni spartito del libro ricorda com'era in questa revisione
        return post('revisione_spartiti', { libro: libro, numero: info.numero, dentro: agg.map(function (x) { return x.id; }) });
      }).then(function () { return loadIndex(true).catch(function () { }); }).then(function () {
        App.revFatta(k, info, rifai);
        var testo = file.length > 1 ? 'Il primo \u00e8 il libro intero (' + App.plurale(tutti.length, 'uno spartito', 'spartiti') + '), per chi non ha ancora il libro. Il secondo, \u201caggiornamento\u201d (' + App.plurale(agg.length, 'uno spartito', 'spartiti') + '), \u00e8 pi\u00f9 piccolo: \u00e8 quello da mandare a chi il libro ce l\u2019ha gi\u00e0, anche sul telefono.'
          : '\u00c8 il libro intero (' + App.plurale(tutti.length, 'uno spartito', 'spartiti') + '). Il file di aggiornamento non \u00e8 stato creato, perch\u00e9 nessuno spartito \u00e8 corretto o rivisto.';
        if (avvisi.length) testo += '<br><br>Da guardare: ' + avvisi.slice(0, 10).map(esc).join('; ') + (avvisi.length > 10 ? '\u2026' : '');
        App.revDetto(info, file, arch, { rifai: rifai, testo: testo });
        if ($('#slist')) { renderChips(); renderList(); }
      });
    }).catch(function (e) { if (e && e.message === 'annullato') return; App.toast('Revisione non creata: ' + ((e && e.message) || e)); });
  }
  // ---- una revisione che arriva in un file
  function revFallita(msg) { App.closeModal(true); App.confirmBox('Revisione non applicata', esc(msg), 'OK', function () { }); }
  function revAttesa(libro, n) { App.modal('<h3>Aggiorno il libro\u2026</h3><p style="color:var(--muted);font-size:14px">' + esc(libro) + ', revisione ' + n + '</p>', { center: true, locked: true }); }
  function revRigheSp(r) {
    var t = [];
    if (r.aggiornati) t.push(App.plurale(r.aggiornati, 'uno spartito aggiornato', 'spartiti aggiornati'));
    if (r.nuovi) t.push(App.plurale(r.nuovi, 'uno spartito nuovo', 'spartiti nuovi'));
    if (r.uguali) t.push(r.uguali === 1 ? 'uno spartito era gi\u00e0 uguale' : r.uguali + ' spartiti erano gi\u00e0 uguali');
    if (!t.length) t.push('nessuno spartito da aggiornare');
    return t;
  }
  // prima finestra: che revisione e', in quale libro va. Poi il primo giro fa tutto quello che non ha bisogno di chiedere.
  function revArrivata(nome, dati, file, info, dest) {
    var rv = info.revisione, delFile = rv.libro || info.libro || guessBook(nome.replace(/\.(libro|spartito)\.zip$/i, '.zip')), bs = realBooks();
    var scelto = dest || delFile, r = App.revDi('s:' + scelto), ho = bs.indexOf(scelto) >= 0, agg = rv.parte === 'aggiornamento';
    var incluso = LOCAL && (window.SPARTITI_INDICE || []).some(function (x) { return x.libro === scelto; }), altri = '';
    // il libro qui puo' avere un altro nome: si puo' scegliere quale aggiornare
    if (bs.indexOf(delFile) < 0 && bs.length) altri += '<label>Libro da aggiornare</label><select id="revDest"><option value="">\u2014 Nuovo libro \u201c' + esc(delFile) + '\u201d \u2014</option>' +
      bs.map(function (b) { return '<option' + (b === scelto ? ' selected' : '') + '>' + esc(b) + '</option>'; }).join('') + '</select>';
    if (agg && !ho) altri += '<p class="revavv" id="revSolo">In questo file ci sono solo gli spartiti corretti o rivisti. Il libro qui non c\u2019\u00e8: per averlo tutto serve il file del libro intero, quello che non ha \u201caggiornamento\u201d nel nome.</p>';
    var righe = [(info.canti === 1 ? 'uno spartito nel file' : info.canti + ' spartiti nel file') + (agg ? ': quelli corretti o rivisti' : ': il libro intero')];
    if (ho) {
      righe.push(incluso ? 'degli spartiti che l\u2019app contiene gi\u00e0 arrivano le correzioni' : 'gli spartiti che non hai toccato vengono aggiornati');
      righe.push('per quelli che hai corretto tu l\u2019app chiede subito dopo, prima di sostituirli');
    }
    var w = App.revFinestra({ libro: scelto, tipo: 'spartiti', n: rv.numero, data: rv.data, nota: rv.nota, attuale: r && r.n ? r : null, nuovoLibro: !ho, righe: righe, conflitti: [], tenuti: 0, tolti: [],
      cosa: ['spartito', 'spartiti'], altra: !App.revContinua(r, rv), altri: altri,
      ok: function () { revPrimoGiro(dati, file, info, scelto); }, no: function () { } });
    var sel = $('#revDest', w);
    if (sel) sel.onchange = function () { App.closeModal(true); revArrivata(nome, dati, file, info, sel.value || delFile); };
  }
  function revPrimoGiro(dati, file, info, libro) {
    var rv = info.revisione;
    revAttesa(libro, rv.numero);
    post('importa_libro?libro=' + encodeURIComponent(libro) + '&rev=1', dati, true).then(function (r) {
      index = null;
      // rileggendo l'elenco gli spartiti "di un canto" arrivati con il file si riattaccano ai loro canti (riallaccia)
      return loadIndex().catch(function () { return []; }).then(function () { return coloreDelFile(dati); }).then(function (cf) {
        var k = 's:' + r.libro;
        if (cf.colore && cf.libro && cf.libro === r.libro && App.coloreScelto && !App.coloreScelto(k)) App.coloreMetti(k, cf.colore);
        coloriSpDalFile(cf, r.libro);
        // il libro adesso e' a questa revisione
        App.revMetti(k, { n: rv.numero, data: rv.data, nota: rv.nota, mia: false, quando: new Date().toISOString(), toltiDopo: 0, id: rv.id, st: rv.storia && rv.storia.length ? rv.storia : null });
        delete App.revSaltate()[k];
        App.save();
        App.closeModal(true);
        if (file) giroFatto([file]);
        st.libro = r.libro; st.q = ''; st.daRiv = false;
        if (r.conflitti && r.conflitti.length) revChiedi(dati, info, r); else revFine(dati, info, r, null, false);
      });
    }).catch(function (e) { revFallita(e.message); });
  }
  // seconda finestra, solo se serve: gli spartiti cambiati sia qui sia nella revisione, uno per uno
  function revChiedi(dati, info, r1) {
    var rv = info.revisione, conf = r1.conflitti || [];
    App.revFinestra({ dopo: true, libro: r1.libro, tipo: 'spartiti', n: rv.numero, data: rv.data, nota: '', attuale: null, nuovoLibro: false, righe: revRigheSp(r1),
      conflitti: conf.map(function (c) { return { id: c.i, t: c.t, incerto: !!c.incerto }; }), tenuti: (r1.tenutiI || []).length, tolti: [], cosa: ['spartito', 'spartiti'], incertiSpunta: false,
      ok: function (prendi, togli, anche) {
        var si = [], no = [];
        conf.forEach(function (c) { (prendi[c.i] ? si : no).push(c.i); });
        if (anche) si = si.concat(r1.tenutiI || []);
        revSecondoGiro(dati, info, r1, si, no, !!anche);
      },
      no: function () { revSecondoGiro(dati, info, r1, [], conf.map(function (c) { return c.i; }), false); } });
  }
  function revSecondoGiro(dati, info, r1, si, no, anche) {
    revAttesa(r1.libro, info.revisione.numero);
    post('importa_libro?libro=' + encodeURIComponent(r1.libro) + '&rev=1&passo=2&prendi=' + si.join(',') + '&tieni=' + no.join(','), dati, true).then(function (r2) {
      index = null;
      return loadIndex().catch(function () { return []; }).then(function () { App.closeModal(true); revFine(dati, info, r1, r2, anche); });
    }).catch(function (e) { revFallita(e.message); });
  }
  // il riepilogo, sopra l'elenco del libro
  function revFine(dati, info, r1, r2, anche) {
    var rv = info.revisione, t = esc(revRigheSp(r1).join(', ')) + '.';
    t = t.charAt(0).toUpperCase() + t.slice(1);
    var presi = r2 ? (r2.aggiornati || 0) : 0, lasciati = r2 ? (r2.tenuti || []) : [], zitti = anche ? [] : (r1.tenuti || []);
    function numeri(l) { return ' (n. ' + esc(l.slice(0, 40).join(', ')) + (l.length > 40 ? '\u2026' : '') + ')'; }
    if (presi) t += '<br><br>' + (presi === 1 ? 'Uno spartito cambiato da te \u00e8 stato sostituito con la revisione.' : presi + ' spartiti cambiati da te sono stati sostituiti con la revisione.');
    if (lasciati.length) t += '<br><br>' + (lasciati.length === 1 ? 'Uno spartito resta come lo avevi tu' : lasciati.length + ' spartiti restano come li avevi tu') + numeri(lasciati) + '. Se cambi idea, apri di nuovo il file della revisione.';
    if (zitti.length) t += '<br><br>' + (zitti.length === 1 ? 'Uno spartito cambiato da te resta com\u2019\u00e8' : zitti.length + ' spartiti cambiati da te restano come sono') + numeri(zitti) +
      ': nella revisione ' + (zitti.length === 1 ? 'non \u00e8 cambiato' : 'non sono cambiati') + ' dall\u2019ultima volta che l\u2019hai vista.';
    if (r1.errori && r1.errori.length) t += '<br><br>Non letti: ' + r1.errori.slice(0, 8).map(esc).join('; ') + (r1.errori.length > 8 ? '\u2026' : '');
    var pt = puntati(), att = (r1.ids || []).filter(function (id) { return pt[id] && (index || []).some(function (x) { return x.id === id && x.diCanto; }); });
    if (att.length) t += '<br><br>' + (att.length === 1 ? 'Uno spartito \u00e8 la melodia di un canto di testo: resta attaccato al suo canto e si apre' : att.length + ' spartiti sono la melodia di canti di testo: restano attaccati ai loro canti e si aprono') + ' dal canto, con il pulsante \u201c\u266a Spartito\u201d.';
    function mostra() {
      var p = App.modal('<h3>\u201c' + esc(r1.libro) + '\u201d \u00e8 alla revisione ' + rv.numero + '</h3><p>' + t + '</p><div class="btns">' +
        (zitti.length ? '<button class="btn" data-a="anche">Sostituisci anche ' + (zitti.length === 1 ? 'quello' : 'quelli') + '</button>' : '') + '<button class="btn pri" data-a="ok">OK</button></div>', { center: true });
      p.id = 'revFineSp';
      p.querySelector('[data-a=ok]').onclick = function () { App.closeModal(true); };
      var ba = p.querySelector('[data-a=anche]');
      if (ba) ba.onclick = function () {
        App.closeModal(true);
        App.confirmBox('Sostituire con la revisione?', (zitti.length === 1 ? 'Lo spartito che avevi cambiato tu prende' : 'I ' + zitti.length + ' spartiti che avevi cambiato tu prendono') + ' la versione della revisione. Le tue correzioni si perdono.', 'Sostituisci',
          function () { revSecondoGiro(dati, info, r1, (r1.tenutiI || []).slice(), [], true); }, true);
      };
    }
    // (cambiare pagina chiude le finestre: il riepilogo si apre dopo)
    if (decodeURIComponent(location.hash.replace(/^#\/?/, '')) === 'spartiti') { renderLibrary(); mostra(); }
    else {
      window.addEventListener('hashchange', function una() { window.removeEventListener('hashchange', una); setTimeout(mostra, 0); });
      App.go('spartiti');
    }
  }

  // ---------------------------------------------------------------- esportazione
  // Tre uscite per un canto: il file dell'app (uno zip nel formato dei "libri pronti", che l'app rilegge sul PC e sul
  // telefono), il MusicXML per gli altri programmi di musica, il PDF (con la stampa). Un libro intero esce nello
  // stesso formato del file dell'app, con dentro i canti corretti così come sono adesso.
  function nomeFile(t) { return String(t || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').replace(/^[ .]+|[ .]+$/g, '').slice(0, 100) || 'spartito'; }
  function nomeCanto(sp) { return nomeFile((sp.libro && sp.libro !== SINGOLI ? sp.libro + ' ' : '') + (sp.numero ? pad3(sp.numero) + ' - ' : '') + (sp.titolo || 'Senza titolo')); }
  function programma() { return (window.IS_PC ? 'Canti e Spartiti ' : 'Canti e Accordi ') + (App.versione ? App.versione() : ''); }
  function eXmlVero(t) { return !!t && /<score-partwise/.test(t.slice(0, 4000)); }
  function suTelefono() { return !!(window.Android && window.Android.outStart); }
  function salvaFuori(nome, dati, mime, modo) {
    try { window.Esporta.salva(nome, dati, suTelefono() && !/zip|pdf/.test(mime) ? 'application/octet-stream' : mime, modo); }
    catch (e) { App.toast(e.message); return false; }
    if (!suTelefono()) App.toast('Salvato nella cartella Download: ' + nome);
    return true;
  }
  // lo spartito aperto in MusicXML: conTono = nel tono scelto, altrimenti in quello in cui è scritto
  function xmlAperto(conTono) {
    var t = target(), tono = conTono ? (cur.tono || '') : '';
    if (!tono && !t.modificato && eXmlVero(t.musicxml)) return { xml: t.musicxml, avvisi: [] };
    var mei = t.mei;
    if (tono) {
      try { tk.setOptions({ transpose: tono }); tk.loadData(mei); mei = tk.getMEI(); }
      finally { tk.setOptions({ transpose: '' }); renderScoreArea(); }       // lo schermo torna com'era
    }
    return window.Esporta.musicxml(mei, { titolo: cur.titolo, numero: cur.numero, programma: programma() });
  }
  // aggiunge un canto allo zip e all'indice (formato dei libri pronti)
  function aggiungiCanto(z, indice, usati, sp, avvisi, conSegno) {
    var base = sp.numero ? pad3(sp.numero).replace(/[^A-Za-z0-9-]+/g, '-') : slug(sp.titolo || 'canto').slice(0, 30), n = base, k = 2;
    while (usati[n]) n = base + '-' + (k++);
    usati[n] = true;
    var v = { numero: sp.numero || '', titolo: sp.titolo || '', file: null, strofe: (sp.strofe || []).map(function (x) { return { testo: x.testo }; }), problemi: sp.problemi || [], melodia: null };
    if (sp.melodia) v.melodia = String(melodiaNum(sp.melodia));
    if (Array.isArray(sp.strofeOrig)) v.strofe_originali = sp.strofeOrig.map(function (x) { return { testo: x.testo }; });      // strofe corrette a mano: com'erano prima
    var sil = sillabePulite(sp.sillabeStrofe);
    if (sil) v.sillabe_strofe = sil;      // sillabe delle altre strofe corrette a mano
    if (sp.diCanto) v.di_canto = true;    // spartito aggiunto a un canto di testo: sull'altro apparecchio si riattacca al canto
    if (sp.controllato && sp.controllato === firmaProblemi(v.problemi)) v.controllato = sp.controllato;      // segnato come controllato: il triangolo non torna sull'altro apparecchio
    if (sp.versione !== undefined && sp.versione !== null) v.versione = sp.versione;
    if (sp.tono) v.tono = sp.tono;
    if (sp.bpm) v.bpm = sp.bpm;
    var colS = App.coloreSpartito ? App.coloreSpartito(sp.id) : '';
    if (colS) v.colore = colS;      // il colore scelto per questo spartito (senza, ha quello del libro)
    if (conSegno && sp.rivisto) v.rivisto = true;      // nella revisione di un libro: il segno "rivisto" di chi la cura
    indice.push(v);
    var orig = eXmlVero(sp.musicxml) ? sp.musicxml : null, corretto = !!(sp.modificato && sp.mei), mei = null, xml = null;
    if (corretto) mei = sp.mei;
    else if (!orig && (sp.mei || sp.musicxml)) { try { mei = sp.mei || canonicalMei(sp); } catch (e) { mei = null; } }
    if (!mei) {
      if (!orig) return Promise.resolve();
      v.file = 'musicxml/' + n + '.musicxml';
      return z.aggiungi(v.file, orig);
    }
    try { xml = window.Esporta.musicxml(mei, { titolo: sp.titolo, numero: sp.numero, programma: programma() }).xml; }
    catch (e) { avvisi.push((sp.numero ? 'n. ' + sp.numero : sp.titolo) + ': non sono riuscito a scriverlo in MusicXML (nel file c\u2019\u00e8 comunque, per l\u2019app)'); xml = orig; }
    if (corretto) v.modificato = true;
    v.mei = 'mei/' + n + '.mei';
    var p = z.aggiungi(v.mei, mei);
    if (xml) { v.file = 'musicxml/' + n + '.musicxml'; p = p.then(function () { return z.aggiungi(v.file, xml); }); }
    if (orig && xml !== orig) { v.originale = 'originali/' + n + '.musicxml'; p = p.then(function () { return z.aggiungi(v.originale, orig); }); }
    return p;
  }
  function chiudiLibro(z, indice, libro, revisione) {
    return z.aggiungi('indice.json', JSON.stringify(indice, null, 1)).then(function () {
      var info = { formato: 'canti-spartiti-libro', versione: 1, libro: libro, canti: indice.length, creato_con: programma(), data: new Date().toISOString() };
      var col = App.coloreScelto ? App.coloreScelto('s:' + libro) : '';      // il colore scelto per la linguetta del libro
      if (col) info.colore = col;
      if (revisione) info.revisione = revisione;      // il file e' la revisione di un libro: numero, data, nota, parte
      return z.aggiungi('libro.json', JSON.stringify(info, null, 1));
    }).then(function () { return z.chiudi(); });
  }
  // i colori scritti nel file di un libro: quello del libro (libro.json accanto a indice.json) e, dalla 1.18 / 0.23,
  // quelli dei singoli spartiti (nelle voci di indice.json); niente se non ci sono o non si leggono
  function coloreDelFile(dati) {
    try {
      var Z = window.Esporta.unzip(dati);
      var n = Z.nomi.filter(function (x) { return x.split('/').pop() === 'libro.json'; }).sort(function (a, b) { return (a.split('/').length - b.split('/').length) || (a < b ? -1 : 1); })[0];
      if (!n || Z.grandezza(n) < 0 || Z.grandezza(n) > 200000) return Promise.resolve({});
      return Z.testo(n).then(function (t) {
        var o = JSON.parse(t), c = o && o.colore, re = /^#[0-9a-fA-F]{6}$/;
        var r = { libro: String((o && o.libro) || '').trim().slice(0, 80), colore: typeof c === 'string' && re.test(c) ? c : '' };
        var ni = n.slice(0, n.length - 'libro.json'.length) + 'indice.json';
        if (Z.nomi.indexOf(ni) < 0 || Z.grandezza(ni) < 0 || Z.grandezza(ni) > 40000000) return r;
        return Z.testo(ni).then(function (ti) {
          if (ti.indexOf('"colore"') < 0) return r;
          var l = JSON.parse(ti), cc = [];
          if (Array.isArray(l)) l.forEach(function (v) {
            if (v && typeof v.colore === 'string' && re.test(v.colore)) cc.push({ numero: numVoce(v.numero), titolo: String(v.titolo || ''), colore: v.colore });
          });
          if (cc.length) r.canti = cc;
          return r;
        }).catch(function () { return r; });
      }).catch(function () { return {}; });
    } catch (e) { return Promise.resolve({}); }
  }
  // il numero di una voce come lo tiene l'elenco: senza gli zeri davanti
  function numVoce(n) { n = String(n === undefined || n === null ? '' : n).trim(); return n.replace(/^0+/, '') || (n ? '0' : ''); }
  // i colori dei singoli spartiti arrivati con un file valgono dove qui lo spartito non ne ha gia' uno scelto. Lo spartito
  // e' quello con lo stesso numero nel libro in cui il file e' stato importato (senza numero: con lo stesso titolo).
  // L'elenco (index) deve essere gia' stato riletto dopo l'importazione. Restituisce quanti colori ha messo.
  function coloriSpDalFile(cf, libro) {
    if (!cf || !cf.canti || !cf.canti.length || !App.coloriSpAggiungi) return 0;
    var perN = {}, perT = {}, da = {};
    (index || []).forEach(function (x) { if (x.libro !== libro) return; var nn = numVoce(x.numero); if (nn) perN[nn] = x.id; else perT[norm(x.titolo)] = x.id; });
    cf.canti.forEach(function (v) { var id = v.numero ? perN[v.numero] : perT[norm(v.titolo)]; if (id) da[id] = v.colore; });
    return App.coloriSpAggiungi(da);
  }
  var espModo = 'salva';
  function segModo(p) {                    // telefono: salvare il file oppure condividerlo
    var seg = $('#espm', p); if (!seg) return;
    function show() { $$('button', seg).forEach(function (b) { b.classList.toggle('on', b.dataset.v === espModo); }); }
    $$('button', seg).forEach(function (b) { b.onclick = function () { espModo = b.dataset.v; show(); }; });
    show();
  }
  var SEG_MODO = '<label>Il file</label><div class="seg" id="espm"><button data-v="salva">Lo salvo sul telefono</button><button data-v="condividi">Lo condivido (posta, WhatsApp, Drive\u2026)</button></div>';
  function esportaDialog() {
    var t = target(), musica = !!(t && t.mei), s = settings(), tel = suTelefono();
    var o = musica ? originalKey({ mei: t.mei }) : null, trasp = !!(musica && cur.tono && cur.tono !== o.maj);
    var p = App.modal('<h3>Esporta lo spartito</h3><p style="color:var(--muted);font-size:14px;margin:-4px 0 10px">' + esc((cur.numero ? cur.numero + '. ' : '') + (cur.titolo || '')) + '</p><div class="esp">' +
      '<button class="btn espb" data-f="app"><b>File dell\u2019app</b><span>Per portarlo sull\u2019altro apparecchio o tenerne una copia: dentro ci sono lo spartito, il testo sotto le note, le strofe e le tue correzioni.</span></button>' +
      (musica ? '<button class="btn espb" data-f="xml"><b>MusicXML' + (trasp ? ' in ' + esc(displayKey({ mei: t.mei, tono: cur.tono }, s.notation)) + ' (il tono che vedi)' : '') + '</b><span>Per aprirlo e ritoccarlo con MuseScore, Finale, Sibelius e gli altri programmi di musica.</span></button>' : '') +
      (trasp ? '<button class="btn espb" data-f="xml0"><b>MusicXML in ' + esc(displayKey({ mei: t.mei, tono: '' }, s.notation)) + ' (il tono originale)</b><span>Lo stesso, senza il cambio di tono.</span></button>' : '') +
      '<button class="btn espb" data-f="pdf"><b>PDF o stampa</b><span>' + (tel ? 'Si apre la stampa di Android: per avere il PDF scegli \u201cSalva come PDF\u201d.' : 'Si apre la finestra di stampa: per avere il PDF scegli \u201cSalva come PDF\u201d alla voce Stampante.') + '</span></button></div>' +
      (tel ? SEG_MODO : '') + '<div class="btns"><button class="btn" data-a="no">Chiudi</button></div>', { center: true });
    segModo(p);
    p.querySelector('[data-a=no]').onclick = function () { App.closeModal(); };
    $$('.espb', p).forEach(function (b) {
      b.onclick = function () {
        var f = b.dataset.f;
        App.closeModal(true);
        if (f === 'pdf') { stampa(); return; }
        if (f === 'app') { esportaCanto(espModo); return; }
        var r;
        try { r = xmlAperto(f === 'xml'); } catch (e) { App.toast('Non riesco a scrivere il MusicXML: ' + e.message); return; }
        var tono = f === 'xml' && trasp ? ' (' + displayKey({ mei: t.mei, tono: cur.tono }, 'it').replace(/\u266f/g, ' diesis').replace(/\u266d/g, ' bemolle') + ')' : '';
        salvaFuori(nomeCanto(cur) + tono + '.musicxml', r.xml, 'application/vnd.recordare.musicxml+xml', espModo);
        if (r.avvisi.length) App.confirmBox('File creato, con qualche segno in meno', 'Nel MusicXML non sono passati: ' + esc(r.avvisi.join('; ')) + '.', 'OK', function () { });
      };
    });
  }
  function esportaCanto(modo) {
    var z = window.Esporta.zip(), indice = [], usati = {}, avvisi = [], lista = [cur], p = Promise.resolve();
    if (!cur.mei && !cur.musicxml && cur._melodia) lista.push(cur._melodia);   // canto sulla melodia di un altro: viaggiano insieme
    lista.forEach(function (sp) { p = p.then(function () { return aggiungiCanto(z, indice, usati, sp, avvisi); }); });
    return p.then(function () { return chiudiLibro(z, indice, cur.libro || SINGOLI); }).then(function (bytes) {
      salvaFuori(nomeCanto(cur) + '.spartito.zip', bytes, 'application/zip', modo);
    }).catch(function (e) { App.toast('Esportazione non riuscita: ' + e.message); });
  }
  function esportaLibro(libro) {
    var tutti = visibili().filter(function (x) { return x.libro === libro; }).sort(numCmp), corr = tutti.filter(function (x) { return x.modificato || x.strofeCorrette || x.sillabeCorrette || (x.controllato && !daControllare(x)); });
    if (!tutti.length) { App.toast('In questo libro non ci sono spartiti'); return; }
    var p = App.modal('<h3>Esporta il libro</h3><p style="color:var(--muted);font-size:14px;margin:-4px 0 10px">' + esc(libro) + '</p><div class="esp">' +
      '<button class="btn espb" data-q="tutti"><b>Tutto il libro (' + tutti.length + (tutti.length === 1 ? ' canto' : ' canti') + ')</b><span>Per stamparlo, per tenerne una copia o per portarlo sull\u2019altro apparecchio. I canti che hai corretto escono corretti' + (corr.length ? ' (sono ' + corr.length + ')' : '') + '.</span></button>' +
      '<button class="btn espb" data-q="corr"' + (corr.length ? '' : ' disabled') + '><b>Solo i canti che ho corretto (' + corr.length + ')</b><span>Un file piccolo, per portare le correzioni sull\u2019altro apparecchio.</span></button></div>' +
      (suTelefono() ? SEG_MODO : '') + '<div class="btns"><button class="btn" data-a="no">Chiudi</button></div>', { center: true });
    segModo(p);
    p.querySelector('[data-a=no]').onclick = function () { App.closeModal(); };
    $$('.espb', p).forEach(function (b) {
      b.onclick = function () {
        var solo = b.dataset.q === 'corr';
        App.closeModal(true);
        faiLibro(libro, solo ? corr : tutti, nomeFile(libro) + (solo ? ' - solo correzioni' : '') + '.libro.zip', espModo);
      };
    });
  }
  // Gli spartiti aggiunti ai canti di testo di un libro ("Aggiungi lo spartito"): non stanno in nessun elenco di
  // spartiti, quindi "Esporta il libro" non li prende. Da Gestisci libri escono tutti insieme in un file dell'app:
  // sull'altro apparecchio si riattaccano da soli ai canti con lo stesso libro e numero (vedi riallaccia).
  function delLibroDiTesto(libro) {
    var p = puntati();
    return (index || []).filter(function (x) {
      var c = x.diCanto && p[x.id] && App.canto ? App.canto(p[x.id]) : null;
      return !!c && String(c.book || '') === String(libro || '');
    }).sort(numCmp);
  }
  function esportaDeiCanti(libro) {
    return loadIndex().catch(function () { return []; }).then(function () {
      var lista = delLibroDiTesto(libro);
      if (!lista.length) { App.toast('I canti di questo libro non hanno spartiti aggiunti'); return; }
      var p = App.modal('<h3>Esporta gli spartiti dei canti</h3><p style="color:var(--muted);font-size:14px;margin:-4px 0 10px">' + esc(libro) + '</p>' +
        '<p>' + (lista.length === 1 ? 'Lo spartito aggiunto a un canto' : 'I ' + lista.length + ' spartiti aggiunti ai canti') + ' di questo libro, in un solo file.</p>' +
        '<p style="color:var(--muted);font-size:14px">Sull\u2019altro apparecchio: Importa, \u201cDa un file dell\u2019app\u201d, lasciando il nome del libro che l\u2019app propone. ' +
        'Gli spartiti si attaccano da soli ai canti con lo stesso numero. Il testo dei canti viaggia a parte, con \u201cEsporta questo libro\u201d.</p>' +
        (suTelefono() ? SEG_MODO : '') + '<div class="btns"><button class="btn" data-a="no">Annulla</button><button class="btn pri" data-a="ok">Esporta</button></div>', { center: true });
      segModo(p);
      p.querySelector('[data-a=no]').onclick = function () { App.closeModal(); };
      p.querySelector('[data-a=ok]').onclick = function () {
        App.closeModal(true);
        faiLibro(libro, lista, nomeFile(libro) + ' - spartiti dei canti.libro.zip', espModo);
      };
    });
  }
  // opz (per le revisioni): { rev: il blocco "revisione" da scrivere nel file, titolo, fine(bytes, indice, avvisi): al posto
  // di salvare il file e mostrare il riepilogo, no(errore): se non riesce o viene annullato }
  function faiLibro(libro, lista, nome, modo, opz) {
    var z = window.Esporta.zip(), indice = [], usati = {}, avvisi = [], fermo = false, i = 0;
    var p = App.modal('<h3>' + ((opz && opz.titolo) || 'Preparo il libro\u2026') + '</h3><p id="elp" style="color:var(--muted);font-size:14px"></p><div class="pbar"><div id="elb"></div></div><div class="btns"><button class="btn" data-a="no">Annulla</button></div>', { center: true, locked: true });
    p.querySelector('[data-a=no]').onclick = function () { fermo = true; App.closeModal(true); };
    function avanti() {
      if (fermo) return Promise.reject(new Error('annullato'));
      if (i >= lista.length) return Promise.resolve();
      var x = lista[i++], tp = $('#elp'), bp = $('#elb');
      if (tp) tp.textContent = i + ' di ' + lista.length + ': ' + (x.numero ? x.numero + '. ' : '') + (x.titolo || '');
      if (bp) bp.style.width = Math.round(i / lista.length * 100) + '%';
      return api('spartito?id=' + encodeURIComponent(x.id)).then(function (sp) {
        if (LOCAL && !(cur && cur.id === x.id)) delete spCache[x.id];      // non tenere in memoria tutto il libro
        return aggiungiCanto(z, indice, usati, sp, avvisi, !!(opz && opz.rev));
      }, function () { avvisi.push((x.numero ? 'n. ' + x.numero : x.titolo) + ': non letto'); }).then(function () {
        return i % 6 ? null : new Promise(function (ok) { setTimeout(ok, 0); });        // lascia respirare la finestra
      }).then(avanti);
    }
    return verovio().then(avanti).then(function () { return chiudiLibro(z, indice, libro, opz && opz.rev); }).then(function (bytes) {
      if (fermo) { if (opz && opz.no) opz.no(new Error('annullato')); return; }
      App.closeModal(true);
      if (opz && opz.fine) { opz.fine(bytes, indice, avvisi); return; }
      if (!salvaFuori(nome, bytes, 'application/zip', modo)) return;
      var t = (indice.length === 1 ? 'Un canto' : indice.length + ' canti') + ' nel file <b>' + esc(nome) + '</b>' + (suTelefono() ? '' : ', nella cartella Download') + '.' +
        '<br><br>Lo stesso file serve per stampare il libro, per tenerne una copia e per portarlo sull\u2019altro apparecchio (l\u00ec: Importa, \u201cDa un file dell\u2019app\u201d).';
      if (avvisi.length) t += '<br><br>Da guardare: ' + avvisi.slice(0, 10).map(esc).join('; ') + (avvisi.length > 10 ? '\u2026' : '');
      var p2 = App.modal('<h3>Libro esportato</h3><p>' + t + '</p><div class="btns"><button class="btn pri" data-a="ok">OK</button></div>', { center: true });
      p2.querySelector('[data-a=ok]').onclick = function () { App.closeModal(true); };
    }).catch(function (e) {
      if (opz && opz.no) { if (!fermo) App.closeModal(true); opz.no(fermo ? new Error('annullato') : e); return; }
      if (!fermo) { App.closeModal(true); App.toast('Esportazione non riuscita: ' + e.message); }
    });
  }
  // ---- stampa e PDF: una pagina A4 fatta apposta (titolo, musica nel tono e con gli accordi che si vedono, strofe)
  function togliStampa() { var d = document.getElementById('spPrint'); if (d) d.remove(); document.body.classList.remove('stampa'); }
  function preparaStampa() {
    var t = target(), s = settings(), pagine = [];
    togliStampa();
    if (t && t.mei) {
      var opts = { scale: 100, pageWidth: 2100, pageHeight: 2850, adjustPageHeight: true, pageMarginLeft: 30, pageMarginRight: 30, pageMarginTop: 20, pageMarginBottom: 20,
        breaks: 'auto', header: 'none', footer: 'none', svgViewBox: true, svgHtml5: true,
        lyricSize: Math.max(2, Math.min(8, 4.2 * s.testo / 100)), harmDist: 1.5, spacingSystem: 10, justifyVertically: false, transpose: '' };
      try {
        tk.setOptions(Object.assign({}, opts, { transpose: cur.tono || '' }));
        tk.loadData(meiDaVedere(t));
        var m = perDisegno(tk.getMEI(), s);
        tk.setOptions(opts);
        tk.loadData(m);
        for (var i = 1, n = tk.getPageCount(); i <= n; i++) pagine.push(tk.renderToSVG(i));
      } catch (e) { pagine = []; }
      tk.setOptions({ svgViewBox: false });
    }
    var mel = cur._melodia, strofe = strofeHtml().join('');
    var testa = '<div class="pt"><span>' + esc((cur.numero ? cur.numero + '. ' : '') + (cur.titolo || '')) + '</span><span class="pl">' + esc(cur.libro && cur.libro !== SINGOLI ? cur.libro : '') + '</span></div>';
    var righe = pagine.map(function (svg, k) { return '<tr class="pr"><td>' + (k ? '' : testa) + '<div class="pp">' + svg + '</div></td></tr>'; });
    if (!righe.length) righe.push('<tr><td>' + testa + '</td></tr>');
    if (mel || strofe) righe.push('<tr><td>' + (mel ? '<div class="pnota">Si canta sulla melodia dell\u2019inno ' + esc(mel.numero) + ' (' + esc(mel.titolo) + ').</div>' : '') + (strofe ? '<div class="pstrofe">' + strofe + '</div>' : '') + '</td></tr>');
    var d = document.createElement('div'); d.id = 'spPrint';
    d.innerHTML = '<table><thead><tr><td><div class="pm"></div></td></tr></thead><tfoot><tr><td><div class="pm"></div></td></tr></tfoot><tbody>' + righe.join('') + '</tbody></table>';
    document.body.appendChild(d);
    document.body.classList.add('stampa');
    if (t && t.mei) renderScoreArea();      // lo schermo torna com'era (il disegno serve all'ascolto e alle correzioni)
    return pagine.length;
  }
  function stampa() {
    suonoChiudi(true);
    preparaStampa();
    setTimeout(function () {
      if (window.Android && window.Android.printPage) window.Android.printPage(nomeCanto(cur));
      else window.print();
    }, 120);
  }
  window.addEventListener('afterprint', function () { if (!(window.Android && window.Android.printPage)) togliStampa(); });

  // File di Finale: li converte l'app stessa (finale.js + Denigma), poi chiede dove metterli
  function importFinale(gia) {
    if (!window.Finale) { App.toast('In questa versione manca il convertitore dei file di Finale'); return; }
    pickFiles('.mus,.musx', true, function (fs) {
      fs.sort(function (a, b) { return a.name.localeCompare(b.name, 'it', { numeric: true }); });
      App.modal('<h3>Leggo i file di Finale\u2026</h3><p id="ipp"></p><div class="pbar"><div id="ipb"></div></div>', { center: true, locked: true });
      var canti = [], errs = [];
      (function next(i) {
        if (i >= fs.length) { App.closeModal(true); scegli(); return; }
        var t = $('#ipp'), b = $('#ipb');
        if (t) t.textContent = fs[i].name + ' (' + (i + 1) + ' di ' + fs.length + ')';
        if (b) b.style.width = Math.round(i / fs.length * 100) + '%';
        fs[i].arrayBuffer().then(function (buf) { return window.Finale.converti(new Uint8Array(buf), fs[i].name); }).then(function (r) {
          r.canti.forEach(function (c) { c.file = fs[i].name; c.da = fs[i]; canti.push(c); });
          next(i + 1);
        }).catch(function (e) { errs.push(fs[i].name + ': ' + ((e && e.message) || 'non letto')); next(i + 1); });
      })(0);
      function scegli() {
        if (!canti.length) {
          App.confirmBox('Non sono riuscito a leggere ' + (fs.length === 1 ? 'il file' : 'i file'), errs.slice(0, 8).map(esc).join('<br>'), 'OK', function () { });
          return;
        }
        var one = canti.length === 1, def = destCartella(gia, destDefault('', !one));
        var elenco = canti.slice(0, 8).map(function (c) { return '<div>' + esc((c.numero ? c.numero + '. ' : '') + c.titolo) + ' <span style="color:var(--muted);font-size:13px">(' + c.misure + ' misure' + (fs.length > 1 || canti.length > 1 ? ', ' + esc(c.file) : '') + ')</span></div>'; }).join('') +
          (canti.length > 8 ? '<div style="color:var(--muted)">e altri ' + (canti.length - 8) + '</div>' : '');
        var p = App.modal('<h3>' + (one ? 'Importa un canto da Finale' : 'Importa ' + canti.length + ' canti da Finale') + '</h3>' +
          '<div style="font-size:15px;margin:4px 0 10px;max-height:150px;overflow:auto">' + elenco + '</div>' +
          (errs.length ? '<p style="font-size:13px;color:#b3261e">Non letti: ' + errs.slice(0, 4).map(esc).join('; ') + (errs.length > 4 ? '\u2026' : '') + '</p>' : '') +
          destHtml(def) +
          (one ? '<label>Titolo</label><input id="it" value="' + esc(canti[0].titolo) + '"><label>Numero (facoltativo)</label><input id="inu" inputmode="numeric" value="' + esc(canti[0].numero) + '">' : '') +
          '<p style="font-size:13px;color:var(--muted)">Note, accordi, legature e segni vengono dal file di Finale. Un canto che c\u2019\u00e8 gi\u00e0 nel libro (stesso numero e titolo) viene aggiornato, a meno che tu non l\u2019abbia modificato.</p>' + BTNS, { center: true });
        var get = destBind(p, def);
        p.querySelector('[data-a=no]').onclick = function () { App.closeModal(); };
        p.querySelector('[data-a=ok]').onclick = function () {
          var libro = get(); if (!libro) return;
          if (one) { canti[0].titolo = $('#it').value.trim() || canti[0].titolo; canti[0].numero = $('#inu').value.trim(); }
          App.closeModal(true);
          App.modal('<h3>Importo\u2026</h3><p id="ipp"></p><div class="pbar"><div id="ipb"></div></div>', { center: true, locked: true });
          var ids = [], rotti = [];
          (function save(i) {
            // un file è a posto quando tutti i suoi canti sono stati salvati (o c'erano già)
            if (i >= canti.length) { App.closeModal(true); afterImport(libro, ids, errs, fs.filter(function (f) { return rotti.indexOf(f) < 0 && canti.some(function (c) { return c.da === f; }); })); return; }
            var c = canti[i], t = $('#ipp'), b = $('#ipb');
            if (t) t.textContent = (c.numero ? c.numero + '. ' : '') + c.titolo;
            if (b) b.style.width = Math.round(i / canti.length * 100) + '%';
            post('importa_spartito', { xml: c.musicxml, libro: libro, nome: c.file, titolo: c.titolo, numero: c.numero, strofe: c.strofe, problemi: c.problemi, origine: 'finale' }).then(function (r) {
              if (r.stato === 'saltato') errs.push((c.numero ? c.numero + '. ' : '') + c.titolo + ': c\u2019\u00e8 gi\u00e0 e l\u2019hai modificato, non l\u2019ho toccato');
              else ids.push(r.id);
              save(i + 1);
            }).catch(function (e) { errs.push(c.titolo + ': ' + e.message); rotti.push(c.da); save(i + 1); });
          })(0);
        };
      }
    }, gia);
  }
  function importFoto(gia, L) {
    api('capacita').then(function (c) {
      if (!c.foto || !c.audiveris) {
        App.confirmBox('Lettura delle foto non ancora installata',
          'Per leggere uno spartito da una foto servono due componenti gratuiti in pi\u00f9 (' + (c.foto ? '' : 'OpenCV e ') + 'Audiveris, circa 300 MB).<br><br>' +
          'Chiudi l\u2019app, apri la cartella dell\u2019app e fai doppio clic su <b>Installa lettura foto.bat</b>. Poi riavvia l\u2019app e riprova.', 'OK', function () { });
        return;
      }
      pickFiles('image/*', true, function (fs) {
        fs.sort(function (a, b) { return a.name.localeCompare(b.name, 'it', { numeric: true }); });
        var def = destCartella(gia, destDefault('', false));
        var p = App.modal('<h3>Spartito da foto</h3><p style="color:var(--muted);font-size:14px">' + fileList(fs) + '</p>' +
          (L ? '<p>\u00c8 lo spartito del canto <b>' + esc((L.numero ? L.numero + '. ' : '') + L.titolo) + '</b>.</p>' : destHtml(def) +
          '<label>Titolo (vuoto = quello letto dalla foto)</label><input id="it"><label>Numero (facoltativo)</label><input id="inu" inputmode="numeric">') +
          '<p style="font-size:13px;color:var(--muted)">Pi\u00f9 foto insieme = pi\u00f9 pagine dello stesso canto, in ordine di nome. Servono foto dritte, vicine e con buona luce; ci vuole circa un minuto a pagina (a volte un po\u2019 di pi\u00f9). Il risultato va sempre ricontrollato: qualche accordo o sillaba pu\u00f2 mancare.</p>' + BTNS, { center: true });
        var get = L ? function () { return L.libro; } : destBind(p, def);
        p.querySelector('[data-a=no]').onclick = function () { App.closeModal(); };
        p.querySelector('[data-a=ok]').onclick = function () {
          var libro = get(); if (!libro) return;
          var q = 'importa_foto?libro=' + encodeURIComponent(libro) + '&titolo=' + encodeURIComponent(L ? L.titolo : $('#it').value.trim()) + '&numero=' + encodeURIComponent(L ? L.numero : $('#inu').value.trim());
          App.closeModal(true);
          App.modal('<h3>Leggo la foto\u2026</h3><p id="ipp">Preparo le foto\u2026</p><div class="pbar"><div id="ipb" style="width:15%"></div></div>', { center: true, locked: true });
          function fail(msg) { App.closeModal(true); App.confirmBox('Non sono riuscito a leggere la foto', esc(msg), 'OK', function () { }); }
          Promise.all(fs.map(function (f) {
            return new Promise(function (ok, ko) {
              var r = new FileReader();
              r.onload = function () { ok({ nome: f.name, dati: r.result }); };
              r.onerror = function () { ko(new Error('non riesco a leggere ' + f.name)); };
              r.readAsDataURL(f);
            });
          })).then(function (foto) { return post(q, { foto: foto }); }).then(function (r) {
            var t0 = Date.now();
            pollJob(r.job, function () {
              var t = $('#ipp'), b = $('#ipb');
              if (t) t.textContent = 'Riconosco note, testo e accordi\u2026 (' + Math.round((Date.now() - t0) / 1000) + ' s)';
              if (b) b.style.width = Math.min(92, 15 + (Date.now() - t0) / (fs.length * 1000)) + '%';
            }, function (j) {
              App.closeModal(true);
              if (L) { collega(L, j.id, true, { avvisi: j.avvisi || [] }).catch(nonAggiunto); return; }
              afterImport(libro, [j.id], [], fs);
              if (j.avvisi && j.avvisi.length) setTimeout(function () { App.confirmBox('Da ricontrollare', j.avvisi.map(esc).join('<br>'), 'OK', function () { }); }, 600);
            }, fail);
          }).catch(function (e) { fail(e.message); });
        };
      }, gia);
    }).catch(function (e) { App.toast(e.message); });
  }

  // ---------------------------------------------------------------- lo spartito di un canto di testo
  // Dal menu del canto: "Aggiungi lo spartito". Lo spartito arriva da un file (MusicXML, Finale, foto) oppure è uno di
  // quelli che ci sono già; il canto ne tiene l'id. Lo spartito arrivato da un file prende libro, numero e titolo dal
  // canto, viene segnato "diCanto" (vedi visibili) e riceve le strofe del canto, così il testo non va riscritto.
  var legame = null;        // telefono: il canto che aspetta il file scelto con la finestra di Android
  var dopoAperto = null;    // da fare, una volta, appena lo spartito è aperto
  function cantoLegato() { return cur && App.cantoDiSpartito ? App.cantoDiSpartito(cur.id) : null; }
  // lo spartito aperto si sfoglia con i canti di testo: è "del canto", oppure è stato aperto dal suo canto
  function conIlCanto() { var c = cantoLegato(); return c && (cur.diCanto || backTo === 'song/' + encodeURIComponent(c.id)) ? c : null; }
  function strofaTesto(x) { return x.tipo === 'coro' ? 'Coro: ' + x.righe.join('\n') : x.n + '. ' + x.righe.join('\n'); }
  // le parole di una strofa scritta sotto, senza il numero e senza la scritta "Coro:"
  function paroleStrofa(t) { var q = strofaParti(t), r = q.strofa.concat(q.coro); return r.length ? r.join('\n') : String(t || ''); }
  function legameDi(cantoId) {
    var s = App.canto(cantoId); if (!s) return null;
    var n = String(s.number || '').trim();
    return { canto: s.id, libro: String(s.book || '').trim().slice(0, 80) || SINGOLI, titolo: String(s.title || '').trim().slice(0, 200), numero: /^\d{1,4}[a-z]?$/.test(n) ? n : '' };
  }
  // lo spartito aggiunto a un canto porta titolo, numero e libro del canto: se il canto viene corretto, lo spartito lo segue
  function datiDelCanto(sp, c) {
    var L = c ? legameDi(c.id) : null, d = {};
    if (!L || !sp) return null;
    if (L.titolo && L.titolo !== String(sp.titolo || '')) d.titolo = L.titolo;
    if (L.numero !== String(sp.numero || '')) d.numero = L.numero;
    if (L.libro !== String(sp.libro || '')) d.libro = L.libro;
    return Object.keys(d).length ? d : null;
  }
  function seguiIlCanto() {
    var d = cur && cur.diCanto ? datiDelCanto(cur, cantoLegato()) : null;
    if (!d) return;
    var id = cur.id;
    Object.keys(d).forEach(function (k) { cur[k] = d[k]; });
    if (index) index.forEach(function (x) { if (x.id === id) Object.keys(d).forEach(function (k) { x[k] = d[k]; }); });
    d.id = id;
    post('spartito', d).catch(function () { });
  }
  function attesa(t) { App.modal('<h3>' + esc(t) + '</h3><div class="pbar"><div style="width:60%"></div></div>', { center: true, locked: true }); }
  function nonAggiunto(e) { App.closeModal(true); App.confirmBox('Non sono riuscito ad aggiungere lo spartito', esc((e && e.message) || 'file non letto'), 'OK', function () { }); }
  function alCanto() {
    var c = cantoLegato(); if (!c) return;
    suonoChiudi(true); backTo = 'spartiti';
    App.go('song/' + encodeURIComponent(c.id), true);
  }
  function aggiungiA(cantoId) {
    var L = legameDi(cantoId); if (!L) return;
    var voci = [], daFile = '\ud83c\udfb5  Da un file MusicXML (.musicxml, .mxl) o MEI, per esempio scritto con MuseScore';
    if (!LOCAL) {
      voci.push({ label: daFile, fn: function () { pickFiles('.musicxml,.xml,.mxl,.mei', false, function (fs) { xmlPerCanto(fs[0], L); }); } });
      voci.push({ label: '\ud83c\udfb9  Da un file di Finale (.mus, .musx)', fn: function () { finalePerCanto(L); } });
      voci.push({ label: '\ud83d\udcf7  Da una foto dello spartito', fn: function () { importFoto(null, L); } });
    } else {
      voci.push({ label: daFile, fn: function () {
        legame = L; L.quando = Date.now();
        if (window.Android && window.Android.openFile) window.Android.openFile();
        else pickFiles('.musicxml,.xml,.mei', false, function (fs) { fs[0].text().then(function (t) { fileXml(fs[0].name, t); }); });
      } });
    }
    voci.push({ label: '\ud83c\udfbc  Uno spartito che \u00e8 gi\u00e0 nell\u2019app\u2026', fn: function () { scegliSpartito(L); } });
    loadIndex().catch(function () { return []; }).then(function () { App.menu(voci); });
  }
  function xmlPerCanto(f, L) {
    attesa('Aggiungo lo spartito\u2026');
    return Promise.resolve().then(function () { return f.arrayBuffer(); }).then(function (buf) {
      return post('importa_xml?nome=' + encodeURIComponent(f.name) + '&libro=' + encodeURIComponent(L.libro) + '&titolo=' + encodeURIComponent(L.titolo) + '&numero=' + encodeURIComponent(L.numero), buf, true);
    }).then(function (r) { return collega(L, r.id, true); }).catch(nonAggiunto);
  }
  function finalePerCanto(L) {
    if (!window.Finale) { App.toast('In questa versione manca il convertitore dei file di Finale'); return; }
    pickFiles('.mus,.musx', false, function (fs) {
      attesa('Leggo il file di Finale\u2026');
      function metti(c) {
        attesa('Aggiungo lo spartito\u2026');
        return post('importa_spartito', { xml: c.musicxml, libro: L.libro, nome: fs[0].name, titolo: L.titolo, numero: L.numero, strofe: c.strofe, problemi: c.problemi, origine: 'finale', nuovo: true })
          .then(function (r) { return collega(L, r.id, true); }).catch(nonAggiunto);
      }
      fs[0].arrayBuffer().then(function (buf) { return window.Finale.converti(new Uint8Array(buf), fs[0].name); }).then(function (r) {
        var canti = (r && r.canti) || [];
        if (!canti.length) throw new Error('nel file non ho trovato canti');
        if (canti.length === 1) return metti(canti[0]);
        // un file con pi\u00f9 canti: si sceglie quale
        App.closeModal(true);
        App.menu(canti.slice(0, 40).map(function (c) { return { label: (c.numero ? c.numero + '. ' : '') + c.titolo + ' (' + c.misure + ' misure)', fn: function () { metti(c); } }; }));
      }).catch(nonAggiunto);
    });
  }
  // uno spartito che c'è già: resta nel suo libro, il canto lo apre con il tasto "Spartito"
  function scegliSpartito(L) {
    var p = App.modal('<h3>Scegli lo spartito</h3><p class="tsub">Lo spartito resta nel suo libro, com\u2019\u00e8: dal canto lo apri con il tasto \u201c\u266a Spartito\u201d.</p>' +
      '<input id="ssq" type="search" autocomplete="off" placeholder="Cerca numero, titolo o parole\u2026"><div class="sslist" id="ssl"></div>' +
      '<div class="btns"><button class="btn" data-a="no">Annulla</button></div>', { center: true });
    var q = $('#ssq', p), l = $('#ssl', p);
    function mostra() {
      var tutti = searchIndex(q.value, '*').items, r = tutti.slice(0, 40);
      l.innerHTML = r.length ? r.map(function (x) {
        return '<button class="ssi" data-id="' + esc(x.id) + '"><b>' + esc((x.numero ? x.numero + '. ' : '') + (x.titolo || 'Senza titolo')) + '</b><span>' + esc(x.libro || '') + '</span></button>';
      }).join('') + (tutti.length > r.length ? '<div class="tsub">\u2026 e altri ' + (tutti.length - r.length) + ': scrivi qualcosa per cercare</div>' : '') :
        '<div class="tsub">' + ((index || []).length ? 'Nessuno spartito trovato: prova con meno parole.' : 'Nell\u2019app non ci sono ancora spartiti.') + '</div>';
      $$('.ssi', l).forEach(function (b) { b.onclick = function () { App.closeModal(true); collega(L, b.dataset.id, false).catch(nonAggiunto); }; });
    }
    q.value = L.titolo;
    if (!searchIndex(q.value, '*').items.length) q.value = '';      // con il titolo intero non si trova niente: si parte dall'elenco
    q.addEventListener('input', mostra);
    p.querySelector('[data-a=no]').onclick = function () { App.closeModal(); };
    mostra();
  }
  // Lo spartito id diventa quello del canto. nuovo = arrivato adesso da un file: allora è "del canto" e, se non ha
  // strofe sue, prende quelle del canto (dalla seconda in poi quando ha già le parole sotto le note).
  function collega(L, id, nuovo, extra) {
    return api('spartito?id=' + encodeURIComponent(id)).then(function (sp) {
      var canto = App.canto(L.canto); if (!canto) throw new Error('il canto non c\u2019\u00e8 pi\u00f9');
      var S = App.strofeDiCanto(canto), dati = { id: id };
      var cantato = /<lyric[\s>]/.test(sp.musicxml || '') || (sp.mei || '').indexOf('<verse') >= 0;
      var info = { nuovo: !!nuovo, cantato: cantato, messe: 0, avvisi: (extra && extra.avvisi) || [] };
      if (nuovo) {
        dati.diCanto = true;
        if (!(sp.strofe && sp.strofe.length)) {
          var st = S.filter(function (x) { return !(cantato && x.prima); }).map(function (x) { return { testo: strofaTesto(x) }; });
          if (st.length) { dati.strofe = st; info.messe = st.length; }
        }
      }
      return (Object.keys(dati).length > 1 ? post('spartito', dati) : Promise.resolve()).then(function () {
        if (!App.collega(L.canto, id)) throw new Error('non riesco a collegare lo spartito al canto');
        index = null;
        App.closeModal(true);
        dopoAperto = function () { collegato(info); };
        var s = settings(); if (s.vista) { s.vista = ''; App.save(); }
        backTo = 'song/' + encodeURIComponent(L.canto);
        var dove = 'spartito/' + id;
        if (decodeURIComponent(location.hash.replace(/^#\/?/, '')) === dove) renderScore(id); else App.go(dove, true);
      });
    });
  }
  // quello che si canta prima della seconda strofa (di solito la prima strofa e il coro): è il testo che va sotto le note
  function primaDelCanto(c) {
    var righe = [], usate = [];
    App.strofeDiCanto(c).forEach(function (x) { if (x.prima) { righe = righe.concat(x.righe); usate.push(strofaTesto(x)); } });
    return { righe: righe, usate: usate };
  }
  // appena aperto lo spartito collegato: dice che cosa è stato fatto e, se sotto le note non ci sono parole, propone
  // di metterci la prima strofa del canto
  function collegato(o) {
    var c = cantoLegato(); if (!c || !cur) return;
    var P = primaDelCanto(c), righe = [];
    if (o.messe) righe.push('Sotto lo spartito ho scritto le strofe del canto' + (o.cantato ? ', dalla seconda in poi' : '') + '.');
    if (o.avvisi.length) righe.push('Da ricontrollare: ' + o.avvisi.map(esc).join('; ') + '.');
    var proponi = o.nuovo && !o.cantato && cur.mei && P.righe.length && window.Sillabe;
    if (!proponi) {
      if (o.avvisi.length) App.confirmBox('Spartito aggiunto al canto', righe.join('<br><br>'), 'OK', function () { });
      else App.toast('Spartito aggiunto al canto' + (o.messe ? ', con le sue strofe' : '') + '. Con la freccia \u2190 torni al testo con gli accordi.');
      return;
    }
    var p = App.modal('<h3>Spartito aggiunto al canto</h3><p>' + righe.concat(['Sotto le note non ci sono ancora le parole. Vuoi mettere adesso la <b>prima strofa</b> del canto sotto le note? L\u2019app la divide in sillabe, una per nota; dopo, ogni sillaba si corregge toccandola.']).join('<br><br>') + '</p>' +
      '<div class="btns"><button class="btn" data-a="no">Pi\u00f9 tardi</button><button class="btn pri" data-a="ok">Metti la prima strofa</button></div>', { center: true });
    p.querySelector('[data-a=no]').onclick = function () { App.closeModal(); App.toast('Quando vuoi: menu \u22ee, \u201cMetti la prima strofa del canto sotto le note\u201d'); };
    p.querySelector('[data-a=ok]').onclick = function () { App.closeModal(true); primaSottoLeNote(); };
  }
  function primaSottoLeNote() {
    var c = cantoLegato(); if (!c || !cur || !cur.mei) return;
    var P = primaDelCanto(c);
    if (!P.righe.length) { App.toast('Nel testo del canto non trovo la prima strofa'); return; }
    if (strofaNoteOra() != null) strofaNoteMetti(null);
    if (vista() !== 'note') vistaMetti('note');
    if (!view.edit) setEdit(true);
    testoDialog(null, 1, { testo: P.righe.join('\n'), dopo: function () {
      // la prima strofa adesso sta sotto le note: tra le strofe scritte sotto si leggerebbe due volte
      var resto = (cur.strofe || []).filter(function (x) { return P.usate.indexOf(String(x.testo || '').trim()) < 0; });
      if (resto.length !== (cur.strofe || []).length) strofeSalva(strofeCopia(resto), Array.isArray(cur.strofeOrig) ? strofeCopia(cur.strofeOrig) : null);
    } });
  }
  // Un file MusicXML o MEI arrivato da solo (sul telefono dalla finestra dei file di Android, sul PC dal menu dei canti):
  // se un canto lo sta aspettando diventa il suo spartito, altrimenti va tra gli spartiti come dal menu "Importa".
  function fileXml(nome, testo) {
    var L = legame; legame = null;
    try { nome = decodeURIComponent(String(nome || '')); } catch (e) { nome = String(nome || ''); }
    nome = nome.split('/').pop().split(':').pop() || 'spartito.musicxml';
    var f = { name: nome, arrayBuffer: function () { return Promise.resolve(testo); } };
    var qui = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
    if (L && Date.now() - L.quando < 900000 && qui === 'song/' + L.canto) return xmlPerCanto(f, L);
    return loadIndex().catch(function () { return []; }).then(function () { importXml([f]); });
  }
  // un file .mxl (MusicXML compresso): ritorna lo spartito che contiene, oppure null se è un altro tipo di zip
  function mxlTesto(dati) {
    var Z;
    try { Z = window.Esporta.unzip(dati); } catch (e) { return Promise.resolve(null); }
    if (Z.nomi.some(function (n) { return n.split('/').pop() === 'indice.json'; })) return Promise.resolve(null);
    var cand = Z.nomi.filter(function (n) { return n.indexOf('META-INF/') !== 0 && /\.(musicxml|xml)$/i.test(n); });
    var cont = Z.nomi.indexOf('META-INF/container.xml') >= 0;
    if (!cont && !cand.length) return Promise.resolve(null);
    var quale = !cont ? Promise.resolve(cand[0]) : Z.testo('META-INF/container.xml').then(function (t) {
      var m = /full-path\s*=\s*"([^"]+)"/.exec(t || '');
      return m && Z.nomi.indexOf(m[1]) >= 0 ? m[1] : cand[0];
    }).catch(function () { return cand[0]; });
    return quale.then(function (n) {
      if (!n || Z.grandezza(n) < 0 || Z.grandezza(n) > MAX_FILE_LIBRO) return null;
      return Z.testo(n);
    }).then(function (t) { return t && /<score-(partwise|timewise)[\s>]/.test(t.slice(0, 6000)) ? t : null; }).catch(function () { return null; });
  }
  function xmlScritto(t) { return String(t || '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, '\'').replace(/&#(\d+);/g, function (m, n) { return String.fromCharCode(+n); }).replace(/&amp;/g, '&'); }
  // Telefono: uno spartito MusicXML o MEI diventa uno degli spartiti del telefono, come quelli arrivati con un file
  // dell'app. Titolo, numero e id con le stesse regole del PC.
  function importaXmlLocale(dati, q) {
    var xml;
    try { xml = typeof dati === 'string' ? dati : new TextDecoder('utf-8').decode(new Uint8Array(dati)); } catch (e) { return Promise.reject(new Error('non riesco a leggere il file')); }
    if (xml.charCodeAt(0) === 0xFEFF) xml = xml.slice(1);
    var mei = xml.indexOf('<mei') >= 0 && xml.indexOf('<score-partwise') < 0;
    if (xml.indexOf('<score-partwise') < 0 && xml.indexOf('<score-timewise') < 0 && !mei) return Promise.reject(new Error('il file non sembra MusicXML'));
    if (xml.length > MAX_FILE_LIBRO) return Promise.reject(new Error('il file \u00e8 troppo grande'));
    var libro = String(q.libro || '').trim().slice(0, 80) || SINGOLI;
    var base = String(q.nome || '').replace(/\.[^.]+$/, '').replace(/_/g, ' ').trim();
    var m = /<work-title>([^<]*)<\/work-title>/.exec(xml) || /<movement-title>([^<]*)<\/movement-title>/.exec(xml);
    var dato = String(q.titolo || '').trim();
    var t = dato || (m && xmlScritto(m[1]).trim()) || base || 'Senza titolo';
    var num = String(q.numero || '').trim().slice(0, 12);
    if (!num) {
      var mn = /^(\d+)\s*[.)]\s*(.+)$/.exec(t) || (!dato ? /^(\d+)[\s\-]+(\D.*)$/.exec(t) : null);
      if (mn) { num = mn[1].replace(/^0+/, '') || '0'; t = mn[2].trim(); }
    }
    function occupato(id) { return !!miei()[id] || (window.SPARTITI_INDICE || []).some(function (x) { return x.id === id; }); }
    var sid = slug(libro) + '-' + (num ? pad3(slug(num)) : slug(t).slice(0, 30)), s0 = sid, giri = 0;
    while (occupato(sid) && giri++ < 50) sid = s0 + '-' + Math.random().toString(16).slice(2, 6);
    var sp = { id: sid, libro: libro, numero: num, titolo: t.slice(0, 200), musicxml: mei ? null : xml, mei: mei ? xml : null, strofe: [], problemi: [], tono: '', origine: 'file' };
    try { mioScrivi(sp); } catch (e) { return Promise.reject(e); }
    App.save();
    return Promise.resolve({ ok: true, id: sid });
  }
  // spartiti "del canto" rimasti senza canto (per esempio arrivati da un altro apparecchio con un file dell'app): si
  // riattaccano al canto di testo dello stesso libro con lo stesso numero, se non ha già il suo spartito
  function riallaccia() {
    if (!App || !App.cantoPerSpartito || !index) return;
    if (!index.some(function (x) { return x.diCanto; })) return;
    var p = puntati(), ids = {};
    index.forEach(function (x) { ids[x.id] = 1; });
    index.forEach(function (x) { if (x.diCanto && !p[x.id]) App.cantoPerSpartito(x, ids, SINGOLI); });
  }

  // ---------------------------------------------------------------- cartella "Da importare" (solo PC)
  // Nella cartella dei dati c'è "Da importare": i file lasciati lì l'app li trova all'avvio, chiede dove metterli
  // (con le stesse finestre delle altre importazioni) e, a importazione riuscita, li sposta in "Importati".
  var cart = { file: [], altri: [], cartella: '', importati: '', letta: false, rimanda: false, quando: 0 };
  var CART_TIPI = [['xml', 'Spartiti MusicXML'], ['finale', 'File di Finale'], ['pdf', 'PDF'], ['zip', 'File dell\u2019app o libro pronto'],
    ['testo', 'Canti di testo con accordi'], ['foto', 'Foto di spartiti']];
  function cartLeggi() {
    if (LOCAL) return Promise.resolve(cart);
    return api('da_importare').then(function (r) {
      cart.file = r.file || []; cart.altri = r.altri || []; cart.cartella = r.cartella || ''; cart.importati = r.importati || '';
      cart.letta = true; cart.quando = Date.now();
      cartAvviso();
      return cart;
    });
  }
  function cartBase(n) { return String(n).split('/').pop(); }
  function cartDir(n) { return String(n).split('/').slice(0, -1).join('/'); }
  function cartPeso(b) { return b >= 1048576 ? (b / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(b / 1024)) + ' kB'; }
  function cartNomi(vs) { var n = vs.map(function (v) { return cartBase(v.nome); }); return n.slice(0, 3).join(', ') + (n.length > 3 ? ' e altri ' + (n.length - 3) : ''); }
  // la riga in cima alla pagina dei libri
  function cartAvviso() {
    var el = $('#cartAvv'); if (!el) return;
    var n = cart.file.length;
    el.innerHTML = n ? '<button class="cartavv" id="cartVai">\ud83d\udce5\u2002' + (n === 1 ? 'C\u2019\u00e8 un file' : 'Ci sono ' + n + ' file') +
      ' nella cartella \u201cDa importare\u201d: tocca qui per aggiungerl' + (n === 1 ? 'o' : 'i') + '</button>' : '';
    if (n) $('#cartVai').onclick = cartApriDialog;
  }
  // le righe della finestra: MusicXML, Finale e foto vanno insieme, cartella per cartella; gli altri uno alla volta
  function cartRighe() {
    var righe = [];
    CART_TIPI.forEach(function (T) {
      var vs = cart.file.filter(function (v) { return v.tipo === T[0]; });
      if (!vs.length) return;
      if (T[0] === 'xml' || T[0] === 'finale' || T[0] === 'foto') {
        var dirs = [];
        vs.forEach(function (v) { var d = cartDir(v.nome); if (dirs.indexOf(d) < 0) dirs.push(d); });
        dirs.forEach(function (d) {
          var g = vs.filter(function (v) { return cartDir(v.nome) === d; });
          righe.push({ tipo: T[0], voci: g, titolo: T[1] + (g.length > 1 ? ' (' + g.length + ')' : '') + (d ? ', cartella \u201c' + d + '\u201d' : ''), sotto: cartNomi(g) });
        });
      } else vs.forEach(function (v) {
        var d = cartDir(v.nome);
        righe.push({ tipo: T[0], voci: [v], titolo: cartBase(v.nome), sotto: T[1] + ', ' + cartPeso(v.byte) + (d ? ', cartella \u201c' + d + '\u201d' : '') });
      });
    });
    return righe;
  }
  function cartDialog(prima) {
    var n = cart.file.length, righe = cartRighe(), h = '<h3>Cartella \u201cDa importare\u201d</h3>';
    if (prima) h += '<p>' + esc(prima) + '</p>';
    if (!n) h += '<p>' + (cart.letta ? 'Adesso nella cartella non ci sono file da importare. ' : '') +
      'Metti l\u00ec i file dei canti: spartiti in PDF, MusicXML, file di Finale, file dell\u2019app (.zip), canti di testo con accordi. ' +
      'Poi tocca \u201cControlla di nuovo\u201d: l\u2019app chiede in quale libro metterli e, dopo averli importati, li sposta nella cartella \u201cImportati\u201d.</p>';
    else h += '<p style="color:var(--muted);font-size:14px">' + (n === 1 ? 'Un file aspetta di essere importato' : n + ' file aspettano di essere importati') +
      '. Per ognuno l\u2019app chiede in quale libro metterlo; dopo l\u2019importazione lo sposta nella cartella \u201cImportati\u201d.</p><div class="cartel">' +
      righe.map(function (r, i) {
        return '<div class="cartriga"><div class="cartnome"><b>' + esc(r.titolo) + '</b><span>' + esc(r.sotto) + '</span></div><button class="btn pri" data-r="' + i + '">Importa</button></div>';
      }).join('') + '</div>';
    if (cart.altri.length) h += '<p style="font-size:13px;color:var(--muted)">Questi non li so leggere e restano dove sono: ' + esc(cart.altri.slice(0, 6).map(cartBase).join(', ')) +
      (cart.altri.length > 6 ? ' e altri ' + (cart.altri.length - 6) : '') + '</p>';
    h += '<p style="font-size:12px;color:var(--muted);overflow-wrap:anywhere">' + esc(cart.cartella) + '</p>' +
      '<div class="btns"><button class="btn" data-a="apri">Apri la cartella</button><button class="btn" data-a="rileggi">Controlla di nuovo</button>' +
      '<button class="btn' + (n ? '' : ' pri') + '" data-a="no">' + (n ? 'Pi\u00f9 tardi' : 'Chiudi') + '</button></div>';
    var p = App.modal(h, { center: true });
    p.classList.add('largo'); p.id = 'cartDlg';
    $$('[data-r]', p).forEach(function (b) { b.onclick = function () { cartImporta(righe[+b.dataset.r]); }; });
    p.querySelector('[data-a=apri]').onclick = function () { cartApri('da_importare'); };
    p.querySelector('[data-a=rileggi]').onclick = function () { cartLeggi().then(function () { cartDialog(); }, function (e) { App.toast(e.message); }); };
    p.querySelector('[data-a=no]').onclick = function () { if (n) cart.rimanda = true; App.closeModal(true); };
  }
  // aperta a mano (menu o riga in cima ai libri): rilegge la cartella e riprende a proporre i file uno dopo l'altro
  function cartApriDialog() {
    cart.rimanda = false;
    cartLeggi().then(function () { cartDialog(); }, function (e) { App.toast('Non riesco a leggere la cartella: ' + e.message); });
  }
  function cartApri(quale) {
    post('apri_cartella', { quale: quale || 'da_importare' }).then(function (r) {
      if (r.ok) App.toast('Cartella aperta in Esplora file');
      else App.confirmBox('Non riesco ad aprire la cartella da qui', 'La trovi in:<br><b style="overflow-wrap:anywhere">' + esc(r.cartella) + '</b>', 'OK', function () { });
    }).catch(function (e) { App.toast(e.message); });
  }
  function cartImporta(riga, come) {
    if (riga.tipo === 'pdf' && !come) {
      App.menu([
        { label: '\ud83c\udfbc  \u00c8 un PDF di spartiti (con le note)', fn: function () { cartImporta(riga, 'spartiti'); } },
        { label: '\ud83d\udcc4  \u00c8 un PDF di canti (testo e accordi)', fn: function () { cartImporta(riga, 'testo'); } }
      ]);
      return;
    }
    if (riga.tipo === 'foto' && riga.voci.length > 1 && !come) {
      App.menu([
        { label: 'Sono le pagine di un solo canto (' + riga.voci.length + ' foto)', fn: function () { cartImporta(riga, 'insieme'); } },
        { label: 'Sono canti diversi: comincio da \u201c' + cartBase(riga.voci[0].nome) + '\u201d', fn: function () { cartImporta(riga, 'una'); } }
      ]);
      return;
    }
    var voci = come === 'una' ? riga.voci.slice(0, 1) : riga.voci, files = [];
    App.modal('<h3>Leggo i file\u2026</h3><p id="ipp"></p><div class="pbar"><div id="ipb"></div></div>', { center: true, locked: true });
    (function next(i) {
      if (i >= voci.length) { App.closeModal(true); parti(); return; }
      var t = $('#ipp'), b = $('#ipb');
      if (t) t.textContent = cartBase(voci[i].nome) + (voci.length > 1 ? ' (' + (i + 1) + ' di ' + voci.length + ')' : '');
      if (b) b.style.width = Math.round(i / voci.length * 100) + '%';
      fetch('/api/da_importare_file?nome=' + encodeURIComponent(voci[i].nome)).then(function (r) {
        if (!r.ok) throw new Error('Nella cartella non trovo pi\u00f9 ' + cartBase(voci[i].nome));
        return r.arrayBuffer();
      }).then(function (buf) {
        var f = new File([buf], cartBase(voci[i].nome)); f.daCartella = voci[i].nome;
        files.push(f); next(i + 1);
      }).catch(function (e) { App.closeModal(true); App.toast(e.message); cartLeggi().then(function () { cartDialog(); }, function () { }); });
    })(0);
    function parti() {
      var d = cartDir(voci[0].nome);
      if (d) files.libro = d.split('/')[0];
      giro = { file: files.slice(), fine: cartFine };
      function fatto() { giroFatto(files); }
      if (riga.tipo === 'testo') {
        files[0].arrayBuffer().then(function (buf) {
          var u8 = new Uint8Array(buf), testo;
          try { testo = new TextDecoder('utf-8', { fatal: true }).decode(u8); } catch (e) { testo = new TextDecoder('windows-1252').decode(u8); }
          window.onFileImported(encodeURIComponent(files[0].name), testo.replace(/^\ufeff/, ''), fatto);
        });
      } else if (riga.tipo === 'pdf' && come === 'testo') {
        if (!(window.Android && window.Android.apriPdfDati)) { App.toast('Qui non posso leggere i PDF di canti'); return; }
        files[0].arrayBuffer().then(function (buf) { window.Android.apriPdfDati(new Uint8Array(buf), fatto, files[0].name); });
      } else ({ pdf: importPdf, xml: importXml, finale: importFinale, zip: importLibro, foto: importFoto })[riga.tipo](files);
    }
  }
  // i file importati passano in "Importati"; se ne restano altri la finestra torna, quando quelle dell'importazione sono chiuse
  function cartFine(nomi) {
    post('importati', { nomi: nomi }).then(function (r) {
      return cartLeggi().then(function () {
        var n = (r.spostati || []).length, resto = cart.file.length;
        cartDopo(function (libero) {
          if (r.errori && r.errori.length) {
            var m = 'Importati, ma non sono riuscito a spostarli nella cartella \u201cImportati\u201d: spostali tu, altrimenti l\u2019app te li ripropone.';
            if (libero) App.confirmBox('File non spostati', m + '<br><br>' + r.errori.slice(0, 6).map(esc).join('<br>'), 'OK', function () { }); else App.toast(m);
            return;
          }
          var msg = n === 1 ? 'File spostato nella cartella \u201cImportati\u201d' : n + ' file spostati nella cartella \u201cImportati\u201d';
          if (libero && resto && !cart.rimanda) cartDialog(msg + '.');
          else App.toast(msg + (resto ? '. Da importare ne rest' + (resto === 1 ? 'a 1' : 'ano ' + resto) : ''));
        });
      });
    }).catch(function (e) { App.toast('File importati, ma non spostati nella cartella \u201cImportati\u201d: ' + e.message); });
  }
  // aspetta che le finestre aperte (riepiloghi, avvisi) siano chiuse
  function cartDopo(fn) {
    var giri = 0, liberi = 0;
    (function guarda() {
      var r = $('#modal-root');
      liberi = r && r.firstChild ? 0 : liberi + 1;
      if (liberi >= 3) return fn(true);
      if (++giri > 450) return fn(false);        // tre minuti con una finestra aperta: basta il messaggio
      setTimeout(guarda, 400);
    })();
  }
  // all'avvio: se nella cartella c'è qualcosa, lo dice (solo dalla pagina dei libri)
  function cartAvvio() {
    if (LOCAL) return;
    cartLeggi().then(function () {
      if (!cart.file.length) return;
      cartDopo(function (libero) { if (libero && !cart.rimanda && !location.hash.replace(/^#\/?/, '')) cartDialog(); });
    }).catch(function () { });
  }
  function settingsDialog() {
    var s = settings();
    var p = App.modal('<h3>Spartiti</h3>' +
      '<div class="row"><div class="lab">Nomi delle note negli accordi</div><div class="seg" data-k="notation"><button data-v="it"' + (s.notation !== 'en' ? ' class="on"' : '') + '>Do Re Mi</button><button data-v="en"' + (s.notation === 'en' ? ' class="on"' : '') + '>C D E</button></div></div>' +
      '<div class="row"><div class="lab">Grandezza</div><div class="seg"><button data-z="-4">A\u2212</button><button data-z="4">A+</button></div></div>' +
      (App.triangoliMetti ? '<div class="row"><div class="lab">Triangolo \u26a0 sugli spartiti da controllare<br><span style="font-size:12px;color:var(--muted)">spento, non si vede pi\u00f9 su nessuno</span></div><button class="switch' + (triangoliAccesi() ? ' on' : '') + '" id="stTri"></button></div>' : '') +
      '<div class="btns"><button class="btn pri" data-a="ok">Fatto</button></div>', { center: true });
    if ($('#stTri')) $('#stTri').onclick = function () { App.triangoliMetti(!triangoliAccesi()); st.daCtrl = false; this.classList.toggle('on', triangoliAccesi()); };
    $$('.seg[data-k] button', p).forEach(function (b) { b.onclick = function () { s.notation = b.dataset.v; App.save(); App.closeModal(true); settingsDialog(); }; });
    $$('[data-z]', p).forEach(function (b) { b.onclick = function () { s.zoom = Math.max(20, Math.min(90, s.zoom + +b.dataset.z)); App.save(); App.toast('Grandezza ' + s.zoom); }; });
    p.querySelector('[data-a=ok]').onclick = function () { App.closeModal(); if (cur) renderScoreArea(); else { renderChips(); renderList(); } };
  }

  // ---------------------------------------------------------------- spartito
  function renderScore(id) {
    view = { edit: false, sel: null };
    if (LOCAL && (App.db().spartitiEliminati || []).indexOf(id) >= 0) {
      $('#app').innerHTML = '<div class="songview spview"><div class="bar"><button class="ib" id="spBack">' + App.ICON.back + '</button><div class="ttl">Spartito eliminato</div></div>' +
        '<div class="sparea"><div class="empty">Hai eliminato questo spartito.<br><br><button class="btn pri" id="spRip">Ripristina lo spartito</button></div></div></div>';
      $('#spBack').onclick = goBack;
      $('#spRip').onclick = function () { post('ripristina_spartiti', [id]).then(function () { index = null; App.toast('Spartito ripristinato'); renderScore(id); }); };
      return;
    }
    $('#app').innerHTML = '<div class="songview spview"><div class="bar"><button class="ib" id="spBack">' + App.ICON.back + '</button><div class="ttl" id="spT">\u2026</div></div><div class="sparea"><div class="empty">Apro lo spartito\u2026</div></div></div>';
    $('#spBack').onclick = goBack;
    Promise.all([api('spartito?id=' + encodeURIComponent(id)), verovio(), loadIndex()]).then(function (r) {
      var sp = r[0];
      if (!sp.musicxml && !sp.mei && sp.melodia) {
        // inno senza musica propria: usa la melodia indicata, con le sue strofe
        var mx = (index || []).filter(function (y) { return y.id === sp.melodia || (y.libro === sp.libro && String(y.numero) === String(sp.melodia)); })[0];
        return api('spartito?id=' + encodeURIComponent(mx ? mx.id : sp.melodia)).then(function (m) {
          sp._melodia = m;
          openScore(sp);
        }).catch(function () { openScore(sp); });
      }
      openScore(sp);
    }).catch(function (e) {
      $('.sparea').innerHTML = '<div class="empty">Non riesco ad aprire lo spartito: ' + esc(e.message) + '</div>';
    });
  }
  // dallo spartito aperto dal suo canto si torna al testo del canto, che prende il posto dello spartito
  function goBack() { suonoChiudi(true); var b = backTo; backTo = 'spartiti'; App.go(b, /^song\//.test(b)); }
  // precedente e successivo: gli spartiti dello stesso libro, numero dopo numero
  function vicini() {
    var l = visibili().filter(function (x) { return x.libro === cur.libro; }).sort(numCmp), i = -1;
    l.some(function (x, k) { if (x.id === cur.id) { i = k; return true; } return false; });
    return { l: l, i: i };
  }
  function aggiornaVicini() {
    var v = vicini(), a = $('#spPrev'), b = $('#spNext'), sc = conIlCanto();
    if (sc) { if (a) a.disabled = !App.passoCanto(sc.id, -1, true); if (b) b.disabled = !App.passoCanto(sc.id, 1, true); return; }
    if (a) a.disabled = v.i <= 0;
    if (b) b.disabled = v.i < 0 || v.i >= v.l.length - 1;
  }
  function passo(d) {
    if (!cur) return;
    var sc = conIlCanto();
    if (sc) { suonoChiudi(true); App.passoCanto(sc.id, d); return; }
    var v = vicini(), j = v.i + d;
    if (v.i < 0 || j < 0 || j >= v.l.length) { App.toast(d > 0 ? 'Ultimo spartito del libro' : 'Primo spartito del libro'); return; }
    suonoChiudi(true);
    App.go('spartito/' + v.l[j].id, true);
  }
  // col dito, come un libro: nelle due pagine affiancate prima gira le pagine dello spartito, poi passa al successivo
  function sfoglia(d) {
    if (bookMode() && $('#spScore .bpage')) {
      var n = $$('#spScore .bpage').length, ns = view.sp + 2 * d;
      if (ns >= 0 && ns < n) { page(d); return; }
    }
    passo(d);
  }
  // la grandezza del titolo in alto vale per tutta l'app; se la barra cambia altezza le due pagine vanno ridisegnate
  function titoloDialog() {
    App.titoloDialog($('#spT') ? $('#spT').textContent : '', function (vivo) { if (!vivo) rifaiSeAltezza(); });
  }
  function canonicalMei(sp) {
    if (sp.mei) return sp.mei;
    var src = sp.musicxml || (sp._melodia && (sp._melodia.mei || sp._melodia.musicxml));
    if (!src) return '';
    tk.setOptions({ transpose: '' });
    tk.loadData(/<score-(partwise|timewise)/.test(src.slice(0, 4000)) ? elisioniXml(src) : src);
    var mei = tk.getMEI();
    return mei;
  }
  function openScore(sp) {
    cur = sp;
    seguiIlCanto();
    var own = !!(sp.musicxml || sp.mei);
    sp.mei = own ? canonicalMei(sp) : null;
    if (!own && sp._melodia) { sp._melodia.mei = canonicalMei(sp._melodia); }
    var s = settings();
    var mel = sp._melodia;
    $('#app').innerHTML = '<div class="songview spview" id="spv">' +
      '<div class="bar"><div class="bl">' +
      '<button class="ib" id="spBack" aria-label="Indietro" title="Indietro">' + App.ICON.back + '</button>' +
      '<button class="ib" id="spHome" aria-label="Pagina iniziale" title="Pagina iniziale: i libri">' + App.ICON.home + '</button>' +
      '<div class="ttl" id="spT" title="Tocca per cambiare la grandezza del titolo">' + esc((sp.numero ? sp.numero + '. ' : '') + (sp.titolo || '')) + '</div>' +
      (sp.mei || mel ? '<button class="txtbtn vbtn" id="spVista" title="Come vedere lo spartito: con le note, solo testo e accordi, solo parole"></button>' : '') +
      (cantoLegato() ? '<button class="txtbtn vbtn" id="spCanto" title="Torna al testo con gli accordi di questo canto">\u266b<span class="lb"> Testo</span></button>' : '') + '</div>' +
      '<div class="br"><button class="ib" id="spPrev" aria-label="Spartito precedente" title="Spartito precedente">' + App.ICON.prev + '</button>' +
      '<button class="ib" id="spNext" aria-label="Spartito successivo" title="Spartito successivo">' + App.ICON.next + '</button><i class="spz"></i>' +
      (sp.mei || mel ? '<button class="txtbtn keybtn" id="spKey" title="Cambia tonalit\u00e0"></button>' +
        '<button class="ib" id="spDn" title="Mezzo tono sotto">\u2212\u00bd</button><button class="ib" id="spUp" title="Mezzo tono sopra">+\u00bd</button>' +
        '<button class="ib" id="spZo" title="Note pi\u00f9 piccole">A\u2212</button><button class="ib" id="spZi" title="Note pi\u00f9 grandi">A+</button>' +
        '<button class="ib tx" id="spTo" title="Testo pi\u00f9 piccolo">T\u2212</button><button class="ib tx" id="spTi" title="Testo pi\u00f9 grande">T+</button>' +
        '<button class="ib" id="spBook" title="Due pagine affiancate / una colonna">\ud83d\udcd6</button>' +
        (window.Suona ? '<button class="ib" id="spPlay" title="Ascolta lo spartito">' + ICO_S.via + '</button>' : '') +
        (sp.mei ? '<button class="txtbtn" id="spEdit" title="Correggi note, accordi, simboli e scritte">\u270e<span class="lb"> Modifica</span></button>' : '') +
        '<button class="txtbtn" id="spNote" title="Torna allo spartito con le note">\u266a<span class="lb"> Note</span></button>' : '') +
      (LOCAL ? '' : '<button class="txtbtn rvbtn hidden" id="spRv">\u2713<span class="lb"> Rivisto</span></button>') +
      '<button class="ib" id="spMore" aria-label="Altro">' + App.ICON.more + '</button></div></div>' +
      '<div class="edithint hidden" id="spHint"><span>' + HINT_NOTE + '</span><span class="hst" id="spHintS"></span>' +
      '<span class="hbt">' + (window.Suona && sp.mei ? '<button class="btn" id="spAsc" title="Ascolta la strofa che c\u2019\u00e8 sotto le note">\u25b6 Ascolta</button>' : '') + '<button class="btn" id="spDone">Fine</button></span></div>' +
      '<div class="suono corr hidden" id="spCorr"></div>' +
      '<div class="suono hidden" id="spSuono"></div>' +
      '<div class="sparea" id="spArea"><div class="score" id="spScore"></div>' +
      (mel ? '<div class="spnote">Si canta sulla melodia dell\u2019inno ' + esc(mel.numero) + ' (' + esc(mel.titolo) + ').</div>' : '') +
      '<div class="strofe" id="spStr"></div></div>' +
      '<div class="chit hidden" id="spChit"></div>' +
      '<button class="pgbtn up hidden" id="pgUp">\u25b2</button><button class="pgbtn dn hidden" id="pgDn">\u25bc</button>' +
      '<button class="bkbtn prev hidden" id="bkPrev">\u25c0</button><div class="bkinfo hidden" id="bkInfo"></div><button class="bkbtn next hidden" id="bkNext">\u25b6</button></div>';
    $('#spBack').onclick = goBack;
    $('#spMore').onclick = scoreMenu;
    if ($('#spRv')) { $('#spRv').onclick = rivistoSp; rivistoSpTasto(); }
    // in "Modifica" un tocco su una strofa scritta sotto apre il suo testo da correggere
    $('#spArea').addEventListener('click', function (e) {
      if (!e.target.closest || vista() !== 'note') return;
      var st = e.target.closest('.strofa'), v = $('#spv');
      if (!st || st.dataset.i == null || (v && v.classList.contains('immersive'))) return;
      var q = st.dataset.i === 'prima' ? 'prima' : parseInt(st.dataset.i, 10);
      if (view.edit) strofeDialog(q === 'prima' ? -1 : q); else strofaToccata(q);
    });
    $('#spHome').onclick = function () { suonoChiudi(true); backTo = 'spartiti'; App.home(); };
    $('#spPrev').onclick = function () { passo(-1); };
    $('#spNext').onclick = function () { passo(1); };
    $('#spT').onclick = titoloDialog;
    if ($('#spVista')) $('#spVista').onclick = vistaMenu;
    if ($('#spNote')) $('#spNote').onclick = function () { vistaMetti('note'); };
    if ($('#spCanto')) $('#spCanto').onclick = alCanto;
    vistaUi();
    aggiornaVicini();
    if ($('#spKey')) {
      $('#spKey').onclick = keyDialog;
      $('#spUp').onclick = function () { stepKey(1); };
      $('#spDn').onclick = function () { stepKey(-1); };
      $('#spZi').onclick = function () { zoom(4); };
      $('#spZo').onclick = function () { zoom(-4); };
      $('#spTi').onclick = function () { textSize(10); };
      $('#spTo').onclick = function () { textSize(-10); };
      $('#spBook').onclick = function () { var s = settings(); s.libro = !s.libro; App.save(); view.sp = 0; renderScoreArea(); if (s.libro && !bookMode()) App.toast('Le due pagine si vedono solo su uno schermo largo'); };
    }
    view.sp = 0;
    corr.id = null; corr.tolto = null;
    suonoChiudi(true);
    suono.fonti = null;
    if ($('#spPlay')) $('#spPlay').onclick = suonoTasto;
    if ($('#spEdit')) $('#spEdit').onclick = function () { setEdit(!view.edit); };
    $('#spDone').onclick = function () { setEdit(false); };
    if ($('#spAsc')) $('#spAsc').onclick = suonoTasto;
    if (vista() === 'note') renderStanzas();
    renderScoreArea();
    setupTouch();
    try { if (window.Android && window.Android.keepScreenOn) window.Android.keepScreenOn(true); } catch (e) { }
    // le registrazioni di questo spartito; un file audio che stava suonando dal suo canto di testo continua qui
    regCarica(); regDopoFinestra();
    if (dopoAperto) { var poi = dopoAperto; dopoAperto = null; setTimeout(function () { if (cur === sp) poi(); }, 200); }
  }
  function target() { return cur.mei ? cur : cur._melodia; }
  // ---- le strofe scritte sotto lo spartito
  // il numero con cui comincia una strofa ("2. ..."), oppure 0 ("2° Coro: ..." non è la strofa 2)
  function numStrofa(t) { var m = /^\s*(\d{1,2})\s*[.)\u00b0]?(?=\s|$)(?!\s*(?:coro|rit))/i.exec(String(t || '')); return m ? parseInt(m[1], 10) : 0; }
  // L'ordine in cui si leggono: per numero, quando le strofe hanno il numero (in qualche inno il PDF le dava 2 4 3 5).
  // Una strofa senza numero (per esempio "CORO: ...") resta dopo quella che la precede. Ritorna gli indici di cur.strofe.
  function strofeOrd() {
    var st = (cur && cur.strofe) || [], gruppi = [];
    st.forEach(function (x, i) {
      var n = numStrofa(x.testo);
      if (n || !gruppi.length) gruppi.push({ n: n, i: [i] }); else gruppi[gruppi.length - 1].i.push(i);
    });
    var num = gruppi.filter(function (g) { return g.n; }), visti = {};
    if (num.length > 1 && num.every(function (g) { var nuovo = !visti[g.n]; visti[g.n] = 1; return nuovo; })) {
      gruppi = (gruppi[0].n ? [] : [gruppi[0]]).concat(num.slice().sort(function (a, b) { return a.n - b.n; }));
    }
    var out = [];
    gruppi.forEach(function (g) { g.i.forEach(function (i) { out.push(i); }); });
    return out;
  }
  function strofeHtml() {
    var sn = strofaNoteOra(), out = [];
    if (sn != null) {
      // sotto le note c'\u00e8 un'altra strofa: qui, al suo posto, si legge la prima
      var pr = [];
      try { pr = corpoTesto(cur.mei, false).prima; } catch (e) { pr = []; }
      if (pr.length) out.push('<div class="strofa prima" data-i="prima">' + App.strofaHtml('1. ' + pr.join('\n')) + '</div>');
    }
    strofeOrd().forEach(function (i) { if (i !== sn) out.push('<div class="strofa" data-i="' + i + '">' + App.strofaHtml(cur.strofe[i].testo) + '</div>'); });
    return out;
  }
  // ---- un'altra strofa sotto le note al posto della prima (si vede e si stampa: lo spartito salvato non cambia)
  // le strofe che si possono mettere sotto le note: quelle con il numero, quando sotto le note c'\u00e8 gi\u00e0 la prima
  function strofePosabili() {
    if (!cur || !cur.mei || !window.Sillabe || cur.mei.indexOf('<verse') < 0) return [];
    return strofeOrd().filter(function (i) { return numStrofa(cur.strofe[i].testo) > 1 && strofaParti(cur.strofe[i].testo).strofa.length; });
  }
  function strofaNoteOra() { return view && view.strofaNote != null && cur && cur.mei && cur.strofe && cur.strofe[view.strofaNote] ? view.strofaNote : null; }
  // ---- le sillabe di un'altra strofa corrette a mano: cur.sillabeStrofe[numero della strofa] = { testo, note, s }
  // testo = la strofa com'era quando sono state corrette; note = quante note da cantare aveva lo spartito;
  // s = [[nota, riga, sillaba], ...] nell'ordine in cui si cantano: nota è il posto tra le note da cantare (da 0), riga la
  // riga di testo sotto le note, la sillaba è scritta come nella finestra "Cambia la sillaba" ("Glo-" continua sulla nota
  // dopo, "-ria" viene da quella prima, "se‿in" sono due parole sulla stessa nota). Valgono finché non cambiano le parole
  // della strofa o le note dello spartito: altrimenti sotto le note tornano le sillabe messe in automatico.
  function silParti(s) {
    s = String(s || '');
    var core = s.replace(/^-+/, '').replace(/-+$/, '');
    var p = core ? partiDa(core, !/^-/.test(s), !/-$/.test(s)) : [];
    return p.length ? p : null;
  }
  function testoPiano(t) { return String(t || '').replace(/\r/g, '').split('\n').map(function (x) { return x.replace(/\s+/g, ' ').trim(); }).filter(Boolean).join('\n'); }
  // solo i campi che l'app conosce, entro limiti ragionevoli (arrivano anche da un file o da una copia di sicurezza)
  function sillabePulite(o) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
    var out = {}, quante = 0;
    function intero(x, min, max) { return typeof x === 'number' && x === Math.floor(x) && x >= min && x <= max; }
    Object.keys(o).slice(0, 60).forEach(function (k) {
      var v = o[k];
      if (!/^\d{1,2}$/.test(k) || !v || typeof v !== 'object' || typeof v.testo !== 'string' || !Array.isArray(v.s) || !intero(v.note, 1, 20000)) return;
      var s = [];
      v.s.slice(0, 4000).forEach(function (e) {
        if (!Array.isArray(e) || !intero(e[0], 0, v.note - 1) || !intero(e[1], 1, 4) || typeof e[2] !== 'string' || !e[2].trim() || e[2].length > 80) return;
        s.push([e[0], e[1], e[2]]);
      });
      if (s.length) { out[String(parseInt(k, 10))] = { testo: v.testo.slice(0, 4000), note: v.note, s: s }; quante++; }
    });
    return quante ? out : null;
  }
  // Le sillabe che arrivano da un file dell'app: restano le mie, del file prendo quelle delle strofe che qui non ho
  // corretto; con sostituisci vince il file. Ritorna { sil, tenuto } (tenuto: il file ne aveva di diverse dalle mie).
  function sillabeUnisci(mie, file, sostituisci) {
    if (sostituisci) return { sil: file || null, tenuto: false };
    if (!file) return { sil: mie || null, tenuto: false };
    var out = {}, tenuto = false, js = JSON.stringify;
    Object.keys(mie || {}).forEach(function (k) { out[k] = mie[k]; });
    Object.keys(file).forEach(function (k) { if (!out[k]) out[k] = file[k]; else if (js(out[k]) !== js(file[k])) tenuto = true; });
    return { sil: Object.keys(out).length ? out : null, tenuto: tenuto };
  }
  function sillabeMano(n) { var s = cur && cur.sillabeStrofe; return s && s[n] && Array.isArray(s[n].s) && s[n].s.length ? s[n] : null; }
  // Dove stanno le sillabe di una strofa: per ogni parte "strofa" dello spartito e per ogni sua riga di testo, le note
  // della parte (da..a).
  function campiStrofa(parti, file) {
    var campi = [];
    file.forEach(function (f) { if (f.tipo === 'strofa') campi.push({ da: parti[f.parte].da, a: parti[f.parte].a, r: f.r }); });
    return campi;
  }
  function campoDi(campi, j, r) { for (var x = 0; x < campi.length; x++) if (campi[x].r === r && j >= campi[x].da && j <= campi[x].a) return campi[x]; return null; }
  // le sillabe corrette a mano della strofa numero n (testo t), se valgono ancora: [{ j, r, parti }] in ordine di canto
  function sillabeValide(n, t, N, campi) {
    var h = sillabeMano(n);
    if (!h || h.note !== N.length || testoPiano(h.testo) !== testoPiano(t)) return null;
    var out = [], visti = {}, ok = true;
    h.s.forEach(function (e) {
      var p = silParti(e[2]), k = e[0] + ':' + e[1], c = campoDi(campi, e[0], e[1]);
      if (!p || visti[k] || !c) { ok = false; return; }
      visti[k] = 1; out.push({ j: e[0], r: e[1], parti: p, c: campi.indexOf(c) });
    });
    if (!ok || !out.length) return null;
    return out.sort(function (a, b) { return (a.c - b.c) || (a.j - b.j); });
  }
  // le parole di una lista di parti di sillaba, e le parti di un testo scritto (capo = lì comincia un verso)
  function paroleDaParti(lista) { var W = [], w = null; lista.forEach(function (p) { if (!w || p.wp === 'i' || p.wp === 's') { w = []; W.push(w); } w.push(p); }); return W; }
  function partiDelTesto(righe) {
    var out = [];
    window.Sillabe.testo(righe).forEach(function (s) { partiDa(s.t, s.ws, s.we).forEach(function (p, q) { p.capo = !!s.ls && q === 0; out.push(p); }); });
    return out;
  }
  // Quando cambia il testo di una strofa che ha le sillabe corrette a mano: le sillabe restano al loro posto se le parole
  // sono le stesse, o se quelle cambiate hanno lo stesso numero di sillabe (un errore di battitura). Altrimenti null.
  function sillabeTrasporta(h, testo) {
    if (!window.Sillabe || !h || !Array.isArray(h.s)) return null;
    var E = h.s.map(function (e) { return { j: e[0], r: e[1], parti: silParti(e[2]) || [] }; }), vecchie = [];
    E.forEach(function (e) { e.parti.forEach(function (p) { vecchie.push(p); }); });
    var A = paroleDaParti(vecchie), B = paroleDaParti(partiDelTesto(strofaParti(testo).strofa));
    if (!A.length || A.length !== B.length) return null;
    for (var k = 0; k < A.length; k++) {
      var ta = A[k].map(function (p) { return p.t; }).join(''), tb = B[k].map(function (p) { return p.t; }).join('');
      if (ta === tb) continue;
      if (A[k].length !== B[k].length) return null;
      for (var q = 0; q < A[k].length; q++) A[k][q].t = B[k][q].t;
    }
    return { testo: testo, note: h.note, s: E.filter(function (e) { return e.parti.length; }).map(function (e) { return [e.j, e.r, scriviParti(e.parti)]; }) };
  }
  // che cosa succede alle sillabe corrette a mano quando si salvano le strofe nuove (vedi strofeSalva)
  function sillabeDopoTesto(nuove) {
    var S = cur.sillabeStrofe, tutte = {}, cambia = false, tenute = [], perse = [];
    if (!S) return { cambia: false, nota: '' };
    function conNumero(l, n) { return (l || []).filter(function (x) { return numStrofa(x.testo) === n; })[0]; }
    Object.keys(S).forEach(function (k) {
      var h = S[k], n = parseInt(k, 10), nuova = conNumero(nuove, n), vecchia = conNumero(cur.strofe, n);
      tutte[k] = h;
      if (!nuova || !h || testoPiano(h.testo) === testoPiano(nuova.testo)) return;
      var eraBuona = !!vecchia && testoPiano(h.testo) === testoPiano(vecchia.testo), t = sillabeTrasporta(h, nuova.testo);
      if (t) { tutte[k] = t; cambia = true; if (eraBuona) tenute.push(n); }
      else if (eraBuona) perse.push(n);
    });
    var nota = '';
    if (tenute.length) nota += '. Le sillabe che avevi corretto nella strofa ' + tenute.join(', ') + ' sono rimaste al loro posto';
    if (perse.length) nota += '. Nella strofa ' + perse.join(', ') + ' sono cambiate le parole: sotto le note tornano le sillabe messe in automatico';
    return { cambia: cambia, tutte: tutte, nota: nota };
  }
  // La fila di note di una strofa con le sillabe corrette a mano, per la vista con gli accordi (vedi paroleDa): capo dove
  // comincia un verso della strofa, contando le parole. null se sotto le note le parole non sono più quelle della strofa.
  function filaMano(mano, campi, righe) {
    if (!window.Sillabe) return null;
    var per = {}, inizi = [], w = null;
    mano.forEach(function (e) {
      per[e.j + ':' + e.r] = e;
      e.parti.forEach(function (p) { if (!w || p.wp === 'i' || p.wp === 's') inizi.push(e); w = p; });
    });
    var B = paroleDaParti(partiDelTesto(righe));
    if (inizi.length !== B.length) return null;
    var capi = {}, fila = [];
    inizi.forEach(function (e, k) { if (B[k][0].capo) capi[e.j + ':' + e.r] = true; });
    campi.forEach(function (k, ci) {
      var sue = mano.filter(function (e) { return e.c === ci; });
      if (!sue.length) return;
      var ultimo = k.r === 1 ? k.a : sue[sue.length - 1].j;
      for (var j = sue[0].j; j <= ultimo; j++) { var e = per[j + ':' + k.r]; fila.push({ j: j, sil: e ? e.parti : null, capo: !!capi[j + ':' + k.r] }); }
    });
    return fila;
  }
  // lo spartito con la strofa i (indice di cur.strofe) scritta sotto le note della prima, divisa in sillabe e con il suo
  // numero davanti. Le sillabe sono quelle corrette a mano, se ci sono e valgono ancora; altrimenti seguono quelle della
  // prima strofa (vedi posaSuGuida).
  function conStrofa(mei, i) {
    var st = cur.strofe[i]; if (!st) return null;
    var n = numStrofa(st.testo), h = sillabeMano(n), c = view.cs;
    if (c && c.i === i && c.src === mei && c.testo === st.testo && c.h === h) return c;
    var doc = new DOMParser().parseFromString(mei, 'application/xml'), N = cantabili(doc, 1);
    var parti = partiCanto(N), file = fileCanto(N, parti), G = guidaDi(N, file, 'strofa'), campi = campiStrofa(parti, file);
    if (!G.rif.some(function (rf) { return rf.v; })) return null;
    var sp = strofaParti(st.testo), mano = sillabeValide(n, st.testo, N, campi), R = null, da = mano || [];
    if (!mano) {
      R = posaSuGuida(G, sp.strofa);
      if (!R) return null;
      G.rif.forEach(function (rf, x) {
        var q = R.note[x], p = q && q.tipo !== 'mel' ? partiDa(q.t, q.ws, q.we) : null;
        if (p && p.length) da.push({ j: rf.j, r: rf.r, parti: p });
      });
    }
    // dalle note della strofa vanno via le sillabe della prima, poi si scrivono quelle di questa
    campi.forEach(function (k) { for (var j = k.da; j <= k.a; j++) if (versiDi(N[j].el, k.r).length) versoScrivi(doc, N[j], k.r, null); });
    var pre = n + '.\u00a0', numId = '';
    da.forEach(function (e, x) {
      versoScrivi(doc, N[e.j], e.r, x ? e.parti : [{ t: pre + e.parti[0].t, wp: e.parti[0].wp }].concat(e.parti.slice(1)));
      if (!x) { var v1 = versiDi(N[e.j].el, e.r)[0], s1 = v1 ? v1.getElementsByTagNameNS('*', 'syl')[0] : null; numId = s1 ? s1.getAttribute('xml:id') : ''; }
    });
    c = view.cs = { i: i, src: mei, testo: st.testo, h: h, mei: new XMLSerializer().serializeToString(doc), forzature: R ? R.forzature : 0, righe: sp.strofa.length, n: n,
      mano: !!mano, scadute: !!(h && !mano), campi: campi, numId: numId, pre: pre, quante: N.length };
    return c;
  }
  // lo spartito da disegnare: quello salvato, oppure quello con la strofa scelta sotto le note
  function meiDaVedere(t) {
    var sn = strofaNoteOra();
    if (sn == null || t !== cur) return t.mei;
    var c = null;
    try { c = conStrofa(t.mei, sn); } catch (e) { c = null; }
    return c ? c.mei : t.mei;
  }
  function strofaNoteMetti(i) {            // i: indice della strofa, oppure null per tornare alla prima
    suono.giro = null;
    if (window.Suona && suono.aperto && window.Suona.attivo()) window.Suona.ferma();
    view.strofaNote = i; view.cs = null; view.sp = 0;
    if (view.edit) { corrChiudi(); hintMetti(); }
    if (vista() !== 'note') vistaMetti('note'); else { vistaUi(); renderStanzas(); renderScoreArea(); }
    var a = $('#spArea'); if (a) a.scrollTop = 0;
    if (i == null) return;
    var c = view.cs;
    if (!c || c.i !== i) { view.strofaNote = null; hintMetti(); vistaUi(); renderStanzas(); renderScoreArea(); App.toast('Non riesco a mettere questa strofa sotto le note'); }
    else if (c.mano) App.toast('Strofa ' + c.n + ' sotto le note, con le sillabe che hai corretto');
    else if (c.scadute) App.toast('Strofa ' + c.n + ' sotto le note. Le sillabe che avevi corretto non valgono pi\u00f9, perch\u00e9 sono cambiate le parole della strofa o le note: sono tornate quelle messe in automatico');
    else if (c.forzature > c.righe * 0.5) App.toast('Strofa ' + c.n + ' sotto le note. Non combacia bene con la musica: qualche sillaba pu\u00f2 essere fuori posto. Con Modifica le puoi correggere');
    else App.toast('Strofa ' + c.n + ' sotto le note');
  }
  // ---- correggere le sillabe di un'altra strofa. In Modifica, con un'altra strofa sotto le note, si toccano solo le sue
  // sillabe: si lavora sullo spartito che si vede (senza il numero davanti) e a ogni correzione le sillabe della strofa
  // vengono rilette e salvate da parte (cur.sillabeStrofe). Lo spartito salvato, con la prima strofa, non cambia.
  var HINT_NOTE = 'Tocca una nota per correggerla, legarla o metterci un accordo, una corona, una scritta, il testo; tocca un accordo per spostarlo, cambiarlo o toglierlo; tocca un simbolo, una scritta, una legatura o una sillaba per cambiarli o toglierli.';
  function hintMetti() {
    var sp = $('#spHint span'), sn = strofaNoteOra(); if (!sp) return;
    if (cur && cur.rigo) { sp.textContent = HINT_RIGO; return; }
    sp.textContent = sn == null ? HINT_NOTE : 'Strofa ' + numStrofa(cur.strofe[sn].testo) + ' sotto le note: tocca una sillaba per correggerla (resta salvata per questa strofa). Note e accordi si correggono con la prima strofa.';
    // i pulsanti 1 2 3...: la strofa da correggere si sceglie senza uscire da Modifica
    var hs = $('#spHintS'); if (!hs) return;
    var pos = view.edit ? strofePosabili() : [];
    if (!pos.length) { hs.innerHTML = ''; return; }
    hs.innerHTML = '<span class="hl">Strofa</span>' + [null].concat(pos).map(function (i) {
      var n = i == null ? 1 : numStrofa(cur.strofe[i].testo);
      return '<button class="hb' + (sn === i ? ' on' : '') + '" data-i="' + (i == null ? '' : i) + '" title="Metti la strofa ' + n + ' sotto le note, per correggerla e ascoltarla">' + n + '</button>';
    }).join('');
    $$('button', hs).forEach(function (b) {
      b.onclick = function () { var i = b.dataset.i === '' ? null : parseInt(b.dataset.i, 10); if (i !== strofaNoteOra()) strofaNoteMetti(i); };
    });
  }
  function inStrofa() { var sn = view && view.edit ? strofaNoteOra() : null; return sn != null && !!view.cs && view.cs.i === sn; }
  function strofaDoc() {
    var c = view.cs, doc = new DOMParser().parseFromString(c.mei, 'application/xml'), s = c.numId ? byId(doc, c.numId) : null;
    if (s && (s.textContent || '').indexOf(c.pre) === 0) { var t = s.textContent.slice(c.pre.length); while (s.firstChild) s.removeChild(s.firstChild); s.appendChild(doc.createTextNode(t)); }
    return doc;
  }
  function docSil() { return inStrofa() ? strofaDoc() : parseMei(); }
  function commitSil(doc) { if (inStrofa()) return strofaCommit(doc); commit(doc); return true; }
  function versoFirma(el, r) { var p = versoLeggi(versiDi(el, r)[0]); return p ? p.map(function (x) { return x.t + '/' + x.wp; }).join('|') : ''; }
  function strofaCommit(doc) {
    var c = view.cs, st = cur.strofe[c.i], N = cantabili(doc, 1), B = cantabili(strofaDoc(), 1), j, r, s = [];
    if (!st || N.length !== c.quante || B.length !== c.quante) { App.toast('Non riesco a salvare questa correzione'); return false; }
    // fuori dalle note della strofa non deve cambiare niente: il coro e le altre parti si correggono con la prima strofa
    for (j = 0; j < N.length; j++) for (r = 1; r <= 4; r++) {
      if (!campoDi(c.campi, j, r) && versoFirma(N[j].el, r) !== versoFirma(B[j].el, r)) { App.toast('Qui non c\u2019\u00e8 posto: le sillabe della strofa ' + c.n + ' stanno solo sulle note della strofa'); return false; }
    }
    c.campi.forEach(function (k) { for (var x = k.da; x <= k.a; x++) { var p = versoLeggi(versiDi(N[x].el, k.r)[0]); if (p) s.push([x, k.r, scriviParti(p)]); } });
    sillabeMetti(c.n, s.length ? { testo: st.testo, note: c.quante, s: s } : null, true);
    return true;
  }
  // mette (o toglie, con v = null) le sillabe corrette a mano della strofa numero n, le salva e ridisegna
  function sillabeMetti(n, v, storia) {
    var tutte = {}, a = $('#spArea'), top = a ? a.scrollTop : 0;
    Object.keys(cur.sillabeStrofe || {}).forEach(function (k) { tutte[k] = cur.sillabeStrofe[k]; });
    if (storia) { if (!view.storia) view.storia = []; view.storia.push({ sil: { n: n, prima: tutte[n] || null } }); if (view.storia.length > 40) view.storia.shift(); }
    if (v) tutte[n] = v; else delete tutte[n];
    cur.sillabeStrofe = Object.keys(tutte).length ? tutte : null;
    view.cs = null;
    saveCur({ sillabeStrofe: cur.sillabeStrofe });
    renderScoreArea();
    if (vista() !== 'note') renderStanzas();
    if (a) a.scrollTop = top;
  }
  function sillabeAutomatiche(n) {
    App.confirmBox('Rimettere le sillabe in automatico?', 'Le correzioni che hai fatto a mano alle sillabe della strofa ' + n + ' vengono tolte: sotto le note tornano le sillabe messe dall\u2019app. Il testo della strofa non cambia.', 'Rimetti in automatico', function () {
      sillabeMetti(n, null, true);
      App.toast('Strofa ' + n + ': sillabe rimesse in automatico');
    }, true);
  }
  // un tocco sullo spartito mentre si correggono le sillabe di un'altra strofa: conta solo la sillaba o la nota più vicina
  function strofaTap(ev) {
    var x = ev.clientX, y = ev.clientY, c = view.cs;
    function vicino(sel, raggio, testa) {
      var m = null;
      $$(sel).forEach(function (h) {
        var r = ((testa && h.querySelector('.notehead')) || h).getBoundingClientRect(); if (!r.width && !r.height) return;
        var d = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
        if (d < raggio && (!m || d < m.d)) m = { el: h, d: d };
      });
      return m;
    }
    var s = vicino('#spScore g.syl', 14, false), g = vicino('#spScore g.note', 28, true);
    if (s && (!g || s.d <= g.d + 4)) { sillabaMenu(s.el); return true; }
    if (g) { strofaNota(g.el.getAttribute('data-id') || g.el.id); return true; }
    if (vicino('#spScore g.harm, #spScore g.dir, #spScore g.tempo, #spScore g.rest, #spScore g.mRest, #spScore g.fermata', 16, false)) {
      App.toast('Con la strofa ' + c.n + ' sotto le note si correggono solo le sue sillabe. Per il resto rimetti sotto le note la prima strofa');
      return true;
    }
    return false;
  }
  var NON_DELLA_STROFA = ': \u00e8 del coro o di un\u2019altra parte, che si corregge con la prima strofa sotto le note';
  function strofaNota(nid) {
    var c = view.cs, N = cantabili(strofaDoc(), 1), j = N.idx[nid];
    if (j == null) { App.toast('Questa nota non prende una sillaba sua: \u00e8 di un\u2019altra voce o di un altro rigo'); return; }
    var righe = c.campi.filter(function (k) { return j >= k.da && j <= k.a; }).map(function (k) { return k.r; });
    if (!righe.length) { App.toast('Questa nota non \u00e8 della strofa ' + c.n + NON_DELLA_STROFA); return; }
    var voci = righe.map(function (r) {
      var v = versiDi(N[j].el, r)[0], p = versoLeggi(v), quale = righe.length > 1 ? ' (riga ' + r + ')' : '';
      if (p) return { piena: true, label: 'La sillaba \u201c' + p.map(function (q) { return q.t; }).join('\u203f') + '\u201d' + quale + '\u2026', fn: function () { sillabaMenuId(v.getElementsByTagNameNS('*', 'syl')[0].getAttribute('xml:id')); } };
      return { piena: false, label: 'Metti una sillaba su questa nota' + quale + '\u2026', fn: function () { sillabaDialog(r, N[j].id, []); } };
    });
    if (voci.length === 1 && voci[0].piena) voci[0].fn(); else App.menu(voci);
  }
  function strofaToccata(quale) {          // un tocco su una strofa scritta sotto (non in Modifica)
    var items = [];
    if (quale === 'prima') items.push({ label: 'Rimetti la prima strofa sotto le note', fn: function () { strofaNoteMetti(null); } });
    else if (strofePosabili().indexOf(quale) >= 0) items.push({ label: 'Metti la strofa ' + numStrofa(cur.strofe[quale].testo) + ' sotto le note', fn: function () { strofaNoteMetti(quale); } });
    items.push({ label: 'Correggi il testo delle strofe\u2026', fn: function () { strofeDialog(quale === 'prima' ? -1 : quale); } });
    App.menu(items);
  }
  // ---- correggere il testo delle strofe scritte sotto lo spartito
  function strofeCopia(l) { return (l || []).map(function (x) { return { testo: String(x.testo || '') }; }); }
  function strofeInTesto(l) { return (l || []).map(function (x) { return String(x.testo || '').replace(/\r/g, '').replace(/\n[ \t]*(?=\n)/g, '').trim(); }).filter(Boolean); }
  function strofeDaTesto(t) {
    return String(t || '').replace(/\r/g, '').split(/\n[ \t]*\n+/).map(function (x) { return x.split('\n').map(function (r) { return r.replace(/\s+$/, ''); }).join('\n').trim(); })
      .filter(Boolean).slice(0, 80).map(function (x) { return { testo: x.slice(0, 4000) }; });
  }
  // nuove: le strofe da tenere; orig: quelle di prima delle correzioni, oppure null se sono tornate com'erano
  var strofeNota = '';                     // che cosa è successo alle sillabe corrette a mano (si legge dopo strofeSalva)
  function strofeSalva(nuove, orig) {
    var sil = sillabeDopoTesto(nuove), dati = { strofe: nuove, strofeOrig: orig };
    strofeNota = sil.nota;
    cur.strofe = nuove;
    if (orig) cur.strofeOrig = orig; else delete cur.strofeOrig;
    if (sil.cambia) { cur.sillabeStrofe = sil.tutte; dati.sillabeStrofe = sil.tutte; }
    view.cs = null;
    return saveCur(dati).then(function (ok) {
      if (vista() === 'note') renderStanzas();
      renderScoreArea();
      return loadIndex(true).then(aggiornaVicini).catch(function () { }).then(function () { return ok; });      // le parole nuove le trova anche la ricerca
    });
  }
  function strofeDialog(quale) {
    var pezzi = strofeInTesto(cur.strofe), corrette = Array.isArray(cur.strofeOrig);
    var p = App.modal('<h3>Testo delle strofe</h3>' +
      '<p class="tsub">Sono le strofe scritte sotto lo spartito' + (cur.numero ? ' del n. ' + esc(cur.numero) : '') + '. Una <b>riga vuota</b> separa una strofa dall\u2019altra; il numero si scrive davanti (<b>2.</b>) e il coro comincia con <b>Coro:</b>.' +
      (corrette ? ' Le hai gi\u00e0 corrette: le strofe di prima restano da parte.' : '') + '</p>' +
      '<textarea id="stx" class="stx" spellcheck="false" autocapitalize="sentences"></textarea>' +
      '<div class="btns">' + (corrette ? '<button class="btn" data-a="orig" style="margin-right:auto">Rimetti com\u2019erano</button>' : '') +
      '<button class="btn" data-a="no">Annulla</button><button class="btn pri" data-a="ok">Salva</button></div>', { center: true, locked: true });
    p.classList.add('largo');
    var ta = p.querySelector('#stx');
    ta.value = pezzi.join('\n\n');
    // il cursore va sulla strofa toccata
    var i = -1;
    if (quale >= 0) { var k = 0; (cur.strofe || []).forEach(function (x, j) { if (!String(x.testo || '').trim()) return; if (j === quale) i = k; k++; }); }
    setTimeout(function () {
      var da = 0; for (var j = 0; j < i; j++) da += pezzi[j].length + 2;
      if (i >= 0) {
        try { ta.focus(); ta.setSelectionRange(da, da); } catch (e) { }
        var righe = ta.value.slice(0, da).split('\n').length - 1, alt = parseFloat(getComputedStyle(ta).lineHeight) || 22;
        ta.scrollTop = Math.max(0, righe * alt - 30);
      }
    }, 60);
    p.querySelector('[data-a=no]').onclick = function () { App.closeModal(); };
    p.querySelector('[data-a=ok]').onclick = function () {
      var nuove = strofeDaTesto(ta.value), prima = strofeCopia(cur.strofe);
      App.closeModal(true);
      if (JSON.stringify(nuove) === JSON.stringify(prima)) return;
      var orig = corrette ? strofeCopia(cur.strofeOrig) : prima;
      if (JSON.stringify(orig) === JSON.stringify(nuove)) orig = null;
      strofeSalva(nuove, orig).then(function (ok) { if (ok) App.toast('Strofe salvate' + strofeNota); });
    };
    var bo = p.querySelector('[data-a=orig]');
    if (bo) bo.onclick = function () {
      App.confirmBox('Rimettere le strofe com\u2019erano?', 'Le correzioni che hai fatto al testo delle strofe di questo canto vanno perse. La musica e il testo sotto le note non cambiano.', 'Rimetti com\u2019erano', function () {
        strofeSalva(strofeCopia(cur.strofeOrig), null).then(function (ok) { if (ok) App.toast('Strofe rimesse com\u2019erano' + strofeNota); });
      }, true);
    };
  }
  // ---- le tre viste dello spartito: con le note, solo testo e accordi (per chi suona), solo parole (per chi canta)
  function vista() { if (cur && cur.rigo) return 'note'; var v = settings().vista; return v === 'accordi' || v === 'parole' ? v : 'note'; }
  // i nomi delle note negli accordi: nel rigo di un canto di testo valgono quelli scelti per i canti
  function notazione() { return (cur && cur.rigo && cur.rigo.notazione) || settings().notation; }
  function vistaUi() {
    var el = $('#spv'), v = vista(); if (!el) return;
    el.classList.toggle('vtesto', v !== 'note'); el.classList.toggle('vt-accordi', v === 'accordi'); el.classList.toggle('vt-parole', v === 'parole');
    var sn = strofaNoteOra();
    var b = $('#spVista'); if (b) b.innerHTML = (v === 'note' ? 'Note' + (sn != null ? ' \u00b7 ' + numStrofa(cur.strofe[sn].testo) + '\u00aa' : '') : v === 'accordi' ? 'Accordi' : 'Parole') + '<span class="car"> \u25be</span>';
  }
  function vistaMetti(v) {
    var s = settings(); s.vista = v === 'note' ? '' : v; App.save();
    if (v !== 'note') { if (view.edit) setEdit(false); if (!suono.file) suonoChiudi(true); }
    view.sp = 0;
    vistaUi();
    if (v === 'note') renderStanzas();
    renderScoreArea();
    var a = $('#spArea'); if (a) a.scrollTop = 0;
  }
  function accVoceMenu() {
    return App.accFinestra && window.Chitarra && window.Suona && (target() || {}).mei ? [{ label: '\u266a  Suono degli accordi al tocco: ' + (App.accSuona() ? 'acceso' : 'spento') + '\u2026', fn: App.accFinestra }] : [];
  }
  function vistaMenu() {
    var v = vista(), sn = strofaNoteOra(), pos = strofePosabili();
    var items = (cantoLegato() ? [{ label: '\u266b  Testo del canto con i suoi accordi', fn: alCanto }] : []).concat([{ label: (v === 'note' && sn == null ? '\u2713 ' : '') + 'Spartito con le note' + (pos.length ? ' (sotto le note la prima strofa)' : ''), fn: function () { if (strofaNoteOra() != null) strofaNoteMetti(null); else vistaMetti('note'); } }]);
    pos.forEach(function (i) {
      items.push({ label: (v === 'note' && sn === i ? '\u2713 ' : '') + 'Spartito con la strofa ' + numStrofa(cur.strofe[i].testo) + ' sotto le note', fn: function () { strofaNoteMetti(i); } });
    });
    items.push({ label: (v === 'accordi' ? '\u2713 ' : '') + 'Solo testo e accordi (per chi suona)', fn: function () { vistaMetti('accordi'); } });
    items.push({ label: (v === 'parole' ? '\u2713 ' : '') + 'Solo parole (per chi canta)', fn: function () { vistaMetti('parole'); } });
    // i diagrammi per chitarra stanno con il testo e gli accordi: accenderli porta a quella vista
    if (window.Chitarra && App.chitAccesa && (target() || {}).mei) items.push({ label: (App.chitAccesa() ? '\u2713 ' : '') + 'Accordi per chitarra sotto il testo (diagrammi da toccare)', fn: function () {
      var si = !App.chitAccesa();
      App.chitCambia(si);
      if (si && vista() !== 'accordi') vistaMetti('accordi'); else renderStanzas();
      if (si && $('#spChit .chpad')) App.toast(App.accSuona() ? 'Tocca un accordo per sentirlo; tienilo premuto per le altre posizioni' : 'Tieni premuto un diagramma per le altre posizioni');
    } });
    items = items.concat(accVoceMenu());
    App.menu(items);
  }
  // gli accordi dello spartito sulle note cantate: sopra[j] = cadono proprio sulla nota j, poi[j] = cadono mentre dura
  function accordiSuNote(doc, N) {
    var sopra = {}, poi = {}, prima = [], n = 0;
    var mis = Array.prototype.slice.call(doc.getElementsByTagNameNS('*', 'measure'));
    var un = 4, unita = [], all = doc.getElementsByTagName('*'), i, e;
    for (i = 0; i < all.length; i++) {
      e = all[i];
      var u = e.localName === 'meterSig' ? e.getAttribute('unit') : ((e.localName === 'scoreDef' || e.localName === 'staffDef') ? e.getAttribute('meter.unit') : null);
      if (u && parseFloat(u) > 0) un = parseFloat(u);
      if (e.localName === 'measure') unita.push(un);
    }
    Array.prototype.forEach.call(doc.getElementsByTagNameNS('*', 'harm'), function (h) {
      var tx = (h.textContent || '').replace(/\s+/g, ' ').replace(/[\[\]{}]/g, '').trim(); if (!tx) return;
      var j = -1, esatto = false, sid = (h.getAttribute('startid') || '').slice(1);
      if (sid && N.idx[sid] != null) { j = N.idx[sid]; esatto = true; }
      else {
        var mi = mis.indexOf(su(h, 'measure')); if (mi < 0) return;
        var tm = (N.inizi[mi] || 0) + (parseFloat(h.getAttribute('tstamp') || '1') - 1) * 4 / (unita[mi] || 4);
        for (var x = 0; x < N.length; x++) { if (N[x].ta <= tm + 0.02) j = x; else break; }
        esatto = j >= 0 && Math.abs(N[j].ta - tm) < 0.02;
      }
      n++;
      if (j < 0) { prima.push(tx); return; }
      var d = esatto ? sopra : poi; (d[j] = d[j] || []).push(tx);
    });
    return { sopra: sopra, poi: poi, prima: prima, n: n };
  }
  // ---- lo spartito letto come testo
  function versoRiga(N, j, r) { return r === 1 ? N[j].verso : (versiDi(N[j].el, r)[0] || null); }
  // le parti di sillaba sulla nota j nella riga r (il numero di una "volta" finito tra le parole non conta)
  function sillabeDi(N, j, r) {
    var p = versoLeggi(versoRiga(N, j, r));
    return p && !p.every(function (x) { return /^[\d.\u00b0)( ]+$/.test(x.t) || /^\([A-Z0-9 .\u00b0]+\)$/.test(x.t); }) ? p : null;
  }
  // Le parti dello spartito (strofa, coro, finale...): finiscono dove c'è un confine (doppia stanghetta, ritornello,
  // scritta CORO o STROFA), spostato avanti di qualche nota se lì la parola non è finita. Il tipo viene dalla scritta.
  function partiCanto(N) {
    var parti = [], a = 0, tipo = 'strofa', eti = '', pend = null;
    function aperta(k) {
      for (var x = k; x >= a; x--) { var p = sillabeDi(N, x, 1); if (p) { var w = p[p.length - 1].wp; return w === 'i' || w === 'm'; } }
      return false;
    }
    while (a < N.length) {
      var sc = pend || N[a].scritta; pend = null;
      if (sc) {
        if (/^(CORO|RITORNELLO)/.test(sc)) { tipo = 'coro'; eti = 'Coro'; }
        else if (sc === 'STROFA') { tipo = 'strofa'; eti = ''; }
        else { tipo = 'altro'; eti = sc.charAt(0) + sc.slice(1).toLowerCase(); }
      }
      var b = a; while (b < N.length - 1 && !N[b].confine) b++;
      var k = b;
      while (k + 1 < N.length && k < b + 3 && aperta(k)) { k++; if (N[k].scritta && !pend) pend = N[k].scritta; if (N[k].confine) break; }
      parti.push({ da: a, a: k, tipo: tipo, eti: eti });
      a = k + 1;
    }
    return parti;
  }
  // le note di una parte per la riga r, dalla prima all'ultima sillaba (la riga 1 tiene anche le note in coda)
  function seqParte(N, p, r) {
    var primo = -1, ultimo = -1, j, out = [];
    for (j = p.da; j <= p.a; j++) if (sillabeDi(N, j, r)) { if (primo < 0) primo = j; ultimo = j; }
    if (primo < 0) return out;
    if (r === 1) ultimo = p.a;
    for (j = primo; j <= ultimo; j++) out.push(j);
    return out;
  }
  // Le file di note da leggere, in ordine: per ogni parte dello spartito la riga 1 del testo, poi le altre (la riga 2 di
  // una parte ripetuta). Una riga che comincia con la parola CORO è il coro cantato sulle stesse note della strofa.
  var RE_SIL_CORO = /^(?:coro|rit|ritornello)\s*[:.]?$/i;
  function fileCanto(N, parti) {
    var out = [];
    parti.forEach(function (p, pi) {
      for (var r = 1; r <= 4; r++) {
        var q = seqParte(N, p, r); if (!q.length) continue;
        var f = { parte: pi, r: r, note: q, tipo: p.tipo, eti: p.eti, via: -1 }, v = sillabeDi(N, q[0], r);
        if (v && v.length === 1 && RE_SIL_CORO.test(v[0].t)) { f.tipo = 'coro'; f.eti = 'Coro'; f.via = q[0]; }
        out.push(f);
      }
    });
    return out;
  }
  function silFila(N, f, j) { return j === f.via ? null : sillabeDi(N, j, f.r); }
  // La guida per posare un'altra strofa (tipo 'strofa') o un altro coro (tipo 'coro'): le note su cui si canta la prima,
  // nell'ordine in cui si cantano, ognuna con quello che la prima ha lì.
  function guidaDi(N, file, tipo) {
    var note = [], rif = [];
    file.forEach(function (f) {
      if (f.tipo !== tipo) return;
      f.note.forEach(function (j, x) {
        var v = silFila(N, f, j);
        note.push({ pausa: x === 0 ? note.length > 0 : N[j].pausa, slur: x > 0 && N[j].slur, dur: N[j].dur, confine: false, g: v ? 's' : 'm', ga: 0 });
        rif.push({ j: j, r: f.r, v: v });
      });
    });
    // dove di solito comincia un verso: dopo una pausa, un respiro o una corona; dopo un segno di punteggiatura della prima strofa
    var ult = -1;
    note.forEach(function (n, x) {
      if (x > 0 && (n.pausa || N[rif[x - 1].j].respiro)) n.ga = 1;
      if (!rif[x].v) return;
      if (ult >= 0) { var q = rif[ult].v, f = q[q.length - 1].t; if (/[.;:!?]$/.test(f)) n.ga = Math.max(n.ga, 0.8); else if (/,$/.test(f)) n.ga = Math.max(n.ga, 0.5); }
      ult = x;
    });
    return { note: note, rif: rif };
  }
  // Una strofa scritta sotto: i suoi versi (senza il numero davanti), i versi del coro se li riporta ("Coro:"), e il
  // resto com'è scritto dal coro in poi.
  function strofaParti(t) {
    var righe = String(t || '').split('\n').map(function (x) { return x.trim(); }).filter(Boolean), strofa = [], coro = [], resto = [], inCoro = false;
    righe.forEach(function (r, i) {
      var r0 = r;
      if (i === 0) r = r.replace(/^\d{1,2}\s*[.)\u00b0]?\s+(?!(?:coro|rit))/i, '');
      var m = /^(?:\d\s*\u00b0?\s*)?(?:coro|ritornello|rit\.?)\s*[:.]\s*(.*)$/i.exec(r) || /^(?:coro|ritornello)\s*$/i.exec(r);
      if (m) { inCoro = true; resto.push(r0); if (m[1] && m[1].trim()) coro.push(m[1].trim()); return; }
      if (inCoro) { coro.push(r); resto.push(r0); } else strofa.push(r);
    });
    return { strofa: strofa, coro: coro, resto: resto };
  }
  function posaSuGuida(G, righe) {
    if (!G || !G.note.length || !righe.length || !window.Sillabe) return null;
    var S = window.Sillabe.testo(righe); if (!S.length) return null;
    return window.Sillabe.posa(S, G.note, { guida: true });
  }
  // ---- dove vanno a capo i versi
  // parole che non chiudono un verso (articoli, preposizioni, congiunzioni) e parole che dopo una virgola lo aprono
  var RE_DEBOLE = /^(?:il|lo|la|i|gli|le|l|un|uno|una|di|a|ad|da|in|con|su|per|tra|fra|del|dello|della|dei|degli|delle|al|allo|alla|ai|agli|alle|dal|dallo|dalla|dai|dagli|dalle|nel|nello|nella|nei|negli|nelle|sul|sullo|sulla|sui|sugli|sulle|col|coi|pel|pei|de|e|ed|o|od|ma|che|ch\u00e9|se|n\u00e9|non)$/;
  var RE_LEGGERA = /^(?:mio|mia|miei|mie|tuo|tua|tuoi|tue|suo|sua|suoi|sue|nostro|nostra|nostri|nostre|vostro|vostra|vostri|vostre|io|tu|ei|egli|noi|voi|mi|ti|si|ci|vi|ne|oh|deh|ah|s\u00ec|pi\u00f9|qual|quel|quella|questo|questa|tal|ogni|or|ora|gi\u00e0|chi|come|quando|dove|perch\u00e9)$/;
  // parole che negli innari hanno la maiuscola anche in mezzo al verso: lì la maiuscola non dice che comincia un verso
  var SACRE = {};
  'ges\u00f9 te tuo signor signore dio suo cristo lui tua tu nome padre sua re salvator ti egli tuoi ei figlio regno santo parola eterno salvatore luce sole spirito suoi agnel redentor vangel chiesa cielo iddio evangel spirto s\u00e9 me casa verbo citt\u00e0 tue amore vita consolator maestro pastore figliuolo bene creator redentore via pane agnello amico sommo ciel sue mio verit\u00e0 sposa giusto stella fonte vangelo colui trono sion terra evangelo virt\u00f9 buon gerusalem calvario erede gregge alto paese rocca capo consolatore teco maest\u00e0 potenza bont\u00e0 pastor sposo golgota david buono dono altissimo paradiso sorgente tempio mos\u00e8 greggia grandezza divin figliuol vero fortezza mia mandato monte speranza gerusalemme creatore abramo quegli israele egitto patria sangue fedele acqua faro porto reggia om\u00e8ga vittoria onnipotente israel sovrano amato patto tron amor alfa el\u00ec ella giudice possente ricchezza guardiano salmo roccia principio vivente vento tesoro luna baluardo castello conduttor unzion pietra giacobbe forte celeste uomo eden santit\u00e0 guida gran altare astro ministro duomo coro potente architetto altar leone bellezza lu\u00ef impero bandiera vetta luminare vino fattore scienza legge eredit\u00e0 emmanuel pentecoste principe giordan profeta emmanuele capitan giglio valle tel getsemani omega mediatore condottiero aronne nuova vincitor lamm\u00e0 giordano primo portento fine daniele erode saffira scuola sapienza di\u00f6 salvezza giona padrone adamo mamma potere rettore giuda ade mie volto grandioso rege porta suggello altezza libro sublime primavera valore scudo \u00e0men'.split(' ').forEach(function (w) { SACRE[w] = 1; });
  // Le parole di una fila di note, con gli accordi tra parentesi quadre dove cadono (ChordPro). Ogni nota della fila ha
  // le parti di sillaba (sil), se lì comincia un verso della strofa di guida (capo: true o false; undefined = non si sa)
  // e se prima c'è uno stacco: 'forte' quando cambia la riga di testo, 'debole' quando cambia la parte dello spartito.
  function paroleDa(N, fila, acc, conInizio) {
    var W = [], w = null, aperta = false, pend = false, stacco = '';
    function accordi(l) { return (l || []).map(function (c) { return '[' + c + ']'; }).join(''); }
    fila.forEach(function (e) {
      var p = e.sil, so = acc.sopra[e.j], po = acc.poi[e.j];
      if (e.stacco && stacco !== 'forte') stacco = e.stacco;
      if (e.stacco === 'forte') aperta = false;
      if (e.capo) pend = true;
      if (!p) {
        // nota senza sillaba: gli accordi che cadono qui restano dopo l'ultima sillaba scritta
        if (w && (so || po)) w.t += (aperta ? '' : ' ') + accordi((so || []).concat(po || []));
        return;
      }
      p.forEach(function (x, q) {
        if (!w || !aperta) {
          w = { t: '', sill: 0, capo: pend && q === 0, meta: -1, guidata: e.capo !== undefined, pausa: q === 0 && !!N[e.j].pausa, stacco: stacco, legata: q > 0 };
          W.push(w); stacco = '';
          if (q === 0) pend = false;
        } else if (pend && q === 0) { w.meta = w.sill; pend = false; }
        if (q === 0 && so) w.t += accordi(so);
        w.t += x.t.replace(/[\[\]{}]/g, '');
        w.sill++;
        aperta = x.wp === 'i' || x.wp === 'm';
      });
      if (po) w.t += (aperta ? '' : ' ') + accordi(po);
    });
    if (conInizio && acc.prima.length && W.length) W[0].t = acc.prima.map(function (c) { return '[' + c + ']'; }).join(' ') + ' ' + W[0].t;
    return W;
  }
  function parolaNuda(w) { return w.t.replace(/\[[^\]]*\]/g, '').trim(); }
  function parolaBase(w) { return parolaNuda(w).toLowerCase().replace(/^[^a-z\u00e0-\u00ff]+/, '').replace(/[^a-z\u00e0-\u00ff]+$/, ''); }
  function parolaFine(w) { var m = /([,.;:!?\u2026])[\u00bb"\u201d')\u2019]*$/.exec(parolaNuda(w)); return m ? m[1] : ''; }
  function parolaMaiuscola(w) { return /^[\u00ab"\u201c(\u2018'\-]*[A-Z\u00c0-\u00dd]/.test(parolaNuda(w)); }
  function parolaSacra(w) { return !!SACRE[parolaBase(w)]; }
  // Davanti a quali parole si va a capo. Con la guida (i versi di un'altra strofa posata sulle stesse note) si va a capo
  // dove comincia il suo verso, spostandosi di una parola se lì accanto la prima strofa ha un segno di punteggiatura o
  // se in fondo al verso resterebbe un articolo o una preposizione. Senza guida: dopo un punto, dopo una virgola seguita
  // da una maiuscola o da una pausa, a una pausa se la riga è già lunga e, negli innari che cominciano ogni verso con
  // la maiuscola, davanti a una maiuscola che non sia una parola come Dio, Signor, Te.
  function capiDa(W, opz) {
    opz = opz || {};
    var n = W.length, br = [], k;
    function fine(k) { return parolaFine(W[k]); }
    function forza(k) { var f = fine(k); return !f ? 0 : f === ',' ? 2 : 2.5; }
    function debole(k) { return !fine(k) && RE_DEBOLE.test(parolaBase(W[k])); }
    function leggera(k) { var b = parolaBase(W[k]); return RE_DEBOLE.test(b) || RE_LEGGERA.test(b); }
    function lung(a, b) { var l = -1; for (var x = a; x <= b; x++) l += parolaNuda(W[x]).length + 1; return l; }
    // una parola che comincia sulla nota dove finisce quella prima (due sillabe unite) si stacca solo dopo una virgola o un punto
    function puo(k) { return k > 0 && k < n && (!W[k].legata || !!fine(k - 1)); }
    function metti(k) { if (!puo(k)) { if (puo(k + 1)) k++; else while (k > 0 && !puo(k)) k--; } if (k > 0) br[k] = true; }
    // 1. dove comincia un verso della guida
    for (k = 0; k < n; k++) {
      var w = W[k], h = -1;
      if (!w.guidata) continue;
      if (w.capo) h = k; else if (w.meta >= 0) h = w.meta * 2 < w.sill ? k : k + 1;
      if (h <= 0 || h >= n) continue;
      if (opz.esatti) { metti(h); continue; }
      var meglio = h, pm = forza(h - 1) - (debole(h - 1) ? 1.5 : 0), c, p;
      if (opz.maiuscole) {
        // ogni verso comincia con la maiuscola: si va a capo solo davanti a una maiuscola, lì o accanto
        meglio = -1; pm = -1e9;
        [h, h - 1, h + 1, h - 2].forEach(function (c, x) {
          if (!puo(c) || !parolaMaiuscola(W[c])) return;
          // Ges\u00f9, Te, Signor hanno la maiuscola anche in mezzo al verso: valgono dopo un segno, o proprio dove dice la guida
          if (parolaSacra(W[c]) && !forza(c - 1) && (x || debole(c - 1))) return;
          var p = forza(c - 1) - (debole(c - 1) ? 1.5 : 0) - [0, 1.2, 1.2, 1.7][x];
          if (p > pm) { pm = p; meglio = c; }
        });
        if (meglio > 0) br[meglio] = true;
        continue;
      }
      c = h - 1;
      if (puo(c) && (leggera(c) || forza(c - 1) > 2)) { p = forza(c - 1) - (debole(c - 1) ? 1.5 : 0) - 1.2; if (p > pm) { meglio = c; pm = p; } }
      c = h - 2;
      if (puo(c) && debole(h - 1) && debole(h - 2)) { p = forza(c - 1) - (debole(c - 1) ? 1.5 : 0) - 1.4; if (p > pm) { meglio = c; pm = p; } }
      c = h + 1;
      if (puo(c) && forza(h) > 0) { p = forza(h) - 1.2; if (p > pm) { meglio = c; pm = p; } }
      metti(meglio);
    }
    // 2. gli stacchi e, dove la guida non c'è, i segni della prima strofa
    var inizio = 0;
    for (k = 1; k < n; k++) {
      var v = W[k];
      if (br[k]) { inizio = k; continue; }
      var capo = false, f = fine(k - 1), l;
      if (v.legata && !f) continue;
      if (v.stacco && br[k - 1]) capo = false;                       // il verso \u00e8 gi\u00e0 cominciato una parola prima (la sillaba in levare)
      else if (v.stacco === 'forte') { if (debole(k - 1) && puo(k - 1) && !v.guidata) { br[k - 1] = true; inizio = k - 1; } else capo = true; }
      else if (v.stacco === 'debole' && f) capo = true;
      else if (!v.guidata) {
        l = lung(inizio, k - 1);
        if (f === '.' || f === ';' || f === ':') capo = true;
        else if ((f === '!' || f === '?' || f === '\u2026') && parolaMaiuscola(v) && k - inizio >= 2) capo = true;
        else if (f === ',' && ((parolaMaiuscola(v) && !parolaSacra(v)) || (v.pausa && l >= 12))) capo = true;
        else if (v.pausa && l >= 26) capo = true;
        else if (opz.maiuscole && parolaMaiuscola(v) && !parolaSacra(v) && k - inizio >= 2) capo = true;
      }
      if (capo) { br[k] = true; inizio = k; }
    }
    if (opz.esatti) return br;
    // 3. una riga troppo lunga, dove la guida non c'è: a capo alla virgola più vicina al mezzo
    function spezza(a, b, giri) {
      if (giri > 3 || lung(a, b) <= 44) return;
      var meglio = -1, dm = 1e9;
      for (var x = a + 1; x <= b; x++) {
        if (W[x].guidata || fine(x - 1) !== ',') continue;
        var l1 = lung(a, x - 1), l2 = lung(x, b);
        if (l1 < 12 || l2 < 12) continue;
        if (Math.abs(l1 - l2) < dm) { dm = Math.abs(l1 - l2); meglio = x; }
      }
      if (meglio < 0) return;
      br[meglio] = true;
      spezza(a, meglio - 1, giri + 1); spezza(meglio, b, giri + 1);
    }
    var da = 0;
    for (k = 1; k <= n; k++) if (k === n || br[k]) { spezza(da, k - 1, 0); da = k; }
    // 4. un verso di una parola sola va con quello prima, se quello non finisce con un punto
    for (k = 1; k < n; k++) {
      if (!br[k] || !(k + 1 === n || br[k + 1]) || W[k].stacco === 'forte') continue;
      if (!/[.;:!?\u2026]/.test(fine(k - 1))) br[k] = false;
    }
    return br;
  }
  // le parole di un testo, senza segni: per vedere se due testi sono lo stesso
  function soloParole(t) { return String(t || '').toLowerCase().replace(/\[[^\]]*\]/g, '').replace(/\u2019/g, "'").split(/[^a-z\u00e0-\u00ff']+/).filter(Boolean); }
  // Le parole W (lette dalle note) messe a confronto con le righe di un testo scritto: quanta parte combacia (suNote: delle
  // parole delle note; quanto: del più lungo dei due) e davanti a quali parole di W cominciano le righe del testo.
  function combacia(W, righe) {
    var a = [], da = [], b = [], capoB = [], i, j;
    W.forEach(function (w, k) { soloParole(w.t).forEach(function (x) { a.push(x); da.push(k); }); });
    righe.forEach(function (r) { soloParole(r).forEach(function (x, y) { b.push(x); capoB.push(y === 0); }); });
    var n = a.length, m = b.length, L = [];
    if (!n || !m) return { quanto: 0, suNote: 0, capi: [] };
    for (i = 0; i <= n; i++) L.push(new Uint16Array(m + 1));
    for (i = n - 1; i >= 0; i--) for (j = m - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    var capi = [], pend = false;
    i = 0; j = 0;
    while (i < n && j < m) {
      if (a[i] === b[j]) { if (capoB[j] || pend) capi.push(da[i]); pend = false; i++; j++; }
      else if (L[i + 1][j] >= L[i][j + 1]) i++;
      else { if (capoB[j]) pend = true; j++; }
    }
    return { quanto: L[0][0] / Math.max(n, m), suNote: L[0][0] / n, capi: capi };
  }
  function righeDi(W, opz) {
    var br = capiDa(W, opz), out = [], riga = '';
    W.forEach(function (w, k) { if (k && br[k]) { out.push(riga); riga = ''; } riga += (riga ? ' ' : '') + w.t; });
    if (riga) out.push(riga);
    return out;
  }
  // Il canto come testo (ChordPro), ricavato dallo spartito: le parole che stanno sotto le note, un blocco per ogni pezzo
  // dello spartito (strofa, coro...), con gli accordi sopra la sillaba su cui cadono; poi le strofe scritte sotto.
  // Le altre strofe vengono posate sulle note della prima: così si sa dove finiscono i versi della prima e, se la posa
  // è sicura, su quali parole cadono gli accordi anche nelle altre.
  function corpoTesto(mei, conAccordi) {
    var st = (cur && cur.strofe) || [], out = [], sotto = false, nAcc = 0, ord = strofeOrd();
    var haUno = st.some(function (x) { return numStrofa(x.testo) === 1; }), numerate = st.some(function (x) { return numStrofa(x.testo) > 0; });
    var N = null, parti = [], acc = { sopra: {}, poi: {}, prima: [], n: 0 }, Gs = null, Gc = null, pose = {}, mani = {}, capi = {}, fattoS = false, fattoC = false, salta = {}, blocchiT = [], prima = [];
    function pulito(t) { return String(t || '').replace(/\[/g, '(').replace(/\]/g, ')').replace(/^[ \t]*[{}]/gm, '').replace(/^\s*\n/, '').replace(/\n[ \t]*\n/g, '\n'); }
    // negli innari ogni verso comincia con la maiuscola: si vede dalle strofe scritte sotto
    var rs = 0, rm = 0;
    st.forEach(function (x) {
      String(x.testo || '').split('\n').forEach(function (r) {
        var m = /^[\u00ab"\u201c(\u2018']*([A-Za-z\u00c0-\u00ff])/.exec(r.trim().replace(/^\d{1,2}\s*[.)\u00b0]?\s*/, '').replace(/^(?:coro|ritornello|rit\.?)\s*[:.]\s*/i, ''));
        if (m) { rs++; if (m[1] !== m[1].toLowerCase()) rm++; }
      });
    });
    var maiuscole = rs >= 4 ? rm >= rs * 0.85 : null;
    if (mei && mei.indexOf('<verse') >= 0) {
      var doc = new DOMParser().parseFromString(mei, 'application/xml');
      N = cantabili(doc, 1);
      if (conAccordi) acc = accordiSuNote(doc, N);
      nAcc = acc.n;
      parti = partiCanto(N);
      var file = fileCanto(N, parti);
      Gs = guidaDi(N, file, 'strofa'); Gc = guidaDi(N, file, 'coro');
      var campi = campiStrofa(parti, file);
      var segna = function (G, R) { G.rif.forEach(function (rf, x) { var q = R.note[x]; capi[rf.j + ':' + rf.r] = !!(q && q.ls); }); };
      ord.forEach(function (i) {
        var sp = strofaParti(st[i].testo), n = numStrofa(st[i].testo), R;
        if (n && sp.strofa.length) {
          var mano = n > 1 ? sillabeValide(n, st[i].testo, N, campi) : null;
          if (mano) mani[i] = filaMano(mano, campi, sp.strofa);
          R = posaSuGuida(Gs, sp.strofa);
          if (R) { pose[i] = R; if (!fattoS && R.forzature <= sp.strofa.length * 0.5) { segna(Gs, R); fattoS = true; } }
        }
        var cr = sp.coro;
        if (!fattoC && cr.length >= 2 && !/(\.\.\.|\u2026)\s*$/.test(cr[cr.length - 1])) {
          R = posaSuGuida(Gc, cr);
          if (R && R.forzature <= cr.length * 0.5) { segna(Gc, R); fattoC = true; }
        }
      });
      // i blocchi: le file vicine dello stesso tipo si leggono di seguito
      var blocchi = [], prec = null; blocchiT = blocchi;
      file.forEach(function (f) {
        var g = blocchi[blocchi.length - 1];
        if (!g || g.tipo !== f.tipo || g.eti !== f.eti) { g = { tipo: f.tipo, eti: f.eti, fila: [], inizio: f.parte === 0 && f.r === 1 }; blocchi.push(g); }
        f.note.forEach(function (j, y) {
          g.fila.push({ j: j, sil: silFila(N, f, j), capo: capi[j + ':' + f.r], stacco: y === 0 && g.fila.length ? (prec && prec.parte === f.parte ? 'forte' : 'debole') : '' });
        });
        prec = f;
      });
      blocchi.forEach(function (g) { g.W = paroleDa(N, g.fila, acc, g.inizio); });
      // Il coro scritto per intero in una strofa sotto, o la prima strofa scritta anche sotto: i versi sono quelli.
      var scritti = { coro: [], strofa: [] };
      ord.forEach(function (i) {
        var n = numStrofa(st[i].testo), sp = strofaParti(st[i].testo);
        if (n === 1 && sp.strofa.length) scritti.strofa.push({ i: i, righe: sp.strofa });
        if (sp.coro.length) scritti.coro.push({ i: n ? -1 : i, righe: sp.coro });
      });
      blocchi.forEach(function (g) {
        var meglio = null;
        (scritti[g.tipo] || []).forEach(function (c) { var r = combacia(g.W, c.righe); if (r.suNote >= 0.85 && (!meglio || r.suNote > meglio.r.suNote)) meglio = { r: r, c: c }; });
        if (!meglio) return;
        g.W.forEach(function (w) { w.capo = false; w.meta = -1; w.guidata = true; });
        meglio.r.capi.forEach(function (k) { g.W[k].capo = true; });
        g.esatti = true;
        if (g.tipo === 'coro') fattoC = true; else fattoS = true;
        if (meglio.c.i >= 0 && meglio.r.quanto >= 0.85) salta[meglio.c.i] = true;        // sotto non si ripete
      });
      if (maiuscole === null) {
        // senza strofe sotto: tante maiuscole in mezzo alle frasi vogliono dire che ogni verso comincia con la maiuscola
        var np = 0, nm = 0;
        blocchi.forEach(function (g) { g.W.forEach(function (w, k) { np++; if (k && parolaMaiuscola(w) && !parolaSacra(w) && !/[.!?]/.test(parolaFine(g.W[k - 1]))) nm++; }); });
        maiuscole = nm >= Math.max(2, np / 9);
      }
      var primaStrofa = true;
      blocchi.forEach(function (g) {
        var righe = righeDi(g.W, { maiuscole: maiuscole, esatti: g.esatti });
        if (!righe.length) return;
        sotto = true;
        if (g.tipo === 'strofa') prima = prima.concat(righe);
        if (g.tipo === 'coro') out.push('{soc: ' + g.eti + '}\n' + righe.join('\n') + '\n{eoc}');
        else if (g.tipo === 'altro') out.push('{sov: ' + g.eti + '}\n' + righe.join('\n') + '\n{eov}');
        else {
          if (primaStrofa && numerate && (!haUno || st.some(function (x, i) { return salta[i] && numStrofa(x.testo) === 1; }))) righe[0] = '1. ' + righe[0];
          primaStrofa = false;
          out.push(righe.join('\n'));
        }
      });
    } else if (conAccordi && mei) nAcc = (mei.match(/<harm\b/g) || []).length;
    ord.forEach(function (i) {
      if (salta[i]) return;
      var t = pulito(st[i].testo), n = numStrofa(t), R = pose[i];
      var m = /^\s*((?:\d{1,2}\s*[\u00b0\u00aa]?\s*)?(?:coro|ritornello|rit\.?))\s*[:.]?\s*/i.exec(t);
      if (m && !n) { var e2 = m[1].replace(/\s+/g, ' '); out.push('{soc: ' + e2.charAt(0).toUpperCase() + e2.slice(1).toLowerCase() + '}\n' + t.slice(m[0].length) + '\n{eoc}'); return; }
      if (conAccordi && acc.n && n && mani[i]) {
        // le sillabe di questa strofa sono state corrette a mano: gli accordi cadono proprio l\u00ec
        var rmano = righeDi(paroleDa(N, mani[i], acc, false), { esatti: true });
        if (rmano.length) { rmano[0] = n + '. ' + rmano[0]; out.push(rmano.concat(strofaParti(t).resto).join('\n')); return; }
      }
      if (conAccordi && acc.n && R && n) {
        var sp = strofaParti(t);
        if (R.forzature <= sp.strofa.length * 0.25) {
          var fila = Gs.rif.map(function (rf, x) { var q = R.note[x]; return { j: rf.j, sil: q && q.tipo !== 'mel' ? partiDa(q.t, q.ws, q.we) : null, capo: !!(q && q.ls) }; });
          var rr = righeDi(paroleDa(N, fila, acc, false), { esatti: true });
          if (rr.length) { rr[0] = n + '. ' + rr[0]; out.push(rr.concat(sp.resto).join('\n')); return; }
        }
      }
      if (t.trim()) out.push(t);
    });
    return { corpo: out.join('\n\n'), sotto: sotto, accordi: nAcc, pose: pose, guidaS: fattoS, guidaC: fattoC, maiuscole: maiuscole, blocchi: blocchiT, prima: prima };
  }
  function renderStanzas() {
    var el = $('#spStr'); if (!el) return;
    var a = $('#spArea'); if (a) a.style.setProperty('--tx', settings().testo / 100);
    var v = vista();
    el.className = 'strofe' + (v !== 'note' ? ' testo' : '');
    if (v === 'note') { el.innerHTML = strofeHtml().join(''); chitVedi(); return; }
    // un inno che si canta sulla melodia di un altro non ha note sue: sotto quelle note ci sono le parole dell'altro
    var proprio = !!(cur && cur.mei), r = corpoTesto(proprio ? (view.meiTesto || cur.mei) : '', v === 'accordi'), nota = '';
    if (!r.corpo.trim()) nota = '<div class="empty">Questo spartito non ha parole scritte.</div>';
    else if (v === 'accordi' && !proprio && cur._melodia) nota = '<div class="tnota">Questo inno si canta sulla melodia del n. ' + esc(cur._melodia.numero) + ': gli accordi sono in quello spartito.</div>';
    else if (v === 'accordi' && !r.accordi) nota = '<div class="tnota">In questo spartito non ci sono accordi.</div>';
    else if (v === 'accordi' && !r.sotto) nota = '<div class="tnota">Gli accordi si vedono nello spartito: qui il testo non \u00e8 sotto le note, e non so su quali parole cadono.</div>';
    if (r.sotto && daControllare(cur) && (cur.problemi || []).some(function (x) { return /^Testo sotto le note/.test(x); })) nota += '<div class="tnota">In questo spartito il testo sotto le note \u00e8 ancora da controllare: qui le parole della prima strofa possono essere in disordine.</div>';
    el.innerHTML = nota + App.corpoHtml(r.corpo, v === 'accordi');
    chitVedi();
  }
  // Gli accordi per chitarra: la striscia dei diagrammi sta sotto lo spartito visto come "Solo testo e accordi" (la fa
  // app.js); nelle altre viste non c'e'. Gli accordi sono quelli dello spartito nella tonalita' scelta, anche quando il
  // testo non e' sotto le note e sulle parole non si vedono.
  function chitVedi() {
    var c = $('#spChit'), nomi = null;
    if (!c || !App.chitSpartito) return;
    if (vista() === 'accordi') {
      nomi = nomiAccordi();
    }
    App.chitSpartito(c, nomi);
  }
  function nomiAccordi() {
    var nomi = [];
    String(view.meiTesto || '').replace(/<harm\b[^>]*>([\s\S]*?)<\/harm>/g, function (all, x) {
      nomi.push(x.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&').trim());
      return all;
    });
    return nomi;
  }
  // Lo spartito pronto da disegnare: accordi nella notazione scelta (Do Re Mi o C D E); negli spartiti a più righi
  // con il testo sotto le note le stanghette restano su ogni rigo e lasciano libero lo spazio delle parole.
  function perDisegno(m, s) {
    m = m.replace(/(<harm\b[^>]*>)([\s\S]*?)(<\/harm>)/g, function (all, a, txt, c) {
      return a + esc(toDisplayChord(txt.replace(/<[^>]+>/g, '').trim(), (cur && cur.rigo && cur.rigo.notazione) || s.notation)) + c;
    });
    if (m.indexOf('<verse') >= 0) m = m.replace(/(<staffGrp\b[^>]*\bbar\.thru=")true"/g, '$1false"');
    // il numero delle terzine (e degli altri gruppi irregolari) si vede sempre, anche dove l'originale non lo stampa
    if (m.indexOf('num.visible="false"') >= 0) m = m.replace(/(<tuplet\b[^>]*?)\s+num\.visible="false"/g, '$1');
    if (m.indexOf('<verse') >= 0 && App.coroCorsivo && App.coroCorsivo()) { try { m = coroInCorsivo(m); } catch (e) { } }
    return m;
  }
  // Le sillabe del coro in corsivo. Vale solo per il disegno (schermo, stampa, PDF): lo spartito salvato non cambia.
  // Il coro è la parte che comincia dalla scritta CORO (vedi partiCanto), o la riga di testo che comincia con "Coro".
  function coroInCorsivo(m) {
    var doc = new DOMParser().parseFromString(m, 'application/xml'), N = cantabili(doc, 1), fatto = false;
    if (!N.length) return m;
    // Con un'altra strofa sotto le note, dove comincia il coro si legge dallo spartito con la prima: il confine tra
    // strofa e coro si sposta se lì la parola non è finita, e con le parole di un'altra strofa cadrebbe una nota prima.
    var parti = null, c = view && view.cs;
    if (strofaNoteOra() != null && c && c.src) {
      try {
        if (!c.parti0) { var N0 = cantabili(new DOMParser().parseFromString(c.src, 'application/xml'), 1); c.parti0 = { n: N0.length, p: partiCanto(N0) }; }
        if (c.parti0.n === N.length) parti = c.parti0.p;
      } catch (e) { parti = null; }
    }
    fileCanto(N, parti || partiCanto(N)).forEach(function (f) {
      if (f.tipo !== 'coro') return;
      f.note.forEach(function (j) {
        var v = j === f.via ? null : versoRiga(N, j, f.r); if (!v) return;
        Array.prototype.forEach.call(v.getElementsByTagNameNS('*', 'syl'), function (sy) {
          if (!(sy.textContent || '').trim() || sy.getElementsByTagNameNS('*', 'rend').length) return;
          var r = doc.createElementNS(sy.namespaceURI, 'rend'); r.setAttribute('fontstyle', 'italic');
          while (sy.firstChild) r.appendChild(sy.firstChild);
          sy.appendChild(r); fatto = true;
        });
      });
    });
    return fatto ? new XMLSerializer().serializeToString(doc) : m;
  }
  var lastW = 0;
  function renderScoreArea() {
    var t = target(); var el = $('#spScore');
    if (!el) return;
    var s = settings();
    if (vista() !== 'note') {
      // solo testo: le note non si disegnano; per gli accordi serve lo spartito nella tonalità scelta
      setBookUi(false);
      el.innerHTML = ''; el.classList.remove('editing');
      view.meiTesto = '';
      if (vista() === 'accordi' && t && t.mei) {
        try { tk.setOptions({ transpose: cur.tono || '' }); tk.loadData(t.mei); view.meiTesto = perDisegno(tk.getMEI(), s); } catch (e) { view.meiTesto = ''; }
        try { tk.setOptions({ transpose: '' }); } catch (e2) { }
      }
      renderStanzas(); updateKeyBtn(); updatePageButtons();
      return;
    }
    if (!t || !t.mei) { el.innerHTML = cur.strofe && cur.strofe.length ? '' : '<div class="empty">Questo inno non ha uno spartito.</div>'; updateKeyBtn(); return; }
    var area = $('#spArea');
    var book = bookMode();
    setBookUi(book);
    var w = book ? Math.floor((area.clientWidth - 40) / 2) : Math.max(320, area.clientWidth - 16);
    var h = area.clientHeight - 16;
    lastW = area.clientWidth; lastH = area.clientHeight;
    var zoomv = s.zoom;
    var opts = {
      scale: zoomv, pageWidth: Math.round(w * 100 / zoomv), pageHeight: book ? Math.round(h * 100 / zoomv) : 60000, adjustPageHeight: true,
      pageMarginLeft: 40, pageMarginRight: 40, pageMarginTop: 30, pageMarginBottom: 30,
      breaks: 'auto', header: 'none', footer: 'none', svgViewBox: false, svgHtml5: true,
      lyricSize: Math.max(2, Math.min(8, 4.2 * s.testo / 100)), harmDist: 1.5, spacingSystem: 10, justifyVertically: false, transpose: ''
    };
    var sh = cur.mei ? (cur.tono || '') : (cur.tono || '');
    var ok = true;
    try {
      tk.setOptions(Object.assign({}, opts, { transpose: sh }));
      tk.loadData(meiDaVedere(t));
      var m = perDisegno(tk.getMEI(), s);
      tk.setOptions(opts);
      tk.loadData(m);
      view.tm = false; view.docV = null;
      suonoRidisegno(m);
      var n = tk.getPageCount(), pages = [];
      for (var i = 1; i <= n; i++) pages.push(tk.renderToSVG(i));
      if (book) buildBook(el, pages, w, h); else el.innerHTML = pages.join('');
    } catch (e) { ok = false; el.innerHTML = '<div class="empty">Errore nel disegnare lo spartito: ' + esc(e.message) + '</div>'; }
    el.classList.toggle('editing', view.edit);
    updateKeyBtn();
    updatePageButtons();
    corrEvidenzia();
    suonoRiprendi();
  }
  // ---------------------------------------------------------------- ascolto dello spartito
  // Suona le note che si vedono (nella tonalità scelta) con uno degli strumenti di suona.js.
  // reg = si ascolta una registrazione a tempo: { fonte, k (il pezzo, cioe' la strofa), k0, seq, buf, giro, partenza };
  // file = nel pannello c'e' il lettore semplice (un file audio senza tempi): { chiave, titolo }; fonti = le
  // registrazioni di questo spartito, come le da' Reg.fonti (null finche' non sono state lette)
  var suono = { aperto: false, mei: '', seq: null, riprendi: null, tSalva: null, reg: null, file: null, fonti: null };
  var ICO_S = {
    suona: '<svg viewBox="0 0 24 24"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>',
    carico: '<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>',
    via: '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>',
    stop: '<svg viewBox="0 0 24 24"><path d="M6 6h12v12H6z"/></svg>'
  };
  function sOpz() {
    var s = settings();
    if (!s.strumento) s.strumento = 'pianoforte';
    if (!s.voci) s.voci = 'melodia';
    return s;
  }
  function suonoSeq() {
    if (!suono.seq) suono.seq = window.Suona.sequenza(tk, suono.mei);
    var r = suono.reg;
    if (!r) return suono.seq;
    // con una registrazione: le note dello spartito messe sui tempi (in secondi) del suo file
    if (!r.seq) r.seq = window.Reg.allinea(suono.seq, r.fonte.pezzi[r.k]);
    return r.seq;
  }
  function bpmOra() {
    if (cur && cur.bpm) return cur.bpm;
    // la velocità scritta nello spartito, se c'è; altrimenti una ragionevole per il tempo del canto
    if (/midi\.bpm="|<tempo\b[^>]*\bmm="/.test(suono.mei)) { try { return Math.round(suonoSeq().bpm) || 92; } catch (e) { } }
    return window.Suona.velocitaConsigliata(suono.mei);
  }
  function vociOra(seq) {
    var tutteMel = seq.note.every(function (r) { return r.mel; }), nessuna = !seq.note.some(function (r) { return r.mel; });
    return (tutteMel || nessuna) ? 'tutte' : sOpz().voci;
  }
  function suonoRidisegno(m) {
    // chiamata da renderScoreArea quando lo spartito viene ridisegnato (tono, grandezza, modifiche)
    var S = window.Suona;
    suono.riprendi = null;
    if (S && suono.aperto && S.attivo()) {
      var stt = S.stato();
      suono.riprendi = { q: S.posizione(), suona: stt === 'suona' || stt === 'carico' };
      S.chiudi();
    }
    suono.mei = m; suono.seq = null;
    if (suono.reg) suono.reg.seq = null;
  }
  function suonoRiprendi() {
    var r = suono.riprendi; suono.riprendi = null;
    if (!suono.aperto) return;
    suonoPannello();
    if (suono.file) return;
    if (r && r.suona) suonoAvvia(r.q);
    else if (r && r.q > 0) { if (suonoPrepara()) window.Suona.vaiA(r.q); suonoSegna(); }
  }
  function suonoPrepara() {
    // crea il lettore per lo spartito com'è adesso (se non c'è già)
    var S = window.Suona, seq, r = suono.reg;
    if (S.attivo()) return true;
    if (r && !r.buf) return false;          // il file della registrazione non e' ancora pronto
    try { seq = suonoSeq(); } catch (e) { App.toast('Non riesco a suonare questo spartito'); return false; }
    if (!seq.note.length) { App.toast(r ? 'Non riesco a mettere questa registrazione sulle note dello spartito' : 'In questo spartito non ci sono note da suonare'); return false; }
    var opz = { strumento: sOpz().strumento, bpm: r ? 60 : bpmOra(), voci: vociOra(seq), suNote: suonoLuci, suStato: suonoStato, suFine: suonoFine };
    // la voce registrata parte insieme alle note: i tempi della sequenza sono i secondi del suo file
    if (r) { opz.traccia = { buffer: r.buf, ritardo: regRitardo(r) }; opz.volVoce = regVol('regVoce'); opz.volStr = regVol('regStr'); }
    S.crea(seq, opz);
    return true;
  }
  // ---- "Tutte le strofe": il canto si ripete una volta per strofa, e a ogni giro sotto le note va la strofa giusta.
  // Vale per le strofe scritte sotto lo spartito (quelle che si possono mettere sotto le note). Si parte dalla strofa
  // che si vede; finita l'ultima (o fermando l'ascolto) torna quella di partenza. In Modifica si ascolta una strofa sola.
  function giriPossibili() { return !view.edit && vista() === 'note' && !!cur && !!cur.mei && strofePosabili().length > 0; }
  function giroNuovo() {
    var lista = [null].concat(strofePosabili()), da = lista.indexOf(strofaNoteOra());
    return { lista: lista, k: da < 0 ? 0 : da, partenza: strofaNoteOra() };
  }
  function giroScritta() {
    var e = $('#suGiro'), g = suono.giro; if (!e) return;
    if (!g) { e.textContent = ''; return; }
    var i = g.lista[g.k];
    e.textContent = 'Strofa ' + (i == null ? 1 : numStrofa(cur.strofe[i].testo)) + ' \u00b7 ' + (g.k + 1) + ' di ' + g.lista.length;
  }
  // cambia la strofa sotto le note senza messaggi; false se quella strofa non si riesce a posare
  function strofaZitta(i) {
    view.strofaNote = i; view.cs = null; view.sp = 0;
    vistaUi(); renderStanzas(); renderScoreArea();
    var a = $('#spArea'); if (a) a.scrollTop = 0;
    if (i == null || (view.cs && view.cs.i === i)) return true;
    view.strofaNote = null; view.cs = null;
    return false;
  }
  function suonoFine() {
    var r = suono.reg;
    if (r) {
      // una registrazione: con "Tutte le strofe" dopo un pezzo viene quello dopo; finito l'ultimo si torna a quello scelto
      if (sOpz().tutteLeStrofe && r.k + 1 < r.fonte.pezzi.length) regPezzo(r.k + 1, true);
      else if (r.k !== r.k0) regPezzo(r.k0, false);
      return;
    }
    var g = suono.giro; if (!g) return;
    for (var k = g.k + 1; k < g.lista.length; k++) {
      g.k = k;
      if (strofaZitta(g.lista[k])) { suonoAvvia(0); return; }
    }
    suonoGiroChiudi(true);
  }
  // torna = rimette sotto le note la strofa da cui si era partiti
  function suonoGiroChiudi(torna) {
    var g = suono.giro; suono.giro = null;
    if (g && torna && view.strofaNote !== g.partenza) strofaZitta(g.partenza);
    giroScritta();
  }
  function suonoAvvia(daQ) {
    if (window.Reg) window.Reg.semplice.pausa();          // un suono per volta
    if (suono.reg) return regAvvia(daQ);
    if (!suono.giro && sOpz().tutteLeStrofe && giriPossibili()) suono.giro = giroNuovo();
    giroScritta();
    if (!suonoPrepara()) return;
    window.Suona.parti(daQ).catch(function (e) { App.toast('Non riesco a suonare: ' + ((e && e.message) || 'errore')); });
  }
  function suonoTasto() {
    var S = window.Suona; if (!S) return;
    if (suono.aperto && suono.file && window.Reg) { window.Reg.semplice.alterna(); return; }
    var t = target(); if (!t || !t.mei) return App.toast('Questo inno non ha uno spartito da suonare');
    if (!suono.aperto) {
      suono.aperto = true;
      suonoPannello();
      // nella vista a due pagine l'altezza disponibile cambia: va ridisegnato prima di partire
      if (bookMode()) { renderScoreArea(); }
      suonoAvvia();
      return;
    }
    var stt = S.stato();
    if (stt === 'suona' || stt === 'carico') S.pausa(); else suonoAvvia();
  }
  function suonoChiudi(silenzioso) {
    var S = window.Suona;
    if (S) S.chiudi();
    var era = suono.aperto, g = suono.giro, rg = suono.reg;
    suono.giro = null; suono.reg = null;
    // il lettore semplice lo chiude chi preme la crocetta; cambiando pagina decide registrazioni.js (stesso canto: continua)
    if (suono.file) { suono.file = null; if (!silenzioso && window.Reg) window.Reg.semplice.chiudi(); }
    if (!g && rg && rg.partenza !== strofaNoteOra()) g = rg;      // una registrazione: come per tutte le strofe
    // l'ascolto di tutte le strofe chiuso a metà: sotto le note torna la strofa di partenza
    if (g && view.strofaNote !== g.partenza) { if (silenzioso) { view.strofaNote = g.partenza; view.cs = null; } else { suono.aperto = false; strofaZitta(g.partenza); } }
    suono.aperto = false; suono.riprendi = null;
    var p = $('#spSuono'); if (p) { p.classList.add('hidden'); p.innerHTML = ''; }
    suonoStato('fermo');
    $$('#spScore .suona').forEach(function (e) { e.classList.remove('suona'); });
    if (era && !silenzioso && bookMode()) renderScoreArea();
  }
  function suonoStato(stt) {
    var ico = ICO_S[stt] || ICO_S.via;
    var a = $('#spPlay'), b = $('#suPlay');
    if (a) { a.innerHTML = ico; a.dataset.st = stt; a.classList.toggle('on', suono.aperto); }
    if (b) b.innerHTML = ico;
    var c = $('#spAsc'); if (c) c.textContent = stt === 'suona' || stt === 'carico' ? '\u275a\u275a Pausa' : '\u25b6 Ascolta';
    if (stt === 'fermo') $$('#spScore .suona').forEach(function (e) { e.classList.remove('suona'); });
    suonoSegna();
  }
  // le note accese nel punto q dell'ascolto, e a quale passata di un ritornello appartengono
  function luciA(q) {
    var seq, acc = {}, volta = 1;
    try { seq = suonoSeq(); } catch (e) { return null; }
    for (var i = 0; i < seq.luci.length && seq.luci[i].q <= q + 0.02; i++) {
      var l = seq.luci[i];
      l.off.forEach(function (id) { delete acc[id]; });
      l.on.forEach(function (id) { acc[id] = 1; });
      if (l.on.length) volta = l.volta || 1;
    }
    return { on: Object.keys(acc), volta: volta };
  }
  // In pausa resta segnato il punto in cui ci si è fermati (la nota e la sua sillaba): è lì che si corregge.
  function suonoSegna() {
    $$('#spScore .qui').forEach(function (e) { e.classList.remove('qui'); });
    var S = window.Suona; if (!S || !suono.aperto || !S.attivo()) return;
    var stt = S.stato(), q = S.posizione();
    if (stt === 'suona' || stt === 'carico' || !(q > 0)) return;
    var a = luciA(q); if (!a) return;
    $$('#spScore g.verse.suona').forEach(function (e) { e.classList.remove('suona'); });
    a.on.forEach(function (id) {
      var r = suonoSeq().diNota[id]; if (!r || (vociOra(suonoSeq()) !== 'tutte' && !r.mel)) return;
      var e = notaSvg(id); if (!e) return;
      e.classList.add('qui');
      var v = versoSvg(e, a.volta); if (v) v.classList.add('qui');
    });
  }
  function suonoPannello() {
    var p = $('#spSuono'); if (!p || !window.Suona) return;
    var s = sOpz(), S = window.Suona, seq = null, rg = suono.reg;
    p.classList.remove('hidden');
    p.classList.toggle('sreg', !!rg); p.classList.toggle('sfile', !!suono.file);
    if (suono.file) { regPannelloFile(p); return; }
    try { seq = suonoSeq(); } catch (e) { }
    var piuVoci = !!seq && seq.note.some(function (r) { return r.mel; }) && !seq.note.every(function (r) { return r.mel; });
    var conGiri = rg ? rg.fonte.pezzi.length > 1 : giriPossibili();
    var titoloGiri = rg ? 'Una strofa: si ascolta la strofa scelta. Tutte le strofe: una dopo l\u2019altra, quelle che sono state registrate' :
      'Una strofa: il canto si suona una volta. Tutte le strofe: si ripete una volta per strofa, e sotto le note va ogni volta la strofa giusta';
    var info = view.edit ? 'Metti in pausa e tocca la sillaba da correggere' : rg ? regInfo(seq) : 'Tocca una nota per partire da l\u00ec';
    p.innerHTML = '<button class="sb pri" id="suPlay" title="Suona / pausa">' + ICO_S.via + '</button>' +
      '<button class="sb" id="suStop" title="Ferma e torna all\u2019inizio">' + ICO_S.stop + '</button>' +
      regFonteHtml() + (rg ? regComandiHtml(rg) : '') +
      '<select id="suStr" title="Strumento">' + S.STRUMENTI.map(function (x) { return '<option value="' + x[0] + '"' + (x[0] === s.strumento ? ' selected' : '') + '>' + esc(x[1]) + '</option>'; }).join('') + '</select>' +
      (rg ? '' : '<span class="sgrp" title="Velocit\u00e0: battiti al minuto"><button class="sb" id="suMeno">\u2212</button><span id="suBpm"></span><button class="sb" id="suPiu">+</button></span>') +
      (piuVoci ? '<span class="seg" id="suVoci"><button data-v="melodia">Solo melodia</button><button data-v="tutte">Tutte le voci</button></span>' : '') +
      (conGiri ? '<span class="seg" id="suGiri" title="' + titoloGiri + '"><button data-g="">Una strofa</button><button data-g="1">Tutte le strofe</button></span><b class="sgiro" id="suGiro"></b>' : '') +
      '<span class="sinfo' + (rg && /^Note messe a tempo|^Non riesco|Sotto le note restano/.test(info) ? ' savv' : '') + '">' + info + '</span>' +
      '<button class="sb" id="suX" title="Chiudi l\u2019ascolto">\u2715</button>';
    function mostraBpm() { var e = $('#suBpm'); if (e) e.textContent = '\u2669 = ' + bpmOra(); }
    function mostraVoci() { $$('#suVoci button', p).forEach(function (b) { b.classList.toggle('on', b.dataset.v === s.voci); }); }
    function mostraGiri() { $$('#suGiri button', p).forEach(function (b) { b.classList.toggle('on', !!b.dataset.g === !!s.tutteLeStrofe); }); giroScritta(); }
    mostraBpm(); mostraVoci(); mostraGiri();
    suonoStato(S.stato());
    $('#suPlay').onclick = function () { var stt = S.stato(); if (stt === 'suona' || stt === 'carico') S.pausa(); else suonoAvvia(); };
    $('#suStop').onclick = function () { if (suono.reg) suono.reg.giro++; S.ferma(); suonoGiroChiudi(true); if (suono.reg) suonoStato(S.stato()); };
    $$('#suGiri button', p).forEach(function (b) {
      b.onclick = function () {
        s.tutteLeStrofe = !!b.dataset.g; App.save();
        if (!suono.reg) {
          var stt = S.stato(), inCorso = S.attivo() && (stt === 'suona' || stt === 'carico' || stt === 'pausa');
          // cambiato mentre suona: da qui in poi vale la nuova scelta (la strofa che si sente resta quella)
          if (!s.tutteLeStrofe) suono.giro = null; else if (inCorso && !suono.giro && giriPossibili()) suono.giro = giroNuovo();
        }
        mostraGiri();
      };
    });
    $('#suX').onclick = function () { suonoChiudi(); };
    $('#suStr').onchange = function () {
      s.strumento = this.value; App.save();
      if (S.attivo()) { var r = S.cambia({ strumento: s.strumento }); if (r && r.catch) r.catch(function (e) { App.toast('Non riesco a caricare lo strumento: ' + ((e && e.message) || 'errore')); }); }
    };
    function velocita(d) {
      var v = Math.max(30, Math.min(240, bpmOra() + d));
      cur.bpm = v; mostraBpm();
      if (S.attivo()) S.cambia({ bpm: v });
      clearTimeout(suono.tSalva); suono.tSalva = setTimeout(function () { saveCur({ bpm: v }); }, 700);
    }
    if ($('#suMeno')) { $('#suMeno').onclick = function () { velocita(-4); }; $('#suPiu').onclick = function () { velocita(4); }; }
    $$('#suVoci button', p).forEach(function (b) {
      b.onclick = function () { s.voci = b.dataset.v; App.save(); mostraVoci(); if (S.attivo()) S.cambia({ voci: s.voci }); };
    });
    regFonteLega();
    if (rg) regComandiLega(rg);
  }
  // ---------------------------------------------------------------- registrazioni collegate allo spartito (registrazioni.js)
  /* Quando lo spartito ha delle registrazioni, nel pannello dell'ascolto si sceglie che cosa ascoltare: lo strumento da
   * solo, una registrazione "a tempo" (cantata sulla guida di Registra Canti, oppure un MP3 che porta scritti i tempi
   * delle note: la voce parte insieme allo strumento, note e sillabe si accendono, i due volumi sono separati), oppure un
   * file audio e basta (le prove del coro, un vocale ricevuto). Con una registrazione a tempo la velocita' e' quella a cui
   * e' stata cantata e lo strumento suona nel tono cantato, qualunque tono si veda sullo schermo; sotto le note va la
   * strofa che si sente. Le strofe di una registrazione si contano come in Registra Canti: la 1 e' quella sotto le note,
   * la 2 la prima scritta sotto lo spartito, e cosi' via. */
  function regChiavi() { var k = [{ tipo: 's', id: cur.id }], c = cantoLegato(); if (c) k.push({ tipo: 'c', id: c.id }); return k; }
  // a che cosa si collega un file audio scelto da questa pagina: al canto di testo, se lo spartito e' il suo
  function regCanto() {
    var c = cantoLegato();
    return c ? { tipo: 'c', id: c.id, libro: c.book || '', numero: String(c.number || ''), titolo: c.title || '' }
      : { tipo: 's', id: cur.id, libro: cur.libro || '', numero: String(cur.numero || ''), titolo: cur.titolo || '' };
  }
  function regConNote() { var t = cur && target(); return !!(t && t.mei); }
  // legge le registrazioni di questo spartito (all'apertura, e ogni volta che l'elenco cambia)
  function regCarica(poi) {
    var R = window.Reg; if (!R || !R.possibile() || !cur || cur.rigo) return;
    var id = cur.id;
    R.fonti(regChiavi()).then(function (f) {
      if (!cur || cur.id !== id) return;
      suono.fonti = f;
      // la registrazione che si stava ascoltando non c'e' piu' (tolta o scollegata)
      if (suono.reg && !f.aTempo.some(function (x) { return x.chiave === suono.reg.fonte.chiave; })) regEsci(true);
      if (suono.aperto) suonoPannello();
      if (typeof poi === 'function') poi(f);
    }).catch(function () { });
  }
  function regStrofaIndice(n) { return n >= 2 && cur.strofe && cur.strofe[n - 2] ? n - 2 : null; }
  function regStrofaNome(n) { var i = regStrofaIndice(n); return 'Strofa ' + (i == null ? n : (numStrofa(cur.strofe[i].testo) || n)); }
  // mette sotto le note la strofa che si sente nella registrazione (quando si puo')
  function regStrofaMetti(n) {
    if (view.edit || vista() !== 'note' || !cur.mei) return;
    var i = regStrofaIndice(n), ora = strofaNoteOra();
    if (n <= 1) { if (ora != null) strofaZitta(null); return; }
    if (i != null && i !== ora && strofePosabili().indexOf(i) >= 0) strofaZitta(i);
  }
  /* Di quanto la voce nel file arriva dopo i tempi scritti: il ritardo misurato quando e' stata registrata (per Registra
   * Canti in piu' due centesimi, quelli che il suo formato dice di aspettarsi), meno lo spostamento scelto a orecchio
   * nel pannello (regSposta, in millesimi: positivo = la voce piu' tardi). */
  function regRitardo(r) { var pz = r.fonte.pezzi[r.k]; return (pz.lat || 0) + (r.fonte.tipo === 'rc' ? 0.02 : 0) - (+sOpz().regSposta || 0) / 1000; }
  function regVol(k) { var v = sOpz()[k]; return typeof v === 'number' && v >= 0 && v <= 1.5 ? v : (k === 'regStr' ? 0.5 : 1); }
  function regInfo(seq) {
    if (!seq || !seq.note.length) return 'Non riesco a mettere questa registrazione sulle note dello spartito';
    var r = suono.reg, pz = r && r.fonte.pezzi[r.k];
    // la strofa cantata non si e' potuta mettere sotto le note (succede anche dal menu delle viste): lo si dice
    var altra = !!pz && !view.edit && vista() === 'note' && pz.strofa >= 2 && regStrofaIndice(pz.strofa) !== strofaNoteOra();
    // poche note ritrovate: di solito la registrazione e' di un altro canto (un file collegato al canto sbagliato)
    var poche = seq.trovate < seq.totale * 0.7;
    return (seq.trovate < seq.totale ? 'Note messe a tempo: ' + (poche ? 'solo ' : '') + seq.trovate + ' di ' + seq.totale + (poche ? ' (forse questa registrazione \u00e8 di un altro canto). ' : '. ') : '') + 'Voce e strumento insieme: tocca una nota per partire da l\u00ec' +
      (altra ? '. Sotto le note restano le parole di un\u2019altra strofa: quelle della strofa ' + pz.strofa + ' qui non si riescono a mettere' : '');
  }
  // carica il file audio del pezzo scelto; poi() quando e' pronto
  function regAudio(poi) {
    var r = suono.reg; if (!r) return;
    var mio = ++r.giro;
    suonoStato('carico');
    r.fonte.pezzi[r.k].audio().then(function (buf) {
      if (suono.reg !== r || r.giro !== mio) return;
      r.buf = buf;
      if (poi) poi(); else suonoStato(window.Suona.stato());
    }).catch(function (e) {
      if (suono.reg !== r || r.giro !== mio) return;
      suonoStato('fermo');
      App.toast('Non riesco ad aprire la registrazione: ' + ((e && e.message) || 'errore'));
    });
  }
  function regAvvia(daQ) {
    var r = suono.reg; if (!r) return;
    if (!r.buf) { regAudio(function () { regAvvia(daQ); }); return; }
    if (!suonoPrepara()) { suonoStato('fermo'); return; }
    window.Suona.parti(daQ).catch(function (e) { App.toast('Non riesco a suonare: ' + ((e && e.message) || 'errore')); });
  }
  // passa al pezzo k della registrazione (una strofa); suona = parte subito
  function regPezzo(k, suona) {
    var r = suono.reg, S = window.Suona; if (!r) return;
    S.chiudi();
    r.k = k; r.seq = null; r.buf = null; r.giro++;
    regStrofaMetti(r.fonte.pezzi[k].strofa);
    suonoPannello();
    if (suona) regAvvia(); else regAudio();
  }
  // esce dall'ascolto di una registrazione (zitto: senza rimettere la strofa di prima e senza ridisegnare il pannello)
  function regEsci(zitto) {
    var r = suono.reg, S = window.Suona;
    if (suono.file) { suono.file = null; if (window.Reg) window.Reg.semplice.chiudi(); }
    suono.reg = null;
    if (r) {
      if (S) S.chiudi();
      if (!zitto && !view.edit && r.partenza !== strofaNoteOra()) strofaZitta(r.partenza);
    }
    if (zitto || !suono.aperto) return;
    if (regConNote()) suonoPannello(); else suonoChiudi();
  }
  // sceglie che cosa ascoltare: '' lo strumento, 'p:<id>' un file audio e basta, altrimenti una registrazione a tempo
  function regScegli(v, suona) {
    var S = window.Suona, R = window.Reg, f = suono.fonti; if (!R || !S || !f) return;
    var stt = S.stato(), ls = R.semplice.attivo();
    var suonava = !!suona || (S.attivo() && (stt === 'suona' || stt === 'carico')) || !!(suono.file && ls && ls.suona);
    if (!v) { regEsci(); if (suonava && suono.aperto) suonoAvvia(); return; }
    if (v.slice(0, 2) === 'p:') {
      var e = f.file.filter(function (x) { return 'p:' + x.id === v; })[0]; if (!e) return;
      var era = suono.aperto;
      regEsci(true); suonoGiroChiudi(true); S.chiudi();
      suono.aperto = true; suono.file = { chiave: v, titolo: e.nome };
      suonoPannello();
      if (!era && bookMode()) renderScoreArea();
      R.semplice.apri(e).catch(function (er) { App.toast('Non riesco ad aprire la registrazione: ' + ((er && er.message) || 'errore')); });
      return;
    }
    var fonte = f.aTempo.filter(function (x) { return x.chiave === v; })[0]; if (!fonte) return;
    var id = cur.id;
    fonte.prepara().then(function () {
      if (!cur || cur.id !== id) return;
      if (!fonte.pezzi.length) { App.toast('Questa registrazione non ha i tempi delle note: apri una volta Registra Canti, li prepara lui'); if (suono.aperto) suonoPannello(); return; }
      var eraAperto = suono.aperto, partenza = suono.reg ? suono.reg.partenza : strofaNoteOra();
      regEsci(true); suonoGiroChiudi(false); S.chiudi();
      // si comincia dalla strofa che c'e' sotto le note, se e' stata registrata
      var ora = strofaNoteOra(), k = 0;
      fonte.pezzi.forEach(function (pz, i) { if (regStrofaIndice(pz.strofa) === ora && (ora != null || pz.strofa <= 1)) k = i; });
      suono.aperto = true;
      suono.reg = { fonte: fonte, k: k, k0: k, seq: null, buf: null, giro: 0, partenza: partenza };
      suonoPannello();
      if (!eraAperto && bookMode()) renderScoreArea();
      regPezzo(k, suonava);
    }).catch(function (er) { App.toast('Non riesco ad aprire la registrazione: ' + ((er && er.message) || 'errore')); if (suono.aperto) suonoPannello(); });
  }
  // la scelta di che cosa ascoltare: c'e' solo quando lo spartito ha delle registrazioni
  function regFonteHtml() {
    var f = suono.fonti, r = suono.reg, fl = suono.file;
    if (!window.Reg || view.edit || (!fl && !r && (!f || !f.quante))) return '';
    var ora = r ? r.fonte.chiave : fl ? fl.chiave : '', trovata = false;
    function op(v, t) { if (v === ora) trovata = true; return '<option value="' + esc(v) + '"' + (v === ora ? ' selected' : '') + '>' + esc(t) + '</option>'; }
    var h = (regConNote() ? op('', 'Solo strumento') : '') +
      (f ? f.aTempo.filter(function (x) { return x.tipo !== 'rc' || x.pezzi.length; }).map(function (x) { return op(x.chiave, 'Voce: ' + x.nome); }).join('') +
        f.file.map(function (e) { return op('p:' + e.id, 'File: ' + e.nome); }).join('') : '');
    if (!trovata && ora) h += op(ora, 'In ascolto: ' + (fl ? fl.titolo : r ? r.fonte.nome : ''));
    return '<select id="suFonte" title="Che cosa ascoltare: lo strumento da solo oppure una registrazione">' + h + '<option value="?">Registrazioni\u2026</option></select>';
  }
  function regFonteLega() {
    var sf = $('#suFonte'); if (!sf) return;
    var ora = sf.value;
    sf.onchange = function () { var v = this.value; if (v === '?') { this.value = ora; regFinestra(); return; } regScegli(v); };
  }
  // i comandi in piu' di una registrazione a tempo: la strofa, i due volumi, lo spostamento della voce
  function regComandiHtml(r) {
    var pz = r.fonte.pezzi;
    return (pz.length > 1 ? '<select id="suPezzo" title="Quale strofa della registrazione">' + pz.map(function (x, i) { return '<option value="' + i + '"' + (i === r.k ? ' selected' : '') + '>' + esc(regStrofaNome(x.strofa)) + '</option>'; }).join('') + '</select>'
      : '<b class="sgiro" id="suPezzo1">' + esc(regStrofaNome(pz[0].strofa)) + '</b>') +
      '<label class="svol" title="Volume della voce registrata">Voce<input type="range" id="suVV" min="0" max="150" step="5" value="' + Math.round(regVol('regVoce') * 100) + '"></label>' +
      '<label class="svol" title="Volume dello strumento">Strumento<input type="range" id="suVS" min="0" max="150" step="5" value="' + Math.round(regVol('regStr') * 100) + '"></label>' +
      '<span class="sgrp srit" title="Se la voce non va insieme alle note: con \u2212 arriva prima, con + arriva dopo (in millesimi di secondo)"><button class="sb" id="suRm">\u2212</button><span id="suRit"></span><button class="sb" id="suRp">+</button></span>';
  }
  function regComandiLega(r) {
    var s = sOpz(), S = window.Suona;
    function salvaPoi() { clearTimeout(suono.tSalvaReg); suono.tSalvaReg = setTimeout(function () { App.save(); }, 600); }
    function mostraRit() { var v = Math.round(+s.regSposta || 0); $('#suRit').textContent = 'voce ' + (v > 0 ? '+' : v < 0 ? '\u2212' : '') + Math.abs(v) + ' ms'; }
    mostraRit();
    var sp = $('#suPezzo');
    if (sp) sp.onchange = function () {
      var stt = S.stato(), k = parseInt(this.value, 10) || 0;
      r.k0 = k;
      regPezzo(k, S.attivo() && (stt === 'suona' || stt === 'carico'));
    };
    $('#suVV').oninput = function () { s.regVoce = this.value / 100; S.volumi({ voce: s.regVoce }); salvaPoi(); };
    $('#suVS').oninput = function () { s.regStr = this.value / 100; S.volumi({ strumento: s.regStr }); salvaPoi(); };
    function sposta(d) {
      s.regSposta = Math.max(-500, Math.min(500, Math.round(((+s.regSposta || 0) + d) / 10) * 10));
      mostraRit(); salvaPoi();
      if (suono.reg === r && r.buf && S.attivo()) { var x = S.cambia({ traccia: { buffer: r.buf, ritardo: regRitardo(r) } }); if (x && x.catch) x.catch(function () { }); }
    }
    $('#suRm').onclick = function () { sposta(-10); };
    $('#suRp').onclick = function () { sposta(10); };
  }
  // nel pannello c'e' il lettore semplice: un file audio che non porta i tempi delle note
  function regPannelloFile(p) {
    p.innerHTML = regFonteHtml() + '<span class="sls" id="suLs"></span><button class="sb" id="suX" title="Chiudi l\u2019ascolto">\u2715</button>';
    window.Reg.semplice.vista($('#suLs'));
    regFonteLega();
    $('#suX').onclick = function () { suonoChiudi(); };
    suonoStato(window.Suona.stato());
  }
  // la finestra "Registrazioni" di questo spartito
  function regFinestra() {
    var R = window.Reg; if (!R || !cur) return;
    var id = cur.id;
    function qui() { return !!cur && cur.id === id && !!$('#spv'); }
    R.finestra({ chiavi: regChiavi(), canto: regCanto(), titolo: (cur.numero ? cur.numero + '. ' : '') + (cur.titolo || ''), conSpartito: regConNote() && !view.edit,
      ascolta: function (fonte) {
        if (!qui()) return;
        // la registrazione gia' aperta dalla finestra prende il posto della sua gemella nell'elenco di questa pagina
        regCarica(function (f) {
          for (var i = 0; i < f.aTempo.length; i++) if (f.aTempo[i].chiave === fonte.chiave) f.aTempo[i] = fonte;
          regScegli(fonte.chiave, true);
        });
      },
      cambiato: function () { if (qui()) regCarica(); },
      chiusa: function () { if (qui()) regDopoFinestra(); } });
  }
  // un file audio e' in ascolto nel lettore semplice e la finestra non c'e' piu': i suoi comandi vanno nel pannello
  function regDopoFinestra() {
    var R = window.Reg; if (!R || !cur || !$('#spSuono')) return;
    var a = R.semplice.attivo();
    if (a && a.inMezzo) {
      if (suono.file && suono.file.chiave === a.chiave && suono.aperto) return;
      var era = suono.aperto;
      suono.file = null;
      regEsci(true); suonoGiroChiudi(true); if (window.Suona) window.Suona.chiudi();
      suono.aperto = true; suono.file = { chiave: a.chiave, titolo: a.titolo };
      suonoPannello();
      if (!era && bookMode()) renderScoreArea();
    } else if (suono.file) { suono.file = null; regEsci(); }
  }
  // per app.js: lo spartito che c'e' sullo schermo, per le registrazioni
  function regAperto() {
    if (!cur || cur.rigo || !$('#spv')) return null;
    return { canto: regCanto(), chiavi: regChiavi(), cambiato: function () { regCarica(); }, lettore: regDopoFinestra, finestra: regFinestra };
  }
  function regVoceMenu() {
    var R = window.Reg; if (!R || !R.possibile() || !cur || cur.rigo) return null;
    var n = suono.fonti ? suono.fonti.quante : 0;
    return { label: 'Registrazioni' + (n ? ' (' + n + ')' : '') + '\u2026', fn: regFinestra };
  }
  function notaSvg(id) { return document.querySelector('#spScore g.note[data-id="' + id + '"]') || document.querySelector('#spScore [data-id="' + id + '"]'); }
  // la sillaba di una nota nel disegno: sta dentro la nota, o dentro il suo accordo; con più righe di testo sotto le
  // stesse note (un ritornello) si prende quella della passata che si sta suonando
  function versoSvg(e, volta) {
    var c = (e.closest && e.closest('g.chord')) || e, vs = [];
    Array.prototype.forEach.call(c.children || [], function (k) { if (k.classList && k.classList.contains('verse')) vs.push(k); });
    if (!vs.length && c !== e) Array.prototype.forEach.call(e.children || [], function (k) { if (k.classList && k.classList.contains('verse')) vs.push(k); });
    return vs.length ? vs[Math.min(vs.length, Math.max(1, volta || 1)) - 1] : null;
  }
  function suonoLuci(on, off, q, volta) {
    off.forEach(function (id) { var e = notaSvg(id); if (e) e.classList.remove('suona'); });
    var prima = null, versi = [];
    on.forEach(function (id) {
      var e = notaSvg(id); if (!e) return;
      e.classList.add('suona'); if (!prima) prima = e;
      var v = versoSvg(e, volta); if (v && versi.indexOf(v) < 0) versi.push(v);
    });
    // la sillaba resta accesa finché non comincia la sillaba dopo (anche sulle note che la prolungano)
    if (versi.length) {
      $$('#spScore g.verse.suona').forEach(function (v) { v.classList.remove('suona'); });
      versi.forEach(function (v) { v.classList.add('suona'); });
    }
    if (prima) suonoSegui(prima);
  }
  // fa partire l'ascolto dalla nota id (in Modifica: "Ascolta da qui")
  function suonoDaNota(id) {
    if (!window.Suona) return;
    if (!suono.aperto) { suono.aperto = true; suonoPannello(); if (bookMode()) renderScoreArea(); }
    var seq, r0 = null;
    try { seq = suonoSeq(); r0 = seq.note.filter(function (r) { return r.id === id; })[0] || seq.diNota[id]; } catch (e) { }
    suonoAvvia(r0 ? r0.q : 0);
  }
  function suonoSegui(el) {
    // tiene in vista il rigo che sta suonando: gira le pagine del libro oppure fa scorrere la colonna
    var a = $('#spArea'); if (!a || !el.closest) return;
    var pg = el.closest('.bpage');
    if (pg) {
      var i = $$('#spScore .bpage').indexOf(pg);
      if (i >= 0 && i !== view.sp && i !== view.sp + 1) { view.sp = i - i % 2; showSpread(); }
      return;
    }
    var ar = a.getBoundingClientRect(), sys = el.closest('g.system') || el, sr = sys.getBoundingClientRect();
    if (!sr.height) return;
    if (sr.bottom > ar.bottom - 12 || sr.top < ar.top) a.scrollBy({ top: sr.top - ar.top - Math.min(60, ar.height * 0.12), behavior: 'smooth' });
  }
  // un tocco su un accordo sopra il rigo lo fa sentire (se e' acceso "Suono degli accordi al tocco"): solo quando il dito
  // e' proprio li', piu' vicino all'accordo che a una nota
  function accTocco(ev) {
    if (vista() !== 'note' || !App.accSuona || !App.accSuona()) return false;
    var h = accSotto(ev.clientX, ev.clientY);
    if (!h || !accSenti(h.textContent)) return false;
    App.accLampo(h);
    return true;
  }
  // l'accordo scritto sopra le note che sta sotto il dito, o li' accanto
  function accSotto(x, y) {
    var h = null, best = 14;
    function dista(e) {
      var r = e.getBoundingClientRect(); if (!r.width && !r.height) return 1e9;
      return Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
    }
    $$('#spScore g.harm').forEach(function (e) { var d = dista(e); if (d < best) { best = d; h = e; } });
    return !h || (best > 0 && $$('#spScore g.notehead').some(function (e) { return dista(e) < best; })) ? null : h;
  }
  // gli accordi dello spartito come si vedono, per la scheda che insegna a suonarli e per "Accordi di questo canto"
  function accLista() {
    if (!window.Accordi || !window.Chitarra || !cur) return null;
    var nomi = vista() === 'note' ? $$('#spScore g.harm').map(function (e) { return e.textContent.trim(); }) : nomiAccordi(), voci = [], visti = {};
    nomi.forEach(function (t) { window.Chitarra.nomi(t).forEach(function (n) { if (!visti[n]) { visti[n] = 1; voci.push({ nome: n, scritto: n, semitoni: 0 }); } }); });
    return { voci: voci, piu: 'aum', capo: 0, titolo: (cur.numero ? cur.numero + '. ' : '') + (cur.titolo || '') };
  }
  function accSenti(testo) {
    var nn = window.Chitarra ? window.Chitarra.nomi(String(testo || '').trim()) : [];
    return !!nn.length && !!App.accSuonaNome && App.accSuonaNome(nn[0]) !== false;
  }
  function suonoTocco(ev) {
    // con il pannello dell'ascolto aperto, toccare una nota fa partire da lì
    if (!suono.aperto || view.edit || !window.Suona || suono.file) return false;
    var g = null, best = 1e9, x = ev.clientX, y = ev.clientY;
    $$('#spScore g.note').forEach(function (n) {
      var hd = n.querySelector('.notehead') || n;
      var r = hd.getBoundingClientRect(); if (!r.width && !r.height) return;
      var d = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
      if (d < 26 && d < best) { best = d; g = n; }
    });
    if (!g) return false;
    var id = g.getAttribute('data-id') || g.id, seq;
    try { seq = suonoSeq(); } catch (e) { return false; }
    var r0 = seq.note.filter(function (r) { return r.id === id; })[0] || seq.diNota[id];
    if (!r0) return false;
    suonoAvvia(r0.q);
    return true;
  }
  // ---------------------------------------------------------------- due pagine affiancate (libro aperto)
  var lastH = 0;
  function bookMode() {
    if (cur && cur.rigo) return false;
    var a = $('#spArea');
    return !!(vista() === 'note' && settings().libro && a && a.clientWidth >= 900 && a.clientHeight >= 350);
  }
  function setBookUi(on) {
    var v = $('#spv'); if (!v) return;
    v.classList.toggle('bookv', on);
    ['bkPrev', 'bkNext', 'bkInfo'].forEach(function (k) { var e = $('#' + k); if (e) e.classList.toggle('hidden', !on); });
    var b = $('#spBook'); if (b) b.classList.toggle('on', !!settings().libro);
    var a = $('#spArea'); if (a) a.style.setProperty('--tx', settings().testo / 100);
  }
  function buildBook(el, svgs, w, h) {
    el.innerHTML = '';
    var pages = [];
    function newPage(cls) {
      var d = document.createElement('div'); d.className = 'bpage' + (cls ? ' ' + cls : '');
      d.style.width = w + 'px'; d.style.height = h + 'px';
      el.appendChild(d); pages.push(d); return d;
    }
    svgs.forEach(function (svg) { newPage().innerHTML = svg; });
    // dopo la musica: nota sulla melodia e strofe, impaginate nello spazio che resta
    var blocks = [], nota = '';
    var mel = cur._melodia;
    if (mel) nota = '<div class="spnote">Si canta sulla melodia dell\u2019inno ' + esc(mel.numero) + ' (' + esc(mel.titolo) + ').</div>';
    blocks = strofeHtml();
    var pg = pages.length ? pages[pages.length - 1] : newPage('txt');
    function trabocca() { return pg.scrollHeight > pg.clientHeight + 1; }
    function nodo(b) { var tmp = document.createElement('div'); tmp.innerHTML = b; return tmp.firstChild; }
    if (nota) {
      var nn = nodo(nota); pg.appendChild(nn);
      if (trabocca() && pg.childNodes.length > 1) { pg.removeChild(nn); pg = newPage('txt'); pg.appendChild(nn); }
    }
    // Le strofe: su due colonne se la pagina è abbastanza larga per il testo che si è scelto, altrimenti una sotto l'altra.
    // Si riempie la prima colonna, poi la seconda, poi si va alla pagina dopo; nell'ultima pagina le due colonne si pareggiano.
    var fpx = 18 * settings().testo / 100, ncol = (!settings().unaColonna && (w - 56 - 28) / 2 >= 12.5 * fpx) ? 2 : 1;
    var grp = null, ci = 0, fresca = false;
    function apriGruppo() {
      grp = document.createElement('div'); grp.className = 'scol2';
      for (var q = 0; q < ncol; q++) { var c = document.createElement('div'); c.className = 'scol'; grp.appendChild(c); }
      pg.appendChild(grp); ci = 0;
    }
    function paginaNuova() {
      if (grp && !grp.querySelector('.strofa')) grp.parentNode.removeChild(grp);
      pg = newPage('txt'); apriGruppo(); fresca = true;
    }
    blocks.forEach(function (b) {
      var node = nodo(b);
      if (!grp) apriGruppo();
      var col = grp.children[ci];
      col.appendChild(node);
      if (!trabocca()) { fresca = false; return; }
      if (fresca && ci === 0 && col.childNodes.length === 1) { fresca = false; return; }   // da sola è più alta della pagina: resta lì
      col.removeChild(node);
      if (ci + 1 < ncol && col.childNodes.length) {
        ci++; col = grp.children[ci]; col.appendChild(node);
        if (!trabocca()) return;
        col.removeChild(node);
      }
      paginaNuova(); grp.children[0].appendChild(node);
      if (!trabocca()) fresca = false;
    });
    if (grp && !grp.querySelector('.strofa')) { grp.parentNode.removeChild(grp); grp = null; }
    if (grp && ncol === 2) {
      var c1 = grp.children[0], c2 = grp.children[1];
      while (c1.childNodes.length > 1) {
        var prima = Math.max(c1.offsetHeight, c2.offsetHeight), ult = c1.lastChild;
        c2.insertBefore(ult, c2.firstChild);
        if (Math.max(c1.offsetHeight, c2.offsetHeight) >= prima || trabocca()) { c2.removeChild(ult); c1.appendChild(ult); break; }
      }
    }
    // una pagina di sole strofe rimasta vuota non si tiene
    pages = pages.filter(function (p2) { if (p2.classList.contains('txt') && !p2.querySelector('.strofa, .spnote')) { p2.parentNode.removeChild(p2); return false; } return true; });
    view.pages = pages.length;
    view.sp = Math.max(0, Math.min(view.sp, pages.length - 1));
    view.sp -= view.sp % 2;
    showSpread();
  }
  function showSpread() {
    var ps = $$('#spScore .bpage');
    ps.forEach(function (p, i) { p.style.display = (i === view.sp || i === view.sp + 1) ? '' : 'none'; });
    var n = ps.length;
    var inf = $('#bkInfo');
    if (inf) inf.textContent = n <= 1 ? '' : (view.sp + 1) + (view.sp + 1 < n ? '\u2013' + (view.sp + 2) : '') + ' di ' + n;
    var pv = $('#bkPrev'), nx = $('#bkNext');
    if (pv) pv.disabled = view.sp <= 0;
    if (nx) nx.disabled = view.sp + 2 >= n;
  }
  function textSize(d) {
    var s = settings();
    s.testo = Math.max(60, Math.min(190, s.testo + d));
    App.save();
    App.toast('Testo ' + s.testo + '%');
    renderScoreArea();
  }
  function updateKeyBtn() {
    var b = $('#spKey'); if (!b) return;
    var t = target();
    if (!t || !t.mei) { b.classList.add('hidden'); return; }
    var tmp = { mei: t.mei, tono: cur.tono };
    var lab = displayKey(tmp, settings().notation);
    var sh = shiftOf(tmp);
    b.innerHTML = '<span class="kl">Tono</span> ' + esc(lab) + (sh ? ' <span class="kd">(' + (sh > 0 ? '+' : '') + sh + ')</span>' : '');
  }
  // "Da controllare": che cosa era stato segnalato, e il segno "controllato" che toglie il triangolo (si pu\u00f2 rimettere)
  function controlloDialog() {
    var da = daControllare(cur);
    var p = App.modal('<h3>' + (da ? '\u26a0 Da controllare' : '\u2713 Controllato') + '</h3>' +
      '<p style="font-size:14px;color:var(--muted);margin:-4px 0 6px">' + (da ? 'Quando l\u2019app ha letto questo spartito qualcosa non tornava:' : 'Lo hai segnato come controllato. Quando l\u2019app lo ha letto c\u2019era questo:') + '</p>' +
      '<ul class="ctrl">' + cur.problemi.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' +
      '<p style="font-size:14px;color:var(--muted)">' + (da ? 'Guardalo e, se serve, correggilo con \u201cModifica\u201d. Quando \u00e8 a posto segnalo come controllato: il triangolo sparisce dall\u2019elenco. Da qui si pu\u00f2 sempre rimettere.' : 'Il triangolo non si vede pi\u00f9 nell\u2019elenco. Se vuoi puoi rimetterlo.') + '</p>' +
      '<div class="btns"><button class="btn" data-a="no">Chiudi</button><button class="btn pri" data-a="ok">' + (da ? 'Segna come controllato' : 'Rimetti il triangolo') + '</button></div>', { center: true });
    p.querySelector('[data-a=no]').onclick = function () { App.closeModal(); };
    p.querySelector('[data-a=ok]').onclick = function () {
      App.closeModal(true);
      var prima = cur.controllato, v = da ? firmaProblemi(cur.problemi) : null;
      if (v) cur.controllato = v; else delete cur.controllato;
      saveCur({ controllato: v }).then(function (ok) {
        if (!ok) { if (prima) cur.controllato = prima; else delete cur.controllato; return; }
        App.toast(da ? 'Segnato come controllato: il triangolo non si vede pi\u00f9' : 'Il triangolo \u00e8 tornato');
        if (vista() !== 'note') renderScoreArea();      // nella vista di solo testo l'avviso segue il segno
      });
    };
  }
  function saveCur(extra) {
    if (cur && cur.rigo) return Promise.resolve(true);      // il rigo di un canto: lo salva il canto, come testo
    var data = { id: cur.id, tono: cur.tono || '' };
    if (extra) Object.keys(extra).forEach(function (k) { data[k] = extra[k]; });
    return post('spartito', data).then(function () {
      if (index) index.forEach(function (x) { if (x.id === cur.id) { x.tono = cur.tono; if (extra && 'rivisto' in extra) { if (extra.rivisto) x.rivisto = true; else delete x.rivisto; } if (extra && extra.modificato) x.modificato = true; if (extra && 'strofe' in extra) x.strofeCorrette = Array.isArray(extra.strofeOrig); if (extra && 'sillabeStrofe' in extra) x.sillabeCorrette = !!extra.sillabeStrofe; if (extra && 'controllato' in extra) x.controllato = extra.controllato || null; } });
      return true;
    }).catch(function (e) { App.toast('Non salvato: ' + e.message); return false; });
  }
  function setKey(maj) {
    var t = target();
    var o = originalKey({ mei: t.mei });
    cur.tono = (maj && maj !== o.maj) ? maj : '';
    saveCur();
    renderScoreArea();
  }
  function stepKey(d) {
    var t = target();
    var o = originalKey({ mei: t.mei });
    var curMaj = cur.tono || o.maj;
    var i = (IDX[curMaj] + d + 12) % 12;
    setKey(MAJ[i]);
  }
  function keyDialog() {
    var t = target();
    var o = originalKey({ mei: t.mei });
    var s = settings();
    var curMaj = cur.tono || o.maj;
    var html = '<h3>Tonalit\u00e0</h3><p style="font-size:14px;color:var(--muted)">Note, armatura e accordi cambiano insieme. Originale: <b>' + esc(displayKey({ mei: t.mei, tono: '' }, s.notation)) + '</b></p><div class="keygrid">';
    for (var k = -5; k <= 6; k++) {
      var i = (o.idx + k + 12) % 12;
      var maj = MAJ[i];
      var lab = o.minor ? keyName(MIN[(i + 9) % 12], s.notation, true) : keyName(maj, s.notation, false);
      html += '<button class="kbtn' + (maj === curMaj ? ' on' : '') + (k === 0 ? ' orig' : '') + '" data-k="' + maj + '"><b>' + esc(lab) + '</b><span>' + (k === 0 ? 'originale' : (k > 0 ? '+' : '') + k) + '</span></button>';
    }
    html += '</div><div class="btns"><button class="btn" data-a="no">Chiudi</button></div>';
    var p = App.modal(html, { center: true });
    $$('.kbtn', p).forEach(function (b) { b.onclick = function () { App.closeModal(true); setKey(b.dataset.k); }; });
    p.querySelector('[data-a=no]').onclick = function () { App.closeModal(); };
  }
  function zoom(d) {
    var s = settings();
    var area = $('#spArea');
    var rel = area.scrollTop / Math.max(1, area.scrollHeight);
    s.zoom = Math.max(20, Math.min(90, s.zoom + d));
    App.save();
    renderScoreArea();
    area.scrollTop = rel * area.scrollHeight;
  }
  // le grandezze in una finestra sola: note, testo cantato, titolo (sul telefono il menu era diventato troppo lungo)
  function grandezzeDialog() {
    function riga(nome, id, k) {
      return '<div class="row"><div class="lab">' + nome + '</div><button class="round" data-g="' + k + '-">A\u2212</button>' +
        '<div id="' + id + '" style="min-width:58px;text-align:center;font-weight:700"></div><button class="round" data-g="' + k + '+">A+</button></div>';
    }
    var note = vista() === 'note';
    var p = App.modal('<h3>Grandezze</h3>' + (note ? riga('Note', 'gzN', 'n') : '') + riga(note ? 'Testo cantato' : 'Testo', 'gzT', 't') +
      riga('Titolo in alto<br><span style="font-size:12px;color:var(--muted)">vale per tutti i canti e gli spartiti</span>', 'gzH', 'h') +
      (App.coroCorsivo ? '<div class="row"><div class="lab">Coro in corsivo<br><span style="font-size:12px;color:var(--muted)">sotto le note e tra le strofe</span></div><button class="switch" id="gzC"></button></div>' : '') +
      '<div class="btns"><button class="btn pri" data-a="ok">Fatto</button></div>', { onclose: rifaiSeAltezza });
    function mostra() {
      if ($('#gzN')) $('#gzN').textContent = settings().zoom;
      $('#gzT').textContent = settings().testo + '%'; $('#gzH').textContent = App.titoloOra() + '%';
      if ($('#gzC')) $('#gzC').classList.toggle('on', App.coroCorsivo());
    }
    mostra();
    if ($('#gzC')) $('#gzC').onclick = function () {
      App.coroCorsivoMetti(!App.coroCorsivo()); mostra();
      var a = $('#spArea'), top = a ? a.scrollTop : 0;
      renderStanzas(); renderScoreArea();
      if (a) a.scrollTop = top;
    };
    $$('[data-g]', p).forEach(function (b) {
      b.onclick = function () {
        var k = b.dataset.g, d = k.charAt(1) === '+' ? 1 : -1;
        if (k.charAt(0) === 'n') zoom(4 * d); else if (k.charAt(0) === 't') textSize(10 * d); else App.titoloPasso(d);
        mostra();
      };
    });
    p.querySelector('[data-a=ok]').onclick = function () { App.closeModal(true); rifaiSeAltezza(); };
  }
  function scoreMenu() {
    var items = [];
    var t = target(), sc = cantoLegato(), voceReg = regVoceMenu();
    if (sc) items.push({ label: '\u266b  Torna al testo con gli accordi', fn: alCanto });
    if (t && t.mei) {
      if (cur.tono) items.push({ label: 'Torna alla tonalit\u00e0 originale', fn: function () { setKey(''); } });
      items.push({ label: 'Nomi delle note: ' + (settings().notation === 'en' ? 'C D E \u2192 Do Re Mi' : 'Do Re Mi \u2192 C D E'), fn: function () { var s = settings(); s.notation = s.notation === 'en' ? 'it' : 'en'; App.save(); renderScoreArea(); } });
      if (window.Suona) items.push({ label: suono.aperto ? 'Chiudi l\u2019ascolto' : '\u25b6  Ascolta (strumento e velocit\u00e0 a scelta)', fn: function () { if (suono.aperto) suonoChiudi(); else suonoTasto(); } });
      items = items.concat(accVoceMenu());
      if (vista() !== 'parole' && (accLista() || { voci: [] }).voci.length) items.push({ label: '\u266a  Accordi di questo canto (come si suonano)\u2026', fn: function () { App.accElenco(accLista()); } });
      if (voceReg) items.push(voceReg);
      items.push({ label: 'Schermo intero (tocca in basso/in alto per scorrere)', fn: toggleFull });
      items.push({ label: 'Grandezze: note, testo cantato, titolo in alto\u2026', fn: grandezzeDialog });
      if (window.innerWidth >= 900) items.push({ label: settings().libro ? 'Vista: una colonna che scorre' : 'Vista: due pagine affiancate', fn: function () { var s = settings(); s.libro = !s.libro; App.save(); view.sp = 0; renderScoreArea(); } });
      if (bookMode() && cur.strofe && cur.strofe.length > 1) items.push({ label: settings().unaColonna ? 'Strofe nelle pagine: mettile su due colonne' : 'Strofe nelle pagine: mettile su una colonna sola', fn: function () { var s = settings(); s.unaColonna = !s.unaColonna; App.save(); renderScoreArea(); } });
    }
    if (voceReg && !(t && t.mei)) items.push(voceReg);
    if (t && t.mei) items.push({ label: 'Vista: con le note, solo testo e accordi, solo parole\u2026', fn: vistaMenu });
    items.push({ label: 'Esporta o stampa (file dell\u2019app, MusicXML, PDF)\u2026', fn: esportaDialog });
    if (cur.mei && window.Sillabe) items.push({ label: 'Testo sotto le note (lo divide in sillabe)\u2026', fn: function () { if (strofaNoteOra() != null) strofaNoteMetti(null); if (!view.edit) setEdit(true); testoDialog(null); } });
    if (sc && cur.mei && window.Sillabe && cur.mei.indexOf('<verse') < 0) items.push({ label: 'Metti la prima strofa del canto sotto le note\u2026', fn: primaSottoLeNote });
    if (strofaNoteOra() != null && view.cs && view.cs.mano) items.push({ label: 'Strofa ' + view.cs.n + ': rimetti le sillabe in automatico', fn: function () { sillabeAutomatiche(view.cs.n); } });
    items.push({ label: (cur.strofe && cur.strofe.length ? 'Correggi il testo delle strofe' : 'Scrivi le strofe sotto lo spartito') + '\u2026', fn: function () { strofeDialog(-1); } });
    if (cur.mei && view.storia && view.storia.length) items.push({ label: 'Annulla l\u2019ultima modifica', fn: annullaUltima });
    if (cur.mei && cur.modificato) items.push({ label: 'Annulla tutte le modifiche (torna all\u2019originale)', danger: true, fn: resetEdits });
    if (cur.problemi && cur.problemi.length) items.push({ label: daControllare(cur) ? '\u26a0 Da controllare: vedi perch\u00e9, segna come controllato\u2026' : '\u2713 Controllato (aveva il triangolo \u26a0)\u2026', fn: controlloDialog });
    // uno spartito aggiunto apposta per un canto di testo non sta negli elenchi: il colore e' quello del suo canto
    if (App.pickColoreCanto && !(cur.diCanto && sc)) items.push({ label: 'Colore dello spartito\u2026', fn: coloreSpScegli });
    if (!LOCAL && cur.libro && cur.libro !== SINGOLI) items.push({ label: cur.rivisto ? 'Togli il segno \u201crivisto\u201d' : '\u2713  Segna come rivisto', fn: rivistoSp });
    items.push({ label: 'Elimina questo spartito', danger: true, fn: function () {
      var nota = !LOCAL ? '' : (miei()[cur.id] ? '<br><br>\u00c8 uno spartito che hai importato: per riaverlo va importato di nuovo.' : '<br><br>Sparisce dall\u2019elenco e dalla ricerca. Se cambi idea lo ritrovi nel menu \u22ee dell\u2019elenco degli spartiti, alla voce \u201cSpartiti eliminati\u201d.');
      var id = cur.id, delCanto = conIlCanto(), rvK = 's:' + cur.libro, diRev = !!(cur.rev && cur.rev.n >= 1);
      if (delCanto) nota += '<br><br>Il canto di testo resta com\u2019\u00e8: perde solo lo spartito.';
      App.confirmBox('Eliminare lo spartito?', esc((cur.numero ? cur.numero + '. ' : '') + cur.titolo) + nota, 'Elimina', function () {
        post('elimina_spartiti', [id]).then(function () {
          // uno spartito della revisione tolto dal libro: il libro e' cambiato dopo la revisione
          if (diRev && App.revDi && App.revDi(rvK) && App.revDi(rvK).n) { App.revMetti(rvK, { toltiDopo: (App.revDi(rvK).toltiDopo || 0) + 1 }); App.save(); }
          index = null; if (LOCAL || delCanto) App.toast('Spartito eliminato');
          backTo = 'spartiti';
          App.go(delCanto ? 'song/' + encodeURIComponent(delCanto.id) : 'spartiti', true);
        });
      }, true);
    } });
    App.menu(items);
  }
  function resetEdits() {
    App.confirmBox('Annullare le modifiche?', 'Note, accordi, corone, abbellimenti e scritte tornano come nell\u2019originale importato.', 'Annulla modifiche', function () {
      view.storia = []; corrChiudi();
      cur.mei = null; cur.modificato = false;
      cur.mei = canonicalMei(cur);
      saveCur({ mei: null, modificato: false });
      renderScoreArea();
    }, true);
  }
  function toggleFull() {
    var v = $('#spv');
    var on = !v.classList.contains('immersive');
    v.classList.toggle('immersive', on);
    try {
      if (window.Android && window.Android.setFullscreen) window.Android.setFullscreen(on);
      else if (on) document.documentElement.requestFullscreen(); else if (document.fullscreenElement) document.exitFullscreen();
    } catch (e) { }
    setTimeout(function () { var a = $('#spArea'); if (Math.abs(a.clientWidth - lastW) > 30 || (bookMode() && Math.abs(a.clientHeight - lastH) > 30)) renderScoreArea(); updatePageButtons(); }, 300);
  }
  function updatePageButtons() {
    var v = $('#spv'); if (!v) return;
    var on = v.classList.contains('immersive');
    var bk = !!$('#spScore .bpage');
    $('#pgUp').classList.toggle('hidden', !on || bk); $('#pgDn').classList.toggle('hidden', !on || bk);
  }
  function page(d) {
    if (bookMode() && $('#spScore .bpage')) {
      var n = $$('#spScore .bpage').length;
      var ns = view.sp + 2 * d;
      if (ns < 0 || ns >= n) return;
      view.sp = ns; showSpread(); return;
    }
    var a = $('#spArea');
    a.scrollBy({ top: d * a.clientHeight * 0.85, behavior: 'smooth' });
  }

  // ---------------------------------------------------------------- modifica accordi
  function setEdit(on) {
    view.edit = on;
    if (on && strofaNoteOra() != null) { corr.id = null; corr.porta = null; }
    hintMetti();
    $('#spHint').classList.toggle('hidden', !on);
    var b = $('#spEdit'); if (b) b.classList.toggle('on', on);
    $('#spScore').classList.toggle('editing', on);
    var v = $('#spv'); if (v) v.classList.toggle('inmod', on);
    if (on) { suonoGiroChiudi(false); regEsci(true); }          // in Modifica si ascolta una strofa per volta: resta quella che c'è
    if (suono.aperto) suonoPannello();
    if (!on) corrChiudi(); else rifaiSeAltezza();
  }
  function parseMei() { return new DOMParser().parseFromString(cur.mei, 'application/xml'); }
  function byId(doc, id) {
    var all = doc.getElementsByTagName('*');
    for (var i = 0; i < all.length; i++) if (all[i].getAttribute('xml:id') === id) return all[i];
    return null;
  }
  function commit(doc) {
    if (!view.storia) view.storia = [];
    view.storia.push({ mei: cur.mei, scelta: corr.prima || corr.id }); corr.prima = null;
    if (view.storia.length > 40) view.storia.shift();
    cur.mei = new XMLSerializer().serializeToString(doc);
    if (cur.rigo) { try { cur.mei = window.Rigo.mei(window.Rigo.daMei(doc)); } catch (e) { } }
    cur.modificato = true;
    saveCur({ mei: cur.mei, modificato: true });
    var a = $('#spArea'), top = a.scrollTop;
    renderScoreArea();
    a.scrollTop = top;
    if (cur.rigo) rigoInfo();
  }
  function chordDialog(title, value, onOk, onDelete) {
    var roots = notazione() === 'en' ? ['C', 'D', 'E', 'F', 'G', 'A', 'B'] : ['Do', 'Re', 'Mi', 'Fa', 'Sol', 'La', 'Si'];
    var quals = ['', 'm', '7', 'm7', 'maj7', '6', 'sus4', 'dim', '9', 'm9', '13', 'add9'];
    var p = App.modal('<h3>' + esc(title) + '</h3><input id="cdv" value="' + esc(value || '') + '" autocomplete="off" style="font-size:22px;text-align:center">' +
      '<div class="cpad">' + (window.Suona && window.Chitarra ? '<button class="ck" data-asc="1" title="Senti l\u2019accordo" aria-label="Senti l\u2019accordo">\u266a</button>' : '') + roots.map(function (r) { return '<button class="ck" data-r="' + r + '">' + r + '</button>'; }).join('') + '</div>' +
      '<div class="cpad"><button class="ck" data-a="\u266f">\u266f</button><button class="ck" data-a="\u266d">\u266d</button>' + quals.slice(1).map(function (q) { return '<button class="ck" data-q="' + q + '">' + q + '</button>'; }).join('') + '<button class="ck" data-q="/">/ basso</button></div>' +
      '<div class="btns">' + (onDelete ? '<button class="btn danger" data-a="del">Togli accordo</button>' : '') + '<button class="btn" data-a="no">Annulla</button><button class="btn pri" data-a="ok">OK</button></div>', { center: true });
    var inp = $('#cdv', p);
    if ($('[data-asc]', p)) $('[data-asc]', p).onclick = function () { if (!accSenti(inp.value)) App.toast(inp.value.trim() ? 'Accordo non riconosciuto: ' + inp.value.trim() : 'Scrivi prima l\u2019accordo'); };
    setTimeout(function () { inp.focus(); inp.select(); }, 50);
    $$('[data-r]', p).forEach(function (b) { b.onclick = function () { var v = inp.value; if (/\/$/.test(v)) inp.value = v + b.dataset.r; else inp.value = b.dataset.r; }; });
    $$('[data-a="\u266f"],[data-a="\u266d"]', p).forEach(function (b) { b.onclick = function () { inp.value = inp.value.replace(/^((?:Do|Re|Mi|Fa|Sol|La|Si|[A-G]))[\u266f\u266d]?/, '$1' + b.dataset.a); }; });
    $$('[data-q]', p).forEach(function (b) {
      b.onclick = function () {
        var q = b.dataset.q;
        if (q === '/') { inp.value = inp.value.replace(/\/.*$/, '') + '/'; return; }
        inp.value = inp.value.replace(/^((?:Do|Re|Mi|Fa|Sol|La|Si|[A-G])[\u266f\u266d]?).*$/, '$1' + q);
      };
    });
    function ok() {
      var v = inp.value.trim();
      if (!v) { if (onDelete) { App.closeModal(true); onDelete(); } return; }
      var canon = toCanonicalChord(v, shiftOf({ mei: cur.mei, tono: cur.tono }));
      if (canon === null) { App.toast('Accordo non riconosciuto: ' + v); return; }
      App.closeModal(true); onOk(canon);
    }
    p.querySelector('[data-a=ok]').onclick = ok;
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') ok(); });
    p.querySelector('[data-a=no]').onclick = function () { App.closeModal(); };
    if (onDelete) p.querySelector('[data-a=del]').onclick = function () { App.closeModal(true); onDelete(); };
  }
  function onScoreTap(ev) {
    if (!view.edit || !cur.mei) return false;
    if (inStrofa()) return strofaTap(ev);
    // col dito è difficile centrare un segno: tra note, pause, accordi, simboli e scritte prende quello più vicino al tocco
    var x = ev.clientX, y = ev.clientY, scelti = [];
    function cerca(sel, raggio, tipo, testa) {
      $$(sel).forEach(function (h) {
        var r = ((testa && h.querySelector('.notehead')) || h).getBoundingClientRect(); if (!r.width && !r.height) return;
        var d = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
        if (d < raggio) scelti.push({ el: h, d: d, tipo: tipo });
      });
    }
    cerca('#spScore g.note', 28, 0, true);                    // a pari distanza vince la nota
    cerca('#spScore g.rest, #spScore g.mRest', 18, 1);       // le pause si scelgono solo per correggerle
    cerca('#spScore g.harm', 18, 2);
    cerca(SYM_SEL, 14, 3);                                    // corone, abbellimenti e articolazioni già presenti: si possono togliere o spostare
    cerca('#spScore g.dir, #spScore g.tempo', 10, 4);         // scritte (CORO, STROFA, Fine, Allegretto...): si cambiano o si tolgono
    cerca('#spScore g.syl', 8, 6);                            // sillabe del testo sotto le note
    // legature: conta la distanza dalla curva vera (non dal suo riquadro, che copre le note) e vince solo
    // se il tocco è proprio sulla curva: vicino a una nota si sceglie la nota
    if (!corr.porta) $$('#spScore g.slur, #spScore g.tie').forEach(function (h) {
      var d = distCurva(h, x, y);
      if (d < 13) scelti.push({ el: h, d: d + 10, tipo: 5 });
    });
    scelti.sort(function (p1, p2) { return p1.d - p2.d || p1.tipo - p2.tipo; });
    var s0 = scelti[0], g = s0 ? s0.el : null;
    if (!g) return false;
    if (corr.porta && s0.tipo !== 0) { corr.porta = null; corrBarra(); App.toast('Portamento annullato'); }
    if (s0.tipo === 5) { curvaMenu(g); return true; }
    if (s0.tipo === 6) { sillabaMenu(g); return true; }
    if (s0.tipo === 3) { symbolMenu(g); return true; }
    if (s0.tipo === 4) { scrittaMenu(g); return true; }
    if (s0.tipo === 1) { var rid = g.getAttribute('data-id') || g.id; if (accScelto()) accVai(rid); else corrScegli(rid); return true; }
    if (g.classList.contains('harm')) {
      var hid = g.getAttribute('data-id') || g.id;
      if (corr.id === hid) accCambia(hid); else corrScegli(hid);      // il primo tocco lo sceglie, il secondo lo cambia
      return true;
    }
    var noteG = g.classList.contains('note') ? g : g.querySelector('g.note');
    if (!noteG) return false;
    var nid = noteG.getAttribute('data-id') || noteG.id;
    if (corr.porta) { portaFino(nid); return true; }
    if (accScelto()) { accVai(nid); return true; }        // con un accordo scelto, il tocco su una nota lo porta lì
    // con la correzione già aperta toccare un'altra nota la sceglie subito
    if (corr.id) corrScegli(nid); else noteMenu(nid);
    return true;
  }
  function distCurva(g, x, y) {
    var best = 1e9;
    $$('path', g).forEach(function (pth) {
      if (!pth.getTotalLength) return;
      var m = pth.getScreenCTM(), len = 0;
      try { len = pth.getTotalLength(); } catch (e) { }
      if (!m || !len) return;
      for (var i = 0; i <= 48; i++) {
        var pt = pth.getPointAtLength(len * i / 48);
        var d = Math.hypot(pt.x * m.a + pt.y * m.c + m.e - x, pt.x * m.b + pt.y * m.d + m.f - y);
        if (d < best) best = d;
      }
    });
    return best;
  }
  // ---------------------------------------------------------------- corone, abbellimenti, articolazioni
  var SYMS = [
    { k: 'fermata', ctl: 'fermata', label: 'corona (punto coronato)' },
    { k: 'trill', ctl: 'trill', label: 'trillo (tr)' },
    { k: 'mordent', ctl: 'mordent', label: 'mordente' },
    { k: 'turn', ctl: 'turn', label: 'gruppetto' },
    { k: 'acc', artic: 'acc', label: 'accento  >' },
    { k: 'marc', artic: 'marc', label: 'marcato  ^' },
    { k: 'stacc', artic: 'stacc', label: 'staccato  \u00b7' },
    { k: 'ten', artic: 'ten', label: 'tenuto  \u2013' }
  ];
  var SYM_SEL = '#spScore g.fermata, #spScore g.trill, #spScore g.mordent, #spScore g.turn, #spScore g.artic';
  function noteCtx(doc, nid) {
    var n = byId(doc, nid); if (!n) return null;
    var tgt = n.parentNode && n.parentNode.localName === 'chord' ? n.parentNode : n;
    var meas = n; while (meas && meas.localName !== 'measure') meas = meas.parentNode;
    var staffEl = n; while (staffEl && staffEl.localName !== 'staff') staffEl = staffEl.parentNode;
    if (!meas) return null;
    var ids = ['#' + (tgt.getAttribute('xml:id') || nid), '#' + nid];
    return { n: n, tgt: tgt, meas: meas, staff: staffEl ? (staffEl.getAttribute('n') || '1') : '1', ids: ids };
  }
  function findSym(c, sy) {
    if (sy.ctl) {
      var els = c.meas.getElementsByTagNameNS('*', sy.ctl);
      for (var i = 0; i < els.length; i++) if (c.ids.indexOf(els[i].getAttribute('startid')) >= 0) return els[i];
      return null;
    }
    var found = null;
    [c.tgt, c.n].forEach(function (e) {
      Array.prototype.forEach.call(e.childNodes, function (ch) {
        if (ch.localName === 'artic' && (' ' + (ch.getAttribute('artic') || '') + ' ').indexOf(' ' + sy.artic + ' ') >= 0) found = found || ch;
      });
      if (!found && (' ' + (e.getAttribute('artic') || '') + ' ').indexOf(' ' + sy.artic + ' ') >= 0) found = e;
    });
    return found;
  }
  function removeSym(el, sy) {
    if (sy && sy.artic) {
      var v = (el.getAttribute('artic') || '').split(/\s+/).filter(function (a) { return a && a !== sy.artic; });
      if (el.localName === 'artic' && !v.length) { el.parentNode.removeChild(el); return; }
      if (v.length) el.setAttribute('artic', v.join(' ')); else el.removeAttribute('artic');
      return;
    }
    el.parentNode.removeChild(el);
  }
  function noteMenu(nid, daBarra) {
    var doc = parseMei(); var c = noteCtx(doc, nid);
    if (!c) return App.toast('Nota non trovata');
    var items = [];
    if (!daBarra) items.push({ label: '\ud83c\udfb5  Correggi la nota: altezza, durata, terzine, togli, aggiungi\u2026', fn: function () { corrScegli(nid); } });
    items.push({ label: '\ud83c\udfb8  Accordo su questa nota\u2026', fn: function () { addChord(nid); } });
    items.push({ label: '\ud83d\udd24  Scritta su questa nota (CORO, STROFA, Fine\u2026)', fn: function () { scrittaAggiungi(nid); } });
    if (window.Sillabe && !cur.rigo) items.push({ label: '\ud83c\udfa4  Testo sotto le note da questa nota\u2026', fn: function () { testoDialog(nid); } });
    var NS = cantabili(doc, 1), js = NS.idx[nid];
    if (!cur.rigo && js != null && !NS[js].verso && doc.getElementsByTagNameNS('*', 'verse').length) items.push({ label: '\ud83c\udfa4  Una sillaba su questa nota\u2026', fn: function () { sillabaDialog(1, nid, []); } });
    SYMS.forEach(function (sy) {
      var has = !!findSym(c, sy);
      items.push({ label: (has ? '\u2713 Togli ' : '+ Aggiungi ') + sy.label, fn: function () { toggleSym(nid, sy); } });
    });
    App.menu(items);
  }
  function toggleSym(nid, sy) {
    var doc = parseMei(); var c = noteCtx(doc, nid); if (!c) return;
    var ex = findSym(c, sy);
    if (ex) { removeSym(ex, sy); commit(doc); return; }
    var ns = c.meas.namespaceURI;
    if (sy.ctl) {
      var e = doc.createElementNS(ns, sy.ctl);
      e.setAttribute('xml:id', 's' + Date.now().toString(36));
      e.setAttribute('staff', c.staff);
      e.setAttribute('startid', c.ids[0]);
      if (sy.ctl === 'fermata') { e.setAttribute('form', 'norm'); e.setAttribute('place', 'above'); }
      if (sy.ctl === 'trill' || sy.ctl === 'mordent' || sy.ctl === 'turn') e.setAttribute('place', 'above');
      c.meas.appendChild(e);
    } else {
      var a = doc.createElementNS(ns, 'artic');
      a.setAttribute('xml:id', 's' + Date.now().toString(36));
      a.setAttribute('artic', sy.artic);
      c.tgt.insertBefore(a, c.tgt.firstChild);
    }
    commit(doc);
  }
  function symbolMenu(g) {
    var id = g.getAttribute('data-id') || g.id;
    var kind = SYMS.filter(function (sy) { return g.classList.contains(sy.ctl || 'artic'); })[0];
    var doc = parseMei(); var el = byId(doc, id);
    if (!el) return App.toast('Simbolo non trovato');
    var items = [];
    if (el.localName === 'artic' || el.getAttribute('artic')) {
      (el.getAttribute('artic') || '').split(/\s+/).filter(Boolean).forEach(function (v) {
        var sy = SYMS.filter(function (x) { return x.artic === v; })[0] || { artic: v, label: v };
        items.push({ label: 'Togli ' + sy.label, danger: true, fn: function () { var d = parseMei(); var e = byId(d, id); if (e) { removeSym(e, sy); commit(d); } } });
      });
    } else {
      var lab = kind ? kind.label : 'simbolo';
      items.push({ label: 'Togli ' + lab, danger: true, fn: function () { var d = parseMei(); var e = byId(d, id); if (e) { e.parentNode.removeChild(e); commit(d); } } });
      var below = el.getAttribute('place') === 'below';
      items.push({ label: below ? 'Metti sopra il pentagramma' : 'Metti sotto il pentagramma', fn: function () {
        var d = parseMei(); var e = byId(d, id); if (!e) return;
        e.setAttribute('place', below ? 'above' : 'below');
        if (e.localName === 'fermata') e.setAttribute('form', below ? 'norm' : 'inv');
        commit(d);
      } });
    }
    App.menu(items);
  }
  function addChord(nid) {
    var qui = accQui(parseMei(), nid), gia = qui && accElemento(qui.getAttribute('xml:id'));
    if (qui) { chordDialog('Cambia accordo', gia ? gia.textContent.trim() : '', function (canon) { accScrivi(qui.getAttribute('xml:id'), canon); }, function () { accTogli(qui.getAttribute('xml:id')); }); return; }
    chordDialog('Aggiungi accordo', '', function (canon) {
      var doc = parseMei(); var n = byId(doc, nid);
      if (!n) return App.toast('Nota non trovata');
      var target = n.parentNode && n.parentNode.localName === 'chord' ? n.parentNode : n;
      var meas = su(n, 'measure'), staffEl = su(n, 'staff');
      if (!meas) return;
      var h = doc.createElementNS(meas.namespaceURI, 'harm');
      h.setAttribute('xml:id', nuovoId('h'));
      h.setAttribute('staff', staffEl ? (staffEl.getAttribute('n') || '1') : '1');
      h.setAttribute('startid', '#' + (target.getAttribute('xml:id') || nid));
      h.appendChild(doc.createTextNode(canon));
      meas.appendChild(h);
      commit(doc);
    });
  }

  // ---------------------------------------------------------------- spostare un accordo
  // L'accordo toccato si sposta con le frecce sulla nota (o pausa) prima o dopo, di un tempo della misura (per metterlo
  // a metà di una nota lunga), oppure toccando la nota dove deve andare. Su una nota resta attaccato alla nota
  // (startid); altrove sta a un tempo della misura (tstamp), come negli spartiti importati.
  // Dove stanno le figure e gli accordi: P = note e pause del primo rigo in ordine {mi: misura, q: quarti dal suo
  // inizio, id, nota}; dove[id] = {mi, q} di ogni figura di ogni rigo; dur e un = durata e unità di tempo delle misure;
  // A = gli accordi {h, mi, q}
  function accPosti(doc) {
    var mis = Array.prototype.slice.call(doc.getElementsByTagNameNS('*', 'measure')), R = { P: [], dove: {}, dur: [], un: [], mis: mis, A: [] };
    var un = 4, all = doc.getElementsByTagName('*'), i, e, u;
    for (i = 0; i < all.length; i++) {
      e = all[i];
      u = e.localName === 'meterSig' ? e.getAttribute('unit') : ((e.localName === 'scoreDef' || e.localName === 'staffDef') ? e.getAttribute('meter.unit') : null);
      if (u && parseFloat(u) > 0) un = parseFloat(u);
      if (e.localName === 'measure') R.un.push(un);
    }
    function num(k) { return parseInt(k.getAttribute('n') || '1', 10) || 1; }
    function perNumero(a, b) { return num(a) - num(b); }
    mis.forEach(function (m, mi) {
      var dura = 0;
      elFigli(m).filter(function (k) { return k.localName === 'staff'; }).sort(perNumero).forEach(function (st, si) {
        elFigli(st).filter(function (k) { return k.localName === 'layer'; }).sort(perNumero).forEach(function (ly, li) {
          var t = 0;
          (function giro(el, f) {
            elFigli(el).forEach(function (k) {
              var nm = k.localName;
              if (nm === 'beam' || nm === 'bTrem' || nm === 'fTrem' || nm === 'ligature') return giro(k, f);
              if (nm === 'tuplet') return giro(k, f * (parseFloat(k.getAttribute('numbase') || '2') / parseFloat(k.getAttribute('num') || '3')));
              if (!/^(note|chord|rest|mRest|multiRest|space|mSpace)$/.test(nm)) return;
              var id = k.getAttribute('xml:id'), p = { mi: mi, q: t, id: id, nota: nm === 'note' || nm === 'chord' };
              if (id) R.dove[id] = p;
              if (nm === 'chord') elFigli(k).filter(eNota).forEach(function (x) { if (x.getAttribute('xml:id')) R.dove[x.getAttribute('xml:id')] = p; });
              if (k.getAttribute('grace')) return;
              if (!si && !li && nm !== 'space' && nm !== 'mSpace') R.P.push(p);
              t += quartiDi(k) * f;
            });
          })(ly, 1);
          if (!si) dura = Math.max(dura, t);
        });
      });
      R.dur.push(dura || metroDi(doc, m, '1') || 4);
    });
    Array.prototype.forEach.call(doc.getElementsByTagNameNS('*', 'harm'), function (h) {
      var p = R.dove[(h.getAttribute('startid') || '').slice(1)], mi = p ? p.mi : mis.indexOf(su(h, 'measure'));
      if (mi >= 0) R.A.push({ h: h, mi: mi, q: p ? p.q : Math.max(0, (parseFloat(h.getAttribute('tstamp') || '1') - 1) * 4 / R.un[mi]) });
    });
    return R;
  }
  function accStesso(a, b) { return a.mi === b.mi && Math.abs(a.q - b.q) < 0.02; }
  function accPrima(a, b) { return a.mi < b.mi || (a.mi === b.mi && a.q < b.q - 0.02); }
  // l'accordo che c'è già nel punto p (senza contare l'accordo h)
  function accIn(R, p, h) { return R.A.filter(function (x) { return x.h !== h && accStesso(x, p); })[0] || null; }
  function accQui(doc, nid) { var R = accPosti(doc), p = R.dove[nid], x = p && accIn(R, p, null); return x ? x.h : null; }
  function accElemento(id) { return document.querySelector('#spScore g.harm[data-id="' + id + '"]'); }
  function accScelto() { return !!(corr.id && accElemento(corr.id)); }
  // la nota o la pausa subito prima (d = -1) o subito dopo (d = 1) di un punto
  function accFigura(R, p, d) {
    var r = R.P.filter(function (x) { return d > 0 ? accPrima(p, x) : accPrima(x, p); });
    return r.length ? r[d > 0 ? 0 : r.length - 1] : null;
  }
  // il tempo della misura prima o dopo (nei tempi in 2/2 si va di quarto in quarto)
  function accPassoTempo(R, mi) { return Math.min(1, 4 / R.un[mi]); }
  function accTempo(R, p, d) {
    var g = accPassoTempo(R, p.mi), q;
    if (d > 0) {
      q = (Math.floor(p.q / g + 0.02) + 1) * g;
      return q < R.dur[p.mi] - 0.02 ? { mi: p.mi, q: q } : (p.mi + 1 < R.mis.length ? { mi: p.mi + 1, q: 0 } : null);
    }
    if (p.q > 0.02) return { mi: p.mi, q: Math.max(0, (Math.ceil(p.q / g - 0.02) - 1) * g) };
    if (!p.mi) return null;
    g = accPassoTempo(R, p.mi - 1);
    return { mi: p.mi - 1, q: Math.max(0, (Math.ceil(R.dur[p.mi - 1] / g - 0.02) - 1) * g) };
  }
  function accMetti(R, h, p) {
    var f = R.P.filter(function (x) { return accStesso(x, p) && x.id && (x.nota || cur.rigo); })[0];
    if (f) { h.setAttribute('startid', '#' + f.id); h.removeAttribute('tstamp'); }
    else { h.removeAttribute('startid'); h.setAttribute('tstamp', String(Math.round((1 + p.q * R.un[p.mi] / 4) * 10000) / 10000)); }
    if (su(h, 'measure') !== R.mis[p.mi]) R.mis[p.mi].appendChild(h);
  }
  function accSalva(doc, id, p) {
    commit(doc);
    // il rigo dentro un canto viene riletto e riscritto a ogni modifica: l'accordo si ritrova dal posto in cui sta
    if (cur.rigo && p) { var x = accIn(accPosti(parseMei()), p, null); corr.id = x ? x.h.getAttribute('xml:id') : null; } else corr.id = id;
    corrBarra(); corrEvidenzia(); accVedi();
  }
  function accLeggi(id) {
    var doc = parseMei(), h = byId(doc, id), R = h && accPosti(doc), p = R && R.A.filter(function (x) { return x.h === h; })[0];
    if (!p) { App.toast('Accordo non trovato'); return null; }
    return { doc: doc, h: h, R: R, p: p };
  }
  function accNomeDi(h) { var e = accElemento(h.getAttribute('xml:id')); return ((e || h).textContent || '').replace(/\s+/g, ' ').trim(); }
  // frecce: di una nota (o pausa) o di un tempo; un punto che ha già il suo accordo si salta
  function accSposta(d, tempo) {
    var c = accLeggi(corr.id); if (!c) return;
    var p = c.p, gia = null, x;
    for (;;) {
      p = tempo ? accTempo(c.R, p, d) : accFigura(c.R, p, d);
      if (!p) { App.toast(gia ? 'Pi\u00f9 ' + (d < 0 ? 'indietro' : 'avanti') + ' c\u2019\u00e8 solo ' + accNomeDi(gia) : (d < 0 ? 'L\u2019accordo \u00e8 gi\u00e0 all\u2019inizio' : 'L\u2019accordo \u00e8 gi\u00e0 alla fine')); return; }
      x = accIn(c.R, p, c.h); if (!x) break;
      gia = gia || x.h;
    }
    var salto = gia ? accNomeDi(gia) : '';
    accMetti(c.R, c.h, p); accSalva(c.doc, corr.id, p);
    if (salto) App.toast('Ho saltato il punto dove c\u2019\u00e8 gi\u00e0 ' + salto);
  }
  // il tocco sulla nota (o pausa) dove deve andare
  function accVai(nid) {
    var c = accLeggi(corr.id); if (!c) return;
    var p = c.R.dove[nid]; if (!p) return App.toast('Nota non trovata');
    if (accStesso(p, c.p)) return App.toast('L\u2019accordo \u00e8 gi\u00e0 qui');
    var x = accIn(c.R, p, c.h);
    if (x) return App.toast('Qui c\u2019\u00e8 gi\u00e0 ' + accNomeDi(x.h) + ': prima spostalo o toglilo');
    accMetti(c.R, c.h, p); accSalva(c.doc, corr.id, p);
  }
  function accScrivi(id, canon) {
    var c = accLeggi(id); if (!c) return;
    while (c.h.firstChild) c.h.removeChild(c.h.firstChild);
    c.h.appendChild(c.doc.createTextNode(canon));
    if (corr.id === id) accSalva(c.doc, id, c.p); else commit(c.doc);
  }
  function accTogli(id) {
    var c = accLeggi(id); if (!c) return;
    var nome = accNomeDi(c.h), scelto = corr.id === id;
    c.h.parentNode.removeChild(c.h);
    if (scelto) corr.prima = id;
    commit(c.doc);
    if (scelto) { corr.id = null; corr.tolto = nome; corrBarra(); }        // resta la barra, con "Annulla"
  }
  function accCambia(id) {
    var e = accElemento(id); if (!e) return;
    chordDialog('Cambia accordo', (e.textContent || '').trim(), function (canon) { accScrivi(id, canon); }, function () { accTogli(id); });
  }
  // tiene in vista l'accordo scelto: gira le pagine del libro o fa scorrere la colonna
  function accVedi() {
    var e = corr.id && accElemento(corr.id), a = $('#spArea'), pg = e && e.closest('.bpage');
    if (!e || !a) return;
    if (pg) { var i = $$('#spScore .bpage').indexOf(pg); if (i >= 0 && i !== view.sp && i !== view.sp + 1) { view.sp = i - i % 2; showSpread(); } }
    var r = e.getBoundingClientRect(), ra = a.getBoundingClientRect();
    if (!r.height) return;
    if (r.bottom > ra.bottom - 40) a.scrollTop += r.bottom - ra.bottom + 140;
    else if (r.top < ra.top + 10) a.scrollTop -= ra.top - r.top + 60;
  }
  // la barra quando è scelto un accordo
  function accBarra(b, bt) {
    var doc = parseMei(), h = byId(doc, corr.id), R = accPosti(doc), p = R.A.filter(function (x) { return x.h === h; })[0];
    var val = VALORI[String(Math.round(4 / accPassoTempo(R, p ? p.mi : 0)))] || 'un tempo';
    b.innerHTML = '<b class="cn" id="coNome"></b>' +
      '<span class="sgrp">' + bt('caSx', ICO_C.accSx, 'Sulla nota prima', 'ic') + bt('caDx', ICO_C.accDx, 'Sulla nota dopo', 'ic') + '</span>' +
      (cur.rigo ? '' : '<span class="sgrp">' + bt('caTSx', '\u25c2 ' + val, 'Indietro di ' + val + ': anche a met\u00e0 di una nota lunga', 'tx') + bt('caTDx', val + ' \u25b8', 'Avanti di ' + val + ': anche a met\u00e0 di una nota lunga', 'tx') + '</span>') +
      '<span class="sgrp">' + bt('caCambia', '\u270e', 'Cambia l\u2019accordo') + bt('caTogli', ICO_C.togli, 'Toglie l\u2019accordo', 'ic') + (window.Suona && window.Chitarra ? bt('caAsc', '\u266a', 'Senti l\u2019accordo') : '') + bt('coAnn', ICO_C.annulla, 'Annulla l\u2019ultima modifica', 'ic') + '</span>' +
      '<button class="sb sx" id="coX" title="Chiudi">\u2715</button><span class="cnt">Tocca la nota dove spostarlo, oppure usa le frecce.</span>';
    $('#coNome').textContent = 'Accordo ' + accNomeDi(h);
    $('#caSx').onclick = function () { accSposta(-1); }; $('#caDx').onclick = function () { accSposta(1); };
    if (!cur.rigo) { $('#caTSx').onclick = function () { accSposta(-1, true); }; $('#caTDx').onclick = function () { accSposta(1, true); }; }
    $('#caCambia').onclick = function () { accCambia(corr.id); };
    if ($('#caAsc')) $('#caAsc').onclick = function () { var e = accElemento(corr.id); if (!e || !accSenti(e.textContent)) App.toast('Questo accordo non lo so suonare'); };
    $('#caTogli').onclick = function () { accTogli(corr.id); };
    $('#coAnn').onclick = annullaUltima;
    $('#coX').onclick = corrChiudi;
  }

  // ---------------------------------------------------------------- correzione delle note
  // Strumento di correzione, non un editor completo: si sceglie una nota (o una pausa) e la si sposta,
  // le si cambia la durata, la si toglie o se ne aggiunge una accanto. Si lavora sullo spartito nella
  // tonalità originale (cur.mei): spostare di una posizione o di mezzo tono vale uguale in tutte le tonalità.
  var corr = { id: null };
  var LETT = ['c', 'd', 'e', 'f', 'g', 'a', 'b'];
  var ORD_DIESIS = ['f', 'c', 'g', 'd', 'a', 'e', 'b'], ORD_BEMOLLI = ['b', 'e', 'a', 'd', 'g', 'c', 'f'];
  var ALT_DI = { s: 1, f: -1, n: 0, ss: 2, x: 2, ff: -2 };
  var ACC_DI = { '1': 's', '-1': 'f', '0': 'n', '2': 'x', '-2': 'ff' }, GES_DI = { '1': 's', '-1': 'f', '2': 'ss', '-2': 'ff' };
  var DURATE = [['1', '4/4', 'intero (semibreve)'], ['2', '2/4', 'met\u00e0 (minima)'], ['4', '1/4', 'quarto (semiminima)'], ['8', '1/8', 'ottavo (croma)'], ['16', '1/16', 'sedicesimo (semicroma)']];
  var idN = 0;
  function nuovoId(p) { idN++; return (p || 'n') + Date.now().toString(36) + idN.toString(36); }
  function elFigli(e) { return Array.prototype.filter.call(e.childNodes, function (k) { return k.nodeType === 1; }); }
  function su(e, nome) { while (e && e.localName !== nome) e = e.parentNode; return e && e.nodeType === 1 ? e : null; }
  function eNota(k) { return k.localName === 'note'; }
  function numIt(x) { return String(Math.round(x * 100) / 100).replace('.', ','); }
  function corrCtx(doc, id) {
    var el = byId(doc, id); if (!el) return null;
    var tgt = el.localName === 'note' && el.parentNode && el.parentNode.localName === 'chord' ? el.parentNode : el;
    var meas = su(el, 'measure'), st = su(el, 'staff'), ly = su(el, 'layer');
    if (!meas || !ly) return null;
    return { el: el, tgt: tgt, meas: meas, layer: ly, staffEl: st, staff: st ? (st.getAttribute('n') || '1') : '1', ns: meas.namespaceURI };
  }
  // --- alterazioni
  function altInfo(n) {
    var w = n.getAttribute('accid'), g = n.getAttribute('accid.ges');
    elFigli(n).forEach(function (c) { if (c.localName === 'accid') { w = c.getAttribute('accid') || w; g = c.getAttribute('accid.ges') || g; } });
    if (w && ALT_DI[w] !== undefined) return { scritta: true, alt: ALT_DI[w] };
    return { scritta: false, alt: (g && ALT_DI[g]) || 0 };
  }
  function altMetti(n, alt, scritta) {
    n.removeAttribute('accid'); n.removeAttribute('accid.ges');
    elFigli(n).forEach(function (c) { if (c.localName === 'accid') n.removeChild(c); });
    if (scritta) n.setAttribute('accid', ACC_DI[alt]);
    else if (alt) n.setAttribute('accid.ges', GES_DI[alt]);
  }
  function delRigo(e, staffN) {
    // un'indicazione (armatura, tempo) vale per questo rigo? Quelle generali valgono per tutti
    var sd = e.localName === 'staffDef' ? e : (su(e, 'staffDef') || su(e, 'staff'));
    return !(sd && sd.getAttribute('n') && sd.getAttribute('n') !== staffN);
  }
  function armatura(doc, meas, staffN) {
    // l'armatura in vigore: l'ultima indicata prima di questa misura
    var sig = '', all = doc.getElementsByTagName('*');
    for (var i = 0; i < all.length; i++) {
      var e = all[i]; if (e === meas) break;
      var v = e.localName === 'keySig' ? e.getAttribute('sig') : ((e.localName === 'scoreDef' || e.localName === 'staffDef') ? (e.getAttribute('keysig') || e.getAttribute('key.sig')) : null);
      if (v && delRigo(e, staffN)) sig = v;
    }
    var m = /^(\d)([sf])$/.exec(sig), r = {};
    if (m) (m[2] === 's' ? ORD_DIESIS : ORD_BEMOLLI).slice(0, +m[1]).forEach(function (l) { r[l] = m[2] === 's' ? 1 : -1; });
    return r;
  }
  function tempoDi(id) {
    // quando comincia una nota (da Verovio, sullo spartito che si vede: gli id sono gli stessi)
    try {
      if (!view.tm) { tk.renderToTimemap({}); view.tm = true; }
      var v = tk.getMIDIValuesForElement(id);
      return v && v.pitch ? v.time : null;
    } catch (e) { return null; }
  }
  // Dopo aver cambiato una nota rimette a posto i segni di alterazione nella misura (stesso rigo).
  // nuova = la nota cambiata: nuova.__alt = alterazione voluta, oppure null = segue l'armatura e i segni già presenti.
  // Le note che vengono dopo sulle stesse posizioni tengono il loro suono: il segno compare o sparisce di conseguenza.
  // Senza nota nuova (una nota tolta) si rifanno le note da tDa in poi.
  function sistemaAlt(doc, c, nuova, posizioni, tDa) {
    var key = armatura(doc, c.meas, c.staff), lista = [], ult = {};
    Array.prototype.forEach.call((c.staffEl || c.meas).getElementsByTagNameNS('*', 'note'), function (n, i) {
      var ly = su(n, 'layer'), k = ly ? (ly.getAttribute('n') || '1') : '1';
      var t = tempoDi(n.getAttribute('xml:id'));
      if (t === null) t = (ult[k] !== undefined ? ult[k] : -1) + 0.001;
      ult[k] = t;
      lista.push({ n: n, i: i, t: t });
    });
    lista.sort(function (a, b) { return a.t - b.t || a.i - b.i; });
    // una nota legata che arriva dalla misura prima tiene il suo suono senza segno, e il suo suono non vale per le note dopo
    var qui = {}, daFuori = {};
    lista.forEach(function (x) { qui[x.n.getAttribute('xml:id')] = 1; });
    Array.prototype.forEach.call(doc.getElementsByTagNameNS('*', 'tie'), function (t) {
      var b = (t.getAttribute('endid') || '').replace(/^#/, '');
      if (qui[b] && su(t, 'measure') !== c.meas) daFuori[b] = 1;
    });
    var stato = {}, passata = false;
    lista.forEach(function (x) {
      var n = x.n, pn = n.getAttribute('pname'), p = pn + n.getAttribute('oct');
      var inVigore = stato[p] !== undefined ? stato[p] : (key[pn] || 0);
      if (n !== nuova && daFuori[n.getAttribute('xml:id')]) return;
      if (n === nuova) {
        var a = (nuova.__alt === null || nuova.__alt === undefined) ? inVigore : nuova.__alt;
        altMetti(n, a, a !== inVigore);
        stato[p] = a; passata = true;
        return;
      }
      var inf = altInfo(n);
      var dopo = nuova ? passata : (tDa !== undefined && tDa !== null && x.t >= tDa - 1e-6);
      if (dopo && posizioni.indexOf(p) >= 0) altMetti(n, inf.alt, inf.alt !== inVigore);
      stato[p] = inf.alt;
    });
  }
  // --- riferimenti (accordi, corone, legature attaccati a una nota)
  function rifDi(doc, id) {
    var r = [], all = doc.getElementsByTagName('*'), h = '#' + id;
    for (var i = 0; i < all.length; i++) if (all[i].getAttribute('startid') === h || all[i].getAttribute('endid') === h) r.push(all[i]);
    return r;
  }
  var slegate = [];
  function togliLegature(doc, id, soloValore) {
    var altre = ['slur', 'phrase', 'hairpin', 'gliss', 'octave', 'pedal'];
    rifDi(doc, id).forEach(function (e) {
      if (e.localName === 'tie') {
        // la nota a cui arrivava la legatura ora sta per conto suo: dopo le si rimette il segno di alterazione, se serve
        if (e.getAttribute('startid') === '#' + id && e.getAttribute('endid')) slegate.push(e.getAttribute('endid').replace(/^#/, ''));
        e.parentNode.removeChild(e);
      } else if (!soloValore && altre.indexOf(e.localName) >= 0) e.parentNode.removeChild(e);
    });
  }
  // --- legature di valore e di portamento messe o tolte a mano
  function figureDi(ly) {
    return Array.prototype.filter.call(ly.getElementsByTagName('*'), function (k) {
      return (k.localName === 'note' && !(k.parentNode && k.parentNode.localName === 'chord')) || k.localName === 'chord' || k.localName === 'rest' || k.localName === 'mRest' || k.localName === 'space';
    });
  }
  function figuraDopo(doc, c) {
    // la figura che viene subito dopo nella stessa voce, anche nella misura seguente
    var tutti = figureDi(c.layer), i = tutti.indexOf(c.tgt);
    if (tutti[i + 1]) return tutti[i + 1];
    var mis = Array.prototype.slice.call(doc.getElementsByTagNameNS('*', 'measure')), m2 = mis[mis.indexOf(c.meas) + 1];
    if (!m2) return null;
    var st = Array.prototype.filter.call(m2.getElementsByTagNameNS('*', 'staff'), function (x) { return (x.getAttribute('n') || '1') === c.staff; })[0];
    if (!st) return null;
    var strati = Array.prototype.slice.call(st.getElementsByTagNameNS('*', 'layer'));
    var ly = strati.filter(function (x) { return x.getAttribute('n') === c.layer.getAttribute('n'); })[0] || strati[0];
    return ly ? (figureDi(ly)[0] || null) : null;
  }
  function legaDa(doc, id) { return rifDi(doc, id).filter(function (e) { return e.localName === 'tie' && e.getAttribute('startid') === '#' + id; }); }
  function archiDi(doc, c) {
    // legature di portamento che partono da questa nota (o dal suo accordo) e quelle che ci arrivano
    var ids = ['#' + c.el.getAttribute('xml:id'), '#' + c.tgt.getAttribute('xml:id')], da = [], a = [];
    Array.prototype.forEach.call(doc.getElementsByTagNameNS('*', 'slur'), function (e) {
      if (ids.indexOf(e.getAttribute('startid')) >= 0) da.push(e); else if (ids.indexOf(e.getAttribute('endid')) >= 0) a.push(e);
    });
    return { da: da, a: a };
  }
  function corrLega() {
    corrMod(function (doc, c) {
      var n = c.el; if (n.localName !== 'note') return false;
      var id = n.getAttribute('xml:id'), gia = legaDa(doc, id);
      if (gia.length) {
        // la nota a cui arrivava torna a stare per conto suo (dopoLegature le rimette il segno, se serve)
        gia.forEach(function (e) { if (e.getAttribute('endid')) slegate.push(e.getAttribute('endid').replace(/^#/, '')); e.parentNode.removeChild(e); });
        n.removeAttribute('tie');
        return;
      }
      var dopo = figuraDopo(doc, c);
      if (!dopo || (dopo.localName !== 'note' && dopo.localName !== 'chord')) { App.toast('Dopo questa nota c\u2019\u00e8 una pausa: la legatura di valore unisce due note uguali'); return false; }
      var cand = dopo.localName === 'chord' ? elFigli(dopo).filter(eNota) : [dopo];
      var b = cand.filter(function (k) { return k.getAttribute('pname') === n.getAttribute('pname') && k.getAttribute('oct') === n.getAttribute('oct'); })[0];
      if (!b) { App.toast('La nota dopo non \u00e8 uguale: la legatura di valore unisce due note uguali. Per note diverse c\u2019\u00e8 il portamento'); return false; }
      var bid = b.getAttribute('xml:id'), t = doc.createElementNS(c.ns, 'tie');
      t.setAttribute('xml:id', nuovoId('l')); t.setAttribute('startid', '#' + id); t.setAttribute('endid', '#' + bid);
      c.meas.appendChild(t);
      // la nota di arrivo suona come quella da cui parte, senza un segno suo; le note dopo tengono il loro suono
      var cb = corrCtx(doc, bid), tb = tempoDi(bid);
      altMetti(b, altInfo(n).alt, false);
      if (cb && tb !== null) sistemaAlt(doc, cb, null, [b.getAttribute('pname') + b.getAttribute('oct')], tb);
    });
  }
  function corrPorta() {
    if (!corr.id || !cur.mei) return;
    if (corr.porta) { corr.porta = null; corrBarra(); return; }
    var doc = parseMei(), c = corrCtx(doc, corr.id);
    if (!c || c.el.localName !== 'note') return;
    var ar = archiDi(doc, c), via = ar.da.length ? ar.da : ar.a;
    if (via.length) {
      via.forEach(function (e) { e.parentNode.removeChild(e); });
      corr.prima = corr.id;
      commit(doc); corrBarra();
      App.toast('Legatura di portamento tolta');
      return;
    }
    corr.porta = corr.id;
    corrBarra();
  }
  function portaFino(nid) {
    var da = corr.porta; corr.porta = null;
    if (nid === da) { corrBarra(); App.toast('Portamento annullato'); return; }
    var doc = parseMei(), ca = corrCtx(doc, da), cb = corrCtx(doc, nid);
    if (!ca || !cb || cb.el.localName !== 'note') { corrBarra(); App.toast('Nota non trovata'); return; }
    var ta = tempoDi(da), tb = tempoDi(nid);
    if (ta !== null && tb !== null && tb < ta) { var x = ca; ca = cb; cb = x; }
    if (ca.staff !== cb.staff) { corrBarra(); App.toast('Le due note devono stare sullo stesso rigo'); return; }
    if (ca.tgt === cb.tgt || (ta !== null && ta === tb)) { corrBarra(); App.toast('Il portamento va da una nota a una che viene dopo'); return; }
    var e = doc.createElementNS(ca.ns, 'slur');
    e.setAttribute('xml:id', nuovoId('p'));
    e.setAttribute('startid', '#' + ca.tgt.getAttribute('xml:id'));
    e.setAttribute('endid', '#' + cb.tgt.getAttribute('xml:id'));
    ca.meas.appendChild(e);
    corr.prima = da;
    commit(doc); corrBarra();
  }
  function curvaMenu(g) {
    var id = g.getAttribute('data-id') || g.id, el = byId(parseMei(), id);
    if (!el) return App.toast('Legatura non trovata');
    var valore = el.localName === 'tie', nome = valore ? 'legatura di valore' : 'legatura di portamento';
    function cambia(fn) {
      var d = parseMei(), e = byId(d, id); if (!e) return;
      slegate = [];
      fn(d, e);
      dopoLegature(d);
      commit(d); corrBarra();
    }
    var sotto = el.getAttribute('curvedir') === 'below';
    App.menu([
      { label: 'Togli la ' + nome, danger: true, fn: function () { cambia(function (d, e) {
        if (valore && e.getAttribute('endid')) slegate.push(e.getAttribute('endid').replace(/^#/, ''));
        e.parentNode.removeChild(e);
      }); } },
      { label: sotto ? 'Metti la curva sopra le note' : 'Metti la curva sotto le note', fn: function () { cambia(function (d, e) { e.setAttribute('curvedir', sotto ? 'above' : 'below'); }); } }
    ]);
  }
  function dopoLegature(doc) {
    var ids = slegate; slegate = [];
    ids.forEach(function (x) {
      var c2 = corrCtx(doc, x); if (!c2 || c2.el.localName !== 'note') return;
      sistemaAlt(doc, c2, null, [c2.el.getAttribute('pname') + c2.el.getAttribute('oct')], -1);
    });
  }
  // quello che era attaccato a un elemento tolto: accordi e scritte passano al vicino (tutto: passa ogni cosa), il resto si toglie
  function spostaRif(doc, id, nuovo) {
    rifDi(doc, id).forEach(function (e) {
      var tiene = ['harm', 'dir', 'tempo', 'dynam'].indexOf(e.localName) >= 0;
      if (nuovo && (tiene || nuovo.tutto) && e.getAttribute('startid') === '#' + id && !e.getAttribute('endid')) e.setAttribute('startid', '#' + nuovo.id);
      else if (nuovo && nuovo.tutto) { if (e.getAttribute('startid') === '#' + id) e.setAttribute('startid', '#' + nuovo.id); if (e.getAttribute('endid') === '#' + id) e.setAttribute('endid', '#' + nuovo.id); }
      else e.parentNode.removeChild(e);
    });
  }
  // --- durate
  function quartiDi(e) {
    var d = e.getAttribute('dur'); if (!d || e.getAttribute('grace')) return 0;
    var q = d === 'breve' ? 8 : (d === 'long' ? 16 : 4 / parseInt(d, 10)), dots = parseInt(e.getAttribute('dots') || '0', 10), f = 1, add = 0.5;
    while (dots-- > 0) { f += add; add /= 2; }
    return isFinite(q) ? q * f : 0;
  }
  function durataDi(el) {
    var tot = 0;
    elFigli(el).forEach(function (k) {
      var nm = k.localName;
      if (nm === 'note' || nm === 'chord' || nm === 'rest' || nm === 'space') tot += quartiDi(k);
      else if (nm === 'tuplet') tot += durataDi(k) * (parseFloat(k.getAttribute('numbase') || '2') / parseFloat(k.getAttribute('num') || '3'));
      else if (nm === 'beam' || nm === 'bTrem' || nm === 'fTrem' || nm === 'ligature') tot += durataDi(k);
    });
    return tot;
  }
  function metroDi(doc, meas, staffN) {
    // quanti quarti deve durare la misura secondo il tempo in vigore
    var q = 0, all = doc.getElementsByTagName('*');
    for (var i = 0; i < all.length; i++) {
      var e = all[i]; if (e === meas) break;
      var cn = null, un = null;
      if (e.localName === 'meterSig') { cn = e.getAttribute('count'); un = e.getAttribute('unit'); }
      else if (e.localName === 'scoreDef' || e.localName === 'staffDef') { cn = e.getAttribute('meter.count'); un = e.getAttribute('meter.unit'); }
      if (!cn || !un || !delRigo(e, staffN)) continue;
      var somma = 0; String(cn).split('+').forEach(function (x) { somma += parseFloat(x) || 0; });
      if (somma > 0 && parseFloat(un) > 0) q = somma * 4 / parseFloat(un);
    }
    return q;
  }
  function corta(k) {
    var nm = k.localName;
    if (nm === 'note' || nm === 'chord' || nm === 'rest' || nm === 'space') return parseInt(k.getAttribute('dur'), 10) >= 8;
    return true;
  }
  function conGamba(k) { return k.localName === 'note' || k.localName === 'chord' || k.localName === 'tuplet'; }
  function sistemaTrave(doc, e) {
    // sotto una trave stanno solo ottavi e più corti: se una figura è diventata lunga la trave si spezza
    var b = e.parentNode; if (!b || b.localName !== 'beam') return;
    var kids = elFigli(b);
    if (kids.every(corta) && kids.filter(conGamba).length >= 2) return;
    var par = b.parentNode, run = [];
    function chiudi() {
      if (run.filter(conGamba).length >= 2) {
        var nb = doc.createElementNS(b.namespaceURI, 'beam'); nb.setAttribute('xml:id', nuovoId('b'));
        run.forEach(function (k) { nb.appendChild(k); }); par.insertBefore(nb, b);
      } else run.forEach(function (k) { par.insertBefore(k, b); });
      run = [];
    }
    kids.forEach(function (k) { if (corta(k)) run.push(k); else { chiudi(); par.insertBefore(k, b); } });
    chiudi();
    par.removeChild(b);
  }
  function vicino(c) {
    // la figura più vicina nella stessa misura e voce (prima quella dopo, poi quella prima)
    var tutti = Array.prototype.filter.call(c.layer.getElementsByTagName('*'), function (k) { return (k.localName === 'note' && !(k.parentNode && k.parentNode.localName === 'chord')) || k.localName === 'chord' || k.localName === 'rest'; });
    var i = tutti.indexOf(c.tgt);
    return tutti[i + 1] || tutti[i - 1] || null;
  }
  function idScelta(e) { if (!e) return null; if (e.localName === 'chord') e = elFigli(e).filter(eNota)[0] || e; return e.getAttribute('xml:id'); }
  function modello(doc, c) {
    // l'altezza per una nota nuova: quella della nota scelta, o della nota più vicina sullo stesso rigo
    if (c.el.localName === 'note') return { pname: c.el.getAttribute('pname'), oct: c.el.getAttribute('oct') };
    var tutte = doc.getElementsByTagName('*'), prima = null, poi = null, visto = false;
    for (var i = 0; i < tutte.length; i++) {
      var k = tutte[i];
      if (k === c.el) { visto = true; continue; }
      if (k.localName !== 'note' || !k.getAttribute('pname')) continue;
      var st = su(k, 'staff'); if (!st || (st.getAttribute('n') || '1') !== c.staff) continue;
      if (!visto) prima = k; else { poi = k; break; }
    }
    var m = prima || poi;
    return m ? { pname: m.getAttribute('pname'), oct: m.getAttribute('oct') } : { pname: 'b', oct: '4' };
  }
  function altezza(n) { return parseInt(n.getAttribute('oct'), 10) * 7 + LETT.indexOf(n.getAttribute('pname')); }
  // --- le operazioni
  function corrMod(fn) {
    if (!corr.id || !cur.mei) return;
    var doc = parseMei(), c = corrCtx(doc, corr.id);
    if (!c) { App.toast('Nota non trovata'); return; }
    var prima = durataDi(c.layer), metro = metroDi(doc, c.meas, c.staff), aveva = !!c.layer.getElementsByTagNameNS('*', 'mRest').length;
    var sceltaPrima = corr.id;
    slegate = [];
    if (fn(doc, c) === false) return;
    dopoLegature(doc);
    corr.prima = sceltaPrima;
    var dopo = durataDi(c.layer);
    commit(doc);
    corrBarra();
    var vuota = !!c.layer.getElementsByTagNameNS('*', 'mRest').length;
    if (vuota && !aveva) App.toast('La misura \u00e8 rimasta vuota: c\u2019\u00e8 la pausa di tutta la misura');
    else if (metro && !aveva && Math.abs(dopo - prima) > 1e-6) {
      if (Math.abs(dopo - metro) < 1e-6) App.toast('Ora la misura \u00e8 giusta: ' + numIt(metro) + ' quarti');
      else App.toast('Ora la misura dura ' + numIt(dopo) + ' quarti (il tempo ne chiede ' + numIt(metro) + ')');
    }
  }
  function corrPasso(d) {
    corrMod(function (doc, c) {
      var n = c.el; if (n.localName !== 'note') return false;
      var i = LETT.indexOf(n.getAttribute('pname')), o = parseInt(n.getAttribute('oct'), 10);
      if (i < 0 || isNaN(o)) return false;
      var vecchia = LETT[i] + o;
      i += d; if (i > 6) { i = 0; o++; } else if (i < 0) { i = 6; o--; }
      if (o < 1 || o > 7) { App.toast('Pi\u00f9 in l\u00e0 non si va'); return false; }
      n.setAttribute('pname', LETT[i]); n.setAttribute('oct', String(o));
      ['oct.ges', 'pname.ges', 'pnum', 'loc', 'tie'].forEach(function (a) { n.removeAttribute(a); });
      togliLegature(doc, n.getAttribute('xml:id'), true);
      n.__alt = null;
      sistemaAlt(doc, c, n, [vecchia, LETT[i] + o]);
    });
  }
  function corrSemitono(d) {
    corrMod(function (doc, c) {
      var n = c.el; if (n.localName !== 'note') return false;
      var a = altInfo(n).alt + d;
      if (a > 2 || a < -2) { App.toast('Pi\u00f9 in l\u00e0 non si va: sposta la nota di una posizione'); return false; }
      n.removeAttribute('tie');
      togliLegature(doc, n.getAttribute('xml:id'), true);
      n.__alt = a;
      sistemaAlt(doc, c, n, [n.getAttribute('pname') + n.getAttribute('oct')]);
    });
  }
  function inFigura(doc, c, nome) {
    // la pausa di tutta la misura diventa una figura normale (da un quarto)
    var e = c.tgt, x = doc.createElementNS(c.ns, nome);
    x.setAttribute('xml:id', e.getAttribute('xml:id')); x.setAttribute('dur', '4');
    e.parentNode.replaceChild(x, e); c.el = c.tgt = x;
    return x;
  }
  function corrDurata(dur, punto) {
    corrMod(function (doc, c) {
      var e = c.tgt;
      if (e.localName === 'mRest') e = inFigura(doc, c, 'rest');
      var dots = punto === undefined ? 0 : punto;
      e.setAttribute('dur', dur || e.getAttribute('dur') || '4');
      if (dots) e.setAttribute('dots', String(dots)); else e.removeAttribute('dots');
      Array.prototype.slice.call(e.attributes).forEach(function (a) { if (/^dur\./.test(a.name)) e.removeAttribute(a.name); });
      sistemaTrave(doc, e);
    });
  }
  function corrInPausa() {
    corrMod(function (doc, c) {
      var n = c.el; if (n.localName !== 'note') return false;
      var id = n.getAttribute('xml:id'), pos = [n.getAttribute('pname') + n.getAttribute('oct')], t = tempoDi(id);
      togliLegature(doc, id, false);
      if (c.tgt !== n) {
        // nota di un accordo: si toglie solo lei
        var ch = c.tgt, chId = ch.getAttribute('xml:id');
        spostaRif(doc, id, { id: chId });
        ch.removeChild(n);
        var resto = elFigli(ch).filter(eNota);
        if (resto.length === 1) {
          // resta una nota sola: non è più un accordo
          var u = resto[0];
          Array.prototype.slice.call(ch.attributes).forEach(function (a) { if (a.name !== 'xml:id' && !u.hasAttribute(a.name)) u.setAttribute(a.name, a.value); });
          elFigli(ch).forEach(function (k) { if (k !== u) u.appendChild(k); });
          ch.parentNode.replaceChild(u, ch);
          spostaRif(doc, chId, { id: u.getAttribute('xml:id'), tutto: true });
        }
        corr.id = resto[0] ? resto[0].getAttribute('xml:id') : null;
      } else {
        var r = doc.createElementNS(c.ns, 'rest');
        r.setAttribute('xml:id', id);
        ['dur', 'dots'].forEach(function (a) { if (n.hasAttribute(a)) r.setAttribute(a, n.getAttribute(a)); });
        n.parentNode.replaceChild(r, n);
        rifDi(doc, id).forEach(function (e) { if (['harm', 'dir', 'tempo', 'fermata'].indexOf(e.localName) < 0) e.parentNode.removeChild(e); });
      }
      if (t !== null) sistemaAlt(doc, c, null, pos, t);
    });
  }
  function corrInNota() {
    corrMod(function (doc, c) {
      var e = c.el; if (e.localName !== 'rest' && e.localName !== 'mRest') return false;
      var m = modello(doc, c), n = doc.createElementNS(c.ns, 'note');
      n.setAttribute('xml:id', e.getAttribute('xml:id'));
      n.setAttribute('dur', e.getAttribute('dur') || '4'); if (e.getAttribute('dots')) n.setAttribute('dots', e.getAttribute('dots'));
      n.setAttribute('pname', m.pname); n.setAttribute('oct', m.oct);
      e.parentNode.replaceChild(n, e); c.el = c.tgt = n;
      n.__alt = null;
      sistemaAlt(doc, c, n, [m.pname + m.oct]);
    });
  }
  function corrTogli() {
    corrMod(function (doc, c) {
      var e = c.tgt;
      if (e.localName === 'mRest') { App.toast('La pausa di tutta la misura non si toglie'); return false; }
      var vic = vicino(c), note = e.localName === 'chord' ? elFigli(e).filter(eNota) : (e.localName === 'note' ? [e] : []);
      var t = note.length ? tempoDi(note[0].getAttribute('xml:id')) : null;
      var pos = note.map(function (k) { return k.getAttribute('pname') + k.getAttribute('oct'); });
      [e].concat(e.localName === 'chord' ? note : []).forEach(function (k) {
        var x = k.getAttribute('xml:id');
        togliLegature(doc, x, false);
        spostaRif(doc, x, vic ? { id: vic.getAttribute('xml:id') } : null);
      });
      var par = e.parentNode; par.removeChild(e);
      // travi e gruppi rimasti vuoti, o travi con una figura sola
      while (par && (par.localName === 'beam' || par.localName === 'tuplet')) {
        var kk = elFigli(par), sopra = par.parentNode;
        if (!kk.length) sopra.removeChild(par);
        else if (par.localName === 'beam' && kk.filter(conGamba).length < 2) { kk.forEach(function (k) { sopra.insertBefore(k, par); }); sopra.removeChild(par); }
        par = sopra;
      }
      if (!vicino({ layer: c.layer, tgt: null }) && !c.layer.getElementsByTagNameNS('*', 'mRest').length) {
        var mr = doc.createElementNS(c.ns, 'mRest'); mr.setAttribute('xml:id', nuovoId('r')); c.layer.appendChild(mr); vic = mr;
      }
      if (pos.length && t !== null) sistemaAlt(doc, c, null, pos, t);
      corr.id = idScelta(vic);
    });
  }
  function corrAggiungi(tipo) {
    corrMod(function (doc, c) {
      var e = c.tgt, dur = e.getAttribute('dur') || '4', pausa = tipo === 'pausa';
      var nuovo = doc.createElementNS(c.ns, pausa ? 'rest' : 'note'), nid = nuovoId(pausa ? 'r' : 'n');
      nuovo.setAttribute('xml:id', nid); nuovo.setAttribute('dur', dur);
      if (!pausa) { var m = modello(doc, c); nuovo.setAttribute('pname', m.pname); nuovo.setAttribute('oct', m.oct); }
      if (e.localName === 'mRest') {
        nuovo.setAttribute('dur', '4');
        spostaRif(doc, e.getAttribute('xml:id'), { id: nid, tutto: true });
        e.parentNode.replaceChild(nuovo, e);
      } else {
        // dopo la figura scelta. In mezzo a un gruppo irregolare la nuova resta nel gruppo, dopo la sua ultima figura
        // va fuori dal gruppo; una figura lunga non sta sotto una trave
        var dove = e, tg = su(e, 'tuplet'), fuori = !!tg && figureDi(tg).pop() === e;
        while (dove.parentNode && dove.parentNode !== c.layer) {
          var sopra = dove.parentNode;
          if (sopra.localName === 'tuplet') { if (!fuori) break; }
          else if (sopra.localName === 'beam') { if (parseInt(dur, 10) >= 8 && !(fuori && su(sopra, 'tuplet'))) break; }
          else break;
          dove = sopra;
        }
        dove.parentNode.insertBefore(nuovo, dove.nextSibling);
      }
      if (!pausa) { nuovo.__alt = null; sistemaAlt(doc, c, nuovo, [nuovo.getAttribute('pname') + nuovo.getAttribute('oct')]); }
      corr.id = nid;
    });
  }
  function corrNotaSopra() {
    corrMod(function (doc, c) {
      var n = c.el; if (n.localName !== 'note') return false;
      var ch = c.tgt;
      if (ch === n) {
        // la nota diventa un accordo: durata e gamba passano all'accordo
        ch = doc.createElementNS(c.ns, 'chord'); ch.setAttribute('xml:id', nuovoId('c'));
        Array.prototype.slice.call(n.attributes).forEach(function (a) { if (/^(dur|dots|stem\.|grace)/.test(a.name)) { ch.setAttribute(a.name, a.value); n.removeAttribute(a.name); } });
        n.parentNode.replaceChild(ch, n); ch.appendChild(n);
      }
      // una terza sopra la nota più alta
      var note = elFigli(ch).filter(eNota), top = note[0];
      note.forEach(function (k) { if (altezza(k) > altezza(top)) top = k; });
      var i = LETT.indexOf(top.getAttribute('pname')) + 2, o = parseInt(top.getAttribute('oct'), 10);
      if (i > 6) { i -= 7; o++; }
      if (o > 7) return false;
      var nuovo = doc.createElementNS(c.ns, 'note'), nid = nuovoId('n');
      nuovo.setAttribute('xml:id', nid); nuovo.setAttribute('pname', LETT[i]); nuovo.setAttribute('oct', String(o));
      ch.appendChild(nuovo);
      nuovo.__alt = null;
      sistemaAlt(doc, c, nuovo, [LETT[i] + o]);
      corr.id = nid;
    });
  }
  function annullaUltima() {
    if (!view.storia || !view.storia.length) return App.toast('Niente da annullare');
    var u = view.storia.pop();
    if (u.sil) { sillabeMetti(u.sil.n, u.sil.prima, false); return; }       // sillabe di un'altra strofa
    cur.mei = u.mei;
    if (cur.rigo) { cur.tono = rigoTono(cur.mei, cur.rigo.semitoni); if (!corr.id && u.scelta) corr.id = u.scelta; }
    if (corr.id || corr.tolto) corr.id = u.scelta || corr.id;      // torna scelta la figura che era scelta prima di quella modifica
    corr.tolto = null;
    saveCur({ mei: cur.mei, modificato: true });
    var a = $('#spArea'), top = a.scrollTop;
    renderScoreArea();
    a.scrollTop = top;
    corrBarra();
    if (accScelto()) accVedi();
    if (cur.rigo) { corrEvidenzia(); rigoInfo(); }
  }
  // --- gruppi irregolari: terzine, sestine e simili. Nello spartito sono <tuplet num numbase>: le figure dentro sono
  // scritte col loro valore e tutte insieme durano numbase/num di quanto sono scritte (3 ottavi nel tempo di 2).
  // Ascolto, stampa ed esportazione li leggono dallo spartito: qui si mettono, si cambiano e si tolgono.
  var GRUPPI = [[2, 3, 'duina'], [3, 2, 'terzina'], [4, 3, 'quartina'], [5, 4, 'quintina'], [6, 4, 'sestina'], [7, 4, 'settimina'], [9, 8, 'gruppo da 9'], [11, 8, 'gruppo da 11'], [13, 8, 'gruppo da 13']];
  var VALORI = { '1': '4/4', '2': '2/4', '4': '1/4', '8': '1/8', '16': '1/16', '32': '1/32', '64': '1/64' };
  function gruppoNome(n) { var g = GRUPPI.filter(function (x) { return x[0] === n; })[0]; return g ? g[2] : 'gruppo da ' + n; }
  function gruppoTempo(n) { var g = GRUPPI.filter(function (x) { return x[0] === n; })[0]; if (g) return g[1]; var b = 1; while (b * 2 < n) b *= 2; return b; }
  function gruppoNumeri(t) { return { n: parseInt(t.getAttribute('num'), 10) || 3, m: parseInt(t.getAttribute('numbase'), 10) || 2 }; }
  function valoreDi(q) {
    // la figura senza punto che dura q quarti (da 4/4 a 1/64), se c'è
    var d = 4 / q, r = Math.round(d);
    return q > 0 && Math.abs(d - r) < 1e-6 && VALORI[String(r)] ? String(r) : null;
  }
  function frazione(q) {
    // una durata in quarti detta come sui pulsanti delle figure: 1/4, 3/8, 2/4...
    for (var den = 4; den <= 64; den *= 2) { var n = q * den / 4; if (n > 0 && Math.abs(n - Math.round(n)) < 1e-6) return Math.round(n) + '/' + den; }
    return numIt(q) + ' quarti';
  }
  function elDopo(k) { for (k = k.nextSibling; k && k.nodeType !== 1; k = k.nextSibling); return k; }
  function soloTravi(f, ly) { for (var p = f.parentNode; p && p !== ly; p = p.parentNode) if (p.localName !== 'beam') return false; return true; }
  function eFigura(k) { return k.localName === 'note' || k.localName === 'chord' || k.localName === 'rest'; }
  function gruppoCandidati(c, n) {
    // i gruppi da n che si possono fare con le figure già scritte, dalla figura scelta in avanti: quelle prese devono
    // valere n volte una figura semplice (tre ottavi, ma anche un quarto e un ottavo, per una terzina di ottavi)
    var tutte = figureDi(c.layer), i = tutte.indexOf(c.tgt), r = [], tot = 0, fig = [], vere = 0;
    for (var j = i; i >= 0 && j < tutte.length; j++) {
      var f = tutte[j];
      if (!eFigura(f) || su(f, 'tuplet') || !soloTravi(f, c.layer)) break;
      fig.push(f);
      var q = quartiDi(f); if (!q) continue;                 // un abbellimento entra nel gruppo ma non conta
      tot += q; vere++;
      if (vere >= 2 && valoreDi(tot / n)) r.push({ fig: fig.slice(), vere: vere, tot: tot });
    }
    return r;
  }
  function gruppoScelto(cand, n) {
    // di solito si vogliono n figure; se non ci sono, il gruppo più corto
    for (var i = 0; i < cand.length; i++) if (cand[i].vere === n) return i;
    return cand.length ? 0 : -1;
  }
  function nuovoGruppo(doc, c, n, m) {
    var t = doc.createElementNS(c.ns, 'tuplet');
    t.setAttribute('xml:id', nuovoId('t')); t.setAttribute('num', String(n)); t.setAttribute('numbase', String(m));
    return t;
  }
  function nuovaTrave(doc, c) { var b = doc.createElementNS(c.ns, 'beam'); b.setAttribute('xml:id', nuovoId('b')); return b; }
  function gruppoRaggruppa(doc, c, fig, n, m) {
    var ly = c.layer;
    function dentro(k) { return fig.indexOf(k) >= 0 || fig.some(function (f) { return k.contains(f); }); }
    // una trave che tiene insieme figure del gruppo e figure fuori si scioglie; dopo, i pezzi rimasti fuori tornano sotto una trave
    var sciolte = [], liberi = [];
    fig.forEach(function (f) {
      for (var p = f.parentNode; p && p !== ly; p = p.parentNode) {
        if (sciolte.indexOf(p) < 0 && figureDi(p).some(function (k) { return fig.indexOf(k) < 0; })) sciolte.push(p);
      }
    });
    sciolte.forEach(function (b) {
      var p = b.parentNode;
      elFigli(b).forEach(function (k) { p.insertBefore(k, b); if (!dentro(k) && liberi.indexOf(k) < 0) liberi.push(k); });
      p.removeChild(b);
    });
    function cima(f) { while (f.parentNode !== ly) f = f.parentNode; return f; }
    var primo = cima(fig[0]), ultimo = cima(fig[fig.length - 1]), t = nuovoGruppo(doc, c, n, m);
    ly.insertBefore(t, primo);
    for (var k = primo, fine = false; k && !fine;) { var nx = k.nextSibling; fine = k === ultimo; t.appendChild(k); k = nx; }
    // le figure uscite da una trave tornano sotto una trave, dentro il gruppo e fuori
    function trave(run) {
      if (run.length < 2 || !run.every(corta) || run.filter(conGamba).length < 2) return;
      var nb = nuovaTrave(doc, c);
      run[0].parentNode.insertBefore(nb, run[0]);
      run.forEach(function (x) { nb.appendChild(x); });
    }
    var kids = elFigli(t);
    if (sciolte.length && kids.every(eFigura)) trave(kids);
    var run = [];
    liberi.forEach(function (x) {
      if (run.length && elDopo(run[run.length - 1]) !== x) { trave(run); run = []; }
      run.push(x);
    });
    trave(run);
  }
  function gruppoDividi(doc, c, n, m) {
    // al posto della figura scelta, n figure uguali che tutte insieme durano come lei
    var e = c.tgt, dur = eFigura(e) && !su(e, 'tuplet') ? valoreDi(quartiDi(e) / m) : null;
    if (!dur) return false;
    var par = e.parentNode, t = nuovoGruppo(doc, c, n, m), dove = t;
    par.insertBefore(t, e);
    if (e.localName !== 'rest' && parseInt(dur, 10) >= 8 && !su(par, 'beam')) { dove = nuovaTrave(doc, c); t.appendChild(dove); }
    e.setAttribute('dur', dur); e.removeAttribute('dots');
    Array.prototype.slice.call(e.attributes).forEach(function (a) { if (/^dur\./.test(a.name)) e.removeAttribute(a.name); });
    dove.appendChild(e);
    function copiaNota(n0) {
      // la stessa altezza e lo stesso suono: l'alterazione scritta sulla prima vale per tutta la misura
      var k = doc.createElementNS(c.ns, 'note');
      k.setAttribute('xml:id', nuovoId('n')); k.setAttribute('pname', n0.getAttribute('pname')); k.setAttribute('oct', n0.getAttribute('oct'));
      altMetti(k, altInfo(n0).alt, false);
      return k;
    }
    function noteDi(x) { return x.localName === 'chord' ? elFigli(x).filter(eNota) : (x.localName === 'note' ? [x] : []); }
    var ultima = e;
    for (var i = 1; i < n; i++) {
      var k;
      if (e.localName === 'note') k = copiaNota(e);
      else { k = doc.createElementNS(c.ns, e.localName); k.setAttribute('xml:id', nuovoId(e.localName === 'chord' ? 'c' : 'r')); noteDi(e).forEach(function (x) { k.appendChild(copiaNota(x)); }); }
      k.setAttribute('dur', dur);
      if (e.getAttribute('stem.dir')) k.setAttribute('stem.dir', e.getAttribute('stem.dir'));
      dove.appendChild(k); ultima = k;
    }
    // la legatura di valore che partiva dalla nota ora parte dall'ultima del gruppo; quella di portamento che ci arrivava finisce lì
    var ultime = noteDi(ultima);
    noteDi(e).forEach(function (x, j) {
      var id = x.getAttribute('xml:id'), u = ultime[j]; if (!u) return;
      rifDi(doc, id).forEach(function (r) {
        if (r.localName === 'tie' && r.getAttribute('startid') === '#' + id) r.setAttribute('startid', '#' + u.getAttribute('xml:id'));
        else if (r.localName === 'slur' && r.getAttribute('endid') === '#' + id) r.setAttribute('endid', '#' + u.getAttribute('xml:id'));
      });
      var ta = x.getAttribute('tie');
      if (ta === 'i') { x.removeAttribute('tie'); u.setAttribute('tie', 'i'); }
      else if (ta === 'm') { x.setAttribute('tie', 't'); u.setAttribute('tie', 'i'); }
    });
    if (e.localName === 'chord') {
      var cid = e.getAttribute('xml:id');
      rifDi(doc, cid).forEach(function (r) { if (r.localName === 'slur' && r.getAttribute('endid') === '#' + cid) r.setAttribute('endid', '#' + ultima.getAttribute('xml:id')); });
    }
  }
  function gruppoTogli(doc, c) {
    // le figure restano, scritte come sono: tornano a durare quanto valgono
    var t = su(c.tgt, 'tuplet'); if (!t) return false;
    var p = t.parentNode, inTrave = !!su(p, 'beam');
    elFigli(t).forEach(function (k) {
      if (inTrave && k.localName === 'beam') elFigli(k).forEach(function (x) { p.insertBefore(x, t); });
      else p.insertBefore(k, t);
    });
    rifDi(doc, t.getAttribute('xml:id')).forEach(function (r) { r.parentNode.removeChild(r); });
    p.removeChild(t);
  }
  function gruppoDialog() {
    if (!corr.id || !cur.mei) return;
    var doc = parseMei(), c = corrCtx(doc, corr.id); if (!c) return App.toast('Nota non trovata');
    var e = c.tgt;
    if (!eFigura(e)) return App.toast('Prima dai una durata a questa pausa');
    var t = su(e, 'tuplet'), era = t ? gruppoNumeri(t) : null, pausa = e.localName === 'rest', questa = pausa ? 'questa pausa' : 'questa nota';
    var n = era ? era.n : 3, m = era ? era.m : 2, cosa = null, ki = -1, cand = [], va = false;
    var prima = durataDi(c.layer), metro = metroDi(doc, c.meas, c.staff), D = quartiDi(e), scritto = t ? durataDi(t) : 0;
    var p = App.modal('<h3>Gruppo irregolare</h3>' +
      (t ? '<p class="grst">' + esc(questa.charAt(0).toUpperCase() + questa.slice(1)) + ' \u00e8 in un gruppo: <b>' + esc(gruppoNome(era.n)) + '</b>, ' + era.n + ' nel tempo di ' + era.m + '.</p>' : '') +
      '<div class="grl">Quante note nel gruppo</div>' +
      '<div class="cpad" id="grN">' + GRUPPI.map(function (g) { return '<button class="ck" data-n="' + g[0] + '" title="' + esc(g[2]) + '">' + g[0] + '</button>'; }).join('') + '</div>' +
      '<div class="grm"><span>nel tempo di</span><button class="ck" id="grMeno" title="Una di meno">\u2212</button><b id="grM"></b><button class="ck" id="grPiu" title="Una di pi\u00f9">+</button><span class="grnome" id="grNome"></span></div>' +
      (t ? '' : '<div class="grop" id="grOp"><button data-c="unisci"><b>Raggruppa le note gi\u00e0 scritte</b><span>da ' + esc(questa) + ' in avanti</span></button>' +
        '<button data-c="dividi"><b>Dividi ' + esc(questa) + '</b><span id="grDivS"></span></button></div>' +
        '<div class="grm hidden" id="grK"><span>Figure da prendere</span><button class="ck" id="grKMeno" title="Meno figure">\u2212</button><b id="grKN"></b><button class="ck" id="grKPiu" title="Pi\u00f9 figure">+</button></div>') +
      '<p class="grd" id="grD"></p>' +
      '<div class="btns">' + (t ? '<button class="btn danger" data-a="togli">Togli il gruppo</button>' : '') + '<button class="btn" data-a="no">Annulla</button><button class="btn pri" data-a="ok">OK</button></div>', { center: true });
    function misura(dopo) {
      if (!metro || Math.abs(dopo - prima) < 1e-6) return '';
      return ' La misura passa da ' + numIt(prima) + ' a ' + numIt(dopo) + ' quarti' + (Math.abs(dopo - metro) < 1e-6 ? ': giusta.' : ': il tempo ne chiede ' + numIt(metro) + '.');
    }
    function mostra() {
      var txt = '';
      $$('#grN button', p).forEach(function (b) { b.classList.toggle('on', parseInt(b.dataset.n, 10) === n); });
      $('#grM', p).textContent = String(m);
      $('#grNome', p).textContent = gruppoNome(n);
      va = true;
      if (t) {
        if (n === era.n && m === era.m) { va = false; txt = 'Per cambiarlo scegli altri numeri. Con \u00abTogli il gruppo\u00bb le note restano e tornano a durare quanto sono scritte.'; }
        else txt = 'Diventa: ' + gruppoNome(n) + ', ' + n + ' nel tempo di ' + m + '.' + misura(prima - scritto * era.m / era.n + scritto * m / n);
      } else {
        cand = gruppoCandidati(c, n);
        if (ki < 0 || ki >= cand.length) ki = gruppoScelto(cand, n);
        var dv = valoreDi(D / m);
        if (!cosa) cosa = cand.length && metro && prima > metro + 1e-6 ? 'unisci' : (dv ? 'dividi' : (cand.length ? 'unisci' : 'dividi'));
        $$('#grOp button', p).forEach(function (b) { b.classList.toggle('on', b.dataset.c === cosa); });
        $('#grDivS', p).textContent = 'in ' + n + (pausa ? ' pause' : ' note') + ' uguali';
        $('#grK', p).classList.toggle('hidden', !(cosa === 'unisci' && cand.length > 1));
        if (cosa === 'unisci') {
          if (!cand.length) { va = false; txt = 'Da ' + questa + ' in avanti non ci sono figure che facciano un gruppo da ' + n + ': servono, per esempio, ' + n + ' note uguali una dopo l\u2019altra.'; }
          else {
            var k = cand[ki], dura = k.tot * m / n;
            $('#grKN', p).textContent = String(k.fig.length);
            txt = 'Prende ' + k.fig.length + ' figure, da questa in avanti: sono scritte per ' + frazione(k.tot) + ' e dureranno ' + frazione(dura) + '.' + misura(prima - k.tot + dura);
          }
        } else if (!dv) { va = false; txt = 'Una figura da ' + frazione(D) + ' non si divide in ' + n + ' nel tempo di ' + m + '. Cambia il numero accanto a \u00abnel tempo di\u00bb, oppure dai prima un\u2019altra durata a ' + questa + '.'; }
        else txt = 'Al posto di ' + questa + ' da ' + frazione(D) + ' mette ' + n + (pausa ? ' pause' : ' note') + ' da ' + VALORI[dv] + ': insieme durano ' + frazione(D) + ', la misura non cambia.';
      }
      $('#grD', p).textContent = txt;
      var ok = p.querySelector('[data-a=ok]'); ok.disabled = !va; ok.classList.toggle('spento', !va);
    }
    $$('#grN button', p).forEach(function (b) { b.onclick = function () { n = parseInt(b.dataset.n, 10); m = gruppoTempo(n); ki = -1; mostra(); }; });
    function tempo(d) { var x = m + d; if (x === n) x += d; if (x >= 1 && x <= 16) { m = x; mostra(); } }
    $('#grMeno', p).onclick = function () { tempo(-1); };
    $('#grPiu', p).onclick = function () { tempo(1); };
    $$('#grOp button', p).forEach(function (b) { b.onclick = function () { cosa = b.dataset.c; mostra(); }; });
    if (!t) {
      $('#grKMeno', p).onclick = function () { if (ki > 0) { ki--; mostra(); } };
      $('#grKPiu', p).onclick = function () { if (ki < cand.length - 1) { ki++; mostra(); } };
    }
    p.querySelector('[data-a=no]').onclick = function () { App.closeModal(); };
    if (t) p.querySelector('[data-a=togli]').onclick = function () { App.closeModal(true); corrMod(gruppoTogli); };
    p.querySelector('[data-a=ok]').onclick = function () {
      if (!va) return;
      App.closeModal(true);
      if (t) corrMod(function (d2, c2) { var t2 = su(c2.tgt, 'tuplet'); if (!t2) return false; t2.setAttribute('num', String(n)); t2.setAttribute('numbase', String(m)); });
      else if (cosa === 'unisci') {
        var quante = cand[ki].fig.length;
        corrMod(function (d2, c2) {
          var k2 = gruppoCandidati(c2, n).filter(function (x) { return x.fig.length === quante; })[0];
          if (!k2) return false;
          gruppoRaggruppa(d2, c2, k2.fig, n, m);
        });
      } else corrMod(function (d2, c2) { return gruppoDividi(d2, c2, n, m); });
    };
    mostra();
  }
  // --- la barra della correzione
  function docVista() { if (!view.docV) view.docV = new DOMParser().parseFromString(suono.mei || '<x/>', 'application/xml'); return view.docV; }
  function corrNome() {
    // come si chiama la figura scelta, nella tonalità che si vede
    var e = byId(docVista(), corr.id); if (!e) return '';
    var de = e.localName === 'note' && e.parentNode.localName === 'chord' ? e.parentNode : e;
    var dn = VALORI[de.getAttribute('dur')], tg = su(de, 'tuplet');
    var dt = (dn ? ' da ' + dn + (parseInt(de.getAttribute('dots') || '0', 10) ? ' col punto' : '') : '') + (tg ? ' in ' + gruppoNome(gruppoNumeri(tg).n) : '');
    if (e.localName !== 'note') return 'Pausa' + (e.localName === 'mRest' ? ' di tutta la misura' : dt);
    var pn = (e.getAttribute('pname') || '').toUpperCase();
    var segno = { '1': '\u266f', '-1': '\u266d', '2': '\u266f\u266f', '-2': '\u266d\u266d' }[altInfo(e).alt] || '';
    return (notazione() === 'en' ? pn : (IT[pn] || pn)) + segno + dt;
  }
  function rifaiSeAltezza() { var a = $('#spArea'); if (a && bookMode() && Math.abs(a.clientHeight - lastH) > 30) renderScoreArea(); }
  function corrEvidenzia() {
    $$('#spScore .scelta').forEach(function (e) { e.classList.remove('scelta'); });
    if (!corr.id || !view.edit) return;
    var e = document.querySelector('#spScore [data-id="' + corr.id + '"]');
    if (e) e.classList.add('scelta');
  }
  function corrScegli(id) { corr.id = id; corr.porta = null; corr.tolto = null; corrBarra(); corrEvidenzia(); }
  function corrChiudi() {
    corr.id = null; corr.porta = null; corr.tolto = null;
    var b = $('#spCorr'); if (b) { b.classList.add('hidden'); b.innerHTML = ''; }
    var hh = $('#spHint'); if (hh) hh.classList.remove('conbarra');
    $$('#spScore .scelta').forEach(function (e) { e.classList.remove('scelta'); });
    rifaiSeAltezza();
  }
  // i simboli dei pulsanti (disegnati qui: i caratteri musicali non ci sono su tutti gli apparecchi)
  var ICO_C = {
    d1: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18.8 13C18.8 15.49 15.76 17.5 12 17.5C8.24 17.5 5.2 15.49 5.2 13C5.2 10.51 8.24 8.5 12 8.5C15.76 8.5 18.8 10.51 18.8 13ZM14.91 11.45C14.01 9.74 11.97 9.05 10.36 9.91C8.75 10.77 8.18 12.84 9.09 14.55C9.99 16.26 12.03 16.95 13.64 16.09C15.25 15.23 15.82 13.16 14.91 11.45Z"/></svg>',
    d2: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13.93 16.55C14.6 18.06 13.39 20.07 11.22 21.04C9.05 22.01 6.75 21.56 6.07 20.05C5.4 18.54 6.61 16.53 8.78 15.56C10.95 14.59 13.25 15.04 13.93 16.55ZM12.8 16.55C12.37 15.87 10.78 16.1 9.23 17.07C7.69 18.04 6.78 19.37 7.2 20.05C7.63 20.73 9.22 20.5 10.77 19.53C12.31 18.56 13.22 17.23 12.8 16.55ZM12.98 3.50h1.25V17.30h-1.25Z"/></svg>',
    d4: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13.93 16.55C14.6 18.06 13.39 20.07 11.22 21.04C9.05 22.01 6.75 21.56 6.07 20.05C5.4 18.54 6.61 16.53 8.78 15.56C10.95 14.59 13.25 15.04 13.93 16.55ZM12.98 3.50h1.25V17.30h-1.25Z"/></svg>',
    d8: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13.43 16.55C14.1 18.06 12.89 20.07 10.72 21.04C8.55 22.01 6.25 21.56 5.57 20.05C4.9 18.54 6.11 16.53 8.28 15.56C10.45 14.59 12.75 15.04 13.43 16.55ZM12.48 3.50h1.25V17.30h-1.25ZM13.73 3.50c.2 3.1 4.9 4 3.7 9.4c-.2-2.5-1.8-3.6-3.7-4.1Z"/></svg>',
    d16: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13.43 16.55C14.1 18.06 12.89 20.07 10.72 21.04C8.55 22.01 6.25 21.56 5.57 20.05C4.9 18.54 6.11 16.53 8.28 15.56C10.45 14.59 12.75 15.04 13.43 16.55ZM12.48 3.50h1.25V17.30h-1.25ZM13.73 3.50c.2 3.1 4.9 4 3.7 9.4c-.2-2.5-1.8-3.6-3.7-4.1ZM13.73 7.60c.2 3.1 4.9 4 3.7 9.4c-.2-2.5-1.8-3.6-3.7-4.1Z"/></svg>',
    punto: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12.43 16.55C13.1 18.06 11.89 20.07 9.72 21.04C7.55 22.01 5.25 21.56 4.57 20.05C3.9 18.54 5.11 16.53 7.28 15.56C9.45 14.59 11.75 15.04 12.43 16.55ZM11.48 3.50h1.25V17.30h-1.25ZM19.2 17.6C19.2 18.54 18.44 19.3 17.5 19.3C16.56 19.3 15.8 18.54 15.8 17.6C15.8 16.66 16.56 15.9 17.5 15.9C18.44 15.9 19.2 16.66 19.2 17.6Z"/></svg>',
    gruppo: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 9V4.2h6.2v1.4H3.9V9ZM21.5 9V4.2h-6.2v1.4h4.8V9ZM7.75 18.78C8.22 19.84 7.37 21.24 5.85 21.92C4.34 22.59 2.72 22.28 2.25 21.22C1.78 20.16 2.63 18.76 4.15 18.08C5.66 17.41 7.28 17.72 7.75 18.78ZM14.75 18.78C15.22 19.84 14.37 21.24 12.85 21.92C11.34 22.59 9.72 22.28 9.25 21.22C8.78 20.16 9.63 18.76 11.15 18.08C12.66 17.41 14.28 17.72 14.75 18.78ZM21.75 18.78C22.22 19.84 21.37 21.24 19.85 21.92C18.34 22.59 16.72 22.28 16.25 21.22C15.78 20.16 16.63 18.76 18.15 18.08C19.66 17.41 21.28 17.72 21.75 18.78Z"/><text x="12" y="9.3" text-anchor="middle" font-size="9.5" font-weight="700" font-style="italic" font-family="Georgia, serif">3</text></svg>',
    inPausa: '<svg viewBox="0 0 36 24" class="l" aria-hidden="true"><path d="M8.34 16.81C8.91 18.1 7.88 19.81 6.04 20.63C4.19 21.45 2.23 21.07 1.66 19.79C1.09 18.5 2.12 16.79 3.96 15.97C5.81 15.15 7.77 15.53 8.34 16.81ZM7.44 4.20h1.25V17.45h-1.25ZM13.6 11h5.6V8.2l4.4 3.8-4.4 3.8V13h-5.6Z"/><path transform="translate(17.6 0)" d="M9.2 2.6L15 9.2L12.4 12.4L15.4 16.4C13.2 15.4 11.2 15.7 10.8 17.1C10.5 18.5 11.4 19.9 12.9 21.4C9.6 20.5 7.6 18.4 8 16.5C8.3 15.1 9.7 14.6 11.2 14.9L7.9 11.6L11.8 8L8.4 3.5Z"/></svg>',
    inNota: '<svg viewBox="0 0 36 24" class="l" aria-hidden="true"><path d="M13.6 11h5.6V8.2l4.4 3.8-4.4 3.8V13h-5.6ZM31.74 16.81C32.31 18.1 31.28 19.81 29.44 20.63C27.59 21.45 25.63 21.07 25.06 19.79C24.49 18.5 25.52 16.79 27.36 15.97C29.21 15.15 31.17 15.53 31.74 16.81ZM30.84 4.20h1.25V17.45h-1.25Z"/><path transform="translate(-5.6 0)" d="M9.2 2.6L15 9.2L12.4 12.4L15.4 16.4C13.2 15.4 11.2 15.7 10.8 17.1C10.5 18.5 11.4 19.9 12.9 21.4C9.6 20.5 7.6 18.4 8 16.5C8.3 15.1 9.7 14.6 11.2 14.9L7.9 11.6L11.8 8L8.4 3.5Z"/></svg>',
    menoS: '<svg viewBox="0 0 30 24" class="l" aria-hidden="true"><path d="M1 11h8.4v2H1ZM21.93 17.25C22.6 18.76 21.39 20.77 19.22 21.74C17.05 22.71 14.75 22.26 14.07 20.75C13.4 19.24 14.61 17.23 16.78 16.26C18.95 15.29 21.25 15.74 21.93 17.25ZM21.93 10.65C22.6 12.16 21.39 14.17 19.22 15.14C17.05 16.11 14.75 15.66 14.07 14.15C13.4 12.64 14.61 10.63 16.78 9.66C18.95 8.69 21.25 9.14 21.93 10.65ZM20.98 2.50h1.25V18.00h-1.25Z"/></svg>',
    togli: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.2 3h5.6l.9 1.8H20v2H4v-2h4.3ZM5.6 8.4h12.8l-.9 11.3c-.1 1-.9 1.8-2 1.8h-7c-1.1 0-1.9-.8-2-1.8ZM9.3 11v7.6h1.5V11ZM13.2 11v7.6h1.5V11Z"/></svg>',
    piuN: '<svg viewBox="0 0 30 24" class="l" aria-hidden="true"><path d="M4.2 8h2v3.2h3.2v2H6.2v3.2h-2v-3.2H1v-2h3.2ZM21.93 16.55C22.6 18.06 21.39 20.07 19.22 21.04C17.05 22.01 14.75 21.56 14.07 20.05C13.4 18.54 14.61 16.53 16.78 15.56C18.95 14.59 21.25 15.04 21.93 16.55ZM20.98 3.50h1.25V17.30h-1.25Z"/></svg>',
    piuP: '<svg viewBox="0 0 30 24" class="l" aria-hidden="true"><path d="M4.2 8h2v3.2h3.2v2H6.2v3.2h-2v-3.2H1v-2h3.2Z"/><path transform="translate(8.5 0)" d="M9.2 2.6L15 9.2L12.4 12.4L15.4 16.4C13.2 15.4 11.2 15.7 10.8 17.1C10.5 18.5 11.4 19.9 12.9 21.4C9.6 20.5 7.6 18.4 8 16.5C8.3 15.1 9.7 14.6 11.2 14.9L7.9 11.6L11.8 8L8.4 3.5Z"/></svg>',
    piuS: '<svg viewBox="0 0 30 24" class="l" aria-hidden="true"><path d="M4.2 8h2v3.2h3.2v2H6.2v3.2h-2v-3.2H1v-2h3.2ZM21.93 17.25C22.6 18.76 21.39 20.77 19.22 21.74C17.05 22.71 14.75 22.26 14.07 20.75C13.4 19.24 14.61 17.23 16.78 16.26C18.95 15.29 21.25 15.74 21.93 17.25ZM21.93 10.65C22.6 12.16 21.39 14.17 19.22 15.14C17.05 16.11 14.75 15.66 14.07 14.15C13.4 12.64 14.61 10.63 16.78 9.66C18.95 8.69 21.25 9.14 21.93 10.65ZM20.98 2.50h1.25V18.00h-1.25Z"/></svg>',
    lega: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.14 12.6C8.68 13.81 7.71 15.42 5.98 16.19C4.24 16.97 2.4 16.61 1.86 15.4C1.32 14.19 2.29 12.58 4.02 11.81C5.76 11.03 7.6 11.39 8.14 12.6ZM7.26 3.00h1.25V13.20h-1.25ZM19.64 12.6C20.18 13.81 19.21 15.42 17.48 16.19C15.74 16.97 13.9 16.61 13.36 15.4C12.82 14.19 13.79 12.58 15.52 11.81C17.26 11.03 19.1 11.39 19.64 12.6ZM18.76 3.00h1.25V13.20h-1.25ZM4 18.6c4.2 4.4 9.3 4.4 13.5 0c-4.2 2.6-9.3 2.6-13.5 0Z"/></svg>',
    porta: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.82 17.17C8.37 18.41 7.38 20.06 5.6 20.85C3.82 21.64 1.93 21.28 1.38 20.03C0.83 18.79 1.82 17.14 3.6 16.35C5.38 15.56 7.27 15.92 7.82 17.17ZM15.22 13.57C15.77 14.81 14.78 16.46 13 17.25C11.22 18.04 9.33 17.68 8.78 16.43C8.23 15.19 9.22 13.54 11 12.75C12.78 11.96 14.67 12.32 15.22 13.57ZM22.62 17.17C23.17 18.41 22.18 20.06 20.4 20.85C18.62 21.64 16.73 21.28 16.18 20.03C15.63 18.79 16.62 17.14 18.4 16.35C20.18 15.56 22.07 15.92 22.62 17.17ZM2.4 11.6C7.6 3.2 16.4 3.2 21.6 11.6C16.2 5.9 7.8 5.9 2.4 11.6Z"/></svg>',
    annulla: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.4 6.4V2.6L2.8 8.4l6.6 5.8v-3.9h4.3c2 0 3.5 1.5 3.5 3.4s-1.5 3.4-3.5 3.4H7.6v3.1h6.1c3.7 0 6.6-2.9 6.6-6.5s-2.9-6.5-6.6-6.5Z"/></svg>',
    altro: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 15.4C3 10.3 7 6.2 12 6.2s9 4.1 9 9.2h-1.8c0-4.1-3.2-7.4-7.2-7.4s-7.2 3.3-7.2 7.4ZM13.8 14.6C13.8 15.59 12.99 16.4 12 16.4C11.01 16.4 10.2 15.59 10.2 14.6C10.2 13.61 11.01 12.8 12 12.8C12.99 12.8 13.8 13.61 13.8 14.6Z"/></svg>',
    ascolta: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h2.2v14H4ZM9 5v14l11-7Z"/></svg>',
    accSx: '<svg viewBox="0 0 34 24" class="l" aria-hidden="true"><path d="M11.5 5.5v13L2.5 12Z"/><path transform="translate(12.5 0)" d="M13.93 16.55C14.6 18.06 13.39 20.07 11.22 21.04C9.05 22.01 6.75 21.56 6.07 20.05C5.4 18.54 6.61 16.53 8.78 15.56C10.95 14.59 13.25 15.04 13.93 16.55ZM12.98 3.50h1.25V17.30h-1.25Z"/></svg>',
    accDx: '<svg viewBox="0 0 34 24" class="l" aria-hidden="true"><path transform="translate(-1 0)" d="M13.93 16.55C14.6 18.06 13.39 20.07 11.22 21.04C9.05 22.01 6.75 21.56 6.07 20.05C5.4 18.54 6.61 16.53 8.78 15.56C10.95 14.59 13.25 15.04 13.93 16.55ZM12.98 3.50h1.25V17.30h-1.25Z"/><path d="M22.5 5.5v13L31.5 12Z"/></svg>'
  };
  // tenendo premuto un pulsante esce il suo nome (col dito non c'è il suggerimento del mouse) e il pulsante non scatta
  function tieniPremuto(box) {
    var tm = null, tb = null, bolla = null, lungo = false, x0 = 0, y0 = 0;
    function via() { if (tb) { clearTimeout(tb); tb = null; } if (bolla && bolla.parentNode) bolla.parentNode.removeChild(bolla); bolla = null; }
    function ferma() { if (tm) { clearTimeout(tm); tm = null; } }
    function pulsante(ev) { var bt = ev.target && ev.target.closest ? ev.target.closest('button[title]') : null; return bt && box.contains(bt) ? bt : null; }
    function nome(bt) {
      ferma();
      if (bolla || !document.body.contains(bt)) return;
      lungo = true;
      bolla = document.createElement('div'); bolla.className = 'nomebolla'; bolla.textContent = bt.getAttribute('title');
      document.body.appendChild(bolla);
      // sopra il pulsante, perché sotto c'è il dito; sotto solo se sopra non c'è posto
      var r = bt.getBoundingClientRect(), w = bolla.offsetWidth, h = bolla.offsetHeight;
      bolla.style.left = Math.max(6, Math.min(window.innerWidth - w - 6, r.left + r.width / 2 - w / 2)) + 'px';
      bolla.style.top = (r.top - h - 8 >= 4 ? r.top - h - 8 : r.bottom + 8) + 'px';
      tb = setTimeout(via, 3000);
    }
    box.addEventListener('pointerdown', function (ev) {
      var bt = pulsante(ev);
      ferma(); via(); lungo = false;
      if (!bt || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
      x0 = ev.clientX; y0 = ev.clientY;
      tm = setTimeout(function () { tm = null; nome(bt); }, 500);
    });
    box.addEventListener('pointermove', function (ev) { if (tm && Math.abs(ev.clientX - x0) + Math.abs(ev.clientY - y0) > 14) ferma(); });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (n) { box.addEventListener(n, ferma); });
    box.addEventListener('click', function (ev) { if (lungo) { lungo = false; ev.stopPropagation(); ev.preventDefault(); } }, true);
    // il tocco lungo riconosciuto dal sistema e il tasto destro del mouse: al posto del menu del browser esce il nome
    box.addEventListener('contextmenu', function (ev) { var bt = pulsante(ev); if (bt) { ev.preventDefault(); nome(bt); } });
  }
  function corrBarra() {
    var b = $('#spCorr'); if (!b) return;
    var hh = $('#spHint');
    function bt(id, txt, tit, cls) { return '<button class="sb' + (cls ? ' ' + cls : '') + '" id="' + id + '" title="' + esc(tit) + '" aria-label="' + esc(tit) + '">' + txt + '</button>'; }
    if (view.edit && cur && cur.mei && (accScelto() || (!corr.id && corr.tolto))) {       // un accordo, o l'accordo appena tolto
      if (!b.__tieni) { b.__tieni = true; tieniPremuto(b); }
      if (hh) hh.classList.add('conbarra');
      b.classList.remove('hidden');
      if (corr.id) { corr.tolto = null; accBarra(b, bt); }
      else {
        b.innerHTML = '<b class="cn" id="coNome"></b>' + bt('coAnn', ICO_C.annulla + '<span>Rimettilo</span>', 'Rimette l\u2019accordo tolto', 'ic tx') + '<button class="sb sx" id="coX" title="Chiudi">\u2715</button>';
        $('#coNome').textContent = 'Accordo ' + corr.tolto + ' tolto';
        $('#coAnn').onclick = annullaUltima; $('#coX').onclick = corrChiudi;
      }
      rifaiSeAltezza();
      return;
    }
    var c = (corr.id && view.edit && cur && cur.mei) ? corrCtx(parseMei(), corr.id) : null;
    if (!c) { corr.id = null; b.classList.add('hidden'); b.innerHTML = ''; if (hh) hh.classList.remove('conbarra'); return; }
    if (hh) hh.classList.add('conbarra');
    var nota = c.el.localName === 'note', d = c.tgt.getAttribute('dur') || '', punto = parseInt(c.tgt.getAttribute('dots') || '0', 10) > 0;
    var docB = c.el.ownerDocument, legata = nota && legaDa(docB, corr.id).length > 0, archi = nota ? archiDi(docB, c) : { da: [], a: [] }, conArco = archi.da.length + archi.a.length > 0;
    if (!nota) corr.porta = null;
    var grp = su(c.tgt, 'tuplet'), conGruppo = eFigura(c.tgt);
    if (!b.__tieni) { b.__tieni = true; tieniPremuto(b); }
    b.classList.remove('hidden');
    b.innerHTML = '<b class="cn" id="coNome"></b>' +
      (nota ? '<span class="sgrp">' + bt('coSu', '\u25b2', 'Una posizione pi\u00f9 su') + bt('coGiu', '\u25bc', 'Una posizione pi\u00f9 gi\u00f9') + bt('coDie', '\u266f', 'Mezzo tono pi\u00f9 su (diesis)') + bt('coBem', '\u266d', 'Mezzo tono pi\u00f9 gi\u00f9 (bemolle)') + '</span>' : '') +
      '<span class="sgrp dur">' + DURATE.map(function (x) { var tt = esc(x[1] + ': ' + x[2]); return '<button class="sb ic' + (x[0] === d ? ' on' : '') + '" data-d="' + x[0] + '" title="' + tt + '" aria-label="' + tt + '">' + ICO_C['d' + x[0]] + '</button>'; }).join('') +
      bt('coPunto', ICO_C.punto, 'Col punto: dura la met\u00e0 in pi\u00f9', 'ic' + (punto ? ' on' : '')) +
      (conGruppo ? bt('coGruppo', ICO_C.gruppo, grp ? 'Questa figura \u00e8 in un gruppo irregolare (' + gruppoNome(gruppoNumeri(grp).n) + '): cambialo o toglilo' : 'Gruppo irregolare: terzina, sestina e simili', 'ic' + (grp ? ' on' : '')) : '') + '</span>' +
      '<span class="sgrp">' + (nota ? (c.tgt !== c.el ? bt('coPausa', ICO_C.menoS, 'Toglie questa nota dall\u2019accordo', 'ic') : bt('coPausa', ICO_C.inPausa, 'Pausa: al posto della nota mette una pausa della stessa durata', 'ic')) : bt('coNota', ICO_C.inNota, 'Nota: al posto della pausa mette una nota', 'ic')) +
      bt('coTogli', ICO_C.togli, 'Togli: la toglie del tutto, la misura si accorcia', 'ic') + '</span>' +
      '<span class="sgrp">' + bt('coPiuN', ICO_C.piuN, 'Aggiunge una nota subito dopo', 'ic') + bt('coPiuP', ICO_C.piuP, 'Aggiunge una pausa subito dopo', 'ic') + (nota ? bt('coPiuS', ICO_C.piuS, 'Aggiunge una nota sopra (accordo di note)', 'ic') : '') + '</span>' +
      (nota ? '<span class="sgrp">' + bt('coLega', ICO_C.lega, legata ? 'Toglie la legatura di valore che parte da questa nota' : 'Legatura di valore: unisce questa nota alla nota uguale che viene dopo, cos\u00ec suonano come una nota sola', 'ic' + (legata ? ' on' : '')) +
        bt('coPorta', ICO_C.porta, corr.porta ? 'Annulla: non mettere il portamento' : (conArco ? 'Toglie la legatura di portamento di questa nota' : 'Legatura di portamento: premi qui, poi tocca l\u2019ultima nota da prendere sotto la curva'), 'ic' + (corr.porta || conArco ? ' on' : '')) + '</span>' : '') +
      '<span class="sgrp">' + bt('coAnn', ICO_C.annulla, 'Annulla l\u2019ultima modifica', 'ic') + (nota ? bt('coAltro', ICO_C.altro + '<span>Altro</span>', 'Altro: accordo, corona, abbellimenti o una scritta su questa nota', 'ic tx') : '') +
      (nota && window.Suona ? bt('coAsc', ICO_C.ascolta, 'Ascolta da questa nota', 'ic') : '') + '</span>' +
      '<button class="sb sx" id="coX" title="Chiudi la correzione delle note">\u2715</button>';
    $('#coNome').textContent = corr.porta ? 'Portamento: tocca l\u2019ultima nota' : corrNome();
    function su1(id, fn) { var e = $('#' + id); if (e) e.onclick = fn; }
    su1('coSu', function () { corrPasso(1); }); su1('coGiu', function () { corrPasso(-1); });
    su1('coDie', function () { corrSemitono(1); }); su1('coBem', function () { corrSemitono(-1); });
    $$('#spCorr [data-d]').forEach(function (x) { x.onclick = function () { corrDurata(x.dataset.d); }; });
    su1('coPunto', function () { corrDurata('', punto ? 0 : 1); });
    su1('coPausa', corrInPausa); su1('coNota', corrInNota); su1('coTogli', corrTogli);
    su1('coPiuN', function () { corrAggiungi('nota'); }); su1('coPiuP', function () { corrAggiungi('pausa'); }); su1('coPiuS', corrNotaSopra);
    su1('coLega', corrLega); su1('coPorta', corrPorta); su1('coGruppo', gruppoDialog);
    su1('coAnn', annullaUltima);
    su1('coAltro', function () { noteMenu(corr.id, true); });
    su1('coAsc', function () { suonoDaNota(corr.id); });
    su1('coX', corrChiudi);
    rifaiSeAltezza();
  }
  // --- scritte (CORO, STROFA, Fine...)
  function scrittaDialog(titolo, valore, sotto, onOk, onDel) {
    var p = App.modal('<h3>' + esc(titolo) + '</h3><input id="scv" value="' + esc(valore || '') + '" autocomplete="off" style="font-size:20px">' +
      '<div class="cpad">' + ['CORO', 'STROFA', 'Fine', 'D.C. al Fine', 'rit.', 'a tempo'].map(function (t) { return '<button class="ck" data-t="' + esc(t) + '">' + esc(t) + '</button>'; }).join('') + '</div>' +
      '<div class="seg" id="scp" style="margin:6px 0 12px"><button data-v="above">Sopra il rigo</button><button data-v="below">Sotto il rigo</button></div>' +
      '<div class="btns">' + (onDel ? '<button class="btn danger" data-a="del">Togli la scritta</button>' : '') + '<button class="btn" data-a="no">Annulla</button><button class="btn pri" data-a="ok">OK</button></div>', { center: true });
    var inp = $('#scv', p), place = sotto ? 'below' : 'above';
    function mostra() { $$('#scp button', p).forEach(function (x) { x.classList.toggle('on', x.dataset.v === place); }); }
    mostra();
    $$('#scp button', p).forEach(function (x) { x.onclick = function () { place = x.dataset.v; mostra(); }; });
    $$('[data-t]', p).forEach(function (x) { x.onclick = function () { inp.value = x.dataset.t; }; });
    setTimeout(function () { inp.focus(); }, 50);
    function ok() { var v = inp.value.trim(); if (!v) return; App.closeModal(true); onOk(v, place); }
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') ok(); });
    p.querySelector('[data-a=ok]').onclick = ok;
    p.querySelector('[data-a=no]').onclick = function () { App.closeModal(); };
    if (onDel) p.querySelector('[data-a=del]').onclick = function () { App.closeModal(true); onDel(); };
  }
  function scrittaMetti(doc, d, testo, place) {
    var stile = elFigli(d).filter(function (k) { return k.localName === 'rend'; })[0];
    while (d.firstChild) d.removeChild(d.firstChild);
    var r = doc.createElementNS(d.namespaceURI, 'rend');
    r.setAttribute('xml:id', nuovoId('t'));
    if (stile) ['fontstyle', 'fontweight', 'fontsize', 'fontfam'].forEach(function (a) { if (stile.hasAttribute(a)) r.setAttribute(a, stile.getAttribute(a)); });
    else if (testo === testo.toUpperCase() && /[A-Z]/.test(testo)) { r.setAttribute('fontweight', 'bold'); r.setAttribute('fontstyle', 'normal'); }
    else { r.setAttribute('fontstyle', 'italic'); if (/fine|capo|coda|d\.\s*[cs]\./i.test(testo)) r.setAttribute('fontweight', 'bold'); }
    r.appendChild(doc.createTextNode(testo));
    d.appendChild(r);
    d.setAttribute('place', place);
  }
  function scrittaAggiungi(nid) {
    scrittaDialog('Scritta su questa nota', '', false, function (testo, place) {
      var doc = parseMei(), c = corrCtx(doc, nid); if (!c) return App.toast('Nota non trovata');
      var d = doc.createElementNS(c.ns, 'dir');
      d.setAttribute('xml:id', nuovoId('d')); d.setAttribute('staff', c.staff);
      d.setAttribute('startid', '#' + (c.tgt.getAttribute('xml:id') || nid));
      scrittaMetti(doc, d, testo, place);
      c.meas.appendChild(d);
      commit(doc);
    });
  }
  function scrittaMenu(g) {
    var id = g.getAttribute('data-id') || g.id, el = byId(parseMei(), id);
    if (!el) return App.toast('Scritta non trovata');
    scrittaDialog('Cambia la scritta', (el.textContent || '').replace(/\s+/g, ' ').trim(), el.getAttribute('place') === 'below', function (t, place) {
      var d2 = parseMei(), e2 = byId(d2, id); if (!e2) return;
      scrittaMetti(d2, e2, t, place); commit(d2);
    }, function () { var d2 = parseMei(), e2 = byId(d2, id); if (e2) { e2.parentNode.removeChild(e2); commit(d2); } });
  }

  // ---------------------------------------------------------------- testo sotto le note
  // Le sillabe stanno nel MEI dentro la nota: <verse n="riga"><syl con wordpos>testo</syl></verse>. Due parole sulla
  // stessa nota (elisione) sono due <syl>, la prima con con="b": l'archetto lo disegna Verovio con il suo carattere.
  var testoRiga = 1;
  // nei MusicXML l'elisione può arrivare scritta dentro il testo ("ria‿a"): diventa due testi uniti da <elision>
  function elisioniXml(src) {
    if (src.indexOf('\u203f') < 0 && src.indexOf('<extend') < 0) return src;
    src = src.replace(/<syllabic>(\w+)<\/syllabic>\s*<text([^>]*)>([^<]*\u203f[^<]*)<\/text>/g, function (m, syl, att, t) {
      var pz = t.split('\u203f').filter(function (x) { return x; });
      if (pz.length < 2) return m;
      var prima = syl === 'middle' || syl === 'end', dopo = syl === 'begin' || syl === 'middle';
      return pz.map(function (x, i) {
        var s = i === 0 ? (prima ? 'end' : 'single') : (i === pz.length - 1 ? (dopo ? 'begin' : 'single') : 'single');
        return '<syllabic>' + s + '</syllabic><text' + att + '>' + x + '</text>';
      }).join('<elision>\u203f</elision>');
    });
    // dentro una parola la sillaba che dura più note si lega con i trattini, non con la linea
    return src.replace(/(<syllabic>(?:begin|middle)<\/syllabic>\s*<text[^>]*>[^<]*<\/text>)\s*<extend[^>]*\/>/g, '$1');
  }
  function unitaTempo(doc, meas) {
    var un = 4, all = doc.getElementsByTagName('*');
    for (var i = 0; i < all.length; i++) {
      var e = all[i]; if (e === meas) break;
      var u = e.localName === 'meterSig' ? e.getAttribute('unit') : ((e.localName === 'scoreDef' || e.localName === 'staffDef') ? e.getAttribute('meter.unit') : null);
      if (u && parseFloat(u) > 0) un = parseFloat(u);
    }
    return un;
  }
  function versiDi(el, riga) {
    return Array.prototype.filter.call(el.getElementsByTagNameNS('*', 'verse'), function (v) { return (v.getAttribute('n') || '1') === String(riga); });
  }
  // Le note che si cantano, in ordine di scrittura: primo rigo, prima voce. Una nota legata a quella prima (legatura di
  // valore) non conta; quelle sotto una legatura di portamento, dopo la prima, di solito non prendono una sillaba nuova.
  // Per ogni nota: pausa (c'è una pausa prima), slur, dur (quarti), confine (dopo questa finisce una parte: doppia
  // stanghetta, ritornello, fine di una volta, scritta CORO o STROFA sulla nota dopo, fine dello spartito).
  function cantabili(doc, riga) {
    var mis = Array.prototype.slice.call(doc.getElementsByTagNameNS('*', 'measure'));
    var fineLeg = {}, archi = [], scritte = [], respiri = [], all = doc.getElementsByTagName('*'), i, e;
    for (i = 0; i < all.length; i++) {
      e = all[i];
      if ((e.localName === 'breath' || e.localName === 'fermata') && e.getAttribute('startid')) respiri.push(e.getAttribute('startid').slice(1));
      if (e.localName === 'tie' && e.getAttribute('endid')) fineLeg[e.getAttribute('endid').slice(1)] = 1;
      else if (e.localName === 'slur' && e.getAttribute('startid') && e.getAttribute('endid')) archi.push([e.getAttribute('startid').slice(1), e.getAttribute('endid').slice(1)]);
      else if (e.localName === 'dir') scritte.push(e);
    }
    var N = [], idx = {}, pausa = false, T = 0, inizi = [];
    function num(k) { return parseInt(k.getAttribute('n') || '1', 10) || 1; }
    mis.forEach(function (m, mi) {
      var st = null, ly = null;
      elFigli(m).forEach(function (k) { if (k.localName === 'staff' && (!st || num(k) < num(st))) st = k; });
      if (st) elFigli(st).forEach(function (k) { if (k.localName === 'layer' && (!ly || num(k) < num(ly))) ly = k; });
      inizi[mi] = T;
      if (!ly) return;
      var t = 0;
      (function giro(el, f) {
        elFigli(el).forEach(function (k) {
          var nm = k.localName;
          if (nm === 'beam' || nm === 'bTrem' || nm === 'fTrem' || nm === 'ligature') return giro(k, f);
          if (nm === 'tuplet') return giro(k, f * (parseFloat(k.getAttribute('numbase') || '2') / parseFloat(k.getAttribute('num') || '3')));
          if (nm === 'rest' || nm === 'mRest' || nm === 'space' || nm === 'mSpace' || nm === 'multiRest') { pausa = true; t += quartiDi(k) * f; return; }
          if ((nm !== 'note' && nm !== 'chord') || k.getAttribute('grace')) return;
          var q = quartiDi(k) * f, t0 = t; t += q;
          if (k.getAttribute('cue') === 'true') return;
          var note = nm === 'chord' ? elFigli(k).filter(eNota) : [k];
          if (!note.length) return;
          var alta = note.slice().sort(function (a, b) { return altezza(b) - altezza(a); })[0];
          var ids = note.map(function (x) { return x.getAttribute('xml:id'); });
          if (nm === 'chord') ids.push(k.getAttribute('xml:id'));
          var legata = !!fineLeg[alta.getAttribute('xml:id')] || /^[mt]/.test(alta.getAttribute('tie') || '');
          if (legata && N.length && !pausa) { N[N.length - 1].dur += q; ids.forEach(function (x) { if (x) idx[x] = N.length - 1; }); return; }
          ids.forEach(function (x) { if (x) idx[x] = N.length; });
          N.push({ el: k, note: note, mi: mi, t: t0, ta: T + t0, dur: q, pausa: pausa && N.length > 0, slur: false, confine: false, id: alta.getAttribute('xml:id'), verso: versiDi(k, riga)[0] || null });
          pausa = false;
        });
      })(ly, 1);
      T += t;
    });
    archi.forEach(function (a) {
      var da = idx[a[0]], fino = idx[a[1]];
      if (da == null || fino == null) return;
      for (var j = da + 1; j <= fino; j++) N[j].slur = true;
    });
    function ultimaFino(mi) { var r = -1; for (var j = 0; j < N.length && N[j].mi <= mi; j++) r = j; return r; }
    function conf(j) { if (j >= 0 && j < N.length) N[j].confine = true; }
    mis.forEach(function (m, mi) {
      if (/^(dbl|end|rptend|rptboth|dbldashed|dbldotted)$/.test(m.getAttribute('right') || '')) conf(ultimaFino(mi));
      if (/^(rptstart|rptboth)$/.test(m.getAttribute('left') || '')) conf(ultimaFino(mi - 1));
      if (m.parentNode && m.parentNode.localName === 'ending') {
        var fr = elFigli(m.parentNode).filter(function (k) { return k.localName === 'measure'; });
        if (fr[fr.length - 1] === m) conf(ultimaFino(mi));
      }
    });
    scritte.forEach(function (d) {
      var tx = (d.textContent || '').replace(/\s+/g, ' ').trim(), m = su(d, 'measure'), mi = mis.indexOf(m);
      if (mi < 0) return;
      if (/^fine\b/i.test(tx)) { conf(ultimaFino(mi)); return; }
      if (!/^\(?\s*(CORO|Coro|STROFA|Strofa|RITORNELLO|Ritornello|FINALE|CODA|PONTE|BRIDGE)\b/.test(tx)) return;
      var j = -1, sid = (d.getAttribute('startid') || '').slice(1);
      if (sid && idx[sid] != null) j = idx[sid];
      else {
        var q = (parseFloat(d.getAttribute('tstamp') || '1') - 1) * 4 / unitaTempo(doc, m);
        for (var x = 0; x < N.length; x++) if (N[x].mi > mi || (N[x].mi === mi && N[x].t >= q - 0.01)) { j = x; break; }
      }
      if (j >= 0) N[j].scritta = /(CORO|STROFA|RITORNELLO|FINALE|CODA|PONTE|BRIDGE)/i.exec(tx)[1].toUpperCase();
      if (j > 0) conf(j - 1);
    });
    if (N.length) N[N.length - 1].confine = true;
    respiri.forEach(function (id) { if (idx[id] != null) N[idx[id]].respiro = true; });      // dopo questa nota finisce una frase
    N.idx = idx; N.inizi = inizi;
    return N;
  }
  function fineParte(N, j) { while (j < N.length - 1 && !N[j].confine) j++; return j; }
  function inizioParte(N, j) { while (j > 0 && !N[j - 1].confine) j--; return j; }
  function perPosa(N, da) {
    return N.slice(da).map(function (o, i) { return { pausa: i > 0 && o.pausa, slur: i > 0 && o.slur, dur: o.dur, confine: o.confine }; });
  }
  // le parti della sillaba di una nota: di solito una; due o tre quando più parole stanno sulla stessa nota.
  // wp: i = inizio di parola, m = in mezzo, t = fine, s = parola di una sillaba
  function versoLeggi(v) {
    if (!v) return null;
    var p = [];
    Array.prototype.forEach.call(v.getElementsByTagNameNS('*', 'syl'), function (s) {
      var t = (s.textContent || '').replace(/\s+/g, ' ').trim(); if (!t) return;
      var wp = s.getAttribute('wordpos');
      if (!wp) wp = s.getAttribute('con') === 'd' ? 'i' : 's';
      p.push({ t: t, wp: wp });
    });
    return p.length ? p : null;
  }
  function versoScrivi(doc, o, riga, parti) {
    var vecchi = versiDi(o.el, riga);
    var ospite = (vecchi[0] && su(vecchi[0], 'note')) || o.note.filter(function (x) { return x.getElementsByTagNameNS('*', 'verse').length; })[0] || o.note[0];
    // il numero della strofa davanti alla sillaba ("1.", un'etichetta del verso) non è una sillaba: resta sulla sua nota
    var lab = '';
    vecchi.forEach(function (v) { var l = elFigli(v).filter(function (k) { return k.localName === 'label'; })[0]; if (l && !lab) lab = (l.textContent || '').replace(/\s+/g, ' ').trim(); });
    vecchi.forEach(function (v) { v.parentNode.removeChild(v); });
    o.verso = null;
    if (!parti || !parti.length) return;
    if (parti[0].lab) lab = parti[0].lab;
    var ns = ospite.namespaceURI, v = doc.createElementNS(ns, 'verse');
    v.setAttribute('xml:id', nuovoId('v')); v.setAttribute('n', String(riga));
    if (lab) { var le = doc.createElementNS(ns, 'label'); le.setAttribute('xml:id', nuovoId('l')); le.appendChild(doc.createTextNode(lab)); v.appendChild(le); }
    parti.forEach(function (p, i) {
      var s = doc.createElementNS(ns, 'syl');
      s.setAttribute('xml:id', nuovoId('s'));
      s.setAttribute('con', i < parti.length - 1 ? 'b' : ((p.wp === 'i' || p.wp === 'm') ? 'd' : 's'));
      s.setAttribute('wordpos', p.wp);
      s.appendChild(doc.createTextNode(p.t));
      v.appendChild(s);
    });
    var dopo = elFigli(ospite).filter(function (k) { return k.localName === 'verse' && (parseInt(k.getAttribute('n') || '1', 10) || 1) > riga; })[0];
    ospite.insertBefore(v, dopo || null);
    o.verso = v;
  }
  function wpDi(comincia, finisce) { return comincia ? (finisce ? 's' : 'i') : (finisce ? 't' : 'm'); }
  function partiDa(t, ws, we) {
    var pz = String(t).split(/[\u203f_]+/).filter(function (x) { return x; });
    return pz.map(function (x, i) { return { t: x, wp: wpDi(i === 0 ? ws : true, i === pz.length - 1 ? we : true) }; });
  }
  // il testo che c'è già sotto le note da a fino a b, riscritto a parole (una riga nuova dopo ogni pausa)
  function testoDaNote(N, a, b) {
    var out = '', aperta = false;
    for (var j = a; j <= b && j < N.length; j++) {
      var p = versoLeggi(N[j].verso); if (!p) continue;
      if (out && N[j].pausa && !aperta) out = out.replace(/ +$/, '') + '\n';
      p.forEach(function (x) { out += x.t; aperta = x.wp === 'i' || x.wp === 'm'; if (!aperta) out += ' '; });
    }
    return out.replace(/ +\n/g, '\n').trim();
  }
  function testoMetti(riga, daId, righe) {
    var doc = parseMei(), N = cantabili(doc, riga);
    if (!N.length) { App.toast('In questo spartito non trovo note da cantare'); return false; }
    var da = daId != null && N.idx[daId] != null ? N.idx[daId] : 0;
    var S = Sillabe.testo(righe);
    if (!S.length) { App.toast('Scrivi le parole da mettere sotto le note'); return false; }
    var r = Sillabe.posa(S, perPosa(N, da));
    if (!r) { App.toast('Troppe parole: ' + S.length + ' sillabe, ma da qui alla fine ci sono ' + (N.length - da) + ' note da cantare'); return false; }
    // si rifà la parte da qui al suo confine (quella mostrata nella finestra) e, se il testo va oltre, fino al confine dopo
    var fine = Math.max(fineParte(N, da), fineParte(N, da + r.usate - 1));
    for (var j = da; j <= fine; j++) {
      var x = j - da < r.note.length ? r.note[j - da] : null;
      versoScrivi(doc, N[j], riga, x && x.tipo !== 'mel' ? partiDa(x.t, x.ws, x.we) : null);
    }
    commit(doc);
    var resto = fineParte(N, da + r.usate - 1) - (da + r.usate - 1);
    App.toast(S.length + ' sillabe messe su ' + r.usate + ' note' + (resto > 0 ? '; in questa parte restano ' + resto + ' note senza testo' : '') + '. Tocca una sillaba per correggerla.');
    return true;
  }
  function testoDialog(daId, rigaIni, opz) {
    if (!window.Sillabe || !cur || !cur.mei) return;
    var riga = rigaIni || testoRiga || 1, toccato = false, doc = parseMei();
    function stato() {
      var N = cantabili(doc, riga), da = daId != null && N.idx[daId] != null ? N.idx[daId] : 0;
      return { N: N, da: da, fine: fineParte(N, da) };
    }
    var s0 = stato();
    if (!s0.N.length) return App.toast('In questo spartito non trovo note da cantare');
    var daNota = s0.da > 0;
    var stz = (cur.strofe || []).map(function (x) { return String(x.testo || '').trim(); }).filter(function (x) { return x; });
    // lo spartito di un canto di testo: si possono prendere anche le strofe del canto
    var cl = cantoLegato();
    if (cl) App.strofeDiCanto(cl).forEach(function (x) { var tx = strofaTesto(x); if (stz.indexOf(tx) < 0) stz.push(tx); });
    var p = App.modal('<h3>Testo sotto le note</h3>' +
      '<p class="tsub">' + (daNota ? 'Il testo parte <b>dalla nota scelta</b>.' : 'Il testo parte dalla prima nota.') + ' Scrivi o incolla le parole, una riga per verso: l\u2019app le divide in sillabe e ne mette una per nota.</p>' +
      '<div class="trow"><span>Riga sotto il rigo</span><div class="seg" id="txr">' + [1, 2, 3, 4].map(function (n) { return '<button data-v="' + n + '">' + n + '</button>'; }).join('') + '</div></div>' +
      '<textarea id="txt" rows="6" spellcheck="false" placeholder="Scrivi qui le parole\u2026"></textarea>' +
      (stz.length ? '<div class="tstr" id="txs"><span>' + (cl ? 'Oppure prendi una strofa del canto:' : 'Oppure prendi una strofa scritta sotto lo spartito:') + '</span>' + stz.map(function (t, i) { var c = t.replace(/\s+/g, ' '); return '<button class="ck" data-i="' + i + '">' + esc(c.slice(0, 22)) + (c.length > 22 ? '\u2026' : '') + '</button>'; }).join('') + '</div>' : '') +
      '<p class="tsub" id="txc"></p>' +
      '<details class="tsub"><summary>Quando l\u2019app non divide come vuoi</summary><b>Di-o</b>: il trattino divide dove dici tu (due note). <b>se_in</b>: il trattino basso mette due parole sulla stessa nota. Un trattino da solo dopo una parola (<b>ciel -</b>) fa durare la sillaba una nota in pi\u00f9. Dopo, ogni sillaba si corregge toccandola sullo spartito.</details>' +
      '<div class="btns"><button class="btn danger" data-a="del">Togli il testo' + (daNota ? ' da qui' : '') + '</button><button class="btn" data-a="no">Annulla</button><button class="btn pri" data-a="ok">Metti sotto le note</button></div>', { center: true });
    var ta = $('#txt', p);
    function righe() { return ta.value.split(/\n/).map(function (x) { return x.trim(); }).filter(function (x) { return x; }); }
    function conta() {
      var s = stato(), S = Sillabe.testo(righe()), nP = s.fine - s.da + 1, nT = s.N.length - s.da, el = $('#txc', p);
      var note = 'Note da cantare: ' + nP + (nT > nP ? ' in questa parte, ' + nT + ' fino alla fine' : '') + '.';
      el.classList.remove('err');
      if (!S.length) { el.textContent = note; return; }
      var r = Sillabe.posa(S, perPosa(s.N, s.da));
      if (!r) { el.textContent = 'Troppe parole: ' + S.length + ' sillabe per ' + nT + ' note.'; el.classList.add('err'); return; }
      el.textContent = S.length + ' sillabe su ' + r.usate + ' note' +
        (r.elisioni ? ', ' + r.elisioni + (r.elisioni === 1 ? ' volta' : ' volte') + ' due sillabe sulla stessa nota' : '') +
        (r.tenute ? ', ' + r.tenute + (r.tenute === 1 ? ' nota tiene' : ' note tengono') + ' la sillaba di prima' : '') + '. ' + note;
    }
    function mostra() {
      $$('#txr button', p).forEach(function (b) { b.classList.toggle('on', parseInt(b.dataset.v, 10) === riga); });
      if (!toccato) { var s = stato(); ta.value = testoDaNote(s.N, s.da, s.fine); }
      conta();
    }
    mostra();
    $$('#txr button', p).forEach(function (b) { b.onclick = function () { riga = parseInt(b.dataset.v, 10); mostra(); }; });
    $$('#txs button', p).forEach(function (b) { b.onclick = function () { ta.value = paroleStrofa(stz[parseInt(b.dataset.i, 10)]); toccato = true; conta(); }; });
    if (opz && opz.testo) { ta.value = opz.testo; toccato = true; conta(); }
    var tC = null;
    ta.addEventListener('input', function () { toccato = true; clearTimeout(tC); tC = setTimeout(conta, 200); });
    p.querySelector('[data-a=no]').onclick = function () { App.closeModal(); };
    p.querySelector('[data-a=ok]').onclick = function () {
      testoRiga = riga;
      var rg = righe();
      if (!rg.length) { App.toast('Scrivi le parole da mettere sotto le note'); ta.focus(); return; }
      // si prova prima: se non ci sta la finestra resta aperta
      var s = stato(), S = Sillabe.testo(rg);
      if (!S.length || !Sillabe.posa(S, perPosa(s.N, s.da))) { conta(); App.toast(S.length ? 'Troppe parole per le note che ci sono da qui in poi' : 'Scrivi le parole da mettere sotto le note'); return; }
      App.closeModal(true);
      if (testoMetti(riga, daId, rg) && opz && opz.dopo) opz.dopo();
    };
    p.querySelector('[data-a=del]').onclick = function () {
      var d2 = parseMei(), N = cantabili(d2, riga), da = daId != null && N.idx[daId] != null ? N.idx[daId] : 0, n = 0;
      for (var j = da; j < N.length; j++) if (N[j].verso) { versoScrivi(d2, N[j], riga, null); n++; }
      if (!da) versiDi(d2.documentElement, riga).forEach(function (v) { v.parentNode.removeChild(v); n++; });
      if (!n) return App.toast('Nella riga ' + riga + ' non c\u2019\u00e8 testo' + (da ? ' da qui in poi' : ''));
      testoRiga = riga;
      App.closeModal(true); commit(d2);
      App.toast('Tolto il testo della riga ' + riga + (da ? ' da qui in poi' : '') + '. Per riaverlo: Annulla.');
    };
  }
  // --- correzione a mano delle sillabe
  function scriviParti(parti) {
    var a = parti[0], b = parti[parti.length - 1];
    return ((a.wp === 'm' || a.wp === 't') ? '-' : '') + parti.map(function (x) { return x.t; }).join('\u203f') + ((b.wp === 'i' || b.wp === 'm') ? '-' : '');
  }
  // quello che si scrive nella finestra "Cambia la sillaba": ogni sillaba una nota
  function leggiSillabe(txt) {
    var out = [];
    String(txt).trim().split(/\s+/).filter(function (x) { return x; }).forEach(function (w) {
      var prima = /^-/.test(w), dopo = /-$/.test(w);
      var sy = w.replace(/^-+|-+$/g, '').split(/-+/).filter(function (x) { return x; });
      sy.forEach(function (s, k) {
        var parti = partiDa(s, !(k > 0 || prima), !(k < sy.length - 1 || dopo));
        if (parti.length) out.push(parti);
      });
    });
    return out;
  }
  var RE_SOLO_NUMERO = /^\d{1,2}[.)]?$/;
  function unisciParti(a, b) {
    var ua = a[a.length - 1], pb = b[0];
    // un numero di strofa rimasto da solo su una nota ("1.") diventa il numero davanti alla sillaba che segue
    if (a.length === 1 && RE_SOLO_NUMERO.test(a[0].t) && !RE_SOLO_NUMERO.test(pb.t)) return [{ t: pb.t, wp: pb.wp, lab: a[0].t }].concat(b.slice(1));
    if (ua.wp === 'i' || ua.wp === 'm') {
      // la stessa parola: "Di" + "o" torna "Dio"
      var fusa = { t: ua.t + pb.t, wp: wpDi(ua.wp === 'i', pb.wp === 't' || pb.wp === 's') };
      return a.slice(0, -1).concat([fusa], b.slice(1));
    }
    return a.concat(b);
  }
  function liberaDopo(C, j, fine) { for (var x = j + 1; x <= fine; x++) if (!C[x]) return x; return -1; }
  var SENZA_POSTO = 'In questa parte non c\u2019\u00e8 una nota libera pi\u00f9 avanti: prima metti due sillabe sulla stessa nota (Unisci) o togline una';
  function sAvanti(C, j, fine) {
    var f = liberaDopo(C, j, fine);
    if (f < 0) return SENZA_POSTO;
    for (var x = f; x > j; x--) C[x] = C[x - 1];
    C[j] = null;
  }
  var silDa = 0;                           // la prima nota su cui si possono portare le sillabe (vedi sillabeMod)
  function sIndietro(C, j, fine, tutte) {
    // tutte: vengono indietro anche le sillabe che seguono, fino alla prima nota libera (o alla fine della parte)
    if (j <= silDa) return silDa ? 'Questa \u00e8 gi\u00e0 la prima nota della strofa' : 'Questa \u00e8 gi\u00e0 la prima nota';
    if (C[j - 1]) return 'La nota prima ha gi\u00e0 la sua sillaba: per metterle sulla stessa nota tocca quella e scegli Unisci';
    var f = j + 1;
    if (tutte) { f = liberaDopo(C, j, fine); if (f < 0) f = fine + 1; }
    for (var x = j; x < f; x++) C[x - 1] = C[x];
    C[f - 1] = null;
  }
  function sUnisci(C, j, fine) {
    var k = -1, x;
    for (x = j + 1; x <= fine; x++) if (C[x]) { k = x; break; }
    if (k < 0) return 'Dopo questa non ci sono altre sillabe in questa parte';
    C[j] = unisciParti(C[j], C[k]);
    var f = liberaDopo(C, k, fine); if (f < 0) f = fine + 1;
    for (x = k + 1; x < f; x++) C[x - 1] = C[x];
    C[f - 1] = null;
  }
  // come sUnisci, ma visto dalla seconda sillaba: questa va sulla nota di quella che la precede
  function sUnisciPrima(C, j, fine, da) {
    for (var x = j - 1; x >= (da || 0); x--) if (C[x]) return sUnisci(C, x, fine);
    return 'Prima di questa non ci sono altre sillabe in questa parte';
  }
  function divisibile(c) {
    if (!c) return null;
    if (c.length > 1) return [c.slice(0, 1), c.slice(1)];
    var d = window.Sillabe ? Sillabe.dieresi(c[0].t) : null; if (!d) return null;
    var com = c[0].wp === 'i' || c[0].wp === 's', fin = c[0].wp === 't' || c[0].wp === 's';
    return [[{ t: d[0], wp: com ? 'i' : 'm' }], [{ t: d[1], wp: fin ? 't' : 'm' }]];
  }
  function sMettiDopo(C, j, fine, nuove) {
    // dopo la nota j mette altre sillabe, una per nota, spingendo avanti quelle che seguono fino alla prima nota libera
    for (var i = 0; i < nuove.length; i++) {
      var pos = j + 1 + i;
      if (pos > fine) return 'Questa \u00e8 l\u2019ultima nota della parte: non c\u2019\u00e8 posto per un\u2019altra sillaba';
      if (C[pos]) {
        var f = liberaDopo(C, pos, fine);
        if (f < 0) return SENZA_POSTO;
        for (var x = f; x > pos; x--) C[x] = C[x - 1];
      }
      C[pos] = nuove[i];
    }
  }
  function sillabeMod(riga, nid, fn) {
    var doc = docSil(), N = cantabili(doc, riga), j = N.idx[nid], campo = null;
    if (j == null) { App.toast('Nota non trovata'); return false; }
    if (inStrofa()) {
      // le sillabe di un'altra strofa si muovono solo tra le note della strofa
      campo = campoDi(view.cs.campi, j, riga);
      if (!campo) { App.toast('Questa nota non \u00e8 della strofa ' + view.cs.n + NON_DELLA_STROFA); return false; }
    }
    var C = N.map(function (o) { return versoLeggi(o.verso); }), prima = C.slice();
    silDa = campo ? campo.da : 0;
    var esito = fn(C, j, campo ? campo.a : fineParte(N, j), N);
    if (typeof esito === 'string') { App.toast(esito); return false; }
    var n = 0;
    N.forEach(function (o, x) { if (C[x] !== prima[x]) { versoScrivi(doc, o, riga, C[x]); n++; } });
    if (n) return commitSil(doc) !== false;
    return true;
  }
  function sillabaDialog(riga, nid, parti) {
    var nuova = !parti || !parti.length;
    var p = App.modal('<h3>' + (nuova ? 'Metti una sillaba' : 'Cambia la sillaba') + '</h3><input id="syv" value="' + esc(nuova ? '' : scriviParti(parti)) + '" autocomplete="off" autocapitalize="off" spellcheck="false" style="font-size:20px">' +
      '<p class="tsub">Il trattino in fondo (<b>Glo-</b>) dice che la parola continua sulla nota dopo; all\u2019inizio (<b>-ria</b>) che continua da quella prima. Con <b>Di-o</b>, o con due parole staccate, le sillabe vanno su due note e quelle che seguono si spostano avanti. <b>se_in</b> mette due parole su questa nota.</p>' +
      '<div class="btns">' + (nuova ? '' : '<button class="btn danger" data-a="del">Togli la sillaba</button>') + '<button class="btn" data-a="no">Annulla</button><button class="btn pri" data-a="ok">OK</button></div>', { center: true });
    var inp = $('#syv', p);
    setTimeout(function () { inp.focus(); }, 50);
    function ok() {
      var nuove = leggiSillabe(inp.value);
      if (!nuove.length) { App.toast(nuova ? 'Scrivi la sillaba' : 'Scrivi la sillaba, oppure premi Togli'); return; }
      var fatto = sillabeMod(riga, nid, function (C, j, fine) { C[j] = nuove[0]; return sMettiDopo(C, j, fine, nuove.slice(1)); });
      if (fatto) App.closeModal(true);
    }
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') ok(); });
    p.querySelector('[data-a=ok]').onclick = ok;
    p.querySelector('[data-a=no]').onclick = function () { App.closeModal(); };
    var bd = p.querySelector('[data-a=del]');
    if (bd) bd.onclick = function () { App.closeModal(true); sillabeMod(riga, nid, function (C, j) { C[j] = null; }); };
  }
  function sillabaMenu(g) { sillabaMenuId(g.getAttribute('data-id') || g.id); }
  function sillabaMenuId(sid) {
    var doc = docSil(), s = byId(doc, sid), v = s ? su(s, 'verse') : null, altra = inStrofa(), campo = null;
    if (!v) return App.toast('Sillaba non trovata');
    var riga = parseInt(v.getAttribute('n') || '1', 10) || 1, N = cantabili(doc, riga), j = -1;
    for (var x = 0; x < N.length; x++) if (N[x].verso === v) { j = x; break; }
    if (altra) {
      // con un'altra strofa sotto le note si correggono solo le sue sillabe
      campo = j < 0 ? null : campoDi(view.cs.campi, j, riga);
      if (!campo) return App.toast('Questa sillaba non \u00e8 della strofa ' + view.cs.n + NON_DELLA_STROFA);
    }
    var vid = v.getAttribute('xml:id');
    function togliVerso() { var d2 = parseMei(), v2 = byId(d2, vid); if (v2) { v2.parentNode.removeChild(v2); commit(d2); } }
    if (j < 0) {
      // sta su una nota che non si canta da sola (legata a quella prima, o di un'altra voce): si può solo togliere
      return App.menu([{ label: 'Togli questa sillaba', danger: true, fn: togliVerso }]);
    }
    var nid = N[j].id, parti = versoLeggi(v) || [], fine = campo ? campo.a : fineParte(N, j), items = [];
    var segue = false; for (x = j + 1; x <= fine; x++) if (N[x].verso) { segue = true; break; }
    var inizio = campo ? campo.da : inizioParte(N, j), precede = false;
    for (x = j - 1; x >= inizio; x--) if (N[x].verso) { precede = true; break; }
    items.push({ label: '\u270e  Cambia la sillaba \u201c' + parti.map(function (q) { return q.t; }).join('\u203f') + '\u201d\u2026', fn: function () { sillabaDialog(riga, nid, parti); } });
    if (segue) items.push({ label: 'Unisci alla sillaba che segue (due sulla stessa nota)', fn: function () { sillabeMod(riga, nid, sUnisci); } });
    if (precede) items.push({ label: 'Unisci alla sillaba che precede (due sulla stessa nota)', fn: function () { sillabeMod(riga, nid, function (C, k, f) { return sUnisciPrima(C, k, f, inizio); }); } });
    if (divisibile(parti)) items.push({ label: 'Dividi su due note', fn: function () {
      sillabeMod(riga, nid, function (C, k, f) { var d = divisibile(C[k]); if (!d) return 'Questa sillaba non si divide'; C[k] = d[0]; return sMettiDopo(C, k, f, [d[1]]); });
    } });
    var dopoPiena = j < fine && !!N[j + 1].verso;
    items.push({ label: 'Sposta alla nota dopo' + (dopoPiena ? ' (spinge avanti quelle che seguono)' : ''), fn: function () { sillabeMod(riga, nid, sAvanti); } });
    items.push({ label: 'Sposta alla nota prima', fn: function () { sillabeMod(riga, nid, function (C, k, f) { return sIndietro(C, k, f, false); }); } });
    if (dopoPiena) items.push({ label: 'Sposta alla nota prima questa e quelle che seguono', fn: function () { sillabeMod(riga, nid, function (C, k, f) { return sIndietro(C, k, f, true); }); } });
    if (!altra) items.push({ label: 'Rimetti il testo da questa nota\u2026', fn: function () { testoDialog(nid, riga); } });
    else if (view.cs.mano) items.push({ label: 'Rimetti in automatico le sillabe della strofa ' + view.cs.n + '\u2026', fn: function () { sillabeAutomatiche(view.cs.n); } });
    if (window.Suona) items.push({ label: '\u25b6  Ascolta da questa sillaba', fn: function () { suonoDaNota(nid); } });
    items.push({ label: 'Togli questa sillaba', danger: true, fn: function () { sillabeMod(riga, nid, function (C, k) { C[k] = null; }); } });
    App.menu(items);
  }

  // ---------------------------------------------------------------- tocco
  function setupTouch() {
    var a = $('#spArea'); if (!a) return;
    if (App.accPrepara) setTimeout(App.accPrepara, 800);      // il suono degli accordi al tocco, se e' acceso
    // un accordo tenuto premuto (fuori da "Modifica") apre la scheda per impararlo
    var lungo = 0;
    if (App.accLungo) App.accLungo(a, function (t, x, y) {
      if (view.edit || !window.Accordi || !window.Chitarra || !t.closest) return null;
      return vista() === 'note' ? accSotto(x, y) : vista() === 'accordi' ? App.chitVicino(t, x, y, a) : null;
    }, function (c) { if (App.accScheda(accLista(), c.textContent)) lungo = Date.now(); });
    a.addEventListener('click', function (ev) {
      if (Date.now() - lungo < 900) return;      // il dito che si alza dopo aver aperto la scheda
      // con gli accordi per chitarra accesi, un tocco su un accordo del testo lo fa suonare
      if (vista() === 'accordi' && App.chitTocco && App.chitTocco(ev.target, ev.clientX, ev.clientY)) { ev.preventDefault(); return; }
      if (onScoreTap(ev)) { ev.preventDefault(); return; }
      var v = $('#spv');
      if (view.edit) return;
      if (accTocco(ev)) { ev.preventDefault(); return; }
      if (suonoTocco(ev)) { ev.preventDefault(); return; }
      var r = a.getBoundingClientRect();
      if ($('#spScore .bpage')) { page(ev.clientX - r.left > r.width / 2 ? 1 : -1); return; }
      if (v && v.classList.contains('immersive')) page(ev.clientY - r.top > r.height / 2 ? 1 : -1);
    });
    $('#pgUp').onclick = function () { page(-1); };
    $('#pgDn').onclick = function () { page(1); };
    $('#bkPrev').onclick = function () { page(-1); };
    $('#bkNext').onclick = function () { page(1); };
    // pizzico con due dita: ingrandisce/riduce. Un dito che striscia a sinistra o a destra: spartito successivo o precedente
    var d0 = 0, z0 = 0, sx = 0, sy = 0, st0 = 0, uno = false;
    a.addEventListener('touchstart', function (e) {
      uno = e.touches.length === 1;
      if (uno) { sx = e.touches[0].clientX; sy = e.touches[0].clientY; st0 = Date.now(); }
      if (e.touches.length === 2) { d0 = dist(e.touches); z0 = settings().zoom; }
    }, { passive: true });
    a.addEventListener('touchmove', function (e) {
      if (e.touches.length === 2 && d0) {
        var r = dist(e.touches) / d0;
        $('#spScore').style.transform = 'scale(' + r + ')';
        $('#spScore').style.transformOrigin = 'top center';
        e.preventDefault();
      }
    }, { passive: false });
    a.addEventListener('touchend', function (e) {
      if (d0 && e.touches.length < 2) {
        var tr = $('#spScore').style.transform; var m = /scale\(([\d.]+)\)/.exec(tr);
        $('#spScore').style.transform = '';
        if (m) { var s = settings(); s.zoom = Math.max(20, Math.min(90, Math.round(z0 * parseFloat(m[1])))); App.save(); renderScoreArea(); }
        d0 = 0;
        return;
      }
      if (!uno || e.touches.length) return;
      uno = false;
      var t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy;
      if (Math.abs(dx) < 80 || Math.abs(dx) < 2.5 * Math.abs(dy) || Date.now() - st0 > 700) return;
      if (view.edit || $('#modal-root').firstChild) return;      // mentre si corregge un dito che striscia non cambia spartito
      sfoglia(dx < 0 ? 1 : -1);
    });
    a.addEventListener('wheel', function (e) { if (e.ctrlKey) { e.preventDefault(); zoom(e.deltaY < 0 ? 3 : -3); } }, { passive: false });
  }
  function dist(t) { var dx = t[0].clientX - t[1].clientX, dy = t[0].clientY - t[1].clientY; return Math.sqrt(dx * dx + dy * dy); }
  var rz;
  window.addEventListener('resize', function () {
    clearTimeout(rz);
    rz = setTimeout(function () { var a = $('#spArea'); if (cur && a && (Math.abs(a.clientWidth - lastW) > 30 || ((settings().libro) && Math.abs(a.clientHeight - lastH) > 30))) renderScoreArea(); }, 250);
  });
  // tastiera (e pedali volta-pagina): le frecce e Pag girano o scorrono le pagine dello spartito e, arrivate in fondo
  // (o in cima), passano allo spartito successivo (o precedente), come lo sfoglio col dito e come nei canti di testo
  function avanti(d) {
    if (view.edit) { page(d); return; }                  // mentre si corregge non si cambia spartito per sbaglio
    if (bookMode() && $('#spScore .bpage')) { sfoglia(d); return; }
    var a = $('#spArea');
    var resto = d > 0 ? a.scrollHeight - a.clientHeight - a.scrollTop : a.scrollTop;
    if (resto > 8) page(d); else passo(d);
  }
  document.addEventListener('keydown', function (e) {
    if (!cur || !$('#spArea') || $('#modal-root').firstChild) return;
    var t = e.target, tag = t && t.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) return;   // si sta scrivendo, o regolando un cursore
    if (e.altKey || e.metaKey) return;
    if (e.ctrlKey && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { e.preventDefault(); passo(e.key === 'ArrowRight' ? 1 : -1); return; }
    if (e.ctrlKey) return;
    if (view.edit && accScelto() && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { e.preventDefault(); accSposta(e.key === 'ArrowRight' ? 1 : -1, e.shiftKey && !cur.rigo); return; }
    if (e.key === ' ') { e.preventDefault(); page(1); return; }
    if (e.key === 'PageDown' || e.key === 'ArrowRight') { e.preventDefault(); avanti(1); }
    if (e.key === 'PageUp' || e.key === 'ArrowLeft') { e.preventDefault(); avanti(-1); }
  });

  // ---------------------------------------------------------------- righi musicali dentro un canto di testo
  // La musica di un rigo sta su una riga del testo del canto ({rigo: ...}, vedi rigo.js). Qui ci sono il disegno per
  // la pagina del canto (con un Verovio suo, per non toccare lo spartito aperto), l'ascolto, e l'editor del rigo: la
  // pagina di "Modifica" degli spartiti aperta sopra l'editor del canto, su uno spartito provvisorio che non viene mai
  // salvato tra gli spartiti. Con "Fatto" il rigo torna al canto come testo. Dopo ogni modifica lo spartito provvisorio
  // viene riletto e riscritto da rigo.js: quello che si vede e' sempre quello che finira' nel canto.
  var RIGO_SCALA = 44;
  var HINT_RIGO = 'Scegli una nota o una pausa toccandola; i nomi delle note aggiungono una nota dopo quella scelta. Con la nota scelta: altezza, durata, legature, accordo, simboli.';
  var tkR = null, rigoMemo = {}, rigoMemoN = 0, rigoEd = null;
  function rigoTk() { if (!tkR) tkR = new window.verovio.toolkit(); return tkR; }
  function rigoModello(testo) {
    var R = window.Rigo, mod = R.leggi(testo || '');
    if (!mod.misure.length) mod.misure = R.vuoto({ misure: 1 }).misure;      // un rigo ancora da scrivere: una misura vuota
    return mod;
  }
  // la tonalita' in cui far vedere un rigo scritto con quell'armatura, tanti semitoni piu' su (come gli accordi del canto)
  function rigoTono(meiTesto, semitoni) {
    if (!semitoni) return '';
    var o = originalKey({ mei: meiTesto });
    return MAJ[((o.idx + semitoni) % 12 + 12) % 12];
  }
  function rigoRicorda(k, v) {
    if (rigoMemoN > 120) { rigoMemo = {}; rigoMemoN = 0; }
    if (rigoMemo[k] === undefined) rigoMemoN++;
    rigoMemo[k] = v;
    return v;
  }
  // il MEI del rigo nel tono voluto; con notazione, gli accordi sono gia' scritti come nel canto (Do Re Mi o C D E)
  function rigoMei(testo, semitoni, notazione) {
    var k = 'm\n' + (semitoni || 0) + '\n' + (notazione || '') + '\n' + testo;
    if (rigoMemo[k] !== undefined) return rigoMemo[k];
    var m = window.Rigo.mei(rigoModello(testo)), t = rigoTk(), tono = rigoTono(m, semitoni);
    if (tono) { t.setOptions({ transpose: tono }); t.loadData(m); m = t.getMEI(); t.setOptions({ transpose: '' }); }
    if (notazione) m = m.replace(/(<harm\b[^>]*>)([\s\S]*?)(<\/harm>)/g, function (all, a, txt, c) { return a + esc(toDisplayChord(txt.replace(/<[^>]+>/g, '').trim(), notazione)) + c; });
    return rigoRicorda(k, m);
  }
  // Il disegno di un rigo largo "em" volte il carattere del canto: null se Verovio non e' ancora caricato (rigoPronto).
  // Il disegno si allarga e si stringe con il carattere: l'altezza del pentagramma e' circa una riga e mezza di testo.
  function rigoSvg(testo, opz) {
    if (!tk || !window.Rigo) return null;
    opz = opz || {};
    var em = Math.max(8, Math.min(80, Math.round(opz.em || 24)));
    var k = 's\n' + (opz.semitoni || 0) + '\n' + (opz.notazione || 'it') + '\n' + em + '\n' + testo;
    if (rigoMemo[k] !== undefined) return rigoMemo[k];
    var svg = '';
    try {
      var m = rigoMei(testo, opz.semitoni || 0, opz.notazione || 'it'), t = rigoTk();
      var disegna = function (stretto) {
        t.setOptions({ scale: RIGO_SCALA, pageWidth: Math.round(em * 20 * 100 / RIGO_SCALA), pageHeight: 60000, adjustPageHeight: true, adjustPageWidth: stretto,
          pageMarginLeft: 0, pageMarginRight: 0, pageMarginTop: 10, pageMarginBottom: 10, breaks: 'auto', header: 'none', footer: 'none',
          svgViewBox: true, svgHtml5: true, harmDist: 1.5, spacingSystem: 4, justifyVertically: false, transpose: '' });
        t.loadData(m);
        return t.renderToSVG(1);
      };
      // piu' righe: giustificate sulla larghezza data. Una riga sola: larga quanto le sue note (si ridisegna stretta)
      svg = disegna(false);
      if ((svg.match(/ class="system"/g) || []).length <= 1) svg = disegna(true) || svg;
    } catch (e) { svg = ''; }
    return rigoRicorda(k, svg);
  }
  // L'ascolto di un rigo dalla pagina del canto. opz: semitoni, bpm, suNote(accese, spente), suStato(stato), suFine()
  function rigoSuona(testo, opz) {
    var S = window.Suona; if (!S || !tk || !window.Rigo) return false;
    opz = opz || {};
    try {
      var m = rigoMei(testo, opz.semitoni || 0, ''), t = rigoTk();
      t.setOptions({ transpose: '' }); t.loadData(m);
      var seq = S.sequenza(t, m);
      if (!seq.note.length) { App.toast('In questo rigo non ci sono note da suonare'); return false; }
      S.crea(seq, { strumento: sOpz().strumento, bpm: opz.bpm || S.velocitaConsigliata(m), voci: 'tutte', suNote: opz.suNote, suStato: opz.suStato, suFine: opz.suFine });
      S.parti(0).catch(function (e) { App.toast('Non riesco a suonare: ' + ((e && e.message) || 'errore')); if (opz.suFine) opz.suFine(); });
      return true;
    } catch (e) { App.toast('Non riesco a suonare questo rigo'); return false; }
  }
  function rigoFerma() { var S = window.Suona; if (S && S.attivo()) S.chiudi(); }
  // le note di un rigo come le suona l'ascolto: [inizio in quarti, durata in quarti, altezza MIDI] (serve alle prove)
  function rigoSequenza(testo, semitoni) {
    var S = window.Suona; if (!S || !tk || !window.Rigo) return null;
    var m = rigoMei(testo, semitoni || 0, ''), t = rigoTk();
    t.setOptions({ transpose: '' }); t.loadData(m);
    return S.sequenza(t, m).note.map(function (n) { return [Math.round(n.q * 1000) / 1000, Math.round(n.d * 1000) / 1000, n.midi]; });
  }

  // ---- l'editor del rigo
  function rigoAperto() { return !!rigoEd; }
  function rigoMod() { return window.Rigo.daMei(cur.mei); }
  // la figura con quell'id (o la figura della nota con quell'id) nel modello
  function rigoTrova(mod, id) {
    var r = null;
    mod.misure.forEach(function (m, mi) {
      m.el.forEach(function (e, ei) {
        (e.g ? e.el : [e]).forEach(function (f, fi) {
          if (r) return;
          if (f.id === id || f.note.some(function (x) { return x.id === id; })) r = { f: f, m: m, mi: mi, ei: ei, g: e.g ? e : null, fi: fi };
        });
      });
    });
    return r;
  }
  // Una modifica fatta sul modello (misure, tempo, armatura, chiave, note aggiunte con i nomi): entra nella storia di
  // "Annulla" come quelle degli strumenti. fn(mod, R) cambia il modello; false = niente da fare; { scegli: id } = la
  // figura da lasciare scelta.
  function rigoCambia(fn) {
    if (!rigoEd || !cur || !cur.rigo) return;
    var R = window.Rigo, mod = rigoMod(), r = fn(mod, R);
    if (r === false) return;
    if (!view.storia) view.storia = [];
    view.storia.push({ mei: cur.mei, scelta: corr.id });
    if (view.storia.length > 40) view.storia.shift();
    cur.mei = R.mei(mod); cur.modificato = true;
    cur.tono = rigoTono(cur.mei, cur.rigo.semitoni);
    if (r && r.scegli) { corr.id = r.scegli; corr.porta = null; }
    var a = $('#spArea'), top = a.scrollTop;
    renderScoreArea();
    a.scrollTop = top;
    if (corr.id && !byId(parseMei(), corr.id)) corr.id = null;
    corrBarra(); corrEvidenzia(); rigoInfo();
    if (r && r.scegli) rigoVedi();
  }
  function rigoVedi() {
    var e = corr.id ? document.querySelector('#spScore [data-id="' + corr.id + '"]') : null, a = $('#spArea');
    if (!e || !a) return;
    var r = e.getBoundingClientRect(), ra = a.getBoundingClientRect();
    if (r.bottom > ra.bottom - 20) a.scrollTop += r.bottom - ra.bottom + 60;
    else if (r.top < ra.top + 20) a.scrollTop -= ra.top - r.top + 60;
  }
  // l'ottava di una nota nuova: la piu' vicina alla nota che la precede
  function rigoOttava(mod, q, p) {
    var tutte = window.Rigo.figure(mod), i, rif = null;
    for (i = 0; i < tutte.length; i++) if (tutte[i].f === q.f) break;
    for (; i >= 0 && !rif; i--) if (tutte[i] && tutte[i].f.t === 'n') rif = tutte[i].f.note[tutte[i].f.note.length - 1];
    if (!rif) return mod.chiave === 'G' ? 4 : 3;      // la prima nota: nel rigo, secondo la chiave
    var meglio = rif.o, dist = 99;
    [rif.o - 1, rif.o, rif.o + 1].forEach(function (o) { var d = Math.abs(o * 7 + p - (rif.o * 7 + rif.p)); if (d < dist) { dist = d; meglio = o; } });
    return Math.max(1, Math.min(7, meglio));
  }
  // I pulsanti con i nomi delle note: una nota (p = 0..6) o una pausa (p = 'p') dopo la figura scelta, con la sua durata.
  // Sulla pausa di tutta la misura la nota ne prende il posto. Quando la misura e' piena la nota va nella misura dopo,
  // se e' vuota; in fondo al rigo se ne apre una nuova. Cosi' una melodia si scrive premendo un nome dopo l'altro.
  function rigoNota(p) {
    rigoCambia(function (mod, R) {
      var tutte = R.figure(mod), q = corr.id ? rigoTrova(mod, corr.id) : null;
      if (!tutte.length) return false;
      if (!q) {      // niente di scelto: si continua dopo l'ultima figura scritta (se il rigo e' tutto vuoto, dalla prima misura)
        var k = tutte.length - 1;
        while (k > 0 && tutte[k].f.t === 'P') k--;
        q = rigoTrova(mod, tutte[k].f.id);
        if (!q) return false;
      }
      var pausa = p === 'p', f = R.nuovaFigura(pausa ? 'p' : 'n'), rif = q.f;
      f.id = nuovoId(pausa ? 'r' : 'n');
      f.dur = rif.t === 'P' ? (rigoEd.dur || 4) : rif.dur;
      if (!pausa) f.note.push({ p: p, o: rigoOttava(mod, q, p), acc: null, lega: 0, id: f.id });
      function dopoLaScelta() { if (q.g && q.fi < q.g.el.length - 1) q.g.el.splice(q.fi + 1, 0, f); else q.m.el.splice(q.ei + 1, 0, f); }
      if (rif.t === 'P') q.m.el.splice(q.ei, 1, f);
      else {
        var d = R.durate(mod)[q.mi], inFondo = q.ei === q.m.el.length - 1 && (!q.g || q.fi === q.g.el.length - 1);
        var dopo = mod.misure[q.mi + 1];
        if (inFondo && d.quarti >= d.giusta - 1e-6 && !dopo) {
          mod.misure.push({ el: [f], sx: '', dx: q.m.dx === 'end' ? 'end' : '' });
          if (q.m.dx === 'end') q.m.dx = '';
        } else if (inFondo && d.quarti >= d.giusta - 1e-6 && dopo.el.length === 1 && !dopo.el[0].g && dopo.el[0].t === 'P') dopo.el.splice(0, 1, f);
        else dopoLaScelta();
      }
      rigoEd.dur = f.dur;
      return { scegli: f.id };
    });
  }
  function rigoMisura(cosa) {
    rigoCambia(function (mod, R) {
      var q = corr.id ? rigoTrova(mod, corr.id) : null, i = q ? q.mi : mod.misure.length - 1;
      if (cosa === 'togli') {
        if (mod.misure.length <= 1) { App.toast('Un rigo ha almeno una misura'); return false; }
        var via = mod.misure.splice(i, 1)[0];
        if (i === mod.misure.length && via.dx) mod.misure[i - 1].dx = via.dx;
        var resta = mod.misure[Math.min(i, mod.misure.length - 1)], f0 = resta.el[0].g ? resta.el[0].el[0] : resta.el[0];
        App.toast('Misura tolta. \u21b6 Annulla la rimette');
        return { scegli: f0.id };
      }
      var nuova = { el: [R.nuovaFigura('P')], sx: '', dx: '' };
      nuova.el[0].id = nuovoId('r');
      if (cosa === 'prima') mod.misure.splice(i, 0, nuova);
      else {
        var j = cosa === 'fine' ? mod.misure.length - 1 : i, v = mod.misure[j];
        if (j === mod.misure.length - 1 && v.dx === 'end') { nuova.dx = 'end'; v.dx = ''; }
        mod.misure.splice(j + 1, 0, nuova);
      }
      return { scegli: nuova.el[0].id };
    });
  }
  function rigoMisureMenu() {
    var scelta = !!corr.id;
    App.menu([
      { label: '+ Una misura in fondo al rigo', fn: function () { rigoMisura('fine'); } },
      scelta ? { label: '+ Una misura dopo quella scelta', fn: function () { rigoMisura('dopo'); } } : null,
      scelta ? { label: '+ Una misura prima di quella scelta', fn: function () { rigoMisura('prima'); } } : null,
      { label: scelta ? 'Togli la misura scelta' : 'Togli l\u2019ultima misura', danger: true, fn: function () { rigoMisura('togli'); } }
    ].filter(Boolean));
  }
  var RIGO_TEMPI = ['2/4', '3/4', '4/4', '6/8', '2/2', '3/8', '5/4', '6/4', '9/8', '12/8'];
  function rigoTempoDialog() {
    var mod = rigoMod(), ora = mod.tempo[0] + '/' + mod.tempo[1];
    var p = App.modal('<h3>Tempo del rigo</h3><div class="cpad">' + RIGO_TEMPI.map(function (t) { return '<button class="ck' + (t === ora ? ' on' : '') + '" data-t="' + t + '">' + t + '</button>'; }).join('') + '</div>' +
      '<p style="font-size:14px;color:var(--muted)">Le note gi\u00e0 scritte restano dove sono: se una misura non torna pi\u00f9 con il tempo nuovo, lo dice la riga in alto.</p>' +
      '<div class="btns"><button class="btn" data-a="no">Chiudi</button></div>', { center: true });
    $$('[data-t]', p).forEach(function (b) {
      b.onclick = function () {
        App.closeModal(true);
        var t = b.dataset.t.split('/');
        rigoCambia(function (m2) { if (m2.tempo[0] === +t[0] && m2.tempo[1] === +t[1]) return false; m2.tempo = [+t[0], +t[1]]; });
      };
    });
    p.querySelector('[data-a=no]').onclick = function () { App.closeModal(); };
  }
  // i diesis e i bemolli in chiave: da 7 bemolli a 7 diesis, con il nome della tonalita' maggiore
  function rigoArmNome(a) { return a ? Math.abs(a) + (a > 0 ? '\u266f' : '\u266d') : 'niente'; }
  function rigoArmDialog() {
    var mod = rigoMod(), nz = cur.rigo.notazione, tiene = true;
    var html = '<h3>Diesis e bemolli in chiave</h3><div class="keygrid">';
    for (var a = -7; a <= 7; a++) {
      var maj = FIFTHS_MAJ[String(a)] || 'C';
      html += '<button class="kbtn' + (a === mod.arm ? ' on' : '') + '" data-a="' + a + '"><b>' + esc(rigoArmNome(a)) + '</b><span>' + esc(keyName(maj, nz, false)) + '</span></button>';
    }
    html += '</div><div class="seg" id="rgTiene" style="margin:10px 0 12px"><button data-v="1" class="on">Le note suonano come prima</button><button data-v="0">I segni restano come sono</button></div>' +
      '<div class="btns"><button class="btn" data-a="no">Chiudi</button></div>';
    var p = App.modal(html, { center: true });
    $$('#rgTiene button', p).forEach(function (b) { b.onclick = function () { tiene = b.dataset.v === '1'; $$('#rgTiene button', p).forEach(function (x) { x.classList.toggle('on', x === b); }); }; });
    $$('.kbtn', p).forEach(function (b) {
      b.onclick = function () {
        App.closeModal(true);
        var a2 = parseInt(b.dataset.a, 10);
        rigoCambia(function (m2, R) {
          if (m2.arm === a2) return false;
          m2.arm = a2;
          if (tiene) R.segniDaSuono(m2);
        });
      };
    });
    p.querySelector('[data-a=no]').onclick = function () { App.closeModal(); };
  }
  var RIGO_CHIAVI = [['G', 'Violino'], ['G8', 'Violino all\u2019ottava sotto (chitarra, tenore)'], ['F', 'Basso']];
  function rigoChiaveMenu() {
    var ora = rigoMod().chiave;
    App.menu(RIGO_CHIAVI.map(function (c) {
      return { label: (c[0] === ora ? '\u2713 ' : '') + 'Chiave di ' + c[1].charAt(0).toLowerCase() + c[1].slice(1), fn: function () { rigoCambia(function (m2) { if (m2.chiave === c[0]) return false; m2.chiave = c[0]; }); } };
    }));
  }
  function rigoStanghettaMenu() {
    function metti(lato, v) {
      rigoCambia(function (mod, R) {
        R.espandi(mod);      // fine e inizio di ritornello sulla stessa stanghetta: qui sono due segni, si cambiano uno alla volta
        var q = corr.id ? rigoTrova(mod, corr.id) : null, m = q ? q.m : mod.misure[mod.misure.length - 1];
        if (lato === 'sx') { if (m.sx === v) return false; m.sx = v; } else { if (m.dx === v) return false; m.dx = v; }
      });
    }
    var dove = corr.id ? 'della misura scelta' : 'dell\u2019ultima misura';
    App.menu([
      { label: 'In fondo: stanghetta semplice', fn: function () { metti('dx', ''); } },
      { label: 'In fondo: stanghetta doppia', fn: function () { metti('dx', 'dbl'); } },
      { label: 'In fondo: stanghetta finale', fn: function () { metti('dx', 'end'); } },
      { label: 'In fondo: fine del ritornello  :\u2016', fn: function () { metti('dx', 'rptend'); } },
      { label: 'All\u2019inizio: inizio del ritornello  \u2016:', fn: function () { metti('sx', 'rptstart'); } },
      { label: 'All\u2019inizio: niente ritornello', fn: function () { metti('sx', ''); } }
    ].map(function (x) { x.label = x.label + ' (' + dove + ')'; return x; }));
  }
  function rigoBarra() {
    var b = $('#rgBarra'); if (!b) return;
    var nomi = cur.rigo.notazione === 'en' ? ['C', 'D', 'E', 'F', 'G', 'A', 'B'] : ['Do', 'Re', 'Mi', 'Fa', 'Sol', 'La', 'Si'];
    b.innerHTML = '<span class="rgg">' + nomi.map(function (n, i) { return '<button class="rgn" data-p="' + i + '" title="Aggiunge un ' + n + ' dopo la figura scelta">' + n + '</button>'; }).join('') +
      '<button class="rgn pz" data-p="p" title="Aggiunge una pausa dopo la figura scelta">pausa</button></span>' +
      '<span class="rgg"><button class="rgo" id="rgMis" title="Aggiungi o togli una misura">Misure</button>' +
      '<button class="rgo" id="rgTempo" title="Il tempo del rigo"></button><button class="rgo" id="rgArm" title="Diesis e bemolli in chiave"></button>' +
      '<button class="rgo" id="rgChiave" title="La chiave del rigo"></button><button class="rgo" id="rgStan" title="La stanghetta in fondo alla misura, i segni di ritornello">Stanghetta</button></span>';
    $$('.rgn', b).forEach(function (x) { x.onclick = function () { rigoNota(x.dataset.p === 'p' ? 'p' : parseInt(x.dataset.p, 10)); }; });
    $('#rgMis').onclick = rigoMisureMenu; $('#rgTempo').onclick = rigoTempoDialog; $('#rgArm').onclick = rigoArmDialog;
    $('#rgChiave').onclick = rigoChiaveMenu; $('#rgStan').onclick = rigoStanghettaMenu;
  }
  // la riga in alto: quante misure, e quelle che non durano quanto chiede il tempo
  function rigoInfo() {
    var hs = $('#spHintS'); if (!hs || !cur || !cur.rigo) return;
    var R = window.Rigo, mod = rigoMod(), d = R.durate(mod), storte = [];
    d.forEach(function (x, i) { if (Math.abs(x.quarti - x.giusta) > 1e-6) storte.push((i + 1) + ' (' + numIt(x.quarti) + ')'); });
    hs.innerHTML = '<span class="hl">' + mod.misure.length + (mod.misure.length === 1 ? ' misura' : ' misure') +
      (storte.length ? ' \u00b7 non durano ' + numIt(d[0].giusta) + ' quarti: ' + esc(storte.join(', ')) : '') + '</span>';
    var t = $('#rgTempo'), a = $('#rgArm'), c = $('#rgChiave');
    if (t) t.textContent = 'Tempo ' + mod.tempo[0] + '/' + mod.tempo[1];
    if (a) a.textContent = 'In chiave: ' + rigoArmNome(mod.arm);
    if (c) c.textContent = 'Chiave: ' + (mod.chiave === 'F' ? 'basso' : mod.chiave === 'G8' ? 'violino 8' : 'violino');
  }
  // opz: testo (il rigo com'e' scritto nel canto; vuoto = rigo nuovo), titolo, tono e tempo del canto (per il rigo
  // nuovo), semitoni (il tono in cui si vede il canto), notazione ('it' | 'en'), bpm, fatto(testo), annulla()
  function rigoApri(opz) {
    if (rigoEd) return Promise.resolve(false);
    opz = opz || {};
    return verovio().then(function () {
      if (rigoEd) return false;
      var R = window.Rigo, testo = String(opz.testo || '').trim(), mod = R.leggi(testo);
      if (!mod.misure.length) {
        var v = R.vuoto({ tono: opz.tono, tempo: opz.tempo, misure: 1 });      // si comincia da una misura vuota: le altre si aprono da sole scrivendo
        if (testo) { v.chiave = mod.chiave; v.arm = mod.arm; v.tempo = mod.tempo; }      // c'era gia' l'intestazione
        mod = v;
      }
      var m = R.mei(mod), nz = opz.notazione === 'en' ? 'en' : 'it';
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      suonoChiudi(true);
      var el = document.createElement('div'); el.id = 'rigoEd'; el.className = 'rigoed';
      document.body.appendChild(el);
      rigoEd = { opz: opz, el: el, prima: { cur: cur, view: view, backTo: backTo }, mei0: m, dur: 4, nuovo: !testo };
      cur = { id: '__rigo__', titolo: opz.titolo || 'Rigo musicale', libro: '', numero: '', mei: m, strofe: [], tono: rigoTono(m, opz.semitoni || 0), bpm: opz.bpm || 0, rigo: { notazione: nz, semitoni: opz.semitoni || 0 } };
      view = { edit: false, sel: null, sp: 0 };
      corr.id = null; corr.porta = null;
      el.innerHTML = '<div class="songview spview rigov" id="spv">' +
        '<div class="bar"><div class="bl"><button class="ib" id="spBack" aria-label="Chiudi senza tenere le modifiche" title="Chiudi senza tenere le modifiche">' + App.ICON.close + '</button>' +
        '<div class="ttl" id="spT">' + esc(cur.titolo) + '</div></div>' +
        '<div class="br"><button class="ib" id="spZo" title="Note pi\u00f9 piccole">A\u2212</button><button class="ib" id="spZi" title="Note pi\u00f9 grandi">A+</button>' +
        (window.Suona ? '<button class="ib" id="spPlay" title="Ascolta il rigo">' + ICO_S.via + '</button>' : '') +
        '<button class="txtbtn" id="rgAnn" title="Annulla l\u2019ultima modifica">\u21b6<span class="lb"> Annulla</span></button>' +
        '<button class="txtbtn rgfatto" id="rgFatto" title="Mette il rigo nel canto">\u2713 Fatto</button></div></div>' +
        '<div class="edithint" id="spHint"><span></span><span class="hst" id="spHintS"></span></div>' +
        '<div class="rgbarra" id="rgBarra"></div>' +
        '<div class="suono corr hidden" id="spCorr"></div>' +
        '<div class="suono hidden" id="spSuono"></div>' +
        '<div class="sparea" id="spArea"><div class="score" id="spScore"></div><div class="strofe" id="spStr"></div></div>' +
        '<button class="pgbtn up hidden" id="pgUp"></button><button class="pgbtn dn hidden" id="pgDn"></button>' +
        '<button class="bkbtn prev hidden" id="bkPrev"></button><div class="bkinfo hidden" id="bkInfo"></div><button class="bkbtn next hidden" id="bkNext"></button></div>';
      $('#spBack').onclick = rigoAnnulla;
      $('#rgFatto').onclick = rigoFatto;
      $('#rgAnn').onclick = annullaUltima;
      $('#spZi').onclick = function () { zoom(4); };
      $('#spZo').onclick = function () { zoom(-4); };
      if ($('#spPlay')) $('#spPlay').onclick = suonoTasto;
      rigoBarra();
      renderScoreArea();
      setupTouch();
      setEdit(true);
      rigoInfo();
      // un rigo nuovo comincia dalla sua misura vuota; uno gia' scritto si riapre sull'ultima figura scritta, cosi' i nomi
      // delle note continuano da dove si era arrivati (per correggere si tocca la nota)
      var ff = R.figure(rigoMod()), k0 = ff.length - 1;
      while (k0 > 0 && ff[k0].f.t === 'P') k0--;
      if (ff[k0]) { corrScegli(ff[k0].f.id); rigoVedi(); }
      return true;
    });
  }
  function rigoChiudiVista() {
    var e = rigoEd; if (!e) return;
    suonoChiudi(true);
    if (e.el.parentNode) e.el.parentNode.removeChild(e.el);
    cur = e.prima.cur; view = e.prima.view; backTo = e.prima.backTo;
    corr.id = null; corr.porta = null;
    rigoEd = null;
  }
  function rigoFatto() {
    var e = rigoEd, testo; if (!e) return;
    var mod = rigoMod();
    // un rigo nuovo rimasto vuoto non si mette nel canto
    if (e.nuovo && window.Rigo.eVuoto(mod)) { rigoChiudiVista(); App.toast('Il rigo \u00e8 rimasto vuoto: non l\u2019ho messo nel canto'); if (e.opz.annulla) e.opz.annulla(); return; }
    try { testo = window.Rigo.scrivi(mod, { notazione: cur.rigo.notazione }); } catch (x) { App.toast('Non riesco a scrivere il rigo: ' + x.message); return; }
    rigoChiudiVista();
    if (e.opz.fatto) e.opz.fatto(testo);
  }
  function rigoAnnulla() {
    var e = rigoEd; if (!e) return false;
    function via() { rigoChiudiVista(); if (e.opz.annulla) e.opz.annulla(); }
    if (cur && cur.mei !== e.mei0) App.confirmBox('Chiudere senza tenere le modifiche?', 'Le modifiche a questo rigo non vengono messe nel canto.', 'Chiudi senza tenere', via, true);
    else via();
    return true;
  }

  // ---------------------------------------------------------------- ingresso
  window.Spartiti = {
    init: function (app) { App = app; },
    // registrazioni: lo spartito sullo schermo, e (dal canto di testo) "apri lo spartito e fammi sentire questa"
    regAperto: regAperto,
    regAscoltaDopo: function (chiave) { dopoAperto = function () { regCarica(function () { regScegli(chiave, true); }); }; },
    // chiamata da app.js quando i dati sono stati letti
    avvio: function () { try { archMigra(); } catch (e) { } if (!LOCAL) setTimeout(cartAvvio, 700); },
    // cartella "Da importare" (solo PC)
    cartella: function () { if (!LOCAL) cartApriDialog(); },
    cartellaApri: function (quale) { if (!LOCAL) cartApri(quale); },
    cartellaQuanti: function () { return cart.file.length; },
    cartellaAvviso: function () { if (LOCAL) return; cartAvviso(); if (Date.now() - cart.quando > 5000) cartLeggi().catch(function () { }); },
    importa: function () { importMenu(); },
    eliminati: function () { loadIndex().then(function () { eliminatiDialog(); }); },
    quantiEliminati: nEliminati,
    route: function (parts) {
      suonoChiudi(true);
      togliStampa();
      cur = null;
      if (parts[0] === 'spartito' && parts[1]) return renderScore(parts[1]);
      return renderLibrary();
    },
    // per collegare un canto con accordi al suo spartito (stesso libro+numero o titolo)
    find: function (title) {
      if (!index) return null;
      var n = norm(title);
      return index.filter(function (x) { return norm(x.titolo) === n; })[0] || null;
    },
    loadIndex: loadIndex,
    // ---- righi musicali dentro i canti di testo ({rigo: ...})
    rigoPronto: function () { return verovio().then(function () { return true; }); },
    rigoCaricato: function () { return !!tk; },
    rigoSvg: rigoSvg, rigoSuona: rigoSuona, rigoFerma: rigoFerma, rigoApri: rigoApri, rigoAperto: rigoAperto, rigoChiudi: rigoAnnulla, rigoSequenza: rigoSequenza,
    // il rigo aperto nell'editor, scritto com'e' adesso (serve alle prove)
    rigoTesto: function () { return rigoEd && cur && cur.rigo ? window.Rigo.scrivi(rigoMod(), { notazione: cur.rigo.notazione }) : null; },
    setQuery: function (q) { st.q = q || ''; st.scroll = 0; },
    setLibro: function (b) { st.libro = b || '*'; st.scroll = 0; },
    eliminaLibro: function (b, poi) { if (!LOCAL) deleteBook(b, poi); },
    esportaLibro: function (b) { loadIndex().then(function () { esportaLibro(b); }); },
    // ---- revisioni dei libri (le finestre sono in app.js)
    revConta: revContaSp,
    revHaLibro: function (b) { return !!index && visibili().some(function (x) { return x.libro === b; }); },
    revMostra: function (b) {
      st.libro = b; st.q = ''; st.daRiv = true; st.daCtrl = false; st.scroll = 0;
      if (decodeURIComponent(location.hash.replace(/^#\/?/, '')) === 'spartiti') renderLibrary(); else App.go('spartiti');
    },
    revScelte: revScelteSp,
    revCrea: revCreaSp,
    revApri: function (nome, dati) { loadIndex().catch(function () { return []; }).then(function () { apriLibro(nome, dati); }); },
    // ---- copia di sicurezza (telefono): le modifiche agli spartiti inclusi, con dentro le correzioni, e gli spartiti importati
    perCopia: function () {
      var ov = overlay(), out = {};
      Object.keys(ov).forEach(function (id) {
        var o = ov[id] || {}, x = {}, mei = ovMei(id, o);
        if (o.tono) x.tono = o.tono;
        if (o.bpm) x.bpm = o.bpm;
        if (mei) { x.mei = mei; x.modificato = true; }
        if (o.strofe) x.strofe = o.strofe;
        if (o.sillabeStrofe) x.sillabeStrofe = o.sillabeStrofe;
        if (o.controllato) x.controllato = o.controllato;
        if (o.rivisto) x.rivisto = true;
        if (revPulita(o.rev)) x.rev = revPulita(o.rev);
        if (Object.keys(x).length) out[id] = x;
      });
      return out;
    },
    importatiPerCopia: function () { return Object.keys(miei()).sort().map(mioLeggi).filter(Boolean); },
    // v = { tono, mei, bpm } gi\u00e0 controllato da chi chiama
    mettiCorrezione: function (id, v) {
      var o = {};
      if (v.tono) o.tono = v.tono;
      if (v.bpm) o.bpm = v.bpm;
      var vecchio = overlay()[id];
      if (vecchio && vecchio.file && !v.mei) Arch.togli('c-' + id);
      if (v.mei) { ovMetti(id, o, v.mei); o.modificato = true; }
      if (v.strofe) o.strofe = v.strofe;
      var sil = sillabePulite(v.sillabeStrofe); if (sil) o.sillabeStrofe = sil;
      if (typeof v.controllato === 'string' && v.controllato) o.controllato = v.controllato.slice(0, 9000);
      if (v.rivisto === true) o.rivisto = true;
      if (revPulita(v.rev)) { o.rev = revPulita(v.rev); if (statoIncluso(o, v.mei || null) !== o.rev.f) o.revMod = 1; }
      ovPulisci(id, o);
    },
    togliCorrezioni: function () {
      var ov = overlay();
      Object.keys(ov).forEach(function (id) { if (ov[id] && ov[id].file) Arch.togli('c-' + id); });
      App.db().spartitiUtente = {};
    },
    haImportato: function (id) { return !!miei()[id]; },
    sillabePulite: sillabePulite,
    mettiImportato: function (x) {
      if (!x || typeof x !== 'object' || !/^[a-z0-9-]+$/.test(x.id || '') || typeof x.libro !== 'string' || !x.libro) return false;
      var sp = { id: x.id, libro: x.libro.slice(0, 80), numero: String(x.numero || '').slice(0, 12), titolo: String(x.titolo || 'Senza titolo').slice(0, 200),
        musicxml: typeof x.musicxml === 'string' && x.musicxml ? x.musicxml : null, mei: typeof x.mei === 'string' && x.mei.indexOf('<mei') >= 0 ? x.mei : null,
        strofe: (Array.isArray(x.strofe) ? x.strofe : []).filter(function (y) { return y && typeof y.testo === 'string'; }).map(function (y) { return { testo: y.testo.slice(0, 4000) }; }),
        problemi: (Array.isArray(x.problemi) ? x.problemi : []).map(function (y) { return String(y).slice(0, 400); }),
        melodia: x.melodia ? String(x.melodia).slice(0, 60) : null, tono: typeof x.tono === 'string' ? x.tono.slice(0, 8) : '' };
      sp.modificato = !!(x.modificato && sp.mei);
      if (!sp.modificato && sp.musicxml) sp.mei = null;
      if (Array.isArray(x.strofeOrig)) sp.strofeOrig = x.strofeOrig.filter(function (y) { return y && typeof y.testo === 'string'; }).map(function (y) { return { testo: y.testo.slice(0, 4000) }; });
      var sil = sillabePulite(x.sillabeStrofe); if (sil) sp.sillabeStrofe = sil;
      if (x.diCanto) sp.diCanto = true;
      if (typeof x.controllato === 'string' && x.controllato) sp.controllato = x.controllato.slice(0, 9000);
      if (typeof x.bpm === 'number' && x.bpm > 20 && x.bpm < 400) sp.bpm = x.bpm;
      if (typeof x.versione === 'number' || typeof x.versione === 'string') sp.versione = x.versione;
      if (x.rivisto === true) sp.rivisto = true;
      if (revPulita(x.rev)) sp.rev = revPulita(x.rev);
      mioScrivi(sp);
      return true;
    },
    togliImportati: function () { Object.keys(miei()).forEach(mioTogli); },
    // libri di spartiti con il numero di inni (null se l'indice non e' ancora caricato)
    libri: function () {
      if (!index) return null;
      var cnt = {}, ord = [];
      visibili().forEach(function (x) { if (!x.libro) return; if (!cnt[x.libro]) { cnt[x.libro] = 0; ord.push(x.libro); } cnt[x.libro]++; });
      return ord.map(function (b) { return { libro: b, n: cnt[b] }; });
    },
    setBack: function (h) { backTo = h; },
    // ---- lo spartito di un canto di testo
    // la voce dell'elenco: null se lo spartito non c'\u00e8, undefined se l'elenco non \u00e8 ancora stato letto
    voce: function (id) { if (!index) return undefined; for (var i = 0; i < index.length; i++) if (index[i].id === id) return index[i]; return null; },
    aggiungiA: aggiungiA,
    fileXml: fileXml,
    // dal canto al suo spartito: prende il posto del testo, e con Indietro si torna al testo
    apriDaCanto: function (sid, cantoId, tieniVista) {
      if (!tieniVista) { var s = settings(); if (s.vista) { s.vista = ''; App.save(); } }
      backTo = 'song/' + encodeURIComponent(cantoId);
      App.go('spartito/' + sid, true);
    },
    indietro: function () { if ($('#spv') && cur && /^song\//.test(backTo)) { goBack(); return true; } return false; },
    // lo spartito non \u00e8 pi\u00f9 di un canto: uno aggiunto apposta torna tra gli spartiti, oppure viene eliminato
    // quanti spartiti aggiunti hanno i canti di un libro di testo (serve l'elenco già letto), e il file che li porta via tutti
    deiCanti: function (libro) { return delLibroDiTesto(libro).length; },
    esportaDeiCanti: esportaDeiCanti,
    scollega: function (sid, elimina) {
      var x = (index || []).filter(function (y) { return y.id === sid; })[0];
      if (!x || !x.diCanto) return Promise.resolve();
      if (elimina) return post('elimina_spartiti', [sid]).then(function () { index = null; });
      // lo spartito che resta tra gli spartiti porta titolo, numero e libro che il canto ha adesso
      var d = datiDelCanto(x, App.cantoDiSpartito ? App.cantoDiSpartito(sid) : null) || {};
      function fatto() { x.diCanto = false; Object.keys(d).forEach(function (k) { if (k !== 'id' && k !== 'diCanto') x[k] = d[k]; }); }
      d.id = sid; d.diCanto = false;
      return post('spartito', d).then(fatto, fatto);
    },
    // ricerca per la scheda Canti: se l'indice non è ancora caricato lo carica e richiama cb
    search: function (q, cb) {
      if (!index) { loadIndex().then(function () { if (cb) cb(); }).catch(function () { }); return null; }
      return searchIndex(q, '*').items;
    },
    _test: { reg: function () { var r = suono.reg; return { aperto: suono.aperto, file: suono.file, fonti: suono.fonti, reg: r ? { chiave: r.fonte.chiave, k: r.k, k0: r.k0, pronto: !!r.buf, partenza: r.partenza, seq: r.seq } : null }; },
      regScegli: regScegli, regSeq: function () { return suonoSeq(); },
      giro: function () { var g = suono.giro; return g ? { k: g.k, lista: g.lista, partenza: g.partenza } : null; }, strofaNote: function () { return strofaNoteOra(); }, suonoFine: function () { suonoFine(); }, luciA: luciA,
      impostazioni: function () { return settings(); }, visibili: function () { return visibili().map(function (x) { return x.id; }); }, legame: function () { return legame; }, dietro: function () { return backTo; }, corrente: function () { return cur; }, mxlTesto: mxlTesto, sillabe: function () { return cur ? cur.sillabeStrofe || null : null; }, strofaOra: function () { var c = view.cs; return c ? { i: c.i, n: c.n, mano: c.mano, scadute: c.scadute, forzature: c.forzature, campi: c.campi, quante: c.quante } : null; }, sillabePulite: sillabePulite, sillabeUnisci: sillabeUnisci, sillabeTrasporta: sillabeTrasporta, storia: function () { return (view.storia || []).length; }, cart: function () { return { file: cart.file, altri: cart.altri, cartella: cart.cartella, rimanda: cart.rimanda }; }, cartLeggi: cartLeggi, api: api, post: post, preparaStampa: preparaStampa, xmlAperto: xmlAperto, esportaCanto: esportaCanto, faiLibro: faiLibro, esportaDialog: esportaDialog, slug: slug, toDisplayChord: toDisplayChord, toCanonicalChord: toCanonicalChord, originalKey: originalKey, shiftOf: shiftOf, stato: function () { return { mei: cur && cur.mei, vista: suono.mei, scelta: corr.id, storia: (view.storia || []).length, strofe: cur && cur.strofe, strofeOrig: cur && cur.strofeOrig }; }, strofeDialog: strofeDialog, strofaNoteMetti: strofaNoteMetti, strofePosabili: strofePosabili, vistaStato: function () { return { strofaNote: strofaNoteOra(), cs: view.cs ? { i: view.cs.i, forzature: view.cs.forzature, righe: view.cs.righe, n: view.cs.n } : null }; },
      pronto: verovio,
      testoDi: function (sp, acc) { var c = cur; cur = sp; try { if (sp.musicxml || sp.mei) sp.mei = canonicalMei(sp); var r = corpoTesto(sp.mei || '', acc); r.blocchi = r.blocchi.map(function (g) { return { tipo: g.tipo, esatti: !!g.esatti, W: g.W.map(function (w) { return w.t + (w.capo ? '^' : '') + (w.meta >= 0 ? '~' + w.meta : '') + (w.guidata ? '' : '?') + (w.pausa ? 'P' : '') + (w.legata ? '_' : '') + (w.stacco ? '|' + w.stacco[0] : ''); }).join(' ') }; }); return r; } finally { cur = c; } },
      poseDi: function (sp) {
        var c = cur; cur = sp;
        try {
          if (sp.musicxml || sp.mei) sp.mei = canonicalMei(sp);
          var doc = new DOMParser().parseFromString(sp.mei, 'application/xml'), N = cantabili(doc, 1), P = partiCanto(N), out = [];
          var F = fileCanto(N, P), G = { strofa: guidaDi(N, F, 'strofa'), coro: guidaDi(N, F, 'coro') };
          (sp.strofe || []).forEach(function (x, i) {
            var q = strofaParti(x.testo);
            [['strofa', q.strofa], ['coro', q.coro]].forEach(function (z) {
              if (!z[1].length) return;
              var R = posaSuGuida(G[z[0]], z[1]); if (!R) return;
              out.push({ i: i, tipo: z[0], forzature: R.forzature, costo: R.costo, note: G[z[0]].rif.map(function (rf, k) { var n = R.note[k], g = G[z[0]].note[k]; return (rf.v ? rf.v.map(function (y) { return y.t; }).join('_') : '~') + (g.ga ? '^' + g.ga : '') + ' = ' + (n ? (n.ls ? '/ ' : '') + (n.tipo === 'mel' ? '~' : n.t) + (n.tipo && n.tipo !== 'mel' ? ' (' + n.tipo + ')' : '') : '?'); }) });
            });
          });
          return out;
        } finally { cur = c; }
      },
      noteDi: function (mei) {
        if (typeof mei !== 'string') mei = canonicalMei(mei);
        var doc = new DOMParser().parseFromString(mei, 'application/xml'), N = cantabili(doc, 1), P = partiCanto(N);
        return { parti: P, note: N.map(function (n, j) { var o = { j: j, mi: n.mi, dur: n.dur, pausa: n.pausa, slur: n.slur, confine: n.confine, scritta: n.scritta, respiro: n.respiro }; for (var r = 1; r <= 4; r++) { var v = sillabeDi(N, j, r); if (v) o['r' + r] = v.map(function (x) { return x.t + (x.wp === 'i' || x.wp === 'm' ? '-' : ''); }).join('_'); } return o; }) };
      } }
  };
})();
