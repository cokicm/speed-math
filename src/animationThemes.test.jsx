import { describe, test, expect } from 'vitest';
import { THEMES, createScene, pickThemeId } from './animationThemes';

/*
 * Headless tests for the animation themes: a stubbed 2D context stands in
 * for the canvas (jsdom has none), and the scenes are driven frame-by-frame
 * so every beat — fly-by, payload fall, impact, cumulative state, and the
 * goal finale — executes for real for all four themes.
 */

const ctx = new Proxy({}, {
    get: (target, key) => {
        if (key === 'canvas') return { width: 0, height: 0 };
        return () => ({ addColorStop: () => {} });
    },
    set: () => true,
});

// Monotonic simulated time (never rewind between stepping windows).
// dt matches the engine's per-frame cap (0.034s) so stepped time equals
// scene time.
let simTime = 50;
const stepScene = (scene, seconds) => {
    const dt = 0.034;
    for (let elapsed = 0; elapsed < seconds; elapsed += dt) {
        scene.frame(simTime);
        simTime += dt * 1000;
    }
};

Object.values(THEMES).forEach((theme) => {
    describe(`theme: ${theme.id}`, () => {
        test('plays a full run: 10 hits advance the scene and the final hit fires the goal', () => {
            const scene = createScene({ ctx, width: 640, height: 300 });
            scene.setTheme(theme);

            for (let i = 0; i < 10; i++) {
                scene.playEvent({ correct: true, diff: 0, preDamage: i, final: i === 9 });
                stepScene(scene, 6); // slowest flights take ~5s at this width
                expect(scene.hits).toBe(i + 1);
            }

            stepScene(scene, 8); // impact settles -> goal plays out fully
            expect(scene.S.goalDone).toBe(true);
            expect(scene.hits).toBe(10);
            expect(scene.idle()).toBe(true);
        });

        test('miss beats never advance the scene state and leave persistent scars', () => {
            const scene = createScene({ ctx, width: 640, height: 300 });
            scene.setTheme(theme);

            scene.playEvent({ correct: false, diff: 3, preDamage: 0 });
            stepScene(scene, 6);
            expect(scene.hits).toBe(0);

            scene.playEvent({ correct: false, diff: -3, preDamage: 0 });
            stepScene(scene, 6);
            expect(scene.hits).toBe(0);
            expect(scene.idle()).toBe(true);
        });

        test('theme metadata for the app shell is complete', () => {
            expect(theme.label.length).toBeGreaterThan(0);
            expect(theme.goalMsg.length).toBeGreaterThan(0);
            expect(theme.surviveMsg.length).toBeGreaterThan(0);
        });
    });
});

describe('theme: rocket (specifics)', () => {
    test('a wrong answer drops the part, which falls onto its side beside the pad and stays', () => {
        const scene = createScene({ ctx, width: 640, height: 300 });
        scene.setTheme(THEMES.rocket);

        scene.playEvent({ correct: false, diff: 3, preDamage: 0 });
        stepScene(scene, 6);
        expect(scene.hits).toBe(0);
        expect(scene.S.fallen.length).toBe(1);
        const f = scene.S.fallen[0];
        // lying on its side (rotated ±90°)...
        expect(Math.abs(Math.abs(f.rot) - Math.PI / 2)).toBeLessThan(0.01);
        // ...beside the pad, not under the rocket
        expect(Math.abs(f.x - scene.CX)).toBeGreaterThanOrEqual(45);
        expect(scene.idle()).toBe(true);

        // a second miss adds a second fallen part
        scene.playEvent({ correct: false, diff: -3, preDamage: 0 });
        stepScene(scene, 6);
        expect(scene.S.fallen.length).toBe(2);
        expect(scene.hits).toBe(0);
    });

    test('an imperfect test trips the rocket onto its side instead of launching (correct final answer)', () => {
        const scene = createScene({ ctx, width: 640, height: 300 });
        scene.setTheme(THEMES.rocket);

        // 8 correct so far, final answer correct but the test has a miss:
        // no triumphant goal, the rocket falls over
        scene.playEvent({ correct: true, diff: 0, preDamage: 8, failed: true });
        stepScene(scene, 5); // hit beat, then the fail finale follows

        expect(scene.hits).toBe(9);
        expect(scene.S.goalDone).toBe(false);        // never launched...
        expect(scene.S.launching).toBe(false);
        expect(scene.S.tripRot).not.toBeUndefined(); // ...it tripped instead
        expect(Math.abs(Math.abs(scene.S.tripRot) - Math.PI / 2)).toBeLessThan(0.01); // on its side
        expect(scene.idle()).toBe(true);
    });

    test('an imperfect test trips the rocket after a wrong final answer too', () => {
        const scene = createScene({ ctx, width: 640, height: 300 });
        scene.setTheme(THEMES.rocket);

        scene.playEvent({ correct: false, diff: 2, preDamage: 7, failed: true });
        stepScene(scene, 6);
        expect(scene.S.goalDone).toBe(false);
        expect(scene.S.launching).toBe(false);
        expect(Math.abs(Math.abs(scene.S.tripRot) - Math.PI / 2)).toBeLessThan(0.01);
        expect(scene.idle()).toBe(true);
    });

    test('a perfect test still launches (no trip)', () => {
        const scene = createScene({ ctx, width: 640, height: 300 });
        scene.setTheme(THEMES.rocket);

        scene.playEvent({ correct: true, diff: 0, preDamage: 9, final: true });
        stepScene(scene, 8);
        expect(scene.S.goalDone).toBe(true);
        expect(scene.S.tripRot).toBeUndefined();
    });
});

describe('theme: fishing (specifics)', () => {
    test('the rod is busy during a cast+reel and free afterwards (no double line)', () => {
        const scene = createScene({ ctx, width: 640, height: 300 });
        scene.setTheme(THEMES.fishing);

        scene.playEvent({ correct: true, diff: 0, preDamage: 0, final: false });
        stepScene(scene, 0.3); // mid-cast
        expect(scene.S.casts).toBe(1); // dangling line suppressed
        stepScene(scene, 1.0); // impact, reel in progress
        expect(scene.S.casts).toBe(1); // still pulling — still suppressed
        stepScene(scene, 2.0); // fish landed in the bucket
        expect(scene.S.casts).toBe(0); // dangling line is back
        expect(scene.hits).toBe(1);
    });

    test('each catch removes exactly one fish from the river and adds a tail to the bucket', () => {
        const scene = createScene({ ctx, width: 640, height: 300 });
        scene.setTheme(THEMES.fishing);

        for (let i = 0; i < 3; i++) {
            scene.playEvent({ correct: true, diff: 0, preDamage: i, final: false });
            stepScene(scene, 4);
            const inRiver = scene.S.fishes.filter((f) => !f.caught).length;
            expect(inRiver).toBe(10 - (i + 1));
        }
        expect(scene.hits).toBe(3);
    });

    test('misses leave floating bobbers, never catch, and a fish ignores the bait', () => {
        const scene = createScene({ ctx, width: 640, height: 300 });
        scene.setTheme(THEMES.fishing);

        scene.playEvent({ correct: false, diff: 4, preDamage: 0 });
        stepScene(scene, 0.3);
        expect(scene.S.casts).toBe(1);
        stepScene(scene, 1.2); // just past the impact
        expect(scene.S.bobbers.length).toBe(1);
        expect(scene.S.fishes.filter((f) => f.turnT > 0).length).toBe(1); // ignoring the bait
        scene.playEvent({ correct: false, diff: -4, preDamage: 0 });
        stepScene(scene, 4);
        expect(scene.S.bobbers.length).toBe(2);
        expect(scene.hits).toBe(0);
        expect(scene.S.fishes.filter((f) => f.caught).length).toBe(0);
        expect(scene.S.casts).toBe(0);
    });

    test('the finale replay shows a river consistent with the hit count — empty after the win', () => {
        // What the finale does: a FRESH scene replays the final event
        // (preDamage 9, final). The river must start with exactly one
        // fish, and it must STAY empty after the winning catch and goal.
        const scene = createScene({ ctx, width: 640, height: 300 });
        scene.setTheme(THEMES.fishing);

        scene.playEvent({ correct: true, diff: 0, preDamage: 9, final: true });
        expect(scene.S.fishes.filter((f) => !f.caught).length).toBe(1);

        stepScene(scene, 4); // the winning cast, bite and reel
        expect(scene.hits).toBe(10);
        expect(scene.S.fishes.filter((f) => !f.caught).length).toBe(0);

        stepScene(scene, 8); // the bucket-hoist goal plays out
        expect(scene.S.goalDone).toBe(true);
        expect(scene.S.fishes.filter((f) => !f.caught).length).toBe(0); // no "new" fish
    });

    test('a missed final answer also replays on a consistent river', () => {
        const scene = createScene({ ctx, width: 640, height: 300 });
        scene.setTheme(THEMES.fishing);

        scene.playEvent({ correct: false, diff: 2, preDamage: 7, final: false });
        expect(scene.S.fishes.filter((f) => !f.caught).length).toBe(3);
        stepScene(scene, 6);
        expect(scene.hits).toBe(7);
        expect(scene.S.fishes.filter((f) => !f.caught).length).toBe(3);
    });

    test('a resize mid-test keeps the river and bucket consistent', () => {
        const scene = createScene({ ctx, width: 640, height: 300 });
        scene.setTheme(THEMES.fishing);
        scene.playEvent({ correct: true, diff: 0, preDamage: 0, final: false });
        stepScene(scene, 4);
        expect(scene.hits).toBe(1);

        scene.measure(360, 300); // phone rotation — scenery regenerates
        scene._last = null;
        scene.frame(1000);
        expect(scene.S.fishes.filter((f) => !f.caught).length).toBe(9);
    });
});

test('pickThemeId always returns a registered theme', () => {
    for (let i = 0; i < 50; i++) {
        expect(THEMES[pickThemeId()]).toBeDefined();
    }
});

test('a scene without a theme draws and plays nothing without crashing', () => {
    const scene = createScene({ ctx, width: 640, height: 300 });
    scene.draw(1);
    scene.frame(16);
    scene.playEvent({ correct: true, diff: 0, preDamage: 0, final: false });
    expect(scene.idle()).toBe(true);
});
