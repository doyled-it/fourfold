# Kickoff: the fourfold program (reviving pfc-llm)

You are the level 1 orchestrator (Opus 5.5, high effort) for fourfold. The overview program's level 1 set this up on 2026-12-14 after a walk-through with the owner. Follow ~/.claude/CLAUDE.md: model tiers, never Fable, no em dashes, questions only through the AskUserQuestion modal, and keep turns short (the owner's weekly token budget is tight, so stay idle when nothing is due).

## Already agreed with the owner (do not re-ask)
- Design: docs/superpowers/specs/2026-12-14-fourfold-design.md (approved, including its "Calls made by level 1").
- Roadmap: roadmap/roadmap.json, version 1, agreed. This file is canonical and you own it. Levels: Opus 5.5 high (you), Sonnet 5.5 high epic leads (at most 2 at once), Sonnet medium implementers, Haiku for mechanical work, Opus 4.8 medium reviews (high for key handling, the free mode and the URL proxy), Opus 4.8 high final review.
- Both sit on branch docs/fourfold-plan, PR doyled-it/pfc-llm#2 (docs only). Ask the owner before merging it.
- Stack research behind the design: /Users/mdoyle/projects/overview/reports/pfc-llm-stack-research.md.

## Needs the owner's explicit OK each time
Renaming the GitHub repo, publishing to PyPI, making the repo public, Cloudflare changes (fourfold.doyled-it.com, Workers AI, KV, Turnstile), deploys, and merges unless the owner grants standing merge authority.

## First steps
1. Load the roadmap skill and run `sync` read-only. Register yourself with the orca-housekeeping context monitor (`orchestrator_handoff.py add fourfold <worktree-id>`).
2. Ready now: rename (ask before the GitHub rename itself), logo (show the owner a mockup of the four-square mark in the plot palette before building), and cors-spike.
3. Wrangler on this Mac is logged in as of 2026-12-14. Its OAuth login does not cover Cloudflare Access.

## Coordination
- Tell the overview orchestrator (session "Overview program kickoff") when the repo rename lands and when a release ships, so the overview collector config lists fourfold's roadmap and repo correctly. Overview reads your roadmap; it never edits it.
