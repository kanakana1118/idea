"""idea のバックエンド。起動: cd backend && uv run fastapi dev app/main.py"""

import random
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel

from . import config, db, embed, tree, vectors


@asynccontextmanager
async def lifespan(app: FastAPI):
    db.init_db()
    yield


app = FastAPI(title="idea backend", lifespan=lifespan)


def clean_text(value: str) -> str:
    text = value.strip()
    if not text:
        raise HTTPException(status_code=400, detail="言葉が空です")
    if len(text) > tree.MAX_LEN:
        raise HTTPException(status_code=400, detail=f"言葉は{tree.MAX_LEN}字までです")
    return text


def check_range(name: str, value: float, low: float, high: float) -> None:
    if value < low or value > high:
        raise HTTPException(status_code=400, detail=f"{name}は{low}〜{high}にしてください")


@app.get("/api/health")
def health() -> dict:
    with db.connect() as conn:
        words = conn.execute("SELECT COUNT(*) FROM words").fetchone()[0]
        vector_count = vectors.count(conn)
    return {
        "ok": True,
        "embed": embed.embed_health(),
        "embed_model": config.embed_model(),
        "words": words,
        "vectors": vector_count,
    }


@app.get("/api/start/random")
def start_random() -> dict:
    with db.connect() as conn:
        return {"words": tree.random_start_words(conn)}


class WorkIn(BaseModel):
    words: list[str] = []
    level: int = 0
    depth: int = tree.DEFAULT_DEPTH
    branches: int = tree.DEFAULT_BRANCHES
    random_rate: float | None = None
    seed: int | None = None
    full: bool = False  # True なら、全部の言葉の網を作る（試作の比べ用）


@app.post("/api/works", status_code=201)
def create_work(body: WorkIn) -> dict:
    words = list(dict.fromkeys(clean_text(w) for w in body.words))  # 重なりは1つにまとめる
    if not words:
        raise HTTPException(status_code=400, detail="言葉を1つ以上入れてください")
    if len(words) > tree.MAX_START_WORDS:
        raise HTTPException(
            status_code=400, detail=f"始まりの言葉は{tree.MAX_START_WORDS}語までです"
        )
    check_range("level", body.level, 0, len(tree.RANDOM_RATES) - 1)
    check_range("depth", body.depth, 1, tree.MAX_DEPTH)
    check_range("branches", body.branches, 1, tree.MAX_BRANCHES)
    rate = tree.RANDOM_RATES[body.level] if body.random_rate is None else body.random_rate
    check_range("random_rate", rate, 0, 1)
    seed = random.randint(0, tree.MAX_SEED) if body.seed is None else body.seed
    check_range("seed", seed, 0, tree.MAX_SEED)
    with db.connect() as conn:
        return tree.create_work(conn, words, body.level, body.depth, body.branches, rate, seed, body.full)


@app.get("/api/works/{work_id}")
def get_work(work_id: int) -> dict:
    with db.connect() as conn:
        work = tree.get_work(conn, work_id)
    if work is None:
        raise HTTPException(status_code=404, detail="作業がありません")
    return work


class ExpandIn(BaseModel):
    word: str = ""


@app.post("/api/works/{work_id}/expand")
def expand_work(work_id: int, body: ExpandIn) -> dict:
    """網の中の言葉を選ぶたびに、その言葉の次の段の言葉を作って、網に足す。作業の形を返す。"""
    word = clean_text(body.word)
    try:
        with db.connect() as conn:
            return tree.expand_work(conn, work_id, word)
    except LookupError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
