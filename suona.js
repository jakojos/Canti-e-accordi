/* Canti e Spartiti - ascolto degli spartiti
 *
 * Le note e i tempi vengono da Verovio (la "timemap" dello spartito nella tonalità che si vede,
 * con i ritornelli già svolti); i suoni sono note vere registrate una ogni tre semitoni
 * (cartella suoni/, ricavate dal soundfont FluidR3_GM di Frank Wen, licenza MIT) e suonate
 * con Web Audio. Funziona senza Internet, sul PC e sul telefono. */
(function () {
  'use strict';

  var STRUMENTI = [
    ['pianoforte', 'Pianoforte'], ['organo', 'Organo'], ['flauto', 'Flauto'], ['clarinetto', 'Clarinetto'],
    ['tromba', 'Tromba'], ['archi', 'Archi'], ['chitarra', 'Chitarra'], ['coro', 'Coro (Aah)']
  ];
  var ctx = null, uscita = null;
  var banche = {};            // strumento -> { info, buf: {nota: AudioBuffer}, midi: [note], pronto: Promise }

  function contesto() {
    if (!ctx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) throw new Error('questo dispositivo non pu\u00f2 suonare');
      ctx = new AC();
      uscita = catena(ctx);
    }
    return ctx;
  }
  // volume generale + un compressore leggero (più voci insieme non devono distorcere)
  function catena(c) {
    var g = c.createGain(); g.gain.value = 0.8;
    var comp = c.createDynamicsCompressor();
    comp.threshold.value = -12; comp.knee.value = 10; comp.ratio.value = 4; comp.attack.value = 0.005; comp.release.value = 0.25;
    g.connect(comp); comp.connect(c.destination);
    return g;
  }
  function caricaScript(src) {
    return new Promise(function (ok, ko) {
      var s = document.createElement('script'); s.src = src;
      s.onload = function () { ok(); };
      s.onerror = function () { s.remove(); ko(new Error('suono non trovato')); };
      document.head.appendChild(s);
    });
  }
  function daBase64(b64) {
    var bin = atob(b64), n = bin.length, u = new Uint8Array(n);
    for (var i = 0; i < n; i++) u[i] = bin.charCodeAt(i);
    return u.buffer;
  }
  // carica e decodifica i campioni di uno strumento (una volta sola)
  var usati = [];
  function usato(chiave) {
    // tiene in memoria solo gli ultimi due strumenti usati (ogni strumento decodificato pesa una quindicina di MB)
    usati = usati.filter(function (k) { return k !== chiave; }); usati.push(chiave);
    while (usati.length > 2) delete banche[usati.shift()];
  }
  function carica(chiave, c) {
    if (banche[chiave]) { usato(chiave); return banche[chiave].pronto; }
    var b = banche[chiave] = { buf: {}, info: null, midi: [] };
    b.pronto = (window.SUONI && window.SUONI[chiave] ? Promise.resolve() : caricaScript('suoni/' + chiave + '.js')).then(function () {
      var info = window.SUONI && window.SUONI[chiave];
      if (!info || !info.note) throw new Error('suono non trovato');
      b.info = info;
      var ac = c || contesto();
      return Promise.all(Object.keys(info.note).map(function (k) {
        return new Promise(function (ok, ko) {
          ac.decodeAudioData(daBase64(info.note[k]), function (ab) { b.buf[k] = ab; ok(); }, function () { ko(new Error('suono non leggibile')); });
        });
      }));
    }).then(function () {
      b.midi = Object.keys(b.buf).map(Number).sort(function (x, y) { return x - y; });
      usato(chiave);
      return b;
    }).catch(function (e) { delete banche[chiave]; throw e; });
    return b.pronto;
  }

  // curve della dissolvenza a potenza costante
  var SALE = new Float32Array(33), SCENDE = new Float32Array(33);
  (function () { for (var i = 0; i <= 32; i++) { SALE[i] = Math.sin(i / 32 * Math.PI / 2); SCENDE[i] = Math.cos(i / 32 * Math.PI / 2); } })();

  // suona una nota: c contesto, out nodo d'uscita, b banca, midi altezza, t inizio (s), dur durata (s), vol volume
  // ritorna i nodi sorgente (per poterli fermare)
  function nota(c, out, b, midi, t, dur, vol) {
    var ms = b.midi, base = ms[0];
    for (var i = 1; i < ms.length; i++) if (Math.abs(ms[i] - midi) < Math.abs(base - midi)) base = ms[i];
    var info = b.info, buf = b.buf[base];
    // il campione più vicino, portato all'altezza giusta (e corretto se è registrato un po' calante o crescente)
    var rate = Math.pow(2, (midi - base) / 12 - ((info.cent && info.cent[base]) || 0) / 1200);
    var g = c.createGain(); g.connect(out);
    var rel = info.tenuto ? 0.08 : 0.14;                 // rilascio dopo la fine della nota
    var fine = t + Math.max(0.04, dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.setValueAtTime(vol, fine);
    g.gain.setTargetAtTime(0, fine, rel / 3);
    var nodi = [];
    function sorg() { var s = c.createBufferSource(); s.buffer = buf; s.playbackRate.value = rate; nodi.push(s); return s; }
    var ciclo = info.tenuto && ((info.cicli && info.cicli[base]) || info.ciclo);
    if (!ciclo || (fine - t) * rate <= ciclo[1]) {
      var s = sorg(); s.connect(g); s.start(t); s.stop(fine + rel * 2);
    } else {
      // nota più lunga del campione: ripete la parte tenuta [a, b] con una dissolvenza incrociata.
      // Il punto a è scelto (da sviluppo/suoni/cicli.py) dove l'onda combacia con quella in b: se combacia bene
      // la dissolvenza è lineare, altrimenti (archi, coro: tante voci insieme) a potenza costante.
      var a = ciclo[0], bb = ciclo[1], xf = 0.16 / rate, lin = !(ciclo[2] < 0.8);
      var tt = t, off = 0, primo = true;
      while (tt < fine) {
        var s2 = sorg(), gg = c.createGain();
        s2.connect(gg); gg.connect(g);
        if (primo) gg.gain.setValueAtTime(1, tt);
        else if (lin) { gg.gain.setValueAtTime(0, tt); gg.gain.linearRampToValueAtTime(1, tt + xf); }
        else { gg.gain.setValueAtTime(0, tt); gg.gain.setValueCurveAtTime(SALE, tt, xf); }
        var cambio = tt + (bb - off) / rate;             // quando questo pezzo arriva al punto b
        if (cambio < fine) {
          if (lin) { gg.gain.setValueAtTime(1, cambio); gg.gain.linearRampToValueAtTime(0, cambio + xf); }
          else gg.gain.setValueCurveAtTime(SCENDE, cambio, xf);
          s2.start(tt, off); s2.stop(cambio + xf + 0.02);
        } else { s2.start(tt, off); s2.stop(fine + rel * 2); }
        tt = cambio; off = a; primo = false;
      }
    }
    return nodi;
  }

  // ---------------------------------------------------------------- dallo spartito alla sequenza
  function attr(el, n) { return el.getAttribute(n) || ''; }
  function idDi(el) { return el.getAttribute('xml:id') || el.getAttribute('id') || ''; }
  var LETT = ['c', 'd', 'e', 'f', 'g', 'a', 'b'], SEMI = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
  var ALT = { s: 1, f: -1, n: 0, ss: 2, x: 2, ff: -2 };
  function gradino(n) { return parseInt(attr(n, 'oct') || '0', 10) * 7 + LETT.indexOf(attr(n, 'pname')); }
  // articolazioni di una nota (scritte sulla nota o sul suo accordo, come attributo o come elemento)
  function articDi(n, ch) {
    var v = attr(n, 'artic');
    [n, ch].forEach(function (e) {
      if (!e) return;
      if (e !== n) v += ' ' + attr(e, 'artic');
      for (var k = e.firstChild; k; k = k.nextSibling) if (k.nodeType === 1 && k.localName === 'artic') v += ' ' + attr(k, 'artic');
    });
    return v.replace(/\s+/g, ' ').trim();
  }
  /* Come suona una nota della sequenza alla velocità bpm: [{ dt, dur, midi, vol }], tempi in secondi dall'attacco.
   * Una nota staccata dura la metà, una sotto una legatura di portamento arriva fino alla nota dopo, le altre
   * lasciano un respiro piccolissimo (così le note ribattute si distinguono); accento e marcato suonano più forte;
   * trillo, mordente e gruppetto diventano note vere, con la nota vicina presa dalla tonalità. */
  function pezzi(r, bpm) {
    var D = r.d * 60 / bpm, art = ' ' + (r.art || '') + ' ', vol = 1, dur;
    if (/ (stacciss|spicc) /.test(art)) dur = Math.max(0.05, D * 0.3);
    else if (/ stacc /.test(art)) dur = Math.max(0.06, D * 0.5);
    else if (r.leg) dur = D + 0.03;
    else if (/ ten /.test(art) || r.corona) dur = D;
    else dur = D - Math.min(0.05, D * 0.1);
    if (/ marc /.test(art)) vol = 1.4; else if (/ acc /.test(art)) vol = 1.25;
    var a = r.abb;
    if (!a || D < 0.16) return [{ dt: 0, dur: dur, midi: r.midi, vol: vol }];
    var out = [], u, n, i;
    function p(dt, d, midi, v) { out.push({ dt: dt, dur: Math.max(0.05, d), midi: midi, vol: vol * v }); }
    if (a.tipo === 'trill') {
      // nota scritta e nota sopra che si alternano, una dozzina al secondo; finisce sulla nota scritta, un po' più lunga
      n = Math.max(3, Math.round(D / 0.085)); if (n % 2 === 0) n++;
      u = D / (n + 1);
      for (i = 0; i < n; i++) p(i * u, i === n - 1 ? dur - i * u : u + 0.02, i % 2 ? a.su : r.midi, i ? 0.85 : 1);
    } else if (a.tipo === 'mordent') {
      // nota scritta, nota sotto (o sopra, se è un mordente superiore) e di nuovo la nota scritta
      u = Math.min(D / 4, 0.075);
      p(0, u + 0.02, r.midi, 1); p(u, u + 0.02, a.forma === 'upper' ? a.su : a.giu, 0.85); p(2 * u, dur - 2 * u, r.midi, 0.9);
    } else {
      // gruppetto: sopra, nota, sotto, nota (rovesciato: sotto, nota, sopra, nota); se è scritto dopo la nota arriva alla fine
      var giro = a.forma === 'lower' ? [a.giu, r.midi, a.su, r.midi] : [a.su, r.midi, a.giu, r.midi];
      if (a.dopo) {
        u = Math.min(D / 8, 0.11); var t0 = D - 4 * u;
        p(0, t0 + 0.02, r.midi, 1);
        for (i = 0; i < 4; i++) p(t0 + i * u, i === 3 ? dur - t0 - 3 * u : u + 0.02, giro[i], 0.85);
      } else {
        u = Math.min(D / 4, 0.11);
        for (i = 0; i < 4; i++) p(i * u, i === 3 ? dur - 3 * u : u + 0.02, giro[i], i ? 0.85 : 1);
      }
    }
    return out;
  }
  /* Legge dal documento caricato in Verovio (tk) e dal suo MEI (testo) la sequenza da suonare:
   *   note: [{ q, d, midi, id, mel, cue, leg, art, abb }]  q = inizio in quarti (ritornelli svolti, corone allungate), d = durata in quarti;
   *         leg = sotto una legatura di portamento (si attacca alla nota dopo), art = articolazioni ("stacc acc"...),
   *         abb = abbellimento da suonare { tipo: trill | mordent | turn, forma, dopo, su, giu } con le note vicine già calcolate
   *   luci: [{ q, on: [id], off: [id] }]    per colorare le note mentre suonano (id come nel disegno)
   *   fine: durata totale in quarti; bpm: velocità secondo Verovio (120 se lo spartito non la dice); misure: [{ q, id }]
   *   diNota: id della nota scritta -> la nota che la suona (una nota legata rimanda a quella da cui parte la legatura) */
  function sequenza(tk, meiTesto) {
    var doc = new DOMParser().parseFromString(meiTesto, 'application/xml');
    var melodia = {}, piccola = {}, corona = {}, legaA = {}, altezze = {};
    var notina = {}, legato = {}, artDi = {}, abbDi = {}, notaInfo = {}, ordine = [], posOrd = {}, noteAcc = {}, archi = [];
    var tutte = doc.getElementsByTagName('*');
    var misure = [];
    for (var i = 0; i < tutte.length; i++) if (tutte[i].localName === 'measure') misure.push(tutte[i]);
    function figli(el, nome) { var r = [], all = el.getElementsByTagName('*'); for (var j = 0; j < all.length; j++) if (all[j].localName === nome) r.push(all[j]); return r; }
    misure.forEach(function (m) {
      var righi = figli(m, 'staff');
      var primoRigo = null;
      righi.forEach(function (st) { if (!primoRigo || parseInt(attr(st, 'n') || '1', 10) < parseInt(attr(primoRigo, 'n') || '1', 10)) primoRigo = st; });
      righi.forEach(function (st) {
        var strati = figli(st, 'layer');
        var scelto = null;
        strati.forEach(function (ly) {
          var ns = figli(ly, 'note');
          ns.forEach(function (n) {
            var id = idDi(n), ch = n.parentNode && n.parentNode.localName === 'chord' ? n.parentNode : null;
            if (attr(n, 'cue') === 'true' || attr(n, 'grace') || (ch && attr(ch, 'cue') === 'true')) piccola[id] = 1;
            // le notine scritte in piccolo (non gli abbellimenti veri, che hanno il loro tempo) non si suonano
            if (piccola[id] && !attr(n, 'grace') && !(ch && attr(ch, 'grace'))) notina[id] = 1;
            notaInfo[id] = { el: n, rigo: attr(st, 'n') || '1', mis: idDi(m), ly: ly };
            posOrd[id] = ordine.length; ordine.push({ id: id, rigo: attr(st, 'n') || '1', strato: ly });
            if (ch) (noteAcc[idDi(ch)] = noteAcc[idDi(ch)] || []).push(id);
            var a = articDi(n, ch); if (a) artDi[id] = a;
          });
          var vere = ns.filter(function (n) { return !piccola[idDi(n)]; });
          if (st === primoRigo && vere.length && (!scelto || parseInt(attr(ly, 'n') || '1', 10) < parseInt(attr(scelto, 'n') || '1', 10))) scelto = ly;
        });
        if (scelto) {
          // negli accordi la melodia è la nota più alta: si decide dopo, quando si conoscono le altezze
          figli(scelto, 'note').forEach(function (n) {
            if (piccola[idDi(n)]) return;
            var ch = n.parentNode && n.parentNode.localName === 'chord' ? idDi(n.parentNode) : '';
            melodia[idDi(n)] = ch || '-';
          });
        }
      });
      figli(m, 'fermata').forEach(function (f) {
        var s = attr(f, 'startid').replace(/^#/, ''); if (!s) return;
        corona[s] = 1;
      });
      figli(m, 'tie').forEach(function (t) {
        var a = attr(t, 'startid').replace(/^#/, ''), b = attr(t, 'endid').replace(/^#/, '');
        if (a && b) legaA[b] = a;
      });
      figli(m, 'slur').forEach(function (t) {
        var a = attr(t, 'startid').replace(/^#/, ''), b = attr(t, 'endid').replace(/^#/, '');
        if (a && b) archi.push([a, b]);
      });
      ['trill', 'mordent', 'turn'].forEach(function (tipo) {
        figli(m, tipo).forEach(function (o) {
          var s = attr(o, 'startid').replace(/^#/, ''); if (!s) return;
          abbDi[s] = { tipo: tipo, forma: attr(o, 'form'), dopo: attr(o, 'delayed') === 'true', su: attr(o, 'accidupper'), giu: attr(o, 'accidlower') };
        });
      });
    });
    // legature di portamento: dalla prima nota all'ultima (esclusa) ogni nota della stessa voce si attacca alla seguente
    archi.forEach(function (ar) {
      var A = noteAcc[ar[0]] || [ar[0]], B = noteAcc[ar[1]] || [ar[1]];
      var ia = posOrd[A[0]], ib = posOrd[B[0]];
      if (ia === undefined || ib === undefined || ib <= ia) return;
      var k0 = ordine[ia];
      for (var j = ia; j < ib; j++) if (ordine[j].rigo === k0.rigo && ordine[j].strato === k0.strato) legato[ordine[j].id] = 1;
    });
    // abbellimento scritto su un accordo: vale per la nota più alta
    Object.keys(abbDi).forEach(function (cid) {
      var ns = noteAcc[cid]; if (!ns) return;
      var alta = ns[0];
      ns.forEach(function (x) { if (gradino(notaInfo[x].el) > gradino(notaInfo[alta].el)) alta = x; });
      abbDi[alta] = abbDi[cid];
    });
    // armatura in vigore misura per misura (per le note vicine degli abbellimenti)
    var armGen = '', armRigo = {}, armDi = {};
    for (i = 0; i < tutte.length; i++) {
      var e0 = tutte[i], nm0 = e0.localName;
      if (nm0 === 'measure') { var cp = {}; Object.keys(armRigo).forEach(function (k) { cp[k] = armRigo[k]; }); armDi[idDi(e0)] = { gen: armGen, rigo: cp }; continue; }
      var sg = nm0 === 'keySig' ? attr(e0, 'sig') : ((nm0 === 'scoreDef' || nm0 === 'staffDef') ? (attr(e0, 'keysig') || attr(e0, 'key.sig')) : '');
      if (!sg) continue;
      var sd = e0; while (sd && sd.localName !== 'staffDef') sd = sd.parentNode;
      if (sd && sd.nodeType === 1 && attr(sd, 'n')) armRigo[attr(sd, 'n')] = sg; else { armGen = sg; armRigo = {}; }
    }
    function alterati(sig) {
      var mm = /^(\d)([sf])$/.exec(sig || ''), r = {};
      if (mm) (mm[2] === 's' ? ['f', 'c', 'g', 'd', 'a', 'e', 'b'] : ['b', 'e', 'a', 'd', 'g', 'c', 'f']).slice(0, +mm[1]).forEach(function (l) { r[l] = mm[2] === 's' ? 1 : -1; });
      return r;
    }
    // la nota accanto (dir = 1 sopra, -1 sotto) a quella scritta, secondo l'armatura e i segni già scritti nella misura
    function vicina(sid, p, dir, forzata) {
      var inf = notaInfo[sid]; if (!inf) return p + 2 * dir;
      var n = inf.el, i0 = LETT.indexOf(attr(n, 'pname')), o = parseInt(attr(n, 'oct'), 10);
      if (i0 < 0 || isNaN(o)) return p + 2 * dir;
      var j = i0 + dir; if (j > 6) { j = 0; o++; } else if (j < 0) { j = 6; o--; }
      var l = LETT[j], alt;
      if (forzata && ALT[forzata] !== undefined) alt = ALT[forzata];
      else {
        var ar = armDi[inf.mis] || { gen: '', rigo: {} };
        alt = alterati(ar.rigo[inf.rigo] || ar.gen)[l] || 0;
        var prima = figli(inf.ly, 'note');
        for (var k = 0; k < prima.length && prima[k] !== n; k++) {
          if (attr(prima[k], 'pname') !== l || parseInt(attr(prima[k], 'oct'), 10) !== o) continue;
          var w = attr(prima[k], 'accid');
          for (var c = prima[k].firstChild; c; c = c.nextSibling) if (c.nodeType === 1 && c.localName === 'accid' && attr(c, 'accid')) w = attr(c, 'accid');
          if (w && ALT[w] !== undefined) alt = ALT[w];
        }
      }
      var m2 = 12 * (o + 1) + SEMI[l] + alt, diff = (m2 - p) * dir;
      if (diff < 1) m2 = p + dir; else if (diff > 2) m2 = p + 2 * dir;     // sempre a un semitono o a un tono
      return m2;
    }
    function abbPer(sid, p) {
      var a = abbDi[sid]; if (!a) return null;
      return { tipo: a.tipo, forma: a.forma, dopo: a.dopo, su: vicina(sid, p, 1, a.su), giu: vicina(sid, p, -1, a.giu) };
    }
    // "Fine" e "D.C. al Fine" scritti sullo spartito
    var fineMis = '', fineNota = '', daCapo = false;
    misure.forEach(function (m) {
      figli(m, 'dir').forEach(function (d) {
        var t = (d.textContent || '').replace(/\s+/g, ' ').trim();
        if (/^\(?\s*fine\s*\)?\.?$/i.test(t)) {
          if (fineMis) return;
          fineMis = idDi(m);
          var f = figli(m, 'fermata')[0]; fineNota = f ? attr(f, 'startid').replace(/^#/, '') : '';
        } else if (/(^|[^a-z])d\.?\s*c\.?([^a-z]|$)|da capo/i.test(t)) daCapo = true;
      });
    });
    var fineIds = {};
    if (fineNota) {
      fineIds[fineNota] = 1;
      for (var k = 0; k < tutte.length; k++) if (tutte[k].localName === 'chord' && idDi(tutte[k]) === fineNota) figli(tutte[k], 'note').forEach(function (n) { fineIds[idDi(n)] = 1; });
    }
    // corona sull'accordo: vale per le sue note
    Object.keys(corona).forEach(function (cid) {
      for (var j = 0; j < tutte.length; j++) if (tutte[j].localName === 'chord' && idDi(tutte[j]) === cid) figli(tutte[j], 'note').forEach(function (n) { corona[idDi(n)] = 1; });
    });

    var tm = tk.renderToTimemap({ includeMeasures: true, includeRests: false }) || [];
    function scritto(id) {
      if (!/-rend\d+$/.test(id)) return id;
      var n = ''; try { n = tk.getNotatedIdForElement(id); } catch (e) { }
      return n || id.replace(/-rend\d+$/, '');
    }
    function midi(id) {
      if (altezze[id] === undefined) { var v = null; try { v = tk.getMIDIValuesForElement(id); } catch (e) { } altezze[id] = v && v.pitch ? v.pitch : 0; }
      return altezze[id];
    }
    var note = [], luci = [], aperte = {}, mis = [], bpm = 0;   // (note e luci possono essere rifatte più sotto per il Fine)
    var ultimaPer = {};       // id scritto -> ultima nota suonata (per le legature di valore)
    tm.forEach(function (e) {
      var q = e.qstamp, l = { q: q, on: [], off: [] };
      if (e.tempo && !bpm) bpm = e.tempo;
      if (e.measureOn) mis.push({ q: q, id: scritto(e.measureOn) });
      (e.off || []).forEach(function (id) {
        l.off.push(scritto(id));
        var r = aperte[id]; if (r) { r.d = q - r.q; delete aperte[id]; }
      });
      (e.on || []).forEach(function (id) {
        var sid = scritto(id), p = midi(sid);
        // la seconda volta di un ritornello Verovio la chiama "...-rend2": serve per accendere la riga giusta del testo
        var mr = /-rend(\d+)$/.exec(id); if (mr && parseInt(mr[1], 10) > (l.volta || 1)) l.volta = parseInt(mr[1], 10);
        l.on.push(sid);
        if (!p) return;
        // nota legata alla precedente (stessa altezza, attaccata): allunga quella invece di ribattere
        var da = legaA[sid], prec = da && ultimaPer[da];
        if (prec && prec.midi === p && Math.abs(prec.q + prec.d - q) < 1e-6) {
          aperte[id] = prec; ultimaPer[sid] = prec; if (corona[sid]) prec.corona = true;
          prec.leg = !!legato[sid];        // conta l'ultima nota della catena: è lei che tocca la nota dopo
          return;
        }
        var r = { q: q, d: 0, midi: p, id: sid, mel: false, cue: !!notina[sid], corona: !!corona[sid], leg: !!legato[sid], art: artDi[sid] || '', abb: abbPer(sid, p) };
        note.push(r); aperte[id] = r; ultimaPer[sid] = r;
      });
      if (l.on.length || l.off.length) luci.push(l);
    });
    var ultimo = tm.length ? tm[tm.length - 1].qstamp : 0;
    note.forEach(function (r) { if (!(r.d > 0)) r.d = Math.max(0.25, ultimo - r.q); });
    // Misure incomplete (battuta iniziale in levare, misure spezzate): se un rigo ha la pausa di tutta la misura,
    // Verovio conta la misura intera e dopo le note resterebbe un vuoto. La misura dura quanto le voci scritte per esteso.
    function quarti(e) {
      var d = attr(e, 'dur'); if (!d || attr(e, 'grace')) return 0;
      var q = d === 'breve' ? 8 : (d === 'long' ? 16 : 4 / parseInt(d, 10)), dots = parseInt(attr(e, 'dots') || '0', 10), f = 1, add = 0.5;
      while (dots-- > 0) { f += add; add /= 2; }
      return isFinite(q) ? q * f : 0;
    }
    function durataDi(el) {
      var tot = 0;
      for (var k = el.firstChild; k; k = k.nextSibling) {
        if (k.nodeType !== 1) continue;
        var nm = k.localName;
        if (nm === 'note' || nm === 'chord' || nm === 'rest' || nm === 'space') tot += quarti(k);
        else if (nm === 'tuplet') tot += durataDi(k) * (parseFloat(attr(k, 'numbase') || '2') / parseFloat(attr(k, 'num') || '3'));
        else if (nm === 'beam' || nm === 'bTrem' || nm === 'fTrem' || nm === 'ligature') tot += durataDi(k);
      }
      return tot;
    }
    var durMis = {}, conPausaIntera = false;
    misure.forEach(function (m) {
      var d = 0, intera = false;
      figli(m, 'layer').forEach(function (ly) {
        if (figli(ly, 'mRest').length || figli(ly, 'mSpace').length || figli(ly, 'multiRest').length) { intera = true; return; }
        var x = durataDi(ly); if (x > d) d = x;
      });
      if (intera && d > 0) { durMis[idDi(m)] = d; conPausaIntera = true; }
    });
    var vuoti = [];
    if (conPausaIntera) {
      mis.forEach(function (m, i) {
        var d = durMis[m.id]; if (!d) return;
        var fineM = i + 1 < mis.length ? mis[i + 1].q : ultimo, a = m.q + d;
        if (fineM - a < 0.01) return;
        // nel vuoto non deve cominciare né suonare niente
        if (note.some(function (r) { return r.q < fineM - 1e-6 && r.q + r.d > a + 1e-6; })) return;
        vuoti.push({ q: a, g: fineM - a });
      });
    }
    if (vuoti.length) {
      var stringi = function (q) {
        var x = 0;
        for (var j = 0; j < vuoti.length; j++) { if (vuoti[j].q + vuoti[j].g <= q + 1e-6) x += vuoti[j].g; else if (vuoti[j].q < q) x += q - vuoti[j].q; }
        return q - x;
      };
      note.forEach(function (r) { var q0 = stringi(r.q), q1 = stringi(r.q + r.d); r.q = q0; r.d = Math.max(0.05, q1 - q0); });
      luci.forEach(function (l) { l.q = stringi(l.q); });
      mis.forEach(function (m) { m.q = stringi(m.q); });
      ultimo = stringi(ultimo);
    }
    // Fine: i momenti in cui ci si passa (fine della nota con la corona, oppure fine della misura)
    if (fineMis) {
      var tagli = [];
      note.forEach(function (r) { if (fineIds[r.id]) tagli.push(r.q + r.d); });
      if (!tagli.length) mis.forEach(function (m, i) { if (m.id === fineMis) tagli.push(i + 1 < mis.length ? mis[i + 1].q : ultimo); });
      tagli.sort(function (a, b) { return a - b; });
      tagli = tagli.filter(function (t, i) { return !i || t - tagli[i - 1] > 1e-6; });
      var qT, agg;
      if (tagli.length && daCapo && tagli[0] < ultimo - 1e-6) {
        // D.C. al Fine: arrivati in fondo si ricomincia e ci si ferma al Fine (la prima volta che lo si incontra,
        // cioè senza rifare i ritornelli); la corona sul Fine vale solo alla fine
        qT = tagli[0]; agg = ultimo;
        var prima = note.filter(function (r) { return r.q < qT - 1e-6; });
        note.forEach(function (r) { if (fineIds[r.id]) r.corona = false; });
        prima.forEach(function (r) {
          note.push({ q: r.q + agg, d: Math.min(r.d, qT - r.q), midi: r.midi, id: r.id, mel: false, cue: r.cue, corona: !!(corona[r.id]), leg: r.leg, art: r.art, abb: r.abb });
        });
        luci.filter(function (l) { return l.q <= qT + 1e-6; }).forEach(function (l) {
          luci.push({ q: l.q + agg, on: l.q < qT - 1e-6 ? l.on.slice() : [], off: l.off.slice() });
        });
        mis.filter(function (m) { return m.q < qT - 1e-6; }).forEach(function (m) { mis.push({ q: m.q + agg, id: m.id }); });
        ultimo = agg + qT;
      } else if (tagli.length >= 2) {
        // senza "D.C.": se dopo l'ultimo passaggio dal Fine c'è solo musica già suonata (un ritornello che riporta
        // indietro fino in fondo al canto), l'ultima volta ci si ferma al Fine
        qT = tagli[tagli.length - 1];
        var gia = {};
        mis.forEach(function (m) { if (m.q < qT - 1e-6) gia[m.id] = 1; });
        if (mis.every(function (m) { return m.q < qT - 1e-6 || gia[m.id]; })) {
          note.forEach(function (r) { if (fineIds[r.id] && r.q + r.d < qT - 1e-6) r.corona = false; });
          note = note.filter(function (r) { return r.q < qT - 1e-6; });
          note.forEach(function (r) { if (r.q + r.d > qT) r.d = qT - r.q; });
          luci = luci.filter(function (l) { return l.q <= qT + 1e-6; });
          luci.forEach(function (l) { if (l.q > qT - 1e-6) l.on = []; });
          mis = mis.filter(function (m) { return m.q < qT - 1e-6; });
          ultimo = qT;
        }
      }
    }
    // melodia: la voce più alta del primo rigo; negli accordi la nota più acuta
    var perAccordo = {};
    note.forEach(function (r) {
      var ch = melodia[r.id]; if (!ch) return;
      if (ch === '-') { r.mel = true; return; }
      var k = ch + '@' + r.q;
      if (!perAccordo[k] || perAccordo[k].midi < r.midi) perAccordo[k] = r;
    });
    Object.keys(perAccordo).forEach(function (k) { perAccordo[k].mel = true; });
    // corone: la nota dura di più e tutto quello che viene dopo slitta
    var soste = [];
    note.forEach(function (r) { if (r.corona) { var f = r.q + r.d; if (!soste.some(function (s) { return Math.abs(s.q - f) < 1e-6; })) soste.push({ q: f, extra: Math.min(2, Math.max(0.5, r.d * 0.6)) }); } });
    soste.sort(function (a, b) { return a.q - b.q; });
    function sposta(q) { var x = 0; for (var j = 0; j < soste.length; j++) if (soste[j].q <= q + 1e-6) x += soste[j].extra; return q + x; }
    note.forEach(function (r) { var q0 = sposta(r.q - 1e-5 < 0 ? 0 : r.q), q1 = sposta(r.q + r.d); r.d = q1 - q0; r.q = q0; });
    luci.forEach(function (l) { l.q = sposta(l.q); });
    mis.forEach(function (m) { m.q = sposta(m.q); });
    note.sort(function (a, b) { return a.q - b.q || b.midi - a.midi; });
    return { note: note, luci: luci, fine: sposta(ultimo), bpm: bpm, misure: mis, diNota: ultimaPer, vuoti: vuoti };
  }

  // ---------------------------------------------------------------- lettore
  /* Un lettore per volta. opzioni: strumento, bpm, voci ('melodia' | 'tutte'), suNote(on, off, q, volta), suFine(), suStato(stato)
   * Con una registrazione (dalla 1.23): traccia = { buffer, ritardo } e' la voce registrata, che parte insieme alle note
   * (la sequenza ha i tempi in secondi del file: bpm = 60; ritardo = di quanto la voce nel file arriva dopo il tempo
   * scritto); volVoce e volStr (da 0 a 1) sono i due volumi, che si cambiano anche mentre suona con volumi(). */
  var L = null;
  var V = { registro: null };       // per le prove: ogni partenza della voce
  function vol01(x, pred) { x = +x; return isFinite(x) ? Math.max(0, Math.min(1.5, x)) : pred; }
  function voceZitta(l) {
    if (!l || !l.voce) return;
    try { l.voce.stop(); } catch (e) { }
    try { l.voce.disconnect(); } catch (e) { }
    l.voce = null;
  }
  function voceVia(l) {
    voceZitta(l);
    var tr = l.opz.traccia; if (!tr || !tr.buffer) return;
    if (!l.gVoce) { l.gVoce = ctx.createGain(); l.gVoce.connect(ctx.destination); }
    l.gVoce.gain.value = vol01(l.opz.volVoce, 1);
    var dove = l.q0 * 60 / l.opz.bpm + (tr.ritardo || 0), quando = l.t0;
    if (dove < 0) { quando -= dove; dove = 0; }
    if (V.registro) V.registro.push({ quando: quando, dove: dove, t0: l.t0, q0: l.q0, durata: tr.buffer.duration });
    if (dove >= tr.buffer.duration - 0.01) return;
    var s = ctx.createBufferSource(); s.buffer = tr.buffer; s.connect(l.gVoce);
    s.start(quando, dove);
    l.voce = s;
  }
  function volumi(v) {
    if (!L || !v) return;
    if (v.voce !== undefined) { L.opz.volVoce = vol01(v.voce, 1); if (L.gVoce) L.gVoce.gain.setTargetAtTime(L.opz.volVoce, ctx.currentTime, 0.03); }
    if (v.strumento !== undefined) { L.opz.volStr = vol01(v.strumento, 1); if (L.gStr) L.gStr.gain.setTargetAtTime(L.opz.volStr, ctx.currentTime, 0.03); }
  }
  function staccaVolumi(l) {
    if (!l) return;
    [l.gVoce, l.gStr].forEach(function (g) { if (g) { try { g.disconnect(); } catch (e) { } } });
    l.gVoce = null; l.gStr = null;
  }
  function crea(seq, opz) {
    ferma();
    L = { seq: seq, opz: opz, stato: 'fermo', q0: 0, t0: 0, iNota: 0, iLuce: 0, nodi: [], timer: null, accese: {} };
    return L;
  }
  function quali(l) {
    var v = l.opz.voci;
    return l.seq.note.filter(function (r) { return !r.cue && (v === 'tutte' ? true : r.mel); });
  }
  function chiudi() { ferma(); staccaVolumi(L); L = null; }
  function posizione() {
    // dove siamo, in quarti
    if (!L) return 0;
    if (L.stato !== 'suona') return L.q0;
    return L.q0 + Math.max(0, ctx.currentTime - L.t0) * L.opz.bpm / 60;
  }
  function tempoDi(q) { return L.t0 + (q - L.q0) * 60 / L.opz.bpm; }
  function giro() {
    if (!L || L.stato !== 'suona') return;
    var ora = ctx.currentTime, avanti = ora + 0.35;
    var ns = L.elenco, b = banche[L.opz.strumento];
    if (!b || !b.midi.length) return;
    while (L.iNota < ns.length) {
      var r = ns[L.iNota], t = tempoDi(r.q);
      if (t > avanti) break;
      L.iNota++;
      if (t < ora - 0.05) continue;
      var vol = (L.opz.voci === 'tutte' && !r.mel) ? 0.55 : 0.9;
      var ps = pezzi(r, L.opz.bpm);
      for (var k = 0; k < ps.length; k++) {
        var nodi = nota(ctx, L.gStr || uscita, b, ps[k].midi, Math.max(t + ps[k].dt, ora), ps[k].dur, Math.min(1.2, vol * ps[k].vol));
        for (var i = 0; i < nodi.length; i++) L.nodi.push(nodi[i]);
      }
    }
    if (L.nodi.length > 400) L.nodi.splice(0, L.nodi.length - 200);
    // luci (note colorate) al momento giusto
    var qOra = posizione(), ls = L.seq.luci, on = [], off = [], volta = 0;
    while (L.iLuce < ls.length && ls[L.iLuce].q <= qOra + 0.02) {
      var l = ls[L.iLuce++];
      if (l.on.length) volta = l.volta || 1;
      l.off.forEach(function (id) { if (L.accese[id]) { delete L.accese[id]; off.push(id); } });
      l.on.forEach(function (id) {
        var r = L.seq.diNota[id];
        if (!r || (L.opz.voci !== 'tutte' && !r.mel)) return;
        L.accese[id] = 1; on.push(id);
      });
    }
    if ((on.length || off.length) && L.opz.suNote) L.opz.suNote(on, off, qOra, volta || 1);
    if (qOra >= L.seq.fine + (L.opz.traccia ? 0 : 0.3)) { var f = L.opz.suFine; ferma(true); if (f) f(); }
  }
  function spegniLuci() {
    if (!L) return;
    var off = Object.keys(L.accese); L.accese = {};
    if (off.length && L.opz.suNote) L.opz.suNote([], off, L.q0);
  }
  function taci() {
    if (!L) return;
    L.nodi.forEach(function (s) { try { s.stop(); } catch (e) { } });
    L.nodi = [];
    voceZitta(L);
  }
  function parti(daQ) {
    if (!L) return Promise.reject(new Error('niente da suonare'));
    var c = contesto();
    var l = L;
    l.stato = 'carico'; if (l.opz.suStato) l.opz.suStato('carico');
    var pronto = c.state === 'suspended' ? c.resume() : Promise.resolve();
    return Promise.all([pronto, carica(l.opz.strumento)]).then(function () {
      if (L !== l || l.stato !== 'carico') return;
      if (daQ !== undefined && daQ !== null) l.q0 = daQ;
      if (l.q0 >= l.seq.fine - 0.01) l.q0 = 0;
      l.elenco = quali(l);
      // dall'inizio: niente silenzio prima della prima nota (con una registrazione: da dove comincia il suo pezzo)
      if (l.opz.traccia) { if (l.q0 < (l.seq.inizio || 0)) l.q0 = l.seq.inizio || 0; }
      else if (l.q0 <= 1e-6 && l.elenco.length && l.elenco[0].q > 0) l.q0 = l.elenco[0].q;
      l.iNota = 0; while (l.iNota < l.elenco.length && l.elenco[l.iNota].q < l.q0 - 1e-6) l.iNota++;
      l.iLuce = 0; while (l.iLuce < l.seq.luci.length && l.seq.luci[l.iLuce].q < l.q0 - 1e-6) l.iLuce++;
      l.t0 = c.currentTime + 0.12;
      if (l.opz.volStr !== undefined && !l.gStr) { l.gStr = c.createGain(); l.gStr.connect(uscita); }
      if (l.gStr) l.gStr.gain.value = vol01(l.opz.volStr, 1);
      voceVia(l);
      l.stato = 'suona'; if (l.opz.suStato) l.opz.suStato('suona');
      clearInterval(l.timer); l.timer = setInterval(giro, 40);
      giro();
    }).catch(function (e) { if (L === l) { l.stato = 'fermo'; if (l.opz.suStato) l.opz.suStato('fermo'); } throw e; });
  }
  function pausa() {
    if (L && L.stato === 'carico') { L.stato = 'pausa'; if (L.opz.suStato) L.opz.suStato('pausa'); return; }
    if (!L || L.stato !== 'suona') return;
    L.q0 = posizione(); L.stato = 'pausa';
    clearInterval(L.timer); taci(); spegniLuci();
    if (L.opz.suStato) L.opz.suStato('pausa');
  }
  function ferma(finito) {
    if (!L) return;
    clearInterval(L.timer); taci(); spegniLuci();
    L.q0 = 0; var era = L.stato; L.stato = 'fermo';
    if (era !== 'fermo' && L.opz.suStato) L.opz.suStato('fermo');
  }
  // cambia velocità, strumento o voci, anche mentre suona
  function cambia(opz) {
    if (!L) return Promise.resolve();
    var suonava = L.stato === 'suona', q = posizione();
    var soloVelocita = Object.keys(opz).every(function (k) { return k === 'bpm'; });
    Object.keys(opz).forEach(function (k) { L.opz[k] = opz[k]; });
    // solo la velocità: non c'è bisogno di interrompere, da qui in poi le note seguono il nuovo passo
    if (suonava && soloVelocita) { L.q0 = q; L.t0 = Math.max(ctx.currentTime, L.t0); return Promise.resolve(); }
    if (suonava) { clearInterval(L.timer); taci(); spegniLuci(); L.q0 = q; L.stato = 'pausa'; return parti(q); }
    return Promise.resolve();
  }
  function vaiA(q) {
    if (!L) return;
    var suonava = L.stato === 'suona';
    clearInterval(L.timer); taci(); spegniLuci();
    L.q0 = Math.max(0, q); if (L.stato === 'suona') L.stato = 'pausa';
    if (suonava) return parti(L.q0);
    if (L.opz.suStato) L.opz.suStato(L.stato);
    return Promise.resolve();
  }
  // velocità di partenza quando lo spartito non la dice: dipende dal tempo (2/2, 6/8...)
  function velocitaConsigliata(meiTesto) {
    var m = /meter\.count="(\d+)"[^>]*meter\.unit="(\d+)"/.exec(meiTesto) || /<meterSig[^>]*count="(\d+)"[^>]*unit="(\d+)"/.exec(meiTesto);
    var n = m ? parseInt(m[1], 10) : 4, u = m ? parseInt(m[2], 10) : 4;
    if (u === 8 && n % 3 === 0) return 132;      // 6/8, 9/8, 12/8: la semiminima col punto va a 88
    if (u === 2) return 132;                      // 2/2, 3/2: la minima va a 66
    if (u === 8) return 120;
    return n === 3 ? 100 : 92;
  }

  // ---------------------------------------------------------------- un accordo al tocco
  /* Un accordo suonato con la chitarra: le corde una dopo l'altra, dalla piu' grave (pennata in giu') o dalla piu' acuta
   * (in su). Parte subito al tocco, anche mentre suona uno spartito; l'accordo di prima viene smorzato in un attimo,
   * cosi' da un accordo all'altro non si sentono tagli. Due tocchi svelti di fila sullo stesso accordo si alternano, in
   * giu' e in su, come quando si accompagna a ritmo; un accordo diverso comincia sempre in giu', con il suo basso. note = le altezze (MIDI) delle corde che suonano.
   * opz.strumento = un altro strumento: le note partono insieme e, dove il suono si tiene (organo, archi, coro, fiati),
   * durano qualche secondo, fino all'accordo dopo. */
  // quanto alzare ogni strumento perche' lo stesso accordo si senta circa come con la chitarra (misurato: senza, sono da
  // 2 a 5 dB sotto; la tromba, che e' squillante, resta com'e')
  var FORZA = { pianoforte: 1.15, organo: 1.25, flauto: 1.3, clarinetto: 1.25, archi: 1.3, coro: 1.5 };
  var P = { g: null, nodi: [], ultima: -9, su: false, quale: '', attesa: null, registro: null };
  function pennataSpegni(c, t) {
    if (!P.g) return;
    var g = P.g, nodi = P.nodi;
    P.g = null; P.nodi = [];
    var v = g.gain.value;
    try { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(v, t); g.gain.setTargetAtTime(0, t, 0.02); } catch (e) { }
    nodi.forEach(function (s) { try { s.stop(t + 0.16); } catch (e) { } });
    setTimeout(function () { try { g.disconnect(); } catch (e) { } }, 500);
  }
  function pennataOra(c, b, note, opz) {
    var ora = c.currentTime, t = ora + 0.005, str = opz.strumento || 'chitarra', corde = str === 'chitarra', tenuto = !!(b.info && b.info.tenuto);
    var l = note.slice().sort(function (x, y) { return x - y; }), quale = l.join(' ');
    var su = !corde ? false : opz.su === undefined ? (ora - P.ultima < 0.3 && !P.su && P.quale === quale) : !!opz.su;
    pennataSpegni(c, ora);
    var g = c.createGain(); g.gain.value = 1; g.connect(uscita);
    if (su) l = l.slice(-4).reverse();      // in su si prendono le corde acute, piu' piano
    var passo = !corde ? (tenuto ? 0 : 0.004) : su ? 0.009 : 0.014, dura = corde ? 3.2 : tenuto ? 3.6 : 4;
    var vol = (su ? 0.72 : 1) * 0.95 / Math.sqrt(Math.max(3, l.length)) * (FORZA[str] || 1), nodi = [];
    l.forEach(function (m, i) { nota(c, g, b, m, t + i * passo, dura, vol).forEach(function (s) { nodi.push(s); }); });
    // un suono tenuto non si ferma di colpo: cala nell'ultimo mezzo secondo
    if (tenuto) { g.gain.setValueAtTime(1, t); g.gain.setValueAtTime(1, t + dura - 0.6); g.gain.linearRampToValueAtTime(0.12, t + dura); }
    P.g = g; P.nodi = nodi; P.ultima = ora; P.su = su; P.quale = quale;
    if (P.registro) P.registro.push({ note: l, su: su, t: ora, strumento: str });
    return true;
  }
  function pennata(note, opz) {
    opz = opz || {};
    if (!note || !note.length) return false;
    var c;
    try { c = contesto(); } catch (e) { return false; }
    var str = opz.strumento || 'chitarra', b = banche[str];
    if (c.state === 'running' && b && b.midi && b.midi.length) { usato(str); return pennataOra(c, b, note, opz); }
    // la prima volta il suono va caricato, e l'audio parte solo dopo un tocco: l'accordo arriva appena si puo'
    var mia = P.attesa = { t: Date.now() };
    var pronto = Promise.resolve();
    if (c.state !== 'running') {
      pronto = c.resume();
      var dopo = function () { window.removeEventListener('pointerup', dopo, true); window.removeEventListener('touchend', dopo, true); if (c.state !== 'running') { try { c.resume(); } catch (e) { } } };
      window.addEventListener('pointerup', dopo, true); window.addEventListener('touchend', dopo, true);
    }
    Promise.all([pronto, carica(str, c)]).then(function (r) {
      if (P.attesa !== mia || Date.now() - mia.t > 2500) return;      // intanto e' arrivato un altro tocco, o e' passato troppo tempo
      P.attesa = null;
      pennataOra(c, r[1], note, opz);
    }).catch(function () { if (P.attesa === mia) P.attesa = null; });
    return true;
  }
  // prepara il suono prima del primo tocco (quando compaiono gli accordi da toccare)
  function pennataPrepara(str) {
    try { return carica(str || 'chitarra', contesto()).then(function () { return true; }, function () { return false; }); } catch (e) { return Promise.resolve(false); }
  }
  function pennataZitta() { P.attesa = null; if (ctx) pennataSpegni(ctx, ctx.currentTime); }

  window.Suona = {
    STRUMENTI: STRUMENTI,
    sequenza: sequenza,
    crea: crea, parti: parti, pausa: pausa, ferma: ferma, chiudi: chiudi, cambia: cambia, vaiA: vaiA, volumi: volumi,
    // un file audio (i byte di un WAV, di un MP3...) pronto da suonare come voce registrata
    decodifica: function (bytes) {
      var c = contesto();
      return new Promise(function (ok, ko) {
        var p = c.decodeAudioData(bytes, ok, function (e) { ko(e || new Error('file audio non leggibile')); });
        if (p && p.catch) p.catch(function () { });
      });
    },
    attivo: function () { return !!L; },
    stato: function () { return L ? L.stato : 'fermo'; },
    posizione: posizione,
    velocitaConsigliata: velocitaConsigliata,
    carica: carica,
    pennata: pennata, pennataPrepara: pennataPrepara, pennataZitta: pennataZitta,
    _prova: { forza: FORZA, nota: nota, catena: catena, banche: banche, pezzi: pezzi, pennate: P, voce: V, lettore: function () { return L; } }
  };
})();
