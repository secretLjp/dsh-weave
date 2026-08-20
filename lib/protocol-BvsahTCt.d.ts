//#region src/protocol.d.ts
declare const WEAVE_PROJECTION: "weave";
declare const WEAVE_COMMAND: "weave";
declare const WEAVE_STATE_VERSION: 1;
type HarvestMode = 'discard' | 'summary' | 'selected' | 'full';
type NodeStatus = 'active' | 'harvested';
interface WeaveCandidate {
  readonly id: string;
  readonly text: string;
}
interface WeaveProposal {
  readonly id: string;
  readonly kind: 'summary' | 'selected';
  readonly createdAt: number;
  readonly summary?: string;
  readonly candidates?: readonly WeaveCandidate[];
}
interface WeaveHarvest {
  readonly operationId: string;
  readonly mode: HarvestMode;
  readonly createdAt: number;
  readonly parentSessionId?: string;
  readonly selectedIds?: readonly string[];
  readonly content?: string;
}
interface WeaveProjection {
  readonly version: typeof WEAVE_STATE_VERSION;
  readonly rootSessionId: string;
  readonly sessionId: string;
  readonly parentSessionId?: string;
  readonly title: string;
  readonly status: NodeStatus;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly proposal?: WeaveProposal;
  readonly harvests: readonly WeaveHarvest[];
}
type WeaveCommand = {
  readonly action: 'enable';
  readonly sessionId: string;
  readonly title: string;
  readonly now: number;
} | {
  readonly action: 'adopt';
  readonly sessionId: string;
  readonly title: string;
  readonly rootSessionId: string;
  readonly parentSessionId: string;
  readonly now: number;
} | {
  readonly action: 'proposal';
  readonly sessionId: string;
  readonly proposal: WeaveProposal;
  readonly now: number;
} | {
  readonly action: 'harvest';
  readonly sessionId: string;
  readonly operationId: string;
  readonly mode: HarvestMode;
  readonly selectedIds?: readonly string[];
  readonly now: number;
} | {
  readonly action: 'rename';
  readonly sessionId: string;
  readonly title: string;
  readonly now: number;
};
declare function encodeCommand(command: WeaveCommand): string;
//#endregion
export { WEAVE_STATE_VERSION as a, WeaveHarvest as c, encodeCommand as d, WEAVE_PROJECTION as i, WeaveProjection as l, NodeStatus as n, WeaveCandidate as o, WEAVE_COMMAND as r, WeaveCommand as s, HarvestMode as t, WeaveProposal as u };
//# sourceMappingURL=protocol-BvsahTCt.d.ts.map