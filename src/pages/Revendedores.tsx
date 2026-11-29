import { useState, useEffect, useMemo } from 'react'
import { getResellers } from '@/services/data'
import type { Reseller } from '@/types/iptv'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { createInvoice } from '@/services/billing'
import { toast } from 'sonner'
import {
  Network,
  Coins,
  CheckCircle2,
  XCircle,
  FileText,
  RefreshCw,
  Loader2,
  Search,
  Filter,
  DollarSign,
  AlertCircle,
} from 'lucide-react'

export default function Revendedores() {
  const [resellers, setResellers] = useState<Reseller[]>([])
  const [loading, setLoading] = useState(true)

  const [searchTerm, setSearchTerm] = useState('')
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [membershipFilter, setMembershipFilter] = useState('ALL')

  // Modal fatura mensalista
  const [selectedReseller, setSelectedReseller] = useState<Reseller | null>(null)
  const [invoiceOpen, setInvoiceOpen] = useState(false)
  const [invoiceAmount, setInvoiceAmount] = useState('100.00')
  const [invoiceDueDate, setInvoiceDueDate] = useState('')
  const [issuingInvoice, setIssuingInvoice] = useState(false)

  useEffect(() => {
    document.title = 'Revendedores Diretos | Gestor SaaS IPTV'
    loadResellers()

    const onSync = () => loadResellers()
    window.addEventListener('iptv:sync_completed', onSync)
    return () => window.removeEventListener('iptv:sync_completed', onSync)
  }, [])

  async function loadResellers() {
    setLoading(true)
    try {
      const data = await getResellers()
      setResellers(data)
    } catch (err: any) {
      toast.error('Erro ao carregar revendedores: ' + (err?.message || 'Falha'))
    } finally {
      setLoading(false)
    }
  }

  const filteredResellers = useMemo(() => {
    return resellers.filter((r) => {
      const matchSearch =
        r.username.toLowerCase().includes(searchTerm.toLowerCase()) ||
        r.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (r.contact_whatsapp && r.contact_whatsapp.includes(searchTerm))

      const matchStatus = statusFilter === 'ALL' ? true : r.status === statusFilter

      const matchMembership =
        membershipFilter === 'ALL'
          ? true
          : membershipFilter === 'YES'
            ? r.is_membership
            : !r.is_membership

      return matchSearch && matchStatus && matchMembership
    })
  }, [resellers, searchTerm, statusFilter, membershipFilter])

  function handleOpenInvoiceModal(reseller: Reseller) {
    setSelectedReseller(reseller)
    setInvoiceAmount(String(reseller.membership_cost || '100.00'))
    const d = new Date()
    d.setDate(d.getDate() + 5)
    setInvoiceDueDate(d.toISOString().split('T')[0])
    setInvoiceOpen(true)
  }

  async function handleEmitInvoice(e: React.FormEvent) {
    e.preventDefault()
    if (!selectedReseller) return

    setIssuingInvoice(true)
    try {
      const res = await createInvoice({
        target_type: 'reseller',
        target_id: selectedReseller.id,
        amount: parseFloat(invoiceAmount) || 100,
        due_date: invoiceDueDate,
      })

      if (res.success) {
        toast.success(`Fatura de mensalista emitida para revenda ${selectedReseller.username}!`)
        setInvoiceOpen(false)
      } else {
        toast.error('Erro ao emitir fatura: ' + res.message)
      }
    } catch (err: any) {
      toast.error('Falha ao emitir: ' + (err?.message || 'Erro'))
    } finally {
      setIssuingInvoice(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="gradient-text text-2xl font-bold tracking-tight text-foreground">
            Revendedores Diretos da Conta
          </h1>
          <p className="text-sm text-muted-foreground">
            Sub-revendas diretamente ligadas à sua conta principal no Sigma com controle de créditos
            e mensalistas.
          </p>
        </div>
        <Button
          onClick={loadResellers}
          variant="outline"
          size="sm"
          className="gap-2 rounded-xl font-semibold transition-all hover:border-orange-500/50 hover:text-orange-300"
        >
          <RefreshCw className={`size-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Atualizar
        </Button>
      </div>

      {/* Filtros */}
      <Card className="stagger-in">
        <CardContent className="p-4 grid grid-cols-1 sm:grid-cols-3 gap-4">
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
                placeholder="Usuário, nome ou contato…"
                className="pl-9 text-sm"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1">
            <Label className="text-xs">Situação da Conta</Label>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger>
                <SelectValue placeholder="Todos os status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Todos os status</SelectItem>
                <SelectItem value="ACTIVE">Ativo</SelectItem>
                <SelectItem value="BLOCKED">Bloqueado</SelectItem>
                <SelectItem value="INACTIVE">Inativo</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label className="text-xs">Tipo de Cobrança</Label>
            <Select value={membershipFilter} onValueChange={setMembershipFilter}>
              <SelectTrigger>
                <SelectValue placeholder="Todos" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Todos os tipos</SelectItem>
                <SelectItem value="YES">Somente Mensalistas</SelectItem>
                <SelectItem value="NO">Por Créditos</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Tabela de Revendedores */}
      <Card className="card-hover stagger-in" style={{ animationDelay: '80ms' }}>
        <CardHeader className="px-6 py-4 border-b">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-base font-semibold">Sub-Revendas Autorizadas</CardTitle>
              <CardDescription className="text-xs">
                Apenas revendedores diretos autorizados podem ter faturas emitidas pela sua conta.
              </CardDescription>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableCaption className="py-2 text-xs">
                Lista de revendedores diretos importados da API Sigma.
              </TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">Revendedor / Nome</TableHead>
                  <TableHead scope="col">Nível (Role)</TableHead>
                  <TableHead scope="col">Créditos</TableHead>
                  <TableHead scope="col">Mensalista</TableHead>
                  <TableHead scope="col">Situação</TableHead>
                  <TableHead scope="col">Contato</TableHead>
                  <TableHead scope="col" className="text-right">
                    Ação
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-12 text-muted-foreground">
                      <Loader2
                        className="size-6 animate-spin mx-auto mb-2 text-fuchsia-400"
                        aria-hidden="true"
                      />
                      Carregando revendedores…
                    </TableCell>
                  </TableRow>
                ) : filteredResellers.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-12 text-muted-foreground">
                      <Network className="size-8 mx-auto mb-2 opacity-40" aria-hidden="true" />
                      <p className="font-medium text-foreground">
                        Nenhum revendedor direto encontrado
                      </p>
                      <p className="text-xs mt-1">
                        Sincronize com a API Sigma para importar suas sub-revendas diretas.
                      </p>
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredResellers.map((reseller) => (
                    <TableRow key={reseller.id} className="transition-colors hover:bg-muted/50">
                      <TableCell className="font-medium">
                        <div className="flex flex-col">
                          <span className="font-mono text-sm">{reseller.username}</span>
                          <span className="text-xs text-muted-foreground">
                            {reseller.name || 'Sem nome'}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="text-xs capitalize">
                        <Badge variant="outline">{reseller.role || 'reseller'}</Badge>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1.5 font-semibold text-sm">
                          <Coins className="size-4 text-amber-400" aria-hidden="true" />
                          <span>{reseller.credits}</span>
                        </div>
                      </TableCell>
                      <TableCell className="text-xs">
                        {reseller.is_membership ? (
                          <div className="flex flex-col">
                            <span className="font-semibold text-violet-400">
                              {reseller.membership_type === 'PER_ACTIVE_CUSTOMER'
                                ? 'Por Cliente Ativo'
                                : 'Valor Fixo'}
                            </span>
                            <span className="text-[11px] text-muted-foreground">
                              R$ {reseller.membership_cost?.toFixed(2) || '0.00'} / mês
                            </span>
                          </div>
                        ) : (
                          <span className="text-muted-foreground">Não (Apenas Créditos)</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={reseller.status === 'ACTIVE' ? 'default' : 'destructive'}
                          className={reseller.status === 'ACTIVE' ? 'bg-lime-500 text-black' : ''}
                        >
                          {reseller.status === 'ACTIVE' ? 'Ativo' : reseller.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {reseller.contact_whatsapp || reseller.contact_email || 'Não informado'}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-8 gap-1 text-xs text-orange-400 border-orange-500/30 hover:bg-orange-500/10 hover:text-orange-300"
                          onClick={() => handleOpenInvoiceModal(reseller)}
                          aria-label={`Emitir cobrança para o revendedor ${reseller.username}`}
                        >
                          <FileText className="size-3.5" aria-hidden="true" />
                          Cobrar
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* MODAL EMITIR COBRANÇA DE MENSALISTA OU RECARGA */}
      <Dialog open={invoiceOpen} onOpenChange={setInvoiceOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <DollarSign className="size-5 text-fuchsia-400" aria-hidden="true" />
              Emitir Fatura para Revendedor
            </DialogTitle>
            <DialogDescription>
              Gere uma fatura de mensalidade ou créditos para{' '}
              <strong>{selectedReseller?.username}</strong> com QR Code Pix do Mercado Pago.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleEmitInvoice} className="space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="reseller-invoice-amount">Valor da Cobrança (R$)</Label>
              <Input
                id="reseller-invoice-amount"
                type="number"
                step="0.01"
                min="1"
                required
                value={invoiceAmount}
                onChange={(e) => setInvoiceAmount(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="reseller-invoice-due">Data de Vencimento</Label>
              <Input
                id="reseller-invoice-due"
                type="date"
                required
                value={invoiceDueDate}
                onChange={(e) => setInvoiceDueDate(e.target.value)}
              />
            </div>

            <div className="p-3 bg-muted/50 rounded-lg text-xs space-y-1">
              <p className="font-semibold text-foreground">Informações da Mensalista:</p>
              <p className="text-muted-foreground">
                Tipo cadastrado no Sigma:{' '}
                <strong>
                  {selectedReseller?.is_membership
                    ? selectedReseller.membership_type
                    : 'Créditos Avulsos'}
                </strong>
                .
              </p>
            </div>

            <DialogFooter className="pt-2">
              <Button type="submit" disabled={issuingInvoice} className="btn-bold rounded-xl">
                {issuingInvoice ? (
                  <>
                    <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" />
                    Gerando Cobrança Pix…
                  </>
                ) : (
                  'Confirmar Emissão'
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
