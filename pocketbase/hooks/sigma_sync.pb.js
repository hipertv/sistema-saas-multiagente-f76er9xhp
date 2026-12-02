/// <reference path="../pb_data/types.d.ts" />
// Sincronização AUTOMÁTICA com a Sigma API (atualiza.sigmab.pro/api/integration/v1).
//
// IMPORTANTE (JSVM do PocketBase): callbacks executam em outro pool de VM —
// funções/const do topo do arquivo NÃO são visíveis dentro do callback do cron.
// Por isso TODA a lógica vive inline no callback do cronAdd abaixo.
//
// Revendedores vêm de GET /users (a API não possui /resellers). Clientes de
// GET /customers paginado. Clientes, revendedores, SERVIDORES e PLANOS ausentes
// no Sigma recebem sigma_removed/is_active=false e status INACTIVE — o
// histórico é preservado.
//
// Rate limit: 600 req/min (429 traz Retry-After). Sem sleep no JSVM: ao receber
// 429 o ciclo encerra a seção e registra o erro; o próximo ciclo (5 min) retoma.

cronAdd('sigmaAutoSync', '*/5 * * * *', function () {
  // ---- leitura das settings (a cada ciclo, para pegar mudanças sem reinício) ----
  let settings
  try {
    settings = $app.findFirstRecordByFilter('settings', "id != ''")
  } catch (e) {
    console.warn('[sigma-auto] sem registro de settings: ' + e)
    return
  }

  if (!settings.getBool('auto_sync_enabled')) {
    return
  }

  const intervalMin = settings.getInt('auto_sync_interval_minutes') || 15
  const lastSync = settings.getString('last_sync_at')
  if (lastSync) {
    const lastMs = Date.parse(lastSync)
    if (!isNaN(lastMs) && (Date.now() - lastMs) / 60000 < intervalMin) {
      return // ainda dentro do intervalo escolhido
    }
  }

  // ---- trava: não executa duas syncs ao mesmo tempo ----
  if (settings.getString('sync_status') === 'running') {
    console.warn('[sigma-auto] sync já em andamento; ciclo pulado')
    return
  }

  const apiUrl = (settings.getString('sigma_api_url') || '').replace(/\/+$/, '')
  const apiKey = settings.getString('sigma_api_key') || ''
  if (!apiUrl || !apiKey) {
    console.warn('[sigma-auto] Sigma não configurada; ciclo pulado')
    return
  }
  // Bases sigmab.pro usam Bearer (token global do painel); token pode vir na
  // própria chave de acesso sem prefixo pnl_ (caso real deste painel).
  let bearer = settings.getString('sigma_panel_token') || ''
  if (!bearer && !/^pnl_/.test(apiKey)) bearer = apiKey

  try {
    settings.set('sync_status', 'running')
    $app.save(settings)
  } catch (e) {}

  const stats = {
    clientsImported: 0,
    clientsUpdated: 0,
    resellersImported: 0,
    resellersUpdated: 0,
    plansImported: 0,
    plansUpdated: 0,
    serversImported: 0,
    serversUpdated: 0,
    creditTxImported: 0,
    creditTxUpdated: 0,
    clientsRemoved: 0,
    resellersRemoved: 0,
    serversRemoved: 0,
    plansRemoved: 0,
    failed: 0,
    errors: [],
  }

  // ---- GET com Bearer; retorna {status, data, error} ----
  function sigmaGet(path, params) {
    let qs = ''
    if (params) {
      const parts = []
      for (const k in params) {
        const v = params[k]
        if (v === undefined || v === null || v === '') continue
        parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(v))
      }
      if (parts.length) qs = '?' + parts.join('&')
    }
    try {
      const res = $http.send({
        url: apiUrl + path + qs,
        method: 'GET',
        headers: { Authorization: 'Bearer ' + bearer, Accept: 'application/json' },
        timeout: 45,
      })
      if (res.statusCode === 429) {
        let retry = '10'
        try {
          retry = res.headers.get('Retry-After') || '10'
        } catch (e) {}
        return {
          status: 429,
          data: null,
          error: 'HTTP 429 rate-limited (Retry-After=' + retry + 's)',
        }
      }
      if (res.statusCode >= 400) {
        let msg = 'HTTP ' + res.statusCode
        try {
          const body = JSON.parse(res.raw) || {}
          if (body.message) msg = 'HTTP ' + res.statusCode + ' — ' + body.message
        } catch (e) {}
        return { status: res.statusCode, data: null, error: msg }
      }
      let json = {}
      try {
        json = JSON.parse(res.raw)
      } catch (e) {}
      return { status: res.statusCode, data: json, error: null }
    } catch (e) {
      return { status: 0, data: null, error: 'Falha de rede: ' + e }
    }
  }

  // ---- iterar páginas do envelope Laravel {data:[], pagination:{last_page}} ----
  function fetchPages(path, extraParams, applyFn) {
    let page = 1
    for (let i = 0; i < 100; i++) {
      const params = { page: page, per_page: 100 }
      if (extraParams) {
        for (const k in extraParams) params[k] = extraParams[k]
      }
      const res = sigmaGet(path, params)
      if (res.error) {
        stats.errors.push(path + ': ' + res.error)
        return
      }
      const items = (res.data && res.data.data) || []
      for (let j = 0; j < items.length; j++) {
        try {
          applyFn(items[j])
        } catch (e) {
          stats.failed++
          stats.errors.push(path + ': falha ao gravar registro: ' + e)
        }
      }
      const pagination = (res.data && res.data.pagination) || res.data || {}
      const lastPage = parseInt(pagination.last_page || '1', 10) || 1
      if (!items.length || page >= lastPage) return
      page++
    }
  }

  // ---- upserts ----
  function upsertClient(item) {
    const sigmaId = String(item.id || '')
    const username = String(item.username || '')
    if (!sigmaId || !username) return
    let rec = null
    try {
      rec = $app.findFirstRecordByFilter('clients', 'sigma_id = {:sid}', { sid: sigmaId })
    } catch (e) {}
    const statusMap = { ACTIVE: 'ACTIVE', INACTIVE: 'BLOCKED', EXPIRED: 'EXPIRED' }
    const isTrial = item.is_trial === 'YES'
    let statusVal = statusMap[item.status] || 'INACTIVE'
    if (isTrial && statusVal === 'ACTIVE') statusVal = 'TRIAL'
    else if (statusVal === 'ACTIVE' && item.expires_at) {
      const exp = Date.parse(String(item.expires_at).replace(' ', 'T'))
      if (!isNaN(exp) && exp < Date.now()) statusVal = 'EXPIRED'
    }
    const data = {
      sigma_id: sigmaId,
      username: username,
      password: item.password ? String(item.password) : '',
      name: item.name || username,
      email: item.email || '',
      whatsapp: item.whatsapp || '',
      telegram: item.telegram || '',
      notes: item.note || '',
      plan_id: item.package_id || '',
      plan_name: item.package || '',
      server_id: item.server_id || '',
      server_name: item.server || '',
      reseller_username: String(item.reseller || '').toLowerCase(),
      is_direct: !item.reseller,
      status: statusVal,
      expires_at: item.expires_at ? String(item.expires_at) : '',
      connections: item.connections || 1,
      is_trial: isTrial,
      plan_price: Number(item.plan_price || 0),
      last_sync_at: new Date().toISOString(),
      sigma_removed: false,
    }
    if (rec) {
      rec.set(data)
      $app.save(rec)
      stats.clientsUpdated++
    } else {
      const novo = new Record($app.findCollectionByNameOrId('clients'))
      novo.set(data)
      $app.save(novo)
      stats.clientsImported++
    }
  }

  function upsertReseller(item) {
    const sigmaId = String(item.id || '')
    const username = String(item.username || '')
    if (!sigmaId || !username) return
    let rec = null
    try {
      rec = $app.findFirstRecordByFilter('resellers', 'sigma_id = {:sid}', { sid: sigmaId })
    } catch (e) {}
    const isMem = item.membership_active === 'YES'
    const data = {
      sigma_id: sigmaId,
      username: username,
      name: item.name || username,
      parent_username: String(item.parent || '').toLowerCase(),
      role: item.role || 'reseller',
      status: item.status === 'ACTIVE' ? 'ACTIVE' : 'INACTIVE',
      credits: Number(item.credits || 0),
      is_direct: !item.parent,
      is_membership: isMem,
      membership_type: isMem
        ? item.membership_type === 'PER_ACTIVE_CUSTOMER'
          ? 'PER_ACTIVE_CUSTOMER'
          : 'FIXED'
        : 'NONE',
      membership_cost: Number(item.membership_cost || 0),
      membership_recurrence: isMem ? String(item.membership_days_recurrency || '30') : '',
      membership_due_day: 0,
      contact_email: item.email || '',
      contact_whatsapp: item.whatsapp || '',
      notes: item.note || '',
      sigma_removed: false,
    }
    if (rec) {
      rec.set(data)
      $app.save(rec)
      stats.resellersUpdated++
    } else {
      const novo = new Record($app.findCollectionByNameOrId('resellers'))
      novo.set(data)
      $app.save(novo)
      stats.resellersImported++
    }
  }

  function upsertPlan(item) {
    const sigmaId = String(item.id || '')
    if (!sigmaId) return
    let rec = null
    try {
      rec = $app.findFirstRecordByFilter('plans', 'sigma_id = {:sid}', { sid: sigmaId })
    } catch (e) {}
    const data = {
      sigma_id: sigmaId,
      name: item.name || 'Plano',
      server_id: item.server_id || '',
      server_name: item.server || '',
      duration_days:
        item.duration_in === 'MONTHS'
          ? (item.duration || 0) * 30
          : item.duration_in === 'YEARS'
            ? (item.duration || 0) * 365
            : item.duration_in === 'HOURS'
              ? Math.max(1, Math.round((item.duration || 0) / 24))
              : item.duration || 0,
      connections: item.connections || 1,
      price: Number(item.plan_price || 0),
      plan_price_raw: String(item.plan_price || ''),
      credits: Number(item.credits || 0),
      is_active: item.status === 'ACTIVE',
    }
    if (rec) {
      rec.set(data)
      $app.save(rec)
      stats.plansUpdated++
    } else {
      const novo = new Record($app.findCollectionByNameOrId('plans'))
      novo.set(data)
      $app.save(novo)
      stats.plansImported++
    }
  }

  function upsertServer(item) {
    const name = String(item.name || '')
    if (!name) return
    let rec = null
    try {
      rec = $app.findFirstRecordByFilter('servers', 'name = {:n}', { n: name })
    } catch (e) {}
    const data = {
      name: name,
      type: item.connection_type || 'IPTV',
      is_online: !!item.is_online,
    }
    if (rec) {
      rec.set(data)
      $app.save(rec)
      stats.serversUpdated++
    } else {
      const novo = new Record($app.findCollectionByNameOrId('servers'))
      novo.set(data)
      $app.save(novo)
      stats.serversImported++
    }
  }

  function upsertCreditTx(item) {
    const key = [
      item.source_user || '',
      item.destination_user || item.customer || '',
      item.credits || 0,
      item.created_at || '',
      item.action || '',
    ].join('|')
    let rec = null
    try {
      rec = $app.findFirstRecordByFilter('credit_transactions', 'dedupe_key = {:k}', { k: key })
    } catch (e) {}
    const data = {
      dedupe_key: key,
      source_user: item.source_user || '',
      source_credits_before: Number(item.source_user_credits_before || 0),
      source_credits_after: Number(item.source_user_credits_after || 0),
      destination_user: item.destination_user || '',
      destination_credits_before: Number(item.destination_user_credits_before || 0),
      destination_credits_after: Number(item.destination_user_credits_after || 0),
      customer: item.customer || '',
      customer_username: item.customer || '',
      credits: Number(item.credits || 0),
      action: item.action || '',
      type: item.type || item.simplified || '',
      note: item.note || '',
      reference: item.reference || '',
      private_note: item.private_note || '',
      sigma_created_at: item.created_at || '',
      transaction_at: item.created_at || '',
      sigma_removed: false,
    }
    if (rec) {
      rec.set(data)
      $app.save(rec)
      stats.creditTxUpdated++
    } else {
      const novo = new Record($app.findCollectionByNameOrId('credit_transactions'))
      novo.set(data)
      $app.save(novo)
      stats.creditTxImported++
    }
  }

  // ---- marca ausentes como removidos (preserva histórico) ----
  function markRemoved(collection, sigmaField, seenMap) {
    let removed = 0
    try {
      const all = $app.findRecordsByFilter(
        collection,
        sigmaField + ' != "" && sigma_removed = false',
        '-id',
        10000,
        0,
      )
      for (let i = 0; i < all.length; i++) {
        const sid = all[i].getString(sigmaField)
        if (!seenMap[sid]) {
          all[i].set('sigma_removed', true)
          if (collection !== 'credit_transactions') {
            all[i].set('status', 'INACTIVE')
          }
          $app.save(all[i])
          removed++
        }
      }
    } catch (e) {
      console.warn('[sigma-auto] markRemoved(' + collection + '): ' + e)
    }
    return removed
  }

  // ---- execução ----
  const seenClients = {}
  const seenResellers = {}
  const seenServers = {}
  const seenPlans = {}

  try {
    // 1. Clientes — GET /customers (per_page máx. 100)
    fetchPages('/customers', null, function (item) {
      seenClients[String(item.id || '')] = true
      upsertClient(item)
    })

    // 2. Revendedores — GET /users?countServer=true (NÃO existe /resellers)
    let userPage = 1
    for (let i = 0; i < 100; i++) {
      const res = sigmaGet('/users', { page: userPage, per_page: 100, countServer: 'true' })
      if (res.error) {
        stats.errors.push('/users: ' + res.error)
        break
      }
      const items = (res.data && res.data.data) || []
      for (let j = 0; j < items.length; j++) {
        try {
          seenResellers[String(items[j].id || '')] = true
          upsertReseller(items[j])
        } catch (e) {
          stats.failed++
        }
      }
      const lastPage = parseInt((res.data && res.data.last_page) || '1', 10) || 1
      if (!items.length || userPage >= lastPage) break
      userPage++
    }

    // 3. Planos — GET /packages
    fetchPages('/packages', null, function (item) {
      seenPlans[String(item.id || '')] = true
      upsertPlan(item)
    })

    // 4. Servidores — GET /servers
    fetchPages('/servers', null, function (item) {
      // A mesma API pode devolver servidores em /servers e pacotes em
      // item.packages; manter os dois vistos para a marcação de remoção.
      seenServers[String(item.name || '')] = true
      if (item.id) seenServers[String(item.id)] = true
      upsertServer(item)
      const packages = item.packages || item.server_packages || []
      for (let j = 0; j < packages.length; j++) {
        try {
          seenPlans[String(packages[j].id || '')] = true
          upsertPlan(packages[j])
        } catch (e) {
          stats.failed++
        }
      }
    })

    // 5. Transações de crédito — GET /credit-transactions
    fetchPages('/credit-transactions', null, upsertCreditTx)

    // 6. Removidos no Sigma → INACTIVE + sigma_removed (histórico preservado)
    stats.clientsRemoved = markRemoved('clients', 'sigma_id', seenClients)
    stats.resellersRemoved = markRemoved('resellers', 'sigma_id', seenResellers)
    // Servidores/planos: a ausência na API é a evidência de remoção — a
    // coleção inteira existe por causa da sync (não há criação manual de
    // servidor/plano no painel), então tudo que não veio nesta passada
    // fica inativo e some dos selects do painel em tempo real.
    stats.serversRemoved = markRemoved('servers', 'name', seenServers)
    stats.plansRemoved = markRemoved('plans', 'sigma_id', seenPlans)
  } catch (e) {
    stats.errors.push('Ciclo: ' + (e.message || String(e)))
  }

  // ---- finaliza settings ----
  // Helper inline (callbacks de cron não veem funções do topo do arquivo):
  // trunca qualquer texto antes de gravar em campo com limite (details/sync_last_error
  // são text com max 5000 no schema — estouro gravava "Must be no more than 5000
  // character(s)" e PERDIA o registro de auditoria do ciclo inteiro).
  function truncField(s, max) {
    s = String(s == null ? '' : s)
    return s.length > max ? s.slice(0, max - 1) + '…' : s
  }

  try {
    settings.set('last_sync_at', new Date().toISOString())
    settings.set('sync_status', stats.errors.length > 0 ? 'completed_with_warnings' : 'success')
    settings.set('sync_last_error', truncField(stats.errors.join(' | '), 4500))
    $app.save(settings)
  } catch (e) {
    console.warn('[sigma-auto] falha ao salvar status final: ' + e)
  }

  // ---- auditoria ----
  try {
    const audit = new Record($app.findCollectionByNameOrId('audit_logs'))
    audit.set('author', 'Sistema (Sync Automática)')
    audit.set('action', 'SYNC_SIGMA_AUTO')
    audit.set('target', 'Sigma API')
    audit.set(
      'details',
      'Clientes: +' +
        stats.clientsImported +
        ' ~' +
        stats.clientsUpdated +
        ' -' +
        stats.clientsRemoved +
        ' | Revendedores: +' +
        stats.resellersImported +
        ' ~' +
        stats.resellersUpdated +
        ' -' +
        stats.resellersRemoved +
        ' | Planos: ' +
        (stats.plansImported + stats.plansUpdated) +
        ' -' +
        (stats.plansRemoved || 0) +
        ' | Servidores: ' +
        (stats.serversImported + stats.serversUpdated) +
        ' -' +
        (stats.serversRemoved || 0) +
        ' | Transações de crédito: +' +
        stats.creditTxImported +
        ' ~' +
        stats.creditTxUpdated +
        (stats.errors.length > 0
          ? ' | Erros: ' +
            truncField(
              stats.errors.length > 20
                ? stats.errors.slice(0, 20).join(' ; ') +
                    ' … +' +
                    (stats.errors.length - 20) +
                    ' erro(s) omitido(s)'
                : stats.errors.join(' ; '),
              4500,
            )
          : ''),
    )
    audit.set('result', stats.errors.length > 0 ? 'WARNING' : 'SUCCESS')
    $app.save(audit)
  } catch (e) {
    console.warn('[sigma-auto] falha na auditoria: ' + e)
  }

  console.log(
    '[sigma-auto] ciclo concluído — clientes +' +
      stats.clientsImported +
      '/~' +
      stats.clientsUpdated +
      '/-' +
      stats.clientsRemoved +
      ', revendedores +' +
      stats.resellersImported +
      '/~' +
      stats.resellersUpdated +
      ', servidores -' +
      (stats.serversRemoved || 0) +
      ', planos -' +
      (stats.plansRemoved || 0) +
      ', erros=' +
      stats.errors.length,
  )
})
