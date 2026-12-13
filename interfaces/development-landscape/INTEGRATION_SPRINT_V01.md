# Integration-first sprint: 4D development evidence in Chat

Status: review candidate, based on accepted commit 2760050e6838e6325afe96bc08859602dd5b58ea. Supersedes candidate #174's earlier base. No protected paths changed.

## Working path

1. Use the existing public GitHub collector and Landscape importer to supply repository/commit/file/symbol graph metadata. Chat and the existing stdio MCP share search and bounded neighborhood functions.
2. In a trusted checkout, explicitly run the operator adapter below. It reuses the existing Self-Model Memory Fabric search/read/diff, prospective-goal ledger, landscape topology metrics and hypothetical projections, AMEE context preparation and active AGCP briefs. It can summarize an existing AMEE acceptance report without admitting it as verified evidence. Only the coordinator may run this tool; no model-driven shell, arbitrary network requests or repo writes.
3. Review the generated JSON for sensitive content. Import the packet using Landscape > Chat self & repository evidence > Development evidence packet, and explicitly approve sharing. Use a browser model and ask about relevant history, architecture, goals, experiments or governance. Relevant packet rows are automatically selected per request within the configured context envelope, alongside existing source/graph evidence when space permits. The final user-role message contains the untrusted references, never dynamic system instructions. Request diagnostics record packet digest and selected IDs.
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

The fixture creates a real temporary Git checkout, executes the existing memory, projection and quality CLIs, restores the existing goal ledger, prepares an ownership-constrained AMEE context and AGCP brief, retains a synthetic failed acceptance report, and checks that source remains unchanged. Browser inference-input fixtures verify consent, checksum, revocation, provider boundary, selected evidence provenance and role separation. Fixtures do not establish real-model comprehension, consciousness, security certification or physical-device performance.

## Remaining integration

The packet is an operator-mediated bridge, not an autonomous tool-call broker. Live local MCP access, per-query source retrieval without preparing a packet, authenticated experiment ingestion, persistent goal authoring UI, worker dispatch/independent acceptance, and promotion of validated recurrent cognition are outstanding. The compact Workbench cannot execute Node CLIs directly. Keep permission to propose separate from execution and merge. The protected workflow override and Playwright upgrade (#169/#167) need Guardian review before promotion; neither is bypassed by this sprint.
