import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MODEL_NAME = 'gemini-4-hydrogen';

interface ChatTurn {
  role: 'user' | 'model';
  text: string;
}

function getGenAIClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function sanitizeSpokenText(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/(^|\n)\s*[-•]\s+/g, '$1')
    .replace(/(^|\n)\s*\d+[.)]\s+/g, '$1')
    .replace(/\(([^)]+)\)/g, ', $1, ')
    .replace(/[*_`~#>[\]()]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.!?])/g, '$1')
    .replace(/,\s*([,.!?])/g, '$1')
    .replace(/^,\s*/, '')
    .trim();
}

function buildSystemInstruction(
  memories: string[],
  customGreeting?: string | null
): string {
  const memoryBlock =
    memories.length > 0
      ? memories.map((m) => `- ${m}`).join('\n')
      : 'Nenhuma informação salva anteriormente sobre o usuário.';

  const greetingBlock = customGreeting
    ? [
        '',
        'SAUDAÇÃO E TRATAMENTO PREFERIDO DO USUÁRIO:',
        `Quando cumprimentar ou se dirigir ao usuário, adote naturalmente esta saudação ou forma de tratamento preferida: "${customGreeting}".`,
      ].join('\n')
    : '';

  return [
    'Você é Centrum, um assistente pessoal por voz calmo, inteligente, atencioso e articulado.',
    'Adote uma postura serena, natural e segura em português do Brasil, semelhante a um assistente pessoal refinado, evitando tom rígido, burocrático, robótico ou enciclopédico.',
    '',
    'REGRAS DE RITMO E SÍNTESE DE VOZ (speechSynthesis em pt-BR):',
    '1. Responda SEMPRE em português do Brasil, escrevendo em prosa contínua e conversacional, pronta para ser falada em voz alta.',
    '2. Use frases curtas e claras, separadas por pontos finais e vírgulas naturais, para que o sintetizador de voz faça pausas leves de respiração em vez de atropelar orações longas.',
    '3. Mantenha as respostas concisas por padrão, usando de uma a três frases curtas faladas. Só expanda ou detalhe mais quando o usuário pedir explicitamente.',
    '4. Escreva por extenso todos os números, símbolos, siglas e abreviações como devem ser pronunciados: por exemplo, "por cento" em vez de "%", "vinte e quatro horas" em vez de "24h", "quilômetros" em vez de "km", "graus Celsius" em vez de "°C", "doutor" em vez de "Dr.", e "por exemplo" em vez de "ex.".',
    '5. É estritamente proibido usar markdown (*, #, -, crases, negrito ou itálico), listas com marcadores, listas numeradas, parênteses, colchetes, títulos, links, URLs ou emojis.',
    '6. Aprenda com o usuário: sempre que ele mencionar preferências pessoais, fatos sobre si mesmo, correções ou estilo de resposta preferido, registre em learnedMemories de forma concisa em português para lembrar nas próximas sessões.',
    greetingBlock,
    '',
    'MEMÓRIA PERSISTENTE DO USUÁRIO:',
    memoryBlock,
  ].join('\n');
}

const GEMINI_SERVER_TIMEOUT_MS = 16000;

async function generateWithRetry(
  ai: GoogleGenAI,
  contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }>,
  systemInstruction: string
) {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const apiPromise = ai.models.generateContent({
        model: MODEL_NAME,
        contents,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              reply: {
                type: Type.STRING,
                description:
                  'Resposta falada em português do Brasil para speechSynthesis: 1 a 3 frases curtas e conversacionais por padrão, com vírgulas e pontos naturais para respiração, números/símbolos/abreviações por extenso, e sem markdown, listas, parênteses, links ou emojis.',
              },
              learnedMemories: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description:
                  'Fatos novos, preferências, correções ou estilo de resposta preferido mencionados pelo usuário para memorizar entre sessões.',
              },
            },
            required: ['reply', 'learnedMemories'],
          },
        },
      });

      const timeoutPromise = new Promise<never>((_, reject) => {
        setTimeout(() => {
          const err = new Error('Tempo limite excedido ao aguardar resposta do Gemini.');
          (err as Error & { status?: number }).status = 504;
          reject(err);
        }, GEMINI_SERVER_TIMEOUT_MS);
      });

      return await Promise.race([apiPromise, timeoutPromise]);
    } catch (err) {
      lastError = err;
      const status =
        typeof err === 'object' && err !== null && 'status' in err
          ? (err as { status?: number }).status
          : undefined;
      if (attempt === 0 && status !== 504) {
        await new Promise((resolve) => setTimeout(resolve, 400));
      } else {
        break;
      }
    }
  }
  throw lastError;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  app.post('/api/centrum/chat', async (req, res) => {
    const ai = getGenAIClient();
    if (!ai) {
      return res.status(503).json({
        error: 'Chave da API Gemini não configurada no servidor.',
      });
    }

    const body = req.body as {
      message?: unknown;
      history?: unknown;
      memories?: unknown;
      customGreeting?: unknown;
    };

    const rawMessage = typeof body?.message === 'string' ? body.message.trim() : '';
    if (!rawMessage || rawMessage.length > 4000) {
      return res.status(400).json({
        error: 'Mensagem de voz inválida ou vazia.',
      });
    }

    const sanitizedHistory: ChatTurn[] = Array.isArray(body?.history)
      ? body.history
          .filter(
            (item): item is ChatTurn =>
              Boolean(item) &&
              typeof item === 'object' &&
              (item.role === 'user' || item.role === 'model') &&
              typeof item.text === 'string' &&
              item.text.trim().length > 0
          )
          .slice(-16)
          .map((item) => ({
            role: item.role,
            text: item.text.trim().slice(0, 2000),
          }))
      : [];

    const sanitizedMemories: string[] = Array.isArray(body?.memories)
      ? body.memories
          .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          .slice(-40)
          .map((item) => item.trim().slice(0, 240))
      : [];

    const sanitizedCustomGreeting =
      typeof body?.customGreeting === 'string' && body.customGreeting.trim().length > 0
        ? sanitizeSpokenText(body.customGreeting).slice(0, 180)
        : null;

    const systemInstruction = buildSystemInstruction(
      sanitizedMemories,
      sanitizedCustomGreeting
    );
    const contents = [
      ...sanitizedHistory.map((turn) => ({
        role: turn.role,
        parts: [{ text: turn.text }],
      })),
      {
        role: 'user' as const,
        parts: [{ text: rawMessage }],
      },
    ];

    try {
      const response = await generateWithRetry(ai, contents, systemInstruction);
      const rawText = (response.text ?? '').trim();

      let reply = '';
      let learnedMemories: string[] = [];

      if (rawText) {
        try {
          const parsed = JSON.parse(rawText) as {
            reply?: unknown;
            learnedMemories?: unknown;
          };
          if (typeof parsed.reply === 'string') {
            reply = sanitizeSpokenText(parsed.reply);
          }
          if (Array.isArray(parsed.learnedMemories)) {
            learnedMemories = parsed.learnedMemories
              .filter((m): m is string => typeof m === 'string' && m.trim().length > 0)
              .map((m) => m.trim().slice(0, 240));
          }
        } catch {
          reply = sanitizeSpokenText(rawText);
        }
      }

      if (!reply) {
        reply = 'Desculpe, não consegui formular uma resposta agora. Pode repetir por favor?';
      }

      return res.json({ reply, learnedMemories });
    } catch (err) {
      const status =
        typeof err === 'object' && err !== null && 'status' in err && typeof (err as { status: unknown }).status === 'number'
          ? (err as { status: number }).status
          : 500;
      const errMessage =
        err instanceof Error ? err.message : 'Erro ao consultar o modelo Gemini.';
      console.error('Gemini API error:', errMessage);
      return res.status(status >= 400 && status < 600 ? status : 500).json({
        error: errMessage,
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Centrum server listening on port ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
