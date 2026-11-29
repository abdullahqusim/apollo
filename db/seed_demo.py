#!/usr/bin/env python3
"""Fills the database with a believable clinic for demos: students, patients,
five weeks of appointments (three past, two to come), charts, medical
histories, visit notes with sign-offs, and triage calls.

Everything is made up. Phone numbers are in 07700 900xxx, the range Ofcom
reserves for drama, so no seeded patient can be texted or called by accident.

    python3 db/seed_demo.py            # add the demo data
    python3 db/seed_demo.py --remove   # take it out again

It works on the running database (`docker compose up -d`) and leaves existing
rows alone: it only removes what it added, found by student number, by the
phone range 07700 900200 to 900399, and by calls whose conversation ID starts
"seed-".
"""

import json
import os
import random
import subprocess
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

PSQL = ["docker", "compose", "exec", "-T", "db", "psql", "-U", "dental", "-d", "dental_triage",
        "-v", "ON_ERROR_STOP=1"]

# The demo is given on Sunday 29 November 2026, so the schedule opens on Monday 30th.
TODAY = date(2026, 11, 29)
FIRST_DAY = date(2026, 11, 9)
LAST_DAY = date(2026, 12, 11)


def public_web_url():
    """The web app's public address (its tunnel): PUBLIC_WEB_URL from the
    environment, or else from api/.env, so the address stays out of the repo."""
    url = os.environ.get("PUBLIC_WEB_URL", "")
    env_file = Path(__file__).resolve().parent.parent / "api" / ".env"
    if not url and env_file.exists():
        for line in env_file.read_text().splitlines():
            key, _, value = line.partition("=")
            if key.strip() == "PUBLIC_WEB_URL":
                url = value.strip()
    return (url or "http://localhost:3000").rstrip("/")


WEB_URL = public_web_url()

random.seed(20261129)

SUPERVISORS = ["Dr Hannah Okafor", "Dr Imran Siddiqui", "Mr Thomas Whitaker",
               "Dr Catherine Ellwood", "Dr Marek Nowicki"]

DAYS = ["mon", "tue", "wed", "thu", "fri"]
MINIMUM = {"examinations": 3, "cleanings": 2, "gaining_consent": 2, "fillings": 25,
           "root_canals": 3, "dentures": 4, "extractions": 15, "injections": 10}
TREATMENTS = ["examinations", "cleanings", "fillings", "root_canals", "dentures", "extractions"]

# (student number, name, year, bay, focus, clinic days)
NEW_STUDENTS = [
    (22041187, "Oluwaseun Adeyemi", 5, 3, ["root_canals", "dentures"], ["mon", "wed", "thu"]),
    (22041352, "Hannah Whitfield", 5, 5, ["fillings"], ["mon", "tue", "fri"]),
    (22043019, "Rohan Mehta", 5, 6, ["extractions", "dentures"], ["mon", "wed", "fri"]),
    (23050428, "Emily Thornton", 4, 7, ["fillings", "root_canals"], ["mon", "tue", "thu"]),
    (23051176, "Kacper Nowak", 4, 8, ["extractions"], ["tue", "wed", "fri"]),
    (23052204, "Zainab Hussain", 4, 9, ["fillings", "cleanings"], ["mon", "wed", "thu"]),
    (23053381, "James O'Connor", 4, 10, ["dentures", "fillings"], ["mon", "tue", "thu"]),
    (24060915, "Mei Ling Chen", 3, 11, ["examinations", "cleanings"], ["tue", "thu", "fri"]),
    (24061742, "Tom Ashworth", 3, 12, ["fillings", "examinations"], ["mon", "wed", "fri"]),
    (24062630, "Fatima Malik", 3, 14, ["cleanings", "fillings"], ["mon", "tue", "wed"]),
]
# Students already in the database who also get patients. (student number, clinic days)
EXISTING_STUDENTS = {21034567: ["mon", "wed", "fri"], 21045678: ["tue", "wed", "thu"],
                     21056789: ["mon", "tue", "thu"]}

# Graded passes a student of each year typically has, as (low, high) per target.
PASSES_BY_YEAR = {
    5: {"examinations": (4, 7), "cleanings": (2, 5), "gaining_consent": (2, 4), "fillings": (15, 24),
        "root_canals": (1, 3), "dentures": (2, 4), "extractions": (9, 15), "injections": (8, 13)},
    4: {"examinations": (3, 5), "cleanings": (2, 3), "gaining_consent": (1, 2), "fillings": (7, 14),
        "root_canals": (0, 2), "dentures": (0, 2), "extractions": (4, 9), "injections": (4, 8)},
    3: {"examinations": (1, 3), "cleanings": (0, 2), "gaining_consent": (0, 1), "fillings": (1, 5),
        "root_canals": (0, 0), "dentures": (0, 0), "extractions": (0, 3), "injections": (0, 3)},
}

# (name, sex, year of birth)
PEOPLE = [
    ("Margaret Holroyd", "female", 1951), ("Sarah Blackwell", "female", 1987), ("Nasreen Akhtar", "female", 1979),
    ("Olivia Bennett", "female", 2001), ("Chiamaka Eze", "female", 1994), ("Joanne Fletcher", "female", 1972),
    ("Patricia Longden", "female", 1958), ("Amelia Hartley", "female", 2004), ("Sunita Patel", "female", 1966),
    ("Katarzyna Wojcik", "female", 1990), ("Rebecca Staniforth", "female", 1983), ("Hannah Dyson", "female", 1998),
    ("Grace Oyelaran", "female", 1989), ("Leanne Marsden", "female", 1981), ("Yasmin Chaudhry", "female", 2000),
    ("Dorothy Illingworth", "female", 1944), ("Lucy Barraclough", "female", 1996), ("Mariam Yusuf", "female", 1985),
    ("Charlotte Pickering", "female", 1992), ("Abigail Rowbotham", "female", 2003), ("Ewa Kowalczyk", "female", 1977),
    ("Jasmine Kaur", "female", 1999), ("Deborah Shaw", "female", 1963), ("Natalie Ibbotson", "female", 1988),
    ("Shreya Iyer", "female", 1995), ("Eleanor Crossley", "female", 1949), ("Bethany Sykes", "female", 2002),
    ("Fiona Gallagher", "female", 1974), ("Ama Boateng", "female", 1991), ("Helen Womersley", "female", 1960),
    ("Ruksana Begum", "female", 1970), ("Megan Thackray", "female", 1997), ("Irene Hallam", "female", 1946),
    ("Zofia Lewandowska", "female", 1986), ("Paige Hinchliffe", "female", 2005), ("Anita Desai", "female", 1968),
    ("David Earnshaw", "male", 1955), ("Mohammed Iqbal", "male", 1982), ("Callum Jessop", "male", 1999),
    ("Peter Batty", "male", 1948), ("Tunde Bakare", "male", 1976), ("Stephen Coldwell", "male", 1964),
    ("Jakub Zielinski", "male", 1993), ("Liam Haigh", "male", 2002), ("Arjun Reddy", "male", 1990),
    ("George Ackroyd", "male", 1942), ("Ryan Broadbent", "male", 1996), ("Imran Qureshi", "male", 1984),
    ("Thomas Ellison", "male", 1971), ("Kwame Mensah", "male", 1988), ("Andrew Sugden", "male", 1967),
    ("Daniel Hepworth", "male", 1994), ("Hassan Mahmood", "male", 1980), ("Christopher Wragg", "male", 1959),
    ("Oliver Firth", "male", 2003), ("Wei Zhang", "male", 1992), ("Patrick Doherty", "male", 1953),
    ("Samuel Oyebanji", "male", 1997), ("Keith Lockwood", "male", 1947), ("Bilal Hussain", "male", 2001),
    ("Joshua Tindall", "male", 1995), ("Raymond Stubbs", "male", 1950), ("Mateusz Kaminski", "male", 1989),
    ("Nathan Burgin", "male", 1986), ("Alan Ramsden", "male", 1961), ("Dev Malhotra", "male", 1998),
    ("Harry Beaumont", "male", 2004), ("Aaron Froggatt", "male", 1991), ("Vikram Sandhu", "male", 1975),
    ("Gary Hollingworth", "male", 1969), ("Luke Appleyard", "male", 2000), ("Yusuf Demir", "male", 1983),
    ("Brian Oldroyd", "male", 1945), ("Connor Rhodes", "male", 1997), ("Adebayo Ogunleye", "male", 1978),
    ("Carol Dransfield", "female", 1956),
]

STREETS = ["Crookes Road", "Ecclesall Road", "Abbeydale Road", "London Road", "Sharrow Vale Road",
           "Walkley Road", "Middlewood Road", "Chesterfield Road", "Fulwood Road", "Northfield Road",
           "Heeley Bank Road", "Burngreave Road", "Firth Park Road", "Manor Lane", "Gleadless Road",
           "City Road", "Langsett Road", "Bradfield Road", "Psalter Lane", "Carter Knowle Road",
           "Woodseats Road", "Hunter House Road", "Barnsley Road", "Shirecliffe Road", "Springvale Road"]
DISTRICTS = ["S2", "S3", "S5", "S6", "S7", "S8", "S10", "S11", "S12", "S13"]

ALLERGIES = [("Penicillin", "Rash", "moderate"), ("Latex", "Contact dermatitis", "low"),
             ("Ibuprofen", "Wheeze", "moderate"), ("Codeine", "Nausea and vomiting", "low"),
             ("Amoxicillin", "Hives", "moderate"), ("Chlorhexidine", "Facial swelling", "high"),
             ("Aspirin", "Wheeze", "moderate"), ("Erythromycin", "Stomach upset", "low")]
# (condition, note, [(medication, dose)])
CONDITIONS = [
    ("Asthma", "Well controlled", [("Salbutamol inhaler", "as needed"), ("Clenil Modulite", "two puffs twice daily")]),
    ("Type 2 diabetes", "Diet and tablets", [("Metformin", "500 mg twice daily")]),
    ("Hypertension", "", [("Amlodipine", "5 mg once daily")]),
    ("Hypertension", "", [("Ramipril", "5 mg once daily")]),
    ("Hypothyroidism", "", [("Levothyroxine", "75 micrograms once daily")]),
    ("Anxiety", "Nervous of dental treatment", [("Sertraline", "50 mg once daily")]),
    ("Osteoarthritis", "Knees and hands", [("Paracetamol", "1 g as needed")]),
    ("Epilepsy", "Last seizure over three years ago", [("Lamotrigine", "100 mg twice daily")]),
    ("Atrial fibrillation", "Check INR is not needed, on a DOAC", [("Apixaban", "5 mg twice daily")]),
    ("Raised cholesterol", "", [("Atorvastatin", "20 mg at night")]),
    ("Gastro-oesophageal reflux", "", [("Omeprazole", "20 mg once daily")]),
    ("Depression", "", [("Citalopram", "20 mg once daily")]),
    ("Hay fever", "Seasonal", [("Cetirizine", "10 mg as needed")]),
    ("Migraine", "", [("Sumatriptan", "50 mg as needed")]),
    ("Osteoporosis", "Tell the supervisor before any extraction", [("Alendronic acid", "70 mg once weekly")]),
]

REASONS = {"examinations": ["Check-up"], "cleanings": ["Cleaning", "Gum disease"],
           "fillings": ["Dental caries", "Dental pain"], "root_canals": ["Dental pain", "Abscess"],
           "dentures": ["Denture", "Missing teeth"], "extractions": ["Dental pain", "Tooth fracture"]}
DENTAL_HEALTH = {
    "Brushing": ["Twice a day or more", "Twice a day or more", "Once a day", "Less than daily"],
    "Interdental cleaning": ["Daily", "Sometimes", "Sometimes", "Rarely", "Never"],
    "Fluoride toothpaste": ["Yes", "Yes", "Yes", "Not sure"],
    "Sugary food and drink": ["Rarely", "A few times a week", "Daily", "Several times a day"],
    "Smoking": ["Never", "Never", "Never", "Ex-smoker", "Current smoker"],
    "Alcohol": ["None", "Within guidelines", "Within guidelines", "Above guidelines"],
}

TOOTH_NAME = {1: "Upper right", 2: "Upper left", 3: "Lower left", 4: "Lower right"}
MOLARS = [16, 17, 26, 27, 36, 37, 46, 47]
BACK_TEETH = MOLARS + [14, 15, 24, 25, 34, 35, 44, 45]
SURFACES = ["occlusal", "mesial-occlusal", "distal-occlusal", "MOD", "buccal"]


def tooth(number):
    return f"{TOOTH_NAME[number // 10]} {number % 10}"


# What the student writes up, by what the visit was for. {t} is a tooth, {s} a surface.
NOTES = {
    "examinations": [
        "New patient examination. Medical history taken and confirmed. Extra-oral: nothing abnormal. Soft tissues healthy. BPE 1/2/1 2/2/1. Bitewings taken; early enamel lesion {t} {s}, to monitor. Oral hygiene instruction given. Plan: scale and polish, review in 6 months.",
        "Examination. No complaints today. Soft tissues normal. BPE 2/2/2 2/3/2 with bleeding on probing lower anteriors. Caries {t} {s} on bitewing. Discussed diet and interdental cleaning. Plan: restore {t}, hygiene phase first.",
        "Routine examination. Existing restorations sound. Generalised plaque, mild gingivitis. BPE 1/1/1 1/2/1. No new caries clinically or on radiographs. Fluoride advice given. Recall 12 months.",
    ],
    "cleanings": [
        "Supragingival scale and polish, ultrasonic then hand instruments lower anteriors. Heavy calculus lingual lower incisors. Oral hygiene instruction with TePe brushes, sizes shown. Bleeding reduced compared with last visit. Review 3 months.",
        "Full mouth scale and polish. Plaque score 42 per cent, down from 61. Demonstrated modified Bass technique. Patient to continue interdental brushes daily. Reassess BPE at next visit.",
        "Hygiene phase visit 1. Supra and subgingival debridement upper right and lower right under local anaesthetic. Tolerated well. Lower left and upper left next visit.",
    ],
    "fillings": [
        "{t} {s} composite restoration. Local anaesthetic: infiltration, 2.2 ml lidocaine 2% with adrenaline 1:80,000. Rubber dam placed. Caries removed, pulp not exposed. Etch, bond, incremental composite shade A2. Occlusion checked and adjusted. Post-operative instructions given.",
        "{t} {s} caries. Inferior dental block, 2.2 ml lidocaine 2% with adrenaline. Cavity prepared, deep distally, Vitrebond lining placed. Sectional matrix, composite shade A3. Contact point good. Patient advised sensitivity may last a few days.",
        "Replacement of failed amalgam {t} {s}. Old restoration removed, secondary caries cleared. Restored in composite under rubber dam. Polished. Bite checked in excursions. Review at next examination.",
    ],
    "root_canals": [
        "{t} root canal treatment, first visit. Diagnosis: irreversible pulpitis. Block and infiltration given. Rubber dam. Access cavity, canals located, working lengths taken with apex locator and confirmed radiographically. Prepared to size 25, irrigated with sodium hypochlorite. Non-setting calcium hydroxide dressing, temporary restoration.",
        "{t} root canal treatment, second visit. Asymptomatic since last appointment. Dressing removed, canals irrigated and dried. Obturated with gutta-percha and sealer, cold lateral condensation. Post-operative radiograph shows good length and density. Core placed. Plan: cuspal coverage restoration.",
    ],
    "dentures": [
        "Primary impressions for upper and lower partial dentures in alginate, stock trays. Design discussed: cobalt chrome upper, acrylic lower. Shade and mould to be chosen at the next visit. Laboratory card completed.",
        "Jaw registration for upper complete and lower partial denture. Wax rims adjusted for lip support and occlusal plane. Freeway space 3 mm. Shade A3, mould selected with the patient. Sent for try-in.",
        "Denture fit. Upper partial acrylic denture seated after minor adjustment to the fitting surface at {t} region. Retention and stability good. Occlusion even. Instructions on insertion, removal and cleaning given. Review in 1 week.",
    ],
    "extractions": [
        "Extraction of {t}. Unrestorable, discussed options and consent obtained. Local anaesthetic: block and long buccal, 4.4 ml lidocaine 2% with adrenaline. Tooth elevated and delivered with forceps, roots complete. Haemostasis achieved. Written and verbal post-operative instructions given.",
        "Extraction of {t} retained root. Infiltration and palatal anaesthetic. Luxated and removed with root forceps, socket curetted and compressed. Haemostasis with bite pack. Advised on pain relief and to avoid rinsing today.",
    ],
}

# What a caller says, by what the call turns out to be about: (caller lines, summary).
CALLS = {
    "fillings": [
        (["Hi, a filling fell out of one of my back teeth a couple of days ago. It's sharp on my tongue and sensitive when I drink anything cold.",
          "Not really pain, more a twinge. I'd say three out of ten."],
         "Lost filling from a back tooth two days ago. Sharp edge and cold sensitivity, about 3/10. No swelling."),
        (["I've got a hole in a tooth on the bottom left. Food keeps getting stuck and it aches after sweet things.",
          "It's been a few weeks. No swelling, and I'm sleeping fine."],
         "Cavity lower left for several weeks, aches after sweet food and traps food. No swelling, sleep not disturbed."),
        (["I chipped the corner off a front tooth on a fork last night. It's rough and it looks awful.",
          "It doesn't hurt, it's just a bit sensitive to cold air."],
         "Chipped corner of a front tooth last night. Rough edge, mild sensitivity to cold air, no pain."),
    ],
    "extractions": [
        (["My dentist said a broken tooth at the back needs to come out but I couldn't get an appointment anywhere.",
          "It broke about a month ago. It aches on and off, maybe five out of ten when it flares up."],
         "Broken back tooth advised for removal a month ago. Intermittent ache, up to 5/10. No swelling reported."),
        (["I've got a wisdom tooth that keeps flaring up. The gum around it gets sore every few weeks.",
          "No, I can open my mouth fine and there's no swelling at the moment."],
         "Recurrent soreness around a wisdom tooth every few weeks. Currently settled, mouth opening normal, no swelling."),
    ],
    "dentures": [
        (["My bottom denture has snapped in half. I've only got the one set and I can't eat properly.",
          "No pain, it's just the plate that's broken."],
         "Lower denture fractured in two, only set. Difficulty eating, no pain."),
        (["I lost a couple of teeth last year and I'd like to ask about getting a plate made to fill the gaps.",
          "No, nothing hurts. It's the gaps when I smile, really."],
         "Enquiring about a partial denture for gaps left by teeth lost last year. No pain."),
    ],
    "root_canals": [
        (["I've had a throbbing toothache for three days. It kept me up last night and painkillers barely touch it.",
          "It's worse with hot drinks. No swelling in my face, and I can swallow fine."],
         "Throbbing toothache for three days, worse with heat, disturbing sleep, little relief from painkillers. No facial swelling."),
        (["A tooth that was filled years ago has started aching. It's tender when I bite on it and my old dentist mentioned a root filling.",
          "About a week now. It's a dull ache, four out of ten, and there's a small spot on the gum next to it."],
         "Previously filled tooth aching for a week, tender to bite, 4/10, small gum spot beside it. Root filling mentioned before."),
    ],
    "cleanings": [
        (["My gums bleed whenever I brush and I've been told I need a proper clean. It's been years since I had one.",
          "No pain. Just the bleeding, and my breath isn't great."],
         "Bleeding gums on brushing and no professional clean for years. No pain."),
        (["I've got a lot of hard build-up behind my bottom front teeth and I can't shift it with brushing.",
          "It's been building for a year or two. Nothing hurts."],
         "Hard deposits behind the lower front teeth for one to two years, not shifting with brushing. No pain."),
        (["My gums look like they're shrinking back and they bleed when I floss. A hygienist once said I'd need a deep clean.",
          "No pain, but a couple of teeth feel sensitive near the gum."],
         "Receding gums that bleed on flossing, sensitivity near the gum line on two teeth. Deep clean advised previously."),
    ],
    "examinations": [
        (["I haven't seen a dentist in about six years and I'd like a check-up. Nothing's wrong as far as I know.",
          "No pain at all, I just want everything looked at."],
         "No dental visit for six years, requesting a check-up. No symptoms."),
        (["I've just moved to Sheffield and can't find an NHS dentist. I'm happy to be seen by a student for a check-up.",
          "No problems, though one tooth feels a bit rough."],
         "New to the area, requesting a check-up with a student. One tooth feels rough, otherwise no symptoms."),
        (["My dental practice closed and I haven't been registered anywhere since. I'd just like a routine check.",
          "The last time was about two years ago. No pain or problems."],
         "Previous practice closed, last seen two years ago. Requesting a routine check-up, no symptoms."),
    ],
    "other": [
        (["I wanted to ask what your opening hours are over Christmas, and whether there's parking.",
          "No, I don't need an appointment."],
         "General enquiry about opening hours and parking. No clinical need stated."),
        (["Do you do teeth whitening, and how much is it?",
          "No, there's nothing wrong with my teeth. I just want them whiter."],
         "Asking about the cost of tooth whitening. No clinical problem reported."),
    ],
}
AGENT_OPENING = "Hello, you're through to the dental hospital's patient line. I'm an AI assistant and this call is recorded. What can we help you with today?"
AGENT_FOLLOW_UP = "Thank you. How long has that been going on, and is there any pain or swelling?"
AGENT_CLOSE = "Thanks, I've got that. I'll pass your details to the care team and you'll get a text shortly. If things get worse or you have swelling that affects your breathing or swallowing, call 999 or NHS 111."


_next_call = {}


def call_about(category):
    """The next (caller lines, summary) for a category, taking its variants in turn."""
    index = _next_call.get(category, 0)
    _next_call[category] = index + 1
    return CALLS[category][index % len(CALLS[category])]


def q(value):
    """A Python value as an SQL literal."""
    if value is None:
        return "NULL"
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, (int, float)):
        return str(value)
    if isinstance(value, (dict, list)) and not (isinstance(value, list) and all(isinstance(v, str) for v in value) and getattr(value, "as_array", False)):
        return "'" + json.dumps(value).replace("'", "''") + "'::jsonb"
    return "'" + str(value).replace("'", "''") + "'"


def text_array(values):
    return "ARRAY[" + ", ".join(q(v) for v in values) + "]::text[]"


def ts(moment):
    return q(moment.strftime("%Y-%m-%d %H:%M:%S+00"))


def at(day, hour, minute=0):
    # UK time is UTC in November and December.
    return datetime(day.year, day.month, day.day, hour, minute, tzinfo=timezone.utc)


def psql(sql, capture=False):
    result = subprocess.run(PSQL + (["-At"] if capture else ["-q"]), input=sql, text=True,
                            capture_output=True)
    if result.returncode != 0:
        sys.exit(result.stderr.strip() or "psql failed")
    return result.stdout


SEED_STUDENT_IDS = ", ".join(str(student[0]) for student in NEW_STUDENTS)
SEED_PATIENTS = "phone >= '07700 900200' AND phone <= '07700 900399'"
REMOVE = f"""
BEGIN;
DELETE FROM calls WHERE conversation_id LIKE 'seed-%';
DELETE FROM appointments WHERE patient_id IN (SELECT id FROM patients WHERE {SEED_PATIENTS});
DELETE FROM patients WHERE {SEED_PATIENTS};
DELETE FROM students WHERE id IN ({SEED_STUDENT_IDS});
COMMIT;
"""


def build():
    out = ["BEGIN;"]

    # ---- students
    students = {}  # number -> (name, clinic days, focus)
    for number, name, year, bay, focus, clinic_days in NEW_STUDENTS:
        passes = {target: random.randint(low, high) for target, (low, high) in PASSES_BY_YEAR[year].items()}
        passes = {target: count for target, count in passes.items() if count > 0}
        out.append(
            "INSERT INTO students (id, name, clinic_bay, year, passes, focus) VALUES "
            f"({number}, {q(name)}, {bay}, {year}, {q(passes)}, {text_array(focus)}::clinical_target[]);")
        students[number] = (name, clinic_days, focus)
    for row in psql("SELECT id, name, focus::text[] FROM students WHERE id IN (%s)"
                    % ", ".join(map(str, EXISTING_STUDENTS)), capture=True).splitlines():
        number, name, focus = row.split("|")
        students[int(number)] = (name, EXISTING_STUDENTS[int(number)], [f for f in focus.strip("{}").split(",") if f])

    # Times those students are already busy, so nothing is booked over a real appointment.
    busy = {}
    for row in psql("SELECT student_id, starts_at AT TIME ZONE 'UTC', ends_at AT TIME ZONE 'UTC' FROM appointments "
                    "WHERE status <> 'cancelled'", capture=True).splitlines():
        number, start, end = row.split("|")
        busy.setdefault(int(number), []).append(
            (datetime.fromisoformat(start).replace(tzinfo=timezone.utc),
             datetime.fromisoformat(end).replace(tzinfo=timezone.utc)))

    # ---- patients, six to a student
    people = PEOPLE[:]
    random.shuffle(people)
    patients = []
    phone = 200
    for number, (student_name, clinic_days, focus) in students.items():
        for _ in range(6):
            if not people:
                break
            name, sex, born = people.pop()
            # Most people come in for what their student is working on.
            treatment = random.choice(focus) if focus and random.random() < 0.7 else random.choice(TREATMENTS)
            if born > 1975 and treatment == "dentures":
                treatment = "fillings"
            availability = sorted(set(random.sample(clinic_days, random.choice([2, 3, 3]))
                                      + random.sample(DAYS, random.choice([0, 0, 1]))), key=DAYS.index)
            history = {"allergies": [], "medical_history": [], "medications": []}
            if random.random() < 0.28:
                substance, reaction, severity = random.choice(ALLERGIES)
                history["allergies"].append({"substance": substance, "reaction": reaction, "severity": severity})
            likelihood = 0.25 if born > 1990 else 0.55 if born > 1965 else 0.85
            for condition, note, medications in random.sample(CONDITIONS, 3):
                if random.random() < likelihood:
                    history["medical_history"].append({"name": condition, "note": note})
                    name_dose = random.choice(medications)
                    history["medications"].append({"name": name_dose[0], "dose": name_dose[1]})
                    likelihood *= 0.5
            patients.append({
                "name": name, "sex": sex, "student": number, "student_name": student_name,
                "dob": date(born, random.randint(1, 12), random.randint(1, 28)),
                "phone": f"07700 900{phone}", "treatment": treatment, "availability": availability,
                "address": f"{random.randint(2, 240)} {random.choice(STREETS)}, Sheffield "
                           f"{random.choice(DISTRICTS)} {random.randint(1, 9)}{random.choice('ABDEFGHJLNPQRSTUWXYZ')}{random.choice('ABDEFGHJLNPQRSTUWXYZ')}",
                "history": history, "visits": [], "teeth": {},
                # About a third reached the hospital through the phone line.
                "by_phone": random.random() < 0.34,
            })
            phone += 1

    # ---- appointments: each student's clinic days, two or three chairs' worth a day
    patterns = [[(9, 0, 120), (13, 30, 120)], [(9, 30, 90), (11, 15, 90), (14, 0, 120)],
                [(9, 15, 90), (13, 0, 120), (15, 15, 90)], [(10, 0, 120), (14, 0, 90)]]
    day = FIRST_DAY
    while day <= LAST_DAY:
        code = DAYS[day.weekday()] if day.weekday() < 5 else None
        for number, (_, clinic_days, _) in students.items():
            if code not in clinic_days:
                continue
            for hour, minute, length in random.choice(patterns):
                start = at(day, hour, minute)
                end = start + timedelta(minutes=length)
                if any(start < b_end and end > b_start for b_start, b_end in busy.get(number, [])):
                    continue
                # A patient of theirs who can come that day and was not seen in the last few days.
                free = [p for p in patients if p["student"] == number and code in p["availability"]
                        and all((day - v["start"].date()).days >= 6 for v in p["visits"])]
                if not free or random.random() < 0.12:
                    continue
                patient = min(free, key=lambda p: (len(p["visits"]), random.random()))
                if day < TODAY + timedelta(days=1):
                    status = random.choices(["completed", "did_not_attend", "cancelled"], [88, 7, 5])[0]
                else:
                    status = random.choices(["scheduled", "cancelled"], [96, 4])[0]
                patient["visits"].append({"start": start, "end": end, "status": status})
        day += timedelta(days=1)

    # ---- write patients, their visits, charts, calls and texts
    call_number = 0
    for p in patients:
        happened = [v for v in p["visits"] if v["status"] != "cancelled"]
        first = min((v["start"] for v in p["visits"]), default=at(TODAY, 9))
        registered = first - timedelta(days=random.randint(3, 9), hours=random.randint(1, 9), minutes=random.randint(0, 59))
        out.append(
            "INSERT INTO patients (name, date_of_birth, sex, phone, address, availability, student_id, "
            "allergies, medical_history, medications, created_at) VALUES ("
            f"{q(p['name'])}, {q(p['dob'].isoformat())}, {q(p['sex'])}, {q(p['phone'])}, {q(p['address'])}, "
            f"{text_array(p['availability'])}, {p['student']}, {q(p['history']['allergies'])}, "
            f"{q(p['history']['medical_history'])}, {q(p['history']['medications'])}, {ts(registered)});")
        patient_id = f"(SELECT id FROM patients WHERE phone = {q(p['phone'])})"

        # The course of treatment: an examination first, then what they came for.
        for index, visit in enumerate(sorted(p["visits"], key=lambda v: v["start"])):
            kind = "examinations" if index == 0 and p["treatment"] != "examinations" else p["treatment"]
            columns = {"patient_id": patient_id, "student_id": str(p["student"]),
                       "starts_at": ts(visit["start"]), "ends_at": ts(visit["end"]), "status": q(visit["status"])}
            if visit["status"] == "completed":
                number = random.choice(MOLARS if kind in ("root_canals", "extractions") else BACK_TEETH)
                if kind == "fillings":
                    p["teeth"][number] = ("filled", "")
                elif kind == "root_canals":
                    p["teeth"][number] = ("root_treated", "")
                elif kind == "extractions":
                    p["teeth"][number] = ("missing", "")
                elif kind == "examinations" and p["treatment"] in ("fillings", "root_canals", "extractions"):
                    p["teeth"][number] = ("to_extract" if p["treatment"] == "extractions" else "decay",
                                          "" if p["treatment"] == "extractions" else random.choice(SURFACES))
                outcomes = {kind: random.choices(["pass", "not_yet"], [82, 18])[0]}
                if kind in ("fillings", "root_canals", "extractions") and random.random() < 0.7:
                    outcomes["injections"] = random.choices(["pass", "not_yet"], [88, 12])[0]
                if index == 0 and random.random() < 0.6:
                    outcomes["gaining_consent"] = "pass"
                columns["notes"] = q(random.choice(NOTES[kind]).format(t=tooth(number), s=random.choice(SURFACES)))
                columns["reasons"] = text_array(random.sample(REASONS[kind], random.randint(1, len(REASONS[kind]))))
                columns["dental_health"] = q({question: random.choice(answers) for question, answers in DENTAL_HEALTH.items()}
                                             if index == 0 else {})
                columns["outcomes"] = q(outcomes)
                columns["signed_by"] = q(random.choice(SUPERVISORS))
                columns["signed_at"] = ts(visit["end"] + timedelta(minutes=random.randint(4, 25)))
            out.append(f"INSERT INTO appointments ({', '.join(columns)}) VALUES ({', '.join(columns.values())});")

        # Older work that was already in their mouth, on top of what was done here.
        if happened:
            for number in random.sample(BACK_TEETH, random.choice([0, 1, 1, 2, 3])):
                p["teeth"].setdefault(number, (random.choice(["filled", "filled", "filled", "crown"]), ""))
            if p["treatment"] == "dentures":
                for number in random.sample([14, 15, 16, 24, 25, 26, 35, 36, 45, 46, 47], random.randint(3, 6)):
                    p["teeth"][number] = ("missing", "")
            for number in random.sample([18, 28, 38, 48], random.choice([0, 0, 1, 2])):
                p["teeth"].setdefault(number, ("missing", ""))
        for number, (condition, note) in p["teeth"].items():
            out.append("INSERT INTO chart_teeth (patient_id, tooth, condition, note) VALUES "
                       f"({patient_id}, {number}, {q(condition)}, {q(note)});")

        # Those who came through the phone line: the call, its approval, and the booking text.
        if p["by_phone"] and p["visits"]:
            call_number += 1
            lines, summary = call_about(p["treatment"])
            # Calls come in at all hours, which is the point of the line.
            called = registered - timedelta(hours=random.randint(2, 30), minutes=random.randint(0, 59))
            transcript = "\n".join([f"Agent: {AGENT_OPENING}", f"Caller: {lines[0]}", f"Agent: {AGENT_FOLLOW_UP}",
                                    f"Caller: {lines[1]}", f"Agent: {AGENT_CLOSE}"])
            token = "%010x" % random.getrandbits(40)
            mobile = "+44" + p["phone"].replace(" ", "")[1:]
            approved = called + timedelta(hours=random.randint(1, 14), minutes=random.randint(0, 59))
            out.append(
                "INSERT INTO calls (conversation_id, caller_phone, contact_phone, patient_id, transcript, status, "
                "started_at, ended_at, confirmation_sms_at, category, summary, summary_started_at, approved_at, "
                "registration_token, registration_sms_at) VALUES ("
                f"{q('seed-%03d' % call_number)}, {q(mobile)}, {q(mobile)}, {patient_id}, {q(transcript)}, 'ended', "
                f"{ts(called)}, {ts(called + timedelta(minutes=random.randint(2, 5)))}, {ts(called + timedelta(minutes=6))}, "
                f"{q(p['treatment'])}, {q(summary)}, {ts(called + timedelta(minutes=5))}, {ts(approved)}, {q(token)}, {ts(approved)});")
            booked = min(p["visits"], key=lambda v: v["start"])
            when = f"{booked['start'].strftime('%A')} {booked['start'].day} {booked['start'].strftime('%B, %H:%M')} to {booked['end'].strftime('%H:%M')}"
            body = (f"Your appointment is booked with {p['student_name']}.\n\n{when}\n\n"
                    f"Need to change it? Reschedule here:\n{WEB_URL}/reschedule/{token}")
            out.append("INSERT INTO messages (patient_id, direction, body, created_at) VALUES "
                       f"({patient_id}, 'outbound', {q(body)}, {ts(registered + timedelta(minutes=4))});")

    # ---- calls still waiting on the Triage page, and two that were turned down
    waiting = [("fillings", 2, 14), ("extractions", 1, 52), ("root_canals", 0, 23), ("dentures", -1, 47),
               ("examinations", -3, 5), ("cleanings", -7, 31)]
    for category, hour, minute in waiting:
        call_number += 1
        lines, summary = call_about(category)
        called = at(TODAY, 8) + timedelta(hours=hour, minutes=minute) if hour >= 0 else at(TODAY, 0) + timedelta(hours=hour, minutes=minute)
        transcript = "\n".join([f"Agent: {AGENT_OPENING}", f"Caller: {lines[0]}", f"Agent: {AGENT_FOLLOW_UP}",
                                f"Caller: {lines[1]}", f"Agent: {AGENT_CLOSE}"])
        # No number on these, so approving one in the demo cannot text anybody.
        out.append(
            "INSERT INTO calls (conversation_id, transcript, status, started_at, ended_at, category, summary, "
            "summary_started_at) VALUES ("
            f"{q('seed-%03d' % call_number)}, {q(transcript)}, 'ended', {ts(called)}, {ts(called + timedelta(minutes=3))}, "
            f"{q(category)}, {q(summary)}, {ts(called + timedelta(minutes=3))});")
    for days_ago in (2, 5):
        call_number += 1
        lines, summary = call_about("other")
        called = at(TODAY - timedelta(days=days_ago), 19, 40)
        transcript = "\n".join([f"Agent: {AGENT_OPENING}", f"Caller: {lines[0]}", f"Agent: {AGENT_FOLLOW_UP}",
                                f"Caller: {lines[1]}", f"Agent: {AGENT_CLOSE}"])
        out.append(
            "INSERT INTO calls (conversation_id, transcript, status, started_at, ended_at, category, summary, "
            "summary_started_at, rejected_at) VALUES ("
            f"{q('seed-%03d' % call_number)}, {q(transcript)}, 'ended', {ts(called)}, {ts(called + timedelta(minutes=2))}, "
            f"'other', {q(summary)}, {ts(called + timedelta(minutes=2))}, {ts(called + timedelta(hours=13))});")

    out.append("COMMIT;")
    return "\n".join(out), len(patients), sum(len(p["visits"]) for p in patients), call_number


if __name__ == "__main__":
    if "--remove" in sys.argv:
        psql(REMOVE)
        print("Demo data removed.")
        sys.exit()
    if psql(f"SELECT count(*) FROM students WHERE id IN ({SEED_STUDENT_IDS})", capture=True).strip() != "0":
        sys.exit("The demo data is already there. Run with --remove first to start again.")
    sql, patients, appointments, calls = build()
    psql(sql)
    print(f"Added {len(NEW_STUDENTS)} students, {patients} patients, {appointments} appointments and {calls} calls.")
