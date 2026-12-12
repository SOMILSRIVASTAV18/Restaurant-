const BUZZER_MUTED_KEY = 'restaurant_order_buzzer_muted';

type AudioContextConstructor = typeof AudioContext;

let sharedAudioCtx: AudioContext | null = null;
let lastBuzzAt = 0;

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

function scheduleBuzzerSequence(ctx: AudioContext): void {
  const now = ctx.currentTime + 0.02;

  // Lowpass filter keeps the buzzer crisp and audible without harshness
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(3400, now);
  filter.connect(ctx.destination);

  // 3 rapid kitchen POS buzzer bursts (dual-tone alert)
  const pulses: { start: number; duration: number; freqA: number; freqB: number }[] = [
    { start: 0, duration: 0.22, freqA: 880, freqB: 1174.66 },
    { start: 0.29, duration: 0.22, freqA: 783.99, freqB: 1046.5 },
    { start: 0.58, duration: 0.34, freqA: 987.77, freqB: 1318.51 },
  ];

  pulses.forEach((pulse) => {
    const startAt = now + pulse.start;
    const stopAt = startAt + pulse.duration;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.exponentialRampToValueAtTime(0.28, startAt + 0.018);
    gain.gain.setValueAtTime(0.26, stopAt - 0.045);
    gain.gain.exponentialRampToValueAtTime(0.0001, stopAt);
    gain.connect(filter);

    const oscA = ctx.createOscillator();
    oscA.type = 'sawtooth';
    oscA.frequency.setValueAtTime(pulse.freqA, startAt);

    const oscB = ctx.createOscillator();
    oscB.type = 'triangle';
    oscB.frequency.setValueAtTime(pulse.freqB, startAt);

    oscA.connect(gain);
    oscB.connect(gain);

    oscA.start(startAt);
    oscB.start(startAt);
    oscA.stop(stopAt + 0.02);
    oscB.stop(stopAt + 0.02);
  });
}

export type BuzzerPlayResult = 'played' | 'muted' | 'blocked' | 'unsupported';

export async function playOrderBuzzer(options?: {
  force?: boolean;
}): Promise<BuzzerPlayResult> {
  if (!options?.force && isBuzzerMuted()) {
    return 'muted';
  }

  // Vibrate on supported mobile / tablet devices as tactile reinforcement
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate([200, 90, 200, 90, 280]);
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
  if (!options?.force && nowMs - lastBuzzAt < 750) {
    return 'played';
  }
  lastBuzzAt = nowMs;

  scheduleBuzzerSequence(ctx);
  return 'played';
}
