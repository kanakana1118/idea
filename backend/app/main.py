"""idea のバックエンド。起動: cd backend && uv run fastapi dev app/main.py"""

from contextlib import asynccontextmanager
from datetime import datetime

from fastapi import FastAPI, HTTPException, Query, Response
from pydantic import BaseModel

from . import config, db, embed, vectors

MAX_LEN = 50
NOTICE_NO_EMBEDDER = "ベクトルのサーバー（embedder）を起動すると、近い言葉を探せます"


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


@app.get("/api/expand")
def expand(word: str = Query("")) -> dict:
    text = clean_text(word)
    notice = None
    with db.connect() as conn:
        row = db.get_word(conn, text)
        word_id = row["id"] if row else db.add_user_word(conn, text)

        has_vector = vectors.has_vector(conn, word_id)
        if not has_vector:
            made = embed.embed_texts([text])
            if made is not None:
                db.save_vector(conn, word_id, config.embed_model(), made[0])
                vectors.invalidate()
                has_vector = True
        if not has_vector:
            notice = NOTICE_NO_EMBEDDER

        linked = db.linked_words(conn, word_id)
        similar = vectors.similar(conn, word_id, {r["id"] for r in linked}) if has_vector else []
        names = {}
        if similar:
            marks = ",".join("?" * len(similar))
            names = {
                r["id"]: r["text"]
                for r in conn.execute(
                    f"SELECT id, text FROM words WHERE id IN ({marks})", [i for i, _ in similar]
                )
            }
    return {
        "word": text,
        "links": [{"text": r["text"]} for r in linked],
        "similar": [{"text": names[i], "score": s} for i, s in similar],
        "notice": notice,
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
