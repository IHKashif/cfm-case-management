"""Generate a fictional year of complaints and feedback cases, exported the way SugarCRM's REST API returns them.

What it simulates (1 Jan to 31 Dec 2022, desks closed on Fridays):
- a beneficiary registry with the fields a UNHCR card QR code carries;
- 12 camp feedback desks, each with a printed sheet of complaint-label QR codes. A label QR carries the
  routing: label, camp, desk, severity, sensitive flag, case manager and their email, escalation timeline,
  the case manager's manager and the responsible WFP team;
- the case journey: logged (Pending), picked up on the case manager's phone (In progress, sometimes
  In review), closed by the case manager with a resolution, escalated to their manager when the deadline
  passes, called back by the helpdesk to close the loop, and sometimes reopened within 7 days;
- busy periods: e-voucher top-ups at the start of each month, a fictional top-up outage in March,
  monsoon site problems, and a card replacement drive in November.

Exports: cases.json, case_audit.json and calls.json in SugarCRM's {"records": [...], "next_offset": -1}
shape, plus users, teams, helpdesks, complaint labels and the registry. Realistic mistakes are planted
(see PLANTED) for the pipeline's checks to find.
"""
from __future__ import annotations

import json
import math
import random
import uuid
from datetime import date, datetime, timedelta
from pathlib import Path

from . import catalog as C

PLANTED = {"closed_without_resolution": 20, "unknown_beneficiary": 25, "duplicate_case": 30,
           "sensitive_flag_missing": 10, "loop_closed_before_case": 15, "misrouted": 20, "late_reopen": 12}
T0 = datetime(C.START.year, C.START.month, C.START.day)
END_TS = datetime(C.AS_OF.year, C.AS_OF.month, C.AS_OF.day, 23, 59)


def iso(ts: datetime) -> str:
    return ts.strftime("%Y-%m-%dT%H:%M:%S+06:00")


def open_time(ts: datetime) -> datetime:
    """Move a timestamp into working hours (Saturday to Thursday, 9:00-17:00)."""
    for _ in range(10):
        if ts.weekday() == 4:
            ts = datetime(ts.year, ts.month, ts.day, 9) + timedelta(days=1)
        elif ts.hour < 9:
            ts = ts.replace(hour=9, minute=ts.minute % 60)
        elif ts.hour >= 17:
            ts = datetime(ts.year, ts.month, ts.day, 9, ts.minute % 60) + timedelta(days=1)
        else:
            return ts
    return ts


class Simulator:
    def __init__(self, seed: int = C.SEED):
        self.r = random.Random(seed)
        self.users, self.cms, self.leads, self.desk_users = [], {}, {}, {}
        self.registry, self.people = [], []
        self.labels_qr = []
        self.cases, self.audit, self.calls = [], [], []
        self.planted = {k: [] for k in PLANTED}
        self.seen = set()

    def uid(self) -> str:
        return str(uuid.UUID(int=self.r.getrandbits(128), version=4))

    def staff_name(self) -> str:
        return f"{self.r.choice(C.STAFF_FIRST)} {self.r.choice(C.STAFF_LAST)}"

    # ------------------------------------------------------------------ people and routing
    def build_people(self):
        r = self.r
        dom = {o[0]: o[2] for o in C.ORGANISATIONS}
        self.users.append({"id": self.uid(), "user_name": "im@wfp.example", "full_name": "Nasrin Akter", "role": "admin",
                           "org_id": "WFP", "team_id": None, "area": None, "desk_id": None})
        for team_id, team_name in C.TEAMS:
            lead = {"id": self.uid(), "user_name": f"{team_id.lower()}.lead@wfp.example", "full_name": self.staff_name(),
                    "role": "team_lead", "org_id": "WFP", "team_id": team_id, "area": None, "desk_id": None}
            self.users.append(lead)
            self.leads[team_id] = lead
            for area in C.AREAS:
                # partners hold case management for food, nutrition and self-reliance in some areas
                org = "WFP"
                if team_id in ("GFA", "NUT", "SR") and area != "Ukhia south":
                    org = {"Kutupalong": "CP01", "Balukhali": "CP02", "Teknaf": "CP03"}[area]
                slug = area.lower().replace(" ", "")
                cm = {"id": self.uid(), "user_name": f"cm.{team_id.lower()}.{slug}@{dom[org]}", "full_name": self.staff_name(),
                      "role": "case_manager", "org_id": org, "team_id": team_id, "area": area, "desk_id": None,
                      "manager_id": lead["id"], "speed": r.uniform(0.7, 1.35)}
                self.users.append(cm)
                self.cms[(team_id, area)] = cm
        for desk_id, name, camp, org, _ in C.HELPDESKS:
            self.desk_users[desk_id] = []
            for k in (1, 2):
                u = {"id": self.uid(), "user_name": f"{desk_id.lower()}.{k}@{dom[org]}", "full_name": self.staff_name(),
                     "role": "helpdesk", "org_id": org, "team_id": None, "area": C.area_of(camp), "desk_id": desk_id}
                self.users.append(u)
                self.desk_users[desk_id].append(u)

    def build_labels(self):
        """The printed QR sheet at each desk: one code per complaint label, carrying the routing."""
        by_id = {u["id"]: u for u in self.users}
        for desk_id, desk_name, camp, org, _ in C.HELPDESKS:
            area = C.area_of(camp)
            for lab_id, lab, team, sev, sens, esc, _ in C.LABELS:
                cm = self.cms[(team, area)]
                mgr = by_id[cm["manager_id"]]
                self.labels_qr.append({
                    "qr_code": f"CFM-{lab_id}-{desk_id}", "label_id": lab_id, "label": lab, "camp": f"Camp {camp}",
                    "helpdesk": desk_name, "helpdesk_id": desk_id, "severity": sev, "sensitive": sens,
                    "case_manager": cm["full_name"], "case_manager_email": cm["user_name"],
                    "escalation_days": esc, "escalation_to": mgr["full_name"], "escalation_email": mgr["user_name"],
                    "wfp_team": dict(C.TEAMS)[team], "team_id": team})

    def build_registry(self):
        r, n_ind = self.r, 0
        for h in range(1, 7201):
            desk = r.choices(C.HELPDESKS, [d[4] for d in C.HELPDESKS])[0]
            fam = f"FC{h:06d}"
            last = r.choice(C.LAST)
            members = []
            for k in range(r.choices([1, 2, 3], [0.3, 0.55, 0.15])[0]):
                n_ind += 1
                g = "F" if (k == 0 and r.random() < 0.55) or (k == 1) else r.choice("MF")
                first = r.choice(C.FIRST[10:] if g == "F" else C.FIRST[:10])
                age = r.randint(18, 70)
                p = {"individual_id": f"IND-{n_ind:07d}", "first_name": first, "surname": last, "gender": g,
                     "date_of_birth": date(2022 - age, r.randint(1, 12), r.randint(1, 28)).isoformat(),
                     "nationality": "Myanmar" if r.random() < 0.97 else "Bangladesh",
                     "family_case_id": fam, "camp": desk[2], "desk_id": desk[0]}
                members.append(p)
                self.people.append(p)
            self.registry.append({"family_case_id": fam, "camp": desk[2], "members": members})
        self.people_by_desk = {}
        for p in self.people:
            self.people_by_desk.setdefault(p["desk_id"], []).append(p)

    # ------------------------------------------------------------------ cases
    def volume_factor(self, day: date, lab_id: str) -> float:
        f = 1.0
        if lab_id == "L01" and day.day <= 6:
            f *= 1.8                                   # top-ups at the start of the month
        if lab_id in ("L01", "L02") and date(2022, 3, 13) <= day <= date(2022, 3, 24):
            f *= 4.0                                   # fictional e-voucher top-up outage
        if lab_id == "L11" and day.month in (6, 7, 8, 9):
            f *= 3.2                                   # monsoon
        if lab_id == "L05" and day.month == 11:
            f *= 2.2                                   # card replacement drive
        return f

    def add_audit(self, case, ts, field, before, after, user):
        self.audit.append({"id": self.uid(), "parent_id": case["id"], "date_created": iso(ts), "created_by": user["id"],
                           "created_by_name": user["full_name"], "field_name": field, "data_type": "enum" if field == "status" else "varchar",
                           "before_value_string": before, "after_value_string": after})

    def respond(self, case, cm, start: datetime, lab, busy: float):
        """Case manager picks up, maybe puts the case in review, then closes it. Returns the close time."""
        r = self.r
        sev = lab[3]
        pick_h = {"Critical": 1.5, "High": 3, "Medium": 8, "Low": 16}[sev] * cm["speed"] * busy
        first = open_time(start + timedelta(hours=r.lognormvariate(math.log(pick_h), 0.7)))
        close_d = {"Critical": 0.25, "High": 0.8, "Medium": 1.6, "Low": 2.6}[sev] * cm["speed"] * busy
        review = r.random() < (0.22 if lab[4] else 0.10)
        steps = [(first, "Pending", "In progress")]
        t = first
        if review:
            t = open_time(t + timedelta(hours=r.uniform(4, 40)))
            steps.append((t, "In progress", "In review"))
            close_d += r.uniform(1, 4)
        close = open_time(first + timedelta(days=r.lognormvariate(math.log(close_d), 0.6)))
        if close <= t:
            close = open_time(t + timedelta(hours=r.uniform(2, 20)))
        steps.append((close, "In review" if review else "In progress", "Closed"))
        return steps, review

    def simulate(self):
        r = self.r
        by_id = {u["id"]: u for u in self.users}
        open_days = [C.START + timedelta(days=i) for i in range((C.END - C.START).days + 1)]
        open_days = [d for d in open_days if d.weekday() != 4]
        per_day = C.CASES_PER_MONTH * 12 / len(open_days)
        label_w = [l[6] for l in C.LABELS]
        n = 0
        for day in open_days:
            busy = 1.7 if date(2022, 3, 13) <= day <= date(2022, 4, 5) else 1.0
            weights = [w * self.volume_factor(day, l[0]) for w, l in zip(label_w, C.LABELS)]
            k = int(r.gauss(per_day * sum(weights), per_day * 0.12))
            for _ in range(max(k, 0)):
                lab = r.choices(C.LABELS, weights)[0]
                desk = r.choices(C.HELPDESKS, [d[4] for d in C.HELPDESKS])[0]
                person = r.choice(self.people_by_desk[desk[0]])
                while (person["individual_id"], lab[0], day) in self.seen:
                    person = r.choice(self.people_by_desk[desk[0]])
                self.seen.add((person["individual_id"], lab[0], day))
                hd = r.choice(self.desk_users[desk[0]])
                area = C.area_of(desk[2])
                cm = self.cms[(lab[2], area)]
                logged = datetime(day.year, day.month, day.day, 9) + timedelta(minutes=r.randint(0, 470))
                n += 1
                case = {"id": self.uid(), "case_number": 220000 + n, "name": lab[1], "type": lab[0], "priority": lab[3],
                        "status": "Pending", "date_entered": iso(logged), "date_modified": iso(logged),
                        "assigned_user_id": cm["id"], "assigned_user_name": cm["full_name"],
                        "created_by": hd["id"], "created_by_name": hd["full_name"],
                        "description": f"{lab[1]} reported at {desk[1]}.", "resolution": "",
                        "camp_c": f"Camp {desk[2]}", "helpdesk_c": desk[0], "beneficiary_id_c": person["individual_id"],
                        "family_case_id_c": person["family_case_id"], "sensitive_c": lab[4], "escalation_days_c": lab[5],
                        "wfp_team_c": lab[2], "label_qr_c": f"CFM-{lab[0]}-{desk[0]}",
                        "scan_method_c": "qr" if r.random() < 0.93 else "typed",
                        "outcome_c": "", "loop_closed_c": False, "loop_closed_date_c": None, "loop_result_c": "",
                        "escalated_c": False, "reopen_count_c": 0}
                self.cases.append(case)
                self.add_audit(case, logged, "status", "", "Pending", hd)
                self.run_cycle(case, lab, cm, hd, logged, busy, by_id)
        return self

    def run_cycle(self, case, lab, cm, hd, start, busy, by_id, cycle=1):
        r = self.r
        steps, review = self.respond(case, cm, start, lab, busy)
        deadline = start + timedelta(days=lab[5])
        close_ts = steps[-1][0]
        if close_ts > deadline and deadline <= END_TS:
            case["escalated_c"] = True
            self.add_audit(case, deadline, "escalation_level_c", "0", "1", cm)
        for ts, before, after in steps:
            if ts > END_TS:
                return
            case["status"] = after
            case["date_modified"] = iso(ts)
            self.add_audit(case, ts, "status", before, after, cm)
        outcome = r.choices(C.OUTCOMES, C.OUTCOME_WEIGHTS[lab[2]])[0]
        case["outcome_c"] = outcome
        case["resolution"] = r.choice(C.RESOLUTIONS[lab[0]])
        # helpdesk call-back to close the loop
        t = open_time(close_ts + timedelta(hours=r.lognormvariate(math.log(20), 0.7)))
        reached = False
        for attempt in range(1, C.CALLBACK_ATTEMPTS + 1):
            if t > END_TS:
                return
            ok = r.random() < 0.82
            self.calls.append({"id": self.uid(), "parent_type": "Cases", "parent_id": case["id"], "date_start": iso(t),
                               "direction": "Outbound", "status": "Held" if ok else "Not Held",
                               "name": f"Call-back {attempt}", "assigned_user_id": hd["id"],
                               "description": "Beneficiary informed of the decision." if ok else "No answer."})
            if ok:
                reached = True
                break
            t = open_time(t + timedelta(hours=r.uniform(20, 30)))
        case["loop_closed_c"] = True
        case["loop_closed_date_c"] = iso(t)
        case["loop_result_c"] = "Informed" if reached else "Could not reach"
        self.add_audit(case, t, "loop_closed_c", "false", "true", hd)
        # reopen within 7 days if the answer was not satisfactory
        p = 0.10 if outcome == "Not eligible" else 0.04
        if cycle == 1 and reached and r.random() < p:
            ro = open_time(t + timedelta(days=r.uniform(0.3, C.REOPEN_WINDOW_DAYS - 2.2)))
            if ro > END_TS:
                return
            case["reopen_count_c"] += 1
            case["loop_closed_c"] = False
            case["loop_closed_date_c"] = None
            case["status"] = "Pending"
            case["date_modified"] = iso(ro)
            self.add_audit(case, ro, "status", "Closed", "Pending", hd)
            self.add_audit(case, ro, "reopen_count_c", "0", "1", hd)
            self.run_cycle(case, lab, cm, hd, ro, busy, by_id, cycle=2)

    # ------------------------------------------------------------------ planted mistakes
    def plant(self):
        r = self.r
        closed = [c for c in self.cases if c["status"] == "Closed" and not c["sensitive_c"]]
        r.shuffle(closed)
        used = set()

        def take(pool, n, cond=lambda c: True):
            out = []
            for c in pool:
                if c["id"] not in used and cond(c):
                    out.append(c); used.add(c["id"])
                if len(out) == n:
                    break
            return out

        for c in take(closed, PLANTED["closed_without_resolution"]):
            c["resolution"] = ""
            self.planted["closed_without_resolution"].append(c["id"])
        known = {p["individual_id"] for p in self.people}
        for c in take(closed, PLANTED["unknown_beneficiary"]):
            bid = c["beneficiary_id_c"]
            for _ in range(20):
                pos = r.randint(5, len(bid) - 1)
                t = bid[:pos] + str((int(bid[pos]) + r.randint(1, 9)) % 10) + bid[pos + 1:]
                if t not in known:
                    c["beneficiary_id_c"], c["scan_method_c"] = t, "typed"
                    break
            self.planted["unknown_beneficiary"].append(c["id"])
        for c in take(closed, PLANTED["duplicate_case"]):
            d = json.loads(json.dumps(c))
            d["id"] = self.uid()
            d["case_number"] = max(x["case_number"] for x in self.cases) + 1
            ts = datetime.fromisoformat(c["date_entered"][:19]) + timedelta(minutes=r.randint(5, 50))
            d["date_entered"] = iso(ts)
            d.update(status="Pending", resolution="", outcome_c="", loop_closed_c=False, loop_closed_date_c=None,
                     loop_result_c="", escalated_c=False, reopen_count_c=0)
            self.cases.append(d)
            self.audit.append({"id": self.uid(), "parent_id": d["id"], "date_created": d["date_entered"], "created_by": d["created_by"],
                               "created_by_name": d["created_by_name"], "field_name": "status", "data_type": "enum",
                               "before_value_string": "", "after_value_string": "Pending"})
            self.planted["duplicate_case"].append(d["id"])
        sens = [c for c in self.cases if c["sensitive_c"] and c["id"] not in used]
        r.shuffle(sens)
        for c in take(sens, PLANTED["sensitive_flag_missing"]):
            c["sensitive_c"] = False
            self.planted["sensitive_flag_missing"].append(c["id"])
        for c in take(closed, PLANTED["loop_closed_before_case"], lambda c: c["loop_closed_c"] and c["reopen_count_c"] == 0):
            closed_at = max(a["date_created"] for a in self.audit if a["parent_id"] == c["id"] and a["after_value_string"] == "Closed")
            ts = datetime.fromisoformat(closed_at[:19]) - timedelta(hours=r.uniform(3, 30))
            c["loop_closed_date_c"] = iso(ts)
            self.planted["loop_closed_before_case"].append(c["id"])
        others = [u for u in self.users if u["role"] == "case_manager"]
        for c in take(closed, PLANTED["misrouted"]):
            wrong = r.choice([u for u in others if u["team_id"] != c["wfp_team_c"]])
            c["assigned_user_id"], c["assigned_user_name"] = wrong["id"], wrong["full_name"]
            self.planted["misrouted"].append(c["id"])
        hd_by_id = {u["id"]: u for u in self.users}
        for c in take(closed, PLANTED["late_reopen"], lambda c: c["loop_closed_c"] and c["reopen_count_c"] == 0
                      and datetime.fromisoformat(c["loop_closed_date_c"][:19]) < datetime(2022, 11, 30)):
            lc = datetime.fromisoformat(c["loop_closed_date_c"][:19])
            ro = open_time(lc + timedelta(days=r.uniform(10, 25)))
            c["reopen_count_c"] = 1
            self.add_audit(c, ro, "status", "Closed", "Pending", hd_by_id[c["created_by"]])
            self.add_audit(c, ro, "reopen_count_c", "0", "1", hd_by_id[c["created_by"]])
            close = open_time(ro + timedelta(days=r.uniform(1, 4)))
            cm = hd_by_id[c["assigned_user_id"]]
            self.add_audit(c, close, "status", "Pending", "Closed", cm)
            c["date_modified"] = iso(close)
            lc2 = open_time(close + timedelta(hours=r.uniform(4, 30)))
            c["loop_closed_date_c"] = iso(lc2)
            self.add_audit(c, lc2, "loop_closed_c", "false", "true", hd_by_id[c["created_by"]])
            self.planted["late_reopen"].append(c["id"])

    # ------------------------------------------------------------------ run / export
    def run(self):
        self.build_people()
        self.build_labels()
        self.build_registry()
        self.simulate()
        self.plant()
        return self

    def export(self, out: Path):
        out.mkdir(parents=True, exist_ok=True)
        meta = {"source": "CFM Case Management (fictional data)", "seed": C.SEED}

        def sugar(records):
            return {"records": records, "next_offset": -1}

        users = [{k: v for k, v in u.items() if k != "speed"} for u in self.users]
        files = {
            "cases.json": sugar(sorted(self.cases, key=lambda c: c["date_entered"])),
            "case_audit.json": sugar(sorted(self.audit, key=lambda a: a["date_created"])),
            "calls.json": sugar(sorted(self.calls, key=lambda a: a["date_start"])),
            "users.json": sugar(users),
            "complaint_labels.json": sugar(self.labels_qr),
            "registry.json": sugar(self.registry),
            "reference.json": {"meta": meta, "teams": [{"team_id": t, "name": n} for t, n in C.TEAMS],
                               "helpdesks": [{"desk_id": d, "name": n, "camp": c, "area": C.area_of(c), "org_id": o} for d, n, c, o, _ in C.HELPDESKS],
                               "organisations": [{"org_id": a, "name": b, "email_domain": c} for a, b, c in C.ORGANISATIONS]},
        }
        for name, data in files.items():
            (out / name).write_text(json.dumps(data, separators=(",", ":")))
        (out / "_simulator_planted.json").write_text(json.dumps(self.planted, indent=1))
        return {k: len(v["records"]) if "records" in v else 1 for k, v in files.items()}


if __name__ == "__main__":
    import sys
    print(Simulator().run().export(Path(sys.argv[1] if len(sys.argv) > 1 else "data/raw")))
