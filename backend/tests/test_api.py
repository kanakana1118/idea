from app import db


def texts(items):
    return [i["text"] for i in items]


def test_health_embedder_up(seeded):
    body = seeded.get("/api/health").json()
    assert body["ok"] is True
    assert body["embed"] is True
    assert body["embed_model"] == "test-model"
    assert body["words"] == 200
    assert body["vectors"] == 200


def test_health_embedder_down(client, fake):
    fake.up = False
    body = client.get("/api/health").json()
    assert body["ok"] is True
    assert body["embed"] is False
    assert body["vectors"] == 0


def test_expand_returns_links_and_similar(seeded):
    body = seeded.get("/api/expand", params={"word": "夜"}).json()
    assert body["word"] == "夜"
    assert body["notice"] is None
    assert len(body["links"]) == 8
    assert "月" in texts(body["links"])
    # 近い言葉は 8語、自分とつながりの言葉は含まない
    assert len(body["similar"]) == 8
    assert body["similar"][0]["text"] == "宵"
    assert not {"夜"} & set(texts(body["similar"]))
    assert not set(texts(body["links"])) & set(texts(body["similar"]))
    scores = [s["score"] for s in body["similar"]]
    assert scores == sorted(scores, reverse=True)
    assert scores[0] == round(scores[0], 3)


def test_expand_links_both_directions(seeded):
    # links.csv では 月 -> 月明かり（from が月）。月明かりの側からも月が引ける
    body = seeded.get("/api/expand", params={"word": "月明かり"}).json()
    assert texts(body["links"]) == ["月"]


def test_expand_embedder_down_links_only(client, fake):
    fake.up = False
    body = client.get("/api/expand", params={"word": "夜"}).json()
    assert len(body["links"]) == 8
    assert body["similar"] == []
    assert body["notice"] is not None and "embedder" in body["notice"]


def test_expand_embedder_down_but_vector_saved(seeded, fake):
    fake.up = False
    body = seeded.get("/api/expand", params={"word": "夜"}).json()
    assert len(body["similar"]) == 8
    assert body["notice"] is None


def test_expand_adds_unknown_word(seeded):
    before = seeded.get("/api/health").json()
    body = seeded.get("/api/expand", params={"word": "ほうき星の夜"}).json()
    assert body["word"] == "ほうき星の夜"
    assert body["links"] == []
    assert len(body["similar"]) == 8
    after = seeded.get("/api/health").json()
    assert after["words"] == before["words"] + 1
    assert after["vectors"] == before["vectors"] + 1
    with db.connect() as conn:
        row = db.get_word(conn, "ほうき星の夜")
        assert row["origin"] == "user"
        assert row["common"] == 0


def test_expand_unknown_word_embedder_down(client, fake):
    fake.up = False
    body = client.get("/api/expand", params={"word": "新しい言葉"}).json()
    assert body["similar"] == []
    assert body["notice"] is not None
    with db.connect() as conn:
        assert db.get_word(conn, "新しい言葉") is not None


def test_expand_strips_spaces(seeded):
    body = seeded.get("/api/expand", params={"word": "  夜 "}).json()
    assert body["word"] == "夜"


def test_expand_empty_is_400(client):
    assert client.get("/api/expand", params={"word": ""}).status_code == 400
    assert client.get("/api/expand", params={"word": "   "}).status_code == 400
    assert client.get("/api/expand").status_code == 400


def test_expand_too_long_is_400(client):
    assert client.get("/api/expand", params={"word": "あ" * 51}).status_code == 400
    assert client.get("/api/expand", params={"word": "あ" * 50}).status_code == 200


def test_stock_flow(client):
    assert client.get("/api/stock").json() == []

    first = client.post("/api/stock", json={"text": "月"})
    assert first.status_code == 201
    item = first.json()
    assert item["text"] == "月" and "created_at" in item

    again = client.post("/api/stock", json={"text": "月"})
    assert again.status_code == 200
    assert again.json()["id"] == item["id"]

    client.post("/api/stock", json={"text": "星"})
    listing = client.get("/api/stock").json()
    assert texts(listing) == ["星", "月"]  # 新しい順

    assert client.delete(f"/api/stock/{item['id']}").status_code == 204
    assert texts(client.get("/api/stock").json()) == ["星"]
    assert client.delete(f"/api/stock/{item['id']}").status_code == 404


def test_stock_empty_is_400(client):
    assert client.post("/api/stock", json={"text": " "}).status_code == 400


def test_expand_rank_and_total(seeded):
    body = seeded.get("/api/expand", params={"word": "夜"}).json()
    assert [s["rank"] for s in body["similar"]] == list(range(1, 9))
    # 候補の総数 = ベクトルのある言葉 200 - 自分 - つながり 8
    assert body["total"] == 200 - 1 - 8


def test_expand_default_same_as_explicit(seeded):
    plain = seeded.get("/api/expand", params={"word": "夜"}).json()
    explicit = seeded.get("/api/expand", params={"word": "夜", "offset": 0, "limit": 8}).json()
    assert plain == explicit
    assert set(plain) == {"word", "links", "similar", "total", "notice"}
    assert set(plain["similar"][0]) == {"text", "score", "rank"}


def test_expand_offset_and_limit(seeded):
    full = seeded.get("/api/expand", params={"word": "夜", "limit": 20}).json()
    assert len(full["similar"]) == 20
    page = seeded.get("/api/expand", params={"word": "夜", "offset": 5, "limit": 4}).json()
    assert page["similar"] == full["similar"][5:9]
    assert [s["rank"] for s in page["similar"]] == [6, 7, 8, 9]
    assert page["total"] == full["total"]
    # つながりは offset の影響を受けない
    assert page["links"] == full["links"]


def test_expand_offset_past_total_is_empty(seeded):
    body = seeded.get("/api/expand", params={"word": "夜", "offset": 5000}).json()
    assert body["similar"] == []
    assert body["total"] == 191
    last = seeded.get("/api/expand", params={"word": "夜", "offset": 185, "limit": 50}).json()
    assert len(last["similar"]) == 6
    assert last["similar"][-1]["rank"] == 191


def test_expand_out_of_range_is_400(client):
    for params in (
        {"offset": -1},
        {"limit": 0},
        {"limit": 51},
    ):
        assert client.get("/api/expand", params={"word": "夜", **params}).status_code == 400
    assert client.get("/api/expand", params={"word": "夜", "limit": 50}).status_code == 200


def test_expand_total_zero_without_vector(client, fake):
    fake.up = False
    assert client.get("/api/expand", params={"word": "夜"}).json()["total"] == 0


def test_blend_returns_words_between(seeded):
    body = seeded.get("/api/blend", params=[("w", "夜"), ("w", "月")]).json()
    assert body["words"] == ["夜", "月"]
    assert body["notice"] is None
    assert len(body["similar"]) == 6
    assert [s["rank"] for s in body["similar"]] == [1, 2, 3, 4, 5, 6]
    names = texts(body["similar"])
    assert "夜" not in names and "月" not in names
    # 夜・月に近い 宵・星 が上位に来る
    assert set(names[:2]) == {"宵", "星"}
    scores = [s["score"] for s in body["similar"]]
    assert scores == sorted(scores, reverse=True)


def test_blend_limit(seeded):
    params = [("w", "夜"), ("w", "月"), ("limit", "20")]
    assert len(seeded.get("/api/blend", params=params).json()["similar"]) == 20
    for bad in ("0", "21"):
        r = seeded.get("/api/blend", params=[("w", "夜"), ("w", "月"), ("limit", bad)])
        assert r.status_code == 400


def test_blend_bad_words_are_400(seeded):
    cases = [
        [],
        [("w", "夜")],
        [("w", "夜"), ("w", "月"), ("w", "星")],
        [("w", "夜"), ("w", "")],
        [("w", "夜"), ("w", "   ")],
        [("w", "夜"), ("w", "あ" * 51)],
        [("w", "夜"), ("w", "夜")],
        [("w", "夜"), ("w", " 夜 ")],
    ]
    for params in cases:
        assert seeded.get("/api/blend", params=params).status_code == 400, params


def test_blend_with_comma_in_word(seeded):
    body = seeded.get("/api/blend", params=[("w", "夜,月"), ("w", "星")]).json()
    assert body["words"] == ["夜,月", "星"]
    assert len(body["similar"]) == 6


def test_blend_adds_unknown_word(seeded):
    before = seeded.get("/api/health").json()
    body = seeded.get("/api/blend", params=[("w", "夜"), ("w", "ほうき星")]).json()
    assert len(body["similar"]) == 6
    after = seeded.get("/api/health").json()
    assert after["words"] == before["words"] + 1
    assert after["vectors"] == before["vectors"] + 1


def test_blend_embedder_down(client, fake):
    fake.up = False
    body = client.get("/api/blend", params=[("w", "夜"), ("w", "海")]).json()
    assert body["similar"] == []
    assert body["notice"] == "ベクトルのサーバー（embedder）を起動すると、掛け合わせられます"
    with db.connect() as conn:
        assert db.get_word(conn, "夜") is not None


def test_blend_embedder_down_but_vectors_saved(seeded, fake):
    fake.up = False
    body = seeded.get("/api/blend", params=[("w", "夜"), ("w", "月")]).json()
    assert len(body["similar"]) == 6
    assert body["notice"] is None
