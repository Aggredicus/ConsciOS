# Adaptive Mixture of Engineering Experts (AMEE) v0.1

Status: development-only, proposal-only prototype. No effect on the accepted cognitive phenotype, inference providers, model training, or protected-main authorization.

## Inverse Conway hypothesis

Expertise is a second axis beneath cognitive-role ownership, not an alternative organization. The existing ownership graph is the hard eligibility gate; technical skills and model suitability may rank eligible implementations only after the gate. A task requiring several owners must never lose a required owner merely to meet a sparse-activation budget.

Use the existing ownership YAML and path policy as the sole routing authorities. Keep Guardian escalation, independent scientific observation and welfare review outside ordinary implementation competition. Observation edges are not ordinary task-dispatch edges. Relays require individual typed handoffs and may not transfer hidden scratchpads or whole neighboring contexts.

## Run the initial planner

Create a local request JSON file:

```json
{
  "task": "Calibrate self prediction",
  "originRole": "SelfModel",
  "paths": [
    "cognition/self-model/self-prediction.mjs",
    "cognition/metacognition/v0.mjs"
  ],
  "skills": ["numerical validation", "JavaScript"],
  "maxExperts": 2
}
```

```sh
node scripts/amee-router.mjs request.json
node observer/experiments/amee-routing/verify.mjs
```

The planner selects the mandatory implementation owners, lists separate coordination roles, suggests shortest declared directed handoff chains, identifies shared review roles and returns explicit blockers. Integration files with multiple eligible roles require an explicit owner unless the originating role is eligible. An example override is `"integrationOwners": {"scripts/new.mjs":"Executive"}`. Unknown and protected paths block; a blocked CLI exits 2. Paths are proposals, not permissions. No dispatch, context materialization, model inference, file mutation, or merge is performed. Skill labels are requested capabilities, not verified specialist selection.

## Execution integration roadmap

1. Bind each request and policy snapshot to a source commit and content hashes. Resolve task paths using the existing self-model/section catalog and Development Landscape; human/role confirmation for ambiguous scopes.
2. Load role-specific context through build-agent-context.mjs; retain hashes, explicit artifact expansions and typed development handoffs. Harden materialization against traversal, symlinks, stale destination files and unapproved incoming artifacts before using it as an isolation boundary. Use OS sandboxing and scoped Git credentials; a manifest is not a sandbox.
3. Add a skills/model registry keyed by role and capability, with capability-specific verified benchmark results. Choose top-k eligible candidates under compute limits; do not silently change owners. Keep cloud delegation proposal-only and obtain explicit permission for external data transfer.
4. Execute isolated worktrees with declared write paths, independently generated tests, no shared hidden state, and explicit integration contracts. Keep auditor and Observer access read-oriented; never use them to steer measured behavior.
5. Show routing decisions, actual model activations, context volume, handoffs, blocked paths, test evidence and historical performance in Self-Model Studio. Distinguish hypothetical plans from observed runs.

## Preregistered comparison proposal (not yet an experiment result)

Extend, rather than edit retroactively, the existing matched-control protocol with a third condition: sparse AMEE within Inverse Conway. Compare conventional, fixed-role Inverse Conway and sparse AMEE. Hold starting commit, requirement, acceptance suite, model family and budget constant where practical. Randomize condition order; use multiple tasks/seeds; report individual paired metrics and uncertainty. Count implementation/relay/reviewer activations separately, real token and context bytes, wall time, failed handoffs, unowned/undeclared edits, coupling, regression failures and acceptance completion. Record blocked requests as outcomes, not missing trials. Do not claim efficiency or consciousness from simulated routes or fixture tests.

## Security and scientific limits

The v0.1 router is deterministic and read-only. It is not a filesystem access-control system, a model selector, an autonomous coding service, a learned gating network or proof of a successful Inverse Conway intervention. Its route proposals are not authorization to send any artifact. Protected changes require human governance review; all integration requires existing PR governance. Maintain role provenance and test routing using the existing CI path.
