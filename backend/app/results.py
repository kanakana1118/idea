"""メモ・完成・完成品の一覧。作業の形は tree.get_work が返す。"""

import json
import sqlite3
from datetime import datetime

from . import attrs, db, picks, tree

MAX_RESULT_WORDS = 10  # 削った後の語の上限（画面の useIdea.ts の MAX_RESULT_WORDS と同じ）
MAX_MEMO = 1000  # メモの字数
VESSELS = ("square", "slim", "round")  # 瓶の形: 角ばった瓶・細長い瓶・丸いフラスコ（画面の vial.ts の VESSELS と同じ）


def put_memo(conn: sqlite3.Connection, work_id: int, memo: str) -> dict:
    """作りかけのメモを置き換える（空白も改行もそのまま）。作業の形を返す。"""
    work = picks._draft_work(conn, work_id, "完成した作業は変えられません")
    if len(memo) > MAX_MEMO:
        raise ValueError(f"メモは{MAX_MEMO}字までです")
    conn.execute("UPDATE works SET memo = ? WHERE id = ?", (memo, work_id))
    work["memo"] = memo
    return work


def complete(conn: sqlite3.Connection, work_id: int, vessel: str = "square") -> dict:
    """保存してあるピック・外した語・メモから、完成品にする。vessel は選んだ瓶の形（VESSELS）。作業の形（result つき）を返す。
    削った後の語 ＝ ピックの言葉（同じ言葉は1つ・最初にピックした順）から、外した語を除いたもの。"""
    if vessel not in VESSELS:
        raise ValueError(f"瓶の形は {'・'.join(VESSELS)} のどれかにしてください")
    work = picks._draft_work(conn, work_id, "完成した作業は変えられません")
    cut = set(work["cut"])
    targets = list(dict.fromkeys(p["word"] for p in work["picks"]))
    words = [w for w in targets if w not in cut]
    if not words:
        raise ValueError("残す語を1つ以上にしてください")
    if len(words) > MAX_RESULT_WORDS:
        raise ValueError(f"削った後の語は{MAX_RESULT_WORDS}語までです")
    ids = [int(db.get_word(conn, w)["id"]) for w in words]
    cur = conn.execute(
        "INSERT INTO results (work_id, memo, created_at, vessel) VALUES (?, ?, ?, ?)",
        (work_id, work["memo"], datetime.now(tree.JST).isoformat(timespec="seconds"), vessel),
    )
    result_id = int(cur.lastrowid)
    conn.executemany(
        "INSERT INTO result_words (result_id, ord, word_id) VALUES (?, ?, ?)",
        [(result_id, n, i) for n, i in enumerate(ids)],
    )
    conn.execute("UPDATE works SET status = 'done' WHERE id = ?", (work_id,))
    return tree.get_work(conn, work_id) or work


def list_results(conn: sqlite3.Connection) -> list[dict]:
    """完成品の一覧。新しい順。picks は、棚のカードの星座の絵に使う。
    attrs は、始まりの言葉と削った後の語の属性（小瓶の色と内容物の形に使う。キーは始まりの言葉 → 削った後の語、重なりは1つ）。"""
    rows = conn.execute(
        "SELECT r.work_id, w.start_words FROM results r JOIN works w ON w.id = r.work_id ORDER BY r.id DESC"
    ).fetchall()
    out = []
    for row in rows:
        result = tree.get_result(conn, row["work_id"])
        if result is None:
            continue
        start_words = json.loads(row["start_words"])
        out.append(
            {
                "id": result["id"],
                "work_id": row["work_id"],
                "start_words": start_words,
                "words": result["words"],
                "memo": result["memo"],
                "created_at": result["created_at"],
                "vessel": result["vessel"],
                "picks": tree.get_picks(conn, row["work_id"]),
                "attrs": attrs.get_attrs_by_text(conn, [*start_words, *result["words"]]),
            }
        )
    return out
