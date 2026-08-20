import { describe, expect, it } from 'vitest'
import { snapshotJsonValue, type SessionEvent } from '@deepseek-ai/dsh-session'
import {
  applyWeaveEvent,
  decodeCommand,
  encodeCommand,
  foldWeave,
  initialFoldState,
  selectedProposalText,
  type WeaveCommand,
} from '../src/domain.js'

function pair(command: WeaveCommand, start = 0, outcome: 'success' | 'error' = 'success'): SessionEvent[] {
  const commandId = `command-${start}`
  return [
    {
      type: 'command/run', seq: start, time: command.now,
      data: { commandId, name: 'weave', args: encodeCommand(command), source: { kind: 'user' } },
    },
    {
      type: 'command/done', seq: start + 1, time: command.now + 1,
      data: { commandId, kind: outcome },
    },
  ] as unknown as SessionEvent[]
}

describe('Weave command protocol', () => {
  it('round-trips canonical commands and rejects arbitrary input', () => {
    const command: WeaveCommand = { action: 'enable', sessionId: 'root', title: 'Main', now: 1 }
    expect(decodeCommand(encodeCommand(command))).toEqual(command)
    expect(decodeCommand('enable Main')).toBeUndefined()
    expect(decodeCommand('{"action":"enable"}')).toBeUndefined()
  })

  it('publishes mutations only after a successful command/done', () => {
    const command: WeaveCommand = { action: 'enable', sessionId: 'root', title: 'Main', now: 10 }
    let state = initialFoldState()
    state = applyWeaveEvent(state, pair(command)[0]!)
    expect(state.projection).toBeNull()
    state = applyWeaveEvent(state, pair(command)[1]!)
    expect(state.projection).toMatchObject({ rootSessionId: 'root', title: 'Main' })

    const failed = foldWeave(pair({ action: 'enable', sessionId: 'bad', title: 'Bad', now: 20 }, 0, 'error'), 'bad')
    expect(failed).toBeNull()
  })

  it('keeps each fork node local while preserving native lineage', () => {
    const root = pair({ action: 'enable', sessionId: 'root', title: 'Main', now: 1 })
    const child = [
      ...root,
      { type: 'session/end-seed', seq: 2, time: 2, data: {} } as unknown as SessionEvent,
      ...pair({
        action: 'adopt', sessionId: 'child', title: 'Alternative', rootSessionId: 'root',
        parentSessionId: 'root', now: 3,
      }, 3),
    ]
    const rootState = foldWeave(root, 'root')
    expect(rootState).toMatchObject({ sessionId: 'root' })
    expect(rootState).not.toHaveProperty('parentSessionId')
    expect(foldWeave(child, 'child')).toMatchObject({
      sessionId: 'child', rootSessionId: 'root', parentSessionId: 'root', title: 'Alternative',
    })
  })

  it('filters inherited commands by the receiving Session identity', () => {
    const events = [
      ...pair({ action: 'enable', sessionId: 'root', title: 'Main', now: 1 }),
      { type: 'session/end-seed', seq: 2, time: 2, data: {} } as unknown as SessionEvent,
    ]
    expect(foldWeave(events, 'child')).toBeNull()
  })

  it('preserves projection state across a persisted Session replay boundary', () => {
    const events = [
      ...pair({ action: 'enable', sessionId: 'root', title: 'Main', now: 1 }),
      { type: 'session/end-seed', seq: 2, time: 2, data: {} } as unknown as SessionEvent,
    ]
    let state = initialFoldState()
    for (const event of events) state = applyWeaveEvent(state, event)
    expect(state.projection).toMatchObject({ sessionId: 'root', title: 'Main' })
    expect(Object.keys(state.pending)).toHaveLength(0)
  })

  it('keeps in-flight fold state losslessly JSON-serializable for persisted projection caches', () => {
    const command: WeaveCommand = { action: 'enable', sessionId: 'root', title: 'Main', now: 10 }
    const pending = applyWeaveEvent(initialFoldState(), pair(command)[0]!)
    expect(snapshotJsonValue(pending)).toEqual(pending)
  })

  it('supports nested branches and multiple idempotent harvests', () => {
    const events = [
      ...pair({ action: 'enable', sessionId: 'root', title: 'Main', now: 1 }, 0),
      ...pair({ action: 'adopt', sessionId: 'child', title: 'Child', rootSessionId: 'root', parentSessionId: 'root', now: 3 }, 2),
      ...pair({ action: 'adopt', sessionId: 'grand', title: 'Grandchild', rootSessionId: 'root', parentSessionId: 'child', now: 5 }, 4),
      ...pair({ action: 'harvest', sessionId: 'grand', operationId: 'op-1', mode: 'discard', now: 7 }, 6),
      ...pair({ action: 'harvest', sessionId: 'grand', operationId: 'op-1', mode: 'discard', now: 9 }, 8),
      ...pair({ action: 'harvest', sessionId: 'grand', operationId: 'op-2', mode: 'full', now: 11 }, 10),
    ]
    const state = foldWeave(events, 'grand')
    expect(state).toMatchObject({ parentSessionId: 'child', rootSessionId: 'root', status: 'harvested' })
    expect(state?.harvests.map(item => item.operationId)).toEqual(['op-1', 'op-2'])
  })

  it('preserves stable selected proposal ids', () => {
    const events = [
      ...pair({ action: 'enable', sessionId: 'root', title: 'Main', now: 1 }, 0),
      ...pair({ action: 'adopt', sessionId: 'child', title: 'Child', rootSessionId: 'root', parentSessionId: 'root', now: 3 }, 2),
      ...pair({
        action: 'proposal', sessionId: 'child', now: 5,
        proposal: {
          id: 'p1', kind: 'selected', createdAt: 5,
          candidates: [{ id: 'cost', text: 'Keep the cheaper route.' }, { id: 'risk', text: 'Book early.' }],
        },
      }, 4),
    ]
    const state = foldWeave(events, 'child')
    expect(state).not.toBeNull()
    expect(selectedProposalText(state!, ['risk'])).toBe('- Book early.')
    expect(() => selectedProposalText(state!, ['missing'])).toThrow(/unknown proposal id/i)
  })
})
