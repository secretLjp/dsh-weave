import { afterEach, describe, expect, it } from 'vitest'
import { Context, type Fiber } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { CommandId } from '@deepseek-ai/dsh-commands'
import CommandRuntime from '@deepseek-ai/dsh-commands'
import { createMessage, createUserMessage } from '@deepseek-ai/dsh-llm'
import SessionStore, { SessionId, type Session } from '@deepseek-ai/dsh-session'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import { foldWeave, encodeCommand, type WeaveCommand } from '../src/domain.js'
import { apply as applyWeave, inject as weaveInject, renderLocalTranscript } from '../src/index.js'

const fibers: Fiber[] = []
afterEach(async () => {
  for (const fiber of fibers.splice(0).reverse()) await fiber.dispose()
})

function appendCommand(session: Session, command: WeaveCommand, suffix: string): void {
  const commandId = CommandId(`weave-${suffix}`)
  session.append('command/run', {
    commandId,
    name: 'weave',
    args: encodeCommand(command),
    source: { kind: 'user' },
  })
  session.append('command/done', { commandId, kind: 'success' })
}

describe('DeepSeek Harness rc8 contracts', () => {
  it('mounts as a Cordis composition and serves the standard projection', async () => {
    const context = new Context()
    fibers.push(await context.plugin(SessionStore))
    fibers.push(await context.plugin(SessionProjectionRegistry))
    fibers.push(await context.plugin(SystemPrompt, {}))
    fibers.push(await context.plugin(CommandRuntime))
    fibers.push(await context.plugin(ToolRuntime, {}))
    fibers.push(await context.plugin(Object.assign(applyWeave, { inject: weaveInject })))

    const session = context.sessions.create(SessionId('mounted'))
    appendCommand(session, { action: 'enable', sessionId: session.id, title: 'Mounted', now: 1 }, 'mounted')
    expect(context.weave.state(session)).toMatchObject({ sessionId: session.id, title: 'Mounted' })
    expect(context.sessionProjections.snapshot(session).values.weave).toMatchObject({
      sessionId: session.id, title: 'Mounted',
    })
    expect(context.tools.get('weave_propose')).toBeDefined()
  })

  it('uses official fork lineage and excludes the seed from full harvest text', async () => {
    const context = new Context()
    fibers.push(await context.plugin(SessionStore))

    const root = context.sessions.create(SessionId('root'), { meta: { cwd: '/tmp/weave-test' } })
    root.append('turn/start', { turn: 1 })
    root.append('user/message', createUserMessage({
      content: [{ type: 'text', text: 'root-only context' }], source: { kind: 'user' },
    }), { surfaceOp: 'append' })
    root.append('assistant/message', {
      turn: 1,
      step: 1,
      message: createMessage({
        role: 'assistant',
        content: [{ type: 'text', text: 'root-only answer' }],
        source: { kind: 'model', provider: 'test', model: 'test' },
      }),
    }, { surfaceOp: 'append' })
    root.append('turn/end', { turn: 1, reason: { kind: 'completed' } })
    appendCommand(root, { action: 'enable', sessionId: root.id, title: 'Main', now: 10 }, 'enable')

    const child = context.sessions.fork(root, root.events.at(-1)!.seq, SessionId('child'))
    expect(child.header).toMatchObject({ parentSession: root.id, seedLength: root.events.length })
    expect(child.events.at(root.events.length)?.type).toBe('session/end-seed')
    expect(foldWeave(child.events, child.id)).toBeNull()
    appendCommand(child, {
      action: 'adopt', sessionId: child.id, title: 'Alternative', rootSessionId: root.id,
      parentSessionId: root.id, now: 20,
    }, 'adopt')
    child.append('turn/start', { turn: 2 })
    child.append('user/message', createUserMessage({
      content: [{ type: 'text', text: 'branch-only question' }], source: { kind: 'user' },
    }), { surfaceOp: 'append' })
    child.append('assistant/message', {
      turn: 2,
      step: 1,
      message: createMessage({
        role: 'assistant',
        content: [{ type: 'text', text: 'branch-only conclusion' }],
        source: { kind: 'model', provider: 'test', model: 'test' },
      }),
    }, { surfaceOp: 'append' })
    child.append('turn/end', { turn: 2, reason: { kind: 'completed' } })

    expect(foldWeave(child.events, child.id)).toMatchObject({
      rootSessionId: root.id, sessionId: child.id, parentSessionId: root.id, title: 'Alternative',
    })
    expect(renderLocalTranscript(child)).toContain('branch-only question')
    expect(renderLocalTranscript(child)).toContain('branch-only conclusion')
    expect(renderLocalTranscript(child)).not.toContain('root-only')
  })

  it('does not duplicate a parent harvest when a retry follows the parent write', async () => {
    const context = new Context()
    fibers.push(await context.plugin(SessionStore))
    fibers.push(await context.plugin(SessionProjectionRegistry))
    fibers.push(await context.plugin(SystemPrompt, {}))
    fibers.push(await context.plugin(CommandRuntime))
    fibers.push(await context.plugin(ToolRuntime, {}))
    fibers.push(await context.plugin(Object.assign(applyWeave, { inject: weaveInject })))

    const root = context.sessions.create(SessionId('retry-root'))
    appendCommand(root, { action: 'enable', sessionId: root.id, title: 'Main', now: 1 }, 'retry-enable')
    const child = context.sessions.fork(root, root.events.at(-1)!.seq, SessionId('retry-child'))
    appendCommand(child, {
      action: 'adopt', sessionId: child.id, title: 'Retry branch', rootSessionId: root.id,
      parentSessionId: root.id, now: 2,
    }, 'retry-adopt')
    child.append('user/message', createUserMessage({
      content: [{ type: 'text', text: 'branch material' }], source: { kind: 'user' },
    }), { surfaceOp: 'append' })

    const command: WeaveCommand = {
      action: 'harvest', sessionId: child.id, operationId: 'retry-op', mode: 'full', now: 3,
    }
    const agent = { session: child } as Agent
    expect(context.weave.execute(agent, command)).toMatch(/Committed full harvest/)
    const sizeAfterFirstWrite = root.events.length
    expect(context.weave.execute(agent, command)).toMatch(/already present/)
    expect(root.events).toHaveLength(sizeAfterFirstWrite)
  })
})
