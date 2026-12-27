"""
Données de santé des appareils (Apple Santé, Health Connect, montres…).

Trois formats acceptés, tous ramenés à {date: {pas, kcal_actives, fc_repos, sommeil_h, poids, seances}} :
  - JSON simple      : {"date": "2026-01-31", "pas": 8432, "poids": 71.2, …} (Raccourcis iPhone, Tasker…)
  - Health Auto Export (iOS) : {"data": {"metrics": […], "workouts": […]}}
  - export.zip / export.xml d'Apple Santé
"""

import re
import zipfile
from collections import defaultdict
from datetime import date, datetime, timedelta
from xml.etree.ElementTree import iterparse

LB = 0.45359237
KJ = 1 / 4.184
LIMITS = {"pas": (0, 200000), "kcal_actives": (0, 15000), "fc_repos": (25, 220),
          "sommeil_h": (0, 24), "poids": (30, 250)}
ALIASES = {
    "pas": "pas", "steps": "pas", "step_count": "pas",
    "kcal_actives": "kcal_actives", "active_energy": "kcal_actives", "calories_actives": "kcal_actives",
    "fc_repos": "fc_repos", "resting_heart_rate": "fc_repos",
    "sommeil_h": "sommeil_h", "sleep_hours": "sommeil_h",
    "poids": "poids", "weight": "poids", "weight_kg": "poids",
}
CUMULATIVE = ("pas", "kcal_actives")


class HealthError(ValueError):
    pass


def _one_number(s):
    s = re.sub(r"[\s\u00a0\u202f]", "", s)
    m = re.search(r"-?\d+(?:[.,]\d+)?", s)
    return float(m.group().replace(",", ".")) if m else None


def number(v):
    """« 8 432 », « 71,2 kg » ou une liste d'échantillons (une valeur par ligne, additionnées)."""
    if isinstance(v, bool) or v is None:
        return None
    if isinstance(v, (int, float)):
        return float(v)
    items = v if isinstance(v, list) else str(v).split("\n")
    vals = [x for x in (float(i) if isinstance(i, (int, float)) else _one_number(str(i)) for i in items)
            if x is not None]
    return sum(vals) if vals else None


def to_day(v):
    try:
        return date.fromisoformat(str(v)[:10]).isoformat()
    except ValueError:
        raise HealthError(f"Date invalide : {str(v)[:30]!r} (attendu : AAAA-MM-JJ)")


def _when(v):
    try:
        return datetime.strptime(str(v)[:19].replace("T", " "), "%Y-%m-%d %H:%M:%S")
    except ValueError:
        return None


def _set(day, key, value):
    if value is None:
        return
    lo, hi = LIMITS[key]
    if not lo <= value <= hi:
        raise HealthError(f"Valeur hors limites pour {key} : {value:g}")
    day[key] = round(value, 1) if key in ("poids", "sommeil_h") else round(value)


def sport_of(name):
    n = str(name).lower()
    if any(w in n for w in ("strength", "muscu", "coretraining", "core training", "renfo")):
        return "muscu"
    if any(w in n for w in ("pilates", "yoga", "barre")):
        return "pilates"
    return "cardio"


def _workout(name, start, minutes, kcal=None):
    if not minutes or not 1 <= minutes <= 1440:
        return None
    return {"nom": str(name)[:60] or "Séance", "sport": sport_of(name), "debut": str(start or "")[:16].replace("T", " "),
            "duree": round(minutes), "kcal": round(kcal) if kcal else None}


def parse_simple(d):
    day = {}
    for k, v in d.items():
        if k in ALIASES:
            _set(day, ALIASES[k], number(v))
    for w in d.get("seances") or []:
        if isinstance(w, dict):
            w = _workout(w.get("nom") or w.get("type") or "Séance", w.get("debut"), number(w.get("duree")), number(w.get("kcal")))
            if w:
                day.setdefault("seances", []).append(w)
    if not day:
        raise HealthError("Aucune donnée reconnue. Champs possibles : pas, poids, kcal_actives, fc_repos, sommeil_h, seances.")
    return {to_day(d.get("date") or date.today().isoformat()): day}


def parse_auto_export(d):
    raw = defaultdict(lambda: defaultdict(list))
    for m in d.get("metrics") or []:
        name, unit = m.get("name"), str(m.get("units") or "").lower()
        for p in m.get("data") or []:
            k = to_day(p.get("date"))
            if name == "sleep_analysis":
                v = number(p.get("totalSleep") or p.get("asleep"))
                if v:
                    raw[k]["sommeil_h"].append(v)
                continue
            v = number(p.get("qty") if p.get("qty") is not None else p.get("Avg"))
            if v is None:
                continue
            if name == "step_count":
                raw[k]["pas"].append(v)
            elif name == "active_energy":
                raw[k]["kcal_actives"].append(v * KJ if unit == "kj" else v)
            elif name in ("weight_body_mass", "body_mass"):
                raw[k]["poids"].append(v * LB if unit.startswith("lb") else v)
            elif name == "resting_heart_rate":
                raw[k]["fc_repos"].append(v)
    out = defaultdict(dict)
    for k, vals in raw.items():
        for key, l in vals.items():
            _set(out[k], key, sum(l) if key in CUMULATIVE + ("sommeil_h",) else l[-1])
    for w in d.get("workouts") or []:
        a, b = _when(w.get("start")), _when(w.get("end"))
        if not a or not b:
            continue
        e = w.get("activeEnergyBurned") or {}
        e = e if isinstance(e, dict) else {}
        kcal = number(e.get("qty"))
        if kcal and str(e.get("units")).lower() == "kj":
            kcal *= KJ
        w = _workout(w.get("name"), a.isoformat(), (b - a).total_seconds() / 60, kcal)
        if w:
            out[a.date().isoformat()].setdefault("seances", []).append(w)
    if not out:
        raise HealthError("Aucune donnée reconnue dans cet envoi.")
    return dict(out)


def parse_payload(d):
    if not isinstance(d, dict):
        raise HealthError("Un objet JSON est attendu.")
    if isinstance(d.get("data"), dict):
        return parse_auto_export(d["data"])
    return parse_simple(d)


def parse_apple_export(path, keep_days=400):
    """Lit export.zip (ou export.xml) en flux : ces fichiers font souvent plusieurs centaines de Mo."""
    if zipfile.is_zipfile(path):
        with zipfile.ZipFile(path) as z:
            xmls = [i for i in z.infolist() if i.filename.endswith(".xml") and "cda" not in i.filename.lower()]
            if not xmls:
                raise HealthError("Ce zip ne contient pas d'export Apple Santé.")
            with z.open(max(xmls, key=lambda i: i.file_size)) as f:
                return _parse_apple_xml(f, keep_days)
    with open(path, "rb") as f:
        return _parse_apple_xml(f, keep_days)


def _parse_apple_xml(f, keep_days):
    since = (date.today() - timedelta(days=keep_days)).isoformat()
    # iPhone et montre comptent les mêmes pas : on additionne par source,
    # puis on garde la source la plus complète du jour.
    sums = {k: defaultdict(lambda: defaultdict(float)) for k in ("pas", "kcal_actives", "sommeil_h")}
    last, workouts = defaultdict(dict), defaultdict(list)
    try:
        it = iterparse(f, events=("start", "end"))
        _, root = next(it)
        if root.tag != "HealthData":
            raise HealthError("Ce fichier n'est pas un export Apple Santé.")
        depth = 0
        for ev, el in it:
            if ev == "start":
                depth += 1
                continue
            depth -= 1
            if depth:
                continue
            a, t = el.attrib, el.get("type", "").replace("HKQuantityTypeIdentifier", "")
            start = a.get("startDate", "")
            if el.tag == "Record" and start[:10] >= since:
                k, src, unit = start[:10], a.get("sourceName", ""), a.get("unit", "").lower()
                if t == "StepCount":
                    sums["pas"][k][src] += float(a["value"])
                elif t == "ActiveEnergyBurned":
                    sums["kcal_actives"][k][src] += float(a["value"]) * (KJ if unit == "kj" else 1)
                elif t == "BodyMass":
                    last[k]["poids"] = float(a["value"]) * (LB if unit.startswith("lb") else 1)
                elif t == "RestingHeartRate":
                    last[k]["fc_repos"] = float(a["value"])
                elif t == "HKCategoryTypeIdentifierSleepAnalysis" and "Asleep" in a.get("value", ""):
                    s, e = _when(start), _when(a.get("endDate"))
                    if s and e:
                        sums["sommeil_h"][e.date().isoformat()][src] += (e - s).total_seconds() / 3600
            elif el.tag == "Workout" and start[:10] >= since:
                m = float(a.get("duration") or 0) * {"s": 1 / 60, "sec": 1 / 60, "hr": 60, "h": 60}.get(a.get("durationUnit"), 1)
                kcal = float(a.get("totalEnergyBurned") or 0) or next(
                    (float(s.get("sum") or 0) * (KJ if s.get("unit", "").lower() == "kj" else 1)
                     for s in el.iter("WorkoutStatistics") if s.get("type", "").endswith("ActiveEnergyBurned")), 0)
                w = _workout(a.get("workoutActivityType", "").replace("HKWorkoutActivityType", ""), start, m, kcal)
                if w:
                    workouts[start[:10]].append(w)
            root.clear()
    except HealthError:
        raise
    except Exception as e:  # XML tronqué, attribut manquant…
        raise HealthError(f"Export Apple Santé illisible ({type(e).__name__}).") from e

    out = defaultdict(dict)

    def put(k, key, v):
        try:
            _set(out[k], key, v)
        except HealthError:
            pass  # une mesure aberrante ne doit pas bloquer tout l'import
    for key, days in sums.items():
        for k, by_src in days.items():
            put(k, key, max(by_src.values()))
    for k, vals in last.items():
        for key, v in vals.items():
            put(k, key, v)
    for k, w in workouts.items():
        out[k]["seances"] = w
    return {k: v for k, v in out.items() if v}


def merge(data, days):
    """Fusionne dans le magasin nutrition. Une pesée saisie à la main n'est jamais écrasée."""
    now = datetime.now().isoformat(timespec="seconds")
    for k, new in days.items():
        new = dict(new)
        kg = new.pop("poids", None)
        if kg and (k not in data["poids"] or data["poids"][k].get("source") == "sante"):
            data["poids"][k] = {"date": k, "kg": kg, "source": "sante"}
        cur = data["sante"].setdefault(k, {})
        for key, v in new.items():
            if key == "seances":
                old = {(w["debut"], w["nom"]): w for w in cur.get("seances", [])}
                old.update({(w["debut"], w["nom"]): w for w in v})
                cur["seances"] = sorted(old.values(), key=lambda w: w["debut"])
            else:
                # Un envoi partiel (compteur en cours de journée) ne fait pas reculer le total.
                cur[key] = max(cur.get(key, 0), v) if key in CUMULATIVE else v
        cur["maj"] = now
    sync_weight(data)


def sync_weight(data):
    """Le poids du profil suit toujours la dernière pesée."""
    if data["poids"] and data.get("profil"):
        data["profil"]["poids"] = data["poids"][max(data["poids"])]["kg"]
