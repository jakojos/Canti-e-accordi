/* Esportazione degli spartiti.
   L'app tiene ogni spartito in MEI (con le correzioni fatte in "Modifica"); gli altri programmi (MuseScore, Finale,
   Sibelius...) leggono MusicXML. Qui c'è il passaggio da MEI a MusicXML, più lo stretto necessario per scrivere e
   leggere un file .zip senza librerie.
   window.Esporta = {
     musicxml(mei, opzioni) -> { xml, avvisi }      lo spartito in MusicXML 3.1
     zip() -> { aggiungi(nome, dati) -> Promise, chiudi() -> Uint8Array }
     unzip(dati) -> { nomi, leggi(nome) -> Promise<Uint8Array>, testo(nome) -> Promise<stringa> }
     salva(nome, dati, mime, modo)                  scarica il file (PC) o lo passa ad Android ('salva' | 'condividi')
     righe(xml o mei) -> [stringa]                  il testo sotto le note, una stringa per riga
   } */
(function () {
  'use strict';

  // ------------------------------------------------------------------ frazioni (le durate, in quarti)
  function mcd(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) { var t = a % b; a = b; b = t; } return a || 1; }
  function fr(n, d) { d = d || 1; if (d < 0) { n = -n; d = -d; } var g = mcd(n, d); return { n: n / g, d: d / g }; }
  function piu(a, b) { return fr(a.n * b.d + b.n * a.d, a.d * b.d); }
  function per(a, b) { return fr(a.n * b.n, a.d * b.d); }
  function num(a) { return a.n / a.d; }
  var ZERO = fr(0, 1);

  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function figli(e, nome) {
    var r = [], c = e.firstElementChild;
    while (c) { if (!nome || c.localName === nome) r.push(c); c = c.nextElementSibling; }
    return r;
  }
  function idDi(e) { return e.getAttribute('xml:id') || e.getAttribute('id') || ''; }
  function rif(v) { return String(v || '').replace(/^#/, ''); }

  var TIPO = { 'maxima': 'maxima', 'long': 'long', 'breve': 'breve', '1': 'whole', '2': 'half', '4': 'quarter', '8': 'eighth', '16': '16th', '32': '32nd', '64': '64th', '128': '128th', '256': '256th' };
  var QUARTI = { 'maxima': fr(32), 'long': fr(16), 'breve': fr(8) };
  var ALT = { s: 1, f: -1, n: 0, ss: 2, x: 2, ff: -2, ts: 3, tf: -3 };
  var ACC = { s: 'sharp', f: 'flat', n: 'natural', ss: 'double-sharp', x: 'double-sharp', ff: 'flat-flat' };
  var ARTIC = { acc: 'accent', stacc: 'staccato', ten: 'tenuto', marc: 'strong-accent', stacciss: 'staccatissimo', spicc: 'spiccato', 'ten-stacc': 'detached-legato' };
  var KIND = { '': 'major', 'm': 'minor', '7': 'dominant', 'm7': 'minor-seventh', '6': 'major-sixth', 'm6': 'minor-sixth',
    'maj7': 'major-seventh', '7+': 'major-seventh', 'dim': 'diminished', 'dim7': 'diminished-seventh', '\u00b0': 'diminished',
    '+': 'augmented', 'aug': 'augmented', 'sus4': 'suspended-fourth', 'sus': 'suspended-fourth', '4': 'suspended-fourth',
    '9': 'dominant-ninth', 'sus2': 'suspended-second', '2': 'suspended-second', '7sus4': 'dominant', 'm9': 'minor-ninth',
    'add9': 'major', '5': 'power', 'maj9': 'major-ninth', '11': 'dominant-11th', '13': 'dominant-13th', 'm7b5': 'half-diminished' };
  var KIND2 = { '79': 'dominant-ninth', '7913': 'dominant-13th', '713': 'dominant-13th', 'm79': 'minor-ninth', 'm711': 'minor-11th', 'm11': 'minor-11th', 'm713': 'minor-13th',
    'm7913': 'minor-13th', 'm13': 'minor-13th', 'maj79': 'major-ninth', 'maj713': 'major-13th', 'maj13': 'major-13th', 'mmaj7': 'major-minor', 'm75-': 'half-diminished', '\u00f8': 'half-diminished' };

  // durata scritta di una figura, in quarti (senza gruppi irregolari)
  function durata(e) {
    var d = e.getAttribute('dur'); if (!d) return null;
    var q = QUARTI[d] || (parseFloat(d) > 0 ? fr(4, parseInt(d, 10)) : null); if (!q) return null;
    var p = parseInt(e.getAttribute('dots') || '0', 10) || 0, tot = q, parte = q;
    for (var i = 0; i < p; i++) { parte = per(parte, fr(1, 2)); tot = piu(tot, parte); }
    return tot;
  }

  // "B♭m7/D" -> radice, alterazione, sigla, basso
  function accordo(t) {
    var s = String(t || '').replace(/\s+/g, '').replace(/\u266f/g, '#').replace(/\u266d/g, 'b');
    var m = /^([A-G])([#b]?)(.*?)(?:\/([A-G])([#b]?))?$/.exec(s);
    if (!m) return null;
    var suf = m[3], k = suf.toLowerCase();
    if (/^min/.test(k)) k = 'm' + k.slice(3); else if (suf.charAt(0) === '-') k = 'm' + k.slice(1);
    // le scritture con il triangolo e con le note aggiunte dopo una barra: LAb\u22067, Do-7/9, Do7/9/13, Do-7(9)
    var kk = k.replace(/[\u2206\u0394\u25b3]7?/g, 'maj7').replace(/[()\/,]/g, '').replace(/^(m?)7\+/, '$1maj7');
    var kind = KIND[suf] || KIND[k] || (suf === 'M7' ? 'major-seventh' : KIND[kk] || KIND2[kk] || 'other');
    return { radice: m[1], alt: m[2] === '#' ? 1 : (m[2] === 'b' ? -1 : 0), sigla: suf, kind: kind, basso: m[4] || '', altBasso: m[5] === '#' ? 1 : (m[5] === 'b' ? -1 : 0) };
  }

  function musicxml(mei, opz) {
    opz = opz || {};
    var doc = typeof mei === 'string' ? new DOMParser().parseFromString(mei, 'application/xml') : mei;
    var avvisi = {};
    function avviso(k) { avvisi[k] = (avvisi[k] || 0) + 1; }
    var score = doc.getElementsByTagNameNS('*', 'score')[0];
    if (!score || doc.getElementsByTagName('parsererror').length) throw new Error('spartito non valido');
    var sd0 = figli(score, 'scoreDef')[0];
    if (!sd0) throw new Error('spartito senza righi');

    // ---------------- righi e parti
    var righi = {}, parti = [];
    function leggiDef(def, r) {          // chiave, armatura e tempo scritti in un staffDef o scoreDef
      var c = figli(def, 'clef')[0];
      if (c) r.clef = { shape: c.getAttribute('shape'), line: c.getAttribute('line'), dis: c.getAttribute('dis'), place: c.getAttribute('dis.place') };
      else if (def.getAttribute('clef.shape')) r.clef = { shape: def.getAttribute('clef.shape'), line: def.getAttribute('clef.line'), dis: def.getAttribute('clef.dis'), place: def.getAttribute('clef.dis.place') };
      var k = figli(def, 'keySig')[0], ks = k ? k.getAttribute('sig') : (def.getAttribute('keysig') || def.getAttribute('key.sig'));
      if (ks) r.key = ks;
      var m = figli(def, 'meterSig')[0];
      if (m) r.meter = { count: m.getAttribute('count'), unit: m.getAttribute('unit'), sym: m.getAttribute('sym'), form: m.getAttribute('form') };
      else if (def.getAttribute('meter.count')) r.meter = { count: def.getAttribute('meter.count'), unit: def.getAttribute('meter.unit'), sym: def.getAttribute('meter.sym') };
      return r;
    }
    var generale = leggiDef(sd0, {});
    var ppq = 0;
    (function gruppo(g, alto) {
      figli(g).forEach(function (e) {
        if (e.localName === 'staffDef') {
          var n = e.getAttribute('n') || String(Object.keys(righi).length + 1);
          var r = leggiDef(e, { n: n, key: generale.key, meter: generale.meter });
          var lab = figli(e, 'label')[0]; if (lab) r.nome = (lab.textContent || '').trim();
          if (parseInt(e.getAttribute('ppq'), 10) > 0) ppq = ppq || parseInt(e.getAttribute('ppq'), 10);
          righi[n] = r;
          if (alto) { parti.push({ righi: [n], nome: r.nome || '' }); } else parti[parti.length - 1].righi.push(n);
        } else if (e.localName === 'staffGrp') {
          var soli = figli(e).every(function (x) { return x.localName !== 'staffGrp'; });
          var graffa = figli(e, 'grpSym').some(function (x) { return x.getAttribute('symbol') === 'brace'; }) || e.getAttribute('symbol') === 'brace';
          var unita = soli && (graffa || figli(e, 'instrDef').length > 0) && figli(e, 'staffDef').length > 1;
          if (unita && alto) { var lab2 = figli(e, 'label')[0]; parti.push({ righi: [], nome: lab2 ? (lab2.textContent || '').trim() : '' }); gruppo(e, false); }
          else gruppo(e, alto);
        }
      });
    })(sd0, true);
    if (!parti.length) throw new Error('spartito senza righi');
    parti.forEach(function (p, i) { p.id = 'P' + (i + 1); p.misure = []; p.righi.forEach(function (n, j) { righi[n].parte = i; righi[n].loc = j + 1; }); });

    // ---------------- prima lettura: gli elementi per id, legature, segni attaccati alle note
    var perId = {}, suNota = {};
    function nota(id) { return suNota[id] || (suNota[id] = { ferm: [], orn: [], art: [], legaDa: 0, legaA: 0, arcoDa: [], arcoA: [] }); }
    var tutti = score.getElementsByTagName('*');
    var ordine = {};
    for (var i0 = 0; i0 < tutti.length; i0++) { var id0 = idDi(tutti[i0]); if (id0) { perId[id0] = tutti[i0]; ordine[id0] = i0; } }
    // il segno va sulla nota: se indica un accordo, sulla sua prima nota
    function bersaglio(id) {
      var e = perId[id]; if (!e) return null;
      if (e.localName === 'chord') { var n = figli(e, 'note')[0]; return n ? idDi(n) : null; }
      return (e.localName === 'note' || e.localName === 'rest' || e.localName === 'mRest') ? id : null;
    }
    var archi = [];
    for (var i1 = 0; i1 < tutti.length; i1++) {
      var e1 = tutti[i1], nm = e1.localName;
      if (!e1.parentNode || e1.parentNode.localName !== 'measure') continue;
      var da = bersaglio(rif(e1.getAttribute('startid'))), a = bersaglio(rif(e1.getAttribute('endid')));
      if (nm === 'tie') { if (da && a) { nota(da).legaDa++; nota(a).legaA++; } else avviso('legatura di valore senza capo'); }
      else if (nm === 'slur') {
        if (da && a && da !== a) {
          if (ordine[da] > ordine[a]) { var sc = da; da = a; a = sc; }     // scritta al contrario: la curva è la stessa
          var s = { da: da, a: a, dir: e1.getAttribute('curvedir') || '', num: 0 }; archi.push(s); nota(da).arcoDa.push(s); nota(a).arcoA.push(s);
        }
        else avviso('legatura di portamento senza capo');
      }
      else if (nm === 'fermata' && da) nota(da).ferm.push(e1);
      else if ((nm === 'trill' || nm === 'mordent' || nm === 'turn') && da) nota(da).orn.push(e1);
      else if (nm === 'breath' && da) nota(da).art.push('breath-mark');
      else if (nm === 'caesura' && da) nota(da).art.push('caesura');
    }

    // ---------------- seconda lettura: le misure, in ordine
    var stato = { key: {}, meter: null, clef: {}, primo: true, sistema: false, pagina: false, volta: null, misure: [], sospesi: null };
    Object.keys(righi).forEach(function (n) { stato.key[n] = righi[n].key || '0'; stato.clef[n] = righi[n].clef || { shape: 'G', line: '2' }; if (!stato.meter && righi[n].meter) stato.meter = righi[n].meter; });
    if (!stato.meter) stato.meter = generale.meter || null;
    var denominatori = 1;
    function vedi(f) { denominatori = denominatori * f.d / mcd(denominatori, f.d); return f; }

    function lunghezzaMisura() {
      var m = stato.meter; if (!m || !(parseFloat(m.count) > 0) || !(parseFloat(m.unit) > 0)) return fr(4);
      var c = 0; String(m.count).split('+').forEach(function (x) { c += parseInt(x, 10) || 0; });
      return fr(c * 4, parseInt(m.unit, 10));
    }

    // le figure di una voce, con il tempo in cui cominciano
    function figure(layer, rigo, voce, lung) {
      var t = ZERO, out = [];
      function foglie(e, cosa, acc) {
        figli(e).forEach(function (c) {
          var n = c.localName;
          if (n === 'note' || n === 'chord' || (cosa && (n === 'rest' || n === 'space'))) acc.push(c);
          else if (n === 'beam' || n === 'tuplet' || n === 'bTrem' || n === 'fTrem') foglie(c, cosa, acc);
        });
        return acc;
      }
      (function giro(parent, tup, trave) {
        figli(parent).forEach(function (e) {
          var n = e.localName;
          if (n === 'beam') {
            var fb = trave ? null : foglie(e, false, []);
            giro(e, tup, trave || (fb.length > 1 ? fb : []));
          } else if (n === 'tuplet') {
            var nn = parseInt(e.getAttribute('num'), 10) || 3, nb = parseInt(e.getAttribute('numbase'), 10) || 2;
            giro(e, tup.concat([{ num: nn, base: nb, el: e, foglie: foglie(e, true, []) }]), trave);
          } else if (n === 'bTrem' || n === 'fTrem') { avviso('tremolo'); giro(e, tup, trave); }
          else if (n === 'note' || n === 'chord' || n === 'rest' || n === 'space') {
            var abbell = !!(e.getAttribute('grace') || (n === 'chord' && figli(e, 'note')[0] && figli(e, 'note')[0].getAttribute('grace')));
            var d = durata(e) || fr(1);
            tup.forEach(function (x) { d = per(d, fr(x.base, x.num)); });
            if (abbell) d = ZERO;
            var ev = { el: e, tipo: n, t0: t, dur: vedi(d), rigo: rigo, voce: voce, tup: tup, abbell: abbell, trave: '' };
            if (trave && trave.length && n !== 'rest' && n !== 'space') { var k = trave.indexOf(e); if (k >= 0) ev.trave = k === 0 ? 'begin' : (k === trave.length - 1 ? 'end' : 'continue'); }
            out.push(ev); t = vedi(piu(t, d));
          } else if (n === 'mRest') { out.push({ el: e, tipo: 'mRest', t0: t, dur: vedi(lung), rigo: rigo, voce: voce, tup: [], trave: '' }); t = piu(t, lung); }
          else if (n === 'mSpace') { /* la voce tace per tutta la misura: non si scrive niente */ }
          else if (n === 'clef') out.push({ el: e, tipo: 'clef', t0: t, dur: ZERO, rigo: rigo, voce: voce, tup: [], trave: '' });
          else if (n !== 'verse' && n !== 'accid' && n !== 'artic' && n !== 'dot') avviso(n);
        });
      })(layer, [], null);
      return { ev: out, fine: t };
    }

    function tempoDi(tstamp) {            // tstamp (battiti, da 1) -> quarti dall'inizio della misura
      var u = stato.meter && parseFloat(stato.meter.unit) > 0 ? parseFloat(stato.meter.unit) : 4;
      return (parseFloat(tstamp) - 1) * 4 / u;
    }

    function misura(meas, volta) {
      var lung = lunghezzaMisura();
      var M = { el: meas, n: meas.getAttribute('n'), voci: {}, prima: {}, fine: {}, attr: null, sistema: stato.sistema, pagina: stato.pagina, volta: volta, lung: lung };
      stato.sistema = false; stato.pagina = false;
      // attributi all'inizio (prima misura) o dove cambiano
      if (stato.primo) { M.attr = { tutto: true, key: {}, clef: {}, meter: stato.meter }; Object.keys(righi).forEach(function (n) { M.attr.key[n] = stato.key[n]; M.attr.clef[n] = stato.clef[n]; }); stato.primo = false; }
      else if (stato.sospesi) M.attr = stato.sospesi;
      stato.sospesi = null;
      var dove = {};                      // id -> figura (per i segni legati a una nota)
      figli(meas, 'staff').forEach(function (st, si) {
        var n = st.getAttribute('n') || String(si + 1); if (!righi[n]) { avviso('rigo ' + n + ' non dichiarato'); return; }
        M.voci[n] = [];
        figli(st, 'layer').forEach(function (ly, li) {
          var f = figure(ly, n, ly.getAttribute('n') || String(li + 1), lung);
          if (!f.ev.length) return;
          M.voci[n].push(f);
          f.ev.forEach(function (ev) {
            ev.prima = [];
            var id = idDi(ev.el); if (id) dove[id] = ev;
            if (ev.tipo === 'chord') figli(ev.el, 'note').forEach(function (x) { if (idDi(x)) dove[idDi(x)] = ev; });
          });
        });
      });
      // dove mettere scritte, accordi e metronomo: prima della figura che comincia in quel momento
      function posa(rigoN, T, xml) {
        var r = righi[rigoN] ? rigoN : parti[0].righi[0];
        var voce = (M.voci[r] || [])[0];
        if (!voce) { var p = parti[righi[r].parte]; p.righi.some(function (x) { voce = (M.voci[x] || [])[0]; return !!voce; }); }
        var loc = righi[r].loc;
        if (!voce) { (M.prima[righi[r].parte] = M.prima[righi[r].parte] || []).push({ xml: xml, off: T, loc: loc }); return; }
        var ev = voce.ev[0];
        for (var i = 0; i < voce.ev.length; i++) { if (voce.ev[i].tipo !== 'clef' && num(voce.ev[i].t0) <= T + 1e-6) ev = voce.ev[i]; }
        ev.prima.push({ xml: xml, off: T - num(ev.t0), loc: loc });
      }
      function figuraA(rigoN, T) {         // la figura (nota, accordo o pausa) che sta suonando al tempo T
        var voce = (M.voci[rigoN] || [])[0], ev = null; if (!voce) return null;
        for (var i = 0; i < voce.ev.length; i++) { var x = voce.ev[i]; if ((x.tipo === 'note' || x.tipo === 'chord' || x.tipo === 'rest') && num(x.t0) <= T + 1e-6) ev = x; }
        return ev;
      }
      figli(meas).forEach(function (e) {
        var n = e.localName; if (n === 'staff' || n === 'mNum') return;
        var sid = rif(e.getAttribute('startid')), ts = e.getAttribute('tstamp');
        var evS = sid ? dove[sid] : null;
        var rigo = e.getAttribute('staff') || (evS ? evS.rigo : parti[0].righi[0]);
        rigo = String(rigo).split(/\s+/)[0];
        var T = evS ? num(evS.t0) : (ts !== null && ts !== '' ? tempoDi(ts) : 0);
        if (T < 0) T = 0;
        if (n === 'harm') {
          var testo = (e.textContent || '').replace(/\s+/g, ' ').trim(); if (!testo) return;
          var c = accordo(testo);
          if (!c) { avviso('accordo scritto in un modo che non riconosco: ' + testo); posa(rigo, T, { parole: [{ t: testo }], place: 'above' }); return; }
          posa(rigo, T, { accordo: c });
        } else if (n === 'dir' || n === 'dynam' || n === 'reh') {
          var pz = [];
          (function testi(x, stile) {
            for (var c2 = x.firstChild; c2; c2 = c2.nextSibling) {
              if (c2.nodeType === 3) { if (c2.nodeValue.replace(/\s+/g, ' ').trim()) pz.push({ t: c2.nodeValue.replace(/\s+/g, ' ').trim(), s: stile }); }
              else if (c2.nodeType === 1 && c2.localName === 'rend') testi(c2, { i: c2.getAttribute('fontstyle') === 'italic' || (stile && stile.i), b: c2.getAttribute('fontweight') === 'bold' || (stile && stile.b) });
              else if (c2.nodeType === 1 && c2.localName === 'lb') { /* a capo */ }
              else if (c2.nodeType === 1) testi(c2, stile);
            }
          })(e, null);
          if (!pz.length) return;
          if (n === 'dynam') posa(rigo, T, { dinamica: pz.map(function (x) { return x.t; }).join(' '), place: e.getAttribute('place') || 'below' });
          else posa(rigo, T, { parole: pz, place: e.getAttribute('place') || 'above' });
        } else if (n === 'tempo') {
          var mm = e.getAttribute('mm'), un = e.getAttribute('mm.unit');
          var scritta = '';
          for (var c3 = e.firstChild; c3; c3 = c3.nextSibling) { if (c3.nodeType === 3) scritta += c3.nodeValue; else if (c3.nodeType === 1 && !c3.getAttribute('glyph.auth') && !c3.getAttribute('glyph.name')) scritta += c3.textContent; }
          scritta = scritta.replace(/\s+/g, ' ').replace(/^\s*=\s*\d+(\.\d+)?\s*$/, '').trim();
          posa(rigo, T, { metronomo: mm && TIPO[un || '4'] ? { unita: TIPO[un || '4'], punti: parseInt(e.getAttribute('mm.dots') || '0', 10) || 0, mm: mm } : null,
            scritta: scritta, bpm: e.getAttribute('midi.bpm') || '', place: e.getAttribute('place') || 'above' });
        } else if (n === 'breath' || n === 'caesura') {
          if (sid) return;                 // già messo sulla sua nota
          var ev = figuraA(rigo, T);
          if (ev) (ev.extra = ev.extra || []).push(n === 'breath' ? 'breath-mark' : 'caesura'); else avviso('respiro senza nota');
        } else if (n === 'fermata') {
          if (sid) { if (!bersaglio(sid)) avviso('corona senza nota'); return; }
          var ev2 = figuraA(rigo, T);
          if (ev2) (ev2.ferm = ev2.ferm || []).push(e); else avviso('corona senza nota');
        } else if (n === 'tie' || n === 'slur' || n === 'trill' || n === 'mordent' || n === 'turn') {
          if ((n === 'trill' || n === 'mordent' || n === 'turn') && !bersaglio(sid)) avviso('abbellimento senza nota');
        } else avviso(n);
      });
      stato.misure.push(M);
      return M;
    }

    var cambi = null;                     // cambi di armatura, tempo, chiave in attesa della misura dopo
    function cambia(def) {
      var r = leggiDef(def, {});
      var su = def.localName === 'staffDef' ? [def.getAttribute('n')] : Object.keys(righi);
      cambi = stato.sospesi || { key: {}, clef: {}, meter: null };
      su.forEach(function (n) {
        if (!righi[n]) return;
        if (r.key && r.key !== stato.key[n]) { stato.key[n] = r.key; cambi.key[n] = r.key; }
        if (r.clef) { stato.clef[n] = r.clef; cambi.clef[n] = r.clef; }
      });
      if (r.meter) { stato.meter = r.meter; cambi.meter = r.meter; }
      if (def.localName === 'scoreDef') figli(def, 'staffGrp').forEach(function g(x) { figli(x).forEach(function (y) { if (y.localName === 'staffDef') { stato.sospesi = cambi; cambia(y); } else if (y.localName === 'staffGrp') g(y); }); });
      if (Object.keys(cambi.key).length || Object.keys(cambi.clef).length || cambi.meter) stato.sospesi = cambi;
    }
    var vista = false;
    (function giro(parent, volta) {
      figli(parent).forEach(function (e) {
        var n = e.localName;
        if (n === 'measure') {
          var M = misura(e, volta);
          if (volta) { if (!volta.prima) { volta.prima = M; } volta.ultima = M; }
          vista = true;
        } else if (n === 'section') giro(e, volta);
        else if (n === 'ending') { var v = { n: e.getAttribute('n') || '1', chiusa: e.getAttribute('lendsym') === 'angledown' || e.getAttribute('lendsym') === 'angleup', prima: null, ultima: null }; giro(e, v); }
        else if (n === 'scoreDef' || n === 'staffDef') { if (e !== sd0) cambia(e); }
        else if (n === 'sb') { if (vista) stato.sistema = true; }
        else if (n === 'pb') { if (vista) stato.pagina = true; }
        else if (n !== 'expansion' && n !== 'staffGrp') avviso(n);
      });
    })(score, null);

    // ---------------- divisioni: quante parti in un quarto (di solito 24)
    var div = ppq || 24;
    div = div * denominatori / mcd(div, denominatori);
    function D(f) { return Math.round(f.n * div / f.d); }

    // numeri delle legature di portamento aperte (1-6)
    var aperti = {};
    function numeroArco(s) { for (var k = 1; k <= 16; k++) { if (!aperti[k]) { aperti[k] = s; s.num = k; return k; } } s.num = 1; return 1; }

    function xmlChiave(c, loc) {
      var x = '<clef number="' + loc + '"><sign>' + esc((c.shape || 'G').replace(/^GG$/, 'G')) + '</sign>' + (c.line ? '<line>' + esc(c.line) + '</line>' : '');
      if (c.dis) { var o = ({ '8': 1, '15': 2, '22': 3 })[c.dis] || 0; if (o) x += '<clef-octave-change>' + (c.place === 'below' ? -o : o) + '</clef-octave-change>'; }
      return x + '</clef>';
    }
    function quinte(sig) { var m = /^(\d+)([sf])$/.exec(sig || ''); return m ? (m[2] === 's' ? 1 : -1) * parseInt(m[1], 10) : 0; }
    function xmlAttributi(at, parte, conDiv) {
      var x = '', rs = parte.righi;
      if (conDiv) x += '<divisions>' + div + '</divisions>';
      var ks = rs.filter(function (n) { return at.key[n] !== undefined; });
      if (ks.length) {
        var uguali = ks.length === rs.length && ks.every(function (n) { return at.key[n] === at.key[ks[0]]; });
        if (uguali) x += '<key><fifths>' + quinte(at.key[ks[0]]) + '</fifths></key>';
        else ks.forEach(function (n) { x += '<key number="' + righi[n].loc + '"><fifths>' + quinte(at.key[n]) + '</fifths></key>'; });
      }
      if (at.meter && at.meter.count && at.meter.unit) {
        var sym = at.meter.sym === 'common' ? ' symbol="common"' : (at.meter.sym === 'cut' ? ' symbol="cut"' : '');
        x += '<time' + sym + '><beats>' + esc(at.meter.count) + '</beats><beat-type>' + esc(at.meter.unit) + '</beat-type></time>';
      }
      if (at.tutto) x += '<staves>' + rs.length + '</staves>';
      rs.forEach(function (n) { if (at.clef[n]) x += xmlChiave(at.clef[n], righi[n].loc); });
      return x ? '<attributes>' + x + '</attributes>' : '';
    }
    function xmlPrima(p) {                // scritta, accordo o metronomo, con lo scarto dalla figura dove è scritto
      var off = Math.round(p.off * div), o = off ? '<offset>' + off + '</offset>' : '', st = '<staff>' + p.loc + '</staff>', v = p.xml;
      if (v.accordo) {
        var c = v.accordo;
        return '<harmony print-frame="no"><root><root-step>' + c.radice + '</root-step>' + (c.alt ? '<root-alter>' + c.alt + '</root-alter>' : '') + '</root><kind text="' + esc(c.sigla) + '">' + c.kind + '</kind>' +
          (c.basso ? '<bass><bass-step>' + c.basso + '</bass-step>' + (c.altBasso ? '<bass-alter>' + c.altBasso + '</bass-alter>' : '') + '</bass>' : '') + o + st + '</harmony>';
      }
      if (v.parole) {
        return '<direction placement="' + esc(v.place) + '"><direction-type>' + v.parole.map(function (w) {
          return '<words' + (w.s && w.s.i ? ' font-style="italic"' : '') + (w.s && w.s.b ? ' font-weight="bold"' : '') + '>' + esc(w.t) + '</words>';
        }).join('') + '</direction-type>' + o + st + '</direction>';
      }
      if (v.dinamica !== undefined) {
        var noti = /^(p{1,6}|f{1,6}|mp|mf|sf|sfp|sfpp|fp|rf|rfz|sfz|sffz|fz|n|pf|sfzp)$/.test(v.dinamica);
        return '<direction placement="' + esc(v.place) + '"><direction-type><dynamics>' + (noti ? '<' + v.dinamica + '/>' : '<other-dynamics>' + esc(v.dinamica) + '</other-dynamics>') + '</dynamics></direction-type>' + o + st + '</direction>';
      }
      var t = '';
      if (v.scritta) t += '<direction-type><words>' + esc(v.scritta) + '</words></direction-type>';
      if (v.metronomo) {
        t += '<direction-type><metronome><beat-unit>' + v.metronomo.unita + '</beat-unit>';
        for (var i = 0; i < v.metronomo.punti; i++) t += '<beat-unit-dot/>';
        t += '<per-minute>' + esc(v.metronomo.mm) + '</per-minute></metronome></direction-type>';
      }
      if (!t) return '';
      return '<direction placement="' + esc(v.place) + '">' + t + o + st + (v.bpm ? '<sound tempo="' + esc(v.bpm) + '"/>' : '') + '</direction>';
    }
    function xmlTesto(e) {                // le righe di testo sotto una nota
      var x = '';
      figli(e, 'verse').forEach(function (v) {
        var sy = figli(v, 'syl').filter(function (s) { return (s.textContent || '').trim(); }); if (!sy.length) return;
        x += '<lyric number="' + esc(v.getAttribute('n') || '1') + '">';
        // il numero della strofa (etichetta del verso) si scrive davanti alla prima sillaba: "1. In"
        var lab = figli(v, 'label')[0], pre = lab ? (lab.textContent || '').replace(/\s+/g, ' ').trim() : '';
        sy.forEach(function (s, i) {
          var wp = s.getAttribute('wordpos'), con = s.getAttribute('con');
          var sil = wp === 'i' ? 'begin' : (wp === 'm' ? 'middle' : (wp === 't' ? 'end' : (wp === 's' ? 'single' : (con === 'd' ? 'begin' : 'single'))));
          if (i) x += '<elision>\u203f</elision>';
          x += '<syllabic>' + sil + '</syllabic><text>' + esc((i === 0 && pre ? pre + '\u00a0' : '') + (s.textContent || '').replace(/\s+/g, ' ').trim()) + '</text>';
          if (i === sy.length - 1 && con === 'u') x += '<extend/>';
        });
        x += '</lyric>';
      });
      return x;
    }
    function xmlNota(ev, n, k, parte) {     // una nota (k = posto nell'accordo), una pausa o uno spazio
      var e = ev.el, x = '', loc = righi[ev.rigo].loc;
      if (ev.tipo === 'space') return '<forward><duration>' + D(ev.dur) + '</duration><voice>' + esc(ev.voce) + '</voice><staff>' + loc + '</staff></forward>';
      var pausa = ev.tipo === 'rest' || ev.tipo === 'mRest';
      var piccola = e.getAttribute('cue') === 'true' || (n && n.getAttribute('cue') === 'true');
      x += '<note>';
      if (ev.abbell) x += '<grace' + ((n || e).getAttribute('grace') === 'acc' ? '' : ((n || e).getAttribute('stem.mod') === '1slash' ? ' slash="yes"' : '')) + '/>';
      else if (piccola) x += '<cue/>';
      if (k > 0) x += '<chord/>';
      var id = n ? idDi(n) : idDi(e), sn = suNota[id] || null;
      if (pausa) {
        var pl = e.getAttribute('ploc'), ol = e.getAttribute('oloc');
        x += '<rest' + (ev.tipo === 'mRest' ? ' measure="yes"' : '') + (pl && ol ? '><display-step>' + esc(pl.toUpperCase()) + '</display-step><display-octave>' + esc(ol) + '</display-octave></rest>' : '/>');
      } else {
        var scr = n.getAttribute('accid'), ges = n.getAttribute('accid.ges');
        figli(n, 'accid').forEach(function (a) { scr = a.getAttribute('accid') || scr; ges = a.getAttribute('accid.ges') || ges; });
        var alt = scr && ALT[scr] !== undefined ? ALT[scr] : (ges && ALT[ges] !== undefined ? ALT[ges] : 0);
        x += '<pitch><step>' + esc((n.getAttribute('pname') || 'c').toUpperCase()) + '</step>' + (alt ? '<alter>' + alt + '</alter>' : '') + '<octave>' + esc(n.getAttribute('oct') || '4') + '</octave></pitch>';
      }
      if (!ev.abbell) x += '<duration>' + D(ev.dur) + '</duration>';
      if (!piccola || ev.abbell) {          // nelle note piccole (cue) la legatura si scrive solo tra i segni
        if (sn && sn.legaA) x += '<tie type="stop"/>';
        if (sn && sn.legaDa) x += '<tie type="start"/>';
      }
      x += '<voice>' + esc(ev.voce) + '</voice>';
      if (ev.tipo !== 'mRest') {
        var tp = TIPO[e.getAttribute('dur') || '4']; if (tp) x += '<type>' + tp + '</type>';
        for (var i = 0, p = parseInt(e.getAttribute('dots') || '0', 10) || 0; i < p; i++) x += '<dot/>';
      }
      if (!pausa && scr && ACC[scr]) x += '<accidental>' + ACC[scr] + '</accidental>';
      if (ev.tup.length) {
        var an = 1, nn = 1; ev.tup.forEach(function (t) { an *= t.num; nn *= t.base; });
        x += '<time-modification><actual-notes>' + an + '</actual-notes><normal-notes>' + nn + '</normal-notes></time-modification>';
      }
      var gambo = (n && n.getAttribute('stem.dir')) || e.getAttribute('stem.dir');
      if (!pausa && (gambo === 'up' || gambo === 'down')) x += '<stem>' + gambo + '</stem>';
      x += '<staff>' + loc + '</staff>';
      if (ev.trave && k === 0) x += '<beam number="1">' + ev.trave + '</beam>';
      // ---- segni sulla nota
      var no = '';
      if (sn && sn.legaA) no += '<tied type="stop"/>';
      if (sn && sn.legaDa) no += '<tied type="start"/>';
      if (sn) {
        sn.arcoA.forEach(function (s) { if (s.num) { no += '<slur type="stop" number="' + s.num + '"/>'; delete aperti[s.num]; s.chiuso = true; } else s.prima = true; });
        sn.arcoDa.forEach(function (s) {
          if (s.prima) { avviso('legatura di portamento che torna indietro'); return; }
          no += '<slur type="start" number="' + numeroArco(s) + '"' + (s.dir === 'above' || s.dir === 'below' ? ' placement="' + s.dir + '"' : '') + '/>';
        });
      }
      if (k === 0) {
        ev.tup.forEach(function (t, ti) {
          var num2 = ev.tup.length > 1 ? ' number="' + (ti + 1) + '"' : '';
          if (t.foglie[0] === e) no += '<tuplet type="start"' + num2 + (t.el.getAttribute('bracket.visible') === 'false' ? ' bracket="no"' : '') + '/>';
          if (t.foglie[t.foglie.length - 1] === e) no += '<tuplet type="stop"' + num2 + '/>';
        });
      }
      var orn = '', art = '', ferm = '';
      var sulla = [sn]; if (k === 0 && n && e !== n && suNota[idDi(e)]) sulla.push(suNota[idDi(e)]);
      sulla.forEach(function (s) {
        if (!s) return;
        s.orn.forEach(function (o) {
          var f = o.getAttribute('form');
          if (o.localName === 'trill') orn += '<trill-mark/>';
          else if (o.localName === 'mordent') orn += f === 'upper' ? '<inverted-mordent/>' : '<mordent/>';
          else orn += f === 'lower' ? '<inverted-turn/>' : '<turn/>';
        });
        s.art.forEach(function (a) { art += '<' + a + '/>'; });
        s.ferm.forEach(function (f) { ferm += xmlCorona(f); });
      });
      if (k === 0) {
        var su = [e]; if (n && n !== e) su.push(n);
        su.forEach(function (q) { figli(q, 'artic').forEach(function (a) { String(a.getAttribute('artic') || '').split(/\s+/).forEach(function (v) { if (ARTIC[v]) art = '<' + ARTIC[v] + '/>' + art; else if (v) avviso('segno ' + v); }); }); });
        (ev.extra || []).forEach(function (a) { art += '<' + a + '/>'; });
        (ev.ferm || []).forEach(function (f) { ferm += xmlCorona(f); });
      } else if (n) figli(n, 'artic').forEach(function (a) { String(a.getAttribute('artic') || '').split(/\s+/).forEach(function (v) { if (ARTIC[v]) art += '<' + ARTIC[v] + '/>'; }); });
      if (orn) no += '<ornaments>' + orn + '</ornaments>';
      if (art) no += '<articulations>' + art + '</articulations>';
      no += ferm;
      if (no) x += '<notations>' + no + '</notations>';
      // ---- testo
      if (!pausa) { if (k === 0 && n !== e) x += xmlTesto(e); x += xmlTesto(n); }
      return x + '</note>';
    }
    function xmlCorona(f) {
      var form = f.getAttribute('form'), place = f.getAttribute('place');
      var tipo = form === 'inv' || place === 'below' ? 'inverted' : ((form || place) ? 'upright' : '');
      return '<fermata' + (tipo ? ' type="' + tipo + '"' : '') + '/>';
    }

    stato.misure.forEach(function (M, mi) {
      var meas = M.el, sin = meas.getAttribute('left'), des = meas.getAttribute('right');
      parti.forEach(function (parte, pi) {
        var x = '<measure number="' + esc(M.n !== null && M.n !== '' ? M.n : String(mi + 1)) + '"' + (M.n === '0' ? ' implicit="yes"' : '') + '>';
        if (pi === 0 && (M.sistema || M.pagina)) x += '<print ' + (M.pagina ? 'new-page' : 'new-system') + '="yes"/>';
        // stanghetta di sinistra: ritornello che si apre, inizio di una volta
        var bl = '';
        if (sin === 'rptstart' || sin === 'rptboth') bl += '<bar-style>heavy-light</bar-style>';
        if (M.volta && M.volta.prima === M) bl += '<ending number="' + esc(M.volta.n) + '" type="start"/>';
        if (sin === 'rptstart' || sin === 'rptboth') bl += '<repeat direction="forward"/>';
        if (bl) x += '<barline location="left">' + bl + '</barline>';
        if (M.attr) x += xmlAttributi(M.attr, parte, mi === 0);
        (M.prima[pi] || []).forEach(function (p) { x += xmlPrima(p); });
        var pos = ZERO, scritte = 0;
        parte.righi.forEach(function (rn) {
          (M.voci[rn] || []).forEach(function (voce) {
            if (scritte && D(pos) > 0) x += '<backup><duration>' + D(pos) + '</duration></backup>';
            pos = ZERO; scritte++;
            voce.ev.forEach(function (ev) {
              ev.prima.forEach(function (p) { x += xmlPrima(p); });
              if (ev.tipo === 'clef') { x += '<attributes>' + xmlChiave({ shape: ev.el.getAttribute('shape'), line: ev.el.getAttribute('line'), dis: ev.el.getAttribute('dis'), place: ev.el.getAttribute('dis.place') }, righi[rn].loc) + '</attributes>'; return; }
              if (ev.tipo === 'chord') figli(ev.el, 'note').forEach(function (n, k) { x += xmlNota(ev, n, k, parte); });
              else if (ev.tipo === 'note') x += xmlNota(ev, ev.el, 0, parte);
              else x += xmlNota(ev, null, 0, parte);
              pos = piu(pos, ev.dur);
            });
          });
        });
        // stanghetta di destra
        var br = '';
        var stile = ({ end: 'light-heavy', dbl: 'light-light', rptend: 'light-heavy', rptboth: 'light-heavy', dashed: 'dashed', dotted: 'dotted', invis: 'none', heavy: 'heavy', dbldashed: 'dashed', dbldotted: 'dotted' })[des || ''];
        if (stile) br += '<bar-style>' + stile + '</bar-style>';
        if (M.volta && M.volta.ultima === M) br += '<ending number="' + esc(M.volta.n) + '" type="' + (M.volta.chiusa ? 'stop' : 'discontinue') + '"/>';
        if (des === 'rptend' || des === 'rptboth') br += '<repeat direction="backward"/>';
        if (br) x += '<barline location="right">' + br + '</barline>';
        parte.misure.push(x + '</measure>');
      });
    });
    archi.forEach(function (s) { if (s.num && !s.chiuso) avviso('legatura di portamento rimasta aperta'); });

    var out = '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">\n<score-partwise version="3.1">\n';
    if (opz.titolo || opz.numero) out += '<work>' + (opz.numero ? '<work-number>' + esc(opz.numero) + '</work-number>' : '') + (opz.titolo ? '<work-title>' + esc(opz.titolo) + '</work-title>' : '') + '</work>\n';
    out += '<identification><encoding><software>' + esc(opz.programma || 'Canti e Spartiti') + '</software>' + (opz.data ? '<encoding-date>' + esc(opz.data) + '</encoding-date>' : '') + '</encoding></identification>\n';
    out += '<part-list>' + parti.map(function (p) { return '<score-part id="' + p.id + '"><part-name' + (p.nome ? '>' + esc(p.nome) : ' print-object="no">' + esc(opz.parte || 'Canto')) + '</part-name></score-part>'; }).join('') + '</part-list>\n';
    parti.forEach(function (p) { out += '<part id="' + p.id + '">\n' + p.misure.join('\n') + '\n</part>\n'; });
    out += '</score-partwise>\n';
    return { xml: out, avvisi: Object.keys(avvisi).map(function (k) { return avvisi[k] > 1 ? k + ' (' + avvisi[k] + ')' : k; }) };
  }

  // ------------------------------------------------------------------ file .zip
  // Solo quello che serve: nomi in UTF-8, niente zip64, compressione "deflate" fatta dal browser.
  var CRC = null;
  function crc32(b) {
    if (!CRC) { CRC = new Int32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); CRC[n] = c; } }
    var x = -1;
    for (var i = 0; i < b.length; i++) x = CRC[(x ^ b[i]) & 255] ^ (x >>> 8);
    return (x ^ -1) >>> 0;
  }
  function utf8(s) { return new TextEncoder().encode(s); }
  function inTesto(b) { return new TextDecoder('utf-8').decode(b).replace(/^\ufeff/, ''); }
  function conFlusso(dati, flusso) {
    return new Response(new Blob([dati]).stream().pipeThrough(flusso)).arrayBuffer().then(function (b) { return new Uint8Array(b); });
  }
  // Il browser sa fare e disfare i file gzip (anche i telefoni non recentissimi); dentro un gzip c'è lo stesso
  // "deflate" degli zip, con un'intestazione davanti e controllo e lunghezza in coda.
  function comprimi(dati) {
    if (typeof CompressionStream === 'undefined' || dati.length < 64) return Promise.resolve(null);
    return conFlusso(dati, new CompressionStream('gzip')).then(function (g) {
      var p = 10, f = g[3];
      if (f & 4) p += 2 + (g[p] | (g[p + 1] << 8));
      if (f & 8) { while (g[p++]) { /* nome */ } }
      if (f & 16) { while (g[p++]) { /* commento */ } }
      if (f & 2) p += 2;
      return g.subarray(p, g.length - 8);
    }).catch(function () { return null; });
  }
  function espandi(dati, crc, lung) {
    if (typeof DecompressionStream === 'undefined') return Promise.reject(new Error('questo apparecchio non riesce ad aprire i file compressi (aggiorna \u201cAndroid System WebView\u201d dal Play Store)'));
    var g = new Uint8Array(dati.length + 18);
    g.set([0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 255]); g.set(dati, 10);
    var v = new DataView(g.buffer); v.setUint32(dati.length + 10, crc, true); v.setUint32(dati.length + 14, lung >>> 0, true);
    return conFlusso(g, new DecompressionStream('gzip')).catch(function () { throw new Error('file .zip rovinato'); });
  }
  function zip() {
    var d = new Date(), ora = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), giorno = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    var voci = [], pezzi = [], pos = 0, nomi = {};
    return {
      quanti: function () { return voci.length; },
      aggiungi: function (nome, dati) {
        if (nomi[nome]) return Promise.reject(new Error('due file con lo stesso nome: ' + nome));
        nomi[nome] = true;
        var b = typeof dati === 'string' ? utf8(dati) : dati, nb = utf8(nome), crc = crc32(b);
        return comprimi(b).then(function (c) {
          var met = c && c.length < b.length ? 8 : 0, corpo = met ? c : b;
          var h = new Uint8Array(30 + nb.length), v = new DataView(h.buffer);
          v.setUint32(0, 0x04034b50, true); v.setUint16(4, 20, true); v.setUint16(6, 0x0800, true); v.setUint16(8, met, true);
          v.setUint16(10, ora, true); v.setUint16(12, giorno, true); v.setUint32(14, crc, true);
          v.setUint32(18, corpo.length, true); v.setUint32(22, b.length, true); v.setUint16(26, nb.length, true);
          h.set(nb, 30);
          voci.push({ nome: nb, crc: crc, met: met, c: corpo.length, u: b.length, pos: pos });
          pezzi.push(h, met ? corpo.slice() : corpo); pos += h.length + corpo.length;
        });
      },
      chiudi: function () {
        var inizio = pos;
        voci.forEach(function (e) {
          var h = new Uint8Array(46 + e.nome.length), v = new DataView(h.buffer);
          v.setUint32(0, 0x02014b50, true); v.setUint16(4, 20, true); v.setUint16(6, 20, true); v.setUint16(8, 0x0800, true); v.setUint16(10, e.met, true);
          v.setUint16(12, ora, true); v.setUint16(14, giorno, true); v.setUint32(16, e.crc, true); v.setUint32(20, e.c, true); v.setUint32(24, e.u, true);
          v.setUint16(28, e.nome.length, true); v.setUint32(42, e.pos, true);
          h.set(e.nome, 46); pezzi.push(h); pos += h.length;
        });
        var f = new Uint8Array(22), w = new DataView(f.buffer);
        w.setUint32(0, 0x06054b50, true); w.setUint16(8, voci.length, true); w.setUint16(10, voci.length, true); w.setUint32(12, pos - inizio, true); w.setUint32(16, inizio, true);
        pezzi.push(f); pos += 22;
        var out = new Uint8Array(pos), o = 0;
        pezzi.forEach(function (x) { out.set(x, o); o += x.length; });
        pezzi = [];
        return out;
      }
    };
  }
  function unzip(dati) {
    var b = dati instanceof Uint8Array ? dati : new Uint8Array(dati), v = new DataView(b.buffer, b.byteOffset, b.byteLength), fine = -1;
    for (var i = b.length - 22; i >= 0 && i >= b.length - 22 - 65535; i--) { if (v.getUint32(i, true) === 0x06054b50) { fine = i; break; } }
    if (fine < 0) throw new Error('il file non \u00e8 uno zip');
    var n = v.getUint16(fine + 10, true), p = v.getUint32(fine + 16, true), voci = {}, nomi = [];
    for (var k = 0; k < n; k++) {
      if (p + 46 > b.length || v.getUint32(p, true) !== 0x02014b50) throw new Error('file .zip rovinato');
      var ln = v.getUint16(p + 28, true), le = v.getUint16(p + 30, true), lc = v.getUint16(p + 32, true);
      var nome = inTesto(b.subarray(p + 46, p + 46 + ln)).replace(/\\/g, '/');
      if (!/\/$/.test(nome)) { voci[nome] = { met: v.getUint16(p + 10, true), crc: v.getUint32(p + 16, true), c: v.getUint32(p + 20, true), u: v.getUint32(p + 24, true), pos: v.getUint32(p + 42, true) }; nomi.push(nome); }
      p += 46 + ln + le + lc;
    }
    function leggi(nome) {
      var e = voci[nome];
      if (!e) return Promise.reject(new Error('nel file manca ' + nome));
      if (e.u > 32 * 1024 * 1024) return Promise.reject(new Error(nome + ' \u00e8 troppo grande'));
      var q = e.pos;
      if (q + 30 > b.length || v.getUint32(q, true) !== 0x04034b50) return Promise.reject(new Error('file .zip rovinato'));
      var da = q + 30 + v.getUint16(q + 26, true) + v.getUint16(q + 28, true), corpo = b.subarray(da, da + e.c);
      if (e.met === 0) return Promise.resolve(corpo);
      if (e.met !== 8) return Promise.reject(new Error('compressione non conosciuta in ' + nome));
      return espandi(corpo, e.crc, e.u);
    }
    return { nomi: nomi, grandezza: function (nome) { return voci[nome] ? voci[nome].u : -1; }, leggi: leggi, testo: function (nome) { return leggi(nome).then(inTesto); } };
  }

  // ------------------------------------------------------------------ salvare un file fuori dall'app
  function b64(bytes) { var s = ''; for (var i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); }
  function daB64(t) { var s = atob(t), b = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; }
  // Sul PC (e nel browser) il file viene scaricato. Sul telefono passa ad Android a pezzi, e poi Android chiede
  // dove salvarlo oppure apre "Condividi".
  function salva(nome, dati, mime, modo) {
    var bytes = typeof dati === 'string' ? utf8(dati) : dati, A = window.Android;
    if (A && A.outStart) {
      if (!A.outStart()) throw new Error('non riesco a preparare il file');
      for (var i = 0; i < bytes.length; i += 300000) { if (!A.outChunk(b64(bytes.subarray(i, i + 300000)))) throw new Error('non riesco a scrivere il file (memoria piena?)'); }
      if (modo === 'condividi') A.outShare(nome, mime); else A.outSave(nome, mime);
      return;
    }
    var a = document.createElement('a'), url = URL.createObjectURL(new Blob([bytes], { type: mime }));
    a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  }
  // Un file che Android ha messo da parte (scelto dall'utente o arrivato da un'altra app): lo legge a pezzi.
  function daAndroid(lung) {
    var A = window.Android, out = new Uint8Array(lung), CH = 384 * 1024;
    for (var off = 0; off < lung; off += CH) {
      var t = A.pdfChunk(off, Math.min(CH, lung - off));
      if (!t) throw new Error('non riesco a leggere il file');
      out.set(daB64(t), off);
    }
    return out;
  }

  // ------------------------------------------------------------------ il testo sotto le note, per la ricerca
  function senzaEntita(t) { return t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&'); }
  function righe(src) {
    var r = {}, m, s;
    src = src || '';
    if (/<mei[\s>]/.test(src.slice(0, 3000))) {
      var reV = /<verse\b([^>]*)>([\s\S]*?)<\/verse>/g;
      while ((m = reV.exec(src))) {
        var kn = /\bn="([^"]*)"/.exec(m[1]), k = kn ? kn[1] : '1', reS = /<syl\b([^>]*)>([^<]*)<\/syl>/g;
        while ((s = reS.exec(m[2]))) {
          var wp = /wordpos="(\w)"/.exec(s[1]), con = /\bcon="(\w)"/.exec(s[1]);
          var continua = wp ? (wp[1] === 'i' || wp[1] === 'm') : !!(con && con[1] === 'd');
          (r[k] = r[k] || []).push(senzaEntita(s[2]).replace(/\u203f/g, ' ').trim() + (continua ? '' : ' '));
        }
      }
    } else {
      var reL = /<lyric\b([^>]*)>([\s\S]*?)<\/lyric>/g;
      while ((m = reL.exec(src))) {
        var kn2 = /number="([^"]*)"/.exec(m[1]), k2 = kn2 ? kn2[1] : '1', reT = /(?:<syllabic>(\w+)<\/syllabic>\s*)?<text[^>]*>([^<]*)<\/text>/g;
        while ((s = reT.exec(m[2]))) (r[k2] = r[k2] || []).push(senzaEntita(s[2]).replace(/\u203f/g, ' ') + (s[1] === 'begin' || s[1] === 'middle' ? '' : ' '));
      }
    }
    return Object.keys(r).sort().map(function (k) { return r[k].join('').replace(/\s+/g, ' ').trim().replace(/^\d{1,2}[.)]?\s+(?=\S)/, ''); });
  }

  window.Esporta = { musicxml: musicxml, accordo: accordo, zip: zip, unzip: unzip, salva: salva, daAndroid: daAndroid, righe: righe, crc32: crc32, utf8: utf8, inTesto: inTesto, b64: b64, daB64: daB64 };
})();
