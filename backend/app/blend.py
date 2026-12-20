"""掛け合わせ。2つの完成品の残した語から、新しい始まりの言葉の候補を作る。

交叉: 組にした2語のベクトルの平均に近い言葉を探す。突然変異: level が大きいほど、上位の中から広く選ぶ。
乱数は (小さい id, 大きい id, seed) から作るので、a と b を入れ替えても、同じ言葉の組・同じ言葉が出る。
"""

import random
import sqlite3

import numpy as np

from . import vectors

MAX_WORDS = 5  # 返す言葉の数の上限
LEVELS = 5  # 意外さの段（0〜4。準備画面と同じ）
PER_LEVEL = 3  # 1段上がるごとに、選ぶ元の上位の数が増える数（上位 1 + level × 3 語）
MAX_SEED = 2147483647


def kept_words(conn: sqlite3.Connection, result_id: int) -> list[tuple[int, str]] | None:
    """完成品の残した語（外した語は入っていない）のうち、ベクトルがある語。(id, 言葉) を並び順に。完成品が無ければ None。"""
    if conn.execute("SELECT 1 FROM results WHERE id = ?", (result_id,)).fetchone() is None:
        return None
    rows = conn.execute(
        "SELECT w.id, w.text FROM result_words r JOIN words w ON w.id = r.word_id "
        "WHERE r.result_id = ? ORDER BY r.ord",
        (result_id,),
    ).fetchall()
    has = vectors.load(conn)[2]
    return [(int(r["id"]), r["text"]) for r in rows if int(r["id"]) in has]


def make_pairs(
    lo: list[tuple[int, str]], hi: list[tuple[int, str]], rng: random.Random
) -> list[tuple[tuple[int, str], tuple[int, str]]]:
    """それぞれを混ぜ、k 番目どうしを組にする。足りないほうは頭から繰り返す。組の数は min(5, 多いほうの語数)。"""
    if not lo or not hi:
        return []
    lo, hi = list(lo), list(hi)
    rng.shuffle(lo)
    rng.shuffle(hi)
    count = min(MAX_WORDS, max(len(lo), len(hi)))
    return [(lo[k % len(lo)], hi[k % len(hi)]) for k in range(count)]


def blend(conn: sqlite3.Connection, a: int, b: int, level: int, seed: int) -> list[dict] | None:
    """a・b の完成品の id から、{word, parents: [a の語, b の語]} を最大5つ。どちらかの完成品が無ければ None。"""
    words_a = kept_words(conn, a)
    words_b = kept_words(conn, b)
    if words_a is None or words_b is None:
        return None
    swapped = a > b  # 乱数と組は、小さい id を前にして作る（入れ替えても同じ）
    lo, hi = (words_b, words_a) if swapped else (words_a, words_b)
    rng = random.Random(f"blend:{min(a, b)}:{max(a, b)}:{seed}")
    pairs = make_pairs(lo, hi, rng)
    if not pairs:
        return []

    ids, matrix, index = vectors.load(conn)
    # 候補は、網の「近い言葉」と同じ、語彙表の言葉だけ（tree._Context.near_ok と同じ絞り方）
    vocab = [r["id"] for r in conn.execute("SELECT id FROM words WHERE origin = 'vocab'")]
    allowed = np.isin(ids, np.array(vocab, dtype=np.int64))
    blocked = {i for i, _ in words_a} | {i for i, _ in words_b}
    # 残した語は、ベクトルが無い語も含めて全部除く
    for r in conn.execute(
        "SELECT word_id FROM result_words WHERE result_id IN (?, ?)", (a, b)
    ):
        blocked.add(int(r["word_id"]))
    top = 1 + level * PER_LEVEL

    out: list[dict] = []
    taken: set[int] = set()
    for (p_lo, p_hi) in pairs:
        mean = matrix[index[p_lo[0]]] + matrix[index[p_hi[0]]]
        norm = float(np.linalg.norm(mean))
        parents = [p_hi[1], p_lo[1]] if swapped else [p_lo[1], p_hi[1]]
        if norm == 0:
            continue
        scores = np.where(allowed, matrix @ (mean / norm), -np.inf)
        for i in blocked | taken:
            if i in index:
                scores[index[i]] = -np.inf
        order = np.argsort(-scores, kind="stable")[:top]
        cands = [int(p) for p in order if np.isfinite(scores[p])]
        if not cands:
            continue
        pos = cands[rng.randrange(len(cands))]
        taken.add(int(ids[pos]))
        out.append({"word": _text(conn, int(ids[pos])), "parents": parents})
    return out


def _text(conn: sqlite3.Connection, word_id: int) -> str:
    return conn.execute("SELECT text FROM words WHERE id = ?", (word_id,)).fetchone()["text"]
