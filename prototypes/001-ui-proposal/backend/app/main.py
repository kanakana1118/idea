"""idea のバックエンド。起動: cd backend && uv run fastapi dev app/main.py"""

from contextlib import asynccontextmanager
from datetime import datetime

import numpy as np
from fastapi import FastAPI, HTTPException, Query, Response
from pydantic import BaseModel

from . import config, db, embed, vectors

MAX_LEN = 50
NOTICE_NO_EMBEDDER = "ベクトルのサーバー（embedder）を起動すると、近い言葉を探せます"
NOTICE_NO_BLEND = "ベクトルのサーバー（embedder）を起動すると、掛け合わせられます"


@asynccontextmanager
async def lifespan(app: FastAPI):
    db.init_db()
    yield


app = FastAPI(title="idea backend", lifespan=lifespan)


def clean_text(value: str) -> str:
    text = value.strip()
    if not text:
        raise HTTPException(status_code=400, detail="言葉が空です")
    if len(text) > MAX_LEN:
        raise HTTPException(status_code=400, detail=f"言葉は{MAX_LEN}字までです")
    return text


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


def ensure_word_vectors(conn, texts: list[str]) -> tuple[list[int], bool]:
    """言葉を DB に足し（無ければ）、ベクトルが無ければ作る。

    戻り値: (言葉の id の一覧, 全部にベクトルがあるか)
    """
    ids = []
    for text in texts:
        row = db.get_word(conn, text)
        ids.append(row["id"] if row else db.add_user_word(conn, text))
    missing = [(i, t) for i, t in zip(ids, texts) if not vectors.has_vector(conn, i)]
    if missing:
        made = embed.embed_texts([t for _, t in missing])
        if made is not None:
            for (i, _), vec in zip(missing, made):
                db.save_vector(conn, i, config.embed_model(), vec)
            vectors.invalidate()
    return ids, all(vectors.has_vector(conn, i) for i in ids)


def word_names(conn, ids: list[int]) -> dict[int, str]:
    if not ids:
        return {}
    marks = ",".join("?" * len(ids))
    return {
        r["id"]: r["text"]
        for r in conn.execute(f"SELECT id, text FROM words WHERE id IN ({marks})", ids)
    }


def check_range(name: str, value: int, low: int, high: int | None = None) -> None:
    if value < low or (high is not None and value > high):
        span = f"{low}以上" if high is None else f"{low}〜{high}"
        raise HTTPException(status_code=400, detail=f"{name}は{span}にしてください")


@app.get("/api/expand")
def expand(word: str = Query(""), offset: int = 0, limit: int = 8) -> dict:
    text = clean_text(word)
    check_range("offset", offset, 0)
    check_range("limit", limit, 1, 50)
    notice = None
    with db.connect() as conn:
        (word_id,), has_vector = ensure_word_vectors(conn, [text])
        if not has_vector:
            notice = NOTICE_NO_EMBEDDER

        linked = db.linked_words(conn, word_id)
        similar, total = (
            vectors.similar(conn, word_id, {r["id"] for r in linked}, limit, offset)
            if has_vector
            else ([], 0)
        )
        names = word_names(conn, [i for i, _, _ in similar])
    return {
        "word": text,
        "links": [{"text": r["text"]} for r in linked],
        "similar": [{"text": names[i], "score": s, "rank": r} for i, s, r in similar],
        "total": total,
        "notice": notice,
    }


@app.get("/api/blend")
def blend(w: list[str] = Query([]), limit: int = 6) -> dict:
    if len(w) != 2:
        raise HTTPException(status_code=400, detail="w はちょうど2つ必要です")
    words = [clean_text(x) for x in w]
    if words[0] == words[1]:
        raise HTTPException(status_code=400, detail="同じ言葉どうしは掛け合わせられません")
    check_range("limit", limit, 1, 20)
    with db.connect() as conn:
        ids, has_vectors = ensure_word_vectors(conn, words)
        if not has_vectors:
            return {"words": words, "similar": [], "notice": NOTICE_NO_BLEND}
        mixed = vectors.vector_of(conn, ids[0]) + vectors.vector_of(conn, ids[1])
        norm = float(np.linalg.norm(mixed))
        if norm == 0:  # 真逆の向きどうし。平均の向きが決まらない
            return {"words": words, "similar": [], "notice": None}
        similar, _ = vectors.similar_to_vector(conn, mixed / norm, set(ids), limit)
        names = word_names(conn, [i for i, _, _ in similar])
    return {
        "words": words,
        "similar": [{"text": names[i], "score": s, "rank": r} for i, s, r in similar],
        "notice": None,
    }


class StockIn(BaseModel):
    text: str


def stock_row(row) -> dict:
    return {"id": row["id"], "text": row["text"], "created_at": row["created_at"]}


@app.get("/api/stock")
def list_stock() -> list[dict]:
    with db.connect() as conn:
        rows = conn.execute("SELECT * FROM stock ORDER BY created_at DESC, id DESC").fetchall()
    return [stock_row(r) for r in rows]


@app.post("/api/stock", status_code=201)
def add_stock(body: StockIn, response: Response) -> dict:
    text = clean_text(body.text)
    with db.connect() as conn:
        row = conn.execute("SELECT * FROM stock WHERE text = ?", (text,)).fetchone()
        if row:
            response.status_code = 200
            return stock_row(row)
        created_at = datetime.now().astimezone().isoformat(timespec="seconds")
        cur = conn.execute(
            "INSERT INTO stock (text, created_at) VALUES (?, ?)", (text, created_at)
        )
        return {"id": cur.lastrowid, "text": text, "created_at": created_at}


@app.delete("/api/stock/{stock_id}", status_code=204)
def delete_stock(stock_id: int) -> Response:
    with db.connect() as conn:
        cur = conn.execute("DELETE FROM stock WHERE id = ?", (stock_id,))
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="ストックにありません")
    return Response(status_code=204)
