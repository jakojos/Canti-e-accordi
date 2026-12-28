/* Accordi: riconoscimento, trasposizione, notazione, ChordPro */
(function (global) {
  'use strict';

  var EN_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  var EN_FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  var IT_SHARP = ['Do', 'Do#', 'Re', 'Re#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si'];
  var IT_FLAT = ['Do', 'Reb', 'Re', 'Mib', 'Mi', 'Fa', 'Solb', 'Sol', 'Lab', 'La', 'Sib', 'Si'];
  var EN_BASE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11, H: 11 };
  var IT_BASE = { do: 0, re: 2, mi: 4, fa: 5, sol: 7, la: 9, si: 11 };

  // radice + alterazione + resto (qualità) + basso opzionale
  var ROOT = '(Do|Re|Mi|Fa|Sol|La|Si|DO|RE|MI|FA|SOL|LA|SI|[A-H])([#b\u266f\u266d]?)';
  // nella qualita' anche il triangolo della settima maggiore (Lab\u22067) e le note aggiunte dopo una barra o una virgola
  // (Do-7/9, Do7/9/13, Do7(9,13)): dopo la barra c'e' un numero, e quindi non e' un basso (Do/Mi)
  var QUAL = "((?:m|min|maj|Maj|M|dim|aug|aum|sus|add|no|\u00b0|\u00ba|\u00f8|\u2206|\u0394|\u25b3|\\+|-|\\d|\\(|\\)|#|b|\u266f|\u266d|\\*|'|[/,](?=(?:add|sus)?[#b\u266f\u266d+-]?\\d))*)";
  var CHORD_RE = new RegExp('^' + ROOT + QUAL + '(?:/' + ROOT + '((?:m|-|\\d)*))?$');

  function parseChord(s) {
    var m = CHORD_RE.exec(s);
    if (!m) return null;
    return { root: m[1], acc: m[2] || '', qual: m[3] || '', bass: m[4] || '', bassAcc: m[5] || '', bassQual: m[6] || '' };
  }

  function isItalianRoot(r) { return r.length > 1 && r.toLowerCase() in IT_BASE; }

  function rootIndex(root, acc) {
    var base = isItalianRoot(root) ? IT_BASE[root.toLowerCase()] : EN_BASE[root];
    if (base === undefined) return null;
    if (acc === '#' || acc === '\u266f') base += 1;
    if (acc === 'b' || acc === '\u266d') base -= 1;
    return (base + 12) % 12;
  }

  function isChordToken(tok) {
    if (!tok) return false;
    if (/^[|:x\d().\-–\/]+$/i.test(tok) && /[|]/.test(tok)) return true;
    return CHORD_RE.test(tok);
  }

  // una riga di soli accordi? (almeno un accordo vero)
  function isChordLine(line) {
    var t = line.trim();
    if (!t) return false;
    if (/^\{.*\}$/.test(t)) return false;
    var toks = t.split(/\s+/);
    var nChord = 0;
    for (var i = 0; i < toks.length; i++) {
      var tk = toks[i].replace(/^[(\[]+|[)\],]+$/g, '');
      if (!tk) continue;
      if (/^(x\d+|\d+x|\||\|\||:|\/|-|–|\.\.\.|rit\.?|strum\.?|intro:?)$/i.test(tk)) continue;
      if (!CHORD_RE.test(tk)) return false;
      nChord++;
    }
    if (nChord === 0) return false;
    // evita falsi positivi tipo "La la la" / "Mi"
    if (nChord === toks.length && toks.every(function (x) { return /^(La|Si|Mi|Do|Re|Fa|Sol)$/.test(x); }) && t.length > 0) {
      // righe di sole note italiane: accettiamo se ci sono almeno 2 spazi di fila (tipico degli accordi allineati)
      if (!/\s{2,}/.test(line) && toks.length > 2) return false;
    }
    return true;
  }

  function detectNotation(text) {
    var it = 0, en = 0;
    var re = /\[([^\]]+)\]/g, m;
    while ((m = re.exec(text))) {
      var c = parseChord(m[1].trim());
      if (!c) continue;
      if (isItalianRoot(c.root)) it++; else en++;
    }
    return it > en ? 'it' : 'en';
  }

  var FLAT_KEYS = [5, 10, 3, 8, 1]; // F Bb Eb Ab Db (maggiori)

  function nameFor(idx, notation, useFlat) {
    var arr = notation === 'it' ? (useFlat ? IT_FLAT : IT_SHARP) : (useFlat ? EN_FLAT : EN_SHARP);
    return arr[((idx % 12) + 12) % 12];
  }

  // opts: {shift, notation:'orig'|'it'|'en', preferFlat}
  function transformChord(chord, opts) {
    var c = parseChord(chord.trim());
    if (!c) {
      // accordo alternativo tra parentesi: "(Mi)" da solo, oppure "Re(Mi)" e "Re (Mi)": cambia anche quello dentro
      var mp = /^(\s*)([^()]*?)(\s*)\(\s*([^()]+?)\s*\)(\s*)$/.exec(chord);
      if (!mp || !parseChord(mp[4]) || (mp[2] && !parseChord(mp[2]))) return chord;
      return mp[1] + (mp[2] ? transformChord(mp[2], opts) : '') + mp[3] + '(' + transformChord(mp[4], opts) + ')' + mp[5];
    }
    var srcIt = isItalianRoot(c.root);
    var notation = opts.notation === 'orig' || !opts.notation ? (srcIt ? 'it' : 'en') : opts.notation;
    var shift = opts.shift || 0;
    if (!shift && notation === (srcIt ? 'it' : 'en')) return chord;
    var flat = opts.preferFlat;
    if (!shift) flat = (c.acc === 'b' || c.acc === '\u266d');
    var ri = rootIndex(c.root, c.acc);
    var out = nameFor(ri + shift, notation, flat);
    // in notazione italiana spesso il minore si scrive "m" o "-": lo lasciamo com'è
    out += c.qual;
    if (c.bass) {
      var bi = rootIndex(c.bass, c.bassAcc);
      // quando cambiano solo i nomi (stessa tonalita') il basso tiene il suo segno, come la fondamentale: Do-/Mib e' C-/Eb
      var bflat = shift ? flat : (c.bassAcc === 'b' || c.bassAcc === '\u266d');
      out += '/' + nameFor(bi + shift, notation, bflat) + (c.bassQual || '');
    }
    return out;
  }

  function keyIndex(key) {
    if (!key) return null;
    var c = parseChord(key.trim());
    if (!c) return null;
    return { idx: rootIndex(c.root, c.acc), minor: /^(m(?!aj)|min|-)/.test(c.qual) };
  }

  function preferFlatFor(song, shift) {
    var k = keyIndex(song.key);
    if (k) {
      var major = k.minor ? (k.idx + 3) % 12 : k.idx;
      var t = (major + shift + 12) % 12;
      return FLAT_KEYS.indexOf(t) >= 0;
    }
    var body = song.body || '';
    var flats = (body.match(/\[[A-GDRMFSL][a-z]*b/g) || []).length;
    var sharps = (body.match(/\[[A-GDRMFSL][a-z]*#/g) || []).length;
    return flats > sharps;
  }

  function keyLabel(song, shift, notation) {
    var k = song.key;
    if (!k) { var m = /\[([^\]]+)\]/.exec(song.body || ''); if (m && parseChord(m[1].trim())) k = m[1].trim(); }
    if (!k) return shift ? (shift > 0 ? '+' + shift : String(shift)) : 'Tono';
    return transformChord(k, { shift: shift, notation: notation, preferFlat: preferFlatFor(song, shift) });
  }

  // ---- Il testo dei canti: accordi tra quadre, codici tra graffe ----
  // Il testo con i codici è quello che si salva (ed è quello dei file .canti e ChordPro). Qui lo si legge in blocchi:
  // strofe, cori, note, ripetizioni. Valgono i codici di sempre ({soc} {eoc} {c: ...}) e quelli nuovi in italiano
  // ({strofa: 2} {coro} {ponte} {ripeti: 2} {grassetto} {colore: rosso} {capo: 2}...), anche uno dentro l'altro.
  // Un codice lasciato aperto si chiude da solo alla prima riga vuota; chiuso a mano ({fine coro}) può contenere
  // righe vuote. I nomi si possono scrivere con maiuscole, accenti e spazi: {Fine Coro} = {fine_coro}.
  function nomeCodice(s) {
    return String(s || '').trim().toLowerCase()
      .replace(/[\u00e0\u00e1]/g, 'a').replace(/[\u00e8\u00e9]/g, 'e').replace(/[\u00ec\u00ed]/g, 'i').replace(/[\u00f2\u00f3]/g, 'o').replace(/[\u00f9\u00fa]/g, 'u')
      .replace(/[\s\-]+/g, '_');
  }
  // le parti del canto: classe del riquadro, scritta che compare sopra se non ne è stata data un'altra
  var SEZIONI = {
    strofa: { cls: 'verse', eti: '' }, coro: { cls: 'chorus', eti: '' }, ponte: { cls: 'verse', eti: 'Ponte' },
    intro: { cls: 'verse', eti: 'Intro' }, intermezzo: { cls: 'verse', eti: 'Intermezzo' }, finale: { cls: 'verse', eti: 'Finale' }
  };
  var STILI = { g: 'grassetto', c: 'corsivo', s: 'sottolineato', col: 'colore', ev: 'evidenzia' };
  var CODICI = {};
  function cod(nomi, def) { nomi.split(' ').forEach(function (n) { CODICI[n] = def; }); }
  cod('strofa sov start_of_verse verse', { k: 'apre', sez: 'strofa' });
  cod('coro ritornello rit soc start_of_chorus', { k: 'apre', sez: 'coro' });
  cod('ponte bridge sob start_of_bridge', { k: 'apre', sez: 'ponte' });
  cod('intro introduzione', { k: 'apre', sez: 'intro' });
  cod('intermezzo interludio strumentale', { k: 'apre', sez: 'intermezzo' });
  cod('finale coda outro', { k: 'apre', sez: 'finale' });
  cod('fine_strofa eov end_of_verse', { k: 'chiude', sez: 'strofa' });
  cod('fine_coro fine_ritornello fine_rit eoc end_of_chorus', { k: 'chiude', sez: 'coro' });
  cod('fine_ponte fine_bridge eob end_of_bridge', { k: 'chiude', sez: 'ponte' });
  cod('fine_intro fine_introduzione', { k: 'chiude', sez: 'intro' });
  cod('fine_intermezzo fine_interludio fine_strumentale', { k: 'chiude', sez: 'intermezzo' });
  cod('fine_finale fine_coda fine_outro', { k: 'chiude', sez: 'finale' });
  cod('fine end', { k: 'chiude' });                                   // chiude l'ultimo codice aperto
  cod('ripeti_coro richiama_coro chorus', { k: 'richiamo' });
  cod('ripeti bis', { k: 'rip' });
  cod('fine_ripeti fine_bis', { k: 'chiude', rip: true });
  cod('grassetto', { k: 'stile', s: 'g' });
  cod('corsivo', { k: 'stile', s: 'c' });
  cod('sottolineato', { k: 'stile', s: 's' });
  cod('colore', { k: 'stile', s: 'col' });
  cod('evidenzia evidenziato', { k: 'stile', s: 'ev' });
  cod('fine_grassetto', { k: 'chiude', s: 'g' });
  cod('fine_corsivo', { k: 'chiude', s: 'c' });
  cod('fine_sottolineato', { k: 'chiude', s: 's' });
  cod('fine_colore', { k: 'chiude', s: 'col' });
  cod('fine_evidenzia fine_evidenziato', { k: 'chiude', s: 'ev' });
  cod('nota c comment ci comment_italic cb comment_box highlight', { k: 'nota' });
  cod('capo capotasto', { k: 'dato', d: 'capo' });
  cod('tempo', { k: 'dato', d: 'tempo' });
  cod('bpm velocita', { k: 'dato', d: 'bpm' });
  // un rigo musicale (intro, assolo, intermezzo): tutta la musica sta nel valore, su una riga sola (vedi rigo.js)
  cod('rigo rigo_musicale pentagramma', { k: 'rigo' });
  // i dati del canto: valgono in testa a un file da importare (parseSongFile), nel testo salvato non si vedono
  var TESTA = { titolo: 'title', title: 'title', t: 'title', sottotitolo: 'subtitle', subtitle: 'subtitle', st: 'subtitle', tonalita: 'key', key: 'key',
    libro: 'book', book: 'book', songbook: 'book', album: 'book', raccolta: 'book', numero: 'number', number: 'number', n: 'number', track: 'number',
    parole_chiave: 'keywords', keywords: 'keywords', tags: 'keywords', tag: 'keywords', autore: 'author', artist: 'author', author: 'author', composer: 'author', lyricist: 'author' };
  Object.keys(TESTA).forEach(function (n) { CODICI[n] = { k: 'testa', campo: TESTA[n] }; });
  CODICI.meta = { k: 'testa', campo: '' };

  // i colori per nome ({colore: rosso}); la tinta vera sta nel foglio di stile, che ha anche quella per il tema scuro
  var COLORI = ['rosso', 'arancione', 'giallo', 'verde', 'azzurro', 'blu', 'viola', 'rosa', 'marrone', 'grigio', 'nero'];
  var COLORI_ALIAS = { arancio: 'arancione', celeste: 'azzurro', red: 'rosso', orange: 'arancione', yellow: 'giallo', green: 'verde', blue: 'blu', purple: 'viola',
    violet: 'viola', pink: 'rosa', brown: 'marrone', gray: 'grigio', grey: 'grigio', black: 'nero' };
  var EVIDENZE = ['giallo', 'verde', 'azzurro', 'rosa', 'arancione'];
  function coloreNome(v, lista) {
    v = nomeCodice(v);
    if (/^#[0-9a-f]{6}$/.test(v)) return v;
    if (/^#[0-9a-f]{3}$/.test(v)) return '#' + v[1] + v[1] + v[2] + v[2] + v[3] + v[3];
    v = COLORI_ALIAS[v] || v;
    return (lista || COLORI).indexOf(v) >= 0 ? v : '';
  }

  // quello che sta tra le graffe: { nome, val, def (il codice, se lo conosco), semplice (una parola sola, come i codici di una volta) }
  function codice(dentro) {
    var i = dentro.indexOf(':'), grezzo, val;
    if (i >= 0) { grezzo = dentro.slice(0, i).trim(); val = dentro.slice(i + 1).trim(); }
    else {
      grezzo = dentro.trim(); val = '';
      // {strofa 2} {ripeti 3} {capo 2} {tempo 4/4}: il numero dopo il nome è il valore
      var m = /^(.*?[^\s\d])\s+(\d[\d\/\s]*)$/.exec(grezzo);
      if (m && CODICI[nomeCodice(m[1])]) { grezzo = m[1]; val = m[2].trim(); }
    }
    var nome = nomeCodice(grezzo);
    if (!/^[a-z_]+$/.test(nome)) return null;
    var def = CODICI[nome] || null, semplice = /^[a-z_]+$/i.test(grezzo);
    if (!def && !semplice) return null;
    return { nome: nome, val: val, def: def, semplice: semplice };
  }
  // una riga fatta di un solo codice
  function rigaCodice(t) {
    var m = /^\{([^{}]*)\}$/.exec(String(t || '').trim());
    return m ? codice(m[1]) : null;
  }

  // Una riga in pezzi: accordi 'a', codici conosciuti 'c', file di asterischi '*', testo 't'
  function pezziRiga(line) {
    var out = [], re = /\[([^\]]*)\]|\{([^{}]*)\}|(\*+)/g, m, last = 0;
    function testo(t) { if (!t) return; var u = out[out.length - 1]; if (u && u.k === 't') u.t += t; else out.push({ k: 't', t: t }); }
    while ((m = re.exec(line))) {
      testo(line.slice(last, m.index));
      if (m[1] !== undefined) out.push({ k: 'a', c: m[1] });
      else if (m[2] !== undefined) {
        var cd = codice(m[2]);
        if (cd && cd.def) out.push({ k: 'c', cd: cd, raw: m[0] });
        else { testo('{'); re.lastIndex = last = m.index + 1; continue; }   // non è un codice: resta testo, e dentro si cercano ancora gli accordi
      } else out.push({ k: '*', n: m[3].length, t: m[3] });
      last = re.lastIndex;
    }
    testo(line.slice(last));
    return out;
  }
  // *corsivo* e **grassetto**: una coppia sulla stessa riga, l'apertura attaccata alla lettera (o cifra) che segue e non
  // a una parola che precede, la chiusura attaccata a quello che precede. Gli altri asterischi restano asterischi
  // (nei canti inclusi ci sono righe come: * La Fa#- Si* *“La/Si/Mi”* che non devono cambiare).
  var RE_ALFA = /[0-9A-Za-z\u00c0-\u024f]/;
  function enfasi(pz) {
    function vicino(i, d) {
      for (var j = i + d; j >= 0 && j < pz.length; j += d) {
        var p = pz[j];
        if (p.k === 't' || p.k === '*') { if (p.t) return d < 0 ? p.t.charAt(p.t.length - 1) : p.t.charAt(0); }
      }
      return '';
    }
    var aperti = [];
    pz.forEach(function (p, i) {
      if (p.k !== '*') return;
      p.em = '';
      if (p.n > 2) return;
      var prima = vicino(i, -1), dopo = vicino(i, 1);
      var apre = !!dopo && RE_ALFA.test(dopo) && (!prima || !RE_ALFA.test(prima)) && prima !== '*';
      var chiude = !!prima && !/\s/.test(prima) && prima !== '*' && (!dopo || !RE_ALFA.test(dopo)) && dopo !== '*';
      if (chiude) {
        for (var j = aperti.length - 1; j >= 0; j--) if (pz[aperti[j]].n === p.n) {
          pz[aperti[j]].em = 'apre'; p.em = 'chiude'; aperti.length = j; return;
        }
      }
      if (apre) aperti.push(i);
    });
    return pz;
  }
  // il testo di una riga senza accordi, codici e asterischi dell'enfasi (per la ricerca)
  function testoRiga(line) {
    return enfasi(pezziRiga(line)).map(function (p) { return p.k === 't' ? p.t : (p.k === '*' && !p.em ? p.t : ''); }).join('');
  }

  // un dato in piu' che non si vede (ne' in JSON ne' nei cicli): da quale riga del testo viene questo pezzo
  function nascosto(o, k, v) { Object.defineProperty(o, k, { value: v, enumerable: false, writable: true, configurable: true }); return o; }
  var memo = { b: null, r: null };
  // parse(testo) -> { blocchi, avvisi, meta }      (per l'editor: ogni riga, nota, ripetizione e parte aperta da un codice
  //   ha anche .rg, il numero della riga del testo da cui viene; una ripetizione chiusa a mano ha .rgz, la riga della chiusura)
  //   blocchi: { type: 'verse'|'chorus', lines, label, num, sez, dopo } | { type: 'comment', text, rich } | { type: 'rip', n, blocks }
  //   lines: una riga = elenco di pezzi { c: accordo, t: testo, r: tratti con lo stile (se ce n'è) }, null = riga vuota,
  //          { rip: n, lines } = righe da ripetere, { cmt: testo } = nota dentro una ripetizione
  //   un rigo musicale {rigo: ...}: { type: 'rigo', text } tra i blocchi, { rigo: testo } dentro una ripetizione di righe
  //   avvisi: { riga, testo, tipo: 'errore'|'nota' } per l'editor;  meta: { capo, tempo, bpm }
  //   una riga ha anche .ap (non si vede): gli stili e le ripetizioni aperti quando comincia, { k: 'st'|'rip', s, v, riga, fz, nodo }
  function parse(body) {
    body = String(body || '');
    if (memo.b === body) return memo.r;
    var avvisi = [], meta = {}, eventi = [];
    function avviso(n, testo, tipo) { avvisi.push({ riga: n, testo: testo, tipo: tipo || 'errore' }); }

    // --- 1. le righe, e tutti i codici che aprono o chiudono nell'ordine in cui sono scritti
    function evento(tok, n) { var k = tok.cd.def.k; if (k === 'apre' || k === 'chiude' || k === 'rip' || k === 'stile') { tok.ev = eventi.length; eventi.push(tok); } tok.riga = n; }
    var voci = body.replace(/\r/g, '').split('\n').map(function (raw, i) {
      var n = i + 1, t = raw.trim();
      var cd = rigaCodice(t);
      if (cd) { var tok = { k: 'c', cd: cd, raw: t }; if (cd.def) evento(tok, n); return { n: n, tipo: 'cod', tok: tok }; }
      if (!t) return { n: n, tipo: 'vuota' };
      if (/^(rit(ornello)?|chorus|refrain|strofa\s*\d*|\d+\s*[.)]?\s*strofa)\s*[.:]?\s*$/i.test(t) && t.indexOf('[') < 0) return { n: n, tipo: 'rit', t: t };
      var pz = pezziRiga(raw.replace(/\s+$/, ''));
      pz.forEach(function (p) { if (p.k === 'c') evento(p, n); });
      return { n: n, tipo: 'testo', pezzi: pz };
    });
    // la chiusura c chiude l'apertura a?
    function chiudeQuesto(a, c) {
      if (c.rip) return a.k === 'rip';
      if (c.s) return a.k === 'stile' && a.s === c.s;
      if (c.sez) return a.k === 'apre' && a.sez === c.sez;
      return true;
    }
    // l'apertura numero i0 ha più avanti la sua chiusura scritta? (dentroSez: una ripetizione aperta dentro una parte)
    function esplicito(i0, dentroSez) { return chiusura(i0, dentroSez) >= 0; }
    // ... e qual è: il numero dell'evento che la chiude, -1 se non c'è
    function chiusura(i0, dentroSez) {
      var io = eventi[i0].cd.def, pila = [], q;
      for (var i = i0 + 1; i < eventi.length; i++) {
        var d = eventi[i].cd.def;
        if (d.k === 'apre') {
          if (io.k === 'apre' || (io.k === 'rip' && dentroSez)) return -1;
          for (q = pila.length - 1; q >= 0; q--) if (pila[q].k === 'apre') pila.splice(q, 1);
          pila.push(d);
        } else if (d.k === 'rip' || d.k === 'stile') pila.push(d);
        else {
          var tr = -1;
          if (!d.sez && !d.rip && !d.s) tr = pila.length - 1;
          else for (q = pila.length - 1; q >= 0; q--) if (chiudeQuesto(pila[q], d)) { tr = q; break; }
          if (tr >= 0) pila.splice(tr, 1);
          else if (chiudeQuesto(io, d)) return i;
          else if (io.k === 'rip' && dentroSez && d.sez) return -1;
        }
      }
      return -1;
    }
    // tra la riga r1 e la riga r2 non ci sono righe vuote, parti che si aprono o richiami: è tutta una strofa
    function tuttoInsieme(r1, r2) {
      for (var i = r1; i < r2 - 1; i++) {
        var v = voci[i];
        if (v.tipo === 'vuota' || v.tipo === 'rit') return false;
        if (v.tipo === 'cod') { var d = v.tok.cd.def; if (d && (d.k === 'apre' || d.k === 'richiamo')) return false; }
        else if (v.pezzi.some(function (p) { return p.k === 'c' && (p.cd.def.k === 'apre' || p.cd.def.k === 'richiamo'); })) return false;
      }
      return true;
    }

    // --- 2. i blocchi
    var radice = [], out = radice, cur = null, sez = null, nota = null;
    var aperti = [];      // i codici aperti, nell'ordine: { k: 'sez' } | { k: 'rip', liv: 'righe'|'blocchi', nodo, esp } | { k: 'st', s, v, esp }
    function togli(lista, x) { var i = lista.indexOf(x); if (i >= 0) lista.splice(i, 1); }
    function push(type) {
      cur = { type: type, lines: [] };
      if (nota !== null) { cur.dopo = nota; nota = null; }
      if (sez && sez.tipo !== 'strofa' && sez.tipo !== 'coro') cur.sez = sez.tipo;
      if (sez && sez.numDopo) { cur.num = sez.numDopo.num; nascosto(cur, 'rg', sez.numDopo.rg); sez.inizio = cur; sez.numDopo = null; }
      out.push(cur);
    }
    function ripRighe() { for (var i = aperti.length - 1; i >= 0; i--) if (aperti[i].k === 'rip' && aperti[i].liv === 'righe') return aperti[i]; return null; }
    function bersaglio() { var r = ripRighe(); return r ? r.nodo.lines : cur.lines; }
    function nomeDi(a) { return a.k === 'rip' ? 'ripeti' : STILI[a.s]; }
    function nonChiuso(a) { if (!a.esp) avviso(a.riga, '{' + nomeDi(a) + '} non ha il suo {fine ' + nomeDi(a) + '}: vale fino alla prima riga vuota', 'nota'); }
    function chiudiRip(a, dasola) {
      if (a.liv === 'blocchi') {
        if (sez) chiudiSezione(true); else fineBlocco();        // prima quello che è aperto dentro
        togli(aperti, a);
        out = a.outPrima;
        if (!a.nodo.blocks.length) { togli(out, a.nodo); avviso(a.riga, 'Sotto {ripeti} non c\u2019\u00e8 nessuna riga da ripetere'); }
        else if (a.auto) avviso(a.riga, '{ripeti} non ha il suo {fine ripeti}: vale per la parte che segue', 'nota');
        return;
      }
      // ripetizione di righe: con lei si chiudono quelle aperte dentro di lei
      for (var i = aperti.length - 1, k = aperti.indexOf(a); i >= k && k >= 0; i--) {
        var x = aperti[i];
        if (x.k !== 'rip' || x.liv !== 'righe') continue;
        aperti.splice(i, 1);
        if (x !== a || dasola) nonChiuso(x);
        if (!x.nodo.lines.length) {
          togli(x.dove, x.nodo); avviso(x.riga, 'Sotto {ripeti} non c\u2019\u00e8 nessuna riga da ripetere');
          var bl = x.blocco;
          if (bl && !bl.lines.length && !bl.label && bl.num === undefined && !(sez && sez.inizio === bl)) { togli(x.fuori, bl); if (cur === bl) cur = null; }
        }
      }
    }
    function fineBlocco() { var r; while ((r = ripRighe())) chiudiRip(r, true); cur = null; }
    function stiliAuto() {
      for (var i = aperti.length - 1; i >= 0; i--) if (aperti[i].k === 'st' && !aperti[i].esp) { nonChiuso(aperti[i]); aperti.splice(i, 1); }
    }
    function chiudiSezione(dasola) {
      var s = sez, b0 = s.inizio;
      fineBlocco();
      for (var i = aperti.length - 1; i >= 0; i--) if (aperti[i].k === 'sez') aperti.splice(i, 1);
      if (!s.pieno && b0 && !b0.lines.length) {
        // un {coro} senza righe sotto richiama il coro; un'altra parte vuota non lascia niente
        var dove = s.dove, k = dove.indexOf(b0);
        if (s.tipo === 'coro') { if (k >= 0) dove[k] = nascosto({ type: 'comment', text: b0.label || 'Rit.', rich: true }, 'rg', s.riga); }
        else if (!b0.label) { if (k >= 0) dove.splice(k, 1); if (b0.num === undefined) avviso(s.riga, 'Sotto {' + s.tipo + '} non c\u2019\u00e8 nessuna riga', 'nota'); else avviso(s.riga, 'Sotto {strofa: ' + b0.num + '} non c\u2019\u00e8 nessuna riga: il testo va scritto subito sotto, senza righe vuote', 'nota'); }
      }
      if (s.tipo === 'coro') nota = null;
      sez = null; cur = null;
      var ra = aperti[aperti.length - 1];
      if (ra && ra.k === 'rip' && ra.auto && !ra.chiudo) { ra.chiudo = true; chiudiRip(ra, true); }
    }
    function apriSezione(tok, n) {
      var d = tok.cd.def, S = SEZIONI[d.sez], v = tok.cd.val;
      stiliAuto();
      if (sez) chiudiSezione(true); else fineBlocco();
      if (d.sez === 'coro') nota = null;
      sez = { tipo: d.sez, esp: esplicito(tok.ev, false), riga: n, pieno: false, dove: out, inizio: null };
      aperti.push({ k: 'sez' });
      push(S.cls);
      sez.inizio = cur;
      nascosto(cur, 'rg', n);
      if (d.sez === 'strofa' && /^\d{1,3}$/.test(v)) cur.num = v;
      else if (v) cur.label = v;
      else if (S.eti) cur.label = S.eti;
    }
    function apriRip(tok, n) {
      var v = tok.cd.val, volte = 2;
      if (v) { if (/^\d{1,2}$/.test(v) && +v >= 2) volte = +v; else avviso(n, '{ripeti} vuole il numero delle volte, per esempio {ripeti: 2}'); }
      var a = { k: 'rip', riga: n }, fin = -1, dopo = voci[n];
      function righe(esp) {
        a.liv = 'righe'; a.esp = esp; a.nodo = nascosto({ rip: volte, lines: [] }, 'rg', n); a.dove = bersaglio(); a.blocco = cur; a.fuori = out;
        a.dove.push(a.nodo);
      }
      function blocchi(esp) {
        a.liv = 'blocchi'; a.esp = esp; a.auto = !esp; a.nodo = nascosto({ type: 'rip', n: volte, blocks: [] }, 'rg', n); a.outPrima = out;
        out.push(a.nodo); out = a.nodo.blocks;
      }
      if (cur || sez) {
        if (!cur) push(SEZIONI[sez.tipo].cls);
        righe(esplicito(tok.ev, !!sez));
      } else if ((fin = chiusura(tok.ev, false)) >= 0) {
        // chiusa a mano e aperta fuori dalle strofe: se dentro ci sono righe vuote o parti tiene più strofe,
        // altrimenti sono righe di una strofa sola (che può continuare dopo la chiusura)
        if (tuttoInsieme(n, eventi[fin].riga)) { push('verse'); righe(true); }
        else blocchi(true);
      } else if (dopo && dopo.tipo === 'cod' && dopo.tok.cd.def && dopo.tok.cd.def.k === 'apre') {
        // senza chiusura e subito sopra {coro} o un'altra parte: ripete quella parte
        blocchi(false);
      } else {
        push('verse');
        righe(false);
      }
      aperti.push(a);
    }
    function stileApri(tok, n) {
      var d = tok.cd.def, v = tok.cd.val, fin = chiusura(tok.ev, false), a = { k: 'st', s: d.s, v: '', riga: n, esp: fin >= 0, fz: fin >= 0 ? eventi[fin].riga : 0 };
      if (d.s === 'col') {
        a.v = coloreNome(v);
        if (!a.v) avviso(n, v ? 'Colore non riconosciuto: \u201c' + v + '\u201d. Puoi scrivere ' + COLORI.join(', ') + ' oppure un colore come #aa3300' : '{colore} vuole il nome del colore, per esempio {colore: rosso}');
      } else if (d.s === 'ev') {
        a.v = v ? coloreNome(v, EVIDENZE) : 'giallo';
        if (!a.v) { a.v = 'giallo'; avviso(n, 'Per evidenziare puoi scrivere ' + EVIDENZE.join(', ') + ' oppure un colore come #ffee88'); }
      }
      aperti.push(a);
      return a;
    }
    function chiudi(tok, n) {
      var d = tok.cd.def, i, a;
      if (d.s) {
        for (i = aperti.length - 1; i >= 0; i--) if (aperti[i].k === 'st' && aperti[i].s === d.s) { aperti.splice(i, 1); return; }
        avviso(n, '{' + tok.cd.nome.replace(/_/g, ' ') + '} senza un {' + STILI[d.s] + '} aperto');
        return;
      }
      if (d.rip) {
        a = null;
        for (i = aperti.length - 1; i >= 0; i--) if (aperti[i].k === 'rip') { a = aperti[i]; break; }
        if (a) { nascosto(a.nodo, 'rgz', n); chiudiRip(a, false); } else avviso(n, '{fine ripeti} senza un {ripeti} aperto');
        return;
      }
      if (d.sez) {
        if (sez && sez.tipo === d.sez) { chiudiSezione(false); return; }
        avviso(n, '{' + tok.cd.nome.replace(/_/g, ' ') + '} senza un {' + d.sez + '} aperto');
        if (!sez) { fineBlocco(); if (d.sez === 'coro') nota = null; }      // come una volta: spezza comunque la strofa
        return;
      }
      a = aperti[aperti.length - 1];
      if (!a) { avviso(n, '{fine} senza niente di aperto da chiudere'); return; }
      if (a.k === 'st') aperti.pop();
      else if (a.k === 'rip') { nascosto(a.nodo, 'rgz', n); chiudiRip(a, false); }
      else chiudiSezione(false);
    }
    function commento(testo, rich, n) {
      var r = ripRighe();
      if (sez) sez.pieno = true;
      if (r) { r.nodo.lines.push(nascosto({ cmt: testo }, 'rg', n)); return; }
      if (cur && !cur.lines.length && !cur.label && cur.num === undefined) togli(out, cur);      // il riquadro rimasto vuoto sopra la nota
      var c = nascosto({ type: 'comment', text: testo }, 'rg', n);
      if (rich) c.rich = true;
      out.push(c); cur = null;
      if (!rich) nota = sez && sez.tipo === 'coro' ? null : testo;
    }
    // un rigo musicale: sta per conto suo tra le righe, come una nota; quello che non si capisce della musica va tra gli avvisi
    function rigoRiga(testo, n) {
      var r = ripRighe();
      if (sez) sez.pieno = true;
      if (global.Rigo && testo) global.Rigo.leggi(testo).avvisi.forEach(function (a) { avviso(n, 'Rigo musicale: ' + a, 'nota'); });
      if (r) { r.nodo.lines.push(nascosto({ rigo: testo }, 'rg', n)); return; }
      // un rigo in cima a una strofa numerata: il numero passa alle righe che vengono dopo il rigo
      if (cur && !cur.lines.length && !cur.label && cur.num !== undefined && sez && sez.inizio === cur) { sez.numDopo = { num: cur.num, rg: cur.rg }; togli(out, cur); }
      else if (cur && !cur.lines.length && !cur.label && cur.num === undefined) togli(out, cur);
      out.push(nascosto({ type: 'rigo', text: testo }, 'rg', n)); cur = null;
      nota = null;
    }
    function dato(cd, n) {
      var v = cd.val, k = cd.def.d;
      if (k === 'capo') { if (/^(?:\d|1[0-2])$/.test(v)) meta.capo = +v; else avviso(n, 'Il capotasto vuole un numero da 0 a 12, per esempio {capo: 2}'); }
      else if (k === 'tempo' && /^\d{1,2}\s*\/\s*\d{1,2}$/.test(v)) meta.tempo = v.replace(/\s+/g, '');
      else if (/^\d{2,3}$/.test(v) && +v >= 30 && +v <= 300) meta.bpm = +v;
      else avviso(n, k === 'tempo' ? 'Il tempo si scrive {tempo: 4/4}; la velocit\u00e0 {bpm: 90}' : 'La velocit\u00e0 vuole i battiti al minuto, da 30 a 300, per esempio {bpm: 90}');
    }
    function codiceDiRiga(tok, n) {
      var cd = tok.cd, d = cd.def;
      if (!d) { avviso(n, 'Codice non riconosciuto: {' + cd.nome + '}. Nel canto non si vede', 'nota'); return; }
      if (d.k === 'apre') apriSezione(tok, n);
      else if (d.k === 'chiude') chiudi(tok, n);
      else if (d.k === 'richiamo') commento(cd.val || 'Rit.', true, n);
      else if (d.k === 'rip') apriRip(tok, n);
      else if (d.k === 'nota') commento(cd.val, false, n);
      else if (d.k === 'dato') dato(cd, n);
      else if (d.k === 'rigo') rigoRiga(cd.val, n);
      else if (d.k === 'stile') stileApri(tok, n);
      else if (d.k === 'testa') avviso(n, '{' + cd.nome.replace(/_/g, ' ') + '} vale solo in testa a un file da importare: qui usa i campi sopra il testo', 'nota');
    }
    function vuota() {
      nota = null;
      stiliAuto();
      var r;
      while ((r = ripRighe()) && !r.esp) chiudiRip(r, true);
      if (r) { if (r.nodo.lines.length) r.nodo.lines.push(null); return; }
      if (sez) {
        if (sez.esp) { if (cur && cur.lines.length) cur.lines.push(null); return; }
        if (sez.pieno || sez.tipo === 'coro') chiudiSezione(true);
        return;
      }
      cur = null;
    }
    // un codice in testa o in coda a una riga di testo che vuole una riga sua ("{coro} Alleluia", "... {fine coro}")
    function daSolo(pz, i, a, z, testa) {
      var d = pz[i].cd.def, j, prof;
      if (d.k === 'apre' || d.k === 'dato' || d.k === 'testa') return testa;
      if (d.k === 'richiamo' || d.k === 'rigo') return true;
      if (d.k === 'rip') {
        if (!testa) return false;
        for (j = i + 1, prof = 0; j < z; j++) if (pz[j].k === 'c') {
          var e = pz[j].cd.def;
          if (e.k === 'rip') prof++;
          else if (e.k === 'chiude' && e.rip) { if (!prof) return false; prof--; }
        }
        return true;
      }
      if (d.k !== 'chiude' || d.s) return false;
      if (d.sez) return true;
      if (d.rip) {
        if (testa) return true;
        for (j = i - 1, prof = 0; j >= a; j--) if (pz[j].k === 'c') {
          var f = pz[j].cd.def;
          if (f.k === 'chiude' && f.rip) prof++;
          else if (f.k === 'rip') { if (!prof) return false; prof--; }
        }
        return true;
      }
      // {fine} generico: se sulla riga non ha niente da chiudere e non ci sono stili aperti, chiude la parte o la ripetizione
      if (aperti.some(function (x) { return x.k === 'st'; })) return false;
      if (testa) return true;
      for (j = a, prof = 0; j < i; j++) if (pz[j].k === 'c') {
        var g = pz[j].cd.def;
        if (g.k === 'stile' || g.k === 'rip') prof++;
        else if (g.k === 'chiude' && !g.sez && prof) prof--;
      }
      return !prof;
    }
    function soloSpazi(p) { return p.k === 't' && !p.t.trim(); }
    function rigaDiTesto(v) {
      var pz = v.pezzi, n = v.n, a = 0, z = pz.length, i, coda = [], tolti = false;
      var ap = aperti.filter(function (x) { return x.k === 'st' || x.k === 'rip'; });      // per l'editor: stili e ripetizioni aperti qui
      while (true) {
        for (i = a; i < z && soloSpazi(pz[i]); i++);
        if (i >= z || pz[i].k !== 'c' || !daSolo(pz, i, a, z, true)) break;
        codiceDiRiga(pz[i], n); a = i + 1; tolti = true;
      }
      while (true) {
        for (i = z - 1; i >= a && soloSpazi(pz[i]); i--);
        if (i < a || pz[i].k !== 'c' || !daSolo(pz, i, a, z, false)) break;
        coda.unshift(pz[i]); z = i;
      }
      pz = pz.slice(a, z);
      if (tolti && pz.length && pz[0].k === 't') pz[0] = { k: 't', t: pz[0].t.replace(/^\s+/, '') };
      if (coda.length && pz.length && pz[pz.length - 1].k === 't') pz[pz.length - 1] = { k: 't', t: pz[pz.length - 1].t.replace(/\s+$/, '') };
      var haCodici = tolti || coda.length || pz.some(function (p) { return p.k === 'c'; });
      enfasi(pz);
      // i pezzi della riga: come sempre { c: accordo, t: testo }; in più r = i tratti di testo con il loro stile
      var segs = [], chord = '', txt = '', runs = [], chiavi = [], conStile = false, enf = [], ripIn = [], ordine = [];
      function tratto(t, extra) {
        var st = {}, k;
        aperti.forEach(function (x) { if (x.k !== 'st') return; if (x.s === 'col' || x.s === 'ev') { if (x.v) st[x.s] = x.v; } else st[x.s] = 1; });
        enf.forEach(function (e) { st[e === 2 ? 'g' : 'c'] = 1; });
        if (extra) for (k in extra) st[k] = extra[k];
        var chiave = JSON.stringify(st), u = runs.length - 1;
        if (chiave !== '{}') conStile = true;
        if (!st.nt && !st.mk) txt += t;
        if (u >= 0 && chiavi[u] === chiave && !st.mk) { runs[u].t += t; return; }
        st.t = t; runs.push(st); chiavi.push(chiave);
      }
      function chiudiPezzo() {
        if (txt || chord || runs.length) {
          var s = { c: chord, t: txt };
          if (conStile) s.r = runs;
          segs.push(s);
        }
        txt = ''; runs = []; chiavi = []; conStile = false;
      }
      pz.forEach(function (p) {
        if (p.k === 't') { tratto(p.t); return; }
        if (p.k === 'a') { chiudiPezzo(); chord = p.c; return; }
        if (p.k === '*') {
          if (p.em === 'apre') enf.push(p.n);
          else if (p.em === 'chiude') { var q = enf.lastIndexOf(p.n); if (q >= 0) enf.length = q; }
          else tratto(p.t);
          return;
        }
        var d = p.cd.def, ult = ordine.length ? ordine[ordine.length - 1] : null, w;
        if (d.k === 'stile') ordine.push(stileApri(p, n));
        else if (d.k === 'nota') { if (p.cd.val) tratto(p.cd.val, { nt: 1 }); }
        else if (d.k === 'rip') {
          var volte = 2;
          if (p.cd.val) { if (/^\d{1,2}$/.test(p.cd.val) && +p.cd.val >= 2) volte = +p.cd.val; else avviso(n, '{ripeti} vuole il numero delle volte, per esempio {ripeti: 2}'); }
          ripIn.push(volte); ordine.push('rip'); tratto('', { mk: 'A' });
        } else if (d.k === 'chiude' && d.s) {
          chiudi(p, n);
          ordine = ordine.filter(function (x) { return x === 'rip' || aperti.indexOf(x) >= 0; });
        } else if (d.k === 'chiude' && (d.rip || (!d.sez && ult === 'rip'))) {
          if (ripIn.length) { tratto('', { mk: 'Z', n: ripIn.pop() }); w = ordine.lastIndexOf('rip'); if (w >= 0) ordine.splice(w, 1); }
          else avviso(n, '{fine ripeti} in mezzo alla riga senza un {ripeti} sulla stessa riga: mettilo in fondo alla riga o su una riga sua');
        } else if (d.k === 'chiude' && !d.sez) {
          // {fine} in mezzo alla riga: chiude l'ultimo stile aperto
          if (ult) { togli(aperti, ult); ordine.pop(); }
          else {
            for (w = aperti.length - 1; w >= 0 && aperti[w].k !== 'st'; w--);
            if (w >= 0) aperti.splice(w, 1); else avviso(n, '{fine} in mezzo alla riga senza niente da chiudere: per chiudere una parte mettilo su una riga sua');
          }
        } else {
          avviso(n, '{' + p.cd.nome.replace(/_/g, ' ') + '} va scritto da solo su una riga (o all\u2019inizio della riga)');
          tratto(p.raw);
        }
      });
      while (ripIn.length) { tratto('', { mk: 'Z', n: ripIn.pop() }); avviso(n, '{ripeti} in mezzo alla riga senza {fine ripeti}: vale fino alla fine della riga', 'nota'); }
      chiudiPezzo();
      if (segs.length || !haCodici) {
        if (!cur) push(sez ? SEZIONI[sez.tipo].cls : 'verse');
        bersaglio().push(nascosto(nascosto(segs, 'rg', n), 'ap', ap));
        if (sez) sez.pieno = true;
      }
      coda.forEach(function (t) { codiceDiRiga(t, n); });
    }
    voci.forEach(function (v) {
      if (v.tipo === 'vuota') vuota();
      else if (v.tipo === 'rit') commento(v.t, false, v.n);
      else if (v.tipo === 'cod') codiceDiRiga(v.tok, v.n);
      else rigaDiTesto(v);
    });
    // in fondo al canto si chiude quello che è rimasto aperto
    stiliAuto();
    if (sez) chiudiSezione(true); else fineBlocco();
    var rb;
    while ((rb = aperti.filter(function (x) { return x.k === 'rip'; }).pop())) chiudiRip(rb, true);
    avvisi.sort(function (x, y) { return x.riga - y.riga; });
    memo = { b: body, r: { blocchi: radice, avvisi: avvisi, meta: meta } };
    return memo.r;
  }
  // i blocchi in fila come una volta (strofe, cori e note; le ripetizioni sciolte): servono a chi vuole solo il testo
  function parseBody(body) {
    var out = [];
    (function giu(lista) {
      lista.forEach(function (b) {
        if (b.type === 'rip') { giu(b.blocks); return; }
        if (b.type === 'rigo') return;
        if (!b.lines || !b.lines.some(function (l) { return l && !Array.isArray(l); })) { out.push(b); return; }
        var c = {}, k; for (k in b) c[k] = b[k];
        c.lines = [];
        (function righe(ls) { ls.forEach(function (l) { if (l && l.rip) righe(l.lines); else if (!l || Array.isArray(l)) c.lines.push(l); }); })(b.lines);
        out.push(c);
      });
    })(parse(body).blocchi);
    return out;
  }

  // una riga senza codici: i pezzi { c: accordo, t: testo }
  function parseLine(line) {
    var segs = [];
    var re = /\[([^\]]*)\]/g, m, last = 0, chord = '';
    while ((m = re.exec(line))) {
      var txt = line.slice(last, m.index);
      if (txt || chord || segs.length === 0) { if (txt || chord) segs.push({ c: chord, t: txt }); }
      chord = m[1];
      last = re.lastIndex;
    }
    var rest = line.slice(last);
    if (rest || chord) segs.push({ c: chord, t: rest });
    return segs;
  }

  function plainText(body) {
    return (body || '').replace(/\r/g, '').split('\n').filter(function (l) {
      return !/^\s*\{.*\}\s*$/.test(l);
    }).map(function (l) { return l.indexOf('{') < 0 && l.indexOf('*') < 0 ? l.replace(/\[[^\]]*\]/g, '') : testoRiga(l); }).join('\n');
  }

  function hasBracketChords(text) {
    text = String(text || '').replace(/^[ \t]*\{\s*(?:rigo|rigo[ _]musicale|pentagramma)\s*:[^\n]*$/gim, '');
    return /\[[^\]\n]{1,12}\]/.test(text) && (text.match(/\[[^\]\n]{1,12}\]/g) || []).some(function (x) { return CHORD_RE.test(x.slice(1, -1).trim()); });
  }

  function countChordLines(text) {
    return text.replace(/\r/g, '').split('\n').filter(isChordLine).length;
  }

  // accordi sopra il testo -> ChordPro
  function convertChordsOver(text) {
    var lines = text.replace(/\r/g, '').replace(/\t/g, '    ').split('\n');
    var out = [];
    for (var i = 0; i < lines.length; i++) {
      var l = lines[i];
      if (isChordLine(l)) {
        var next = lines[i + 1];
        var chords = [];
        var re = /\S+/g, m;
        while ((m = re.exec(l))) chords.push({ pos: m.index, c: m[0] });
        if (next !== undefined && next.trim() && !isChordLine(next) && !/^\s*\{/.test(next)) {
          var lyric = next;
          var maxPos = chords[chords.length - 1].pos;
          while (lyric.length < maxPos) lyric += ' ';
          var res = '';
          var prev = 0;
          for (var k = 0; k < chords.length; k++) {
            var ch = chords[k];
            var tok = ch.c.replace(/^\(|\)$/g, '');
            res += lyric.slice(prev, ch.pos) + (CHORD_RE.test(tok) ? '[' + tok + ']' : '[' + ch.c + ']');
            prev = ch.pos;
          }
          res += lyric.slice(prev);
          out.push(res.replace(/\s+$/, ''));
          i++;
        } else {
          out.push(chords.map(function (x) { return '[' + x.c + ']'; }).join(' '));
        }
      } else {
        out.push(l.replace(/\s+$/, ''));
      }
    }
    return out.join('\n');
  }

  // ChordPro -> accordi sopra il testo (per condividere come testo semplice)
  function toChordsOver(body) {
    var out = [], numero = '';
    (body || '').replace(/\r/g, '').split('\n').forEach(function (line) {
      var cd = rigaCodice(line);
      if (cd) {
        var d = cd.def, v = cd.val;
        if (!d) return;
        if (d.k === 'apre') {
          if (d.sez === 'coro') out.push(v || 'Rit.:');
          else if (d.sez === 'strofa') { if (/^\d{1,3}$/.test(v)) numero = v; else if (v) out.push(v + ':'); }
          else out.push((v || SEZIONI[d.sez].eti) + ':');
        } else if (d.k === 'richiamo') out.push(v || 'Rit.');
        else if (d.k === 'nota') out.push('(' + v + ')');
        else if (d.k === 'rip') out.push('(ripeti ' + (/^\d{1,2}$/.test(v) && +v >= 2 ? v : '2') + ' volte)');
        else if (d.k === 'chiude' && d.rip) out.push('(fine della ripetizione)');
        else if (d.k === 'dato' && v) out.push('(' + (d.d === 'capo' ? 'Capotasto ' + v : d.d === 'tempo' && !/^\d{2,3}$/.test(v) ? 'Tempo ' + v : v + ' battiti al minuto') + ')');
        else if (d.k === 'rigo') out.push('(' + (global.Rigo ? global.Rigo.descrivi(v) : '\u266a rigo musicale') + ')');
        return;
      }
      // i codici e gli asterischi dell'enfasi in mezzo alla riga non si scrivono; le note restano tra parentesi
      var pz = line.indexOf('{') < 0 && line.indexOf('*') < 0 ? null : enfasi(pezziRiga(line));
      var segs;
      if (!pz) segs = /\[/.test(line) ? parseLine(line) : null;
      else {
        segs = []; var chord = '', txt = '', aperte = [];
        pz.forEach(function (p) {
          if (p.k === 'a') { if (txt || chord) segs.push({ c: chord, t: txt }); chord = p.c; txt = ''; }
          else if (p.k === 't') txt += p.t;
          else if (p.k === '*') { if (!p.em) txt += p.t; }
          else if (p.cd.def.k === 'nota') txt += '(' + p.cd.val + ')';
          else if (p.cd.def.k === 'rip') { aperte.push(/^\d{1,2}$/.test(p.cd.val) && +p.cd.val >= 2 ? p.cd.val : '2'); txt += '\u2016: '; }
          else if (p.cd.def.k === 'chiude' && (p.cd.def.rip || (!p.cd.def.sez && !p.cd.def.s)) && aperte.length) txt += ' :\u2016 \u00d7' + aperte.pop();
          else if (p.cd.def.k === 'apre' && p.cd.def.sez === 'strofa' && /^\d{1,3}$/.test(p.cd.val)) numero = p.cd.val;
          else if (p.cd.def.k === 'apre' && p.cd.def.sez !== 'strofa') txt += (p.cd.val || SEZIONI[p.cd.def.sez].eti || 'Rit.') + ': ';
        });
        if (txt || chord) segs.push({ c: chord, t: txt });
        if (!segs.some(function (s) { return s.c; })) { line = segs.map(function (s) { return s.t; }).join('').replace(/\s+$/, ''); segs = null; if (!line.trim()) return; }
      }
      if (numero && (segs ? segs.some(function (s) { return s.t.trim(); }) : line.trim())) {
        if (segs) { var pr = segs[0]; if (pr.c) segs.unshift({ c: '', t: numero + '. ' }); else pr.t = numero + '. ' + pr.t.replace(/^\s+/, ''); }
        else line = numero + '. ' + line.replace(/^\s+/, '');
        numero = '';
      }
      if (!segs) { out.push(line); return; }
      var cl = '', tl = '';
      segs.forEach(function (s) {
        if (s.c) {
          if (cl.length > tl.length) tl += ' '.repeat(cl.length - tl.length);
          while (cl.length < tl.length) cl += ' ';
          cl += s.c + ' ';
        }
        tl += s.t;
      });
      out.push(cl.replace(/\s+$/, ''));
      out.push(tl);
    });
    return out.join('\n');
  }

  // file .cho/.txt con uno o più canti
  function parseSongFile(text, defaults) {
    defaults = defaults || {};
    text = text.replace(/\r/g, '').replace(/^\uFEFF/, '');
    var parts = [];
    var cur = [];
    function eTitolo(x) { var c = rigaCodice(x); return !!(c && c.def && c.def.k === 'testa' && c.def.campo === 'title' && c.val); }
    text.split('\n').forEach(function (l) {
      if (/^\s*\{\s*(new_song|ns|nuovo_canto|nuovo canto)\s*\}\s*$/i.test(l)) { parts.push(cur); cur = []; return; }
      if (eTitolo(l) && cur.some(eTitolo)) { parts.push(cur); cur = []; }
      cur.push(l);
    });
    parts.push(cur);
    var songs = [];
    parts.forEach(function (ls) {
      if (!ls.join('').trim()) return;
      var s = { title: '', book: defaults.book || '', number: '', key: '', keywords: '', author: '' };
      var body = [];
      ls.forEach(function (l) {
        var cd = rigaCodice(l);
        if (cd && cd.def && cd.def.k === 'testa' && cd.val) {
          var campo = cd.def.campo, v = cd.val;
          if (!campo) { var mm = /^(\S+)\s+(.*)$/.exec(v), dm = mm ? CODICI[nomeCodice(mm[1])] : null; if (dm && dm.k === 'testa' && dm.campo) { campo = dm.campo; v = mm[2]; } }
          if (campo) { s[campo] = v; return; }
        }
        body.push(l);
      });
      while (body.length && !body[0].trim()) body.shift();
      if (!s.title && body.length) {
        var first = body[0].trim();
        var nm = /^(\d+)\s*[.)\-–]?\s+(.+)$/.exec(first);
        if (nm) { s.number = s.number || nm[1]; s.title = nm[2]; } else s.title = first;
        body.shift();
      }
      var b = body.join('\n').replace(/\s+$/, '');
      if (!hasBracketChords(b) && countChordLines(b) > 0) b = convertChordsOver(b);
      s.body = b;
      songs.push(s);
    });
    return songs;
  }

  function toChordPro(song) {
    var h = ['{title: ' + song.title + '}'];
    if (song.book) h.push('{book: ' + song.book + '}');
    if (song.number) h.push('{number: ' + song.number + '}');
    if (song.key) h.push('{key: ' + song.key + '}');
    if (song.author) h.push('{artist: ' + song.author + '}');
    if (song.keywords) h.push('{keywords: ' + song.keywords + '}');
    return h.join('\n') + '\n\n' + (song.body || '') + '\n';
  }

  // ---------- per l'editor in modalità visuale (PC 1.20 / APK 0.25) ----------
  // Una riga del testo divisa in quello che si legge (vis) e nei codici che non si vedono (accordi, stili, note e
  // ripetizioni in mezzo alla riga), ognuno agganciato alla lettera davanti alla quale sta. Rimessi insieme con
  // sorgenteRiga ridanno la riga identica: l'editor visuale lavora così sullo stesso testo dell'editor a codici.
  //   modelloRiga(riga) -> { tipo: 'testo'|'nota'|'codice', pre, vis, tok: [{ p, raw, k: 'a'|'c'|'*', c, cd, n, em }], post }
  //   tipo 'nota': {nota: ...} su una riga sua (si scrive il testo della nota); tipo 'codice': un altro codice da solo
  function modelloRiga(riga) {
    riga = String(riga === undefined || riga === null ? '' : riga);
    var m = { tipo: 'testo', pre: '', vis: '', tok: [], post: '' };
    var cd = rigaCodice(riga);
    if (cd) {
      var i = riga.indexOf(':'), j = riga.lastIndexOf('}');
      if (cd.def && cd.def.k === 'nota' && i >= 0 && i < j) {
        var dentro = riga.slice(i + 1, j), a = dentro.length - dentro.replace(/^\s+/, '').length, z = dentro.replace(/\s+$/, '').length;
        if (z < a) z = a;
        m.tipo = 'nota'; m.pre = riga.slice(0, i + 1 + a); m.vis = dentro.slice(a, z); m.post = dentro.slice(z) + riga.slice(j);
        return m;
      }
      m.tipo = 'codice'; m.pre = riga; m.cd = cd;
      return m;
    }
    enfasi(pezziRiga(riga)).forEach(function (p) {
      if (p.k === 't' || (p.k === '*' && !p.em)) { m.vis += p.t; return; }
      if (p.k === 'a') m.tok.push({ p: m.vis.length, raw: '[' + p.c + ']', k: 'a', c: p.c });
      else if (p.k === 'c') m.tok.push({ p: m.vis.length, raw: p.raw, k: 'c', cd: p.cd });
      else m.tok.push({ p: m.vis.length, raw: p.t, k: '*', n: p.n, em: p.em });
    });
    return m;
  }
  // per posizione, senza cambiare l'ordine dei codici che stanno nello stesso punto
  function ordinaTok(tok) {
    return tok.map(function (t, i) { return [t, i]; }).sort(function (x, y) { return x[0].p - y[0].p || x[1] - y[1]; }).map(function (x) { return x[0]; });
  }
  function sorgenteRiga(m) {
    var out = m.pre, i = 0;
    ordinaTok(m.tok).forEach(function (t) { var p = Math.max(i, Math.min(m.vis.length, t.p)); out += m.vis.slice(i, p) + t.raw; i = p; });
    return out + m.vis.slice(i) + m.post;
  }
  // Il testo che si legge è cambiato (si è scritto, cancellato, incollato): i codici restano agganciati alle loro
  // lettere. cursore = dove sta il cursore dopo la modifica: dice in che punto si è scritto quando il testo da solo
  // non basta a capirlo (una lettera tolta da "ll"). Di solito quello che si scrive in un punto dove stanno dei codici
  // va davanti a loro (prende lo stile della lettera di prima, e l'accordo resta sulla sua sillaba); dopo = true:
  // va dopo (si e' appena chiuso li' un codice scrivendolo a mano, e si continua a scrivere).
  function ritoccaRiga(m, nv, cursore, dopo) {
    nv = String(nv);
    var v0 = m.vis, n0 = v0.length, n1 = nv.length, lim = Math.min(n0, n1), sf = 0, pf = 0;
    var s0 = cursore === undefined || cursore === null ? -1 : n1 - cursore;
    if (s0 >= 0 && s0 <= lim && v0.slice(n0 - s0) === nv.slice(n1 - s0)) sf = s0;
    else while (sf < lim && v0.charCodeAt(n0 - 1 - sf) === nv.charCodeAt(n1 - 1 - sf)) sf++;
    while (pf < lim - sf && v0.charCodeAt(pf) === nv.charCodeAt(pf)) pf++;
    var fin = n0 - sf, delta = n1 - n0;      // tolte le lettere da pf a fin, al loro posto ce ne sono n1 - sf - pf
    var r = { tipo: m.tipo, pre: m.pre, vis: nv, tok: [], post: m.post };
    if (m.cd) r.cd = m.cd;
    m.tok.forEach(function (t) {
      var c = {}, k;
      for (k in t) c[k] = t[k];
      if (t.p < pf) c.p = t.p;
      else if (t.p < fin) c.p = pf;
      else if (fin === pf && t.p === pf && (dopo || (t.k === 'a' && pf === n0))) c.p = t.p;      // scrivendo in fondo alla riga, l'accordo che stava in fondo resta dov'era
      else c.p = t.p + delta;
      r.tok.push(c);
    });
    r.tok = ordinaTok(r.tok);
    return r;
  }
  // dal punto del testo che si legge al punto della riga scritta (dopo = dopo i codici agganciati lì), e viceversa
  function srcDi(m, off, dopo) {
    var n = m.pre.length + off;
    m.tok.forEach(function (t) { if (t.p < off || (dopo && t.p === off)) n += t.raw.length; });
    return n;
  }
  function visDi(m, src) {
    var s = m.pre.length, i = 0, k, t;
    if (src <= s) return 0;
    for (k = 0; k < m.tok.length; k++) {
      t = m.tok[k];
      if (src <= s + (t.p - i)) return i + (src - s);
      s += t.p - i; i = t.p;
      if (src < s + t.raw.length) return i;
      s += t.raw.length;
    }
    return Math.max(0, Math.min(m.vis.length, i + (src - s)));
  }
  // Le coppie di codici che si aprono e si chiudono dentro la riga (stili, ripetizioni) e le note in mezzo alla riga:
  //   -> [{ tipo: 'stile'|'rip'|'nota', s, val, a, b, io, ic }]   a, b = da quale lettera a quale; io, ic = i due codici in m.tok
  function coppieRiga(m) {
    var out = [], pila = [];
    function chiudi(q, t, i) { var x = pila.splice(q, 1)[0]; x.b = t.p; x.ic = i; out.push(x); }
    m.tok.forEach(function (t, i) {
      var q;
      if (t.k === '*') {
        if (t.em === 'apre') pila.push({ tipo: 'stile', s: t.n === 2 ? 'g' : 'c', val: '', a: t.p, io: i, ast: t.n });
        else if (t.em === 'chiude') { for (q = pila.length - 1; q >= 0; q--) if (pila[q].ast === t.n) { chiudi(q, t, i); break; } }
        return;
      }
      if (t.k !== 'c' || !t.cd || !t.cd.def) return;
      var d = t.cd.def;
      if (d.k === 'stile') pila.push({ tipo: 'stile', s: d.s, val: t.cd.val, a: t.p, io: i });
      else if (d.k === 'rip') pila.push({ tipo: 'rip', val: t.cd.val, a: t.p, io: i });
      else if (d.k === 'nota') out.push({ tipo: 'nota', val: t.cd.val, a: t.p, b: t.p, io: i, ic: i });
      else if (d.k === 'chiude' && !d.sez) {
        for (q = pila.length - 1; q >= 0; q--) {
          var x = pila[q];
          if (x.ast) continue;
          if (d.s ? (x.tipo === 'stile' && x.s === d.s) : d.rip ? x.tipo === 'rip' : true) { chiudi(q, t, i); break; }
        }
      }
    });
    return out.sort(function (x, y) { return x.a - y.a || x.io - y.io; });
  }
  function stessoColore(s, v1, v2) {
    if (s === 'col') return coloreNome(v1) === coloreNome(v2);
    if (s === 'ev') return ((v1 && coloreNome(v1, EVIDENZE)) || 'giallo') === ((v2 && coloreNome(v2, EVIDENZE)) || 'giallo');
    return true;
  }
  // mette un codice nel punto p: davanti agli altri codici che stanno lì (prima) oppure dopo
  function mettiTok(tok, p, raw, prima) {
    var i;
    if (prima) for (i = 0; i < tok.length && tok[i].p < p; i++);
    else for (i = tok.length; i > 0 && tok[i - 1].p > p; i--);
    tok.splice(i, 0, { p: p, raw: raw });
  }
  function rifatta(m, tok) { return modelloRiga(sorgenteRiga({ pre: m.pre, vis: m.vis, tok: tok, post: m.post })); }
  // Lo stile s ('g' 'c' 's' 'col' 'ev') sulle lettere da a fino a b. Se quelle lettere ce l'hanno già tutte, da una
  // coppia di codici scritta nella riga, lo toglie da lì; altrimenti lo mette. -> { m: la riga nuova, tolto }
  function stileRiga(m, a, b, s, val) {
    var nome = STILI[s], dentro = null, tok = m.tok.slice();
    if (!nome || m.tipo !== 'testo' || !(b > a)) return { m: m, tolto: false };
    coppieRiga(m).forEach(function (x) { if (x.tipo === 'stile' && x.s === s && x.a <= a && x.b >= b && (!dentro || x.a >= dentro.a)) dentro = x; });
    var apre = '{' + nome + (val ? ': ' + val : '') + '}', chiude = '{fine_' + nome + '}';
    if (dentro && stessoColore(s, dentro.val, val)) {
      // gli asterischi vogliono stare attaccati alle parole: se la coppia si spezza diventa una coppia di codici
      var to = m.tok[dentro.io], tc = m.tok[dentro.ic], ao = to.k === '*' ? '{' + nome + '}' : to.raw, ac = tc.k === '*' ? chiude : tc.raw;
      tok.splice(tok.indexOf(tc), 1); tok.splice(tok.indexOf(to), 1);
      if (dentro.a < a) { mettiTok(tok, dentro.a, ao, false); mettiTok(tok, a, ac, true); }
      if (dentro.b > b) { mettiTok(tok, b, ao, false); mettiTok(tok, dentro.b, ac, true); }
      return { m: rifatta(m, tok), tolto: true };
    }
    mettiTok(tok, a, apre, false); mettiTok(tok, b, chiude, true);
    return { m: rifatta(m, tok), tolto: false };
  }
  // toglie una coppia di coppieRiga (o una nota in mezzo alla riga)
  function togliCoppia(m, x) {
    return rifatta(m, m.tok.filter(function (t, i) { return i !== x.io && i !== x.ic; }));
  }

  // Le sillabe di una riga: dove cominciano, come sono scritte e come si cantano (tra una parola che finisce per
  // vocale e una che comincia per vocale si canta una sillaba sola). sillabe(parola) -> ['Si', 'gno', 're'];
  // se manca, una parola vale una sillaba.
  var VOCALI = 'aeiou\u00e0\u00e1\u00e8\u00e9\u00ec\u00ed\u00f2\u00f3\u00f9\u00fa';
  function sillabeRiga(vis, sillabe) {
    var scritte = [], re = /\S+/g, m;
    while ((m = re.exec(vis))) {
      var w = m[0], lett = w.replace(/[^A-Za-z\u00c0-\u024f]/g, '').toLowerCase(), ss = null, off = m.index;
      if (!lett) continue;
      try { ss = sillabe ? sillabe(w) : null; } catch (e) { ss = null; }
      if (!ss || !ss.length || ss.join('') !== w) ss = [w];
      for (var i = 0; i < ss.length; i++) {
        scritte.push({ a: off, ini: i === 0, vs: i === 0 && VOCALI.indexOf(lett.replace(/^h/, '').charAt(0)) >= 0, ve: i === ss.length - 1 && VOCALI.indexOf(lett.charAt(lett.length - 1)) >= 0 });
        off += ss[i].length;
      }
    }
    return { scritte: scritte, cantate: scritte.filter(function (s, k) { return !(k > 0 && s.ini && s.vs && scritte[k - 1].ve); }) };
  }
  // Gli accordi della prima strofa che ne ha, messi sulle altre strofe che non ne hanno nessuno: riga per riga, ogni
  // accordo sulla sillaba che ha lo stesso posto nella riga. Non tocca i cori, i ponti e le strofe che hanno già accordi.
  //   -> { testo, strofe, righe }  oppure  { errore: 'prima' (nessuna strofa ha accordi) | 'niente' (nessuna strofa da riempire) }
  function copiaAccordi(testo, sillabe) {
    var righe = String(testo === undefined || testo === null ? '' : testo).replace(/\r/g, '').split('\n'), strofe = [];
    (function giu(lista) {
      lista.forEach(function (b) {
        if (b.type === 'rip') { giu(b.blocks); return; }
        if (b.type !== 'verse' || b.sez) return;
        var ls = [];
        (function rr(x) {
          x.forEach(function (l) {
            if (l && l.rip) rr(l.lines);
            else if (Array.isArray(l) && l.rg && l.some(function (s) { return s.t && s.t.trim(); })) ls.push(l);
          });
        })(b.lines);
        if (ls.length) strofe.push(ls);
      });
    })(parse(righe.join('\n')).blocchi);
    function conAccordi(ls) { return ls.some(function (l) { return l.some(function (s) { return s.c; }); }); }
    var modello = null, fatte = 0, nrighe = 0;
    strofe.some(function (ls) { if (conAccordi(ls)) { modello = ls; return true; } return false; });
    if (!modello) return { errore: 'prima' };
    strofe.forEach(function (ls) {
      if (ls === modello || conAccordi(ls)) return;
      var toccata = false;
      ls.forEach(function (l, j) {
        if (j >= modello.length) return;
        var mm = modelloRiga(righe[modello[j].rg - 1]), tm = modelloRiga(righe[l.rg - 1]);
        if (mm.tipo !== 'testo' || tm.tipo !== 'testo') return;
        var acc = mm.tok.filter(function (t) { return t.k === 'a' && t.c.trim(); });
        if (!acc.length) return;
        var M = sillabeRiga(mm.vis, sillabe), T = sillabeRiga(tm.vis, sillabe), um, ut, prop = false;
        if (M.cantate.length === T.cantate.length) { um = M.cantate; ut = T.cantate; }
        else if (M.scritte.length === T.scritte.length) { um = M.scritte; ut = T.scritte; }
        else { um = M.cantate; ut = T.cantate; prop = true; }      // righe di lunghezza diversa: in proporzione
        var fineM = mm.vis.replace(/\s+$/, '').length, fineT = tm.vis.replace(/\s+$/, '').length, tok = tm.tok.slice();
        acc.forEach(function (t) {
          var i = -1, q = fineT;
          if (t.p >= fineM) i = um.length;      // in fondo alla riga
          else um.forEach(function (u, k) { if (u.a <= t.p) i = k; });
          if (i < 0) i = 0;
          if (i < um.length && ut.length) {
            if (prop) i = Math.min(ut.length - 1, Math.round(i * ut.length / um.length));
            if (i < ut.length) q = ut[i].a;
          }
          mettiTok(tok, q, '[' + t.c + ']', false);
        });
        righe[l.rg - 1] = sorgenteRiga({ pre: tm.pre, vis: tm.vis, tok: tok, post: tm.post });
        nrighe++; toccata = true;
      });
      if (toccata) fatte++;
    });
    if (!fatte) return { errore: 'niente' };
    return { testo: righe.join('\n'), strofe: fatte, righe: nrighe };
  }

  // ---------- stili e ripetizioni su una riga intera, con i due codici su righe loro (per l'editor visuale) ----------
  // la riga numero n del testo tra i blocchi letti (con .ap: gli stili e le ripetizioni aperti quando la riga comincia)
  function trovaRiga(blocchi, n) {
    var r = null;
    (function giu(lista) {
      lista.forEach(function (b) {
        if (r) return;
        if (b.type === 'rip') { giu(b.blocks); return; }
        if (!b.lines) return;
        (function rr(ls) { ls.forEach(function (l) { if (r || !l) return; if (Array.isArray(l)) { if (l.rg === n) r = l; } else if (l.rip) rr(l.lines); }); })(b.lines);
      });
    })(blocchi);
    return r;
  }
  // Lo stile K ('g' 'c' 's' 'col' 'ev') o la ripetizione ('rip') sulla riga n (da 1) tutta intera.
  // Se la riga è già dentro una parte così (anche lunga più righe) la toglie da lì; se sta subito sotto o subito
  // sopra una parte uguale la allarga fino a lei; altrimenti scrive i due codici, uno sopra e uno sotto.
  //   -> { testo, n (dove sta ora la riga), fatto: 'messo'|'tolto'|'cambiato' }   oppure null se n non è una riga di testo
  function avvolgiRiga(testo, n, K, val) {
    var righe = String(testo === undefined || testo === null ? '' : testo).replace(/\r/g, '').split('\n');
    var rip = K === 'rip', nome = rip ? 'ripeti' : STILI[K];
    if (!nome) return null;
    var riga = trovaRiga(parse(righe.join('\n')).blocchi, n);
    if (!riga) return null;
    var k = n - 1, chiude = '{fine_' + nome + '}';
    function valore(v) { return rip ? String(v || 2) : K === 'col' ? (coloreNome(v) || v || '') : K === 'ev' ? ((v && coloreNome(v, EVIDENZE)) || 'giallo') : ''; }
    function apre(v) { v = valore(v); return '{' + nome + (rip || K === 'col' || (K === 'ev' && v !== 'giallo') ? ': ' + v : '') + '}'; }
    // il codice che sta da solo sulla riga i, se apre o chiude una parte come questa
    function cod(i) { var c = i >= 0 && i < righe.length ? rigaCodice(righe[i]) : null; return c && c.def ? c : null; }
    function eApre(i) { var c = cod(i); return !!c && (rip ? c.def.k === 'rip' : c.def.k === 'stile' && c.def.s === K); }
    function eChiude(i) { var c = cod(i); return !!c && c.def.k === 'chiude' && (rip ? !!c.def.rip : c.def.s === K); }
    function uguale(i) { return rip || K === 'g' || K === 'c' || K === 's' || valore(cod(i).val) === valore(val); }
    function fatto(i, come) { return { testo: righe.join('\n'), n: i + 1, fatto: come }; }
    var dentro = null;
    (riga.ap || []).forEach(function (x) { if (rip ? x.k === 'rip' : x.k === 'st' && x.s === K) dentro = x; });
    if (dentro) {
      var o = dentro.riga - 1, fz = rip ? (dentro.nodo && dentro.nodo.rgz) || 0 : dentro.fz || 0;
      if (!rip && (K === 'col' || K === 'ev') && valore(dentro.v) !== valore(val)) {
        // un altro colore: se la parte è fatta solo di questa riga le cambia il colore, altrimenti la riga prende il suo dentro l'altra
        if (o === k - 1 && eApre(o) && fz === n + 1 && eChiude(k + 1)) { righe[o] = apre(val); return fatto(k, 'cambiato'); }
        righe.splice(k, 0, apre(val)); righe.splice(k + 2, 0, chiude);
        return fatto(k + 1, 'messo');
      }
      // fuori dalla parte: una chiusura sopra la riga e una nuova apertura sotto; poi via le coppie rimaste senza righe
      var ria = rip ? '{ripeti: ' + ((dentro.nodo && (dentro.nodo.rip || dentro.nodo.n)) || 2) + '}' : (eApre(o) ? righe[o].trim() : apre(dentro.v));
      righe.splice(k, 0, chiude); righe.splice(k + 2, 0, ria);
      var i = k + 1, j = k + 2;      // i = la riga, j = la nuova apertura
      if (o === k - 1 && eApre(o)) { righe.splice(o, 2); i -= 2; j -= 2; }
      var sotto = cod(j + 1);
      if (fz === n + 1 && eChiude(j + 1)) righe.splice(j, 2);
      else if (!fz && (j + 1 >= righe.length || !righe[j + 1].trim() || (sotto && (sotto.def.k === 'apre' || sotto.def.k === 'richiamo' || (sotto.def.k === 'chiude' && sotto.def.sez))))) righe.splice(j, 1);
      return fatto(i, 'tolto');
    }
    // la riga subito sotto una parte uguale, o subito sopra: la parte si allarga
    var sopra = eChiude(k - 1), giu = eApre(k + 1), q;
    if (sopra) { for (q = k - 2; q >= 0 && !eApre(q); q--); if (q < 0 || !uguale(q)) sopra = false; }
    if (giu && (!uguale(k + 1) || (rip && cod(k + 2)))) giu = false;      // {ripeti} subito sopra {coro} ripete quella parte: non si tocca
    if (sopra) {
      q = righe[k - 1]; righe[k - 1] = righe[k]; righe[k] = q;
      if (giu) righe.splice(k, 2);      // sotto ne ricomincia una uguale: diventano una sola
      return fatto(k - 1, 'messo');
    }
    if (giu) { q = righe[k + 1]; righe[k + 1] = righe[k]; righe[k] = q; return fatto(k + 1, 'messo'); }
    righe.splice(k, 0, apre(val)); righe.splice(k + 2, 0, chiude);
    return fatto(k + 1, 'messo');
  }

  global.Chords = {
    parseChord: parseChord, isChordLine: isChordLine, isChordToken: isChordToken,
    transformChord: transformChord, preferFlatFor: preferFlatFor, keyLabel: keyLabel,
    detectNotation: detectNotation, parseBody: parseBody, parseLine: parseLine, parse: parse, pezzi: function (riga) { return enfasi(pezziRiga(String(riga))); }, modelloRiga: modelloRiga, sorgenteRiga: sorgenteRiga, ritoccaRiga: ritoccaRiga,
    srcDi: srcDi, visDi: visDi, coppieRiga: coppieRiga, stileRiga: stileRiga, togliCoppia: togliCoppia, copiaAccordi: copiaAccordi,
    avvolgiRiga: avvolgiRiga, rigaCanto: function (testo, n) { return trovaRiga(parse(testo).blocchi, n); },
    colori: COLORI, evidenze: EVIDENZE, coloreNome: coloreNome, nomeCodice: nomeCodice, rigaCodice: rigaCodice, keyIndex: keyIndex,
    plainText: plainText, hasBracketChords: hasBracketChords, countChordLines: countChordLines,
    convertChordsOver: convertChordsOver, toChordsOver: toChordsOver,
    parseSongFile: parseSongFile, toChordPro: toChordPro
  };
})(window);
