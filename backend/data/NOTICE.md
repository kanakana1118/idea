# 出典とライセンス（backend/data/）

## vocab_common.csv・vocab.csv

どちらも JMdict を元にした語彙表。`vocab_common.csv` は、よく使う語の印が付いた語を全部（19,167語）。`vocab.csv` は、無作為に選んだ200語に、人が属性を付けるファイル（150語は、よく使う語でもある）。アプリは両方を読み、同じ言葉は1つにまとめる。

> This package uses the JMdict/EDICT dictionary files. These files are the property of the [Electronic Dictionary Research and Development Group](https://www.edrdg.org/), and are used in conformance with the Group's [licence](https://www.edrdg.org/edrdg/licence.html).
>
> （このリポジトリは、JMdict/EDICT の辞書のファイルを使っている。これらのファイルは電子辞書研究開発グループ（EDRDG）のもので、同グループのライセンスに従って使っている）

- 言葉・読み・品詞・英語の意味（`word`・`reading`・`pos`・`gloss`・`jmdict_id`）は、[JMdict](https://www.edrdg.org/wiki/index.php/JMdict-EDICT_Dictionary_Project) から取った
  - 著作権: James William Breen と The Electronic Dictionary Research and Development Group（EDRDG）
  - ライセンス: [EDRDG のライセンス](https://www.edrdg.org/edrdg/licence.html) に従い、[Creative Commons Attribution-ShareAlike 4.0 International](https://creativecommons.org/licenses/by-sa/4.0/)（CC BY-SA 4.0）で使っている
  - 使った版: JMdict 2026-11-02 の英語版（[jmdict-simplified](https://github.com/scriptin/jmdict-simplified) 3.6.2 の `jmdict-eng`。JSON の形にしただけのもの）。英語以外の訳は別の著作権なので使っていない
  - 選び方（`vocab_common.csv`）: 整えた後の語のうち、よく使う語の印（`common`）が付いた全部。`backend/scripts/build_common_vocab.py`（整え方は `sample_jmdict.py` と同じ）
  - 選び方（`vocab.csv`）: `backend/scripts/sample_jmdict.py`（種 20261110）
  - `stage1_drafts.csv`・`relabel40.csv`（追加で属性を付ける語の下書きと、付け直しの表）も同じ JMdict の語で、同じ扱い（CC BY-SA 4.0）。段1の317語（もとは `stage1.csv`）は、2026-11-29 に `vocab.csv` の末尾にまとめた（`stage1.csv` は消した）ので、`vocab.csv` と同じ扱い。選び方は `backend/scripts/stage1_words.py`（種 20261122。整え方は `sample_jmdict.py` と同じ）。属性の下書きは Claude（AI）が付けたもの
  - `category_drafts.csv`・`field_drafts.csv`（カテゴリと分野の分け方の案の下書き）も、`vocab.csv` の200語を並べた表なので、同じ扱い（CC BY-SA 4.0）。案の値は Claude（AI）の下書き
- 属性の列（`hue` など。`vocab.csv` だけにある）は、このリポジトリの2人が付けたもの。JMdict から取った部分の著作権は主張しない
- `vocab_common.csv`・`vocab.csv` は JMdict を元にしているので、全体を [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) で公開する（継承＝ShareAlike の条件）
  - 足した属性の列も同じファイルに入るので、CC BY-SA 4.0 になる
  - どちらにも、CC BY-SA 4.0 より厳しい条件（商用禁止など）を付け足さない

### JMdict から変えた点

- 一部の語だけを選んだ（名詞・形容詞・動詞にしぼり、古い語・俗語・固有名詞などの印が付いた語を除いた。`vocab_common.csv` はその中のよく使う語の全部、`vocab.csv` は無作為の200語。くわしくはスクリプト）
- 1項目につき、代表の書き方を1つにした（珍しい書き方を除き、ふつうはかなで書く語はかなにした）
- 英語の意味は、1つ目の意味の3つまでにした。品詞は、1つ目の意味のものだけにした
- 属性を付ける列（`hue` など）を足した

### 無保証

- JMdict は、正確さや特定の使い道への適合について、何の保証もなく提供されている（EDRDG のライセンスの第5条）。両方の語彙表も同じく、保証なしで提供する（CC BY-SA 4.0 の第5条）
- EDRDG は、このリポジトリやアプリを支持したり、関わったりしているわけではない

### 更新

- EDRDG のライセンス（第4条）は、JMdict のデータを使うソフトに、最新版へ定期的に更新する手順を求めている
- 手順: 新しい `jmdict-eng-*.json.zip` を `backend/data/raw/` に置き、`build_common_vocab.py` を動かし直す（一番新しいファイルが使われる）。語彙表が変わったら、DB を作り直す（`docs/setup.md` の「DB の作り直し」）
- `vocab.csv` は人が属性を付けたので、`sample_jmdict.py` は動かし直さない（上書きで属性が消える）。JMdict が更新されても、200語はそのまま使う
- 全部の語（約17万語）にしたら、更新の頻度を決めて定期的に更新する（`docs/tasks.md`）

## ライセンスの写し（`licenses/`）

EDRDG のライセンスの第3条（ソフトウェアには、ライセンスのファイルのコピーを入れる）に合わせて置いている。2026-11-10 に取ってきた原文のまま。

| ファイル | 元 |
|---|---|
| [licenses/CC-BY-SA-4.0.txt](licenses/CC-BY-SA-4.0.txt) | https://creativecommons.org/licenses/by-sa/4.0/legalcode.txt |
| [licenses/EDRDG-licence.html](licenses/EDRDG-licence.html) | https://www.edrdg.org/edrdg/licence.html |

## 外に見せるとき

- ポートフォリオなど、画面のスクショや説明を外に出すときも、「言葉のデータに JMdict（EDRDG、CC BY-SA 4.0）を使った」と書く（EDRDG のライセンスの第3条。広報の資料での表示）
- アプリをサーバーに置いて公開するなら、言葉を出す画面ごとに出典を出す必要がある（今は各自のPCで動かすだけなので、要らない）

## そのほか

- アプリのコードは、語彙表を読み込むだけの別のもの（JMdict の翻案物ではない）なので、ライセンスは別に決めてよい。アプリには、ほかの人の再利用を許すライセンスを付けないと決めた（2026-12-20。`docs/decisions.md` の「0.」）。リポジトリ全体の LICENSE は置かず、README の「公開について」に、「`backend/data/` の語彙表は CC BY-SA 4.0 で、対象外」と書く
- DB（`idea.db`）とベクトルは各自のPCで作り、配らない
- 元のデータ（`backend/data/raw/`）はリポジトリに入れない。使うときは、上のリンクから各自で取る
