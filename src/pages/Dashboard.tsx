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
  accent: string
  iconBg: string
  glow: string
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
        accent: 'from-violet-600/20 to-violet-600/5',
        iconBg: 'bg-violet-500/15 text-violet-500',
        glow: 'hover:shadow-violet-500/25',
        href: '/clientes',
        footer: `${clients.length} clientes na base`,
      },
      {
        title: 'Revendedores Ativos',
        value: resellers.filter((r) => r.status === 'ACTIVE').length,
        icon: Network,
        accent: 'from-cyan-500/20 to-cyan-500/5',
        iconBg: 'bg-cyan-500/15 text-cyan-500',
        glow: 'hover:shadow-cyan-500/25',
        href: '/revendedores',
        footer: `${resellers.length} revendedores na base`,
      },
      {
        title: 'Recebido (Pix)',
        value: totalReceived,
        format: 'currency',
        icon: Receipt,
        accent: 'from-emerald-500/20 to-emerald-500/5',
        iconBg: 'bg-emerald-500/15 text-emerald-500',
        glow: 'hover:shadow-emerald-500/25',
        href: '/financeiro',
        footer: `${payments.length} pagamento(s) confirmados`,
      },
      {
        title: 'Resultado Líquido',
        value: totalReceived - totalExpenses,
        format: 'currency',
        icon: TrendingUp,
        accent: 'from-amber-500/20 to-amber-500/5',
        iconBg: 'bg-amber-500/15 text-amber-500',
        glow: 'hover:shadow-amber-500/25',
        href: '/financeiro',
        footer: 'Receita Pix − despesas registradas',
      },
      {
        title: 'Faturas Abertas',
        value: openInvoices.length,
        icon: AlertCircle,
        accent: 'from-orange-500/20 to-orange-500/5',
        iconBg: 'bg-orange-500/15 text-orange-500',
        glow: 'hover:shadow-orange-500/25',
        href: '/cobrancas',
        footer: `${overdue.length} em atraso`,
      },
      {
        title: 'Planos / Servidores',
        value: plans.length + servers.length,
        icon: ServerIcon,
        accent: 'from-indigo-500/20 to-indigo-500/5',
        iconBg: 'bg-indigo-500/15 text-indigo-500',
        glow: 'hover:shadow-indigo-500/25',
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
          <p className="text-xs font-semibold uppercase tracking-wider text-primary">Visão geral</p>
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
          className="gap-2 transition-all duration-200 hover:border-primary/40 hover:shadow-[0_0_16px_-4px_hsl(258_90%_66%/0.4)]"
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
        <Card className="card-hover group">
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
          <CardContent className="space-y-2">
            {recentLogs.length === 0 && (
              <p className="py-6 text-center text-xs text-muted-foreground">
                Nenhum evento de auditoria registrado ainda.
              </p>
            )}
            {recentLogs.map((log) => (
              <div
                key={log.id}
                className="group/row flex items-start gap-3 rounded-xl border border-transparent bg-muted/40 p-2.5 transition-all duration-200 hover:border-border hover:bg-muted/70"
              >
                <div className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Clock className="size-3.5" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium text-foreground">{log.action}</p>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {log.details || '—'} •{' '}
                    {log.created_at ? new Date(log.created_at).toLocaleString('pt-BR') : ''}
                  </p>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="card-hover group">
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="flex items-center gap-2 text-base font-semibold">
              <Wallet className="size-4 text-emerald-500" aria-hidden="true" />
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
                className="flex items-start gap-3 rounded-xl border border-transparent bg-muted/40 p-2.5 transition-all duration-200 hover:border-border hover:bg-muted/70"
              >
                <div className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-500">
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
                <span className="text-xs font-bold text-emerald-500">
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
  const animated = useAnimatedNumber(card.value, { duration: 900 })
  const Icon = card.icon
  return (
    <Link
      to={card.href}
      className="block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Card
        className={cn(
          'card-hover group relative h-full overflow-hidden border-border/70 bg-gradient-to-br',
          card.accent,
          card.glow,
        )}
        style={{ animationDelay: `${index * 60}ms` }}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-6 -top-6 size-24 rounded-full bg-gradient-to-br from-violet-500/10 to-cyan-500/10 blur-2xl transition-opacity duration-300 group-hover:opacity-100"
        />
        <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-xs font-medium text-muted-foreground">{card.title}</CardTitle>
          <div
            className={cn(
              'flex size-9 items-center justify-center rounded-xl shadow-inner transition-transform duration-300 group-hover:scale-110',
              card.iconBg,
            )}
          >
            <Icon className="size-4" aria-hidden="true" />
          </div>
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold tracking-tight text-foreground tabular-nums">
            {card.format === 'currency'
              ? `R$ ${animated.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
              : animated.toLocaleString('pt-BR')}
          </div>
          <p className="mt-1 text-[11px] text-muted-foreground">{card.footer}</p>
        </CardContent>
      </Card>
    </Link>
  )
}
