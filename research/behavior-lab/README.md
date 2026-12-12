# Behavioral Verification Lab

**Experimental research module.** Can a small, deterministic observer recover useful behavioral baselines from software before an AI agent changes it, without model inference or handwritten assertions for every output?

This first prototype characterizes selected local HTTP responses. It is not a general reverse-engineering system, security scanner, API compatibility oracle, or replacement for tests. The original implementation is not assumed correct. A difference may be intended; a match means only that the specified observations matched.

## Quick start (Python 3.10+; standard library only)

From `research/behavior-lab/`:

```sh
python3 -m unittest -v
python3 experiment.py
python3 external_experiment.py
python3 demo.py
```

The experiments start and stop their own loopback servers, uses ephemeral ports, and makes no external API calls. The external experiment uses CPython’s static-file handler with synthetic files; it is not an independent application benchmark. See the [actual CLI-driven demo output](demo-output.txt). For a manual end-to-end run, start this server in a separate terminal:

```sh
python3 reference_app.py --port 8765 --variant before
```

Discover candidates without contacting the application:

```sh
python3 behavior.py discover openapi.json --out candidates.json
```

Review the generated candidates. Discovery only reads an OpenAPI 3 JSON file and proposes literal GET/HEAD paths. It skips required/unresolved parameters, templated paths, security declarations and operation/path server overrides; it does not resolve references, follow server URLs or apply a base path. It does not infer a complete API or authorize any request. An empty candidate manifest must be edited before use. `scenarios.json` is a manually curated manifest for the reference app: it adds a query value and explicitly masks a changing counter. You may supply a reviewed manifest without using discovery.

Capture the baseline before editing:

```sh
python3 behavior.py capture scenarios.json \
  --origin http://127.0.0.1:8765 --out baseline.json
```

Save the printed SHA-256 digest **outside the coding agent's control**. A capture that reports instability or errors exits 2 and is not a passing baseline. Stop the first server; start a modified variant:

```sh
python3 reference_app.py --port 8765 --variant ranking-regression
```

Compare using the recorded digest (replace the placeholder):

```sh
python3 behavior.py compare scenarios.json \
  --origin http://127.0.0.1:8765 --baseline baseline.json \
  --sha256 YOUR_RECORDED_DIGEST
```

This reports `search-order` as changed and three other cases as matched. The changed JSON Pointer paths identify the differences without printing values. Try `key-reorder` for a negative control and `missing-mask` for an inconclusive case. There is deliberately no command to silently replace a baseline; capture to a new file and explicitly review a new digest if the desired behavior changes.

### Exit status

| Code | Capture | Compare |
| --- | --- | --- |
| 0 | All selected repeated observations were stable | All selected observations matched |
| 1 | Not used | At least one difference, no inconclusive cases |
| 2 | Unstable, failed, or invalid capture | At least one inconclusive case or invalid input/evidence |

When both differences and uncertainty exist, the report contains both and exits 2. A matching 404 or 500 is still an observed match, not a successful API request or a completed task. `discover` exits 0 on successful file generation and 2 on invalid input/output. Commands never intentionally overwrite artifacts; write failures can leave a partial file, which must not be trusted.

## What is compared

- Exact HTTP status and hashes of `Content-Type`, `Location` and `Content-Encoding` headers. Other headers are not covered. Redirects are observed, never followed.
- JSON tree shape and typed scalar hashes keyed by RFC 6901-style JSON Pointers. Object key order and insignificant JSON whitespace do not matter; array order does. Numeric lexemes are preserved exactly, conservatively treating `1`, `1.0`, and `1e0` as different. Duplicate keys, nonstandard numeric constants, unsupported encodings and malformed JSON are inconclusive rather than silently normalized.
- Non-JSON response bytes (including empty HEAD bodies) are hashed, not parsed. HEAD does not check the GET body or Content-Length. Compressed responses are unsupported. Ambiguous Content-Length or unsupported/conflicting Transfer-Encoding is inconclusive; valid chunked responses are accepted. Header/body hashing is for comparison, not anonymization.
- Exact, non-root JSON Pointer masks are explicit and reported. The masked value/subtree is excluded, but its presence is required on every sample. Missing masks are inconclusive, and masks never get inferred automatically. A mask can hide a regression in the excluded subtree; keep them narrow.
- Two to five samples on each side. Any observed variability across samples or transport/parse error makes that case inconclusive. Stability across finite samples does not prove determinism. The report retains total difference counts and lists up to 25 paths per case; truncated paths are explicitly marked.

The baseline is bound to the exact normalized manifest and the SHA-256 of `behavior.py`. Changes to the selected requests, masks, sample count, limits or verifier source invalidate comparison before any network request is made. The digest covers baseline bytes. This detects accidental or unauthorized replacement **only if the expected digest and verifier are independently controlled**. An agent that controls both the baseline and the expected digest, or replaces the executing verifier, can subvert the check. The tool does not attest server identity or bind its response to a Git commit. Launch both versions from known builds and equivalent fixture state under independent control when assurance matters.

### Operating boundaries

Only use on authorized disposable local fixture services with synthetic data. The prototype only connects directly to an explicit IPv4 loopback port using HTTP, has no proxy/redirect support, uses GET/HEAD only, and executes at most 500 requests per phase. GET/HEAD can still trigger side effects on a poorly designed service. A local service can contact remote services independently; the tool is not a network sandbox. Per-request connection and response limits, a response deadline, byte/depth/node limits and sequential execution keep the experiment bounded under normal local conditions. It is not hardened for hostile servers or input files. Manifest and baseline files must be trusted, and Python's process scheduling does not provide hard real-time guarantees.

Only hashes of values are stored, but paths and property names may contain sensitive data, and low-entropy values can be guessed from hashes. Do not commit real response snapshots, sensitive paths, or secrets. Fixture examples are synthetic. Store artifacts privately. No cookies, authentication, browser interactions, mutation requests, stateful workflows, performance invariants, automatic source-level route extraction or full behavioral equivalence are implemented in this preview.

## Using with Code Director

The module lives outside the npm package and is opt-in. The core CLI and MCP schemas are unchanged. After capturing a trusted baseline before the change, add the compare command as a `verifyCommand` or a named check in `.codedirector/checks.yaml` in your own project (with appropriate absolute paths or project-relative paths). Start the candidate server independently from the artifact you want to test; the probe does not launch it for you. Protect the manifest, verifier, baseline and expected digest independently. Use a fresh `cdir verify` after any service/environment change; repository-based evidence reuse cannot detect external server changes. The existing generic verify-command interface treats nonzero exits as failed checks, including this module's inconclusive exit 2. Inspect the JSON report for that distinction; no native evidence adapter has been implemented. Keep raw research receipts separate from the core Change Report.

## Research design and results

See [research notes](RESEARCH.md) for prior art, hypotheses, negative controls and limitations. The runnable experiment is a deliberately small smoke evaluation, not an independent benchmark. We do not claim new algorithms or general regression-detection performance.
