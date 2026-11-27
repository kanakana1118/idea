from .test_picks import make, pk, put_picks


def put_cut(client, work_id, words):
    return client.put(f"/api/works/{work_id}/cut", json={"words": words})


def put_memo(client, work_id, memo):
    return client.put(f"/api/works/{work_id}/memo", json={"memo": memo})


def complete(client, work_id, vessel=None):
    if vessel is None:
        return client.post(f"/api/works/{work_id}/complete")
    return client.post(f"/api/works/{work_id}/complete", json={"vessel": vessel})


def picked_work(seeded, n=3):
    """夜から始まる網で、n 語（夜と、網の言葉）をピックした作業。(作業, ピックした言葉の一覧) を返す。"""
    work = make(seeded)
    words = ["夜"] + [x["text"] for x in work["nodes"][1 : n]]
    res = put_picks(seeded, work["id"], [pk(w, i * 10, i * 5) for i, w in enumerate(words)])
    assert res.status_code == 200
    return work, words


def test_complete_makes_result_in_pick_order_without_cut(seeded):
    work, words = picked_work(seeded, 3)
    # 同じ言葉をもう一度ピックしても、削る対象は1つ
    put_picks(seeded, work["id"], [pk(w, i, i) for i, w in enumerate([*words, words[0]])])
    put_cut(seeded, work["id"], [words[1]])
    put_memo(seeded, work["id"], "波の音で\n眠る話 ")
    res = complete(seeded, work["id"])
    assert res.status_code == 201
    body = res.json()
    assert body["status"] == "done"
    assert body["result"]["words"] == [words[0], words[2]]
    assert body["result"]["memo"] == "波の音で\n眠る話 "
    assert body["result"]["created_at"].endswith("+09:00")
    assert len(body["picks"]) == 4  # 星座に使うピックは、そのまま残る
    got = seeded.get(f"/api/works/{work['id']}").json()
    assert got["result"] == body["result"] and got["status"] == "done"
    assert seeded.get("/api/works/draft").json() == {"work": None}


def test_complete_errors(seeded):
    work = make(seeded)
    assert complete(seeded, 9999).status_code == 404
    # 0語（ピックなし）
    res = complete(seeded, work["id"])
    assert res.status_code == 400 and "1つ以上" in res.json()["detail"]
    # 0語（ピックを全部外した）
    words = ["夜"] + [x["text"] for x in work["nodes"][1:3]]
    put_picks(seeded, work["id"], [pk(w) for w in words])
    put_cut(seeded, work["id"], words)
    res = complete(seeded, work["id"])
    assert res.status_code == 400 and "1つ以上" in res.json()["detail"]
    # 状態は変わらない
    got = seeded.get(f"/api/works/{work['id']}").json()
    assert got["status"] == "draft" and got["result"] is None


def test_complete_more_than_ten_words_is_400(seeded):
    work = make(seeded)
    for word in [n["text"] for n in work["nodes"]]:  # 網を広げて、言葉を11語以上にする
        work = seeded.post(f"/api/works/{work['id']}/expand", json={"word": word}).json()
    nodes = [n["text"] for n in work["nodes"]]
    assert len(nodes) >= 11
    put_picks(seeded, work["id"], [pk(w, i, i) for i, w in enumerate(nodes[:11])])
    res = complete(seeded, work["id"])
    assert res.status_code == 400 and "10語まで" in res.json()["detail"]
    put_cut(seeded, work["id"], [nodes[0]])
    assert complete(seeded, work["id"]).status_code == 201


def test_done_work_cannot_be_changed(seeded):
    work, words = picked_work(seeded, 2)
    assert complete(seeded, work["id"]).status_code == 201
    assert complete(seeded, work["id"]).status_code == 400
    assert put_picks(seeded, work["id"], []).status_code == 400
    assert put_cut(seeded, work["id"], []).status_code == 400
    assert put_memo(seeded, work["id"], "x").status_code == 400
    assert seeded.delete(f"/api/works/{work['id']}").status_code == 400


def test_results_list_newest_first_and_survives_new_work(seeded):
    assert seeded.get("/api/results").json() == {"results": []}
    first, words1 = picked_work(seeded, 2)
    put_memo(seeded, first["id"], "ひとつめ")
    complete(seeded, first["id"])
    second = make(seeded, seed=2)
    put_picks(seeded, second["id"], [pk("夜")])
    complete(seeded, second["id"])
    third = make(seeded, seed=3)  # 作業中。完成品は残る
    results = seeded.get("/api/results").json()["results"]
    assert [r["work_id"] for r in results] == [second["id"], first["id"]]
    assert set(results[0]) == {"id", "work_id", "start_words", "words", "memo", "created_at", "vessel", "picks", "attrs"}
    assert results[0]["vessel"] == "square"
    assert [p["word"] for p in results[0]["picks"]] == ["夜"]
    assert list(results[0]["attrs"]) == ["夜"] and results[0]["attrs"]["夜"]["category"] == "時間"  # 削った後の語の属性
    assert list(results[1]["attrs"]) == words1
    assert results[1]["picks"] == seeded.get(f"/api/works/{first['id']}").json()["picks"]
    assert results[0]["start_words"] == ["夜"] and results[0]["words"] == ["夜"] and results[0]["memo"] == ""
    assert results[1]["words"] == words1 and results[1]["memo"] == "ひとつめ"
    assert seeded.get("/api/works/draft").json()["work"]["id"] == third["id"]


def test_complete_saves_vessel_and_defaults_to_square(seeded):
    w1, _ = picked_work(seeded, 2)
    res1 = complete(seeded, w1["id"], "slim")
    assert res1.status_code == 201 and res1.json()["result"]["vessel"] == "slim"

    w2, _ = picked_work(seeded, 2)
    res2 = seeded.post(f"/api/works/{w2['id']}/complete", json={})
    assert res2.status_code == 201 and res2.json()["result"]["vessel"] == "square"

    w3, _ = picked_work(seeded, 2)
    res3 = complete(seeded, w3["id"], "round")
    assert res3.status_code == 201 and res3.json()["result"]["vessel"] == "round"

    listed = seeded.get("/api/results").json()["results"]
    assert [r["vessel"] for r in listed] == ["round", "square", "slim"]
    assert seeded.get(f"/api/works/{w1['id']}").json()["result"]["vessel"] == "slim"


def test_complete_invalid_vessel_is_400(seeded):
    work, _ = picked_work(seeded, 2)
    res = complete(seeded, work["id"], "triangle")
    assert res.status_code == 400 and "瓶の形" in res.json()["detail"]
    got = seeded.get(f"/api/works/{work['id']}").json()
    assert got["status"] == "draft" and got["result"] is None


def test_results_list_attrs_includes_start_words_even_when_cut(seeded):
    work, words = picked_work(seeded, 2)
    assert words[0] == "夜" and words[1] != "夜"
    put_cut(seeded, work["id"], ["夜"])
    assert complete(seeded, work["id"], "round").status_code == 201
    row = seeded.get("/api/results").json()["results"][0]
    assert row["words"] == [words[1]]
    assert "夜" in row["attrs"] and row["attrs"]["夜"]["category"] == "時間"


def test_memo_is_saved_and_returned(seeded):
    work = make(seeded)
    assert work["memo"] == ""
    res = put_memo(seeded, work["id"], "  行1\n行2  ")
    assert res.status_code == 200 and res.json()["memo"] == "  行1\n行2  "
    assert seeded.get(f"/api/works/{work['id']}").json()["memo"] == "  行1\n行2  "
    assert seeded.get("/api/works/draft").json()["work"]["memo"] == "  行1\n行2  "
    assert put_memo(seeded, work["id"], "").json()["memo"] == ""


def test_memo_length_and_missing(seeded):
    work = make(seeded)
    assert put_memo(seeded, work["id"], "あ" * 1000).status_code == 200
    res = put_memo(seeded, work["id"], "あ" * 1001)
    assert res.status_code == 400 and "1000字" in res.json()["detail"]
    assert len(seeded.get(f"/api/works/{work['id']}").json()["memo"]) == 1000
    assert put_memo(seeded, 9999, "x").status_code == 404
