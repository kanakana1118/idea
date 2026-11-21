# 見た論文と文書の一覧（属性の推定・ruri のファインチューニング）

- 担当: kanakana1118（2026-11-20〜21）
- 使った md: [finetune-research.md](finetune-research.md)（ruri のファインチューニングの調査）・[attr-eval.md](attr-eval.md)（属性の推定の結果）・[attr-improvement-flow.md](attr-improvement-flow.md)（進め方と、物差しの線）
- 「読んだ範囲」は、本文まで読んだか、要旨だけか、ほかの文書の中の引用で知ったか（孫引き）。「採用」は、上の md で根拠に使ったか
- PDF は、リポジトリに入れない（リポジトリは Public にする予定で、論文の PDF は再配布できないものが多いため）。URL から取る

## 項目ごとの一覧

### ruri-v3 そのもの

| 見たもの | URL | 見た日 | 読んだ範囲 | 何に使ったか | 採用 |
|---|---|---|---|---|---|
| ruri-v3-310m のモデルカード | https://huggingface.co/cl-nagoya/ruri-v3-310m | 2026-11-20 | 全部 | ライセンス・大きさ・前置き・元のモデル | ○ |
| ruri-v3-310m の config.json | https://huggingface.co/cl-nagoya/ruri-v3-310m/blob/main/config.json | 2026-11-20 | 全部 | 層の数・次元・長さ | ○ |
| ruri-v3-310m のファイルの一覧 | https://huggingface.co/cl-nagoya/ruri-v3-310m/tree/main | 2026-11-20 | 全部 | ファイルの大きさ（約1.26GB） | ○ |
| Tsukagoshi, Sasano「Ruri: Japanese General Text Embeddings」（論文） | https://arxiv.org/abs/2409.07737 | 2026-11-20 | 本文の前半（後半は要約） | 学習データ（検索・質問応答・含意の組）。ruri の近さが何を測るか | ○ |
| 同じ論文の雑誌版（自然言語処理 33巻2号） | https://www.jstage.jst.go.jp/article/jnlp/33/2/33_591/_article/-char/en | 2026-11-20 | 書誌だけ | 論文の掲載先 | ○ |

### ファインチューニングのやり方

| 見たもの | URL | 見た日 | 読んだ範囲 | 何に使ったか | 採用 |
|---|---|---|---|---|---|
| sentence-transformers の文書: 学習の概要 | https://sbert.net/docs/sentence_transformer/training_overview.html | 2026-11-20 | 前半（後半は要約） | 学習に要るライブラリ（datasets） | ○ |
| sentence-transformers の文書: 損失の一覧 | https://sbert.net/docs/sentence_transformer/loss_overview.html | 2026-11-20 | 前半（後半は要約） | 属性の種類ごとの損失の候補 | ○ |
| sentence-transformers の文書: PEFT（LoRA）の例 | https://sbert.net/examples/sentence_transformer/training/peft/README.html | 2026-11-20 | 前半（後半は要約） | LoRA の差分の大きさ（9.44MB）・質・切り替え | ○ |
| sentence-transformers の文書: PEFT のページ | https://sbert.net/docs/sentence_transformer/training/peft.html | 2026-11-20 | 開けなかった（404） | — | × |

### 少ないラベルでの学習

| 見たもの | URL | 見た日 | 読んだ範囲 | 何に使ったか | 採用 |
|---|---|---|---|---|---|
| Tunstall ほか「Efficient Few-Shot Learning Without Prompts」（SetFit の論文） | https://arxiv.org/abs/2209.11055 | 2026-11-20 | 要旨と検索結果の要約 | 少ないラベルから組を作って学ぶ方法 | ○ |
| SetFit の GitHub | https://github.com/huggingface/setfit | 2026-11-20 | README | 判定役の付け方・入れ方 | ○ |
| SetFit の文書: 複数ラベル | https://huggingface.co/docs/setfit/how_to/multilabel | 2026-11-20 | 検索結果の要約 | 複数選ぶ属性（one-vs-rest） | ○ |

### 色と文章のモデル

| 見たもの | URL | 見た日 | 読んだ範囲 | 何に使ったか | 採用 |
|---|---|---|---|---|---|
| Paik ほか「The World of an Octopus: How Reporting Bias Influences a Language Model's Perception of Color」（EMNLP 2021） | https://aclanthology.org/2021.emnlp-main.63 | 2026-11-20 | 要旨と検索結果の要約 | 文章だけのモデルの色の知識が偏る理由 | ○ |

### 一致の度合いの目安（使い物になる線）

| 見たもの | URL | 見た日 | 読んだ範囲 | 何に使ったか | 採用 |
|---|---|---|---|---|---|
| Artstein, Poesio「Inter-Coder Agreement for Computational Linguistics」（Computational Linguistics 34(4), 2008） | https://aclanthology.org/J08-4004/ （本文の PDF は https://www.cl.cam.ac.uk/teaching/1516/R216/Artstein.pdf ） | 2026-11-21 | 本文（一致の線を論じた節） | κ の線（Landis & Koch・Krippendorff）、相関は 0.4 を超えればおおむね十分 | ○ |
| Landis, Koch「The measurement of observer agreement for categorical data」（Biometrics 33, 1977） | https://pubmed.ncbi.nlm.nih.gov/843571/ | 2026-11-21 | 孫引き（Artstein & Poesio の図1） | κ 0.41〜0.60「中くらい」・0.61〜0.80「かなり」 | ○ |
| Krippendorff「Content Analysis」（本。1980・2004） | （URL なし） | 2026-11-21 | 孫引き（Artstein & Poesio の本文） | 0.8 以上で信頼できる・0.67〜0.8 は仮の結論まで | ○ |
| Koo, Li「A Guideline of Selecting and Reporting Intraclass Correlation Coefficients for Reliability Research」（2016） | https://pmc.ncbi.nlm.nih.gov/articles/4913118 | 2026-11-21 | 検索結果の要約 | ICC（数どうしの一致の度合い）の目安。ICC は使わないことにした | × |
| scikit-learn の文書: 評価の数（balanced accuracy・Cohen's kappa） | https://scikit-learn.org/stable/modules/model_evaluation.html | 2026-11-21 | 該当の節の要約 | 値ごとの正解率の平均の偶然の値（1／値の数）、κ の読み方 | ○ |
| Brodersen ほか「The balanced accuracy and its posterior distribution」（ICPR 2010） | （開けなかった） | 2026-11-21 | 読めなかった | — | × |

### ベクトルの性質

| 見たもの | URL | 見た日 | 読んだ範囲 | 何に使ったか | 採用 |
|---|---|---|---|---|---|
| Ethayarajh「How Contextual are Contextualized Word Representations?」（EMNLP 2019） | https://aclanthology.org/D19-1006/ | 2026-11-21 | 要旨と検索結果の要約 | ベクトルが狭い向きに集まり、cos が全体に高くなる（A・B の cos の絶対値に意味が無い理由） | ○ |

### プローブ（ベクトルの上の判定役）

| 見たもの | URL | 見た日 | 読んだ範囲 | 何に使ったか | 採用 |
|---|---|---|---|---|---|
| Hewitt, Liang「Designing and Interpreting Probes with Control Tasks」（EMNLP 2019） | https://aclanthology.org/D19-1275/ | 2026-11-21 | 要旨と検索結果の要約 | 線形プローブの「選択性」（でたらめな正解で学んだときとの差） | ○ |

### 数の属性の推定

| 見たもの | URL | 見た日 | 読んだ範囲 | 何に使ったか | 採用 |
|---|---|---|---|---|---|
| Grand ほか「Semantic projection recovers rich human knowledge of multiple object features from word embeddings」（Nature Human Behaviour 6, 2022） | https://arxiv.org/abs/1802.01241 （雑誌版 https://pmc.ncbi.nlm.nih.gov/articles/PMC10349641/ は開けなかった） | 2026-11-21 | 本文（arXiv 版の結果の節） | 両端の差の向きに写す方法・人の評定との相関の中央値 0.47・人どうしの一致 0.76・片方の端だけだと 0.18・0 | ○ |
| Hollis ほか「Extrapolating human judgments from skip-gram vector representations of word meaning」（2017） | （開けなかった） | 2026-11-21 | 読めなかった | — | × |

## 採用した論文の一覧

上の md で根拠に使った論文だけ（文書・モデルカードは除く）。

1. Tsukagoshi, Sasano. Ruri: Japanese General Text Embeddings. arXiv 2409.07737, 2024（自然言語処理 33巻2号）。https://arxiv.org/abs/2409.07737
2. Tunstall ほか. Efficient Few-Shot Learning Without Prompts. arXiv 2209.11055, 2022。https://arxiv.org/abs/2209.11055
3. Paik, Aroca-Ouellette, Roncone, Kann. The World of an Octopus: How Reporting Bias Influences a Language Model's Perception of Color. EMNLP 2021。https://aclanthology.org/2021.emnlp-main.63
4. Artstein, Poesio. Inter-Coder Agreement for Computational Linguistics. Computational Linguistics 34(4), 2008。https://aclanthology.org/J08-4004/
5. Landis, Koch. The measurement of observer agreement for categorical data. Biometrics 33, 1977（4 からの孫引き）。https://pubmed.ncbi.nlm.nih.gov/843571/
6. Krippendorff. Content Analysis（本。4 からの孫引き）
7. Ethayarajh. How Contextual are Contextualized Word Representations? EMNLP 2019。https://aclanthology.org/D19-1006/
8. Hewitt, Liang. Designing and Interpreting Probes with Control Tasks. EMNLP 2019。https://aclanthology.org/D19-1275/
9. Grand, Blank, Pereira, Fedorenko. Semantic projection recovers rich human knowledge of multiple object features from word embeddings. Nature Human Behaviour 6, 2022。https://arxiv.org/abs/1802.01241
