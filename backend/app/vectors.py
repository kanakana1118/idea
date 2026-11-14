"""cos類似度。

EMBED_MODEL のベクトルを全部読み込み、numpy の行列にして持っておく（言葉が増えたら作り直す）。
ベクトルは長さ 1 なので、cos類似度は内積で求める。
注意: ruri-v3 の点数は 0.85〜0.95 あたりに固まる。順位は自然。点数は線の太さの相対値に直して使う。
"""

import sqlite3
import threading

import numpy as np

from . import config, db

_lock = threading.Lock()
_cache: dict = {"key": None, "ids": None, "matrix": None, "index": None}


def load(conn: sqlite3.Connection) -> tuple[np.ndarray, np.ndarray, dict[int, int]]:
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


def vector_of(conn: sqlite3.Connection, word_id: int) -> np.ndarray | None:
    _, matrix, index = load(conn)
    n = index.get(word_id)
    return None if n is None else matrix[n]


def count(conn: sqlite3.Connection) -> int:
    return len(load(conn)[0])


def has_vector(conn: sqlite3.Connection, word_id: int) -> bool:
    return word_id in load(conn)[2]
