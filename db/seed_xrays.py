#!/usr/bin/env python3
"""Adds sample panoramic X-rays to appointments already in the database, for demos.

Three go on the first appointments still to come, not yet analysed, so the
Analyse button has something to work on. Five go on the most recent signed
visits, each with a reading typed in and the detection model already run, so a
past record shows the two side by side.

    python3 db/seed_xrays.py            # add them
    python3 db/seed_xrays.py --remove   # take them out again

It needs the database (`docker compose up -d`), the API (`cd api && cargo run`)
and the detector (detector/README.md). Set API_URL if the API is not on
http://localhost:8080.

The images are from the DENTEX validation set (db/sample-xrays/README.md) and
the readings are that dataset's labels. None of it belongs to the patient it is
filed under, and every note says so.
"""

import json
import os
import subprocess
import sys
import urllib.parse
import urllib.request
from pathlib import Path

API_URL = os.environ.get("API_URL", "http://localhost:8080").rstrip("/")
IMAGES = Path(__file__).with_name("sample-xrays")
PSQL = ["docker", "compose", "exec", "-T", "db", "psql", "-U", "dental", "-d", "dental_triage",
        "-v", "ON_ERROR_STOP=1"]

# Ends every note, and is how --remove finds what this script added.
SAMPLE = "Sample image (DENTEX), not this patient."

# Not yet analysed: chosen because the model's boxes match the dataset's labels well.
UPCOMING = ["panoramic-1.jpg", "panoramic-2.jpg", "panoramic-3.jpg"]
# Already analysed: (file, the reading on the record, by FDI tooth number).
PAST = [
    ("panoramic-4.jpg", "Deep caries 36."),
    ("panoramic-5.jpg", "Caries 46. Deep caries 28. Periapical lesion 46."),
    ("panoramic-6.jpg", "Deep caries 37. Periapical lesion 38."),
    ("panoramic-7.jpg", "Caries 27, 36."),
    ("panoramic-8.jpg", "Nothing of note."),
]


def psql(sql, capture=False):
    result = subprocess.run(PSQL + (["-At"] if capture else ["-q"]), input=sql, text=True,
                            capture_output=True)
    if result.returncode != 0:
        sys.exit(result.stderr.strip() or "psql failed")
    return result.stdout


def post(path, body=None, content_type=None):
    request = urllib.request.Request(API_URL + path, data=body or b"", method="POST",
                                     headers={"Content-Type": content_type} if content_type else {})
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            return json.load(response)
    except urllib.error.HTTPError as error:
        sys.exit(f"POST {path} failed: {error.code} {error.read().decode()}")
    except urllib.error.URLError as error:
        sys.exit(f"Could not reach the API at {API_URL}: {error.reason}")


def appointments(where, order, count):
    """The first `count` appointments matching, one per patient, as (id, patient ID, label)."""
    rows = psql(
        "SELECT a.id, a.patient_id, to_char(a.starts_at, 'Dy DD Mon HH24:MI') || ', ' || p.name "
        "FROM appointments a JOIN patients p ON p.id = a.patient_id JOIN students s ON s.id = a.student_id "
        f"WHERE {where} AND NOT EXISTS (SELECT 1 FROM xrays x WHERE x.patient_id = a.patient_id) "
        f"ORDER BY {order}, s.clinic_bay LIMIT 40;", capture=True).splitlines()
    chosen, patients = [], set()
    for row in rows:
        appointment, patient, label = row.split("|", 2)
        if patient not in patients:
            patients.add(patient)
            chosen.append((appointment, patient, label))
    if len(chosen) < count:
        sys.exit(f"Only {len(chosen)} suitable appointments where {where}; {count} are needed.")
    return chosen[:count]


def upload(appointment, patient, file, note):
    query = urllib.parse.urlencode({"kind": "panoramic", "note": note, "appointment_id": appointment})
    return post(f"/patients/{patient}/xrays?{query}", (IMAGES / file).read_bytes(), "image/jpeg")["id"]


if __name__ == "__main__":
    if "--remove" in sys.argv:
        psql(f"DELETE FROM xrays WHERE note LIKE '%{SAMPLE}';")
        print("Sample X-rays removed.")
        sys.exit()
    if psql(f"SELECT count(*) FROM xrays WHERE note LIKE '%{SAMPLE}'", capture=True).strip() != "0":
        sys.exit("The sample X-rays are already there. Run with --remove first to start again.")

    upcoming = appointments("a.status = 'scheduled' AND a.starts_at > now()", "a.starts_at", len(UPCOMING))
    for (appointment, patient, label), file in zip(upcoming, UPCOMING):
        upload(appointment, patient, file, SAMPLE)
        print(f"To analyse:  {label}  /appointments/{appointment}")

    past = appointments("a.status = 'completed' AND a.signed_at IS NOT NULL AND a.starts_at < now()",
                        "a.starts_at DESC", len(PAST))
    for (appointment, patient, label), (file, reading) in zip(past, PAST):
        xray = upload(appointment, patient, file, f"{reading} {SAMPLE}")
        # Dated as taken during that visit, not today.
        psql(f"UPDATE xrays SET created_at = (SELECT starts_at + interval '20 minutes' FROM appointments "
             f"WHERE id = '{appointment}') WHERE id = '{xray}';")
        found = post(f"/xrays/{xray}/analyse")["findings"]
        print(f"Analysed ({len(found)} marked):  {label}  /appointments/{appointment}")
