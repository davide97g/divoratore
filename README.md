# Il Divoratore (delle dune)

Giorno 17 di "Videogiochi della mia infanzia" (esce il 17 dicembre 2026). Sei il verme gigante del deserto:
un leviatano lungo centinaia di metri: tieni premuto per scendere in profondità, rilasci per risalire (più giù vai, più alto salti, ma più tardi esci: il cerchio sulla sabbia dice dove) e divori quello che fa rumore.

- Mondo infinito a riquadri (dune a mezzaluna, altopiani di roccia dove il verme non passa, campi di spezia rossa).
- Prede: mietitrici di spezia (in allarme chiamano il trasportatore che le porta via: mangiale prima, o mangia anche
  lui), carovane di cingolati, pellegrini che scappano sulla roccia e piantano battitori, ricognitori in volo.
- Sazietà che cala (più piano nella spezia), giorno e notte (di notte punti ×1,5), tempeste di sabbia (prede ferme, ×2).
- Suono sintetizzato (Web Audio): fruscio della sabbia, rombo, vento, ruggito, crunch, sirene, battitori; sopra, cinque
  campioni registrati di impatti e rombi (CC0 OpenGameArt + CC BY 4.0 BudgetPixel AI, crediti in `sfx/CREDITS.md`).
- Tre stadi: **cucciolo** in una caverna con un'apertura di luce in mezzo (mangia 18 prede, poi salta dal profondo
  dentro il fascio ed esci), **verme** libero nel deserto, **gigante** (a 40 xp) che divora anche dal basso aprendo
  sabbie mobili enormi che risucchiano le prede.
- Bassi pesanti: colpi "cl-tum" doppi sotto la sabbia (sub sinusoidale con caduta di tono + click + saturazione,
  armonica sopra 110 Hz per gli speaker del telefono), vibrazione più forte per stadio.
- Classifica della serie (game id `divoratore`, anonimo "Verme").

`bun run dev` (:5417), `bun run check`. Test: `?bot`, `?touch`, `?t=0..1` (ora), `?storm`, `?seconds=N`,
`?stage=1..3` (stadio di partenza), `?grown` (cucciolo già cresciuto), `?camd=0.5` (camera vicina), `?starve`, `?debug`; `window.dv.state`.
