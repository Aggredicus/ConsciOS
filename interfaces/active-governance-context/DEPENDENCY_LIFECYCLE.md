# Controlled dependency lifecycle

Status: proposed engineering standard; no protected workflow changes or deployment authority.

## Always-active quality objective

Pin exact dependency versions and supported execution environments, evaluate upgrades deliberately, and do not indefinitely freeze vulnerable or unsupported dependencies. The Active Governance Context Protocol includes this objective in every role brief. For a dependency change, record:

- previous and proposed versions, source, integrity metadata and license;
- upstream support lifecycle, advisories, relevant release notes and compatibility;
- actual resolved dependencies (lockfile where supported), browser/runtime versions, OS and architecture;
- matched baseline/candidate correctness, security and performance results, including failures;
- rollback plan, review and authorized promotion.

Use digest-pinned images for experiments requiring exact environment identity. A fixed hosted runner label alone does not pin its package inventory. Security-critical patches receive expedited review, not skipped tests. Retain reproducible failure evidence and never treat a missing test as a pass.

## Browser CI compatibility candidate

As of 2026-12-13 the npm latest stable Playwright version is 1.66.0 (https://registry.npmjs.org/playwright/latest); its installation documentation lists Ubuntu 24.04 and 26.04 and supported Node versions (https://playwright.dev/docs/intro). The currently accepted Browser AI Host workflow uses ubuntu-latest, Node 22 and Playwright 1.55.0. Chromium installation failed on Ubuntu 26.04. The proposed replacement is Ubuntu 24.04 with Playwright 1.66.0, preserving Node 22, the actual browser tests and model requirements. This is a candidate baseline, not a tested or security-certified release.

For the Guardian-owned workflows that install Playwright, review the explicit changes:

```yaml
runs-on: ubuntu-24.04
```

```sh
npm install --no-save --no-package-lock --ignore-scripts playwright@1.66.0
./node_modules/.bin/playwright install --with-deps chromium
node scripts/verify-browser-dependency-baseline.mjs
```

Use the actual existing installation location and preserve every existing test. The preflight checks the observed OS, architecture, Node major, exact Playwright version and actual Chromium launch and page evaluation. It does not substitute for dependency integrity review, a committed lockfile, a vulnerability scan, real-model tests, mobile UX tests or swarm pairing tests. Pinning and upgrade together should be compared with the last working baseline and actual runner receipts. The two protected workflows remain unchanged until Guardian review; see issue #167. No skip, allow-failure or runner fallback.

Rollback means reverting the candidate dependency change only to a supported and reviewed baseline, not reinstating a known incompatible environment. Reassess dependencies on relevant advisories, upstream support changes and release planning; a cadence should be established by the operator. Automatic updating or merge authority is not granted.
