# Task 4 deviations and evidence report

Status: Task 4 implementation and validation are complete in this working tree. No later task has been started.

## 1. What I found

The existing Task 3 data model had historical signals and separate hourly/daily close reactions, but it did not yet expose official actual/previous outcome contracts, forecast-unavailable reasons, aggregate reaction statistics, first-60-minute OHLC excursions, or an offline-safe PWA shell. DGS10 was verified through the official FRED API, with title “Market Yield on U.S. Treasury Securities at 10-Year Constant Maturity,” daily frequency, percent units, and observations through 2026-12-04. It was not activated because the active Task 3 DFII10 real-yield rationale already covers the documented gold/rates role; adding nominal DGS10 without a separate validated rationale would duplicate rate exposure.

The final Task 4 bundle contains 426 release outcome contracts: 110 NFP, 112 CPI, 112 PPI, and 54 FOMC. Historical official actual and previous values are available for 110 NFP, 112 CPI, 112 PPI, and 44 FOMC records, with one additional historical FOMC record having an actual statement but no earlier statement in the configured set. Upcoming records remain explicitly unavailable. Forecast is unavailable for every record because no free official consensus source is configured; no forecast was fabricated.

The historical database contains 379 records. Separate first-60-minute OHLC excursions are available for 102 records and explicitly unavailable for 277 because the required hourly bars were not available. Close-to-close reaction measures remain separate and are never called spike statistics.

## 2. What I changed

`data/release_outcomes.json` now stores a per-release contract containing actual, previous, forecast, units, source URL, retrieval time, release timestamp, and revision/vintage metadata. BLS contracts use official BLS Public Data API series for NFP, CPI, and PPI. FOMC contracts refer to official Federal Reserve statement artifacts. Forecasts carry an explicit unavailable reason.

`data/reaction_statistics.json` now reports N, average, median, minimum, maximum, and the typical range defined as the 25th–75th percentile for hourly and daily measures separately by release type. The source manifest identifies Yahoo Finance via yfinance, symbol GC=F, interval, generated time, and limits.

`build_historical.py` and `build_excursions.py` now preserve hourly OHLC and calculate a separate first-60-minute object with the pre-release reference price/time, highest high/time, lowest low/time, upward excursion, downward excursion, and high-low range. Missing OHLC remains null.

`data/release_config.json` contains the verified DGS10 catalog entry with `verified_but_inactive` status and the documented inactive reason. `data/status.json` exposes the DGS10 verification, official outcome contracts, and reaction statistics as separate Task 4 sources.

The frontend now loads the new JSON files, shows actual/previous/forecast on Release Detail, shows first-60-minute excursion fields or an explicit unavailable message, adds reaction statistics to Methodology, and identifies Task 4 in the status notice. The PWA manifest uses `/Goldmacro/` as both scope base and start path. The versioned service worker caches the app shell and uses network-first JSON fetching with cached fallback. The offline banner states that cached data is last-known and not live, including the generated bundle timestamp.

The daily workflow now runs the Task 4 excursion, outcome, and statistics stages and commits their generated JSON. The lock-window workflow refreshes Task 4 outcome/statistics JSON while preserving the append-only ledgers.

## 3. Proof it works

Raw generation results:

```text
build_excursions.py
records: 379
excursions_available: 102
excursions_unavailable: 277

build_task4.py
outcomes: 426
statistics_types: cpi, fomc, nfp, ppi
```

Validation passed:

- Python compilation for all scripts and tests.
- Node syntax checks for `site/app.js` and `site/sw.js`.
- All Task 2 confidence test vectors passed: `ALL_TASK2_TEST_VECTORS_PASS`.
- All data JSON files parsed successfully.
- Threshold invariants remained BUY `>=2`, SELL `<=-2`, minimum votes `3`, maximum missing fraction `0.4`.
- All release types still have at least four configured active indicators.
- DGS10 is present as `verified_but_inactive` and is not part of active signal rules.
- Every historical record has a `first_60m_excursion` field; the measure is either `first_60m_excursion` or explicit null.
- Every outcome has actual, previous, and forecast fields; all forecast states are explicitly unavailable.
- Reaction statistics contain hourly and daily measures for NFP, CPI, PPI, and FOMC with the required summary fields.
- PWA manifest has start URL `/Goldmacro/?view=home`, scope `/Goldmacro/`, standalone display, and 192px/512px icons.
- Static build produced 32 files/directories.
- Local HTTP smoke test returned HTTP 200 for the site, manifest, service worker, both Task 4 JSON files, and both icons.
- `git diff --check` passed.
- `data/locked_signals.json` and `data/track_record.json` remain unchanged.

The local HTTP smoke test returned:

```text
/                                      200 text/html
/manifest.webmanifest                  200 application/manifest+json
/sw.js                                 200 text/javascript
/data/release_outcomes.json            200 application/json
/data/reaction_statistics.json         200 application/json
/assets/icon-192.png                   200 image/png
/assets/icon-512.png                   200 image/png
```

## 4. What is not done or not possible

The free official sources do not provide a consensus forecast feed for these releases, so forecast remains unavailable rather than estimated. BLS actual/previous values are official API observations and include retrieval/revision metadata; they are not presented as an unchanging point-in-time market consensus.

Yahoo hourly history remains limited to approximately 730 days. Therefore most older records cannot have a first-60-minute OHLC excursion, and those records remain unavailable. GC=F is still a COMEX gold-futures proxy, not spot XAUUSD.

The sandbox verified PWA files, paths, caching logic, and HTTP delivery, but it did not perform a real Android install/reload interaction. Phone installation and offline reload should be tested by opening the live GitHub Pages site in the owner’s browser and using “Add to Home screen.”

No new signal rule or threshold was introduced. DGS10 is verified but inactive and receives no weight.

## 5. Deviations from the prompt

No prompt-required data was invented. The only unavoidable limitation is that a free official consensus forecast source was unavailable, so every forecast is marked unavailable with a reason. The PWA install/reload behavior could not be physically exercised on the owner’s Android device from this sandbox; the static assets, service worker, scope, cache strategy, and offline labeling were tested structurally and through HTTP.

The public append-only ledger remains separate and untouched. Historical reconstruction data is not backfilled into locked signals or track record.

## 6. What I need from the owner

Please open the live GitHub Pages site on the phone, optionally use the browser menu to choose “Add to Home screen,” then briefly turn off the network and reload once to confirm that the banner says the data is last-known and not live. After that review, reply `approved` if Task 4 should be accepted. There is no later task in the current prompt.
