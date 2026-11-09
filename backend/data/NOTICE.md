# 出典とライセンス（backend/data/）

## vocab.csv

- 言葉・読み・品詞・英語の意味（`word`・`reading`・`pos`・`gloss`・`jmdict_id`）は、[JMdict](https://www.edrdg.org/jmdict/j_jmdict.html) から取った
  - JMdict は、[Electronic Dictionary Research and Development Group（EDRDG）](https://www.edrdg.org/) の辞書のファイル。[EDRDG のライセンス](https://www.edrdg.org/edrdg/licence.html) に従い、[Creative Commons Attribution-ShareAlike 4.0](https://creativecommons.org/licenses/by-sa/4.0/)（CC BY-SA 4.0）で使っている
  - 使った版: JMdict 2026-11-02（[jmdict-simplified](https://github.com/scriptin/jmdict-simplified) 3.6.2 の JSON）
  - 選び方: `backend/scripts/sample_jmdict.py`（種 20261110）
- 属性の列（`hue` など）は、このリポジトリの2人が付けたもの
- `vocab.csv` は JMdict を元にしているので、全体を CC BY-SA 4.0 で公開する（継承＝ShareAlike の条件）
  - 足した属性の列も同じファイルに入るので、CC BY-SA 4.0 になる
  - `vocab.csv` に、CC BY-SA 4.0 より厳しい条件（商用禁止など）を付け足さない

### JMdict から変えた点

- 一部の語だけを選んだ（名詞・形容詞・動詞にしぼり、古い語・俗語・固有名詞などの印が付いた語を除いて、無作為に選んだ。くわしくはスクリプト）
- 1項目につき、代表の書き方を1つにした（珍しい書き方を除き、ふつうはかなで書く語はかなにした）
- 英語の意味は、1つ目の意味の3つまでにした。品詞は、1つ目の意味のものだけにした
- 属性を付ける列（`hue` など）を足した

## そのほか

- アプリのコードは、語彙表を読み込むだけの別のもの（JMdict の翻案物ではない）なので、ライセンスは別に決めてよい（まだ決めていない。`docs/tasks.md`）。決めるときは、リポジトリ全体の LICENSE に「`backend/data/vocab.csv` は CC BY-SA 4.0 で、対象外」と書く
- DB（`idea.db`）とベクトルは各自のPCで作り、配らない
- 元のデータ（`backend/data/raw/`）はリポジトリに入れない。使うときは、上のリンクから各自で取る
