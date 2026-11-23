"""お気に入り（ずっと取っておく言葉。全体で1つ・上限なし）。どの関数も、新しい順の一覧を返す。"""

import sqlite3
from datetime import datetime

from . import db, tree


def list_favorites(conn: sqlite3.Connection) -> list[dict]:
    """お気に入りの一覧。新しい順（足した順の逆）。"""
    rows = conn.execute(
        "SELECT w.text AS word, f.created_at FROM favorites f JOIN words w ON w.id = f.word_id ORDER BY f.id DESC"
    ).fetchall()
    return [{"word": r["word"], "created_at": r["created_at"]} for r in rows]


def add_favorite(conn: sqlite3.Connection, word: str) -> list[dict]:
    """言葉を足す。入っていれば何もしない（日時も変えない）。words に無い言葉は LookupError。"""
    found = db.get_word(conn, word)
    if found is None:
        raise LookupError("言葉がありません")
    conn.execute(
        "INSERT OR IGNORE INTO favorites (word_id, created_at) VALUES (?, ?)",
        (int(found["id"]), datetime.now(tree.JST).isoformat(timespec="seconds")),
    )
    return list_favorites(conn)


def remove_favorite(conn: sqlite3.Connection, word: str) -> list[dict]:
    """言葉を外す。入っていなければ（言葉が無くても）何もしない。"""
    found = db.get_word(conn, word)
    if found is not None:
        conn.execute("DELETE FROM favorites WHERE word_id = ?", (int(found["id"]),))
    return list_favorites(conn)
