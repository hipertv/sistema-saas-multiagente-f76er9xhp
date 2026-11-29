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
  ChevronsLeft,
  ChevronsRight,
  X,
  Sun,
  Moon,
  Zap,
} from 'lucide-react'
import { UsersRound, Bot, MessagesSquare, Mic, Cpu } from 'lucide-react'
import { triggerSigmaSync } from '@/services/sigma'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'

const navLinks = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/clientes', label: 'Clientes', icon: Users },
  { to: '/revendedores', label: 'Revendedores', icon: Network },
  { to: '/planos-servidores', label: 'Planos & Servidores', icon: Server },
  { to: '/cobrancas', label: 'Cobranças & Pix', icon: Receipt },
  { to: '/financeiro', label: 'Financeiro', icon: DollarSign },
  { to: '/relatorio-vendas', label: 'Relatório de Vendas', icon: BarChart3 },
  { to: '/crm', label: 'CRM', icon: UsersRound },
  { to: '/sdr', label: 'SDR Inteligente', icon: Bot },
  { to: '/atendimento', label: 'Atendimento', icon: MessagesSquare },
  { to: '/atendimento-audio', label: 'Áudio', icon: Mic },
  { to: '/motores-ia', label: 'Motores IA', icon: Cpu },
  { to: '/auditoria', label: 'Auditoria', icon: Shield },
  { to: '/configuracoes', label: 'Configurações', icon: Settings },
]

// Cor de destaque de cada item (hover: o ícone acende na cor da seção)
const navGlow = [
  'group-hover:text-orange-400',
  'group-hover:text-lime-400',
  'group-hover:text-fuchsia-400',
  'group-hover:text-orange-400',
  'group-hover:text-rose-400',
  'group-hover:text-lime-400',
  'group-hover:text-violet-400',
  'group-hover:text-orange-400',
  'group-hover:text-fuchsia-400',
  'group-hover:text-sky-400',
  'group-hover:text-lime-400',
  'group-hover:text-fuchsia-400',
  'group-hover:text-violet-400',
  'group-hover:text-amber-400',
]

function SidebarNav({ collapsed, onNavigate }: { collapsed?: boolean; onNavigate?: () => void }) {
  return (
    <nav aria-label="Menu principal" className="flex flex-col gap-1.5 px-3">
      {navLinks.map((item, i) => {
        const Icon = item.icon
        return (
          <NavLink
            key={item.to}
            to={item.to}
            onClick={onNavigate}
            title={collapsed ? item.label : undefined}
            style={{ animationDelay: `${i * 30}ms` }}
            className={({ isActive }) =>
              cn(
                'group relative flex items-center gap-3 rounded-2xl text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
                'transition-all duration-200 ease-out',
                'motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-left-3 motion-safe:duration-500 motion-safe:fill-mode-both',
                collapsed ? 'justify-center px-2 py-2.5' : 'px-3 py-2.5',
                isActive
                  ? 'nav-pill-active hover:-translate-y-px hover:shadow-rose-500/50'
                  : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground hover:translate-x-1',
              )
            }
          >
            {({ isActive }) => (
              <>
                <Icon
                  aria-hidden="true"
                  className={cn(
                    'size-4 shrink-0 transition-all duration-200',
                    isActive
                      ? 'text-white drop-shadow-[0_0_8px_rgb(255_255_255/0.5)]'
                      : cn('group-hover:scale-110 group-active:scale-95', navGlow[i]),
                  )}
                />
                {!collapsed && <span className="truncate">{item.label}</span>}
                {!collapsed && isActive && (
                  <Zap
                    aria-hidden="true"
                    className="ml-auto size-3.5 fill-white/90 text-white/90 motion-safe:animate-pulse"
                  />
                )}
              </>
            )}
          </NavLink>
        )
      })}
    </nav>
  )
}

function UserBlock({
  collapsed,
  name,
  onLogout,
}: {
  collapsed?: boolean
  name?: string
  onLogout: () => void
}) {
  return (
    <div className="border-t border-border/60 p-3">
      <div
        className={cn(
          'group flex items-center gap-3 rounded-2xl bg-muted/40 p-2 ring-1 ring-inset ring-border/60 transition-all duration-200 hover:bg-muted/70 hover:ring-orange-500/40',
          collapsed && 'justify-center',
        )}
      >
        <div className="relative flex size-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-orange-500 via-rose-500 to-fuchsia-600 text-sm font-extrabold text-white shadow-lg shadow-rose-500/40">
          {(name || 'A').charAt(0).toUpperCase()}
          <span
            aria-hidden="true"
            className="absolute -bottom-0.5 -right-0.5 flex size-2.5 items-center justify-center rounded-full bg-lime-400 ring-2 ring-background"
          />
        </div>
        {!collapsed && (
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold text-foreground">{name || 'Administrador'}</p>
            <p className="text-[11px] font-medium text-muted-foreground">Admin Geral</p>
          </div>
        )}
        <Button
          variant="ghost"
          size="icon"
          onClick={onLogout}
          className="size-8 shrink-0 text-muted-foreground transition-colors duration-200 hover:bg-destructive/15 hover:text-destructive"
          aria-label="Sair da sessão administrativa"
        >
          <LogOut className="size-4" aria-hidden="true" />
        </Button>
      </div>
    </div>
  )
}

function BrandMark({ collapsed }: { collapsed?: boolean }) {
  return (
    <Link
      to="/dashboard"
      className={cn(
        'group flex items-center gap-2.5 px-5 py-4 font-extrabold text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-xl',
        collapsed && 'justify-center px-2',
      )}
    >
      <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-orange-500 via-rose-500 to-fuchsia-600 text-white shadow-lg shadow-rose-500/40 transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-6">
        <Tv className="size-5" aria-hidden="true" />
      </div>
      {!collapsed && (
        <span className="text-base tracking-tight leading-tight">
          Gestor <span className="gradient-text">SaaS IPTV</span>
        </span>
      )}
    </Link>
  )
}

function ThemeToggle({ className }: { className?: string }) {
  const { theme, setTheme } = useTheme()
  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
      className={cn('relative size-9 text-muted-foreground hover:text-foreground', className)}
      aria-label={theme === 'dark' ? 'Mudar para tema claro' : 'Mudar para tema escuro'}
    >
      <Sun className="size-4 rotate-0 scale-100 transition-transform duration-300 dark:-rotate-90 dark:scale-0" />
      <Moon className="absolute size-4 rotate-90 scale-0 transition-transform duration-300 dark:rotate-0 dark:scale-100" />
    </Button>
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
  const [collapsed, setCollapsed] = useState(false)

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

      {/* Sidebar fixa — desktop */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 hidden flex-col border-r border-border/60 bg-sidebar lg:flex transition-[width] duration-300 ease-out',
          collapsed ? 'w-[72px]' : 'w-64',
        )}
      >
        <BrandMark collapsed={collapsed} />

        <div className="flex-1 overflow-y-auto py-2 scrollbar-thin">
          <SidebarNav collapsed={collapsed} />
        </div>

        <div className="px-3 pb-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleQuickSync}
            disabled={syncing}
            className={cn(
              'w-full gap-2 rounded-xl text-xs font-semibold transition-all duration-200 hover:border-orange-500/50 hover:text-orange-300 hover:shadow-[0_0_20px_-4px_rgb(249_115_22/0.5)]',
              collapsed && 'px-0',
            )}
            aria-label="Sincronizar dados do Sigma agora"
          >
            <RefreshCw
              className={cn('size-3.5 shrink-0', syncing && 'animate-spin text-orange-400')}
              aria-hidden="true"
            />
            {!collapsed && <span>{syncing ? 'Sincronizando…' : 'Sincronizar Sigma'}</span>}
          </Button>
        </div>

        <UserBlock collapsed={collapsed} name={user?.name} onLogout={logout} />

        <div className="flex items-center border-t border-border/60 p-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setCollapsed((c) => !c)}
            className="flex-1 justify-center gap-2 text-xs text-muted-foreground transition-colors hover:text-foreground"
            aria-label={collapsed ? 'Expandir menu lateral' : 'Recolher menu lateral'}
            aria-expanded={!collapsed}
          >
            {collapsed ? (
              <ChevronsRight className="size-4" aria-hidden="true" />
            ) : (
              <>
                <ChevronsLeft className="size-4" aria-hidden="true" />
                Recolher
              </>
            )}
          </Button>
          <ThemeToggle />
        </div>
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
            <SheetContent side="left" className="w-72 p-0 flex flex-col bg-sidebar">
              <SheetHeader className="border-b border-border/60 p-0">
                <SheetTitle className="sr-only">Menu de navegação</SheetTitle>
                <div className="flex items-center justify-between pr-2">
                  <BrandMark />
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setMobileOpen(false)}
                    aria-label="Fechar menu de navegação"
                  >
                    <X className="size-4" aria-hidden="true" />
                  </Button>
                </div>
              </SheetHeader>
              <div className="flex-1 overflow-y-auto py-2 scrollbar-thin">
                <SidebarNav onNavigate={() => setMobileOpen(false)} />
              </div>
              <div className="flex items-center gap-2 px-3 pb-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleQuickSync}
                  disabled={syncing}
                  className="flex-1 gap-2 rounded-xl text-xs font-semibold"
                  aria-label="Sincronizar dados do Sigma agora"
                >
                  <RefreshCw
                    className={cn('size-3.5 shrink-0', syncing && 'animate-spin text-orange-400')}
                    aria-hidden="true"
                  />
                  <span>{syncing ? 'Sincronizando…' : 'Sincronizar Sigma'}</span>
                </Button>
                <ThemeToggle />
              </div>
              <UserBlock name={user?.name} onLogout={logout} />
            </SheetContent>
          </Sheet>

          <Link to="/dashboard" className="flex items-center gap-2 font-extrabold text-foreground">
            <div className="flex size-8 items-center justify-center rounded-lg bg-gradient-to-br from-orange-500 via-rose-500 to-fuchsia-600 text-white shadow-md shadow-rose-500/40">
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
          className="gap-1.5 rounded-xl text-xs font-semibold"
          aria-label="Sincronizar dados do Sigma agora"
        >
          <RefreshCw
            className={cn('size-3.5', syncing && 'animate-spin text-orange-400')}
            aria-hidden="true"
          />
          {syncing ? '…' : 'Sigma'}
        </Button>
      </header>

      {/* Main Content Area */}
      <main
        id="main"
        ref={mainRef}
        tabIndex={-1}
        className={cn(
          'flex min-h-dvh flex-col p-4 md:p-6 focus:outline-none lg:pl-0 transition-[margin] duration-300 ease-out',
          collapsed ? 'lg:ml-[72px]' : 'lg:ml-64',
        )}
      >
        <div key={pathname} className="flex-1 page-enter">
          <Outlet />
        </div>

        <footer className="mt-8 border-t border-border/60 pt-3 text-center text-xs text-muted-foreground">
          Gestor SaaS IPTV v1.0 • Conectado à API Sigma & Faturamento Mercado Pago Pix • Todos os
          direitos reservados.
        </footer>
      </main>
    </div>
  )
}
