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
RELATED_PER_PAIR = 3  # 「間の言葉」: 始まりの言葉の組ごとに出す言葉の数
MULTI_START_EXTRA = 1  # 始まりの言葉が複数のとき、1つの言葉から出す枝を増やす数（6本 → 7本）
NEAR_START_SCORE = 0.9  # 言葉と始まりの言葉の cos類似度がこれ以上なら、画面で線を引く（選んでいない始まりの言葉に戻りやすくする）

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


class _Context:
    """網を広げるときに使う、ベクトルと候補（近い枝の候補は、語彙表の言葉とこの作業の始まりの言葉。
    意外な枝の候補は基本語）。"""

    def __init__(self, conn: sqlite3.Connection, start_ids: list[int], branches: int) -> None:
        self.ids, self.matrix, self.index = vectors.load(conn)
        vocab_ids = [r["id"] for r in conn.execute("SELECT id FROM words WHERE origin = 'vocab'")]
        common_ids = [r["id"] for r in conn.execute("SELECT id FROM words WHERE common = 1")]
        self.near_ok = np.isin(self.ids, np.array(vocab_ids + start_ids, dtype=np.int64))
        self.random_pool = self.ids[np.isin(self.ids, np.array(common_ids, dtype=np.int64))]
        self.top_k = min(len(self.ids), branches + TOP_EXTRA)


def _pick(
    ctx: _Context,
    rng: np.random.Generator,
    parent: int,
    scores: np.ndarray,
    branches: int,
    random_rate: float,
    in_net: set[int],
    linked: set[frozenset[int]],
    edges: list[tuple[int, int, float, bool]],
    blocked: frozenset[int] | set[int] = frozenset(),
    new_only: bool = False,
) -> list[int]:
    """parent の枝を最大 branches 本、edges に足す。網に新しく入った言葉の id を返す。
    scores は、全部の言葉との点数（候補でない言葉は -inf、自分も -inf）。blocked の言葉は枝にしない。
    new_only なら、すでに網にある言葉も枝にしない（枝が全部、網に新しく入る言葉になる）。"""
    ids, matrix, index = ctx.ids, ctx.matrix, ctx.index
    finite = int(np.isfinite(scores).sum())
    order = _top_order(scores, ctx.top_k)
    full = ctx.top_k >= finite
    pointer = 0
    new_words: list[int] = []
    for _ in range(branches):
        roll = rng.random()  # 1本ごとに必ず1つ引く
        child = None
        is_random = False
        if roll < random_rate and len(ctx.random_pool) > 0:
            for _ in range(RANDOM_PICK_TRIES):
                pick = int(ctx.random_pool[int(rng.integers(len(ctx.random_pool)))])
                if pick not in in_net and pick not in blocked:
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
                if frozenset((parent, cand)) not in linked and cand not in blocked and not (new_only and cand in in_net):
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
    return new_words


def _pick_between(
    ctx: _Context,
    parent: int,
    others: list[int],
    limit: int,
    in_net: set[int],
    linked: set[frozenset[int]],
    edges: list[tuple[int, int, float, bool]],
    blocked: frozenset[int] | set[int] = frozenset(),
) -> list[int]:
    """parent（現在地）と、others の始まりの言葉それぞれの双方に、できるだけ近い言葉を、始まりの言葉ごとに1語ずつ
    （最大 limit 語）選ぶ。近さは、2語との cos類似度の小さいほう（双方に近いほど大きい）。
    枝は parent から引き、あわせて、その始まりの言葉への線も足す（始まりの言葉に戻りやすくするため）。
    すでに網にある言葉と、blocked の言葉は選ばない。網に新しく入った言葉の id を返す。"""
    if not others or limit <= 0:
        return []
    ids, matrix, index = ctx.ids, ctx.matrix, ctx.index
    to_parent = matrix @ matrix[index[parent]]
    to_starts = matrix @ matrix[[index[s] for s in others]].T  # 言葉 × 始まりの言葉
    new_words: list[int] = []
    for k, start in enumerate(others[:limit]):
        scores = np.where(ctx.near_ok, np.minimum(to_parent, to_starts[:, k]), -np.inf)
        for taken in list(in_net) + list(blocked) + [parent]:
            if taken in index:
                scores[index[taken]] = -np.inf
        pos = int(np.argmax(scores))
        if np.isneginf(scores[pos]):
            break
        word = int(ids[pos])
        edges.append((parent, word, round(float(to_parent[pos]), 4), False))
        edges.append((start, word, round(float(to_starts[pos, k]), 4), False))
        linked.add(frozenset((parent, word)))
        linked.add(frozenset((start, word)))
        in_net.add(word)
        new_words.append(word)
    return new_words


def _link_starts(
    ctx: _Context,
    frontier: list[int],
    linked: set[frozenset[int]],
    edges: list[tuple[int, int, float, bool]],
) -> None:
    """始まりの言葉どうしは、全部の組に線を引く（入れた順。前の言葉が親）。枝を出す前に引くので、枝の本数には数えない。"""
    for a in range(len(frontier)):
        for b in range(a + 1, len(frontier)):
            pa, pb = frontier[a], frontier[b]
            if frozenset((pa, pb)) in linked:
                continue
            score = float(ctx.matrix[ctx.index[pa]] @ ctx.matrix[ctx.index[pb]])
            edges.append((pa, pb, round(score, 4), False))
            linked.add(frozenset((pa, pb)))


def _word_rng(seed: int, word_id: int) -> np.random.Generator:
    """言葉ごとの乱数。同じ seed・同じ言葉なら、いつ広げても同じ枝になる。"""
    return np.random.default_rng([seed, word_id])


def _build_first(
    conn: sqlite3.Connection,
    start_ids: list[int],
    branches: int,
    random_rate: float,
    seed: int,
) -> list[tuple[int, int, float, bool]]:
    """最初の網: 始まりの言葉どうしの線と、始まりの言葉それぞれの隣（1段目）だけ。あとは、言葉を選ぶたびに広げる。"""
    ctx = _Context(conn, start_ids, branches)
    if len(ctx.ids) == 0:
        return []
    in_net = set(start_ids)
    linked: set[frozenset[int]] = set()
    edges: list[tuple[int, int, float, bool]] = []
    frontier = [i for i in start_ids if i in ctx.index]
    _link_starts(ctx, frontier, linked, edges)
    total = branches + (MULTI_START_EXTRA if len(frontier) >= 2 else 0)
    for parent in frontier:
        # 始まりの言葉が複数のとき、枝の一部は、この言葉とほかの始まりの言葉それぞれの双方に近い言葉にする
        others = [s for s in frontier if s != parent]
        slots = len(_pick_between(ctx, parent, others, total, in_net, linked, edges))
        scores = np.where(ctx.near_ok, ctx.matrix @ ctx.matrix[ctx.index[parent]], -np.inf)
        scores[ctx.index[parent]] = -np.inf
        _pick(
            ctx, _word_rng(seed, parent), parent, scores, total - slots, random_rate, in_net, linked, edges,
            new_only=True,
        )
    return edges


def expand_work(conn: sqlite3.Connection, work_id: int, word: str) -> dict:
    """網の中の言葉 word の隣（次の段の言葉）を作って、網に足す。作業の形を返す。
    すでに広げた言葉は、何もしない（何度押しても、同じ網）。
    網に無い言葉は ValueError、作業が無ければ LookupError。"""
    work = get_work(conn, work_id)
    if work is None:
        raise LookupError("作業がありません")
    if word not in {n["text"] for n in work["nodes"]}:
        raise ValueError("この言葉は、網にありません")
    row = db.get_word(conn, word)
    if row is None:
        raise ValueError("この言葉は、網にありません")
    wid = int(row["id"])
    if conn.execute(
        "SELECT 1 FROM tree_edges WHERE work_id = ? AND parent_word_id = ? LIMIT 1", (work_id, wid)
    ).fetchone():
        return work
    settings = work["settings"]
    start_ids = [int(db.get_word(conn, w)["id"]) for w in work["start_words"] if db.get_word(conn, w)]
    ctx = _Context(conn, start_ids, settings["branches"])
    if wid not in ctx.index:
        return work  # ベクトルが無い言葉は広げられない
    rows = conn.execute(
        "SELECT parent_word_id, child_word_id FROM tree_edges WHERE work_id = ?", (work_id,)
    ).fetchall()
    in_net = set(start_ids) | {r["child_word_id"] for r in rows} | {r["parent_word_id"] for r in rows}
    linked = {frozenset((r["parent_word_id"], r["child_word_id"])) for r in rows}
    between = {int(db.get_word(conn, n["text"])["id"]) for n in work["nodes"] if n["related"]}
    in_net |= between
    scores = np.where(ctx.near_ok, ctx.matrix @ ctx.matrix[ctx.index[wid]], -np.inf)
    scores[ctx.index[wid]] = -np.inf
    edges: list[tuple[int, int, float, bool]] = []
    total = settings["branches"] + (MULTI_START_EXTRA if len(start_ids) >= 2 else 0)
    others = [s for s in start_ids if s != wid and s in ctx.index] if len(start_ids) >= 2 else []
    slots = len(_pick_between(ctx, wid, others, total, in_net, linked, edges, blocked=between))
    _pick(
        ctx, _word_rng(work["seed"], wid), wid, scores, total - slots,
        settings["random_rate"], in_net, linked, edges, blocked=between, new_only=True,
    )
    last = conn.execute(
        "SELECT COALESCE(MAX(ord), -1) FROM tree_edges WHERE work_id = ?", (work_id,)
    ).fetchone()[0]
    conn.executemany(
        "INSERT INTO tree_edges (work_id, ord, parent_word_id, child_word_id, score, is_random) "
        "VALUES (?, ?, ?, ?, ?, ?)",
        [(work_id, last + 1 + n, p, c, s, int(r)) for n, (p, c, s, r) in enumerate(edges)],
    )
    return get_work(conn, work_id) or work


def _build(
    conn: sqlite3.Connection,
    start_ids: list[int],
    branches: int,
    random_rate: float,
    seed: int,
) -> list[tuple[int, int, float, bool]]:
    """（全部の言葉の網。create_work の full=True のとき）
    線の一覧 (親の id, 子の id, 点数, 意外な枝か) を、作った順に返す。

    始まりの言葉どうしに線を引き、新しい言葉が出なくなるまで枝を広げ（段の上限は無い）、
    最後に、届かなかった語彙の言葉を、網の中でいちばん近い言葉に1本つなぐ。
    """
    ctx = _Context(conn, start_ids, branches)
    ids, matrix, index = ctx.ids, ctx.matrix, ctx.index
    if len(ids) == 0:
        return []
    rng = np.random.default_rng(seed)
    near_ok = ctx.near_ok

    in_net = set(start_ids)
    linked: set[frozenset[int]] = set()
    edges: list[tuple[int, int, float, bool]] = []
    frontier = [i for i in start_ids if i in index]
    _link_starts(ctx, frontier, linked, edges)

    while frontier:
        new_words: list[int] = []
        for chunk_start in range(0, len(frontier), CHUNK):
            chunk = frontier[chunk_start : chunk_start + CHUNK]
            all_scores = matrix[[index[i] for i in chunk]] @ matrix.T  # 親 × 全部の言葉
            all_scores[:, ~near_ok] = -np.inf
            for k, parent in enumerate(chunk):
                scores = all_scores[k]
                scores[index[parent]] = -np.inf
                new_words += _pick(ctx, rng, parent, scores, branches, random_rate, in_net, linked, edges)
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
    full: bool = False,
) -> dict:
    """網を作って保存する。前の作業中の網は、線ごと消す。作業の形（notice 付き）を返す。
    最初は、始まりの言葉の1段目だけ作る（あとは expand_work で、言葉を選ぶたびに広げる）。
    full=True なら、全部の言葉の網を作る（試作の比べ用）。"""
    start_ids, _ = ensure_word_vectors(conn, words)
    if full:
        edges = _build(conn, start_ids, branches, random_rate, seed)
    else:
        edges = _build_first(conn, start_ids, branches, random_rate, seed)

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


def _between_words(
    conn: sqlite3.Connection,
    starts: list[tuple[str, int]],
    exclude_ids: set[int],
) -> dict[int, list[str]]:
    """始まりの言葉の組（2語ずつ、全部の組）ごとに、間にある言葉を RELATED_PER_PAIR 語ずつ選ぶ。
    戻り値は、言葉の id → 組の2語（入れた順）。近さが弱くても、必ず出す。
    間にある言葉 ＝ 2語のベクトルの平均に近い、語彙表の言葉（始まりの言葉は除く）。
    exclude_ids（始まりの言葉の隣＝1段目の言葉）も除く（画面で、隣として別の場所に出るため）。
    同じ言葉は1つの組にだけ入れる（先の組が先に選ぶ）。保存せず、返すたびに計算する。"""
    ids, matrix, index = vectors.load(conn)
    starts = [(w, i) for w, i in starts if i in index]
    if len(starts) < 2 or len(ids) == 0:
        return {}
    vocab = [r["id"] for r in conn.execute("SELECT id FROM words WHERE origin = 'vocab'")]
    usable = np.isin(ids, np.array(vocab, dtype=np.int64))
    for _, sid in starts:
        usable[index[sid]] = False  # 始まりの言葉は、間の言葉に数えない
    for wid in exclude_ids:
        if wid in index:
            usable[index[wid]] = False
    owner: dict[int, list[str]] = {}
    for a in range(len(starts)):
        for b in range(a + 1, len(starts)):
            mean = matrix[index[starts[a][1]]] + matrix[index[starts[b][1]]]
            norm = float(np.linalg.norm(mean))
            if norm == 0:
                continue
            scores = np.where(usable, matrix @ (mean / norm), -np.inf)
            taken = 0
            for pos in _top_order(scores, min(len(ids), RELATED_PER_PAIR * len(starts) * len(starts) + 8)):
                if np.isneginf(scores[pos]):
                    break
                wid = int(ids[pos])
                if wid in owner:
                    continue
                owner[wid] = [starts[a][0], starts[b][0]]
                taken += 1
                if taken >= RELATED_PER_PAIR:
                    break
    return owner


def _add_near_starts(
    conn: sqlite3.Connection,
    nodes: list[dict],
    word_id: dict[str, int],
    start_words: list[str],
    forced: dict[str, dict[str, float]],
) -> None:
    """各言葉に near_starts を付ける: 近さ（cos類似度）が NEAR_START_SCORE 以上の始まりの言葉と、その点数。
    forced（保存した、始まりの言葉への線。現在地と始まりの言葉の双方に近い言葉）は、近さによらず入れる。
    始まりの言葉・組の間の言葉・親が始まりの言葉のときのその親（すでに線がある）は、入れない。"""
    for node in nodes:
        node["near_starts"] = []
    ids, matrix, index = vectors.load(conn)
    starts = [(w, index[word_id[w]]) for w in start_words if w in word_id and word_id[w] in index]
    if not starts or len(ids) == 0:
        return
    start_matrix = matrix[[i for _, i in starts]]
    for node in nodes:
        wid = word_id.get(node["text"])
        if node["depth"] == 0 or node["related"] or wid not in index:
            continue
        scores = start_matrix @ matrix[index[wid]]
        found = {
            w: round(float(x), 3)
            for (w, _), x in zip(starts, scores)
            if x >= NEAR_START_SCORE and w != node["parent"]
        }
        found.update(forced.get(node["text"], {}))
        node["near_starts"] = [{"start": w, "score": x} for w, x in found.items() if w != node["parent"]]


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
    word_id: dict[str, int] = {}
    for w in start_words:
        row = db.get_word(conn, w)
        if row is not None:
            word_id[w] = row["id"]
    # 始まりの言葉の隣（最初に出てきたときの親が、始まりの言葉）。組の間の言葉の候補から外す
    start_set = set(start_words)
    seen = set(start_words)
    neighbor_ids: set[int] = set()
    for r in rows:
        if r["child"] not in seen:
            seen.add(r["child"])
            if r["parent"] in start_set:
                neighbor_ids.add(r["child_word_id"])
    owner = _between_words(conn, [(w, word_id[w]) for w in start_words if w in word_id], neighbor_ids)
    depth_of = {w: 0 for w in start_words}
    # 組の間の言葉は、親の無い言葉として、1段目の位置に足す（最初の網は1段目だけなので、網に無いことがある）
    for wid, found in sorted(owner.items()):
        text = conn.execute("SELECT text FROM words WHERE id = ?", (wid,)).fetchone()["text"]
        if text in depth_of:
            continue
        depth_of[text] = 1
        word_id[text] = wid
        nodes.append({"text": text, "depth": 1, "parent": None, "related": found})
    for r in rows:
        word_id[r["parent"]] = r["parent_word_id"]
        word_id[r["child"]] = r["child_word_id"]
        if r["child"] not in depth_of:
            depth_of[r["child"]] = depth_of[r["parent"]] + 1
            nodes.append(
                {"text": r["child"], "depth": depth_of[r["child"]], "parent": r["parent"], "related": []}
            )
    # 保存した、始まりの言葉への線（親ではない始まりの言葉から、すでに網にある言葉への線）
    first_parent = {n["text"]: n["parent"] for n in nodes}
    forced: dict[str, dict[str, float]] = {}
    for r in rows:
        if r["parent"] in start_set and r["child"] not in start_set and first_parent.get(r["child"]) != r["parent"]:
            forced.setdefault(r["child"], {})[r["parent"]] = round(r["score"], 3)
    _add_near_starts(conn, nodes, word_id, start_words, forced)
    _add_maps(conn, nodes, word_id)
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
