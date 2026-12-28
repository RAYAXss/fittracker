"""Calculs d'entraînement : charges conseillées, 1RM, séances par jour. Fonctions pures."""

import re
from collections import defaultdict

# Charge de départ en part du poids du corps, pour 8 à 12 répétitions (homme débutant).
# Haltères : charge par haltère. Volontairement prudent : c'est un point de départ à ajuster.
START = {
    "Développé couché": .50, "Développé incliné haltères": .15, "Écarté haltères": .08,
    "Pec Deck Machine": .35, "Chest Press Machine": .40, "Cable Crossover": .12,
    "Rowing haltère": .20, "Soulevé de terre": .70, "Rowing barre": .40, "Lat Pulldown": .50,
    "Rowing assis machine": .45, "Face Pull": .15, "Développé militaire": .30,
    "Élévations latérales": .06, "Élévations frontales": .06, "Arnold Press": .12,
    "Shoulder Press Machine": .30, "Curl barre": .20, "Curl haltères": .10, "Curl marteau": .11,
    "Curl poulie basse": .20, "Skull Crusher": .18, "Extension au-dessus tête": .15,
    "Extension poulie haute": .20, "Squat": .60, "Leg Press": 1.10, "Leg Extension": .40,
    "Leg Curl couché": .30, "Romanian Deadlift": .50, "Fentes": .15, "Hip Thrust": .60,
    "Mollets debout machine": .60, "Mollets assis machine": .35, "Crunch poulie haute": .30,
}
LOWER = {"Jambes", "Fessiers", "Mollets"}


def e1rm(weight, reps):
    """1RM estimé (Epley). Peu fiable au-delà de 12 répétitions."""
    if not weight or not reps or not 1 <= reps <= 12:
        return None
    return round(weight if reps == 1 else weight * (1 + reps / 30), 1)


def round_load(kg):
    step = 1 if kg < 12 else 2.5
    return max(1, round(kg / step) * step)


def rep_range(target):
    n = [int(x) for x in re.findall(r"\d+", str(target or ""))]
    return (n[0], n[-1]) if n and "s" not in str(target).lower().replace("reps", "") else None


def suggest(exercise, target_reps, logs, profil):
    """Charge conseillée : double progression sur l'historique, sinon estimation selon le corps."""
    if exercise.get("category") not in ("free_weight", "machine"):
        return None
    lower = exercise.get("muscle_group") in LOWER
    rng = rep_range(target_reps)
    for log in sorted(logs, key=lambda l: (l.get("log_date", ""), l.get("created_at", "")), reverse=True):
        sets = [s for s in log.get("sets", []) if s.get("exercise_id") == exercise["id"] and s.get("weight") and s.get("reps")]
        if not sets:
            continue
        top = max(s["weight"] for s in sets)
        reps = [s["reps"] for s in sets if s["weight"] == top]
        last = f"Dernière fois : {top:g} kg × {'/'.join(map(str, reps))}"
        if rng and min(reps) >= rng[1]:
            step = 1 if top < 12 else 5 if lower else 2.5
            return {"poids": top + step, "source": "progression", "texte": f"{last}. Objectif atteint, on monte."}
        if rng and max(reps) < rng[0]:
            return {"poids": round_load(top * .95), "source": "progression", "texte": f"{last}. Sous l'objectif, on allège."}
        return {"poids": top, "source": "progression", "texte": f"{last}. Même charge, vise plus de répétitions."}

    coef, kg = START.get(exercise.get("name")), (profil or {}).get("poids")
    if not coef or not kg:
        return None
    if (profil.get("sexe") or "f") == "f":
        coef *= .75 if lower else .6
    if (profil.get("age") or 0) >= 50:
        coef *= .85
    return {"poids": round_load(kg * coef), "source": "corps",
            "texte": "Point de départ estimé selon ton poids, ton sexe et ton âge. Ajuste si c'est trop lourd."}


def session_minutes(log, timed=()):
    """Durée chronométrée, sinon les minutes saisies (cardio, mobilité) et environ 3 min par série, repos compris."""
    if log.get("duration_min"):
        return log["duration_min"]
    total = sum((s.get("reps") or 0) if s.get("exercise_id") in timed else 3 for s in log.get("sets", []))
    return min(180, max(10, total))


def by_day(logs, sessions, timed=()):
    out = defaultdict(list)
    for l in logs:
        session = sessions.get(l.get("session_id"), {})
        out[l["log_date"][:10]].append({
            "nom": session.get("name", "Séance libre"), "sport": session.get("sport", "muscu"),
            "duree": session_minutes(l, timed), "series": len(l.get("sets", [])),
            "volume": round(sum((s.get("weight") or 0) * (s.get("reps") or 0) for s in l.get("sets", []))),
            **({"intens": session["intens"]} if session.get("intens") else {})})
    return dict(out)
