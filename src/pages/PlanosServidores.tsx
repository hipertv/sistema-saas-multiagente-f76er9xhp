import { useState, useEffect } from 'react'
import { getPlans, getServers } from '@/services/data'
import type { Plan, Server } from '@/types/iptv'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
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
import { Button } from '@/components/ui/button'
import {
  Server as ServerIcon,
  Package,
  Activity,
  RefreshCw,
  Loader2,
  CheckCircle2,
  ShieldCheck,
} from 'lucide-react'
import { toast } from 'sonner'

export default function PlanosServidores() {
  const [plans, setPlans] = useState<Plan[]>([])
  const [servers, setServers] = useState<Server[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    document.title = 'Planos e Servidores | Gestor SaaS IPTV'
    loadData()

    const onSync = () => loadData()
    window.addEventListener('iptv:sync_completed', onSync)
    return () => window.removeEventListener('iptv:sync_completed', onSync)
  }, [])

  async function loadData() {
    setLoading(true)
    try {
      const [p, s] = await Promise.all([getPlans(), getServers()])
      setPlans(p)
      setServers(s)
    } catch (err: any) {
      toast.error('Erro ao carregar dados: ' + (err?.message || 'Falha'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="gradient-text text-2xl font-bold tracking-tight text-foreground">
            Planos & Servidores
          </h1>
          <p className="text-sm text-muted-foreground">
            Catálogo de pacotes e situação dos servidores importados do painel Sigma (GET /servers).
          </p>
        </div>
        <Button
          onClick={loadData}
          variant="outline"
          size="sm"
          className="gap-2 rounded-xl font-semibold transition-all hover:border-orange-500/50 hover:text-orange-300"
        >
          <RefreshCw className={`size-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Atualizar Dados
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* SERVIDORES */}
        <div className="lg:col-span-1 space-y-4">
          <Card className="card-hover stagger-in">
            <CardHeader className="pb-3 border-b">
              <CardTitle className="text-base flex items-center gap-2">
                <ServerIcon className="size-4 text-cyan-400" aria-hidden="true" />
                Situação dos Servidores
              </CardTitle>
              <CardDescription className="text-xs">
                Monitoramento dos servidores ativos no Sigma.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              {loading ? (
                <div className="p-8 text-center text-muted-foreground">
                  <Loader2
                    className="size-6 animate-spin mx-auto text-cyan-400"
                    aria-hidden="true"
                  />
                </div>
              ) : servers.length === 0 ? (
                <div className="p-8 text-center text-muted-foreground text-xs">
                  Nenhum servidor importado. Sincronize com a API Sigma.
                </div>
              ) : (
                <div className="divide-y">
                  {servers.map((srv) => (
                    <div key={srv.id} className="p-4 flex items-center justify-between">
                      <div className="space-y-0.5">
                        <p className="font-semibold text-sm text-foreground">{srv.name}</p>
                        <p className="text-xs text-muted-foreground font-mono">
                          ID: {srv.sigma_id || srv.id}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge
                          variant="default"
                          className="bg-cyan-500 text-black gap-1 text-[11px]"
                        >
                          <Activity className="size-3" aria-hidden="true" />
                          Online
                        </Badge>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* PLANOS / PACOTES */}
        <div className="lg:col-span-2 space-y-4">
          <Card className="card-hover stagger-in" style={{ animationDelay: '80ms' }}>
            <CardHeader className="pb-3 border-b">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-base flex items-center gap-2">
                    <Package className="size-4 text-orange-400" aria-hidden="true" />
                    Catálogo de Pacotes & Preços
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Pacotes usados na criação, migração e renovação (POST /user-renew).
                  </CardDescription>
                </div>
                <Badge variant="outline">{plans.length} pacotes ativos</Badge>
              </div>
            </CardHeader>

            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <Table>
                  <TableCaption className="py-2 text-xs">
                    Pacotes de canais e serviços vinculados aos servidores.
                  </TableCaption>
                  <TableHeader>
                    <TableRow>
                      <TableHead scope="col">Nome do Pacote</TableHead>
                      <TableHead scope="col">Servidor</TableHead>
                      <TableHead scope="col">Preço / Exibição</TableHead>
                      <TableHead scope="col">Package ID (Sigma)</TableHead>
                      <TableHead scope="col" className="text-right">
                        Situação
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {loading ? (
                      <TableRow>
                        <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">
                          <Loader2
                            className="size-6 animate-spin mx-auto text-orange-400"
                            aria-hidden="true"
                          />
                        </TableCell>
                      </TableRow>
                    ) : plans.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={5}
                          className="text-center py-8 text-muted-foreground text-xs"
                        >
                          Nenhum plano cadastrado. Execute a sincronização nas Configurações.
                        </TableCell>
                      </TableRow>
                    ) : (
                      plans.map((plan) => (
                        <TableRow key={plan.id} className="transition-colors hover:bg-muted/50">
                          <TableCell className="font-semibold text-sm">{plan.name}</TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {plan.server_name || 'Servidor Geral'}
                          </TableCell>
                          <TableCell>
                            <span className="font-semibold text-sm text-foreground">
                              {plan.plan_price_raw || `R$ ${plan.price?.toFixed(2)}`}
                            </span>
                          </TableCell>
                          <TableCell className="font-mono text-xs text-muted-foreground">
                            {plan.sigma_id || 'N/A'}
                          </TableCell>
                          <TableCell className="text-right">
                            <Badge
                              variant="outline"
                              className="text-lime-400 border-lime-500/40 bg-lime-500/10"
                            >
                              Disponível
                            </Badge>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
