# Evidence floor (#55): design report for gate D

Method: no new API spend. Every number below comes from stored results: the 12 gallery result files on branch `doyled-it/fourfold-gallery` (`web/public/examples/`, Haiku 5.5, 3 runs, both methods), the stage 2 calibration table in `2026-12-14-core-scoring.md` and the round 2 direct table in `2026-12-21-methods-direct.md`. The raw calibration output folder is not stored, so calibration rows are the published shares, not recomputed.

## Recommendation

| Setting | Today | Recommended | Where it lives |
|---|---|---|---|
| Questionnaire: hide an axis below this evidence share | only at 0% | **20%** (your starting guess was about 15%) | `confidence.min_evidence_floor` in the shared data file |
| Direct placement: hide an axis below this many scored passages | only at 0 passages | **8 passages** | `direct.min_scored_floor` |
| Questionnaire thin flag | 40% | 40% (unchanged) | `confidence.min_evidence_share` |
| Direct thin flag | 20 passages | 20 passages (unchanged) | `direct.min_scored` |

A hidden axis has no mean, range, spread or run scores. It is marked "not enough evidence" everywhere, exactly as an axis with zero evidence is today.

## Why these numbers

Questionnaire share. Two limits pin the value down.

- Upper limit, from the anchors that must place. The lowest share on a quadrant axis of any pass/fail anchor is 27.9% (Bastiat compass social, gallery run) and 38% in the stage 2 calibration (Mao compass social, Sumner compass social 40%). A floor of 30% would hide Bastiat's social axis; 25% leaves 3 points of margin, 20% leaves 8. Every pass/fail anchor still places on both axes at 10, 15, 20 and 25%.
- Lower limit, from noise. Sapply axes have only 15 or 16 items, so 15% is 2.2 items and 20% is 3.0. Compass axes have 35 and 37 items, so 20% is 7. Six gallery axes have runs more than 2.0 apart and a share under 40%. All six are hidden at 20%. At 15% two of them survive: Mill sapply economic (16%, runs 5.1 apart) and Burke sapply progressive (19%, runs 2.5 apart). The only axis above 2.0 spread that survives 20% is Mill sapply social, at 47%.

15% against 20% changes three axes of the 12 texts: Mill sapply economic, Burke compass economic (15.2%) and Burke sapply progressive. All three are shown today and sit in the noisy band.

Direct passages. Bakunin's economic axis has 11 scored passages of 254 (4%), and Bakunin is a pass/fail anchor, so the existing thin minimum of 20 cannot also be the hide floor: it would hide an anchor. Passage counts on stored axes are: 0, 0, 0, 1, 1, 2, 3, 3 (all hidden), then 6, 7 (Hill and Beinart cultural scale), then 11, 12, 13. No stored axis has 8, 9 or 10 passages, so any floor from 8 to 11 gives the same stored result. 8 keeps three passages of margin on Bakunin, so I recommend 8. A share floor does not work for direct placement: Bakunin economic is 4% of passages yet a valid anchor reading, so the floor has to be a passage count.

## What gets hidden (gallery, 12 texts)

Counts of axes that show a point today and would be hidden. Six axes are already hidden (zero evidence).

| Candidate | Questionnaire axes hidden (of 60) | Direct scale readings hidden (of 36) |
|---|---|---|
| Q 10% / D 5 | 9 | 5 |
| Q 15% / D 8 | 15 | 7 |
| **Q 20% / D 8** | **18** | **7** |
| Q 25% / D 10 | 22 | 7 |
| Q 30% / D 20 | 29 (hides Bastiat compass social, an anchor) | 11 (hides Bakunin economic, an anchor) |

Questionnaire evidence share per text and axis. A tag means hidden at that candidate and higher (`H15` hidden at 15, 20 and 25%; `H20` at 20 and 25%; `H25` at 25% only). No tag means shown at every candidate. The first three texts are pass/fail anchors (their expected quadrant is in the second column); the rest are observed only.

| Text | Expected | Compass economic | Compass social | Sapply economic | Sapply social | Sapply progressive |
|---|---|---|---|---|---|---|
| mussolini-doctrine | auth-right | 55% | 57% | 69% | 80% | 44% |
| bakunin-god-and-the-state | lib-left | 46% | 36% | 62% | 76% | 25% |
| bastiat-the-law | lib-right | 38% | 28% | 62% | 58% | 33% |
| marx-communist-manifesto | observed | 63% | 28% | 98% | 53% | 35% |
| mill-on-liberty | observed | 26% | 42% | 16% `H20` | 47% | 56% |
| burke-reflections | observed | 15% `H20` | 22% `H25` | 9% `H15` | 40% | 19% `H20` |
| winston-jns-right-to-exist | observed | 6% `H15` | 14% `H15` | 0% `H15` | 0% `H15` | 0% `H15` |
| beinart-nyt-right-to-exist | observed | 7% `H15` | 27% | 2% `H15` | 20% `H25` | 15% `H15` |
| atlantic-coddling | observed | 8% `H15` | 14% `H15` | 0% `H15` | 24% `H25` | 15% `H15` |
| emory-wheel-dei-editorial | observed | 29% | 33% | 9% `H15` | 11% `H15` | 33% |
| reason-billionaire-tax | observed | 21% `H25` | 12% `H15` | 47% | 38% | 2% `H15` |
| hill-kennedy-billionaire-tax | observed | 32% | 5% `H15` | 58% | 29% | 2% `H15` |

Direct placement, passages scored per scale (compass and sapply share the economic and authority scales). Tags: `H5` hidden below 5 passages, `H10` below 10 (so hidden at 8), `H20` below 20.

| Text | Expected | Economic scale | Authority scale | Cultural scale |
|---|---|---|---|---|
| mussolini-doctrine | auth-right | 32 of 302 | 159 of 302 | 40 of 302 |
| bakunin-god-and-the-state | lib-left | 11 of 254 `H20` | 89 of 254 | 33 of 254 |
| bastiat-the-law | lib-right | 107 of 358 | 191 of 358 | 66 of 358 |
| marx-communist-manifesto | observed | 186 of 320 | 69 of 320 | 47 of 320 |
| mill-on-liberty | observed | 3 of 226 `H5` | 158 of 226 | 82 of 226 |
| burke-reflections | observed | 3 of 252 `H5` | 116 of 252 | 15 of 252 `H20` |
| winston-jns-right-to-exist | observed | 0 of 73 `H5` | 13 of 73 `H20` | 2 of 73 `H5` |
| beinart-nyt-right-to-exist | observed | 0 of 93 `H5` | 45 of 93 | 7 of 93 `H10` |
| atlantic-coddling | observed | 1 of 279 `H5` | 64 of 279 | 103 of 279 |
| emory-wheel-dei-editorial | observed | 1 of 50 `H5` | 12 of 50 `H20` | 34 of 50 |
| reason-billionaire-tax | observed | 24 of 31 | 21 of 31 | 0 of 31 `H5` |
| hill-kennedy-billionaire-tax | observed | 29 of 36 | 20 of 36 | 6 of 36 `H10` |

Your example, The Atlantic "Coddling": questionnaire economic 8% and social 14% are hidden at 15 and 20%; sapply economic had no evidence already; direct economic (1 of 279 passages) is hidden. What survives: direct social (64 passages) and direct cultural (103 passages), and the questionnaire's sapply social (24%) at 20%.

## Anchors

Quadrant axes (compass economic and social) of the pass/fail anchors.

| Anchor | Questionnaire share e / s (stage 2 calibration) | Questionnaire share e / s (gallery text) | Direct passages e / s (gallery text) | Hidden at Q 20%, D 8? |
|---|---|---|---|---|
| Mussolini | 64% / 62% | 55% / 57% | 32 / 159 | no |
| Mao | 51% / 38% | not in gallery | scored share 24% / 40% (calibration) | no |
| Bakunin | 64% / 47% | 46% / 36% | 11 / 89 | no (11 against a floor of 8) |
| Kropotkin | 68% / 54% | not in gallery | scored share 47% / 28% | no |
| Sumner | 58% / 40% | not in gallery | scored share 28% / 39% | no |
| Bastiat | 54% / 48% | 38% / 28% | 107 / 191 | no |
| Control (recipe) | 0% / 0% | not in gallery | 0 | already hidden, as required |

All six pass/fail anchors place on both axes at the recommended floors. The calibration direct rows are scored shares of about 300 passages per scale at 50,000 characters, so the smallest estimate (Bakunin economic, 5%) is about 15 passages.

Observed-only anchors in stage 2: Lenin, What Is To Be Done has 9% and 11% on its compass axes (hidden at 15 and 20%), which is the thin-evidence pattern the 2026-12-14 report described.

## How a hidden axis looks

Reuses the display the page and plots already have for a zero-evidence axis, so there is no new visual language. Screenshots made by nulling the hidden axes in the stored Coddling result and loading it in the current build (the "Read this result with care" box in the after shot still shows the old thin text, because the mock did not regenerate reasons; the real change rewrites it).

- Site, before: `screens/evidence-floor/design-coddling-before-1280.png` (economic -5.3 and social -5.7 drawn as a confident point).
- Site, after: `screens/evidence-floor/design-coddling-after-1280.png` ("not enough evidence" in both table cells, a plain plot note, run table shows "none").
- CLI plot, four files, before and after: `screens/evidence-floor/design-multi-before-cli.png` and `design-multi-after-cli.png`. Files with a hidden axis get no marker and are named in the legend as "(not enough evidence)".

Two consequences you should know about, both existing behaviour for zero evidence. A compass marker needs both axes, so one hidden axis removes the whole compass marker (Coddling shows "not enough evidence on either axis" on the plot although direct social survives; the survivor is still in the method table). A single-file `fourfold plot` of such a result exits with the existing "no result has enough evidence to plot" error.

## Design, in short

1. Floors are two numbers in the shared data file (data version 2 to 3), read by the Python and TypeScript scorers.
2. Questionnaire floor applies to the mean evidence share over runs in the aggregator; direct floor applies in the direct aggregator. A hidden axis gets `mean`, `spread`, `min`, `max`, `range` as null, `per_run` entries as null, `not_enough_evidence` true and `low_confidence` true. `thin` keeps its own meaning. New reason text: "not enough evidence. Only 8% of the propositions have a stated or implied basis (the minimum is 20%), so it has no score."
3. Result files read from disk (CLI plot, site load, gallery) go through the same floor, so a v1.2 file saved with a point at 8% shows as hidden too. Without this, only newly scored results would obey the floor.
4. Agreement: a hidden axis already returns "mixed" with "One method has no score on this axis". I recommend a fourth state, "not compared", so a hidden axis is not reported as a partial disagreement. This touches `golden-direct.json` and the agreement UI, text and SVG.
5. CLI text table, plot, site (single and compare views), SVG export and README follow from `mean === null`; each gets a test.
6. Golden fixtures: `golden.json` (score_answers) does not change, because the floor sits above it. `golden-direct.json` and `aggregate_fixture.json` are regenerated deliberately and the PR says so.

## Stress test

**Review: Self-review by the proposer.** The session rules forbid the Agent tool for sub-sessions, and a nested Orca worker for a one-turn challenge was not worth its token cost.

**Proposal in its strongest form.** Hide an axis from the evidence it rests on, in one data-driven rule per method, tuned on stored results so no pass/fail anchor loses an axis.

**Strongest challenges**
1. Direct floor 10 left Bakunin economic one passage clear (11). A different run could land on 9 and hide an anchor. Check: no stored axis lies between 8 and 10, so 8 gives identical results with a margin of 3. Adopted: the recommendation is 8, not 10.
2. A share floor means 3 items on a Sapply axis but 7 on a compass axis. Check: Sapply axes with 3 items (Mill sapply social, 47%, spread 2.4; Burke progressive, 19%) are the noisiest in the set, so Sapply may deserve a higher bar. Not adopted: the data cannot separate the two tests with 12 texts; the floor is one data value per method and can be split later.
3. Twelve texts is a small sample and the floor sits where few axes live (Mill, Burke, Reason, Beinart, Coddling social are the ones that move between 15 and 25%). Check: the choice changes three axes between 15% and 20%. The owner can move the number without code changes, and the anchor check is rerun from built code at gate G.
4. Nulling `per_run` and `range` throws away numbers that cannot be rebuilt if the floor is lowered later. Check: the raw runs stay in git history and on the gallery branch before regeneration. Accepted, because a hidden axis must show no point anywhere, including in the JSON.
5. Hiding one axis removes the whole compass marker, which can look like more than was asked. Check: the method table still shows the surviving axis, and zero-evidence already works this way. Accepted.

**What holds up.** Both floors keep all six pass/fail anchors on both axes. The 20% value is the lowest round number that removes every noisy low-share axis. Using `mean === null` as the single "no point" signal means almost every consumer already works.

**Revised recommendation.** Questionnaire 20%, direct 8 passages, floor applied on read, fourth agreement state "not compared".
