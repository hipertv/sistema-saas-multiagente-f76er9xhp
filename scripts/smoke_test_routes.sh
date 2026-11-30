#!/usr/bin/env bash
# -----------------------------------------------------------------------------
# Smoke test das rotas da atendente "A ATUALIZA" (SaaS IPTV)
#
# Executa as chamadas que a rodada de verificação não pôde emitir (o agente
# não tinha ferramenta de POST) e imprime status HTTP + corpo de cada rota.
# NÃO altera dados de produção além de criar 1 conversa/mensagens de teste
# (limpeza manual via painel: coleções agent_conversations / agent_messages).
#
# Uso:
#   BACKEND_URL=https://... USER_EMAIL=... USER_PASSWORD=... ./scripts/smoke_test_routes.sh
#
# USER_EMAIL/USER_PASSWORD: usuário do painel (rota de chat exige auth).
# Webhooks não exigem auth.
# -----------------------------------------------------------------------------
set -uo pipefail

BACKEND_URL="${BACKEND_URL:?Defina BACKEND_URL (ex.: https://sistema-saas-multiagente-a52e1.shrd01.internal.goskip.dev)}"
USER_EMAIL="${USER_EMAIL:-}"
USER_PASSWORD="${USER_PASSWORD:-}"

step() { printf '\n=== %s ===\n' "$1"; }
call() { # method path body
  local method="$1" path="$2" body="${3:-}"
  if [ -n "$body" ]; then
    curl -s -o /tmp/smoke_body -w '%{http_code}' -X "$method" \
      -H 'Content-Type: application/json' -d "$body" "$BACKEND_URL$path"
  else
    curl -s -o /tmp/smoke_body -w '%{http_code}' -X "$method" "$BACKEND_URL$path"
  fi
}
show() { echo "HTTP $1"; cat /tmp/smoke_body; echo; }

TOKEN=""
if [ -n "$USER_EMAIL" ] && [ -n "$USER_PASSWORD" ]; then
  step "Autenticação (auth-with-password)"
  code=$(call POST /api/collections/users/auth-with-password \
    "{\"identity\":\"$USER_EMAIL\",\"password\":\"$USER_PASSWORD\"}")
  TOKEN=$(python3 -c 'import json,sys; print(json.load(open("/tmp/smoke_body")).get("token",""))' 2>/dev/null || true)
  echo "HTTP $code — token ${TOKEN:+obtido}${TOKEN:-NÃO obtido}"
fi

step "1. POST /backend/v1/atendimento/chat (mensagem simulada de cliente)"
if [ -n "$TOKEN" ]; then
  code=$(curl -s -o /tmp/smoke_body -w '%{http_code}' -X POST \
    -H "Authorization: $TOKEN" -H 'Content-Type: application/json' \
    -d '{"message":"Bom dia, quero colocar créditos","contact_name":"Teste Smoke","contact_whatsapp":"5511999990001","agent_slug":"vendas-atendente"}' \
    "$BACKEND_URL/backend/v1/atendimento/chat")
  show "$code"
else
  code=$(call POST /backend/v1/atendimento/chat '{"message":"Bom dia, quero colocar créditos"}')
  show "$code  (sem token: espera-se 401 estruturado)"
fi

step "2. POST /backend/v1/webhooks/mercadopago (corpo vazio)"
code=$(call POST /backend/v1/webhooks/mercadopago '{}')
show "$code"

step "3. POST /backend/v1/webhooks/evolution (payload simulado de WhatsApp)"
code=$(call POST /backend/v1/webhooks/evolution '{
  "data": {
    "key": {"remoteJid": "5511999990002@s.whatsapp.net", "fromMe": false},
    "pushName": "Cliente Teste",
    "message": {"conversation": "Oi, quero colocar créditos"}
  }
}')
show "$code"

step "4. POST /backend/v1/atendimento/check-payment (payload simulado)"
code=$(call POST /backend/v1/atendimento/check-payment '{"invoice_id":"inexistente"}')
show "$code"

step "5. POST /backend/v1/sdr/lead-message (mensagem simulada de lead)"
if [ -n "$TOKEN" ]; then
  code=$(curl -s -o /tmp/smoke_body -w '%{http_code}' -X POST \
    -H "Authorization: $TOKEN" -H 'Content-Type: application/json' \
    -d '{"message":"Quero saber os planos"}' \
    "$BACKEND_URL/backend/v1/sdr/lead-message")
  show "$code"
else
  code=$(call POST /backend/v1/sdr/lead-message '{"message":"Quero saber os planos"}')
  show "$code  (sem token: espera-se 401 estruturado)"
fi

step "Fim — verifique acima: nenhuma rota deve devolver 500 com stack."
