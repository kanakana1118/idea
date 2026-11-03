"""設定。環境変数（`.env` があれば読む）から、関数で都度取り出す（テストで差し替えやすくするため）。"""

import os
from pathlib import Path

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BACKEND_DIR / "data"

load_dotenv(BACKEND_DIR / ".env")


def embed_url() -> str:
    return (os.environ.get("EMBED_URL") or "http://127.0.0.1:7997").rstrip("/")


def embed_model() -> str:
    return os.environ.get("EMBED_MODEL") or "cl-nagoya/ruri-v3-310m"


def db_path() -> Path:
    value = os.environ.get("DB_PATH")
    if value:
        path = Path(value)
        return path if path.is_absolute() else BACKEND_DIR / path
    return DATA_DIR / "idea.db"
