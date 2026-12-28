/* Canti e Spartiti - registrare dalla pagina del canto (dalla PC 1.24 / APK 0.29)
 *
 * Il microfono registrato dalla pagina. L'audio viene codificato in MP3 (lamejs: mono, 96 kbit/s, circa 0,7 MB al
 * minuto) mentre si registra e salvato a pezzi ogni pochi secondi: se il programma si chiude resta quello che c'era
 * fino a poco prima, e alla prossima apertura lo si ritrova. Alla fine il file e' una registrazione collegata al canto,
 * come quelle di "Collega un file audio" (registrazioni.js): si riascolta dal canto, e si manda in giro.
 *  - sul PC i pezzi vanno al server: Dati\registrazioni\<id>.parziale, che alla fine prende il nome vero;
 *  - sul telefono alla parte Android: cartella "registrazioni" nella memoria dell'app, stesso sistema.
 * I comandi stanno in una striscia in cima alla finestra, sopra tutte le pagine (#recbar, messa prima di #app): la
 * registrazione continua anche cambiando pagina, finche' non la si ferma, e resta collegata al canto da cui e' partita.
 * lame.min.js (LGPL, vedi LICENZE.txt) viene caricato solo la prima volta che si registra. */
(function () {
  'use strict';
  var PC = typeof window !== 'undefined' && !!window.IS_PC;
  var KBPS = 96;                  // MP3 mono
  var OGNI_MS = 4000;             // ogni quanto si salva quello che c'e' di nuovo
  var MINIMO_S = 1;               // sotto il secondo non e' una registrazione: non si tiene
  var FERMA_DA_S = 90;            // un file a meta' che nessuno tocca da tanto e' di una registrazione interrotta
  var RATE_BUONE = [48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000];      // quelle che l'MP3 conosce
  var ZITTO = 0.0002;             // sotto questo livello (-74 dB) dal microfono non arriva niente: e' spento o e' quello sbagliato
  var ZITTO_MS = 3000;            // ... e se dura cosi' tanto lo si dice
  var PEZZO_MAX = 512 * 1024;     // quanto MP3 si manda in una volta (di solito molto meno: 4 secondi sono 48 kB)
  var CHIAVE_PARZIALE = 'r-parziale';
  // la cattura: gira nel filo dell'audio e manda alla pagina blocchi di 2048 campioni, cosi' una pagina occupata
  // (uno spartito che si ridisegna) non fa perdere pezzi di registrazione
  var WORKLET = 'class CantiCattura extends AudioWorkletProcessor {\n' +
    '  constructor() { super(); this.b = new Float32Array(2048); this.n = 0; }\n' +
    '  process(inputs) {\n' +
    '    var ch = inputs[0] && inputs[0][0];\n' +
    '    if (ch) for (var i = 0; i < ch.length; i++) {\n' +
    '      this.b[this.n++] = ch[i];\n' +
    '      if (this.n === 2048) { this.port.postMessage(this.b, [this.b.buffer]); this.b = new Float32Array(2048); this.n = 0; }\n' +
    '    }\n' +
    '    return true;\n' +
    '  }\n' +
    '}\n' +
    'registerProcessor("canti-cattura", CantiCattura);\n';
  var App = null, S = null, barra = null, lameP = null, nId = 0, giro = 0;
  var S_ultima = null;            // l'ultima registrazione salvata (per le prove)

  function ponte() { return (typeof window !== 'undefined' && window.Android) || null; }
  function sulTelefono() { var a = ponte(); return !PC && !!(a && a.recNew && a.recAppend && a.recDone); }
  function conMicrofono() {
    return typeof navigator !== 'undefined' && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) &&
      !!(window.AudioContext || window.webkitAudioContext);
  }
  function possibile() { return conMicrofono() && (PC || sulTelefono()) && !!(window.Reg && window.Reg.interno); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function due(n) { return ('0' + n).slice(-2); }
  function mmss(t) { t = Math.max(0, Math.floor(+t || 0)); return Math.floor(t / 60) + ':' + due(t % 60); }
  function json(r) { if (!r.ok) throw new Error('il programma non risponde (' + r.status + ')'); return r.json(); }
  function niente() { }
  // perche' non si riesce a registrare, detto in modo che si capisca che cosa fare
  function messaggio(e) {
    var n = (e && e.name) || '';
    if (n === 'NotAllowedError' || n === 'SecurityError' || n === 'PermissionDeniedError') {
      return PC ? 'Il microfono non \u00e8 permesso. Quando il programma chiede di usarlo scegli \u201cConsenti\u201d. Se non lo chiede: in Windows, Impostazioni > Privacy e sicurezza > Microfono, e l\u00ec permetti alle app desktop di usarlo. Se la domanda era stata rifiutata e non torna pi\u00f9, nel LEGGIMI (Novit\u00e0 1.24) c\u2019\u00e8 scritto come farla tornare.'
        : 'Per registrare serve il permesso del microfono: Impostazioni del telefono > App > Canti e Accordi > Autorizzazioni > Microfono.';
    }
    if (n === 'NotFoundError' || n === 'DevicesNotFoundError' || n === 'OverconstrainedError') return 'Non trovo un microfono';
    if (n === 'NotReadableError' || n === 'TrackStartError' || n === 'AbortError') return 'Non riesco ad aprire il microfono: forse lo sta usando un altro programma';
    return 'Non ci riesco: ' + ((e && e.message) || 'errore');
  }
  // quello che va letto con calma si dice con una finestra che resta, non con una scritta che sparisce
  function avvisa(titolo, t) {
    // ... ma mai sopra un'altra finestra aperta nel frattempo (si perderebbe quello che c'e' scritto dentro)
    if (!App.modal || !App.closeModal || (App.modalOpen && App.modalOpen())) { App.toast(t); return; }
    var q = App.modal('<h3>' + esc(titolo) + '</h3><p id="recNo">' + esc(t) + '</p><div class="btns"><button class="btn pri" data-a="ok">Va bene</button></div>', { center: true });
    q.querySelector('[data-a=ok]').onclick = function () { App.closeModal(); };
  }
  function nonSiApre(e) { avvisa('Il microfono non si apre', messaggio(e)); }
  function nomeCanto(s) { return s.titolo || (s.canto && ((s.canto.numero ? s.canto.numero + '. ' : '') + (s.canto.titolo || ''))) || 'canto'; }
  // il nome della registrazione: numero e titolo del canto, giorno e ora ("81 In Nostro Soccorso - 26-12-2026 21.30")
  function nomeNuovo(s, d) {
    d = d || new Date();
    var c = s.canto || {}, t = ((c.numero ? c.numero + ' ' : '') + (c.titolo || s.titolo || '')).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (t.length > 70) t = t.slice(0, 70).trim();
    return (t ? t + ' - ' : 'Registrazione ') + due(d.getDate()) + '-' + due(d.getMonth() + 1) + '-' + d.getFullYear() + ' ' + due(d.getHours()) + '.' + due(d.getMinutes());
  }

  // ---- lamejs, caricato quando serve
  function caricaLame() {
    if (window.lamejs && window.lamejs.Mp3Encoder) return Promise.resolve();
    if (!lameP) {
      lameP = new Promise(function (ok, ko) {
        var s = document.createElement('script');
        s.src = 'lame.min.js';
        s.onload = function () { if (window.lamejs && window.lamejs.Mp3Encoder) ok(); else { lameP = null; ko(new Error('il codificatore MP3 non si \u00e8 caricato')); } };
        s.onerror = function () { lameP = null; ko(new Error('manca il file lame.min.js')); };
        document.head.appendChild(s);
      });
    }
    return lameP;
  }

  // ---- frequenza di campionamento: quella del microfono, se l'MP3 la conosce; altrimenti una piu' bassa
  function rateUscita(rateIn) {
    rateIn = Math.round(rateIn);
    if (RATE_BUONE.indexOf(rateIn) >= 0) return rateIn;
    if (RATE_BUONE.indexOf(rateIn / 2) >= 0) return rateIn / 2;
    if (RATE_BUONE.indexOf(rateIn / 4) >= 0) return rateIn / 4;
    for (var i = 0; i < RATE_BUONE.length; i++) if (RATE_BUONE[i] <= rateIn) return RATE_BUONE[i];
    return 8000;
  }
  // da rateIn a rate (piu' bassa): ogni campione che esce e' la media di quelli che ci cadono dentro. st tiene il
  // resto tra un blocco e l'altro ({ pos, acc, cnt }).
  function ricampiona(st, f, rateIn, rate) {
    var passo = rateIn / rate, out = new Float32Array(Math.ceil((f.length + st.pos) / passo) + 2), n = 0;
    var pos = st.pos, acc = st.acc, cnt = st.cnt;
    for (var i = 0; i < f.length; i++) {
      acc += f[i]; cnt++; pos += 1;
      if (pos >= passo) { out[n++] = acc / cnt; acc = 0; cnt = 0; pos -= passo; }
    }
    st.pos = pos; st.acc = acc; st.cnt = cnt;
    return out.subarray(0, n);
  }
  function inSedici(f) {
    var s = new Int16Array(f.length);
    for (var i = 0; i < f.length; i++) { var v = f[i]; v = v > 1 ? 1 : v < -1 ? -1 : v; s[i] = v < 0 ? v * 32768 : v * 32767; }
    return s;
  }
  function inBase64(u8) { var s = ''; for (var i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return btoa(s); }

  // ---- dove va il file mentre si registra
  function postJ(cosa, dati) {
    return fetch('/api/' + cosa, { method: 'POST', body: JSON.stringify(dati) }).then(json).then(function (j) {
      if (!j.ok) throw new Error(j.errore || 'il programma ha detto di no'); return j;
    });
  }
  var deposito = PC ? {
    inizia: function (s) { return postJ('registrazione_inizia', { id: s.idPc, nome: s.nome, canto: s.canto }).then(function () { return s.idPc; }); },
    // da = quanti byte il server deve avere gia': se ne ha di piu' (una risposta persa) lo dice, e si riparte da li'
    pezzo: function (id, da, u8) {
      return fetch('/api/registrazione_pezzo?id=' + encodeURIComponent(id) + '&da=' + da, { method: 'POST', body: u8 }).then(json).then(function (j) {
        if (!j.ok) { var e = new Error(j.errore || 'pezzo non salvato'); if (typeof j.bytes === 'number') e.bytes = j.bytes; throw e; }
        return j.bytes;
      });
    },
    chiudi: function (id, nome) { return postJ('registrazione_chiudi', { id: id, nome: nome }).then(function (j) { return { file: j.file, bytes: j.bytes }; }); },
    scarta: function (id) { return postJ('registrazione_scarta', { id: id }); },
    // le registrazioni rimaste a meta' (il programma si e' chiuso mentre si registrava): [{ id, nome, canto, bytes }]
    rimaste: function () {
      return fetch('/api/registrazioni').then(json).then(function (j) {
        return (Array.isArray(j.parziali) ? j.parziali : []).filter(function (x) { return x && x.id && +x.ferma_da_s >= FERMA_DA_S; });
      });
    }
  } : {
    inizia: function (s) {
      var a = ponte(), t = '';
      try { t = String(a.recNew(s.nome + '.mp3') || ''); } catch (e) { t = ''; }
      if (!t) return Promise.reject(new Error('non riesco a creare il file (memoria piena?)'));
      try { a.spPut(CHIAVE_PARZIALE, JSON.stringify({ file: t, nome: s.nome, canto: s.canto })); } catch (e) { }
      return Promise.resolve(t);
    },
    pezzo: function (id, da, u8) {
      var n = -1;
      try { n = +ponte().recAppend(id, inBase64(u8)); } catch (e) { n = -1; }
      return n >= 0 ? Promise.resolve(n) : Promise.reject(new Error('non riesco a scrivere il file (memoria piena?)'));
    },
    chiudi: function (id) {
      var a = ponte(), n = 0, ok = false;
      try { n = +a.recPartSize(id) || 0; ok = !!a.recDone(id); } catch (e) { ok = false; }
      if (!ok) return Promise.reject(new Error('non riesco a chiudere il file'));
      try { a.spPut(CHIAVE_PARZIALE, ''); } catch (e) { }
      return Promise.resolve({ file: id, bytes: n });
    },
    scarta: function (id) { var a = ponte(); try { a.recDrop(id); a.spPut(CHIAVE_PARZIALE, ''); } catch (e) { } return Promise.resolve(); },
    rimaste: function () {
      var a = ponte(), l = [], m = null;
      try { l = JSON.parse(a.recParts() || '[]'); } catch (e) { l = []; }
      try { m = JSON.parse(a.spGet(CHIAVE_PARZIALE) || 'null'); } catch (e) { m = null; }
      return Promise.resolve((Array.isArray(l) ? l : []).filter(function (x) { return x && typeof x.n === 'string'; }).map(function (x) {
        var mio = m && m.file === x.n;
        return { id: x.n, bytes: +x.b || 0, nome: mio ? m.nome : x.n.replace(/^[0-9a-z]{6,12}_/, '').replace(/\.mp3$/i, ''), canto: mio ? m.canto : null };
      }));
    }
  };

  // ---- il microfono
  function chiudiMic(s) {
    try { if (s.nodo) { if (s.nodo.port) s.nodo.port.onmessage = null; s.nodo.onaudioprocess = null; s.nodo.disconnect(); } } catch (e) { }
    try { if (s.sorgente) s.sorgente.disconnect(); } catch (e) { }
    try { if (s.mic) s.mic.getTracks().forEach(function (t) { t.onended = null; t.stop(); }); } catch (e) { }
    try { if (s.ctx && s.ctx.state !== 'closed') s.ctx.close(); } catch (e) { }
    s.nodo = s.sorgente = s.mic = s.ctx = null;
  }
  // un blocco di campioni dal microfono: il livello sempre, la registrazione solo mentre si registra
  function arrivo(s, f) {
    if (S !== s || !f || !f.length) return;
    var m = 0;
    for (var i = 0; i < f.length; i++) { var v = f[i] < 0 ? -f[i] : f[i]; if (v > m) m = v; }
    s.picco = Math.max(s.picco * 0.82, m);
    if (m > ZITTO) s.sentito = Date.now();
    if (s.stato === 'registra') {
      if (m > s.piccoMax) s.piccoMax = m;
      s.coda.push(f); s.campioniIn += f.length;
      // si codifica subito, qui, e non a orologio: in una finestra ridotta a icona gli orologi della pagina vanno a
      // rilento, ma i blocchi dell'audio continuano ad arrivare
      try { codifica(s, 0); } catch (e) { }
    }
    if (s.stato === 'registra' || s.stato === 'pausa') passo(s);
  }
  function apriMic(s) {
    // per la musica: niente cancellazione dell'eco, niente riduzione del rumore, niente volume automatico
    return navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false } }).then(function (mic) {
      if (S !== s) { mic.getTracks().forEach(function (t) { t.stop(); }); return; }
      s.mic = mic;
      var AC = window.AudioContext || window.webkitAudioContext, ctx;
      try { ctx = new AC({ sampleRate: 44100 }); } catch (e) { ctx = new AC(); }
      s.ctx = ctx; s.rateIn = ctx.sampleRate; s.rate = rateUscita(s.rateIn); s.rs = { pos: 0, acc: 0, cnt: 0 };
      s.sorgente = ctx.createMediaStreamSource(mic);
      var muto = ctx.createGain(); muto.gain.value = 0;          // il microfono non deve uscire dalle casse
      function lega(n) { s.nodo = n; s.sorgente.connect(n); n.connect(muto); muto.connect(ctx.destination); }
      function conProcessore() {
        var n = ctx.createScriptProcessor(4096, 1, 1);
        n.onaudioprocess = function (e) { arrivo(s, new Float32Array(e.inputBuffer.getChannelData(0))); };
        lega(n); s.cattura = 'processore';
      }
      var t = mic.getAudioTracks()[0];
      if (t) t.onended = function () { if (S === s) staccato(s); };
      var p;
      if (ctx.audioWorklet && window.AudioWorkletNode) {
        var url = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }));
        p = ctx.audioWorklet.addModule(url).then(function () {
          var n = new window.AudioWorkletNode(ctx, 'canti-cattura', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1, channelCountMode: 'explicit' });
          n.port.onmessage = function (e) { arrivo(s, e.data); };
          lega(n); s.cattura = 'worklet';
        }).catch(function () { conProcessore(); }).then(function () { try { URL.revokeObjectURL(url); } catch (e) { } });
      } else { conProcessore(); p = Promise.resolve(); }
      return p.then(function () { return ctx.state === 'running' ? null : ctx.resume(); });
    });
  }
  // il microfono si e' staccato (o il permesso e' stato tolto) a meta'
  function staccato(s) {
    if (s.stato === 'registra' || s.stato === 'pausa') { App.toast('Il microfono si \u00e8 staccato: salvo quello che c\u2019\u00e8'); ferma(); }
    else if (s.stato === 'pronto' || s.stato === 'apre') { annulla(); App.toast('Il microfono si \u00e8 staccato'); }
  }

  // ---- la codifica: i blocchi in coda diventano MP3, un po' per volta (senza fermare la pagina)
  function codifica(s, quanto) {
    var t0 = Date.now();
    while (s.coda.length && (!quanto || Date.now() - t0 < quanto)) {
      var f = s.coda.shift();
      if (s.rate !== s.rateIn) f = ricampiona(s.rs, f, s.rateIn, s.rate);
      if (!f.length) continue;
      s.campioni += f.length;
      var b = s.enc.encodeBuffer(inSedici(f));
      if (b.length) mp3Nuovo(s, new Uint8Array(b));
    }
  }
  function mp3Nuovo(s, u8) { s.attesa.push(u8); s.bytes += u8.length; }
  // manda al deposito l'MP3 che non c'e' ancora. Uno per volta; quello che non parte resta in attesa.
  function salva(s) {
    if (s.inInvio) return s.inInvio;
    if (!s.id || !s.attesa.length) return Promise.resolve();
    var blocco = [], n = 0;
    while (s.attesa.length && (!blocco.length || n + s.attesa[0].length <= PEZZO_MAX)) { var x0 = s.attesa.shift(); blocco.push(x0); n += x0.length; }
    var u8 = new Uint8Array(n), o = 0;
    blocco.forEach(function (x) { u8.set(x, o); o += x.length; });
    s.inInvio = deposito.pezzo(s.id, s.salvati, u8).then(function (tot) {
      var avviso = s.errori >= 2;
      s.inInvio = null; s.salvati = typeof tot === 'number' && tot >= 0 ? tot : s.salvati + n; s.errori = 0; s.vivo = Date.now();
      if (avviso && S === s && (s.stato === 'registra' || s.stato === 'pausa')) disegna();       // l'avviso se ne va
    }, function (e) {
      s.inInvio = null; s.errori++;
      // il deposito ha gia' una parte di questo pezzo (la risposta di prima si era persa): si riparte da dove e' arrivato
      var gia = e && typeof e.bytes === 'number' ? e.bytes - s.salvati : 0;
      if (gia > 0 && gia <= n) { s.salvati += gia; u8 = u8.subarray(gia); }
      if (u8.length) s.attesa.unshift(u8);
      throw e;
    });
    return s.inInvio;
  }
  // finche' tutto l'MP3 non e' al sicuro (qualche tentativo, poi si arrende e lo dice)
  function tuttoSalvato(s, tentativi) {
    return salva(s).then(function () {
      return s.attesa.length ? tuttoSalvato(s, tentativi) : null;
    }, function (e) {
      if (tentativi <= 1) throw e;
      return new Promise(function (ok) { setTimeout(ok, 700); }).then(function () { return tuttoSalvato(s, tentativi - 1); });
    });
  }
  // ogni pochi secondi quello che c'e' di nuovo va al sicuro. Lo chiamano i blocchi dell'audio quando arrivano (e
  // l'orologio della striscia, che pero' in una finestra nascosta rallenta)
  function passo(s) {
    var ora = Date.now();
    if (ora - s.ultimoSalva < OGNI_MS) return;
    s.ultimoSalva = ora;
    if (s.attesa.length) salva(s).catch(function () { if (S === s) disegna(); });
    // in pausa non c'e' niente da salvare: un pezzo vuoto dice al programma che la registrazione e' ancora viva
    else if (PC && s.id && !s.inInvio && ora - s.vivo > 25000) { s.vivo = ora; deposito.pezzo(s.id, s.salvati, new Uint8Array(0)).catch(niente); }
  }
  function battito() {
    var s = S; if (!s) return;
    if (s.stato === 'registra' || s.stato === 'pausa') {
      try { codifica(s, 30); } catch (e) { }
      passo(s);
    }
    vista();
  }

  // ---- la striscia in cima alla finestra
  function mostraBarra() {
    if (barra) return;
    barra = document.createElement('div');
    barra.id = 'recbar'; barra.className = 'recbar';
    document.body.insertBefore(barra, document.body.firstChild);
    document.body.classList.add('inrec');
    giro = setInterval(battito, 60);
    misura();
  }
  function togliBarra() {
    clearInterval(giro); giro = 0;
    if (barra && barra.parentNode) barra.parentNode.removeChild(barra);
    barra = null;
    document.body.classList.remove('inrec');
    misura();
  }
  // le pagine si rimisurano come quando cambia la grandezza della finestra
  function misura() { try { window.dispatchEvent(new Event('resize')); } catch (e) { } }
  function disegna() {
    var s = S; if (!s || !barra) return;
    var st = s.stato, h = '';
    barra.className = 'recbar s-' + st;
    var livello = '<span class="recl" title="Livello del microfono"><i id="recL"></i></span>';
    var zitto = '<span class="recw" id="recZ" hidden>non sento niente: controlla il microfono</span>';
    var canto = '<span class="recn">' + esc(nomeCanto(s)) + '</span>';
    if (st === 'apre') h = '<span class="rect">Apro il microfono\u2026</span>' + canto + '<button class="recb" id="recX">Annulla</button>';
    else if (st === 'pronto') {
      h = '<span class="rect">Microfono pronto</span>' + livello + zitto + canto +
        '<button class="recb pri" id="recV"><span class="recd"></span>Registra</button><button class="recb" id="recX" title="Chiudi senza registrare">\u2715</button>';
    } else if (st === 'registra' || st === 'pausa') {
      h = '<span class="recd"></span><span class="rect" id="recT">' + mmss(s.campioniIn / s.rateIn) + '</span>' +
        (st === 'pausa' ? '<span class="recp">in pausa</span>' : livello + zitto) + canto +
        (s.errori >= 2 ? '<span class="recw" title="Quello che registri resta in memoria e viene salvato appena possibile">non riesco a salvare, riprovo\u2026</span>' : '') +
        '<button class="recb" id="recP">' + (st === 'pausa' ? 'Riprendi' : 'Pausa') + '</button><button class="recb pri" id="recF">Ferma e salva</button>';
    } else if (st === 'salva') h = '<span class="rect">Salvo la registrazione\u2026</span>' + canto;
    else if (st === 'errore') {
      h = '<span class="rect">' + (s.chiusa ? 'Salvata, ma non ancora in elenco' : 'Registrazione non salvata') + '</span><span class="recw"' + (s.chiusa ? ' title="' + esc(s.errore || '') + '"' : '') + '>' + esc(s.chiusa ? 'non riesco ad aggiornare l\u2019elenco' : (s.errore || '')) + '</span>' +
        '<button class="recb pri" id="recR">' + (s.chiusa ? 'Riprova' : 'Riprova a salvare') + '</button><button class="recb" id="recA">Lascia stare</button>';
    }
    barra.innerHTML = h;
    var b;
    if ((b = barra.querySelector('#recX'))) b.onclick = annulla;
    if ((b = barra.querySelector('#recV'))) b.onclick = registra;
    if ((b = barra.querySelector('#recP'))) b.onclick = function () { if (S && S.stato === 'pausa') riprendi(); else pausa(); };
    if ((b = barra.querySelector('#recF'))) b.onclick = ferma;
    if ((b = barra.querySelector('#recR'))) b.onclick = function () { if (S && S.stato === 'errore') concludi(S); };
    if ((b = barra.querySelector('#recA'))) b.onclick = function () {
      var s = S; if (!s || s.stato !== 'errore') return;
      S = null; togliBarra(); schermo(false);
      // il file finito c'e': sul telefono alla prossima apertura l'elenco lo ritrova da solo (registrazioni.js,
      // accordoTelefono), sul PC resta nella cartella
      if (s.chiusa) {
        avvisa('Registrazione salvata', PC ? 'Il file della registrazione \u00e8 salvato, ma l\u2019elenco delle registrazioni non si \u00e8 aggiornato. Se non la trovi tra le registrazioni del canto, il file \u00e8 nella cartella Dati\\registrazioni del programma.'
          : 'La registrazione \u00e8 salvata, ma l\u2019elenco non si \u00e8 aggiornato: alla prossima apertura la trovi tra quelle \u201cda collegare\u201d, nella finestra Registrazioni di ogni canto.');
      } else App.toast('La parte gi\u00e0 salvata la ritrovi tra le registrazioni alla prossima apertura');
    };
    if (barra.offsetHeight !== s.alta) { s.alta = barra.offsetHeight; misura(); }
    vista();
  }
  // il tempo e il livello, senza ridisegnare la striscia
  function vista() {
    var s = S; if (!s || !barra) return;
    var t = barra.querySelector('#recT'), l = barra.querySelector('#recL');
    if (t) { var x = mmss(s.campioniIn / s.rateIn); if (t.textContent !== x) t.textContent = x; }
    if (l) {
      var p = s.picco || 0, db = p > 0 ? 20 * Math.log(p) / Math.LN10 : -100, w = Math.max(0, Math.min(100, (db + 54) / 54 * 100));
      l.style.width = w.toFixed(0) + '%';
      l.className = p > 0.89 ? 'alto' : p > 0.5 ? 'medio' : '';
    }
    // dal microfono non arriva niente da un po': meglio saperlo prima di un'ora di prove
    var z = barra.querySelector('#recZ');
    if (z) {
      var muto = Date.now() - s.sentito > ZITTO_MS;
      if (z.hidden === muto) { z.hidden = !muto; if (barra.offsetHeight !== s.alta) { s.alta = barra.offsetHeight; misura(); } }
    }
  }
  function schermo(acceso) {
    var a = ponte();
    try {
      if (acceso) { if (a && a.keepScreenOn) a.keepScreenOn(true); }
      else if (App && App.schermo) App.schermo();
    } catch (e) { }
  }

  // ---- i comandi
  /* avvia({ canto, chiavi, titolo }): apre il microfono e mostra la striscia con il livello; si registra da quando si
   * tocca "Registra". canto = { tipo, id, libro, numero, titolo } come nelle registrazioni collegate. */
  function avvia(o) {
    if (!App || !possibile()) return Promise.resolve(false);
    if (S) {
      App.toast(S.stato === 'registra' || S.stato === 'pausa' || S.stato === 'salva' ? 'Stai gi\u00e0 registrando: i comandi sono in cima alla finestra' : 'Il microfono \u00e8 gi\u00e0 aperto: i comandi sono in cima alla finestra');
      return Promise.resolve(false);
    }
    o = o || {};
    var s = S = { stato: 'apre', canto: o.canto || null, chiavi: o.chiavi || [], titolo: o.titolo || '', picco: 0, piccoMax: 0, coda: [], attesa: [], bytes: 0, salvati: 0,
      campioniIn: 0, campioni: 0, errori: 0, id: '', idPc: '', nome: '', ultimoSalva: 0, vivo: 0, inInvio: null, alta: 0, rateIn: 44100, rate: 44100, sentito: Date.now() };
    mostraBarra(); disegna();
    return Promise.all([caricaLame(), apriMic(s)]).then(function () {
      if (S !== s) { chiudiMic(s); return false; }
      s.stato = 'pronto'; s.sentito = Date.now(); disegna();
      return true;
    }, function (e) {
      chiudiMic(s);
      if (S === s) { S = null; togliBarra(); nonSiApre(e); }
      return false;
    });
  }
  function annulla() {
    var s = S; if (!s || (s.stato !== 'pronto' && s.stato !== 'apre')) return;
    S = null; chiudiMic(s); togliBarra();
  }
  // si comincia a registrare: da qui i campioni vanno in coda
  function registra() {
    var s = S; if (!s || s.stato !== 'pronto') return;
    try { s.enc = new window.lamejs.Mp3Encoder(1, s.rate, s.rate < 16000 ? Math.min(KBPS, 64) : KBPS); }
    catch (e) { App.toast('Non ci riesco: il codificatore MP3 non parte'); return; }
    s.nome = nomeNuovo(s);
    s.idPc = 'reg' + Date.now().toString(36) + (nId++).toString(36) + Math.floor(Math.random() * 46656).toString(36);
    s.stato = 'registra'; s.ultimoSalva = Date.now(); s.vivo = Date.now(); s.piccoMax = 0;
    schermo(true);
    disegna();
    deposito.inizia(s).then(function (id) { s.id = id; }, function (e) {
      // non c'e' dove salvare: meglio dirlo subito che dopo un'ora di prove
      if (S !== s) return;
      s.stato = 'pronto'; s.coda = []; s.attesa = []; s.bytes = 0; s.campioniIn = 0; s.campioni = 0; s.enc = null;
      schermo(false); disegna();
      App.toast('Non riesco a salvare la registrazione: ' + ((e && e.message) || 'errore'));
    });
  }
  function pausa() { var s = S; if (s && s.stato === 'registra') { s.stato = 'pausa'; disegna(); } }
  function riprendi() { var s = S; if (s && s.stato === 'pausa') { s.stato = 'registra'; disegna(); } }
  // ferma e salva: il microfono si chiude, quello che resta viene codificato e messo al sicuro, il file prende il suo nome
  function ferma() {
    var s = S; if (!s || (s.stato !== 'registra' && s.stato !== 'pausa')) return Promise.resolve(false);
    s.stato = 'salva'; disegna();
    chiudiMic(s);
    try {
      codifica(s, 0);
      var fine = s.enc.flush();
      if (fine.length) mp3Nuovo(s, new Uint8Array(fine));
    } catch (e) { }
    s.secondi = s.campioni / s.rate;
    return concludi(s);
  }
  function concludi(s) {
    s.stato = 'salva'; s.errore = ''; disegna();
    function finita() { if (S === s) { S = null; togliBarra(); } schermo(false); }
    // aspetta che il deposito abbia detto dove salvare (di solito e' gia' successo da un pezzo)
    var pronto = s.id ? Promise.resolve() : new Promise(function (ok, ko) {
      var n = 0, t = setInterval(function () { if (s.id) { clearInterval(t); ok(); } else if (++n > 50) { clearInterval(t); ko(new Error('il programma non risponde')); } }, 100);
    });
    return pronto.then(function () {
      if (s.secondi < MINIMO_S) {
        return deposito.scarta(s.id).catch(niente).then(function () { finita(); App.toast('Registrazione troppo corta: non l\u2019ho tenuta'); return false; });
      }
      // (riprovando dopo un errore: se il file ha gia' il suo nome resta solo da metterlo nell'elenco)
      var chiuso = s.chiusa ? Promise.resolve(s.chiusa) : tuttoSalvato(s, 4).then(function () { return deposito.chiudi(s.id, s.nome); });
      return chiuso.then(function (r) {
        s.chiusa = r;
        return nellElenco(s, r, 3);
      }).then(function (voce) {
        finita();
        dopo(s, voce);
        return true;
      });
    }).catch(function (e) {
      // un errore di rete (il programma del PC chiuso o bloccato) detto con parole nostre
      s.stato = 'errore'; s.errore = !e || e instanceof TypeError ? 'il programma non risponde' : (e.message || 'errore'); disegna();
      return false;
    });
  }
  // il file finito va nell'elenco delle registrazioni del canto: qualche tentativo, poi lo si dice (e si puo' riprovare)
  function nellElenco(s, r, tentativi) {
    return Promise.resolve().then(function () { return window.Reg.interno.registrata(r.file, s.nome, r.bytes, s.canto); }).catch(function (e) {
      if (tentativi <= 1) throw e;
      return new Promise(function (ok) { setTimeout(ok, 700); }).then(function () { return nellElenco(s, r, tentativi - 1); });
    });
  }
  // dopo il salvataggio: se si e' ancora su quel canto si apre la finestra delle sue registrazioni, con quella nuova
  function dopo(s, voce) {
    var ap = App.aperto ? App.aperto() : null;
    var qui = !!(ap && ap.chiavi && s.chiavi.some(function (k) { return ap.chiavi.some(function (x) { return x.tipo === k.tipo && x.id === k.id; }); }));
    if (qui && ap.cambiato) { try { ap.cambiato(); } catch (e) { } }
    if (qui && ap.finestra && !(App.modalOpen && App.modalOpen())) { App.toast('Registrazione salvata'); ap.finestra(); }
    else App.toast('Registrazione salvata: \u00e8 tra le registrazioni di \u201c' + nomeCanto(s) + '\u201d');
    S_ultima = voce || null;
  }

  // ---- una registrazione rimasta a meta' (il programma si e' chiuso mentre si registrava) torna tra le registrazioni
  function recupera() {
    if (!(PC || sulTelefono()) || !(window.Reg && window.Reg.interno)) return Promise.resolve(0);
    return deposito.rimaste().then(function (l) {
      var fatte = 0, p = Promise.resolve();
      l.forEach(function (x) {
        if (S && (S.id === x.id || S.idPc === x.id)) return;
        p = p.then(function () {
          if (!(x.bytes >= 12000)) return deposito.scarta(x.id).catch(niente);          // meno di un secondo
          var nome = (String(x.nome || '').trim() || 'Registrazione') + ' (interrotta)';
          return deposito.chiudi(x.id, nome).then(function (r) {
            return nellElenco({ nome: nome, canto: x.canto || null }, r, 3).then(function () { fatte++; });
          }).catch(niente);
        });
      });
      return p.then(function () {
        if (fatte && App && App.aperto) { try { var ap = App.aperto(); if (ap && ap.cambiato) ap.cambiato(); } catch (e) { } }
        if (fatte && App) App.toast(fatte === 1 ? 'Ho ritrovato una registrazione rimasta a met\u00e0: \u00e8 tra le registrazioni del suo canto' : 'Ho ritrovato ' + fatte + ' registrazioni rimaste a met\u00e0');
        return fatte;
      });
    }).catch(function () { return 0; });
  }

  function inCorso() { return !!S && (S.stato === 'registra' || S.stato === 'pausa' || S.stato === 'salva' || S.stato === 'errore'); }
  function stato() {
    var s = S; if (!s) return null;
    return { stato: s.stato, secondi: s.campioniIn / s.rateIn, bytes: s.bytes, salvati: s.salvati, picco: s.picco, piccoMax: s.piccoMax, rate: s.rate, rateIn: s.rateIn,
      zitto: Date.now() - s.sentito > ZITTO_MS,
      cattura: s.cattura || '', nome: s.nome, id: s.id, canto: s.canto, errori: s.errori };
  }
  function init(app) {
    App = app;
    if (typeof document !== 'undefined') {
      // telefono: con l'app non in primo piano il microfono non si sente piu'. Meglio una pausa che un silenzio.
      document.addEventListener('visibilitychange', function () {
        if (!PC && document.hidden && S && S.stato === 'registra') { pausa(); S.pausaDaSola = true; }
        else if (!document.hidden && S && S.stato === 'pausa' && S.pausaDaSola) { S.pausaDaSola = false; App.toast('La registrazione \u00e8 in pausa: tocca \u201cRiprendi\u201d'); }
        // lo schermo acceso si perde quando la finestra viene nascosta: tornati, si richiede
        if (!document.hidden && S && (S.stato === 'registra' || S.stato === 'pausa')) schermo(true);
      });
      // PC: chiudere la finestra mentre si registra, il programma di navigazione chiede conferma
      window.addEventListener('beforeunload', function (e) { if (inCorso()) { e.preventDefault(); e.returnValue = ''; } });
    }
    // una volta all'avvio e una poco dopo (sul PC un file a meta' si riconosce solo quando e' fermo da un po')
    setTimeout(function () { recupera(); }, 1500);
    if (PC) setTimeout(function () { recupera(); }, (FERMA_DA_S + 15) * 1000);
  }

  var Registra = { init: init, possibile: possibile, avvia: avvia, registra: registra, pausa: pausa, riprendi: riprendi, ferma: ferma, annulla: annulla,
    inCorso: inCorso, stato: stato, recupera: recupera,
    _prova: { rateUscita: rateUscita, ricampiona: ricampiona, inSedici: inSedici, nomeNuovo: nomeNuovo, messaggio: messaggio, ultima: function () { return S_ultima; },
      sessione: function () { return S; } } };
  if (typeof window !== 'undefined') window.Registra = Registra;
  if (typeof module !== 'undefined' && module.exports) module.exports = Registra;
})();
