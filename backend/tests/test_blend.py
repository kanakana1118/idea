from datetime import datetime

from app import db, tree

from .test_picks import make


def vocab_words(n):
    with db.connect() as conn:
        rows = conn.execute("SELECT text FROM words WHERE origin = 'vocab' ORDER BY id").fetchall()
    return [r["text"] for r in rows][:n]


def make_result(seeded, words):
    """作業を1つ作り、指定の語を残した完成品にする（ピックの手順は通さない）。完成品の id を返す。"""
    work = make(seeded, seed=len(words))
    with db.connect() as conn:
        cur = conn.execute(
            "INSERT INTO results (work_id, memo, created_at, bottle) VALUES (?, '', ?, 'angular')",
            (work["id"], datetime.now(tree.JST).isoformat(timespec="seconds")),
        )
        rid = int(cur.lastrowid)
        for n, w in enumerate(words):
            conn.execute(
                "INSERT INTO result_words (result_id, ord, word_id) VALUES (?, ?, ?)",
                (rid, n, db.get_word(conn, w)["id"]),
            )
    return rid


def blend(client, a, b, level=0, seed=0):
    return client.post("/api/blend", json={"a": a, "b": b, "level": level, "seed": seed})


def two_results(seeded, na=3, nb=4):
    words = vocab_words(na + nb)
    wa, wb = words[:na], words[na:]
    return make_result(seeded, wa), make_result(seeded, wb), wa, wb


def test_blend_shape_and_parents(seeded):
    a, b, wa, wb = two_results(seeded)
    res = blend(seeded, a, b, level=2, seed=3)
    assert res.status_code == 200
    out = res.json()["words"]
    assert len(out) == 4  # min(5, 多いほうの語数)
    texts = [x["word"] for x in out]
    assert len(set(texts)) == len(texts)  # 重ならない
    for x in out:
        assert x["word"] not in wa and x["word"] not in wb
        assert x["parents"][0] in wa and x["parents"][1] in wb


def test_blend_max_five(seeded):
    words = vocab_words(16)
    a, b = make_result(seeded, words[:8]), make_result(seeded, words[8:])
    assert len(blend(seeded, a, b, level=4).json()["words"]) == 5


def test_blend_is_deterministic_and_seed_changes_it(seeded):
    a, b, _, _ = two_results(seeded)
    first = blend(seeded, a, b, level=4, seed=1).json()
    assert blend(seeded, a, b, level=4, seed=1).json() == first
    seen = {str(blend(seeded, a, b, level=4, seed=s).json()) for s in range(10)}
    assert len(seen) > 1


def test_blend_swap_gives_same_words(seeded):
    a, b, _, _ = two_results(seeded)
    for seed in (0, 1, 2):
        ab = blend(seeded, a, b, level=3, seed=seed).json()["words"]
        ba = blend(seeded, b, a, level=3, seed=seed).json()["words"]
        assert [x["word"] for x in ab] == [x["word"] for x in ba]
        assert [x["parents"] for x in ab] == [x["parents"][::-1] for x in ba]


def test_blend_level_zero_is_nearest(seeded):
    import numpy as np

    from app import vectors

    a, b, wa, wb = two_results(seeded, 1, 1)
    out = blend(seeded, a, b, level=0, seed=5).json()["words"]
    assert len(out) == 1
    with db.connect() as conn:
        ids, matrix, index = vectors.load(conn)
        va = vectors.vector_of(conn, db.get_word(conn, wa[0])["id"])
        vb = vectors.vector_of(conn, db.get_word(conn, wb[0])["id"])
        mean = (va + vb) / np.linalg.norm(va + vb)
        vocab = {r["id"] for r in conn.execute("SELECT id FROM words WHERE origin = 'vocab'")}
        best = max(
            (i for i in ids if int(i) in vocab and int(i) not in {
                db.get_word(conn, wa[0])["id"], db.get_word(conn, wb[0])["id"]}),
            key=lambda i: float(matrix[index[int(i)]] @ mean),
        )
        want = conn.execute("SELECT text FROM words WHERE id = ?", (int(best),)).fetchone()["text"]
    assert out[0]["word"] == want
    assert out[0]["parents"] == [wa[0], wb[0]]
    # seed を変えても、level 0 は同じ語
    assert blend(seeded, a, b, level=0, seed=9).json()["words"][0]["word"] == want


def test_blend_errors(seeded):
    a, b, _, _ = two_results(seeded)
    assert blend(seeded, a, 9999).status_code == 404
    assert blend(seeded, 9999, b).status_code == 404
    assert blend(seeded, a, a).status_code == 422
    assert blend(seeded, a, b, level=5).status_code == 422
    assert blend(seeded, a, b, level=-1).status_code == 422
    assert blend(seeded, a, b, seed=-1).status_code == 422
    assert seeded.post("/api/blend", json={"a": a, "b": b}).status_code == 422


def test_blend_empty_when_no_kept_words(seeded):
    a = make_result(seeded, [])
    b = make_result(seeded, vocab_words(3))
    assert blend(seeded, a, b).json() == {"words": []}
    assert blend(seeded, b, a).json() == {"words": []}
