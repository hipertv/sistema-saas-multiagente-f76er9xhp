/// <reference path="../pb_data/types.d.ts" />
/**
 * Atendimento multiagentes — vendas/suporte/financeiro com memória por contato.
 * Resposta sempre em uma chamada única (não streaming) para máxima compatibilidade.
 */

routerAdd('POST', '/backend/v1/atendimento/chat', (c) => {
  const authRecord = c.auth
  if (!authRecord) return c.json(401, { success: false, message: 'Não autorizado' })

  let body = {}
  try {
    body = c.requestInfo().body || {}
  } catch (_) {}

  const message = String(body.message || '').trim()
  if (!message) return c.json(400, { success: false, message: 'A mensagem é obrigatória.' })

  const VALID = ['vendas-atendente', 'suporte-atendente', 'financeiro-atendente']
  const requestedAgent = String(body.agent_slug || '').trim()
  const convId = String(body.conversation_id || '').trim()
  const contactId = String(body.contact_id || '').trim()
  const contactName = String(body.contact_name || '').trim()
  const contactWhats = String(body.contact_whatsapp || '').trim()

  // 1. Localizar ou criar a conversa
  let conv = null
  if (convId) {
    try {
      conv = $app.findRecordById('agent_conversations', convId)
    } catch (_) {}
  }
  if (!conv && (contactId || contactWhats)) {
    const filter = contactWhats
      ? `contact_whatsapp = '${String(contactWhats).replace(/'/g, "''")}' && status != 'CLOSED'`
      : `contact_id = '${String(contactId).replace(/'/g, "''")}' && status != 'CLOSED'`
    try {
      conv = $app.findFirstRecordByFilter('agent_conversations', filter)
    } catch (_) {}
  }
  if (!conv) {
    const col = $app.findCollectionByNameOrId('agent_conversations')
    conv = new Record(col)
    conv.set('contact_id', contactId || 'c_' + Date.now())
    conv.set('status', 'OPEN')
    conv.set('unread_count', 0)
  }

  const isFirstTurn = !conv.getString('last_message_at')
  const agentSlug =
    VALID.indexOf(requestedAgent) !== -1
      ? requestedAgent
      : conv.getString('agent_slug') || 'vendas-atendente'

  // 2. Contexto do contato (cliente vinculado, se houver)
  let contact = null
  const cid = conv.getString('contact_id')
  if (cid) {
    try {
      contact = $app.findRecordById('contacts', cid)
    } catch (_) {}
  }

  conv.set(
    'contact_name',
    contact
      ? contact.getString('name')
      : contactName || conv.getString('contact_name') || 'Contato',
  )
  conv.set(
    'contact_whatsapp',
    contact
      ? contact.getString('whatsapp')
      : contactWhats || conv.getString('contact_whatsapp') || '',
  )
  conv.set('agent_slug', agentSlug)
  conv.set('last_message_at', new Date().toISOString())
  $app.save(conv)

  // 3. Salvar a mensagem do contato
  try {
    const col = $app.findCollectionByNameOrId('agent_messages')
    const m = new Record(col)
    m.set('conversation_id', conv.id)
    m.set('role', 'user')
    m.set('content', message)
    m.set('kind', 'TEXT')
    m.set('author_name', conv.getString('contact_name'))
    $app.save(m)
  } catch (_) {}

  // 4. Acionar o agente nativo (memória persistente pelo user_id)
  let agent
  try {
    agent = $ai.agent(agentSlug)
  } catch (err) {
    return c.json(503, {
      success: false,
      message: 'Agente ' + agentSlug + ' não encontrado: ' + (err.message || String(err)),
    })
  }

  const payload = isFirstTurn
    ? 'Contexto do contato: ' +
      JSON.stringify({
        nome: conv.getString('contact_name'),
        whatsapp: conv.getString('contact_whatsapp'),
      }) +
      '\n\nMensagem: ' +
      message
    : message

  let aiContent = ''
  try {
    const result = agent.chat({ user_id: 'conv-' + conv.id, message: payload })
    aiContent = String((result && result.content) || '')
  } catch (err) {
    return c.json(503, {
      success: false,
      message: 'Falha ao acionar o agente de IA: ' + (err.message || String(err)),
    })
  }

  const reply = String(aiContent || '').trim()
  const isHandoff = /HANDOFF_HUMANO/i.test(reply)

  // 5. Salvar a resposta do agente
  try {
    const col = $app.findCollectionByNameOrId('agent_messages')
    const m = new Record(col)
    m.set('conversation_id', conv.id)
    m.set('role', 'assistant')
    m.set('content', reply)
    m.set('kind', 'TEXT')
    m.set('author_name', agentSlug)
    $app.save(m)
  } catch (_) {}

  // 6. Handoff para humano
  if (isHandoff) {
    try {
      const convRec = $app.findRecordById('agent_conversations', conv.id)
      convRec.set('status', 'HANDOFF_HUMAN')
      $app.save(convRec)
    } catch (_) {}
  }

  try {
    const auditCol = $app.findCollectionByNameOrId('audit_logs')
    const audit = new Record(auditCol)
    audit.set('author', authRecord.getString('email') || 'Admin')
    audit.set('action', 'AI_AGENT_REPLY')
    audit.set('target', agentSlug + ' → ' + conv.getString('contact_name'))
    audit.set(
      'details',
      'Resposta gerada pelo agente nativo com memória (user_id conv-' + conv.id + ').',
    )
    audit.set('result', 'SUCCESS')
    $app.save(audit)
  } catch (_) {}

  return c.json(200, {
    success: true,
    conversation_id: conv.id,
    agent_slug: agentSlug,
    reply: reply,
    handoff: isHandoff,
    status: isHandoff ? 'HANDOFF_HUMAN' : conv.getString('status'),
  })
})

// Lista conversas do inbox (para a tela Atendimento)
routerAdd('GET', '/backend/v1/atendimento/conversations', (c) => {
  if (!c.auth) return c.json(401, { success: false, message: 'Não autorizado' })
  const records = $app.findRecordsByFilter(
    'agent_conversations',
    "id != ''",
    '-last_message_at',
    100,
    0,
  )
  const out = []
  for (const r of records) {
    out.push({
      id: r.id,
      contact_id: r.getString('contact_id'),
      contact_name: r.getString('contact_name'),
      contact_whatsapp: r.getString('contact_whatsapp'),
      agent_slug: r.getString('agent_slug'),
      status: r.getString('status'),
      unread_count: r.getInt('unread_count'),
      last_message_at: r.getString('last_message_at'),
    })
  }
  return c.json(200, { success: true, conversations: out })
})

// Marcar conversa como lida
routerAdd('POST', '/backend/v1/atendimento/mark-read', (c) => {
  if (!c.auth) return c.json(401, { success: false, message: 'Não autorizado' })
  let body = {}
  try {
    body = c.requestInfo().body || {}
  } catch (_) {}
  const convId = String(body.conversation_id || '').trim()
  try {
    const conv = $app.findRecordById('agent_conversations', convId)
    conv.set('unread_count', 0)
    $app.save(conv)
    return c.json(200, { success: true })
  } catch (_) {
    return c.json(404, { success: false, message: 'Conversa não encontrada.' })
  }
})
