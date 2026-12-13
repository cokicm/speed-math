# Animation themes — proposal

## Goal

Each test randomly picks one animation theme. Every theme provides the same
four story beats, driven by the answers:

1. **✅ Correct answer** — the payload (bomb / part / water) hits the target
2. **❌ Incorrect answer** — the payload misses, and the miss direction and
   size mirror the error (too big → overshoots, too small → falls short)
3. **🔁 Multiple correct answers** — a persistent scene object visibly
   advances per hit (damage / assembly / extinguishing / growth)
4. **🎯 Goal (all 10 correct)** — a scripted finale that resolves the story

If the test ends with mistakes, each theme has its own "not quite" ending.

## Core insight: one engine, four skins

All themes share the same skeleton — *a vehicle crosses the sky carrying a
payload and releases it on a solved parabola* (release point computed from
real physics, exactly like the current spaceship). Only the art, the impact
effects, the cumulative scene and the finale differ. The current
`AnswerAnimation` therefore generalizes into a theme registry:

```js
{
    id, label,                        // shown in the test header + record
    reset(),                          // fresh scene per test
    backdrop(t),                      // sky, ground, scenery
    drawState(t, hits),               // the cumulative scene object
    playHit(event),                   // correct-answer beat
    playMiss(event),                  // incorrect-answer beat
    playGoal(),                       // 10/10 finale
}
```

The demo page (`animation-themes.html`) is a working prototype of exactly
this architecture, so porting a chosen theme into the app is mechanical.

## The four proposed themes

| | 🚀 Svemirski napad | 🛠️ Gradimo raketu | 🧑‍🚒 Gasimo požar | 🌱 Baštovan |
|---|---|---|---|---|
| Vehicle | Spaceship/jet/dragon | Delivery drone | Water bomber (kanader) | Rain cloud |
| Payload | Bomb | Rocket part crate | Water blob | Water blob |
| ✅ Hit | Explosion on the fortress | Part snaps into place with a flash | Flame region extinguished with steam | Plant grows one stage |
| ❌ Miss | Crater stays on the ground | Crate shatters beside the pad | Puddle, fire flares up | Weed sprouts beside the plant |
| 🔁 Progress | Fortress degrades: cracks at 3, towers fall at 5/7/9 | Rocket assembles from 10 parts | Fire recedes region by region | Sprout → stem → leaves → bud |
| 🎯 Goal | **Fortress collapses** into rubble | **Rocket launches** with flame and smoke | **House saved** — rainbow appears | **Flower blooms**, butterfly arrives |
| "Not quite" | Tvrđava je preživela | Raketa nije spremna | Požar nije ugašen | Cvet nije procvetao |
| Mood | destruction (current) | construction | rescue | growth — best for the youngest |

### 🎣 Ribolov (10 riba u reci) — applied to the app (v2)

The fishing theme inverts the shared skeleton: instead of an aerial drop,
the payload is a **cast** — the same solved-parabola physics launched from a
fixed point (the rod tip). "Miss mirrors the error" maps naturally onto
cast accuracy.

- **Scene**: a lake, a rowboat with the fisherman on the left, and **10
  fish** swimming in the river, each wandering around its home spot
- **✅ Correct**: the cast lands on a fish → it **bites** (a short struggle
  at the hook) → the fisherman **reels it out of the water** in a spray
  arc → it lands in the **bucket** on the boat
- **❌ Incorrect**: the cast lands short/long of the fish (mirroring the
  error) → the red-white **bobber stays floating** on the water, and the
  nearest fish **turns away and ignores the bait** (holds still, facing
  away from it)
- **🔁 Progress**: the river visibly empties and the bucket fills — one
  fish tail pokes out of the bucket per catch; kids can count the fish
  left in the river
- **🎯 Goal (10/10)**: the bucket is full — the fisherman **hoists it
  overhead**, tails fanned out, water dripping — "Sve ribe su ulovljene!
  🎣"; imperfect tests end with "Ribe su i dalje u reci… 🐟"
- **Sounds**: reuses existing ones — whoosh (cast), splash (landing),
  click (reel tug), success chime (finale); nothing new needed
- **Integration notes**: applied to the app (`THEMES.fishing` in
  `src/animationThemes.js`). The catch commits when the fish lands in the
  bucket (scene.hits advances at the end of the beat); the theme implements
  its own beat actors (cast + reel) instead of the shared fly-by, which the
  createScene API supports directly. The rod tracks busy casts so exactly
  one line is visible at any moment (no dangling line next to the cast
  line). This demo page mirrors the applied theme.

## Integration sketch (when approved)

- `startExercise` picks a random theme (advanced version only) and passes it
  to `AnswerAnimation`; the theme label joins the test header (🛠️ Gradimo
  raketu · Zadatak 3 od 10) and is stored in the exam record
- The miss-mirrors-the-error mechanic stays identical in all themes — it is
  a property of the shared fly-by engine, not of any theme
- A later option: let a child pick a favourite theme (kids get attached),
  with "random" as the default

## Demo

Open `proposals/animation-themes.html` in any browser (no build, no
dependencies). Tabs switch themes (including the proposed 🎣 Ribolov);
buttons trigger each story beat:

- **✅ Tačan odgovor** — plays the hit beat and advances the progress state
- **❌ Netačan odgovor** — plays the miss beat
- **🎯 Cilj (10/10)** — jumps to 9/10 and plays the final hit + goal
- **↺ Od početka** — resets the scene
