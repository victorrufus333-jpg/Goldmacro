# Gold Macro Signal

A free, calendar-driven research site for US macro releases that may matter to gold. Current status: **Task 4 / outcomes, reaction statistics, excursions, and offline shell in progress**. Tasks 0–3 are complete; Task 4 remains in implementation and validation. Missing or underpowered data remains UNSURE.

## What Phase 1 and Phase 2 do

The site watches four release types: NFP (Employment Situation), CPI, PPI, and FOMC. It shows the next verified release, calendar events in New York time and Lagos time, and the health of each data source. FRED remains connected for release-date data; official BLS schedules fill published future NFP, CPI, and PPI dates that FRED has not yet exposed.

If a source is missing or fails, the site says so. It does not fill gaps with sample numbers or estimated dates.

Phase 2 adds a historical reaction database for the configured release window. It uses Yahoo Finance through pinned `yfinance` and the `GC=F` COMEX gold-futures symbol as a clearly labeled free proxy, not spot XAUUSD. Hourly data is used when both sides of the 60-minute window are available; otherwise the record explicitly uses previous-trading-day close to release-day close. The measure is stored on every record and is never mixed silently.

The generated Phase 2 records are in `data/historical_reactions.json`. The source limitations and exact run results are in `DEVIATIONS_PHASE2.md`.

Phase 3 verifies and retrieves FRED indicator series with vintage dates. It calculates configured votes for NFP, CPI, PPI, and FOMC, then returns BUY, SELL, or UNSURE. BUY requires score `>= 2`, SELL requires score `<= -2`, at least three usable votes, and no more than 40% missing or stale indicators. Upcoming records are candidates before the final 60-minute lock and become locked only during that pre-release window. Historical records are reconstructions, not a licensed real-time consensus feed.

Phase 3 also records a research-only grade against the measured `GC=F` reaction. `N` counts only BUY/SELL cases with a non-flat reaction; UNSURE-skipped cases are shown separately and are not treated as losses. The generated signal file is `data/signals.json`; the Phase 3 source and scoring limitations are in `DEVIATIONS_PHASE3.md`.

Phase 4 adds **Track Record** and **Release Detail** views. Only a signal captured while `locked_pre_release` can enter `data/locked_signals.json`; existing snapshots are never rewritten. After a completed release has a usable reaction, `scripts/update_track_record.py` appends a WIN, LOSS, or UNSURE-skipped record to `data/track_record.json`. `data/chained_cases.json` keeps separate statistics for consecutive immutable records within the configured 45-day gap.

Final hardening adds the **Methodology** page and Track Record filters for all, NFP, CPI, PPI, and FOMC. The live ledger and reconstructed research archive are deliberately separate. Every generated JSON file carries a shared `bundle_generated_at` and `bundle_run_id` when produced by one workflow run.

Task 2 adds `data/confidence.json` through `scripts/build_confidence.py` and shares calculations with `scripts/build_signals.py`. Positive correlation-derived weights feed the directional score; the original unweighted integer remains as `vote_strength`. Non-positive relationships and underpowered indicators are labeled explicitly and use a neutral multiplier of 1.0. Similar cases use the same release type, same direction, and configured model-score range. The exact formula is `p=(wins+5)/(N+10)`, `edge=max(0,p-0.5)x200`, `sufficiency=min(1,N/20)`, and `conviction=edgexsufficiency`. Release Detail shows direction, conviction, hit rate, N, win measure, and the correlation table. Historical walk-forward contexts use only earlier releases for outcomes and weights. These are estimated from historical data, not guarantees.

Task 3 keeps the score thresholds unchanged and reports the actual reason for every UNSURE signal. It verifies the fixed FRED inputs, adds the FOMC DGS2-minus-DFF spread, inflation/labor/real-yield context, PPI cost and price inputs, and a deterministic versioned FOMC statement-term score when official statements are available. Hourly and daily GC=F reactions remain separate. The expanded bundle contains 379 historical and 47 upcoming records. Current directional validation is 91 wins and 86 losses from N=177, a 51.41% hit rate, p-value 0.763774: **No demonstrated edge yet at this sample size.**

Task 4 adds `data/release_outcomes.json` with official actual/previous contracts for historical BLS/Federal Reserve releases and explicit forecast-unavailable reasons. It adds `data/reaction_statistics.json` with average, median, minimum, maximum, and 25th–75th percentile typical ranges for hourly and daily measures separately. Historical records now carry a separate first-60-minute OHLC excursion object when Yahoo provides the required hourly bars; unavailable cases remain unavailable. DGS10 is verified through FRED but marked verified-but-inactive because adding nominal-rate exposure without a separately validated rationale would duplicate the active DFII10 rationale. The PWA manifest and versioned service worker use network-first JSON refreshes and label offline data as last-known rather than live.

## Owner setup from a phone

1. Open the repository on GitHub in the GitHub mobile app or your phone browser.
2. Open **Settings → Secrets and variables → Actions → New repository secret**.
3. Create a secret named `FRED_API_KEY` and paste your free FRED API key as the value. Do not put the key in a tracked file.
4. Open **Actions → Refresh macro calendar → Run workflow** once to test the refresh. The schedule then runs daily at 12:15 UTC. A separate lock-window workflow runs at four UTC times to cover the 08:30 ET BLS releases and 14:00 ET FOMC statements across daylight-saving schedules.
5. Open the deployed site and tap **Status**. A green source means the latest fetch worked. A yellow source means the last known data was kept while the source was stale. A grey source means no verified data is available yet. The **12-month coverage** card must also be green for NFP, CPI, PPI, and FOMC.

The current verified calendar contains 2027 dates for NFP 12, CPI 12, PPI 12, and FOMC 8. These counts are reported from the generated calendar; if an official schedule is not yet published in a future refresh, the site must show that it is not yet published rather than infer dates.

## Phone-editable fallback files

- `data/fomc_dates.json` is the manual FOMC fallback. Edit only verified dates from the Federal Reserve calendar. Each entry needs a `date` in `YYYY-MM-DD`, a `time_et`, a `label`, and a `source_url`.
- `data/release_config.json` holds release names, verified FRED release IDs, official BLS/Federal Reserve URLs, and release times. Do not change IDs unless you verify them through the FRED API or official FRED documentation.
- `data/calendar.json` and `data/status.json` are generated files. Do not hand-edit them to make a source look healthy.

## Local checks

```bash
python3 scripts/update_calendar.py
python3 -m pip install -r requirements.txt
python3 scripts/build_historical.py
python3 scripts/build_signals.py
python3 scripts/build_confidence.py
python3 scripts/capture_locked_signals.py
python3 scripts/update_track_record.py
python3 scripts/build_chains.py
python3 scripts/build_static.py
python3 -m http.server 3000 --directory dist
```

A missing `FRED_API_KEY` is expected on a fresh checkout. In that case the pipeline marks FRED unavailable but can still populate official BLS future schedules and the Federal Reserve calendar if those public pages are reachable. The FRED request is paginated and no longer relies on a hardcoded one-page or one-year calendar assumption. Phase 2 starts with the current calendar year because the free FRED release-date endpoint is broad and paginated; change `history.start_date` in `data/release_config.json` only when a longer window is worth the additional fetch time.

## Current phase boundary

The site is hosted on GitHub Pages at `https://victorrufus333-jpg.github.io/Goldmacro/`. GitHub Actions, not the Manus sandbox, performs automatic refreshes: the daily workflow now runs the Task 4 excursion, outcome, and statistics stages, while the lock-window workflow refreshes outcome/statistics JSON without changing append-only ledgers. The ledger starts empty until a real signal passes through the live lock window; historical reconstructions are never backfilled into it. `GC=F` remains a gold-futures proxy, not spot XAUUSD. Task 4 is in progress; no later task exists in this prompt.

## Disclaimer

Educational research tool. Not financial advice. Past win rates do not guarantee future results.
