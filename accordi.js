/* La scheda per imparare un accordo, e gli accordi di un canto tutti in fila.
   Per chi non conosce un accordo: la tastiera del pianoforte con i tasti da premere accesi e il nome delle note, il
   diagramma della chitarra con le altre posizioni, e l'ascolto lento (una nota per volta, poi tutte insieme).

     Accordi.studia(nome, piu)          -> che cosa c'e' nell'accordo: note con il loro nome giusto (Do- ha il Mib, non
                                           il Re#), che cosa fa ognuna (terza, quinta, settima...), come si dice a parole
     Accordi.mano(nome, piu, rivolto)   -> dove mettere le mani sulla tastiera: { basso, destra: [...], dita, rivolti }
     Accordi.tastiera(accese, opz)      -> il disegno della tastiera
     Accordi.scheda(lista, i, opz)      -> apre la scheda; lista = accordi del canto { nome, scritto, semitoni }
     Accordi.elenco(lista, opz)         -> la finestra "Accordi di questo canto"

   Le prime tre non toccano la pagina: si provano con node. Il suono lo fa suona.js, le posizioni chitarra.js, la
   finestra e i colori sono quelli di app.js. */
(function (global) {
  'use strict';
  var C = global.Chords, G = global.Chitarra;
  var IT = ['Do', 'Re', 'Mi', 'Fa', 'Sol', 'La', 'Si'], EN = ['C', 'D', 'E', 'F', 'G', 'A', 'B'], NAT = [0, 2, 4, 5, 7, 9, 11];
  function mod(a, n) { return ((a % n) + n) % n; }

  // ---------------------------------------------------------------- che cosa c'e' nell'accordo
  function lettera(radice) {
    var r = String(radice), i = IT.map(function (x) { return x.toLowerCase(); }).indexOf(r.toLowerCase());
    return i >= 0 ? i : r === 'H' ? 6 : EN.indexOf(r.toUpperCase());
  }
  // il nome della nota che sta <gradi> lettere sopra la radice e suona pc. Le doppie alterazioni (Sibb, Fax) si dicono
  // con il nome semplice del tasto: chi sta imparando deve trovarlo sulla tastiera.
  function nomeNota(l0, gradi, pc, ita) {
    var l = mod(l0 + gradi, 7), d = mod(pc - NAT[l] + 6, 12) - 6, N = ita ? IT : EN;
    if (Math.abs(d) <= 1) return N[l] + (d > 0 ? '#' : d < 0 ? 'b' : '');
    var k = NAT.indexOf(pc);
    if (k >= 0) return N[k];
    return N[NAT.indexOf(mod(pc + (d > 0 ? -1 : 1), 12))] + (d > 0 ? '#' : 'b');
  }
  // che cosa fa ogni nota dell'accordo: g = quante lettere sopra la radice, n = come si chiama
  function ruolo(x, P) {
    function c(y) { return P.indexOf(y) >= 0; }
    var terza = c(3) || c(4), sett = c(10) || c(11) || (c(9) && c(3) && c(6) && !c(7));
    switch (x) {
      case 0: return { g: 0, n: 'fondamentale' };
      case 1: return { g: 1, n: 'nona minore' };
      case 2: return terza || sett ? { g: 1, n: sett ? 'nona' : 'nona aggiunta' } : { g: 1, n: 'seconda' };
      case 3: return c(4) ? { g: 1, n: 'nona aumentata' } : { g: 2, n: 'terza minore' };
      case 4: return { g: 2, n: 'terza maggiore' };
      case 5: return terza ? { g: 3, n: sett ? 'undicesima' : 'quarta aggiunta' } : { g: 3, n: 'quarta' };
      case 6: return c(7) ? { g: 3, n: 'undicesima aumentata' } : { g: 4, n: 'quinta diminuita' };
      case 7: return { g: 4, n: 'quinta' };
      case 8: return c(7) ? { g: 5, n: sett ? 'tredicesima minore' : 'sesta minore' } : { g: 4, n: 'quinta aumentata' };
      case 9: return c(3) && c(6) && !c(7) && !c(10) && !c(11) ? { g: 6, n: 'settima diminuita' } : { g: 5, n: sett ? 'tredicesima' : 'sesta' };
      case 10: return c(11) ? { g: 5, n: 'tredicesima aumentata' } : { g: 6, n: 'settima minore' };
      default: return { g: 6, n: 'settima maggiore' };
    }
  }
  function studia(nome, piu) {
    var a = G.leggi(nome, piu), c = a && C.parseChord(String(nome).trim());
    if (!a || !c) return null;
    var l0 = lettera(c.root), ita = c.root.length > 1;
    if (l0 < 0) return null;
    var P = a.piene.slice(), n7 = P.indexOf(10) >= 0 || P.indexOf(11) >= 0;
    // le note in ordine di nome: prima le tre di base, poi settima, nona, undicesima, tredicesima
    function posto(x) {
      var r = ruolo(x, P);
      return /nona/.test(r.n) ? 9 : /undicesima|quarta aggiunta/.test(r.n) ? 11 : /tredicesima/.test(r.n) ? 13 : /settima/.test(r.n) ? 7 : /sesta/.test(r.n) ? 6 : r.g;
    }
    var note = P.slice().sort(function (x, y) { return posto(x) - posto(y) || x - y; }).map(function (x) {
      var r = ruolo(x, P), pc = mod(a.pc + x, 12);
      var nm = nomeNota(l0, r.g, pc, ita), k = NAT.indexOf(pc);
      // Dob, Fab, Si#, Mi#: sulla tastiera sono tasti bianchi, che uno conosce con un altro nome
      return { pc: pc, nome: nm, ruolo: r.n, passo: x, tasto: k >= 0 && /[#b]$/.test(nm) ? (ita ? IT : EN)[k] : '' };
    });
    var basso = null;
    if (a.basso !== null) {
      basso = note.filter(function (q) { return q.pc === a.basso; })[0];
      basso = basso ? { pc: a.basso, nome: basso.nome, dentro: true } : { pc: a.basso, nome: nomeNota(lettera(c.bass), 0, a.basso, ita), dentro: false };
    }
    return { nome: nome, note: note, basso: basso, detto: aParole(nomeNota(l0, 0, a.pc, ita), P, note, basso), incerto: a.incerto, ita: ita, settima: n7 };
  }
  // "Do minore con la settima e la nona", "Sol con la quarta al posto della terza, con il Si al basso"
  function aParole(radice, P, note, basso) {
    function c(y) { return P.indexOf(y) >= 0; }
    var s, piu = [], dim7 = c(3) && c(6) && c(9) && !c(7) && !c(10);
    if (P.length === 2 && c(7)) s = radice + ': solo fondamentale e quinta';
    else if (c(4)) s = radice + (c(8) && !c(7) ? ' aumentato' : ' maggiore');
    else if (c(3)) s = radice + (c(6) && !c(7) && !c(10) && !c(11) ? ' diminuito' : ' minore');
    else if (c(5) || c(2)) s = radice + ' con la ' + (c(5) ? 'quarta' : 'seconda') + ' al posto della terza';
    else s = radice + ' senza la terza';
    note.forEach(function (q) {
      var r = q.ruolo;
      if (/^(fondamentale|terza|quinta$|quarta$|seconda$)/.test(r)) return;
      if (r === 'quinta aumentata' && / aumentato$/.test(s)) return;
      if (r === 'quinta diminuita' && / diminuito$/.test(s)) return;
      if (r === 'settima diminuita' && dim7) { piu.push('la settima diminuita'); return; }
      piu.push('la ' + (r === 'settima minore' ? 'settima' : r));
    });
    // Do4/2: con la quarta c'e' anche la seconda
    if (!c(3) && !c(4) && c(5) && c(2) && !c(10) && !c(11)) piu.push('la seconda');
    piu = piu.map(function (x) { return x.replace(/^la u/, 'l\u2019u'); });
    if (piu.length) s += (/al posto/.test(s) ? ', con ' : ' con ') + (piu.length > 1 ? piu.slice(0, -1).join(', ') + ' e ' : '') + piu[piu.length - 1];
    if (basso) s += ', con il ' + basso.nome + ' al basso';
    return s;
  }

  // ---------------------------------------------------------------- dove mettere le mani
  // La mano sinistra suona il basso, la destra le altre note vicine tra loro. Rivolto 0 = quello con cui di solito si
  // impara (la fondamentale sotto, per gli accordi di tre note), poi gli altri: le stesse note, girate.
  function mano(nome, piu, rivolto, semitoni) {
    var a = G.leggi(nome, piu); if (!a) return null;
    var st = semitoni || 0, pcR = mod(a.pc + st, 12), pb = mod((a.basso === null ? a.pc : a.basso) + st, 12);
    var su = a.piene.slice(), rb = mod(pb - pcR, 12);
    // con quattro o piu' note quella del basso non si ripete; cinque note in una mano no: si lascia la quinta, o la nona
    if (su.length >= 4) su = su.filter(function (x) { return x !== rb; });
    if ((su.indexOf(6) >= 0 || su.indexOf(8) >= 0) && a.meno.indexOf(7) >= 0) su = su.filter(function (x) { return x !== 7; });
    [7, 2].concat(a.meno).forEach(function (x) { if (su.length > 4 && a.meno.indexOf(x) >= 0) su = su.filter(function (y) { return y !== x; }); });
    var n = su.length, k = mod(rivolto || 0, n), giro = su.slice(k).concat(su.slice(0, k));
    // la nota piu' bassa della destra sta tra il La sotto il Do centrale e il Sol# sopra
    var primo = 57 + mod(pcR + giro[0] - 57, 12), destra = [primo], i;
    for (i = 1; i < n; i++) destra.push(destra[i - 1] + (mod(giro[i] - giro[i - 1], 12) || 12));
    var basso = 43 + mod(pb - 43, 12);
    if (destra[0] - basso < 3) basso -= 12;
    // le dita della mano destra, come si insegnano: tre note 1 3 5, o 1 2 5 se lo spazio grande sta sopra; quattro note
    // 1 2 3 5, o 1 2 4 5 se lo spazio grande sta in mezzo. Dove non c'e' un modo solo non si dice niente.
    var s1 = destra[1] - destra[0], s2 = destra[2] - destra[1], s3 = destra[3] - destra[2], dita = null;
    if (n === 2) dita = [1, 5];
    else if (n === 3 && s1 >= 3 && s2 >= 3) dita = s2 >= 5 && s1 <= 4 ? [1, 2, 5] : [1, 3, 5];
    else if (n === 4) dita = s2 >= 4 && s3 <= 3 && s2 > s1 ? [1, 2, 4, 5] : [1, 2, 3, 5];
    return { basso: basso, destra: destra, dita: dita, rivolti: n, rivolto: k };
  }

  // ---------------------------------------------------------------- il disegno della tastiera
  function bianco(m) { return NAT.indexOf(mod(m, 12)) >= 0; }
  // accese = [{ midi, nome, mano: 's' | 'd' }]. opz.piccola: senza nomi, per l'elenco degli accordi del canto.
  function tastiera(accese, opz) {
    opz = opz || {};
    var da = Math.min.apply(null, accese.map(function (x) { return x.midi; })), a = Math.max.apply(null, accese.map(function (x) { return x.midi; })), i, m;
    if (opz.da !== undefined) da = Math.min(da, opz.da);
    if (opz.a !== undefined) a = Math.max(a, opz.a);
    da -= 1; a += 1;
    while (!bianco(da) || !(mod(da, 12) === 0 || mod(da, 12) === 5)) da--;      // si comincia da un Do o da un Fa
    while (!bianco(a) || !(mod(a, 12) === 4 || mod(a, 12) === 11)) a++;          // e si finisce con un Mi o con un Si
    var LB = 20, HB = opz.piccola ? 62 : 86, LN = 12, HN = opz.piccola ? 38 : 53, Y0 = opz.piccola ? 1 : 17, bianchi = [], neri = [], x = 0;
    for (m = da; m <= a; m++) {
      if (bianco(m)) { bianchi.push({ m: m, x: x }); x += LB; } else neri.push({ m: m, x: x - LN / 2 });
    }
    var W = x, H = Y0 + HB + 1.5, su = {};
    accese.forEach(function (q) { su[q.midi] = q; });
    var h = '<svg class="kbd' + (opz.piccola ? ' mini' : '') + '" viewBox="-1 0 ' + (W + 2) + ' ' + H + '" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">';
    function tasto(t, l, alt, cl) {
      var q = su[t.m];
      return '<rect class="' + cl + (q ? ' su ' + (q.mano === 's' ? 'ms' : 'md') : '') + '" data-m="' + t.m + '" x="' + t.x + '" y="' + Y0 + '" width="' + l + '" height="' + alt + '" rx="2"/>';
    }
    function testo(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }
    bianchi.forEach(function (t) { h += tasto(t, LB, HB, 'kb'); });
    neri.forEach(function (t) { h += tasto(t, LN, HN, 'kn'); });
    if (!opz.piccola) {
      bianchi.forEach(function (t) {
        var q = su[t.m];
        if (q) h += '<text class="kt" x="' + (t.x + LB / 2) + '" y="' + (Y0 + HB - 8) + '" text-anchor="middle">' + testo(q.nome) + '</text>' + (q.dito ? '<text class="kd" x="' + (t.x + LB / 2) + '" y="' + (Y0 + HB - 20) + '" text-anchor="middle">' + q.dito + '</text>' : '');
        else if (t.m === 60) h += '<circle class="kc" cx="' + (t.x + LB / 2) + '" cy="' + (Y0 + HB - 9) + '" r="2"/>';
      });
      neri.forEach(function (t) {
        var q = su[t.m];
        if (q) h += '<text class="ks" x="' + (t.x + LN / 2) + '" y="' + (Y0 - 5) + '" text-anchor="middle">' + testo(q.nome) + '</text>' + (q.dito ? '<text class="kd kdn" x="' + (t.x + LN / 2) + '" y="' + (Y0 + HN - 7) + '" text-anchor="middle">' + q.dito + '</text>' : '');
      });
    }
    return h + '</svg>';
  }

  // ---------------------------------------------------------------- la scheda
  var App = null, timers = [], sch = null;
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function $(s, p) { return (p || document).querySelector(s); }
  function $$(s, p) { return Array.prototype.slice.call((p || document).querySelectorAll(s)); }
  function dopo(ms, f) { timers.push(setTimeout(f, ms)); }
  function zitto() {
    timers.forEach(clearTimeout); timers = [];
    if (global.Suona && global.Suona.pennataZitta) global.Suona.pennataZitta();
  }
  function modo() { return App.db().settings.accScheda === 'chitarra' ? 'chitarra' : 'piano'; }
  function modoMetti(m) { App.db().settings.accScheda = m; App.save(); }
  // il pianoforte si sente con lo strumento scelto per gli accordi al tocco; se e' la chitarra, con il pianoforte
  function strPiano() { var s = App.accStrumento(); return s === 'chitarra' ? 'pianoforte' : s; }
  // un accordo della lista con tutto quello che serve per disegnarlo e suonarlo; capo = tasti del capotasto
  function dati(v, opz, rivolto) {
    var s = studia(v.nome, opz.piu), m = mano(v.scritto, opz.piu, rivolto, v.semitoni), nomi = {};
    if (!s || !m) return null;
    s.note.forEach(function (q) { nomi[q.pc] = q.nome; });
    if (s.basso) nomi[s.basso.pc] = s.basso.nome;
    return { v: v, s: s, m: m, nomi: nomi, accese: [{ midi: m.basso, nome: nomi[mod(m.basso, 12)], mano: 's' }].concat(m.destra.map(function (x, i) { return { midi: x, nome: nomi[mod(x, 12)], mano: 'd', dito: m.dita ? m.dita[i] : null }; })) };
  }
  // al pianoforte si sentono proprio i tasti accesi: il capotasto e' una cosa della chitarra
  function suonaPiano(d) { return global.Suona.pennata([d.m.basso].concat(d.m.destra), { strumento: strPiano() }); }
  function detto(capo, nome) {      // con il capotasto chi suona il piano insieme alla chitarra fa un altro accordo
    return capo ? 'Nel canto c\u2019\u00e8 il capotasto al ' + capo + ': insieme alla chitarra, al pianoforte si suona ' + esc(App.accPiuSu(nome, capo)) + '.' : '';
  }
  function suonaChitarra(p, opz) { return global.Suona.pennata(G.midi(p.r.lista[p.k], opz.capo || 0), { strumento: 'chitarra', su: false }); }
  function segnate(p, sel, si) { $$(sel, p).forEach(function (e) { e.classList.toggle('ora', !!si); }); }

  function scheda(lista, i, opz) {
    opz = opz || {};
    if (!lista || !lista[i]) return null;
    zitto();
    sch = { lista: lista, i: i, opz: opz, rivolto: 0 };
    sch.p = App.modal('', { onclose: function () { zitto(); sch = null; if (opz.torna) setTimeout(opz.torna, 0); } });
    sch.p.classList.add('scheda');
    disegna();
    return sch;
  }
  function freccia(cl, giu, dett, spenta) { return '<button type="button" class="round ' + cl + '"' + (spenta ? ' disabled' : '') + ' aria-label="' + dett + '" title="' + dett + '">' + (giu ? '\u25c2' : '\u25b8') + '</button>'; }
  function disegna() {
    var q = sch, o = q.opz, v = q.lista[q.i], d = dati(v, o, q.rivolto), pos = App.chitPosti([v], o.piu)[0] || null, ch = modo() === 'chitarra' && !!pos, n = q.lista.length;
    q.d = d; q.pos = pos;
    var h = '<div class="scht">' + (n > 1 ? freccia('schpr', true, 'Accordo prima', q.i === 0) : '') +
      '<div class="schn"><b>' + esc(v.nome) + '</b>' + (n > 1 ? '<span>' + (q.i + 1) + ' di ' + n + '</span>' : '') + '</div>' +
      (n > 1 ? freccia('schdo', false, 'Accordo dopo', q.i === n - 1) : '') + '</div>';
    if (!d) h += '<p class="schd">Questo accordo non lo so leggere.</p>';
    else {
      h += '<p class="schd">' + esc(d.s.detto) + '</p>' +
        '<div class="schnote">' + d.s.note.map(function (x) { return '<span data-pc="' + x.pc + '"><b>' + esc(x.nome) + '</b>' + esc(x.ruolo) + (x.tasto ? '<i>il tasto ' + esc(x.tasto) + '</i>' : '') + '</span>'; }).join('') +
        (d.s.basso && !d.s.basso.dentro ? '<span data-pc="' + d.s.basso.pc + '"><b>' + esc(d.s.basso.nome) + '</b>al basso</span>' : '') + '</div>' +
        (pos ? '<div class="edmodo schmodo"><button type="button" data-m="piano"' + (ch ? '' : ' class="on"') + '>Pianoforte</button><button type="button" data-m="chitarra"' + (ch ? ' class="on"' : '') + '>Chitarra</button></div>' : '');
      if (!ch) {
        h += '<div class="schfig">' + tastiera(d.accese, { da: 48, a: 74 }) + '</div>' +
          '<p class="schs"><span class="mano ms">mano sinistra</span> ' + esc(d.accese[0].nome) + '&ensp;<span class="mano md">mano destra</span> ' + d.accese.slice(1).map(function (x) { return esc(x.nome); }).join(' ') + '</p>' +
          (o.capo ? '<p class="schs">' + detto(o.capo, v.nome) + '</p>' : '') +
          '<div class="schgiro">' + freccia('schgp', true, 'Rivolto prima') + '<span>' + 'rivolto ' + (d.m.rivolto + 1) + ' di ' + d.m.rivolti + (d.m.rivolto === 0 ? ', da cui partire' : ': le stesse note, girate') + '</span>' + freccia('schgd', false, 'Rivolto dopo') + '</div>';
      } else {
        var l = pos.r.lista, p0 = l[pos.k], corde = p0.t.map(function (f, c) { return f < 0 ? null : mod(G.corde[c] + f, 12); });
        var nota = pos.r.semplice ? 'Sulla chitarra non ho trovato questo accordo per intero: \u00e8 quello pi\u00f9 semplice.' : pos.r.senzaBasso ? 'Senza il basso scritto dopo la barra, che non si riesce a mettere sotto.' : pos.r.incerto ? 'Di questo accordo non ho capito tutti i segni: controllalo.' : '';
        h += '<div class="schfig chit1"><div>' + G.svg(p0) + '<div class="schcorde">' + corde.map(function (pc, c) { return '<span data-c="' + c + '">' + (pc === null ? '\u00d7' : esc(d.nomi[pc] || '')) + '</span>'; }).join('') + '</div></div></div>' +
          '<p class="schs">' + (nota ? esc(nota) + ' ' : '') + 'I numeri sono le dita: 1 indice, 2 medio, 3 anulare, 4 mignolo.' + (o.capo ? ' I tasti si contano dal capotasto (' + o.capo + ').' : '') + '</p>' +
          (l.length > 1 ? '<div class="schgiro">' + freccia('schgp', true, 'Posizione prima') + '<span>posizione ' + (pos.k + 1) + ' di ' + l.length + (pos.k ? '' : ', la pi\u00f9 comune') + '</span>' + freccia('schgd', false, 'Posizione dopo') + '</div>' : '');
      }
    }
    h += '<div class="btns schb">' + (d ? '<button class="btn" data-a="lento">\u266a Nota per nota</button><button class="btn" data-a="insieme">\u266a Insieme</button>' : '') + '<button class="btn pri" data-a="ok">Fatto</button></div>';
    q.p.innerHTML = h;
    q.ch = ch;
    function su(sel, f) { var e = $(sel, q.p); if (e) e.onclick = f; }
    su('.schpr', function () { vai(-1); }); su('.schdo', function () { vai(1); });
    su('.schgp', function () { gira(-1); }); su('.schgd', function () { gira(1); });
    $$('.schmodo button', q.p).forEach(function (b) { b.onclick = function () { zitto(); modoMetti(b.dataset.m); disegna(); insieme(); }; });
    su('[data-a=insieme]', insieme); su('[data-a=lento]', lento);
    su('[data-a=ok]', function () { App.closeModal(); });
    // un tasto acceso della tastiera, toccato, fa sentire la sua nota
    $$('.kbd rect', q.p).forEach(function (r) { r.onclick = function () { zitto(); global.Suona.pennata([+r.dataset.m], { strumento: strPiano() }); lampo(['rect[data-m="' + r.dataset.m + '"]'], 350); }; });
    $$('.schcorde span', q.p).forEach(function (r) { r.onclick = function () { corda(+r.dataset.c); }; });
  }
  function lampo(sel, ms) { var p = sch && sch.p; if (!p) return; sel.forEach(function (s) { segnate(p, s, true); }); dopo(ms, function () { sel.forEach(function (s) { segnate(p, s, false); }); }); }
  function vai(d) { if (!sch || !sch.lista[sch.i + d]) return; zitto(); sch.i += d; sch.rivolto = 0; disegna(); insieme(); }
  function gira(d) {
    zitto();
    if (!sch.ch) { sch.rivolto = mod(sch.rivolto + d, sch.d.m.rivolti); disegna(); insieme(); return; }
    // la posizione scelta qui vale come quella scelta dai diagrammi: per quell'accordo in tutti i canti
    App.chitPosScegli(sch.pos, mod(sch.pos.k + d, sch.pos.r.lista.length));
    disegna(); insieme();
  }
  function insieme() {
    if (!sch || !sch.d) return;
    zitto(); segnate(sch.p, '.ora', false);
    if (sch.ch) { suonaChitarra(sch.pos, sch.opz); lampo(['.schcorde span', '.schnote span'], 700); }
    else { suonaPiano(sch.d); lampo(['.kbd rect.su', '.schnote span'], 700); }
  }
  function corda(c) {
    var p0 = sch.pos.r.lista[sch.pos.k]; if (p0.t[c] < 0) return;
    zitto(); unaCorda(p0, c, 500);
  }
  function unaCorda(p0, c, ms) {
    var m = G.corde[c] + p0.t[c];
    global.Suona.pennata([m + (sch.opz.capo || 0)], { strumento: 'chitarra', su: false });
    lampo(['.schcorde span[data-c="' + c + '"]', '.schnote span[data-pc="' + mod(m, 12) + '"]'], ms);
  }
  // una nota per volta, dalla piu' bassa, e alla fine tutte insieme
  var PASSO = 750;
  function lento() {
    if (!sch || !sch.d) return;
    zitto(); segnate(sch.p, '.ora', false);
    var q = sch, t = 0;
    if (q.ch) {
      var p0 = q.pos.r.lista[q.pos.k];
      p0.t.forEach(function (f, c) { if (f < 0) return; dopo(t, function () { if (sch === q) unaCorda(p0, c, PASSO - 80); }); t += PASSO; });
    } else {
      q.d.accese.forEach(function (x) {
        dopo(t, function () {
          if (sch !== q) return;
          global.Suona.pennata([x.midi], { strumento: strPiano() });
          lampo(['rect[data-m="' + x.midi + '"]', '.schnote span[data-pc="' + mod(x.midi, 12) + '"]'], PASSO - 80);
        });
        t += PASSO;
      });
    }
    dopo(t + 150, function () { if (sch === q) insieme(); });
  }

  // ---------------------------------------------------------------- gli accordi di un canto, tutti in fila
  var el = null;
  function elenco(lista, opz) {
    opz = opz || {};
    zitto();
    el = { lista: lista, opz: opz };
    el.p = App.modal('', { onclose: function () { zitto(); el = null; } });
    el.p.classList.add('scheda');
    disegnaElenco();
  }
  function disegnaElenco() {
    var q = el, o = q.opz, ch = modo() === 'chitarra', p = q.p;
    q.d = q.lista.map(function (v) { return { v: v, d: dati(v, o, 0), pos: App.chitPosti([v], o.piu)[0] || null }; });
    p.innerHTML = '<h3>Accordi di questo canto</h3>' + (o.titolo ? '<p class="schd">' + esc(o.titolo) + '</p>' : '') +
      '<div class="edmodo schmodo"><button type="button" data-m="piano"' + (ch ? '' : ' class="on"') + '>Pianoforte</button><button type="button" data-m="chitarra"' + (ch ? ' class="on"' : '') + '>Chitarra</button></div>' +
      '<div class="schgr">' + q.d.map(function (x, i) {
        var fig = ch ? (x.pos ? G.svg(x.pos.r.lista[x.pos.k]) : '') : (x.d ? tastiera(x.d.accese, { piccola: true }) : '');
        return '<div class="schc" data-i="' + i + '"><button type="button" class="schl" aria-label="Senti ' + esc(x.v.nome) + '"><b>' + esc(x.v.nome) + '</b>' + (fig || '<span class="schno">non lo so leggere</span>') + '</button>' +
          (x.d ? '<button type="button" class="schi">Impara</button>' : '') + '</div>';
      }).join('') + '</div>' +
      '<p class="schs">Tocca un accordo per sentirlo, \u201cImpara\u201d per vedere le note e dove mettere le dita.' + (!o.capo ? '' : ch ? ' I tasti si contano dal capotasto (' + o.capo + ').' : ' Nel canto c\u2019\u00e8 il capotasto al ' + o.capo + ': insieme alla chitarra, al pianoforte si suona tutto ' + (o.capo === 1 ? 'mezzo tono' : o.capo === 2 ? 'un tono' : o.capo + ' semitoni') + ' pi\u00f9 su.') + '</p>' +
      '<div class="btns schb"><button class="btn" data-a="tutti">\u266a Tutti in fila</button><button class="btn pri" data-a="ok">Fatto</button></div>';
    $$('.schmodo button', p).forEach(function (b) { b.onclick = function () { zitto(); modoMetti(b.dataset.m); disegnaElenco(); }; });
    $$('.schc', p).forEach(function (c) {
      var i = +c.dataset.i, l = $('.schl', c), s = $('.schi', c);
      l.onclick = function () { zitto(); $$('.schc.ora', p).forEach(function (x) { x.classList.remove('ora'); }); uno(q, i, 700); };
      if (s) s.onclick = function () { scheda(q.lista, i, { piu: o.piu, capo: o.capo, torna: function () { elenco(q.lista, o); } }); };
    });
    $('[data-a=tutti]', p).onclick = function () {
      zitto(); $$('.schc.ora', p).forEach(function (x) { x.classList.remove('ora'); });
      q.d.forEach(function (x, i) { dopo(i * 1500, function () { if (el === q) uno(q, i, 1400); }); });
    };
    $('[data-a=ok]', p).onclick = function () { App.closeModal(); };
  }
  function uno(q, i, ms) {
    var x = q.d[i], c = $('.schc[data-i="' + i + '"]', q.p);
    if (modo() === 'chitarra') { if (x.pos) suonaChitarra(x.pos, q.opz); } else if (x.d) suonaPiano(x.d);
    if (!c) return;
    c.classList.add('ora'); if (c.scrollIntoView) c.scrollIntoView({ block: 'nearest' });
    dopo(ms, function () { c.classList.remove('ora'); });
  }

  global.Accordi = { studia: studia, mano: mano, tastiera: tastiera, scheda: scheda, elenco: elenco, init: function (app) { App = app; }, _prova: function () { return { scheda: sch, elenco: el }; } };
})(window);
