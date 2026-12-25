import json
from datetime import datetime

import pandas as pd
import pytest

from cfm import catalog as C
from cfm.generate import open_time


def test_label_shares_and_desk_shares_add_up():
    assert sum(l[6] for l in C.LABELS) == pytest.approx(1.0)
    assert sum(d[4] for d in C.HELPDESKS) == pytest.approx(1.0)


def test_sensitive_labels_belong_to_protection_and_accountability():
    assert all(l[2] == "PA" for l in C.LABELS if l[4])


def test_open_time_skips_friday_and_evenings():
    assert open_time(datetime(2022, 3, 4, 10)).weekday() == 5      # Friday -> Saturday
    assert open_time(datetime(2022, 3, 3, 19)).hour == 9            # evening -> next morning
    assert open_time(datetime(2022, 3, 3, 11)) == datetime(2022, 3, 3, 11)


@pytest.fixture(scope="module")
def result():
    from cfm.pipeline import run, RAW
    out = run(generate=True, quiet=True)
    out["planted"] = json.loads((RAW / "_simulator_planted.json").read_text())
    return out


def test_every_planted_issue_is_found_and_nothing_else(result):
    c = result["cases"]
    flagged = set(c.loc[c["flags"] != "", "id"])
    planted = {i for ids in result["planted"].values() for i in ids}
    assert flagged == planted
    for kind, ids in result["planted"].items():
        assert ids, kind


def test_one_cause_per_flagged_case(result):
    c = result["cases"]
    assert not c.loc[c["flags"] != "", "flags"].str.contains(";").any()


def test_duplicates_are_excluded_from_the_numbers(result):
    c = result["cases"]
    dup = c[c["id"].isin(result["planted"]["duplicate_case"])]
    assert (~dup["valid"]).all()


def test_escalation_matches_the_deadline_rule(result):
    v = result["cases"][result["cases"]["valid"]]
    late = v["cm_closed_first_at"] > v["deadline_at"]
    assert (v.loc[late, "escalated"]).all()
    assert not v.loc[v["met_deadline"], "escalated"].any()


def test_journey_is_in_order(result):
    v = result["cases"][result["cases"]["valid"] & result["cases"]["flags"].eq("")]
    ok = v.dropna(subset=["first_action_at", "cm_closed_first_at"])
    assert (ok["first_action_at"] >= ok["date_entered"]).all()
    assert (ok["cm_closed_first_at"] >= ok["first_action_at"]).all()
    lc = v.dropna(subset=["loop_closed_date_c", "cm_closed_last_at"])
    assert (lc["loop_closed_date_c"] >= lc["cm_closed_last_at"]).all()


def test_reopens_stay_within_seven_days(result):
    v = result["cases"][result["cases"]["valid"] & result["cases"]["flags"].eq("")]
    r = v.dropna(subset=["reopened_at", "loop_first_closed_at"])
    assert ((r["reopened_at"] - r["loop_first_closed_at"]) <= pd.Timedelta(days=C.REOPEN_WINDOW_DAYS)).all()


def test_volume_is_realistic(result):
    v = result["cases"][result["cases"]["valid"]]
    per_month = v.groupby("month").size()
    assert 3000 < per_month.mean() < 4500
    assert 0.75 < v["met_deadline"].mean() < 0.95
