#!/usr/bin/env python3
"""Shared metadata for one coherent generated-data bundle."""
from __future__ import annotations

import os
import uuid
from datetime import datetime, timezone


def bundle_metadata() -> dict[str, str]:
    generated_at = os.environ.get("GOLDMACRO_BUNDLE_GENERATED_AT", "").strip()
    run_id = os.environ.get("GOLDMACRO_BUNDLE_RUN_ID", "").strip()
    if not generated_at:
        generated_at = datetime.now(timezone.utc).isoformat()
    if not run_id:
        run_id = f"local-{uuid.uuid4().hex}"
    return {"bundle_generated_at": generated_at, "bundle_run_id": run_id}


def add_bundle_metadata(payload: dict, metadata: dict[str, str] | None = None) -> dict:
    payload.update(metadata or bundle_metadata())
    return payload
