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

## Reviewed local model batch (follow-on candidate)

The local-only amee-cognitive-local-batch.mjs composes the reviewed job builder and the existing rootless Docker model runner. It does not add a scheduler, expose a remote inference endpoint, or bypass the per-job approval requirement. It prepares jobs with the signed registry and evidence trust configuration; fixture execution mode is not accepted.

From the exact trusted clean checkout, create a private owner-only Linux directory outside Git. Use fresh output names. The private config JSON contains exactly input (the deliberate request), selection (existing AMEE selection budget/suite), registry, evidenceTrust (trusted reviewer keys, attestations, artifactRoot). Do not commit these files. Prepare the job set with:

    node scripts/amee-cognitive-local-batch.mjs prepare /absolute/private/config.json /absolute/private/prepared.json

The local operator independently reviews each exact job and supplies a separate private approvals JSON: dockerBinary, socketPath, approvals (one item per job). Each item contains approval (the existing verifyModelApproval contract: jobId, imageId, configurationSha256, isolationSmokeTestSha256, allowProposalInference) and smokeTestFile (absolute private path to actual independently assessed isolation evidence). The script checks the evidence bytes against the approval digest but does not establish the semantic adequacy of the smoke test. The model image and configuration must be independently provisioned and pinned. Never substitute fixture credentials, digests, or outcomes for actual evidence.

    node scripts/amee-cognitive-local-batch.mjs run /absolute/private/config.json /absolute/private/results.json /absolute/private/approvals.json

The run path regenerates the reviewed job set, rejects incomplete teams or missing/duplicate/stale approvals, preflights all jobs before launching any worker, and invokes the existing runner serially. It rechecks the exact clean source before/after each worker, stops after the first execution failure, and never retries automatically. Results are candidate-only, require independent acceptance, and confer no merge or evidence-admission authority. Private files require owner-only POSIX permissions, canonical parent path, and no final symlink. Results are published via the existing exclusive private artifact writer; an output publication failure does not authorize a retry. Do not place inputs, credentials or outputs in any repository or shared/synced folder.

This is an actual local code path for approved model inference, but CI exercises only synthetic signed preflight evidence and unavailable-worker fail-closed behavior. Real inference, isolation, live worker transport and a ChatGPT connection are not verified. The recovered LAW Swarm branch agent/rust-swarm-original-v0 at 138700f11185a8aff3cabc77f1fd1f105bd2506f is still a separate experimental three-tool SSH prototype, not a compatible AMEE execution backend; do not pass AMEE job data or authority to it. Its durable queue and transport can be assessed independently before a future compatible adapter is reviewed.

## Unified local MCP integration (v0.13 candidate)

One stdio server now exposes ten tools: amee_status, amee_plan, amee_deliberate, conscios_status, conscios_cognize, conscios_experiment, amee_inspect, amee_context, amee_select and amee_compare. The original three operations retain their request shapes. Cognition executes the accepted stateless scheduler, not a language model. The context tool returns only scoped metadata. Selection optionally reads AMEE_REGISTRY_FILE and AMEE_TRUST_FILE from the local operator environment using owner-only Linux input guards, verifies independent signatures and artifacts, and fails closed without evidence. No fixture fallback. Comparison is descriptive and cannot admit evidence. The local server rejects dirty or changed checkouts; restart after a reviewed update. The plugin cannot launch this server from ChatGPT web/mobile. Run the readiness command from a trusted reviewed clean checkout: `node scripts/amee-readiness.mjs`. Real independently approved model jobs remain the separate local batch path; no job or arbitrary code execution via MCP.
