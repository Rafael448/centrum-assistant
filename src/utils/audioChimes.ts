let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (sharedAudioCtx) return sharedAudioCtx;

  const win = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  const Ctor = win.AudioContext ?? win.webkitAudioContext;
  if (!Ctor) return null;

  try {
    sharedAudioCtx = new Ctor();
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

/**
 * Safely initializes and resumes the Web Audio API context on the initial user gesture.
 */
export function unlockAudioContext(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {
      // Ignore autoplay resume errors gracefully
    });
  }
}

function playTwoToneChime(
  startFreq: number,
  endFreq: number,
  waveform: OscillatorType = 'sine'
): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const trigger = () => {
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const subOsc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = waveform;
      subOsc.type = 'triangle';

      osc.frequency.setValueAtTime(startFreq, now);
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.14);

      subOsc.frequency.setValueAtTime(startFreq * 1.5, now);
      subOsc.frequency.exponentialRampToValueAtTime(endFreq * 1.5, now + 0.14);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.04, now + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.19);

      osc.connect(gain);
      subOsc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      subOsc.start(now);
      osc.stop(now + 0.2);
      subOsc.stop(now + 0.2);
    } catch {
      // Ignore transient audio scheduling errors
    }
  };

  if (ctx.state === 'suspended') {
    void ctx.resume().then(trigger).catch(() => {});
  } else {
    trigger();
  }
}

/**
 * Subtle rising futuristic chime played when waking up on "centrum".
 */
export function playWakeChime(): void {
  playTwoToneChime(523.25, 783.99, 'sine');
}

/**
 * Subtle descending chime played when returning to standby on "encerre".
 */
export function playDeactivateChime(): void {
  playTwoToneChime(659.25, 440, 'sine');
}
