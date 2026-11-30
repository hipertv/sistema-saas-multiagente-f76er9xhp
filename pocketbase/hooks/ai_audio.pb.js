/// <reference path="../pb_data/types.d.ts" />
/**
 * Atendimento por áudio — transcrição ElevenLabs + resposta por texto ou áudio.
 * O texto da resposta vem do motor de IA (aiLlmChat): chave própria
 * cadastrada em Motores IA prevalece; sem chave, o gateway nativo do Skip
 * Cloud responde.
 */

routerAdd('POST', '/backend/v1/atendimento/audio', (c) => {
  const authRecord = c.auth
  if (!authRecord) return c.json(401, { success: false, message: 'Não autorizado' })

  let body = {}
  try {
    body = c.requestInfo().body || {}
  } catch (_) {}

  const audioB64 = String(body.audio_base64 || '').trim()
  if (!audioB64)
    return c.json(400, { success: false, message: 'Envie o áudio em base64 (audio_base64).' })

  let apiKey = $os.getenv('ELEVENLABS_NELLY_KEY') || ''
  try {
    const s = $app.findFirstRecordByFilter('ai_settings', "id != ''")
    if (s && s.getString('elevenlabs_api_key')) apiKey = s.getString('elevenlabs_api_key')
  } catch (_) {}
  if (!apiKey) return c.json(503, { success: false, message: 'Chave ElevenLabs não configurada.' })

  // 1. Transcrever
  let transcript = ''
  try {
    const res = $http.send({
      url: 'https://api.elevenlabs.io/v1/speech-to-text',
      method: 'POST',
      headers: {
        'xi-api-key': apiKey,
        'Content-Type': 'application/octet-stream',
      },
      body: atob(audioB64),
      timeout: 45,
    })
    if (res.statusCode === 200) {
      const data = JSON.parse(res.raw)
      transcript = String(data.text || '')
    } else {
      return c.json(200, {
        success: false,
        message: 'ElevenLabs respondeu HTTP ' + res.statusCode + ': ' + res.raw,
      })
    }
  } catch (err) {
    return c.json(200, {
      success: false,
      message: 'Erro ao transcrever áudio: ' + (err.message || String(err)),
    })
  }
  if (!transcript) return c.json(200, { success: false, message: 'A transcrição veio vazia.' })

  // 2. Definir o agente (vendas por padrão)
  let agentSlug = String(body.agent_slug || 'vendas-atendente').trim()
  if (['vendas-atendente', 'suporte-atendente', 'financeiro-atendente'].indexOf(agentSlug) === -1) {
    agentSlug = 'vendas-atendente'
  }

  // Prompts por agente (mesmos do atendimento por texto)
  const FALLBACK =
    'Você é o Atendente de Vendas do Gestor SaaS IPTV. Responda em português do Brasil, de forma comercial e direta, usando apenas as informações fornecidas.'
  const PROMPT_FIELD = {
    'vendas-atendente': 'vendas_system_prompt',
    'suporte-atendente': 'suporte_system_prompt',
    'financeiro-atendente': 'financeiro_system_prompt',
  }
  let systemPrompt = FALLBACK
  try {
    const s = $app.findFirstRecordByFilter('ai_settings', "id != ''")
    const custom = s ? String(s.getString(PROMPT_FIELD[agentSlug] || '') || '').trim() : ''
    if (custom) systemPrompt = custom
  } catch (_) {}

  const out = aiLlmChat({
    systemPrompt: systemPrompt,
    messages: [
      {
        role: 'user',
        content: 'Transcrição do áudio enviado pelo contato: "' + transcript + '"',
      },
    ],
    maxTokens: 700,
    temperature: 0.6,
  })
  if (!out.ok) {
    return c.json(503, {
      success: false,
      message: 'Falha ao gerar a resposta de IA após a transcrição: ' + (out.error || ''),
    })
  }

  const reply = String(out.content || '').trim()

  // 3. Responder por áudio (TTS), se pedido
  let ttsBase64 = ''
  if (body.reply_as_audio === true) {
    try {
      const res = $http.send({
        url: 'https://api.elevenlabs.io/v1/text-to-speech/pNInz6obpgDQGcFmaJgB?output_format=mp3_44100_128',
        method: 'POST',
        headers: {
          'xi-api-key': apiKey,
          'Content-Type': 'application/json',
          Accept: 'audio/mpeg',
        },
        body: JSON.stringify({ text: reply, model_id: 'eleven_multilingual_v2' }),
        timeout: 45,
      })
      if (res.statusCode === 200 && res.raw) {
        ttsBase64 = btoa(res.raw)
      }
    } catch (_) {}
  }

  try {
    const auditCol = $app.findCollectionByNameOrId('audit_logs')
    const audit = new Record(auditCol)
    audit.set('author', authRecord.getString('email') || 'Admin')
    audit.set('action', 'AI_AUDIO_REPLY')
    audit.set('target', 'Áudio → ' + agentSlug)
    audit.set(
      'details',
      'Transcrição: ' + transcript.slice(0, 180) + ' (motor ' + (out.provider || 'NATIVO') + ')',
    )
    audit.set('result', 'SUCCESS')
    $app.save(audit)
  } catch (_) {}

  return c.json(200, {
    success: true,
    transcript: transcript,
    agent_slug: agentSlug,
    response: reply,
    audio_base64: ttsBase64 || null,
    motor: { provider: out.provider, model: out.model },
  })
})
