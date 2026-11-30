import { useState, useEffect, useMemo } from 'react'
import { getClients, getResellers, createAuditLog } from '@/services/data'
import { cn } from '@/lib/utils'
import type { Reseller } from '@/types/iptv'
import type { Client } from '@/types/iptv'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableCaption,
} from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { PageHeader } from '@/components/PageHeader'
import { KpiCard } from '@/components/KpiCard'
import { deriveResellerRows, computeResellerTotals } from '@/lib/resellerViews'
import type { DerivedResellerRow } from '@/lib/resellerViews'
import { toast } from 'sonner'
import {
  Network,
  Coins,
  RefreshCw,
  Loader2,
  Search,
  Users,
  CheckCircle2,
  AlertTriangle,
  CalendarClock,
  Info,
} from 'lucide-react'

// Estado resumido do revendedor: só existe de verdade quando o login está na
// coleção `resellers` (importada do Sigma). Derivados não têm status próprio.
function SourceBadge({ row }: { row: DerivedResellerRow }) {
  if (row.source === 'both') {
    return (
      <Badge className="bg-amber-500/15 text-amber-300 border-amber-500/30">Real + derivado</Badge>
    )
  }
  if (row.source === 'catalog') {
    return (
      <Badge className="bg-sky-500/15 text-sky-300 border-sky-500/30">Coleção revendedores</Badge>
    )
  }
  return (
    <Badge className="bg-amber-500/15 text-amber-300 border-amber-500/30">
      Derivado dos clientes
    </Badge>
  )
}

export default function Revendedores() {
  const [clients, setClients] = useState<Client[]>([])
  const [resellers, setResellers] = useState<Reseller[]>([])
  const [loading, setLoading] = useState(true)
  const [searchTerm, setSearchTerm] = useState('')

  useEffect(() => {
    document.title = 'Revendedores | Gestor SaaS IPTV'
    loadData()

    const onSync = () => loadData()
    window.addEventListener('iptv:sync_completed', onSync)
    return () => window.removeEventListener('iptv:sync_completed', onSync)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function loadData() {
    setLoading(true)
    try {
      const [cl, rs] = await Promise.all([getClients(), getResellers()])
      setClients(cl)
      setResellers(rs)
    } catch (err: any) {
      toast.error('Erro ao carregar revendedores: ' + (err?.message || 'Falha'))
    } finally {
      setLoading(false)
    }
  }

  // Agregação: revendedores da coleção + revendedores derivados do campo
  // `reseller_username` dos clientes reais (o /resellers do Sigma está 404).
  const rows = useMemo(() => deriveResellerRows(clients, resellers), [clients, resellers])

  const totals = useMemo(() => computeResellerTotals(rows), [rows])

  const filteredRows = useMemo(() => {
    const term = searchTerm.trim().toLowerCase()
    if (!term) return rows
    return rows.filter(
      (r) =>
        r.username.toLowerCase().includes(term) ||
        r.name.toLowerCase().includes(term) ||
        (r.reseller?.contact_whatsapp || '').includes(term),
    )
  }, [rows, searchTerm])

  // Auditoria da geração da visão — mesmo padrão do RelatorioVendas
  useEffect(() => {
    if (loading) return
    createAuditLog(
      'VIEW_GENERATED',
      'revendedores-derivados',
      `${rows.length} revendedor(es) • ${totals.totalClients} cliente(s) vinculado(s) • ${totals.activeClients} ativo(s) • ${totals.expiredClients} vencido(s) • origem: ${totals.fromCatalog} da coleção + ${totals.derivedOnly} derivado(s) dos clientes`,
    ).catch(() => {
      /* falha de auditoria não bloqueia a consulta */
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, rows.length, totals.totalClients])

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Comercial"
        title="Revendedores"
        description="Visão consolidada dos revendedores da conta — da coleção real do Sigma quando disponível e derivada dos clientes enquanto o endpoint /resellers não está liberado."
        actions={
          <Button
            onClick={loadData}
            variant="outline"
            size="sm"
            className="gap-2 rounded-xl font-semibold transition-all hover:border-primary/50 hover:text-primary"
          >
            <RefreshCw className={cn('size-4', loading && 'animate-spin')} aria-hidden="true" />
            Atualizar
          </Button>
        }
      />

      {/* Aviso de origem dos dados */}
      <Card className="stagger-in border-amber-500/25 bg-amber-500/5">
        <CardContent className="flex items-start gap-3 p-4">
          <AlertTriangle className="mt-0.5 size-5 shrink-0 text-amber-400" aria-hidden="true" />
          <div className="space-y-1 text-sm">
            <p className="font-semibold text-foreground">
              Lista derivada dos clientes — créditos e mensalidades indisponíveis
            </p>
            <p className="text-muted-foreground">
              O endpoint <code className="rounded bg-muted px-1 font-mono text-xs">/resellers</code>{' '}
              da API Sigma retorna HTTP 404 para o token atual (permissão não liberada no plano),
              então os revendedores abaixo são identificados pelo campo{' '}
              <code className="rounded bg-muted px-1 font-mono text-xs">revendedor</code> dos
              clientes importados. Quando um login também existir na coleção de revendedores, os
              dados reais de status, créditos e mensalidade são exibidos.
            </p>
          </div>
        </CardContent>
      </Card>

      {/* KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Revendedores"
          value={totals.resellers}
          icon={<Network className="size-4" aria-hidden="true" />}
          hint={`${totals.fromCatalog} na coleção • ${totals.derivedOnly} só derivados`}
        />
        <KpiCard
          label="Clientes vinculados"
          value={totals.totalClients}
          icon={<Users className="size-4" aria-hidden="true" />}
          hint="Clientes com revendedor preenchido"
        />
        <KpiCard
          label="Clientes ativos"
          value={totals.activeClients}
          tone="positive"
          icon={<CheckCircle2 className="size-4" aria-hidden="true" />}
          hint="Status ACTIVE e dentro do vencimento"
        />
        <KpiCard
          label="Clientes vencidos"
          value={totals.expiredClients}
          tone="negative"
          icon={<AlertTriangle className="size-4" aria-hidden="true" />}
          hint="Vencimento anterior a hoje"
        />
      </div>

      {/* Busca */}
      <Card className="stagger-in">
        <CardContent className="p-4">
          <div className="space-y-1">
            <Label htmlFor="search-reseller" className="text-xs">
              Buscar Revendedor
            </Label>
            <div className="relative">
              <Search
                className="absolute left-3 top-2.5 size-4 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                id="search-reseller"
                placeholder="Login, nome ou contato…"
                className="pl-9 text-sm"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Tabela de revendedores */}
      <Card className="card-hover stagger-in" style={{ animationDelay: '80ms' }}>
        <CardHeader className="border-b px-6 py-4">
          <CardTitle className="text-base font-semibold">Revendedores da conta</CardTitle>
          <CardDescription className="text-xs">
            Ordenados pelo total de clientes vinculados. Status e créditos aparecem apenas quando o
            login existe na coleção de revendedores.
          </CardDescription>
        </CardHeader>

        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableCaption className="py-2 text-xs">
                Revendedores reais derivados do campo “revendedor” dos clientes importados do Sigma.
              </TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">Revendedor / Nome</TableHead>
                  <TableHead scope="col">Origem</TableHead>
                  <TableHead scope="col" className="text-right">
                    Clientes
                  </TableHead>
                  <TableHead scope="col" className="text-right">
                    Ativos
                  </TableHead>
                  <TableHead scope="col" className="text-right">
                    Vencidos
                  </TableHead>
                  <TableHead scope="col">Próximo vencimento</TableHead>
                  <TableHead scope="col">Situação na coleção</TableHead>
                  <TableHead scope="col">Créditos / Mensalidade</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={8} className="py-12 text-center text-muted-foreground">
                      <Loader2 className="mx-auto mb-2 size-6 animate-spin" aria-hidden="true" />
                      Carregando revendedores…
                    </TableCell>
                  </TableRow>
                ) : filteredRows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} className="py-12 text-center text-muted-foreground">
                      <Network className="mx-auto mb-2 size-8 opacity-40" aria-hidden="true" />
                      <p className="font-medium text-foreground">Nenhum revendedor encontrado</p>
                      <p className="mt-1 text-xs">
                        Sincronize com a API Sigma para importar clientes com revendedor preenchido.
                      </p>
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredRows.map((row) => (
                    <TableRow key={row.username} className="transition-colors hover:bg-muted/50">
                      <TableCell className="font-medium">
                        <div className="flex flex-col">
                          <span className="font-mono text-sm">{row.username}</span>
                          {row.name !== row.username && (
                            <span className="text-xs text-muted-foreground">{row.name}</span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <SourceBadge row={row} />
                      </TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">
                        {row.totalClients}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-emerald-400">
                        {row.activeClients}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-rose-400">
                        {row.expiredClients}
                      </TableCell>
                      <TableCell className="text-xs">
                        {row.nextExpiry ? (
                          <span className="flex items-center gap-1.5">
                            <CalendarClock
                              className="size-3.5 text-muted-foreground"
                              aria-hidden="true"
                            />
                            {new Date(row.nextExpiry).toLocaleDateString('pt-BR')}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-xs">
                        {row.reseller ? (
                          <Badge
                            variant={row.reseller.status === 'ACTIVE' ? 'default' : 'destructive'}
                            className={
                              row.reseller.status === 'ACTIVE' ? 'bg-lime-500 text-black' : ''
                            }
                          >
                            {row.reseller.status === 'ACTIVE' ? 'Ativo' : row.reseller.status}
                          </Badge>
                        ) : (
                          <span className="text-muted-foreground">Depende do /resellers</span>
                        )}
                      </TableCell>
                      <TableCell className="text-xs">
                        {row.reseller ? (
                          <span className="flex items-center gap-1.5 font-semibold">
                            <Coins className="size-4 text-amber-400" aria-hidden="true" />
                            {row.reseller.credits}
                            {row.reseller.is_membership && (
                              <span className="text-[11px] font-normal text-muted-foreground">
                                • mensalista R$ {(row.reseller.membership_cost ?? 0).toFixed(2)}/mês
                              </span>
                            )}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">Indisponível (404 no Sigma)</span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* Rodapé com nota de escopo */}
      <p className="flex items-center gap-1.5 px-1 text-xs text-muted-foreground">
        <Info className="size-3.5 shrink-0" aria-hidden="true" />
        A contagem de clientes, ativos e vencidos vem dos clientes reais; créditos e mensalidades do
        revendedor só aparecem quando o endpoint /resellers do Sigma estiver liberado para o seu
        token.
      </p>
    </div>
  )
}
