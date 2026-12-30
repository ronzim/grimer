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

## Installazione e uso offline (#26)

| Cosa fare | Risultato atteso |
| --- | --- |
| Aprire Grimer in Chrome, poi menu ⋮ → "Aggiungi a schermata Home" → "Installa" | Chrome propone di installarla; l'icona (due foto su fondo scuro) compare tra le app, intera e non tagliata, con il nome "Grimer" |
| Aprirla dall'icona | Si apre a schermo intero, senza barra degli indirizzi; barra di stato e schermata di avvio sono scure come l'app |
| Nell'app installata: aprire una cartella, segnare una foto, aprire la review. Ripetere con la navigazione a gesti e con quella a tre pulsanti | "Keep", "Delete", "Review" e il pulsante in fondo alla review si vedono interi e si toccano, senza finire dietro alle barre di Android |
| Chiudere l'app, attivare la modalità aereo, riaprirla dall'icona | Si apre e funziona fino in fondo: cartella, swipe, review, cancellazione |
| Dopo una nuova pubblicazione: chiudere e riaprire l'app, restando sulla schermata iniziale | Entro qualche secondo passa da sola alla versione nuova, senza svuotare la cache |
| Aprire una cartella e segnare qualche foto prima di una nuova pubblicazione; dopo, passare a un'altra app, tornare in Grimer e continuare | La pagina non si ricarica e le foto segnate ci sono ancora; la versione nuova arriva alla riapertura |
