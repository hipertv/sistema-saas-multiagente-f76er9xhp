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

// 2. Sincronização completa dos dados da conta principal e revendedores diretos.
// O núcleo é a função GLOBAL sigmaSyncAll (topo do arquivo) para que o cron da
// sincronização automática reutilize EXATAMENTE o mesmo caminho da sync manual.
// Variáveis "let settings"/"let apiUrl"/"let bearerToken"/"let headers" do corpo
// precisam de escopo próprio — por isso sigmaSyncAll aceita tudo como parâmetro.
// Revendedores vêm de GET /users?countServer=true (a API NÃO possui /resellers);
// clientes ausentes e servidores/planos ausentes viram sigma_removed=true.

// Global: sincroniza tudo que a API Sigma expõe (servidores/planos, revendedores,
// clientes), marca clientes que sumiram do Sigma, grava last_sync_at/sync_status
// e escreve a auditoria. Devolve as mesmas stats da rota manual.
function sigmaSyncAll(syncSettings, apiKey, apiUrl, headers, masterUser, isSigmabBase, authorName) {
  settings = syncSettings
  // 2.0 Estado para a lista de clientes: usernames vistos nesta passada.
  const seenClientUsernames = new Set()
  const syncStats = {
    servers: 0,
    plans: 0,
    resellers: 0,
    clients: 0,
    clientsRemoved: 0,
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
  // helper local: a Reseller API (painéis sigmab.pro) devolve listas Laravel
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
      syncStats.sectionsAttempted.push('servidores')
      syncStats.sectionsSucceeded++
      const resJson =
        serversRes.list !== null ? { data: { data: serversRes.list } } : JSON.parse(serversRes.raw)
      if (resJson.success === false) {
        throw new Error(resJson.message || resJson.error || 'A API respondeu com success:false')
      }
      const serverList = extractList(resJson, ['servers'])

      const serversCol = $app.findCollectionByNameOrId('servers')
      const plansCol = $app.findCollectionByNameOrId('plans')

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

  // 2.2 Importar Revendedores — GET /users (a API NÃO possui /resellers;
  // a Reseller API de painéis sigmab.pro lista revendedores por /users,
  // o mesmo caminho que a sincronização automática já usa).
  const directResellerUsernames = new Set()
  if (masterUser) {
    directResellerUsernames.add(masterUser)
  }

  try {
    syncStats.sectionsAttempted.push('revendedores')
    const upsertResellerReal = (r) => {
      const rUsername = String(r.username || '')
      if (!rUsername) return
      const rParent = String(r.parent_username || r.parentUserId || r.parent || '')
        .trim()
        .toLowerCase()
      const isDirect =
        !rParent || (masterUser && rParent === masterUser) || String(r.onlyThisReseller) === 'true'

      if (isDirect) {
        directResellerUsernames.add(rUsername.toLowerCase())
      }

      let resRec
      try {
        resRec = $app.findFirstRecordByFilter(
          'resellers',
          `username = '${rUsername.replace(/'/g, "''")}'`,
        )
      } catch (_) {
        resRec = new Record($app.findCollectionByNameOrId('resellers'))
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
        typeof r.credits === 'number' ? r.credits : parseFloat(r.credits || '0') || 0,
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
        resRec.set('membership_recurrence', String(r.membership_days_recurrency || '30'))
        resRec.set('membership_due_day', 10)
      } else {
        resRec.set('membership_recurrence', '')
        resRec.set('membership_due_day', 0)
      }
      resRec.set('contact_email', String(r.email || ''))
      resRec.set('contact_whatsapp', String(r.whatsapp || ''))
      resRec.set('notes', String(r.note || r.notes || ''))
      resRec.set('sigma_removed', false)
      $app.save(resRec)
      syncStats.resellers++
    }

    // GET /users?countServer=true paginado (o campo last_page pode vir no
    // topo do envelope ou em meta.last_page).
    let userPage = 1
    for (let i = 0; i < 40; i++) {
      const res = $http.send({
        url: apiUrl + '/users?page=' + userPage + '&per_page=100&countServer=true',
        method: 'GET',
        headers: headers,
        timeout: 45,
      })
      if (res.statusCode !== 200) {
        let errData = {}
        try {
          errData = JSON.parse(res.raw) || {}
        } catch (_) {}
        const apiMsg = errData.message || errData.error || ''
        syncStats.errors.push(
          'Falha ao obter revendedores (/users): HTTP ' +
            res.statusCode +
            (apiMsg ? ' — ' + apiMsg : ''),
        )
        break
      }
      let json = {}
      try {
        json = JSON.parse(res.raw)
      } catch (_) {}
      const items = extractList(json, ['users'])
      for (const r of items) {
        try {
          upsertResellerReal(r)
        } catch (e) {
          syncStats.errors.push('Falha ao gravar revendedor: ' + (e.message || String(e)))
        }
      }
      const lastPage = parseInt(
        (json.last_page || (json.meta && json.meta.last_page) || '1').toString(),
        10,
      )
      if (!items.length || (lastPage && userPage >= lastPage)) break
      userPage++
    }
  } catch (err) {
    syncStats.errors.push('Erro ao importar revendedores: ' + (err.message || String(err)))
  }

  // 2.3 Importar Clientes (GET /customers paginado na Reseller API; /users na SIGMAN)
  try {
    const clientsRes = fetchAllPaged(isSigmabBase ? '/customers' : '/users?todos=true')
    if (clientsRes.res.statusCode === 200) {
      syncStats.sectionsAttempted.push('clientes')
      syncStats.sectionsSucceeded++
      const resJson =
        clientsRes.list !== null ? { data: { data: clientsRes.list } } : JSON.parse(clientsRes.raw)
      if (resJson.success === false) {
        throw new Error(resJson.message || resJson.error || 'A API respondeu com success:false')
      }
      const userList = extractList(resJson, ['users', 'customers'])
      const clientsCol = $app.findCollectionByNameOrId('clients')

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
        clientRec.set('sigma_removed', false)
        seenClientUsernames.add(uUsername.toLowerCase())

        $app.save(clientRec)
        syncStats.clients++
      }

      // 2.3.1 Clientes que o Sigma NÃO devolveu nesta passada: marcar como
      // removido (soft-delete) em vez de apagar — preserva histórico de
      // faturas/renovações no painel.
      const seenList = Array.from(seenClientUsernames)
      if (seenList.length > 0) {
        const existing = $app.findRecordsByFilter(
          'clients',
          'sigma_removed != true',
          '-created',
          0,
          0,
        )
        for (const rec of existing) {
          if (seenClientUsernames.has(rec.getString('username').toLowerCase())) continue
          if (rec.getString('last_sync_at') === '') continue // nunca sincronizado → não marcar
          rec.set('sigma_removed', true)
          rec.set('status', 'INACTIVE')
          $app.save(rec)
          syncStats.clientsRemoved++
        }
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

  // details é text com max 5000 no schema — trunca ANTES de gravar para não
  // perder o registro de auditoria inteiro (mesmo bug do sigma-auto).
  function truncDetails(s, max) {
    s = String(s == null ? '' : s)
    return s.length > max ? s.slice(0, max - 1) + '…' : s
  }
  const errorsTxt =
    syncStats.errors.length > 20
      ? syncStats.errors.slice(0, 20).join(' ; ') +
        ' … +' +
        (syncStats.errors.length - 20) +
        ' erro(s) omitido(s)'
      : syncStats.errors.join(' ; ')
  const auditDetails = truncDetails(
    `Importados: ${syncStats.clients} clientes, ${syncStats.resellers} revendedores, ` +
      `${syncStats.plans} planos, ${syncStats.servers} servidores` +
      (syncStats.clientsRemoved > 0 ? `, ${syncStats.clientsRemoved} removidos no Sigma` : '') +
      (syncStats.errors.length > 0 ? ' | Erros: ' + errorsTxt : ''),
    4500,
  )
  const warningMsg = truncDetails('Sincronização concluída com avisos: ' + errorsTxt, 4500)

  try {
    const auditCol = $app.findCollectionByNameOrId('audit_logs')
    const audit = new Record(auditCol)
    audit.set('author', authorName || 'Sincronização automática')
    audit.set('action', 'SYNC_SIGMA')
    audit.set('target', 'Sigma API')
    audit.set('details', auditDetails)
    audit.set('result', syncStats.errors.length > 0 ? 'WARNING' : 'SUCCESS')
    $app.save(audit)
  } catch (_) {}

  return {
    success: true,
    message: syncStats.errors.length > 0 ? warningMsg : 'Sincronização concluída com sucesso!',
    stats: syncStats,
    last_sync_at: nowIso,
  }
}

// Rota HTTP da sincronização manual (usa a MESMA função global do cron).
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

  // 2.2 Importar Revendedores — GET /users (a API NÃO possui /resellers;
  // a Reseller API de painéis sigmab.pro lista revendedores por /users,
  // o mesmo caminho que a sincronização automática já usa).
  const directResellerUsernames = new Set()
  if (masterUser) {
    directResellerUsernames.add(masterUser)
  }

  try {
    syncStats.sectionsAttempted.push('revendedores')
    let userPage = 1
    for (let i = 0; i < 40; i++) {
      const res = $http.send({
        url: apiUrl + '/users?page=' + userPage + '&per_page=100&countServer=true',
        method: 'GET',
        headers: headers,
        timeout: 45,
      })
      if (res.statusCode !== 200) {
        let errData = {}
        try {
          errData = JSON.parse(res.raw) || {}
        } catch (_) {}
        const apiMsg = errData.message || errData.error || ''
        syncStats.errors.push(
          'Falha ao obter revendedores (/users): HTTP ' +
            res.statusCode +
            (apiMsg ? ' — ' + apiMsg : ''),
        )
        break
      }
      let json = {}
      try {
        json = JSON.parse(res.raw)
      } catch (_) {}
      const items = extractList(json, ['users'])
      for (const r of items) {
        const rUsername = String(r.username || '')
        if (!rUsername) continue
        const rParent = String(r.parent_username || r.parentUserId || r.parent || '')
          .trim()
          .toLowerCase()
        const isDirect =
          !rParent ||
          (masterUser && rParent === masterUser) ||
          String(r.onlyThisReseller) === 'true'
        if (isDirect) {
          directResellerUsernames.add(rUsername.toLowerCase())
        }

        let resRec
        try {
          resRec = $app.findFirstRecordByFilter(
            'resellers',
            `username = '${rUsername.replace(/'/g, "''")}'`,
          )
        } catch (_) {
          resRec = new Record($app.findCollectionByNameOrId('resellers'))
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
          typeof r.credits === 'number' ? r.credits : parseFloat(r.credits || '0') || 0,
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
          resRec.set('membership_recurrence', String(r.membership_days_recurrency || '30'))
          resRec.set('membership_due_day', 10)
        } else {
          resRec.set('membership_recurrence', '')
          resRec.set('membership_due_day', 0)
        }
        resRec.set('contact_email', String(r.email || ''))
        resRec.set('contact_whatsapp', String(r.whatsapp || ''))
        resRec.set('notes', String(r.note || r.notes || ''))
        resRec.set('sigma_removed', false)
        $app.save(resRec)
        syncStats.resellers++
      }
      const lastPage = parseInt(
        (json.last_page || (json.meta && json.meta.last_page) || '1').toString(),
        10,
      )
      if (!items.length || (lastPage && userPage >= lastPage)) break
      userPage++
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
    // Mensalidade de REVENDEDOR (mensalista): renova o membership na Sigma
    // usando o MESMO caminho Bearer da sincronização (sigmab.pro => Bearer).
    renewalLog = 'Mensalidade de revenda confirmada.'
    invoice.set('renewal_status', 'RENEWED')
    invoice.set('renewed_at', nowIso)

    let settings
    try {
      settings = $app.findFirstRecordByFilter('settings', "id != ''")
    } catch (_) {}

    if (settings) {
      let resellerRec = null
      try {
        resellerRec = $app.findFirstRecordByFilter(
          'resellers',
          `username = '${invoice.getString('reseller_username')}'`,
        )
      } catch (_) {}

      const sigmaUserId = resellerRec ? resellerRec.getString('sigma_id') : ''
      if (sigmaUserId) {
        try {
          let apiUrl = settings.getString('sigma_api_url') || 'https://apiiptv.quickgestor.com/api'
          apiUrl = apiUrl.replace(/\/+$/, '')
          const rawKey = settings.getString('sigma_api_key')
          const rawToken = settings.getString('sigma_panel_token')
          const renewToken = rawToken || (!/^pnl_/.test(rawKey) ? rawKey : '')
          const isSigmabBase = /sigmab\.pro/.test(apiUrl)
          const renewHeaders = { 'Content-Type': 'application/json' }
          if (isSigmabBase) {
            renewHeaders.Authorization = 'Bearer ' + renewToken
          } else {
            renewHeaders['x-api-key'] = rawKey
            if (renewToken) renewHeaders['x-painel-token'] = renewToken
            if (settings.getString('sigma_auth_mode') === 'credentials') {
              const dom = settings.getString('sigma_domain')
              const usr = settings.getString('sigma_master_user')
              const pwd = settings.getString('sigma_password')
              if (dom) renewHeaders['x-painel-dominio'] = dom
              if (usr) renewHeaders['x-painel-login'] = usr
              if (pwd) renewHeaders['x-painel-senha'] = pwd
            }
          }

          const renewRes = $http.send({
            url: apiUrl + '/users/' + encodeURIComponent(sigmaUserId) + '/membership/renew',
            method: 'POST',
            headers: renewHeaders,
            data: JSON.stringify({ months: 1 }),
            timeout: 25,
          })

          if (renewRes.statusCode >= 200 && renewRes.statusCode < 300) {
            renewalLog =
              'Mensalidade de revenda confirmada e membership renovado no Sigma (POST /users/' +
              sigmaUserId +
              '/membership/renew).'
          } else {
            renewalOk = false
            renewalLog =
              'Mensalidade confirmada, mas a renovação no Sigma falhou: HTTP ' +
              renewRes.statusCode +
              ' - ' +
              renewRes.raw
            invoice.set('renewal_status', 'FAILED')
          }
        } catch (err) {
          renewalOk = false
          renewalLog =
            'Mensalidade confirmada, mas a renovação no Sigma falhou: ' +
            (err.message || String(err))
          invoice.set('renewal_status', 'FAILED')
        }
      } else {
        renewalLog =
          'Mensalidade confirmada. Revendedor sem sigma_id local — renovação de membership não enviada à Sigma.'
      }
    } else {
      renewalLog = 'Mensalidade confirmada. Configurações do Sigma ausentes.'
    }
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

// ============================================================================
// 5. GESTÃO COMPLETA VIA API SIGMA: CLIENTES E REVENDEDORES (CRUD)
// ============================================================================

// 5.1 Criar Cliente na API Sigma + sincronizar local
routerAdd('POST', '/backend/v1/sigma/clients/create', (c) => {
  function sigmaCfgFn() {
    let settings = null
    try {
      settings = $app.findFirstRecordByFilter('settings', "id != ''")
    } catch (_) {}

    if (!settings) {
      throw new Error('Configurações não encontradas no sistema.')
    }

    const apiKey = settings.getString('sigma_api_key')
    if (!apiKey) {
      throw new Error('API Key do Sigma não configurada em Configurações.')
    }

    let apiUrl = settings.getString('sigma_api_url') || 'https://apiiptv.quickgestor.com/api'
    apiUrl = apiUrl.replace(/\/+$/, '')

    const isSigmabBase = /sigmab\.pro/.test(apiUrl)
    let bearerToken = settings.getString('sigma_panel_token')
    if (!bearerToken && !/^pnl_/.test(apiKey)) {
      bearerToken = apiKey
    }

    const headers = { 'Content-Type': 'application/json' }
    if (isSigmabBase) {
      if (!bearerToken) {
        throw new Error('Token Bearer do painel Sigma obrigatório para sigmab.pro.')
      }
      headers.Authorization = 'Bearer ' + bearerToken
    } else {
      headers['x-api-key'] = apiKey
      const mode = settings.getString('sigma_auth_mode') || 'token'
      if (mode === 'credentials') {
        const dom = settings.getString('sigma_domain')
        const usr = settings.getString('sigma_master_user')
        const pwd = settings.getString('sigma_password')
        if (dom) headers['x-painel-dominio'] = dom
        if (usr) headers['x-painel-login'] = usr
        if (pwd) headers['x-painel-senha'] = pwd
      } else if (bearerToken) {
        headers['x-painel-token'] = bearerToken
      }
    }

    const masterUser = (settings.getString('sigma_master_user') || '').trim()

    return {
      settings: settings,
      apiUrl: apiUrl,
      headers: headers,
      isSigmabBase: isSigmabBase,
      masterUser: masterUser,
    }
  }

  function sigmaErrFn(res, fallbackMessage) {
    let errData = {}
    let apiMsg = ''
    try {
      errData = JSON.parse(res.raw) || {}
      apiMsg = errData.message || errData.error || errData.msg || ''
      if (!apiMsg && errData.errors) {
        if (typeof errData.errors === 'object') {
          const parts = []
          for (const k in errData.errors) {
            const v = errData.errors[k]
            parts.push(Array.isArray(v) ? v.join(', ') : String(v))
          }
          apiMsg = parts.join(' | ')
        } else {
          apiMsg = String(errData.errors)
        }
      }
    } catch (_) {}

    const fullMsg = apiMsg
      ? `HTTP ${res.statusCode} - ${apiMsg}`
      : `HTTP ${res.statusCode} - ${fallbackMessage || res.raw || 'Erro desconhecido'}`
    return { fullMsg: fullMsg, data: errData }
  }

  function sigmaAuditFn(author, action, target, details, result) {
    try {
      const auditCol = $app.findCollectionByNameOrId('audit_logs')
      const audit = new Record(auditCol)
      audit.set('author', author || 'Admin')
      audit.set('action', action)
      audit.set('target', target)
      audit.set('details', details)
      audit.set('result', result ? 'SUCCESS' : 'FAILED')
      $app.save(audit)
    } catch (_) {}
  }

  const authRecord = c.auth
  if (!authRecord) {
    return c.json(401, { success: false, message: 'Não autorizado' })
  }
  const authorName = authRecord.getString('name') || authRecord.getString('email') || 'Admin'

  let body = {}
  try {
    body = c.requestInfo().body || {}
  } catch (_) {}

  const username = String(body.username || '').trim()
  const password = String(body.password || '').trim()
  if (!username) {
    return c.json(400, { success: false, message: 'O nome de usuário (username) é obrigatório.' })
  }

  let config
  try {
    config = sigmaCfgFn()
  } catch (err) {
    return c.json(400, { success: false, message: err.message })
  }

  const endpoint = config.isSigmabBase ? '/customers' : '/users'
  const payload = {
    username: username,
    password: password || Math.random().toString(36).slice(-8),
    name: body.name || username,
    email: body.email || '',
    whatsapp: body.whatsapp || '',
    notes: body.notes || '',
    package_id: body.package_id || body.plan_id || '',
    server_id: body.server_id || '',
    connections: parseInt(body.connections || '1', 10) || 1,
    is_trial: Boolean(body.is_trial),
  }
  if (config.isSigmabBase) {
    payload.packageId = payload.package_id
    payload.serverId = payload.server_id
    payload.isTrial = payload.is_trial
  }

  let res
  try {
    res = $http.send({
      url: config.apiUrl + endpoint,
      method: 'POST',
      headers: config.headers,
      data: JSON.stringify(payload),
      timeout: 30,
    })
  } catch (err) {
    const msg = 'Erro de rede ao conectar à API Sigma: ' + (err.message || String(err))
    sigmaAuditFn(authorName, 'SIGMA_CLIENT_CREATE', username, msg, false)
    return c.json(500, { success: false, message: msg })
  }

  if (res.statusCode < 200 || res.statusCode >= 300) {
    const errInfo = sigmaErrFn(res, 'Falha ao criar cliente no Sigma')
    sigmaAuditFn(authorName, 'SIGMA_CLIENT_CREATE', username, errInfo.fullMsg, false)
    return c.json(res.statusCode, {
      success: false,
      statusCode: res.statusCode,
      message: errInfo.fullMsg,
      data: errInfo.data,
    })
  }

  let resData = {}
  try {
    resData = JSON.parse(res.raw) || {}
  } catch (_) {}
  const createdObj = resData.data || resData.customer || resData.user || resData

  // Refletir no banco local
  let localRecord
  try {
    const clientsCol = $app.findCollectionByNameOrId('clients')
    try {
      localRecord = $app.findFirstRecordByFilter(
        'clients',
        `username = '${username.replace(/'/g, "''")}'`,
      )
    } catch (_) {
      localRecord = new Record(clientsCol)
    }

    localRecord.set('sigma_id', String(createdObj.id || createdObj.sigma_id || ''))
    localRecord.set('username', username)
    localRecord.set('password', payload.password)
    localRecord.set('name', payload.name)
    localRecord.set('email', payload.email)
    localRecord.set('whatsapp', payload.whatsapp)
    localRecord.set('notes', payload.notes)
    localRecord.set('plan_id', String(payload.package_id || ''))
    localRecord.set('plan_name', String(body.plan_name || 'Plano Padrão'))
    localRecord.set('server_id', String(payload.server_id || ''))
    localRecord.set('server_name', String(body.server_name || 'Servidor'))
    localRecord.set('reseller_username', config.masterUser || 'Conta Principal')
    localRecord.set('is_direct', true)
    localRecord.set('status', payload.is_trial ? 'TRIAL' : 'ACTIVE')
    localRecord.set('is_trial', payload.is_trial)
    localRecord.set('connections', payload.connections)
    localRecord.set('plan_price', parseFloat(body.plan_price) || 25)
    localRecord.set('last_sync_at', new Date().toISOString())
    $app.save(localRecord)
  } catch (saveErr) {
    // registro salvo na API Sigma com sucesso, erro apenas local
  }

  sigmaAuditFn(
    authorName,
    'SIGMA_CLIENT_CREATE',
    username,
    `Cliente criado com sucesso na API Sigma (${endpoint})`,
    true,
  )

  return c.json(200, {
    success: true,
    message: `Cliente ${username} criado com sucesso no Sigma!`,
    client: localRecord,
    sigma_response: resData,
  })
})

// 5.2 Editar Cliente na API Sigma + sincronizar local
routerAdd('POST', '/backend/v1/sigma/clients/update', (c) => {
  function sigmaCfgFn() {
    let settings = null
    try {
      settings = $app.findFirstRecordByFilter('settings', "id != ''")
    } catch (_) {}

    if (!settings) {
      throw new Error('Configurações não encontradas no sistema.')
    }

    const apiKey = settings.getString('sigma_api_key')
    if (!apiKey) {
      throw new Error('API Key do Sigma não configurada em Configurações.')
    }

    let apiUrl = settings.getString('sigma_api_url') || 'https://apiiptv.quickgestor.com/api'
    apiUrl = apiUrl.replace(/\/+$/, '')

    const isSigmabBase = /sigmab\.pro/.test(apiUrl)
    let bearerToken = settings.getString('sigma_panel_token')
    if (!bearerToken && !/^pnl_/.test(apiKey)) {
      bearerToken = apiKey
    }

    const headers = { 'Content-Type': 'application/json' }
    if (isSigmabBase) {
      if (!bearerToken) {
        throw new Error('Token Bearer do painel Sigma obrigatório para sigmab.pro.')
      }
      headers.Authorization = 'Bearer ' + bearerToken
    } else {
      headers['x-api-key'] = apiKey
      const mode = settings.getString('sigma_auth_mode') || 'token'
      if (mode === 'credentials') {
        const dom = settings.getString('sigma_domain')
        const usr = settings.getString('sigma_master_user')
        const pwd = settings.getString('sigma_password')
        if (dom) headers['x-painel-dominio'] = dom
        if (usr) headers['x-painel-login'] = usr
        if (pwd) headers['x-painel-senha'] = pwd
      } else if (bearerToken) {
        headers['x-painel-token'] = bearerToken
      }
    }

    const masterUser = (settings.getString('sigma_master_user') || '').trim()

    return {
      settings: settings,
      apiUrl: apiUrl,
      headers: headers,
      isSigmabBase: isSigmabBase,
      masterUser: masterUser,
    }
  }

  function sigmaErrFn(res, fallbackMessage) {
    let errData = {}
    let apiMsg = ''
    try {
      errData = JSON.parse(res.raw) || {}
      apiMsg = errData.message || errData.error || errData.msg || ''
      if (!apiMsg && errData.errors) {
        if (typeof errData.errors === 'object') {
          const parts = []
          for (const k in errData.errors) {
            const v = errData.errors[k]
            parts.push(Array.isArray(v) ? v.join(', ') : String(v))
          }
          apiMsg = parts.join(' | ')
        } else {
          apiMsg = String(errData.errors)
        }
      }
    } catch (_) {}

    const fullMsg = apiMsg
      ? `HTTP ${res.statusCode} - ${apiMsg}`
      : `HTTP ${res.statusCode} - ${fallbackMessage || res.raw || 'Erro desconhecido'}`
    return { fullMsg: fullMsg, data: errData }
  }

  function sigmaAuditFn(author, action, target, details, result) {
    try {
      const auditCol = $app.findCollectionByNameOrId('audit_logs')
      const audit = new Record(auditCol)
      audit.set('author', author || 'Admin')
      audit.set('action', action)
      audit.set('target', target)
      audit.set('details', details)
      audit.set('result', result ? 'SUCCESS' : 'FAILED')
      $app.save(audit)
    } catch (_) {}
  }

  const authRecord = c.auth
  if (!authRecord) {
    return c.json(401, { success: false, message: 'Não autorizado' })
  }
  const authorName = authRecord.getString('name') || authRecord.getString('email') || 'Admin'

  let body = {}
  try {
    body = c.requestInfo().body || {}
  } catch (_) {}

  const username = String(body.username || '').trim()
  const sigmaId = String(body.sigma_id || '').trim()
  const idOrUsername = sigmaId || username
  if (!idOrUsername) {
    return c.json(400, {
      success: false,
      message: 'Identificador (sigma_id ou username) é obrigatório.',
    })
  }

  let config
  try {
    config = sigmaCfgFn()
  } catch (err) {
    return c.json(400, { success: false, message: err.message })
  }

  const endpoint = config.isSigmabBase
    ? `/customers/${encodeURIComponent(idOrUsername)}`
    : `/users/${encodeURIComponent(idOrUsername)}`

  const payload = {}
  if (body.name !== undefined) payload.name = body.name
  if (body.password) payload.password = body.password
  if (body.email !== undefined) payload.email = body.email
  if (body.whatsapp !== undefined) payload.whatsapp = body.whatsapp
  if (body.notes !== undefined) payload.notes = body.notes
  if (body.package_id || body.plan_id) {
    payload.package_id = body.package_id || body.plan_id
    if (config.isSigmabBase) payload.packageId = payload.package_id
  }
  if (body.server_id) {
    payload.server_id = body.server_id
    if (config.isSigmabBase) payload.serverId = payload.server_id
  }
  if (body.connections !== undefined) payload.connections = parseInt(body.connections, 10) || 1
  if (body.status !== undefined) payload.status = body.status

  let res
  try {
    // Tentamos PUT primeiro
    res = $http.send({
      url: config.apiUrl + endpoint,
      method: 'PUT',
      headers: config.headers,
      data: JSON.stringify(payload),
      timeout: 30,
    })
    // Se a API não aceitar PUT (ex: 405 Method Not Allowed), tentar POST
    if (res.statusCode === 405) {
      res = $http.send({
        url: config.apiUrl + endpoint,
        method: 'POST',
        headers: config.headers,
        data: JSON.stringify(payload),
        timeout: 30,
      })
    }
  } catch (err) {
    const msg = 'Erro de rede ao editar cliente no Sigma: ' + (err.message || String(err))
    sigmaAuditFn(authorName, 'SIGMA_CLIENT_UPDATE', idOrUsername, msg, false)
    return c.json(500, { success: false, message: msg })
  }

  if (res.statusCode < 200 || res.statusCode >= 300) {
    const errInfo = sigmaErrFn(res, 'Falha ao atualizar cliente no Sigma')
    sigmaAuditFn(authorName, 'SIGMA_CLIENT_UPDATE', idOrUsername, errInfo.fullMsg, false)
    return c.json(res.statusCode, {
      success: false,
      statusCode: res.statusCode,
      message: errInfo.fullMsg,
      data: errInfo.data,
    })
  }

  // Atualizar registro local
  let updatedLocal = null
  try {
    if (body.id) {
      updatedLocal = $app.findRecordById('clients', body.id)
    } else if (username) {
      updatedLocal = $app.findFirstRecordByFilter(
        'clients',
        `username = '${username.replace(/'/g, "''")}'`,
      )
    }
    if (updatedLocal) {
      if (body.name !== undefined) updatedLocal.set('name', body.name)
      if (body.password) updatedLocal.set('password', body.password)
      if (body.email !== undefined) updatedLocal.set('email', body.email)
      if (body.whatsapp !== undefined) updatedLocal.set('whatsapp', body.whatsapp)
      if (body.notes !== undefined) updatedLocal.set('notes', body.notes)
      if (body.plan_id) updatedLocal.set('plan_id', body.plan_id)
      if (body.plan_name) updatedLocal.set('plan_name', body.plan_name)
      if (body.server_id) updatedLocal.set('server_id', body.server_id)
      if (body.server_name) updatedLocal.set('server_name', body.server_name)
      if (body.status) updatedLocal.set('status', body.status)
      if (body.connections) updatedLocal.set('connections', parseInt(body.connections, 10))
      $app.save(updatedLocal)
    }
  } catch (_) {}

  sigmaAuditFn(
    authorName,
    'SIGMA_CLIENT_UPDATE',
    idOrUsername,
    `Cliente atualizado com sucesso no Sigma (${endpoint})`,
    true,
  )

  return c.json(200, {
    success: true,
    message: `Cliente ${username || idOrUsername} atualizado com sucesso no Sigma!`,
    client: updatedLocal,
  })
})

// 5.3 Excluir Cliente na API Sigma + remover local
routerAdd('POST', '/backend/v1/sigma/clients/delete', (c) => {
  function sigmaCfgFn() {
    let settings = null
    try {
      settings = $app.findFirstRecordByFilter('settings', "id != ''")
    } catch (_) {}

    if (!settings) {
      throw new Error('Configurações não encontradas no sistema.')
    }

    const apiKey = settings.getString('sigma_api_key')
    if (!apiKey) {
      throw new Error('API Key do Sigma não configurada em Configurações.')
    }

    let apiUrl = settings.getString('sigma_api_url') || 'https://apiiptv.quickgestor.com/api'
    apiUrl = apiUrl.replace(/\/+$/, '')

    const isSigmabBase = /sigmab\.pro/.test(apiUrl)
    let bearerToken = settings.getString('sigma_panel_token')
    if (!bearerToken && !/^pnl_/.test(apiKey)) {
      bearerToken = apiKey
    }

    const headers = { 'Content-Type': 'application/json' }
    if (isSigmabBase) {
      if (!bearerToken) {
        throw new Error('Token Bearer do painel Sigma obrigatório para sigmab.pro.')
      }
      headers.Authorization = 'Bearer ' + bearerToken
    } else {
      headers['x-api-key'] = apiKey
      const mode = settings.getString('sigma_auth_mode') || 'token'
      if (mode === 'credentials') {
        const dom = settings.getString('sigma_domain')
        const usr = settings.getString('sigma_master_user')
        const pwd = settings.getString('sigma_password')
        if (dom) headers['x-painel-dominio'] = dom
        if (usr) headers['x-painel-login'] = usr
        if (pwd) headers['x-painel-senha'] = pwd
      } else if (bearerToken) {
        headers['x-painel-token'] = bearerToken
      }
    }

    const masterUser = (settings.getString('sigma_master_user') || '').trim()

    return {
      settings: settings,
      apiUrl: apiUrl,
      headers: headers,
      isSigmabBase: isSigmabBase,
      masterUser: masterUser,
    }
  }

  function sigmaErrFn(res, fallbackMessage) {
    let errData = {}
    let apiMsg = ''
    try {
      errData = JSON.parse(res.raw) || {}
      apiMsg = errData.message || errData.error || errData.msg || ''
      if (!apiMsg && errData.errors) {
        if (typeof errData.errors === 'object') {
          const parts = []
          for (const k in errData.errors) {
            const v = errData.errors[k]
            parts.push(Array.isArray(v) ? v.join(', ') : String(v))
          }
          apiMsg = parts.join(' | ')
        } else {
          apiMsg = String(errData.errors)
        }
      }
    } catch (_) {}

    const fullMsg = apiMsg
      ? `HTTP ${res.statusCode} - ${apiMsg}`
      : `HTTP ${res.statusCode} - ${fallbackMessage || res.raw || 'Erro desconhecido'}`
    return { fullMsg: fullMsg, data: errData }
  }

  function sigmaAuditFn(author, action, target, details, result) {
    try {
      const auditCol = $app.findCollectionByNameOrId('audit_logs')
      const audit = new Record(auditCol)
      audit.set('author', author || 'Admin')
      audit.set('action', action)
      audit.set('target', target)
      audit.set('details', details)
      audit.set('result', result ? 'SUCCESS' : 'FAILED')
      $app.save(audit)
    } catch (_) {}
  }

  const authRecord = c.auth
  if (!authRecord) {
    return c.json(401, { success: false, message: 'Não autorizado' })
  }
  const authorName = authRecord.getString('name') || authRecord.getString('email') || 'Admin'

  let body = {}
  try {
    body = c.requestInfo().body || {}
  } catch (_) {}

  const username = String(body.username || '').trim()
  const sigmaId = String(body.sigma_id || '').trim()
  const localId = String(body.id || '').trim()
  const idOrUsername = sigmaId || username
  if (!idOrUsername) {
    return c.json(400, {
      success: false,
      message: 'Identificador do cliente é obrigatório para exclusão.',
    })
  }

  let config
  try {
    config = sigmaCfgFn()
  } catch (err) {
    return c.json(400, { success: false, message: err.message })
  }

  const endpoint = config.isSigmabBase
    ? `/customers/${encodeURIComponent(idOrUsername)}`
    : `/users/${encodeURIComponent(idOrUsername)}`

  let res
  try {
    res = $http.send({
      url: config.apiUrl + endpoint,
      method: 'DELETE',
      headers: config.headers,
      timeout: 30,
    })
    // Se DELETE retornar 405 Method Not Allowed na base SIGMAN, tentar POST em /user-delete
    if (res.statusCode === 405 && !config.isSigmabBase) {
      res = $http.send({
        url: config.apiUrl + '/user-delete',
        method: 'POST',
        headers: config.headers,
        data: JSON.stringify({ id: idOrUsername, username: username }),
        timeout: 30,
      })
    }
  } catch (err) {
    const msg = 'Erro de rede ao excluir cliente no Sigma: ' + (err.message || String(err))
    sigmaAuditFn(authorName, 'SIGMA_CLIENT_DELETE', idOrUsername, msg, false)
    return c.json(500, { success: false, message: msg })
  }

  if (res.statusCode < 200 || res.statusCode >= 300) {
    const errInfo = sigmaErrFn(res, 'Falha ao excluir cliente no Sigma')
    sigmaAuditFn(authorName, 'SIGMA_CLIENT_DELETE', idOrUsername, errInfo.fullMsg, false)
    return c.json(res.statusCode, {
      success: false,
      statusCode: res.statusCode,
      message: errInfo.fullMsg,
      data: errInfo.data,
    })
  }

  // Deletar ou inativar no banco local
  try {
    let rec = null
    if (localId) {
      rec = $app.findRecordById('clients', localId)
    } else if (username) {
      rec = $app.findFirstRecordByFilter('clients', `username = '${username.replace(/'/g, "''")}'`)
    }
    if (rec) {
      $app.delete(rec)
    }
  } catch (_) {}

  sigmaAuditFn(
    authorName,
    'SIGMA_CLIENT_DELETE',
    idOrUsername,
    `Cliente excluído com sucesso no Sigma (${endpoint})`,
    true,
  )

  return c.json(200, {
    success: true,
    message: `Cliente ${username || idOrUsername} excluído com sucesso do Sigma e da base local!`,
  })
})

// 5.4 Criar Revendedor na API Sigma + sincronizar local
routerAdd('POST', '/backend/v1/sigma/resellers/create', (c) => {
  function sigmaCfgFn() {
    let settings = null
    try {
      settings = $app.findFirstRecordByFilter('settings', "id != ''")
    } catch (_) {}

    if (!settings) {
      throw new Error('Configurações não encontradas no sistema.')
    }

    const apiKey = settings.getString('sigma_api_key')
    if (!apiKey) {
      throw new Error('API Key do Sigma não configurada em Configurações.')
    }

    let apiUrl = settings.getString('sigma_api_url') || 'https://apiiptv.quickgestor.com/api'
    apiUrl = apiUrl.replace(/\/+$/, '')

    const isSigmabBase = /sigmab\.pro/.test(apiUrl)
    let bearerToken = settings.getString('sigma_panel_token')
    if (!bearerToken && !/^pnl_/.test(apiKey)) {
      bearerToken = apiKey
    }

    const headers = { 'Content-Type': 'application/json' }
    if (isSigmabBase) {
      if (!bearerToken) {
        throw new Error('Token Bearer do painel Sigma obrigatório para sigmab.pro.')
      }
      headers.Authorization = 'Bearer ' + bearerToken
    } else {
      headers['x-api-key'] = apiKey
      const mode = settings.getString('sigma_auth_mode') || 'token'
      if (mode === 'credentials') {
        const dom = settings.getString('sigma_domain')
        const usr = settings.getString('sigma_master_user')
        const pwd = settings.getString('sigma_password')
        if (dom) headers['x-painel-dominio'] = dom
        if (usr) headers['x-painel-login'] = usr
        if (pwd) headers['x-painel-senha'] = pwd
      } else if (bearerToken) {
        headers['x-painel-token'] = bearerToken
      }
    }

    const masterUser = (settings.getString('sigma_master_user') || '').trim()

    return {
      settings: settings,
      apiUrl: apiUrl,
      headers: headers,
      isSigmabBase: isSigmabBase,
      masterUser: masterUser,
    }
  }

  function sigmaErrFn(res, fallbackMessage) {
    let errData = {}
    let apiMsg = ''
    try {
      errData = JSON.parse(res.raw) || {}
      apiMsg = errData.message || errData.error || errData.msg || ''
      if (!apiMsg && errData.errors) {
        if (typeof errData.errors === 'object') {
          const parts = []
          for (const k in errData.errors) {
            const v = errData.errors[k]
            parts.push(Array.isArray(v) ? v.join(', ') : String(v))
          }
          apiMsg = parts.join(' | ')
        } else {
          apiMsg = String(errData.errors)
        }
      }
    } catch (_) {}

    const fullMsg = apiMsg
      ? `HTTP ${res.statusCode} - ${apiMsg}`
      : `HTTP ${res.statusCode} - ${fallbackMessage || res.raw || 'Erro desconhecido'}`
    return { fullMsg: fullMsg, data: errData }
  }

  function sigmaAuditFn(author, action, target, details, result) {
    try {
      const auditCol = $app.findCollectionByNameOrId('audit_logs')
      const audit = new Record(auditCol)
      audit.set('author', author || 'Admin')
      audit.set('action', action)
      audit.set('target', target)
      audit.set('details', details)
      audit.set('result', result ? 'SUCCESS' : 'FAILED')
      $app.save(audit)
    } catch (_) {}
  }

  const authRecord = c.auth
  if (!authRecord) {
    return c.json(401, { success: false, message: 'Não autorizado' })
  }
  const authorName = authRecord.getString('name') || authRecord.getString('email') || 'Admin'

  let body = {}
  try {
    body = c.requestInfo().body || {}
  } catch (_) {}

  const username = String(body.username || '').trim()
  const password = String(body.password || '').trim()
  if (!username) {
    return c.json(400, {
      success: false,
      message: 'O nome de usuário do revendedor é obrigatório.',
    })
  }

  let config
  try {
    config = sigmaCfgFn()
  } catch (err) {
    return c.json(400, { success: false, message: err.message })
  }

  const endpoint = '/resellers'
  const payload = {
    username: username,
    password: password || Math.random().toString(36).slice(-8),
    name: body.name || username,
    email: body.email || body.contact_email || '',
    whatsapp: body.whatsapp || body.contact_whatsapp || '',
    notes: body.notes || '',
    credits: parseInt(body.credits || '0', 10) || 0,
    role: body.role || 'reseller',
  }

  let res
  try {
    res = $http.send({
      url: config.apiUrl + endpoint,
      method: 'POST',
      headers: config.headers,
      data: JSON.stringify(payload),
      timeout: 30,
    })
  } catch (err) {
    const msg =
      'Erro de rede ao conectar à API Sigma para criar revendedor: ' + (err.message || String(err))
    sigmaAuditFn(authorName, 'SIGMA_RESELLER_CREATE', username, msg, false)
    return c.json(500, { success: false, message: msg })
  }

  if (res.statusCode < 200 || res.statusCode >= 300) {
    const errInfo = sigmaErrFn(res, 'A API Sigma recusou a criação do revendedor.')
    sigmaAuditFn(authorName, 'SIGMA_RESELLER_CREATE', username, errInfo.fullMsg, false)
    return c.json(res.statusCode, {
      success: false,
      statusCode: res.statusCode,
      message: errInfo.fullMsg,
      data: errInfo.data,
    })
  }

  let resData = {}
  try {
    resData = JSON.parse(res.raw) || {}
  } catch (_) {}
  const createdObj = resData.data || resData.reseller || resData

  // Refletir no banco local
  let localRecord
  try {
    const resellersCol = $app.findCollectionByNameOrId('resellers')
    try {
      localRecord = $app.findFirstRecordByFilter(
        'resellers',
        `username = '${username.replace(/'/g, "''")}'`,
      )
    } catch (_) {
      localRecord = new Record(resellersCol)
    }

    localRecord.set('sigma_id', String(createdObj.id || ''))
    localRecord.set('username', username)
    localRecord.set('name', payload.name)
    localRecord.set('parent_username', config.masterUser || 'Conta Principal')
    localRecord.set('role', payload.role)
    localRecord.set('status', 'ACTIVE')
    localRecord.set('credits', payload.credits)
    localRecord.set('is_direct', true)
    localRecord.set('contact_email', payload.email)
    localRecord.set('contact_whatsapp', payload.whatsapp)
    localRecord.set('notes', payload.notes)
    $app.save(localRecord)
  } catch (_) {}

  sigmaAuditFn(
    authorName,
    'SIGMA_RESELLER_CREATE',
    username,
    `Revendedor criado com sucesso na API Sigma (${endpoint})`,
    true,
  )

  return c.json(200, {
    success: true,
    message: `Revendedor ${username} criado com sucesso no Sigma!`,
    reseller: localRecord,
    sigma_response: resData,
  })
})

// 5.5 Editar Revendedor na API Sigma + sincronizar local
routerAdd('POST', '/backend/v1/sigma/resellers/update', (c) => {
  function sigmaCfgFn() {
    let settings = null
    try {
      settings = $app.findFirstRecordByFilter('settings', "id != ''")
    } catch (_) {}

    if (!settings) {
      throw new Error('Configurações não encontradas no sistema.')
    }

    const apiKey = settings.getString('sigma_api_key')
    if (!apiKey) {
      throw new Error('API Key do Sigma não configurada em Configurações.')
    }

    let apiUrl = settings.getString('sigma_api_url') || 'https://apiiptv.quickgestor.com/api'
    apiUrl = apiUrl.replace(/\/+$/, '')

    const isSigmabBase = /sigmab\.pro/.test(apiUrl)
    let bearerToken = settings.getString('sigma_panel_token')
    if (!bearerToken && !/^pnl_/.test(apiKey)) {
      bearerToken = apiKey
    }

    const headers = { 'Content-Type': 'application/json' }
    if (isSigmabBase) {
      if (!bearerToken) {
        throw new Error('Token Bearer do painel Sigma obrigatório para sigmab.pro.')
      }
      headers.Authorization = 'Bearer ' + bearerToken
    } else {
      headers['x-api-key'] = apiKey
      const mode = settings.getString('sigma_auth_mode') || 'token'
      if (mode === 'credentials') {
        const dom = settings.getString('sigma_domain')
        const usr = settings.getString('sigma_master_user')
        const pwd = settings.getString('sigma_password')
        if (dom) headers['x-painel-dominio'] = dom
        if (usr) headers['x-painel-login'] = usr
        if (pwd) headers['x-painel-senha'] = pwd
      } else if (bearerToken) {
        headers['x-painel-token'] = bearerToken
      }
    }

    const masterUser = (settings.getString('sigma_master_user') || '').trim()

    return {
      settings: settings,
      apiUrl: apiUrl,
      headers: headers,
      isSigmabBase: isSigmabBase,
      masterUser: masterUser,
    }
  }

  function sigmaErrFn(res, fallbackMessage) {
    let errData = {}
    let apiMsg = ''
    try {
      errData = JSON.parse(res.raw) || {}
      apiMsg = errData.message || errData.error || errData.msg || ''
      if (!apiMsg && errData.errors) {
        if (typeof errData.errors === 'object') {
          const parts = []
          for (const k in errData.errors) {
            const v = errData.errors[k]
            parts.push(Array.isArray(v) ? v.join(', ') : String(v))
          }
          apiMsg = parts.join(' | ')
        } else {
          apiMsg = String(errData.errors)
        }
      }
    } catch (_) {}

    const fullMsg = apiMsg
      ? `HTTP ${res.statusCode} - ${apiMsg}`
      : `HTTP ${res.statusCode} - ${fallbackMessage || res.raw || 'Erro desconhecido'}`
    return { fullMsg: fullMsg, data: errData }
  }

  function sigmaAuditFn(author, action, target, details, result) {
    try {
      const auditCol = $app.findCollectionByNameOrId('audit_logs')
      const audit = new Record(auditCol)
      audit.set('author', author || 'Admin')
      audit.set('action', action)
      audit.set('target', target)
      audit.set('details', details)
      audit.set('result', result ? 'SUCCESS' : 'FAILED')
      $app.save(audit)
    } catch (_) {}
  }

  const authRecord = c.auth
  if (!authRecord) {
    return c.json(401, { success: false, message: 'Não autorizado' })
  }
  const authorName = authRecord.getString('name') || authRecord.getString('email') || 'Admin'

  let body = {}
  try {
    body = c.requestInfo().body || {}
  } catch (_) {}

  const username = String(body.username || '').trim()
  const sigmaId = String(body.sigma_id || '').trim()
  const idOrUsername = sigmaId || username
  if (!idOrUsername) {
    return c.json(400, {
      success: false,
      message: 'Identificador (sigma_id ou username) do revendedor é obrigatório.',
    })
  }

  let config
  try {
    config = sigmaCfgFn()
  } catch (err) {
    return c.json(400, { success: false, message: err.message })
  }

  const endpoint = `/resellers/${encodeURIComponent(idOrUsername)}`
  const payload = {}
  if (body.name !== undefined) payload.name = body.name
  if (body.password) payload.password = body.password
  if (body.email !== undefined || body.contact_email !== undefined) {
    payload.email = body.email !== undefined ? body.email : body.contact_email
  }
  if (body.whatsapp !== undefined || body.contact_whatsapp !== undefined) {
    payload.whatsapp = body.whatsapp !== undefined ? body.whatsapp : body.contact_whatsapp
  }
  if (body.credits !== undefined) payload.credits = parseInt(body.credits, 10) || 0
  if (body.notes !== undefined) payload.notes = body.notes
  if (body.status !== undefined) payload.status = body.status

  let res
  try {
    res = $http.send({
      url: config.apiUrl + endpoint,
      method: 'PUT',
      headers: config.headers,
      data: JSON.stringify(payload),
      timeout: 30,
    })
    if (res.statusCode === 405) {
      res = $http.send({
        url: config.apiUrl + endpoint,
        method: 'POST',
        headers: config.headers,
        data: JSON.stringify(payload),
        timeout: 30,
      })
    }
  } catch (err) {
    const msg = 'Erro de rede ao editar revendedor no Sigma: ' + (err.message || String(err))
    sigmaAuditFn(authorName, 'SIGMA_RESELLER_UPDATE', idOrUsername, msg, false)
    return c.json(500, { success: false, message: msg })
  }

  if (res.statusCode < 200 || res.statusCode >= 300) {
    const errInfo = sigmaErrFn(res, 'A API Sigma recusou a atualização do revendedor.')
    sigmaAuditFn(authorName, 'SIGMA_RESELLER_UPDATE', idOrUsername, errInfo.fullMsg, false)
    return c.json(res.statusCode, {
      success: false,
      statusCode: res.statusCode,
      message: errInfo.fullMsg,
      data: errInfo.data,
    })
  }

  // Atualizar registro local
  let updatedLocal = null
  try {
    if (body.id) {
      updatedLocal = $app.findRecordById('resellers', body.id)
    } else if (username) {
      updatedLocal = $app.findFirstRecordByFilter(
        'resellers',
        `username = '${username.replace(/'/g, "''")}'`,
      )
    }
    if (updatedLocal) {
      if (body.name !== undefined) updatedLocal.set('name', body.name)
      if (payload.email !== undefined) updatedLocal.set('contact_email', payload.email)
      if (payload.whatsapp !== undefined) updatedLocal.set('contact_whatsapp', payload.whatsapp)
      if (body.notes !== undefined) updatedLocal.set('notes', body.notes)
      if (body.credits !== undefined) updatedLocal.set('credits', parseInt(body.credits, 10) || 0)
      if (body.status !== undefined) updatedLocal.set('status', body.status)
      $app.save(updatedLocal)
    }
  } catch (_) {}

  sigmaAuditFn(
    authorName,
    'SIGMA_RESELLER_UPDATE',
    idOrUsername,
    `Revendedor atualizado com sucesso no Sigma (${endpoint})`,
    true,
  )

  return c.json(200, {
    success: true,
    message: `Revendedor ${username || idOrUsername} atualizado com sucesso no Sigma!`,
    reseller: updatedLocal,
  })
})

// 5.6 Excluir Revendedor na API Sigma + remover local
routerAdd('POST', '/backend/v1/sigma/resellers/delete', (c) => {
  function sigmaCfgFn() {
    let settings = null
    try {
      settings = $app.findFirstRecordByFilter('settings', "id != ''")
    } catch (_) {}

    if (!settings) {
      throw new Error('Configurações não encontradas no sistema.')
    }

    const apiKey = settings.getString('sigma_api_key')
    if (!apiKey) {
      throw new Error('API Key do Sigma não configurada em Configurações.')
    }

    let apiUrl = settings.getString('sigma_api_url') || 'https://apiiptv.quickgestor.com/api'
    apiUrl = apiUrl.replace(/\/+$/, '')

    const isSigmabBase = /sigmab\.pro/.test(apiUrl)
    let bearerToken = settings.getString('sigma_panel_token')
    if (!bearerToken && !/^pnl_/.test(apiKey)) {
      bearerToken = apiKey
    }

    const headers = { 'Content-Type': 'application/json' }
    if (isSigmabBase) {
      if (!bearerToken) {
        throw new Error('Token Bearer do painel Sigma obrigatório para sigmab.pro.')
      }
      headers.Authorization = 'Bearer ' + bearerToken
    } else {
      headers['x-api-key'] = apiKey
      const mode = settings.getString('sigma_auth_mode') || 'token'
      if (mode === 'credentials') {
        const dom = settings.getString('sigma_domain')
        const usr = settings.getString('sigma_master_user')
        const pwd = settings.getString('sigma_password')
        if (dom) headers['x-painel-dominio'] = dom
        if (usr) headers['x-painel-login'] = usr
        if (pwd) headers['x-painel-senha'] = pwd
      } else if (bearerToken) {
        headers['x-painel-token'] = bearerToken
      }
    }

    const masterUser = (settings.getString('sigma_master_user') || '').trim()

    return {
      settings: settings,
      apiUrl: apiUrl,
      headers: headers,
      isSigmabBase: isSigmabBase,
      masterUser: masterUser,
    }
  }

  function sigmaErrFn(res, fallbackMessage) {
    let errData = {}
    let apiMsg = ''
    try {
      errData = JSON.parse(res.raw) || {}
      apiMsg = errData.message || errData.error || errData.msg || ''
      if (!apiMsg && errData.errors) {
        if (typeof errData.errors === 'object') {
          const parts = []
          for (const k in errData.errors) {
            const v = errData.errors[k]
            parts.push(Array.isArray(v) ? v.join(', ') : String(v))
          }
          apiMsg = parts.join(' | ')
        } else {
          apiMsg = String(errData.errors)
        }
      }
    } catch (_) {}

    const fullMsg = apiMsg
      ? `HTTP ${res.statusCode} - ${apiMsg}`
      : `HTTP ${res.statusCode} - ${fallbackMessage || res.raw || 'Erro desconhecido'}`
    return { fullMsg: fullMsg, data: errData }
  }

  function sigmaAuditFn(author, action, target, details, result) {
    try {
      const auditCol = $app.findCollectionByNameOrId('audit_logs')
      const audit = new Record(auditCol)
      audit.set('author', author || 'Admin')
      audit.set('action', action)
      audit.set('target', target)
      audit.set('details', details)
      audit.set('result', result ? 'SUCCESS' : 'FAILED')
      $app.save(audit)
    } catch (_) {}
  }

  const authRecord = c.auth
  if (!authRecord) {
    return c.json(401, { success: false, message: 'Não autorizado' })
  }
  const authorName = authRecord.getString('name') || authRecord.getString('email') || 'Admin'

  let body = {}
  try {
    body = c.requestInfo().body || {}
  } catch (_) {}

  const username = String(body.username || '').trim()
  const sigmaId = String(body.sigma_id || '').trim()
  const localId = String(body.id || '').trim()
  const idOrUsername = sigmaId || username
  if (!idOrUsername) {
    return c.json(400, {
      success: false,
      message: 'Identificador do revendedor é obrigatório para exclusão.',
    })
  }

  let config
  try {
    config = sigmaCfgFn()
  } catch (err) {
    return c.json(400, { success: false, message: err.message })
  }

  const endpoint = `/resellers/${encodeURIComponent(idOrUsername)}`

  let res
  try {
    res = $http.send({
      url: config.apiUrl + endpoint,
      method: 'DELETE',
      headers: config.headers,
      timeout: 30,
    })
  } catch (err) {
    const msg = 'Erro de rede ao excluir revendedor no Sigma: ' + (err.message || String(err))
    sigmaAuditFn(authorName, 'SIGMA_RESELLER_DELETE', idOrUsername, msg, false)
    return c.json(500, { success: false, message: msg })
  }

  if (res.statusCode < 200 || res.statusCode >= 300) {
    const errInfo = sigmaErrFn(res, 'A API Sigma recusou a exclusão do revendedor.')
    sigmaAuditFn(authorName, 'SIGMA_RESELLER_DELETE', idOrUsername, errInfo.fullMsg, false)
    return c.json(res.statusCode, {
      success: false,
      statusCode: res.statusCode,
      message: errInfo.fullMsg,
      data: errInfo.data,
    })
  }

  // Deletar do banco local se existir
  try {
    let rec = null
    if (localId) {
      rec = $app.findRecordById('resellers', localId)
    } else if (username) {
      rec = $app.findFirstRecordByFilter(
        'resellers',
        `username = '${username.replace(/'/g, "''")}'`,
      )
    }
    if (rec) {
      $app.delete(rec)
    }
  } catch (_) {}

  sigmaAuditFn(
    authorName,
    'SIGMA_RESELLER_DELETE',
    idOrUsername,
    `Revendedor excluído com sucesso no Sigma (${endpoint})`,
    true,
  )

  return c.json(200, {
    success: true,
    message: `Revendedor ${username || idOrUsername} excluído com sucesso do Sigma e da base local!`,
  })
})
