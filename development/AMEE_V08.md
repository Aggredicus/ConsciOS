# AMEE v0.8 — Empirical learning and matched comparison

Status: signed, task-level evidence ledger, explicit evidence export, and descriptive three-condition analysis. No automatic model execution, self-modification, registry overwrite, or merge authorization. No actual comparative model experiment has yet been conducted.

## Learning from independent outcomes

Freeze a version-one protocol before collecting outcomes: suiteId, sourceCommit, skill, partition ("held-out-learning"), taskIds (5–512 distinct IDs), profileIds, taskFingerprints (task ID to digest), profileFingerprints (profile ID to digest). The complete profile fingerprint includes model identity, configuration, skills and estimates. The task fingerprint binds the role, requirement, assigned base paths, and independent suite excluding its per-job jobId. A suite ID must be suiteId + ":" + taskId. Use taskFingerprint(job,suite) and profileFingerprint(profile) to calculate these values. Keep learning and final evaluation task sets disjoint, independently reviewed, and privately held. A single protocol currently represents one skill and source commit; use comparable tasks and profiles. The task IDs must correspond to genuinely distinct task definitions; human review is needed to prevent semantic duplicates.

Use the exports of scripts/amee-learning.mjs in a trusted local Node coordinator:
1. signProtocol(protocol,reviewerId,privateKey) freezes the design. Configure protocolTrust and trialTrust from independently trusted public keys, not worker-supplied keys.
2. emptyLedger(protocol,mode) initializes the ledger ("fixture" or "reviewed").
3. trialFromAcceptance({protocol,taskId,job,candidate,suite,report,acceptanceOptions}) reconstructs the pinned context, rechecks suite/candidate binding and recomputes report counts. It returns exactly one outcome per task. A baseline that already passes every case is non-discriminating; runner failure is inconclusive. Do not give partial credit for correlated assertions.
4. The independent reviewer checks original execution evidence, verifies the task/skill and identity, and uses signTrial(trial,reviewerId,privateKey). appendTrial(ledger,protocol,trial,attestation,options) returns a new chain with sequence and previous-entry digest. Options contain mode, protocolAttestation, protocolTrust, trialTrust and optionally expectedHead. Duplicate profile/task cells and reused job IDs are rejected. Save the new ledger in a private durable store and independently checkpoint its head after each append. Do not roll back or rewrite the ledger; this is an in-memory hash-chain API, not a transactional append-only database. Without an external checkpoint, truncation/reordering cannot be reliably detected.
5. aggregateLedger(ledger,protocol,profiles,options) returns completeness, missing and excluded tasks, pass counts and conservative Wilson scores. An aggregate is produced for a complete profile cohort only. Incomplete or inconclusive cohorts cannot be silently promoted. Fixture evidence remains fixture. The summary is never an admission grant.
6. After independent audit, writeReviewedAggregate(ledger,protocol,{directory,reviewerId,privateKey,profiles,agents,trustAnchors,ledgerOptions}) recomputes all cohorts from the verified reviewed ledger with a required expectedHead checkpoint, writes artifacts to a new private directory, and signs the exact existing v0.4 evidencePayload. It checks compatibility with admitReviewedRegistry. The exported registry can be provided explicitly to the existing reviewed job preparation workflow together with the returned attestations and artifactRoot. Do not overwrite the production registry automatically.

The signing functions are trusted-reviewer utilities, not exposed worker tools. A signature proves an authorized key signed the record, not that an experiment was performed or was independent. trialFromAcceptance validates report consistency but cannot independently attest the execution itself; the reviewer must inspect genuine run evidence. The protocol signature does not prove chronological preregistration; preserve independently timestamped design/checkpoint artifacts. Test-only signatures are not real performance evidence. No keys or reviewed empirical data are committed.

Read-only aggregation CLI:

```sh
node scripts/amee-learning.mjs ledger.json protocol.json profiles.json trust.json > summary.json
```

The profiles file is a JSON array and trust.json supplies the options above. Keep all private artifacts outside Git. No live execution is implied by importing a ledger.

## Three-condition comparison

The existing matched-pair Conway control remains unchanged. The new comparison is a proposed preregistration framework, not a completed preregistered study. Before real data collection, freeze and independently timestamp the design, task definitions, model pool, registry, hardware and budgets. Use a separate evaluation split not used in learning or tuning.

Conditions:
- conventional: one general engineering workflow without imposed cognitive-role context partition; still subject to the same nonnegotiable security and human-review controls.
- inverse-conway: fixed role assignments and fixed per-role configurations; same communication/context boundaries as AMEE.
- amee: mandatory ownership roles and adaptive selection from a frozen evidence registry.

Hold constant the starting commit, task requirement, independent acceptance suite, model pool, hardware, token/time budget, permitted tools and review policy. If model-family or hardware equivalence is not feasible, record it as a confounder, not as a controlled variable. The fixed-role vs AMEE contrast isolates the adaptive-selection contribution only to the extent other variables are held constant. Do not change the registry during evaluation.

The design JSON contains version:1, experimentId, mode ("fixture" or "observational"), seed, modelPoolSha256, hardwareSha256, frozenRegistrySha256, tokenBudget, wallBudgetMs, and tasks: [{taskId,sourceCommit,requirementSha256,acceptanceSha256,seeds:[...]}]. Use makeSchedule(design) or:

```sh
node scripts/amee-comparison.mjs design.json > schedule.json
node scripts/amee-comparison.mjs design.json runs.json > comparison.json
```

Each task/seed is a matched block with a deterministic pseudorandom condition order. Run conditions in fresh environments without carryover; retain every scheduled run. Each record contains designSha256, taskId, seed, condition, status (completed, blocked, timeout, infrastructure-failure), unique artifactSha256 and metrics. Metrics: taskSolved (0/1/null), acceptanceTestsPassed, regressionFailures, architectureBoundaryViolations, undeclaredDependencyEdges, dependencyCycles, contextBytes, tokens, wallMilliseconds, filesChanged, handoffCount, mergeConflicts. Unknown metrics are null, never invented zeros. Blocked/timeouts count as unsolved; infrastructure failures are unknown and reported. Distinguish wall time, context and token measurements from declared budgets. Report each contrast (inverse-conway vs conventional, AMEE vs conventional, AMEE vs inverse-conway) separately, with paired deltas, missingness, and task-cluster means rather than treating repeated seeds as independent. No aggregate quality or consciousness score; no inferential significance claim. Evidence digests in the comparison are references, not authenticated measurements; independent review of source artifacts is necessary.

## Verification

```sh
node observer/experiments/amee-learning/verify.mjs
node observer/experiments/amee-acceptance/verify.mjs
```

CI exercises synthetic signed trial records, tampering/replay/checkpoint failures, frozen identities, complete-cohort feedback into the real selector, actual synthetic paired acceptance-to-trial conversion, and matched analysis with missing runs. Real model/container deployment, production evidence, independently observed task execution, signed telemetry and final evaluation results remain pending. The implementation closes the evidence-format loop, not a claim that AMEE improves real engineering outcomes.
