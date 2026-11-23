from .test_picks import make


def add(client, word):
    return client.post("/api/favorites", json={"word": word})


def words(res):
    return [f["word"] for f in res.json()["favorites"]]


def test_empty_at_first(seeded):
    res = seeded.get("/api/favorites")
    assert res.status_code == 200 and res.json() == {"favorites": []}


def test_add_lists_newest_first_with_date(seeded):
    assert words(add(seeded, "夜")) == ["夜"]
    res = add(seeded, "月")
    assert res.status_code == 200 and words(res) == ["月", "夜"]
    got = seeded.get("/api/favorites").json()["favorites"]
    assert [f["word"] for f in got] == ["月", "夜"]
    assert got[0]["created_at"].endswith("+09:00")


def test_same_word_is_one_and_keeps_date_and_order(seeded):
    add(seeded, "夜")
    first = seeded.get("/api/favorites").json()["favorites"][0]["created_at"]
    add(seeded, "月")
    res = add(seeded, "夜")  # もう一度足しても、順番も日時も変わらない
    assert words(res) == ["月", "夜"]
    assert [f["created_at"] for f in res.json()["favorites"]][1] == first


def test_add_errors(seeded):
    res = add(seeded, "この言葉は語彙表に無い")
    assert res.status_code == 404 and res.json()["detail"] == "言葉がありません"
    assert add(seeded, "  ").status_code == 400
    assert add(seeded, "あ" * 51).status_code == 400
    assert seeded.get("/api/favorites").json() == {"favorites": []}


def test_remove(seeded):
    add(seeded, "夜")
    add(seeded, "月")
    res = seeded.delete("/api/favorites", params={"word": "夜"})
    assert res.status_code == 200 and words(res) == ["月"]
    # 入っていない言葉・無い言葉を外しても、何も起きない
    for word in ["夜", "この言葉は語彙表に無い", ""]:
        res = seeded.delete("/api/favorites", params={"word": word})
        assert res.status_code == 200 and words(res) == ["月"]


def test_favorites_stay_after_work_is_deleted(seeded):
    work = make(seeded)
    add(seeded, "夜")
    assert seeded.delete(f"/api/works/{work['id']}").status_code == 204
    assert words(seeded.get("/api/favorites")) == ["夜"]
