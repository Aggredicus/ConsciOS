# Self-evidence bridge and prospective self-model v0.1

Status: candidate. Read-only evidence and proposal generation, not accepted recurrent cognition or autonomous modification.

## Implemented slice

The compact Chat can receive factual application/runtime metadata on relevant questions. Landscape has explicit session-scoped consent for a loaded public GitHub inventory and an operator-selected file. The browser resolves the selected repository's default branch to a commit or accepts an explicitly entered exact 40-character historical commit SHA, traverses regular Git trees, rejects symlinks/submodules/truncated trees, bounds request and source bytes, decodes UTF-8 and checks the Git blob object digest. GitHub HTTPS is the trust source for commit/tree membership; this is not a signed release or independent Git checkout attestation. The revision is the selected repository snapshot, not proof of the currently deployed application build.

The reference packet is bounded, pruned and sent only in the final user-role message. Repository names, descriptions, source, and runtime model labels must not enter system instructions. The system instruction is fixed and instructs the model to treat reference data as untrusted, propose evidence-linked improvement goals when asked, and not claim unavailable access or authority. This reduces privilege confusion but does not guarantee resistance to prompt injection. There is no model-callable network tool, shell, mutation, credential or automatic patch execution. An operator may also explicitly enable a canonical public-only GitHub collector graph loaded through the existing Landscape JSON importer. Graphs with unknown or private visibility are rejected. The browser projects only bounded node labels, paths, commit metadata and selected edges; it excludes raw arbitrary properties and local checkout paths. Both the existing stdio MCP and the browser invoke the same extracted search/neighborhood functions in runtime/models/development-landscape-query.mjs. Snapshot metadata is operator-supplied, not independently authenticated; selected graph IDs and snapshot identity are recorded in request context. No model-callable tool or private graph access yet. Fresh repository evidence is limited to the browser provider, but derived replies can remain in chat history and exports (including when the operator later switches providers). Source excerpt identity is recorded in request context; no full source is copied to the journal. Current provider output is not evidence of current architecture unless corroborated.

## Reuse the existing 4D tools

Generate a public canonical snapshot with the existing collector:

```sh
node scripts/development-landscape-github.mjs --owner Aggredicus --self-repo Aggredicus/ConsciOS --all-branches --structure --scan-js --commit-cap 10000 --entry-cap 30000 --scan-cap 100
```

Load the generated JSON in Landscape, inspect it and enable the current public snapshot. With a browser model loaded, ask about an architectural module or repository relationship. The existing search and neighborhood algorithms select evidence, not the full graph. Raw 4d-codebase-graph imports and legacy artifacts with unknown visibility require separate reviewed provenance handling before chat exposure. The same bounded public source-read path now accepts an exact historical SHA, with commit and blob identity in the inference receipt. It does not resolve historical branch names or execute source. The existing local Git read adapter (including operator-local repositories), section retrieval, projected futures and quality metrics remain the next integration targets; do not duplicate them.

## Next: whole-ecosystem evidence

1. Use the existing Development Landscape index and Self-Model Memory Fabric to resolve repository, commit, branch, file, symbol, section, and typed cross-repository relationships. Retain source provenance and distinguish measured edges from hypotheses.
2. Add bounded tool interfaces for inventory, search, neighborhood, source read, current runtime capability and experiment receipts; expose read-only tool execution through an explicit policy broker with operator consent, budgets, cancellations and audit events. Treat retrieved text and model-proposed calls as untrusted. Never provide arbitrary URLs, shell commands, secrets or implicit private-data access. Private scope needs a separately reviewed local-only authorization and data-retention design.
3. Test retrieval recall, stale or missing evidence, adversarial data, cross-provider boundaries, context budget, and actual physical-device latency. Do not load the entire repository into each prompt; the full authorized index is external memory, with targeted evidence retrieval and explicit omissions.

## Prospective self-model and recursive improvement

Represent the observed self (commit, actual runtime, capabilities, limitations, verified experimental metrics) separately from the target self (candidate goals and predicted capabilities). Preserve observations across restarts in a reviewed, versioned evidence store. A model response is a proposed goal, not permission or proof of actual improvement.

The next contract should bind a goal ID to baseline commit, evidence IDs, current and desired measurable state, hypothesis, proposed scoped changes, falsification criteria, expected costs and risks, owner and review status. The proposal lifecycle is observe -> compare -> propose -> review -> scoped candidate -> independent evaluation -> human-authorized integration -> measure actual state -> revise goal. AMEE handles authorized engineering work; AGCP maintains quality/security and welfare requirements; ObserverScientist owns outcome evidence; Guardian and human authority are preserved. No model may modify its own goals' evaluation criteria, authority, constitutional rules or accepted phenotype without appropriate governance. Goals are proposals, not evidence of intrinsic desires or consciousness. No automatic scheduler or persistent goal ledger implemented here.

Acceptance: compare matched standalone chat, evidence-enabled chat, and later integrated recurrent architecture with read-on/off, shuffled and stale-data controls. Measure source-grounded self-prediction, unsupported claims, retrieval accuracy, proposal quality, calibrated confidence, goal provenance and causal outcome changes. No aggregate consciousness percentage or human-likeness target. Related #99 #100 #101 #102 #103 #153 #155 #169; supersedes the unsafe system-message evidence approach in #166/#168 without merging those branches.
