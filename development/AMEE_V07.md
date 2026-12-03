# AMEE v0.7 — Independent acceptance laboratory

Status: paired black-box acceptance evaluator for scoped JavaScript function proposals. No automatic application, Git commit, merge, or competency evidence admission.

## Trust and execution

The independent reviewer authors a suite before inspecting candidate output and signs its canonical suitePayload bytes with an out-of-band Ed25519 key. The suite is bound to the job, source commit, existing assigned target .mjs file, named export, exact immutable evaluation image, bounded resources and explicit input/expected pairs. The human coordinator holds the reviewer trust anchors separately from the worker. Signature verification authenticates the suite; it cannot prove the reviewer is independent or that cases are representative. Keep test vectors and approvals private.

The evaluator rebuilds the ownership scope from the original trusted checkout (same commit and clean scoped files/policies) and compares the context manifest and source digests to the supplied job. It validates the candidate through the existing result validator, including base and proposed hashes. Only the in-memory scoped overlay is changed; the original checkout is untouched. The suite target must already exist to enable a paired comparison. Deletions, renames, multi-role integration tests, arbitrary test commands, and full-repository acceptance are not supported in this increment.

For every case the baseline and candidate run separately, in fresh containers, with identical resources and input. Only the target export name, scoped code, input and resource limits are sent; expected values and other cases stay outside the container. The coordinator compares the returned JSON value against the independently defined expected value with canonical object-key order. No worker pass claim or output-provided test status is accepted. Finite JSON only, bounded depth and size; maximum 64 cases and 300 seconds summed trial timeouts (container setup/cleanup adds overhead). No retry or selective omission. A malformed response fails the case; a runner error halts further execution and marks remaining cases inconclusive. Results include case IDs, output digests, baseline and candidate counts, regressions, improvements, and suite/candidate digests. A pass is a scoped test result, not evidence of complete correctness or merge approval.

## Provision and evaluate

On a trusted rootless Linux worker host, provision a locally available, reviewed, digest-pinned Node-compatible base image (Node 22 recommended). Build the offline evaluator:

```sh
docker build --network=none --pull=false --build-arg BASE_IMAGE=YOUR_PINNED_LOCAL_BASE -t amee-acceptance development/amee-acceptance
docker image inspect --format '{{.Id}}' amee-acceptance
```

Use the actual immutable image ID in the signed suite. For example, its shape is:

```json
{
  "version": 1,
  "suiteId": "score-v1",
  "jobId": "JOB-<actual job digest>",
  "sourceCommit": "<actual pinned commit>",
  "targetPath": "cognition/self-model/v0.mjs",
  "exportName": "score",
  "imageId": "sha256:<actual local image ID>",
  "limits": {"memoryMiB": 128, "milliseconds": 1000},
  "cases": [{"id": "negative", "input": -3, "expected": -6}]
}
```

Illustrative shape only: the named export and vector are synthetic. Use the actual assigned target and independent acceptance requirements. Sign suitePayload(suite) with the independent reviewer private key; keep private keys outside the repository. The local evaluator configuration contains root (trusted checkout path, optional), attestation (reviewerId and base64 signature), trustAnchors (reviewer ID to public PEM), dockerBinary, socketPath, smokeTestFile (actual independently reviewed local isolation evidence), and approval. Approval contains jobId, suiteSha256 (suiteDigest(suite)), candidateSha256 (from prepareAcceptance), imageId, isolationSmokeTestSha256, and allowAcceptance: true. The approval and isolation evidence must be supplied by the local human operator, never by the candidate. The artifact digest is verified but the semantic validity of the smoke test remains an operator responsibility. The real path only accepts reviewed-proposal jobs. The evaluator trusts the coordinator to have prepared the job using independently admitted evidence; it does not reauthenticate the expert benchmark registry. Job mode is not itself authentication.

```sh
node scripts/amee-acceptance.mjs job.json candidate.json suite.json local-evaluator-config.json > acceptance-report.json
```

Exit 2 indicates a non-passing result. Invalid inputs produce errors. Keep job, suite, candidate, report, keys and configs private outside Git. Do not invoke arbitrary candidate code on the host. The adapter uses the existing local rootless Docker safeguards: no network, host mounts, privileged user, capabilities, or writable root filesystem; bounded temporary files, memory, CPU, PIDs, output and execution time. A malicious candidate can still manipulate its own output and attempt to escape container isolation; use a trusted patched host and independently verified image. No acceptance report is automatically converted into reviewed benchmark evidence.

## Verification

```sh
node observer/experiments/amee-acceptance/verify.mjs
```

CI executes known synthetic source only in a fixture subprocess, compares baseline and candidate against independently specified vectors, detects regressions, checks signature/policy/digest/scope violations and infrastructure failure handling. Real rootless container enforcement, real model-generated candidates, and hardware behavior are not verified by this CI. Do not label fixture outcomes as real performance.

## Next

Add authenticated, append-only acceptance event records and independent evidence admission for multiple held-out tasks (not individual correlated test cases). Extend the dashboard with authenticated result metadata. Preregister a three-condition comparison using the existing matched-control protocol as a baseline, with task/seed-level pairing and no aggregate consciousness or quality score.
