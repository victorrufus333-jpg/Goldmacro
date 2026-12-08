# Task 3 deviations and evidence report

Status: Task 3 implementation and final validation complete in this working tree; Task 4 has not started.

## 1. What I found

The initial diagnosis found that the score thresholds were not the cause of the weak coverage. The unchanged rules remain BUY at score `>= 2`, SELL at score `<= -2`, minimum three usable votes, and maximum 40% missing/stale indicators. The earlier FOMC series had only three configured indicators, and PPI could lose indicators to staleness. The recent NFP event `nfp-2026-12-04` was a SELL at score `-3`, but gold rose 0.6429% on the selected hourly reaction, so it was graded LOSS.

The exact NFP miss vote pattern was `PAYEMS -1`, `UNRATE -1`, `CES0500000003 +1`, `ICSA -1`, and `JTSJOL -1`. It appeared in three earlier records (`nfp-2022-09-02`, `nfp-2023-02-03`, and `nfp-2023-06-02`) as well as the miss. Those earlier records had no usable reaction data and were UNSURE-skipped. There is therefore no honest evidence for a replacement rule or hand-tuned exception; the pattern was not added as one.

After the final official-source regeneration, the 426-record bundle contains 379 historical reconstructions and 47 upcoming records. The current signal totals are BUY 228, SELL 37, and UNSURE 161. By release type: NFP BUY 16 / SELL 27 / UNSURE 79; CPI BUY 112 / SELL 0 / UNSURE 13; PPI BUY 76 / SELL 10 / UNSURE 39; FOMC BUY 24 / SELL 0 / UNSURE 30. The explicit UNSURE reasons classify as score-neutral/below-threshold versus missing/stale as follows: NFP 77/2, CPI 12/1, PPI 37/2, FOMC 29/1.

The expanded reaction database has 103 directional hourly-60m measures, 168 directional daily-close-to-close measures, and 108 unavailable measures. By release type, directional hourly/daily N are NFP 29/7, CPI 27/98, PPI 27/88, and FOMC 20/43. The configured selection rule is hourly when hourly directional N is at least 8; therefore the selected measure is hourly_60m for all four types in this bundle. Hourly and daily results are stored separately and are never blended.

## 2. What I changed

- Extended history from 2026-01-01 to 2018-01-01 where the free sources provide usable data, with explicit unavailable states where they do not.
- Corrected the FRED release-date endpoint to `https://api.stlouisfed.org/fred/release/dates` and kept source failures visible as stale/unavailable rather than replacing prior events with guesses.
- Verified 18 configured FRED/derived inputs through the official FRED API, including DFF, DGS2, PCEPILFE, DFII10, PPIACO, DGS2-DFF, and the existing labor/inflation/energy series.
- Expanded PPI to WTI, gasoline, import prices, all-commodity PPI, CPI trend, and previous PPI trend. Expanded FOMC to the DGS2-DFF spread, CPI, core PCE, unemployment, NFP trend, SOFR, DFII10, and tone change.
- Added `data/fomc_tone_terms.json`, a versioned deterministic case-insensitive whole-word/phrase term list. Official FOMC statement retrieval and point-in-time tone-change caching are implemented without an AI model.
- Added separate `hourly_reaction` and `daily_reaction` fields, compatibility `price_reaction`, explicit measure definitions, measure summaries, and per-record UNSURE reasons.
- Added Task 3 diagnostic UI, tone source health, corrected source URLs, separate hourly/daily N display, and visible Task 3 status wording. The append-only locked-signal and track-record files were not changed.

## 3. Proof it works

The final shared bundle metadata is `bundle_run_id: task3-20261205T095451Z` and `bundle_generated_at: 2026-12-05T09:54:51Z` across calendar, history, signals, confidence, and status files.

Confidence validation after the final regeneration:

- In-sample: N=177, wins=91, losses=86, skipped=202, hit rate 51.41%, two-sided binomial p-value 0.763774.
- Walk-forward: N=177, wins=91, losses=86, skipped=202, hit rate 51.41%, two-sided binomial p-value 0.763774.
- Interpretation: “No demonstrated edge yet at this sample size.”
- Calibration: 0–10 conviction N=155, 49.68%; 10–20 N=21, 61.90%; 20–30 N=1, 100% and too few cases; higher buckets have no cases and are too few cases.

FOMC tone evidence is explicit in the generated signal and status files: terms version 1, 45 official statements, and 44 tone-change backtest points. The latest available statement used by the run was 2026-10-28; unavailable future statement pages were not guessed.

Validation passed:

- `python3 -m compileall -q scripts tests`
- `node --check site/app.js`
- All Task 2 confidence test vectors passed (`ALL_TASK2_TEST_VECTORS_PASS`).
- All 11 data JSON files parsed successfully.
- Threshold and coverage invariants passed: score 2/-2, minimum votes 3, maximum missing fraction 0.4; configured rule counts NFP 5, CPI 5, PPI 6, FOMC 8.
- Signal invariants passed: 426 total, 379 historical, 47 upcoming, and only BUY/SELL/UNSURE states.
- Reaction invariants passed: every historical record contains separate hourly and daily fields.
- Status invariants passed: FOMC tone source has 45 records; FRED release URL is the corrected singular endpoint. In the final refresh, FRED returned HTTP 400 and was correctly shown as stale while two prior events were retained.
- `python3 scripts/build_static.py` generated 25 files/directories.
- `git diff --check` passed.
- `data/locked_signals.json` and `data/track_record.json` have no diff and remain unchanged.

## 4. What is not done or not possible

This is not proof of a profitable edge. The final p-value does not demonstrate a statistically significant directional advantage. Historical FRED vintages are not a licensed real-time forecast/consensus feed, and `GC=F` is a COMEX gold-futures proxy rather than spot XAUUSD. Yahoo hourly history is limited, so many older reactions are daily or unavailable. The tone score is deterministic research evidence, not a validated causal measure; the current terms produced 44 backtest points, not a statistically established FOMC edge.

The FRED refresh was stale in the final local run because the endpoint returned HTTP 400; this is visible in `data/status.json` and is not hidden. The existing prior FRED events were preserved. GitHub Actions still needs the repository's configured `FRED_API_KEY` secret and network access at its next scheduled/manual run.

Task 4 is deliberately not started. Official post-release actual/previous data, consensus-unavailable handling, first-60-minute excursion statistics, DGS10 verification, and PWA work remain outside this checkpoint.

## 5. Deviations from the prompt

No thresholds were loosened, no hand-tuned NFP exception was added, no past locked or track-record entry was edited, and no notification service was added. The only practical limitation is source availability: free Yahoo/FRED history cannot provide a complete hourly reaction for every historical release, so the implementation preserves separate daily and unavailable states instead of inventing values. The final validation figures changed from the earlier intermediate Task 3 run because the official-source regeneration returned a slightly different deterministic reconstruction; the report uses only the final regenerated figures above.

## 6. What I need from the owner

Please review and approve Task 3. After an explicit `approved` reply, the next permitted step is Task 4 planning/implementation. Until then, Task 4 remains blocked by the requested task-by-task approval boundary.
