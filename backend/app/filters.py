"""準備画面の絞り込み。属性（カテゴリ・4元素・色相・感情）で、網に使う言葉を絞る。

同じ属性の中は「どれか」（OR）、属性どうしは「全部」（AND）。何も選ばない属性は条件にしない。
条件があるとき、その属性の無い語は外れる。
"""

import sqlite3
from typing import Any

from . import attrs, vectors

# 条件のキー → 選べる値
OPTIONS: dict[str, list[str]] = {
    "category": attrs.CATEGORIES,
    "element": attrs.ELEMENTS,
    "hue": attrs.HUES,
    "emotions": attrs.EMOTIONS,
}


def normalize(raw: dict[str, Any] | None) -> dict[str, list[str]]:
    """条件を検査して、値のある属性だけの形にする（重なりは1つに、一覧の順に並べる）。知らないキー・値は ValueError。"""
    raw = raw or {}
    unknown = [k for k in raw if k not in OPTIONS]
    if unknown:
        raise ValueError(f"絞り込みの属性が分かりません: {unknown[0]}")
    result: dict[str, list[str]] = {}
    for key, allowed in OPTIONS.items():
        values = raw.get(key) or []
        bad = [v for v in values if v not in allowed]
        if bad:
            raise ValueError(f"絞り込みの値が分かりません: {bad[0]}")
        picked = [v for v in allowed if v in values]
        if picked:
            result[key] = picked
    return result


def element_of(hot_cold: float | None, wet_dry: float | None) -> str | None:
    """熱冷・湿乾から4元素。画面の effects.ts の elementOf（閾値 0）と同じ分け方。どちらも無ければ None。"""
    hot = hot_cold if hot_cold else None
    wet = wet_dry if wet_dry else None
    if hot is None and wet is None:
        return None
    if hot is not None and wet is not None:
        if hot > 0:
            return "空気" if wet > 0 else "火"
        return "水" if wet > 0 else "土"
    if hot is not None:
        return "火" if hot > 0 else "水"
    return "空気" if (wet or 0) > 0 else "土"


def _matches(a: dict[str, Any], flt: dict[str, list[str]]) -> bool:
    for key, values in flt.items():
        if key == "element":
            if element_of(a["hot_cold"], a["wet_dry"]) not in values:
                return False
        elif key == "emotions":
            if not set(a["emotions"]) & set(values):
                return False
        elif a[key] not in values:
            return False
    return True


def matching_ids(conn: sqlite3.Connection, flt: dict[str, list[str]]) -> set[int] | None:
    """条件に合う語彙表の語の id。条件が無ければ None（絞らない）。"""
    if not flt:
        return None
    ids = [r["id"] for r in conn.execute("SELECT id FROM words WHERE origin = 'vocab'")]
    found = attrs.get_attrs(conn, ids)
    return {i for i in ids if _matches(found[i], flt)}


def count(conn: sqlite3.Connection, flt: dict[str, list[str]]) -> dict[str, int]:
    """残る語数と全体の語数（どちらも、ベクトルのある語彙表の語）。"""
    _, _, index = vectors.load(conn)
    vocab = [r["id"] for r in conn.execute("SELECT id FROM words WHERE origin = 'vocab'") if r["id"] in index]
    keep = matching_ids(conn, flt)
    left = len(vocab) if keep is None else sum(1 for i in vocab if i in keep)
    return {"count": left, "total": len(vocab)}
