import { useState, useEffect } from 'react'
import {
  getSettings,
  saveSettings,
  testSigmaConnection,
  triggerSigmaSync,
  markDemoDataAsExample,
} from '@/services/sigma'
import type { Settings } from '@/types/iptv'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  CardFooter,
} from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { toast } from 'sonner'
import { PageHeader } from '@/components/PageHeader'
import {
  Server,
  Key,
  CreditCard,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  ExternalLink,
  ShieldAlert,
  Loader2,
  Clock,
} from 'lucide-react'
import { BillingTemplatesEditor } from '@/components/billing/BillingTemplatesEditor'

export default function Configuracoes() {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<{
    success: boolean
    message: string
    details?: any
  } | null>(null)

  const [syncing, setSyncing] = useState(false)
  const [marking, setMarking] = useState(false)
  const [syncResult, setSyncResult] = useState<{
    success: boolean
    message: string
    stats?: any
  } | null>(null)

  // Form states
  const [sigmaApiUrl, setSigmaApiUrl] = useState('https://apiiptv.quickgestor.com/api')
  const [sigmaApiKey, setSigmaApiKey] = useState('')
  const [sigmaAuthMode, setSigmaAuthMode] = useState<'token' | 'credentials'>('token')
  const [sigmaPanelToken, setSigmaPanelToken] = useState('')
  const [sigmaDomain, setSigmaDomain] = useState('')
  const [sigmaMasterUser, setSigmaMasterUser] = useState('admin_master')
  const [sigmaPassword, setSigmaPassword] = useState('')
  const [mpAccessToken, setMpAccessToken] = useState('')
  const [mpPublicKey, setMpPublicKey] = useState('')
  const [autoSyncEnabled, setAutoSyncEnabled] = useState(true)
  const [autoSyncInterval, setAutoSyncInterval] = useState('15')

  useEffect(() => {
    document.title = 'Configurações de Integração | Gestor SaaS IPTV'
    loadData()
  }, [])

  async function loadData() {
    setLoading(true)
    const data = await getSettings()
    if (data) {
      setSettings(data)
      setSigmaApiUrl(data.sigma_api_url || 'https://apiiptv.quickgestor.com/api')
      setSigmaApiKey(data.sigma_api_key || '')
      setSigmaAuthMode(data.sigma_auth_mode || 'token')
      setSigmaPanelToken(data.sigma_panel_token || '')
      setSigmaDomain(data.sigma_domain || '')
      setSigmaMasterUser(data.sigma_master_user || 'admin_master')
      setSigmaPassword(data.sigma_password || '')
      setMpAccessToken(data.mp_access_token || '')
      setMpPublicKey(data.mp_public_key || '')
      setAutoSyncEnabled(data.auto_sync_enabled !== false)
      const iv = String(data.auto_sync_interval_minutes || 15)
      setAutoSyncInterval(['1', '5', '15', '30', '60'].includes(iv) ? iv : '15')
    }
    setLoading(false)
  }

  function buildSavePayload(overrides?: {
    auto_sync_enabled?: boolean
    auto_sync_interval_minutes?: number
  }) {
    return {
      sigma_api_url: sigmaApiUrl,
      sigma_api_key: sigmaApiKey,
      sigma_auth_mode: sigmaAuthMode,
      sigma_panel_token: sigmaPanelToken,
      sigma_domain: sigmaDomain,
      sigma_master_user: sigmaMasterUser,
      sigma_password: sigmaPassword,
      mp_access_token: mpAccessToken,
      mp_public_key: mpPublicKey,
      auto_sync_enabled: overrides?.auto_sync_enabled ?? autoSyncEnabled,
      auto_sync_interval_minutes:
        overrides?.auto_sync_interval_minutes ?? (parseInt(autoSyncInterval, 10) || 15),
    }
  }

  async function handleSaveSettings(e?: React.FormEvent) {
    if (e) e.preventDefault()
    setSaving(true)
    try {
      const updated = await saveSettings(settings?.id || '', buildSavePayload())
      setSettings(updated)
      toast.success('Configurações salvas com sucesso!')
    } catch (err: any) {
      toast.error('Erro ao salvar configurações: ' + (err?.message || 'Falha na persistência'))
    } finally {
      setSaving(false)
    }
  }

  // Persiste imediatamente a chave e o intervalo da sincronização automática,
  // sem depender do usuário clicar em "Salvar".
  async function persistAutoSync(nextEnabled: boolean, nextInterval: string) {
    setAutoSyncEnabled(nextEnabled)
    setAutoSyncInterval(nextInterval)
    setSaving(true)
    try {
      const updated = await saveSettings(
        settings?.id || '',
        buildSavePayload({
          auto_sync_enabled: nextEnabled,
          auto_sync_interval_minutes: parseInt(nextInterval, 10) || 15,
        }),
      )
      setSettings(updated)
      toast.success(
        `Sincronização automática ${nextEnabled ? 'ativada' : 'desativada'} (intervalo de ${nextInterval} min).`,
      )
    } catch (err: any) {
      toast.error('Erro ao salvar a sincronização automática: ' + (err?.message || 'Falha'))
    } finally {
      setSaving(false)
    }
  }

  async function handleTestConnection() {
    setTesting(true)
    setTestResult(null)

    try {
      const res = await testSigmaConnection({
        sigma_api_url: sigmaApiUrl,
        sigma_api_key: sigmaApiKey,
        sigma_auth_mode: sigmaAuthMode,
        sigma_panel_token: sigmaPanelToken,
        sigma_domain: sigmaDomain,
        sigma_master_user: sigmaMasterUser,
        sigma_password: sigmaPassword,
      })

      setTestResult({
        success: res.success,
        message:
          (res.statusCode ? 'HTTP ' + res.statusCode + ' — ' : '') +
          (res.message || (res.success ? 'Conexão OK' : 'Falha na conexão')),
        details: res.data,
      })

      if (res.success) {
        toast.success('Conexão com a Sigma API estabelecida com sucesso!')
      } else {
        toast.error('Falha no teste: ' + res.message)
      }
    } catch (err: any) {
      setTestResult({
        success: false,
        message: 'Erro ao enviar requisição de teste: ' + (err?.message || 'Falha de rede'),
      })
      toast.error('Erro na verificação de conexão.')
    } finally {
      setTesting(false)
    }
  }

  async function handleManualSync() {
    setSyncing(true)
    setSyncResult(null)

    // Primeiro salva as configurações atuais
    await handleSaveSettings()

    try {
      const res = await triggerSigmaSync()
      setSyncResult({
        success: res.success,
        message: res.message,
        stats: res.stats,
      })

      if (res.success && res.stats?.errors?.length > 0) {
        toast.warning('Sincronização concluída com avisos: ' + res.stats.errors[0])
      } else if (res.success) {
        toast.success('Sincronização de clientes e revendas concluída!')
      } else {
        toast.error('Erro na sincronização: ' + res.message)
      }
      loadData()
    } catch (err: any) {
      const apiMessage =
        err?.response?.message ||
        err?.response?.data?.message ||
        err?.message ||
        'Falha de comunicação'
      setSyncResult({
        success: false,
        message: 'Erro ao executar sincronização: ' + apiMessage,
      })
      toast.error('Não foi possível sincronizar os dados: ' + apiMessage)
    } finally {
      setSyncing(false)
    }
  }

  async function handleMarkExampleData() {
    setMarking(true)
    try {
      const res = await markDemoDataAsExample()
      toast.success(res.message || 'Dados de exemplo marcados com o prefixo [EXEMPLO].')
      loadData()
    } catch (err: any) {
      toast.error(
        'Erro ao marcar dados de exemplo: ' +
          (err?.response?.message || err?.message || 'Falha de comunicação'),
      )
    } finally {
      setMarking(false)
    }
  }

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="size-8 animate-spin text-orange-400" aria-hidden="true" />
        <span className="sr-only">Carregando configurações…</span>
      </div>
    )
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <PageHeader
        eyebrow="Sistema"
        title="Configurações"
        description="Conecte sua conta do painel Sigma e credenciais Mercado Pago para faturamento Pix."
        actions={
          <Button
            onClick={() => handleSaveSettings()}
            disabled={saving}
            className="btn-bold gap-2 rounded-xl"
          >
            {saving ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                Salvando…
              </>
            ) : (
              'Salvar'
            )}
          </Button>
        }
      />

      <Tabs defaultValue="sigma" className="space-y-4">
        <TabsList className="grid w-full grid-cols-3 max-w-md">
          <TabsTrigger value="sigma" className="gap-2">
            <Server className="size-4" aria-hidden="true" />
            Painel Sigma
          </TabsTrigger>
          <TabsTrigger value="mercadopago" className="gap-2">
            <CreditCard className="size-4" aria-hidden="true" />
            Mercado Pago
          </TabsTrigger>
          <TabsTrigger value="sync" className="gap-2">
            <RefreshCw className="size-4" aria-hidden="true" />
            Sincronização
          </TabsTrigger>
        </TabsList>

        {/* ABA SIGMA */}
        <TabsContent value="sigma" className="space-y-4">
          <Card className="stagger-in">
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-lg flex items-center gap-2">
                    <Key className="size-5 text-fuchsia-400" aria-hidden="true" />
                    Conexão Oficial com API Sigma
                  </CardTitle>
                  <CardDescription>
                    Insira sua x-api-key e o identificador do seu painel (token do painel ou dados
                    diretos).
                  </CardDescription>
                </div>
                <Badge variant={settings?.sigma_api_key ? 'default' : 'secondary'}>
                  {settings?.sigma_api_key ? 'Configurado' : 'Não Configurado'}
                </Badge>
              </div>
            </CardHeader>

            <form onSubmit={handleSaveSettings} noValidate>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="sigma_api_url">URL Base da API Sigma</Label>
                  <Input
                    id="sigma_api_url"
                    value={sigmaApiUrl}
                    onChange={(e) => setSigmaApiUrl(e.target.value)}
                    placeholder="https://apiiptv.quickgestor.com/api"
                  />
                  <p className="text-xs text-muted-foreground">
                    Endpoint REST da API Sigma da sua conta. A URL configurada aqui é sempre
                    respeitada (ex.: https://atualiza.sigmab.pro/api/integration/v1).
                  </p>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="sigma_api_key">Chave de Acesso (x-api-key)</Label>
                  <Input
                    id="sigma_api_key"
                    type="password"
                    value={sigmaApiKey}
                    onChange={(e) => setSigmaApiKey(e.target.value)}
                    placeholder="Insira sua x-api-key do Sigma"
                  />
                  <p className="text-xs text-muted-foreground">
                    Chave obtida na sua assinatura da API Sigma.
                  </p>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="sigma_master_user">Usuário Master Principal</Label>
                  <Input
                    id="sigma_master_user"
                    value={sigmaMasterUser}
                    onChange={(e) => setSigmaMasterUser(e.target.value)}
                    placeholder="ex: admin_master"
                  />
                  <p className="text-xs text-muted-foreground">
                    Identifica a sua conta dona no painel. O Gestor importará os clientes e
                    revendedores ligados diretamente a este usuário.
                  </p>
                </div>

                <div className="space-y-2 pt-2 border-t">
                  <Label className="text-sm font-semibold">Modo de Autenticação do Painel</Label>
                  <RadioGroup
                    value={sigmaAuthMode}
                    onValueChange={(val) => setSigmaAuthMode(val as 'token' | 'credentials')}
                    className="flex flex-col sm:flex-row gap-4 pt-1"
                  >
                    <div className="flex items-center space-x-2">
                      <RadioGroupItem value="token" id="mode-token" />
                      <Label htmlFor="mode-token" className="cursor-pointer font-normal">
                        Token do Painel (x-painel-token)
                      </Label>
                    </div>
                    <div className="flex items-center space-x-2">
                      <RadioGroupItem value="credentials" id="mode-cred" />
                      <Label htmlFor="mode-cred" className="cursor-pointer font-normal">
                        Domínio, Login e Senha (Plano Ilimitado)
                      </Label>
                    </div>
                  </RadioGroup>
                </div>

                {sigmaAuthMode === 'token' ? (
                  <div className="space-y-2">
                    <Label htmlFor="sigma_panel_token">Token do Painel (x-painel-token)</Label>
                    <Input
                      id="sigma_panel_token"
                      value={sigmaPanelToken}
                      onChange={(e) => setSigmaPanelToken(e.target.value)}
                      placeholder="Token do painel Sigma (com ou sem prefixo pnl_)"
                    />
                    <p className="text-xs text-muted-foreground">
                      Token do painel cadastrado no portal Sigma. O prefixo "pnl_" é opcional —
                      tokens de painéis sigmab.pro vêm sem ele. Se deixar vazio, usamos a própria
                      Chave de Acesso como token do painel.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-2 sm:col-span-2">
                      <Label htmlFor="sigma_domain">Domínio do Painel (x-painel-dominio)</Label>
                      <Input
                        id="sigma_domain"
                        value={sigmaDomain}
                        onChange={(e) => setSigmaDomain(e.target.value)}
                        placeholder="painel.seusite.com"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="sigma_password">Senha do Painel (x-painel-senha)</Label>
                      <Input
                        id="sigma_password"
                        type="password"
                        value={sigmaPassword}
                        onChange={(e) => setSigmaPassword(e.target.value)}
                        placeholder="••••••••"
                      />
                    </div>
                  </div>
                )}

                {testResult && (
                  <Alert variant={testResult.success ? 'default' : 'destructive'} className="mt-4">
                    {testResult.success ? (
                      <CheckCircle2 className="size-4" aria-hidden="true" />
                    ) : (
                      <AlertCircle className="size-4" aria-hidden="true" />
                    )}
                    <AlertTitle>
                      {testResult.success ? 'Conexão Estabelecida!' : 'Falha no Teste'}
                    </AlertTitle>
                    <AlertDescription className="text-xs">
                      {testResult.message}
                      {testResult.details && (
                        <pre className="mt-2 p-2 bg-muted rounded overflow-x-auto text-[11px]">
                          {JSON.stringify(testResult.details, null, 2)}
                        </pre>
                      )}
                    </AlertDescription>
                  </Alert>
                )}
              </CardContent>

              <CardFooter className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleTestConnection}
                  disabled={testing || !sigmaApiKey}
                  className="gap-2"
                >
                  {testing ? (
                    <>
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                      Testando Conexão…
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="size-4 text-lime-400" aria-hidden="true" />
                      Testar Conexão Sigma
                    </>
                  )}
                </Button>

                <Button type="submit" disabled={saving} className="btn-bold rounded-xl">
                  {saving ? 'Salvando…' : 'Salvar Configurações'}
                </Button>
              </CardFooter>
            </form>
          </Card>
        </TabsContent>

        {/* ABA MERCADO PAGO */}
        <TabsContent value="mercadopago" className="space-y-4">
          <Card className="stagger-in">
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-lg flex items-center gap-2">
                    <CreditCard className="size-5 text-lime-400" aria-hidden="true" />
                    Credenciais Mercado Pago (Cobrança Pix)
                  </CardTitle>
                  <CardDescription>
                    Configure seu Access Token de produção ou teste para gerar QR Code Pix e Copia e
                    Cola automático nas faturas de renovação.
                  </CardDescription>
                </div>
                <Badge variant={settings?.mp_access_token ? 'default' : 'secondary'}>
                  {settings?.mp_access_token ? 'Pix Ativo' : 'Pix Pendente'}
                </Badge>
              </div>
            </CardHeader>

            <form onSubmit={handleSaveSettings} noValidate>
              <CardContent className="space-y-4">
                <Alert role="note">
                  <HelpCircle className="size-4 text-violet-400" aria-hidden="true" />
                  <AlertTitle>Como funciona a cobrança Pix nesta versão:</AlertTitle>
                  <AlertDescription className="text-xs">
                    Com o Access Token cadastrado, qualquer fatura de renovação emitida gera
                    instantaneamente um Pix Copia e Cola e QR Code oficial do Mercado Pago. Caso não
                    queira configurar agora, as faturas continuam sendo geradas normalmente e você
                    pode registrar pagamentos e renovações manualmente.
                  </AlertDescription>
                </Alert>

                <div className="space-y-2">
                  <Label htmlFor="mp_access_token">Access Token do Mercado Pago</Label>
                  <Input
                    id="mp_access_token"
                    type="password"
                    value={mpAccessToken}
                    onChange={(e) => setMpAccessToken(e.target.value)}
                    placeholder="APP_USR-xxxxxxxxxxxxxxxxxxxxxxxx"
                  />
                  <p className="text-xs text-muted-foreground">
                    Obtenha em: Mercado Pago Developers &gt; Suas aplicações &gt; Credenciais de
                    produção.
                  </p>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="mp_public_key">Public Key (Opcional)</Label>
                  <Input
                    id="mp_public_key"
                    value={mpPublicKey}
                    onChange={(e) => setMpPublicKey(e.target.value)}
                    placeholder="APP_USR-xxxxxxxx"
                  />
                </div>
              </CardContent>

              <CardFooter className="flex justify-end border-t pt-4">
                <Button type="submit" disabled={saving} className="btn-bold rounded-xl">
                  {saving ? 'Salvando…' : 'Salvar Credenciais Mercado Pago'}
                </Button>
              </CardFooter>
            </form>
          </Card>
        </TabsContent>

        {/* ABA SINCRONIZAÇÃO */}
        <TabsContent value="sync" className="space-y-4">
          <Card className="stagger-in">
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2">
                <RefreshCw className="size-5 text-cyan-400" aria-hidden="true" />
                Sincronização com o Painel Sigma
              </CardTitle>
              <CardDescription>
                Importe e atualize periodicamente clientes, revendedores diretos, planos e
                servidores da sua árvore direta.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4">
              <div className="flex items-center gap-3 p-3 bg-muted/50 rounded-lg border">
                <Clock className="size-5 text-muted-foreground" aria-hidden="true" />
                <div className="text-sm">
                  <p className="font-semibold text-foreground">Última leitura realizada:</p>
                  <p className="text-xs text-muted-foreground">
                    {settings?.last_sync_at
                      ? new Date(settings.last_sync_at).toLocaleString('pt-BR')
                      : 'Nenhuma sincronização executada ainda.'}
                  </p>
                </div>
                <Badge
                  variant={
                    settings?.sync_last_error || settings?.sync_status === 'error'
                      ? 'destructive'
                      : settings?.sync_status === 'completed_with_warnings'
                        ? 'secondary'
                        : 'outline'
                  }
                  className="ml-auto"
                >
                  {settings?.sync_last_error
                    ? 'Com erro'
                    : settings?.sync_status === 'completed_with_warnings'
                      ? 'Concluído com avisos'
                      : settings?.sync_status || 'Aguardando'}
                </Badge>
              </div>

              {settings?.sync_last_error && (
                <Alert variant="destructive">
                  <AlertCircle className="size-4" aria-hidden="true" />
                  <AlertTitle>Erro na última sincronização</AlertTitle>
                  <AlertDescription className="break-words text-xs">
                    {settings.sync_last_error}
                  </AlertDescription>
                </Alert>
              )}

              <div className="space-y-4 rounded-lg border p-4">
                <div className="flex items-center justify-between gap-4">
                  <div className="space-y-0.5">
                    <Label htmlFor="auto-sync-enabled" className="text-sm font-semibold">
                      Sincronização automática
                    </Label>
                    <p className="text-xs text-muted-foreground">
                      Mantém clientes, revendedores, planos e servidores atualizados em segundo
                      plano, no intervalo escolhido abaixo.
                    </p>
                  </div>
                  <Switch
                    id="auto-sync-enabled"
                    checked={autoSyncEnabled}
                    onCheckedChange={(v) => persistAutoSync(v, autoSyncInterval)}
                  />
                </div>

                <div className="max-w-xs space-y-2">
                  <Label htmlFor="auto-sync-interval">Intervalo entre sincronizações</Label>
                  <Select
                    value={autoSyncInterval}
                    onValueChange={(v) => persistAutoSync(autoSyncEnabled, v)}
                    disabled={!autoSyncEnabled}
                  >
                    <SelectTrigger id="auto-sync-interval">
                      <SelectValue placeholder="Selecione o intervalo" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="1">1 minuto</SelectItem>
                      <SelectItem value="5">5 minutos</SelectItem>
                      <SelectItem value="15">15 minutos</SelectItem>
                      <SelectItem value="30">30 minutos</SelectItem>
                      <SelectItem value="60">60 minutos</SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    A alteração é salva imediatamente e vale também para o cron do servidor.
                  </p>
                </div>
              </div>

              <BillingTemplatesEditor />

              <div className="space-y-2">
                <h2 className="text-sm font-semibold">Regras de Proteção e Autorização:</h2>
                <ul className="text-xs text-muted-foreground space-y-1 list-disc pl-4" role="list">
                  <li>
                    Importa apenas clientes da sua conta direta ou de revendas vinculadas
                    diretamente.
                  </li>
                  <li>
                    Sub-redes profundas de revendedores de terceiros são filtradas para impedir
                    cobrança indevida.
                  </li>
                  <li>
                    Evita renovações duplicadas checando o status da fatura e o ID de transação.
                  </li>
                </ul>
              </div>

              {syncResult && (
                <Alert
                  variant={
                    !syncResult.success || (syncResult.stats?.errors?.length ?? 0) > 0
                      ? 'destructive'
                      : 'default'
                  }
                >
                  {!syncResult.success || (syncResult.stats?.errors?.length ?? 0) > 0 ? (
                    <AlertCircle className="size-4" aria-hidden="true" />
                  ) : (
                    <CheckCircle2 className="size-4" aria-hidden="true" />
                  )}
                  <AlertTitle>{syncResult.message}</AlertTitle>
                  {syncResult.stats && (
                    <AlertDescription className="text-xs mt-2 space-y-1">
                      {(syncResult.stats.errors?.length ?? 0) > 0 && (
                        <div className="mb-2 space-y-1">
                          {syncResult.stats.errors.map((e: string, i: number) => (
                            <p key={i} className="font-medium text-destructive">
                              • {e}
                            </p>
                          ))}
                        </div>
                      )}
                      <p>
                        • Clientes importados/atualizados:{' '}
                        <strong>{syncResult.stats.clients}</strong>
                      </p>
                      <p>
                        • Revendedores diretos: <strong>{syncResult.stats.resellers}</strong>
                      </p>
                      <p>
                        • Planos/Pacotes: <strong>{syncResult.stats.plans}</strong>
                      </p>
                      <p>
                        • Servidores online: <strong>{syncResult.stats.servers}</strong>
                      </p>
                    </AlertDescription>
                  )}
                </Alert>
              )}
            </CardContent>

            <CardFooter className="flex flex-wrap gap-2 border-t pt-4">
              <Button
                onClick={handleManualSync}
                disabled={syncing || !sigmaApiKey}
                className="btn-bold w-full sm:w-auto gap-2 rounded-xl"
              >
                {syncing ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    Sincronizando Árvore Sigma…
                  </>
                ) : (
                  <>
                    <RefreshCw className="size-4" aria-hidden="true" />
                    Sincronizar Dados do Sigma Agora
                  </>
                )}
              </Button>

              <Button
                variant="outline"
                onClick={handleMarkExampleData}
                disabled={marking}
                className="gap-2 w-full sm:w-auto"
              >
                {marking ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    Marcando…
                  </>
                ) : (
                  'Marcar dados de exemplo como [EXEMPLO]'
                )}
              </Button>
            </CardFooter>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}
