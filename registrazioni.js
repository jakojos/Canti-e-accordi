/* Canti e Spartiti - le registrazioni legate a un canto (dalla PC 1.23 / APK 0.28)
 *
 * Due specie di registrazioni:
 *  - "a tempo": fatte con Registra Canti cantando sulla guida. Di ogni nota si sa in che momento del file comincia
 *    (la "linea del tempo" scritta in registrazioni.json, oppure nell'etichetta CANTI_TEMPI di un MP3): si ascoltano
 *    insieme allo strumento, con le note e le sillabe che si accendono a tempo.
 *  - file audio qualsiasi (le prove del coro, un vocale ricevuto): si collegano al canto e si riascoltano da li'.
 *
 * Qui dentro: il calcolo che mette lo spartito sui tempi di una registrazione (allinea), l'etichetta degli MP3
 * (leggiTag, scriviTag), dove stanno i file (sul PC li tiene il server, sul telefono la parte Android) e la finestra
 * "Registrazioni" del canto. Il pannello dell'ascolto degli spartiti (spartiti.js) usa allinea e la voce di suona.js. */
(function () {
  'use strict';

  // ================================================================ spartito e registrazione allo stesso tempo
  function mediana(v) {
    var s = v.slice().sort(function (a, b) { return a - b; });
    return s.length ? s[(s.length - 1) >> 1] : 0;
  }
  /* Le note della registrazione (lt, in ordine di tempo: { t, d, midi, id }) messe in coppia con le note della melodia
   * dello spartito (mia, nell'ordine in cui si suonano). Una nota va con una nota: stesso xml:id quando la registrazione
   * lo porta e lo spartito ce l'ha ancora, altrimenti stessa altezza (delta = semitoni tra lo spartito di adesso e la
   * tonalita' in cui si cantava). Si cerca la fila piu' lunga di coppie in ordine, premiando le note di seguito: cosi' reggono
   * una nota corretta dopo, una strofa corta che salta un pezzo, e gli inni in cui la melodia si canta due volte (strofa e
   * coro sotto le stesse note): per questo la melodia dello spartito e' messa in fila piu' volte (copie). */
  function accoppia(mia, lt, delta, copie) {
    var N = mia.length, K = lt.length, M = N * copie, W = M + 1, NO = -1e9;
    if (!N || !K) return { coppie: [], punti: 0 };
    var perId = {};
    mia.forEach(function (r) { if (r.id) perId[r.id] = 1; });
    var best = new Float64Array((K + 1) * W), da = new Int32Array((K + 1) * W);
    var P = new Float64Array((K + 1) * W), Pc = new Int32Array((K + 1) * W);
    var i, k, n;
    for (i = 0; i < best.length; i++) { best[i] = NO; P[i] = NO; }
    // Punti (interi, cosi' i pareggi sono pareggi veri): 5 per una coppia; altri 5 se viene subito dopo quella di prima,
    // 1 solo se in mezzo c'e' un salto piccolo (una o due note da una parte, o una per parte); dopo un salto grande se ne
    // perde 1, cosi' una nota isolata che somiglia per caso non viene presa. A pari punti: meglio dopo un salto piccolo
    // (la nota lunga prende l'inizio, non la coda legata) e, tra due posti uguali, il primo (la prima passata).
    var PICCOLI = [[1, 2], [1, 3], [2, 1], [3, 1], [2, 2]];
    function prima(s1, c1, s2, c2) {            // la seconda scelta e' meglio della prima?
      if (s2 !== s1) return s2 > s1;
      var n1 = c1 % W, n2 = c2 % W;
      return n2 < n1 || (n2 === n1 && c2 < c1);
    }
    for (k = 1; k <= K; k++) {
      var a = lt[k - 1], conId = !!(a.id && perId[a.id]);
      for (n = 1; n <= M; n++) {
        var c = k * W + n, b = mia[(n - 1) % N];
        if (conId ? b.id === a.id : b.midi - delta === a.midi) {
          var v = 5, d = 0, cc = c - W - 1, j, x;
          if (best[cc] > NO / 2 && best[cc] + 10 > v) { v = best[cc] + 10; d = cc; }        // di seguito
          for (j = 0; j < PICCOLI.length; j++) {
            if (k - PICCOLI[j][0] < 1 || n - PICCOLI[j][1] < 1) continue;
            x = c - PICCOLI[j][0] * W - PICCOLI[j][1];
            if (best[x] > NO / 2 && best[x] + 6 >= v) { v = best[x] + 6; d = x; }            // dopo un salto piccolo
          }
          if (P[cc] > NO / 2 && P[cc] - 1 > v) { v = P[cc] - 1; d = Pc[cc]; }                // dopo un salto grande
          best[c] = v; da[c] = d;
        }
        var p = best[c], pc = c;
        if (P[c - W] > NO / 2 && (p <= NO / 2 || prima(p, pc, P[c - W], Pc[c - W]))) { p = P[c - W]; pc = Pc[c - W]; }
        if (P[c - 1] > NO / 2 && (p <= NO / 2 || prima(p, pc, P[c - 1], Pc[c - 1]))) { p = P[c - 1]; pc = Pc[c - 1]; }
        P[c] = p; Pc[c] = pc;
      }
    }
    var fine = K * W + M;
    if (P[fine] <= NO / 2) return { coppie: [], punti: 0 };
    var out = [], x = Pc[fine];
    while (x) {
      k = Math.floor(x / W); n = x - k * W;
      out.push({ k: k - 1, n: (n - 1) % N, giro: Math.floor((n - 1) / N) });
      x = da[x];
    }
    out.reverse();
    return { coppie: out, punti: P[fine] };
  }
  // di quanti semitoni lo spartito di adesso sta sopra la registrazione: lo dicono le note con lo stesso xml:id, se
  // ci sono; altrimenti si provano tutte le distanze possibili e vale quella che mette in coppia piu' note
  function trovaCoppie(mia, lt) {
    var perId = {}, conta = {}, quante = 0;
    mia.forEach(function (r) { if (r.id && !perId[r.id]) perId[r.id] = r; });
    lt.forEach(function (a) { var b = a.id && perId[a.id]; if (b) { quante++; conta[b.midi - a.midi] = (conta[b.midi - a.midi] || 0) + 1; } });
    var copie = Math.max(2, Math.min(4, Math.ceil(lt.length / Math.max(1, mia.length)) + 1));
    var prove = [];
    if (quante >= 3) prove = [+Object.keys(conta).sort(function (x, y) { return conta[y] - conta[x] || Math.abs(x) - Math.abs(y); })[0]];
    else for (var d = 0; d <= 12; d++) { prove.push(d); if (d) prove.push(-d); }
    var meglio = null;
    prove.forEach(function (delta) {
      var r = accoppia(mia, lt, delta, copie);
      if (!meglio || r.punti > meglio.punti + 1e-9) { meglio = r; meglio.delta = delta; }
    });
    return meglio || { coppie: [], punti: 0, delta: 0 };
  }
  /* Di quanti semitoni suona spostato lo strumento quando la voce sta "sp" semitoni sopra o sotto le note che si vedono:
   * nella stessa tonalita' della voce, ma nell'ottava piu' vicina a quella scritta (da -6 a +6). Una voce che canta
   * la melodia un'ottava sotto (un uomo; Voce Mia di solito) non porta giu' anche lo strumento: i bassi finirebbero
   * dove le casse piccole non suonano piu'. Sei semitoni restano dalla parte in cui sta la voce. */
  function nellOttava(sp) {
    sp = Math.round(+sp || 0);
    var r = ((sp % 12) + 12) % 12;
    if (r > 6 || (r === 6 && sp < 0)) r -= 12;
    return r;
  }
  /* allinea(seq, pezzo) -> una sequenza per il lettore di suona.js con i tempi della registrazione.
   *   seq   = la sequenza dello spartito com'e' adesso (Suona.sequenza: tempi in quarti)
   *   pezzo = { da, a, note: [{ t, d, midi, id }], alt }   un pezzo del file audio (di solito una strofa): da dove a dove
   *           va ascoltato (secondi del file), le note cantate con il loro momento, e di quanti semitoni la guida era
   *           piu' alta o piu' bassa della tonalita' dell'app quando si e' registrato ("Altezza della guida")
   * Nella sequenza che esce i tempi sono secondi del file (si suona con bpm = 60): ogni nota della melodia sta dove sta
   * nella registrazione, le altre voci le seguono, e lo strumento suona nella tonalita' in cui si e' cantato (nella sua
   * ottava: vedi nellOttava). Dove la
   * registrazione salta o torna indietro rispetto allo spartito comincia un pezzo nuovo; le note dello spartito che
   * nella registrazione non ci sono non si suonano. In piu': trovate / totale (quante note cantate hanno la loro nota
   * nello spartito), sposta (semitoni tra quello che si vede e quello che canta la voce), strumento (di quanti semitoni
   * suona spostato lo strumento: sposta senza le ottave). */
  function allinea(seq, pezzo) {
    var mia = seq.note.filter(function (r) { return r.mel && !r.cue; });
    var lt = (pezzo.note || []).filter(function (x) { return x && isFinite(x.t) && isFinite(x.midi); }).slice().sort(function (a, b) { return a.t - b.t; });
    var acc = trovaCoppie(mia, lt), coppie = acc.coppie;
    var spo = (pezzo.alt || 0) - (acc.delta || 0);
    var out = { note: [], luci: [], fine: pezzo.a, inizio: pezzo.da, bpm: 60, misure: [], diNota: {}, vuoti: [],
      trovate: coppie.length, totale: lt.length, sposta: spo, strumento: nellOttava(spo), registrazione: true };
    if (!coppie.length) return out;
    var rr = [], i;
    for (i = 1; i < coppie.length; i++) {
      var A = coppie[i - 1], B = coppie[i];
      if (B.k === A.k + 1 && B.n === A.n + 1 && B.giro === A.giro && mia[B.n].q - mia[A.n].q > 1e-6) rr.push((lt[B.k].t - lt[A.k].t) / (mia[B.n].q - mia[A.n].q));
    }
    var r0 = rr.length ? mediana(rr) : (pezzo.bpm > 0 ? 60 / pezzo.bpm : 0.6);      // secondi per quarto
    // pezzi di spartito suonati di seguito
    var segs = [], s = null;
    coppie.forEach(function (c, j) {
      var p = j ? coppie[j - 1] : null, stesso = false;
      if (p && c.giro === p.giro && c.n > p.n) {
        var dq = mia[c.n].q - mia[p.n].q, dt = lt[c.k].t - lt[p.k].t;
        if (dq > 1e-6 && dt > 1e-6) { var r = dt / dq; stesso = r > r0 * 0.45 && r < r0 * 2.2; }
      }
      if (!stesso) { s = { a: [], giro: c.giro }; segs.push(s); }
      s.a.push({ q: mia[c.n].q, t: lt[c.k].t, dq: mia[c.n].d, dt: lt[c.k].d });
    });
    segs.forEach(function (sg, j) {
      var a = sg.a, u = a[a.length - 1];
      sg.q0 = a[0].q; sg.q1 = u.q + u.dq; sg.t0 = a[0].t;
      sg.t1 = u.t + (u.dt > 1e-6 ? u.dt : u.dq * r0);
      sg.rPrima = a.length > 1 ? (a[1].t - a[0].t) / (a[1].q - a[0].q) : r0;
      sg.rUlt = (u.dq > 1e-6 && u.dt > 1e-6) ? u.dt / u.dq : r0;
    });
    segs.forEach(function (sg, j) { if (j + 1 < segs.length && sg.t1 > segs[j + 1].t0) sg.t1 = segs[j + 1].t0; });
    function tempo(sg, q) {
      var a = sg.a, m = a.length, u = a[m - 1];
      if (q <= a[0].q) return a[0].t - (a[0].q - q) * sg.rPrima;
      if (q >= u.q) return Math.min(sg.t1, u.t + (q - u.q) * sg.rUlt);
      var lo = 0, hi = m - 1;
      while (hi - lo > 1) { var mid = (lo + hi) >> 1; if (a[mid].q <= q) lo = mid; else hi = mid; }
      return a[lo].t + (q - a[lo].q) * (a[hi].t - a[lo].t) / (a[hi].q - a[lo].q);
    }
    var primo = [], sp = out.strumento, eps = 1e-6;
    seq.note.forEach(function (r, j) { r._j = j; });
    segs.forEach(function (sg) {
      seq.note.forEach(function (r, j) {
        if (r.q < sg.q0 - eps || r.q >= sg.q1 - eps) return;
        var t = tempo(sg, r.q), e = Math.min(tempo(sg, r.q + r.d), sg.t1);
        if (e - t < 0.04) e = t + 0.04;
        var nn = { q: t, d: e - t, midi: r.midi + sp, id: r.id, mel: r.mel, cue: r.cue, corona: r.corona, leg: r.leg, art: r.art,
          abb: r.abb ? { tipo: r.abb.tipo, forma: r.abb.forma, dopo: r.abb.dopo, su: r.abb.su + sp, giu: r.abb.giu + sp } : null };
        out.note.push(nn);
        if (!primo[j]) primo[j] = nn;
      });
      var accese = {};
      seq.luci.forEach(function (l) {
        if (l.q < sg.q0 - eps || l.q > sg.q1 + eps) return;
        var on = l.q < sg.q1 - eps ? l.on.slice() : [], off = l.off.slice();
        if (!on.length && !off.length) return;
        out.luci.push({ q: Math.min(sg.t1, tempo(sg, l.q)), on: on, off: off, volta: Math.max(l.volta || 1, sg.giro + 1) });
        off.forEach(function (id) { delete accese[id]; });
        on.forEach(function (id) { accese[id] = 1; });
      });
      var rimaste = Object.keys(accese);
      if (rimaste.length) out.luci.push({ q: sg.t1, on: [], off: rimaste });
    });
    Object.keys(seq.diNota || {}).forEach(function (id) { var o = seq.diNota[id]; if (o && primo[o._j]) out.diNota[id] = primo[o._j]; });
    seq.note.forEach(function (r) { delete r._j; });
    out.note.sort(function (x, y) { return x.q - y.q || y.midi - x.midi; });
    out.luci.sort(function (x, y) { return x.q - y.q; });
    out.pezzi = segs.length;
    return out;
  }

  // ================================================================ l'etichetta CANTI_TEMPI negli MP3
  /* Un MP3 fatto per essere mandato in giro (WhatsApp) puo' portare con se' i tempi delle note: un'etichetta ID3v2 di
   * testo (TXXX) con descrizione CANTI_TEMPI e, come valore, un JSON scritto solo con caratteri ASCII:
   *   { "canti_tempi": 1, "app": "...", "canto": { "id", "libro", "numero", "titolo" }, "voce": "...", "ritardo": 0.03,
   *     "strofe": [ { "s": 1, "bpm": 92, "alt": 0, "lat": 0.05, "note": [ [t, d, midi, "xml:id"], ... ] }, ... ] }
   * t e d sono secondi dall'inizio dell'MP3; midi e' l'altezza nella tonalita' dell'app, senza "alt" (l'altezza della
   * guida); l'xml:id si puo' lasciare fuori. Vedi app_canti_sviluppo/TAG_MP3_TEMPI.md. */
  var NOME_TAG = 'CANTI_TEMPI';
  function testoDi(b, enc) {
    var nomi = ['iso-8859-1', 'utf-16', 'utf-16be', 'utf-8'];
    try { return new TextDecoder(nomi[enc] || 'iso-8859-1').decode(b); } catch (e) { var s = ''; for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return s; }
  }
  // tutte le etichette di testo "TXXX" di un file MP3: { descrizione: valore }
  function etichette(bytes) {
    var b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), out = {};
    if (b.length < 20 || b[0] !== 0x49 || b[1] !== 0x44 || b[2] !== 0x33) return out;           // "ID3"
    var ver = b[3], flag = b[5];
    if (ver !== 3 && ver !== 4) return out;
    if (flag & 0x80) return out;                                                                // "unsynchronisation": non usata da chi scrive questa etichetta
    function sicuro(o) { return ((b[o] & 0x7f) << 21) | ((b[o + 1] & 0x7f) << 14) | ((b[o + 2] & 0x7f) << 7) | (b[o + 3] & 0x7f); }
    function pieno(o) { return ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0; }
    var fine = Math.min(b.length, 10 + sicuro(6)), p = 10;
    if (flag & 0x40) p += ver === 4 ? sicuro(10) : 4 + pieno(10);                               // intestazione estesa
    while (p + 10 <= fine) {
      var id = String.fromCharCode(b[p], b[p + 1], b[p + 2], b[p + 3]);
      if (!/^[A-Z0-9]{4}$/.test(id)) break;
      var n = ver === 4 ? sicuro(p + 4) : pieno(p + 4), d0 = p + 10;
      if (n <= 0 || d0 + n > fine) break;
      if (id === 'TXXX') {
        var enc = b[d0], q = d0 + 1, z = q, largo = enc === 1 || enc === 2;
        if (largo) { while (z + 1 < d0 + n && (b[z] || b[z + 1])) z += 2; } else { while (z < d0 + n && b[z]) z++; }
        var desc = testoDi(b.subarray(q, z), enc).replace(/^\ufeff/, '');
        var v = testoDi(b.subarray(Math.min(d0 + n, z + (largo ? 2 : 1)), d0 + n), enc).replace(/^\ufeff/, '').replace(/\u0000+$/, '');
        if (!(desc in out)) out[desc] = v;
      }
      p = d0 + n;
    }
    return out;
  }
  function numero(x, minimo, massimo) { x = +x; return isFinite(x) && x >= minimo && x <= massimo ? x : null; }
  // i tempi scritti in un MP3, ripuliti: { canto, voce, app, ritardo, strofe: [{ s, bpm, alt, lat, note: [{ t, d, midi, id }] }] } oppure null
  function tempiPuliti(o) {
    if (!o || typeof o !== 'object' || o.canti_tempi !== 1 || !Array.isArray(o.strofe)) return null;
    function testo(x, n) { return typeof x === 'string' || typeof x === 'number' ? String(x).replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, n) : ''; }
    var c = o.canto && typeof o.canto === 'object' ? o.canto : {};
    var out = { canto: { id: testo(c.id, 120), libro: testo(c.libro, 120), numero: testo(c.numero, 20), titolo: testo(c.titolo, 200) },
      voce: testo(o.voce, 80), app: testo(o.app, 60), ritardo: numero(o.ritardo, -1, 1) || 0, strofe: [] };
    o.strofe.slice(0, 60).forEach(function (st) {
      if (!st || typeof st !== 'object' || !Array.isArray(st.note)) return;
      var note = [];
      st.note.slice(0, 4000).forEach(function (x) {
        if (!Array.isArray(x)) return;
        var t = numero(x[0], 0, 36000), d = numero(x[1], 0, 600), m = numero(x[2], 1, 127);
        if (t === null || d === null || m === null) return;
        note.push({ t: t, d: d, midi: Math.round(m), id: typeof x[3] === 'string' && /^[A-Za-z0-9_.:-]{1,80}$/.test(x[3]) ? x[3] : null });
      });
      if (!note.length) return;
      note.sort(function (a, b) { return a.t - b.t; });
      out.strofe.push({ s: Math.round(numero(st.s, 0, 99) || 0), bpm: numero(st.bpm, 10, 400) || 0, alt: Math.round(numero(st.alt, -24, 24) || 0), lat: numero(st.lat, 0, 2) || 0, note: note });
    });
    return out.strofe.length ? out : null;
  }
  function leggiTag(bytes) {
    var t = etichette(bytes)[NOME_TAG];
    if (!t) return null;
    try { return tempiPuliti(JSON.parse(t)); } catch (e) { return null; }
  }
  /* scriviTag(tempi) -> Uint8Array: un'etichetta ID3v2.3 con dentro i tempi, da mettere DAVANTI ai byte di un MP3 che non
   * ha gia' un'etichetta. tempi come li legge leggiTag; i numeri vengono arrotondati (millesimi di secondo). */
  function scriviTag(tempi) {
    function r3(x) { return Math.round(x * 1000) / 1000; }
    var o = { canti_tempi: 1, app: tempi.app || '', canto: tempi.canto || {}, voce: tempi.voce || '', ritardo: r3(tempi.ritardo || 0),
      strofe: (tempi.strofe || []).map(function (st) {
        return { s: st.s, bpm: st.bpm || 0, alt: st.alt || 0, lat: r3(st.lat || 0), note: st.note.map(function (x) { var v = [r3(x.t), r3(x.d), x.midi]; if (x.id) v.push(x.id); return v; }) };
      }) };
    var json = JSON.stringify(o).replace(/[\u0080-\uffff]/g, function (ch) { return '\\u' + ('0000' + ch.charCodeAt(0).toString(16)).slice(-4); });
    var corpo = 1 + NOME_TAG.length + 1 + json.length, tot = 10 + corpo;
    var b = new Uint8Array(10 + tot), p = 0, i;
    function metti(s) { for (var j = 0; j < s.length; j++) b[p++] = s.charCodeAt(j) & 0xff; }
    metti('ID3'); b[p++] = 3; b[p++] = 0; b[p++] = 0;
    b[p++] = (tot >> 21) & 0x7f; b[p++] = (tot >> 14) & 0x7f; b[p++] = (tot >> 7) & 0x7f; b[p++] = tot & 0x7f;
    metti('TXXX'); b[p++] = (corpo >>> 24) & 0xff; b[p++] = (corpo >>> 16) & 0xff; b[p++] = (corpo >>> 8) & 0xff; b[p++] = corpo & 0xff; b[p++] = 0; b[p++] = 0;
    b[p++] = 0; metti(NOME_TAG); b[p++] = 0; metti(json);
    return b;
  }
  // i pezzi da ascoltare di un MP3 con i tempi: ogni strofa da poco prima della sua prima nota a poco dopo l'ultima
  function pezziDaTempi(tempi) {
    var out = [], prima = 0;
    tempi.strofe.forEach(function (st) {
      var u = st.note[st.note.length - 1];
      var da = Math.max(prima, st.note[0].t - 0.35), a = u.t + u.d + 0.6;
      out.push({ strofa: st.s, da: da, a: a, note: st.note, alt: st.alt, lat: st.lat + (tempi.ritardo || 0), bpm: st.bpm });
      prima = a;
    });
    out.forEach(function (p, i) { if (i + 1 < out.length && p.a > out[i + 1].note[0].t - 0.05) p.a = Math.max(p.da + 0.1, out[i + 1].note[0].t - 0.05); });
    return out;
  }
  // il pezzo da ascoltare di una strofa registrata con Registra Canti (una voce di registrazioni.json), oppure null
  // se la registrazione non ha la linea del tempo (versioni vecchie mai riaperte con Registra Canti 1.4.4 o dopo)
  function pezzoDaRc(info) {
    var lt = Array.isArray(info.linea_tempo) ? info.linea_tempo : null;
    if (!lt || !lt.length) return null;
    var note = [];
    lt.forEach(function (x) {
      if (!x || !isFinite(x.t) || !isFinite(x.midi)) return;
      note.push({ t: +x.t, d: isFinite(x.d) ? +x.d : 0, midi: Math.round(+x.midi), id: typeof x.id === 'string' && x.id ? x.id : null });
    });
    if (!note.length) return null;
    note.sort(function (a, b) { return a.t - b.t; });
    var u = note[note.length - 1], durata = +info.durata > 0 ? +info.durata : u.t + u.d + 1;
    return { strofa: parseInt(info.strofa, 10) || 1, da: Math.max(0, note[0].t - 0.6), a: Math.min(durata, u.t + u.d + 1), note: note,
      alt: Math.round(+info.trasposizione || 0), lat: +info.latenza_uscita_s > 0 && +info.latenza_uscita_s < 1 ? +info.latenza_uscita_s : 0, bpm: +info.bpm || 0 };
  }

  // ================================================================ dove stanno i file
  /* I file audio collegati a mano stanno sull'apparecchio: sul PC in Dati\registrazioni (li tiene il server), sul telefono
   * nella memoria dell'app (cartella "registrazioni": li copia la parte Android). L'elenco e' di questo apparecchio e non
   * viaggia con le copie di sicurezza: sul PC e' Dati\registrazioni\indice.json, sul telefono sta nell'archivio degli
   * spartiti con la chiave "r-indice". Una voce dell'elenco:
   *   { id, nome, file, bytes, data, canto: { tipo: 's' | 'c', id, libro, numero, titolo } | null, voce, strofe: [1, 2] | null }
   * canto = a quale spartito ('s') o canto di testo ('c') e' collegata (null: arrivata da fuori, ancora da collegare);
   * strofe = le strofe dell'etichetta CANTI_TEMPI, se il file la porta (allora si ascolta a tempo con lo spartito).
   * Le registrazioni di Registra Canti non stanno nell'elenco: il PC le legge dalla sua cartella ogni volta. */
  var PC = typeof window !== 'undefined' && !!window.IS_PC;
  var App = null, indice = null, rcStato = { trovata: false, cartella: '' };
  var CHIAVE_INDICE = 'r-indice';
  var TIPI = { mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', mp4: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', oga: 'audio/ogg',
    opus: 'audio/ogg', flac: 'audio/flac', webm: 'audio/webm', amr: 'audio/amr', '3gp': 'audio/3gpp', wma: 'audio/x-ms-wma' };
  function ponte() { return (typeof window !== 'undefined' && window.Android) || null; }
  function sulTelefono() { var a = ponte(); return !PC && !!(a && a.recChunk && a.recSize); }
  function estensione(nome) { var m = /\.([A-Za-z0-9]{2,5})$/.exec(String(nome || '')); return m ? m[1].toLowerCase() : ''; }
  function audio(nome) { return !!TIPI[estensione(nome)]; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function oggi() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function dataIt(d) { var m = /^(\d{4})-(\d\d)-(\d\d)/.exec(String(d || '')); return m ? m[3] + '/' + m[2] + '/' + m[1] : ''; }
  function grandezza(n) { n = +n || 0; return n >= 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1024)) + ' kB'; }
  function testoCorto(x, n) { return typeof x === 'string' || typeof x === 'number' ? String(x).replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, n) : ''; }
  function messaggio(e) { return (e && e.message) || 'errore'; }
  function cantoPulito(c) {
    if (!c || typeof c !== 'object' || (c.tipo !== 's' && c.tipo !== 'c') || !testoCorto(c.id, 200)) return null;
    return { tipo: c.tipo, id: testoCorto(c.id, 200), libro: testoCorto(c.libro, 120), numero: testoCorto(c.numero, 20), titolo: testoCorto(c.titolo, 200) };
  }
  function vocePulita(e) {
    if (!e || typeof e !== 'object' || !testoCorto(e.id, 60) || !testoCorto(e.file, 200) || !audio(e.file) || /[\\/]/.test(e.file)) return null;
    var strofe = Array.isArray(e.strofe) ? e.strofe.map(function (x) { return Math.round(+x); }).filter(function (x) { return x >= 0 && x < 100; }).slice(0, 60) : null;
    return { id: testoCorto(e.id, 60), nome: testoCorto(e.nome, 150) || testoCorto(e.file, 150), file: testoCorto(e.file, 200), bytes: +e.bytes > 0 ? Math.round(+e.bytes) : 0,
      data: /^\d{4}-\d\d-\d\d$/.test(e.data) ? e.data : '', canto: cantoPulito(e.canto), voce: testoCorto(e.voce, 80), strofe: strofe && strofe.length ? strofe : null };
  }
  function elencoPulito(v) {
    var out = [], visti = {};
    (Array.isArray(v) ? v : []).forEach(function (e) { var p = vocePulita(e); if (p && !visti[p.id]) { visti[p.id] = 1; out.push(p); } });
    return out;
  }
  function json(r) { if (!r.ok) throw new Error('il programma non risponde (' + r.status + ')'); return r.json(); }
  var nId = 0;
  function nuovoId() { return 'r' + Date.now().toString(36) + (nId++).toString(36) + Math.floor(Math.random() * 1296).toString(36); }
  function nuovaVoce(file, nome, bytes, canto, tempi) {
    return vocePulita({ id: nuovoId(), nome: String(nome || file).replace(/\.[A-Za-z0-9]{2,5}$/, ''), file: file, bytes: bytes, data: oggi(), canto: canto || null,
      voce: tempi ? tempi.voce : '', strofe: tempi ? tempi.strofe.map(function (s) { return s.s; }) : null });
  }
  // telefono: l'elenco si rimette d'accordo con i file che ci sono davvero (un file arrivato a meta', uno sparito)
  function accordoTelefono(v) {
    var a = ponte(), ci = null;
    try { if (a && a.recList) ci = JSON.parse(a.recList() || '[]'); } catch (e) { ci = null; }
    if (!Array.isArray(ci)) return { elenco: v, cambiato: false };
    var nomi = {}, usati = {}, cambiato = false;
    ci.forEach(function (f) { if (f && typeof f.n === 'string') nomi[f.n] = +f.b || 0; });
    var out = v.filter(function (e) { usati[e.file] = 1; if (nomi[e.file] === undefined) { cambiato = true; return false; } return true; });
    Object.keys(nomi).forEach(function (n) {
      if (usati[n] || !audio(n)) return;
      var e = nuovaVoce(n, n.replace(/^[0-9a-z]{6,12}_/, ''), nomi[n], null, null);
      if (e) { out.push(e); cambiato = true; }
    });
    return { elenco: out, cambiato: cambiato };
  }
  function leggiIndice(forza) {
    if (indice && !forza) return Promise.resolve(indice);
    if (PC) {
      return fetch('/api/registrazioni').then(json).then(function (j) {
        indice = elencoPulito(j.indice); rcStato = j.registra_canti || rcStato;
        return indice;
      });
    }
    var v = [], a = ponte();
    try { if (a && a.spGet) v = JSON.parse(a.spGet(CHIAVE_INDICE) || '[]'); } catch (e) { v = []; }
    var r = accordoTelefono(elencoPulito(v));
    indice = r.elenco;
    if (r.cambiato) { try { a.spPut(CHIAVE_INDICE, JSON.stringify(indice)); } catch (e) { } }
    return Promise.resolve(indice);
  }
  function scriviIndice() {
    var t = JSON.stringify(indice || []);
    if (PC) {
      return fetch('/api/registrazioni_indice', { method: 'POST', body: t }).then(json).then(function (j) { if (!j.ok) throw new Error(j.errore || 'elenco non salvato'); });
    }
    var a = ponte();
    try { if (a && a.spPut && a.spPut(CHIAVE_INDICE, t) === false) return Promise.reject(new Error('non riesco a salvare (memoria piena?)')); } catch (e) { return Promise.reject(e); }
    return Promise.resolve();
  }
  function daB64(t) { var s = atob(t), b = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; }
  // i byte di un file del telefono, un pezzo per volta (senza bloccare la pagina); fino = quanti ne servono (tutti, se manca)
  function byteTelefono(file, fino) {
    var a = ponte(), tot = -1;
    if (a && a.recBytes) return a.recBytes(file, fino);
    try { tot = +a.recSize(file); } catch (e) { tot = -1; }
    if (!(tot > 0)) return Promise.reject(new Error('il file audio non c\u2019\u00e8 pi\u00f9'));
    var n = Math.min(tot, fino || tot), out = new Uint8Array(n), off = 0, PASSO = 393216;
    return new Promise(function (ok, ko) {
      (function avanti() {
        try {
          var b = daB64(a.recChunk(file, off, Math.min(PASSO, n - off)));
          if (!b.length) return ko(new Error('non riesco a leggere il file audio'));
          out.set(b.subarray(0, Math.min(b.length, n - off)), off); off += b.length;
        } catch (e) { return ko(e); }
        if (off >= n) ok(out.buffer); else setTimeout(avanti, 0);
      })();
    });
  }
  function indirizzo(e) { return '/api/registrazione_audio?f=' + encodeURIComponent(e.file); }
  function bytesDi(e) {
    if (PC) return fetch(indirizzo(e)).then(function (r) { if (!r.ok) throw new Error('il file audio non c\u2019\u00e8 pi\u00f9'); return r.arrayBuffer(); });
    if (sulTelefono()) return byteTelefono(e.file);
    return Promise.reject(new Error('qui i file audio non si possono leggere'));
  }
  function urlCopia(e) { return bytesDi(e).then(function (b) { return URL.createObjectURL(new Blob([b], { type: TIPI[estensione(e.file)] || 'audio/mpeg' })); }); }
  // un indirizzo da dare a un lettore audio: sul PC quello del server; sul telefono quello del file nella memoria dell'app
  // e, dove la pagina non lo puo' aprire, una copia in memoria (da liberare con libera)
  function urlDi(e) {
    if (PC) return Promise.resolve(indirizzo(e));
    var a = ponte(), u = '';
    try { if (a && a.recUrl) u = String(a.recUrl(e.file) || ''); } catch (er) { u = ''; }
    return u ? Promise.resolve(u) : urlCopia(e);
  }
  function libera(url) { if (/^blob:/.test(url || '')) { try { URL.revokeObjectURL(url); } catch (e) { } } }
  // PC: un file scelto nella pagina va al server, che lo tiene in Dati\registrazioni
  function aggiungiPc(file, canto) {
    if (!audio(file.name)) return Promise.reject(new Error('\u201c' + file.name + '\u201d non \u00e8 un file audio che conosco'));
    return new Promise(function (ok, ko) { var r = new FileReader(); r.onload = function () { ok(r.result); }; r.onerror = function () { ko(new Error('non riesco a leggere il file')); }; r.readAsArrayBuffer(file); }).then(function (buf) {
      var tempi = leggiTag(new Uint8Array(buf));
      return fetch('/api/registrazione_file?nome=' + encodeURIComponent(file.name), { method: 'POST', body: buf }).then(json).then(function (j) {
        if (!j.ok) throw new Error(j.errore || 'file non salvato');
        return leggiIndice().then(function () {
          var v = nuovaVoce(j.file, file.name, j.bytes, canto, tempi);
          indice.push(v);
          return scriviIndice().then(function () { return { voce: v, tempi: tempi }; });
        });
      });
    });
  }
  // i tempi scritti in un file del telefono: basta leggerne l'inizio (l'etichetta sta in testa)
  function tempiTelefono(file) {
    return byteTelefono(file, 400000).then(function (inizio) {
      var b = new Uint8Array(inizio), serve = 0;
      if (b.length >= 10 && b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) serve = 10 + (((b[6] & 0x7f) << 21) | ((b[7] & 0x7f) << 14) | ((b[8] & 0x7f) << 7) | (b[9] & 0x7f));
      return serve > b.length && serve < 8000000 ? byteTelefono(file, serve) : inizio;
    }).then(function (buf) { return leggiTag(new Uint8Array(buf)); }, function () { return null; });
  }
  // telefono: il file e' gia' nella memoria dell'app (l'ha copiato la parte Android); qui entra nell'elenco
  function aggiungiTel(file, nome, bytes, canto) {
    return tempiTelefono(file).then(function (tempi) {
      return leggiIndice().then(function () {
        var v = indice.filter(function (e) { return e.file === file; })[0];
        if (v) { v.nome = testoCorto(String(nome || file).replace(/\.[A-Za-z0-9]{2,5}$/, ''), 150) || v.nome; if (canto) v.canto = cantoPulito(canto); v.voce = tempi ? tempi.voce : ''; v.strofe = tempi ? tempi.strofe.map(function (s) { return s.s; }) : null; }
        else { v = nuovaVoce(file, nome, bytes, canto, tempi); if (!v) throw new Error('non \u00e8 un file audio che conosco'); indice.push(v); }
        return scriviIndice().then(function () { return { voce: v, tempi: tempi }; });
      });
    });
  }
  // una registrazione appena fatta dalla pagina (registra.js): il file c'e' gia', qui entra nell'elenco, collegata al
  // suo canto (senza canto resta tra quelle da collegare)
  function registrata(file, nome, bytes, canto) {
    return leggiIndice().then(function () {
      var v = indice.filter(function (e) { return e.file === file; })[0];
      if (v) { if (canto) v.canto = cantoPulito(canto); if (bytes > 0) v.bytes = Math.round(bytes); }
      else { v = nuovaVoce(file, nome, bytes, canto, null); if (!v) throw new Error('non \u00e8 un file audio che conosco'); indice.push(v); }
      // due registrazioni fatte nello stesso minuto hanno lo stesso nome: la seconda prende "(2)"
      var base = testoCorto(nome, 140) || v.nome, n = base, i = 2;
      while (indice.some(function (e) { return e !== v && e.nome === n; })) n = base + ' (' + (i++) + ')';
      v.nome = n;
      return scriviIndice().then(function () { return v; });
    });
  }
  // mandare in giro una registrazione: sul telefono la condivisione di Android (WhatsApp, posta...), sul PC una copia
  // nei Download, da allegare
  function conNome(e) { var est = estensione(e.file); return (e.nome || 'registrazione') + (est ? '.' + est : ''); }
  function puoCondividere() { var a = ponte(); return PC || !!(a && a.recShare); }
  function condividi(e) {
    if (PC) {
      return fetch('/api/registrazione_copia', { method: 'POST', body: JSON.stringify(e.vm ? { vm: e.vm, nome: e.vm } : { file: e.file, nome: conNome(e) }) }).then(json).then(function (j) {
        if (!j.ok) throw new Error(j.errore || 'copia non riuscita');
        return j;
      });
    }
    var a = ponte();
    try { a.recShare(e.file, conNome(e)); } catch (er) { return Promise.reject(er); }
    return Promise.resolve({});
  }
  function trova(id) { return (indice || []).filter(function (e) { return e.id === id; })[0] || null; }
  function cambia(id, dati) {
    return leggiIndice().then(function () {
      var e = trova(id); if (!e) throw new Error('registrazione non trovata');
      if (dati.nome !== undefined) e.nome = testoCorto(dati.nome, 150) || e.nome;
      if (dati.canto !== undefined) e.canto = cantoPulito(dati.canto);
      return scriviIndice().then(function () { return e; });
    });
  }
  // toglie una registrazione dall'elenco: sul PC il file va in Dati\registrazioni\Tolte, sul telefono viene cancellato
  function togli(id) {
    return leggiIndice().then(function () {
      var e = trova(id); if (!e) return;
      if (LS.chiave === 'p:' + e.id) lsChiudi();
      indice = indice.filter(function (x) { return x !== e; });
      return scriviIndice().then(function () {
        if (indice.some(function (x) { return x.file === e.file; })) return;
        if (PC) return fetch('/api/registrazione_togli', { method: 'POST', body: JSON.stringify({ file: e.file }) }).then(function () { }, function () { });
        var a = ponte(); try { if (a && a.recDel) a.recDel(e.file); } catch (er) { }
      });
    });
  }

  // ================================================================ il lettore semplice (un file audio e basta)
  /* Un solo lettore per tutta l'app, staccato dalla pagina: i suoi comandi (suona e pausa, cursore, tempo) si disegnano
   * dove servono (nella finestra Registrazioni, nel pannello dell'ascolto dello spartito, nella barra del canto) e seguono
   * tutti lo stesso lettore. Cosi', chiusa la finestra, l'ascolto continua e i comandi restano sulla pagina, per ascoltare
   * leggendo il canto. Passando a un altro canto il lettore si chiude; tra un canto e il suo spartito continua. */
  var LS = { au: null, chiave: '', titolo: '', url: '', di: [], viste: [], errore: '', e: null };     // di = il canto della pagina da cui e' partito
  var ICO_VIA = '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>', ICO_PAUSA = '<svg viewBox="0 0 24 24"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>';
  function mmss(t) { t = Math.max(0, Math.floor(+t || 0)); return Math.floor(t / 60) + ':' + ('0' + (t % 60)).slice(-2); }
  function lsAu() {
    if (LS.au) return LS.au;
    var au = LS.au = new Audio();
    au.preload = 'auto';
    ['play', 'playing', 'pause', 'timeupdate', 'durationchange', 'loadedmetadata', 'ended', 'emptied', 'seeked'].forEach(function (ev) { au.addEventListener(ev, lsAggiorna); });
    au.addEventListener('error', function () {
      if (!LS.chiave) return;
      // telefono: se la pagina non riesce ad aprire il file dov'e', lo legge e lo suona da una copia in memoria
      var e = LS.e, chiave = LS.chiave;
      if (e && !PC && !/^blob:/.test(LS.url)) {
        LS.e = null;
        urlCopia(e).then(function (url) { if (LS.chiave !== chiave) return libera(url); LS.url = url; au.src = url; lsVia(); }, function () { lsErrore(); });
        return;
      }
      lsErrore();
    });
    return au;
  }
  function lsErrore() { LS.errore = 'Questo file audio qui non si riesce a suonare'; lsAggiorna(); if (App) App.toast(LS.errore); }
  function lsAggiorna() {
    var au = LS.au, attivo = !!LS.chiave, dur = au && isFinite(au.duration) ? au.duration : 0, ora = au ? au.currentTime || 0 : 0;
    LS.viste = LS.viste.filter(function (v) { return document.body.contains(v.el); });
    LS.viste.forEach(function (v) {
      v.el.classList.toggle('hidden', !attivo);
      if (!attivo) return;
      var b = v.el.querySelector('[data-ls=pp]'), c = v.el.querySelector('[data-ls=pos]'), t = v.el.querySelector('[data-ls=t]'), n = v.el.querySelector('[data-ls=n]');
      var st = au.paused ? 'pausa' : 'suona', scritta = LS.errore || LS.titolo;
      if (b.dataset.st !== st) { b.dataset.st = st; b.innerHTML = au.paused ? ICO_VIA : ICO_PAUSA; }
      if (n.textContent !== scritta) n.textContent = scritta;
      c.disabled = !dur; if (!v.trascina) c.value = dur ? Math.round(ora / dur * 1000) : 0;
      t.textContent = mmss(ora) + (dur ? ' / ' + mmss(dur) : '');
    });
    // sta suonando ma i suoi comandi non sono piu' sullo schermo (una finestra chiusa in un altro modo, la vista dello
    // spartito cambiata): li chiede alla pagina dello spartito, che li mette nel pannello dell'ascolto
    if (attivo && au && !au.paused && !LS.viste.length) {
      var ap = App && App.aperto ? App.aperto() : null;
      if (ap && ap.lettore) ap.lettore();
    }
  }
  // disegna in el i comandi del lettore (el si nasconde da solo quando non c'e' niente in ascolto); con x anche "chiudi"
  function lsVista(el, x) {
    if (!el) return;
    el.classList.add('regls');
    el.innerHTML = '<button class="sb pri" data-ls="pp" title="Suona / pausa"></button><span class="lsn" data-ls="n"></span>' +
      '<input type="range" data-ls="pos" min="0" max="1000" value="0" title="Avanti e indietro nella registrazione"><span class="lst" data-ls="t"></span>' +
      (x ? '<button class="sb sx" data-ls="x" title="Chiudi l\u2019ascolto">\u2715</button>' : '');
    var v = { el: el, trascina: false }, c = el.querySelector('[data-ls=pos]');
    el.querySelector('[data-ls=pp]').onclick = lsAlterna;
    if (x) el.querySelector('[data-ls=x]').onclick = lsChiudi;
    c.addEventListener('input', function () { v.trascina = true; var au = LS.au; if (au && isFinite(au.duration)) { try { au.currentTime = c.value / 1000 * au.duration; } catch (e) { } } });
    c.addEventListener('change', function () { v.trascina = false; });
    LS.viste = LS.viste.filter(function (y) { return y.el !== el; }); LS.viste.push(v);
    lsAggiorna();
  }
  function lsVia() {
    // un suono per volta: lo strumento che sta suonando lo spartito va in pausa
    try { var S = window.Suona; if (S && S.attivo && S.attivo() && /^(suona|carico)$/.test(S.stato())) S.pausa(); } catch (e) { }
    var p = LS.au.play(); if (p && p.catch) p.catch(function () { });
  }
  function lsPausa() { if (LS.au && LS.chiave) { try { LS.au.pause(); } catch (e) { } } }
  function lsAlterna() { var au = LS.au; if (!au || !LS.chiave) return; if (au.paused) lsVia(); else au.pause(); }
  function lsApriUrl(chiave, titolo, url, e) {
    var au = lsAu();
    if (LS.url && LS.url !== url) libera(LS.url);
    var ap = App && App.aperto ? App.aperto() : null;
    LS.chiave = chiave; LS.titolo = titolo; LS.url = url; LS.errore = ''; LS.di = (ap && ap.chiavi) || []; LS.e = e || null;
    au.src = url;
    lsVia();
    lsAggiorna();
  }
  function lsApri(e) { return urlDi(e).then(function (url) { lsApriUrl('p:' + e.id, e.nome, url, e); }); }
  function lsChiudi() {
    var au = LS.au, era = LS.chiave;
    if (!au) return;
    try { au.pause(); } catch (e) { }
    LS.chiave = ''; LS.titolo = ''; LS.errore = ''; LS.e = null;
    if (era) { au.removeAttribute('src'); try { au.load(); } catch (e) { } }
    libera(LS.url); LS.url = '';
    lsAggiorna();
  }
  // che cosa c'e' nel lettore: null, oppure { chiave, titolo, suona, inMezzo } (inMezzo: sta suonando o e' in pausa a meta')
  function lsAttivo() {
    var au = LS.au; if (!LS.chiave || !au) return null;
    return { chiave: LS.chiave, titolo: LS.titolo, suona: !au.paused, inMezzo: !au.paused || (au.currentTime > 0 && !au.ended) };
  }
  // la pagina cambia: l'ascolto continua solo se quella nuova e' dello stesso canto (k = { tipo, id }, oppure null)
  function lsRotta(k) { if (LS.chiave && !(k && LS.di.some(function (x) { return x.tipo === k.tipo && x.id === k.id; }))) lsChiudi(); }

  // ================================================================ le registrazioni di un canto, pronte da ascoltare
  var cache = [];                 // gli ultimi file decodificati: [{ k, p: Promise<AudioBuffer> }]
  function decodificato(k, prendi) {
    for (var i = 0; i < cache.length; i++) if (cache[i].k === k) { var x = cache.splice(i, 1)[0]; cache.push(x); return x.p; }
    var p = prendi().then(function (bytes) { return window.Suona.decodifica(bytes); });
    cache.push({ k: k, p: p });
    while (cache.length > 3) cache.shift();
    p.catch(function () { cache = cache.filter(function (c) { return c.k !== k; }); });
    return p;
  }
  function indirizzoRc(voce, file) { return '/api/registrazione_rc_audio?v=' + encodeURIComponent(voce) + '&f=' + encodeURIComponent(file); }
  // una voce di Registra Canti: un pezzo per ogni strofa registrata, ognuno con il suo file
  function fonteRc(v) {
    var f = { chiave: 'rc:' + v.voce, tipo: 'rc', nome: v.voce || 'Voce principale', voce: v.voce, pezzi: [], senza: [], tutte: [], data: '' };
    (v.strofe || []).slice().sort(function (a, b) { return (parseInt(a.strofa, 10) || 1) - (parseInt(b.strofa, 10) || 1); }).forEach(function (info) {
      var url = indirizzoRc(v.voce, info.file), pz = pezzoDaRc(info), n = parseInt(info.strofa, 10) || 1;
      f.tutte.push({ strofa: n, url: url, aTempo: !!pz });
      if (String(info.data || '') > f.data) f.data = String(info.data || '');
      if (!pz) { f.senza.push(n); return; }
      pz.audio = function () { return decodificato(url, function () { return fetch(url).then(function (r) { if (!r.ok) throw new Error('il file della registrazione non c\u2019\u00e8 pi\u00f9'); return r.arrayBuffer(); }); }); };
      f.pezzi.push(pz);
    });
    f.prepara = function () { return Promise.resolve(f); };
    return f;
  }
  // un file collegato che porta i tempi (un MP3 con l'etichetta CANTI_TEMPI): i pezzi si conoscono dopo averlo letto
  function fonteFile(e) {
    // il nome: prima chi canta (quello che distingue una voce dall'altra nella scelta "Voce: ..."), poi il nome del file
    var conVoce = e.voce && String(e.nome).toLowerCase().indexOf(String(e.voce).toLowerCase()) < 0;
    var f = { chiave: 'f:' + e.id, tipo: 'file', nome: (conVoce ? e.voce + ' \u00b7 ' : '') + e.nome, voce: e.voce, pezzi: null, senza: [], e: e, strofe: e.strofe || [], data: e.data };
    f.prepara = function () {
      if (f.pezzi) return Promise.resolve(f);
      if (!f._p) {
        f._p = bytesDi(e).then(function (b) {
          var t = leggiTag(new Uint8Array(b));
          if (!t) throw new Error('in questo file non ci sono i tempi delle note');
          var pronto = decodificato(f.chiave, function () { return Promise.resolve(b); });
          var pezzi = pezziDaTempi(t).map(function (pz) { pz.audio = function () { return decodificato(f.chiave, function () { return bytesDi(e); }); }; return pz; });
          return pronto.then(function () { f.pezzi = pezzi; return f; });
        });
        f._p.catch(function () { f._p = null; });
      }
      return f._p;
    };
    return f;
  }
  /* Un canto cantato da Voce Mia (solo PC): un MP3 con i tempi delle note che resta nella cartella "Canti cantati" di
   * Voce Mia. Il server dice quali ci sono per lo spartito (v = { file, bytes, data, voce, strofe }); qui lo si legge
   * da li' quando serve, senza copiarlo e senza metterlo nell'elenco. conFile: nel nome anche quello del file (quando
   * la stessa voce ha cantato lo stesso inno piu' di una volta). */
  function indirizzoVm(file) { return '/api/registrazione_vm_audio?f=' + encodeURIComponent(file); }
  function fonteVm(v, conFile) {
    var url = indirizzoVm(v.file), base = String(v.file).replace(/\.[^.]*$/, '');
    var f = { chiave: 'vm:' + v.file, tipo: 'vm', nome: (v.voce || 'Voce Mia') + (conFile ? ' \u00b7 ' + base : ''), voce: v.voce || '', pezzi: null, senza: [],
      strofe: v.strofe || [], data: v.data || '', vm: v.file, url: url, bytes: v.bytes || 0 };
    var k = f.chiave + '|' + f.bytes + '|' + f.data;        // rifatto il canto (stesso nome, file nuovo) non vale piu' quello decodificato prima
    function bytes() { return fetch(url).then(function (r) { if (!r.ok) throw new Error('il file di Voce Mia non c\u2019\u00e8 pi\u00f9'); return r.arrayBuffer(); }); }
    f.prepara = function () {
      if (f.pezzi) return Promise.resolve(f);
      if (!f._p) {
        f._p = bytes().then(function (b) {
          var t = leggiTag(new Uint8Array(b));
          if (!t) throw new Error('in questo file non ci sono i tempi delle note');
          var pronto = decodificato(k, function () { return Promise.resolve(b); });
          var pezzi = pezziDaTempi(t).map(function (pz) { pz.audio = function () { return decodificato(k, bytes); }; return pz; });
          return pronto.then(function () { f.pezzi = pezzi; return f; });
        });
        f._p.catch(function () { f._p = null; });
      }
      return f._p;
    };
    return f;
  }
  function delCanto(e, chiavi) { return !!e.canto && (chiavi || []).some(function (k) { return k.tipo === e.canto.tipo && k.id === e.canto.id; }); }
  /* fonti(chiavi) -> le registrazioni di un canto. chiavi = [{ tipo: 's', id }, { tipo: 'c', id }]: lo spartito e, se c'e',
   * il suo canto di testo (o il contrario). Esce { aTempo: [fonte], file: [voce dell'elenco], daCollegare: [voce],
   * quante, rc: { trovata, cartella }, vm: { trovata, cartella } }: rc dice se c'e' la cartella di Registra Canti, vm
   * quella di Voce Mia (PC). Le fonti "a tempo" hanno prepara() -> Promise e poi pezzi: [{ strofa, da, a, note,
   * alt, lat, audio() -> Promise<AudioBuffer> }]; i file senza tempi si ascoltano e basta (lettore semplice). */
  function fonti(chiavi) {
    var sp = (chiavi || []).filter(function (k) { return k.tipo === 's'; })[0];
    var rc = sp && PC ? fetch('/api/registrazioni_rc?id=' + encodeURIComponent(sp.id)).then(json).catch(function () { return null; }) : Promise.resolve(null);
    return Promise.all([leggiIndice(), rc]).then(function (r) {
      var out = { aTempo: [], file: [], daCollegare: r[0].filter(function (e) { return !e.canto; }), rc: r[1] ? { trovata: !!r[1].trovata, cartella: r[1].cartella || '' } : rcStato };
      ((r[1] && r[1].voci) || []).forEach(function (v) { var f = fonteRc(v); if (f.tutte.length) out.aTempo.push(f); });
      var vm = (r[1] && r[1].vm) || null, cantati = ((vm && vm.file) || []).filter(function (v) { return v && v.file; }), perVoce = {};
      cantati.forEach(function (v) { var q = v.voce || ''; perVoce[q] = (perVoce[q] || 0) + 1; });
      cantati.forEach(function (v) { out.aTempo.push(fonteVm(v, perVoce[v.voce || ''] > 1)); });
      out.vm = { trovata: !!(vm && vm.trovata), cartella: (vm && vm.cartella) || '' };
      r[0].forEach(function (e) {
        if (!delCanto(e, chiavi)) return;
        if (e.strofe && sp) out.aTempo.push(fonteFile(e)); else out.file.push(e);
      });
      out.quante = out.aTempo.length + out.file.length;
      return out;
    });
  }

  // ================================================================ la finestra "Registrazioni" di un canto
  /* finestra(o): o = { chiavi, canto: { tipo, id, libro, numero, titolo }, titolo, conSpartito,
   *   ascolta(fonte)   per ascoltare una registrazione a tempo insieme allo spartito (solo dalla pagina dello spartito)
   *   cambiato()       l'elenco e' cambiato (un file collegato, tolto, rinominato)
   *   chiusa()         la finestra e' stata chiusa (il lettore semplice puo' essere ancora in ascolto) } */
  var aperta = null;              // la finestra aperta: { o }
  function strofeScritte(l) { return l.length === 1 ? 'strofa ' + l[0] : 'strofe ' + l.join(', '); }
  function chiudiFinestra() {
    var a = aperta; aperta = null;
    if (!a) return;
    var st = lsAttivo();
    if (st && !st.inMezzo) lsChiudi();
    if (a.o.chiusa) a.o.chiusa();
  }
  function finestra(o) {
    if (!App) return;
    var mia = aperta = { o: o };
    var p = App.modal('<h3>Registrazioni</h3><div class="regt">' + esc(o.titolo || '') + '</div>' +
      '<div class="suono regp hidden" id="regP"></div>' +
      '<div id="regL"><div class="regv">Cerco le registrazioni\u2026</div></div>' +
      '<div class="btns">' + (puoRegistrare() ? '<button class="btn" id="regRec"><span class="recd"></span>Registra\u2026</button>' : '') +
      '<button class="btn" id="regPiu">Collega un file audio\u2026</button><button class="btn pri" data-a="ok">Chiudi</button></div>', { onclose: chiudiFinestra });
    p.classList.add('regf');
    lsVista(p.querySelector('#regP'));
    p.querySelector('[data-a=ok]').onclick = function () { App.closeModal(); };
    p.querySelector('#regPiu').onclick = function () { scegliFile(o.canto, function () { if (aperta === mia) disegna(); if (o.cambiato) o.cambiato(); }); };
    // registrare adesso, con il microfono: la finestra si chiude e i comandi compaiono in cima (registra.js)
    var br = p.querySelector('#regRec');
    if (br) br.onclick = function () { if (!window.Registra.stato()) App.closeModal(); window.Registra.avvia({ canto: o.canto, chiavi: o.chiavi, titolo: o.titolo }); };
    function riapri() { finestra(o); if (o.cambiato) o.cambiato(); }
    function nonRiesco(er) { App.toast('Non ci riesco: ' + messaggio(er)); }
    function sentiVoce(e) { lsApri(e).catch(function (er) { App.toast('Non riesco ad aprire la registrazione: ' + messaggio(er)); }); }
    // mandarla in giro. Telefono: la condivisione di Android (si sceglie WhatsApp e il gruppo). PC: una copia nei
    // Download con il nome che si legge qui, da allegare in WhatsApp o nella posta.
    function manda(e) {
      condividi(e).then(function (j) {
        if (!PC) return;
        var q = App.modal('<h3>Copia nei Download</h3><p>' + (j.gia ? 'Nei Download c\u2019\u00e8 gi\u00e0 la copia di questa registrazione:' : 'Ho messo una copia della registrazione nei Download:') + '</p>' +
          '<p><b>' + esc(j.nome || conNome(e)) + '</b></p>' + (j.cartella ? '<p class="regv">' + esc(j.cartella) + '</p>' : '') +
          '<p>In WhatsApp sul PC: il \u201c+\u201d accanto al campo del messaggio (in qualche versione \u00e8 una graffetta), poi Documento, e la prendi dai Download. Oppure la trascini nella chat.</p>' +
          '<div class="btns"><button class="btn" data-a="reg">Torna alle registrazioni</button><button class="btn pri" data-a="ok">Va bene</button></div>', { center: true });
        q.querySelector('[data-a=reg]').onclick = function () { finestra(o); };
        q.querySelector('[data-a=ok]').onclick = function () { App.closeModal(); };
      }, nonRiesco);
    }
    function menuVoce(e, daCollegare) {
      var voci = [];
      if (puoCondividere()) voci.push({ label: PC ? 'Metti una copia nei Download (per mandarla con WhatsApp)' : 'Condividi\u2026 (WhatsApp, posta)', fn: function () { manda(e); } });
      voci.push({ label: 'Cambia il nome\u2026', fn: function () {
        App.promptBox('Nome della registrazione', e.nome, 'Salva', function (v) { cambia(e.id, { nome: v }).then(riapri, nonRiesco); });
      } });
      if (!daCollegare) voci.push({ label: 'Scollega da questo canto (resta tra quelle da collegare)', fn: function () { cambia(e.id, { canto: null }).then(riapri, nonRiesco); } });
      voci.push({ label: PC ? 'Togli (il file va nella cartella \u201cTolte\u201d)' : 'Elimina dall\u2019app', danger: true, fn: function () {
        App.confirmBox('Togliere la registrazione?', esc(e.nome) + (PC ? '<br><br>Il file audio non viene cancellato: finisce nella cartella \u201cTolte\u201d, dentro Dati\\registrazioni.' : '<br><br>Il file audio viene cancellato dalla memoria dell\u2019app. Se l\u2019avevi ricevuto su WhatsApp, l\u00ec resta.'),
          'Togli', function () { togli(e.id).then(riapri, nonRiesco); }, true);
      } });
      voci.push({ label: 'Torna alle registrazioni', fn: function () { finestra(o); } });
      App.menu(voci);
    }
    function riga(nome, sotto, tasti) { return '<div class="regr"><div class="regn"><b>' + esc(nome) + '</b><span>' + esc(sotto) + '</span></div><div class="regb">' + tasti + '</div></div>'; }
    function tastoSenti(id) { return '<button class="btn regc" data-f="' + esc(id) + '" title="Ascolta">\u25b6</button>'; }
    // il pulsante per mandarla: sul telefono il segno della condivisione, sul PC la freccia verso i Download
    function tastoManda(id) {
      if (!puoCondividere()) return '';
      return '<button class="btn regc" data-s="' + esc(id) + '" title="' + (PC ? 'Metti una copia nei Download, per mandarla con WhatsApp' : 'Condividi (WhatsApp, posta)') + '">' +
        '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        (PC ? '<path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/>' : '<circle cx="18" cy="5" r="2.6"/><circle cx="6" cy="12" r="2.6"/><circle cx="18" cy="19" r="2.6"/><path d="M8.3 10.7l7.4-4.3M8.3 13.3l7.4 4.3"/>') +
        '</svg></button>';
    }
    function tastoAltro(id, dc) { return '<button class="btn regc" data-m="' + esc(id) + '"' + (dc ? ' data-dc="1"' : '') + ' title="Altro: nome, manda, scollega, togli">\u22ee</button>'; }
    function disegna() {
      fonti(o.chiavi).then(function (f) {
        if (aperta !== mia) return;
        var l = p.querySelector('#regL'); if (!l || !document.body.contains(l)) return;
        var h = '', guida = f.aTempo.filter(function (x) { return x.tipo === 'rc'; }), conTempi = f.aTempo.filter(function (x) { return x.tipo === 'file'; });
        var cantate = f.aTempo.filter(function (x) { return x.tipo === 'vm'; });
        if (guida.length) {
          h += '<div class="regs">Cantate sulla guida con Registra Canti</div>';
          guida.forEach(function (x, i) {
            h += riga(x.nome, dataIt(x.data), x.tutte.map(function (s, j) { return '<button class="btn regc" data-rc="' + i + '" data-j="' + j + '" title="Ascolta la strofa ' + s.strofa + '">\u25b6 ' + s.strofa + '</button>'; }).join('') +
              (o.conSpartito && x.pezzi.length ? '<button class="btn pri" data-at="' + esc(x.chiave) + '">\u25b6 Con lo spartito</button>' : ''));
            if (x.senza.length) h += '<div class="regv">Senza i tempi delle note: ' + strofeScritte(x.senza) + '. Apri una volta Registra Canti (dalla versione 1.4.4): li prepara lui.</div>';
          });
        }
        if (cantate.length) {
          h += '<div class="regs">Cantate dalla voce sintetica con Voce Mia</div>';
          cantate.forEach(function (x, i) {
            h += riga(x.nome, [dataIt(x.data), 'a tempo, ' + strofeScritte(x.strofe)].filter(Boolean).join(' \u00b7 '),
              '<button class="btn regc" data-vm="' + i + '" title="Ascolta">\u25b6</button>' +
              (o.conSpartito ? '<button class="btn pri" data-at="' + esc(x.chiave) + '">\u25b6 Con lo spartito</button>' : '') +
              '<button class="btn regc" data-vs="' + i + '" title="Metti una copia nei Download, per mandarla con WhatsApp">' +
              '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/></svg></button>');
          });
        }
        if (conTempi.length || f.file.length) {
          h += '<div class="regs">File audio collegati</div>';
          conTempi.forEach(function (x) {
            h += riga(x.nome, [dataIt(x.data), 'a tempo, ' + strofeScritte(x.strofe)].filter(Boolean).join(' \u00b7 '), tastoSenti(x.e.id) +
              (o.conSpartito ? '<button class="btn pri" data-at="' + esc(x.chiave) + '">\u25b6 Con lo spartito</button>' : '') + tastoManda(x.e.id) + tastoAltro(x.e.id));
          });
          f.file.forEach(function (e) { h += riga(e.nome, [dataIt(e.data), e.bytes ? grandezza(e.bytes) : ''].filter(Boolean).join(' \u00b7 '), tastoSenti(e.id) + tastoManda(e.id) + tastoAltro(e.id)); });
        }
        if (f.daCollegare.length) {
          h += '<div class="regs">Arrivate da fuori, da collegare</div>';
          f.daCollegare.forEach(function (e) {
            h += riga(e.nome, [dataIt(e.data), e.bytes ? grandezza(e.bytes) : ''].filter(Boolean).join(' \u00b7 '), tastoSenti(e.id) + '<button class="btn" data-c="' + esc(e.id) + '">Collega a questo canto</button>' + tastoAltro(e.id, true));
          });
        }
        if (!f.quante && !f.daCollegare.length) h += '<div class="regv">Questo canto non ha ancora registrazioni. ' + (puoRegistrare() ? 'Con \u201cRegistra\u201d ne fai una adesso, con il microfono. ' : '') + 'Con \u201cCollega un file audio\u201d scegli un file che hai gi\u00e0: le prove del coro, un vocale ricevuto, un MP3.</div>';
        if (f.quante) h += '<div class="regv">Chiudendo questa finestra l\u2019ascolto continua: i comandi restano in alto, sopra il canto.</div>';
        if (PC && o.conSpartito && !guida.length) {
          h += '<div class="regv">' + (f.rc.trovata ? 'Le registrazioni fatte con Registra Canti compaiono qui da sole. Per questo canto non ce ne sono ancora.' :
            'Le registrazioni fatte con Registra Canti compaiono qui da sole, quando la cartella di Registra Canti sta accanto a quella di Canti e Spartiti.') + '</div>';
        }
        // Voce Mia: se ne parla solo a chi ce l'ha (la sua cartella e' stata trovata)
        if (PC && o.conSpartito && f.vm && f.vm.trovata && !cantate.length) h += '<div class="regv">Gli inni fatti cantare da Voce Mia compaiono qui da soli. Per questo canto non ce ne sono ancora.</div>';
        l.innerHTML = h;
        Array.prototype.forEach.call(l.querySelectorAll('[data-rc]'), function (b) {
          b.onclick = function () { var x = guida[+b.dataset.rc], s = x.tutte[+b.dataset.j]; lsApriUrl('rc:' + x.voce + ':' + s.strofa, x.nome + ' \u00b7 strofa ' + s.strofa, s.url); };
        });
        Array.prototype.forEach.call(l.querySelectorAll('[data-vm]'), function (b) { b.onclick = function () { var x = cantate[+b.dataset.vm]; if (x) lsApriUrl(x.chiave, x.nome, x.url); }; });
        Array.prototype.forEach.call(l.querySelectorAll('[data-vs]'), function (b) {
          b.onclick = function () { var x = cantate[+b.dataset.vs]; if (x) manda({ vm: x.vm, file: x.vm, nome: String(x.vm).replace(/\.[^.]*$/, '') }); };
        });
        Array.prototype.forEach.call(l.querySelectorAll('[data-f]'), function (b) { b.onclick = function () { var e = trova(b.dataset.f); if (e) sentiVoce(e); }; });
        Array.prototype.forEach.call(l.querySelectorAll('[data-m]'), function (b) { b.onclick = function () { var e = trova(b.dataset.m); if (e) menuVoce(e, !!b.dataset.dc); }; });
        Array.prototype.forEach.call(l.querySelectorAll('[data-s]'), function (b) { b.onclick = function () { var e = trova(b.dataset.s); if (e) manda(e); }; });
        Array.prototype.forEach.call(l.querySelectorAll('[data-c]'), function (b) {
          b.onclick = function () {
            var id = b.dataset.c;
            // un file con i tempi collegato a un canto di testo che ha il suo spartito: si ascolta a tempo da quello
            cambia(id, { canto: o.canto }).then(function () { if (aperta === mia) disegna(); if (o.cambiato) o.cambiato(); }).catch(function (er) { App.toast('Non riesco a collegarla: ' + messaggio(er)); });
          };
        });
        Array.prototype.forEach.call(l.querySelectorAll('[data-at]'), function (b) {
          b.onclick = function () {
            var x = f.aTempo.filter(function (y) { return y.chiave === b.dataset.at; })[0]; if (!x || !o.ascolta) return;
            b.disabled = true; b.textContent = 'Apro\u2026';
            x.prepara().then(function () { lsChiudi(); if (aperta === mia) App.closeModal(); o.ascolta(x); })
              .catch(function (er) { b.disabled = false; b.textContent = '\u25b6 Con lo spartito'; App.toast('Non riesco ad aprire la registrazione: ' + messaggio(er)); });
          };
        });
      }).catch(function (er) {
        var l = p.querySelector('#regL'); if (l && aperta === mia) l.innerHTML = '<div class="regv">Non riesco a leggere le registrazioni: ' + esc(messaggio(er)) + '</div>';
      });
    }
    disegna();
  }
  // ---- collegare un file audio
  var attesa = null, nGettone = 0;    // telefono: a quale canto va il file che si sta scegliendo
  function scegliFile(canto, fatto) {
    if (PC) {
      var inp = document.createElement('input');
      inp.type = 'file'; inp.multiple = true; inp.accept = 'audio/*,.mp3,.wav,.m4a,.aac,.ogg,.oga,.opus,.flac,.amr,.3gp,.wma,.webm';
      inp.id = 'regFile'; inp.style.display = 'none';
      var vecchio = document.getElementById('regFile'); if (vecchio && vecchio.parentNode) vecchio.parentNode.removeChild(vecchio);
      document.body.appendChild(inp);
      inp.onchange = function () {
        var l = Array.prototype.slice.call(inp.files || []); if (!l.length) return;
        App.toast(l.length === 1 ? 'Copio il file audio\u2026' : 'Copio ' + l.length + ' file audio\u2026');
        var fatti = 0, errori = [];
        (function avanti() {
          var x = l.shift();
          if (!x) {
            App.toast(errori.length ? errori[0] : (fatti === 1 ? 'Registrazione collegata' : fatti + ' registrazioni collegate'));
            if (fatti && fatto) fatto();
            return;
          }
          aggiungiPc(x, canto).then(function () { fatti++; }, function (e) { errori.push('Non riesco a collegare il file: ' + messaggio(e)); }).then(avanti);
        })();
      };
      inp.click();
      return;
    }
    var a = ponte();
    if (!sulTelefono() || !a.openAudio) { App.toast('Su questo apparecchio non si possono collegare file audio'); return; }
    attesa = { gettone: 'g' + (++nGettone) + Date.now().toString(36), canto: canto, fatto: fatto };
    a.openAudio(attesa.gettone);
  }
  // lo spartito di cui parla l'etichetta di un MP3: stesso id, oppure stesso libro e numero
  function trovaSpartito(c) {
    if (!c || !window.Spartiti || !window.Spartiti.loadIndex) return Promise.resolve(null);
    return Promise.resolve().then(function () { return window.Spartiti.loadIndex(); }).then(function (ind) {
      var l = Array.isArray(ind) ? ind : [], n = function (x) { return String(x || '').toLowerCase().replace(/\s+/g, ' ').trim(); };
      var v = (c.id && l.filter(function (x) { return x.id === c.id; })[0]) ||
        (c.libro && c.numero && l.filter(function (x) { return n(x.libro) === n(c.libro) && n(x.numero) === n(c.numero); })[0]) || null;
      return v ? { tipo: 's', id: v.id, libro: v.libro || '', numero: String(v.numero || ''), titolo: v.titolo || '' } : null;
    }).catch(function () { return null; });
  }
  function nomeCanto(c) { return ((c.numero ? c.numero + '. ' : '') + (c.titolo || '')).trim() || 'questo canto'; }
  /* Telefono: la parte Android ha copiato un file audio nella memoria dell'app e avvisa la pagina. Se lo si stava
   * scegliendo da "Collega un file audio" (stesso gettone) va a quel canto; se e' arrivato da un'altra app (aperto o
   * condiviso, per esempio da WhatsApp) e porta scritto di che canto e', va a quel canto; altrimenti resta tra le
   * registrazioni "da collegare", che si vedono nella finestra Registrazioni di ogni canto, e lo si dice. */
  function arrivato(file, nome, bytes, gettone) {
    var at = attesa && gettone && attesa.gettone === gettone ? attesa : null;
    if (at) attesa = null;
    return aggiungiTel(file, nome, bytes, at ? at.canto : null).then(function (r) {
      if (at) { App.toast('Registrazione collegata'); if (at.fatto) at.fatto(); return r; }
      return trovaSpartito(r.tempi && r.tempi.canto).then(function (c) {
        if (c) return cambia(r.voce.id, { canto: c }).then(function () { ricevuta(r.voce, c, true); return r; });
        ricevuta(r.voce, null, false);
        return r;
      });
    }).catch(function (e) { App.toast('Non riesco a prendere il file audio: ' + messaggio(e)); });
  }
  var ricevute = [], ricevuteP = null;      // quelle appena arrivate, finche' la finestra che le annuncia resta aperta
  function ricevuteInsieme() {
    var h = '<h3>Registrazioni ricevute</h3>' + ricevute.map(function (r) {
      return '<p><b>' + esc(r.v.nome) + '</b>' + (r.collegata ? '<br>collegata a \u201c' + esc(nomeCanto(r.canto)) + '\u201d' + (r.canto.libro ? ' (' + esc(r.canto.libro) + ')' : '') : '') + '</p>';
    }).join('') +
      (ricevute.some(function (r) { return !r.collegata; }) ? '<p>Quelle non ancora collegate restano tra quelle \u201cda collegare\u201d: le trovi nella finestra Registrazioni di ogni canto (dal menu del canto, i tre puntini).</p>' : '') +
      '<div class="btns"><button class="btn pri" data-a="ok">Va bene</button></div>';
    var p = ricevuteP = App.modal(h, { center: true, onclose: function () { ricevute = []; } });
    p.querySelector('[data-a=ok]').onclick = function () { App.closeModal(); };
  }
  function ricevuta(v, canto, collegata) {
    if (ricevute.length && !(ricevuteP && document.body.contains(ricevuteP))) ricevute = [];
    ricevute.push({ v: v, canto: canto, collegata: collegata });
    if (ricevute.length > 1) return ricevuteInsieme();
    var ap = App.aperto ? App.aperto() : null;
    var h = '<h3>Registrazione ricevuta</h3><p><b>' + esc(v.nome) + '</b></p>';
    if (collegata) h += '<p>\u00c8 una registrazione di \u201c' + esc(nomeCanto(canto)) + '\u201d' + (canto.libro ? ' (' + esc(canto.libro) + ')' : '') + ': l\u2019ho collegata a quel canto. La trovi nel suo menu, alla voce \u201cRegistrazioni\u201d' + (v.strofe ? ', e la puoi ascoltare a tempo con lo spartito.' : '.') + '</p>';
    else h += '<p>' + (ap ? '' : 'Per collegarla a un canto: apri il canto, poi dal menu (i tre puntini) scegli \u201cRegistrazioni\u201d. ') + 'Finch\u00e9 non la colleghi resta tra quelle \u201cda collegare\u201d, nella finestra Registrazioni di ogni canto.</p>';
    h += '<div class="btns">' + (collegata ? '<button class="btn" data-a="apri">Apri il canto</button>' : (ap ? '<button class="btn" data-a="qui">Collega a \u201c' + esc(nomeCanto(ap.canto)) + '\u201d</button>' : '')) + '<button class="btn pri" data-a="ok">' + (collegata || !ap ? 'Va bene' : 'Non ora') + '</button></div>';
    var p = ricevuteP = App.modal(h, { center: true, onclose: function () { ricevute = []; } });
    p.querySelector('[data-a=ok]').onclick = function () { App.closeModal(); };
    var b = p.querySelector('[data-a=apri]'); if (b) b.onclick = function () { ricevute = []; App.closeModal(true); App.go('spartito/' + canto.id); };
    b = p.querySelector('[data-a=qui]'); if (b) b.onclick = function () {
      ricevute = []; App.closeModal(true);
      cambia(v.id, { canto: ap.canto }).then(function () { App.toast('Registrazione collegata'); if (ap.cambiato) ap.cambiato(); }, function (er) { App.toast('Non riesco a collegarla: ' + messaggio(er)); });
    };
  }
  if (typeof window !== 'undefined') {
    window.onAudioFile = function (file, nome, bytes, gettone) {
      var x = [String(file), String(nome || file), +bytes || 0, String(gettone || '')];
      if (App) arrivato(x[0], x[1], x[2], x[3]); else primaDiInit.push(x);      // la pagina non e' ancora pronta: appena lo e'
    };
    // la scelta del file e' stata annullata, oppure il file non era un audio
    window.onAudioNo = function (gettone, perche) { if (attesa && attesa.gettone === String(gettone || '')) attesa = null; if (perche && App) App.toast(String(perche)); };
  }

  function possibile() { return PC || sulTelefono(); }
  function puoRegistrare() { return !!(window.Registra && window.Registra.possibile()); }
  // quanti file audio sono collegati a un canto (dall'elenco gia' letto: non conta le registrazioni di Registra Canti)
  function quante(chiavi) { return (indice || []).filter(function (e) { return delCanto(e, chiavi); }).length; }
  /* init(app): app = { modal, closeModal, toast, menu, confirmBox, promptBox, go, aperto() }; aperto() dice quale canto e'
   * sullo schermo: { canto: { tipo, id, libro, numero, titolo }, cambiato(), lettore() } oppure null (lettore, se c'e',
   * mette sulla pagina i comandi del lettore semplice). */
  var primaDiInit = [];
  function init(app) {
    App = app;
    if (possibile()) leggiIndice().catch(function () { });
    primaDiInit.splice(0).forEach(function (x) { arrivato(x[0], x[1], x[2], x[3]); });
  }

  var Reg = { allinea: allinea, nellOttava: nellOttava, leggiTag: leggiTag, scriviTag: scriviTag, pezziDaTempi: pezziDaTempi, pezzoDaRc: pezzoDaRc,
    init: init, possibile: possibile, fonti: fonti, quante: quante, finestra: finestra, scegliFile: scegliFile,
    semplice: { apri: lsApri, apriUrl: lsApriUrl, chiudi: lsChiudi, attivo: lsAttivo, alterna: lsAlterna, pausa: lsPausa, vista: lsVista, rotta: lsRotta },
    interno: { registrata: registrata },
    _prova: { accoppia: accoppia, trovaCoppie: trovaCoppie, etichette: etichette, tempiPuliti: tempiPuliti, arrivato: arrivato, condividi: condividi,
      indice: function () { return indice; }, rileggi: function () { return leggiIndice(true); }, lettore: LS } };
  if (typeof window !== 'undefined') window.Reg = Reg;
  if (typeof module !== 'undefined' && module.exports) module.exports = Reg;
})();
