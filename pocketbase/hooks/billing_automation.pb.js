///
/// Cobrança automática: avalia diariamente os clientes e gera um registro em
/// `billing_messages` para cada gatilho (3 dias antes, no vencimento, suspenso,
/// 3 dias após vencimento sem pagamento). O envio usa a Evolution API
/// (credenciais em `ai_settings`); sem credenciais o registro fica PENDENTE.
///
/// A lógica fica inteira dentro do callback do cron: a JSVM não expõe funções
/// de topo para callbacks.
///

cronAdd('billing_automation_daily', '0 9 * * *', () => {
  try {
    const dayIndex = (date) =>
      Math.floor(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) / 86400000)
    const formatDate = (date) => {
      const dd = String(date.getUTCDate()).padStart(2, '0')
      const mm = String(date.getUTCMonth() + 1).padStart(2, '0')
      return dd + '/' + mm + '/' + date.getUTCFullYear()
    }
    const formatMoney = (value) => 'R$ ' + Number(value || 0).toFixed(2).replace('.', ',')
    const render = (text, vars) =>
      String(text || '').replace(/\{\{\s*(\w+)\s*\}\}/g, (match, key) =>
        vars[key] != null ? String(vars[key]) : match,
      )

    let evoUrl = ''
    let evoKey = ''
    let evoInstance = ''
    try {
      const s = $app.findFirstRecordByFilter('ai_settings', "id != ''")
      evoUrl = String(s.getString('evolution_api_url') || '').replace(/\/+$/, '')
      evoKey = String(s.getString('evolution_api_key') || '')
      evoInstance = String(s.getString('evolution_instance') || '')
    } catch (err) {
      // sem registro de configuração: envio fica pendente
    }
    const evoReady = !!(evoUrl && evoKey && evoInstance)

    const send = (number, text) => {
      if (!evoReady) return { status: 'PENDENTE', error: 'Evolution não configurada' }
      const digits = String(number || '').replace(/\D/g, '')
      if (!digits) return { status: 'ERRO', error: 'Cliente sem WhatsApp cadastrado' }
      try {
        const res = $http.send({
          url: evoUrl + '/message/sendText/' + encodeURIComponent(evoInstance),
          method: 'POST',
          headers: { 'Content-Type': 'application/json', apikey: evoKey },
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

    const templates = {}
    for (const t of $app.findRecordsByFilter('billing_templates', 'active = true', '', 0, 0)) {
      templates[t.getString('trigger')] = t
    }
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
        const tpl = templates[trigger]
        if (!tpl) continue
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
        const result = send(c.getString('whatsapp'), message)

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
