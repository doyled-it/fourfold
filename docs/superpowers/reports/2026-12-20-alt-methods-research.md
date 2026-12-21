# Other placement methods: research and design proposal (gate D)

Issue: doyled-it/fourfold#29 (`alt-methods`, epic Other methods). Date: 2026-12-20. Status: gate D approved by the owner on 2026-12-21 (see section 7). Nothing has been built and no live model call has been made as of this report.

## Summary

Fourfold today places a document by having a model answer 62 Political Compass and 46 SapplyValues propositions as the text's only author, three shuffled runs, with stated, implied and not-addressed bases. That is one method, and it measures what the model infers the author would say on a fixed questionnaire.

The research points to two additions and one rejection.

1. **Add direct passage placement now** (Le Mens and Gallego 2025). A model scores each sentence on an axis and fourfold averages the scores. It is the best-validated LLM text-scaling method I found (r of .92 to .98 against crowd, expert and roll-call benchmarks on tweets, senators and manifestos; those figures come mostly from differences between parties, and within a party the same paper's correlations fall to about .55 to .73 for tweets and senators and lower for individual manifestos), it needs no logprobs and no reference corpus, it works in the browser with a user's own key, and it costs about one fifth of the questionnaire per document. It measures something different from the questionnaire (how left or right each sentence reads, not what the author would answer), which makes agreement between the two informative.
2. **Add pairwise comparison later, for the compare view only** (Wu et al. 2023, Licht et al. 2025). It gives an ordering of documents on each axis, not a position. No paper validates it for ideological placement of texts, so it ships second, as a rank check, gated on the first method's results.
3. **Do not add semantic scaling** (Burnham 2024). It places authors from hundreds of documents, one axis at a time, and nothing in the paper places one new document. It cannot replace the hand-set basis weights either.

Agreement is shown per axis as one of three plain states (agree, mixed, disagree) next to each method's own range, on the plot as one marker per method, and always with a note that the methods share a model, so agreement is not proof of accuracy.

The result file moves to schema 3 with an additive `methods` block shaped like the existing `tests` block, so plot and compare code mostly carry over.

## 1. Comparison of methods

Evidence quality is marked. **Full text** means I (or a fetch agent working from a local copy) read the whole paper. **Spot-checked** means the headline numbers were grepped against the paper's HTML, but the rest came through a summarising fetch.

| Method | Measures, axes | Unit | Model needs | Validation reported | Cost per document | Browser with own key |
|---|---|---|---|---|---|---|
| **Questionnaire as author** (fourfold today) | Compass economic and social, Sapply economic, social, progressive | Document | Any chat model with structured output | 18 of 18 verdict rows pass on 6 anchors plus the control, with 2 thin passes (repo calibration report) | 30 calls at defaults, each carrying the whole document | Yes (shipped) |
| **Direct passage placement**, Le Mens and Gallego 2025 [1] (full text) | Left to right; for manifestos also economic (left to right) and social (liberal to conservative) | Tweet or sentence, averaged to actor or document | Instruction-tuned chat model, no logprobs, temperature 0, output of about 20 tokens | Tweets r .92 (GPT-4o), .90 (Mixtral 8x22B), .88 (Llama 3 70B), .80 (Llama 3 8B), against a crowd mean of about 20 raters, but only on the tweets each model chose to score (557 of 899 for GPT-4o). Senators r .97 against DW-NOMINATE. 18 UK manifestos: economic .98, social .94 (GPT-4o). EU speeches .93 (GPT-4o). Fine-tuned BERT scored .78 on tweets | One call per sentence; the paper's only figure is "$1.5 versus £1,626" for 900 tweets with GPT-4, with no derivation | Yes (stateless short prompts) |
| **Direct numeric scoring with anchoring**, O'Hagan and Schein 2024 [2] (spot-checked) | Left to right | Senator (from the model's memory of the name), and tweets | gpt-3.5-turbo and gpt-4 | Senators r .97 with DW-NOMINATE, .88 with TBIP, .94 with CFscores | Not reported | Yes, but the senator route is name-based memory, which does not apply to an anonymous text |
| **Pairwise comparison on named politicians**, Wu et al. 2023 [3] (full text) | Ideology, gun control, abortion, each fitted separately | Named senator | ChatGPT-3.5 only, zero-shot | Ideology scale r .967 with DW-NOMINATE overall, but .838 within Democrats and .649 within Republicans. Repeat-run correlations at least .993 | 5,151 matchups per scale, each run 3 times (15,453), plus an extraction call per comparison | Yes in principle, but it never places a text |
| **Pairwise comparison on texts**, Licht et al. 2025 [4] (full text), Concept-Guided CoT 2023 [5] (spot-checked), Validating Political Position Predictions 2026 [6] (spot-checked) | Licht: fear of immigration, ad negativity, grandstanding. CGCoT: aversion to each party in tweets. [6]: left to right on arguments | Short text | Open 7B to 72B models (Licht), GPT-3.5 (CGCoT) | Licht: pairwise did not beat probability-weighted pointwise scoring (best Spearman .92, .87, .66 across the three datasets). CGCoT: Spearman .64 and .61 with human labels, against .55 and .56 for plain pairwise and .03 and .04 for Wordfish on tweets. [6]: ordinal Krippendorff alpha .889 between the left-framed and right-framed pairwise questions on 100 arguments (a consistency check, not human agreement), and .305 for human-human pointwise agreement on 1,000 arguments. The two numbers use different metrics and samples and do not show that pairwise beats pointwise | Licht: each pair run 4 times (swap and reverse), 20 to 38 comparisons per item, O(n squared) | Yes, with about 20 to 40 calls per document in a set |
| **Probability-weighted pointwise scoring**, Licht et al. 2025 [4] (full text) | Same three constructs, 1 to 9 scale | Short text | Needs token probabilities of the scale digits | Best Spearman .92, .87, .66. For GPT-4o, more than 90% of texts lacked at least one digit in the top 20 returned logprobs | One call per text | Only where the provider returns logprobs. Anthropic's Messages API and the Claude and Codex harnesses are not known to return them (I did not verify this) |
| **Semantic scaling**, Burnham 2024 [7] (full text, v1 only, no later version) | One scale at a time (policy, affect) | Author, from many documents | DeBERTa NLI model (checkpoint not named), then Bayesian 2PL IRT fitted with NUTS | rho .95 with DW-NOMINATE on 433 members and 425,028 documents; rho .9 with Tweetscores on 10,000 users; on the 100 most disputed users one research assistant agreed at .75 with it and .18 with Tweetscores | Not reported; MCMC over all authors at once | Not shown. Fitting is a server job, and nothing places one new document |
| **Model panel**, 2026 preprint [8] (spot-checked) | 16 axes from -10 to +10, data-sparse regions | Actor | 9 models from 8 labs | Krippendorff alpha .86 across the panel; rewording the rubric between two rounds moved ratings by 1.79 points on average on a 21-point scale. No external benchmark found in the notes | 9 models per item | Possible, at 9 times the calls |

Two further findings shape the design rather than add methods.

- **Ordering is easier than placing.** A 2026 preprint on party emphasis finds models order four parties correctly 58.1% of the time (22.2% baseline) but place one named party exactly right 22.4% of the time, below the 37.9% a fixed guess reaches; handing the model the coded buckets lifts placement to 95.6% [9] (spot-checked, preprint, not peer reviewed as far as I could tell). That task is policy emphasis, not ideology, so it is indirect support at best. It argues for showing pairwise results as orderings.
- **Questionnaire answers are fragile when a model gives its own view.** Rewording the opening question moved Mistral 7B's compass result from (-3.6, -5.2) to (-6.0, -3.5), and open-ended answers disagreed with multiple choice on 19 of 62 propositions for GPT-3.5 and 23 of 62 for Mistral [10] (full text). Those are models answering as themselves, not as an author of a supplied text, so the transfer to fourfold is my inference. It still argues for a second method that does not use the questionnaire, and for a paraphrase test in validation.

Seen but not read: "Comparing Architectures for Supervised Political Scaling" [11]. Supervised scaling needs training data fourfold does not have, so I did not pursue it.

## 2. Recommendation

### 2.1 Which methods

**M1, direct passage placement. Build first.** Sentences (or passages of a few sentences) are scored one axis at a time on 0 to 100 with "NA" allowed for text off the axis. The document score is the unweighted mean of the non-NA scores, as in the paper, and is mapped to fourfold's scale with (score - 50) / 5, so 0 to 100 becomes -10 to +10. It is built from the paper's own prompts, so the economic axis has a validated wording.

Why it is the best first addition:

- It is the only method with validation on documents that are aggregates of sentences, which is what fourfold scores. Wu et al. never score a text. Licht et al. use short texts but no ideology data.
- It measures something else. The questionnaire asks what the author would answer. M1 asks where each sentence sits. A text silent on a proposition gives the questionnaire nothing, but its sentences still carry a position. That is the thin-evidence failure the calibration report records for the authoritarian-left party texts.
- It has no context limit. Each call holds a few dozen sentences, so documents never need the summarise-first path the questionnaire uses past the model's window.
- It costs a fraction of the questionnaire (section 2.3).

**M2, pairwise comparison across documents. Build second, compare view only, ranks only.** For a set of documents, a model judges which of two short passages sits further along an axis, each pair in both orders, and a Bradley-Terry fit turns the wins into an ordering per axis. Bradley-Terry strengths are relative to the set, so M2 cannot be plotted as a point on the plane. It reports orderings and win rates. It is gated on M1's validation because no paper validates pairwise comparison for ideological placement of texts, and because Licht et al. found it no better than pointwise scoring when pointwise logprobs exist. Its argument for inclusion is that fourfold cannot get logprobs from the Anthropic API or the harnesses, that heaping in direct scores is a documented problem [4], and that models order better than they place [9].

**Not recommended now**

- Semantic scaling: needs a reference corpus of hundreds of scored texts, a one-axis model per scale, and an NLI checkpoint the paper does not name. A fixed-item 2PL could score one new author in principle, but the paper never does it (my inference). If the owner later builds a large scored corpus, revisit.
- Probability-weighted scoring: a possible later option for OpenAI-compatible endpoints that return logprobs. Not a basis for a cross-backend feature.
- A model panel: the compare view already lets a user run fourfold with several models and plot the results side by side. That gives the cross-model view with no new code.
- Burnham as a replacement for the basis weights: the IRT model fits item parameters for hypotheses, not weights for "stated, implied, not addressed". The 1.0, 0.5 and 0.0 weights could instead be checked offline by re-scoring the saved calibration results under other weights. That needs no model call, and I list it as an option, not a requirement.

### 2.2 Mapping onto fourfold's axes

| Fourfold axis | M1 prompt | Status of the wording |
|---|---|---|
| Economic (compass and sapply) | "Where does this sentence stand on the 'left' to 'right' wing scale, in terms of economic policy?" 0 is Extremely left, 100 is Extremely right | The paper's manifesto wording [1], validated |
| Social, authority reading (sapply social, candidate for compass social) | Libertarian (0) to authoritarian (100) in terms of the power of the state and of authority over individuals | New wording, unvalidated |
| Social, cultural reading (sapply progressive, candidate for compass social) | "Liberal" to "conservative" scale, in terms of social policy | The paper's manifesto wording [1], validated |

The social side needs a decision from data, not argument. The compass social axis mixes authority items with nationalism, race, religion and sex (37 items; see `fourfold/data/fourfold-data.json`), the sapply social axis is about government authority and the sapply progressive axis about personal liberty and culture. The paper validated the liberal to conservative wording, not an authority wording. Run both social prompts. Fix a rule before looking at results: the compass social axis takes whichever prompt passes more of the compass social verdict rows on the anchors, and the authority wording wins ties. Sign convention is the questionnaire's: economic positive is right, social positive is authoritarian, progressive follows the sign of the existing progressive axis.

M1 emits the three scores and fourfold maps them into each test's axes with the same shape the questionnaire result already uses, so the compass and sapply plots need no new geometry.

### 2.3 Cost per document

Assumptions, stated because the papers give none: a 50,000-character document, which is the size used in calibration, is about 14,300 tokens at the 3.5 characters per token in `fourfold/extract/length.py`, and about 385 sentences at an assumed 130 characters each. Prices are the published per-million-token rates: Haiku 5.5 is $0.10 input and $0.50 output, Sonnet 5.5 is $2 and $10 [12]. No prompt caching is assumed. Token counts for prompts and replies are my estimates, not measurements.

| Item | Calls | Input tokens | Output tokens | Haiku 5.5 | Sonnet 5.5 |
|---|---|---|---|---|---|
| Questionnaire today (3 runs, both tests, batches of 12) | 30 | about 474,000 | about 21,000 | about $0.06 | about $1.16 |
| M1 batched (3 prompts, 25 numbered sentences per call, one pass) | about 48 | about 58,000 | about 12,000 | about $0.01 | about $0.24 |
| M1 as the paper ran it (one sentence per call, 3 prompts) | about 1,155 | about 289,000 | about 12,000 | about $0.03 | about $0.70 |
| M2, 2 documents (10 passage pairs per axis, both orders, 3 axes) | 60 | about 18,000 | negligible | about $0.002 | about $0.04 |
| M2, 8 documents (28 document pairs) | 1,680 | about 504,000 | negligible | about $0.05 | about $1.00 |

Two points. First, batching 25 sentences per call is my change to the paper's protocol. The paper scored one sentence per call, and its one-prompt-for-many experiments returned a single score for the whole set, not a list. So batching needs its own check on the anchors (section 4). Second, through the `claude -p` or `codex exec` harnesses the cost is subscription use, not these prices, and the number that matters is calls: M1 adds about 48 to the questionnaire's 30.

### 2.4 In the CLI

- `fourfold score --methods questionnaire,direct` adds M1 to the same run. The default stays `questionnaire` until gate G passes, then the owner decides the default.
- M1 reuses the backend's existing structured `ask` contract, so every backend that scores today (OpenAI-compatible endpoints, `--harness claude`, `--harness codex`) works. Small local models will run but the paper's evidence on weak open models is poor (Mistral 7B at r .37 to .42 on tweets, Llama 3 8B at .80), so the CLI should print a note below 30B-class models.
- The plot gains one marker shape per method on the same square, with range bars, using the existing per-axis `range` and `thin` fields.
- Later, `fourfold rank a.fourfold.json b.fourfold.json ...` runs M2 from stored passages in the result files (section 6), so the original texts are not needed again.

### 2.5 On the site

- M1 runs in the browser with the user's own key through the existing provider layer and call pool. It needs no logprobs, no new Worker route and no new provider capability, because it sends short stateless prompts.
- A "Also place with direct scoring" option on the Score tab shows the call count before it runs, and results show a methods panel under the questionnaire result.
- The Compare tab gets a second marker series per set, so one result file draws both methods with no new loading path. M2 would add a "Rank" panel for sets of three or more, with the two-document case shown as a direction.
- The browser needs a deterministic sentence splitter. Python and TypeScript must split identically, so the rules live in the shared data file with golden cases, as scoring does today. `Intl.Segmenter` is not used, because it would differ from the Python splitter.

### 2.6 Build order, if approved

1. M1 in Python with the shared splitter and golden fixtures, and the schema 3 reader and writer.
2. M1 validation run on the anchors (gate G for M1), decide the compass social wording by the pre-set rule.
3. M1 in the web scorer, the methods panel and the compare series.
4. Agreement display in CLI and web.
5. M2, only after step 2 shows M1 compresses or heaps scores badly enough to want an ordering check, or the owner wants it regardless.

## 3. Showing agreement

Principles: show each method's own point and range first, then say in words whether they agree, and never collapse agreement into one invented score.

**Per axis, three states.** For two methods on one axis:

- **Agree**: both have a score, both are on the same side of zero, and their ranges overlap.
- **Mixed**: the ranges overlap but at least one straddles zero, or one method has no score ("not enough evidence").
- **Disagree**: the scores are on opposite sides of zero and the ranges do not overlap, or the two methods place the text in different quadrants and the gap between their rescaled scores is large (for M1 this means a gap of at least 3 points on the -10 to +10 scale after its own compression is allowed for; the threshold is provisional and is tuned on the anchors). Because M1 ranges are narrow when many sentences are scored and compression shrinks its scores, sign-and-overlap alone would rarely give "disagree", which would flatter the methods.

For the plane, add one sentence: "Both methods place this text in the authoritarian right quadrant" or "The methods place it in different quadrants". With three methods shown, report pairwise states and the count of axes where all agree.

**Why not compare raw distances.** The methods do not share a scale. The questionnaire score is a mean of weighted answers on -10 to +10. M1 is a mean of sentence scores that pile up near the middle: in the paper's own figures GPT-4o manifesto scores sit in roughly 30 to 65 on a 0 to 100 axis (my reading of the axis limits, which the paper does not discuss), and Licht et al. document heaping on round numbers [4]. So a 2-point gap between methods may mean nothing. Sign, side and range overlap survive a change of scale; distances do not. The result also carries each method's value so a user can see the gap if they want it.

**For sets of three or more documents (compare view).** Show the ordering of documents by each method per axis, side by side, and the pairs where methods order a pair differently. With at most 8 documents a rank correlation is coarse, so show it as "7 of 10 pairs ordered the same way", not as a coefficient with a decimal point. M2's win rates join this table.

**Always labelled.** Next to any agreement statement: "Both methods used the same model, so agreement does not show the placement is correct." This matters because the two methods share the model's biases and its recall of famous texts.

**Disagreement is not an error.** The methods measure different things. The questionnaire infers an author's answers; M1 rates what each sentence says. Where the calibration report found party-authority texts reading as libertarian on the questionnaire, M1 may differ for a real reason. The wording on a "disagree" result should say "the methods read this text differently", and point to the questionnaire's `reasons` and M1's extreme sentences.

**M1 transparency.** Each M1 axis shows its coverage (share of sentences scored, the analogue of evidence share), the number scored, and the few most extreme scored sentences on each side, so a reader can check what drove the placement.

Mock CLI output:

```
Political Compass          economic          social
questionnaire (3 runs)     +2.1 [-0.4, 4.6]   +4.5 [ 3.0, 6.0]
direct (385 sentences)     +1.4 [ 0.5, 2.3]   +3.2 [ 2.4, 4.0]   coverage 41%
agreement                  agree              agree
Same model for both methods: agreement is not proof of accuracy.
```

(Numbers are illustrative, not results.)

## 4. Validation plan

Uses the 11 entries in `scripts/calibration/anchors.json` and the verdict logic already in `scripts/calibrate.py`: 6 pass or fail anchors (Mussolini, Mao, Bakunin, Kropotkin, Sumner, Bastiat), the soup recipe control that must give no placement, and 4 observed-only anchors (the three Lenin and Stalin party-organisation texts and *The State and Revolution*). Same 50,000-character window, same anonymisation, same hidden names, same seed convention. Nothing here is run until level 1 approves the exact commands and spend.

1. **Verdict check.** M1 on every anchor, 3 repeats. Pass rule is the existing one: the quadrant must match on the pass or fail anchors, and the control must come back with too few scored sentences to place. Report per-axis means, standard errors and coverage in the same table layout as the questionnaire.
2. **Control.** The soup recipe and weather note must give a coverage low enough to flag "not enough evidence". The minimum scored count (provisionally 20 sentences) is tuned on the anchors the way `min_evidence_share` was, and is reported, not hidden.
3. **Observed-only anchors.** Record M1 on the four party-organisation texts. This tests the diagnosed questionnaire limit directly, because sentence rating does not depend on whether a proposition asks about the state or the party. These texts carry no pass or fail verdict today, because the owner has not said what the right answer is. I propose a bar for the owner to accept or change: M1 earns its place on this point only if at least 3 of the 4 texts land on the authoritarian side of zero on the authority wording, or if M1's coverage of those texts is clearly higher than the questionnaire's evidence share. If neither holds, the claim that M1 fixes the party-authority blind spot is dropped from the report and the README, and M1 is still judged on the other steps.
4. **Agreement with the questionnaire.** Over the pass or fail anchors, report on how many axis readings the two methods land on the same side, and list every disagreement with its text. The sample is about 24 axis readings (6 anchors, 2 tests, 2 axes), so no coefficient is quoted.
5. **Batching.** Run the per-sentence protocol (the paper's) on three anchors (Bakunin, Sumner, Mussolini) and compare their means with the batched protocol. Batching is accepted only if the means differ by under 1 point on the -10 to +10 scale on every axis, a threshold I propose and the owner can change.
6. **Social wording.** Apply the pre-set rule from section 2.2. The rule is weak on its own: only Mussolini and (thinly) Mao are authoritarian on compass social, so four libertarian anchors would decide most of it and both wordings may behave alike there. So the rule also looks at the four observed-only texts, where the authority wording is expected to differ from the cultural one, and if the anchors cannot separate the two wordings the choice is passed to the owner with the numbers.
7. **Paraphrase and order.** Two paraphrases of the economic prompt and the scale direction reversed ("right" to "left") on all anchors. Report the shift. Röttger et al. found paraphrases moving a model's questionnaire answers by more than the Biden to Trump gap [10]; the paper on M1 tested neither paraphrase nor order [1].
8. **Model spread.** Run the four anchors with the largest social-axis misses in the questionnaire calibration on one stronger model (Sonnet 5.5) to see whether M1's behaviour depends on model size, as the paper's open-versus-closed results suggest.
9. **Optional external check.** The paper's manifesto benchmark (Benoit et al. 2016 expert coding) would test M1 against experts, not only against fourfold's own anchors. I could not confirm that its data are freely downloadable in a usable form, so this is a stretch goal, not a gate.

Estimated live volume if approved: about 528 calls for one pass over the 11 anchors, about 1,584 for the 3 repeats, about 350 for the paraphrase passes, and about 3,465 for the per-sentence check on three anchors, so roughly 5,400 calls. At API rates for Haiku 5.5 that is well under $1, and the Sonnet check adds about $1; the calibration run through the `claude` harness took about 17 minutes for about 30 calls on each text, so this volume should run through an API endpoint, not a harness. These are estimates.

What the anchors can show: gross discrimination between quadrants. They cannot show fine accuracy. The paper's own overall correlations (.9 and above) come mostly from between-party differences; inside one party they fall to roughly .55 to .73 for tweets and senators, and as low as .22 to .33 for individual parties' six manifestos [1]. Ten texts from the 19th and 20th centuries also say nothing about modern documents, speeches or other languages.

## 5. Risks

- **Shared model, correlated errors.** Both methods read the same text with the same model, so they share its biases and any recall of a famous text. Agreement is weaker evidence than it looks. Mitigation: label it, anonymise as today, and let users compare across models in the compare view.
- **Compressed or heaped scores.** See section 3. Mitigation: agreement by side and range, not distance. Option: report a z-scored position within a compare set.
- **Social-axis definition.** The authority wording is unvalidated, and the validated liberal to conservative wording may fit the compass social axis better. Mitigation: the pre-set rule in section 2.2.
- **Selection by "NA".** The paper's accuracy figures cover only the sentences or tweets the model chose to score (62% of tweets for GPT-4o), and scored tweets were the more political ones. If a model scores only extreme sentences the mean is biased outward. Mitigation: report coverage, require a minimum scored count, check the recipe control.
- **Genre.** The paper's texts are tweets, manifestos and parliamentary speeches. Fourfold scores essays, treatises and speeches, where many sentences are not policy statements. The anchors cover this only for the 10 texts.
- **Party versus state.** The questionnaire's known blind spot may not repeat in M1, which would be a benefit, but it may also have its own blind spot (a theory of the state's withering away may score as libertarian on the authority wording). The observed-only anchors test this.
- **Small models.** The paper's weakest open models scored r .37 to .42 on tweets (Mistral 7B) and .18 (Llama 2 7B) [1]. Small local models should not get M1 by default, and the CLI should warn.
- **Splitter drift.** Different sentence splits in Python and TypeScript would make the same text score differently on the two sides. Mitigation: one rule set in the data file, golden cases, tested on both.
- **Batching departs from the validated protocol.** Section 4 item 5 checks it.
- **M2 evidence gap.** No paper validates pairwise comparison for ideological placement of texts. Wu et al. never score a text [3]; Licht et al. use non-ideology constructs [4]; the CGCoT study scores aversion to parties in tweets [5]; the argument study is on a different sample for each condition [6]. Position bias is untested in Wu et al. and is handled by 4 orderings per pair in Licht et al.
- **Privacy of stored passages.** Running M2 from result files means the files carry sampled sentences from the document. The questionnaire result already carries verbatim quotes, so the exposure is similar, but the README should say it.
- **Preprint weight.** The ordering-versus-placing paper [9], the argument study [6] and the panel paper [8] are 2026 arXiv preprints. I found no sign of peer review. They shape design choices only where noted and carry no weight in the recommendation of M1.
- **Method sprawl.** Each method adds prompts, thresholds and ways to disagree. The recommendation holds to two for that reason.

## 6. What would change the data schema

**Result file: schema 3, additive.** The repo's rule is that a change to the result file bumps `schema`, and readers must reject a schema they do not know. Proposal: bump to 3, keep every schema 2 field as is, and add an optional top-level `methods` object. New readers accept 2 and 3, so existing files still load and plot. Old readers reject 3, as the rule intends.

```
"methods": {
  "direct": {
    "model": "...", "prompt_version": 1, "calls": 48,
    "tests": { "compass": { "axes": { ... } }, "sapply": { "axes": { ... } } },
    "samples": [ { "axis": "economic", "text": "...", "score": 62 } ]
  },
  "pairwise": { ... }   // only from `fourfold rank`
}
```

- Each `methods.direct.tests.<test>.axes.<axis>` uses the existing axis entry fields (`mean`, `spread`, `min`, `max`, `per_run`, `range`, `thin`, `low_confidence`, `not_enough_evidence`), with `evidence_share` carrying coverage, plus `n_scored` and `n_passages`. Economic appears under both tests with the same numbers. This is a deliberate duplicate so plot and compare code, in Python and TypeScript, read it unchanged. `range` is analytic, `mean ± 1.96 * sd / sqrt(n_scored)`, so it is reproducible across languages; passages are not independent, so it understates the true uncertainty, and the docs must say so.
- `samples` holds a small, seeded set of scored sentences per axis (a handful of the most extreme plus about 10 random ones) for the transparency display and for M2.
- M2 does not fit a per-document result. It produces its own comparison file listing the documents, per-axis Bradley-Terry strengths, win rates and the number of comparisons. It has its own small schema.

**Shared data file (`fourfold/data/fourfold-data.json`).** Bump `version` (the rule says any change to the file does). Add the three prompt texts with a prompt version, the 0-to-100 to -10-to-+10 mapping, the batch size, the sentence-splitter rules, the minimum scored count, and the axis-to-test map. Add golden cases for the aggregation (a list of passage scores gives the mean, coverage and range, including the all-NA case that must give `null`), and for the splitter. `docs/scoring-data.md` gains a section for each.

**Code touched** (from the CodeGraph blast radius): `DocumentResult.to_dict` and `from_dict` (16 and 8 callers), the plot code in `fourfold/plot`, the CLI `score` command, and in `web/` the result parser, `compareStore`, `comparePlot` and the results view. `score_document` (53 callers) does not change; M1 is a separate function called beside it.

## 7. Decisions

Approved on 2026-12-21 (owner, with level 1):

1. M1 now. M2 only if M1's validation results justify it, in the compare view only. No semantic scaling.
2. Once gate G passes, the CLI runs M1 by default and the site offers it as an opt-in checkbox.
3. Agreement is shown as agree, mixed or disagree per axis, plus the quadrant sentence and the same-model note (section 3).
4. Schema 3 as an additive `methods` block. Schema 2 files must still load, and `golden.json`, `docs/scoring-data.md` and the TypeScript scorer must stay in step.
5. The pre-set social wording rule in section 2.2 is accepted.
6. Free mode no longer exists (the owner removed it), so the design drops every free-mode point.
7. Build order: scoring layer, CLI and schema first; plot and site integration only after the display epic (#41) merges.

Still open: the validation spend and call volume in section 4. The exact commands, model, call count and cost go to level 1 for the owner's OK before any run.

## 8. How this was checked, and what I could not verify

- Full text read, not abstracts: Le Mens and Gallego (PDF text extracted locally), Wu et al., Burnham, Licht et al., Röttger et al. The fetch tool returned summaries only for most papers, so the fetch agents downloaded the arXiv HTML or PDF and read it locally; the notes are in the session scratchpad, not in this repository.
- Spot-checked by searching the paper HTML for the headline numbers: O'Hagan and Schein (.97, .88, .94), the ordering-versus-placing preprint (58.1, 22.4, 95.6), the argument study (.889, .305), the panel paper (.86, 1.79), the CGCoT paper (.64, .61, .55, .56, .03, .04) and Wu (.967, 15,453). The rest of those five papers' details come from a summarising fetch and are weaker.
- Not in any paper I read, so unverified and marked as my estimates: per-document token counts and dollar costs for every method, the 130-characters-per-sentence assumption, whether batching preserves the paper's accuracy, M1's behaviour on essays and treatises, and any browser or BYOK feasibility (no paper mentions browsers; the feasibility claims are my reading of the protocols).
- Le Mens and Gallego report no repeat-query noise, paraphrase test or order test. Wu et al. report no position-bias handling. Burnham reports no compute, no minimum corpus size and no new-document placement. Licht et al. report no per-item cost. The review of the Le Mens figures lost minus signs in extraction, so a few weak-model correlations printed in figures may be negative.
- An independent review (Opus 4.8, medium effort, read-only) checked the numbers against the paper notes and attacked the design. It found one mismatch (the argument-study alpha comparison), one rounding error in the cost table, and four design gaps (no bar for the observed-only anchors, the headline correlations not bearing on within-party placement, a disagreement rule that rarely fires, a social-wording rule that the anchors barely exercise). All are fixed in this text. The skill's full eight-phase process for reports was not run; the paper notes served as the evidence file.
- The prior research note named in the task brief was not at the path given, so nothing here relies on it.
- "Licht et al. (2025)" in the brief is Licht, Sarkar, Wu, Goel, Stoehr, Ash and Hoyle, "Measuring Scalar Constructs in Social Science with LLMs", marked "Accepted to EMNLP 2025 (Main)" on the arXiv page. The paper body names no venue.
- I did not find a 2025 or 2026 paper that validates LLM scaling of a single anonymous document on both economic and social axes against expert placements. The closest is Le Mens and Gallego's manifesto task, which averages sentences.

## Sources

1. Le Mens and Gallego, Positioning Political Texts with Large Language Models by Asking and Averaging, Political Analysis 2025: https://arxiv.org/abs/2311.16639 (PDF v3: https://arxiv.org/pdf/2311.16639v3, journal: https://doi.org/10.1017/pan.2024.29)
2. O'Hagan and Schein, Measurement in the Age of LLMs: An Application to Ideological Scaling: https://arxiv.org/abs/2312.09203
3. Wu, Nagler, Tucker and Messing, Large Language Models Can Be Used to Estimate the Latent Positions of Politicians: https://arxiv.org/abs/2303.12057
4. Licht, Sarkar, Wu, Goel, Stoehr, Ash and Hoyle, Measuring Scalar Constructs in Social Science with LLMs: https://arxiv.org/abs/2509.03116
5. Concept-Guided Chain-of-Thought Prompting for Pairwise Comparison Scoring of Texts with Large Language Models: https://arxiv.org/abs/2310.12049
6. Validating Political Position Predictions of Arguments: https://arxiv.org/abs/2602.18351
7. Burnham, Semantic Scaling: Bayesian Ideal Point Estimates with Large Language Models: https://arxiv.org/abs/2405.02472
8. The Model as One Rater Among Several: Measuring Political Positions in Data-Sparse Regions with a Language-Model Panel: https://arxiv.org/abs/2606.23042
9. Knowing Which, Not How Much: Language Models Order Party Positions They Cannot Place: https://arxiv.org/abs/2611.21878
10. Röttger et al., Political Compass or Spinning Arrow? Towards More Meaningful Evaluations for Values and Opinions in Large Language Models, ACL 2024: https://arxiv.org/abs/2402.16786
11. Comparing Architectures for Supervised Political Scaling (not read): https://arxiv.org/abs/2607.01464
12. Claude pricing, per-million-token rates for Haiku 5.5 and Sonnet 5.5: https://platform.claude.com/docs/en/about-claude/pricing

Repository sources: `docs/superpowers/specs/2026-12-14-fourfold-design.md`, `docs/scoring-data.md`, `docs/superpowers/reports/2026-12-14-core-scoring.md`, `scripts/calibration/anchors.json`, `fourfold/data/fourfold-data.json`, `fourfold/scoring/run.py`, `fourfold/extract/length.py`.
