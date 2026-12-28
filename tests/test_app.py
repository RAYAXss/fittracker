import io
import os
import sys
import tempfile
import zipfile
from datetime import date, timedelta
from pathlib import Path

os.environ["FITTRACKER_DATA_DIR"] = tempfile.mkdtemp()
for k in ("APP_PASSWORD", "ANTHROPIC_API_KEY", "SMTP_HOST"):
    os.environ[k] = ""  # défini mais vide : .env ne peut pas le remplacer
sys.path.insert(0, str(Path(__file__).parent.parent))

import pytest

import app as fit
import health
import nutrition
import store
import training

D = date.today().isoformat()


@pytest.fixture
def c():
    for f in store.DATA_DIR.iterdir():
        f.unlink()
    fit.init_data()
    return fit.app.test_client()


def sync(c, body, token=None):
    return c.post("/api/health/sync", json=body, headers={"Authorization": f"Bearer {token or store.health_token()}"})


# ── Nutrition ──

def test_documents_round_trip(c):
    assert c.put(f"/api/nutrition/jours/{D}", json={"repas": [{"kcal": 500}]}).status_code == 200
    assert c.get("/api/nutrition/state").json["jours"][D]["repas"][0]["kcal"] == 500
    c.delete(f"/api/nutrition/jours/{D}")
    assert D not in c.get("/api/nutrition/state").json["jours"]


@pytest.mark.parametrize("path", ["sante/2026-01-01", "jours/../x", "jours/hier", "jours", "profil/2026-01-01"])
def test_unknown_documents_are_refused(c, path):
    assert c.put(f"/api/nutrition/{path}", json={}).status_code == 404


def test_profile_weight_follows_latest_weighing(c):
    c.put("/api/nutrition/poids/2026-01-02", json={"date": "2026-01-02", "kg": 70})
    c.put("/api/nutrition/profil", json={"poids": 80, "taille": 175})
    assert c.get("/api/nutrition/state").json["profil"]["poids"] == 70


def test_corrupt_file_is_never_overwritten(c):
    (store.DATA_DIR / "nutrition.json").write_text("{oups")
    assert c.put("/api/nutrition/profil", json={}).status_code == 500
    assert (store.DATA_DIR / "nutrition.json").read_text() == "{oups"


def test_backup_restores(c):
    c.put(f"/api/nutrition/jours/{D}", json={"repas": []})
    saved = c.get("/api/nutrition/backup").json
    c.delete(f"/api/nutrition/jours/{D}")
    assert c.post("/api/nutrition/restore", json=saved).status_code == 200
    assert D in store.load()["jours"]
    assert c.post("/api/nutrition/restore", json={"x": 1}).status_code == 400


def test_ai_and_mail_say_when_not_configured(c, monkeypatch):
    monkeypatch.setattr(nutrition, "ai_ready", lambda: False)
    assert c.post("/api/ai", json={"prompt": "x"}).json["error"] == "no_sample"
    assert c.post("/api/nutrition/mail", json={}).json["error"] == "mail_not_configured"


def test_password_protects_all_but_health_sync(c, monkeypatch):
    monkeypatch.setenv("APP_PASSWORD", "secret")
    assert c.get("/").status_code == 401
    assert c.get("/api/health/token").status_code == 401
    assert c.get("/", auth=("moi", "secret")).status_code == 200
    assert sync(c, {"pas": 10}).status_code == 200
    assert sync(c, {"pas": 10}, "faux").status_code == 401


# ── Santé ──

@pytest.mark.parametrize("v,n", [("8 432", 8432), ("8\u202f432", 8432), ("71,2 kg", 71.2), ("100\n250", 350), ([1, 2], 3), (12, 12), ("", None)])
def test_numbers_from_phones(v, n):
    assert health.number(v) == n


def test_sync_merges_and_keeps_highest_counter(c):
    sync(c, {"date": D, "pas": "9 000", "poids": "71,2 kg"})
    sync(c, {"date": D, "pas": 3000, "fc_repos": 58})
    s = store.load()
    assert (s["sante"][D]["pas"], s["sante"][D]["fc_repos"], s["poids"][D]["kg"]) == (9000, 58, 71.2)


def test_manual_weighing_wins_over_device(c):
    c.put(f"/api/nutrition/poids/{D}", json={"date": D, "kg": 70})
    sync(c, {"date": D, "poids": 75})
    assert store.load()["poids"][D]["kg"] == 70


@pytest.mark.parametrize("body", [{}, {"pas": -5}, {"poids": 900}, {"date": "demain", "pas": 1}, [1]])
def test_bad_health_data_is_refused(c, body):
    assert sync(c, body).status_code == 400
    assert store.load()["sante"] == {}


def test_health_auto_export_format(c):
    r = sync(c, {"data": {"metrics": [
        {"name": "step_count", "units": "count", "data": [{"date": f"{D} 08:00:00 +0100", "qty": 1000}, {"date": f"{D} 09:00:00 +0100", "qty": 500}]},
        {"name": "active_energy", "units": "kJ", "data": [{"date": f"{D} 08:00:00 +0100", "qty": 418.4}]},
        {"name": "weight_body_mass", "units": "lb", "data": [{"date": f"{D} 08:00:00 +0100", "qty": 154.3}]}],
        "workouts": [{"name": "Running", "start": f"{D} 08:00:00 +0100", "end": f"{D} 08:30:00 +0100"}]}})
    assert r.status_code == 200
    s = store.load()
    assert (s["sante"][D]["pas"], s["sante"][D]["kcal_actives"], s["poids"][D]["kg"]) == (1500, 100, 70)
    assert s["sante"][D]["seances"][0]["duree"] == 30 and s["sante"][D]["seances"][0]["sport"] == "cardio"


def apple_zip():
    y = (date.today() - timedelta(days=1)).isoformat()
    rec = lambda t, src, v, unit="count": (f'<Record type="{t}" sourceName="{src}" unit="{unit}" startDate="{y} 08:00:00 +0100" '
                                           f'endDate="{y} 08:10:00 +0100" value="{v}"><MetadataEntry key="k" value="v"/></Record>')
    q = "HKQuantityTypeIdentifier"
    xml = ('<?xml version="1.0"?><!DOCTYPE HealthData [<!ELEMENT HealthData ANY>]><HealthData locale="fr_FR"><Me/>'
           + rec(q + "StepCount", "iPhone", 3000) + rec(q + "StepCount", "Watch", 2000) + rec(q + "StepCount", "Watch", 2500)
           + rec(q + "BodyMass", "Balance", 71.24, "kg")
           + f'<Workout workoutActivityType="HKWorkoutActivityTypeTraditionalStrengthTraining" duration="45" durationUnit="min" startDate="{y} 18:00:00 +0100">'
             f'<WorkoutStatistics type="{q}ActiveEnergyBurned" sum="300" unit="kcal"/></Workout>'
           + '<Record type="' + q + 'StepCount" sourceName="iPhone" unit="count" startDate="2015-01-01 08:00:00 +0100" value="9"/></HealthData>')
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("apple_health_export/exportation.xml", xml)
        z.writestr("apple_health_export/export_cda.xml", "<x/>" * 5000)
    buf.seek(0)
    return y, buf


def test_apple_export_does_not_double_count_watch_and_phone(c):
    y, buf = apple_zip()
    r = c.post("/api/health/import", data={"file": (buf, "export.zip")})
    assert r.json == {"ok": True, "jours": 1}
    s = store.load()
    assert s["sante"][y]["pas"] == 4500 and s["poids"][y]["kg"] == 71.2
    assert s["sante"][y]["seances"][0] == {"nom": "TraditionalStrengthTraining", "sport": "muscu", "debut": f"{y} 18:00", "duree": 45, "kcal": 300}


def test_apple_import_rejects_other_files(c):
    assert c.post("/api/health/import", data={"file": (io.BytesIO(b"bonjour"), "x.zip")}).status_code == 400


# ── Entraînement ──

BENCH = {"id": "b", "name": "Développé couché", "category": "free_weight", "muscle_group": "Pectoraux"}
log = lambda w, *reps: {"log_date": D, "sets": [{"exercise_id": "b", "weight": w, "reps": r} for r in reps]}


def test_first_load_depends_on_body():
    man = training.suggest(BENCH, "8-10", [], {"poids": 80, "sexe": "h", "age": 30})
    woman = training.suggest(BENCH, "8-10", [], {"poids": 60, "sexe": "f", "age": 30})
    assert (man["poids"], woman["poids"]) == (40, 17.5)
    assert training.suggest(BENCH, "8-10", [], None) is None


@pytest.mark.parametrize("reps,expected", [((10, 10), 62.5), ((10, 8), 60), ((6, 5), 57.5)])
def test_progression_from_history(reps, expected):
    assert training.suggest(BENCH, "8-10", [log(60, *reps)], None)["poids"] == expected


def test_week_programs_have_one_session_per_day(c):
    by_id = {p["id"]: p for p in c.get("/api/programs").json}
    for pid in ("semaine7", "maison7"):
        s = by_id[pid]["sessions"]
        assert [x["day_of_week"] for x in s] == ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"]
        assert all(x["exercises"] and all(e["exercise_name"] != "?" for e in x["exercises"]) for x in s)
        assert [len(x["exercises"]) for x in s] == [len(w[4]) for w in dict((p[0], p[3]) for p in fit.WEEK_PROGRAMS)[pid]]


def test_week_programs_added_once_to_existing_data(c):
    before = fit.read_json(fit.PROGRAMS_FILE, [])
    fit.write_json(fit.PROGRAMS_FILE, before[:2])
    fit.init_data(); fit.init_data()
    after = fit.read_json(fit.PROGRAMS_FILE, [])
    assert after[:2] == before[:2] and [p["id"] for p in after[2:]] == ["semaine7", "maison7"]
    names = [e["name"] for e in fit.read_json(fit.EXERCISES_FILE, [])]
    assert len(names) == len(set(names))


def test_cardio_session_counts_minutes(c):
    s = next(p for p in c.get("/api/programs").json if p["id"] == "semaine7")["sessions"][2]
    sets = [{"exercise_id": e["exercise_id"], "reps": n} for e, n in zip(s["exercises"], (30, 10))]
    c.post("/api/logs", json={"session_id": s["id"], "log_date": D, "sets": sets})
    w = c.get("/api/nutrition/state").json["entrainements"][D][0]
    assert (w["sport"], w["intens"], w["duree"]) == ("cardio", "leger", 40)


def test_e1rm():
    assert training.e1rm(100, 1) == 100 and training.e1rm(90, 10) == 120 and training.e1rm(50, 20) is None


def test_logged_workout_reaches_nutrition_and_excel(c):
    s = c.get("/api/programs").json[0]["sessions"][0]
    ex = s["exercises"][0]["exercise_id"]
    c.post("/api/logs", json={"session_id": s["id"], "log_date": D, "duration_min": 50, "sets": [{"exercise_id": ex, "weight": 60, "reps": 10}]})
    assert c.get("/api/nutrition/state").json["entrainements"][D] == [{"nom": s["name"], "sport": "muscu", "duree": 50, "series": 1, "volume": 600}]
    assert c.get("/api/stats/personal_records").json[0]["e1rm"] == 80
    assert ex in c.get(f"/api/suggestions/{s['id']}").json
    assert c.get("/api/export/excel").status_code == 200
