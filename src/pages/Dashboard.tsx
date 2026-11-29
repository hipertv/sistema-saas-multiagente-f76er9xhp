import { useState, useEffect, useMemo, useCallback } from 'react'
import { Link } from 'react-router-dom'
import { getClients, getResellers, getPlans, getServers, getAuditLogs } from '@/services/data'
import { getPayments, getExpenses, getInvoices } from '@/services/billing'
import type {
  Client,
  Reseller,
  Plan,
  Server,
  AuditLog,
  Invoice,
  Payment,
  Expense,
} from '@/types/iptv'
import { triggerSigmaSync } from '@/services/sigma'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useAnimatedNumber } from '@/hooks/use-animated-number'
import {
  Users,
  Network,
  Server as ServerIcon,
  Receipt,
  TrendingUp,
  AlertCircle,
  RefreshCw,
  Activity,
  ArrowUpRight,
  Clock,
  Wallet,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import DashboardCharts from '@/components/dashboard/DashboardCharts'
import { toast } from 'sonner'

interface StatCardDef {
  title: string
  value: number
  format?: 'currency'
  icon: React.ElementType
  gradient: string
  shadow: string
  href: string
  footer: string
}

// Página Dashboard — visão geral animada e interativa (dados reais das coleções)
export default function Dashboard() {
  const [clients, setClients] = useState<Client[]>([])
  const [resellers, setResellers] = useState<Reseller[]>([])
  const [plans, setPlans] = useState<Plan[]>([])
  const [servers, setServers] = useState<Server[]>([])
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [payments, setPayments] = useState<Payment[]>([])
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([])
  const [loading, setLoading] = useState(true)
  const [syncing, setSyncing] = useState(false)

  useEffect(() => {
    document.title = 'Dashboard | Gestor SaaS IPTV'
    loadData()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const loadData = useCallback(async () => {
    setLoading(true)
    try {
      const [c, r, p, s, i, pay, exp, logs] = await Promise.all([
        getClients(),
        getResellers(),
        getPlans(),
        getServers(),
        getInvoices(),
        getPayments(),
        getExpenses(),
        getAuditLogs(),
      ])
      setClients(c)
      setResellers(r)
      setPlans(p)
      setServers(s)
      setInvoices(i)
      setPayments(pay)
      setExpenses(exp)
      setAuditLogs(logs)
    } catch (err: any) {
      toast.error('Erro ao carregar dados do dashboard: ' + (err?.message || 'Falha'))
    } finally {
      setLoading(false)
    }
  }, [])

  const handleSync = useCallback(async () => {
    setSyncing(true)
    try {
      const res = await triggerSigmaSync()
      if (res.success) {
        toast.success('Sincronização concluída!')
        loadData()
      } else {
        toast.error('Erro na sincronização: ' + res.message)
      }
    } catch (err: any) {
      toast.error('Falha ao sincronizar: ' + (err?.message || 'Falha'))
    } finally {
      setSyncing(false)
    }
  }, [loadData])

  // Métricas derivadas — mesmas coleções reais, sem dado fictício
  const statCards = useMemo<StatCardDef[]>(() => {
    const openInvoices = invoices.filter((i) => i.status === 'PENDING' || i.status === 'OVERDUE')
    const overdue = invoices.filter((i) => i.status === 'OVERDUE')
    const totalReceived = payments.reduce((acc, p) => acc + (p.amount || 0), 0)
    const totalExpenses = expenses.reduce((acc, e) => acc + (e.amount || 0), 0)
    return [
      {
        title: 'Clientes Ativos',
        value: clients.filter((c) => c.status === 'ACTIVE').length,
        icon: Users,
        gradient: 'from-violet-500 via-purple-500 to-fuchsia-600',
        shadow: 'shadow-violet-500/30 hover:shadow-violet-500/50',
        href: '/clientes',
        footer: `${clients.length} clientes na base`,
      },
      {
        title: 'Revendedores Ativos',
        value: resellers.filter((r) => r.status === 'ACTIVE').length,
        icon: Network,
        gradient: 'from-fuchsia-500 to-pink-600',
        shadow: 'shadow-fuchsia-500/30 hover:shadow-fuchsia-500/50',
        href: '/revendedores',
        footer: `${resellers.length} revendedores na base`,
      },
      {
        title: 'Recebido (Pix)',
        value: totalReceived,
        format: 'currency',
        icon: Receipt,
        gradient: 'from-lime-500 to-emerald-600',
        shadow: 'shadow-lime-500/30 hover:shadow-lime-500/50',
        href: '/financeiro',
        footer: `${payments.length} pagamento(s) confirmados`,
      },
      {
        title: 'Resultado Líquido',
        value: totalReceived - totalExpenses,
        format: 'currency',
        icon: TrendingUp,
        gradient: 'from-orange-500 to-amber-600',
        shadow: 'shadow-orange-500/30 hover:shadow-orange-500/50',
        href: '/financeiro',
        footer: 'Receita Pix − despesas registradas',
      },
      {
        title: 'Faturas Abertas',
        value: openInvoices.length,
        icon: AlertCircle,
        gradient: 'from-rose-500 to-red-600',
        shadow: 'shadow-rose-500/30 hover:shadow-rose-500/50',
        href: '/cobrancas',
        footer: `${overdue.length} em atraso`,
      },
      {
        title: 'Planos / Servidores',
        value: plans.length + servers.length,
        icon: ServerIcon,
        gradient: 'from-violet-500 to-fuchsia-600',
        shadow: 'shadow-violet-500/30 hover:shadow-violet-500/50',
        href: '/planos-servidores',
        footer: `${plans.length} planos • ${servers.length} servidores`,
      },
    ]
  }, [clients, resellers, invoices, payments, expenses, plans, servers])

  const recentLogs = auditLogs.slice(0, 5)
  const recentPayments = payments.slice(0, 5)

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-9 w-64" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-32 rounded-2xl" />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Skeleton className="h-80 rounded-2xl" />
          <Skeleton className="h-80 rounded-2xl" />
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-orange-400">
            Visão geral
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            Bem-vindo de volta, <span className="gradient-text">gestor</span>
          </h1>
          <p className="mt-1 max-w-xl text-sm text-muted-foreground">
            Acompanhe clientes, revendedores, cobranças Pix e a saúde financeira da operação em
            tempo real.
          </p>
        </div>
        <Button
          onClick={handleSync}
          variant="outline"
          size="sm"
          disabled={syncing}
          className="gap-2 rounded-xl font-semibold transition-all duration-200 hover:border-orange-500/50 hover:text-orange-300 hover:shadow-[0_0_20px_-4px_rgb(249_115_22/0.5)]"
        >
          <RefreshCw className={cn('size-4', syncing && 'animate-spin')} aria-hidden="true" />
          {syncing ? 'Sincronizando…' : 'Sincronizar Sigma'}
        </Button>
      </div>

      {/* Cards de estatísticas interativos */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {statCards.map((card, i) => (
          <StatCard key={card.title} card={card} index={i} />
        ))}
      </div>

      {/* Gráficos interativos */}
      <DashboardCharts
        clients={clients}
        invoices={invoices}
        payments={payments}
        expenses={expenses}
      />

      {/* Atividade recente */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="card-hover group stagger-in" style={{ animationDelay: '240ms' }}>
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="flex items-center gap-2 text-base font-semibold">
              <Activity className="size-4 text-fuchsia-400" aria-hidden="true" />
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
          <CardContent className="space-y-2">
            {recentLogs.length === 0 && (
              <p className="py-6 text-center text-xs text-muted-foreground">
                Nenhum evento de auditoria registrado ainda.
              </p>
            )}
            {recentLogs.map((log) => (
              <div
                key={log.id}
                className="group/row flex items-start gap-3 rounded-xl border border-transparent bg-muted/40 p-2.5 transition-all duration-200 hover:border-fuchsia-500/40 hover:bg-muted/70"
              >
                <div className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-fuchsia-500/15 text-fuchsia-400">
                  <Clock className="size-3.5" aria-hidden="true" />
                </div>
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

        <Card className="card-hover group stagger-in" style={{ animationDelay: '300ms' }}>
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="flex items-center gap-2 text-base font-semibold">
              <Wallet className="size-4 text-lime-400" aria-hidden="true" />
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
          <CardContent className="space-y-2">
            {recentPayments.length === 0 && (
              <p className="py-6 text-center text-xs text-muted-foreground">
                Nenhum pagamento confirmado ainda.
              </p>
            )}
            {recentPayments.map((p) => (
              <div
                key={p.id}
                className="flex items-start gap-3 rounded-xl border border-transparent bg-muted/40 p-2.5 transition-all duration-200 hover:border-lime-500/40 hover:bg-muted/70"
              >
                <div className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-lime-500/15 text-lime-400">
                  <Receipt className="size-3.5" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium text-foreground">
                    {p.payer_name || 'Cliente'}
                  </p>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {p.confirmed_at ? new Date(p.confirmed_at).toLocaleString('pt-BR') : '—'}
                  </p>
                </div>
                <span className="text-xs font-bold text-lime-400">
                  R$ {(p.amount || 0).toFixed(2)}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

// Card de estatística com número animado e hover com elevação/brilho
function StatCard({ card, index }: { card: StatCardDef; index: number }) {
  const animated = useAnimatedNumber(card.value, 900)
  const Icon = card.icon
  return (
    <Link
      to={card.href}
      className="block rounded-3xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      style={{ animationDelay: `${index * 60}ms` }}
    >
      <Card
        className={cn(
          'stagger-in group relative h-full overflow-hidden rounded-3xl border-0 bg-gradient-to-br text-white shadow-xl transition-all duration-300 hover:-translate-y-1.5 hover:shadow-2xl',
          card.gradient,
          card.shadow,
        )}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-8 -top-8 size-28 rounded-full bg-white/15 blur-2xl transition-transform duration-500 group-hover:scale-150"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-10 -left-6 size-24 rounded-full bg-black/25 blur-2xl"
        />
        <CardHeader className="flex-row items-start justify-between space-y-0 pb-2">
          <CardTitle className="text-xs font-bold uppercase tracking-wider text-white/85">
            {card.title}
          </CardTitle>
          <div className="flex size-11 items-center justify-center rounded-2xl bg-white/20 ring-1 ring-white/25 shadow-inner transition-transform duration-300 group-hover:rotate-6 group-hover:scale-110">
            <Icon className="size-5" aria-hidden="true" />
          </div>
        </CardHeader>
        <CardContent>
          <div className="text-3xl font-extrabold tracking-tight tabular-nums drop-shadow-sm">
            {card.format === 'currency'
              ? `R$ ${animated.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
              : animated.toLocaleString('pt-BR')}
          </div>
          <p className="mt-1 text-[11px] font-medium text-white/80">{card.footer}</p>
        </CardContent>
      </Card>
    </Link>
  )
}
