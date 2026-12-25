"""Business rules: rebuild each case's journey from the audit trail, then measure and check it."""
from __future__ import annotations

from datetime import datetime, timedelta

import pandas as pd

from . import catalog as C

AS_OF_TS = datetime(C.AS_OF.year, C.AS_OF.month, C.AS_OF.day, 23, 59)
LABEL = {l[0]: l for l in C.LABELS}


def journeys(t: dict) -> pd.DataFrame:
    """One row per case with the key moments of its journey and the measures built on them."""
    cases, audit, calls = t["cases"].copy(), t["audit"], t["calls"]
    st = audit[audit["field_name"] == "status"]
    g = lambda df: df.groupby("parent_id")["date_created"]
    first_action = g(st[st["before_value_string"] == "Pending"]).min().rename("first_action_at")
    in_review = g(st[st["after_value_string"] == "In review"]).min().rename("in_review_at")
    closed_first = g(st[st["after_value_string"] == "Closed"]).min().rename("cm_closed_first_at")
    closed_last = g(st[st["after_value_string"] == "Closed"]).max().rename("cm_closed_last_at")
    reopened = g(st[(st["before_value_string"] == "Closed") & (st["after_value_string"] == "Pending")]).min().rename("reopened_at")
    loops = g(audit[audit["field_name"] == "loop_closed_c"])
    loop_first = loops.min().rename("loop_first_closed_at")
    esc = g(audit[audit["field_name"] == "escalation_level_c"]).min().rename("escalated_at")
    n_calls = calls.groupby("parent_id").size().rename("callback_attempts")
    for s in (first_action, in_review, closed_first, closed_last, reopened, loop_first, esc, n_calls):
        cases = cases.merge(s, left_on="id", right_index=True, how="left")
    cases["callback_attempts"] = cases["callback_attempts"].fillna(0).astype(int)

    cases["deadline_at"] = cases["date_entered"] + pd.to_timedelta(cases["escalation_days_c"], unit="D")
    cases["hours_to_first_action"] = (cases["first_action_at"] - cases["date_entered"]).dt.total_seconds() / 3600
    cases["days_to_case_close"] = (cases["cm_closed_first_at"] - cases["date_entered"]).dt.total_seconds() / 86400
    cases["met_deadline"] = cases["cm_closed_first_at"].notna() & (cases["cm_closed_first_at"] <= cases["deadline_at"])
    cases["overdue_open"] = cases["cm_closed_last_at"].isna() & (cases["deadline_at"] < AS_OF_TS)
    cases["escalated"] = (~cases["met_deadline"]) & (cases["deadline_at"] < AS_OF_TS)
    cases["days_to_loop_close"] = (cases["loop_closed_date_c"] - cases["cm_closed_last_at"]).dt.total_seconds() / 86400
    cases["month"] = cases["date_entered"].dt.strftime("%Y-%m")
    cases["label"] = cases["type"].map(lambda x: LABEL[x][1])
    cases["label_team"] = cases["type"].map(lambda x: LABEL[x][2])
    cases["label_sensitive"] = cases["type"].map(lambda x: LABEL[x][4])
    # where the case stands on the as-of date
    def stage(r):
        if r.status != "Closed":
            return r.status
        return "Loop closed" if r.loop_closed_c else "Awaiting call-back"
    cases["stage"] = cases.apply(stage, axis=1)
    return cases


def check(cases: pd.DataFrame, t: dict) -> pd.DataFrame:
    """Data-quality flags. A case can carry more than one."""
    known = set(t["people"]["individual_id"])
    team_of = dict(zip(t["users"]["id"], t["users"]["team_id"]))
    flags = {i: [] for i in cases.index}

    def add(mask, text):
        for i in cases.index[mask]:
            flags[i].append(text if isinstance(text, str) else text(cases.loc[i]))

    add((cases["status"] == "Closed") & (cases["resolution"].fillna("") == ""), "Closed with no resolution recorded")
    add(~cases["beneficiary_id_c"].isin(known), "Beneficiary ID not in the registry")
    day = cases["date_entered"].dt.date
    dup = cases.assign(_d=day).sort_values("date_entered").duplicated(["beneficiary_id_c", "type", "_d"], keep="first")
    add(dup.reindex(cases.index), "Duplicate: same person, same complaint, same day")
    add(cases["label_sensitive"] & ~cases["sensitive_c"].astype(bool), "Sensitive complaint not marked sensitive")
    add(cases["loop_closed_date_c"].notna() & cases["cm_closed_last_at"].notna() & (cases["loop_closed_date_c"] < cases["cm_closed_last_at"]),
        "Loop closed before the case manager closed the case")
    add(cases["assigned_user_id"].map(team_of) != cases["label_team"], lambda r: f"Assigned to {r.assigned_user_name}, outside the {r.label_team} team")
    late = cases["reopened_at"].notna() & cases["loop_first_closed_at"].notna() & \
        ((cases["reopened_at"] - cases["loop_first_closed_at"]) > pd.Timedelta(days=C.REOPEN_WINDOW_DAYS))
    add(late, lambda r: f"Reopened {(r.reopened_at - r.loop_first_closed_at).days} days after the loop closed (limit {C.REOPEN_WINDOW_DAYS})")
    cases = cases.copy()
    cases["flags"] = pd.Series({i: "; ".join(v) for i, v in flags.items()})
    cases["duplicate"] = dup.reindex(cases.index)
    cases["valid"] = ~cases["duplicate"]
    return cases


def monthly(cases: pd.DataFrame) -> pd.DataFrame:
    v = cases[cases["valid"]]
    out = v.groupby(["month", "wfp_team_c", "type", "label"]).agg(
        logged=("id", "size"),
        closed_by_case_manager=("cm_closed_first_at", lambda s: s.notna().sum()),
        met_deadline=("met_deadline", "sum"),
        escalated=("escalated", "sum"),
        reopened=("reopened_at", lambda s: s.notna().sum()),
        loop_closed=("loop_closed_c", "sum"),
        median_days_to_close=("days_to_case_close", "median")).reset_index()
    out["met_deadline_pct"] = (out["met_deadline"] / out["logged"] * 100).round(1)
    out["median_days_to_close"] = out["median_days_to_close"].round(2)
    return out


def workload(cases: pd.DataFrame, users: pd.DataFrame) -> pd.DataFrame:
    v = cases[cases["valid"]]
    w = v.groupby("assigned_user_id").agg(cases=("id", "size"), met_deadline=("met_deadline", "mean"),
                                          median_hours_to_pick_up=("hours_to_first_action", "median"),
                                          open_now=("cm_closed_last_at", lambda s: s.isna().sum()),
                                          in_review=("in_review_at", lambda s: s.notna().sum())).reset_index()
    w = w.merge(users[["id", "full_name", "user_name", "team_id", "area", "org_id"]], left_on="assigned_user_id", right_on="id").drop(columns="id")
    w["met_deadline"] = (w["met_deadline"] * 100).round(1)
    w["median_hours_to_pick_up"] = w["median_hours_to_pick_up"].round(1)
    return w.sort_values(["team_id", "area"])


def repeat_complainants(cases: pd.DataFrame, min_cases: int = 3, window_days: int = 30) -> pd.DataFrame:
    """People who came back with 3 or more complaints within 30 days: often a sign of an unresolved root cause."""
    v = cases[cases["valid"]].sort_values("date_entered")
    rows = []
    for bid, g in v.groupby("beneficiary_id_c"):
        if len(g) < min_cases:
            continue
        ts = g["date_entered"].tolist()
        for i in range(len(ts) - min_cases + 1):
            if ts[i + min_cases - 1] - ts[i] <= timedelta(days=window_days):
                rows.append({"beneficiary_id": bid, "cases": len(g), "first": ts[0], "last": ts[-1],
                             "labels": ", ".join(sorted(set(g["label"])))})
                break
    return pd.DataFrame(rows)
