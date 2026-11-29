import { useState, useMemo } from 'react'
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
  Sector,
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
  ACTIVE: 'hsl(258 90% 66%)',
  EXPIRED: 'hsl(0 84% 60%)',
  TRIAL: 'hsl(190 95% 50%)',
  BLOCKED: 'hsl(32 95% 44%)',
  INACTIVE: 'hsl(215 16% 47%)',
}

const INVOICE_LABEL: Record<string, string> = {
  PAID: 'Pagas',
  PENDING: 'Pendentes',
  OVERDUE: 'Vencidas',
  CANCELED: 'Canceladas',
  CANCELLED: 'Canceladas',
}

const INVOICE_COLORS: Record<string, string> = {
  PAID: 'hsl(258 90% 66%)',
  PENDING: 'hsl(190 95% 50%)',
  OVERDUE: 'hsl(0 84% 60%)',
  CANCELED: 'hsl(215 16% 47%)',
  CANCELLED: 'hsl(215 16% 47%)',
}

const CHART_COLORS = {
  received: 'hsl(258 90% 66%)',
  spent: 'hsl(190 95% 50%)',
  result: 'hsl(142 71% 45%)',
}

function EmptyChart({ height = 'h-72' }: { height?: string }) {
  return (
    <div
      className={`${height} flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border/70 text-center`}
      role="status"
    >
      <p className="text-sm font-medium text-muted-foreground">Sem dados</p>
      <p className="max-w-[240px] text-xs text-muted-foreground">
        Sincronize para começar — os gráficos mostram apenas dados reais das suas coleções.
      </p>
    </div>
  )
}

function ChartFrame({
  title,
  description,
  className,
  children,
}: {
  title: string
  description: string
  className?: string
  children: React.ReactNode
}) {
  return (
    <Card
      className={
        'card-hover motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-4 duration-500 ' +
        (className ?? '')
      }
    >
      <CardHeader className="border-b px-6 py-4">
        <CardTitle className="text-base font-semibold">{title}</CardTitle>
        <CardDescription className="text-xs">{description}</CardDescription>
      </CardHeader>
      <CardContent className="p-4">{children}</CardContent>
    </Card>
  )
}

const tooltipContentStyle = {
  backgroundColor: 'hsl(var(--popover))',
  border: '1px solid hsl(var(--border))',
  borderRadius: '12px',
  fontSize: '12px',
  boxShadow: '0 8px 24px -8px rgb(0 0 0 / 0.35)',
  color: 'hsl(var(--popover-foreground))',
}

const tooltipLabelStyle = { color: 'hsl(var(--muted-foreground))', fontWeight: 600 }

export interface DashboardChartsProps {
  clients: Client[]
  invoices: Invoice[]
  payments: Payment[]
  expenses: Expense[]
}

// Gráficos interativos do Dashboard — dados reais, tooltip rico e hover states
export default function DashboardCharts({
  clients,
  invoices,
  payments,
  expenses,
}: DashboardChartsProps) {
  const [activePieIndex, setActivePieIndex] = useState<number | undefined>(undefined)
  const currentYear = new Date().getFullYear()

  const monthlySeries = useMemo(() => {
    const rows = new Map<number, { received: number; expenses: number }>()
    for (let m = 0; m < 12; m++) rows.set(m, { received: 0, expenses: 0 })

    for (const p of payments) {
      const d = new Date(p.confirmed_at || (p as any).created)
      if (d.getFullYear() !== currentYear) continue
      const row = rows.get(d.getMonth())
      if (row) row.received += p.amount || 0
    }
    for (const e of expenses) {
      const d = new Date((e as any).paid_at || (e as any).due_date || (e as any).created)
      if (d.getFullYear() !== currentYear) continue
      const row = rows.get(d.getMonth())
      if (row) row.expenses += e.amount || 0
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
    const received = payments.reduce((acc, p) => acc + (p.amount || 0), 0)
    const spent = expenses.reduce((acc, e) => acc + (e.amount || 0), 0)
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

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      {/* Gráfico 1: Recebimentos × Despesas por mês (área, tooltip interativo) */}
      <ChartFrame
        title={`Fluxo Financeiro ${currentYear}`}
        description="Recebimentos confirmados × despesas, mês a mês."
        className="lg:col-span-2"
      >
        {hasPayments || hasExpenses ? (
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={monthlySeries} margin={{ top: 10, right: 8, bottom: 0, left: 8 }}>
                <defs>
                  <linearGradient id="grad-recebido" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={CHART_COLORS.received} stopOpacity={0.45} />
                    <stop offset="95%" stopColor={CHART_COLORS.received} stopOpacity={0.04} />
                  </linearGradient>
                  <linearGradient id="grad-despesas" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={CHART_COLORS.spent} stopOpacity={0.4} />
                    <stop offset="95%" stopColor={CHART_COLORS.spent} stopOpacity={0.04} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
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
                  contentStyle={tooltipContentStyle}
                  labelStyle={tooltipLabelStyle}
                  cursor={{ stroke: 'hsl(var(--muted-foreground))', strokeDasharray: '4 4' }}
                  formatter={(value: number, name: string) => [BRL(value), name]}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} iconType="circle" iconSize={8} />
                <Area
                  type="monotone"
                  dataKey="Recebido"
                  stroke={CHART_COLORS.received}
                  strokeWidth={2.5}
                  fill="url(#grad-recebido)"
                  activeDot={{ r: 5, strokeWidth: 2, stroke: 'hsl(var(--background))' }}
                  animationDuration={900}
                  animationEasing="ease-out"
                />
                <Area
                  type="monotone"
                  dataKey="Despesas"
                  stroke={CHART_COLORS.spent}
                  strokeWidth={2.5}
                  fill="url(#grad-despesas)"
                  activeDot={{ r: 5, strokeWidth: 2, stroke: 'hsl(var(--background))' }}
                  animationDuration={1100}
                  animationEasing="ease-out"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <EmptyChart />
        )}
      </ChartFrame>

      {/* Gráfico 2: Clientes por status (barras com hover) */}
      <ChartFrame title="Clientes por Status" description="Distribuição atual da base de clientes.">
        {hasClients ? (
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={clientsByStatus}
                layout="vertical"
                margin={{ top: 4, right: 16, bottom: 0, left: 8 }}
                barCategoryGap="28%"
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
                  width={80}
                />
                <Tooltip
                  contentStyle={tooltipContentStyle}
                  labelStyle={tooltipLabelStyle}
                  cursor={{ fill: 'hsl(var(--muted))', opacity: 0.4 }}
                  formatter={(value: number) => [`${value} cliente(s)`, 'Total']}
                />
                <Bar
                  dataKey="Clientes"
                  radius={[0, 8, 8, 0]}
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
      </ChartFrame>

      {/* Gráfico 3: Distribuição de faturas (rosca interativa com destaque de segmento) */}
      <ChartFrame
        title="Faturas por Situação"
        description="Proporção de faturas pagas, pendentes, vencidas e canceladas."
        className="lg:col-span-2"
      >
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
                  innerRadius={58}
                  outerRadius={92}
                  paddingAngle={4}
                  cornerRadius={6}
                  activeIndex={activePieIndex}
                  activeShape={renderActivePie}
                  onMouseEnter={(_, i) => setActivePieIndex(i)}
                  onMouseLeave={() => setActivePieIndex(undefined)}
                  animationDuration={900}
                  animationEasing="ease-out"
                >
                  {invoicesByStatus.map((entry) => (
                    <Cell
                      key={entry.status}
                      fill={INVOICE_COLORS[entry.status] ?? 'hsl(var(--primary))'}
                      stroke="hsl(var(--background))"
                      strokeWidth={2}
                    />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={tooltipContentStyle}
                  labelStyle={tooltipLabelStyle}
                  formatter={(value: number, name: string) => [`${value} fatura(s)`, name]}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} iconType="circle" iconSize={8} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <EmptyChart />
        )}
      </ChartFrame>

      {/* Gráfico 4: Resumo financeiro (recebido × despesas × resultado) */}
      <ChartFrame
        title="Resumo Financeiro"
        description="Comparativo geral: recebimentos, despesas e resultado líquido."
      >
        {hasPayments || hasExpenses ? (
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={financialSummary}
                margin={{ top: 4, right: 8, bottom: 0, left: 8 }}
                barCategoryGap="32%"
              >
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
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
                  contentStyle={tooltipContentStyle}
                  labelStyle={tooltipLabelStyle}
                  cursor={{ fill: 'hsl(var(--muted))', opacity: 0.4 }}
                  formatter={(value: number) => [BRL(value), 'Valor']}
                />
                <Bar
                  dataKey="valor"
                  radius={[8, 8, 0, 0]}
                  animationDuration={800}
                  animationEasing="ease-out"
                >
                  <Cell fill={CHART_COLORS.received} />
                  <Cell fill={CHART_COLORS.spent} />
                  <Cell
                    fill={
                      (financialSummary[2]?.valor ?? 0) >= 0
                        ? CHART_COLORS.result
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
      </ChartFrame>
    </div>
  )
}

// Segmento da rosca que cresce e ganha brilho quando o cursor passa por cima
function renderActivePie(props: any) {
  return (
    <g>
      <Sector {...props} outerRadius={props.outerRadius + 8} />
      <Sector
        {...props}
        innerRadius={props.innerRadius - 2}
        outerRadius={props.outerRadius + 10}
        fill={props.fill}
        fillOpacity={0.25}
        cornerRadius={props.cornerRadius}
        paddingAngle={props.paddingAngle}
      />
    </g>
  )
}
