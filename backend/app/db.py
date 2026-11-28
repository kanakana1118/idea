"""SQLite（標準の sqlite3）。リクエストごとに接続を開いて閉じる。"""

import csv
import json
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator

import numpy as np

from . import attrs as attrs_mod
from . import config

# DB の形（表・列）を変えるたびに1つ上げ、MIGRATIONS に前の版からの移し方を足す。000・001 の DB は版の番号を持たない（0）
SCHEMA_VERSION = 7

# 版 2 で足した表（版 1 からの移し方で使う。版 3 で works に列を足すので、この文は変えない）
V2_WORKS_TABLES = [
    """CREATE TABLE IF NOT EXISTS works (
    id INTEGER PRIMARY KEY,
    start_words TEXT NOT NULL,
    seed INTEGER NOT NULL,
    settings TEXT NOT NULL,
    model TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('draft', 'done')),
    created_at TEXT NOT NULL
)""",
    """CREATE TABLE IF NOT EXISTS tree_edges (
    work_id INTEGER NOT NULL,
    ord INTEGER NOT NULL,
    parent_word_id INTEGER NOT NULL,
    child_word_id INTEGER NOT NULL,
    score REAL NOT NULL,
    is_random INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (work_id, ord)
)""",
]

# 版 3 で足した表（新しい DB と、版 2 からの移し方の両方で使う）
PICKS_TABLE = """CREATE TABLE IF NOT EXISTS picks (
    work_id INTEGER NOT NULL,
    ord INTEGER NOT NULL,
    word_id INTEGER NOT NULL,
    x REAL NOT NULL,
    y REAL NOT NULL,
    PRIMARY KEY (work_id, ord)
)"""
# 版 3 で works に足す列（新しい DB では、works の最後の列として作る）
CUT_WORDS_COLUMN = "cut_words TEXT NOT NULL DEFAULT '[]'"

# 版 4 で works に足す列（作りかけのメモ）と、足した表（完成品）
MEMO_COLUMN = "memo TEXT NOT NULL DEFAULT ''"
# 版 4 で足した results の形（版 3 からの移し方で使う。版 7 で bottle の列を足すので、この文は変えない）
V3_RESULTS_TABLE = """CREATE TABLE IF NOT EXISTS results (
    id INTEGER PRIMARY KEY,
    work_id INTEGER NOT NULL UNIQUE,
    memo TEXT NOT NULL,
    created_at TEXT NOT NULL
)"""
RESULT_WORDS_TABLE = """CREATE TABLE IF NOT EXISTS result_words (
    result_id INTEGER NOT NULL,
    ord INTEGER NOT NULL,
    word_id INTEGER NOT NULL,
    PRIMARY KEY (result_id, ord)
)"""

# 版 7 で results に足す列（完成のとき詰めた瓶の形。新しい DB では、results の最後の列として作る）
BOTTLE_COLUMN = "bottle TEXT NOT NULL DEFAULT 'angular'"
RESULTS_TABLE = f"""CREATE TABLE IF NOT EXISTS results (
    id INTEGER PRIMARY KEY,
    work_id INTEGER NOT NULL UNIQUE,
    memo TEXT NOT NULL,
    created_at TEXT NOT NULL,
    {BOTTLE_COLUMN}
)"""

# 版 5 で足した表（お気に入り。言葉の id は words.id）
FAVORITES_TABLE = """CREATE TABLE IF NOT EXISTS favorites (
    id INTEGER PRIMARY KEY,
    word_id INTEGER NOT NULL UNIQUE,
    created_at TEXT NOT NULL
)"""

# 版 6 で足した表（言葉の属性。1つの値を1行。値の一覧と読み方は attrs.py）と、その索引
WORD_ATTRS_STATEMENTS = [
    """CREATE TABLE IF NOT EXISTS word_attrs (
    id INTEGER PRIMARY KEY,
    word_id INTEGER NOT NULL,
    attr TEXT NOT NULL,
    value_text TEXT,
    value_num REAL,
    origin TEXT NOT NULL
)""",
    "CREATE INDEX IF NOT EXISTS word_attrs_word ON word_attrs (word_id)",
    "CREATE INDEX IF NOT EXISTS word_attrs_value ON word_attrs (attr, value_text)",
]

# 今の works・tree_edges・picks・results・result_words（新しい DB で使う）。
# works は、版 2 の形の最後に cut_words・memo を足した形
WORKS_TABLES = [
    """CREATE TABLE IF NOT EXISTS works (
    id INTEGER PRIMARY KEY,
    start_words TEXT NOT NULL,
    seed INTEGER NOT NULL,
    settings TEXT NOT NULL,
    model TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('draft', 'done')),
    created_at TEXT NOT NULL,
    cut_words TEXT NOT NULL DEFAULT '[]',
    memo TEXT NOT NULL DEFAULT ''
)""",
    V2_WORKS_TABLES[1],
    PICKS_TABLE,
    RESULTS_TABLE,
    RESULT_WORDS_TABLE,
    FAVORITES_TABLE,
]

SCHEMA = (
    """
CREATE TABLE IF NOT EXISTS words (
    id INTEGER PRIMARY KEY,
    text TEXT UNIQUE NOT NULL,
    attrs TEXT NOT NULL DEFAULT '{}',
    origin TEXT NOT NULL,
    common INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS embeddings (
    word_id INTEGER PRIMARY KEY,
    model TEXT NOT NULL,
    vector BLOB NOT NULL
);
"""
    + ";\n".join(WORKS_TABLES)
    + ";\n"
    + ";\n".join(WORD_ATTRS_STATEMENTS)
    + ";\n"
)

# 「版 N から N+1 へ」の移し方。表・列の足し引きだけ書く（言葉とベクトルを変えるときは、作り直しの案内にする）
MIGRATIONS: dict[int, list[str]] = {
    1: [*V2_WORKS_TABLES, "DROP TABLE IF EXISTS links", "DROP TABLE IF EXISTS stock"],
    2: [PICKS_TABLE, f"ALTER TABLE works ADD COLUMN {CUT_WORDS_COLUMN}"],
    3: [f"ALTER TABLE works ADD COLUMN {MEMO_COLUMN}", V3_RESULTS_TABLE, RESULT_WORDS_TABLE],
    4: [FAVORITES_TABLE],
    5: WORD_ATTRS_STATEMENTS,  # 属性の値は、移したあとに words.attrs から移す（ensure_schema）
    6: [f"ALTER TABLE results ADD COLUMN {BOTTLE_COLUMN}"],
}


class SchemaVersionError(Exception):
    """DB の形の版が、いまのアプリと違う。メッセージに、作り直しの案内が入っている。"""


@contextmanager
def connect() -> Iterator[sqlite3.Connection]:
    path = config.db_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def ensure_schema(conn: sqlite3.Connection) -> None:
    """表の準備。新しい DB なら作って版を書く。古い版は MIGRATIONS でたどれれば移す。
    たどれない版（版 0・アプリより新しい版）は、書き換えずに SchemaVersionError で止める。"""
    tables = conn.execute(
        "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'"
    ).fetchone()[0]
    if tables == 0:
        conn.executescript(SCHEMA)
        conn.execute(f"PRAGMA user_version = {int(SCHEMA_VERSION)}")
        return
    version = conn.execute("PRAGMA user_version").fetchone()[0]
    if version == SCHEMA_VERSION:
        # 版は同じでも、開発の途中の形（results に bottle が無い）の DB は、動かないので止める
        columns = {r[1] for r in conn.execute("PRAGMA table_info(results)")}
        if "bottle" not in columns:
            raise SchemaVersionError(
                f"DB の形が、いまのアプリと違います（版 {version} ですが、results に bottle の列がありません）。"
                f"DB を作り直してください: rm {config.db_path()} && cd backend && uv run python -m app.seed"
                "（作り直したくないときは、環境変数 DB_PATH で別の DB を使う）"
            )
        return
    if version < SCHEMA_VERSION and all(v in MIGRATIONS for v in range(version, SCHEMA_VERSION)):
        conn.execute("BEGIN")
        for v in range(version, SCHEMA_VERSION):
            for statement in MIGRATIONS[v]:
                conn.execute(statement)
        if version < 6:
            attrs_mod.backfill_from_words(conn)  # words.attrs（JSON）の属性の値を word_attrs へ
        conn.execute(f"PRAGMA user_version = {int(SCHEMA_VERSION)}")
        print(f"DB の形を、版 {version} から {SCHEMA_VERSION} に移しました")
        return
    raise SchemaVersionError(
        f"DB の形が古いか新しいため、使えません（この DB の版 {version}・いまの版 {SCHEMA_VERSION}）。"
        f"DB を作り直してください: rm {config.db_path()} && cd backend && uv run python -m app.seed"
    )


def init_db() -> None:
    """表が無ければ作る。words が空なら、語彙表を読み込む（ベクトルは作らない）。"""
    with connect() as conn:
        ensure_schema(conn)
        count = conn.execute("SELECT COUNT(*) FROM words").fetchone()[0]
        if count == 0:
            load_vocab(conn)


def read_csv(path: Path) -> list[dict[str, str]]:
    with path.open(encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def merge_vocab(vocab_path: Path, common_path: Path) -> dict[str, dict]:
    """vocab_common.csv（無くてもよい）と vocab.csv を、言葉ごとに1つにまとめる。

    attrs は、vocab.csv にある言葉は vocab.csv の行を使う。common は、どちらかで 1 なら 1。
    """
    merged: dict[str, dict] = {}
    files = [common_path, vocab_path] if common_path.exists() else [vocab_path]
    for path in files:
        for row in read_csv(path):
            text = (row.get("word") or "").strip()
            if not text:
                continue
            attrs = {k: v for k, v in row.items() if k != "word" and k is not None}
            is_common = (row.get("common") or "").strip() == "1"
            before = merged.get(text)
            merged[text] = {"attrs": attrs, "common": is_common or bool(before and before["common"])}
    return merged


def load_vocab(
    conn: sqlite3.Connection,
    vocab_path: Path | None = None,
    common_path: Path | None = None,
) -> dict[str, int]:
    """vocab_common.csv・vocab.csv を読み込む。何度やっても同じ結果になる。

    戻り値: 件数のまとめ（words_added・words_updated）
    """
    vocab_path = vocab_path or config.DATA_DIR / "vocab.csv"
    common_path = common_path or config.DATA_DIR / "vocab_common.csv"
    result = {"words_added": 0, "words_updated": 0, "attrs_rejected": 0}

    for text, item in merge_vocab(vocab_path, common_path).items():
        other, raw = attrs_mod.split_columns(item["attrs"])
        attr_rows, rejected = attrs_mod.parse_attrs(raw)
        result["attrs_rejected"] += rejected
        attrs_json = json.dumps(other, ensure_ascii=False)  # 属性ではない列（読み・品詞・語釈など）だけ
        common = 1 if item["common"] else 0
        found = conn.execute("SELECT id FROM words WHERE text = ?", (text,)).fetchone()
        if found:
            conn.execute(
                "UPDATE words SET attrs = ?, common = ? WHERE id = ?",
                (attrs_json, common, found["id"]),
            )
            word_id = int(found["id"])
            result["words_updated"] += 1
        else:
            cur = conn.execute(
                "INSERT INTO words (text, attrs, origin, common) VALUES (?, ?, 'vocab', ?)",
                (text, attrs_json, common),
            )
            word_id = int(cur.lastrowid)
            result["words_added"] += 1
        attrs_mod.replace_vocab_attrs(conn, word_id, attr_rows)
    return result


def vector_to_blob(vector: np.ndarray) -> bytes:
    return np.asarray(vector, dtype=np.float32).tobytes()


def blob_to_vector(blob: bytes) -> np.ndarray:
    return np.frombuffer(blob, dtype=np.float32)


def get_word(conn: sqlite3.Connection, text: str) -> sqlite3.Row | None:
    return conn.execute("SELECT * FROM words WHERE text = ?", (text,)).fetchone()


def add_user_word(conn: sqlite3.Connection, text: str) -> int:
    cur = conn.execute(
        "INSERT INTO words (text, attrs, origin) VALUES (?, '{}', 'user')", (text,)
    )
    return int(cur.lastrowid)


def save_vector(conn: sqlite3.Connection, word_id: int, model: str, vector: np.ndarray) -> None:
    conn.execute(
        "INSERT INTO embeddings (word_id, model, vector) VALUES (?, ?, ?) "
        "ON CONFLICT(word_id) DO UPDATE SET model = excluded.model, vector = excluded.vector",
        (word_id, model, vector_to_blob(vector)),
    )
