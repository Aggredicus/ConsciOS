# AMEE v0.2 — Commit-bound role context

Development-only, proposal-only. Extends AMEE v0.1 without changing the runtime or protected constitutional files.

## Usage

From a trusted ConsciOS Git checkout, use the same request JSON as AMEE v0.1:

```sh
node scripts/amee-context.mjs request.json
node scripts/amee-context.mjs request.json --materialize /tmp/amee-new-context
node observer/experiments/amee-context/verify.mjs
```

The coordinator-only output contains a source commit, SHA-256 digests of both routing-policy files, the recomputed plan, and individual role manifests. Each materialized role directory contains only its scoped source, constitutional documents, interfaces, exact assigned existing integration artifacts, CONTEXT_MANIFEST.json and AMEE_ASSIGNMENT.json. Proposed new files are named in the assignment but not fabricated. The output directory must not already exist, must be outside the checkout, and must have a trusted existing parent.

## Invariants

- A blocked plan produces no contexts or output directory.
- Requests cannot supply their own plan, incoming grants or context expansions.
- All delivered source artifacts must be regular tracked files with bytes matching the pinned HEAD commit. A dirty scoped file, untracked scoped file, symlink, or changed policy blocks preparation. Unrelated dirty files outside scope are not delivered.
- The existing general context builder now accepts exact single-file explicit grants, rejects traversal and symlinks, verifies file digests before copying, and refuses nonempty or symlink output destinations.
- The coordinator never gives the complete bundle to an implementation agent. Each role receives only its individual directory, after a separate execution adapter enforces isolation.
- No context grant is an implementation, execution or merge permission. No network or inference call is made.

## Verification and limits

Negative controls cover inter-role source leakage, protected/budget-blocked plans, forged grant requests, dirty policy/source, untracked source, stale output, symlinks, traversal and digest mismatch. The existing role-aware CI runs the verifier.

This is a local packaging mechanism, **not** an OS sandbox. The coordinator, Git metadata, source checkout, and destination parent must be trusted and not concurrently modified by an adversary. Same-user processes could still read neighboring directories. Before running agents, add OS-level per-role isolation, bounded resource usage, explicit artifact/handoff approval, and independently enforced scoped write permissions. The general context builder's explicit incoming/expansion arguments remain trusted-operator grants; it does not itself authenticate the operator. Do not launch agents on failed or partially materialized bundles. No measured token savings or improved engineering outcomes are claimed yet.

## Next epoch

Use the existing section-level context planner to reduce role-owned context further while preserving exact evidence, then introduce a versioned skill/model capability registry and independent evaluation. Use a matched experiment rather than treating synthetic negative controls as evidence that engineering performance has improved.
