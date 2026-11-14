import pytest

from app import db, tree


def make_common(names=None, count=30):
    """テスト用の200語は common が全部 0。基本語が要るテストでは、一部を 1 にする。"""
    with db.connect() as conn:
        if names is None:
            rows = conn.execute(
                "SELECT text FROM words WHERE text NOT IN ('夜', '月', '星', '宵') ORDER BY id LIMIT ?",
                (count,),
            ).fetchall()
            names = [r["text"] for r in rows]
        conn.executemany("UPDATE words SET common = 1 WHERE text = ?", [(n,) for n in names])
    return set(names)


def post(client, **body):
    return client.post("/api/works", json=body)


def check_graph(work):
    """どの網でも成り立つこと: 言葉は重ならない・自分への線が無い・同じ2語の間の線は1本。"""
    texts = [n["text"] for n in work["nodes"]]
    assert len(texts) == len(set(texts))
    pairs = [frozenset((e["parent"], e["child"])) for e in work["edges"]]
    assert all(len(p) == 2 for p in pairs)
    assert len(pairs) == len(set(pairs))
    assert all(e["parent"] in texts and e["child"] in texts for e in work["edges"])


def test_single_word_children_in_order(seeded):
    res = post(seeded, words=["夜"], depth=1, branches=3)
    assert res.status_code == 201
    work = res.json()
    assert work["status"] == "draft"
    assert work["start_words"] == ["夜"]
    assert [e["child"] for e in work["edges"][:3]] == ["宵", "月", "星"]
    assert all(e["parent"] == "夜" and e["random"] is False for e in work["edges"][:3])
    assert work["nodes"][0] == {"text": "夜", "depth": 0, "parent": None, "related": [], "maps": {}}
    assert work["nodes"][1] == {"text": "宵", "depth": 1, "parent": "夜", "related": [], "maps": {}}
    assert work["notice"] is None
    check_graph(work)


def test_score_is_cosine(seeded):
    work = post(seeded, words=["夜"], depth=1, branches=1).json()
    assert work["edges"][0]["child"] == "宵"
    assert work["edges"][0]["score"] == pytest.approx(0.979, abs=0.001)


def test_all_vocab_words_are_in_net(seeded):
    work = post(seeded, words=["夜"], branches=3, level=0).json()
    check_graph(work)
    # 語彙表の200語が全部入る（枝で届かなかった言葉は、いちばん近い言葉に1本つながる）
    assert len(work["nodes"]) == 200
    assert len(work["edges"]) >= 199
    # 夜の子は、近い枝3本（depth は使わない）
    assert [e["parent"] for e in work["edges"][:3]] == ["夜"] * 3
    assert all(n["depth"] >= 1 for n in work["nodes"][1:])
    assert all(n["parent"] is not None for n in work["nodes"][1:])


def test_orphans_are_linked_to_nearest_net_word(seeded):
    work = post(seeded, words=["夜"], branches=1, level=0).json()
    # 枝は1本ずつなので、枝では届かない言葉が多い。それでも全部が入り、線は言葉の数−1本以上
    assert len(work["nodes"]) == 200
    assert not any(e["random"] for e in work["edges"])
    child_count = {}
    for e in work["edges"]:
        child_count[e["child"]] = child_count.get(e["child"], 0) + 1
    assert all(child_count.get(n["text"], 0) >= 1 for n in work["nodes"][1:])


def test_depth_is_accepted_but_not_used(seeded):
    one = post(seeded, words=["夜", "月"], depth=1, seed=5).json()
    three = post(seeded, words=["夜", "月"], depth=3, seed=5).json()
    assert one["edges"] == three["edges"]
    assert one["settings"]["depth"] == 1 and three["settings"]["depth"] == 3


def test_start_words_get_linked_without_new_words(seeded):
    work = post(seeded, words=["夜", "月"], depth=1, branches=2).json()
    check_graph(work)
    assert [n["text"] for n in work["nodes"][:2]] == ["夜", "月"]
    assert sum(1 for e in work["edges"] if {e["parent"], e["child"]} == {"夜", "月"}) == 1
    # 月は、すでに夜と線があるので、夜以外の近い言葉を2本出す
    assert [e["child"] for e in work["edges"] if e["parent"] == "月"] == ["宵", "星"]


def test_all_start_words_are_linked_to_each_other(seeded):
    work = post(seeded, words=["夜", "月", "星"], depth=1, branches=1).json()
    check_graph(work)
    pairs = {frozenset((e["parent"], e["child"])) for e in work["edges"]}
    for pair in ({"夜", "月"}, {"夜", "星"}, {"月", "星"}):
        assert frozenset(pair) in pairs
    # 始まりの言葉どうしの線が先（入れた順）。枝の本数には数えない
    assert [(e["parent"], e["child"]) for e in work["edges"][:3]] == [("夜", "月"), ("夜", "星"), ("月", "星")]


def test_related_words_between_each_pair_of_start_words(seeded):
    work = post(seeded, words=["夜", "月"], branches=8).json()
    related = {n["text"]: n["related"] for n in work["nodes"] if n["related"]}
    # 夜と月の間の言葉が、3語（近さが弱くても出す）。始まりの言葉の隣（1段目）は除く
    assert len(related) == tree.RELATED_PER_PAIR
    assert all(r == ["夜", "月"] for r in related.values())
    neighbors = {n["text"] for n in work["nodes"] if n["parent"] in ("夜", "月")}
    assert not set(related) & neighbors
    got = seeded.get(f"/api/works/{work['id']}").json()
    assert got["nodes"] == work["nodes"]


def test_related_three_words_for_every_pair(seeded):
    work = post(seeded, words=["夜", "月", "星"], branches=1).json()
    related = {n["text"]: n["related"] for n in work["nodes"] if n["related"]}
    pairs = [tuple(r) for r in related.values()]
    assert len(related) == 3 * tree.RELATED_PER_PAIR  # 3つの組 × 3語。同じ言葉は1つの組だけ
    for pair in (("夜", "月"), ("夜", "星"), ("月", "星")):
        assert pairs.count(pair) == tree.RELATED_PER_PAIR
    assert not set(related) & {"夜", "月", "星"}


def test_related_is_empty_for_one_start_word(seeded):
    work = post(seeded, words=["夜"], branches=1).json()
    assert all(n["related"] == [] for n in work["nodes"])


def test_same_seed_same_net(seeded):
    make_common()
    first = post(seeded, words=["夜", "月"], level=4, seed=7).json()
    again = post(seeded, words=["夜", "月"], level=4, seed=7).json()
    for key in ("nodes", "edges", "settings", "seed"):
        assert first[key] == again[key]
    other = post(seeded, words=["夜", "月"], level=4, seed=8).json()
    assert other["edges"] != first["edges"]


def test_random_rate_one_makes_only_random_edges(seeded):
    common = make_common()
    work = post(seeded, words=["夜"], depth=1, branches=4, random_rate=1).json()
    check_graph(work)
    first = work["edges"][:4]
    assert all(e["parent"] == "夜" and e["random"] for e in first)
    assert all(e["child"] in common for e in first)
    # 意外な枝の点数も、本当の cos類似度（夜とは直角なので小さい）
    assert all(e["score"] < 0.5 for e in first)
    assert len(work["nodes"]) == 200


def test_level_zero_has_no_random_edges_and_higher_has_more(seeded):
    make_common()
    zero = post(seeded, words=["夜"], level=0, seed=1).json()
    assert zero["settings"]["random_rate"] == 0
    assert not any(e["random"] for e in zero["edges"])
    top = post(seeded, words=["夜"], level=4, seed=1).json()
    assert top["settings"]["random_rate"] == tree.RANDOM_RATES[4]
    assert any(e["random"] for e in top["edges"])


def test_random_rate_overrides_level(seeded):
    work = post(seeded, words=["夜"], level=4, random_rate=0).json()
    assert work["settings"]["random_rate"] == 0
    assert work["settings"]["level"] == 4


def test_unknown_word_gets_vector_and_branches(seeded):
    before = seeded.get("/api/health").json()
    work = post(seeded, words=["ほうき星の夜"], depth=1).json()
    assert [e["parent"] for e in work["edges"][: tree.DEFAULT_BRANCHES]] == ["ほうき星の夜"] * tree.DEFAULT_BRANCHES
    assert work["notice"] is None
    after = seeded.get("/api/health").json()
    assert after["words"] == before["words"] + 1
    assert after["vectors"] == before["vectors"] + 1
    with db.connect() as conn:
        row = db.get_word(conn, "ほうき星の夜")
        assert row["origin"] == "user" and row["common"] == 0


def test_unknown_word_embedder_down(client, fake):
    fake.up = False
    res = post(client, words=["新しい言葉"])
    assert res.status_code == 201
    work = res.json()
    assert work["edges"] == []
    assert work["nodes"] == [{"text": "新しい言葉", "depth": 0, "parent": None, "related": [], "maps": {}}]
    assert "embedder" in work["notice"] and "新しい言葉" in work["notice"]
    again = client.get(f"/api/works/{work['id']}").json()
    assert again["notice"] is None


def test_embedder_down_but_vector_saved(seeded, fake):
    fake.up = False
    work = post(seeded, words=["夜"], depth=1, branches=2).json()
    assert [e["parent"] for e in work["edges"][:2]] == ["夜", "夜"] and work["notice"] is None


def test_new_work_replaces_draft(seeded):
    first = post(seeded, words=["夜"]).json()
    second = post(seeded, words=["月"]).json()
    assert second["id"] != first["id"]
    assert seeded.get(f"/api/works/{first['id']}").status_code == 404
    assert seeded.get(f"/api/works/{second['id']}").status_code == 200
    with db.connect() as conn:
        assert conn.execute("SELECT COUNT(*) FROM works").fetchone()[0] == 1
        ids = {r[0] for r in conn.execute("SELECT DISTINCT work_id FROM tree_edges")}
    assert ids == {second["id"]}


def test_get_work_same_as_post(seeded):
    made = post(seeded, words=["夜", "月"], level=2, seed=3).json()
    got = seeded.get(f"/api/works/{made['id']}").json()
    assert got == {**made, "notice": None}
    assert set(got) == {
        "id", "status", "start_words", "seed", "settings", "model",
        "created_at", "nodes", "edges", "notice",
    }
    assert got["model"] == "test-model"
    assert got["created_at"].endswith("+09:00")


def test_get_missing_work_is_404(client):
    assert client.get("/api/works/999").status_code == 404


def test_words_are_stripped_and_deduped(seeded):
    work = post(seeded, words=[" 夜 ", "夜", "月"], depth=1, branches=1).json()
    assert work["start_words"] == ["夜", "月"]


def test_bad_input_is_400(seeded):
    cases = [
        {"words": []},
        {},
        {"words": ["夜", "月", "星", "宵", "海", "山"]},
        {"words": [""]},
        {"words": ["夜", "   "]},
        {"words": ["あ" * 51]},
        {"words": ["夜"], "level": -1},
        {"words": ["夜"], "level": 5},
        {"words": ["夜"], "depth": 0},
        {"words": ["夜"], "depth": 4},
        {"words": ["夜"], "branches": 0},
        {"words": ["夜"], "branches": 9},
        {"words": ["夜"], "random_rate": -0.1},
        {"words": ["夜"], "random_rate": 1.1},
        {"words": ["夜"], "seed": -1},
        {"words": ["夜"], "seed": 2147483648},
    ]
    for body in cases:
        assert seeded.post("/api/works", json=body).status_code == 400, body
    with db.connect() as conn:
        assert conn.execute("SELECT COUNT(*) FROM works").fetchone()[0] == 0


def test_five_words_and_limits_are_ok(seeded):
    words = ["夜", "月", "星", "宵", "海"]
    res = post(seeded, words=words, depth=3, branches=8, level=4, random_rate=1, seed=2147483647)
    assert res.status_code == 201
    check_graph(res.json())
    assert post(seeded, words=["あ" * 50]).status_code == 201


def test_start_random(seeded):
    common = make_common(count=12)
    first = seeded.get("/api/start/random").json()["words"]
    assert len(first) == 5 and len(set(first)) == 5
    assert set(first) <= common
    seen = {tuple(seeded.get("/api/start/random").json()["words"]) for _ in range(10)}
    assert len(seen | {tuple(first)}) > 1  # 毎回変わる


def test_start_random_few_and_none(seeded):
    assert seeded.get("/api/start/random").json() == {"words": []}
    common = make_common(["海", "山", "川"])
    words = seeded.get("/api/start/random").json()["words"]
    assert sorted(words) == sorted(common)
