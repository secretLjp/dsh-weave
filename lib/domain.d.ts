import { a as WEAVE_STATE_VERSION, c as WeaveHarvest, d as encodeCommand, i as WEAVE_PROJECTION, l as WeaveProjection, n as NodeStatus, o as WeaveCandidate, r as WEAVE_COMMAND, s as WeaveCommand, t as HarvestMode, u as WeaveProposal } from "./protocol-hRE2t3DK.js";
import { SessionEvent } from "@deepseek-ai/dsh-session";
//#region src/domain.d.ts
declare module '@deepseek-ai/dsh-session-projection/types' {
  interface SessionProjectionMap {
    weave: WeaveProjection | null;
  }
}
interface PendingCommand {
  readonly commandId: string;
  readonly command: WeaveCommand;
}
interface WeaveFoldState {
  readonly projection: WeaveProjection | null;
  readonly pending: Readonly<Record<string, PendingCommand>>;
}
declare function decodeCommand(raw: string): WeaveCommand | undefined;
declare function initialFoldState(): WeaveFoldState;
declare function applyWeaveEvent(state: WeaveFoldState, event: SessionEvent): WeaveFoldState;
declare function foldWeave(events: readonly SessionEvent[], sessionId: string): WeaveProjection | null;
declare function selectedProposalText(projection: WeaveProjection, selectedIds: readonly string[]): string;
//#endregion
export { HarvestMode, NodeStatus, WEAVE_COMMAND, WEAVE_PROJECTION, WEAVE_STATE_VERSION, WeaveCandidate, WeaveCommand, WeaveFoldState, WeaveHarvest, WeaveProjection, WeaveProposal, applyWeaveEvent, decodeCommand, encodeCommand, foldWeave, initialFoldState, selectedProposalText };
//# sourceMappingURL=domain.d.ts.map