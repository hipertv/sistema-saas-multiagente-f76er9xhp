/// <reference path="../pb_data/types.d.ts" />

/**
 * Endpoints e automações backend do Gestor SaaS IPTV
 */

// 1. Rota de teste de conexão com o painel Sigma
routerAdd('POST', '/backend/v1/sigma/test-connection', (c) => {
  const authRecord = c.auth
  if (!authRecord) {
    return c.json(401, { success: false, message: 'Não autorizado' })
  }

  let body = {}
  try {
    body = c.requestInfo().body || {}
  } catch (_) {}

  let apiUrl = body.sigma_api_url
  let apiKey = body.sigma_api_key
  let panelToken = body.sigma_panel_token
  let domain = body.sigma_domain
  let masterUser = body.sigma_master_user
  let password = body.sigma_password
  let authMode = body.sigma_auth_mode || 'token'

  if (!apiKey) {
    try {
      const settings = $app.findFirstRecordByFilter('settings', "id != ''")
      if (settings) {
        apiUrl =
          apiUrl || settings.getString('sigma_api_url') || 'https://apiiptv.quickgestor.com/api'
        apiKey = apiKey || settings.getString('sigma_api_key')
        panelToken = panelToken || settings.getString('sigma_panel_token')
        domain = domain || settings.getString('sigma_domain')
        masterUser = masterUser || settings.getString('sigma_master_user')
        password = password || settings.getString('sigma_password')
        authMode = authMode || settings.getString('sigma_auth_mode') || 'token'
      }
    } catch (_) {}
  }

  if (!apiKey) {
    return c.json(400, {
      success: false,
      message: 'Informe a API Key do Sigma para testar a conexão.',
    })
  }

  if (!apiUrl) apiUrl = 'https://apiiptv.quickgestor.com/api'
  apiUrl = apiUrl.replace(/\/+$/, '')

  // Autenticação em DUAS variantes:
  // - Bases "Reseller API" (ex.: https://atualiza.sigmab.pro/api/integration/v1)
  //   exigem Authorization: Bearer <token> — o token pode vir no campo da chave
  //   de acesso (sem prefixo pnl_) ou no campo do token do painel.
  // - Bases SIGMAN/quickgestor exigem x-api-key (+ x-painel-token ou domínio/
  //   login/senha no plano ilimitado).
  const isSigmabBase = /sigmab\.pro/.test(apiUrl)
  const bearerToken = panelToken || (!/^pnl_/.test(apiKey) ? apiKey : '')

  let headers
  if (isSigmabBase) {
    headers = {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + bearerToken,
    }
    if (masterUser && !/sigmab\.pro/.test(apiUrl)) headers['x-painel-login'] = masterUser
  } else {
    headers = { 'Content-Type': 'application/json', 'x-api-key': apiKey }
    if (authMode === 'credentials') {
      if (domain) headers['x-painel-dominio'] = domain
      if (masterUser) headers['x-painel-login'] = masterUser
      if (password) headers['x-painel-senha'] = password
    } else if (bearerToken) {
      headers['x-painel-token'] = bearerToken
    }
  }

  // Bases Reseller API usam GET /customers?per_page=1 como probe barato:
  // valida base + token Bearer com a MESMA chamada que a sincronização usa
  // com sucesso (por username dá 404 quando o login master não existe e
  // aparecia como "HTTP 404" no teste de conexão). Bases SIGMAN usam /me.
  const probeEndpoint = isSigmabBase ? '/customers?per_page=1' : '/me'

  // Base configurada pelo usuário tem prioridade. O fallback para
  // https://apiiptv.quickgestor.com/api existe APENAS se nenhuma URL válida
  // foi informada — a URL do painel web (*.sigmab.pro) NÃO é substituída
  // automaticamente, pois é a base correta da API de integração desta conta.
  const tried = []
  try {
    const res = $http.send({
      url: apiUrl + probeEndpoint,
      method: 'GET',
      headers: headers,
      timeout: 15,
    })
    tried.push({ base: apiUrl, endpoint: probeEndpoint, status: res.statusCode })

    if (res.statusCode >= 200 && res.statusCode < 300) {
      let data = {}
      try {
        data = JSON.parse(res.raw)
      } catch (_) {}
      return c.json(200, {
        success: true,
        statusCode: res.statusCode,
        message: 'Conexão com o painel Sigma validada com sucesso!',
        data: data,
      })
    }

    // Mensagem real da API quando ela respondeu com JSON; senão, o corpo cru.
    let errData = {}
    let apiMessage = ''
    try {
      errData = JSON.parse(res.raw) || {}
      apiMessage = errData.message || errData.error || ''
    } catch (_) {}

    // 404 no probe da base sigmab significa usuário master não encontrado
    // (a API está acessível e o token é válido, mas a conta não existe lá).
    if (isSigmabBase && res.statusCode === 404) {
      return c.json(200, {
        success: false,
        statusCode: res.statusCode,
        message:
          'HTTP 404 em ' +
          apiUrl +
          probeEndpoint +
          ' — o endpoint de teste não existe nesta ' +
          'base da Reseller API. Verifique a URL configurada (ex.: https://atualiza.sigmab.pro/api/integration/v1).',
        data: errData,
        tried: tried,
      })
    }

    return c.json(200, {
      success: false,
      statusCode: res.statusCode,
      message:
        'A API Sigma respondeu HTTP ' +
        res.statusCode +
        (apiMessage ? ' — ' + apiMessage : ' — ' + String(res.raw || '').slice(0, 300)),
      data: errData,
      tried: tried,
    })
  } catch (err) {
    return c.json(200, {
      success: false,
      message: 'Erro ao conectar ao endpoint Sigma: ' + (err.message || String(err)),
      tried: tried,
    })
  }
})

// 2. Rota de sincronização completa dos dados da conta principal e revendedores diretos
routerAdd('POST', '/backend/v1/sigma/sync', (c) => {
  const authRecord = c.auth
  if (!authRecord) {
    return c.json(401, { success: false, message: 'Não autorizado' })
  }

  let settings
  try {
    settings = $app.findFirstRecordByFilter('settings', "id != ''")
  } catch (_) {
    return c.json(400, { success: false, message: 'Configurações não encontradas.' })
  }

  const apiKey = settings.getString('sigma_api_key')
  if (!apiKey) {
    return c.json(400, {
      success: false,
      message: 'Configure a API Key (x-api-key) do Sigma nas configurações antes de sincronizar.',
    })
  }

  // Base configurada pelo usuário tem prioridade. O fallback para
  // https://apiiptv.quickgestor.com/api acontece APENAS quando nenhuma URL
  // válida foi informada — a URL do painel web (*.sigmab.pro) NÃO é mais
  // substituída automaticamente, pois pode ser a base correta da API de
  // integração desta conta (ex.: https://atualiza.sigmab.pro/api/integration/v1).
  let apiUrl = settings.getString('sigma_api_url') || 'https://apiiptv.quickgestor.com/api'
  apiUrl = apiUrl.replace(/\/+$/, '')

  // Autenticação em DUAS variantes (idêntica à rota test-connection):
  // - Bases "Reseller API" (ex.: https://atualiza.sigmab.pro/api/integration/v1)
  //   exigem Authorization: Bearer <token>. O token pode vir no campo da chave
  //   de acesso SEM prefixo pnl_ (caso real deste painel) ou no campo do token.
  // - Bases SIGMAN/quickgestor exigem x-api-key (+ x-painel-token ou domínio/
  //   login/senha no plano ilimitado).
  const isSigmabBase = /sigmab\.pro/.test(apiUrl)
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
          '" usa a Reseller API do Sigma, que exige um token Bearer. ' +
          'Cadastre o token gerado na página de integração do painel Sigma (o prefixo "pnl_" ' +
          'é opcional) e salve antes de sincronizar.',
      })
    }
    headers.Authorization = 'Bearer ' + bearerToken
  } else {
    headers['x-api-key'] = apiKey
    const mode = settings.getString('sigma_auth_mode') || 'token'
    if (mode === 'credentials') {
      const dom = settings.getString('sigma_domain')
      const usr = settings.getString('sigma_master_user')
      const pwd = settings.getString('sigma_password')
      const missingCreds = []
      if (!dom) missingCreds.push('Domínio do painel (x-painel-dominio)')
      if (!usr) missingCreds.push('Login do painel (x-painel-login)')
      if (!pwd) missingCreds.push('Senha do painel (x-painel-senha)')
      if (missingCreds.length > 0) {
        return c.json(400, {
          success: false,
          message:
            'Modo "Domínio, Login e Senha" selecionado, mas faltam credenciais obrigatórias: ' +
            missingCreds.join(', ') +
            '. Preencha-as nas Configurações antes de sincronizar.',
        })
      }
      headers['x-painel-dominio'] = dom
      headers['x-painel-login'] = usr
      headers['x-painel-senha'] = pwd
    } else {
      if (!bearerToken) {
        return c.json(400, {
          success: false,
          message:
            'Modo "Token do Painel" selecionado, mas o Token do Painel (x-painel-token) está vazio. ' +
            'Cadastre o painel na área do cliente da API e cole aqui o token do painel — o prefixo ' +
            '"pnl_" é opcional (tokens do painel sigmab.pro vêm sem ele). ' +
            'Sem ele o Sigma recusa a chamada com HTTP 401.',
        })
      }
      headers['x-painel-token'] = bearerToken
    }
  }

  const masterUser = (settings.getString('sigma_master_user') || '').trim().toLowerCase()

  const syncStats = {
    servers: 0,
    plans: 0,
    resellers: 0,
    clients: 0,
    errors: [],
    sectionsAttempted: [],
    sectionsSucceeded: 0,
  }

  // helper local: trata a resposta crua da API Sigma e registra o erro real por seção
  const handleSectionResponse = (sectionLabel, res) => {
    syncStats.sectionsAttempted.push(sectionLabel)
    let errData = {}
    try {
      errData = JSON.parse(res.raw) || {}
    } catch (_) {}
    const apiMessage = errData.message || errData.error || ''
    syncStats.errors.push(
      'Falha ao obter ' +
        sectionLabel +
        ': HTTP ' +
        res.statusCode +
        (apiMessage ? ' — ' + apiMessage : ''),
    )
  }

  // helpers locais: a Reseller API (painéis sigmab.pro) devolve listas Laravel
  // paginadas no campo "data"; a SIGMAN devolve "servers"/"users"/"resellers".
  const extractList = (resJson, sigmanKeys) => {
    if (Array.isArray(resJson)) return resJson
    for (const k of sigmanKeys) {
      if (Array.isArray(resJson[k])) return resJson[k]
    }
    if (resJson.data && Array.isArray(resJson.data.data)) return resJson.data.data
    if (Array.isArray(resJson.data)) return resJson.data
    return []
  }
  const fetchAllPaged = (path) => {
    if (!isSigmabBase) {
      const res = $http.send({ url: apiUrl + path, method: 'GET', headers, timeout: 45 })
      return { res: res, list: null }
    }
    // Reseller API: paginação page/per_page (padrão 15 — buscar tudo)
    let page = 1
    const all = []
    let lastRes = null
    for (let i = 0; i < 40; i++) {
      const sep = path.includes('?') ? '&' : '?'
      const res = $http.send({
        url: apiUrl + path + sep + 'page=' + page + '&per_page=100',
        method: 'GET',
        headers: headers,
        timeout: 45,
      })
      lastRes = res
      if (res.statusCode !== 200) break
      let json = {}
      try {
        json = JSON.parse(res.raw)
      } catch (_) {}
      const batch = extractList(json, [])
      all.push(...batch)
      const lastPage = parseInt((json.meta && json.meta.last_page) || json.last_page || '1', 10)
      if (!batch.length || (lastPage && page >= lastPage)) break
      page++
    }
    return { res: lastRes, list: all }
  }

  // 2.1 Importar Servidores e Pacotes (GET /servers)
  try {
    const serversRes = fetchAllPaged('/servers')
    if (serversRes.res.statusCode === 200) {
      const resJson =
        serversRes.list !== null ? { data: { data: serversRes.list } } : JSON.parse(serversRes.raw)
      if (resJson.success === false) {
        throw new Error(resJson.message || resJson.error || 'A API respondeu com success:false')
      }
      const serverList = extractList(resJson, ['servers'])

      const serversCol = $app.findCollectionByNameOrId('servers')
      const plansCol = $app.findCollectionByNameOrId('plans')
      syncStats.sectionsAttempted.push('servidores')

      for (const s of serverList) {
        let serverRec
        try {
          serverRec = $app.findFirstRecordByFilter(
            'servers',
            `sigma_id = '${s.id}' || name = '${s.name.replace(/'/g, "''")}'`,
          )
        } catch (_) {
          serverRec = new Record(serversCol)
        }
        serverRec.set('sigma_id', String(s.id || ''))
        serverRec.set('name', String(s.name || 'Servidor'))
        serverRec.set('type', 'IPTV')
        serverRec.set('is_online', true)
        serverRec.set('online_connections', 0)
        $app.save(serverRec)
        syncStats.servers++

        const packages = s.packages || s.server_packages || []
        for (const p of packages) {
          let planRec
          try {
            planRec = $app.findFirstRecordByFilter('plans', `sigma_id = '${p.id}'`)
          } catch (_) {
            planRec = new Record(plansCol)
          }
          planRec.set('sigma_id', String(p.id || ''))
          planRec.set('name', String(p.name || 'Plano'))
          planRec.set('server_id', String(s.id || ''))
          planRec.set('server_name', String(s.name || ''))
          planRec.set('plan_price_raw', String(p.plan_price || ''))

          let numPrice = 0
          if (p.plan_price) {
            const clean = String(p.plan_price)
              .replace(/[^\d,\.]/g, '')
              .replace(',', '.')
            numPrice = parseFloat(clean) || 0
          }
          planRec.set('price', numPrice || 25)
          planRec.set('duration_days', 30)
          planRec.set('connections', 1)
          planRec.set('credits', 1)
          planRec.set('is_active', true)
          $app.save(planRec)
          syncStats.plans++
        }
      }
    } else {
      handleSectionResponse('servidores', serversRes.res)
    }
  } catch (err) {
    syncStats.errors.push('Erro ao importar servidores: ' + (err.message || String(err)))
  }

  // 2.2 Importar Revendas (GET /resellers?todos=true ou /resellers paginado)
  const directResellerUsernames = new Set()
  if (masterUser) {
    directResellerUsernames.add(masterUser)
  }

  try {
    const resellersRes = fetchAllPaged(isSigmabBase ? '/resellers' : '/resellers?todos=true')
    if (resellersRes.res.statusCode === 200) {
      const resJson =
        resellersRes.list !== null
          ? { data: { data: resellersRes.list } }
          : JSON.parse(resellersRes.raw)
      if (resJson.success === false) {
        throw new Error(resJson.message || resJson.error || 'A API respondeu com success:false')
      }
      const resellersList = extractList(resJson, ['resellers', 'users'])
      const resellersCol = $app.findCollectionByNameOrId('resellers')
      syncStats.sectionsAttempted.push('revendedores')

      for (const r of resellersList) {
        const rUsername = String(r.username || '')
        const rParent = String(r.parent_username || r.parentUserId || r.parent || '')
          .trim()
          .toLowerCase()
        const isDirect =
          !rParent ||
          (masterUser && rParent === masterUser) ||
          String(r.onlyThisReseller) === 'true'

        if (isDirect && rUsername) {
          directResellerUsernames.add(rUsername.toLowerCase())
        }

        let resRec
        try {
          resRec = $app.findFirstRecordByFilter(
            'resellers',
            `username = '${rUsername.replace(/'/g, "''")}'`,
          )
        } catch (_) {
          resRec = new Record(resellersCol)
        }

        resRec.set('sigma_id', String(r.id || ''))
        resRec.set('username', rUsername)
        resRec.set('name', String(r.name || rUsername))
        resRec.set('parent_username', rParent || masterUser)
        resRec.set('role', String(r.role || 'reseller'))
        resRec.set(
          'status',
          r.status === 'BLOCKED' ? 'BLOCKED' : r.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
        )
        resRec.set(
          'credits',
          typeof r.credits === 'number' ? r.credits : parseInt(r.credits || '0', 10) || 0,
        )
        resRec.set('is_direct', isDirect)

        const isMem = r.membership_active === 'YES' || r.membership_active === true
        resRec.set('is_membership', isMem)
        resRec.set(
          'membership_type',
          r.membership_type === 'PER_ACTIVE_CUSTOMER'
            ? 'PER_ACTIVE_CUSTOMER'
            : isMem
              ? 'FIXED'
              : 'NONE',
        )

        let memCost = 0
        if (r.membership_cost) {
          const clean = String(r.membership_cost)
            .replace(/[^\d,\.]/g, '')
            .replace(',', '.')
          memCost = parseFloat(clean) || 0
        }
        resRec.set('membership_cost', memCost)
        if (isMem) {
          resRec.set('membership_recurrence', 'MENSAL')
          resRec.set('membership_due_day', 10)
        } else {
          resRec.set('membership_recurrence', '')
          resRec.set('membership_due_day', 0)
        }
        resRec.set('contact_email', String(r.email || ''))
        resRec.set('contact_whatsapp', String(r.whatsapp || ''))
        resRec.set('notes', String(r.note || r.notes || ''))
        $app.save(resRec)
        syncStats.resellers++
      }
    } else {
      if (isSigmabBase && resellersRes.res.statusCode === 404) {
        // Aviso EXPLÍCITO e legível: a Reseller API desta base (sigmab.pro)
        // não expõe /resellers para este token/plano — NÃO é erro de rede.
        syncStats.sectionsAttempted.push('revendedores')
        let resErr = {}
        try {
          resErr = JSON.parse(resellersRes.res.raw) || {}
        } catch (_) {}
        const resApiMsg = resErr.message || resErr.error || ''
        syncStats.errors.push(
          'Revendedores: GET ' +
            apiUrl +
            '/resellers respondeu HTTP 404' +
            (resApiMsg ? ' — ' + resApiMsg : '') +
            '. A Reseller API deste painel sigmab.pro não disponibiliza o endpoint de revendedores ' +
            'para este token; a sincronização continua com clientes, servidores e planos.',
        )
      } else {
        handleSectionResponse('revendedores', resellersRes.res)
      }
    }
  } catch (err) {
    syncStats.errors.push('Erro ao importar revendedores: ' + (err.message || String(err)))
  }

  // 2.3 Importar Clientes (GET /customers paginado na Reseller API; /users na SIGMAN)
  try {
    const clientsRes = fetchAllPaged(isSigmabBase ? '/customers' : '/users?todos=true')
    if (clientsRes.res.statusCode === 200) {
      const resJson =
        clientsRes.list !== null ? { data: { data: clientsRes.list } } : JSON.parse(clientsRes.raw)
      if (resJson.success === false) {
        throw new Error(resJson.message || resJson.error || 'A API respondeu com success:false')
      }
      const userList = extractList(resJson, ['users', 'customers'])
      const clientsCol = $app.findCollectionByNameOrId('clients')
      syncStats.sectionsAttempted.push('clientes')

      for (const u of userList) {
        const uUsername = String(u.username || '')
        if (!uUsername) continue

        const resellerOwner = String(u.reseller || u.userId || u.reseller_username || '')
          .trim()
          .toLowerCase()
        const isDirect =
          !resellerOwner ||
          (masterUser && resellerOwner === masterUser) ||
          directResellerUsernames.has(resellerOwner)

        let clientRec
        try {
          clientRec = $app.findFirstRecordByFilter(
            'clients',
            `username = '${uUsername.replace(/'/g, "''")}'`,
          )
        } catch (_) {
          clientRec = new Record(clientsCol)
        }

        clientRec.set('sigma_id', String(u.id || ''))
        clientRec.set('username', uUsername)
        clientRec.set('password', String(u.password || ''))
        clientRec.set('name', String(u.name || uUsername))
        clientRec.set('email', String(u.email || ''))
        clientRec.set('whatsapp', String(u.whatsapp || ''))
        clientRec.set('telegram', String(u.telegram || ''))
        clientRec.set('notes', String(u.notes || ''))
        clientRec.set('plan_id', String(u.package_id || u.packageId || ''))
        clientRec.set('plan_name', String(u.package_name || u.packageName || 'Plano Padrão'))
        clientRec.set('server_id', String(u.server_id || u.serverId || ''))
        clientRec.set('server_name', String(u.server_name || u.serverName || ''))
        clientRec.set('reseller_username', resellerOwner || masterUser)
        clientRec.set('is_direct', isDirect)

        let statusVal = 'ACTIVE'
        if (u.is_trial || u.isTrial) {
          statusVal = 'TRIAL'
        } else if (u.status === 'BLOCKED') {
          statusVal = 'BLOCKED'
        } else if (u.status === 'EXPIRED') {
          statusVal = 'EXPIRED'
        } else if (u.expires_at) {
          const expDate = new Date(u.expires_at.replace(' ', 'T'))
          if (expDate < new Date()) {
            statusVal = 'EXPIRED'
          }
        }
        clientRec.set('status', statusVal)
        clientRec.set('expires_at', String(u.expires_at || ''))
        clientRec.set('connections', parseInt(u.connections || '1', 10) || 1)
        clientRec.set('is_trial', Boolean(u.is_trial || u.isTrial))

        let planPrice = 25
        if (u.plan_price) {
          const clean = String(u.plan_price)
            .replace(/[^\d,\.]/g, '')
            .replace(',', '.')
          planPrice = parseFloat(clean) || 25
        }
        clientRec.set('plan_price', planPrice)
        clientRec.set('last_sync_at', new Date().toISOString())

        $app.save(clientRec)
        syncStats.clients++
      }
    } else {
      handleSectionResponse('clientes', clientsRes.res)
    }
  } catch (err) {
    syncStats.errors.push('Erro ao importar clientes: ' + (err.message || String(err)))
  }

  const nowIso = new Date().toISOString()
  settings.set('last_sync_at', nowIso)
  settings.set('sync_status', syncStats.errors.length > 0 ? 'completed_with_warnings' : 'success')
  $app.save(settings)

  const auditDetails =
    `Importados: ${syncStats.clients} clientes, ${syncStats.resellers} revendedores, ` +
    `${syncStats.plans} planos, ${syncStats.servers} servidores` +
    (syncStats.errors.length > 0 ? ' | Erros: ' + syncStats.errors.join(' ; ') : '')

  try {
    const auditCol = $app.findCollectionByNameOrId('audit_logs')
    const audit = new Record(auditCol)
    audit.set('author', authRecord.getString('name') || authRecord.getString('email') || 'Admin')
    audit.set('action', 'SYNC_SIGMA')
    audit.set('target', 'Sigma API')
    audit.set('details', auditDetails)
    audit.set('result', syncStats.errors.length > 0 ? 'WARNING' : 'SUCCESS')
    $app.save(audit)
  } catch (_) {}

  return c.json(200, {
    success: true,
    message:
      syncStats.errors.length > 0
        ? 'Sincronização concluída com avisos: ' + syncStats.errors.join(' ; ')
        : 'Sincronização concluída com sucesso!',
    stats: syncStats,
    last_sync_at: nowIso,
  })
})

// 2.9 Rota para marcar os registros de exemplo (seed de demonstração) com o prefixo [EXEMPLO]
// — evita que dados fictícios sejam tratados como reais na produção.
routerAdd('POST', '/backend/v1/sigma/mark-example-data', (c) => {
  const authRecord = c.auth
  if (!authRecord) {
    return c.json(401, { success: false, message: 'Não autorizado' })
  }

  const stats = { servers: 0, plans: 0, resellers: 0, clients: 0, invoices: 0 }

  const markAll = (collectionName, fields, prefix) => {
    let col
    try {
      col = $app.findCollectionByNameOrId(collectionName)
    } catch (_) {
      return
    }
    const records = $app.findRecordsByFilter(collectionName, 'id != ""', '-created', 500, 0)
    for (const rec of records) {
      let touched = false
      for (const f of fields) {
        const original = rec.getString(f)
        if (original && !original.startsWith(prefix)) {
          rec.set(f, prefix + original)
          touched = true
        }
      }
      if (touched) {
        $app.save(rec)
        stats[collectionName]++
      }
    }
  }

  markAll('servers', ['name'], '[EXEMPLO] ')
  markAll('plans', ['name'], '[EXEMPLO] ')
  markAll('resellers', ['name', 'contact_email'], '[EXEMPLO] ')
  markAll('clients', ['name', 'email'], '[EXEMPLO] ')
  markAll('invoices', ['client_name'], '[EXEMPLO] ')

  try {
    const auditCol = $app.findCollectionByNameOrId('audit_logs')
    const audit = new Record(auditCol)
    audit.set('author', authRecord.getString('name') || authRecord.getString('email') || 'Admin')
    audit.set('action', 'MARK_EXAMPLE_DATA')
    audit.set('target', 'Dados de demonstração')
    audit.set(
      'details',
      `Registros de exemplo marcados: ${stats.clients} clientes, ${stats.resellers} revendedores, ${stats.plans} planos, ${stats.servers} servidores, ${stats.invoices} faturas`,
    )
    audit.set('result', 'SUCCESS')
    $app.save(audit)
  } catch (_) {}

  return c.json(200, {
    success: true,
    message:
      'Dados de exemplo marcados com o prefixo [EXEMPLO] — ' +
      `${stats.clients} clientes, ${stats.resellers} revendedores, ${stats.plans} planos, ` +
      `${stats.servers} servidores, ${stats.invoices} faturas.`,
    stats: stats,
  })
})

// 3. Rota para gerar Pix no Mercado Pago e emitir fatura
routerAdd('POST', '/backend/v1/billing/create-invoice', (c) => {
  const authRecord = c.auth
  if (!authRecord) {
    return c.json(401, { success: false, message: 'Não autorizado' })
  }

  let body = {}
  try {
    body = c.requestInfo().body || {}
  } catch (_) {}

  const targetType = body.target_type || 'client'
  const targetId = body.target_id
  const amount = parseFloat(body.amount) || 0
  const dueDate = body.due_date
  const planId = body.plan_id || ''
  const planName = body.plan_name || ''

  if (amount <= 0 || !dueDate) {
    return c.json(400, { success: false, message: 'Valor e data de vencimento são obrigatórios.' })
  }

  let clientRecord = null
  let resellerRecord = null

  if (targetType === 'client') {
    try {
      clientRecord = $app.findRecordById('clients', targetId)
    } catch (_) {
      try {
        clientRecord = $app.findFirstRecordByFilter('clients', `username = '${targetId}'`)
      } catch (_) {}
    }
    if (!clientRecord) {
      return c.json(404, { success: false, message: 'Cliente não encontrado.' })
    }
    if (!clientRecord.getBool('is_direct')) {
      return c.json(403, {
        success: false,
        message:
          'Aviso de segurança: este cliente pertence a uma sub-rede de revendedor e não pode ser cobrado diretamente pela conta principal.',
      })
    }
  } else {
    try {
      resellerRecord = $app.findRecordById('resellers', targetId)
    } catch (_) {
      try {
        resellerRecord = $app.findFirstRecordByFilter('resellers', `username = '${targetId}'`)
      } catch (_) {}
    }
    if (!resellerRecord) {
      return c.json(404, { success: false, message: 'Revendedor não encontrado.' })
    }
    if (!resellerRecord.getBool('is_direct')) {
      return c.json(403, {
        success: false,
        message:
          'Aviso de segurança: este revendedor não está diretamente ligado à sua conta principal.',
      })
    }
  }

  let settings
  try {
    settings = $app.findFirstRecordByFilter('settings', "id != ''")
  } catch (_) {}

  const mpToken = settings ? settings.getString('mp_access_token') : ''
  let pixQrCode = ''
  let pixCopyPaste = ''
  let mpPaymentId = ''

  if (mpToken) {
    try {
      const rawPayerEmail = clientRecord
        ? clientRecord.getString('email')
        : resellerRecord
          ? resellerRecord.getString('contact_email')
          : ''
      const payerEmail =
        rawPayerEmail.includes('@') && !rawPayerEmail.includes('exemplo.com') ? rawPayerEmail : ''
      const payerName =
        (clientRecord
          ? clientRecord.getString('name')
          : resellerRecord
            ? resellerRecord.getString('name')
            : '') || 'Cliente IPTV'

      const mpRes = $http.send({
        url: 'https://api.mercadopago.com/v1/payments',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + mpToken,
          'X-Idempotency-Key':
            'inv_' + Date.now() + '_' + Math.random().toString(36).substring(2, 8),
        },
        data: JSON.stringify({
          transaction_amount: amount,
          description:
            'Renovação IPTV - ' +
            (clientRecord
              ? clientRecord.getString('username')
              : resellerRecord.getString('username')),
          payment_method_id: 'pix',
          payer: payerEmail
            ? {
                email: payerEmail,
                first_name: payerName.split(' ')[0] || 'Cliente',
                last_name: payerName.split(' ').slice(1).join(' ') || 'IPTV',
              }
            : undefined,
        }),
        timeout: 15,
      })

      if (mpRes.statusCode >= 200 && mpRes.statusCode < 300) {
        const mpData = JSON.parse(mpRes.raw)
        mpPaymentId = String(mpData.id || '')
        if (mpData.point_of_interaction && mpData.point_of_interaction.transaction_data) {
          pixCopyPaste = mpData.point_of_interaction.transaction_data.qr_code || ''
          pixQrCode = mpData.point_of_interaction.transaction_data.qr_code_base64 || ''
        }
      }
    } catch (mpErr) {
      console.log('Erro ao criar pagamento Pix no Mercado Pago:', mpErr)
    }
  }

  const invoicesCol = $app.findCollectionByNameOrId('invoices')
  const inv = new Record(invoicesCol)
  const invNum = 'FAT-' + Date.now().toString().slice(-6)
  inv.set('invoice_number', invNum)
  inv.set('target_type', targetType)
  if (clientRecord) {
    inv.set('client_id', clientRecord.id)
    inv.set('client_username', clientRecord.getString('username'))
    inv.set('client_name', clientRecord.getString('name'))
    inv.set('plan_id', planId || clientRecord.getString('plan_id'))
    inv.set('plan_name', planName || clientRecord.getString('plan_name'))
  } else if (resellerRecord) {
    inv.set('reseller_id', resellerRecord.id)
    inv.set('reseller_username', resellerRecord.getString('username'))
    inv.set('plan_name', 'Mensalidade ' + resellerRecord.getString('membership_type'))
  }
  inv.set('amount', amount)
  inv.set('due_date', dueDate)
  inv.set('status', 'PENDING')
  inv.set('pix_qr_code', pixQrCode)
  inv.set('pix_copy_paste', pixCopyPaste)
  inv.set('mp_payment_id', mpPaymentId)
  $app.save(inv)

  try {
    const auditCol = $app.findCollectionByNameOrId('audit_logs')
    const audit = new Record(auditCol)
    audit.set('author', authRecord.getString('name') || authRecord.getString('email') || 'Admin')
    audit.set('action', 'CREATE_INVOICE')
    audit.set(
      'target',
      invNum +
        ' (' +
        (clientRecord ? clientRecord.getString('username') : resellerRecord.getString('username')) +
        ')',
    )
    audit.set(
      'details',
      `Fatura criada no valor de R$ ${amount.toFixed(2)} com vencimento em ${dueDate}`,
    )
    audit.set('result', 'SUCCESS')
    $app.save(audit)
  } catch (_) {}

  return c.json(200, {
    success: true,
    message: 'Fatura emitida com sucesso!',
    invoice: inv,
  })
})

// 4. Rota para confirmar pagamento e renovar automaticamente no Sigma (evita renovação dupla)
routerAdd('POST', '/backend/v1/billing/confirm-and-renew', (c) => {
  const authRecord = c.auth
  if (!authRecord) {
    return c.json(401, { success: false, message: 'Não autorizado' })
  }

  let body = {}
  try {
    body = c.requestInfo().body || {}
  } catch (_) {}

  const invoiceId = body.invoice_id
  if (!invoiceId) {
    return c.json(400, { success: false, message: 'ID da fatura é obrigatório.' })
  }

  let invoice
  try {
    invoice = $app.findRecordById('invoices', invoiceId)
  } catch (_) {
    return c.json(404, { success: false, message: 'Fatura não encontrada.' })
  }

  if (invoice.getString('status') === 'PAID' && invoice.getString('renewal_status') === 'RENEWED') {
    return c.json(200, {
      success: true,
      message: 'Esta fatura já foi paga e o acesso já se encontra renovado no Sigma.',
      already_renewed: true,
      invoice: invoice,
    })
  }

  const nowIso = new Date().toISOString()
  invoice.set('status', 'PAID')
  invoice.set('paid_at', nowIso)

  try {
    const paymentsCol = $app.findCollectionByNameOrId('payments')
    const pay = new Record(paymentsCol)
    pay.set('invoice_id', invoice.id)
    const amt = invoice.getFloat('amount')
    pay.set('amount', amt)
    pay.set('fee', amt * 0.0099)
    pay.set('net_amount', amt - amt * 0.0099)
    pay.set('payment_method', 'PIX')
    pay.set('confirmed_at', nowIso)
    pay.set(
      'payer_name',
      invoice.getString('client_name') ||
        invoice.getString('client_username') ||
        invoice.getString('reseller_username'),
    )
    $app.save(pay)
  } catch (_) {}

  let renewalLog = 'Pagamento registrado.'
  let renewalOk = true

  if (invoice.getString('target_type') === 'client') {
    const clientUser = invoice.getString('client_username')
    const planId = invoice.getString('plan_id')

    let settings
    try {
      settings = $app.findFirstRecordByFilter('settings', "id != ''")
    } catch (_) {}

    if (settings && settings.getString('sigma_api_key') && clientUser && planId) {
      let apiUrl = settings.getString('sigma_api_url') || 'https://apiiptv.quickgestor.com/api'
      apiUrl = apiUrl.replace(/\/+$/, '')

      // Autenticação tolerante a prefixo (tokens sigmab.pro vêm sem "pnl_").
      const rawKey = settings.getString('sigma_api_key')
      const rawToken = settings.getString('sigma_panel_token')
      const renewToken = rawToken || (!/^pnl_/.test(rawKey) ? rawKey : '')
      const headers = {
        'Content-Type': 'application/json',
        'x-api-key': rawKey,
      }
      if (renewToken) headers['x-painel-token'] = renewToken
      const mode = settings.getString('sigma_auth_mode')
      if (mode === 'credentials') {
        const dom = settings.getString('sigma_domain')
        const usr = settings.getString('sigma_master_user')
        const pwd = settings.getString('sigma_password')
        if (dom) headers['x-painel-dominio'] = dom
        if (usr) headers['x-painel-login'] = usr
        if (pwd) headers['x-painel-senha'] = pwd
      }

      try {
        const renewRes = $http.send({
          url: apiUrl + '/user-renew',
          method: 'POST',
          headers: headers,
          data: JSON.stringify({
            username: clientUser,
            package_id: planId,
          }),
          timeout: 25,
        })

        if (renewRes.statusCode === 200) {
          renewalLog = 'Renovado com sucesso no Sigma (POST /user-renew).'
          invoice.set('renewal_status', 'RENEWED')
          invoice.set('renewed_at', nowIso)

          try {
            const clientRec = $app.findFirstRecordByFilter('clients', `username = '${clientUser}'`)
            if (clientRec) {
              clientRec.set('status', 'ACTIVE')
              $app.save(clientRec)
            }
          } catch (_) {}
        } else {
          renewalOk = false
          renewalLog =
            'Falha ao renovar no Sigma: HTTP ' + renewRes.statusCode + ' - ' + renewRes.raw
          invoice.set('renewal_status', 'FAILED')
        }
      } catch (err) {
        renewalOk = false
        renewalLog = 'Erro ao conectar no Sigma para renovação: ' + (err.message || String(err))
        invoice.set('renewal_status', 'FAILED')
      }
    } else {
      renewalLog =
        'Chave do Sigma não configurada ou cliente sem package_id. Renovação marcada manualmente.'
      invoice.set('renewal_status', 'MANUAL_REQUIRED')
    }
  } else {
    renewalLog = 'Mensalidade de revenda confirmada.'
    invoice.set('renewal_status', 'RENEWED')
    invoice.set('renewed_at', nowIso)
  }

  invoice.set('renewal_notes', renewalLog)
  $app.save(invoice)

  try {
    const auditCol = $app.findCollectionByNameOrId('audit_logs')
    const audit = new Record(auditCol)
    audit.set('author', authRecord.getString('name') || authRecord.getString('email') || 'Admin')
    audit.set('action', 'CONFIRM_PAYMENT_RENEW')
    audit.set(
      'target',
      invoice.getString('invoice_number') +
        ' - ' +
        (invoice.getString('client_username') || invoice.getString('reseller_username')),
    )
    audit.set('details', `Pagamento confirmado e processado. Resultado: ${renewalLog}`)
    audit.set('result', renewalOk ? 'SUCCESS' : 'WARNING')
    $app.save(audit)
  } catch (_) {}

  return c.json(200, {
    success: true,
    message: 'Pagamento confirmado! ' + renewalLog,
    invoice: invoice,
  })
})
