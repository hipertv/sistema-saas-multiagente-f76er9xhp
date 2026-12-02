///
/// Cobrança automática: avalia diariamente os clientes e gera um registro em
/// `billing_messages` para cada gatilho (3 dias antes, no vencimento, suspenso,
/// 3 dias após vencimento sem pagamento). O envio usa a Evolution API
/// (credenciais em `ai_settings`); sem credenciais o registro fica PENDENTE.
///
/// IMPORTANTE (JSVM do PocketBase): callbacks de cron rodam em outro pool de
/// VM — funções/const do topo do arquivo NÃO são visíveis dentro do callback.
/// Por isso TODA a lógica (helpers e fluxo) vive inline no callback do cronAdd.
/// (Mesmo padrão do sigma_sync.pb.js.)
///

cronAdd('billing_automation_daily', '0 9 * * *', () => {
  function dayIndex(date) {
    return Math.floor(
      Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) / 86400000,
    )
  }
  function formatDate(date) {
    const dd = String(date.getUTCDate()).padStart(2, '0')
    const mm = String(date.getUTCMonth() + 1).padStart(2, '0')
    return dd + '/' + mm + '/' + date.getUTCFullYear()
  }
  function formatMoney(value) {
    return (
      'R$ ' +
      Number(value || 0)
        .toFixed(2)
        .replace('.', ',')
    )
  }
  function render(text, vars) {
    return String(text || '').replace(/\{\{\s*(\w+)\s*\}\}/g, (match, key) =>
      vars[key] != null ? String(vars[key]) : match,
    )
  }
  function evoConfig() {
    let url = ''
    let key = ''
    let instance = ''
    try {
      const s = $app.findFirstRecordByFilter('ai_settings', "id != ''")
      url = String(s.getString('evolution_api_url') || '').replace(/\/+$/, '')
      key = String(s.getString('evolution_api_key') || '')
      instance = String(s.getString('evolution_instance') || '')
    } catch (err) {
      // sem registro de configuração: envio fica pendente
    }
    return { url: url, key: key, instance: instance }
  }
  function sendViaEvolution(evo, number, text) {
    if (!evo.url || !evo.key || !evo.instance)
      return { status: 'PENDENTE', error: 'Evolution não configurada' }
    const digits = String(number || '').replace(/\D/g, '')
    if (!digits) return { status: 'ERRO', error: 'Cliente sem WhatsApp cadastrado' }
    try {
      const res = $http.send({
        url: evo.url + '/message/sendText/' + encodeURIComponent(evo.instance),
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: evo.key },
        body: JSON.stringify({ number: digits, text: text }),
        timeout: 20,
      })
      if (res.statusCode >= 200 && res.statusCode < 300) return { status: 'ENVIADO', error: '' }
      return {
        status: 'ERRO',
        error: 'HTTP ' + res.statusCode + ': ' + JSON.stringify(res.json || {}).slice(0, 300),
      }
    } catch (err) {
      return { status: 'ERRO', error: String(err && err.message ? err.message : err).slice(0, 300) }
    }
  }
  function findByTrigger(trigger) {
    const found = $app.findRecordsByFilter(
      'billing_templates',
      'trigger = "' + trigger + '"',
      '',
      0,
      0,
    )
    return found && found.length ? found[0] : null
  }

  try {
    const evo = evoConfig()
    const clients = $app.findRecordsByFilter('clients', "status != 'INACTIVE'", '', 0, 0)
    const today = dayIndex(new Date())
    const messagesCol = $app.findCollectionByNameOrId('billing_messages')
    let created = 0

    for (const c of clients) {
      if (c.getBool('sigma_removed')) continue
      const expRaw = c.getString('expires_at')
      if (!expRaw) continue
      const exp = new Date(expRaw)
      if (isNaN(exp.getTime())) continue

      const diff = dayIndex(exp) - today
      const status = c.getString('status')
      const triggers = []
      if (diff === 3) triggers.push('BEFORE_3D')
      if (diff === 0) triggers.push('DUE_DAY')
      if (status === 'BLOCKED') triggers.push('SUSPENDED')
      if (diff === -3 && status === 'EXPIRED') triggers.push('AFTER_3D')

      for (const trigger of triggers) {
        const tpl = findByTrigger(trigger)
        if (!tpl || !tpl.getBool('active')) continue
        const dedupe = trigger + ':' + c.id + ':' + expRaw.slice(0, 10)
        let already = false
        try {
          $app.findFirstRecordByFilter('billing_messages', "dedupe_key = '" + dedupe + "'")
          already = true
        } catch (err) {
          already = false
        }
        if (already) continue

        const name = c.getString('name') || c.getString('username')
        const message = render(tpl.getString('body'), {
          nome: name,
          plano: c.getString('plan_name'),
          vencimento: formatDate(exp),
          valor: formatMoney(c.getFloat('plan_price')),
        })
        const result = sendViaEvolution(evo, c.getString('whatsapp'), message)

        const rec = new Record(messagesCol)
        rec.set('dedupe_key', dedupe)
        rec.set('trigger', trigger)
        rec.set('client_id', c.id)
        rec.set('client_username', c.getString('username'))
        rec.set('client_name', name)
        rec.set('whatsapp', c.getString('whatsapp'))
        rec.set('message', message)
        rec.set('status', result.status)
        rec.set('error', result.error)
        rec.set('due_date', expRaw)
        rec.set('sent_at', result.status === 'ENVIADO' ? new Date().toISOString() : '')
        $app.save(rec)
        created++
      }
    }
    console.log('[billing] mensagens geradas: ' + created)
  } catch (err) {
    console.log('[billing] erro na cobrança automática: ' + err)
  }
})
