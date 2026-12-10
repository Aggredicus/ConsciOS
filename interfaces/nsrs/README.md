# Neuro-Symbolic Reasoning Substrate (NSRS) — first sprint

Status: shadow-only candidate, not an accepted phenotype or permission system. This increment implements a bounded finite integer linear constraint vocabulary, rather than a universal model for all reasoning.

## Components

- `runtime/nsrs/model.mjs`: validated bounded model, exact reference enumeration (100,000 assignments max), witness checking, finite-model falsification, SMT-LIB QF_LIA feasibility export and MiniZinc model export. Reference solving of Boolean domains is a SAT baseline, not a competitive SAT algorithm.
- `runtime/nsrs/native_worker.py`: optional Z3 (feasibility and tracked contradiction core), PySAT (Boolean feasibility via bounded truth-table CNF expansion), OR-Tools CP-SAT (feasibility/optimization), MiniZinc with Gecode (feasibility/optimization). Native packages are not bundled. Z3/PySAT do not optimize objectives in this increment.
- `cognition/executive/nsrs-experts.mjs`: model complete required-role assignments, additive resource limits and caller-specified pairwise identity separation. Inputs are already-eligible proposals, not authenticated evidence.
- `cognition/metacognition/nsrs-diagnostics.mjs`: bounded deletion-based conflicting-constraint diagnosis, with explicit incomplete-minimization status.
- `cognition/counterfactual/nsrs-futures.mjs`: compare assumptions against the same finite model/objective.
- `cognition/guardian/nsrs-invariants.lean`: five theorem statements and proof terms for an experimental admissibility definition. This does not verify the existing Guardian, identity, provenance or runtime enforcement.
- `runtime/nsrs/shadow.mjs`: local read-only CLI composition, including bridges for existing AMEE selection reports and Development Landscape quality gate reports.
- `observer/experiments/nsrs/verify.mjs`: synthetic regression assertions. These are not independent AMEE acceptance evidence.

## Model v1

JSON example (save outside the repository if it contains private information):

```json
{"version":1,"variables":[{"name":"a","min":0,"max":1},{"name":"b","min":0,"max":1}],"constraints":[{"id":"choose","terms":{"a":1,"b":1},"op":"=","rhs":1}],"objective":{"sense":"max","terms":{"a":4,"b":2}}}
```

Names are short ASCII identifiers; domains are finite integers in [-1000,1000], at most 64 variables and 128 constraints. Linear terms are maps of variable name to integer coefficient in [-1000,1000]. Relations are =, <=, >=. RHS is bounded by 64 million. Optional objective is null or min/max with the same term format. Missing or unsupported models are rejected or return unknown. No raw SMT, MiniZinc, Python or Lean code from requests is executed. The SMT-LIB export deliberately omits the nonstandard optimization commands; retain the JSON objective.

```sh
node observer/experiments/nsrs/verify.mjs
node runtime/nsrs/shadow.mjs reference < model.json
node runtime/nsrs/shadow.mjs smtlib < model.json > model.smt2
node runtime/nsrs/shadow.mjs minizinc < model.json > model.mzn
```

Optional native dependencies: operator-reviewed and version-pinned installations of z3-solver, python-sat, ortools, and minizinc (also requires trusted MiniZinc CLI and Gecode installation). Use an isolated, offline environment with no secrets, Git credentials, repository mounts or network; enforce OS-level wall time, CPU, memory, process count and output limits. Internal solver budgets are not a security sandbox. Example commands inside that environment:

```sh
python runtime/nsrs/native_worker.py z3 < model.json
python runtime/nsrs/native_worker.py pysat < model.json
python runtime/nsrs/native_worker.py ortools < model.json
python runtime/nsrs/native_worker.py minizinc < model.json
lean cognition/guardian/nsrs-invariants.lean
```

These commands are proposed reproduction steps, not a claim that dependencies or Lean were executed in the sprint environment. Native results carry package version and canonical model SHA-256; version is not a full binary/environment fingerprint. Use CLI check with JSON {"problem":MODEL,"result":NATIVE_RESULT}. It verifies matching model digest, independently checks assignments, and compares UNSAT/optimal claims against the bounded reference when possible. A feasible witness does not prove optimality; a native UNSAT/optimal report beyond the reference cap is uncorroborated. Digests are not signatures. Record source commit and reviewed dependency/image digests externally.

## Role-specific CLI modes

- diagnose: {"problem":MODEL}; falsify: {"problem":MODEL,"property":CONSTRAINT}; futures: {"problem":MODEL,"alternatives":[{"id":"futureA","assumptions":[CONSTRAINT]}]}. Counterexamples concern only the encoded model, not the world.
- experts: {"roles":["Executive","Guardian"],"options":[{"id":"e1","role":"Executive","identity":"operatorA","score":500,"memoryMiB":3,"tokens":4,"milliseconds":5},{"id":"g1","role":"Guardian","identity":"operatorB","score":600,"memoryMiB":2,"tokens":3,"milliseconds":4}],"budget":{"memoryMiB":5,"tokens":7,"milliseconds":9},"independentPairs":[["Executive","Guardian"]]}. Resource quantities are normalized integer units, not actual usage; per-option values <=1000.
- amee: {"report":REPORT,"units":{"memoryMiB":16,"tokens":100,"milliseconds":100},"independentPairs":[["Executive","Guardian"]]}. Supply a locally produced existing AMEE selector report with selected status. The bridge never unblocks a blocked plan, never imports remote options, rounds per-option resource estimates up and budgets down, quantizes the score to 0..1000, and uses provider/model identity only as a conservative proxy. It is not equivalent to the original selector's objective or tie-breaking, is not proof of independent reviewers, and never admits evidence. The returned model can be separately submitted to CP-SAT. A trusted coordinator must authenticate the report and choose the required independence pairs.
- landscape: {"candidates":[{"id":"futureA","report":GATE_REPORT}],"weights":{"dependencyCycles":4,"orphanNodes":1}}. Gate reports come from the existing development-landscape-quality.mjs gate command, must have a common baseline hash and bounded integer deltas. Only reports labeled passing with consistent checks are selectable; weighted quality delta is minimized. Caller must authenticate reports and use the same independently approved gate policy. No repository is modified.

The reference CLI returns unknown on large Cartesian spaces even when CP-SAT might solve them efficiently. Extract the problem from the bridge output for native solving, then check its result. No solver output is a permission, action request, signed acceptance result, or proof of consciousness.

## Integration and scientific boundaries

The runtime composes isolated owned modules; no live cognition import, global workspace broadcast, new protected path, remote endpoint, external actuator, credential access, evidence admission, or self-modification is enabled. WorldModel/SelfModel can eventually submit finite hypotheses and receive counterexamples through existing authorized typed handoffs; there is no automatic belief revision or live inference in this sprint. Human review must approve all promotions. The existing AMEE selector and Guardian remain authoritative for their current responsibilities.

Before promotion: independently review code and security; execute native cross-solver differential tests, Lean compilation, actual Node CLI regression and existing CI; provision reviewed local isolation; preregister baseline comparisons using measured resources and reviewed evidence; then design explicit role-owned integration. Never infer scientific benefit from synthetic fixtures.
