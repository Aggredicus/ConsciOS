# AMEE v0.5 — Authenticated distributed proposal inference

Status: opt-in local CPU GGUF proposal adapter and encrypted file-based exchange. No automatic network dispatch, worker discovery, code execution from generated output, code application or merge. No real model or rootless container was run by the repository CI.

## Trust boundary

A trusted coordinator creates one v0.4 job per selected role after validating independently signed evidence. Each worker is provisioned out of band with an identity, its own Ed25519 key pair, the coordinator public key, a unique shared random 32-byte encryption key for that peer pair, and an exact allowlist of role/expert configurations. Never commit private keys, pair keys, plaintext jobs, receipts, approvals, or candidate outputs. Keep them in a private directory outside the checkout. On Windows restrict the file ACLs yourself; POSIX ownership/mode checks are enforced by the CLI. Keep clocks synchronized.

The dispatch protocol encrypts each individual job and candidate using AES-256-GCM and signs the domain-separated header, nonce, ciphertext and tag with Ed25519. The signed header binds the sender, recipient, job digest, random ticket, type and expiration. Peer configuration is trusted and separate from envelope input. A persistent private replay directory claims tickets atomically via exclusive file creation; retain claims until at least expiry and never roll back the ledger. Crash/rollback durability of the underlying filesystem is not guaranteed. A reply is bound to the original ticket and job and may only return validated candidate file replacements. Ticket metadata is visible; source/task text is encrypted. Keys must be rotated on compromise; this static pair-key protocol does not provide forward secrecy. Use an independently authenticated transfer channel where possible. No service port is opened.

A verified receipt does not authorize execution. The operator must explicitly approve the model job and pinned image, and attest to a local isolation smoke test. The receipt and original job remain private. The complete job set is coordinator-only.

## Prepare the jobs

```sh
node scripts/amee-worker-jobs.mjs request.json registry.json --reviewed evidence-trust.json
# Or synthetic rehearsal only:
node scripts/amee-worker-jobs.mjs request.json fixture-registry.json --simulate
```

The reviewed trust file contains trustAnchors (reviewer IDs to Ed25519 public PEM), attestations and artifactRoot as described in AMEE_V04. This release does not manufacture benchmark evidence; genuine reviewed records are a prerequisite for reviewed jobs.

Save only the individual job object from jobs[] to job.json. Create two peer configurations outside the repository, each containing localId, peerId, encryptionKeyHex (64 lowercase hex characters), privateKeyPem (local Ed25519 private PEM), peerPublicKeyPem (the other party's public PEM), replayDirectory (absolute private precreated directory), and optionally ttlMs (default 300000, maximum 3600000). Worker configuration also requires allowedProfiles: [{role, profileId, providerId, modelId, modelRevision, configurationRevision}]. Coordinator and worker IDs reverse across the two files. Generate real random pair keys and distinct signing key pairs using trusted local crypto tools. Do not use demonstration keys. Protect all plaintext outputs (on POSIX set umask 077; on Windows use a private ACL). No default peer, server or secret is shipped.

```sh
# Coordinator
node scripts/amee-dispatch-cli.mjs send-job job.json coordinator-peer.json > ticket.json
# Transfer only ticket.json to the chosen worker via an approved channel.
# Worker
node scripts/amee-dispatch-cli.mjs receive-job ticket.json worker-peer.json > receipt.json
# Save receipt.job as job.json locally. Explicitly approve and run as below.
# Worker: candidate.json is output of the local runner.
node scripts/amee-dispatch-cli.mjs send-result receipt.json candidate.json worker-peer.json > reply.json
# Transfer only reply.json back. Coordinator retains original ticket and job.
node scripts/amee-dispatch-cli.mjs receive-result reply.json ticket.json job.json coordinator-peer.json > reviewed-candidate.json
```

Do not transfer plaintext job/receipt/candidate files between hosts. A ticket must be returned before expiry; issue a fresh ticket after a failed transfer, not a bypass of the replay ledger. The reply signs candidate content only, not telemetry; retain worker-local telemetry for future independent benchmark review.

## Offline model worker

The operator provisions a local immutable Python image with an independently reviewed and pinned llama-cpp-python installation. No dependency installation or model download happens inside the worker. Supply a licensed local GGUF file as development/amee-model/model.gguf and a model-config.json with:

```json
{
  "version": 1,
  "expert": {
    "profileId": "YOUR_PROFILE",
    "providerId": "YOUR_PROVIDER",
    "modelId": "YOUR_MODEL",
    "modelRevision": "sha256:YOUR_GGUF_SHA256",
    "configurationRevision": "YOUR_CONFIGURATION_REVISION"
  },
  "n_ctx": 8192,
  "seed": 42
}
```

These example strings are placeholders, not real model identifiers or hashes. The model revision must contain the exact 64-hex GGUF SHA-256, and the expert must match the job exactly. The files are ignored by Git; do not force-add weights. Build using a locally available digest-pinned base that contains Python and llama-cpp-python:

```sh
docker build --network=none --pull=false --build-arg BASE_IMAGE=YOUR_PINNED_LOCAL_BASE -t amee-model development/amee-model
docker image inspect --format '{{.Id}}' amee-model
sha256sum development/amee-model/model-config.json development/amee-model/model.gguf
```

The worker uses a tool-free text completion prompt, counts exact prompt token IDs before generation, reserves a context slot, and limits generated tokens to the remaining budget. It rejects truncated generation, invalid JSON, duplicate JSON keys and inconsistent backend token accounting. The host validates the entire result and the reported token count, model digest and configuration digest. The model is CPU-only, one thread; GPU passthrough is not enabled. The prompt is generic rather than a model-specific chat template; model quality and compatibility must be tested.

The existing rootless Linux adapter retains no network, no mounts, nonroot UID, cgroup v2 limits, read-only filesystem, time/output bounds, cleanup, and now disables Docker logging and healthchecks. Before running a real model, independently perform and review a rootless isolation smoke test on the target host and record its artifact digest. The trusted local operator supplies an approval JSON containing jobId, imageId, configurationSha256, isolationSmokeTestSha256, and allowProposalInference: true. The smoke-test digest is an operator attestation, not an independently verified test by this adapter; never fabricate it. Run:

```sh
node scripts/amee-local-worker.mjs job.json /usr/bin/docker /run/user/YOUR_UID/docker.sock sha256:YOUR_LOCAL_IMAGE_ID local-approval.json > candidate.json
```

No model-generated code is executed or written to the checkout. The runner outputs candidate-only changes, backend token telemetry and host-observed elapsed container time. Tokens are accounted by the trusted image/backend, not an external hardware monitor. Memory/CPU limits are configured but peak usage is not measured. The existing fixture-only path remains supported without a model approval file.

## Verification and next steps

Run node observer/experiments/amee-dispatch/verify.mjs. CI uses generated test keys, synthetic jobs, file-based round trips, invalid recipients/keys/expiry/replays/tampering, wrong model identity, scope and token violations, and a controlled Python fake backend. It does not install llama-cpp-python or provision a real model/image. No actual multi-host transfer or real inference is claimed. Before production use, test real pinned images and tokenizer compatibility, adversarial container isolation, persistent ledger recovery, independently measured resource use, role-to-role typed handoffs and isolated acceptance tests. Then add worker inventory and automatic scheduling with explicitly authorized authenticated transport. Candidate review and human merge remain required.
