"""言葉の地図（2次元の座標）を作って DB に入れる。試作（feat/003-canvas）。

実行: cd backend && uv run python -m app.make_map（embedder を起動してから。数分かかる）
語彙表の言葉（origin = 'vocab'）のベクトルを UMAP で2次元にして、word_positions に書き直す。
同じ seed・同じベクトルなら、同じ地図になる。
"""

import sqlite3
import time

import numpy as np

from . import config, db, embed, vectors

LAYOUT = "umap"
SEED = 42
NEIGHBORS = 5  # 語彙に無い言葉の場所を決めるときに見る、近い語彙の言葉の数


def run() -> int:
    """地図を作り直して、入れた言葉の数を返す（作れなければ 0）。"""
    model = config.embed_model()
    with db.connect() as conn:
        db.ensure_schema(conn)
        ids, matrix, _ = vectors.load(conn)
        vocab = {r["id"] for r in conn.execute("SELECT id FROM words WHERE origin = 'vocab'")}
    keep = np.array([int(i) in vocab for i in ids], dtype=bool)
    ids, matrix = ids[keep], matrix[keep]
    if len(ids) < 3:
        print("語彙の言葉のベクトルが足りません。先に seed を実行してください")
        return 0
    print(f"地図を作っています（{len(ids)}語。数分かかります）…")
    started = time.time()
    positions = embed.umap_positions(matrix, SEED)
    if positions is None:
        print("地図は作れませんでした。embedder を起動して（umap-learn が入っているか確かめて）、もう一度実行してください")
        return 0
    with db.connect() as conn:
        conn.execute("BEGIN")
        conn.execute("DELETE FROM word_positions WHERE layout = ?", (LAYOUT,))
        conn.executemany(
            "INSERT INTO word_positions (layout, word_id, x, y, model) VALUES (?, ?, ?, ?, ?)",
            [(LAYOUT, int(i), float(p[0]), float(p[1]), model) for i, p in zip(ids, positions)],
        )
    print(f"地図ができました: {len(ids)}語・{time.time() - started:.0f}秒")
    return len(ids)


def load_positions(conn: sqlite3.Connection) -> dict[int, tuple[float, float]]:
    """いまのモデルで作った地図（word_id → 座標）。無ければ空。"""
    rows = conn.execute(
        "SELECT word_id, x, y FROM word_positions WHERE layout = ? AND model = ?",
        (LAYOUT, config.embed_model()),
    ).fetchall()
    return {r["word_id"]: (r["x"], r["y"]) for r in rows}


def position_near(
    positions: dict[int, tuple[float, float]],
    ids: np.ndarray,
    matrix: np.ndarray,
    vector: np.ndarray,
) -> tuple[float, float] | None:
    """語彙に無い言葉の場所: 近い語彙の言葉 NEIGHBORS 語の座標を、点数で重み付けして平均する。"""
    cand = [n for n, i in enumerate(ids) if int(i) in positions]
    if not cand:
        return None
    scores = matrix[cand] @ vector
    top = np.argsort(-scores, kind="stable")[:NEIGHBORS]
    weights = np.maximum(scores[top], 1e-6)
    xs = np.array([positions[int(ids[cand[t]])][0] for t in top])
    ys = np.array([positions[int(ids[cand[t]])][1] for t in top])
    return float(xs @ weights / weights.sum()), float(ys @ weights / weights.sum())


if __name__ == "__main__":
    raise SystemExit(0 if run() else 1)
