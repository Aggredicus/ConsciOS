# Cognitive Orchestration v0.12 — experimental development control

This extension composes the existing AMEE router, context builder, signed-evidence selector and scoped job generator. It does not change the accepted cognitive runtime, create new role authority, or claim a model of consciousness is proven. Local Agent Workshop remains optional execution infrastructure; this increment does not modify or assume a deployed Workshop coordinator.

## Role boundaries

- GlobalWorkspace: use the existing salience and bounded competition policies for typed engineering metadata.
- Metacognition: propose a bounded consultation when admitted feedback indicates prediction discrepancy, uncertainty or novelty.
- Homeostasis: assess the cumulative consultation-unit budget and reported resource pressure.
- Guardian: withhold proposals on protected ownership, reported risk, resource pressure, exhausted budget or undeclared communication.
- Executive: compose these role-owned decisions with the existing AMEE ownership plan and job builder. This is deterministic coordinator code, not an independent model acting as each role.
- ObserverScientist: run comparative and adversarial fixtures without granting authority.

A source must have a declared communication edge to GlobalWorkspace. The metadata route to Metacognition is obtained using the existing directed handoff planner. The returned routes are proposals, not actual message transmissions. Optional consultation targets must be direct declared Metacognition partners. Mandatory implementation owners cannot be dropped due to salience, budget or feedback. A consultation adds neither implementation paths nor context access. A reported security-risk or resource-pressure event vetoes further recruitment and job preparation for the entire batch, even when workspace competition suppresses it. Restarting a batch does not constitute risk clearance; an authorized coordinator must investigate reported risks before issuing another request.

## Local entry points

The exported deliberate(input,{root}) function accepts sourceCommit (SHA-1), the existing bounded control-plane request, frames (1–16 arrays of at most 64 observations), capacity (1–16), consultationBudget (0–16). An observation has id, source, kind, novelty, goalRelevance, predictionError, urgency, confidence. Numeric signals are finite [0,1]; IDs are unique across the batch. Kinds are progress, uncertainty, contradiction, resource-pressure and security-risk. Only metadata is accepted, not raw code or private source. The caller supplies observations; their labels and scores are not authenticated evidence or verified measurements. Reported risks are conservative advisory vetoes, not a complete security monitor. The fixed scoring thresholds are hypotheses, not learned expert performance.

The exported prepareCognitiveJobs(input,selection,registry,{root,evidenceTrust,simulation}) function composes deliberation and existing prepareWorkerJobs. On a withheld batch it returns no jobs; on an eligible batch the existing selector must still find a complete budget-feasible team. Real job preparation requires independently signed registry evidence and verified artifact bytes. Fixture mode is explicit and never promotes fixture evidence. The report contains raw scoped jobs and must remain coordinator-local. It cannot execute jobs. Continue with the existing per-job approved rootless local runner or signed encrypted dispatch, not a new unrestricted worker API.

## MCP local transport

From a trusted clean checkout at the reviewed source revision, start node scripts/amee-cognitive-mcp.mjs via an MCP-compatible local stdio host. It exposes amee_status, amee_plan and amee_deliberate only. It rejects unsupported tool names, notifications that attempt execution, oversized input frames and oversized responses. There is no listener, HTTP endpoint, registry mutation, shell, job export or write/merge authority. The server trusts its host environment and checkout; it is not a sandbox. A compatible host must enforce authentication and permissions before any remote bridge is considered. A ChatGPT skills package cannot start this local process by itself. Do not expose your home workstation on the internet. Native ChatGPT attachment, host authentication and protocol conformance testing with a real client remain unverified.

## Scientific evaluation

Run observer/experiments/cognitive-orchestration/verify.mjs through the existing role-aware CI. Compare a static mandatory-team baseline with adaptive consultation under fixed tasks, feedback sequences, source/model/configuration, resource constraints and independent acceptance. Record actual useful consultations, false-positive vetoes, omitted important evidence, blocked outcomes, tokens, wall time and security regressions; unavailable values remain null. Consultation units are not measured resource use. The CI fixture is synthetic; it does not establish model quality or actual learning. Existing AMEE v0.7 independently signed function-level suites and control-plane paired comparisons remain separate. No automatic evidence admission or competency updates are added.

## Remaining production requirements

Provision real pinned model images and operator-approved workers; verify local isolation and model quality on the actual host. Recover and audit the existing Workshop distributed coordinator before building a transport adapter. Connect a supported authenticated MCP endpoint only after approval and review. Verify typed live feedback, scheduling, replay recovery, independent acceptance, and benchmark outcomes before claiming a production autonomous expert system. This increment is a bounded proposal loop and local interface, not a continuously running brain or an automatic merger.
