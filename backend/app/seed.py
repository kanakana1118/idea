"""語彙表（data/vocab_common.csv・vocab.csv）を DB に読み込み、足りないベクトルを作る。

実行: cd backend && uv run python -m app.seed（embedder を起動してから）
何度やり直しても同じ結果になる。ベクトルが無い言葉だけを作るので、途中から再開できる。
"""

from . import config, db, embed

BATCH = 64


def run() -> dict[str, int]:
    try:
        with db.connect() as conn:
            db.ensure_schema(conn)
            loaded = db.load_vocab(conn)
            common = conn.execute("SELECT COUNT(*) FROM words WHERE common = 1").fetchone()[0]
    except db.SchemaVersionError as e:
        print(e)
        raise SystemExit(1)
    print(
        f"言葉: 追加 {loaded['words_added']}・更新 {loaded['words_updated']}（よく使う語 {common}）"
    )

    if loaded["attrs_rejected"]:
        print(f"属性: 読めない値を {loaded['attrs_rejected']} 個とばしました（decisions.md の「5.」の値だけ入ります）")

    model = config.embed_model()
    with db.connect() as conn:
        todo = [
            (r["id"], r["text"])
            for r in conn.execute(
                "SELECT w.id, w.text FROM words w "
                "LEFT JOIN embeddings e ON e.word_id = w.id AND e.model = ? "
                "WHERE e.word_id IS NULL ORDER BY w.id",
                (model,),
            )
        ]
    done = 0
    stopped = False
    for start in range(0, len(todo), BATCH):
        batch = todo[start : start + BATCH]
        vectors = embed.embed_texts([text for _, text in batch])
        if vectors is None:
            stopped = True
            break
        with db.connect() as conn:
            for (word_id, _), vector in zip(batch, vectors):
                db.save_vector(conn, word_id, model, vector)
        done += len(batch)
        print(f"ベクトル: {done}/{len(todo)}")

    if stopped:
        print("ベクトルは作れませんでした。embedder を起動して、もう一度実行してください")
    elif not todo:
        print("ベクトルは、全部の言葉に作ってあります")
    with db.connect() as conn:
        words = conn.execute("SELECT COUNT(*) FROM words").fetchone()[0]
        vectors_n = conn.execute(
            "SELECT COUNT(*) FROM embeddings WHERE model = ?", (model,)
        ).fetchone()[0]
    print(f"いま: 言葉 {words}・ベクトル {vectors_n}")
    return {"words": words, "vectors": vectors_n, "common": common}


if __name__ == "__main__":
    run()
