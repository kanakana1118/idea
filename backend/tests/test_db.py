import json
import sqlite3

import pytest
from fastapi.testclient import TestClient

from app import attrs, config, db, seed
from app.main import app


def write_csv(path, text):
    path.write_text(text, encoding="utf-8")
    return path


@pytest.fixture
def two_files(tmp_path):
    common = write_csv(
        tmp_path / "vocab_common.csv",
        "word,reading,pos,common,gloss,jmdict_id\n"
        "夜,よる,n,1,night,1\n"
        "月,つき,n,1,moon,2\n"
        "海,うみ,n,1,sea,3\n",
    )
    vocab = write_csv(
        tmp_path / "vocab.csv",
        "word,reading,pos,common,gloss,jmdict_id,hue,note\n"
        "月,つき,n,1,moon,2,黄,vocab 側\n"
        "山,やま,n,0,mountain,4,緑,\n"
        "空,そら,n,,sky,5,青,\n",
    )
    return vocab, common


def load(vocab, common):
    with db.connect() as conn:
        conn.execute("DELETE FROM words")
        conn.execute("DELETE FROM word_attrs")
        return db.load_vocab(conn, vocab, common)


def rows():
    with db.connect() as conn:
        return {r["text"]: r for r in conn.execute("SELECT * FROM words")}


def test_two_files_are_merged(client, two_files):
    vocab, common = two_files
    result = load(vocab, common)
    assert result["words_added"] == 5 and result["words_updated"] == 0  # 夜・月・海・山・空
    words = rows()
    assert set(words) == {"夜", "月", "海", "山", "空"}
    assert [words[t]["common"] for t in ["夜", "月", "海", "山", "空"]] == [1, 1, 1, 0, 0]


def test_attrs_come_from_vocab_csv_when_in_both(client, two_files):
    vocab, common = two_files
    load(vocab, common)
    words = rows()
    # 属性の列は word_attrs へ。words.attrs には、属性ではない列（読み・メモなど）だけが残る
    assert json.loads(words["月"]["attrs"])["note"] == "vocab 側"
    assert "hue" not in json.loads(words["月"]["attrs"])
    with db.connect() as conn:
        month = conn.execute("SELECT id FROM words WHERE text = '月'").fetchone()["id"]
        night = conn.execute("SELECT id FROM words WHERE text = '夜'").fetchone()["id"]
        assert attrs.get_attrs(conn, [month])[month]["hue"] == "黄"
        assert attrs.get_attrs(conn, [night])[night]["hue"] is None  # common だけの語に属性の列は無い


def test_load_twice_updates_all(client, two_files):
    vocab, common = two_files
    load(vocab, common)
    with db.connect() as conn:
        again = db.load_vocab(conn, vocab, common)
    assert again["words_added"] == 0 and again["words_updated"] == 5
    assert len(rows()) == 5


def test_common_csv_is_optional(client):
    # tests/data/ には vocab_common.csv が無い
    assert not (config.DATA_DIR / "vocab_common.csv").exists()
    with db.connect() as conn:
        assert conn.execute("SELECT COUNT(*) FROM words").fetchone()[0] == 200
        assert conn.execute("SELECT COUNT(*) FROM words WHERE common = 1").fetchone()[0] == 0


def test_new_db_has_schema_version(client):
    with db.connect() as conn:
        assert conn.execute("PRAGMA user_version").fetchone()[0] == db.SCHEMA_VERSION


def make_old_db(path):
    """001 のころの DB（common の列も版の番号も無い）。"""
    conn = sqlite3.connect(path)
    conn.executescript(
        "CREATE TABLE words (id INTEGER PRIMARY KEY, text TEXT UNIQUE NOT NULL,"
        " attrs TEXT NOT NULL DEFAULT '{}', origin TEXT NOT NULL);"
        "INSERT INTO words (text, origin) VALUES ('夜', 'vocab');"
    )
    conn.commit()
    conn.close()


def test_old_db_stops_with_guide_and_is_not_changed(tmp_path, monkeypatch, fake):
    old = tmp_path / "old.db"
    make_old_db(old)
    monkeypatch.setenv("DB_PATH", str(old))
    before = old.read_bytes()

    with pytest.raises(db.SchemaVersionError) as e:
        db.init_db()
    message = str(e.value)
    assert f"この DB の版 0・いまの版 {db.SCHEMA_VERSION}" in message
    assert f"rm {old}" in message and "app.seed" in message

    with pytest.raises(SystemExit) as exit_info:
        seed.run()
    assert exit_info.value.code == 1

    with pytest.raises(db.SchemaVersionError):
        with TestClient(app):
            pass
    assert old.read_bytes() == before


def test_seed_prints_guide_for_old_db(tmp_path, monkeypatch, fake, capsys):
    old = tmp_path / "old.db"
    make_old_db(old)
    monkeypatch.setenv("DB_PATH", str(old))
    with pytest.raises(SystemExit):
        seed.run()
    assert "DB を作り直してください" in capsys.readouterr().out


def shape(path):
    """DB の表の一覧と、各表の列（PRAGMA table_info）。"""
    conn = sqlite3.connect(path)
    names = [
        r[0]
        for r in conn.execute(
            "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
        )
    ]
    result = {n: [tuple(c[1:]) for c in conn.execute(f"PRAGMA table_info({n})")] for n in names}
    conn.close()
    return result


def make_v1_db(path):
    """MVP 002 のころの DB（版 1。links と stock がある）に、言葉とベクトルを入れたもの。"""
    conn = sqlite3.connect(path)
    conn.executescript(
        "CREATE TABLE words (id INTEGER PRIMARY KEY, text TEXT UNIQUE NOT NULL,"
        " attrs TEXT NOT NULL DEFAULT '{}', origin TEXT NOT NULL, common INTEGER NOT NULL DEFAULT 0);"
        "CREATE TABLE links (from_id INTEGER, to_id INTEGER, PRIMARY KEY (from_id, to_id));"
        "CREATE TABLE embeddings (word_id INTEGER PRIMARY KEY, model TEXT NOT NULL, vector BLOB NOT NULL);"
        "CREATE TABLE stock (id INTEGER PRIMARY KEY, text TEXT UNIQUE NOT NULL, created_at TEXT NOT NULL);"
        "INSERT INTO words (text, origin, common) VALUES ('夜', 'vocab', 1);"
        "INSERT INTO links VALUES (1, 1);"
        "INSERT INTO embeddings VALUES (1, 'm', x'00000000');"
        "INSERT INTO stock (text, created_at) VALUES ('月', 'x');"
        "PRAGMA user_version = 1;"
    )
    conn.commit()
    conn.close()


def test_v1_db_is_migrated_to_current(tmp_path, monkeypatch, capsys):
    old = tmp_path / "v1.db"
    make_v1_db(old)
    monkeypatch.setenv("DB_PATH", str(old))
    db.init_db()
    assert f"版 1 から {db.SCHEMA_VERSION} に移しました" in capsys.readouterr().out
    with db.connect() as conn:
        assert conn.execute("PRAGMA user_version").fetchone()[0] == db.SCHEMA_VERSION
        # 言葉とベクトルは、そのまま残る
        assert conn.execute("SELECT text, common FROM words").fetchall()[0]["text"] == "夜"
        assert conn.execute("SELECT COUNT(*) FROM embeddings").fetchone()[0] == 1
    tables = shape(old)
    assert "links" not in tables and "stock" not in tables
    assert {"works", "tree_edges", "picks", "results", "result_words"} <= set(tables)
    # 2回目に開いても何も起きない
    db.init_db()
    assert capsys.readouterr().out == ""


def test_migrated_db_has_same_shape_as_new_db(tmp_path, monkeypatch):
    old = tmp_path / "v1.db"
    make_v1_db(old)
    monkeypatch.setenv("DB_PATH", str(old))
    db.init_db()
    new = tmp_path / "new.db"
    monkeypatch.setenv("DB_PATH", str(new))
    db.init_db()
    assert shape(old) == shape(new)


def make_v2_db(path):
    """MVP 003 のころの DB（版 2。picks と works.cut_words が無い）に、言葉・ベクトル・作業中の網を入れたもの。"""
    conn = sqlite3.connect(path)
    conn.executescript(
        "".join(statement + ";" for statement in db.MIGRATIONS[1][:2])  # 版 2 の works・tree_edges
        .replace("IF NOT EXISTS ", "")
        + "CREATE TABLE words (id INTEGER PRIMARY KEY, text TEXT UNIQUE NOT NULL,"
        " attrs TEXT NOT NULL DEFAULT '{}', origin TEXT NOT NULL, common INTEGER NOT NULL DEFAULT 0);"
        "CREATE TABLE embeddings (word_id INTEGER PRIMARY KEY, model TEXT NOT NULL, vector BLOB NOT NULL);"
        "INSERT INTO words (text, origin, common) VALUES ('夜', 'vocab', 1), ('月', 'vocab', 1);"
        "INSERT INTO embeddings VALUES (1, 'm', x'00000000');"
        "INSERT INTO works (start_words, seed, settings, model, status, created_at)"
        " VALUES ('[\"夜\"]', 1, '{}', 'm', 'draft', 'x');"
        "INSERT INTO tree_edges VALUES (1, 0, 1, 2, 0.9, 0);"
        "PRAGMA user_version = 2;"
    )
    conn.commit()
    conn.close()


def test_v2_db_is_migrated_to_v3_and_keeps_work(tmp_path, monkeypatch, capsys):
    old = tmp_path / "v2.db"
    make_v2_db(old)
    monkeypatch.setenv("DB_PATH", str(old))
    db.init_db()
    assert f"版 2 から {db.SCHEMA_VERSION} に移しました" in capsys.readouterr().out
    with db.connect() as conn:
        assert conn.execute("PRAGMA user_version").fetchone()[0] == db.SCHEMA_VERSION
        work = conn.execute("SELECT * FROM works").fetchone()
        assert work["status"] == "draft" and work["cut_words"] == "[]"
        assert conn.execute("SELECT COUNT(*) FROM tree_edges").fetchone()[0] == 1
        assert conn.execute("SELECT COUNT(*) FROM words").fetchone()[0] == 2
        assert conn.execute("SELECT COUNT(*) FROM embeddings").fetchone()[0] == 1
        assert conn.execute("SELECT COUNT(*) FROM picks").fetchone()[0] == 0


def test_v2_migrated_db_has_same_shape_as_new_db(tmp_path, monkeypatch):
    old = tmp_path / "v2.db"
    make_v2_db(old)
    monkeypatch.setenv("DB_PATH", str(old))
    db.init_db()
    new = tmp_path / "new.db"
    monkeypatch.setenv("DB_PATH", str(new))
    db.init_db()
    assert shape(old) == shape(new)


def make_v3_db(path):
    """MVP 004 のころの DB（版 3。works.memo と results・result_words が無い）に、言葉・作業中の網・ピックを入れたもの。"""
    conn = sqlite3.connect(path)
    conn.executescript(
        "CREATE TABLE words (id INTEGER PRIMARY KEY, text TEXT UNIQUE NOT NULL,"
        " attrs TEXT NOT NULL DEFAULT '{}', origin TEXT NOT NULL, common INTEGER NOT NULL DEFAULT 0);"
        "CREATE TABLE embeddings (word_id INTEGER PRIMARY KEY, model TEXT NOT NULL, vector BLOB NOT NULL);"
        "CREATE TABLE works (id INTEGER PRIMARY KEY, start_words TEXT NOT NULL, seed INTEGER NOT NULL,"
        " settings TEXT NOT NULL, model TEXT NOT NULL, status TEXT NOT NULL CHECK (status IN ('draft', 'done')),"
        " created_at TEXT NOT NULL, cut_words TEXT NOT NULL DEFAULT '[]');"
        + db.V2_WORKS_TABLES[1].replace("IF NOT EXISTS ", "") + ";"
        + db.PICKS_TABLE.replace("IF NOT EXISTS ", "") + ";"
        "INSERT INTO words (text, origin, common) VALUES ('夜', 'vocab', 1), ('月', 'vocab', 1);"
        "INSERT INTO embeddings VALUES (1, 'm', x'00000000');"
        "INSERT INTO works (start_words, seed, settings, model, status, created_at)"
        " VALUES ('[\"夜\"]', 1, '{}', 'm', 'draft', 'x');"
        "INSERT INTO tree_edges VALUES (1, 0, 1, 2, 0.9, 0);"
        "INSERT INTO picks VALUES (1, 0, 1, 0.0, 0.0);"
        "PRAGMA user_version = 3;"
    )
    conn.commit()
    conn.close()


def test_v3_db_is_migrated_to_v4_and_keeps_work(tmp_path, monkeypatch, capsys):
    old = tmp_path / "v3.db"
    make_v3_db(old)
    monkeypatch.setenv("DB_PATH", str(old))
    db.init_db()
    assert f"版 3 から {db.SCHEMA_VERSION} に移しました" in capsys.readouterr().out
    with db.connect() as conn:
        assert conn.execute("PRAGMA user_version").fetchone()[0] == db.SCHEMA_VERSION
        work = conn.execute("SELECT * FROM works").fetchone()
        assert work["status"] == "draft" and work["memo"] == ""
        assert conn.execute("SELECT COUNT(*) FROM picks").fetchone()[0] == 1
        assert conn.execute("SELECT COUNT(*) FROM tree_edges").fetchone()[0] == 1
        assert conn.execute("SELECT COUNT(*) FROM words").fetchone()[0] == 2
        assert conn.execute("SELECT COUNT(*) FROM embeddings").fetchone()[0] == 1
        assert conn.execute("SELECT COUNT(*) FROM results").fetchone()[0] == 0
        assert conn.execute("SELECT COUNT(*) FROM result_words").fetchone()[0] == 0


def test_v3_migrated_db_has_same_shape_as_new_db(tmp_path, monkeypatch):
    old = tmp_path / "v3.db"
    make_v3_db(old)
    monkeypatch.setenv("DB_PATH", str(old))
    db.init_db()
    new = tmp_path / "new.db"
    monkeypatch.setenv("DB_PATH", str(new))
    db.init_db()
    assert shape(old) == shape(new)


def make_v4_db(path):
    """MVP 005 のころの DB（版 4。favorites が無い）に、言葉と完成品を入れたもの。"""
    conn = sqlite3.connect(path)
    conn.executescript(db.SCHEMA)
    conn.execute("DROP TABLE favorites")
    conn.execute("DROP TABLE results")  # 版 6 で bottle の列を足す前の形に戻す
    conn.execute(db.V3_RESULTS_TABLE)
    conn.executescript(
        "INSERT INTO words (text, origin, common) VALUES ('夜', 'vocab', 1), ('月', 'vocab', 1);"
        "INSERT INTO works (start_words, seed, settings, model, status, created_at)"
        " VALUES ('[\"夜\"]', 1, '{}', 'm', 'done', 'x');"
        "INSERT INTO results (work_id, memo, created_at) VALUES (1, 'メモ', 'x');"
        "INSERT INTO result_words VALUES (1, 0, 1);"
        "PRAGMA user_version = 4;"
    )
    conn.commit()
    conn.close()


def test_v4_db_is_migrated_to_v5_and_keeps_results(tmp_path, monkeypatch, capsys):
    old = tmp_path / "v4.db"
    make_v4_db(old)
    monkeypatch.setenv("DB_PATH", str(old))
    db.init_db()
    assert f"版 4 から {db.SCHEMA_VERSION} に移しました" in capsys.readouterr().out
    with db.connect() as conn:
        assert conn.execute("PRAGMA user_version").fetchone()[0] == db.SCHEMA_VERSION
        assert conn.execute("SELECT memo FROM results").fetchone()["memo"] == "メモ"
        assert conn.execute("SELECT COUNT(*) FROM result_words").fetchone()[0] == 1
        assert conn.execute("SELECT COUNT(*) FROM words").fetchone()[0] == 2
        assert conn.execute("SELECT COUNT(*) FROM favorites").fetchone()[0] == 0


def test_v4_migrated_db_has_same_shape_as_new_db(tmp_path, monkeypatch):
    old = tmp_path / "v4.db"
    make_v4_db(old)
    monkeypatch.setenv("DB_PATH", str(old))
    db.init_db()
    new = tmp_path / "new.db"
    monkeypatch.setenv("DB_PATH", str(new))
    db.init_db()
    assert shape(old) == shape(new)


def make_v5_db(path):
    """版 5 の DB（word_attrs が無い）。属性は words.attrs の JSON の中にある。"""
    conn = sqlite3.connect(path)
    conn.executescript(db.SCHEMA)
    conn.execute("DROP TABLE word_attrs")
    conn.execute("DROP TABLE results")  # 版 6 で bottle の列を足す前の形に戻す
    conn.execute(db.V3_RESULTS_TABLE)
    conn.executescript(
        "INSERT INTO words (text, attrs, origin, common) VALUES"
        " ('夜', '{\"reading\": \"よる\", \"hue\": \"青紫\", \"saturation\": \"6\", \"lightness\": \"2\","
        " \"senses\": \"視覚|聴覚\", \"note\": \"メモ\"}', 'vocab', 1),"
        " ('月', '{}', 'vocab', 1);"
        "PRAGMA user_version = 5;"
    )
    conn.commit()
    conn.close()


def test_v5_db_is_migrated_to_v6_and_attrs_move_to_word_attrs(tmp_path, monkeypatch, capsys):
    old = tmp_path / "v5.db"
    make_v5_db(old)
    monkeypatch.setenv("DB_PATH", str(old))
    db.init_db()
    assert f"版 5 から {db.SCHEMA_VERSION} に移しました" in capsys.readouterr().out
    with db.connect() as conn:
        assert conn.execute("PRAGMA user_version").fetchone()[0] == db.SCHEMA_VERSION
        # 言葉は増えも減りもしない（語彙表は読み直さない）
        assert conn.execute("SELECT COUNT(*) FROM words").fetchone()[0] == 2
        night = conn.execute("SELECT id, attrs FROM words WHERE text = '夜'").fetchone()
        assert json.loads(night["attrs"]) == {"reading": "よる", "note": "メモ"}
        got = attrs.get_attrs(conn, [night["id"]])[night["id"]]
        assert got["hue"] == "青紫" and got["saturation"] == 6 and got["lightness"] == 2
        assert got["senses"] == ["視覚", "聴覚"]
    # 2回目に開いても何も起きない
    db.init_db()
    assert capsys.readouterr().out == ""


def test_v5_migrated_db_has_same_shape_as_new_db(tmp_path, monkeypatch):
    old = tmp_path / "v5.db"
    make_v5_db(old)
    monkeypatch.setenv("DB_PATH", str(old))
    db.init_db()
    new = tmp_path / "new.db"
    monkeypatch.setenv("DB_PATH", str(new))
    db.init_db()
    assert shape(old) == shape(new)
    conn = sqlite3.connect(old)
    indexes = {r[1] for r in conn.execute("PRAGMA index_list(word_attrs)")}
    conn.close()
    assert {"word_attrs_word", "word_attrs_value"} <= indexes


def make_v6_db(path):
    """版 6 の DB（results に bottle の列が無い）に、言葉と完成品を入れたもの。"""
    conn = sqlite3.connect(path)
    conn.executescript(db.SCHEMA)
    conn.execute("DROP TABLE results")
    conn.execute(db.V3_RESULTS_TABLE)
    conn.executescript(
        "INSERT INTO words (text, origin, common) VALUES ('夜', 'vocab', 1), ('月', 'vocab', 1);"
        "INSERT INTO works (start_words, seed, settings, model, status, created_at)"
        " VALUES ('[\"夜\"]', 1, '{}', 'm', 'done', 'x');"
        "INSERT INTO results (work_id, memo, created_at) VALUES (1, 'メモ', 'x');"
        "INSERT INTO result_words VALUES (1, 0, 1);"
        "PRAGMA user_version = 6;"
    )
    conn.commit()
    conn.close()


def test_v6_db_is_migrated_to_v7_and_old_results_get_angular_bottle(tmp_path, monkeypatch, capsys):
    old = tmp_path / "v6.db"
    make_v6_db(old)
    monkeypatch.setenv("DB_PATH", str(old))
    db.init_db()
    assert f"版 6 から {db.SCHEMA_VERSION} に移しました" in capsys.readouterr().out
    with db.connect() as conn:
        assert conn.execute("PRAGMA user_version").fetchone()[0] == db.SCHEMA_VERSION
        row = conn.execute("SELECT memo, bottle FROM results").fetchone()
        assert row["memo"] == "メモ" and row["bottle"] == "angular"
        assert conn.execute("SELECT COUNT(*) FROM result_words").fetchone()[0] == 1
    db.init_db()  # 2回目に開いても何も起きない
    assert capsys.readouterr().out == ""


def test_v6_migrated_db_has_same_shape_as_new_db(tmp_path, monkeypatch):
    old = tmp_path / "v6.db"
    make_v6_db(old)
    monkeypatch.setenv("DB_PATH", str(old))
    db.init_db()
    new = tmp_path / "new.db"
    monkeypatch.setenv("DB_PATH", str(new))
    db.init_db()
    assert shape(old) == shape(new)


def test_same_version_db_without_bottle_stops_and_is_not_changed(tmp_path, monkeypatch):
    path = tmp_path / "odd.db"
    make_v6_db(path)
    conn = sqlite3.connect(path)
    conn.execute(f"PRAGMA user_version = {db.SCHEMA_VERSION}")  # 版は 7 だが、bottle の列が無い
    conn.commit()
    conn.close()
    monkeypatch.setenv("DB_PATH", str(path))
    before = path.read_bytes()
    with pytest.raises(db.SchemaVersionError, match="bottle"):
        db.init_db()
    assert path.read_bytes() == before


def test_newer_db_stops_and_is_not_changed(tmp_path, monkeypatch):
    path = tmp_path / "newer.db"
    make_v1_db(path)
    conn = sqlite3.connect(path)
    conn.execute(f"PRAGMA user_version = {db.SCHEMA_VERSION + 1}")
    conn.commit()
    conn.close()
    monkeypatch.setenv("DB_PATH", str(path))
    before = path.read_bytes()
    with pytest.raises(db.SchemaVersionError):
        db.init_db()
    assert path.read_bytes() == before
