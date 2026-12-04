export interface LimitationsConfig {
  searchEnabled: boolean;
  unifiedVoiceAcrossDevices: boolean;
  crossDeviceMemorySync: boolean;
  githubLawsEnabled: boolean;
}

export const DEFAULT_LIMITATIONS_CONFIG: LimitationsConfig = {
  searchEnabled: false,
  unifiedVoiceAcrossDevices: false,
  crossDeviceMemorySync: false,
  githubLawsEnabled: false,
};

/**
 * Normalizes pt-BR speech text for local intent matching:
 * converts to lowercase, strips accents/diacritics, and removes punctuation.
 */
export function normalizeLimitationsText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const LIMITATIONS_INTENT_PATTERNS: RegExp[] = [
  /\bo que (?:voce )?(?:ainda )?nao consegue(?: fazer)?\b/,
  /\bo que (?:voce )?(?:ainda )?nao (?:faz|sabe fazer|pode fazer)\b/,
  /\bo que falta (?:para )?(?:voce )?fazer\b/,
  /\b(?:quais sao )?(?:as )?suas limitacoes\b/,
  /\b(?:quais|que) limitacoes (?:voce )?(?:tem|possui)\b/,
  /\bvoce tem (?:alguma|quais)? ?limitac(?:ao|oes)\b/,
  /\b(?:quais|que) (?:recursos|funcoes) (?:voce )?(?:ainda )?nao tem\b/,
  /\b(?:o que|quais coisas) voce ainda nao tem\b/,
];

/**
 * Detects whether the user is asking about Centrum's current prototype limitations
 * or capabilities that are not yet supported.
 */
export function matchesLimitationsQuestion(rawText: string): boolean {
  const normalized = normalizeLimitationsText(rawText);
  if (!normalized) return false;
  return LIMITATIONS_INTENT_PATTERNS.some((pattern) => pattern.test(normalized));
}

/**
 * Builds a concise, natural pt-BR spoken explanation listing only the capabilities
 * currently disabled (false) in LimitationsConfig, free of markdown or symbols.
 */
export function buildLimitationsSpokenResponse(
  config: LimitationsConfig = DEFAULT_LIMITATIONS_CONFIG
): string {
  const missing: string[] = [];

  if (!config.searchEnabled) {
    missing.push('fazer pesquisas na internet em tempo real');
  }
  if (!config.unifiedVoiceAcrossDevices) {
    missing.push(
      'garantir exatamente a mesma voz em todos os dispositivos e navegadores'
    );
  }
  if (!config.crossDeviceMemorySync) {
    missing.push(
      'sincronizar minha memória entre aparelhos diferentes além do armazenamento local deste navegador'
    );
  }
  if (!config.githubLawsEnabled) {
    missing.push(
      'consultar leis automaticamente em repositórios externos do GitHub'
    );
  }

  if (missing.length === 0) {
    return 'Neste momento, todos esses recursos principais já estão habilitados neste protótipo.';
  }

  if (missing.length === 1) {
    return `Neste estágio de protótipo, eu ainda não consigo ${missing[0]}.`;
  }

  if (missing.length === 2) {
    return `Neste estágio de protótipo, ainda tenho algumas limitações. Ainda não consigo ${missing[0]}, nem ${missing[1]}.`;
  }

  const head = missing.slice(0, -1).join(', ');
  const tail = missing[missing.length - 1];
  return `Neste estágio de protótipo, ainda tenho algumas limitações. Ainda não consigo ${head}, e também não consigo ${tail}.`;
}
