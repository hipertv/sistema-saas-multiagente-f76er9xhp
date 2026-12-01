import { useState, useEffect, useMemo, useCallback, type ElementType } from 'react'
import { Link } from 'react-router-dom'
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { getClients, getAuditLogs } from '@/services/data'
import { getPayments, getInvoices } from '@/services/billing'
import type { Client, Invoice, Payment, AuditLog, Settings } from '@/types/iptv'
import { getSettings, triggerSigmaSync } from '@/services/sigma'
import { computeDashboardMetrics, variationPct } from '@/lib/dashboardMetrics'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { useAnimatedNumber } from '@/hooks/use-animated-number'
import {
  Users,
  Wifi,
  CalendarClock,
  Receipt,
  TrendingUp,
  TrendingDown,
  AlertCircle,
  RefreshCw,
  Activity,
  ArrowUpRight,
  Wallet,
  UserPlus,
  Target,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'

const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

// "há 5 min" / "há 2 h" / "há 3 dias" para o indicador de sincronização
function formatRelativeSync(iso: string): string | null {
  const t = Date.parse(iso)
  if (Number.isNaN(t)) return null
  const diff = Date.now() - t
  const min = Math.round(diff / 60000)
  if (min < 1) return 'agora mesmo'
  if (min < 60) return `há ${min} min`
  const h = Math.round(min / 60)
  if (h < 24) return `há ${h} h`
  const d = Math.round(h / 24)
  return `há ${d} ${d === 1 ? 'dia' : 'dias'}`
}

// Número que sobe animado até o valor real
function AnimatedValue({ value, currency = false }: { value: number; currency?: boolean }) {
  const n = useAnimatedNumber(value, 900)
  return <>{currency ? brl(n) : Math.round(n).toLocaleString('pt-BR')}</>
}

// Pílula de variação vs período anterior (verde = alta, vermelho = queda)
function VariationPill({ current, variation }: { current: number; variation: number | null }) {
  if (variation === null) {
    return (
      <Badge variant="outline" className="border-emerald-500/30 text-emerald-400">
        novo
      </Badge>
    )
  }
  const up = variation > 0
  const flat = variation === 0
  const label = `${up ? '+' : ''}${variation.toFixed(0)}%`
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums',
        flat || current === 0
          ? 'bg-muted text-muted-foreground'
          : up
            ? 'bg-emerald-500/10 text-emerald-400'
            : 'bg-red-500/10 text-red-400',
      )}
    >
      {!flat &&
        (up ? (
          <TrendingUp className="size-3" aria-hidden="true" />
        ) : (
          <TrendingDown className="size-3" aria-hidden="true" />
        ))}
      {label}
      <span className="sr-only">em relação ao mês anterior</span>
    </span>
  )
}

// Cartão KPI com variação e sparkline opcional
function KpiCard({
  title,
  icon: Icon,
  value,
  currency,
  variation,
  footer,
  spark,
  href,
}: {
  title: string
  icon: ElementType
  value: number
  currency?: boolean
  variation?: number | null
  footer: string
  spark?: number[]
  href: string
}) {
  return (
    <Link
      to={href}
      className="group block rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Card className="h-full rounded-2xl border-border/70 bg-card transition-colors duration-200 group-hover:border-primary/40">
        <CardContent className="space-y-3 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">{title}</span>
            <span className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Icon className="size-4" aria-hidden="true" />
            </span>
          </div>
          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0">
              <div className="text-2xl font-bold tracking-tight tabular-nums text-foreground">
                <AnimatedValue value={value} currency={currency} />
              </div>
              <div className="mt-1 flex items-center gap-2">
                {variation !== undefined && <VariationPill current={value} variation={variation} />}
                <span className="truncate text-[11px] text-muted-foreground">{footer}</span>
              </div>
            </div>
            {spark && spark.length > 1 && (
              <div className="h-10 w-20 shrink-0" aria-hidden="true">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={spark.map((v, i) => ({ i, v }))}>
                    <Area
                      type="monotone"
                      dataKey="v"
                      stroke="hsl(var(--primary))"
                      fill="hsl(var(--primary) / 0.15)"
                      strokeWidth={1.5}
                      isAnimationActive={false}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </Link>
  )
}

// Tile clicável que leva à lista de clientes já filtrada
function FilterTile({
  title,
  value,
  hint,
  icon: Icon,
  href,
  badge,
}: {
  title: string
  value: number
  hint: string
  icon: ElementType
  href: string
  badge?: string
}) {
  return (
    <Link
      to={href}
      className="group flex items-center gap-4 rounded-2xl border border-border/70 bg-card p-4 transition-colors duration-200 outline-none hover:border-primary/40 focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted text-foreground group-hover:text-primary">
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="text-xl font-bold tabular-nums">
            <AnimatedValue value={value} />
          </span>
          {badge && (
            <Badge
              variant="outline"
              className="border-primary/40 text-[10px] font-bold uppercase text-primary"
            >
              {badge}
            </Badge>
          )}
        </div>
        <p className="truncate text-xs text-muted-foreground">
          {title} · {hint}
        </p>
      </div>
      <ArrowUpRight
        className="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-primary"
        aria-hidden="true"
      />
    </Link>
  )
}

interface DashboardData {
  clients: Client[]
  invoices: Invoice[]
  payments: Payment[]
  logs: AuditLog[]
}

// Página Dashboard — KPIs com variação, conexões, vencimentos e previsão (dados reais)
export default function Dashboard() {
  const [data, setData] = useState<DashboardData>({
    clients: [],
    invoices: [],
    payments: [],
    logs: [],
  })
  const [loading, setLoading] = useState(true)
  const [syncing, setSyncing] = useState(false)
  const [settings, setSettings] = useState<Settings | null>(null)

  const loadData = useCallback(async () => {
    setLoading(true)
    try {
      const [clients, invoices, payments, logs, st] = await Promise.all([
        getClients(),
        getInvoices(),
        getPayments(),
        getAuditLogs(),
        getSettings(),
      ])
      setData({ clients, invoices, payments, logs })
      setSettings(st)
    } catch (err: any) {
      toast.error('Erro ao carregar dados do dashboard: ' + (err?.message || 'Falha'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    document.title = 'Dashboard | Gestor SaaS IPTV'
    loadData()
    const onSync = () => loadData()
    window.addEventListener('iptv:sync_completed', onSync)
    return () => window.removeEventListener('iptv:sync_completed', onSync)
  }, [loadData])

  const handleSync = useCallback(async () => {
    setSyncing(true)
    try {
      const res = await triggerSigmaSync()
      if (res.success) {
        toast.success('Sincronização concluída!')
        window.dispatchEvent(new CustomEvent('iptv:sync_completed'))
      } else {
        toast.error('Erro na sincronização: ' + res.message)
      }
    } catch (err: any) {
      toast.error(
        'Falha ao sincronizar: ' + (err?.message || 'Verifique as configurações do Sigma.'),
      )
    } finally {
      setSyncing(false)
    }
  }, [])

  const metrics = useMemo(
    () => computeDashboardMetrics(data.clients, data.invoices, data.payments),
    [data],
  )

  const syncHasError = Boolean(
    settings?.sync_last_error ||
    settings?.sync_status === 'error' ||
    settings?.sync_status === 'failed',
  )
  const lastSyncLabel = settings?.last_sync_at
    ? new Date(settings.last_sync_at).toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null
  const lastSyncRelative = settings?.last_sync_at ? formatRelativeSync(settings.last_sync_at) : null

  const revenueSpark = metrics.dailyRevenue
  const chartData = useMemo(() => {
    const now = new Date()
    return metrics.dailyRevenue.map((valor, i) => {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (13 - i))
      return { dia: d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }), valor }
    })
  }, [metrics.dailyRevenue])

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-9 w-64" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-32 rounded-2xl" />
          ))}
        </div>
        <Skeleton className="h-72 rounded-2xl" />
      </div>
    )
  }

  const revenueVarPrev = variationPct(metrics.revenueNow, metrics.revenuePrev)

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Visão geral
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Dashboard</h1>
        </div>
        <Button
          onClick={handleSync}
          variant="outline"
          size="sm"
          disabled={syncing}
          className="gap-2"
        >
          <RefreshCw className={cn('size-4', syncing && 'animate-spin')} aria-hidden="true" />
          {syncing ? 'Sincronizando…' : 'Sincronizar Sigma'}
        </Button>
      </div>

      {/* Indicador de última sincronização com o Sigma */}
      <div
        role="status"
        className={cn(
          'flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border px-4 py-2.5 text-sm',
          syncHasError
            ? 'border-red-500/40 bg-red-500/10 text-red-300'
            : 'border-border/70 bg-card text-muted-foreground',
        )}
      >
        {syncHasError ? (
          <AlertCircle className="size-4 shrink-0 text-red-400" aria-hidden="true" />
        ) : (
          <RefreshCw className="size-4 shrink-0" aria-hidden="true" />
        )}
        {lastSyncLabel ? (
          <span>
            Última sincronização:{' '}
            <strong className={cn('font-semibold', syncHasError && 'text-red-200')}>
              {lastSyncLabel}
            </strong>
            {lastSyncRelative && (
              <span className="text-xs text-muted-foreground"> ({lastSyncRelative})</span>
            )}
          </span>
        ) : (
          <span>Nenhuma sincronização executada ainda.</span>
        )}
        {syncHasError && settings?.sync_last_error && (
          <span className="w-full text-xs text-red-300/90">Erro: {settings.sync_last_error}</span>
        )}
        {!syncHasError && settings?.sync_status === 'completed_with_warnings' && (
          <Badge variant="outline" className="border-amber-500/40 text-amber-300">
            Concluída com avisos
          </Badge>
        )}
      </div>

      {/* KPIs com variação vs mês anterior */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          title="Receita do mês (Pix)"
          icon={Receipt}
          value={metrics.revenueNow}
          currency
          variation={revenueVarPrev}
          footer="vs mês anterior"
          spark={revenueSpark}
          href="/financeiro"
        />
        <KpiCard
          title="Clientes ativos"
          icon={Users}
          value={metrics.activeClients}
          variation={undefined}
          footer={`${data.clients.length} clientes na base`}
          href="/clientes"
        />
        <KpiCard
          title="Novos clientes no mês"
          icon={UserPlus}
          value={metrics.newClientsNow}
          variation={metrics.newClientsVar}
          footer={`${metrics.newClientsPrev} no mês anterior`}
          href="/clientes"
        />
        <KpiCard
          title="Faturas em aberto"
          icon={AlertCircle}
          value={metrics.openInvoicesCount}
          variation={undefined}
          footer={`${brl(metrics.openInvoicesTotal)} • ${metrics.overdueCount} em atraso`}
          href="/cobrancas"
        />
      </div>

      {/* Tiles clicáveis: filtram a lista de clientes */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <FilterTile
          title="Conexões agora"
          value={metrics.clientsOnline}
          hint="clientes conectados"
          icon={Wifi}
          href="/clientes?filtro=conexoes"
        />
        <FilterTile
          title="Vencem hoje"
          value={metrics.dueToday}
          hint="assinaturas"
          icon={CalendarClock}
          href="/clientes?filtro=vence-hoje"
          badge="Hoje"
        />
        <FilterTile
          title="Vencem em 5 dias"
          value={metrics.dueIn5Days}
          hint="até 5 dias"
          icon={CalendarClock}
          href="/clientes?filtro=vence-5d"
          badge="5d"
        />
        <FilterTile
          title="Previsão do mês"
          value={metrics.forecastMonth}
          hint="recebido + faturas do mês"
          icon={Target}
          href="/financeiro"
        />
      </div>

      {/* Receita e calendário de vencimentos */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="rounded-2xl border-border/70 bg-card lg:col-span-2">
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-base font-semibold">
              Receita diária · últimos 14 dias
            </CardTitle>
            <span className="text-xs text-muted-foreground">{brl(metrics.revenueNow)} no mês</span>
          </CardHeader>
          <CardContent>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="receitaFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="hsl(var(--primary))" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="hsl(var(--primary))" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <XAxis
                    dataKey="dia"
                    tickLine={false}
                    axisLine={false}
                    tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
                    interval="preserveStartEnd"
                  />
                  <YAxis hide />
                  <Tooltip
                    cursor={{ stroke: 'hsl(var(--border))' }}
                    contentStyle={{
                      background: 'hsl(var(--popover))',
                      border: '1px solid hsl(var(--border))',
                      borderRadius: 12,
                      fontSize: 12,
                    }}
                    formatter={(v) => [brl(Number(v)), 'Receita']}
                  />
                  <Area
                    type="monotone"
                    dataKey="valor"
                    stroke="hsl(var(--primary))"
                    strokeWidth={2}
                    fill="url(#receitaFill)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-border/70 bg-card">
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-base font-semibold">Vencimentos · 7 dias</CardTitle>
            <Button
              asChild
              variant="ghost"
              size="sm"
              className="h-7 gap-1 text-xs text-muted-foreground"
            >
              <Link to="/clientes">
                Clientes
                <ArrowUpRight className="size-3.5" aria-hidden="true" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-1.5">
            {metrics.calendar.map((day) => (
              <div
                key={day.offset}
                className="flex items-center justify-between gap-3 rounded-lg px-2 py-1.5 hover:bg-muted/50"
              >
                <div className="min-w-0">
                  <p className="text-xs font-medium capitalize text-foreground">{day.label}</p>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {day.clients
                      .slice(0, 2)
                      .map((c) => c.name || c.username)
                      .join(', ') || 'Nenhum vencimento'}
                    {day.clients.length > 2 ? ` +${day.clients.length - 2}` : ''}
                  </p>
                </div>
                <Badge
                  variant="outline"
                  className={cn(
                    'tabular-nums',
                    day.clients.length > 0
                      ? 'border-primary/40 text-primary'
                      : 'text-muted-foreground',
                  )}
                >
                  {day.clients.length}
                </Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Atividade e recebimentos */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="rounded-2xl border-border/70 bg-card">
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="flex items-center gap-2 text-base font-semibold">
              <Activity className="size-4 text-primary" aria-hidden="true" />
              Atividade recente
            </CardTitle>
            <Button
              asChild
              variant="ghost"
              size="sm"
              className="h-7 gap-1 text-xs text-muted-foreground"
            >
              <Link to="/auditoria">
                Ver tudo
                <ArrowUpRight className="size-3.5" aria-hidden="true" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-1.5">
            {data.logs.length === 0 && (
              <p className="py-6 text-center text-xs text-muted-foreground">
                Nenhum evento de auditoria registrado ainda.
              </p>
            )}
            {data.logs.slice(0, 6).map((log) => (
              <div
                key={log.id}
                className="flex items-start gap-3 rounded-lg px-2 py-2 hover:bg-muted/50"
              >
                <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Activity className="size-3.5" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium text-foreground">{log.action}</p>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {log.details || '—'} •{' '}
                    {log.created ? new Date(log.created).toLocaleString('pt-BR') : ''}
                  </p>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-border/70 bg-card">
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="flex items-center gap-2 text-base font-semibold">
              <Wallet className="size-4 text-primary" aria-hidden="true" />
              Últimos recebimentos Pix
            </CardTitle>
            <Button
              asChild
              variant="ghost"
              size="sm"
              className="h-7 gap-1 text-xs text-muted-foreground"
            >
              <Link to="/financeiro">
                Ver tudo
                <ArrowUpRight className="size-3.5" aria-hidden="true" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-1.5">
            {data.payments.length === 0 && (
              <p className="py-6 text-center text-xs text-muted-foreground">
                Nenhum pagamento confirmado ainda.
              </p>
            )}
            {data.payments.slice(0, 6).map((p) => (
              <div
                key={p.id}
                className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-muted/50"
              >
                <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-400">
                  <Receipt className="size-3.5" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium text-foreground">
                    {p.payer_name || 'Cliente'}
                  </p>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {p.confirmed_at ? new Date(p.confirmed_at).toLocaleString('pt-BR') : '—'}
                  </p>
                </div>
                <span className="text-xs font-bold tabular-nums text-emerald-400">
                  {brl(p.amount || 0)}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
