import { useState, useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { getClients, getResellers, getPlans } from '@/services/data'
import { getInvoices, getPayments, getExpenses } from '@/services/billing'
import { getSettings } from '@/services/sigma'
import type { Client, Reseller, Invoice, Payment, Expense, Settings } from '@/types/iptv'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  Users,
  AlertTriangle,
  Clock,
  Network,
  Receipt,
  DollarSign,
  TrendingUp,
  RefreshCw,
  ArrowRight,
  Server,
  ShieldCheck,
  CheckCircle2,
  Tv,
} from 'lucide-react'
import { toast } from 'sonner'

export default function Dashboard() {
  const [clients, setClients] = useState<Client[]>([])
  const [resellers, setResellers] = useState<Reseller[]>([])
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [payments, setPayments] = useState<Payment[]>([])
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [settings, setSettings] = useState<Settings | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    document.title = 'Dashboard Operacional | Gestor SaaS IPTV'
    loadDashboardData()

    const onSync = () => loadDashboardData()
    window.addEventListener('iptv:sync_completed', onSync)
    return () => window.removeEventListener('iptv:sync_completed', onSync)
  }, [])

  async function loadDashboardData() {
    setLoading(true)
    try {
      const [c, r, inv, pay, exp, setts] = await Promise.all([
        getClients(),
        getResellers(),
        getInvoices(),
        getPayments(),
        getExpenses(),
        getSettings(),
      ])
      setClients(c)
      setResellers(r)
      setInvoices(inv)
      setPayments(pay)
      setExpenses(exp)
      setSettings(setts)
    } catch (err: any) {
      toast.error('Erro ao atualizar dashboard: ' + (err?.message || 'Falha'))
    } finally {
      setLoading(false)
    }
  }

  // Cálculos do Dashboard
  const activeClients = useMemo(() => {
    return clients.filter((c) => c.status === 'ACTIVE').length
  }, [clients])

  const expiredClients = useMemo(() => {
    return clients.filter((c) => c.status === 'EXPIRED').length
  }, [clients])

  const trialClients = useMemo(() => {
    return clients.filter((c) => c.is_trial || c.status === 'TRIAL').length
  }, [clients])

  const totalResellers = resellers.length

  // Cobranças do Dia (vencendo hoje ou criadas hoje)
  const todayIso = new Date().toISOString().split('T')[0]
  const todayInvoices = useMemo(() => {
    return invoices.filter((i) => i.due_date === todayIso || i.created.startsWith(todayIso))
  }, [invoices, todayIso])

  const todayInvoicesAmount = useMemo(() => {
    return todayInvoices.reduce((acc, i) => acc + i.amount, 0)
  }, [todayInvoices])

  // Resultado Financeiro Líquido
  const totalReceived = useMemo(() => payments.reduce((acc, p) => acc + p.amount, 0), [payments])
  const totalFees = useMemo(() => payments.reduce((acc, p) => acc + p.fee, 0), [payments])
  const totalExpenses = useMemo(() => expenses.reduce((acc, e) => acc + e.amount, 0), [expenses])
  const netResult = useMemo(
    () => totalReceived - totalFees - totalExpenses,
    [totalReceived, totalFees, totalExpenses],
  )

  return (
    <div className="space-y-6">
      {/* Banner de Boas-vindas e Status */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 p-5 bg-card border rounded-xl shadow-sm">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-foreground">
              Visão Geral da Operação IPTV
            </h1>
            <Badge
              variant="outline"
              className="text-xs bg-primary/5 text-primary border-primary/20"
            >
              v1.0 Produção
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            {settings?.sigma_api_key
              ? `Conectado ao Sigma • Última sincronização: ${settings.last_sync_at ? new Date(settings.last_sync_at).toLocaleString('pt-BR') : 'Pendente'}`
              : 'Sigma não configurado. Adicione sua chave de acesso em Configurações para importar dados.'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={loadDashboardData} className="gap-2">
            <RefreshCw className={`size-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Atualizar
          </Button>
          <Button size="sm" asChild>
            <Link to="/cobrancas" className="gap-1.5">
              <Receipt className="size-4" aria-hidden="true" />
              Emitir Cobrança
            </Link>
          </Button>
        </div>
      </div>

      {/* Grid de Cards Principais do Dashboard */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        {/* Card 1: Clientes Ativos */}
        <Card className="border-border">
          <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Clientes Ativos
            </CardTitle>
            <div className="flex size-8 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600">
              <Users className="size-4" aria-hidden="true" />
            </div>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <div className="text-2xl font-bold text-foreground">{activeClients}</div>
            <Link
              to="/clientes"
              className="text-[11px] text-primary hover:underline flex items-center gap-1 mt-1"
            >
              Ver lista ativa <ArrowRight className="size-3" aria-hidden="true" />
            </Link>
          </CardContent>
        </Card>

        {/* Card 2: Clientes Vencidos */}
        <Card className="border-border">
          <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-xs font-medium text-muted-foreground">Vencidos</CardTitle>
            <div className="flex size-8 items-center justify-center rounded-lg bg-destructive/10 text-destructive">
              <AlertTriangle className="size-4" aria-hidden="true" />
            </div>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <div className="text-2xl font-bold text-destructive">{expiredClients}</div>
            <Link
              to="/clientes"
              className="text-[11px] text-destructive hover:underline flex items-center gap-1 mt-1"
            >
              Cobrar vencidos <ArrowRight className="size-3" aria-hidden="true" />
            </Link>
          </CardContent>
        </Card>

        {/* Card 3: Testes Ativos */}
        <Card className="border-border">
          <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Testes Rápidos
            </CardTitle>
            <div className="flex size-8 items-center justify-center rounded-lg bg-purple-500/10 text-purple-600">
              <Clock className="size-4" aria-hidden="true" />
            </div>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <div className="text-2xl font-bold text-foreground">{trialClients}</div>
            <p className="text-[11px] text-muted-foreground mt-1">Potenciais conversões</p>
          </CardContent>
        </Card>

        {/* Card 4: Revendedores */}
        <Card className="border-border">
          <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Revendedores
            </CardTitle>
            <div className="flex size-8 items-center justify-center rounded-lg bg-blue-500/10 text-blue-600">
              <Network className="size-4" aria-hidden="true" />
            </div>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <div className="text-2xl font-bold text-foreground">{totalResellers}</div>
            <Link
              to="/revendedores"
              className="text-[11px] text-primary hover:underline flex items-center gap-1 mt-1"
            >
              Sub-revendas diretas <ArrowRight className="size-3" aria-hidden="true" />
            </Link>
          </CardContent>
        </Card>

        {/* Card 5: Cobranças do Dia */}
        <Card className="border-border">
          <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Cobranças do Dia
            </CardTitle>
            <div className="flex size-8 items-center justify-center rounded-lg bg-amber-500/10 text-amber-600">
              <Receipt className="size-4" aria-hidden="true" />
            </div>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <div className="text-2xl font-bold text-foreground">{todayInvoices.length}</div>
            <p className="text-[11px] text-muted-foreground mt-1">
              Total R$ {todayInvoicesAmount.toFixed(2)}
            </p>
          </CardContent>
        </Card>

        {/* Card 6: Resultado Líquido */}
        <Card className="border-border">
          <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Resultado Líquido
            </CardTitle>
            <div
              className={`flex size-8 items-center justify-center rounded-lg ${netResult >= 0 ? 'bg-primary/10 text-primary' : 'bg-destructive/10 text-destructive'}`}
            >
              <DollarSign className="size-4" aria-hidden="true" />
            </div>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <div
              className={`text-xl font-bold ${netResult >= 0 ? 'text-primary' : 'text-destructive'}`}
            >
              R$ {netResult.toFixed(2)}
            </div>
            <Link
              to="/financeiro"
              className="text-[11px] text-primary hover:underline flex items-center gap-1 mt-1"
            >
              Ver DRE <ArrowRight className="size-3" aria-hidden="true" />
            </Link>
          </CardContent>
        </Card>
      </div>

      {/* Seções Inferiores: Faturas Pendentes e Atalhos */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-4">
          <Card>
            <CardHeader className="px-6 py-4 border-b flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-base font-semibold">
                  Faturas Pendentes de Renovação
                </CardTitle>
                <CardDescription className="text-xs">
                  Cobranças emitidas aguardando pagamento ou confirmação.
                </CardDescription>
              </div>
              <Button variant="ghost" size="sm" asChild className="text-xs gap-1">
                <Link to="/cobrancas">
                  Ver Todas <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
              </Button>
            </CardHeader>
            <CardContent className="p-4 space-y-3">
              {invoices.filter((i) => i.status === 'PENDING').slice(0, 5).length === 0 ? (
                <div className="text-center py-6 text-xs text-muted-foreground">
                  Nenhuma fatura pendente no momento. Todas as contas estão em dia!
                </div>
              ) : (
                invoices
                  .filter((i) => i.status === 'PENDING')
                  .slice(0, 5)
                  .map((inv) => (
                    <div
                      key={inv.id}
                      className="flex items-center justify-between p-3 rounded-lg border bg-muted/30"
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-semibold">
                            {inv.invoice_number}
                          </span>
                          <Badge variant="outline" className="text-[10px]">
                            {inv.target_type === 'client'
                              ? inv.client_username
                              : inv.reseller_username}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground">Vence em: {inv.due_date}</p>
                      </div>
                      <div className="text-right">
                        <span className="font-bold text-sm block">R$ {inv.amount.toFixed(2)}</span>
                        <Link to="/cobrancas" className="text-[11px] text-primary hover:underline">
                          Cobrar Pix
                        </Link>
                      </div>
                    </div>
                  ))
              )}
            </CardContent>
          </Card>
        </div>

        {/* Painel lateral: Integração e Ações Rápidas */}
        <div className="space-y-4">
          <Card>
            <CardHeader className="px-6 py-4 border-b">
              <CardTitle className="text-base font-semibold">Status das Conexões</CardTitle>
            </CardHeader>
            <CardContent className="p-4 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <Tv className="size-4 text-primary" aria-hidden="true" />
                  <span>API Sigma IPTV</span>
                </div>
                <Badge variant={settings?.sigma_api_key ? 'default' : 'secondary'}>
                  {settings?.sigma_api_key ? 'Conectado' : 'Desconectado'}
                </Badge>
              </div>

              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <DollarSign className="size-4 text-emerald-600" aria-hidden="true" />
                  <span>Mercado Pago Pix</span>
                </div>
                <Badge variant={settings?.mp_access_token ? 'default' : 'secondary'}>
                  {settings?.mp_access_token ? 'Pix Ativo' : 'Não configurado'}
                </Badge>
              </div>

              <div className="border-t pt-3 mt-3 space-y-2">
                <p className="text-xs font-semibold text-muted-foreground">Ações Recomendadas:</p>
                <div className="flex flex-col gap-2">
                  <Button variant="outline" size="sm" asChild className="justify-start text-xs">
                    <Link to="/configuracoes">Configurar Chaves & Conexão</Link>
                  </Button>
                  <Button variant="outline" size="sm" asChild className="justify-start text-xs">
                    <Link to="/clientes">Buscar e Filtrar Clientes</Link>
                  </Button>
                  <Button variant="outline" size="sm" asChild className="justify-start text-xs">
                    <Link to="/planos-servidores">Conferir Servidores Online</Link>
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
