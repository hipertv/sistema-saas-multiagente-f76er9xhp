import { useState, useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { getClients, getResellers, getPlans } from '@/services/data'
import { getInvoices, getPayments, getExpenses } from '@/services/billing'
import { getSettings } from '@/services/sigma'
import type { Client, Reseller, Invoice, Payment, Expense, Settings } from '@/types/iptv'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { useAnimatedNumber } from '@/hooks/use-animated-number'
import { DashboardCharts } from '@/components/dashboard/DashboardCharts'
import {
  Users,
  AlertTriangle,
  Clock,
  Network,
  Receipt,
  DollarSign,
  RefreshCw,
  ArrowRight,
  Tv,
} from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'

const staggerClass = (index: number) => {
  const delays = [
    '',
    'motion-safe:delay-75',
    'motion-safe:delay-150',
    'motion-safe:delay-200',
    'motion-safe:delay-300',
    'motion-safe:delay-[350ms]',
  ]
  return delays[index] ?? delays[delays.length - 1]
}

function StatCard({
  index,
  title,
  value,
  icon,
  iconClass,
  valueClass,
  footer,
}: {
  index: number
  title: string
  value: number
  icon: React.ReactNode
  iconClass: string
  valueClass?: string
  footer: React.ReactNode
}) {
  const animated = useAnimatedNumber(value)
  return (
    <Card
      className={cn(
        'border-border motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-4 duration-500',
        staggerClass(index),
      )}
    >
      <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between space-y-0">
        <CardTitle className="text-xs font-medium text-muted-foreground">{title}</CardTitle>
        <div className={cn('flex size-8 items-center justify-center rounded-lg', iconClass)}>
          {icon}
        </div>
      </CardHeader>
      <CardContent className="p-4 pt-0">
        <div className={cn('text-2xl font-bold', valueClass)}>{Math.round(animated)}</div>
        {footer}
      </CardContent>
    </Card>
  )
}

function MoneyCard({
  index,
  title,
  value,
  iconClass,
  valueClass,
  footer,
}: {
  index: number
  title: string
  value: number
  iconClass: string
  valueClass?: string
  footer: React.ReactNode
}) {
  const animated = useAnimatedNumber(value)
  return (
    <Card
      className={cn(
        'border-border motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-4 duration-500',
        staggerClass(index),
      )}
    >
      <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between space-y-0">
        <CardTitle className="text-xs font-medium text-muted-foreground">{title}</CardTitle>
        <div className={cn('flex size-8 items-center justify-center rounded-lg', iconClass)}>
          <DollarSign className="size-4" aria-hidden="true" />
        </div>
      </CardHeader>
      <CardContent className="p-4 pt-0">
        <div className={cn('text-xl font-bold', valueClass)}>R$ {animated.toFixed(2)}</div>
        {footer}
      </CardContent>
    </Card>
  )
}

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

  // Cálculos do Dashboard (todos derivados das coleções reais)
  const activeClients = useMemo(
    () => clients.filter((c) => c.status === 'ACTIVE').length,
    [clients],
  )

  const expiredClients = useMemo(
    () => clients.filter((c) => c.status === 'EXPIRED').length,
    [clients],
  )

  const trialClients = useMemo(
    () => clients.filter((c) => c.is_trial || c.status === 'TRIAL').length,
    [clients],
  )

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

  const hasAnyData =
    clients.length > 0 || invoices.length > 0 || payments.length > 0 || expenses.length > 0

  const pendingInvoices = useMemo(
    () => invoices.filter((i) => i.status === 'PENDING').slice(0, 5),
    [invoices],
  )

  return (
    <div className="space-y-6">
      {/* Banner de Boas-vindas e Status */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 p-5 bg-card border rounded-xl shadow-sm motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-4 duration-500">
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
            <RefreshCw className={cn('size-3.5', loading && 'animate-spin')} aria-hidden="true" />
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
      {loading && !hasAnyData ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <Card key={i} className="border-border">
              <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between space-y-0">
                <Skeleton className="h-3 w-24" />
                <Skeleton className="size-8 rounded-lg" />
              </CardHeader>
              <CardContent className="p-4 pt-0">
                <Skeleton className="h-7 w-16" />
                <Skeleton className="mt-2 h-3 w-20" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
          {/* Card 1: Clientes Ativos */}
          <StatCard
            index={0}
            title="Clientes Ativos"
            value={activeClients}
            icon={<Users className="size-4" aria-hidden="true" />}
            iconClass="bg-emerald-500/10 text-emerald-600"
            footer={
              <Link
                to="/clientes"
                className="text-[11px] text-primary hover:underline flex items-center gap-1 mt-1"
              >
                Ver lista ativa <ArrowRight className="size-3" aria-hidden="true" />
              </Link>
            }
          />

          {/* Card 2: Clientes Vencidos */}
          <StatCard
            index={1}
            title="Vencidos"
            value={expiredClients}
            icon={<AlertTriangle className="size-4" aria-hidden="true" />}
            iconClass="bg-destructive/10 text-destructive"
            valueClass="text-destructive"
            footer={
              <Link
                to="/clientes"
                className="text-[11px] text-destructive hover:underline flex items-center gap-1 mt-1"
              >
                Cobrar vencidos <ArrowRight className="size-3" aria-hidden="true" />
              </Link>
            }
          />

          {/* Card 3: Testes Ativos */}
          <StatCard
            index={2}
            title="Testes Rápidos"
            value={trialClients}
            icon={<Clock className="size-4" aria-hidden="true" />}
            iconClass="bg-purple-500/10 text-purple-600"
            footer={<p className="text-[11px] text-muted-foreground mt-1">Potenciais conversões</p>}
          />

          {/* Card 4: Revendedores */}
          <StatCard
            index={3}
            title="Revendedores"
            value={totalResellers}
            icon={<Network className="size-4" aria-hidden="true" />}
            iconClass="bg-blue-500/10 text-blue-600"
            footer={
              <Link
                to="/revendedores"
                className="text-[11px] text-primary hover:underline flex items-center gap-1 mt-1"
              >
                Sub-revendas diretas <ArrowRight className="size-3" aria-hidden="true" />
              </Link>
            }
          />

          {/* Card 5: Cobranças do Dia */}
          <StatCard
            index={4}
            title="Cobranças do Dia"
            value={todayInvoices.length}
            icon={<Receipt className="size-4" aria-hidden="true" />}
            iconClass="bg-amber-500/10 text-amber-600"
            footer={
              <p className="text-[11px] text-muted-foreground mt-1">
                Total R$ {todayInvoicesAmount.toFixed(2)}
              </p>
            }
          />

          {/* Card 6: Resultado Líquido */}
          <MoneyCard
            index={5}
            title="Resultado Líquido"
            value={netResult}
            iconClass={
              netResult >= 0 ? 'bg-primary/10 text-primary' : 'bg-destructive/10 text-destructive'
            }
            valueClass={netResult >= 0 ? 'text-primary' : 'text-destructive'}
            footer={
              <Link
                to="/financeiro"
                className="text-[11px] text-primary hover:underline flex items-center gap-1 mt-1"
              >
                Ver DRE <ArrowRight className="size-3" aria-hidden="true" />
              </Link>
            }
          />
        </div>
      )}

      {/* Gráficos com dados reais das coleções */}
      {loading && !hasAnyData ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Skeleton className="lg:col-span-2 h-96 rounded-xl" />
          <Skeleton className="h-96 rounded-xl" />
          <Skeleton className="lg:col-span-2 h-96 rounded-xl" />
          <Skeleton className="h-96 rounded-xl" />
        </div>
      ) : (
        <DashboardCharts
          clients={clients}
          invoices={invoices}
          payments={payments}
          expenses={expenses}
        />
      )}

      {/* Estado vazio global: base ainda sem nenhum dado */}
      {!loading && !hasAnyData && (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed p-8 text-center motion-safe:animate-in motion-safe:fade-in duration-500">
          <Tv className="size-8 text-muted-foreground" aria-hidden="true" />
          <p className="text-sm font-medium text-foreground">Sem dados — sincronize para começar</p>
          <p className="max-w-md text-xs text-muted-foreground">
            Nenhuma informação encontrada nas coleções ainda. Configure o Sigma em Configurações e
            execute uma sincronização, ou emita a primeira cobrança, para popular o dashboard.
          </p>
        </div>
      )}

      {/* Seções Inferiores: Faturas Pendentes e Atalhos */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-4">
          <Card className="motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-4 duration-500">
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
              {pendingInvoices.length === 0 ? (
                <div className="text-center py-6 text-xs text-muted-foreground">
                  Nenhuma fatura pendente no momento. Todas as contas estão em dia!
                </div>
              ) : (
                pendingInvoices.map((inv) => (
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
          <Card className="motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-4 duration-500">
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
