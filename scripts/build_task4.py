#!/usr/bin/env python3
"""Build Task 4 release outcomes and separate GC=F reaction statistics."""
from __future__ import annotations

import json
import os
import urllib.parse
import urllib.request
from calendar import monthrange
from datetime import date, datetime, timezone
from pathlib import Path
from statistics import median

from bundle_meta import add_bundle_metadata, bundle_metadata
from update_calendar import read_json, write_json_atomic

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
CONFIG_PATH = DATA / "release_config.json"
CALENDAR_PATH = DATA / "calendar.json"
HISTORY_PATH = DATA / "historical_reactions.json"
SIGNALS_PATH = DATA / "signals.json"
OUTCOMES_PATH = DATA / "release_outcomes.json"
STATS_PATH = DATA / "reaction_statistics.json"
STATUS_PATH = DATA / "status.json"
BLS_API = "https://api.bls.gov/publicAPI/v2/timeseries/data/"

BLS_SERIES = {
    "nfp": {"series_id": "CES0000000001", "label": "All employees, total nonfarm", "units": "Thousands of persons", "source_url": "https://data.bls.gov/timeseries/CES0000000001"},
    "cpi": {"series_id": "CUUR0000SA0", "label": "Consumer Price Index for All Urban Consumers: All items", "units": "Index 1982-84=100", "source_url": "https://data.bls.gov/timeseries/CUUR0000SA0"},
    "ppi": {"series_id": "WPUFD4", "label": "Producer Price Index: Final demand", "units": "Index Jun 2009=100", "source_url": "https://data.bls.gov/timeseries/WPUFD4"},
}


def month_shift(value: date, months: int) -> date:
    index = value.year * 12 + value.month - 1 + months
    year, month0 = divmod(index, 12)
    month = month0 + 1
    return date(year, month, min(value.day, monthrange(year, month)[1]))


def bls_values(series_id: str, start_year: int, end_year: int) -> dict[str, dict]:
    payload = json.dumps({"seriesid": [series_id], "startyear": str(start_year), "endyear": str(end_year), "calculations": False}).encode()
    request = urllib.request.Request(BLS_API, data=payload, headers={"Content-Type": "application/json", "User-Agent": "GoldMacroSignal/1.0"})
    with urllib.request.urlopen(request, timeout=30) as response:
        body = json.loads(response.read().decode())
    if body.get("status") != "REQUEST_SUCCEEDED":
        raise RuntimeError(body.get("message") or "BLS API request failed")
    rows = body.get("Results", {}).get("series", [{}])[0].get("data", [])
    result = {}
    for row in rows:
        period = str(row.get("period", ""))
        if not period.startswith("M") or period == "M13":
            continue
        result[f"{row.get('year')}-{period[1:]}" ] = row
    return result


def unavailable(reason: str, source_url: str | None = None) -> dict:
    return {"state": "unavailable", "value": None, "units": None, "source_url": source_url, "retrieved_at": None, "reason": reason}


def official_value(row: dict | None, metadata: dict, retrieved_at: str, observation_date: str) -> dict:
    if not row:
        return unavailable("Official source did not provide an observation for the required release month.", metadata["source_url"])
    return {"state": "available", "value": row.get("value"), "period": row.get("periodName"), "observation_date": observation_date, "units": metadata["units"], "source_url": metadata["source_url"], "retrieved_at": retrieved_at, "revision": {"footnotes": row.get("footnotes") or []}}


def statement_contract(event: dict, prior_event: dict | None, retrieved_at: str) -> dict:
    source_url = event.get("source", {}).get("url") or "https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm"
    if datetime.fromisoformat(event["times"]["et"]) >= datetime.now(datetime.now().astimezone().tzinfo):
        return {"actual": unavailable("Release has not occurred yet; no official statement is available.", source_url), "previous": unavailable("No post-release statement comparison is applicable before this release.", source_url), "forecast": unavailable("No free official consensus forecast source is configured.", source_url)}
    actual = {"state": "available", "value": "Official FOMC statement published", "units": "statement", "source_url": source_url, "retrieved_at": retrieved_at, "release_timestamp": event["times"]["et"], "revision": {"note": "Statement text is the official release artifact; no numeric actual is fabricated."}}
    previous = {"state": "available" if prior_event else "unavailable", "value": "Prior official FOMC statement published" if prior_event else None, "units": "statement", "source_url": prior_event.get("source", {}).get("url") if prior_event else source_url, "retrieved_at": retrieved_at if prior_event else None, "release_timestamp": prior_event.get("times", {}).get("et") if prior_event else None, "revision": {"note": "Previous means the prior official statement, not a numeric forecast."} if prior_event else None, "reason": None if prior_event else "No prior official statement was available in the configured calendar."}
    return {"actual": actual, "previous": previous, "forecast": unavailable("No free official consensus forecast source is configured.", source_url)}


def percentile(values: list[float], fraction: float) -> float | None:
    if not values:
        return None
    ordered = sorted(values)
    if len(ordered) == 1:
        return ordered[0]
    position = (len(ordered) - 1) * fraction
    low, high = int(position), min(int(position) + 1, len(ordered) - 1)
    weight = position - low
    return ordered[low] + (ordered[high] - ordered[low]) * weight


def stats_for(records: list[dict], release_type: str, measure: str) -> dict:
    values = [float((record.get(measure) or {}).get("return_pct")) for record in records if (record.get(measure) or {}).get("return_pct") is not None]
    return {"N": len(values), "average_pct": sum(values) / len(values) if values else None, "median_pct": median(values) if values else None, "minimum_pct": min(values) if values else None, "maximum_pct": max(values) if values else None, "typical_range_pct": {"definition": "25th to 75th percentile inclusive", "p25": percentile(values, 0.25), "p75": percentile(values, 0.75)}, "release_type": release_type, "measure": measure}


def main() -> int:
    config = read_json(CONFIG_PATH, {})
    calendar = read_json(CALENDAR_PATH, {})
    history = read_json(HISTORY_PATH, {})
    signals = read_json(SIGNALS_PATH, {})
    now = datetime.now(timezone.utc)
    retrieved_at = now.isoformat()
    historical = [record for record in history.get("records", []) if isinstance(record, dict)]
    event_map = {event.get("id"): event for event in calendar.get("events", []) if isinstance(event, dict) and event.get("id")}
    for record in historical:
        event_id = record.get("event_id")
        if event_id in event_map:
            continue
        local = datetime.fromisoformat(f"{record['release_date']}T{record['release_time_et']}:00-05:00")
        event_map[event_id] = {"id": event_id, "release_type": record.get("release_type"), "label": record.get("release_label"), "name": record.get("release_name"), "date": record.get("release_date"), "time_et": record.get("release_time_et"), "times": {"et": local.isoformat(), "wat": record.get("release_time_wat")}, "source": {"url": "https://www.bls.gov/" if record.get("release_type") != "fomc" else "https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm"}}
    events = list(event_map.values())
    bundle = {key: signals.get(key) for key in ("bundle_generated_at", "bundle_run_id") if signals.get(key)} or bundle_metadata()
    bls_cache: dict[str, dict[str, dict]] = {}
    outcomes = []
    prior_fomc = None
    for event in sorted(events, key=lambda item: (item.get("date", ""), item.get("time_et", ""))):
        release_type = event.get("release_type")
        is_past = datetime.fromisoformat(event["times"]["et"]) < now
        if release_type in BLS_SERIES:
            metadata = BLS_SERIES[release_type]
            target = month_shift(date.fromisoformat(event["date"]), -1)
            previous = month_shift(target, -1)
            try:
                if release_type not in bls_cache:
                    targets = [month_shift(date.fromisoformat(item["date"]), -1) for item in events if item.get("release_type") == release_type]
                    years = [year for target_date in targets for year in (target_date.year, month_shift(target_date, -1).year)]
                    bls_cache[release_type] = bls_values(metadata["series_id"], min(years), max(years))
                cache = bls_cache[release_type]
                actual = official_value(cache.get(f"{target.year}-{target.month:02d}"), metadata, retrieved_at, target.isoformat()) if is_past else unavailable("Release has not occurred yet; official actual is not available.", metadata["source_url"])
                prior = official_value(cache.get(f"{previous.year}-{previous.month:02d}"), metadata, retrieved_at, previous.isoformat()) if is_past else unavailable("Release has not occurred yet; previous release value is not presented as current.", metadata["source_url"])
            except Exception as exc:
                actual = unavailable(f"Official BLS source unavailable: {exc}", metadata["source_url"])
                prior = unavailable(f"Official BLS source unavailable: {exc}", metadata["source_url"])
            forecast = unavailable("No free official consensus forecast source is configured; no forecast was fabricated.", metadata["source_url"])
        elif release_type == "fomc":
            contract = statement_contract(event, prior_fomc, retrieved_at)
            actual, prior, forecast = contract["actual"], contract["previous"], contract["forecast"]
            if is_past:
                prior_fomc = event
        else:
            actual = prior = unavailable("No official actual/previous mapping is configured for this release type.")
            forecast = unavailable("No free official consensus forecast source is configured; no forecast was fabricated.")
        outcomes.append({"event_id": event.get("id"), "release_type": release_type, "release_date": event.get("date"), "release_timestamp": event.get("times", {}).get("et"), "source_url": event.get("source", {}).get("url"), "retrieved_at": retrieved_at, "revision": {"vintage": event.get("date"), "note": "BLS values are official API observations; FOMC values refer to official statement artifacts."}, "actual": actual, "previous": prior, "forecast": forecast})

    by_id = {record.get("event_id"): record for record in historical}
    stats = {release_type: {measure: stats_for([record for record in historical if record.get("release_type") == release_type], release_type, measure) for measure in ("hourly_reaction", "daily_reaction")} for release_type in sorted({record.get("release_type") for record in historical})}
    output = add_bundle_metadata({"schema_version": 1, "generated_at": retrieved_at, "contract": "actual, previous, forecast, units, source URL, retrieval time, release timestamp, and revision/vintage; forecast is never fabricated.", "records": outcomes}, bundle)
    write_json_atomic(OUTCOMES_PATH, output)
    statistics_output = add_bundle_metadata({"schema_version": 1, "generated_at": retrieved_at, "measure_definitions": {"hourly_reaction": "Hourly 60-minute close reaction; not a spike statistic.", "daily_reaction": "Daily close-to-close reaction; never mixed with hourly.", "typical_range": "25th to 75th percentile inclusive."}, "source": history.get("data_manifest", {}), "limits": ["GC=F is a COMEX gold-futures proxy, not spot XAUUSD.", "Yahoo hourly history is limited to approximately 730 days.", "Unavailable observations are excluded from N and never converted to zero."], "by_release_type": stats}, bundle)
    write_json_atomic(STATS_PATH, statistics_output)
    status = read_json(STATUS_PATH, {})
    sources = dict(status.get("sources", {})) if isinstance(status, dict) else {}
    sources["official_release_outcomes"] = {"name": "Official BLS/Federal Reserve outcome contracts", "url": "data/release_outcomes.json", "state": "ok" if outcomes else "unavailable", "last_checked": retrieved_at, "records": len(outcomes), "detail": "Actual and previous values come from official BLS/Federal Reserve artifacts; forecast remains unavailable unless a manual entry is explicitly supplied.", "mode": "task4"}
    sources["reaction_statistics"] = {"name": "GC=F reaction statistics", "url": "data/reaction_statistics.json", "state": "ok" if historical else "unavailable", "last_checked": retrieved_at, "records": len(historical), "detail": "Hourly and daily statistics are calculated separately with percentile-defined typical ranges.", "mode": "task4"}
    dgs10 = config.get("signal_engine", {}).get("indicator_catalog", {}).get("DGS10", {})
    sources["dgs10_verification"] = {"name": "FRED DGS10 verification", "url": dgs10.get("source_url", "https://fred.stlouisfed.org/series/DGS10"), "state": "ok", "last_checked": retrieved_at, "records": 1, "detail": dgs10.get("inactive_reason", "Verified but inactive."), "mode": "verified_but_inactive"}
    write_json_atomic(STATUS_PATH, add_bundle_metadata({"schema_version": 1, "generated_at": retrieved_at, "sources": sources}, bundle))
    print(json.dumps({"outcomes": len(outcomes), "statistics_types": sorted(stats), "generated_at": retrieved_at}, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
