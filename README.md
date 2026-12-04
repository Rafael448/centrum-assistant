# Centrum

**Centrum** é um assistente pessoal 100% operado por voz em português do Brasil (`pt-BR`), sem campos de texto ou envio manual na interface. Ao redor de uma esfera central autônoma de 1.000 partículas em tom azul-geleira sobre espaço profundo, o sistema alterna fluidamente entre estados visuais e sonoros de espera, escuta, processamento e fala, utilizando o modelo `gemini-3.8-flash` no servidor.

---

## Principais Comandos de Voz

Todos os comandos abaixo utilizam normalização sem acentos e sem diferenciação entre maiúsculas e minúsculas.

### Ativação e Desativação
- **Ativar escuta (`STANDBY` → `ACTIVE_LISTENING`)**: diga **"Centrum"** (também reconhece variações fonéticas comuns como *"sentrum"*, *"centrun"*, *"sentrun"*, *"ei centrum"* ou *"ok centrum"*).
  - Na primeira ativação, caso ainda não exista uma saudação configurada, o Centrum pergunta como você prefere ser cumprimentado e salva a resposta localmente.
- **Desativar e voltar ao modo de espera (`ACTIVE_LISTENING` → `STANDBY`)**: diga **"encerre"**.
  - Possui prioridade máxima: interrompe temporizadores de pausa, cancela requisições em andamento ao Gemini, interrompe a fala atual e retorna ao modo de espera.

### Personalização de Saudação
- **"Mude minha saudação"** / **"Alterar saudação"** / **"Trocar saudação"**: solicita uma nova forma de cumprimento e atualiza a preferência salva na memória local.

### Memória Local (Zero Custo de API)
- **Consultar o que o assistente sabe**: **"O que você sabe sobre mim"**, **"Quais são minhas preferências"**, **"Resuma minha memória"**.
- **Limpar toda a memória**: **"Resetar memória"**, **"Apagar memória"**, **"Esqueça tudo o que aprendeu"**.
- **Aprendizado automático de correções**: frases de ajuste durante a conversa (como *"da próxima vez..."*, *"seja mais direto..."*, *"não é bem assim..."*) são detectadas localmente e salvas como regras de comportamento.

### Repetição e Ajustes de Voz (Zero Custo de API)
- **Repetir última resposta**: **"Repita"**, **"Pode repetir"**, **"Fale novamente"**.
- **Aumentar ou diminuir volume** (`0.3` a `1.0`): **"Fale mais alto"**, **"Fale mais baixo"**.
- **Aumentar ou diminuir velocidade** (`0.75` a `1.4`, mantendo `pitch` em `1.0`): **"Fale mais rápido"**, **"Fale mais devagar"**.
- **Consultar configurações atuais da voz**: **"Status da voz"**.

### Consulta de Limitações Atuais (Zero Custo de API)
- **"O que você ainda não consegue"**, **"O que você não consegue fazer"**, **"Quais são suas limitações"**, **"O que falta você fazer"**, **"O que você ainda não faz"**: responde imediatamente por voz listando os recursos ainda desabilitados no protótipo atual.

---

## Instalação e Execução Local

### 1. Pré-requisitos
- Node.js 20 ou superior
- Uma chave válida da API Gemini (Google AI Studio)

### 2. Configurar Variáveis de Ambiente
Copie o arquivo de exemplo `.env.example` para `.env` (ou `.env.local`) na raiz do projeto e substitua o valor de exemplo pela sua chave:

```bash
cp .env.example .env
```

No arquivo `.env`:

```env
GEMINI_API_KEY="SUA_CHAVE_AQUI"
APP_URL="http://localhost:3000"
```

> Nunca envie arquivos `.env` ou `.env.local` para o controle de versão.

### 3. Instalar Dependências e Rodar

```bash
npm install
npm run dev
```

O servidor Express integrado com Vite iniciará na porta **`3000`** (`http://localhost:3000`).

Para gerar o build de produção e executar:

```bash
npm run build
npm start
```

Para verificar tipos TypeScript:

```bash
npm run lint
```

---

## O que Cada Testador Precisa Saber

1. **Use Google Chrome ou Microsoft Edge**: o reconhecimento de voz contínuo (`SpeechRecognition`) e a síntese de fala (`speechSynthesis`) em `pt-BR` dependem das APIs Web Speech, cujo melhor suporte está no Chrome e no Edge (especialmente em desktop e Android).
2. **Toque ou clique uma vez para começar**: ao abrir a aplicação, ela inicia no estado `Aguardando ativação (toque uma vez para liberar o microfone)`. Navegadores exigem uma interação inicial do usuário para desbloquear microfone, síntese de fala e áudio Web Audio.
3. **Permita o acesso ao microfone**: aceite a solicitação de permissão do navegador; caso negue, o assistente permanecerá bloqueado até a liberação.
4. **Prefira um ambiente silencioso (ou fones de ouvido)**: ruídos de fundo podem gerar palavras parciais inesperadas ou interferir na detecção da palavra de ativação `"Centrum"`.
5. **Privacidade do `localStorage` — não dite dados sensíveis**: todas as memórias (`centrum_memoria_usuario`) e preferências de voz (`centrum_voz_config`) ficam gravadas apenas localmente no seu navegador, sem autenticação ou criptografia de conta. **Não dite senhas, números de cartão, documentos ou informações confidenciais.**
6. **Limitações atuais do protótipo**: nesta fase, o Centrum ainda **não realiza buscas na internet em tempo real** e **não garante exatamente a mesma voz sintética em todos os dispositivos ou navegadores** (pois usa as vozes nativas instaladas em cada sistema). Para detalhes técnicos e próximos passos, consulte [`docs/STATUS_E_ARQUITETURA.md`](docs/STATUS_E_ARQUITETURA.md).

## Fluxo de Desenvolvimento
- **`main`**: Código estável e validado. Não recebe commits diretos.
- **`dev`**: Área de testes e integração. Todas as alterações devem ser enviadas para esta branch e testadas antes de abrir um Pull Request para a `main`.
