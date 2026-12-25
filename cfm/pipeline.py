"""Run the whole pipeline: (optionally) generate data, flatten, rebuild journeys, check, write CSVs and the web data.

    python -m cfm.pipeline --generate
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

from . import flatten, rules, webdata
from .generate import Simulator

ROOT = Path(__file__).resolve().parent.parent
RAW, PROCESSED, OUTPUTS, SAMPLE = (ROOT / "data" / p for p in ("raw", "processed", "outputs", "sample"))
DOCS = ROOT / "docs"


def run(generate: bool = False, quiet: bool = False) -> dict:
    if generate or not (RAW / "cases.json").exists():
        Simulator().run().export(RAW)
    for d in (PROCESSED, OUTPUTS, SAMPLE):
        d.mkdir(parents=True, exist_ok=True)

    t = flatten.tables(RAW)
    for name in ("cases", "audit", "calls", "users", "labels", "people"):
        t[name].to_csv(PROCESSED / f"{name}.csv", index=False)

    cases = rules.check(rules.journeys(t), t)
    keep = ["case_number", "date_entered", "month", "type", "label", "priority", "wfp_team_c", "camp_c", "helpdesk_c",
            "beneficiary_id_c", "family_case_id_c", "sensitive_c", "assigned_user_name", "created_by_name", "scan_method_c",
            "status", "stage", "outcome_c", "resolution", "escalation_days_c", "deadline_at", "first_action_at", "in_review_at",
            "cm_closed_first_at", "cm_closed_last_at", "reopened_at", "loop_closed_date_c", "loop_result_c", "callback_attempts",
            "hours_to_first_action", "days_to_case_close", "met_deadline", "escalated", "overdue_open", "days_to_loop_close",
            "reopen_count_c", "flags", "valid"]
    cases[keep].to_csv(OUTPUTS / "cases_checked.csv", index=False)
    cases[cases["flags"] != ""][keep].to_csv(OUTPUTS / "data_quality_issues.csv", index=False)
    rules.monthly(cases).to_csv(OUTPUTS / "monthly_report.csv", index=False)
    rules.workload(cases, t["users"]).to_csv(OUTPUTS / "case_manager_workload.csv", index=False)
    rules.repeat_complainants(cases).to_csv(OUTPUTS / "repeat_complainants.csv", index=False)
    v = cases[cases["valid"]]
    v[v["stage"] != "Loop closed"][keep].to_csv(OUTPUTS / "open_cases_31dec2022.csv", index=False)

    # small samples so the repository shows the export shapes without the full raw files
    for name, n in (("cases.json", 3), ("case_audit.json", 8), ("calls.json", 3), ("complaint_labels.json", 3)):
        raw = json.loads((RAW / name).read_text())
        (SAMPLE / name).write_text(json.dumps({"records": raw["records"][:n], "next_offset": -1}, indent=1, default=str))

    size = webdata.write(DOCS / "data" / "app.json", cases, t)
    summary = {"cases": len(cases), "valid": int(cases["valid"].sum()), "issues": int((cases["flags"] != "").sum()),
               "met_deadline_pct": round(float(v["met_deadline"].mean()) * 100, 1),
               "escalated": int(v["escalated"].sum()), "open_on_31_dec": int((v["stage"] != "Loop closed").sum()),
               "app_json_kb": size // 1024}
    if not quiet:
        print(summary)
    return {"cases": cases, "tables": t, "summary": summary}


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--generate", action="store_true", help="regenerate the fictional raw data first")
    run(ap.parse_args().generate)
