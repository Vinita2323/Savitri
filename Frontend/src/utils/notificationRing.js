/**
 * The notification ring used across the apps: the same sound a captain hears for a new delivery request.
 *
 * Browsers only play sound after the person has interacted with the page, so the first click / tap / key press
 * "unlocks" audio for the rest of the visit. A ring refused before that is kept and played at that first interaction.
 */
export const RING_SRC = '/DeliveryAppRing.mpeg';

// Events a browser accepts as "the person used the page". On phones that is the end of a tap, not the start of it.
const GESTURES = ['pointerup', 'touchend', 'click', 'keydown'];

let audio = null;
let stopTimer = null;
let stopAt = 0;
let armed = false; // waiting for an interaction
let unlocked = false;
let priming = false; // the silent play that unlocks audio is in progress
let pending = null; // a ring the browser refused, to be played at the next interaction

const chime = () => {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    [0, 0.35].forEach((at) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(659.25, ctx.currentTime + at);
      gain.gain.setValueAtTime(0.25, ctx.currentTime + at);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + at + 0.3);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + at);
      osc.stop(ctx.currentTime + at + 0.3);
    });
  } catch { /* no audio on this device */ }
};

const getAudio = () => {
  if (!audio) {
    audio = new Audio(RING_SRC);
    audio.preload = 'auto';
  }
  return audio;
};

const disarm = () => {
  armed = false;
  GESTURES.forEach((e) => window.removeEventListener(e, onGesture, true));
};

function onGesture() {
  if (pending) {
    const next = pending;
    pending = null;
    unlocked = true;
    disarm();
    playRing(next);
    return;
  }
  if (priming) return;
  try {
    const a = getAudio();
    if (!a.paused) { unlocked = true; disarm(); return; } // already ringing
    priming = true;
    a.muted = true;
    a.play()
      .then(() => {
        unlocked = true;
        disarm();
        if (!priming) return; // a real ring started meanwhile: leave it playing
        priming = false;
        a.pause();
        a.currentTime = 0;
        a.muted = false;
      })
      .catch(() => { priming = false; a.muted = false; }); // not accepted yet: try again at the next interaction
  } catch { priming = false; }
}

const arm = () => {
  if (armed || typeof window === 'undefined') return;
  armed = true;
  GESTURES.forEach((e) => window.addEventListener(e, onGesture, true));
};

/** Call when a screen that may ring opens: the first user interaction prepares the ring so it can play later. */
export const unlockRingOnFirstInteraction = () => {
  if (!unlocked) arm();
};

export const isRinging = () => Boolean(audio && !audio.paused && !audio.muted);

const scheduleStop = (maxMs) => {
  clearTimeout(stopTimer);
  stopAt = Date.now() + maxMs;
  stopTimer = setTimeout(stopRing, maxMs);
};

/**
 * Plays the ring, repeating it until stopRing() or until maxMs has passed. While it is already ringing it is not
 * restarted; it only keeps going longer if this call asks for more time.
 */
export function playRing({ maxMs = 30000 } = {}) {
  if (typeof window === 'undefined') return;
  if (isRinging()) {
    if (Date.now() + maxMs > stopAt) scheduleStop(maxMs);
    return;
  }
  try {
    const a = getAudio();
    priming = false;
    a.muted = false;
    a.loop = true;
    a.currentTime = 0;
    const p = a.play();
    if (p && p.catch) {
      p.catch((err) => {
        if (err?.name === 'AbortError') return; // stopped before it started
        if (err?.name === 'NotAllowedError') { // nobody has touched the page yet
          pending = { maxMs: Math.max(maxMs, pending?.maxMs || 0) };
          unlocked = false;
          arm();
          return;
        }
        chime();
      });
    }
  } catch {
    chime();
  }
  scheduleStop(maxMs);
}

export function stopRing() {
  clearTimeout(stopTimer);
  stopTimer = null;
  stopAt = 0;
  pending = null;
  if (!audio) return;
  try {
    audio.pause();
    audio.loop = false;
    audio.currentTime = 0;
  } catch { /* ignore */ }
}
