const BUZZER_MUTED_KEY = 'restaurant_order_buzzer_muted';
const BUZZED_ORDER_IDS_KEY = 'restaurant_buzzed_order_ids';
const BUZZER_DURATION_MS = 5000;
const MAX_STORED_ORDER_IDS = 200;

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

function readBuzzedOrderIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(BUZZED_ORDER_IDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function hasOrderAlreadyBuzzed(orderId: string): boolean {
  return readBuzzedOrderIds().includes(orderId);
}

export function markOrdersAsBuzzed(orderIds: string[]): void {
  if (typeof window === 'undefined' || orderIds.length === 0) return;
  try {
    const existing = readBuzzedOrderIds();
    const merged = Array.from(new Set([...orderIds, ...existing])).slice(0, MAX_STORED_ORDER_IDS);
    window.localStorage.setItem(BUZZED_ORDER_IDS_KEY, JSON.stringify(merged));
  } catch {
    // Ignore storage errors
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

function scheduleSingleLoudFiveSecondRing(ctx: AudioContext): void {
  stopOrderBuzzer();

  const now = ctx.currentTime + 0.02;
  const durationSec = BUZZER_DURATION_MS / 1000;
  const stopAt = now + durationSec;

  // Dynamics compressor maximizes clean output volume without clipping
  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.setValueAtTime(-14, now);
  compressor.knee.setValueAtTime(6, now);
  compressor.ratio.setValueAtTime(12, now);
  compressor.attack.setValueAtTime(0.002, now);
  compressor.release.setValueAtTime(0.08, now);
  compressor.connect(ctx.destination);

  const masterGain = ctx.createGain();
  masterGain.gain.setValueAtTime(0.001, now);
  masterGain.gain.exponentialRampToValueAtTime(0.95, now + 0.03);
  masterGain.gain.setValueAtTime(0.92, stopAt - 0.35);
  masterGain.gain.exponentialRampToValueAtTime(0.001, stopAt);
  masterGain.connect(compressor);
  activeMasterGain = masterGain;

  const toneFilter = ctx.createBiquadFilter();
  toneFilter.type = 'lowpass';
  toneFilter.frequency.setValueAtTime(2800, now);
  toneFilter.connect(masterGain);

  // Single continuous 5-second loud buzzer ring (1 rich ring, not repeated loops)
  const oscA = ctx.createOscillator();
  oscA.type = 'sawtooth';
  oscA.frequency.setValueAtTime(523.25, now);

  const oscB = ctx.createOscillator();
  oscB.type = 'square';
  oscB.frequency.setValueAtTime(659.25, now);

  const oscC = ctx.createOscillator();
  oscC.type = 'triangle';
  oscC.frequency.setValueAtTime(1046.5, now);

  oscA.connect(toneFilter);
  oscB.connect(toneFilter);
  oscC.connect(toneFilter);

  oscA.start(now);
  oscB.start(now);
  oscC.start(now);

  oscA.stop(stopAt + 0.02);
  oscB.stop(stopAt + 0.02);
  oscC.stop(stopAt + 0.02);

  activeOscillators = [oscA, oscB, oscC];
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

  // Single continuous vibration pulse for mobile alert
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(1200);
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
  if (!options?.force && nowMs - lastBuzzAt < 1500) {
    return 'played';
  }
  lastBuzzAt = nowMs;

  scheduleSingleLoudFiveSecondRing(ctx);
  return 'played';
}
