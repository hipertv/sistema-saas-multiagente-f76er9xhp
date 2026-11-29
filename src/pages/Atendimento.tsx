import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { getConversations, getMessages, sendMessage } from '@/services/atendimento'
import { AGENT_DEFS, type AgentConversation, type AgentMessage } from '@/types/ai'

const AGENT_COLOR: Record<string, string> = {
  vendas: 'border-orange-500/40 bg-orange-500/10 text-orange-400',
  suporte: 'border-sky-500/40 bg-sky-500/10 text-sky-400',
  financeiro: 'border-violet-500/40 bg-violet-500/10 text-violet-400',
  humano: 'border-lime-500/40 bg-lime-500/10 text-lime-400',
}

export default function Atendimento() {
  const [conversations, setConversations] = useState<AgentConversation[]>([])
  const [selected, setSelected] = useState<AgentConversation | null>(null)
  const [messages, setMessages] = useState<AgentMessage[]>([])
  const [loading, setLoading] = useState(true)
  const [loadingMsgs, setLoadingMsgs] = useState(false)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [agentOverride, setAgentOverride] = useState<'vendas' | 'suporte' | 'financeiro' | ''>('')
  const bottomRef = useRef<HTMLDivElement>(null)

  const load = useCallback(async () => {
    try {
      const convs = await getConversations()
      setConversations(convs)
      if (!selected && convs.length > 0) setSelected(convs[0])
    } catch (err) {
      toast.error('Não foi possível carregar as conversas', {
        description: String((err as Error).message),
      })
    } finally {
      setLoading(false)
    }
  }, [selected])

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const loadMessages = useCallback(async (conv: AgentConversation) => {
    setLoadingMsgs(true)
    try {
      setMessages(await getMessages(conv.id))
    } catch (err) {
      toast.error('Erro ao carregar mensagens', { description: String((err as Error).message) })
    } finally {
      setLoadingMsgs(false)
    }
  }, [])

  useEffect(() => {
    if (selected) loadMessages(selected)
  }, [selected, loadMessages])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  async function handleSend() {
    if (!selected || !draft.trim()) return
    setSending(true)
    try {
      const msg = await sendMessage({
        conversation_id: selected.id,
        content: draft,
        agent: agentOverride || undefined,
      })
      setMessages((prev) => [...prev, msg])
      setDraft('')
      await load()
    } catch (err) {
      toast.error('Erro ao enviar', { description: String((err as Error).message) })
    } finally {
      setSending(false)
    }
  }

  async function handleHandoff() {
    if (!selected) return
    setSending(true)
    try {
      const conv = await (await import('@/services/atendimento')).takeOver(selected.id)
      toast.success('Conversa assumida por um humano', {
        description: 'O agente de IA não responde mais até você liberar.',
      })
      setSelected(conv)
      await load()
    } catch (err) {
      toast.error('Erro no handoff', { description: String((err as Error).message) })
    } finally {
      setSending(false)
    }
  }

  async function handleRelease() {
    if (!selected) return
    setSending(true)
    try {
      const conv = await (await import('@/services/atendimento')).release(selected.id)
      toast.success('Agente de IA retomou a conversa')
      setSelected(conv)
      await load()
    } catch (err) {
      toast.error('Erro ao liberar', { description: String((err as Error).message) })
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-bold gradient-text">Atendimento Multiagentes</h1>
        <p className="text-sm text-muted-foreground">
          Conversas roteadas entre os agentes de Vendas, Suporte e Financeiro, com memória por
          contato e handoff humano.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
        <Card className="h-fit">
          <div className="space-y-1 p-3">
            {loading && <Skeleton className="h-16" />}
            {!loading && conversations.length === 0 && (
              <p className="py-6 text-center text-sm text-muted-foreground">
                Nenhuma conversa ainda. Elas surgem quando um contato manda mensagem (webhook
                Evolution ou teste aqui).
              </p>
            )}
            {conversations.map((c) => (
              <button
                key={c.id}
                onClick={() => setSelected(c)}
                className={cn(
                  'w-full rounded-lg px-3 py-2 text-left transition-colors hover:bg-white/10',
                  selected?.id === c.id && 'nav-pill-active',
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-sm font-medium">
                    {c.contact_name || c.contact_phone}
                  </p>
                  {c.human_takeover && (
                    <Badge className="border-lime-500/30 bg-lime-500/10 text-lime-400">
                      humano
                    </Badge>
                  )}
                </div>
                <div className="mt-1 flex items-center gap-1.5">
                  <Badge
                    variant="outline"
                    className={cn(
                      'text-[10px]',
                      AGENT_COLOR[c.current_agent] || 'border-white/10 text-muted-foreground',
                    )}
                  >
                    {c.current_agent}
                  </Badge>
                  <span className="text-[10px] text-muted-foreground">{c.message_count} msg</span>
                </div>
              </button>
            ))}
          </div>
        </Card>

        <Card className="flex min-h-[480px] flex-col">
          {!selected ? (
            <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
              Selecione uma conversa à esquerda.
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between border-b border-white/10 p-3">
                <div>
                  <p className="text-sm font-semibold">
                    {selected.contact_name || selected.contact_phone}
                  </p>
                  <Badge
                    variant="outline"
                    className={cn('mt-1 text-[10px]', AGENT_COLOR[selected.current_agent])}
                  >
                    {selected.current_agent}
                  </Badge>
                </div>
                {selected.human_takeover ? (
                  <Button variant="outline" size="sm" onClick={handleRelease} disabled={sending}>
                    Liberar para IA
                  </Button>
                ) : (
                  <Button variant="outline" size="sm" onClick={handleHandoff} disabled={sending}>
                    Assumir (humano)
                  </Button>
                )}
              </div>

              <div className="flex-1 space-y-2 overflow-y-auto p-4">
                {loadingMsgs && <Skeleton className="h-24" />}
                {!loadingMsgs && messages.length === 0 && (
                  <p className="py-8 text-center text-sm text-muted-foreground">
                    Sem mensagens nesta conversa.
                  </p>
                )}
                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={cn('flex', m.direction === 'IN' ? 'justify-start' : 'justify-end')}
                  >
                    <div
                      className={cn(
                        'max-w-[75%] rounded-xl px-3 py-2 text-sm',
                        m.direction === 'IN'
                          ? 'bg-white/5'
                          : 'bg-gradient-to-br from-orange-600/80 to-fuchsia-600/80 text-white',
                      )}
                    >
                      <div className="mb-0.5 text-[10px] uppercase tracking-wide opacity-60">
                        {m.author_label || (m.direction === 'IN' ? 'contato' : 'agente')}
                      </div>
                      <p className="whitespace-pre-wrap">{m.content}</p>
                      {m.audio_url && <audio controls src={m.audio_url} className="mt-2 w-56" />}
                    </div>
                  </div>
                ))}
                <div ref={bottomRef} />
              </div>

              <div className="flex items-center gap-2 border-t border-white/10 p-3">
                <select
                  value={agentOverride}
                  onChange={(e) => setAgentOverride(e.target.value)}
                  className="rounded-md border border-white/10 bg-zinc-900 px-2 py-2 text-xs"
                  aria-label="Agente responsável"
                >
                  <option value="">automático</option>
                  {AGENT_DEFS.filter((a) => a.key !== 'sdr').map((a) => (
                    <option key={a.key} value={a.key}>
                      {a.label}
                    </option>
                  ))}
                </select>
                <Input
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault()
                      handleSend()
                    }
                  }}
                  placeholder={
                    selected.human_takeover
                      ? 'Mensagem do atendente humano…'
                      : 'Mensagem para o agente…'
                  }
                  aria-label="Mensagem"
                />
                <Button
                  onClick={handleSend}
                  disabled={sending || !draft.trim()}
                  className="btn-bold shrink-0"
                >
                  {sending ? '…' : 'Enviar'}
                </Button>
              </div>
            </>
          )}
        </Card>
      </div>
    </div>
  )
}
