# Weave for DeepSeek Harness

Weave gives a conversation real branches: explore a direction in an isolated DeepSeek Harness Session, then explicitly decide what—if anything—returns to its parent.

It is built specifically for DeepSeek Harness `0.1.0-rc.8` and follows its “everything is a plugin” architecture. Every capability is composed through Cordis; no external database, daemon, or private Harness patch is required.

## What it does

- Forks with the official `session.fork` contract, preserving the exact completed-turn prefix, workspace, model selection, tools, and native `parentSessionId` lineage.
- Keeps every branch as an ordinary Harness Session. Deep branches inherit their immediate parent, not a flattened copy of the root.
- Offers four explicit harvest modes:
  - **Discard**: keep the branch, add nothing to the parent.
  - **Summary**: ask the branch Agent for a reviewable summary, then confirm it.
  - **Selected**: ask the Agent for stable-id candidates, choose items, then confirm them.
  - **Full**: deterministically carry the branch-local user/assistant transcript after the fork boundary.
- Supports repeated harvests. Operation ids make retries idempotent.
- Never wakes the parent Agent automatically. A confirmed harvest is appended as a plugin-sourced parent message for the next explicit turn.
- Always provides a full `conversation.view` tab. If Better Sidebar `0.14.x` is present, Weave soft-detects `ctx.betterSidebar` and registers the same experience as an independent sidebar tab.

## Why there is no database

Harness already owns the durable facts Weave needs:

- Session logs persist the `/weave` command lifecycle.
- `command/run → command/done` is the authoritative mutation pair: failed commands never enter the projection.
- `ctx.sessionProjections` rebuilds each Session’s local Weave state and serves cold-list baselines.
- Session headers own fork lineage and `seedLength`.

The tree is assembled from native lineage plus each Session’s local projection. Weave does not replicate a whole tree into every branch, so there is no multi-Session transaction or split-brain tree snapshot to reconcile.

## Install from source

This repository is currently an unreleased development package.

```bash
npm ci
npm run verify
npm pack
dsh plugin --profile web add ./dsh-plugin-weave-0.1.0.tgz
dsh --profile web
```

For the optional right-side experience, install Better Sidebar as a direct profile plugin as well:

```bash
dsh plugin --profile web add dsh-better-sidebar ./dsh-plugin-weave-0.1.0.tgz
```

Harness does not auto-mount transitive plugins; Better Sidebar is therefore an optional peer and a direct installation choice.

## Use

1. Open the **思维星图** conversation tab and enable Weave for the current Session.
2. Select a node, name a direction, and choose **＋ 分支**. This calls Harness’s official fork API.
3. Explore in the branch. You can send a prompt from the tree or enter the branch’s normal conversation.
4. Generate a summary or selectable proposal, review it, and confirm one harvest mode.

Proposals are previews. Generating one never writes to the parent.

## Cordis composition

The package deliberately separates responsibilities:

- `ctx.weave`: the typed Host service owning state reads and harvest commits.
- `/weave`: deterministic human/UI mutations, persisted through standard command events.
- `weave_propose`: an Agent tool that records proposals through the same command path.
- `ctx.sessionProjections`: pure synchronous replay of successful command pairs.
- `conversation.view`: the always-available full UI.
- `ctx.betterSidebar`: optional nested Client fiber; registration and disposal follow the service lifecycle.

See [Architecture](docs/ARCHITECTURE.md) for the event and ownership model.

## Development

```bash
npm run check
npm test
npm run build
npm run verify
```

The verification gate type-checks against published Harness rc8 packages, exercises nested replay and idempotency, builds both Host and DSH Client Module entries, loads the client registration in a VM, and inspects the package payload.

## Acknowledgements

Weave's product model was informed by Mindscape's approachable treatment of divergent thinking, and by hands-on study of Solo Thinking and Better Sidebar. The implementation is independent and intentionally rebuilt around Harness rc8's native Session lineage, projection registry, command lifecycle, Client Module slots, and Cordis services.

## Status

`0.1.0` is an MVP targeted only at DeepSeek Harness `0.1.0-rc.8`. It is not published to npm and has no compatibility promise for other Harness release candidates.

## License

MIT
