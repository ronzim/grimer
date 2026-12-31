# AGENTS.md — Grimer

PWA per ripulire in fretta le foto del telefono: una foto alla volta, swipe a destra per cancellare, a sinistra per tenere, poi review e cestino. Dispositivo di riferimento: Chrome su Android.

## Vincoli di progetto
- **Mai cancellare una foto che l'utente non ha scelto di cancellare.** Vale più di ogni altra cosa: nel dubbio, la foto resta.
- Dopo la review le foto vanno nel cestino (`_Grimer trash`, dentro la cartella scelta) e si possono ripristinare. Si eliminano per sempre solo svuotandolo, dopo una conferma esplicita.
- I file si spostano con `move()` o, se non va, con copia, confronto del contenuto e solo dopo rimozione dell'originale. Mai sovrascrivere un file; se lo spostamento non riesce, il file resta dov'è.
- Il cestino non compare mai nello swipe e, se non è vuoto, resta sempre raggiungibile. Mostra sempre tutto ciò che contiene, anche se le sottocartelle non sono incluse.
- Il cestino è uno solo, nella cartella scelta, e ripete le sue sottocartelle: `Viaggi/a.jpg` va in `_Grimer trash/Viaggi/a.jpg`. È l'unica traccia di dove rimettere la foto: niente indici, e un cestino senza sottocartelle resta valido.
- Un file si riconosce dal percorso (`src/utils/placedFile.js`), mai dal nome: cartelle diverse possono avere file con lo stesso nome.
- Le cartelle nascoste e ogni `_Grimer trash` sono escluse a ogni livello, anche dentro il cestino.
- Si tolgono solo cartelle dentro `_Grimer trash`, solo se vuote e mai in modo ricorsivo. Quelle dell'utente non si tolgono mai, e se ne ricrea una solo per ripristinarci una foto.
- Vale sempre l'ultima scelta fatta su una foto, e solo su una foto che era visibile in quel momento.
- Le foto restano sul dispositivo: niente upload, niente servizi esterni, niente analytics sui contenuti.

## Stack
Stack comune dei progetti personali: TypeScript, npm, Vite, Vue 3 + Tailwind + daisyUI, ESLint, Vitest, Playwright.
Deviazioni di oggi:
- JavaScript, non ancora TypeScript (#24); CSS a mano, senza Tailwind e daisyUI (#27)
- nessun backend: File System Access API, solo browser Chromium
- app nativa con Capacitor rimandata (deciso il 30.12.2026): #10 e #28–#34 non si lavorano finché Mattia non le riprende
- deploy su GitHub Pages, non Vercel

## Struttura
- `src/App.vue` — stato dell'app (intro → swipe → review → cestino) e operazioni sui file
- `src/components/FolderOptions.vue` — come aprire la prossima cartella: ordine e sottocartelle
- `src/components/SortOrderSelect.vue` — scelta dell'ordine delle foto
- `src/components/SwipeScreen.vue` — gesti e scelta
- `src/components/ReviewScreen.vue` — foto segnate, ripristino, spostamento nel cestino
- `src/components/TrashScreen.vue` — foto nel cestino, ripristino, svuotamento
- `src/components/FileGridScreen.vue` — griglia comune a review e cestino
- `src/components/MediaCard.vue` — foto o video a schermo intero, solo per lo swipe
- `src/components/ThumbnailCard.vue` — miniatura di foto e video, per review e cestino
- `src/components/FolderSign.vue` — nome della sottocartella sopra la foto nello swipe, accorciato se è lungo
- `src/components/FolderPath.vue` — percorso di una sottocartella; in review e nel cestino è sotto la foto e non va mai tagliato
- `src/components/ProgressText.vue` — avanzamento delle operazioni sui file
- `src/utils/placedFile.js` — un file con il suo percorso: è ciò che l'app usa al posto degli handle
- `src/utils/fileScanner.js` — lettura della cartella e delle sottocartelle, estensioni supportate
- `src/utils/trash.js` — cestino: spostamento sicuro tra cartelle, elenco, nomi liberi, sottocartelle vuote
- `src/utils/photoOrder.js` — date dei file e ordine delle foto
- `src/utils/preferences.js` — scelte ricordate tra una volta e l'altra
- `src/utils/session.js` — sessione salvata e ripresa delle scelte
- `src/utils/thumbnails.js` — creazione delle miniature, poche alla volta e prima le più vicine allo schermo
- `src/utils/proximity.js` — quali miniature sono vicine a ciò che si vede
- `src/utils/blankPhoto.js` — riconosce le foto incomplete che non mostrerebbero niente
- `src/utils/pwa.js` — service worker e aggiornamenti: la pagina si ricarica solo dalla schermata iniziale

## Comandi
```bash
npm install
npm run dev       # http://localhost:5173/grimer/
npm run build
npm run preview
npm run lint
npm test -- --run  # unit test (Vitest), accanto al codice: src/**/*.test.js
npm run e2e        # Playwright in e2e/, fa da sé la build; con trace: npm run e2e -- --trace on
```
- Helper e2e in `e2e/support/grimer.js`: cartella vera nell'Origin Private File System, swipe, dialoghi, file rimasti sul disco.
- `e2e/support/site.js`: un sito per ogni test, con il service worker attivo, che può pubblicare una versione nuova o spegnersi. Negli altri e2e il service worker è bloccato.
- `@playwright/test` resta alla versione esatta preinstallata nelle sessioni cloud (oggi 1.63.0): lì non serve `playwright install`.
- Le stesse verifiche girano in CI (`.github/workflows/ci.yml`) su ogni PR e ogni push su `main`.

## Deploy
GitHub Pages (`.github/workflows/deploy.yml`): **ogni push su `main` va subito in produzione**.

Il service worker (`vite-plugin-pwa` in `vite.config.js`) non si toglie cancellando il plugin: chi ha già aperto l'app resterebbe per sempre sull'ultima versione. Prima si pubblica una build con `selfDestroying: true` nelle opzioni del plugin, e la si lascia online finché gli utenti non l'hanno aperta. Attenzione: quella build ricarica anche le pagine con scelte in corso e svuota le cache di tutto il dominio, comprese quelle di altri progetti sotto lo stesso indirizzo.

## Workflow agentico

### Project
- Owner: ronzim
- Project n.: 3
- Status usati: Ready → In Progress → In Review → Done
- Ordine nel Project = priorità. Ordine iniziale: etichette `priority-high`, `priority-medium`, `priority-low`, poi numero di issue.
- **Da sessione cloud** il Project non è raggiungibile: la coda sono le etichette di priorità, poi il numero di issue, e lo stato è nelle label `agent-wip`, `needs-input`, `escalated`. Vale la skill in `.claude/skills/next-task/`; le colonne del Project non vengono aggiornate.

### Comandi di verifica
<!-- eseguiti in ordine, tutti devono passare; typecheck dopo la #24 -->
- `npm run lint`
- `npm test -- --run`
- `npm run build`
- `npm run e2e`

### Regole criticità
Obiettivo: arrivare all'app finita e testata in automatico, che resti solo da provare su un telefono vero. Queste regole prevalgono sui criteri di criticità ed escalation di `/next-task` e sulle righe "Criticità" scritte nelle issue.

**ALTA (escalation) solo se l'agente non può andare avanti da solo:**
- è bloccato da qualcosa che può dare solo Mattia: accessi, permessi, secret, chiavi di firma, account degli store, configurazione del deploy
- ha un dubbio che cambia cosa costruire e la risposta non si ricava da issue, codice o stack: prima lo chiede; senza risposta, `needs-input` e passa al task seguente
- le verifiche restano rosse o la review non converge dopo i tentativi previsti

**BASSA (merge automatico) tutto il resto**, compresi gesti e scelta delle foto, cancellazione dei file, formati, dati salvati, CI, permessi dell'app, nuove dipendenze, `AGENTS.md`. La quantità di codice cambiato non conta mai.

### Condizioni per il merge automatico
- Verifiche verdi e review `APPROVE`.
- Ogni comportamento nuovo o corretto ha un test automatico. Se il diff tocca scelta o cancellazione delle foto, un e2e controlla **quali file restano sul disco**.
- Se manca il test, l'agente lo scrive: non è motivo di escalation.

### Prove su telefono vero
Ciò che si può verificare solo su un dispositivo reale non blocca il merge: l'agente verifica quanto può in emulazione e aggiunge la prova a `docs/prove-su-telefono.md` (cosa fare, risultato atteso, issue).
