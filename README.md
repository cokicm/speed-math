# Brza Matematika

Mali React test brzine računanja: izaberi igrača, operacije (+, −, ×, ÷) i
interval brojeva, pa reši 10 zadataka što brže. Rezultati (vreme i greške)
čuvaju se po igraču u `localStorage` i prikazuju se kao statistika posle
svakog testa.

## Pokretanje

```bash
npm install
npm start        # razvojni server na http://localhost:3000
```

## Ostale komande

```bash
npm run build      # produktni build u ./build
npm run preview    # poslužuje produktni build lokalno
npm test           # pokreće testove jednom
npm run test:watch # testovi u watch režimu
```

## Struktura

- `src/MathTasks.jsx` — glavna logika: generisanje zadataka, ocenjivanje, timer
- `src/AnswerAnimation.jsx` — proceduralna animacija odgovora: svemirski brod
  bombarduje tvrđavu (pogodak = tačan odgovor; promašaj odražava grešku —
  prevelik odgovor preletava, premali padne pre tvrđave, veća greška = veći promašaj)
- `src/UserMetricDisplay.jsx` — statistika igrača
- `src/TaskTypeSelector` — biranje operacija i intervala brojeva
- `src/App.jsx` — koren aplikacije
- `index.html` — HTML ulazna tačka (Vite konvencija)
- `public/` — statika (manifest, ikonice, robots.txt)

## Napomene

- Zadaci se ne ponavljaju unutar jednog testa; ako je mogućih kombinacija
  manje od potrebnog broja, dozvoljeno je ponavljanje (umesto zamrzavanja).
- Istorija se čuva do 50 testova po igraču.
