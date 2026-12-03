# AMEE v0.4 — Scoped worker execution laboratory

Status: integrated proposal pipeline plus synthetic-worker execution adapter. Real model execution, distributed network dispatch, code application, independent acceptance-test execution, and merge authority remain disabled.

## Pipeline

The coordinator recomputes role ownership and commit-pinned context using v0.1/v0.2, admits reviewed evidence, selects experts using v0.3, and creates one digest-bound job per mandatory role. Each job includes only that role's context bytes, assigned file paths and base hashes, selected expert identity, declared resource estimates, and the pinned source commit. The aggregate job set is coordinator-only; do not pass it to an individual worker.

Workers return JSON with exact job ID, role, source commit, summary, and proposed UTF-8 file replacements. A validator rejects unauthorized paths, mismatched base hashes, duplicate changes, oversized results, NUL bytes, no-ops, and unsolicited claims of acceptance. Valid results remain candidate-only. The coordinator does not apply or run proposed code. Deletions, binaries, and renames are not supported.

## Signed evidence admission

Reviewed evidence requires an Ed25519 signature by an independently trusted reviewer, using an out-of-band public key configured by the human coordinator. Sign the exact bytes returned by evidencePayload(record). The signature covers model/provider/configuration/role/skill/suite identity, source commit, artifact digest, trial counts, and evidence ID. The artifact is a UTF-8 JSON object with version 1, the matching identity fields (profileId, role, providerId, modelId, modelRevision, configurationRevision, skill, suite, sourceCommit), and trials: [{id, passed}]. Duplicate trial IDs, mismatched counts, missing signatures, wrong keys and changed artifact bytes are rejected. Reviewers must still establish independence, non-overlap, suite validity and genuine measurement; cryptographic integrity does not prove these. No production keys or actual benchmark results are supplied.

## Local fixture runner

Prepare a synthetic job set from a trusted Git checkout using a fixture registry:

```sh
node scripts/amee-worker-jobs.mjs request.json fixture-registry.json --simulate
node observer/experiments/amee-workers/verify.mjs
```

Save only one job object from the coordinator output to a private job file. The optional Linux runner requires a trusted, user-owned local rootless Docker socket; rootless cgroup v2 with memory, swap, CPU and PID enforcement; seccomp; a locally installed, immutable Linux image ID with no image volumes or healthcheck; and a trusted absolute Docker executable path. The example Dockerfile uses an explicitly operator-chosen, preinstalled, digest-pinned Node-compatible base image, with no network access during the build:

```sh
docker build --network=none --pull=false --build-arg BASE_IMAGE=node@sha256:YOUR_VERIFIED_BASE_DIGEST -t amee-fixture development/amee-fixture
docker image inspect --format '{{.Id}}' amee-fixture
node scripts/amee-local-worker.mjs job.json /usr/bin/docker /run/user/YOUR_UID/docker.sock sha256:YOUR_LOCAL_IMAGE_ID
```

The Docker command has no network or host mounts, no capabilities, no privilege escalation, a nonroot user, read-only root filesystem, bounded tmpfs, resource limits and bounded stdout. The coordinator attempts forced cleanup and verifies the named container is gone even on timeout. The input is delivered via stdin, and the output is parsed as data. No socket or repository is mounted in the container. Resource estimates are not model measurements; token usage is not independently enforced by this fixture runner. There is no fallback to a rootful daemon, arbitrary shell, remote worker or unconfined process. Container isolation relies on a trusted host, kernel, Docker daemon, and operator-reviewed image.

CI exercises the deterministic fixture as a trusted local Node subprocess, validates the generated sandbox command, verifies signatures and tampering controls, and tests cross-role context isolation. It does not provision a rootless Docker daemon or prove runtime container enforcement on the user's machines. Run the optional container smoke test on a suitable host before any real worker integration.

## Next increment

Add an independently reviewed model adapter, verified token and actual resource accounting, runtime container adversarial smoke tests, task-specific acceptance tests in separate isolation, and signed artifact handoffs. Then support multi-machine dispatch using a separately authenticated transport with no implicit context expansion or Git credentials. Never execute a model-generated command on the coordinator or allow workers to merge.

