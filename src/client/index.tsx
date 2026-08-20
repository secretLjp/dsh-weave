import { useMemo, useState, useSyncExternalStore } from 'react'
import type { FormEvent } from 'react'
import type { ClientContext, ISessions, SessionId } from '@deepseek-ai/dsh-client-runtime/client'
import type { ConvViewProps } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { BetterSidebarService, TabComponentProps } from 'dsh-better-sidebar'
import {
  encodeCommand,
  type HarvestMode,
  type WeaveCommand,
  type WeaveProjection,
} from '../protocol.js'

export const inject = ['slots', 'sessions']
export const BETTER_SIDEBAR_TAB_ID = 'dsh-plugin-weave:mindscape'

interface ViewActions {
  readonly sessions: ISessions
  openSession(sessionId: string): void
  runCommand(sessionId: string, command: WeaveCommand): Promise<void>
  sendPrompt(sessionId: string, prompt: string): Promise<void>
  forkSession(parent: WeaveProjection, title: string): Promise<string>
}

interface WeaveViewProps extends ConvViewProps, ViewActions {}

function actionsOf(sessions: ISessions): ViewActions {
  const sessionFace = (sessionId: string) => {
    const face = sessions.binding(sessionId as SessionId)?.session
    if (face === undefined) throw new Error(`Session ${sessionId} is unavailable; refresh the session list and retry.`)
    return face
  }
  return {
    sessions,
    openSession: sessionId => { sessions.open(sessionId as SessionId) },
    runCommand: async (sessionId, command) => {
      const result = await sessionFace(sessionId).command(`/weave ${encodeCommand(command)}`)
      if (!result.ok) throw new Error(result.error.message)
      if (!result.value.matched) throw new Error('The /weave host command is not mounted. Restart DeepSeek Harness.')
    },
    sendPrompt: async (sessionId, prompt) => {
      const result = await sessionFace(sessionId).prompt([{ type: 'text', text: prompt }], 'queue')
      if (!result.ok) throw new Error(result.error.message)
    },
    forkSession: async (parent, title) => {
      const childId = await sessions.fork({ sessionId: parent.sessionId as SessionId, increaseTitle: true })
      const command: WeaveCommand = {
        action: 'adopt',
        sessionId: childId,
        title,
        rootSessionId: parent.rootSessionId,
        parentSessionId: parent.sessionId,
        now: Date.now(),
      }
      const result = await sessionFace(childId).command(`/weave ${encodeCommand(command)}`)
      if (!result.ok || !result.value.matched) {
        throw new Error(result.ok ? 'The child was forked, but /weave is unavailable.' : result.error.message)
      }
      return childId
    },
  }
}

export function apply(ctx: ClientContext): void {
  const sessions = ctx.sessions as unknown as ISessions
  ctx.slots.inject('conversation.view', () => ctx.slots.register({
    name: 'conversation.view',
    id: 'weave',
    order: 18,
    label: '思维星图',
    inject: () => actionsOf(sessions),
  }, WeaveView))

  ctx.inject(['betterSidebar'], (scope: ClientContext) => {
    const sidebar = (scope as unknown as { betterSidebar: BetterSidebarService }).betterSidebar
    scope.effect(() => sidebar.registerTab({
      id: BETTER_SIDEBAR_TAB_ID,
      title: '思维星图',
      order: 35,
      single: true,
      icon: size => <WeaveIcon size={size} />,
      component: BetterSidebarWeave,
    }), 'weave: Better Sidebar tab')
  })
}

function BetterSidebarWeave({ ctx, scope }: TabComponentProps) {
  const sessions = (ctx as unknown as ClientContext).sessions as unknown as ISessions
  const binding = sessions.binding(scope.sessionId as SessionId)
  if (binding === undefined) return <div style={{ padding: 16 }}>Session unavailable.</div>
  const face = binding.session
  const useProjection = (<K extends string>(key: K) => useSyncExternalStore(
    listener => face.projections.faceOf(key as never)?.subscribe(listener) ?? (() => undefined),
    () => face.projections.faceOf(key as never)?.getSnapshot(),
  )) as WeaveViewProps['useProjection']
  const useSessions = (<S,>(selector: (snapshot: ReturnType<typeof sessions.list.getSnapshot>) => S): S => (
    useSyncExternalStore(listener => sessions.list.subscribe(listener), () => selector(sessions.list.getSnapshot()))
  )) as WeaveViewProps['useSessions']
  const useSession = (<S,>(selector: (snapshot: ReturnType<typeof face.getSnapshot>) => S): S => (
    useSyncExternalStore(listener => face.subscribe(listener), () => selector(face.getSnapshot()))
  )) as WeaveViewProps['useSession']
  return <WeaveView {...({
    sessionId: scope.sessionId,
    useProjection,
    useSessions,
    useSession,
    ...actionsOf(sessions),
  } as unknown as WeaveViewProps)} compact />
}

function WeaveIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
      <path d="M4 5.5 10 10m0 0 5-5M10 10l4 5" />
      <circle cx="4" cy="5.5" r="2" /><circle cx="15" cy="5" r="2" /><circle cx="14" cy="15" r="2" /><circle cx="10" cy="10" r="2" />
    </svg>
  )
}

function projectionOf(row: { projectionValues?: unknown } | undefined): WeaveProjection | null {
  const values = row?.projectionValues
  if (typeof values !== 'object' || values === null || !('weave' in values)) return null
  return (values as { weave?: WeaveProjection | null }).weave ?? null
}

function descendants(rootId: string, rows: Record<string, { parentId?: string; projectionValues?: unknown }>): WeaveProjection[] {
  const result: WeaveProjection[] = []
  const queue = [rootId]
  const seen = new Set<string>()
  while (queue.length > 0) {
    const id = queue.shift()
    if (id === undefined || seen.has(id)) continue
    seen.add(id)
    const projected = projectionOf(rows[id])
    if (projected !== null) result.push(projected)
    for (const [childId, row] of Object.entries(rows)) {
      if (row.parentId === id) queue.push(childId)
    }
  }
  return result
}

function proposalPrompt(kind: 'summary' | 'selected'): string {
  return kind === 'summary'
    ? [
        'Review only this branch’s work. Call weave_propose exactly once with kind="summary".',
        'Write a concise, self-contained conclusion suitable for explicit review before it is committed to the parent.',
        'Do not claim that anything has already been merged.',
      ].join('\n')
    : [
        'Review only this branch’s work. Call weave_propose exactly once with kind="selected".',
        'Return 3–7 independent useful conclusions. Give every candidate a short stable lowercase id and self-contained text.',
        'Do not claim that anything has already been merged.',
      ].join('\n')
}

export function WeaveView(props: WeaveViewProps & { compact?: boolean }) {
  const projected = props.useProjection('weave') as WeaveProjection | null | undefined
  // A just-forked child may briefly receive a baseline folded from its
  // inherited seed before the local adopt command lands. Never render a
  // projection owned by another Session.
  const currentProjection = projected?.sessionId === props.sessionId ? projected : null
  const rows = props.useSessions(snapshot => snapshot.byId) as Record<string, { parentId?: string; running?: boolean; projectionValues?: unknown }>
  const tree = useMemo(
    () => currentProjection === null || currentProjection === undefined
      ? []
      : descendants(currentProjection.rootSessionId, rows),
    [currentProjection, rows],
  )
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const selected = tree.find(node => node.sessionId === selectedId) ?? currentProjection ?? null
  const [title, setTitle] = useState('新方向')
  const [prompt, setPrompt] = useState('')
  const [selectedItems, setSelectedItems] = useState<Set<string>>(new Set())
  const [confirmMode, setConfirmMode] = useState<HarvestMode | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const run = async (operation: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try { await operation() } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)) } finally { setBusy(false) }
  }

  if (currentProjection === null || currentProjection === undefined) {
    return (
      <main className="wv-empty">
        <style>{styles}</style>
        <WeaveIcon size={36} />
        <p className="wv-kicker">WEAVE · HARNESS NATIVE</p>
        <h1>给这段对话一条自己的支线。</h1>
        <p>分支使用 DeepSeek Harness 原生 Session fork。只有你确认收割的内容会进入父层；不需要额外数据库。</p>
        <button disabled={busy} onClick={() => void run(async () => {
          await props.runCommand(props.sessionId, {
            action: 'enable', sessionId: props.sessionId, title: '主线', now: Date.now(),
          })
        })}>启用思维星图</button>
        {error && <p role="alert" className="wv-error">{error}</p>}
      </main>
    )
  }

  const candidates = selected?.proposal?.kind === 'selected' ? selected.proposal.candidates ?? [] : []
  const confirm = async () => {
    if (selected === null || confirmMode === null) return
    const command: WeaveCommand = {
      action: 'harvest',
      sessionId: selected.sessionId,
      operationId: `harvest-${globalThis.crypto.randomUUID()}`,
      mode: confirmMode,
      ...(confirmMode === 'selected' ? { selectedIds: [...selectedItems] } : {}),
      now: Date.now(),
    }
    await props.runCommand(selected.sessionId, command)
    setConfirmMode(null)
  }

  return (
    <main className={`wv-shell${props.compact ? ' is-compact' : ''}`}>
      <style>{styles}</style>
      <header>
        <div><p className="wv-kicker">WEAVE · {tree.length} NODES</p><h1>{selected?.title ?? '思维星图'}</h1></div>
        {selected && <span className={`wv-status ${selected.status}`}>{rows[selected.sessionId]?.running ? '运行中' : selected.status === 'active' ? '探索中' : '已收割'}</span>}
      </header>

      <div className="wv-grid">
        <section className="wv-tree" aria-label="Conversation branch tree">
          {tree.map(node => {
            const depth = lineageDepth(node, tree)
            return (
              <button key={node.sessionId} className={node.sessionId === selected?.sessionId ? 'selected' : ''}
                style={{ marginLeft: depth * 18 }} onClick={() => setSelectedId(node.sessionId)}>
                <span className="wv-dot" />
                <span><strong>{node.title}</strong><small>{node.harvests.length} 次收割 · {node.sessionId.slice(0, 12)}</small></span>
              </button>
            )
          })}
          {selected && (
            <form className="wv-inline" onSubmit={(event) => {
              event.preventDefault()
              void run(async () => { const id = await props.forkSession(selected, title.trim()); setSelectedId(id) })
            }}>
              <input value={title} onChange={event => setTitle(event.currentTarget.value)} aria-label="新分支标题" />
              <button disabled={busy || !title.trim()}>＋ 分支</button>
            </form>
          )}
        </section>

        {selected && <section className="wv-inspector">
          <div className="wv-actions">
            <button onClick={() => props.openSession(selected.sessionId)}>进入对话</button>
            <button disabled={busy} onClick={() => void run(async () => props.sendPrompt(selected.sessionId, proposalPrompt('summary')))}>生成摘要</button>
            <button disabled={busy} onClick={() => void run(async () => props.sendPrompt(selected.sessionId, proposalPrompt('selected')))}>生成精选</button>
          </div>

          <article className="wv-preview">
            <h2>待确认提案</h2>
            {selected.proposal?.kind === 'summary' && <p>{selected.proposal.summary}</p>}
            {selected.proposal?.kind === 'selected' && candidates.map(candidate => (
              <label key={candidate.id}>
                <input type="checkbox" checked={selectedItems.has(candidate.id)} onChange={event => {
                  const next = new Set(selectedItems)
                  event.currentTarget.checked ? next.add(candidate.id) : next.delete(candidate.id)
                  setSelectedItems(next)
                }} />
                <span><strong>{candidate.id}</strong>{candidate.text}</span>
              </label>
            ))}
            {selected.proposal === undefined && <p className="wv-muted">让 Agent 生成摘要或候选结论；生成只创建预览，不会写入父层。</p>}
          </article>

          <div className="wv-harvest" aria-label="收割方式">
            <button onClick={() => setConfirmMode('discard')}>丢弃</button>
            <button disabled={selected.proposal?.kind !== 'summary'} onClick={() => setConfirmMode('summary')}>摘要</button>
            <button disabled={selected.proposal?.kind !== 'selected' || selectedItems.size === 0} onClick={() => setConfirmMode('selected')}>精选</button>
            <button onClick={() => setConfirmMode('full')}>全量</button>
          </div>

          <form className="wv-composer" onSubmit={(event: FormEvent) => {
            event.preventDefault()
            const value = prompt.trim()
            if (!value) return
            void run(async () => { await props.sendPrompt(selected.sessionId, value); setPrompt('') })
          }}>
            <textarea value={prompt} onChange={event => setPrompt(event.currentTarget.value)} placeholder="在选中分支继续探索…" />
            <button disabled={busy || !prompt.trim()}>发送到分支</button>
          </form>

          <details><summary>收割历史（{selected.harvests.length}）</summary>
            {selected.harvests.map(harvest => <p key={harvest.operationId}>{harvest.mode} · {new Date(harvest.createdAt).toLocaleString()}</p>)}
          </details>
          {error && <p role="alert" className="wv-error">{error}</p>}
        </section>}
      </div>

      {confirmMode !== null && selected && <div className="wv-modal" role="dialog" aria-modal="true" aria-label="确认收割">
        <div><h2>确认以“{modeLabel(confirmMode)}”收割？</h2>
          <p>{confirmMode === 'discard' ? '父层不会新增任何内容，分支记录仍保留。' : '以下操作会把经确认的内容写成父 Session 的插件来源消息，但不会自动唤醒父 Agent。'}</p>
          <div className="wv-actions"><button onClick={() => setConfirmMode(null)}>取消</button><button disabled={busy} onClick={() => void run(confirm)}>确认</button></div>
        </div>
      </div>}
    </main>
  )
}

function lineageDepth(node: WeaveProjection, nodes: readonly WeaveProjection[]): number {
  let depth = 0
  let parent = node.parentSessionId
  const seen = new Set<string>()
  while (parent !== undefined && !seen.has(parent)) {
    seen.add(parent)
    depth += 1
    parent = nodes.find(candidate => candidate.sessionId === parent)?.parentSessionId
  }
  return depth
}

function modeLabel(mode: HarvestMode): string {
  return ({ discard: '丢弃', summary: '摘要', selected: '精选', full: '全量' } as const)[mode]
}

const styles = `
  .wv-shell,.wv-empty{box-sizing:border-box;min-height:100%;padding:24px;color:var(--dsw-alias-label-primary,#e8ecff);background:radial-gradient(circle at 78% 8%,rgba(93,78,255,.18),transparent 32%),#080b17;font:14px/1.55 ui-sans-serif,system-ui}.wv-shell *,.wv-empty *{box-sizing:border-box}.wv-shell header{display:flex;align-items:center;justify-content:space-between;margin-bottom:18px}.wv-shell h1,.wv-empty h1{margin:2px 0;font-size:24px}.wv-kicker{margin:0;color:#8c95ff;font-size:11px;letter-spacing:.18em}.wv-status{padding:5px 10px;border:1px solid #4f5f9a;border-radius:999px;color:#aeb8e8}.wv-status.harvested{border-color:#8b56d8;color:#d0a8ff}.wv-grid{display:grid;grid-template-columns:minmax(220px,34%) 1fr;gap:14px}.wv-tree,.wv-inspector,.wv-preview{border:1px solid #242c4c;border-radius:14px;background:rgba(13,18,37,.86)}.wv-tree{padding:10px;min-height:420px}.wv-tree>button{width:calc(100% - 4px);display:flex;gap:10px;align-items:center;padding:9px 10px;border:0;border-radius:9px;background:transparent;color:inherit;text-align:left;cursor:pointer}.wv-tree>button.selected{background:#252b67}.wv-tree small{display:block;color:#7680a8}.wv-dot{width:9px;height:9px;border-radius:50%;background:#7770ff;box-shadow:0 0 10px #7770ff}.wv-inspector{padding:16px}.wv-actions,.wv-harvest{display:flex;gap:8px;flex-wrap:wrap}.wv-shell button,.wv-empty button{border:1px solid #394477;border-radius:8px;padding:8px 11px;background:#171d3d;color:#e8ecff;cursor:pointer}.wv-shell button:disabled,.wv-empty button:disabled{opacity:.42;cursor:not-allowed}.wv-preview{margin:14px 0;padding:14px}.wv-preview h2,.wv-modal h2{margin:0 0 8px;font-size:15px}.wv-preview label{display:flex;gap:9px;margin:9px 0}.wv-preview label span{display:grid;gap:2px}.wv-preview label strong{color:#aeb5ff}.wv-muted{color:#8089ad}.wv-harvest button:nth-child(2),.wv-harvest button:nth-child(3){border-color:#635cff}.wv-inline{display:flex;gap:6px;margin-top:12px}.wv-inline input,.wv-composer textarea{width:100%;border:1px solid #30395f;border-radius:8px;background:#0b1024;color:inherit;padding:9px}.wv-composer{display:grid;gap:8px;margin-top:14px}.wv-composer textarea{min-height:84px;resize:vertical}.wv-composer button{justify-self:end}.wv-error{color:#ff9ca8}.wv-empty{display:grid;place-content:center;justify-items:start;max-width:760px;margin:auto}.wv-empty>p{max-width:620px;color:#9aa4cc}.wv-modal{position:fixed;inset:0;z-index:1000;display:grid;place-items:center;padding:20px;background:rgba(0,0,0,.66)}.wv-modal>div{max-width:520px;padding:20px;border:1px solid #4b5590;border-radius:14px;background:#111731}.wv-shell.is-compact{padding:12px}.wv-shell.is-compact .wv-grid{grid-template-columns:1fr}.wv-shell.is-compact .wv-tree{min-height:180px}@media(max-width:760px){.wv-grid{grid-template-columns:1fr}.wv-tree{min-height:220px}}
`
