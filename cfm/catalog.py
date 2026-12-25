"""Reference data for the fictional complaints and feedback (CFM) dataset.

Every organisation, desk, person, phone number and email here is invented for this portfolio
project. The workflow follows the real system: two QR scans at the helpdesk, a case manager who
responds on a phone app, escalation to the case manager's manager, a call-back by the helpdesk to
close the loop, and a 7-day window to reopen.
"""
from datetime import date

START = date(2022, 1, 1)
END = date(2022, 12, 31)
AS_OF = date(2022, 12, 31)
SEED = 7
CASES_PER_MONTH = 3600           # the real operation handled about 3,500-4,000 a month
REOPEN_WINDOW_DAYS = 7
CALLBACK_ATTEMPTS = 3            # after three unanswered calls the loop is closed as "could not reach"

STATUSES = ["Pending", "In progress", "In review", "Closed"]
OUTCOMES = ["Resolved", "Information provided", "Not eligible", "Referred to another service"]

# team_id, name
TEAMS = [
    ("GFA", "General Food Assistance"),
    ("NUT", "Nutrition"),
    ("SR", "Self-Reliance"),
    ("ENG", "Engineering (SMEP)"),
    ("REG", "Registration and Identity"),
    ("PA", "Protection and Accountability"),
]

# label_id, complaint label, team, severity, sensitive, escalation days, share of cases
LABELS = [
    ("L01", "E-voucher balance not received", "GFA", "High", False, 3, 0.16),
    ("L02", "Missing from distribution list", "GFA", "High", False, 3, 0.09),
    ("L03", "Food quality complaint", "GFA", "Medium", False, 5, 0.07),
    ("L04", "Outlet or shop service complaint", "GFA", "Low", False, 7, 0.08),
    ("L05", "Assistance card lost or damaged", "REG", "Medium", False, 5, 0.10),
    ("L06", "Household data error", "REG", "Medium", False, 7, 0.09),
    ("L07", "Fingerprint not recognised", "REG", "High", False, 3, 0.06),
    ("L08", "Nutrition entitlement not received", "NUT", "High", False, 3, 0.06),
    ("L09", "Daily payment missing", "SR", "High", False, 5, 0.06),
    ("L10", "Request to join an activity", "SR", "Low", False, 10, 0.05),
    ("L11", "Road, drainage or site problem", "ENG", "Medium", False, 7, 0.05),
    ("L12", "Information request", "PA", "Low", False, 5, 0.10),
    ("L13", "Staff or partner misconduct", "PA", "Critical", True, 1, 0.012),
    ("L14", "Fraud or diversion report", "PA", "Critical", True, 2, 0.012),
    ("L15", "Safety or protection concern", "PA", "Critical", True, 1, 0.006),
]

# Which outcomes each label usually ends with (weights follow OUTCOMES)
OUTCOME_WEIGHTS = {
    "GFA": [0.62, 0.18, 0.15, 0.05], "REG": [0.66, 0.14, 0.14, 0.06], "NUT": [0.55, 0.20, 0.15, 0.10],
    "SR": [0.45, 0.25, 0.25, 0.05], "ENG": [0.60, 0.15, 0.05, 0.20], "PA": [0.30, 0.45, 0.05, 0.20],
}
RESOLUTIONS = {
    "L01": ["Top-up re-sent to the card after checking the distribution file.", "Balance was loaded; the household was shown how to check it at the outlet."],
    "L02": ["Household added to the next distribution after checking the registration record.", "Household was on the list at another distribution point; details shared."],
    "L03": ["Batch checked with the warehouse and the outlet replaced the item.", "Quality check passed; household advised on storage."],
    "L04": ["Outlet manager briefed and the issue followed up with the retailer.", "Queue arrangement changed at the outlet."],
    "L05": ["Replacement card issued at the registration desk.", "Card reactivated after identity check."],
    "L06": ["Household size corrected after verification with the household.", "Record already correct; documents explained."],
    "L07": ["Alternate collector registered for the household.", "Fingerprints re-enrolled at the registration site."],
    "L08": ["Entitlement released at the nutrition site after checking the child's record.", "Child not due this cycle; next date shared with the mother."],
    "L09": ["Missing days added after checking the attendance record.", "Payment sent with the next cycle."],
    "L10": ["Added to the reserve list for the next activity.", "No open places; added to the waiting list."],
    "L11": ["Site maintenance team repaired the drainage.", "Request passed to the site management agency."],
    "L12": ["Information given on distribution dates and locations.", "Information given on how to update household records."],
    "L13": ["Investigated by the accountability team; action taken with the partner.", "Referred for investigation under the misconduct procedure."],
    "L14": ["Report investigated; controls changed at the distribution point.", "Report checked; no diversion found, monitoring increased."],
    "L15": ["Referred to a protection partner with the person's consent.", "Safety measures agreed with the site management agency."],
}

# org_id, name, email domain
ORGANISATIONS = [
    ("WFP", "World Food Programme", "wfp.example"),
    ("CP01", "Brightwater Relief Society", "brightwater.example"),
    ("CP02", "Sundarpur Development Trust", "sundarpur.example"),
    ("CP03", "Bayshore Community Action", "bayshore.example"),
]

AREAS = {
    "Kutupalong": list(range(1, 9)),
    "Balukhali": list(range(9, 17)),
    "Ukhia south": list(range(17, 21)),
    "Teknaf": list(range(21, 33)),
}


def area_of(camp: int) -> str:
    return next(a for a, camps in AREAS.items() if camp in camps)


# desk_id, desk name, camp, running organisation, share of cases
HELPDESKS = [
    ("HD01", "Camp 1 East feedback desk", 1, "CP01", 0.10),
    ("HD02", "Camp 4 feedback desk", 4, "CP01", 0.10),
    ("HD03", "Camp 7 feedback desk", 7, "CP02", 0.08),
    ("HD04", "Camp 9 feedback desk", 9, "CP02", 0.09),
    ("HD05", "Camp 12 feedback desk", 12, "CP02", 0.08),
    ("HD06", "Camp 15 feedback desk", 15, "WFP", 0.07),
    ("HD07", "Camp 18 feedback desk", 18, "CP03", 0.08),
    ("HD08", "Camp 20 feedback desk", 20, "CP03", 0.06),
    ("HD09", "Camp 22 feedback desk", 22, "CP03", 0.09),
    ("HD10", "Camp 24 feedback desk", 24, "WFP", 0.08),
    ("HD11", "Camp 26 feedback desk", 26, "CP01", 0.09),
    ("HD12", "Camp 27 feedback desk", 27, "CP02", 0.08),
]

FIRST = ["Abdul", "Nur", "Rashid", "Jamal", "Karim", "Salim", "Hamid", "Yusuf", "Anwar", "Rafiq",
         "Fatema", "Rahima", "Ayesha", "Khadija", "Hasina", "Rokeya", "Jamila", "Amina", "Sufia", "Rashida"]
LAST = ["Ullah", "Hossain", "Alam", "Begum", "Khatun", "Islam", "Ahmed", "Rahman", "Mia", "Akter"]
STAFF_FIRST = ["Tanvir", "Sabrina", "Mahfuz", "Nadia", "Arif", "Farzana", "Imran", "Shirin", "Rumana", "Sohel",
               "Mitu", "Rakib", "Tania", "Shuvo", "Lima", "Fahim", "Sharmin", "Rubel", "Joya", "Nayeem",
               "Priya", "Asif", "Moumita", "Zahid", "Rina", "Sajib", "Tumpa", "Babul", "Ruma", "Hasib"]
STAFF_LAST = ["Chowdhury", "Hasan", "Sarker", "Karim", "Haque", "Das", "Biswas", "Kabir", "Sultana", "Barua"]
