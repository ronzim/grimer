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
| Con il Risparmio dati di Android attivo e con la rete mobile, arrivare su un video | "Delete" si attiva senza premere play. Se resta disattivato: premere play, e annotarlo nella #8 |
| Scorrere cento foto di fila | L'app non rallenta e Chrome non ricarica la pagina per mancanza di memoria |
