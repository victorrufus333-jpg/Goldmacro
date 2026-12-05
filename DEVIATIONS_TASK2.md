# Gold Macro Signal — Task 2 Confidence and Conviction Report

**Current status:** Task 2 audit is in progress. Phases 1–4 and final hardening are complete. Tasks 3 and 4 are not started.

## What the audit found

The earlier Task 2 implementation calculated correlation rows but did not join `data/historical_reactions.json` into the signal records before correlation. As a result, the previous live output showed `N=0` for every indicator. It also used a blended weighted-vote confidence formula rather than the required exact conviction formula, and its correlation weights affected only the displayed evidence rather than the directional score.

## What is now corrected

- `scripts/confidence_core.py` is the shared deterministic calculation layer for Spearman rank correlation, p-values, indicator treatment, directional weighting, and the exact confidence formula.
- `scripts/build_signals.py` uses correlation-derived directional multipliers before applying the unchanged BUY/SELL thresholds. The previous unweighted integer is retained as `vote_strength`.
- Positive validated relationships receive a positive correlation weight. A validated but non-positive relationship is explicitly labeled `no_demonstrated_positive_relationship` and uses a zero correlation weight with neutral multiplier `1.0`. Underpowered rows are labeled `unvalidated` and also use the documented neutral default multiplier `1.0`.
- `scripts/build_confidence.py` joins each historical signal to its official generated GC=F reaction before calculating correlations.
- Similar cases are restricted to the same release type, same BUY/SELL direction, and model score within the configured score range.
- The exact formula is now emitted for every signal, including UNSURE:
  - `p = (wins + 5) / (N + 10)`
  - `edge = max(0, p - 0.5) x 200`
  - `sufficiency = min(1, N / 20)`
  - `conviction = edge x sufficiency`
- Release Detail now shows direction, conviction, hit rate, N, win measure, and the full per-release correlation table.
- Track Record and Methodology show the walk-forward hit rate, N, binomial p-value versus 50%, and the plain-language chance conclusion.
- Calibration is emitted in 0–10 conviction buckets with `too_few_cases` labels when N is below the configured minimum.

## Current live evidence

The corrected bundle generated 42 historical reconstructions and 47 upcoming candidates, with 89 confidence contexts. It contains 17 correlation rows. All 17 have enough observations for a measured sample; positive rows receive positive weights, while non-positive rows remain visibly labeled and receive zero correlation weight.

The current directional validation is:

- In-sample: N 23, wins 8, losses 15, hit rate 34.78%, binomial p-value 0.21004.
- Walk-forward out-of-sample: N 23, wins 8, losses 15, hit rate 34.78%, binomial p-value 0.21004.
- Both summaries are identical because the same historical BUY/SELL grades and eligibility set produce the same aggregate outcomes. The underlying contexts are not identical: 17 historical records have different in-sample versus walk-forward case/weight contexts. Walk-forward uses only releases strictly earlier than each release for both similar cases and correlation weights.
- Plain-language result: **No demonstrated edge yet at this sample size.**

Current signal counts are BUY 33, SELL 3, and UNSURE 53. These counts result from the existing thresholds and the corrected weighted score; no threshold was loosened.

## Test vectors

`tests/test_confidence_engine.py` passes all required vectors:

- wins=15, N=20: p=66.67%, conviction=33.33%.
- wins=6, N=8: p=61.11%, conviction=8.89%.
- wins=3, N=5: p=53.33%, conviction=1.67%, an underpowered near-zero conviction result.

## Automation and hosting

The daily GitHub Action and lock-window Action run the signal and confidence pipeline. The generated files carry one shared bundle timestamp and run ID. The confirmed public host is `https://victorrufus333-jpg.github.io/Goldmacro/`.

## Limitations and deviations

Spearman p-values use a deterministic large-sample normal approximation because no scientific Python dependency is installed; they are not exact permutation p-values. The sample remains small and regime-sensitive. FRED vintages are not a licensed real-time consensus feed. Gold is measured with the free `GC=F` COMEX futures front-month proxy, not spot XAUUSD. **Estimated from historical data. Not a guarantee.** The immutable public ledger remains separate and is not backfilled with reconstructed history.
