export const MEMORY_STORAGE_KEY = 'centrum_memoria_usuario';
const LEGACY_MEMORY_STORAGE_KEY = 'jarvis_memoria_usuario';

const MAX_MEMORY_CHARS = 1500;
const MAX_ENTRY_CHARS = 180;

export interface StructuredUserMemory {
  customGreeting: string | null;
  preferences: string[];
  userFacts: string[];
  corrections: string[];
}

function emptyMemory(): StructuredUserMemory {
  return {
    customGreeting: null,
    preferences: [],
    userFacts: [],
    corrections: [],
  };
}

function normalizeEntry(text: string): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, MAX_ENTRY_CHARS);
}

function normalizeForCompare(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function classifyMemoryEntry(text: string): 'preferences' | 'userFacts' | 'corrections' {
  const norm = normalizeForCompare(text);
  if (
    /\b(da proxima|seja mais|nao fale|pare de|evite|corrig|correcao|nao e bem assim|responda sem|fale menos|fale mais curto)\b/.test(
      norm
    )
  ) {
    return 'corrections';
  }
  if (
    /\b(prefir|gost|favorit|estilo|tom|gosta de|nao gosta|prefere|ador|detest|prefiro)\b/.test(
      norm
    )
  ) {
    return 'preferences';
  }
  return 'userFacts';
}

function deduplicateList(items: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of items) {
    const cleaned = normalizeEntry(raw);
    if (!cleaned) continue;
    const key = normalizeForCompare(cleaned);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
  }
  return result;
}

function totalMemoryChars(memory: StructuredUserMemory): number {
  return (
    (memory.customGreeting?.length ?? 0) +
    memory.preferences.reduce((sum, s) => sum + s.length, 0) +
    memory.userFacts.reduce((sum, s) => sum + s.length, 0) +
    memory.corrections.reduce((sum, s) => sum + s.length, 0)
  );
}

/**
 * Enforces the ~1,500 character cap across all structured categories,
 * preserving customGreeting and trimming oldest list entries first.
 */
function enforceMemoryBudget(memory: StructuredUserMemory): StructuredUserMemory {
  const next: StructuredUserMemory = {
    customGreeting: memory.customGreeting
      ? normalizeEntry(memory.customGreeting)
      : null,
    preferences: deduplicateList(memory.preferences),
    userFacts: deduplicateList(memory.userFacts),
    corrections: deduplicateList(memory.corrections),
  };

  while (totalMemoryChars(next) > MAX_MEMORY_CHARS) {
    if (next.userFacts.length > 0 && next.userFacts.length >= next.preferences.length) {
      next.userFacts.shift();
    } else if (next.preferences.length > 0) {
      next.preferences.shift();
    } else if (next.userFacts.length > 0) {
      next.userFacts.shift();
    } else if (next.corrections.length > 0) {
      next.corrections.shift();
    } else {
      break;
    }
  }

  return next;
}

function saveStructuredMemory(memory: StructuredUserMemory): StructuredUserMemory {
  const bounded = enforceMemoryBudget(memory);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(MEMORY_STORAGE_KEY, JSON.stringify(bounded));
    } catch {
      // Ignore storage quota errors gracefully
    }
  }
  return bounded;
}

function readRawWithLegacyMigration(): string | null {
  if (typeof window === 'undefined') return null;

  const currentRaw = window.localStorage.getItem(MEMORY_STORAGE_KEY);
  if (currentRaw !== null) {
    return currentRaw;
  }

  const legacyRaw = window.localStorage.getItem(LEGACY_MEMORY_STORAGE_KEY);
  if (legacyRaw !== null && legacyRaw.trim().length > 0) {
    try {
      window.localStorage.setItem(MEMORY_STORAGE_KEY, legacyRaw);
      window.localStorage.removeItem(LEGACY_MEMORY_STORAGE_KEY);
    } catch {
      // Proceed using legacyRaw in memory even if storage write fails
    }
    return legacyRaw;
  }

  return null;
}

/**
 * Loads structured user memories from localStorage (`centrum_memoria_usuario`),
 * seamlessly migrating legacy `jarvis_memoria_usuario` data if present and
 * maintaining backward compatibility with string arrays, flat objects, or plain text.
 */
export function loadStructuredMemory(): StructuredUserMemory {
  if (typeof window === 'undefined') return emptyMemory();
  let raw: string | null = null;
  try {
    raw = readRawWithLegacyMigration();
    if (!raw) return emptyMemory();

    const parsed: unknown = JSON.parse(raw);

    if (Array.isArray(parsed)) {
      const migrated = emptyMemory();
      for (const item of parsed) {
        if (typeof item !== 'string' || !item.trim()) continue;
        const cleaned = normalizeEntry(item);
        const bucket = classifyMemoryEntry(cleaned);
        migrated[bucket].push(cleaned);
      }
      return enforceMemoryBudget(migrated);
    }

    if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>;
      const hasStructuredKeys =
        'customGreeting' in obj ||
        Array.isArray(obj.preferences) ||
        Array.isArray(obj.userFacts) ||
        Array.isArray(obj.corrections);

      if (hasStructuredKeys) {
        const toStringArray = (val: unknown): string[] =>
          Array.isArray(val)
            ? val.filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
            : [];

        const greeting =
          typeof obj.customGreeting === 'string' && obj.customGreeting.trim().length > 0
            ? normalizeEntry(obj.customGreeting)
            : null;

        return enforceMemoryBudget({
          customGreeting: greeting,
          preferences: toStringArray(obj.preferences),
          userFacts: toStringArray(obj.userFacts),
          corrections: toStringArray(obj.corrections),
        });
      }

      const migrated = emptyMemory();
      for (const [key, value] of Object.entries(obj)) {
        if (value === null || value === undefined) continue;
        const text = `${key}: ${String(value).trim()}`;
        if (!text.trim()) continue;
        const bucket = classifyMemoryEntry(text);
        migrated[bucket].push(text);
      }
      return enforceMemoryBudget(migrated);
    }

    if (typeof parsed === 'string' && parsed.trim().length > 0) {
      return enforceMemoryBudget({
        customGreeting: null,
        preferences: [],
        userFacts: [parsed.trim()],
        corrections: [],
      });
    }

    return emptyMemory();
  } catch {
    if (raw && raw.trim().length > 0) {
      const lines = raw
        .split(/\n+/)
        .map((line) => line.trim())
        .filter(Boolean);
      const migrated = emptyMemory();
      for (const line of lines) {
        migrated[classifyMemoryEntry(line)].push(line);
      }
      return enforceMemoryBudget(migrated);
    }
    return emptyMemory();
  }
}

/**
 * Returns the saved custom greeting preference, or null if not yet configured.
 */
export function getCustomGreeting(): string | null {
  return loadStructuredMemory().customGreeting;
}

/**
 * Extracts a clean greeting phrase or form of address from spoken pt-BR onboarding answers
 * (e.g., "pode me chamar de chefe" -> "chefe", "diga olá comandante" -> "Olá comandante").
 */
export function extractPreferredGreeting(rawAnswer: string): string {
  const cleaned = normalizeEntry(rawAnswer);
  if (!cleaned) return '';

  const stripped = cleaned
    .replace(/^(?:pode\s+)?me\s+cham(?:ar|e)\s+de\s+/i, '')
    .replace(/^(?:eu\s+)?(?:quero|prefiro|gostaria)\s+que\s+(?:voc[eê]\s+)?me\s+cumprimente\s+(?:dizendo|com)\s+/i, '')
    .replace(/^(?:me\s+)?cumprimente\s+(?:dizendo|com)\s+/i, '')
    .replace(/^(?:apenas\s+)?(?:diga|fale)\s+/i, '')
    .replace(/^com\s+/i, '')
    .trim();

  const candidate = stripped || cleaned;
  return candidate.charAt(0).toUpperCase() + candidate.slice(1);
}

/**
 * Formats a natural wake-up greeting in pt-BR using the saved customGreeting preference.
 */
export function formatWakeGreetingSpokenText(savedGreeting: string): string {
  const cleaned = normalizeEntry(savedGreeting).replace(/[.!?]+$/, '');
  if (!cleaned) return 'Estou ouvindo.';

  const norm = normalizeForCompare(cleaned);
  const startsWithSalutation =
    /^(?:ola|oi|bom dia|boa tarde|boa noite|fala|e ai|saudacoes|bem vindo|bem vinda)\b/.test(
      norm
    );

  if (startsWithSalutation) {
    return `${cleaned}. Estou ouvindo.`;
  }

  return `Olá, ${cleaned}. Estou ouvindo.`;
}

/**
 * Persists the user's custom greeting preference into `centrum_memoria_usuario.customGreeting`.
 */
export function setCustomGreeting(rawAnswer: string): StructuredUserMemory {
  const current = loadStructuredMemory();
  const extracted = extractPreferredGreeting(rawAnswer);
  if (!extracted) return current;
  current.customGreeting = extracted;
  return saveStructuredMemory(current);
}

/**
 * Returns flattened memory strings ready for injection into Gemini's systemInstruction.
 */
export function loadUserMemories(): string[] {
  const structured = loadStructuredMemory();
  const flattened: string[] = [];

  for (const item of structured.preferences) {
    flattened.push(`Preferência: ${item}`);
  }
  for (const item of structured.userFacts) {
    flattened.push(`Fato sobre o usuário: ${item}`);
  }
  for (const item of structured.corrections) {
    flattened.push(`Correção ou regra de estilo: ${item}`);
  }

  return flattened;
}

/**
 * Appends learned items into the structured localStorage memory,
 * classifying each entry into preferences, userFacts, or corrections.
 */
export function appendUserMemories(newItems: string[]): string[] {
  if (typeof window === 'undefined' || newItems.length === 0) {
    return loadUserMemories();
  }

  const current = loadStructuredMemory();
  for (const item of newItems) {
    const cleaned = normalizeEntry(item);
    if (!cleaned) continue;
    const bucket = classifyMemoryEntry(cleaned);
    current[bucket].push(cleaned);
  }

  saveStructuredMemory(current);
  return loadUserMemories();
}

/**
 * Saves an explicit user correction or style rule directly into `corrections`.
 */
export function addMemoryCorrection(rule: string): StructuredUserMemory {
  const current = loadStructuredMemory();
  const cleaned = normalizeEntry(rule);
  if (!cleaned) return current;
  current.corrections.push(cleaned);
  return saveStructuredMemory(current);
}

const CORRECTION_EXTRACTORS: Array<{ pattern: RegExp; prefix?: string }> = [
  { pattern: /\bda proxima vez[,:\s]+(.+)/i },
  { pattern: /\b(seja mais (?:direto|direta|breve|conciso|concisa|detalhado|detalhada|claro|clara|objetivo|objetiva).*)/i },
  { pattern: /\b(responda (?:de forma )?mais (?:curta|breve|direta|objetiva|clara|detalhada).*)/i },
  { pattern: /\bnao e bem assim[,:\s]*(.+)/i, prefix: 'Correção: ' },
  { pattern: /\bvoce errou[,:\s]+(.+)/i, prefix: 'Correção: ' },
  { pattern: /\bprefiro que voce\s+(.+)/i, prefix: 'Preferir que o assistente ' },
  { pattern: /\b(?:pare de|nao fale|evite falar|responda sem)\s+(.+)/i, prefix: 'Evitar: ' },
];

/**
 * Detects implicit correction or style feedback in spoken Portuguese
 * and extracts a concise rule for `corrections`.
 */
export function detectImplicitCorrection(rawTranscript: string): string | null {
  const trimmed = rawTranscript.trim();
  if (!trimmed || trimmed.length < 6) return null;

  const normalized = normalizeForCompare(trimmed);
  for (const { pattern, prefix } of CORRECTION_EXTRACTORS) {
    const match = normalized.match(pattern);
    if (match && match[1]) {
      const captured = match[1].trim().slice(0, 140);
      if (captured.length >= 4) {
        return normalizeEntry(`${prefix ?? ''}${captured}`);
      }
    }
  }

  return null;
}

/**
 * Clears all persisted user memories from localStorage.
 */
export function clearUserMemories(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(MEMORY_STORAGE_KEY);
    window.localStorage.removeItem(LEGACY_MEMORY_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Builds a concise, natural pt-BR spoken summary of stored memories
 * without markdown, bullet points, or symbols.
 */
export function buildMemorySummarySpokenText(): string {
  const memory = loadStructuredMemory();
  const totalCount =
    (memory.customGreeting ? 1 : 0) +
    memory.preferences.length +
    memory.userFacts.length +
    memory.corrections.length;

  if (totalCount === 0) {
    return 'Ainda não tenho informações salvas sobre você na memória.';
  }

  const parts: string[] = [];

  if (memory.customGreeting) {
    parts.push(`Sua saudação preferida salva é ${memory.customGreeting}`);
  }

  if (memory.preferences.length > 0) {
    const recentPrefs = memory.preferences.slice(-3).join(', ');
    parts.push(`Sobre suas preferências, eu lembro de ${recentPrefs}`);
  }

  if (memory.userFacts.length > 0) {
    const recentFacts = memory.userFacts.slice(-3).join(', ');
    parts.push(`Sobre você, tenho anotado ${recentFacts}`);
  }

  if (memory.corrections.length > 0) {
    const recentCorrections = memory.corrections.slice(-2).join(', ');
    parts.push(`Nos seus ajustes de resposta, sigo a regra de ${recentCorrections}`);
  }

  return `${parts.join('. ')}.`;
}
