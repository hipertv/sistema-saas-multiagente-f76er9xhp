/// <reference path="../pb_data/types.d.ts" />

/**
 * Motores Multi-LLM do Gestor SaaS IPTV:
 * status, troca de provedor (Gemini/OpenAI), teste de conexão e
 * salvamento de credenciais/prompts. Toda lógica inline (JSVM).
 */

routerAdd('GET', '/backend/v1/ai/motors', (c) => {
  if (!c.auth) {
    return c.json(401, { success: false, message: 'Não autorizado' })
  }
  let s = null
  try {
    s = $app.findFirstRecordByFilter('ai_settings', "id != ''")
  } catch (_) {}

  const has = (v) => !!String(v || '').trim()
  return c.json(200, {
    success: true,
    provider: s ? s.getString('llm_provider') || 'GEMINI' : 'GEMINI',
    motors: {
      GEMINI: {
        configured: s ? has(s.getString('gemini_api_key')) : false,
        model: (s && s.getString('gemini_model')) || 'gemini-2.0-flash',
      },
      OPENAI: {
        configured: s ? has(s.getString('openai_api_key')) : false,
        model: (s && s.getString('openai_model')) || 'gpt-4o-mini',
      },
    },
    evolution_configured: !!(
      s &&
      s.getString('evolution_api_url') &&
      s.getString('evolution_api_key') &&
      s.getString('evolution_instance')
    ),
    audio_reply_enabled: s ? s.getBool('audio_reply_enabled') : false,
    prompts: s
      ? {
          sdr: s.getString('sdr_system_prompt'),
          vendas: s.getString('vendas_system_prompt'),
          suporte: s.getString('suporte_system_prompt'),
          financeiro: s.getString('financeiro_system_prompt'),
        }
      : { sdr: '', vendas: '', suporte: '', financeiro: '' },
  })
})

routerAdd('POST', '/backend/v1/ai/motors/provider', (c) => {
  if (!c.auth) {
    return c.json(401, { success: false, message: 'Não autorizado' })
  }
  let body = {}
  try {
    body = c.requestInfo().body || {}
  } catch (_) {}

  const provider = String(body.provider || '').toUpperCase()
  if (provider !== 'GEMINI' && provider !== 'OPENAI') {
    return c.json(400, { success: false, message: 'Provedor inválido. Use GEMINI ou OPENAI.' })
  }
  let s = null
  try {
    s = $app.findFirstRecordByFilter('ai_settings', "id != ''")
  } catch (_) {
    return c.json(400, { success: false, message: 'Configurações de IA não encontradas.' })
  }
  const hasKey = !!String(
    provider === 'GEMINI' ? s.getString('gemini_api_key') : s.getString('openai_api_key') || '',
  ).trim()
  s.set('llm_provider', provider)
  $app.save(s)

  try {
    const col = $app.findCollectionByNameOrId('audit_logs')
    const rec = new Record(col)
    rec.set('author', c.auth.getString('email') || 'Admin')
    rec.set('action', 'AI_MOTOR_SWITCH')
    rec.set('target', 'Motores IA')
    rec.set(
      'details',
      'Provedor ativo alterado para ' +
        provider +
        (hasKey ? '' : ' (atenção: sem chave cadastrada)'),
    )
    rec.set('result', 'SUCCESS')
    $app.save(rec)
  } catch (_) {}

  return c.json(200, {
    success: true,
    message: 'Motor ativo: ' + provider,
    provider: provider,
    key_configured: hasKey,
  })
})

routerAdd('POST', '/backend/v1/ai/motors/test', (c) => {
  if (!c.auth) {
    return c.json(401, { success: false, message: 'Não autorizado' })
  }
  let body = {}
  try {
    body = c.requestInfo().body || {}
  } catch (_) {}

  let s = null
  try {
    s = $app.findFirstRecordByFilter('ai_settings', "id != ''")
  } catch (_) {}

  const provider = String(
    body.provider || (s ? s.getString('llm_provider') : 'GEMINI'),
  ).toUpperCase()
  let apiKey = ''
  let model = ''
  if (provider === 'OPENAI') {
    apiKey = String(body.openai_api_key || (s ? s.getString('openai_api_key') : '') || '').trim()
    model = String(body.model || (s ? s.getString('openai_model') : '') || 'gpt-4o-mini').trim()
  } else {
    apiKey = String(body.gemini_api_key || (s ? s.getString('gemini_api_key') : '') || '').trim()
    model = String(
      body.model || (s ? s.getString('gemini_model') : '') || 'gemini-2.0-flash',
    ).trim()
  }
  if (!apiKey) {
    return c.json(200, {
      success: false,
      message: 'Informe a chave de API do provedor antes de testar.',
    })
  }

  try {
    if (provider === 'OPENAI') {
      const res = $http.send({
        url: 'https://api.openai.com/v1/chat/completions',
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + apiKey },
        body: JSON.stringify({
          model: model,
          messages: [{ role: 'user', content: 'Responda apenas: OK' }],
          max_tokens: 5,
        }),
        timeout: 20,
      })
      if (res.statusCode === 200) {
        return c.json(200, {
          success: true,
          message: 'OpenAI conectada! Modelo: ' + model,
          provider: 'OPENAI',
          model: model,
        })
      }
      return c.json(200, {
        success: false,
        message: 'OpenAI respondeu HTTP ' + res.statusCode + ': ' + res.raw,
        provider: 'OPENAI',
      })
    }
    const res = $http.send({
      url:
        'https://generativelanguage.googleapis.com/v1beta/models/' +
        encodeURIComponent(model) +
        ':generateContent?key=' +
        encodeURIComponent(apiKey),
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ parts: [{ text: 'Responda apenas: OK' }] }] }),
      timeout: 20,
    })
    if (res.statusCode === 200) {
      return c.json(200, {
        success: true,
        message: 'Gemini conectado! Modelo: ' + model,
        provider: 'GEMINI',
        model: model,
      })
    }
    return c.json(200, {
      success: false,
      message: 'Gemini respondeu HTTP ' + res.statusCode + ': ' + res.raw,
      provider: 'GEMINI',
    })
  } catch (err) {
    return c.json(200, {
      success: false,
      message: 'Falha de rede ao testar o provedor: ' + (err.message || String(err)),
    })
  }
})

routerAdd('POST', '/backend/v1/ai/motors/save', (c) => {
  if (!c.auth) {
    return c.json(401, { success: false, message: 'Não autorizado' })
  }
  let body = {}
  try {
    body = c.requestInfo().body || {}
  } catch (_) {}

  let s = null
  try {
    s = $app.findFirstRecordByFilter('ai_settings', "id != ''")
  } catch (_) {
    return c.json(400, { success: false, message: 'Configurações de IA não encontradas.' })
  }

  const fields = [
    'openai_api_key',
    'openai_model',
    'gemini_api_key',
    'gemini_model',
    'sdr_system_prompt',
    'vendas_system_prompt',
    'suporte_system_prompt',
    'financeiro_system_prompt',
    'evolution_api_url',
    'evolution_api_key',
    'evolution_instance',
    'elevenlabs_api_key',
  ]
  let changed = []
  for (const f of fields) {
    if (typeof body[f] === 'string') {
      s.set(f, body[f].trim())
      changed.push(f)
    }
  }
  if (typeof body.audio_reply_enabled === 'boolean') {
    s.set('audio_reply_enabled', body.audio_reply_enabled)
    changed.push('audio_reply_enabled')
  }
  if (body.provider === 'GEMINI' || body.provider === 'OPENAI') {
    s.set('llm_provider', body.provider)
  }
  $app.save(s)

  try {
    const col = $app.findCollectionByNameOrId('audit_logs')
    const rec = new Record(col)
    rec.set('author', c.auth.getString('email') || 'Admin')
    rec.set('action', 'AI_MOTORS_SAVE')
    rec.set('target', 'Motores IA')
    rec.set('details', 'Campos atualizados: ' + (changed.join(', ') || 'nenhum'))
    rec.set('result', 'SUCCESS')
    $app.save(rec)
  } catch (_) {}

  return c.json(200, { success: true, message: 'Configurações de IA salvas.' })
})
