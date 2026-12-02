///
/// Migration 1754000000: remove definitivamente os registros de exemplo
/// marcados com o prefixo "[EXEMPLO]". Registros reais do Sigma não têm esse
/// prefixo e portanto são preservados. Idempotente: em banco vazio ou sem
/// exemplos é no-op.
///

migrate(
  (app) => {
    const marker = 'EXEMPLO'

    function findByMarker(collection, fields) {
      const clauses = fields.map((f) => f + " ~ '" + marker + "'").join(' || ')
      try {
        return app.findRecordsByFilter(collection, clauses, '', 0, 0)
      } catch (err) {
        return []
      }
    }

    // Faturas de exemplo primeiro, junto com os pagamentos ligados a elas.
    const invoices = findByMarker('invoices', [
      'client_name',
      'reseller_username',
      'invoice_number',
    ])
    for (const inv of invoices) {
      let payments = []
      try {
        payments = app.findRecordsByFilter('payments', "invoice_id = '" + inv.id + "'", '', 0, 0)
      } catch (err) {
        payments = []
      }
      for (const p of payments) {
        app.delete(p)
      }
      app.delete(inv)
    }

    for (const row of findByMarker('clients', ['name', 'username'])) {
      app.delete(row)
    }
    for (const row of findByMarker('resellers', ['name', 'username'])) {
      app.delete(row)
    }
    for (const row of findByMarker('plans', ['name'])) {
      app.delete(row)
    }
    for (const row of findByMarker('servers', ['name'])) {
      app.delete(row)
    }
    for (const row of findByMarker('expenses', ['supplier', 'notes'])) {
      app.delete(row)
    }
  },
  (app) => {
    // Os registros apagados não são restaurados (remoção definitiva pedida pelo usuário).
  },
)
