/* Canti e Spartiti - divisione in sillabe dell'italiano cantato e posa del testo sotto le note.
 *
 * Le regole di divisione sono le stesse usate per preparare l'innario Nuovi Canti Cristiani
 * (innario_ncc/sillabe/sillabe.py): qui sono riscritte per l'app, che le usa in "Modifica"
 * quando si scrive o si incolla il testo da mettere sotto le note.
 *   Sillabe.sillabe(parola)        -> ['Si', 'gno', 're']
 *   Sillabe.dieresi(sillaba)       -> ['mi', 'o'] se nel canto può valere due note, altrimenti null
 *   Sillabe.testo(righe)           -> le sillabe di un testo, con le informazioni che servono per posarle
 *   Sillabe.posa(sillabe, note)    -> per ogni nota quale sillaba (o unione di sillabe) riceve
 *   Sillabe.posa(sillabe, note, { guida: true }) -> lo stesso per un'altra strofa, seguendo le sillabe della prima */
(function () {
  'use strict';
  var VOC = 'aeiouàèéìíòóùúäëïöüâêîôûAEIOUÀÈÉÌÍÒÓÙÚÄËÏÖÜÂÊÎÔÛ';
  var FORTI = 'aeoàèéòóáäëöâêôAEOÀÈÉÒÓÄËÖ';     // vocali "forti": tra due di queste c'è iato
  var ACCENT_IU = 'ìíùúîûÌÍÙÚ';                  // i/u accentate: iato con la vocale vicina
  var DIERESI = 'äëïöüÄËÏÖÜ';                    // dieresi: iato voluto
  var INSEP = ['ch', 'gh', 'gn', 'sc', 'gl', 'qu'];
  var TRE = ['sch', 'sgh', 'gli', 'scr', 'str', 'spr', 'spl', 'sbr', 'sfr', 'sgr', 'sdr'];
  var ELI = '\u203f';
  function dentro(c, s) { return c !== '' && c !== undefined && s.indexOf(c) >= 0; }
  function lettera(c) { return !!c && /\p{L}/u.test(c); }

  function iato(a, b, ultima) {
    if (dentro(b, DIERESI) || (dentro(a, DIERESI) && !dentro(a, 'ïÏüÜ'))) return true;
    if (dentro(b, 'ïÏüÜ')) return true;
    if (dentro(a, ACCENT_IU)) return true;
    if (dentro(b, ACCENT_IU) && !ultima) return true;
    if (dentro(a, FORTI) && dentro(b, FORTI)) return true;
    return false;
  }
  // quante consonanti del gruppo restano con la sillaba prima
  function attaccoBuono(g) {
    if (g.length <= 1) return true;
    if (g[0] === 's') return attaccoBuono(g.slice(1));
    if (INSEP.indexOf(g) >= 0 || TRE.indexOf(g) >= 0) return true;
    if (g.length === 2 && dentro(g[0], 'bcdfgptv') && dentro(g[1], 'lr')) return true;
    if (g.length === 3 && (g.slice(0, 2) === 'ch' || g.slice(0, 2) === 'gh') && dentro(g[2], 'lr')) return true;
    return false;
  }
  function dividiCons(L) {
    if (L.length >= 2 && (L[0] === L[1] || L.slice(0, 2) === 'cq')) return 1;   // doppie (cq conta come doppia)
    if (L[0] === 's') return 0;                                                 // s impura: va con la sillaba dopo
    for (var left = 0; left < L.length; left++) if (attaccoBuono(L.slice(left))) return left;
    return L.length - 1;
  }
  function sillabe(word) {
    word = String(word == null ? '' : word);
    // L'apostrofo non divide: "l'al-be-ro", "c'è". Le forme con una vocale propria hanno la loro sillaba, come si canta:
    // "del-l'a-mo-re", "u-n'a-ni-ma", "per-ch'io" (la consonante va con la vocale che segue).
    var n = word.length, i, j, k;
    var haLettere = false;
    for (i = 0; i < n; i++) if (lettera(word[i])) { haLettere = true; break; }
    if (!haLettere) return word ? [word] : [];
    var low = word.toLowerCase();
    if (low.length !== n) low = word;                      // lettere rare che cambiano lunghezza: si lascia com'è
    // 1 = vocale piena, 2 = semivocale (la i di ci/gi/gli + vocale, la u di qu/gu + vocale: non fanno sillaba)
    var isv = [];
    for (i = 0; i < n; i++) isv.push(dentro(word[i], VOC) ? 1 : 0);
    for (i = 0; i < n - 1; i++) {
      var c = low[i];
      if (c === 'u' && i > 0 && dentro(low[i - 1], 'qg') && isv[i + 1]) isv[i] = 2;
      if (c === 'i' && i > 0 && isv[i + 1] && (dentro(low[i - 1], 'cg') || (i >= 2 && low.slice(i - 2, i) === 'gl'))) isv[i] = 2;
    }
    var nuclei = [];
    i = 0;
    while (i < n) {
      if (!isv[i]) { i++; continue; }
      j = i + 1;
      while (j < n && isv[j]) j++;
      k = i;
      var start = i;
      while (k < j - 1) {
        var a = word[k], b = word[k + 1];
        if (k > start && isv[k - 1] === 1 && low[k] === 'i' && isv[k + 1] === 1 && k - 1 >= i) {
          nuclei.push([start, k]); start = k;               // i tra due vocali (a-iu-to, gio-ia): apre la sillaba dopo
        } else if (isv[k] === 1 && isv[k + 1] === 1 && iato(a, b, k + 2 >= n || !lettera(word[k + 2]))) {
          nuclei.push([start, k + 1]); start = k + 1;
        }
        k++;
      }
      nuclei.push([start, j]);
      i = j;
    }
    if (nuclei.length <= 1) return [word];
    var tagli = [];
    for (i = 0; i + 1 < nuclei.length; i++) {
      var e1 = nuclei[i][1], s2 = nuclei[i + 1][0];
      if (e1 === s2) { tagli.push(s2); continue; }
      var L = '';
      for (k = e1; k < s2; k++) if (lettera(word[k])) L += low[k];
      var left = L.length <= 1 ? 0 : dividiCons(L);
      var cnt = 0, pos = s2;
      for (k = e1; k < s2; k++) {
        if (cnt === left && lettera(word[k])) { pos = k; break; }
        if (lettera(word[k])) cnt++;
      }
      tagli.push(pos);
    }
    tagli = tagli.filter(function (x, q, arr) { return arr.indexOf(x) === q; }).sort(function (x, y) { return x - y; });
    var out = [], prev = 0;
    tagli.forEach(function (t) { out.push(word.slice(prev, t)); prev = t; });
    out.push(word.slice(prev));
    return out.filter(function (x) { return x; });
  }
  // un dittongo che nel canto può dividersi su due note (mio -> mi + o)
  function dieresi(syl) {
    var low = syl.toLowerCase(), re = /[aeiouàèéìòóù]{2,3}/g, m;
    if (low.length !== syl.length) return null;
    while ((m = re.exec(low))) {
      var a = m.index, grp = m[0];
      if (grp[0] === 'i' && a > 0 && dentro(low[a - 1], 'cg') && grp.length === 2) continue;
      if (grp[0] === 'u' && a > 0 && dentro(low[a - 1], 'qg')) {
        if (grp.length < 3) continue;
        a += 1; grp = grp.slice(1);          // quie-to: la u non conta, la dieresi è tra i ed e
      }
      if (dentro(grp[0], 'iu') || dentro(grp[1], 'iu')) return [syl.slice(0, a + 1), syl.slice(a + 1)];
    }
    return null;
  }

  function nucleo(s) { return s.replace(/[^A-Za-zÀ-ÿ’']/g, ''); }
  function cominciaVocale(s) { return /^h?[aeiouàèéìíòóùúäëïöüAEIOUÀÈÉÌÍÒÓÙÚÄËÏÖÜ]/i.test(nucleo(s).replace(/[’']/g, '')); }
  function finisceVocale(s) { var c = nucleo(s); return !!c && dentro(c[c.length - 1], VOC); }
  /* Le sillabe di un testo (righe = le righe della strofa). Ogni sillaba:
   *   t testo, ws/we prima/ultima sillaba della parola, ls/le prima/ultima della riga, vs/ve comincia/finisce per vocale,
   *   die = [a, b] se può valere due note, fissa = decisa da chi scrive (niente elisioni o divisioni automatiche),
   *   tieni = quante note in più deve durare (un trattino da solo dopo la parola).
   * Scrittura a mano: "Di-o" divide dove c'è il trattino, "se_in" (o "se‿in") mette due parole su una nota,
   * un trattino da solo (" - ") tiene la sillaba di prima per una nota in più. */
  function testo(righe) {
    var out = [];
    (righe || []).forEach(function (r) {
      r = String(r || '').replace(/^\s*\d+[.°)]?\s+/, '').replace(/\(\s*CORO\s*\)|\bCORO:?/g, ' ');
      var parole = r.trim().split(/\s+/).filter(Boolean), primaDiRiga = out.length;
      parole.forEach(function (w) {
        if (/^[-_\u2013\u2014]+$/.test(w)) { if (out.length > primaDiRiga) out[out.length - 1].tieni += w.length; return; }
        if (!nucleo(w)) { if (out.length > primaDiRiga) out[out.length - 1].t += ' ' + w; return; }   // un segno da solo si attacca alla sillaba prima
        var gruppi = w.split(/[_\u203f]+/).filter(function (x) { return nucleo(x); });
        var unite = [];
        gruppi.forEach(function (g, gi) {
          var forzata = /[\p{L}]-+[\p{L}]/u.test(g);
          var sy = forzata ? g.split(/-+/).filter(Boolean) : sillabe(g);
          sy.forEach(function (s, k) {
            var o = { t: s, ws: k === 0, we: k === sy.length - 1, ls: false, le: false, tieni: 0, fissa: forzata, die: forzata ? null : dieresi(s) };
            o.vs = o.ws && cominciaVocale(s); o.ve = o.we && finisceVocale(s);
            if (gi > 0 && k === 0 && unite.length) {
              // due parole unite a mano: l'ultima sillaba della prima e la prima della seconda stanno su una nota
              var p = unite[unite.length - 1];
              p.t += ELI + s; p.we = o.we; p.ve = o.ve; p.fissa = true; p.die = null; p.unita = true;
              return;
            }
            unite.push(o);
          });
        });
        unite.forEach(function (o) { out.push(o); });
      });
      if (out.length > primaDiRiga) { out[primaDiRiga].ls = true; out[out.length - 1].le = true; }
    });
    return out;
  }

  /* Posa le sillabe S sulle note N. N: [{ pausa: c'è una pausa prima, slur: sotto una legatura di portamento (non la prima
   * nota), dur: durata in quarti, confine: dopo questa nota finisce una parte (doppia stanghetta, ritornello, CORO, fine) }].
   * Ritorna { note: [per ogni nota null | { t, tipo: 'uno'|'eli'|'die1'|'die2'|'mel', ws, we }], usate, elisioni, tenute, costo }
   * oppure null se il testo è più lungo delle note. Stesse regole usate per l'innario: una sillaba per nota, due vocali
   * vicine di parole diverse possono stare su una nota (elisione), un dittongo può valere due note, una sillaba può
   * durare più note (di preferenza sotto una legatura di portamento); le pause cadono tra le parole e tra i versi.
   *
   * Con opz.guida le note sono quelle su cui si canta la prima strofa e ognuna dice che cosa ha lì la prima strofa:
   * g: 's' una sillaba, 'm' niente (la sillaba di prima dura ancora); ga: quanto è probabile che qui cominci un verso
   * (1 dopo una pausa, un respiro o una corona, meno dopo un segno di punteggiatura della prima strofa, 0 altrimenti).
   * Il testo deve riempire tutte le note: una sillaba dove la prima strofa ne ha una, unendo le vocali vicine o dividendo
   * un dittongo quando il numero delle sillabe non torna; se proprio il verso ha una sillaba in più, due sillabe stanno
   * sulla stessa nota (tipo 'uni'). Il risultato ha in più forzature: quante volte non si è potuta seguire la prima. */
  function posa(S, N, opz) {
    var m = S.length, k = N.length, INF = 1e9, G = !!(opz && opz.guida);
    if (!m || !k) return null;
    function prova(costoEli, fineLibera) {
      var dp = [], bk = [], i, j;
      for (i = 0; i <= m; i++) { dp.push(new Array(k + 1).fill(INF)); bk.push(new Array(k + 1).fill(null)); }
      dp[0][0] = 0;
      function pen(i, j, ult) {
        var c = 0, s = S[i], n = N[j], f = G ? 0.4 : 1;                 // con la guida le pause contano meno
        if (n.pausa && !s.ws) c += 3 * f;                               // parola spezzata da una pausa
        if (s.ls && n.pausa) c -= 0.6 * f;                              // verso nuovo dopo una pausa: bene
        if (n.pausa && !s.ls && i > 0 && !/[,.;:!?\u2026\u00bb\u201d"]$/.test(S[i - 1].t)) c += 1.2 * f;
        if (s.ls && i > 0 && !n.pausa && j > 0 && N[j - 1].dur < 1) c += 0.4 * f;
        if (n.slur && n.g !== 's') c += 4;                              // sotto una legatura di portamento: niente sillaba nuova
        if (S[ult].le && j + 1 < k && !N[j + 1].pausa && n.dur < 1) c += 0.5 * f;
        if (G) {
          if (n.g !== 's') c += 2.4;                                    // una sillaba dove la prima strofa non ne ha
          if (i > 0) {
            if (s.ls) c += n.ga > 0 ? -n.ga : 0.3;                      // il verso comincia dove comincia una frase della musica
            else if (n.ga >= 0.8) c += 0.25;
          }
        }
        return c;
      }
      function tenute(e, j) {
        // note in più chieste a mano dopo la sillaba e: ritorna quante, o -1 se non ci stanno
        var t = S[e].tieni || 0; return j + t <= k ? t : -1;
      }
      function metti(i2, j2, c, da) { if (j2 <= k && c < dp[i2][j2]) { dp[i2][j2] = c; bk[i2][j2] = da; } }
      for (i = 0; i <= m; i++) {
        for (j = 0; j < k; j++) {
          var c0 = dp[i][j]; if (c0 >= INF) continue;
          var t;
          if (i < m) {
            t = tenute(i, j + 1);
            if (t >= 0) metti(i + 1, j + 1 + t, c0 + pen(i, j, i), [i, j, 'uno', t]);
          }
          for (var g = 2; g <= 3; g++) {
            if (i + g > m) break;
            var si = true;
            for (var q = 0; q < g - 1; q++) {
              var x = S[i + q], y = S[i + q + 1];
              if (!(x.we && x.ve && y.ws && y.vs) || x.fissa || y.fissa || x.tieni) { si = false; break; }
            }
            if (!si) break;
            var extra = 0;
            for (q = 0; q < g - 1; q++) if (S[i + q].le) extra += 1.8;      // tra un verso e l'altro di solito non si unisce
            t = tenute(i + g - 1, j + 1);
            if (t >= 0) metti(i + g, j + 1 + t, c0 + costoEli * (g - 1) + pen(i, j, i + g - 1) + extra, [i, j, 'eli', t]);
          }
          if (G && i + 2 <= m && !S[i].tieni && !(S[i].we && S[i].ve && S[i + 1].ws && S[i + 1].vs)) {
            // il verso ha una sillaba in più della prima strofa: due sillabe sulla stessa nota (meglio se lunga)
            metti(i + 2, j + 1, c0 + 1.3 + (S[i].le ? 1.8 : 0) + (N[j].dur >= 1 ? 0 : 0.3) + pen(i, j, i + 1), [i, j, 'uni', 0]);
          }
          if (i < m && j + 1 < k && S[i].die && !S[i].tieni) {
            metti(i + 1, j + 2, c0 + 1.6 + pen(i, j, i) + (N[j + 1].pausa ? 3 : 0) + (N[j + 1].slur ? -1 : 0) + (G ? (N[j + 1].g === 's' ? -0.9 : 2.4) : 0), [i, j, 'die', 0]);
          }
          if (i > 0) metti(i, j + 1, c0 + (G ? (N[j].g === 's' ? 2.8 : 0) + (S[i - 1].we ? 0 : 0.3) : (N[j].slur ? 0 : (N[j].pausa ? 6 : 2.2)) + (S[i - 1].we ? 0 : 0.6)), [i, j, 'mel', 0]);
        }
      }
      // dove finire: alla fine di una parte dello spartito, oppure (fine libera) dove costa meno
      var best = null;
      for (j = 1; j <= k; j++) {
        if (dp[m][j] >= INF) continue;
        if (!fineLibera && !(j === k || N[j - 1].confine)) continue;
        // la parte deve finire qui davvero: le note tenute dopo l'ultima sillaba fino al confine sono già nel conto
        var c = dp[m][j];
        if (!best || c < best.c - 1e-9) best = { c: c, j: j };
      }
      if (!best) return null;
      var res = new Array(k).fill(null), el = 0, ten = 0;
      i = m; j = best.j;
      while (i > 0 || j > 0) {
        var b = bk[i][j]; if (!b) break;
        var pi = b[0], pj = b[1], tipo = b[2], tn = b[3], z;
        if (tipo === 'uno') { res[pj] = { tipo: 'uno', a: pi, b: pi }; }
        else if (tipo === 'eli') { res[pj] = { tipo: 'eli', a: pi, b: i - 1 }; el += i - 1 - pi; }
        else if (tipo === 'uni') { res[pj] = { tipo: 'uni', a: pi, b: i - 1 }; }
        else if (tipo === 'die') { res[pj] = { tipo: 'die1', a: pi, b: pi }; res[pj + 1] = { tipo: 'die2', a: pi, b: pi }; }
        else { res[pj] = { tipo: 'mel', a: pi - 1, b: pi - 1 }; ten++; }
        for (z = 1; z <= tn; z++) { res[pj + z] = { tipo: 'mel', a: i - 1, b: i - 1 }; ten++; }
        i = pi; j = pj;
      }
      return { c: best.c, j: best.j, res: res, el: el, ten: ten };
    }
    var r;
    if (G) {
      // con la guida: il testo sta esattamente sulle note della prima strofa; unire due vocali costa poco
      r = prova(0.35, false);
      if (!r) return null;
    } else {
      // 1) il testo riempie una parte dello spartito (fino a una doppia stanghetta, a un ritornello, al CORO o alla fine)
      r = prova(0.9, false);
      // 2) altrimenti si va avanti una sillaba per nota, unendo le vocali vicine come si fa di solito cantando
      if (!r || (r.c / m > 0.45 && r.c > 3)) { var r2 = prova(-0.3, true); if (r2) r = r2; }
      if (!r) return null;
    }
    var forz = 0;
    var note = r.res.map(function (x, j) {
      if (!x) return null;
      var a = S[x.a], b = S[x.b], t, ws = a.ws, we = b.we;
      if (G) forz += x.tipo === 'mel' ? (N[j].g === 's' ? 1 : 0) : (N[j].g !== 's' || x.tipo === 'uni' ? 1 : (x.tipo === 'die2' ? 0.5 : 0));
      if (x.tipo === 'mel') return { tipo: 'mel' };
      if (x.tipo === 'eli' || x.tipo === 'uni') { t = ''; for (var q = x.a; q <= x.b; q++) t += (q > x.a ? ELI : '') + S[q].t; }
      else if (x.tipo === 'die1') { t = a.die[0]; we = false; }
      else if (x.tipo === 'die2') { t = a.die[1]; ws = false; }
      else t = a.t;
      return { tipo: x.tipo, t: t, ws: ws, we: we, ls: x.tipo !== 'die2' && a.ls, le: x.tipo !== 'die1' && b.le };
    });
    return { note: note, usate: r.j, elisioni: r.el, tenute: r.ten, costo: r.c, forzature: forz };
  }

  var api = { sillabe: sillabe, dieresi: dieresi, testo: testo, posa: posa, ELI: ELI };
  if (typeof window !== 'undefined') window.Sillabe = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
