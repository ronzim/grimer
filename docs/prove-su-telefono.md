# Prove su telefono

Cose che i test automatici non possono confermare del tutto: si provano a mano, con Chrome su Android.

## Gesti dello swipe (#6, #7, #9)

| Cosa fare | Risultato atteso |
| --- | --- |
| Trascinare la foto verso destra e, senza alzare il dito, far partire un'interruzione di sistema (es. screenshot con i tasti, tendina delle notifiche con l'altra mano). Poi toccare la foto. | La foto torna al centro, resta la stessa e niente viene segnato |
| Allargare e stringere due dita sulla foto, anche in orizzontale | Nessuna scelta |
| Scorrere in verticale o in diagonale, con il pollice | Nessuna scelta; gli swipe normali con il pollice invece funzionano |
| Swipe veloce e subito dopo un tocco su "Keep", "Delete" o "Review" | Il tocco funziona al primo colpo, e una volta sola |
| In un video: trascinare la barra di avanzamento, premere play, poi fare swipe sul video | La barra e il play funzionano e non scelgono; lo swipe sceglie |
| In un video a schermo intero: trascinare il dito in orizzontale | Nessuna scelta |

## Foto mostrata e caricamento (#8)

Usare una cartella con foto vere della fotocamera (12 MP o più) e almeno due video.

| Cosa fare | Risultato atteso |
| --- | --- |
| Guardare una foto per un secondo, poi passare alla successiva | La successiva compare subito e "Delete" non si vede disattivato |
| Premere "Keep" molto in fretta, dieci volte di fila | Non ricompare mai una foto già passata; "Delete" resta disattivato finché la foto non si vede |
| Con foto da 50 MP o più, due tocchi di seguito su "Delete" | La prima foto sparisce subito e compare "Loading..."; viene segnata solo quella. "Delete" si attiva quando si vede la seguente: annotare nella #8 quanto ci mette |
| Appena scelta una foto, passare a un'altra app e tornare | Si vede la foto seguente e "Delete" è attivo |
| Con il Risparmio dati di Android attivo e con la rete mobile, arrivare su un video | "Delete" si attiva senza premere play. Se resta disattivato: premere play, e annotarlo nella #8 |
| Scorrere cento foto di fila | L'app non rallenta e Chrome non ricarica la pagina per mancanza di memoria |

## "Undo" e contatore (#13, #14)

| Cosa fare | Risultato atteso |
| --- | --- |
| Con il pollice, toccare "Undo" subito dopo uno swipe veloce, più volte di fila | Il pulsante si raggiunge e risponde al primo colpo; ogni tocco è un passo indietro e nessuna foto viene segnata |
| Con foto da 12 MP o più: "Undo" e subito un tocco su "Delete" | Finché la foto non si rivede "Delete" è disattivato e non succede niente; poi si attiva |
| Guardare la riga in alto con il telefono in verticale e in orizzontale, nel browser e nell'app installata, dopo aver segnato una foto e averne messa una nel cestino | Contatore, "Undo", "Review" e "Trash" si leggono interi, non coprono la foto e non finiscono dietro alla barra di stato o alla fotocamera |
| Segnare qualche centinaio di foto e aprire la review | Lo spazio occupato compare accanto al numero di foto; annotare nella #14 quanto ci mette |

## Cestino (#35)

Usare una cartella di prova con copie di qualche foto e di un video, non la cartella della fotocamera. Con un gestore di file si controlla cosa c'è davvero nella cartella e in `_Grimer trash`.

| Cosa fare | Risultato atteso |
| --- | --- |
| Segnare due foto e un video, poi "Move to trash" | I tre file sono in `_Grimer trash`, si aprono e hanno la stessa dimensione di prima; nella cartella non ci sono più |
| Guardare la data di modifica dei file nel cestino | Uguale a prima se il browser sa spostarli. Se è quella di adesso li ha copiati: va bene, ma annotarlo nella #35 |
| Spostare nel cestino un video di qualche centinaio di MB | Finisce senza bloccare l'app; annotare quanto ci mette |
| Lo stesso video con poco spazio libero sul telefono | Se lo spazio non basta: "Failed: 1", il video resta nella cartella e in review con il segno "Not moved", nel cestino non resta niente |
| Chiudere Chrome, riaprire Grimer e la stessa cartella | "Trash (N)" c'è ancora e le foto nel cestino non compaiono nello swipe |
| "Restore" su una foto, poi "Restore all" | Le foto tornano nella cartella, si aprono e sono intatte |
| Mettere nella cartella una foto con lo stesso nome di una nel cestino, poi ripristinare | Ci sono tutte e due: quella ripristinata si chiama `nome (1).jpg` |
| "Empty trash", prima annullando e poi confermando | Annullando non cambia niente; confermando spariscono solo i file del cestino e lo spazio libero aumenta |
| Aprire la galleria (Google Foto e quella del telefono) con delle foto nel cestino, e di nuovo dopo il ripristino | Nel cestino non si vedono, grazie a `.nomedia`; dopo il ripristino tornano, nello stesso punto di prima. Annotare cosa succede |
| Controllare i file nascosti in `_Grimer trash` dopo più spostamenti | C'è un solo `.nomedia` |

## Avanzamento e foto non spostate (#17, #42)

Usare la stessa cartella di prova, con almeno cento foto. Per l'ultima riga ne serve una su una scheda SD o su una chiavetta USB.

| Cosa fare | Risultato atteso |
| --- | --- |
| Segnare tutte le foto, "Move to trash", poi "Restore all" e di nuovo nel cestino, infine "Empty trash" | In basso si legge "Moving 12 of 100..." (poi "Restoring", "Deleting") e il numero cresce; i pulsanti sono disattivati fino alla fine. Annotare nella #17 quanto ci mette |
| Segnare tre foto, aprire la review, cancellarne una con un gestore di file, tornare in Grimer e "Move to trash" | "Moved 2 files to trash. 1 was already gone." e in review non resta niente. Se dice "Failed: 1", annotarlo nella #17: vorrebbe dire che Android segnala il file mancante in un altro modo |
| Segnare tre foto dalla scheda SD, aprire la review, togliere la scheda e "Move to trash". Poi "Back to Swipe" | "Moved 0 files to trash. Failed: 3", le tre foto restano in review con il segno "Not moved" e "Trash (N)", se c'era, resta. Rimessa la scheda e riaperta la cartella, le foto ci sono tutte |
| Con TalkBack attivo: scegliere una foto con uno swipe, poi attivare "Delete" sulla seguente | Funziona al primo colpo |

## Installazione e uso offline (#26)

| Cosa fare | Risultato atteso |
| --- | --- |
| Aprire Grimer in Chrome, poi menu ⋮ → "Aggiungi a schermata Home" → "Installa" | Chrome propone di installarla; l'icona (due foto su fondo scuro) compare tra le app, intera e non tagliata, con il nome "Grimer" |
| Aprirla dall'icona | Si apre a schermo intero, senza barra degli indirizzi; barra di stato e schermata di avvio sono scure come l'app |
| Nell'app installata: aprire una cartella, segnare una foto, aprire la review. Ripetere con la navigazione a gesti e con quella a tre pulsanti | "Keep", "Delete", "Review" e il pulsante in fondo alla review si vedono interi e si toccano, senza finire dietro alle barre di Android |
| Chiudere l'app, attivare la modalità aereo, riaprirla dall'icona | Si apre e funziona fino in fondo: cartella, swipe, review, cestino |
| Dopo una nuova pubblicazione: chiudere e riaprire l'app, restando sulla schermata iniziale | Entro qualche secondo passa da sola alla versione nuova, senza svuotare la cache |
| Aprire una cartella e segnare qualche foto prima di una nuova pubblicazione; dopo, passare a un'altra app, tornare in Grimer e continuare | La pagina non si ricarica e le foto segnate ci sono ancora; la versione nuova arriva alla riapertura |

## Ordine delle foto (#15)

Usare la cartella della fotocamera, se possibile con migliaia di foto: basta guardarle, senza spostare niente nel cestino. Solo l'ultima riga, che ripristina una foto, si prova con la cartella di prova del cestino, non con quella vera.

| Cosa fare | Risultato atteso |
| --- | --- |
| Aprire la cartella con "Newest first" e scorrere una ventina di foto, confrontandole con la galleria | Si parte dalla foto più recente e gli scatti simili sono uno dopo l'altro |
| Misurare quanto resta "Scanning folder..." e contare le foto della cartella | Pochi secondi anche con migliaia di foto. Annotare nella #15 tempo e numero di foto: sul computer 5000 file richiedono meno di mezzo secondo |
| Chiudere Chrome, riaprire Grimer e la stessa cartella | Le prime foto sono le stesse, nello stesso ordine. Se cambia, o segue i nomi e non le date, annotarlo nella #15: vorrebbe dire che Chrome non legge le date vere |
| Scegliere "Oldest first", chiudere Grimer, riaprirlo e aprire la cartella | La scelta è rimasta e si parte dalla foto più vecchia |
| Nella cartella di prova: ripristinare una foto dal cestino e riaprire la cartella | La foto è al suo posto; se è tra le più recenti, il browser l'ha copiata invece di spostarla: è un limite noto |

## Riprendere la sessione (#12)

Usare la cartella di prova del cestino. Provare le prime tre righe sia in Chrome sia nell'app installata.

| Cosa fare | Risultato atteso |
| --- | --- |
| Aprire la cartella, segnare due foto e tenerne una, poi chiudere Chrome (o l'app installata) dalle app recenti e riaprire Grimer | La schermata iniziale propone "Resume" con il nome della cartella, "3 swiped so far, 2 marked for deletion." |
| Toccare "Resume" | Android chiede di nuovo il permesso, senza far scegliere la cartella; poi si vede la quarta foto, con "Review 2 marked", e la review mostra le due foto giuste. Annotare nella #12 se il permesso non viene chiesto, o se bisogna riscegliere la cartella |
| Ripetere, ma negare il permesso | Un messaggio lo spiega e "Resume" resta; toccandolo di nuovo e accettando si riprende. Se dopo più rifiuti Android non chiede più niente, annotarlo nella #12 |
| Fare una scelta e chiudere subito Grimer dalle app recenti, più volte. Lo stesso dopo "Undo" e dopo "Restore" nella review | Alla ripresa manca al massimo l'ultima cosa fatta; nessuna foto risulta segnata se non è stata scelta |
| Chiudere Grimer mentre sposta nel cestino molte foto o un video grande, poi riprendere | Le foto già spostate sono in "Trash (N)", le altre sono ancora segnate, e nessuna foto manca |
| Con la sessione a metà: con un gestore di file cancellare una foto segnata e copiarne una nuova nella cartella, poi riprendere | Quella nuova si vede e non è segnata; le altre segnate lo sono ancora |
| Lasciare Grimer in background per qualche ora, usando altre app, poi tornarci | Se la pagina si è ricaricata, "Resume" riporta allo stesso punto |
| Con la cartella della fotocamera e almeno qualche centinaio di foto già giudicate: fare degli swipe veloci, senza spostare niente nel cestino | Gli swipe restano fluidi come all'inizio |
| In una scheda in incognito, senza altro di importante aperto in Chrome: aprire la cartella di prova, fare una scelta, ricaricare la pagina; poi toccare "Resume" | Dopo la ricarica Grimer si apre normalmente. Annotare nella #12 se con "Resume" Chrome si chiude: succede con Chrome 153 su computer, per un suo difetto |

## Miniature in review e nel cestino (#16)

Usare una cartella di prova con le copie di almeno cento foto della fotocamera (meglio trecento), qualche screenshot lungo o panoramica e due o tre video, uno girato in verticale.

| Cosa fare | Risultato atteso |
| --- | --- |
| Segnare tutte le foto, aprire la review e scorrerla fino in fondo, prima piano e poi veloce | Si apre subito. Scorrendo piano le miniature sono già pronte; scorrendo veloce si vede "Loading..." e compaiono appena ci si ferma. Annotare nella #16 quanto ci mettono |
| Guardare foto verticali, panoramiche e screenshot lunghi | Sono dritti, interi, non deformati e abbastanza nitidi da riconoscerli |
| Guardare i video, anche con il Risparmio dati attivo | Si vede il primo fotogramma, dritto, con il segno ▶ in alto a destra; nessun lettore e nessun suono. Se al suo posto c'è il nome del file, annotarlo nella #16 |
| Scorrere veloce e toccare subito "Restore" su una foto che è ancora "Loading..." | Sparisce solo quella; le altre miniature non si ricaricano |
| Dalla review passare per un minuto a un'altra app pesante (fotocamera, un gioco) e tornare | Le miniature si vedono ancora, e se Chrome non ha ricaricato la pagina le foto segnate ci sono tutte |
| Spostare tutto nel cestino, aprirlo e ripetere la prima prova | Come nella review |

## Formati (#18, #19)

Usare una cartella di prova con copie di: qualche foto normale, un HEIC (da un iPhone, o dalla fotocamera se salva in "alta efficienza"), un DNG, un AVIF, un `.mov` di iPhone, un `.3gp` di un vecchio telefono, un video in HEVC (H.265), una foto WebP ricevuta in chat.

| Cosa fare | Risultato atteso |
| --- | --- |
| Aprire la cartella e guardare sotto al contatore, con il telefono in verticale e in orizzontale | Si legge "Skipped 2 files: 1 DNG, 1 HEIC" senza sforzo, e non copre né la foto né i pulsanti. In fondo alla cartella c'è ancora, sotto "All Done!" |
| Controllare con un gestore di file, dopo aver spostato qualche foto nel cestino | HEIC e DNG sono dove erano |
| Arrivare sul `.mov`, sul `.3gp` e sul video HEVC | Si vedono come video. Quelli che il telefono non sa aprire mostrano nome, dimensione e "Preview not available", e "Delete" è attivo: annotare nella #18 quali |
| Guardare l'AVIF e il WebP, e scorrere veloce una cartella con molti WebP | Si vedono, e "Delete" si attiva con la stessa prontezza delle altre foto |
| Aprire una cartella di soli HEIC | Un messaggio dice che non c'è niente da mostrare e quanti HEIC sono stati saltati |

## Sottocartelle (#20)

Usare una cartella di prova con qualche foto e due sottocartelle, una con un'altra dentro (per esempio `Viaggi/Roma`). In due cartelle mettere foto diverse con lo stesso nome. Con un gestore di file si controlla cosa c'è davvero.

| Cosa fare | Risultato atteso |
| --- | --- |
| Aprire la cartella con "Include subfolders" spento, poi acceso | Spento: solo le foto direttamente nella cartella. Acceso: tutte, e in alto a sinistra sulla foto si legge la sottocartella, per esempio "Viaggi/Roma" |
| Guardare la casella con il telefono in verticale e in orizzontale, all'inizio, con "Resume" e in "All Done!"; accenderla e riaprire Grimer | Si legge e si tocca bene, niente esce dallo schermo; resta accesa |
| Mettere la stessa foto in due sottocartelle dal percorso lungo che finiscono con lo stesso nome (per esempio `WhatsApp/Media/WhatsApp Video` e `WhatsApp Business/Media/WhatsApp Video`), segnarle e guardarle nello swipe, in review e nel cestino | Nello swipe il percorso può essere accorciato, ma l'ultima cartella si legge intera. In review e nel cestino il percorso è sotto la foto e si legge tutto, andando a capo |
| Fare uno swipe partendo dal nome della sottocartella; in un video usare i comandi | Lo swipe sceglie; il nome non copre i comandi del video |
| Con le due foto con lo stesso nome: segnarne una, "Move to trash" | In `_Grimer trash` c'è solo quella, nella sottocartella giusta; l'altra è al suo posto |
| Cancellare `Viaggi` con il gestore di file, poi "Restore all" | `Viaggi` è di nuovo lì con le sue foto; le sottocartelle del cestino sono sparite |
| Spostare nel cestino una foto di `Viaggi`, copiare in `_Grimer trash/Viaggi` un file `desktop.ini` (basta un file di testo con quel nome), poi "Restore all" | La foto torna al suo posto; `_Grimer trash/Viaggi` e `desktop.ini` restano. Il browser non elenca quel file, quindi per l'app la cartella è vuota: se sparisce, annotarlo nella #20 |
| Cambiare solo una maiuscola nel nome di una sottocartella (da `Viaggi` a `viaggi`) che ha già foto nel cestino, segnare un'altra sua foto e "Move to trash"; poi "Restore all" | Le foto ci sono tutte, nel cestino e poi al loro posto. Se una resta in review con il segno "Not moved", annotarlo nella #20 insieme a cosa si vede in `_Grimer trash` |
| Con un cestino creato prima di questa versione: aprire la stessa cartella e "Trash (N)" | Le foto ci sono, si ripristinano e si eliminano come prima |
| Aprire `DCIM`, o un'altra cartella con migliaia di foto, con la casella accesa. Basta guardare, senza spostare niente | Nessuna miniatura della galleria (`.thumbnails`) tra le foto. Annotare nella #20 quanto resta "Scanning folder..." e quante foto ci sono: sul computer 5000 foto in 50 cartelle richiedono circa mezzo secondo |
