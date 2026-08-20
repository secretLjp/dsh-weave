import { WEAVE_COMMAND, WEAVE_PROJECTION, WEAVE_STATE_VERSION, encodeCommand } from "./protocol.js";
import { applyWeaveEvent, decodeCommand, foldWeave, initialFoldState, selectedProposalText } from "./domain.js";
import { Service } from "@deepseek-ai/cordis";
import { boundContextSummary, createUserMessage } from "@deepseek-ai/dsh-llm";
import { SessionId } from "@deepseek-ai/dsh-session";
import { defineTool } from "@deepseek-ai/dsh-tools";
import { z } from "zod";
//#region src/index.ts
const name = "weave";
const inject = [
	"commands",
	"sessions",
	"sessionProjections",
	"systemPrompt",
	"tools"
];
const projectionSchema = z.custom((value) => value === null || typeof value === "object" && value !== null && "version" in value && value.version === 1);
const PLUGIN_ID = "dsh-plugin-weave";
function textOfEvent(event) {
	if (event.type !== "user/message" && event.type !== "assistant/message") return void 0;
	const message = event.type === "assistant/message" ? event.data.message : event.data;
	const text = message.content.filter((block) => block.type === "text").map((block) => block.text.trim()).filter(Boolean).join("\n");
	if (text.length === 0) return void 0;
	if (event.type === "user/message" && message.source.kind === "plugin" && message.source.plugin === PLUGIN_ID) return void 0;
	return `${event.type === "user/message" ? "User" : "Assistant"}:\n${text}`;
}
function renderLocalTranscript(session) {
	const start = session.header.seedLength ?? 0;
	const rows = session.events.slice(start).map(textOfEvent).filter((row) => row !== void 0);
	return rows.length === 0 ? "(No branch-local user or assistant messages.)" : rows.join("\n\n");
}
function renderHarvestMessage(state, mode, content, operationId) {
	return [
		`# Weave harvest: ${state.title}`,
		"",
		`- Mode: ${mode}`,
		`- Branch session: ${state.sessionId}`,
		`- Operation: ${operationId}`,
		"",
		content
	].join("\n");
}
function parentHasOperation(parent, operationId) {
	const marker = `- Operation: ${operationId}`;
	return parent.events.some((event) => {
		if (event.type !== "user/message") return false;
		if (event.data.source.kind !== "plugin" || event.data.source.plugin !== PLUGIN_ID) return false;
		return event.data.content.some((block) => block.type === "text" && block.text.includes(marker));
	});
}
function requireSameSession(command, agent) {
	if (command.sessionId !== agent.session.id) throw new Error("Weave command sessionId does not match the receiving Session");
}
function normalizeProposal(proposal) {
	if (proposal.kind === "summary") {
		const summary = proposal.summary?.trim();
		if (!summary) throw new Error("A summary proposal requires non-empty summary text");
		return {
			id: proposal.id,
			kind: "summary",
			createdAt: proposal.createdAt,
			summary
		};
	}
	const candidates = proposal.candidates?.map((candidate) => ({
		id: candidate.id.trim(),
		text: candidate.text.trim()
	}));
	if (candidates === void 0 || candidates.length === 0) throw new Error("A selected proposal requires at least one candidate");
	if (new Set(candidates.map((candidate) => candidate.id)).size !== candidates.length || candidates.some((candidate) => !candidate.id || !candidate.text)) throw new Error("Proposal candidate ids must be unique and every candidate must have text");
	return {
		id: proposal.id,
		kind: "selected",
		createdAt: proposal.createdAt,
		candidates
	};
}
/** Public Cordis service: one typed owner for state reads and semantic harvest commits. */
var WeaveService = class extends Service {
	constructor(ctx) {
		super(ctx, "weave");
	}
	state(session) {
		return foldWeave(session.events, session.id);
	}
	execute(agent, command) {
		requireSameSession(command, agent);
		const session = agent.session;
		const state = this.state(session);
		switch (command.action) {
			case "enable":
				if (state !== null) return `Weave is already enabled as “${state.title}”.`;
				return `Weave enabled as “${command.title}”.`;
			case "adopt":
				if (session.header.parentSession !== command.parentSessionId) throw new Error("Adopt parentSessionId does not match Harness fork lineage");
				return `Branch “${command.title}” adopted from ${command.parentSessionId}.`;
			case "rename":
				if (state === null) throw new Error("Enable Weave before renaming this node");
				return `Branch renamed to “${command.title}”.`;
			case "proposal":
				if (state === null) throw new Error("Enable Weave before recording a proposal");
				normalizeProposal(command.proposal);
				return command.proposal.kind === "summary" ? "Summary proposal is ready for review." : `${command.proposal.candidates?.length ?? 0} selectable proposal items are ready for review.`;
			case "harvest": return this.harvest(session, state, command);
		}
	}
	harvest(session, state, command) {
		if (state === null) throw new Error("Enable Weave before harvesting");
		if (state.harvests.some((harvest) => harvest.operationId === command.operationId)) return `Harvest ${command.operationId} was already committed.`;
		if (command.mode === "discard") return "Branch exploration discarded; no parent content was added.";
		const parentId = state.parentSessionId ?? session.header.parentSession;
		if (parentId === void 0) throw new Error("The root node has no parent to harvest into");
		const parent = this.ctx.sessions.get(SessionId(parentId));
		if (parent === void 0) throw new Error(`Parent session ${parentId} is not currently attached`);
		if (parentHasOperation(parent, command.operationId)) return `Harvest ${command.operationId} was already present in parent ${parentId}.`;
		let content;
		if (command.mode === "full") content = renderLocalTranscript(session);
		else if (command.mode === "summary") {
			const summary = state.proposal?.kind === "summary" ? state.proposal.summary : void 0;
			if (!summary) throw new Error("Generate and review a summary proposal before committing it");
			content = summary;
		} else content = selectedProposalText(state, command.selectedIds ?? []);
		parent.append("user/message", createUserMessage({
			content: [{
				type: "text",
				text: renderHarvestMessage(state, command.mode, content, command.operationId)
			}],
			source: {
				kind: "plugin",
				plugin: PLUGIN_ID,
				form: "notice",
				summary: boundContextSummary(`Harvested ${command.mode} from ${state.title}`)
			}
		}), { surfaceOp: "append" });
		return `Committed ${command.mode} harvest to parent ${parentId} without starting a new turn.`;
	}
};
function commandResult(ctx, invocation) {
	const command = decodeCommand(invocation.rawInput);
	if (command === void 0) return {
		kind: "error",
		text: "Invalid /weave payload. Use the Weave tab to create a canonical command."
	};
	try {
		return {
			kind: "success",
			text: ctx.weave.execute(invocation.agent, command)
		};
	} catch (error) {
		return {
			kind: "error",
			text: error instanceof Error ? error.message : String(error)
		};
	}
}
function requireToolAgent(exec) {
	if (exec.agent === void 0) throw new Error("weave_propose requires an Agent-scoped call");
	return exec.agent;
}
function apply(ctx) {
	new WeaveService(ctx);
	ctx.sessionProjections.register({
		key: WEAVE_PROJECTION,
		schema: projectionSchema,
		stateVersion: 1,
		init: initialFoldState,
		apply: applyWeaveEvent,
		view: (state) => state.projection
	});
	ctx.commands.register({
		name: WEAVE_COMMAND,
		description: "Manage Harness-native Weave conversation branches",
		input: { hint: "<canonical JSON payload>" },
		handler: (invocation) => commandResult(ctx, invocation)
	});
	ctx.tools.register(defineTool({
		name: "weave_propose",
		description: "Record a reviewable summary or stable-id candidate proposal for the current Weave branch. Do not commit it to the parent.",
		parameters: {
			kind: {
				type: "string",
				enum: ["summary", "selected"],
				required: true
			},
			summary: { type: "string" },
			candidates: {
				type: "array",
				items: {
					type: "object",
					additionalProperties: false,
					properties: {
						id: {
							type: "string",
							required: true
						},
						text: {
							type: "string",
							required: true
						}
					}
				}
			}
		},
		output: {
			schema: {
				type: "object",
				additionalProperties: false,
				properties: {
					ok: {
						type: "boolean",
						const: true,
						required: true
					},
					message: {
						type: "string",
						required: true
					}
				}
			},
			render: (_args, value) => [{
				type: "text",
				text: value.message
			}]
		},
		execute: async (args, exec) => {
			const agent = requireToolAgent(exec);
			const proposal = args.kind === "summary" ? {
				id: `proposal-${globalThis.crypto.randomUUID()}`,
				kind: "summary",
				createdAt: Date.now(),
				summary: args.summary ?? ""
			} : {
				id: `proposal-${globalThis.crypto.randomUUID()}`,
				kind: "selected",
				createdAt: Date.now(),
				candidates: args.candidates ?? []
			};
			const command = {
				action: "proposal",
				sessionId: agent.session.id,
				proposal: normalizeProposal(proposal),
				now: Date.now()
			};
			const execution = await ctx.commands.execute(agent, `/${WEAVE_COMMAND} ${encodeCommand(command)}`, [], exec.signal);
			if (execution?.result.kind !== "success") throw new Error(execution?.result.text ?? "Weave proposal command was not available");
			return {
				ok: true,
				message: execution.result.text ?? "Proposal recorded."
			};
		}
	}));
	ctx.systemPrompt.section({
		name: "weave:branching",
		order: 118,
		text: ({ agent }) => {
			if (agent === void 0) return "";
			const state = ctx.weave.state(agent.session);
			if (state === null) return "";
			return [
				`This Session is Weave node “${state.title}” (${state.sessionId}).`,
				"Keep exploration local to this Session. Never assume a branch result reached its parent.",
				"When the user requests a summary proposal, call weave_propose with kind=summary.",
				"When the user requests selectable conclusions, call weave_propose with kind=selected and stable concise ids.",
				"A proposal is only a preview. The user commits or discards it explicitly in the Weave UI."
			].join("\n");
		}
	});
}
//#endregion
export { WEAVE_COMMAND, WEAVE_PROJECTION, WEAVE_STATE_VERSION, WeaveService, apply, applyWeaveEvent, decodeCommand, encodeCommand, foldWeave, initialFoldState, inject, name, renderLocalTranscript, selectedProposalText };

//# sourceMappingURL=index.js.map