## Adversarial findings — openai/unsloth/Qwen3.8-27B-NVFP4 (chain[0], host: config)



## Refutation — methodology

### minor: the host Docker dependency is parked in an assumption, not drawn as a gate
- claim: The slice's one new external prerequisite — Docker with the Compose v2 plugin on the host — is carried as a prose `**Assumes:**` bullet rather than as a surfaced dependency the pipeline can see and gate on. The upstream critique concedes this is exactly how it is handled ("called out as an `**Assumes:**` with a validation step"), and the spec's own validation is a manual pre-check (`docker compose version` succeeds before the suite is run) plus a loud failure in the `before` hook — i.e. the dependency is documented, not wired.
- evidence: Spec §7 "Open questions and assumptions" — "Assumes: Docker with the Compose v2 plugin (`docker compose ...`) is available on the host that runs the suite. Validation: `docker compose version` succeeds before the suite is run; the `before` hook's `docker compose build` fails loudly if not." The critique's "Deps surfaced?" answer names it only as an assumption-with-validation, in contrast to the P1/P2 edges it treats as satisfied hard dependencies.
- predicted_consequence: On a host without the Compose v2 plugin, the single documented command `npm run test:acceptance` fails inside the `before` hook (at `docker compose build`) with a non-zero gate that reads as a suite failure rather than a missing-prerequisite error; the pipeline has no machine-readable dependency edge to check or to surface the gap before the run starts.
- spec_anchor: open-questions-and-assumptions

### observation: the critique's own right-sizing rationale is the reason the two epics must not be split
- claim: The upstream critique finds the slice right-sized and cohesive, and its stated reason is precisely the coupling that would make a split wrong: "the pass gate has nothing to gate without the durability and TTL scenarios wired into it, and those scenarios have no harness to run in without the lead epic." Translated, the critique implies the two epics (`gk-20260831-sw363m`, `gk-20260831-7ve8hi`) are one deployable with one definition of done (the eight scenarios), so there is no coherent smaller increment to ship first.
- evidence: Spec "Methodology critique" → "Right-sized?" and "Workstream fit?" (both positive, `confidence: high`, `build-tier: standard`); spec §1 "The gate is the documented command's exit code" and §5 "Every one is executed by the suite and counts toward the gate."
- predicted_consequence: not separately stated — this is a confirmation that the slice is correctly shaped as one increment, not a defect.
