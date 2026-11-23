"""言葉の属性（word_attrs）。語彙表の値の読み方・入れ直し・作業と完成品の API に付く形。"""

import json

from app import attrs, db

from .test_picks import make, pk, put_picks
from .test_results import complete

HEADER = "word,reading,pos,common,gloss,jmdict_id,hue,saturation,lightness,season,hot_cold,wet_dry,senses,emotions,category,note\n"


def write_vocab(tmp_path, body):
    (tmp_path / "vocab.csv").write_text(HEADER + body, encoding="utf-8")
    return tmp_path / "vocab.csv", tmp_path / "none.csv"


def load(tmp_path, body):
    vocab, common = write_vocab(tmp_path, body)
    with db.connect() as conn:
        result = db.load_vocab(conn, vocab, common)
    return result


def get(text):
    with db.connect() as conn:
        wid = db.get_word(conn, text)["id"]
        return attrs.get_attrs(conn, [wid])[wid]


def test_parse_all_attributes():
    rows, rejected = attrs.parse_attrs(
        {
            "hue": "青紫", "saturation": "7", "lightness": "4", "season": "冬", "hot_cold": "-0.5", "wet_dry": "-0.3",
            "senses": "聴覚|視覚", "emotions": "怒|哀", "category": "行動",
        }
    )
    assert rejected == 0
    assert ("hue", "青紫", None) in rows and ("saturation", None, 7.0) in rows and ("wet_dry", None, -0.3) in rows
    assert [r for r in rows if r[0] == "senses"] == [("senses", "聴覚", None), ("senses", "視覚", None)]
    assert len(rows) == 11


def test_empty_values_make_no_rows_and_are_not_rejected():
    assert attrs.parse_attrs({"hue": "", "saturation": " ", "senses": "", "category": ""}) == ([], 0)


def test_unreadable_values_are_skipped_and_counted():
    rows, rejected = attrs.parse_attrs(
        {
            "hue": "ピンク", "saturation": "11", "lightness": "3.5", "season": "梅雨", "hot_cold": "2", "wet_dry": "x",
            "senses": "視覚|第六感", "category": "状態・行為",
        }
    )
    assert rows == [("senses", "視覚", None)]
    assert rejected == 8  # hue・saturation・lightness（整数でない）・season・hot_cold・wet_dry・第六感・category


def test_load_vocab_puts_attrs_in_word_attrs_and_keeps_other_columns(client, tmp_path):
    result = load(tmp_path, "心臓,しんぞう,n,1,heart,1,赤,9,8,季節なし,0.7,0.7,聴覚|触覚,感情なし,生物,メモ\n")
    assert result["attrs_rejected"] == 0
    got = get("心臓")
    assert got == {
        "hue": "赤", "saturation": 9, "lightness": 8, "season": "季節なし", "hot_cold": 0.7, "wet_dry": 0.7,
        "category": "生物", "senses": ["聴覚", "触覚"], "emotions": ["感情なし"],
    }
    with db.connect() as conn:
        other = json.loads(db.get_word(conn, "心臓")["attrs"])
    assert other == {"reading": "しんぞう", "pos": "n", "common": "1", "gloss": "heart", "jmdict_id": "1", "note": "メモ"}


def test_word_without_attrs_gets_empty_form(client, tmp_path):
    load(tmp_path, "机,つくえ,n,1,desk,2,,,,,,,,,,\n")
    assert get("机") == attrs.empty_attrs()
    assert attrs.empty_attrs()["senses"] == [] and attrs.empty_attrs()["hue"] is None


def test_loading_twice_gives_the_same_rows_and_follows_changes(client, tmp_path):
    body = "心臓,しんぞう,n,1,heart,1,赤,9,8,季節なし,0.7,0.7,聴覚|触覚,感情なし,生物,\n"
    load(tmp_path, body)
    load(tmp_path, body)
    with db.connect() as conn:
        wid = db.get_word(conn, "心臓")["id"]
        assert conn.execute("SELECT COUNT(*) FROM word_attrs WHERE word_id = ?", (wid,)).fetchone()[0] == 10
    load(tmp_path, "心臓,しんぞう,n,1,heart,1,青,,3,,,,視覚,,,\n")  # 語彙表を直した → 前の値は残らない
    got = get("心臓")
    assert got["hue"] == "青" and got["saturation"] is None and got["lightness"] == 3
    assert got["senses"] == ["視覚"] and got["emotions"] == [] and got["category"] is None


def test_loading_keeps_estimated_and_edited_values_and_edit_wins(client, tmp_path):
    load(tmp_path, "心臓,しんぞう,n,1,heart,1,赤,9,8,,,,,,,\n")
    with db.connect() as conn:
        wid = db.get_word(conn, "心臓")["id"]
        conn.execute("INSERT INTO word_attrs (word_id, attr, value_text, origin) VALUES (?, 'hue', '青', 'edit')", (wid,))
        conn.execute("INSERT INTO word_attrs (word_id, attr, value_text, origin) VALUES (?, 'season', '夏', 'estimate')", (wid,))
    load(tmp_path, "心臓,しんぞう,n,1,heart,1,黄,9,8,,,,,,,\n")
    got = get("心臓")
    assert got["hue"] == "青"  # 編集の値が、語彙表の値より強い
    assert got["season"] == "夏"  # 推定の値は、語彙表を読み直しても消えない


def test_work_nodes_and_results_carry_attrs(seeded, tmp_path):
    load(tmp_path, "夜,よる,n,1,night,1,青紫,6,2,冬,-0.5,-0.3,視覚,,時間,\n")
    work = make(seeded)
    night = next(n for n in work["nodes"] if n["text"] == "夜")
    assert night["attrs"]["hue"] == "青紫" and night["attrs"]["lightness"] == 2 and night["attrs"]["senses"] == ["視覚"]
    others = [n for n in work["nodes"] if n["text"] != "夜"]
    assert others and all(set(n["attrs"]) == set(attrs.empty_attrs()) for n in others)
    put_picks(seeded, work["id"], [pk("夜")])
    complete(seeded, work["id"])
    result = seeded.get("/api/results").json()["results"][0]
    assert result["attrs"]["夜"]["hue"] == "青紫"
    assert seeded.get(f"/api/works/{work['id']}").json()["nodes"][0]["attrs"]["hue"] == "青紫"


def test_get_attrs_by_text_includes_unknown_words(client):
    with db.connect() as conn:
        got = attrs.get_attrs_by_text(conn, ["夜", "ない言葉"])
    assert set(got) == {"夜", "ない言葉"} and got["ない言葉"] == attrs.empty_attrs()
