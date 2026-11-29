import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Loader2, Lock, User, Tv, ShieldCheck, Sparkles } from 'lucide-react'
import { useTheme } from '@/components/ThemeProvider'

export default function Login() {
  const [form, setForm] = useState({ email: '', password: '' })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const location = useLocation()
  const navigate = useNavigate()
  const { theme, setTheme } = useTheme()
  const from = (location.state as any)?.from?.pathname || '/dashboard'
  const { login } = useAuth()

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError(null)
    try {
      const res = await login(form.email, form.password)
      if (!res.success) {
        setError(res.error || 'E-mail ou senha incorretos.')
        return
      }
      navigate(from, { replace: true })
    } catch (err: any) {
      setError(err?.message || 'E-mail ou senha incorretos.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-background p-4">
      {/* Orbes decorativos de fundo */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="glow-orb motion-safe:animate-float left-[8%] top-[12%] size-72 bg-violet-600/25" />
        <div
          className="glow-orb motion-safe:animate-float bottom-[10%] right-[10%] size-80 bg-cyan-500/20"
          style={{ animationDelay: '-3s' }}
        />
        <div className="glow-orb left-1/2 top-1/2 size-96 -translate-x-1/2 -translate-y-1/2 bg-indigo-600/10" />
      </div>

      <Button
        variant="ghost"
        size="icon"
        onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
        className="absolute right-4 top-4 text-muted-foreground hover:text-foreground"
        aria-label={theme === 'dark' ? 'Mudar para tema claro' : 'Mudar para tema escuro'}
      >
        {theme === 'dark' ? '☀️' : '🌙'}
      </Button>

      <div className="w-full max-w-sm">
        {/* Cartão de login com glass + gradiente */}
        <div className="card-glow-top glass rounded-2xl border p-6 shadow-2xl shadow-violet-950/20 sm:p-8">
          <div className="mb-6 flex flex-col items-center gap-3 text-center">
            <div className="motion-safe:animate-fade-in-up flex size-14 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-600 via-indigo-500 to-cyan-500 text-white shadow-xl shadow-violet-600/30">
              <Tv className="size-7" aria-hidden="true" />
            </div>
            <div className="motion-safe:animate-fade-in-up" style={{ animationDelay: '60ms' }}>
              <h1 className="text-xl font-bold tracking-tight text-foreground">
                Gestor <span className="gradient-text">SaaS IPTV</span>
              </h1>
              <p className="mt-1 text-xs text-muted-foreground">
                Painel administrativo — conecte-se para continuar
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4" style={{ animationDelay: '120ms' }}>
            <div className="space-y-2">
              <Label htmlFor="email" className="text-xs">
                E-mail
              </Label>
              <div className="relative">
                <User
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  required
                  placeholder="voce@empresa.com"
                  className="pl-9"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="password" className="text-xs">
                Senha
              </Label>
              <div className="relative">
                <Lock
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  placeholder="••••••••"
                  className="pl-9"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                />
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive animate-in fade-in slide-in-from-top-1"
              >
                {error}
              </div>
            )}

            <Button
              type="submit"
              disabled={loading}
              className="group relative mt-2 w-full overflow-hidden bg-gradient-to-r from-violet-600 to-cyan-500 font-semibold text-white shadow-lg shadow-violet-600/25 transition-all duration-300 hover:shadow-xl hover:shadow-violet-600/40 motion-safe:hover:scale-[1.02] active:scale-[0.98]"
            >
              {loading ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  Entrando…
                </>
              ) : (
                <>
                  <Sparkles
                    className="size-4 transition-transform duration-300 group-hover:scale-110"
                    aria-hidden="true"
                  />
                  Entrar no painel
                </>
              )}
            </Button>
          </form>

          <p className="mt-4 flex items-center justify-center gap-1.5 text-[11px] text-muted-foreground">
            <ShieldCheck className="size-3.5 text-emerald-500" aria-hidden="true" />
            Autenticação segura via PocketBase
          </p>
        </div>
      </div>
    </div>
  )
}
