# Status e Arquitetura do Centrum

Este documento descreve a arquitetura atual, o funcionamento da máquina de estados por voz, o modelo de persistência local, as limitações conhecidas e o plano de evolução do **Centrum**.

---

## 1. Visão Geral da Arquitetura

O projeto segue uma arquitetura full-stack enxuta sobre Node.js e React:

- **Frontend (`React 19` + `Vite` + `TypeScript` + `HTML5 Canvas`)**:
  - Interface 100% livre de entradas de texto (`input` / `textarea`), exibindo apenas um indicador minimalista de estado e diagnósticos leves de microfone.
  - Cenário espacial em 60fps (`ParticleCanvas.tsx`) com nebulosas em camadas escuras (`#020308` a `#050814`), estrelas cintilantes, poeira cósmica, fluxos orbitais e uma esfera central de 1.000 partículas azul-geleira reativa aos estados da conversa.
  - Orquestração integral por voz no hook `useCentrumVoice.ts`, combinando `SpeechRecognition` (`pt-BR`), `speechSynthesis` (`pt-BR`) e Web Audio API (`audioChimes.ts`).
- **Backend (`Express` em `server.ts`)**:
  - Atua como proxy seguro para a API `@google/genai`, mantendo `GEMINI_API_KEY` exclusivamente no servidor (`process.env.GEMINI_API_KEY`).
  - Expõe o endpoint `POST /api/centrum/chat` com validação de payload, timeout de 16 segundos no servidor (além de `AbortController` de 18 segundos no cliente) e sanitização do texto para leitura em voz alta.

---

## 2. Máquina de Quatro Estados

O fluxo de voz opera em uma máquina determinística com quatro estados principais:

1. **`IDLE_LOCKED`**
   - Estado inicial aguardando um único clique/toque para obter permissão do microfone, inicializar o `AudioContext` nativo e carregar a lista de vozes do navegador.
   - Velocidade base do núcleo: `0.2×`.
2. **`STANDBY`**
   - Microfone ativo em modo de espera silenciosa (`pt-BR`), processando resultados parciais e finais em busca apenas da wake word `"centrum"` e variantes fonéticas toleradas (`sentrum`, `centrun`, `sentrun`, `centron`, etc.).
   - Ao detectar `"centrum"`, dispara um chime ascendente suave (após pausar o microfone), inicia o onboarding de saudação (se ainda não configurado) ou cumprimenta com a saudação salva e transiciona para `ACTIVE_LISTENING`.
3. **`ACTIVE_LISTENING`**
   - Escuta ativa do usuário (`1.2×` na esfera, acelerando profundidade do campo estelar).
   - **Pausas naturais**: aguarda a finalização do segmento somada a um debounce de silêncio de `1.3s` antes de processar a frase, permitindo respiros no meio da fala.
   - **Interceptação prioritária de `"encerre"`**: avaliada em resultados parciais e finais (inclusive enquanto `Pensando...`), cancelando timers, abortando chamadas em voo e retornando para `STANDBY` com chime descendente.
   - **Roteamento local antes do Gemini**: comandos de saudação, limitações, resumo/limpeza de memória, repetição e ajuste de volume/velocidade são atendidos localmente sem custo de cota.
   - **Estado de pensamento (`isThinking`)**: acelera o núcleo para `3.0×` com efeito de vórtice cósmico convergente enquanto aguarda resposta do servidor; possui limpeza garantida em `try / catch / finally` para evitar travamentos em `"Pensando..."`.
4. **`SPEAKING`**
   - **Proteção contra eco**: antes de chamar `speechSynthesis.speak()`, o `SpeechRecognition` é completamente interrompido (`recognition.stop()`).
   - As partículas vibram em sincronia com os eventos `onboundary` e cadência da fala (`1.5×`), emitindo ondas expansivas no espaço ao redor.
   - Ao término (`utterance.onend`, com fallback por `onerror` e watchdog), a captura do microfone é retomada com segurança.

### Resiliência a Erros de Rede
Erros `network` consecutivos no `SpeechRecognition` aplicam backoff progressivo (`1s`, `2s`, `4s`) e acionam um disjuntor após 4 falhas seguidas, permitindo tentativa manual imediata por toque na tela.

---

## 3. Modelo Gemini (`gemini-3.8-flash`)

- Todas as consultas conversacionais são enviadas ao modelo **`gemini-3.8-flash`** via `@google/genai` no servidor (`server.ts`).
- A saída usa `responseMimeType: "application/json"` com `responseSchema` contendo `reply` e `learnedMemories`.
- A `systemInstruction` é otimizada para **síntese de fala (`speechSynthesis` em `pt-BR`)**:
  - Postura calma, cordial e articulada em português do Brasil.
  - Frases curtas (1 a 3 por padrão) com pontuações naturais para pausas de respiração.
  - Expansão obrigatória por extenso de números, porcentagens, siglas e abreviações.
  - Proibição estrita de markdown, listas, parênteses, links ou emojis.
  - Injeção dinâmica da saudação personalizada (`customGreeting`) e das memórias salvas.

---

## 4. Memória Local Custo Zero (`centrum_memoria_usuario`)

Para preservar privacidade local e evitar custos de banco de dados na fase de protótipo, os dados são mantidos no `localStorage` do navegador:

- **Chave principal de memória**: `centrum_memoria_usuario`
  - Estrutura JSON categorizada:
    - `customGreeting`: saudação/tratamento preferido (`string | null`)
    - `preferences`: preferências do usuário (`string[]`)
    - `userFacts`: fatos pessoais mencionados (`string[]`)
    - `corrections`: regras de estilo e correções capturadas implicitamente ou via modelo (`string[]`)
  - **Limite de tamanho**: orçamento limitado a aproximadamente **1.500 caracteres** no total, descartando entradas mais antigas primeiro para manter o prompt leve dentro da cota gratuita.
  - **Migração transparente**: ao carregar, caso `centrum_memoria_usuario` não exista mas exista a chave legada `jarvis_memoria_usuario`, os dados são copiados automaticamente para a nova chave e a antiga é removida. Também oferece retrocompatibilidade com strings simples, listas JSON antigas e objetos planos.
- **Chave de configurações de voz**: `centrum_voz_config`
  - Persiste `volume` (`0.3` a `1.0`, padrão `1.0`), `rate` (`0.75` a `1.4`, padrão `1.02`) e `pitch` (`1.0`).

---

## 5. Capacidades Atuais vs. Limitações

### Capacidades Implementadas
- Operação 100% por voz em `pt-BR` sem formulários de texto.
- Ativação por `"Centrum"` (com tolerância fonética) e interrupção imediata por `"encerre"`.
- Feedback sonoro nativo via Web Audio API (chimes de despertar e encerramento) sem arquivos externos.
- Onboarding automático de saudação personalizada com possibilidade de alteração posterior por voz.
- Comandos locais com gasto zero de API (memória, repetição, volume/velocidade, status da voz e diagnóstico de limitações).
- Aprendizado contínuo com memória estruturada e captura implícita de correções.
- Visualização autônoma em espaço profundo com 1.000 partículas em Canvas 60fps.

### Limitações Atuais (Protótipo Web)
Controladas explicitamente no módulo `limitationsAssistant.ts`:
1. **`searchEnabled: false`**: não realiza pesquisas na internet em tempo real nem acessa informações atualizadas após o corte de conhecimento do modelo.
2. **`unifiedVoiceAcrossDevices: false`**: depende da engine `speechSynthesis` de cada navegador/sistema operacional, variando o timbre e a naturalidade entre dispositivos.
3. **`crossDeviceMemorySync: false`**: a memória reside exclusivamente no `localStorage` do navegador atual, não sendo compartilhada entre aparelhos ou sessões anônimas.
4. **`githubLawsEnabled: false`**: não consulta automaticamente legislações ou repositórios externos no GitHub.

---

## 6. Evolução Planejada

Os próximos marcos previstos para transformar o protótipo em um produto completo incluem:

1. **Aplicativo Dedicado Desktop e Mobile**: empacotamento ou construção em cliente dedicado (PWA avançado, desktop ou aplicativo móvel nativo) com ativação em segundo plano mais estável do que a Web Speech API de navegador.
2. **Voz Unificada e Baixa Latência com Modelos Google**: migração gradual da síntese local do navegador para vozes neurais consistentes entre plataformas (via modelos TTS da família Gemini/Google ou Gemini Live API para conversação de áudio nativa em tempo real).
3. **Sincronização Opcional de Memória e Preferências**: camada autenticada opcional para sincronizar `customGreeting`, preferências e histórico entre celular e computador com controle explícito do usuário.
4. **Ferramentas Externas Controladas**: ativação gradual de pesquisa web em tempo real (Search Grounding) e conectores especializados para consulta documental/jurídica conforme o roadmap do assistente.
