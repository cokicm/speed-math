/*
 * Multi-theme answer animation for the space version.
 *
 * Architecture (mirrors proposals/animation-themes.html):
 *   - createScene() is the shared engine: canvas bookkeeping, an actor and
 *     particle system, a generic fly-by (vehicle crosses the sky and releases
 *     a payload on a SOLVED parabola — same physics as the original
 *     spaceship), pop timers, shake, and per-theme transient state.
 *   - Each theme in THEMES provides the four story beats:
 *       backdrop / drawState (cumulative scene per hit)
 *       playHit (correct answer) / playMiss (incorrect answer)
 *       playGoal (the 10/10 finale)
 *     plus label and the finale messages shown by MathTasks.
 *
 * The miss direction mirrors the answer error in every theme (too big
 * overshoots along the flight direction, too small falls short), because
 * it is a property of the shared fly-by, not of any theme.
 */

import {
    playWhoosh, playWhistle, playBoom, playDud, playCollapse,
    playSplash, playSuccess, playClick,
} from './sound';

const GROUND = 14;
const GRAVITY = 430;
const TAU = Math.PI * 2;

const rand = (lo, hi) => lo + Math.random() * (hi - lo);
const clamp = (lo, hi, v) => Math.max(lo, Math.min(hi, v));
const easeOutBack = (u) => {
    const c1 = 1.70158, c3 = c1 + 1;
    return 1 + c3 * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2);
};

// Signed miss offset in flight-direction units: answering too big
// overshoots the target, too small falls short, and the miss grows
// with the size of the error.
const missFromDiff = (diff) => {
    const d = (diff === undefined || diff === 0)
        ? (Math.random() < 0.5 ? -1 : 1)
        : diff;
    return Math.sign(d) * Math.min(120, 50 + Math.abs(d) * 5);
};

// ====================================================================
// Shared engine
// ====================================================================

export function createScene({ ctx, width, height }) {
    const scene = {
        ctx,
        W: width,
        H: height,
        hits: 0,        // cumulative correct answers (bookkept by the beats)
        popT: 1,        // 0→1 pop timer for the newest scene element
        shake: 0,
        S: {},          // per-theme transient state
        actors: [],
        particles: [],
        theme: null,
        _last: null,

        get groundY() { return this.H - GROUND; },
        get CX() { return this.W / 2; },

        setTheme(theme) {
            this.theme = theme;
            this.actors = [];
            this.particles = [];
            this.hits = 0;
            this.popT = 1;
            this.shake = 0;
            this.S = {};
            theme.reset(this);
        },

        // Re-measure when the size changed (rotation, resize); scenery is
        // regenerated because it is positioned in absolute pixels.
        measure(width, height) {
            if (width === this.W && height === this.H) return;
            this.W = width;
            this.H = height;
            if (this.theme) {
                this.S = {};
                this.theme.reset(this);
            }
        },

        spawn(p) {
            this.particles.push(Object.assign(
                { vx: 0, vy: 0, g: 300, r: 3, max: 0.7, color: '#fff', life: 0 },
                p
            ));
        },

        burst(x, y, colors, n, speed, up) {
            for (let i = 0; i < n; i++) {
                const a = up ? rand(-Math.PI, 0) : rand(0, TAU);
                const sp = rand(speed * 0.3, speed);
                this.spawn({
                    x, y,
                    vx: Math.cos(a) * sp,
                    vy: Math.sin(a) * sp - (up ? 0 : 40),
                    color: colors[i % colors.length],
                    r: rand(1.5, 3.5),
                    max: rand(0.35, 0.85),
                });
            }
        },

        delay(seconds, fn) {
            this.actors.push({
                t: 0, isDead: false,
                update(dt) { this.t += dt; if (this.t >= seconds) { fn(); this.isDead = true; } },
                draw() {},
            });
        },

        /* A vehicle crosses the sky carrying a payload and releases it so
           the payload's parabola ends exactly on the target. The release
           point is solved from real physics; the flight altitude is capped
           so the solved release point stays inside the scene (otherwise a
           hit would visibly miss on narrow canvases). `miss` shifts the
           landing point along the flight direction. */
        flyby(o) {
            const dir = Math.random() < 0.5 ? 1 : -1;
            const vx = dir * (o.speed || 220);
            const hintY = o.y || 55;
            const targetX = o.targetX + dir * (o.miss || 0);
            const tSafe = (this.W / 2 - 12) / Math.abs(vx);
            const maxDy = 0.5 * GRAVITY * tSafe * tSafe;
            const y = Math.max(16, Math.max(hintY, o.targetY - maxDy));
            const tFall = Math.sqrt(Math.max(2 * (o.targetY - y), 4) / GRAVITY);
            const releaseX = clamp(10, this.W - 10, targetX - vx * tFall);
            playWhoosh();

            const flyer = { x: dir > 0 ? -40 : this.W + 40, isDead: false };
            flyer.update = (dt) => {
                flyer.x += vx * dt;
                if (flyer.x < -70 || flyer.x > this.W + 70) flyer.isDead = true;
            };
            flyer.draw = (t) => o.drawFlyer(flyer.x, y, dir, t);
            this.actors.push(flyer);

            const payload = { x: flyer.x, y, vy: 0, dropped: false, isDead: false };
            payload.update = (dt) => {
                if (!payload.dropped) {
                    payload.x = flyer.x;
                    if (flyer.isDead
                        || (dir > 0 && flyer.x >= releaseX)
                        || (dir < 0 && flyer.x <= releaseX)) {
                        payload.dropped = true;
                        playWhistle(tFall);
                    }
                    return;
                }
                payload.vy += GRAVITY * dt;
                payload.x += vx * dt;
                payload.y += payload.vy * dt;
                if (o.trail && Math.random() < 0.4) {
                    this.spawn({ x: payload.x, y: payload.y, vy: 8, g: 40, r: 2, color: o.trail, max: 0.35 });
                }
                if (payload.y >= o.targetY) {
                    payload.isDead = true;
                    o.onImpact(payload.x, o.targetY);
                }
            };
            payload.draw = () => o.drawPayload(payload.x, payload.dropped ? payload.y : y + 16);
            this.actors.push(payload);
        },

        // Called by a theme when a hit lands: advance the cumulative state
        // (the value is absolute — event.preDamage + 1 — so overlapping
        // beats commit in any order), pop the newest element, and fire the
        // goal on the final hit.
        commitHit(event) {
            this.hits = (event.preDamage || 0) + 1;
            this.popT = 0;
            if (event.final) {
                this.delay(0.45, () => this.theme.playGoal(this));
            } else if (event.failed && this.theme.playFail) {
                // the test is over and imperfect: let the part settle, then
                // the theme plays its failure finale (the rocket trips over)
                this.delay(0.8, () => this.theme.playFail(this));
            }
        },

        playEvent(event) {
            if (!this.theme) return;
            this.hits = event.preDamage || 0;
            if (event.correct) {
                this.theme.playHit(this, event);
            } else {
                this.theme.playMiss(this, event);
                if (event.failed && this.theme.playFail) {
                    // the test is over and imperfect: the failure finale
                    // follows the last miss
                    this.delay(2.0, () => this.theme.playFail(this));
                }
            }
        },

        frame(now) {
            // dt is clamped to [0, 0.034]: a negative or huge gap (paused
            // tab, resumed rAF) must never rewind or fast-forward physics.
            const dt = this._last === null ? 0 : Math.max(0, Math.min((now - this._last) / 1000, 0.034));
            this._last = now;
            const t = now / 1000;

            this.popT = Math.min(1, this.popT + dt * 2.5);
            if (this.theme && this.theme.tick) this.theme.tick(this, dt);
            this.actors.forEach((a) => a.update(dt, t));
            this.actors = this.actors.filter((a) => !a.isDead);
            this.particles.forEach((p) => {
                p.life += dt;
                p.vy += p.g * dt;
                p.x += p.vx * dt;
                p.y += p.vy * dt;
            });
            this.particles = this.particles.filter((p) => p.life < p.max);
            this.shake = Math.max(0, this.shake - dt * 10);

            this.draw(t);
        },

        draw(t) {
            if (!this.theme) return;
            const { ctx } = this;
            ctx.save();
            if (this.shake > 0) ctx.translate(Math.sin(t * 120) * this.shake, 0);
            this.theme.backdrop(this, t);
            this.theme.drawState(this, t);
            this.actors.forEach((a) => a.draw(t));
            this.particles.forEach((p) => {
                ctx.globalAlpha = Math.max(0, 1 - p.life / p.max);
                ctx.fillStyle = p.color;
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.r, 0, TAU);
                ctx.fill();
            });
            ctx.globalAlpha = 1;
            ctx.restore();
        },

        idle() {
            return this.actors.length === 0 && this.particles.length === 0;
        },
    };
    return scene;
}

// ====================================================================
// Shared vehicles & payloads
// ====================================================================

function drawShip(ctx, x, y, dir) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(dir, 1);
    const flame = 9 + Math.random() * 6;
    ctx.fillStyle = 'rgba(255,152,0,0.9)';
    ctx.beginPath(); ctx.moveTo(-14, -3); ctx.lineTo(-14 - flame, 0); ctx.lineTo(-14, 3); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,213,79,0.9)';
    ctx.beginPath(); ctx.moveTo(-14, -1.5); ctx.lineTo(-14 - flame * 0.55, 0); ctx.lineTo(-14, 1.5); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#cfd8dc';
    ctx.strokeStyle = '#546e7a';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(20, 0); ctx.quadraticCurveTo(8, -6, -10, -6); ctx.lineTo(-14, -3);
    ctx.lineTo(-14, 3); ctx.lineTo(-10, 6); ctx.quadraticCurveTo(8, 6, 20, 0);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#4dd0e1';
    ctx.beginPath(); ctx.arc(2, -6, 4.5, Math.PI, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#78909c';
    ctx.beginPath(); ctx.moveTo(-10, -6); ctx.lineTo(-16, -12); ctx.lineTo(-13, -3); ctx.closePath(); ctx.fill();
    ctx.restore();
}

function drawJet(ctx, x, y, dir) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(dir, 1);
    const flame = 6 + Math.random() * 5;
    ctx.fillStyle = 'rgba(255,112,67,0.9)';
    ctx.beginPath(); ctx.moveTo(-13, -2); ctx.lineTo(-13 - flame, 0); ctx.lineTo(-13, 2); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,213,79,0.9)';
    ctx.beginPath(); ctx.moveTo(-13, -1); ctx.lineTo(-13 - flame * 0.5, 0); ctx.lineTo(-13, 1); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#b0bec5';
    ctx.beginPath(); ctx.moveTo(6, 0); ctx.lineTo(-8, 11); ctx.lineTo(-12, 11); ctx.lineTo(-2, 0); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(6, 0); ctx.lineTo(-8, -11); ctx.lineTo(-12, -11); ctx.lineTo(-2, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#eceff1';
    ctx.strokeStyle = '#607d8b';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(24, 0); ctx.lineTo(4, -4); ctx.lineTo(-13, -4); ctx.lineTo(-13, 4); ctx.lineTo(4, 4);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#29b6f6';
    ctx.beginPath(); ctx.moveTo(4, -4); ctx.lineTo(12, -1.5); ctx.lineTo(4, -1); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#78909c';
    ctx.beginPath(); ctx.moveTo(-9, -4); ctx.lineTo(-15, -11); ctx.lineTo(-13, -2); ctx.closePath(); ctx.fill();
    ctx.restore();
}

function drawDragon(ctx, x, y, dir, t) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(dir, 1);
    const flap = Math.sin(t * 14);
    const wingY = -13 - flap * 6;
    ctx.fillStyle = '#2e7d32';
    ctx.beginPath(); ctx.moveTo(-2, -2); ctx.lineTo(-20, wingY); ctx.lineTo(6, -4); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#43a047';
    ctx.beginPath(); ctx.moveTo(-2, -2); ctx.lineTo(-16, wingY + 5); ctx.lineTo(8, -2); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#66bb6a';
    ctx.strokeStyle = '#2e7d32';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.ellipse(0, 0, 16, 5, 0, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-13, -2); ctx.quadraticCurveTo(-24, -6, -27, -1); ctx.quadraticCurveTo(-22, 2, -13, 3); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.arc(15, -3, 5, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(19, -4); ctx.lineTo(24, -2); ctx.lineTo(19, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(15, -4.5, 1.4, 0, TAU); ctx.fill();
    ctx.fillStyle = '#43a047';
    ctx.beginPath(); ctx.moveTo(13, -7); ctx.lineTo(15, -11); ctx.lineTo(16, -6); ctx.closePath(); ctx.fill();
    ctx.restore();
}

function drawBomb(ctx, x, y) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = '#37474f';
    ctx.beginPath(); ctx.ellipse(0, 0, 6, 3, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#78909c';
    ctx.beginPath(); ctx.moveTo(-5, 0); ctx.lineTo(-9, -4); ctx.lineTo(-9, 4); ctx.closePath(); ctx.fill();
    ctx.restore();
}

function drawDrone(ctx, x, y, dir, t) {
    ctx.save();
    ctx.translate(x, y);
    const r = Math.sin(t * 60) * 6;
    ctx.strokeStyle = 'rgba(207,216,220,0.8)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-16 + r, -6); ctx.lineTo(-16 - r, -6);
    ctx.moveTo(16 + r, -6); ctx.lineTo(16 - r, -6);
    ctx.stroke();
    ctx.strokeStyle = '#90a4ae';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-8, -3); ctx.lineTo(8, -3); ctx.stroke();
    ctx.fillStyle = '#546e7a'; ctx.fillRect(-9, -4, 18, 9);
    ctx.fillStyle = '#ffca28'; ctx.fillRect(-2, 5, 4, 2);
    ctx.restore();
}

function drawCrate(ctx, x, y) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = '#8d6e63';
    ctx.fillRect(-8, -6, 16, 12);
    ctx.strokeStyle = '#5d4037';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-8, -6, 16, 12);
    ctx.beginPath(); ctx.moveTo(-8, -6); ctx.lineTo(8, 6); ctx.moveTo(8, -6); ctx.lineTo(-8, 6); ctx.stroke();
    ctx.restore();
}

function drawPlane(ctx, x, y, dir) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(dir, 1);
    ctx.fillStyle = '#eceff1';
    ctx.beginPath(); ctx.moveTo(22, 0); ctx.quadraticCurveTo(8, -5, -12, -4); ctx.lineTo(-12, 4); ctx.quadraticCurveTo(8, 5, 22, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ef5350';
    ctx.beginPath(); ctx.moveTo(-12, -4); ctx.lineTo(-18, -13); ctx.lineTo(-15, -2); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#b0bec5';
    ctx.beginPath(); ctx.moveTo(2, 0); ctx.lineTo(-8, 10); ctx.lineTo(-12, 10); ctx.lineTo(-3, 0); ctx.closePath(); ctx.fill();
    ctx.restore();
}

function drawWaterBlob(ctx, x, y) {
    ctx.fillStyle = '#4fc3f7';
    ctx.beginPath(); ctx.ellipse(x, y, 5, 7, 0, 0, TAU); ctx.fill();
}

function drawCloud(ctx, x, y, scale) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    [[-13, 0, 9], [0, -5, 12], [13, 0, 9]].forEach(([dx, dy, r]) => {
        ctx.beginPath(); ctx.arc(dx, dy, r, 0, TAU); ctx.fill();
    });
    ctx.restore();
}

// ====================================================================
// Theme: space attack (the original animation)
// ====================================================================

const FORTRESS_HALF = 38;
const FORTRESS_WALL = 34;
const CRACKS = [
    [[-18, 0], [-14, 7], [-19, 14], [-14, 21], [-16, 30]],
    [[14, 0], [17, 8], [12, 16], [17, 24], [14, 31]],
    [[-4, 2], [-1, 10], [-6, 18], [-1, 26]],
    [[24, 1], [21, 9], [26, 17], [22, 25]],
];

function makeStars(scene) {
    return Array.from({ length: Math.max(8, Math.floor(scene.W / 45)) }, () => ({
        x: rand(2, scene.W - 2),
        y: rand(2, Math.max(4, scene.H - GROUND - 34)),
        r: rand(0.6, 1.6),
        a: rand(0.3, 0.9),
    }));
}

function drawTower(ctx, x, wallTop, withFlag, t) {
    ctx.fillStyle = '#90a4ae';
    ctx.fillRect(x, wallTop - 18, 14, 18);
    for (let i = 0; i < 3; i++) ctx.fillRect(x + i * 5 + 0.5, wallTop - 23, 4, 5);
    if (withFlag) {
        const flagX = x + 7;
        ctx.strokeStyle = '#cfd8dc';
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(flagX, wallTop - 23); ctx.lineTo(flagX, wallTop - 36); ctx.stroke();
        const wave = Math.sin(t * 5) * 2;
        ctx.fillStyle = '#ef5350';
        ctx.beginPath();
        ctx.moveTo(flagX, wallTop - 36);
        ctx.lineTo(flagX + 12 + wave, wallTop - 32);
        ctx.lineTo(flagX, wallTop - 28);
        ctx.closePath(); ctx.fill();
    }
}

function drawBrokenTower(ctx, x, wallTop, groundY) {
    ctx.fillStyle = '#90a4ae';
    ctx.fillRect(x, wallTop - 8, 14, 8);
    ctx.fillRect(x + 2, wallTop - 12, 4, 4);
    ctx.fillRect(x + 9, wallTop - 11, 3, 3);
    ctx.fillStyle = '#78909c';
    ctx.fillRect(x - 4, groundY - 4, 7, 4);
    ctx.fillRect(x + 12, groundY - 3, 5, 3);
}

function drawFortress(ctx, fx, groundY, t, damage) {
    const wallTop = groundY - FORTRESS_WALL;
    ctx.fillStyle = '#b0bec5';
    ctx.strokeStyle = '#546e7a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.rect(fx - FORTRESS_HALF, wallTop, FORTRESS_HALF * 2, FORTRESS_WALL);
    ctx.fill(); ctx.stroke();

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

    ctx.fillStyle = '#37474f';
    ctx.fillRect(fx - 8, groundY - 16, 16, 16);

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

function drawRubble(ctx, fx, groundY) {
    ctx.fillStyle = '#90a4ae';
    ctx.fillRect(fx - 34, groundY - 8, 26, 8);
    ctx.fillRect(fx - 12, groundY - 13, 26, 13);
    ctx.fillRect(fx + 12, groundY - 7, 22, 7);
    ctx.fillStyle = '#78909c';
    ctx.fillRect(fx - 24, groundY - 12, 10, 5);
    ctx.fillRect(fx + 2, groundY - 18, 12, 6);
    ctx.fillRect(fx + 20, groundY - 10, 8, 4);
    ctx.fillRect(fx - 44, groundY - 4, 8, 4);
    ctx.fillRect(fx + 38, groundY - 3, 7, 3);
    ctx.fillRect(fx - 40, groundY - 2, 5, 2);
}

// ====================================================================
// Theme: build the rocket
// ====================================================================

function rocketParts(scene) {
    const g = scene.groundY;
    const c = scene.CX;
    const ctx = scene.ctx;
    return [
        { cx: c, cy: g - 7, draw() { ctx.fillStyle = '#90a4ae'; ctx.fillRect(c - 11, g - 14, 22, 14); ctx.fillStyle = '#607d8b'; ctx.beginPath(); ctx.moveTo(c - 6, g); ctx.lineTo(c + 6, g); ctx.lineTo(c, g + 7); ctx.closePath(); ctx.fill(); } },
        { cx: c, cy: g - 22, draw() { ctx.fillStyle = '#eceff1'; ctx.fillRect(c - 11, g - 30, 22, 16); } },
        { cx: c, cy: g - 38, draw() { ctx.fillStyle = '#eceff1'; ctx.fillRect(c - 11, g - 46, 22, 16); } },
        { cx: c, cy: g - 54, draw() { ctx.fillStyle = '#eceff1'; ctx.fillRect(c - 11, g - 62, 22, 16); } },
        { cx: c - 18, cy: g - 15, draw() { ctx.fillStyle = '#ef5350'; ctx.beginPath(); ctx.moveTo(c - 11, g - 30); ctx.lineTo(c - 26, g); ctx.lineTo(c - 11, g); ctx.closePath(); ctx.fill(); } },
        { cx: c + 18, cy: g - 15, draw() { ctx.fillStyle = '#ef5350'; ctx.beginPath(); ctx.moveTo(c + 11, g - 30); ctx.lineTo(c + 26, g); ctx.lineTo(c + 11, g); ctx.closePath(); ctx.fill(); } },
        { cx: c, cy: g - 40, draw() { ctx.fillStyle = '#29b6f6'; ctx.strokeStyle = '#546e7a'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(c, g - 40, 5, 0, TAU); ctx.fill(); ctx.stroke(); } },
        { cx: c, cy: g - 73, draw() { ctx.fillStyle = '#ef5350'; ctx.beginPath(); ctx.moveTo(c - 11, g - 62); ctx.lineTo(c + 11, g - 62); ctx.lineTo(c, g - 84); ctx.closePath(); ctx.fill(); } },
        { cx: c, cy: g - 26, draw() { ctx.fillStyle = '#ef5350'; ctx.fillRect(c - 11, g - 28, 22, 4); } },
        { cx: c, cy: g - 90, draw() { ctx.strokeStyle = '#cfd8dc'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(c, g - 84); ctx.lineTo(c, g - 96); ctx.stroke(); ctx.fillStyle = '#4caf50'; ctx.beginPath(); ctx.moveTo(c, g - 96); ctx.lineTo(c + 11, g - 92); ctx.lineTo(c, g - 88); ctx.closePath(); ctx.fill(); } },
    ];
}

// A missed part doesn't shatter — it falls onto its side beside the pad
// (pivoting over like a tipped box) and stays there as a reminder of the
// mistake, like the craters/bobbers/weeds of the other themes.
function tipFallenCrate(scene, x, dir) {
    const a = { t: 0, isDead: false };
    a.update = (dt) => {
        a.t += dt;
        if (a.t >= 0.4) {
            scene.S.fallen.push({ x, rot: (dir * Math.PI) / 2 });
            a.isDead = true;
        }
    };
    a.draw = () => {
        const u = Math.min(1, a.t / 0.4);
        const { ctx } = scene;
        ctx.save();
        ctx.translate(x, scene.groundY - 2);
        ctx.rotate(((dir * Math.PI) / 2) * easeOutBack(u));
        drawCrate(ctx, 0, -6);
        ctx.restore();
    };
    scene.actors.push(a);
}

// ====================================================================
// Theme: extinguish the fire
// ====================================================================

const flameSpots = [
    { dx: 0, dy: -100 }, { dx: -34, dy: -74 }, { dx: 34, dy: -74 },
    { dx: -28, dy: -49 }, { dx: 28, dy: -49 },
    { dx: -28, dy: -31 }, { dx: 28, dy: -31 },
    { dx: 0, dy: -15 }, { dx: -56, dy: -44 }, { dx: 56, dy: -44 },
];

function drawHouse(ctx, cx, groundY) {
    const g = groundY;
    ctx.fillStyle = '#bcaaa4';
    ctx.strokeStyle = '#6d4c41';
    ctx.lineWidth = 2;
    ctx.fillRect(cx - 55, g - 62, 110, 62);
    ctx.strokeRect(cx - 55, g - 62, 110, 62);
    ctx.fillStyle = '#8d5524';
    ctx.beginPath(); ctx.moveTo(cx - 62, g - 62); ctx.lineTo(cx + 62, g - 62); ctx.lineTo(cx, g - 95); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#5d4037';
    [[-38, -55], [18, -55], [-38, -38], [18, -38]].forEach(([dx, dy]) => ctx.fillRect(cx + dx, g + dy, 20, 14));
    ctx.fillStyle = '#3e2723';
    ctx.fillRect(cx - 10, g - 24, 20, 24);
    ctx.fillStyle = '#6d4c41';
    ctx.fillRect(cx + 30, g - 92, 12, 24);
}

function drawFlame(ctx, x, y, r, t, scale) {
    const j = 1 + Math.sin(t * 12 + x) * 0.15;
    const R = r * j * scale;
    ctx.fillStyle = '#ff7043';
    ctx.beginPath(); ctx.arc(x, y, R, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffa726';
    ctx.beginPath(); ctx.arc(x + Math.sin(t * 17 + x) * 2, y + 2, R * 0.65, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff176';
    ctx.beginPath(); ctx.arc(x, y + 4, R * 0.3, 0, TAU); ctx.fill();
}

// ====================================================================
// Theme: grow the flower
// ====================================================================

const stemH = [4, 10, 18, 26, 34, 42, 48, 53, 56, 58, 60];

function drawPlant(scene, t) {
    const { ctx } = scene;
    const stage = Math.min(scene.hits, 10);
    const cx = scene.CX;
    const groundY = scene.groundY;
    const topY = groundY - stemH[stage];

    if (stage >= 1) {
        ctx.strokeStyle = '#66bb6a';
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cx, groundY - 2);
        ctx.quadraticCurveTo(cx + Math.sin(stage * 2) * 5, groundY - stemH[stage] / 2, cx, topY);
        ctx.stroke();
    }
    const leaf = (side, when, h) => {
        if (stage >= when) {
            ctx.save();
            ctx.translate(cx + side * 2, groundY - h);
            ctx.rotate(side * -0.6);
            ctx.fillStyle = '#43a047';
            ctx.beginPath(); ctx.ellipse(side * 7, 0, 8, 3.5, 0, 0, TAU); ctx.fill();
            ctx.restore();
        }
    };
    leaf(-1, 2, 10); leaf(1, 3, 18); leaf(-1, 4, 26); leaf(1, 5, 34);

    if (stage >= 6) {
        const pop = easeOutBack(scene.popT);
        ctx.save();
        ctx.translate(cx, topY);
        ctx.scale(pop, pop);
        if (stage >= 10) {
            ctx.fillStyle = '#ec407a';
            for (let i = 0; i < 8; i++) {
                const a = (i / 8) * TAU + t * 0.1;
                ctx.beginPath(); ctx.ellipse(Math.cos(a) * 9, Math.sin(a) * 9, 6.5, 4, a, 0, TAU); ctx.fill();
            }
            ctx.fillStyle = '#ffca28';
            ctx.beginPath(); ctx.arc(0, 0, 5.5, 0, TAU); ctx.fill();
        } else if (stage >= 8) {
            ctx.fillStyle = '#ec407a';
            for (let i = 0; i < 6; i++) {
                const a = (i / 6) * TAU;
                ctx.beginPath(); ctx.ellipse(Math.cos(a) * 5, Math.sin(a) * 5, 3.5, 2.5, a, 0, TAU); ctx.fill();
            }
            ctx.fillStyle = '#ffca28';
            ctx.beginPath(); ctx.arc(0, 0, 3, 0, TAU); ctx.fill();
        } else {
            const r = 3 + (stage - 6) * 2;
            ctx.fillStyle = stage >= 9 ? '#ec407a' : '#66bb6a';
            ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
        }
        ctx.restore();
    }
}

function drawWeed(ctx, w, scene) {
    const s = Math.min(1, w.age * 2);
    const groundY = scene.groundY;
    ctx.save();
    ctx.translate(w.x, groundY);
    ctx.scale(s, s);
    ctx.strokeStyle = '#9ccc65';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(2, -6, 0, -11); ctx.stroke();
    ctx.fillStyle = '#c0ca33';
    ctx.beginPath(); ctx.ellipse(-4, -9, 4, 2, -0.4, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(4, -11, 4, 2, 0.4, 0, TAU); ctx.fill();
    ctx.restore();
}

function drawSmallFlower(ctx, x, y, k) {
    ctx.fillStyle = ['#ec407a', '#ffca28', '#ba68c8', '#f06292'][k];
    for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU + k;
        ctx.beginPath(); ctx.ellipse(x + Math.cos(a) * 4, y + Math.sin(a) * 4, 3, 2, a, 0, TAU); ctx.fill();
    }
    ctx.fillStyle = '#fff59d';
    ctx.beginPath(); ctx.arc(x, y, 2.2, 0, TAU); ctx.fill();
}

function makeButterfly(scene) {
    const cx = scene.CX;
    const topY = scene.groundY - stemH[10];
    const a = { t: 0, isDead: false };
    a.update = (dt) => {
        a.t += dt;
        if (a.t > 5.2) a.isDead = true;
    };
    a.draw = (t) => {
        const { ctx } = scene;
        let bx, by;
        if (a.t < 0.6) {
            const u = a.t / 0.6;
            bx = -30 + (cx + 70) * u;
            by = topY - 26 + Math.sin(u * 12) * 8;
        } else if (a.t < 4) {
            const ang = (a.t - 0.6) * 2;
            bx = cx + Math.cos(ang) * 55;
            by = topY - 26 + Math.sin(ang * 2.3) * 14;
        } else {
            const u = (a.t - 4) / 1.2;
            bx = cx + 80 + u * (scene.W / 2 + 130);
            by = topY - 20 + Math.sin(u * 10) * 15;
        }
        const flap = Math.abs(Math.sin(t * 18));
        ctx.save();
        ctx.translate(bx, by);
        ctx.fillStyle = '#ec407a';
        ctx.save(); ctx.scale(flap, 1); ctx.beginPath(); ctx.ellipse(-5, -2, 6, 4, -0.5, 0, TAU); ctx.fill(); ctx.restore();
        ctx.save(); ctx.scale(flap, 1); ctx.beginPath(); ctx.ellipse(5, -2, 6, 4, 0.5, 0, TAU); ctx.fill(); ctx.restore();
        ctx.fillStyle = '#4e342e';
        ctx.fillRect(-1.5, -3, 3, 9);
        ctx.restore();
    };
    return a;
}

// ====================================================================
// Theme: fishing (10 fish in the river)
// ====================================================================

// The lake surface sits higher than the generic ground line — the fish
// need room to swim. Ten fish live in the river; each correct answer hooks
// one and the fisherman pulls it out (the bucket fills, the river empties);
// on a miss the nearest fish turns away and ignores the bait.
const fishingWaterY = (scene) => Math.round(scene.H * 0.62);
const fishingRodTip = (scene) => ({ x: 130, y: fishingWaterY(scene) - 62 });
const fishingBucketDeck = (scene) => ({ x: 52, rimY: fishingWaterY(scene) - 25 });
const fishingBucketHeld = (scene) => ({ x: 90, rimY: fishingWaterY(scene) - 80 });

// A cast: the hook flies from the rod tip to the target on a solved
// parabola (the same physics as the fly-by, launched from a fixed point).
// `miss` shifts the landing point along the cast direction: too big an
// answer casts past the fish, too small falls short of it.
function fishingCast(scene, o) {
    // While a cast (and the follow-up reel) is in the air the rod is busy:
    // no idle dangling line may be drawn next to the cast line.
    scene.S.casts = (scene.S.casts || 0) + 1;
    const rod = fishingRodTip(scene);
    const T = 1.1;
    // keep the landing point inside the visible water
    const targetX = clamp(30, scene.W - 30, o.targetX + (o.miss || 0));
    const vx = (targetX - rod.x) / T;
    const vy = (o.targetY - rod.y) / T - 0.5 * GRAVITY * T;
    playWhoosh();
    const hook = { x: rod.x, y: rod.y, vx, vy, isDead: false };
    hook.update = (dt) => {
        hook.vy += GRAVITY * dt;
        hook.x += hook.vx * dt;
        hook.y += hook.vy * dt;
        if (hook.y >= o.targetY) {
            hook.isDead = true;
            o.onImpact(hook.x, o.targetY);
        }
    };
    hook.draw = () => {
        const { ctx } = scene;
        ctx.strokeStyle = 'rgba(38,50,56,0.55)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(rod.x, rod.y);
        ctx.quadraticCurveTo((rod.x + hook.x) / 2, (rod.y + hook.y) / 2 + 14, hook.x, hook.y);
        ctx.stroke();
        ctx.fillStyle = '#b0bec5';
        ctx.beginPath(); ctx.arc(hook.x, hook.y, 3, 0, TAU); ctx.fill();
        ctx.strokeStyle = '#b0bec5';
        ctx.beginPath(); ctx.moveTo(hook.x, hook.y); ctx.lineTo(hook.x + 4, hook.y + 5); ctx.stroke();
    };
    scene.actors.push(hook);
}

function drawFishingBoat(scene) {
    const { ctx } = scene;
    const wy = fishingWaterY(scene);
    const bx = 90;
    // hull
    ctx.fillStyle = '#8d5524';
    ctx.beginPath();
    ctx.moveTo(bx - 45, wy - 8); ctx.lineTo(bx + 45, wy - 8);
    ctx.lineTo(bx + 32, wy + 7); ctx.lineTo(bx - 32, wy + 7);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#6d4c41';
    ctx.fillRect(bx - 45, wy - 8, 90, 3);
    // fisherman: head + hat + body
    ctx.fillStyle = '#546e7a';
    ctx.beginPath(); ctx.arc(bx - 6, wy - 26, 7, 0, TAU); ctx.fill();
    ctx.fillRect(bx - 14, wy - 20, 18, 13);
    ctx.fillStyle = '#ff7043';
    ctx.beginPath(); ctx.ellipse(bx - 6, wy - 32, 10, 3, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(bx - 6, wy - 31, 5, Math.PI, 0); ctx.fill();
    // rod
    ctx.strokeStyle = '#6d4c41'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(bx - 2, wy - 26); ctx.lineTo(bx + 40, wy - 62); ctx.stroke();
}

function drawFishShape(ctx, x, y, t, struggle, scale, flip) {
    const fast = struggle > 0;
    const wig = Math.sin(t * (fast ? 26 : 8)) * (fast ? 0.45 : 0.15);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale * (flip ? -1 : 1), scale);
    ctx.rotate(wig * 0.15);
    // body (faces left by default)
    ctx.fillStyle = '#ff8f00';
    ctx.beginPath(); ctx.ellipse(0, 0, 22, 11, 0, 0, TAU); ctx.fill();
    // tail
    ctx.save();
    ctx.translate(20, 0);
    ctx.rotate(wig);
    ctx.fillStyle = '#ff6f00';
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(13, -9); ctx.lineTo(13, 9); ctx.closePath(); ctx.fill();
    ctx.restore();
    // top fin
    ctx.fillStyle = '#ff6f00';
    ctx.beginPath(); ctx.moveTo(-2, -9); ctx.lineTo(6, -16); ctx.lineTo(8, -8); ctx.closePath(); ctx.fill();
    // scales hint
    ctx.strokeStyle = 'rgba(255,224,178,0.7)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(-4, 0, 9, -0.9, 0.9); ctx.stroke();
    ctx.beginPath(); ctx.arc(5, 0, 9, -0.9, 0.9); ctx.stroke();
    // eye + mouth
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(-13, -3, 3, 0, TAU); ctx.fill();
    ctx.fillStyle = '#263238';
    ctx.beginPath(); ctx.arc(-14, -3, 1.5, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#263238';
    ctx.beginPath(); ctx.moveTo(-22, 2); ctx.lineTo(-18, 4); ctx.stroke();
    ctx.restore();
}

// Ten fish, spread over the water; each wanders around its home spot.
// `caught: i < scene.hits` keeps the river/bucket consistent when the
// scenery is regenerated on a resize mid-test.
function makeFishes(scene) {
    const wy = fishingWaterY(scene);
    return Array.from({ length: 10 }, (_, i) => ({
        homeX: 170 + (i * Math.max(120, scene.W - 240)) / 9,
        homeY: wy + 16 + (i % 3) * 13,
        phase: rand(0, TAU),
        amp: rand(14, 30),
        speed: rand(0.5, 1.1),
        caught: i < scene.hits,
        inFlight: false, locked: false,
        frozen: null, turnT: 0, turnFrom: 0, struggle: 0,
    }));
}

function fishPosOf(scene, f) {
    if (f.locked && f.frozen) return f.frozen;
    const amp = f.turnT > 0 ? f.amp * 0.15 : f.amp; // holds still while ignoring bait
    const time = scene.S.time;
    return {
        x: f.homeX + Math.sin(time * f.speed + f.phase) * amp,
        y: f.homeY + Math.cos(time * f.speed * 0.7 + f.phase) * amp * 0.5,
    };
}

function fishingAlive(scene) {
    return scene.S.fishes.filter((f) => !f.caught && !f.inFlight);
}

// The river must mirror the hit count. The finale remounts the canvas and
// REPLAYS the final event on a fresh scene, which starts with 10 live fish
// regardless of the hits already scored — so a winning replay would show a
// river full of "new" fish. The fix is count-based: retire surplus live
// fish (from the front, keeping the far ones for a long final cast). It
// never resurrects or swaps identities, so during a normal run — where
// each catch commits exactly one fish — it is a no-op.
function fishingSyncRiver(scene) {
    const wantAlive = 10 - Math.min(scene.hits, 10);
    const alive = scene.S.fishes.filter((f) => !f.caught && !f.inFlight);
    const surplus = alive.length - wantAlive;
    for (let k = 0; k < surplus; k++) {
        alive[k].caught = true;
    }
}

// The fish bites, then the fisherman reels it out of the water along an
// arc and it lands in the bucket. The catch commits when it lands.
function reelInFishing(scene, target, event, x, y) {
    const start = { x, y };
    const end = { x: fishingBucketDeck(scene).x, y: fishingBucketDeck(scene).rimY - 2 };
    const ctrl = { x: (x + end.x) / 2, y: Math.min(start.y, end.y) - 55 };
    target.inFlight = true;
    const a = { t: 0, isDead: false, pos: { x, y } };
    a.update = (dt) => {
        a.t += dt;
        const u = Math.min(1, Math.max(0, (a.t - 0.25) / 0.7)); // 0.25s bite pause
        const iu = 1 - u;
        a.pos.x = iu * iu * start.x + 2 * iu * u * ctrl.x + u * u * end.x;
        a.pos.y = iu * iu * start.y + 2 * iu * u * ctrl.y + u * u * end.y;
        if (u > 0 && u < 0.45 && Math.random() < 0.5) {
            scene.burst(a.pos.x, a.pos.y, ['#b3e5fc', '#e1f5fe'], 2, 60, true);
        }
        if (u >= 1) {
            target.caught = true;
            a.isDead = true;
            scene.S.casts = Math.max(0, (scene.S.casts || 1) - 1); // rod free again
            scene.burst(end.x, end.y + 6, ['#b3e5fc', '#4fc3f7'], 6, 60, true);
            scene.commitHit(event);
        }
    };
    a.draw = () => {
        const { ctx } = scene;
        const rod = fishingRodTip(scene);
        ctx.strokeStyle = 'rgba(38,50,56,0.55)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(rod.x, rod.y);
        ctx.lineTo(a.pos.x, a.pos.y);
        ctx.stroke();
        drawFishShape(ctx, a.pos.x, a.pos.y, scene.S.time, 1, 0.6, false);
    };
    scene.actors.push(a);
}

function drawBucketWithCatch(ctx, x, rimY, count, spread) {
    // fish tails poking out of the bucket — one per caught fish
    for (let i = 0; i < count; i++) {
        let tx, ty;
        if (spread) {
            // held high: tails fan around the rim
            const ang = Math.PI + (i / 9) * Math.PI;
            tx = x + Math.cos(ang) * 10;
            ty = rimY + Math.sin(ang) * 5 - 3;
        } else {
            tx = x - 7 + (i % 3) * 6 + (i > 5 ? 2 : 0);
            ty = rimY - 2 - (i % 2) * 2;
        }
        ctx.fillStyle = i % 2 ? '#ff8f00' : '#ff6f00';
        ctx.beginPath();
        ctx.moveTo(tx, ty + 6);
        ctx.lineTo(tx - 3.5, ty - 5);
        ctx.lineTo(tx + 3.5, ty - 5);
        ctx.closePath();
        ctx.fill();
    }
    // bucket
    ctx.fillStyle = '#90a4ae';
    ctx.beginPath();
    ctx.moveTo(x - 12, rimY); ctx.lineTo(x + 12, rimY);
    ctx.lineTo(x + 9, rimY + 15); ctx.lineTo(x - 9, rimY + 15);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#607d8b'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x - 12, rimY); ctx.lineTo(x + 12, rimY); ctx.stroke();
    ctx.beginPath(); ctx.arc(x, rimY - 2, 9, Math.PI, 0); ctx.stroke();
}

function drawDanglingFishingLine(scene, t) {
    const { ctx } = scene;
    const rod = fishingRodTip(scene);
    const sw = Math.sin(t * 2) * 3;
    ctx.strokeStyle = 'rgba(38,50,56,0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(rod.x, rod.y);
    ctx.quadraticCurveTo(rod.x + 2, rod.y + 16, rod.x + sw, rod.y + 26);
    ctx.stroke();
    ctx.fillStyle = '#b0bec5';
    ctx.beginPath(); ctx.arc(rod.x + sw, rod.y + 28, 2.5, 0, TAU); ctx.fill();
}

function drawFishingBobber(ctx, wy, b, t) {
    const y = wy + Math.sin(t * 3 + b.x) * 1.5;
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(b.x, y, 4, 0, TAU); ctx.fill();
    ctx.fillStyle = '#e53935';
    ctx.beginPath(); ctx.arc(b.x, y - 1.5, 4, Math.PI, 0); ctx.fill();
}

// ====================================================================
// Theme registry
// ====================================================================

export const THEMES = {
    space: {
        id: 'space',
        label: '🚀 Svemirski napad',
        goalMsg: 'Tvrđava je srušena! 🎉',
        surviveMsg: 'Tvrđava je preživela ovaj napad! 🏰',

        reset(scene) {
            scene.S.craters = [];
            scene.S.goalDone = false;
            scene.S.collapsing = false;
            scene.S.stars = makeStars(scene);
        },

        backdrop(scene, t) {
            const { ctx, W, H } = scene;
            const sky = ctx.createLinearGradient(0, 0, 0, H);
            sky.addColorStop(0, '#1a237e');
            sky.addColorStop(1, '#5e35b1');
            ctx.fillStyle = sky;
            ctx.fillRect(0, 0, W, H);
            scene.S.stars.forEach((s) => {
                ctx.globalAlpha = s.a * (0.7 + 0.3 * Math.sin(t * 2 + s.x));
                ctx.fillStyle = '#fff';
                ctx.beginPath();
                ctx.arc(s.x, s.y, s.r, 0, TAU);
                ctx.fill();
            });
            ctx.globalAlpha = 1;
            ctx.fillStyle = '#78909c';
            ctx.fillRect(0, scene.groundY, W, GROUND);
            ctx.fillStyle = '#546e7a';
            ctx.fillRect(0, scene.groundY, W, 2);
        },

        drawState(scene, t) {
            const { ctx } = scene;
            if (scene.S.goalDone) {
                drawRubble(ctx, scene.CX, scene.groundY);
            } else if (!scene.S.collapsing) {
                drawFortress(ctx, scene.CX, scene.groundY, t, scene.hits);
            }
            scene.S.craters.forEach((c) => {
                ctx.fillStyle = '#5d4037';
                ctx.beginPath();
                ctx.ellipse(c.x, scene.groundY + 4, 10, 3, 0, 0, TAU);
                ctx.fill();
            });
        },

        playHit(scene, event) {
            const variant = ['ship', 'jet', 'dragon'][Math.floor(Math.random() * 3)];
            scene.flyby({
                y: rand(45, 85),
                speed: rand(190, 260),
                targetX: scene.CX,
                targetY: scene.groundY - FORTRESS_WALL + 4,
                drawFlyer: (x, y, dir, t) => {
                    if (variant === 'jet') drawJet(scene.ctx, x, y, dir);
                    else if (variant === 'dragon') drawDragon(scene.ctx, x, y, dir, t);
                    else drawShip(scene.ctx, x, y, dir);
                },
                drawPayload: (x, y) => drawBomb(scene.ctx, x, y),
                onImpact: (x, y) => {
                    playBoom();
                    scene.burst(x, y, ['#ffeb3b', '#ffa726', '#f4511e'], 26, 240);
                    for (let i = 0; i < 8; i++) {
                        scene.spawn({
                            x: x + rand(-14, 14), y: y + rand(-6, 2),
                            r: rand(3, 6), vx: rand(-8, 8), vy: rand(-40, -14), g: -10,
                            color: '#9e9e9e', max: rand(0.8, 1.4),
                        });
                    }
                    scene.shake = 5;
                    scene.commitHit(event);
                },
            });
        },

        playMiss(scene, event) {
            const variant = ['ship', 'jet', 'dragon'][Math.floor(Math.random() * 3)];
            scene.flyby({
                y: rand(45, 85),
                speed: rand(190, 260),
                miss: missFromDiff(event.diff),
                targetX: scene.CX,
                targetY: scene.groundY - 3,
                drawFlyer: (x, y, dir, t) => {
                    if (variant === 'jet') drawJet(scene.ctx, x, y, dir);
                    else if (variant === 'dragon') drawDragon(scene.ctx, x, y, dir, t);
                    else drawShip(scene.ctx, x, y, dir);
                },
                drawPayload: (x, y) => drawBomb(scene.ctx, x, y),
                onImpact: (x, y) => {
                    playDud();
                    scene.burst(x, y, ['#bcaaa4', '#8d6e63', '#d7ccc8'], 14, 120, true);
                    scene.S.craters.push({ x });
                },
            });
        },

        playGoal(scene) {
            playCollapse();
            scene.S.collapsing = true;
            scene.shake = 8;
            const g = scene.groundY;
            const wallTop = g - FORTRESS_WALL;
            for (let i = 0; i < 18; i++) {
                scene.spawn({
                    x: scene.CX + rand(-30, 30),
                    y: rand(wallTop, g),
                    vx: rand(-90, 90), vy: rand(-220, -60), g: 500,
                    color: ['#90a4ae', '#b0bec5', '#78909c'][i % 3],
                    r: rand(2.5, 5), max: rand(1.4, 2),
                });
            }
            scene.burst(scene.CX, g - 10, ['#8d6e63'], 12, 80, true);
            scene.delay(0.5, () => { scene.S.goalDone = true; });
        },
    },

    rocket: {
        id: 'rocket',
        label: '🛠️ Gradimo raketu',
        goalMsg: 'Raketa je poletela! 🚀',
        surviveMsg: 'Raketa nije spremna... 🛠️',

        reset(scene) {
            scene.S.goalDone = false;
            scene.S.launching = false;
            scene.S.fallen = [];
            scene.S.stars = makeStars(scene);
        },

        backdrop(scene, t) {
            const { ctx, W, H } = scene;
            const sky = ctx.createLinearGradient(0, 0, 0, H);
            sky.addColorStop(0, '#0d1b4b');
            sky.addColorStop(0.7, '#7e57c2');
            sky.addColorStop(1, '#ffcc80');
            ctx.fillStyle = sky;
            ctx.fillRect(0, 0, W, H);
            scene.S.stars.forEach((s) => {
                ctx.globalAlpha = s.a;
                ctx.fillStyle = '#fff';
                ctx.fillRect(s.x, s.y, 2, 2);
            });
            ctx.globalAlpha = 1;
            ctx.fillStyle = '#a1887f';
            ctx.fillRect(0, scene.groundY, W, GROUND);
            ctx.fillStyle = '#616161';
            ctx.fillRect(scene.CX - 34, scene.groundY, 68, 6);
            ctx.fillRect(scene.CX - 30, scene.groundY + 6, 6, H - scene.groundY - 6);
            ctx.fillRect(scene.CX + 24, scene.groundY + 6, 6, H - scene.groundY - 6);
        },

        drawState(scene) {
            const { ctx } = scene;
            // parts that missed: fallen onto their sides beside the pad
            scene.S.fallen.forEach((f) => {
                ctx.save();
                ctx.translate(f.x, scene.groundY - 2);
                ctx.rotate(f.rot);
                drawCrate(ctx, 0, -6);
                ctx.restore();
            });
            if (scene.S.tripRot !== undefined) {
                // imperfect test: the half-built rocket tripped onto its side
                ctx.save();
                ctx.translate(scene.CX, scene.groundY);
                ctx.rotate(scene.S.tripRot);
                ctx.translate(-scene.CX, -scene.groundY);
                rocketParts(scene).slice(0, Math.min(scene.hits, 10)).forEach((p) => p.draw());
                ctx.restore();
                return;
            }
            if (scene.S.goalDone) {
                ctx.fillStyle = '#4caf50';
                ctx.beginPath();
                ctx.moveTo(scene.CX - 24, scene.groundY);
                ctx.lineTo(scene.CX - 24, scene.groundY - 14);
                ctx.lineTo(scene.CX - 14, scene.groundY - 10);
                ctx.lineTo(scene.CX - 24, scene.groundY - 6);
                ctx.closePath();
                ctx.fill();
                return;
            }
            if (scene.S.launching) return; // the launch actor draws the rocket
            const parts = rocketParts(scene);
            for (let i = 0; i < Math.min(scene.hits, 10); i++) {
                const p = parts[i];
                const pop = i === scene.hits - 1 ? easeOutBack(scene.popT) : 1;
                ctx.save();
                ctx.translate(p.cx, p.cy);
                ctx.scale(pop, pop);
                ctx.translate(-p.cx, -p.cy);
                p.draw();
                ctx.restore();
            }
        },

        playHit(scene, event) {
            const p = rocketParts(scene)[Math.min(scene.hits, 9)];
            scene.flyby({
                y: 48, speed: 200,
                targetX: scene.CX, targetY: p.cy - 6,
                drawFlyer: (x, y, dir, t) => drawDrone(scene.ctx, x, y, dir, t),
                drawPayload: (x, y) => drawCrate(scene.ctx, x, y),
                onImpact: (x) => {
                    playClick();
                    scene.burst(x, p.cy, ['#fff59d', '#81d4fa'], 14, 140);
                    scene.commitHit(event);
                },
            });
        },

        playMiss(scene, event) {
            scene.flyby({
                y: 48, speed: 200,
                miss: missFromDiff(event.diff),
                targetX: scene.CX, targetY: scene.groundY - 3,
                drawFlyer: (x, y, dir, t) => drawDrone(scene.ctx, x, y, dir, t),
                drawPayload: (x, y) => drawCrate(scene.ctx, x, y),
                onImpact: (x, y) => {
                    playDud();
                    // a soft dust puff where it lands
                    scene.burst(x, y, ['#d7ccc8', '#bcaaa4'], 6, 70, true);
                    // the part just falls onto its side beside the pad and stays
                    tipFallenCrate(scene, x, x < scene.CX ? -1 : 1);
                },
            });
        },

        // The failure finale: the test ended imperfect, the rocket is
        // missing parts, loses balance and trips onto its side (an
        // accelerating fall around its base with a dust thud on landing).
        playFail(scene) {
            const dir = Math.random() < 0.5 ? -1 : 1;
            scene.S.tripRot = 0;
            const a = { t: 0, isDead: false, thudded: false };
            a.update = (dt) => {
                a.t += dt;
                const u = Math.min(1, a.t / 0.7);
                scene.S.tripRot = ((dir * Math.PI) / 2) * u * u; // accelerating fall
                if (u >= 1 && !a.thudded) {
                    a.thudded = true;
                    scene.shake = 6;
                    playDud();
                    scene.burst(scene.CX + dir * 80, scene.groundY - 4, ['#d7ccc8', '#bcaaa4', '#a1887f'], 10, 90, true);
                }
                if (a.t > 1.4) a.isDead = true;
            };
            a.draw = () => {}; // drawState renders the tripping rocket via S.tripRot
            scene.actors.push(a);
        },

        playGoal(scene) {
            // (playGoal only fires on a genuinely perfect test — event.final
            // requires preDamage 9 — so the rocket here is fully built.)
            scene.S.launching = true;
            const a = { t: 0, vy: 0, lift: 0, isDead: false, fired: false };
            a.update = (dt) => {
                a.t += dt;
                if (a.t < 0.8) {
                    scene.shake = Math.max(scene.shake, 2);
                    if (Math.random() < 0.7) {
                        scene.spawn({
                            x: scene.CX + rand(-22, 22), y: scene.groundY,
                            vx: (Math.random() < 0.5 ? -1 : 1) * rand(20, 50),
                            vy: rand(-30, -10), g: -30,
                            color: '#cfcfcf', r: rand(6, 12), max: rand(0.8, 1.4),
                        });
                    }
                } else {
                    if (!a.fired) { a.fired = true; playBoom(); }
                    a.vy += 300 * dt;
                    a.lift += a.vy * dt;
                    if (Math.random() < 0.9) {
                        scene.spawn({
                            x: scene.CX + rand(-6, 6),
                            y: scene.groundY - a.lift - 10,
                            g: 40, vy: 30,
                            color: ['#ff7043', '#ffb74d'][Math.floor(rand(0, 2))],
                            r: rand(2, 4), max: 0.5,
                        });
                    }
                    if (a.lift > scene.H + 80) {
                        scene.S.launching = false;
                        scene.S.goalDone = true;
                        a.isDead = true;
                    }
                }
            };
            a.draw = () => {
                const { ctx } = scene;
                ctx.save();
                ctx.translate(0, -a.lift);
                // defensive: only the parts that were actually built
                rocketParts(scene).slice(0, Math.min(scene.hits, 10)).forEach((p) => p.draw());
                ctx.restore();
                if (a.t < 0.8) {
                    const fl = 10 + Math.random() * 8;
                    ctx.fillStyle = '#ff7043';
                    ctx.beginPath();
                    ctx.moveTo(scene.CX - 5, scene.groundY + 6);
                    ctx.lineTo(scene.CX, scene.groundY + 6 + fl);
                    ctx.lineTo(scene.CX + 5, scene.groundY + 6);
                    ctx.closePath(); ctx.fill();
                    ctx.fillStyle = '#ffd54f';
                    ctx.beginPath();
                    ctx.moveTo(scene.CX - 2.5, scene.groundY + 6);
                    ctx.lineTo(scene.CX, scene.groundY + 6 + fl * 0.55);
                    ctx.lineTo(scene.CX + 2.5, scene.groundY + 6);
                    ctx.closePath(); ctx.fill();
                }
            };
            scene.actors.push(a);
        },
    },

    fire: {
        id: 'fire',
        label: '🧑‍🚒 Gasimo požar',
        goalMsg: 'Kuća je spašena! 🧑‍🚒',
        surviveMsg: 'Požar nije ugašen... 🔥',

        reset(scene) {
            scene.S.goalDone = false;
            scene.S.flare = 0;
            scene.S.rainbow = 0;
        },

        tick(scene, dt) {
            scene.S.flare = Math.max(0, scene.S.flare - dt);
        },

        backdrop(scene) {
            const { ctx, W, H } = scene;
            const sky = ctx.createLinearGradient(0, 0, 0, H);
            sky.addColorStop(0, '#4a148c');
            sky.addColorStop(0.6, '#e65100');
            sky.addColorStop(1, '#ffab91');
            ctx.fillStyle = sky;
            ctx.fillRect(0, 0, W, H);
            ctx.fillStyle = '#4e342e';
            ctx.fillRect(0, scene.groundY, W, GROUND);
            drawHouse(ctx, scene.CX, scene.groundY);
        },

        drawState(scene, t) {
            const { ctx } = scene;
            if (!scene.S.goalDone) {
                const scale = 1 + scene.S.flare * 0.35;
                for (let i = scene.hits; i < 10; i++) {
                    const f = flameSpots[i];
                    drawFlame(ctx, scene.CX + f.dx, scene.groundY + f.dy, 13, t, i % 2 ? scale : scale * 1.1);
                    ctx.globalAlpha = 0.25;
                    ctx.fillStyle = '#616161';
                    ctx.beginPath();
                    ctx.arc(
                        scene.CX + f.dx + Math.sin(t + i) * 3,
                        scene.groundY + f.dy - 18 - ((t * 14 + i * 7) % 16),
                        6, 0, TAU
                    );
                    ctx.fill();
                    ctx.globalAlpha = 1;
                }
            } else {
                const colors = ['#f44336', '#ff9800', '#ffeb3b', '#4caf50', '#29b6f6', '#7e57c2'];
                for (let k = 0; k < 6; k++) {
                    ctx.strokeStyle = colors[k];
                    ctx.lineWidth = 5;
                    ctx.beginPath();
                    ctx.arc(scene.CX, scene.groundY, 40 + k * 6 + scene.S.rainbow * 50, Math.PI, TAU);
                    ctx.stroke();
                }
            }
        },

        playHit(scene, event) {
            const f = flameSpots[Math.min(scene.hits, 9)];
            scene.flyby({
                y: 46, speed: 230,
                targetX: scene.CX + f.dx, targetY: scene.groundY + f.dy + 4,
                trail: '#4fc3f7',
                drawFlyer: (x, y, dir) => drawPlane(scene.ctx, x, y, dir),
                drawPayload: (x, y) => drawWaterBlob(scene.ctx, x, y),
                onImpact: (x, y) => {
                    playSplash();
                    scene.burst(x, y, ['#4fc3f7', '#81d4fa', '#e1f5fe'], 18, 150);
                    scene.burst(x, y, ['#eceff1'], 6, 60);
                    scene.commitHit(event);
                },
            });
        },

        playMiss(scene, event) {
            scene.flyby({
                y: 46, speed: 230,
                miss: missFromDiff(event.diff),
                targetX: scene.CX, targetY: scene.groundY - 2,
                trail: '#4fc3f7',
                drawFlyer: (x, y, dir) => drawPlane(scene.ctx, x, y, dir),
                drawPayload: (x, y) => drawWaterBlob(scene.ctx, x, y),
                onImpact: (x, y) => {
                    playSplash();
                    scene.burst(x, y, ['#4fc3f7', '#81d4fa'], 14, 120, true);
                    scene.S.flare = 1; // the fire flares up on a miss
                },
            });
        },

        playGoal(scene) {
            playSuccess();
            scene.S.goalDone = true;
            scene.actors.push({
                t: 0, isDead: false,
                update(dt) {
                    this.t += dt;
                    scene.S.rainbow = Math.min(1, scene.S.rainbow + dt * 0.8);
                    if (this.t > 1.6) this.isDead = true;
                },
                draw() {},
            });
            scene.actors.push({
                t: 0, isDead: false,
                update(dt) {
                    this.t += dt;
                    if (Math.random() < 0.3) {
                        scene.spawn({
                            x: scene.CX + rand(-70, 70),
                            y: scene.groundY + rand(-90, -40),
                            vy: rand(-20, -5), g: 0, color: '#fff59d',
                            r: rand(1, 2.5), max: rand(0.6, 1.2),
                        });
                    }
                    if (this.t > 2.5) this.isDead = true;
                },
                draw() {},
            });
        },
    },

    garden: {
        id: 'garden',
        label: '🌱 Baštovan',
        goalMsg: 'Cvet je procvetao! 🌸',
        surviveMsg: 'Cvet nije procvetao... 🌱',

        reset(scene) {
            scene.S.goalDone = false;
            scene.S.weeds = [];
        },

        tick(scene, dt) {
            scene.S.weeds.forEach((w) => { w.age += dt; });
        },

        backdrop(scene, t) {
            const { ctx, W, H } = scene;
            const sky = ctx.createLinearGradient(0, 0, 0, H);
            sky.addColorStop(0, '#81d4fa');
            sky.addColorStop(1, '#e1f5fe');
            ctx.fillStyle = sky;
            ctx.fillRect(0, 0, W, H);
            ctx.fillStyle = '#ffee58';
            ctx.beginPath(); ctx.arc(60, 46, 16, 0, TAU); ctx.fill();
            ctx.strokeStyle = 'rgba(255,238,88,0.7)';
            ctx.lineWidth = 2;
            for (let i = 0; i < 8; i++) {
                const a = t * 0.4 + (i * TAU) / 8;
                ctx.beginPath();
                ctx.moveTo(60 + Math.cos(a) * 20, 46 + Math.sin(a) * 20);
                ctx.lineTo(60 + Math.cos(a) * 26, 46 + Math.sin(a) * 26);
                ctx.stroke();
            }
            drawCloud(ctx, (t * 12) % (W + 80) - 40, 60, 1);
            drawCloud(ctx, (t * 7 + 100) % (W + 80) - 40, 34, 0.8);
            ctx.fillStyle = '#66bb6a';
            ctx.fillRect(0, scene.groundY, W, GROUND);
            ctx.fillStyle = '#6d4c41';
            ctx.beginPath();
            ctx.ellipse(scene.CX, scene.groundY + 4, 34, 8, 0, 0, TAU);
            ctx.fill();
        },

        drawState(scene, t) {
            drawPlant(scene, t);
            scene.S.weeds.forEach((w) => drawWeed(scene.ctx, w, scene));
            if (scene.S.goalDone) {
                [[-70, -8, 0], [-40, -12, 1], [45, -10, 2], [75, -6, 3]].forEach(([dx, dy, k]) => {
                    drawSmallFlower(scene.ctx, scene.CX + dx, scene.groundY + dy, k);
                });
            }
        },

        playHit(scene, event) {
            const idx = Math.min(scene.hits, 9);
            scene.flyby({
                y: 44, speed: 170,
                targetX: scene.CX, targetY: scene.groundY - stemH[idx] - 6,
                trail: '#4fc3f7',
                drawFlyer: (x, y) => drawCloud(scene.ctx, x, y, 1),
                drawPayload: (x, y) => drawWaterBlob(scene.ctx, x, y),
                onImpact: (x, y) => {
                    playSplash();
                    scene.burst(x, y, ['#4fc3f7', '#a5d6a7'], 12, 110);
                    scene.commitHit(event);
                },
            });
        },

        playMiss(scene, event) {
            scene.flyby({
                y: 44, speed: 170,
                miss: missFromDiff(event.diff),
                targetX: scene.CX, targetY: scene.groundY - 2,
                trail: '#4fc3f7',
                drawFlyer: (x, y) => drawCloud(scene.ctx, x, y, 1),
                drawPayload: (x, y) => drawWaterBlob(scene.ctx, x, y),
                onImpact: (x, y) => {
                    playSplash();
                    scene.burst(x, y, ['#4fc3f7', '#81d4fa'], 12, 110, true);
                    scene.S.weeds.push({ x, age: 0 });
                },
            });
        },

        playGoal(scene) {
            playSuccess();
            scene.S.goalDone = true;
            scene.popT = 0; // the bloom pops
            scene.actors.push(makeButterfly(scene));
            scene.actors.push({
                t: 0, isDead: false,
                update(dt) {
                    this.t += dt;
                    if (Math.random() < 0.15) {
                        scene.spawn({
                            x: scene.CX + rand(-30, 30),
                            y: scene.groundY - stemH[10] - rand(0, 30),
                            vy: rand(-15, -5), g: 0,
                            color: ['#fff59d', '#f8bbd0'][Math.floor(rand(0, 2))],
                            r: rand(1, 2), max: 1,
                        });
                    }
                    if (this.t > 3) this.isDead = true;
                },
                draw() {},
            });
        },
    },

    fishing: {
        id: 'fishing',
        label: '🎣 Ribolov',
        goalMsg: 'Sve ribe su ulovljene! 🎣',
        surviveMsg: 'Ribe su i dalje u reci… 🐟',

        reset(scene) {
            scene.S.bobbers = [];
            scene.S.goalDone = false;
            scene.S.lift = 0;
            scene.S.time = 0;
            scene.S.casts = 0;
            scene.S.fishes = makeFishes(scene);
        },

        tick(scene, dt) {
            scene.S.time += dt;
            scene.S.fishes.forEach((f) => {
                f.turnT = Math.max(0, f.turnT - dt);
                f.struggle = Math.max(0, f.struggle - dt);
            });
        },

        backdrop(scene, t) {
            const { ctx, W, H } = scene;
            const wy = fishingWaterY(scene);
            const sky = ctx.createLinearGradient(0, 0, 0, wy);
            sky.addColorStop(0, '#81d4fa');
            sky.addColorStop(1, '#e1f5fe');
            ctx.fillStyle = sky;
            ctx.fillRect(0, 0, W, wy);
            // sun
            ctx.fillStyle = '#ffee58';
            ctx.beginPath(); ctx.arc(W - 70, 50, 16, 0, TAU); ctx.fill();
            ctx.strokeStyle = 'rgba(255,238,88,0.7)';
            ctx.lineWidth = 2;
            for (let i = 0; i < 8; i++) {
                const a = t * 0.3 + (i * TAU) / 8;
                ctx.beginPath();
                ctx.moveTo(W - 70 + Math.cos(a) * 20, 50 + Math.sin(a) * 20);
                ctx.lineTo(W - 70 + Math.cos(a) * 26, 50 + Math.sin(a) * 26);
                ctx.stroke();
            }
            drawCloud(ctx, (t * 10) % (W + 80) - 40, 40, 0.8);
            // distant hills
            ctx.fillStyle = '#a5d6a7';
            ctx.beginPath(); ctx.ellipse(W * 0.25, wy + 4, 90, 26, 0, Math.PI, 0); ctx.fill();
            ctx.beginPath(); ctx.ellipse(W * 0.8, wy + 4, 110, 20, 0, Math.PI, 0); ctx.fill();
            // water
            const water = ctx.createLinearGradient(0, wy, 0, H);
            water.addColorStop(0, '#4fc3f7');
            water.addColorStop(1, '#0277bd');
            ctx.fillStyle = water;
            ctx.fillRect(0, wy, W, H - wy);
            ctx.strokeStyle = '#0288d1';
            ctx.lineWidth = 2;
            ctx.beginPath(); ctx.moveTo(0, wy); ctx.lineTo(W, wy); ctx.stroke();
            // waves
            ctx.strokeStyle = 'rgba(255,255,255,0.3)';
            ctx.lineWidth = 1;
            for (let row = 0; row < 3; row++) {
                ctx.beginPath();
                for (let x = 0; x <= W; x += 12) {
                    ctx.lineTo(x, wy + 16 + row * 16 + Math.sin(x * 0.05 + t * 1.5 + row * 2) * 2);
                }
                ctx.stroke();
            }
        },

        drawState(scene, t) {
            const { ctx } = scene;
            const wy = fishingWaterY(scene);
            drawFishingBoat(scene);
            scene.S.bobbers.forEach((b) => drawFishingBobber(ctx, wy, b, t));
            // the fish still in the river
            fishingAlive(scene).forEach((f) => {
                const p = fishPosOf(scene, f);
                // while ignoring the bait, the fish faces away from it
                const flip = f.turnT > 0 ? f.turnFrom < p.x : false;
                drawFishShape(ctx, p.x, p.y, scene.S.time, f.struggle, 0.6, flip);
            });
            // bubbles
            ctx.fillStyle = 'rgba(255,255,255,0.55)';
            for (let i = 0; i < 3 && scene.S.fishes.length; i++) {
                const phase = (t * 12 + i * 9) % 26;
                ctx.globalAlpha = 1 - phase / 26;
                const f = scene.S.fishes[i % scene.S.fishes.length];
                const p = fishPosOf(scene, f);
                ctx.beginPath();
                ctx.arc(p.x + 24 + i * 7, p.y + 10 - phase, 1.5 + (i % 2), 0, TAU);
                ctx.fill();
            }
            ctx.globalAlpha = 1;

            if (scene.S.goalDone) {
                // the triumphant hold-up: arm, full bucket, drips
                const bp = fishingBucketHeld(scene);
                const y = bp.rimY + Math.sin(t * 1.5) * 3;
                ctx.strokeStyle = '#546e7a';
                ctx.lineWidth = 5;
                ctx.beginPath(); ctx.moveTo(84, wy - 24); ctx.lineTo(bp.x - 8, y + 18); ctx.stroke();
                drawBucketWithCatch(ctx, bp.x, y, 10, true);
                ctx.fillStyle = 'rgba(79,195,247,0.8)';
                for (let i = 0; i < 3; i++) {
                    const dy = ((t * 45 + i * 18) % 28);
                    ctx.globalAlpha = 1 - dy / 28;
                    ctx.beginPath(); ctx.arc(bp.x - 6 + i * 7, y + 16 + dy, 2, 0, TAU); ctx.fill();
                }
                ctx.globalAlpha = 1;
                if (!scene.S.casts) drawDanglingFishingLine(scene, t);
                return;
            }
            // the bucket on the deck (rises during the finale hoist)
            const lift = scene.S.lift;
            const deck = fishingBucketDeck(scene);
            const held = fishingBucketHeld(scene);
            const bx = deck.x + (held.x - deck.x) * lift;
            const rimY = deck.rimY + (held.rimY - deck.rimY) * lift;
            drawBucketWithCatch(ctx, bx, rimY, Math.min(scene.hits, 10), lift > 0);
            if (!scene.S.casts) drawDanglingFishingLine(scene, t);
        },

        playHit(scene, event) {
            fishingSyncRiver(scene);
            const alive = fishingAlive(scene);
            if (alive.length === 0) return;
            // pick a fish, freeze it while the cast is in the air
            const target = alive[Math.floor(Math.random() * alive.length)];
            target.locked = true;
            target.frozen = fishPosOf(scene, target);
            fishingCast(scene, {
                targetX: target.frozen.x,
                targetY: target.frozen.y,
                onImpact: (x, y) => {
                    // the fish bites...
                    playSplash();
                    playClick(); // the reel engages
                    target.struggle = 1;
                    scene.burst(x, y, ['#b3e5fc', '#e1f5fe', '#4fc3f7'], 12, 120, true);
                    // ...then the fisherman pulls it out
                    reelInFishing(scene, target, event, x, y);
                },
            });
        },

        playMiss(scene, event) {
            fishingSyncRiver(scene);
            const alive = fishingAlive(scene);
            const ref = alive.length ? alive[Math.floor(Math.random() * alive.length)] : null;
            const p = ref ? fishPosOf(scene, ref) : { x: scene.CX, y: fishingWaterY(scene) + 20 };
            fishingCast(scene, {
                targetX: p.x,
                targetY: p.y,
                miss: missFromDiff(event.diff),
                onImpact: (x, y) => {
                    scene.S.casts = Math.max(0, (scene.S.casts || 1) - 1); // rod free again
                    playSplash();
                    scene.burst(x, y, ['#b3e5fc', '#4fc3f7'], 12, 110, true);
                    scene.S.bobbers.push({ x });
                    // the nearest fish turns away — it ignores the bait
                    const nearest = fishingAlive(scene).reduce((best, f) => {
                        const fp = fishPosOf(scene, f);
                        return !best || Math.abs(fp.x - x) < Math.abs(best.d) ? { f, d: fp.x - x } : best;
                    }, null);
                    if (nearest) {
                        nearest.f.turnT = 1.6;
                        nearest.f.turnFrom = x;
                    }
                },
            });
        },

        playGoal(scene) {
            playSuccess();
            const a = { t: 0, isDead: false };
            a.update = (dt) => {
                a.t += dt;
                if (a.t < 0.5) {
                    scene.shake = Math.max(scene.shake, 2);
                    if (Math.random() < 0.5) {
                        scene.burst(52 + rand(-8, 8), fishingWaterY(scene) - 20, ['#e1f5fe', '#4fc3f7'], 4, 70, true);
                    }
                } else if (a.t < 1.3) {
                    scene.S.lift = (a.t - 0.5) / 0.8;
                    if (Math.random() < 0.4) {
                        scene.burst(90 + rand(-10, 10), fishingWaterY(scene) - 60 - scene.S.lift * 15, ['#fff59d'], 2, 50, true);
                    }
                } else {
                    scene.S.goalDone = true;
                    scene.S.lift = 1;
                    a.isDead = true;
                }
            };
            a.draw = () => {};
            scene.actors.push(a);
        },
    },
};

export const THEME_IDS = Object.keys(THEMES);

export function pickThemeId(random = Math.random) {
    return THEME_IDS[Math.floor(random() * THEME_IDS.length)];
}
