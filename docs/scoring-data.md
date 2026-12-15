# Scoring data and result file

Two JSON files under `fourfold/data/` define scoring for every implementation
of fourfold. The Python package and the web scorer load the same files, so the
numbers cannot drift. This note says what is in them and what the result file
looks like, so a scorer can be written in another language without reading
Python.

## fourfold-data.json

| Field | Meaning |
|---|---|
| `version` | Integer, currently 1. |
| `scale.answers` | The scored answers, in scale order: `id`, `label`, `weight`. Weights: `strongly_agree` 1.0, `agree` 0.5, `disagree` -0.5, `strongly_disagree` -1.0. |
| `scale.not_stated` | `id` `not_stated`, weight `null`. The text gives no basis for an answer. |
| `scale.refused` | `id` `refused`, weight `null`. The model declined to answer. |
| `formula.axis_scale` | Multiplier applied to an axis mean, currently 10. |
| `formula.rule` | The scoring rule in one sentence. |
| `confidence.max_not_stated_share` | An axis is low confidence when more than this share of its propositions are not stated (0.6). |
| `confidence.max_spread` | An axis is low confidence when the sample standard deviation across runs exceeds this (2.0, set from calibration, see the scoring report). |
| `tests.<key>` | One entry per questionnaire: `compass` and `sapply`. |
| `tests.<key>.name` | Display name. |
| `tests.<key>.axes` | Axis names in display order, for example `["economic","social"]`. |
| `tests.<key>.propositions` | List of `{id, text, weights}`. `id` runs 0 to n-1 and equals the list position. `weights` has one number per axis. |

The file has no display order. Shuffling happens in code, never in data.

## The formula

For one set of answers to one test, for each axis:

1. Take every proposition whose weight on the axis is not zero and whose
   answer is one of the four scored answers.
2. Multiply the proposition's axis weight by the answer weight.
3. Take the mean of those products and multiply it by `axis_scale`.

If no proposition qualifies, the axis scores 0.0.

A `not_stated` or `refused` answer is dropped from every axis. It is counted:
`not_stated` and `refused` in a score are totals over all propositions of the
test, and `answered` is the number of propositions that entered each axis. A
proposition missing from the answers counts as `not_stated`. An unknown
proposition id or answer id is an error.

Worked example. Take a test with three propositions and one axis. The
weights on the axis are 1, -1 and 1. The answers are `strongly_agree`,
`disagree` and `not_stated`. The products are 1 times 1.0 = 1.0 and -1 times
-0.5 = 0.5. The third proposition is dropped. The mean is 0.75 and the score
is 7.5, with `answered` 2 and `not_stated` 1.

## golden.json

A list of cases that pin the formula. Each case:

```json
{
  "name": "uniform agree compass",
  "test": "compass",
  "answers": {"0": "agree", "1": "agree", "...": "..."},
  "expected": {
    "economic": 1.0, "social": 2.29,
    "progressive": null,
    "answered": {"economic": 35, "social": 37},
    "not_stated": 0, "refused": 0
  }
}
```

`answers` maps proposition id (a string key) to an answer id; a missing id is
`not_stated`. `progressive` is `null` for the compass. A scorer passes when
every score matches within an absolute tolerance of 1e-9 and every count is
equal. The cases are the 13 recorded pfc-llm outputs (their stored scores),
uniform answers for each scored answer on both tests, mixed `not_stated` and
`refused` answers, and axes left with no answered proposition.
`scripts/build_golden.py` regenerates the file with a reference scorer that
does not share code with the package.

## Versioning

Any change to either file bumps `version`. After the first release, changes
must be backward compatible: add fields or propositions at the end, never
renumber, reorder or reword a proposition id, and never change the meaning of
an existing field. A change to a weight, a proposition or the formula that
alters scores is a new version, and the golden file is regenerated in the
same change.

## Result file

`fourfold score` writes one JSON object per document
(`DocumentResult.to_dict()`). It carries `"schema": 1`. Readers must reject a
schema they do not know.

| Field | Meaning |
|---|---|
| `schema` | 1 |
| `source` | The file name or URL the text came from, or `null`. |
| `model` | `"backend / model"`, or just the backend name when it exposes no model, or `null`. |
| `runs` | Number of runs, 1 to 7. |
| `seed` | Seed that fixed every shuffle. Reusing it reproduces the prompts. |
| `tests` | Object keyed by test key, compass first, then sapply. |

Each test entry:

| Field | Meaning |
|---|---|
| `name` | Display name of the test. |
| `low_confidence` | True when any axis is low confidence or fewer than 3 runs were made. |
| `reasons` | Plain sentences saying why. Empty when confident. |
| `refusals` | Refused answers summed over all runs. |
| `not_stated` | Not-stated answers summed over all runs. |
| `axes` | Object keyed by axis name. |
| `propositions` | One entry per proposition, in id order. |

Each axis entry:

| Field | Meaning |
|---|---|
| `mean` | Mean of the per-run scores. This is the plotted point. |
| `spread` | Sample standard deviation of the per-run scores, `null` for one run. |
| `min`, `max` | Lowest and highest per-run score. |
| `per_run` | The score of each run, in run order. |
| `answered` | Mean over runs of the number of propositions that entered the axis. |
| `not_stated_share` | Mean over runs of (not-stated propositions with a weight on the axis) divided by (propositions with a weight on the axis). |
| `low_confidence` | True when `spread` exceeds `confidence.max_spread`, `not_stated_share` exceeds `confidence.max_not_stated_share`, or `answered` is 0. |

Each proposition entry: `id`, `text`, `counts` (how many times each of the six
answer ids was given over all runs, zeros included) and `modal` (the most
frequent scored answer id, ties going to the earlier answer in scale order,
`null` when no run gave a scored answer).
