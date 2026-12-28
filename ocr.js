/* Da foto (testo riconosciuto con posizioni) a canto ChordPro.
   Ingresso: {width, height, lines:[{w:[{t,x0,y0,x1,y1}]}]}
   Ogni parola può avere anche f (il carattere: solo nei PDF che contengono testo) e c (fiducia da 0 a 100: solo dal
   riconoscimento ottico del PC). Senza f le parole vengono da una foto o da un PDF fatto di immagini: in quel caso
   (OTTICO) si tollerano gli errori di lettura; con i PDF che contengono testo le regole restano quelle di sempre. */
(function (global) {
  'use strict';
  var ROOT = '(?:Do|Re|Mi|Fa|Sol|La|Si|[A-H])';
  var QUAL = "(?:m|min|maj|M|dim|aug|sus|add|°|\\+|-|\\d|#|b|\\*)*";
  var CHORD = new RegExp('^' + ROOT + '[#b]?' + QUAL + '(?:/' + ROOT + '[#b]?(?:m|-|\\d)*)?$');
  var LONE = /^\d+\+?$/;
  var SUFFIX = /^(sus|dim|aug|add|maj)\d*$|^[#b]-?\d*$/;
  var ANNOT = /^(xrip|rip|fin|fine|bis|x\d|\d+x|finale|xalz|alz|x|in|per|volte|strum\.?|:|-|\||\|\|)$/i;
  var LABEL = /^\(?(int|intr|intro|strum|finale|fin|fine|pass|passaggio)\.?:?$/i;
  var LABELS = { int: 'Intro', intr: 'Intro', intro: 'Intro', strum: 'Strumentale', finale: 'Finale', fin: 'Finale', fine: 'Finale', pass: 'Passaggio', passaggio: 'Passaggio' };
  var VOW = /[aeiouàèéìòóùAEIOUÀÈÉÌÒÓÙ]/;
  var NOTA_SOLA = new RegExp('^' + ROOT + '[#b]?$');
  var SEMI = { Do: 0, Re: 2, Mi: 4, Fa: 5, Sol: 7, La: 9, Si: 11, C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11, H: 11 };
  var OTTICO = false;
  // riconoscimento ottico di un documento scritto con le note italiane (DO RE MI): lì le lettere A-H non sono accordi
  var SOLO_ITA = false;
  var ITALIANA = /^(?:Do|Re|Mi|Fa|Sol|La|Si)/;
  function inglese(tok) {
    var parti = splitSeq(tok) || [tok];
    return parti.some(function (p) { return CHORD.test(p) && !ITALIANA.test(p); });
  }

  function fixTok(t) {
    // correzioni tipiche del riconoscimento: SOL -> Sol, So1 -> Sol, 0 -> o
    t = t.replace(/[–—‐‑−]/g, '-').replace(/\|/g, ' ');
    t = t.replace(/(^|[\/(\[])(DO|RE|MI|FA|SOL|LA|SI)(?=$|[^A-Za-z]|[bm](?![A-Za-z]))/g, function (m, a, r) { return a + r[0] + r.slice(1).toLowerCase(); });
    t = t.replace(/^((?:Do|Re|Mi|Fa|Sol|La|Si)[#b]?-?)(\d)\/(\d)$/, '$1$2 $1$3'); // Sol4/7 -> Sol4 Sol7
    if (/^(?:Do|Re|Mi|Fa|Sol|La|Si)\S*[\/.]$/.test(t)) t = t.slice(0, -1);
    t = t.replace(/^So1/, 'Sol').replace(/^S0l/, 'Sol').replace(/^D0/, 'Do').replace(/^5ol/, 'Sol').replace(/^5i/, 'Si');
    t = t.replace(/^(.*[A-Za-z#\-])\/(\d+\+?)$/, '$1$2'); // Re/7 -> Re7
    return t;
  }
  function splitSeq(t) {
    var parts = [], rest = t;
    var re = new RegExp('^' + ROOT + '[#b]?' + "(?:m|min|maj|dim|aug|sus|add|°|\\+|-|\\d|#|b|\\*)*" + '(?:/' + ROOT + '[#b]?)?');
    while (rest) {
      var m = re.exec(rest);
      if (!m || !m[0]) return null;
      parts.push(m[0]); rest = rest.slice(m[0].length);
    }
    return parts.length > 1 ? parts : null;
  }
  function semitono(c) {
    var m = /^(Do|Re|Mi|Fa|Sol|La|Si|[A-H])([#b]?)/.exec(c);
    if (!m) return null;
    return (SEMI[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12) % 12;
  }

  // ---------- accordi letti male dal riconoscimento ottico ----------
  // le note scritte in maiuscolo, con gli scambi di lettere più comuni (1A = LA, S0L = SOL, Ml = MI...)
  var RADICI = [['SOL', 'Sol'], ['S0L', 'Sol'], ['SO1', 'Sol'], ['SO!', 'Sol'], ['SOI', 'Sol'], ['5OL', 'Sol'], ['DO', 'Do'], ['D0', 'Do'], ['RE', 'Re'], ['MI', 'Mi'], ['M1', 'Mi'], ['ML', 'Mi'], ['M!', 'Mi'],
    ['FA', 'Fa'], ['LA', 'La'], ['1A', 'La'], ['IA', 'La'], ['!A', 'La'], ['SI', 'Si'], ['S1', 'Si'], ['S!', 'Si'], ['5I', 'Si']];
  // quello che il riconoscimento mette al posto del diesis
  var DIESIS = ['H#', 'F#', 'FT', 'TT', 'IT', 'F', 'R', 'H', 'E'];
  function notaDa(U, i) {
    if (U[i] && U[i] === U[i + 1] && 'SMLDRF'.indexOf(U[i]) >= 0) i++;                 // lettera raddoppiata: SSOL
    var r = null, k;
    for (k = 0; k < RADICI.length; k++) if (U.substr(i, RADICI[k][0].length) === RADICI[k][0]) { r = RADICI[k]; break; }
    if (!r) return null;
    var j = i + r[0].length, nome = r[1];
    if ((nome === 'Mi' || nome === 'Si') && U[j] === 'I' && U[j + 1] !== 'A') j++;      // MII- -> MI-
    if (U[j] === 'B') return [nome + 'b', j + 1];
    if (U[j] === '#') {
      j++;
      while (U[j] === '!' || U[j] === '"' || (U[j] === 'T' && /^(?:$|[-\d\/])/.test(U.slice(j + 1)))) j++;
      return [nome + '#', j];
    }
    if (nome !== 'Mi' && nome !== 'Si') {
      for (k = 0; k < DIESIS.length; k++) {
        var d = DIESIS[k];
        if (U.substr(j, d.length) !== d) continue;
        var poi = U.slice(j + d.length);
        // una lettera al posto del diesis vale solo se dopo l'accordo finisce o continua con un segno da accordo
        if (d === 'E' ? poi[0] === '-' : /^(?:$|[-\d\/+])/.test(poi)) return [nome + '#', j + d.length];
      }
    }
    return [nome, j];
  }
  function accordoDa(U, i, maiuscolo) {
    var n = notaDa(U, i);
    if (!n) return null;
    var c = n[0], j = n[1], q = '', m;
    for (;;) {
      var resto = U.slice(j);
      if ((m = /^(MIN|MAJ|DIM|AUG|SUS|ADD)/.exec(resto))) { q += m[1].toLowerCase(); j += m[1].length; continue; }
      if (resto[0] === 'M' && !/^M[I1L!]/.test(resto)) { q += 'm'; j++; continue; }
      if (/^[-+\d°*]/.test(resto)) { if (!(resto[0] === '-' && q.slice(-1) === '-')) q += resto[0]; j++; continue; }
      if (/^(?:LL|II|IL|LI|L1|1L|I1|1I)(?:$|\/)/.test(resto)) { q += '11'; j += 2; continue; }      // Lall -> La11
      break;
    }
    if (!q && j === U.length - 1) {
      if (U[j] === 'T') { q = '+'; j++; }                                // MIt -> MI+
      else if (U[j] === 'A' && maiuscolo) { q = '4'; j++; }              // MIA -> MI4
    }
    c += q;
    if (U[j] === '/') {
      if (j + 1 === U.length) j++;
      else {
        var b = notaDa(U, j + 1);
        if (!b) return null;
        c += '/' + b[0]; j = b[1];
        while (U[j] && /[-\d]/.test(U[j])) { c += U[j]; j++; }
      }
    }
    return [c, j];
  }
  // prova a leggere come accordo (o accordi attaccati) un pezzo che non lo sembra: {c:[accordi], forte}
  // forte = scritto con almeno una maiuscola o una cifra (una parola tutta minuscola può essere testo: "la", "mi", "sol")
  function ripara(tok) {
    var s = tok.replace(/^[^A-Za-z0-9#]+/, '').replace(/[^A-Za-z0-9#+\-°*]+$/, '');
    if (!s || s.length > 14) return null;
    var maiusc = /[A-Z0-9]/.test(s), minusc = /[a-z]/.test(s);
    var f = fixTok(s);
    if (CHORD.test(f) && !(SOLO_ITA && inglese(f))) return { c: [f], forte: true };
    var U = s.toUpperCase(), i = 0, out = [];
    while (i < U.length) {
      var a = accordoDa(U, i, !minusc);
      if (!a || a[1] <= i) return null;
      out.push(a[0]); i = a[1];
    }
    // più accordi attaccati (LASOL, SI-LASOL): solo se scritti in maiuscolo o con segni da accordo
    if (out.length > 1 && (!maiusc || (minusc && !/[#\-\d\/+]/.test(s)))) return null;
    return { c: out, forte: maiusc };
  }
  // un pezzo che in una riga di accordi si può buttare: segni, parole lette con poca fiducia, una lettera sola
  function rumore(tok, w) {
    if (!/[A-Za-zÀ-ÿ0-9]/.test(tok)) return true;
    if (w.c !== undefined && w.c < 60) return true;
    return /^[a-zà-ÿ]$/.test(tok);
  }
  function sembraParola(tok, w) {
    return /^[A-Za-zÀ-ÿ]{3,}$/.test(tok) && VOW.test(tok) && (w.c === undefined || w.c >= 30);
  }
  function contaSicuri(words) {
    var n = 0;
    words.forEach(function (w) {
      w.t.replace(/[{}\[\]()|]/g, ' ').split(/\s+/).filter(Boolean).forEach(function (p) {
        var tok = fixTok(p);
        if (SOLO_ITA && inglese(tok)) return;
        if (CHORD.test(tok) || splitSeq(tok)) { n++; return; }
        var parti = tok.split('/');
        if (parti.length > 1 && parti.every(function (x) { return CHORD.test(x); })) { n++; return; }
        var r = ripara(p);
        if (r && r.forte) n++;
      });
    });
    return n;
  }
  // "(X)" dopo un accordo: è il basso (scritto attaccato, oppure terza o quinta dell'accordo) o un accordo alternativo
  // (un'altra tonalità: stessa distanza per tutti, oppure scritto con il modo: "(SOL-)", "(DO4)")
  function coppieParentesi(chords) {
    var coppie = [];
    for (var i = 1; i < chords.length; i++) {
      var p = chords[i], q = chords[i - 1];
      if (!p.par || q.par || !CHORD.test(q.c)) continue;
      var dentro = p.c.slice(1, -1);
      coppie.push({ i: i, d: (semitono(dentro) - semitono(q.c) + 12) % 12, att: p.att, nota: NOTA_SOLA.test(dentro), minore: /^(?:Do|Re|Mi|Fa|Sol|La|Si|[A-H])[#b]?(?:-|m(?!aj))/.test(q.c), basso: q.c.indexOf('/') >= 0 });
    }
    return coppie;
  }
  // il canto scrive tra parentesi gli accordi di un'altra tonalità? (c'è il modo: "(SOL-)", oppure quasi sempre la stessa distanza)
  function altraTonalita(righe) {
    var tutte = [], modo = false;
    righe.forEach(function (chords) {
      chords.forEach(function (c) { if (c.par && !NOTA_SOLA.test(c.c.slice(1, -1))) modo = true; });
      tutte = tutte.concat(coppieParentesi(chords));
    });
    if (modo) return true;
    var conta = {};
    tutte.forEach(function (c) { conta[c.d] = (conta[c.d] || 0) + 1; });
    return [1, 2, 10, 11].some(function (d) { return (conta[d] || 0) >= 3 && conta[d] >= tutte.length * 0.7; });
  }
  function sistemaParentesi(chords, altra) {
    if (altra) return;
    var coppie = coppieParentesi(chords);
    for (var i = coppie.length - 1; i >= 0; i--) {
      var c = coppie[i];
      if (!c.nota || c.basso) continue;
      if (c.att || c.d === 7 || (c.d === 4 && !c.minore) || (c.d === 3 && c.minore)) { chords[c.i - 1].c += '/' + chords[c.i].c.slice(1, -1); chords.splice(c.i, 1); }
    }
  }

  // riga di accordi? restituisce {chords:[{x,c}], notes:[]} oppure null
  function parseChordRow(words) {
    var r = rigaAccordi(words, false);
    if (r || !OTTICO) return r;
    return rigaAccordi(words, true);
  }
  // riconoscimento ottico: "FA/LA" letto come "F" + "A/LA" si riattacca
  function unisciFA(words) {
    var out = [];
    for (var i = 0; i < words.length; i++) {
      var a = words[i], b = words[i + 1];
      if (b && a.t === 'F' && /^A(?:$|[#b\-\/\d+])/.test(b.t) && b.x0 - a.x1 < (a.y1 - a.y0) * 0.6) {
        out.push({ t: 'F' + b.t, x0: a.x0, y0: Math.min(a.y0, b.y0), x1: b.x1, y1: Math.max(a.y1, b.y1), c: b.c }); i++;
      } else out.push(a);
    }
    return out;
  }
  // toll: (solo riconoscimento ottico) ripara gli accordi letti male e butta il rumore, se il resto della riga è di accordi
  function rigaAccordi(words, toll) {
    var chords = [], notes = [], group = null, nReal = 0, slash = false, lastSuf = false;
    var gx = 0, gAtt = false, barre = 0, deboli = false, nParole = 0, corte = 0;
    if (OTTICO) words = unisciFA(words);
    if (OTTICO) words.forEach(function (w) { if (w.t === '/') barre++; });
    if (toll) deboli = contaSicuri(words) >= 2;
    for (var i = 0; i < words.length; i++) {
      var w = words[i], aperte = 0, nPrima = chords.length;
      var testo = OTTICO ? w.t.replace(/\{/g, '(').replace(/\}/g, ')') : w.t;
      var toks = fixTok(testo).replace(/\[/g, '(').replace(/\]/g, ')').replace(/\(/g, ' ( ').replace(/\)/g, ' ) ').split(/\s+/).filter(Boolean);
      for (var k = 0; k < toks.length; k++) {
        var tok = toks[k];
        if (tok === '/') {
          // nel riconoscimento ottico più barre staccate separano gli accordi ("RE / LA / MI"): non indicano il basso
          if (OTTICO && barre >= 2 && toks.length === 1) continue;
          slash = true; continue;
        }
        if (slash && chords.length && CHORD.test(tok)) { var b0 = chords[chords.length - 1].c.split('/')[0]; chords[chords.length - 1].c = b0 + '/' + tok; slash = false; nReal++; continue; }
        slash = false;
        if (group === null && chords.length && SUFFIX.test(tok)) {
          // riconoscimento ottico: un "dim" lontano dall'accordo è il resto di un accordo non letto, non si attacca a quello prima
          var ps = chords[chords.length - 1];
          if (OTTICO && k === 0 && ps.fine !== undefined && w.x0 - ps.fine > (w.y1 - w.y0) * 1.5) continue;
          ps.c += tok; lastSuf = true; continue;
        }
        if (group === null && lastSuf && LONE.test(tok)) { chords[chords.length - 1].c += tok; continue; }
        lastSuf = false;
        if (tok === '(') {
          // dove comincia la parentesi dentro la parola, e se è attaccata all'accordo che la precede
          var pos = -1, vista = 0;
          for (var z = 0; z < testo.length; z++) if (testo[z] === '(' || testo[z] === '[') { if (vista === aperte) { pos = z; break; } vista++; }
          aperte++;
          gx = w.x0 + (pos > 0 ? pos / Math.max(1, testo.length) * (w.x1 - w.x0) : 0);
          gAtt = pos > 0;
          group = []; continue;
        }
        if (tok === ')') {
          if (group && group.length) {
            var tuttiAccordi = !group.bad && group.every(function (g) { return CHORD.test(g); });
            if (OTTICO && tuttiAccordi) {
              // riconoscimento ottico: gli accordi tra parentesi restano accordi, con la parentesi (basso o alternativa: si decide dopo)
              var passo = (w.x1 - w.x0) / Math.max(1, testo.length), sp = 0;
              group.forEach(function (g, n) { chords.push({ x: gx + sp * passo, c: '(' + g + ')', par: true, att: gAtt && n === 0 }); sp += g.length + 1; });
            } else if (group.bad || !(tuttiAccordi && chords.length)) notes.push('(' + group.join(' ') + ')');
          }
          group = null; continue;
        }
        if (SOLO_ITA && inglese(tok)) {
          // non è un accordo: la riga non è di soli accordi; se il resto lo è, questo pezzo si butta
          if (!toll) return null;
          if (group !== null) continue;
          if (/^[A-Za-z][.,;:]?$/.test(tok) && deboli) continue;
          corte++; continue;
        }
        if (group !== null) {
          if (!CHORD.test(tok) && !ANNOT.test(tok) && !LONE.test(tok)) {
            if (toll) {
              var rg = ripara(tok);
              if (rg && rg.c.length === 1 && (rg.forte || deboli)) { group.push(rg.c[0]); continue; }
              if (rumore(tok, w)) { if (sembraParola(tok, w)) nParole++; continue; }
            }
            group.bad = true;
          }
          group.push(tok); continue;
        }
        if (tok[0] === '/' && CHORD.test('C' + tok)) {
          var ult = chords.length ? chords[chords.length - 1] : null;
          // riconoscimento ottico: "MI /SOL#" scritto vicino è un accordo solo, con il basso
          if (OTTICO && ult && !ult.par && k === 0 && CHORD.test(ult.c) && ult.c.indexOf('/') < 0 && ult.fine !== undefined && w.x0 - ult.fine < (w.y1 - w.y0) * 1.2) { ult.c += tok; ult.fine = w.x1; nReal++; continue; }
          chords.push({ x: w.x0, c: (ult && !ult.par ? ult.c.split('/')[0] : '') + tok }); nReal++; continue;
        }
        if ((tok.split('/').length > 2 || (OTTICO && tok.split('/').length === 2 && !CHORD.test(tok))) && tok.split('/').every(function (x) { return CHORD.test(x); })) {
          var parts = tok.split('/'), st2 = (w.x1 - w.x0) / Math.max(1, tok.length), o2 = 0;
          parts.forEach(function (c) { chords.push({ x: w.x0 + o2 * st2, c: c }); o2 += c.length + 1; nReal++; });
          continue;
        }
        var seq = splitSeq(tok);
        if (seq) {
          var step = (w.x1 - w.x0) / Math.max(1, tok.length), off = 0;
          seq.forEach(function (c) { chords.push({ x: w.x0 + off * step, c: c }); off += c.length; nReal++; });
          continue;
        }
        if (CHORD.test(tok)) { chords.push({ x: w.x0, c: tok }); nReal++; continue; }
        if (OTTICO && LONE.test(tok) && k === 0 && chords.length && parseInt(tok, 10) <= 13) {
          // riconoscimento ottico: "SOL 7" scritto vicino è un accordo solo
          var pr = chords[chords.length - 1];
          if (!pr.par && CHORD.test(pr.c) && !/[\d\/]/.test(pr.c) && pr.fine !== undefined && w.x0 - pr.fine < (w.y1 - w.y0) * 1.0) { pr.c += tok; pr.fine = w.x1; continue; }
        }
        if (LONE.test(tok) && !(OTTICO && parseInt(tok, 10) > 13)) { chords.push({ x: w.x0, c: tok }); continue; }
        if (ANNOT.test(tok.replace(/:$/, ''))) { notes.push(tok); continue; }
        if (OTTICO && tok === '+' && chords.length && !chords[chords.length - 1].par) { chords[chords.length - 1].c += '+'; continue; }
        if (toll) {
          var rp = ripara(tok);
          if (rp && (rp.forte || deboli)) {
            var st3 = (w.x1 - w.x0) / Math.max(1, tok.length), o3 = 0;
            rp.c.forEach(function (c) { chords.push({ x: w.x0 + o3 * st3, c: c }); o3 += c.length; nReal++; });
            continue;
          }
          if (rumore(tok, w)) { if (sembraParola(tok, w)) nParole++; continue; }
          // una parolina letta bene ma senza senso tra molti accordi sicuri ("MI RE SE LA MI4"): si butta
          if (/^[A-Za-zÀ-ÿ][.,;:]?$/.test(tok) && deboli) continue;
          if (/^[A-Za-zÀ-ÿ]{1,3}[.,;:]?$/.test(tok)) { corte++; continue; }
        }
        return null;
      }
      for (var y = nPrima; y < chords.length; y++) chords[y].fine = w.x1;
    }
    if (group && group.length) notes.push('(' + group.join(' '));
    if (!nReal && !(chords.length && chords.length === words.length && words.length <= 3 && chords.every(function (c) { return /^\d{1,2}\+?$/.test(c.c) && +c.c.replace('+', '') <= 13 && c.c !== '1'; }))) return null;
    // tra il rumore c'erano parole vere quanto gli accordi: è una riga di testo
    if (toll && nParole && nParole >= nReal) return null;
    if (toll && corte && nReal < corte * 3) return null;
    // un'unica parola tipo "La" o "Si" in mezzo al testo: accettiamo solo se la riga è corta
    return { chords: chords, notes: notes };
  }

  function sylStarts(word) {
    var c = [0];
    for (var k = 1; k < word.length - 1; k++) {
      var ch = word[k], nx = word[k + 1], pv = word[k - 1];
      if (/[a-zàèéìòóù]/i.test(ch) && !VOW.test(ch) && VOW.test(nx) && /[a-zàèéìòóù]/i.test(pv)) {
        if (/[lrh]/.test(ch) && !VOW.test(pv) && !/[lrmn]/.test(pv) && pv !== ch) { c.push(k - 1); continue; }
        if (/s/i.test(pv) && k - 2 >= 0 && VOW.test(word[k - 2])) { c.push(k - 1); continue; }
        c.push(k);
      }
    }
    var end = word.length;
    while (end > 0 && !/[a-zàèéìòóù]/i.test(word[end - 1])) end--;
    c.push(end); c.push(word.length);
    return c.filter(function (v, i, a) { return a.indexOf(v) === i; }).sort(function (a, b) { return a - b; });
  }

  function merge(chords, row) {
    var s = '', spans = [];
    row.w.forEach(function (w) { if (s) s += ' '; spans.push({ st: s.length, w: w }); s += w.t.replace(/\[/g, '(').replace(/\]/g, ')'); });
    var ins = [], tail = [];
    chords.forEach(function (ch) {
      var cx = ch.x, pos = null;
      for (var i = 0; i < spans.length; i++) {
        var sp = spans[i], w = sp.w, nxt = i + 1 < spans.length ? spans[i + 1].w.x0 : 1e9;
        if (i === 0 && cx < w.x0 - 3) { pos = 0; break; }
        if (cx < nxt - 2) {
          var len = w.t.length;
          if (cx <= w.x1) {
            var k = Math.max(0, Math.min(len, Math.floor((cx - w.x0) / Math.max(1, w.x1 - w.x0) * len + 0.35)));
            var cands = sylStarts(w.t);
            k = cands.reduce(function (best, v) { return Math.abs(v - k) < Math.abs(best - k) ? v : best; }, cands[0]);
            if (k >= len && i + 1 < spans.length) k = len + 1;
            pos = sp.st + k;
          } else if (i + 1 < spans.length) pos = sp.st + len + 1;
          else pos = -1;
          break;
        }
      }
      if (pos === null || pos === -1) tail.push(ch.c); else ins.push({ p: pos, c: ch.c });
    });
    ins.sort(function (a, b) { return a.p - b.p; });
    var out = '', last = 0;
    ins.forEach(function (x) { out += s.slice(last, x.p) + '[' + x.c + ']'; last = x.p; });
    out += s.slice(last);
    if (tail.length) out += ' ' + tail.map(function (c) { return '[' + c + ']'; }).join(' ');
    return out;
  }

  function median(a) { if (!a.length) return 0; var b = a.slice().sort(function (x, y) { return x - y; }); return b[Math.floor(b.length / 2)]; }

  function buildRows(lines) {
    // unisce le righe riconosciute che stanno alla stessa altezza
    var items = lines.map(function (l) {
      var w = l.w.slice().sort(function (a, b) { return a.x0 - b.x0; });
      var y0 = Math.min.apply(null, w.map(function (x) { return x.y0; })), y1 = Math.max.apply(null, w.map(function (x) { return x.y1; }));
      return { w: w, y0: y0, y1: y1, cy: (y0 + y1) / 2, h: y1 - y0, x0: w[0].x0, x1: w[w.length - 1].x1 };
    }).filter(function (r) { return r.w.length; });
    var h = median(items.map(function (r) { return r.h; })) || 20;
    items.sort(function (a, b) { return a.cy - b.cy; });
    var rows = [];
    items.forEach(function (it) {
      var r = null;
      for (var i = rows.length - 1; i >= 0 && i >= rows.length - 3; i--) {
        var c = rows[i];
        if (Math.abs(c.cy - it.cy) < h * 0.45 && (it.x0 > c.x1 - h * 0.35 || it.x1 < c.x0 + h * 0.35)) { r = c; break; }
      }
      if (r) {
        r.w = r.w.concat(it.w).sort(function (a, b) { return a.x0 - b.x0; });
        r.y0 = Math.min(r.y0, it.y0); r.y1 = Math.max(r.y1, it.y1); r.x0 = Math.min(r.x0, it.x0); r.x1 = Math.max(r.x1, it.x1);
      } else rows.push(it);
    });
    rows.forEach(function (r) {
      r.text = r.w.map(function (x) { return x.t; }).join(' ');
      var fc = {}; r.w.forEach(function (x) { if (x.f) fc[x.f] = (fc[x.f] || 0) + x.t.length; });
      r.font = Object.keys(fc).sort(function (a, b) { return fc[b] - fc[a]; })[0] || '';
    });
    return { rows: rows, h: h };
  }

  // riconoscimento ottico: toglie le righe e le parole che sono solo rumore (note a penna, macchie, bordi)
  function ripulisci(rows) {
    var out = [];
    rows.forEach(function (r) {
      if (parseChordRow(r.w)) { out.push(r); return; }
      var bene = r.w.filter(function (w) { return w.c === undefined || w.c >= 60; });
      if (!bene.length) {
        // nessuna parola letta bene: resta solo se è un'indicazione ("bis", "x2") o una riga lunga letta discretamente
        if (/^\(?\s*(bis|x\s?\d|\d\s?x|\d+\s*volte)\s*\)?$/i.test(r.text.trim())) { out.push(r); return; }
        if (r.w.length >= 4 && median(r.w.map(function (w) { return w.c; })) >= 45) out.push(r);
        return;
      }
      if (bene.length < r.w.length) {
        // pezzetti letti male in testa o in coda a una riga buona, e segni senza lettere
        var w = r.w.filter(function (x) { return !(x.c !== undefined && x.c < 40 && !/[A-Za-zÀ-ÿ0-9]/.test(x.t)); });
        var corto = function (x) { return x.c !== undefined && x.c < 50 && x.t.replace(/[^A-Za-zÀ-ÿ0-9]/g, '').length <= 2; };
        while (w.length > 1 && corto(w[w.length - 1])) w.pop();
        while (w.length > 1 && corto(w[0])) w.shift();
        if (w.length !== r.w.length) {
          r.w = w; r.text = w.map(function (x) { return x.t; }).join(' ');
          r.x0 = w[0].x0; r.x1 = w[w.length - 1].x1;
        }
      }
      // "... parole.      FINALE LA-": l'indicazione con gli accordi scritta di fianco diventa una riga a parte
      var hr = r.y1 - r.y0;
      for (var j = 2; j + 1 < r.w.length; j++) {
        if (!LABEL.test(r.w[j].t) || r.w[j].x0 - r.w[j - 1].x1 < hr * 2 || !parseChordRow(r.w.slice(j + 1))) continue;
        var dx = r.w.slice(j), sx = r.w.slice(0, j);
        out.push({ w: sx, y0: r.y0, y1: r.y1, cy: r.cy, h: r.h, x0: sx[0].x0, x1: sx[sx.length - 1].x1, text: sx.map(function (x) { return x.t; }).join(' '), font: '' });
        r = { w: dx, y0: r.y0, y1: r.y1, cy: r.cy, h: r.h, x0: dx[0].x0, x1: dx[dx.length - 1].x1, text: dx.map(function (x) { return x.t; }).join(' '), font: '' };
        break;
      }
      out.push(r);
    });
    return out;
  }

  function splitColumns(data) {
    var words = [];
    data.lines.forEach(function (l) { l.w.forEach(function (w) { words.push(w); }); });
    if (words.length < 20) return [data.lines];
    var W = data.width || Math.max.apply(null, words.map(function (w) { return w.x1; }));
    var xs = [], covs = [];
    for (var x = W * 0.25; x <= W * 0.75; x += W / 300) {
      xs.push(x); covs.push(words.filter(function (w) { return w.x0 < x && w.x1 > x; }).length);
    }
    var minC = Math.min.apply(null, covs), run = null, bestRun = null;
    for (var q = 0; q <= covs.length; q++) {
      if (q < covs.length && covs[q] === minC) { if (!run) run = { a: q, b: q }; else run.b = q; }
      else if (run) { if (!bestRun || run.b - run.a > bestRun.b - bestRun.a) bestRun = run; run = null; }
    }
    var best = { x: xs[Math.round((bestRun.a + bestRun.b) / 2)], c: minC };
    var left = words.filter(function (w) { return w.x1 <= best.x; }).length, right = words.length - left;
    if (best.c > Math.max(1, words.length * 0.02) || left < words.length * 0.2 || right < words.length * 0.2) return [data.lines];
    var cols = [[], []];
    data.lines.forEach(function (l) {
      var a = l.w.filter(function (w) { return (w.x0 + w.x1) / 2 < best.x; }), b = l.w.filter(function (w) { return (w.x0 + w.x1) / 2 >= best.x; });
      if (OTTICO && a.length && b.length) {
        // riconoscimento ottico: una riga che attraversa il centro senza staccarsi (il titolo sopra due colonne) non si spezza
        var fineA = Math.max.apply(null, a.map(function (w) { return w.x1; })), inizioB = Math.min.apply(null, b.map(function (w) { return w.x0; }));
        var alt = Math.max.apply(null, l.w.map(function (w) { return w.y1; })) - Math.min.apply(null, l.w.map(function (w) { return w.y0; }));
        if (inizioB - fineA < alt * 1.2) { cols[0].push({ w: l.w }); return; }
      }
      if (a.length) cols[0].push({ w: a });
      if (b.length) cols[1].push({ w: b });
    });
    return cols;
  }

  var TITLE_RE = /^(?:[A-Z][A-Z\-]{0,4}\s+)?(\d{1,3})\s*(?:[.)]\s*|\s+)(\S.*)$/;
  // "DO 7 (SI) LA-": una nota seguita da un numero è una riga di accordi, non il titolo del canto 7
  var NOTA_NUM = /^(?:DO|RE|MI|FA|SOL|LA|SI)[#b\-]*\s+\d/;
  var ETICHETTA = /^\(?(CORO|RIT|RITORNELLO|BRIDGE|PONTE|FINALE|STROFA|INTRO|INTR|INT)\b/i;
  function ocrToSongs(data) {
    var pages = data.pages || [data];
    var seq = [];
    var fontChars = {};
    OTTICO = !pages.some(function (pg) { return pg && pg.lines && pg.lines.some(function (l) { return l.w.some(function (w) { return !!w.f; }); }); });
    // righe ripetute in alto o in basso su molte pagine (intestazioni, piè di pagina)
    var norm = function (t) { return t.replace(/\d+/g, '#').replace(/\s+/g, ' ').trim().toLowerCase(); };
    var edgeCount = {}, nPages = 0;
    // testo "ombreggiato" ripetuto (es. RaccoltaRaccoltaRaccolta) delle copertine
    pages = pages.map(function (pg) {
      if (!pg || !pg.lines) return pg;
      var lines = pg.lines.map(function (l) { return { w: l.w.filter(function (w) { return !/^(.{2,}?)\1{2,}$/.test(w.t) && !(w.t.length > 16 && /([A-Za-zÀ-ÿ]{5,}).*\1/.test(w.t)); }) }; }).filter(function (l) { return l.w.length; });
      if (OTTICO) {
        lines.forEach(function (l) { l.w = l.w.map(function (w, i) { return pulisciParola(w, l.w[i + 1], i); }).filter(function (w) { return w.t; }); });
        lines = lines.filter(function (l) { return l.w.length; });
      }
      return { width: pg.width, height: pg.height, lines: lines };
    });
    SOLO_ITA = false;
    if (OTTICO) {
      var nIta = 0, nIng = 0;
      pages.forEach(function (pg) {
        if (!pg || !pg.lines) return;
        pg.lines.forEach(function (l) {
          l.w.forEach(function (w) {
            if (w.c !== undefined && w.c < 60) return;
            var t = w.t.replace(/[()\[\]]/g, ''), tok = fixTok(t);
            if (!CHORD.test(tok)) return;
            if (ITALIANA.test(tok)) { if (/^[A-Z]{2,3}(?![a-z])/.test(t) || /[#\-\d\/+]/.test(t)) nIta++; }
            else if (tok.length >= 2) nIng++;
          });
        });
      });
      SOLO_ITA = nIta >= 6 && nIng * 5 <= nIta;
    }
    pages.forEach(function (pg) {
      if (!pg || !pg.lines || !pg.lines.length || !pg.height) return;
      nPages++;
      var seen = {};
      buildRows(pg.lines).rows.forEach(function (r) {
        if (r.y1 < pg.height * 0.1 || r.y0 > pg.height * 0.88) { var k = norm(r.text); if (k.length > 3 && !seen[k]) { seen[k] = 1; edgeCount[k] = (edgeCount[k] || 0) + 1; } }
      });
    });
    var repeated = function (r, H) { return H && (r.y1 < H * 0.1 || r.y0 > H * 0.88) && nPages >= 4 && (edgeCount[norm(r.text)] || 0) >= Math.max(3, nPages * 0.3); };
    // riconoscimento ottico: in cima alla pagina una riga di accordi o un'introduzione non è un'intestazione
    var contenuto = function (r) { return OTTICO && (!!parseChordRow(r.w) || LABEL.test(r.w[0].t)); };
    pages.forEach(function (pg, pi) {
      if (!pg || !pg.lines || !pg.lines.length) return;
      var H = pg.height || 0;
      var allRows = buildRows(pg.lines).rows;
      if (OTTICO) allRows = ripulisci(allRows);
      var idxRows = allRows.filter(function (r) { return /\.{4,}|…\s*\d{1,3}$|[A-Za-zà-ÿ!?)”"]\s+\d{1,3}$/.test(r.text) && !parseChordRow(r.w); }).length;
      if (idxRows >= 6 && idxRows >= allRows.length * 0.3) return; // pagina dell'indice
      var numRows = allRows.filter(function (r) { return /(^|\s)\d{1,3}(?![.)\d])(\s|$)/.test(r.text); }).length;
      if (allRows.length >= 8 && numRows >= allRows.length * 0.4 && allRows.filter(function (r) { return parseChordRow(r.w); }).length < allRows.length * 0.1) return;
      var head = allRows.filter(function (r) { return r.y1 < H * 0.07 && !TITLE_RE.test(r.text) && !contenuto(r); }).map(function (r) { return r.text; }).join(' ').trim();
      var HL = head.replace(/[^A-Za-zÀ-ÿ]/g, '');
      if (HL.length > 3 && HL.replace(/[^A-ZÀ-Þ]/g, '').length >= HL.length * 0.8) seq.push({ category: head.charAt(0) + head.slice(1).toLowerCase() });
      else seq.push({ category: '' });
      var cols = splitColumns(pg);
      cols.forEach(function (c) {
        var r = buildRows(c);
        if (OTTICO) r.rows = ripulisci(r.rows);
        r.rows.forEach(function (row) {
          if (/^\s*[-–]?\s*\d{1,3}\s*[-–]?\s*$/.test(row.text) && (!H || row.y0 > H * 0.85 || row.y1 < H * 0.12 || !/^\d{1,2}\+?$/.test(row.text.trim()) || +row.text > 13)) return; // numero di pagina
          row.hh = r.h; row.pg = pi; row.H = H; row.W = pg.width || 0;
          if (repeated(row, H)) return;
          // intestazioni e piè di pagina: in alto senza numero di canto, o in fondo
          if (H && row.y1 < H * 0.07 && !TITLE_RE.test(row.text) && !contenuto(row)) { row.header = true; }
          else if (H && row.y0 > H * 0.955) return;
          seq.push(row);
          if (!row.header && row.font && !parseChordRow(row.w)) fontChars[row.font] = (fontChars[row.font] || 0) + row.text.length;
        });
        seq.push(null);
      });
    });
    var bodyFont = Object.keys(fontChars).sort(function (a, b) { return fontChars[b] - fontChars[a]; })[0] || '';
    var hasFonts = !!bodyFont;
    var songs = OTTICO ? dividiOttico(seq) : dividi(seq, bodyFont, hasFonts);
    return songs.map(function (s) { var o = buildSong(s); if (s.category) o.keywords = s.category; return o; })
      .filter(function (s) { return s.body.trim() || s.title; });
  }

  // riconoscimento ottico: una parola con gli scambi più comuni corretti (graffa al posto della parentesi,
  // "1" al posto di "I" davanti a una parola in minuscolo: “1 nostri cuori -> “I nostri cuori)
  function pulisciParola(w, dopo, i) {
    var t = w.t.trim().replace(/\{/g, '(').replace(/\}/g, ')');
    var m = /^([“"«‘'(]?)1$/.exec(t);
    if (m && dopo && /^[a-zà-ÿ]{2}/.test(dopo.t) && (i > 0 || m[1])) t = m[1] + 'I';
    if (t === w.t) return w;
    var n = { t: t, x0: w.x0, y0: w.y0, x1: w.x1, y1: w.y1 };
    if (w.c !== undefined) n.c = w.c;
    return n;
  }

  // divide in canti quando trova un titolo "12. TITOLO" (o con un carattere diverso dal testo)
  function dividi(seq, bodyFont, hasFonts) {
    var songs = [], cur = null, category = '', lastNum = 0;
    function isTitle(row) {
      var m = TITLE_RE.exec(row.text);
      if (!m) return null;
      if (NOTA_NUM.test(row.text) && parseChordRow(row.w)) return null;
      var letters = m[2].replace(/[^A-Za-zÀ-ÿ]/g, '');
      if (letters.length < 2) return null;
      var upper = letters.replace(/[^A-ZÀ-Þ]/g, '').length >= letters.length * 0.7;
      var otherFont = hasFonts && row.font && row.font !== bodyFont && !parseChordRow(row.w);
      if (!upper && !otherFont) return null;
      var n = parseInt(m[1], 10);
      // i numeri dei canti crescono: un "1." o "2." in mezzo al libro è il numero di una strofa
      var inOrder = lastNum === 0 || (n > lastNum && n <= lastNum + 40);
      if (!inOrder && !(upper && otherFont !== false && letters.length > 3)) return null;
      if (!inOrder && n <= 3 && lastNum > 10) return null;
      return { number: m[1], title: m[2] };
    }
    seq.forEach(function (row) {
      if (!row) { if (cur) cur.rows.push(null); return; }
      if (row.category !== undefined) { category = row.category; return; }
      if (row.header) return;
      var t = isTitle(row);
      if (t) { lastNum = Math.max(lastNum, parseInt(t.number, 10)); cur = { number: t.number, title: t.title, rows: [], category: category }; songs.push(cur); return; }
      if (!cur) { cur = { number: '', title: '', rows: [] }; songs.push(cur); }
      cur.rows.push(row);
    });
    return songs;
  }

  // riconoscimento ottico: i titoli si cercano in tutto il documento prima di dividere, così un numero letto male
  // ("46." al posto di "16.") o mancante non fa perdere i canti che seguono
  function dividiOttico(seq) {
    var cand = [], usata = {}, i;
    var testo = function (r) { return r && r.category === undefined && !r.header; };
    var alta = function (r) { return !!r.H && r.y0 < r.H * 0.22; };
    // la prossima riga vera della stessa pagina (saltando i cambi di colonna)
    var seguente = function (k) { for (var j = k + 1; j < seq.length; j++) { var r = seq[j]; if (r === null) continue; if (!testo(r) || r.pg !== seq[k].pg) return -1; return j; } return -1; };
    var primaDiTesto = {};   // per ogni pagina: c'è già stata una riga di testo (non accordi, non etichette)?
    for (i = 0; i < seq.length; i++) {
      var row = seq[i];
      if (!testo(row) || usata[i]) continue;
      if (parseChordRow(row.w) || ETICHETTA.test(row.text) || LABEL.test(row.w[0].t)) continue;
      var su = alta(row), prima = !primaDiTesto[row.pg];
      primaDiTesto[row.pg] = true;
      var m = NOTA_NUM.test(row.text) ? null : TITLE_RE.exec(row.text);
      if (m) {
        var letters = m[2].replace(/[^A-Za-zÀ-ÿ]/g, '');
        if (letters.length >= 2) {
          var upper = letters.replace(/[^A-ZÀ-Þ]/g, '').length >= letters.length * 0.7;
          if (upper) { cand.push({ i: i, n: parseInt(m[1], 10), title: m[2], forte: true, su: su }); continue; }
          // "45. Tu vivrai": minuscolo, ma in cima alla pagina e con il punto dopo il numero
          // (la prima riga di testo della pagina, oppure scritta più grande del resto, oppure al centro)
          var grande = row.y1 - row.y0 >= (row.hh || 20) * 1.2, centro = !!row.W && Math.abs((row.x0 + row.x1) / 2 - row.W / 2) < row.W * 0.15;
          // vero = ha proprio l'aspetto di un titolo (prima riga di testo, più grande, al centro, staccata da quello che segue):
          // vale anche se il numero è letto male ("21. Ce la faremo" al posto di 27)
          var jv = seguente(i), nv = jv >= 0 ? seq[jv] : null;
          var vero = prima && grande && centro && !!nv && nv.y0 - row.y1 >= (row.hh || 20) * 0.75;
          if (su && row.text.length < 70 && (vero || ((prima || grande || centro) && /^\d{1,3}\s*[.)]/.test(row.text)))) { cand.push({ i: i, n: parseInt(m[1], 10), title: m[2], forte: false, vero: vero, su: su }); continue; }
        }
        continue;
      }
      // il numero da solo ("16.") e il titolo nella riga accanto
      var soloNum = /^(\d{1,3})\s*[.)]$/.exec(row.text.trim());
      if (soloNum && su) {
        var j = seguente(i), nx = j >= 0 ? seq[j] : null;
        if (nx && !parseChordRow(nx.w) && !ETICHETTA.test(nx.text) && nx.text.length < 60 && nx.y0 - row.y1 < (row.y1 - row.y0) * 0.6) {
          usata[j] = true;
          cand.push({ i: i, salta: j, n: parseInt(soloNum[1], 10), title: nx.text, forte: true, su: true });
        }
        continue;
      }
      // titolo senza numero: la prima riga di testo in cima alla pagina, corta, staccata dal resto
      if (su && prima && senzaNumero(seq, i, seguente(i))) cand.push({ i: i, n: null, title: row.text, forte: false, su: true });
    }
    // la fila più lunga di numeri che crescono (quelli in cima alla pagina pesano di più)
    var num = cand.filter(function (c) { return c.n !== null; });
    var meglio = [], da = [];
    num.forEach(function (c, a) {
      meglio[a] = c.su ? 3 : 1; da[a] = -1;
      for (var b = 0; b < a; b++) if (num[b].n < c.n && c.n <= num[b].n + 40 && meglio[b] + (c.su ? 3 : 1) > meglio[a]) { meglio[a] = meglio[b] + (c.su ? 3 : 1); da[a] = b; }
    });
    var fine = -1;
    meglio.forEach(function (v, a) { if (fine < 0 || v > meglio[fine]) fine = a; });
    for (var a = fine; a >= 0; a = da[a]) num[a].ordine = true;
    // titoli accettati: quelli in ordine; quelli in maiuscolo in cima alla pagina anche con il numero sbagliato; quelli senza numero
    var titoli = cand.filter(function (c) { return c.n === null || c.ordine || (c.su && (c.forte || c.vero)); });
    // numeri mancanti o sbagliati: si ricavano dai vicini quando i conti tornano
    var k = 0;
    while (k < titoli.length) {
      if (titoli[k].ordine) { k++; continue; }
      var e = k;
      while (e < titoli.length && !titoli[e].ordine) e++;
      var primaN = k > 0 ? titoli[k - 1].n : 0, dopoN = e < titoli.length ? titoli[e].n : null;
      var tuttiVuoti = titoli.slice(k, e).every(function (c) { return c.n === null; });
      // liberi = senza numero, o con un numero impossibile in quel punto (non più grande del canto prima, o non più piccolo di quello dopo)
      var liberi = titoli.slice(k, e).every(function (c) { return c.n === null || c.n <= primaN || (dopoN !== null && c.n >= dopoN); });
      if ((dopoN !== null && e - k === dopoN - primaN - 1 && (primaN > 0 || !tuttiVuoti)) || (dopoN === null && primaN > 0 && liberi)) {
        for (var q = k; q < e; q++) titoli[q].n = primaN + 1 + (q - k);
      }
      k = e;
    }
    var perIndice = {};
    titoli.forEach(function (c) { perIndice[c.i] = c; });
    var songs = [], cur = null, category = '';
    for (i = 0; i < seq.length; i++) {
      var r = seq[i];
      if (!r) { if (cur) cur.rows.push(null); continue; }
      if (r.category !== undefined) { category = r.category; continue; }
      if (r.header || usata[i]) continue;
      var t = perIndice[i];
      if (t) {
        // quello che sta sopra il titolo nella stessa pagina (introduzione, note) è di questo canto
        var sopra = [];
        if (t.su && cur) {
          while (cur.rows.length && (cur.rows[cur.rows.length - 1] === null || cur.rows[cur.rows.length - 1].pg === r.pg)) { var x = cur.rows.pop(); if (x) sopra.unshift(x); }
        }
        cur = { number: t.n === null ? '' : String(t.n), title: t.title, rows: sopra, category: category, trow: t.salta !== undefined ? seq[t.salta] : r };
        songs.push(cur);
        continue;
      }
      if (!cur) { cur = { number: '', title: '', rows: [] }; songs.push(cur); }
      cur.rows.push(r);
    }
    return songs;
  }
  // una riga in cima alla pagina che può essere un titolo senza numero
  function senzaNumero(seq, i, j) {
    var r = seq[i], t = r.text.trim();
    if (t.length < 3 || t.length > 45 || r.w.length > 8 || /[,;:]$/.test(t) || /^\d/.test(t) || /[\/*#=|\\+<>~_]/.test(t)) return false;
    var lettere = t.replace(/[^A-Za-zÀ-ÿ]/g, '');
    if (lettere.length < 3) return false;
    var h = r.y1 - r.y0, hh = r.hh || 20;
    var nx = j >= 0 ? seq[j] : null;
    if (!nx || nx.y0 - r.y1 < Math.min(h, hh) * 0.75) return false;       // deve essere staccata da quello che segue
    var maiuscolo = lettere.replace(/[^A-ZÀ-Þ]/g, '').length >= lettere.length * 0.7;
    var virgolette = /^[“"«‘'].*[”"»’']$/.test(t);
    var centrata = !!r.W && Math.abs((r.x0 + r.x1) / 2 - r.W / 2) < r.W * 0.15;
    var grande = h >= hh * 1.2;
    // sotto deve esserci un canto: almeno due righe di accordi nella pagina
    // (oppure, per un titolo grande e al centro, almeno quattro righe di parole: gli accordi possono essere a penna)
    var accordi = 0, parole = 0;
    for (var k = i + 1; k < seq.length; k++) {
      var x = seq[k];
      if (x === null) continue;
      if (x.category !== undefined || x.pg !== r.pg) break;
      if (parseChordRow(x.w)) accordi++; else if (x.w.length >= 4) parole++;
    }
    if (accordi < 2 && !(centrata && (grande || maiuscolo) && parole >= 4)) return false;
    return maiuscolo || virgolette || centrata || grande;
  }

  // una riga cortissima (al massimo tre pezzi, otto lettere) che non è un'indicazione
  function corta(r) {
    if (r.w.length > 3 || r.text.replace(/[^A-Za-zÀ-ÿ0-9]/g, '').length > 8) return false;
    return !/^\(?\s*(bis|x\s?\d|\d\s?x)\s*\)?$/i.test(r.text.trim()) && !ETICHETTA.test(r.text) && !LABEL.test(r.w[0].t);
  }
  // riconoscimento ottico: sotto la riga di accordi a c'è una riga corta g schiacciata contro le parole l (una nota a penna)?
  function schiacciata(a, g, l, h, coppia) {
    if (!g || !l || !corta(g) || parseChordRow(l.w) || l.w.length < 3) return false;
    return g.y0 - a.y1 < h * 0.5 && l.y0 - a.y1 < h * coppia;
  }

  // toglie "CORO:" dall'inizio della riga, tenendo gli accordi (anche quelli finiti dentro la parola)
  function stripLabel(line, quale) {
    var plain = line.replace(/\[[^\]]*\]/g, '');
    var m = (quale || /^\s*(CORO|RIT(?:ORNELLO)?\.?)\s*:?\s*/i).exec(plain);
    if (!m) return line;
    var n = m[0].length, count = 0, i = 0, chords = '';
    while (i < line.length && count < n) {
      if (line[i] === '[') { var e = line.indexOf(']', i); chords += line.slice(i, e + 1); i = e + 1; continue; }
      count++; i++;
    }
    return (chords + line.slice(i)).trim();
  }

  function buildSong(s) {
    var rows = s.rows, prevY = null, prevH = 20, lastChord = null;
    function res(c) {
      if (c[0] === '/' && lastChord) return lastChord.split('/')[0] + c;
      if (LONE.test(c) && lastChord) { var m = /^(Do|Re|Mi|Fa|Sol|La|Si|[A-H])([#b]?)(-?)/.exec(lastChord); if (m) return m[1] + m[2] + m[3] + c; }
      if (CHORD.test(c)) lastChord = c;
      return c;
    }
    // titolo: se manca, la prima riga di testo (non accordi)
    if (!s.title) {
      for (var t = 0; t < rows.length; t++) {
        if (rows[t] && !parseChordRow(rows[t].w)) { s.title = rows[t].text; rows.splice(t, 1); break; }
      }
    } else {
      // titolo su due righe (tutto maiuscolo)
      var r0 = rows[0];
      if (r0 && !parseChordRow(r0.w) && r0.text.length < 40 && /^[^a-zà-ÿ]+$/.test(r0.text) && /[A-Z]/.test(r0.text) && !LABEL.test(r0.w[0].t) && !ETICHETTA.test(r0.text) &&
        !(OTTICO && s.trow && (r0.pg !== s.trow.pg || r0.y0 - s.trow.y1 > (s.trow.y1 - s.trow.y0) * 0.8))) { s.title += ' ' + r0.text; rows.shift(); }
    }
    var small = 0, mid = 0;
    for (var g = 0; g + 1 < rows.length; g++) {
      var a = rows[g], b = rows[g + 1];
      if (!a || !b || parseChordRow(a.w) || parseChordRow(b.w)) continue;
      var gg = (b.y0 - a.y1) / (a.hh || 20);
      if (gg < 0.85) small++; else if (gg < 2.2) mid++;
    }
    var spaced = mid > small;
    // riconoscimento ottico con interlinea larga: quanto distano di solito gli accordi dalle parole che stanno sotto
    var coppia = 0.8;
    if (OTTICO) {
      var gCL = [];
      for (g = 0; g + 1 < rows.length; g++) {
        if (!rows[g] || !parseChordRow(rows[g].w)) continue;
        var sotto = rows[g + 1];
        if (sotto && corta(sotto) && rows[g + 2] && !parseChordRow(rows[g + 2].w) && rows[g + 2].w.length >= 3) sotto = rows[g + 2];
        if (sotto && !parseChordRow(sotto.w)) gCL.push((sotto.y0 - rows[g].y1) / (rows[g].hh || 20));
      }
      var mCL = median(gCL);
      if (gCL.length >= 2 && mCL >= 0.8) coppia = mCL * 1.6 + 0.2;
    }
    var altra = false;
    if (OTTICO) altra = altraTonalita(rows.map(function (r) { var p = r ? parseChordRow(LABEL.test(r.w[0].t) && r.w.length > 1 ? r.w.slice(1) : r.w) : null; return p ? p.chords : []; }));
    var linee = [], gapCor = null, staccoCor = false, colonna = false, ultimaPg = null;
    function metti(testo) { linee.push({ t: testo, gap: gapCor, stacco: staccoCor, colonna: colonna }); gapCor = null; staccoCor = false; colonna = false; }
    var prevPlain = false;
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      if (!r) { prevY = null; continue; }
      // riconoscimento ottico: passando alla colonna accanto (stessa pagina) comincia anche una strofa nuova
      if (OTTICO && prevY === null && ultimaPg !== null && ultimaPg === r.pg) colonna = true;
      ultimaPg = r.pg;
      var h = r.hh || prevH; prevH = h;
      var isCh = !!parseChordRow(r.w);
      var thr = (spaced && prevPlain && !isCh) ? 2.2 : 0.85;
      prevPlain = !isCh;
      gapCor = prevY === null ? null : (r.y0 - prevY) / h;
      staccoCor = prevY !== null && r.y0 - prevY > h * thr;
      var first = r.w[0].t;
      if (LABEL.test(first) && r.w.length > 1) {
        var pl = parseChordRow(r.w.slice(1));
        if (pl) {
          sistemaParentesi(pl.chords, altra);
          metti('{c: ' + LABELS[LABEL.exec(first)[1].toLowerCase()] + '}');
          metti(pl.chords.map(function (c) { return '[' + res(c.c) + ']'; }).join(' ') + (pl.notes.length ? ' ' + pl.notes.join(' ') : ''));
          prevY = r.y1; continue;
        }
      }
      var pc = parseChordRow(r.w);
      // una sola parola che sembra un accordo su una riga lunga di testo: è testo
      if (pc) {
        sistemaParentesi(pc.chords, altra);
        var chords = pc.chords.map(function (c) { return { x: c.x, c: res(c.c) }; });
        var notes = pc.notes.length ? ' ' + pc.notes.join(' ') : '';
        var nx = rows[i + 1];
        if (OTTICO && schiacciata(r, nx, rows[i + 2], h, coppia)) { i++; nx = rows[i + 1]; }
        if (nx && !parseChordRow(nx.w) && nx.y0 - r.y1 < h * coppia) {
          metti(merge(chords, nx) + notes); prevY = nx.y1; i++; continue;
        }
        metti(chords.map(function (c) { return '[' + c.c + ']'; }).join(' ') + notes); prevY = r.y1; continue;
      }
      metti(r.text.replace(/\[/g, '(').replace(/\]/g, ')')); prevY = r.y1;
    }
    // dove comincia una strofa nuova. Con l'interlinea larga (riconoscimento ottico) conta lo stacco rispetto a quello solito
    var out = [];
    var gaps = linee.filter(function (l) { return l.gap !== null; }).map(function (l) { return l.gap; });
    var G = median(gaps), largo = OTTICO && gaps.length >= 3 && G >= 0.85;
    linee.forEach(function (l) {
      if (l.colonna || (largo ? (l.gap !== null && l.gap > G * 1.5 + 0.35) : l.stacco)) out.push(null);
      out.push(l.t);
    });
    // strofe e cori
    var stanzas = [], st = [];
    out.forEach(function (l) {
      if (l !== null && st.length && /^(\d{1,2}\.\s|(CORO|RIT(ORNELLO)?|BRIDGE|PONTE|FINALE)\s*:)/i.test(l.replace(/\[[^\]]*\]/g, '').trim())) { stanzas.push(st); st = []; }
      if (l === null) { if (st.length) stanzas.push(st); st = []; } else st.push(l);
    });
    if (st.length) stanzas.push(st);
    var body = [];
    if (OTTICO) stanzas = stanzas.map(function (st) {
      // "FINALE: parole" -> {c: Finale} e sotto la riga con le parole
      var nuove = [];
      st.forEach(function (x) {
        var m = /^\s*(FINALE|INTRO|INTR|BRIDGE|PONTE|STRUMENTALE)\.?\s*:\s*/i.exec(x.replace(/\[[^\]]*\]/g, ''));
        if (!m) { nuove.push(x); return; }
        var nome = m[1].toLowerCase();
        nuove.push('{c: ' + (nome.indexOf('intr') === 0 ? 'Intro' : nome.charAt(0).toUpperCase() + nome.slice(1)) + '}');
        var resto = stripLabel(x, /^\s*(?:FINALE|INTRO|INTR|BRIDGE|PONTE|STRUMENTALE)\.?\s*:\s*/i);
        if (resto) nuove.push(resto);
      });
      return nuove;
    });
    stanzas.forEach(function (st) {
      st = st.map(function (x, j) {
        var plain = x.replace(/\[[^\]]*\]/g, '').trim();
        return (j > 0 && /^(CORO|RIT)/i.test(plain) && /(…|\.\.)$/.test(plain)) ? '{c: Coro: ' + plain.replace(/^(CORO|RIT\.?)\s*:?\s*/i, '') + '}' : x;
      });
      var idx = -1;
      for (var j = 0; j < Math.min(2, st.length); j++) if (/^(CORO|RIT(ORNELLO)?\.?)\b/i.test(st[j].replace(/\[[^\]]*\]/g, '').trim())) { idx = j; break; }
      if (idx < 0) { body = body.concat(st, ['']); return; }
      var firstLine = stripLabel(st[idx]);
      var rest = st.slice(idx + 1);
      var plainFirst = firstLine.replace(/\[[^\]]*\]/g, '').trim();
      // "CORO: parole..." da solo è un richiamo al coro; se però ha gli accordi è il coro vero
      if (!rest.length && (/(…|\.\.)$/.test(plainFirst) || plainFirst.length < 40) && !(OTTICO && firstLine.indexOf('[') >= 0)) { body = body.concat(st.slice(0, idx), [OTTICO && !plainFirst ? '{c: Coro}' : '{c: Coro: ' + plainFirst + '}', '']); return; }
      body = body.concat(st.slice(0, idx), ['{soc: Coro}', firstLine], rest, ['{eoc}', '']);
    });
    var title = s.title.trim().replace(/\.$/, '');
    if (OTTICO) {
      // virgolette intorno al titolo, e "10" / "11" letti al posto di "IO" / "Il"
      title = title.replace(/^[“"«‘']+\s*/, '').replace(/\s*[”"»’']+$/, '');
      title = title.replace(/^10\s+(?=[A-ZÀ-Þ]{2})/, 'IO ').replace(/^11\s*(?=[a-zà-ÿ]{2})/, 'Il ');
    }
    if (title === title.toUpperCase()) {
      var ACC = { A: 'À', E: 'È', I: 'Ì', O: 'Ò', U: 'Ù' };
      title = title.replace(/([AEIOU])['’](?=\s|$|[,.;:!?])/g, function (m, v, off) { return /\bP$/.test(title.slice(0, off)) ? m : ACC[v]; });
      var CAP = /^(tu|tuo|tua|tuoi|tue|te|ti|lui|suo|sua|suoi|sue|egli|ei|gesù|dio|iddio|signore|signor|cristo|spirito|spirto|padre|re|agnel|agnello|emmanuel|gerusalemme|israele?|eterno|onnipotente|redentore|salvatore|altissimo|sion|io)$/;
      title = title.toLowerCase().split(' ').map(function (w, i) {
        var core = w.replace(/^[^a-zà-ÿ]+|[^a-zà-ÿ]+$/g, '');
        if (i === 0 || CAP.test(core)) { var k = w.indexOf(core.charAt(0)); return w.slice(0, k) + w.charAt(k).toUpperCase() + w.slice(k + 1); }
        return w;
      }).join(' ');
    }
    return { number: s.number, title: title, body: body.join('\n').replace(/\{soc: Coro\}\n\n+/g, '{soc: Coro}\n').replace(/\n{3,}/g, '\n\n').trim() };
  }

  global.Ocr = { toSongs: ocrToSongs };
})(window);
