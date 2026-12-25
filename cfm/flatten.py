"""Turn the SugarCRM-style JSON exports into flat tables."""
from __future__ import annotations

import json
from pathlib import Path

import pandas as pd


def records(raw: Path, name: str) -> list:
    return json.loads((raw / name).read_text())["records"]


def tables(raw: Path) -> dict[str, pd.DataFrame]:
    cases = pd.json_normalize(records(raw, "cases.json"))
    audit = pd.json_normalize(records(raw, "case_audit.json"))
    calls = pd.json_normalize(records(raw, "calls.json"))
    users = pd.json_normalize(records(raw, "users.json"))
    labels = pd.json_normalize(records(raw, "complaint_labels.json"))
    reg = records(raw, "registry.json")
    people = pd.DataFrame([m for h in reg for m in h["members"]])
    ref = json.loads((raw / "reference.json").read_text())
    for df, cols in ((cases, ["date_entered", "date_modified", "loop_closed_date_c"]), (audit, ["date_created"]), (calls, ["date_start"])):
        for c in cols:
            df[c] = pd.to_datetime(df[c], utc=False).dt.tz_localize(None)
    return {"cases": cases, "audit": audit, "calls": calls, "users": users, "labels": labels, "people": people,
            "teams": pd.DataFrame(ref["teams"]), "helpdesks": pd.DataFrame(ref["helpdesks"]),
            "organisations": pd.DataFrame(ref["organisations"])}
