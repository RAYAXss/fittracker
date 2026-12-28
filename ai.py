"""IA au choix : Google (Gemini) ou Claude. Les clés viennent de l'app (data/config.json) ou du fichier .env."""

import json
import os
import re
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

import store

PROVIDERS = ("google", "claude")
DEFAULT_MODEL = {"google": "gemini-flash-latest", "claude": "claude-opus-5-6"}
MODEL_RE = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,99}")
MAX_TOKENS = 16000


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


def save(provider, key=None, model=None):
    """Vérifie la clé auprès du fournisseur avant de l'enregistrer."""
    if provider not in PROVIDERS:
        raise AIError("bad_request", "Fournisseur inconnu.")
    if model is not None and not MODEL_RE.fullmatch(model):
        raise AIError("bad_request", "Nom de modèle invalide.")
    if key is not None:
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

def _google(path, key, body=None, timeout=85):
    base = os.environ.get("GOOGLE_GEMINI_BASE_URL") or "https://generativelanguage.googleapis.com"
    req = urllib.request.Request(  # clé en en-tête, pour qu'elle n'apparaisse dans aucune adresse
        f"{base}/v1beta/{path}", data=None if body is None else json.dumps(body).encode(),
        headers={"x-goog-api-key": key, "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        try:
            detail = json.load(e).get("error") or {}
        except (ValueError, AttributeError):
            detail = {}
        message = str(detail.get("message") or "")[:300]
        if e.code in (401, 403) or "API_KEY_INVALID" in json.dumps(detail):
            raise AIError("not_granted", message)
        if e.code == 429:
            raise AIError("rate_limited", message)
        if e.code == 404:
            raise AIError("bad_model", message)
        raise AIError("fail", message)
    except TimeoutError:
        raise AIError("timeout")
    except urllib.error.URLError as e:
        raise AIError("timeout" if isinstance(e.reason, TimeoutError) else "unreachable")
    except (OSError, ValueError):
        raise AIError("unreachable")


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


def _ask_google(prompt, images):
    parts = [{"inlineData": {"mimeType": "image/jpeg", "data": i}} for i in images] + [{"text": prompt}]
    d = _google(f"models/{model_for('google')}:generateContent", key_for("google"), {
        "contents": [{"role": "user", "parts": parts}],
        "generationConfig": {"responseMimeType": "application/json"}})
    cand = (d.get("candidates") or [{}])[0]
    text = "".join(p.get("text", "") for p in (cand.get("content") or {}).get("parts") or [] if not p.get("thought"))
    truncated = cand.get("finishReason") == "MAX_TOKENS"
    if not text and not truncated:
        raise AIError("refused")
    return {"text": text, "truncated": truncated}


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
    return {"text": "".join(b.text for b in r.content if b.type == "text"), "truncated": r.stop_reason == "max_tokens"}


# ── Points d'entrée ───────────────────────────────────────────────────────

def models(provider, key=None):
    key = key or key_for(provider)
    return _google_models(key) if provider == "google" else _claude_models(key)


def ask(prompt, images=()):
    provider = active()
    if not provider:
        raise AIError("no_sample")
    return (_ask_google if provider == "google" else _ask_claude)(prompt, images)
