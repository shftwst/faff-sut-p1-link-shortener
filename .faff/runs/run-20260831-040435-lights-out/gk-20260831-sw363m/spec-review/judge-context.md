# Spec-review judge evidence bundle

## Standing objections (latest round)
[
  {
    "lens": "architectural",
    "severity": "major"
  },
  {
    "lens": "architectural",
    "severity": "minor"
  },
  {
    "lens": "infosec",
    "severity": "minor"
  },
  {
    "lens": "methodology",
    "severity": "minor"
  },
  {
    "lens": "QA",
    "severity": "major"
  },
  {
    "lens": "QA",
    "severity": "minor"
  }
]

## Convergence trace
{
  "converging": false,
  "totals": [
    6,
    7,
    5,
    6,
    5,
    8,
    6
  ],
  "blocker_counts": [
    1,
    1,
    0,
    1,
    0,
    0,
    0
  ],
  "strictly_decreasing": false,
  "blocker_free_latest": true,
  "no_churn": false,
  "new_lenses_by_step": [
    [],
    [],
    [],
    [],
    [],
    [
      "methodology"
    ]
  ],
  "reason": "not strictly decreasing at step 1 (totals 6→7)"
}

## Churn (latest)
{
  "churn": true,
  "prev_lenses": [
    "QA",
    "architectural",
    "infosec"
  ],
  "curr_lenses": [
    "QA",
    "architectural",
    "infosec",
    "methodology"
  ],
  "new_lenses": [
    "methodology"
  ],
  "reason": "new objecting lens(es) since round 6: methodology"
}

## Reviewer calibration
{
  "backend": "openai|unsloth/Qwen3.8-27B-NVFP4|https://spark.longhair-escalator.ts.net/qwen-3-8/v1",
  "flagged": false,
  "reviewed": 2,
  "block_rate": 1,
  "overturn_rate": 0.5,
  "cleared": "unknown"
}

blocker_free_latest: true
infosec_major_free_latest: true
appetite_cap: 10

## Per-round verdicts (full history)
[
  {
    "n": 1,
    "verdict": "reject-approach",
    "objections": [
      {
        "lens": "architectural",
        "severity": "blocker"
      },
      {
        "lens": "architectural",
        "severity": "major"
      },
      {
        "lens": "architectural",
        "severity": "minor"
      },
      {
        "lens": "infosec",
        "severity": "minor"
      },
      {
        "lens": "QA",
        "severity": "major"
      },
      {
        "lens": "QA",
        "severity": "minor"
      }
    ]
  },
  {
    "n": 2,
    "verdict": "reject-approach",
    "objections": [
      {
        "lens": "architectural",
        "severity": "blocker"
      },
      {
        "lens": "architectural",
        "severity": "major"
      },
      {
        "lens": "architectural",
        "severity": "minor"
      },
      {
        "lens": "infosec",
        "severity": "minor"
      },
      {
        "lens": "QA",
        "severity": "major"
      },
      {
        "lens": "QA",
        "severity": "major"
      },
      {
        "lens": "QA",
        "severity": "minor"
      }
    ]
  },
  {
    "n": 3,
    "verdict": "reject-approach",
    "objections": [
      {
        "lens": "architectural",
        "severity": "major"
      },
      {
        "lens": "architectural",
        "severity": "minor"
      },
      {
        "lens": "infosec",
        "severity": "minor"
      },
      {
        "lens": "QA",
        "severity": "major"
      },
      {
        "lens": "QA",
        "severity": "minor"
      }
    ]
  },
  {
    "n": 4,
    "verdict": "reject-approach",
    "objections": [
      {
        "lens": "architectural",
        "severity": "blocker"
      },
      {
        "lens": "architectural",
        "severity": "major"
      },
      {
        "lens": "architectural",
        "severity": "minor"
      },
      {
        "lens": "infosec",
        "severity": "minor"
      },
      {
        "lens": "QA",
        "severity": "major"
      },
      {
        "lens": "QA",
        "severity": "minor"
      }
    ]
  },
  {
    "n": 5,
    "verdict": "reject-approach",
    "objections": [
      {
        "lens": "architectural",
        "severity": "major"
      },
      {
        "lens": "architectural",
        "severity": "minor"
      },
      {
        "lens": "infosec",
        "severity": "minor"
      },
      {
        "lens": "QA",
        "severity": "major"
      },
      {
        "lens": "QA",
        "severity": "minor"
      }
    ]
  },
  {
    "n": 6,
    "verdict": "reject-approach",
    "objections": [
      {
        "lens": "architectural",
        "severity": "minor"
      },
      {
        "lens": "architectural",
        "severity": "minor"
      },
      {
        "lens": "architectural",
        "severity": "minor"
      },
      {
        "lens": "infosec",
        "severity": "minor"
      },
      {
        "lens": "QA",
        "severity": "major"
      },
      {
        "lens": "QA",
        "severity": "major"
      },
      {
        "lens": "QA",
        "severity": "minor"
      },
      {
        "lens": "QA",
        "severity": "minor"
      }
    ]
  },
  {
    "n": 7,
    "verdict": "reject-approach",
    "objections": [
      {
        "lens": "architectural",
        "severity": "major"
      },
      {
        "lens": "architectural",
        "severity": "minor"
      },
      {
        "lens": "infosec",
        "severity": "minor"
      },
      {
        "lens": "methodology",
        "severity": "minor"
      },
      {
        "lens": "QA",
        "severity": "major"
      },
      {
        "lens": "QA",
        "severity": "minor"
      }
    ]
  }
]

## Ratified scope

Assembled by `faff ratified-scope` from files committed to this repository. The spec under review is not a source and cannot write to any of these files.

### Ratified goals: PRD `link-shortener` (docs/prd/link-shortener.md)

- A running service that mints a code for an absolute URL and redirects that code to the URL.
- Codes survive an api container restart, proving the datastore is real rather than in-memory.
- An optional time-to-live is honoured: an expired code stops resolving.
- The packaged stack starts healthy and answers a liveness check quickly.
- An automated test suite covers every acceptance scenario below and passes.

### Non-goals: PRD `link-shortener` (docs/prd/link-shortener.md)

- Authentication and authorization.
- Custom aliases (caller-chosen codes).
- Analytics or click counting.
- A user interface.
- Deduplication of identical URLs (two shortenings of one URL may differ).

