import React, { useRef, useEffect } from 'react';

/*
 * Procedural answer feedback: a spaceship flies by and drops a bomb on a
 * fortress. A correct answer scores a direct hit; a wrong answer misses —
 * and the miss mirrors the error: answering too big overshoots the fortress,
 * too small falls short, and the miss grows with the size of the error.
 *
 * Everything is drawn on a <canvas> with a rAF loop that only runs while a
 * scenario is active (~1.5s per answer). No assets, no libraries. The bomb
 * follows a real parabola (ship velocity + gravity) and the release point is
 * solved so a correct answer lands exactly on the fortress wall.
 *
 * Skipped entirely for users with prefers-reduced-motion; the canvas is
 * aria-hidden because the text feedback already announces the result.
 */

const GROUND = 14;          // ground band height (px)
const GRAVITY = 430;        // bomb gravity (px/s^2)
const FORTRESS_HALF = 38;   // fortress half-width
const FORTRESS_WALL = 34;   // fortress wall height above ground
const HOLD_AFTER_IMPACT = 0.55; // seconds to linger on the aftermath

const rand = (lo, hi) => lo + Math.random() * (hi - lo);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function drawFortress(ctx, fx, groundY, t) {
    const wallTop = groundY - FORTRESS_WALL;

    // wall
    ctx.fillStyle = '#b0bec5';
    ctx.strokeStyle = '#546e7a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.rect(fx - FORTRESS_HALF, wallTop, FORTRESS_HALF * 2, FORTRESS_WALL);
    ctx.fill();
    ctx.stroke();

    // towers with crenellations
    ctx.fillStyle = '#90a4ae';
    [fx - FORTRESS_HALF + 5, fx - 7, fx + FORTRESS_HALF - 19].forEach((tx) => {
        ctx.fillRect(tx, wallTop - 18, 14, 18);
        for (let i = 0; i < 3; i++) {
            ctx.fillRect(tx + i * 5 + 0.5, wallTop - 23, 4, 5);
        }
    });

    // gate
    ctx.fillStyle = '#37474f';
    ctx.fillRect(fx - 8, groundY - 16, 16, 16);

    // flag with a bit of wave
    const flagX = fx;
    ctx.strokeStyle = '#cfd8dc';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(flagX, wallTop - 18);
    ctx.lineTo(flagX, wallTop - 33);
    ctx.stroke();
    const wave = Math.sin(t * 5) * 2;
    ctx.fillStyle = '#ef5350';
    ctx.beginPath();
    ctx.moveTo(flagX, wallTop - 33);
    ctx.lineTo(flagX + 12 + wave, wallTop - 29);
    ctx.lineTo(flagX, wallTop - 25);
    ctx.closePath();
    ctx.fill();
}

function drawShip(ctx, x, y, dir) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(dir, 1);

    // thruster flame (flickers every frame)
    const flame = 9 + Math.random() * 6;
    ctx.fillStyle = 'rgba(255,152,0,0.9)';
    ctx.beginPath();
    ctx.moveTo(-14, -3);
    ctx.lineTo(-14 - flame, 0);
    ctx.lineTo(-14, 3);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,213,79,0.9)';
    ctx.beginPath();
    ctx.moveTo(-14, -1.5);
    ctx.lineTo(-14 - flame * 0.55, 0);
    ctx.lineTo(-14, 1.5);
    ctx.closePath();
    ctx.fill();

    // hull
    ctx.fillStyle = '#cfd8dc';
    ctx.strokeStyle = '#546e7a';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(20, 0);
    ctx.quadraticCurveTo(8, -6, -10, -6);
    ctx.lineTo(-14, -3);
    ctx.lineTo(-14, 3);
    ctx.lineTo(-10, 6);
    ctx.quadraticCurveTo(8, 6, 20, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // cockpit dome
    ctx.fillStyle = '#4dd0e1';
    ctx.beginPath();
    ctx.arc(2, -6, 4.5, Math.PI, 0);
    ctx.closePath();
    ctx.fill();

    // tail fin
    ctx.fillStyle = '#78909c';
    ctx.beginPath();
    ctx.moveTo(-10, -6);
    ctx.lineTo(-16, -12);
    ctx.lineTo(-13, -3);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
}

function drawBomb(ctx, x, y, angle) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = '#37474f';
    ctx.beginPath();
    ctx.ellipse(0, 0, 6, 3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#78909c';
    ctx.beginPath();
    ctx.moveTo(-5, 0);
    ctx.lineTo(-9, -4);
    ctx.lineTo(-9, 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
}

// Static backdrop: sky, stars, ground, old craters, fortress.
function drawBase(scene, t) {
    const { ctx, w, h } = scene;
    const groundY = h - GROUND;

    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#1a237e');
    sky.addColorStop(1, '#5e35b1');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    (scene.stars || []).forEach((s) => {
        ctx.globalAlpha = s.a * (0.7 + 0.3 * Math.sin(t * 2 + s.x));
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
    });
    ctx.globalAlpha = 1;

    ctx.fillStyle = '#78909c';
    ctx.fillRect(0, groundY, w, GROUND);
    ctx.fillStyle = '#546e7a';
    ctx.fillRect(0, groundY, w, 2);

    // craters persist until the next answer as a reminder of the miss
    scene.craters.forEach((c) => {
        ctx.fillStyle = '#5d4037';
        ctx.beginPath();
        ctx.ellipse(c.x, groundY + 4, 10, 3, 0, 0, Math.PI * 2);
        ctx.fill();
    });

    drawFortress(ctx, scene.fortressX, groundY, t);
}

// Builds one procedural scenario: geometry, physics, particles.
function createScenario(scene, event) {
    const { ctx, w, h } = scene;
    const groundY = h - GROUND;
    const dir = Math.random() < 0.5 ? 1 : -1;
    scene.fortressX = Math.round(dir > 0 ? w * 0.62 : w * 0.38);
    const fx = scene.fortressX;
    scene.craters = [];

    const speed = rand(190, 260);
    const vx = dir * speed;
    const targetY = event.correct ? groundY - FORTRESS_WALL + 4 : groundY - 3;
    const shipY = rand(20, Math.max(24, targetY - 26));
    const tFall = Math.sqrt(Math.max(2 * (targetY - shipY), 1) / GRAVITY);

    // Solve the release point so the bomb's parabola ends on the target:
    // landing = releaseX + vx * tFall. For a miss, shift the landing point by
    // the error: too big an answer overshoots along the flight direction,
    // too small falls short — and the offset grows with the error size.
    let releaseX;
    if (event.correct) {
        releaseX = fx - vx * tFall;
    } else {
        const diff = event.diff ?? (Math.random() < 0.5 ? -1 : 1);
        let missOffset = (diff > 0 ? 1 : -1) * dir * clamp(50 + Math.abs(diff) * 5, 50, 120);
        if (fx + missOffset < 14) missOffset = 14 - fx;
        if (fx + missOffset > w - 14) missOffset = w - 14 - fx;
        releaseX = fx + missOffset - vx * tFall;
    }
    releaseX = clamp(releaseX, 10, w - 10);

    const ship = { x: dir > 0 ? -30 : w + 30, y: shipY };
    let bomb = null;
    let released = false;
    let impact = null;
    let particles = [];
    let smoke = [];
    let flash = null;
    let shake = 0;
    let elapsed = 0;
    let tImpact = null;
    let last = null;

    const spawnImpact = () => {
        shake = impact.hit ? 5 : 2;
        flash = { x: impact.x, y: impact.y, t: 0, dur: 0.28 };
        if (impact.hit) {
            for (let i = 0; i < 26; i++) {
                const a = rand(0, Math.PI * 2);
                const sp = rand(50, 260);
                particles.push({
                    x: impact.x, y: impact.y,
                    vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40,
                    life: 0, max: rand(0.4, 0.9),
                    size: rand(1.5, 4),
                    color: ['#ffeb3b', '#ffa726', '#f4511e'][i % 3],
                });
            }
            for (let i = 0; i < 8; i++) {
                smoke.push({
                    x: impact.x + rand(-14, 14), y: impact.y + rand(-6, 2),
                    r: rand(3, 6), vx: rand(-8, 8), vy: rand(-40, -14),
                    life: 0, max: rand(0.8, 1.4),
                });
            }
        } else {
            for (let i = 0; i < 14; i++) {
                const a = rand(-Math.PI, 0); // dust kicked upward
                const sp = rand(30, 130);
                particles.push({
                    x: impact.x, y: impact.y,
                    vx: Math.cos(a) * sp * 0.6, vy: Math.sin(a) * sp,
                    life: 0, max: rand(0.3, 0.7),
                    size: rand(1.5, 3.5),
                    color: ['#bcaaa4', '#8d6e63', '#d7ccc8'][i % 3],
                });
            }
            scene.craters.push({ x: impact.x });
        }
    };

    const frame = (now) => {
        const dt = last === null ? 0 : Math.min((now - last) / 1000, 0.034);
        last = now;
        elapsed += dt;

        // ship & bomb
        ship.x += vx * dt;
        if (!released && ((dir > 0 && ship.x >= releaseX) || (dir < 0 && ship.x <= releaseX))) {
            released = true;
            bomb = { x: ship.x, y: shipY, vx, vy: 0 };
        }
        if (bomb && !impact) {
            bomb.vy += GRAVITY * dt;
            bomb.x += bomb.vx * dt;
            bomb.y += bomb.vy * dt;
            if (event.correct) {
                if (Math.abs(bomb.x - fx) <= FORTRESS_HALF + 6 && bomb.y >= targetY) {
                    impact = { x: clamp(bomb.x, fx - FORTRESS_HALF, fx + FORTRESS_HALF), y: targetY, hit: true };
                }
            } else if (bomb.y >= targetY) {
                impact = { x: bomb.x, y: targetY, hit: false };
            }
            if (impact) {
                tImpact = elapsed;
                spawnImpact();
                bomb = null;
            }
        }

        // particles
        particles.forEach((p) => {
            p.life += dt;
            p.vy += 300 * dt;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
        });
        particles = particles.filter((p) => p.life < p.max);
        smoke.forEach((s) => {
            s.life += dt;
            s.r += 6 * dt;
            s.x += s.vx * dt;
            s.y += s.vy * dt;
        });
        smoke = smoke.filter((s) => s.life < s.max);
        if (flash) {
            flash.t += dt;
            if (flash.t > flash.dur) flash = null;
        }
        shake = Math.max(0, shake - dt * 14);

        // draw
        const t = now / 1000;
        ctx.save();
        if (shake > 0) ctx.translate(Math.sin(now * 0.12) * shake, 0);
        drawBase(scene, t);
        if (bomb) drawBomb(ctx, bomb.x, bomb.y, Math.atan2(bomb.vy, bomb.vx));
        if (ship.x > -40 && ship.x < w + 40) drawShip(ctx, ship.x, ship.y, dir);
        particles.forEach((p) => {
            ctx.globalAlpha = Math.max(0, 1 - p.life / p.max);
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            ctx.fill();
        });
        smoke.forEach((s) => {
            ctx.globalAlpha = Math.max(0, 0.5 * (1 - s.life / s.max));
            ctx.fillStyle = '#9e9e9e';
            ctx.beginPath();
            ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
            ctx.fill();
        });
        ctx.globalAlpha = 1;
        if (flash) {
            const k = 1 - flash.t / flash.dur;
            const g = ctx.createRadialGradient(flash.x, flash.y, 0, flash.x, flash.y, 55);
            g.addColorStop(0, `rgba(255,238,88,${0.75 * k})`);
            g.addColorStop(1, 'rgba(255,238,88,0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(flash.x, flash.y, 55, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();

        const shipGone = dir > 0 ? ship.x > w + 40 : ship.x < -40;
        const settled = impact && elapsed - tImpact > HOLD_AFTER_IMPACT;
        return !shipGone || !settled || particles.length > 0 || smoke.length > 0;
    };

    return {
        frame,
        finish: () => drawBase(scene, performance.now() / 1000),
    };
}

function AnswerAnimation({ event }) {
    const canvasRef = useRef(null);
    const sceneRef = useRef(null);

    // Size the canvas for the device pixel ratio and paint the idle scene.
    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return; // environments without 2D canvas (e.g. test runner)

        const scene = {
            canvas, ctx,
            w: 0, h: 0, dpr: 1,
            fortressX: null, stars: null, craters: [],
            raf: null,
        };
        sceneRef.current = scene;

        // Re-measure when the size changed (rotation, resize, first paint).
        // Cheap no-op when the size is unchanged.
        scene.measure = () => {
            const rect = canvas.getBoundingClientRect();
            const w = Math.max(80, Math.floor(rect.width));
            const h = Math.max(60, Math.floor(rect.height));
            if (w === scene.w && h === scene.h) return;
            scene.w = w;
            scene.h = h;
            scene.dpr = Math.min(window.devicePixelRatio || 1, 2);
            canvas.width = Math.floor(w * scene.dpr);
            canvas.height = Math.floor(h * scene.dpr);
            ctx.setTransform(scene.dpr, 0, 0, scene.dpr, 0, 0);
            scene.fortressX = Math.round(w * 0.62);
            scene.craters = []; // old positions no longer make sense
            scene.stars = Array.from({ length: Math.max(8, Math.floor(w / 45)) }, () => ({
                x: rand(2, w - 2),
                y: rand(2, Math.max(4, h - GROUND - 34)),
                r: rand(0.6, 1.6),
                a: rand(0.3, 0.9),
            }));
        };

        const paintIdle = () => {
            scene.measure();
            drawBase(scene, performance.now() / 1000);
        };

        paintIdle();
        window.addEventListener('resize', paintIdle);
        return () => {
            window.removeEventListener('resize', paintIdle);
            if (scene.raf) cancelAnimationFrame(scene.raf);
            sceneRef.current = null;
        };
    }, []);

    // Play one scenario per answer event.
    useEffect(() => {
        const scene = sceneRef.current;
        if (!scene || !event) return;
        if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            return;
        }
        if (scene.raf) cancelAnimationFrame(scene.raf);

        scene.measure(); // geometry depends on the current canvas size
        const run = createScenario(scene, event);
        const step = (now) => {
            if (run.frame(now)) {
                scene.raf = requestAnimationFrame(step);
            } else {
                scene.raf = null;
                run.finish();
            }
        };
        scene.raf = requestAnimationFrame(step);
        return () => {
            if (scene.raf) cancelAnimationFrame(scene.raf);
            scene.raf = null;
        };
    }, [event]);

    return <canvas ref={canvasRef} className="answer-animation" aria-hidden="true" />;
}

export default AnswerAnimation;
