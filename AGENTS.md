# AGENTS.md — Grimer

App per ripulire in fretta le foto del telefono: una foto alla volta, swipe a destra per cancellare, a sinistra per tenere, poi review e cancellazione.

## Vincoli di progetto
- **Mai cancellare una foto che l'utente non ha scelto di cancellare.** Vale più di ogni altra cosa: nel dubbio, la foto resta.
- Si cancella solo dopo la review e una conferma esplicita.
- Vale sempre l'ultima scelta fatta su una foto, e solo su una foto che era visibile in quel momento.
- Le foto restano sul dispositivo: niente upload, niente servizi esterni, niente analytics sui contenuti.

## Stack
Stack comune dei progetti personali: TypeScript, npm, Vite, Vue 3 + Tailwind + daisyUI, ESLint, Vitest, Playwright.
Deviazioni di oggi:
- JavaScript, non ancora TypeScript (#24); CSS a mano, senza Tailwind e daisyUI (#27)
- nessun backend: File System Access API, solo browser Chromium (app nativa con Capacitor: #10)
- deploy su GitHub Pages, non Vercel

## Struttura
- `src/App.vue` — stato dell'app (intro → swipe → review) e cancellazione
- `src/components/SwipeScreen.vue` — gesti e scelta
- `src/components/ReviewScreen.vue` — foto segnate, ripristino, conferma
- `src/components/MediaCard.vue` — caricamento e anteprima di foto e video
- `src/utils/fileScanner.js` — lettura della cartella ed estensioni supportate

## Comandi
```bash
npm install
npm run dev       # http://localhost:5173/grimer/
npm run build
npm run preview
```

## Deploy
GitHub Pages (`.github/workflows/deploy.yml`): **ogni push su `main` va subito in produzione**.

## Workflow agentico

### Project
- Owner: ronzim
- Project n.: 3
- Status usati: Ready → In Progress → In Review → Done
- Ordine nel Project = priorità. Ordine iniziale: etichette `priority-high`, `priority-medium`, `priority-low`, poi numero di issue.

### Comandi di verifica
<!-- eseguiti in ordine, tutti devono passare. Fino alla #3 esiste solo il build; typecheck dopo la #24 -->
- `npm run lint`
- `npm test -- --run`
- `npm run build`
- `npm run e2e`

### Regole criticità
**La quantità di codice cambiato non conta mai**: non alza la criticità e non è motivo di escalation. Questa regola prevale sul punto "Dimensione" di `/next-task`.

ALTA se il diff tocca:
- la **cancellazione dei file** (`remove`, `removeEntry`, cestino del sistema, `handleConfirmDelete`)
- permessi di accesso a file o galleria (`showDirectoryPicker`, manifest Android, `Info.plist`)
- `.github/workflows/**`, `.env*`, secret, chiavi di firma dell'app
- `AGENTS.md`, `.claude/**`

MEDIA se:
- cambia **quali foto finiscono tra quelle da cancellare** (gesti, segna, tieni, annulla, ripristina) o quale foto è mostrata mentre si sceglie
- cambia quali file vengono letti (sottocartelle, formati)
- formato dei dati salvati (sessione)
- nuove dipendenze runtime

BASSA: tutto il resto (stile, testi, contatori, docs, test), con verifiche verdi.
