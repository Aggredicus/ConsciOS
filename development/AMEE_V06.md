# AMEE v0.6 — Self-Model Studio observation

Status: read-only local development visualization. Does not dispatch jobs, run models, apply patches, or authorize merges.

## Open the AMEE dashboard

Open the existing standalone Self-Model Studio. Its toolbar has an **AMEE** button. The dashboard displays the directed communication topology for all 14 canonical cognitive roles; observation-only privileges are distinguished from communication. Select a role in the graph or role grid to inspect the declared assignment, context size, proposed job, configuration fingerprint, conservative score, evidence count, and imported candidate state. The budget panel displays estimated memory, tokens and serial time, never measured usage. Dashed edges mark proposed handoff routes, not actual messages.

The default bundled dashboard contains only the current commit's role topology. It deliberately reports **No run imported** rather than simulating active workers. The raw HTML supports importing a metadata-only observation offline.

## Generate an observation

From a trusted, clean-policy checkout of the observed commit:

```sh
node scripts/amee-studio-observation.mjs > topology.json
node scripts/amee-studio-observation.mjs private-job-set.json private-candidate.json > observation.json
```

A job set is the coordinator output from amee-worker-jobs.mjs. Candidate files are validated candidate-only outputs from the local worker or authenticated receive-result command. Multiple candidate files may be supplied. The exporter requires the job set's pinned commit to equal the checkout HEAD and checks the policy digests against Git. For a historical run, use a trusted checkout at that exact commit. It validates job digests, assignment paths, route edges, selected expert identity, aggregate resource estimates, and each candidate's scope and proposed digest.

Use **Open observation** in the AMEE dashboard to import observation.json. Do not open raw job sets, tickets, receipts or candidate files in the viewer.

Alternatively, embed the observation when building the existing standalone Studio:

```sh
node scripts/self-model-studio-bundle.mjs --data graph.json --amee-jobs private-job-set.json --amee-candidate private-candidate.json --out private-studio/index.html
```

Repeat --amee-candidate for multiple results. Without AMEE flags the existing build automatically embeds the topology, with no run imported. The graph/history features are preserved. The normal CI artifact includes only topology; no private job set is automatically uploaded.

## Privacy and epistemic boundaries

The observation is an allowlist projection. It omits task text, source code, candidate text, paths, model labels, skill labels, reviewer identities, keys, receipts, and raw benchmark records. It retains role names, commit and job IDs, configuration fingerprints, counts, and estimates, which can still be operationally sensitive. Keep private observations and bundled run-specific HTML outside Git and share only after review.

An imported observation is not an independently authenticated event log. The exporter checks internal consistency but does not rerun the evidence signature checks or authenticate the origin of imported candidate records. The viewer labels fixture observations explicitly and never claims measured model performance, active execution, completed acceptance tests, or successful integration. An imported reviewed-evidence label is not independently verified by the viewer. No telemetry from candidate files is promoted to measured outcomes. The viewer renders untrusted imported metadata as text or fixed SVG primitives, accepts only bounded closed-schema observations, and makes no network requests.

## Verification

```sh
node observer/experiments/amee-studio/verify.mjs
```

The verifier constructs a synthetic two-role job set using the actual router, context builder and selector, validates metadata redaction and candidate scope, rejects wrong commit/policy and false acceptance, checks blocked/no-run cases, bundles the real HTML and exercises the dashboard script in a minimal DOM harness. It does not replace a real browser/mobile usability test or verify deployment on physical hardware.

## Next

Add independent isolated acceptance testing, then signed observational events for real inference, acceptance and artifact handoffs. Only then expose observed wall time, token consumption, peak memory, historical success rates and worker availability. Compare the conventional, fixed-role Inverse Conway and adaptive AMEE conditions with a preregistered benchmark. Do not confuse estimates or proposed routes with actual outcomes.
