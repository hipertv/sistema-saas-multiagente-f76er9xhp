# Gestor SaaS IPTV — A ATUALIZA

Sistema SaaS completo de gestão IPTV conectado ao painel **Sigma**, com CRM, SDR inteligente, atendimento multiagentes (atendente virtual **A ATUALIZA**), motores Multi-LLM, atendimento por áudio, checkout transparente do Mercado Pago e automações pela Evolution API (WhatsApp).

> 📦 O projeto está na versão **v0.0.32** — veja o [Histórico de versões](#-histórico-de-versões).

---

## ✨ Funcionalidades

### 🖥️ Painel administrativo
- **Dashboard** animado com gráficos (novos clientes, vencimentos, receita, tickets) e filtros rápidos (7/30/90 dias).
- **Clientes** — lista completa com busca, filtros por status (ativo, vencido, trial), vencimento e ações rápidas.
- **Revendedores** — visão de revendedores derivados dos clientes (enquanto o endpoint `/resellers` do Sigma não estiver liberado para o token atual).
- **Planos & Servidores** — gestão dos planos e servidores importados do Sigma.
- **Cobranças & Pix** — criação de faturas, cobrança via Pix, confirmação e renovação de cliente.
- **Financeiro** — pagamentos recebidos e despesas da operação.
- **Auditoria** — registro de ações (visualização de relatórios, operações críticas, etc.).
- **Configurações** — credenciais das integrações, testes de conexão e sincronização Sigma.

### 📊 Relatório de Vendas por Revendedor
- Comparação entre dois períodos com **variação %** e **gráfico comparativo** por revendedor.
- Exportação e filtros por período personalizado.

### 🎯 CRM e SDR inteligente
- **Pipeline de leads** com etapas de qualificação (novos, em negociação, convertidos, perdidos).
- **SDR de IA** que envia mensagens de abordagem, responde o lead, registra interações e sugere follow-up.
- **Logs de SDR** com a análise e a resposta geradas a cada mensagem.

### 🤖 Atendente virtual "A ATUALIZA"
Atendente de IA oficial da operação, com regras base compartilhadas entre os perfis (vendas, suporte e financeiro):
- **Saudação por horário** (bom dia / boa tarde / boa noite).
- **Pergunta e usa o nome do cliente** durante a conversa.
- **Identifica o cliente** pelo usuário e senha do painel Sigma antes de mexer em dados.
- **Suporte** e **renovação** de assinatura.
- **Liberação automática de teste (trial) de 24h** nos fluxos de SDR e atendimento.
- **Venda de créditos com Pix**: a fatura é criada com `credits_applied = false` e o crédito só é lançado **após a confirmação real do pagamento no Mercado Pago** (consulta da cobrança ou webhook de pagamento).

### 🧠 Motores Multi-LLM
- **OpenAI**, **Gemini** e **gateway nativo do Skip Cloud** — selecionáveis em `Motores IA`, com teste de conexão por motor.
- O gateway nativo do Skip Cloud cobre a operação **sem precisar de chave própria** dos provedores.

### 🎙️ Atendimento por áudio
- Mensagens de áudio transcritas e respondidas pela IA.
- Conversão de resposta em áudio via **ElevenLabs** (opcional).

### 🔌 Integrações
- **Sigma API** — importação de clientes, planos e servidores, além de sincronização e renovação (`/me`, `/servers`, `/resellers`, `/users`, `/user-renew`).
- **Mercado Pago** — geração de Pix e webhook de confirmação de pagamento.
- **Evolution API** — envio e recebimento de mensagens no WhatsApp, com webhook ligado ao pipeline da A ATUALIZA.

---

## 🏗️ Arquitetura

```
Frontend (React + Vite + TypeScript + Tailwind/shadcn/ui)
        │  PocketBase JS SDK
        ▼
Backend PocketBase (Skip Cloud)
        ├── pocketbase/migrations/   # esquema + seeds (JS migrations)
        └── pocketbase/hooks/        # lógica de servidor (JSVM)
              ├── iptv_saas.pb.js              # integração Sigma (importação, sync, renovação)
              ├── ai_atendente_aatualiza.pb.js # núcleo da atendente A ATUALIZA
              ├── ai_llm_common.pb.js          # camada comum de chamadas LLM
              ├── ai_sdr.pb.js                 # SDR de IA (qualificação de leads)
              ├── ai_atendimento.pb.js         # rota de atendimento/chat
              ├── ai_audio.pb.js               # transcrição/resposta por áudio
              ├── ai_evolution.pb.js           # webhook do WhatsApp (Evolution API)
              ├── ai_checkout.pb.js            # checkout e Pix (Mercado Pago)
              └── ai_motors.pb.js              # gestão dos motores LLM
```

- **Banco**: PocketBase, com coleções de clientes, revendedores, planos, servidores, faturas (`invoices`), pagamentos, despesas, auditoria (`audit_logs`), conversas/mensagens de agente (`agent_conversations` / `agent_messages`), leads de CRM, configurações (`settings`, `ai_settings`) e usuários do painel.
- **Segurança das rotas de IA**: as rotas de atendimento/chat exigem autenticação do painel; o script de smoke test autentica antes dos POSTs.
- **Testes de rota**: `scripts/smoke_test_routes.sh` dispara os POSTs das rotas principais (chat SDR, atendimento, áudio, webhook Evolution, webhook Mercado Pago) e registra os status HTTP.

> ⚠️ **JSVM do PocketBase**: só declarações `function` no topo de `pb_hooks` viram globais compartilhadas entre arquivos — `const` arrow functions não vazam entre módulos.

---

## 🔑 Credenciais e configuração

Tudo é cadastrado pela tela **Configurações** do painel (coleções `settings` / `ai_settings`) — nada de segredos no código. O que precisa existir para cada recurso funcionar:

| Recurso | O que cadastrar | O que libera |
|---|---|---|
| **Sigma** | Chave de API + token do painel (`pnl_...`); base `https://atualiza.sigmab.pro/api/integration/v1` com autenticação `Bearer` | Importação de clientes/planos/servidores, sincronização, identificação da A ATUALIZA, renovação |
| **Mercado Pago** | Access token + chave pública | Pix real nas faturas de créditos/renovação + webhook de confirmação (lançamento de crédito e renovação automática) |
| **Evolution API** | URL, chave e instância | Envio e recebimento de mensagens no WhatsApp |
| **OpenAI / Gemini** | Opcional — apenas se quiser usar provedores próprios | Motores alternativos de LLM |
| **ElevenLabs** | Opcional | Resposta em áudio no atendimento por voz |

Sem o Mercado Pago cadastrado, as faturas são criadas **sem Pix real**; sem o token Sigma com permissão de `/resellers`, os revendedores aparecem apenas derivados dos clientes.

---

## 🚀 Como rodar / fazer upgrade

> **Importante**: o backend PocketBase, as migrações e os hooks são gerenciados pelo **Skip Cloud** — o deploy deles acontece junto com cada commit do projeto. O frontend roda localmente com os passos abaixo.

### 1. Clonar e instalar

```bash
git clone <url-do-repositorio>
cd <pasta-do-projeto>
npm install
```

### 2. Desenvolvimento

```bash
npm run dev        # ou npm start — abre em http://localhost:5173
```

### 3. Build de produção

```bash
npm run build      # gera a pasta dist/
npm run preview    # pré-visualiza a build localmente
```

### 4. Qualidade de código

```bash
npm run lint       # oxlint
npm run format     # oxfmt
```

### 5. Testar as rotas do backend

```bash
bash scripts/smoke_test_routes.sh
```

O script autentica no `/api/collections/users/auth-with-password` antes dos POSTs protegidos.

### 6. Sugerir upgrades

- Abra uma issue ou envie um pull request descrevendo a melhoria.
- Novas versões são entregues como commits `vX.Y.Z` (a versão atual é a **v0.0.28**).
- Mudanças de esquema do banco entram **somente** por arquivos novos em `pocketbase/migrations/` — nunca altere coleções pelo código da aplicação.

---

## ⚠️ Limitações conhecidas

- **Endpoint `/resellers` do Sigma responde HTTP 404** para o token atual (permissão não liberada no plano Sigma). Enquanto isso, a página de **Revendedores** funciona com dados **derivados dos clientes** (`clients.reseller_username`), e créditos/mensalidades dos revendedores derivados ficam indisponíveis até a liberação.
- **Faturas sem Pix real** enquanto o Mercado Pago não estiver cadastrado em Configurações — a cobrança é criada, mas o pagamento e o lançamento automático de crédito não acontecem.
- Os campos `settings.credits_amounts`, quando ausentes, fazem os valores de crédito caírem no padrão **25/50/100**.

---

## 📜 Histórico de versões

O projeto está na **v0.0.32**. Principais entregas até aqui:

| Versão (aprox.) | Entrega |
|---|---|
| v0.0.1 – v0.0.5 | Painel administrativo completo (Dashboard animado, Clientes, Financeiro, Auditoria, Configurações) e visual do produto |
| v0.0.6 – v0.0.10 | Cobranças & Pix, checkout transparente do Mercado Pago, Planos & Servidores |
| v0.0.11 – v0.0.14 | CRM + SDR inteligente, atendentes de atendimento e áudio, Motores IA (OpenAI/Gemini/gateway Skip Cloud) |
| v0.0.15 – v0.0.20 | Integração real com a API Sigma (importação e sincronização), Relatório de Vendas por Revendedor com comparação de períodos |
| v0.0.21 – v0.0.24 | Revendedores derivados dos clientes (contorno do 404 do `/resellers`), seeds e marcação de dados de exemplo |
| v0.0.25 – v0.0.28 | Núcleo da atendente **A ATUALIZA** ligado às rotas de SDR/atendimento/áudio, venda de créditos com confirmação no Mercado Pago, webhook da Evolution API reconectado e smoke test das rotas |
| v0.0.29 – v0.0.32 | README para o repositório GitHub, gestão CRUD de clientes e revendedores via API Sigma (6 rotas backend com fallback de compatibilidade, espelhamento local e auditoria) e reparo do build (marcador de conflito no Clientes) |

---

## 📄 Licença

Projeto proprietário da operação **A ATUALIZA**. Distribuição restrita à equipe autorizada.
