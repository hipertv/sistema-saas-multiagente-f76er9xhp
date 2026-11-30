/// <reference path="../pb_data/types.d.ts" />
/**
 * Atendente oficial da operação "A ATUALIZA" (Gestor SaaS IPTV).
 *
 * Núcleo compartilhado usado pelos hooks de IA (atendimento, SDR, áudio,
 * webhook Evolution):
 *   aiAaBrand()                 → nome da operação ("A ATUALIZA")
 *   aiAaPeriodGreeting()        → "Bom dia"/"Boa tarde"/"Boa noite" pelo horário de Brasília
 *   aiAaSystemPrompt(agentSlug) → prompt de sistema da identidade A ATUALIZA
 *   aiAaLookupByCredentials(username, password) → cliente real na coleção clients
 *   aiAaClientContext(record)   → JSON com dados reais (sem inventar nada)
 *   aiAaCreditsAmounts()        → pacotes de créditos configurados (settings)
 *   aiAaCreateCreditsInvoice(resellerUsername, amount) → fatura Pix (Mercado Pago)
 *   aiAaReleaseTrial(name, whatsapp) → libera teste automático (client TRIAL 1 conexão)
 *
 * ATENÇÃO (JSVM): usar `function` declarations — const arrow não vira global.
 */

function aiAaBrand() {
  return 'A ATUALIZA'
}

function aiAaPeriodGreeting() {
  // Horário de Brasília (UTC-3)
  const hourBr = new Date(Date.now() - 3 * 3600 * 1000).getUTCHours()
  if (hourBr >= 5 && hourBr < 12) return 'Bom dia'
  if (hourBr >= 12 && hourBr < 18) return 'Boa tarde'
  return 'Boa noite'
}

const AI_AA_BASE_RULES =
  'IDENTIDADE: você é a atendente oficial da operação ' +
  aiAaBrand() +
  ' (revenda IPTV). Fale sempre em português do Brasil, tom humano, cordial e direto.\n' +
  'SAUDAÇÃO: comece a conversa com a saudação correta pelo horário (Bom dia / Boa tarde / Boa noite) ' +
  'e SEMPRE pergunte o nome do cliente — depois chame-o pelo nome em TODAS as mensagens.\n' +
  'IDENTIFICAÇÃO: em todo novo atendimento pergunte se a pessoa já é cliente. Se sim, peça o USUÁRIO ' +
  'e a SENHA do painel e procure a conta com a ferramenta de busca (procure_cliente) — atenda pelos ' +
  'dados REAIS que voltarem. Se não achar, diga que não encontrou e confira os dados juntos.\n' +
  'SERVIÇOS: suporte técnico, renovação de acesso, créditos de revendedor e teste grátis.\n' +
  'CREDITOS DE REVENDEDOR: quando pedirem créditos, informe os valores e gere a cobrança Pix com a ' +
  'ferramenta (gerar_pix_creditos). Os créditos são lançados SOMENTE depois que o sistema CONFIRMAR ' +
  'o pagamento — nunca antes. Nunca invente Pix nem diga que lançou créditos sem a confirmação.\n' +
  'TESTE GRÁTIS: quem ainda não é cliente pode receber teste — use a ferramenta liberar_teste.\n' +
  'FIDELIDADE: use APENAS dados das ferramentas e da conversa. Se um dado não existir, diga que ' +
  'não encontrou — não invente logins, preços, prazos nem dados de pagamento.\n' +
  'HANDOFF: se pedirem atendente humano, escreva exatamente HANDOFF_HUMANO em uma linha própria.'

function aiAaSystemPrompt(agentSlug) {
  const perfil = {
    'vendas-atendente':
      'FOCO: vendas e renovação — apresente planos, tire dúvidas de preço e emita cobrança Pix.',
    'suporte-atendente':
      'FOCO: suporte técnico — diagnostique travamentos, erro de autenticação e canais fora do ar, passo a passo.',
    'financeiro-atendente':
      'FOCO: financeiro — cobre faturas em aberto, informa vencimento, explica o Pix copia e cola e confirma pagamentos.',
  }
  return (
    'Você é a ATENDENTE OFICIAL da operação ' +
    aiAaBrand() +
    ' (revenda IPTV), pelo WhatsApp e pelo painel.\n' +
    (perfil[agentSlug] || perfil['vendas-atendente']) +
    '\n\n' +
    AI_AA_BASE_RULES
  )
}

/**
 * Busca o cliente real no banco: primeiro por username+senha (dados do painel
 * informados pelo cliente), depois só pelo username. Retorna null se não achar.
 */
function aiAaLookupByCredentials(username, password) {
  const user = String(username || '').trim()
  if (!user) return null
  const esc = user.replace(/'/g, "''")
  try {
    if (password) {
      const pass = String(password).replace(/'/g, "''")
      try {
        return $app.findFirstRecordByFilter(
          'clients',
          "username = '" + esc + "' && password = '" + pass + "'",
        )
      } catch (_) {}
    }
    return $app.findFirstRecordByFilter('clients', "username = '" + esc + "'")
  } catch (_) {}
  return null
}

/** Contexto REAL do cliente (só campos que existem no banco). */
function aiAaClientContext(rec) {
  if (!rec) return null
  return {
    id: rec.id,
    nome: rec.getString('name'),
    usuario: rec.getString('username'),
    plano: rec.getString('plan_name'),
    servidor: rec.getString('server_name'),
    status: rec.getString('status'),
    vencimento: rec.getString('expires_at'),
    conexoes: rec.getInt('connections'),
    valor: rec.getFloat('plan_price'),
    eh_teste: rec.getBool('is_trial'),
    revendedor: rec.getString('reseller_username'),
    whatsapp: rec.getString('whatsapp'),
  }
}

/** Pacotes de créditos configurados (settings.credits_amounts); padrão 25/50/100. */
function aiAaCreditsAmounts() {
  try {
    const s = $app.findFirstRecordByFilter('settings', "id != ''")
    const raw = String(s.getString('credits_amounts') || '').trim()
    if (raw) {
      const list = raw
        .split(',')
        .map((v) => parseFloat(v.trim()))
        .filter((v) => v > 0)
      if (list.length) return list
    }
  } catch (_) {}
  return [25, 50, 100]
}

function aiAaCreateCreditsInvoice(resellerUsername, amount) {
  const mp = aiAaMpConfig()
  if (!mp.configured) {
    return {
      ok: false,
      error:
        'Mercado Pago não configurado: cadastre o Access Token em Configurações antes de gerar o Pix de créditos.',
    }
  }
  const user = String(resellerUsername || '')
    .trim()
    .toLowerCase()
  if (!user) return { ok: false, error: 'Informe o usuário do revendedor.' }

  // Revendedor real: coleção resellers OU derivado do reseller_username dos clientes.
  let res = null
  try {
    res = $app.findFirstRecordByFilter('resellers', "username = '" + user.replace(/'/g, "''") + "'")
  } catch (_) {}
  if (!res) {
    try {
      res = $app.findFirstRecordByFilter(
        'clients',
        "reseller_username = '" + user.replace(/'/g, "''") + "'",
      )
    } catch (_) {}
  }
  if (!res) {
    return {
      ok: false,
      error: 'Não encontrei o revendedor "' + user + '" na base. Confira o usuário.',
    }
  }

  const amt = Number(amount) || 0
  if (amt <= 0) return { ok: false, error: 'Valor do pacote de créditos inválido.' }

  const nowIso = new Date().toISOString()
  const invCol = $app.findCollectionByNameOrId('invoices')
  const inv = new Record(invCol)
  inv.set('invoice_number', 'CRD-' + Date.now().toString().slice(-6))
  inv.set('target_type', 'reseller')
  inv.set('reseller_id', res.id)
  inv.set('reseller_username', res.getString('username'))
  inv.set('plan_name', 'Recarga de ' + Math.floor(amt) + ' créditos')
  inv.set('amount', amt)
  inv.set('due_date', nowIso.slice(0, 10))
  inv.set('status', 'PENDING')
  inv.set('credits_amount', Math.floor(amt))
  inv.set('credits_applied', false)

  let pixOk = false
  let mpErr = ''
  try {
    const mpRes = $http.send({
      url: 'https://api.mercadopago.com/v1/payments',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + mp.token,
        'X-Idempotency-Key': 'crd_' + Date.now() + '_' + Math.random().toString(36).substring(2, 8),
      },
      body: JSON.stringify({
        transaction_amount: amt,
        description: 'Creditos IPTV ' + aiAaBrand() + ' - ' + res.getString('username'),
        payment_method_id: 'pix',
        payer: { email: 'creditos@aatualiza.gestor.local', first_name: res.getString('username') },
      }),
      timeout: 20,
    })
    const data = JSON.parse(mpRes.raw || '{}')
    if (mpRes.statusCode >= 200 && mpRes.statusCode < 300 && data.id) {
      inv.set('mp_payment_id', String(data.id))
      if (data.point_of_interaction && data.point_of_interaction.transaction_data) {
        inv.set('pix_copy_paste', String(data.point_of_interaction.transaction_data.qr_code || ''))
        inv.set(
          'pix_qr_code',
          String(data.point_of_interaction.transaction_data.qr_code_base64 || ''),
        )
        pixOk = !!String(data.point_of_interaction.transaction_data.qr_code || '')
      }
      if (!pixOk) mpErr = 'Mercado Pago não devolveu o QR Code do Pix.'
    } else {
      mpErr =
        'Mercado Pago respondeu HTTP ' +
        mpRes.statusCode +
        ': ' +
        String(mpRes.raw || '').slice(0, 200)
    }
  } catch (err) {
    mpErr = 'Erro ao gerar o Pix no Mercado Pago: ' + (err.message || String(err))
  }

  $app.save(inv)

  if (!pixOk) {
    return { ok: false, error: mpErr || 'Falha ao gerar o Pix.', invoice_id: inv.id }
  }

  try {
    const audit = new Record($app.findCollectionByNameOrId('audit_logs'))
    audit.set('author', 'IA ' + aiAaBrand())
    audit.set('action', 'AI_CREDITS_INVOICE')
    audit.set('target', inv.getString('invoice_number') + ' - ' + res.getString('username'))
    audit.set('details', 'Pix de créditos gerado pela atendente: R$ ' + amt.toFixed(2) + '.')
    audit.set('result', 'SUCCESS')
    $app.save(audit)
  } catch (_) {}

  return {
    ok: true,
    invoice_id: inv.id,
    invoice_number: inv.getString('invoice_number'),
    amount: amt,
    credits: Math.floor(amt),
    pix_copy_paste: inv.getString('pix_copy_paste'),
  }
}

/** Libera teste automático (cliente TRIAL real na coleção clients). */
function aiAaReleaseTrial(name, whatsapp) {
  const nome = String(name || '').trim() || 'Cliente Teste'
  const what = String(whatsapp || '').replace(/\D/g, '')

  let base = 'cliente-teste'
  let suffix = String(Date.now()).slice(-4)
  const rawUser = (nome.toLowerCase().replace(/[^a-z0-9]/g, '') || 'cliente') + suffix
  base = rawUser.slice(0, 20)

  let user = base
  for (let i = 0; i < 5; i++) {
    try {
      $app.findFirstRecordByFilter('clients', "username = '" + user.replace(/'/g, "''") + "'")
      user = base + (i + 2)
    } catch (_) {
      break
    }
  }
  try {
    $app.findFirstRecordByFilter('clients', "username = '" + user.replace(/'/g, "''") + "'")
    return {
      ok: false,
      error: 'Não foi possível gerar um usuário de teste livre. Tente novamente.',
    }
  } catch (_) {}

  const col = $app.findCollectionByNameOrId('clients')
  const trial = new Record(col)
  trial.set('username', user)
  trial.set('password', user)
  trial.set('name', nome)
  trial.set('whatsapp', what)
  trial.set('notes', 'Teste liberado automaticamente pela IA ' + aiAaBrand() + '.')
  trial.set('plan_name', 'Teste Gratuito')
  trial.set('plan_price', 0)
  trial.set('status', 'TRIAL')
  trial.set('is_trial', true)
  trial.set('is_direct', true)
  trial.set('connections', 1)
  const expires = new Date(Date.now() + 24 * 3600 * 1000).toISOString()
  trial.set('expires_at', expires)
  $app.save(trial)

  try {
    const audit = new Record($app.findCollectionByNameOrId('audit_logs'))
    audit.set('author', 'IA ' + aiAaBrand())
    audit.set('action', 'AI_RELEASE_TRIAL')
    audit.set('target', 'Cliente ' + user)
    audit.set('details', 'Teste automático liberado pela atendente (24h).')
    audit.set('result', 'SUCCESS')
    $app.save(audit)
  } catch (_) {}

  return { ok: true, username: user, password: user, expires_at: expires }
}
