# alt-methods part 2: direct placement in the plot, site and compare (build state)

Branch `doyled-it/alt-methods-ui`. Gate D approved by the owner on 2026-12-22 as mocked up (`docs/superpowers/mockups/alt-methods-direct.html`).

## Build state

| Task | What | Worker branch | State |
| --- | --- | --- | --- |
| 0 | Harness backends default to `--methods questionnaire` | on the issue branch (d3b1187) | done |
| 1 | CLI plot draws both methods | alt-t1-cliplot | merged |
| 2 | TS direct scorer, provider reply kind, schema 3 read and write | alt-t2-scorer | merged |
| 3 | Single view: markers, Methods toggle, agreement panel | alt-t3 | merged |
| 4 | Compare view and SVG export | alt-t4 | running |
| 5 | Score tab opt-in | alt-t5 | merged (plus progress total fix) |
| 6 | Docs, screens (gate S), full checks | | last |

Decisions made during the build (not in the mockup): direct placement is disabled in relay mode, because the Worker's relay limit is 30 requests a minute and a run needs about 1,000.
