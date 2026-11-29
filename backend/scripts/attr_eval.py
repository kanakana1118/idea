"""200語の付け方（data/vocab.csv）に合わせて、属性の推定のしかたを比べ、DB の全部の言葉に振る。

ruri のベクトル（DB にあるもの）の上で、次の方法を5分割の交差検証で比べる（numpy だけ）。
  A 値の言葉との近さ / B 説明文との近さ（data/attr_descriptions.json）/ C プロトタイプ法 /
  D kNN / E 線形プローブ（リッジ回帰）/ 混ぜたもの / 基準（一番多い値・平均をいつも答える）
  段2で足した方法（--methods で選ぶ。020）: F 縮小判別分析（数の属性は飛ばす）/ G カーネルリッジ（RBF）/
  H ロジスティック回帰（数の属性は飛ばす）/ R 色相の円（色相だけ）。前処理 --prep cl2n は、全部の方法に効く
  段3で足した方法（正解の無い語も使う。eval だけ）: P ラベル伝播（DB の全部の語の近さの網の上で正解を広げる）/
  S 自己学習（土台の方法で正解の無い語に振り、自信の上位を仮の正解にして学び直す。1つ選ぶ・複数選ぶ属性だけ。--s-base で土台を変える）
  段4で足した方法（属性どうし・反対の言葉）: X 反対の言葉の組（data/attr_axes.json。POLAR）の軸に写した数だけを E の入力にする /
  X+ ベクトルと軸の数を並べて E の入力にする（軸の数は列ごとにそろえない）/ M 属性どうしの2段（1段目で9つの属性の点数を全部の語に出し、
  2段目で、自分の属性の点数とほかの属性の点数を並べて E で当てる。eval だけ。--m-base G で1段目を G にする）
  段5で足した方法: Q 品詞の手がかり（DB の words.attrs の pos、つまり JMdict の品詞の印を、まとまり（名詞・する名詞・動詞・自動詞・他動詞・い形容詞・な形容詞・の形容詞・そのほかの形容詞・副詞・表現・接頭・接尾・助数詞・そのほか）ごとの
  0/1 にして、語のベクトルに並べたものを E の入力にする。列ごとにそろえず、倍率も掛けない。X+ と同じ作り。pos の無い語は全部 0）。
  属性ごとに方法・前処理を決める: --use 属性=方法@前処理（eval は決めた方法の組だけを測る。apply はその方法で全部の語に振る。S も apply で使える）。
  apply --keep-labels（正解の付いた語は正解の値を書き、自信は空）・--coverage（eval --use --coverage が自信の上位だけ振る表を書き、apply --coverage が全部の語で自信を越える割合を足す）

動かし方（A・B は embedder を使う。止まっていれば A・B を飛ばす）:
  cd backend && uv run python scripts/attr_eval.py eval              # 比べる
  cd backend && uv run python scripts/attr_eval.py eval --sanity     # 学習と答え合わせを同じ語にする（C・E がほぼ満点になるかの確かめ）
  cd backend && uv run python scripts/attr_eval.py apply             # eval で一番よかった方法で、DB の全部の言葉に振る
  cd backend && uv run python scripts/attr_eval.py clusters --k 15   # 全部の言葉を k 組に分け、組ごとの語と、カテゴリとの対応を見る
  cd backend && uv run python scripts/attr_eval.py curve             # 学習曲線（学習に使う語を 40・80・120・全部 と変えたときの数。先に eval を動かす）
  cd backend && uv run python scripts/attr_eval.py curve-field        # 語を増やすと何語で届くか（試算。分野・カテゴリ案3の κ の曲線と、ruri の組を正解にした代用の曲線）
  cd backend && uv run python scripts/attr_eval.py season2           # 季節の2段の判定（季節あり・なし → どの季節か）を試す
  cd backend && uv run python scripts/attr_eval.py field             # 分野（10個。data/field_drafts.csv の Claude の下書き）を試す。自信のある語だけ振る・分野をまとめて減らす
  cd backend && uv run python scripts/attr_eval.py field --field-column 仲間   # 別の振り方（列 仲間・まとまり・細かい。ruri組15 は ruri の k-means の組の番号そのもの）
  kNN の k: eval・season2 は、いつも k=3・5・10・20 を比べ、属性ごとに一番よかった k の D を混ぜ方にも使う（--knn-k 5 で k を選ばない）
  カテゴリの別の分け方を試す: --category-column 案1（data/category_drafts.csv の列を、category の正解にする）
  前置きを付けたベクトルで試す: --prefix query か topic（初回は全部の言葉のベクトルを作り、data/vectors_*.npz に保存する）
  正解の表を差し替える: --vocab <csv>（既定は data/vocab.csv。確かめや、元の200語だけで測るときに使う。eval・apply・curve などに効く）
  方法・混ぜる重み・k の選び方: --select kappa（1つ選ぶ属性は κ、複数選ぶ属性は κ の平均、数の属性は相関。大きいほど良い。既定 old は今まで通り）
  交差検証の組分け: --fold-seed 2（既定 1 は今までと同じ組分け。2 は別の組分け。種を変えて、選びすぎていないか確かめる）
  比べる単独の方法: --methods A,B,C,D,E（既定）。F・G・H・R・P・S・X・X+・M を足せる（知らない記号は止まる。X・X+ は eval と apply、P・S・M は eval だけ）
  S の土台: --s-base hue=G,season=F（属性=方法。C・D・E・F・G・H から。書かない属性は既定の表 S_BASE のまま）
  前処理: --prep none（既定）か cl2n（DB の全部の語の平均を引いて長さを1にそろえる。値の言葉・説明文にも同じ平均を引く）
  混ぜ方の絞り込み: --blend top（単独の方法を --select の数で並べ、上位4つの2つずつと上位3つ全部だけを混ぜる。既定 all は全部の2つずつと全部まとめて）

書き出すもの（どれもコミットしない。.gitignore）:
  data/attr_eval_results.csv（全部の結果）・data/attr_eval_report.md（表）・data/attr_graph_*.npz（P の網）・
  data/attr_estimates.csv と data/attr_samples.md（apply）・data/attr_coverage.md と attr_coverage.json（--coverage）・data/attr_clusters.md（clusters）・data/attr_curve.md（curve）・data/attr_season2.md（season2）・data/attr_field*.md（field）
"""

import argparse
import copy
import csv
import itertools
import json
import re
import sys
import time
from pathlib import Path

import numpy as np

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from app import config, db, embed  # noqa: E402

DATA_DIR = BACKEND_DIR / "data"
VOCAB_PATH = DATA_DIR / "vocab.csv"
DESC_PATH = DATA_DIR / "attr_descriptions.json"
AXES_PATH = DATA_DIR / "attr_axes.json"  # X・X+ の、反対の言葉の組（POLAR）
DRAFTS_PATH = DATA_DIR / "category_drafts.csv"
FIELD_DRAFTS_PATH = DATA_DIR / "field_drafts.csv"
RESULTS_PATH = DATA_DIR / "attr_eval_results.csv"
REPORT_PATH = DATA_DIR / "attr_eval_report.md"
ESTIMATES_PATH = DATA_DIR / "attr_estimates.csv"
COVERAGE_PATH = DATA_DIR / "attr_coverage.md"  # 自信の上位だけ振る表（eval --use ... --coverage が書き、apply --coverage が全部の語の割合を足す）
COVERAGE_JSON_PATH = DATA_DIR / "attr_coverage.json"
SAMPLES_PATH = DATA_DIR / "attr_samples.md"
CLUSTERS_PATH = DATA_DIR / "attr_clusters.md"
CURVE_PATH = DATA_DIR / "attr_curve.md"
SEASON2_PATH = DATA_DIR / "attr_season2.md"
CURVE_FIELD_PATH = DATA_DIR / "attr_curve_field.md"
FIELD_PATH = DATA_DIR / "attr_field.md"  # --field-column が「分野」のとき。別の列は attr_field_<列>.md

SEED = 20261115
FOLDS = 5
REPEATS = 3  # 組分けを変えて交差検証をくり返し、平均する（200語だと、組分けで数が揺れるため）
INNER_FOLDS = 4
KNN_K = 5  # D と書いたときの k
KNN_KS = [3, 5, 10, 20]  # eval・season2 で比べる k。属性ごとに一番よかった k の D を、混ぜ方にも使う
RIDGE_LAMBDAS = [0.01, 0.1, 1.0, 10.0, 100.0]
WEIGHT_GRID = [0.0, 0.25, 0.5, 0.75, 1.0]
BASE_METHODS = ["A", "B", "C", "D", "E"]
BASELINE = "基準"
LEARN_METHODS = ["C", "D", "E", "F", "G", "H", "R"]  # 200語から学ぶ方法（A・B は学ばない）
TOP_BLENDS = 5
CURVE_SIZES = [40, 80, 120, None]  # 学習側（約160語）から使う語の数。None は全部
CURVE_TOTALS = [300, 400]  # 正解の付いた語を、全部でこの数にしたときの見積もりを出す
SANITY = False  # --sanity のとき、E は一番弱い強さにする（覚え込めるかを見るため）
# 選択肢（main で決まる。既定は今までと同じ動き）
SELECT = "old"  # kappa なら、方法・重み・k を κ（複数選ぶ属性は κ の平均、数の属性は相関）で選ぶ
FOLD_SEED = 1  # 1 は今までの組分け
PREP = "none"
VOCAB_NAME = ""  # --vocab のファイル名だけ（既定は空）
BLEND = "all"
DEFAULT_METHODS = ["A", "B", "C", "D", "E"]  # --methods の既定
NEW_METHODS = ["F", "G", "H", "R", "P", "S", "X", "X+", "M", "Q"]  # 段2〜5で足した方法。交差検証の乱数は、今の rng を使わず、別の乱数を使う（A〜E の数を変えないため）
KNOWN_METHODS = DEFAULT_METHODS + NEW_METHODS  # --methods で受け付ける単独の方法
METHOD_IDS = {"F": 1, "G": 2, "H": 3, "R": 4, "P": 5, "S": 6, "X": 7, "X+": 8, "M": 9, "Q": 10}  # 別の乱数の種に入れる、方法ごとの数
GRAPH_K = 10  # P: 語ごとに結ぶ、近い語の数
PROP_ALPHAS = [0.5, 0.7, 0.8, 0.9, 0.95, 0.99]  # P: 網から受け取る割合（大きいほど遠くまで広がる）
PROP_ITERS = 20  # P: 広げる回数
PROP_MIN_L = 1e-8  # P: 「正解がある重み」がこれ以下の語は、学習側の平均を答える
S_BASE = {"hue": "G", "season": "F", "category": "G", "senses": "G", "emotions": "H"}  # S の土台（段2までで一番よかった単独の学ぶ方法。--s-base で変える）
S_BASE_DEFAULT = dict(S_BASE)
S_BASES = ["C", "D", "E", "F", "G", "H"]  # S の土台にできる方法
S_OOF = "inner"  # S の内側の点数。inner は、内側の組ごとに自己学習をする。base は、土台の内側の点数で代わりにする
FDA_CHUNK = 2048  # F: 点数を出す語がこれより多いとき（S の、正解の無い約1.9万語）は、この数ずつ出す（メモリのため）
DB_CTX: dict = {}  # eval の間だけ持つ、DB の全部の語（words・vectors・index・prefix）と、P の網（graph）・X の軸（axes）・M の1段目の点数（m1）
M_BASE = "E"  # M の1段目（と、2段目で自分の属性の列を出し直す方法）。E か G
M_BASES = ["E", "G"]
CUR_IDS: np.ndarray | None = None  # 今の属性の、正解の付いた語の DB の中の位置（x の行と同じ並び）。P が使う
CUR_POOL: np.ndarray | None = None  # 今の属性の、正解の付いていない DB の語のベクトル（float64）。S が使う
GRAPH_TIME = [0.0]  # P の網を作った（読んだ）時間（秒）
FDA_AS = [0.1, 0.3, 0.5, 0.7, 0.9, 0.99]  # F: 共分散を単位行列の方へ縮める割合（小さいほど縮めない）
KRR_GAMMAS = [1, 2, 5, 10, 20]  # G: カーネル exp(−γ(1 − x·y)) の γ
LOGIT_L2S = [0.01, 0.1, 1.0, 10.0]  # H: L2 の強さ（損失は語ごとの平均）
LOGIT_ITERS = 500  # H: 勾配降下（Nesterov）の最大の回数
LOGIT_TOL = 1e-6  # H: 重みの変化がこれより小さくなったら止める
LOGIT_SCALE = 80.0  # H: 入力（平均を引いたもの）に掛ける数。L2 の強さの目盛りが変わる（強さの4つの候補の内側に、最適が来るように決めた）
METHOD_TIME: dict[str, float] = {}  # 方法ごとの合計時間（秒。eval のログに出す）
TUNE_CACHE: dict = {}  # 新しい方法の点数（同じ組・同じくり返しなら、混ぜ方の2回目などで取り直さない）
CL2N_MEANS: dict[str, np.ndarray] = {}  # 前置きごとの、DB の全部の語の平均（--prep cl2n）
STAGE1_DRAFTS_PATH = DATA_DIR / "stage1_drafts.csv"  # ここに無い語が、元の200語
COVERAGE = False  # eval --use --coverage: 自信の上位だけ振る表を書く
CONF = False  # evaluate_once が、語ごとの自信（1つ選ぶ＝1位と2位の差、複数選ぶ＝点数と境目の差の一番小さいもの）も残す（--coverage）
USE_CONFIG: dict[str, str] = {}  # eval --use 属性=方法: その属性は、この方法の組（と基準）だけを測る
USE_PREP: dict[str, str] = {}  # --use 属性=方法@前処理: その属性の前処理（書かなければ --prep）
COVERAGE_OUT: dict[str, dict] = {}  # eval --coverage: 属性ごとの、自信の上位だけ振る表
POS_GROUPS = ["名詞", "する名詞", "動詞", "自動詞", "他動詞", "い形容詞", "な形容詞", "の形容詞", "そのほかの形容詞", "副詞", "表現", "接頭・接尾・助数詞", "そのほか"]  # Q: 品詞（JMdict の印）のまとまり
RESULT_DEFAULTS = {"prep": "none", "fold_seed": "1", "select": "old", "vocab": "", "blend": "all"}  # 古い結果の CSV に無い列の値

# ruri-v3 の前置き。（言葉に付けるもの, 値の言葉・説明文に付けるもの）
PREFIXES = {
    "none": ("", ""),
    "query": ("検索クエリ: ", "検索文書: "),
    "topic": ("トピック: ", "トピック: "),
}

FIELD_VALUES = ["自然", "体と健康", "食と暮らし", "人と関係", "仕事とお金", "社会と争い", "文化と遊び", "学問と技術", "場所と移動", "心と様子"]
FIELD_COVERAGES = [1.0, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2, 0.1]  # 自信の高い順に、振る語の割合
FIELD_MIN_VALUES = 2  # 分野をまとめて減らすとき、ここまで減らす
FIELD_MAX_SHARE = 0.3  # 偏りを抑えるとき、1つの組の語が全体のこの割合以下（エフェクトの種類を保つため）
CURVE_FIELD_SIZES = [20, 40, 60, 80, 100, 120, 140, None]  # curve-field: 学習側（約160語）から使う語の数
PROXY_SIZES = [100, 160, 200, 400, 800, 1600, 3200]  # curve-field の代用の曲線: 学習の語の数
PROXY_TEST = 2000  # 代用の曲線の、固定の答え合わせの語の数
PROXY_REPEATS = 5
FIELD_HOLDOUTS = 20  # 半分で確かめるときの、半分の分け方の数
FIELD_DEFAULT = "分野"  # field_drafts.csv の、ふつうの列（10個）
KAPPA_LINES = [0.41, 0.67, 0.8]  # 使い物になる・絞り込みにも使える・十分（docs/attr-improvement-flow.md の線の案）
HUE_RING = ["赤", "黄赤", "黄", "黄緑", "緑", "青緑", "青", "青紫", "紫", "赤紫"]
ATTRS: dict[str, dict] = {
    "hue": {"type": "single", "values": HUE_RING + ["無彩色"]},
    "season": {"type": "single", "values": ["春", "夏", "秋", "冬", "季節なし"]},
    "category": {"type": "single", "values": None},  # 正解のデータから、多い順
    "senses": {"type": "multi", "values": ["視覚", "聴覚", "触覚", "嗅覚", "味覚"], "at_least_one": True},
    "emotions": {"type": "multi", "values": ["喜", "怒", "哀", "楽"], "none": "感情なし"},
    "saturation": {"type": "number", "range": (0, 10), "step": 1},
    "lightness": {"type": "number", "range": (0, 10), "step": 1},
    "hot_cold": {"type": "number", "range": (-1, 1), "step": 0.1},
    "wet_dry": {"type": "number", "range": (-1, 1), "step": 0.1},
    # 季節の2段の判定（season2）だけで使う。ふつうの eval の全部の属性には入れない（hidden）
    "season_has": {"type": "single", "values": ["季節あり", "季節なし"], "hidden": True},
    "season_which": {"type": "single", "values": ["春", "夏", "秋", "冬"], "hidden": True},
    # 分野（field だけで使う。試し。正解は data/field_drafts.csv の Claude の下書き）。属性ごとの乱数がずれないよう、いつも末尾に足す
    "field": {"type": "single", "values": FIELD_VALUES, "hidden": True},
}
MAIN_METRIC = {"single": ("値ごとの正解率の平均", True), "multi": ("F1の平均", True), "number": ("平均の誤差", False)}
KAPPA_METRIC = {"single": ("κ", True), "multi": ("κの平均", True), "number": ("相関", True)}  # --select kappa


# ---------- 読み込み ----------


def normalize(m: np.ndarray) -> np.ndarray:
    norms = np.linalg.norm(m, axis=-1, keepdims=True)
    norms[norms == 0] = 1.0
    return m / norms


def embed_many(texts: list[str]) -> np.ndarray | None:
    out = []
    for start in range(0, len(texts), 64):
        vectors = embed.embed_texts(texts[start : start + 64])
        if vectors is None:
            return None
        out.append(vectors)
    return np.vstack(out) if out else np.zeros((0, 0), dtype=np.float32)


def load_vectors(prefix: str) -> tuple[list[str], np.ndarray, dict[str, bool]]:
    """DB の全部の言葉と、そのベクトル（長さ1）。--prep cl2n なら、全部の語の平均を引いて、長さを1にそろえたもの。"""
    words, vectors, common = load_raw_vectors(prefix)
    return words, apply_prep(vectors, prefix), common


def apply_prep(vectors: np.ndarray, prefix: str) -> np.ndarray:
    """今の前処理（PREP）を、前処理の前のベクトルに掛ける。cl2n なら、平均を CL2N_MEANS に取っておく（値の言葉・説明文用）。"""
    if PREP == "cl2n":
        mean = vectors.astype(np.float64).mean(axis=0).astype(vectors.dtype)
        CL2N_MEANS[prefix] = mean
        vectors = normalize(vectors - mean)
    return vectors


def prep_text(v: np.ndarray, prefix: str) -> np.ndarray:
    """値の言葉・説明文のベクトルに、前処理を掛ける（cl2n は、語と同じ平均を引いて長さを1にする）。"""
    return normalize(normalize(v) - CL2N_MEANS[prefix]) if PREP == "cl2n" else v


def load_raw_vectors(prefix: str) -> tuple[list[str], np.ndarray, dict[str, bool]]:
    """DB の全部の言葉と、そのベクトル（長さ1。前処理の前）。前置きありは npz に作って取っておく。"""
    model = config.embed_model()
    with db.connect() as conn:
        rows = conn.execute(
            "SELECT w.text, w.common, e.vector FROM words w "
            "JOIN embeddings e ON e.word_id = w.id AND e.model = ? ORDER BY w.id",
            (model,),
        ).fetchall()
    words = [r["text"] for r in rows]
    common = {r["text"]: bool(r["common"]) for r in rows}
    if prefix == "none":
        return words, normalize(np.vstack([db.blob_to_vector(r["vector"]) for r in rows])), common
    cache = DATA_DIR / f"vectors_{prefix}.npz"
    if cache.exists():
        data = np.load(cache, allow_pickle=False)
        if list(data["words"]) == words and str(data["model"]) == model:
            return words, normalize(data["vectors"]), common
    print(f"前置き「{PREFIXES[prefix][0]}」付きのベクトルを、{len(words)}語ぶん作ります（数分かかります）")
    vectors = embed_many([PREFIXES[prefix][0] + w for w in words])
    if vectors is None:
        raise SystemExit("embedder が使えません。起動してから、もう一度実行してください")
    np.savez(cache, words=np.array(words), vectors=vectors.astype(np.float32), model=np.array(model))
    return words, normalize(vectors), common


def load_labels(category_column: str | None, field_column: str = FIELD_DEFAULT) -> list[dict[str, str]]:
    rows = db.read_csv(VOCAB_PATH)
    if category_column:
        drafts = {r["word"]: r for r in db.read_csv(DRAFTS_PATH)}
        for row in rows:
            if row["word"] in drafts:  # 下書きの無い語（あとで足した語）は、vocab.csv の値のまま
                row["category"] = drafts[row["word"]][category_column].strip()
    if FIELD_DRAFTS_PATH.exists():
        drafts_f = {r["word"]: r for r in db.read_csv(FIELD_DRAFTS_PATH)}
        for row in rows:
            row["field"] = drafts_f.get(row["word"], {}).get(field_column, "").strip()
    return rows


def labeled_only(attr: str, rows: list[dict[str, str]], x: np.ndarray) -> tuple[list[dict[str, str]], np.ndarray]:
    """その属性の列が空でない語と、そのベクトルだけ。1つの列だけ付けた語（段1b）の空の列は、学習にも答え合わせにも使わない。"""
    keep = [i for i, r in enumerate(rows) if (r.get(attr) or "").strip()]
    if len(keep) == len(rows):
        return rows, x
    return [rows[i] for i in keep], x[keep]


def attr_values(attr: str, rows: list[dict[str, str]]) -> list[str]:
    if ATTRS[attr]["type"] == "number":
        return ["値"]
    values = ATTRS[attr]["values"]
    if values is None:
        counts: dict[str, int] = {}
        for r in rows:
            counts[r[attr]] = counts.get(r[attr], 0) + 1
        values = sorted(counts, key=lambda v: (-counts[v], v))
    return values


def make_target(attr: str, rows: list[dict[str, str]], values: list[str]) -> np.ndarray:
    kind = ATTRS[attr]["type"]
    if kind == "single":
        return np.array([values.index(r[attr]) for r in rows])
    if kind == "multi":
        y = np.zeros((len(rows), len(values)))
        for i, r in enumerate(rows):
            for v in r[attr].split("|"):
                if v in values:
                    y[i, values.index(v)] = 1
        return y
    return np.array([float(r[attr]) for r in rows])


def text_anchors(attr: str, values: list[str], desc_key: str, prefix: str, cache: dict) -> dict[str, np.ndarray]:
    """方法 A・B の目印のベクトル。値ごと（数の属性は high・low）の行。使えなければ空。"""
    descs = json.loads(DESC_PATH.read_text(encoding="utf-8")).get(desc_key, {})
    keys = ["high", "low"] if ATTRS[attr]["type"] == "number" else values
    pre = PREFIXES[prefix][1]
    words = [pre + descs.get(k, {}).get("word", k) for k in keys]
    sentences = [[pre + s for s in descs.get(k, {}).get("descriptions", [])] for k in keys]
    todo = [t for t in words + sum(sentences, []) if t not in cache]
    if todo:
        vectors = embed_many(todo)
        if vectors is None:
            return {}
        cache.update(zip(todo, vectors))
    anchors = {"A": normalize(np.vstack([prep_text(cache[t], prefix) for t in words]))}
    if all(sentences):
        anchors["B"] = normalize(np.vstack([np.mean([prep_text(cache[t], prefix) for t in s], axis=0) for s in sentences]))
    return anchors


# ---------- 方法（点数を出す） ----------


def is_knn(method: str) -> bool:
    """D（k は KNN_K）か、D10 のように k を付けた D。"""
    return method == "D" or (method.startswith("D") and method[1:].isdigit())


def knn_k(method: str) -> int:
    return KNN_K if method == "D" else int(method[1:])


def split_config(config: str) -> list[str]:
    """結果の config（E・B+E・D10+E・X+ ・E+X++G など）を、方法の名前に分ける。X+ は名前の中に + があるので、
    + のあとが大文字でないとき（次の + か、終わり）は、前の方法の名前の一部。基準など、方法でないものは、そのまま1つ。"""
    return re.findall(r"[A-Z]\d*(?:\+(?![A-Z]))?", config) or [config]


def as_matrix(attr: str, y: np.ndarray, k: int) -> np.ndarray:
    kind = ATTRS[attr]["type"]
    if kind == "single":
        return np.eye(k)[y]
    if kind == "multi":
        return y
    return y[:, None]


def score(method: str, attr: str, k: int, anchors: dict, xtr: np.ndarray, ytr: np.ndarray, xte: np.ndarray) -> np.ndarray:
    """点数の行列（答える語の数 × 値の数。数の属性は 1 列）。"""
    kind = ATTRS[attr]["type"]
    if method in NEW_METHODS:  # 強さなどの選びは、学習側の語だけ。乱数は今の rng と別
        return tuned_scores(method, attr, k, xtr, ytr, xte, method_rng(attr, method, 0, 0))[0]
    if method in ("A", "B"):
        t = anchors[method]
        s = xte @ t.T
        return (s[:, 0] - s[:, 1])[:, None] if kind == "number" else s
    if method == BASELINE:
        row = as_matrix(attr, ytr, k).mean(axis=0)
        return np.tile(row, (len(xte), 1))
    if method == "C":
        if kind == "number":
            order = np.argsort(ytr)
            third = max(1, len(ytr) // 3)
            direction = xtr[order[-third:]].mean(axis=0) - xtr[order[:third]].mean(axis=0)
            return (xte @ direction)[:, None]
        t = as_matrix(attr, ytr, k)
        out = np.full((len(xte), k), -1.0)
        for j in range(k):
            pos = t[:, j] > 0
            if not pos.any():
                continue
            c_pos = normalize(xtr[pos].mean(axis=0))
            out[:, j] = xte @ c_pos
            if kind == "multi" and (~pos).any():
                out[:, j] -= xte @ normalize(xtr[~pos].mean(axis=0))
        return out
    if is_knn(method):
        sims = xte @ xtr.T
        top = np.argsort(-sims, axis=1)[:, :knn_k(method)]
        w = np.clip(np.take_along_axis(sims, top, axis=1), 1e-6, None)
        t = as_matrix(attr, ytr, k)
        return np.einsum("nk,nkj->nj", w, t[top]) / w.sum(axis=1, keepdims=True)
    if method == "E":
        t = as_matrix(attr, ytr, k)
        mx, mt = xtr.mean(axis=0), t.mean(axis=0)
        xc, tc = xtr - mx, t - mt
        s, u = np.linalg.eigh(xc @ xc.T)
        s = np.clip(s, 0, None)
        best = None
        for lam in RIDGE_LAMBDAS[:1] if SANITY else RIDGE_LAMBDAS:  # 1つ抜きの誤差（式で出せる）が一番小さい強さを選ぶ
            h = (u * (s / (s + lam))) @ u.T
            resid = (tc - h @ tc) / np.clip(1 - np.diag(h), 1e-9, None)[:, None]
            err = float((resid**2).mean())
            if best is None or err < best[0]:
                best = (err, lam)
        alpha = (u / (s + best[1])) @ (u.T @ tc)
        return (xte - mx) @ (xc.T @ alpha) + mt
    raise ValueError(method)


# ---------- 段2で足した方法（F・G・H・R。float64 で計算する） ----------


def applicable(method: str, attr: str) -> bool:
    """その属性で使える方法か（F・H は数の属性に、R は色相以外に使わない）。"""
    if method == "R":
        return attr == "hue"
    if method in ("F", "H", "S"):  # S は、値ごとに自信を決めるので、数の属性には使わない
        return ATTRS[attr]["type"] != "number" and (method != "S" or attr in S_BASE)
    return True


def usable_methods(attr: str, anchors: dict) -> list[str]:
    """--methods のうち、この属性で使えるもの（A・B は目印のベクトルがあるときだけ）。"""
    return [m for m in BASE_METHODS if (m not in ("A", "B") or m in anchors) and (m not in ("X", "X+") or "axes" in DB_CTX) and applicable(m, attr)]


def state_key(rng: np.random.Generator) -> int:
    """乱数の今の状態から決める数（乱数は進めない）。くり返しごとに違う。"""
    return int(rng.bit_generator.state["state"]["state"])


def method_rng(attr: str, method: str, rkey: int, fold: int) -> np.random.Generator:
    """F・G・H・R 用の乱数。今の rng とは別に、決まった種から作る（これらを足しても、A〜E の組分けがずれない）。"""
    return np.random.default_rng([SEED, list(ATTRS).index(attr), FOLD_SEED, rkey, fold, METHOD_IDS[method]])


def auc(s: np.ndarray, y: np.ndarray) -> float:
    """順位だけで決まる数（付く語が付かない語より上に並ぶ確率。同じ点は半分）。付く語か付かない語が無ければ 0.5。"""
    pos = y > 0.5
    n1, n0 = int(pos.sum()), int((~pos).sum())
    if n1 == 0 or n0 == 0:
        return 0.5
    _, inv, cnt = np.unique(s, return_inverse=True, return_counts=True)
    ranks = (np.cumsum(cnt) - (cnt - 1) / 2.0)[inv]
    return float((ranks[pos].sum() - n1 * (n1 + 1) / 2) / (n1 * n0))


def inner_value(attr: str, s: np.ndarray, y: np.ndarray, k: int) -> float:
    """強さなどを選ぶ数（大きいほど良い）。1つ選ぶ属性は argmax の κ、複数選ぶ属性は値ごとの AUC の平均。"""
    if ATTRS[attr]["type"] == "single":
        return kappa(s.argmax(axis=1), y, k)
    return float(np.mean([auc(s[:, j], y[:, j]) for j in range(s.shape[1])]))


def tuned_cv(grid_fn, attr, k, xtr, ytr, xte, rng):
    """強さなどの候補ごとの点数（grid_fn の戻り値 [候補, 語, 値]）を、学習側の中の交差検証で比べて、1つ選ぶ。
    戻り値: (答える語の点数, 学習側の語の内側の点数, 選んだ候補の番号)。--sanity なら、一番弱い候補（番号 0）で、内側の点数は無し。"""
    if SANITY:
        return grid_fn(attr, k, xtr, ytr, xte)[0], None, 0
    strat = ytr if ATTRS[attr]["type"] == "single" else None
    folds = make_folds(len(xtr), strat, INNER_FOLDS, rng)
    oofs = None
    for f in range(INNER_FOLDS):
        tr, te = folds != f, folds == f
        g = grid_fn(attr, k, xtr[tr], ytr[tr], xtr[te])
        if oofs is None:
            oofs = np.zeros((g.shape[0], len(xtr), g.shape[2]))
        oofs[:, te] = g
    best = 0
    best_v = inner_value(attr, oofs[0], ytr, k)
    for h in range(1, len(oofs)):
        v = inner_value(attr, oofs[h], ytr, k)
        if v > best_v:
            best, best_v = h, v
    test = grid_fn(attr, k, xtr, ytr, xte)[best] if len(xte) else np.zeros((0, oofs.shape[2]))
    return test, oofs[best], best


def ridge_loo_fit(xtr: np.ndarray, t: np.ndarray, lams: list[float]):
    """E と同じ作りのリッジ回帰。1つ抜きの誤差が一番小さい強さを選ぶ。戻り値: (答える関数, 1つ抜きの予測, 強さ)。"""
    mx, mt = xtr.mean(axis=0), t.mean(axis=0)
    xc, tc = xtr - mx, t - mt
    s, u = np.linalg.eigh(xc @ xc.T)
    s = np.clip(s, 0, None)
    ut = u.T @ tc
    best = None
    for lam in lams:
        shrink = s / (s + lam)
        hdiag = ((u**2) * shrink).sum(axis=1)
        resid = (tc - u @ (shrink[:, None] * ut)) / np.clip(1 - hdiag, 1e-9, None)[:, None]
        err = float((resid**2).mean())
        if best is None or err < best[0]:
            best = (err, lam, resid)
    _, lam, resid = best
    w = xc.T @ (u @ (ut / (s + lam)[:, None]))
    return (lambda xte: (xte - mx) @ w + mt), t - resid, lam


def fda_problem(xtr: np.ndarray, lab: np.ndarray, classes: list[int], xte: np.ndarray) -> np.ndarray:
    """F の部品。classes（どれも学習の語にある）ごとの平均までの、縮めた共分散のマハラノビス距離の2乗。戻り値 [FDA_AS, 語, 組]。
    共分散 Σ（値の中のばらつきを全部の値でまとめたもの）は、語の数より次元が多くて特異なので、特異値分解を1回して、
    (1−a)Σ + a·t·I（t は Σ の対角の平均）の逆は、固有値だけ変えて出す。"""
    n, d = xtr.shape
    means = np.vstack([xtr[lab == c].mean(axis=0) for c in classes])
    pos = {c: i for i, c in enumerate(classes)}
    xc = xtr - means[[pos[c] for c in lab]]
    _, sv, vt = np.linalg.svd(xc, full_matrices=False)
    s = sv**2 / n
    t = max(float((xc**2).sum()) / (n * d), 1e-12)
    ws = [(1 - a) * s / ((1 - a) * s + a * t) for a in FDA_AS]
    chunks = []
    for start in range(0, len(xte), FDA_CHUNK):  # 語が少ないとき（ふつうの F）は、1回で全部
        xs = xte[start : start + FDA_CHUNK]
        proj = xs @ vt.T
        diff2 = (proj[:, None, :] - (means @ vt.T)[None, :, :]) ** 2
        eucl = (xs**2).sum(axis=1)[:, None] - 2 * xs @ means.T + (means**2).sum(axis=1)[None, :]
        chunks.append(np.stack([(eucl - diff2 @ w) / (a * t) for a, w in zip(FDA_AS, ws)]))
    return np.concatenate(chunks, axis=1) if chunks else np.zeros((len(FDA_AS), 0, len(classes)))


def fda_grid(attr, k, xtr, ytr, xte) -> np.ndarray:
    """F の点数 [a, 語, 値]。1つ選ぶ属性は −距離の2乗、複数選ぶ属性は（付かない側の距離の2乗 − 付く側の距離の2乗）。"""
    out = np.zeros((len(FDA_AS), len(xte), k))
    if ATTRS[attr]["type"] == "single":
        classes = sorted(set(int(v) for v in ytr))
        s = -fda_problem(xtr, ytr, classes, xte)
        out[:] = s.min(axis=2, keepdims=True) - 1  # 学習に無い値は、一番低くする
        out[:, :, classes] = s
        return out
    for j in range(k):
        lab = ytr[:, j].astype(int)
        if lab.min() == lab.max():  # 付く語か付かない語が無い値は、点数を付けない
            continue
        d2 = fda_problem(xtr, lab, [0, 1], xte)
        out[:, :, j] = d2[:, :, 0] - d2[:, :, 1]
    return out


def krr_fit(attr, k, xtr, ytr, xte):
    """G カーネルリッジ（RBF）。戻り値: (答える語の点数, 1つ抜きの点数)。γ と強さは、1つ抜きの誤差（式で出せる）が一番小さい組。"""
    t = as_matrix(attr, ytr, k).astype(np.float64)
    mt = t.mean(axis=0)
    tc = t - mt
    gram, gram_te = xtr @ xtr.T, xte @ xtr.T
    best = None
    for g in [KRR_GAMMAS[-1]] if SANITY else KRR_GAMMAS:
        s, u = np.linalg.eigh(np.exp(-g * (1 - gram)))
        s = np.clip(s, 0, None)
        ut = u.T @ tc
        for lam in RIDGE_LAMBDAS[:1] if SANITY else RIDGE_LAMBDAS:
            shrink = s / (s + lam)
            hdiag = ((u**2) * shrink).sum(axis=1)
            resid = (tc - u @ (shrink[:, None] * ut)) / np.clip(1 - hdiag, 1e-9, None)[:, None]
            err = float((resid**2).mean())
            if best is None or err < best[0]:
                best = (err, g, u @ (ut / (s + lam)[:, None]), resid)
    _, g, alpha, resid = best
    return np.exp(-g * (1 - gram_te)) @ alpha + mt, t - resid


def logit_grid(attr, k, xtr, ytr, xte) -> np.ndarray:
    """H ロジスティック回帰。点数はロジット [L2 の強さ, 語, 値]。1つ選ぶ属性はソフトマックス、複数選ぶ属性は値ごとのシグモイド。
    切片は罰しない。Nesterov の加速つきの勾配降下で、歩幅は 1/L。強い方から弱い方へ、前の重みから始める。"""
    n, d = xtr.shape
    single = ATTRS[attr]["type"] == "single"
    mx = xtr.mean(axis=0)  # 平均を引く（切片が吸収するので、モデルは同じ。収束が速くなる）
    xa = np.hstack([(xtr - mx) * LOGIT_SCALE, np.ones((n, 1))])
    xe = np.hstack([(xte - mx) * LOGIT_SCALE, np.ones((len(xte), 1))])
    t = np.eye(k)[ytr] if single else ytr.astype(np.float64)
    smax = float(np.linalg.eigvalsh(xa @ xa.T)[-1]) / n
    lip0 = (0.5 if single else 0.25) * smax
    out = np.zeros((len(LOGIT_L2S), len(xte), k))
    w = np.zeros((d + 1, k))
    for h in reversed(range(len(LOGIT_L2S))):
        lam = LOGIT_L2S[h]
        lip = lip0 + lam
        v, tk = w.copy(), 1.0
        for _ in range(LOGIT_ITERS):
            z = xa @ v
            if single:
                z = np.exp(z - z.max(axis=1, keepdims=True))
                p = z / z.sum(axis=1, keepdims=True)
            else:
                p = 1 / (1 + np.exp(-z))
            grad = xa.T @ (p - t) / n
            grad[:d] += lam * v[:d]
            w_new = v - grad / lip
            tk_new = (1 + np.sqrt(1 + 4 * tk * tk)) / 2
            v = w_new + (tk - 1) / tk_new * (w_new - w)
            change = float(np.abs(w_new - w).max())
            w, tk = w_new, tk_new
            if change < LOGIT_TOL:
                break
        out[h] = xe @ w
    return out


def hue_circle_fit(k, xtr, ytr, xte):
    """R 色相の円。色相環の10色を角度にして、無彩色でない語の (cos, sin) を E で当てる。無彩色は、全部の語で「無彩色か」を E で当て、
    境目は学習側の1つ抜きの予測で決める（F1 が一番高い境目）。戻り値: (答える語の点数, 学習側の語の内側の点数)。どちらも 語 × (色相環の数 + 1)。"""
    ring = len(HUE_RING)
    chrom = ytr < ring
    angle = 2 * np.pi * np.arange(ring) / ring
    dirs = np.stack([np.cos(angle), np.sin(angle)], axis=1)
    lams = RIDGE_LAMBDAS[:1] if SANITY else RIDGE_LAMBDAS
    ring_fn, loo_ring, _ = ridge_loo_fit(xtr[chrom], dirs[ytr[chrom]], lams)
    ach = (~chrom).astype(np.float64)
    ach_fn, loo_ach, _ = ridge_loo_fit(xtr, ach[:, None], lams)
    thr = best_threshold(loo_ach[:, 0], ach) if ach.any() else 2.0

    def build(p2: np.ndarray, a: np.ndarray) -> np.ndarray:
        s = np.empty((len(a), ring + 1))
        s[:, :ring] = p2 @ dirs.T
        s[:, ring] = s[:, :ring].max(axis=1) + (a - thr)  # 無彩色らしさが境目より上のときだけ、1位になる
        return s

    p2_tr = np.empty((len(xtr), 2))
    p2_tr[chrom] = loo_ring
    p2_tr[~chrom] = ring_fn(xtr[~chrom])
    return build(ring_fn(xte), ach_fn(xte)[:, 0]), build(p2_tr, loo_ach[:, 0])


def tuned_scores(method: str, attr: str, k: int, xtr, ytr, xte, rng, ids_tr=None, ids_te=None):
    """F・G・H・R・P・S・X・X+・M・Q の、(答える語の点数, 学習側の語の内側の点数)。強さなどは、学習側の語だけで1回選び、内側の点数にもそのまま使う。
    内側の点数は、F・H は学習側の中の交差検証（rng で組分け）、G・R は1つ抜き。--sanity のときは、内側の点数は None。
    ids_tr・ids_te（学習側・答える語の、DB の中の位置）は、P と M が使う。X・X+・M は、1つ抜きの点数を内側の点数にする（G と同じ）。"""
    xtr, xte = np.asarray(xtr, dtype=np.float64), np.asarray(xte, dtype=np.float64)
    if method == "P":
        test, oof = label_prop_scores(attr, k, ytr, ids_tr, ids_te, rng)
    elif method == "S":
        test, oof = self_train_scores(attr, k, xtr, ytr, xte, rng)
    elif method in ("X", "X+"):
        test, oof = axes_scores(attr, k, xtr, ytr, xte, method == "X+")
    elif method == "Q":
        test, oof = pos_scores(attr, k, xtr, ytr, xte)
    elif method == "M":
        test, oof = stacked_scores(attr, k, xtr, ytr, xte, rng, ids_tr, ids_te)
    elif method == "F":
        test, oof, _ = tuned_cv(fda_grid, attr, k, xtr, ytr, xte, rng)
    elif method == "H":
        test, oof, _ = tuned_cv(logit_grid, attr, k, xtr, ytr, xte, rng)
    elif method == "G":
        test, oof = krr_fit(attr, k, xtr, ytr, xte)
    elif method == "R":
        test, oof = hue_circle_fit(k, xtr, ytr, xte)
    else:
        raise ValueError(method)
    return test, oof


def tuned_timed(method, attr, k, x, y, tr, te, rkey, fold):
    """evaluate_once 用。同じ組・同じくり返しは取っておく（混ぜ方や kNN の k の比べで、取り直さない）。かかった時間は METHOD_TIME に足す。"""
    key = (attr, method, rkey, fold, hash(tr.tobytes()), hash(te.tobytes()), hash(y.tobytes()))
    if key not in TUNE_CACHE:
        start = time.perf_counter()
        ids = (CUR_IDS[tr], CUR_IDS[te]) if method in ("P", "M") else (None, None)  # P・M は、語の DB の中の位置が要る
        TUNE_CACHE[key] = tuned_scores(method, attr, k, x[tr], y[tr], x[te], method_rng(attr, method, rkey, fold), ids[0], ids[1])
        METHOD_TIME[method] = METHOD_TIME.get(method, 0.0) + time.perf_counter() - start
    return TUNE_CACHE[key]


# ---------- 段5: Q 品詞の手がかり ----------


def pos_groups_of(tag: str) -> list[str]:
    """JMdict の品詞の印1つが入る、まとまりの名前（どれにも入らない印は空）。vs 系は「する名詞」、vt・vi は他動詞・自動詞、それ以外の v は動詞。"""
    if tag == "vt":
        return ["他動詞"]
    if tag == "vi":
        return ["自動詞"]
    if tag.startswith("vs"):
        return ["する名詞"]
    if tag.startswith("v"):
        return ["動詞"]
    if tag in ("n", "pn") or tag.startswith("n-"):
        return ["名詞"]
    if tag in ("adj-i", "adj-ix"):
        return ["い形容詞"]
    if tag == "adj-na":
        return ["な形容詞"]
    if tag == "adj-no":
        return ["の形容詞"]
    if tag.startswith("adj"):
        return ["そのほかの形容詞"]
    if tag in ("adv", "adv-to"):
        return ["副詞"]
    if tag == "exp":
        return ["表現"]
    if tag in ("pref", "suf", "ctr"):
        return ["接頭・接尾・助数詞"]
    if tag in ("int", "conj", "prt", "unc") or tag.startswith(("aux", "cop")):
        return ["そのほか"]
    return []


def pos_flags(pos: str) -> list[float]:
    """pos（`n|vs|vt` のように、印を | でつないだもの。空なら全部 0）の、まとまりごとの 0/1。1つの語に複数付いてよい。"""
    on = {g for tag in (pos or "").split("|") if tag for g in pos_groups_of(tag)}
    return [1.0 if g in on else 0.0 for g in POS_GROUPS]


def pos_matrix(words: list[str]) -> np.ndarray:
    """DB の全部の語（words の並び）の品詞の印（語の数 × まとまりの数。0/1）。words.attrs の pos を使う。pos の無い語（使う人が足した語）は全部 0。"""
    with db.connect() as conn:
        found = {r["text"]: r["attrs"] for r in conn.execute("SELECT text, attrs FROM words").fetchall()}
    out = np.zeros((len(words), len(POS_GROUPS)))
    for i, w in enumerate(words):
        try:
            pos = json.loads(found.get(w) or "{}").get("pos", "")
        except (ValueError, AttributeError):
            pos = ""
        out[i] = pos_flags(pos)
    return out


def q_flags(v: np.ndarray) -> np.ndarray:
    """ベクトルの行（DB の語のベクトルそのもの）に対応する、品詞の印。Q は、x の行が DB のどの語かを、ベクトルの中身で引く
    （方法の関数に、語の位置を渡さなくて済むように。DB_CTX["vectors"] と同じ前処理のベクトルが要る）。"""
    ctx = DB_CTX
    if "q_flags" not in ctx:
        vecs = ctx["vectors"]
        keys = {hash(r.tobytes()): i for i, r in enumerate(np.ascontiguousarray(vecs))}
        if len(keys) != len(vecs):
            raise SystemExit("Q: DB に、同じベクトルの語があります。品詞をベクトルで引けません")
        ctx["q_keys"], ctx["q_flags"] = keys, pos_matrix(ctx["words"])
    vecs = ctx["vectors"]
    rows = np.ascontiguousarray(np.asarray(v, dtype=vecs.dtype))
    try:
        ids = [ctx["q_keys"][hash(r.tobytes())] for r in rows]
    except KeyError:
        raise SystemExit("Q: DB の語のベクトルでない行があります（前処理が DB_CTX と違う）") from None
    return ctx["q_flags"][ids] if ids else np.zeros((0, len(POS_GROUPS)))


def pos_scores(attr: str, k: int, xtr, ytr, xte):
    """Q。語のベクトルと品詞の印（まとまりごとの 0/1。列ごとにそろえず、倍率も掛けない）を並べたものを、E（リッジ回帰。1つ抜きの誤差で強さを選ぶ）の入力にする。
    戻り値: (答える語の点数, 学習側の語の1つ抜きの点数)。X+ と同じ作り。"""
    feat = lambda v: np.hstack([v, q_flags(v)])  # noqa: E731
    fn, loo, _ = ridge_loo_fit(feat(xtr), as_matrix(attr, ytr, k).astype(np.float64), RIDGE_LAMBDAS[:1] if SANITY else RIDGE_LAMBDAS)
    return fn(feat(xte)), loo


# ---------- 段3: P ラベル伝播・S 自己学習（正解の無い語も使う） ----------


def graph_path(prefix: str) -> Path:
    return DATA_DIR / (f"attr_graph_{prefix}" + ("_cl2n" if PREP == "cl2n" else "") + ".npz")


def build_graph(vectors: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """語ごとに、近い GRAPH_K 語（自分を除く）を結ぶ。戻り値: (近い語の番号 (語の数, K)・近い順, 重み (語の数, K))。
    重みは近さ（cos。負は0）を、足して 1 になるようにそろえたもの。1024語ずつ行列を掛けて、上位を取る。"""
    v = vectors.astype(np.float32)
    n = len(v)
    idx = np.zeros((n, GRAPH_K), dtype=np.int32)
    sims_top = np.zeros((n, GRAPH_K), dtype=np.float32)
    for start in range(0, n, 1024):
        end = min(start + 1024, n)
        sims = v[start:end] @ v.T
        sims[np.arange(end - start), np.arange(start, end)] = -np.inf  # 自分は結ばない
        top = np.argpartition(-sims, GRAPH_K, axis=1)[:, :GRAPH_K]
        vals = np.take_along_axis(sims, top, axis=1)
        order = np.argsort(-vals, axis=1, kind="stable")
        idx[start:end] = np.take_along_axis(top, order, axis=1)
        sims_top[start:end] = np.take_along_axis(vals, order, axis=1)
    w = np.clip(sims_top, 0, None).astype(np.float64)
    total = w.sum(axis=1, keepdims=True)
    w = np.where(total > 1e-12, w / np.where(total > 1e-12, total, 1.0), 1.0 / GRAPH_K)  # 全部が負のときは、同じ重み
    return idx, w.astype(np.float32)


def get_graph() -> tuple[np.ndarray, np.ndarray]:
    """P の網。語の並びとモデル名が同じなら、取り置いた npz を読み直す（load_vectors の npz と同じ形）。"""
    if "graph" not in DB_CTX:
        start = time.perf_counter()
        words, prefix, model = DB_CTX["words"], DB_CTX["prefix"], config.embed_model()
        path, graph = graph_path(prefix), None
        if path.exists():
            data = np.load(path, allow_pickle=False)
            if list(data["words"]) == words and str(data["model"]) == model and data["idx"].shape[1] == GRAPH_K:
                graph = (data["idx"], data["wts"])
        if graph is None:
            print(f"P の網（{len(words)}語・近い{GRAPH_K}語）を作ります")
            graph = build_graph(DB_CTX["vectors"])
            np.savez(path, words=np.array(words), model=np.array(model), idx=graph[0], wts=graph[1])
        DB_CTX["graph"] = graph
        GRAPH_TIME[0] += time.perf_counter() - start
    return DB_CTX["graph"]


def propagate(idx: np.ndarray, wts: np.ndarray, seeds: np.ndarray, y0: np.ndarray, alphas: np.ndarray) -> np.ndarray:
    """ラベル伝播。種の語（seeds。DB の中の位置）の正解 y0（種の数 × c）と、「正解がある重み」（種だけ 1）を、網の上で広げる。
    F ← α·(網の重み付き平均 F) + (1−α)·Y0 を PROP_ITERS 回。α ごとに同時に計算する。戻り値: (語の数, αの数, c + 1)。最後の列が L（正解がある重み）。"""
    n, c = len(idx), y0.shape[1]
    y = np.zeros((n, 1, c + 1), dtype=np.float32)
    y[seeds, 0, :c] = y0
    y[seeds, 0, c] = 1.0
    a = alphas.astype(np.float32)[None, :, None]
    f = np.broadcast_to(y, (n, len(alphas), c + 1)).copy()
    for _ in range(PROP_ITERS):
        acc = wts[:, 0, None, None] * f[idx[:, 0]]
        for j in range(1, idx.shape[1]):
            acc += wts[:, j, None, None] * f[idx[:, j]]
        f = a * acc + (1 - a) * y
    return f


def prop_scores(f: np.ndarray, rows: np.ndarray, base_row: np.ndarray) -> np.ndarray:
    """広げた結果から、語（DB の中の位置 rows）の点数 F / L を出す。L がほぼ 0 の語は base_row（学習側の平均）。戻り値: (αの数, 語の数, c)。"""
    g = f[rows]
    c = g.shape[2] - 1
    low = g[:, :, c : c + 1] <= PROP_MIN_L
    s = np.where(low, base_row.astype(np.float32), g[:, :, :c] / np.where(low, 1.0, g[:, :, c : c + 1]))
    return s.transpose(1, 0, 2).astype(np.float64)


def inner_value_p(attr: str, s: np.ndarray, y: np.ndarray, k: int) -> float:
    """α を選ぶ数（大きいほど良い）。1つ選ぶ＝κ、複数選ぶ＝値ごとの AUC の平均（inner_value）、数の属性＝相関。"""
    if ATTRS[attr]["type"] == "number":
        return float(np.corrcoef(s[:, 0], y)[0, 1]) if s[:, 0].std() > 1e-12 and y.std() > 1e-12 else 0.0
    return inner_value(attr, s, y, k)


def label_prop_scores(attr: str, k: int, ytr: np.ndarray, ids_tr: np.ndarray, ids_te: np.ndarray, rng: np.random.Generator):
    """P ラベル伝播。種は学習側の語（答える語・内側で隠した語は種に入れない）。α は、学習側の中の4分割で、隠した組を広げて当てた点数で選ぶ。
    全部の型（1つ選ぶ・複数選ぶ・数）で、正解の広がり F を「正解がある重み」L で割る。戻り値: (答える語の点数, 学習側の語の内側の点数)。"""
    idx, wts = get_graph()
    alphas = np.array(PROP_ALPHAS)
    t = as_matrix(attr, ytr, k).astype(np.float32)
    folds = make_folds(len(ytr), ytr if ATTRS[attr]["type"] == "single" else None, INNER_FOLDS, rng)
    oofs = np.zeros((len(alphas), len(ytr), t.shape[1]))
    for f in range(INNER_FOLDS):
        trn = folds != f
        spread = propagate(idx, wts, ids_tr[trn], t[trn], alphas)
        oofs[:, ~trn] = prop_scores(spread, ids_tr[~trn], t[trn].mean(axis=0))
    best, best_v = 0, inner_value_p(attr, oofs[0], ytr, k)
    for h in range(1, len(alphas)):
        v = inner_value_p(attr, oofs[h], ytr, k)
        if v > best_v:
            best, best_v = h, v
    spread = propagate(idx, wts, ids_tr, t, alphas)
    return prop_scores(spread, ids_te, t.mean(axis=0))[best], oofs[best]


def base_scores(base: str, attr: str, k: int, xtr, ytr, xte, rng):
    """S の土台。(答える語の点数, 学習側の語の内側の点数)。F・G・H は tuned_scores、C・D・E は score と oof_scores。"""
    if base in ("F", "G", "H"):
        return tuned_scores(base, attr, k, xtr, ytr, xte, rng)
    return score(base, attr, k, {}, xtr, ytr, xte), oof_scores(base, attr, k, {}, xtr, ytr, rng)


def pseudo_labels(attr: str, k: int, ytr: np.ndarray, oof: np.ndarray, s_pool: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """自信の上位を仮の正解にする。戻り値: (選んだ語の、正解の無い語の中での番号, その語の仮の正解)。値ごとの数は、学習側のその値の語の数まで。
    1つ選ぶ: 自信は1位と2位の点数の差。仮の正解は1位の値（値 j の候補は、1位が j の語）。
    複数選ぶ: 自信は点数と境目の差（境目は fit_decoder と同じく、学習側の内側の点数で決める）。値 j の上位を「付く」にして、その語のほかの値は今の答え（decode）。
    1つの語が複数の値の上位に入ったら、1つにまとめる。"""
    if ATTRS[attr]["type"] == "single":
        order = np.argsort(-s_pool, axis=1, kind="stable")[:, :2]
        rows = np.arange(len(s_pool))
        best = order[:, 0]
        margin = s_pool[rows, best] - s_pool[rows, order[:, 1]]
        picked, labels = [], []
        for j in range(k):
            n_j = int((ytr == j).sum())
            cand = np.flatnonzero(best == j)
            top = cand[np.argsort(-margin[cand], kind="stable")[:n_j]]
            picked.append(top)
            labels.append(np.full(len(top), j))
        return np.concatenate(picked), np.concatenate(labels)
    thr = fit_decoder(attr, oof, ytr)
    lab = decode(attr, thr, s_pool)
    conf = s_pool - np.array(thr)
    chosen = np.zeros(len(s_pool), dtype=bool)
    for j in range(k):
        top = np.argsort(-conf[:, j], kind="stable")[: int(ytr[:, j].sum())]
        lab[top, j] = 1
        chosen[top] = True
    picked = np.flatnonzero(chosen)
    return picked, lab[picked]


def self_train(attr, k, base, xtr, ytr, pool, xte, rng_a, rng_b):
    """S 自己学習の1回。土台を学習側で学ぶ → 正解の無い語（pool）に点数を出す → 自信の上位を仮の正解にする → 学習側＋仮の正解で土台を学び直す → xte に点数を出す。
    戻り値: (xte の点数, 1回目の土台の、学習側の語の内側の点数)。"""
    s_pool, oof = base_scores(base, attr, k, xtr, ytr, pool, rng_a)
    picked, labels = pseudo_labels(attr, k, ytr, oof, s_pool)
    xa = np.vstack([xtr, pool[picked]])
    ya = np.concatenate([ytr, labels]) if ATTRS[attr]["type"] == "single" else np.vstack([ytr, labels])
    test, _ = base_scores(base, attr, k, xa, ya, xte, rng_b)
    return test, oof


def self_train_scores(attr: str, k: int, xtr: np.ndarray, ytr: np.ndarray, xte: np.ndarray, rng: np.random.Generator):
    """S 自己学習。戻り値: (答える語の点数, 学習側の語の内側の点数)。
    内側の点数は、S_OOF が inner なら、学習側の中の4分割ごとに、同じ自己学習をして出す（隠した組の点数）。base なら、1回目の土台の内側の点数で代わりにする。"""
    if CUR_POOL is None:
        raise SystemExit("S の、正解の無い語のベクトルがありません（eval だけで使えます）")
    base = S_BASE[attr]

    def sub() -> np.random.Generator:
        return np.random.default_rng(rng.integers(0, 2**32, size=4))

    test, oof = self_train(attr, k, base, xtr, ytr, CUR_POOL, xte, sub(), sub())
    if S_OOF == "base":
        return test, oof
    folds = make_folds(len(xtr), ytr if ATTRS[attr]["type"] == "single" else None, INNER_FOLDS, sub())
    inner = None
    for f in range(INNER_FOLDS):
        trn, hold = folds != f, folds == f
        s, _ = self_train(attr, k, base, xtr[trn], ytr[trn], CUR_POOL, xtr[hold], sub(), sub())
        if inner is None:
            inner = np.zeros((len(xtr), s.shape[1]))
        inner[hold] = s
    return test, inner


# ---------- 段4: X・X+ 反対の言葉の軸（POLAR）・M 属性どうしの2段 ----------


def axis_matrix(prefix: str, cache: dict) -> np.ndarray | None:
    """X・X+ の軸。attr_axes.json の組ごとに、2つの言葉のベクトル（値の言葉と同じ前置き。cl2n なら平均を引いたもの）の差を、長さ1にしたもの。
    戻り値: (組の数, 次元)。embedder が使えなければ None。言葉のベクトルは cache（text_anchors と同じ）に取っておく。"""
    pairs = json.loads(AXES_PATH.read_text(encoding="utf-8"))["axes"]
    pre = PREFIXES[prefix][1]
    texts = [pre + p[side] for p in pairs for side in ("pos", "neg")]
    todo = sorted({t for t in texts if t not in cache})
    if todo:
        vectors = embed_many(todo)
        if vectors is None:
            return None
        cache.update(zip(todo, vectors))
    unit = lambda t: normalize(prep_text(normalize(cache[t].astype(np.float64)), prefix))  # noqa: E731
    return normalize(np.vstack([unit(pre + p["pos"]) - unit(pre + p["neg"]) for p in pairs]))


def axes_scores(attr: str, k: int, xtr, ytr, xte, plus: bool):
    """X・X+。X は、語のベクトルを軸に写した数だけ（語の数 × 組の数）、X+ は、ベクトルと写した数を並べたもの（列ごとにそろえない）を、
    E（リッジ回帰。1つ抜きの誤差で強さを選ぶ）の入力にする。戻り値: (答える語の点数, 学習側の語の1つ抜きの点数)。"""
    axes = DB_CTX["axes"]
    feat = (lambda v: np.hstack([v, v @ axes.T])) if plus else (lambda v: v @ axes.T)
    fn, loo, _ = ridge_loo_fit(feat(xtr), as_matrix(attr, ytr, k).astype(np.float64), RIDGE_LAMBDAS[:1] if SANITY else RIDGE_LAMBDAS)
    return fn(feat(xte)), loo


def m_base_scores(attr: str, k: int, xtr, ytr, xte) -> np.ndarray:
    """M の1段目の点数（E か G。--m-base）。"""
    return krr_fit(attr, k, xtr, ytr, xte)[0] if M_BASE == "G" else score("E", attr, k, {}, xtr, ytr, xte)


def m_cv_scores(attr: str, k: int, x, y, n_folds: int, rng: np.random.Generator) -> np.ndarray:
    """交差検証の、答え合わせ側の点数を並べたもの（どの語も、自分の正解を見ない）。"""
    folds = make_folds(len(x), y if ATTRS[attr]["type"] == "single" else None, n_folds, rng)
    out = None
    for f in range(n_folds):
        tr, te = folds != f, folds == f
        s = m_base_scores(attr, k, x[tr], y[tr], x[te])
        if out is None:
            out = np.zeros((len(x), s.shape[1]))
        out[te] = s
    return out


def m_stage1(all_rows: list[dict[str, str]], all_x: np.ndarray) -> dict:
    """M の1段目。9つの属性それぞれで、DB の全部の語に点数を出す（1つ選ぶ・複数選ぶ＝値の数の列、数＝1列。全部で約38列）。
    その属性の正解が付いた語は、5分割の交差検証の答え合わせ側の点数、付いていない語は、付いた語の全部で学んだ点数。
    組分けは、今の rng と別の乱数。どの属性を --attrs で選んでも、9つ全部で出す。戻り値: {"s1": (語の数, 列の数), "cols": {属性: (はじめ, 終わり)}}。"""
    vectors = DB_CTX["vectors"].astype(np.float64)
    blocks, cols, start = [], {}, 0
    for attr in (a for a in ATTRS if not ATTRS[a].get("hidden")):
        rows, x = labeled_only(attr, all_rows, all_x)
        values = attr_values(attr, rows)
        y, k = make_target(attr, rows, values), len(values)
        ids = np.array([DB_CTX["index"][r["word"]] for r in rows])
        rng = np.random.default_rng([SEED, list(ATTRS).index(attr), FOLD_SEED, 1000001, 0, METHOD_IDS["M"]])
        x = np.asarray(x, dtype=np.float64)
        block = m_base_scores(attr, k, x, y, vectors)  # 付いていない語は、付いた語の全部で学んだ点数
        block[ids] = m_cv_scores(attr, k, x, y, FOLDS, rng)  # 付いた語は、答え合わせ側の点数
        blocks.append(block.astype(np.float32))
        cols[attr] = (start, start + block.shape[1])
        start += block.shape[1]
    return {"s1": np.hstack(blocks), "cols": cols}


def stacked_scores(attr: str, k: int, xtr, ytr, xte, rng, ids_tr, ids_te):
    """M の2段目。その属性自身の列だけは、学習側の語だけから出し直す（学習側の語は、学習側の中の交差検証の答え合わせ側の点数、答える語は、学習側の全部で学んだ点数）。
    ほかの属性の列は、1段目のもの。全部の列を、学習側の平均と標準偏差でそろえて（点数の列なので、そろえてよい）、E（リッジ回帰）で当てる。
    戻り値: (答える語の点数, 学習側の語の1つ抜きの点数)。"""
    m1 = DB_CTX["m1"]
    lo, hi = m1["cols"][attr]
    others = np.r_[0:lo, hi : m1["s1"].shape[1]]
    own_tr = m_cv_scores(attr, k, xtr, ytr, INNER_FOLDS, rng)
    own_te = m_base_scores(attr, k, xtr, ytr, xte)
    f_tr = np.hstack([own_tr, m1["s1"][ids_tr][:, others].astype(np.float64)])
    f_te = np.hstack([own_te, m1["s1"][ids_te][:, others].astype(np.float64)])
    mu, sd = f_tr.mean(axis=0), f_tr.std(axis=0)
    sd[sd < 1e-12] = 1.0
    fn, loo, _ = ridge_loo_fit((f_tr - mu) / sd, as_matrix(attr, ytr, k).astype(np.float64), RIDGE_LAMBDAS)
    return fn((f_te - mu) / sd), loo


def set_attr_context(attr: str, rows: list[dict[str, str]]) -> None:
    """P・S が使う、今の属性の語の位置（P）と、正解の無い語のベクトル（S）を決める。eval で、属性ごとに呼ぶ。"""
    global CUR_IDS, CUR_POOL
    CUR_IDS = np.array([DB_CTX["index"][r["word"]] for r in rows])
    CUR_POOL = None
    if "P" in BASE_METHODS:
        get_graph()  # 網を作る・読む時間を、P の時間に入れないため、先に用意する
    if "S" in BASE_METHODS and applicable("S", attr):
        pool_ids = np.setdiff1d(np.arange(len(DB_CTX["words"])), CUR_IDS)
        CUR_POOL = DB_CTX["vectors"][pool_ids].astype(np.float64)


# ---------- 点数から答えへ（学習用の語で決める） ----------


def best_threshold(s: np.ndarray, y: np.ndarray) -> float:
    """F1 が一番高くなる境目。"""
    order = np.argsort(-s)
    ss, yy = s[order], y[order]
    tp = np.cumsum(yy)
    f1 = 2 * tp / (np.arange(1, len(yy) + 1) + yy.sum() + 1e-9)
    i = int(np.argmax(f1))
    nxt = ss[i + 1] if i + 1 < len(ss) else ss[i] - 1
    return float((ss[i] + nxt) / 2)


def fit_decoder(attr: str, s: np.ndarray, y: np.ndarray):
    kind = ATTRS[attr]["type"]
    if kind == "single":
        return None
    if kind == "multi":
        return [best_threshold(s[:, j], y[:, j]) for j in range(s.shape[1])]
    x = s[:, 0]
    if x.std() < 1e-12:
        return (0.0, float(y.mean()))
    a, b = np.polyfit(x, y, 1)
    return (float(a), float(b))


def decode(attr: str, params, s: np.ndarray) -> np.ndarray:
    info = ATTRS[attr]
    if info["type"] == "single":
        return s.argmax(axis=1)
    if info["type"] == "multi":
        p = (s > np.array(params)).astype(float)
        if info.get("at_least_one"):
            empty = p.sum(axis=1) == 0
            p[empty, s[empty].argmax(axis=1)] = 1
        return p
    low, high = info["range"]
    v = np.clip(params[0] * s[:, 0] + params[1], low, high)
    return np.round(v / info["step"]) * info["step"]


# ---------- 測る ----------


def kappa(pred: np.ndarray, y: np.ndarray, k: int) -> float:
    """Cohen の κ。偶然に一致する分を除いた一致の度合い（1 で完全に一致、0 で偶然と同じ）。"""
    po = float((pred == y).mean())
    pe = float(sum((pred == j).mean() * (y == j).mean() for j in range(k)))
    return (po - pe) / (1 - pe) if pe < 1 else 0.0


def metrics(attr: str, pred: np.ndarray, y: np.ndarray, values: list[str]) -> dict:
    kind = ATTRS[attr]["type"]
    if kind == "single":
        present = [j for j in range(len(values)) if (y == j).any()]
        recall = {values[j]: float((pred[y == j] == j).mean()) for j in present}
        out = {"正解率": float((pred == y).mean()), "値ごとの正解率の平均": float(np.mean(list(recall.values()))), "値ごとの正解率": recall,
               "κ": kappa(pred.astype(int), y, len(values)),
               "値ごとのκ": {values[j]: kappa((pred == j).astype(int), (y == j).astype(int), 2) for j in present}}
        if attr == "hue":
            ring = len(HUE_RING)
            near = []
            for p, t in zip(pred, y):
                if p >= ring or t >= ring:
                    near.append(p == t)
                else:
                    d = abs(int(p) - int(t))
                    near.append(min(d, ring - d) <= 1)
            out["隣までの正解率"] = float(np.mean(near))
        return out
    if kind == "multi":
        f1 = {}
        for j, v in enumerate(values):
            tp = float((pred[:, j] * y[:, j]).sum())
            denom = float(pred[:, j].sum() + y[:, j].sum())
            f1[v] = 2 * tp / denom if denom else 0.0
        kap = {v: kappa(pred[:, j], y[:, j], 2) for j, v in enumerate(values)}
        return {"F1の平均": float(np.mean(list(f1.values()))), "F1": f1, "全部一致": float((pred == y).all(axis=1).mean()),
                "κの平均": float(np.mean(list(kap.values()))), "κ": kap}
    corr = float(np.corrcoef(pred, y)[0, 1]) if pred.std() > 0 else 0.0
    return {"平均の誤差": float(np.abs(pred - y).mean()), "相関": corr}


def main_spec(attr: str) -> tuple[str, bool]:
    """選ぶ数の名前と、大きいほど良いか（--select で変わる）。"""
    return (KAPPA_METRIC if SELECT == "kappa" else MAIN_METRIC)[ATTRS[attr]["type"]]


def main_value(attr: str, m: dict) -> float:
    return m[main_spec(attr)[0]]


def better(attr: str, a: float, b: float) -> bool:
    return a > b if main_spec(attr)[1] else a < b


# ---------- 交差検証 ----------


def attr_rng(attr: str) -> np.random.Generator:
    """属性ごとの乱数。どの属性を一緒に動かしても、同じ組分けになるように。"""
    if FOLD_SEED == 1:
        return np.random.default_rng([SEED, list(ATTRS).index(attr)])
    return np.random.default_rng([SEED, list(ATTRS).index(attr), FOLD_SEED])


def make_folds(n: int, strat: np.ndarray | None, k: int, rng: np.random.Generator) -> np.ndarray:
    """語ごとの組の番号。1つ選ぶ属性は、値ごとに組へ均等に配る（少ない値が1つの組に固まらないように）。"""
    fold = np.zeros(n, dtype=int)
    groups = [np.arange(n)] if strat is None else [np.flatnonzero(strat == v) for v in np.unique(strat)]
    offset = int(rng.integers(k))
    for g in groups:
        g = rng.permutation(g)
        fold[g] = (np.arange(len(g)) + offset) % k
        offset = (offset + len(g)) % k
    return fold


def blend_configs(methods: list[str]) -> list[tuple[str, ...]]:
    configs = [tuple(c) for c in itertools.combinations(methods, 2)]
    if len(methods) > 2:
        configs.append(tuple(methods))
    return configs


def weight_options(config: tuple[str, ...]) -> list[np.ndarray]:
    if len(config) == 2:
        return [np.array([w, 1 - w]) for w in WEIGHT_GRID]
    return [np.array(w) for w in itertools.product(WEIGHT_GRID, repeat=len(config)) if sum(w) > 0]


def zstats(s: np.ndarray) -> tuple[float, float]:
    sd = float(s.std())
    return float(s.mean()), sd if sd > 1e-12 else 1.0


def choose_blend(attr, config, oof, ytr, values):
    """学習用の語（の内側の交差検証の点数）だけで、混ぜる重みと、答えへの変え方を決める。"""
    stats = {m: zstats(oof[m]) for m in config}
    z = {m: (oof[m] - stats[m][0]) / stats[m][1] for m in config}
    best = None
    for w in weight_options(config):
        s = sum(wi * z[m] for wi, m in zip(w, config))
        params = fit_decoder(attr, s, ytr)
        value = main_value(attr, metrics(attr, decode(attr, params, s), ytr, values))
        if best is None or better(attr, value, best[0]):
            best = (value, w, params)
    return stats, best[1], best[2]


def apply_blend(attr, config, stats, w, params, scores):
    s = sum(wi * (scores[m] - stats[m][0]) / stats[m][1] for wi, m in zip(w, config))
    return decode(attr, params, s), s


def oof_scores(method, attr, k, anchors, x, y, rng) -> np.ndarray:
    """交差検証の、答え合わせ側の点数を並べたもの（どの語も、自分を学習に使わずに出した点数）。"""
    if method in ("A", "B"):
        return score(method, attr, k, anchors, x, y, x)
    if method in NEW_METHODS:  # 今の rng は使わない（A〜E の組分けがずれないように）
        return tuned_scores(method, attr, k, x, y, x[:0], method_rng(attr, method, 0, 0))[1]
    strat = y if ATTRS[attr]["type"] == "single" else None
    folds = make_folds(len(x), strat, INNER_FOLDS, rng)
    out = None
    for f in range(INNER_FOLDS):
        tr, te = folds != f, folds == f
        s = score(method, attr, k, anchors, x[tr], y[tr], x[te])
        if out is None:
            out = np.zeros((len(x), s.shape[1]))
        out[te] = s
    return out


def compare_knn(attr, x, y, values, anchors, methods, rng, ks: list[int]) -> tuple[list[dict], int]:
    """方法 D を k ごとに比べる。乱数の状態をそろえるので、k=KNN_K の数は、ふつうの D と同じになる。"""
    state = copy.deepcopy(rng.bit_generator.state)
    rows = []
    for k_ in ks:
        name = "D" if k_ == KNN_K else f"D{k_}"
        ms = [name if m == "D" else m for m in methods]
        r = np.random.default_rng()
        r.bit_generator.state = copy.deepcopy(state)
        runs = [evaluate_once(attr, x, y, values, anchors, ms, r, configs=[(name,)]) for _ in range(REPEATS)]
        mains = [main_value(attr, run[0]["metrics"]) for run in runs]
        rows.append({"k": k_, "config": name, "metrics": average_metrics([run[0]["metrics"] for run in runs]), "揺れ": float(np.std(mains))})
    best = rows[0]
    for row in rows[1:]:
        if better(attr, main_value(attr, row["metrics"]), main_value(attr, best["metrics"])):
            best = row
    return rows, best["k"]


def top_blend_configs(attr, methods: list[str], singles: list[dict]) -> list[tuple[str, ...]]:
    """--blend top: 単独の方法を --select の数で並べ、上位4つの2つずつ（6組）と上位3つ全部を混ぜる。singles は、くり返しごとの結果（基準・単独の方法の順）。"""
    higher = main_spec(attr)[1]
    scores = {m: float(np.mean([main_value(attr, run[1 + i]["metrics"]) for run in singles])) for i, m in enumerate(methods)}
    ranked = sorted(methods, key=lambda m: -scores[m] if higher else scores[m])  # 同点は、方法の並びの順
    order = lambda names: tuple(sorted(names, key=methods.index))  # 名前を、方法の並びの順にそろえる
    configs = [order(c) for c in itertools.combinations(ranked[:4], 2)]
    if len(ranked) >= 3:
        configs.append(order(ranked[:3]))
    return configs


def evaluate_attr(attr, x, y, values, anchors, sanity: bool, rng, knn_ks: list[int] | None = None, subset: np.ndarray | None = None) -> tuple[list[dict], list[dict]]:
    """方法ごとの結果と、k ごとの D の結果（knn_ks を渡したときだけ）。混ぜ方には、一番よかった k の D を使う。
    subset（語ごとの True・False）を渡すと、その語だけで測った数も「200語だけ」に入れる。"""
    k = len(values)
    methods = usable_methods(attr, anchors)
    knn_rows: list[dict] = []
    if knn_ks and not sanity and "D" in methods:
        knn_rows, best_k = compare_knn(attr, x, y, values, anchors, methods, rng, knn_ks)
        if best_k != KNN_K:
            methods = [f"D{best_k}" if m == "D" else m for m in methods]
    if sanity:
        out = []
        for m in ["C", "E"] + [m for m in methods if m in NEW_METHODS and m not in ("P", "S", "M")]:  # P・S は、答え合わせの語を隠す作りなので、M は DB の語の位置が要るので、飛ばす
            s = score(m, attr, k, anchors, x, y, x)
            pred = decode(attr, fit_decoder(attr, s, y), s)
            out.append({"config": m, "metrics": metrics(attr, pred, y, values)})
        return out, []
    if BLEND == "top":
        # 単独の方法を全部のくり返しで測って並べ、同じ乱数の状態（＝同じ組分け）に戻して、上位の混ぜ方を測る
        state = copy.deepcopy(rng.bit_generator.state)
        singles_only = [(BASELINE,)] + [(m,) for m in methods]
        ranking_runs = [evaluate_once(attr, x, y, values, anchors, methods, rng, configs=singles_only) for _ in range(REPEATS)]
        configs = singles_only + top_blend_configs(attr, methods, ranking_runs)
        rng.bit_generator.state = state
        runs = [evaluate_once(attr, x, y, values, anchors, methods, rng, configs=configs) for _ in range(REPEATS)]
    else:
        runs = [evaluate_once(attr, x, y, values, anchors, methods, rng) for _ in range(REPEATS)]
    return summarize_runs(attr, runs, y, values, subset), knn_rows


def summarize_runs(attr, runs: list[list[dict]], y, values, subset: np.ndarray | None) -> list[dict]:
    """くり返しごとの結果（evaluate_once の戻り値のリスト）を、方法ごとの1行にまとめる（数は平均、揺れは標準偏差）。"""
    results = []
    for i, first in enumerate(runs[0]):
        mains = [main_value(attr, run[i]["metrics"]) for run in runs]
        row = dict(first)  # 推定（混同表）と重みは1回目のもの
        row["metrics"] = average_metrics([run[i]["metrics"] for run in runs])
        row["揺れ"] = float(np.std(mains))
        if subset is not None:
            row["200語だけ"] = average_metrics([metrics(attr, run[i]["pred"][subset], y[subset], values) for run in runs])
        results.append(row)
    return results


def evaluate_fixed(attr, x, y, values, anchors, config_name: str, subset: np.ndarray | None) -> tuple[list[dict], list[list[dict]]]:
    """eval --use: 決めた方法の組（config_name。例 B+E・D20+E・X+）と基準だけを測る（混ぜ方の重みは、その組で学習側が決める）。
    くり返しごとの組分けは、方法の組に関わらず同じ（くり返しごとに別の乱数 [SEED, 属性の番号, 組分けの種, 3000000, くり返しの番号]。
    今の rng は使わない）。だから、別の方法の組どうしを、同じ組分けで比べられる。"""
    names = tuple(split_config(config_name))
    for m in names:
        if m in ("A", "B") and m not in anchors:
            raise SystemExit(f"{attr}: 方法 {m} の目印のベクトルがありません（embedder が使えません）")
        if m in ("X", "X+") and "axes" not in DB_CTX:
            raise SystemExit(f"{attr}: 方法 {m} の軸がありません")
        if m not in KNOWN_METHODS and not is_knn(m):
            raise SystemExit(f"知らない方法です: {m}")
        if not applicable(m, attr):
            raise SystemExit(f"{attr}: 方法 {m} は、この属性では使えません")
    configs = [(BASELINE,), names]
    runs = []
    for r in range(REPEATS):
        rng = np.random.default_rng([SEED, list(ATTRS).index(attr), FOLD_SEED, 3000000, r])
        runs.append(evaluate_once(attr, x, y, values, anchors, list(names), rng, configs=configs))
    return summarize_runs(attr, runs, y, values, subset), runs


def average_metrics(items: list[dict]) -> dict:
    out = {}
    for key, value in items[0].items():
        if isinstance(value, dict):
            out[key] = average_metrics([it[key] for it in items])
        else:
            out[key] = float(np.mean([it[key] for it in items]))
    return out


def evaluate_once(attr, x, y, values, anchors, methods, rng, configs=None, keep=None) -> list[dict]:
    """5分割の交差検証を1回。keep(組の番号, 学習側の語の番号) を渡すと、学習に使う語をしぼる（curve 用）。"""
    k = len(values)
    strat = y if ATTRS[attr]["type"] == "single" else None
    rkey = state_key(rng)  # F・G・H・R の乱数の種に使う（くり返しごとに違う。rng は進めない）
    folds = make_folds(len(x), strat, FOLDS, rng)
    per_fold = []
    for f in range(FOLDS):
        tr, te = np.flatnonzero(folds != f), folds == f
        if keep is not None:
            tr = keep(f, tr)
        tuned = {m: tuned_timed(m, attr, k, x, y, tr, te, rkey, f) for m in methods if m in NEW_METHODS}
        test = {m: tuned[m][0] if m in tuned else score(m, attr, k, anchors, x[tr], y[tr], x[te]) for m in methods + [BASELINE]}
        oof = {m: tuned[m][1] if m in tuned else oof_scores(m, attr, k, anchors, x[tr], y[tr], rng) for m in methods + [BASELINE]}
        per_fold.append((tr, te, test, oof))

    if configs is None:
        configs = [(BASELINE,)] + [(m,) for m in methods] + blend_configs(methods)
    results = []
    single = ATTRS[attr]["type"] == "single"
    for config_ in configs:
        pred = np.zeros_like(y, dtype=float)
        scores = np.zeros((len(y), k)) if single else None  # 答えを決めた点数（1つ選ぶ属性。自信を測る field 用）
        conf = np.zeros(len(y)) if CONF else None  # 語ごとの自信（--coverage）
        weights = []
        for tr, te, test, oof in per_fold:
            if len(config_) == 1:
                m = config_[0]
                params = fit_decoder(attr, oof[m], y[tr])
                pred[te] = decode(attr, params, test[m])
                s_ = test[m]
            else:
                stats, w, params = choose_blend(attr, config_, oof, y[tr], values)
                pred[te], s_ = apply_blend(attr, config_, stats, w, params, test)
                weights.append(w)
            if single:
                scores[te] = s_
            if CONF and ATTRS[attr]["type"] == "single":
                conf[te] = margin(s_)
            elif CONF and ATTRS[attr]["type"] == "multi":
                conf[te] = np.abs(s_ - np.array(params)).min(axis=1)
        if ATTRS[attr]["type"] == "single":
            pred = pred.astype(int)
        m_ = metrics(attr, pred, y, values)
        row = {"config": "+".join(config_), "metrics": m_, "pred": pred}
        if single:
            row["scores"] = scores
        if CONF:
            row["conf"] = conf
        if weights:
            row["weights"] = np.mean(weights, axis=0).round(2).tolist()
        results.append(row)
    return results


# ---------- 表に書く ----------


def fmt(v: float) -> str:
    return f"{v:.2f}"


def summary_cells(attr: str, m: dict) -> list[str]:
    kind = ATTRS[attr]["type"]
    if kind == "single":
        cells = [fmt(m["値ごとの正解率の平均"]), fmt(m["正解率"]), fmt(m["κ"])]
        if attr == "hue":
            cells.append(fmt(m["隣までの正解率"]))
        return cells
    if kind == "multi":
        return [fmt(m["F1の平均"]), fmt(m["κの平均"])] + [fmt(v) for v in m["F1"].values()]
    return [fmt(m["平均の誤差"]), fmt(m["相関"])]


def summary_header(attr: str, values: list[str]) -> list[str]:
    kind = ATTRS[attr]["type"]
    if kind == "single":
        return ["値ごとの正解率の平均", "正解率", "κ"] + (["隣までの正解率"] if attr == "hue" else [])
    if kind == "multi":
        return ["F1の平均", "κの平均"] + [f"F1 {v}" for v in values]
    return ["平均の誤差", "相関"]


def confusion_table(pred: np.ndarray, y: np.ndarray, values: list[str]) -> list[str]:
    lines = ["| 正解＼推定 | " + " | ".join(values) + " |", "|---" * (len(values) + 1) + "|"]
    for i, v in enumerate(values):
        if not (y == i).any():
            continue
        counts = [str(int(((y == i) & (pred == j)).sum())) for j in range(len(values))]
        lines.append(f"| {v} | " + " | ".join(counts) + " |")
    return lines


def report_attr(attr, results, values, label) -> list[str]:
    def key(r):
        v = main_value(attr, r["metrics"])
        return -v if main_spec(attr)[1] else v

    fixed = [r for r in results if len(split_config(r["config"])) == 1]
    blends = sorted([r for r in results if len(split_config(r["config"])) > 1], key=key)[:TOP_BLENDS]
    has_orig = all("200語だけ" in r for r in results)
    kappa_name = KAPPA_METRIC[ATTRS[attr]["type"]][0]
    orig_header = f" | 元の200語だけの{kappa_name}" if has_orig else ""
    lines = [f"### {label}", "", "| 方法 | " + " | ".join(summary_header(attr, values)) + orig_header + " | 揺れ | 重み |", "|---" * (len(summary_header(attr, values)) + 3 + has_orig) + "|"]
    for r in fixed + blends:
        w = " ".join(str(x) for x in r.get("weights", []))
        orig = f" | {fmt(r['200語だけ'][kappa_name])}" if has_orig else ""
        lines.append(f"| {r['config']} | " + " | ".join(summary_cells(attr, r["metrics"])) + orig + f" | ±{fmt(r.get('揺れ', 0))} | {w} |")
    best = sorted(results, key=key)[0]
    lines += ["", f"一番よかった方法: **{best['config']}**（{main_spec(attr)[0]} {fmt(main_value(attr, best['metrics']))}）", ""]
    if ATTRS[attr]["type"] == "single" and "pred" in best:
        recall = best["metrics"]["値ごとの正解率"]
        lines.append("値ごとの正解率: " + "・".join(f"{v} {fmt(r)}" for v, r in recall.items()))
        lines += ["", "値ごとのκ（その値か、それ以外かの一致。少ない値が当たっているか）: " + "・".join(f"{v} {fmt(r)}" for v, r in best["metrics"]["値ごとのκ"].items())]
        lines += ["", *confusion_table(best["pred"], best["y"], values), ""]
    elif ATTRS[attr]["type"] == "multi":
        lines += ["値ごとのκ: " + "・".join(f"{v} {fmt(r)}" for v, r in best["metrics"]["κ"].items()), ""]
    return lines


def labeled_vectors(args) -> tuple[list[dict[str, str]], np.ndarray]:
    """正解の付いた語（vocab.csv）と、そのベクトル。"""
    rows = load_labels(args.category_column, getattr(args, "field_column", FIELD_DEFAULT))
    words, vectors, _ = load_vectors(args.prefix)
    index = {w: i for i, w in enumerate(words)}
    missing = [r["word"] for r in rows if r["word"] not in index]
    if missing:
        raise SystemExit(f"DB にベクトルの無い言葉があります（seed をやり直す）: {missing[:5]}")
    DB_CTX.clear()
    DB_CTX.update(words=words, vectors=vectors, index=index, prefix=args.prefix)  # P・S が、DB の全部の語を使う
    return rows, vectors[[index[r["word"]] for r in rows]]


def knn_table(attr, knn_rows, values) -> list[str]:
    if not knn_rows:
        return []
    header = summary_header(attr, values)
    lines = ["kNN の k ごと（D だけで比べた。混ぜ方には一番よかった k を使った）", "", "| k | " + " | ".join(header) + " | 揺れ |", "|---" * (len(header) + 2) + "|"]
    for r in knn_rows:
        lines.append(f"| {r['k']} | " + " | ".join(summary_cells(attr, r["metrics"])) + f" | ±{fmt(r['揺れ'])} |")
    return lines + [""]


def set_prep(prep: str) -> None:
    """今の前処理を切り替える（属性ごとの前処理のため）。新しい方法の点数の取り置きも捨てる（前処理が違うと、同じ語でも別のベクトルなので）。"""
    global PREP
    if prep != PREP:
        TUNE_CACHE.clear()
    PREP = prep


def load_context(args, cache: dict) -> tuple[list[dict[str, str]], np.ndarray]:
    """今の前処理で、正解の付いた語とそのベクトルを読み、DB_CTX（P・S・Q が使う DB の全部の語、X の軸、M の1段目）を作る。"""
    rows, x = labeled_vectors(args)
    if {"X", "X+"} & set(BASE_METHODS):
        axes = axis_matrix(args.prefix, cache)
        if axes is None:
            print("embedder が使えないので、X・X+ を飛ばします")
        else:
            DB_CTX["axes"] = axes
    if "M" in BASE_METHODS:  # 1段目は、どの属性を測るときも、9つ全部の点数を出す。かかった時間は M に入れる
        start = time.perf_counter()
        DB_CTX["m1"] = m_stage1(rows, x)
        METHOD_TIME["M"] = METHOD_TIME.get("M", 0.0) + time.perf_counter() - start
    return rows, x


def cover_rows(attr: str, picks: list[dict], y: np.ndarray, k: int) -> list[dict]:
    """自信の高い順に、振る語の割合（FIELD_COVERAGES）を変えたときの、振った語だけの κ（複数選ぶ属性は値ごとの κ の平均）と、そのときの自信の値
    （振る語の中で一番低い自信。くり返しの平均）。picks は、くり返しごとの1行（pred と conf を持つ）。1つ選ぶ・複数選ぶ属性だけ。"""
    single = ATTRS[attr]["type"] == "single"
    out = []
    for c in FIELD_COVERAGES:
        n = max(2, int(round(c * len(y))))
        kap, thr = [], []
        for row in picks:
            pick = np.argsort(-row["conf"], kind="stable")[:n]
            if single:
                kap.append(kappa(row["pred"][pick], y[pick], k))
            else:
                kap.append(float(np.mean([kappa(row["pred"][pick][:, j], y[pick][:, j], 2) for j in range(k)])))
            thr.append(float(row["conf"][pick[-1]]))
        out.append({"割合": c, "語": n, "κ": float(np.mean(kap)), "揺れ": float(np.std(kap)), "自信": float(np.mean(thr))})
    return out


def reach_lines(cov: list[dict]) -> dict[str, dict | None]:
    """κ の線（KAPPA_LINES）に届く、一番広い割合と、そのときの自信の値。届かなければ None。"""
    out: dict[str, dict | None] = {}
    for line in KAPPA_LINES:
        ok = [r for r in cov if r["κ"] >= line]
        out[str(line)] = {"割合": ok[0]["割合"], "自信": ok[0]["自信"], "κ": ok[0]["κ"]} if ok else None
    return out


def coverage_markdown(data: dict, shares: dict[str, dict[float, float]] | None = None) -> str:
    """attr_coverage.md の中身。data は attr_coverage.json の形。shares（apply が出す）は、属性ごとの {割合: 全部の語で、その自信を越える、正解の無い語の割合}。"""
    lines = ["# 自信の上位だけ振る表（交差検証の答えと、その自信）", "",
             f"- 条件: 組分けの種 {data['fold_seed']}・{REPEATS}回のくり返しの平均・選び方 {data['select']}。自信は run_apply と同じ（1つ選ぶ＝1位と2位の点数の差、複数選ぶ＝値ごとの点数と境目の差の一番小さいもの）",
             "- 「自信の値」は、振る語の中で一番低い自信（交差検証の答えの、その割合のところの値）。全部の語に振るとき（apply）の自信の目盛りは、学習の語が5分の4でなく全部なので、少し違う。",
             "- 「全部の語で越える割合」は、apply で全部の語に振ったとき、その属性の正解が付いていない語のうち、自信がこの値より高い語の割合", ""]
    for attr, info in data["attrs"].items():
        share = (shares or {}).get(attr)
        lines += [f"## {attr}（{info['use']}・{info['n']}語）", "",
                  "| 振る割合 | 語の数 | κ | 揺れ | 自信の値 |" + (" 全部の語で越える割合 |" if share else ""),
                  "|---|---|---|---|---|" + ("---|" if share else "")]
        for r in info["rows"]:
            lines.append(f"| {int(round(r['割合'] * 100))}% | {r['語']} | {r['κ']:.3f} | ±{r['揺れ']:.3f} | {r['自信']:.3f} |" + (f" {share[r['割合']] * 100:.1f}% |" if share else ""))
        lines += ["", "κ の線に届く、一番広い割合:", ""]
        for line, hit in info["reach"].items():
            if hit is None:
                lines.append(f"- κ {line}: 届かない")
            else:
                extra = f"・全部の語で越える割合 {share[hit['割合']] * 100:.1f}%" if share else ""
                lines.append(f"- κ {line}: 上位 {int(round(hit['割合'] * 100))}%（自信 {hit['自信']:.3f} 以上）{extra}")
        lines.append("")
    return "\n".join(lines) + "\n"


def run_eval(args) -> None:
    cache: dict[str, np.ndarray] = {}
    label = f"前置き {args.prefix}" + (f"・カテゴリ {args.category_column}" if args.category_column else "")
    label += option_label()
    if USE_CONFIG:
        label += "・使う方法 " + ",".join(f"{a}={c}" + (f"@{USE_PREP[a]}" if a in USE_PREP else "") for a, c in USE_CONFIG.items())
    drafts = {r["word"] for r in db.read_csv(STAGE1_DRAFTS_PATH)} if STAGE1_DRAFTS_PATH.exists() else set()
    report = []
    out_rows = []
    attr_prep: dict[str, str] = {}
    cur_prep, all_rows, all_x, n_rows = None, None, None, 0
    for attr in args.attrs:
        want = USE_PREP.get(attr) or args.prep  # --use で属性ごとに前処理を変えたときは、変わるたびにベクトルを読み直す
        if want != cur_prep:
            set_prep(want)
            all_rows, all_x = load_context(args, cache)
            n_rows, cur_prep = len(all_rows), want
            if not report:
                report = [f"# 属性の推定の比べ（{label}・{n_rows}語・{FOLDS}分割の交差検証を{REPEATS}回）", "", "揺れ: 一番上の数（太字の数）の、くり返しごとのばらつき（標準偏差）。差がこれより小さい方法どうしは、どちらが良いとは言えない", ""]
        attr_prep[attr] = PREP
        rows, x = labeled_only(attr, all_rows, all_x)
        values = attr_values(attr, rows)
        y = make_target(attr, rows, values)
        desc_key = f"category:{args.category_column}" if attr == "category" and args.category_column else attr
        anchors = text_anchors(attr, values, desc_key, args.prefix, cache)
        if not anchors:
            print("embedder が使えないので、A・B を飛ばします")
        orig = np.array([r["word"] not in drafts for r in rows])  # 元の200語（stage1_drafts.csv に無い語）
        set_attr_context(attr, rows)
        if attr in USE_CONFIG:  # 決めた方法の組だけ（種2の測り直し用）
            results, runs = evaluate_fixed(attr, x, y, values, anchors, USE_CONFIG[attr], orig)
            knn_rows = []
            if COVERAGE and ATTRS[attr]["type"] != "number":
                cfg = results[1]["config"]
                cov = cover_rows(attr, [run[1] for run in runs], y, len(values))
                COVERAGE_OUT[attr] = {"use": cfg + f"@{PREP}", "config": cfg, "prep": PREP, "n": len(rows), "rows": cov, "reach": reach_lines(cov)}
        else:
            results, knn_rows = evaluate_attr(attr, x, y, values, anchors, args.sanity, attr_rng(attr), args.knn_k, subset=orig)
        names = {r["config"] for r in results}
        for r in results + [r for r in knn_rows if r["config"] not in names]:
            r["y"] = y
            out_rows.append({
                "attr": attr, "prefix": args.prefix, "category_column": args.category_column or "",
                "prep": PREP, "fold_seed": str(FOLD_SEED), "select": SELECT, "vocab": VOCAB_NAME, "blend": BLEND,
                "config": r["config"], "main": main_value(attr, r["metrics"]), "spread": r.get("揺れ", 0),
                "weights": " ".join(str(w) for w in r.get("weights", [])),
                "metrics": json.dumps(r["metrics"], ensure_ascii=False),
            })
        title = f"{attr}（{ATTRS[attr]['type']}・値 {len(values)}{'' if len(rows) == n_rows else f'・付いた{len(rows)}語'}{f'・前処理 {PREP}' if USE_PREP else ''}）"
        lines = report_attr(attr, results, values, title) + knn_table(attr, knn_rows, values)
        print("\n".join(lines))
        report += lines
    if METHOD_TIME:
        print("\n新しい方法の合計時間（秒）: " + "・".join(f"{m} {t:.1f}" for m, t in sorted(METHOD_TIME.items())) + (f"（P の網を作る・読む時間 {GRAPH_TIME[0]:.1f} は、P に入っていない）" if GRAPH_TIME[0] else ""))
    if args.sanity:
        return
    REPORT_PATH.write_text("\n".join(report) + "\n", encoding="utf-8")
    keep = []
    if RESULTS_PATH.exists():  # 同じ条件の行だけ入れ替える（別の前置き・カテゴリ・prep・組分けの種・選び方・正解の表・混ぜ方の結果は残す）
        new_keys = {(r["attr"], r["config"]) for r in out_rows}
        keep = [r for r in read_results() if not (r["attr"] in args.attrs and same_condition(r, args.prefix, args.category_column, attr_prep.get(r["attr"], PREP))
                                                  and (BLEND != "fixed" or (r["attr"], r["config"]) in new_keys))]  # fixed は、同じ属性・同じ方法の行だけ入れ替える
    with RESULTS_PATH.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=list(out_rows[0].keys()))
        writer.writeheader()
        writer.writerows(keep + out_rows)
    print(f"\n書き出し: {REPORT_PATH.relative_to(BACKEND_DIR)}・{RESULTS_PATH.relative_to(BACKEND_DIR)}")
    if COVERAGE and COVERAGE_OUT:
        data = {"fold_seed": FOLD_SEED, "select": SELECT, "attrs": COVERAGE_OUT}
        COVERAGE_JSON_PATH.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
        COVERAGE_PATH.write_text(coverage_markdown(data), encoding="utf-8")
        print(f"書き出し: {COVERAGE_PATH.relative_to(BACKEND_DIR)}・{COVERAGE_JSON_PATH.relative_to(BACKEND_DIR)}")


# ---------- 学習曲線 ----------


def stratified_order(idx: np.ndarray, strat: np.ndarray | None, rng: np.random.Generator) -> np.ndarray:
    """語の並び。頭から何語取っても、値ごとの割合がだいたい保たれるように並べる（1つ選ぶ属性）。"""
    if strat is None:
        return rng.permutation(idx)
    keys = np.empty(len(idx))
    for v in np.unique(strat[idx]):
        pos = np.flatnonzero(strat[idx] == v)
        pos = rng.permutation(pos)
        keys[pos] = (np.arange(len(pos)) + rng.random()) / len(pos)
    return idx[np.argsort(keys)]


def read_results() -> list[dict]:
    """結果の CSV を読む。古い CSV に無い列（prep・fold_seed・select・vocab）は、既定の値とみなす。"""
    rows = db.read_csv(RESULTS_PATH)
    for r in rows:
        for key, default in RESULT_DEFAULTS.items():
            if r.get(key) is None:
                r[key] = default
    return rows


def same_condition(r: dict, prefix: str, category_column: str | None, prep: str | None = None) -> bool:
    """結果の1行が、今の条件（前置き・カテゴリの列・prep・組分けの種・選び方・正解の表・混ぜ方）で測ったものか。prep を渡すと、それで比べる（属性ごとの前処理）。"""
    return (r["prefix"] == prefix and r["category_column"] == (category_column or "") and r["prep"] == (PREP if prep is None else prep)
            and r["fold_seed"] == str(FOLD_SEED) and r["select"] == SELECT and r["vocab"] == VOCAB_NAME and r["blend"] == BLEND)


def option_label() -> str:
    """報告の見出しに足す、既定でない選択肢。"""
    parts = []
    if VOCAB_NAME:
        parts.append(f"正解の表 {VOCAB_NAME}")
    if SELECT != "old":
        parts.append(f"選び方 {SELECT}")
    if FOLD_SEED != 1:
        parts.append(f"組分けの種 {FOLD_SEED}")
    if PREP != "none":
        parts.append(f"前処理 {PREP}")
    if BLEND != "all":
        parts.append(f"混ぜ方 {BLEND}")
    if BASE_METHODS != DEFAULT_METHODS:
        parts.append("方法 " + ",".join(BASE_METHODS))
    if "M" in BASE_METHODS and M_BASE != "E":
        parts.append(f"M の1段目 {M_BASE}")
    if "S" in BASE_METHODS:
        if S_BASE != S_BASE_DEFAULT:
            parts.append("S の土台 " + ",".join(f"{a}={m}" for a, m in S_BASE.items()))
        if S_OOF != "inner":
            parts.append(f"S の内側の点数 {S_OOF}")
    return "".join(f"・{p}" for p in parts)


def chosen_knn(prefix: str, category_column: str | None, attr: str) -> str:
    """eval が選んだ k の D の名前（D・D10 など）。混ぜ方の行（A〜E を混ぜたもの）から読む。"""
    if RESULTS_PATH.exists():
        for r in read_results():
            if r["attr"] == attr and same_condition(r, prefix, category_column) and len(split_config(r["config"])) > 1:
                for m in split_config(r["config"]):
                    if is_knn(m):
                        return m
    return "D"


def log_fit(ns: list[float], vs: list[float]) -> tuple[float, float]:
    """数 = a + b × log(語の数) を当てはめる。"""
    b, a = np.polyfit(np.log(ns), vs, 1)
    return float(a), float(b)


def curve_runs(attr, x, y, values, anchors, methods, configs, curve_sizes, rng, sub_rng):
    """学習の語の数ごとに、eval と同じ組分けで測る。rng は、eval と同じ乱数（状態は進む）。戻り値: 数ごとの結果・学習の語の数・値ごとの語の数。"""
    k = len(values)
    kind = ATTRS[attr]["type"]
    strat = y if kind == "single" else None
    runs: dict = {n: [] for n in curve_sizes}
    sizes: dict = {n: [] for n in curve_sizes}
    counts: dict = {n: [] for n in curve_sizes}
    for _ in range(REPEATS):
        # どの数でも、eval と同じ組分け・同じ内側の組分けになるように、乱数の状態をそろえる
        state = copy.deepcopy(rng.bit_generator.state)
        orders: dict[int, np.ndarray] = {}
        for n in curve_sizes:
            r = np.random.default_rng()
            r.bit_generator.state = copy.deepcopy(state)

            def keep(f, tr, n=n):
                if n is not None and n < len(tr):
                    if f not in orders:
                        orders[f] = stratified_order(tr, strat, sub_rng)
                    tr = np.sort(orders[f][:n])
                sizes[n].append(len(tr))
                if kind != "number":
                    counts[n].append(as_matrix(attr, y[tr], k).sum(axis=0))
                return tr

            runs[n].append(evaluate_once(attr, x, y, values, anchors, methods, r, configs, keep))
        rng.bit_generator.state = r.bit_generator.state
    return runs, sizes, counts


def run_curve(args) -> None:
    rows, x = labeled_vectors(args)
    best = best_configs(args.prefix, args.category_column)
    learn = best_configs(args.prefix, args.category_column, learn_only=True)
    lacking = [a for a in args.attrs if a not in best]
    if lacking:
        raise SystemExit(f"先に eval を動かしてください（同じ --prefix・--category-column で）。結果の無い属性: {lacking}")
    cache: dict[str, np.ndarray] = {}
    label = f"前置き {args.prefix}" + (f"・カテゴリ {args.category_column}" if args.category_column else "")
    report = [
        f"# 属性の推定の学習曲線（{label}・{len(rows)}語・{FOLDS}分割の交差検証を{REPEATS}回）",
        "",
        "- 答え合わせ側（1組 約40語）は変えず、学習側（約160語）から決まった数だけ選んで学習した。1つ選ぶ属性は、値ごとの割合を保って選んだ",
        "- 「一番よかった方法」は eval で一番よかったもの、「学ぶだけの方法」は 200語から学ぶ方法（C・D・E とその混ぜ方。A・B を含まない）の中で eval で一番よかったもの。A・B は学ばないので、語の数では変わらない。学ぶだけの方法が伸びて、一番よかった方法を追い越すかを見る。「全部」の行は、eval の数と同じになる",
        "- 伸び・見積もり・値ごとの表は、学ぶだけの方法のもの",
        "- 見積もりは、4点に「数 = a + b × log(学習の語の数)」を当てはめて伸ばしたもの。粗い目安で、本当にそうなるとは限らない",
        "",
    ]
    all_rows, all_x = rows, x
    for attr in args.attrs:
        rows, x = labeled_only(attr, all_rows, all_x)
        values = attr_values(attr, rows)
        y = make_target(attr, rows, values)
        k = len(values)
        kind = ATTRS[attr]["type"]
        desc_key = f"category:{args.category_column}" if attr == "category" and args.category_column else attr
        anchors = text_anchors(attr, values, desc_key, args.prefix, cache)
        methods = usable_methods(attr, anchors)
        config = tuple(split_config(best[attr]))
        learn_config = tuple(split_config(learn[attr]))
        # eval が選んだ k の D を使う（eval と同じ方法の並びにして、乱数の使い方もそろえる）
        chosen = chosen_knn(args.prefix, args.category_column, attr)
        methods = [chosen if m == "D" else m for m in methods]
        if any(m not in methods for m in config + learn_config):
            raise SystemExit(f"{attr} の方法 {best[attr]}・{learn[attr]} に、embedder が要ります。起動してから、もう一度実行してください")
        configs = [(BASELINE,), config, learn_config]
        runs, sizes, counts = curve_runs(attr, x, y, values, anchors, methods, configs, CURVE_SIZES, attr_rng(attr),
                                         np.random.default_rng([SEED, list(ATTRS).index(attr), 1]))

        metric_name, higher = main_spec(attr)
        title = f"## {attr}（{kind}・値 {k}・{metric_name}{'' if len(rows) == len(all_rows) else f'・付いた{len(rows)}語'}）"
        lines = [title, "", f"| 学習の語の数 | 基準 | 一番よかった方法 {best[attr]} | 学ぶだけ {learn[attr]} | 揺れ（学ぶだけ） |", "|---|---|---|---|---|"]
        mains, ns, avg = [], [], {}
        for n in CURVE_SIZES:
            m_base = average_metrics([run[0]["metrics"] for run in runs[n]])
            m_top = average_metrics([run[1]["metrics"] for run in runs[n]])
            m_best = average_metrics([run[2]["metrics"] for run in runs[n]])
            spread = float(np.std([main_value(attr, run[2]["metrics"]) for run in runs[n]]))
            mean_n = float(np.mean(sizes[n]))
            avg[n] = (m_best, spread)
            mains.append(main_value(attr, m_best))
            ns.append(mean_n)
            name = f"{mean_n:.0f}" + ("（全部）" if n is None else "")
            lines.append(f"| {name} | {fmt(main_value(attr, m_base))} | {fmt(main_value(attr, m_top))} | {fmt(main_value(attr, m_best))} | ±{fmt(spread)} |")
        gain = (mains[-1] - mains[-2]) * (1 if higher else -1)
        spread_all = avg[None][1]
        verdict = "**まだ伸びている**（伸びが揺れより大きい）" if gain > spread_all else "平ら（伸びが揺れ以下）"
        lines += ["", f"- {ns[-2]:.0f}語 → {ns[-1]:.0f}語の伸び: {gain:+.3f}（揺れ ±{spread_all:.3f}）。{verdict}"]
        a, b = log_fit(ns, mains)
        est = []
        for total in CURVE_TOTALS:
            n_train = total * (FOLDS - 1) / FOLDS
            est.append(f"全部で{total}語（学習 約{n_train:.0f}語）なら {a + b * np.log(n_train):.2f}")
        lines.append(f"- 見積もり（粗い）: " + "・".join(est))
        if kind != "number":
            per = "値ごとの正解率" if kind == "single" else "F1"
            lines += ["", f"値ごとの{per}（かっこの中は、学習に入っていたその値の語の数の平均）", ""]
            lines.append("| 値 | " + " | ".join(f"{np.mean(sizes[n]):.0f}語" for n in CURVE_SIZES) + " |")
            lines.append("|---" * (len(CURVE_SIZES) + 1) + "|")
            for j, v in enumerate(values):
                if v not in avg[None][0][per]:
                    continue
                cells = []
                for n in CURVE_SIZES:
                    c = float(np.mean([cnt[j] for cnt in counts[n]]))
                    cells.append(f"{fmt(avg[n][0][per][v])}（{c:.0f}）")
                lines.append(f"| {v} | " + " | ".join(cells) + " |")
        lines.append("")
        print("\n".join(lines))
        report += lines
    CURVE_PATH.write_text("\n".join(report) + "\n", encoding="utf-8")
    print(f"\n書き出し: {CURVE_PATH.relative_to(BACKEND_DIR)}")


# ---------- 語を増やすと何語で届くか（試算） ----------


def fit_saturating(ns, ks):
    """κ = κmax − b × n^(−c) を当てはめる（κmax は、見えた最大の κ から 1 まで。c は 0.05〜2）。戻り値: (κmax, b, c) か None。"""
    ns, ks = np.array(ns, float), np.array(ks, float)
    best = None
    for c in np.arange(0.05, 2.0001, 0.05):
        xs = ns ** (-c)
        for kmax in np.arange(ks.max() + 0.005, 1.0001, 0.005):
            d = kmax - ks
            b = float((xs * d).sum() / (xs * xs).sum())
            if b <= 0:
                continue
            sse = float(((d - b * xs) ** 2).sum())
            if best is None or sse < best[0]:
                best = (sse, float(kmax), b, float(c))
    return best[1:] if best else None


def words_for(fit, target: float) -> float | None:
    """当てはめた式で、κ が target に届く語の数（届かない式なら None）。"""
    if fit is None:
        return None
    kmax, b, c = fit
    return None if kmax <= target else float((b / (kmax - target)) ** (1 / c))


def fmt_words(v: float | None) -> str:
    return "届かない" if v is None else (f"{v:,.0f}" if v < 100000 else "10万超")


def curve_target(name: str, x, args, cache: dict) -> dict:
    """測る対象1つ（分野の列、または「カテゴリ:案3」）の、方法の選び方まで。"""
    if name.startswith("カテゴリ:"):
        col = name.split(":", 1)[1]
        rows, x = labeled_only("category", load_labels(col), x)
        attr, desc_key = "category", f"category:{col}"
        values = attr_values(attr, rows)
    else:
        rows = load_labels(None, name)
        attr = "field"
        values, desc_key = field_values(rows, name)
        missing = [r["word"] for r in rows if r.get("field") not in values]
        if missing:
            raise SystemExit(f"列 {name} に、値の無い語があります: {missing[:5]}")
    y = make_target(attr, rows, values)
    anchors = text_anchors(attr, values, desc_key, args.prefix, cache)
    if not anchors:
        print("embedder が使えないので、A・B を飛ばします")
    results, _ = evaluate_attr(attr, x, y, values, anchors, False, attr_rng(attr), args.knn_k)
    best = best_result(attr, results)
    learn = best_result(attr, [r for r in results if all(m[0] in "CDEFGHR" for m in split_config(r["config"]))])
    chosen = next((r["config"] for r in results if is_knn(r["config"])), "D")
    methods = [chosen if m == "D" else m for m in usable_methods(attr, anchors)]
    return {"name": name, "x": x, "attr": attr, "values": values, "y": y, "anchors": anchors, "methods": methods, "best": best, "learn": learn}


def proxy_curve(prefix: str, ks: list[int], sizes: list[int], repeats: int) -> list[str]:
    """ruri の k-means の組の番号を正解にして、語を数千まで増やしたときの κ（全部の言葉に正解が付いているので測れる）。"""
    words, vectors, _ = load_vectors(prefix)
    total = len(words)
    lines = []
    for kc in ks:
        labels = kmeans(vectors, kc, np.random.default_rng(SEED))
        rng = np.random.default_rng([SEED, 7, kc])
        test = rng.choice(total, PROXY_TEST, replace=False)
        pool = np.setdiff1d(np.arange(total), test)
        res = {m: {n: [] for n in sizes} for m in ("C", "D10", "E")}
        for _ in range(repeats):
            order = rng.permutation(pool)
            for n in sizes:
                tr = order[:n]
                for m in res:
                    pred = score(m, "field", kc, {}, vectors[tr], labels[tr], vectors[test]).argmax(axis=1)
                    res[m][n].append(kappa(pred, labels[test], kc))
        mean = {m: [float(np.mean(res[m][n])) for n in sizes] for m in res}
        best_each = [max(mean[m][i] for m in res) for i in range(len(sizes))]
        lines += [f"### 組の数 {kc}（答え合わせは固定の無作為 {PROXY_TEST}語。学習の語は、残りから無作為に {repeats} 回）", "",
                  "| 学習の語の数 | C | D10 | E | 一番よかった方法 |", "|---|---|---|---|---|"]
        for i, n in enumerate(sizes):
            lines.append(f"| {n} | {fmt(mean['C'][i])} | {fmt(mean['D10'][i])} | {fmt(mean['E'][i])} | **{fmt(best_each[i])}** |")
        fits = []
        for r in range(repeats):
            each = [max(res[m][n][r] for m in res) for n in sizes]
            fits.append(fit_saturating(sizes, each))
        main_fit = fit_saturating(sizes, best_each)
        a, b = log_fit([float(n) for n in sizes[2:]], best_each[2:])
        lines += ["", f"- 飽和の式の当てはめ（平均）: κmax {main_fit[0]:.2f}" if main_fit else "- 飽和の式が当てはまらない"]
        for target in KAPPA_LINES[1:]:
            need = [words_for(f, target) for f in fits]
            ok = [v for v in need if v is not None]
            rng_text = f"{fmt_words(min(ok))}〜{fmt_words(max(ok))}" if ok else "—"
            log_n = float(np.exp((target - a) / b)) if b > 0 else None
            lines.append(f"- κ {target} に届く学習の語の数: 飽和の式 {fmt_words(words_for(main_fit, target))}"
                         f"（くり返しごとの当てはめの幅 {rng_text}。届かない当てはめ {len(need) - len(ok)}/{len(need)} 回）・参考の log 当てはめ {fmt_words(log_n)}")
        lines.append("")
    return lines


def run_curve_field(args) -> None:
    rows, x = labeled_vectors(args)
    cache: dict[str, np.ndarray] = {}
    report = [f"# 語を増やすと何語で届くか（試算。前置き {args.prefix}・{len(rows)}語）", "",
              "- A: 200語の本物の正解（Claude の下書き）で、学習の語を 20〜全部（約160）と変えたときの κ。答え合わせ側は変えない（eval と同じ組分け。3回の平均）",
              "- 「学ぶだけ」は C・D・E とその混ぜ方の中で一番よかったもの、「B 込み」は A・B も含めて一番よかったもの。B は学習に語を使わないので、少ない語のときの下限になる",
              "- B: ruri の k-means の組の番号を正解にして、語を数千まで増やした代用の曲線。ruri 自身の分け方なので、人が意味で付けた正解より当てやすい。必要な語数の下限の目安", ""]
    report += ["## A. 200語の本物の正解での曲線", ""]
    sizes = CURVE_FIELD_SIZES
    for name in args.curve_targets:
        t = curve_target(name, x, args, cache)
        attr, values = t["attr"], t["values"]
        configs = [tuple(split_config(t["best"]["config"])), tuple(split_config(t["learn"]["config"]))]
        rng = attr_rng(attr)
        runs, sz, _ = curve_runs(attr, t["x"], t["y"], values, t["anchors"], t["methods"], configs, sizes, rng,
                                 np.random.default_rng([SEED, list(ATTRS).index(attr), 1]))
        k = len(values)
        report += [f"### {name}（{k}値）", "",
                   f"| 学習の語の数 | 1つの値あたり | 学ぶだけ {t['learn']['config']} の κ | B 込み {t['best']['config']} の κ | 揺れ（B 込み） |", "|---|---|---|---|---|"]
        xs, learn_k, best_k = [], [], []
        for n in sizes:
            mb = [run[0]["metrics"]["κ"] for run in runs[n]]
            ml = [run[1]["metrics"]["κ"] for run in runs[n]]
            mean_n = float(np.mean(sz[n]))
            xs.append(mean_n)
            best_k.append(float(np.mean(mb)))
            learn_k.append(float(np.mean(ml)))
            report.append(f"| {mean_n:.0f}{'（全部）' if n is None else ''} | {mean_n / k:.1f} | {fmt(learn_k[-1])} | {fmt(best_k[-1])} | ±{fmt(float(np.std(mb)))} |")
        fit = fit_saturating(xs, learn_k)
        a, b = log_fit(xs[2:], learn_k[2:])
        report += ["", "- 学ぶだけの曲線から、κ に届く学習の語の数（粗い見積もり）: " + "・".join(
            f"κ {tg}: 飽和の式 {fmt_words(words_for(fit, tg))}・log 当てはめ {fmt_words(float(np.exp((tg - a) / b)) if b > 0 else None)}" for tg in KAPPA_LINES[1:]), ""]
        print("\n".join(report[-14:]))
    report += ["## B. 代用の曲線（ruri の組を正解にして、語を数千まで）", ""]
    report += proxy_curve(args.prefix, args.proxy_ks, PROXY_SIZES, PROXY_REPEATS)
    rows_c = load_labels(None)
    drafts = {r["word"]: r for r in db.read_csv(DRAFTS_PATH)}
    values_c = attr_values("category", rows_c)
    yc = np.array([values_c.index(r["category"]) for r in rows_c])
    y3 = np.array([values_c.index(drafts[r["word"]]["案3"].strip()) for r in rows_c])
    report += ["## C. 付け方のぶれの目安", "",
               f"- sii-nph の200語のカテゴリ（今）と、Claude が決め方を付け直した案3（同じ9値）の κ: **{kappa(y3, yc, len(values_c)):.2f}**（一致 {float((y3 == yc).mean()):.2f}）。案3は、今の付け方を見て作った案なので、ほかの人どうしのぶれより一致が高く出る",
               "- 同じ200語を Claude が別の順で付け直したときの一致: 測っていない", ""]
    print("\n".join(report[-30:]))
    CURVE_FIELD_PATH.write_text("\n".join(report) + "\n", encoding="utf-8")
    print(f"\n書き出し: {CURVE_FIELD_PATH.relative_to(BACKEND_DIR)}")


# ---------- 季節の2段の判定 ----------


def fit_predict(attr, config, values, anchors, xtr, ytr, xte, rng) -> np.ndarray:
    """学習用の語だけで決めて、別の語に答える（evaluate_once の1つの組と同じやり方）。"""
    k = len(values)
    test = {m: score(m, attr, k, anchors, xtr, ytr, xte) for m in config}
    oof = {m: oof_scores(m, attr, k, anchors, xtr, ytr, rng) for m in config}
    if len(config) == 1:
        return decode(attr, fit_decoder(attr, oof[config[0]], ytr), test[config[0]])
    stats, w, params = choose_blend(attr, config, oof, ytr, values)
    return apply_blend(attr, config, stats, w, params, test)[0]


def best_result(attr: str, results: list[dict]) -> dict:
    def key(r):
        v = main_value(attr, r["metrics"])
        return -v if main_spec(attr)[1] else v
    return sorted([r for r in results if r["config"] != BASELINE], key=key)[0]


def run_season2(args) -> None:
    """1段目「季節あり・なし」（200語）→ 2段目「どの季節か」（季節のある語だけ）を組み合わせ、1段の判定と比べる。"""
    rows, x = labeled_only("season", *labeled_vectors(args))
    season_values = ATTRS["season"]["values"]
    nashi = season_values.index("季節なし")
    has = np.array([r["season"] != "季節なし" for r in rows])
    stage_inputs = [
        ("season_has", [dict(r, season_has="季節あり" if h else "季節なし") for r, h in zip(rows, has)], x, "season_has"),
        ("season_which", [dict(r, season_which=r["season"]) for r, h in zip(rows, has) if h], x[has], "season"),
    ]
    cache: dict[str, np.ndarray] = {}
    report = [f"# 季節の2段の判定（前置き {args.prefix}・{len(rows)}語・{FOLDS}分割の交差検証を{REPEATS}回）", "",
              f"- 1段目: 200語で「季節あり・なし」。2段目: 季節のある{int(has.sum())}語だけで「どの季節か」。1段目が「季節あり」の語に、2段目の答えを使う",
              "- どの答えも、その語を学習に使わずに出したもの。2段目に入っていない語（本当は季節なし）への2段目の答えは、季節のある語全部で学習して出した",
              "- 1段目・2段目の方法は、それぞれ一番よかったもの", ""]
    stages = []
    for attr, rs, xs, desc_key in stage_inputs:
        values = ATTRS[attr]["values"]
        y = make_target(attr, rs, values)
        anchors = text_anchors(attr, values, desc_key, args.prefix, cache)
        if not anchors:
            print("embedder が使えないので、A・B を飛ばします")
        results, _ = evaluate_attr(attr, xs, y, values, anchors, False, attr_rng(attr), args.knn_k)
        for r in results:
            r["y"] = y
        best = best_result(attr, results)
        config = tuple(split_config(best["config"]))
        methods = usable_methods(attr, anchors)
        chosen = next((r["config"] for r in results if is_knn(r["config"])), "D")  # evaluate_attr が選んだ k の D
        methods = [chosen if m == "D" else m for m in methods]
        rng = attr_rng(attr)  # evaluate_attr と同じ乱数で、くり返しごとの答えを取り直す
        preds = [evaluate_once(attr, xs, y, values, anchors, methods, rng, configs=[config])[0]["pred"] for _ in range(REPEATS)]
        assert (preds[0] == best["pred"]).all()
        label = "1段目「季節あり・なし」" if attr == "season_has" else f"2段目「どの季節か」（季節のある{len(rs)}語）"
        report += report_attr(attr, results, values, f"{label}（{attr}）")
        stages.append({"attr": attr, "values": values, "y": y, "anchors": anchors, "config": config, "preds": preds})

    s1, s2 = stages
    rest = fit_predict("season_which", s2["config"], s2["values"], s2["anchors"], x[has], s2["y"], x[~has],
                       np.random.default_rng([SEED, list(ATTRS).index("season_which"), 2]))
    y_season = make_target("season", rows, season_values)
    to_season = np.array([season_values.index(v) for v in s2["values"]])
    combined = []
    for p1, p2 in zip(s1["preds"], s2["preds"]):
        which = np.empty(len(rows), dtype=int)
        which[has] = to_season[p2]
        which[~has] = to_season[rest]
        pred = np.where(p1 == s1["values"].index("季節あり"), which, nashi)
        combined.append((pred, metrics("season", pred, y_season, season_values)))
    m = average_metrics([c[1] for c in combined])
    spread = float(np.std([c[1]["値ごとの正解率の平均"] for c in combined]))

    one = {}
    if RESULTS_PATH.exists():
        for r in read_results():
            if r["attr"] == "season" and same_condition(r, args.prefix, args.category_column):
                one[r["config"]] = (json.loads(r["metrics"]), float(r["spread"]))
    single_best = best_configs(args.prefix, args.category_column).get("season")
    report += ["## 組み合わせた結果（季節）", "",
               "| 判定 | 値ごとの正解率の平均 | 正解率 | κ | 揺れ |", "|---|---|---|---|---|",
               f"| 2段（1段目 {'+'.join(s1['config'])}・2段目 {'+'.join(s2['config'])}） | {fmt(m['値ごとの正解率の平均'])} | {fmt(m['正解率'])} | {fmt(m['κ'])} | ±{fmt(spread)} |"]
    for name in [BASELINE, single_best]:
        if name and name in one:
            mm, sp = one[name]
            report.append(f"| 1段の {name}（eval の結果） | {fmt(mm['値ごとの正解率の平均'])} | {fmt(mm['正解率'])} | {fmt(mm['κ']) if 'κ' in mm else '—'} | ±{fmt(sp)} |")
    report += ["", "値ごとの正解率: " + "・".join(f"{v} {fmt(r)}" for v, r in m["値ごとの正解率"].items()), "",
               "混同表（1回目のくり返し）", "", *confusion_table(combined[0][0], y_season, season_values), ""]
    print("\n".join(report))
    SEASON2_PATH.write_text("\n".join(report) + "\n", encoding="utf-8")
    print(f"\n書き出し: {SEASON2_PATH.relative_to(BACKEND_DIR)}")


# ---------- 分野（試し） ----------


def margin(scores: np.ndarray) -> np.ndarray:
    """自信: 1位と2位の点数の差。"""
    top2 = np.sort(scores, axis=1)[:, -2:]
    return top2[:, 1] - top2[:, 0]


def coverage_rows(runs: list[tuple[np.ndarray, np.ndarray]], y: np.ndarray, k: int) -> list[dict]:
    """自信の高い順に、振る語の割合を変えたときの、振った語だけの κ と正解率（くり返しの平均）。"""
    out = []
    for c in FIELD_COVERAGES:
        n = max(2, int(round(c * len(y))))
        kap, acc = [], []
        for pred, scores in runs:
            pick = np.argsort(-margin(scores), kind="stable")[:n]
            kap.append(kappa(pred[pick], y[pick], k))
            acc.append(float((pred[pick] == y[pick]).mean()))
        out.append({"割合": c, "語": n, "κ": float(np.mean(kap)), "正解率": float(np.mean(acc)), "揺れ": float(np.std(kap))})
    return out


def widest(cov: list[dict], line: float) -> str:
    ok = [r for r in cov if r["κ"] >= line]
    return f"{int(ok[0]['割合'] * 100)}%" if ok else "届かない"


def field_values(rows, column: str) -> tuple[list[str], str | None]:
    """列の値の並びと、方法 A・B の目印の名前（無ければ None）。「分野」は今までと同じ並び。"""
    if column == FIELD_DEFAULT:
        return FIELD_VALUES, "field"
    present = {r["field"] for r in rows}
    if column.startswith("ruri組"):
        return sorted(present, key=lambda v: int(v[1:])), None
    keys = list(json.loads(DESC_PATH.read_text(encoding="utf-8"))[f"field:{column}"])
    unknown = present - set(keys)
    if unknown:
        raise SystemExit(f"attr_descriptions.json の field:{column} に無い値があります: {sorted(unknown)[:5]}")
    return [v for v in keys if v in present], f"field:{column}"


def field_level(rows, x, values, desc_key, prefix, cache, knn_ks) -> dict:
    """分野の分け方1つ（values: 値の並び）を測る。desc_key が None なら、方法 A・B は使わない。"""
    names = list(values)
    to_group = {v: i for i, v in enumerate(values)}
    y = np.array([to_group[r["field"]] for r in rows])
    anchors = text_anchors("field", names, desc_key, prefix, cache) if desc_key else {}
    if desc_key and not anchors:
        print("embedder が使えないので、A・B を飛ばします")
    results, knn_rows = evaluate_attr("field", x, y, names, anchors, False, attr_rng("field"), knn_ks)
    for r in results:
        r["y"] = y
    best = best_result("field", results)
    config = tuple(split_config(best["config"]))
    methods = usable_methods("field", anchors)
    chosen = next((r["config"] for r in results if is_knn(r["config"])), "D")  # evaluate_attr が選んだ k の D
    methods = [chosen if m == "D" else m for m in methods]
    rng = attr_rng("field")  # evaluate_attr と同じ乱数で、くり返しごとの答えと点数を取り直す
    runs = []
    for _ in range(REPEATS):
        r = evaluate_once("field", x, y, names, anchors, methods, rng, configs=[config])[0]
        runs.append((r["pred"], r["scores"]))
    assert (runs[0][0] == best["pred"]).all()
    cov = coverage_rows(runs, y, len(names))
    assert abs(cov[0]["κ"] - best["metrics"]["κ"]) < 1e-9
    return {"names": names, "y": y, "results": results, "knn_rows": knn_rows, "best": best, "cov": cov, "runs": runs}


def merge_runs(runs, y, groups: list[list[int]]):
    """10個で出した答えと点数を、まとめた分野に写す（まとめた分野の点数は、中の分野の一番高い点数）。"""
    to_group = np.zeros(len(y), dtype=int)
    for gi, g in enumerate(groups):
        for v in g:
            to_group[v] = gi
    merged = [(to_group[pred], np.stack([scores[:, g].max(axis=1) for g in groups], axis=1)) for pred, scores in runs]
    return merged, to_group[y]


def merged_kappa(runs, y, groups) -> float:
    merged, my = merge_runs(runs, y, groups)
    return float(np.mean([kappa(pred, my, len(groups)) for pred, _ in merged]))


def conf_matrix(pred: np.ndarray, y: np.ndarray, k: int) -> np.ndarray:
    c = np.zeros((k, k))
    np.add.at(c, (y, pred), 1)
    return c


def kappa_conf(c: np.ndarray) -> float:
    """混同表から κ を出す（kappa() と同じ数）。"""
    n = c.sum()
    po = np.trace(c) / n
    pe = float((c.sum(axis=0) * c.sum(axis=1)).sum() / n**2)
    return float((po - pe) / (1 - pe)) if pe < 1 else 0.0


def merge_matrix(m: int, a: int, b: int) -> np.ndarray:
    """m 個の値のうち a と b を1つにまとめる行列（まとめた値は、残りの後ろに置く）。"""
    keep = [i for i in range(m) if i not in (a, b)]
    p = np.zeros((m, m - 1))
    for j, i in enumerate(keep):
        p[i, j] = 1
    p[a, m - 2] = p[b, m - 2] = 1
    return p


def best_merge(confs: list[np.ndarray]) -> tuple[float, int, int]:
    """くり返しごとの混同表の、κ の平均が一番高くなる、2つのまとめ方。"""
    m = confs[0].shape[0]
    best = None
    for a, b in itertools.combinations(range(m), 2):
        p = merge_matrix(m, a, b)
        kap = float(np.mean([kappa_conf(p.T @ c @ p) for c in confs]))
        if best is None or kap > best[0]:
            best = (kap, a, b)
    return best


def holdout_kappas(runs, y: np.ndarray, k: int, rng: np.random.Generator) -> dict[int, float]:
    """まとめ方を200語の半分だけで選び、残りの半分で κ を測る（入れ替えて、半分の分け方 FIELD_HOLDOUTS 通りの平均）。値の数 → κ。"""
    acc: dict[int, list[float]] = {}
    for _ in range(FIELD_HOLDOUTS):
        half = np.zeros(len(y), dtype=bool)
        for v in np.unique(y):
            idx = rng.permutation(np.flatnonzero(y == v))
            half[idx[: (len(idx) + int(rng.integers(2))) // 2]] = True
        for sel in (half, ~half):
            ev = ~sel
            c_sel = [conf_matrix(pred[sel], y[sel], k) for pred, _ in runs]
            c_ev = [conf_matrix(pred[ev], y[ev], k) for pred, _ in runs]
            while True:
                acc.setdefault(c_sel[0].shape[0], []).append(float(np.mean([kappa_conf(c) for c in c_ev])))
                if c_sel[0].shape[0] <= FIELD_MIN_VALUES:
                    break
                _, a, b = best_merge(c_sel)
                p = merge_matrix(c_sel[0].shape[0], a, b)
                c_sel = [p.T @ c @ p for c in c_sel]
                c_ev = [p.T @ c @ p for c in c_ev]
    return {n: float(np.mean(v)) for n, v in acc.items()}


def coverage_table(cov: list[dict]) -> list[str]:
    lines = ["| 振る語の割合 | 語の数 | κ | 正解率 | κ の揺れ |", "|---|---|---|---|---|"]
    for r in cov:
        lines.append(f"| {int(r['割合'] * 100)}% | {r['語']} | {fmt(r['κ'])} | {fmt(r['正解率'])} | ±{fmt(r['揺れ'])} |")
    return lines


def field_report_path(column: str) -> Path:
    return FIELD_PATH if column == FIELD_DEFAULT else DATA_DIR / f"attr_field_{column}.md"


def run_field(args) -> None:
    """分野（列を選べる）を測り、自信のある語だけ振ったとき・分野をまとめて減らしたときの κ を見る。"""
    column = args.field_column
    rows, x = labeled_vectors(args)
    extra: list[str] = []
    if column.startswith("ruri組"):  # ruri の k-means の組の番号そのものを正解にする（clusters と同じ組分け）
        words, vectors, _ = load_vectors(args.prefix)
        labels = kmeans(vectors, int(column[5:]), np.random.default_rng(SEED))
        index = {w: i for i, w in enumerate(words)}
        for r in rows:
            r["field"] = f"組{labels[index[r['word']]]}"
    elif column == "まとまり":  # 自分で付けた名前が、ruri の組とどれだけ対応するか（clusters と同じ組分け）
        words, vectors, _ = load_vectors(args.prefix)
        labels = kmeans(vectors, 15, np.random.default_rng(SEED))
        index = {w: i for i, w in enumerate(words)}
        extra = [f"- 付けた名前と、ruri の15組（clusters --k 15）の対応: NMI {nmi([r['field'] for r in rows], [int(labels[index[r['word']]]) for r in rows]):.3f}"]
    values, desc_key = field_values(rows, column)
    missing = [r["word"] for r in rows if r.get("field") not in values]
    if missing:
        raise SystemExit(f"{FIELD_DRAFTS_PATH.relative_to(BACKEND_DIR)} の列 {column} に、値の無い・知らない値の語があります: {missing[:5]}")
    cache: dict[str, np.ndarray] = {}
    lines_text = "・".join(f"{v} {fmt(t)}" for v, t in zip(["使い物になる", "絞り込みにも使える", "十分"], KAPPA_LINES))
    k0 = len(values)
    report = [f"# 分野の推定（試し。列「{column}」{k0}個。前置き {args.prefix}・{len(rows)}語・{FOLDS}分割の交差検証を{REPEATS}回）", "",
              f"- 正解は {FIELD_DRAFTS_PATH.relative_to(BACKEND_DIR)} の列「{column}」（Claude の下書き。sii-nph の付け方ではない）",
              f"- κ の線（案）: {lines_text}",
              "- 自信: 一番よかった方法の、答え合わせ側の点数の、1位と2位の差。自信の高い順に振る語をしぼり、振った語だけで κ を出した（線を答え合わせの語も見て引いているので、少し楽観的）",
              f"- まとめて減らす: {k0}個で推定した答えを、あとからまとめた分野に写す。毎回、まとめた後の κ が一番高くなる2つをまとめる。値が{FIELD_MIN_VALUES}つになるまで",
              "- 半分で確かめる: まとめ方を200語の半分（値ごとに半分ずつ）だけで選び、残りの半分で κ を測る（入れ替えて、半分の分け方"
              f"{FIELD_HOLDOUTS}通りの平均）。まとめ方を答え合わせと同じ語で選ぶと、どれだけ良く出るかを見るため", *extra, ""]

    first = field_level(rows, x, values, desc_key, args.prefix, cache, args.knn_k)
    print(f"値 {k0}: {first['best']['config']} κ {fmt(first['best']['metrics']['κ'])}")
    y0, runs = first["y"], first["runs"]
    confs = [conf_matrix(pred, y0, k0) for pred, _ in runs]
    groups = [[i] for i in range(k0)]
    levels = []
    while True:
        merged, my = merge_runs(runs, y0, groups)
        names = ["・".join(values[v] for v in g) for g in groups]
        ms = [metrics("field", pred, my, names) for pred, _ in merged]
        level = {"names": names, "metrics": average_metrics(ms), "揺れ": float(np.std([m["κ"] for m in ms])),
                 "cov": coverage_rows(merged, my, len(groups)), "sizes": [int((my == i).sum()) for i in range(len(groups))]}
        levels.append(level)
        if len(groups) <= FIELD_MIN_VALUES:
            break
        kap, a, b = best_merge(confs)
        level["merge"] = (names[a], names[b], kap)
        p = merge_matrix(len(groups), a, b)
        confs = [p.T @ c @ p for c in confs]
        groups = [g for n, g in enumerate(groups) if n not in (a, b)] + [groups[a] + groups[b]]
    assert abs(levels[0]["metrics"]["κ"] - first["best"]["metrics"]["κ"]) < 1e-9
    held = holdout_kappas(runs, y0, k0, np.random.default_rng([SEED, 99]))

    report += [f"## 1. {k0}個のまま", ""] + report_attr("field", first["results"], first["names"], "方法ごと")
    report += knn_table("field", first["knn_rows"], first["names"])
    report += ["値ごとの κ（その分野か、そうでないか）: " + "・".join(f"{v} {fmt(t)}" for v, t in first["best"]["metrics"]["値ごとのκ"].items()), ""]
    report += [f"## 2. 自信のある語だけ振る（{k0}個）", "", *coverage_table(first["cov"]), "",
               "κ が線に届く、一番広い割合: " + "・".join(f"{t} → {widest(first['cov'], t)}" for t in KAPPA_LINES), ""]
    full = [lv for lv in levels if lv["metrics"]["κ"] >= KAPPA_LINES[2]]
    full_best = full[0] if full else None  # 値の数が一番多い（levels は値が多い順）
    cap = int(FIELD_MAX_SHARE * len(rows))

    def most(line, balanced):
        ok = [lv for lv in levels if lv["metrics"]["κ"] >= line and (not balanced or max(lv["sizes"]) <= cap)]
        return (f"{len(ok[0]['names'])}（最大の組 {max(ok[0]['sizes'])}語）" if ok else "届かない")

    def held_most(line):
        ok = [n for n in sorted(held, reverse=True) if held[n] >= line]
        return str(ok[0]) if ok else "届かない"

    report += ["## 3. 分野をまとめて減らす（あとからまとめる。全部の語を使う）", "",
               f"- **全部の語で κ 0.8 に届く、一番多い値の数: {most(KAPPA_LINES[2], False)}**",
               f"- 同じく、最大の組が全体の{int(FIELD_MAX_SHARE * 100)}%（{cap}語）以下のとき: κ 0.8 → {most(KAPPA_LINES[2], True)}・κ 0.67 → {most(KAPPA_LINES[1], True)}・κ 0.41 → {most(KAPPA_LINES[0], True)}",
               f"- 半分で確かめた κ で届く、一番多い値の数: κ 0.8 → {held_most(KAPPA_LINES[2])}・κ 0.67 → {held_most(KAPPA_LINES[1])}・κ 0.41 → {held_most(KAPPA_LINES[0])}",
               "- 注意: 値を減らすとき、取り違えた語を1つの大きな組に吸わせると κ は上がるが、エフェクトの種類は減る（最大の組の語の数の列を見る）", "",
               "| 値の数 | 値ごとの正解率の平均 | 正解率 | κ | 揺れ | 半分で確かめた κ | 最大の組の語の数 | κ 0.67 の割合 | κ 0.8 の割合 | 次にまとめる2つ（まとめた後の κ） |",
               "|---|---|---|---|---|---|---|---|---|---|"]
    for lv in levels:
        m = lv["metrics"]
        n = len(lv["names"])
        merge = f"{lv['merge'][0]} ＋ {lv['merge'][1]}（{fmt(lv['merge'][2])}）" if "merge" in lv else "—"
        report.append(f"| {n} | {fmt(m['値ごとの正解率の平均'])} | {fmt(m['正解率'])} | {fmt(m['κ'])} | ±{fmt(lv['揺れ'])} | {fmt(held[n])} | {max(lv['sizes'])} | "
                      f"{widest(lv['cov'], KAPPA_LINES[1])} | {widest(lv['cov'], KAPPA_LINES[2])} | {merge} |")
    report.append("")
    show = {len(full_best["names"])} if full_best else set()
    for lv in levels[1:]:
        n = len(lv["names"])
        if n in show or n in (10, 8, 6, 5, 4):
            report += [f"### 値 {n}" + ("（全部の語で κ 0.8 に届く一番多い値の数）" if full_best and n == len(full_best["names"]) else ""), "",
                       *[f"- {nm}（{sz}語）" for nm, sz in zip(lv["names"], lv["sizes"])], "",
                       "値ごとの κ: " + "・".join(f"{v} {fmt(t)}" for v, t in lv["metrics"]["値ごとのκ"].items()), "",
                       *coverage_table(lv["cov"]), ""]
    print("\n".join(report))
    path = field_report_path(column)
    path.write_text("\n".join(report) + "\n", encoding="utf-8")
    print(f"\n書き出し: {path.relative_to(BACKEND_DIR)}")


# ---------- 全部の言葉に振る ----------


def best_configs(prefix: str, category_column: str | None, learn_only: bool = False) -> dict[str, str]:
    """eval の結果から、属性ごとに一番よかった方法。learn_only なら、200語から学ぶだけの方法（C・D・E とその混ぜ方）の中で。"""
    best: dict[str, tuple[float, str]] = {}
    if not RESULTS_PATH.exists():
        return {}
    for r in read_results():
        if not same_condition(r, prefix, category_column) or r["config"] == BASELINE:
            continue
        if learn_only and not {m[0] for m in split_config(r["config"])} <= set(LEARN_METHODS):
            continue
        v = float(r["main"])
        if r["attr"] not in best or better(r["attr"], v, best[r["attr"]][0]):
            best[r["attr"]] = (v, r["config"])
    return {a: c for a, (_, c) in best.items()}


def match_ratio(attr: str, s: np.ndarray, y: np.ndarray) -> tuple[np.ndarray, list[float] | None]:
    """値ごとの割合が、200語の割合と同じになるように点数をずらす（1つ選ぶ）・境目を決め直す（複数選ぶ）。"""
    if ATTRS[attr]["type"] == "multi":
        rate = y.mean(axis=0)
        return s, [float(np.quantile(s[:, j], 1 - rate[j])) for j in range(s.shape[1])]
    k = s.shape[1]
    target = np.bincount(y, minlength=k) / len(y)
    z = (s - s.mean()) / (s.std() or 1.0)
    bias = np.zeros(k)
    for _ in range(300):  # 多すぎる値は下げ、少なすぎる値は上げる、をくり返す
        share = np.bincount((z + bias).argmax(axis=1), minlength=k) / len(z)
        bias += 0.05 * (np.log(target + 1e-4) - np.log(share + 1e-4))
    return z + bias, None


def parse_use(items: list[str] | None) -> tuple[dict[str, str], dict[str, str]]:
    """--use 属性=方法[@前処理]（何度でも）。戻り値: ({属性: 方法の組（B+E・D20+E・X+ など）}, {属性: 前処理（書いたものだけ）})。"""
    config_, prep_ = {}, {}
    for item in items or []:
        attr, eq, rest = item.partition("=")
        name, at, prep = rest.partition("@")
        if not eq or attr not in ATTRS or not name:
            raise SystemExit(f"--use は 属性=方法 か 属性=方法@前処理 の形です（属性は {','.join(a for a in ATTRS if not ATTRS[a].get('hidden'))}）: {item}")
        if at and prep not in ("none", "cl2n"):
            raise SystemExit(f"--use の前処理は none か cl2n です: {item}")
        for m in split_config(name):
            if m not in KNOWN_METHODS and not is_knn(m):
                raise SystemExit(f"--use に、知らない方法があります: {m}（{item}）")
        config_[attr] = name
        if at:
            prep_[attr] = prep
    return config_, prep_


def run_apply(args) -> None:
    rows = load_labels(args.category_column)
    use_config, use_prep = parse_use(args.use)
    words, raw_vectors, common = load_raw_vectors(args.prefix)
    index = {w: i for i, w in enumerate(words)}
    labeled = {r["word"] for r in rows}
    chosen = best_configs(args.prefix, args.category_column)
    chosen.update(use_config)
    rng = np.random.default_rng(SEED)
    cache: dict[str, np.ndarray] = {}
    used = {m for c in chosen.values() for m in split_config(c)}
    if used & {"P", "M"}:
        raise SystemExit(f"apply は、方法 P・M を含む混ぜ方にまだ対応していません（{','.join(sorted(used & {'P', 'M'}))}）。--use で、ほかの方法を選んでください")
    BASE_METHODS[:] = sorted(used)  # set_attr_context が、S の「正解の無い語」を用意するかを決めるのに使う
    vectors_by_prep: dict[str, np.ndarray] = {}  # 前処理ごとの、DB の全部の語のベクトル（属性ごとに前処理を変えられる）
    axes_by_prep: dict[str, np.ndarray] = {}  # 前処理ごとの、X・X+ の軸
    set_prep(args.prep)
    vectors_by_prep[args.prep] = apply_prep(raw_vectors, args.prefix)
    if used & {"X", "X+"}:  # 軸の言葉のベクトルを、属性の目印より先に作る（embedder は、同じ言葉でも、まとめて送る組が違うと、ごくわずかに違う数を返すので、順番を今までと同じにする）
        axes = axis_matrix(args.prefix, cache)
        if axes is None:
            raise SystemExit("embedder が使えません。X・X+ の軸が作れません")
        axes_by_prep[args.prep] = axes
    columns: dict[str, list[str]] = {}
    numeric_conf: dict[str, tuple[np.ndarray, np.ndarray]] = {}  # 属性ごとの（自信の数, 正解の付いていない語か）。自信の上位だけ振る表用
    samples = [f"# 推定の見本（{args.prefix}{'・割合を200語に合わせる' if args.match_ratio else ''}）", "", "200語は除いて、値ごとに無作為で選んだ語。", ""]
    all_rows = rows
    for attr in args.attrs:
        prep = use_prep.get(attr) or args.prep
        set_prep(prep)
        if prep not in vectors_by_prep:
            vectors_by_prep[prep] = apply_prep(raw_vectors, args.prefix)
        vectors = vectors_by_prep[prep]
        all_x = vectors[[index[r["word"]] for r in all_rows]]
        rows, x = labeled_only(attr, all_rows, all_x)
        values = attr_values(attr, rows)
        y = make_target(attr, rows, values)
        k = len(values)
        desc_key = f"category:{args.category_column}" if attr == "category" and args.category_column else attr
        anchors = text_anchors(attr, values, desc_key, args.prefix, cache)
        config_ = tuple(split_config(chosen.get(attr, "E")))
        DB_CTX.clear()
        DB_CTX.update(words=words, vectors=vectors, index=index, prefix=args.prefix)  # P・S・Q が、DB の全部の語を使う
        if set(config_) & {"X", "X+"}:
            if prep not in axes_by_prep:
                axes_by_prep[prep] = axis_matrix(args.prefix, cache)
            DB_CTX["axes"] = axes_by_prep[prep]
        set_attr_context(attr, rows)
        oof, full = {}, {}
        for m in config_:
            if m == "S":  # 1回で、全部の語の点数と、学習側の内側の点数の両方を出す（自己学習は重いので、2回に分けない）
                full[m], oof[m] = tuned_scores(m, attr, k, x, y, vectors, method_rng(attr, m, 0, 0))
            else:
                oof[m] = oof_scores(m, attr, k, anchors, x, y, attr_rng(attr))
                full[m] = score(m, attr, k, anchors, x, y, vectors)
        if len(config_) == 1:
            params = fit_decoder(attr, oof[config_[0]], y)
            s = full[config_[0]]
            pred = decode(attr, params, s)
        else:
            stats, w, params = choose_blend(attr, config_, oof, y, values)
            pred, s = apply_blend(attr, config_, stats, w, params, full)
        kind = ATTRS[attr]["type"]
        if args.match_ratio and kind != "number":
            s, params = match_ratio(attr, s, y)
            pred = decode(attr, params, s)
        print(f"{attr}: {'+'.join(config_)}" + (f"@{prep}" if attr in use_prep else ""))
        ids_lab = np.array([index[r["word"]] for r in rows])  # この属性の正解が付いた語
        unlabeled = np.ones(len(words), dtype=bool)
        unlabeled[ids_lab] = False
        shown = pred.copy()
        if args.keep_labels:  # 正解の付いた語は、正解の値を書く（自信は空）
            shown[ids_lab] = y
        if kind == "single":
            top2 = np.sort(s, axis=1)[:, -2:]
            conf = top2[:, 1] - top2[:, 0]
            columns[attr] = [values[int(p)] for p in shown]
        elif kind == "multi":
            texts = ["|".join(v for v, on in zip(values, p) if on) for p in shown]
            if ATTRS[attr].get("none"):
                texts = [t or ATTRS[attr]["none"] for t in texts]
            columns[attr] = texts
            conf = np.abs(s - np.array(params)).min(axis=1)
        else:
            columns[attr] = [f"{v + 0.0:g}" for v in shown]
        if kind != "number":
            blank = ~unlabeled if args.keep_labels else np.zeros(len(words), dtype=bool)
            columns[f"{attr}_自信"] = ["" if blank[i] else f"{v:.3f}" for i, v in enumerate(conf)]
            numeric_conf[attr] = (conf, unlabeled)
        samples += [f"## {attr}（{'+'.join(config_)}）", ""]
        pool = [i for i, w in enumerate(words) if w not in labeled]
        if kind == "number":
            order = sorted(pool, key=lambda i: pred[i])
            samples.append("- 小さい順の先頭: " + "・".join(words[i] for i in order[:20]))
            samples.append("- 大きい順の先頭: " + "・".join(words[i] for i in order[::-1][:20]))
            mid = rng.choice(pool, size=min(20, len(pool)), replace=False)
            samples.append("- 無作為: " + "・".join(f"{words[i]} {pred[i] + 0.0:g}" for i in mid))
        else:
            for j, v in enumerate(values):
                hit = [i for i in pool if (pred[i] == j if kind == "single" else pred[i][j] == 1)]
                pick = rng.choice(hit, size=min(20, len(hit)), replace=False) if hit else []
                samples.append(f"- {v}（{len(hit)}語）: " + "・".join(words[i] for i in pick))
        samples.append("")
    with ESTIMATES_PATH.open("w", encoding="utf-8", newline="") as f:
        writer = csv.writer(f, lineterminator="\n")
        writer.writerow(["word", "common", "labeled", *columns])
        for i, w in enumerate(words):
            writer.writerow([w, int(common[w]), int(w in labeled), *(c[i] for c in columns.values())])
    SAMPLES_PATH.write_text("\n".join(samples) + "\n", encoding="utf-8")
    print(f"書き出し: {ESTIMATES_PATH.relative_to(BACKEND_DIR)}・{SAMPLES_PATH.relative_to(BACKEND_DIR)}")
    if args.coverage:
        add_coverage_shares(numeric_conf, {a: f"{'+'.join(split_config(chosen.get(a, 'E')))}@{use_prep.get(a) or args.prep}" for a in numeric_conf})


def add_coverage_shares(numeric_conf: dict[str, tuple[np.ndarray, np.ndarray]], uses: dict[str, str]) -> None:
    """apply --coverage: eval --use ... --coverage が書いた attr_coverage.json の、自信の値ごとに、全部の語で、その自信を越える「正解の付いていない語」の割合を足して、
    attr_coverage.md を書き直す。eval の条件（方法と前処理）が apply と違う属性は、割合を足さない。"""
    if not COVERAGE_JSON_PATH.exists():
        print("attr_coverage.json がありません（先に eval --use ... --coverage を動かす）")
        return
    data = json.loads(COVERAGE_JSON_PATH.read_text(encoding="utf-8"))
    shares: dict[str, dict[float, float]] = {}
    for attr, info in data["attrs"].items():
        if attr not in numeric_conf or info["use"] != uses.get(attr):
            print(f"{attr}: eval の方法（{info['use']}）と apply の方法（{uses.get(attr)}）が違うので、全部の語の割合を足しません")
            continue
        conf, unlabeled = numeric_conf[attr]
        pool = conf[unlabeled]
        shares[attr] = {r["割合"]: float((pool > r["自信"]).mean()) for r in info["rows"]}
        info["全部の語"] = {str(r["割合"]): shares[attr][r["割合"]] for r in info["rows"]}
        info["正解の付いていない語"] = int(len(pool))
    COVERAGE_JSON_PATH.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    COVERAGE_PATH.write_text(coverage_markdown(data, shares), encoding="utf-8")
    print(f"書き出し: {COVERAGE_PATH.relative_to(BACKEND_DIR)}・{COVERAGE_JSON_PATH.relative_to(BACKEND_DIR)}")


# ---------- まとまり（k-means） ----------


def kmeans(x: np.ndarray, k: int, rng: np.random.Generator, iters: int = 50) -> np.ndarray:
    """長さ1のベクトルの k-means（近さは cos）。最初の中心は k-means++ で選ぶ。"""
    centers = [x[rng.integers(len(x))]]
    for _ in range(k - 1):
        d = 1 - np.max(x @ np.array(centers).T, axis=1)
        p = np.clip(d, 0, None) ** 2
        centers.append(x[rng.choice(len(x), p=p / p.sum())])
    c = np.array(centers)
    labels = np.zeros(len(x), dtype=int)
    for _ in range(iters):
        new = np.argmax(x @ c.T, axis=1)
        if (new == labels).all() and _ > 0:
            break
        labels = new
        for j in range(k):
            if (labels == j).any():
                c[j] = normalize(x[labels == j].mean(axis=0))
    return labels


def nmi(a: list, b: list) -> float:
    """2つの分け方が、どれくらい対応しているか（0〜1。1 なら同じ分け方）。"""
    a_ids = {v: i for i, v in enumerate(sorted(set(a)))}
    b_ids = {v: i for i, v in enumerate(sorted(set(b)))}
    t = np.zeros((len(a_ids), len(b_ids)))
    for p, q in zip(a, b):
        t[a_ids[p], b_ids[q]] += 1
    t /= t.sum()
    pa, pb = t.sum(axis=1), t.sum(axis=0)
    nz = t > 0
    mi = float((t[nz] * np.log(t[nz] / np.outer(pa, pb)[nz])).sum())
    ha = -float((pa[pa > 0] * np.log(pa[pa > 0])).sum())
    hb = -float((pb[pb > 0] * np.log(pb[pb > 0])).sum())
    return 2 * mi / (ha + hb) if ha + hb > 0 else 0.0


def run_clusters(args) -> None:
    words, vectors, _ = load_vectors(args.prefix)
    rng = np.random.default_rng(SEED)
    labels = kmeans(vectors, args.k, rng)
    rows = db.read_csv(VOCAB_PATH)
    index = {w: i for i, w in enumerate(words)}
    schemes = {"今": {r["word"]: r["category"] for r in rows}}
    if DRAFTS_PATH.exists():
        drafts = db.read_csv(DRAFTS_PATH)
        for col in drafts[0]:
            if col.startswith("案"):
                schemes[col] = {r["word"]: r[col].strip() for r in drafts}
    if FIELD_DRAFTS_PATH.exists():
        schemes["分野"] = {r["word"]: r["分野"].strip() for r in db.read_csv(FIELD_DRAFTS_PATH)}
    lines = [f"# 全部の言葉（{len(words)}語）を {args.k} 組に分けた（k-means・前置き {args.prefix}）", ""]
    lines += ["## カテゴリの分け方と、組との対応（NMI。0〜1、大きいほど ruri のまとまりに沿う）", ""]
    for name, mapping in schemes.items():
        ws = [w for w in mapping if w in index]
        lines.append(f"- {name}: {nmi([mapping[w] for w in ws], [int(labels[index[w]]) for w in ws]):.3f}（値 {len(set(mapping.values()))}）")
    lines += ["", "## 組ごとの語", ""]
    for j in range(args.k):
        members = np.flatnonzero(labels == j)
        pick = rng.choice(members, size=min(15, len(members)), replace=False)
        lines.append(f"### 組 {j}（{len(members)}語）")
        lines.append("- 無作為: " + "・".join(words[i] for i in pick))
        for name, mapping in schemes.items():
            counts: dict[str, int] = {}
            for w, cat in mapping.items():
                if w in index and labels[index[w]] == j:
                    counts[cat] = counts.get(cat, 0) + 1
            if counts:
                lines.append(f"- 200語の{name}: " + "・".join(f"{c} {n}" for c, n in sorted(counts.items(), key=lambda x: -x[1])))
        lines.append("")
    CLUSTERS_PATH.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("\n".join(lines[:4 + len(schemes)]))
    print(f"書き出し: {CLUSTERS_PATH.relative_to(BACKEND_DIR)}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("command", choices=["eval", "apply", "clusters", "curve", "season2", "field", "curve-field"])
    parser.add_argument("--attrs", default=",".join(a for a in ATTRS if not ATTRS[a].get("hidden")), help="カンマ区切り（例 hue,season）")
    parser.add_argument("--prefix", choices=list(PREFIXES), default="none")
    parser.add_argument("--category-column", default=None, help="data/category_drafts.csv の列（例 案1）")
    parser.add_argument("--sanity", action="store_true")
    parser.add_argument("--use", action="append", help="属性ごとに使う方法（何度でも。例 --use hue=C+E、--use hue=C+E@cl2n のように、後ろに @none か @cl2n を付けると、その属性だけその前処理）。apply はその方法で全部の語に振る。eval は、その方法の組（と基準）だけを測る（混ぜ方は --use に書いた組の重みを学習側で決める。結果の blend は fixed）。eval では、--use に書いた属性だけ測る")
    parser.add_argument("--keep-labels", action="store_true", help="apply で、その属性の正解が付いた語は、正解の値を書き、自信の列は空にする")
    parser.add_argument("--coverage", action="store_true", help="eval --use で、自信の上位だけ振る表（data/attr_coverage.md・attr_coverage.json。1つ選ぶ・複数選ぶ属性だけ）を書く。apply で、全部の語で自信を越える割合を足して書き直す")
    parser.add_argument("--field-column", default=FIELD_DEFAULT, help="field で使う、data/field_drafts.csv の列（分野・仲間・まとまり・細かい・ruri組15）")
    parser.add_argument("--curve-targets", default="分野,仲間,まとまり,細かい,カテゴリ:案3", help="curve-field で測る対象（カンマ区切り。分野の列、または カテゴリ:案3）")
    parser.add_argument("--proxy-ks", default="10,15,30", help="curve-field の代用の曲線で使う、ruri の k-means の組の数（カンマ区切り）")
    parser.add_argument("--k", type=int, default=15)
    parser.add_argument("--knn-k", default=",".join(map(str, KNN_KS)), help="eval・season2・field で比べる方法 D の k（カンマ区切り）。5 だけにすると、k を選ばない（2026-11-20 までと同じ）")
    parser.add_argument("--match-ratio", action="store_true", help="apply で、値ごとの割合を200語に合わせる")
    parser.add_argument("--vocab", default=None, help="正解の表の CSV（既定は data/vocab.csv）。確かめや、元の200語だけで測るときに使う")
    parser.add_argument("--select", choices=["old", "kappa"], default="old", help="方法・重み・k の選び方。kappa は κ（複数選ぶ属性は κ の平均、数の属性は相関）。既定 old は今まで通り")
    parser.add_argument("--fold-seed", type=int, choices=[1, 2], default=1, help="交差検証の組分け。1 は今まで通り、2 は別の組分け")
    parser.add_argument("--methods", default=",".join(DEFAULT_METHODS), help="比べる単独の方法（カンマ区切り）。既定は A〜E。F 縮小判別分析・G カーネルリッジ・H ロジスティック回帰・R 色相の円（色相だけ）・P ラベル伝播・S 自己学習（1つ選ぶ・複数選ぶ属性だけ。eval だけ）・X 反対の言葉の軸に写した数だけで E（data/attr_axes.json）・X+ ベクトルと軸の数を並べて E・M 属性どうしの2段（eval だけ）を足せる")
    parser.add_argument("--s-base", default="", help="S 自己学習の土台（属性=方法 をカンマ区切り。例 hue=G,season=F。C・D・E・F・G・H から）。書かない属性は既定（色相 G・季節 F・カテゴリ G・五感 G・感情 H）")
    parser.add_argument("--m-base", choices=M_BASES, default="E", help="M 属性どうしの2段の、1段目（と、2段目で自分の属性の列を出し直す）方法。E（既定）か G")
    parser.add_argument("--s-oof", choices=["inner", "base"], default="inner", help="S の内側の点数。inner は、内側の組ごとに自己学習をする（既定）。base は、土台の内側の点数で代わりにする（速い）")
    parser.add_argument("--prep", choices=["none", "cl2n"], default="none", help="前処理。cl2n は、DB の全部の語の平均を引いて長さを1にそろえる（値の言葉・説明文にも同じ平均を引く。全部の方法に効く）")
    parser.add_argument("--blend", choices=["all", "top"], default="all", help="混ぜ方。top は、単独の方法を --select の数で並べて、上位4つの2つずつと上位3つ全部だけを混ぜる")
    args = parser.parse_args()
    args.attrs = [a for a in args.attrs.split(",") if a]
    args.curve_targets = [v for v in args.curve_targets.split(",") if v]
    args.proxy_ks = [int(v) for v in args.proxy_ks.split(",") if v]
    args.knn_k = [int(v) for v in args.knn_k.split(",") if v]
    if args.knn_k == [KNN_K]:
        args.knn_k = None
    methods = [m for m in args.methods.split(",") if m]
    for m in methods:
        if m not in KNOWN_METHODS:
            raise SystemExit(f"知らない方法です: {m}（今は {','.join(KNOWN_METHODS)}）")
    if not methods or len(set(methods)) != len(methods):
        raise SystemExit("--methods は、重ならない方法を1つ以上書いてください")
    if args.command not in ("eval", "apply") and {"P", "S", "M"} & set(methods):
        raise SystemExit("方法 P・S・M は、eval だけで使えます（apply などは、まだ対応していません。S は apply でも使えます）")
    if args.command == "apply" and {"P", "M"} & set(methods):
        raise SystemExit("方法 P・M は、eval だけで使えます")
    if args.command not in ("eval", "apply") and {"X", "X+"} & set(methods):
        raise SystemExit("方法 X・X+ は、eval と apply だけで使えます")
    for item in [v for v in args.s_base.split(",") if v]:
        attr_, _, base_ = item.partition("=")
        if attr_ not in S_BASE or base_ not in S_BASES:
            raise SystemExit(f"--s-base は 属性=方法 の形です（属性は {','.join(S_BASE)}、方法は {','.join(S_BASES)}）: {item}")
        S_BASE[attr_] = base_
    global SANITY, S_OOF, M_BASE, VOCAB_PATH, VOCAB_NAME, SELECT, FOLD_SEED, PREP, BLEND, CONF, COVERAGE
    SANITY = args.sanity
    M_BASE = args.m_base
    S_OOF = args.s_oof
    if args.vocab:
        VOCAB_PATH = Path(args.vocab).resolve()
        if not VOCAB_PATH.exists():
            raise SystemExit(f"--vocab のファイルがありません: {args.vocab}")
        VOCAB_NAME = VOCAB_PATH.name
    SELECT, FOLD_SEED, PREP, BLEND = args.select, args.fold_seed, args.prep, args.blend
    BASE_METHODS[:] = methods
    if args.command == "eval" and args.use:  # 決めた方法の組だけを測る。--use に書いた属性だけ、その方法の組に必要な方法を使う
        USE_CONFIG.update(parse_use(args.use)[0])
        USE_PREP.update(parse_use(args.use)[1])
        args.attrs = [a for a in args.attrs if a in USE_CONFIG]
        if not args.attrs:
            raise SystemExit("--use に書いた属性が、--attrs にありません")
        BLEND = "fixed"
        BASE_METHODS[:] = sorted({m for a in args.attrs for m in split_config(USE_CONFIG[a])})
    COVERAGE = CONF = args.coverage and args.command == "eval"
    if args.coverage and args.command == "eval" and not args.use:
        raise SystemExit("eval の --coverage は、--use と一緒に使います")
    {"eval": run_eval, "apply": run_apply, "clusters": run_clusters, "curve": run_curve, "season2": run_season2, "field": run_field, "curve-field": run_curve_field}[args.command](args)


if __name__ == "__main__":
    main()
