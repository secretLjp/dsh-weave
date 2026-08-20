import { a as WEAVE_STATE_VERSION, c as WeaveHarvest, d as encodeCommand, i as WEAVE_PROJECTION, l as WeaveProjection, n as NodeStatus, o as WeaveCandidate, r as WEAVE_COMMAND, s as WeaveCommand, t as HarvestMode, u as WeaveProposal } from "./protocol-BvsahTCt.js";
import { WeaveFoldState, applyWeaveEvent, decodeCommand, foldWeave, initialFoldState, selectedProposalText } from "./domain.js";
import { Context, Service } from "@deepseek-ai/cordis";
import { Session } from "@deepseek-ai/dsh-session";
import { Agent } from "@deepseek-ai/dsh-agent";
//#region src/index.d.ts
declare const name = "weave";
declare const inject: string[];
declare module '@deepseek-ai/cordis' {
  interface Context {
    weave: WeaveService;
  }
}
declare function renderLocalTranscript(session: Session): string;
/** Public Cordis service: one typed owner for state reads and semantic harvest commits. */
declare class WeaveService extends Service {
  constructor(ctx: Context);
  state(session: Session): WeaveProjection | null;
  execute(agent: Agent, command: WeaveCommand): string;
  private harvest;
}
declare function apply(ctx: Context): void;
//#endregion
export { HarvestMode, NodeStatus, WEAVE_COMMAND, WEAVE_PROJECTION, WEAVE_STATE_VERSION, WeaveCandidate, WeaveCommand, WeaveFoldState, WeaveHarvest, WeaveProjection, WeaveProposal, WeaveService, apply, applyWeaveEvent, decodeCommand, encodeCommand, foldWeave, initialFoldState, inject, name, renderLocalTranscript, selectedProposalText };
//# sourceMappingURL=index.d.ts.map