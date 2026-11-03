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
