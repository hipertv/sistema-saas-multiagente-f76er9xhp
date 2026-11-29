/// <reference path="../pb_data/types.d.ts" />
/**
 * Atendimento por áudio — transcrição ElevenLabs + resposta por texto ou áudio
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

  // 2. Acionar o agente (vendas por padrão)
  let agentSlug = String(body.agent_slug || 'vendas-atendente').trim()
  if (['vendas-atendente', 'suporte-atendente', 'financeiro-atendente'].indexOf(agentSlug) === -1) {
    agentSlug = 'vendas-atendente'
  }
  let agent
  try {
    agent = $ai.agent(agentSlug)
  } catch (err) {
    return c.json(503, {
      success: false,
      message: 'Agente não encontrado: ' + (err.message || String(err)),
    })
  }

  let aiContent = ''
  try {
    const result = agent.chat({ user_id: 'audio-' + authRecord.id, message: transcript })
    aiContent = String((result && result.content) || '')
  } catch (err) {
    return c.json(503, {
      success: false,
      message: 'Falha ao acionar o agente após a transcrição: ' + (err.message || String(err)),
    })
  }

  const reply = String(aiContent || '').trim()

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
    audit.set('details', 'Transcrição: ' + transcript.slice(0, 180))
    audit.set('result', 'SUCCESS')
    $app.save(audit)
  } catch (_) {}

  return c.json(200, {
    success: true,
    transcript: transcript,
    agent_slug: agentSlug,
    response: reply,
    audio_base64: ttsBase64 || null,
  })
})
