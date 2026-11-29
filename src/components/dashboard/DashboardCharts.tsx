import { useMemo } from 'react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import type { Client, Invoice, Payment, Expense } from '@/types/iptv'

const BRL = (v: number) =>
  v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })

const MONTHS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']

const STATUS_LABEL: Record<string, string> = {
  ACTIVE: 'Ativos',
  EXPIRED: 'Vencidos',
  TRIAL: 'Testes',
  BLOCKED: 'Bloqueados',
  INACTIVE: 'Inativos',
}

const STATUS_COLORS: Record<string, string> = {
  ACTIVE: 'hsl(142 71% 45%)',
  EXPIRED: 'hsl(0 84% 60%)',
  TRIAL: 'hsl(262 83% 58%)',
  BLOCKED: 'hsl(32 95% 44%)',
  INACTIVE: 'hsl(215 16% 47%)',
}

const INVOICE_LABEL: Record<string, string> = {
  PAID: 'Pagas',
  PENDING: 'Pendentes',
  OVERDUE: 'Vencidas',
  CANCELED: 'Canceladas',
}

const INVOICE_COLORS: Record<string, string> = {
  PAID: 'hsl(142 71% 45%)',
  PENDING: 'hsl(45 93% 47%)',
  OVERDUE: 'hsl(0 84% 60%)',
  CANCELED: 'hsl(215 16% 47%)',
}

function EmptyChart({ height = 'h-72' }: { height?: string }) {
  return (
    <div
      className={`${height} flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed text-center`}
      role="status"
    >
      <p className="text-sm font-medium text-muted-foreground">Sem dados</p>
      <p className="max-w-[220px] text-xs text-muted-foreground">
        Sincronize para começar — os gráficos mostram apenas dados reais das suas coleções.
      </p>
    </div>
  )
}

export interface DashboardChartsProps {
  clients: Client[]
  invoices: Invoice[]
  payments: Payment[]
  expenses: Expense[]
}

export function DashboardCharts({ clients, invoices, payments, expenses }: DashboardChartsProps) {
  const currentYear = new Date().getFullYear()

  const monthlySeries = useMemo(() => {
    const rows = new Map<number, { received: number; expenses: number }>()
    for (let m = 0; m < 12; m++) rows.set(m, { received: 0, expenses: 0 })

    for (const p of payments) {
      const d = new Date(p.confirmed_at || p.created)
      if (d.getFullYear() !== currentYear) continue
      const row = rows.get(d.getMonth())
      if (row) row.received += p.amount
    }
    for (const e of expenses) {
      const d = new Date(e.paid_at || e.due_date || e.created)
      if (d.getFullYear() !== currentYear) continue
      const row = rows.get(d.getMonth())
      if (row) row.expenses += e.amount
    }

    return Array.from(rows.entries()).map(([month, r]) => ({
      month: MONTHS[month],
      Recebido: Number(r.received.toFixed(2)),
      Despesas: Number(r.expenses.toFixed(2)),
    }))
  }, [payments, expenses, currentYear])

  const clientsByStatus = useMemo(() => {
    const counts = new Map<string, number>()
    for (const c of clients) counts.set(c.status, (counts.get(c.status) ?? 0) + 1)
    return Array.from(counts.entries()).map(([status, count]) => ({
      status,
      name: STATUS_LABEL[status] ?? status,
      Clientes: count,
    }))
  }, [clients])

  const invoicesByStatus = useMemo(() => {
    const counts = new Map<string, number>()
    for (const i of invoices) counts.set(i.status, (counts.get(i.status) ?? 0) + 1)
    return Array.from(counts.entries()).map(([status, count]) => ({
      status,
      name: INVOICE_LABEL[status] ?? status,
      value: count,
    }))
  }, [invoices])

  const financialSummary = useMemo(() => {
    const received = payments.reduce((acc, p) => acc + p.amount, 0)
    const spent = expenses.reduce((acc, e) => acc + e.amount, 0)
    return [
      { name: 'Recebido', valor: Number(received.toFixed(2)) },
      { name: 'Despesas', valor: Number(spent.toFixed(2)) },
      { name: 'Resultado', valor: Number((received - spent).toFixed(2)) },
    ]
  }, [payments, expenses])

  const hasPayments = payments.length > 0
  const hasExpenses = expenses.length > 0
  const hasClients = clients.length > 0
  const hasInvoices = invoices.length > 0

  const tooltipStyle = {
    backgroundColor: 'hsl(var(--popover))',
    border: '1px solid hsl(var(--border))',
    borderRadius: '8px',
    fontSize: '12px',
    color: 'hsl(var(--popover-foreground))',
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
      {/* Gráfico 1: Recebimentos × Despesas por mês (área) */}
      <Card className="lg:col-span-2 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-4 duration-500">
        <CardHeader className="px-6 py-4 border-b">
          <CardTitle className="text-base font-semibold">Fluxo Financeiro {currentYear}</CardTitle>
          <CardDescription className="text-xs">
            Recebimentos confirmados × despesas, mês a mês.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-4">
          {hasPayments || hasExpenses ? (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={monthlySeries} margin={{ top: 10, right: 8, bottom: 0, left: 8 }}>
                  <defs>
                    <linearGradient id="grad-recebido" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="hsl(142 71% 45%)" stopOpacity={0.5} />
                      <stop offset="95%" stopColor="hsl(142 71% 45%)" stopOpacity={0.05} />
                    </linearGradient>
                    <linearGradient id="grad-despesas" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="hsl(0 84% 60%)" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="hsl(0 84% 60%)" stopOpacity={0.05} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="hsl(var(--border))"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="month"
                    tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 11 }}
                    tickFormatter={BRL}
                    tickLine={false}
                    axisLine={false}
                    width={72}
                  />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(value: number, name: string) => [BRL(value), name]}
                  />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Area
                    type="monotone"
                    dataKey="Recebido"
                    stroke="hsl(142 71% 45%)"
                    strokeWidth={2}
                    fill="url(#grad-recebido)"
                    animationDuration={900}
                    animationEasing="ease-out"
                  />
                  <Area
                    type="monotone"
                    dataKey="Despesas"
                    stroke="hsl(0 84% 60%)"
                    strokeWidth={2}
                    fill="url(#grad-despesas)"
                    animationDuration={1100}
                    animationEasing="ease-out"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyChart />
          )}
        </CardContent>
      </Card>

      {/* Gráfico 2: Clientes por status (barras) */}
      <Card className="motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-4 duration-500">
        <CardHeader className="px-6 py-4 border-b">
          <CardTitle className="text-base font-semibold">Clientes por Status</CardTitle>
          <CardDescription className="text-xs">
            Distribuição atual da base de clientes.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-4">
          {hasClients ? (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={clientsByStatus}
                  layout="vertical"
                  margin={{ top: 4, right: 16, bottom: 0, left: 8 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="hsl(var(--border))"
                    horizontal={false}
                  />
                  <XAxis type="number" allowDecimals={false} hide />
                  <YAxis
                    type="category"
                    dataKey="name"
                    tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    width={78}
                  />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(value: number) => [value, 'Clientes']}
                  />
                  <Bar
                    dataKey="Clientes"
                    radius={[0, 6, 6, 0]}
                    animationDuration={800}
                    animationEasing="ease-out"
                  >
                    {clientsByStatus.map((entry) => (
                      <Cell
                        key={entry.status}
                        fill={STATUS_COLORS[entry.status] ?? 'hsl(var(--primary))'}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyChart />
          )}
        </CardContent>
      </Card>

      {/* Gráfico 3: Distribuição de faturas (rosca) */}
      <Card className="lg:col-span-2 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-4 duration-500">
        <CardHeader className="px-6 py-4 border-b">
          <CardTitle className="text-base font-semibold">Faturas por Situação</CardTitle>
          <CardDescription className="text-xs">
            Proporção de faturas pagas, pendentes, vencidas e canceladas.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-4">
          {hasInvoices ? (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={invoicesByStatus}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={55}
                    outerRadius={90}
                    paddingAngle={3}
                    animationDuration={900}
                    animationEasing="ease-out"
                  >
                    {invoicesByStatus.map((entry) => (
                      <Cell
                        key={entry.status}
                        fill={INVOICE_COLORS[entry.status] ?? 'hsl(var(--primary))'}
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(value: number, name: string) => [`${value} faturas`, name]}
                  />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyChart />
          )}
        </CardContent>
      </Card>

      {/* Gráfico 4: Resumo financeiro (recebido × despesas × resultado) */}
      <Card className="motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-4 duration-500">
        <CardHeader className="px-6 py-4 border-b">
          <CardTitle className="text-base font-semibold">Resumo Financeiro</CardTitle>
          <CardDescription className="text-xs">
            Comparativo geral: recebimentos, despesas e resultado líquido.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-4">
          {hasPayments || hasExpenses ? (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={financialSummary} margin={{ top: 4, right: 8, bottom: 0, left: 8 }}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="hsl(var(--border))"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="name"
                    tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 11 }}
                    tickFormatter={BRL}
                    tickLine={false}
                    axisLine={false}
                    width={72}
                  />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(value: number) => [BRL(value), 'Valor']}
                  />
                  <Bar dataKey="valor" radius={[6, 6, 0, 0]} animationDuration={800}>
                    <Cell fill="hsl(142 71% 45%)" />
                    <Cell fill="hsl(0 84% 60%)" />
                    <Cell
                      fill={
                        (financialSummary[2]?.valor ?? 0) >= 0
                          ? 'hsl(221 83% 53%)'
                          : 'hsl(0 84% 60%)'
                      }
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyChart />
          )}
        </CardContent>
      </Card>
    </div>
  )
}
