#!/usr/bin/env python3
"""Shared deterministic calculations for Task 2 confidence and signal weighting."""
from __future__ import annotations

import math
from typing import Any


def numeric(value: Any) -> float | None:
    try:
        result = float(value)
    except (TypeError, ValueError):
        return None
    return result if math.isfinite(result) else None


def rank(values: list[float]) -> list[float]:
    order = sorted(range(len(values)), key=lambda index: values[index])
    ranks = [0.0] * len(values)
    cursor = 0
    while cursor < len(order):
        end = cursor + 1
        while end < len(order) and values[order[end]] == values[order[cursor]]:
            end += 1
        average = (cursor + 1 + end) / 2.0
        for position in range(cursor, end):
            ranks[order[position]] = average
        cursor = end
    return ranks


def pearson(xs: list[float], ys: list[float]) -> float | None:
    if len(xs) != len(ys) or len(xs) < 3:
        return None
    x_mean = sum(xs) / len(xs)
    y_mean = sum(ys) / len(ys)
    numerator = sum((x - x_mean) * (y - y_mean) for x, y in zip(xs, ys))
    x_var = sum((x - x_mean) ** 2 for x in xs)
    y_var = sum((y - y_mean) ** 2 for y in ys)
    denominator = math.sqrt(x_var * y_var)
    return numerator / denominator if denominator else 0.0


def spearman_p_value(rho: float | None, n: int) -> float | None:
    if rho is None or n < 5:
        return None
    if abs(rho) >= 1:
        return 0.0
    t = abs(rho) * math.sqrt((n - 2) / max(1e-12, 1 - rho * rho))
    return min(1.0, math.erfc(t / math.sqrt(2.0)))


def event_features(record: dict, rule_map: dict[tuple[str, str], dict]) -> dict[str, dict]:
    features: dict[str, dict] = {}
    release_type = str(record.get("release_type", ""))
    for item in record.get("leading_indicators", []) or []:
        if not isinstance(item, dict) or not item.get("series_id"):
            continue
        series_id = str(item["series_id"])
        rule = rule_map.get((release_type, series_id), item)
        delta = numeric(item.get("delta"))
        vote = item.get("vote") if isinstance(item.get("vote"), int) else None
        features[series_id] = {"delta": delta, "vote": vote, "buy_when": rule.get("buy_when", item.get("buy_when"))}
    return features


def outcome_return(record: dict) -> float | None:
    reaction = record.get("price_reaction") if isinstance(record.get("price_reaction"), dict) else {}
    return numeric(reaction.get("return_pct"))


def directional_grade(record: dict) -> str | None:
    grade = record.get("grade")
    return grade if grade in {"WIN", "LOSS"} else None


def reliability(records: list[dict], release_type: str, series_id: str, rule: dict, rule_map: dict[tuple[str, str], dict], minimum_n: int = 5) -> dict:
    xs: list[float] = []
    ys: list[float] = []
    for record in records:
        if record.get("release_type") != release_type:
            continue
        feature = event_features(record, rule_map).get(series_id, {})
        value = feature.get("delta")
        outcome = outcome_return(record)
        if value is None or outcome is None:
            continue
        if rule.get("buy_when") == "negative":
            value = -value
        xs.append(value)
        ys.append(outcome)
    rho = pearson(rank(xs), rank(ys)) if len(xs) >= 3 else None
    n = len(xs)
    p_value = spearman_p_value(rho, n)
    validated = n >= minimum_n and rho is not None
    positive_relationship = validated and rho > 0
    # Underpowered indicators use the documented neutral/default multiplier 1.0.
    correlation_weight = max(0.0, float(rho or 0.0)) if validated else 0.0
    directional_multiplier = 1.0 + correlation_weight
    return {
        "release_type": release_type,
        "series_id": series_id,
        "label": rule.get("label", series_id),
        "N": n,
        "spearman_rho": round(rho, 6) if rho is not None else None,
        "p_value": round(p_value, 6) if p_value is not None else None,
        "weight_raw": round(correlation_weight, 6),
        "directional_multiplier": round(directional_multiplier, 6),
        "status": "validated" if positive_relationship else "no_demonstrated_positive_relationship" if validated else "unvalidated",
        "treatment": "positive correlation weight applied to directional score" if positive_relationship else "validated sample but no positive relationship; zero correlation weight and neutral multiplier 1.0 used" if validated else "unvalidated; neutral default multiplier 1.0 used",
        "note": "Spearman correlation uses the configured signed indicator delta and the same GC=F reaction measure used for grading. p_value is a deterministic normal approximation.",
    }


def reliability_rows(records: list[dict], release_type: str, rules: list[dict], rule_map: dict[tuple[str, str], dict], minimum_n: int) -> list[dict]:
    return [reliability(records, release_type, rule["series_id"], rule, rule_map, minimum_n) for rule in rules]


def directional_score(record: dict, weights: dict[str, dict]) -> tuple[float, int]:
    vote_strength = 0
    weighted_score = 0.0
    for item in record.get("leading_indicators", []) or []:
        vote = item.get("vote") if isinstance(item.get("vote"), int) else None
        if vote not in {-1, 0, 1}:
            continue
        vote_strength += vote
        weighted_score += vote * float(weights.get(str(item.get("series_id")), {}).get("directional_multiplier", 1.0))
    return weighted_score, vote_strength


def exact_confidence(wins: int, n: int) -> dict[str, float]:
    p = (wins + 5) / (n + 10)
    edge = max(0.0, p - 0.5) * 200.0
    sufficiency = min(1.0, n / 20.0)
    conviction = edge * sufficiency
    return {"hit_rate_pct": p * 100.0, "edge_pct": edge, "sufficiency": sufficiency, "conviction_pct": conviction}


def score_within_range(candidate_score: float | int | None, current_score: float | int | None, score_range: float) -> bool:
    a = numeric(candidate_score)
    b = numeric(current_score)
    return a is not None and b is not None and abs(a - b) <= score_range
