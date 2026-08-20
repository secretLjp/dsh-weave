export const WEAVE_PROJECTION = 'weave' as const
export const WEAVE_COMMAND = 'weave' as const
export const WEAVE_STATE_VERSION = 1 as const

export type HarvestMode = 'discard' | 'summary' | 'selected' | 'full'
export type NodeStatus = 'active' | 'harvested'

export interface WeaveCandidate {
  readonly id: string
  readonly text: string
}

export interface WeaveProposal {
  readonly id: string
  readonly kind: 'summary' | 'selected'
  readonly createdAt: number
  readonly summary?: string
  readonly candidates?: readonly WeaveCandidate[]
}

export interface WeaveHarvest {
  readonly operationId: string
  readonly mode: HarvestMode
  readonly createdAt: number
  readonly parentSessionId?: string
  readonly selectedIds?: readonly string[]
  readonly content?: string
}

export interface WeaveProjection {
  readonly version: typeof WEAVE_STATE_VERSION
  readonly rootSessionId: string
  readonly sessionId: string
  readonly parentSessionId?: string
  readonly title: string
  readonly status: NodeStatus
  readonly createdAt: number
  readonly updatedAt: number
  readonly proposal?: WeaveProposal
  readonly harvests: readonly WeaveHarvest[]
}

export type WeaveCommand =
  | { readonly action: 'enable'; readonly sessionId: string; readonly title: string; readonly now: number }
  | {
      readonly action: 'adopt'
      readonly sessionId: string
      readonly title: string
      readonly rootSessionId: string
      readonly parentSessionId: string
      readonly now: number
    }
  | {
      readonly action: 'proposal'
      readonly sessionId: string
      readonly proposal: WeaveProposal
      readonly now: number
    }
  | {
      readonly action: 'harvest'
      readonly sessionId: string
      readonly operationId: string
      readonly mode: HarvestMode
      readonly selectedIds?: readonly string[]
      readonly now: number
    }
  | { readonly action: 'rename'; readonly sessionId: string; readonly title: string; readonly now: number }

export function encodeCommand(command: WeaveCommand): string {
  return JSON.stringify(command)
}
