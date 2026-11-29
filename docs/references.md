# 見た論文と文書の一覧（属性の推定・ruri のファインチューニング）

- 担当: kanakana1118（2026-11-20〜21）
- 使った md: [finetune-research.md](finetune-research.md)（ruri のファインチューニングの調査）・[attr-eval.md](attr-eval.md)（属性の推定の結果）・[attr-improvement-flow.md](attr-improvement-flow.md)（進め方と、物差しの線）・[ruri-strengths.md](ruri-strengths.md)（ruri の得意な属性分け）
- 「読んだ範囲」は、本文まで読んだか、要旨だけか、ほかの文書の中の引用で知ったか（孫引き）。「本文」は、PDF や HTML から文字を取り出して読んだもの。「採用」は、上の md で根拠に使ったか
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

### ruri の得意な属性分け（2026-11-21。[ruri-strengths.md](ruri-strengths.md)）

| 見たもの | URL | 見た日 | 読んだ範囲 | 何に使ったか | 採用 |
|---|---|---|---|---|---|
| Rubinstein, Levi, Schwartz, Rappoport「How Well Do Distributional Models Capture Different Types of Semantic Knowledge?」（ACL 2015） | https://aclanthology.org/P15-2119/ | 2026-11-21 | 本文 | 「何の仲間か」と色・大きさなどの性質の当てやすさの差（F 値 0.71〜0.78 と 0.31〜0.37） | ○ |
| Lucy, Gauthier「Are Distributional Representations Ready for the Real World? Evaluating Word Vectors for Grounded Perceptual Meaning」（RoboNLP 2017） | https://arxiv.org/abs/1705.11168 | 2026-11-21 | 本文 | 見た目などの知覚の性質が当てにくいこと。性質の一覧の偏り | ○ |
| Sommerauer, Fokkens「Firearms and Tigers are Dangerous, Kitchen Knives and Zebras are Not: Testing whether Word Embeddings Can Tell」（BlackboxNLP 2018） | https://arxiv.org/abs/1809.01375 | 2026-11-21 | 本文（表2。表4 は本文の数と食い違う要約だけで、使っていない） | 色は低く、危険・使い方は高い。成績の高さが知識の証拠とは限らない（反例） | ○ |
| Collell, Moens「Is an Image Worth More than a Thousand Words? On the Fine-Grain Semantic Differences between Visual and Linguistic Representations」（COLING 2016） | https://aclanthology.org/C16-1264/ | 2026-11-21 | 本文 | 言葉が良い性質（百科的・用途）と画像が良い性質（色・形・動き） | ○ |
| Utsumi「A Neurobiologically Motivated Analysis of Distributional Semantic Models」（CogSci 2018。雑誌版 Cognitive Science 44(6), 2020） | https://arxiv.org/abs/1802.01830 | 2026-11-21 | 本文（会議版）。雑誌版は検索結果の要旨だけ | Binder の65個の性質の当てやすさ（社会・認知が高く、知覚・空間・時間が低い。感情は社会・認知より低い） | ○ |
| Chersoni, Santus, Huang, Lenci「Decoding Word Embeddings with Brain-Based Semantic Features」（Computational Linguistics 47(3), 2021） | https://aclanthology.org/2021.cl-3.20/ | 2026-11-21 | 本文（性質ごとの図は文章だけ。図の数は読んでいない） | 同じ性質の写し。五感の中では色・動き・音が当たる。文脈つきモデルでも情報の種類は同じ | ○ |
| Abdou ほか「Can Language Models Encode Perceptual Structure Without Grounding? A Case Study in Color」（CoNLL 2021） | https://arxiv.org/abs/2109.06129 | 2026-11-21 | 本文（表1・表2・暖色と寒色の節） | 色の名前のベクトルと CIELAB の並びの対応 | ○ |
| Buechel, Hahn「Word Emotion Induction for Multiple Languages as a Deep Multi-Task Learning Problem」（NAACL 2018） | https://aclanthology.org/N18-1173/ | 2026-11-21 | 本文（表4・表5） | 快・不快・興奮・支配の当てやすさと、人どうしの一致との比べ | ○ |
| Muennighoff ほか「MTEB: Massive Text Embedding Benchmark」（EACL 2023） | https://arxiv.org/abs/2210.07316 | 2026-11-21 | 本文のうち課題の説明と結論 | クラスタリングは k-means と V-measure。どれか1つの方法が全課題で一番にはならない | ○ |
| Ranjan「One Word Is Not Enough: Simple Prompts Improve Word Embeddings」（arXiv 2512.06744, 2025） | https://arxiv.org/abs/2512.06744 | 2026-11-21 | 本文 | 語1語を文の埋め込みモデルに入れたときの癖（英語のモデルのみ。査読の有無は分からない） | ○ |
| JMTEB（GitHub）と、そのデータセットカード | https://github.com/sbintuitions/JMTEB ・ https://huggingface.co/datasets/sbintuitions/JMTEB | 2026-11-21 | 本文 | 分類7個・クラスタリング3個の中身（話題・感情・意図・星の数） | ○ |
| Ruri の論文の §2・表1・表8（学習データの組） | https://arxiv.org/html/2409.07737v1 | 2026-11-21 | §2・表1・表8は本文。結果の節（§4.2 以降）は要約 | 学習データの組の種類（題と本文・質問と文書・含意） | ○ |
| 長谷川ほか（英語の McRae で未知の概念の属性を推定。言語処理学会 2018 P11-1） | https://anlp.jp/proceedings/annual_meeting/2018/pdf_dir/P11-1.pdf | 2026-11-21 | 検索結果の要約だけ | 日本語で近い研究を探した結果の1つ。題の正確な表記は未確認 | × |
| 浅原ほか（語の具象性などの評定データ。言語処理学会 2026 Q1-1） | https://www.anlp.jp/proceedings/annual_meeting/2026/pdf_dir/Q1-1.pdf | 2026-11-21 | 検索結果の要約だけ | 日本語の評定データの例。題と著者の表記は未確認 | × |

### 凍結埋め込みの上の判定役（2026-11-29。[specs/020-attr-methods.md](specs/020-attr-methods.md)）

- 元は kanakana1118 のサーベイ（「凍結埋め込み上の個人カテゴリ・属性外挿手法 論文サーベイ」、2026-11-29 時点、32本＋境界8本）。PDF はリポジトリに入れない
- Claude はこの回では本文を読んでいない（読んだ範囲は「サーベイの要約」）。020 で手法を作るときに、本文を読んで、ここを直す
- 論文の一覧（題・URL）は、020 の仕様書の「出典」にある。020 で試すと決めたのは、[2][4][7][10][11][12][13][16][21][31]（[1][5][8][14] は今の方法と同じ）。余裕があれば [18][26]。境界の SetFit は、ruri 固定で届かないときだけ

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
10. Rubinstein, Levi, Schwartz, Rappoport. How Well Do Distributional Models Capture Different Types of Semantic Knowledge? ACL 2015, pp. 726–730。https://aclanthology.org/P15-2119/
11. Lucy, Gauthier. Are Distributional Representations Ready for the Real World? Evaluating Word Vectors for Grounded Perceptual Meaning. RoboNLP 2017。https://arxiv.org/abs/1705.11168
12. Sommerauer, Fokkens. Firearms and Tigers are Dangerous, Kitchen Knives and Zebras are Not: Testing whether Word Embeddings Can Tell. BlackboxNLP 2018。https://arxiv.org/abs/1809.01375
13. Collell, Moens. Is an Image Worth More than a Thousand Words? On the Fine-Grain Semantic Differences between Visual and Linguistic Representations. COLING 2016, pp. 2807–2817。https://aclanthology.org/C16-1264/
14. Utsumi. A Neurobiologically Motivated Analysis of Distributional Semantic Models. CogSci 2018（arXiv 1802.01830）。https://arxiv.org/abs/1802.01830
15. Chersoni, Santus, Huang, Lenci. Decoding Word Embeddings with Brain-Based Semantic Features. Computational Linguistics 47(3), 663–698, 2021。https://aclanthology.org/2021.cl-3.20/
16. Abdou, Kulmizev, Hershcovich, Frank, Pavlick, Søgaard. Can Language Models Encode Perceptual Structure Without Grounding? A Case Study in Color. CoNLL 2021, pp. 109–132。https://arxiv.org/abs/2109.06129
17. Buechel, Hahn. Word Emotion Induction for Multiple Languages as a Deep Multi-Task Learning Problem. NAACL 2018, pp. 1907–1918。https://aclanthology.org/N18-1173/
18. Muennighoff, Tazi, Magne, Reimers. MTEB: Massive Text Embedding Benchmark. EACL 2023。https://arxiv.org/abs/2210.07316
19. Ranjan. One Word Is Not Enough: Simple Prompts Improve Word Embeddings. arXiv 2512.06744, 2025（査読の有無は不明）。https://arxiv.org/abs/2512.06744
