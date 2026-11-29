# 020 属性の推定の手法を比べて、全部の語に付ける方法を決める

- 担当: kanakana1118
- ブランチ（実装のとき）: `feat/020-attr-methods`
- 計画: [docs/plan/20261129-1224_attr-methods-spec.md](../plan/20261129-1224_attr-methods-spec.md)（この仕様書を書いた回）
- 何をするか: 正解の付いた517語（200語＋段1の317語）を使い、ruri のベクトルの上の判定役の手法を、論文の手法も足して比べる。属性ごとに一番よい方法を決め、DB の全部の語（約1.9万語）に属性を振る
- 作らないもの: DB・API・画面の変更（振った属性を DB の `word_attrs` に入れるかは、この仕様書の外。018 絞り込みの前に2人で決める）、新しいライブラリ（numpy だけで作る。段6 の SetFit のときに改めて決める）
- 今までの結果と使い方: [attr-eval.md](../attr-eval.md)。進め方の図と線: [attr-improvement-flow.md](../attr-improvement-flow.md)

## 決まっていること（2026-11-29）

- **正解は、200語と段1の317語を同じ扱いにする**（学習にも答え合わせにも使う）
- **まず ruri 固定**（ruri は学習し直さない）の手法で比べる。どうしても線に届かない属性があるときだけ、SetFit（ruri を少し学習し直す方法）を入れる（段6）

## 1. 使う正解

- `backend/data/stage1.csv` を `backend/data/vocab.csv` の末尾に足す（`stage` の列は落とす。列の順番は `vocab.csv` のまま）。足したあと、`stage1.csv` は消す（DB が読むのは `vocab.csv` だけなので、正解の元を1つにする）。段1の語かどうかは、残す `stage1_drafts.csv` で分かる
- 足したら、各自の PC で `rm` せずに `uv run python -m app.seed` をやり直す（語を足すだけなので、作り直しと同じ中身になる。作りかけの網・完成品は残る。新しい語のベクトルを作るので、embedder を起動しておく。README の「DB の作り直し」）
- 属性ごとの、正解の付いた語の数（2026-11-29 に数えた。段1b の語は、その列だけ付いている）

| 属性 | 語の数 | 値ごとの数（少ない値） |
|---|---|---|
| 色相 | 350 | 黄赤 55・赤 52・青 44・黄 42・青紫 41・青緑 26・黄緑 25・赤紫 23・紫 18・**無彩色 13・緑 11** |
| 季節 | 410 | 季節なし 304・春 30・秋 29・夏 26・冬 21 |
| カテゴリ | 449 | 行動 100・もの 92・概念 60・性質 45・人 35・場所 34・現象 33・生物 28・時間 22 |
| 五感 | 358 | 視覚 226・聴覚 131・触覚 81・嗅覚 34・**味覚 25** |
| 感情 | 350 | 感情なし 254・楽 36・哀 32・怒 25・**喜 17** |
| 彩度・明度・熱い↔冷たい・湿っている↔乾いている | 各 350 | （数の属性） |

- **注意**: 段1a の150語は、色相・彩度・明度・季節・熱冷・湿乾・感情が、Claude の下書きのまま（sii-nph が変えた語は 0/150。変えたのはカテゴリ9語・五感3語）。同じ正解として扱うと決めたが、点は「sii-nph の付け方」と「Claude の下書き」が混ざった正解への当たり具合になる。そのため、**元の200語だけで測った点も、参考に並べる**（下の「4.」）
- カテゴリは、今の9つ（案3）。「音・声」の10個目を足すと決めたら、足してから測り直す
- `relabel40.csv`（sii-nph が同じ40語を別の日に付け直したもの）が付いたら、前の値との一致（κ）を「付け方のぶれ」として並べる。手法の点は、これより上には上がりにくい

## 2. 試す手法（論文と、今の方法との対応）

論文の番号は、kanakana1118 のサーベイ（2026-11-29。PDF はリポジトリに入れない）の番号。末尾の「出典」に題と URL がある。

今の方法（[attr-eval.md](../attr-eval.md) の「やり方」）: A 値の言葉に近い値・B 値の説明文に近い値・C プロトタイプ（値ごとの語の平均）・D kNN・E リッジ回帰（線形プローブ）・混ぜる（点数をそろえて重みを付けて足す）。

| 判断 | 論文 | 中身 | 今の方法との関係 |
|---|---|---|---|
| 済み | [1] Empath・[8] SemAxis・[21] 意味投影・[14] Turton ほか・[5] Hollis ほか | 種の語に近い語を集める・両端の語の差の向きに写す・ベクトルからリッジ回帰 | A・B・C（数の属性の C は、上と下の3分の1の語の平均の差の向き＝ SemAxis と同じ形）・E と同じ。名前を対応づけるだけで、作り直さない |
| 段2 | [10] SimpleShot | 全部の語の平均を引いてから長さを1にそろえる前処理（CL2N） | 新しい。どの方法にも掛けられる。一番軽い |
| 段2 | [31] WSP・[11] Simple CNAPS | 縮小判別分析（共分散を単位行列の方へ縮めたマハラノビス距離で、値ごとの平均に近いもの）・カーネルリッジ | 新しい。E は線形のカーネルリッジなので、カーネルを曲がったもの（RBF）にすると、曲がった境目も引ける |
| 段2 | [13] Rethinking Few-Shot | 長さをそろえたベクトルで、ロジスティック回帰 | 新しい（E は 0/1 をリッジで当てている） |
| 段2 | [21] の残りの課題から | 色相を円の角度（cos・sin）として回帰して、一番近い色相にする | 新しい。色相だけ。[21] は「色相のような円の属性は、直線に写すだけでは限界がある」と書いている。今の色相は κ 0.12 で一番弱い |
| 段3 | [4] SentProp・[16] LaplacianShot | DB の全部の語の近さの網（語ごとに近い k 語を結ぶ）の上で、正解を広げる（ラベル伝播） | 新しい。正解の無い約1.9万語の並び方も使う。値の割合をそろえる決まりが無いので、少ない値（秋・喜など）でも崩れにくい |
| 段3 | [2] Paetzold & Specia | 自信の高い推定を正解に足して、学び直す（自己学習） | 段2までで一番よい方法の上に足す |
| 段4 | [7] Buechel & Hahn | 属性どうしの相関を使う（論文は、属性で中の層を共有する深い学習） | 深い学習は語が少ないと覚え込みやすいので、代わりに「ほかの属性の点数を入力に足す2段の判定」で試す（例: 熱い→夏、楽→喜） |
| 段4 | [12] POLAR | 反対の言葉の組（熱い↔冷たい・明るい↔暗い など）の軸に写した数を、判定役の入力にする | 新しい。軸の言葉の一覧を `backend/data/attr_axes.json`（新しい。Claude が作る）に置く |
| 段5（2026-11-30 に足した） | 論文なし | 品詞の手がかり Q。DB の `words.attrs` の `pos`（JMdict の品詞の印）を、まとまりごとの 0/1 にして、語のベクトルに並べ、E の入力にする | 新しい。X+ と同じ作り（ベクトルに、列を足すだけ）。ユーザーの指示「カテゴリを κ 0.8 まで持っていきたい」のため。正解の付いた449語では、動詞・する名詞は行動・現象、形容詞は性質にほぼ限られる。全部の属性で試す |
| 余裕があれば | [26] LP++・[18] 分布の較正 | 値の言葉と語の平均を、値ごとの重みで混ぜる・少ない値の分布を、似た値から借りて整える | 今の混ぜ方（重みは全部の値で同じ）を細かくしたもの。段2〜4で、少ない値だけが当たらないときに試す |
| 試さない | [30] RoFE | 表のデータ用の基盤モデル（TabPFN）に入れる前の回転 | TabPFN は torch が要り、backend に入れられない。分かったことは注意として使う（主成分で次元を縮めてから列ごとにそろえると、ベクトルの形が崩れる。段4 で次元を縮めるときは、列ごとにそろえない） |
| 試さない | [19][20][22][23][25][29] | 何人もの付け方を、人ごとに分けて学ぶ | 付ける人が1人（＋下書き）なので合わない。[29] は文章を作る AI を使う（このアプリでは使わない） |
| 別の場面で | [24] PALS・[27] ACAL | 次に付けてもらう語を選ぶ（能動学習） | 判定役ではなく、語をまた足すとき（段2 の追加）の語の選び方に使う。この仕様書では作らない |
| 段6 | 境界の SetFit | ruri を、同じ値の語どうしを近づけるように少し学習し直してから判定役を付ける | 段1〜5 で線に届かない属性があるときだけ。調べた結果は [finetune-research.md](../finetune-research.md) |

## 3. 進め方（段）

段ごとに結果を [attr-eval.md](../attr-eval.md) に書き、区切りでコミットする。段の途中で、点が明らかに上がらない手法は、そこで止めてよい（止めた理由を書く）。

| 段 | やること | 新しい手法の記号（案） |
|---|---|---|
| 1 | 正解をまとめる（「1.」）。今の A〜E と混ぜ方を、517語で測り直す（新しい基準） | — |
| 2 | 軽い手法（numpy だけ。学習は数秒〜数十秒） | 前処理 `--prep cl2n`・F 縮小判別分析・G カーネルリッジ・H ロジスティック回帰・R 色相の円（色相だけ） |
| 3 | 正解の無い語も使う手法 | P ラベル伝播・S 自己学習 |
| 4 | 属性どうし・反対の言葉の軸 | M 属性どうしの2段・X 軸（POLAR） |
| 5 | 属性ごとに方法を決め、全部の語に振る（「5.」） | — |
| 6 | 要るときだけ: SetFit を1つの属性で試す（「6.」） | — |

手法の中身（実装の決まり）:

- **前処理 CL2N**: DB の全部の語のベクトルの平均を引き、長さを1にする。値の言葉・説明文のベクトル（A・B）にも同じ平均を引く。`--prep none|cl2n` で切り替え、全部の方法で比べる
- **F 縮小判別分析**: 1つ選ぶ属性は、値ごとの平均と、値の中の共分散を `(1−a)×共分散 + a×（平均の分散）×単位行列` に縮めたもので、マハラノビス距離が一番近い値。複数選ぶ属性は、値ごとに「付く・付かない」の2つで同じことをする。a は学習側の中の交差検証で選ぶ。数の属性には使わない
- **G カーネルリッジ**: カーネル `exp(−γ(1 − x·y))`。γ と強さは、E と同じく「1つ抜きの誤差（式で出せる）」が一番小さいものを選ぶ
- **H ロジスティック回帰**: 1つ選ぶ属性はソフトマックス、複数選ぶ属性は値ごとのシグモイド。L2 の強さは学習側の中の交差検証で選ぶ。勾配降下（numpy）。数の属性には使わない
- **R 色相の円**: 色相環の10色を角度にして、(cos, sin) を E で当て、一番近い角度の色相にする。無彩色は別に「無彩色か」を E で当て、境目を超えたら無彩色にする
- **P ラベル伝播**: DB の全部の語で、近い k 語（10）を結んだ網を作る（重みは近さ。作った網は `backend/data/attr_graph_<前置き>.npz` に置き、コミットしない）。答え合わせ側の語の正解は隠して、`F ← α×（近い語の F の重み付き平均）＋（1−α）×正解` を20回くり返す。α は学習側で選ぶ。数の属性は、値と「値がある重み」を別に広げて割る
- **S 自己学習**: 学習側で学んだ判定役で、正解の無い語に振り、自信の上位（値ごとに、学習側のその値の語の数まで）を仮の正解として足して、1回だけ学び直す。答え合わせ側の語は、仮の正解に入れない
- **M 属性どうしの2段**: 1段目で、9つの属性の点数を全部の語に出す（学習側の語の点数は、学習側の中の交差検証で出し、自分の正解を見ないようにする）。2段目で、その属性自身の点数とほかの属性の点数を並べたもの（数十個の数）から、E で当てる
- **X 軸（POLAR）**: `attr_axes.json` の反対の言葉の組（30〜60組。数の属性の両端・季節・感情・五感などから Claude が作る）ごとに、2つの言葉のベクトルの差を軸にして写した数を、E の入力にする（ベクトルの代わりに、または並べて）
- **Q 品詞の手がかり**: 語の品詞（`words.attrs` の `pos`。`n|vs|vt` のように JMdict の印を `|` でつないだもの。語彙表の語には全部ある。使う人が足した語には無く、全部 0）を、13のまとまりごとの 0/1 にする（1つの語に複数付いてよい）: 名詞（n・n-adv・n-t・n-pref・n-suf・n-pr・pn）／する名詞（vs 系）／動詞（v で始まる印のうち vs 系・vt・vi 以外）／自動詞（vi）／他動詞（vt）／い形容詞（adj-i・adj-ix）／な形容詞（adj-na）／の形容詞（adj-no）／そのほかの形容詞（adj で始まる残り）／副詞（adv・adv-to）／表現（exp）／接頭・接尾・助数詞（pref・suf・ctr）／そのほか（int・conj・prt・unc・aux 系・cop 系）。語のベクトル（768）とこの13個の 0/1 を並べたものを、E（`ridge_loo_fit`）の入力にする。0/1 は列ごとにそろえず、倍率も掛けない（X+ と同じ）。`--prep cl2n` のときは、ベクトルだけ前処理する。全部の属性で使う
- **混ぜる**: 手法が増えるので、学習側の点で上位4つの手法の2つずつと、上位3つ全部だけを混ぜる（今は A〜E の全部の組）

## 4. 測り方

- 今と同じ: 5分割の交差検証を3回くり返し、平均する。強さ・重み・境目は、学習側の語だけで決める
- 主な数:
  - 1つ選ぶ属性: κ
  - 複数選ぶ属性: 値ごとの κ の平均
  - 数の属性: 相関（平均の誤差も並べる）
  - 今まで方法を選ぶのに使っていた「値ごとの正解率の平均」「F1 の平均」は、参考に並べる（季節で、ほとんどの語に季節を付ける方法が選ばれてしまったため、線と同じ κ・相関で選ぶ）
- 参考に並べる数:
  - **元の200語だけの点**: 交差検証で出した答えのうち、元の200語（`stage1_drafts.csv` に無い語）だけで測った κ・相関
  - 揺れ（くり返しごとのばらつき）
  - 値ごとの κ（少ない値が当たっているか）
- **良く出すぎないように**: 手法をたくさん比べると、一番の点はたまたま良く出る。方法は組分けの種1（今の種）で選び、選んだ方法の点は、別の種2で組分けし直して出す（`--fold-seed` で変える）。今の方法から乗り換えるのは、点の差が揺れより大きいときだけ
- 結果は `backend/data/attr_eval_report.md`・`attr_eval_results.csv`（コミットしない）と、[attr-eval.md](../attr-eval.md) の「020 の比べ」の節（コミットする）

## 5. 全部の語に振る

- 属性ごとに、「4.」で選んだ方法で `attr_eval.py apply` を動かし、DB の全部の語（約1.9万語）の値と自信を `backend/data/attr_estimates.csv` に出す（コミットしない。今と同じ）。正解の付いた語は、正解のまま
- あわせて、自信の上位だけ振る形の表（上位何割なら κ 0.41・0.67・0.8 に届くか。今の「自信のある語だけ振る」と同じ作り）と、値ごとの見本（`attr_samples.md`）を出す
- 振った結果を DB の `word_attrs` に入れるか（`origin` を「推定」にする・画面でどう見せるか）は、この仕様書の外。2人で決めてから、別の仕様書で作る

## 6. 線と、SetFit に進む条件（案。2人で決める）

- 線は [attr-improvement-flow.md](../attr-improvement-flow.md) の案（κ 0.41 使い物になる・0.67 絞り込みにも使える・0.8 十分。数の属性は相関 0.4）
- 案:
  - 段5 で κ（相関）0.41 に届いた属性は、全部の語に振る
  - 届かない属性は、自信の上位だけ振る（届く割合まで）か、段6 に進むかを、2人で決める
  - **段6 に進む条件**: ruri 固定の手法（段1〜4 の全部と、その混ぜ方）で届かず、その属性を全部の語に振りたいとき。まず1つの属性で SetFit を試し、時間・メモリ・点を見る。embedder に入れるライブラリ（`setfit`、または `datasets`・`peft`）は、そのときに2人で決める。学習し直した ruri は、属性の推定にだけ使い、DB のベクトル（近い言葉）は今の ruri のままにする

## 完成の条件

- [x] `stage1.csv` を `vocab.csv` に足し、`stage1.csv` を消す。AGENTS.md・README・`backend/data/NOTICE.md` を直す。`rm` せずに seed をやり直して、517語のベクトルがある（2026-11-29。言葉・ベクトルとも 19,296）
- [x] 新しい選択肢を付けないときの `eval` の結果が、直す前と同じ（統合の前の `vocab.csv` で確かめる。180行・最大の差 0.0。2026-11-29）
- [x] 段1: 517語での今の方法の点（新しい基準）と、元の200語だけの点（[attr-eval.md](../attr-eval.md) の「020 の比べ」。2026-11-29）
- [x] 段2: CL2N・F・G・H・R の点（[attr-eval.md](../attr-eval.md) の「段2の結果」。2026-11-29。0.03 以上良くなった属性は無し。R は効かず、ここで止める）
- [x] 段3: P・S の点（[attr-eval.md](../attr-eval.md) の「段3の結果（P・S）」。2026-11-29。0.03 以上良くなった属性は無し。P は全属性で単独が土台より大きく低く、S は土台より上がった属性がほぼ無い（カテゴリ +0.017 だけ）。ここで止める）
- [x] 段4: M・X・X+ の点と `attr_axes.json`（50組。コミット済み）（[attr-eval.md](../attr-eval.md) の「段4の結果（M・X）」。2026-11-29。段3より 0.03 以上良くなった属性は無し（一番大きいのは感情 none・彩度 cl2n の +0.020）。M は全属性で単独が E 以下で、効かなかった。X+ は感情 none・彩度 cl2n・明度 cl2n で少し上がった（明度 cl2n の単独だけ 0.03 を超えたが、種2では +0.013）。ここで止める）
- [x] 段5: 属性ごとに選んだ方法と、種2での点・揺れ・元の200語だけの点を [attr-eval.md](../attr-eval.md) の「段5: 属性ごとに選んだ方法と、全部の語に振った結果」に書いた。`apply` で全部の語に振り、自信の上位だけ振る表（`attr_coverage.md`）と見本（`attr_samples.md`）を出した（2026-11-30。乗り換えたのは熱い↔冷たい（D20+G・cl2n）だけ。カテゴリは B+E のまま、全部の語で κ 0.665・上位 60% で κ 0.80。まとめは attr-eval.md の「まとめ（020）」）
- [ ] 段6 に進むかを2人で決める（進むなら、別の計画を立てる）
- [x] `cd backend && uv run pytest` が通る（2026-11-30。104件）
- [x] README のメモ・`docs/tasks.md` を直す（2026-11-30）

## 7. 実装で決めた細かいこと（2026-11-29）

計画（[docs/plan/20261129-1925_020-attr-methods.md](../plan/20261129-1925_020-attr-methods.md)）で決めたこと。違えば、2人で直す。

- **カテゴリの説明文（方法 B）を案3に入れ替える**: `attr_descriptions.json` の `category` は古い決め方の説明文のまま（`category:案3` と9つのうち8つが違う）。`category` の中身を `category:案3` と同じにする。段1で、入れ替えの前と後の両方を測って `attr-eval.md` に書く
- **DB は `rm` せずに seed だけ**: 語を足すだけ（317語のうち DB に無いのは76語）なので、seed をやり直せば作り直しと同じ中身になる（作りかけの網・完成品は残る）
- **新しいことは全部、選択肢で入れる（既定は今と同じ）**。完成の条件「新しい選択肢を付けないときの `eval` の結果が、直す前と同じ」のため
  - `--vocab <csv>`（正解の表を差し替える。確かめ用）・`--prep none|cl2n`・`--methods A,B,C,D,E,F,G,H,R,P,S,M,X,X+`・`--select kappa`（方法・重み・k を、1つ選ぶ属性は κ、複数選ぶ属性は κ の平均、数の属性は相関で選ぶ）・`--fold-seed 1|2`（1 は今の組分けと同じ）・`--blend top`（下の混ぜ方）
  - 結果の CSV（`attr_eval_results.csv`）に `prep`・`fold_seed`・`select`・`vocab` の列を足し、同じ条件の行だけ入れ替える
- **混ぜ方の「学習側の点で上位4つ」**: 種1の交差検証での、単独の方法の点（`--select` の数）で上位4つを選び、その2つずつ（6組）と上位3つ全部を混ぜる。方法を選ぶのは種1、選んだ方法の点は種2で出す（「4.」の決まりと同じ）。混ぜ方は、単独の方法と同じ組分けで測る
- **強さ・a・α などの選び方**: 外側の組ごとに、学習側の中の交差検証で1回選び、内側の点数（混ぜる重み・境目を決める用）にもそのまま使う（入れ子を3重にしないため。答え合わせ側の語は見ない）
- **F**: 共分散の固有分解を1回して、a（0.1〜0.99 の数個）ごとの逆行列は固有値だけ変えて出す。点数は「−マハラノビス距離の2乗」（複数選ぶ属性は、付かない側との差）
- **G**: γ は 1・2・5・10・20、強さは E と同じ一覧。1つ抜きの誤差で選ぶ
- **H**: 勾配降下（Nesterov・決まった回数）。L2 の強さは 0.01・0.1・1・10 から
- **R**: 点数の行列は、色相環の値 j の点数＝当てた (cos, sin) と値 j の向きの内積、無彩色の点数＝「無彩色らしさ − 境目」が正なら1位になるようにずらしたもの。混ぜ方にも入れる
- **P**: 網は DB の全部の語の、近い10語（向きあり・重みは近さ。負は0）。`backend/data/attr_graph_<前置き>[_cl2n].npz` に置き、`.gitignore` に足す。1つ選ぶ・複数選ぶ属性も、数の属性と同じく「値の重み」と「正解がある重み」を別に広げて割る（numpy だけ。scipy は使わない）
- **S**: 1つ選ぶ・複数選ぶ属性だけ（数の属性には「値ごと」が無いので試さない）。土台は、段2までで一番よかった単独の学ぶ方法（C・D・E・F・G・H から）。自信は、1つ選ぶ＝1位と2位の差、複数選ぶ＝値ごとの点数と境目の差
- **M**: 1段目は E（速い）。ほかの属性の点数は、その属性の正解の付いた語は交差検証の答え合わせ側の点数、付いていない語は全部で学んだ点数。その属性自身の点数は、外側の組ごとに学習側だけで出す
- **X**: 2通り比べる。X（軸の数だけを E の入力）・X+（ベクトルと軸の数を並べる。軸の数は列ごとにそろえない）。`backend/data/attr_axes.json`（30〜60組）は Claude（サブエージェント）が作り、コミットする
- **段5 の apply**: 値の割合は合わせない（κ で測った答えと同じ形）。自信の上位だけ振る表は、1つ選ぶ・複数選ぶ属性（数の属性には自信の数が無い）
- `relabel40.csv` はまだ空なので、付け方のぶれの κ は並べない（付いたら足す）
- **段2で決めたこと**（2026-11-29）: F・G・H・R の乱数は、今の rng と別（`[SEED, 属性の番号, 組分けの種, くり返しごとの数, 組の番号, 方法の数]`）。これで、`--methods` に足しても A〜E の数は変わらない。強さ・a の選びは、F・H は学習側の中の4分割で（1つ選ぶ＝κ、複数選ぶ＝値ごとの AUC の平均）、G・R は1つ抜きの誤差。H は、入力の平均を引いて80倍し、L2 は損失の平均に掛ける（最適が候補の内側に来るように決めた）。R は効かなかったので、段3以降に持ち越さない。詳しくは [attr-eval.md](../attr-eval.md) の「段2の結果」
- **段3で決めたこと**（2026-11-29）: P・S の乱数は、段2と同じく今の rng と別（方法の数は P が 5、S が 6）。P は、重い計算を `tuned_timed` に通し、語の DB の中の位置（`CUR_IDS`）を渡す。S は、正解の無い語のベクトル（`CUR_POOL`）を持つ。P・S は `eval` だけで使える（`apply`・`curve` で `--methods` に書くと止まる）。`--sanity` は P・S を飛ばす。P の網は `attr_graph_<前置き>[_cl2n].npz`（`.gitignore`）。α は 0.5・0.7・0.8・0.9・0.95・0.99 から、学習側の中の4分割（1つ選ぶ＝κ、複数選ぶ＝値ごとの AUC の平均、数＝相関）で選ぶ。S の土台は `S_BASE`（色相 G・季節 F・カテゴリ G・五感 G・感情 H。`--s-base` で変える）、内側の点数は内側の組ごとに自己学習をして出す（`--s-oof inner`。`base` は代用）。P・S は効かなかったので、段4以降に持ち越さない。詳しくは [attr-eval.md](../attr-eval.md) の「段3の結果（P・S）」
- **段4で決めたこと**（2026-11-29）: `attr_axes.json` は50組（カテゴリ 9・感情 8・五感 8・季節 6・色相 5・熱冷 4・湿乾 4・彩度 3・明度 3。`for` は印だけで、全部の組を全部の属性に使う）。方法の数（乱数）は X が 7・X+ が 8・M が 9。X・X+ は `ridge_loo_fit`（E と同じ作り）の入力が違うだけで、内側の点数は1つ抜きの予測。X+ の軸の数は、列ごともそろえず、倍率も掛けない。M の1段目は、`eval` の始めに9つの属性ぶん（38列）を1回だけ作り（`--attrs` に関わらず）、2段目は、自分の属性の列だけ学習側で出し直し、全部の列を学習側の平均・標準偏差でそろえて `ridge_loo_fit`。`--m-base E|G`（既定 E）。M は `eval` だけで使える（`apply`・`curve` で書くと止まる）。X・X+ は `eval` と `apply` で使える。名前に `+` を含む X+ のため、config の読みは `split_config`。`--sanity` は X・X+ を含め、M を飛ばす。M は効かなかったので、段5の方法選びの対象にしない。詳しくは [attr-eval.md](../attr-eval.md) の「段4の結果（M・X）」
- **段5で決めたこと**（2026-11-30）:
  - **Q 品詞の手がかり**: 上の「3.」のとおり。乱数の方法の数は 10（今の rng を使わない。A〜H・X・X+ の数は変わらない）。品詞は `words.attrs` の `pos` から（`pos_groups_of`・`pos_matrix`）。E の入力に並べるとき、x の行が DB のどの語かは、ベクトルの中身で引く（`q_flags`。DB_CTX のベクトルと同じ前処理のベクトルが要る）。`eval`・`apply`・`--sanity` で使える。pos が無い語は全部 0
  - **`eval --use 属性=方法`**（何度でも）: その属性は、その方法の組（と基準）だけを測る（`evaluate_fixed`）。混ぜ方の重みは、その組で学習側が決める。kNN の k は名前のとおり（D20 なら k=20）。**組分けは、方法の組に関わらず同じ**（くり返しごとに別の乱数 `[SEED, 属性の番号, 組分けの種, 3000000, くり返しの番号]`）で、別の方法の組を同じ組分けで比べられる。結果の CSV の `blend` は `fixed`（同じ属性・同じ方法の行だけ入れ替え、top の行は上書きしない）。`--use` に書いた属性だけ測る。`--sanity` とは併用しない
  - **`@前処理`**: `--use 属性=方法@none|cl2n`。`eval` と `apply` の両方。書かない属性は `--prep`。結果の CSV の `prep` は、その属性の前処理
  - **`apply --keep-labels`**: その属性の正解が付いた語は正解の値を書き、自信の列は空にする（`labeled` の列は今のまま）。書かない（既定）ときの書き出しは、段5の前と同じ
  - **apply の S**: 土台は `S_BASE`（カテゴリ G）・仮の正解を選ぶ「正解の無い語」は、その属性の正解が付いていない DB の語。全部の語の点数と内側の点数を1回で出す（`--s-oof` は eval と同じ）。P・M は apply で使えない
  - **自信の上位だけ振る表**: `eval --use … --coverage` が、1つ選ぶ・複数選ぶ属性の、くり返し3回の答えと自信から、振る語の割合（100〜10%）ごとの κ と自信の値を `backend/data/attr_coverage.md`・`attr_coverage.json`（コミットしない）に書く。`apply --coverage` が、同じ方法・前処理の属性について、全部の語で自信を越える「正解の付いていない語」の割合を足して書き直す。自信は run_apply と同じ
  - **選び方の結果**: 候補（種1の全部の行の最大）を、種2で今の方法と同じ組分けで測り直し、差が2つの揺れの大きい方より大きいときだけ乗り換えた。乗り換えは熱い↔冷たい（D20+E → D20+G・cl2n）だけ。ほかは今の方法のまま（色相 B+E・季節 A+B+C+D+E・カテゴリ B+E・五感 A+B+C+D+E・感情 B+C・彩度 D10+E・明度 B+E・湿乾 A+B+C+D10+E）。種1 → 種2 のずれが 0.03 以上は、季節・熱冷（選びすぎ）。詳しくは [attr-eval.md](../attr-eval.md) の「段5: …」

## 出典

番号は、上の表の論文の番号（サーベイの PDF と同じ）。2026-11-29 の kanakana1118 のサーベイから写した。Claude はこの回では本文を読んでいない（[references.md](../references.md) の「凍結埋め込みの上の判定役」）。

- [1] Fast, Chen, Bernstein. Empath: Understanding Topic Signals in Large-Scale Text. CHI 2016. https://arxiv.org/abs/1602.06979
- [2] Paetzold, Specia. Inferring Psycholinguistic Properties of Words. NAACL-HLT 2016. https://aclanthology.org/N16-1050/
- [4] Hamilton, Clark, Leskovec, Jurafsky. Inducing Domain-Specific Sentiment Lexicons from Unlabeled Corpora. EMNLP 2016. https://arxiv.org/abs/1606.02820
- [5] Hollis, Westbury, Lefsrud. Extrapolating human judgments from skip-gram vector representations of word meaning. Quarterly Journal of Experimental Psychology 70(8), 2017. https://doi.org/10.1080/17470218.2016.1195417
- [7] Buechel, Hahn. Word Emotion Induction for Multiple Languages as a Deep Multi-Task Learning Problem. NAACL-HLT 2018. https://aclanthology.org/N18-1173/
- [8] An, Kwak, Ahn. SemAxis: A Lightweight Framework to Characterize Domain-Specific Word Semantics Beyond Sentiment. ACL 2018. https://arxiv.org/abs/1806.05521
- [10] Wang, Chao, Weinberger, van der Maaten. SimpleShot: Revisiting Nearest-Neighbor Classification for Few-Shot Learning. arXiv 2019. https://arxiv.org/abs/1911.04623
- [11] Bateni, Goyal, Masrani, Wood, Sigal. Improved Few-Shot Visual Classification. CVPR 2020. https://arxiv.org/abs/1912.03432
- [12] Mathew, Sikdar, Lemmerich, Strohmaier. The POLAR Framework: Polar Opposites Enable Interpretability of Pre-Trained Word Embeddings. WWW 2020. https://arxiv.org/abs/2001.09876
- [13] Tian, Wang, Krishnan, Tenenbaum, Isola. Rethinking Few-Shot Image Classification: a Good Embedding Is All You Need? ECCV 2020. https://arxiv.org/abs/2003.11539
- [14] Turton, Vinson, Smith. Extrapolating Binder Style Word Embeddings to New Words. LiNCr 2020（LREC 2020 のワークショップ。ACL Anthology に掲載。URL はサーベイの PDF のリンク先）
- [16] Ziko, Dolz, Granger, Ben Ayed. Laplacian Regularized Few-Shot Learning. ICML 2020. https://arxiv.org/abs/2006.15486
- [18] Yang, Liu, Xu. Free Lunch for Few-shot Learning: Distribution Calibration. ICLR 2021. https://arxiv.org/abs/2101.06395
- [19] Davani, Díaz, Prabhakaran. Dealing with Disagreements: Looking Beyond the Majority Vote in Subjective Annotations. TACL 10, 2022. https://arxiv.org/abs/2110.05719
- [20] Kocoń ほか. Learning Personal Human Biases and Representations for Subjective Tasks in Natural Language Processing. IEEE ICDM 2021（arXiv なし）
- [21] Grand, Blank, Pereira, Fedorenko. Semantic projection recovers rich human knowledge of multiple object features from word embeddings. Nature Human Behaviour 6, 2022. https://doi.org/10.1038/s41562-022-01316-8
- [22] Deng ほか. You Are What You Annotate: Towards Better Models through Annotator Representations. Findings of EMNLP 2023. https://arxiv.org/abs/2305.14663
- [23] Mokhberian ほか. Capturing Perspectives of Crowdsourced Annotators in Subjective Learning Tasks. NAACL 2024. https://arxiv.org/abs/2311.09743
- [24] Kanclerz ほか. PALS: Personalized Active Learning for Subjective Tasks in NLP. EMNLP 2023. https://aclanthology.org/2023.emnlp-main.823/
- [25] Golazizian, Salkhordeh Ziabari, Omrani, Dehghani. Cost-Efficient Subjective Task Annotation and Modeling through Few-Shot Annotator Adaptation. Findings of EMNLP 2024. https://arxiv.org/abs/2402.14101
- [26] Huang, Shakeri, Dolz, Boudiaf, Bahig, Ben Ayed. LP++: A Surprisingly Strong Linear Probe for Few-Shot CLIP. arXiv 2024. https://arxiv.org/abs/2404.02285
- [27] van der Meer, Falk, Murukannaiah, Liscio. Annotator-Centric Active Learning for Subjective NLP Tasks. EMNLP 2024. https://arxiv.org/abs/2404.15720
- [29] Sorensen ほか. Value Profiles for Encoding Human Variation. EMNLP 2025. https://arxiv.org/abs/2503.15484
- [30] Qiao ほか. RoFE: Rotated Frozen Embeddings for Low-Data Multimodal Tabular Learning. arXiv 2026. https://arxiv.org/abs/2611.31049
- [31] Uddin ほか. Fine-Tuning Without Gradients? Closed-Form, LLM-Written Classifiers on a Frozen Encoder. arXiv 2026. https://arxiv.org/abs/2611.33972
- 境界の SetFit: Tunstall ほか. Efficient Few-Shot Learning Without Prompts. arXiv 2022. https://arxiv.org/abs/2209.11055
