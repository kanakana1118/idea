from app import db, seed


def counts():
    with db.connect() as conn:
        return {
            "words": conn.execute("SELECT COUNT(*) FROM words").fetchone()[0],
            "links": conn.execute("SELECT COUNT(*) FROM links").fetchone()[0],
            "vectors": conn.execute("SELECT COUNT(*) FROM embeddings").fetchone()[0],
        }


def test_seed_twice_same_counts(client, fake):
    first = seed.run()
    second = seed.run()
    assert first == second
    assert first == {"words": 200, "links": 80, "vectors": 200, "common": 0}
    assert counts() == {k: v for k, v in first.items() if k != "common"}


def test_seed_sends_64_at_a_time(client, fake, capsys):
    seed.run()
    sizes = [len(c) for c in fake.calls]
    assert sizes == [64, 64, 64, 8]
    assert "ベクトル: 200/200" in capsys.readouterr().out


def test_seed_skips_words_with_vectors(client, fake):
    seed.run()
    fake.calls.clear()
    seed.run()
    assert fake.calls == []


def test_seed_embedder_down_loads_words_only(client, fake, capsys):
    fake.up = False
    result = seed.run()
    assert result == {"words": 200, "links": 80, "vectors": 0, "common": 0}
    assert "ベクトルは作れませんでした。embedder を起動して、もう一度実行してください" in capsys.readouterr().out


def test_seed_resumes_after_embedder_down(client, fake):
    fake.up = False
    seed.run()
    fake.up = True
    assert seed.run()["vectors"] == 200


def test_seed_redoes_vectors_of_other_model(client, fake, monkeypatch):
    seed.run()
    monkeypatch.setenv("EMBED_MODEL", "other-model")
    fake.calls.clear()
    result = seed.run()
    assert sum(len(c) for c in fake.calls) == 200
    assert result["vectors"] == 200  # 新しいモデル分に置き換わる（1語1ベクトル）


def test_seed_skips_unknown_words_in_links(client, tmp_path, capsys):
    vocab = tmp_path / "v.csv"
    links = tmp_path / "l.csv"
    vocab.write_text("word,category\nあ,x\nい,x\n", encoding="utf-8")
    links.write_text("from,to\nあ,い\nあ,う\n", encoding="utf-8")
    with db.connect() as conn:
        conn.execute("DELETE FROM words")
        conn.execute("DELETE FROM links")
        result = db.load_vocab(conn, vocab, links)
    assert result["links_added"] == 1 and result["links_skipped"] == 1
    assert "あ - う" in capsys.readouterr().out


def test_seed_works_without_links_csv(client, tmp_path):
    vocab = tmp_path / "v.csv"
    vocab.write_text("word,hue\nあ,赤\nい,\n", encoding="utf-8")
    with db.connect() as conn:
        conn.execute("DELETE FROM words")
        conn.execute("DELETE FROM links")
        result = db.load_vocab(conn, vocab, tmp_path / "none.csv")
        links = conn.execute("SELECT COUNT(*) FROM links").fetchone()[0]
    assert result["words_added"] == 2 and result["links_added"] == 0
    assert links == 0
