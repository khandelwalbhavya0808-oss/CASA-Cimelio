/**
 * Casa Cimelio — Subtle Web Audio API Atelier Sound Engine
 *
 * Synthesizes restrained, tactile cues strictly on-device with zero external audio files:
 *  - Tailor's brass shears snip (synchronized to the intro cut at 2.55s)
 *  - Soft woven fabric rustle (Cloth Library bolt transitions, composition filter, weave zoom)
 *  - Gentle warm brass chime (item added to bespoke bag)
 *
 * Respects user preference persisted in localStorage and browser autoplay restrictions.
 */

import { useEffect, useState } from 'react';

const SOUND_STORAGE_KEY = 'cc_atelier_sound_enabled';

type SoundListener = (enabled: boolean) => void;

const listeners = new Set<SoundListener>();
let soundEnabledState: boolean = readInitialPreference();

let audioCtx: AudioContext | null = null;
let pinkNoiseBuffer: AudioBuffer | null = null;
let lastRustleTimeMs = 0;
let lastChimeTimeMs = 0;
let lastSnipTimeMs = 0;
let unlockBound = false;

function readInitialPreference(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(SOUND_STORAGE_KEY);
    if (raw === '0') return false;
    if (raw === '1') return true;
    return true;
  } catch {
    return true;
  }
}

export function isAtelierSoundEnabled(): boolean {
  return soundEnabledState;
}

export function setAtelierSoundEnabled(enabled: boolean): void {
  if (soundEnabledState === enabled) return;
  soundEnabledState = enabled;
  try {
    window.localStorage.setItem(SOUND_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore storage failures in restricted contexts
  }
  listeners.forEach((cb) => cb(enabled));
}

export function toggleAtelierSound(): boolean {
  const next = !soundEnabledState;
  setAtelierSoundEnabled(next);
  if (next) {
    unlockAtelierAudio();
    playToggleConfirmation();
  }
  return next;
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (audioCtx) return audioCtx;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  try {
    audioCtx = new Ctx();
    return audioCtx;
  } catch {
    return null;
  }
}

/**
 * Lazily unlocks / resumes the AudioContext on the first user gesture
 * so later cues (like the intro shears snip) play effortlessly.
 */
export function unlockAtelierAudio(): void {
  if (typeof window === 'undefined') return;
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {
      // Autoplay blocked until explicit user interaction — fail silently
    });
  }
}

export function bindAtelierAudioUnlock(): void {
  if (typeof window === 'undefined' || unlockBound) return;
  unlockBound = true;
  const onGesture = () => {
    if (!soundEnabledState) return;
    unlockAtelierAudio();
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'running') {
      window.removeEventListener('pointerdown', onGesture);
      window.removeEventListener('keydown', onGesture);
      window.removeEventListener('touchstart', onGesture);
      unlockBound = false;
    }
  };
  window.addEventListener('pointerdown', onGesture, { passive: true });
  window.addEventListener('keydown', onGesture, { passive: true });
  window.addEventListener('touchstart', onGesture, { passive: true });
}

function getSoftNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (pinkNoiseBuffer && pinkNoiseBuffer.sampleRate === ctx.sampleRate) {
    return pinkNoiseBuffer;
  }
  const duration = 1.1;
  const length = Math.floor(ctx.sampleRate * duration);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);

  // Paul Kellet's soft pink-noise filter for warm, organic fiber texture (no harsh hiss)
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.96900 * b2 + white * 0.1538520;
    b3 = 0.86650 * b3 + white * 0.3104856;
    b4 = 0.55000 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.0168980;
    const sample = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
    b6 = white * 0.115926;
    data[i] = Math.max(-1, Math.min(1, sample));
  }

  pinkNoiseBuffer = buffer;
  return buffer;
}

function getReadyContext(): AudioContext | null {
  if (!soundEnabledState) return null;
  const ctx = getAudioContext();
  if (!ctx) return null;
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
  if (ctx.state !== 'running') {
    return null;
  }
  return ctx;
}

/**
 * Tiny soft confirmation note played only when the patron explicitly enables sound.
 */
function playToggleConfirmation(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  const fire = () => {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(784, now); // G5
    osc.frequency.exponentialRampToValueAtTime(987.77, now + 0.04); // soft lift to B5
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.032, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.24);
  };
  if (ctx.state === 'suspended') {
    ctx.resume().then(fire).catch(() => {});
  } else if (ctx.state === 'running') {
    fire();
  }
}

/**
 * Synthesizes a crisp, understated forged-brass tailor's shears snip cutting cotton thread.
 */
export function playScissorsSnip(): void {
  const nowMs = performance.now();
  if (nowMs - lastSnipTimeMs < 180) return;
  const ctx = getReadyContext();
  if (!ctx) return;
  lastSnipTimeMs = nowMs;

  const now = ctx.currentTime;
  const noiseBuf = getSoftNoiseBuffer(ctx);

  // 1. Brief blade-edge slide whisper right into the cut
  const slideSrc = ctx.createBufferSource();
  slideSrc.buffer = noiseBuf;
  const slideFilter = ctx.createBiquadFilter();
  slideFilter.type = 'bandpass';
  slideFilter.frequency.setValueAtTime(2100, now);
  slideFilter.frequency.exponentialRampToValueAtTime(5200, now + 0.048);
  slideFilter.Q.setValueAtTime(2.6, now);

  const slideGain = ctx.createGain();
  slideGain.gain.setValueAtTime(0.0001, now);
  slideGain.gain.linearRampToValueAtTime(0.075, now + 0.012);
  slideGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.068);

  slideSrc.connect(slideFilter);
  slideFilter.connect(slideGain);
  slideGain.connect(ctx.destination);
  slideSrc.start(now, Math.random() * 0.3, 0.09);

  // 2. Crisp thread-part transient click
  const cutSrc = ctx.createBufferSource();
  cutSrc.buffer = noiseBuf;
  const cutFilter = ctx.createBiquadFilter();
  cutFilter.type = 'highpass';
  cutFilter.frequency.setValueAtTime(4800, now + 0.022);
  cutFilter.Q.setValueAtTime(1.4, now + 0.022);

  const cutGain = ctx.createGain();
  cutGain.gain.setValueAtTime(0.0001, now + 0.02);
  cutGain.gain.linearRampToValueAtTime(0.11, now + 0.026);
  cutGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);

  cutSrc.connect(cutFilter);
  cutFilter.connect(cutGain);
  cutGain.connect(ctx.destination);
  cutSrc.start(now + 0.02, Math.random() * 0.25, 0.06);

  // 3. Restrained metallic brass-blade harmonic ring (two damped partials)
  const partials: [number, number, number][] = [
    [2960, 0.022, 0.065],
    [4680, 0.014, 0.05],
    [1640, 0.012, 0.042],
  ];
  for (const [freq, peak, dur] of partials) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now + 0.024);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.94, now + 0.024 + dur);

    g.gain.setValueAtTime(0.0001, now + 0.023);
    g.gain.linearRampToValueAtTime(peak, now + 0.027);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.024 + dur);

    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now + 0.023);
    osc.stop(now + 0.03 + dur);
  }
}

export type FabricRustleVariant = 'cloth' | 'filter' | 'light';

/**
 * Synthesizes soft woven fabric rustling using dual swept bandpass noise layers.
 * Cooldown-guarded so continuous scrolling stays silky and never noisy.
 */
export function playFabricRustle(variant: FabricRustleVariant = 'cloth'): void {
  const nowMs = performance.now();
  const minGap = variant === 'cloth' ? 240 : 180;
  if (nowMs - lastRustleTimeMs < minGap) return;
  const ctx = getReadyContext();
  if (!ctx) return;
  lastRustleTimeMs = nowMs;

  const now = ctx.currentTime;
  const noiseBuf = getSoftNoiseBuffer(ctx);
  const startOffset = Math.random() * 0.5;

  const config =
    variant === 'light'
      ? { dur: 0.16, peak: 0.032, f0: 1050, f1: 2150, f2: 1280, q: 1.15 }
      : variant === 'filter'
        ? { dur: 0.18, peak: 0.042, f0: 760, f1: 1680, f2: 980, q: 1.35 }
        : { dur: 0.25, peak: 0.052, f0: 560, f1: 1380, f2: 740, q: 1.25 };

  // Primary weft brush layer
  const srcA = ctx.createBufferSource();
  srcA.buffer = noiseBuf;
  const filterA = ctx.createBiquadFilter();
  filterA.type = 'bandpass';
  filterA.frequency.setValueAtTime(config.f0, now);
  filterA.frequency.exponentialRampToValueAtTime(config.f1, now + config.dur * 0.42);
  filterA.frequency.exponentialRampToValueAtTime(config.f2, now + config.dur);
  filterA.Q.setValueAtTime(config.q, now);

  const gainA = ctx.createGain();
  gainA.gain.setValueAtTime(0.0001, now);
  gainA.gain.linearRampToValueAtTime(config.peak, now + config.dur * 0.24);
  gainA.gain.exponentialRampToValueAtTime(0.0001, now + config.dur);

  srcA.connect(filterA);
  filterA.connect(gainA);
  gainA.connect(ctx.destination);
  srcA.start(now, startOffset, config.dur + 0.04);

  // Subtle delayed upper-fiber silk shimmer layer
  const delay = 0.028;
  const srcB = ctx.createBufferSource();
  srcB.buffer = noiseBuf;
  const filterB = ctx.createBiquadFilter();
  filterB.type = 'bandpass';
  filterB.frequency.setValueAtTime(config.f1 * 1.45, now + delay);
  filterB.frequency.exponentialRampToValueAtTime(config.f2 * 1.85, now + config.dur);
  filterB.Q.setValueAtTime(0.95, now + delay);

  const gainB = ctx.createGain();
  gainB.gain.setValueAtTime(0.0001, now + delay);
  gainB.gain.linearRampToValueAtTime(config.peak * 0.55, now + delay + config.dur * 0.25);
  gainB.gain.exponentialRampToValueAtTime(0.0001, now + config.dur);

  srcB.connect(filterB);
  filterB.connect(gainB);
  gainB.connect(ctx.destination);
  srcB.start(now + delay, (startOffset + 0.31) % 0.7, config.dur + 0.04);
}

/**
 * Synthesizes a warm, understated atelier brass chime when an item is added to the bespoke bag.
 */
export function playBagChime(): void {
  const nowMs = performance.now();
  if (nowMs - lastChimeTimeMs < 200) return;
  const ctx = getReadyContext();
  if (!ctx) return;
  lastChimeTimeMs = nowMs;

  const now = ctx.currentTime;

  // Warm master low-pass to keep the chime intimate and velvet-rounded
  const warmth = ctx.createBiquadFilter();
  warmth.type = 'lowpass';
  warmth.frequency.setValueAtTime(3400, now);
  warmth.connect(ctx.destination);

  // Intimate two-note ascending fifth dyad (E5 -> B5) with whisper octave sheen (E6)
  const notes: { freq: number; delay: number; gain: number; decay: number; type: OscillatorType }[] = [
    { freq: 659.25, delay: 0, gain: 0.055, decay: 0.62, type: 'sine' },
    { freq: 1318.51, delay: 0.005, gain: 0.015, decay: 0.38, type: 'triangle' },
    { freq: 987.77, delay: 0.068, gain: 0.046, decay: 0.72, type: 'sine' },
    { freq: 1975.53, delay: 0.072, gain: 0.009, decay: 0.36, type: 'sine' },
  ];

  for (const n of notes) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = n.type;
    osc.frequency.setValueAtTime(n.freq, now + n.delay);

    g.gain.setValueAtTime(0.0001, now + n.delay);
    g.gain.linearRampToValueAtTime(n.gain, now + n.delay + 0.009);
    g.gain.exponentialRampToValueAtTime(0.0001, now + n.delay + n.decay);

    osc.connect(g);
    g.connect(warmth);
    osc.start(now + n.delay);
    osc.stop(now + n.delay + n.decay + 0.03);
  }
}

/**
 * Shared React hook keeping all sound toggle controls synchronized across Navbar and LoadingCurtain.
 */
export function useAtelierSound(): {
  soundEnabled: boolean;
  toggleSound: () => void;
  setSoundEnabled: (enabled: boolean) => void;
} {
  const [soundEnabled, setEnabled] = useState<boolean>(() => isAtelierSoundEnabled());

  useEffect(() => {
    bindAtelierAudioUnlock();
    const handleChange = (next: boolean) => setEnabled(next);
    listeners.add(handleChange);
    // Sync in case localStorage changed before mount
    setEnabled(isAtelierSoundEnabled());
    return () => {
      listeners.delete(handleChange);
    };
  }, []);

  return {
    soundEnabled,
    toggleSound: toggleAtelierSound,
    setSoundEnabled: setAtelierSoundEnabled,
  };
}
