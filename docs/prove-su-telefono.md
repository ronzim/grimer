# Prove su telefono

Cose che i test automatici non possono confermare del tutto: si provano a mano, con Chrome su Android.

## Installazione e uso offline (#26)

| Cosa fare | Risultato atteso |
| --- | --- |
| Aprire Grimer in Chrome, poi menu ⋮ → "Aggiungi a schermata Home" → "Installa" | Chrome propone di installarla; l'icona (due foto su fondo scuro) compare tra le app, intera e non tagliata, con il nome "Grimer" |
| Aprirla dall'icona | Si apre a schermo intero, senza barra degli indirizzi; barra di stato e schermata di avvio sono scure come l'app |
| Nell'app installata: aprire una cartella, segnare una foto, aprire la review. Ripetere con la navigazione a gesti e con quella a tre pulsanti | "Keep", "Delete", "Review" e il pulsante in fondo alla review si vedono interi e si toccano, senza finire dietro alle barre di Android |
| Chiudere l'app, attivare la modalità aereo, riaprirla dall'icona | Si apre e funziona fino in fondo: cartella, swipe, review, cancellazione |
| Dopo una nuova pubblicazione: chiudere e riaprire l'app, restando sulla schermata iniziale | Entro qualche secondo passa da sola alla versione nuova, senza svuotare la cache |
| Aprire una cartella e segnare qualche foto prima di una nuova pubblicazione; dopo, passare a un'altra app, tornare in Grimer e continuare | La pagina non si ricarica e le foto segnate ci sono ancora; la versione nuova arriva alla riapertura |
