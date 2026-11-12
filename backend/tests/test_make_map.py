import numpy as np

from app import db, embed, make_map

from .test_works import post


def fake_umap(matrix, seed=42):
    # 先頭の2次元を、そのまま座標にする（形だけの偽物）
    return matrix[:, :2].astype(np.float32) * 10


def test_make_map_saves_all_vocab_words(seeded, monkeypatch):
    monkeypatch.setattr(embed, "umap_positions", fake_umap)
    assert make_map.run() == 200
    with db.connect() as conn:
        assert conn.execute("SELECT COUNT(*) FROM word_positions WHERE layout = 'umap'").fetchone()[0] == 200
    assert make_map.run() == 200  # 作り直しても重ならない
    with db.connect() as conn:
        assert conn.execute("SELECT COUNT(*) FROM word_positions").fetchone()[0] == 200


def test_make_map_without_embedder_makes_nothing(seeded, monkeypatch):
    monkeypatch.setattr(embed, "umap_positions", lambda matrix, seed=42: None)
    assert make_map.run() == 0
    with db.connect() as conn:
        assert conn.execute("SELECT COUNT(*) FROM word_positions").fetchone()[0] == 0


def test_work_nodes_have_maps(seeded, monkeypatch):
    assert post(seeded, words=["夜"]).json()["nodes"][0]["maps"] == {}  # 地図が無ければ空
    monkeypatch.setattr(embed, "umap_positions", fake_umap)
    make_map.run()
    work = post(seeded, words=["夜", "ほうき星の夜"]).json()
    maps = {n["text"]: n["maps"] for n in work["nodes"]}
    assert all("umap" in m for m in maps.values())
    # 夜は x=10 の近く。語彙に無い言葉は、近い言葉の場所の平均になる（地図のどこかに入る）
    assert maps["夜"]["umap"][0] == 10.0
    xs = [m["umap"][0] for m in maps.values()]
    assert min(xs) <= maps["ほうき星の夜"]["umap"][0] <= max(xs)
    got = seeded.get(f"/api/works/{work['id']}").json()
    assert got["nodes"] == work["nodes"]
