# Independent PR review receipt v1

This candidate extends evidence transport beyond the existing scoped AMEE v0.7 acceptance evaluator. It verifies a reviewer's signed statement and the exact evidence bytes, not actual reviewer independence, test completeness or merge authorization. It never runs candidate code, modifies a repository, creates a reviewer identity or grants authority.

## Procedure

1. The human coordinator identifies an independent reviewer (a different person or genuinely isolated agent, not the producer acting under another role), verifies their identity and obtains their Ed25519 public key out of band. Keep private keys and trust files off Git; do not give them to the producer. The coordinator freezes repository, PR number, exact base/head SHA-1, producer identity list and permitted review time interval (Unix epoch milliseconds).
2. The reviewer obtains a fresh exact-head checkout and independently reviews quality, security, governance and regression evidence. Use reviewer-controlled isolated execution where necessary; do not run untrusted PR code on a privileged host. Record actual observations, limitations, evidence links, reviewer independence and failed or inconclusive checks in a private report. Check exact current base and head again. No acceptance when any required check fails or is inconclusive.
3. Hash the exact evidence report bytes with SHA-256. The receipt JSON contains version:1, repository, pullRequest, baseSha, headSha, reviewerId, reviewedAt (canonical UTC ISO timestamp with milliseconds), verdict (accept/reject/inconclusive), checks (quality/security/governance/regression, each pass/fail/inconclusive), evidenceSha256. Sign the bytes returned by receiptPayload with the reviewer's own Ed25519 private key. The signature is canonical base64. Package as {receipt,signature}.
4. From the trusted, reviewed verifier checkout, the operator uses:

```sh
node scripts/amee-pr-review-receipt.mjs PACKET.json EXPECTED.json TRUST.json EVIDENCE
```

EXPECTED contains repository, pullRequest, baseSha, headSha, producerIds, reviewNotBefore, reviewNotAfter. TRUST maps reviewer ID to verified Ed25519 public PEM. Supply these independently of the candidate. Inputs are bounded. Exit 2 means signed nonacceptance; invalid inputs fail. The verifier does not contact GitHub: the operator must independently revalidate live refs, checks, independence, key provenance and the substance of the evidence. A new commit or base requires new scope and review. Trust and expected files are not worker-supplied. A valid signature is not a proof that claimed findings are true.

The operator must separately authorize the exact merge after all existing gates. No receipt admits competency evidence or supersedes governance. The existing AMEE v0.7 scoped evaluator remains unchanged; these tests use synthetic keys and evidence only. The receipt verifier is optional infrastructure, not a replacement for a real independent reviewer or a requirement to wait for this candidate's merge before conducting human review.
