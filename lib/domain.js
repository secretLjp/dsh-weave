import { WEAVE_COMMAND, WEAVE_PROJECTION, WEAVE_STATE_VERSION, encodeCommand } from "./protocol.js";
import { z } from "zod";
//#region src/domain.ts
const candidateSchema = z.object({
	id: z.string().min(1).max(80),
	text: z.string().min(1).max(12e3)
}).strict();
const proposalSchema = z.object({
	id: z.string().min(1).max(120),
	kind: z.enum(["summary", "selected"]),
	createdAt: z.number().int().nonnegative(),
	summary: z.string().min(1).max(24e3).optional(),
	candidates: z.array(candidateSchema).min(1).max(12).optional()
}).strict().superRefine((proposal, context) => {
	if (proposal.kind === "summary" && proposal.summary === void 0) context.addIssue({
		code: "custom",
		message: "summary proposal requires summary"
	});
	if (proposal.kind === "selected" && proposal.candidates === void 0) context.addIssue({
		code: "custom",
		message: "selected proposal requires candidates"
	});
});
const baseSchema = {
	sessionId: z.string().min(1),
	now: z.number().int().nonnegative()
};
const commandSchema = z.discriminatedUnion("action", [
	z.object({
		action: z.literal("enable"),
		title: z.string().min(1).max(160),
		...baseSchema
	}).strict(),
	z.object({
		action: z.literal("adopt"),
		title: z.string().min(1).max(160),
		rootSessionId: z.string().min(1),
		parentSessionId: z.string().min(1),
		...baseSchema
	}).strict(),
	z.object({
		action: z.literal("proposal"),
		proposal: proposalSchema,
		...baseSchema
	}).strict(),
	z.object({
		action: z.literal("harvest"),
		operationId: z.string().min(1).max(160),
		mode: z.enum([
			"discard",
			"summary",
			"selected",
			"full"
		]),
		selectedIds: z.array(z.string().min(1).max(80)).max(12).optional(),
		...baseSchema
	}).strict(),
	z.object({
		action: z.literal("rename"),
		title: z.string().min(1).max(160),
		...baseSchema
	}).strict()
]);
function decodeCommand(raw) {
	const trimmed = raw.trim();
	if (trimmed.length === 0) return void 0;
	try {
		return commandSchema.parse(JSON.parse(trimmed));
	} catch {
		return;
	}
}
function initialFoldState() {
	return {
		projection: null,
		pending: {}
	};
}
function applySuccessfulCommand(current, command, sessionId) {
	if (command.action === "enable") {
		if (current !== null) return current;
		return {
			version: 3,
			rootSessionId: sessionId,
			sessionId,
			title: command.title,
			status: "active",
			createdAt: command.now,
			updatedAt: command.now,
			harvests: []
		};
	}
	if (command.action === "adopt") return {
		version: 3,
		rootSessionId: command.rootSessionId,
		sessionId,
		parentSessionId: command.parentSessionId,
		title: command.title,
		status: "active",
		createdAt: command.now,
		updatedAt: command.now,
		harvests: current?.sessionId === sessionId ? current.harvests : []
	};
	if (current === null) return current;
	if (command.action === "rename") return {
		...current,
		title: command.title,
		updatedAt: command.now
	};
	if (command.action === "proposal") return {
		...current,
		proposal: command.proposal,
		updatedAt: command.now
	};
	if (current.harvests.some((item) => item.operationId === command.operationId)) return current;
	const harvest = {
		operationId: command.operationId,
		mode: command.mode,
		createdAt: command.now,
		...current.parentSessionId === void 0 ? {} : { parentSessionId: current.parentSessionId },
		...command.selectedIds === void 0 ? {} : { selectedIds: command.selectedIds }
	};
	return {
		...current,
		status: "harvested",
		updatedAt: command.now,
		harvests: [...current.harvests, harvest]
	};
}
function applyWeaveEvent(state, event) {
	if (event.type === "session/end-seed") return {
		projection: state.projection,
		pending: {}
	};
	if (event.type === "command/run" && event.data.name === "weave" && event.data.args !== void 0) {
		const command = decodeCommand(event.data.args);
		if (command === void 0) return state;
		const commandId = String(event.data.commandId);
		const pending = {
			...state.pending,
			[commandId]: {
				commandId,
				command
			}
		};
		return {
			projection: state.projection,
			pending
		};
	}
	if (event.type !== "command/done") return state;
	const id = String(event.data.commandId);
	const request = state.pending[id];
	if (request === void 0) return state;
	const pending = { ...state.pending };
	delete pending[id];
	if (event.data.kind !== "success") return {
		projection: state.projection,
		pending
	};
	return {
		projection: applySuccessfulCommand(state.projection, request.command, request.command.sessionId),
		pending
	};
}
function foldWeave(events, sessionId) {
	let state = initialFoldState();
	for (const event of events) {
		if (event.type === "command/run" && event.data.name === "weave" && event.data.args !== void 0) {
			const command = decodeCommand(event.data.args);
			if (command !== void 0) {
				if (command.sessionId !== sessionId) continue;
				const commandId = String(event.data.commandId);
				const pending = {
					...state.pending,
					[commandId]: {
						commandId,
						command
					}
				};
				state = {
					projection: state.projection,
					pending
				};
				continue;
			}
		}
		state = applyWeaveEvent(state, event);
	}
	return state.projection;
}
function selectedProposalText(projection, selectedIds) {
	const proposal = projection.proposal;
	if (proposal?.kind !== "selected" || proposal.candidates === void 0) throw new Error("No selectable Weave proposal is available");
	if (selectedIds.length === 0) throw new Error("Select at least one proposal item");
	const wanted = new Set(selectedIds);
	const selected = proposal.candidates.filter((candidate) => wanted.has(candidate.id));
	if (selected.length !== wanted.size) throw new Error("Selection contains an unknown proposal id");
	return selected.map((candidate) => `- ${candidate.text}`).join("\n");
}
//#endregion
export { WEAVE_COMMAND, WEAVE_PROJECTION, WEAVE_STATE_VERSION, applyWeaveEvent, decodeCommand, encodeCommand, foldWeave, initialFoldState, selectedProposalText };

//# sourceMappingURL=domain.js.map