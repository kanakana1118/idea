"""idea のバックエンド。起動: cd backend && uv run fastapi dev app/main.py"""

import math
import random
from contextlib import asynccontextmanager
from typing import Literal

from fastapi import FastAPI, HTTPException, Response
from pydantic import BaseModel, Field

from . import blend, config, db, embed, favorites, filters, picks, results, tree, vectors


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
    near_score: float = tree.NEAR_START_SCORE
    seed: int | None = None
    filter: dict[str, list[str]] = {}  # 絞り込み（category・element・hue・emotions）。空は絞らない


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
    check_range("near_score", body.near_score, 0, 1)
    seed = random.randint(0, tree.MAX_SEED) if body.seed is None else body.seed
    check_range("seed", seed, 0, tree.MAX_SEED)
    flt = clean_filter(body.filter)
    with db.connect() as conn:
        return tree.create_work(
            conn, words, body.level, body.depth, body.branches, rate, seed, body.near_score, flt
        )


def clean_filter(raw: dict[str, list[str]]) -> dict[str, list[str]]:
    try:
        return filters.normalize(raw)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


class CountIn(BaseModel):
    filter: dict[str, list[str]] = {}


@app.post("/api/words/count")
def count_words(body: CountIn) -> dict:
    """絞り込みの条件に合う語の数（count）と、全体の語数（total）。準備画面の「残る語数」。"""
    flt = clean_filter(body.filter)
    with db.connect() as conn:
        return filters.count(conn, flt)


@app.get("/api/works/draft")
def get_draft() -> dict:
    """一時ストック（作業中の作業）。無ければ {"work": null}。/api/works/{work_id} より前に置く。"""
    with db.connect() as conn:
        return {"work": picks.get_draft(conn)}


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


@app.delete("/api/works/{work_id}", status_code=204)
def delete_work(work_id: int) -> Response:
    """作業中の作業を、線・ピックごと消す（「初めから」）。"""
    try:
        with db.connect() as conn:
            picks.delete_draft(conn, work_id)
    except LookupError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    return Response(status_code=204)


class PickIn(BaseModel):
    word: str = ""
    x: float
    y: float


class PicksIn(BaseModel):
    picks: list[PickIn] = []


@app.put("/api/works/{work_id}/picks")
def put_picks(work_id: int, body: PicksIn) -> dict:
    """ピックを丸ごと置き換える。一括で外したあとの「元に戻す」は、前の一覧を送り直すだけ。"""
    items: list[tuple[str, float, float]] = []
    for p in body.picks:
        if not (math.isfinite(p.x) and math.isfinite(p.y)):
            raise HTTPException(status_code=400, detail="位置が数ではありません")
        items.append((clean_text(p.word), p.x, p.y))
    try:
        with db.connect() as conn:
            return picks.put_picks(conn, work_id, items)
    except LookupError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


class CutIn(BaseModel):
    words: list[str] = []


@app.put("/api/works/{work_id}/cut")
def put_cut(work_id: int, body: CutIn) -> dict:
    """削る途中の、外した語を置き換える。"""
    words = [clean_text(w) for w in body.words]
    try:
        with db.connect() as conn:
            return picks.put_cut(conn, work_id, words)
    except LookupError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


class MemoIn(BaseModel):
    memo: str = ""


@app.put("/api/works/{work_id}/memo")
def put_memo(work_id: int, body: MemoIn) -> dict:
    """作りかけのメモを置き換える（空白も改行もそのまま）。"""
    try:
        with db.connect() as conn:
            return results.put_memo(conn, work_id, body.memo)
    except LookupError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


class CompleteIn(BaseModel):
    bottle: Literal[results.BOTTLES] = results.DEFAULT_BOTTLE  # type: ignore[valid-type]


@app.post("/api/works/{work_id}/complete", status_code=201)
def complete_work(work_id: int, body: CompleteIn | None = None) -> dict:
    """保存してあるピック・外した語・メモから、完成品にする。body の bottle は詰める瓶の形（省略は angular）。"""
    try:
        with db.connect() as conn:
            return results.complete(conn, work_id, body.bottle if body else results.DEFAULT_BOTTLE)
    except LookupError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.get("/api/results")
def get_results() -> dict:
    """完成品の一覧（新しい順）。"""
    with db.connect() as conn:
        return {"results": results.list_results(conn)}


class BlendIn(BaseModel):
    a: int
    b: int
    level: int = Field(ge=0, le=blend.LEVELS - 1)
    seed: int = Field(ge=0, le=blend.MAX_SEED)


@app.post("/api/blend")
def blend_results(body: BlendIn) -> dict:
    """2つの完成品（id）を掛け合わせ、新しい始まりの言葉の候補を最大5つ返す。a と b を入れ替えても、同じ言葉が出る。"""
    if body.a == body.b:
        raise HTTPException(status_code=422, detail="別々の完成品を選んでください")
    with db.connect() as conn:
        words = blend.blend(conn, body.a, body.b, body.level, body.seed)
    if words is None:
        raise HTTPException(status_code=404, detail="完成品がありません")
    return {"words": words}


@app.get("/api/favorites")
def get_favorites() -> dict:
    """お気に入りの一覧（新しい順）。"""
    with db.connect() as conn:
        return {"favorites": favorites.list_favorites(conn)}


class FavoriteIn(BaseModel):
    word: str = ""


@app.post("/api/favorites")
def add_favorite(body: FavoriteIn) -> dict:
    """言葉をお気に入りに足す（入っていれば何もしない）。一覧を返す。"""
    word = clean_text(body.word)
    try:
        with db.connect() as conn:
            return {"favorites": favorites.add_favorite(conn, word)}
    except LookupError as e:
        raise HTTPException(status_code=404, detail=str(e))


@app.delete("/api/favorites")
def remove_favorite(word: str = "") -> dict:
    """言葉をお気に入りから外す（入っていなければ何もしない）。一覧を返す。"""
    with db.connect() as conn:
        return {"favorites": favorites.remove_favorite(conn, word.strip())}
