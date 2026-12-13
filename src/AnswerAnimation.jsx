import React, { useRef, useEffect } from 'react';
import { createScene, THEMES } from './animationThemes';

/*
 * Canvas host for the multi-theme answer animation. All drawing and beat
 * logic lives in animationThemes.js; this component only:
 *   - sizes the canvas for the device pixel ratio and re-measures on resize
 *   - keeps the theme in sync with the active test
 *   - plays one beat per answer event (skipped entirely under
 *     prefers-reduced-motion) and runs the rAF loop while anything is
 *     animating, so idle frames cost nothing
 * The canvas is aria-hidden; the text feedback already announces results.
 */

function AnswerAnimation({ event, damage, themeId }) {
    const canvasRef = useRef(null);
    const sceneRef = useRef(null);
    const rafRef = useRef(null);

    // Size the canvas and paint the idle scene.
    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return; // environments without 2D canvas (test runner)

        const scene = createScene({ ctx, width: 80, height: 60 });
        sceneRef.current = scene;

        const paintIdle = () => {
            const rect = canvas.getBoundingClientRect();
            const w = Math.max(80, Math.floor(rect.width));
            const h = Math.max(60, Math.floor(rect.height));
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            canvas.width = Math.floor(w * dpr);
            canvas.height = Math.floor(h * dpr);
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            scene.measure(w, h);
            scene._last = null;
            scene.draw(performance.now() / 1000);
        };

        paintIdle();
        window.addEventListener('resize', paintIdle);
        return () => {
            window.removeEventListener('resize', paintIdle);
            if (rafRef.current) cancelAnimationFrame(rafRef.current);
            rafRef.current = null;
            sceneRef.current = null;
        };
    }, []);

    // Keep the theme in sync (a fresh theme is picked per test).
    useEffect(() => {
        const scene = sceneRef.current;
        if (!scene) return;
        scene.setTheme(THEMES[themeId] || THEMES.space);
        scene._last = null;
        scene.draw(performance.now() / 1000);
    }, [themeId]);

    // Play one beat per answer event. Beats may overlap with the previous
    // one (a fast answer mid-flight) — impacts commit absolute state, so
    // the order doesn't matter.
    useEffect(() => {
        const scene = sceneRef.current;
        if (!scene || !event) return;
        if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            return;
        }
        scene._last = null;
        scene.playEvent(event);
        kick();
    }, [event]);

    // Keep the idle scene in sync with the test's hit count (e.g. after a
    // resize or remount). Never fights a beat in flight.
    useEffect(() => {
        const scene = sceneRef.current;
        if (scene && scene.idle() && !event) {
            scene.hits = damage || 0;
            scene._last = null;
            scene.draw(performance.now() / 1000);
        }
    }, [damage]);

    function kick() {
        if (rafRef.current != null) return;
        const step = (now) => {
            const scene = sceneRef.current;
            if (!scene) {
                rafRef.current = null;
                return;
            }
            scene.frame(now);
            if (!scene.idle()) {
                rafRef.current = requestAnimationFrame(step);
            } else {
                rafRef.current = null; // settle on the last drawn frame
            }
        };
        rafRef.current = requestAnimationFrame(step);
    }

    return <canvas ref={canvasRef} className="answer-animation" aria-hidden="true" />;
}

export default AnswerAnimation;
