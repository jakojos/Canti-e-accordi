/* Accordi per chitarra nei canti con parole e accordi.
   Dal nome di un accordo (Do, La-, Re7, Sol4, Fa#-7, Re/Fa#, C, Am7...) alle posizioni sulla tastiera della chitarra,
   al loro disegno e alle note da far suonare. Qui non c'e' ne' pagina ne' suono: si prova con node.

     Chitarra.nomi('Re(Mi)')         -> ['Re', 'Mi']        gli accordi scritti dentro una quadra
     Chitarra.leggi('Fa#-7/Mi')      -> { pc, basso, req, opt, chiave, incerto }
     Chitarra.posizioni('La-', 2)    -> { lista: [posizione...], semplice, senzaBasso }   (2 = semitoni di trasporto)
     Chitarra.segnoPiu(nomi)         -> 'mag' | 'aum' | null   che cosa vuol dire "+" in un canto (da passare a posizioni)
     Chitarra.svg(posizione, opz)    -> il disegno
     Chitarra.midi(posizione, capo)  -> le note che suonano, dalla corda piu' grave
     Chitarra.voci('Do-7/9', 0, 'organo')  -> [basso, note...]   lo stesso accordo su un altro strumento (MIDI)

   I segni sono letti come nei canzonieri italiani: "-" e "m" minore, "+" maggiore (Mi+; con le lettere inglesi, o dove
   il minore e' scritto "m", C+ e Do+ sono l'aumentato), 4 e sus4 quarta sospesa, 2 seconda sospesa, 7 settima, 7+ e maj7 settima maggiore, 5+ aumentato,
   dim e ° diminuito, 6, 9, 11, 13, add9. Re/Fa# vuole il Fa# al basso; Mi-/Si7 sono due accordi.

   Le posizioni non stanno in un elenco: per ogni accordo si cercano sulla tastiera tutte le diteggiature che si possono
   fare con quattro dita (o con il barre') e si mettono in ordine, prima le piu' comode. Le posizioni che stanno in tutti
   i prontuari (gli accordi aperti e i barre' in forma di Mi e di La) passano davanti alle altre. */
(function (global) {
  'use strict';
  var C = global.Chords;
  var CORDE = [40, 45, 50, 55, 59, 64];      // Mi La Re Sol Si Mi, dalla sesta corda alla prima
  var IT = { 'do': 0, re: 2, mi: 4, fa: 5, sol: 7, la: 9, si: 11 }, EN = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11, H: 11 };

  function italiana(radice) { return radice.length > 1; }
  function pcDi(radice, alt) {
    var b = italiana(radice) ? IT[radice.toLowerCase()] : EN[radice];
    if (b === undefined) return null;
    if (alt === '#' || alt === '\u266f') b++;
    if (alt === 'b' || alt === '\u266d') b--;
    return (b + 12) % 12;
  }
  function unici(l) { var r = []; l.forEach(function (x) { x = ((x % 12) + 12) % 12; if (r.indexOf(x) < 0) r.push(x); }); return r.sort(function (a, b) { return a - b; }); }

  // ---------------------------------------------------------------- dal nome alle note dell'accordo
  // Quello che sta scritto dopo la radice: quali note (in semitoni dalla radice) ci devono essere (req) e quali possono
  // esserci (opt). ripieghi = accordi piu' semplici da provare se sulla tastiera non se ne trova nessuno.
  function tipo(qual, ita, piu) {
    var r = String(qual || '').replace(/\u266f/g, '#').replace(/\u266d/g, 'b').replace(/[\u00b0\u00ba]/g, 'dim').replace(/\u00f8/g, 'm7b5')
      .replace(/[\u0394\u2206\u25b3]7?/g, 'maj7').replace(/[(),]/g, '/').replace(/[\s*'.]/g, '').replace(/\/{2,}/g, '/').replace(/\/$/, '');
    var terza = 4, quinta = 7, settima = null, sus = null, agg = [], opz = [], fac = [], senzaTerza = false, niente3 = false, potenza = false, m;
    function via(re) { var x = re.exec(r); if (!x) return null; r = r.slice(0, x.index) + r.slice(x.index + x[0].length); return x; }
    var pre = /^(maj|Maj|MAJ|M)(?=7|9|11|13|$)/.exec(r);
    if (pre) { r = r.slice(pre[0].length); if (r) { settima = 11; r = r.replace(/^7/, ''); } }
    else if ((pre = /^(min|m|-)/.exec(r))) { terza = 3; r = r.slice(pre[0].length); }
    else if (r.charAt(0) === '+' && r.charAt(1) !== '5') { r = r.slice(1); if ((piu || (ita ? 'mag' : 'aum')) === 'aum') quinta = 8; }      // Mi+ = maggiore, C+ = aumentato
    if (via(/no3/)) niente3 = true;
    via(/no5/);
    if (via(/dim/)) { terza = 3; quinta = 6; if (via(/7/)) settima = 9; else fac.push(9); }
    if (terza === 3 && via(/7\/?(b5|5-|5b)/)) { quinta = 6; settima = 10; }      // semidiminuito
    if (via(/aug|aum|\+5|5\+|#5|5#/)) quinta = 8;
    if (via(/b5|5-|5b/)) quinta = 6;
    if ((m = via(/sus(2|4)?/))) sus = m[1] === '2' ? 2 : 5;
    while ((m = via(/add(9|2|4|11|6)/))) agg.push(m[1] === '9' || m[1] === '2' ? 2 : m[1] === '6' ? 9 : 5);
    if (via(/6\/?9/)) { agg.push(9); agg.push(2); }
    if (via(/maj7|Maj7|M7|7M|7maj|7\+/)) settima = 11;
    else if (via(/(maj|Maj|M)(?=9|11|13)/)) settima = 11;
    else if (via(/7-/)) settima = 10;
    // "Do/9" e "Do(9)": la nota aggiunta senza la settima, che invece in Do9 c'e'
    var sola = settima === null && !/7/.test(r) && /^\/[#b+-]?(9|11|13)/.test(r);
    function sett() { if (settima === null && !sola) settima = 10; }
    if (via(/b13|13-|13b/)) { sett(); agg.push(8); }
    else if (via(/#13|13#|13\+/)) { sett(); agg.push(10); }
    else if (via(/13/)) { sett(); agg.push(9); if (!sola) opz.push(2); }
    if (via(/#11|11\+|11#/)) { sett(); agg.push(6); if (!sola) opz.push(2); }
    else if (via(/11/)) { sett(); agg.push(5); if (!sola) { opz.push(2); if (terza === 4) senzaTerza = true; } }
    if (via(/b9|9-|9b/)) { sett(); agg.push(1); }
    else if (via(/#9|9\+|9#/)) { sett(); agg.push(3); }
    else if (via(/9/)) { sett(); agg.push(2); }
    if (via(/7/)) { if (settima === null) settima = 10; }
    if (via(/6/)) agg.push(9);
    if (via(/4/)) sus = 5;
    if (via(/2/)) { if (sus === null) sus = 2; else agg.push(2); }
    via(/3/);
    if (r === '5') { potenza = true; r = ''; }
    r = r.replace(/[\/+\-]/g, '');
    var req = [0], o = opz.concat(fac), base;
    if (potenza) { req.push(7); base = [0, 7]; }
    else {
      if (sus !== null) {
        // Mi-2 = minore con la nona; Fa#-4 = la quarta, e la terza minore se ci sta
        if (terza === 3) { if (sus === 2) { req.push(3); req.push(2); } else { req.push(5); o.push(3); } }
        else req.push(sus);
        base = [0, terza === 3 && sus === 2 ? 3 : sus === 2 ? 2 : 5, 7];
      } else {
        if (niente3) base = [0, quinta];
        else { if (senzaTerza) o.push(terza); else req.push(terza); base = [0, terza, quinta]; }
      }
      if (settima !== null) req.push(settima);
      agg.forEach(function (a) { req.push(a); });
      // la quinta: ci vuole negli accordi di tre note e quando e' alterata, altrimenti si puo' lasciare
      if (quinta !== 7 || unici(req).length < 3) req.push(quinta); else o.push(quinta);
    }
    req = unici(req);
    o = unici(o).filter(function (x) { return req.indexOf(x) < 0; });
    // tutte le note che l'accordo ha su una tastiera: qui ci sta anche quello che sulla chitarra si lascia (la quinta, la
    // nona di una tredicesima); in = quelle che si possono lasciare anche qui, se sono troppe
    var piene = potenza ? [0, 7] : unici(req.concat(quinta === 7 ? [7] : [], opz, terza === 3 && sus === 5 ? [3] : []));
    var meno = piene.filter(function (x) { return req.indexOf(x) < 0 || (x === 7 && quinta === 7 && !potenza); });
    // accordi piu' semplici, se questo sulla chitarra non si trova: senza le note aggiunte, poi le tre note di base
    var ripieghi = [];
    if (agg.length > 1 && agg.indexOf(2) >= 0 && !potenza) {      // 7/9/13: prima senza la nona, come si suona di solito
      ripieghi.push({ req: req.filter(function (x) { return x !== 2; }), opt: unici(o.concat([2])) });
    }
    if (agg.length && !potenza) {
      var senza = unici(req.filter(function (x) { return agg.indexOf(x) < 0 || x === 0; }));
      if (senza.length >= 3) ripieghi.push({ req: senza, opt: unici(o.concat(agg)).filter(function (x) { return senza.indexOf(x) < 0; }) });
    }
    if (unici(base).join('.') !== req.join('.')) ripieghi.push({ req: unici(base), opt: o.filter(function (x) { return base.indexOf(x) < 0; }) });
    return { req: req, opt: o, ripieghi: ripieghi, piene: piene, meno: meno, incerto: !!r, chiave: req.join('.') + (o.length ? '+' + o.join('.') : '') };
  }

  // Gli accordi scritti dentro una quadra, cosi' come sono: "Re(Mi)" e "(Mi)" sono accordi alternativi, "Mi-/Si7" sono
  // due accordi (dopo la barra c'e' un accordo intero, non una nota di basso).
  // Tra parentesi puo' starci anche una nota dell'accordo, che resta attaccata: Do-7(9), Do7(b13), Do(add9).
  var IN_PARENTESI = /([^\s(])\(\s*((?:add|sus|maj|no)?[#b\u266f\u266d+-]?\d+[#b\u266f\u266d+-]?(?:\s*[,\/]\s*[#b\u266f\u266d+-]?\d+[#b\u266f\u266d+-]?)*)\s*\)/g;
  function nomi(testo) {
    var out = [];
    String(testo || '').replace(IN_PARENTESI, function (x, prima, dentro) { return prima + '\u0001' + dentro.replace(/\s+/g, '') + '\u0002'; }).replace(/[()]/g, ' ')
      .replace(/\u0001/g, '(').replace(/\u0002/g, ')').split(/\s+/).forEach(function (p) {
      if (!p) return;
      var c = C.parseChord(p);
      if (!c) return;
      if (c.bass && c.bassQual) {
        out.push(c.root + c.acc + c.qual);
        out.push(c.bass + c.bassAcc + c.bassQual);
      } else out.push(p);
    });
    return out;
  }
  // Che cosa vuol dire "+" in un canto: dove il minore e' scritto "-" (La-), "+" e' il maggiore (Mi+); dove e' scritto
  // "m" (Lam) e' l'aumentato. nomi = gli accordi del canto cosi' come sono scritti. Niente minori: decide la radice.
  function segnoPiu(nomi) {
    var meno = 0, emme = 0;
    (nomi || []).forEach(function (n) {
      var c = C.parseChord(String(n || '').trim()); if (!c) return;
      if (/^-/.test(c.qual)) meno++; else if (/^(min|m(?!aj))/.test(c.qual)) emme++;
    });
    return meno ? 'mag' : emme ? 'aum' : null;
  }
  function leggi(nome, piu) {
    var c = C.parseChord(String(nome || '').trim());
    if (!c) return null;
    var pc = pcDi(c.root, c.acc); if (pc === null) return null;
    var t = tipo(c.qual, italiana(c.root), piu);
    var basso = c.bass && !c.bassQual ? pcDi(c.bass, c.bassAcc) : null;
    if (basso === pc) basso = null;
    return { pc: pc, basso: basso, req: t.req, opt: t.opt, ripieghi: t.ripieghi, piene: t.piene, meno: t.meno, incerto: t.incerto, chiave: t.chiave };
  }

  // ---------------------------------------------------------------- le posizioni che stanno in tutti i prontuari
  // tasti dalla sesta corda alla prima (x = corda che non suona), poi le dita, poi quanto passano davanti alle altre
  var APERTE = {};
  ['x32010 x32010', 'xx0232 xx0132', '022100 023100', '320003 210003', 'x02220 x01230', 'xx3211 xx3211 4',
    'x02210 x02310', 'xx0231 xx0231', '022000 023000',
    'x02020 x02030', 'x21202 x21304', 'x32310 x32410', 'xx0212 xx0213', '020100 020100', '320001 320001',
    'x02010 x02010', 'xx0211 xx0211', '022030 023040 5', '020000 020000',
    'x32000 x32000', 'xx0222 xx0111', '021100 031200', 'xx3210 xx3210', '320002 320001', 'x02120 x02130',
    'x02230 x01230', 'xx0233 xx0134', '022200 023400', 'x02200 x01200', 'xx0230 xx0130',
    'x32210 x42310', 'xx0202 xx0102', '022120 023140', '320000 210000', 'x02222 x01111',
    'x02212 x02314', 'xx0201 xx0201', '022020 023040', 'x32030 x21030', 'x32330 x21340'
  ].forEach(function (riga) {
    var p = riga.split(' ');
    APERTE[p[0]] = { d: p[1].split('').map(function (x) { return x === 'x' ? 0 : +x; }), premio: p[2] ? +p[2] : 6 };
  });
  // i barre': la forma (tasti contati dal barre', -1 = corda che non suona) e le dita
  var BARRE = [
    [[0, 2, 2, 1, 0, 0], [1, 3, 4, 2, 1, 1]], [[0, 2, 2, 0, 0, 0], [1, 3, 4, 1, 1, 1]], [[0, 2, 0, 1, 0, 0], [1, 3, 1, 2, 1, 1]],
    [[0, 2, 0, 0, 0, 0], [1, 3, 1, 1, 1, 1]], [[0, 2, 1, 1, 0, 0], [1, 4, 2, 3, 1, 1]], [[0, 2, 2, 2, 0, 0], [1, 2, 3, 4, 1, 1]],
    [[0, 2, 0, 2, 0, 0], [1, 3, 1, 4, 1, 1]],
    [[-1, 0, 2, 2, 2, 0], [0, 1, 2, 3, 4, 1]], [[-1, 0, 2, 2, 1, 0], [0, 1, 3, 4, 2, 1]], [[-1, 0, 2, 0, 2, 0], [0, 1, 3, 1, 4, 1]],
    [[-1, 0, 2, 0, 1, 0], [0, 1, 3, 1, 2, 1]], [[-1, 0, 2, 1, 2, 0], [0, 1, 3, 2, 4, 1]], [[-1, 0, 2, 2, 3, 0], [0, 1, 2, 3, 4, 1]],
    [[-1, 0, 2, 2, 0, 0], [0, 1, 3, 4, 1, 1]]
  ];
  function testoTasti(t) { return t.map(function (f) { return f < 0 ? 'x' : f > 9 ? '(' + f + ')' : String(f); }).join(''); }

  // ---------------------------------------------------------------- la ricerca sulla tastiera
  // Una diteggiatura t (6 tasti: -1 non suona, 0 a vuoto) si puo' fare? Se si', com'e' fatta e quanto e' comoda.
  function valuta(t, req, bassoPc, bassoFuori) {
    var i, suonano = [], premuti = [], min = 99, max = 0, vuote = 0;
    for (i = 0; i < 6; i++) {
      if (t[i] < 0) continue;
      suonano.push(i);
      if (t[i] > 0) { premuti.push(i); if (t[i] < min) min = t[i]; if (t[i] > max) max = t[i]; } else vuote++;
    }
    if (suonano.length < 3) return null;
    var prima = suonano[0], ultima = suonano[suonano.length - 1];
    if ((CORDE[prima] + t[prima]) % 12 !== bassoPc) return null;
    var ci = {}, dentro = 0;
    for (i = prima; i <= ultima; i++) {
      if (t[i] < 0) { dentro++; continue; }
      var pc = (CORDE[i] + t[i]) % 12;
      if (i !== prima && bassoFuori && pc === bassoPc) return null;      // un basso estraneo all'accordo sta solo sotto
      ci[pc] = 1;
    }
    if (dentro > 1) return null;
    for (i = 0; i < req.length; i++) if (!ci[req[i]]) return null;
    // le dita: una per tasto premuto; con piu' di quattro ci vuole il barre' sul tasto piu' basso
    var nP = premuti.length, barre = null, dita = [0, 0, 0, 0, 0, 0], nDita;
    if (nP) {
      if (max - min > 3) return null;
      var sulMin = premuti.filter(function (s) { return t[s] === min; }), da = sulMin[0], libero = true;
      for (i = da; i < 6; i++) if (t[i] < min) libero = false;      // sotto il barre' non ci sono corde a vuoto o mute
      if (nP > 4 && !(libero && sulMin.length >= 2)) return null;
      if (libero && sulMin.length >= 2 && nP >= 4) barre = { tasto: min, da: da, a: 5 };
      var altri = premuti.filter(function (s) { return !(barre && t[s] === min); });
      altri.sort(function (a, b) { return t[a] - t[b] || a - b; });
      nDita = altri.length + (barre ? 1 : 0);
      if (nDita > 4) return null;
      if (barre) sulMin.forEach(function (s) { dita[s] = 1; });
      altri.forEach(function (s, k) { dita[s] = k + 1 + (barre ? 1 : 0); });
    } else { nDita = 0; min = 0; }
    // quanto e' comoda (meno e' meglio)
    var apertura = nP ? max - min : 0;
    var p = vuote ? Math.max(0, max - 3) * 2 : Math.max(0, min - 1);      // corde a vuoto insieme a tasti alti: di rado
    p += (6 - suonano.length) * 1.2;
    if (ultima < 5) p += 2 * (5 - ultima);
    p += dentro * 6;
    p += nDita * 0.35 + (barre ? 1.6 : 0);
    p += apertura === 2 ? 0.3 : apertura === 3 ? 1.5 : 0;
    // una corda a vuoto in mezzo a tasti alti e' scomoda
    for (i = prima + 1; i < ultima; i++) if (t[i] === 0 && max >= 3 && t[i - 1] > 0 && t[i + 1] > 0) p += 1.5;
    if (suonano.length === 3) p += 3;
    var std = false, chiave = testoTasti(t), grezzo = p;
    if (APERTE[chiave]) { p -= APERTE[chiave].premio; dita = APERTE[chiave].d.slice(); std = true; barre = barreDaDita(t, dita); }
    else if (barre) {
      for (i = 0; i < BARRE.length && !std; i++) {
        var f = BARRE[i][0], ok = true;
        for (var s = 0; s < 6 && ok; s++) ok = f[s] < 0 ? t[s] < 0 : t[s] === f[s] + min;
        if (ok) { p -= 5; dita = BARRE[i][1].slice(); std = true; }
      }
    }
    return { t: t.slice(), d: dita, barre: barre, punti: Math.round(p * 100) / 100, grezzo: grezzo, std: std, min: min, max: max, corde: suonano.length };
  }
  // il barre' di una posizione di cui si conoscono le dita: il dito 1 su piu' corde dello stesso tasto
  function barreDaDita(t, d) {
    var su = []; for (var i = 0; i < 6; i++) if (d[i] === 1 && t[i] > 0) su.push(i);
    if (su.length < 2) return null;
    for (var k = su[0]; k < 6; k++) if (t[k] < t[su[0]]) return null;
    return { tasto: t[su[0]], da: su[0], a: 5 };
  }
  function cerca(pc, req, opt, basso) {
    var bassoPc = basso === null || basso === undefined ? pc : basso;
    var reqA = req.map(function (x) { return (x + pc) % 12; }), cons = {}, out = [];
    reqA.concat(opt.map(function (x) { return (x + pc) % 12; })).forEach(function (x) { cons[x] = 1; });
    var bassoFuori = !cons[bassoPc];
    function vale(n) { return cons[n % 12] || n % 12 === bassoPc; }
    for (var p = 0; p <= 10; p++) {
      var scelte = CORDE.map(function (aperta) {
        var l = [-1];
        if (p <= 4 && vale(aperta)) l.push(0);
        if (p >= 1) for (var f = p; f <= p + 3; f++) if (vale(aperta + f)) l.push(f);
        return l;
      });
      var t = [0, 0, 0, 0, 0, 0];
      (function gira(s, conP) {
        if (s === 6) {
          if (p >= 1 && !conP) return;      // ogni diteggiatura si conta nella finestra che comincia dal suo tasto piu' basso
          var v = valuta(t, reqA, bassoPc, bassoFuori);
          if (v) out.push(v);
          return;
        }
        for (var k = 0; k < scelte[s].length; k++) { t[s] = scelte[s][k]; gira(s + 1, conP || t[s] === p); }
      })(0, p === 0);
    }
    out.sort(function (a, b) { return a.punti - b.punti || testoTasti(a.t).localeCompare(testoTasti(b.t)); });
    return out;
  }
  // una posizione e' la stessa di un'altra con qualche corda in meno (o in piu')?
  function dentro(a, b) {
    for (var i = 0; i < 6; i++) if (a.t[i] >= 0 && a.t[i] !== b.t[i]) return false;
    return true;
  }
  function scegli(tutte, quante) {
    var out = [], zone = {};
    for (var i = 0; i < tutte.length && out.length < quante; i++) {
      var c = tutte[i], doppia = false;
      for (var k = 0; k < out.length && !doppia; k++) {
        var o = out[k];
        if ((dentro(c, o) || dentro(o, c)) && !c.std) doppia = true;      // la stessa con una corda in meno: resta solo se e' una posizione nota
      }
      if (doppia) continue;
      var z = c.max <= 4 ? 0 : c.min;
      if ((zone[z] || 0) >= 2) continue;
      // le posizioni scomode restano solo se non c'e' di meglio
      if (out.length >= 1 && !c.std && c.grezzo > 5.5) continue;
      zone[z] = (zone[z] || 0) + 1;
      out.push(c);
    }
    return out;
  }
  function finisci(c) {
    // il disegno parte dal capotasto finche' i tasti stanno nei primi quattro; piu' su parte dal tasto piu' basso, con
    // il suo numero accanto. Con una corda a vuoto e il quinto tasto resta dal capotasto, con cinque tasti.
    var base = 1, righe = 4, vuote = c.t.some(function (f) { return f === 0; });
    if (c.max > 4) {
      if (c.max === 5 && vuote) righe = 5;
      else { base = c.min; righe = Math.max(4, c.max - c.min + 1); }
    }
    return { t: c.t, d: c.d, barre: c.barre, base: base, righe: righe, std: c.std, testo: testoTasti(c.t) };
  }

  // Do5, Mi5: la radice e la quinta sulle corde basse, le altre non suonano
  function quinte(pc) {
    var out = [];
    [0, 1].forEach(function (s) {
      var f = ((pc - CORDE[s]) % 12 + 12) % 12, t = [-1, -1, -1, -1, -1, -1];
      t[s] = f; t[s + 1] = f + 2; t[s + 2] = f + 2;
      out.push({ t: t, d: t.map(function (x, i) { return x <= 0 ? 0 : i === s ? 1 : i === s + 1 ? 3 : 4; }), barre: null, std: true, min: f || 2, max: f + 2, punti: f, corde: 3 });
    });
    return out.sort(function (a, b) { return a.punti - b.punti; });
  }
  var memo = {};
  // Le posizioni di un accordo scritto in un canto, portato piu' su di tanti semitoni. semplice = sulla chitarra questo
  // accordo non si trova e la posizione e' quella dell'accordo senza le note aggiunte; senzaBasso = il basso scritto
  // dopo la barra non si riesce a mettere sotto.
  function posizioni(nome, semitoni, quante, piu) {
    var a = leggi(nome, piu); if (!a) return null;
    var pc = ((a.pc + (semitoni || 0)) % 12 + 12) % 12, basso = a.basso === null ? null : ((a.basso + (semitoni || 0)) % 12 + 12) % 12;
    var k = pc + ':' + a.chiave + '/' + (basso === null ? '' : basso) + ':' + (quante || 5);
    if (memo[k]) return memo[k];
    var prove = [{ req: a.req, opt: a.opt }].concat(a.ripieghi), r = null;
    for (var b = 0; b < 2 && !r; b++) {
      var bs = b === 0 ? basso : null;
      if (b === 1 && basso === null) break;
      for (var i = 0; i < prove.length && !r; i++) {
        var l = prove[i].req.join('.') === '0.7' && bs === null ? quinte(pc) : scegli(cerca(pc, prove[i].req, prove[i].opt, bs), quante || 5);
        if (l.length) r = { lista: l.map(finisci), semplice: i > 0, senzaBasso: b === 1 };
      }
    }
    if (!r) r = { lista: [], semplice: false, senzaBasso: false };
    r.chiave = pc + ':' + a.chiave + (basso === null ? '' : '/' + basso);
    r.incerto = a.incerto;
    memo[k] = r;
    return r;
  }
  function midi(pos, capo) {
    var out = [];
    for (var i = 0; i < 6; i++) if (pos.t[i] >= 0) out.push(CORDE[i] + pos.t[i] + (capo || 0));
    return out;
  }

  // ---------------------------------------------------------------- lo stesso accordo su un altro strumento
  // Come lo suona chi accompagna alla tastiera: il basso (la fondamentale, o la nota scritta dopo la barra) da solo in
  // fondo e le altre note vicine tra loro in mezzo alla tastiera, nel rivolto che cade piu' al centro e senza semitoni
  // che stridono. Con quattro o piu' note la fondamentale sta solo al basso, e se sono troppe si lascia la quinta (o la
  // nona di una tredicesima): quello che e' scritto nel nome c'e' sempre. Flauto, clarinetto e tromba suonano piu' in alto.
  // b = da dove comincia il basso, c = il centro delle altre note
  var REGISTRO = { flauto: { b: 60, c: 77 }, clarinetto: { b: 50, c: 68 }, tromba: { b: 52, c: 69 }, tastiera: { b: 40, c: 64 } };
  function voci(nome, semitoni, strumento, piu) {
    var a = leggi(nome, piu); if (!a) return null;
    var g = REGISTRO[strumento] || REGISTRO.tastiera, st = semitoni || 0;
    function pcs(x) { return (((x + st) % 12) + 12) % 12; }
    var pb = pcs(a.basso === null ? a.pc : a.basso), basso = g.b + ((pb - g.b) % 12 + 12) % 12;
    var su = a.piene.slice(), rb = ((pb - pcs(a.pc)) % 12 + 12) % 12;      // rb = il basso contato dalla fondamentale
    if (su.length >= 4) su = su.filter(function (x) { return x !== rb; });
    // con l'undicesima aumentata o la tredicesima diminuita la quinta giusta, a un semitono, sporca e basta
    if ((su.indexOf(6) >= 0 || su.indexOf(8) >= 0) && a.meno.indexOf(7) >= 0) su = su.filter(function (x) { return x !== 7; });
    [7, 2].concat(a.meno).forEach(function (x) { if (su.length > 4 && a.meno.indexOf(x) >= 0) su = su.filter(function (y) { return y !== x; }); });
    var cl = unici(su.map(function (x) { return x + pcs(a.pc); })), meglio = null, costo = 1e9;
    cl.forEach(function (p0, k) {
      for (var n0 = basso + 3; n0 <= basso + 30; n0++) {
        if (n0 % 12 !== p0) continue;
        var l = [n0], i, c = 0;
        for (i = 1; i < cl.length; i++) l.push(l[i - 1] + ((cl[(k + i) % cl.length] - l[i - 1]) % 12 + 12) % 12);
        c += Math.abs(l.reduce(function (x, y) { return x + y; }, 0) / l.length - g.c);
        for (i = 1; i < l.length; i++) if (l[i] - l[i - 1] === 1) c += i === l.length - 1 ? 8 : 5;
        if (l[1] - l[0] < 3 && l[0] < g.c - 7) c += 2;
        if (l[0] - basso < 5) c += 2;
        if (l[l.length - 1] > g.c + 13) c += 4;
        if (c < costo - 1e-9) { costo = c; meglio = l; }
      }
    });
    return [basso].concat(meglio || []);
  }

  // ---------------------------------------------------------------- il disegno
  // La tastiera vista di fronte: la sesta corda a sinistra, il capotasto in alto. opz.mancino la rovescia.
  function svg(pos, opz) {
    opz = opz || {};
    // tutti i disegni sono alti uguale: con cinque tasti i tasti sono piu' stretti
    var X0 = 13, DX = 8.2, Y0 = 13, righe = pos.righe || 4, DY = 48 / righe, W = 62, H = Y0 + 48 + 5;
    function n(v) { return Math.round(v * 100) / 100; }
    function x(i) { return n(X0 + (opz.mancino ? 5 - i : i) * DX); }
    var h = '<svg class="chd" viewBox="0 0 ' + W + ' ' + H + '" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">';
    var i, yb = Y0 + righe * DY;
    for (i = 0; i < 6; i++) h += '<line class="chl" x1="' + x(i) + '" y1="' + Y0 + '" x2="' + x(i) + '" y2="' + yb + '"/>';
    for (i = 0; i <= righe; i++) h += '<line class="chl' + (i === 0 && pos.base === 1 ? ' chc' : '') + '" x1="' + (X0 - 0.5) + '" y1="' + n(Y0 + i * DY) + '" x2="' + n(X0 + 5 * DX + 0.5) + '" y2="' + n(Y0 + i * DY) + '"/>';
    if (pos.base > 1) h += '<text class="chp" x="' + (X0 - 4.5) + '" y="' + n(Y0 + DY / 2 + 2.8) + '" text-anchor="end">' + pos.base + '</text>';
    function y(tasto) { return n(Y0 + (tasto - pos.base + 0.5) * DY); }
    var b = pos.barre;
    if (b) {
      var xa = Math.min(x(b.da), x(b.a)), xb = Math.max(x(b.da), x(b.a));
      h += '<rect class="chb" x="' + n(xa - 3.6) + '" y="' + n(y(b.tasto) - 3.6) + '" width="' + n(xb - xa + 7.2) + '" height="7.2" rx="3.6"/>';
      if (opz.dita !== false) h += '<text class="chn" x="' + x(b.da) + '" y="' + n(y(b.tasto) + 2.3) + '" text-anchor="middle">1</text>';
    }
    for (i = 0; i < 6; i++) {
      var f = pos.t[i];
      if (f < 0) { h += '<text class="chx" x="' + x(i) + '" y="' + n(Y0 - 3.4) + '" text-anchor="middle">\u00d7</text>'; continue; }
      if (f === 0) { h += '<circle class="cho" cx="' + x(i) + '" cy="' + n(Y0 - 5.6) + '" r="2.3"/>'; continue; }
      if (b && f === b.tasto && i >= b.da) continue;
      h += '<circle class="chb" cx="' + x(i) + '" cy="' + y(f) + '" r="3.7"/>';
      if (opz.dita !== false && pos.d[i]) h += '<text class="chn" x="' + x(i) + '" y="' + n(y(f) + 2.3) + '" text-anchor="middle">' + pos.d[i] + '</text>';
    }
    return h + '</svg>';
  }

  global.Chitarra = { nomi: nomi, leggi: leggi, tipo: tipo, segnoPiu: segnoPiu, posizioni: posizioni, midi: midi, voci: voci, svg: svg, corde: CORDE, _cerca: cerca, _testo: testoTasti };
})(window);
