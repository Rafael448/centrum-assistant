import { normalizeSpeechText } from './textNormalization';

export const VOICE_SETTINGS_STORAGE_KEY = 'centrum_voz_config';

export const MIN_VOICE_VOLUME = 0.3;
export const MAX_VOICE_VOLUME = 1.0;
export const MIN_VOICE_RATE = 0.75;
export const MAX_VOICE_RATE = 1.4;

export interface VoiceSettings {
  volume: number;
  rate: number;
  pitch: number;
}

export const DEFAULT_VOICE_SETTINGS: VoiceSettings = {
  volume: 1.0,
  rate: 1.02,
  pitch: 1.0,
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function roundTwo(value: number): number {
  return Math.round(value * 100) / 100;
}

export function loadVoiceSettings(): VoiceSettings {
  if (typeof window === 'undefined') return { ...DEFAULT_VOICE_SETTINGS };
  try {
    const raw = window.localStorage.getItem(VOICE_SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_VOICE_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<VoiceSettings>;
    return {
      volume:
        typeof parsed.volume === 'number' && Number.isFinite(parsed.volume)
          ? roundTwo(clamp(parsed.volume, MIN_VOICE_VOLUME, MAX_VOICE_VOLUME))
          : DEFAULT_VOICE_SETTINGS.volume,
      rate:
        typeof parsed.rate === 'number' && Number.isFinite(parsed.rate)
          ? roundTwo(clamp(parsed.rate, MIN_VOICE_RATE, MAX_VOICE_RATE))
          : DEFAULT_VOICE_SETTINGS.rate,
      pitch:
        typeof parsed.pitch === 'number' && Number.isFinite(parsed.pitch)
          ? clamp(parsed.pitch, 0.5, 2.0)
          : DEFAULT_VOICE_SETTINGS.pitch,
    };
  } catch {
    return { ...DEFAULT_VOICE_SETTINGS };
  }
}

export function saveVoiceSettings(settings: VoiceSettings): VoiceSettings {
  const sanitized: VoiceSettings = {
    volume: roundTwo(clamp(settings.volume, MIN_VOICE_VOLUME, MAX_VOICE_VOLUME)),
    rate: roundTwo(clamp(settings.rate, MIN_VOICE_RATE, MAX_VOICE_RATE)),
    pitch: clamp(settings.pitch, 0.5, 2.0),
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(
        VOICE_SETTINGS_STORAGE_KEY,
        JSON.stringify(sanitized)
      );
    } catch {
      // Ignore storage quota errors
    }
  }
  return sanitized;
}

export type LocalVoiceCommand =
  | { type: 'CHANGE_GREETING' }
  | { type: 'MEMORY_RECALL' }
  | { type: 'MEMORY_RESET' }
  | { type: 'REPEAT_LAST' }
  | { type: 'VOLUME_UP' }
  | { type: 'VOLUME_DOWN' }
  | { type: 'RATE_UP' }
  | { type: 'RATE_DOWN' }
  | { type: 'VOICE_STATUS' };

export function detectLocalVoiceCommand(rawText: string): LocalVoiceCommand | null {
  const norm = normalizeSpeechText(rawText);
  if (!norm) return null;

  // Change greeting preference
  if (
    /\b(?:(?:mude|mudar|altere|alterar|troque|trocar|redefinir|redefina|atualizar|atualize) (?:a )?(?:minha )?saudacao|nova saudacao)\b/.test(
      norm
    )
  ) {
    return { type: 'CHANGE_GREETING' };
  }

  // Memory recall
  if (
    /\b(?:o que (?:voce )?(?:sabe|lembra) sobre mim|quais (?:sao )?(?:as )?minhas preferencias|resuma (?:a )?minha memoria|o que (?:esta|tem) na (?:sua )?memoria)\b/.test(
      norm
    )
  ) {
    return { type: 'MEMORY_RECALL' };
  }

  // Memory reset / forget
  if (
    /\b(?:resetar memoria|apagar memoria|limpar memoria|zerar memoria|esqueca tudo(?: o que aprendeu)?|apague (?:a )?sua memoria)\b/.test(
      norm
    )
  ) {
    return { type: 'MEMORY_RESET' };
  }

  // Repeat last response
  if (
    /^(?:(?:pode )?repita(?: isso)?|pode repetir|fale novamente|pode falar novamente|nao entendi repita)(?: por favor)?$/.test(
      norm
    )
  ) {
    return { type: 'REPEAT_LAST' };
  }

  // Volume & speed fine-tuning
  if (
    /\b(?:(?:fale|pode falar) (?:um pouco )?mais alto|aumente o volume|aumentar volume)\b/.test(
      norm
    )
  ) {
    return { type: 'VOLUME_UP' };
  }
  if (
    /\b(?:(?:fale|pode falar) (?:um pouco )?mais baixo|abaixe o volume|diminua o volume|diminuir volume)\b/.test(
      norm
    )
  ) {
    return { type: 'VOLUME_DOWN' };
  }
  if (
    /\b(?:(?:fale|pode falar) (?:um pouco )?mais rapido|acelere a voz|aumente a velocidade)\b/.test(
      norm
    )
  ) {
    return { type: 'RATE_UP' };
  }
  if (
    /\b(?:(?:fale|pode falar) (?:um pouco )?mais devagar|diminua a velocidade|desacelere a voz)\b/.test(
      norm
    )
  ) {
    return { type: 'RATE_DOWN' };
  }
  if (/\b(?:status da voz|configuracao da voz|como esta a sua voz)\b/.test(norm)) {
    return { type: 'VOICE_STATUS' };
  }

  return null;
}

export function adjustVoiceVolume(
  current: VoiceSettings,
  delta: number
): { settings: VoiceSettings; reply: string } {
  const nextVolume = roundTwo(
    clamp(current.volume + delta, MIN_VOICE_VOLUME, MAX_VOICE_VOLUME)
  );
  if (nextVolume === current.volume) {
    return {
      settings: current,
      reply:
        delta > 0
          ? 'O volume da minha voz já está no máximo.'
          : 'O volume da minha voz já está no mínimo.',
    };
  }
  const saved = saveVoiceSettings({ ...current, volume: nextVolume });
  const percent = Math.round(saved.volume * 100);
  return {
    settings: saved,
    reply:
      delta > 0
        ? `Aumentei o volume para ${percent} por cento.`
        : `Diminuí o volume para ${percent} por cento.`,
  };
}

export function adjustVoiceRate(
  current: VoiceSettings,
  delta: number
): { settings: VoiceSettings; reply: string } {
  const nextRate = roundTwo(
    clamp(current.rate + delta, MIN_VOICE_RATE, MAX_VOICE_RATE)
  );
  if (nextRate === current.rate) {
    return {
      settings: current,
      reply:
        delta > 0
          ? 'A velocidade da minha fala já está no máximo.'
          : 'A velocidade da minha fala já está no mínimo.',
    };
  }
  const saved = saveVoiceSettings({ ...current, rate: nextRate });
  return {
    settings: saved,
    reply:
      delta > 0
        ? 'Certo, vou falar um pouco mais rápido.'
        : 'Certo, vou falar um pouco mais devagar.',
  };
}

export function describeVoiceStatus(settings: VoiceSettings): string {
  const volumePercent = Math.round(settings.volume * 100);
  let speedLabel = 'normal';
  if (settings.rate >= 1.15) {
    speedLabel = 'acelerada';
  } else if (settings.rate <= 0.92) {
    speedLabel = 'mais devagar';
  }
  return `Minha voz está com volume em ${volumePercent} por cento e velocidade ${speedLabel}.`;
}
