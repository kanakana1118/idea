from app import db

from .test_works import post


def make(seeded, **kw):
    body = {"words": ["夜"], "seed": 1, **kw}
    return post(seeded, **body).json()


def put_picks(client, work_id, picks):
    return client.put(f"/api/works/{work_id}/picks", json={"picks": picks})


def pk(word, x=0.0, y=0.0):
    return {"word": word, "x": x, "y": y}


def finish(work_id):
    """テストでは、完成の API がまだ無いので、作業を直接「完成」にする。"""
    with db.connect() as conn:
        conn.execute("UPDATE works SET status = 'done' WHERE id = ?", (work_id,))


def test_picks_are_replaced_in_order_with_repeats(seeded):
    work = make(seeded)
    first = work["nodes"][1]["text"]
    picks = [pk("夜", 0, -300), pk(first, 95.2, -388.1), pk("夜", 1, 2), pk(first, 3, 4)]
    res = put_picks(seeded, work["id"], picks)
    assert res.status_code == 200
    assert res.json()["picks"] == picks
    assert seeded.get(f"/api/works/{work['id']}").json()["picks"] == picks
    # 丸ごと置き換わる
    res = put_picks(seeded, work["id"], [pk(first, 7, 8)])
    assert res.json()["picks"] == [pk(first, 7, 8)]
    # 空で全部外れる
    assert put_picks(seeded, work["id"], []).json()["picks"] == []


def test_picks_errors(seeded):
    work = make(seeded)
    assert put_picks(seeded, work["id"], [pk("存在しない言葉")]).status_code == 400
    assert put_picks(seeded, work["id"], [pk("  ")]).status_code == 400
    assert put_picks(seeded, work["id"], [pk("あ" * 51)]).status_code == 400
    assert put_picks(seeded, 9999, []).status_code == 404
    # 失敗したときは、前のピックのまま
    put_picks(seeded, work["id"], [pk("夜")])
    put_picks(seeded, work["id"], [pk("存在しない言葉")])
    assert seeded.get(f"/api/works/{work['id']}").json()["picks"] == [pk("夜")]


def test_infinite_position_is_400(seeded):
    work = make(seeded)
    raw = '{"picks": [{"word": "夜", "x": Infinity, "y": 0}]}'
    res = seeded.put(
        f"/api/works/{work['id']}/picks", content=raw, headers={"Content-Type": "application/json"}
    )
    assert res.status_code == 400


def test_done_work_cannot_be_changed_or_deleted(seeded):
    work = make(seeded)
    finish(work["id"])
    assert put_picks(seeded, work["id"], [pk("夜")]).status_code == 400
    assert seeded.put(f"/api/works/{work['id']}/cut", json={"words": []}).status_code == 400
    assert seeded.delete(f"/api/works/{work['id']}").status_code == 400
    assert seeded.get(f"/api/works/{work['id']}").status_code == 200


def test_draft_endpoint(seeded):
    assert seeded.get("/api/works/draft").json() == {"work": None}
    work = make(seeded)
    put_picks(seeded, work["id"], [pk("夜", 1, 2)])
    got = seeded.get("/api/works/draft").json()["work"]
    assert got["id"] == work["id"]
    assert got["picks"] == [pk("夜", 1, 2)]
    finish(work["id"])
    assert seeded.get("/api/works/draft").json() == {"work": None}


def test_delete_draft_removes_edges_and_picks(seeded):
    work = make(seeded)
    put_picks(seeded, work["id"], [pk("夜")])
    assert seeded.delete(f"/api/works/{work['id']}").status_code == 204
    assert seeded.get(f"/api/works/{work['id']}").status_code == 404
    assert seeded.get("/api/works/draft").json() == {"work": None}
    with db.connect() as conn:
        assert conn.execute("SELECT COUNT(*) FROM tree_edges").fetchone()[0] == 0
        assert conn.execute("SELECT COUNT(*) FROM picks").fetchone()[0] == 0
    assert seeded.delete(f"/api/works/{work['id']}").status_code == 404


def test_new_work_removes_previous_picks(seeded):
    first = make(seeded)
    put_picks(seeded, first["id"], [pk("夜"), pk("夜")])
    second = make(seeded, words=["月"])
    assert second["picks"] == []
    with db.connect() as conn:
        assert conn.execute("SELECT COUNT(*) FROM picks").fetchone()[0] == 0


def test_cut_is_replaced_and_validated(seeded):
    work = make(seeded)
    near = work["nodes"][1]["text"]
    put_picks(seeded, work["id"], [pk("夜"), pk(near), pk("夜")])
    res = seeded.put(f"/api/works/{work['id']}/cut", json={"words": ["夜", "夜", near]})
    assert res.status_code == 200
    assert res.json()["cut"] == ["夜", near]  # 同じ語は1つ
    assert seeded.get(f"/api/works/{work['id']}").json()["cut"] == ["夜", near]
    # ピックに無い語は 400（前のまま）
    assert seeded.put(f"/api/works/{work['id']}/cut", json={"words": ["月"]}).status_code == 400
    assert seeded.get(f"/api/works/{work['id']}").json()["cut"] == ["夜", near]
    assert seeded.put(f"/api/works/{work['id']}/cut", json={"words": [" "]}).status_code == 400
    assert seeded.put("/api/works/9999/cut", json={"words": []}).status_code == 404


def test_removing_a_pick_drops_it_from_cut(seeded):
    work = make(seeded)
    near = work["nodes"][1]["text"]
    put_picks(seeded, work["id"], [pk("夜"), pk(near)])
    seeded.put(f"/api/works/{work['id']}/cut", json={"words": ["夜", near]})
    res = put_picks(seeded, work["id"], [pk("夜"), pk("夜")])
    assert res.json()["cut"] == ["夜"]
    assert seeded.get(f"/api/works/{work['id']}").json()["cut"] == ["夜"]


def test_picks_survive_expand(seeded):
    work = make(seeded)
    near = work["nodes"][1]["text"]
    put_picks(seeded, work["id"], [pk("夜", 1, 2)])
    grown = seeded.post(f"/api/works/{work['id']}/expand", json={"word": near}).json()
    assert grown["picks"] == [pk("夜", 1, 2)]
