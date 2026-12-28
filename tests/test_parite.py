"""Le moteur du téléphone (static/js/local.js) doit répondre comme le serveur (app.py)."""
import json
import shutil
import subprocess
from datetime import date, timedelta
from pathlib import Path

import pytest

from test_app import c, D  # noqa: F401  (réglages de test et client Flask)
import store
import training

RACINE = Path(__file__).parent.parent
pytestmark = pytest.mark.skipif(not shutil.which("node"), reason="Node.js absent")


def telephone(requetes, google=()):
    base = {"exercises": store._read("exercises.json", []), "programs": store._read("programs.json", []), "depart": training.START}
    entree = json.dumps({"base": base, "requetes": requetes, "google": list(google), "codeLocal": str(RACINE / "static/js/local.js")})
    p = subprocess.run(["node", str(RACINE / "tests/parite.mjs")], input=entree, capture_output=True, text=True, timeout=60)
    assert p.returncode == 0, p.stderr
    return json.loads(p.stdout)


def propre(x):
    """Ignore ce qui diffère par nature : identifiants tirés au hasard, heures, présentation des graphiques."""
    if isinstance(x, dict):
        return {k: propre(v) for k, v in x.items() if k not in ("id", "created_at", "maj")}
    return [propre(v) for v in x] if isinstance(x, list) else x


def test_same_answers(c):
    ex = {e["name"]: e["id"] for e in c.get("/api/exercises").json}
    prog = {p["name"]: p for p in c.get("/api/programs").json}
    fb = prog["Full Body 3j/semaine"]
    jour = lambda n: (date.today() - timedelta(days=n)).isoformat()
    serie = lambda nom, w, r, n=1: {"exercise_id": ex[nom], "set_number": n, "weight": w, "reps": r, "figure": ""}
    sid = fb["sessions"][0]["id"]
    req = [("PUT", "/api/nutrition/profil", {"sexe": "f", "age": 52, "taille": 170, "poids": 70})]
    req += [("GET", f"/api/suggestions/{s['id']}", None) for p in prog.values() for s in p["sessions"]]
    req += [("POST", "/api/logs", {"session_id": sid, "program_id": fb["id"], "log_date": jour(d), "duration_min": m, "sets": [
        serie("Développé couché", w, r), serie("Développé couché", w, r, 2), serie("Squat", 10, 9), serie("Tractions", None, 7), serie("Leg Press", 97.5, 4)]})
        for d, m, w, r in ((400, 45, 30, 8), (9, None, 32.5, 9), (2, 52.4, 35, 10), (0, 900, 40, 4))]
    req += [("GET", u, None) for u in (f"/api/suggestions/{sid}", "/api/logs?limit=3", "/api/stats/summary", "/api/stats/personal_records",
                                       "/api/nutrition/state", "/api/suggestions/inconnu")]
    req += [("PUT", f"/api/nutrition/poids/{jour(1)}", {"date": jour(1), "kg": 68.4}), ("PUT", f"/api/nutrition/jours/{D}", {"date": D, "pas": 5, "repas": []}),
            ("PUT", "/api/nutrition/jours/pas-une-date", {}), ("PUT", "/api/nutrition/profil", []), ("DELETE", f"/api/nutrition/jours/{D}", None),
            ("POST", "/api/nutrition/restore", {"x": 1}), ("POST", "/api/nutrition/restore", {"jours": {"hier": {}}}),
            ("POST", "/api/nutrition/restore", {"entrainement": {"logs": [{"id": "a1", "log_date": jour(3), "sets": []}]}}),
            ("GET", "/api/nutrition/state", None), ("GET", "/api/exercises", None), ("GET", "/api/programs", None)]
    tel = telephone(req)["out"]
    for (m, url, body), (statut, rep) in zip(req, tel):
        r = c.open(url, method=m, json=body) if body is not None else c.open(url, method=m)
        attendu = {k: v for k, v in r.json.items() if k != "config"} if url.endswith("state") else r.json
        rep = {k: v for k, v in rep.items() if k != "config"} if url.endswith("state") else rep
        assert statut == r.status_code, (m, url, rep)
        if statut == 200:
            assert propre(rep) == propre(attendu), (m, url)


def test_same_charts(c):
    ex = {e["name"]: e["id"] for e in c.get("/api/exercises").json}
    logs = [("POST", "/api/logs", {"log_date": j, "sets": [{"exercise_id": ex["Squat"], "weight": w, "reps": 4}, {"exercise_id": ex["Curl barre"], "weight": 20, "reps": 10}]})
            for j, w in (("2024-12-30", 60), ("2025-01-02", 62.5), ("2026-01-01", 70))]  # semaines à cheval sur deux années
    noms = ("weekly_volume", "muscle_distribution", "heatmap", "pr_bars", f"exercise_progress/{ex['Squat']}")
    vide = telephone([("GET", f"/api/charts/{n}", None) for n in noms])["out"]
    assert all(r == [200, {}] for r in vide)
    tel = telephone(logs + [("GET", f"/api/charts/{n}", None) for n in noms])["out"][len(logs):]
    for _, u, b in logs:
        c.post(u, json=b)
    for n, (_, rep) in zip(noms, tel):
        att = c.get(f"/api/charts/{n}").json["data"]
        for a, b in zip(att, rep["data"], strict=True):
            for k in ("x", "y", "z", "labels", "values"):
                assert a.get(k) == b.get(k), (n, k)


OUI = {"statut": 200, "corps": {"candidates": [{"finishReason": "STOP", "content": {"parts": [{"text": "{}"}]}}]}}
LISTE = {"statut": 200, "corps": {"models": [{"name": "models/gemini-flash-latest", "supportedGenerationMethods": ["generateContent"]}]}}
E = lambda s, m, **d: {"statut": s, "corps": {"error": {"message": m, **d}}}


@pytest.mark.parametrize("reponses, code", [
    ([OUI], None),
    ([E(503, "overloaded"), OUI], None),
    ([E(503, "overloaded"), E(503, "overloaded"), OUI], None),              # modèle de secours
    ([E(400, "thinking level is not supported"), OUI], None),               # réglages retirés
    ([E(429, "Quota exceeded, limit: 0"), E(429, "x")], "no_quota"),        # la première cause est gardée
    ([E(400, "User location is not supported for the API use.")], "region"),
    ([E(403, "Requests from referer <empty> are blocked.")], "key_restricted"),
    ([E(403, "Generative Language API has not been used in project 1 before or it is disabled.")], "api_disabled"),
    ([E(403, "Your API key was reported as leaked.")], "key_leaked"),
])
def test_google_key_same_outcome(c, monkeypatch, reponses, code):
    import io
    import ai
    put = {"fournisseur": "google", "cle": '\u200b "cle-google-1234"\n'}
    r = telephone([("PUT", "/api/ai/config", put), ("GET", "/api/nutrition/backup", None)], [LISTE, *reponses])
    statut, tel = r["out"][0]
    assert statut == 200 and all(a["cle"] == "cle-google-1234" and "cle-google" not in a["url"] for a in r["appels"])
    assert "cle-google" not in json.dumps(r["out"][1])
    file = [LISTE, *reponses]

    def faux(req, timeout, context):
        x = file.pop(0)
        f = io.BytesIO(json.dumps(x["corps"]).encode())
        if x["statut"] != 200:
            raise ai.urllib.error.HTTPError(req.full_url, x["statut"], "", {}, f)
        return f
    monkeypatch.setattr(ai.urllib.request, "urlopen", faux)
    monkeypatch.setattr(ai.time, "sleep", lambda s: None)
    srv = c.put("/api/ai/config", json=put).json
    assert tel == srv
    assert srv["test"]["ok"] is (code is None) and srv["test"].get("error") == code
