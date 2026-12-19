# Native neural workspace v0.1 — shadow-only rehearsal

Source baseline: cddf7d11a6bd69dbe2c5b4d3d16f74fb2cb4626b. Owner: ObserverScientist. This experiment does not import, replace, or influence the accepted cognitive runtime. No network calls, pretrained weights, external inference, production data, persistence, or action authority.

## Hypothesis and limits

A small trainable ReLU network can represent nonlinear interactions among the four documented workspace salience features (novelty, goal relevance, prediction error, urgency), where a single linear classifier cannot represent the synthetic label boundary exactly. This is a mathematical rehearsal, not a test of real workspace utility or of consciousness. Labels are authored synthetic rules: positive if both novelty and prediction error exceed 0.6, or both relevance and urgency exceed 0.6. This favors a nonlinear model by design; no real-world benefit follows from success.

## Reproduce

From the repository root with Node:

```sh
node --input-type=module -e "import {experiment} from './observer/experiments/native-neural-workspace/experiment.mjs'; console.log(JSON.stringify(experiment(),null,2))"
```

The experiment implements random initialization, affine layers, ReLU, sigmoid, binary cross-entropy gradients and seeded shuffled SGD from scratch. 4 inputs, 12 hidden units, 1 output, 73 trainable parameters. Train a 5-parameter logistic comparator on the same 1,000 examples and a separately generated 800-example holdout per seed. A fixed equal-weight score is illustrative only, not the accepted runtime baseline or calibrated probability. Pair ranking compares adjacent pairs of holdout examples with different labels. No holdout-based hyperparameter tuning is claimed; this is not a preregistered independent evaluation.

Executed in the connector JavaScript isolate before committing (not Node CI): finite-difference gradient maximum absolute error 8.43e-12, out-of-range feature rejected. Synthetic holdout accuracy for seeds 17, 29, 43: native 94.375%, 94.375%, 91.0%; fitted linear 83.0%, 84.0%, 82.25%. These are author-run fixture results, not reviewed AMEE competency evidence. Independent review and repository CI remain outstanding.

## Proposed research sequence (not authorization)

1. GlobalWorkspace and ObserverScientist define a bounded event-ranking contract, baseline from exact accepted source, disjoint task/session splits and independently adjudicated or outcome-based labels. Evaluate top-k utility, false omissions, calibration, latency, and distribution shift; compare fixed and learned linear, nonlinear, and shuffled-label baselines. Maintain Guardian escalation separately.
2. Each cognitive owner may propose native predictors or encoders on their owned paths: Sensorium encoding; WorldModel and SelfModel predictive state; Memory retrieval; Counterfactual rollout; Metacognition calibration; Homeostasis forecasting; Executive proposal scoring. Typed artifacts and existing directed communication edges remain mandatory.
3. Expression may investigate an original small tokenizer and language model with licensed/consented data, randomly initialized weights, held-out evaluation and bounded context. No claim of general-purpose LLM equivalence.
4. Executive may propose versioned inference integration only after independent evidence and governance review. Keep the current deterministic phenotype and adapters intact until approved; no learned module can modify permissions, Guardian veto, training data access, or deployment authority. No autonomous self-training on user records or self-approval. A separate human-approved release decision is required.

AMEE is a development workflow, not this cognitive model. Native engineering-worker models are a separate research track requiring scoped independent acceptance and evidence admission under existing AMEE protocols. No protected paths change here.
