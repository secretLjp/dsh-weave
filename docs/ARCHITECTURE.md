# Architecture

## Invariants

1. A branch is a real DeepSeek Harness Session created by official `session.fork`.
2. The native Session header is the only lineage authority.
3. Each Session owns only its local Weave projection; no Session stores a replicated tree.
4. A proposal is not a commit.
5. Parent context changes only after explicit user confirmation.
6. Discard writes no model-visible parent content.
7. A harvest operation id commits at most once.
8. Harvesting does not seal a branch; exploration and later harvests remain possible.

## Durable state without a custom event catalog

DeepSeek Harness rc8 supports merge-extensible event types, but downstream events cannot be emitted with the persisted envelope’s `ignorable` marker through the public `Session.append` API. Weave therefore does not patch Harness’s known-event catalog and does not write an unknown event.

Instead, canonical JSON mutations travel through Harness’s standard `/weave` command:

```text
command/run(name=weave, args=<canonical mutation>)
  └─ Host validation and side effects
command/done(kind=success|error)
```

The projection stages the request at `command/run` and publishes it only when the matching `command/done` succeeds. A failed command is durable diagnostic history but not domain state.

The fold state is losslessly JSON-serializable so Harness can checkpoint it through `sessionProjectionCache`. Its pending-command table uses a plain object rather than process-local containers such as `Map`.

`session/end-seed` closes pending command pairs but does not clear the published projection: Harness emits that marker both for native forks and for ordinary persisted-Session restores. Every Weave command carries its receiving `sessionId`; direct Session reads filter inherited commands by that identity, and the Client refuses to render a projection owned by another Session while a newly forked child is waiting for its local `adopt` command.

## Tree reconstruction

```text
session.list parentSessionId ───────┐
                                    ├─> Client tree
each row projectionValues.weave ────┘
```

The list response already carries projection baselines for attached and cold Sessions. Opening every branch just to discover the tree is unnecessary.

## Fork transaction

The Client calls `ctx.sessions.fork({ sessionId, increaseTitle: true })`. Harness creates a fully composed child Agent, persists `parentSessionId` and `seedLength`, attaches the correct Workspace, and makes the child synchronously addressable. The Client then executes one `/weave adopt` command on the child. If adoption fails, the ordinary forked Session remains visible and recoverable; no hidden partial database record exists.

## Harvest transaction

- **Discard** records only the successful local command pair.
- **Summary** reads the latest reviewed summary proposal.
- **Selected** resolves user-selected stable ids against the latest reviewed candidate proposal.
- **Full** renders user/assistant messages from `session.events.slice(session.header.seedLength)`.

For non-discard modes, the Host appends one plugin-sourced `user/message` to the immediate parent. Direct append does not start a turn or wake the parent Agent. The message records mode, child Session id, operation id, and the confirmed content.

## Optional Better Sidebar

The full conversation tab is unconditional. Better Sidebar integration is a nested Cordis injection:

```ts
ctx.inject(['betterSidebar'], scope => {
  scope.effect(() => scope.betterSidebar.registerTab(...))
})
```

The Host never touches the optional Client service. Unload removes the sidebar registration while the full tab and Host capabilities remain.
