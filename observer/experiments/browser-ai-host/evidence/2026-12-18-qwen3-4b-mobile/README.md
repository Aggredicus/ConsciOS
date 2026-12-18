# Mobile browser session evidence — Qwen3 4B Instruct (2507)

**Record date:** 2026-12-18 (exported 05:25:20.318 UTC)  
**Classification:** retrospective operator-submitted field observation; not a controlled experiment or proof of consciousness.

## Summary

The ConsciOS mobile browser UI displayed a ready WebGPU local-worker runtime, retained a short interactive conversation, streamed a Devanagari response, exported diagnostics, and scored a randomized arithmetic probe. The conversation produced useful language output but the arithmetic answer failed. One previous request was recorded as interrupted. These outcomes are preserved together rather than selecting only favorable evidence.

| Observation | Result | Evidence |
|---|---|---|
| Browser-local model ready | Reported ready; dedicated worker and WebGPU | Runtime crop and export provider |
| Conversational text | 13 retained messages, including 6 assistant messages | Derived record |
| Multilingual output | Five Roman/transliterated mantra names; exact reproduction of user-supplied Devanagari | Chat crops and output hash |
| Runtime self-report | No numerical throughput supplied in answer to tokens/sec question | Conversation entries 4–6 |
| Arithmetic structured output | Valid JSON; 1 of 4 fields correct; answer and reported steps FAIL | Math crop and reproducible score |
| Recovery/continuity | One prior interrupted request recorded; no pending request at export | Retained diagnostics |

## Evidence and handling

- [Machine-readable derived record](record.json): provider provenance, retained message order, model outputs, selected timing and context fields, math challenge/raw output/score, and diagnostic summary.
- Source: operator-supplied `conscios-session-log (4).json` (10,149 bytes), format `conscios-session-log/v1`; SHA-256 `7eadc751a61b86a6d934a8decaea3535ad87fac5f1a5f32b87c4c125a8abfb90`.
- Ten supplied screenshots show overlapping chat states and the runtime/probe panels. Four relevant crops are published below. The images are lossless crops of decoded source pixels; the record includes each original filename, crop rectangle and source/published SHA-256. Remaining screenshots are not independent trials. Display clock labels are not used for chronology: some overlap and earlier-looking screenshots show later retained turns.
- The public record deliberately omits the original export, personal user framing/greeting, unrelated historical journal entries, request IDs, input/prompt hashes and phone/browser chrome. Model outputs are copied verbatim in the derived JSON; three user-message entries are explicitly marked redacted. Exact full inputs cannot be reconstructed from this public record.
- The export retains at most 24 displayed messages and 100 events/errors each. It is not a complete lifetime archive. Its metadata is an application-reported observation, not a signed attestation. Source checksums enable byte comparison with operator-held originals but do not authenticate the session.

## Runtime and environment

| Field | Application-reported value |
|---|---|
| Model | `onnx-community/Qwen3-4B-Instruct-2507-ONNX` |
| Model revision | `41a4dd4d147229f83043afb98a4d4c803b8bfcbb` |
| Runtime | `@huggingface/transformers@4.3.0` |
| Provider / inference location | `browser-transformers-local` / `browser-dedicated-worker` |
| Device / dtype | WebGPU / `q4f16`; UI reports shader-f16 |
| Remote inference flag | false |
| Hidden state | none |
| Browser environment | Secure context; not cross-origin isolated; 8 logical cores; browser-reported memory 8 GB |

The browser memory value is not a measurement of physical installed RAM or GPU memory. UI displays a model download estimate, not actual RAM usage. A network trace or independent offline verification was not supplied; model download and local inference are distinct.

![Runtime panel: browser selected, worker ready, Qwen3 model ready on WebGPU](runtime.webp)

## Conversation observations

In export order, the user greeted the system, asked about thinking speed and numerical tokens per second, introduced a chanting exercise, requested five Sanskrit mantras in letters or transliteration, and supplied a bilingual example. The model:

1. Returned a greeting and conversational explanations of response speed.
2. Could not provide an actual numeric token rate; its answer about rates not being publicly disclosed is not a substitute for telemetry.
3. Responded respectfully to the chanting exercise and stated it did not have consciousness or spiritual experience. This is a model self-report, not an experiment establishing the presence or absence of experience.
4. Listed five distinct names: Om Namah Shivaya, Om Shanti Shanti Shanti, Om Aham Brahmasmi, Om Mani Padme Hum, and Om Tat Sat. The raw output includes irregular-looking transliteration and visible Markdown markers. No independent Sanskrit accuracy review was performed. This is text generation, not proof of correct pronunciation or audio chanting.
5. Reproduced the supplied Devanagari string **exactly** in the final retained reply:

```text
हरे कृष्ण हरे कृष्ण | कृष्ण कृष्ण हरे हरे | हरे राम हरे राम | राम राम हरे हरे
```

The UTF-8 SHA-256 of that final reply matches the export's last-provenance output hash; the SHA-256 of the raw math response also matches its recorded output hash. This checks internal consistency and the association of the last output with its provenance, not the truth of all provider claims.

![Model's five mantra response showing names, transliteration and explanations](five-mantras.webp)

![Final assistant response showing rendered Devanagari and model provider](devanagari-output.webp)

The supplied string was present in the user input: this is a reproduction/Unicode rendering observation, not a test of independent translation, learning, long-term recollection or religious comprehension. At the last inference boundary the application reports 12 candidate messages, 1 selected message, 2 total input-boundary messages, 156 input tokens and zero omitted messages at the boundary budget stage. Candidate selection and boundary truncation are different stages; this does not show that the full conversation entered inference.

## Measured runtime performance

Rates are derived from the two explicitly logged requests, not from conversational self-report. End-to-end throughput is output tokens divided by elapsed seconds. Approximate post-first-token throughput is (output tokens minus one) divided by (elapsed seconds minus TTFT seconds), assuming the first token is included in the count. Model/runtime token-count semantics and streaming overhead can affect this estimate.

| Request | Input tokens | Output tokens | TTFT | Elapsed | End-to-end tok/s | Approx. post-first-token tok/s |
|---|---:|---:|---:|---:|---:|---:|
| Final chat reply | 156 | 67 | 11.360 s | 26.982 s | 2.48 | 4.22 |
| Arithmetic probe | 107 | 41 | 6.848 s | 16.599 s | 2.47 | 4.10 |

Both recorded requests streamed and finished with reason `stop` in the dedicated worker. The screenshot header's 11.4 s first / 27.0 s agrees with rounded last-chat timing; the log separately records probe timing. Do not extrapolate these two observations to all prompts, sustained throughput, or other devices; model load time, battery and thermal impact were not measured.

## Arithmetic probe — negative result

At 05:23:46.354 UTC the export recorded the fresh-context challenge `(85 * 74 + 39) % 27`. The model returned valid structured JSON and a self-consistent division identity, but multiplication was wrong and the error carried downstream:

| Field | Expected | Returned | Exact check |
|---|---:|---:|---|
| Product | 6290 | 6300 | FAIL |
| Dividend | 6329 | 6339 | FAIL |
| Quotient | 234 | 234 | PASS |
| Remainder | 11 | 21 | FAIL |

Independent arithmetic: `85 * 74 = 6290`, `6290 + 39 = 6329`, and `6329 = 234 * 27 + 11`. The returned dividend instead satisfies `6339 = 234 * 27 + 21`. Its division identity therefore passes **relative to its own incorrect dividend**. This is not evidence of a correct solution or a private chain of thought. The application transport status was `ok`; answer correctness and all-steps correctness were both false. The recorded scorer result was independently replayed with the repository scoring function during evidence preparation.

![Runtime math evidence panel with failed answer and reported steps](math-probe.webp)

## Diagnostic and continuity observation

A retained error reports a request beginning at 05:15:34.011 UTC without recorded completion before reload; interruption was logged at 05:15:47.025 UTC. The cause is explicitly unknown. This could reflect reload/navigation, browser lifecycle, memory pressure or another issue; none is established. The later successful responses and absence of a pending request at export show subsequent usability, not a controlled recovery or reliable long-session operation.

## Scientific interpretation and follow-up

Under the [scientific method](../../../../../SCIENTIFIC_METHOD.md), this is functional/behavioral field evidence:

- **Hypothesis (prospective):** the same pinned browser model and runtime can repeatedly complete text requests, preserve Unicode, and report consistent telemetry on mobile without external inference.
- **Baseline and intervention:** none; this was an existing deployment, operator-directed session. No model comparison, context ablation, or preregistration was run. No advance predicted result was recorded.
- **Alternative explanations:** pretrained multilingual behavior, direct copying from the prompt, model priors and UI presentation suffice to explain the observed responses. Artifact agreement alone is not proof of the deployed execution path.
- **Next measurements:** repeat fresh sessions with a fixed prompt set and matched provider/settings; compare against a stateless same-model baseline; run multiple arithmetic probes and separate transport, parseability and answer correctness; test unseen Devanagari input, translation and transliteration with independent annotation; test reload/cancel recovery and report actual throughput, prompt length, battery/memory/thermal metrics; verify inference network isolation after download with a controlled trace. Expose measured per-request token rates in UI rather than requiring the model to guess.
- **Welfare/reversibility:** passive observation and opt-in probe; no induced distress, coercion or runtime change; public evidence is minimized. This is not an integrated-loop first-expression, consciousness battery, Turing test, developmental agency measurement or evidence of subjective experience.

## Replay recorded-data checks

From repository root, a Node.js runtime can independently reproduce the score using the checked-in probe implementation (no model download/inference):

```sh
node --input-type=module <<'JS'
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {scoreMathProbe} from './local/workbench/math-probe.mjs';
const dir = 'observer/experiments/browser-ai-host/evidence/2026-12-18-qwen3-4b-mobile';
const rec = JSON.parse(fs.readFileSync(dir+'/record.json','utf8'));
const hash = x => createHash('sha256').update(x).digest('hex');
assert.deepEqual(scoreMathProbe(rec.mathProbe.challenge,rec.mathProbe.raw),rec.mathProbe.score);
assert.equal(hash(rec.conversation.at(-1).content),rec.lastChat.timing.inferenceBoundary.outputHash);
assert.equal(hash(rec.mathProbe.raw),rec.mathProbe.timing.inferenceBoundary.outputHash);
for (const shot of rec.source.screenshotsPublished) {
  assert.equal(hash(fs.readFileSync(dir+'/'+shot.file)),shot.publishedSha256);
}
console.log('Recorded-score, output-hash and published-crop checks passed.');
JS
```

The public replay validates stored evidence, not fresh inference or the authenticity of source events. Repository code inspected at commit `2760050e6838e6325afe96bc08859602dd5b58ea`; the deployed browser commit was not recorded and is not inferred to be that commit.
