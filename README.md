# Brza Matematika

Mali React test brzine računanja: izaberi operacije (+, −, ×, ÷) i nivo
(brojevi do 10, 20 ili 100), pa reši 10 zadataka što brže. Rezultati (vreme i greške) čuvaju se u
`localStorage` i prikazuju se kao statistika posle svakog testa.
Prijavite grešku: mita.cokic@gmail.com

## Dve verzije

- **Klasična verzija** — originalna aplikacija: samo tekst povratne informacije,
  bez animacije i zvuka.
- **Svemirska verzija 🚀** — proceduralna animacija odgovora: brod/avion/zmaj
  proleti i bombarduje tvrđavu. Tačan odgovor = pogodak koji oštećuje tvrđavu
  (pukotine na 2, kule padaju na 4/6/8, deseti pogodak = rušenje tvrđave i
  finale). Netačan odgovor = promašaj koji odražava grešku (prevelik odgovor
  preletava, premali pada pre tvrđave, veća greška = veći promašaj). Zvuk je
  sintetizovan u WebAudio-u (bez fajlova) i može se isključiti dugmetom 🔊.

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

- `src/MathTasks.jsx` — glavna logika: generisanje zadataka, ocenjivanje, timer,
  izbor verzije (klasična/svemirska) i finale rušenja tvrđave
- `src/AnswerAnimation.jsx` — proceduralna animacija odgovora (brod/avion/zmaj,
  fizika bombe, oštećenje i rušenje tvrđave)
- `src/sound.js` — proceduralni zvuk (WebAudio): whoosh, zvižduk bombe, eksplozija,
  promašaj, rušenje
- `src/UserMetricDisplay.jsx` — statistika i istorija testova
- `src/TaskTypeSelector` — biranje operacija, nivoa i pregled primera zadataka
- `src/App.jsx` — koren aplikacije
- `index.html` — HTML ulazna tačka (Vite konvencija)
- `public/` — statika (manifest, ikonice, robots.txt)

## Napomene

- Odgovor se unosi velikom numeričkom tastaturom u aplikaciji (deca se ne
  bore sa sistemskom tastaturom — ona se uopšte ne otvara). Fizička tastatura
  na računaru takođe radi (cifre, Backspace, Enter). Zadatak i odgovor dele
  jedan red (radni stil: `7 + 5 = ___`). Panel za podešavanje (operacije,
  interval) se sakriva tokom testa.
- Pre testa se prikazuje odbrojavanje 3-2-1; vreme počinje tek kad se pojavi
  prvi zadatak.
- Niz tačnih odgovora se prikazuje kao 🔥 u zaglavlju, a najbolje vreme na
  početnom ekranu (🥇) daje cilj za pobediti.
- Zadaci se ne ponavljaju unutar jednog testa; ako je mogućih kombinacija
  manje od potrebnog broja, dozvoljeno je ponavljanje (umesto zamrzavanja).
- Nivoi prate školski program („do 10“, „do 20“, „do 100“) i jednoznačno su
  mapirani po operacijama: kod sabiranja i oduzimanja SVI brojevi u zadatku —
  uključujući rezultat — ostaju u granici nivoa; kod množenja u granici
  ostaju faktori (proizvod može biti veći, jer je to poenta učenja tablice);
  kod deljenja u granici ostaje deljenik. Ispod tastera se uživo prikazuju
  primeri zadataka sa rešenjima, tako da roditelj odmah vidi šta dete dobija
  na izabranom nivou.
- Istorija se čuva do 50 testova.
