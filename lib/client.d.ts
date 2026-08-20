window.__ModuleLoader__.load({ id: "dsh-plugin-weave", factory: (require) => { var module = { exports: {} }; var exports = module.exports;
import { ClientContext, ISessions } from "@deepseek-ai/dsh-client-runtime/client";
import { ConvViewProps } from "@deepseek-ai/dsh-client-ui-conversation/client";
//#region src/protocol.d.ts
declare const WEAVE_STATE_VERSION: 3;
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
//#endregion
//#region src/client/index.d.ts
declare const inject: string[];
declare const BETTER_SIDEBAR_TAB_ID = "dsh-plugin-weave:mindscape";
interface ViewActions {
  readonly sessions: ISessions;
  openSession(sessionId: string): void;
  runCommand(sessionId: string, command: WeaveCommand): Promise<void>;
  sendPrompt(sessionId: string, prompt: string): Promise<void>;
  forkSession(parent: WeaveProjection, title: string): Promise<string>;
}
interface WeaveViewProps extends ConvViewProps, ViewActions {}
declare function apply(ctx: ClientContext): void;
declare function WeaveView(props: WeaveViewProps & {
  compact?: boolean;
}): import("react").JSX.Element;
//#endregion
export { BETTER_SIDEBAR_TAB_ID, WeaveView, apply, inject };
return module.exports; } });
//# sourceMappingURL=client.d.ts.map