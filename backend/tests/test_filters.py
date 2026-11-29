import pytest

from app import db, filters
from app.tree import expand_work


def set_attr(texts, attr, value=None, number=None):
    """テスト用に、言葉の属性を word_attrs へ直接入れる。"""
    with db.connect() as conn:
        for t in texts:
            wid = db.get_word(conn, t)["id"]
            conn.execute(
                "INSERT INTO word_attrs (word_id, attr, value_text, value_num, origin) VALUES (?, ?, ?, ?, 'vocab')",
                (wid, attr, value, number),
            )


def category_words(category):
    with db.connect() as conn:
        return {
            r["text"]
            for r in conn.execute(
                "SELECT w.text FROM words w JOIN word_attrs a ON a.word_id = w.id "
                "WHERE a.attr = 'category' AND a.value_text = ?",
                (category,),
            )
        }


def count(client, **flt):
    return client.post("/api/words/count", json={"filter": flt})


def make(client, **body):
    return client.post("/api/works", json=body)


def test_element_of():
    assert filters.element_of(0.5, -0.5) == "火"
    assert filters.element_of(0.5, 0.5) == "空気"
    assert filters.element_of(-0.5, 0.5) == "水"
    assert filters.element_of(-0.5, -0.5) == "土"
    assert filters.element_of(0.3, None) == "火"
    assert filters.element_of(-0.3, 0) == "水"
    assert filters.element_of(None, 0.3) == "空気"
    assert filters.element_of(0, -0.3) == "土"
    assert filters.element_of(None, None) is None
    assert filters.element_of(0, 0) is None


def test_normalize():
    assert filters.normalize(None) == {}
    assert filters.normalize({"category": [], "hue": ["赤", "赤"]}) == {"hue": ["赤"]}
    with pytest.raises(ValueError):
        filters.normalize({"season": ["春"]})
    with pytest.raises(ValueError):
        filters.normalize({"category": ["ぶた"]})


def test_count_without_filter_is_all(seeded):
    res = count(seeded).json()
    assert res["count"] == res["total"] and res["total"] >= 200


def test_count_category(seeded):
    total = count(seeded).json()["total"]
    words = category_words("時間")
    assert words
    res = count(seeded, category=["時間"]).json()
    assert res == {"count": len(words), "total": total}
    both = count(seeded, category=["時間", "人"]).json()["count"]
    assert both == len(words) + len(category_words("人"))


def test_count_and_across_attrs(seeded):
    words = sorted(category_words("時間"))
    set_attr(words[:3], "hue", "赤")
    set_attr(words[1:4], "emotions", "喜")
    assert count(seeded, category=["時間"], hue=["赤"]).json()["count"] == 3
    assert count(seeded, category=["時間"], hue=["赤"], emotions=["喜"]).json()["count"] == 2
    assert count(seeded, hue=["青"]).json()["count"] == 0  # 属性の無い語は外れる


def test_count_element(seeded):
    words = sorted(category_words("時間"))
    set_attr(words[:2], "hot_cold", number=0.6)
    set_attr(words[:2], "wet_dry", number=-0.6)
    set_attr(words[2:3], "hot_cold", number=-0.6)
    assert count(seeded, element=["火"]).json()["count"] == 2
    assert count(seeded, element=["水"]).json()["count"] == 1
    assert count(seeded, element=["火", "水"]).json()["count"] == 3
    assert count(seeded, element=["土"]).json()["count"] == 0


def test_bad_filter_is_400(seeded):
    assert count(seeded, category=["ぶた"]).status_code == 400
    assert count(seeded, season=["春"]).status_code == 400
    assert make(seeded, words=["夜"], filter={"hue": ["ぶた"]}).status_code == 400


def test_work_uses_only_matching_words_and_start_words(seeded):
    keep = category_words("時間")
    res = make(seeded, words=["夜", "月"], branches=6, filter={"category": ["時間"]})
    assert res.status_code == 201
    work = res.json()
    assert work["settings"]["filter"] == {"category": ["時間"]}
    for n in work["nodes"]:
        assert n["depth"] == 0 or n["text"] in keep
    assert [n["text"] for n in work["nodes"] if n["depth"] == 0] == ["夜", "月"]
    assert len(work["nodes"]) > 2


def test_start_word_is_kept_even_if_not_matching(seeded):
    # 「月」「星」は時間ではない: 始まりの言葉には入り、枝は時間の語だけ
    keep = category_words("時間")
    assert "月" not in keep
    work = make(seeded, words=["月"], filter={"category": ["時間"]}).json()
    assert work["nodes"][0]["text"] == "月"
    assert all(n["text"] in keep for n in work["nodes"][1:])


def test_zero_words_still_makes_a_net(seeded):
    work = make(seeded, words=["夜", "月"], filter={"hue": ["青"]}).json()
    assert [n["text"] for n in work["nodes"]] == ["夜", "月"]
    assert len(work["edges"]) == 1  # 始まりの言葉どうしの線だけ


def test_expand_keeps_filter(seeded):
    keep = category_words("時間")
    work = make(seeded, words=["夜"], branches=4, filter={"category": ["時間"]}).json()
    child = work["nodes"][1]["text"]
    with db.connect() as conn:
        after = expand_work(conn, work["id"], child)
    assert len(after["nodes"]) > len(work["nodes"])
    assert all(n["text"] in keep or n["depth"] == 0 for n in after["nodes"])


def test_no_filter_is_as_before(seeded):
    work = make(seeded, words=["夜"], depth=1, branches=3).json()
    assert "filter" not in work["settings"]
    assert [e["child"] for e in work["edges"][:3]] == ["宵", "月", "星"]
