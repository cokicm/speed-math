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
dependencies). Tabs switch themes; buttons trigger each story beat:

- **✅ Tačan odgovor** — plays the hit beat and advances the progress state
- **❌ Netačan odgovor** — plays the miss beat
- **🎯 Cilj (10/10)** — jumps to 9/10 and plays the final hit + goal
- **↺ Od početka** — resets the scene
