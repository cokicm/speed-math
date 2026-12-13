# Brza Matematika

Mali React test brzine računanja: izaberi operacije (+, −, ×, ÷) i nivo
(brojevi do 10, 20 ili 100), pa reši 10 zadataka što brže. Rezultati (vreme i greške) čuvaju se u
`localStorage` i prikazuju se kao statistika posle svakog testa.
Prijavite grešku: mita.cokic@gmail.com

## Dve verzije

- **Klasična verzija** — originalna aplikacija: samo tekst povratne informacije,
  bez animacije i zvuka.
- **Svemirska verzija 🚀** — proceduralna animacija odgovora. Svaki test
  slučajno bira jednu od PET tema:
  - 🚀 **Svemirski napad** — brod/avion/zmaj bombarduje tvrđavu (pukotine na 3,
    kule padaju na 5/7/9, deseti pogodak = rušenje tvrđave)
  - 🛠️ **Gradimo raketu** — dron donosi delove rakete; tačan odgovor = deo se
    ugrađuje, netačan = deo padne pored i prevrne se na bok (tamo i ostane);
    savršen test (10/10) = raketa poleteta, test sa greškama = raketa se na
    kraju prevrne na bok (nema dovoljno delova da poleti)
  - 🧑‍🚒 **Gasimo požar** — kanader gasi plamen po plamen; 10/10 = kuća spašena
    (duga!)
  - 🌱 **Baštovan** — oblak zaliva biljku koja raste; 10/10 = cvet procveta
    (dolazi leptir) — najlakša tema za najmlađe
  - 🎣 **Ribolov** — 10 riba pliva u reci; tačan odgovor = riba zagrize udicu
    i ribič je izvuče (kofa se puni, reka se prazni), netačan = riba ignoriše
    mamac; 10/10 = puna kofa podignuta uvis

  Kod svih tema netačan odgovor = promašaj koji odražava grešku (prevelik
  odgovor preletava, premali pada pre tvrđave, veća greška = veći promašaj).
  Zvuk je sintetizovan u WebAudio-u (bez fajlova) i može se isključiti
  dugmetom 🔊. Tema se prikazuje u zaglavlju testa i čuva u istoriji.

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
  izbor verzije i teme (klasična/svemirska) i poruke finala po temi
- `src/animationThemes.js` — pet tema animacije (svemirski napad, gradnja
  rakete, gašenje požara, baštovan, ribolov) i zajednički motor (let, fizika,
  čestice, aim-safety ograničenje visine)
- `src/AnswerAnimation.jsx` — canvas domaćin animacije (DPR, resize, rAF petlja,
  prefers-reduced-motion)
- `src/sound.js` — proceduralni zvuk (WebAudio): whoosh, zvižduk, eksplozija,
  promašaj, pljusak, klik, uspeh, rušenje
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
