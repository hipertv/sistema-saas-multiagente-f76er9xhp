import { useEffect, useRef, useState } from 'react'
import { Outlet, useLocation, NavLink, Link, useNavigate } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { useTheme } from '@/components/ThemeProvider'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import {
  LayoutDashboard,
  Users,
  Network,
  Server,
  Receipt,
  DollarSign,
  BarChart3,
  Settings,
  LogOut,
  Menu,
  Tv,
  RefreshCw,
  Shield,
  X,
  Sun,
  Moon,
  UsersRound,
  Bot,
  MessagesSquare,
  Mic,
  Cpu,
  ShoppingCart,
  Wallet,
  ClipboardList,
  Globe,
  ShieldBan,
} from 'lucide-react'
import { triggerSigmaSync } from '@/services/sigma'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'

// Itens agrupados: 15 seções em 4 grupos, linhas compactas para caber sem rolagem
const navGroups = [
  {
    label: 'Visão geral',
    items: [{ to: '/', label: 'Dashboard', icon: LayoutDashboard }],
  },
  {
    label: 'Operação',
    items: [
      { to: '/clientes', label: 'Clientes', icon: Users },
      { to: '/revendedores', label: 'Revendedores', icon: Network },
      { to: '/planos-servidores', label: 'Planos & Servidores', icon: Server },
      { to: '/creditos', label: 'Créditos', icon: Wallet },
      { to: '/cobrancas', label: 'Cobranças & Pix', icon: Receipt },
      { to: '/financeiro', label: 'Financeiro', icon: DollarSign },
      { to: '/relatorio-vendas', label: 'Relatório de Vendas', icon: BarChart3 },
      { to: '/solicitacoes-conteudo', label: 'Solicitações de Conteúdo', icon: ClipboardList },
      { to: '/dns-revendas', label: 'DNS de Revendas', icon: Globe },
      { to: '/contatos-banidos', label: 'Contatos Banidos', icon: ShieldBan },
    ],
  },
  {
    label: 'Comercial & IA',
    items: [
      { to: '/crm', label: 'CRM', icon: UsersRound },
      { to: '/sdr', label: 'SDR Inteligente', icon: Bot },
      { to: '/atendimento', label: 'Atendimento', icon: MessagesSquare },
      { to: '/atendimento-audio', label: 'Áudio', icon: Mic },
      { to: '/motores-ia', label: 'Motores IA', icon: Cpu },
      { to: '/checkout', label: 'Checkout', icon: ShoppingCart },
    ],
  },
  {
    label: 'Sistema',
    items: [
      { to: '/auditoria', label: 'Auditoria', icon: Shield },
      { to: '/configuracoes', label: 'Configurações', icon: Settings },
    ],
  },
]

function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <nav aria-label="Menu principal" className="sidebar-nav flex flex-col gap-2.5 px-3">
      {navGroups.map((group) => (
        <div
          key={group.label}
          role="group"
          aria-label={group.label}
          className="flex flex-col gap-0.5"
        >
          <p
            aria-hidden="true"
            className="sidebar-group-label px-3 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/70"
          >
            {group.label}
          </p>
          {group.items.map((item) => {
            const Icon = item.icon
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                onClick={onNavigate}
                className={({ isActive }) =>
                  cn(
                    'sidebar-item relative flex h-7 items-center gap-2.5 rounded-md px-3 text-[13px] font-medium outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring',
                    isActive
                      ? 'nav-pill-active'
                      : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-y-1 left-0 w-0.5 rounded-full bg-primary"
                      />
                    )}
                    <Icon aria-hidden="true" className="size-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </>
                )}
              </NavLink>
            )
          })}
        </div>
      ))}
    </nav>
  )
}

function ThemeToggle() {
  const { theme, setTheme } = useTheme()
  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
      className="relative size-7 text-muted-foreground hover:text-foreground"
      aria-label={theme === 'dark' ? 'Mudar para tema claro' : 'Mudar para tema escuro'}
    >
      <Sun className="size-3.5 rotate-0 scale-100 transition-transform duration-300 dark:-rotate-90 dark:scale-0" />
      <Moon className="absolute size-3.5 rotate-90 scale-0 transition-transform duration-300 dark:rotate-0 dark:scale-100" />
    </Button>
  )
}

function SidebarFooter({
  syncing,
  onSync,
  name,
  onLogout,
}: {
  syncing: boolean
  onSync: () => void
  name?: string
  onLogout: () => void
}) {
  return (
    <div className="sidebar-footer space-y-2 border-t border-border/60 p-3">
      <Button
        variant="outline"
        size="sm"
        onClick={onSync}
        disabled={syncing}
        className="sidebar-sync h-8 w-full gap-2 text-xs font-medium"
        aria-label="Sincronizar dados do Sigma agora"
      >
        <RefreshCw
          className={cn('size-3.5 shrink-0', syncing && 'animate-spin')}
          aria-hidden="true"
        />
        {syncing ? 'Sincronizando…' : 'Sincronizar Sigma'}
      </Button>
      <div className="sidebar-profile flex items-center gap-2 rounded-lg bg-muted/40 p-1.5">
        <div
          aria-hidden="true"
          className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground"
        >
          {(name || 'A').charAt(0).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-semibold text-foreground">
            {name || 'Administrador'}
          </p>
        </div>
        <ThemeToggle />
        <Button
          variant="ghost"
          size="icon"
          onClick={onLogout}
          className="size-7 shrink-0 text-muted-foreground hover:bg-destructive/15 hover:text-destructive"
          aria-label="Sair da sessão administrativa"
        >
          <LogOut className="size-3.5" aria-hidden="true" />
        </Button>
      </div>
    </div>
  )
}

function BrandMark() {
  return (
    <Link
      to="/"
      className="sidebar-brand flex h-14 items-center gap-2.5 px-5 font-bold text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg"
    >
      <div className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
        <Tv className="size-4" aria-hidden="true" />
      </div>
      <span className="text-sm tracking-tight leading-tight">Gestor SaaS IPTV</span>
    </Link>
  )
}

export default function Layout() {
  const { pathname } = useLocation()
  const mainRef = useRef<HTMLElement>(null)
  const lastPath = useRef(pathname)
  const { isAuthenticated, logout, user } = useAuth()
  const navigate = useNavigate()
  const [syncing, setSyncing] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)

  useEffect(() => {
    if (lastPath.current === pathname) return
    lastPath.current = pathname
    window.scrollTo({ top: 0, behavior: 'instant' })
    mainRef.current?.focus({ preventScroll: true })
  }, [pathname])

  // Redireciona para /login se não estiver autenticado e não for a página de login
  useEffect(() => {
    if (!isAuthenticated && pathname !== '/login') {
      navigate('/login')
    }
  }, [isAuthenticated, pathname, navigate])

  if (!isAuthenticated && pathname === '/login') {
    return (
      <main id="main" ref={mainRef} tabIndex={-1} className="min-h-dvh focus:outline-none">
        <Outlet />
      </main>
    )
  }

  async function handleQuickSync() {
    setSyncing(true)
    try {
      const res = await triggerSigmaSync()
      if (res.success) {
        toast.success(
          `Sincronização concluída! Clientes: ${res.stats.clients}, Revendas: ${res.stats.resellers}`,
        )
        window.dispatchEvent(new CustomEvent('iptv:sync_completed'))
      } else {
        toast.error('Erro na sincronização: ' + res.message)
      }
    } catch (err: any) {
      toast.error(
        'Falha ao sincronizar: ' + (err?.message || 'Verifique as configurações do Sigma.'),
      )
    } finally {
      setSyncing(false)
    }
  }

  return (
    <div className="min-h-dvh bg-background">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-background focus:px-4 focus:py-2 focus:ring-2 focus:ring-ring"
      >
        Pular para o conteúdo
      </a>

      {/* Sidebar fixa — desktop: sem rolagem, tudo visível em telas ≥ 768px de altura */}
      <aside className="sidebar-aside fixed inset-y-0 left-0 z-40 hidden w-60 flex-col overflow-hidden border-r border-border/60 bg-sidebar lg:flex">
        <BrandMark />
        <div className="sidebar-body flex min-h-0 flex-1 flex-col justify-start overflow-hidden py-2">
          <SidebarNav />
        </div>
        <SidebarFooter
          syncing={syncing}
          onSync={handleQuickSync}
          name={user?.name}
          onLogout={logout}
        />
      </aside>

      {/* Barra superior compacta — mobile/tablet: gaveta + sync */}
      <header className="sticky top-0 z-40 flex h-14 items-center justify-between border-b border-border/60 bg-background/90 backdrop-blur-xl px-4 lg:hidden">
        <div className="flex items-center gap-2">
          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="Abrir menu de navegação">
                <Menu className="size-5" aria-hidden="true" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="flex w-72 flex-col bg-sidebar p-0">
              <SheetHeader className="flex-row items-center justify-between space-y-0 border-b border-border/60 pr-2">
                <SheetTitle className="sr-only">Menu de navegação</SheetTitle>
                <BrandMark />
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setMobileOpen(false)}
                  aria-label="Fechar menu de navegação"
                >
                  <X className="size-4" aria-hidden="true" />
                </Button>
              </SheetHeader>
              <div className="flex-1 overflow-y-auto py-2">
                <SidebarNav onNavigate={() => setMobileOpen(false)} />
              </div>
              <SidebarFooter
                syncing={syncing}
                onSync={handleQuickSync}
                name={user?.name}
                onLogout={logout}
              />
            </SheetContent>
          </Sheet>

          <Link to="/" className="flex items-center gap-2 font-bold text-foreground">
            <div className="flex size-7 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Tv className="size-4" aria-hidden="true" />
            </div>
            <span className="text-sm tracking-tight">Gestor SaaS IPTV</span>
          </Link>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={handleQuickSync}
          disabled={syncing}
          className="gap-1.5 text-xs font-medium"
          aria-label="Sincronizar dados do Sigma agora"
        >
          <RefreshCw className={cn('size-3.5', syncing && 'animate-spin')} aria-hidden="true" />
          {syncing ? '…' : 'Sigma'}
        </Button>
      </header>

      {/* Main Content Area */}
      <main
        id="main"
        ref={mainRef}
        tabIndex={-1}
        className="flex min-h-dvh flex-col p-4 focus:outline-none md:p-6 lg:ml-60 lg:pl-8"
      >
        <div key={pathname} className="flex-1 page-enter">
          <Outlet />
        </div>

        <footer className="mt-8 border-t border-border/60 pt-3 text-center text-xs text-muted-foreground">
          Gestor SaaS IPTV • Conectado à API Sigma & Faturamento Mercado Pago Pix
        </footer>
      </main>
    </div>
  )
}
