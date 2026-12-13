# Controlled dependency lifecycle

Status: proposed engineering standard; no protected workflow changes or deployment authority.

## Always-active quality objective

**Latest supported LTS by default.** Select the newest generally available long-term-support release of each operating system and LTS-capable runtime, with current applicable security patches, when compatible with the project and verified against acceptance criteria. For dependencies without an LTS channel, prefer the latest supported stable security-patched release. Pin the reviewed versions and environment explicitly; do not follow floating latest tags in production. An older supported release requires a documented compatibility or safety blocker, accountable owner, compensating controls, review date and migration plan. A vulnerable release is not an acceptable default merely because it is pinned. Verify upstream support and patch status at each release and when advisories arise. The Active Governance Context Protocol includes this objective in every role brief. For a dependency change, record:

- previous and proposed versions, source, integrity metadata and license;
- upstream support lifecycle, advisories, relevant release notes and compatibility;
- actual resolved dependencies (lockfile where supported), browser/runtime versions, OS and architecture;
- matched baseline/candidate correctness, security and performance results, including failures;
- rollback plan, review and authorized promotion.

Use digest-pinned images for experiments requiring exact environment identity. A fixed hosted runner label alone does not pin its package inventory. Security-critical patches receive expedited review, not skipped tests. Triage credible active exploitation, vendor security notices and affected dependencies immediately when discovered; prioritize isolation or disabling affected capabilities while testing a fix. Record exposure, mitigation, owner, evidence and resolution; never wait for the next LTS migration to apply available security fixes. Proposed operating cadence: review advisories daily, inventory and support status weekly, and re-evaluate new LTS releases on publication. These are policy expectations, not an implemented monitoring service. Retain reproducible failure evidence and never treat a missing test as a pass.

## Browser CI compatibility candidate

As of 2026-12-13 the npm latest stable Playwright version is 1.66.0 (https://registry.npmjs.org/playwright/latest); its installation documentation lists Ubuntu 24.04 and 26.04 and supported Node versions (https://playwright.dev/docs/intro). The currently accepted Browser AI Host workflow uses ubuntu-latest, Node 22 and Playwright 1.55.0. Chromium installation failed on Ubuntu 26.04. The proposed replacement is Ubuntu 26.04 LTS with Playwright 1.66.0, retaining the existing Node 22 line only for the isolated compatibility repair; pin its current security-patched 22.24.0 release. Temporary Node exception (proposed): Executive owns a separate migration review by 2026-12-20; reason: isolate OS/browser compatibility from runtime-major changes. Compensating control: use current security-patched Node 22.24.0, preserve all tests, and reassess immediately if an advisory affects that release. Evaluate the newest active Node LTS in a separate candidate. The candidate preserves the actual browser tests and model requirements. This is a candidate baseline, not a tested or security-certified release.

Ubuntu release support: https://ubuntu.com/about/release-cycle ; GitHub runner availability: https://github.com/actions/runner-images/issues/14747 ; Node 22 security patch: https://nodejs.org/en/blog/release/v22.24.0/ .

For the Guardian-owned workflows that install Playwright, review the explicit changes:

```yaml
runs-on: ubuntu-26.04
# In the existing actions/setup-node step:
# node-version: '22.24.0'
```

```sh
npm install --no-save --no-package-lock --ignore-scripts playwright@1.66.0
./node_modules/.bin/playwright install --with-deps chromium
node scripts/verify-browser-dependency-baseline.mjs
```

Use the actual existing installation location and preserve every existing test. The preflight checks the observed OS, architecture, exact Node and Playwright versions and actual Chromium launch and page evaluation. It does not substitute for dependency integrity review, a committed lockfile, a vulnerability scan, real-model tests, mobile UX tests or swarm pairing tests. Pinning and upgrade together should be compared with the last working baseline and actual runner receipts. The two protected workflows remain unchanged until Guardian review; see issue #167. No skip, allow-failure or runner fallback.

Rollback means reverting the candidate dependency change only to a supported and reviewed baseline, not reinstating a known incompatible environment. Reassess dependencies on relevant advisories, upstream support changes and release planning. Automatic updating or merge authority is not granted.
