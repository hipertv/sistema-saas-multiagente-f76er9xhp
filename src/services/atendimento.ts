import pb from '@/lib/pocketbase/client'
import type { AgentConversation, AgentMessage } from '@/types/ai'

const BASE = '/backend/v1/atendimento'

export interface ChatResult {
  success: boolean
  conversation_id: string
  agent_slug: string
  reply: string
  handoff: boolean
  status: string
  message?: string
}

/** Envia uma mensagem ao agente do canal e devolve a resposta (com memória). */
export async function sendAgentMessage(payload: {
  conversation_id?: string
  contact_id?: string
  contact_name?: string
  contact_whatsapp?: string
  agent_slug: string
  message: string
}): Promise<ChatResult> {
  return (await pb.send(`${BASE}/chat`, { method: 'POST', body: payload })) as ChatResult
}

/** Lista as conversas do inbox. */
export async function getConversations(): Promise<AgentConversation[]> {
  const res = (await pb.send(`${BASE}/conversations`, { method: 'GET' })) as {
    conversations: AgentConversation[]
  }
  return res.conversations || []
}

/** Histórico de mensagens de uma conversa. */
export async function getMessages(conversationId: string): Promise<AgentMessage[]> {
  return await pb.collection('agent_messages').getFullList<AgentMessage>({
    filter: `conversation_id = "${conversationId}"`,
    sort: 'created',
  })
}

export async function markConversationRead(conversationId: string): Promise<void> {
  await pb.send(`${BASE}/mark-read`, { method: 'POST', body: { conversation_id: conversationId } })
}
