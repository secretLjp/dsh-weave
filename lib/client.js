window.__ModuleLoader__.load({ id: "dsh-plugin-weave", factory: (require) => { var module = { exports: {} }; var exports = module.exports;
Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
let react = require("react");
let react_jsx_runtime = require("react/jsx-runtime");
//#region src/protocol.ts
function encodeCommand(command) {
	return JSON.stringify(command);
}
//#endregion
//#region src/client/index.tsx
const inject = ["slots", "sessions"];
const BETTER_SIDEBAR_TAB_ID = "dsh-plugin-weave:mindscape";
function actionsOf(sessions) {
	const sessionFace = (sessionId) => {
		const face = sessions.binding(sessionId)?.session;
		if (face === void 0) throw new Error(`Session ${sessionId} is unavailable; refresh the session list and retry.`);
		return face;
	};
	return {
		sessions,
		openSession: (sessionId) => {
			sessions.open(sessionId);
		},
		runCommand: async (sessionId, command) => {
			const result = await sessionFace(sessionId).command(`/weave ${encodeCommand(command)}`);
			if (!result.ok) throw new Error(result.error.message);
			if (!result.value.matched) throw new Error("The /weave host command is not mounted. Restart DeepSeek Harness.");
		},
		sendPrompt: async (sessionId, prompt) => {
			const result = await sessionFace(sessionId).prompt([{
				type: "text",
				text: prompt
			}], "queue");
			if (!result.ok) throw new Error(result.error.message);
		},
		forkSession: async (parent, title) => {
			const childId = await sessions.fork({
				sessionId: parent.sessionId,
				increaseTitle: true
			});
			const command = {
				action: "adopt",
				sessionId: childId,
				title,
				rootSessionId: parent.rootSessionId,
				parentSessionId: parent.sessionId,
				now: Date.now()
			};
			const result = await sessionFace(childId).command(`/weave ${encodeCommand(command)}`);
			if (!result.ok || !result.value.matched) throw new Error(result.ok ? "The child was forked, but /weave is unavailable." : result.error.message);
			return childId;
		}
	};
}
function apply(ctx) {
	const sessions = ctx.sessions;
	ctx.slots.inject("conversation.view", () => ctx.slots.register({
		name: "conversation.view",
		id: "weave",
		order: 18,
		label: "思维星图",
		inject: () => actionsOf(sessions)
	}, WeaveView));
	ctx.inject(["betterSidebar"], (scope) => {
		const sidebar = scope.betterSidebar;
		scope.effect(() => sidebar.registerTab({
			id: BETTER_SIDEBAR_TAB_ID,
			title: "思维星图",
			order: 35,
			single: true,
			icon: (size) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(WeaveIcon, { size }),
			component: BetterSidebarWeave
		}), "weave: Better Sidebar tab");
	});
}
function BetterSidebarWeave({ ctx, scope }) {
	const sessions = ctx.sessions;
	const binding = sessions.binding(scope.sessionId);
	if (binding === void 0) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
		style: { padding: 16 },
		children: "Session unavailable."
	});
	const face = binding.session;
	const useProjection = ((key) => (0, react.useSyncExternalStore)((listener) => face.projections.faceOf(key)?.subscribe(listener) ?? (() => void 0), () => face.projections.faceOf(key)?.getSnapshot()));
	const useSessions = ((selector) => (0, react.useSyncExternalStore)((listener) => sessions.list.subscribe(listener), () => selector(sessions.list.getSnapshot())));
	const useSession = ((selector) => (0, react.useSyncExternalStore)((listener) => face.subscribe(listener), () => selector(face.getSnapshot())));
	return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(WeaveView, {
		sessionId: scope.sessionId,
		useProjection,
		useSessions,
		useSession,
		...actionsOf(sessions),
		compact: true
	});
}
function WeaveIcon({ size = 18 }) {
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
		width: size,
		height: size,
		viewBox: "0 0 20 20",
		fill: "none",
		stroke: "currentColor",
		strokeWidth: "1.4",
		"aria-hidden": "true",
		children: [
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M4 5.5 10 10m0 0 5-5M10 10l4 5" }),
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
				cx: "4",
				cy: "5.5",
				r: "2"
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
				cx: "15",
				cy: "5",
				r: "2"
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
				cx: "14",
				cy: "15",
				r: "2"
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
				cx: "10",
				cy: "10",
				r: "2"
			})
		]
	});
}
function projectionOf(row) {
	const values = row?.projectionValues;
	if (typeof values !== "object" || values === null || !("weave" in values)) return null;
	return values.weave ?? null;
}
function descendants(rootId, rows) {
	const result = [];
	const queue = [rootId];
	const seen = /* @__PURE__ */ new Set();
	while (queue.length > 0) {
		const id = queue.shift();
		if (id === void 0 || seen.has(id)) continue;
		seen.add(id);
		const projected = projectionOf(rows[id]);
		if (projected !== null) result.push(projected);
		for (const [childId, row] of Object.entries(rows)) if (row.parentId === id) queue.push(childId);
	}
	return result;
}
function proposalPrompt(kind) {
	return kind === "summary" ? [
		"Review only this branch’s work. Call weave_propose exactly once with kind=\"summary\".",
		"Write a concise, self-contained conclusion suitable for explicit review before it is committed to the parent.",
		"Do not claim that anything has already been merged."
	].join("\n") : [
		"Review only this branch’s work. Call weave_propose exactly once with kind=\"selected\".",
		"Return 3–7 independent useful conclusions. Give every candidate a short stable lowercase id and self-contained text.",
		"Do not claim that anything has already been merged."
	].join("\n");
}
function WeaveView(props) {
	const projected = props.useProjection("weave");
	const currentProjection = projected?.sessionId === props.sessionId ? projected : null;
	const rows = props.useSessions((snapshot) => snapshot.byId);
	const tree = (0, react.useMemo)(() => currentProjection === null || currentProjection === void 0 ? [] : descendants(currentProjection.rootSessionId, rows), [currentProjection, rows]);
	const [selectedId, setSelectedId] = (0, react.useState)(null);
	const selected = tree.find((node) => node.sessionId === selectedId) ?? currentProjection ?? null;
	const [title, setTitle] = (0, react.useState)("新方向");
	const [prompt, setPrompt] = (0, react.useState)("");
	const [selectedItems, setSelectedItems] = (0, react.useState)(/* @__PURE__ */ new Set());
	const [confirmMode, setConfirmMode] = (0, react.useState)(null);
	const [busy, setBusy] = (0, react.useState)(false);
	const [error, setError] = (0, react.useState)(null);
	const run = async (operation) => {
		setBusy(true);
		setError(null);
		try {
			await operation();
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : String(cause));
		} finally {
			setBusy(false);
		}
	};
	if (currentProjection === null || currentProjection === void 0) return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("main", {
		className: "wv-empty",
		children: [
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("style", { children: styles }),
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)(WeaveIcon, { size: 36 }),
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
				className: "wv-kicker",
				children: "WEAVE · HARNESS NATIVE"
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h1", { children: "给这段对话一条自己的支线。" }),
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", { children: "分支使用 DeepSeek Harness 原生 Session fork。只有你确认收割的内容会进入父层；不需要额外数据库。" }),
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
				disabled: busy,
				onClick: () => void run(async () => {
					await props.runCommand(props.sessionId, {
						action: "enable",
						sessionId: props.sessionId,
						title: "主线",
						now: Date.now()
					});
				}),
				children: "启用思维星图"
			}),
			error && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
				role: "alert",
				className: "wv-error",
				children: error
			})
		]
	});
	const candidates = selected?.proposal?.kind === "selected" ? selected.proposal.candidates ?? [] : [];
	const confirm = async () => {
		if (selected === null || confirmMode === null) return;
		const command = {
			action: "harvest",
			sessionId: selected.sessionId,
			operationId: `harvest-${globalThis.crypto.randomUUID()}`,
			mode: confirmMode,
			...confirmMode === "selected" ? { selectedIds: [...selectedItems] } : {},
			now: Date.now()
		};
		await props.runCommand(selected.sessionId, command);
		setConfirmMode(null);
	};
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("main", {
		className: `wv-shell${props.compact ? " is-compact" : ""}`,
		children: [
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("style", { children: styles }),
			/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("header", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("p", {
				className: "wv-kicker",
				children: [
					"WEAVE · ",
					tree.length,
					" NODES"
				]
			}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("h1", { children: selected?.title ?? "思维星图" })] }), selected && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
				className: `wv-status ${selected.status}`,
				children: rows[selected.sessionId]?.running ? "运行中" : selected.status === "active" ? "探索中" : "已收割"
			})] }),
			/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: "wv-grid",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
					className: "wv-tree",
					"aria-label": "Conversation branch tree",
					children: [tree.map((node) => {
						const depth = lineageDepth(node, tree);
						return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
							className: node.sessionId === selected?.sessionId ? "selected" : "",
							style: { marginLeft: depth * 18 },
							onClick: () => setSelectedId(node.sessionId),
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { className: "wv-dot" }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: node.title }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("small", { children: [
								node.harvests.length,
								" 次收割 · ",
								node.sessionId.slice(0, 12)
							] })] })]
						}, node.sessionId);
					}), selected && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("form", {
						className: "wv-inline",
						onSubmit: (event) => {
							event.preventDefault();
							run(async () => {
								const id = await props.forkSession(selected, title.trim());
								setSelectedId(id);
							});
						},
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
							value: title,
							onChange: (event) => setTitle(event.currentTarget.value),
							"aria-label": "新分支标题"
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							disabled: busy || !title.trim(),
							children: "＋ 分支"
						})]
					})]
				}), selected && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
					className: "wv-inspector",
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "wv-actions",
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									onClick: () => props.openSession(selected.sessionId),
									children: "进入对话"
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									disabled: busy,
									onClick: () => void run(async () => props.sendPrompt(selected.sessionId, proposalPrompt("summary"))),
									children: "生成摘要"
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									disabled: busy,
									onClick: () => void run(async () => props.sendPrompt(selected.sessionId, proposalPrompt("selected"))),
									children: "生成精选"
								})
							]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("article", {
							className: "wv-preview",
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h2", { children: "待确认提案" }),
								selected.proposal?.kind === "summary" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", { children: selected.proposal.summary }),
								selected.proposal?.kind === "selected" && candidates.map((candidate) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									type: "checkbox",
									checked: selectedItems.has(candidate.id),
									onChange: (event) => {
										const next = new Set(selectedItems);
										event.currentTarget.checked ? next.add(candidate.id) : next.delete(candidate.id);
										setSelectedItems(next);
									}
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: candidate.id }), candidate.text] })] }, candidate.id)),
								selected.proposal === void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: "wv-muted",
									children: "让 Agent 生成摘要或候选结论；生成只创建预览，不会写入父层。"
								})
							]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "wv-harvest",
							"aria-label": "收割方式",
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									onClick: () => setConfirmMode("discard"),
									children: "丢弃"
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									disabled: selected.proposal?.kind !== "summary",
									onClick: () => setConfirmMode("summary"),
									children: "摘要"
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									disabled: selected.proposal?.kind !== "selected" || selectedItems.size === 0,
									onClick: () => setConfirmMode("selected"),
									children: "精选"
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									onClick: () => setConfirmMode("full"),
									children: "全量"
								})
							]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("form", {
							className: "wv-composer",
							onSubmit: (event) => {
								event.preventDefault();
								const value = prompt.trim();
								if (!value) return;
								run(async () => {
									await props.sendPrompt(selected.sessionId, value);
									setPrompt("");
								});
							},
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("textarea", {
								value: prompt,
								onChange: (event) => setPrompt(event.currentTarget.value),
								placeholder: "在选中分支继续探索…"
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								disabled: busy || !prompt.trim(),
								children: "发送到分支"
							})]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("details", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("summary", { children: [
							"收割历史（",
							selected.harvests.length,
							"）"
						] }), selected.harvests.map((harvest) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("p", { children: [
							harvest.mode,
							" · ",
							new Date(harvest.createdAt).toLocaleString()
						] }, harvest.operationId))] }),
						error && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							role: "alert",
							className: "wv-error",
							children: error
						})
					]
				})]
			}),
			confirmMode !== null && selected && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: "wv-modal",
				role: "dialog",
				"aria-modal": "true",
				"aria-label": "确认收割",
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("h2", { children: [
						"确认以“",
						modeLabel(confirmMode),
						"”收割？"
					] }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", { children: confirmMode === "discard" ? "父层不会新增任何内容，分支记录仍保留。" : "以下操作会把经确认的内容写成父 Session 的插件来源消息，但不会自动唤醒父 Agent。" }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "wv-actions",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							onClick: () => setConfirmMode(null),
							children: "取消"
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							disabled: busy,
							onClick: () => void run(confirm),
							children: "确认"
						})]
					})
				] })
			})
		]
	});
}
function lineageDepth(node, nodes) {
	let depth = 0;
	let parent = node.parentSessionId;
	const seen = /* @__PURE__ */ new Set();
	while (parent !== void 0 && !seen.has(parent)) {
		seen.add(parent);
		depth += 1;
		parent = nodes.find((candidate) => candidate.sessionId === parent)?.parentSessionId;
	}
	return depth;
}
function modeLabel(mode) {
	return {
		discard: "丢弃",
		summary: "摘要",
		selected: "精选",
		full: "全量"
	}[mode];
}
const styles = `
  .wv-shell,.wv-empty{box-sizing:border-box;min-height:100%;padding:24px;color:var(--dsw-alias-label-primary,#e8ecff);background:radial-gradient(circle at 78% 8%,rgba(93,78,255,.18),transparent 32%),#080b17;font:14px/1.55 ui-sans-serif,system-ui}.wv-shell *,.wv-empty *{box-sizing:border-box}.wv-shell header{display:flex;align-items:center;justify-content:space-between;margin-bottom:18px}.wv-shell h1,.wv-empty h1{margin:2px 0;font-size:24px}.wv-kicker{margin:0;color:#8c95ff;font-size:11px;letter-spacing:.18em}.wv-status{padding:5px 10px;border:1px solid #4f5f9a;border-radius:999px;color:#aeb8e8}.wv-status.harvested{border-color:#8b56d8;color:#d0a8ff}.wv-grid{display:grid;grid-template-columns:minmax(220px,34%) 1fr;gap:14px}.wv-tree,.wv-inspector,.wv-preview{border:1px solid #242c4c;border-radius:14px;background:rgba(13,18,37,.86)}.wv-tree{padding:10px;min-height:420px}.wv-tree>button{width:calc(100% - 4px);display:flex;gap:10px;align-items:center;padding:9px 10px;border:0;border-radius:9px;background:transparent;color:inherit;text-align:left;cursor:pointer}.wv-tree>button.selected{background:#252b67}.wv-tree small{display:block;color:#7680a8}.wv-dot{width:9px;height:9px;border-radius:50%;background:#7770ff;box-shadow:0 0 10px #7770ff}.wv-inspector{padding:16px}.wv-actions,.wv-harvest{display:flex;gap:8px;flex-wrap:wrap}.wv-shell button,.wv-empty button{border:1px solid #394477;border-radius:8px;padding:8px 11px;background:#171d3d;color:#e8ecff;cursor:pointer}.wv-shell button:disabled,.wv-empty button:disabled{opacity:.42;cursor:not-allowed}.wv-preview{margin:14px 0;padding:14px}.wv-preview h2,.wv-modal h2{margin:0 0 8px;font-size:15px}.wv-preview label{display:flex;gap:9px;margin:9px 0}.wv-preview label span{display:grid;gap:2px}.wv-preview label strong{color:#aeb5ff}.wv-muted{color:#8089ad}.wv-harvest button:nth-child(2),.wv-harvest button:nth-child(3){border-color:#635cff}.wv-inline{display:flex;gap:6px;margin-top:12px}.wv-inline input,.wv-composer textarea{width:100%;border:1px solid #30395f;border-radius:8px;background:#0b1024;color:inherit;padding:9px}.wv-composer{display:grid;gap:8px;margin-top:14px}.wv-composer textarea{min-height:84px;resize:vertical}.wv-composer button{justify-self:end}.wv-error{color:#ff9ca8}.wv-empty{display:grid;place-content:center;justify-items:start;max-width:760px;margin:auto}.wv-empty>p{max-width:620px;color:#9aa4cc}.wv-modal{position:fixed;inset:0;z-index:1000;display:grid;place-items:center;padding:20px;background:rgba(0,0,0,.66)}.wv-modal>div{max-width:520px;padding:20px;border:1px solid #4b5590;border-radius:14px;background:#111731}.wv-shell.is-compact{padding:12px}.wv-shell.is-compact .wv-grid{grid-template-columns:1fr}.wv-shell.is-compact .wv-tree{min-height:180px}@media(max-width:760px){.wv-grid{grid-template-columns:1fr}.wv-tree{min-height:220px}}
`;
//#endregion
exports.BETTER_SIDEBAR_TAB_ID = BETTER_SIDEBAR_TAB_ID;
exports.WeaveView = WeaveView;
exports.apply = apply;
exports.inject = inject;

return module.exports; } });
//# sourceMappingURL=client.js.map