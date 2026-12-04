import { useCallback, useEffect, useRef, useState } from 'react';
import { VoiceSignal } from '../types/particle';
import {
  addMemoryCorrection,
  appendUserMemories,
  buildMemorySummarySpokenText,
  clearUserMemories,
  detectImplicitCorrection,
  formatWakeGreetingSpokenText,
  getCustomGreeting,
  loadUserMemories,
  setCustomGreeting,
} from '../utils/memory';
import {
  matchesDeactivationCommand,
  matchesWakeWord,
} from '../utils/textNormalization';
import {
  buildLimitationsSpokenResponse,
  matchesLimitationsQuestion,
} from '../utils/limitationsAssistant';
import {
  playDeactivateChime,
  playWakeChime,
  unlockAudioContext,
} from '../utils/audioChimes';
import {
  adjustVoiceRate,
  adjustVoiceVolume,
  describeVoiceStatus,
  detectLocalVoiceCommand,
  loadVoiceSettings,
  VoiceSettings,
} from '../utils/voiceCommands';

export type VoiceState =
  | 'IDLE_LOCKED'
  | 'STANDBY'
  | 'ACTIVE_LISTENING'
  | 'SPEAKING';

interface ChatTurn {
  role: 'user' | 'model';
  text: string;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

const SILENCE_DEBOUNCE_MS = 1300;
const INTERIM_DEACTIVATE_CONFIRM_MS = 250;
const RECOGNITION_RESTART_DELAY_MS = 150;
const GEMINI_REQUEST_TIMEOUT_MS = 18000;
const NETWORK_BACKOFF_DELAYS_MS = [1000, 2000, 4000] as const;
const MAX_CONSECUTIVE_NETWORK_ERRORS = 4;

function extractLastWord(text: string): string | null {
  const words = text.trim().split(/\s+/).filter(Boolean);
  return words.length > 0 ? words[words.length - 1] : null;
}

function getSpeechRecognitionCtor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

function pickPortugueseVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return null;
  }
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;

  const ptBrVoices = voices.filter((v) =>
    v.lang.toLowerCase().startsWith('pt-br')
  );
  const preferredPtBr = ptBrVoices.find((v) =>
    /google|natural|neural|francisca|antonio|luciana|felipe/i.test(v.name)
  );
  if (preferredPtBr) return preferredPtBr;
  if (ptBrVoices.length > 0) return ptBrVoices[0];

  const anyPt = voices.find((v) => v.lang.toLowerCase().startsWith('pt'));
  return anyPt ?? null;
}

export function getStatusLabel(state: VoiceState, isThinking: boolean): string {
  switch (state) {
    case 'IDLE_LOCKED':
      return 'Aguardando ativação (toque uma vez para liberar o microfone)';
    case 'STANDBY':
      return "Em espera (diga 'Centrum' para ativar)";
    case 'ACTIVE_LISTENING':
      return isThinking ? 'Pensando...' : 'Ouvindo...';
    case 'SPEAKING':
      return 'Falando...';
  }
}

export function useCentrumVoice() {
  const [voiceState, setVoiceState] = useState<VoiceState>('IDLE_LOCKED');
  const [isThinking, setIsThinking] = useState<boolean>(false);
  const [lastHeardWord, setLastHeardWord] = useState<string | null>(null);
  const [networkPaused, setNetworkPaused] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const stateRef = useRef<VoiceState>('IDLE_LOCKED');
  const isThinkingRef = useRef<boolean>(false);
  const disposedRef = useRef<boolean>(false);
  const awaitingGreetingPreferenceRef = useRef<boolean>(false);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const recognitionRunningRef = useRef<boolean>(false);
  const stopWaitersRef = useRef<Array<() => void>>([]);

  const consecutiveNetworkErrorsRef = useRef<number>(0);
  const lastErrorWasNetworkRef = useRef<boolean>(false);
  const pendingNetworkDelayMsRef = useRef<number>(RECOGNITION_RESTART_DELAY_MS);
  const networkPausedRef = useRef<boolean>(false);

  const finalTranscriptRef = useRef<string>('');
  const latestInterimRef = useRef<string>('');
  const lastFinalizedIndexRef = useRef<number>(-1);

  const silenceTimerRef = useRef<number | null>(null);
  const deactivateTimerRef = useRef<number | null>(null);
  const restartTimerRef = useRef<number | null>(null);

  const activeUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const speechWatchdogRef = useRef<number | null>(null);
  const speakGenerationRef = useRef<number>(0);

  const activeRequestAbortRef = useRef<AbortController | null>(null);
  const requestEpochRef = useRef<number>(0);

  const voiceSignalRef = useRef<VoiceSignal>({
    speaking: false,
    pulse: 0,
    hasBoundary: false,
    lastBoundaryAt: 0,
    startedAt: 0,
    text: '',
  });

  const historyRef = useRef<ChatTurn[]>([]);
  const voiceSettingsRef = useRef<VoiceSettings>(loadVoiceSettings());
  const lastAssistantReplyRef = useRef<string | null>(null);

  const updateVoiceState = useCallback((next: VoiceState) => {
    stateRef.current = next;
    setVoiceState(next);
  }, []);

  const updateThinking = useCallback((next: boolean) => {
    isThinkingRef.current = next;
    setIsThinking(next);
  }, []);

  const clearTimers = useCallback(() => {
    if (silenceTimerRef.current !== null) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
    if (deactivateTimerRef.current !== null) {
      window.clearTimeout(deactivateTimerRef.current);
      deactivateTimerRef.current = null;
    }
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
  }, []);

  const resolveStopWaiters = useCallback(() => {
    const waiters = stopWaitersRef.current.splice(0);
    for (const resolve of waiters) {
      resolve();
    }
  }, []);

  const stopRecognitionAndWait = useCallback((): Promise<void> => {
    clearTimers();
    const rec = recognitionRef.current;
    if (!rec || !recognitionRunningRef.current) {
      return Promise.resolve();
    }

    return new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        resolve();
      };

      stopWaitersRef.current.push(finish);
      try {
        rec.stop();
      } catch {
        recognitionRunningRef.current = false;
        finish();
        return;
      }

      window.setTimeout(finish, 300);
    });
  }, [clearTimers]);

  const startRecognitionRef = useRef<() => void>(() => {});
  const sendToGeminiRef = useRef<(transcript: string) => void>(() => {});

  const speakAndTransition = useCallback(
    async (
      text: string,
      nextState: 'ACTIVE_LISTENING' | 'STANDBY',
      options?: { chime?: 'wake' | 'sleep'; recordAsLastReply?: boolean }
    ): Promise<void> => {
      const mySpeakGen = ++speakGenerationRef.current;

      if (options?.recordAsLastReply && text.trim()) {
        lastAssistantReplyRef.current = text.trim();
      }

      // Clear any previous speech watchdog
      if (speechWatchdogRef.current !== null) {
        window.clearTimeout(speechWatchdogRef.current);
        speechWatchdogRef.current = null;
      }

      // Transition to SPEAKING BEFORE stopping recognition so onend never restarts
      finalTranscriptRef.current = '';
      latestInterimRef.current = '';
      updateThinking(false);
      updateVoiceState('SPEAKING');

      // Stop microphone recognition completely before speaking to prevent echo
      await stopRecognitionAndWait();
      if (disposedRef.current || speakGenerationRef.current !== mySpeakGen) {
        return;
      }

      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        if (options?.chime === 'wake') playWakeChime();
        else if (options?.chime === 'sleep') playDeactivateChime();
        updateVoiceState(nextState);
        startRecognitionRef.current();
        return;
      }

      const synth = window.speechSynthesis;
      const shouldCancelFirst = synth.speaking || synth.pending;
      if (shouldCancelFirst) {
        synth.cancel();
      }

      const startSpeaking = () => {
        if (disposedRef.current || speakGenerationRef.current !== mySpeakGen) {
          return;
        }

        if (options?.chime === 'wake') {
          playWakeChime();
        } else if (options?.chime === 'sleep') {
          playDeactivateChime();
        }

        const currentSettings = voiceSettingsRef.current;
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = 'pt-BR';
        utterance.rate = currentSettings.rate;
        utterance.pitch = currentSettings.pitch;
        utterance.volume = currentSettings.volume;

        const voice = pickPortugueseVoice();
        if (voice) {
          utterance.voice = voice;
        }

        let settled = false;
        const completeTurn = () => {
          if (settled) return;
          settled = true;

          voiceSignalRef.current.speaking = false;
          voiceSignalRef.current.pulse = 0;

          if (speechWatchdogRef.current !== null) {
            window.clearTimeout(speechWatchdogRef.current);
            speechWatchdogRef.current = null;
          }
          activeUtteranceRef.current = null;

          if (disposedRef.current || speakGenerationRef.current !== mySpeakGen) {
            return;
          }
          finalTranscriptRef.current = '';
          latestInterimRef.current = '';
          updateThinking(false);
          updateVoiceState(nextState);
          startRecognitionRef.current();
        };

        utterance.onstart = () => {
          if (speakGenerationRef.current !== mySpeakGen) return;
          const now = performance.now();
          voiceSignalRef.current = {
            speaking: true,
            pulse: 0.78,
            hasBoundary: false,
            lastBoundaryAt: now,
            startedAt: now,
            text,
          };
        };

        utterance.onboundary = (event) => {
          if (speakGenerationRef.current !== mySpeakGen) return;
          const now = performance.now();
          let wordLen = event.charLength || 0;
          if (!wordLen && typeof event.charIndex === 'number') {
            const rest = text.slice(event.charIndex);
            const match = rest.match(/^\S+/);
            wordLen = match ? match[0].length : 4;
          }
          voiceSignalRef.current.hasBoundary = true;
          voiceSignalRef.current.lastBoundaryAt = now;
          voiceSignalRef.current.pulse = Math.min(1, 0.56 + wordLen * 0.065);
        };

        utterance.onend = completeTurn;
        utterance.onerror = completeTurn;

        // Safe fallback in case browser TTS is interrupted externally without firing onend
        const estimatedMs = Math.max(4000, text.length * 95 + 3000);
        speechWatchdogRef.current = window.setTimeout(completeTurn, estimatedMs);

        // Prime speaking signal immediately so vibration starts without delay
        const now = performance.now();
        voiceSignalRef.current = {
          speaking: true,
          pulse: 0.65,
          hasBoundary: false,
          lastBoundaryAt: now,
          startedAt: now,
          text,
        };

        activeUtteranceRef.current = utterance;
        synth.speak(utterance);
      };

      if (shouldCancelFirst) {
        window.setTimeout(startSpeaking, 60);
      } else {
        startSpeaking();
      }
    },
    [stopRecognitionAndWait, updateThinking, updateVoiceState]
  );

  const deactivateToStandby = useCallback(() => {
    const currentState = stateRef.current;
    if (currentState === 'IDLE_LOCKED' || currentState === 'STANDBY') {
      return;
    }

    // Invalidate and abort any in-flight Gemini request so it can never overwrite state
    requestEpochRef.current += 1;
    if (activeRequestAbortRef.current) {
      activeRequestAbortRef.current.abort();
      activeRequestAbortRef.current = null;
    }

    awaitingGreetingPreferenceRef.current = false;
    clearTimers();
    finalTranscriptRef.current = '';
    latestInterimRef.current = '';
    updateThinking(false);

    // Cancel any ongoing TTS output immediately before confirming deactivation
    if (speechWatchdogRef.current !== null) {
      window.clearTimeout(speechWatchdogRef.current);
      speechWatchdogRef.current = null;
    }
    voiceSignalRef.current.speaking = false;
    voiceSignalRef.current.pulse = 0;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }

    void speakAndTransition('Encerrando.', 'STANDBY', { chime: 'sleep' });
  }, [clearTimers, speakAndTransition, updateThinking]);

  const sendToGemini = useCallback(
    async (transcript: string) => {
      const cleaned = transcript.trim();
      if (!cleaned) return;
      if (stateRef.current !== 'ACTIVE_LISTENING' || isThinkingRef.current) {
        return;
      }

      if (matchesDeactivationCommand(cleaned)) {
        deactivateToStandby();
        return;
      }

      clearTimers();
      finalTranscriptRef.current = '';
      latestInterimRef.current = '';

      // Capture custom greeting preference during onboarding or greeting update flow
      if (awaitingGreetingPreferenceRef.current) {
        setErrorMessage(null);
        setCustomGreeting(cleaned);
        awaitingGreetingPreferenceRef.current = false;
        await speakAndTransition(
          'Combinado, salvarei essa saudação para as próximas vezes.',
          'ACTIVE_LISTENING'
        );
        return;
      }

      if (matchesLimitationsQuestion(cleaned)) {
        setErrorMessage(null);
        const reply = buildLimitationsSpokenResponse();
        historyRef.current = [
          ...historyRef.current,
          { role: 'user' as const, text: cleaned },
          { role: 'model' as const, text: reply },
        ].slice(-16);
        await speakAndTransition(reply, 'ACTIVE_LISTENING', {
          recordAsLastReply: true,
        });
        return;
      }

      const localCommand = detectLocalVoiceCommand(cleaned);
      if (localCommand) {
        setErrorMessage(null);
        switch (localCommand.type) {
          case 'CHANGE_GREETING': {
            awaitingGreetingPreferenceRef.current = true;
            await speakAndTransition(
              'Claro. Como você prefere que eu te cumprimente a partir de agora?',
              'ACTIVE_LISTENING'
            );
            return;
          }
          case 'MEMORY_RECALL': {
            const summary = buildMemorySummarySpokenText();
            await speakAndTransition(summary, 'ACTIVE_LISTENING', {
              recordAsLastReply: true,
            });
            return;
          }
          case 'MEMORY_RESET': {
            clearUserMemories();
            awaitingGreetingPreferenceRef.current = false;
            historyRef.current = [];
            lastAssistantReplyRef.current = null;
            await speakAndTransition(
              'Memória limpa. Começaremos do zero.',
              'ACTIVE_LISTENING'
            );
            return;
          }
          case 'REPEAT_LAST': {
            const toRepeat = lastAssistantReplyRef.current;
            if (toRepeat) {
              await speakAndTransition(toRepeat, 'ACTIVE_LISTENING');
            } else {
              await speakAndTransition(
                'Ainda não há nenhuma resposta recente para repetir.',
                'ACTIVE_LISTENING'
              );
            }
            return;
          }
          case 'VOLUME_UP': {
            const { settings, reply } = adjustVoiceVolume(
              voiceSettingsRef.current,
              0.15
            );
            voiceSettingsRef.current = settings;
            await speakAndTransition(reply, 'ACTIVE_LISTENING');
            return;
          }
          case 'VOLUME_DOWN': {
            const { settings, reply } = adjustVoiceVolume(
              voiceSettingsRef.current,
              -0.15
            );
            voiceSettingsRef.current = settings;
            await speakAndTransition(reply, 'ACTIVE_LISTENING');
            return;
          }
          case 'RATE_UP': {
            const { settings, reply } = adjustVoiceRate(
              voiceSettingsRef.current,
              0.12
            );
            voiceSettingsRef.current = settings;
            await speakAndTransition(reply, 'ACTIVE_LISTENING');
            return;
          }
          case 'RATE_DOWN': {
            const { settings, reply } = adjustVoiceRate(
              voiceSettingsRef.current,
              -0.12
            );
            voiceSettingsRef.current = settings;
            await speakAndTransition(reply, 'ACTIVE_LISTENING');
            return;
          }
          case 'VOICE_STATUS': {
            const statusReply = describeVoiceStatus(voiceSettingsRef.current);
            await speakAndTransition(statusReply, 'ACTIVE_LISTENING', {
              recordAsLastReply: true,
            });
            return;
          }
        }
      }

      const implicitCorrection = detectImplicitCorrection(cleaned);
      if (implicitCorrection) {
        addMemoryCorrection(implicitCorrection);
      }

      const myEpoch = ++requestEpochRef.current;
      const controller = new AbortController();
      activeRequestAbortRef.current = controller;
      let timedOut = false;

      const timeoutId = window.setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, GEMINI_REQUEST_TIMEOUT_MS);

      updateThinking(true);
      setErrorMessage(null);

      try {
        const memories = loadUserMemories();
        const customGreeting = getCustomGreeting();
        const response = await fetch('/api/centrum/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            message: cleaned,
            history: historyRef.current.slice(-14),
            memories,
            customGreeting,
          }),
        });

        // Ignore response if user already deactivated with "encerre"
        if (
          disposedRef.current ||
          requestEpochRef.current !== myEpoch ||
          stateRef.current !== 'ACTIVE_LISTENING'
        ) {
          return;
        }

        const data = (await response.json()) as {
          reply?: string;
          learnedMemories?: string[];
          error?: string;
        };

        if (
          disposedRef.current ||
          requestEpochRef.current !== myEpoch ||
          stateRef.current !== 'ACTIVE_LISTENING'
        ) {
          return;
        }

        if (!response.ok) {
          throw new Error(data.error || 'Falha ao comunicar com o assistente.');
        }

        const reply = (data.reply ?? '').trim();
        if (Array.isArray(data.learnedMemories) && data.learnedMemories.length > 0) {
          appendUserMemories(data.learnedMemories);
        }

        historyRef.current = [
          ...historyRef.current,
          { role: 'user' as const, text: cleaned },
          { role: 'model' as const, text: reply },
        ].slice(-16);

        updateThinking(false);
        await speakAndTransition(
          reply || 'Desculpe, não consegui responder agora.',
          'ACTIVE_LISTENING',
          { recordAsLastReply: Boolean(reply) }
        );
      } catch (err) {
        if (
          disposedRef.current ||
          requestEpochRef.current !== myEpoch ||
          stateRef.current !== 'ACTIVE_LISTENING'
        ) {
          return;
        }

        const msg = timedOut
          ? 'Tempo limite excedido ao aguardar resposta.'
          : err instanceof Error
            ? err.message
            : 'Erro inesperado.';
        setErrorMessage(msg);
        updateThinking(false);
        await speakAndTransition(
          'Não consegui responder agora.',
          'ACTIVE_LISTENING'
        );
      } finally {
        window.clearTimeout(timeoutId);
        if (activeRequestAbortRef.current === controller) {
          activeRequestAbortRef.current = null;
        }
        if (requestEpochRef.current === myEpoch) {
          updateThinking(false);
        }
      }
    },
    [clearTimers, deactivateToStandby, speakAndTransition, updateThinking]
  );

  sendToGeminiRef.current = sendToGemini;

  const ensureRecognition = useCallback((): SpeechRecognitionInstance | null => {
    if (recognitionRef.current) return recognitionRef.current;

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return null;

    const rec = new Ctor();
    rec.lang = 'pt-BR';
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 3;

    rec.onstart = () => {
      recognitionRunningRef.current = true;
      lastFinalizedIndexRef.current = -1;
    };

    rec.onresult = (event: SpeechRecognitionEventLike) => {
      const currentState = stateRef.current;
      if (currentState === 'IDLE_LOCKED' || currentState === 'SPEAKING') {
        return;
      }

      let newlyFinalized = '';
      let interim = '';
      const allAlternatives: string[] = [];

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const primary = result[0]?.transcript ?? '';

        for (let alt = 0; alt < result.length; alt++) {
          const altText = result[alt]?.transcript ?? '';
          if (altText.trim()) {
            allAlternatives.push(altText.trim());
          }
        }

        if (result.isFinal) {
          if (i > lastFinalizedIndexRef.current) {
            lastFinalizedIndexRef.current = i;
            newlyFinalized += ` ${primary}`;
          }
        } else {
          interim += ` ${primary}`;
        }
      }

      const rawCombined = `${newlyFinalized} ${interim}`.trim();

      // Priority interception of "encerre" even while thinking
      if (currentState === 'ACTIVE_LISTENING' && isThinkingRef.current) {
        const shouldDeactivateWhileThinking =
          matchesDeactivationCommand(rawCombined) ||
          allAlternatives.some((alt) => matchesDeactivationCommand(alt));
        if (shouldDeactivateWhileThinking) {
          deactivateToStandby();
        }
        return;
      }

      if (newlyFinalized.trim()) {
        finalTranscriptRef.current = `${finalTranscriptRef.current} ${newlyFinalized}`.trim();
      }
      latestInterimRef.current = interim.trim();

      const combined = `${finalTranscriptRef.current} ${latestInterimRef.current}`.trim();
      if (!combined) return;

      // Reset network backoff & transient notices once a speech result succeeds
      consecutiveNetworkErrorsRef.current = 0;
      lastErrorWasNetworkRef.current = false;
      pendingNetworkDelayMsRef.current = RECOGNITION_RESTART_DELAY_MS;
      if (networkPausedRef.current) {
        networkPausedRef.current = false;
        setNetworkPaused(false);
      }
      setErrorMessage((prev) =>
        prev && (prev.startsWith('no-speech') || prev.startsWith('network'))
          ? null
          : prev
      );

      const heardWord = extractLastWord(combined);
      if (heardWord) {
        setLastHeardWord(heardWord);
      }

      if (currentState === 'STANDBY') {
        const wakeMatched =
          matchesWakeWord(combined) ||
          matchesWakeWord(newlyFinalized) ||
          matchesWakeWord(interim) ||
          allAlternatives.some((alt) => matchesWakeWord(alt));

        if (wakeMatched) {
          finalTranscriptRef.current = '';
          latestInterimRef.current = '';

          const savedGreeting = getCustomGreeting();
          if (!savedGreeting) {
            awaitingGreetingPreferenceRef.current = true;
            void speakAndTransition(
              'Olá. Como você prefere que eu te cumprimente quando você me chamar?',
              'ACTIVE_LISTENING',
              { chime: 'wake' }
            );
          } else {
            awaitingGreetingPreferenceRef.current = false;
            const wakeLine = formatWakeGreetingSpokenText(savedGreeting);
            void speakAndTransition(wakeLine, 'ACTIVE_LISTENING', {
              chime: 'wake',
            });
          }
          return;
        }
        // Keep standby buffer compact if background speech occurs without wake word
        if (finalTranscriptRef.current.length > 140) {
          finalTranscriptRef.current = finalTranscriptRef.current.slice(-80);
        }
        return;
      }

      // ACTIVE_LISTENING: priority interception of "encerre" before silence debounce or Gemini
      const deactivateMatched =
        matchesDeactivationCommand(combined) ||
        matchesDeactivationCommand(newlyFinalized) ||
        matchesDeactivationCommand(interim) ||
        allAlternatives.some((alt) => matchesDeactivationCommand(alt));

      if (deactivateMatched) {
        if (silenceTimerRef.current !== null) {
          window.clearTimeout(silenceTimerRef.current);
          silenceTimerRef.current = null;
        }

        if (
          matchesDeactivationCommand(newlyFinalized) ||
          matchesDeactivationCommand(finalTranscriptRef.current)
        ) {
          deactivateToStandby();
          return;
        }

        // Interim match for "encerre": confirm quickly without ever forwarding to Gemini
        if (deactivateTimerRef.current !== null) {
          window.clearTimeout(deactivateTimerRef.current);
        }
        deactivateTimerRef.current = window.setTimeout(() => {
          deactivateToStandby();
        }, INTERIM_DEACTIVATE_CONFIRM_MS);
        return;
      }

      if (deactivateTimerRef.current !== null) {
        window.clearTimeout(deactivateTimerRef.current);
        deactivateTimerRef.current = null;
      }

      // Reset natural pause silence debounce on any ongoing speech activity
      if (silenceTimerRef.current !== null) {
        window.clearTimeout(silenceTimerRef.current);
        silenceTimerRef.current = null;
      }

      // Wait for finalized speech segment + 1.3s silence debounce before processing turn
      if (finalTranscriptRef.current.trim().length > 0 && !latestInterimRef.current) {
        silenceTimerRef.current = window.setTimeout(() => {
          const toSend = finalTranscriptRef.current.trim();
          if (toSend) {
            sendToGeminiRef.current(toSend);
          }
        }, SILENCE_DEBOUNCE_MS);
      }
    };

    rec.onerror = (event: SpeechRecognitionErrorEventLike) => {
      if (event.error === 'network') {
        const nextCount = consecutiveNetworkErrorsRef.current + 1;
        consecutiveNetworkErrorsRef.current = nextCount;
        lastErrorWasNetworkRef.current = true;

        if (nextCount >= MAX_CONSECUTIVE_NETWORK_ERRORS) {
          networkPausedRef.current = true;
          setNetworkPaused(true);
          setErrorMessage(
            'network: reconhecimento de voz indisponível por falha de rede. Toque para tentar novamente.'
          );
          return;
        }

        const backoffIndex = Math.min(
          nextCount - 1,
          NETWORK_BACKOFF_DELAYS_MS.length - 1
        );
        const delayMs = NETWORK_BACKOFF_DELAYS_MS[backoffIndex];
        pendingNetworkDelayMsRef.current = delayMs;
        setErrorMessage(
          `network: erro de conexão no reconhecimento de voz. Nova tentativa em ${delayMs / 1000}s...`
        );
        return;
      }

      // Non-network event: reset consecutive network error counter
      if (event.error !== 'aborted') {
        consecutiveNetworkErrorsRef.current = 0;
        lastErrorWasNetworkRef.current = false;
        pendingNetworkDelayMsRef.current = RECOGNITION_RESTART_DELAY_MS;
        if (networkPausedRef.current) {
          networkPausedRef.current = false;
          setNetworkPaused(false);
        }
      }

      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        setErrorMessage(`${event.error}: permissão de microfone negada.`);
        updateVoiceState('IDLE_LOCKED');
      } else if (event.error === 'no-speech') {
        setErrorMessage('no-speech: nenhum áudio detectado pelo microfone.');
      } else if (event.error === 'audio-capture') {
        setErrorMessage('audio-capture: nenhum microfone disponível.');
      } else if (event.error !== 'aborted') {
        setErrorMessage(`${event.error}: erro no reconhecimento de voz.`);
      }
    };

    rec.onend = () => {
      recognitionRunningRef.current = false;
      resolveStopWaiters();

      if (disposedRef.current) return;

      const currentState = stateRef.current;
      const shouldKeepListening =
        !networkPausedRef.current &&
        (currentState === 'STANDBY' || currentState === 'ACTIVE_LISTENING');

      if (!shouldKeepListening) {
        return;
      }

      if (
        currentState === 'ACTIVE_LISTENING' &&
        !isThinkingRef.current &&
        (finalTranscriptRef.current.trim() || latestInterimRef.current.trim()) &&
        silenceTimerRef.current === null
      ) {
        const buffered = `${finalTranscriptRef.current} ${latestInterimRef.current}`.trim();
        if (matchesDeactivationCommand(buffered)) {
          deactivateToStandby();
          return;
        }
        finalTranscriptRef.current = buffered;
        latestInterimRef.current = '';
        silenceTimerRef.current = window.setTimeout(() => {
          const toSend = finalTranscriptRef.current.trim();
          if (toSend) {
            sendToGeminiRef.current(toSend);
          }
        }, SILENCE_DEBOUNCE_MS);
      }

      if (restartTimerRef.current !== null) {
        window.clearTimeout(restartTimerRef.current);
      }

      const restartDelay = lastErrorWasNetworkRef.current
        ? pendingNetworkDelayMsRef.current
        : RECOGNITION_RESTART_DELAY_MS;
      lastErrorWasNetworkRef.current = false;

      restartTimerRef.current = window.setTimeout(() => {
        restartTimerRef.current = null;
        if (
          !disposedRef.current &&
          !recognitionRunningRef.current &&
          !networkPausedRef.current &&
          (stateRef.current === 'STANDBY' ||
            stateRef.current === 'ACTIVE_LISTENING')
        ) {
          startRecognitionRef.current();
        }
      }, restartDelay);
    };

    recognitionRef.current = rec;
    return rec;
  }, [
    deactivateToStandby,
    resolveStopWaiters,
    speakAndTransition,
    updateVoiceState,
  ]);

  const startRecognition = useCallback(() => {
    if (disposedRef.current) return;
    const currentState = stateRef.current;
    if (currentState !== 'STANDBY' && currentState !== 'ACTIVE_LISTENING') {
      return;
    }

    const rec = ensureRecognition();
    if (!rec) {
      setErrorMessage(
        'Reconhecimento de voz não suportado neste navegador. Utilize Chrome ou Edge.'
      );
      return;
    }

    if (recognitionRunningRef.current) return;

    try {
      rec.start();
    } catch {
      // Avoid InvalidStateError if browser is still tearing down previous session
      if (restartTimerRef.current !== null) {
        window.clearTimeout(restartTimerRef.current);
      }
      restartTimerRef.current = window.setTimeout(() => {
        restartTimerRef.current = null;
        if (
          !disposedRef.current &&
          !recognitionRunningRef.current &&
          (stateRef.current === 'STANDBY' ||
            stateRef.current === 'ACTIVE_LISTENING')
        ) {
          try {
            rec.start();
          } catch {
            // Ignore if already started by another callback
          }
        }
      }, RECOGNITION_RESTART_DELAY_MS);
    }
  }, [ensureRecognition]);

  startRecognitionRef.current = startRecognition;

  const unlockMicrophone = useCallback(async () => {
    if (stateRef.current !== 'IDLE_LOCKED') return;
    setErrorMessage(null);

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setErrorMessage(
        'Reconhecimento de voz não suportado neste navegador. Utilize Chrome ou Edge.'
      );
      return;
    }

    try {
      if (navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        for (const track of stream.getTracks()) {
          track.stop();
        }
      }
    } catch {
      setErrorMessage(
        'Permissão de microfone recusada. Autorize o microfone para iniciar.'
      );
      return;
    }

    // Prime speechSynthesis voices and Web Audio API context inside the initial user gesture
    unlockAudioContext();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.getVoices();
    }

    updateVoiceState('STANDBY');
    startRecognition();
  }, [startRecognition, updateVoiceState]);

  const retryRecognition = useCallback(() => {
    clearTimers();
    consecutiveNetworkErrorsRef.current = 0;
    lastErrorWasNetworkRef.current = false;
    pendingNetworkDelayMsRef.current = RECOGNITION_RESTART_DELAY_MS;
    networkPausedRef.current = false;
    setNetworkPaused(false);
    setErrorMessage(null);

    if (stateRef.current === 'IDLE_LOCKED') {
      void unlockMicrophone();
      return;
    }

    unlockAudioContext();

    if (
      stateRef.current === 'STANDBY' ||
      (stateRef.current === 'ACTIVE_LISTENING' && !isThinkingRef.current)
    ) {
      startRecognition();
    }
  }, [clearTimers, startRecognition, unlockMicrophone]);

  useEffect(() => {
    disposedRef.current = false;

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      // Trigger async voice list loading in Chromium
      window.speechSynthesis.getVoices();
    }

    return () => {
      disposedRef.current = true;
      requestEpochRef.current += 1;
      speakGenerationRef.current += 1;
      if (activeRequestAbortRef.current) {
        activeRequestAbortRef.current.abort();
        activeRequestAbortRef.current = null;
      }
      voiceSignalRef.current.speaking = false;
      voiceSignalRef.current.pulse = 0;
      clearTimers();
      if (speechWatchdogRef.current !== null) {
        window.clearTimeout(speechWatchdogRef.current);
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // Ignore teardown error
        }
      }
    };
  }, [clearTimers]);

  return {
    voiceState,
    isThinking,
    statusLabel: networkPaused
      ? 'Reconhecimento de voz indisponível por falha de rede (toque para tentar novamente)'
      : getStatusLabel(voiceState, isThinking),
    lastHeardWord,
    networkPaused,
    errorMessage,
    voiceSignalRef,
    unlockMicrophone,
    retryRecognition,
  };
}
