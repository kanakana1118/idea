# 出典とライセンス（backend/data/）

## vocab.csv

- 言葉・読み・品詞・英語の意味（`word`・`reading`・`pos`・`gloss`・`jmdict_id`）は、[JMdict](https://www.edrdg.org/jmdict/j_jmdict.html) から取った
  - JMdict は、[Electronic Dictionary Research and Development Group（EDRDG）](https://www.edrdg.org/) の辞書のファイル。[EDRDG のライセンス](https://www.edrdg.org/edrdg/licence.html) に従い、[Creative Commons Attribution-ShareAlike 4.0](https://creativecommons.org/licenses/by-sa/4.0/)（CC BY-SA 4.0）で使っている
  - 使った版: JMdict 2026-11-02（[jmdict-simplified](https://github.com/scriptin/jmdict-simplified) 3.6.2 の JSON）
  - 選び方: `backend/scripts/sample_jmdict.py`（種 20261110）
- 属性の列（`hue` など）は、このリポジトリの2人が付けたもの
- `vocab.csv` は JMdict を元にしているので、全体を CC BY-SA 4.0 で公開する

## そのほか

- アプリのコードのライセンスは、まだ決めていない（`docs/tasks.md`）
- 元のデータ（`backend/data/raw/`）はリポジトリに入れない。使うときは、上のリンクから各自で取る
