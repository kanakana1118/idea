"""cos類似度。

EMBED_MODEL のベクトルを全部読み込み、numpy の行列にして持っておく（言葉が増えたら作り直す）。
ベクトルは長さ 1 なので、cos類似度は内積で求める。
注意: ruri-v3 の点数は 0.85〜0.95 あたりに固まる。順位は自然。今は点数をそのまま返す。
"""

import sqlite3
import threading

import numpy as np

from . import config, db

_lock = threading.Lock()
_cache: dict = {"key": None, "ids": None, "matrix": None, "index": None}


def _load(conn: sqlite3.Connection) -> tuple[np.ndarray, np.ndarray, dict[int, int]]:
    model = config.embed_model()
    # 言葉の数・ベクトルの数・最大の rowid が変わったら作り直す
    stamp = conn.execute(
        "SELECT COUNT(*), COALESCE(MAX(rowid), 0), COALESCE(SUM(LENGTH(vector)), 0) "
        "FROM embeddings WHERE model = ?",
        (model,),
    ).fetchone()
    key = (str(config.db_path()), model, tuple(stamp))
    with _lock:
        if _cache["key"] != key:
            rows = conn.execute(
                "SELECT word_id, vector FROM embeddings WHERE model = ? ORDER BY word_id",
                (model,),
            ).fetchall()
            if rows:
                ids = np.array([r["word_id"] for r in rows], dtype=np.int64)
                matrix = np.vstack([db.blob_to_vector(r["vector"]) for r in rows])
            else:
                ids = np.zeros(0, dtype=np.int64)
                matrix = np.zeros((0, 0), dtype=np.float32)
            _cache.update(
                key=key,
                ids=ids,
                matrix=matrix,
                index={int(i): n for n, i in enumerate(ids)},
            )
        return _cache["ids"], _cache["matrix"], _cache["index"]


def invalidate() -> None:
    with _lock:
        _cache["key"] = None


def similar(
    conn: sqlite3.Connection,
    word_id: int,
    exclude_ids: set[int],
    limit: int = 8,
    offset: int = 0,
) -> tuple[list[tuple[int, float, int]], int]:
    """word_id の言葉に近い言葉を、(言葉のid, 点数, 順位) の形で近い順に返す。

    自分と exclude_ids は除いて数える。順位は 1 始まり。offset 番目から limit 語を返す。
    もう1つの戻り値は、候補の総数（自分と exclude_ids を除いた、ベクトルのある言葉の数）。
    この言葉のベクトルが無ければ ([], 0)。
    """
    ids, matrix, index = _load(conn)
    if word_id not in index:
        return [], 0
    scores = matrix @ matrix[index[word_id]]
    return _rank(ids, scores, {word_id} | exclude_ids, limit, offset)


def similar_to_vector(
    conn: sqlite3.Connection,
    vector: np.ndarray,
    exclude_ids: set[int],
    limit: int = 6,
    offset: int = 0,
) -> tuple[list[tuple[int, float, int]], int]:
    """ベクトル（長さ 1）に近い言葉を、similar と同じ形で返す（掛け合わせ用）。"""
    ids, matrix, _ = _load(conn)
    if len(ids) == 0:
        return [], 0
    return _rank(ids, matrix @ vector, exclude_ids, limit, offset)


def _rank(
    ids: np.ndarray,
    scores: np.ndarray,
    exclude_ids: set[int],
    limit: int,
    offset: int,
) -> tuple[list[tuple[int, float, int]], int]:
    order = np.argsort(-scores, kind="stable")
    candidates = [int(n) for n in order if int(ids[n]) not in exclude_ids]
    page = candidates[offset : offset + limit]
    result = [
        (int(ids[n]), round(float(scores[n]), 3), offset + k + 1) for k, n in enumerate(page)
    ]
    return result, len(candidates)


def vector_of(conn: sqlite3.Connection, word_id: int) -> np.ndarray | None:
    _, matrix, index = _load(conn)
    n = index.get(word_id)
    return None if n is None else matrix[n]


def count(conn: sqlite3.Connection) -> int:
    return len(_load(conn)[0])


def has_vector(conn: sqlite3.Connection, word_id: int) -> bool:
    return word_id in _load(conn)[2]
