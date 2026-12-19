# ConsciOS ChatGPT integration — release plan

Status: staged v0.10 integration candidate; not a claim of mobile deployment.

## Goal and release gates

ChatGPT is a conversational coordinator and ConsciOS is an independently controlled executable cognitive and engineering architecture. The accepted runtime, experimental research modules, AMEE development engine and compact model Workbench remain distinct. The ChatGPT plugin must call actual implementations and show causal provenance rather than simulate capabilities.

| Phase | Deliverable | Acceptance gate |
|---|---|---|
| 1 | Private plugin and reusable operations/AMEE skills | Existing account plugin installs, preserves identity and skills; host invocation verified |
| 2 | Unified bounded MCP | Real scheduler cycle, workspace comparison, AMEE plan/context/selection; protocol and negative controls pass |
| 3 | Authenticated remote transport and hosting | Private ChatGPT mobile tool call returns actual pinned implementation provenance; auth/tenant isolation, quotas, revocation, no public home-machine access |
| 4 | Persistent memory | Explicit authorized remember/recall/delete/export, per-user storage, integrity and restart tests; no default collection |
| 5 | Model-assisted cognitive runtime | Existing provider adapters with explicit scoped input and provenance, Guardian/Executive gating, no unrestricted side effects |
| 6 | Self-Model Studio | Interactive MCP app view of actual cycle and development artifacts; distinguish observed, fixture, and planned states |
| 7 | Distributed workers | Operator-approved peer identity, scoped jobs, isolation smoke test, revocation, verified result and acceptance |
| 8 | Scientific validation and v1.0 | Real held-out task experiments, security review, mobile end-to-end tests, reproducible installation, human release approval |

The current personal plugin release has reusable skills but no remote tool connection. Do not create a second account plugin as a workaround. A supported hosting/deployment service and operator-approved authentication are prerequisites for mobile MCP. The existing local server is stdio only; do not expose it using a public tunnel or an unauthenticated HTTP bridge. Do not include tokens, private repository contexts, memory, or signing keys in plugin packages.

## Phase 2 implementation

`runtime/plugin-cycle.mjs` wraps the accepted deterministic live scheduler. Explicit caller observations only, at most eight strings of 2 KiB each. Each request starts a fresh cycle; eleven stages execute in the existing scheduler. Returns event identifiers, causal parent references, workspace selections, operational assessment, Guardian decision and permitted deterministic expression. No full observation text, raw workspace contents, arbitrary action authority, model inference, persistent memory or fabricated telemetry. The runtime's confidence heuristic is not semantic correctness. The workspace comparison executes raw, diverse and soft policies on the same observations; descriptive measurements, not evidence of intelligence or consciousness.

`scripts/amee-mcp.mjs` provides seven bounded local tools:
- `conscios_status`: actual configured capability flags and pinned commit.
- `conscios_cognize`: existing deterministic scheduler.
- `conscios_experiment`: matched workspace policy comparison.
- `amee_inspect`: declared role topology.
- `amee_plan`: ownership-constrained proposal.
- `amee_context`: pinned context metadata, not source transfer.
- `amee_select`: reviewed evidence-backed selection; blocked without configured registry and trust files. Never substitutes fixture scores.

The server accepts explicit operator configuration, rejects root overrides, requires a clean dedicated checkout matching the implementation root and refuses tracked/untracked working changes or HEAD changes until restarted. This is provenance hygiene for a trusted local operator, not a sandbox against hostile concurrent filesystem changes or malicious repository code. No write, merge, dispatch, remote transfer, memory storage or inference permissions. The read-only MCP annotation means no persistent side effects, not that observations are never processed. Standard input/output, bounded JSON messages, no network listener.

### Local smoke test

In a reviewed dedicated checkout (Node 22, Git, no external dependencies):
```sh
node observer/experiments/conscios-plugin/verify.mjs
node scripts/amee-mcp.mjs "$(pwd)"
```

In a client, configure a stdio server command using the absolute path to scripts/amee-mcp.mjs and the absolute trusted checkout path as its argument. The repository-local plugin package launcher at plugins/amee/server/amee-mcp.mjs instead uses the operator's AMEE_REPO_ROOT environment variable. This is for local execution-capable clients, not the account/mobile plugin. Do not point it at arbitrary repositories. For reviewed selection only, configure AMEE_REGISTRY_FILE and AMEE_TRUST_FILE to private absolute paths outside the checkout with verified evidence; omit both for planning-only mode.

Test messages (one JSON object per line):
```json
{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18"}}
{"jsonrpc":"2.0","method":"notifications/initialized"}
{"jsonrpc":"2.0","id":2,"method":"tools/list"}
{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"conscios_cognize","arguments":{"observations":["A human supplied a neutral instruction."]}}}
```

### Governance and evidence

Existing protected constitutional paths are unchanged. Integration implementation under runtime/scripts is Executive with Guardian security review; verification is ObserverScientist. Root AGENTS.md and plugins/ are new integration paths not explicitly owned by existing path policy; do not assert they are automatically authorized by AMEE. This release requires human review of that ownership gap, not an exception hidden in the router. The plugin branch is stacked on the unmerged AMEE v0.8 branch; land that dependency first, then retarget/recheck this PR before merging. No independent agent invocation is claimed.

The verifier exercises actual scheduler execution, causal event references, deterministic repeatability, comparison, scope rejection, no registry fallback, JSON-RPC handshake and tool calls through a real subprocess. CI does not prove mobile connectivity, authenticated deployment, independent expert inference, or hardware isolation. Do not label this candidate v1.0 until all gates pass.
