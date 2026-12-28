/* Righi musicali dentro un canto di testo: la riga {rigo: ...}
   La musica di un rigo sta tutta su UNA riga del testo del canto, scritta in modo che si possa leggere e anche
   correggere a mano:

     {rigo: 2# 3/4 [Re]re4 fa# la | [La7]sol2 mi4 | <3 re8 mi fa#> sol4 la~ | la2.:corona |]}

   - in testa, se servono: la chiave (violino, basso, violino8), i diesis o i bemolli in chiave (2#, 3b) e il tempo (3/4);
   - le note con il loro nome (do re mi fa sol la si, oppure c d e f g a b), poi # b = se il SEGNO e' scritto sul rigo,
     poi ' per ogni ottava sopra e , per ogni ottava sotto (do = il do centrale), poi la durata: 1 2 4 8 16 32 e i punti.
     La durata non scritta e' quella della figura prima;
   - p = pausa, P = pausa per tutta la misura; do+mi+sol4 = note insieme;
   - ~ = legatura di valore con la nota dopo, ( ... ) = legatura di portamento, <3 ... > = terzina, <5:4 ... > = gruppo;
   - [Sol] = accordo sulla figura, "CORO" = scritta sopra ("_Fine" sotto), :corona :tr :stacc ... = simboli;
   - | || |] |: :| = stanghette.

   Qui: testo <-> modello <-> MEI (quello che disegna Verovio e che correggono gli strumenti di "Modifica").
   Le travi delle note corte si mettono da sole, tempo per tempo. Le alterazioni seguono le regole della carta:
   un segno vale fino alla fine della misura, senza segno vale l'armatura. */
(function (global) {
  'use strict';
  var C = global.Chords;
  var IT = ['do', 're', 'mi', 'fa', 'sol', 'la', 'si'], EN = ['c', 'd', 'e', 'f', 'g', 'a', 'b'];
  var DURATE = [1, 2, 4, 8, 16, 32, 64];
  var ORD_D = [3, 0, 4, 1, 5, 2, 6], ORD_B = [6, 2, 5, 1, 4, 0, 3];      // fa do sol re la mi si / si mi la re sol do fa
  var ACC_TXT = { '2': '##', '1': '#', '0': '=', '-1': 'b', '-2': 'bb' };
  var ACC_MEI = { '2': 'x', '1': 's', '0': 'n', '-1': 'f', '-2': 'ff' }, GES_MEI = { '2': 'ss', '1': 's', '-1': 'f', '-2': 'ff' };
  var DA_MEI = { s: 1, f: -1, n: 0, x: 2, ss: 2, ff: -2 };
  var BASE = { 2: 3, 3: 2, 4: 3, 5: 4, 6: 4, 7: 4, 9: 8, 11: 8, 13: 8 };
  // i simboli: nome nel testo (italiano, inglese), elemento o articolazione nel MEI
  var SEGNI = [
    { k: 'fermata', it: 'corona', en: 'fermata', altri: ['coronato'] },
    { k: 'trill', it: 'tr', en: 'tr', altri: ['trillo', 'trill'] },
    { k: 'mordent', it: 'mordente', en: 'mordent', altri: [] },
    { k: 'turn', it: 'gruppetto', en: 'turn', altri: [] },
    { k: 'stacc', art: 1, it: 'stacc', en: 'stacc', altri: ['staccato'] },
    { k: 'acc', art: 1, it: 'acc', en: 'acc', altri: ['accento', 'accent'] },
    { k: 'marc', art: 1, it: 'marc', en: 'marc', altri: ['marcato'] },
    { k: 'ten', art: 1, it: 'ten', en: 'ten', altri: ['tenuto'] }
  ];
  function postoSegno(k) { for (var i = 0; i < SEGNI.length; i++) if (SEGNI[i].k === k) return i; return SEGNI.length; }
  var SEGNO_DI = {};
  SEGNI.forEach(function (s) { [s.it, s.en].concat(s.altri).forEach(function (n) { SEGNO_DI[n] = s; }); });
  var CHIAVI = { violino: 'G', treble: 'G', sol: 'G', basso: 'F', bass: 'F', violino8: 'G8', treble8: 'G8', chitarra: 'G8' };
  var CHIAVE_TXT = { it: { F: 'basso', G8: 'violino8' }, en: { F: 'bass', G8: 'treble8' } };
  var STANGHE = { '|': '', '||': 'dbl', '|]': 'end', ':|': 'rptend', ':|]': 'rptend', ':||': 'rptend', ':|:': 'rptboth', ':||:': 'rptboth', '|:': 'apre', '||:': 'apre', '[|:': 'apre' };
  var DX_TXT = { '': '|', dbl: '||', end: '|]', rptend: ':|', rptboth: ':|:' };

  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function baseDi(n) { if (BASE[n]) return BASE[n]; var b = 1; while (b * 2 < n) b *= 2; return b; }
  function armMappa(arm) {
    var m = {}, i;
    for (i = 0; i < Math.min(7, Math.abs(arm)); i++) m[(arm > 0 ? ORD_D : ORD_B)[i]] = arm > 0 ? 1 : -1;
    return m;
  }
  // quanti diesis (+) o bemolli (-) ha in chiave una tonalita' scritta come un accordo: Re, D, Sim, F#m, Sib
  var QUINTE = { 0: 0, 7: 1, 2: 2, 9: 3, 4: 4, 11: 5, 6: 6, 1: -5, 8: -4, 3: -3, 10: -2, 5: -1 };
  function armDiTono(t) {
    var k = C && C.keyIndex ? C.keyIndex(String(t || '').trim()) : null;
    if (!k || k.idx === null || k.idx === undefined) return null;
    var mag = k.minor ? (k.idx + 3) % 12 : k.idx, q = QUINTE[mag];
    // le tonalita' che si possono scrivere in due modi seguono il nome: Solb = 6 bemolli e Fa# = 6 diesis,
    // Do# = 7 diesis e Reb = 5 bemolli, Dob = 7 bemolli e Si = 5 diesis (lo stesso per le loro relative minori)
    var segno = (/^(?:sol|do|re|mi|fa|la|si|[a-g])([#\u266fb\u266d])?/i.exec(String(t).trim()) || [])[1] || '';
    var bem = segno === 'b' || segno === '\u266d', die = segno === '#' || segno === '\u266f';
    if (q === 6 && bem) q = -6;
    else if (q === -5 && die) q = 7;
    else if (q === 5 && bem) q = -7;
    return q;
  }
  function accordoIn(t, notazione) {
    t = String(t || '').replace(/\u266f/g, '#').replace(/\u266d/g, 'b').trim();
    if (!t || !C || !C.transformChord) return t;
    return C.transformChord(t, { notation: notazione === 'en' ? 'en' : 'it', shift: 0 });
  }
  function nuovaFigura(t) { return { t: t, note: [], dur: 4, punti: 0, acc: '', scritte: [], segni: [], apre: [], chiude: 0 }; }
  function figureDi(m) {
    var r = [];
    m.el.forEach(function (e) { if (e.g) e.el.forEach(function (f) { r.push(f); }); else r.push(e); });
    return r;
  }
  function tutteLeFigure(mod) {
    var r = [];
    mod.misure.forEach(function (m, i) { figureDi(m).forEach(function (f) { r.push({ f: f, m: i }); }); });
    return r;
  }
  // i quarti di una figura cosi' com'e' scritta (senza contare il gruppo irregolare in cui sta)
  function quarti(f) { return 4 / f.dur * (2 - Math.pow(0.5, f.punti || 0)); }
  function quartiMisura(mod) { return mod.tempo[0] * 4 / mod.tempo[1]; }

  // ---------------------------------------------------------------- dal testo al modello
  function leggi(testo) {
    var s = String(testo || ''), i = 0, n = s.length;
    var mod = { chiave: 'G', arm: 0, tempo: [4, 4], misure: [], avvisi: [] };
    var mis = null, gruppo = null, durata = 4, punti = 0, sxProssima = '', cominciato = false;
    function avviso(t) { if (mod.avvisi.indexOf(t) < 0) mod.avvisi.push(t); }
    function misura() {
      if (!mis) { mis = { el: [], sx: sxProssima, dx: '' }; sxProssima = ''; mod.misure.push(mis); }
      return mis;
    }
    function metti(f) { cominciato = true; if (gruppo) gruppo.el.push(f); else misura().el.push(f); }
    function resto() { return s.slice(i); }
    while (i < n) {
      var ch = s.charAt(i), m;
      if (/\s/.test(ch)) { i++; continue; }
      var r = resto();
      // ---- stanghette
      if ((m = /^(\[\|:|:\|\|:|:\|:|:\|\]|:\|\||:\||\|\|:|\|:|\|\]|\|\||\|)/.exec(r))) {
        i += m[1].length;
        var tipo = STANGHE[m[1]];
        if (gruppo) { avviso('Un gruppo irregolare non pu\u00f2 passare da una misura all\u2019altra: chiuso alla stanghetta'); chiudiGruppo(); }
        if (tipo === 'apre') { mis = null; sxProssima = 'rptstart'; continue; }
        if (mis) { mis.dx = tipo; mis = null; if (tipo === 'rptboth') sxProssima = ''; }
        else if (tipo && mod.misure.length) mod.misure[mod.misure.length - 1].dx = tipo;
        continue;
      }
      // ---- in testa: chiave, armatura, tempo
      if (!cominciato) {
        if ((m = /^(violino8|treble8|violino|treble|chitarra|basso|bass)(?![A-Za-z0-9#'+,~])/i.exec(r))) { mod.chiave = CHIAVI[m[1].toLowerCase()]; i += m[1].length; continue; }
        if ((m = /^([0-7])([#b\u266f\u266d])(?=\s|$)/.exec(r))) { mod.arm = (m[2] === '#' || m[2] === '\u266f' ? 1 : -1) * parseInt(m[1], 10); i += m[0].length; continue; }
        if ((m = /^0(?=\s|$)/.exec(r))) { mod.arm = 0; i += 1; continue; }
        if ((m = /^(?:tono|tonalit[a\u00e0])\s*[=:]\s*([^\s|]+)/i.exec(r))) {
          var q = armDiTono(m[1]);
          if (q === null) avviso('Tonalit\u00e0 non riconosciuta: ' + m[1]); else mod.arm = q;
          i += m[0].length; continue;
        }
      }
      if ((m = /^(\d{1,2})\/(\d{1,2})(?=\s|$|\|)/.exec(r))) {
        var a = parseInt(m[1], 10), b = parseInt(m[2], 10);
        if (cominciato) avviso('Il tempo si scrive una volta sola, in testa al rigo');
        else if (a > 0 && [1, 2, 4, 8, 16, 32].indexOf(b) >= 0) mod.tempo = [a, b];
        else avviso('Tempo non riconosciuto: ' + m[0]);
        i += m[0].length; continue;
      }
      // ---- gruppi irregolari: <3 ... >  <5:4 ... >
      if ((m = /^<\s*(\d{1,2})(?::(\d{1,2}))?/.exec(r))) {
        if (gruppo) { avviso('Un gruppo irregolare dentro un altro non si pu\u00f2 scrivere: il primo \u00e8 stato chiuso'); chiudiGruppo(); }
        var gn = parseInt(m[1], 10) || 3;
        gruppo = { g: true, num: gn, base: m[2] ? (parseInt(m[2], 10) || baseDi(gn)) : baseDi(gn), el: [] };
        misura().el.push(gruppo); cominciato = true;
        i += m[0].length; continue;
      }
      if (ch === '>') { if (gruppo) chiudiGruppo(); else avviso('Un segno > senza il suo gruppo'); i++; continue; }
      // ---- una figura
      var f = figura();
      if (f) { metti(f); continue; }
      // qualcosa che non si capisce: si salta fino allo spazio
      m = /^\S+/.exec(resto());
      avviso('Non capisco: ' + m[0]);
      i += m[0].length;
    }
    if (gruppo) chiudiGruppo();
    mod.misure = mod.misure.filter(function (x) { return x.el.length; });
    alterazioni(mod);
    // legature che non portano a niente: si dice, perche' sul rigo non si vedrebbero
    var tt = tutteLeFigure(mod), aperteN = 0;
    tt.forEach(function (q, k) {
      var f = q.f, dopo = tt[k + 1] ? tt[k + 1].f : null;
      if (f.t === 'n') f.note.forEach(function (x) {
        if (x.lega && !(dopo && dopo.t === 'n' && dopo.note.some(function (y) { return y.p === x.p && y.o === x.o; }))) avviso('Una legatura di valore (~) unisce una nota alla stessa nota che viene subito dopo: qui dopo non c\u2019\u00e8');
      });
      for (var c = 0; c < (f.chiude || 0); c++) { if (aperteN > 0) aperteN--; else avviso('Una parentesi ) senza la sua ( : la legatura di portamento si apre con ( davanti alla prima nota'); }
      aperteN += (f.apre || []).length;
    });
    if (aperteN > 0) avviso('Una legatura di portamento aperta con ( e non chiusa con )');
    return mod;

    function chiudiGruppo() {
      var g = gruppo; gruppo = null;
      if (!g.el.length) { var mm = mod.misure[mod.misure.length - 1], k = mm ? mm.el.indexOf(g) : -1; if (k >= 0) mm.el.splice(k, 1); }
    }
    function figura() {
      var da = i, f = nuovaFigura('n'), m2, r2;
      // quello che sta davanti: accordo, scritta, inizio di una legatura di portamento
      for (;;) {
        var c0 = s.charAt(i);
        if (c0 === '[') {
          var fin = s.indexOf(']', i);
          if (fin < 0) { i = da; return null; }
          f.acc = accordoIn(s.slice(i + 1, fin), 'en'); i = fin + 1; continue;
        }
        if (c0 === '"') {
          var fq = s.indexOf('"', i + 1);
          if (fq < 0) { i = da; return null; }
          var tx = s.slice(i + 1, fq), sotto = tx.charAt(0) === '_';
          if (sotto || tx.charAt(0) === '^') tx = tx.slice(1);
          if (tx.trim()) f.scritte.push({ t: tx.trim(), sotto: sotto });
          i = fq + 1; continue;
        }
        if (c0 === '(') { i++; var dv = s.charAt(i); if (dv === '^' || dv === '_') i++; f.apre.push(dv === '^' ? 'su' : dv === '_' ? 'giu' : ''); continue; }
        break;
      }
      r2 = s.slice(i);
      if ((m2 = /^[PR](?![A-Za-z])/.exec(r2))) { f.t = 'P'; i += 1; }
      else if ((m2 = /^[pr](?![A-Za-z])/.exec(r2))) { f.t = 'p'; i += 1; }
      else {
        for (;;) {
          r2 = s.slice(i);
          m2 = /^(sol|do|re|mi|fa|la|si|[a-g])(##|x|#|\u266f|bb|\u266d\u266d|b|\u266d|=|\u266e)?('+|,+)?/i.exec(r2);
          if (!m2) { i = da; return null; }
          var nome = m2[1].toLowerCase(), p = IT.indexOf(nome); if (p < 0) p = EN.indexOf(nome);
          var a2 = m2[2], acc = null;
          if (a2) acc = a2 === '##' || a2 === 'x' ? 2 : (a2 === '#' || a2 === '\u266f') ? 1 : (a2 === 'bb' || a2 === '\u266d\u266d') ? -2 : (a2 === 'b' || a2 === '\u266d') ? -1 : 0;
          var o = 4; if (m2[3]) o += (m2[3].charAt(0) === '\'' ? 1 : -1) * m2[3].length;
          var nt = { p: p, o: o, acc: acc, lega: 0 };
          i += m2[0].length;
          if (s.charAt(i) === '~' && /^~[\^_]?[+\d]/.test(s.slice(i))) { i++; nt.lega = lato() || 1; }
          f.note.push(nt);
          if (s.charAt(i) === '+') { i++; continue; }
          break;
        }
      }
      // la durata: se non c'e' vale quella della figura prima
      if ((m2 = /^(\d+)(\.*)/.exec(s.slice(i)))) {
        var d = parseInt(m2[1], 10);
        if (DURATE.indexOf(d) >= 0) { durata = d; punti = Math.min(3, m2[2].length); }
        else avviso('Durata non riconosciuta: ' + m2[1] + ' (valgono 1 2 4 8 16 32)');
        i += m2[0].length;
      }
      if (f.t !== 'P') { f.dur = durata; f.punti = punti; }
      // quello che sta dietro: legatura di valore, fine della legatura di portamento, simboli
      for (;;) {
        var c1 = s.charAt(i);
        if (c1 === '~') { i++; var l = lato() || 1; f.note.forEach(function (x) { if (!x.lega) x.lega = l; }); continue; }
        if (c1 === ')') { i++; f.chiude++; continue; }
        if (c1 === ':' && (m2 = /^:([A-Za-z]+)(_?)/.exec(s.slice(i)))) {
          var sg = SEGNO_DI[m2[1].toLowerCase()];
          if (!sg) break;
          if (!f.segni.some(function (x) { return x.k === sg.k; })) f.segni.push({ k: sg.k, sotto: !!m2[2] && !sg.art });
          i += m2[0].length; continue;
        }
        break;
      }
      // dopo una figura ci vuole uno spazio, una stanghetta o la fine di un gruppo
      if (i < n && !/[\s|>:]/.test(s.charAt(i))) { i = da; return null; }
      if (f.t !== 'n') { f.note = []; }
      return f;
    }
    function lato() { var c = s.charAt(i); if (c === '^') { i++; return 'su'; } if (c === '_') { i++; return 'giu'; } return 0; }
  }

  // Le alterazioni che suonano: quelle scritte valgono fino alla fine della misura, poi torna l'armatura. Una nota
  // legata a quella prima (stessa altezza) suona come lei, anche oltre la stanghetta, e li' non vale per le note dopo.
  function alterazioni(mod) {
    var chiave = armMappa(mod.arm), prima = null, primaMis = -1;
    mod.misure.forEach(function (m, mi) {
      var stato = {};
      figureDi(m).forEach(function (f) {
        if (f.t !== 'n') { prima = null; return; }
        f.note.forEach(function (x) {
          var k = x.p + '/' + x.o, legata = null;
          if (prima) prima.note.forEach(function (y) { if (y.lega && y.p === x.p && y.o === x.o) legata = y; });
          if (x.acc !== null && x.acc !== undefined) { x.alt = x.acc; stato[k] = x.acc; }
          else if (legata && primaMis !== mi) x.alt = legata.alt;
          else x.alt = stato[k] !== undefined ? stato[k] : (chiave[x.p] || 0);
        });
        prima = f; primaMis = mi;
      });
    });
    return mod;
  }
  // Il contrario: le note tengono il loro suono (x.alt) e i segni si rimettono dove servono. Serve quando cambia
  // l'armatura: quello che si sente resta uguale.
  function segniDaSuono(mod) {
    var chiave = armMappa(mod.arm), prima = null, primaMis = -1;
    mod.misure.forEach(function (m, mi) {
      var stato = {};
      figureDi(m).forEach(function (f) {
        if (f.t !== 'n') { prima = null; return; }
        f.note.forEach(function (x) {
          var k = x.p + '/' + x.o, legata = null, alt = x.alt || 0;
          if (prima) prima.note.forEach(function (y) { if (y.lega && y.p === x.p && y.o === x.o) legata = y; });
          if (legata && primaMis !== mi && (legata.alt || 0) === alt) { x.acc = null; return; }
          var vale = stato[k] !== undefined ? stato[k] : (chiave[x.p] || 0);
          x.acc = alt === vale ? null : alt;
          stato[k] = alt;
        });
        prima = f; primaMis = mi;
      });
    });
    return mod;
  }

  // Fine di un ritornello e inizio del successivo sulla stessa stanghetta: nel modello stanno in un modo solo,
  // 'rptboth' in fondo alla misura di sinistra (cosi' si disegna un segno solo). espandi() fa il contrario, per
  // poterli cambiare uno alla volta.
  function compatta(mod) {
    mod.misure.forEach(function (m, i) {
      var dopo = mod.misure[i + 1];
      if (dopo && m.dx === 'rptend' && dopo.sx === 'rptstart') { m.dx = 'rptboth'; dopo.sx = ''; }
      else if (dopo && m.dx === 'rptboth') dopo.sx = '';
      else if (!dopo && m.dx === 'rptboth') m.dx = 'rptend';
    });
    return mod;
  }
  function espandi(mod) {
    mod.misure.forEach(function (m, i) {
      var dopo = mod.misure[i + 1];
      if (m.dx === 'rptboth') { m.dx = 'rptend'; if (dopo) dopo.sx = 'rptstart'; }
    });
    return mod;
  }

  // ---------------------------------------------------------------- dal modello al testo
  function scrivi(mod, opz) {
    var en = !!(opz && opz.notazione === 'en'), nomi = en ? EN : IT, out = [], durata = null, punti = 0;
    compatta(mod);
    if (mod.chiave && mod.chiave !== 'G') out.push(CHIAVE_TXT[en ? 'en' : 'it'][mod.chiave] || '');
    if (mod.arm) out.push(Math.abs(mod.arm) + (mod.arm > 0 ? '#' : 'b'));
    out.push(mod.tempo[0] + '/' + mod.tempo[1]);
    function fig(f) {
      var t = '';
      if (f.acc) t += '[' + accordoIn(f.acc, en ? 'en' : 'it') + ']';
      (f.scritte || []).forEach(function (x) { t += '"' + (x.sotto ? '_' : '') + String(x.t).replace(/"/g, '\'') + '"'; });
      (f.apre || []).forEach(function (d) { t += '(' + (d === 'su' ? '^' : d === 'giu' ? '_' : ''); });
      if (f.t === 'P') t += en ? 'R' : 'P';
      else {
        var tutte = f.t === 'n' && f.note.length && f.note.every(function (x) { return x.lega && x.lega === f.note[0].lega; });
        if (f.t === 'p') t += en ? 'r' : 'p';
        else t += f.note.map(function (x) {
          var o = x.o - 4;
          return nomi[x.p] + (x.acc !== null && x.acc !== undefined ? ACC_TXT[x.acc] : '') + (o > 0 ? new Array(o + 1).join('\'') : o < 0 ? new Array(1 - o).join(',') : '') +
            (x.lega && !tutte ? '~' + latoTxt(x.lega) : '');
        }).join('+');
        var parz = f.t === 'n' && !tutte && f.note.some(function (x) { return x.lega; });
        if (parz || f.dur !== durata || (f.punti || 0) !== punti) { durata = f.dur; punti = f.punti || 0; t += durata + new Array(punti + 1).join('.'); }
        if (tutte) t += '~' + latoTxt(f.note[0].lega);
      }
      for (var k = 0; k < (f.chiude || 0); k++) t += ')';
      // i simboli sempre nello stesso ordine, comunque siano stati messi
      (f.segni || []).slice().sort(function (x, y) { return postoSegno(x.k) - postoSegno(y.k); }).forEach(function (x) { var sg = SEGNI[postoSegno(x.k)]; if (sg) t += ':' + (en ? sg.en : sg.it) + (x.sotto ? '_' : ''); });
      return t;
    }
    function latoTxt(l) { return l === 'su' ? '^' : l === 'giu' ? '_' : ''; }
    mod.misure.forEach(function (m, i) {
      if (m.sx === 'rptstart') out.push('|:');
      m.el.forEach(function (e) {
        if (e.g) out.push('<' + e.num + (e.base !== baseDi(e.num) ? ':' + e.base : '') + ' ' + e.el.map(fig).join(' ') + '>');
        else out.push(fig(e));
      });
      var ultima = i === mod.misure.length - 1;
      if (!ultima || m.dx) out.push(DX_TXT[m.dx] || '|');
    });
    // ":| |:" si scrive ":|:" e una stanghetta semplice davanti a "|:" non si scrive (ma "|| |:" resta com'e')
    return out.filter(Boolean).join(' ').replace(/(^| ):\| \|:/g, '$1:|:').replace(/(^| )\| \|:/g, '$1|:');
  }

  // ---------------------------------------------------------------- dal modello al MEI
  // Le travi: le note piu' corte di un quarto che stanno nello stesso tempo vanno sotto la stessa trave.
  function unitaTrave(mod) {
    var a = mod.tempo[0], b = mod.tempo[1];
    if (b === 8 && a % 3 === 0) return 1.5;
    return 1;
  }
  function mei(mod, opz) {
    var usati = {}, cont = 0, x = [];
    alterazioni(mod);      // il suono segue sempre i segni scritti e l'armatura (il modello puo' essere appena stato cambiato)
    compatta(mod);
    tutteLeFigure(mod).forEach(function (q) { if (q.f.id) usati[q.f.id] = 1; q.f.note.forEach(function (nt) { if (nt.id) usati[nt.id] = 1; }); });
    function id(pref) { var v; do { cont++; v = 'g' + pref + cont; } while (usati[v]); usati[v] = 1; return v; }
    var shape = mod.chiave === 'F' ? 'F' : 'G', line = mod.chiave === 'F' ? 4 : 2;
    x.push('<?xml version="1.0" encoding="UTF-8"?>\n<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.1">');
    x.push('<meiHead><fileDesc><titleStmt><title>' + esc(opz && opz.titolo || 'Rigo musicale') + '</title></titleStmt><pubStmt/></fileDesc></meiHead>');
    x.push('<music><body><mdiv><score><scoreDef mnum.visible="false"><staffGrp><staffDef n="1" lines="5">' +
      '<clef shape="' + shape + '" line="' + line + '"' + (mod.chiave === 'G8' ? ' dis="8" dis.place="below"' : '') + '/>' +
      '<keySig sig="' + (mod.arm ? Math.abs(mod.arm) + (mod.arm > 0 ? 's' : 'f') : '0') + '"/>' +
      '<meterSig count="' + mod.tempo[0] + '" unit="' + mod.tempo[1] + '"/></staffDef></staffGrp></scoreDef><section>');
    // prima un giro per dare un id a tutte le figure e a tutte le note: servono alle legature
    var tutte = tutteLeFigure(mod);
    tutte.forEach(function (q) {
      var f = q.f;
      if (!f.id) f.id = id(f.t === 'n' ? (f.note.length > 1 ? 'c' : 'n') : 'r');
      if (f.t === 'n') f.note.forEach(function (nt) { if (f.note.length === 1) nt.id = f.id; else if (!nt.id || nt.id === f.id) nt.id = id('n'); });
    });
    var aperte = [], unita = unitaTrave(mod), lung = quartiMisura(mod), fatte = [];
    mod.misure.forEach(function (m, mi) {
      var ctl = [], corpo = '';
      // dove comincia ogni figura, per le travi
      var t = 0, voci = [];
      m.el.forEach(function (e) {
        if (e.g) e.el.forEach(function (f) { var d = f.t === 'P' ? lung : quarti(f) * e.base / e.num; voci.push({ f: f, t: t, g: e }); t += d; });
        else { voci.push({ f: e, t: t, g: null }); t += e.t === 'P' ? lung : quarti(e); }
      });
      var trave = {}, nTr = 0;
      for (var a = 0; a < voci.length;) {
        var b = a;
        while (b < voci.length && corta(voci[b].f) && voci[b].g === voci[a].g && Math.floor(voci[b].t / unita + 1e-6) === Math.floor(voci[a].t / unita + 1e-6)) b++;
        if (b - a >= 2) { nTr++; for (var k = a; k < b; k++) trave[k] = { n: nTr, primo: k === a, ultimo: k === b - 1 }; a = b; } else a = Math.max(b, a + 1);
      }
      var vi = 0;
      function fuori(f) {
        var tr = trave[vi++], s = '';
        if (tr && tr.primo) s += '<beam xml:id="' + id('b') + '">';
        s += figuraMei(f, mi, ctl);
        if (tr && tr.ultimo) s += '</beam>';
        return s;
      }
      m.el.forEach(function (e) {
        if (e.g) { if (!e.id) e.id = id('t'); corpo += '<tuplet xml:id="' + esc(e.id) + '" num="' + e.num + '" numbase="' + e.base + '">' + e.el.map(fuori).join('') + '</tuplet>'; }
        else corpo += fuori(e);
      });
      fatte.push({ testa: '<measure xml:id="' + id('m') + '" n="' + (mi + 1) + '"' + (m.sx ? ' left="' + m.sx + '"' : '') + (m.dx ? ' right="' + m.dx + '"' : '') + '><staff n="1"><layer n="1">' + corpo + '</layer></staff>', ctl: ctl });
    });
    fatte.forEach(function (q) { x.push(q.testa + q.ctl.join('') + '</measure>'); });
    x.push('</section></score></mdiv></body></music></mei>');
    return x.join('');

    function corta(f) { return f.t === 'n' && f.dur >= 8; }
    function figuraMei(f, mi, ctl) {
      var s = '', dur = ' dur="' + f.dur + '"' + (f.punti ? ' dots="' + f.punti + '"' : '');
      // anche sulla pausa di tutta la misura possono stare un accordo, una scritta, una corona
      if (f.t === 'P') s = '<mRest xml:id="' + esc(f.id) + '"/>';
      else if (f.t === 'p') s = '<rest xml:id="' + esc(f.id) + '"' + dur + '/>';
      else {
        var art = (f.segni || []).filter(function (q) { return segno(q.k).art; }).map(function (q) { return '<artic xml:id="' + id('a') + '" artic="' + q.k + '"/>'; }).join('');
        var note = f.note.map(function (nt) {
          return '<note xml:id="' + esc(nt.id) + '"' + (f.note.length === 1 ? dur : '') + ' pname="' + EN[nt.p] + '" oct="' + nt.o + '"' +
            (nt.acc !== null && nt.acc !== undefined ? ' accid="' + ACC_MEI[nt.acc] + '"' : (nt.alt ? ' accid.ges="' + GES_MEI[nt.alt] + '"' : '')) +
            (f.note.length === 1 && art ? '>' + art + '</note>' : '/>');
        }).join('');
        s = f.note.length === 1 ? note : '<chord xml:id="' + esc(f.id) + '"' + dur + '>' + art + note + '</chord>';
        // legature di valore: verso la nota uguale della figura che segue
        var dopo = null;
        for (var k = 0; k < tutte.length; k++) if (tutte[k].f === f) { dopo = tutte[k + 1] ? tutte[k + 1].f : null; break; }
        f.note.forEach(function (nt) {
          if (!nt.lega || !dopo || dopo.t !== 'n') return;
          var arr = dopo.note.filter(function (y) { return y.p === nt.p && y.o === nt.o; })[0];
          if (arr) ctl.push('<tie xml:id="' + id('l') + '" startid="#' + esc(nt.id) + '" endid="#' + esc(arr.id) + '"' + lato(nt.lega) + '/>');
        });
      }
      if (f.acc) ctl.push('<harm xml:id="' + id('h') + '" staff="1" startid="#' + esc(f.id) + '">' + esc(String(f.acc).replace(/#/g, '\u266f').replace(/([A-G])b/g, '$1\u266d')) + '</harm>');
      (f.scritte || []).forEach(function (q) {
        var t = q.t, st = t === t.toUpperCase() && /[A-Z]/.test(t) ? ' fontweight="bold" fontstyle="normal"' : ' fontstyle="italic"' + (/fine|capo|coda|d\.\s*[cs]\./i.test(t) ? ' fontweight="bold"' : '');
        ctl.push('<dir xml:id="' + id('d') + '" staff="1" startid="#' + esc(f.id) + '" place="' + (q.sotto ? 'below' : 'above') + '"><rend xml:id="' + id('t') + '"' + st + '>' + esc(t) + '</rend></dir>');
      });
      (f.segni || []).forEach(function (q) {
        if (segno(q.k).art) return;
        ctl.push('<' + q.k + ' xml:id="' + id('s') + '" staff="1" startid="#' + esc(f.id) + '"' + (q.k === 'fermata' ? ' form="' + (q.sotto ? 'inv' : 'norm') + '"' : '') + ' place="' + (q.sotto ? 'below' : 'above') + '"/>');
      });
      // legature di portamento: l'ultima aperta e' la prima a chiudersi
      for (var c = 0; c < (f.chiude || 0); c++) {
        var ap = aperte.pop();
        if (ap && ap.id !== f.id) ap.ctl.push('<slur xml:id="' + id('p') + '" startid="#' + esc(ap.id) + '" endid="#' + esc(f.id) + '"' + lato(ap.lato) + '/>');
      }
      (f.apre || []).forEach(function (d) { aperte.push({ id: f.id, lato: d, ctl: ctl }); });
      return s;
    }
    function lato(l) { return l === 'su' ? ' curvedir="above"' : l === 'giu' ? ' curvedir="below"' : ''; }
    function segno(k) { return SEGNI.filter(function (y) { return y.k === k; })[0] || {}; }
  }

  // ---------------------------------------------------------------- dal MEI al modello
  // Legge il primo rigo e la prima voce: e' il MEI fatto qui sopra e ritoccato dagli strumenti di "Modifica".
  function daMei(testoMei) {
    var doc = typeof testoMei === 'string' ? new global.DOMParser().parseFromString(testoMei, 'application/xml') : testoMei;
    var mod = { chiave: 'G', arm: 0, tempo: [4, 4], misure: [], avvisi: [] };
    function tutti(nome, da) { return Array.prototype.slice.call((da || doc).getElementsByTagNameNS('*', nome)); }
    function figli(e) { return Array.prototype.filter.call(e.childNodes, function (k) { return k.nodeType === 1; }); }
    function xid(e) { return e.getAttribute('xml:id') || ''; }
    var sd = tutti('staffDef')[0], scd = tutti('scoreDef')[0];
    function def(elem, attr, attrDef) {
      var v = null;
      [sd, scd].forEach(function (d) {
        if (v !== null || !d) return;
        var e = tutti(elem, d)[0];
        if (e && e.getAttribute(attr) !== null) v = e.getAttribute(attr);
        else attrDef.forEach(function (a) { if (v === null && d.getAttribute(a) !== null) v = d.getAttribute(a); });
      });
      return v;
    }
    var sh = def('clef', 'shape', ['clef.shape']), dis = def('clef', 'dis', ['clef.dis']), disp = def('clef', 'dis.place', ['clef.dis.place']);
    mod.chiave = sh === 'F' ? 'F' : (dis === '8' && disp === 'below' ? 'G8' : 'G');
    var sig = /^(\d)([sf])$/.exec(def('keySig', 'sig', ['keysig', 'key.sig']) || '');
    if (sig) mod.arm = (sig[2] === 's' ? 1 : -1) * parseInt(sig[1], 10);
    var cnt = parseInt(def('meterSig', 'count', ['meter.count']) || '4', 10), un = parseInt(def('meterSig', 'unit', ['meter.unit']) || '4', 10);
    if (cnt > 0 && un > 0) mod.tempo = [cnt, un];
    var diFigura = {}, ordine = [];
    tutti('measure').forEach(function (me) {
      var m = { el: [], sx: me.getAttribute('left') === 'rptstart' ? 'rptstart' : '', dx: DX_TXT[me.getAttribute('right') || ''] && me.getAttribute('right') !== 'single' ? (me.getAttribute('right') || '') : '' };
      var st = tutti('staff', me).filter(function (s) { return (s.getAttribute('n') || '1') === '1'; })[0] || tutti('staff', me)[0];
      var ly = st ? tutti('layer', st)[0] : null;
      function giro(e, dove, gruppo) {
        figli(e).forEach(function (k) {
          var nm = k.localName, f = null;
          if (nm === 'beam' || nm === 'bTrem' || nm === 'fTrem' || nm === 'ligature') return giro(k, dove, gruppo);
          if (nm === 'tuplet') {
            if (gruppo) return giro(k, dove, gruppo);
            var num = parseInt(k.getAttribute('num'), 10) || 3, g = { g: true, num: num, base: parseInt(k.getAttribute('numbase'), 10) || baseDi(num), el: [], id: xid(k) };
            giro(k, g.el, g);
            if (g.el.length) dove.push(g);
            return;
          }
          if (nm === 'mRest' || nm === 'multiRest' || nm === 'mSpace') f = nuovaFigura('P');
          else if (nm === 'rest' || nm === 'space') f = nuovaFigura('p');
          else if (nm === 'note') { if (k.getAttribute('grace')) return; f = nuovaFigura('n'); f.note.push(nota(k)); }
          else if (nm === 'chord') { if (k.getAttribute('grace')) return; f = nuovaFigura('n'); tutti('note', k).forEach(function (q) { f.note.push(nota(q)); }); if (!f.note.length) return; }
          else return;
          f.id = xid(k);
          // un accordo rimasto con una nota sola: vale come la nota (che tiene il suo id)
          if (nm === 'chord' && f.note.length === 1) { diFigura[f.id] = f; if (f.note[0].id) f.id = f.note[0].id; }
          if (f.t !== 'P') {
            var d = k.getAttribute('dur') || (f.t === 'n' && nm === 'chord' ? (tutti('note', k)[0].getAttribute('dur') || '') : '');
            f.dur = DURATE.indexOf(parseInt(d, 10)) >= 0 ? parseInt(d, 10) : 4;
            f.punti = Math.min(3, parseInt(k.getAttribute('dots') || (nm === 'chord' && !k.getAttribute('dur') ? tutti('note', k)[0].getAttribute('dots') : '') || '0', 10) || 0);
          }
          // articolazioni: nella figura o nelle sue note
          [k].concat(nm === 'chord' ? tutti('note', k) : []).forEach(function (q) {
            var v = (q.getAttribute('artic') || '').split(/\s+/);
            figli(q).forEach(function (a) { if (a.localName === 'artic') v = v.concat((a.getAttribute('artic') || '').split(/\s+/)); });
            v.forEach(function (a) { var sg = SEGNI.filter(function (y) { return y.art && y.k === a; })[0]; if (sg && !f.segni.some(function (y) { return y.k === a; })) f.segni.push({ k: a, sotto: false }); });
          });
          diFigura[f.id] = f; f.note.forEach(function (q) { if (q.id) diFigura[q.id] = f; });
          f.pos = ordine.length; ordine.push(f);
          dove.push(f);
        });
      }
      if (ly) giro(ly, m.el, null);
      if (m.el.length) mod.misure.push(m);
    });
    function nota(k) {
      var acc = k.getAttribute('accid');
      figli(k).forEach(function (a) { if (a.localName === 'accid' && a.getAttribute('accid')) acc = a.getAttribute('accid'); });
      var nt = { p: Math.max(0, EN.indexOf((k.getAttribute('pname') || 'c').toLowerCase())), o: parseInt(k.getAttribute('oct') || '4', 10), acc: acc !== null && DA_MEI[acc] !== undefined ? DA_MEI[acc] : null, lega: 0, id: xid(k) };
      if (isNaN(nt.o)) nt.o = 4;
      var tie = k.getAttribute('tie') || '';
      if (tie.indexOf('i') >= 0 || tie.indexOf('m') >= 0) nt.lega = 1;
      return nt;
    }
    function rif(e, a) { return diFigura[(e.getAttribute(a) || '').replace(/^#/, '')] || null; }
    function latoDi(e) { var c = e.getAttribute('curvedir'); return c === 'above' ? 'su' : c === 'below' ? 'giu' : ''; }
    tutti('tie').forEach(function (e) {
      var f = rif(e, 'startid'), idn = (e.getAttribute('startid') || '').replace(/^#/, '');
      if (!f) return;
      f.note.forEach(function (q) { if (q.id === idn || f.note.length === 1) q.lega = latoDi(e) || 1; });
    });
    var archi = [];
    tutti('slur').forEach(function (e) { var a = rif(e, 'startid'), b = rif(e, 'endid'); if (a && b && a !== b && a.pos < b.pos) archi.push({ a: a, b: b, lato: latoDi(e) }); });
    // sulla stessa figura si apre per prima la legatura che finisce piu' lontano
    archi.sort(function (p, q) { return p.a.pos - q.a.pos || q.b.pos - p.b.pos; });
    archi.forEach(function (q) { q.a.apre.push(q.lato); q.b.chiude++; });
    tutti('harm').forEach(function (e) { var f = rif(e, 'startid'); if (f) f.acc = (e.textContent || '').replace(/\s+/g, ' ').trim().replace(/\u266f/g, '#').replace(/\u266d/g, 'b'); });
    tutti('dir').forEach(function (e) { var f = rif(e, 'startid'), t = (e.textContent || '').replace(/\s+/g, ' ').trim(); if (f && t) f.scritte.push({ t: t, sotto: e.getAttribute('place') === 'below' }); });
    SEGNI.forEach(function (sg) {
      if (sg.art) return;
      tutti(sg.k).forEach(function (e) { var f = rif(e, 'startid'); if (f && !f.segni.some(function (y) { return y.k === sg.k; })) f.segni.push({ k: sg.k, sotto: e.getAttribute('place') === 'below' }); });
    });
    ordine.forEach(function (f) { delete f.pos; });
    alterazioni(mod);
    return mod;
  }

  // ---------------------------------------------------------------- comodita'
  // un rigo nuovo: n misure vuote, con l'armatura della tonalita' del canto e il suo tempo
  function vuoto(opz) {
    opz = opz || {};
    var mod = { chiave: 'G', arm: 0, tempo: [4, 4], misure: [], avvisi: [] };
    var a = opz.tono ? armDiTono(opz.tono) : null; if (a !== null) mod.arm = a;
    var t = /^\s*(\d{1,2})\s*\/\s*(\d{1,2})\s*$/.exec(opz.tempo || '');
    if (t && +t[1] > 0 && [1, 2, 4, 8, 16].indexOf(+t[2]) >= 0) mod.tempo = [+t[1], +t[2]];
    for (var i = 0; i < (opz.misure || 4); i++) mod.misure.push({ el: [nuovaFigura('P')], sx: '', dx: '' });
    return mod;
  }
  // un rigo dove non e' stato scritto niente: solo misure vuote, senza accordi ne' scritte
  function eVuoto(mod) {
    return tutteLeFigure(mod).every(function (q) { var f = q.f; return f.t === 'P' && !f.acc && !(f.scritte && f.scritte.length) && !(f.segni && f.segni.length); });
  }
  function conta(mod) {
    var note = 0, pause = 0;
    tutteLeFigure(mod).forEach(function (q) { if (q.f.t === 'n') note++; else pause++; });
    return { misure: mod.misure.length, note: note, pause: pause };
  }
  // per il testo semplice (condivisione, ricerca): al posto del rigo una riga che dice che c'e'
  function descrivi(testo) {
    var c = conta(leggi(testo));
    return '\u266a rigo musicale' + (c.misure ? ', ' + c.misure + (c.misure === 1 ? ' misura' : ' misure') : '');
  }
  // il testo rimesso in ordine: letto e riscritto
  function pulisci(testo, opz) { return scrivi(leggi(testo), opz); }
  // quanto dura ogni misura in quarti, e quanto dovrebbe durare
  function durate(mod) {
    var giusta = quartiMisura(mod);
    return mod.misure.map(function (m) {
      var t = 0;
      m.el.forEach(function (e) {
        if (e.g) e.el.forEach(function (f) { t += f.t === 'P' ? giusta : quarti(f) * e.base / e.num; });
        else t += e.t === 'P' ? giusta : quarti(e);
      });
      return { quarti: Math.round(t * 1000) / 1000, giusta: giusta };
    });
  }

  global.Rigo = {
    leggi: leggi, scrivi: scrivi, mei: mei, daMei: daMei, vuoto: vuoto, eVuoto: eVuoto, conta: conta, descrivi: descrivi, pulisci: pulisci, durate: durate,
    alterazioni: alterazioni, segniDaSuono: segniDaSuono, compatta: compatta, espandi: espandi, armDiTono: armDiTono, figure: tutteLeFigure, nuovaFigura: nuovaFigura
  };
})(window);
