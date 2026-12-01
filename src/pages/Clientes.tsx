import { useState, useEffect, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { getClients } from '@/services/data'
import { isQuickFilter, matchesQuickFilter } from '@/lib/dashboardMetrics'
import type { Client } from '@/types/iptv'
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
import {
  createSigmaClient,
  updateSigmaClient,
  deleteSigmaClient,
  type CreateSigmaClientPayload,
  type UpdateSigmaClientPayload,
} from '@/services/sigmaCrud'
import { getPlans } from '@/services/data'
import { toast } from 'sonner'
import type { Plan } from '@/types/iptv'
import {
  Search,
  Filter,
  Users,
  Tv,
  Calendar,
  Layers,
  FileText,
  AlertCircle,
  Eye,
  RefreshCw,
  Loader2,
  Clock,
  CheckCircle,
  XCircle,
  ShieldCheck,
  Send,
  Pencil,
  Trash2,
  UserPlus,
} from 'lucide-react'

interface ClientFormState {
  username: string
  password: string
  name: string
  email: string
  whatsapp: string
  notes: string
  plan_id: string
  server_id: string
  connections: string
  is_trial: boolean
}

const EMPTY_CLIENT_FORM: ClientFormState = {
  username: '',
  password: '',
  name: '',
  email: '',
  whatsapp: '',
  notes: '',
  plan_id: '',
  server_id: '',
  connections: '1',
  is_trial: false,
}

export default function Clientes() {
  const [clients, setClients] = useState<Client[]>([])
  const [loading, setLoading] = useState(true)

  // Filtros
  const [searchTerm, setSearchTerm] = useState('')
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [serverFilter, setServerFilter] = useState('ALL')

  // Filtro rápido vindo dos tiles do dashboard (?filtro=conexoes | vence-hoje | vence-5d)
  const [searchParams] = useSearchParams()
  const quickParam = searchParams.get('filtro')
  const quickFilter = isQuickFilter(quickParam) ? quickParam : null

  // Modal detalhe
  const [selectedClient, setSelectedClient] = useState<Client | null>(null)
  const [detailOpen, setDetailOpen] = useState(false)

  // Modal emitir fatura
  const [invoiceOpen, setInvoiceOpen] = useState(false)
  const [invoiceAmount, setInvoiceAmount] = useState('25.00')
  const [invoiceDueDate, setInvoiceDueDate] = useState('')
  const [issuingInvoice, setIssuingInvoice] = useState(false)

  // Gestão (CRUD) na API Sigma
  const [plans, setPlans] = useState<Plan[]>([])
  const [formOpen, setFormOpen] = useState(false)
  const [editingClient, setEditingClient] = useState<Client | null>(null)
  const [form, setForm] = useState<ClientFormState>(EMPTY_CLIENT_FORM)
  const [savingClient, setSavingClient] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deletingClient, setDeletingClient] = useState(false)

  useEffect(() => {
    document.title = 'Clientes Importados | Gestor SaaS IPTV'
    loadClients()
    loadPlans()

    const onSync = () => loadClients()
    window.addEventListener('iptv:sync_completed', onSync)
    return () => window.removeEventListener('iptv:sync_completed', onSync)
  }, [])

  async function loadPlans() {
    try {
      setPlans(await getPlans())
    } catch {
      // Sem planos, o seletor do formulário fica vazio — cadastro segue possível via texto livre
    }
  }

  async function loadClients() {
    setLoading(true)
    try {
      const data = await getClients()
      setClients(data)
    } catch (err: any) {
      toast.error('Erro ao carregar clientes: ' + (err?.message || 'Falha ao buscar'))
    } finally {
      setLoading(false)
    }
  }

  // Lista de servidores únicos para o filtro
  const uniqueServers = useMemo(() => {
    const s = new Set<string>()
    clients.forEach((c) => {
      if (c.server_name) s.add(c.server_name)
    })
    return Array.from(s)
  }, [clients])

  // Filtragem
  const filteredClients = useMemo(() => {
    return clients.filter((c) => {
      const matchSearch =
        c.username.toLowerCase().includes(searchTerm.toLowerCase()) ||
        c.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (c.whatsapp && c.whatsapp.includes(searchTerm)) ||
        (c.reseller_username &&
          c.reseller_username.toLowerCase().includes(searchTerm.toLowerCase()))

      const matchStatus =
        statusFilter === 'ALL'
          ? true
          : statusFilter === 'EXPIRED'
            ? c.status === 'EXPIRED'
            : statusFilter === 'TRIAL'
              ? c.is_trial || c.status === 'TRIAL'
              : c.status === statusFilter

      const matchServer = serverFilter === 'ALL' ? true : c.server_name === serverFilter

      const matchQuick = quickFilter ? matchesQuickFilter(c, quickFilter) : true

      return matchSearch && matchStatus && matchServer && matchQuick
    })
  }, [clients, searchTerm, statusFilter, serverFilter, quickFilter])

  function handleOpenInvoiceModal(client: Client) {
    setSelectedClient(client)
    setInvoiceAmount(String(client.plan_price || '25.00'))
    // Vencimento padrão: hoje + 3 dias
    const d = new Date()
    d.setDate(d.getDate() + 3)
    setInvoiceDueDate(d.toISOString().split('T')[0])
    setInvoiceOpen(true)
  }

  async function handleEmitInvoice(e: React.FormEvent) {
    e.preventDefault()
    if (!selectedClient) return

    setIssuingInvoice(true)
    try {
      const res = await createInvoice({
        target_type: 'client',
        target_id: selectedClient.id,
        amount: parseFloat(invoiceAmount) || 25,
        due_date: invoiceDueDate,
        plan_id: selectedClient.plan_id,
        plan_name: selectedClient.plan_name,
      })

      if (res.success) {
        toast.success(`Fatura emitida para ${selectedClient.username}! Veja na tela de Cobranças.`)
        setInvoiceOpen(false)
      } else {
        toast.error('Erro ao emitir: ' + res.message)
      }
    } catch (err: any) {
      toast.error('Erro ao emitir fatura: ' + (err?.message || 'Falha de comunicação'))
    } finally {
      setIssuingInvoice(false)
    }
  }

  // ---------- Gestão (CRUD) na API Sigma ----------
  function openCreateForm() {
    setEditingClient(null)
    setForm({ ...EMPTY_CLIENT_FORM })
    setFormOpen(true)
  }

  function openEditForm(c: Client) {
    setEditingClient(c)
    setForm({
      username: c.username || '',
      password: '',
      name: c.name || '',
      email: c.email || '',
      whatsapp: c.whatsapp || '',
      notes: c.notes || '',
      plan_id: c.plan_id || '',
      server_id: c.server_id || '',
      connections: c.connections ? String(c.connections) : '1',
      is_trial: c.is_trial || false,
    })
    setFormOpen(true)
  }

  function openDeleteDialog(c: Client) {
    setEditingClient(c)
    setDeleteOpen(true)
  }

  function closeForm() {
    setFormOpen(false)
    setSavingClient(false)
  }

  async function handleSaveClient(e: React.FormEvent) {
    e.preventDefault()
    setSavingClient(true)
    try {
      if (editingClient) {
        const payload: UpdateSigmaClientPayload = {
          id: editingClient.id,
          username: form.username,
          name: form.name,
          password: form.password || undefined,
          email: form.email,
          whatsapp: form.whatsapp,
          notes: form.notes,
          plan_id: form.plan_id || undefined,
          server_id: form.server_id || undefined,
          connections: form.connections ? Number(form.connections) : undefined,
          is_trial: form.is_trial,
        }
        const res = await updateSigmaClient(payload)
        if (res.success) {
          toast.success(`Cliente ${res.client?.username || form.username} atualizado no Sigma!`)
          setFormOpen(false)
          await loadClients()
        } else {
          toast.error('Erro do Sigma: ' + (res.message || 'Falha desconhecida'))
        }
      } else {
        const payload: CreateSigmaClientPayload = {
          username: form.username,
          password: form.password,
          name: form.name,
          email: form.email,
          whatsapp: form.whatsapp,
          notes: form.notes,
          plan_id: form.plan_id || undefined,
          server_id: form.server_id || undefined,
          connections: form.connections ? Number(form.connections) : undefined,
          is_trial: form.is_trial,
        }
        const res = await createSigmaClient(payload)
        if (res.success) {
          toast.success(`Cliente ${res.client?.username || form.username} criado no Sigma!`)
          setFormOpen(false)
          await loadClients()
        } else {
          toast.error('Erro do Sigma: ' + (res.message || 'Falha desconhecida'))
        }
      }
    } catch (err: any) {
      toast.error('Erro de comunicação: ' + (err?.message || 'Falha ao falar com o servidor'))
    } finally {
      setSavingClient(false)
    }
  }

  async function handleDeleteClient() {
    if (!editingClient) return
    setDeletingClient(true)
    try {
      const res = await deleteSigmaClient(editingClient.id)
      if (res.success) {
        toast.success(`Cliente ${editingClient.username} excluído no Sigma!`)
        setDeleteOpen(false)
        setEditingClient(null)
        await loadClients()
      } else {
        toast.error('Erro do Sigma: ' + (res.message || 'Falha desconhecida'))
      }
    } catch (err: any) {
      toast.error('Erro de comunicação: ' + (err?.message || 'Falha ao falar com o servidor'))
    } finally {
      setDeletingClient(false)
    }
  }

  function getStatusBadge(status: string, isTrial: boolean) {
    if (isTrial || status === 'TRIAL') {
      return (
        <Badge variant="outline" className="border-cyan-500/40 bg-cyan-500/10 text-cyan-400">
          Teste
        </Badge>
      )
    }
    if (status === 'ACTIVE') {
      return (
        <Badge variant="default" className="bg-lime-500 text-black">
          Ativo
        </Badge>
      )
    }
    if (status === 'EXPIRED') {
      return <Badge variant="destructive">Vencido</Badge>
    }
    if (status === 'BLOCKED') {
      return (
        <Badge variant="outline" className="border-destructive text-destructive">
          Bloqueado
        </Badge>
      )
    }
    return <Badge variant="secondary">{status}</Badge>
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="gradient-text text-2xl font-bold tracking-tight text-foreground">
            Clientes da Árvore Direta
          </h1>
          <p className="text-sm text-muted-foreground">
            Clientes importados do Sigma ligados à conta principal ou a revendedores diretos
            autorizados.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            onClick={loadClients}
            variant="outline"
            size="sm"
            className="gap-2 rounded-xl font-semibold transition-all hover:border-orange-500/50 hover:text-orange-300"
          >
            <RefreshCw className={`size-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Atualizar Lista
          </Button>
          <Button
            onClick={openCreateForm}
            size="sm"
            className="gap-2 rounded-xl bg-amber-500 font-semibold text-black shadow-[0_0_20px_rgba(245,158,11,0.25)] hover:bg-amber-400"
          >
            <UserPlus className="size-4" aria-hidden="true" />
            Novo Cliente
          </Button>
        </div>
      </div>

      {/* Barra de Filtros e Busca */}
      <Card className="stagger-in">
        <CardContent className="p-4 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="space-y-1">
            <Label htmlFor="search-input" className="text-xs">
              Buscar por Usuário / Nome / WhatsApp
            </Label>
            <div className="relative">
              <Search
                className="absolute left-3 top-2.5 size-4 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                id="search-input"
                placeholder="Filtrar clientes…"
>>>>>>>
                className="pl-9 text-sm"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1">
            <Label className="text-xs">Situação do Cliente</Label>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger>
                <SelectValue placeholder="Todos os status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Todos os status</SelectItem>
                <SelectItem value="ACTIVE">Ativos</SelectItem>
                <SelectItem value="EXPIRED">Vencidos</SelectItem>
                <SelectItem value="TRIAL">Testes</SelectItem>
                <SelectItem value="BLOCKED">Bloqueados</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label className="text-xs">Servidor</Label>
            <Select value={serverFilter} onValueChange={setServerFilter}>
              <SelectTrigger>
                <SelectValue placeholder="Todos os servidores" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Todos os servidores</SelectItem>
                {uniqueServers.map((srv) => (
                  <SelectItem key={srv} value={srv}>
                    {srv}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Tabela de Clientes */}
      <Card className="card-hover stagger-in" style={{ animationDelay: '80ms' }}>
        <CardHeader className="px-6 py-4 border-b">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-base font-semibold">Lista de Clientes</CardTitle>
              <CardDescription className="text-xs">
                Exibindo {filteredClients.length} de {clients.length} clientes encontrados.
              </CardDescription>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableCaption className="py-2 text-xs">
                Lista de clientes importados do painel Sigma.
              </TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">Usuário / Nome</TableHead>
                  <TableHead scope="col">Plano / Servidor</TableHead>
                  <TableHead scope="col">Vencimento</TableHead>
                  <TableHead scope="col">Conexões</TableHead>
                  <TableHead scope="col">Situação</TableHead>
                  <TableHead scope="col">Revenda Dona</TableHead>
                  <TableHead scope="col" className="text-right">
                    Ações
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-12 text-muted-foreground">
                      <Loader2
                        className="size-6 animate-spin mx-auto mb-2 text-lime-400"
                        aria-hidden="true"
                      />
                      Carregando clientes…
                    </TableCell>
                  </TableRow>
                ) : filteredClients.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-12 text-muted-foreground">
                      <Users className="size-8 mx-auto mb-2 opacity-40" aria-hidden="true" />
                      <p className="font-medium text-foreground">Nenhum cliente encontrado</p>
                      <p className="text-xs mt-1">
                        Sincronize sua conta com a API Sigma em Configurações para carregar clientes
                        autorizados.
                      </p>
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredClients.map((client) => (
                    <TableRow key={client.id} className="transition-colors hover:bg-muted/50">
                      <TableCell className="font-medium">
                        <div className="flex flex-col">
                          <span className="font-mono text-sm">{client.username}</span>
                          <span className="text-xs text-muted-foreground">
                            {client.name || 'Sem nome'}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col text-xs">
                          <span className="font-semibold text-foreground">
                            {client.plan_name || 'Plano Padrão'}
                          </span>
                          <span className="text-muted-foreground">
                            {client.server_name || 'Servidor'}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="text-xs whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <Calendar className="size-3 text-muted-foreground" aria-hidden="true" />
                          <span>{client.expires_at || 'Indefinido'}</span>
                        </div>
                      </TableCell>
                      <TableCell className="text-xs">
                        <span className="font-semibold">{client.connections || 1}</span> tela(s)
                      </TableCell>
                      <TableCell>{getStatusBadge(client.status, client.is_trial)}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {client.reseller_username || 'Conta Principal'}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 gap-1 text-xs"
                            onClick={() => {
                              setSelectedClient(client)
                              setDetailOpen(true)
                            }}
                            aria-label={`Ver detalhes de ${client.username}`}
                          >
                            <Eye className="size-3.5" aria-hidden="true" />
                            Detalhes
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-8 gap-1 text-xs text-orange-400 border-orange-500/30 hover:bg-orange-500/10 hover:text-orange-300"
                            onClick={() => handleOpenInvoiceModal(client)}
                            aria-label={`Emitir cobrança de renovação para ${client.username}`}
                          >
                            <FileText className="size-3.5" aria-hidden="true" />
                            Cobrar
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-8 w-8 p-0"
                            onClick={() => openEditForm(client)}
                            aria-label={`Editar ${client.username}`}
                          >
                            <Pencil className="size-3.5" aria-hidden="true" />
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-8 w-8 p-0 text-rose-400 border-rose-500/30 hover:bg-rose-500/10 hover:text-rose-300"
                            onClick={() => openDeleteDialog(client)}
                            aria-label={`Excluir ${client.username}`}
                          >
                            <Trash2 className="size-3.5" aria-hidden="true" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* MODAL DETALHE DO CLIENTE */}
      <Dialog open={detailOpen} onOpenChange={setDetailOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Tv className="size-5 text-fuchsia-400" aria-hidden="true" />
              Detalhes do Cliente: {selectedClient?.username}
            </DialogTitle>
            <DialogDescription>
              Informações completas do cliente espelhadas da API Sigma.
            </DialogDescription>
          </DialogHeader>

          {selectedClient && (
            <div className="space-y-4 py-2 text-sm">
              <div className="grid grid-cols-2 gap-3 p-3 bg-muted/40 rounded-lg">
                <div>
                  <span className="text-xs text-muted-foreground block">Nome do Cliente</span>
                  <span className="font-semibold">{selectedClient.name || 'Não informado'}</span>
                </div>
                <div>
                  <span className="text-xs text-muted-foreground block">Status</span>
                  <span className="inline-block mt-0.5">
                    {getStatusBadge(selectedClient.status, selectedClient.is_trial)}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-muted-foreground block">Plano / Pacote</span>
                  <span className="font-medium">{selectedClient.plan_name}</span>
                </div>
                <div>
                  <span className="text-xs text-muted-foreground block">Servidor Atual</span>
                  <span className="font-medium">{selectedClient.server_name}</span>
                </div>
                <div>
                  <span className="text-xs text-muted-foreground block">Data de Vencimento</span>
                  <span className="font-mono text-xs">{selectedClient.expires_at || 'N/A'}</span>
                </div>
                <div>
                  <span className="text-xs text-muted-foreground block">Conexões Simultâneas</span>
                  <span className="font-semibold">{selectedClient.connections} conexão(ões)</span>
                </div>
              </div>

              <div className="space-y-2 border-t pt-2">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Contatos Autorizados
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <div>
                    <span className="text-muted-foreground block">WhatsApp:</span>
                    <span className="font-mono">{selectedClient.whatsapp || 'Não cadastrado'}</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block">E-mail:</span>
                    <span className="truncate block">
                      {selectedClient.email || 'Não cadastrado'}
                    </span>
                  </div>
                </div>
              </div>

              {selectedClient.notes && (
                <div className="space-y-1 border-t pt-2">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    Observações
                  </p>
                  <p className="text-xs bg-muted p-2 rounded">{selectedClient.notes}</p>
                </div>
              )}
            </div>
          )}

          <DialogFooter className="flex gap-2 sm:justify-between">
            <Button variant="outline" onClick={() => setDetailOpen(false)}>
              Fechar
            </Button>
            {selectedClient && (
              <Button
                onClick={() => {
                  setDetailOpen(false)
                  handleOpenInvoiceModal(selectedClient)
                }}
                className="btn-bold gap-2 rounded-xl"
              >
                <FileText className="size-4" aria-hidden="true" />
                Emitir Fatura de Renovação
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL EMITIR FATURA */}
      <Dialog open={invoiceOpen} onOpenChange={setInvoiceOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileText className="size-5 text-orange-400" aria-hidden="true" />
              Emitir Fatura de Renovação
            </DialogTitle>
            <DialogDescription>
              Crie uma fatura para o cliente <strong>{selectedClient?.username}</strong>. Se as
              credenciais do Mercado Pago estiverem cadastradas, o Pix QR Code será gerado
              automaticamente.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleEmitInvoice} className="space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="invoice-amount">Valor da Renovação (R$)</Label>
              <Input
                id="invoice-amount"
                type="number"
                step="0.01"
                min="1"
                required
                value={invoiceAmount}
                onChange={(e) => setInvoiceAmount(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="invoice-due">Data de Vencimento da Fatura</Label>
              <Input
                id="invoice-due"
                type="date"
                required
                value={invoiceDueDate}
                onChange={(e) => setInvoiceDueDate(e.target.value)}
              />
            </div>

            <div className="p-3 bg-muted/50 rounded-lg text-xs space-y-1">
              <p className="font-semibold text-foreground">Regra de Segurança de Árvore:</p>
              <p className="text-muted-foreground">
                O cliente está vinculado à revenda:{' '}
                <strong>{selectedClient?.reseller_username || 'Conta Principal'}</strong>. A
                cobrança é autorizada apenas para contas diretas.
              </p>
            </div>

            <DialogFooter className="pt-2">
              <Button type="submit" disabled={issuingInvoice} className="btn-bold rounded-xl">
                {issuingInvoice ? (
                  <>
                    <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" />
                    Gerando Pix…
                  </>
                ) : (
                  'Confirmar e Emitir Fatura'
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL CRIAR / EDITAR CLIENTE (API Sigma) */}
      <Dialog open={formOpen} onOpenChange={(open) => (open ? setFormOpen(true) : closeForm())}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {editingClient ? (
                <>
                  <Pencil className="size-5 text-amber-400" aria-hidden="true" />
                  Editar Cliente: {editingClient.username}
                </>
              ) : (
                <>
                  <UserPlus className="size-5 text-amber-400" aria-hidden="true" />
                  Criar Novo Cliente no Sigma
                </>
              )}
            </DialogTitle>
            <DialogDescription>
              {editingClient
                ? 'As alterações são aplicadas direto na API do painel Sigma e depois espelhadas localmente.'
                : 'O cliente será criado na API do painel Sigma e em seguida espelhado na base local.'}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveClient} className="space-y-4 py-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="client-username">Usuário *</Label>
                <Input
                  id="client-username"
                  required
                  autoComplete="off"
                  value={form.username}
                  onChange={(e) => setForm({ ...form, username: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="client-password">
                  {editingClient ? 'Nova Senha (opcional)' : 'Senha *'}
                </Label>
                <Input
                  id="client-password"
                  type="password"
                  required={!editingClient}
                  autoComplete={editingClient ? 'new-password' : 'new-password'}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="client-name">Nome</Label>
                <Input
                  id="client-name"
                  autoComplete="off"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="client-whatsapp">WhatsApp</Label>
                <Input
                  id="client-whatsapp"
                  type="tel"
                  autoComplete="off"
                  placeholder="5511999999999"
                  value={form.whatsapp}
                  onChange={(e) => setForm({ ...form, whatsapp: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="client-email">E-mail</Label>
                <Input
                  id="client-email"
                  type="email"
                  autoComplete="off"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="client-connections">Conexões Simultâneas</Label>
                <Input
                  id="client-connections"
                  type="number"
                  min="1"
                  inputMode="numeric"
                  value={form.connections}
                  onChange={(e) => setForm({ ...form, connections: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="client-plan">Plano</Label>
                <Select
                  value={form.plan_id || 'NONE'}
                  onValueChange={(v) => setForm({ ...form, plan_id: v === 'NONE' ? '' : v })}
                >
                  <SelectTrigger id="client-plan">
                    <SelectValue placeholder="Sem plano" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE">Sem plano</SelectItem>
                    {plans.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="client-notes">Observações</Label>
                <Input
                  id="client-notes"
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                />
              </div>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="client-trial"
                className="size-4 accent-amber-500"
                checked={form.is_trial}
                onChange={(e) => setForm({ ...form, is_trial: e.target.checked })}
              />
              <Label htmlFor="client-trial" className="cursor-pointer text-xs">
                Criar como teste (trial)
              </Label>
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={closeForm}
                disabled={savingClient}
                className="rounded-xl"
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={savingClient} className="btn-bold rounded-xl">
                {savingClient ? (
                  <>
                    <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" />
                    Salvando…
                  </>
                ) : editingClient ? (
                  'Salvar Alterações'
                ) : (
                  'Criar no Sigma'
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL CONFIRMAR EXCLUSÃO */}
      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Trash2 className="size-5 text-rose-400" aria-hidden="true" />
              Excluir Cliente
            </DialogTitle>
            <DialogDescription>
              Tem certeza que deseja excluir{' '}
              <strong className="font-mono">{editingClient?.username}</strong>? Esta ação chama a
              exclusão na API do painel Sigma e remove o registro local — não dá para desfazer.
            </DialogDescription>
          </DialogHeader>

          <DialogFooter className="pt-2">
            <Button
              variant="outline"
              onClick={() => setDeleteOpen(false)}
              disabled={deletingClient}
              className="rounded-xl"
            >
              Cancelar
            </Button>
            <Button
              variant="destructive"
              onClick={handleDeleteClient}
              disabled={deletingClient}
              className="rounded-xl"
            >
              {deletingClient ? (
                <>
                  <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" />
                  Excluindo…
                </>
              ) : (
                'Excluir no Sigma'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
