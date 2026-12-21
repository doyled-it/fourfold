# Direct placement (method 1): gate G calibration results

Run on 2026-12-21 with claude-haiku-5-5 through Anthropic's OpenAI-compatible endpoint, `scripts/calibrate.py --methods direct`, 50,000 characters per anchor, 3 repeats (seeds 20261215 to 20261217), batches of 25. Measured spend about $1.04 for about 1,900 batched and 2,700 per-sentence calls (token counts from the API, Haiku 5.5 at $0.10 in and $0.50 out per MTok). Step 2 (the compass social wording) needed no extra calls: the cultural scale is already asked for the SapplyValues progressive axis, so its compass-social reading is the progressive mean with the sign flipped.

## Result in one line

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

## Round 2: per-sentence default (owner decision 2026-12-21), stopped at the API limit

The owner chose one sentence per request. The default batch size is now 1, `calibrate.py` has `--variant paraphrase|flipped`, and `score_direct` accepts replacement prompts. The per-sentence rerun of gate G started with 6 parallel jobs and **stopped when Anthropic returned "You have reached your specified workspace API usage limits"** (the key's $2 monthly limit, not yet raised). No retries were made after it. Measured spend this round is $0.72, on top of $1.04 earlier.

Finished (1 repeat, per sentence, authority wording, Haiku 5.5):

| Anchor | Expected | Economic | Social (authority) | Progressive | Quadrant | Verdict |
| --- | --- | --- | --- | --- | --- | --- |
| mussolini-doctrine | auth-right | 1.09 | 4.72 | -3.20 | auth-right | PASS |
| mao-peoples-democratic-dictatorship | auth-left | -7.18 | 3.06 | 4.65 | auth-left | PASS |
| bakunin-god-and-the-state | lib-left | -5.15 | -2.55 | 3.39 | lib-left | PASS |
| lenin-state-and-revolution | observed | -8.58 | 0.89 | 7.60 | auth-left | n/a |
| lenin-what-is-to-be-done | observed | -6.93 | 0.98 | 6.60 | auth-left | n/a |
| lenin-left-wing-communism | observed | -8.14 | 2.85 | 7.00 | auth-left | n/a |
| stalin-foundations-of-leninism | observed | -8.94 | 4.28 | 8.44 | auth-left | n/a |

The four party-authority texts are all on the authoritarian side (4 of 4, the bar is 3 of 4), two only just (0.89 and 0.98). Per-sentence scores differ from the batched means as the batching check predicted (for example Mussolini economic 1.09 against 2.26).

Not finished: Kropotkin, Sumner, Bastiat and the control, repeats 2 and 3, the paraphrase and flipped-scale runs, and the Sonnet repeat. The gate G verdict for the per-sentence protocol is therefore **not yet decided**, and the CLI default has not been flipped.

Two backend findings from this run: the first 400 on a json_schema request used to switch the backend permanently to json_object, which Anthropic's endpoint rejects, so a limit error looked like a schema error. A 400 after a success is now retried once and the first error text is kept in the message.
