import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { Toaster } from '@/components/ui/sonner'
import { ThemeProvider } from '@/components/ThemeProvider'
import { AuthProvider } from '@/contexts/AuthContext'
import Layout from '@/components/Layout'
import Login from '@/pages/Login'
import Dashboard from '@/pages/Dashboard'
import Clientes from '@/pages/Clientes'
import Revendedores from '@/pages/Revendedores'
import PlanosServidores from '@/pages/PlanosServidores'
import Cobrancas from '@/pages/Cobrancas'
import Financeiro from '@/pages/Financeiro'
import RelatorioVendas from '@/pages/RelatorioVendas'
import Auditoria from '@/pages/Auditoria'
import Configuracoes from '@/pages/Configuracoes'
import NotFound from '@/pages/NotFound'

export default function App() {
  return (
    <ThemeProvider>
      <BrowserRouter>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route element={<Layout />}>
              <Route path="/" element={<Dashboard />} />
              <Route path="/dashboard" element={<Navigate to="/" replace />} />
              <Route path="/clientes" element={<Clientes />} />
              <Route path="/revendedores" element={<Revendedores />} />
              <Route path="/planos-servidores" element={<PlanosServidores />} />
              <Route path="/cobrancas" element={<Cobrancas />} />
              <Route path="/financeiro" element={<Financeiro />} />
              <Route path="/relatorio-vendas" element={<RelatorioVendas />} />
              <Route path="/auditoria" element={<Auditoria />} />
              <Route path="/configuracoes" element={<Configuracoes />} />
            </Route>
            <Route path="*" element={<NotFound />} />
          </Routes>
        </AuthProvider>
      </BrowserRouter>
      <Toaster richColors position="top-right" />
    </ThemeProvider>
  )
}
