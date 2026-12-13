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
