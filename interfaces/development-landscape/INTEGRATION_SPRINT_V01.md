# Integration-first sprint: 4D development evidence in Chat

Status: review candidate, based on accepted commit 2760050e6838e6325afe96bc08859602dd5b58ea. Supersedes candidate #174's earlier base. No protected paths changed.

## Working path

1. Use the existing public GitHub collector and Landscape importer to supply repository/commit/file/symbol graph metadata. Chat and the existing stdio MCP share search and bounded neighborhood functions.
2. In a trusted checkout, explicitly run the operator adapter below. It reuses the existing Self-Model Memory Fabric search/read/diff, prospective-goal ledger, landscape topology metrics and hypothetical projections, AMEE context preparation and active AGCP briefs. It can summarize an existing AMEE acceptance report without admitting it as verified evidence. Only the coordinator may run this tool; no model-driven shell, arbitrary network requests or repo writes.
3. Review the generated JSON for sensitive content. Import the packet using Landscape > Chat self & repository evidence > Development evidence packet, and explicitly approve sharing. Use a browser model and ask about relevant history, architecture, goals, experiments or governance. Relevant packet rows are automatically selected per request after the ordinary history fits the configured byte budget. The optional reference is transported separately from the complete user turn. The Transformers worker first fits the baseline using its actual rendered prompt tokenizer, then includes the fixed guidance and reference in the final user-role message only if the augmented prompt fits without displacing baseline history. The receipt records included/omitted-budget/omitted-template/omitted-invalid/not-requested. No dynamic source text enters system instructions. GGUF currently omits the optional reference and reports omitted-unverified-tokenizer; exact template counting for its pinned runtime is not yet verified. exo receives no new reference. Request diagnostics record packet digest and selected IDs.
4. Disable clears current packet/graph/source consent. Prior replies may contain excerpts and remain in history and exports, including if the user later selects exo. The checksum detects accidental alteration, not malicious authorship, evidence authenticity or actual public visibility. Import public/reviewed material only.

## Example

From the repo root, use exact full commit SHAs (not moving branch names):

```sh
node scripts/development-evidence-packet.mjs --review-public-output \
  --head "$(git rev-parse HEAD)" --base "$(git rev-parse HEAD~1)" \
  --query "self model memory architecture" > /tmp/conscios-evidence.json
```

Optional arguments: `--landscape /path/to/public-collector.json`; `--scenario /path/to/projection-scenario.json` (requires landscape); `--goals /path/to/exported-ledger.json`; `--plan /path/to/amee-request.json` (requires current clean scoped HEAD); `--receipt /path/to/acceptance-report.json`. The adapter generates a read-only in-memory context bundle, emits a bounded summary, and never materializes assignments or dispatches workers. It uses the existing projection CLI in a private temporary directory and deletes the temporary artifacts. Never publish private exports, unreviewed output, local source or raw logs. A report is an imported claim, not an independently authenticated receipt. Missing optional inputs mean the corresponding evidence is unavailable, not that the feature passed.

## Acceptance

The fixture creates a real temporary Git checkout, executes the existing memory, projection and quality CLIs, restores the existing goal ledger, prepares an ownership-constrained AMEE context and AGCP brief, retains a synthetic failed acceptance report, and checks that source remains unchanged. Browser inference-input fixtures verify consent, checksum, revocation, provider boundary, selected evidence provenance and role separation. Controlled-tokenizer and actual host-boundary fixtures test exact-fit rejection, optional omission, preservation of the current turn and history, and successful inclusion. Fixtures do not establish real-model comprehension, consciousness, security certification or physical-device performance.

## Remaining integration

The packet is an operator-mediated bridge, not an autonomous tool-call broker. Live local MCP access, per-query source retrieval without preparing a packet, authenticated experiment ingestion, persistent goal authoring UI, worker dispatch/independent acceptance, and promotion of validated recurrent cognition are outstanding. The compact Workbench cannot execute Node CLIs directly. Keep permission to propose separate from execution and merge. The protected workflow override and Playwright upgrade (#169/#167) need Guardian review before promotion; neither is bypassed by this sprint.

## Troubleshooting / release readiness, 2026-12-13

Candidate 9a47c7d33ad18952464bb732dbbde051e5a281e6: 32/35 workflows succeeded. Cognitive Workbench run 49160720077 passed the real-Git integration, source-evidence, consent and checksum fixtures, but failed its protected explicit 96000-byte release override (110158 emitted bytes). Browser AI Host run 49160720124 and Responsive Browser UX run 49160720148 failed their Playwright/Chromium installation on ubuntu26.04-x64. The earlier layout failure was not present in the deterministic browser-host job on this candidate. Do not interpret installation failure as a passing browser test. #175's 384000 default is accepted; #169 and #167 track the protected workflow corrections and still require Guardian review. No protected file edits or test bypasses.

Codex P2 review on 9a47c7d: optional references crowded the final user turn under small input-token caps. Corrected by keeping reference separate, fitting baseline first, then including optional data only if actual template-token accounting permits it without dropping baseline history. Context diagnostics record delivery separately from selected reference IDs. Added controlled tokenizer, host and input fixtures; fresh-head results must be checked before merge. Normal GGUF generation is unchanged, but evidence delivery is explicitly withheld until exact budget verification is available. No independent security assessment or real physical-device evidence test yet.

Promotion criteria: latest exact-head source review without unresolved findings; all required workflows green including real-browser and mobile-layout verification; no protected workflow workarounds; accepted deployable artifact, and physical-device follow-up for evidence-enabled and evidence-omitted turns. This checklist does not grant execution/merge authority. A separate human/Guardian-approved workflow repair is required for remaining protected failures.
