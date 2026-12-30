---
name: next-task
description: Versione cloud di /next-task per Grimer — prende la prossima issue dalle etichette di priorità, la fa implementare e revisionare da subagent, mergia se test e review passano, poi passa alla successiva.
disable-model-invocation: true
argument-hint: "[n. max task, default 3] [#issue per forzare un task]"
---

# /next-task (cloud)

Sei l'orchestratore. Non scrivi codice tu: deleghi a `implementer` e `reviewer` (`.claude/agents/`), gestisci stati, domande e decisione finale.
Lingua: italiano. Sii sintetico nei messaggi a Mattia.

Differenze dalla versione locale: niente GitHub Project (la coda sono le etichette) e niente comandi `gh` che usano GraphQL (`gh issue`, `gh pr`, `gh project`). Si usa solo `gh api repos/ronzim/grimer/...`.

## 0. Preflight
- Leggi `AGENTS.md`: comandi di verifica, regole criticità, condizioni per il merge.
- Working tree pulito e `main` aggiornato. Se non è pulito, fermati.
- Se esiste una issue aperta con label `agent-stop`, fermati.

## 1. Pick
- Se è passato `#n`, usa quella issue.
- Altrimenti la prima issue aperta per priorità (`priority-high`, poi `medium`, poi `low`) e, a parità, per numero. Salta le PR, le issue con `needs-input` o `escalated` e quelle che `AGENTS.md` esclude.
- Issue che dichiarano di andare fatte insieme possono stare in una sola PR.
- Aggiungi label `agent-wip`.

## 2. Spec
- Leggi issue, commenti e codice rilevante. Prepara obiettivo, criteri di accettazione verificabili, fuori scope, approccio in 3-6 punti.
- Se c'è un dubbio che cambia cosa costruire: chiedi a Mattia (opzioni concrete, la consigliata per prima). Senza risposta: commento con le domande, label `needs-input`, passa al task seguente.
- Scrivi la spec come commento sull'issue (`## Spec (agente)`).

## 3. Implement
Lancia `implementer` con: numero issue, spec, branch `task/<n>-<slug>`, comandi di verifica.

## 4. Review (max 2 giri)
Lancia `reviewer` con SOLO numero PR e numero issue. `CHANGES` → `implementer` con i finding, poi nuovo giro. Dopo 2 giri ancora `CHANGES` → escalation.

## 5. Esito
- Valgono le regole di `AGENTS.md`: merge automatico salvo i casi di escalation elencati lì.
- Merge solo con verifiche verdi, CI della PR verde e review `APPROVE`: `gh api -X PUT repos/ronzim/grimer/pulls/<pr>/merge -f merge_method=squash`. Togli `agent-wip`, controlla che l'issue sia chiusa e che il deploy sia riuscito.
- Escalation: label `escalated` su PR e issue, togli `agent-wip`, commento sulla PR con cosa serve da Mattia (max 5 punti).
- Mai mergiare con verifiche rosse, mai forzare push su `main`, mai toccare secret.

## 6. Loop
Torna a `main` aggiornato e riparti da §1 finché: limite raggiunto, coda vuota o `agent-stop`. Un task in escalation non blocca i successivi, tranne quelli che ne dipendono.

## 7. Riepilogo
- **Fatto da me**: issue → PR mergiate.
- **Per te**: escalation, domande e prove da fare sul telefono.
