"""Nutrition (ex-Atlas) : état synchronisé, IA, e-mail de courses, réception des données de santé."""

import hmac
import os
import re
import smtplib
import tempfile
from email.message import EmailMessage

from flask import Blueprint, current_app, jsonify, request

import ai
import health
import store

bp = Blueprint("nutrition", __name__)

SINGLE = ("profil", "semaine", "menus")
BY_DATE = ("jours", "poids", "hebdo")
DATE_RE = re.compile(r"\d{4}-\d{2}-\d{2}")

AI_STATUS = {"bad_request": 400, "bad_key": 400, "no_sample": 503, "rate_limited": 429, "timeout": 504}


def err(code, status, message=""):
    return jsonify({"error": code, "message": message}), status


# ── État ──────────────────────────────────────────────────────────────────

@bp.get("/api/nutrition/state")
def state():
    data = store.load()
    return jsonify({**data, "entrainements": current_app.training_by_day(),
                    "config": {"ia": bool(ai.active()), "mail": mail_ready()}})


@bp.route("/api/nutrition/<kind>", methods=["PUT", "DELETE"])
@bp.route("/api/nutrition/<kind>/<key>", methods=["PUT", "DELETE"])
def write_doc(kind, key=None):
    if not (kind in SINGLE and key is None or kind in BY_DATE and key and DATE_RE.fullmatch(key)):
        return err("not_found", 404)
    body = None
    if request.method == "PUT":
        body = request.get_json(silent=True)
        if not isinstance(body, dict):
            return err("bad_request", 400, "Un objet JSON est attendu.")
    with store.edit() as data:
        if kind in SINGLE:
            data[kind] = body
        elif body is None:
            data[kind].pop(key, None)
        else:
            data[kind][key] = body
        health.sync_weight(data)
    return jsonify({"ok": True})


@bp.get("/api/nutrition/backup")
def backup():
    r = jsonify({**store.load(), "entrainement": store.training()})
    r.headers["Content-Disposition"] = "attachment; filename=fittracker_nutrition.json"
    return r


@bp.post("/api/nutrition/restore")
def restore():
    """Restaure une sauvegarde. Les jours présents sont remplacés, les autres conservés."""
    body = request.get_json(silent=True)
    if not isinstance(body, dict) or not any(body.get(k) for k in (*store.EMPTY, "entrainement")):
        return err("bad_request", 400, "Ce fichier n'est pas une sauvegarde FitTracker.")
    for k in store.EMPTY:
        if body.get(k) is not None and not isinstance(body[k], dict):
            return err("bad_request", 400, f"Section « {k} » invalide.")
    for k in (*BY_DATE, "sante"):
        if any(not DATE_RE.fullmatch(d) or not isinstance(v, dict) for d, v in (body.get(k) or {}).items()):
            return err("bad_request", 400, f"Section « {k} » invalide.")
    tr = body.get("entrainement") or {}
    if not isinstance(tr, dict) or any(
            not isinstance(l, list) or any(not isinstance(x, dict) or not isinstance(x.get("id"), str) for x in l)
            for l in (tr.get(k) or [] for k in store.TRAINING)):
        return err("bad_request", 400, "Section « entrainement » invalide.")
    store.merge_training(tr)
    with store.edit() as data:
        for k in SINGLE:
            if body.get(k):
                data[k] = body[k]
        for k in (*BY_DATE, "sante"):
            data[k].update(body.get(k) or {})
    return jsonify({"ok": True})


# ── IA ────────────────────────────────────────────────────────────────────

def ai_error(e):
    return err(e.code, AI_STATUS.get(e.code, 502), e.message)


@bp.post("/api/ai")
def ai_ask():
    body = request.get_json(silent=True) or {}
    prompt, images = body.get("prompt"), body.get("images") or []
    if not isinstance(prompt, str) or not prompt.strip() or len(prompt) > 40000 or len(images) > 2:
        return err("bad_request", 400)
    try:
        return jsonify(ai.ask(prompt, images))
    except ai.AIError as e:
        return ai_error(e)


@bp.get("/api/ai/config")
def ai_config():
    return jsonify(ai.status())


@bp.put("/api/ai/config")
def ai_config_save():
    body = request.get_json(silent=True)
    if not isinstance(body, dict) or any(not isinstance(body.get(k, ""), str) for k in ("fournisseur", "cle", "modele")):
        return err("bad_request", 400)
    try:
        ai.save(body.get("fournisseur"), body.get("cle"), body.get("modele"))
    except ai.AIError as e:
        return ai_error(e)
    return jsonify({**ai.status(), "test": ai.test()})


@bp.post("/api/ai/test")
def ai_test():
    return jsonify(ai.test())


@bp.delete("/api/ai/config/<provider>")
def ai_config_forget(provider):
    ai.forget(provider)
    return jsonify(ai.status())


@bp.get("/api/ai/models/<provider>")
def ai_models(provider):
    if provider not in ai.PROVIDERS or not ai.ready(provider):
        return err("no_sample", 503)
    try:
        return jsonify(ai.models(provider))
    except ai.AIError as e:
        return ai_error(e)


# ── E-mail (SMTP) ─────────────────────────────────────────────────────────

def mail_ready():
    return all(os.environ.get(k) for k in ("SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD"))


@bp.post("/api/nutrition/mail")
def mail():
    if not mail_ready():
        return err("mail_not_configured", 503)
    body = request.get_json(silent=True) or {}
    # Destinataire lu dans les réglages, jamais dans la requête : pas de relais ouvert.
    to = str((store.load()["semaine"] or {}).get("email") or "")
    if not re.fullmatch(r"[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+", to):
        return err("bad_address", 400)
    msg = EmailMessage()
    msg["Subject"] = re.sub(r"[\r\n]+", " ", str(body.get("subject") or "FitTracker"))[:200]
    msg["From"] = os.environ.get("SMTP_FROM") or os.environ["SMTP_USER"]
    msg["To"] = to
    msg.set_content(str(body.get("text") or ""))
    msg.add_alternative(str(body.get("html") or ""), subtype="html")
    port = int(os.environ.get("SMTP_PORT") or 587)
    try:
        cls = smtplib.SMTP_SSL if port == 465 else smtplib.SMTP
        with cls(os.environ["SMTP_HOST"], port, timeout=20) as s:
            if port != 465:
                s.starttls()
            s.login(os.environ["SMTP_USER"], os.environ["SMTP_PASSWORD"])
            s.send_message(msg)
    except smtplib.SMTPAuthenticationError:
        return err("mail_auth", 502)
    except (smtplib.SMTPException, OSError) as e:
        return err("mail_failed", 502, type(e).__name__)
    return jsonify({"ok": True})


# ── Santé ─────────────────────────────────────────────────────────────────

@bp.get("/api/health/token")
def token():
    return jsonify({"token": store.health_token()})


@bp.post("/api/health/token")
def token_renew():
    return jsonify({"token": store.renew_health_token()})


@bp.post("/api/health/sync")
def health_sync():
    """Appelé par le téléphone. Authentifié par jeton (Authorization: Bearer …)."""
    given = request.headers.get("Authorization", "").removeprefix("Bearer ").strip()
    if not hmac.compare_digest(given.encode(), store.health_token().encode()):
        return err("bad_token", 401, "Jeton invalide.")
    try:
        days = health.parse_payload(request.get_json(silent=True, force=True))
    except health.HealthError as e:
        return err("bad_request", 400, str(e))
    with store.edit() as data:
        health.merge(data, days)
    return jsonify({"ok": True, "jours": sorted(days)})


@bp.post("/api/health/import")
def health_import():
    f = request.files.get("file")
    if not f:
        return err("bad_request", 400, "Aucun fichier reçu.")
    with tempfile.NamedTemporaryFile(suffix=".upload") as tmp:
        f.save(tmp.name)
        try:
            days = health.parse_apple_export(tmp.name)
        except health.HealthError as e:
            return err("bad_request", 400, str(e))
    with store.edit() as data:
        health.merge(data, days)
    return jsonify({"ok": True, "jours": len(days)})
