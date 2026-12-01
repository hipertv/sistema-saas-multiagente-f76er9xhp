import pb from '@/lib/pocketbase/client'
import type { Client, Reseller } from '@/types/iptv'

/**
 * Camada de escrita (CRUD) na API do painel Sigma.
 * TODAS as operações passam pelas rotas backend em pb_hooks
 * (pocketbase/hooks/iptv_saas.pb.js) — a chave/token do Sigma nunca
 * chega ao frontend. O backend grava a cópia local quando o Sigma
 * confirma a operação e registra o log de auditoria com autor,
 * alvo e resultado (sucesso ou erro real da API).
 */

export interface ClientWritePayload {
  username: string
  password?: string
  name?: string
  email?: string
  whatsapp?: string
  notes?: string
  package_id?: string
  server_id?: string
  plan_name?: string
  server_name?: string
  connections?: number
  is_trial?: boolean
  expires_at?: string
  /** ID do registro local (clients) para atualizar o registro certo. */
  id?: string
  /** ID do registro no Sigma, quando conhecido. */
  sigma_id?: string
  status?: string
}

export interface ResellerWritePayload {
  username: string
  password?: string
  name?: string
  email?: string
  contact_email?: string
  whatsapp?: string
  contact_whatsapp?: string
  notes?: string
  credits?: number
  role?: string
  status?: string
  id?: string
  sigma_id?: string
}

/** Payload do formulário "Novo Revendedor" do painel. */
export type CreateSigmaResellerPayload = Pick<
  ResellerWritePayload,
  'username' | 'password' | 'name' | 'whatsapp' | 'credits'
>

export interface SigmaMutationResult<T = unknown> {
  success: boolean
  message: string
  statusCode?: number
  data?: any
  client?: Client
  reseller?: Reseller
  [key: string]: any
}

function unwrapError(err: any, fallback: string): SigmaMutationResult {
  // PocketBase devolve o corpo da resposta em err.response (data)
  // quando a rota responde 4xx/5xx — preserva a mensagem real da API Sigma.
  const status: number | undefined =
    err?.status ?? err?.response?.status ?? err?.data?.code ?? undefined
  const message: string = err?.response?.message || err?.data?.message || err?.message || fallback
  return { success: false, statusCode: status, message, data: err?.data ?? undefined }
}

async function callHook<T>(path: string, body: Record<string, unknown>, fallback: string) {
  try {
    return await pb.send<SigmaMutationResult<T>>(path, {
      method: 'POST',
      body,
    })
  } catch (err: any) {
    return unwrapError(err, fallback) as SigmaMutationResult<T>
  }
}

// ---------------------------------------------------------------------------
// CLIENTES
// ---------------------------------------------------------------------------

export function createSigmaClient(payload: ClientWritePayload) {
  return callHook<Client>(
    '/backend/v1/sigma/clients/create',
    { ...payload },
    'Falha ao criar cliente no Sigma',
  )
}

export function updateSigmaClient(payload: ClientWritePayload) {
  return callHook<Client>(
    '/backend/v1/sigma/clients/update',
    { ...payload },
    'Falha ao atualizar cliente no Sigma',
  )
}

export function deleteSigmaClient(payload: { id?: string; username?: string; sigma_id?: string }) {
  return callHook<null>(
    '/backend/v1/sigma/clients/delete',
    { ...payload },
    'Falha ao excluir cliente no Sigma',
  )
}

// ---------------------------------------------------------------------------
// REVENDEDORES
// ---------------------------------------------------------------------------

export function createSigmaReseller(payload: ResellerWritePayload) {
  return callHook<Reseller>(
    '/backend/v1/sigma/resellers/create',
    { ...payload },
    'Falha ao criar revendedor no Sigma',
  )
}

export function updateSigmaReseller(payload: ResellerWritePayload) {
  return callHook<Reseller>(
    '/backend/v1/sigma/resellers/update',
    { ...payload },
    'Falha ao atualizar revendedor no Sigma',
  )
}

export function deleteSigmaReseller(payload: {
  id?: string
  username?: string
  sigma_id?: string
}) {
  return callHook<null>(
    '/backend/v1/sigma/resellers/delete',
    { ...payload },
    'Falha ao excluir revendedor no Sigma',
  )
}
