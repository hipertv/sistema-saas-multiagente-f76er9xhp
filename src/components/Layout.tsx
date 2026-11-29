import { useEffect, useRef, useState } from 'react'
import { Outlet, useLocation, NavLink, Link, useNavigate } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import {
  LayoutDashboard,
  Users,
  Network,
  Server,
  Receipt,
  DollarSign,
  Settings,
  LogOut,
  Menu,
  Tv,
  RefreshCw,
  Shield,
  ChevronsLeft,
  ChevronsRight,
  X,
} from 'lucide-react'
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
  { to: '/auditoria', label: 'Auditoria', icon: Shield },
  { to: '/configuracoes', label: 'Configurações', icon: Settings },
]

function SidebarNav({ collapsed, onNavigate }: { collapsed?: boolean; onNavigate?: () => void }) {
  return (
    <nav aria-label="Menu principal" className="flex flex-col gap-1 px-3">
      {navLinks.map((item) => {
        const Icon = item.icon
        return (
          <NavLink
            key={item.to}
            to={item.to}
            onClick={onNavigate}
            title={collapsed ? item.label : undefined}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 rounded-lg text-sm font-medium transition-colors duration-200 outline-none focus-visible:ring-2 focus-visible:ring-ring',
                collapsed ? 'justify-center px-2 py-2.5' : 'px-3 py-2',
                isActive
                  ? 'bg-primary text-primary-foreground font-semibold shadow-sm'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              )
            }
          >
            <Icon className="size-4 shrink-0" aria-hidden="true" />
            {!collapsed && <span className="truncate">{item.label}</span>}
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
    <div className="border-t p-3">
      <div
        className={cn(
          'flex items-center gap-3 rounded-lg bg-muted/50 p-2',
          collapsed && 'justify-center',
        )}
      >
        <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-bold text-primary">
          {(name || 'A').charAt(0).toUpperCase()}
        </div>
        {!collapsed && (
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-foreground">
              {name || 'Administrador'}
            </p>
            <p className="text-[11px] text-muted-foreground">Admin Geral</p>
          </div>
        )}
        <Button
          variant="ghost"
          size="icon"
          onClick={onLogout}
          className="size-8 shrink-0 text-muted-foreground hover:text-destructive"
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
        'flex items-center gap-2.5 px-5 py-4 font-bold text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg',
        collapsed && 'justify-center px-2',
      )}
    >
      <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
        <Tv className="size-5" aria-hidden="true" />
      </div>
      {!collapsed && (
        <span className="text-base tracking-tight leading-tight">
          Gestor <span className="text-primary">SaaS IPTV</span>
        </span>
      )}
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
          'fixed inset-y-0 left-0 z-40 hidden flex-col border-r bg-card lg:flex',
          collapsed ? 'w-[72px]' : 'w-64',
        )}
      >
        <BrandMark collapsed={collapsed} />

        <div className="flex-1 overflow-y-auto py-2">
          <SidebarNav collapsed={collapsed} />
        </div>

        <div className="px-3 pb-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleQuickSync}
            disabled={syncing}
            className={cn('w-full gap-2 text-xs', collapsed && 'px-0')}
            aria-label="Sincronizar dados do Sigma agora"
          >
            <RefreshCw
              className={`size-3.5 shrink-0 ${syncing ? 'animate-spin text-primary' : ''}`}
              aria-hidden="true"
            />
            {!collapsed && <span>{syncing ? 'Sincronizando…' : 'Sincronizar Sigma'}</span>}
          </Button>
        </div>

        <UserBlock collapsed={collapsed} name={user?.name} onLogout={logout} />

        <div className="border-t p-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setCollapsed((c) => !c)}
            className={cn('w-full justify-center gap-2 text-xs text-muted-foreground')}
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
        </div>
      </aside>

      {/* Barra superior compacta — mobile/tablet: gaveta + sync */}
      <header className="sticky top-0 z-40 flex h-14 items-center justify-between border-b bg-card px-4 shadow-sm lg:hidden">
        <div className="flex items-center gap-2">
          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="Abrir menu de navegação">
                <Menu className="size-5" aria-hidden="true" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-72 p-0 flex flex-col">
              <SheetHeader className="border-b p-0">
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
              <div className="flex-1 overflow-y-auto py-2">
                <SidebarNav onNavigate={() => setMobileOpen(false)} />
              </div>
              <div className="px-3 pb-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleQuickSync}
                  disabled={syncing}
                  className="w-full gap-2 text-xs"
                  aria-label="Sincronizar dados do Sigma agora"
                >
                  <RefreshCw
                    className={`size-3.5 shrink-0 ${syncing ? 'animate-spin text-primary' : ''}`}
                    aria-hidden="true"
                  />
                  <span>{syncing ? 'Sincronizando…' : 'Sincronizar Sigma'}</span>
                </Button>
              </div>
              <UserBlock name={user?.name} onLogout={logout} />
            </SheetContent>
          </Sheet>

          <Link to="/dashboard" className="flex items-center gap-2 font-bold text-foreground">
            <div className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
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
          className="gap-1.5 text-xs"
          aria-label="Sincronizar dados do Sigma agora"
        >
          <RefreshCw
            className={`size-3.5 ${syncing ? 'animate-spin text-primary' : ''}`}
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
          'flex min-h-dvh flex-col p-4 md:p-6 focus:outline-none lg:pl-0',
          collapsed ? 'lg:ml-[72px]' : 'lg:ml-64',
        )}
      >
        <div className="flex-1">
          <Outlet />
        </div>

        <footer className="mt-8 border-t pt-3 text-center text-xs text-muted-foreground">
          Gestor SaaS IPTV v1.0 • Conectado à API Sigma & Faturamento Mercado Pago Pix • Todos os
          direitos reservados.
        </footer>
      </main>
    </div>
  )
}
