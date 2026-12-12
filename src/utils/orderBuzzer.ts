const BUZZER_MUTED_KEY = 'restaurant_order_buzzer_muted';
const BUZZER_DURATION_MS = 5000;

type AudioContextConstructor = typeof AudioContext;

let sharedAudioCtx: AudioContext | null = null;
let lastBuzzAt = 0;
let activeMasterGain: GainNode | null = null;
let activeOscillators: OscillatorNode[] = [];
let activeStopTimer: number | null = null;
let activeRinging = false;
const activeListeners = new Set<(ringing: boolean) => void>();

function notifyRingingState(ringing: boolean): void {
  activeRinging = ringing;
  activeListeners.forEach((cb) => cb(ringing));
}

export function isBuzzerRinging(): boolean {
  return activeRinging;
}

export function subscribeBuzzerRinging(cb: (ringing: boolean) => void): () => void {
  activeListeners.add(cb);
  cb(activeRinging);
  return () => {
    activeListeners.delete(cb);
  };
}

function getAudioContextConstructor(): AudioContextConstructor | null {
  if (typeof window === 'undefined') return null;
  const win = window as Window &
    typeof globalThis & { webkitAudioContext?: AudioContextConstructor };
  return win.AudioContext || win.webkitAudioContext || null;
}

function getOrCreateAudioContext(): AudioContext | null {
  const Ctx = getAudioContextConstructor();
  if (!Ctx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new Ctx();
  }
  return sharedAudioCtx;
}

export function isBuzzerMuted(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(BUZZER_MUTED_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setBuzzerMuted(muted: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(BUZZER_MUTED_KEY, muted ? 'true' : 'false');
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

export async function unlockBuzzerAudio(): Promise<boolean> {
  const ctx = getOrCreateAudioContext();
  if (!ctx) return false;
  if (ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch {
      return false;
    }
  }
  return ctx.state === 'running';
}

export function registerBuzzerGestureUnlock(): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => {
    void unlockBuzzerAudio();
  };
  const events: (keyof WindowEventMap)[] = ['pointerdown', 'touchstart', 'keydown', 'click'];
  events.forEach((evt) => window.addEventListener(evt, handler, { passive: true }));
  return () => {
    events.forEach((evt) => window.removeEventListener(evt, handler));
  };
}

export function stopOrderBuzzer(): void {
  if (activeStopTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(activeStopTimer);
    activeStopTimer = null;
  }

  activeOscillators.forEach((osc) => {
    try {
      osc.stop();
      osc.disconnect();
    } catch {
      // Oscillator may already have stopped
    }
  });
  activeOscillators = [];

  if (activeMasterGain) {
    try {
      activeMasterGain.disconnect();
    } catch {
      // Ignore disconnect errors
    }
    activeMasterGain = null;
  }

  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(0);
    } catch {
      // Ignore vibration errors
    }
  }

  if (activeRinging) {
    notifyRingingState(false);
  }
}

function scheduleLoudFiveSecondBuzzer(ctx: AudioContext): void {
  stopOrderBuzzer();

  const now = ctx.currentTime + 0.02;

  // Dynamics compressor acts as a loud limiter so the buzzer reaches maximum speaker volume cleanly
  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.setValueAtTime(-14, now);
  compressor.knee.setValueAtTime(6, now);
  compressor.ratio.setValueAtTime(12, now);
  compressor.attack.setValueAtTime(0.002, now);
  compressor.release.setValueAtTime(0.08, now);
  compressor.connect(ctx.destination);

  const masterGain = ctx.createGain();
  masterGain.gain.setValueAtTime(0.95, now);
  masterGain.connect(compressor);
  activeMasterGain = masterGain;

  // High-presence bandpass/lowpass shaping for maximum audibility on phone, tablet, and desktop speakers
  const toneFilter = ctx.createBiquadFilter();
  toneFilter.type = 'lowpass';
  toneFilter.frequency.setValueAtTime(4200, now);
  toneFilter.connect(masterGain);

  const createdOscs: OscillatorNode[] = [];

  // 10 urgent cycles x 0.50s = full 5.0 seconds loud kitchen POS buzzer
  const cycles = 10;
  for (let i = 0; i < cycles; i++) {
    const cycleStart = now + i * 0.5;

    const subPulses: { offset: number; duration: number; freqA: number; freqB: number }[] = [
      { offset: 0, duration: 0.19, freqA: 1046.5, freqB: 1567.98 },
      { offset: 0.21, duration: 0.19, freqA: 880, freqB: 1318.51 },
    ];

    subPulses.forEach((pulse) => {
      const startAt = cycleStart + pulse.offset;
      const stopAt = startAt + pulse.duration;

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.001, startAt);
      env.gain.exponentialRampToValueAtTime(0.9, startAt + 0.012);
      env.gain.setValueAtTime(0.85, stopAt - 0.02);
      env.gain.exponentialRampToValueAtTime(0.001, stopAt);
      env.connect(toneFilter);

      // Layered square + sawtooth waves create an unmistakable loud commercial kitchen buzzer timbre
      const oscA = ctx.createOscillator();
      oscA.type = 'square';
      oscA.frequency.setValueAtTime(pulse.freqA, startAt);

      const oscB = ctx.createOscillator();
      oscB.type = 'sawtooth';
      oscB.frequency.setValueAtTime(pulse.freqB, startAt);

      oscA.connect(env);
      oscB.connect(env);

      oscA.start(startAt);
      oscB.start(startAt);
      oscA.stop(stopAt + 0.015);
      oscB.stop(stopAt + 0.015);

      createdOscs.push(oscA, oscB);
    });
  }

  activeOscillators = createdOscs;
  notifyRingingState(true);

  if (typeof window !== 'undefined') {
    activeStopTimer = window.setTimeout(() => {
      stopOrderBuzzer();
    }, BUZZER_DURATION_MS + 100);
  }
}

export type BuzzerPlayResult = 'played' | 'muted' | 'blocked' | 'unsupported';

export async function playOrderBuzzer(options?: {
  force?: boolean;
}): Promise<BuzzerPlayResult> {
  if (!options?.force && isBuzzerMuted()) {
    return 'muted';
  }

  // Strong 5-second intermittent vibration pattern on supported mobile devices
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate([
        350, 150, 350, 150, 350, 150, 350, 150, 350, 150,
        350, 150, 350, 150, 350, 150, 350, 150, 350,
      ]);
    } catch {
      // Ignore vibration permission failures
    }
  }

  const ctx = getOrCreateAudioContext();
  if (!ctx) return 'unsupported';

  if (ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch {
      return 'blocked';
    }
  }

  if (ctx.state !== 'running') {
    return 'blocked';
  }

  const nowMs = Date.now();
  if (!options?.force && nowMs - lastBuzzAt < 800) {
    return 'played';
  }
  lastBuzzAt = nowMs;

  scheduleLoudFiveSecondBuzzer(ctx);
  return 'played';
}
