/// <reference path="../pb_data/types.d.ts" />
/**
 * SDR Inteligente — qualificação de leads via agente nativo (sdr-qualifier)
 */

routerAdd('POST', '/backend/v1/sdr/lead-message', (c) => {
  const authRecord = c.auth
  if (!authRecord) return c.json(401, { success: false, message: 'Não autorizado' })

  let body = {}
  try {
    body = c.requestInfo().body || {}
  } catch (_) {}

  const message = String(body.message || '').trim()
  const leadId = String(body.lead_id || '').trim()
  const name = String(body.name || '').trim()
  const whatsapp = String(body.whatsapp || '').trim()
  const email = String(body.email || '').trim()
  const interestPlan = String(body.interest_plan || '').trim()
  const source = String(body.source || 'FORMULÁRIO DO SDR').trim()

  if (!message) return c.json(400, { success: false, message: 'A mensagem do lead é obrigatória.' })

  let lead = null
  if (leadId) {
    try {
      lead = $app.findRecordById('crm_leads', leadId)
    } catch (_) {}
  }
  if (!lead && whatsapp) {
    try {
      lead = $app.findFirstRecordByFilter(
        'crm_leads',
        `whatsapp = '${String(whatsapp).replace(/'/g, "''")}'`,
      )
    } catch (_) {}
  }
  if (!lead && email) {
    try {
      lead = $app.findFirstRecordByFilter(
        'crm_leads',
        `email = '${String(email).replace(/'/g, "''")}'`,
      )
    } catch (_) {}
  }
  if (!lead && !name) {
    return c.json(400, {
      success: false,
      message: 'Informe o nome do lead (ou um lead já cadastrado).',
    })
  }

  const col = $app.findCollectionByNameOrId('crm_leads')
  if (!lead) {
    lead = new Record(col)
    lead.set('stage', 'NOVO')
    lead.set('score', 0)
    lead.set('qualified', false)
  }
  if (name) lead.set('name', name)
  if (whatsapp) lead.set('whatsapp', whatsapp)
  if (email) lead.set('email', email)
  if (interestPlan) lead.set('interest_plan', interestPlan)
  lead.set('source', source)
  if (body.estimated_value != null)
    lead.set('estimated_value', parseFloat(body.estimated_value) || 0)
  $app.save(lead)

  try {
    const icol = $app.findCollectionByNameOrId('lead_interactions')
    const inter = new Record(icol)
    inter.set('lead_id', lead.id)
    inter.set('channel', 'SDR')
    inter.set('direction', 'IN')
    inter.set('kind', 'MESSAGE')
    inter.set('content', message)
    inter.set('author', lead.getString('name') || 'Lead')
    $app.save(inter)
  } catch (_) {}

  let agent
  try {
    agent = $ai.agent('sdr-qualifier')
  } catch (err) {
    return c.json(503, {
      success: false,
      message: 'Agente SDR não encontrado: ' + (err.message || String(err)),
    })
  }

  const leadData = {
    nome: lead.getString('name'),
    whatsapp: lead.getString('whatsapp'),
    email: lead.getString('email'),
    plano_de_interesse: lead.getString('interest_plan'),
    origem: lead.getString('source'),
    score_atual: lead.getInt('score'),
  }
  const prompt = 'DADOS DO LEAD: ' + JSON.stringify(leadData) + '\nMENSAGEM DO LEAD: ' + message

  let aiContent = ''
  let analysis = null
  try {
    const result = agent.chat({ user_id: 'sdr-' + lead.id, message: prompt })
    aiContent = String((result && result.content) || '')
  } catch (err) {
    return c.json(503, {
      success: false,
      message:
        'Falha ao acionar o SDR de IA: ' +
        (err.message || String(err)) +
        '. Verifique a chave do motor ativo em Motores IA.',
    })
  }

  let clean = String(aiContent || '').trim()
  const m = clean.match(/ANALISE[:\s]*(\{[\s\S]*?\})\s*$/)
  if (m) {
    try {
      analysis = JSON.parse(m[1])
    } catch (_) {
      analysis = null
    }
    clean = clean.replace(/ANALISE[:\s]*\{[\s\S]*?\}\s*$/g, '').trim()
  }

  if (analysis) {
    if (analysis.score != null) lead.set('score', Number(analysis.score) || 0)
    if (typeof analysis.qualified === 'boolean') lead.set('qualified', analysis.qualified)
    if (
      analysis.stage &&
      ['NOVO', 'CONTATO', 'PROPOSTA', 'NEGOCIACAO', 'GANHO', 'PERDIDO'].indexOf(analysis.stage) !==
        -1
    ) {
      lead.set('stage', analysis.stage)
    }
    if (analysis.next_followup_at) lead.set('next_followup_at', String(analysis.next_followup_at))
    $app.save(lead)
  }

  const reply = clean || 'Olá! Recebi seu contato e nossa equipe responde em breve.'

  try {
    const icol = $app.findCollectionByNameOrId('lead_interactions')
    const inter = new Record(icol)
    inter.set('lead_id', lead.id)
    inter.set('channel', 'SDR')
    inter.set('direction', 'OUT')
    inter.set('kind', 'AI_RESPONSE')
    inter.set('content', reply)
    inter.set('author', 'SDR Inteligente')
    $app.save(inter)
  } catch (_) {}

  try {
    const lcol = $app.findCollectionByNameOrId('sdr_logs')
    const log = new Record(lcol)
    log.set('lead_id', lead.id)
    log.set(
      'contact',
      lead.getString('whatsapp') || lead.getString('email') || lead.getString('name'),
    )
    log.set('channel', 'SDR')
    log.set('score', lead.getInt('score'))
    log.set('qualified', lead.getBool('qualified'))
    log.set('summary', analysis ? String(analysis.summary || '') : '')
    log.set('ai_response', reply)
    log.set('next_followup_at', lead.getString('next_followup_at') || '')
    if (analysis) log.set('raw_analysis', JSON.stringify(analysis))
    $app.save(log)
  } catch (_) {}

  try {
    const auditCol = $app.findCollectionByNameOrId('audit_logs')
    const audit = new Record(auditCol)
    audit.set('author', authRecord.getString('email') || 'Admin')
    audit.set('action', 'SDR_QUALIFY')
    audit.set('target', 'Lead ' + lead.getString('name'))
    audit.set(
      'details',
      'Score ' + lead.getInt('score') + ', qualificado=' + lead.getBool('qualified'),
    )
    audit.set('result', 'SUCCESS')
    $app.save(audit)
  } catch (_) {}

  return c.json(200, { success: true, lead: lead, ai_response: reply, analysis: analysis })
})

routerAdd('POST', '/backend/v1/sdr/lead-convert', (c) => {
  const authRecord = c.auth
  if (!authRecord) return c.json(401, { success: false, message: 'Não autorizado' })

  let body = {}
  try {
    body = c.requestInfo().body || {}
  } catch (_) {}
  const leadId = String(body.lead_id || '').trim()
  const username = String(body.username || '').trim()
  const password = String(body.password || '').trim()

  let lead
  try {
    lead = $app.findRecordById('crm_leads', leadId)
  } catch (_) {
    return c.json(404, { success: false, message: 'Lead não encontrado.' })
  }
  if (!lead.getBool('qualified')) {
    return c.json(400, {
      success: false,
      message: 'Este lead ainda não foi qualificado pelo SDR (score abaixo do critério).',
    })
  }
  if (!username) {
    return c.json(400, {
      success: false,
      message: 'Informe o usuário de acesso (username) do cliente.',
    })
  }

  try {
    $app.findFirstRecordByFilter('clients', `username = '${String(username).replace(/'/g, "''")}'`)
    return c.json(409, {
      success: false,
      message: 'Já existe um cliente com este username: ' + username + '.',
    })
  } catch (_) {}

  const col = $app.findCollectionByNameOrId('clients')
  const client = new Record(col)
  client.set('username', username)
  client.set('password', password || username)
  client.set('name', lead.getString('name'))
  client.set('email', lead.getString('email'))
  client.set('whatsapp', lead.getString('whatsapp'))
  client.set('notes', 'Convertido do lead ' + lead.id + ' pelo SDR.')
  client.set('plan_name', lead.getString('interest_plan') || 'Plano Mensal')
  client.set('plan_price', lead.getFloat('estimated_value') || 25)
  client.set('is_direct', true)
  client.set('status', 'TRIAL')
  client.set('is_trial', true)
  client.set('connections', 1)
  $app.save(client)

  lead.set('stage', 'GANHO')
  lead.set('converted_client_id', client.id)
  $app.save(lead)

  try {
    const icol = $app.findCollectionByNameOrId('lead_interactions')
    const inter = new Record(icol)
    inter.set('lead_id', lead.id)
    inter.set('channel', 'SDR')
    inter.set('direction', 'OUT')
    inter.set('kind', 'STAGE_CHANGE')
    inter.set('content', 'Lead convertido para o cliente ' + username + '.')
    inter.set('author', 'SDR Inteligente')
    $app.save(inter)
  } catch (_) {}

  try {
    const auditCol = $app.findCollectionByNameOrId('audit_logs')
    const audit = new Record(auditCol)
    audit.set('author', authRecord.getString('email') || 'Admin')
    audit.set('action', 'LEAD_CONVERT')
    audit.set('target', 'Lead ' + lead.getString('name'))
    audit.set('details', 'Convertido para o cliente ' + username + ' (' + client.id + ')')
    audit.set('result', 'SUCCESS')
    $app.save(audit)
  } catch (_) {}

  return c.json(200, {
    success: true,
    message: 'Lead convertido em cliente!',
    client: client,
    lead: lead,
  })
})
