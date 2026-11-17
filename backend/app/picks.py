"""ピック・削る・作りかけ（一時ストック）。作業の形は tree.get_work が返す。"""

import json
import sqlite3

from . import db, tree

NO_WORK = "作業がありません"
NOT_IN_NET = "この言葉は、網にありません"
NOT_PICKED = "この言葉は、ピックにありません"


def _draft_work(conn: sqlite3.Connection, work_id: int, message: str) -> dict:
    """作業中の作業の形。無ければ LookupError、完成していれば ValueError（message）。"""
    work = tree.get_work(conn, work_id)
    if work is None:
        raise LookupError(NO_WORK)
    if work["status"] != "draft":
        raise ValueError(message)
    return work


def get_draft(conn: sqlite3.Connection) -> dict | None:
    """一時ストック（作業中の作業）。無ければ None。2つ以上あれば、id の一番大きいもの。"""
    row = conn.execute(
        "SELECT id FROM works WHERE status = 'draft' ORDER BY id DESC LIMIT 1"
    ).fetchone()
    return tree.get_work(conn, int(row["id"])) if row else None


def delete_draft(conn: sqlite3.Connection, work_id: int) -> None:
    """作業中の作業を、線・ピックごと消す（「初めから」）。無ければ LookupError、完成は ValueError。"""
    _draft_work(conn, work_id, "完成した作業は消せません")
    tree.delete_work_rows(conn, work_id)


def put_picks(conn: sqlite3.Connection, work_id: int, picks: list[tuple[str, float, float]]) -> dict:
    """ピックを丸ごと置き換える（順番どおりに ord 0, 1, 2…）。cut から、ピックに無くなった語を落とす。
    網に無い言葉は ValueError。作業の形を返す。"""
    work = _draft_work(conn, work_id, "完成した作業は変えられません")
    in_net = {n["text"] for n in work["nodes"]}
    ids: dict[str, int] = {}
    for text, _, _ in picks:
        if text not in in_net:
            raise ValueError(NOT_IN_NET)
        if text not in ids:
            row = db.get_word(conn, text)
            if row is None:
                raise ValueError(NOT_IN_NET)
            ids[text] = int(row["id"])
    conn.execute("DELETE FROM picks WHERE work_id = ?", (work_id,))
    conn.executemany(
        "INSERT INTO picks (work_id, ord, word_id, x, y) VALUES (?, ?, ?, ?, ?)",
        [(work_id, n, ids[t], x, y) for n, (t, x, y) in enumerate(picks)],
    )
    picked = {t for t, _, _ in picks}
    cut = [w for w in work["cut"] if w in picked]
    conn.execute("UPDATE works SET cut_words = ? WHERE id = ?", (json.dumps(cut, ensure_ascii=False), work_id))
    work["picks"] = [{"word": t, "x": x, "y": y} for t, x, y in picks]
    work["cut"] = cut
    return work


def put_cut(conn: sqlite3.Connection, work_id: int, words: list[str]) -> dict:
    """削る途中の、外した語を置き換える（同じ語は1つ）。ピックに無い語は ValueError。作業の形を返す。
    10語までかは、ここでは確かめない（完成のときに確かめる）。"""
    work = _draft_work(conn, work_id, "完成した作業は変えられません")
    picked = {p["word"] for p in work["picks"]}
    cut = list(dict.fromkeys(words))
    if any(w not in picked for w in cut):
        raise ValueError(NOT_PICKED)
    conn.execute("UPDATE works SET cut_words = ? WHERE id = ?", (json.dumps(cut, ensure_ascii=False), work_id))
    work["cut"] = cut
    return work
