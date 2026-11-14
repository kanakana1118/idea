"""網（ツリー）を作って保存し、返す。

始まりの言葉（1〜5語）から、近い言葉を段ごとに広げる。同じ言葉は1回だけ出し、線だけを増やす（形はグラフ）。
乱数は seed から作るので、同じ seed・語彙表・モデル・設定なら同じ網になる。
"""

import json
import random
import sqlite3
from datetime import datetime, timedelta, timezone

import numpy as np

from . import config, db, embed, make_map, vectors

# ---- 数の定数（デバッグ画面ができるまで、ここで変える） ----
MAX_START_WORDS = 5  # 始まりの言葉の数
MAX_LEN = 50  # 1語の長さ
DEFAULT_DEPTH = 2  # 段の数
MAX_DEPTH = 3
DEFAULT_BRANCHES = 6  # 1つの言葉から出す枝の数
MAX_BRANCHES = 8
RANDOM_RATES = [0, 0.05, 0.10, 0.20, 0.30]  # 意外さのつまみの段ごとの、意外な枝になる確率
MAX_SEED = 2147483647
RANDOM_START_COUNT = 5  # ランダムな始まりの候補の数
RANDOM_PICK_TRIES = 20  # 意外な枝で、網にまだ無い基本語を探す回数
RELATED_TOP = 300  # 「関連」: 始まりの言葉ごとに、近い順の上位何語を見るか
RELATED_SHOW = 3  # 「関連」で出す言葉の数（関連する始まりの言葉が多い順、同じなら近さの合計が大きい順）

NOTICE_NO_EMBEDDER = "ベクトルのサーバー（embedder）を起動すると、網を広げられます（広げられなかった言葉: {words}）"
JST = timezone(timedelta(hours=9))


def ensure_word_vectors(conn: sqlite3.Connection, texts: list[str]) -> tuple[list[int], bool]:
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


def random_start_words(conn: sqlite3.Connection) -> list[str]:
    """基本語（いまは words.common = 1）から、無作為に5語（重なりなし）。毎回変わる。"""
    rows = conn.execute("SELECT text FROM words WHERE common = 1").fetchall()
    return random.sample([r["text"] for r in rows], min(RANDOM_START_COUNT, len(rows)))


CHUNK = 1000  # 親を何語ずつまとめて、全部の言葉との掛け算をするか（メモリを抑える）
TOP_EXTRA = 32  # 近い順に、B 本のほかに先に選んでおく言葉の数（足りなければ全部を並べ替える）


def _build(
    conn: sqlite3.Connection,
    start_ids: list[int],
    branches: int,
    random_rate: float,
    seed: int,
) -> list[tuple[int, int, float, bool]]:
    """線の一覧 (親の id, 子の id, 点数, 意外な枝か) を、作った順に返す。

    始まりの言葉どうしに線を引き、新しい言葉が出なくなるまで枝を広げ（段の上限は無い）、
    最後に、届かなかった語彙の言葉を、網の中でいちばん近い言葉に1本つなぐ。
    """
    ids, matrix, index = vectors.load(conn)
    if len(ids) == 0:
        return []
    rng = np.random.default_rng(seed)

    # 近い枝の候補: 語彙表の言葉と、この作業の始まりの言葉。意外な枝の候補: 基本語
    vocab_ids = [r["id"] for r in conn.execute("SELECT id FROM words WHERE origin = 'vocab'")]
    common_ids = [r["id"] for r in conn.execute("SELECT id FROM words WHERE common = 1")]
    near_ok = np.isin(ids, np.array(vocab_ids + start_ids, dtype=np.int64))
    random_pool = ids[np.isin(ids, np.array(common_ids, dtype=np.int64))]
    top_k = min(len(ids), branches + TOP_EXTRA)

    in_net = set(start_ids)
    linked: set[frozenset[int]] = set()
    edges: list[tuple[int, int, float, bool]] = []
    frontier = [i for i in start_ids if i in index]

    # 始まりの言葉どうしは、全部の組に線を引く（入れた順。前の言葉が親）。枝を出す前に引くので、枝の本数には数えない
    for a in range(len(frontier)):
        for b in range(a + 1, len(frontier)):
            pa, pb = frontier[a], frontier[b]
            if frozenset((pa, pb)) in linked:
                continue
            score = float(matrix[index[pa]] @ matrix[index[pb]])
            edges.append((pa, pb, round(score, 4), False))
            linked.add(frozenset((pa, pb)))

    while frontier:
        new_words: list[int] = []
        for chunk_start in range(0, len(frontier), CHUNK):
            chunk = frontier[chunk_start : chunk_start + CHUNK]
            all_scores = matrix[[index[i] for i in chunk]] @ matrix.T  # 親 × 全部の言葉
            all_scores[:, ~near_ok] = -np.inf
            for k, parent in enumerate(chunk):
                scores = all_scores[k]
                scores[index[parent]] = -np.inf
                finite = int(np.isfinite(scores).sum())
                order = _top_order(scores, top_k)
                full = top_k >= finite
                pointer = 0
                for _ in range(branches):
                    roll = rng.random()  # 1本ごとに必ず1つ引く
                    child = None
                    is_random = False
                    if roll < random_rate and len(random_pool) > 0:
                        for _ in range(RANDOM_PICK_TRIES):
                            pick = int(random_pool[int(rng.integers(len(random_pool)))])
                            if pick not in in_net:
                                child, is_random = pick, True
                                break
                    if child is None:
                        while True:
                            if pointer >= len(order) and not full:
                                order = np.argsort(-scores, kind="stable")  # 足りなくなったら、全部を並べ替える
                                full = True
                            if pointer >= len(order) or np.isneginf(scores[order[pointer]]):
                                break
                            cand = int(ids[order[pointer]])
                            pointer += 1
                            if frozenset((parent, cand)) not in linked:
                                child = cand
                                break
                    if child is None:
                        break
                    score = float(matrix[index[parent]] @ matrix[index[child]])
                    edges.append((parent, child, round(score, 4), is_random))
                    linked.add(frozenset((parent, child)))
                    if child not in in_net:
                        in_net.add(child)
                        new_words.append(child)
        frontier = [i for i in new_words if i in index]

    # 届かなかった語彙の言葉は、この時点の網の中で、いちばん近い言葉に1本つなぐ（id の順）
    net_rows = np.array(sorted(index[i] for i in in_net if i in index), dtype=np.int64)
    orphans = [int(i) for i in ids[near_ok] if int(i) not in in_net]
    if len(net_rows) > 0:
        for chunk_start in range(0, len(orphans), CHUNK):
            chunk = orphans[chunk_start : chunk_start + CHUNK]
            scores = matrix[[index[i] for i in chunk]] @ matrix[net_rows].T
            best = scores.argmax(axis=1)
            for n, (child, b) in enumerate(zip(chunk, best)):
                parent = int(ids[net_rows[b]])
                edges.append((parent, child, round(float(scores[n, b]), 4), False))
    return edges


def _top_order(scores: np.ndarray, k: int) -> np.ndarray:
    """点数の高い順に上位 k 個の位置。同じ点数は位置（＝id）の小さい順。"""
    if k >= len(scores):
        return np.argsort(-scores, kind="stable")
    part = np.argpartition(-scores, k - 1)[:k]
    return part[np.lexsort((part, -scores[part]))]


def create_work(
    conn: sqlite3.Connection,
    words: list[str],
    level: int,
    depth: int,
    branches: int,
    random_rate: float,
    seed: int,
) -> dict:
    """網を作って保存する。前の作業中の網は、線ごと消す。作業の形（notice 付き）を返す。"""
    start_ids, _ = ensure_word_vectors(conn, words)
    edges = _build(conn, start_ids, branches, random_rate, seed)

    ids, _, index = vectors.load(conn)
    failed = [w for w, i in zip(words, start_ids) if i not in index]
    notice = NOTICE_NO_EMBEDDER.format(words="・".join(failed)) if failed else None

    cur = conn.execute(
        "INSERT INTO works (start_words, seed, settings, model, status, created_at) "
        "VALUES (?, ?, ?, ?, 'draft', ?)",
        (
            json.dumps(words, ensure_ascii=False),
            seed,
            json.dumps(
                {"depth": depth, "branches": branches, "level": level, "random_rate": random_rate}
            ),
            config.embed_model(),
            datetime.now(JST).isoformat(timespec="seconds"),
        ),
    )
    work_id = int(cur.lastrowid)
    conn.executemany(
        "INSERT INTO tree_edges (work_id, ord, parent_word_id, child_word_id, score, is_random) "
        "VALUES (?, ?, ?, ?, ?, ?)",
        [(work_id, n, p, c, s, int(r)) for n, (p, c, s, r) in enumerate(edges)],
    )
    # 前の作業中の網は、新しい網を保存したあとで消す（先に消すと、SQLite が id を使い回すため）
    for row in conn.execute(
        "SELECT id FROM works WHERE status = 'draft' AND id != ?", (work_id,)
    ).fetchall():
        conn.execute("DELETE FROM tree_edges WHERE work_id = ?", (row["id"],))
        conn.execute("DELETE FROM works WHERE id = ?", (row["id"],))
    return get_work(conn, work_id, notice) or {}


def _add_maps(conn: sqlite3.Connection, nodes: list[dict], word_id: dict[str, int]) -> None:
    """各言葉に、地図の座標 maps（{"umap": [x, y]}）を付ける。地図が無ければ空。
    語彙に無い言葉は、近い語彙の言葉の場所から決める。"""
    positions = make_map.load_positions(conn)
    ids, matrix, _ = vectors.load(conn) if positions else (None, None, None)
    for node in nodes:
        node["maps"] = {}
        if not positions:
            continue
        wid = word_id.get(node["text"])
        pos = positions.get(wid) if wid is not None else None
        if pos is None and wid is not None:
            vec = vectors.vector_of(conn, wid)
            if vec is not None:
                pos = make_map.position_near(positions, ids, matrix, vec)
        if pos is not None:
            node["maps"][make_map.LAYOUT] = [round(pos[0], 3), round(pos[1], 3)]


def _add_related(
    conn: sqlite3.Connection, nodes: list[dict], word_id: dict[str, int], start_words: list[str]
) -> None:
    """各言葉に related を付ける: その言葉を、近い順の上位 RELATED_TOP 語に含む始まりの言葉（入れた順）。
    2つ以上のものから、関連が多い順（同じなら近さの合計が大きい順）に RELATED_SHOW 語だけ入れる。
    始まりの言葉どうしは数えない。保存せず、返すたびに計算する。"""
    ids, matrix, index = vectors.load(conn)
    starts = [(w, word_id[w]) for w in start_words if w in word_id and word_id[w] in index]
    if len(starts) < 2 or len(ids) == 0:
        return
    vocab = [r["id"] for r in conn.execute("SELECT id FROM words WHERE origin = 'vocab'")]
    usable = np.isin(ids, np.array(vocab, dtype=np.int64))
    for _, sid in starts:
        usable[index[sid]] = False  # 始まりの言葉は、関連の相手に数えない
    owners: dict[int, list[str]] = {}
    closeness: dict[int, float] = {}
    for text, sid in starts:
        scores = np.where(usable, matrix @ matrix[index[sid]], -np.inf)
        top = _top_order(scores, min(RELATED_TOP, int(usable.sum())))
        for pos in top:
            if np.isneginf(scores[pos]):
                break
            owners.setdefault(int(ids[pos]), []).append(text)
            closeness[int(ids[pos])] = closeness.get(int(ids[pos]), 0.0) + float(scores[pos])
    chosen = sorted(
        (wid for wid, found in owners.items() if len(found) >= 2),
        key=lambda wid: (-len(owners[wid]), -closeness[wid], wid),
    )[:RELATED_SHOW]
    shown = set(chosen)
    for node in nodes:
        wid = word_id.get(node["text"], -1)
        if wid in shown:
            node["related"] = owners[wid]


def get_work(conn: sqlite3.Connection, work_id: int, notice: str | None = None) -> dict | None:
    """作業の形を返す。無ければ None。nodes と edges は、保存した線の順から作り直す。"""
    work = conn.execute("SELECT * FROM works WHERE id = ?", (work_id,)).fetchone()
    if work is None:
        return None
    rows = conn.execute(
        "SELECT e.parent_word_id, e.child_word_id, e.score, e.is_random, p.text AS parent, c.text AS child "
        "FROM tree_edges e JOIN words p ON p.id = e.parent_word_id JOIN words c ON c.id = e.child_word_id "
        "WHERE e.work_id = ? ORDER BY e.ord",
        (work_id,),
    ).fetchall()
    start_words = json.loads(work["start_words"])
    nodes = [{"text": w, "depth": 0, "parent": None, "related": []} for w in start_words]
    word_id = {}
    for w in start_words:
        row = db.get_word(conn, w)
        if row is not None:
            word_id[w] = row["id"]
    depth_of = {w: 0 for w in start_words}
    for r in rows:
        word_id[r["parent"]] = r["parent_word_id"]
        word_id[r["child"]] = r["child_word_id"]
        if r["child"] not in depth_of:
            depth_of[r["child"]] = depth_of[r["parent"]] + 1
            nodes.append(
                {"text": r["child"], "depth": depth_of[r["child"]], "parent": r["parent"], "related": []}
            )
    _add_maps(conn, nodes, word_id)
    _add_related(conn, nodes, word_id, start_words)
    return {
        "id": work["id"],
        "status": work["status"],
        "start_words": start_words,
        "seed": work["seed"],
        "settings": json.loads(work["settings"]),
        "model": work["model"],
        "created_at": work["created_at"],
        "nodes": nodes,
        "edges": [
            {
                "parent": r["parent"],
                "child": r["child"],
                "score": round(r["score"], 4),
                "random": bool(r["is_random"]),
            }
            for r in rows
        ],
        "notice": notice,
    }
