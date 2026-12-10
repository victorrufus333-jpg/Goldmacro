#!/usr/bin/env python3
"""Add first-60-minute OHLC excursions without rewriting reaction measures."""
from __future__ import annotations

import json
from datetime import date, datetime, time, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

from bundle_meta import add_bundle_metadata
from build_historical import fetch_gold_history, first_60m_excursion
from update_calendar import read_json, write_json_atomic

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
CONFIG_PATH = DATA / "release_config.json"
HISTORY_PATH = DATA / "historical_reactions.json"
STATUS_PATH = DATA / "status.json"
ET_ZONE = ZoneInfo("America/New_York")


def event_for(record: dict) -> dict:
    local = datetime.combine(date.fromisoformat(record["release_date"]), time.fromisoformat(record["release_time_et"]), tzinfo=ET_ZONE)
    return {"id": record["event_id"], "date": record["release_date"], "times": {"et": local.isoformat()}}


def main() -> int:
    config = read_json(CONFIG_PATH, {})
    history = read_json(HISTORY_PATH, {})
    records = [item for item in history.get("records", []) if isinstance(item, dict)]
    if not records:
        raise SystemExit("No historical records available")
    start = date.fromisoformat(history["history_window"]["start_date"])
    end = date.fromisoformat(history["history_window"]["end_date"])
    try:
        _, _, hourly_ohlc, manifest = fetch_gold_history(config, start, end)
    except Exception as exc:
        hourly_ohlc = None
        manifest = {"error": str(exc)}
    updated = []
    available = 0
    for record in records:
        copy = dict(record)
        excursion = first_60m_excursion(event_for(record), hourly_ohlc) if hourly_ohlc is not None else None
        copy["first_60m_excursion"] = excursion
        available += bool(excursion)
        updated.append(copy)
    bundle = {key: history.get(key) for key in ("bundle_generated_at", "bundle_run_id") if history.get(key)}
    output = dict(history)
    output["generated_at"] = datetime.now(timezone.utc).isoformat()
    output.update(bundle)
    output["records"] = updated
    output["excursion_manifest"] = {"provider": manifest.get("provider", "Yahoo Finance via yfinance"), "symbol": manifest.get("symbol", config.get("gold_price", {}).get("symbol", "GC=F")), "source_url": manifest.get("source_url", config.get("gold_price", {}).get("source_url")), "retrieved_at": manifest.get("retrieved_at"), "hourly_rows": manifest.get("hourly_rows", 0), "definition": "First 60 minutes after release using hourly OHLC; separate from close-to-close reaction.", "available_records": available, "unavailable_records": len(updated) - available, "error": manifest.get("error")}
    write_json_atomic(HISTORY_PATH, output)
    print(json.dumps({"records": len(updated), "excursions_available": available, "excursions_unavailable": len(updated) - available, "manifest": output["excursion_manifest"]}, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
