"""Stockage nutrition / santé / configuration (JSON dans data/, non versionné)."""

import json
import os
import secrets
import tempfile
import threading
from contextlib import contextmanager
from pathlib import Path

DATA_DIR = Path(os.environ.get("FITTRACKER_DATA_DIR") or Path(__file__).parent / "data")
LOCK = threading.RLock()

EMPTY = {"profil": None, "semaine": None, "menus": None,
         "jours": {}, "poids": {}, "hebdo": {}, "sante": {}}


def _read(name, default):
    path = DATA_DIR / name
    if not path.exists():
        return default
    # Un fichier illisible doit lever une erreur : le traiter comme vide
    # ferait écraser toutes les données à l'écriture suivante.
    return json.loads(path.read_text(encoding="utf-8"))


def _write(name, data):
    """Écriture atomique : une coupure ne laisse jamais un fichier à moitié écrit."""
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=DATA_DIR, suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=1)
        os.replace(tmp, DATA_DIR / name)
    except BaseException:
        Path(tmp).unlink(missing_ok=True)
        raise


def load():
    with LOCK:
        return {**json.loads(json.dumps(EMPTY)), **_read("nutrition.json", {})}


@contextmanager
def edit():
    with LOCK:
        data = load()
        yield data
        _write("nutrition.json", data)


TRAINING = ("exercises", "programs", "logs")


def training():
    with LOCK:
        return {k: _read(f"{k}.json", []) for k in TRAINING}


def merge_training(new):
    """Ajoute ou remplace par identifiant ; rien n'est supprimé."""
    with LOCK:
        for k in TRAINING:
            if new.get(k):
                merged = {x["id"]: x for x in (*_read(f"{k}.json", []), *new[k])}
                _write(f"{k}.json", list(merged.values()))


def config():
    with LOCK:
        return _read("config.json", {})


@contextmanager
def edit_config():
    with LOCK:
        cfg = _read("config.json", {})
        yield cfg
        _write("config.json", cfg)


def health_token():
    token = config().get("health_token")
    return token or renew_health_token()


def renew_health_token():
    with edit_config() as cfg:
        cfg["health_token"] = secrets.token_urlsafe(24)
        return cfg["health_token"]
