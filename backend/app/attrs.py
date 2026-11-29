"""言葉の属性（色相・彩度・明度・季節・熱冷・湿乾・五感・感情・カテゴリ）。表 word_attrs に、1つの値を1行で持つ。

語彙表の列名が、そのまま属性の名前。値は decisions.md の「5.」の一覧にあるものだけ通す（読めない値は行を作らない）。
"""

import json
import sqlite3
from typing import Any

HUES = ["赤", "黄赤", "黄", "黄緑", "緑", "青緑", "青", "青紫", "紫", "赤紫", "無彩色"]
SEASONS = ["春", "夏", "秋", "冬", "季節なし"]
CATEGORIES = ["もの", "行動", "性質", "概念", "場所", "人", "現象", "生物", "時間"]
SENSES = ["味覚", "聴覚", "視覚", "触覚", "嗅覚"]
EMOTIONS = ["喜", "怒", "哀", "楽", "感情なし"]
ELEMENTS = ["火", "空気", "水", "土"]  # 熱冷・湿乾から決まる4元素（属性の列ではなく、絞り込みで使う）

# 1つだけ持つ文字の属性
TEXT_ATTRS: dict[str, list[str]] = {"hue": HUES, "season": SEASONS, "category": CATEGORIES}
# 複数持てる文字の属性（語彙表では | で区切る）
MULTI_ATTRS: dict[str, list[str]] = {"senses": SENSES, "emotions": EMOTIONS}
# 数の属性: (下限, 上限, 整数か)
NUM_ATTRS: dict[str, tuple[float, float, bool]] = {
    "saturation": (0, 10, True),
    "lightness": (0, 10, True),
    "hot_cold": (-1, 1, False),
    "wet_dry": (-1, 1, False),
}
ATTR_NAMES = [*TEXT_ATTRS, *NUM_ATTRS, *MULTI_ATTRS]

ORIGIN_VOCAB = "vocab"  # 語彙表から入れた値（あとで estimate・edit が増える）

Row = tuple[str, str | None, float | None]  # (属性の名前, 文字の値, 数の値)


def empty_attrs() -> dict[str, Any]:
    """属性が何も無い語の形。API が返す形と同じ。"""
    return {
        "hue": None,
        "saturation": None,
        "lightness": None,
        "season": None,
        "hot_cold": None,
        "wet_dry": None,
        "category": None,
        "senses": [],
        "emotions": [],
    }


def split_columns(columns: dict[str, str]) -> tuple[dict[str, str], dict[str, str]]:
    """語彙表の1行の列を、(属性ではない列, 属性の列) に分ける。"""
    other = {k: v for k, v in columns.items() if k not in ATTR_NAMES}
    attr = {k: v for k, v in columns.items() if k in ATTR_NAMES}
    return other, attr


def parse_attrs(raw: dict[str, str]) -> tuple[list[Row], int]:
    """属性の列から、行にする値を取り出す。戻り値: (行の一覧, 読めなかった値の数)。空の値は数えない。"""
    rows: list[Row] = []
    rejected = 0
    for name, allowed in TEXT_ATTRS.items():
        value = (raw.get(name) or "").strip()
        if not value:
            continue
        if value in allowed:
            rows.append((name, value, None))
        else:
            rejected += 1
    for name, allowed in MULTI_ATTRS.items():
        text = (raw.get(name) or "").strip()
        if not text:
            continue
        for value in dict.fromkeys(v.strip() for v in text.split("|") if v.strip()):
            if value in allowed:
                rows.append((name, value, None))
            else:
                rejected += 1
    for name, (low, high, integer) in NUM_ATTRS.items():
        text = (raw.get(name) or "").strip()
        if not text:
            continue
        try:
            number = float(text)
        except ValueError:
            rejected += 1
            continue
        if not low <= number <= high or (integer and number != int(number)):
            rejected += 1
            continue
        rows.append((name, None, number))
    return rows, rejected


def replace_vocab_attrs(conn: sqlite3.Connection, word_id: int, rows: list[Row]) -> None:
    """語彙表から入れた値だけを、入れ直す（推定・編集の値は触らない）。何度やっても同じ結果になる。"""
    conn.execute("DELETE FROM word_attrs WHERE word_id = ? AND origin = ?", (word_id, ORIGIN_VOCAB))
    conn.executemany(
        "INSERT INTO word_attrs (word_id, attr, value_text, value_num, origin) VALUES (?, ?, ?, ?, ?)",
        [(word_id, name, text, number, ORIGIN_VOCAB) for name, text, number in rows],
    )


def get_attrs(conn: sqlite3.Connection, word_ids: list[int]) -> dict[int, dict[str, Any]]:
    """言葉の id ごとの属性（empty_attrs の形）。属性が無い語も、空の形で入る。1回の SELECT で読む。
    同じ属性に値が何行かあるとき（語彙表・推定・編集）は、編集 > 推定 > 語彙表 の順で使う。"""
    result = {i: empty_attrs() for i in word_ids}
    if not word_ids:
        return result
    marks = ",".join("?" * len(word_ids))
    rank = {"vocab": 0, "estimate": 1, "edit": 2}
    rows = conn.execute(
        f"SELECT word_id, attr, value_text, value_num, origin FROM word_attrs WHERE word_id IN ({marks}) ORDER BY id",
        list(word_ids),
    ).fetchall()
    best: dict[tuple[int, str], int] = {}
    for r in rows:
        name = r["attr"]
        if name not in ATTR_NAMES:
            continue
        key = (r["word_id"], name)
        level = rank.get(r["origin"], 0)
        if name in MULTI_ATTRS:
            # 複数の値は、いちばん強い出どころの値を全部使う
            if level > best.get(key, -1):
                best[key] = level
                result[r["word_id"]][name] = []
            if level == best[key]:
                result[r["word_id"]][name].append(r["value_text"])
        elif level >= best.get(key, -1):
            best[key] = level
            result[r["word_id"]][name] = r["value_num"] if name in NUM_ATTRS else r["value_text"]
    return result


def get_attrs_by_text(conn: sqlite3.Connection, texts: list[str]) -> dict[str, dict[str, Any]]:
    """言葉（text）ごとの属性。words に無い言葉も、空の形で入る。"""
    unique = list(dict.fromkeys(texts))
    ids: dict[str, int] = {}
    for start in range(0, len(unique), 500):  # SQLite の ? の数の上限に当たらないように分ける
        chunk = unique[start : start + 500]
        marks = ",".join("?" * len(chunk))
        for r in conn.execute(f"SELECT id, text FROM words WHERE text IN ({marks})", chunk):
            ids[r["text"]] = int(r["id"])
    found = get_attrs(conn, list(ids.values()))
    return {t: found[ids[t]] if t in ids else empty_attrs() for t in unique}


def backfill_from_words(conn: sqlite3.Connection) -> int:
    """版 5 → 6 の移し方。words.attrs（JSON）にある属性の値を word_attrs へ移し、words.attrs には属性ではない列だけを残す。
    語彙表は読み直さない（言葉・ベクトルは変えない）。戻り値: 移した語の数。"""
    moved = 0
    for r in conn.execute("SELECT id, attrs FROM words").fetchall():
        try:
            columns = json.loads(r["attrs"])
        except ValueError:
            continue
        if not isinstance(columns, dict):
            continue
        other, raw = split_columns({k: str(v) for k, v in columns.items()})
        if not raw:
            continue
        rows, _ = parse_attrs(raw)
        replace_vocab_attrs(conn, int(r["id"]), rows)
        conn.execute("UPDATE words SET attrs = ? WHERE id = ?", (json.dumps(other, ensure_ascii=False), r["id"]))
        moved += 1
    return moved
