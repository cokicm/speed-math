import React, { useRef, useEffect } from 'react';
import { playWhoosh, playWhistle, playBoom, playDud, playCollapse } from './sound';

/*
 * Procedural answer feedback for the space version: a vehicle flies by and
 * drops a bomb on a fortress. A correct answer scores a direct hit; a wrong
 * answer misses — and the miss mirrors the error: answering too big
 * overshoots the fortress, too small falls short, and the miss grows with
 * the size of the error.
 *
 * The fortress carries the test's progress: every hit damages it (cracks at
 * 2, towers collapse at 4/6/8) and the 10th hit of a perfect test triggers
 * the full collapse finale — chunks fly, dust rises, only rubble remains.
 *
 * Everything is drawn on a <canvas> with a rAF loop that only runs while a
 * scenario is active. The bomb follows a real parabola (vehicle velocity +
 * gravity) and the release point is solved so a correct answer lands exactly
 * on the fortress wall. Skipped for prefers-reduced-motion users; the canvas
 * is aria-hidden because the text feedback already announces the result.
 */

const GROUND = 14;              // ground band height (px)
const GRAVITY = 430;            // bomb gravity (px/s^2)
const FORTRESS_HALF = 38;       // fortress half-width
const FORTRESS_WALL = 34;       // fortress wall height above ground
const HOLD_AFTER_IMPACT = 0.55; // seconds to linger on the aftermath
const HOLD_AFTER_COLLAPSE = 2.2;

const VEHICLES = ['ship', 'jet', 'dragon'];

// Deterministic crack polylines on the wall (relative to fortress center)
const CRACKS = [
    [[-18, 0], [-14, 7], [-19, 14], [-14, 21], [-16, 30]],
    [[14, 0], [17, 8], [12, 16], [17, 24], [14, 31]],
    [[-4, 2], [-1, 10], [-6, 18], [-1, 26]],
    [[24, 1], [21, 9], [26, 17], [22, 25]],
];

const rand = (lo, hi) => lo + Math.random() * (hi - lo);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function drawTower(ctx, x, wallTop, withFlag, t) {
    ctx.fillStyle = '#90a4ae';
    ctx.fillRect(x, wallTop - 18, 14, 18);
    for (let i = 0; i < 3; i++) {
        ctx.fillRect(x + i * 5 + 0.5, wallTop - 23, 4, 5);
    }
    if (withFlag) {
        const flagX = x + 7;
        ctx.strokeStyle = '#cfd8dc';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(flagX, wallTop - 23);
        ctx.lineTo(flagX, wallTop - 36);
        ctx.stroke();
        const wave = Math.sin(t * 5) * 2;
        ctx.fillStyle = '#ef5350';
        ctx.beginPath();
        ctx.moveTo(flagX, wallTop - 36);
        ctx.lineTo(flagX + 12 + wave, wallTop - 32);
        ctx.lineTo(flagX, wallTop - 28);
        ctx.closePath();
        ctx.fill();
    }
}

function drawBrokenTower(ctx, x, wallTop, groundY) {
    ctx.fillStyle = '#90a4ae';
    ctx.fillRect(x, wallTop - 8, 14, 8);
    // jagged remains
    ctx.fillRect(x + 2, wallTop - 12, 4, 4);
    ctx.fillRect(x + 9, wallTop - 11, 3, 3);
    // rubble at the base
    ctx.fillStyle = '#78909c';
    ctx.fillRect(x - 4, groundY - 4, 7, 4);
    ctx.fillRect(x + 12, groundY - 3, 5, 3);
}

function drawRubble(ctx, fx, groundY) {
    ctx.fillStyle = '#90a4ae';
    ctx.fillRect(fx - 34, groundY - 8, 26, 8);
    ctx.fillRect(fx - 12, groundY - 13, 26, 13);
    ctx.fillRect(fx + 12, groundY - 7, 22, 7);
    ctx.fillStyle = '#78909c';
    ctx.fillRect(fx - 24, groundY - 12, 10, 5);
    ctx.fillRect(fx + 2, groundY - 18, 12, 6);
    ctx.fillRect(fx + 20, groundY - 10, 8, 4);
    // scattered blocks
    ctx.fillRect(fx - 44, groundY - 4, 8, 4);
    ctx.fillRect(fx + 38, groundY - 3, 7, 3);
    ctx.fillRect(fx - 40, groundY - 2, 5, 2);
}

function drawFortress(ctx, fx, groundY, t, damage) {
    const wallTop = groundY - FORTRESS_WALL;
    if (damage >= 10) {
        drawRubble(ctx, fx, groundY);
        return;
    }

    ctx.fillStyle = '#b0bec5';
    ctx.strokeStyle = '#546e7a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.rect(fx - FORTRESS_HALF, wallTop, FORTRESS_HALF * 2, FORTRESS_WALL);
    ctx.fill();
    ctx.stroke();

    // cracks grow with damage
    const cracks = Math.min(CRACKS.length, Math.floor(damage / 2));
    ctx.strokeStyle = '#455a64';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < cracks; i++) {
        const pts = CRACKS[i];
        ctx.beginPath();
        ctx.moveTo(fx + pts[0][0], wallTop + pts[0][1]);
        for (let j = 1; j < pts.length; j++) ctx.lineTo(fx + pts[j][0], wallTop + pts[j][1]);
        ctx.stroke();
    }

    // gate
    ctx.fillStyle = '#37474f';
    ctx.fillRect(fx - 8, groundY - 16, 16, 16);

    // towers fall as damage accumulates: left at 4, right at 6, center at 8
    const towers = [
        { x: fx - FORTRESS_HALF + 5, broken: damage >= 4 },
        { x: fx - 7, broken: damage >= 8, flag: true },
        { x: fx + FORTRESS_HALF - 19, broken: damage >= 6 },
    ];
    towers.forEach((tw) => {
        if (tw.broken) drawBrokenTower(ctx, tw.x, wallTop, groundY);
        else drawTower(ctx, tw.x, wallTop, tw.flag, t);
    });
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

function drawJet(ctx, x, y, dir) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(dir, 1);

    // afterburner
    const flame = 6 + Math.random() * 5;
    ctx.fillStyle = 'rgba(255,112,67,0.9)';
    ctx.beginPath();
    ctx.moveTo(-13, -2);
    ctx.lineTo(-13 - flame, 0);
    ctx.lineTo(-13, 2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,213,79,0.9)';
    ctx.beginPath();
    ctx.moveTo(-13, -1);
    ctx.lineTo(-13 - flame * 0.5, 0);
    ctx.lineTo(-13, 1);
    ctx.closePath();
    ctx.fill();

    // swept wings
    ctx.fillStyle = '#b0bec5';
    ctx.beginPath();
    ctx.moveTo(6, 0);
    ctx.lineTo(-8, 11);
    ctx.lineTo(-12, 11);
    ctx.lineTo(-2, 0);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(6, 0);
    ctx.lineTo(-8, -11);
    ctx.lineTo(-12, -11);
    ctx.lineTo(-2, 0);
    ctx.closePath();
    ctx.fill();

    // fuselage
    ctx.fillStyle = '#eceff1';
    ctx.strokeStyle = '#607d8b';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(24, 0);
    ctx.lineTo(4, -4);
    ctx.lineTo(-13, -4);
    ctx.lineTo(-13, 4);
    ctx.lineTo(4, 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // canopy
    ctx.fillStyle = '#29b6f6';
    ctx.beginPath();
    ctx.moveTo(4, -4);
    ctx.lineTo(12, -1.5);
    ctx.lineTo(4, -1);
    ctx.closePath();
    ctx.fill();

    // tail fin
    ctx.fillStyle = '#78909c';
    ctx.beginPath();
    ctx.moveTo(-9, -4);
    ctx.lineTo(-15, -11);
    ctx.lineTo(-13, -2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
}

function drawDragon(ctx, x, y, dir, t) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(dir, 1);
    const flap = Math.sin(t * 14);

    // flapping wings
    const wingY = -13 - flap * 6;
    ctx.fillStyle = '#2e7d32';
    ctx.beginPath();
    ctx.moveTo(-2, -2);
    ctx.lineTo(-20, wingY);
    ctx.lineTo(6, -4);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#43a047';
    ctx.beginPath();
    ctx.moveTo(-2, -2);
    ctx.lineTo(-16, wingY + 5);
    ctx.lineTo(8, -2);
    ctx.closePath();
    ctx.fill();

    // body
    ctx.fillStyle = '#66bb6a';
    ctx.strokeStyle = '#2e7d32';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(0, 0, 16, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // tail
    ctx.beginPath();
    ctx.moveTo(-13, -2);
    ctx.quadraticCurveTo(-24, -6, -27, -1);
    ctx.quadraticCurveTo(-22, 2, -13, 3);
    ctx.closePath();
    ctx.fill();

    // head + snout
    ctx.beginPath();
    ctx.arc(15, -3, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(19, -4);
    ctx.lineTo(24, -2);
    ctx.lineTo(19, 0);
    ctx.closePath();
    ctx.fill();

    // eye + horn
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(15, -4.5, 1.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#43a047';
    ctx.beginPath();
    ctx.moveTo(13, -7);
    ctx.lineTo(15, -11);
    ctx.lineTo(16, -6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
}

function drawVehicle(ctx, variant, x, y, dir, t) {
    if (variant === 'jet') drawJet(ctx, x, y, dir);
    else if (variant === 'dragon') drawDragon(ctx, x, y, dir, t);
    else drawShip(ctx, x, y, dir);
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

// Static backdrop: sky, stars, ground, old craters, fortress at current damage.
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

    drawFortress(ctx, scene.fortressX, groundY, t, scene.damage || 0);
}

// Builds one procedural scenario: geometry, physics, particles, sounds.
function createScenario(scene, event) {
    const { ctx, w, h } = scene;
    const groundY = h - GROUND;
    const dir = Math.random() < 0.5 ? 1 : -1;
    const variant = VEHICLES[Math.floor(Math.random() * VEHICLES.length)];
    // The fortress always sits in the horizontal middle, anchored to the
    // ground — it must NOT move between answers. Only the flight direction,
    // altitude, speed and vehicle vary from run to run.
    scene.fortressX = Math.round(w / 2);
    const fx = scene.fortressX;
    scene.craters = [];
    scene.damage = event.preDamage || 0;
    const isFinal = !!event.final;
    const hold = isFinal ? HOLD_AFTER_COLLAPSE : HOLD_AFTER_IMPACT;

    playWhoosh();

    const speed = rand(190, 260);
    const vx = dir * speed;
    const targetY = event.correct ? groundY - FORTRESS_WALL + 4 : groundY - 3;

    // Flight altitude scales with the sky (the canvas is tall), but is capped
    // so the SOLVED release point stays inside the scene: releaseX = fx -
    // vx*tFall, so |vx*tFall| must not exceed w/2 - 12. If it did, the clamp
    // would move the release point and break the aim — a correct answer
    // would visibly miss on narrow screens.
    const tSafe = (w / 2 - 12) / Math.abs(vx);
    const maxDy = Math.max(8, Math.min(targetY - 20, 0.5 * GRAVITY * tSafe * tSafe));
    const dy = rand(Math.min(26, maxDy), maxDy); // a short arc at minimum when possible
    const shipY = targetY - dy;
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

    const vehicle = { x: dir > 0 ? -30 : w + 30, y: shipY };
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
    let collapseAt = null;
    let collapsed = false;

    const spawnImpact = () => {
        shake = impact.hit ? 5 : 2;
        flash = { x: impact.x, y: impact.y, t: 0, dur: 0.28 };
        if (impact.hit) {
            // The hit damages the fortress: preDamage -> preDamage+1. On the
            // final hit the towers are already broken; the collapse follows.
            scene.damage = isFinal ? 9 : Math.min(9, (event.preDamage || 0) + 1);
            if (isFinal) collapseAt = elapsed + 0.35;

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
                    life: 0, max: rand(0.8, 1.4), color: '#9e9e9e',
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

    const spawnCollapse = () => {
        const wallTop = groundY - FORTRESS_WALL;
        scene.damage = 10; // from now on only rubble is drawn
        playCollapse();
        // chunks of the fortress tumbling down
        for (let i = 0; i < 18; i++) {
            particles.push({
                x: fx + rand(-30, 30), y: rand(wallTop, groundY),
                vx: rand(-90, 90), vy: rand(-220, -60),
                w: rand(4, 10), h: rand(4, 8),
                angle: rand(0, Math.PI * 2), spin: rand(-6, 6),
                life: 0, max: rand(1.4, 2),
                color: ['#90a4ae', '#b0bec5', '#78909c'][i % 3],
                chunk: true,
            });
        }
        // rising dust
        for (let i = 0; i < 12; i++) {
            smoke.push({
                x: fx + rand(-40, 40), y: groundY - rand(0, 10),
                r: rand(5, 10), vx: rand(-12, 12), vy: rand(-30, -10),
                life: 0, max: rand(1, 1.6), color: '#8d6e63',
            });
        }
    };

    const frame = (now) => {
        const dt = last === null ? 0 : Math.min((now - last) / 1000, 0.034);
        last = now;
        elapsed += dt;
        const t = now / 1000;

        // vehicle & bomb
        vehicle.x += vx * dt;
        if (!released && ((dir > 0 && vehicle.x >= releaseX) || (dir < 0 && vehicle.x <= releaseX))) {
            released = true;
            bomb = { x: vehicle.x, y: shipY, vx, vy: 0 };
            playWhistle(tFall);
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
                if (impact.hit) playBoom(); else playDud();
                spawnImpact();
                bomb = null;
            }
        }
        if (collapseAt !== null && !collapsed && elapsed >= collapseAt) {
            collapsed = true;
            spawnCollapse();
        }

        // particles
        particles.forEach((p) => {
            p.life += dt;
            p.vy += 500 * dt;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            if (p.chunk) {
                p.angle += p.spin * dt;
                if (p.y > groundY - 3) { // chunks land and settle
                    p.y = groundY - 3;
                    p.vy = 0;
                    p.vx *= 0.4;
                    p.spin *= 0.4;
                }
            }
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
        ctx.save();
        if (shake > 0) ctx.translate(Math.sin(now * 0.12) * shake, 0);
        drawBase(scene, t);
        if (bomb) drawBomb(ctx, bomb.x, bomb.y, Math.atan2(bomb.vy, bomb.vx));
        if (vehicle.x > -40 && vehicle.x < w + 40) drawVehicle(ctx, variant, vehicle.x, vehicle.y, dir, t);
        particles.forEach((p) => {
            const alpha = Math.max(0, 1 - p.life / p.max);
            if (p.chunk) {
                ctx.save();
                ctx.translate(p.x, p.y);
                ctx.rotate(p.angle);
                ctx.globalAlpha = alpha;
                ctx.fillStyle = p.color;
                ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
                ctx.restore();
            } else {
                ctx.globalAlpha = alpha;
                ctx.fillStyle = p.color;
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
                ctx.fill();
            }
        });
        smoke.forEach((s) => {
            ctx.globalAlpha = Math.max(0, 0.5 * (1 - s.life / s.max));
            ctx.fillStyle = s.color;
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

        const vehicleGone = dir > 0 ? vehicle.x > w + 40 : vehicle.x < -40;
        const settled = impact && elapsed - tImpact > hold;
        return !vehicleGone || !settled || particles.length > 0 || smoke.length > 0;
    };

    return {
        frame,
        finish: () => drawBase(scene, performance.now() / 1000),
    };
}

function AnswerAnimation({ event, damage }) {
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
            damage: 0,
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
            scene.fortressX = Math.round(w / 2);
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

    // Keep the idle scene's fortress damage in sync with the test progress.
    // Never fights an active scenario (the event effect below runs later and
    // wins anyway, since it is declared after this one).
    useEffect(() => {
        const scene = sceneRef.current;
        if (scene && !scene.raf) scene.damage = damage || 0;
    }, [damage]);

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
