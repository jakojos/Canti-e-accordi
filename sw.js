/* Canti e Accordi, versione web: tiene i file dell'app nel telefono, cosi' si apre anche senza internet.
   I canti non passano di qui: stanno nella memoria dell'app (IndexedDB). */
// versione: 2 36d90064f34f (cambia a ogni versione del sito, cosi' il telefono si aggiorna)
importScripts('sw-elenco.js');
var NOME = 'canti-app-' + self.CANTI_WEB.impronta, OCR = 'canti-ocr';
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(NOME).then(function (c) {
    return c.addAll(self.CANTI_WEB.file.map(function (f) { return new Request(f, { cache: 'reload' }); }));
  }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (l) {
    return Promise.all(l.filter(function (k) { return k !== NOME && k !== OCR && k.indexOf('canti-') === 0; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var r = e.request;
  if (r.method !== 'GET') return;
  var u = new URL(r.url);
  if (u.origin !== location.origin) return;
  var ocr = u.pathname.indexOf('/ocr/') >= 0;
  e.respondWith(caches.match(r, { ignoreSearch: true }).then(function (x) {
    if (x) return x;
    if (r.mode === 'navigate') return caches.match('./').then(function (i) { return i || fetch(r); });
    return fetch(r).then(function (y) {
      // la lettura delle foto (cartella ocr, 9 MB) si tiene la prima volta che serve
      if (ocr && y.ok) { var c = y.clone(); caches.open(OCR).then(function (k) { k.put(r, c); }); }
      return y;
    });
  }));
});
