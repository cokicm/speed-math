/*
 * Tiny procedural sound engine for the space version: WebAudio only,
 * no audio files. Sounds are synthesized from oscillators and filtered
 * white noise. The module is a no-op in environments without
 * AudioContext (old browsers, test runners).
 *
 * initSound() must be called from a user gesture (the "Započni" button
 * click) or later playback would be blocked by browser autoplay policies.
 */

const STORAGE_KEY = 'brza-matematika-sound';

let audioCtx = null;
let noiseBuffer = null;
let muted = false;

try {
    muted = window.localStorage.getItem(STORAGE_KEY) === '0';
} catch (error) {
    /* storage unavailable */
}

export function isMuted() {
    return muted;
}

export function setMuted(value) {
    muted = !!value;
    try {
        window.localStorage.setItem(STORAGE_KEY, muted ? '0' : '1');
    } catch (error) {
        /* storage unavailable */
    }
}

export function initSound() {
    try {
        if (typeof window === 'undefined') return;
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        if (!audioCtx) {
            audioCtx = new Ctx();
            const len = Math.floor(audioCtx.sampleRate * 1); // 1s of noise
            noiseBuffer = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
            const data = noiseBuffer.getChannelData(0);
            for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
        }
        if (audioCtx.state === 'suspended') audioCtx.resume();
    } catch (error) {
        /* audio unavailable */
    }
}

function ready() {
    return !muted && audioCtx && audioCtx.state === 'running';
}

function noise(dst) {
    const src = audioCtx.createBufferSource();
    src.buffer = noiseBuffer;
    src.loop = true;
    src.connect(dst);
    return src;
}

// Engine whoosh as the vehicle flies in
export function playWhoosh() {
    try {
        if (!ready()) return;
        const t0 = audioCtx.currentTime;
        const filter = audioCtx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.Q.value = 1.4;
        filter.frequency.setValueAtTime(220, t0);
        filter.frequency.exponentialRampToValueAtTime(850, t0 + 0.8);
        const gain = audioCtx.createGain();
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.exponentialRampToValueAtTime(0.16, t0 + 0.3);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 1);
        const src = noise(filter);
        filter.connect(gain).connect(audioCtx.destination);
        src.start(t0);
        src.stop(t0 + 1.05);
    } catch (error) {
        /* non-fatal */
    }
}

// Falling-bomb whistle; duration matches the bomb's fall time
export function playWhistle(duration = 0.5) {
    try {
        if (!ready()) return;
        const t0 = audioCtx.currentTime;
        const osc = audioCtx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(1100, t0);
        osc.frequency.exponentialRampToValueAtTime(320, t0 + duration);
        const gain = audioCtx.createGain();
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.exponentialRampToValueAtTime(0.09, t0 + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
        osc.connect(gain).connect(audioCtx.destination);
        osc.start(t0);
        osc.stop(t0 + duration + 0.05);
    } catch (error) {
        /* non-fatal */
    }
}

// Direct hit: low thump + noise burst
export function playBoom() {
    try {
        if (!ready()) return;
        const t0 = audioCtx.currentTime;

        const osc = audioCtx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(95, t0);
        osc.frequency.exponentialRampToValueAtTime(35, t0 + 0.4);
        const thump = audioCtx.createGain();
        thump.gain.setValueAtTime(0.5, t0);
        thump.gain.exponentialRampToValueAtTime(0.001, t0 + 0.45);
        osc.connect(thump).connect(audioCtx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.5);

        const filter = audioCtx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 500;
        const gain = audioCtx.createGain();
        gain.gain.setValueAtTime(0.35, t0);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.6);
        const src = noise(filter);
        filter.connect(gain).connect(audioCtx.destination);
        src.start(t0);
        src.stop(t0 + 0.65);
    } catch (error) {
        /* non-fatal */
    }
}

// The bomb misses with a muffled thud
export function playDud() {
    try {
        if (!ready()) return;
        const t0 = audioCtx.currentTime;
        const filter = audioCtx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 240;
        const gain = audioCtx.createGain();
        gain.gain.setValueAtTime(0.18, t0);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.3);
        const src = noise(filter);
        filter.connect(gain).connect(audioCtx.destination);
        src.start(t0);
        src.stop(t0 + 0.35);
    } catch (error) {
        /* non-fatal */
    }
}

// Water splash (fire/garden themes)
export function playSplash() {
    try {
        if (!ready()) return;
        const t0 = audioCtx.currentTime;
        const filter = audioCtx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.Q.value = 1;
        filter.frequency.setValueAtTime(900, t0);
        filter.frequency.exponentialRampToValueAtTime(300, t0 + 0.25);
        const gain = audioCtx.createGain();
        gain.gain.setValueAtTime(0.25, t0);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.3);
        const src = noise(filter);
        filter.connect(gain).connect(audioCtx.destination);
        src.start(t0);
        src.stop(t0 + 0.35);
    } catch (error) {
        /* non-fatal */
    }
}

// Short snap/click (rocket part locks into place)
export function playClick() {
    try {
        if (!ready()) return;
        const t0 = audioCtx.currentTime;
        const osc = audioCtx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(900, t0);
        osc.frequency.exponentialRampToValueAtTime(500, t0 + 0.07);
        const gain = audioCtx.createGain();
        gain.gain.setValueAtTime(0.15, t0);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.09);
        osc.connect(gain).connect(audioCtx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.1);
    } catch (error) {
        /* non-fatal */
    }
}

// Little ascending chime for the rescue/growth finales
export function playSuccess() {
    try {
        if (!ready()) return;
        const t0 = audioCtx.currentTime;
        [[523.25, 0], [659.25, 0.12], [783.99, 0.24]].forEach(([freq, off]) => {
            const osc = audioCtx.createOscillator();
            osc.type = 'sine';
            osc.frequency.value = freq;
            const g = audioCtx.createGain();
            g.gain.setValueAtTime(0.0001, t0 + off);
            g.gain.exponentialRampToValueAtTime(0.14, t0 + off + 0.02);
            g.gain.exponentialRampToValueAtTime(0.0001, t0 + off + 0.35);
            osc.connect(g).connect(audioCtx.destination);
            osc.start(t0 + off);
            osc.stop(t0 + off + 0.4);
        });
    } catch (error) {
        /* non-fatal */
    }
}

// Fortress collapse: long low rumble with delayed thumps
export function playCollapse() {
    try {
        if (!ready()) return;
        const t0 = audioCtx.currentTime;

        const filter = audioCtx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 130;
        const gain = audioCtx.createGain();
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.exponentialRampToValueAtTime(0.4, t0 + 0.15);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.5);
        const src = noise(filter);
        filter.connect(gain).connect(audioCtx.destination);
        src.start(t0);
        src.stop(t0 + 1.6);

        [0.2, 0.55, 0.9].forEach((delay, i) => {
            const osc = audioCtx.createOscillator();
            osc.type = 'sine';
            osc.frequency.value = 70 - i * 8;
            const g = audioCtx.createGain();
            g.gain.setValueAtTime(0.3, t0 + delay);
            g.gain.exponentialRampToValueAtTime(0.001, t0 + delay + 0.3);
            osc.connect(g).connect(audioCtx.destination);
            osc.start(t0 + delay);
            osc.stop(t0 + delay + 0.35);
        });
    } catch (error) {
        /* non-fatal */
    }
}
