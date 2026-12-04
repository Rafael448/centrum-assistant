import { useMemo } from 'react';
import { Mic, MicOff, Volume2 } from 'lucide-react';
import { ParticleCanvas } from './components/ParticleCanvas';
import { useCentrumVoice } from './hooks/useCentrumVoice';
import { DEFAULT_CONFIG, SimulationConfig } from './types/particle';

const IDLE_SPEED = 0.2;
const LISTENING_SPEED = 1.2;
const THINKING_SPEED = 3.0;
const SPEAKING_SPEED = 1.5;

export default function App() {
  const {
    voiceState,
    isThinking,
    statusLabel,
    lastHeardWord,
    networkPaused,
    errorMessage,
    voiceSignalRef,
    unlockMicrophone,
    retryRecognition,
  } = useCentrumVoice();

  const rotationSpeed = useMemo(() => {
    if (isThinking) return THINKING_SPEED;
    if (voiceState === 'SPEAKING') return SPEAKING_SPEED;
    if (voiceState === 'ACTIVE_LISTENING') return LISTENING_SPEED;
    return IDLE_SPEED;
  }, [isThinking, voiceState]);

  const particleConfig: SimulationConfig = useMemo(
    () => ({
      ...DEFAULT_CONFIG,
      palette: 'glacier',
      particleCount: 1000,
      rotationSpeed,
    }),
    [rotationSpeed]
  );

  const isLocked = voiceState === 'IDLE_LOCKED';
  const canTapAction = isLocked || networkPaused;

  const handleTapAction = () => {
    if (isLocked) {
      void unlockMicrophone();
    } else if (networkPaused) {
      retryRecognition();
    }
  };

  return (
    <div
      onClick={canTapAction ? handleTapAction : undefined}
      role={canTapAction ? 'button' : undefined}
      tabIndex={canTapAction ? 0 : undefined}
      aria-label={canTapAction ? statusLabel : undefined}
      onKeyDown={
        canTapAction
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleTapAction();
              }
            }
          : undefined
      }
      className={`relative h-screen w-screen overflow-hidden bg-[#020308] text-zinc-100 select-none ${
        canTapAction ? 'cursor-pointer focus-visible:outline-none' : 'cursor-default'
      }`}
    >
      {/* Preserved centered Glacier Blue 1000-point autonomous particle sculpture in deep space */}
      <ParticleCanvas
        config={particleConfig}
        scatterTrigger={0}
        voiceSignalRef={voiceSignalRef}
        voiceState={voiceState}
        isThinking={isThinking}
      />

      {/* Minimal top header */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-center justify-between gap-8 px-6 py-5 sm:px-8">
        <span className="font-display text-xl font-medium tracking-tight text-zinc-100 whitespace-nowrap shrink-0">
          Centrum
        </span>
      </header>

      {/* Minimalist visual status indicator (no text inputs or manual submission) */}
      <div className="pointer-events-none fixed inset-x-0 bottom-8 z-20 flex flex-col items-center justify-center px-6 text-center">
        <div
          aria-live="polite"
          className="inline-flex items-center gap-2.5 text-sm font-medium tracking-tight text-zinc-200"
        >
          {(voiceState === 'IDLE_LOCKED' || networkPaused) && (
            <MicOff
              className={`h-4 w-4 shrink-0 ${
                networkPaused ? 'text-rose-300' : 'text-zinc-400'
              }`}
              aria-hidden="true"
            />
          )}
          {!networkPaused &&
            (voiceState === 'STANDBY' || voiceState === 'ACTIVE_LISTENING') && (
              <Mic
                className={`h-4 w-4 shrink-0 ${
                  voiceState === 'ACTIVE_LISTENING'
                    ? 'text-sky-400'
                    : 'text-zinc-400'
                }`}
                aria-hidden="true"
              />
            )}
          {!networkPaused && voiceState === 'SPEAKING' && (
            <Volume2 className="h-4 w-4 text-sky-400 shrink-0" aria-hidden="true" />
          )}
          <span>{statusLabel}</span>
        </div>

        {(voiceState === 'STANDBY' || voiceState === 'ACTIVE_LISTENING') &&
          lastHeardWord && (
            <p className="mt-1.5 text-xs text-zinc-400/85">
              Última palavra: <span className="text-zinc-200">{lastHeardWord}</span>
            </p>
          )}

        {errorMessage && (
          <p className="mt-1.5 max-w-md text-xs text-rose-300/90">
            {errorMessage}
          </p>
        )}
      </div>
    </div>
  );
}
