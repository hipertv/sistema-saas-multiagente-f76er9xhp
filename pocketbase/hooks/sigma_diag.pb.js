/// <reference path="../pb_data/types.d.ts" />

// DIAGNÓSTICO TEMPORÁRIO — remove after investigation. No secrets returned.
// Dispara a sincronização real de Sigma uma vez (via rota interna /sigma/sync)
// e registra o resultado nos logs de hook para verificação sem chamada externa.
cronAdd('sigma_diag_sync_once', '7 2 * * *', () => {
  try {
    const syncRes = $http.send({
      url: 'http://127.0.0.1:8080/backend/v1/sigma/sync',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      timeout: 180,
    })
    console.log('sigma_diag_sync_once status=' + syncRes.statusCode, syncRes.raw.slice(0, 2000))
  } catch (err) {
    console.log('sigma_diag_sync_once erro: ' + (err.message || String(err)))
  }
})
