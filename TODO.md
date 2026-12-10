# Gold Macro Signal — Task 4 / Outcomes + Offline Shell

Current status: Phases 1–4 and final hardening plus Tasks 2 and 3 are complete; Task 4 implementation and final validation are in progress.

## Phase 1 — Repository setup and calendar health

### Static project shell and phone-first navigation
- [x] The site is mobile-first, fast, readable on a small phone screen, and dark theme by default.
- [x] The Phase 1 site provides Home, Calendar, and Status views; later Release detail, Track Record, and Methodology views remain marked unavailable until later phases.
- [x] All times displayed by the calendar are shown in both WAT (Africa/Lagos) and ET (New York).
- [x] Every page carries: “Educational research tool. Not financial advice. Past win rates do not guarantee future results.”

### Release configuration and verified sources
- [x] The system defines NFP, CPI, PPI, and FOMC in one shared configuration file so adding a release does not require changing pipeline code.
- [x] The primary source for BLS release dates is the FRED API release-dates endpoint, using the free API key stored as the GitHub secret `FRED_API_KEY`.
- [x] The verified FRED release IDs used in Phase 1 are Employment Situation 50, Consumer Price Index 10, and Producer Price Index 46, supported by the official FRED release list documentation.
- [x] Standard release times are NFP, CPI, and PPI at 8:30 AM ET, and FOMC statement at 2:00 PM ET.
- [x] FOMC dates are parsed from the Federal Reserve published meeting calendar; if parsing fails, the system falls back to `data/fomc_dates.json` and flags the fallback on Status.

### Refresh automation and data honesty
- [x] A daily GitHub Action refreshes the calendar, and a manual workflow dispatch is available.
- [x] The refresh pipeline commits updated JSON back to the repository only when files change.
- [x] If a source fails, old source-specific data is kept and marked stale; empty results are not published.
- [x] No invented, estimated, placeholder, or sample values are presented as real data.
- [x] Every calendar source record exposes source URL/name and last-checked or source-updated metadata.

### Phase boundary and reporting
- [x] Signal generation, indicator votes, historical win rate, backtesting, locking, grading, track record, and chaining are not implemented in Phase 1 and are labeled as unavailable rather than simulated.
- [x] Phase 1 includes a phone-friendly README explaining how to add `FRED_API_KEY`, edit manual files, and check Status.
- [x] A Phase 1 Deviations report records what worked, failed, and remains unavailable.

## Phase 2 and later — intentionally open

- [x] Historical gold reaction database for all four releases through one configurable pipeline driven by `data/release_config.json`; adding a release must not require a code-path fork.
- [x] Each historical record stores release date, leading-indicator placeholder state, model-score placeholder state, and what gold did afterward without inventing unavailable values.
- [x] Gold reaction uses free Yahoo Finance data with the source, symbol, retrieval time, interval, adjustment basis, and history limitations recorded.
- [x] Primary reaction is the move from the last price before release to the price 60 minutes later when hourly data is available; otherwise the record explicitly uses daily close-to-close on release day as the fallback, without mixing measures silently.
- [x] The Phase 2 Status page shows history-source health and the reaction database state.
- [x] Indicator votes use verified FRED series with source metadata, observation dates, vintage cutoff dates, configured lookbacks, thresholds, and no forward-filling.
- [x] The shared signal engine returns BUY only at the configured positive threshold, SELL only at the configured negative threshold, and UNSURE for missing, stale, conflicting, or underpowered data.
- [x] Historical records receive a model score, leading-indicator vote details, signal state, sample size `N` inputs, and a clear revised-data/consensus limitation; no point-in-time claim is made without a vintage.
- [x] Upcoming events expose a candidate signal before the lock, lock the signal during the final 60 minutes before release, and stop updating it after release.
- [x] Historical grading, win rate, and `N` are joined to the reaction labels; UNSURE-skipped cases are not counted as losses.
- [ ] Methodology page, release-detail archive filters, and production deployment/publish integration.
- [x] Release chaining with separate chained-case win rates.

## Phase 4 — public ledger and release detail

- [x] Release Detail is available for calendar and signal records and shows the signal state, score, vintage cutoff, indicator evidence, reaction, and historical N/win-rate context.
- [x] Only a live `locked_pre_release` snapshot is eligible for the public append-only ledger; historical reconstructions are excluded.
- [x] Existing locked snapshots and track-record entries are never rewritten; new entries are appended only after a post-release reaction is available.
- [x] Automatic post-release grading records WIN, LOSS, or UNSURE-skipped and excludes skipped cases from directional N.
- [x] Consecutive immutable records within 45 days are calculated separately as chained cases with their own N and win rate.
- [x] The phone-triggerable GitHub workflows refresh daily data and run dedicated lock-window captures across New York daylight-saving schedules.

## Final hardening

- [x] Methodology page documents calendar timing, vote thresholds, UNSURE rules, lock behavior, reaction measurement, N, win rate, and source limitations.
- [x] Track Record filters distinguish all, NFP, CPI, PPI, and FOMC and separate immutable live records from reconstructed research records.
- [x] Static route manifest includes Home, Calendar, Track Record, Release Detail, Methodology, and Status.
- [x] Connect the canonical repository to a user-owned GitHub Pages, Netlify, or Cloudflare Pages destination and confirm the production URL.

## Task 2 — confidence and conviction analytics

- [x] Calculate per-release, per-indicator Spearman reliability after joining the existing post-release gold reaction, with sample N, p-value, weight, and explicit treatment status.
- [x] Feed positive measured correlation weights into the directional score while preserving the original unweighted integer as `vote_strength`; keep the configured thresholds unchanged.
- [x] Apply the exact p/edge/sufficiency/conviction formula to same-type, same-direction, score-window cases; expose direction, hit rate, conviction, N, and measure on every signal.
- [x] Enforce point-in-time walk-forward cases and correlation weights; report in-sample and walk-forward validation separately with binomial p-values.
- [x] Report 0–10 conviction calibration buckets with `too_few_cases` labels and explicit GC=F/FRED/sample-size limitations.
- [x] Add automated Task 2 test vectors and show their raw output in the Task 2 report.
- [x] Run Task 2 from both the daily refresh workflow and the lock-window workflow, include generated confidence data in the static build, and show confidence-engine health on Status.

## Task 3 — FOMC and PPI signal diagnosis and indicator coverage

- [x] Diagnose every UNSURE reason by release type before changing any thresholds; current score, vote, and missing-data thresholds remain unchanged.
- [x] Verify the fixed FRED indicator coverage and document the deterministic FOMC statement-tone method in `data/fomc_tone_terms.json`.
- [x] Add separate daily history where the primary hourly measure is underpowered, without blending measures; display both measure counts.
- [x] Add the verified FOMC expectations, inflation, labor, real-yield, PPI cost, import-price, commodity-price, and prior-PPI inputs to the shared engine.
- [x] Retain and report the 2026-12-04 NFP SELL miss; its exact vote pattern recurred four times, but three earlier matches had no usable reaction and therefore provide no demonstrated replacement rule.

## Task 4 — additional features

- [x] Add official actual/previous data and honest forecast-unavailable states; forecasts remain unavailable unless explicitly supplied as manual data.
- [x] Add separate hourly/daily gold reaction statistics and first-60-minute OHLC excursions; unavailable hourly bars remain explicit.
- [x] Verify DGS10 through the FRED API and mark it verified-but-inactive because the active DFII10 rationale is already present and no separate validated rationale was established.
- [x] Add a base-path-safe PWA manifest, versioned service worker, offline banner, and network-first JSON/last-known behavior.
- [ ] Complete final Task 4 validation, live deployment verification, and the six-part deviations report before declaring Task 4 complete.
