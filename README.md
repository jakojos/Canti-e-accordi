# Canti e Accordi (versione web)

App per consultare canti con accordi e spartiti, pensata per iPhone e iPad ma utilizzabile in ogni browser.
È la versione web dell'app Android "Canti e Accordi" 0.30: stesse pagine, stesse funzioni.

**Questo sito non contiene canti.** I libri e gli spartiti stanno in un file a parte (il "file dei libri",
uno .zip) che chi usa l'app riceve privatamente e apre una volta: da allora restano nella memoria del
telefono e funzionano anche senza internet. Canti, correzioni e registrazioni non escono mai dal telefono.

## Come si usa su iPhone

1. Apri l'indirizzo del sito con **Safari**.
2. Tocca **Condividi** (il quadrato con la freccia in su), poi **Aggiungi alla schermata Home**.
3. Apri l'app dall'icona sulla schermata Home e tocca **Apri il file dei libri**.

## Com'è fatta

- Le pagine sono quelle dell'app Android; `web.js` fa nel browser quello che sul telefono fa Android
  (memoria dei dati in IndexedDB, scelta dei file, foglio Condividi, lettura delle foto con Tesseract.js).
- `sw.js` tiene i file dell'app nel telefono, così si apre anche senza internet.
- Programmi e suoni di altri autori: vedi `LICENZE.txt`.
