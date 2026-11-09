"""JMdict から、属性付け用の言葉を無作為に選んで vocab.csv を作る。

元のデータ（配らない。各自で取る）:
  https://github.com/scriptin/jmdict-simplified/releases の jmdict-eng-*.json.zip を
  backend/data/raw/ に置く。JMdict は EDRDG の CC BY-SA 4.0（backend/data/NOTICE.md）。

動かし方:
  cd backend && uv run python scripts/sample_jmdict.py --seed 20261110

同じ元のデータと同じ種（--seed）なら、同じ言葉が選ばれる。
"""

import argparse
import csv
import json
import random
import re
import zipfile
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
RAW_DIR = BACKEND_DIR / "data" / "raw"
OUT_PATH = BACKEND_DIR / "data" / "vocab.csv"

# 1つ目の意味の品詞に、どれかが入っていれば候補にする
KEEP_POS = {"n", "adj-i", "adj-na", "v1", "vk", "vz"}
KEEP_POS_PREFIX = ("v5",)
# どれかが入っていたら除く（言い回し・助詞・接頭辞・接尾辞・代名詞・数え方・古い活用など）
DROP_POS = {
    "exp", "prt", "conj", "int", "pn", "pref", "suf", "n-suf", "n-pref", "ctr", "num",
    "aux", "aux-v", "aux-adj", "cop", "unc", "adj-pn", "adj-ku", "adj-shiku", "adj-nari",
}
DROP_POS_PREFIX = ("v2", "v4")
# どれかの意味に付いていたら除く（古い・使われない・俗語・下品・固有名詞・慣用句など）
DROP_MISC = {
    "arch", "obs", "dated", "rare", "hist", "sl", "net-sl", "m-sl", "vulg", "derog", "sens",
    "organization", "company", "product", "work", "person", "place", "surname", "given",
    "fem-name", "masc-name", "group", "ev", "char", "serv", "ship", "station", "creat",
    "dei", "doc", "fict", "leg", "myth", "obj", "oth", "relig", "unclass", "abbr", "id",
    "proverb", "yoji", "quote", "chn", "tsug",
}
# 珍しい書き方の印
RARE_KANJI_TAGS = {"sK", "rK", "iK", "oK", "io"}
RARE_KANA_TAGS = {"sk", "ok", "ik", "rk"}
# 英字・数字（半角・全角）・「〜」「…」「・」・空白が入る言葉は除く
BAD_CHARS = re.compile(r"[A-Za-zＡ-Ｚａ-ｚ0-9０-９〜～…・\s]")

LABEL_COLUMNS = [
    "hue", "lightness", "season", "hot_cold", "wet_dry", "senses", "emotions", "category",
    "note", "added",
]
COLUMNS = ["word", "reading", "pos", "common", "gloss", "jmdict_id", *LABEL_COLUMNS]


def pos_ok(pos: list[str]) -> bool:
    if any(p in DROP_POS or p.startswith(DROP_POS_PREFIX) for p in pos):
        return False
    return any(p in KEEP_POS or p.startswith(KEEP_POS_PREFIX) for p in pos)


def pick_form(entry: dict) -> tuple[str, str, bool] | None:
    """代表の書き方・読み・よく使う語か。使えなければ None。"""
    kana = [k for k in entry["kana"] if not set(k["tags"]) & RARE_KANA_TAGS]
    if not kana:
        return None
    reading = kana[0]["text"]
    kanji = [k for k in entry["kanji"] if not set(k["tags"]) & RARE_KANJI_TAGS]
    usually_kana = "uk" in entry["sense"][0]["misc"]
    if kanji and not usually_kana:
        form = kanji[0]
    else:
        form = kana[0]
    return form["text"], reading, bool(form["common"])


def candidates(words: list[dict]) -> list[dict]:
    seen: set[str] = set()
    rows = []
    for entry in words:
        first = entry["sense"][0]
        if not pos_ok(first["partOfSpeech"]):
            continue
        if any(set(s["misc"]) & DROP_MISC for s in entry["sense"]):
            continue
        picked = pick_form(entry)
        if picked is None:
            continue
        text, reading, common = picked
        if BAD_CHARS.search(text) or text in seen:
            continue
        seen.add(text)
        gloss = "; ".join(g["text"] for g in first["gloss"][:3])
        rows.append({
            "word": text,
            "reading": reading,
            "pos": "|".join(first["partOfSpeech"]),
            "common": "1" if common else "0",
            "gloss": gloss,
            "jmdict_id": entry["id"],
        })
    return rows


def find_zip() -> Path:
    found = sorted(RAW_DIR.glob("jmdict-eng-*.json.zip"))
    if not found:
        raise SystemExit(f"元のデータが無い: {RAW_DIR} に jmdict-eng-*.json.zip を置く")
    return found[-1]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--seed", type=int, default=20261110)
    parser.add_argument("--common", type=int, default=150, help="よく使う語から選ぶ数")
    parser.add_argument("--other", type=int, default=50, help="それ以外から選ぶ数")
    parser.add_argument("--zip", type=Path, default=None)
    parser.add_argument("--out", type=Path, default=OUT_PATH)
    args = parser.parse_args()

    zip_path = args.zip or find_zip()
    with zipfile.ZipFile(zip_path) as z:
        data = json.loads(z.read(z.namelist()[0]).decode("utf-8"))

    rows = candidates(data["words"])
    common = [r for r in rows if r["common"] == "1"]
    other = [r for r in rows if r["common"] == "0"]

    rng = random.Random(args.seed)
    chosen = rng.sample(common, args.common) + rng.sample(other, args.other)

    with args.out.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=COLUMNS, lineterminator="\n")
        writer.writeheader()
        for row in chosen:
            writer.writerow({**row, **{c: "" for c in LABEL_COLUMNS}})

    print(f"元のデータ: {zip_path.name}（JMdict {data['dictDate']}、{len(data['words'])} 項目）")
    print(f"整えた後: {len(rows)} 語（よく使う語 {len(common)}・それ以外 {len(other)}）")
    print(f"選んだ: {len(chosen)} 語（よく使う語 {args.common}・それ以外 {args.other}、種 {args.seed}）")
    print(f"書き出した: {args.out}")


if __name__ == "__main__":
    main()
