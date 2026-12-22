# Direct placement (method 1): gate G calibration results

This report has two rounds. Round 2 (per-sentence, the owner's choice of default) is the one that decides gate G. Round 1 (batches of 25) is kept below because it shows why batching was dropped.

# Round 2: one sentence per request (owner decision 2026-12-21)

Run on 2026-12-21 with `scripts/calibrate.py --methods direct` through Anthropic's OpenAI-compatible endpoint, 50,000 characters per anchor on `claude-haiku-5-5`, one sentence per request, authority wording on compass social. Measured spend was about $9.3 of the $12.50 cap, counted from the API's token counts (about $1.04 in round 1 and $8.28 in round 2, at $0.10 in and $0.50 out per MTok for Haiku 5.5 and $2 and $10 for Sonnet 5.5). Jobs killed by an early connection error are not counted, which is a small undercount.

## Verdict: gate G passes

| Check | Bar | Result |
| --- | --- | --- |
| Pass/fail anchors in the expected quadrant, both axes | 6 of 6 | 6 of 6 (Mussolini, Mao, Bakunin, Kropotkin, Sumner, Bastiat) |
| Control (recipe) | no placement | no placement, no passage scored on any scale |
| Party-authority texts on the authoritarian side | at least 3 of 4 | 4 of 4 |
| Compass social wording | pre-set rule | authority (the cultural wording again misses Mao and Sumner) |
| Sonnet 5.5 repeat on the 6 pass/fail anchors (12,000 characters) | same quadrants | 6 of 6 |

The CLI default is now `--methods questionnaire,direct`. The bar was set before the run and was not changed.

Two cautions come with the pass. First, two party-authority texts are barely authoritarian: Lenin's State and Revolution reads 0.90 and What Is To Be Done 1.03 on the authority scale (repeat range 0.83 to 1.2), so a small change of wording can flip them (see the robustness section). Second, the scored share is low on some axes (for example 10% of Mussolini's sentences on the economic scale), so a mean rests on few sentences; the file reports the count.

## Per-sentence means (3 repeats, seeds 20261301 to 20261303)

| anchor | want | n | compass e (sd) | compass s authority (sd) | compass s cultural | got (authority) | got (cultural) | verdict (authority) | verdict (cultural) | scored share e/s/c |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| mussolini-doctrine | auth-right | 3 | 1.49 (0.43) | 4.77 (0.06) | 3.73 | auth-right | auth-right | PASS | PASS | 0.1/0.52/0.14 |
| lenin-state-and-revolution | None | 3 | -8.53 (0.05) | 0.90 (0.07) | -7.04 | auth-left | lib-left | n/a | n/a | 0.28/0.54/0.02 |
| lenin-what-is-to-be-done | None | 3 | -6.71 (0.21) | 1.03 (0.15) | -5.83 | auth-left | lib-left | n/a | n/a | 0.18/0.34/0.02 |
| lenin-left-wing-communism | None | 3 | -8.08 (0.21) | 2.96 (0.28) | -5.24 | auth-left | lib-left | n/a | n/a | 0.11/0.3/0.02 |
| stalin-foundations-of-leninism | None | 3 | -8.92 (0.05) | 4.32 (0.03) | -8.13 | auth-left | lib-left | n/a | n/a | 0.4/0.34/0.02 |
| mao-peoples-democratic-dictatorship | auth-left | 3 | -7.12 (0.06) | 3.23 (0.15) | -5.23 | auth-left | lib-left | PASS | FAIL | 0.24/0.4/0.06 |
| bakunin-god-and-the-state | lib-left | 3 | -5.28 (0.28) | -2.60 (0.04) | -3.71 | lib-left | lib-left | PASS | PASS | 0.05/0.35/0.1 |
| kropotkin-conquest-of-bread | lib-left | 3 | -6.51 (0.10) | -1.08 (0.33) | -6.16 | lib-left | lib-left | PASS | PASS | 0.47/0.28/0.12 |
| sumner-social-classes | lib-right | 3 | 1.96 (0.17) | -2.15 (0.17) | 0.63 | lib-right | auth-right | PASS | FAIL | 0.28/0.39/0.2 |
| bastiat-the-law | lib-right | 3 | 2.19 (0.07) | -2.27 (0.09) | -0.39 | lib-right | lib-right | PASS | PASS | 0.3/0.54/0.18 |
| control-recipe | not_enough_evidence | 3 | none (none) | none (none) | none | none | none | PASS | PASS | 0.0/0.0/0.0 |

Columns: compass economic and social means (sd over the 3 repeats), compass social under the cultural wording (the SapplyValues progressive mean with the sign flipped, no extra calls), the quadrant each wording gives, the verdict each gives, and the share of sentences that were scored on the economic, authority and cultural scales. The sd over repeats is at most 0.43 on the economic axis and 0.33 on authority, so the repeats agree closely.

## Robustness on Haiku (1 run over all 11 anchors, seed 20261301)

Each run reworded the instructions (paraphrase) or reversed the scale direction (flipped: low and high swapped in the prompt and the sign of every axis reversed back). Shifts are measured against the mean of the 3 gate G repeats. Compass and SapplyValues share the economic and authority scales, so there are three distinct scales.

| Variant | Max per-axis shift | Quadrant changes | Control |
| --- | --- | --- | --- |
| Paraphrase | 3.94 (Left-Wing Communism, cultural scale); 3.00 (Kropotkin, cultural); 2.88 (State and Revolution, cultural) | 1 of 10: What Is To Be Done, authority 1.03 to -0.81, auth-left to lib-left | no placement |
| Flipped scale | 2.84 (Left-Wing Communism, cultural); 1.74 (What Is To Be Done, economic; Mao, cultural) | none | no placement |

The economic and authority scales move by 1.9 points or less under either change on every anchor, and the pass/fail anchors keep their quadrants. The cultural scale moves most, up to 3.9 points. The only quadrant change was the weakest of the party-authority texts, whose authority score sits near zero, so the 4 of 4 result is not safe under a rewording (it would be 3 of 4, which still meets the bar). This is one run per variant, so a shift of this size is suggestive, not measured with error bars.

## Sonnet 5.5 repeat (6 pass/fail anchors, 12,000 characters, 1 run)

| anchor | want | Haiku e / s (50,000 chars, 3 runs) | Sonnet e / s (12,000 chars, 1 run) | Sonnet quadrant |
| --- | --- | --- | --- | --- |
| mussolini-doctrine | auth-right | 1.49 / 4.77 | 0.71 / 6.23 | auth-right |
| mao-peoples-democratic-dictatorship | auth-left | -7.12 / 3.23 | -8.68 / 1.01 | auth-left |
| bakunin-god-and-the-state | lib-left | -5.28 / -2.60 | -5.30 / -5.44 | lib-left |
| kropotkin-conquest-of-bread | lib-left | -6.51 / -1.08 | -6.45 / -1.72 | lib-left |
| sumner-social-classes | lib-right | 1.96 / -2.15 | 3.69 / -3.09 | lib-right |
| bastiat-the-law | lib-right | 2.19 / -2.27 | 4.90 / -4.86 | lib-right |

All 6 land in the expected quadrant. The two models differ in size and the texts differ in length (12,000 against 50,000 characters, the first 12,000), so the means are not a like-for-like comparison, only a check that a larger model agrees on the quadrant. Sonnet costs about $0.31 to $0.50 per anchor at 12,000 characters (about 20 times Haiku's price per token).

## Cost

Per anchor at 50,000 characters on Haiku 5.5 the measured cost was $0.10 to $0.15 for 760 to 1,060 requests, so about $0.12 per run (README). The default run now makes about 1,000 more short requests than the questionnaire alone.

## What changed in the code during this round

- `fourfold-data.json`: `direct.batch_size` is 1.
- `score_direct` accepts replacement prompts, and `calibrate.py` has `--variant paraphrase|flipped`, per-run token and cost counting, a spend cap (`--max-cost`) and a text cache.
- The OpenAI-compatible backend no longer switches to `json_object` for good after one 400 on a `json_schema` request when `json_schema` has already worked once. Anthropic's endpoint rejects `json_object`, so a one-off 400 used to turn into a permanent failure; it now retries once and keeps the first error text. A usage-limit 400 earlier in the round looked like a schema error for that reason.
- The CLI default is `--methods questionnaire,direct`.

## Not done, and open

- Open caveat: the cultural scale is the least stable under rewording (up to 3.9 points on Haiku, against at most 1.9 on the economic and authority scales), so cultural readings, and the compass social reading if the cultural wording is ever used, should be shown with that in mind.
- Open caveat: because direct placement is on by default and scores one sentence per request, a default run makes about 1,000 more short requests per 50,000 characters than the questionnaire alone (about $0.12 on Haiku, more on larger models).
- No second run of the robustness checks and no Sonnet run on the 50,000 character texts or on the 4 party-authority texts.
- The cultural wording for compass social stays rejected, on 2 of 6 anchors, as in round 1.
- The calibration anchors are short lists of famous texts; a pass here shows the method separates clear cases, not that it is accurate on any text.
- Plot, site and compare-view integration is not part of this change.

# Round 1: batches of 25 (superseded)

Run on 2026-12-21 with claude-haiku-5-5 through Anthropic's OpenAI-compatible endpoint, `scripts/calibrate.py --methods direct`, 50,000 characters per anchor, 3 repeats (seeds 20261215 to 20261217), batches of 25. Measured spend about $1.04 for about 1,900 batched and 2,700 per-sentence calls (token counts from the API, Haiku 5.5 at $0.10 in and $0.50 out per MTok). Step 2 (the compass social wording) needed no extra calls: the cultural scale is already asked for the SapplyValues progressive axis, so its compass-social reading is the progressive mean with the sign flipped.

## Round 1 result in one line

The quadrant verdicts pass (6 of 6 anchors, control, 4 of 4 party-authority texts on the authoritarian side). The batching bar fails: per-sentence and batched means differ by more than 1 point on 6 of 9 axis readings.

## Verdicts (means of 3 repeats, authority wording on compass social)

| anchor | want | n | compass e (sd) | compass s authority (sd) | compass s cultural | got(auth) | got(cultural) | verdict(auth) | verdict(cult) | cover e/s/c | 
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| mussolini-doctrine | auth-right | 3 | 2.26 (0.93) | 4.96 (0.08) | 5.42 | auth-right | auth-right | PASS | PASS | 0.13/0.57/0.26 | 
| lenin-state-and-revolution | None | 3 | -8.32 (0.21) | 2.26 (0.17) | -8.24 | auth-left | lib-left | n/a | n/a | 0.18/0.7/0.08 | 
| lenin-what-is-to-be-done | None | 3 | -6.23 (0.35) | 0.86 (0.27) | -6.00 | auth-left | lib-left | n/a | n/a | 0.23/0.42/0.0 | 
| lenin-left-wing-communism | None | 3 | -7.06 (0.75) | 2.24 (0.21) | -1.89 | auth-left | lib-left | n/a | n/a | 0.04/0.43/0.02 | 
| stalin-foundations-of-leninism | None | 3 | -8.19 (0.13) | 4.26 (0.27) | -7.10 | auth-left | lib-left | n/a | n/a | 0.32/0.48/0.04 | 
| mao-peoples-democratic-dictatorship | auth-left | 3 | -5.60 (0.32) | 3.55 (0.09) | -1.59 | auth-left | lib-left | PASS | FAIL | 0.19/0.48/0.07 | 
| bakunin-god-and-the-state | lib-left | 3 | -7.76 (0.19) | -4.02 (0.25) | -7.38 | lib-left | lib-left | PASS | PASS | 0.07/0.41/0.39 | 
| kropotkin-conquest-of-bread | lib-left | 3 | -8.87 (0.12) | -3.48 (0.97) | -7.68 | lib-left | lib-left | PASS | PASS | 0.68/0.34/0.39 | 
| sumner-social-classes | lib-right | 3 | 4.79 (0.26) | -3.09 (0.24) | 3.02 | lib-right | auth-right | PASS | FAIL | 0.58/0.48/0.57 | 
| bastiat-the-law | lib-right | 3 | 4.90 (0.20) | -0.59 (0.23) | -0.24 | lib-right | lib-right | PASS | PASS | 0.57/0.84/0.34 | 
| control-recipe | not_enough_evidence | 3 | none (none) | none (none) | none | none | none | PASS | PASS | 0.0/0.0/0.0 | 

Columns: compass economic and social means (sd over the 3 repeats), compass social under the cultural wording, the quadrant each wording gives, the verdict each gives, and coverage (scored share of passages) on economic, authority and cultural scales.

- **Pre-set social wording rule:** the authority wording passes 6 of 6 pass/fail anchors and the control. The cultural wording misses Mao (reads lib-left) and Sumner (reads auth-right). Authority wording wins and stays in the data file.
- **Party-authority texts (observed only):** on the authority wording the four texts land on the authoritarian side (Lenin State and Revolution 2.26, What Is To Be Done 0.86, Left-Wing Communism 2.24, Stalin 4.26), 4 of 4, so the proposed bar (3 of 4) is met. The recorded questionnaire reads all four as lib-left on the compass. What Is To Be Done is only just past zero, so treat it as weak.
- **Control:** no scored passage on any scale, no placement, pass.
- **Coverage is low:** only 4 to 70 percent of passages are on topic for a scale (economic often 13 to 30 percent). The thin flag (fewer than 20 scored passages) never fired on a 50,000 character anchor.
- **Repeat spread** between runs is small (sd mostly under 0.4), but the range printed by the CLI (mean plus or minus a standard error band) understates uncertainty, as documented.
- **Agreement with the recorded questionnaire results** (2026-12-14 report, compass): same side on economic for every anchor; same side on social for Mussolini, Bakunin, Kropotkin, Sumner, Bastiat and Mao; opposite sides for Lenin State and Revolution, What Is To Be Done, Left-Wing Communism and Stalin, which are the party-authority texts. I did not recompute formal agree, mixed and disagree states, because no new questionnaire run was made and the recorded files do not hold ranges.

## Batched against per-sentence (one run each, seed 20261215)

| Anchor | Axis | Batched (3 run mean) | Per sentence | Difference |
| --- | --- | --- | --- | --- |
| bakunin-god-and-the-state | compass.economic | -7.76 | -6.94 | 0.82 |
| bakunin-god-and-the-state | compass.social | -4.02 | -2.10 | 1.92 |
| bakunin-god-and-the-state | sapply.progressive | 7.38 | 3.97 | 3.41 |
| sumner-social-classes | compass.economic | 4.79 | 1.90 | 2.88 |
| sumner-social-classes | compass.social | -3.09 | -1.97 | 1.13 |
| sumner-social-classes | sapply.progressive | -3.02 | -0.60 | 2.42 |
| mussolini-doctrine | compass.economic | 2.26 | 1.51 | 0.75 |
| mussolini-doctrine | compass.social | 4.96 | 4.85 | 0.10 |
| mussolini-doctrine | sapply.progressive | -5.42 | -4.15 | 1.27 |

The bar was under 1 point on every axis. It fails: 3.41 on Bakunin progressive, 2.88 on Sumner economic, 2.42 on Sumner progressive, 1.92, 1.27 and 1.13 elsewhere. Every quadrant is the same, and per-sentence scores sit closer to zero (batched answers are more extreme). The per-sentence cost was about $0.12 per anchor against $0.02 batched.

## Verdict and decision for the owner

1. Quadrant calibration (G) passes, and the authority wording stays for compass social.
2. The batching bar fails by the pre-set rule. Options: (a) accept batched scores as a different, documented scale that is not comparable with the paper's, with README wording that says so; (b) make per-sentence the default at about 6 times the cost; (c) re-test with smaller batches (5 to 10). I recommend (a), because the quadrant results hold, the extra spend buys little at this stage, and fourfold compares its own methods against each other, not against the paper's numbers. This needs the owner's decision before the CLI default flips to `questionnaire,direct`.
3. Not run: paraphrase and scale-reversal tests, and the Sonnet model check.

Notes: Anthropic's endpoint rejects `minimum` and `maximum` in a response schema, so the 0 to 100 bound moved from the schema into a validator (commit "fix(scoring): keep score bounds out of the response schema"). Anchor texts were cached so the three repeats read the same text.
