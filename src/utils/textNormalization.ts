/**
 * Normalizes speech recognition text for wake word and command matching:
 * converts to lowercase, strips accents/diacritics, and removes punctuation.
 */
export function normalizeSpeechText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const WAKE_PATTERNS: RegExp[] = [
  /\b(?:ei|ok|oi|ola)?\s*centrum\b/,
  /\b(?:ei|ok|oi|ola)?\s*sentrum\b/,
  /\b(?:ei|ok|oi|ola)?\s*centrun\b/,
  /\b(?:ei|ok|oi|ola)?\s*sentrun\b/,
  /\b(?:ei|ok|oi|ola)?\s*centron\b/,
  /\b(?:ei|ok|oi|ola)?\s*sentron\b/,
  /\b(?:ei|ok|oi|ola)?\s*centro\s+um\b/,
  /\b(?:ei|ok|oi|ola)?\s*sem\s+trum\b/,
];

/**
 * Checks whether normalized pt-BR speech contains the "centrum" wake word
 * or its common phonetic variants ("sentrum", "centrun", "sentrun", "ei centrum", "ok centrum").
 */
export function matchesWakeWord(rawText: string): boolean {
  const normalized = normalizeSpeechText(rawText);
  if (!normalized) return false;
  return WAKE_PATTERNS.some((pattern) => pattern.test(normalized));
}

/**
 * Checks whether normalized speech contains or ends with the deactivation command "encerre".
 */
export function matchesDeactivationCommand(rawText: string): boolean {
  const normalized = normalizeSpeechText(rawText);
  if (!normalized) return false;
  return normalized === 'encerre' || normalized.endsWith(' encerre') || /\bencerre\b/.test(normalized);
}
