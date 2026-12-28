"""IA au choix : Google (Gemini) ou Claude. Les clés viennent de l'app (data/config.json) ou du fichier .env."""

import json
import os
import re
import ssl
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

import store

PROVIDERS = ("google", "claude")
DEFAULT_MODEL = {"google": "gemini-flash-latest", "claude": "claude-opus-5-6"}
MODEL_RE = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,99}")
MAX_TOKENS = 16000
# Si le modèle choisi est saturé, retiré ou sans quota gratuit, on essaie les suivants.
GOOGLE_SECOURS = ("gemini-flash-latest", "gemini-flash-lite-latest")
TEST = 'Réponds uniquement par ce JSON : {"ok": true}'


class AIError(Exception):
    def __init__(self, code, message=""):
        super().__init__(message or code)
        self.code, self.message = code, message


# ── Réglages ──────────────────────────────────────────────────────────────

def _saved():
    return store.config().get("ia") or {}


def _env_key(provider):
    if provider == "google":
        return os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")
    return os.environ.get("ANTHROPIC_API_KEY")


def key_for(provider):
    """La clé saisie dans l'app passe avant celle du fichier .env."""
    return (_saved().get("cles") or {}).get(provider) or _env_key(provider)


def ready(provider):
    if key_for(provider):
        return True
    return provider == "claude" and bool(
        os.environ.get("ANTHROPIC_AUTH_TOKEN") or os.environ.get("ANTHROPIC_PROFILE")
        or (Path.home() / ".config" / "anthropic").is_dir())  # `ant auth login`


def active():
    chosen = _saved().get("fournisseur")
    if chosen in PROVIDERS and ready(chosen):
        return chosen
    return next((p for p in ("claude", "google") if ready(p)), None)


def model_for(provider):
    env = "FITTRACKER_GEMINI_MODEL" if provider == "google" else "FITTRACKER_MODEL"
    return (_saved().get("modeles") or {}).get(provider) or os.environ.get(env) or DEFAULT_MODEL[provider]


def status():
    """État affiché dans l'app. Une clé n'en ressort jamais : seulement ses 4 derniers caractères."""
    saved = _saved().get("cles") or {}
    return {"actif": active(), "fournisseurs": {p: {
        "pret": ready(p), "source": "app" if saved.get(p) else "serveur" if ready(p) else None,
        "fin": (saved.get(p) or "")[-4:], "modele": model_for(p)} for p in PROVIDERS}}


def clean_key(key):
    """Retire ce qu'un copier-coller ajoute : espaces, retours à la ligne, guillemets, caractères invisibles."""
    return re.sub(r"[\s\u200b-\u200d\u2060\ufeff\"'«»]", "", key)


def test():
    """Vraie demande au service actif : seul moyen de savoir si la clé répond, et avec quel modèle."""
    try:
        return {"ok": True, "modele": ask(TEST)["modele"]}
    except AIError as e:
        return {"ok": False, "error": e.code, "message": e.message}


def save(provider, key=None, model=None):
    """Vérifie la clé auprès du fournisseur avant de l'enregistrer."""
    if provider not in PROVIDERS:
        raise AIError("bad_request", "Fournisseur inconnu.")
    if model is not None and not MODEL_RE.fullmatch(model):
        raise AIError("bad_request", "Nom de modèle invalide.")
    if key is not None:
        key = clean_key(key)
        if not re.fullmatch(r"[\x21-\x7e]{10,400}", key):
            raise AIError("bad_key", "Cette clé n'a pas le bon format.")
        names = [m["id"] for m in models(provider, key)]
        if not names:
            raise AIError("bad_key", "Cette clé ne donne accès à aucun modèle utilisable.")
        if model is None and model_for(provider) not in names:
            model = next((n for n in names if "flash" in n), names[0])
    if key is None and not ready(provider):
        raise AIError("no_sample", "Ajoute d'abord une clé.")
    with store.edit_config() as cfg:
        ia = cfg.setdefault("ia", {})
        ia["fournisseur"] = provider
        if key is not None:
            ia.setdefault("cles", {})[provider] = key
        if model is not None:
            ia.setdefault("modeles", {})[provider] = model


def forget(provider):
    with store.edit_config() as cfg:
        for part in ("cles", "modeles"):
            ((cfg.get("ia") or {}).get(part) or {}).pop(provider, None)


# ── Google (API REST generativelanguage v1beta) ───────────────────────────

def _google_reason(status, detail):
    """Traduit l'erreur de Google en cause utile. L'ordre compte : une clé bloquée répond aussi 403."""
    raw = json.dumps(detail).lower()
    if "api_key_invalid" in raw or "api key not valid" in raw or status == 401:
        return "not_granted"
    if "leaked" in raw:
        return "key_leaked"
    if "service_disabled" in raw or "has not been used in project" in raw:
        return "api_disabled"
    if "_blocked" in raw or "are blocked" in raw:
        return "key_restricted"
    if "location is not supported" in raw:
        return "region"
    if status == 429:
        return "no_quota" if re.search(r"limit: 0\b", raw) else "rate_limited"
    if status == 403:
        return "not_granted"
    if status == 404:
        return "bad_model"
    return "overloaded" if status >= 500 else "bad_request_ai" if status == 400 else "fail"


def _ssl():
    """Python installé depuis python.org sur Mac n'a pas de certificats : on prend ceux de certifi."""
    ctx = ssl.create_default_context()
    if not ctx.cert_store_stats()["x509_ca"]:
        try:
            import certifi
            ctx.load_verify_locations(certifi.where())
        except ImportError:
            pass
    return ctx


def _google(path, key, body=None, timeout=85):
    base = os.environ.get("GOOGLE_GEMINI_BASE_URL") or "https://generativelanguage.googleapis.com"
    req = urllib.request.Request(  # clé en en-tête, pour qu'elle n'apparaisse dans aucune adresse
        f"{base}/v1beta/{path}", data=None if body is None else json.dumps(body).encode(),
        headers={"x-goog-api-key": key, "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=timeout, context=_ssl()) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        try:
            detail = json.load(e).get("error") or {}
        except (ValueError, AttributeError):
            detail = {}
        raise AIError(_google_reason(e.code, detail), f"{detail.get('message') or 'Sans détail'} (HTTP {e.code})"[:300])
    except TimeoutError:
        raise AIError("timeout")
    except urllib.error.URLError as e:
        raise AIError("timeout" if isinstance(e.reason, TimeoutError) else "unreachable", str(e.reason)[:300])
    except (OSError, ValueError) as e:
        raise AIError("unreachable", str(e)[:300])


def _google_models(key):
    out, token = [], ""
    for _ in range(5):
        d = _google("models?pageSize=200" + (f"&pageToken={urllib.parse.quote(token)}" if token else ""), key, timeout=20)
        for m in d.get("models") or []:
            name = m.get("name", "").removeprefix("models/")
            if (name.startswith("gemini-") and "generateContent" in (m.get("supportedGenerationMethods") or [])
                    and not re.search(r"tts|image|audio|live|embedding|robotics|computer", name)):
                out.append({"id": name, "nom": m.get("displayName") or name})
        token = d.get("nextPageToken")
        if not token:
            break
    return out


def _google_answer(model, contents, left):
    """Une réponse JSON. Les réglages refusés par certains modèles sont retirés au second essai."""
    for config in ({"responseMimeType": "application/json", "thinkingConfig": {"thinkingLevel": "LOW"}}, {}):
        try:
            return _google(f"models/{model}:generateContent", key_for("google"),
                           {"contents": contents, "generationConfig": config}, timeout=left())
        except AIError as e:
            if e.code != "bad_request_ai" or not config:
                raise


def _ask_google(prompt, images):
    contents = [{"role": "user", "parts": [{"inlineData": {"mimeType": "image/jpeg", "data": i}} for i in images]
                 + [{"text": prompt}]}]
    end, first = time.monotonic() + 85, None
    chosen = model_for("google")
    for model in dict.fromkeys((chosen, *GOOGLE_SECOURS)):
        for attempt in range(2):
            try:
                d = _google_answer(model, contents, lambda: max(5, end - time.monotonic()))
            except AIError as e:
                first = first or e
                if e.code == "overloaded" and not attempt and time.monotonic() < end - 20:
                    time.sleep(1.5)
                    continue
                if e.code in ("overloaded", "rate_limited", "no_quota", "bad_model") and time.monotonic() < end - 10:
                    break  # modèle suivant
                raise first
            cand = (d.get("candidates") or [{}])[0]
            text = "".join(p.get("text", "") for p in (cand.get("content") or {}).get("parts") or [] if not p.get("thought"))
            truncated = cand.get("finishReason") == "MAX_TOKENS"
            if not text and not truncated:
                raise AIError("refused", str(cand.get("finishReason") or (d.get("promptFeedback") or {}).get("blockReason") or ""))
            return {"text": text, "truncated": truncated, "modele": model}
    raise first


# ── Claude (SDK officiel) ─────────────────────────────────────────────────

def _claude(call, key, timeout=85):
    import anthropic
    try:
        client = anthropic.Anthropic(timeout=timeout, max_retries=1, **({"api_key": key} if key else {}))
        return call(client)
    except (anthropic.AuthenticationError, anthropic.PermissionDeniedError):
        raise AIError("not_granted")
    except anthropic.RateLimitError:
        raise AIError("rate_limited")
    except anthropic.NotFoundError as e:
        raise AIError("bad_model", e.message)
    except anthropic.APITimeoutError:
        raise AIError("timeout")
    except anthropic.APIConnectionError:
        raise AIError("unreachable")
    except anthropic.APIStatusError as e:
        raise AIError("fail", e.message)


def _claude_models(key):
    page = _claude(lambda c: c.models.list(limit=100), key, timeout=20)
    return [{"id": m.id, "nom": m.display_name} for m in page.data]


def _ask_claude(prompt, images):
    content = [{"type": "image", "source": {"type": "base64", "media_type": "image/jpeg", "data": i}} for i in images]
    content.append({"type": "text", "text": prompt})
    model, kw = model_for("claude"), {}
    if "haiku" not in model:  # pas de repli côté serveur pour Haiku
        kw = {"betas": ["server-side-fallback-2026-07-01"], "fallbacks": "default"}
    r = _claude(lambda c: c.beta.messages.create(
        model=model, max_tokens=MAX_TOKENS, output_config={"effort": "low"},
        messages=[{"role": "user", "content": content}], **kw), key_for("claude"))
    if r.stop_reason == "refusal":
        raise AIError("refused")
    return {"text": "".join(b.text for b in r.content if b.type == "text"), "truncated": r.stop_reason == "max_tokens",
            "modele": model}


# ── Points d'entrée ───────────────────────────────────────────────────────

def models(provider, key=None):
    key = key or key_for(provider)
    return _google_models(key) if provider == "google" else _claude_models(key)


def ask(prompt, images=()):
    provider = active()
    if not provider:
        raise AIError("no_sample")
    return (_ask_google if provider == "google" else _ask_claude)(prompt, images)
