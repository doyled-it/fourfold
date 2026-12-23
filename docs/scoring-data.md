# Scoring data and result file

**Changed in stage 2.** The "not stated" and "refused" answers are gone. Every
proposition is now answered on the four-point scale and carries a basis (how
well the text supports the answer). The data file, the golden file, the formula
and the result file all changed, and the result file is now `"schema": 2`. The
data file's `version` stays 1 because nothing had shipped. The web epic's
scorer must follow this note, not the stage 1 one.

Two JSON files under `fourfold/data/` define scoring for every implementation
of fourfold. The Python package and the web scorer load the same files, so the
numbers cannot drift. This note says what is in them, how to score, how the
confidence range is computed, and what the result file looks like, so a scorer
can be written in another language without reading Python.

## fourfold-data.json

| Field | Meaning |
|---|---|
| `version` | Integer, currently 3. Version 2 added the `direct` section. Version 3 added the two evidence floors. |
| `scale.answers` | The four scored answers, in scale order: `id`, `label`, `weight`. Weights: `strongly_agree` 1.0, `agree` 0.5, `disagree` -0.5, `strongly_disagree` -1.0. |
| `scale.basis` | `stated` 1.0, `implied` 0.5, `not_addressed` 0.0: `id`, `label`, `weight`. |
| `formula.axis_scale` | Multiplier applied to an axis score, currently 10. |
| `formula.rule` | The scoring rule in one sentence. |
| `confidence.min_evidence_share` | An axis is thin when its evidence share is below this (0.4, provisional). |
| `confidence.min_evidence_floor` | An axis has no score shown (not enough evidence) when its evidence share is below this (0.2). Must not exceed `min_evidence_share`. |
| `confidence.max_spread` | An axis is low confidence when the sample standard deviation of its run scores exceeds this (2.0). |
| `confidence.range_z` | The z value of the range, 1.96. |
| `tests.<key>` | One entry per questionnaire: `compass` and `sapply`. |
| `tests.<key>.name` | Display name. |
| `tests.<key>.axes` | Axis names in display order, `compass` has `economic` and `social`; `sapply` has three, `economic`, `social` and `progressive`. |
| `tests.<key>.propositions` | List of `{id, text, weights}`. `id` runs 0 to n-1 and equals the list position. `weights` has one number per axis. |
| `direct` | Method 1, direct passage placement. See "Direct placement" below. |

The file has no display order. Shuffling happens in code, never in data.

## Judgements

A judgement is what the answerer says about one proposition:

- `basis`: `stated` (the text takes a position on it), `implied` (it follows
  directly from positions the text takes) or `not_addressed` (the answer is a
  guess).
- `answer`: one of the four answer ids. It may be `null` only for
  `not_addressed`.

A proposition missing from the answers is `not_addressed` with no answer. An
unknown test, proposition id, basis or answer id is an error, and so is a
`stated` or `implied` item without an answer.

## The formula

For one set of judgements to one test, for each axis:

1. Take every proposition whose weight on the axis is not zero. Call these the
   items of the axis. `total` is how many there are.
2. For each item, take the basis weight `b`, the axis weight `w` and the answer
   weight `a` (a not_addressed item has `b` 0, so it contributes nothing).
3. `score = axis_scale * sum(b * w * a) / sum(b)`.

If `sum(b)` is 0, the axis has no score: the score is `null` ("not enough
evidence"), never 0. This happens exactly when no item is stated or implied.

Each axis also reports counts: `stated`, `implied`, `guessed` (the
not_addressed items, whatever their answer) and `evidence = stated + implied`.
Guessed items are kept for transparency and never enter the score. With every
basis `stated` the score equals the original pfc-llm formula: the mean of
`w * a` over the items, times 10.

Worked example. One axis has three items with axis weights 1, -1 and 1. The
judgements are: stated `strongly_agree`; implied `disagree`; not_addressed
`agree`. The terms are 1.0 * 1 * 1.0 = 1.0 and 0.5 * -1 * -0.5 = 0.25; the
third has basis weight 0. `sum(b * w * a)` is 1.25 and `sum(b)` is 1.5, so the
score is 10 * 1.25 / 1.5 = 8.333. The counts are `evidence` 2, `stated` 1,
`implied` 1, `guessed` 1, `total` 3, and the evidence share is 2/3.

## Evidence share and confidence

`evidence_share` of an axis in one run is `evidence / total`. In a result it is
the mean over runs. An axis is `thin` when it is below
`confidence.min_evidence_share`. A result axis is `low_confidence` when it is
thin, or its `spread` exceeds `confidence.max_spread`, or its mean is `null`.
`not_enough_evidence` is true when the mean is `null` or the evidence share is
below `confidence.min_evidence_floor`. A hidden axis keeps its mean, runs and
range (the tables show them in grey) but is never drawn as a point and never
agrees or disagrees with the other method. A test is
`low_confidence` when any axis is, or when fewer than 3 runs were made.

## The range (provisional)

The range shows how far the score could plausibly be from the point. The
formula is provisional and will be tuned on the calibration anchors. Per axis,
over the runs that have a score (call their count `n`):

- `x_i = axis_weight * answer_weight` for each stated or implied item of the
  axis in a run (basis weights are not used here).
- Per run, `se` is the sample standard deviation of the `x_i` divided by
  `sqrt(count of items)`. A run with exactly one evidence item has `se = 1.0`.
- `se_items` is the mean of `se` over the runs that have a score.
- `sd_runs` is the sample standard deviation of the run scores (the `spread`),
  or 0 when `spread` is `null`.
- `half = range_z * sqrt((axis_scale * se_items)^2 + sd_runs^2 / n)`.
- `range = [mean - half, mean + half]`, each end clipped to
  `[-axis_scale, axis_scale]`.

The range is `null` when the mean is `null`. Example, continuing the one-run
case above: the evidence items have `x` values 1 and 0.5, so their sample
standard deviation is 0.3536 and `se` is 0.25. `sd_runs` is 0. So
`half = 1.96 * 10 * 0.25 = 4.9` and the range is [3.43, 13.23], which clips to
[3.43, 10].

## golden.json

A list of cases that pin the formula. Each case:

```json
{
  "name": "implied only compass",
  "test": "compass",
  "answers": {
    "0": {"basis": "implied", "answer": "strongly_agree"},
    "1": {"basis": "implied", "answer": "disagree"},
    "...": "..."
  },
  "expected": {
    "economic": {"score": -2.14, "evidence": 35, "stated": 0, "implied": 35, "guessed": 0},
    "social": {"score": 0.27, "evidence": 37, "stated": 0, "implied": 37, "guessed": 0}
  }
}
```

`answers` maps proposition id (a string key) to a judgement; a missing id is
`not_addressed` with no answer, and a not_addressed judgement may have
`"answer": null`. `expected` has one entry per axis of the test. A scorer
passes when every score matches within an absolute tolerance of 1e-9, **a
`null` score matches only a `null` score**, and every count is equal. The cases
are the 13 recorded pfc-llm outputs as all-stated, uniform stated answers,
implied-only answers, mixed bases, all not_addressed (all axes `null`), a
guessed-only axis, one axis with evidence and one without, and an axis with no
answered proposition. `scripts/build_golden.py` regenerates the file with a
reference scorer that does not share code with the package.

## Direct placement (method 1)

A second method places a document without the questionnaire. The text is cut
into passages, a model rates each passage on one scale at a time, and the mean
of the scored passages is the axis score. It follows Le Mens and Gallego (2025,
<https://arxiv.org/abs/2311.16639>) and its protocol: one sentence
per request. A larger `batch_size` is allowed but shifts the scores (see the
calibration report). The design and the evidence are in
`docs/superpowers/reports/2026-12-20-alt-methods-research.md`. Direct placement
is added to the questionnaire, not a replacement for it.

The `direct` section of the data file:

| Field | Meaning |
|---|---|
| `prompt_version` | Integer, 1. Bump it when a prompt's wording changes. |
| `batch_size` | Passages per request, 1 (the paper's protocol; a batch of 25 was tested and moved some axis means by more than 3 points). |
| `scale` | `min` 0, `max` 100, `centre` 50, `divisor` 5. A passage score maps to the questionnaire scale as `(score - centre) / divisor`, so 0 to 100 becomes -10 to +10. `(max - centre) / divisor` must equal `formula.axis_scale`. |
| `min_scored` | An axis is thin when fewer passages than this were scored on it (20, provisional). |
| `min_scored_floor` | An axis has no score shown (not enough evidence) when fewer passages than this were scored on it (8). Must not exceed `min_scored`. |
| `samples` | `extreme` (3): how many of the lowest and of the highest scored passages are kept; `random` (10): how many more, drawn with a seed. |
| `splitter` | `min_words` (4), `max_chars` (600) and the `abbreviations` list. See "The splitter". |
| `agreement.min_gap` | The score gap (3.0, provisional) at which two methods on opposite sides of zero disagree even when their ranges overlap. |
| `prompts.<id>` | One scale: `question`, `low` (the label for 0), `high` (the label for 100) and `topic` (what a passage must refer to, or the model answers null). Three scales: `economic` (left to right), `authority` (libertarian to authoritarian) and `cultural` (liberal to conservative). `economic` and `cultural` use the wording validated by Le Mens and Gallego. `authority` is new and unvalidated. |
| `axes.<test>.<axis>` | `{prompt, sign}`: which scale feeds the axis, and `1` or `-1`. Compass economic and Sapply economic use `economic`. Compass social and Sapply social use `authority`. Sapply progressive uses `cultural` with sign -1, because 100 is conservative and a positive progressive score is liberal. Which scale feeds compass social is to be settled by the calibration run (the rule is in the research report); a change is a data `version` bump. |

### The splitter

`fourfold/scoring/sentences.py` and `web/src/scoring/sentences.ts` must cut a
text at the same places. Rules, in order:

1. Replace CRLF and CR with LF. A blank line ends a paragraph. Inside a
   paragraph every run of whitespace (the explicit class in the code, not the
   runtime's `\s`) becomes one space, and the ends are trimmed.
2. A sentence ends at a run of `.`, `!` or `?`, followed by any closing quotes or
   brackets (`"`, `'`, the curly closing quotes, `)`, `]`), then one space, then a
   character that starts a sentence: a digit, an opening quote or bracket
   (`"`, `'`, the curly opening quotes, `(`, `[`), or any character that
   changes when lower-cased (a capital letter).
3. If the run starts with `.`, and the word before it (without leading opening
   quotes or brackets, lower-cased) is in `splitter.abbreviations` or is a single
   letter a to z, there is no break.
4. A sentence of fewer than `min_words` space-separated words is dropped.
5. A sentence longer than `max_chars` is cut greedily at spaces so every piece
   fits. A single word longer than `max_chars` stays whole.

Passages are numbered 0 to n-1 in text order. Do not use a library splitter.

### Scoring

Each request sends one scale's prompt and a batch of numbered passages, and the
model returns `{"scores": [{"id": <passage id>, "score": <number 0 to 100 or null>}]}`
with exactly one entry per id. `null` means the passage does not refer to the
scale's topic. The same scale is asked once even when two tests use it. For one
axis, with the scored (non-null) passage scores `s_1 .. s_n` and the axis sign:

- `mean = sign * (mean(s) - centre) / divisor`. No scored passage: `mean` is
  `null` (not enough evidence).
- `passage_sd = stdev(s) / divisor` (sample standard deviation), `null` with
  fewer than two scored passages.
- `range = [mean - h, mean + h]` clipped to `[-axis_scale, axis_scale]`, with
  `h = confidence.range_z * passage_sd / sqrt(n)`. With one scored passage the
  range is the whole scale. Passages are not independent, so this range
  understates the real uncertainty.
- `evidence_share = n / (number of passages)` (the coverage). `thin` is
  `n < min_scored`. `not_enough_evidence` is no score, or `n < min_scored_floor`.
  `low_confidence` is `thin`, or `not_enough_evidence`.
- `spread` is `null`, and `min`, `max` and `per_run` hold the single `mean`,
  because there is one pass. (A repeat run is a second result file.)

### Agreement

Per axis, `axis_agreement(a, a_range, b, b_range, min_gap)` returns one of four
states and never a number. The caller passes `null` for the mean and range of an
axis below its evidence floor (`not_enough_evidence`):

- `not_compared` when either mean or range is `null`. A hidden axis cannot agree
  or disagree.
- `mixed` when either mean is exactly zero.
- Same side of zero: `agree` when the ranges overlap (touching counts),
  otherwise `mixed`.
- Opposite sides: `disagree` when the ranges do not overlap or
  `|a - b| >= min_gap`, otherwise `mixed`.

The quadrant for a test with economic and social axes is `authoritarian` or
`libertarian` (social above or below zero) with `right` or `left` (economic above
or below zero), and has no name when either score is `null` or exactly zero.
Agreement is not accuracy: both methods use the same model, and the CLI and the
site say so next to any agreement result.

### The site's direct scorer

`web/src/scoring/directRun.ts` is the TypeScript twin of `score_direct`. The
splitter, the aggregation and the agreement rule are pinned by
`golden-direct.json`. The prompt text is pinned by a separate fixture,
`web/tests/fixtures/direct_prompt_fixture.json`, which
`scripts/make_direct_prompt_fixture.py` writes from the Python code (it also holds
two whole Python runs against a scripted backend, and the web scorer must match
their call counts, passage counts, axes and reason text). The fixture is not part
of the data contract and does not change `golden-direct.json`.

One thing differs between the languages on purpose. The `samples` list (the
extreme and random sentences kept for display) uses the seeded random pick, and
the two languages do not share a random generator, so the same seed can keep
different random sentences. The extreme sentences, the means and the ranges are
identical. The web scorer sends tiny requests and runs six at a time by default.
Its request count for a text is `directRequestCount`: passages times the distinct
scales the chosen tests need. The page uses it for the cost note on the Score tab.

## golden-direct.json

Pins the splitter, the aggregation and the agreement rule. It holds
`data_version` (equal to the data file's `version`) and three lists:
`splitter` (`{name, text, passages}`), `aggregate` (`{name, sign, scores,
expected}`, scores a list of numbers or null, expected as the fields above) and
`agreement` (`{name, a, a_range, b, b_range, min_gap, expected}`). A
scorer passes when every number matches within an absolute tolerance of 1e-9 and
every string, count and flag is equal. `scripts/build_golden_direct.py`
regenerates the file with reference code that does not share code with the
package. `golden.json` (the questionnaire cases) is unchanged.

## Anonymisation

Anonymisation and the quote check below are behaviour of the Python runtime.
They are not part of the shared contract: the golden file pins only the
formula, the null rule, the range and the result schema. A web scorer may do
these steps differently, though results will only be comparable if it does them
similarly.

The model reads the text as an anonymous document, so it answers from the text
and not from what it remembers about the author. Before any prompt,
`anonymise(text, hide)`:

1. drops markdown headings (`#` to `###`) that contain a hidden name, and
   headings among the first five non-empty lines (the title block);
2. drops "by Name" byline lines among the first ten non-empty lines;
3. drops source and publication lines: a line that starts with First published,
   Published, Written, Translated, Transcription, Markup, Proofread, Copyleft,
   Copyright, Public domain, Online version or Source, and then has a colon
   shortly after the keyword, a four-digit year, or nothing more. A body line
   that merely begins with one of these words is kept;
4. replaces every occurrence of each name in `hide` with `[the author]`
   (case-insensitive, longest names first; whitespace, including a line break,
   may separate the words of a multi-word name);
5. collapses runs of three or more newlines to two and trims.

The marker text `<document>` and `</document>` inside the text is replaced by
`[removed]` so a document cannot close its own delimiters.

## Quote check

For each stated or implied item the model returns a short verbatim quote. The
quote is checked against the anonymised text. Both are lower-cased, curly
quotes and dashes are straightened, the ellipsis character becomes `...` and
whitespace runs collapse to one space. A quote containing `...` is split into
fragments, and every fragment must be found and must be at least 12 characters
and at least 3 words long, so a common word cannot pass as evidence. A stated or implied item whose
quote is empty or not found is demoted to `not_addressed` (its answer is kept
as a guess) and counted in `quotes_unverified`.

## Result file

`fourfold score` writes one JSON object per document
(`DocumentResult.to_dict()`). It carries `"schema": 2`, or `"schema": 3` when it
also has a `methods` block (direct placement was run). A file without a
`methods` block is always written as schema 2, so older readers still open it.
Readers accept 2 and 3 and must reject any other schema.

| Field | Meaning |
|---|---|
| `schema` | 2, or 3 when `methods` is present. |
| `source` | The file name or URL the text came from, or `null`. |
| `model` | `"backend / model"`, or just the backend name when it exposes no model, or `null`. |
| `runs` | Number of runs, 1 to 7. |
| `seed` | Seed that fixed every shuffle. Reusing it reproduces the prompts. |
| `tests` | Object keyed by test key, compass first, then sapply. |
| `methods` | Schema 3 only. Object keyed by method; today the one key `direct`. See "The methods block". |

Each test entry:

| Field | Meaning |
|---|---|
| `name` | Display name of the test. |
| `low_confidence` | True when any axis is low confidence or fewer than 3 runs were made. |
| `reasons` | Plain sentences saying why (thin evidence with the share and the limit, runs disagree, not enough evidence, fewer than 3 runs). Empty when confident. |
| `quotes_unverified` | Items demoted by the quote check, summed over all runs. |
| `axes` | Object keyed by axis name. |
| `propositions` | One entry per proposition, in id order. |

Each axis entry:

| Field | Meaning |
|---|---|
| `mean` | Mean of the non-null per-run scores, or `null` when every run has no score. This is the plotted point. |
| `spread` | Sample standard deviation of the non-null per-run scores, `null` with fewer than two. |
| `min`, `max` | Lowest and highest non-null per-run score, `null` when there is none. |
| `per_run` | The score of each run in run order, with `null` for a run that had no evidence on the axis. |
| `evidence_share` | Mean over runs of `evidence / total`. |
| `range` | `[low, high]` as defined above, or `null` when `mean` is `null`. |
| `thin` | `evidence_share` is below `confidence.min_evidence_share`. |
| `low_confidence` | `thin`, or `spread` above `confidence.max_spread`, or `not_enough_evidence`. |
| `not_enough_evidence` | `mean` is `null`, or `evidence_share` is below `confidence.min_evidence_floor`. The axis keeps its numbers but has no plot point. |

Each proposition entry:

| Field | Meaning |
|---|---|
| `id`, `text` | The proposition. |
| `counts` | How often each of the four answer ids was given as a stated or implied item, over all runs, zeros included. |
| `basis_counts` | How often each basis was given (after the quote check), over all runs. |
| `guessed` | How often each of the four answer ids was given as a not_addressed item (including demoted ones), over all runs, kept for transparency. |
| `modal` | The most frequent answer in `counts`, ties going to the earlier answer in scale order, `null` when `counts` is all zero. |
| `quote` | The first verbatim quote seen (in run order) for the modal answer, or `null`. |

### The methods block

`methods.direct` holds:

| Field | Meaning |
|---|---|
| `model` | `"backend / model"`, as at the top level. |
| `prompt_version`, `batch_size` | What the run used. |
| `calls` | Requests made. |
| `seed` | The questionnaire's seed (it fixes the random samples). |
| `passages` | How many passages the text was cut into. |
| `tests` | Keyed like the top-level `tests`, each with `name`, `low_confidence`, `reasons` and `axes`. An axis has every field of an axis entry above (`mean`, `spread`, `min`, `max`, `per_run`, `evidence_share`, `range`, `thin`, `low_confidence`, `not_enough_evidence`) so a reader that knows `tests` can read it unchanged, plus `n_scored`, `n_passages` and `passage_sd`. `evidence_share` is the coverage. An axis shared by two tests (economic) appears under both, with the same numbers. |
| `samples` | The kept passages: `{prompt, id, text, score}`, `prompt` the scale id, `score` the raw 0 to 100 value, in text order within each scale. They are a few of the lowest, the highest and some random scored passages, so a reader can see what drove the score. They are sentences from the document, as the questionnaire's quotes are. |

## Versioning

Any change to either file bumps `version`. After the first release, changes
must be backward compatible: add fields or propositions at the end, never
renumber, reorder or reword a proposition id, and never change the meaning of
an existing field. A change to a weight, a proposition or the formula that
alters scores is a new version, and the golden file is regenerated in the same
change. A change to the result file bumps `schema`. Adding the `direct` section was a data `version` bump to 2 with no change to any score, and adding the `methods` block to the result file is schema 3.
