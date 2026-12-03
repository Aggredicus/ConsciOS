# AMEE v0.3 — Adaptive expertise

Development-only, proposal-only. Compatible with the merged v0.1 router and independent of the v0.2 context-packaging branch. No inference or agent execution, context expansion, external transfer, runtime mutation or merge permission is granted.

## Registry contract

A coordinator supplies JSON with version 1, profiles and evidence arrays. A profile names an existing canonical cognitive role, providerId, modelId, modelRevision, configurationRevision, local or remote execution, declared skills, and positive integer estimates (memoryMiB, tokens, milliseconds). Evidence is bound to the exact profile, role, provider, model, model revision, configuration revision, skill and suite. It records a unique id, 40-hex sourceCommit, 64-hex artifactSha256, trials, passed, and kind (reviewed or fixture). The selector rejects duplicate aggregate cells. These digests and review labels are externally supplied attestations, not verified by this selector. The coordinator must independently verify artifacts before admitting reviewed evidence; no real benchmarks are shipped here.

The request is the v0.1 request plus selection:

```json
{
  "task": "Calibrate self-prediction",
  "originRole": "SelfModel",
  "paths": ["cognition/self-model/self-prediction.mjs", "cognition/metacognition/v0.mjs"],
  "skills": ["numerical-validation"],
  "selection": {
    "benchmarkSuite": "engineering-suite-v1",
    "minTrials": 5,
    "budget": {"memoryMiB": 4096, "tokens": 24000, "milliseconds": 120000},
    "roleSkills": {"Metacognition": ["calibration"]}
  }
}
```

Global skills apply to each required role; roleSkills adds requirements, never removes them. An empty combined skill set means general-engineering. Estimates and budgets are declared, not live resource measurements. Remote profiles are excluded even in simulation.

```sh
node scripts/amee-experts.mjs request.json registry.json
node scripts/amee-experts.mjs request.json fixture-registry.json --simulate
node observer/experiments/amee-experts/verify.mjs
```

Exit 2 means blocked. Fixture mode never selects reviewed records and default mode never selects fixture records. The fixture verifier exercises both modes with synthetic records, not actual model evaluations.

## Routing and objective

1. Recompute the authoritative ownership plan; stop if blocked.
2. Retain every mandatory role. For each role, retain only local profiles covering every required skill with sufficient evidence on the selected suite.
3. Score each skill with a nominal 95% Wilson lower endpoint on the reported pass proportion; use the weakest required skill as the profile score, scaled to an integer. This is a ranking heuristic, not a guarantee of generalization or independence of trials.
4. Search for exactly one eligible configuration per required role. Maximize the sum of profile scores under aggregate memory, token and serial-duration estimates. Break ties by lower tokens, memory, time, then stable profile IDs. Fail closed if no complete team fits or if the search reaches its 100,000-node bound. Do not silently drop a role.
5. Return proposed selections, rejected candidates and reasons, benchmark provenance and lower scores, total estimated resources, and a registry digest. The digest fingerprints the normalized array order but is not a signed attestation.

Conservative summed memory assumes simultaneous resident estimates; it may overestimate sequential scheduling. Model loading, quantization, context length, tool availability and shared resource effects must be reflected in future measured profiles.

## Evidence admission protocol proposal

Before real adaptive deployment: preregister a versioned engineering suite with held-out task IDs, fixed acceptance tests, independent Observer review and comparable resource measurement. Record configuration and code hashes, model provider and revision, tool and prompt policy, seeds, failure and timeout counts, and artifact digests. Review provenance and overlapping trials independently; keep synthetic fixtures and real results separate. Compare like suites only; do not infer quality from self-report, unrelated cognitive benchmarks or a model's brand. Measure resource estimates on the target hardware, then validate calibration and routing performance on held-out tasks. Record every failure, including blocked requests.

## Next epoch

Connect the selected profile proposal to v0.2's commit-pinned context envelope, then create an independently governed evidence admission ledger and a local evaluation runner. Only after OS-level isolation, resource limits and independent scope enforcement should agent execution be enabled. No model has been benchmarked by this change.
