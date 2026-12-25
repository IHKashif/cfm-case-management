"""Write one compact JSON file the browser app reads (docs/data/app.json). Times are minutes since 1 Jan 2022."""
from __future__ import annotations

import json
from datetime import datetime
from pathlib import Path

import pandas as pd

from . import catalog as C

T0 = datetime(C.START.year, C.START.month, C.START.day)


def _m(ts):
    return None if ts is None or pd.isna(ts) else int((ts - T0).total_seconds() // 60)


def write(path: Path, cases: pd.DataFrame, t: dict) -> int:
    path.parent.mkdir(parents=True, exist_ok=True)
    users = t["users"].reset_index(drop=True)
    u_ix = {u: i for i, u in enumerate(users["id"])}
    people = t["people"].reset_index(drop=True)
    p_ix = {p: i for i, p in enumerate(people["individual_id"])}
    lab_ix = {l[0]: i for i, l in enumerate(C.LABELS)}
    desks = t["helpdesks"].reset_index(drop=True)
    d_ix = {d: i for i, d in enumerate(desks["desk_id"])}
    st_ix = {s: i for i, s in enumerate(C.STATUSES)}
    out_ix = {o: i for i, o in enumerate(C.OUTCOMES)}

    rows = []
    for r in cases.sort_values("date_entered").itertuples(index=False):
        logged = _m(r.date_entered)
        rel = lambda ts: None if ts is None or pd.isna(ts) else _m(ts) - logged
        res = C.RESOLUTIONS[r.type]
        rows.append([
            int(r.case_number), p_ix.get(r.beneficiary_id_c, -1), lab_ix[r.type], d_ix[r.helpdesk_c],
            u_ix[r.assigned_user_id], u_ix[r.created_by], logged,
            rel(r.first_action_at), rel(r.in_review_at), rel(r.cm_closed_first_at), rel(r.cm_closed_last_at),
            rel(r.reopened_at), rel(r.loop_closed_date_c),
            {"Informed": 0, "Could not reach": 1}.get(r.loop_result_c), int(r.callback_attempts),
            out_ix.get(r.outcome_c), st_ix[r.status], 1 if r.sensitive_c else 0, 1 if r.scan_method_c == "typed" else 0,
            1 if r.flags else 0, 1 if r.valid else 0, res.index(r.resolution) if r.resolution in res else -1,
            rel(r.loop_first_closed_at),
        ])
    issues = [[int(r.case_number), r.beneficiary_id_c, _m(r.date_entered), r.flags, bool(r.valid)]
              for r in cases[cases["flags"] != ""].sort_values("date_entered").itertuples(index=False)]
    data = {
        "meta": {"start": C.START.isoformat(), "as_of": C.AS_OF.isoformat(), "as_of_min": _m(datetime(C.AS_OF.year, C.AS_OF.month, C.AS_OF.day, 23, 59)),
                 "note": "Fictional data generated for a portfolio project."},
        "rules": {"reopen_window_days": C.REOPEN_WINDOW_DAYS, "callback_attempts": C.CALLBACK_ATTEMPTS},
        "statuses": C.STATUSES, "outcomes": C.OUTCOMES,
        "teams": t["teams"].to_dict("records"),
        "labels": [{"id": l[0], "label": l[1], "team": l[2], "severity": l[3], "sensitive": l[4], "days": l[5]} for l in C.LABELS],
        "resolutions": C.RESOLUTIONS,
        "desks": desks.to_dict("records"),
        "orgs": t["organisations"].to_dict("records"),
        "qr": t["labels"].to_dict("records"),
        "users": [[u.user_name, u.full_name, u.role, u.org_id, None if pd.isna(u.team_id) else u.team_id,
                   None if pd.isna(u.area) else u.area, None if pd.isna(u.desk_id) else u.desk_id,
                   None if pd.isna(getattr(u, "manager_id", None)) else u_ix.get(u.manager_id)] for u in users.itertuples(index=False)],
        "people": [[p.individual_id, p.first_name, p.surname, p.gender, p.date_of_birth, p.nationality, p.family_case_id, int(p.camp)]
                   for p in people.itertuples(index=False)],
        "case_cols": ["no", "person", "label", "desk", "cm", "helpdesk", "logged", "first", "review", "close1", "close", "reopen",
                      "loop", "loop_result", "calls", "outcome", "status", "sensitive", "typed", "flagged", "valid", "resolution", "loop_first"],
        "cases": rows,
        "issues": issues,
    }
    text = json.dumps(data, separators=(",", ":"), allow_nan=False)
    path.write_text(text)
    return len(text)
