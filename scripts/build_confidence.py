#!/usr/bin/env python3
"""Build deterministic Task 2 confidence, conviction, and correlation analytics."""
from __future__ import annotations

import json
import math
from datetime import datetime, timezone
from pathlib import Path

from bundle_meta import add_bundle_metadata, bundle_metadata
from confidence_core import (
    directional_score,
    directional_grade,
    event_features,
    exact_confidence,
    numeric,
    reliability,
    reliability_rows,
    score_within_range,
)
from update_calendar import read_json, write_json_atomic

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
CONFIG_PATH = DATA / "release_config.json"
SIGNALS_PATH = DATA / "signals.json"
HISTORY_PATH = DATA / "historical_reactions.json"
CONFIDENCE_PATH = DATA / "confidence.json"
STATUS_PATH = DATA / "status.json"


def series_rule_map(config: dict) -> dict[tuple[str, str], dict]:
    return {
        (release_type, rule["series_id"]): rule
        for release_type, rules in config["signal_engine"]["rules"].items()
        for rule in rules
    }


def prior_records(records: list[dict], current: dict, chronological_only: bool) -> list[dict]:
    current_date = str(current.get("release_date", ""))
    if chronological_only:
        return [item for item in records if str(item.get("release_date", "")) < current_date]
    return [item for item in records if item.get("event_id") != current.get("event_id")]


def similar_cases(record: dict, training: list[dict], rule_map: dict[tuple[str, str], dict], settings: dict) -> list[dict]:
    direction = record.get("signal")
    if direction not in {"BUY", "SELL"}:
        return []
    release_type = record.get("release_type")
    current_score = record.get("model_score")
    score_range = float(settings["similar_case_score_range"])
    selected = []
    for candidate in training:
        if candidate.get("release_type") != release_type or candidate.get("signal") != direction:
            continue
        if not score_within_range(candidate.get("model_score"), current_score, score_range):
            continue
        if directional_grade(candidate):
            selected.append(candidate)
    selected.sort(key=lambda item: (str(item.get("release_date", "")), str(item.get("event_id", ""))))
    return selected[: int(settings["similar_case_top_k"])]


def confidence_for(record: dict, training: list[dict], rule_map: dict[tuple[str, str], dict], config: dict, *, walk_forward: bool) -> dict:
    release_type = str(record.get("release_type", ""))
    settings = config["confidence"]
    rules = config["signal_engine"]["rules"].get(release_type, [])
    training_type = [item for item in training if item.get("release_type") == release_type]
    reliability_table = reliability_rows(training_type, release_type, rules, rule_map, int(settings["minimum_reliability_N"]))
    weights = {item["series_id"]: item for item in reliability_table}
    weighted_score, vote_strength = directional_score(record, weights)
    candidates = similar_cases(record, prior_records(training_type, record, walk_forward), rule_map, settings)
    wins = sum(directional_grade(item) == "WIN" for item in candidates)
    losses = sum(directional_grade(item) == "LOSS" for item in candidates)
    similar_n = wins + losses
    formula = exact_confidence(wins, similar_n)
    measure_counts = {}
    for item in candidates:
        measure = (item.get("price_reaction") or {}).get("measure")
        if measure:
            measure_counts[measure] = measure_counts.get(measure, 0) + 1
    win_measure = max(measure_counts, key=measure_counts.get) if measure_counts else "hourly_60m"
    min_prior = int(settings["walk_forward"]["minimum_prior_cases"])
    return {
        "direction": record.get("signal", "UNSURE"),
        "confidence_pct": round(formula["hit_rate_pct"], 2),
        "conviction_pct": round(formula["conviction_pct"], 2),
        "hit_rate_pct": round(formula["hit_rate_pct"], 2),
        "edge_pct": round(formula["edge_pct"], 2),
        "sufficiency": round(formula["sufficiency"], 4),
        "confidence_label": "historical hit rate; not a probability guarantee" if record.get("signal") in {"BUY", "SELL"} else "UNSURE; no directional case set",
        "walk_forward": walk_forward,
        "walk_forward_eligible": len(training_type) >= min_prior,
        "prior_case_N": len(training_type),
        "similar_case_N": similar_n,
        "similar_case_candidates": len(candidates),
        "similar_hit_rate_shrunk": round(formula["hit_rate_pct"], 2),
        "similar_wins": wins,
        "similar_losses": losses,
        "win_measure": win_measure,
        "weighted_directional_score": round(weighted_score, 6),
        "vote_strength": vote_strength,
        "reliability": reliability_table,
        "similar_cases": [{"event_id": item.get("event_id"), "release_date": item.get("release_date"), "signal": item.get("signal"), "model_score": item.get("model_score"), "grade": item.get("grade"), "measure": (item.get("price_reaction") or {}).get("measure")} for item in candidates],
        "method": "p=(wins+5)/(N+10); edge=max(0,p-0.5)*200; conviction=edge*min(1,N/20). Similar cases are same release type, same BUY/SELL direction, and within the configured model-score range.",
    }


def binomial_two_sided_p_value(wins: int, n: int) -> float | None:
    if n <= 0:
        return None
    probabilities = [math.comb(n, k) / (2 ** n) for k in range(n + 1)]
    observed = probabilities[wins]
    return round(min(1.0, sum(value for value in probabilities if value <= observed + 1e-15)), 6)


def validation_summary(records: list[dict], contexts: dict[str, dict], *, walk_forward: bool) -> dict:
    eligible = [record for record in records if contexts.get(str(record.get("event_id")), {}).get("walk_forward") == walk_forward and contexts.get(str(record.get("event_id")), {}).get("walk_forward_eligible")]
    directional = [record for record in eligible if record.get("signal") in {"BUY", "SELL"} and directional_grade(record)]
    wins = sum(directional_grade(record) == "WIN" for record in directional)
    losses = sum(directional_grade(record) == "LOSS" for record in directional)
    n = wins + losses
    p_value = binomial_two_sided_p_value(wins, n)
    return {"N": n, "wins": wins, "losses": losses, "skipped": len(eligible) - len(directional), "win_rate": round(wins / n * 100, 2) if n else None, "binomial_p_value_vs_50": p_value, "chance_interpretation": "No demonstrated edge yet at this sample size." if p_value is None or p_value > 0.05 else "Directional result differs from 50% in this sample; this is not a guarantee.", "eligible_records": len(eligible), "definition": "Directional records with sufficient prior history; UNSURE and non-directional reactions remain excluded from N."}


def calibration(records: list[dict], contexts: dict[str, dict], minimum_cases: int) -> list[dict]:
    output = []
    for low in range(0, 100, 10):
        high = low + 10
        selected = [record for record in records if low <= float(contexts.get(str(record.get("event_id")), {}).get("conviction_pct", 0)) < high and directional_grade(record)]
        wins = sum(directional_grade(record) == "WIN" for record in selected)
        n = len(selected)
        output.append({"bucket": f"{low}-{high}", "N": n, "wins": wins, "losses": n - wins, "observed_hit_rate_pct": round(wins / n * 100, 2) if n else None, "status": "too_few_cases" if n < minimum_cases else "measured"})
    selected = [record for record in records if float(contexts.get(str(record.get("event_id")), {}).get("conviction_pct", 0)) >= 100 and directional_grade(record)]
    wins = sum(directional_grade(record) == "WIN" for record in selected)
    n = len(selected)
    output.append({"bucket": "100", "N": n, "wins": wins, "losses": n - wins, "observed_hit_rate_pct": round(wins / n * 100, 2) if n else None, "status": "too_few_cases" if n < minimum_cases else "measured"})
    return output


def measure_summary(records: list[dict]) -> dict[str, dict]:
    output: dict[str, dict] = {}
    for release_type in sorted({str(item.get("release_type")) for item in records}):
        items = [item for item in records if item.get("release_type") == release_type]
        hourly = [item for item in items if (item.get("hourly_reaction") or {}).get("direction") in {"up", "down"}]
        daily = [item for item in items if (item.get("daily_reaction") or {}).get("direction") in {"up", "down"}]
        output[release_type] = {
            "hourly_N": len(hourly),
            "daily_N": len(daily),
            "selected_measure": "hourly_60m" if len(hourly) >= 8 else "daily_close_to_close",
            "selection_rule": "Use hourly_60m when its directional N is at least 8; otherwise use daily_close_to_close.",
        }
    return output


def main() -> int:
    config = read_json(CONFIG_PATH, {})
    signals = read_json(SIGNALS_PATH, {})
    history = read_json(HISTORY_PATH, {})
    if not isinstance(config, dict) or not isinstance(signals, dict) or not isinstance(history, dict):
        print("Task 2 inputs are missing or invalid", flush=True)
        return 1
    history_by_id = {str(item.get("event_id")): item for item in history.get("records", []) if isinstance(item, dict)}
    historical = []
    for item in signals.get("records", []):
        if not isinstance(item, dict) or item.get("mode") != "historical_reconstruction":
            continue
        reaction_record = history_by_id.get(str(item.get("event_id")), {})
        win_measure = item.get("win_measure") or "hourly_60m"
        selected_reaction = reaction_record.get("price_reaction") if win_measure == "hourly_60m" else reaction_record.get("daily_reaction")
        historical.append({**item, "price_reaction": selected_reaction, "win_measure": win_measure, "grade": reaction_record.get("grade", item.get("grade"))})
    upcoming = [item for item in signals.get("records", []) if isinstance(item, dict) and item.get("mode") == "live_candidate"]
    rule_map = series_rule_map(config)
    measure_counts = measure_summary([history_by_id[key] for key in history_by_id])
    generated_at = datetime.now(timezone.utc).isoformat()
    bundle = {key: signals.get(key) for key in ("bundle_generated_at", "bundle_run_id") if signals.get(key)} or bundle_metadata()
    contexts: dict[str, dict] = {}
    in_sample_contexts: dict[str, dict] = {}
    for record in sorted(historical, key=lambda item: str(item.get("release_date", ""))):
        key = str(record.get("event_id"))
        contexts[key] = confidence_for(record, historical, rule_map, config, walk_forward=True)
        in_sample_contexts[key] = confidence_for(record, historical, rule_map, config, walk_forward=False)
    for record in upcoming:
        contexts[str(record.get("event_id"))] = confidence_for(record, historical, rule_map, config, walk_forward=False)

    updated_signals = dict(signals)
    updated_signals["generated_at"] = generated_at
    updated_signals.update(bundle)
    updated_signals["confidence_version"] = config["confidence"]["version"]
    updated_signals["records"] = [{**record, "confidence": contexts[str(record.get("event_id"))], "correlation_weights": contexts[str(record.get("event_id"))].get("reliability", [])} if str(record.get("event_id")) in contexts else record for record in signals.get("records", [])]
    write_json_atomic(SIGNALS_PATH, updated_signals)

    updated_history = dict(history)
    updated_history["generated_at"] = generated_at
    updated_history.update(bundle)
    updated_history["confidence_version"] = config["confidence"]["version"]
    updated_history["records"] = [{**record, "confidence": contexts[str(record.get("event_id"))]} if str(record.get("event_id")) in contexts else record for record in history.get("records", [])]
    write_json_atomic(HISTORY_PATH, updated_history)

    reliability_table = []
    for release_type, rules in sorted(config["signal_engine"]["rules"].items()):
        reliability_table.extend(reliability_rows(historical, release_type, rules, rule_map, int(config["confidence"]["minimum_reliability_N"])))
    confidence_output = add_bundle_metadata({
        "schema_version": 2,
        "generated_at": generated_at,
        "method": "Point-in-time correlation research and exact Beta-smoothed conviction formula using the same GC=F reaction measure as grading.",
        "formula": {"p": "(wins + 5) / (N + 10)", "edge": "max(0, p - 0.5) x 200", "sufficiency": "min(1, N / 20)", "conviction": "edge x sufficiency", "similar_cases": "same release type, same BUY/SELL direction, model score within configured range"},
        "limitations": [config["confidence"]["p_value_note"], "GC=F is a COMEX futures proxy, not spot XAUUSD.", "Estimated from historical data. Not a guarantee.", "Underpowered indicators are unvalidated and use neutral default multiplier 1.0."],
        "indicator_reliability": reliability_table,
        "measure_summary": measure_counts,
        "validation": {"in_sample": validation_summary(historical, in_sample_contexts, walk_forward=False), "walk_forward_out_of_sample": validation_summary(historical, contexts, walk_forward=True), "walk_forward_method": "For each historical release, only strictly earlier same-type releases supply similar-case outcomes and correlation weights. In-sample uses the full historical set excluding the current event for comparison.", "comparison_note": "Aggregate results can match when the same directional grades and eligibility set produce the same wins and losses, even when individual contexts differ.", "calibration": calibration(historical, contexts, int(config["confidence"]["calibration_min_cases"]))},
        "records": contexts,
    }, bundle)
    write_json_atomic(CONFIDENCE_PATH, confidence_output)

    status = read_json(STATUS_PATH, {})
    prior_sources = status.get("sources") if isinstance(status, dict) else {}
    sources = dict(prior_sources) if isinstance(prior_sources, dict) else {}
    sources["confidence_engine"] = {"name": "Confidence and conviction engine", "url": "data/confidence.json", "state": "ok" if contexts else "unavailable", "last_checked": generated_at, "records": len(contexts), "detail": f"Built confidence contexts for {len(contexts)} signals with correlation weights, exact conviction, binomial validation, and calibration outputs.", "mode": "task3"}
    write_json_atomic(STATUS_PATH, add_bundle_metadata({"schema_version": 1, "generated_at": generated_at, "sources": sources}, bundle))
    print(json.dumps({"generated_at": generated_at, "historical": len(historical), "upcoming": len(upcoming), "contexts": len(contexts), "in_sample": confidence_output["validation"]["in_sample"], "walk_forward": confidence_output["validation"]["walk_forward_out_of_sample"]}, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
