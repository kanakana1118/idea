"""JMdict の「よく使う語」を全部、vocab_common.csv に書き出す。

元のデータ（配らない。各自で取る）と整え方は sample_jmdict.py と同じ
（backend/data/raw/ の jmdict-eng-*.json.zip。JMdict は EDRDG の CC BY-SA 4.0。backend/data/NOTICE.md）。
無作為には選ばない。同じ元のデータなら、何度作っても同じファイルになる。

動かし方:
  cd backend && uv run python scripts/build_common_vocab.py

注意: vocab.csv（200語。人が属性を付けた）は作り直さない。sample_jmdict.py を動かすと、属性が消える。
"""

import argparse
import csv
import json
import zipfile
from pathlib import Path

from sample_jmdict import BACKEND_DIR, candidates, find_zip

OUT_PATH = BACKEND_DIR / "data" / "vocab_common.csv"
COLUMNS = ["word", "reading", "pos", "common", "gloss", "jmdict_id"]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--zip", type=Path, default=None)
    parser.add_argument("--out", type=Path, default=OUT_PATH)
    args = parser.parse_args()

    zip_path = args.zip or find_zip()
    with zipfile.ZipFile(zip_path) as z:
        data = json.loads(z.read(z.namelist()[0]).decode("utf-8"))

    rows = [r for r in candidates(data["words"]) if r["common"] == "1"]

    with args.out.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=COLUMNS, lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)

    print(f"元のデータ: {zip_path.name}（JMdict {data['dictDate']}、{len(data['words'])} 項目）")
    print(f"書き出した: {args.out}（よく使う語 {len(rows)} 語）")


if __name__ == "__main__":
    main()
