import { useState, useEffect } from 'react'
import { getAuditLogs } from '@/services/data'
import type { AuditLog } from '@/types/iptv'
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
import { Shield, RefreshCw, Loader2, CheckCircle2, AlertTriangle, XCircle } from 'lucide-react'
import { toast } from 'sonner'

export default function Auditoria() {
  const [logs, setLogs] = useState<AuditLog[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    document.title = 'Trilha de Auditoria | Gestor SaaS IPTV'
    loadLogs()
  }, [])

  async function loadLogs() {
    setLoading(true)
    try {
      const data = await getAuditLogs()
      setLogs(data)
    } catch (err: any) {
      toast.error('Erro ao carregar auditoria: ' + (err?.message || 'Falha'))
    } finally {
      setLoading(false)
    }
  }

  function getResultBadge(result: string) {
    if (result === 'SUCCESS') {
      return (
        <Badge variant="default" className="bg-lime-500 text-black gap-1">
          <CheckCircle2 className="size-3" aria-hidden="true" /> Sucesso
        </Badge>
      )
    }
    if (result === 'WARNING') {
      return (
        <Badge variant="outline" className="border-amber-500 text-amber-600 gap-1">
          <AlertTriangle className="size-3" aria-hidden="true" /> Alerta
        </Badge>
      )
    }
    return (
      <Badge variant="destructive" className="gap-1">
        <XCircle className="size-3" aria-hidden="true" /> Falha
      </Badge>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="gradient-text text-2xl font-bold tracking-tight text-foreground">
            Trilha de Auditoria & Conformidade
          </h1>
          <p className="text-sm text-muted-foreground">
            Registro imutável de todas as ações administrativas, importações, cobranças e renovações
            no Sigma.
          </p>
        </div>
        <Button
          onClick={loadLogs}
          variant="outline"
          size="sm"
          className="gap-2 rounded-xl font-semibold transition-all hover:border-orange-500/50 hover:text-orange-300"
        >
          <RefreshCw className={`size-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Atualizar Logs
        </Button>
      </div>

      <Card className="card-hover stagger-in">
        <CardHeader className="px-6 py-4 border-b">
          <CardTitle className="text-base font-semibold flex items-center gap-2">
            <Shield className="size-4 text-fuchsia-400" aria-hidden="true" />
            Eventos Recentes do Sistema
          </CardTitle>
          <CardDescription className="text-xs">
            Cada ação contém autor, tipo de operação, alvo afetado e resultado retornado.
          </CardDescription>
        </CardHeader>

        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableCaption className="py-2 text-xs">
                Registros de auditoria de operações.
              </TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">Data / Hora</TableHead>
                  <TableHead scope="col">Autor</TableHead>
                  <TableHead scope="col">Ação</TableHead>
                  <TableHead scope="col">Alvo</TableHead>
                  <TableHead scope="col">Detalhes</TableHead>
                  <TableHead scope="col" className="text-right">
                    Resultado
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-12 text-muted-foreground">
                      <Loader2
                        className="size-5 animate-spin mx-auto text-fuchsia-400"
                        aria-hidden="true"
                      />
                    </TableCell>
                  </TableRow>
                ) : logs.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={6}
                      className="text-center py-12 text-muted-foreground text-xs"
                    >
                      Nenhum registro de auditoria gerado ainda.
                    </TableCell>
                  </TableRow>
                ) : (
                  logs.map((log) => (
                    <TableRow key={log.id}>
                      <TableCell className="text-xs text-muted-foreground whitespace-nowrap font-mono">
                        {log.created ? new Date(log.created).toLocaleString('pt-BR') : 'N/A'}
                      </TableCell>
                      <TableCell className="text-xs font-semibold text-foreground">
                        {log.author}
                      </TableCell>
                      <TableCell className="text-xs">
                        <Badge variant="outline" className="font-mono">
                          {log.action}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs font-medium text-foreground">
                        {log.target}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground max-w-xs truncate">
                        {log.details || '-'}
                      </TableCell>
                      <TableCell className="text-right">{getResultBadge(log.result)}</TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
