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
  Activity,
} from 'lucide-react'
import { triggerSigmaSync } from '@/services/sigma'
import { toast } from 'sonner'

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
    <div className="flex min-h-dvh flex-col bg-background">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-background focus:px-4 focus:py-2 focus:ring-2 focus:ring-ring"
      >
        Pular para o conteúdo
      </a>

      {/* Top Header */}
      <header className="sticky top-0 z-40 flex h-16 items-center justify-between border-b bg-card px-4 md:px-6 shadow-sm">
        <div className="flex items-center gap-3">
          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="md:hidden"
                aria-label="Abrir menu de navegação"
              >
                <Menu className="size-5" aria-hidden="true" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-72 p-0">
              <SheetHeader className="border-b p-4 text-left">
                <SheetTitle className="flex items-center gap-2 text-base font-bold">
                  <Tv className="size-5 text-primary" aria-hidden="true" />
                  Gestor SaaS IPTV
                </SheetTitle>
              </SheetHeader>
              <nav aria-label="Menu Mobile" className="flex flex-col gap-1 p-3">
                {navLinks.map((item) => {
                  const Icon = item.icon
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      onClick={() => setMobileOpen(false)}
                      className={({ isActive }) =>
                        `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                          isActive
                            ? 'bg-primary text-primary-foreground font-semibold'
                            : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                        }`
                      }
                    >
                      <Icon className="size-4 shrink-0" aria-hidden="true" />
                      {item.label}
                    </NavLink>
                  )
                })}
              </nav>
            </SheetContent>
          </Sheet>

          <Link to="/dashboard" className="flex items-center gap-2 font-bold text-foreground">
            <div className="flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Tv className="size-5" aria-hidden="true" />
            </div>
            <span className="hidden sm:inline-block text-lg tracking-tight">Gestor SaaS IPTV</span>
          </Link>
        </div>

        {/* Desktop Navigation */}
        <nav aria-label="Principal" className="hidden lg:flex items-center gap-1">
          {navLinks.map((item) => {
            const Icon = item.icon
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    isActive
                      ? 'bg-primary/10 text-primary font-semibold border-b-2 border-primary'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                  }`
                }
              >
                <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                {item.label}
              </NavLink>
            )
          })}
        </nav>

        {/* Right actions */}
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleQuickSync}
            disabled={syncing}
            className="gap-2 text-xs"
            aria-label="Sincronizar dados do Sigma agora"
          >
            <RefreshCw
              className={`size-3.5 ${syncing ? 'animate-spin text-primary' : ''}`}
              aria-hidden="true"
            />
            <span className="hidden sm:inline">
              {syncing ? 'Sincronizando…' : 'Sincronizar Sigma'}
            </span>
          </Button>

          <div className="hidden sm:flex flex-col text-right text-xs">
            <span className="font-semibold text-foreground">{user?.name || 'Administrador'}</span>
            <span className="text-[10px] text-muted-foreground">Admin Geral</span>
          </div>

          <Button
            variant="ghost"
            size="icon"
            onClick={logout}
            className="text-muted-foreground hover:text-destructive"
            aria-label="Sair da sessão administrativa"
          >
            <LogOut className="size-4" aria-hidden="true" />
          </Button>
        </div>
      </header>

      {/* Main Content Area */}
      <main
        id="main"
        ref={mainRef}
        tabIndex={-1}
        className="flex-1 p-4 md:p-6 lg:p-8 focus:outline-none"
      >
        <Outlet />
      </main>

      <footer className="border-t bg-card py-3 px-4 text-center text-xs text-muted-foreground">
        Gestor SaaS IPTV v1.0 • Conectado à API Sigma & Faturamento Mercado Pago Pix • Todos os
        direitos reservados.
      </footer>
    </div>
  )
}
