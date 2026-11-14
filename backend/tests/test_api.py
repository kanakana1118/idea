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
