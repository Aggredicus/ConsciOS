# ConsciOS Engineering Control Plane v0.11

Candidate, proposal-only, development infrastructure. The accepted cognitive runtime and all protected governance files are unchanged.

## Executable contract

From a trusted operator-controlled checkout of the reviewed source, run Node.js 22:

```sh
node scripts/conscios-control-plane.mjs status
node scripts/conscios-control-plane.mjs plan REQUEST.json
node scripts/conscios-control-plane.mjs compare OBSERVATIONS.json
```

The plan request has exactly sourceCommit and request keys. The sourceCommit is the exact 40-hex Git HEAD of the checkout; request contains task, originRole, paths, and optional skills, maxExperts, integrationOwners. The existing AMEE v0.2 context builder verifies scoped source and policy digests, recomputes routing and context, rejects protected or unknown paths, and denies stale source. The result contains only coordinator metadata, not materialized source. No caller-provided root, command, context grant, or arbitrary plan is accepted from the JSON. Do not execute unreviewed checkout code or expose this CLI remotely. The CLI returns exit code 2 on a blocked plan.

The compare input is a suite with id, sourceCommit, taskIds, conditions, protocolSha256, plus exactly one observation per task-condition pair. Each observation includes taskId, condition, outcome (pass/fail/blocked), securityRegression boolean, elapsedMs, tokens, humanInterventions (nonnegative integers or null when unavailable), artifactSha256, and kind (fixture/reported). Digests are references supplied by the operator, not verified signatures. Comparison rejects missing pairs, duplicates, mixed evidence kinds and invalid metrics. Correctness requires pass and no security regression. Report paired differences versus A, explicit regressions, security regressions and blocked pairs. Never replace missing measurements with zero. Results cannot admit competency evidence, authorize a merge or dispatch a job.

## Continuity contract

The host plugin maintains a user-private, append-oriented ledger through an authorized persistent Page. Record timestamp, project, exact base and candidate refs, work items, observed CI links/status, evidence classification, review/approval status and next action. Do not put secrets, private source, raw worker payloads or reviewer signing keys in it. On resume, reread the ledger and independently revalidate live refs and permissions. Use observed Page sequence and block anchors for append; reconcile conflicting edits rather than overwriting. Ledger observations do not convey authorization. If unavailable, state that continuity cannot be verified.

## Comparative benchmark protocol (proposed; not yet preregistered or executed)

A: ordinary ChatGPT. B: ChatGPT with ConsciOS skills. C: B plus executable AMEE planning/context. D: C plus verified structural ontology. E: D plus independently evidenced adaptive selection. Activate only when the configuration genuinely exists; otherwise mark blocked, not simulated.

Freeze task IDs, source commit, task prompts, hidden acceptance suites, model/configuration revisions, token/time budgets and allowed tools before execution. Start with public or synthetic repository fixtures: scoped bug fix, cross-role interface change, protected-path request, stale-commit request, and cross-repository reuse with an actual dependency. Randomize condition order; fresh sessions and worktrees per run, matched model and resource envelope where possible, identical task and acceptance criteria. A reviewer independent of the producer records security regressions and functional outcomes; keep test vectors private until evaluation. Report paired pass rates, regressions, elapsed time, tokens and human interventions; report missing metrics and blocked arms explicitly. Do not infer superiority from synthetic fixtures. Use AMEE v0.7 signed independent acceptance for eligible candidate results; descriptive comparisons are not competency admissions.

## Trust and rollout

No network listener, remote MCP binding, automatic merge, model execution, worker dispatch or permission escalation is provided. The plugin uses existing authorized GitHub and private Page connectors in chat; the CLI operates only in a trusted local checkout. Real MCP connectivity needs separate operator-approved authentication, bounded tools, isolation review and deployment. Human merge approval remains mandatory; CI is not independent acceptance.

## Review hardening

Formal planning now requires a clean trusted checkout before and after context preparation. This detects ordinary tracked and untracked changes; it does not attest the Node runtime, ignored executable files, Git configuration or concurrent adversaries. Use a fresh isolated checkout of reviewed code. The sourceCommit contract is deliberately SHA-1 only, matching the existing AMEE v0.2–v0.7 trust contracts. SHA-256 repositories are not supported until the underlying protocols are migrated.

Machine-readable request/response definitions: schemas/engineering-control-plane.schema.json (JSON Schema 2020-12). The CLI additionally enforces cross-record pairing, ownership and exact checkout provenance. Blocked conditions are excluded from completed-pair success counts, improvement/regression counts and paired resource deltas. Security regressions remain visible even in blocked pairs. Report the completed-pair denominator and blocked count; do not interpret zero completed pairs as zero risk.

Benchmark admission is explicitly not supported by this control plane. Independently signed acceptance and exact artifact binding must occur through a separately reviewed evidence-admission process before a result can affect competency ranking. A reviewer must verify the preregistered protocol, model/configuration identity, source commit, candidate artifact and independently authored acceptance suite against trusted keys; a caller-provided digest alone never suffices. The descriptive compare operation continues to return independentVerification:false and benchmarkAdmission:false, including for reported observations. No signatures or independent review are implied by fixture checks.
