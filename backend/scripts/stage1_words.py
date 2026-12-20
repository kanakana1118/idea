"""段1（追加で属性を付ける語）の一覧を作る。手引きは docs/labeling-stage1.md。

- 段1a: 今の vocab.csv に無い語を、JMdict から無作為に（よく使う語 112・それ以外 38）
- 段1b-カテゴリ: 無作為に（60・20）＋ ねらった語（--picks の「1b-カテゴリ」）
- 段1b-季節・段1b-味覚: ねらった語だけ（--picks）
- 付け直し（任意）: 今の200語から40語。前の値は入れない

--picks は「stage,word」の CSV（Claude が選んだ語）。JMdict の中（整え方は sample_jmdict.py と同じ）で
引いて、読み・品詞・英語の意味・番号を埋める。見つからない語は、名前を出して飛ばす。

動かし方:
  cd backend && uv run python scripts/stage1_words.py --picks <picks.csv>

2026-11-29 に、020 で stage1.csv を vocab.csv の末尾にまとめ、stage1.csv は消した（動かし直さない。
vocab.csv に付けた属性は、人が付けたものなので、ここから作り直すと失われる）。

同じ元のデータ・種・picks なら、同じ語が選ばれる。stage1.csv は人が直すファイルなので、
すでにあれば止まる（--force で上書き。付けた値が消えるので注意）。
"""

import argparse
import csv
import json
import random
import sys
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from sample_jmdict import COLUMNS as BASE_COLUMNS  # noqa: E402
from sample_jmdict import candidates, find_zip  # noqa: E402

BACKEND_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BACKEND_DIR / "data"
VOCAB_PATH = DATA_DIR / "vocab.csv"
OUT_PATH = DATA_DIR / "stage1.csv"
RELABEL_PATH = DATA_DIR / "relabel40.csv"

STAGES = ["1a", "1b-カテゴリ", "1b-季節", "1b-味覚"]
# 段ごとの無作為の数（よく使う語・それ以外）
RANDOM_COUNTS = {"1a": (112, 38), "1b-カテゴリ": (60, 20)}
RELABEL_COUNT = 40
RELABEL_KEEP = ["word", "reading", "pos", "gloss"]


def read_csv(path: Path) -> list[dict[str, str]]:
    with path.open(encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def write_csv(path: Path, columns: list[str], rows: list[dict[str, str]]) -> None:
    with path.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=columns, lineterminator="\n")
        writer.writeheader()
        for row in rows:
            writer.writerow({c: row.get(c, "") for c in columns})


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--seed", type=int, default=20261122)
    parser.add_argument("--picks", type=Path, required=True, help="stage,word の CSV")
    parser.add_argument("--zip", type=Path, default=None)
    parser.add_argument("--force", action="store_true", help="stage1.csv・relabel40.csv を上書きする")
    args = parser.parse_args()

    for path in (OUT_PATH, RELABEL_PATH):
        if path.exists() and not args.force:
            raise SystemExit(f"{path.name} がもうある（人が付けた値が消えるので止めた。上書きは --force）")

    vocab = read_csv(VOCAB_PATH)
    vocab_columns = list(vocab[0].keys())
    columns = ["stage", *vocab_columns]
    taken = {r["word"] for r in vocab}

    zip_path = args.zip or find_zip()
    with zipfile.ZipFile(zip_path) as z:
        data = json.loads(z.read(z.namelist()[0]).decode("utf-8"))
    rows = candidates(data["words"])
    by_word = {r["word"]: r for r in rows}

    out: list[dict[str, str]] = []
    missing: list[str] = []
    for pick in read_csv(args.picks):
        stage, word = pick["stage"].strip(), pick["word"].strip()
        if stage not in STAGES:
            raise SystemExit(f"知らない段: {stage}（{word}）")
        if word in taken:
            missing.append(f"{word}（もうある）")
            continue
        if word not in by_word:
            missing.append(word)
            continue
        taken.add(word)
        out.append({"stage": stage, **by_word[word]})

    rng = random.Random(args.seed)
    for stage, (n_common, n_other) in RANDOM_COUNTS.items():
        common = [r for r in rows if r["common"] == "1" and r["word"] not in taken]
        other = [r for r in rows if r["common"] == "0" and r["word"] not in taken]
        chosen = rng.sample(common, n_common) + rng.sample(other, n_other)
        taken.update(r["word"] for r in chosen)
        out.extend({"stage": stage, **r} for r in chosen)

    out.sort(key=lambda r: STAGES.index(r["stage"]))  # 段の順。段の中は入れた順のまま
    write_csv(OUT_PATH, columns, out)

    relabel = random.Random(args.seed).sample(vocab, RELABEL_COUNT)
    label_columns = [c for c in vocab_columns if c not in BASE_COLUMNS[:6]]
    write_csv(RELABEL_PATH, RELABEL_KEEP + label_columns, [{c: r[c] for c in RELABEL_KEEP} for r in relabel])

    print(f"元のデータ: {zip_path.name}（JMdict {data['dictDate']}）・種 {args.seed}")
    for stage in STAGES:
        n = sum(r["stage"] == stage for r in out)
        print(f"  {stage}: {n} 語")
    if missing:
        print(f"見つからず飛ばした: {len(missing)} 語: {'、'.join(missing)}")
    print(f"書き出した: {OUT_PATH.name}（{len(out)} 語）・{RELABEL_PATH.name}（{RELABEL_COUNT} 語）")


if __name__ == "__main__":
    main()
