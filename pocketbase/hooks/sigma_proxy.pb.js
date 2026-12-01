/// ===================================================================
/// Rotas de proxy da Sigma API (v1, bearer global do painel)
/// Usadas pelas páginas de Créditos, Solicitações de Conteúdo, DNS de
/// revendas e Contatos banidos. Devolve exatamente o JSON da Sigma
/// (status HTTP incluído) para o frontend tratar 402/403/422.
/// ===================================================================

routerAdd('POST', '/backend/v1/sigma/proxy', (c) => {
  const authRecord = c.auth
  if (!authRecord) {
    return c.json(401, { success: false, message: 'Não autorizado' })
  }

  let body = {}
  try {
    body = c.requestInfo().body
  } catch (_) {}

  const allowed = {
    'GET /credit-transactions': { path: '/credit-transactions' },
    'POST /users/credits/add': { path: '/users/{userId}/credits/add', mutation: true },
    'POST /users/credits/remove': { path: '/users/{userId}/credits/remove', mutation: true },
    'GET /content-requests': { path: '/content-requests' },
    'PUT /content-requests/status': { path: '/content-requests/{id}/status', mutation: true },
    'GET /users/dns': { path: '/users/dns' },
    'POST /users/dns/update': { path: '/users/dns/update', mutation: true },
    'POST /users/dns/replace': { path: '/users/dns/replace', mutation: true },
    'POST /users/dns/set': { path: '/users/dns/set', mutation: true },
    'GET /users/dns/self': { path: '/users/dns/self' },
    'PUT /users/dns/self': { path: '/users/dns/self', mutation: true },
    'GET /users/dns/history': { path: '/users/dns/history' },
    'POST /users/dns/history/revert': {
      path: '/users/dns/history/{batchId}/revert',
      mutation: true,
    },
    'GET /users/banned-contacts': { path: '/users/banned-contacts' },
    'POST /users/banned-contacts': { path: '/users/banned-contacts', mutation: true },
    'POST /users/banned-contacts/approve': {
      path: '/users/banned-contacts/{id}/approve',
      mutation: true,
    },
    'POST /users/banned-contacts/whitelist': {
      path: '/users/banned-contacts/{id}/whitelist',
      mutation: true,
    },
    'GET /users/banned-contacts/events': {
      path: '/users/banned-contacts/{id}/events',
    },
    'GET /customers/search': { path: '/customers/search' },
    'GET /customers/by-username': { path: '/customers/by-username/{username}' },
    'POST /users/membership/renew': { path: '/users/{userId}/membership/renew', mutation: true },
    'GET /users': { path: '/users' },
    'PUT /users': { path: '/users/{userId}', mutation: true },
    'POST /users': { path: '/users', mutation: true },
    'GET /customers': { path: '/customers' },
    'GET /packages': { path: '/packages' },
    'GET /servers': { path: '/servers' },
  }

  const opName = String(body.op || '')
  const op = allowed[opName]
  if (!op) {
    return c.json(400, { success: false, message: 'Operação Sigma não permitida: ' + opName })
  }

  let settings
  try {
    settings = $app.findFirstRecordByFilter('settings', "id != ''")
  } catch (_) {
    return c.json(400, { success: false, message: 'Configurações não encontradas.' })
  }

  let apiUrl = settings.getString('sigma_api_url') || 'https://apiiptv.quickgestor.com/api'
  apiUrl = apiUrl.replace(/\/+$/, '')
  const isSigmabBase = /sigmab\.pro/.test(apiUrl)
  const apiKey = settings.getString('sigma_api_key')
  let bearerToken = settings.getString('sigma_panel_token')
  if (!bearerToken && !/^pnl_/.test(apiKey)) bearerToken = apiKey

  const headers = { 'Content-Type': 'application/json' }
  if (isSigmabBase) {
    if (!bearerToken) {
      return c.json(400, {
        success: false,
        message:
          'A base "' +
          apiUrl +
          '" exige um token Bearer da integração Sigma. Cadastre-o nas Configurações.',
      })
    }
    headers.Authorization = 'Bearer ' + bearerToken
  } else {
    headers['x-api-key'] = apiKey
    const tk = settings.getString('sigma_panel_token')
    if (tk) headers['x-painel-token'] = tk
    if ((settings.getString('sigma_auth_mode') || 'token') === 'credentials') {
      headers['x-painel-dominio'] = settings.getString('sigma_domain')
      headers['x-painel-login'] = settings.getString('sigma_master_user')
      headers['x-painel-senha'] = settings.getString('sigma_password')
    }
  }

  let sigmaPath = op.path
  const pathParams = body.pathParams || {}
  const ppKeys = Object.keys(pathParams)
  for (let i = 0; i < ppKeys.length; i++) {
    sigmaPath = sigmaPath.replace(
      '{' + ppKeys[i] + '}',
      encodeURIComponent(String(pathParams[ppKeys[i]])),
    )
  }
  if (sigmaPath.indexOf('{') !== -1) {
    return c.json(400, { success: false, message: 'Parâmetros de caminho ausentes para ' + opName })
  }

  const params = body.params || {}
  const qsPairs = []
  const pKeys = Object.keys(params)
  for (let i = 0; i < pKeys.length; i++) {
    const val = params[pKeys[i]]
    if (val === null || val === undefined || val === '') continue
    qsPairs.push(encodeURIComponent(pKeys[i]) + '=' + encodeURIComponent(String(val)))
  }
  const sep = sigmaPath.indexOf('?') === -1 ? '?' : '&'
  let url = apiUrl + sigmaPath
  if (qsPairs.length > 0) {
    url = url + sep + qsPairs.join('&')
  }

  const payload = body.body || null
  let method = 'GET'
  if (op.mutation) {
    method = opName.indexOf('PUT ') === 0 ? 'PUT' : 'POST'
  }

  let res
  try {
    res = $http.send({
      url: url,
      method: method,
      headers: headers,
      timeout: 60,
      body: payload ? JSON.stringify(payload) : undefined,
    })
  } catch (err) {
    return c.json(502, {
      success: false,
      message: 'Erro de rede ao chamar a API Sigma: ' + (err.message || String(err)),
    })
  }

  let data = {}
  try {
    data = JSON.parse(res.raw)
  } catch (_) {}

  if (op.mutation) {
    const ok = res.statusCode >= 200 && res.statusCode < 300
    try {
      const auditCol = $app.findCollectionByNameOrId('audit_logs')
      const audit = new Record(auditCol)
      audit.set('author', authRecord.getString('name') || authRecord.getString('email') || 'Admin')
      audit.set('action', 'SIGMA_PROXY ' + opName)
      audit.set('target', url.replace(apiUrl, ''))
      audit.set(
        'details',
        'HTTP ' + res.statusCode + (data && data.message ? ' — ' + data.message : ''),
      )
      audit.set('result', ok ? 'SUCCESS' : 'ERROR')
      $app.save(audit)
    } catch (_) {}
  }

  return c.json(res.statusCode, { data: data, statusCode: res.statusCode })
})
